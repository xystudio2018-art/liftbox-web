/* 梯控线束选型系统 — 应用逻辑（4 步向导 + 品牌推荐 + 报告提交） */

const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => Array.from(root.querySelectorAll(s));

let state = {
  brands: [],
  brandId: '',
  brandName: '',
  connectorKey: null,
  customPins: 4,
  noPinoutCheck: false,
  showOtherConnectors: false,
  pinColors: [],
  signalPins: [],
  photos: { 1: null, 2: null },
  compareSelection: [],
  filterPins: 'all',
  filterPitch: 'all',
  brandQuery: '',
  userAccount: '',
  history: [],
  currentView: 'survey',
  currentStep: 1,
  surveySeen: false,
  apiOK: false
};
let draftTimer = null;
let submitting = false;  // 防止报告重复提交
const _tf = (k, vars) => (window.tFlow ? window.tFlow(k, vars) : k);

/* 3D 资源加载遮罩（勘测动画/查看器共用） */
function show3DLoading(text) {
  let el = document.getElementById('load3dMask');
  if (!el) {
    el = document.createElement('div');
    el.id = 'load3dMask';
    el.className = 'load3d-mask';
    el.innerHTML = '<div class="load3d-box">' +
      '<div class="load3d-title">' + (text || '正在加载资源…') + '</div>' +
      '<div class="load3d-track"><div class="load3d-bar" id="load3dBar"></div></div>' +
      '<div class="load3d-text" id="load3dText">准备中…</div></div>';
    document.body.appendChild(el);
  }
  el.classList.remove('hide');
  const t = el.querySelector('.load3d-title');
  if (t && text) t.textContent = text;
  update3DLoading(0, 7);
}
function update3DLoading(done, total) {
  const bar = document.getElementById('load3dBar');
  const txt = document.getElementById('load3dText');
  if (bar) bar.style.width = Math.round(done / total * 100) + '%';
  if (txt) txt.textContent = '正在加载 3D 资源… ' + done + ' / ' + total;
}
function hide3DLoading() {
  const el = document.getElementById('load3dMask');
  if (el) { el.classList.add('hide'); setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 400); }
}


/* 3D 连接器 SVG 生成位于 connectors.js */

function colorChip(c, small=false) {
  const o = COLORS[c] || COLORS['空'];
  const lbl = window.tColor ? window.tColor(c) : c;
  return `<span class="chip ${small?'small':''}" style="background:${o.hex};border-color:${o.border};color:${o.text}">${lbl}</span>`;
}
const _t = (k, vars) => (window.t ? window.t(k, vars) : k);

/* ---------- API ---------- */
async function api(path, opts) {
  const r = await fetch(path, Object.assign({ credentials: 'same-origin' }, opts || {}));
  let data = null;
  try { data = await r.json(); } catch (e) { data = null; }
  if (!r.ok) throw new Error((data && data.error) ? data.error : ('HTTP ' + r.status));
  return data;
}
async function loadBrands() {
  try {
    const [bData, hData, cData] = await Promise.all([
      api('/api/brands'),
      api('/api/harnesses').catch(() => null),
      api('/api/connectors').catch(() => null)
    ]);
    state.brands = (bData.brands || []).filter(b => b.enabled !== false);
    if (hData && Array.isArray(hData.harnesses) && hData.harnesses.length) {
      HARNESS.length = 0;
      hData.harnesses.forEach(h => HARNESS.push(h));
    }
    if (cData && Array.isArray(cData.connectors) && cData.connectors.length) {
      // 后台可新增/编辑连接器：以 DB 为准替换内置列表
      CONNECTORS.length = 0;
      cData.connectors.forEach(c => CONNECTORS.push(c));
      applyConnectorAssets();
    }
    state.apiOK = true;
  } catch (e) {
    // file:// 离线模式：使用内置品牌配置（与后台 brands.json 同步，来源：梯控发货说明.docx）
    state.brands = (typeof BUILTIN_BRANDS !== 'undefined') ? BUILTIN_BRANDS.slice() : [];
    state.apiOK = false;
  }
  renderBrandSelect();
  if (typeof renderDatabase === 'function') renderDatabase();
}

/* 把后台配置的连接器图片/3D 模型挂到全局表（femaleConnectorView / maleConnectorView / Card3D / Viewer 共用） */
function applyConnectorAssets() {
  window.__MODEL3D_GLB__ = window.__MODEL3D_GLB__ || {};
  window.__MODEL3D__ = window.__MODEL3D__ || {};
  CONNECTORS.forEach(c => {
    if (c.model) window.__MODEL3D_GLB__[c.key] = c.model;
    if (c.photo) window.__MODEL3D__[c.key] = window.__MODEL3D__[c.key] || c.photo;  // male preview fallback (usually png)
  });
}

/* ---------- Step 1: 品牌选择（多语言 + A-Z 首字母分组排序 + 搜索 + 右侧快捷直达） ---------- */
function renderBrandSelect() {
  const box = $('#brandSelect');
  const rail = $('#brandAlphaRail');
  if (!box) return;

  const q = (state.brandQuery || '').trim().toLowerCase();
  const sorted = state.brands.slice().sort((a, b) => {
    const ka = window.getBrandSortKey ? window.getBrandSortKey(a) : a.name;
    const kb = window.getBrandSortKey ? window.getBrandSortKey(b) : b.name;
    return ka.localeCompare(kb);
  });

  const filtered = q
    ? sorted.filter(b => (window.getBrandSearchText ? window.getBrandSearchText(b) : b.name.toLowerCase()).includes(q))
    : sorted;

  const allBtn = `<div class="brand-group"><div class="brand-select"><button class="brand-chip ${state.brandId===''?'active':''}" data-id="" data-name="">${_t('allBrands')}</button></div></div>`;

  // 按首字母分组
  const groups = {};
  filtered.forEach(b => {
    const sk = window.getBrandSortKey ? window.getBrandSortKey(b) : b.name;
    const ch = /^[A-Z]/.test(sk) ? sk[0] : '#';
    if (!groups[ch]) groups[ch] = [];
    groups[ch].push(b);
  });
  const letters = Object.keys(groups).sort();

  const groupsHTML = letters.length
    ? letters.map(ch => `
      <div class="brand-group" id="bgrp-${ch}" data-letter="${ch}">
        <div class="brand-group-head">${ch}</div>
        <div class="brand-select">
          ${groups[ch].map(b => {
            const label = window.formatBrandName ? window.formatBrandName(b) : b.name;
            return `<button class="brand-chip ${state.brandId===b.id?'active':''}" data-id="${b.id}" data-name="${escapeAttr(label)}" data-raw-name="${escapeAttr(b.name)}">${label}</button>`;
          }).join('')}
        </div>
      </div>`).join('')
    : `<p class="muted" style="padding:14px 4px">${_t('brandEmpty')}</p>`;

  box.innerHTML = allBtn + groupsHTML;

  // 右侧 A–Z 快捷索引条
  if (rail) {
    rail.innerHTML = letters.map(ch => `<button type="button" class="alpha-btn" data-jump="${ch}" title="${ch}">${ch}</button>`).join('');
    $$('.alpha-btn', rail).forEach(ab => ab.addEventListener('click', () => {
      const target = document.getElementById('bgrp-' + ab.dataset.jump);
      const wrap = $('#brandSelectWrap');
      if (target && wrap) {
        wrap.scrollTo({ top: Math.max(0, target.offsetTop - wrap.offsetTop - 4), behavior: 'smooth' });
        target.classList.add('flash');
        setTimeout(() => target.classList.remove('flash'), 650);
      }
      $$('.alpha-btn', rail).forEach(x => x.classList.toggle('active', x === ab));
    }));
  }

  $$('.brand-chip', box).forEach(btn => btn.addEventListener('click', () => {
    const changed = state.brandId !== btn.dataset.id;
    state.brandId = btn.dataset.id;
    state.brandName = btn.dataset.name;
    if (changed) {
      state.showOtherConnectors = false;
      state.connectorKey = null;
      state.signalPins = [];
    }
    renderBrandSelect();
    const b = state.brands.find(x => x.id === state.brandId) || null;
    const intro = window.tBrandIntro ? window.tBrandIntro(b) : '';
    $('#brandNote').innerHTML = intro ? `ℹ️ ${intro}` : '';
    $('#brandNote').hidden = !intro;
    saveDraftSoon();
  }));
}

