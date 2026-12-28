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
    // Keep WebGL and its dependency off unsupported devices and non-home routes.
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
      // The beveled, extruded fletching echoes the Cartfletch brand mark.
      const shape = new THREE.Shape();
      const points = [
        [-0.85, 0.72],
        [0.94, 0.72],
        [-0.06, -0.84],
        [-0.78, -0.84],
        [-0.2, -0.05],
        [-1.05, -0.05],
      ];
      points.forEach(([x, y], index) => (index ? shape.lineTo(x, y) : shape.moveTo(x, y)));
      shape.closePath();
      const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: 0.32,
        bevelEnabled: true,
        bevelSize: 0.14,
        bevelThickness: 0.12,
        bevelSegments: 4,
        steps: 1,
        curveSegments: 8,
      });
      geometry.center();
      const ice = new THREE.MeshPhysicalMaterial({
        color: 0xb4dcfa,
        metalness: 0.27,
        roughness: 0.19,
        clearcoat: 1,
        clearcoatRoughness: 0.14,
        iridescence: 0.15,
      });
      group.add(new THREE.Mesh(geometry, ice));
      const facetGeometry = new THREE.IcosahedronGeometry(0.21, 0);
      const blue = new THREE.MeshPhysicalMaterial({
        color: 0x6ba9da,
        roughness: 0.24,
        metalness: 0.45,
        clearcoat: 0.9,
      });
      const facet1 = new THREE.Mesh(facetGeometry, blue);
      facet1.position.set(-1.13, 0.97, 0.06);
      facet1.rotation.set(0.2, 0.55, 0.8);
      const facet2 = new THREE.Mesh(facetGeometry, ice);
      facet2.position.set(1.02, -0.73, 0.1);
      facet2.scale.setScalar(0.72);
      group.add(facet1, facet2);
      group.rotation.set(-0.24, 0.38, -0.08);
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
          if (allowsMotion()) frame = requestAnimationFrame(render);
          return;
        }
        lastRender = now;
        const elapsed = (now - started) / 1000;
        group.rotation.y = 0.38 + Math.sin(elapsed * 0.65) * 0.48;
        group.rotation.x = -0.24 + Math.sin(elapsed * 0.52) * 0.1;
        group.position.y = Math.sin(elapsed * 0.9) * 0.07;
        facet1.rotation.y = elapsed * 0.8;
        facet2.rotation.x = elapsed * 0.6;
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
        facetGeometry.dispose();
        ice.dispose();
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
  observer.observe(holder.closest('.hero-frame'));
}
