/* 梯控模块 · 工厂检测台（/ble/factory）
 * 管理员登录门禁 + Web Bluetooth 引导式检测：设备信息、楼层灯光、开关门、气压、配网、网络诊断；检测记录保存 D1；完成测试后可发货。
 */
(function () {
  'use strict';

  var P = window.ElevatorProtocol;
  var CMD = P.CMD;
  var LS_ADMIN = 'qy_admin_last_profile';
  var REQUIRED_STEPS = ['deviceInfo', 'floors', 'doorOpen', 'doorClose', 'pressure', 'provision', 'network'];
  var PROV_MODES = ['WIFI', 'RNDIS'];
  var PROV_MODE_LABELS = { WIFI: 'WiFi', RNDIS: '4G (RNDIS)' };
  var DEFAULT_MIN_RSSI = -100;
  var STEP_LABELS = {
    deviceInfo: '设备信息', floors: '楼层灯光', doorOpen: '开门测试', doorClose: '关门测试',
    pressure: '气压检测', provision: '配网', network: '网络诊断'
  };
  var WIZARD_TITLES = {
    deviceInfo: '设备信息与固件读取', floors: '楼层灯光测试', doorOpen: '开门测试',
    doorClose: '关门测试', pressure: '气压数值检测', provision: '配网（WiFi / 4G）', network: '网络诊断'
  };
  var STATUS_LABELS = { passed: '合格待发', failed: '测试失败', in_progress: '测试中未完成', shipped: '已发货', returned: '返厂重测中' };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt(ts) {
    if (!ts) return '—';
    try { return new Date(ts).toLocaleString('zh-CN', { hour12: false }); } catch (e) { return String(ts); }
  }
  function fmtTime(ts) {
    if (!ts) return '';
    try { return new Date(ts).toLocaleTimeString('zh-CN', { hour12: false }); } catch (e) { return ''; }
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  var F = {
    admin: null,
    overview: { summary: { total: 0, passed: 0, failed: 0, inProgress: 0, shipped: 0, passedUnshipped: 0, returned: 0 }, devices: [], eligibleProjects: [] },
    deviceCheck: null,
    device: null, server: null, service: null, writeChar: null, notifyChar: null,
    connected: false, busy: false, connecting: false,
    info: { bleName: '', deviceId: '', imei: '', iccid: '', fwVersion: '', floorTop: 0 },
    cfg: null, netInfo: null, pendingDeviceInfoStep: null,
    test: null, isHistory: false, steps: {}, pressure: {}, network: {}, provision: {}, notes: '',
    saving: false, saveChain: Promise.resolve(), savedAt: null,
    waiters: {}, gattChain: Promise.resolve(),
    rqid: 1,
    pendingVerify: null, rebooting: false, manualDisconnect: false,
    reconnectTimer: null, reconnectTries: 0,
    activeTab: 'test', libFilter: 'all',
    wizardStep: 0,
    shipping: false
  };

  function log(msg, cls) {
    var box = $('log'); if (!box) return;
    var d = document.createElement('div');
    d.className = 'logline ' + (cls || '');
    d.textContent = '[' + fmtTime(Date.now()) + '] ' + msg;
    box.appendChild(d);
    while (box.childNodes.length > 400) box.removeChild(box.firstChild);
    box.scrollTop = box.scrollHeight;
  }
  function logTx(f) { if (f) log('TX ' + P.cmdName(f.cmd) + ' ' + P.toHex(f.raw), 'tx'); }
  function logRx(f) { if (f) log('RX ' + f.name + ' [' + f.len + 'B] ' + (f.payload.length <= 32 ? P.toHex(f.payload) : P.toHex(f.payload.slice(0, 32)) + '…'), 'info'); }

  async function api(path, opts) {
    var r = await fetch(path, Object.assign({ credentials: 'include' }, opts || {}));
    var d = null;
    try { d = await r.json(); } catch (e) {}
    if (!r.ok) {
      var err = new Error((d && d.error) ? d.error : ('HTTP ' + r.status));
      err.status = r.status; err.data = d;
      throw err;
    }
    return d;
  }

  /* ================= 管理员登录门禁 ================= */
  function readLocalAdmin() {
    try {
      var p = JSON.parse(localStorage.getItem(LS_ADMIN) || 'null');
      return (p && p.username) ? p : null;
    } catch (e) { return null; }
  }
  function saveLocalAdmin(u) {
    try {
      localStorage.setItem(LS_ADMIN, JSON.stringify({
        username: u.username, displayName: u.displayName || u.username,
        role: u.role || 'admin', savedAt: new Date().toISOString()
      }));
    } catch (e) {}
  }

  function showGate(msg) {
    F.admin = null;
    $('authGate').hidden = false;
    $('factoryMain').hidden = true;
    $('btnConnect').disabled = true;
    $('btnDisconnect').disabled = true;
    var local = readLocalAdmin();
    var hint = $('localAdminHint');
    if (local) {
      hint.hidden = false;
      hint.innerHTML = '💾 本机已记录管理员：<strong>' + esc(local.displayName || local.username) + '</strong>（' +
        esc(local.username) + ' · ' + (local.role === 'superadmin' ? '超级管理员' : '普通管理员') + '）' +
        '<br>点击「读取本机已登录管理员」可自动恢复同浏览器登录态；若已过期请重新输入密码。';
      if (!$('loginUser').value) $('loginUser').value = local.username || '';
    } else {
      hint.hidden = true;
    }
    if (msg) $('loginErr').textContent = msg;
  }

  function enterFactory(user) {
    F.admin = user;
    saveLocalAdmin(user);
    $('authGate').hidden = true;
    $('factoryMain').hidden = false;
    $('loginErr').textContent = '';
    $('operatorName').textContent = user.displayName || user.username;
    $('operatorRole').textContent = user.role === 'superadmin' ? '超级管理员' : '普通管理员';
    $('btnConnect').disabled = !!F.connected;
    log('管理员已登录：' + (user.displayName || user.username) + '（' + (user.role === 'superadmin' ? '超级管理员' : '普通管理员') + '）', 'ok');
    refreshOverview();
  }

  async function checkAuth(silent) {
    try {
      var me = await api('/api/auth/me');
      if (me && me.authenticated && me.user) { enterFactory(me.user); return true; }
    } catch (e) {}
    if (!silent) showGate('未检测到有效的管理员登录态，请先登录。');
    return false;
  }

  $('loginForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var err = $('loginErr'); err.textContent = '';
    var btn = $('btnLoginSubmit'); if (btn.disabled) return;
    btn.disabled = true; btn.textContent = '登录中…';
    try {
      var res = await api('/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: $('loginUser').value.trim(), password: $('loginPass').value })
      });
      $('loginPass').value = '';
      enterFactory(res.user);
    } catch (ex) {
      err.textContent = ex.message || '登录失败';
    } finally {
      btn.disabled = false; btn.textContent = '登录并进入工厂检测';
    }
  });

  $('btnCheckSession').addEventListener('click', async function () {
    $('loginErr').textContent = '';
    var ok = await checkAuth(false);
    if (!ok) {
      var local = readLocalAdmin();
      $('loginErr').textContent = local
        ? '未读取到有效登录态（可能已过期）。本机记录管理员为 ' + local.username + '，请输入密码登录。'
        : '未读取到本机已登录管理员，请先登录。';
    }
  });

  $('btnLogout').addEventListener('click', async function () {
    if (F.connected) disconnectDevice();
    try { await api('/api/auth/logout', { method: 'POST' }); } catch (e) {}
    $('loginErr').textContent = '';
    showGate('');
    log('管理员已退出', 'info');
  });

  /* ================= 顶部统计 / 概述数据 ================= */
  async function refreshOverview() {
    if (!F.admin) return;
    try {
      var res = await api('/api/factory/overview');
      F.overview = res;
      renderStats();
      renderShipPanel();
      renderLibrary();
    } catch (e) {
      if (e.status === 401) { showGate('登录已过期，请重新登录。'); return; }
      log('加载梯控库统计失败: ' + e.message, 'err');
    }
  }
  function renderStats() {
    var s = F.overview.summary || {};
    $('statTotal').textContent = s.total || 0;
    $('statPassed').textContent = s.passed || 0;
    $('statFailed').textContent = s.failed || 0;
    $('statInProgress').textContent = s.inProgress || 0;
    $('statShipped').textContent = s.shipped || 0;
    $('statReturned').textContent = s.returned || 0;
  }
  function renderLibrary() {
    var list = (F.overview.devices || []).slice();
    var q = ($('libSearch').value || '').trim().toLowerCase();
    if (F.libFilter === 'returned') list = list.filter(function (d) { return !!d.isReturned; });
    else if (F.libFilter !== 'all') list = list.filter(function (d) { return d.warehouseStatus === F.libFilter; });
    if (q) {
      list = list.filter(function (d) {
        return [d.deviceId, d.bleName, d.projectName, d.userAccount, d.operatorName, d.robotSn].some(function (x) {
          return String(x || '').toLowerCase().indexOf(q) >= 0;
        });
      });
    }
    var tb = $('libList');
    if (!list.length) {
      tb.innerHTML = '<tr class="empty-row"><td colspan="7">暂无匹配梯控记录</td></tr>';
      return;
    }
    tb.innerHTML = list.map(function (d) {
      var ws = d.warehouseStatus;
      return '<tr>' +
        '<td><strong class="mono">' + esc(d.deviceId) + '</strong><br><small>' + esc(d.bleName || '—') + '</small></td>' +
        '<td><span class="lib-status ' + esc(ws) + '">' + esc(STATUS_LABELS[ws] || ws) + '</span>' +
          (d.isReturned ? '<br><small><span class="lib-status returned">返厂 ' + d.returnCount + ' 次</span></small>' : '') + '</td>' +
        '<td>' + d.testCount + ' 次<br><small>最近：' + fmt(d.latestUpdatedAt) + '</small></td>' +
        '<td>' + esc(d.operatorName || '—') + '<br><small>' + fmt(d.latestFinishedAt || d.latestStartedAt) + '</small></td>' +
        '<td>' + esc(d.projectName || '—') + (d.userAccount ? '<br><small>' + esc(d.userAccount) + '</small>' : '') + '</td>' +
        '<td class="mono">' + esc(d.robotSn || '—') + '</td>' +
        '<td><div class="row" style="gap:4px">' +
          '<button class="btn btn-ghost btn-xs" type="button" data-lib-act="history" data-dev="' + esc(d.deviceId) + '">历史</button>' +
          (d.shipment ? '<button class="btn btn-danger btn-xs" type="button" data-lib-act="return" data-dev="' + esc(d.deviceId) + '">退货返厂</button>' : '') +
        '</div></td>' +
      '</tr>';
    }).join('');
  }
  $('libList').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-lib-act]'); if (!b) return;
    var devId = b.dataset.dev;
    var d = (F.overview.devices || []).find(function (x) { return x.deviceId === devId; });
    if (b.dataset.libAct === 'history') { showDeviceHistoryDetail(devId); }
    else if (b.dataset.libAct === 'return' && d && d.shipment) { showReturnFormDialog(devId, d.shipment, 'factory_ble'); }
  });

  /* ================= 发货管理 ================= */
  function renderShipPanel() {
    var devices = (F.overview.devices || []).filter(function (d) { return d.warehouseStatus === 'passed' && !d.shipment; });
    var projects = F.overview.eligibleProjects || [];
    var devSel = $('shipDevice');
    var prevDev = devSel.value;
    devSel.innerHTML = devices.length
      ? '<option value="">— 请选择已完成测试的梯控 —</option>' + devices.map(function (d) {
          return '<option value="' + esc(d.deviceId) + '">' + esc(d.deviceId) + ' · ' + esc(d.bleName || '') +
            (d.isReturned ? ' · 返厂重测 ' + d.returnCount + ' 次' : '') +
            ' · 测试通过 ' + fmt(d.latestFinishedAt || d.latestUpdatedAt) + '</option>';
        }).join('')
      : '<option value="">— 暂无完成测试待发货的梯控 —</option>';
    if (devices.some(function (d) { return d.deviceId === prevDev; })) devSel.value = prevDev;

    var projSel = $('shipProject');
    var prevProj = projSel.value;
    projSel.innerHTML = projects.length
      ? '<option value="">— 请选择「线束完成」状态的发货项目 —</option>' + projects.map(function (p) {
          return '<option value="' + esc(p.id) + '">' + esc(p.name) + ' · ' + esc(p.userAccount || '—') +
            (p.address ? ' · ' + esc(p.address) : '') + ' · ' + (p.floorCount || '—') + '层</option>';
        }).join('')
      : '<option value="">— 暂无线束完成的可发货项目（请先在系统中创建/推进项目至「线束完成」）—</option>';
    if (projects.some(function (p) { return p.id === prevProj; })) projSel.value = prevProj;

    renderShipInfo();

    var shipped = (F.overview.devices || []).filter(function (d) { return d.shipment; });
    $('shippedCount').textContent = '共 ' + shipped.length + ' 台';
    $('shippedList').innerHTML = shipped.length ? shipped.map(function (d) {
      var s = d.shipment;
      return '<tr>' +
        '<td class="mono">' + esc(d.deviceId) + '</td>' +
        '<td class="mono">' + esc(s.robotSn || '—') + '</td>' +
        '<td>' + esc(s.projectName || '—') + '</td>' +
        '<td>' + esc(s.userAccount || '—') + '</td>' +
        '<td>' + esc(s.projectAddress || '—') + '</td>' +
        '<td>' + esc(s.shippedByName || '—') + '<br><small>' + fmt(s.shippedAt) + '</small></td>' +
        '<td><button class="btn btn-danger btn-xs" type="button" data-ship-act="return" data-dev="' + esc(d.deviceId) + '">退货返厂</button></td>' +
      '</tr>';
    }).join('') : '<tr class="empty-row"><td colspan="7">暂无已发货梯控</td></tr>';
  }
  $('shippedList').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-ship-act="return"]'); if (!b) return;
    var devId = b.dataset.dev;
    var d = (F.overview.devices || []).find(function (x) { return x.deviceId === devId; });
    if (d && d.shipment) showReturnFormDialog(devId, d.shipment, 'factory_ble');
  });
  function renderShipInfo() {
    var devId = $('shipDevice').value;
    var projId = $('shipProject').value;
    var dev = (F.overview.devices || []).find(function (d) { return d.deviceId === devId; });
    var proj = (F.overview.eligibleProjects || []).find(function (p) { return p.id === projId; });
    var dBox = $('shipDeviceInfo');
    if (dev) {
      dBox.hidden = false;
      dBox.innerHTML = '<strong>待发货梯控：</strong><span class="mono">' + esc(dev.deviceId) + '</span>' +
        ' · 测试次数 ' + dev.testCount + ' · 最近通过 ' + fmt(dev.latestFinishedAt || dev.latestUpdatedAt) +
        ' · 操作员 ' + esc(dev.operatorName || '—');
    } else { dBox.hidden = true; dBox.innerHTML = ''; }
    var pBox = $('shipProjectInfo');
    if (proj) {
      pBox.hidden = false;
      pBox.innerHTML = '<strong>发货项目：</strong>' + esc(proj.name) + '（' + esc(proj.id) + '）<br>' +
        '<div class="kv"><span>客户账号：<strong>' + esc(proj.userAccount || '—') + '</strong></span>' +
        '<span>地址：<strong>' + esc(proj.address || '—') + '</strong></span>' +
        '<span>楼层：<strong>' + (proj.floorCount || '—') + '</strong></span>' +
        '<span>联系人：<strong>' + esc(proj.contactName || '—') + ' ' + esc(proj.contactPhone || '') + '</strong></span></div>' +
        '<small>确认发货后项目状态将从「线束完成」变更为「已发货」</small>';
    } else { pBox.hidden = true; pBox.innerHTML = ''; }
    $('btnShip').disabled = !(dev && proj) || F.shipping;
  }
  $('shipDevice').addEventListener('change', renderShipInfo);
  $('shipProject').addEventListener('change', renderShipInfo);
  $('btnRefreshShip').addEventListener('click', function () { refreshOverview(); });
  $('btnShip').addEventListener('click', async function () {
    if (F.shipping) return;
    var devId = $('shipDevice').value;
    var projId = $('shipProject').value;
    if (!devId) { showToast('请选择要发货的梯控', 'warn'); return; }
    if (!projId) { showToast('请选择发货项目', 'warn'); return; }
    var dev = (F.overview.devices || []).find(function (d) { return d.deviceId === devId; });
    var proj = (F.overview.eligibleProjects || []).find(function (p) { return p.id === projId; });
    if (!dev || !proj) return;
    if (!confirm('确认发货？\n\n梯控设备：' + dev.deviceId + '\n发货项目：' + proj.name + '（' + (proj.userAccount || '—') + '）\n机器人SN：' + ($('shipRobotSn').value.trim() || '未填写') + '\n\n确认后项目状态将变更为「已发货」。')) return;
    F.shipping = true; renderShipInfo();
    $('shipMsg').textContent = '正在提交发货…';
    try {
      var res = await api('/api/factory/shipments', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: devId, projectId: projId, robotSn: $('shipRobotSn').value.trim() })
      });
      $('shipMsg').textContent = '✅ 发货成功：设备 ' + res.shipment.deviceId + ' 已发货至项目「' + res.shipment.projectName + '」';
      $('shipRobotSn').value = '';
      $('shipDevice').value = ''; $('shipProject').value = '';
      log('发货成功：设备 ' + res.shipment.deviceId + ' → 项目 ' + res.shipment.projectName + ' 状态=shipped', 'ok');
      await refreshOverview();
    } catch (e) {
      $('shipMsg').textContent = '❌ 发货失败：' + e.message;
      if (e.status === 401) showGate('登录已过期，请重新登录。');
    } finally {
      F.shipping = false; renderShipInfo();
    }
  });

  /* ================= 登录后初始化 ================= */
  function switchFactoryTab(tab) {
    F.activeTab = tab;
    document.querySelectorAll('#factoryTabs .tab').forEach(function (x) { x.classList.toggle('active', x.dataset.ftab === tab); });
    ['test', 'ship', 'library'].forEach(function (t) {
      var panel = $('fpanel-' + t);
      panel.classList.toggle('active', t === tab);
      panel.hidden = (t !== tab);
    });
    if (tab === 'ship') { refreshOverview(); }
    if (tab === 'library') { refreshOverview(); }
  }
  $('factoryTabs').addEventListener('click', function (e) {
    var btn = e.target.closest('.tab'); if (!btn || !btn.dataset.ftab) return;
    switchFactoryTab(btn.dataset.ftab);
  });

  $('btnRefreshStats').addEventListener('click', function () { refreshOverview(); log('已刷新统计', 'info'); });
  $('btnClearLog').addEventListener('click', function () { $('log').innerHTML = ''; });
  $('libFilterBar').addEventListener('click', function (e) {
    var p = e.target.closest('.pill'); if (!p) return;
    document.querySelectorAll('#libFilterBar .pill').forEach(function (x) { x.classList.remove('active'); });
    p.classList.add('active');
    F.libFilter = p.dataset.ffilter || 'all';
    renderLibrary();
  });
  $('libSearch').addEventListener('input', renderLibrary);

  /* ================= Web Bluetooth 基础（参考 ble/app.js） ================= */
  function serviceCandidates() {
    var extra = [];
    try {
      var saved = JSON.parse(localStorage.getItem('elevatorBleServices') || '[]');
      if (Array.isArray(saved)) extra = saved.filter(Boolean);
    } catch (e) {}
    return extra.concat([
      '00000000-0000-0000-0000-000000180000',
      '00001800-0000-0000-0000-000000000000',
      '00001800-0000-1000-8000-00805f9b34fb'
    ]);
  }
  function checkBleSupport() {
    var warn = $('supportWarning');
    var msg = '';
    if (!window.isSecureContext) msg = '当前不是 HTTPS 安全上下文，浏览器不会开放蓝牙能力，请使用 https://liftbox.ccwu.cc/ble/factory 访问。';
    else if (!('bluetooth' in navigator)) msg = '当前浏览器不支持 Web Bluetooth，请使用电脑版 Chrome / Edge 或手机端 Bluefy 浏览器。';
    if (msg) { warn.hidden = false; warn.textContent = msg; return false; }
    warn.hidden = true; return true;
  }
  function bytesFromDataView(dv) {
    var a = new Uint8Array(dv.byteLength);
    for (var i = 0; i < dv.byteLength; i++) a[i] = dv.getUint8(i);
    return a;
  }
  function enqueueGatt(fn) {
    var next = F.gattChain.then(fn, fn);
    F.gattChain = next.catch(function () {});
    return next;
  }
  function setConn(kind, text) {
    var el = $('connState');
    el.textContent = text;
    el.className = 'badge ' + (kind === 'on' ? 'badge-on' : kind === 'busy' ? 'badge-busy' : 'badge-off');
  }
  function nextRqid() {
    var v = F.rqid;
    if (v <= 0 || v > 65535) v = 1;
    F.rqid = v >= 65535 ? 1 : v + 1;
    return v;
  }

  function onNotify(ev) {
    var bytes = bytesFromDataView(ev.target.value);
    var f = P.parsePacket(bytes);
    if (!f) return;
    if (f.incomplete) { log('收到不完整 BLE 帧，已忽略', 'err'); return; }
    logRx(f);
    var w = F.waiters[f.cmd];
    if (w) {
      delete F.waiters[f.cmd];
      clearTimeout(w.timer);
      w.resolve(f);
    } else {
      log('收到未匹配通知: ' + f.name, 'info');
    }
  }
  function writeFrame(frame) {
    return enqueueGatt(async function () {
      var c = F.writeChar;
      if (!c) throw new Error('设备未连接');
      var useNoRsp = frame.length > 20 && c.properties.writeWithoutResponse && typeof c.writeValueWithoutResponse === 'function';
      for (var attempt = 0; attempt < 3; attempt++) {
        try {
          if (useNoRsp) return await c.writeValueWithoutResponse(frame);
          return await c.writeValue(frame);
        } catch (e) {
          var raw = (e && e.message) ? e.message : String(e);
          if (/already in progress/i.test(raw) && attempt < 2) { await sleep(180 * (attempt + 1)); continue; }
          throw e;
        }
      }
    });
  }
  function sendCmd(cmd, payload, timeoutMs) {
    return new Promise(function (resolve, reject) {
      if (!F.connected) return reject(new Error('设备未连接'));
      if (F.waiters[cmd]) return reject(new Error('命令 ' + P.cmdName(cmd) + ' 正在等待响应'));
      var frame = P.buildPacket(cmd, payload || new Uint8Array(0));
      var timer = setTimeout(function () {
        delete F.waiters[cmd];
        reject(new Error('命令 ' + P.cmdName(cmd) + ' 超时（未收到设备通知）'));
      }, timeoutMs || 5000);
      F.waiters[cmd] = { resolve: resolve, reject: reject, timer: timer };
      writeFrame(frame).then(function () { logTx(P.parsePacket(frame)); }).catch(function (err) {
        clearTimeout(timer); delete F.waiters[cmd]; reject(err);
      });
    });
  }
  function rejectAllWaiters(err) {
    Object.keys(F.waiters).forEach(function (k) {
      var w = F.waiters[k]; delete F.waiters[k]; clearTimeout(w.timer); w.reject(err);
    });
  }

  async function discover(srv) {
    var services = [];
    try { services = await srv.getPrimaryServices(); } catch (e) {}
    var cand = serviceCandidates();
    for (var i = 0; i < cand.length; i++) {
      try {
        var s = await srv.getPrimaryService(cand[i]);
        if (!services.some(function (x) { return x.uuid.toLowerCase() === s.uuid.toLowerCase(); })) services.push(s);
      } catch (e) {}
    }
    for (var j = 0; j < services.length; j++) {
      var svc = services[j], chars;
      try { chars = await svc.getCharacteristics(); } catch (e) { continue; }
      var w = null, n = null;
      for (var k = 0; k < chars.length; k++) {
        var c = chars[k];
        if (!n && c.properties.notify) n = c;
        if (!w && (c.properties.write || c.properties.writeWithoutResponse)) w = c;
      }
      if (w && n) return { service: svc, writeChar: w, notifyChar: n };
    }
    throw new Error('未找到包含「可写 + 可通知」特征的服务');
  }

  async function connectDevice() {
    if (!F.admin) { showGate('请先登录管理员账号'); return; }
    if (!checkBleSupport()) return;
    if (F.connected || F.connecting) return;
    F.manualDisconnect = false;
    F.connecting = true;
    updateButtons();
    setConn('busy', '选择设备中…');
    var all = $('chkAllDevices') && $('chkAllDevices').checked;
    var opts = all
      ? { acceptAllDevices: true, optionalServices: serviceCandidates() }
      : { filters: [{ namePrefix: 'ELEVATOR_CONFIG' }], optionalServices: serviceCandidates() };
    var dev;
    try {
      dev = await navigator.bluetooth.requestDevice(opts);
    } catch (e) {
      F.connecting = false; updateButtons();
      setConn('off', '未连接');
      var msg = (e && e.message) ? e.message : String(e);
      log('选择设备取消/失败: ' + msg, /cancel/i.test(msg) ? 'info' : 'err');
      return;
    }
    F.connecting = false;
    await connectWithDevice(dev);
  }

  async function connectWithDevice(dev) {
    clearTimeout(F.reconnectTimer); F.reconnectTimer = null;
    F.manualDisconnect = false;
    setConn('busy', '连接中…');
    log('正在连接设备 ' + (dev.name || dev.id) + '…', 'info');
    try {
      var srv = await enqueueGatt(function () { return dev.gatt.connect(); });
      var found = await enqueueGatt(function () { return discover(srv); });
      await setupDevice(dev, srv, found);
    } catch (e) {
      log('连接失败: ' + ((e && e.message) || e), 'err');
      setConn('off', '未连接');
      F.connecting = false; updateButtons();
      if (dev && dev.gatt && dev.gatt.connected) { try { dev.gatt.disconnect(); } catch (e2) {} }
    }
  }

  function scheduleReconnect() {
    if (!F.device || F.manualDisconnect || F.connected) return;
    if (F.reconnectTimer) return;
    if (F.reconnectTries >= 25) {
      log('设备重连超时（25 次）', 'err');
      setConn('off', '未连接');
      if (F.pendingVerify) failProvision('设备重启后超时未重连');
      F.busy = false; F.rebooting = false; updateButtons();
      return;
    }
    F.reconnectTries++;
    setConn('busy', '等待重连(' + F.reconnectTries + '/25)…');
    F.reconnectTimer = setTimeout(async function () {
      F.reconnectTimer = null;
      if (F.connected || F.manualDisconnect || !F.device) return;
      try {
        var srv = await enqueueGatt(function () { return F.device.gatt.connect(); });
        var found = await enqueueGatt(function () { return discover(srv); });
        await setupDevice(F.device, srv, found);
      } catch (e) {
        scheduleReconnect();
      }
    }, F.reconnectTries === 1 ? 900 : 1600);
  }

  function onDisconnected() {
    F.connected = false;
    F.writeChar = null; F.notifyChar = null; F.server = null; F.service = null;
    rejectAllWaiters(new Error('蓝牙连接已断开'));
    setConn('off', '已断开');
    $('btnConnect').disabled = !F.admin;
    $('btnDisconnect').disabled = true;
    log('设备连接已断开', 'err');
    updateButtons();
    if (!F.manualDisconnect) scheduleReconnect();
  }

  async function setupDevice(dev, srv, found) {
    F.device = dev; F.server = srv; F.service = found.service;
    F.writeChar = found.writeChar; F.notifyChar = found.notifyChar;
    F.connected = true; F.connecting = false; F.reconnectTries = 0;
    clearTimeout(F.reconnectTimer); F.reconnectTimer = null;
    if (!dev.__factoryDisconnectedBound) {
      dev.addEventListener('gattserverdisconnected', onDisconnected);
      dev.__factoryDisconnectedBound = true;
    }
    try { await enqueueGatt(function () { return F.notifyChar.startNotifications(); }); } catch (e) {}
    if (!F.notifyChar.__factoryNotifyBound) {
      F.notifyChar.addEventListener('characteristicvaluechanged', onNotify);
      F.notifyChar.__factoryNotifyBound = true;
    }
    $('devName').textContent = dev.name || '(未命名设备)';
    $('devMeta').textContent = 'SVC ' + found.service.uuid;
    $('btnConnect').disabled = true; $('btnDisconnect').disabled = false;
    setConn('on', '已连接');
    log('连接成功: ' + (dev.name || dev.id), 'ok');

    await readDeviceBasics();
    await handleConnectedDeviceHistory();
    renderAll();
    updateButtons();

    if (F.pendingVerify) {
      await verifyProvisioning();
    }
  }

  function disconnectDevice() {
    F.manualDisconnect = true;
    clearTimeout(F.reconnectTimer); F.reconnectTimer = null;
    F.busy = false; F.rebooting = false;
    if (F.pendingVerify) { F.pendingVerify = null; }
    if (F.device && F.device.gatt && F.device.gatt.connected) {
      try { F.device.gatt.disconnect(); } catch (e) {}
    }
    F.connected = false;
    setConn('off', '未连接');
    $('btnConnect').disabled = !F.admin;
    $('btnDisconnect').disabled = true;
    updateButtons();
    log('已手动断开设备', 'info');
  }
  $('btnConnect').addEventListener('click', connectDevice);
  $('btnDisconnect').addEventListener('click', disconnectDevice);

  /* ================= 设备信息读取 ================= */
  async function readDeviceBasics() {
    var info = {
      bleName: (F.device && F.device.name) || '',
      deviceId: '', imei: '', iccid: '', fwVersion: '',
      floorTop: F.info.floorTop || 0
    };
    var diOk = false;
    try {
      var di = await sendCmd(CMD.DEVICE_INFO, new Uint8Array(0), 3000);
      if (di && di.payload) {
        var pd = P.parseDeviceInfo(di.payload);
        if (pd.version) info.fwVersion = pd.version;
        diOk = true;
      }
    } catch (e) { log('读取 DEVICE_INFO 失败: ' + e.message, 'err'); }
    try {
      var oi = await sendCmd(CMD.OTA_INFO, new Uint8Array(0), 3500);
      if (oi && oi.payload) {
        var po = P.parseOtaInfo(oi.payload);
        if (po.uuid) { info.deviceId = po.uuid; info.imei = po.uuid; }
        if (po.iccid) info.iccid = po.iccid;
      }
    } catch (e) { log('读取 OTA_INFO 失败: ' + e.message, 'info'); }
    if (!info.deviceId) info.deviceId = (F.device && (F.device.name || F.device.id)) || '';
    if (!info.deviceId) info.deviceId = F.info.deviceId || '';

    try {
      var cr = await sendCmd(CMD.GET_CONFIG, new Uint8Array(0), 8000);
      if (cr && cr.payload) {
        var c = P.parseConfig(cr.payload); F.cfg = c;
        if (c.floor_top >= 2 && c.floor_top <= 93) info.floorTop = c.floor_top;
      }
    } catch (e) { log('读取 GET_CONFIG 失败: ' + e.message, 'err'); }

    try {
      var nr = await sendCmd(CMD.NET_INFO, new Uint8Array(0), 5000);
      if (nr && nr.payload) {
        var n = P.parseNetwork(nr.payload); F.netInfo = n;
        if (n.imei) info.imei = n.imei;
        if (n.iccid && !info.iccid) info.iccid = n.iccid;
        if (n.fw_version && !info.fwVersion) info.fwVersion = n.fw_version;
        renderRunningNet(n);
      }
    } catch (e) { log('读取 NET_INFO 失败: ' + e.message, 'info'); }

    F.info = info;
    F.pendingDeviceInfoStep = {
      status: (info.deviceId && diOk) ? 'passed' : 'failed',
      at: new Date().toISOString(),
      detail: 'SN=' + info.deviceId + ' · FW=' + (info.fwVersion || '未知') + ' · IMEI=' + (info.imei || '—') +
        ' · ICCID=' + (info.iccid || '—') + ' · 最高层=' + (info.floorTop || '—')
    };
    renderInfo();
    log('设备信息: SN=' + info.deviceId + ', FW=' + (info.fwVersion || '—') + ', 最高层=' + (info.floorTop || '—'), 'info');
  }

  function renderRunningNet(n) {
    var el = $('provRunningMode');
    if (!el) return;
    if (!n) { el.textContent = ''; return; }
    el.textContent = '设备当前联网通道：' + (n.net_if || '—') + ' · ' + (n.connected ? ('在线' + (n.ip ? ' ' + n.ip : '')) : '离线');
  }

  /* ================= 连接前历史核对 / 退货机处理 ================= */
  function openDhm(title, bodyHtml, actions) {
    $('dhmTitle').textContent = title;
    $('dhmBody').innerHTML = bodyHtml;
    var box = $('dhmActions');
    box.innerHTML = '';
    (actions || []).forEach(function (a) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn ' + (a.cls || 'btn-ghost') + ' btn-sm';
      btn.textContent = a.label;
      btn.addEventListener('click', function () {
        if (a.close !== false) closeDhm();
        if (a.onClick) a.onClick();
      });
      box.appendChild(btn);
    });
    $('deviceHistoryModal').hidden = false;
  }
  function closeDhm() { $('deviceHistoryModal').hidden = true; }
  $('dhmClose').addEventListener('click', closeDhm);
  $('deviceHistoryModal').addEventListener('click', function (e) {
    if (e.target === $('deviceHistoryModal')) closeDhm();
  });

  function checkKvHtml(items) {
    return '<div class="dhm-kv">' + items.map(function (it) {
      return '<div><span>' + esc(it[0]) + '</span><strong class="' + (it[2] ? 'mono' : '') + '">' + esc(it[1] == null ? '—' : it[1]) + '</strong></div>';
    }).join('') + '</div>';
  }

  async function handleConnectedDeviceHistory() {
    if (!F.info.deviceId) return;
    var check = null;
    try {
      var qs = 'deviceId=' + encodeURIComponent(F.info.deviceId) +
        '&imei=' + encodeURIComponent(F.info.imei || '') + '&bleName=' + encodeURIComponent(F.info.bleName || '');
      check = await api('/api/factory/device-check?' + qs);
    } catch (e) {
      log('查询梯控历史失败: ' + e.message, 'err');
      if (e.status === 401) { showGate('登录已过期，请重新登录。'); return; }
    }
    F.deviceCheck = check;
    renderHistoryBanner();
    if (!check || !check.exists) {
      await syncTestOnConnect();
      return;
    }
    if (check.warehouseStatus === 'shipped' || check.shipment) {
      showShippedDeviceDialog(check);
    } else {
      showExistingDeviceDialog(check);
    }
  }

  function renderHistoryBanner() {
    var el = $('deviceHistoryBanner');
    var c = F.deviceCheck;
    if (!el || !c || !c.exists) { if (el) el.hidden = true; return; }
    var statusText = STATUS_LABELS[c.warehouseStatus] || c.warehouseStatus;
    var parts = [
      '<strong>历史记录提醒：</strong>该梯控（SN ' + esc(c.deviceId) + '）已有 ' + (c.testCount || 0) + ' 次工厂检测、' + (c.returnCount || 0) + ' 次返厂记录；最近状态：' + esc(statusText)
    ];
    if (c.shipment) parts.push(' · 当前发货项目：' + esc(c.shipment.projectName || '—') + '（机器人SN ' + esc(c.shipment.robotSn || '未填') + '）');
    parts.push(' <button class="btn btn-ghost btn-xs" id="btnViewDeviceHistory" type="button">查看完整历史</button>');
    el.innerHTML = parts.join('');
    el.hidden = false;
    var b = $('btnViewDeviceHistory');
    if (b) b.addEventListener('click', function () { showDeviceHistoryDetail(c.deviceId); });
  }

  function showExistingDeviceDialog(check) {
    var lt = check.latestTest || {};
    var statusText = STATUS_LABELS[check.warehouseStatus] || check.warehouseStatus;
    var body = '<div class="dhm-info"><strong>该梯控已有工厂检测记录，请选择下一步操作</strong><br>' +
      '连接设备 SN：<strong class="mono">' + esc(check.deviceId) + '</strong>，历史记录不会被覆盖。</div>' +
      checkKvHtml([
        ['当前状态', statusText],
        ['历史检测次数', (check.testCount || 0) + ' 次'],
        ['最近检测时间', fmt(lt.finishedAt || lt.updatedAt || lt.startedAt)],
        ['最近操作员', lt.operatorName || '—'],
        ['返厂次数', (check.returnCount || 0) + ' 次'],
        ['关联项目', (check.projects || []).map(function (p) { return p.name + '（' + p.status + '）'; }).join('、') || '无']
      ]);
    var actions = [];
    if (check.latestTest && check.latestTest.status === 'in_progress') {
      actions.push({ label: '继续上次未完成检测', cls: 'btn-primary', onClick: function () { startTestAfterDecision(false); } });
    }
    actions.push({
      label: '继续 · 新建一次检测',
      cls: (check.latestTest && check.latestTest.status === 'in_progress') ? 'btn-warn' : 'btn-primary',
      onClick: function () { startTestAfterDecision(true); }
    });
    actions.push({ label: '仅查看历史，不开始检测', cls: 'btn-ghost', onClick: function () { showDeviceHistoryDetail(check.deviceId); } });
    actions.push({ label: '取消并断开连接', cls: 'btn-danger', onClick: function () { disconnectDevice(); } });
    openDhm('🔎 梯控已有检测记录 · 请确认是否继续', body, actions);
  }

  async function startTestAfterDecision(forceNew) {
    try {
      await requestStartTest(forceNew);
      log(forceNew ? '操作员确认继续：已新建检测记录' : '操作员确认继续：恢复上次未完成检测', 'ok');
    } catch (e) {
      log('开始检测失败: ' + e.message, 'err');
    }
  }

  function showShippedDeviceDialog(check) {
    var sh = check.shipment || {};
    var body = '<div class="dhm-alert"><strong>⚠️ 异常提醒：该梯控已标记为「已发货」</strong><br>' +
      'SN <strong class="mono">' + esc(check.deviceId) + '</strong> 已发货至项目「' + esc(sh.projectName || '—') +
      '」，但当前正在工厂蓝牙页面连接。请核实是否为退货 / 返厂机。</div>' +
      checkKvHtml([
        ['发货项目', sh.projectName || '—'],
        ['机器人 SN', sh.robotSn || '未填写'],
        ['客户账号', sh.userAccount || '—'],
        ['项目地址', sh.projectAddress || '—'],
        ['发货人 / 时间', (sh.shippedByName || '—') + ' · ' + fmt(sh.shippedAt)],
        ['历史检测 / 返厂', (check.testCount || 0) + ' 次检测 / ' + (check.returnCount || 0) + ' 次返厂']
      ]) +
      '<div class="dhm-tip">选择「作为退货机处理」将自动从关联项目解绑设备、归档原发货记录，并把该梯控重建为待测机；之前的测试、部署、发货与返厂记录会完整保留在详情中。</div>';
    var actions = [
      { label: '作为退货机处理（解绑并重测）', cls: 'btn-danger', onClick: function () { showReturnFormDialog(check.deviceId, sh, 'factory_ble'); } },
      { label: '仅查看历史，不开始检测', cls: 'btn-ghost', onClick: function () { showDeviceHistoryDetail(check.deviceId); } },
      { label: '取消并断开连接', cls: 'btn-warn', onClick: function () { disconnectDevice(); } }
    ];
    openDhm('⚠️ 已发货梯控异常提醒', body, actions);
  }

  function showReturnFormDialog(deviceId, ship, source) {
    var body = '<div class="dhm-alert"><strong>确认作为退货机处理？</strong><br>将自动解绑「' + esc((ship && ship.projectName) || '关联项目') +
      '」及该设备绑定到的所有项目，相关项目状态置为「换机中」，归档当前发货记录，并新建待测检测记录。</div>' +
      '<div class="dhm-tip">解绑后请在管理总后台确认项目状态：等待换机可保持「换机中」，项目终止可改为「撤销」，准备重新发货请改为「线束完成」。</div>' +
      '<div class="field"><label for="dhmReason">退货 / 返厂原因</label>' +
      '<select id="dhmReason"><option>客户退货返厂</option><option>质量问题返厂</option><option>发错货退回</option><option>现场未使用退回</option><option>工厂蓝牙连接发现已发货（异常退回）</option><option>其他</option></select></div>' +
      '<div class="field mt8"><label for="dhmNote">备注（选填）</label><input id="dhmNote" placeholder="如：客户退回更换、物流退回等"></div>';
    openDhm('↩️ 退货机处理', body, [
      { label: '确认退货并解绑', cls: 'btn-danger', close: false, onClick: function () { submitReturn(deviceId, source); } },
      { label: '取消', cls: 'btn-ghost', onClick: function () {} }
    ]);
  }

  async function submitReturn(deviceId, source) {
    var reason = ($('dhmReason') && $('dhmReason').value) || '客户退货返厂';
    var note = ($('dhmNote') && $('dhmNote').value || '').trim();
    var btn = Array.prototype.find.call($('dhmActions').querySelectorAll('button'), function (b) { return b.textContent === '确认退货并解绑'; });
    if (btn) { btn.disabled = true; btn.textContent = '处理中…'; }
    try {
      var res = await api('/api/factory/returns', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId: deviceId, reason: reason, note: note, source: source || 'factory_ble',
          bleName: F.info.bleName || '', imei: F.info.imei || '', iccid: F.info.iccid || '', fwVersion: F.info.fwVersion || ''
        })
      });
      closeDhm();
      log('退货机处理成功：' + res.message, 'ok');
      if (res.test && (!F.test || F.test.deviceId === deviceId)) {
        applyTestToState(res.test);
        if (!F.steps.deviceInfo && F.pendingDeviceInfoStep) {
          F.steps.deviceInfo = F.pendingDeviceInfoStep;
          renderSteps();
          await persistTest({});
        }
      }
      if (F.deviceCheck && F.deviceCheck.deviceId === deviceId) {
        F.deviceCheck.exists = true;
        F.deviceCheck.warehouseStatus = 'in_progress';
        F.deviceCheck.shipment = null;
        F.deviceCheck.testCount = (F.deviceCheck.testCount || 0) + 1;
        F.deviceCheck.returnCount = (F.deviceCheck.returnCount || 0) + 1;
        F.deviceCheck.latestTest = res.test;
        renderHistoryBanner();
      }
      await refreshOverview();
      showToast('✅ 已按退货机处理：\n\n' + res.message + '\n\n该梯控已重新作为待测机，可在当前页面继续工厂检测。\n\n请提醒管理员在总后台确认相关项目状态（换机中 / 撤销 / 线束完成）。', 'ok');
    } catch (e) {
      if (btn) { btn.disabled = false; btn.textContent = '确认退货并解绑'; }
      $('dhmBody').insertAdjacentHTML('beforeend', '<div class="dhm-alert" style="margin-top:10px">处理失败：' + esc(e.message) + '</div>');
      log('退货处理失败: ' + e.message, 'err');
      if (e.status === 401) showGate('登录已过期，请重新登录。');
    }
  }

  async function showDeviceHistoryDetail(deviceId) {
    openDhm('📜 设备完整历史 · ' + deviceId, '<div class="dhm-tip">加载中…</div>', [
      { label: '关闭', cls: 'btn-ghost' }
    ]);
    try {
      var d = await api('/api/factory/devices/' + encodeURIComponent(deviceId));
      var dev = d.device || {};
      var returns = d.returns || [];
      var shipments = d.shipments || [];
      var timeline = d.timeline || [];
      var projects = d.projects || [];
      var html = checkKvHtml([
        ['当前状态', (STATUS_LABELS[dev.warehouseStatus] || dev.warehouseStatus) + (dev.isReturned ? '（返厂 ' + dev.returnCount + ' 次）' : '')],
        ['工厂检测', (dev.testCount || 0) + ' 次'],
        ['发货记录', shipments.length + ' 次（有效 ' + (d.shipment ? 1 : 0) + ' / 历史 ' + returns.length + '）'],
        ['关联项目', projects.length + ' 个（含历史解绑）']
      ]);
      html += '<div class="dhm-tip"><strong>全生命周期时间线（共 ' + timeline.length + ' 条，按时间倒序）：</strong></div>' +
        '<div class="dhm-tip" style="max-height:220px;overflow:auto">' + (timeline.length ? timeline.map(function (ev) {
          var cls = ev.type === 'return' ? 'lib-status returned' : (ev.type === 'shipment' ? 'lib-status shipped' : (ev.type === 'unbind' ? 'lib-status failed' : 'lib-status in_progress'));
          return '<div style="margin-bottom:8px;padding-bottom:6px;border-bottom:1px dashed var(--ev-line, #cbd5e1)">' +
            '<span class="' + cls + '">' + esc(ev.type === 'test' ? '测试' : ev.type === 'shipment' ? '发货' : ev.type === 'return' ? '退货' : '解绑') + '</span> ' +
            '<strong>' + esc(ev.title) + '</strong><br><small>' + fmt(ev.at) + ' · ' + esc(ev.detail) + '</small></div>';
        }).join('') : '<div>暂无记录</div>') + '</div>';
      if (returns.length) {
        html += '<div class="dhm-tip"><strong>返厂 / 退货记录：</strong>' + returns.map(function (r) {
          return '<div style="margin-bottom:6px">' + fmt(r.returnedAt) + ' · ' + esc(r.reason || '退货') + ' · 原项目「' + esc(r.projectName || '—') +
            '」· 机器人SN ' + esc(r.robotSn || '未填') + ' · 处理人 ' + esc(r.returnedByName || '—') +
            ' · 解绑 ' + ((r.unboundProjects || []).length) + ' 个项目' + (r.note ? ' · 备注：' + esc(r.note) : '') + '</div>';
        }).join('') + '</div>';
      }
      html += '<div class="dhm-tip">完整测试数据、部署日志与项目快照可在 <a href="/admin">管理总后台 → 梯控库 · 工厂测试</a> 中查看。</div>';
      $('dhmBody').innerHTML = html;
    } catch (e) {
      $('dhmBody').innerHTML = '<div class="dhm-alert">加载设备历史失败：' + esc(e.message) + '</div>';
    }
  }

  function applyTestToState(test) {
    F.test = test;
    F.isHistory = test.status !== 'in_progress';
    F.steps = test.steps || {};
    F.pressure = test.pressure || {};
    F.network = test.network || {};
    F.provision = test.provision || {};
    F.notes = test.notes || '';
    F.savedAt = test.updatedAt || null;
    if (test.deviceId && !F.info.deviceId) F.info.deviceId = test.deviceId;
    F.wizardStep = 0;
    if (F.test && F.test.status === 'in_progress' && !F.isHistory) {
      var nextIdx = REQUIRED_STEPS.findIndex(function (k) { return stepStatus(k) !== 'passed'; });
      if (nextIdx > 0) F.wizardStep = nextIdx;
    }
    restoreInputsFromTest();
    renderAll();
  }

  /* ================= 检测记录同步 ================= */
  async function syncTestOnConnect() {
    if (!F.info.deviceId) return;
    if (F.test && F.test.deviceId === F.info.deviceId) {
      // 重连/重启后的同一设备：保留当前检测记录
      return;
    }
    try {
      await requestStartTest(false);
    } catch (e) {
      log('创建/读取检测记录失败: ' + e.message, 'err');
      if (e.status === 401) showGate('登录已过期，请重新登录。');
    }
  }

  async function requestStartTest(forceNew) {
    var res = await api('/api/factory/tests/start', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: F.info.deviceId, bleName: F.info.bleName || '', imei: F.info.imei || '',
        iccid: F.info.iccid || '', fwVersion: F.info.fwVersion || '', forceNew: !!forceNew
      })
    });
    applyTestToState(res.test);
    if (res.isNew && F.test.status === 'in_progress') {
      log('已创建新检测记录 ' + F.test.id + '（状态：进行中）', 'ok');
      if (!F.steps.deviceInfo && F.pendingDeviceInfoStep) {
        F.steps.deviceInfo = F.pendingDeviceInfoStep;
        renderSteps();
        await persistTest({});
      }
    } else if (res.test.status === 'in_progress') {
      log('已恢复未完成的检测记录 ' + F.test.id + '，可继续检测', 'ok');
    } else {
      log('该梯控最近一次检测已完成（' + STATUS_LABELS[res.test.status] + '），如需重测请点击「重新测试」', 'info');
    }
    refreshOverview();
    updateButtons();
  }

  function restoreInputsFromTest() {
    if (F.pressure && F.pressure.minPa != null) $('pMin').value = F.pressure.minPa;
    if (F.pressure && F.pressure.maxPa != null) $('pMax').value = F.pressure.maxPa;
    if (F.pressure && F.pressure.maxFluctPa != null) $('pFluct').value = F.pressure.maxFluctPa;
    if (F.provision && F.provision.mode === 'RNDIS') {
      document.querySelectorAll('input[name="provMode"]').forEach(function (r) { r.checked = (r.value === 'RNDIS'); });
      if (F.provision.apn) $('provApn').value = F.provision.apn;
    } else if (F.provision && F.provision.mode === 'WIFI') {
      document.querySelectorAll('input[name="provMode"]').forEach(function (r) { r.checked = (r.value === 'WIFI'); });
      if (F.provision.ssid) $('provSsid').value = F.provision.ssid;
    }
    if (F.provision && F.provision.requireBoth != null && $('chkProvRequireBoth')) {
      $('chkProvRequireBoth').checked = !!F.provision.requireBoth;
    }
    if (F.provision && F.provision.minRssi != null && $('provMinRssi')) {
      $('provMinRssi').value = F.provision.minRssi;
    }
    toggleProvModeBlocks();
  }

  function isEditable() {
    return !!(F.test && F.test.status === 'in_progress' && !F.isHistory);
  }
  function canAct() {
    return !!(F.admin && F.connected && isEditable() && !F.busy);
  }
  function requireReady() {
    if (!F.admin) { showGate('请先登录管理员账号'); return false; }
    if (!F.connected) { showToast('请先连接梯控设备', 'warn'); return false; }
    if (!isEditable()) { showToast('当前检测记录已完成，请点击「重新测试」新建检测', 'warn'); return false; }
    if (F.busy) return false;
    return true;
  }

  function persistTest(extra) {
    if (!F.test || F.test.status !== 'in_progress') return Promise.resolve(null);
    F.saveChain = F.saveChain.then(function () { return doPersist(extra); }).catch(function (e) {
      log('保存检测进度异常: ' + ((e && e.message) || e), 'err');
      return null;
    });
    return F.saveChain;
  }
  async function doPersist(extra) {
    if (!F.test || F.test.status !== 'in_progress') return null;
    F.saving = true;
    $('operatorSavedHint').textContent = '正在保存检测进度…';
    var body = Object.assign({
      steps: F.steps || {}, pressure: F.pressure || {}, network: F.network || {}, provision: F.provision || {},
      notes: F.notes || '', bleName: F.info.bleName || '', imei: F.info.imei || '',
      iccid: F.info.iccid || '', fwVersion: F.info.fwVersion || ''
    }, extra || {});
    try {
      var res = await api('/api/factory/tests/' + encodeURIComponent(F.test.id), {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      });
      F.test = res.test;
      F.isHistory = res.test.status !== 'in_progress';
      F.steps = res.test.steps || F.steps;
      F.pressure = res.test.pressure || F.pressure;
      F.network = res.test.network || F.network;
      F.provision = res.test.provision || F.provision;
      F.savedAt = res.test.updatedAt;
      $('operatorSavedHint').textContent = '已保存 ' + fmt(res.test.updatedAt);
      refreshOverview();
      return res.test;
    } catch (e) {
      if (e.status === 401) showGate('登录已过期，请重新登录。');
      $('operatorSavedHint').textContent = '保存失败：' + e.message;
      log('保存检测记录失败: ' + e.message, 'err');
      throw e;
    } finally {
      F.saving = false;
    }
  }

  /* ================= 渲染 ================= */
  function stepStatus(k) { return (F.steps && F.steps[k] && F.steps[k].status) || 'pending'; }
  function renderInfo() {
    $('infoDeviceId').textContent = F.info.deviceId || '—';
    $('infoBleName').textContent = F.info.bleName || '—';
    $('infoImei').textContent = F.info.imei || '—';
    $('infoIccid').textContent = F.info.iccid || '—';
    $('infoFw').textContent = F.info.fwVersion || '—';
    $('infoFloorTop').textContent = F.info.floorTop ? (F.info.floorTop + ' 层') : '—';
    $('floorTopLabel').textContent = F.info.floorTop || '—';
  }

  function renderAll() {
    renderInfo(); renderTestStatus(); renderSteps(); updateButtons();
  }

  function renderTestStatus() {
    var title = $('testStatusTitle'), sub = $('testStatusSub');
    if (!F.admin) return;
    if (!F.test) {
      title.textContent = '尚未开始检测';
      sub.textContent = F.connected ? '正在同步检测记录…' : '请先连接梯控设备';
      $('btnRetest').hidden = true; $('btnSubmitTest').hidden = true;
      return;
    }
    var status = F.test.status;
    var who = F.test.operatorName || (F.admin.displayName || F.admin.username);
    if (status === 'in_progress') {
      title.textContent = '🟡 检测进行中 · 记录 ' + F.test.id;
      sub.textContent = '操作员：' + who + ' · 开始于 ' + fmt(F.test.startedAt) + ' · 每步自动保存，断线可重连继续';
    } else if (status === 'passed') {
      title.textContent = '✅ 检测通过（合格待发）· 记录 ' + F.test.id;
      sub.textContent = '操作员：' + who + ' · 完成于 ' + fmt(F.test.finishedAt) + ' · 可在「发货管理」选择项目发货';
    } else {
      title.textContent = '❌ 测试失败 · 记录 ' + F.test.id;
      sub.textContent = '操作员：' + who + ' · 结束于 ' + fmt(F.test.finishedAt) + ' · 可点击「重新测试」重新检测';
    }
    $('btnRetest').hidden = (status === 'in_progress');
    $('btnRetest').disabled = !(F.connected && F.admin && !F.busy);
    $('btnSubmitTest').hidden = (status !== 'in_progress');
    $('btnSubmitTest').disabled = (status !== 'in_progress') || F.saving || F.busy;
  }

  function setPill(key, status) {
    var el = $('pill-' + key); if (!el) return;
    el.className = 'step-pill ' + (status === 'passed' ? 'passed' : status === 'failed' ? 'failed' : 'pending');
    el.textContent = status === 'passed' ? '已通过' : status === 'failed' ? '未通过' : '待检测';
  }
  function setCardState(key, status) {
    var card = $('step-' + key); if (!card) return;
    card.classList.toggle('is-passed', status === 'passed');
    card.classList.toggle('is-failed', status === 'failed');
    card.classList.toggle('is-locked', !!F.test && !isEditable());
  }

  function renderSteps() {
    var editable = isEditable();
    // 1 deviceInfo
    var di = F.steps.deviceInfo || {};
    setPill('deviceInfo', di.status || (F.pendingDeviceInfoStep && F.pendingDeviceInfoStep.status) || 'pending');
    setCardState('deviceInfo', di.status || 'pending');
    $('time-deviceInfo').textContent = fmtTime(di.at || (F.pendingDeviceInfoStep && F.pendingDeviceInfoStep.at));
    $('detail-deviceInfo').textContent = di.detail || (F.pendingDeviceInfoStep && F.pendingDeviceInfoStep.detail) || '连接后自动读取设备信息与固件版本…';

    // 2 floors
    var fl = F.steps.floors || {};
    setPill('floors', fl.status || 'pending');
    setCardState('floors', fl.status || 'pending');
    $('time-floors').textContent = fmtTime(fl.at);
    var floorBox = $('floorsConfirmBox');
    floorBox.hidden = !(editable && fl.awaitingConfirm);
    $('btnFloorsPass').disabled = !!(fl.failedCmds && fl.failedCmds.length);
    var fd = '';
    if (fl.floorTop) {
      fd = '楼层：1F → ' + fl.floorTop + 'F（共 ' + fl.floorTop + ' 层）\n已发送指令：' + ((fl.called && fl.called.length) || 0) + ' 层';
      if (fl.failedCmds && fl.failedCmds.length) {
        fd += '\n未受理：' + fl.failedCmds.map(function (x) { return x.floor + 'F(' + x.reason + ')'; }).join('、');
      }
      if (fl.awaitingConfirm) fd += '\n等待人工确认：所有楼层指示灯是否全部亮起…';
      if (fl.resultDetail) fd += '\n' + fl.resultDetail;
    } else { fd = '尚未执行；点击「一键触发所有楼层」后将自动依次触发 1F→顶层。'; }
    $('detail-floors').textContent = fd;

    // 3/4 doors
    ['doorOpen', 'doorClose'].forEach(function (key) {
      var st = F.steps[key] || {};
      var isOpen = key === 'doorOpen';
      setPill(key, st.status || 'pending');
      setCardState(key, st.status || 'pending');
      $('time-' + key).textContent = fmtTime(st.at);
      $(isOpen ? 'openConfirmBox' : 'closeConfirmBox').hidden = !(editable && st.awaitingConfirm);
      var txt = '';
      if (st.at) {
        txt = '指令发送：' + (st.sent ? '已发送' : '未发送') + ' · 设备受理：' + (st.ack ? '是' : '否');
        if (st.awaitingConfirm) txt += '\n等待人工确认' + (isOpen ? '开门' : '关门') + '动作结果…';
        if (st.confirmed === true) txt += '\n人工确认：' + (isOpen ? '开门' : '关门') + '成功';
        if (st.confirmed === false) txt += '\n人工确认：' + (isOpen ? '开门' : '关门') + '失败';
        if (st.detail) txt += '\n' + st.detail;
      } else { txt = '尚未执行。'; }
      $(isOpen ? 'detail-doorOpen' : 'detail-doorClose').textContent = txt;
    });

    // 5 pressure
    var pr = F.steps.pressure || {};
    setPill('pressure', pr.status || (F.pressure && F.pressure.status) || 'pending');
    setCardState('pressure', pr.status || (F.pressure && F.pressure.status) || 'pending');
    $('time-pressure').textContent = fmtTime(pr.at || F.pressure.at);
    renderPressureBox();

    // 6 provision
    var pv = F.steps.provision || {};
    setPill('provision', pv.status || (F.provision && F.provision.status) || 'pending');
    setCardState('provision', pv.status || (F.provision && F.provision.status) || 'pending');
    $('time-provision').textContent = fmtTime(pv.at || F.provision.at);
    renderProvisionDetail();

    // 7 network
    var nw = F.steps.network || {};
    setPill('network', nw.status || (F.network && F.network.status) || 'pending');
    setCardState('network', nw.status || (F.network && F.network.status) || 'pending');
    $('time-network').textContent = fmtTime(nw.at || F.network.at);
    renderNetResult();
    renderWizard();
  }

  /* ================= 向导式步骤导航 ================= */
  function stepEffectiveStatus(key) {
    var st = stepStatus(key);
    if (st !== 'pending') return st;
    if (key === 'deviceInfo' && F.pendingDeviceInfoStep && F.pendingDeviceInfoStep.status) return F.pendingDeviceInfoStep.status;
    if (key === 'pressure' && F.pressure && F.pressure.status) return F.pressure.status;
    if (key === 'provision' && F.provision && F.provision.status) return F.provision.status;
    if (key === 'network' && F.network && F.network.status) return F.network.status;
    return 'pending';
  }
  function renderWizard() {
    var idx = Math.max(0, Math.min(REQUIRED_STEPS.length - 1, F.wizardStep || 0));
    F.wizardStep = idx;
    var key = REQUIRED_STEPS[idx];
    var st = stepEffectiveStatus(key);
    REQUIRED_STEPS.forEach(function (k, i) {
      var card = $('step-' + k);
      if (card) card.hidden = (i !== idx);
    });
    $('wizStepIndex').textContent = '第 ' + (idx + 1) + ' / ' + REQUIRED_STEPS.length + ' 步';
    $('wizStepTitle').textContent = WIZARD_TITLES[key] || STEP_LABELS[key] || key;
    var pill = $('wizStepStatus');
    pill.className = 'step-pill ' + (st === 'passed' ? 'passed' : st === 'failed' ? 'failed' : 'pending');
    pill.textContent = st === 'passed' ? '已通过' : st === 'failed' ? '未通过' : '待检测';

    var passedCount = REQUIRED_STEPS.filter(function (k) { return stepEffectiveStatus(k) === 'passed'; }).length;
    $('wizProgressBar').style.width = Math.round(passedCount / REQUIRED_STEPS.length * 100) + '%';

    var dots = $('wizDots');
    dots.innerHTML = REQUIRED_STEPS.map(function (k, i) {
      var s = stepEffectiveStatus(k);
      var cls = i === idx ? 'active' : (s === 'passed' ? 'done' : (s === 'failed' ? 'failed' : ''));
      var prefix = s === 'passed' ? '✓ ' : (s === 'failed' ? '✗ ' : (i + 1) + '. ');
      return '<button type="button" class="wizard-dot ' + cls + '" data-wiz-step="' + i + '" data-step-num="' + (i + 1) + '" title="' + esc(STEP_LABELS[k]) + '">' +
        esc(prefix + STEP_LABELS[k]) + '</button>';
    }).join('');

    var prev = $('btnWizPrev');
    var next = $('btnWizNext');
    var hint = $('wizNavHint');
    prev.disabled = (idx === 0);
    var isLast = (idx === REQUIRED_STEPS.length - 1);
    next.disabled = (st !== 'passed') || !F.test;
    next.textContent = isLast ? '✅ 完成并进入提交' : '下一步 →';
    if (st === 'passed') hint.textContent = isLast ? '全部检测项已通过，可提交检测结果' : '本步已通过，点击「下一步」继续';
    else if (st === 'failed') hint.textContent = '本步未通过，可点击上方「重新测试」新建检测';
    else hint.textContent = '请先完成本步检测并确认通过';
  }
  function goWizardStep(idx) {
    if (idx < 0 || idx >= REQUIRED_STEPS.length) return;
    if (idx > F.wizardStep) {
      var cur = REQUIRED_STEPS[F.wizardStep];
      if (stepEffectiveStatus(cur) !== 'passed' && !F.isHistory) {
        showToast('请先完成并通过「' + (STEP_LABELS[cur] || cur) + '」再进入下一步。', 'warn');
        return;
      }
    }
    F.wizardStep = idx;
    renderWizard();
    updateButtons();
    var nav = $('wizardNav');
    if (nav && nav.scrollIntoView) {
      try { nav.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
    }
  }
  $('wizDots').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-wiz-step]'); if (!b) return;
    goWizardStep(Number(b.dataset.wizStep));
  });
  $('btnWizPrev').addEventListener('click', function () { goWizardStep(F.wizardStep - 1); });
  $('btnWizNext').addEventListener('click', function () {
    if (F.wizardStep >= REQUIRED_STEPS.length - 1) {
      var submitBtn = $('btnSubmitTest');
      if (submitBtn && !submitBtn.hidden && !submitBtn.disabled) submitBtn.click();
      else showToast('当前检测记录不可提交，请先连接并完成检测。', 'warn');
    } else {
      goWizardStep(F.wizardStep + 1);
    }
  });

  function renderPressureBox() {
    var box = $('pressureResult');
    var pr = F.pressure || {};
    if (!pr.at && !pr.samples) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    var passed = pr.status === 'passed';
    var samples = Array.isArray(pr.samples) ? pr.samples : [];
    var html = '<div><span class="' + (passed ? 'ok' : 'bad') + '">' + (passed ? '✅ 气压检测通过' : '❌ 气压检测未通过') + '</span></div>';
    html += '<div class="kv">' +
      '<span>采样：<strong>' + (pr.validCount || 0) + '/' + (pr.sampleCount || samples.length) + '</strong></span>' +
      '<span>最小值：<strong>' + (pr.min || 0) + ' Pa</strong></span>' +
      '<span>最大值：<strong>' + (pr.max || 0) + ' Pa</strong></span>' +
      '<span>平均值：<strong>' + (pr.avg || 0) + ' Pa</strong></span>' +
      '<span>波动：<strong>' + (pr.fluctuation || 0) + ' Pa</strong> (允许 ≤ ' + (pr.maxFluctPa || 0) + ')</span>' +
      '</div>' +
      '<div class="kv"><span>设定范围：<strong>' + (pr.minPa || 0) + ' ~ ' + (pr.maxPa || 0) + ' Pa</strong></span>' +
      '<span>范围判定：<strong class="' + (pr.rangeOk ? 'ok' : 'bad') + '">' + (pr.rangeOk ? '通过' : '不通过') + '</strong></span>' +
      '<span>波动判定：<strong class="' + (pr.fluctuationOk ? 'ok' : 'bad') + '">' + (pr.fluctuationOk ? '通过' : '不通过') + '</strong></span></div>';
    if (samples.length) {
      html += '<div><span>采样值 (Pa)：</span><span class="mono">' + esc(samples.slice(0, 40).join(', ') + (samples.length > 40 ? ' …' : '')) + '</span></div>';
    }
    if (pr.issues && pr.issues.length) html += '<div class="bad">问题：' + esc(pr.issues.join('；')) + '</div>';
    if (pr.errors && pr.errors.length) html += '<div class="bad">通信异常：' + esc(pr.errors.join('；')) + '</div>';
    box.innerHTML = html;
  }

  function renderProvisionDetail() {
    var el = $('detail-provision');
    var pr = ensureProvisionState();
    var step = F.steps.provision || {};
    var lines = [];
    if (pr.summary) lines.push(pr.summary);
    else if (step.detail) lines.push(step.detail);
    lines.push('判定模式：' + (pr.requireBoth ? '双通道必测（WiFi + 4G 均通过）' : '任一通道通过即可') + ' · RSSI 合格下限 ' + pr.minRssi + ' dBm');
    if (pr.mode) lines.push('最近操作通道：' + (PROV_MODE_LABELS[pr.mode] || pr.mode) + (pr.mode === 'WIFI' ? (' · SSID：' + (pr.ssid || '—')) : (' · APN：' + (pr.apn || '保持原值'))));
    if (pr.written != null) lines.push('最近写入：' + (pr.written ? '成功' : '失败') + ' · 重启：' + (pr.rebooted ? '已重启' : '未重启') + ' · 联网校验：' + (pr.verified ? '通过' : (pr.awaitingVerify ? '等待中' : '未通过')));
    if (pr.info) {
      var n = pr.info;
      lines.push('最近联网结果：' + (n.net_if || '—') + ' · ' + (n.connected ? '在线' : '离线') + ' · IP ' + (n.ip || '—') +
        ' · RSSI ' + (n.rssi != null ? n.rssi + ' dBm' : '—'));
    }
    if (pr.issues && pr.issues.length) lines.push('问题：' + pr.issues.join('；'));
    if (!pr.summary && !pr.mode) lines.push('尚未配网。可选择通道后「直接通过」（当前已在线），或「写入配置并重启验证」。');
    el.textContent = lines.join('\n');
    var box = $('provModesBox');
    if (box) {
      var hasAny = PROV_MODES.some(function (m) { return pr.modes[m]; });
      box.hidden = !hasAny;
      if (hasAny) {
        box.innerHTML = PROV_MODES.map(function (m) {
          var r = pr.modes[m] || {};
          var label = !r.status ? '未测' : (r.status === 'passed' ? ('通过' + (r.direct ? '（当前在线直通）' : '')) : '未通过');
          var cls = r.status === 'passed' ? 'ok' : (r.status === 'failed' ? 'bad' : '');
          var info = r.info || {};
          var detail = [r.at ? fmt(r.at) : '', info.net_if || '', (info.rssi != null ? ('RSSI ' + info.rssi + ' dBm') : ''), info.ip ? ('IP ' + info.ip) : ''].filter(Boolean).join(' · ');
          return '<div class="prov-mode-row"><span><strong>' + esc(PROV_MODE_LABELS[m]) + '</strong> · <span class="' + cls + '">' + esc(label) + '</span></span>' +
            '<small style="color:var(--ev-muted)">' + esc(detail || '尚未检测') + '</small></div>' +
            (r.issues && r.issues.length ? '<div class="bad" style="font-size:11.5px">' + esc(r.issues.join('；')) + '</div>' : '');
        }).join('');
      }
    }
  }

  function renderNetResult() {
    var box = $('netResult');
    var nw = F.network || {};
    if (!nw.at && !nw.info) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    var info = nw.info || {};
    var passed = nw.status === 'passed';
    var html = '<div><span class="' + (passed ? 'ok' : 'bad') + '">' + (passed ? '✅ 网络诊断正常' : '❌ 网络诊断异常') + '</span></div>';
    html += '<div class="kv">' +
      '<span>联网通道：<strong>' + esc(info.net_if || nw.netIf || '—') + '</strong></span>' +
      '<span>在线状态：<strong class="' + (info.connected ? 'ok' : 'bad') + '">' + (info.connected ? '在线' : '离线') + '</strong></span>' +
      '<span>IP：<strong class="mono">' + esc(info.ip || nw.ip || '—') + '</strong></span>' +
      '<span>RSSI：<strong>' + (info.rssi != null ? info.rssi + ' dBm' : (nw.rssi != null ? nw.rssi + ' dBm' : '—')) + '</strong></span>' +
      '</div>';
    if (/rndis/i.test(info.net_if || '')) {
      html += '<div class="kv"><span>RSRQ：<strong>' + esc(info.rsrq != null ? info.rsrq : '—') + '</strong></span>' +
        '<span>SNR：<strong>' + esc(info.snr != null ? info.snr : '—') + '</strong></span>' +
        '<span>IMEI：<strong class="mono">' + esc(info.imei || '—') + '</strong></span>' +
        '<span>ICCID：<strong class="mono">' + esc(info.iccid || '—') + '</strong></span></div>';
    }
    if (info.fw_version) html += '<div><span>固件版本：</span><strong>' + esc(info.fw_version) + '</strong></div>';
    if (nw.issues && nw.issues.length) html += '<div class="bad">问题：' + esc(nw.issues.join('；')) + '</div>';
    box.innerHTML = html;
  }

  function updateButtons() {
    var editable = isEditable();
    var conn = F.connected && !F.busy && F.admin;
    var enableAction = !!(editable && conn);
    var curStep = REQUIRED_STEPS[F.wizardStep || 0];
    var stepActions = {
      floors: ['btnFloorsTrigger'], doorOpen: ['btnDoorOpen'], doorClose: ['btnDoorClose'],
      pressure: ['btnPressureRun'], provision: ['btnProvision', 'btnProvDirect', 'btnScanWifi'], network: ['btnNetDiag']
    };
    Object.keys(stepActions).forEach(function (k) {
      stepActions[k].forEach(function (id) {
        var el = $(id); if (el) el.disabled = !(enableAction && curStep === k);
      });
    });
    $('btnConnect').disabled = !!F.connected || !F.admin || F.connecting;
    $('btnDisconnect').disabled = !F.connected;
    $('btnRetest').hidden = !(F.test && F.test.status !== 'in_progress');
    $('btnRetest').disabled = !(F.connected && F.admin && !F.busy);
    $('btnSubmitTest').hidden = !(F.test && F.test.status === 'in_progress');
    $('btnSubmitTest').disabled = !(F.test && F.test.status === 'in_progress' && !F.saving && !F.busy);
    var shipDev = $('shipDevice') && $('shipDevice').value;
    var shipProj = $('shipProject') && $('shipProject').value;
    $('btnShip').disabled = !(shipDev && shipProj) || F.shipping;
    if ($('wizardNav')) renderWizard();
  }

  /* ================= 步骤操作 ================= */
  // 2. 一键触发所有楼层
  async function triggerAllFloors() {
    if (!requireReady()) return;
    var top = F.info.floorTop || (F.cfg && F.cfg.floor_top) || 0;
    if (!(top >= 2 && top <= 93)) { showToast('未读取到有效的最高楼层（floor_top），请重新连接设备读取配置', 'warn'); return; }
    F.busy = true; updateButtons();
    $('floorsProgress').textContent = '开始触发 1F → ' + top + 'F…';
    log('一键触发所有楼层：1F → ' + top + 'F', 'info');
    var called = [], failed = [];
    for (var f = 1; f <= top; f++) {
      if (!F.connected) { failed.push({ floor: f, reason: '连接断开' }); break; }
      $('floorsProgress').textContent = '正在触发 ' + f + ' / ' + top + ' 层…';
      try {
        var rq = nextRqid();
        var r = await sendCmd(CMD.CALL, P.buildCall(rq, f), 3000);
        var ok = P.parseSimple(r.payload).status === 1;
        if (ok) called.push(f); else failed.push({ floor: f, reason: '设备拒绝 0x' + P.toHex(r.payload) });
      } catch (e) { failed.push({ floor: f, reason: e.message || '超时' }); }
      await sleep(50);
    }
    F.busy = false;
    var at = new Date().toISOString();
    F.steps.floors = {
      status: 'pending', awaitingConfirm: true, floorTop: top, called: called, failedCmds: failed, at: at,
      detail: '已发送 ' + called.length + '/' + top + ' 层' + (failed.length ? '，未受理 ' + failed.length + ' 层' : '')
    };
    $('floorsProgress').textContent = '已触发 ' + called.length + '/' + top + ' 层' + (failed.length ? '，失败 ' + failed.length + ' 层' : '');
    renderSteps(); await persistTest({}); updateButtons();
  }
  async function confirmFloors(pass) {
    if (!isEditable()) return;
    var st = F.steps.floors || {};
    if (pass && st.failedCmds && st.failedCmds.length) {
      showToast('有 ' + st.failedCmds.length + ' 层指令未被设备受理，不能直接判定全部亮起，请先重新触发。', 'warn');
      return;
    }
    var at = new Date().toISOString();
    F.steps.floors = Object.assign({}, st, {
      status: pass ? 'passed' : 'failed', awaitingConfirm: false, confirmedAt: at,
      resultDetail: pass ? '人工确认：所有楼层指示灯均已亮起' : '人工确认：存在指示灯未亮/异常'
    });
    renderSteps(); await persistTest({}); updateButtons();
  }
  $('btnFloorsTrigger').addEventListener('click', triggerAllFloors);
  $('btnFloorsPass').addEventListener('click', function () { confirmFloors(true); });
  $('btnFloorsFail').addEventListener('click', function () { confirmFloors(false); });

  // 3/4 开门 / 关门
  async function triggerDoor(open) {
    if (!requireReady()) return;
    var key = open ? 'doorOpen' : 'doorClose';
    var prog = $(open ? 'openProgress' : 'closeProgress');
    F.busy = true; updateButtons();
    prog.textContent = '正在发送' + (open ? '开门' : '关门') + '指令…';
    try {
      var rq = nextRqid();
      var r = await sendCmd(CMD.DOOR, P.buildDoor(rq, open ? 1 : 0), 4000);
      var ok = P.parseSimple(r.payload).status === 1;
      prog.textContent = ok ? '指令已受理，请人工确认动作' : '设备拒绝指令 0x' + P.toHex(r.payload);
      F.steps[key] = {
        status: ok ? 'pending' : 'failed', awaitingConfirm: ok, sent: true, ack: ok, rqid: rq,
        at: new Date().toISOString(), detail: ok ? '指令已受理，等待人工确认' : ('设备拒绝指令 0x' + P.toHex(r.payload))
      };
    } catch (e) {
      prog.textContent = '发送失败：' + e.message;
      F.steps[key] = {
        status: 'failed', awaitingConfirm: false, sent: false, ack: false,
        at: new Date().toISOString(), detail: '发送失败：' + e.message
      };
    }
    F.busy = false;
    renderSteps(); await persistTest({}); updateButtons();
  }
  async function confirmDoor(open, pass) {
    if (!isEditable()) return;
    var key = open ? 'doorOpen' : 'doorClose';
    var st = F.steps[key] || {};
    if (pass && !st.ack) { showToast('设备未受理该指令，不能判定为成功，请重新触发', 'warn'); return; }
    F.steps[key] = Object.assign({}, st, {
      status: pass ? 'passed' : 'failed', awaitingConfirm: false, confirmed: pass, confirmedAt: new Date().toISOString()
    });
    renderSteps(); await persistTest({}); updateButtons();
  }
  $('btnDoorOpen').addEventListener('click', function () { triggerDoor(true); });
  $('btnDoorClose').addEventListener('click', function () { triggerDoor(false); });
  $('btnOpenPass').addEventListener('click', function () { confirmDoor(true, true); });
  $('btnOpenFail').addEventListener('click', function () { confirmDoor(true, false); });
  $('btnClosePass').addEventListener('click', function () { confirmDoor(false, true); });
  $('btnCloseFail').addEventListener('click', function () { confirmDoor(false, false); });

  // 5. 气压检测
  async function runPressureTest() {
    if (!requireReady()) return;
    var minPa = Math.max(0, parseInt($('pMin').value, 10) || 80000);
    var maxPa = Math.max(minPa, parseInt($('pMax').value, 10) || 110000);
    var maxFluct = Math.max(0, parseInt($('pFluct').value, 10) || 2000);
    var count = Math.max(3, Math.min(30, parseInt($('pCount').value, 10) || 12));
    F.busy = true; updateButtons();
    $('pressureProgress').textContent = '采集中… 0/' + count;
    var samples = [], temps = [], errors = [];
    for (var i = 0; i < count; i++) {
      if (!F.connected) { errors.push('连接断开'); break; }
      try {
        var r = await sendCmd(CMD.GET_STATUS, new Uint8Array(0), 3000);
        var s = P.parseStatus(r.payload);
        samples.push(s.press); temps.push(s.temp);
      } catch (e) { errors.push('第' + (i + 1) + '次：' + (e.message || '超时')); }
      $('pressureProgress').textContent = '采集中… ' + (i + 1) + '/' + count + ' · 当前 ' + (samples.length ? samples[samples.length - 1] + ' Pa' : '—');
      await sleep(250);
    }
    F.busy = false;
    var valid = samples.filter(function (x) { return typeof x === 'number' && x > 0; });
    var min = valid.length ? Math.min.apply(null, valid) : 0;
    var max = valid.length ? Math.max.apply(null, valid) : 0;
    var avg = valid.length ? Math.round(valid.reduce(function (a, b) { return a + b; }, 0) / valid.length) : 0;
    var fluct = valid.length ? max - min : 0;
    var rangeOk = valid.length >= 3 && valid.length === samples.length && valid.every(function (x) { return x >= minPa && x <= maxPa; });
    var fluctOk = valid.length >= 3 && fluct <= maxFluct;
    var passed = rangeOk && fluctOk && errors.length === 0;
    var issues = [];
    if (valid.length < 3) issues.push('有效采样不足（' + valid.length + '/' + count + '）');
    else if (valid.length < samples.length) issues.push('存在无效采样（' + valid.length + '/' + samples.length + '）');
    if (valid.length && !rangeOk) issues.push('气压超出范围 [' + minPa + ', ' + maxPa + '] Pa');
    if (valid.length && !fluctOk) issues.push('波动 ' + fluct + ' Pa 超过允许值 ' + maxFluct + ' Pa');
    if (errors.length) issues.push('采样通信异常');
    var at = new Date().toISOString();
    F.pressure = {
      samples: samples, temps: temps, sampleCount: samples.length, validCount: valid.length,
      min: min, max: max, avg: avg, fluctuation: fluct, minPa: minPa, maxPa: maxPa, maxFluctPa: maxFluct,
      rangeOk: rangeOk, fluctuationOk: fluctOk, status: passed ? 'passed' : 'failed',
      issues: issues, errors: errors, at: at
    };
    F.steps.pressure = {
      status: passed ? 'passed' : 'failed', at: at,
      detail: passed ? ('气压合格：' + min + '–' + max + ' Pa，波动 ' + fluct + ' Pa') : ('气压不合格：' + issues.join('；'))
    };
    $('pressureProgress').textContent = passed ? '检测完成：通过' : '检测完成：未通过';
    renderPressureBox(); renderSteps(); await persistTest({}); updateButtons();
  }
  $('btnPressureRun').addEventListener('click', runPressureTest);

  // 6. 配网（智能直通 / 信号强度校验 / 单双通道可配）
  function getProvMinRssi() {
    var el = $('provMinRssi');
    var v = el ? Number(el.value) : NaN;
    return (isFinite(v) && v >= -120 && v <= -40) ? v : DEFAULT_MIN_RSSI;
  }
  function ensureProvisionState() {
    if (!F.provision || typeof F.provision !== 'object') F.provision = {};
    if (!F.provision.modes || typeof F.provision.modes !== 'object') F.provision.modes = {};
    if (F.provision.requireBoth == null) F.provision.requireBoth = false;
    if (F.provision.minRssi == null) F.provision.minRssi = DEFAULT_MIN_RSSI;
    return F.provision;
  }
  function checkProvSignal(n, minRssi) {
    var issues = [];
    if (!n || n.rssi == null) issues.push('未读取到信号强度 RSSI');
    else if (n.rssi > -20) issues.push('信号强度 ' + n.rssi + ' dBm 无效');
    else if (n.rssi < minRssi) issues.push('信号强度 ' + n.rssi + ' dBm 低于合格下限 ' + minRssi + ' dBm');
    return { ok: issues.length === 0, issues: issues };
  }
  function detectNetMode(n) {
    var iff = String((n && n.net_if) || '').toLowerCase();
    if (/rndis/.test(iff)) return 'RNDIS';
    if (/wifi|sta|wlan/.test(iff)) return 'WIFI';
    return '';
  }
  function computeProvisionOutcome() {
    var pv = ensureProvisionState();
    var passed = [], failed = [], pending = [];
    PROV_MODES.forEach(function (m) {
      var r = pv.modes[m];
      if (!r || !r.status || r.status === 'pending') pending.push(m);
      else if (r.status === 'passed') passed.push(m);
      else failed.push(m);
    });
    var ok = pv.requireBoth ? (passed.length === PROV_MODES.length) : (passed.length >= 1);
    var status = ok ? 'passed' : ((failed.length || pv.status === 'failed') ? 'failed' : 'pending');
    var issues = [];
    PROV_MODES.forEach(function (m) {
      var r = pv.modes[m];
      if (r && r.issues && r.issues.length) r.issues.forEach(function (x) { issues.push(PROV_MODE_LABELS[m] + '：' + x); });
    });
    var summary = '配网校验' + (pv.requireBoth ? '（双通道必测）' : '（任一通道通过即可）') + '：' +
      PROV_MODES.map(function (m) {
        var r = pv.modes[m];
        var mark = (!r || !r.status) ? '未测' : (r.status === 'passed' ? ('通过' + (r.direct ? '·在线直通' : '')) : '未通过');
        return PROV_MODE_LABELS[m] + ' ' + mark;
      }).join(' / ');
    pv.status = status;
    pv.verified = ok;
    pv.minRssi = getProvMinRssi();
    pv.passedModes = passed;
    pv.summary = summary;
    pv.issues = issues;
    if (!pv.awaitingVerify) {
      F.steps.provision = {
        status: status, at: pv.at || new Date().toISOString(),
        detail: ok ? summary : (summary + (issues.length ? '；问题：' + issues.join('；') : ''))
      };
    }
    return { status: status, ok: ok, passedModes: passed, failedModes: failed, pendingModes: pending, issues: issues, summary: summary };
  }
  function getProvMode() {
    var el = document.querySelector('input[name="provMode"]:checked');
    return el ? el.value : 'WIFI';
  }
  function toggleProvModeBlocks() {
    var mode = getProvMode();
    $('provWifiBlock').hidden = mode !== 'WIFI';
    $('provRndisBlock').hidden = mode !== 'RNDIS';
  }
  document.querySelectorAll('input[name="provMode"]').forEach(function (r) {
    r.addEventListener('change', toggleProvModeBlocks);
  });
  $('apnPresets').addEventListener('click', function (e) {
    var p = e.target.closest('.pill'); if (!p) return;
    $('provApn').value = p.dataset.apn || '';
  });
  function renderWifiList(aps) {
    var ul = $('wifiList'); ul.innerHTML = '';
    if (!aps || !aps.length) {
      ul.innerHTML = '<li class="muted">未发现可用 WiFi 热点</li>';
      $('wifiScanStatus').textContent = '扫描完成：未发现热点';
      return;
    }
    $('wifiScanStatus').textContent = '发现 ' + aps.length + ' 个热点，点击即可填入 SSID';
    aps.forEach(function (ssid, i) {
      var li = document.createElement('li');
      li.className = 'wifi-item';
      li.textContent = (i + 1) + '. 📶 ' + ssid;
      li.addEventListener('click', function () {
        ul.querySelectorAll('.wifi-item').forEach(function (x) { x.classList.remove('selected'); });
        li.classList.add('selected');
        $('provSsid').value = ssid;
        $('provPass').focus();
      });
      ul.appendChild(li);
    });
  }
  async function scanWifi() {
    if (!requireReady()) return;
    F.busy = true; updateButtons();
    $('wifiScanStatus').textContent = '📡 正在扫描周边热点，请稍候 1–8 秒…';
    try {
      var r = await sendCmd(CMD.SCAN_WIFI, new Uint8Array(0), 9000);
      var w = P.parseScanWifi(r.payload);
      if (w.status && w.aps && w.aps.length) renderWifiList(w.aps);
      else { renderWifiList([]); log('WiFi 扫描完成：无热点或启动失败', 'info'); }
    } catch (e) {
      $('wifiScanStatus').textContent = '扫描失败：' + e.message;
      log('WiFi 扫描失败: ' + e.message, 'err');
    }
    F.busy = false; updateButtons();
  }
  $('btnScanWifi').addEventListener('click', scanWifi);

  // 智能直通：若所选通道当前在线且信号达标，直接记该通道通过，无需写配置重启
  async function directPassProvision() {
    if (!requireReady()) return;
    var pv = ensureProvisionState();
    var mode = getProvMode();
    F.busy = true; updateButtons();
    $('provMsg').textContent = '正在读取当前联网状态…';
    var n = null;
    try {
      var nr = await sendCmd(CMD.NET_INFO, new Uint8Array(0), 5000);
      n = P.parseNetwork(nr.payload);
      F.netInfo = n; renderRunningNet(n);
      if (n.imei) F.info.imei = n.imei;
      if (n.iccid && !F.info.iccid) F.info.iccid = n.iccid;
      if (n.fw_version && !F.info.fwVersion) F.info.fwVersion = n.fw_version;
      renderInfo();
    } catch (e) {
      F.busy = false; updateButtons();
      $('provMsg').textContent = '读取网络状态失败：' + e.message;
      log('配网直通读取 NET_INFO 失败: ' + e.message, 'err');
      return;
    }
    pv.minRssi = getProvMinRssi();
    pv.requireBoth = !!($('chkProvRequireBoth') && $('chkProvRequireBoth').checked);
    pv.mode = mode;
    var detected = detectNetMode(n);
    var issues = [];
    var ipOk = !!(n && n.connected && n.ip && n.ip !== '0.0.0.0');
    var sig = checkProvSignal(n, pv.minRssi);
    if (!n) issues.push('读取网络状态失败');
    else {
      if (detected !== mode) issues.push('当前在线通道为 ' + (PROV_MODE_LABELS[detected] || (n.net_if || '未知')) + '，与目标 ' + PROV_MODE_LABELS[mode] + ' 不一致（可切换目标或写入配置重启）');
      if (!n.connected) issues.push('设备网络未连接');
      if (!ipOk) issues.push('未分配到有效 IP');
      issues = issues.concat(sig.issues);
    }
    var ok = !issues.length;
    var at = new Date().toISOString();
    pv.modes[mode] = {
      status: ok ? 'passed' : 'failed', at: at, direct: true, written: false, rebooted: false,
      info: n || null, rssi: n ? n.rssi : null, signalOk: sig.ok,
      issues: issues, detail: ok ? ('当前在线直通：' + (n.net_if || mode) + ' · IP ' + (n.ip || '—') + ' · RSSI ' + (n.rssi != null ? n.rssi + ' dBm' : '—'))
        : ('在线直通未通过：' + issues.join('；'))
    };
    pv.awaitingVerify = false;
    pv.at = at;
    pv.info = n || null;
    var outcome = computeProvisionOutcome();
    F.busy = false;
    $('provMsg').textContent = ok
      ? (outcome.ok ? '✅ ' + PROV_MODE_LABELS[mode] + ' 已在线直通通过' : '✅ ' + PROV_MODE_LABELS[mode] + ' 已通过，还需完成另一通道（双通道必测）')
      : '❌ ' + PROV_MODE_LABELS[mode] + ' 直通未通过：' + issues.join('；');
    log(ok ? ('配网直通通过：' + PROV_MODE_LABELS[mode] + ' · RSSI ' + (n.rssi != null ? n.rssi + ' dBm' : '—')) : ('配网直通未通过：' + issues.join('；')), ok ? 'ok' : 'err');
    renderInfo(); renderSteps(); await persistTest({}); updateButtons();
    if (outcome.ok) await runNetworkDiagnostic(true);
    refreshOverview();
  }
  $('btnProvDirect').addEventListener('click', directPassProvision);
  ['chkProvRequireBoth', 'provMinRssi'].forEach(function (id) {
    var el = $(id); if (!el) return;
    el.addEventListener('change', function () {
      var pv = ensureProvisionState();
      pv.requireBoth = !!($('chkProvRequireBoth') && $('chkProvRequireBoth').checked);
      pv.minRssi = getProvMinRssi();
      // 信号阈值变化时重新校验已有通道结果中的信号判定
      PROV_MODES.forEach(function (m) {
        var r = pv.modes[m];
        if (r && r.info && r.status === 'passed') {
          var sig = checkProvSignal(r.info, pv.minRssi);
          if (!sig.ok) {
            r.status = 'failed';
            r.issues = (r.issues || []).concat(sig.issues);
            r.detail = '信号强度不达标：' + sig.issues.join('；');
          }
        }
      });
      computeProvisionOutcome();
      renderSteps();
      if (isEditable()) persistTest({});
    });
  });

  function buildApnPayload(str) {
    var a = new TextEncoder().encode(str || '');
    var w = new P.Writer(); w.u8(a.length); w.bytes(a); return w.result();
  }

  async function provisionDevice() {
    if (!requireReady()) return;
    var mode = getProvMode();
    var ssid = $('provSsid').value.trim();
    var pass = $('provPass').value;
    var apn = $('provApn').value.trim();
    if (mode === 'WIFI' && !ssid) { showToast('请输入或选择目标 WiFi SSID', 'warn'); return; }
    if (!confirm('将写入 ' + (mode === 'WIFI' ? ('WiFi「' + ssid + '」') : '4G (RNDIS) 联网模式' + (apn ? ' + APN「' + apn + '」' : '')) +
      ' 配置并重启设备。\n\n重启期间蓝牙会断开并自动重连，等待联网校验完成，是否继续？')) return;
    F.busy = true; F.rebooting = true; updateButtons();
    $('provMsg').textContent = '正在读取设备配置…';
    var cfg;
    try {
      var cr = await sendCmd(CMD.GET_CONFIG, new Uint8Array(0), 8000);
      cfg = P.parseConfig(cr.payload); F.cfg = cfg;
    } catch (e) {
      showToast('读取设备配置失败：' + e.message, 'err');
      F.busy = false; F.rebooting = false; updateButtons(); return;
    }
    try {
      if (mode === 'WIFI') {
        $('provMsg').textContent = '正在写入 WiFi 配置…';
        await sendCmd(CMD.SET_CONFIG, P.buildConfigWifi({ debug_en: cfg.debug_en, net_if: 'WIFI', wifi_ssid: ssid, wifi_pass: pass }), 8000);
      } else {
        $('provMsg').textContent = '正在写入 4G/RNDIS 联网模式…';
        await sendCmd(CMD.SET_CONFIG, P.buildConfigNetIf(cfg, 'RNDIS'), 8000);
        if (apn) {
          $('provMsg').textContent = '正在写入 APN…';
          await sendCmd(CMD.SET_APN, buildApnPayload(apn), 8000);
        }
      }
      var at = new Date().toISOString();
      var pv = ensureProvisionState();
      pv.status = 'pending'; pv.awaitingVerify = true; pv.mode = mode;
      pv.ssid = mode === 'WIFI' ? ssid : ''; pv.apn = mode === 'RNDIS' ? apn : '';
      pv.written = true; pv.rebooted = false; pv.verified = false; pv.at = at;
      pv.requireBoth = !!($('chkProvRequireBoth') && $('chkProvRequireBoth').checked);
      pv.minRssi = getProvMinRssi();
      F.steps.provision = { status: 'pending', at: at, detail: '配置已写入，正在重启设备并等待重连…（已通过的其他通道结果会保留）' };
      F.pendingVerify = { mode: mode, ssid: mode === 'WIFI' ? ssid : '', apn: mode === 'RNDIS' ? apn : '', testId: F.test ? F.test.id : '' };
      F.rebooting = true;
      renderSteps(); await persistTest({});
      $('provMsg').textContent = '配置已写入，正在发送重启指令…';
      try { await sendCmd(CMD.REBOOT, new Uint8Array(0), 3000); } catch (e) { log('重启指令响应：' + e.message, 'info'); }
      log('配网配置已写入，等待设备重启重连并校验联网…', 'info');
      // 若设备 1.5s 内未断开（或已断开触发重连），确保进入重连流程
      setTimeout(function () {
        if (F.pendingVerify && !F.connected) scheduleReconnect();
      }, 1500);
    } catch (e) {
      log('配网写入失败: ' + e.message, 'err');
      F.provision = Object.assign({}, F.provision || {}, { status: 'failed', written: false, verified: false, error: e.message, at: new Date().toISOString() });
      F.steps.provision = { status: 'failed', at: new Date().toISOString(), detail: '写入配置失败：' + e.message };
      F.pendingVerify = null; F.rebooting = false; F.busy = false;
      $('provMsg').textContent = '写入配置失败：' + e.message;
      renderSteps(); await persistTest({}); updateButtons();
    }
  }
  $('btnProvision').addEventListener('click', provisionDevice);

  async function verifyProvisioning() {
    if (!F.pendingVerify) return;
    var pv = F.pendingVerify;
    F.busy = true; updateButtons();
    $('provMsg').textContent = '设备已重连，正在校验联网状态…';
    F.provision = Object.assign({}, F.provision || {}, { rebooted: true, verifyStartedAt: new Date().toISOString() });
    var lastNet = null;
    for (var i = 0; i < 10; i++) {
      if (!F.connected) break;
      try {
        var nr = await sendCmd(CMD.NET_INFO, new Uint8Array(0), 5000);
        var n = P.parseNetwork(nr.payload);
        lastNet = n; F.netInfo = n; renderRunningNet(n);
        var isRndis = /rndis/i.test(n.net_if || '');
        var modeOk = pv.mode === 'WIFI' ? (!isRndis && /wifi|sta/i.test(n.net_if || '')) : isRndis;
        var ipOk = !!n.connected && !!n.ip && n.ip !== '0.0.0.0';
        if (modeOk && ipOk) break;
        $('provMsg').textContent = '校验联网中… (' + (i + 1) + '/10) 当前 ' + (n.net_if || '—') + (n.connected ? ' 在线' : ' 未联网');
      } catch (e) {
        log('校验联网状态重试: ' + e.message, 'info');
      }
      await sleep(2000);
    }
    var ok = false, issues = [];
    var nn = lastNet || {};
    var pvState = ensureProvisionState();
    var minRssi = pvState.minRssi;
    var sig = { ok: false, issues: [] };
    if (lastNet) {
      var isR = /rndis/i.test(nn.net_if || '');
      var mOk = pv.mode === 'WIFI' ? (!isR && /wifi|sta/i.test(nn.net_if || '')) : isR;
      var ipOk2 = !!nn.connected && !!nn.ip && nn.ip !== '0.0.0.0';
      sig = checkProvSignal(nn, minRssi);
      ok = mOk && ipOk2 && sig.ok;
      if (!mOk) issues.push('当前联网通道为 ' + (nn.net_if || '未知') + '，与目标 ' + pv.mode + ' 不一致');
      if (!nn.connected) issues.push('设备网络未连接');
      if (!ipOk2) issues.push('未分配到有效 IP');
      issues = issues.concat(sig.issues);
    } else {
      issues.push('读取网络状态失败');
    }
    if (F.info.imei === '' && nn.imei) F.info.imei = nn.imei;
    if (F.info.iccid === '' && nn.iccid) { F.info.iccid = nn.iccid; }
    if (F.info.fwVersion === '' && nn.fw_version) F.info.fwVersion = nn.fw_version;
    var at = new Date().toISOString();
    pvState.modes[pv.mode] = {
      status: ok ? 'passed' : 'failed', at: at, direct: false, written: true, rebooted: true,
      info: lastNet || null, rssi: nn.rssi != null ? nn.rssi : null, signalOk: sig.ok,
      issues: issues, detail: ok ? ('写入重启后联网通过：' + (nn.net_if || pv.mode) + ' · IP ' + (nn.ip || '—') + ' · RSSI ' + (nn.rssi != null ? nn.rssi + ' dBm' : '—'))
        : ('配网校验失败：' + issues.join('；'))
    };
    pvState.awaitingVerify = false; pvState.verifiedAt = at; pvState.rebooted = true;
    pvState.info = lastNet || null; pvState.mode = pv.mode;
    pvState.ssid = pv.mode === 'WIFI' ? pv.ssid : '';
    pvState.apn = pv.mode === 'RNDIS' ? pv.apn : '';
    pvState.at = at;
    var outcome = computeProvisionOutcome();
    F.pendingVerify = null; F.rebooting = false; F.busy = false;
    $('provMsg').textContent = outcome.ok
      ? ('✅ ' + PROV_MODE_LABELS[pv.mode] + ' 配网成功，设备已联网')
      : (PROV_MODE_LABELS[pv.mode] + ' 配网未通过：' + issues.join('；'));
    renderInfo(); renderSteps(); await persistTest({}); updateButtons();
    if (outcome.ok) await runNetworkDiagnostic(true);
    refreshOverview();
  }

  function failProvision(reason) {
    if (!F.pendingVerify) return;
    F.pendingVerify = null;
    var at = new Date().toISOString();
    F.provision = Object.assign({}, F.provision || {}, { status: 'failed', verified: false, rebooted: true, verifiedAt: at, error: reason, issues: [reason] });
    F.steps.provision = { status: 'failed', at: at, detail: '配网失败：' + reason };
    F.rebooting = false; F.busy = false;
    $('provMsg').textContent = '❌ 配网失败：' + reason;
    renderSteps(); persistTest({}); updateButtons();
  }

  // 7. 网络诊断
  async function runNetworkDiagnostic(silent) {
    if (!isEditable()) return;
    if (!F.connected) { if (!silent) showToast('请先连接梯控设备', 'warn'); return; }
    if (F.busy && !silent) return;
    if (!silent) {
      F.busy = true; updateButtons();
      $('netDiagProgress').textContent = '正在读取 NET_INFO…';
    }
    var n = null, issues = [], errors = [];
    try {
      var nr = await sendCmd(CMD.NET_INFO, new Uint8Array(0), 5000);
      n = P.parseNetwork(nr.payload); F.netInfo = n; renderRunningNet(n);
      if (n.imei) F.info.imei = n.imei;
      if (n.iccid) F.info.iccid = n.iccid;
      if (n.fw_version && !F.info.fwVersion) F.info.fwVersion = n.fw_version;
      renderInfo();
    } catch (e) { errors.push('读取网络信息失败：' + e.message); }
    var ok = false;
    if (n) {
      var isRndis = /rndis/i.test(n.net_if || '');
      var ipOk = !!n.ip && n.ip !== '0.0.0.0';
      var minRssi = ensureProvisionState().minRssi;
      var sigCheck = checkProvSignal(n, minRssi);
      var sigOk = sigCheck.ok;
      if (!n.connected) issues.push('设备网络未连接');
      if (!ipOk) issues.push('未分配有效 IP');
      if (!n.net_if) issues.push('未识别联网通道');
      if (!sigOk) issues.push(sigCheck.issues.join('；'));
      if (isRndis && n.rsrq != null && n.rsrq !== 255 && n.rsrq < -20) {
        // 仅记录提示，不直接判失败（RSRQ 解析存在指数/负值两种形态）
        log('提示：RSRQ=' + n.rsrq + '，请结合现场信号确认', 'info');
      }
      ok = !!n.connected && ipOk && !!n.net_if && sigOk;
    } else {
      issues.push('未获取到网络诊断数据');
    }
    if (errors.length) issues = issues.concat(errors);
    var at = new Date().toISOString();
    F.network = {
      status: ok ? 'passed' : 'failed', at: at, info: n || null, issues: issues,
      connected: !!(n && n.connected), ip: n ? n.ip : '', netIf: n ? n.net_if : '',
      rssi: n ? n.rssi : null, rsrq: n ? n.rsrq : null, snr: n ? n.snr : null
    };
    F.steps.network = {
      status: ok ? 'passed' : 'failed', at: at,
      detail: ok ? ('网络正常：' + (n.net_if || '') + ' · IP ' + n.ip + ' · RSSI ' + n.rssi + ' dBm')
        : ('网络诊断异常：' + issues.join('；'))
    };
    if (!silent) {
      F.busy = false;
      $('netDiagProgress').textContent = ok ? '诊断完成：正常' : '诊断完成：异常';
    }
    renderNetResult(); renderSteps(); await persistTest({}); updateButtons();
  }
  $('btnNetDiag').addEventListener('click', function () { runNetworkDiagnostic(false); });

  /* ================= 重新测试 / 提交结果 ================= */
  $('btnRetest').addEventListener('click', async function () {
    if (!F.connected) { showToast('请先连接梯控设备后再重新测试', 'warn'); return; }
    if (!F.admin) { showGate('请先登录管理员'); return; }
    if (!confirm('将新建一次工厂检测记录并重新测试该梯控（SN：' + F.info.deviceId + '），是否继续？')) return;
    try {
      F.busy = true; updateButtons();
      await requestStartTest(true);
      log('已开始重新测试：新检测记录 ' + F.test.id, 'ok');
      $('provMsg').textContent = '';
      $('pressureProgress').textContent = '';
      $('netDiagProgress').textContent = '';
      $('floorsProgress').textContent = '';
      $('openProgress').textContent = '';
      $('closeProgress').textContent = '';
      F.busy = false;
      renderAll();
    } catch (e) {
      F.busy = false; updateButtons();
      showToast('重新测试失败：' + e.message, 'err');
    }
  });

  $('btnSubmitTest').addEventListener('click', async function () {
    if (!F.test || F.test.status !== 'in_progress') return;
    var failed = [], missing = [];
    REQUIRED_STEPS.forEach(function (k) {
      var s = stepStatus(k);
      if (s === 'failed') failed.push(k);
      else if (s !== 'passed') missing.push(k);
    });
    if (!failed.length && missing.length) {
      showToast('还有检测项未完成：' + missing.map(function (k) { return STEP_LABELS[k]; }).join('、'), 'warn');
      return;
    }
    var passed = !failed.length && !missing.length;
    var msg = passed
      ? '全部检测项已通过，确认提交为「检测通过（合格待发）」？\n\n提交后可在「发货管理」中选择项目发货。'
      : '存在未通过/未完成项（' + failed.concat(missing).map(function (k) { return STEP_LABELS[k]; }).join('、') + '），确认提交为「测试失败」？\n\n失败后可重新连接并点击「重新测试」。';
    if (!confirm(msg)) return;
    F.busy = true; updateButtons();
    try {
      var res = await persistTest({ status: passed ? 'passed' : 'failed' });
      F.busy = false;
      if (res) {
        F.isHistory = true;
        await refreshOverview();
        renderAll();
        showToast(passed ? '✅ 检测通过，已保存。该梯控已进入「合格待发」，可前往发货管理。' : '❌ 已记录为测试失败，可重新连接后点击「重新测试」。', passed ? 'ok' : 'warn');
        if (passed && confirm('检测已通过，是否立即前往「发货管理」？')) switchFactoryTab('ship');
      }
    } catch (e) {
      F.busy = false; updateButtons();
      showToast('提交失败：' + e.message, 'err');
    }
  });

  /* ================= 初始化 ================= */
  function init() {
    // 置灰默认按钮
    updateButtons();
    // 自动检测本机登录态（同源 Cookie）；若已在管理总后台登录则直接进入
    checkAuth(true).then(function (ok) {
      if (!ok) showGate('');
    });
    setInterval(function () {
      if (!F.admin) return;
      // 定期轻量刷新统计（非保存/操作中）
      if (!F.busy && !F.saving && F.activeTab !== 'test') refreshOverview();
    }, 15000);
  }

  init();
})();
