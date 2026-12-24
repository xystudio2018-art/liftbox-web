/* 连接器 3D 渲染模块 —— 按系列外形特征绘制公头/母头 */
/* 基于各系列实物结构：JST-XH / PH / ZH、Molex 5264 / 51146、KF2510、LGC 等 */

/* 各系列的外形参数 */
const CONNECTOR_STYLE = {
  KF4:     { latch:'xh',     body:'#f8fafc', edge:'#94a3b8', pin:'#cbd5e1', pitch:2.54 },
  LG4:     { latch:'jae',    body:'#f8fafc', edge:'#94a3b8', pin:'#cbd5e1', pitch:2.54 },
  MX4:     { latch:'micro',  body:'#f1f5f9', edge:'#94a3b8', pin:'#cbd5e1', pitch:1.25 },
  PH4:     { latch:'ph',     body:'#f8fafc', edge:'#94a3b8', pin:'#cbd5e1', pitch:2.0 },
  SP4:     { latch:'mol5264',body:'#f8fafc', edge:'#94a3b8', pin:'#cbd5e1', pitch:2.54 },
  XH3:     { latch:'xh',     body:'#f8fafc', edge:'#94a3b8', pin:'#cbd5e1', pitch:2.54 },
  XH4:     { latch:'xh',     body:'#f8fafc', edge:'#94a3b8', pin:'#cbd5e1', pitch:2.54 },
  ZH3:     { latch:'micro',  body:'#f1f5f9', edge:'#94a3b8', pin:'#cbd5e1', pitch:1.5 },
  ZH5:     { latch:'micro',  body:'#f1f5f9', edge:'#94a3b8', pin:'#cbd5e1', pitch:1.5 },
  EH:      { latch:'header', body:'#f8fafc', edge:'#94a3b8', pin:'#cbd5e1', pitch:2.54 },
  MX51146: { latch:'micro',  body:'#f1f5f9', edge:'#94a3b8', pin:'#cbd5e1', pitch:1.5 },
  NONE:    { latch:'xh',     body:'#f1f5f9', edge:'#d97706', pin:'#cbd5e1', pitch:2.54 }
};

