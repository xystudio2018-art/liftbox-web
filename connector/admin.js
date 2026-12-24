/* 管理后台逻辑（安全登录 + 超管专属注册 + 报告 + 线束/线序 CRUD + 电梯品牌配置） */
const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));

let state = { user: null, users: [], brands: [], harnesses: [], connectors: [], reports: [], stats: null };
const PIN_COLOR_OPTS = ['白', '黄', '黑', '红', '空'];
const P1_COLOR_TO_PIN = { '白': 1, '黄': 2, '黑': 3, '红': 4 };

async function api(path, opts) {
  const r = await fetch(path, Object.assign({ credentials: 'same-origin' }, opts || {}));
  let data = null;
  try { data = await r.json(); } catch (e) { data = {}; }
  if (r.status === 401 && path !== '/api/auth/login' && path !== '/api/auth/me') {
    showLogin();
    throw new Error((data && data.error) || '登录已过期，请重新登录');
  }
  if (!r.ok) throw new Error((data && data.error) || ('HTTP ' + r.status));
  return data;
}

function showLogin(msg) {
  state.user = null;
  const ac = $('#authChecking'); if (ac) ac.hidden = true;
  $('#loginView').hidden = false;
  $('#adminMain').hidden = true;
  $('#userPill').hidden = true;
  $('#refreshBtn').hidden = true;
  $('#logoutBtn').hidden = true;
  if (msg) $('#loginErr').textContent = msg;
}

function showAdmin(user) {
  state.user = user;
  const ac = $('#authChecking'); if (ac) ac.hidden = true;
  $('#loginView').hidden = true;
  $('#adminMain').hidden = false;
  $('#userPill').hidden = false;
  const roleShort = user.role === 'superadmin' ? '超管' : '管理员';
  const dname = user.displayName || user.username;
  // displayName 与角色同名时不重复显示（如 displayName='超级管理员'）
  $('#userPill').textContent = (dname === user.role || dname === '超级管理员') ? ((user.username||'') + ' · ' + roleShort) : (dname + ' · ' + roleShort);
  $('#refreshBtn').hidden = false;
  $('#logoutBtn').hidden = false;
  $('#loginErr').textContent = '';
}

function recalcHarness(h) {
  const colors = Array.isArray(h.colors) ? h.colors : [];
  const map = { 1: null, 2: null, 3: null, 4: null };
  const signalPins = [];
  const ledPins = [];
  colors.forEach((col, i) => {
    const p = i + 1;
    if (P1_COLOR_TO_PIN[col]) map[P1_COLOR_TO_PIN[col]] = p;
    if (col === '白' || col === '黄') signalPins.push(p);
    if (col === '黑' || col === '红') ledPins.push(p);
  });
  h.map = map;
  h.signalPins = signalPins;
  h.ledPins = ledPins;
  return h;
}

async function checkSessionAndLoad() {
  try {
    const me = await api('/api/auth/me');
    if (me && me.authenticated && me.user) {
      showAdmin(me.user);
      await loadAll();
    } else {
      showLogin();
    }
  } catch (e) {
    showLogin('后端连接失败：' + e.message + '（请先启动 node server.js）');
  }
}

async function loadAll() {
  try {
    const [brands, harnesses, connsRes, reports, stats] = await Promise.all([
      api('/api/brands'),
      api('/api/harnesses').catch(() => ({ harnesses: [] })),
      api('/api/connectors').catch(() => ({ connectors: [] })),
      api('/api/reports'),
      api('/api/stats')
    ]);
    state.brands = brands.brands || [];
    state.harnesses = (harnesses.harnesses && harnesses.harnesses.length)
      ? harnesses.harnesses
      : (typeof HARNESS !== 'undefined' ? HARNESS.map(h => JSON.parse(JSON.stringify(h))) : []);
    // 连接器：DB 为空时用内置 CONNECTORS 作为初始数据
    state.connectors = (connsRes && Array.isArray(connsRes.connectors) && connsRes.connectors.length)
      ? connsRes.connectors.map(c => ({ ...c }))
      : (typeof CONNECTORS !== 'undefined' ? CONNECTORS.map(c => ({ ...c })) : []);
    // 让 admin 内其它用到 CONNECTORS 的地方（线束编辑下拉、报告详情草图等）也用 DB 连接器
    if (typeof CONNECTORS !== 'undefined') {
      CONNECTORS.length = 0;
      state.connectors.forEach(c => CONNECTORS.push(c));
    }
    state.reports = reports.reports || [];
    state.stats = stats;
    renderStats(); renderReports(); renderHarnessEditor(); renderBrandEditor(); renderConnectorEditor();
  } catch (e) {
    $('#stats').innerHTML = '<div class="stat" style="color:#b91c1c">加载失败：' + e.message + '</div>';
  }
}

function renderStats() {
  const s = state.stats || {};
  $('#stats').innerHTML = `
    <div class="stat"><strong>${s.reportCount||0}</strong><span>累计报告</span></div>
    <div class="stat warn"><strong>${s.newCount||0}</strong><span>待处理报告</span></div>
    <div class="stat"><strong>${state.harnesses.length||s.harnessCount||0}</strong><span>线束库型号</span></div>
    <div class="stat"><strong>${s.brandCount||0}</strong><span>电梯品牌</span></div>`;
  $('#reportBadge').textContent = s.newCount || 0;
}

