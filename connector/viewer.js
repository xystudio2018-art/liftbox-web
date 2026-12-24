/* 交互式 3D 连接器查看器 — Three.js + OrbitControls
 * 点击任意"公头 3D"图即可打开，支持拖动旋转、滚轮缩放、右键平移、自动旋转
 */

const Viewer = (() => {
  let renderer, scene, camera, controls, model, frameId = null;
  let autoRotate = false;
  let currentKey = null;
  let bound = false;
  const stage = () => document.getElementById('viewerStage');
  const modal = () => document.getElementById('viewerModal');

  function init() {
    const el = stage();
    const w = el.clientWidth || 800, h = el.clientHeight || 560;
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9ca3af);
    camera = new THREE.PerspectiveCamera(40, w / h, 0.0001, 1000);
    camera.position.set(0, 1.6, 3.6);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(renderer.domElement);

    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.8;
    controls.maxDistance = 20;

    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const d1 = new THREE.DirectionalLight(0xffffff, 0.95); d1.position.set(6, 9, 7); scene.add(d1);
    const d2 = new THREE.DirectionalLight(0xffffff, 0.45); d2.position.set(-6, -3, -6); scene.add(d2);
    const d3 = new THREE.DirectionalLight(0xffffff, 0.3); d3.position.set(0, 2, -8); scene.add(d3);

    const grid = new THREE.GridHelper(8, 16, 0x6b7280, 0x9ca3af);
    grid.position.y = -1.2; scene.add(grid);

    window.addEventListener('resize', () => {
      if (modal().hidden) return;
      const s = stage();
      camera.aspect = s.clientWidth / s.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(s.clientWidth, s.clientHeight);
    });
  }

  function clearModel() {
    if (!model) return;
    scene.remove(model);
    model.traverse(o => {
      if (o.isMesh) {
        if (o.geometry) o.geometry.dispose();
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
      }
    });
    model = null;
  }

  function fitModel(obj) {
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    const s = 2.6 / maxDim;
    obj.scale.setScalar(s);
    obj.position.set(-center.x * s, -center.y * s, -center.z * s);
    // 标准展示角度：插入面朝上斜对观察者
    const g = new THREE.Group(); g.add(obj);
    g.rotation.x = 0.95; g.rotation.y = 0.62; g.rotation.z = 0.05;
    scene.add(g);
    model = g;
    camera.position.set(0, 1.6, 3.6);
    controls.target.set(0, 0, 0);
    controls.update();
  }

  function startLoop() {
    if (frameId !== null) return;
    const tick = () => {
      frameId = requestAnimationFrame(tick);
      if (controls) controls.update();
      if (renderer && scene && camera) renderer.render(scene, camera);
    };
    tick();
  }

  function stopLoop() {
    if (frameId !== null) {
      cancelAnimationFrame(frameId);
      frameId = null;
    }
  }

  function load(key) {
    bind();
    currentKey = key;
    const conn = CONNECTORS.find(c => c.key === key);
    const _t = window.t || (k => k);
    document.getElementById('viewerTitle').textContent = (conn ? conn.name : key) + _t('viewerTitleSuffix');
    document.getElementById('viewerLoading').textContent = _t('viewerLoading');
    document.getElementById('viewerLoading').style.display = 'block';
    modal().hidden = false;
    if (!renderer) init();
    clearModel();
    startLoop();

    const url = (window.__MODEL3D_GLB__ && window.__MODEL3D_GLB__[key]) || ('models3d/' + key + '.glb');
    const loader = new THREE.GLTFLoader();
    let failed = false;
    const onFail = err => {
      if (failed || currentKey !== key) return; failed = true;
      const png = (window.__MODEL3D__ && window.__MODEL3D__[key]) || ('models3d/' + key + '.png');
      const el = document.getElementById('viewerLoading');
      el.innerHTML = '<div style="text-align:center;padding:20px;color:#b45309">' +
        '<div style="font-size:14px;margin-bottom:12px">' + _t('viewerFail') + '</div>' +
        '<div style="font-size:11px;color:#94a3b8;margin-bottom:14px">' +
        (err && err.message ? err.message : '') + '</div>' +
        '<img src="' + png + '" style="max-width:360px;max-height:300px;background:#fff;border-radius:10px">' +
        '</div>';
      el.style.display = 'grid';
    };
    loader.load(url, gltf => {
      if (failed || currentKey !== key) return;
      const m = gltf.scene;
      // 移除 KiCad 自动附加的 PCB 板 mesh
      const rem = [];
      m.traverse(o => { if (o.isMesh && o.name && o.name.indexOf('_PCB') >= 0) rem.push(o); });
      rem.forEach(o => { if (o.parent) o.parent.remove(o); });
      // 上色：LG4 保留 JAE 浅棕 + 银针，其余保持尼龙白 + 金属针
      let idx = 0;
      m.traverse(o => { if (o.isMesh) {
        if (key === 'LG4') {
          const isPin = o.name && o.name.indexOf('Pin') >= 0;
          o.material = new THREE.MeshStandardMaterial({
            color: isPin ? 0xdce2ea : 0x8f5626,
            metalness: isPin ? 0.28 : 0.04,
            roughness: isPin ? 0.32 : 0.62,
            side: THREE.DoubleSide
          });
        } else {
          const c = [0xe8ebef, 0xb4b9c2, 0x9aa0a8][idx % 3]; idx++;
          o.material = new THREE.MeshStandardMaterial({ color: c, metalness: 0.18, roughness: 0.5, side: THREE.DoubleSide });
        }
      }});
      fitModel(m);
      document.getElementById('viewerLoading').style.display = 'none';
    }, undefined, onFail);
  }

  function close() {
    modal().hidden = true;
    stopLoop();
    autoRotate = false;
    if (controls) controls.autoRotate = false;
    const btn = document.getElementById('viewerAuto');
    if (btn) { btn.dataset.on = '0'; btn.textContent = (window.t ? window.t('viewerAutoOff') : '自动旋转：关'); }
  }

  function bind() {
    if (bound) return;
    bound = true;
    document.getElementById('viewerClose').addEventListener('click', close);
    modal().addEventListener('click', e => { if (e.target.id === 'viewerModal') close(); });
    document.getElementById('viewerReset').addEventListener('click', () => {
      if (!controls) return;
      camera.position.set(0, 1.6, 3.6);
      controls.target.set(0, 0, 0);
      controls.update();
    });
    document.getElementById('viewerAuto').addEventListener('click', e => {
      autoRotate = !autoRotate;
      if (controls) controls.autoRotate = autoRotate;
      e.target.dataset.on = autoRotate ? '1' : '0';
      e.target.textContent = (window.t ? window.t(autoRotate ? 'viewerAutoOn' : 'viewerAutoOff') : ('自动旋转：' + (autoRotate ? '开' : '关')));
    });
    // 3D 图点击打开查看器由 app.js 统一管理（支持懒加载），此处不再重复绑定
  }

  return { init, load, close, bind };
})();

// 兼容同步加载与懒加载两种场景
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => { if (typeof THREE !== 'undefined') Viewer.bind(); });
} else if (typeof THREE !== 'undefined') {
  Viewer.bind();
}
