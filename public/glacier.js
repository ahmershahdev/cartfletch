const canvas = document.querySelector('#glacier-canvas');
if (canvas) {
  const holder = canvas.parentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const touch = matchMedia('(pointer: coarse)');
  const allowsMotion = () => !reduced.matches && !touch.matches;
  let sceneStarted = false;
  async function startScene() {
    if (sceneStarted) return;
    sceneStarted = true;
    if (!window.WebGL2RenderingContext) return;
    try {
      const THREE = await import('/vendor/three.module.js');
      const renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'low-power',
      });
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.25;
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 30);
      camera.position.set(0, 0.25, 5.6);
      camera.lookAt(0, 0, 0);
      const ambient = new THREE.HemisphereLight(0xe5f7ff, 0x2a669b, 2.5);
      const key = new THREE.DirectionalLight(0xffffff, 4.5);
      key.position.set(-4, 5, 5);
      const rim = new THREE.DirectionalLight(0x89b9ff, 5);
      rim.position.set(4, 0, -3);
      scene.add(ambient, key, rim);
      const group = new THREE.Group();
      scene.add(group);
      const geometry = new THREE.BoxGeometry(1.84, 1.68, 1.84);
      const blue = new THREE.MeshStandardMaterial({ color: 0x1744e3, roughness: 0.36 });
      const tape = new THREE.MeshStandardMaterial({ color: 0xbcff39, roughness: 0.5 });
      const label = new THREE.MeshStandardMaterial({ color: 0xfafaff });
      const box = new THREE.Mesh(geometry, blue);
      group.add(box);
      function detail(material, scale, position) {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.scale.set(...scale);
        mesh.position.set(...position);
        group.add(mesh);
      }
      detail(tape, [0.19, 1.008, 1.008], [-0.37, 0, 0]);
      detail(label, [0.31, 0.21, 0.01], [0.44, 0.31, 0.92]);
      for (let i = 0; i < 9; i++) {
        detail(blue, [i % 3 ? 0.012 : 0.022, 0.12, 0.01], [0.24 + i * 0.05, 0.31, 0.93]);
      }
      group.rotation.set(0.46, -0.64, -0.12);
      holder.classList.add('is-rendered');
      function resize() {
        const size = holder.clientWidth;
        renderer.setSize(size, size, false);
        renderer.render(scene, camera);
      }
      const observer = new ResizeObserver(resize);
      observer.observe(holder);
      resize();
      let visible = true,
        frame = 0,
        started = performance.now(),
        lastRender = 0;
      function render(now) {
        frame = 0;
        if (!visible || document.hidden) return;
        if (now - lastRender < 1000 / 24) {
          if (allowsMotion() && now - started < 4800) frame = requestAnimationFrame(render);
          return;
        }
        lastRender = now;
        const elapsed = (now - started) / 1000;
        group.rotation.y = -0.64 + Math.sin(elapsed * 0.85) * 0.39;
        group.rotation.x = 0.46 + Math.sin(elapsed) * 0.08;
        group.position.y = Math.sin(elapsed * 1.5) * 0.08;
        renderer.render(scene, camera);
        if (allowsMotion()) frame = requestAnimationFrame(render);
      }
      function sync() {
        if (frame) {
          cancelAnimationFrame(frame);
          frame = 0;
        }
        if (visible && !document.hidden) {
          if (!allowsMotion()) renderer.render(scene, camera);
          else frame = requestAnimationFrame(render);
        }
      }
      const visibility = new IntersectionObserver((entries) => {
        visible = entries[0].isIntersecting;
        sync();
      });
      visibility.observe(holder);
      document.addEventListener('visibilitychange', sync);
      reduced.addEventListener('change', sync);
      touch.addEventListener('change', sync);
      function dispose(event) {
        if (event.persisted) return;
        cancelAnimationFrame(frame);
        visibility.disconnect();
        observer.disconnect();
        document.removeEventListener('visibilitychange', sync);
        reduced.removeEventListener('change', sync);
        touch.removeEventListener('change', sync);
        geometry.dispose();
        tape.dispose();
        label.dispose();
        blue.dispose();
        renderer.dispose();
      }
      window.addEventListener('pagehide', dispose);
      sync();
    } catch {
      holder.classList.remove('is-rendered');
    }
  }
  const observer = new IntersectionObserver((entries) => {
    if (entries[0].isIntersecting) {
      observer.disconnect();
      if ('requestIdleCallback' in window) requestIdleCallback(startScene, { timeout: 1500 });
      else setTimeout(startScene, 200);
    }
  });
  observer.observe(document.querySelector('.spotlight, .scene, .recovery') || holder);
}
