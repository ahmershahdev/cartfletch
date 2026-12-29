import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', console.error);
  await page.route('http://gallery.test/**', (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    if (!name)
      return route.fulfill({
        contentType: 'text/html',
        body: '<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>',
      });
    if (!name.startsWith('node_modules/three/') && name !== 'scripts/designs.js') return route.abort();
    return route.fulfill({ path: path.resolve(name) });
  });
  await page.goto('http://gallery.test/');
  await page.evaluate(async (preview) => {
    const T = await import('three'),
      { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');
    const { build, finishes } = await import('/scripts/designs.js');
    const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
    const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.07;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    const scene = new T.Scene(),
      camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 50);
    scene.environment = new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.66;
    const floor = new T.Mesh(
      new T.PlaneGeometry(90, 90),
      new T.MeshStandardMaterial({ roughness: 0.86 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.003;
    floor.receiveShadow = true;
    scene.add(floor);
    const key = new T.DirectionalLight(0xfff5e8, 2.3);
    key.position.set(-3, 6, 4);
    key.castShadow = true;
    Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 0.1, far: 20 });
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.00025;
    key.shadow.normalBias = 0.007;
    key.shadow.radius = 10;
    scene.add(key);
    const rim = new T.DirectionalLight(0xe2efff, 2.4);
    rim.position.set(4, 3, -4);
    scene.add(rim);
    let group, index;
    window.loadDesign = async (i) => {
      if (group) {
        scene.remove(group);
        group.traverse((o) => {
          o.geometry?.dispose();
          o.material?.dispose();
        });
      }
      index = i;
      group = build(i);
      scene.add(group);
      if (preview) return;
      const bytes = new Uint8Array(await new GLTFExporter().parseAsync(group, { binary: true }));
      let binary = '';
      for (let k = 0; k < bytes.length; k += 16000)
        binary += String.fromCharCode(...bytes.subarray(k, k + 16000));
      return btoa(binary);
    };
    window.photo = (j, hero = false) => {
      const size = preview ? 180 : hero ? 1050 : 640;
      renderer.setSize(size, size);
      floor.visible = !hero;
      floor.material.color.setHex([0xc4b9a9, 0xb3b9c1, 0xada391, 0xc4c1ba][index % 4]);
      group.traverse((o) => {
        if (o.material?.name === 'finish') o.material.color.setHex(preview ? 0x737373 : finishes[j]);
      });
      const bounds = new T.Box3().setFromObject(group);
      const center = bounds.getCenter(new T.Vector3());
      camera.position
        .set(
          hero ? 1 : index >= 30 ? 1 : [4, -3, 5, 2][index % 4],
          hero ? 1.75 : index >= 30 ? 1 : [3.7, 2.7, 4.1][index % 3],
          10,
        )
        .add(center);
      camera.lookAt(center);
      camera.updateMatrixWorld();
      const box = new T.Box3(),
        v = new T.Vector3();
      group.updateMatrixWorld();
      group.traverse((o) => {
        if (!o.geometry) return;
        const p = o.geometry.attributes.position;
        for (let k = 0; k < p.count; k++)
          box.expandByPoint(
            v
              .fromBufferAttribute(p, k)
              .applyMatrix4(o.matrixWorld)
              .applyMatrix4(camera.matrixWorldInverse),
          );
      });
      const scale = Math.max(box.max.x - box.min.x, box.max.y - box.min.y) * (hero ? 0.55 : 0.67);
      const c = box.getCenter(v);
      Object.assign(camera, {
        left: c.x - scale,
        right: c.x + scale,
        top: c.y + scale,
        bottom: c.y - scale,
      });
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL(hero ? 'image/webp' : 'image/jpeg', 0.92).split(',')[1];
    };
  }, process.argv.includes('--proof'));
  const proof = process.argv.includes('--proof'),
    tiles = [];
  if (!proof) fs.mkdirSync('public/models', { recursive: true });
  for (let i = 0; i < 34; i++) {
    if (process.env.DESIGN && Number(process.env.DESIGN) !== i + 1) continue;
    const data = await page.evaluate((i) => window.loadDesign(i), i);
    const slug = 'studio-' + String(i + 1).padStart(2, '0');
    if (!proof) fs.writeFileSync('public/models/' + slug + '.glb', Buffer.from(data, 'base64'));
    for (let j = 0; j < (proof ? 1 : 7); j++) {
      const image = Buffer.from(await page.evaluate((j) => window.photo(j), j), 'base64');
      if (proof) tiles.push({ input: image, left: (i % 5) * 180, top: Math.floor(i / 5) * 180 });
      else {
        fs.writeFileSync('public/images/' + slug + '-' + (j + 1) + '.jpg', image);
        if (i === 0)
          fs.writeFileSync(
            'public/images/halo-' + (j + 1) + '.webp',
            Buffer.from(await page.evaluate((j) => window.photo(j, true), j), 'base64'),
          );
      }
    }
    console.log(i + 1);
  }
  if (proof) fs.mkdirSync('test-results', { recursive: true });
  if (proof)
    await sharp({ create: { width: 900, height: 1260, channels: 3, background: '#fff' } })
      .composite(tiles)
      .resize(900)
      .jpeg()
      .toFile('test-results/gallery-proof.jpg');
} finally {
  await browser.close();
}