/* 绘制正面锁扣（严格面向观众，位于胶壳大正面中央，与实物参考图一致） */
function latchSVG(kind, x0, y0, bodyW, bodyH, isJae) {
  const cx = x0 + bodyW / 2;
  const fillMain = isJae ? '#c58a4b' : '#f1f5f9';
  const fillDark = isJae ? '#925c26' : '#cbd5e1';
  const stroke = isJae ? '#7c4a18' : '#64748b';
  switch (kind) {
    case 'jae': {
      // JAE IL 系列：中央竖长卡扣筋 + 左右两侧短横向定位台（与实物图完全一致）
      const sideW = Math.min(20, bodyW * 0.19);
      const sideH = 9;
      const sideY = y0 + 8;
      const midW = Math.min(18, bodyW * 0.18);
      const midH = bodyH * 0.56;
      const midY = y0 + 6;
      return `<g>
        <rect x="${x0 + 3}" y="${sideY}" width="${sideW}" height="${sideH}" rx="1.5" fill="${fillMain}" stroke="${stroke}" stroke-width="1"/>
        <rect x="${x0 + bodyW - sideW - 3}" y="${sideY}" width="${sideW}" height="${sideH}" rx="1.5" fill="${fillMain}" stroke="${stroke}" stroke-width="1"/>
        <rect x="${cx - midW / 2}" y="${midY}" width="${midW}" height="${midH}" rx="2" fill="${fillMain}" stroke="${stroke}" stroke-width="1.1"/>
        <line x1="${cx - midW / 2 + 2}" y1="${midY + 2}" x2="${cx + midW / 2 - 2}" y2="${midY + 2}" stroke="#ffffff" stroke-width="1.1" opacity="0.45"/>
      </g>`;
    }
    case 'xh': {
      // JST XH / KF2510：两侧竖向导向筋 + 中央宽按压锁扣与锁槽
      const w = Math.min(44, bodyW * 0.44);
      const h = bodyH * 0.56;
      const ly = y0 + 5;
      return `<g>
        <rect x="${cx - w / 2}" y="${ly}" width="6" height="${h}" rx="1.2" fill="${fillMain}" stroke="${stroke}" stroke-width="1"/>
        <rect x="${cx + w / 2 - 6}" y="${ly}" width="6" height="${h}" rx="1.2" fill="${fillMain}" stroke="${stroke}" stroke-width="1"/>
        <rect x="${cx - w / 2 + 6}" y="${ly + 2}" width="${w - 12}" height="${h - 4}" rx="1.5" fill="${fillDark}" stroke="${stroke}" stroke-width="1"/>
        <rect x="${cx - 7}" y="${ly + 6}" width="14" height="7" rx="1.2" fill="#475569"/>
      </g>`;
    }
    case 'ph': {
      const w = Math.min(28, bodyW * 0.30);
      return `<g>
        <rect x="${cx - w / 2}" y="${y0 + 7}" width="${w}" height="${bodyH * 0.44}" rx="2" fill="${fillMain}" stroke="${stroke}" stroke-width="1"/>
        <rect x="${cx - 6}" y="${y0 + 11}" width="12" height="6" rx="1" fill="#64748b"/>
      </g>`;
    }
    case 'mol5264': {
      const w = Math.min(38, bodyW * 0.40);
      return `<g>
        <rect x="${cx - w / 2}" y="${y0 + 8}" width="${w}" height="${bodyH * 0.46}" rx="2" fill="${fillMain}" stroke="${stroke}" stroke-width="1"/>
        <line x1="${cx - w / 2 + 4}" y1="${y0 + 14}" x2="${cx + w / 2 - 4}" y2="${y0 + 14}" stroke="#475569" stroke-width="2.2" stroke-linecap="round"/>
      </g>`;
    }
    default: {
      const w = Math.min(24, bodyW * 0.26);
      return `<rect x="${cx - w / 2}" y="${y0 + 9}" width="${w}" height="${bodyH * 0.36}" rx="1.5" fill="${fillMain}" stroke="${stroke}" stroke-width="1"/>`;
    }
  }
}

/**
 * 生成连接器等轴测预览图（与实物参考图一致）：
 *   - 顶部窄斜面为插孔面（朝上）
 *   - 大正面为锁扣面（朝向自己/上方）
 *   - 线束自底部自然向下引出
 *   - 左起第 1 个为 1 号脚
 */