function harnessLabel(id) {
  if (id === 'CUSTOM') return '定制线序 (CUSTOM)';
  const h = state.harnesses.find(x => x.id === id) || (typeof HARNESS !== 'undefined' ? HARNESS.find(x => x.id === id) : null);
  return h ? (h.code + ' (#' + h.id + ')') : ('#' + id);
}

function renderReports() {
  const filter = $('#statusFilter').value;
  const list = state.reports.filter(r => filter === 'all' || r.status === filter);
  if (!list.length) {
    $('#reportList').innerHTML = '<div class="empty">暂无选型报告</div>';
    return;
  }
  $('#reportList').innerHTML = list.map(r => {
    const c = r.contact || {};
    const isCustom = r.selectedHarness === 'CUSTOM' || !!r.customPinout;
    const tagList = isCustom
      ? `<span class="harness-tag custom-tag">定制线序</span>`
      : (r.matchedHarness||[]).map(id => `<span class="harness-tag">${harnessLabel(id)}</span>`).join('');
    return `<div class="report-item" data-id="${r.id}">
      <div class="report-top">
        <div><b>${r.brand || '未指定品牌'}</b> · ${r.connectorName || r.connectorKey || '未知连接器'}</div>
        <span class="status ${r.status==='processed'?'processed':'new'}">${r.status==='processed'?'已处理':'未处理'}</span>
      </div>
      <div class="report-meta">
        <span>提交时间：${new Date(r.createdAt).toLocaleString('zh-CN')}</span>
        ${r.userAccount ? `<span>账号：${escapeAttr(r.userAccount)}</span>` : ''}
        <span>线序：${(r.pinColors||[]).join(' / ')}</span>
        ${c.name?`<span>联系人：${escapeAttr(c.name)}</span>`:''}
        ${c.phone?`<span>电话：${escapeAttr(c.phone)}</span>`:''}
      </div>
      <div style="margin-top:10px">${tagList}</div>
    </div>`;
  }).join('');
  $$('.report-item').forEach(el => el.addEventListener('click', () => openReport(el.dataset.id)));
}

