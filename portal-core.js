/* 统一站点共享状态层：复用 qy_user_token Cookie 与 qy_last_account / qy_selected_project_id */
(function (global) {
  'use strict';

  var LS_ACCOUNT = 'qy_last_account';
  var LS_PROJECT = 'qy_selected_project_id';
  var LS_CACHE_PROJECTS = 'qy_cached_projects';

  function ti(key, fallback, vars) {
    var t = (global.ElevatorI18nPortal && global.ElevatorI18nPortal.t) ? global.ElevatorI18nPortal.t(key) : null;
    if (!t || t === key) t = fallback;
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        t = String(t).replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return t;
  }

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

  var STEP_ORDER = [
    { key: 'survey_done', label: '前置调研' },
    { key: 'harness_done', label: '线束选型' },
    { key: 'shipped', label: '工厂发货' },
    { key: 'ble_bound', label: '首连绑定' },
    { key: 'deploying', label: '部署测试' },
    { key: 'completed', label: '确认完成' }
  ];

  var POWER_LABEL = {
    yes: '可提供电源',
    no: '无电源',
    unknown: '待确认'
  };

  var state = {
    online: false,
    account: null,
    projects: [],
    reports: [],
    selectedProjectId: ''
  };

  function statusRank(s) {
    var arr = ['survey_pending', 'survey_done', 'harness_pending', 'harness_done', 'shipped', 'ble_bound', 'deploying', 'completed', 'swapping', 'cancelled'];
    var i = arr.indexOf(s);
    return i >= 0 ? i : 0;
  }

  function loadLocal() {
    try {
      state.account = localStorage.getItem(LS_ACCOUNT) || null;
      state.selectedProjectId = localStorage.getItem(LS_PROJECT) || '';
      var cached = JSON.parse(localStorage.getItem(LS_CACHE_PROJECTS) || '[]');
      if (Array.isArray(cached)) state.projects = cached;
    } catch (e) {}
    try {
      var qp = new URLSearchParams(location.search).get('project');
      if (qp) {
        state.selectedProjectId = qp;
        localStorage.setItem(LS_PROJECT, qp);
      }
    } catch (e) {}
  }

  function saveLocalProjects() {
    try { localStorage.setItem(LS_CACHE_PROJECTS, JSON.stringify(state.projects)); } catch (e) {}
  }

  function selectProject(id) {
    state.selectedProjectId = id || '';
    try {
      if (state.selectedProjectId) localStorage.setItem(LS_PROJECT, state.selectedProjectId);
      else localStorage.removeItem(LS_PROJECT);
    } catch (e) {}
  }

  function getSelectedProject() {
    if (state.selectedProjectId) {
      var found = state.projects.find(function (p) { return p.id === state.selectedProjectId; });
      if (found) return found;
    }
    if (state.projects.length > 0) {
      selectProject(state.projects[0].id);
      return state.projects[0];
    }
    return null;
  }

  async function api(path, opts) {
    opts = opts || {};
    var res = await fetch(path, Object.assign({ credentials: 'include' }, opts));
    var data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) throw new Error((data && data.error) ? data.error : ('HTTP ' + res.status));
    return data;
  }

  async function refresh() {
    try {
      var me = await api('/api/user/me');
      state.online = true;
      if (me && me.identified && me.account) {
        state.account = me.account.identifier;
        try { localStorage.setItem(LS_ACCOUNT, state.account); } catch (e) {}
        var pr = await api('/api/projects');
        state.projects = Array.isArray(pr.projects) ? pr.projects : [];
        state.reports = Array.isArray(pr.reports) ? pr.reports : [];
        saveLocalProjects();
      } else {
        state.projects = [];
        state.reports = [];
      }
    } catch (e) {
      state.online = false;
    }
    return state;
  }

  async function login(identifier) {
    var res = await api('/api/user/identify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: identifier })
    });
    state.online = true;
    state.account = res.account.identifier;
    try { localStorage.setItem(LS_ACCOUNT, state.account); } catch (e) {}
    await refresh();
    return res;
  }

  async function logout() {
    try { await api('/api/user/logout', { method: 'POST' }); } catch (e) {}
    state.account = null;
    state.projects = [];
    state.reports = [];
    state.selectedProjectId = '';
    try {
      localStorage.removeItem(LS_ACCOUNT);
      localStorage.removeItem(LS_PROJECT);
      localStorage.removeItem(LS_CACHE_PROJECTS);
    } catch (e) {}
  }

  function urlProjectId() {
    try { return new URLSearchParams(location.search).get('project') || ''; } catch (e) { return ''; }
  }

  function openLoginModal(opts) {
    opts = opts || {};
    var modal = document.getElementById('pLoginModal');
    if (!modal) return false;
    var input = document.getElementById('pLoginInput');
    var err = document.getElementById('pLoginErr');
    var cancel = document.getElementById('pLoginCancel');
    if (input) input.value = state.account || '';
    if (err) err.textContent = '';
    if (cancel) cancel.hidden = !!opts.required;
    modal.dataset.required = opts.required ? '1' : '0';
    modal.__opts = opts;
    modal.hidden = false;
    if (input) setTimeout(function () { input.focus(); }, 0);
    return true;
  }

  function openProjectPickModal(opts) {
    opts = opts || {};
    var list = Array.isArray(opts.projects) ? opts.projects : state.projects;
    var modal = document.getElementById('pProjectPickModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'pProjectPickModal';
      modal.className = 'pmodal';
      modal.hidden = true;
      modal.innerHTML =
        '<div class="pmodal-card" style="width:min(520px,100%)">' +
          '<h2 style="margin:0 0 6px" data-pi18n="pickTitle">选择要操作的项目</h2>' +
          '<p class="phint" id="pProjectPickHint" data-pi18n="pickHint">当前账号下有多个项目，请指定本次要使用的项目。</p>' +
          '<div id="pProjectPickList" style="max-height:46vh;overflow:auto;display:flex;flex-direction:column;gap:8px"></div>' +
          '<div class="prow" style="margin-top:14px">' +
            '<button class="pbtn primary" type="button" id="pProjectPickOk" data-pi18n="pickOk">确定使用该项目</button>' +
            '<a class="pbtn ghost" href="/create-project.html" data-pi18n="pickNewProj">+ 新建项目</a>' +
          '</div>' +
        '</div>';
      document.body.appendChild(modal);
      modal.addEventListener('click', function (e) {
        if (e.target === modal && modal.dataset.required !== '1') modal.hidden = true;
      });
      document.getElementById('pProjectPickOk').addEventListener('click', function () {
        var checked = modal.querySelector('input[name="pPickProj"]:checked');
        if (!checked) return;
        var id = checked.value;
        selectProject(id);
        modal.hidden = true;
        var cb = modal.__onPick;
        modal.__onPick = null;
        if (typeof cb === 'function') cb(id);
      });
    }
    var hint = document.getElementById('pProjectPickHint');
    if (hint) hint.textContent = opts.hint || ti('pickHint', '当前账号下有多个项目，请指定本次要使用的项目。');
    var box = document.getElementById('pProjectPickList');
    var ok = document.getElementById('pProjectPickOk');
    box.innerHTML = '';
    if (!list.length) {
      box.innerHTML = '<div class="pwarn-box" style="margin:0">' + esc(ti('pickNoProj', '你还没有任何项目。请先创建项目，再继续使用前置调研、线束选型与蓝牙部署。')) + '</div>';
      if (ok) ok.hidden = true;
      modal.dataset.required = '1';
      modal.hidden = false;
      return;
    }
    if (ok) ok.hidden = false;
    var cur = opts.currentId || state.selectedProjectId || (list.length === 1 ? list[0].id : '');
    list.forEach(function (p) {
      var lab = document.createElement('label');
      lab.style.cssText = 'display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border:1px solid var(--ev-line-strong);border-radius:8px;cursor:pointer';
      lab.innerHTML = '<input type="radio" name="pPickProj" value="' + esc(p.id) + '"' + (p.id === cur ? ' checked' : '') + ' style="margin-top:4px;accent-color:var(--ev-primary)">' +
        '<span><strong>' + esc(p.name) + '</strong> <span class="pstatus" data-st="' + esc(p.status) + '">' + esc(STATUS_LABEL[p.status] || p.status) + '</span>' +
        '<br><small style="color:var(--ev-muted)">' + esc(p.address || p.site || ti('pickAddrMissing', '未填写地址')) +
        (p.elevatorBrand ? (' · ' + esc(p.elevatorBrand)) : '') +
        (p.floorCount ? (' / ' + esc(p.floorCount) + ' ' + ti('unitFloor', '层')) : '') + '</small></span>';
      box.appendChild(lab);
    });
    modal.__onPick = opts.onPick || null;
    modal.dataset.required = opts.required === false ? '0' : '1';
    modal.hidden = false;
  }

  async function ensureLogin(opts) {
    opts = opts || {};
    await refresh();
    renderTopBar(opts);
    if (state.account) {
      if (typeof opts.onReady === 'function') opts.onReady();
      return true;
    }
    openLoginModal({
      required: opts.required !== false,
      onLogin: function () {
        if (typeof opts.onReady === 'function') opts.onReady();
      }
    });
    return false;
  }

  async function ensureProject(opts) {
    opts = opts || {};
    await refresh();
    var list = state.projects;
    var fromUrl = urlProjectId();
    if (!list.length) {
      if (typeof opts.onNoProject === 'function') opts.onNoProject();
      else openProjectPickModal({ projects: [], hint: '你还没有任何项目，请先创建项目。' });
      return null;
    }
    if (fromUrl) {
      var hit = list.find(function (p) { return p.id === fromUrl; });
      if (hit) {
        selectProject(hit.id);
        if (typeof opts.onPick === 'function') opts.onPick(hit.id);
        return hit;
      }
      openProjectPickModal({
        projects: list,
        currentId: '',
        hint: ti('pickInvalidHint', '链接中指定的项目不存在或不属于当前账号，请重新选择要使用的项目。'),
        onPick: opts.onPick
      });
      return null;
    }
    if (list.length === 1) {
      selectProject(list[0].id);
      if (typeof opts.onPick === 'function') opts.onPick(list[0].id);
      return list[0];
    }
    if (opts.promptWhenMultiple !== false) {
      openProjectPickModal({
        projects: list,
        currentId: state.selectedProjectId,
        hint: ti('pickMultiHint', '当前账号下有 {n} 个项目，请指定本次要使用的项目。', { n: list.length }),
        onPick: opts.onPick
      });
      return null;
    }
    var sel = getSelectedProject();
    if (typeof opts.onPick === 'function') opts.onPick(sel && sel.id);
    return sel;
  }

  function renderTopBar(opts) {
    opts = opts || {};
    var ti = function (k, fb) { return (global.ElevatorI18nPortal && global.ElevatorI18nPortal.t) ? global.ElevatorI18nPortal.t(k) : fb; };
    var acctEl = document.getElementById('pAcctLabel');
    var btnLogin = document.getElementById('pBtnLogin');
    var btnLogout = document.getElementById('pBtnLogout');
    if (acctEl) acctEl.textContent = state.account || ti('notLoggedIn', '未登录');
    if (btnLogin) btnLogin.textContent = state.account ? ti('btnSwitchAcct', '切换账号') : ti('btnLogin', '登录');
    if (btnLogout) btnLogout.textContent = ti('btnLogout', '退出');
    if (btnLogout) btnLogout.hidden = !state.account;

    var modal = document.getElementById('pLoginModal');
    if (btnLogin && !btnLogin.__bound) {
      btnLogin.__bound = true;
      btnLogin.addEventListener('click', function () { openLoginModal(); });
    }
    if (modal && !modal.__bound) {
      modal.__bound = true;
      modal.addEventListener('click', function (e) {
        if (e.target === modal && modal.dataset.required !== '1') {
          modal.hidden = true;
          modal.__opts = null;
        }
      });
    }
    if (btnLogout && !btnLogout.__bound) {
      btnLogout.__bound = true;
      btnLogout.addEventListener('click', async function () {
        await logout();
        renderTopBar(opts);
        if (typeof opts.onAuthChange === 'function') opts.onAuthChange();
      });
    }
    var form = document.getElementById('pLoginForm');
    if (form && !form.__bound) {
      form.__bound = true;
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        var err = document.getElementById('pLoginErr');
        err.textContent = '';
        var val = document.getElementById('pLoginInput').value.trim();
        try {
          await login(val);
          modal.hidden = true;
          modal.dataset.required = '0';
          var loginOpts = modal.__opts;
          modal.__opts = null;
          renderTopBar(opts);
          if (typeof opts.onAuthChange === 'function') opts.onAuthChange();
          if (loginOpts && typeof loginOpts.onLogin === 'function') loginOpts.onLogin(state.account);
        } catch (ex) {
          err.textContent = ex.message || '登录失败';
        }
      });
      var cancel = document.getElementById('pLoginCancel');
      if (cancel) cancel.addEventListener('click', function () { modal.hidden = true; modal.__opts = null; });
    }
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* 轻量全局 Toast：2.5s 自动消失（错误 4s），点击可提前关闭；移动端落在底部拇指区 */
  function showToast(msg, type) {
    var styles = document.getElementById('qyToastStyle');
    if (!styles) {
      styles = document.createElement('style');
      styles.id = 'qyToastStyle';
      styles.textContent =
        '.qy-toast-wrap{position:fixed;top:16px;right:16px;z-index:99999;display:flex;flex-direction:column;gap:8px;max-width:min(420px,calc(100vw - 32px));pointer-events:none}' +
        '.qy-toast{padding:10px 14px;border-radius:10px;border:1px solid var(--ev-line-strong,var(--line,#cbd5e1));background:var(--ev-surface,#fff);color:var(--ev-text,#0f172a);box-shadow:0 10px 30px rgba(0,0,0,.18);font:13px/1.5 inherit;white-space:pre-wrap;word-break:break-word;pointer-events:auto;cursor:pointer;animation:qyToastIn .18s ease}' +
        '.qy-toast.ok{border-color:var(--ev-ok,#16a34a);color:var(--ev-ok-text,#15803d)}' +
        '.qy-toast.err{border-color:var(--ev-danger,#dc2626);color:var(--ev-danger-text,#b91c1c)}' +
        '.qy-toast.warn{border-color:var(--ev-warn,#d97706);color:var(--ev-warn-text,#92400e)}' +
        '@keyframes qyToastIn{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}' +
        '@media(max-width:640px){.qy-toast-wrap{top:auto;bottom:calc(16px + env(safe-area-inset-bottom,0px));left:12px;right:12px;max-width:none}.qy-toast{font-size:13.5px}}';
      (document.head || document.documentElement).appendChild(styles);
    }
    var wrap = document.getElementById('qyToastWrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'qyToastWrap';
      wrap.className = 'qy-toast-wrap';
      (document.body || document.documentElement).appendChild(wrap);
    }
    var el = document.createElement('div');
    el.className = 'qy-toast ' + (type || 'info');
    el.setAttribute('role', type === 'err' ? 'alert' : 'status');
    el.textContent = String(msg || '');
    wrap.appendChild(el);
    var timer = setTimeout(remove, type === 'err' ? 4000 : 2500);
    el.addEventListener('click', remove);
    function remove() {
      clearTimeout(timer);
      if (el.parentNode) el.parentNode.removeChild(el);
    }
    return el;
  }

  global.showToast = showToast;

  loadLocal();

  global.ElevatorPortal = {
    state: state,
    STATUS_LABEL: STATUS_LABEL,
    POWER_LABEL: POWER_LABEL,
    STEP_ORDER: STEP_ORDER,
    statusRank: statusRank,
    api: api,
    refresh: refresh,
    login: login,
    logout: logout,
    selectProject: selectProject,
    getSelectedProject: getSelectedProject,
    urlProjectId: urlProjectId,
    openLoginModal: openLoginModal,
    openProjectPickModal: openProjectPickModal,
    ensureLogin: ensureLogin,
    ensureProject: ensureProject,
    renderTopBar: renderTopBar,
    showToast: showToast,
    esc: esc
  };
})(window);
