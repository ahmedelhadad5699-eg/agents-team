// مشكاة — بناء المشهد ثلاثي الأبعاد: أرض وميه وأشجار وصخور وعشب وشخصيات.
// THREE بييجي كمعامل من world.html (من CDN)، فالملف ما بيستوردوش بنفسه.

import { stepCharacter, buildCharacterMesh } from './characters.js';
import { sampleHeight } from './generators.js';

export const COLORS = Object.freeze({
  sky: 0xf4f1e8,      // أوف-وايت الموقع
  sand: 0xd8c9a0,
  grassLow: 0x2f6b4f, // أخضر الموقع
  grassHigh: 0x6f8a5a,
  rock: 0x6b6459,     // فحمي دافي
  water: 0x4a7c84,
  trunk: 0x5a3b22,
  leaf: 0x2f6b4f,
  gold: 0xb8912e,     // ذهبي الموقع
});

function lerpColor(THREE, a, b, t) {
  const ca = new THREE.Color(a), cb = new THREE.Color(b);
  return ca.lerp(cb, Math.min(Math.max(t, 0), 1));
}

// سطح الأرض من مصفوفة الارتفاعات، مع ألوان حسب الارتفاع
export function buildTerrainGeometry(THREE, world) {
  const map = world.map;
  const n = map.size + 1;
  const positions = new Float32Array(n * n * 3);
  const colors = new Float32Array(n * n * 3);
  const water = world.waterLevel;
  let maxH = -Infinity;
  for (let v of map.data) if (v > maxH) maxH = v;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const h = map.data[k];
      positions[k * 3] = i * map.cell;
      positions[k * 3 + 1] = Math.max(h, water - 0.3);
      positions[k * 3 + 2] = j * map.cell;
      let c;
      if (h < water + 0.15) c = new THREE.Color(COLORS.sand);
      else c = lerpColor(THREE, COLORS.grassLow, COLORS.grassHigh, (h - water) / Math.max(maxH - water, 1e-6));
      colors[k * 3] = c.r; colors[k * 3 + 1] = c.g; colors[k * 3 + 2] = c.b;
    }
  }
  const idx = [];
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function buildTree(THREE, t) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.12, t.height * 0.5, 6),
    new THREE.MeshStandardMaterial({ color: COLORS.trunk, roughness: 0.9 }),
  );
  trunk.position.y = t.height * 0.25;
  const leafMat = new THREE.MeshStandardMaterial({ color: COLORS.leaf, roughness: 0.7 });
  const crown = t.kind === 'pine'
    ? new THREE.Mesh(new THREE.ConeGeometry(t.crown * 0.7, t.height * 0.9, 7), leafMat)
    : new THREE.Mesh(new THREE.IcosahedronGeometry(t.crown * 0.6, 0), leafMat);
  crown.position.y = t.height * 0.5 + (t.kind === 'pine' ? t.height * 0.35 : t.crown * 0.4);
  g.add(trunk, crown);
  g.position.set(t.x, t.y, t.z);
  g.rotation.y = t.rot;
  return g;
}