function openReport(id) {
  const r = state.reports.find(x => x.id === id);
  if (!r) return;
  const c = r.contact || {};
  const item = (k,v,full) => `<div class="detail-item${full?' detail-full':''}"><div class="k">${k}</div><div class="v">${v||'—'}</div></div>`;
  const cp = r.customPinout;
  const isNoConn = cp && cp.noConnector;
  const isUnknown = r.connectorKey === 'NONE' || r.selectedHarness === 'UNKNOWN';
  const connObj = isNoConn ? null : (isUnknown
    ? { key: 'NONE', name: r.connectorName || '未知连接器', pitch: '?', pins: (cp && cp.pins) || (r.pinColors && r.pinColors.length) || 4 }
    : (CONNECTORS.find(x => x.key === r.connectorKey) || null));

  let harnessForSketch = null;
  if (cp && !isNoConn && cp.map && cp.colors) {
    harnessForSketch = { id: 'CUSTOM', code: r.connectorName || '定制线序', colors: cp.colors, map: cp.map, signalPins: cp.signalPins || [], ledPins: cp.ledPins || [], ledNeedsPhotoCheck: !!cp.ledNeedsPhotoCheck };
  } else if (!isNoConn && r.matchedHarness && r.matchedHarness.length) {
    const stdH = state.harnesses.find(x => x.id === r.matchedHarness[0]) || (typeof HARNESS !== 'undefined' ? HARNESS.find(x => x.id === r.matchedHarness[0]) : null);
    if (stdH) harnessForSketch = stdH;
  }

  // 方案 A：P1 → P2/P3 点对点接线草图
  const sketchHTML = (connObj && harnessForSketch && typeof buildHarnessSketchSVG === 'function')
    ? `<div class="adm-sketch-box">
        <div class="adm-box-head"><b>方案 A：P1 → P2/P3 接线草图</b></div>
        ${buildHarnessSketchSVG(connObj, harnessForSketch, { adminView: true })}
      </div>`
    : '';

  // 方案 B：基于库内现成线束改线步骤（完整呈现）
  let reworkHTML = '';
  if (cp && cp.rework && cp.rework.baseId) {
    const rw = cp.rework;
    const stepsHTML = (rw.steps || []).map((s, idx) => {
      let txt = '';
      if (s.type === 'swap') txt = `对调 ${s.a} 脚(${s.ca}) ⇄ ${s.b} 脚(${s.cb})`;
      else if (s.type === 'move') txt = `将 ${s.a} 脚(${s.ca}) 移至 ${s.b} 脚`;
      else txt = `将 ${s.a} 脚由 ${s.ca} 改为 ${s.cb}`;
      return `<div class="adm-rw-step"><span class="adm-rw-num">${idx + 1}</span><span>${txt}</span></div>`;
    }).join('');
    reworkHTML = `<div class="adm-rework-box">
      <div class="adm-box-head">
        <b>方案 B：基于库内现成线束改 P2/P3（P1 固定不动）</b>
        <span class="adm-rw-badge">只需 ${(rw.steps||[]).length} 步调整</span>
      </div>
      <div class="adm-rw-base">推荐底线：<b>#${rw.baseId} ${escapeAttr(rw.baseCode||'')}</b> (${(rw.baseColors||[]).map((col,i)=>`${i+1}:${col}`).join(' · ')})</div>
      <div class="adm-rw-steps">${stepsHTML || '<span class="muted">无需调序，可直接复用</span>'}</div>
      <div class="muted" style="font-size:12px;margin-top:6px">重要：P1 梯控板端线序固定不可改！请仅在 P2 与 P3 端同步退针调序。</div>
    </div>`;
  }

  const customHTML = cp && !isNoConn ? item('定制线序参数', `开关信号脚(白/黄): ${(cp.signalPins||[]).map(p=>'P'+p).join(', ') || '—'} · 线色: ${(cp.colors||[]).map((col,i)=>(i+1)+':'+col).join(' / ')} · P1→P2/P3: ${Object.entries(cp.map||{}).map(([a,b])=>`P1-${a}/${+a+4}→${b?'P'+b:'空'}`).join(', ')}`, true) : '';
  const photosHTML = (Array.isArray(r.photos) && r.photos.length)
    ? item('现场按钮照片', `<div class="report-photos">${r.photos.map((p,idx)=>`<a href="${escapeAttr(p.url)}" target="_blank" title="点击查看大图"><img src="${escapeAttr(p.url)}" alt="照片${idx+1}"></a>`).join('')}</div>`, true)
    : '';
  $('#reportDetail').innerHTML = `
    <div class="adm-rep-head">
      <div>
        <h2>选型报告详情</h2>
        <p class="muted">报告编号：<b>${escapeAttr(r.id)}</b> · 提交于 ${new Date(r.createdAt).toLocaleString('zh-CN')}</p>
      </div>
      <button type="button" class="btn small primary no-print" id="printReportBtn">🖨️ 打印 / 保存草图</button>
    </div>
    <div class="detail-grid">
      ${item('提交账号', r.userAccount || '—')}
      ${item('电梯品牌', r.brand)}
      ${item('连接器型号', r.connectorName || r.connectorKey)}
      ${item('按钮端线序', (r.pinColors||[]).map((col,i)=>(i+1)+':'+col).join('  '), true)}
      ${item('匹配线束', (r.matchedHarness||[]).map(id=>harnessLabel(id)).join('、') || (isNoConn ? '按钮无连接器（人工核对）' : '无标准匹配（定制）'), true)}
      ${item('选定线束', r.selectedHarness ? harnessLabel(r.selectedHarness) : '未指定', true)}
      ${customHTML}
      ${(() => {
        // 标准线束：显示 P1→P2/P3 完整映射（客户前台不展示，后台供工程核对）
        const std = (r.matchedHarness||[]).map(id => (typeof HARNESS !== 'undefined' ? HARNESS.find(x=>x.id===id) : null) || (state.harnesses||[]).find(x=>x.id===id)).filter(Boolean);
        if (!std.length) return '';
        return std.map(h => item('线束 #'+h.id+' '+h.code+' 映射', Object.entries(h.map||{}).map(([a,b])=>`P1-${a}/${+a+4} → ${b?'P'+b:'空'}`).join(' · '), true)).join('');
      })()}
      ${photosHTML}
      ${item('联系人', c.name)}
      ${item('联系电话', c.phone)}
      ${item('公司/项目地址', c.company || c.project, true)}
      ${item('备注', c.note, true)}
    </div>
    ${sketchHTML}
    ${reworkHTML}
    <div class="no-print" style="margin-top:22px;display:flex;gap:8px">
      <button class="btn small" id="markProcessed">标记为已处理</button>
      <button class="btn small danger" id="deleteReport">删除报告</button>
    </div>`;
  $('#reportModal').hidden = false;
  const pBtn = $('#printReportBtn');
  if (pBtn) pBtn.onclick = () => window.print();
  $('#markProcessed').onclick = async () => {
    await api('/api/reports/' + r.id, { method:'PATCH', headers:{'Content-Type':'application/json'}, body:JSON.stringify({status:'processed'}) });
    $('#reportModal').hidden = true; await loadAll();
  };
  $('#deleteReport').onclick = () => {
    // 内联确认：带「同时删除照片资源」复选框（默认勾选）
    const box = document.createElement('div');
    box.className = 'del-confirm';
    box.innerHTML = '<div class="del-confirm-title">确定删除该报告？</div>' +
      '<label class="del-confirm-chk"><input type="checkbox" id="delReportAssetsChk" checked> 同时删除该报告的照片资源</label>' +
      '<div class="del-confirm-hint">若照片被其它报告重复引用，则报告删除成功但资源保留。</div>' +
      '<div class="del-confirm-btns"><button class="btn small" id="delReportCancel">取消</button>' +
      '<button class="btn small danger" id="delReportOk">确认删除</button></div>';
    const detail = $('#reportDetail');
    detail.appendChild(box);
    box.scrollIntoView({ block: 'nearest' });
    $('#delReportCancel').onclick = () => box.remove();
    $('#delReportOk').onclick = async () => {
      const delAssets = $('#delReportAssetsChk').checked;
      const ok = $('#delReportOk');
      ok.disabled = true; ok.classList.add('loading');
      ok.innerHTML = '<span class="spinner"></span>删除中…';
      try {
        const res = await api('/api/reports/' + r.id, { method:'DELETE', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ deleteAssets: delAssets }) });
        const skipped = (res && res.skippedAssets) || [];
        if (skipped.length) {
          alert('报告已删除。\n但有 ' + skipped.length + ' 张照片因被其它报告重复引用而未删除。');
        }
        $('#reportModal').hidden = true; await loadAll();
      } catch (e) {
        alert(e.message);
        ok.disabled = false; ok.classList.remove('loading'); ok.innerHTML = '确认删除';
      }
    };
  };
}