function connectorSVG(conn, colors, opts={}) {
  const pins = conn.pins;
  const style = CONNECTOR_STYLE[conn.key] || CONNECTOR_STYLE.KF4;
  const gender = opts.gender || 'female';
  const showWires = opts.wires !== false;
  const showLabels = opts.labels !== false;
  const isJae = style.latch === 'jae';
  const uid = 'conn' + Math.random().toString(36).slice(2,9);
  const sigSet = Array.isArray(opts.signalPins) ? new Set(opts.signalPins) : null;

  const pp = { 2.54: 26, 2.0: 23, 1.5: 19, 1.25: 17 }[style.pitch] || 24;
  const bodyW = (pins - 1) * pp + pp * 1.40;
  const bodyH = 44;                  // 大正面（锁扣面）高度
  const topD = 15;                   // 顶部插孔面透视深度
  const skew = 8;                    // 轻微向右后倾斜立体感
  const x0 = 44, y0 = 60;            // 锁扣面左上角
  const cols = colors && colors.length ? colors : new Array(pins).fill('空');

  const bodyTopGrad = isJae ? '#9a622a' : '#cbd5e1';
  const bodyFront1 = isJae ? '#c68b4d' : '#f8fafc';
  const bodyFront2 = isJae ? '#a66d32' : '#e2e8f0';
  const bodySide = isJae ? '#7d4d1f' : '#94a3b8';
  const strokeCol = isJae ? '#6b3f16' : '#64748b';

  // 1. 顶部插孔面的 4 个暗色插孔 + 上方独立圆形编号徽章（左起 1 号）
  let topHoles = '';
  let pinBadges = '';
  let wireLines = '';
  for (let i = 0; i < pins; i++) {
    const cx = x0 + pp * 0.70 + i * pp;
    const isSig = sigSet ? sigSet.has(i) : SIGNAL_COLORS.includes(cols[i]);

    // 顶部插孔（位于斜顶面内，清晰表明朝上插接）
    const hw = Math.max(8, pp * 0.44);
    const hxTop = cx + skew * 0.48 - hw / 2;
    const hyTop = y0 - topD * 0.72;
    topHoles += `<rect x="${hxTop}" y="${hyTop}" width="${hw}" height="${topD * 0.56}" rx="1.2" fill="${isSig ? '#065f46' : '#334155'}" stroke="${isSig ? '#34d399' : strokeCol}" stroke-width="0.9"/>`;

    // 顶部圆形编号徽章（左起第 1 个为 1 号脚）
    const bx = cx + skew * 0.9;
    const by = y0 - topD - 18;
    pinBadges += `<g>
      <circle cx="${bx}" cy="${by}" r="9.5" fill="${isSig ? '#10b981' : '#f1f5f9'}" stroke="${isSig ? '#047857' : '#94a3b8'}" stroke-width="1.3"/>
      <text x="${bx}" y="${by + 3.5}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${isSig ? '#fff' : '#334155'}" font-family="Arial">${i + 1}</text>
      <line x1="${bx}" y1="${by + 9.5}" x2="${cx + skew * 0.52}" y2="${hyTop}" stroke="${isSig ? '#10b981' : '#cbd5e1'}" stroke-width="1" stroke-dasharray="2 2"/>
    </g>`;

    // 底部引出的导线（从底边直接向下微斜伸出，与实物参考图完全一致）
    if (showWires && gender === 'female') {
      const portY = y0 + bodyH;
      const endX = cx - 10;
      const endY = portY + 48;
      let strokeOuter, strokeInner;
      if (sigSet) {
        strokeOuter = isSig ? '#047857' : '#94a3b8';
        strokeInner = isSig ? '#10b981' : '#cbd5e1';
      } else {
        const cobj = COLORS[cols[i]] || COLORS['空'];
        strokeOuter = cobj.border; strokeInner = cobj.hex;
      }
      wireLines += `<g>
        <path d="M ${cx} ${portY - 2} L ${endX} ${endY}" fill="none" stroke="${strokeOuter}" stroke-width="6.6" stroke-linecap="round"/>
        <path d="M ${cx} ${portY - 2} L ${endX} ${endY}" fill="none" stroke="${strokeInner}" stroke-width="4.2" stroke-linecap="round"/>
        <path d="M ${cx - 1.1} ${portY - 1} L ${endX - 1.1} ${endY}" fill="none" stroke="#ffffff" stroke-width="1.0" stroke-linecap="round" opacity="0.4"/>
      </g>`;
    }
  }

  // 2. 锁扣面上的通道分隔微线（强化与针脚位置的对应关系）
  let moldLines = '';
  for (let i = 1; i < pins; i++) {
    const lx = x0 + pp * 0.70 + (i - 0.5) * pp;
    moldLines += `<line x1="${lx}" y1="${y0 + 3}" x2="${lx}" y2="${y0 + bodyH - 3}" stroke="${strokeCol}" stroke-width="0.6" opacity="0.22"/>`;
  }

  const latch = latchSVG(style.latch, x0, y0, bodyW, bodyH, isJae);

  const viewW = Math.max(248, bodyW + skew + 86);
  const viewH = 190;
  const svg = `<svg viewBox="0 0 ${viewW} ${viewH}" width="100%" style="max-width:${viewW}px" xmlns="http://www.w3.org/2000/svg" aria-label="${conn.name}">
  <defs>
    <linearGradient id="${uid}-front" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bodyFront1}"/><stop offset="1" stop-color="${bodyFront2}"/></linearGradient>
    <filter id="${uid}-sh" x="-20%" y="-20%" width="145%" height="155%"><feDropShadow dx="2" dy="4" stdDeviation="3" flood-color="#0f172a" flood-opacity="0.18"/></filter>
  </defs>
  <g filter="url(#${uid}-sh)">
    <!-- 导线先画在底层，紧贴底边向下伸出，像真实照片一样从胶壳底部穿出 -->
    ${wireLines}
    <!-- 顶部插孔面（倾斜窄边，插孔朝上） -->
    <polygon points="${x0},${y0} ${x0 + skew},${y0 - topD} ${x0 + bodyW + skew},${y0 - topD} ${x0 + bodyW},${y0}" fill="${bodyTopGrad}" stroke="${strokeCol}" stroke-width="1"/>
    ${topHoles}
    <!-- 右侧厚度面 -->
    <polygon points="${x0 + bodyW},${y0} ${x0 + bodyW + skew},${y0 - topD} ${x0 + bodyW + skew},${y0 + bodyH - topD} ${x0 + bodyW},${y0 + bodyH}" fill="${bodySide}" stroke="${strokeCol}" stroke-width="1"/>
    <!-- 大正面：锁扣面（朝向自己） -->
    <rect x="${x0}" y="${y0}" width="${bodyW}" height="${bodyH}" rx="2" fill="url(#${uid}-front)" stroke="${strokeCol}" stroke-width="1.15"/>
    ${moldLines}
    ${latch}
  </g>
  ${pinBadges}
  ${showLabels ? `<text x="${x0 + bodyW / 2}" y="${viewH - 17}" text-anchor="middle" font-size="12" font-weight="700" fill="#0f172a" font-family="Arial">${conn.name}</text>
  <text x="${x0 + bodyW / 2}" y="${viewH - 4}" text-anchor="middle" font-size="9.5" fill="#64748b" font-family="Arial">${style.pitch}mm · ${pins}P</text>` : ''}
  </svg>`;
  return svg;
}