function escapeAttr(s){ return String(s||'').replace(/"/g,'&quot;').replace(/</g,'&lt;'); }

/* 当前品牌推荐的连接器 key 列表 */
function commonConnectorKeys() {
  if (!state.brandId) return [];
  const b = state.brands.find(x => x.id === state.brandId);
  if (!b) return [];
  const keys = new Set();
  (b.commonHarnesses || []).forEach(id => {
    const h = HARNESS.find(x => x.id === id);
    if (h) keys.add(h.key);
  });
  return Array.from(keys);
}

function brandsForConnector(connKey) {
  const harnessIds = new Set(HARNESS.filter(h => h.key === connKey).map(h => h.id));
  return state.brands
    .filter(b => (b.commonHarnesses || []).some(id => harnessIds.has(id)))
    .sort((a, b) => {
      const ka = window.getBrandSortKey ? window.getBrandSortKey(a) : a.name;
      const kb = window.getBrandSortKey ? window.getBrandSortKey(b) : b.name;
      return ka.localeCompare(kb);
    })
    .map(b => (window.formatBrandName ? window.formatBrandName(b) : b.name));
}

/* 《梯控发货说明》5.3 线序归类表（供未知连接器按 PIN 数与开关信号脚自动参考归类） */
const PINOUT_CLASSES = [
  { code:'A4', pins:4, sig:[1,2], desc:'1开关 / 2开关 / 3LED / 4LED', note:'康力/嘉捷/西子/帝奥/德奥/永日/三菱/富士精工' },
  { code:'B4', pins:4, sig:[3,4], desc:'1LED / 2LED / 3开关 / 4开关', note:'恒达富士/通力' },
  { code:'C4', pins:4, sig:[1,3], desc:'1开关 / 2LED / 3开关 / 4LED', note:'奥立达' },
  { code:'D4', pins:4, sig:[2,4], desc:'1LED+ / 2开关 / 3LED / 4开关', note:'日立' },
  { code:'E5', pins:5, sig:[1,4], desc:'1共阳(开关) / 2背光 / 3悬空 / 4开关 / 5LED-', note:'三菱菱云' },
  { code:'F3', pins:3, sig:[1,3], desc:'1开关 / 2LED- / 3共阳(开关)', note:'三菱' },
  { code:'G4', pins:4, sig:[2,4], desc:'1短接(空) / 2公共端(开关) / 3LED / 4开关', note:'奥的斯三线四针' },
  { code:'H4', pins:4, sig:[1,4], desc:'1公阳(开关) / 2背光 / 3LED- / 4开关', note:'奥的斯四线四针' },
  { code:'I3', pins:3, sig:[1,2], desc:'1共阴(开关) / 2开关 / 3LED+', note:'迅达' }
];

function getActiveConnector() {
  if (state.connectorKey === 'NONE') {
    const pins = Math.min(8, Math.max(2, Number(state.customPins) || 4));
    return { key:'NONE', name:'未知连接器', pitch:'?', pins, isUnknown:true };
  }
  return CONNECTORS.find(c => c.key === state.connectorKey) || null;
}

function matchPinoutClasses(pins, sel0) {
  const sig1 = (sel0 || []).map(i => i + 1).sort((a, b) => a - b);
  if (!sig1.length) return [];
  return PINOUT_CLASSES.filter(pc =>
    pc.pins === pins &&
    pc.sig.length === sig1.length &&
    pc.sig.every((v, idx) => v === sig1[idx])
  );
}

/* ---------- Step 2: 连接器选择 ---------- */
function connectorCard(c) {
  const h = HARNESS.find(x => x.key === c.key);
  const colors = h ? h.colors : new Array(c.pins).fill('空');
  const sel = state.connectorKey === c.key ? ' selected' : '';
  const brandTags = brandsForConnector(c.key).map(name => `<span class="tag-brand">${name}</span>`).join('');
  return `<div class="connector-card${sel}" data-key="${c.key}">
    <div class="card-gender">
      <div class="gender-view"><div class="gender-label">${_t('photoLabel')}</div>${femaleConnectorView(c, colors)}</div>
      <div class="gender-view"><div class="gender-label">${_t('model3dLabel')}</div>${maleConnectorView(c, {height:112})}</div>
    </div>
    <div class="card-meta">
      <div class="card-name">${c.name}</div>
      <div class="card-tags"><span>${c.pitch}</span><span>${c.pins}P</span>${brandTags}</div>
      <div class="card-desc">${window.tConnDesc ? window.tConnDesc(c) : c.desc}</div>
      <div class="card-brand">${_t('fitHarness')}${HARNESS.filter(x=>x.key===c.key).map(x=>'#'+x.id).join(' / ')}</div>
    </div>
  </div>`;
}

function renderConnectorGrid() {
  const commonKeys = commonConnectorKeys();
  const commonSection = $('#commonSection');
  const commonGrid = $('#commonGrid');
  const otherSection = $('#otherSection');
  const noneNotice = $('#nonePhotoNotice');

  if (commonKeys.length) {
    commonSection.hidden = false;
    const commonList = commonKeys.map(k => CONNECTORS.find(c => c.key === k)).filter(Boolean);
    const toggleCard = `<div class="connector-card action-card" id="toggleOtherConnCard">
      <div class="action-card-icon">${state.showOtherConnectors ? '▲' : '＋'}</div>
      <div class="action-card-title">${state.showOtherConnectors ? _tf('otherConnHide') : _tf('otherConnTitle')}</div>
      <div class="action-card-desc">${_tf('otherConnDesc')}</div>
    </div>`;
    commonGrid.innerHTML = commonList.map(connectorCard).join('') + toggleCard;
    if (otherSection) otherSection.hidden = !state.showOtherConnectors;
    $('#otherLabel').textContent = _t('otherLabelMore');
    const curBrand = state.brands.find(x => x.id === state.brandId);
    const brandLabel = (curBrand && window.formatBrandName) ? window.formatBrandName(curBrand) : state.brandName;
    $('#connectorHint').textContent = _t('s2HintBrand', { brand: brandLabel });
    const tg = $('#toggleOtherConnCard');
    if (tg) tg.addEventListener('click', () => {
      state.showOtherConnectors = !state.showOtherConnectors;
      renderConnectorGrid();
      saveDraftSoon();
      if (state.showOtherConnectors && otherSection) {
        otherSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  } else {
    commonSection.hidden = true;
    if (otherSection) otherSection.hidden = false;
    $('#otherLabel').textContent = state.brandId ? _t('otherLabelMore') : _t('otherLabelAll');
    $('#connectorHint').textContent = _t('s2HintDefault');
  }

  const list = CONNECTORS.filter(c => {
    if (commonKeys.length && commonKeys.includes(c.key)) return false;
    if (state.filterPins !== 'all' && c.pins !== +state.filterPins) return false;
    if (state.filterPitch !== 'all' && Math.abs(parseFloat(c.pitch) - parseFloat(state.filterPitch)) > 0.001) return false;
    return true;
  });
  const noneSel = state.connectorKey === 'NONE' ? ' selected' : '';
  const noneCard = `<div class="connector-card action-card none-card${noneSel}" data-key="NONE">
    <div class="action-card-icon">📷</div>
    <div class="action-card-title">${_tf('noneConnTitle')}</div>
    <div class="action-card-desc">${_tf('noneConnDesc')}</div>
  </div>`;
  $('#connectorGrid').innerHTML = (list.length ? list.map(connectorCard).join('') : `<p class="muted" style="padding:20px">${_t('emptyFilter')}</p>`) + noneCard;

  if (noneNotice) {
    noneNotice.hidden = state.connectorKey !== 'NONE';
    noneNotice.textContent = _tf('noneNotice');
  }

  $$('.connector-card').forEach(el => {
    if (!el.dataset.key) return;
    el.addEventListener('click', () => {
      const scopeId = el.parentElement ? el.parentElement.id : '';
      selectConnector(el.dataset.key, scopeId);
    });
  });

  const to3 = $('#toStep3');
  to3.disabled = !state.connectorKey;
  to3.textContent = state.connectorKey === 'NONE' ? _tf('toStep3None') : _t('toStep3');
}

function getHarnessSignalPins(h) {
  // 优先读取显式声明的 signalPins（1-based 编号），否则从线色中提取信号线位置（兼容未来非黄/红配色线束）
  if (Array.isArray(h.signalPins) && h.signalPins.length) {
    return h.signalPins.map(p => p - 1).filter(i => i >= 0);
  }
  const byColor = h.colors.map((c, i) => SIGNAL_COLORS.includes(c) ? i : -1).filter(i => i >= 0);
  if (byColor.length) return byColor;
  // 若未标记颜色，则退化为所有非空针脚
  return h.colors.map((c, i) => c && c !== '空' ? i : -1).filter(i => i >= 0);
}

function selectConnector(key, scopeId) {
  const prevKey = state.connectorKey;
  state.connectorKey = key;
  state.noPinoutCheck = false;
  if (key === 'NONE') {
    state.pinColors = [];
    state.signalPins = [];
    if (typeof Card3D !== 'undefined') Card3D.stop();
    // 仅切换选中态，不重建 DOM（避免 iPhone 图片重新解码闪白）
    updateSelectedCard();
    saveDraftSoon();
    return;
  }
  const conn = CONNECTORS.find(c => c.key === key);
  const first = HARNESS.find(h => h.key === key);
  state.pinColors = first ? first.colors.slice() : new Array(conn.pins).fill('空');
  state.signalPins = [];
  $('#toStep3').disabled = false;
  // 只切换 class，不重建网格：避免图片元素销毁重建导致闪白
  updateSelectedCard();
  // 若切换到不同连接器，重启 3D 自转
  if (prevKey !== key) {
    const scope = scopeId ? document.getElementById(scopeId) : document;
    const card = (scope && scope.querySelector(`.connector-card.selected[data-key="${key}"]`))
      || document.querySelector(`.connector-card.selected[data-key="${key}"]`);
    if (card) {
      const wrap = card.querySelector('.real-3d-wrap');
      const startCard = () => {
        if (wrap && typeof Card3D !== 'undefined') Card3D.start(wrap, key);
      };
      if (typeof Card3D === 'undefined' && window.load3D) {
        window.load3D().then(startCard);
      } else {
        startCard();
      }
    }
  }
  saveDraftSoon();
}

// 仅更新选中样式，不触碰图片 DOM
function updateSelectedCard() {
  $$('.connector-card').forEach(el => {
    el.classList.toggle('selected', el.dataset.key === state.connectorKey);
  });
  $$('.none-card').forEach(el => {
    el.classList.toggle('selected', state.connectorKey === 'NONE');
  });
}

/* ---------- Step 3: 标记两个开关信号引脚（与万用表蜂鸣测试一致） ---------- */
function renderPinEditor() {
  const conn = getActiveConnector();
  if (!conn) return;
  const pins = conn.pins;
  if (!Array.isArray(state.signalPins)) state.signalPins = [];
  // 清理越界的信号脚编号
  state.signalPins = state.signalPins.filter(i => i >= 0 && i < pins);
  const allForConn = conn.isUnknown ? [] : HARNESS.filter(h => h.key === state.connectorKey);
  const cap = (allForConn.length === 1 && getHarnessSignalPins(allForConn[0]).length === 1) ? 1 : 2;
  const sigSet = new Set(state.signalPins);

  const orientBanner = `<div class="pin-orient-rule">${_t('pinOrientRule')}</div>`;

  const pinCountCtrl = conn.isUnknown ? `<div class="unknown-pin-ctrl">
    <div class="upc-label">${_t('upcPinCountLabel')}</div>
    <div class="upc-btns">
      ${[2,3,4,5,6,8].map(n => `<button type="button" class="pin-count-btn${pins===n?' active':''}" data-pcount="${n}">${n}P</button>`).join('')}
    </div>
  </div>` : '';

  if (!conn.isUnknown) state.noPinoutCheck = false;
  const noConnCheck = conn.isUnknown ? `<label class="no-pinout-box${state.noPinoutCheck ? ' checked' : ''}">
    <input type="checkbox" id="noPinoutCheck" ${state.noPinoutCheck ? 'checked' : ''}>
    <span>${_t('noPinoutCheckLabel')}</span>
  </label>` : '';

  const pinBtnsWrap = `<div class="${state.noPinoutCheck ? 'pin-disabled' : ''}">${pinCountCtrl}<div class="pin-row">${Array.from({ length: pins }, (_, i) => {
    const on = sigSet.has(i);
    return `<div class="pin-item">
      <div class="pin-label">${_t('pinLabel')} ${i+1}</div>
      <button type="button" class="pin-sig-btn ${on ? 'active' : ''}" data-pin="${i}" ${state.noPinoutCheck ? 'disabled' : ''}>
        <span class="pin-sig-dot"></span>
        <span>${on ? _t('sigMarkOn') : _t('sigMarkOff')}</span>
      </button>
    </div>`;
  }).join('')}</div></div>`;

  $('#pinEditor').innerHTML = `${orientBanner}${noConnCheck}${pinBtnsWrap}`;

  const ncb = $('#noPinoutCheck');
  if (ncb) ncb.addEventListener('change', () => {
    state.noPinoutCheck = ncb.checked;
    if (ncb.checked) state.signalPins = [];
    renderPinEditor();
    saveDraftSoon();
  });

  $$('.pin-count-btn', $('#pinEditor')).forEach(btn => btn.addEventListener('click', () => {
    state.customPins = +btn.dataset.pcount;
    state.signalPins = state.signalPins.filter(i => i < state.customPins);
    state.pinColors = new Array(state.customPins).fill('空');
    renderPinEditor();
    saveDraftSoon();
  }));

  $$('.pin-sig-btn', $('#pinEditor')).forEach(btn => btn.addEventListener('click', () => {
    const i = +btn.dataset.pin;
    const pos = state.signalPins.indexOf(i);
    if (pos >= 0) {
      state.signalPins.splice(pos, 1);
    } else {
      if (state.signalPins.length >= cap) state.signalPins.shift();
      state.signalPins.push(i);
      state.signalPins.sort((a, b) => a - b);
    }
    renderPinEditor();
    updatePinPreview();
    saveDraftSoon();
  }));
  updatePinPreview();
}

function updatePinPreview() {
  const conn = getActiveConnector();
  if (!conn) return;
  const sel = (state.signalPins || []).slice().sort((a, b) => a - b);
  const sigDisplay = sel.length ? sel.map(i => `P${i+1}`).join(' / ') : '—';
  const previewColors = conn.isUnknown
    ? Array.from({ length: conn.pins }, (_, i) => sel[0] === i ? '白' : (sel[1] === i ? '黄' : '空'))
    : state.pinColors;
  $('#pinPreview').innerHTML = `
    <div class="preview-title">${_t('previewTitle')} (${conn.pins}P)</div>
    ${connectorSVG(conn, previewColors, { signalPins: sel })}
    <div class="pin-summary">${_t('sigSelectedLabel')}${sigDisplay}</div>`;

  const hint = $('#matchHint');
  if (state.noPinoutCheck) {
    hint.innerHTML = `<div class="hint ok">✓ 已勾选「按钮无连接器」，无需标出开关信号脚；请直接进入下一步并上传两张清晰的按钮照片，交由工程人员人工核对。</div>`;
    $('#toStep4').disabled = false;
    return;
  }
  if (sel.length === 0) {
    hint.innerHTML = `<div class="hint warn">${_t('sigPickHint')}</div>`;
    $('#toStep4').disabled = true;
    return;
  }

  if (conn.isUnknown) {
    const matchedClasses = matchPinoutClasses(conn.pins, sel);
    if (matchedClasses.length) {
      const clsStr = matchedClasses.map(c => `<b>${c.code}</b>（${c.desc} · 常见：${c.note}）`).join('；');
      hint.innerHTML = `<div class="hint ok">${_t('hintClassifiedOk', { cls: clsStr, pins: conn.pins, sig: sigDisplay })}</div>`;
    } else {
      hint.innerHTML = `<div class="hint warn">${_t('hintUnclassifiedWarn', { pins: conn.pins, sig: sigDisplay })}</div>`;
    }
    $('#toStep4').disabled = false;
    return;
  }

  const matches = findMatches();
  const sep = (window.__SURVEY_LANG__ && window.__SURVEY_LANG__.startsWith('zh')) ? '、' : ', ';
  if (matches.exact.length) {
    hint.innerHTML = `<div class="hint ok">${_t('matchExact', { n: matches.exact.length })}${matches.exact.map(h=>'#'+h.id+' '+h.code).join(sep)}</div>`;
    // 同步首个精确匹配线束的线色供报告存档
    state.pinColors = matches.exact[0].colors.slice();
    $('#toStep4').disabled = false;
  } else if (matches.close.length) {
    const pinsStr = sel.map(i => `P${i+1}`).join(' / ');
    const customMsg = window.tCustom ? window.tCustom('step3Hint', { pins: pinsStr }) : _t('matchClose', { n: matches.close.length, list: pinsStr });
    hint.innerHTML = `<div class="hint warn">${customMsg}</div>`;
    $('#toStep4').disabled = false;
  } else {
    hint.innerHTML = `<div class="hint err">${_t('matchErr')}</div>`;
    $('#toStep4').disabled = true;
  }
}

function findMatches() {
  const key = state.connectorKey;
  const all = HARNESS.filter(h => h.key === key);
  const commonIds = commonConnectorKeys().length ? (state.brands.find(b=>b.id===state.brandId)?.commonHarnesses||[]) : [];
  all.sort((a,b) => (commonIds.includes(b.id)?1:0) - (commonIds.includes(a.id)?1:0));
  const sel = (state.signalPins || []).slice().sort((a, b) => a - b);
  // 严格匹配开关信号脚集合（白/黄 对应继电器干接点，与选择顺序无关）
  const exact = all.filter(h => {
    const sp = getHarnessSignalPins(h).sort((a, b) => a - b);
    if (!sel.length || !sp.length) return false;
    return sp.length === sel.length && sp.every((p, i) => p === sel[i]);
  });
  return { exact, close: all };
}

/* 计算从现有线束数组 baseColors 变为 targetColors 所需的最少退针/对调步骤 */
function computePinSteps(baseColors, targetColors) {
  const arr = baseColors.slice();
  const steps = [];
  const n = targetColors.length;
  for (let i = 0; i < n; i++) {
    if (arr[i] === targetColors[i]) continue;
    // 先找后面需要交换的配对位置（一次性对调）
    let j = -1;
    for (let k = i + 1; k < n; k++) {
      if (arr[k] === targetColors[i] && arr[i] === targetColors[k]) { j = k; break; }
    }
    if (j >= 0) {
      steps.push({ type: 'swap', a: i + 1, ca: arr[i], b: j + 1, cb: arr[j] });
      const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
      continue;
    }
    // 次优：找目标颜色当前所在位置，将其对调过来
    let m = -1;
    for (let k = i + 1; k < n; k++) {
      if (arr[k] === targetColors[i] && arr[k] !== targetColors[k]) { m = k; break; }
    }
    if (m >= 0) {
      if (arr[i] === '空') {
        steps.push({ type: 'move', a: m + 1, ca: arr[m], b: i + 1 });
      } else {
        steps.push({ type: 'swap', a: i + 1, ca: arr[i], b: m + 1, cb: arr[m] });
      }
      const tmp = arr[i]; arr[i] = arr[m]; arr[m] = tmp;
    } else {
      steps.push({ type: 'replace', a: i + 1, ca: arr[i], cb: targetColors[i] });
      arr[i] = targetColors[i];
    }
  }
  return steps;
}

/* 根据实测信号脚自动生成定制线序方案（并自动寻找库内改动最少的底线束） */
function buildCustomHarness(conn, sel) {
  const pins = conn.pins;
  const sigSorted = (sel || []).slice().sort((a, b) => a - b);
  const restPins = [];
  for (let i = 0; i < pins; i++) {
    if (!sigSorted.includes(i)) restPins.push(i);
  }

  // 生成候选配色：
  //   白/黄 = 开关信号（继电器干接点，无极性可互换）
  //   红    = 梯控内部串接光耦检测 LED 亮灭（仅 1 个灯脚时必选红线，黑线可悬空）
  //   黑    = 梯控内部直通线（4 线制接另一端灯线，3 线制可空）
  // 当为「无对应连接器」且 PIN 数 > 4 时，不擅自将红/黑灯线连回，仅连接实测的白/黄开关信号脚，其余留待结合现场照片核对
  const ledNeedsPhotoCheck = !!(conn.isUnknown && pins > 4);
  const sigPerms = sigSorted.length >= 2 ? [['白', '黄'], ['黄', '白']] : (sigSorted.length === 1 ? [['白'], ['黄']] : [[]]);
  const restPerms = ledNeedsPhotoCheck
    ? [[]]
    : (restPins.length >= 2 ? [['红', '黑'], ['黑', '红']] : (restPins.length === 1 ? [['红']] : [[]]));

  const candidates = [];
  sigPerms.forEach(sp => {
    restPerms.forEach(rp => {
      const c = new Array(pins).fill('空');
      sigSorted.forEach((p, idx) => { c[p] = sp[idx] || '空'; });
      restPins.forEach((p, idx) => { if (rp[idx]) c[p] = rp[idx]; });
      candidates.push(c);
    });
  });

  // 寻找库内同连接器中改动步数最少的一条底线束
  const sameConn = HARNESS.filter(h => h.key === conn.key);
  let bestColors = candidates[0] || new Array(pins).fill('空');
  let bestRework = null;
  let bestCost = Infinity;

  sameConn.forEach(h => {
    candidates.forEach(cand => {
      const steps = computePinSteps(h.colors, cand);
      // 优先选择纯退针/对调方案（replace 需要补压新线，权重更高）
      const cost = steps.reduce((sum, s) => sum + (s.type === 'replace' ? 3 : 1), 0);
      if (cost < bestCost) {
        bestCost = cost;
        bestRework = { base: h, steps };
        bestColors = cand;
      }
    });
  });

  // 根据最终配色反推出 P1 -> P2/P3 映射（P1 固定不可调：1/5=白, 2/6=黄, 3/7=黑, 4/8=红）
  const p1ColorToPin = { '白': 1, '黄': 2, '黑': 3, '红': 4 };
  const map = { 1: null, 2: null, 3: null, 4: null };
  const ledPins = [];
  bestColors.forEach((col, idx) => {
    if (p1ColorToPin[col]) map[p1ColorToPin[col]] = idx + 1;
    if (typeof LED_COLORS !== 'undefined' && LED_COLORS.includes(col)) ledPins.push(idx + 1);
  });

  const suffix = window.tCustom ? window.tCustom('titleSuffix') : 'Custom Pinout';
  return {
    id: 'CUSTOM',
    isCustom: true,
    code: `${conn.name} · ${suffix}`,
    key: conn.key,
    colors: bestColors,
    signalPins: sigSorted.map(i => i + 1),
    ledPins,
    ledNeedsPhotoCheck,
    map,
    rework: bestRework,
    note: window.tCustom ? window.tCustom('prodNote') : 'Please crimp P2 & P3 identically per this fixed-P1 map.'
  };
}

function renderReworkBox(rework) {
  if (!rework || !rework.base) return '';
  const tc = c => (window.tColor ? window.tColor(c) : c);
  const tcu = (k, vars) => (window.tCustom ? window.tCustom(k, vars) : k);
  const base = rework.base;
  const stepsHTML = rework.steps.map((s, idx) => {
    let txt = '';
    if (s.type === 'swap') {
      txt = tcu('reworkSwap', { a: s.a, ca: tc(s.ca), b: s.b, cb: tc(s.cb) });
    } else if (s.type === 'move') {
      txt = tcu('reworkMove', { a: s.a, ca: tc(s.ca), b: s.b });
    } else {
      txt = tcu('reworkReplace', { a: s.a, ca: tc(s.ca), cb: tc(s.cb) });
    }
    return `<div class="rw-step"><span class="rw-num">${idx + 1}</span><span>${txt}</span></div>`;
  }).join('');

  return `<div class="rework-box">
    <div class="rework-head">
      <div class="rework-title">${tcu('reworkTitle')}</div>
      <span class="rework-badge">${tcu('reworkSwapCount', { n: rework.steps.length })}</span>
    </div>
    <div class="rework-base">
      ${tcu('reworkBase')}<b>#${base.id} ${base.code}</b>
      <span class="rework-base-pins">(${base.colors.map((c, i) => `${i + 1}:${tc(c)}`).join(' · ')})</span>
    </div>
    <div class="rework-steps">${stepsHTML}</div>
    <div class="rework-note">${tcu('reworkNote')}</div>
  </div>`;
}

/* ---------- Step 4: 结果 + 双图必传 + 报告提交 ---------- */
function renderPhotoUploader() {
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  set('puTitle', _tf('photoReqTitle'));
  set('puLead', _tf('photoReqLead'));
  set('puSlot1Title', _tf('slot1Title'));
  set('puSlot1Hint', _tf('slot1Hint'));
  set('puSlot2Title', _tf('slot2Title'));
  set('puSlot2Hint', _tf('slot2Hint'));

  let count = 0;
  [1, 2].forEach(slot => {
    const p = state.photos && state.photos[slot];
    const box = $('#puSlot' + slot);
    const prev = $('#puPrev' + slot);
    const del = $('#puDel' + slot);
    const btnTxt = $('#puBtn' + slot);
    if (p && p.url) {
      count++;
      if (box) box.classList.add('done');
      if (prev) prev.innerHTML = `<img src="${escapeAttr(p.url)}" alt="photo-${slot}" onclick="window.open('${escapeAttr(p.url)}','_blank')">`;
      if (del) { del.hidden = false; del.textContent = _tf('delPhotoBtn'); }
      if (btnTxt) btnTxt.textContent = _tf('reuploadBtn');
    } else {
      if (box) box.classList.remove('done');
      if (prev) prev.innerHTML = '📷';
      if (del) del.hidden = true;
      if (btnTxt) btnTxt.textContent = _tf('uploadBtn');
    }
  });
  const st = $('#puStatus');
  if (st) {
    if (count >= 2) {
      st.className = 'pu-status ok';
      st.textContent = _tf('photoReady');
    } else {
      st.className = 'pu-status';
      st.textContent = _tf('photoNeedBoth', { n: count });
    }
  }
  const subBtn = $('#submitReport');
  if (subBtn) subBtn.disabled = !state.apiOK || count < 2;
}

function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type || '')) {
      reject(new Error(_tf('photoErrFmt')));
      return;
    }
    // 原始文件过大时提前拒绝，避免内存暴涨
    if (file.size > 25 * 1024 * 1024) {
      reject(new Error('图片过大（超过 25MB），请重新拍摄或选择更小的图片'));
      return;
    }
    // 用 blob URL 而非 FileReader：省内存，且 iOS Safari 能解码 HEIC
    const objUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => { URL.revokeObjectURL(objUrl); reject(new Error('解析图片失败，请在相册中将 HEIC 转为 JPEG 后重试')); };
    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      // 自适应压缩：多级质量+尺寸组合，直到低于目标大小（目标 100KB 以内）
      const TARGET = 100 * 1024;
      const attempts = [
        { edge: 1600, q: 0.82 },
        { edge: 1600, q: 0.70 },
        { edge: 1400, q: 0.68 },
        { edge: 1200, q: 0.62 },
        { edge: 1000, q: 0.55 },
        { edge: 800,  q: 0.50 },
        { edge: 900,  q: 0.45 },
        { edge: 800,  q: 0.40 },
        { edge: 700,  q: 0.36 },
        { edge: 640,  q: 0.34 },
        { edge: 560,  q: 0.32 },
        { edge: 480,  q: 0.30 },
        { edge: 400,  q: 0.30 }
      ];
      let best = null;
      for (const a of attempts) {
        let w = img.width, h = img.height;
        const maxEdge = a.edge;
        if (w > maxEdge || h > maxEdge) {
          if (w >= h) { h = Math.round(h * maxEdge / w); w = maxEdge; }
          else { w = Math.round(w * maxEdge / h); h = maxEdge; }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';           // 透明背景填白，避免转 JPEG 变黑
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', a.q);
        const bytes = Math.round(dataUrl.length * 0.75);
        if (!best || bytes < best.bytes) best = { dataUrl, bytes, w, h };
        if (bytes <= TARGET) break;          // 已满足，停止降级
      }
      // 保底：即使全超限也返回最小的一档（通常已 < 500KB）
      resolve(best.dataUrl);
    };
    img.src = objUrl;
  });
}