function renderHarnessEditor() {
  const box = $('#harnessEditor');
  if (!box) return;
  const connOpts = (sel) => CONNECTORS.map(c => `<option value="${c.key}" ${c.key===sel?'selected':''}>${c.name} (${c.pins}P)</option>`).join('');
  box.innerHTML = state.harnesses.map((h, i) => {
    recalcHarness(h);
    const conn = CONNECTORS.find(c => c.key === h.key) || { pins: h.colors.length };
    const pinCount = conn.pins || h.colors.length || 4;
    while (h.colors.length < pinCount) h.colors.push('空');
    if (h.colors.length > pinCount) h.colors.length = pinCount;
    if (!Array.isArray(h.pinRoles)) h.pinRoles = [];
    while (h.pinRoles.length < pinCount) h.pinRoles.push('');
    recalcHarness(h);

    const pinsHTML = h.colors.map((col, pi) => {
      const isSig = col === '白' || col === '黄';
      const isLed = col === '黑' || col === '红';
      return `<div class="h-pin ${isSig?'is-sig':(isLed?'is-led':'')}">
        <div class="h-pin-num">P${pi+1}</div>
        <select class="h-col" data-i="${i}" data-p="${pi}">
          ${PIN_COLOR_OPTS.map(o => `<option value="${o}" ${o===col?'selected':''}>${o}</option>`).join('')}
        </select>
        <input type="text" class="h-role" data-i="${i}" data-p="${pi}" value="${escapeAttr(h.pinRoles[pi]||'')}" placeholder="功能说明">
      </div>`;
    }).join('');

    const mapStr = Object.entries(h.map).map(([k, v]) => `P1-${k}/${+k+4}→${v ? 'P'+v : '空'}`).join('　');
    return `<div class="harness-row" data-i="${i}">
      <div class="harness-row-head">
        <label>编号 <input type="number" class="h-id" data-i="${i}" value="${h.id}" style="width:74px"></label>
        <label>型号 <input type="text" class="h-code" data-i="${i}" value="${escapeAttr(h.code)}" style="width:120px"></label>
        <label>料号 <input type="text" class="h-part" data-i="${i}" value="${escapeAttr(h.partNo||'')}" style="width:100px"></label>
        <label>连接器 <select class="h-key" data-i="${i}">${connOpts(h.key)}</select></label>
        <a class="btn small ghost h-schematic-link" href="${h.schematic || ('schematics/'+h.id+'.png')}" target="_blank">图纸</a>
        <a class="btn small ghost h-schematic-dl" href="${h.schematic || ('schematics/'+h.id+'.png')}" download="${escapeAttr((h.code||('harness-'+h.id))+'.png')}" target="_blank">下载图纸</a>
        <label class="btn small ghost h-schematic-upload-wrap">上传图纸<input type="file" accept="image/*" class="h-schematic-file" data-i="${i}" style="display:none"></label>
        ${h.schematic ? `<button type="button" class="btn small ghost h-schematic-clear" data-i="${i}">清除图纸</button>` : ''}
        <button class="btn small danger del-harness" data-i="${i}">删除</button>
      </div>
      <div class="h-pins-grid">${pinsHTML}</div>
      <div class="h-computed">
        <span><b>开关信号(白/黄)：</b>${(h.signalPins||[]).map(p=>'P'+p).join(', ') || '—'}</span>
        <span><b>指示灯(黑/红)：</b>${(h.ledPins||[]).map(p=>'P'+p).join(', ') || '—'}</span>
        <span class="mono">${mapStr}</span>
      </div>
      <div class="h-note-row">
        <input type="text" class="h-note" data-i="${i}" value="${escapeAttr(h.note||'')}" placeholder="线束备注说明">
      </div>
    </div>`;
  }).join('');

  $$('.h-id', box).forEach(el => el.oninput = e => { state.harnesses[+e.target.dataset.i].id = +e.target.value; });
  $$('.h-code', box).forEach(el => el.oninput = e => { state.harnesses[+e.target.dataset.i].code = e.target.value; });
  $$('.h-part', box).forEach(el => el.oninput = e => { state.harnesses[+e.target.dataset.i].partNo = e.target.value; });
  $$('.h-note', box).forEach(el => el.oninput = e => { state.harnesses[+e.target.dataset.i].note = e.target.value; });
  $$('.h-key', box).forEach(el => el.onchange = e => {
    state.harnesses[+e.target.dataset.i].key = e.target.value;
    renderHarnessEditor();
  });
  $$('.h-col', box).forEach(el => el.onchange = e => {
    const i = +e.target.dataset.i, p = +e.target.dataset.p;
    state.harnesses[i].colors[p] = e.target.value;
    recalcHarness(state.harnesses[i]);
    renderHarnessEditor();
  });
  $$('.h-role', box).forEach(el => el.oninput = e => {
    state.harnesses[+e.target.dataset.i].pinRoles[+e.target.dataset.p] = e.target.value;
  });
  $$('.del-harness', box).forEach(el => el.onclick = e => {
    if (!confirm('确定删除该线束？')) return;
    state.harnesses.splice(+e.target.dataset.i, 1);
    renderHarnessEditor();
  });
  $$('.h-schematic-file', box).forEach(el => el.onchange = async e => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const i = +el.dataset.i;
    try {
      const dataUrl = (typeof compressImageFile === 'function') ? await compressImageFile(f) : await readFileAsDataURL(f);
      const res = await api('/api/admin/upload', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ dataUrl, kind: 'harness-schematic', name: f.name }) });
      state.harnesses[i].schematic = res.url;
      renderHarnessEditor();
      $('#saveHarnessHint').textContent = '图纸已上传（记得点「保存线束配置」）';
    } catch (err) { alert('上传失败：' + err.message); }
  });
  $$('.h-schematic-clear', box).forEach(el => el.onclick = () => { state.harnesses[+el.dataset.i].schematic = ''; renderHarnessEditor(); });
}