/* 公头：优先使用真实 3D 模型渲染图（KiCad/EasyEDA 标准库 STEP 转换），点击可打开交互式 3D 查看器 */
function maleConnectorView(conn, opts={}) {
  const src = (window.__MODEL3D__ && window.__MODEL3D__[conn.key]) || (conn.photo ? conn.photo : ('models3d/' + conn.key + '.png'));
  const h = opts.height || 120;
  const ttl = (window.t ? window.t('model3dTitle') : '点击打开 3D 交互查看（可拖动旋转/缩放）');
  return `<div class="real-3d-wrap" data-key="${conn.key}" title="${ttl}">
    <img class="real-3d" src="${src}" alt="${conn.name}" style="height:${h}px;width:auto;max-width:100%;object-fit:contain;${opts.bg?'':'background:transparent'}" onerror="this.style.display='none'">
    <span class="view3d-badge">⟳ 3D</span>
  </div>`;
}
/* 母壳：立创商城实物图（胶壳/母壳插件），无水印白底；失败时降级为 SVG 绘制 */
function femaleConnectorView(conn, colors, opts={}) {
  const src = conn.photo || ('images/' + conn.key + '.jpg');
  const ttl = (window.t ? window.t('photoTitle') : '插件实物参考图');
  return `<div class="female-photo" title="${conn.name} ${ttl}">
    <img src="${src}" alt="${conn.name}" onerror="this.style.display='none';this.nextElementSibling.style.display='block'">
    <div class="female-svg-fallback" style="display:none">${connectorSVG(conn, colors, Object.assign({gender:'female', labels:false, wires:true}, opts))}</div>
  </div>`;
}

