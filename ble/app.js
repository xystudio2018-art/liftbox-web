/* 梯控模块 Web Bluetooth 工程部署台 —— 连接、GATT 串行调度、协议交互、楼层部署、网络配网与国际化 */
(function () {
  'use strict';

  var P = window.ElevatorProtocol;
  var I = window.ElevatorI18n;
  var t = I.t;
  var bi = I.bi;
  var CMD = P.CMD;
  var MAX_SLOTS = 4;

  function $(id) { return document.getElementById(id); }
  function errMsg(e) { return I.translateError(e); }

  /* ---------------- 日志与连接状态 ---------------- */
  var logTotal = 0;
  function log(msg, cls) {
    var box = $('log');
    var d = document.createElement('div');
    d.className = 'logline ' + (cls || '');
    var tm = new Date().toLocaleTimeString(I.lang === 'zh' ? 'zh-CN' : 'en-US', { hour12: false });
    var line = '[' + tm + '] ' + msg;
    d.textContent = line;
    box.appendChild(d);
    while (box.childNodes.length > 300) box.removeChild(box.firstChild);
    box.scrollTop = box.scrollHeight;
    logTotal++;
    $('logCount').textContent = logTotal;
    $('logPreview').textContent = line;
  }
  function logTx(f) {
    if (!f || (state.otaRunning && f.cmd === CMD.OTA_DATA)) return;
    log('TX ' + P.cmdName(f.cmd) + ' [' + f.cmd.toString(16).padStart(2, '0') + '] ' + P.toHex(f.raw), 'tx');
  }
  function logRx(f) {
    if (!f || (state.otaRunning && f.cmd === CMD.OTA_DATA)) return;
    log('RX ' + f.name + ' [' + f.cmd.toString(16).padStart(2, '0') + '] ' + P.toHex(f.raw), 'rx');
  }

  var connStateKey = 'connDisconnected';
  function setConn(kind, key) {
    connStateKey = key;
    var el = $('connState');
    el.textContent = t(key);
    el.className = 'badge ' + (kind === 'on' ? 'badge-on' : kind === 'busy' ? 'badge-busy' : 'badge-off');
  }

  var isBusy = false;
  function busy(on) {
    isBusy = !!on;
    [
      'btnConnect', 'btnGetStatus', 'btnGetConfig', 'btnSetConfig',
      'btnNetInfo', 'btnScanWifi', 'btnSetApn', 'btnCall',
      'btnOpenDoor', 'btnCloseDoor', 'btnReboot', 'btnRawSend', 'btnDeviceInfo', 'btnOtaInfo',
      'btnDeploySync', 'btnApplyFloorTop', 'btnDupDiag', 'btnClearAllTags',
      'btnStartCallTest', 'btnSyncCallTop', 'btnReleaseAllFloors',
      'btnModeRndis', 'btnModeWifi', 'btnQuickWifiSave', 'btnNetReboot'
    ].forEach(function (id) {
      var e = $(id);
      if (e) e.disabled = on || (id === 'btnConnect' && state.connected);
    });
    $('btnDisconnect').disabled = !state.connected || (on && !state.accessLocked);
    $('btnOtaStart').disabled = on || state.accessLocked || !state.connected || !$('otaFile').files[0];
    if (state.accessLocked) {
      // 锁定时保留读卡测稳，但禁用一切保存/删除/自动保存
      ['btnDmSave', 'btnDmSaveName', 'btnDmDelSlot'].forEach(function (id) {
        var el = $(id); if (el) el.disabled = true;
      });
      var autoChk = $('dmAutoSave');
      if (autoChk) { autoChk.checked = false; autoChk.disabled = true; }
      document.querySelectorAll('#deployFloorList .btn, #deployFloorList button').forEach(function (el) {
        el.disabled = false;
      });
      if ($('btnDmScan')) $('btnDmScan').disabled = false;
    } else {
      var autoChk2 = $('dmAutoSave');
      if (autoChk2) autoChk2.disabled = false;
      if ($('btnDmSaveName')) $('btnDmSaveName').disabled = !!on;
      document.querySelectorAll('#deployFloorList .btn, #deployFloorList button').forEach(function (el) {
        el.disabled = !!on;
      });
    }
  }

  /* ---------------- 蓝牙连接、GATT 串行队列与自动发现 ---------------- */
  var CANDIDATES = [
    '00000000-0000-0000-0000-000000180000',
    '00001800-0000-0000-0000-000000000000',
    '00001800-0000-1000-8000-00805f9b34fb'
  ];
  function serviceCandidates() {
    var extra = [];
    try {
      var saved = JSON.parse(localStorage.getItem('elevatorBleServices') || '[]');
      if (Array.isArray(saved)) extra = saved.filter(Boolean);
    } catch (e) {}
    return extra.concat(CANDIDATES);
  }

  var state = {
    device: null, server: null, service: null, writeChar: null, notifyChar: null,
    connected: false, otaRunning: false, advancedUnlocked: false, accessLocked: false
  };
  var waiters = {};
  var otaCancel = false;
  var autoRetry = 0;
  var autoReconnectTimer = null;
  var statusPollTimer = null;
  var netPollTimer = null;
  var activeTab = 'deploy';

  // Web Bluetooth 同一时间仅允许一个 GATT 操作；所有 GATT 读写全部串行化并在 busy 时自动退避重试
  var gattChain = Promise.resolve();
  function enqueueGatt(fn) {
    var next = gattChain.then(fn, fn);
    gattChain = next.catch(function () {});
    return next;
  }

  var ADV_FIELDS = ['cfg_mqtt_server', 'cfg_mqtt_clientid', 'cfg_mqtt_user', 'cfg_mqtt_pass', 'cfg_apn'];
  var ADV_KEYS = ['mqtt_server', 'mqtt_clientid', 'mqtt_user', 'mqtt_pass', 'apn'];
  var ADV_PWD_KEY = 'elevatorBleAdvancedPassword';
  function getAdvPassword() { try { return localStorage.getItem(ADV_PWD_KEY) || ''; } catch (e) { return ''; } }
  function setAdvPassword(p) { try { localStorage.setItem(ADV_PWD_KEY, p); } catch (e) {} }

  function getSupportIssue() {
    var ua = (navigator && navigator.userAgent) || '';
    var isIOS = /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var isWeChat = /MicroMessenger/i.test(ua);
    var hasBt = ('bluetooth' in navigator);
    // 浏览器在非 HTTPS/localhost 下会直接隐藏 navigator.bluetooth，因此须先判断 isSecureContext
    if (!window.isSecureContext) {
      return { title: t('compatTitleInsecure'), body: t('unsupportedInsecure'), tip: t('unsupportedInsecureTip') };
    }
    if (isWeChat) {
      return { title: t('compatTitleWechat'), body: t('unsupportedWechat'), tip: t('unsupportedWechatTip'), showBluefy: isIOS };
    }
    if (!hasBt) {
      if (isIOS) return { title: t('compatTitleIos'), body: t('unsupportedIos'), tip: t('unsupportedIosTip'), showBluefy: true };
      return { title: t('compatTitleDefault'), body: t('unsupportedNoBt'), tip: t('unsupportedNoBtTip'), showBluefy: false };
    }
    return null;
  }

  function showCompatModal(issue) {
    if (!issue || !$('compatModal')) return;
    $('compatTitle').textContent = issue.title;
    $('compatBody').textContent = issue.body;
    $('compatTip').textContent = issue.tip;
    if ($('btnCompatOpenBluefy')) $('btnCompatOpenBluefy').hidden = !issue.showBluefy;
    if ($('btnCompatBluefy')) $('btnCompatBluefy').hidden = !issue.showBluefy;
    $('compatModal').hidden = false;
  }

  function checkSupport(popup) {
    var warn = $('supportWarning');
    var issue = getSupportIssue();
    if (issue) {
      warn.hidden = false;
      warn.textContent = issue.body;
      if (popup) showCompatModal(issue);
      return false;
    }
    warn.hidden = true;
    return true;
  }

  function bytesFromDataView(dv) {
    var a = new Uint8Array(dv.byteLength);
    for (var i = 0; i < dv.byteLength; i++) a[i] = dv.getUint8(i);
    return a;
  }

  function onNotify(ev) {
    var bytes = bytesFromDataView(ev.target.value);
    var f = P.parsePacket(bytes);
    if (!f) return;
    if (f.incomplete) { log(bi('收到不完整 BLE 帧，已忽略', 'Incomplete BLE frame ignored'), 'err'); return; }
    logRx(f);

    if (f.cmd === CMD.SCAN_WIFI && f.payload.length > 1) {
      renderWifi(f.payload);
      var sw = waiters[f.cmd];
      if (sw) { delete waiters[f.cmd]; clearTimeout(sw.timer); sw.resolve(f); }
      return;
    }

    var w = waiters[f.cmd];
    if (w) {
      delete waiters[f.cmd];
      clearTimeout(w.timer);
      w.resolve(f);
    } else {
      log(bi('未匹配的通知: ', 'Unmatched notification: ') + f.name, 'info');
    }
  }

  function stopStatusPoll() {
    if (statusPollTimer) { clearInterval(statusPollTimer); statusPollTimer = null; }
  }

  function startStatusPoll() {
    stopStatusPoll();
    if (!state.connected) return;
    if (!isBusy && !state.otaRunning && !waiters[CMD.GET_STATUS]) {
      cmdSafe(CMD.GET_STATUS).then(function (r) { if (r) renderStatus(r.payload); });
    }
    if ($('chkAutoStatus') && $('chkAutoStatus').checked && activeTab === 'status') {
      statusPollTimer = setInterval(function () {
        if (activeTab !== 'status' || !state.connected) { stopStatusPoll(); return; }
        if (isBusy || state.otaRunning || dm.scanning || deployState.syncing || waiters[CMD.GET_STATUS]) return;
        cmdSafe(CMD.GET_STATUS).then(function (r) { if (r) renderStatus(r.payload); });
      }, 1000);
    }
  }

  function stopNetPoll(key) {
    if (netPollTimer) { clearInterval(netPollTimer); netPollTimer = null; }
    var el = $('netPollState');
    if (el) {
      el.textContent = t(key || 'netStandby');
      el.className = 'poll-pill muted';
    }
  }

  async function refreshNetNow(silent, fromAutoTimer) {
    if (!state.connected || state.otaRunning || dm.scanning || deployState.syncing) return;
    if (fromAutoTimer && isBusy) return;
    if (waiters[CMD.NET_INFO]) return;
    try {
      var r = await send(CMD.NET_INFO, new Uint8Array(0), 5000);
      renderNetwork(r.payload);
    } catch (e) {
      if (!silent) log(bi('网络状态查询失败: ', 'Network query failed: ') + errMsg(e), 'err');
    }
  }

  function startNetPoll() {
    stopNetPoll();
    if (!state.connected) {
      stopNetPoll('netNotConn');
      return;
    }
    refreshNetNow(false, false);
    if ($('chkAutoNet') && $('chkAutoNet').checked) {
      var el = $('netPollState');
      if (el) { el.textContent = t('netPolling'); el.className = 'poll-pill active'; }
      netPollTimer = setInterval(function () {
        if (activeTab !== 'network' || !state.connected) { stopNetPoll(); return; }
        refreshNetNow(true, true);
      }, 4000);
    } else {
      stopNetPoll('netPaused');
    }
  }

  async function setupDevice(dev, srv, found) {
    state.device = dev;
    state.server = srv;
    state.service = found.service;
    state.writeChar = found.writeChar;
    state.notifyChar = found.notifyChar;
    state.connected = true;
    autoRetry = 0;

    if (!dev.__bleListenerAdded) {
      dev.addEventListener('gattserverdisconnected', function () {
        state.connected = false;
        state.accessLocked = false;
        if ($('bleLockBanner')) $('bleLockBanner').hidden = true;
        state.writeChar = state.notifyChar = state.service = state.server = null;
        Object.keys(waiters).forEach(function (k) {
          var w = waiters[k];
          delete waiters[k];
          clearTimeout(w.timer);
          w.reject(new Error(t('errDisconnected')));
        });
        stopStatusPoll();
        stopNetPoll('netDisconnected');
        setConn('off', 'connLost');
        log(t('errDisconnected'), 'err');
        busy(false);
        autoReconnect();
      });
      dev.__bleListenerAdded = true;
    }

    await enqueueGatt(function () { return state.notifyChar.startNotifications(); });
    state.notifyChar.addEventListener('characteristicvaluechanged', onNotify);

    $('devName').textContent = dev.name || bi('(未命名设备)', '(Unnamed Device)');
    $('devMeta').textContent = 'SVC ' + found.service.uuid + ' | W ' + found.writeChar.uuid + ' | N ' + found.notifyChar.uuid;
    setConn('on', 'connConnected');
    log(bi('连接成功: ', 'Connected: ') + (dev.name || dev.id), 'info');
    log('SVC: ' + found.service.uuid + ' | W: ' + found.writeChar.uuid + ' | N: ' + found.notifyChar.uuid, 'info');
    $('deploySyncHint').textContent = t('deployHintConnected');
    // 异步读取设备标识信息并同步绑定到当前选中项目
    if (window.ElevatorSync) {
      var devMetaInfo = { bleName: dev.name || '', deviceId: dev.name || dev.id || '' };
      (async function () {
        try {
          if (!state.otaRunning) {
            var di = await send(CMD.DEVICE_INFO, new Uint8Array(0), 3000);
            if (di && di.payload) {
              var parsedDi = P.parseDeviceInfo(di.payload);
              if (parsedDi.version) devMetaInfo.fwVersion = parsedDi.version;
            }
          }
        } catch (e) {}
        try {
          if (!state.otaRunning) {
            var oi = await send(CMD.OTA_INFO, new Uint8Array(0), 3500);
            if (oi && oi.payload) {
              var parsedOi = P.parseOtaInfo(oi.payload);
              if (parsedOi.uuid) { devMetaInfo.deviceId = parsedOi.uuid; devMetaInfo.imei = parsedOi.uuid; }
              if (parsedOi.iccid) devMetaInfo.iccid = parsedOi.iccid;
            }
          }
        } catch (e) {}
        if (typeof window.ElevatorSync.verifyDeviceAccess === 'function') {
          var check = await window.ElevatorSync.verifyDeviceAccess(devMetaInfo);
          if (check && check.allowed === false) {
            state.accessLocked = true;
            stopStatusPoll();
            stopNetPoll();
            busy(true);
            var lb = $('bleLockBanner');
            if (lb) {
              lb.textContent = '🔒 ' + check.message;
              lb.hidden = false;
            }
            $('deploySyncHint').textContent = check.message;
            log('🔒 ' + check.message, 'err');
            return;
          }
          state.accessLocked = false;
          if ($('bleLockBanner')) $('bleLockBanner').hidden = true;
        }
        window.ElevatorSync.onDeviceConnected(devMetaInfo, disconnect);
      })();
    }
    if (activeTab === 'network') startNetPoll();
    else if (activeTab === 'status') startStatusPoll();
  }

  async function connectWithDevice(dev) {
    busy(true); setConn('busy', 'connConnecting');
    try {
      var srv = await enqueueGatt(function () { return dev.gatt.connect(); });
      var found = await enqueueGatt(function () { return discover(srv); });
      await setupDevice(dev, srv, found);
    } catch (e) {
      log(bi('连接失败: ', 'Connection failed: ') + errMsg(e), 'err');
      setConn('off', 'connDisconnected');
    } finally {
      busy(false);
    }
  }

  function autoReconnect() {
    if (!state.device || autoRetry >= 5) return;
    clearTimeout(autoReconnectTimer);
    autoRetry++;
    var delay = Math.min(1000 * autoRetry, 5000);
    log(bi('将在 ' + (delay / 1000) + 's 后用已授权设备自动重连（无需重新扫描）',
      'Auto-reconnecting with authorized device in ' + (delay / 1000) + 's…'), 'info');
    autoReconnectTimer = setTimeout(function () {
      if (!state.connected && state.device) connectWithDevice(state.device);
    }, delay);
  }

  async function connect() {
    if (!checkSupport(true)) return;
    if (window.ElevatorSync && typeof window.ElevatorSync.confirmConnectAllowed === 'function') {
      if (!window.ElevatorSync.confirmConnectAllowed()) return;
    }
    if (state.device) {
      log(bi('复用已授权设备重连: ', 'Reconnecting to authorized device: ') + (state.device.name || state.device.id), 'info');
      await connectWithDevice(state.device);
      return;
    }

    busy(true); setConn('busy', 'connConnecting');
    var allDevices = $('chkAllDevices') && $('chkAllDevices').checked;
    var opts = allDevices
      ? { acceptAllDevices: true, optionalServices: serviceCandidates() }
      : { filters: [{ namePrefix: 'ELEVATOR_CONFIG' }], optionalServices: serviceCandidates() };
    var dev;
    try {
      dev = await navigator.bluetooth.requestDevice(opts);
    } catch (e) {
      var msg = e && e.message ? e.message : String(e);
      var cls = /cancel/i.test(msg) ? 'info' : 'err';
      log(errMsg(e), cls);
      setConn('off', 'connDisconnected');
      busy(false);
      return;
    }
    await connectWithDevice(dev);
  }

  async function discover(srv) {
    var services = [];
    try { services = await srv.getPrimaryServices(); } catch (e) { log(bi('枚举服务失败: ', 'Service enumeration error: ') + errMsg(e), 'info'); }
    var cand = serviceCandidates();
    for (var i = 0; i < cand.length; i++) {
      try {
        var s = await srv.getPrimaryService(cand[i]);
        var exists = services.some(function (x) { return x.uuid.toLowerCase() === s.uuid.toLowerCase(); });
        if (!exists) services.push(s);
      } catch (e) {}
    }
    for (var j = 0; j < services.length; j++) {
      var svc = services[j];
      var chars;
      try { chars = await svc.getCharacteristics(); } catch (e) { continue; }
      var w = null, n = null;
      for (var k = 0; k < chars.length; k++) {
        var c = chars[k];
        if (!n && c.properties.notify) n = c;
        if (!w && (c.properties.write || c.properties.writeWithoutResponse)) w = c;
      }
      if (w && n) return { service: svc, writeChar: w, notifyChar: n };
    }
    throw new Error(bi('未找到包含「可写 + 可通知」特征的服务', 'No GATT service found with Write + Notify characteristics'));
  }

  function disconnect() {
    autoRetry = 99;
    clearTimeout(autoReconnectTimer);
    stopStatusPoll();
    stopNetPoll('netDisconnected');
    if (state.device && state.device.gatt.connected) state.device.gatt.disconnect();
  }

  /* ---------------- 命令发送（GATT 串行 + 忙退避重试）与通知等待 ---------------- */
  function writeFrame(frame) {
    var isReadOnlyScan = frame && frame.length > 0 && (
      frame[0] === CMD.GET_RFID || frame[0] === CMD.DEVICE_INFO || frame[0] === CMD.OTA_INFO
    );
    if (state.accessLocked && !isReadOnlyScan) {
      return Promise.reject(new Error('此梯控已绑定其他用户，仅支持读卡测稳，禁止控制和保存'));
    }
    return enqueueGatt(async function () {
      var c = state.writeChar;
      if (!c) throw new Error(t('errNotConnected'));
      var useNoRsp = frame.length > 20 && c.properties.writeWithoutResponse && typeof c.writeValueWithoutResponse === 'function';
      for (var attempt = 0; attempt < 3; attempt++) {
        try {
          if (useNoRsp) return await c.writeValueWithoutResponse(frame);
          return await c.writeValue(frame);
        } catch (e) {
          var raw = e && e.message ? e.message : String(e);
          if (/already in progress/i.test(raw) && attempt < 2) {
            await sleep(180 * (attempt + 1));
            continue;
          }
          throw e;
        }
      }
    });
  }

  function sendFrame(expectedCmd, frame, timeoutMs) {
    return new Promise(function (resolve, reject) {
      if (!state.connected) return reject(new Error(t('errNotConnected')));
      if (waiters[expectedCmd]) {
        return reject(new Error(bi('命令 ' + P.cmdName(expectedCmd) + ' 正在等待响应中', 'Command ' + P.cmdName(expectedCmd) + ' is already awaiting response')));
      }
      var timer = setTimeout(function () {
        delete waiters[expectedCmd];
        reject(new Error(bi('命令 ' + P.cmdName(expectedCmd) + ' 超时（未收到通知）', 'Command ' + P.cmdName(expectedCmd) + ' timed out')));
      }, timeoutMs || 5000);
      waiters[expectedCmd] = { resolve: resolve, reject: reject, timer: timer };
      writeFrame(frame).then(function () { logTx(P.parsePacket(frame)); }).catch(function (err) {
        clearTimeout(timer); delete waiters[expectedCmd]; reject(err);
      });
    });
  }

  function send(cmd, payload, timeoutMs) {
    return sendFrame(cmd, P.buildPacket(cmd, payload || new Uint8Array(0)), timeoutMs);
  }

  function waitFor(cmd, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () {
        delete waiters[cmd];
        reject(new Error(bi('等待 ' + P.cmdName(cmd) + ' 超时', 'Timed out waiting for ' + P.cmdName(cmd))));
      }, timeoutMs || 5000);
      waiters[cmd] = { resolve: resolve, reject: reject, timer: timer };
    });
  }

  async function cmdSafe(cmd, payload, timeout) {
    if (!state.connected) { log(t('errNotConnected'), 'err'); return null; }
    try { return await send(cmd, payload, timeout); }
    catch (e) { log(P.cmdName(cmd) + bi(' 失败: ', ' failed: ') + errMsg(e), 'err'); return null; }
  }

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* ---------------- 状态、网络与配置渲染 ---------------- */
  function renderStatus(p) {
    try {
      var s = P.parseStatus(p);
      $('stFloor').textContent = s.floor;
      $('stFloorName').textContent = s.floor_name || '—';
      $('stRfid').textContent = s.rfid;
      var doorTxt = t('doorState', {
        f: s.door_f ? t('doorOpen') : t('doorClosed'),
        b: s.door_b ? t('doorOpen') : t('doorClosed')
      });
      $('stDoor').textContent = doorTxt;
      $('stLed').textContent = s.led || '—';
      $('stPress').textContent = s.press + ' Pa (' + (s.press / 1000).toFixed(2) + ' kPa)';
      $('stTemp').textContent = s.temp + ' °C';
      if ($('ctLiveFloor')) $('ctLiveFloor').textContent = s.floor + (s.floor_name ? ' (' + s.floor_name + ')' : '');
      if ($('ctLiveDoor')) $('ctLiveDoor').textContent = doorTxt;
      if ($('ctLiveLed')) $('ctLiveLed').textContent = s.led || '—';

      var ledBox = $('stLedGrid');
      if (ledBox) {
        ledBox.innerHTML = '';
        var bits = String(s.led || '').replace(/\s+/g, '');
        for (var i = 0; i < bits.length; i++) {
          var flNum = bits.length - i;
          var chip = document.createElement('span');
          chip.className = 'led-bit' + (bits[i] === '1' ? ' on' : '');
          chip.textContent = flNum + 'F';
          ledBox.appendChild(chip);
        }
      }
    } catch (e) { log(bi('解析状态失败: ', 'Status parse error: ') + errMsg(e), 'err'); }
  }

  function interpretSignal(rssi, is4G) {
    if (rssi == null || rssi === 0 || rssi === 99 || rssi < -130) {
      return {
        level: 0,
        label: is4G ? bi('无信号 / 未注册', 'No Signal / Unregistered') : bi('无有效信号 (未连或AP)', 'No RSSI (Disconnected or AP)'),
        dbmText: '— dBm'
      };
    }
    var level = 1;
    if (is4G) {
      if (rssi >= -65) level = 5;
      else if (rssi >= -75) level = 4;
      else if (rssi >= -85) level = 3;
      else if (rssi >= -95) level = 2;
      else level = 1;
    } else {
      if (rssi >= -55) level = 5;
      else if (rssi >= -65) level = 4;
      else if (rssi >= -75) level = 3;
      else if (rssi >= -85) level = 2;
      else level = 1;
    }
    var namesZh = ['', '信号很弱', '信号较弱', '信号一般', '信号良好', '信号极佳'];
    var namesEn = ['', 'Very Weak', 'Weak', 'Fair', 'Good', 'Excellent'];
    var label = I.lang === 'zh'
      ? (namesZh[level] + ' (' + level + '/5 格)')
      : (namesEn[level] + ' (' + level + '/5 Bars)');
    return { level: level, label: label, dbmText: rssi + ' dBm' };
  }

  function renderNetwork(p) {
    try {
      var n = P.parseNetwork(p);
      $('netOut').textContent = JSON.stringify(n, null, 2);

      var is4G = n.net_if === 'RNDIS' || n.net_if.toLowerCase().indexOf('rndis') >= 0;
      $('netModeBadge').textContent = is4G
        ? bi('📡 4G 模组 (RNDIS)', '📡 4G Modem (RNDIS)')
        : ('📶 WiFi (' + (n.net_if || 'STA') + ')');
      $('btnModeRndis').classList.toggle('is-current', is4G);
      $('btnModeWifi').classList.toggle('is-current', !is4G);
      if ($('netCardApn')) $('netCardApn').hidden = !is4G;
      if ($('netProvisionGrid')) $('netProvisionGrid').classList.toggle('single', !is4G);

      // 显示设备"当前实际运行"的联网通道，并给出切换需重启的提示
      if ($('netRunningMode')) {
        $('netRunningMode').textContent = is4G
          ? bi('📡 4G (RNDIS)', '📡 4G (RNDIS)')
          : ('📶 WiFi (' + (n.net_if || 'STA') + ')');
        var note = $('netModeNote');
        if (note) note.classList.toggle('is-4g', is4G);
        if ($('netRunningHint')) {
          $('netRunningHint').textContent = is4G ? t('netRunningHint4g') : t('netRunningHintWifi');
          $('netRunningHint').className = is4G ? 'muted' : 'muted';
        }
      }

      var ob = $('netOnlineBadge');
      ob.className = 'net-online-badge ' + (n.connected ? 'on' : 'down');
      ob.innerHTML = '<i class="dot-pulse"></i><span>' +
        (n.connected ? bi('在线 · 网络已就绪', 'Online · Ready') : bi('离线 · 未获取网络', 'Offline · No IP')) +
        '</span>';

      $('netIp').textContent = (n.ip && n.ip !== '0.0.0.0') ? n.ip : bi('未分配 IP', 'No IP Assigned');
      $('netFwVer').textContent = n.fw_version || '—';
      $('netUpdatedAt').textContent = new Date().toLocaleTimeString(I.lang === 'zh' ? 'zh-CN' : 'en-US', { hour12: false });

      var sig = interpretSignal(n.rssi, is4G);
      $('sigWidget').setAttribute('data-level', String(sig.level));
      $('sigQuality').textContent = sig.label;
      $('sigDbm').textContent = sig.dbmText;

      $('sigSubMeters').hidden = !is4G;
      if (is4G) {
        var rsrqTxt = '—', rsrqPct = 0;
        if (n.rsrq != null && n.rsrq !== 255) {
          if (n.rsrq < 0) {
            rsrqPct = Math.max(0, Math.min(100, Math.round(((n.rsrq + 20) / 17) * 100)));
            rsrqTxt = n.rsrq + ' dB';
          } else if (n.rsrq > 0 && n.rsrq <= 34) {
            rsrqPct = Math.round((n.rsrq / 34) * 100);
            rsrqTxt = (-19.5 + n.rsrq * 0.5).toFixed(1) + ' dB (' + bi('指数 ', 'idx ') + n.rsrq + ')';
          }
        }
        $('sigRsrq').textContent = rsrqTxt;
        $('sigRsrqBar').style.width = rsrqPct + '%';

        var snrTxt = '—', snrPct = 0;
        if (n.snr != null && n.snr !== 255) {
          snrPct = Math.max(0, Math.min(100, Math.round(((n.snr + 5) / 35) * 100)));
          var snrTag = n.snr >= 15 ? bi('极佳', 'Great') : (n.snr >= 5 ? bi('良好', 'Good') : (n.snr >= 0 ? bi('一般', 'Fair') : bi('偏低', 'Low')));
          snrTxt = n.snr + ' dB · ' + snrTag;
        }
        $('sigSnr').textContent = snrTxt;
        $('sigSnrBar').style.width = snrPct + '%';
      }

      $('netImei').textContent = n.imei || '—';
      $('netIccid').textContent = n.iccid || '—';
      $('netImsi').textContent = n.imsi || '—';
    } catch (e) {
      $('netOut').textContent = P.toHex(p);
      log(bi('解析网络状态失败: ', 'Network parse error: ') + errMsg(e), 'err');
    }
  }

  function renderWifi(p) {
    try {
      var w = P.parseScanWifi(p);
      var ul = $('wifiList'); ul.innerHTML = '';
      if (!w.status || !w.aps.length) {
        $('wifiScanStatus').textContent = bi('扫描完成，未发现可用热点或扫描失败。', 'Scan finished: no AP found or scan failed.');
        ul.innerHTML = '<li class="muted">' + bi('扫描失败或未发现 AP', 'No WiFi APs found') + '</li>';
        return;
      }
      $('wifiScanStatus').textContent = bi('发现 ' + w.aps.length + ' 个热点，点击任意热点自动填入下方配网：',
        'Found ' + w.aps.length + ' APs. Click one to fill the WiFi form below:');
      w.aps.forEach(function (ssid, i) {
        var li = document.createElement('li');
        li.className = 'wifi-item';
        var left = document.createElement('span');
        left.textContent = (i + 1) + '. 📶 ' + ssid;
        var right = document.createElement('span');
        right.className = 'pill';
        right.textContent = bi('选择', 'Select');
        li.appendChild(left);
        li.appendChild(right);
        li.addEventListener('click', function () {
          document.querySelectorAll('#wifiList .wifi-item').forEach(function (x) { x.classList.remove('selected'); });
          li.classList.add('selected');
          $('netWifiSsid').value = ssid;
          $('netWifiPass').focus();
        });
        ul.appendChild(li);
      });
      log(bi('WiFi 扫描完成: ' + w.aps.length + ' 个 AP', 'WiFi scan complete: ' + w.aps.length + ' APs'), 'info');
    } catch (e) { log(bi('解析 WiFi 结果失败: ', 'WiFi scan parse error: ') + errMsg(e), 'err'); }
  }

  async function ensureConfigLoaded() {
    if (cfgCache) return true;
    var r = await send(CMD.GET_CONFIG, new Uint8Array(0), 8000);
    renderConfig(r.payload);
    return !!cfgCache;
  }

  // 读取设备"当前实际运行"的网络模式（来自 NET_INFO，而非 NVS 配置）。
  // 注意：runNetIf 表示设备上正在使用的通道；配置里的 net_if 需重启才会生效。
  function getRunningNetIf() {
    try {
      var n = P.parseNetwork(JSON.parse($('netOut').textContent || '{}'));
      return n.net_if || '';
    } catch (e) { return ''; }
  }

  // 配网/切换模式后提示"写入 NVS 需重启才生效"，并高亮重启按钮
  function promptRebootToApply(prefix) {
    var btn = $('btnNetReboot');
    if (btn) {
      btn.classList.add('btn-pulse');
      try { btn.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
      setTimeout(function () { btn.classList.remove('btn-pulse'); }, 4500);
    }
    log(bi('⚠️ 配置已写入 NVS，但联网方式/WiFi 凭证需重启设备才会生效，请点「重启设备生效」。',
      '⚠️ Config saved to NVS. Network mode/WiFi credentials require a reboot to take effect.'), 'info');
    return prefix + bi(' —— 请点「🔁 重启设备生效」后才会真正切换/连接。',
      ' — Click "Reboot to Apply" to switch/connect.');
  }

  async function switchNetMode(targetIf) {
    if (!state.connected) { log(t('errNotConnected'), 'err'); return; }
    busy(true);
    try {
      await ensureConfigLoaded();
      // 仅写 debug_en + net_if，避免触碰 APN 等字段触发无关的 4G 同步报错
      var c = collectConfig();
      await send(CMD.SET_CONFIG, P.buildConfigNetIf(c, targetIf), 8000);
      $('cfg_net_if').value = targetIf;
      if (cfgCache) cfgCache.net_if = targetIf;
      log(bi('已写入联网方式 ' + targetIf + '（需重启生效）', 'Saved net_if=' + targetIf + ' (reboot required)'), 'info');
      $('netProvisionMsg').textContent = promptRebootToApply(
        bi('已写入联网方式: ', 'Saved net_if: ') + targetIf);
      await refreshNetNow(true);
    } catch (e) {
      var m = errMsg(e);
      log(bi('切换联网模式失败: ', 'Mode switch failed: ') + m, 'err');
      $('netProvisionMsg').textContent = bi('切换失败: ', 'Switch failed: ') + m;
    } finally {
      busy(false);
    }
  }

  async function quickSaveWifi() {
    if (!state.connected) { log(t('errNotConnected'), 'err'); return; }
    var ssid = $('netWifiSsid').value.trim();
    var pass = $('netWifiPass').value;
    if (!ssid) {
      $('netProvisionMsg').textContent = bi('请先输入或点选一个 WiFi SSID', 'Enter or select a WiFi SSID first');
      $('netWifiSsid').focus();
      return;
    }
    busy(true);
    try {
      await ensureConfigLoaded();
      // 关键修正：只发最小配网帧（debug_en + net_if + ssid + pass）。
      // 固件 handle_config_set() 对 APN 等后续字段是"有数据才处理"，
      // 截断后 APN 不会被下发，从根本上避免 WIFI 模式下误触发 usb_rndis_4g_set_apn()。
      var runningIf = getRunningNetIf();
      var c = collectConfig();
      c.net_if = 'WIFI';
      c.wifi_ssid = ssid;
      c.wifi_pass = pass;
      await send(CMD.SET_CONFIG, P.buildConfigWifi(c), 8000);

      $('cfg_net_if').value = 'WIFI';
      $('cfg_wifi_ssid').value = ssid;
      $('cfg_wifi_pass').value = pass;
      if (cfgCache) {
        cfgCache.net_if = 'WIFI';
        cfgCache.wifi_ssid = ssid;
        cfgCache.wifi_pass = pass;
      }

      var switchHint = (runningIf && runningIf !== 'WIFI')
        ? bi('（设备当前运行在 ' + runningIf + '，已写入为 WIFI，必须重启才会切换）',
            '(Device is running ' + runningIf + '; saved as WIFI, reboot required to switch)')
        : '';
      $('netProvisionMsg').textContent = promptRebootToApply(
        bi('✅ 已保存 WiFi「' + ssid + '」' + switchHint,
          '✅ Saved WiFi "' + ssid + '"' + switchHint));
      log(bi('WiFi 最小配网帧写入成功（未下发 APN，避免触发 4G 同步）: ', 'WiFi minimal provisioning written (APN omitted): ') + ssid, 'info');
      await refreshNetNow(true);
    } catch (e) {
      var m = errMsg(e);
      $('netProvisionMsg').textContent = bi('写入失败: ', 'Save failed: ') + m;
      log(bi('WiFi 配网写入失败: ', 'WiFi save failed: ') + m, 'err');
    } finally {
      busy(false);
    }
  }

  var CFG_FIELDS = [
    ['cfg_debug_en', 'debug_en', 'n'], ['cfg_net_if', 'net_if', 's'],
    ['cfg_wifi_ssid', 'wifi_ssid', 's'], ['cfg_wifi_pass', 'wifi_pass', 's'],
    ['cfg_mqtt_server', 'mqtt_server', 's'], ['cfg_mqtt_port', 'mqtt_port', 'n'],
    ['cfg_mqtt_clientid', 'mqtt_clientid', 's'], ['cfg_mqtt_user', 'mqtt_user', 's'],
    ['cfg_mqtt_pass', 'mqtt_pass', 's'], ['cfg_floor_top', 'floor_top', 'n'],
    ['cfg_led_inverse', 'led_inverse', 'n'], ['cfg_door_inverse', 'door_inverse', 'n'],
    ['cfg_normal_time', 'normal_time', 'n'], ['cfg_keep_time', 'keep_time', 'n'],
    ['cfg_call_timeout', 'call_timeout', 'n'], ['cfg_keytype_floor', 'keytype_floor', 'n'],
    ['cfg_keytype_open', 'keytype_open', 'n'], ['cfg_lora_type', 'lora_type', 's'],
    ['cfg_lora_channel', 'lora_channel', 'n'], ['cfg_relay_addr', 'relay_addr', 'n'],
    ['cfg_relay_ch', 'relay_ch', 'n'], ['cfg_relay_enable', 'relay_enable', 'n'],
    ['cfg_buzzer_enable', 'buzzer_enable', 'n'], ['cfg_dns1', 'dns1', 's'],
    ['cfg_dns2', 'dns2', 's'], ['cfg_apn', 'apn', 's'],
    ['cfg_door_f_valid', 'door_f_valid', 'n'], ['cfg_door_b_valid', 'door_b_valid', 'n']
  ];
  var cfgCache = null;

  function renderConfig(p) {
    try {
      var c = P.parseConfig(p); cfgCache = c;
      CFG_FIELDS.forEach(function (f) {
        var el = $(f[0]); if (!el) return;
        el.value = c[f[1]] == null ? '' : c[f[1]];
      });
      applyConfigVisibility();
      $('cfgStatus').textContent = bi(
        '已读取配置（状态字节 ' + c.status + '）。修改后点击“写入配置”。',
        'Config loaded (status ' + c.status + '). Edit and click "Write Config".');
      if (c.floor_top >= 2 && c.floor_top <= 93) {
        deployState.floorTop = c.floor_top;
        $('deployFloorTop').value = c.floor_top;
        renderDeployBoard();
        setCallTestFloorTop(c.floor_top);
      }
      log(bi('配置解析完成，floor_top=' + c.floor_top + ', net_if=' + c.net_if + '（敏感字段已隐藏）',
        'Config parsed: floor_top=' + c.floor_top + ', net_if=' + c.net_if + ' (sensitive fields masked)'), 'info');
    } catch (e) { log(bi('解析配置失败: ', 'Config parse error: ') + errMsg(e), 'err'); }
  }

  function applyConfigVisibility() {
    ADV_FIELDS.forEach(function (id, i) {
      var el = $(id); if (!el) return;
      if (state.advancedUnlocked) {
        el.disabled = false;
        el.type = (id === 'cfg_mqtt_pass') ? 'password' : 'text';
        el.value = cfgCache ? (cfgCache[ADV_KEYS[i]] || '') : (el.value || '');
      } else {
        el.disabled = true;
        el.type = 'text';
        var real = cfgCache ? cfgCache[ADV_KEYS[i]] : '';
        el.value = real ? '••••••••' : '';
      }
    });
    $('btnAdvUnlock').hidden = state.advancedUnlocked;
    $('btnAdvLock').hidden = !state.advancedUnlocked;
  }

  function collectConfig() {
    var c = {};
    CFG_FIELDS.forEach(function (f) {
      var el = $(f[0]); if (!el) return;
      var advIndex = ADV_FIELDS.indexOf(f[0]);
      if (advIndex >= 0 && !state.advancedUnlocked) {
        c[f[1]] = cfgCache ? (cfgCache[f[1]] == null ? '' : cfgCache[f[1]]) : '';
      } else {
        c[f[1]] = f[2] === 'n' ? (parseInt(el.value, 10) || 0) : el.value;
      }
    });
    return c;
  }

  /* ---------------- 楼层部署 & 重复标签诊断 ---------------- */
  var deployState = {
    floorTop: 16,
    floors: {},
    filter: 'all',
    reverse: false,
    syncing: false,
    diagnosedOnce: false
  };

  function normHex(hex) {
    return String(hex || '').replace(/[\s:,]/g, '').toUpperCase();
  }

  function ensureFloorObj(idx) {
    if (!deployState.floors[idx]) {
      deployState.floors[idx] = {
        index: idx,
        name: idx + 'F',
        slots: ['', '', '', ''],
        loaded: false
      };
    }
    return deployState.floors[idx];
  }

  function storeFloorFromGet(f) {
    var obj = ensureFloorObj(f.index);
    obj.name = f.name || (f.index + 'F');
    var slots = ['', '', '', ''];
    for (var s = 0; s < MAX_SLOTS; s++) {
      slots[s] = f.slots && f.slots[s] ? normHex(f.slots[s]) : '';
    }
    obj.slots = slots;
    obj.loaded = true;
    return obj;
  }

  function analyzeDuplicates() {
    var tagIndex = {};
    var emptyFloors = [];
    var configuredFloors = 0;
    var totalTags = 0;
    var loadedCount = 0;

    for (var i = 1; i <= deployState.floorTop; i++) {
      var fl = deployState.floors[i];
      if (!fl || !fl.loaded) {
        emptyFloors.push(i);
        continue;
      }
      loadedCount++;
      var hasAny = false;
      for (var s = 0; s < MAX_SLOTS; s++) {
        var hex = normHex(fl.slots[s]);
        if (!hex) continue;
        hasAny = true;
        totalTags++;
        if (!tagIndex[hex]) tagIndex[hex] = [];
        tagIndex[hex].push({ floor: i, floorName: fl.name, slot: s });
      }
      if (hasAny) configuredFloors++;
      else emptyFloors.push(i);
    }

    var conflicts = [];
    var dupHexSet = {};
    Object.keys(tagIndex).forEach(function (hex) {
      if (tagIndex[hex].length > 1) {
        dupHexSet[hex] = true;
        conflicts.push({ hex: hex, locations: tagIndex[hex] });
      }
    });

    return {
      floorTop: deployState.floorTop,
      loadedCount: loadedCount,
      configuredFloors: configuredFloors,
      totalTags: totalTags,
      emptyFloors: emptyFloors,
      tagIndex: tagIndex,
      dupHexSet: dupHexSet,
      conflicts: conflicts
    };
  }

  function shortHex(hex) {
    if (!hex) return t('slotEmpty');
    return hex.length > 12 ? (hex.slice(0, 4) + '…' + hex.slice(-8)) : hex;
  }

  function renderDeployBoard() {
    var diag = analyzeDuplicates();
    var top = deployState.floorTop;

    $('statConfigured').textContent = diag.configuredFloors + ' / ' + top;
    $('deployProgressBar').style.width = (top > 0 ? Math.round((diag.configuredFloors / top) * 100) : 0) + '%';
    $('statTotalTags').textContent = t('statTotalTagsVal', { n: diag.totalTags });

    var dupEl = $('statDupCount');
    var dupPill = $('statDupPill');
    if (diag.conflicts.length > 0) {
      dupEl.textContent = t('statDupCount', { n: diag.conflicts.length });
      dupEl.className = 'err-text';
      dupPill.classList.add('has-dup');
    } else if (diag.loadedCount === 0 && !deployState.diagnosedOnce) {
      dupEl.textContent = t('statDupPending');
      dupEl.className = 'muted';
      dupPill.classList.remove('has-dup');
    } else {
      dupEl.textContent = t('statDupClean');
      dupEl.className = 'ok-text';
      dupPill.classList.remove('has-dup');
    }

    var list = $('deployFloorList');
    list.innerHTML = '';
    var indices = [];
    for (var i = 1; i <= top; i++) indices.push(i);
    if (deployState.reverse) indices.reverse();

    var rendered = 0;
    indices.forEach(function (idx) {
      var fl = ensureFloorObj(idx);
      var activeSlots = fl.slots.filter(Boolean).length;
      var hasDup = fl.slots.some(function (h) { return h && diag.dupHexSet[h]; });

      if (deployState.filter === 'empty' && activeSlots > 0) return;
      if (deployState.filter === 'done' && activeSlots === 0) return;
      if (deployState.filter === 'dup' && !hasDup) return;

      rendered++;
      var card = document.createElement('div');
      card.className = 'floor-card ' + (hasDup ? 'is-dup' : (activeSlots > 0 ? 'is-done' : 'is-empty'));
      card.id = 'floor-card-' + idx;

      var topRow = document.createElement('div');
      topRow.className = 'fc-top';

      var idWrap = document.createElement('div');
      idWrap.className = 'fc-id';
      var badge = document.createElement('span');
      badge.className = 'floor-badge';
      badge.textContent = idx + 'F';
      var title = document.createElement('span');
      title.className = 'floor-title';
      title.textContent = fl.loaded ? fl.name : t('floorUnread', { name: fl.name });
      idWrap.appendChild(badge);
      idWrap.appendChild(title);

      var statusBadge = document.createElement('span');
      if (hasDup) {
        statusBadge.className = 'fc-status dup';
        statusBadge.textContent = t('floorDupBadge');
      } else if (activeSlots > 0) {
        statusBadge.className = 'fc-status ok';
        statusBadge.textContent = t('floorDoneBadge', { n: activeSlots });
      } else {
        statusBadge.className = 'fc-status empty';
        statusBadge.textContent = fl.loaded ? t('floorEmptyBadge') : t('floorUnsyncedBadge');
      }
      topRow.appendChild(idWrap);
      topRow.appendChild(statusBadge);
      card.appendChild(topRow);

      var slotsGrid = document.createElement('div');
      slotsGrid.className = 'fc-slots';
      for (var s = 0; s < MAX_SLOTS; s++) {
        var hex = fl.slots[s];
        var chip = document.createElement('div');
        var isDupSlot = !!(hex && diag.dupHexSet[hex]);
        chip.className = 'slot-chip' + (hex ? '' : ' empty') + (isDupSlot ? ' dup' : '');
        if (hex) chip.title = 'Slot ' + s + ': ' + hex;

        var sIdx = document.createElement('span');
        sIdx.className = 'slot-idx';
        sIdx.textContent = '#' + s;

        var sHex = document.createElement('span');
        sHex.className = 'slot-hex';
        sHex.textContent = hex ? shortHex(hex) : t('slotEmpty');
        chip.appendChild(sIdx);
        chip.appendChild(sHex);
        slotsGrid.appendChild(chip);
      }
      card.appendChild(slotsGrid);

      var actions = document.createElement('div');
      actions.className = 'fc-actions';
      var btnRead = document.createElement('button');
      btnRead.className = 'btn btn-primary btn-sm';
      btnRead.type = 'button';
      btnRead.textContent = t('btnScanAndAdd');
      btnRead.addEventListener('click', (function (floorNum) {
        return function () { openDeployModal(floorNum); };
      })(idx));
      actions.appendChild(btnRead);
      card.appendChild(actions);

      list.appendChild(card);
    });

    if (rendered === 0) {
      var emptyMsg = document.createElement('p');
      emptyMsg.className = 'muted';
      emptyMsg.textContent = t('noFloorMatch');
      list.appendChild(emptyMsg);
    }

    if (!$('dupReportCard').hidden) renderDupReport(diag);
  }

  function renderDupReport(diag) {
    diag = diag || analyzeDuplicates();
    var card = $('dupReportCard');
    var body = $('dupReportBody');
    card.hidden = false;
    body.innerHTML = '';

    var summary = document.createElement('p');
    summary.className = 'hint';
    if (I.lang === 'zh') {
      summary.innerHTML = '已检查 <strong>' + diag.loadedCount + ' / ' + diag.floorTop + '</strong> 层，共 <strong>' +
        diag.totalTags + '</strong> 个已保存标签，发现 <strong class="' +
        (diag.conflicts.length ? 'err-text' : 'ok-text') + '">' + diag.conflicts.length + ' 组重复</strong>。' +
        (diag.emptyFloors.length ? (' 未录标签楼层：' + diag.emptyFloors.map(function (n) { return n + 'F'; }).join(', ')) : ' 所有楼层均已配置标签！');
    } else {
      summary.innerHTML = 'Checked <strong>' + diag.loadedCount + ' / ' + diag.floorTop + '</strong> floors, <strong>' +
        diag.totalTags + '</strong> saved tags, found <strong class="' +
        (diag.conflicts.length ? 'err-text' : 'ok-text') + '">' + diag.conflicts.length + ' duplicate group(s)</strong>.' +
        (diag.emptyFloors.length ? (' Empty floors: ' + diag.emptyFloors.map(function (n) { return n + 'F'; }).join(', ')) : ' All floors configured!');
    }
    body.appendChild(summary);

    if (diag.conflicts.length === 0) {
      var okBox = document.createElement('div');
      okBox.className = 'dup-banner ok';
      okBox.textContent = diag.loadedCount < diag.floorTop
        ? bi('✅ 当前已读取楼层中未发现重复标签（部分楼层尚未从设备同步，建议连接后点击「同步配置与楼层」完整校验）。',
             '✅ No duplicates among loaded floors (sync all floors after connecting for full verification).')
        : bi('✅ 全部 ' + diag.floorTop + ' 层排查完毕，所有已录入 RFID 标签均唯一，无跨层或同层重复！',
             '✅ All ' + diag.floorTop + ' floors verified: every enrolled RFID tag is unique.');
      body.appendChild(okBox);
      return;
    }

    diag.conflicts.forEach(function (c) {
      var item = document.createElement('div');
      item.className = 'diag-item';
      var head = document.createElement('div');
      head.innerHTML = '<strong class="err-text">⛔ ' + bi('重复标签：', 'Duplicate Tag: ') + '</strong><span class="mono">' +
        c.hex + '</span> <span class="muted">(' + bi('出现 ' + c.locations.length + ' 次', c.locations.length + 'x') + ')</span>';
      item.appendChild(head);

      var locs = document.createElement('div');
      locs.className = 'diag-locs';
      c.locations.forEach(function (loc) {
        var btnJump = document.createElement('button');
        btnJump.className = 'diag-loc-btn';
        btnJump.type = 'button';
        btnJump.textContent = loc.floor + 'F (' + loc.floorName + ') · ' + bi('槽位 ', 'Slot ') + loc.slot + ' → ' + bi('处理', 'Fix');
        btnJump.addEventListener('click', function () {
          openDeployModal(loc.floor, loc.slot);
        });
        locs.appendChild(btnJump);
      });
      item.appendChild(locs);
      body.appendChild(item);
    });
  }

  async function syncFloorsRange(from, to) {
    for (var i = from; i <= to; i++) {
      $('deploySyncHint').textContent = bi('正在同步楼层 ' + i + ' / ' + to + '…', 'Syncing floor ' + i + ' / ' + to + '…');
      var r = await send(CMD.GET_FLOOR, new Uint8Array([i]), 5000);
      var f = P.parseFloorGet(r.payload);
      if (f.ok) storeFloorFromGet(f);
      renderDeployBoard();
    }
  }

  async function syncDeployAll(openReportAfter) {
    if (!state.connected) {
      log(t('errNotConnected'), 'err');
      return false;
    }
    if (deployState.syncing) return false;
    deployState.syncing = true;
    busy(true);
    try {
      $('deploySyncHint').textContent = bi('正在读取设备配置 (floor_top)…', 'Reading device config (floor_top)…');
      var cfgResp = await send(CMD.GET_CONFIG, new Uint8Array(0), 8000);
      renderConfig(cfgResp.payload);

      await syncFloorsRange(1, deployState.floorTop);
      deployState.diagnosedOnce = true;
      var diag = analyzeDuplicates();
      renderDeployBoard();
      if (diag.conflicts.length > 0 || openReportAfter) {
        renderDupReport(diag);
      }
      $('deploySyncHint').textContent = bi(
        '同步完成：共 ' + deployState.floorTop + ' 层，已录 ' + diag.configuredFloors + ' 层' +
          (diag.conflicts.length ? ('，发现 ' + diag.conflicts.length + ' 处重复冲突！') : '，无重复标签 ✓'),
        'Synced ' + deployState.floorTop + ' floors (' + diag.configuredFloors + ' configured)' +
          (diag.conflicts.length ? (', ' + diag.conflicts.length + ' duplicate conflicts!') : ', no duplicates ✓'));
      log(bi('部署数据同步完成，floor_top=' + deployState.floorTop + ', 重复组=' + diag.conflicts.length,
        'Deployment sync done: floor_top=' + deployState.floorTop + ', duplicates=' + diag.conflicts.length), 'info');
      if (window.ElevatorSync && typeof window.__elevatorBuildDeploySnapshot === 'function') {
        window.ElevatorSync.syncDeployment(window.__elevatorBuildDeploySnapshot('deploy_sync'));
      }
      return true;
    } catch (e) {
      var m = errMsg(e);
      log(bi('同步楼层失败: ', 'Floor sync failed: ') + m, 'err');
      $('deploySyncHint').textContent = bi('同步中断：', 'Sync interrupted: ') + m;
      return false;
    } finally {
      deployState.syncing = false;
      busy(false);
    }
  }

  async function clearAllDeploySlots() {
    if (!state.connected) { log(t('errNotConnected'), 'err'); return; }
    if (deployState.syncing || dm.scanning) return;

    var preCount = 0;
    if (deployState.diagnosedOnce) {
      for (var p = 1; p <= deployState.floorTop; p++) {
        var pf = deployState.floors[p];
        if (!pf) continue;
        for (var ps = 0; ps < MAX_SLOTS; ps++) { if (pf.slots[ps]) preCount++; }
      }
      if (preCount === 0) {
        var emptyMsg = bi('所有楼层当前均无标签，无需清空。', 'All floors are already empty; nothing to clear.');
        $('deploySyncHint').textContent = emptyMsg;
        log(emptyMsg, 'info');
        return;
      }
    }

    var askMsg = deployState.diagnosedOnce
      ? bi(
          '确定清空第 1–' + deployState.floorTop + ' 层全部 ' + preCount + ' 个已录 RFID 标签槽吗？（楼层名称将保留，此操作不可撤销）',
          'Clear all ' + preCount + ' RFID slot(s) across Floors 1–' + deployState.floorTop + '? (Floor names are preserved; cannot be undone.)')
      : bi(
          '尚未同步楼层数据，将先读取配置与全部楼层并清空所有已写入的 RFID 标签槽（楼层名称将保留），确定继续？',
          'Floors are not synced yet. Sync config/floors first and clear all saved RFID tag slots (floor names preserved). Continue?');
    if (!confirm(askMsg)) return;

    deployState.syncing = true;
    busy(true);
    var deleted = 0;
    try {
      if (!deployState.diagnosedOnce) {
        $('deploySyncHint').textContent = bi('正在读取设备配置与楼层…', 'Reading device config and floors…');
        var cfgResp = await send(CMD.GET_CONFIG, new Uint8Array(0), 8000);
        renderConfig(cfgResp.payload);
        await syncFloorsRange(1, deployState.floorTop);
      }

      var top = deployState.floorTop;
      for (var idx = 1; idx <= top; idx++) {
        var fl = deployState.floors[idx];
        if (!fl) continue;
        var slotsDesc = [];
        for (var s = MAX_SLOTS - 1; s >= 0; s--) {
          if (fl.slots[s]) slotsDesc.push(s);
        }
        if (!slotsDesc.length) continue;

        $('deploySyncHint').textContent = bi(
          '正在清空第 ' + idx + ' / ' + top + ' 层标签槽（' + slotsDesc.length + ' 个）…',
          'Clearing Floor ' + idx + ' / ' + top + ' (' + slotsDesc.length + ' slot(s))…');
        for (var j = 0; j < slotsDesc.length; j++) {
          var dr = await send(CMD.DEL_FLOOR_RFID, P.buildFloorRfidDel(idx, slotsDesc[j]), 5000);
          var ok = P.parseSimple(dr.payload).status;
          if (!ok) {
            throw new Error(bi('第 ' + idx + ' 层槽位 ' + slotsDesc[j] + ' 删除失败',
              'Failed to delete Floor ' + idx + ' slot ' + slotsDesc[j]));
          }
          deleted++;
        }
        var gr = await send(CMD.GET_FLOOR, new Uint8Array([idx]), 5000);
        var parsed = P.parseFloorGet(gr.payload);
        if (parsed.ok) storeFloorFromGet(parsed);
        renderDeployBoard();
      }

      deployState.diagnosedOnce = true;
      var diag = analyzeDuplicates();
      renderDeployBoard();
      if (diag.conflicts.length === 0) $('dupReportCard').hidden = true;
      else renderDupReport(diag);

      var doneMsg = deleted === 0
        ? bi('所有楼层当前均为空槽位，无需清空。', 'All floors are already empty; nothing to clear.')
        : bi('✅ 已一键清空第 1–' + top + ' 层全部标签槽（共删除 ' + deleted + ' 个标签，楼层名称已保留）。',
            '✅ Cleared ' + deleted + ' RFID slot(s) across Floors 1–' + top + ' (floor names kept).');
      $('deploySyncHint').textContent = doneMsg;
      log(doneMsg, 'info');
    } catch (e) {
      var m = errMsg(e);
      log(bi('一键清空标签槽失败: ', 'Clear all slots failed: ') + m, 'err');
      $('deploySyncHint').textContent = bi('清空中断（已删 ' + deleted + ' 个）：', 'Clear interrupted (' + deleted + ' deleted): ') + m;
    } finally {
      deployState.syncing = false;
      busy(false);
    }
  }

  async function applyFloorTop() {
    var top = parseInt($('deployFloorTop').value, 10);
    if (isNaN(top) || top < 2 || top > 93) {
      log(bi('最高楼层范围必须在 2 到 93 之间（固件限制）', 'Top floor must be between 2 and 93 (firmware limit)'), 'err');
      $('deployFloorTop').focus();
      return;
    }
    if (!state.connected) {
      deployState.floorTop = top;
      setCallTestFloorTop(top);
      renderDeployBoard();
      $('deploySyncHint').textContent = bi(
        '当前未连接设备，已预览 ' + top + ' 层视图；连接后点「应用设置」写入设备。',
        'Previewing ' + top + ' floors offline; connect and click "Apply" to save to device.');
      return;
    }

    busy(true);
    try {
      if (!cfgCache) {
        $('deploySyncHint').textContent = bi('首次修改前先读取设备原配置…', 'Loading existing device config first…');
        var r0 = await send(CMD.GET_CONFIG, new Uint8Array(0), 8000);
        renderConfig(r0.payload);
      }
      $('cfg_floor_top').value = top;
      if (cfgCache) cfgCache.floor_top = top;

      var cfgObj = collectConfig();
      cfgObj.floor_top = top;
      await send(CMD.SET_CONFIG, P.buildConfig(cfgObj), 8000);

      deployState.floorTop = top;
      setCallTestFloorTop(top);
      $('cfgStatus').textContent = bi('最高楼层已更新为 ' + top + ' 并写入设备。', 'Top floor updated to ' + top + ' and written to device.');
      log(bi('最高楼层已保存到设备: floor_top=', 'Saved floor_top=') + top, 'info');
      await syncFloorsRange(1, top);
      deployState.diagnosedOnce = true;
      renderDeployBoard();
      $('deploySyncHint').textContent = bi(
        '最高楼层已保存为 ' + top + ' 层，并完成全部楼层同步。',
        'Saved top floor = ' + top + ' and synced all floors.');
    } catch (e) {
      var m = errMsg(e);
      log(bi('设置最高楼层失败: ', 'Failed to set top floor: ') + m, 'err');
      $('deploySyncHint').textContent = bi('设置最高楼层失败: ', 'Failed to set top floor: ') + m;
    } finally {
      busy(false);
    }
  }

  /* ---------------- 动画读卡稳定性测试 & 多标签智能诊断弹窗 ---------------- */
  var SCAN_PLANS = {
    1: { total: 10, intervalMs: 220, defaultPerTag: 9, defaultMinStable: 1 },
    2: { total: 16, intervalMs: 240, defaultPerTag: 4, defaultMinStable: 2 },
    3: { total: 22, intervalMs: 240, defaultPerTag: 3, defaultMinStable: 2 },
    4: { total: 28, intervalMs: 240, defaultPerTag: 3, defaultMinStable: 2 }
  };

  var dm = {
    floor: 1,
    targetSlot: 0,
    expectedCount: 1,
    scanning: false,
    scanAbort: false,
    lastScan: null
  };

  function getScanPlan(n) { return SCAN_PLANS[n] || SCAN_PLANS[1]; }

  function planLabel(n) {
    var p = getScanPlan(n);
    var sec = ((p.total * (p.intervalMs + 20)) / 1000).toFixed(1);
    return n === 1
      ? bi(p.total + ' 次采样（约 ' + sec + 's）', p.total + ' polls (~' + sec + 's)')
      : bi(p.total + ' 次延长采样（约 ' + sec + 's）', p.total + ' extended polls (~' + sec + 's)');
  }

  function setStage(kind, orb, title, sub) {
    var st = $('dmStage');
    st.setAttribute('data-state', kind);
    $('dmOrb').textContent = orb;
    $('dmStageTitle').textContent = title;
    $('dmStageSub').textContent = sub;
  }

  function renderSampleDots(results, total) {
    total = total || getScanPlan(dm.expectedCount).total;
    var box = $('dmSamples');
    box.innerHTML = '';
    for (var i = 0; i < total; i++) {
      var d = document.createElement('div');
      var item = results && results[i];
      d.className = 'sdot' + (item ? (' ' + item.cls) : '');
      d.textContent = item ? item.label : String(i + 1);
      if (item && item.title) d.title = item.title;
      box.appendChild(d);
    }
  }

  function refreshExpectedPillsText() {
    document.querySelectorAll('#dmExpectedPills .cpill').forEach(function (b) {
      var n = parseInt(b.dataset.n, 10);
      b.textContent = n === 1
        ? bi('1 个（单标签）', '1 (Single)')
        : bi(n + ' 个', n + ' Tags');
    });
    var thr = $('dmThreshold');
    if (thr && thr.options.length >= 2) {
      thr.options[0].textContent = bi('超过 8 次（≥ 9 / 10，推荐）', '> 8 hits (≥ 9/10, Rec.)');
      thr.options[1].textContent = bi('至少 8 次（≥ 8 / 10）', 'At least 8 (≥ 8/10)');
    }
  }

  function populateMultiPolicyOptions(n) {
    var plan = getScanPlan(n);
    var minSel = $('dmMinStable');
    var hitSel = $('dmPerTagHits');
    minSel.innerHTML = '';
    for (var k = 2; k <= n; k++) {
      var opt = document.createElement('option');
      opt.value = String(k);
      opt.textContent = bi('至少 ' + k + ' / ' + n + ' 个稳定' + (k === plan.defaultMinStable ? '（默认）' : ''),
        '≥ ' + k + ' / ' + n + ' stable' + (k === plan.defaultMinStable ? ' (Default)' : ''));
      if (k === plan.defaultMinStable) opt.selected = true;
      minSel.appendChild(opt);
    }
    hitSel.innerHTML = '';
    for (var h = 2; h <= 6; h++) {
      var optH = document.createElement('option');
      optH.value = String(h);
      optH.textContent = bi('≥ ' + h + ' / ' + plan.total + ' 次' + (h === plan.defaultPerTag ? '（推荐）' : ''),
        '≥ ' + h + ' / ' + plan.total + (h === plan.defaultPerTag ? ' (Rec.)' : ''));
      if (h === plan.defaultPerTag) optH.selected = true;
      hitSel.appendChild(optH);
    }
  }

  function updatePolicyUI() {
    refreshExpectedPillsText();
    var n = dm.expectedCount;
    var plan = getScanPlan(n);
    document.querySelectorAll('#dmExpectedPills .cpill').forEach(function (b) {
      b.classList.toggle('active', parseInt(b.dataset.n, 10) === n);
    });
    $('dmSingleOpts').hidden = n > 1;
    $('dmMultiOpts').hidden = n === 1;
    $('dmSampleLabel').textContent = planLabel(n);
    $('btnDmScan').textContent = dm.scanning
      ? bi('⏹ 停止测试', '⏹ Stop Test')
      : bi('📡 开始 ' + plan.total + ' 次测稳读卡', '📡 Run ' + plan.total + '-Poll Stability');

    if (n === 1) {
      var thr = parseInt($('dmThreshold').value, 10) || 9;
      $('dmPolicySummary').textContent = bi('策略：单卡读回 ≥ ' + thr + '/10 次且全楼层唯一',
        'Policy: single tag ≥ ' + thr + '/10 & globally unique');
      $('dmCandidateLabel').textContent = bi('识别到的标签 EPC (HEX，亦可手动输入单槽核验)', 'Detected Tag EPC (HEX, or enter manually)');
      $('dmSlotsTitle').textContent = bi('写入槽位（单标签点击选择目标槽位）：', 'Target Slot (click to pick slot 0–3):');
    } else {
      var minSt = parseInt($('dmMinStable').value, 10) || plan.defaultMinStable;
      var perHit = parseInt($('dmPerTagHits').value, 10) || plan.defaultPerTag;
      var strictTxt = $('dmStrictCount').checked
        ? bi('，禁止漏读', ', no missing tags')
        : bi('，允许漏读降级', ', allow missing');
      $('dmPolicySummary').textContent = bi(
        '策略：预设 ' + n + ' 个，至少 ' + minSt + ' 个稳定（单卡 ≥ ' + perHit + '/' + plan.total + ' 次）' + strictTxt,
        'Policy: expect ' + n + ', ≥ ' + minSt + ' stable (≥ ' + perHit + '/' + plan.total + ' each)' + strictTxt);
      $('dmCandidateLabel').textContent = bi('识别到的多标签列表（或手动输入单槽 EPC）', 'Detected Multi-Tags (or manual single-slot EPC)');
      $('dmSlotsTitle').textContent = bi('本层已有槽位（多标签将自动核对并写入槽位 0..' + (n - 1) + '）：',
        'Existing Slots (multi-tag writes to slots 0..' + (n - 1) + '):');
    }
  }

  function setExpectedCount(n, keepScan) {
    if (dm.scanning) return;
    dm.expectedCount = Math.max(1, Math.min(4, n | 0));
    if (dm.expectedCount >= 2) populateMultiPolicyOptions(dm.expectedCount);
    if (!keepScan) {
      dm.lastScan = null;
      $('dmBreakdown').hidden = true;
      $('dmDupBanner').hidden = true;
      $('btnDmSave').disabled = true;
      $('dmStabilityText').textContent = '0 / ' + getScanPlan(dm.expectedCount).total;
      renderSampleDots([], getScanPlan(dm.expectedCount).total);
    }
    updatePolicyUI();
  }

  function renderDmSlotPills() {
    var fl = ensureFloorObj(dm.floor);
    var box = $('dmSlotPills');
    box.innerHTML = '';
    for (var s = 0; s < MAX_SLOTS; s++) {
      var hex = fl.slots[s];
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'slot-btn' + (dm.targetSlot === s ? ' active' : '') + (hex ? '' : ' is-empty');
      var l1 = document.createElement('span');
      l1.textContent = bi('槽位 ', 'Slot ') + s;
      var l2 = document.createElement('span');
      l2.className = 's-tag';
      l2.textContent = hex ? shortHex(hex) : bi('空槽位', 'Empty');
      b.appendChild(l1);
      b.appendChild(l2);
      b.addEventListener('click', (function (slotIdx) {
        return function () {
          if (dm.scanning) return;
          dm.targetSlot = slotIdx;
          renderDmSlotPills();
          if (dm.lastScan) evaluateScanResult(dm.lastScan);
          else evaluateCandidateTag($('dmCandidateRfid').value);
        };
      })(s));
      box.appendChild(b);
    }
    $('btnDmDelSlot').disabled = !fl.slots[dm.targetSlot] || dm.scanning;
  }

  function findFirstFreeSlot(fl) {
    for (var s = 0; s < MAX_SLOTS; s++) {
      if (!fl.slots[s]) return s;
    }
    return 0;
  }

  function formatLocations(matches) {
    return matches.map(function (m) {
      return bi('【第 ' + m.floor + ' 层(' + m.floorName + ') · 槽位 ' + m.slot + '】',
        '[Floor ' + m.floor + '(' + m.floorName + ') · Slot ' + m.slot + ']');
    }).join(I.lang === 'zh' ? '、' : ', ');
  }

  function renderBreakdown(detected, missingSaved, scan) {
    var box = $('dmBreakdown');
    if (!detected.length && !missingSaved.length) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    box.innerHTML = '';

    var head = document.createElement('div');
    head.className = 'bd-title';
    head.innerHTML = '<span>' + bi('逐卡智能诊断（预设 <strong>' + scan.expectedCount + '</strong> 个 · 实读 <strong>' + detected.length + '</strong> 个）',
        'Per-Tag Diagnosis (Expected <strong>' + scan.expectedCount + '</strong> · Read <strong>' + detected.length + '</strong>)') + '</span>' +
      '<span class="mono">' + bi('空读 ', 'Null ') + scan.nullCount + '/' + scan.total + '</span>';
    box.appendChild(head);

    detected.forEach(function (tItem, i) {
      var row = document.createElement('div');
      var cls = 'bd-row';
      if (tItem.extra) cls += ' is-extra';
      else if (tItem.conflicts.length) cls += ' is-dup';
      else if (!tItem.stable) cls += ' is-weak';
      row.className = cls;

      var badge = document.createElement('span');
      badge.className = 'bd-badge sdot ' + (tItem.extra ? 'tag-extra' : ('tag-c' + (i % 4)));
      badge.style.height = 'auto';
      badge.textContent = '#' + (i + 1);

      var info = document.createElement('div');
      info.className = 'mono';
      info.style.overflow = 'hidden';
      info.style.textOverflow = 'ellipsis';
      info.textContent = tItem.hex + (tItem.conflicts.length ? (bi(' · 冲突: ', ' · Conflict: ') + formatLocations(tItem.conflicts)) : '');

      var barWrap = document.createElement('div');
      barWrap.className = 'bd-bar-wrap';
      var bar = document.createElement('div');
      bar.className = 'bd-bar';
      bar.style.width = Math.round((tItem.hits / scan.total) * 100) + '%';
      barWrap.appendChild(bar);

      var stat = document.createElement('span');
      stat.className = 'mono';
      if (tItem.extra) stat.textContent = tItem.hits + '/' + scan.total + bi(' 超出(N+1) ⛔', ' Extra(N+1) ⛔');
      else if (tItem.conflicts.length) stat.textContent = tItem.hits + '/' + scan.total + bi(' 重复 ⛔', ' Dup ⛔');
      else if (tItem.stable) stat.textContent = tItem.hits + '/' + scan.total + bi(' 稳定 ✓', ' Stable ✓');
      else stat.textContent = tItem.hits + '/' + scan.total + bi(' 偏弱 ⚠️', ' Weak ⚠️');

      row.appendChild(badge);
      row.appendChild(info);
      row.appendChild(barWrap);
      row.appendChild(stat);
      box.appendChild(row);
    });

    missingSaved.forEach(function (ms) {
      var row = document.createElement('div');
      row.className = 'bd-row is-missing';
      row.innerHTML = '<span class="bd-badge warn-text">' + bi('旧槽', 'Old#') + ms.slot + '</span>' +
        '<div class="mono">' + ms.hex + '</div>' +
        '<span class="warn-text">' + bi('本次未读到', 'Not Read') + '</span>' +
        '<span class="warn-text">' + bi('疑忘删/损坏 ⚠️', 'Stale/Dead ⚠️') + '</span>';
      box.appendChild(row);
    });
  }

  function buildSampleDotsFromReads(reads, tagOrder, expectedN) {
    return reads.map(function (rh) {
      if (!rh) return { cls: 'miss', label: '×', title: bi('未读到标签 (NULL)', 'No tag (NULL)') };
      var idx = tagOrder.indexOf(rh);
      if (idx >= expectedN) return { cls: 'tag-extra', label: '+', title: bi('超出预设(N+1): ', 'Extra tag (N+1): ') + rh };
      if (expectedN === 1) {
        return idx === 0
          ? { cls: 'hit', label: '✓', title: rh }
          : { cls: 'other', label: '!', title: bi('杂散标签: ', 'Other tag: ') + rh };
      }
      return { cls: 'tag-c' + (idx % 4), label: String(idx + 1), title: bi('标签 #', 'Tag #') + (idx + 1) + ': ' + rh };
    });
  }

  function evaluateScanResult(scan) {
    var expectedN = scan.expectedCount;
    var plan = getScanPlan(expectedN);
    var perTagMin = (expectedN === 1)
      ? (parseInt($('dmThreshold').value, 10) || 9)
      : (parseInt($('dmPerTagHits').value, 10) || plan.defaultPerTag);
    var minStable = (expectedN === 1)
      ? 1
      : (parseInt($('dmMinStable').value, 10) || plan.defaultMinStable);
    var strictCount = (expectedN >= 2) ? $('dmStrictCount').checked : true;

    var diag = analyzeDuplicates();
    var fl = ensureFloorObj(dm.floor);

    var sortedHexes = Object.keys(scan.counts).sort(function (a, b) {
      return scan.counts[b] - scan.counts[a];
    });
    var detected = sortedHexes.map(function (hex, idx) {
      var hits = scan.counts[hex];
      var allMatches = diag.tagIndex[hex] || [];
      var conflicts = (expectedN === 1)
        ? allMatches
        : allMatches.filter(function (m) { return m.floor !== dm.floor; });
      return {
        hex: hex,
        hits: hits,
        stable: hits >= perTagMin,
        extra: idx >= expectedN,
        conflicts: conflicts
      };
    });

    var stableTags = detected.filter(function (tItem) { return !tItem.extra && tItem.stable; });
    var weakTags = detected.filter(function (tItem) { return !tItem.extra && !tItem.stable; });
    var conflictTags = detected.filter(function (tItem) { return tItem.conflicts.length > 0; });

    var missingSaved = [];
    for (var s = 0; s < MAX_SLOTS; s++) {
      if (fl.slots[s] && !scan.counts[fl.slots[s]]) {
        missingSaved.push({ slot: s, hex: fl.slots[s] });
      }
    }

    var violations = [];
    var warnings = [];

    if (detected.length === 0) {
      violations.push(bi(
        '全部 ' + scan.total + ' 次采样均未读到任何标签，请检查天线或卡片位置',
        'All ' + scan.total + ' polls returned empty. Check tag placement near reader.'));
    }
    if (detected.length > expectedN) {
      violations.push(bi(
        '读到第 ' + (expectedN + 1) + ' 个及以上多余标签：本层预设 ' + expectedN + ' 个，实读 ' + detected.length + ' 个，请排除邻层串读或未撕除旧标签',
        'Read unexpected extra tag (N+1): expected ' + expectedN + ', detected ' + detected.length + '. Check stray/adjacent tags.'));
    }
    if (conflictTags.length > 0) {
      var descList = conflictTags.map(function (tItem) {
        return shortHex(tItem.hex) + bi(' 已存在于 ', ' already exists at ') + formatLocations(tItem.conflicts);
      }).join(I.lang === 'zh' ? '；' : '; ');
      violations.push(bi('标签重复冲突（禁止保存）：', 'Duplicate tag conflict (save blocked): ') + descList);
    }
    if (expectedN >= 2 && missingSaved.length > 0) {
      var msDesc = missingSaved.map(function (m) {
        return bi('槽位 ' + m.slot, 'Slot ' + m.slot) + '(' + shortHex(m.hex) + ')';
      }).join(I.lang === 'zh' ? '、' : ', ');
      violations.push(bi(
        '本层原有槽位本次未读到（可能忘记删除或旧卡失效）：' + msDesc,
        'Previously saved slot(s) not detected in this scan (forgotten old tag or dead tag): ' + msDesc));
    }
    if (detected.length > 0 && stableTags.length < minStable) {
      violations.push(bi(
        '稳定标签数量不足：仅 ' + stableTags.length + ' 个稳定（策略要求至少 ' + minStable + ' 个稳定，单卡需 ≥ ' + perTagMin + '/' + scan.total + ' 次）',
        'Insufficient stable tags: only ' + stableTags.length + ' stable (policy requires ≥ ' + minStable + ', ≥ ' + perTagMin + '/' + scan.total + ' hits each)'));
    }
    if (detected.length > 0 && detected.length < expectedN) {
      var missMsg = bi(
        '漏读异常：预设 ' + expectedN + ' 个，实读仅 ' + detected.length + ' 个（缺失 ' + (expectedN - detected.length) + ' 个标签）',
        'Missing tags: expected ' + expectedN + ', only read ' + detected.length + ' (' + (expectedN - detected.length) + ' missing)');
      if (strictCount) violations.push(bi('违反数量策略（禁止漏读）：', 'Policy violation (strict count): ') + missMsg);
      else warnings.push(missMsg);
    }
    if (weakTags.length > 0) {
      warnings.push(bi('以下标签信号偏弱（未达 ' + perTagMin + ' 次）：', 'Weak signal (< ' + perTagMin + ' hits): ') +
        weakTags.map(function (tItem) { return shortHex(tItem.hex) + ' (' + tItem.hits + '/' + scan.total + ')'; }).join(', '));
    }

    renderSampleDots(buildSampleDotsFromReads(scan.reads, sortedHexes, expectedN), scan.total);
    renderBreakdown(detected, expectedN >= 2 ? missingSaved : [], scan);
    $('dmCandidateRfid').value = detected.slice(0, expectedN).map(function (tItem) { return tItem.hex; }).join(', ');

    var banner = $('dmDupBanner');
    var btnSave = $('btnDmSave');
    banner.innerHTML = '';

    if (violations.length > 0) {
      banner.hidden = false;
      banner.className = 'dup-banner err';
      violations.forEach(function (v) {
        var line = document.createElement('div');
        line.textContent = '⛔ ' + v;
        banner.appendChild(line);
      });
      if (warnings.length > 0) {
        var wLine = document.createElement('div');
        wLine.className = 'warn-text';
        wLine.textContent = '⚠️ ' + warnings.join('; ');
        banner.appendChild(wLine);
      }

      var actRow = document.createElement('div');
      actRow.className = 'row';
      if (expectedN >= 2 && missingSaved.length > 0) {
        var delOldBtn = document.createElement('button');
        delOldBtn.type = 'button';
        delOldBtn.className = 'btn btn-danger btn-xs';
        delOldBtn.textContent = bi('🗑 一键删除未读到的旧槽位 (' + missingSaved.length + ')',
          '🗑 Delete Unread Old Slots (' + missingSaved.length + ')');
        delOldBtn.addEventListener('click', function () { deleteMissingSavedSlots(missingSaved); });
        actRow.appendChild(delOldBtn);
      }
      conflictTags.forEach(function (ct) {
        ct.conflicts.forEach(function (m) {
          if (m.floor !== dm.floor) {
            var jb = document.createElement('button');
            jb.type = 'button';
            jb.className = 'diag-loc-btn';
            jb.textContent = bi('跳转到第 ' + m.floor + ' 层查看', 'Jump to Floor ' + m.floor);
            jb.addEventListener('click', function () { openDeployModal(m.floor, m.slot); });
            actRow.appendChild(jb);
          }
        });
      });
      if (actRow.childNodes.length > 0) banner.appendChild(actRow);

      var stageKind = (conflictTags.length > 0 || detected.length > expectedN || (expectedN >= 2 && missingSaved.length > 0)) ? 'dup' : 'warn';
      var stageOrb = stageKind === 'dup' ? '⛔' : '⚠️';
      var stageTitle = conflictTags.length > 0 ? bi('标签重复冲突（禁止保存）', 'Duplicate Conflict (Blocked)')
        : (detected.length > expectedN ? bi('超出预设数量：读到 ' + detected.length + '/' + expectedN + ' 个', 'Extra Tag Detected: ' + detected.length + '/' + expectedN)
        : (expectedN >= 2 && missingSaved.length > 0 ? bi('原槽位标签未读到（禁止保存）', 'Old Slot Not Read (Blocked)')
        : (detected.length < expectedN && strictCount ? bi('漏读异常：仅读到 ' + detected.length + '/' + expectedN + ' 个', 'Missing Tag: ' + detected.length + '/' + expectedN)
        : bi('稳定性未达标（稳定 ' + stableTags.length + '/' + minStable + '）', 'Unstable (' + stableTags.length + '/' + minStable + ' Stable)'))));
      setStage(stageKind, stageOrb, stageTitle, violations[0]);
      btnSave.disabled = true;
      return { ok: false, violations: violations, detected: detected };
    }

    banner.hidden = false;
    banner.className = warnings.length ? 'dup-banner warn' : 'dup-banner ok';
    var okMsg = expectedN === 1
      ? bi('✅ 稳定性达标 (' + detected[0].hits + '/' + scan.total + ') 且全楼层唯一，可保存到【第 ' + dm.floor + ' 层 · 槽位 ' + dm.targetSlot + '】！',
           '✅ Stable (' + detected[0].hits + '/' + scan.total + ') & unique across all floors. Ready to save to Floor ' + dm.floor + ' Slot ' + dm.targetSlot + '.')
      : bi('✅ 多标签策略通过：实读 ' + detected.length + ' 个，稳定 ' + stableTags.length + ' 个（要求 ≥ ' + minStable + '），无重复/超量异常，可保存到槽位 0..' + (detected.length - 1) + '！',
           '✅ Multi-tag passed: read ' + detected.length + ', stable ' + stableTags.length + ' (min ' + minStable + '). Ready to save slots 0..' + (detected.length - 1) + '.');
    var d1 = document.createElement('div');
    d1.textContent = okMsg;
    banner.appendChild(d1);
    if (warnings.length > 0) {
      var d2 = document.createElement('div');
      d2.textContent = bi('⚠️ 诊断提醒：', '⚠️ Diagnostic Note: ') + warnings.join('; ');
      banner.appendChild(d2);
    }

    setStage('pass', '✅',
      expectedN === 1
        ? bi('标签稳定通过 (' + detected[0].hits + '/' + scan.total + ')', 'Tag Stable (' + detected[0].hits + '/' + scan.total + ')')
        : bi('多标签检测通过（稳定 ' + stableTags.length + '/' + detected.length + '）', 'Multi-Tag Passed (' + stableTags.length + '/' + detected.length + ' Stable)'),
      warnings.length
        ? bi('已满足最低策略要求，存在弱信号提醒', 'Minimum policy met with weak-signal warning')
        : bi('全部检查通过，可保存到第 ' + dm.floor + ' 层', 'All checks passed. Ready to save to Floor ' + dm.floor));
    btnSave.disabled = false;
    return {
      ok: true,
      mode: expectedN === 1 ? 'single' : 'multi',
      hex: detected[0].hex,
      tagsToSave: detected.slice(0, expectedN).map(function (tItem) { return tItem.hex; }),
      warnings: warnings
    };
  }

  function evaluateCandidateTag(rawHex) {
    var banner = $('dmDupBanner');
    var btnSave = $('btnDmSave');
    var hex = normHex(rawHex);
    $('dmBreakdown').hidden = true;

    if (!hex) {
      banner.hidden = true;
      btnSave.disabled = true;
      return { ok: false, reason: 'empty' };
    }

    var parsed;
    try {
      parsed = P.fromHex(hex);
    } catch (e) {
      banner.hidden = false;
      banner.className = 'dup-banner err';
      banner.textContent = '⛔ ' + errMsg(e);
      btnSave.disabled = true;
      return { ok: false, reason: 'invalid_hex' };
    }

    if (parsed.length === 0 || parsed.length > 16) {
      banner.hidden = false;
      banner.className = 'dup-banner err';
      banner.textContent = bi('⛔ RFID 长度必须在 1–16 字节（2–32 位 HEX）之间', '⛔ RFID length must be 1–16 bytes (2–32 hex chars)');
      btnSave.disabled = true;
      return { ok: false, reason: 'bad_len' };
    }

    var diag = analyzeDuplicates();
    var matches = diag.tagIndex[hex] || [];
    if (matches.length > 0) {
      var locDesc = formatLocations(matches);
      banner.hidden = false;
      banner.className = 'dup-banner err';
      banner.innerHTML = '';
      var msgEl = document.createElement('div');
      msgEl.textContent = bi(
        '⛔ 标签重复，不能保存！该标签已存在于已保存槽位：' + locDesc + '。请更换标签或先删除原槽位。',
        '⛔ Duplicate tag cannot be saved! Already exists at: ' + locDesc + '.');
      banner.appendChild(msgEl);

      var actRow = document.createElement('div');
      actRow.className = 'row';
      matches.forEach(function (m) {
        if (m.floor !== dm.floor) {
          var jumpBtn = document.createElement('button');
          jumpBtn.type = 'button';
          jumpBtn.className = 'diag-loc-btn';
          jumpBtn.textContent = bi('跳转到第 ' + m.floor + ' 层查看', 'Jump to Floor ' + m.floor);
          jumpBtn.addEventListener('click', function () { openDeployModal(m.floor, m.slot); });
          actRow.appendChild(jumpBtn);
        }
      });
      if (actRow.childNodes.length > 0) banner.appendChild(actRow);
      btnSave.disabled = true;
      return { ok: false, reason: 'duplicate', matches: matches };
    }

    banner.hidden = false;
    banner.className = 'dup-banner ok';
    banner.textContent = bi(
      '✅ 全楼层未发现重复冲突，可手动保存到【第 ' + dm.floor + ' 层 · 槽位 ' + dm.targetSlot + '】。',
      '✅ No duplicates found. Ready to save to Floor ' + dm.floor + ' Slot ' + dm.targetSlot + '.');
    btnSave.disabled = false;
    return { ok: true, mode: 'single', hex: hex };
  }

  function openDeployModal(floor, preferredSlot) {
    if (dm.scanning) dm.scanAbort = true;
    dm.floor = Math.max(1, Math.min(deployState.floorTop, floor));
    dm.lastScan = null;
    var fl = ensureFloorObj(dm.floor);
    var savedCount = fl.slots.filter(Boolean).length;
    dm.targetSlot = (preferredSlot != null) ? preferredSlot : findFirstFreeSlot(fl);

    $('dmTitle').textContent = bi('第 ' + dm.floor + ' 层 · 读卡稳定性录入', 'Floor ' + dm.floor + ' · Stability Enrollment');
    $('dmSubtitle').textContent = bi('当前目标：第 ' + dm.floor + ' 层（共 ' + deployState.floorTop + ' 层）',
      'Target: Floor ' + dm.floor + ' of ' + deployState.floorTop);
    $('dmFloorName').value = fl.name || (dm.floor + 'F');
    $('dmCandidateRfid').value = '';
    $('btnDmPrev').disabled = dm.floor <= 1;
    $('btnDmNext').disabled = dm.floor >= deployState.floorTop;

    setExpectedCount(savedCount >= 2 ? savedCount : 1);
    setStage('idle', '📡', bi('准备就绪', 'Ready'), bi('选择本层预设标签数量（1–4 个），然后点击开始测稳读卡', 'Select expected tag count (1–4) and start the stability test'));
    renderDmSlotPills();
    $('deployModal').hidden = false;
  }

  function scrollDmTo(id, block) {
    var body = document.querySelector('#deployModal .dm-body');
    var target = $(id);
    if (!body || !target || target.hidden) return;
    try {
      if (block === 'start') {
        var top = Math.max(0, target.offsetTop - 8);
        body.scrollTo({ top: top, behavior: 'smooth' });
      } else {
        target.scrollIntoView({ behavior: 'smooth', block: block || 'nearest' });
      }
    } catch (e) {
      body.scrollTop = Math.max(0, target.offsetTop - 8);
    }
  }

  function closeDeployModal() {
    if (dm.scanning) dm.scanAbort = true;
    $('deployModal').hidden = true;
  }

  async function startStabilityScan() {
    if (dm.scanning) {
      dm.scanAbort = true;
      return;
    }
    if (!state.connected) {
      setStage('warn', '⚠️', bi('设备未连接', 'Not Connected'), t('errNotConnected'));
      log(t('errNotConnected'), 'err');
      return;
    }

    var expectedN = dm.expectedCount;
    var plan = getScanPlan(expectedN);
    var total = plan.total;
    dm.scanning = true;
    dm.scanAbort = false;
    dm.lastScan = null;
    updatePolicyUI();
    $('btnDmSave').disabled = true;
    $('btnDmDelSlot').disabled = true;
    $('dmDupBanner').hidden = true;
    $('dmBreakdown').hidden = true;
    $('dmCandidateRfid').value = '';

    var counts = {};
    var reads = [];
    var nullCount = 0;
    renderSampleDots([], total);
    setStage('scanning', '📡',
      bi('正在连续读卡测试…', 'Running Stability Scan…'),
      bi('预设 ' + expectedN + ' 个标签，将采样 ' + total + ' 次进行智能诊断', 'Expecting ' + expectedN + ' tag(s), running ' + total + ' polls…'));
    scrollDmTo('dmStage', 'start');

    try {
      for (var i = 0; i < total; i++) {
        if (dm.scanAbort || $('deployModal').hidden || !state.connected) break;

        var sortedNow = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });
        var dotsNow = buildSampleDotsFromReads(reads, sortedNow, expectedN);
        dotsNow[i] = { cls: 'active', label: '…', title: bi('采样中', 'Polling') };
        renderSampleDots(dotsNow, total);
        $('dmStageSub').textContent = bi(
          '第 ' + (i + 1) + ' / ' + total + ' 次采样 · 已捕获 ' + sortedNow.length + ' 个不同标签…',
          'Poll ' + (i + 1) + ' / ' + total + ' · ' + sortedNow.length + ' distinct tag(s) seen…');

        var hex = '';
        try {
          var r = await send(CMD.GET_RFID, new Uint8Array(0), 2500);
          hex = normHex(P.parseRfid(r.payload));
        } catch (err) {
          log(bi('第 ' + (i + 1) + ' 次读卡异常: ', 'Poll #' + (i + 1) + ' error: ') + errMsg(err), 'err');
        }
        reads.push(hex);
        if (hex) counts[hex] = (counts[hex] || 0) + 1;
        else nullCount++;

        var sortedAfter = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });
        renderSampleDots(buildSampleDotsFromReads(reads, sortedAfter, expectedN), total);
        var topHits = sortedAfter.length ? counts[sortedAfter[0]] : 0;
        $('dmStabilityText').textContent = expectedN === 1
          ? (bi('有效命中 ', 'Hits ') + topHits + ' / ' + (i + 1) + (sortedAfter[0] ? (' · ' + shortHex(sortedAfter[0])) : ''))
          : (bi('已捕获 ', 'Captured ') + sortedAfter.length + '/' + expectedN + ' · ' + (i + 1) + '/' + total);

        if (i < total - 1 && !dm.scanAbort) {
          await sleep(plan.intervalMs);
        }
      }
    } finally {
      dm.scanning = false;
      updatePolicyUI();
      renderDmSlotPills();
    }

    if (dm.scanAbort) {
      setStage('warn', '⏹', bi('测试已中断', 'Test Stopped'), bi('已完成 ' + reads.length + ' / ' + total + ' 次采样', 'Completed ' + reads.length + ' / ' + total + ' polls'));
      return;
    }

    dm.lastScan = {
      expectedCount: expectedN,
      total: total,
      reads: reads,
      counts: counts,
      nullCount: nullCount
    };

    var evalRes = evaluateScanResult(dm.lastScan);
    if (!$('dmDupBanner').hidden) scrollDmTo('dmDupBanner', 'nearest');
    else if (!$('dmBreakdown').hidden) scrollDmTo('dmBreakdown', 'nearest');
    else scrollDmTo('dmStage', 'start');
    if (evalRes.ok && $('dmAutoSave').checked && !state.accessLocked) {
      await saveCandidateToSlot();
    }
    if (state.accessLocked) {
      if ($('btnDmSave')) $('btnDmSave').disabled = true;
      if ($('btnDmDelSlot')) $('btnDmDelSlot').disabled = true;
    }
  }

  async function deleteMissingSavedSlots(missingList) {
    if (state.accessLocked) { log('🔒 此梯控已绑定其他用户，禁止删除标签槽位', 'err'); return; }
    if (!state.connected) { log(t('errNotConnected'), 'err'); return; }
    var slotsDesc = missingList.map(function (m) { return m.slot; }).sort(function (a, b) { return b - a; });
    try {
      for (var i = 0; i < slotsDesc.length; i++) {
        await send(CMD.DEL_FLOOR_RFID, P.buildFloorRfidDel(dm.floor, slotsDesc[i]), 5000);
      }
      var r = await send(CMD.GET_FLOOR, new Uint8Array([dm.floor]), 5000);
      var pf = P.parseFloorGet(r.payload);
      if (pf.ok) storeFloorFromGet(pf);
      renderDeployBoard();
      renderDmSlotPills();
      log(bi('已清理第 ' + dm.floor + ' 层未读到的旧槽位: ', 'Deleted unread old slots on Floor ' + dm.floor + ': ') + slotsDesc.join(','), 'info');
      if (dm.lastScan) evaluateScanResult(dm.lastScan);
    } catch (e) {
      log(bi('清理旧槽位失败: ', 'Failed to delete old slots: ') + errMsg(e), 'err');
    }
  }

  async function saveFloorNameOnly() {
    if (state.accessLocked) { log('🔒 此梯控已绑定其他用户，禁止修改楼层名称', 'err'); return; }
    if (!state.connected) { log(t('errNotConnected'), 'err'); return; }
    var name = $('dmFloorName').value.trim() || (dm.floor + 'F');
    var fl = ensureFloorObj(dm.floor);
    try {
      if (!fl.loaded) {
        var cur = await send(CMD.GET_FLOOR, new Uint8Array([dm.floor]), 5000);
        var pf = P.parseFloorGet(cur.payload);
        if (pf.ok) fl = storeFloorFromGet(pf);
      }
      var slot0 = fl.slots[0] || '';
      var r = await send(CMD.SET_FLOOR, P.buildFloorSet(dm.floor, name, slot0), 5000);
      var ok = P.parseSimple(r.payload).status;
      if (!ok) throw new Error(bi('设备返回失败', 'Device rejected floor name update'));
      fl.name = name;
      renderDeployBoard();
      $('dmSubtitle').textContent = bi('楼层名称已保存为「' + name + '」', 'Floor name saved: "' + name + '"');
      log(bi('第 ' + dm.floor + ' 层名称已保存: ', 'Floor ' + dm.floor + ' name saved: ') + name, 'info');
    } catch (e) {
      log(bi('保存楼层名称失败: ', 'Save floor name failed: ') + errMsg(e), 'err');
    }
  }

  async function saveCandidateToSlot() {
    if (state.accessLocked) { log('🔒 此梯控已绑定其他用户，禁止保存标签到设备', 'err'); return; }
    if (!state.connected) { log(t('errNotConnected'), 'err'); return; }
    busy(true);
    try {
      var hasUnloaded = false;
      for (var i = 1; i <= deployState.floorTop; i++) {
        if (!deployState.floors[i] || !deployState.floors[i].loaded) { hasUnloaded = true; break; }
      }
      if (hasUnloaded) {
        $('dmStageSub').textContent = bi('正在同步其余楼层进行全局查重…', 'Syncing remaining floors for duplicate check…');
        for (var k = 1; k <= deployState.floorTop; k++) {
          if (!deployState.floors[k] || !deployState.floors[k].loaded) {
            var gr = await send(CMD.GET_FLOOR, new Uint8Array([k]), 5000);
            var gf = P.parseFloorGet(gr.payload);
            if (gf.ok) storeFloorFromGet(gf);
          }
        }
        renderDeployBoard();
      }

      var check = dm.lastScan
        ? evaluateScanResult(dm.lastScan)
        : evaluateCandidateTag($('dmCandidateRfid').value);
      if (!check.ok) {
        log(bi('保存已阻止（未通过策略或存在冲突）', 'Save blocked by policy or conflict'), 'err');
        return;
      }

      $('btnDmSave').disabled = true;
      var fl = ensureFloorObj(dm.floor);
      if (check.mode === 'multi') {
        var tags = check.tagsToSave;
        for (var s = 0; s < tags.length; s++) {
          if (fl.slots[s] === tags[s]) continue;
          var r = await send(CMD.SET_FLOOR_MULTI, P.buildFloorMultiSet(dm.floor, s, tags[s]), 5000);
          if (!P.parseSimple(r.payload).status) throw new Error(bi('写入槽位 ' + s + ' 失败', 'Failed writing slot ' + s));
        }
      } else {
        var payload = P.buildFloorMultiSet(dm.floor, dm.targetSlot, check.hex);
        var r1 = await send(CMD.SET_FLOOR_MULTI, payload, 5000);
        if (!P.parseSimple(r1.payload).status) throw new Error(bi('设备写入槽位返回失败', 'Device rejected slot write'));
      }

      var newName = $('dmFloorName').value.trim();
      var refreshed = await send(CMD.GET_FLOOR, new Uint8Array([dm.floor]), 5000);
      var pf = P.parseFloorGet(refreshed.payload);
      if (pf.ok) fl = storeFloorFromGet(pf);

      if (newName && newName !== fl.name) {
        var slot0 = fl.slots[0] || '';
        await send(CMD.SET_FLOOR, P.buildFloorSet(dm.floor, newName, slot0), 5000);
        fl.name = newName;
      }

      renderDeployBoard();
      dm.targetSlot = findFirstFreeSlot(fl);
      renderDmSlotPills();
      var savedDesc = check.mode === 'multi'
        ? bi('共保存 ' + check.tagsToSave.length + ' 个标签到槽位 0..' + (check.tagsToSave.length - 1),
             'Saved ' + check.tagsToSave.length + ' tags into slots 0..' + (check.tagsToSave.length - 1))
        : check.hex;
      setStage('pass', '🎉', bi('录入保存成功！', 'Saved Successfully!'),
        bi('已保存到 第 ' + dm.floor + ' 层（' + fl.name + '），可点「下一层」继续',
           'Saved to Floor ' + dm.floor + ' (' + fl.name + '). Click Next Floor to continue.'));
      $('dmDupBanner').className = 'dup-banner ok';
      $('dmDupBanner').hidden = false;
      $('dmDupBanner').textContent = bi('💾 已写入设备并回读校验成功：', '💾 Verified on device: ') + savedDesc;
      log(bi('第 ' + dm.floor + ' 层标签保存成功: ', 'Floor ' + dm.floor + ' saved: ') + savedDesc, 'info');
    } catch (e) {
      var m = errMsg(e);
      log(bi('保存标签失败: ', 'Save failed: ') + m, 'err');
      setStage('warn', '❌', bi('保存失败', 'Save Failed'), m);
      $('btnDmSave').disabled = false;
    } finally {
      busy(false);
    }
  }

  async function deleteSelectedSlot() {
    if (!state.connected) { log(t('errNotConnected'), 'err'); return; }
    var fl = ensureFloorObj(dm.floor);
    if (!fl.slots[dm.targetSlot]) return;
    try {
      await send(CMD.DEL_FLOOR_RFID, P.buildFloorRfidDel(dm.floor, dm.targetSlot), 5000);
      var r = await send(CMD.GET_FLOOR, new Uint8Array([dm.floor]), 5000);
      var pf = P.parseFloorGet(r.payload);
      if (pf.ok) storeFloorFromGet(pf);
      renderDeployBoard();
      renderDmSlotPills();
      if (dm.lastScan) evaluateScanResult(dm.lastScan);
      else evaluateCandidateTag($('dmCandidateRfid').value);
      log(bi('已删除第 ' + dm.floor + ' 层槽位 ' + dm.targetSlot, 'Deleted Floor ' + dm.floor + ' Slot ' + dm.targetSlot), 'info');
    } catch (e) {
      log(bi('删除槽位失败: ', 'Delete slot failed: ') + errMsg(e), 'err');
    }
  }

  /* ---------------- OTA ---------------- */
  function otaMsg(txt) { $('otaMsg').textContent = txt; }
  function setOtaProgress(pct) { $('otaBar').style.width = Math.max(0, Math.min(100, pct)) + '%'; }

  async function startOta() {
    var file = $('otaFile').files[0];
    if (!file) { log(bi('请先选择固件文件', 'Select a firmware file first'), 'err'); return; }
    var bytes = new Uint8Array(await file.arrayBuffer());
    otaCancel = false;
    state.otaRunning = true;
    stopStatusPoll();
    $('btnOtaStart').disabled = true; $('btnOtaAbort').disabled = false;
    var otaAccepted = false;
    try {
      otaMsg(bi('发送 OTA_START，固件 ' + bytes.length + ' 字节…', 'Sending OTA_START (' + bytes.length + ' bytes)…'));
      var r = await sendFrame(CMD.OTA_START, P.buildPacket(CMD.OTA_START, P.buildOtaStart(bytes.length)), 8000);
      var info = P.parseOtaStart(r.payload);
      if (!info.ok && info.err === 0x02) {
        otaMsg(bi('检测到设备残留 OTA 会话，正在中止并重试…', 'Clearing stale OTA session and retrying…'));
        log(bi('OTA_START 返回 0x02（已在运行中），自动发送 OTA_ABORT 重置后重试', 'OTA_START returned 0x02 (busy); sending OTA_ABORT and retrying'), 'info');
        await cmdSafe(CMD.OTA_ABORT);
        await sleep(200);
        r = await sendFrame(CMD.OTA_START, P.buildPacket(CMD.OTA_START, P.buildOtaStart(bytes.length)), 8000);
        info = P.parseOtaStart(r.payload);
      }
      if (!info.ok) throw new Error(bi('设备拒绝 OTA，错误码 ' + info.err, 'Device rejected OTA (err ' + info.err + ')'));
      otaAccepted = true;
      var chunk = info.chunkSize || 500;
      otaMsg(bi('设备已接受，分片 ' + chunk + ' 字节。等待擦除完成（约 16 秒）…', 'Accepted, chunk=' + chunk + 'B. Erasing flash (~16s)…'));

      var ready = await waitFor(CMD.OTA_READY, 90000);
      if (otaCancel) throw new Error(bi('用户中止', 'Aborted by user'));
      if (ready.payload.length && ready.payload[0] !== 0) throw new Error(bi('擦除失败，状态码 ' + ready.payload[0], 'Erase failed (' + ready.payload[0] + ')'));

      var total = Math.ceil(bytes.length / chunk);
      otaMsg(bi('开始发送分片，共 ' + total + ' 片…', 'Uploading ' + total + ' chunks…'));
      log(bi('擦除就绪，开始发送 ' + total + ' 片（每片 ' + chunk + ' B）', 'Flash ready, uploading ' + total + ' chunks (' + chunk + ' B each)'), 'info');
      for (var seq = 0; seq < total && !otaCancel; seq++) {
        var piece = bytes.slice(seq * chunk, Math.min(bytes.length, (seq + 1) * chunk));
        var ack = await sendFrame(CMD.OTA_DATA, P.buildOtaDataPacket(seq, piece), 10000);
        var a = P.parseOtaAck(ack.payload);
        if (a.status !== 0) throw new Error(bi('分片 ' + a.seq + ' 写入失败 (status=' + a.status + ')', 'Chunk ' + a.seq + ' failed (status=' + a.status + ')'));
        setOtaProgress(((seq + 1) / total) * 100);
        if (seq % 10 === 0 || seq === total - 1) otaMsg(bi('已发送 ' + (seq + 1) + '/' + total + ' 片', 'Sent ' + (seq + 1) + '/' + total + ' chunks'));
      }
      if (otaCancel) throw new Error(bi('用户中止', 'Aborted by user'));
      otaMsg(bi('发送 OTA_FINISH，等待校验…', 'Sending OTA_FINISH, verifying…'));
      var fin = await send(CMD.OTA_FINISH, new Uint8Array(0), 30000);
      var st = P.parseSimple(fin.payload).status;
      if (st !== 0) throw new Error(bi('校验失败，状态码 ' + st, 'Verification failed (status ' + st + ')'));
      otaAccepted = false;
      otaMsg(bi('OTA 成功！设备将在 2 秒后重启。', 'OTA succeeded! Device rebooting in 2s.'));
      log(bi('OTA 完成', 'OTA complete'), 'info');
    } catch (e) {
      if (otaAccepted && !otaCancel && state.connected) {
        try { await send(CMD.OTA_ABORT, new Uint8Array(0), 2000); } catch (_) {}
      }
      var m = errMsg(e);
      otaMsg(bi('OTA 失败: ', 'OTA failed: ') + m);
      log(bi('OTA 失败: ', 'OTA failed: ') + m, 'err');
    } finally {
      state.otaRunning = false;
      $('btnOtaStart').disabled = false;
      $('btnOtaAbort').disabled = true;
    }
  }

  /* ---------------- 接线后逐层呼梯调试 ---------------- */
  var ctState = { floorTop: 16, results: {}, queue: [], pos: 0, active: false, sending: false };

  function setCallTestFloorTop(top) {
    if (top >= 2 && top <= 93) {
      ctState.floorTop = top;
      Object.keys(ctState.results).forEach(function (k) {
        if (parseInt(k, 10) > top) delete ctState.results[k];
      });
      renderCallTestCard();
    }
  }

  function ctFloorName(f) {
    var fl = deployState.floors[f];
    return fl && fl.name ? fl.name : (f + 'F');
  }

  function renderCallTestCard() {
    var top = ctState.floorTop;
    if ($('ctTopVal')) $('ctTopVal').textContent = top;
    var ok = 0, fail = 0, skip = 0;
    var grid = $('ctGrid');
    if (!grid) return;
    grid.innerHTML = '';
    var curFloor = ctState.active && ctState.pos < ctState.queue.length ? ctState.queue[ctState.pos] : 0;

    for (var f = 1; f <= top; f++) {
      var st = ctState.results[f] || 'pending';
      if (st === 'ok') ok++;
      else if (st === 'fail') fail++;
      else if (st === 'skip') skip++;

      var btn = document.createElement('button');
      btn.type = 'button';
      var cls = 'ct-tile ' + st + (f === curFloor && ctState.sending ? ' calling' : '');
      btn.className = cls;
      btn.dataset.floor = String(f);
      btn.title = ctFloorName(f);
      var ico = st === 'ok' ? '✓' : st === 'fail' ? '✗' : st === 'skip' ? '—' : '·';
      btn.innerHTML = '<span>' + f + 'F</span><span class="ct-ico">' + ico + '</span>';
      btn.addEventListener('click', (function (flNum) {
        return function () { openCallTestForFloors([flNum]); };
      })(f));
      grid.appendChild(btn);
    }

    var tested = ok + fail + skip;
    if ($('ctSummary')) {
      $('ctSummary').textContent = bi(
        '已测 ' + tested + '/' + top + ' · 已呼上 ' + ok + ' · 未呼上 ' + fail,
        'Tested ' + tested + '/' + top + ' · OK ' + ok + ' · Failed ' + fail
      );
    }
    if ($('btnRetestFailed')) $('btnRetestFailed').hidden = fail === 0;
  }

  async function syncCallTestFloorTop() {
    if (!state.connected) {
      $('ctStatusMsg').textContent = t('errNotConnected');
      log(t('errNotConnected'), 'err');
      return false;
    }
    $('ctStatusMsg').textContent = bi('正在读取设备最高层…', 'Reading device top floor…');
    var r = await cmdSafe(CMD.GET_CONFIG, null, 8000);
    if (r) {
      renderConfig(r.payload);
      $('ctStatusMsg').textContent = bi('已同步最高层：' + ctState.floorTop + ' 层', 'Synced top floor: ' + ctState.floorTop);
      return true;
    }
    $('ctStatusMsg').textContent = bi('读取最高层失败', 'Failed to read top floor');
    return false;
  }

  async function callCurrentTestFloor() {
    if (!ctState.active || ctState.pos >= ctState.queue.length) {
      showCallTestDone();
      return;
    }
    var f = ctState.queue[ctState.pos];
    var total = ctState.queue.length;
    $('ctStepBox').hidden = false;
    $('ctDoneBox').hidden = true;
    $('ctModalProgress').textContent = bi('第 ' + (ctState.pos + 1) + ' / ' + total + ' 个（第 ' + f + ' 层）', 'Step ' + (ctState.pos + 1) + ' / ' + total + ' (Floor ' + f + ')');
    $('ctModalBar').style.width = Math.round(((ctState.pos) / total) * 100) + '%';
    $('ctModalFloor').textContent = f + 'F';
    $('ctModalFloorName').textContent = ctFloorName(f);
    $('ctCallState').textContent = bi('⏳ 正在发送呼梯指令 (CMD 0x0B)…', '⏳ Sending call command (CMD 0x0B)…');
    ctState.sending = true;
    renderCallTestCard();

    var rqidInput = $('callRqid');
    var rqid = parseInt(rqidInput.value, 10) || 0;
    if (rqid <= 0) rqid = 1;
    var r = await cmdSafe(CMD.CALL, P.buildCall(rqid, f));
    ctState.sending = false;
    renderCallTestCard();

    if (!r) {
      $('ctCallState').textContent = bi('❌ 发送失败（请检查蓝牙连接），可点「重呼本层」', '❌ Send failed (check BLE); retry or mark fail.');
      return;
    }
    var ok = P.parseSimple(r.payload).status === 1;
    if (ok) {
      rqidInput.value = String((rqid % 65535) + 1);
      $('ctCallState').textContent = bi('📡 已呼梯 (rqid=' + rqid + ')！请确认第 ' + f + ' 层是否呼上？', '📡 Called floor ' + f + ' (rqid=' + rqid + '). Did it respond?');
    } else {
      $('ctCallState').textContent = bi('❌ 设备拒绝呼梯 (0x' + P.toHex(r.payload) + ')，请检查并重呼或标记未呼上', '❌ Device rejected call (0x' + P.toHex(r.payload) + ').');
    }
  }

  function showCallTestDone() {
    ctState.active = false;
    ctState.sending = false;
    $('ctModalBar').style.width = '100%';
    $('ctStepBox').hidden = true;
    $('ctDoneBox').hidden = false;
    var okList = [], failList = [], skipList = [];
    for (var f = 1; f <= ctState.floorTop; f++) {
      if (ctState.results[f] === 'ok') okList.push(f);
      else if (ctState.results[f] === 'fail') failList.push(f);
      else if (ctState.results[f] === 'skip') skipList.push(f);
    }
    var html = bi(
      '<strong>本轮检测结束</strong>（最高 ' + ctState.floorTop + ' 层）<br>' +
      '✅ 已呼上：<strong>' + okList.length + '</strong> 层<br>' +
      '❌ 未呼上：<strong>' + failList.length + '</strong> 层' + (failList.length ? '（' + failList.map(function (x) { return x + 'F'; }).join('、') + '）' : '') + '<br>' +
      '⏭ 已跳过：<strong>' + skipList.length + '</strong> 层',
      '<strong>Floor Test Finished</strong> (Top ' + ctState.floorTop + ')<br>' +
      '✅ Called OK: <strong>' + okList.length + '</strong><br>' +
      '❌ No Response: <strong>' + failList.length + '</strong>' + (failList.length ? ' (' + failList.map(function (x) { return x + 'F'; }).join(', ') + ')' : '') + '<br>' +
      '⏭ Skipped: <strong>' + skipList.length + '</strong>'
    );
    $('ctDoneSummary').innerHTML = html;
    if ($('ctDoneMsg')) $('ctDoneMsg').textContent = '';
    $('btnCtDoneRetest').hidden = failList.length === 0;
    renderCallTestCard();
    log(bi('逐层呼梯检测汇总：OK=' + okList.length + ', 未呼上=' + (failList.length ? failList.join(',') : '无'),
      'Floor call test summary: OK=' + okList.length + ', Failed=' + (failList.length ? failList.join(',') : 'none')), failList.length ? 'err' : 'info');
    if (window.ElevatorSync && typeof window.__elevatorBuildDeploySnapshot === 'function') {
      var ctSnap = window.__elevatorBuildDeploySnapshot('call_test');
      ctSnap.detail = '呼梯检测 OK=' + okList.length + ', 未呼上=' + failList.length + ', 跳过=' + skipList.length;
      window.ElevatorSync.syncDeployment(ctSnap);
    }
  }

  function markCallTestFloor(status) {
    if (!ctState.active || ctState.pos >= ctState.queue.length) return;
    var f = ctState.queue[ctState.pos];
    ctState.results[f] = status;
    ctState.pos++;
    renderCallTestCard();
    callCurrentTestFloor();
  }

  function closeCallTestModal() {
    ctState.active = false;
    ctState.sending = false;
    $('callTestModal').hidden = true;
    renderCallTestCard();
  }

  async function openCallTestForFloors(floors) {
    if (!state.connected) {
      $('ctStatusMsg').textContent = t('errNotConnected');
      log(t('errNotConnected'), 'err');
      return;
    }
    if (!floors && !cfgCache) {
      await syncCallTestFloorTop();
    }
    var q = floors && floors.length ? floors.slice() : [];
    if (!q.length) {
      for (var f = 1; f <= ctState.floorTop; f++) q.push(f);
    }
    ctState.queue = q;
    ctState.pos = 0;
    ctState.active = true;
    $('callTestModal').hidden = false;
    callCurrentTestFloor();
  }

  /* ---------------- 语言切换与事件绑定 ---------------- */
  function applyLangToUi() {
    I.applyDom(document);
    $('langSelect').value = I.getPreference();
    $('connState').textContent = t(connStateKey);
    $('btnToggleLog').textContent = $('logWrap').classList.contains('collapsed') ? t('btnExpand') : t('btnCollapse');
    $('btnSortOrder').textContent = deployState.reverse ? t('sortDesc') : t('sortAsc');
    if (state.connected) $('deploySyncHint').textContent = t('deployHintConnected');
    checkSupport();
    renderDeployBoard();
    renderCallTestCard();
    updatePolicyUI();
  }

  function bind(id, fn) { var e = $(id); if (e) e.addEventListener('click', fn); }

  function initTabs() {
    $('tabs').addEventListener('click', function (e) {
      var tEl = e.target.closest('.tab'); if (!tEl) return;
      var nextTab = tEl.dataset.tab;
      activeTab = nextTab;
      document.querySelectorAll('.tab').forEach(function (x) { x.classList.remove('active'); });
      document.querySelectorAll('.panel').forEach(function (x) { x.classList.remove('active'); });
      tEl.classList.add('active');
      $('panel-' + nextTab).classList.add('active');

      if (nextTab === 'network') {
        stopStatusPoll();
        startNetPoll();
      } else {
        stopNetPoll();
        if (nextTab === 'status') {
          renderCallTestCard();
          startStatusPoll();
        } else {
          stopStatusPoll();
        }
      }
    });
  }

  function buildApnPayload(str) {
    var a = new TextEncoder().encode(str || '');
    var w = new P.Writer(); w.u8(a.length); w.bytes(a); return w.result();
  }

  function initButtons() {
    bind('btnConnect', connect);
    bind('btnDisconnect', disconnect);
    $('langSelect').addEventListener('change', function () {
      I.setPreference(this.value);
      applyLangToUi();
    });

    bind('btnToggleLog', function () {
      var wrap = $('logWrap');
      var collapsed = wrap.classList.toggle('collapsed');
      $('btnToggleLog').textContent = collapsed ? t('btnExpand') : t('btnCollapse');
    });
    bind('btnClearLog', function () {
      $('log').innerHTML = '';
      logTotal = 0;
      $('logCount').textContent = '0';
      $('logPreview').textContent = t('logWaiting');
    });

    // 部署页
    bind('btnDeploySync', function () { syncDeployAll(false); });
    bind('btnClearAllTags', clearAllDeploySlots);
    bind('btnApplyFloorTop', applyFloorTop);
    bind('btnDupDiag', async function () {
      if (state.connected) {
        await syncDeployAll(true);
      } else {
        deployState.diagnosedOnce = true;
        renderDupReport();
      }
    });
    bind('statDupPill', function () {
      if ($('dupReportCard').hidden) renderDupReport();
      else $('dupReportCard').hidden = true;
    });
    bind('btnCloseDupReport', function () { $('dupReportCard').hidden = true; });
    bind('btnSortOrder', function () {
      deployState.reverse = !deployState.reverse;
      $('btnSortOrder').textContent = deployState.reverse ? t('sortDesc') : t('sortAsc');
      renderDeployBoard();
    });
    $('deployFilterBar').addEventListener('click', function (e) {
      var p = e.target.closest('.pill'); if (!p) return;
      document.querySelectorAll('#deployFilterBar .pill').forEach(function (x) { x.classList.remove('active'); });
      p.classList.add('active');
      deployState.filter = p.dataset.filter;
      renderDeployBoard();
    });

    // 读卡录入弹窗
    bind('btnDmClose', closeDeployModal);
    bind('btnDmScan', startStabilityScan);
    bind('btnDmSave', saveCandidateToSlot);
    bind('btnDmSaveName', saveFloorNameOnly);
    bind('btnDmDelSlot', deleteSelectedSlot);
    bind('btnDmPrev', function () { if (dm.floor > 1) openDeployModal(dm.floor - 1); });
    bind('btnDmNext', function () { if (dm.floor < deployState.floorTop) openDeployModal(dm.floor + 1); });
    $('dmExpectedPills').addEventListener('click', function (e) {
      var b = e.target.closest('.cpill'); if (!b || dm.scanning) return;
      setExpectedCount(parseInt(b.dataset.n, 10) || 1);
      setStage('idle', '📡',
        bi('已切换预设：' + dm.expectedCount + ' 个标签', 'Preset: ' + dm.expectedCount + ' tag(s)'),
        bi('采样将自动调整为 ' + getScanPlan(dm.expectedCount).total + ' 次，点击开始测稳读卡',
           'Polls set to ' + getScanPlan(dm.expectedCount).total + '. Click to start stability scan.'));
    });
    ['dmThreshold', 'dmMinStable', 'dmPerTagHits', 'dmStrictCount'].forEach(function (id) {
      $(id).addEventListener('change', function () {
        updatePolicyUI();
        if (dm.lastScan && dm.lastScan.expectedCount === dm.expectedCount) {
          evaluateScanResult(dm.lastScan);
        }
      });
    });
    $('dmCandidateRfid').addEventListener('input', function () {
      dm.lastScan = null;
      evaluateCandidateTag(this.value);
    });

    // 状态与控制
    bind('btnGetStatus', async function () {
      var r = await cmdSafe(CMD.GET_STATUS); if (r) renderStatus(r.payload);
    });
    $('chkAutoStatus').addEventListener('change', function () {
      if (this.checked) {
        if (state.connected && activeTab === 'status') startStatusPoll();
      } else {
        stopStatusPoll();
      }
    });
    bind('btnSyncCallTop', syncCallTestFloorTop);
    bind('btnStartCallTest', function () { openCallTestForFloors(null); });
    function retestFailedFloors() {
      var failed = [];
      for (var f = 1; f <= ctState.floorTop; f++) {
        if (ctState.results[f] === 'fail') failed.push(f);
      }
      if (failed.length) openCallTestForFloors(failed);
    }
    bind('btnRetestFailed', retestFailedFloors);
    bind('btnResetCallTest', function () {
      ctState.results = {};
      $('ctStatusMsg').textContent = '';
      renderCallTestCard();
    });
    bind('btnCtClose', closeCallTestModal);
    bind('btnCtStop', showCallTestDone);
    bind('btnCtPass', function () { markCallTestFloor('ok'); });
    bind('btnCtFail', function () { markCallTestFloor('fail'); });
    bind('btnCtSkip', function () { markCallTestFloor('skip'); });
    bind('btnCtRetry', function () { callCurrentTestFloor(); });
    bind('btnCtDoneClose', closeCallTestModal);
    bind('btnCtDoneRetest', retestFailedFloors);
    bind('btnReleaseAllFloors', function () {
      return sendLiftCtrl(CMD.DOOR, $('callRqid'), 0, '释放所有层控制', 'Release all floors', $('ctStatusMsg'));
    });
    bind('btnCtDoneRelease', function () {
      return sendLiftCtrl(CMD.DOOR, $('callRqid'), 0, '释放所有层控制', 'Release all floors', $('ctDoneMsg'));
    });
    bind('btnDeviceInfo', async function () {
      var r = await cmdSafe(CMD.DEVICE_INFO);
      if (r) { try { $('deviceInfoOut').textContent = JSON.stringify(P.parseDeviceInfo(r.payload), null, 2); } catch (e) { $('deviceInfoOut').textContent = P.toHex(r.payload); } }
    });
    bind('btnOtaInfo', async function () {
      var r = await cmdSafe(CMD.OTA_INFO);
      if (r) { try { $('deviceInfoOut').textContent = JSON.stringify(P.parseOtaInfo(r.payload), null, 2); } catch (e) { $('deviceInfoOut').textContent = P.toHex(r.payload); } }
    });

    async function sendLiftCtrl(cmd, rqidInput, val, zhName, enName, extraStatusEl) {
      var rqid = parseInt(rqidInput.value, 10) || 0;
      if (rqid <= 0) rqid = 1; // 固件 lift.c 初始 last_rqid=0，传 0 会被误判为重复请求
      var r = await cmdSafe(cmd, cmd === CMD.CALL ? P.buildCall(rqid, val) : P.buildDoor(rqid, val));
      if (!r) {
        var failMsg = bi(zhName + '未执行（请检查连接）', enName + ' failed (check connection)');
        $('ctrlStatus').textContent = failMsg;
        if (extraStatusEl) extraStatusEl.textContent = failMsg;
        return;
      }
      var ok = P.parseSimple(r.payload).status === 1;
      var msg = ok
        ? bi('✅ ' + zhName + '已下发 (rqid=' + rqid + ', 值=' + val + ')', '✅ ' + enName + ' sent (rqid=' + rqid + ', val=' + val + ')')
        : bi('❌ ' + zhName + '被设备拒绝 (0x' + P.toHex(r.payload) + ')', '❌ ' + enName + ' rejected (0x' + P.toHex(r.payload) + ')');
      $('ctrlStatus').textContent = msg;
      if (extraStatusEl) extraStatusEl.textContent = msg;
      log(msg, ok ? 'info' : 'err');
      if (ok) rqidInput.value = String((rqid % 65535) + 1);
    }

    bind('btnCall', function () {
      return sendLiftCtrl(CMD.CALL, $('callRqid'), parseInt($('callFloor').value, 10) || 0, '呼梯', 'Call');
    });
    bind('btnOpenDoor', function () {
      return sendLiftCtrl(CMD.DOOR, $('callRqid'), 1, '一键开门', 'Open door');
    });
    bind('btnCloseDoor', function () {
      return sendLiftCtrl(CMD.DOOR, $('callRqid'), 0, '一键关门', 'Close door');
    });
    async function triggerReboot() {
      if (!confirm(bi('确定重启设备？连接会断开。', 'Reboot device? BLE connection will drop.'))) return;
      var r = await cmdSafe(CMD.REBOOT);
      if (r) log(bi('已发送重启指令，设备即将重启…', 'Reboot command sent; device restarting…'), 'info');
    }
    bind('btnReboot', triggerReboot);

    // 参数配置
    bind('btnGetConfig', async function () { var r = await cmdSafe(CMD.GET_CONFIG, null, 8000); if (r) renderConfig(r.payload); });
    bind('btnSetConfig', async function () {
      if (!state.advancedUnlocked && !cfgCache) {
        $('cfgStatus').textContent = bi('请先点“读取配置”，否则锁定状态下的敏感字段没有真实值可写。', 'Read config first so masked fields retain their real values.');
        log(bi('写入被阻止：尚未读取配置，敏感字段无真实值', 'Write blocked: read config first'), 'err');
        return;
      }
      try {
        var payload = P.buildConfig(collectConfig());
        var r = await send(CMD.SET_CONFIG, payload, 8000);
        $('cfgStatus').textContent = bi('写入结果: ', 'Write result: ') + JSON.stringify(P.parseSimple(r.payload));
        log(bi('配置写入成功', 'Config saved'), 'info');
      } catch (e) { log(bi('配置写入失败: ', 'Config write failed: ') + errMsg(e), 'err'); }
    });

    // 网络与配网
    bind('btnNetInfo', function () { refreshNetNow(false); });
    $('chkAutoNet').addEventListener('change', function () {
      if (activeTab === 'network') startNetPoll();
    });
    bind('btnModeRndis', function () { switchNetMode('RNDIS'); });
    bind('btnModeWifi', function () { switchNetMode('WIFI'); });
    bind('btnQuickWifiSave', quickSaveWifi);
    bind('btnNetReboot', triggerReboot);
    bind('btnScanWifi', async function () {
      if (!state.connected) { log(t('errNotConnected'), 'err'); return; }
      $('wifiScanStatus').textContent = bi('📡 正在扫描周边热点，请稍候 1–3 秒…', '📡 Scanning nearby WiFi APs (1–3s)…');
      var r = await cmdSafe(CMD.SCAN_WIFI, null, 7000);
      if (r && r.payload && r.payload.length <= 1) {
        $('wifiScanStatus').textContent = bi('扫描请求未能启动或扫描中，请稍后重试。', 'Scan could not start or already in progress.');
      }
    });
    bind('btnSetApn', async function () {
      var apn = $('apnInput').value.trim();
      var r = await cmdSafe(CMD.SET_APN, buildApnPayload(apn));
      if (r) {
        $('apnMsg').textContent = bi('✅ 已写入 APN: ', '✅ Saved APN: ') + (apn || '(empty)');
        log(bi('APN 写入结果: ', 'APN result: ') + P.toHex(r.payload), 'info');
        refreshNetNow(true);
      }
    });
    $('apnPresets').addEventListener('click', function (e) {
      var p = e.target.closest('.pill'); if (!p) return;
      $('apnInput').value = p.dataset.apn || '';
    });
    document.querySelectorAll('.copy-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        var el = $(b.dataset.copy);
        var txt = el ? el.textContent.trim() : '';
        if (!txt || txt === '—') return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(function () {
            b.textContent = t('btnCopied');
            setTimeout(function () { b.textContent = t('btnCopy'); }, 1200);
          }).catch(function () {});
        }
      });
    });

    // OTA 与原始命令
    $('otaFile').addEventListener('change', function () {
      var f = this.files[0];
      $('otaFileInfo').textContent = f ? (f.name + ' · ' + f.size + ' B') : t('otaNoFile');
      $('btnOtaStart').disabled = !f || !state.connected;
    });
    bind('btnOtaStart', startOta);
    bind('btnOtaAbort', async function () {
      otaCancel = true;
      await cmdSafe(CMD.OTA_ABORT);
      otaMsg(bi('已请求中止', 'Abort requested'));
    });
    bind('btnRawSend', async function () {
      try {
        var cmd = parseInt($('rawCmd').value.replace(/^0x/i, ''), 16);
        var payload = P.fromHex($('rawPayload').value || '');
        var w = new P.Writer();
        w.u8(cmd); w.u8(payload.length); w.bytes(payload);
        var r = await sendFrame(cmd, w.result(), 8000);
        $('rawOut').textContent = 'CMD  0x' + cmd.toString(16).padStart(2, '0') + '\nRX   ' + P.toHex(r.payload) + '\nHEX  ' + P.toHex(r.raw);
      } catch (e) {
        var m = errMsg(e);
        $('rawOut').textContent = bi('失败: ', 'Failed: ') + m;
        log(bi('原始命令失败: ', 'Raw command failed: ') + m, 'err');
      }
    });

    // 设置弹窗
    bind('btnCompatOpenBluefy', function () {
      var target = 'bluefy://open?url=' + encodeURIComponent(location.href);
      location.href = target;
    });
    bind('btnCompatCopy', function () {
      var btn = $('btnCompatCopy');
      var url = location.href;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () {
          btn.textContent = t('btnCopied');
          setTimeout(function () { btn.textContent = t('btnCopyUrl'); }, 1500);
        }).catch(function () { prompt(bi('请复制以下网址：', 'Copy this URL:'), url); });
      } else {
        prompt(bi('请复制以下网址：', 'Copy this URL:'), url);
      }
    });
    bind('btnCompatClose', function () { $('compatModal').hidden = true; });
    bind('btnSettings', function () {
      var saved = '';
      try { saved = JSON.parse(localStorage.getItem('elevatorBleServices') || '[]').join(', '); } catch (e) {}
      $('svcUuidInput').value = saved;
      $('settingsModal').hidden = false;
    });
    bind('btnCloseSettings', function () { $('settingsModal').hidden = true; });
    bind('btnSaveSettings', function () {
      var arr = $('svcUuidInput').value.split(/[,\s]+/).map(function (s) { return s.trim(); }).filter(Boolean);
      localStorage.setItem('elevatorBleServices', JSON.stringify(arr));
      $('settingsModal').hidden = true;
      log(bi('已保存 ' + arr.length + ' 个自定义服务 UUID（下次连接生效）',
        'Saved ' + arr.length + ' custom service UUID(s) for next connect'), 'info');
    });

    // 小眼睛切换
    document.querySelectorAll('.eye').forEach(function (b) {
      b.addEventListener('click', function () {
        var el = $(b.dataset.target);
        if (el) el.type = el.type === 'password' ? 'text' : 'password';
      });
    });

    // 高级字段解锁弹窗
    function openAdvModal() {
      var saved = getAdvPassword();
      $('advTitle').textContent = saved ? t('advTitleVerify') : t('advTitleSetup');
      $('advHint').textContent = saved
        ? bi('输入高级密码以查看和修改 MQTT 服务器 / 凭证 / APN。', 'Enter advanced password to view/edit MQTT & APN settings.')
        : bi('首次使用请设置高级密码（至少 4 位），之后才能查看和修改 MQTT 服务器 / 凭证 / APN。', 'First-time setup: create a password (≥ 4 chars) to protect MQTT & APN settings.');
      $('advPwd').value = '';
      $('advPwd2').value = '';
      $('advPwd2').hidden = !!saved;
      $('advErr').textContent = '';
      $('advModal').hidden = false;
      $('advPwd').focus();
    }
    bind('btnAdvUnlock', openAdvModal);
    bind('btnAdvCancel', function () { $('advModal').hidden = true; });
    bind('btnAdvConfirm', function () {
      var saved = getAdvPassword();
      var p = $('advPwd').value;
      if (!saved) {
        if (p.length < 4) { $('advErr').textContent = bi('密码至少 4 位', 'Password must be at least 4 characters'); return; }
        if (p !== $('advPwd2').value) { $('advErr').textContent = bi('两次输入的密码不一致', 'Passwords do not match'); return; }
        setAdvPassword(p);
        log(bi('已设置高级密码', 'Advanced password configured'), 'info');
      } else if (p !== saved) {
        $('advErr').textContent = bi('密码错误', 'Incorrect password');
        return;
      }
      state.advancedUnlocked = true;
      $('advModal').hidden = true;
      applyConfigVisibility();
      log(bi('高级字段已解锁（刷新页面或点“锁定”后重新隐藏）', 'Advanced fields unlocked'), 'info');
    });
    bind('btnAdvLock', function () {
      state.advancedUnlocked = false;
      applyConfigVisibility();
      log(bi('高级字段已重新隐藏', 'Advanced fields locked'), 'info');
    });
  }

  /* ---------------- 启动 ---------------- */
  window.__elevatorApplyProjectFloorTop = function (n) {
    var top = parseInt(n, 10);
    if (isNaN(top) || top < 2 || top > 93) return;
    if (state.connected) return; // 已连接时以设备配置为准，避免覆盖现场设备参数
    deployState.floorTop = top;
    var inp = $('deployFloorTop');
    if (inp) inp.value = top;
    setCallTestFloorTop(top);
    renderDeployBoard();
  };
  window.__elevatorBuildDeploySnapshot = function (action) {
    var diag = analyzeDuplicates();
    var floors = [];
    for (var fi = 1; fi <= deployState.floorTop; fi++) {
      var fl = deployState.floors[fi];
      if (!fl) continue;
      floors.push({
        index: fi,
        name: fl.name || (fi + 'F'),
        slots: (fl.slots || []).filter(Boolean)
      });
    }
    var okList = [], failList = [], skipList = [];
    for (var cf = 1; cf <= ctState.floorTop; cf++) {
      if (ctState.results[cf] === 'ok') okList.push(cf);
      else if (ctState.results[cf] === 'fail') failList.push(cf);
      else if (ctState.results[cf] === 'skip') skipList.push(cf);
    }
    return {
      action: action || 'deploy_sync',
      floorTop: deployState.floorTop,
      configuredFloors: diag.configuredFloors,
      totalTags: diag.totalTags,
      dupConflicts: diag.conflicts.length,
      floors: floors,
      callTest: { ok: okList, fail: failList, skip: skipList }
    };
  };
  initTabs();
  initButtons();
  applyConfigVisibility();
  applyLangToUi();
  checkSupport(true);
  if (window.ElevatorSync) window.ElevatorSync.init();
  log(bi('工程部署台已就绪。连接设备后可在「楼层部署」页同步并逐层录入 RFID。',
    'Workbench ready. Connect a device to sync floors and enroll RFID tags.'), 'info');
})();
