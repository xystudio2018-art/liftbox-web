/* 梯控模块 Web BLE — 账户与项目数据打通模块（复用 web-connector qy_user_token 会话与 JSON 数据库） */
(function (global) {
  'use strict';

  var LS_ACCOUNT = 'qy_last_account';
  var LS_PROJECT = 'qy_selected_project_id';
  var LS_API_BASE = 'qy_api_base';
  var LS_SURVEY_URL = 'qy_survey_url';

  var STATUS_LABEL = {
    survey_pending: '待调研',
    survey_done: '已调研',
    harness_pending: '待选型',
    harness_done: '线束完成',
    shipped: '已发货',
    ble_bound: '已绑设备',
    deploying: '部署中',
    completed: '已完成',
    swapping: '换机中',
    cancelled: '撤销'
  };

  var STATUS_ORDER = [
    'survey_pending', 'survey_done', 'harness_pending', 'harness_done',
    'shipped', 'ble_bound', 'deploying', 'completed', 'swapping', 'cancelled'
  ];
  function statusRank(s) {
    var i = STATUS_ORDER.indexOf(s);
    return i >= 0 ? i : -1;
  }

  var state = {
    online: false,
    apiBase: '',
    account: null,
    projects: [],
    reports: [],
    selectedProjectId: '',
    lastDeviceInfo: null,
    previewOnly: false,
    syncing: false
  };

  function $(id) { return document.getElementById(id); }

  function loadCfg() {
    try {
      state.apiBase = (localStorage.getItem(LS_API_BASE) || '').replace(/\/+$/, '');
      state.selectedProjectId = localStorage.getItem(LS_PROJECT) || '';
      var qp = new URLSearchParams(location.search).get('project');
      if (qp) {
        state.selectedProjectId = qp;
        localStorage.setItem(LS_PROJECT, qp);
      }
      var cachedAcc = localStorage.getItem(LS_ACCOUNT) || '';
      if (cachedAcc) state.account = cachedAcc;
    } catch (e) {}
  }

  function saveApiBase(base) {
    state.apiBase = String(base || '').trim().replace(/\/+$/, '');
    try {
      if (state.apiBase) localStorage.setItem(LS_API_BASE, state.apiBase);
      else localStorage.removeItem(LS_API_BASE);
    } catch (e) {}
  }

  function surveyUrl() {
    try {
      var u = localStorage.getItem(LS_SURVEY_URL);
      if (u) return u;
    } catch (e) {}
    return state.apiBase ? (state.apiBase + '/survey.html') : '/survey.html';
  }

  function api(path, opts) {
    opts = opts || {};
    var url = (state.apiBase || '') + path;
    var fetchOpts = Object.assign({ credentials: 'include' }, opts);
    return fetch(url, fetchOpts).then(async function (res) {
      var data = null;
      try { data = await res.json(); } catch (e) {}
      if (!res.ok) {
        var msg = (data && data.error) ? data.error : ('HTTP ' + res.status);
        throw new Error(msg);
      }
      return data;
    });
  }

  function currentProject() {
    if (!state.selectedProjectId) return null;
    return state.projects.find(function (p) { return p.id === state.selectedProjectId; }) || null;
  }

  function setStatusMsg(text, cls) {
    var el = $('syncMsg');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'sync-msg ' + (cls || '');
  }

  function render() {
    var bar = $('syncBar');
    if (!bar) return;

    var onlineEl = $('syncOnlineBadge');
    if (onlineEl) {
      onlineEl.textContent = state.online ? '数据已连线' : '离线模式';
      onlineEl.className = 'sync-pill ' + (state.online ? 'is-on' : 'is-off');
    }

    var acctEl = $('syncAcctLabel');
    var btnLogin = $('btnSyncLogin');
    var btnLogout = $('btnSyncLogout');
    if (acctEl) {
      if (state.account) {
        acctEl.textContent = state.account;
        if (btnLogin) btnLogin.textContent = '切换账号';
        if (btnLogout) btnLogout.hidden = false;
      } else {
        acctEl.textContent = '未登录';
        if (btnLogin) btnLogin.textContent = '登录账号';
        if (btnLogout) btnLogout.hidden = true;
      }
    }

    var sel = $('syncProjectSelect');
    if (sel) {
      var prev = state.selectedProjectId;
      sel.innerHTML = '';
      var ph = document.createElement('option');
      ph.value = '';
      ph.textContent = state.projects.length ? '— 请选择当前现场项目 —' : '— 暂无项目（请先调研/新建）—';
      sel.appendChild(ph);
      state.projects.forEach(function (p) {
        var opt = document.createElement('option');
        opt.value = p.id;
        var st = STATUS_LABEL[p.status] || p.status || '';
        opt.textContent = p.name + (p.site ? ' · ' + p.site : '') + (st ? ' [' + st + ']' : '');
        sel.appendChild(opt);
      });
      if (prev && state.projects.some(function (p) { return p.id === prev; })) {
        sel.value = prev;
      } else if (state.projects.length === 1) {
        state.selectedProjectId = state.projects[0].id;
        sel.value = state.selectedProjectId;
        try { localStorage.setItem(LS_PROJECT, state.selectedProjectId); } catch (e) {}
      } else {
        sel.value = '';
      }
      sel.disabled = !state.online || !state.account;
    }

    var proj = currentProject();
    if (proj && proj.floorCount >= 2 && proj.floorCount <= 93 && typeof global.__elevatorApplyProjectFloorTop === 'function') {
      global.__elevatorApplyProjectFloorTop(proj.floorCount);
    }
    var stChip = $('syncProjStatus');
    var devChip = $('syncProjDevice');
    if (stChip) {
      if (proj) {
        stChip.hidden = false;
        stChip.textContent = STATUS_LABEL[proj.status] || proj.status || '未知';
        stChip.dataset.status = proj.status || '';
      } else {
        stChip.hidden = true;
      }
    }
    if (devChip) {
      if (proj && proj.device && proj.device.deviceId) {
        devChip.hidden = false;
        devChip.textContent = '已绑: ' + (proj.device.bleName || proj.device.deviceId);
      } else {
        devChip.hidden = true;
      }
    }

    var btnBind = $('btnSyncBindNow');
    var btnPush = $('btnSyncPush');
    var btnDone = $('btnSyncComplete');
    var btnNewProj = $('btnSyncNewProj');
    if (btnNewProj) btnNewProj.disabled = !state.online || !state.account;
    if (btnBind) btnBind.disabled = !state.online || !proj || !state.lastDeviceInfo;
    if (btnPush) btnPush.disabled = !state.online || !proj;
    if (btnDone) btnDone.disabled = !state.online || !proj || proj.status === 'completed';

    var sum = $('syncSummaryText');
    if (sum) {
      var parts = [];
      parts.push(proj ? ('当前项目：' + proj.name + (stChip && stChip.textContent ? ' [' + stChip.textContent + ']' : '')) : '当前项目：未选择');
      if (devChip && devChip.textContent) {
        parts.push('已绑: ' + devChip.textContent.replace(/^已绑:\s*/, '').slice(-4));
      } else if (state.account) {
        parts.push('账号：' + state.account);
      } else {
        parts.push('未登录');
      }
      sum.textContent = parts.join(' · ');
    }

    var banner = $('syncNoProjectBanner');
    if (banner) {
      var showGuide = state.online && state.account && state.projects.length === 0;
      banner.hidden = !showGuide;
      var link = $('syncSurveyLink');
      if (link) link.href = surveyUrl();
    }
  }

  async function refreshProjects() {
    if (!state.online || !state.account) return;
    try {
      var res = await api('/api/projects');
      state.projects = Array.isArray(res.projects) ? res.projects : [];
      state.reports = Array.isArray(res.reports) ? res.reports : [];
      render();
    } catch (e) {
      setStatusMsg('加载项目失败: ' + e.message, 'err');
    }
  }

  async function checkSession() {
    try {
      var me = await api('/api/user/me');
      state.online = true;
      if (me && me.identified && me.account) {
        state.account = me.account.identifier;
        try { localStorage.setItem(LS_ACCOUNT, state.account); } catch (e) {}
        await refreshProjects();
        setStatusMsg('', '');
      } else {
        state.projects = [];
        state.reports = [];
        // 如果本地缓存了账号但服务端 cookie 失效（例如首次跨子域），提示用户一键确认
        if (state.account) {
          setStatusMsg('检测到上次账号 ' + state.account + '，点击「切换账号」重新同步登录态', 'warn');
        }
        render();
      }
    } catch (e) {
      state.online = false;
      render();
    }
  }

  async function login(identifier, apiBaseVal) {
    if (apiBaseVal !== undefined) saveApiBase(apiBaseVal);
    var res = await api('/api/user/identify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: identifier })
    });
    state.online = true;
    state.account = res.account.identifier;
    try { localStorage.setItem(LS_ACCOUNT, state.account); } catch (e) {}
    await refreshProjects();
    setStatusMsg('已登录并同步项目数据', 'ok');
    return res;
  }

  async function logout() {
    if (state.online) {
      try { await api('/api/user/logout', { method: 'POST' }); } catch (e) {}
    }
    try {
      localStorage.removeItem(LS_ACCOUNT);
      localStorage.removeItem(LS_PROJECT);
    } catch (e) {}
    state.account = null;
    state.selectedProjectId = '';
    state.projects = [];
    state.reports = [];
    setStatusMsg('已退出账号', '');
    render();
  }

  async function createProject(payload) {
    var res = await api('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (res && res.project) {
      state.projects.unshift(res.project);
      state.selectedProjectId = res.project.id;
      try { localStorage.setItem(LS_PROJECT, state.selectedProjectId); } catch (e) {}
      render();
      setStatusMsg('已创建并选中项目：' + res.project.name, 'ok');
    }
    return res;
  }

  async function verifyDeviceAccess(info) {
    if (!info) return { allowed: true };
    try {
      var res = await api('/api/devices/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId: info.deviceId || '',
          imei: info.imei || '',
          bleName: info.bleName || ''
        })
      });
      if (res && res.bound && !res.isMine) {
        var msg = '抱歉，此梯控已经与 ' + (res.maskedOwner || '***') + ' 绑定，你无法使用，请联系管理员';
        state.previewOnly = true;
        setStatusMsg('🔒 ' + msg, 'err');
        return { allowed: false, message: msg, maskedOwner: res.maskedOwner };
      }
      return { allowed: true, res: res };
    } catch (e) {
      // 离线/接口异常不误锁正常调试，但保持现有预览/绑定规则
      return { allowed: true };
    }
  }

  function confirmConnectAllowed() {
    state.previewOnly = false;
    if (state.online && !state.account) {
      setStatusMsg('请先登录账号后再连接梯控设备', 'warn');
      openAcctModal();
      return false;
    }
    var proj = currentProject();
    if (!state.online || !state.account || !proj) return true;
    if (statusRank(proj.status) < statusRank('shipped')) {
      var stLabel = STATUS_LABEL[proj.status] || proj.status;
      var ok = confirm('当前项目「' + proj.name + '」处于「' + stLabel + '」阶段（尚未发货），连接后不会绑定设备，仅作为预览使用。\n\n是否继续连接？');
      if (ok) state.previewOnly = true;
      return ok;
    }
    return true;
  }

  async function bindDevice(info, silent, onForceDisconnect) {
    if (!info) return null;
    state.lastDeviceInfo = Object.assign({}, state.lastDeviceInfo || {}, info);
    render();
    var proj = currentProject();
    if (!state.online || !state.account) {
      return null;
    }
    if (!proj) {
      if (!silent) setStatusMsg('已连接设备，请先在上方选择或新建项目（已发货状态可绑定）', 'warn');
      return null;
    }
    // 规则 1：未发货项目仅预览，不绑定
    if (statusRank(proj.status) < statusRank('shipped')) {
      state.previewOnly = true;
      if (!silent) setStatusMsg('预览模式：项目「' + proj.name + '」尚未发货，本次连接不会绑定设备', 'warn');
      return null;
    }
    // 规则 2：项目已绑定另一台梯控，禁止重绑，仅允许预览
    var inId = String(state.lastDeviceInfo.deviceId || state.lastDeviceInfo.imei || state.lastDeviceInfo.bleName || '').trim();
    if (proj.device && proj.device.deviceId && inId && proj.device.deviceId !== inId) {
      state.previewOnly = true;
      var boundLabel = proj.device.bleName || proj.device.deviceId;
      var inLabel = state.lastDeviceInfo.bleName || inId;
      setStatusMsg('⚠️ 预览模式：该项目已绑定「' + boundLabel + '」，当前连接的是「' + inLabel + '」，如需换绑请联系管理员', 'warn');
      if (!silent) {
        var keep = confirm('该项目已绑定梯控「' + boundLabel + '」，当前连接的是另一台梯控「' + inLabel + '」。\n\n无法重新绑定，只能作为预览使用（如需换绑请联系管理员解绑）。是否继续连接预览？');
        if (!keep && typeof onForceDisconnect === 'function') {
          onForceDisconnect();
        }
      }
      return null;
    }
    try {
      var res = await api('/api/projects/' + encodeURIComponent(proj.id) + '/bind-device', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state.lastDeviceInfo)
      });
      state.previewOnly = false;
      if (res && res.project) {
        var idx = state.projects.findIndex(function (p) { return p.id === res.project.id; });
        if (idx >= 0) state.projects[idx] = res.project;
        render();
        setStatusMsg('已绑定设备 ' + (res.project.device.bleName || res.project.device.deviceId) + ' → ' + res.project.name, 'ok');
      }
      return res;
    } catch (e) {
      state.previewOnly = true;
      if (!silent) setStatusMsg('⚠️ ' + e.message + '（当前仅预览模式）', 'warn');
      return null;
    }
  }

  async function syncDeployment(payload) {
    var proj = currentProject();
    if (!state.online || !state.account || !proj) return null;
    if (state.previewOnly) {
      setStatusMsg('当前为预览模式（未绑定或设备不匹配），不会写入项目部署进度', 'warn');
      return null;
    }
    try {
      var res = await api('/api/projects/' + encodeURIComponent(proj.id) + '/deploy-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload || {})
      });
      if (res && res.project) {
        var idx = state.projects.findIndex(function (p) { return p.id === res.project.id; });
        if (idx >= 0) state.projects[idx] = res.project;
        render();
        setStatusMsg(payload && payload.markCompleted ? '✅ 已确认完成部署并写入项目' : '✅ 部署进度已同步至项目', 'ok');
      }
      return res;
    } catch (e) {
      setStatusMsg('同步部署进度失败: ' + e.message, 'err');
      return null;
    }
  }

  function openAcctModal() {
    var modal = $('acctModal');
    if (!modal) return;
    $('acctInput').value = state.account || '';
    $('acctApiBase').value = state.apiBase || '';
    $('acctErr').textContent = '';
    modal.hidden = false;
    $('acctInput').focus();
  }

  function openProjModal() {
    var modal = $('projModal');
    if (!modal) return;
    $('projNameInput').value = '';
    $('projSiteInput').value = '';
    $('projAddrInput').value = '';
    $('projBrandInput').value = '';
    $('projFloorInput').value = '';
    $('projNoteInput').value = '';
    $('projErr').textContent = '';
    modal.hidden = false;
    $('projNameInput').focus();
  }

  function bindUi() {
    var btnSyncToggle = $('btnSyncToggle');
    if (btnSyncToggle) btnSyncToggle.addEventListener('click', function () {
      var bar = $('syncBar');
      if (!bar) return;
      var collapsed = bar.classList.toggle('collapsed');
      btnSyncToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      btnSyncToggle.textContent = collapsed ? '切换/同步 ▾' : '收起 ▴';
    });

    var btnLogin = $('btnSyncLogin');
    if (btnLogin) btnLogin.addEventListener('click', openAcctModal);

    var btnLogout = $('btnSyncLogout');
    if (btnLogout) btnLogout.addEventListener('click', logout);

    var btnNewProj = $('btnSyncNewProj');
    if (btnNewProj) btnNewProj.addEventListener('click', openProjModal);

    var btnBannerCreate = $('btnSyncBannerCreate');
    if (btnBannerCreate) btnBannerCreate.addEventListener('click', openProjModal);

    var sel = $('syncProjectSelect');
    if (sel) {
      sel.addEventListener('change', function () {
        state.selectedProjectId = sel.value || '';
        try {
          if (state.selectedProjectId) localStorage.setItem(LS_PROJECT, state.selectedProjectId);
          else localStorage.removeItem(LS_PROJECT);
        } catch (e) {}
        render();
        if (state.selectedProjectId && state.lastDeviceInfo) {
          bindDevice(state.lastDeviceInfo, true);
        }
      });
    }

    var btnBind = $('btnSyncBindNow');
    if (btnBind) btnBind.addEventListener('click', function () { bindDevice(state.lastDeviceInfo, false); });

    var btnPush = $('btnSyncPush');
    if (btnPush) {
      btnPush.addEventListener('click', function () {
        if (typeof global.__elevatorBuildDeploySnapshot === 'function') {
          syncDeployment(global.__elevatorBuildDeploySnapshot('manual_sync'));
        }
      });
    }

    var btnDone = $('btnSyncComplete');
    if (btnDone) {
      btnDone.addEventListener('click', function () {
        var proj = currentProject();
        if (!proj) return;
        if (!confirm('确认项目「' + proj.name + '」已完成现场部署与测试？')) return;
        var snap = typeof global.__elevatorBuildDeploySnapshot === 'function'
          ? global.__elevatorBuildDeploySnapshot('complete')
          : {};
        snap.markCompleted = true;
        syncDeployment(snap);
      });
    }

    var acctForm = $('acctForm');
    if (acctForm) {
      acctForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        $('acctErr').textContent = '';
        var idn = $('acctInput').value.trim();
        var base = $('acctApiBase').value.trim();
        if (!idn) { $('acctErr').textContent = '请输入邮箱或手机号'; return; }
        try {
          await login(idn, base);
          $('acctModal').hidden = true;
        } catch (err) {
          $('acctErr').textContent = err.message || '登录失败，请检查网络或 API 地址';
        }
      });
    }
    var btnAcctCancel = $('btnAcctCancel');
    if (btnAcctCancel) btnAcctCancel.addEventListener('click', function () { $('acctModal').hidden = true; });

    var projForm = $('projForm');
    if (projForm) {
      projForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        $('projErr').textContent = '';
        var name = $('projNameInput').value.trim();
        if (!name) { $('projErr').textContent = '请输入项目名称'; return; }
        try {
          await createProject({
            name: name,
            site: $('projSiteInput').value.trim(),
            address: $('projAddrInput').value.trim(),
            elevatorBrand: $('projBrandInput').value.trim(),
            floorCount: parseInt($('projFloorInput').value, 10) || 0,
            note: $('projNoteInput').value.trim()
          });
          $('projModal').hidden = true;
        } catch (err) {
          $('projErr').textContent = err.message || '创建项目失败';
        }
      });
    }
    var btnProjCancel = $('btnProjCancel');
    if (btnProjCancel) btnProjCancel.addEventListener('click', function () { $('projModal').hidden = true; });
  }

  function init() {
    loadCfg();
    bindUi();
    render();
    checkSession();
  }

  global.ElevatorSync = {
    init: init,
    refreshProjects: refreshProjects,
    getAccount: function () { return state.account; },
    getProject: currentProject,
    isOnline: function () { return state.online; },
    confirmConnectAllowed: confirmConnectAllowed,
    verifyDeviceAccess: verifyDeviceAccess,
    onDeviceConnected: function (info, onForceDisconnect) { return bindDevice(info, false, onForceDisconnect); },
    syncDeployment: syncDeployment
  };
})(window);