function renderBrandEditor() {
  const srcHarnesses = state.harnesses.length ? state.harnesses : HARNESS;
  $('#brandEditor').innerHTML = state.brands.map((b, i) => {
    const picks = srcHarnesses.map(h => `<span class="hpick ${b.commonHarnesses.includes(h.id)?'on':''}" data-i="${i}" data-id="${h.id}" title="${h.code}">#${h.id} ${h.code}</span>`).join('');
    return `<div class="brand-row" data-i="${i}">
      <div class="brand-row-head">
        <input type="text" class="brand-name" data-i="${i}" value="${escapeAttr(b.name)}" placeholder="品牌名称，如 三菱 MITSUBISHI">
        <input type="text" class="brand-note" data-i="${i}" value="${escapeAttr(b.note||'')}" placeholder="备注说明">
        <label><input type="checkbox" class="brand-enabled" data-i="${i}" ${b.enabled?'checked':''}> 启用</label>
      </div>
      <div style="font-size:12px;color:var(--muted)">该品牌常用转接线束（点击选择，用户选型时优先显示）：</div>
      <div class="harness-picks">${picks}</div>
      <div class="brand-actions"><button class="btn small danger del-brand" data-i="${i}">删除品牌</button></div>
    </div>`;
  }).join('');

  $$('.brand-name').forEach(el => el.oninput = e => { state.brands[+e.target.dataset.i].name = e.target.value; });
  $$('.brand-note').forEach(el => el.oninput = e => { state.brands[+e.target.dataset.i].note = e.target.value; });
  $$('.brand-enabled').forEach(el => el.onchange = e => { state.brands[+e.target.dataset.i].enabled = e.target.checked; });
  $$('.hpick').forEach(el => el.onclick = e => {
    const i = +e.target.dataset.i, id = +e.target.dataset.id;
    const arr = state.brands[i].commonHarnesses;
    const idx = arr.indexOf(id);
    if (idx >= 0) arr.splice(idx,1); else arr.push(id);
    e.target.classList.toggle('on');
  });
  $$('.del-brand').forEach(el => el.onclick = e => {
    if (!confirm('删除该品牌配置？')) return;
    state.brands.splice(+e.target.dataset.i, 1); renderBrandEditor();
  });
}

