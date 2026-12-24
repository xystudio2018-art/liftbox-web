/*
 * 梯控模块 BLE 私有协议编解码
 * 对应固件: firmware/main/bt/bt.c / bt.h
 *
 * 帧格式（请求/响应通用）:
 *   普通命令: [cmd:1][len:1][payload:len]
 *   OTA_DATA : [0x0A][len_hi][len_lo][seq_hi][seq_lo][chunk...]  (len = 2 + chunk)
 * 响应通过 Status Characteristic 的 NOTIFY 返回，格式同上。
 *
 * 纯 JS，无依赖，挂到 window.ElevatorProtocol。
 */
(function (global) {
  'use strict';

  var CMD = Object.freeze({
    GET_CONFIG: 0x01, SET_CONFIG: 0x02, GET_STATUS: 0x03,
    SET_FLOOR: 0x04, GET_FLOOR: 0x05, REBOOT: 0x06,
    SCAN_WIFI: 0x07, GET_RFID: 0x08, OTA_INFO: 0x09,
    OTA_DATA: 0x0A, CALL: 0x0B, DOOR: 0x0C,
    NET_INFO: 0x0D, SET_APN: 0x0E, OTA_START: 0x0F,
    OTA_FINISH: 0x10, OTA_ABORT: 0x11, OTA_READY: 0x12,
    DEVICE_INFO: 0x13, SET_FLOOR_MULTI: 0x14,
    GET_FLOOR_MULTI: 0x15, DEL_FLOOR_RFID: 0x16
  });

  var CMD_NAMES = {};
  Object.keys(CMD).forEach(function (k) { CMD_NAMES[CMD[k]] = k; });

  function cmdName(c) { return CMD_NAMES[c] || ('0x' + c.toString(16).padStart(2, '0')); }
  function bi(zh, en) {
    var lang = global.ElevatorLang || (global.navigator && global.navigator.language) || 'zh';
    return /^zh/i.test(lang) ? zh : en;
  }

  var utf8dec = new TextDecoder('utf-8');
  function decodeUtf8(a) { return utf8dec.decode(a); }
  function encodeUtf8(s) { return new TextEncoder().encode(s == null ? '' : String(s)); }

  function toHex(bytes) {
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
    return out.toUpperCase();
  }
  function fromHex(s) {
    s = String(s || '').replace(/[\s:,]/g, '');
    if (s.length % 2) s = '0' + s;
    var out = [];
    for (var i = 0; i < s.length; i += 2) {
      var v = parseInt(s.substr(i, 2), 16);
      if (isNaN(v)) throw new Error(bi('非法十六进制: ', 'Invalid hex: ') + s.substr(i, 2));
      out.push(v & 0xFF);
    }
    return new Uint8Array(out);
  }

  function Reader(bytes, offset) {
    this.b = bytes; this.o = offset || 0;
  }
  Reader.prototype = {
    get remaining() { return this.b.length - this.o; },
    u8: function () {
      if (this.remaining < 1) throw new Error(bi('解析失败：数据长度不足', 'Parse error: unexpected end of payload'));
      return this.b[this.o++];
    },
    u16: function () { return (this.u8() << 8) | this.u8(); },
    u32: function () {
      return (((this.u8() << 24) | (this.u8() << 16) | (this.u8() << 8) | this.u8()) >>> 0);
    },
    i32: function () { var v = this.u32(); return v & 0x80000000 ? v - 4294967296 : v; },
    i8: function () { var v = this.u8(); return v & 0x80 ? v - 256 : v; },
    bytes: function (n) {
      if (n < 0 || this.remaining < n) throw new Error(bi('解析失败：需要 ' + n + ' 字节，剩余 ' + this.remaining, 'Parse error: need ' + n + ' bytes, got ' + this.remaining));
      var v = this.b.slice(this.o, this.o + n); this.o += n; return v;
    },
    str: function (n) { return decodeUtf8(this.bytes(n)); },
    strLen: function () { return this.str(this.u8()); },
    optStrLen: function () { return this.remaining > 0 ? this.strLen() : ''; },
    hexLen: function () { var n = this.u8(); return n ? toHex(this.bytes(n)) : ''; }
  };

  function Writer() { this.out = []; }
  Writer.prototype = {
    u8: function (v) { this.out.push(v & 0xFF); return this; },
    u16: function (v) { this.u8(v >>> 8); this.u8(v); return this; },
    u32: function (v) { this.u8(v >>> 24); this.u8(v >>> 16); this.u8(v >>> 8); this.u8(v); return this; },
    bytes: function (a) { for (var i = 0; i < a.length; i++) this.u8(a[i]); return this; },
    strLen: function (s) {
      var a = encodeUtf8(s);
      if (a.length > 255) throw new Error(bi('字符串过长（>255字节）: ', 'String too long (>255 bytes): ') + s);
      this.u8(a.length); return this.bytes(a);
    },
    result: function () { return new Uint8Array(this.out); }
  };

  /* 普通帧: [cmd][len(1)][payload...] */
  function buildPacket(cmd, payload) {
    payload = payload || new Uint8Array(0);
    if (payload.length > 255) throw new Error(bi('普通命令载荷不能超过 255 字节', 'Command payload cannot exceed 255 bytes'));
    var out = new Uint8Array(2 + payload.length);
    out[0] = cmd & 0xFF;
    out[1] = payload.length;
    out.set(payload, 2);
    return out;
  }

  /* OTA 分片帧: [cmd][len(2)][seq(2)][chunk...]，len = 2 + chunk.length */
  function buildOtaDataPacket(seq, chunk) {
    var len = 2 + chunk.length;
    var out = new Uint8Array(5 + chunk.length);
    out[0] = CMD.OTA_DATA;
    out[1] = (len >>> 8) & 0xFF;
    out[2] = len & 0xFF;
    out[3] = (seq >>> 8) & 0xFF;
    out[4] = seq & 0xFF;
    out.set(chunk, 5);
    return out;
  }

  function parsePacket(bytes) {
    if (!bytes || bytes.length < 2) return null;
    var cmd = bytes[0];
    var len, payload, incomplete = false;
    if (cmd === CMD.OTA_DATA) {
      // 设备回包 ACK 为 1 字节长度 [0x0A, 0x04, seq_hi, seq_lo, status, progress]（共 6 字节）；
      // 上行分片帧为 2 字节长度 [0x0A, len_hi, len_lo, seq_hi, seq_lo, ...chunk]（长度 = 3 + len16）
      if (bytes.length === 2 + bytes[1]) {
        len = bytes[1];
        payload = bytes.slice(2, 2 + len);
      } else {
        if (bytes.length < 5) return null;
        len = (bytes[1] << 8) | bytes[2];
        incomplete = bytes.length < 3 + len;
        payload = bytes.slice(3, Math.min(bytes.length, 3 + len));
      }
    } else {
      len = bytes[1];
      incomplete = bytes.length < 2 + len;
      payload = bytes.slice(2, Math.min(bytes.length, 2 + len));
    }
    return { cmd: cmd, name: cmdName(cmd), len: len, payload: payload, raw: bytes, incomplete: incomplete };
  }

  /* ---------------- 具体命令解析/构造 ---------------- */

  function parseConfig(p) {
    var r = new Reader(p), o = {};
    o.status = r.u8();
    o.debug_en = r.u8();
    o.net_if = r.strLen();
    o.wifi_ssid = r.strLen();
    o.wifi_pass = r.strLen();
    o.mqtt_server = r.strLen();
    o.mqtt_port = r.u16();
    o.mqtt_clientid = r.strLen();
    o.mqtt_user = r.strLen();
    o.mqtt_pass = r.strLen();
    o.floor_top = r.u8();
    o.led_inverse = r.u8();
    o.door_inverse = r.u8();
    o.normal_time = r.u8();
    o.keep_time = r.u8();
    o.call_timeout = r.u8();
    o.keytype_floor = r.u8();
    o.keytype_open = r.u8();
    o.lora_type = r.strLen();
    o.lora_channel = r.u16();
    o.relay_addr = r.u16();
    o.relay_ch = r.u16();
    o.relay_enable = r.u8();
    o.buzzer_enable = r.u8();
    o.dns1 = r.strLen();
    o.dns2 = r.strLen();
    o.apn = r.strLen();
    o.door_f_valid = r.u8();
    o.door_b_valid = r.u8();
    return o;
  }

  /* 全量配置帧。opts.noApnTail=true 时止于 dns2，跳过 apn + door_f/door_b，
     避免固件 handle_config_set() 无条件调用 usb_rndis_4g_set_apn()。 */
  function buildConfig(c, opts) {
    opts = opts || {};
    var w = new Writer();
    w.u8(c.debug_en | 0);
    w.strLen(c.net_if || '');
    w.strLen(c.wifi_ssid || '');
    w.strLen(c.wifi_pass || '');
    w.strLen(c.mqtt_server || '');
    w.u16(c.mqtt_port | 0);
    w.strLen(c.mqtt_clientid || '');
    w.strLen(c.mqtt_user || '');
    w.strLen(c.mqtt_pass || '');
    w.u8(c.floor_top | 0);
    w.u8(c.led_inverse | 0);
    w.u8(c.door_inverse | 0);
    w.u8(c.normal_time | 0);
    w.u8(c.keep_time | 0);
    w.u8(c.call_timeout | 0);
    w.u8(c.keytype_floor | 0);
    w.u8(c.keytype_open | 0);
    w.strLen(c.lora_type || '');
    w.u16(c.lora_channel | 0);
    w.u16(c.relay_addr | 0);
    w.u16(c.relay_ch | 0);
    w.u8(c.relay_enable | 0);
    w.u8(c.buzzer_enable | 0);
    w.strLen(c.dns1 || '');
    w.strLen(c.dns2 || '');
    if (!opts.noApnTail) {
      w.strLen(c.apn || '');
      w.u8(c.door_f_valid == null ? 1 : c.door_f_valid);
      w.u8(c.door_b_valid == null ? 1 : c.door_b_valid);
    }
    return w.result();
  }

  /* 最小配网帧：仅 debug_en + net_if + wifi_ssid + wifi_pass。
     固件 handle_config_set() 对后续字段均有 if(data_len>offset) 守卫，
     截断后 MQTT/楼层/APN 等一律跳过并保持 NVS 原值。 */
  function buildConfigWifi(c) {
    var w = new Writer();
    w.u8(c.debug_en | 0);
    w.strLen(c.net_if || '');
    w.strLen(c.wifi_ssid || '');
    w.strLen(c.wifi_pass || '');
    return w.result();
  }

  /* 仅切换联网方式：debug_en + net_if */
  function buildConfigNetIf(c, netif) {
    var w = new Writer();
    w.u8(c.debug_en | 0);
    w.strLen(netif || '');
    return w.result();
  }

  function parseStatus(p) {
    var r = new Reader(p), o = {};
    o.floor = r.u8();
    o.floor_name = r.strLen();
    var rfidLen = r.u8();
    o.rfid = rfidLen ? toHex(r.bytes(rfidLen)) : 'NULL';
    o.door_f = r.u8();
    o.door_b = r.u8();
    o.led = r.strLen();
    o.press = r.u32();
    o.temp = r.u32();
    o.pressHex = '0x' + o.press.toString(16).padStart(8, '0').toUpperCase();
    o.tempHex = '0x' + o.temp.toString(16).padStart(8, '0').toUpperCase();
    return o;
  }

  function parseFloorGet(p) {
    var r = new Reader(p), o = { ok: r.u8() };
    if (!o.ok) return o;
    if (r.remaining < 1) { o.ok = 0; return o; }
    o.index = r.u8();
    if (o.index === 0 || r.remaining < 1) { o.ok = 0; return o; }
    o.name = r.strLen();
    o.slot_count = r.u8();
    o.slots = [];
    while (r.remaining > 0) o.slots.push(r.hexLen());
    return o;
  }

  function buildFloorSet(index, name, rfidHex) {
    var w = new Writer();
    w.u8(index);
    w.strLen(name || '');
    var rfid = rfidHex ? fromHex(rfidHex) : new Uint8Array(0);
    w.u8(rfid.length);
    w.bytes(rfid);
    return w.result();
  }

  function buildFloorMultiSet(index, slot, rfidHex) {
    var w = new Writer();
    w.u8(index);
    w.u8(slot);
    var rfid = rfidHex ? fromHex(rfidHex) : new Uint8Array(0);
    if (rfid.length > 16) throw new Error(bi('RFID 长度不能超过 16 字节', 'RFID length cannot exceed 16 bytes'));
    w.u8(rfid.length);
    w.bytes(rfid);
    return w.result();
  }

  function buildFloorRfidDel(index, slot) {
    return new Uint8Array([index & 0xFF, slot & 0xFF]);
  }

  function parseFloorMulti(p) {
    var r = new Reader(p), o = {};
    o.index = r.u8();
    o.slot_count = r.u8();
    o.slots = [];
    while (r.remaining > 0) o.slots.push(r.hexLen());
    return o;
  }

  function parseDeviceInfo(p) {
    var r = new Reader(p), o = {};
    o.caps = r.u8();
    o.multi_rfid = !!(o.caps & 0x01);
    o.ota_supported = !!(o.caps & 0x02);
    o.dns_supported = !!(o.caps & 0x04);
    o.version = r.strLen();
    return o;
  }

  function parseNetwork(p) {
    var r = new Reader(p), o = {};
    o.net_if = r.strLen();
    o.connected = r.u8();
    o.ip = r.strLen();
    if (o.net_if === 'RNDIS' || o.net_if.toLowerCase().indexOf('rndis') >= 0) {
      o.iccid = r.optStrLen();
      o.imsi = r.optStrLen();
      o.rssi = r.remaining > 0 ? r.i8() : 0;
      o.rsrq = r.remaining > 0 ? r.i8() : 0;
      o.snr = r.remaining > 0 ? r.i8() : 0;
      o.imei = r.optStrLen();
    } else {
      // 固件在 WiFi 分支先补 0(iccid)、0(imsi) 两个占位字节，再跟 RSSI
      if (r.remaining >= 2) { r.u8(); r.u8(); }
      o.iccid = ''; o.imsi = '';
      o.rssi = r.remaining > 0 ? r.i8() : 0;
      o.imei = r.optStrLen();
      o.iccid = r.optStrLen(); // 末尾再跟一次真实 ICCID
    }
    o.fw_version = r.optStrLen();
    return o;
  }

  function parseScanWifi(p) {
    var r = new Reader(p), o = {};
    if (p.length === 0) { o.status = 0; o.aps = []; return o; }
    o.status = r.u8();
    o.ap_count = r.remaining > 0 ? r.u8() : 0; // 失败时只有 status 一个字节
    o.aps = [];
    while (r.remaining > 0) o.aps.push(r.strLen());
    return o;
  }

  function parseOtaInfo(p) {
    var r = new Reader(p), o = {};
    o.uuid = r.strLen();
    o.iccid = r.strLen();
    o.rssi = r.i8(); o.rsrq = r.i8(); o.snr = r.i8();
    o.apn = r.strLen();
    o.ver = [r.u8(), r.u8(), r.u8()];
    return o;
  }

  function parseRfid(p) {
    var r = new Reader(p);
    var n = r.u8();
    return n ? toHex(r.bytes(n)) : '';
  }

  function buildCall(rqid, floor) {
    var w = new Writer();
    w.u8(rqid & 0xFF); w.u8((rqid >>> 8) & 0xFF);
    w.u8(floor & 0xFF);
    w.u8(0); // 兼容固件 bt.c 中 data_len > 3 的长度判定（需 4 字节）
    return w.result();
  }
  function buildDoor(rqid, door) { return buildCall(rqid, door); }

  function buildOtaStart(totalSize) { return new Uint8Array([
    (totalSize >>> 24) & 0xFF, (totalSize >>> 16) & 0xFF,
    (totalSize >>> 8) & 0xFF, totalSize & 0xFF
  ]); }

  function parseOtaStart(p) {
    var r = new Reader(p);
    var status = r.u8();
    var o = { status: status, ok: status === 0 };
    if (o.ok && r.remaining >= 2) o.chunkSize = r.u16();
    else if (!o.ok) o.err = status;
    return o;
  }

  function parseOtaAck(p) {
    var r = new Reader(p);
    return { seq: r.u16(), status: r.u8(), progress: r.u8() };
  }

  function parseSimple(p) {
    return { status: p.length ? p[0] : 0, raw: toHex(p) };
  }

  global.ElevatorProtocol = {
    CMD: CMD, cmdName: cmdName,
    Reader: Reader, Writer: Writer,
    toHex: toHex, fromHex: fromHex,
    buildPacket: buildPacket, buildOtaDataPacket: buildOtaDataPacket, parsePacket: parsePacket,
    parseConfig: parseConfig, buildConfig: buildConfig,
    buildConfigWifi: buildConfigWifi, buildConfigNetIf: buildConfigNetIf,
    parseStatus: parseStatus,
    parseFloorGet: parseFloorGet, buildFloorSet: buildFloorSet,
    buildFloorMultiSet: buildFloorMultiSet, buildFloorRfidDel: buildFloorRfidDel,
    parseFloorMulti: parseFloorMulti,
    parseDeviceInfo: parseDeviceInfo,
    parseNetwork: parseNetwork,
    parseScanWifi: parseScanWifi,
    parseOtaInfo: parseOtaInfo,
    parseRfid: parseRfid,
    buildCall: buildCall, buildDoor: buildDoor,
    buildOtaStart: buildOtaStart, parseOtaStart: parseOtaStart,
    parseOtaAck: parseOtaAck,
    parseSimple: parseSimple
  };
})(window);