async function handlePhotoUpload(slot, file) {
  if (!file) return;
  const prev = $('#puPrev' + slot);
  const st = $('#puStatus');
  // 上传 loading 遮罩：旋转动画 + 文案
  if (prev) {
    prev.innerHTML = '<div class="pu-loading"><span class="spinner dark"></span>' + _tf('uploading') + '</div>';
  }
  try {
    const dataUrl = await compressImageFile(file);
    if (!state.apiOK) {
      state.photos[slot] = { id: 'local_' + slot, url: dataUrl, slot, name: file.name };
    } else {
      const res = await api('/api/user/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slot, name: file.name, dataUrl })
      });
      state.photos[slot] = res.photo;
    }
    renderPhotoUploader();
    saveDraftSoon();
  } catch (e) {
    if (st) { st.className = 'pu-status'; st.textContent = '✗ ' + e.message; }
    renderPhotoUploader();
  }
}

function renderResult() {
  const area = $('#resultArea');
  if (state.noPinoutCheck) {
    area.innerHTML = `<div class="unknown-result-card">
      <div class="result-head">
        <div><span class="badge custom">${_tf('noneResultBadge')}</span><h3>按钮无连接器 · 跳过线序（需人工核对）</h3></div>
      </div>
      <div class="unknown-result-body">您已勾选「按钮无连接器」，无需填写 PIN 数或开关脚。请在下方上传两张清晰的按钮正背面/接线照片并提交报告，我们将人工为您核对方案。</div>
    </div>`;
    $('#rpHarness').innerHTML = `<option value="NO_CONNECTOR">按钮无连接器 · 人工核对</option>`;
    $('#submitMsg').textContent = state.apiOK ? '' : _t('rpOffline');
    renderPhotoUploader();
    return;
  }
  if (state.connectorKey === 'NONE') {
    const uConn = getActiveConnector();
    const sel = (state.signalPins || []).slice().sort((a, b) => a - b);
    const customH = buildCustomHarness(uConn, sel);
    const sketchHTML = (typeof buildHarnessSketchSVG === 'function')
      ? `<div class="sketch-wrap"><div class="preview-title">${_tf('sketchSimpleTitle')}</div>${buildHarnessSketchSVG(uConn, customH)}</div>`
      : '';
    area.innerHTML = `<div class="unknown-result-card">
      <div class="result-head">
        <div><span class="badge custom">${_tf('noneResultBadge')}</span><h3>${_tf('noneResultTitle')} (${uConn.pins}P)</h3></div>
      </div>
      ${sketchHTML}
      <div class="unknown-result-body">${_tf('noneResultDesc')}</div>
    </div>`;
    $('#rpHarness').innerHTML = `<option value="UNKNOWN">${_tf('noneConnTitle')} · ${uConn.pins}P (${sel.map(i=>'P'+(i+1)).join('/') || '—'})</option>`;
    $('#submitMsg').textContent = state.apiOK ? '' : _t('rpOffline');
    renderPhotoUploader();
    return;
  }
  const { exact } = findMatches();
  const connNow = CONNECTORS.find(c => c.key === state.connectorKey);
  const sel = (state.signalPins || []).slice().sort((a, b) => a - b);
  const list = exact.length ? exact : (connNow ? [buildCustomHarness(connNow, sel)] : []);
  area.innerHTML = list.map(h => {
    const conn = CONNECTORS.find(c=>c.key===h.key);
    const badgeText = h.isCustom ? (window.tCustom ? window.tCustom('badge') : 'CUSTOM') : ('#'+h.id);
    const sketchHTML = (typeof buildHarnessSketchSVG === 'function')
      ? `<div class="sketch-wrap"><div class="preview-title">${_tf('sketchSimpleTitle')}</div>${buildHarnessSketchSVG(conn, h)}</div>`
      : '';
    const matchDesc = h.isCustom
      ? (window.tCustom ? window.tCustom('notice') : '')
      : _tf('matchedMsg', { code: h.code });
    return `<div class="result-card${h.isCustom ? ' custom' : ''}">
      <div class="result-head">
        <div><span class="badge${h.isCustom ? ' custom' : ''}">${badgeText}</span><h3>${h.code}</h3><span class="muted">${conn.name} · ${conn.pitch} · ${conn.pins}P</span></div>
        <div class="result-3d">
          <div class="gender-view"><div class="gender-label">${_t('photoLabel')}</div>${femaleConnectorView(conn, h.colors)}</div>
          <div class="gender-view"><div class="gender-label">${_t('model3dLabel')}</div>${maleConnectorView(conn, {height:100})}</div>
        </div>
      </div>
      ${sketchHTML}
      <div class="custom-notice" style="background:${h.isCustom?'#fffbeb':'#f0fdf4'};border-color:${h.isCustom?'#fde68a':'#bbf7d0'};color:${h.isCustom?'#92400e':'#166534'}">
        <span>${matchDesc}</span>
      </div>
    </div>`;
  }).join('');
  // 报告下拉
  $('#rpHarness').innerHTML = list.map(h => h.isCustom
    ? `<option value="CUSTOM">${window.tCustom ? window.tCustom('optLabel') : 'CUSTOM'} · ${connNow.name} (${sel.map(i=>'P'+(i+1)).join('/')})</option>`
    : `<option value="${h.id}">#${h.id} ${h.code}</option>`
  ).join('');
  $('#submitMsg').textContent = state.apiOK ? '' : _t('rpOffline');
  renderPhotoUploader();
}