function escapeAttr(s){ return String(s||'').replace(/"/g,'&quot;').replace(/</g,'&lt;'); }

function exportCSV() {
  const rows = [['报告ID','提交时间','电梯品牌','连接器','线序','匹配线束','选定线束','联系人','电话','公司/项目','备注','状态']];
  state.reports.forEach(r => {
    const c = r.contact||{};
    rows.push([r.id, new Date(r.createdAt).toLocaleString('zh-CN'), r.brand, r.connectorName||r.connectorKey,
      (r.pinColors||[]).join('/'), (r.matchedHarness||[]).map(id=>harnessLabel(id)).join('、'),
      r.selectedHarness ? harnessLabel(r.selectedHarness) : '',
      c.name||'', c.phone||'', c.company||c.project||'', c.note||'', r.status]);
  });
  const csv = '\ufeff' + rows.map(row => row.map(v => '"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], {type:'text/csv'}));
  a.download = '选型报告_' + new Date().toISOString().slice(0,10) + '.csv';
  a.click();
}

/* ---------- 事件绑定 ---------- */
$('#loginForm').onsubmit = async e => {
  e.preventDefault();
  $('#loginErr').textContent = '';
  const btn = $('#loginSubmit');
  if (btn.disabled) return;
  const loginHTML = btn.innerHTML;
  btn.disabled = true;
  btn.classList.add('loading');
  btn.innerHTML = '<span class="spinner"></span>登录中…';
  try {
    const res = await api('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: $('#loginUser').value.trim(), password: $('#loginPass').value })
    });
    $('#loginPass').value = '';
    showAdmin(res.user);
    await loadAll();
  } catch (err) {
    $('#loginErr').textContent = err.message;
  } finally {
    btn.disabled = false;
    btn.classList.remove('loading');
    btn.innerHTML = loginHTML;
  }
};

$('#logoutBtn').onclick = async () => {
  const btn = $('#logoutBtn');
  if (btn.disabled) return;
  const outHTML = btn.innerHTML;
  btn.disabled = true;
  btn.classList.add('loading');
  btn.innerHTML = '<span class="spinner"></span>退出中…';
  try { await api('/api/auth/logout', { method: 'POST' }); } catch (e) {}
  btn.classList.remove('loading');
  btn.innerHTML = outHTML;
  btn.disabled = false;
  showLogin();
};

$$('.tab').forEach(t => t.onclick = () => {
  $$('.tab').forEach(x => x.classList.remove('active')); t.classList.add('active');
  $('#panel-reports').hidden = t.dataset.tab !== 'reports';
  $('#panel-harnesses').hidden = t.dataset.tab !== 'harnesses';
  $('#panel-brands').hidden = t.dataset.tab !== 'brands';
  $('#panel-connectors').hidden = t.dataset.tab !== 'connectors';
  if (t.dataset.tab === 'connectors') renderConnectorEditor();
});
$('#refreshBtn').onclick = loadAll;
$('#statusFilter').onchange = renderReports;
$('#exportBtn').onclick = exportCSV;
$('#reportClose').onclick = () => $('#reportModal').hidden = true;
$('#reportModal').onclick = e => { if (e.target.id === 'reportModal') $('#reportModal').hidden = true; };

$('#addHarnessBtn').onclick = () => {
  const maxId = state.harnesses.reduce((m, h) => Math.max(m, +h.id || 0), 314);
  state.harnesses.push(recalcHarness({
    id: maxId + 1, partNo: '', code: 'NEW-A4', key: 'XH4',
    colors: ['白', '黄', '黑', '红'], pinRoles: ['信号(开关)','信号(开关)','电源(LED)','电源(LED)'],
    note: '新增加的定制线束'
  }));
  renderHarnessEditor();
  $('#harnessEditor').lastElementChild.scrollIntoView({ behavior: 'smooth' });
};
$('#saveHarnessesBtn').onclick = async () => {
  try {
    state.harnesses.forEach(recalcHarness);
    const res = await api('/api/harnesses', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({harnesses:state.harnesses}) });
    $('#saveHarnessHint').innerHTML = '<span style="color:var(--green)">✓ 已保存线束配置（' + new Date(res.updatedAt).toLocaleString('zh-CN') + '），前台选型已同步更新。</span>';
    await loadAll();
  } catch(e) { $('#saveHarnessHint').innerHTML = '<span style="color:#b91c1c">保存失败：' + e.message + '</span>'; }
};

$('#addBrandBtn').onclick = () => {
  state.brands.push({ id: 'b_'+Date.now().toString(36), name:'新品牌', enabled:true, commonHarnesses:[], note:'' });
  renderBrandEditor();
  $('#brandEditor').lastElementChild.scrollIntoView({behavior:'smooth'});
};
$('#saveBrandsBtn').onclick = async () => {
  try {
    const res = await api('/api/brands', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({brands:state.brands}) });
    $('#saveHint').innerHTML = '<span style="color:var(--green)">✓ 已保存（' + new Date(res.updatedAt).toLocaleString('zh-CN') + '）</span>';
    await loadAll();
  } catch(e) { $('#saveHint').innerHTML = '<span style="color:#b91c1c">保存失败：' + e.message + '</span>'; }
};

checkSessionAndLoad();


/* ===== 方案 B：基于现有线束退针改线（管理后台展示） ===== */
function admComputePinSteps(baseColors, targetColors) {
  const arr = baseColors.slice();
  const steps = [];
  const n = targetColors.length;
  for (let i = 0; i < n; i++) {
    if (arr[i] === targetColors[i]) continue;
    let j = -1;
    for (let k = i + 1; k < n; k++) {
      if (arr[k] === targetColors[i] && arr[i] === targetColors[k]) { j = k; break; }
    }
    if (j >= 0) {
      steps.push({ type: 'swap', a: i + 1, ca: arr[i], b: j + 1, cb: arr[j] });
      const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp; continue;
    }
    let m = -1;
    for (let k = i + 1; k < n; k++) {
      if (arr[k] === targetColors[i] && arr[k] !== targetColors[k]) { m = k; break; }
    }
    if (m >= 0) {
      if (arr[i] === '空') steps.push({ type: 'move', a: m + 1, ca: arr[m], b: i + 1 });
      else steps.push({ type: 'swap', a: i + 1, ca: arr[i], b: m + 1, cb: arr[m] });
      const tmp = arr[i]; arr[i] = arr[m]; arr[m] = tmp;
    } else {
      steps.push({ type: 'replace', a: i + 1, ca: arr[i], cb: targetColors[i] });
      arr[i] = targetColors[i];
    }
  }
  return steps;
}

function admFindBestRework(connKey, targetColors) {
  const sameConn = (typeof HARNESS !== 'undefined' ? HARNESS : []).filter(h => h.key === connKey);
  let best = null, bestCost = Infinity;
  sameConn.forEach(h => {
    const steps = admComputePinSteps(h.colors, targetColors);
    const cost = steps.reduce((s, x) => s + (x.type === 'replace' ? 3 : 1), 0);
    if (cost < bestCost) { bestCost = cost; best = { base: h, steps }; }
  });
  return best;
}

function admRenderReworkBox(rework) {
  if (!rework || !rework.base) return '';
  const tc = c => (window.tColor ? window.tColor(c) : c);
  const tcu = (k, vars) => (window.tCustom ? window.tCustom(k, vars) : k);
  const base = rework.base;
  const stepsHTML = rework.steps.map((s, idx) => {
    let txt = '';
    if (s.type === 'swap') txt = tcu('reworkSwap', { a: s.a, ca: tc(s.ca), b: s.b, cb: tc(s.cb) });
    else if (s.type === 'move') txt = tcu('reworkMove', { a: s.a, ca: tc(s.ca), b: s.b });
    else txt = tcu('reworkReplace', { a: s.a, ca: tc(s.ca), cb: tc(s.cb) });
    return `<div class="rw-step"><span class="rw-num">${idx + 1}</span><span>${txt}</span></div>`;
  }).join('');
  return `<div class="rework-box">
    <div class="rework-head">
      <div class="rework-title">${tcu('reworkTitle')}</div>
      <span class="rework-badge">${tcu('reworkSwapCount', { n: rework.steps.length })}</span>
    </div>
    <div class="rework-base">${tcu('reworkBase')}<b>#${base.id} ${base.code}</b>
      <span class="rework-base-pins">(${base.colors.map((c, i) => `${i + 1}:${tc(c)}`).join(' · ')})</span>
    </div>
    <div class="rework-steps">${stepsHTML}</div>
    <div class="rework-note">${tcu('reworkNote')}</div>
  </div>`;
}


/* ===== 连接器管理 ===== */
function cEsc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }

