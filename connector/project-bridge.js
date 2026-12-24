/* 统一站点桥接脚本：为线束选型页面提供导航、项目绑定、自动填充（联系人/电话/地址/品牌）与 projectId 提交关联 */
(function () {
  'use strict';

  var LS_PROJECT = 'qy_selected_project_id';
  var projects = [];
  var selectedId = '';
  var online = false;
  var identified = false;
  var urlProject = '';

  try {
    urlProject = new URLSearchParams(location.search).get('project') || '';
    selectedId = localStorage.getItem(LS_PROJECT) || '';
    if (urlProject) {
      selectedId = urlProject;
      localStorage.setItem(LS_PROJECT, urlProject);
    }
  } catch (e) {}

  window.__EV_PROJECT_READY__ = false;

  function selectedProject() {
    if (!selectedId) return null;
    return projects.find(function (p) { return p.id === selectedId; }) || null;
  }

  function setSelected(id) {
    selectedId = id || '';
    try {
      if (selectedId) localStorage.setItem(LS_PROJECT, selectedId);
      else localStorage.removeItem(LS_PROJECT);
    } catch (e) {}
    window.__EV_PROJECT_READY__ = !!selectedProject();
    userPickedBrand = false;
    renderBar();
    applyAutoFill(selectedProject());
    try {
      window.dispatchEvent(new CustomEvent('ev:project-selected', { detail: selectedProject() }));
    } catch (e) {}
  }

  var brandMatchTimer = null;
  var userPickedBrand = false;
  var ensureTimers = [];

  function clearEnsureTimers() {
    while (ensureTimers.length) clearTimeout(ensureTimers.pop());
  }

  function chipMatchesBrand(chip, brandName) {
    if (!chip || !brandName) return false;
    var t = String(brandName).trim().toLowerCase();
    var cands = [chip.dataset.rawName || '', chip.dataset.name || '', chip.textContent || '']
      .map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean);
    return cands.some(function (n) { return n === t || n.indexOf(t) >= 0 || t.indexOf(n) >= 0; });
  }

  function brandsMatch(a, b) {
    var x = String(a || '').trim().toLowerCase();
    var y = String(b || '').trim().toLowerCase();
    if (!x || !y) return true;
    return x === y || x.indexOf(y) >= 0 || y.indexOf(x) >= 0;
  }

  function showBrandConflict(proj, pickedBrand) {
    var el = document.getElementById('evBridgeConflictBanner');
    if (!proj || !pickedBrand || !proj.elevatorBrand || brandsMatch(proj.elevatorBrand, pickedBrand)) {
      if (el) el.style.display = 'none';
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.id = 'evBridgeConflictBanner';
      el.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;padding:9px 16px;background:var(--ev-warn-soft,#fffbeb);border-bottom:1px solid #fcd34d;color:var(--ev-warn-text,#92400e);font-size:12.5px;';
      var bar = document.getElementById('evPortalBridgeBar');
      if (bar && bar.parentNode) bar.parentNode.insertBefore(el, bar.nextSibling);
    }
    el.style.display = 'flex';
    el.innerHTML =
      '<span>⚠️ <strong>品牌冲突提示</strong>：当前项目「' + proj.name + '」记录的电梯品牌为「<strong>' + proj.elevatorBrand + '</strong>」，' +
      '但你当前选择了「<strong>' + pickedBrand + '</strong>」。请确认是否选错了项目！</span>' +
      '<span style="display:flex;flex-wrap:wrap;gap:8px">' +
        '<button type="button" id="evBtnRestoreBrand" style="padding:3px 9px;border-radius:6px;border:1px solid #d97706;background:#fff;color:#92400e;font-size:12px;cursor:pointer">切回项目品牌</button>' +
        '<a href="/create-project.html?project=' + encodeURIComponent(proj.id) + '" style="padding:3px 9px;border-radius:6px;border:1px solid #d97706;background:transparent;color:#92400e;font-size:12px;text-decoration:none">修改项目品牌</a>' +
      '</span>';
    var restore = document.getElementById('evBtnRestoreBrand');
    if (restore) {
      restore.addEventListener('click', function () {
        userPickedBrand = false;
        autoSelectBrand(proj.elevatorBrand, 0, true);
        showBrandConflict(null, null);
      });
    }
  }

  function autoSelectBrand(brandName, attempt, force) {
    if (!brandName) return;
    if (userPickedBrand && !force) return;
    attempt = attempt || 0;
    var chips = Array.prototype.slice.call(document.querySelectorAll('.brand-chip[data-name]')).filter(function (b) {
      return !!b.dataset.id; // 排除「全部」按钮
    });
    if (!chips.length) {
      if (attempt < 25) {
        clearTimeout(brandMatchTimer);
        brandMatchTimer = setTimeout(function () { autoSelectBrand(brandName, attempt + 1, force); }, 250);
      }
      return;
    }
    var target = String(brandName).trim().toLowerCase();
    var exact = chips.find(function (b) {
      var raw = (b.dataset.rawName || '').trim().toLowerCase();
      var nm = (b.dataset.name || '').trim().toLowerCase();
      return raw === target || nm === target;
    });
    var partial = !exact ? chips
      .filter(function (b) { return chipMatchesBrand(b, brandName); })
      .sort(function (a, b) {
        return (a.dataset.rawName || a.dataset.name || '').length - (b.dataset.rawName || b.dataset.name || '').length;
      })[0] : null;
    var hit = exact || partial;
    var badge = document.getElementById('evBridgeBrandHint');
    if (hit) {
      if (!hit.classList.contains('active')) {
        hit.click();
      }
      if (badge) {
        badge.textContent = '已自动匹配品牌：' + hit.dataset.name;
        badge.style.display = 'inline';
      }
      showBrandConflict(null, null);
    } else if (badge) {
      badge.textContent = '';
      badge.style.display = 'none';
    }
  }

  function scheduleEnsureBrand(brandName) {
    clearEnsureTimers();
    if (!brandName) return;
    [300, 900, 1800, 3000].forEach(function (ms) {
      ensureTimers.push(setTimeout(function () {
        if (!userPickedBrand) autoSelectBrand(brandName, 0, false);
      }, ms));
    });
  }

  // 监听用户手动点击品牌标签，检测与当前选中项目的品牌是否冲突
  document.addEventListener('click', function (e) {
    if (!e.isTrusted) return;
    var chip = e.target.closest && e.target.closest('.brand-chip[data-name]');
    if (!chip || !chip.dataset.id) return;
    userPickedBrand = true;
    clearEnsureTimers();
    var proj = selectedProject();
    if (!proj || !proj.elevatorBrand) return;
    showBrandConflict(proj, chip.dataset.rawName || chip.dataset.name || '');
  }, true);

  function applyAutoFill(proj) {
    if (!proj) return;
    var setIfEmpty = function (id, val) {
      var el = document.getElementById(id);
      if (el && val && !el.value.trim()) {
        el.value = val;
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    };
    setIfEmpty('rpName', proj.contactName || '');
    setIfEmpty('rpPhone', proj.contactPhone || '');
    var comp = [proj.name, proj.address].filter(Boolean).join(' · ');
    setIfEmpty('rpCompany', comp);
    var noteParts = [];
    if (proj.elevatorBrand) noteParts.push('品牌:' + proj.elevatorBrand);
    if (proj.floorCount) noteParts.push('层数:' + proj.floorCount);
    if (proj.carTopPower) noteParts.push('轿顶电源:' + (proj.carTopPower === 'yes' ? '有' : (proj.carTopPower === 'no' ? '无' : '待确认')));
    if (proj.note) noteParts.push(proj.note);
    setIfEmpty('rpNote', noteParts.join(' | '));
    if (proj.elevatorBrand) {
      autoSelectBrand(proj.elevatorBrand, 0, true);
      scheduleEnsureBrand(proj.elevatorBrand);
    }
  }

  function mountBar() {
    if (document.getElementById('evPortalBridgeBar')) return;
    var bar = document.createElement('div');
    bar.id = 'evPortalBridgeBar';
    bar.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;padding:8px 16px;font-size:12.5px;';
    bar.innerHTML =
      '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px">' +
        '<a class="ev-home-link" href="/" style="text-decoration:none;font-weight:600">← 梯控部署总览</a>' +
        '<a href="/create-project.html" style="text-decoration:none">创建项目</a>' +
        '<a href="/survey.html" style="text-decoration:none">前置调研</a>' +
        '<a href="/ble/" style="text-decoration:none">蓝牙部署</a>' +
        '<a href="/guide.html" style="text-decoration:none">部署指引</a>' +
      '</div>' +
      '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">' +
        '<button class="theme-toggle" type="button" data-theme-toggle>🌙 夜间</button>' +
        '<span>当前项目：</span>' +
        '<select id="evBridgeProjSelect" style="padding:4px 8px;border-radius:6px;border:1px solid;font-size:12px"></select>' +
        '<span id="evBridgeBrandHint" style="color:var(--ev-ok-text);font-size:11.5px;display:none"></span>' +
        '<a id="evBridgeCreateLink" href="/create-project.html" style="color:var(--ev-warn-text);text-decoration:none;display:none">暂无项目，去创建项目 →</a>' +
      '</div>';
    document.body.insertBefore(bar, document.body.firstChild);

    var sel = document.getElementById('evBridgeProjSelect');
    sel.addEventListener('change', function () { setSelected(sel.value); });
  }

  function renderBar() {
    var sel = document.getElementById('evBridgeProjSelect');
    var link = document.getElementById('evBridgeCreateLink');
    if (!sel) return;
    sel.innerHTML = '';
    if (!projects.length) {
      var o = document.createElement('option');
      o.value = '';
      o.textContent = online ? '— 暂无项目 —' : '— 未连接项目服务 —';
      sel.appendChild(o);
      sel.disabled = true;
      if (link) link.style.display = online ? 'inline' : 'none';
      return;
    }
    sel.disabled = false;
    if (link) link.style.display = 'none';
    var ph = document.createElement('option');
    ph.value = '';
    ph.textContent = '— 请选择项目 —';
    sel.appendChild(ph);
    projects.forEach(function (p) {
      var opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name + (p.elevatorBrand ? ' (' + p.elevatorBrand + ')' : '');
      sel.appendChild(opt);
    });
    if (selectedId && projects.some(function (p) { return p.id === selectedId; })) {
      sel.value = selectedId;
    } else if (projects.length === 1) {
      selectedId = projects[0].id;
      sel.value = selectedId;
      try { localStorage.setItem(LS_PROJECT, selectedId); } catch (e) {}
    }
    applyAutoFill(selectedProject());
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // 项目门禁弹窗：无项目引导创建 / 多项目选择指定项目
  function showGateModal(opts) {
    opts = opts || {};
    var modal = document.getElementById('evProjGateModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'evProjGateModal';
      modal.className = 'modal';
      modal.hidden = true;
      modal.innerHTML =
        '<div class="modal-box" style="max-width:520px;padding:22px;color:var(--ev-text,#0f172a)">' +
          '<h2 id="evGateTitle" style="margin:0 0 6px;font-size:18px">选择要操作的项目</h2>' +
          '<p id="evGateHint" class="muted" style="margin:0 0 14px;font-size:13px;line-height:1.6"></p>' +
          '<div id="evGateBody"></div>' +
        '</div>';
      document.body.appendChild(modal);
    }
    document.getElementById('evGateTitle').textContent = opts.title || '选择要操作的项目';
    document.getElementById('evGateHint').textContent = opts.hint || '';
    var body = document.getElementById('evGateBody');
    body.innerHTML = '';
    if (opts.noProject) {
      body.innerHTML =
        '<div style="padding:14px;border-radius:10px;background:var(--ev-warn-soft,#fffbeb);border:1px solid #fcd34d;color:#92400e;font-size:13px;line-height:1.7">' +
          '你还没有创建任何现场项目。线束选型报告需要关联具体项目，请先创建项目后再回来进行选型。' +
        '</div>' +
        '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:16px">' +
          '<a class="btn primary" href="/create-project.html" style="text-decoration:none">+ 去创建项目</a>' +
          '<a class="btn ghost" href="/" style="text-decoration:none">返回总览</a>' +
        '</div>';
      modal.hidden = false;
      return;
    }
    var list = Array.isArray(opts.projects) ? opts.projects : [];
    var cur = opts.currentId || selectedId || '';
    var wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:8px;max-height:46vh;overflow:auto';
    list.forEach(function (p) {
      var lab = document.createElement('label');
      lab.style.cssText = 'display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border:1px solid var(--ev-line-strong,#cbd5e1);border-radius:8px;cursor:pointer';
      lab.innerHTML = '<input type="radio" name="evGateProj" value="' + escapeHtml(p.id) + '"' + (p.id === cur ? ' checked' : '') + ' style="margin-top:4px;accent-color:#1f6feb">' +
        '<span><strong>' + escapeHtml(p.name) + '</strong><br><small class="muted">' +
        escapeHtml(p.address || p.site || '未填写地址') +
        (p.elevatorBrand ? (' · ' + escapeHtml(p.elevatorBrand)) : '') +
        (p.floorCount ? (' / ' + escapeHtml(p.floorCount) + ' 层') : '') + '</small></span>';
      wrap.appendChild(lab);
    });
    body.appendChild(wrap);
    var actions = document.createElement('div');
    actions.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:16px';
    actions.innerHTML =
      '<button type="button" class="btn primary" id="evGateOk">确定使用该项目</button>' +
      '<a class="btn ghost" href="/create-project.html" style="text-decoration:none">+ 新建项目</a>';
    body.appendChild(actions);
    document.getElementById('evGateOk').addEventListener('click', function () {
      var checked = modal.querySelector('input[name="evGateProj"]:checked');
      if (!checked) return;
      modal.hidden = true;
      setSelected(checked.value);
      if (typeof opts.onPick === 'function') opts.onPick(checked.value);
    });
    modal.hidden = false;
  }

  function hideGateModal() {
    var modal = document.getElementById('evProjGateModal');
    if (modal) modal.hidden = true;
  }

  function gateProjects() {
    if (!identified) {
      window.__EV_PROJECT_READY__ = false;
      return;
    }
    if (!online) {
      window.__EV_PROJECT_READY__ = !!selectedId;
      return;
    }
    if (!projects.length) {
      window.__EV_PROJECT_READY__ = false;
      selectedId = '';
      showGateModal({ noProject: true });
      return;
    }
    if (urlProject) {
      var hit = projects.find(function (p) { return p.id === urlProject; });
      if (hit) {
        hideGateModal();
        setSelected(hit.id);
        return;
      }
      window.__EV_PROJECT_READY__ = false;
      showGateModal({
        title: '指定的项目不可用',
        hint: '链接中指定的项目不存在或不属于当前账号，请重新选择要使用的项目。',
        projects: projects,
        onPick: function () { urlProject = ''; }
      });
      return;
    }
    if (projects.length === 1) {
      hideGateModal();
      setSelected(projects[0].id);
      return;
    }
    // 多个项目且不是从指定项目链接进入：弹窗选择
    var validStored = projects.some(function (p) { return p.id === selectedId; });
    window.__EV_PROJECT_READY__ = false;
    showGateModal({
      title: '选择要操作的项目',
      hint: '当前账号下有 ' + projects.length + ' 个项目，请指定本次线束选型要关联的项目。',
      projects: projects,
      currentId: validStored ? selectedId : ''
    });
  }

  function bootstrap() {
    return fetch('/api/user/me', { credentials: 'include' })
      .then(function (r) { return r.json().then(function (me) { return !!(r.ok && me && me.identified && me.account); }); })
      .catch(function () {
        try { return !!localStorage.getItem('qy_last_account'); } catch (e) { return false; }
      })
      .then(function (ok) {
        identified = ok;
        if (!identified) {
          window.__EV_PROJECT_READY__ = false;
          projects = [];
          selectedId = '';
          try { localStorage.removeItem(LS_PROJECT); } catch (e) {}
          hideGateModal();
          renderBar();
          return;
        }
        return loadProjects().then(gateProjects);
      });
  }

  // 劫持 POST /api/reports，自动注入当前选中的 projectId；无项目时阻止提交
  var origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = function (input, init) {
      try {
        var urlStr = typeof input === 'string' ? input : (input && input.url ? input.url : '');
        if (/\/api\/reports(\?|$)/.test(urlStr) && init && String(init.method || 'GET').toUpperCase() === 'POST') {
          var proj = selectedProject();
          if (!proj) {
            showGateModal({ noProject: true });
            return Promise.reject(new Error('请先创建并选择项目后再提交线束选型报告'));
          }
          if (typeof init.body === 'string') {
            var parsed = JSON.parse(init.body);
            if (!parsed.projectId) {
              parsed.projectId = proj.id;
              init = Object.assign({}, init, { body: JSON.stringify(parsed) });
            }
          }
        }
      } catch (e) {}
      return origFetch.call(this, input, init);
    };
  }

  function loadProjects() {
    return fetch('/api/projects', { credentials: 'include' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (d) {
        online = true;
        projects = Array.isArray(d.projects) ? d.projects : [];
        renderBar();
      })
      .catch(function () {
        online = false;
        renderBar();
      });
  }

  mountBar();
  renderBar();
  bootstrap();

  document.addEventListener('ev:user-identified', function () { bootstrap(); });
  document.addEventListener('ev:user-logged-out', function () {
    identified = false;
    projects = [];
    selectedId = '';
    window.__EV_PROJECT_READY__ = false;
    hideGateModal();
    renderBar();
  });
})();