async function submitReport() {
  if (submitting) return;                       // 防重复点击
  const photosArr = [state.photos[1], state.photos[2]].filter(p => p && p.url);
  if (photosArr.length < 2) {
    $('#submitMsg').innerHTML = `<span style="color:#b45309">${_tf('photoNeedBoth', { n: photosArr.length })}</span>`;
    return;
  }
  const cName = $('#rpName').value.trim();
  const cPhone = $('#rpPhone').value.trim();
  const cCompany = $('#rpCompany').value.trim();
  if (!cName || !cPhone || !cCompany) {
    $('#submitMsg').innerHTML = `<span style="color:#b91c1c">${_tf('contactRequiredErr')}</span>`;
    if (!cName) $('#rpName').focus();
    else if (!cPhone) $('#rpPhone').focus();
    else $('#rpCompany').focus();
    return;
  }
  // 校验通过后才进入 loading 状态
  submitting = true;
  const submitBtn = $('#submitReport');
  const originalHTML = submitBtn ? submitBtn.innerHTML : '';
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.classList.add('loading');
    submitBtn.innerHTML = '<span class="spinner"></span>' + _tf('submitLoading');
  }
  const isNoConn = !!state.noPinoutCheck;
  const isUnknown = !isNoConn && state.connectorKey === 'NONE';
  const { exact } = (isUnknown || isNoConn) ? { exact: [] } : findMatches();
  const conn = isNoConn ? null : (isUnknown ? getActiveConnector() : CONNECTORS.find(c => c.key === state.connectorKey));
  const sel = isNoConn ? [] : (state.signalPins || []).slice().sort((a, b) => a - b);
  const isCustom = !isNoConn && !isUnknown && !exact.length;
  const customH = (isCustom || isUnknown) && conn ? buildCustomHarness(conn, sel) : null;
  const pinoutClasses = isUnknown && conn ? matchPinoutClasses(conn.pins, sel).map(c => c.code) : [];
  const payload = {
    userAccount: state.userAccount || '',
    brand: state.brandName || '',
    connectorKey: isNoConn ? 'NO_CONNECTOR' : state.connectorKey,
    connectorName: isNoConn ? '按钮无连接器' : (isUnknown ? `${_tf('noneConnTitle')} (${conn.pins}P)` : (conn ? conn.name : '')),
    pinColors: customH ? customH.colors : (isNoConn ? [] : state.pinColors.slice()),
    matchedHarness: (isNoConn || isUnknown || isCustom) ? [] : exact.map(h => h.id),
    selectedHarness: isNoConn ? 'NO_CONNECTOR' : (isUnknown ? 'UNKNOWN' : (isCustom ? 'CUSTOM' : (+$('#rpHarness').value || null))),
    customPinout: isNoConn ? { noConnector: true } : (customH ? {
      pins: conn.pins,
      pinoutClasses,
      signalPins: customH.signalPins,
      ledPins: customH.ledPins || [],
      ledNeedsPhotoCheck: !!customH.ledNeedsPhotoCheck,
      colors: customH.colors,
      map: customH.map,
      rework: customH.rework ? {
        baseId: customH.rework.base ? customH.rework.base.id : null,
        baseCode: customH.rework.base ? customH.rework.base.code : '',
        baseColors: customH.rework.base ? customH.rework.base.colors : [],
        steps: customH.rework.steps || []
      } : null
    } : null),
    photos: photosArr,
    contact: {
      name: cName,
      phone: cPhone,
      company: cCompany,
      project: cCompany,
      note: $('#rpNote').value.trim()
    }
  };
  try {
    const res = await api('/api/reports', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload) });
    $('#submitMsg').innerHTML = `<span style="color:var(--green)">${_t('rpOk', { id: res.id })}</span>`;
    if (submitBtn) { submitBtn.classList.remove('loading'); submitBtn.textContent = _tf('submitDone'); submitBtn.disabled = true; }
    if (res.report) state.history.unshift(res.report);
    // 清空当前草稿（保留已提交的历史记录）
    state.photos = { 1: null, 2: null };
    clearLocalDraft();
    renderDraftBanner(false);
    renderPhotoUploader();
  } catch (e) {
    $('#submitMsg').innerHTML = `<span style="color:#b91c1c">${_t('rpFail')}${e.message}</span>`;
    submitting = false;
    if (submitBtn) { submitBtn.disabled = false; submitBtn.classList.remove('loading'); submitBtn.innerHTML = originalHTML; }
  }
}

