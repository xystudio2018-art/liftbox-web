/* 卡片选中时的实时 3D 自转（斜 45°）
 * 选中连接器卡片后，把公头静态图替换成小型 Three.js 画布，模型以斜 45° 角度自动绕 Y 轴自转。
 * 切换/取消选中时正确释放 WebGL 资源。
 */
const Card3D = (() => {
  let active = null; // { wrap, renderer, scene, camera, model, frame, key }

  function dispose(item) {
    if (!item) return;
    cancelAnimationFrame(item.frame);
    item.scene.traverse(o => {
      if (o.isMesh) {
        if (o.geometry) o.geometry.dispose();
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
      }
    });
    if (item.renderer) {
      item.renderer.dispose();
      if (item.renderer.domElement && item.renderer.domElement.parentNode) {
        item.renderer.domElement.parentNode.removeChild(item.renderer.domElement);
      }
    }
    // 恢复静态图
    if (item.img && item.img.parentNode) item.img.style.display = '';
  }

  function stop() {
    if (active) { dispose(active); active = null; }
  }

  function start(wrap, key) {
    if (typeof THREE === 'undefined') return;
    stop();
    const img = wrap.querySelector('img.real-3d');
    if (!img) return;

    const url = (window.__MODEL3D_GLB__ && window.__MODEL3D_GLB__[key]) || ('models3d/' + key + '.glb');
    const W = wrap.clientWidth || 120, H = img.clientHeight || 112;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9ca3af);
    const camera = new THREE.PerspectiveCamera(38, W / H, 0.0001, 1000);
    camera.position.set(0, 1.2, 5.5);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setSize(W, H);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.domElement.className = 'card-3d-canvas';
    renderer.domElement.style.cssText = 'display:block;width:100%;height:' + H + 'px;border-radius:8px';
    img.parentNode.insertBefore(renderer.domElement, img);
    img.style.display = 'none';

    scene.add(new THREE.AmbientLight(0xffffff, 0.95));
    const d1 = new THREE.DirectionalLight(0xffffff, 0.9); d1.position.set(6, 9, 7); scene.add(d1);
    const d2 = new THREE.DirectionalLight(0xffffff, 0.4); d2.position.set(-6, -3, -6); scene.add(d2);

    const item = { wrap, key, scene, camera, renderer, img, model: null, frame: 0 };
    active = item;

    const loader = new THREE.GLTFLoader();
    loader.load(url, gltf => {
      if (active !== item) { // 已被替换
        gltf.scene.traverse(o => { if (o.isMesh) { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); } });
        return;
      }
      const m = gltf.scene;
      const rem = [];
      m.traverse(o => { if (o.isMesh && o.name && o.name.indexOf('_PCB') >= 0) rem.push(o); });
      rem.forEach(o => { if (o.parent) o.parent.remove(o); });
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
      const box = new THREE.Box3().setFromObject(m);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      // 按包围球对角线归一化：所有模型（无论细长/方形）旋转时都占视野固定比例
      const diag = size.length() || 1;
      const D = 2.2;                 // 目标包围球直径（场景单位）
      const s = D / diag;
      m.scale.setScalar(s);
      m.position.set(-center.x * s, -center.y * s, -center.z * s);
      // 复合旋转：外层绕 Y 轴自转（看四周），内层绕 X 轴俯仰摆动（看顶部/底部）
      // 单层固定轴旋转永远有盲区（与轴垂直的面始终平行视线），复合运动才能遍历所有面
      const yaw = new THREE.Group();          // 水平自转
      const pitch = new THREE.Group();        // 俯仰摆动
      pitch.add(m);
      yaw.add(pitch);
      yaw.rotation.y = Math.PI / 4;           // 起始 45°
      pitch.rotation.x = -0.5;                // 初始略微俯视
      scene.add(yaw);
      item.model = yaw;
      item.pitch = pitch;
      item.t = 0;
      // 相机距离：让包围球直径占视野约 80%（fill=0.8），占比一致且旋转不裁切
      const fov = camera.fov * Math.PI / 180;
      const aspect = camera.aspect || 1;
      const vFov = Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * aspect));
      const dist = (D / 2) / Math.sin(vFov / 2) / 0.88;
      camera.position.set(0, dist * 0.22, dist);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
    }, undefined, () => {
      // 加载失败：恢复静态图
      if (active === item) { img.style.display = ''; if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement); }
    });

    const animate = () => {
      if (active !== item) return;
      item.frame = requestAnimationFrame(animate);
      if (item.model) {
        item.t = (item.t || 0) + 0.012;
        item.model.rotation.y = Math.PI / 4 + item.t;              // 绕 Y 轴匀速自转
        // 俯仰摆动：频率 1.2，约 5 秒一个完整周期，覆盖 ±63°（顶部与底部）
        if (item.pitch) item.pitch.rotation.x = Math.sin(item.t * 1.2) * 1.1;
      }
      renderer.render(scene, camera);
    };
    animate();
  }

  return { start, stop };
})();