// بناء المشهد كله. بيرجع أدوات التحكم: update(dt) للحركة و dispose() للتنظيف.
export function buildScene(THREE, world, container, opts = {}) {
  const span = world.size * world.cell;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.sky);
  scene.fog = new THREE.Fog(COLORS.sky, span * 0.9, span * 2.2);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
  const w = container.clientWidth || 800, h = container.clientHeight || 500;
  renderer.setSize(w, h);
  container.appendChild(renderer.domElement);

  const camera = new THREE.PerspectiveCamera(50, w / h, 0.1, span * 4);
  const center = new THREE.Vector3(span / 2, 0, span / 2);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a55, 0.9));
  const sun = new THREE.DirectionalLight(0xffffff, 0.8);
  sun.position.set(span * 0.3, span * 0.6, span * 0.2);
  scene.add(sun);

  const terrainGeo = buildTerrainGeometry(THREE, world);
  const terrain = new THREE.Mesh(
    terrainGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }),
  );
  scene.add(terrain);

  const waterMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(span * 3, span * 3),
    new THREE.MeshStandardMaterial({ color: COLORS.water, transparent: true, opacity: 0.75, roughness: 0.3 }),
  );
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(span / 2, world.waterLevel, span / 2);
  scene.add(waterMesh);

  for (const t of world.trees) scene.add(buildTree(THREE, t));

  const rockGeo = new THREE.DodecahedronGeometry(0.4, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: COLORS.rock, roughness: 0.95, flatShading: true });
  for (const r of world.rocks) {
    const m = new THREE.Mesh(rockGeo, rockMat);
    m.position.set(r.x, r.y + 0.05, r.z);
    m.scale.setScalar(r.scale);
    m.rotation.y = r.rot;
    scene.add(m);
  }

  // العشب بـInstancedMesh عشان ما يبقاش ألوف مشاهد منفصلة
  const grassGeo = new THREE.ConeGeometry(0.05, 1, 4);
  grassGeo.translate(0, 0.5, 0);
  const grassMat = new THREE.MeshStandardMaterial({ color: COLORS.grassHigh, roughness: 0.9 });
  const grass = new THREE.InstancedMesh(grassGeo, grassMat, Math.max(world.grass.length, 1));
  const dummy = new THREE.Object3D();
  world.grass.forEach((g, i) => {
    dummy.position.set(g.x, g.y, g.z);
    dummy.scale.set(1, g.h, 1);
    dummy.rotation.set(0, g.rot, 0);
    dummy.updateMatrix();
    grass.setMatrixAt(i, dummy.matrix);
  });
  grass.instanceMatrix.needsUpdate = true;
  scene.add(grass);

  // الشخصيات
  const chars = world.characters || [];
  const meshes = chars.map((c) => {
    const m = buildCharacterMesh(THREE, c);
    scene.add(m);
    return m;
  });

  // كاميرا بتلف حوالين المركز. الماوس بيوقّف اللف التلقائي مؤقتًا.
  const cam = { angle: 0.6, dist: span * 0.9, height: span * 0.45, auto: true, resumeAt: 0 };
  function placeCamera(now) {
    if (cam.auto && now > cam.resumeAt) cam.angle += 0.0025;
    camera.position.set(
      center.x + Math.cos(cam.angle) * cam.dist,
      cam.height,
      center.z + Math.sin(cam.angle) * cam.dist,
    );
    camera.lookAt(center.x, world.waterLevel + 1, center.z);
  }

  let drag = null;
  const el = renderer.domElement;
  const onDown = (e) => { drag = { x: e.clientX }; cam.auto = false; };
  const onMove = (e) => {
    if (!drag) return;
    cam.angle -= (e.clientX - drag.x) * 0.005;
    drag.x = e.clientX;
  };
  const onUp = () => { drag = null; cam.resumeAt = performance.now() + 4000; cam.auto = true; };
  const onWheel = (e) => {
    e.preventDefault();
    cam.dist = Math.min(Math.max(cam.dist * (1 + e.deltaY * 0.001), span * 0.3), span * 2);
  };
  el.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  el.addEventListener('wheel', onWheel, { passive: false });

  function update(dt, now = performance.now()) {
    for (const c of chars) stepCharacter(world, c, dt);
    chars.forEach((c, i) => {
      const m = meshes[i];
      m.position.set(c.pos.x, sampleHeight(world.map, c.pos.x, c.pos.z), c.pos.z);
      if (c.heading !== undefined) m.rotation.y = c.heading;
    });
    placeCamera(now);
    renderer.render(scene, camera);
  }

  function resize() {
    const W = container.clientWidth || w, H = container.clientHeight || h;
    renderer.setSize(W, H);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  function dispose() {
    window.removeEventListener('resize', resize);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    renderer.dispose();
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
    });
    if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
  }

  return { scene, camera, renderer, update, resize, dispose, characters: chars };
}