/* ---------- Gallery ---------- */
function renderGallery() {
  $('#galleryGrid').innerHTML = CONNECTORS.map(c => {
    const list = HARNESS.filter(h=>h.key===c.key);
    const colors = list[0].colors;
    return `<div class="gallery-card ${state.connectorKey===c.key?'active':''}" data-key="${c.key}">
      <div class="gc-head"><b>${c.name}</b><span>${c.pitch} · ${c.pins}P</span></div>
      <div class="gc-gender">
        <div class="gender-view"><div class="gender-label">${_t('photoLabel')}</div>${femaleConnectorView(c, colors)}</div>
        <div class="gender-view"><div class="gender-label">${_t('model3dLabel')}</div>${maleConnectorView(c, {height:112})}</div>
      </div>
      <div class="gc-info">
        <div>${_t('galHarness')}${list.map(h=>'<span class="tag">'+h.code+'</span>').join(' ')}</div>
        <div>${_t('galOrder')}${colors.map(col=>window.tColor?window.tColor(col):col).join(' / ')}</div>
        <div class="card-tags">${brandsForConnector(c.key).map(n=>`<span class="tag-brand">${n}</span>`).join('')}</div>
      </div>
      <button class="btn small ghost pick-btn" data-key="${c.key}">${_t('pickBtn')}</button>
    </div>`;
  }).join('');

  $$('.pick-btn').forEach(btn => btn.addEventListener('click', () => {
    selectConnector(btn.dataset.key);
    showView('wizard');
    goStep(2);
  }));

  $$('.gallery-card').forEach(card => card.addEventListener('click', e => {
    if (!$('#compareMode').checked) return;
    if (e.target.closest('.pick-btn')) return;
    const key = card.dataset.key;
    const idx = state.compareSelection.indexOf(key);
    if (idx >= 0) state.compareSelection.splice(idx,1);
    else if (state.compareSelection.length < 3) state.compareSelection.push(key);
    card.classList.toggle('compare-selected', state.compareSelection.includes(key));
    $('#compareCount').textContent = _t('selectedCount', { n: state.compareSelection.length });
    $('#compareBtn').disabled = state.compareSelection.length < 2;
  }));
}