// 内置连接器的既有资源（图片 images/{key}.jpg、3D 模型 models3d/{key}.glb）——用于判断「已有」而非「未上传」
const BUILTIN_CONNECTOR_KEYS = ['KF4','LG4','MX4','PH4','SP4','XH3','XH4','ZH3','ZH5','EH','MX51146'];
function hasBuiltinPhoto(key) { return BUILTIN_CONNECTOR_KEYS.indexOf(key) >= 0; }
function hasBuiltinModel(key) { return BUILTIN_CONNECTOR_KEYS.indexOf(key) >= 0; }
function connPhotoSrc(c) { return c.photo || (hasBuiltinPhoto(c.key) ? ('images/' + c.key + '.jpg') : ''); }

function renderConnectorEditor() {
  const box = $('#connectorEditor');
  if (!box) return;
  if (!state.connectors) state.connectors = [];
  box.innerHTML = state.connectors.map((c, i) => `
    <div class="connector-row" data-i="${i}">
      <div class="connector-row-head">
        <label>key <input type="text" class="c-key" data-i="${i}" value="${cEsc(c.key || '')}" style="width:110px"></label>
        <label>名称 <input type="text" class="c-name" data-i="${i}" value="${cEsc(c.name || '')}" style="width:180px"></label>
        <label>pitch <input type="text" class="c-pitch" data-i="${i}" value="${cEsc(c.pitch || '')}" style="width:90px"></label>
        <label>PIN <input type="number" class="c-pins" data-i="${i}" value="${Number(c.pins) || 4}" min="2" max="8" style="width:60px"></label>
        <label>类型 <input type="text" class="c-type" data-i="${i}" value="${cEsc(c.type || '')}" style="width:130px"></label>
        <label>品牌 <input type="text" class="c-brand" data-i="${i}" value="${cEsc(c.brand || '')}" style="width:110px"></label>
        <label>系列 <input type="text" class="c-series" data-i="${i}" value="${cEsc(c.series || '')}" style="width:110px"></label>
        <button type="button" class="btn small danger del-connector" data-i="${i}">删除</button>
      </div>
      <label class="connector-desc-row">说明 <input type="text" class="c-desc" data-i="${i}" value="${cEsc(c.desc || '')}" style="flex:1"></label>
      <div class="connector-asset-row">
        <div class="c-asset c-asset-photo">
          <div class="c-asset-label">插件实物参考图（图片）</div>
          <div class="c-asset-preview">${connPhotoSrc(c) ? `<img src="${cEsc(connPhotoSrc(c))}" alt="">${(!c.photo && hasBuiltinPhoto(c.key)) ? '<div class="muted" style="font-size:11px">内置图片</div>' : ''}` : '<span class="muted">未上传</span>'}</div>
          <div class="c-asset-actions">
            <input type="file" accept="image/*" class="c-photo-file" data-i="${i}">
            ${connPhotoSrc(c) ? `<a class="btn small ghost" href="${cEsc(connPhotoSrc(c))}" download="${cEsc((c.key||'connector')+'.jpg')}" target="_blank">下载图片</a>` : ''}
            ${c.photo ? `<button type="button" class="btn small ghost c-photo-clear" data-i="${i}">清除图片</button>` : ''}
          </div>
        </div>
        <div class="c-asset c-asset-model">
          <div class="c-asset-label">3D 模型（GLB）</div>
          <div class="c-asset-preview">${c.model ? '<span class="muted">已上传 3D 模型</span>' : (hasBuiltinModel(c.key) ? '<span class="muted">已有内置 3D 模型</span>' : '<span class="muted">未上传</span>')}</div>
          <div class="c-asset-actions">
            <input type="file" accept=".glb,.gltf,model/gltf-binary" class="c-model-file" data-i="${i}">
            ${(c.model || hasBuiltinModel(c.key)) ? `<a class="btn small ghost" href="${cEsc(c.model || ('models3d/' + c.key + '.glb'))}" download="${cEsc((c.key||'connector')+'.glb')}" target="_blank">下载 3D 模型</a>` : ''}
            ${c.model ? `<button type="button" class="btn small ghost c-model-clear" data-i="${i}">清除模型</button>` : ''}
          </div>
        </div>
      </div>
    </div>
  `).join('');

  // field bindings
  const bindVal = (cls, key) => $$(cls, box).forEach(el => el.oninput = e => {
    const i = +e.target.dataset.i;
    state.connectors[i][key] = (key === 'pins') ? (+e.target.value) : e.target.value;
  });
  bindVal('.c-key', 'key'); bindVal('.c-name', 'name'); bindVal('.c-pitch', 'pitch');
  bindVal('.c-pins', 'pins'); bindVal('.c-type', 'type'); bindVal('.c-brand', 'brand');
  bindVal('.c-series', 'series'); bindVal('.c-desc', 'desc');

  $$('.del-connector', box).forEach(el => el.onclick = () => {
    if (!confirm('确定删除该连接器？')) return;
    state.connectors.splice(+el.dataset.i, 1);
    renderConnectorEditor();
  });

  $$('.c-photo-file', box).forEach(el => el.onchange = e => {
    const f = e.target.files && e.target.files[0];
    if (f) uploadConnectorAsset(+el.dataset.i, f, 'photo');
  });
  $$('.c-model-file', box).forEach(el => el.onchange = e => {
    const f = e.target.files && e.target.files[0];
    if (f) uploadConnectorAsset(+el.dataset.i, f, 'model');
  });
  $$('.c-photo-clear', box).forEach(el => el.onclick = () => { state.connectors[+el.dataset.i].photo = ''; renderConnectorEditor(); });
  $$('.c-model-clear', box).forEach(el => el.onclick = () => { state.connectors[+el.dataset.i].model = ''; renderConnectorEditor(); });
}