/* 生产用 P1 → P2 点对点定制线束制作草图 SVG */
function buildHarnessSketchSVG(conn, harness, opts={}) {
  const p1Defs = [
    { pin: 1, p3Pin: 5, color: '白', hex: '#f8fafc', stroke: '#475569', sig: true, tag: '白★' },
    { pin: 2, p3Pin: 6, color: '黄', hex: '#facc15', stroke: '#a16207', sig: true, tag: '黄★' },
    { pin: 3, p3Pin: 7, color: '黑', hex: '#1e293b', stroke: '#0f172a', sig: false, tag: '黑·直通' },
    { pin: 4, p3Pin: 8, color: '红', hex: '#ef4444', stroke: '#991b1b', sig: false, tag: '红·采样' }
  ];
  const p2Pins = conn.pins;
  const maxRows = Math.max(4, p2Pins);
  const rowStep = 36;
  const topY = 60;
  const p1Offset = ((maxRows - 4) * rowStep) / 2;
  const p2Offset = ((maxRows - p2Pins) * rowStep) / 2;
  const svgH = topY + maxRows * rowStep + 62;
  const tc = c => (window.tColor ? window.tColor(c) : c);
  const tcCustom = (k, fb) => (window.tCustom ? window.tCustom(k) : fb);
  const emptyLbl = window.t ? window.t('emptyVal') : '空';
  const sigPinSet = new Set(harness.signalPins || []);

  const p1X = 16, p1W = 194;
  const p2X = 486, p2W = 178;
  const xStart = p1X + p1W;
  const xEnd = p2X;

  const p1Y = p => topY + p1Offset + (p - 1) * rowStep + rowStep / 2;
  const p2Y = p => topY + p2Offset + (p - 1) * rowStep + rowStep / 2;

  // 绘制连接线（先画非信号线，再画信号线避免被压住）
  const wires = [];
  p1Defs.forEach(d => {
    const tgt = harness.map && harness.map[d.pin];
    if (!tgt) return;
    wires.push({ d, tgt });
  });
  wires.sort((a, b) => (a.d.sig ? 1 : 0) - (b.d.sig ? 1 : 0));

  const wireSVG = wires.map(({ d, tgt }) => {
    const y1 = p1Y(d.pin), y2 = p2Y(tgt);
    const cx1 = xStart + 115, cx2 = xEnd - 115;
    const path = `M ${xStart} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${xEnd} ${y2}`;
    if (d.color === '白') {
      return `<path d="${path}" fill="none" stroke="#64748b" stroke-width="6.5" stroke-linecap="round"/>
              <path d="${path}" fill="none" stroke="#f8fafc" stroke-width="4" stroke-linecap="round"/>`;
    }
    if (d.sig) {
      return `<path d="${path}" fill="none" stroke="#10b981" stroke-opacity="0.22" stroke-width="10" stroke-linecap="round"/>
              <path d="${path}" fill="none" stroke="${d.stroke}" stroke-width="6" stroke-linecap="round" stroke-opacity="0.3"/>
              <path d="${path}" fill="none" stroke="${d.hex}" stroke-width="4.4" stroke-linecap="round"/>`;
    }
    return `<path d="${path}" fill="none" stroke="${d.hex}" stroke-width="4.4" stroke-linecap="round"/>`;
  }).join('');

  // 未接通的 P1 线头标记
  const isAdminView = !!(opts && opts.adminView);
  const ledCheck = !!(harness.ledNeedsPhotoCheck || (conn && conn.key === 'NONE' && p2Pins > 4 && (!harness.map || (!harness.map[3] && !harness.map[4]))));
  const unusedP1 = p1Defs.filter(d => !(harness.map && harness.map[d.pin])).map(d => {
    const y1 = p1Y(d.pin);
    if (ledCheck && !d.sig) {
      if (isAdminView) {
        return `<line x1="${xStart}" y1="${y1}" x2="${xStart + 32}" y2="${y1}" stroke="#dc2626" stroke-width="2" stroke-dasharray="4 3"/>
                <text x="${xStart + 38}" y="${y1 + 4}" font-size="10.5" font-weight="700" fill="#dc2626" font-family="system-ui,sans-serif">待结合照片核对</text>`;
      }
      return `<line x1="${xStart}" y1="${y1}" x2="${xStart + 32}" y2="${y1}" stroke="#64748b" stroke-width="2" stroke-dasharray="4 3"/>
              <text x="${xStart + 38}" y="${y1 + 4}" font-size="10.2" fill="#475569" font-family="system-ui,sans-serif">技术核对后适配</text>`;
    }
    return `<line x1="${xStart}" y1="${y1}" x2="${xStart + 28}" y2="${y1}" stroke="#cbd5e1" stroke-width="2" stroke-dasharray="4 3"/>
            <text x="${xStart + 34}" y="${y1 + 4}" font-size="10.5" fill="#94a3b8" font-family="system-ui,sans-serif">NC (${emptyLbl})</text>`;
  }).join('');

  // 左侧 P1 端子排
  const p1Rows = p1Defs.map(d => {
    const y = p1Y(d.pin);
    const chipTxt = d.sig
      ? `${tc(d.color)} ★`
      : (d.color === '红' ? `${tc('红')} · ${tcCustom('ledSampleShort', '采样')}` : `${tc('黑')} · ${tcCustom('ledThruShort', '直通')}`);
    return `<g>
      <circle cx="${xStart}" cy="${y}" r="5" fill="${d.hex}" stroke="${d.stroke}" stroke-width="1.6"/>
      <text x="${p1X + 10}" y="${y + 4}" font-size="11.5" font-weight="700" fill="#0f172a" font-family="monospace">P1-${d.pin}/${d.p3Pin}</text>
      <rect x="${p1X + 76}" y="${y - 10}" width="106" height="20" rx="10" fill="${d.sig ? '#ecfdf5' : '#f1f5f9'}" stroke="${d.sig ? '#10b981' : '#cbd5e1'}" stroke-width="1"/>
      <circle cx="${p1X + 88}" cy="${y}" r="4.5" fill="${d.hex}" stroke="${d.stroke}" stroke-width="1"/>
      <text x="${p1X + 98}" y="${y + 3.5}" font-size="10.2" font-weight="${d.sig ? '700' : '500'}" fill="${d.sig ? '#065f46' : '#334155'}" font-family="system-ui,sans-serif">${chipTxt}</text>
    </g>`;
  }).join('');

  // 右侧 P2 按钮端端子排
  const p2Rows = Array.from({ length: p2Pins }, (_, idx) => {
    const pin = idx + 1;
    const y = p2Y(pin);
    const col = (harness.colors && harness.colors[idx]) || '空';
    const isSig = sigPinSet.has(pin);
    const isEmpty = col === '空';
    const def = p1Defs.find(d => d.color === col);
    const dotFill = def ? def.hex : '#e2e8f0';
    const dotStroke = def ? def.stroke : '#94a3b8';
    const emptyDisplay = (conn && conn.key === 'NONE')
      ? ((window.__SURVEY_LANG__ && !window.__SURVEY_LANG__.startsWith('zh')) ? 'TBD' : '待定')
      : emptyLbl;
    const label = isEmpty ? emptyDisplay : (isSig ? `${tc(col)} ★` : tc(col));
    return `<g>
      <circle cx="${xEnd}" cy="${y}" r="5" fill="${dotFill}" stroke="${dotStroke}" stroke-width="1.6"/>
      <rect x="${p2X + 14}" y="${y - 10}" width="92" height="20" rx="10" fill="${isSig ? '#ecfdf5' : (isEmpty ? '#f8fafc' : '#f1f5f9')}" stroke="${isSig ? '#10b981' : (isEmpty ? '#e2e8f0' : '#cbd5e1')}" stroke-width="${isSig ? '1.4' : '1'}" ${isEmpty ? 'stroke-dasharray="3 2"' : ''}/>
      <circle cx="${p2X + 26}" cy="${y}" r="4.5" fill="${dotFill}" stroke="${dotStroke}" stroke-width="1"/>
      <text x="${p2X + 36}" y="${y + 3.5}" font-size="10.5" font-weight="${isSig ? '700' : '500'}" fill="${isSig ? '#065f46' : (isEmpty ? '#94a3b8' : '#334155')}" font-family="system-ui,sans-serif">${label}</text>
      <text x="${p2X + p2W - 10}" y="${y + 4}" text-anchor="end" font-size="11" font-weight="700" fill="${isSig ? '#047857' : '#0f172a'}" font-family="monospace">P2/P3-${pin}</text>
    </g>`;
  }).join('');

  const p1BoxH = 4 * rowStep + 14;
  const p2BoxH = p2Pins * rowStep + 14;
  const p1BoxY = topY + p1Offset - 7;
  const p2BoxY = topY + p2Offset - 7;

  return `<svg class="sketch-svg" viewBox="0 0 680 ${svgH}" width="100%" role="img" aria-label="P1 to P2 wiring sketch">
    <rect x="0" y="0" width="680" height="${svgH}" rx="10" fill="#ffffff" stroke="#e2e8f0" stroke-width="1"/>
    <!-- 顶部规格标注 -->
    <text x="${p1X + p1W / 2}" y="22" text-anchor="middle" font-size="12" font-weight="700" fill="#0f172a" font-family="system-ui,sans-serif">${tcCustom('sketchP1', 'P1 梯控端（固定不可调）')}</text>
    <text x="${p1X + p1W / 2}" y="38" text-anchor="middle" font-size="10" fill="#dc2626" font-family="monospace">${UNIFIED.model} (8P)</text>

    <line x1="${xStart + 20}" y1="29" x2="${xEnd - 20}" y2="29" stroke="#cbd5e1" stroke-width="1" stroke-dasharray="4 3"/>
    <rect x="252" y="18" width="176" height="22" rx="11" fill="#f8fafc" stroke="#e2e8f0"/>
    <text x="340" y="32.5" text-anchor="middle" font-size="10" font-weight="600" fill="#475569" font-family="monospace">AWM 1007 26AWG · 600mm</text>

    <text x="${p2X + p2W / 2}" y="22" text-anchor="middle" font-size="12" font-weight="700" fill="#0f172a" font-family="system-ui,sans-serif">${tcCustom('sketchP2', 'P2 按钮端 / P3 原线束端')}</text>
    <text x="${p2X + p2W / 2}" y="38" text-anchor="middle" font-size="10" fill="#64748b" font-family="monospace">${conn.name} · ${conn.pins}P</text>

    <!-- 连接线 -->
    ${wireSVG}
    ${unusedP1}

    <!-- P1 壳体框 -->
    <rect x="${p1X}" y="${p1BoxY}" width="${p1W}" height="${p1BoxH}" rx="8" fill="#ffffff" fill-opacity="0.92" stroke="#334155" stroke-width="1.6"/>
    ${p1Rows}

    <!-- P2 壳体框 -->
    <rect x="${p2X}" y="${p2BoxY}" width="${p2W}" height="${p2BoxH}" rx="8" fill="#ffffff" fill-opacity="0.92" stroke="#d97706" stroke-width="1.8"/>
    ${p2Rows}

    <!-- 底部说明 -->
    ${ledCheck
      ? (isAdminView
          ? `<text x="340" y="${svgH - 30}" text-anchor="middle" font-size="10.8" font-weight="700" fill="#dc2626" font-family="system-ui,sans-serif">⚠ 该未知连接器超过 4P：红/黑灯线未自动连接，请务必结合现场按钮照片核对后再接线！</text>`
          : `<text x="340" y="${svgH - 30}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#475569" font-family="system-ui,sans-serif">其余针脚将由技术工程师结合现场照片核对后为您适配</text>`)
      : `<text x="340" y="${svgH - 30}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#065f46" font-family="system-ui,sans-serif">${tcCustom('sketchLegend', '★ 白/黄 = 开关信号（继电器干接点，无极性） · 黑/红 = 指示灯（电流检测，可选）')}</text>`}
    <text x="340" y="${svgH - 13}" text-anchor="middle" font-size="10" fill="#64748b" font-family="system-ui,sans-serif">${tcCustom('sketchLegend2', 'P1 线序固定不可改 · P1-1~4 接 P2（插按钮），P1-5~8 同序接 P3（接原线束） · 锁扣朝上左起1号脚')}</text>
  </svg>`;
}