function renderCompare() {
  const keys = state.compareSelection;
  if (keys.length < 2) return;
  $('#compareContent').innerHTML = `<div class="compare-grid">${keys.map(k => {
    const c = CONNECTORS.find(x=>x.key===k);
    const h = HARNESS.find(x=>x.key===k);
    return `<div class="compare-col">
      <h3>${c.name}</h3>
      <div class="gc-gender">
        <div class="gender-view"><div class="gender-label">${_t('femaleShort')}</div>${femaleConnectorView(c, h.colors)}</div>
        <div class="gender-view"><div class="gender-label">${_t('model3dLabel')}</div>${maleConnectorView(c, {height:110})}</div>
      </div>
      <table class="mini-table"><tbody>
        <tr><td>${_t('lblPitch')}</td><td>${c.pitch}</td></tr>
        <tr><td>${_t('lblPins')}</td><td>${c.pins}P</td></tr>
        <tr><td>${_t('lblType')}</td><td>${brandsForConnector(c.key).join((window.__SURVEY_LANG__ && window.__SURVEY_LANG__.startsWith('zh')) ? '、' : ', ') || '—'}</td></tr>
        <tr><td>${_t('lblOrder')}</td><td>${h.colors.map(col=>window.tColor?window.tColor(col):col).join(' / ')}</td></tr>
        <tr><td>${_t('lblHarness')}</td><td>${h.code}</td></tr>
      </tbody></table>
    </div>`;
  }).join('')}</div>`;
  $('#compareModal').hidden = false;
}

/* ---------- Database ---------- */
function renderDatabase() {
  const sv = $('#statVariants'), sc = $('#statConnectors');
  if (sv) sv.textContent = HARNESS.length;
  if (sc) sc.textContent = CONNECTORS.length;
  $('#dbBody').innerHTML = HARNESS.map(h => {
    const c = CONNECTORS.find(x=>x.key===h.key);
    const sep = (window.__SURVEY_LANG__ && window.__SURVEY_LANG__.startsWith('zh')) ? '、' : ', ';
    const sigPins = (Array.isArray(h.signalPins) && h.signalPins.length ? h.signalPins.map(p=>'P'+p) : h.colors.map((col,i)=>SIGNAL_COLORS.includes(col)?'P'+(i+1):null).filter(Boolean)).join(sep);
    const map = Object.entries(h.map).map(([a,b])=>`P1-${a}/${+a+4}→${b?'P'+b:_t('emptyVal')}`).join('　');
    return `<tr>
      <td><b>#${h.id} ${h.code}</b></td>
      <td>${c.name}</td>
      <td>${c.pins}P</td>
      <td>${h.colors.map((col,i)=>`${i+1}:${window.tColor?window.tColor(col):col}`).join('　')}</td>
      <td class="mono">${map}</td>
      <td>${sigPins||'—'}${_t('sigPairNote')}</td>
      <td><a href="${h.schematic}" target="_blank">${_t('viewDraw')}</a></td>
    </tr>`;
  }).join('');
}

/* ---------- 向导步骤切换 ---------- */
function goStep(n, skipSave=false) {
  state.currentStep = n;
  $$('.wizard-step').forEach(s => s.hidden = true);
  $('#step'+n).hidden = false;
  $$('.stepper .step').forEach(s => s.classList.toggle('active', +s.dataset.step === n));
  if (n === 2) renderConnectorGrid();
  if (n === 3) renderPinEditor();
  if (n === 4) renderResult();
  if (!skipSave) saveDraftSoon();
}

/* ---------- 视图切换：一次只显示一个板块 ---------- */
function showView(view, skipSave=false) {
  state.currentView = view;
  if (view !== 'wizard' && typeof Card3D !== 'undefined') Card3D.stop();
  if (view !== 'survey' && typeof Survey3D !== 'undefined') Survey3D.stop();
  const views = ['survey','wizard','gallery','database','guide'];
  views.forEach(v => {
    const el = document.getElementById(v);
    if (el) el.hidden = (v !== view);
  });
  // hero 只在向导视图显示
  const hero = document.getElementById('hero');
  if (hero) hero.hidden = (view !== 'wizard');
  $$('#mainNav a').forEach(a => {
    if (a.dataset.noView) return;
    a.classList.toggle('active', a.dataset.view === view);
  });
  if (view === 'survey' && typeof Survey3D !== 'undefined') {
    const player = document.getElementById('surveyPlayerCard');
    if (player && !player.hidden) Survey3D.start(onSurveyStepChange);
  }
  window.scrollTo(0, 0);
  if (!skipSave) saveDraftSoon();
}

