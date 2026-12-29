const colors = [0x173dc2, 0xc74b24, 0x096c54, 0xcda976, 0x293544, 0x791c3a, 0xf2eee3];
const reduced = matchMedia('(prefers-reduced-motion:reduce)');

async function mount(host, spinOnLoad) {
  const [THREE, { GLTFLoader }, { RoomEnvironment }] = await Promise.all([
    import('three'),
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/environments/RoomEnvironment.js'),
  ]);
  const poster = host.closest('.spotlight');
  const target = poster || host;
  const gltf = await new GLTFLoader().loadAsync('/models/' + host.dataset.model + '.glb');
  const model = gltf.scene;
  const shade = model.getObjectByName('Shade');
  const materials = new Set();
  model.traverse((mesh) => {
    if (mesh.material?.name === 'finish') materials.add(mesh.material);
  });
  const renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
  });
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  renderer.setPixelRatio(Math.min(1.75, devicePixelRatio));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const rig = new THREE.Group();
  const bounds = new THREE.Box3().setFromObject(model);
  const extent = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  model.position.sub(center);
  rig.add(model);
  scene.add(rig);
  const radius = Math.max(extent.x, extent.y, extent.z) * (poster ? 0.56 : 0.74);
  const camera = new THREE.OrthographicCamera(-radius, radius, radius, -radius, 0.01, 60);
  camera.position.set(poster ? 1 : 4, poster ? 1.7 : 3, 10);
  camera.lookAt(0, 0, 0);
  const generator = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const texture = generator.fromScene(room, 0.045);
  room.dispose();
  generator.dispose();
  scene.environment = texture.texture;
  scene.environmentIntensity = 0.68;
  const key = new THREE.DirectionalLight(0xfff6e8, 2.3);
  key.position.set(-3, 6, 4);
  const rim = new THREE.DirectionalLight(0xd9eaff, 2.3);
  rim.position.set(4, 3, -4);
  scene.add(key, rim);
  const startColor = new THREE.Color(),
    endColor = new THREE.Color();
  let frame,
    started,
    heading = 0,
    startAngle = 0;
  const draw = () => renderer.render(scene, camera);
  function animate(now) {
    const t = reduced.matches ? 1 : Math.min(1, (now - started) / 820);
    const ease = t * t * (3 - 2 * t);
    for (const m of materials) m.color.lerpColors(startColor, endColor, ease);
    if (!poster) {
      rig.rotation.y = startAngle + (heading - startAngle) * ease;
      rig.rotation.x = -0.09 * Math.sin(Math.PI * t);
    } else if (shade) {
      shade.rotation.y = startAngle + (heading - startAngle) * ease;
      shade.rotation.z = 0.21 * Math.sin(t * Math.PI * 2) * Math.sin(t * Math.PI);
      shade.rotation.x = -0.18 * Math.sin(t * Math.PI);
      key.position.x = -3 + 6 * Math.sin(Math.PI * t);
    }
    draw();
    if (t < 1) frame = requestAnimationFrame(animate);
  }
  function change(first = false) {
    cancelAnimationFrame(frame);
    startColor.copy(materials.values().next().value?.color || endColor);
    endColor.setHex(colors[Number(target.dataset.finish) - 1] ?? colors[0]);
    startAngle = poster ? shade?.rotation.y || 0 : rig.rotation.y;
    heading = first ? 0 : startAngle + 2 * Math.PI;
    started = performance.now() - (first ? 820 : 0);
    animate(performance.now());
  }
  function resize() {
    const side = Math.min(850, host.clientWidth);
    if (side) {
      renderer.setSize(side, side, false);
      draw();
    }
  }
  function lighting() {
    const dark = document.documentElement.dataset.theme === 'dark';
    renderer.toneMappingExposure = dark ? 1.22 : 1.07;
    rim.intensity = dark ? 3.8 : 2.4;
    draw();
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host);
  const selection = new MutationObserver(() => change());
  selection.observe(target, { attributes: true, attributeFilter: ['data-finish'] });
  const theme = new MutationObserver(lighting);
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  canvas.addEventListener('webglcontextlost', () => host.classList.remove('rendered'));
  canvas.addEventListener('webglcontextrestored', () => {
    draw();
    host.classList.add('rendered');
  });
  resize();
  lighting();
  change(!spinOnLoad);
  host.append(canvas);
  host.classList.add('rendered');
  if (!poster) {
    host.querySelector('[data-turn]').hidden = false;
    host.querySelector('[data-turn]').onclick = () => {
      cancelAnimationFrame(frame);
      for (const m of materials) m.color.copy(endColor);
      rig.rotation.x = 0;
      rig.rotation.y = heading += Math.PI / 4;
      draw();
    };
  }
  addEventListener('pagehide', (event) => {
    if (event.persisted) return;
    cancelAnimationFrame(frame);
    selection.disconnect();
    theme.disconnect();
    resizeObserver.disconnect();
    model.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
    texture.dispose();
    renderer.dispose();
  });
}
const host = document.querySelector('[data-model]');
if (host && window.WebGL2RenderingContext && !navigator.connection?.saveData) {
  const trigger = host.querySelector('[data-load]');
  let loading;
  function start(spin = false) {
    if (loading) return loading;
    if (trigger) trigger.hidden = true;
    loading = mount(host, spin).catch(() => {
      loading = null;
      host.classList.remove('rendered');
      if (trigger) {
        trigger.hidden = false;
        trigger.textContent = 'Retry 3D view';
      }
    });
    return loading;
  }
  if (trigger) {
    trigger.hidden = false;
    host.addEventListener('finishchange', () => {
      if (!reduced.matches) start(true);
    });
    trigger.onclick = () => {
      trigger.hidden = true;
      start();
    };
  } else if (!reduced.matches) start();
}