function readFileAsDataURL(f) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('读取文件失败'));
    r.readAsDataURL(f);
  });
}

async function uploadConnectorAsset(i, file, kind) {
  const c = state.connectors[i];
  if (!c) return;
  const hint = $('#connectorHint');
  if (hint) hint.textContent = '上传中…';
  try {
    let dataUrl;
    if (kind === 'photo') {
      // 图片走前端压缩（复用 compressImageFile 如果可用），限 <900K
      if (typeof compressImageFile === 'function') dataUrl = await compressImageFile(file);
      else dataUrl = await readFileAsDataURL(file);
    } else {
      dataUrl = await readFileAsDataURL(file);
    }
    const res = await api('/api/admin/upload', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ dataUrl, kind: kind === 'model' ? 'connector-model' : 'connector-photo', name: file.name }) });
    if (kind === 'photo') c.photo = res.url;
    else c.model = res.dataUrl || res.url;
    if (hint) hint.textContent = kind === 'photo' ? '图片已上传（记得点「保存连接器配置」）' : '3D 模型已上传（记得点「保存连接器配置」）';
    renderConnectorEditor();
  } catch (e) {
    if (hint) hint.textContent = '上传失败：' + e.message;
  }
}

function validateConnectors(list) {
  const errs = [];
  const seen = new Set();
  list.forEach((c, i) => {
    const key = String(c.key || '').trim();
    if (!key) errs.push(`第 ${i+1} 个连接器缺 key`);
    else if (!/^[A-Za-z0-9_-]+$/.test(key)) errs.push(`key「${key}」只能包含字母数字下划线`);
    else if (seen.has(key.toUpperCase())) errs.push(`key "${key}" 重复`);
    else seen.add(key.toUpperCase());
    if (!c.name || !String(c.name).trim()) errs.push(`第 ${i+1} 个连接器缺名称`);
    const p = Number(c.pins);
    if (!Number.isInteger(p) || p < 2 || p > 8) errs.push(`第 ${i+1} 个连接器 PIN 数量需为 2–8 的整数`);
  });
  return errs;
}

async function saveConnectors() {
  const hint = $('#connectorHint');
  const errs = validateConnectors(state.connectors || []);
  if (errs.length) { hint.textContent = '✗ ' + errs.join('；'); return; }
  try {
    // 以 key 为标识保存（更新：同 key 覆盖；新增：追加）
    const payload = state.connectors.map((c, idx) => ({ ...c, sortOrder: idx }));
    const res = await api('/api/connectors', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ connectors: payload }) });
    hint.textContent = '✓ 连接器配置已保存（' + new Date(res.updatedAt).toLocaleString('zh-CN') + '）';
  } catch (e) { hint.textContent = '保存失败：' + e.message; }
}

$('#addConnectorBtn') && ($('#addConnectorBtn').onclick = () => {
  state.connectors = state.connectors || [];
  state.connectors.push({ key: '', code: '', name: '', pitch: '2.54 mm', pins: 4, type: '公壳 + 母壳', brand: '不限品牌', series: '', desc: '', photo: '', model: '' });
  renderConnectorEditor();
  const box = $('#connectorEditor');
  if (box && box.lastElementChild) box.lastElementChild.scrollIntoView({ behavior: 'smooth' });
});
$('#saveConnectorsBtn') && ($('#saveConnectorsBtn').onclick = saveConnectors);