/* ---------- 用户账号（邮箱/手机号）实时进度保存与历史记录 ---------- */
function draftStorageKey() { return 'qy_draft_' + (state.userAccount || 'anon'); }
function collectDraft() {
  return {
    view: state.currentView,
    step: state.currentStep,
    surveySeen: !!state.surveySeen,
    surveyStep: (typeof Survey3D !== 'undefined' && Survey3D.getState) ? Survey3D.getState().stepIdx : 0,
    brandId: state.brandId,
    brandName: state.brandName,
    connectorKey: state.connectorKey,
    customPins: state.customPins,
    noPinoutCheck: state.noPinoutCheck,
    showOtherConnectors: state.showOtherConnectors,
    signalPins: state.signalPins.slice(),
    photos: { 1: state.photos[1], 2: state.photos[2] },
    contact: {
      name: ($('#rpName') && $('#rpName').value) || '',
      phone: ($('#rpPhone') && $('#rpPhone').value) || '',
      company: ($('#rpCompany') && $('#rpCompany').value) || '',
      note: ($('#rpNote') && $('#rpNote').value) || ''
    },
    savedAt: new Date().toISOString()
  };
}
function clearLocalDraft() {
  try { localStorage.removeItem(draftStorageKey()); } catch (e) {}
}
function saveDraftSoon() {
  if (!state.userAccount) return;
  const draft = collectDraft();
  try { localStorage.setItem(draftStorageKey(), JSON.stringify(draft)); } catch (e) {}
  if (draftTimer) clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    if (!state.apiOK || !state.userAccount) return;
    fetch('/api/user/draft', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ draft })
    }).catch(() => {});
  }, 400);
}
function renderDraftBanner(show) {
  const b = $('#draftBanner');
  if (!b) return;
  b.hidden = !show;
  if (show) {
    $('#draftBannerText').textContent = _tf('draftRestored', { account: state.userAccount });
    $('#draftClearBtn').textContent = _tf('draftClear');
    const backBtn = $('#draftBackSurveyBtn');
    if (backBtn) backBtn.textContent = _tf('draftBackSurvey', '← 返回勘测引导');
  }
}
function applyDraft(draft) {
  if (!draft) return;
  state.surveySeen = !!draft.surveySeen;
  state.surveyStep = Number(draft.surveyStep) || 0;
  state.brandId = draft.brandId || '';
  state.brandName = draft.brandName || '';
  state.connectorKey = draft.connectorKey || null;
  state.customPins = Number(draft.customPins) || 4;
  state.noPinoutCheck = !!draft.noPinoutCheck;
  state.showOtherConnectors = !!draft.showOtherConnectors;
  state.signalPins = Array.isArray(draft.signalPins) ? draft.signalPins : [];
  state.photos = (draft.photos && typeof draft.photos === 'object') ? { 1: draft.photos[1] || null, 2: draft.photos[2] || null } : { 1: null, 2: null };
  if (draft.contact) {
    if ($('#rpName')) $('#rpName').value = draft.contact.name || '';
    if ($('#rpPhone')) $('#rpPhone').value = draft.contact.phone || '';
    if ($('#rpCompany')) $('#rpCompany').value = draft.contact.company || '';
    if ($('#rpNote')) $('#rpNote').value = draft.contact.note || '';
  }
  renderBrandSelect();
  renderConnectorGrid();
  const hasProgress = !!(draft.brandId || draft.connectorKey || (draft.step && draft.step > 1));
  if (hasProgress) {
    renderDraftBanner(true);
    // 已看过勘测指南的用户直接进入向导，避免无谓停留/加载 3D
    const v = state.surveySeen ? 'wizard' : (draft.view || 'wizard');
    showView(v, true);
    goStep(Math.min(4, Math.max(1, Number(draft.step) || 1)), true);
  }
}
function applyFlowI18n() {
  const set = (id, k) => { const el = document.getElementById(id); if (el) el.textContent = _tf(k); };
  set('entryTitle', 'entryTitle');
  set('entryLead', 'entryLead');
  const inp = $('#entryInput');
  if (inp) inp.placeholder = _tf('entryPh');
  set('entrySubmit', 'entryBtn');
  set('entryTip', 'entryTip');
  set('openHistoryBtn', 'historyBtn');
  set('switchAcctBtn', 'switchAccBtn');
  set('historyTitle', 'historyTitle');
  set('draftClearBtn', 'draftClear');
  // 切换语言时也更新已显示的草稿条（之前只在 renderDraftBanner(true) 时设置，切换语言不变）
  const db = $('#draftBanner');
  if (db && !db.hidden) {
    const t = $('#draftBannerText');
    if (t) t.textContent = _tf('draftRestored', { account: state.userAccount });
    const bb = $('#draftBackSurveyBtn');
    if (bb) bb.textContent = _tf('draftBackSurvey', '← 返回勘测引导');
  }
}
function updateAcctBar() {
  const bar = $('#userAcctBar');
  if (!bar) return;
  if (state.userAccount) {
    bar.hidden = false;
    $('#userAcctLabel').textContent = state.userAccount;
  } else {
    bar.hidden = true;
  }
}
function renderHistory() {
  const box = $('#historyList');
  if (!box) return;
  if (!state.history || !state.history.length) {
    box.innerHTML = `<p class="muted" style="padding:18px 4px">${_tf('historyEmpty')}</p>`;
    return;
  }
  box.innerHTML = state.history.map(r => {
    const done = r.status === 'processed';
    const photos = (r.photos || []).map(p => `<a href="${escapeAttr(p.url)}" target="_blank"><img src="${escapeAttr(p.url)}" alt="photo"></a>`).join('');
    return `<div class="hist-item">
      <div class="hist-top">
        <b>${escapeAttr(r.brand || '未知品牌')} · ${escapeAttr(r.connectorName || r.connectorKey || '—')}</b>
        <span class="status ${done ? 'processed' : 'new'}">${done ? _tf('statusDone') : _tf('statusNew')}</span>
      </div>
      <div class="hist-meta">
        <span>${new Date(r.createdAt).toLocaleString()}</span>
        <span>${escapeAttr(r.selectedHarness || '—')}</span>
      </div>
      ${photos ? `<div class="hist-photos">${photos}</div>` : ''}
    </div>`;
  }).join('');
}
async function openHistory() {
  if (state.apiOK && state.userAccount) {
    try {
      const me = await api('/api/user/me');
      if (me && me.identified) state.history = me.history || [];
    } catch (e) {}
  }
  renderHistory();
  $('#historyModal').hidden = false;
}
async function initUserSession() {
  applyFlowI18n();
  try {
    const me = await api('/api/user/me');
    if (me && me.identified && me.account) {
      state.userAccount = me.account.identifier;
      state.history = me.history || [];
      updateAcctBar();
      $('#entryModal').hidden = true;
      if (me.draft) applyDraft(me.draft);
      return;
    }
  } catch (e) {
    // 离线 file:// 兜底
    try {
      const savedAcc = localStorage.getItem('qy_last_account');
      if (savedAcc) {
        state.userAccount = savedAcc;
        updateAcctBar();
        $('#entryModal').hidden = true;
        const raw = localStorage.getItem(draftStorageKey());
        if (raw) applyDraft(JSON.parse(raw));
        return;
      }
    } catch (err) {}
  }
  $('#entryModal').hidden = false;
}

/* ---------- 勘测指南与多语言字幕控制 ---------- */
function getSurveyText() {
  const code = window.__SURVEY_LANG__ || 'zh-CN';
  return (typeof SURVEY_I18N !== 'undefined' && (SURVEY_I18N[code] || SURVEY_I18N['en'])) || null;
}

function applySurveyI18n() {
  const t = getSurveyText();
  if (!t) return;
  const langObj = (typeof SURVEY_LANGS !== 'undefined') ? SURVEY_LANGS.find(l => l.code === window.__SURVEY_LANG__) : null;
  const surveyEl = $('#survey');
  if (surveyEl) surveyEl.dir = (langObj && langObj.rtl) ? 'rtl' : 'ltr';

  const set = (id, val) => { const el = document.getElementById(id); if (el && val != null) el.textContent = val; };
  set('navSurvey', t.navSurvey);
  set('svBadge', t.badge);
  set('svTitle', t.title);
  set('svLead', t.lead);
  set('svLangLabel', t.langLabel);
  set('svWarnTitle', t.warnTitle);
  set('svWarnBody', t.warnBody);
  set('svToolsTitle', t.toolsTitle);
  set('svTool1Title', t.tool1Title); set('svTool1Desc', t.tool1Desc);
  set('svTool2Title', t.tool2Title); set('svTool2Desc', t.tool2Desc);
  set('svTool3Title', t.tool3Title); set('svTool3Desc', t.tool3Desc);
  set('svTool4Title', t.tool4Title); set('svTool4Desc', t.tool4Desc);
  set('svBtnStart', t.btnStartAnim);
  set('skipToWizard', t.btnSkip);
  set('svPrev', t.btnPrev);
  set('svNext', t.btnNext);
  set('svReplay', t.btnReplay);
  set('svResetCam', t.btnResetCam);
  set('svDragHint', t.dragHint);
  set('finishSurveyBtn', t.btnToWizard);

  const st = (typeof Survey3D !== 'undefined') ? Survey3D.getState() : { stepIdx: 0, playing: true, soundEnabled: false };
  set('svPlayPause', st.playing ? t.btnPause : t.btnPlay);

  const navBox = $('#surveyStepsNav');
  if (navBox && t.steps) {
    navBox.innerHTML = t.steps.map((s, idx) =>
      `<button class="sv-step-pill ${idx === st.stepIdx ? 'active' : ''}" data-svstep="${idx}"><span>${idx + 1}</span>${s.short}</button>`
    ).join('');
    $$('.sv-step-pill', navBox).forEach(btn => btn.addEventListener('click', () => {
      if (typeof Survey3D !== 'undefined') {
        Survey3D.setStep(+btn.dataset.svstep, true);
        Survey3D.setPlaying(true);
        applySurveyI18n();
      }
    }));
  }
  updateSurveySubtitle(st.stepIdx);
}

function updateSurveySubtitle(idx) {
  const t = getSurveyText();
  if (!t || !t.steps || !t.steps[idx]) return;
  const s = t.steps[idx];
  $('#svStepTitle').textContent = s.title;
  $('#svStepSub').textContent = s.sub;
  $$('#surveyStepsNav .sv-step-pill').forEach(p => p.classList.toggle('active', +p.dataset.svstep === idx));
  $('#svPrev').disabled = (idx <= 0);
  $('#svNext').disabled = (idx >= t.steps.length - 1);
}

function onSurveyStepChange(idx, ended) {
  updateSurveySubtitle(idx);
  const t = getSurveyText();
  if (t && typeof Survey3D !== 'undefined') {
    const st = Survey3D.getState();
    $('#svPlayPause').textContent = st.playing ? t.btnPause : t.btnPlay;
  }
}

function applyAllLanguage() {
  if (typeof window.applySiteI18n === 'function') window.applySiteI18n();
  applySurveyI18n();
  applyFlowI18n();
  renderBrandSelect();
  renderConnectorGrid();
  if (state.connectorKey && !$('#step3').hidden) renderPinEditor();
  if (state.connectorKey && !$('#step4').hidden) renderResult();
  renderGallery();
  renderDatabase();
  const cEl = $('#compareCount');
  if (cEl) cEl.textContent = _t('selectedCount', { n: state.compareSelection.length });
}

