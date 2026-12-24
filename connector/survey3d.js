/* 现场勘测指南 — 3D 交互式勘测步骤动画（Three.js + OrbitControls）
 * 分镜：
 *   0: 进入电梯轿厢，解锁并打开 COP 面板
 *   1: 在 COP 背面找到目标楼层按钮，拔下 4P 连接器线束
 *   2: 手机拍照记录连接器外形与四色线序
 *   3: 将数字万用表旋钮拨至蜂鸣 / 二极管档，短接试响
 *   4: 表笔测按钮插针并按下按钮，找到按下会蜂鸣的两个开关信号引脚并记录
 */
const Survey3D = (() => {
  let renderer, scene, camera, controls;
  let animId = 0;
  let initialized = false;
  let running = false;
  let playing = true;
  let stepIdx = 0;
  let stepTime = 0;
  let lastTs = 0;
  let userOrbited = false;
  let soundEnabled = true;   // 蜂鸣器默认开启
  let beepPlayedForStep = false;
  let audioCtx = null;

  const STEP_DURATIONS = [6.0, 5.5, 5.5, 8.2, 5.5, 9.8]; // 6 steps: Enter Elevator -> Open COP -> Unplug -> 2 Photos -> Dial -> Hold & Probe

  // 3D Scene handles
  const refs = {
    doorL: null,
    doorR: null,
    doorGroup: null,
    copDoorPivot: null,
    copHandle: null,
    plugGroup: null,
    buttonPlunger: null,
    buttonLedMat: null,
    meter: null,
    pressFinger: null,
    phoneGroup: null,
    phoneFlashMat: null,
    phoneBeamMat: null,
    phoneCanvas: null,
    phoneCtx: null,
    phoneTex: null,
    phoneStateKey: '',
    dialPivot: null,
    redProbe: null,
    blackProbe: null,
    lcdCanvas: null,
    lcdCtx: null,
    lcdTex: null,
    lcdStateKey: '',
    waveRings: [],
    sigPinRings: [],
    anchors: {}
  };

  const container = () => document.getElementById('survey3dStage');

  /* ---------- 几何与清晰线条辅助 ---------- */
  function addEdges(mesh, color = 0x1e293b, opacity = 0.55) {
    const geo = new THREE.EdgesGeometry(mesh.geometry, 25);
    const mat = new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity });
    const lines = new THREE.LineSegments(geo, mat);
    mesh.add(lines);
    return lines;
  }

  function makeBox(w, h, d, color, opts = {}) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const mat = new THREE.MeshStandardMaterial({
      color,
      metalness: opts.metalness ?? 0.15,
      roughness: opts.roughness ?? 0.55,
      transparent: opts.transparent ?? false,
      opacity: opts.opacity ?? 1
    });
    const m = new THREE.Mesh(geo, mat);
    if (opts.edges !== false) {
      addEdges(m, opts.edgeColor ?? 0x334155, opts.edgeOpacity ?? 0.5);
    }
    return m;
  }

  function makeCyl(rt, rb, h, seg, color, opts = {}) {
    const geo = new THREE.CylinderGeometry(rt, rb, h, seg);
    const mat = new THREE.MeshStandardMaterial({
      color,
      metalness: opts.metalness ?? 0.25,
      roughness: opts.roughness ?? 0.45
    });
    const m = new THREE.Mesh(geo, mat);
    if (opts.edges) addEdges(m, opts.edgeColor ?? 0x334155, opts.edgeOpacity ?? 0.4);
    return m;
  }

  /* ---------- Canvas 贴图：万用表表盘 & LCD ---------- */
  function makeDialTexture() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#1e293b';
    g.fillRect(0, 0, 256, 256);

    g.strokeStyle = '#475569';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(128, 128, 86, 0, Math.PI * 2);
    g.stroke();

    const labels = [
      { ang: -Math.PI * 0.72, text: 'OFF', col: '#f87171' },
      { ang: -Math.PI * 0.42, text: 'V~', col: '#e2e8f0' },
      { ang: -Math.PI * 0.12, text: 'V=', col: '#e2e8f0' },
      { ang:  Math.PI * 0.18, text: 'Ω',  col: '#e2e8f0' },
      { ang:  Math.PI * 0.48, text: '🔊/▸|', col: '#22c55e', highlight: true },
      { ang:  Math.PI * 0.78, text: 'A',  col: '#e2e8f0' }
    ];
    labels.forEach(item => {
      const r = 104;
      const x = 128 + Math.cos(item.ang) * r;
      const y = 128 + Math.sin(item.ang) * r;
      if (item.highlight) {
        g.fillStyle = 'rgba(34,197,94,0.22)';
        g.beginPath();
        g.arc(x, y, 22, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = '#22c55e';
        g.lineWidth = 2;
        g.stroke();
      }
      g.fillStyle = item.col;
      g.font = item.highlight ? 'bold 18px sans-serif' : 'bold 16px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(item.text, x, y);
    });

    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function updateLCD(mode) {
    if (!refs.lcdCtx || refs.lcdStateKey === mode) return;
    refs.lcdStateKey = mode;
    const g = refs.lcdCtx;
    const W = refs.lcdCanvas.width, H = refs.lcdCanvas.height;

    if (mode === 'off') {
      g.fillStyle = '#64748b';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#475569';
      g.font = 'bold 26px monospace';
      g.textAlign = 'center';
      g.fillText('OFF', W / 2, H / 2 + 10);
    } else if (mode === 'diode_ol') {
      g.fillStyle = '#bef264';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#1e293b';
      g.font = 'bold 18px sans-serif';
      g.textAlign = 'left';
      g.fillText('🔊  DIODE / CONT', 16, 28);
      g.font = 'bold 54px monospace';
      g.textAlign = 'right';
      g.fillText('OL', W - 20, 92);
    } else if (mode === 'beep') {
      g.fillStyle = '#86efac';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#064e3b';
      g.font = 'bold 20px sans-serif';
      g.textAlign = 'left';
      g.fillText('🔊  BEEP !!', 16, 28);
      g.font = 'bold 46px monospace';
      g.textAlign = 'right';
      g.fillText('00.1 Ω', W - 18, 90);
    }
    refs.lcdTex.needsUpdate = true;
  }

  function makePinHeaderLabelTexture() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#f8fafc';
    g.fillRect(0, 0, 256, 64);
    g.strokeStyle = '#94a3b8';
    g.lineWidth = 3;
    g.strokeRect(2, 2, 252, 60);
    g.fillStyle = '#0f172a';
    g.font = 'bold 28px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    ['1', '2', '3', '4'].forEach((t, i) => {
      g.fillText(t, 38 + i * 60, 34);
    });
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  /* ---------- Canvas 贴图：手机取景器界面（支持 1/2 线束端胶壳 + 2/2 按钮端针座） ---------- */
  function updatePhoneScreen(state) {
    if (!refs.phoneCtx || refs.phoneStateKey === state) return;
    refs.phoneStateKey = state;
    const g = refs.phoneCtx;
    const W = refs.phoneCanvas.width, H = refs.phoneCanvas.height;
    const isHeader = state.startsWith('hdr_');
    const isSaved = state.endsWith('_saved');
    const isFocus = state.endsWith('_focus');

    g.fillStyle = '#0f172a';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#1e293b';
    g.fillRect(10, 34, W - 20, H - 102);

    if (!isHeader) {
      // 照片 1/2：拔下来的线束端胶壳 + 四色线序
      g.fillStyle = '#fef3c7';
      g.strokeStyle = '#92400e';
      g.lineWidth = 3;
      g.fillRect(36, 92, W - 72, 46);
      g.strokeRect(36, 92, W - 72, 46);
      const wc = ['#f8fafc', '#facc15', '#334155', '#ef4444'];
      wc.forEach((col, i) => {
        const lx = 51 + i * 26;
        g.strokeStyle = col;
        g.lineWidth = 8;
        g.beginPath();
        g.moveTo(lx, 138);
        g.lineTo(lx, 204);
        g.stroke();
      });
    } else {
      // 照片 2/2：按钮端 4P 针座与 1 2 3 4 针脚
      g.fillStyle = '#f8fafc';
      g.strokeStyle = '#475569';
      g.lineWidth = 3;
      g.fillRect(28, 108, W - 56, 72);
      g.strokeRect(28, 108, W - 56, 72);
      g.fillStyle = '#0f172a';
      g.font = 'bold 18px monospace';
      g.textAlign = 'center';
      ['1', '2', '3', '4'].forEach((n, i) => {
        const px = 48 + i * 28;
        g.fillStyle = '#0f172a';
        g.fillText(n, px, 100);
        g.fillStyle = '#cbd5e1';
        g.strokeStyle = '#334155';
        g.lineWidth = 2;
        g.fillRect(px - 7, 136, 14, 16);
        g.strokeRect(px - 7, 136, 14, 16);
      });
    }

    // 对焦框四角括号
    const bCol = isSaved ? '#10b981' : (isFocus ? '#facc15' : '#38bdf8');
    g.strokeStyle = bCol;
    g.lineWidth = 4;
    const bx1 = 22, by1 = 76, bx2 = W - 22, by2 = 216, bl = 18;
    [[bx1, by1, 1, 1], [bx2, by1, -1, 1], [bx1, by2, 1, -1], [bx2, by2, -1, -1]].forEach(([x, y, sx, sy]) => {
      g.beginPath();
      g.moveTo(x, y + sy * bl);
      g.lineTo(x, y);
      g.lineTo(x + sx * bl, y);
      g.stroke();
    });

    g.fillStyle = isSaved ? '#10b981' : '#e2e8f0';
    g.font = 'bold 15px sans-serif';
    g.textAlign = 'center';
    const tag = isHeader ? '2/2' : '1/2';
    g.fillText(isSaved ? `✓ ${tag} SAVED` : (isFocus ? `${tag} FOCUS` : `${tag} PHOTO`), W / 2, 23);

    g.strokeStyle = '#cbd5e1';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(W / 2, H - 36, 20, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = isSaved ? '#10b981' : '#ffffff';
    g.beginPath();
    g.arc(W / 2, H - 36, 14, 0, Math.PI * 2);
    g.fill();

    refs.phoneTex.needsUpdate = true;
  }

  /* ---------- 温和合成蜂鸣提示音 ---------- */
  function playShortBeep() {
    if (!soundEnabled) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 2250;
      gain.gain.setValueAtTime(0.06, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.36);
    } catch (e) {}
  }

  /* ---------- 构建完整 3D 场景 ---------- */
  function buildScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xeef3f9);

    // 灯光
    scene.add(new THREE.AmbientLight(0xffffff, 0.78));
    const d1 = new THREE.DirectionalLight(0xffffff, 0.85);
    d1.position.set(5, 9, 7);
    scene.add(d1);
    const d2 = new THREE.DirectionalLight(0xdbeafe, 0.45);
    d2.position.set(-6, 4, -5);
    scene.add(d2);

    // 地面参考网格
    const grid = new THREE.GridHelper(16, 32, 0xcbd5e1, 0xe2e8f0);
    grid.position.y = -2.2;
    scene.add(grid);

    // 1. 电梯轿厢框架（清爽半透明线条轮廓，确保视角不遮挡）
    const cabin = new THREE.Group();
    const floor = makeBox(4.8, 0.12, 4.4, 0xdbe4f0, { edgeColor: 0x64748b, roughness: 0.8 });
    floor.position.set(0, -2.14, 0);
    cabin.add(floor);

    // 后墙与左侧半透墙轮廓
    const backWall = makeBox(4.8, 4.4, 0.1, 0xe2e8f0, { transparent: true, opacity: 0.35, edgeColor: 0x94a3b8 });
    backWall.position.set(0, 0.06, -2.15);
    cabin.add(backWall);

    const leftWall = makeBox(0.1, 4.4, 4.4, 0xe2e8f0, { transparent: true, opacity: 0.25, edgeColor: 0x94a3b8 });
    leftWall.position.set(-2.35, 0.06, 0);
    cabin.add(leftWall);

    // 轿厢门框提示（前侧虚线门框柱）
    const pillarL = makeBox(0.24, 4.4, 0.24, 0xcbd5e1, { edgeColor: 0x475569 });
    pillarL.position.set(-2.28, 0.06, 2.08);
    const pillarR = makeBox(0.24, 4.4, 0.24, 0xcbd5e1, { edgeColor: 0x475569 });
    pillarR.position.set(2.28, 0.06, 2.08);
    cabin.add(pillarL, pillarR);

    // 电梯双开滑动厅门（仅在第 1 步「进入电梯」显示，开门后视角走入轿厢）
    const doorGrp = new THREE.Group();
    const doorTopBeam = makeBox(4.8, 0.42, 0.28, 0x94a3b8, { edgeColor: 0x334155 });
    doorTopBeam.position.set(0, 2.05, 2.08);
    doorGrp.add(doorTopBeam);
    // 门楣楼层灯条（示意停靠本层）
    const floorStrip = makeBox(0.85, 0.22, 0.06, 0x0f172a, { edgeColor: 0x38bdf8 });
    floorStrip.position.set(0, 2.05, 2.24);
    doorGrp.add(floorStrip);
    const doorL = makeBox(2.16, 4.0, 0.09, 0xb8c4d4, { metalness: 0.45, roughness: 0.35, edgeColor: 0x334155 });
    doorL.position.set(-1.08, -0.14, 2.08);
    const doorR = makeBox(2.16, 4.0, 0.09, 0xb8c4d4, { metalness: 0.45, roughness: 0.35, edgeColor: 0x334155 });
    doorR.position.set(1.08, -0.14, 2.08);
    doorGrp.add(doorL, doorR);
    cabin.add(doorGrp);
    refs.doorGroup = doorGrp;
    refs.doorL = doorL;
    refs.doorR = doorR;

    // 右侧轿壁固定框（COP 嵌装箱体）
    const copBox = makeBox(0.32, 3.3, 1.35, 0x94a3b8, { metalness: 0.45, roughness: 0.35, edgeColor: 0x1e293b });
    copBox.position.set(2.15, 0.05, 0.25);
    cabin.add(copBox);
    // 内部腔体深色底板
    const cavity = makeBox(0.06, 3.05, 1.15, 0x334155, { edges: false });
    cavity.position.set(1.98, 0.05, 0.25);
    cabin.add(cavity);
    scene.add(cabin);

    // 2. 可绕左轴铰链打开的 COP 面板门
    // 铰链轴位于 x=1.96, z=0.90（靠门侧边），向外向左内旋打开（绕 Y 轴正向旋转）
    const copPivot = new THREE.Group();
    copPivot.position.set(1.96, 0.05, 0.90);
    scene.add(copPivot);
    refs.copDoorPivot = copPivot;

    // 面板门体（朝 -Z 方向延伸 1.28）
    const copPanel = makeBox(0.10, 3.20, 1.28, 0xcbd5e1, { metalness: 0.5, roughness: 0.3, edgeColor: 0x1e293b });
    copPanel.position.set(0, 0, -0.64);
    copPivot.add(copPanel);

    // 正面（朝轿厢内 -X 方向）钥匙锁孔 & 楼层显示窗
    const dispWin = makeBox(0.03, 0.45, 0.65, 0x0f172a, { edgeColor: 0x475569 });
    dispWin.position.set(-0.055, 1.10, -0.64);
    copPivot.add(dispWin);

    const lockCyl = makeCyl(0.06, 0.06, 0.05, 16, 0xf59e0b, { edges: true });
    lockCyl.rotation.z = Math.PI / 2;
    lockCyl.position.set(-0.055, -1.25, -0.22);
    copPivot.add(lockCyl);
    refs.copHandle = lockCyl;

    // 4 个楼层按钮（正面凸起按钮帽 + 背面按钮底座）
    const btnYs = [0.50, 0.05, -0.40, -0.85];
    btnYs.forEach((by, idx) => {
      const isTarget = (idx === 1); // 第2个按钮作为演示目标
      const bezel = makeBox(0.04, 0.24, 0.24, 0x64748b, { edgeColor: 0x0f172a });
      bezel.position.set(-0.06, by, -0.64);
      copPivot.add(bezel);

      const capMat = new THREE.MeshStandardMaterial({
        color: isTarget ? 0x38bdf8 : 0xf8fafc,
        emissive: isTarget ? 0x0284c7 : 0x000000,
        emissiveIntensity: isTarget ? 0.35 : 0,
        roughness: 0.35
      });
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.17, 0.17), capMat);
      addEdges(cap, 0x0f172a, 0.6);
      cap.position.set(-0.08, by, -0.64);
      copPivot.add(cap);
      if (isTarget) {
        refs.buttonPlunger = cap;
        refs.buttonLedMat = capMat;
        // 3D 风格化按压手指（正面视角清晰展示“按下并保持不放”）
        const pressGrp = new THREE.Group();
        const tipSphere = new THREE.Mesh(
          new THREE.SphereGeometry(0.056, 16, 14),
          new THREE.MeshStandardMaterial({ color: 0xf1c29b, roughness: 0.65 })
        );
        tipSphere.position.set(-0.04, 0, 0);
        const fingerShaft = makeCyl(0.054, 0.058, 0.34, 16, 0xf1c29b, { edges: true, edgeColor: 0x9a6b48, edgeOpacity: 0.35, roughness: 0.65 });
        fingerShaft.rotation.z = Math.PI / 2;
        fingerShaft.position.set(-0.21, 0, 0);
        const nail = makeBox(0.07, 0.016, 0.068, 0xfde8d7, { edgeColor: 0xb08968, edgeOpacity: 0.4 });
        nail.position.set(-0.06, 0.05, 0);
        const palm = makeBox(0.18, 0.16, 0.22, 0xe8b087, { edgeColor: 0x8b5e3c, edgeOpacity: 0.4, roughness: 0.7 });
        palm.position.set(-0.46, -0.02, 0);
        const cuff = makeBox(0.14, 0.19, 0.25, 0x1d4ed8, { edgeColor: 0x0f172a, roughness: 0.55 });
        cuff.position.set(-0.62, -0.02, 0);
        const pressRing = new THREE.Mesh(
          new THREE.TorusGeometry(0.135, 0.012, 10, 28),
          new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.85 })
        );
        pressRing.rotation.y = Math.PI / 2;
        pressRing.position.set(0.03, 0, 0);
        pressGrp.add(tipSphere, fingerShaft, nail, palm, cuff, pressRing);
        pressGrp.position.set(-0.20, by, -0.64);
        pressGrp.visible = false;
        copPivot.add(pressGrp);
        refs.pressFinger = pressGrp;
      }

      // 背面按钮壳体（朝 +X 方向，面板打开后清晰朝向镜头）
      const rearHousing = makeBox(0.24, 0.28, 0.32, isTarget ? 0x475569 : 0x64748b, { edgeColor: 0x0f172a });
      rearHousing.position.set(0.16, by, -0.64);
      copPivot.add(rearHousing);

      if (!isTarget) {
        // 非目标按钮保持静默插接的简易线束
        const dummyPlug = makeBox(0.18, 0.10, 0.22, 0xf1f5f9, { edgeColor: 0x475569 });
        dummyPlug.position.set(0.35, by, -0.64);
        copPivot.add(dummyPlug);
      }
    });

    // 目标按钮（y=0.05, z=-0.64）背面精细 4P 公头针座 + 引脚编号牌
    const targetCenter = new THREE.Group();
    targetCenter.position.set(0.28, 0.05, -0.64);
    copPivot.add(targetCenter);

    // 4P 公头塑料基座 + 顶部防呆锁槽（与母壳上方锁扣对应）
    const headerBase = makeBox(0.10, 0.16, 0.34, 0xf8fafc, { edgeColor: 0x0f172a });
    headerBase.position.set(0.05, 0, 0);
    targetCenter.add(headerBase);
    const headerSlot = makeBox(0.08, 0.028, 0.10, 0x334155, { edgeColor: 0x0f172a });
    headerSlot.position.set(0.06, 0.072, 0);
    targetCenter.add(headerSlot);

    // 针脚编号牌（与 pinZs=[-0.105, -0.035, 0.035, 0.105] 在 +X 视角从左到右严格对齐）
    // 面向 +X 时，本地 +Z 在屏幕左侧，本地 -Z 在屏幕右侧
    const pinZs = [0.105, 0.035, -0.035, -0.105];
    const lblPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.36, 0.09),
      new THREE.MeshBasicMaterial({ map: makePinHeaderLabelTexture(), side: THREE.DoubleSide })
    );
    lblPlane.rotation.y = Math.PI / 2;
    lblPlane.position.set(0.06, 0.14, 0);
    targetCenter.add(lblPlane);

    // 4 根金属公针（沿 +X 伸出）& 信号引脚高亮圆环
    refs.sigPinRings = [];
    pinZs.forEach((pz, i) => {
      const pin = makeBox(0.18, 0.025, 0.025, 0xe2e8f0, { metalness: 0.7, roughness: 0.25, edgeColor: 0x334155 });
      pin.position.set(0.15, 0, pz);
      targetCenter.add(pin);

      // Pin 2 (i=1) & Pin 4 (i=3) 作为示范开关信号引脚，预先加隐藏的高亮圆环
      if (i === 1 || i === 3) {
        const ringGeo = new THREE.TorusGeometry(0.038, 0.007, 10, 24);
        const ringMat = new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0 });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.y = Math.PI / 2;
        ring.position.set(0.245, 0, pz);
        targetCenter.add(ring);
        refs.sigPinRings.push(ring);
      }
    });

    // 可拔插的 4P 母壳连接器 + 四色导线（白、黄、黑、红）
    const plugGroup = new THREE.Group();
    plugGroup.position.set(0.18, 0, 0); // 初始插在公头上，Step 2 沿 +X 拔出
    targetCenter.add(plugGroup);
    refs.plugGroup = plugGroup;

    const plugBody = makeBox(0.18, 0.14, 0.32, 0xfef3c7, { edgeColor: 0x92400e });
    plugBody.position.set(0.09, 0, 0);
    plugGroup.add(plugBody);

    // 清晰可见的 3D 锁扣（位于胶壳顶部朝上，带两侧导向筋 + 中央按压凸台 + 暗色锁槽）
    const latchGrp = new THREE.Group();
    const lRailL = makeBox(0.15, 0.036, 0.026, 0xf59e0b, { edgeColor: 0x78350f });
    lRailL.position.set(0.09, 0.084, 0.058);
    const lRailR = makeBox(0.15, 0.036, 0.026, 0xf59e0b, { edgeColor: 0x78350f });
    lRailR.position.set(0.09, 0.084, -0.058);
    const lTab = makeBox(0.13, 0.026, 0.092, 0xfbbf24, { edgeColor: 0x78350f });
    lTab.position.set(0.085, 0.088, 0);
    const lNotch = makeBox(0.05, 0.018, 0.062, 0x78350f, { edgeColor: 0x451a03 });
    lNotch.position.set(0.045, 0.098, 0);
    latchGrp.add(lRailL, lRailR, lTab, lNotch);
    plugGroup.add(latchGrp);
    refs.plugLatch = lTab;

    const wireColors = [0xf8fafc, 0xfacc15, 0x1e293b, 0xef4444];
    pinZs.forEach((pz, i) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.18, 0, pz),
        new THREE.Vector3(0.38, -0.05 + i * 0.02, pz * 1.1),
        new THREE.Vector3(0.55, -0.25, pz * 0.7),
        new THREE.Vector3(0.62, -0.65, 0)
      ]);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 16, 0.014, 8, false),
        new THREE.MeshStandardMaterial({ color: wireColors[i], roughness: 0.45 })
      );
      plugGroup.add(tube);
    });

    // 3. 拍照手机（Step 3 出场：本地 +Z 为屏幕面朝向相机，-Z 为后置镜头模组朝向连接器）
    const phone = new THREE.Group();
    const phoneBody = makeBox(0.24, 0.44, 0.03, 0x0f172a, { edgeColor: 0x475569, roughness: 0.35 });
    phone.add(phoneBody);

    const pCanvas = document.createElement('canvas');
    pCanvas.width = 180; pCanvas.height = 320;
    refs.phoneCanvas = pCanvas;
    refs.phoneCtx = pCanvas.getContext('2d');
    refs.phoneTex = new THREE.CanvasTexture(pCanvas);
    const screenPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.21, 0.38),
      new THREE.MeshBasicMaterial({ map: refs.phoneTex })
    );
    screenPlane.position.set(0, 0, 0.016);
    phone.add(screenPlane);
    updatePhoneScreen('idle');

    const flashPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.21, 0.38),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 })
    );
    flashPlane.position.set(0, 0, 0.0175);
    phone.add(flashPlane);
    refs.phoneFlashMat = flashPlane.material;

    // 背面镜头模组 + 闪光灯（-Z，朝向连接器）
    const camBump = makeBox(0.085, 0.11, 0.012, 0x1e293b, { edgeColor: 0x64748b });
    camBump.position.set(-0.055, 0.14, -0.019);
    phone.add(camBump);
    [0.168, 0.118].forEach(ly => {
      const lens = makeCyl(0.018, 0.018, 0.008, 16, 0x38bdf8, { metalness: 0.8, roughness: 0.15 });
      lens.rotation.x = Math.PI / 2;
      lens.position.set(-0.072, ly, -0.026);
      phone.add(lens);
    });
    const ledDot = new THREE.Mesh(
      new THREE.CircleGeometry(0.012, 16),
      new THREE.MeshBasicMaterial({ color: 0xfef9c3, side: THREE.DoubleSide })
    );
    ledDot.position.set(-0.032, 0.145, -0.027);
    phone.add(ledDot);

    // 拍照闪光灯锥形光束（从背面镜头朝 -Z 射向连接器）
    const beamGeo = new THREE.ConeGeometry(0.28, 0.65, 24, 1, true);
    beamGeo.rotateX(Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamMesh.position.set(-0.032, 0.14, -0.34);
    phone.add(beamMesh);
    refs.phoneBeamMat = beamMat;

    phone.visible = false;
    scene.add(phone);
    refs.phoneGroup = phone;

    // 4. 数字万用表 + 旋转挡位开关 + 红黑表笔（仅在 Step 4-5 出场，置于 COP 旁侧，绝不遮挡按钮与针脚）
    const meter = new THREE.Group();
    meter.position.set(0.18, 0.02, 0.45);
    meter.rotation.y = -2.92;
    meter.visible = false;
    scene.add(meter);
    refs.meter = meter;

    // 黄色防摔保护壳 + 深灰机身
    const holster = makeBox(0.66, 1.15, 0.24, 0xf59e0b, { edgeColor: 0x92400e, roughness: 0.6 });
    meter.add(holster);
    const meterFace = makeBox(0.58, 1.06, 0.25, 0x334155, { edgeColor: 0x0f172a, roughness: 0.5 });
    meter.add(meterFace);

    // LCD 显示屏
    const lcdCanvas = document.createElement('canvas');
    lcdCanvas.width = 256; lcdCanvas.height = 128;
    refs.lcdCanvas = lcdCanvas;
    refs.lcdCtx = lcdCanvas.getContext('2d');
    refs.lcdTex = new THREE.CanvasTexture(lcdCanvas);
    const lcdMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.23),
      new THREE.MeshBasicMaterial({ map: refs.lcdTex })
    );
    lcdMesh.position.set(0, 0.34, 0.13);
    meter.add(lcdMesh);
    updateLCD('off');

    // 旋钮刻度盘
    const dialPlate = new THREE.Mesh(
      new THREE.CircleGeometry(0.22, 32),
      new THREE.MeshBasicMaterial({ map: makeDialTexture() })
    );
    dialPlate.position.set(0, -0.04, 0.13);
    meter.add(dialPlate);

    // 可旋转的档位旋钮
    const dialPivot = new THREE.Group();
    dialPivot.position.set(0, -0.04, 0.145);
    meter.add(dialPivot);
    refs.dialPivot = dialPivot;

    const knobBase = makeCyl(0.11, 0.12, 0.04, 24, 0x1e293b, { edges: true });
    knobBase.rotation.x = Math.PI / 2;
    dialPivot.add(knobBase);
    const knobBar = makeBox(0.20, 0.035, 0.05, 0x475569, { edgeColor: 0xf8fafc });
    dialPivot.add(knobBar);
    const knobTip = makeBox(0.05, 0.038, 0.055, 0x22c55e, { edges: false });
    knobTip.position.set(0.08, 0, 0);
    dialPivot.add(knobTip);

    // 3D 蜂鸣声波环（在万用表上方脉冲扩散）
    refs.waveRings = [];
    for (let i = 0; i < 3; i++) {
      const wg = new THREE.RingGeometry(0.14, 0.17, 32);
      const wm = new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0, side: THREE.DoubleSide });
      const wMesh = new THREE.Mesh(wg, wm);
      wMesh.position.set(0, 0.65, 0.14);
      meter.add(wMesh);
      refs.waveRings.push(wMesh);
    }

    // 5. 红黑表笔（笔尖顶点精准位于局部原点 (0,0,0)，手柄严格沿 +X 向外延伸，绝不穿模）
    function makeProbe(handleColor) {
      const g = new THREE.Group();
      const tip = makeCyl(0.009, 0.001, 0.12, 12, 0xe2e8f0, { metalness: 0.85, roughness: 0.2 });
      tip.rotation.z = -Math.PI / 2;
      tip.position.set(0.06, 0, 0); // 尖端精准在 (0, 0, 0)，底端在 (0.12, 0, 0)
      const collar = makeCyl(0.026, 0.014, 0.04, 12, handleColor, { edges: true });
      collar.rotation.z = -Math.PI / 2;
      collar.position.set(0.14, 0, 0);
      const handle = makeCyl(0.024, 0.024, 0.36, 12, handleColor, { edges: true });
      handle.rotation.z = -Math.PI / 2;
      handle.position.set(0.34, 0, 0);
      g.add(tip, collar, handle);
      g.visible = false;
      scene.add(g);
      return g;
    }
    refs.redProbe = makeProbe(0xef4444);
    refs.blackProbe = makeProbe(0x1e293b);

    // 保存 3D 锚点用于 2D HUD 线条标注
    refs.anchors = {
      copPanel: copPanel,
      targetBtn: targetCenter,
      plug: plugBody,
      phone: phoneBody,
      dial: dialPivot,
      meter: meterFace,
      pressFinger: refs.pressFinger || targetCenter,
      sigPin: refs.sigPinRings[0] || targetCenter
    };
  }

  /* ---------- 相机机位预设（6 步：含进入电梯走入视角） ---------- */
  const CAM_POSES = [
    { pos: new THREE.Vector3(0.0, 0.25, 5.20), target: new THREE.Vector3(0.0, 0.05, 0.80) },      // Step 1: 门外看电梯门打开
    { pos: new THREE.Vector3(-0.9, 0.55, 2.35), target: new THREE.Vector3(1.45, -0.18, 0.25) },   // Step 2: 打开 COP
    { pos: new THREE.Vector3(0.75, 0.30, -0.95), target: new THREE.Vector3(1.45, -0.12, 0.65) },  // Step 3: COP 背面拔线束
    { pos: new THREE.Vector3(0.45, 0.22, -1.62), target: new THREE.Vector3(1.12, -0.14, 0.56) },  // Step 4: 连拍 2 张
    { pos: new THREE.Vector3(-0.38, 0.20, -2.05), target: new THREE.Vector3(0.18, -0.20, 0.45) }, // Step 5: 万用表正面全景
    { pos: new THREE.Vector3(-0.05, 0.35, -2.10), target: new THREE.Vector3(0.75, -0.22, 0.60) }  // Step 6: 背面测量+蜂鸣
  ];

  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp01(x) { return Math.max(0, Math.min(1, x)); }
  function easeInOut(t) { t = clamp01(t); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

  /* ---------- 根据当前 stepIdx 和 stepTime 更新 3D 状态 ---------- */
  function applyAnimation(dt) {
    const dur = STEP_DURATIONS[stepIdx];
    const p = clamp01(stepTime / dur);

    // 0. 电梯门开合（仅在 Step 0 显示并滑开，之后隐藏避免遮挡轿厢内机位）
    if (refs.doorGroup) {
      refs.doorGroup.visible = (stepIdx === 0);
      if (stepIdx === 0) {
        const dOpen = easeInOut((p - 0.08) / 0.32);
        refs.doorL.position.x = -1.08 - dOpen * 1.12;
        refs.doorR.position.x = 1.08 + dOpen * 1.12;
      }
    }

    // 1. COP 门开合：Step 0 关闭；Step 1 从 0 -> 108°；Step 2..5 保持打开 108°
    const openAngle = THREE.MathUtils.degToRad(108);
    if (stepIdx === 0) {
      refs.copDoorPivot.rotation.y = 0;
      refs.copHandle.rotation.x = 0;
    } else if (stepIdx === 1) {
      const e = easeInOut((p - 0.18) / 0.65);
      refs.copDoorPivot.rotation.y = openAngle * e;
      refs.copHandle.rotation.x = easeInOut(p / 0.2) * (Math.PI / 2);
    } else {
      refs.copDoorPivot.rotation.y = openAngle;
      refs.copHandle.rotation.x = Math.PI / 2;
    }

    // 2. 插头拔出：Step 0-1 在位；Step 2 从 0.18 -> 0.62 拔出；Step 5 下移让出空间
    if (stepIdx <= 1) {
      refs.plugGroup.position.set(0.18, 0, 0);
    } else if (stepIdx === 2) {
      const e = easeInOut((p - 0.2) / 0.55);
      refs.plugGroup.position.set(0.18 + e * 0.42, -e * 0.14, e * 0.10);
    } else if (stepIdx === 5) {
      refs.plugGroup.position.set(0.62, -0.26, 0.10);
    } else {
      refs.plugGroup.position.set(0.60, -0.14, 0.10);
    }

    // 3. 拍照手机：Step 3 连续拍 2 张（1/2 线束端胶壳与线色 -> 抬高对准 2/2 按钮端 4P 针座）
    if (stepIdx === 3) {
      refs.phoneGroup.visible = true;
      const enter = easeInOut(p / 0.14);
      const exit = p > 0.92 ? easeInOut((p - 0.92) / 0.08) : 0;
      const drop = (1 - enter + exit) * 0.45;

      // 0.00..0.48 拍 1/2 线束端胶壳；0.48..0.60 平滑上移；0.60..1.00 拍 2/2 按钮端 4P 针座
      const shiftT = easeInOut((p - 0.46) / 0.14);
      const lowPos = new THREE.Vector3(0.64, -0.10 - drop, -0.22);
      const highPos = new THREE.Vector3(0.64, 0.16 - drop, -0.22);
      const phonePos = lowPos.clone().lerp(highPos, shiftT);
      refs.phoneGroup.position.copy(phonePos);

      // 背面镜头（-Z）分别对准 4P 胶壳与按钮端针座，屏幕（+Z）朝向观众相机
      const plugWorld = new THREE.Vector3();
      const hdrWorld = new THREE.Vector3();
      refs.anchors.plug.getWorldPosition(plugWorld);
      refs.anchors.targetBtn.getWorldPosition(hdrWorld);
      const targetWorld = plugWorld.lerp(hdrWorld, shiftT);
      const camAim = new THREE.Vector3(
        phonePos.x + (phonePos.x - targetWorld.x),
        phonePos.y + 0.06,
        phonePos.z + (phonePos.z - targetWorld.z)
      );
      refs.phoneGroup.lookAt(camAim);

      // 两次快门状态与闪光动画
      let flash = 0;
      if (p < 0.22) {
        updatePhoneScreen('plug_idle');
      } else if (p < 0.30) {
        updatePhoneScreen('plug_focus');
      } else if (p < 0.48) {
        updatePhoneScreen('plug_saved');
        if (p < 0.39) flash = Math.sin(((p - 0.30) / 0.09) * Math.PI);
      } else if (p < 0.62) {
        updatePhoneScreen('hdr_idle');
      } else if (p < 0.72) {
        updatePhoneScreen('hdr_focus');
      } else {
        updatePhoneScreen('hdr_saved');
        if (p < 0.81) flash = Math.sin(((p - 0.72) / 0.09) * Math.PI);
      }
      refs.phoneFlashMat.opacity = flash * 0.72;
      if (refs.phoneBeamMat) refs.phoneBeamMat.opacity = flash * 0.45;
    } else {
      refs.phoneGroup.visible = false;
      refs.phoneFlashMat.opacity = 0;
      if (refs.phoneBeamMat) refs.phoneBeamMat.opacity = 0;
    }

    // 4. 万用表显示时机、旋钮角度 & LCD 状态
    // 仅在 Step 4 & Step 5 显示万用表，避免遮挡前面步骤
    if (refs.meter) refs.meter.visible = (stepIdx >= 4);
    const angOff = 2.26;
    const angBeep = -1.50;
    if (stepIdx < 4) {
      refs.dialPivot.rotation.z = angOff;
      updateLCD('off');
    } else if (stepIdx === 4) {
      const e = easeInOut((p - 0.15) / 0.45);
      refs.dialPivot.rotation.z = lerp(angOff, angBeep, e);
      if (p < 0.55) {
        updateLCD('off');
      } else if (p > 0.68 && p < 0.86) {
        updateLCD('beep'); // 短接试响一下
      } else {
        updateLCD('diode_ol');
      }
    } else {
      refs.dialPivot.rotation.z = angBeep;
    }

    // 5. 表笔位置、按钮按压与蜂鸣信号动画 (Step 3 试响 & Step 4 实测)
    refs.copDoorPivot.updateMatrixWorld(true);
    const getPinWorld = (pinIndex) => {
      // pinZs 严格与编号牌 1..4 对齐；pinIndex 0->1号脚, 1->2号脚, 2->3号脚, 3->4号脚
      const pz = [0.105, 0.035, -0.035, -0.105][pinIndex];
      // targetCenter 在 (0.28, 0.05, -0.64)，公针顶端在 targetCenter 本地 x = 0.24 -> 0.28 + 0.24 = 0.52
      const local = new THREE.Vector3(0.525, 0.05, pz - 0.64);
      return refs.copDoorPivot.localToWorld(local);
    };
    const orientProbe = (probe, tipWorld, dirWorld) => {
      probe.position.copy(tipWorld);
      const d = dirWorld.clone().normalize();
      probe.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), d);
    };
    // 打开的 COP 门背面朝外法线向量（指向镜头）
    const outNormal = new THREE.Vector3(1, 0, 0)
      .applyQuaternion(refs.copDoorPivot.getWorldQuaternion(new THREE.Quaternion()))
      .normalize();
    // 门背面局部左/右向量（面向门背面视角，+Z 在左，-Z 在右）
    const sideLeft = new THREE.Vector3(0, 0, 1)
      .applyQuaternion(refs.copDoorPivot.getWorldQuaternion(new THREE.Quaternion()))
      .normalize();

    const showWaves = (active, phase) => {
      refs.waveRings.forEach((r, idx) => {
        if (!active) {
          r.material.opacity = 0;
          return;
        }
        const t = (phase * 1.8 + idx * 0.33) % 1;
        const s = 0.8 + t * 2.2;
        r.scale.setScalar(s);
        r.material.opacity = (1 - t) * 0.85;
      });
    };

    if (stepIdx === 4 && p > 0.62) {
      // 表笔短接试响（置于万用表正前方上方，向外张开不交叉穿模）
      refs.redProbe.visible = true;
      refs.blackProbe.visible = true;
      const meet = new THREE.Vector3(0.05, 0.38, 0.02);
      orientProbe(refs.blackProbe, meet, new THREE.Vector3(-0.7, 0.45, -0.55));
      orientProbe(refs.redProbe, meet.clone().add(new THREE.Vector3(0.015, 0, 0)), new THREE.Vector3(0.7, 0.45, -0.55));
      showWaves(p > 0.68 && p < 0.88, p);
      refs.sigPinRings.forEach(r => r.material.opacity = 0);
      refs.buttonPlunger.position.x = -0.08;
      if (refs.pressFinger) refs.pressFinger.visible = false;
      if (refs.buttonLedMat) { refs.buttonLedMat.color.setHex(0x38bdf8); refs.buttonLedMat.emissive.setHex(0x0284c7); refs.buttonLedMat.emissiveIntensity = 0.35; }
    } else if (stepIdx === 5) {
      // 完整 4 阶段：
      //   p=0.00..0.30: 相机切到 COP 正面，3D 手指按下按钮并保持按住
      //   p=0.30..0.46: 相机沿圆弧绕过打开的门边回到背面测量视角（手指始终保持按住）
      //   p=0.46..0.66: 保持按住，黑/红表笔先试触非信号脚 Pin 1 & 2 (OL，不响)
      //   p=0.66..1.00: 保持按住，表笔移至信号脚 Pin 2 & 4 -> 蜂鸣 BEEP !
      const p1 = getPinWorld(0);
      const p2 = getPinWorld(1);
      const p4 = getPinWorld(3);

      const leftProbeDir = outNormal.clone().multiplyScalar(0.85).addScaledVector(sideLeft, 0.55).add(new THREE.Vector3(0, 0.25, 0));
      const rightProbeDir = outNormal.clone().multiplyScalar(0.85).addScaledVector(sideLeft, -0.55).add(new THREE.Vector3(0, 0.25, 0));

      const pressIn = easeInOut((p - 0.06) / 0.14);
      const pressHold = p > 0.03 && p < 0.99;
      refs.buttonPlunger.position.x = -0.08 + pressIn * 0.03;
      if (refs.pressFinger) {
        refs.pressFinger.visible = pressHold;
        refs.pressFinger.position.x = -0.25 + pressIn * 0.16;
      }
      if (refs.buttonLedMat) {
        if (pressHold && pressIn > 0.5) {
          refs.buttonLedMat.color.setHex(0x34d399);
          refs.buttonLedMat.emissive.setHex(0x059669);
          refs.buttonLedMat.emissiveIntensity = 0.95;
        } else {
          refs.buttonLedMat.color.setHex(0x38bdf8);
          refs.buttonLedMat.emissive.setHex(0x0284c7);
          refs.buttonLedMat.emissiveIntensity = 0.35;
        }
      }

      if (p < 0.46) {
        refs.redProbe.visible = false;
        refs.blackProbe.visible = false;
        updateLCD('diode_ol');
        showWaves(false, 0);
        refs.sigPinRings.forEach(r => r.material.opacity = 0);
      } else if (p < 0.66) {
        refs.blackProbe.visible = true;
        refs.redProbe.visible = true;
        orientProbe(refs.blackProbe, p1, leftProbeDir);
        orientProbe(refs.redProbe, p2, rightProbeDir);
        updateLCD('diode_ol');
        showWaves(false, 0);
        refs.sigPinRings.forEach(r => r.material.opacity = 0);
      } else {
        refs.blackProbe.visible = true;
        refs.redProbe.visible = true;
        const moveT = easeInOut((p - 0.66) / 0.12);
        const lift = Math.sin(moveT * Math.PI) * 0.06;
        const blkTip = p1.clone().lerp(p2, moveT).addScaledVector(outNormal, lift);
        const redTip = p2.clone().lerp(p4, moveT).addScaledVector(outNormal, lift);
        orientProbe(refs.blackProbe, blkTip, leftProbeDir);
        orientProbe(refs.redProbe, redTip, rightProbeDir);

        if (moveT > 0.90) {
          updateLCD('beep');
          showWaves(true, p * 2.5);
          const pulse = 0.55 + 0.45 * Math.sin(p * 28);
          refs.sigPinRings.forEach(r => r.material.opacity = pulse);
          if (!beepPlayedForStep) {
            beepPlayedForStep = true;
            playShortBeep();
          }
        } else {
          updateLCD('diode_ol');
          showWaves(false, 0);
          refs.sigPinRings.forEach(r => r.material.opacity = 0);
        }
      }
    } else {
      refs.redProbe.visible = false;
      refs.blackProbe.visible = false;
      refs.buttonPlunger.position.x = -0.08;
      if (refs.pressFinger) refs.pressFinger.visible = false;
      if (refs.buttonLedMat) { refs.buttonLedMat.color.setHex(0x38bdf8); refs.buttonLedMat.emissive.setHex(0x0284c7); refs.buttonLedMat.emissiveIntensity = 0.35; }
      showWaves(false, 0);
      refs.sigPinRings.forEach(r => r.material.opacity = 0);
    }

    // 6. 相机平滑跟随当前分镜
    if (!userOrbited && controls) {
      if (stepIdx === 0) {
        // 新 Step 1「进入电梯」：门外等待 -> 电梯门打开 -> 第一人称走进轿厢并面向 COP 面板
        const outsidePos = new THREE.Vector3(0.0, 0.25, 5.20);
        const outsideTgt = new THREE.Vector3(0.0, 0.05, 0.80);
        const insidePos = new THREE.Vector3(-0.55, 0.32, 1.65);
        const insideTgt = new THREE.Vector3(1.85, 0.05, 0.25);
        const walkT = easeInOut((p - 0.36) / 0.56);
        const bob = (p > 0.36 && p < 0.92) ? Math.sin(walkT * Math.PI * 5) * 0.045 : 0;
        const desiredPos = outsidePos.clone().lerp(insidePos, walkT);
        desiredPos.y += bob;
        const desiredTgt = outsideTgt.clone().lerp(insideTgt, easeInOut((p - 0.52) / 0.42));
        camera.position.lerp(desiredPos, Math.min(1, dt * 6));
        controls.target.lerp(desiredTgt, Math.min(1, dt * 6));
      } else if (stepIdx === 5) {
        const frontPos = new THREE.Vector3(1.12, 0.28, 2.38);
        const frontTgt = new THREE.Vector3(1.38, -0.04, 1.15);
        const arcCtrl = new THREE.Vector3(-0.95, 0.42, 0.40);
        const rearPos = CAM_POSES[5].pos;
        const rearTgt = CAM_POSES[5].target;
        if (p < 0.30) {
          const f = Math.min(1, dt * 4.5);
          camera.position.lerp(frontPos, f);
          controls.target.lerp(frontTgt, f);
        } else if (p < 0.46) {
          const s = easeInOut((p - 0.30) / 0.16);
          const inv = 1 - s;
          camera.position.set(
            inv * inv * frontPos.x + 2 * inv * s * arcCtrl.x + s * s * rearPos.x,
            inv * inv * frontPos.y + 2 * inv * s * arcCtrl.y + s * s * rearPos.y,
            inv * inv * frontPos.z + 2 * inv * s * arcCtrl.z + s * s * rearPos.z
          );
          controls.target.copy(frontTgt).lerp(rearTgt, s);
        } else {
          const f = Math.min(1, dt * 4.0);
          camera.position.lerp(rearPos, f);
          controls.target.lerp(rearTgt, f);
        }
      } else {
        const pose = CAM_POSES[stepIdx];
        const f = Math.min(1, dt * 3.2);
        camera.position.lerp(pose.pos, f);
        controls.target.lerp(pose.target, f);
      }
    }
    if (controls) controls.update();
  }

  /* ---------- 3D 点投影到 2D 清晰工程标注 ---------- */
  function updateCallouts() {
    const layer = document.getElementById('surveyCallouts');
    const stage = container();
    if (!layer || !stage || !camera) return;
    const W = stage.clientWidth, H = stage.clientHeight;
    if (!W || !H) return;

    const t = (typeof SURVEY_I18N !== 'undefined' && window.__SURVEY_LANG__)
      ? (SURVEY_I18N[window.__SURVEY_LANG__] || SURVEY_I18N['zh-CN'])
      : null;
    if (!t) return;

    // 根据当前步骤决定要突出显示哪些标注，并错开位置避免重叠或被字幕栏遮挡
    const activeDefs = [];
    if (stepIdx === 0) {
      const p0 = stepTime / STEP_DURATIONS[0];
      if (p0 < 0.55) {
        activeDefs.push({ obj: refs.doorL, text: t.calloutDoor || t.calloutCOP, dy: -20 });
      } else {
        activeDefs.push({ obj: refs.anchors.copPanel, text: t.calloutCOP, dy: -46 });
      }
    } else if (stepIdx === 1) {
      activeDefs.push({ obj: refs.anchors.copPanel, text: t.calloutCOP, dy: -68 });
      activeDefs.push({ obj: refs.anchors.targetBtn, text: t.calloutBtn, dy: 16 });
    } else if (stepIdx === 2) {
      activeDefs.push({ obj: refs.anchors.targetBtn, text: t.calloutBtn, dy: -98 });
      activeDefs.push({ obj: refs.plugLatch || refs.anchors.plug, text: t.calloutLatch || t.calloutConn, dy: 42 });
    } else if (stepIdx === 3) {
      const p3 = stepTime / STEP_DURATIONS[3];
      activeDefs.push({ obj: refs.anchors.phone, text: t.calloutCam, dy: -120, accent: p3 > 0.72 });
      if (p3 < 0.48) {
        activeDefs.push({ obj: refs.plugLatch || refs.anchors.plug, text: t.calloutLatch || t.calloutConn, dy: 28, flip: true });
      } else {
        activeDefs.push({ obj: refs.anchors.targetBtn, text: t.calloutHeader || t.calloutConn, dy: -88 });
      }
    } else if (stepIdx === 4) {
      activeDefs.push({ obj: refs.anchors.dial, text: t.calloutDial, dy: 20 });
      activeDefs.push({ obj: refs.anchors.meter, text: t.calloutMeter, dy: -88 });
    } else if (stepIdx === 5) {
      const p5 = stepTime / STEP_DURATIONS[5];
      if (p5 < 0.32) {
        activeDefs.push({ obj: refs.anchors.pressFinger, text: t.calloutPress, dy: -46, accent: true });
      } else if (p5 >= 0.46) {
        activeDefs.push({ obj: refs.anchors.meter, text: t.calloutMeter, dy: -165 });
        activeDefs.push({ obj: refs.plugLatch || refs.anchors.plug, text: t.calloutLatch || t.calloutConn, dy: 54 });
        if (p5 > 0.78) {
          activeDefs.push({ obj: refs.anchors.sigPin, text: t.calloutSig, accent: true, dy: 30 });
        }
      }
    }

    const subBar = document.getElementById('surveySubtitleBar');
    const bottomSafeY = H - ((subBar && subBar.offsetHeight) ? subBar.offsetHeight + 30 : 120);

    const v = new THREE.Vector3();
    layer.innerHTML = activeDefs.map(def => {
      if (!def.obj) return '';
      def.obj.getWorldPosition(v);
      v.project(camera);
      if (v.z > 1) return '';
      let x = (v.x * 0.5 + 0.5) * W;
      let y = (-v.y * 0.5 + 0.5) * H + (def.dy || 0);
      if (x < 10 || x > W - 10) return '';
      y = Math.max(24, Math.min(bottomSafeY, y));
      const flip = (def.flip !== undefined ? def.flip : x > W * 0.68) ? ' flip' : '';
      return `<div class="sc-tag${def.accent ? ' accent' : ''}${flip}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px">
        <span class="sc-dot"></span><span class="sc-line"></span><span class="sc-txt">${def.text}</span>
      </div>`;
    }).join('');
  }

  /* ---------- 初始化与控制 API ---------- */
  function init() {
    if (initialized) return;
    const el = container();
    if (!el || typeof THREE === 'undefined') return;
    initialized = true;

    const w = el.clientWidth || 860, h = el.clientHeight || 420;
    camera = new THREE.PerspectiveCamera(40, w / h, 0.05, 60);
    camera.position.copy(CAM_POSES[0].pos);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    el.appendChild(renderer.domElement);

    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.8;
    controls.maxDistance = 8.0;
    controls.target.copy(CAM_POSES[0].target);
    controls.addEventListener('start', () => { userOrbited = true; });

    buildScene();

    window.addEventListener('resize', resize);
  }

  function resize() {
    const el = container();
    if (!el || !renderer || !camera) return;
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  let onStepChangeCb = null;

  function setStep(idx, resetTime = true) {
    stepIdx = Math.max(0, Math.min(STEP_DURATIONS.length - 1, idx));
    if (resetTime) stepTime = 0;
    beepPlayedForStep = false;
    userOrbited = false;
    if (onStepChangeCb) onStepChangeCb(stepIdx);
  }

  function loop(ts) {
    if (!running) return;
    animId = requestAnimationFrame(loop);
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    if (playing) {
      stepTime += dt;
      if (stepTime >= STEP_DURATIONS[stepIdx]) {
        if (stepIdx < STEP_DURATIONS.length - 1) {
          setStep(stepIdx + 1, true);
        } else {
          // 停留在最后一步结果高亮状态，方便用户查看与旋转细节
          stepTime = STEP_DURATIONS[stepIdx] - 0.01;
          playing = false;
          if (onStepChangeCb) onStepChangeCb(stepIdx, true);
        }
      }
    }

    applyAnimation(dt);
    renderer.render(scene, camera);
    updateCallouts();
  }

  function start(cb) {
    if (cb) onStepChangeCb = cb;
    init();
    resize();
    running = true;
    lastTs = 0;
    cancelAnimationFrame(animId);
    animId = requestAnimationFrame(loop);
  }

  function stop() {
    running = false;
    cancelAnimationFrame(animId);
  }

  function setPlaying(val) {
    playing = !!val;
    if (playing && stepIdx === STEP_DURATIONS.length - 1 && stepTime >= STEP_DURATIONS[stepIdx] - 0.05) {
      setStep(0, true);
    }
  }

  function replay() {
    setStep(0, true);
    playing = true;
  }

  function resetCamera() {
    userOrbited = false;
  }

  function setSound(enabled) {
    soundEnabled = !!enabled;
    if (soundEnabled && stepIdx === 5 && stepTime / STEP_DURATIONS[5] > 0.78) {
      playShortBeep();
    }
  }

  function getState() {
    return { stepIdx, playing, soundEnabled, totalSteps: STEP_DURATIONS.length };
  }

  return { start, stop, setStep, setPlaying, replay, resetCamera, setSound, getState, resize };
})();