function initSurvey() {
  if (typeof detectBrowserSurveyLang === 'function') {
    window.__SURVEY_LANG__ = detectBrowserSurveyLang();
  }
  const sel = $('#surveyLangSelect');
  if (sel && typeof SURVEY_LANGS !== 'undefined') {
    sel.innerHTML = SURVEY_LANGS.map(l => `<option value="${l.code}">${l.label}</option>`).join('');
    sel.value = window.__SURVEY_LANG__ || 'zh-CN';
    sel.addEventListener('change', () => {
      window.__SURVEY_LANG__ = sel.value;
      try { localStorage.setItem('survey_lang', sel.value); } catch (e) {}
      applyAllLanguage();
    });
  }
  applyAllLanguage();

  const goWizard = () => { state.surveySeen = true; saveDraftSoon(); showView('wizard'); goStep(1); };
  $('#skipToWizard').addEventListener('click', goWizard);
  $('#finishSurveyBtn').addEventListener('click', goWizard);

  $('#startSurveyAnim').addEventListener('click', () => {
    $('#surveyPrepCard').hidden = true;
    $('#surveyPlayerCard').hidden = false;
    const launch = () => {
      if (typeof Survey3D !== 'undefined') {
        Survey3D.setStep(state.surveyStep || 0, true);
        Survey3D.setPlaying(true);
        Survey3D.start(onSurveyStepChange);
        applySurveyI18n();
      }
    };
    if (typeof Survey3D === 'undefined' && window.load3D) {
      const btn = $('#startSurveyAnim');
      if (btn) btn.disabled = true;
      show3DLoading('正在加载勘测动画资源…');
      window.load3D((done, total) => update3DLoading(done, total)).then(() => {
        if (btn) btn.disabled = false;
        hide3DLoading();
        launch();
      });
    } else {
      launch();
    }
  });
  $('#svPlayPause').addEventListener('click', () => {
    if (typeof Survey3D === 'undefined') return;
    const st = Survey3D.getState();
    Survey3D.setPlaying(!st.playing);
    applySurveyI18n();
  });
  $('#svPrev').addEventListener('click', () => {
    if (typeof Survey3D === 'undefined') return;
    const st = Survey3D.getState();
    Survey3D.setStep(st.stepIdx - 1, true);
    Survey3D.setPlaying(true);
    applySurveyI18n();
  });
  $('#svNext').addEventListener('click', () => {
    if (typeof Survey3D === 'undefined') return;
    const st = Survey3D.getState();
    Survey3D.setStep(st.stepIdx + 1, true);
    Survey3D.setPlaying(true);
    applySurveyI18n();
  });
  $('#svReplay').addEventListener('click', () => {
    if (typeof Survey3D === 'undefined') return;
    Survey3D.replay();
    applySurveyI18n();
  });
  $('#svResetCam').addEventListener('click', () => {
    if (typeof Survey3D !== 'undefined') Survey3D.resetCamera();
  });
}

function bind() {
  initSurvey();
  const bs = $('#brandSearch');
  if (bs) {
    bs.addEventListener('input', () => {
      state.brandQuery = bs.value;
      renderBrandSelect();
    });
  }
  $$('#pinFilter .fchip').forEach(btn => btn.addEventListener('click', () => {
    state.filterPins = btn.dataset.pins;
    $$('#pinFilter .fchip').forEach(b=>b.classList.toggle('active', b===btn));
    renderConnectorGrid();
  }));
  $$('#pitchFilter .fchip').forEach(btn => btn.addEventListener('click', () => {
    state.filterPitch = btn.dataset.pitch;
    $$('#pitchFilter .fchip').forEach(b=>b.classList.toggle('active', b===btn));
    renderConnectorGrid();
  }));
  $('#toStep2').addEventListener('click', () => goStep(2));
  $('#backToBrand').addEventListener('click', () => goStep(1));
  $('#toStep3').addEventListener('click', () => goStep(3));
  $('#backStep2').addEventListener('click', () => goStep(2));
  $('#toStep4').addEventListener('click', () => goStep(4));
  $('#backStep3').addEventListener('click', () => goStep(3));
  $('#submitReport').addEventListener('click', submitReport);
  $('#resetWizard').addEventListener('click', () => {
    state.connectorKey = null; state.noPinoutCheck = false; state.showOtherConnectors = false; state.pinColors = []; state.signalPins = []; state.photos = { 1: null, 2: null };
    if (typeof Card3D !== 'undefined') Card3D.stop();
    $('#submitMsg').textContent = '';
    submitting = false;
    const sb = $('#submitReport');
    if (sb) { sb.disabled = !state.apiOK; sb.classList.remove('loading'); sb.textContent = '提交报告'; }
    clearLocalDraft();
    if (state.apiOK && state.userAccount) fetch('/api/user/draft', { method: 'DELETE', credentials: 'same-origin' }).catch(() => {});
    renderDraftBanner(false);
    renderConnectorGrid(); goStep(1);
  });
  $('#draftBackSurveyBtn').addEventListener('click', () => {
    // 保留进度，仅切回勘测引导视图
    showView('survey');
  });
  $('#draftClearBtn').addEventListener('click', () => {
    state.brandId = ''; state.brandName = ''; state.connectorKey = null; state.noPinoutCheck = false; state.showOtherConnectors = false;
    state.pinColors = []; state.signalPins = []; state.photos = { 1: null, 2: null };
    clearLocalDraft();
    if (state.apiOK && state.userAccount) fetch('/api/user/draft', { method: 'DELETE', credentials: 'same-origin' }).catch(() => {});
    renderDraftBanner(false);
    renderBrandSelect(); renderConnectorGrid(); goStep(1);
  });
  [1, 2].forEach(slot => {
    const f = $('#puFile' + slot);
    if (f) f.addEventListener('change', e => {
      const file = e.target.files && e.target.files[0];
      handlePhotoUpload(slot, file);
      e.target.value = '';
    });
    const d = $('#puDel' + slot);
    if (d) d.addEventListener('click', () => {
      state.photos[slot] = null;
      renderPhotoUploader();
      saveDraftSoon();
    });
  });
  ['rpName', 'rpPhone', 'rpCompany', 'rpNote'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', saveDraftSoon);
  });
  $('#entryForm').addEventListener('submit', async e => {
    e.preventDefault();
    const raw = $('#entryInput').value.trim();
    const errEl = $('#entryErr');
    errEl.textContent = '';
    const submitBtn = $('#entrySubmit');
    const originalHTML = submitBtn.innerHTML;
    // 登录 loading：禁用按钮 + 旋转动画 + 文案
    submitBtn.classList.add('loading');
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="spinner"></span>正在确认…';
    try {
      if (state.apiOK) {
        const res = await api('/api/user/identify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: raw })
        });
        state.userAccount = res.account.identifier;
        state.history = res.history || [];
        try { localStorage.setItem('qy_last_account', state.userAccount); } catch (er) {}
        updateAcctBar();
        $('#entryModal').hidden = true;
        if (res.draft) applyDraft(res.draft);
        document.dispatchEvent(new CustomEvent('ev:user-identified', { detail: { identifier: state.userAccount } }));
      } else {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw) && raw.replace(/[^\d]/g, '').length < 6) {
          throw new Error(_tf('entryErr'));
        }
        state.userAccount = raw;
        try { localStorage.setItem('qy_last_account', raw); } catch (er) {}
        updateAcctBar();
        $('#entryModal').hidden = true;
        const local = localStorage.getItem(draftStorageKey());
        if (local) applyDraft(JSON.parse(local));
        document.dispatchEvent(new CustomEvent('ev:user-identified', { detail: { identifier: state.userAccount } }));
      }
    } catch (err) {
      errEl.textContent = err.message || _tf('entryErr');
    } finally {
      // 恢复登录按钮（若未关闭弹窗）
      submitBtn.classList.remove('loading');
      submitBtn.disabled = false;
      submitBtn.innerHTML = originalHTML;
    }
  });
  $('#openHistoryBtn').addEventListener('click', openHistory);
  $('#historyClose').addEventListener('click', () => $('#historyModal').hidden = true);
  $('#historyModal').addEventListener('click', e => { if (e.target.id === 'historyModal') $('#historyModal').hidden = true; });
  $('#switchAcctBtn').addEventListener('click', async () => {
    if (state.apiOK) {
      try { await fetch('/api/user/logout', { method: 'POST', credentials: 'same-origin' }); } catch (e) {}
    }
    try { localStorage.removeItem('qy_last_account'); } catch (e) {}
    state.userAccount = '';
    state.history = [];
    updateAcctBar();
    $('#entryInput').value = '';
    $('#entryErr').textContent = '';
    $('#entryModal').hidden = false;
    document.dispatchEvent(new CustomEvent('ev:user-logged-out'));
  });
  $('#compareMode').addEventListener('change', e => {
    state.compareSelection = [];
    $$('.gallery-card').forEach(c=>c.classList.remove('compare-selected'));
    $('#compareCount').textContent = _t('selectedCount', { n: 0 });
    $('#compareBtn').disabled = true;
  });
  $('#compareBtn').addEventListener('click', renderCompare);
  $('#compareClose').addEventListener('click', () => $('#compareModal').hidden = true);
  $('#compareModal').addEventListener('click', e => { if (e.target.id === 'compareModal') $('#compareModal').hidden = true; });
  $$('#mainNav a').forEach(a => {
    if (a.dataset.noView) return;
    a.addEventListener('click', e => {
      e.preventDefault();
      showView(a.dataset.view);
    });
  });
  // 3D 查看器统一点击委托（只绑定一次，支持首次懒加载及后续直接打开）
  document.addEventListener('click', function(e) {
    const wrap = e.target && e.target.closest ? e.target.closest('.real-3d-wrap') : null;
    if (!wrap) return;
    e.stopPropagation();
    e.preventDefault();
    const key = wrap.dataset.key;
    if (typeof Viewer !== 'undefined') {
      Viewer.load(key);
      return;
    }
    if (window.load3D) {
      const badge = wrap.querySelector('.view3d-badge');
      const oldText = badge ? badge.textContent : '';
      if (badge) badge.textContent = '载入中…';
      window.load3D().then(() => {
        if (badge && oldText) badge.textContent = oldText;
        if (typeof Viewer !== 'undefined') Viewer.load(key);
      });
    }
  }, true);

  // 初始化：优先进入勘测指南（若 URL 带明确 hash 则跳转对应页）
  const hashView = (location.hash || '').replace('#', '');
  const validViews = ['survey', 'wizard', 'gallery', 'database', 'guide'];
  showView(validViews.includes(hashView) ? hashView : 'survey', true);
}

/* ---------- 初始化 ---------- */
renderConnectorGrid();
renderGallery();
renderDatabase();
bind();
loadBrands().then(() => initUserSession());
