// مشكاة — المشهد ثلاثي الأبعاد: السما والأرض والبركة والأشجار والعشب والزهور والجزيئات
// والبنت والشخصيات والكاميرا. كل حاجة بتتبني حسب حالة خط زمن المقدمة (intro).

import { sampleHeight, slopeAt, FLOWER_COLORS, SPAWN_RADIUS } from './generators.js';
import { mulberry32, hashSeed } from './noise.js';
import {
  makeSkyMaterial, makeGrassMaterial, makeParticleMaterial, hex3,
} from './materials.js';
import { buildGirl } from './girl.js';
import { createCast } from './cast.js';
import { QUALITY, pixelRatioFor, visibleCount } from './quality.js';

// الحالة الكاملة (بعد المقدمة أو لو اتخطت): كل حاجة ظاهرة والشمس طالعة
export const FULL_STATE = Object.freeze({
  phase: 'done', done: true, progress: 1, code: 0, ground: 1, grow: 1, sky: 1, girl: 1, close: 1,
});

const GRASS_COLORS = ['#5fae3c', '#79c44a', '#4c9a35', '#8fd35a', '#6bb845'];
const LEAF_COLORS = ['#ffd45a', '#ffb347', '#9be06a', '#ff9d5c', '#f2e27a'];
const SPARK_COLORS = ['#fff3b0', '#ffd66b', '#c8f6ff'];
const FIREFLY_COLORS = ['#e2ff7a'];
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (t) => t * t * (3 - 2 * t);
const easeOutBack = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };

export function buildScene(THREE, world, container, opts = {}) {
  const quality = QUALITY[opts.quality] ? opts.quality : 'high';
  const q = { id: quality, ...QUALITY[quality] };
  const N = world.size * world.cell;
  const centre = new THREE.Vector3(N / 2, 0, N / 2);
  const spawn = world.spawn;

  const w0 = Math.max(320, container.clientWidth || 800);
  const h0 = Math.max(240, container.clientHeight || 600);
  const renderer = new THREE.WebGLRenderer({ antialias: q.id === 'high', preserveDrawingBuffer: true });
  renderer.setPixelRatio(pixelRatioFor(q.id, window.devicePixelRatio));
  renderer.setSize(w0, h0);
  renderer.shadowMap.enabled = q.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const fogNight = hex3(THREE, '#070c1a');
  const fogDay = hex3(THREE, '#bfe6ff');
  scene.fog = new THREE.Fog(new THREE.Color().setRGB(fogNight.x, fogNight.y, fogNight.z), 70, 280);

  const camera = new THREE.PerspectiveCamera(50, w0 / h0, 0.1, 700);

  // السما
  const skyMat = makeSkyMaterial(THREE);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), skyMat);
  sky.frustumCulled = false;
  scene.add(sky);

  // الإضاءة
  const hemi = new THREE.HemisphereLight(0x9fd0ff, 0x3a5a2a, 0.3);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d0, 0.1);
  sun.castShadow = q.shadows;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 220 });
  sun.shadow.bias = -0.0008;
  sun.target.position.copy(centre);
  scene.add(sun, sun.target);

  // الأرض: سطح واحد بألوان بتتغير حسب الارتفاع والميل والبركة والمنصة
  const map = world.map;
  const n = map.size + 1;
  const pos = new Float32Array(n * n * 3);
  const colr = new Float32Array(n * n * 3);
  const cLo = new THREE.Color('#3f9d3a'), cHi = new THREE.Color('#9fd65a'), cDark = new THREE.Color('#2e6a36');
  const cBed = new THREE.Color('#2a5a4a'), cSpawn = new THREE.Color('#c4ea7e'), cDry = new THREE.Color('#c9b96c');
  const c = new THREE.Color();
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = i * map.cell, z = j * map.cell, k = j * n + i;
      const hgt = map.data[k];
      pos[k * 3] = x; pos[k * 3 + 1] = hgt; pos[k * 3 + 2] = z;
      const v = map.noise.simplex(x * 0.13 + 7, z * 0.13 - 3) * 0.5 + 0.5;
      c.copy(cLo).lerp(cHi, 0.25 + 0.6 * v);
      const slope = slopeAt(map, x, z);
      c.lerp(cDark, clamp01((slope - 0.3) * 0.9));
      if (hgt < world.waterLevel + 0.5) c.lerp(cDry, 0.35);
      const dp = Math.hypot(x - world.pond.x, z - world.pond.z);
      c.lerp(cBed, 1 - smooth(clamp01((dp - world.pond.r * 0.9) / (world.pond.r * 0.9))));
      const ds = Math.hypot(x - spawn.x, z - spawn.z);
      c.lerp(cSpawn, (1 - smooth(clamp01((ds - SPAWN_RADIUS) / 3))) * 0.6);
      colr[k * 3] = c.r; colr[k * 3 + 1] = c.g; colr[k * 3 + 2] = c.b;
    }
  }
  const idx = [];
  for (let j = 0; j < map.size; j++) {
    for (let i = 0; i < map.size; i++) {
      const a = j * n + i, b = a + 1, d = a + n, e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
  }
  const tGeo = new THREE.BufferGeometry();
  tGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  tGeo.setAttribute('color', new THREE.BufferAttribute(colr, 3));
  tGeo.setIndex(idx);
  tGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(tGeo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  terrain.receiveShadow = q.shadows;
  scene.add(terrain);

  // البركة: دايرة مية بتقعد في الحفرة
  const pond = new THREE.Mesh(
    new THREE.CircleGeometry(world.pond.r * 1.02, 48),
    new THREE.MeshLambertMaterial({ color: '#4fb7d6', transparent: true, opacity: 0.86 }),
  );
  pond.rotation.x = -Math.PI / 2;
  pond.position.set(world.pond.x, world.waterLevel, world.pond.z);
  scene.add(pond);

  const dummy = new THREE.Object3D();
  const rnd = mulberry32(hashSeed('look:' + world.seed));

  // الأشجار: جذع وتاج (مستدير أو صنوبر). كل شجرة بتتبني لوحدها
  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.2, 1, 7); trunkGeo.translate(0, 0.5, 0);
  const roundGeo = new THREE.IcosahedronGeometry(1, 1);
  const coneGeo = new THREE.ConeGeometry(1, 1, 8); coneGeo.translate(0, 0.5, 0);
  const trunkMat = new THREE.MeshLambertMaterial({ color: '#6e4b2c' });
  const leafMats = ['#2f8f3e', '#3aa84a', '#4fae3f', '#2a7a3a'].map((hex) =>
    new THREE.MeshLambertMaterial({ color: hex, flatShading: true }));
  const treeGroups = world.trees.map((t, k) => {
    const g = new THREE.Group();
    g.position.set(t.x, t.y, t.z);
    g.rotation.y = t.rot;
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.scale.set(1, t.height * 0.55, 1);
    trunk.castShadow = q.shadows;
    g.add(trunk);
    const lm = leafMats[k % leafMats.length];
    if (t.kind === 'pine') {
      for (let s = 0; s < 3; s++) {
        const cone = new THREE.Mesh(coneGeo, lm);
        const w = t.crown * (1.05 - s * 0.25);
        cone.scale.set(w, t.height * (0.4 - s * 0.05), w);
        cone.position.y = t.height * (0.35 + s * 0.22);
        cone.castShadow = q.shadows;
        g.add(cone);
      }
    } else {
      const crown = new THREE.Mesh(roundGeo, lm);
      crown.scale.set(t.crown * 1.25, t.crown * 1.05, t.crown * 1.25);
      crown.position.y = t.height * 0.72;
      crown.castShadow = q.shadows;
      g.add(crown);
    }
    g.scale.setScalar(0.0001);
    scene.add(g);
    return { group: g, k };
  });

  // الصخور والشجيرات والزهور والعشب: InstancedMesh عشان الأداء
  const rockGeo = new THREE.DodecahedronGeometry(0.5, 0);
  const rockMesh = new THREE.InstancedMesh(rockGeo, new THREE.MeshLambertMaterial({ color: '#8d8a80', flatShading: true }), world.rocks.length);
  world.rocks.forEach((r, i) => {
    dummy.position.set(r.x, r.y + 0.05 * r.scale, r.z);
    dummy.rotation.set(0, r.rot, 0);
    dummy.scale.set(r.scale * 1.3, r.scale * 0.9, r.scale * 1.1);
    dummy.updateMatrix();
    rockMesh.setMatrixAt(i, dummy.matrix);
  });
  rockMesh.castShadow = q.shadows;
  scene.add(rockMesh);

  const bushMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.6, 0),
    new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true }), world.bushes.length);
  world.bushes.forEach((b, i) => {
    dummy.position.set(b.x, b.y + 0.25 * b.s, b.z);
    dummy.rotation.set(0, b.rot, 0);
    dummy.scale.set(b.s * 1.2, b.s * 0.9, b.s * 1.2);
    dummy.updateMatrix();
    bushMesh.setMatrixAt(i, dummy.matrix);
    bushMesh.setColorAt(i, new THREE.Color(rnd() < 0.5 ? '#3b8a3c' : '#4d9e45'));
  });
  bushMesh.castShadow = q.shadows;
  scene.add(bushMesh);

  const stemGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.4, 4); stemGeo.translate(0, 0.2, 0);
  const stemMesh = new THREE.InstancedMesh(stemGeo, new THREE.MeshLambertMaterial({ color: '#4d9a3a' }), world.flowers.length);
  const headMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.12, 0), new THREE.MeshLambertMaterial({ color: '#ffffff' }), world.flowers.length);
  world.flowers.forEach((f, i) => {
    dummy.position.set(f.x, f.y, f.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(f.s, f.s, f.s);
    dummy.updateMatrix();
    stemMesh.setMatrixAt(i, dummy.matrix);
    dummy.position.y = f.y + 0.4 * f.s;
    dummy.updateMatrix();
    headMesh.setMatrixAt(i, dummy.matrix);
    headMesh.setColorAt(i, new THREE.Color(f.color || FLOWER_COLORS[0]));
  });
  scene.add(stemMesh, headMesh);

  const grassGeo = new THREE.ConeGeometry(0.05, 1, 3); grassGeo.translate(0, 0.5, 0);
  const grassMat = makeGrassMaterial(THREE);
  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, world.grass.length);
  world.grass.forEach((g, i) => {
    dummy.position.set(g.x, g.y, g.z);
    dummy.rotation.set(0, g.rot, 0);
    dummy.scale.set(1, g.h, 1);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(i, dummy.matrix);
    grassMesh.setColorAt(i, new THREE.Color(GRASS_COLORS[Math.floor(rnd() * GRASS_COLORS.length)]));
  });
  scene.add(grassMesh);
  [bushMesh, headMesh, grassMesh].forEach((m) => { if (m.instanceColor) m.instanceColor.needsUpdate = true; });

  // جزيئات: ورق بيقع، وشرار حوالين البنت، ويراع بالليل
  const P = { leaves: 120, sparks: 90, flies: 70 };
  const total = P.leaves + P.sparks + P.flies;
  const pp = new Float32Array(total * 3), rr = new Float32Array(total * 4), cc = new Float32Array(total * 3), kk = new Float32Array(total);
  const rp = mulberry32(hashSeed('fx:' + world.seed));
  const cTmp = new THREE.Color();
  for (let i = 0; i < total; i++) {
    let kind, x, y, z, palette;
    if (i < P.leaves) {
      kind = 0; x = spawn.x + (rp() - 0.5) * 50; z = spawn.z + (rp() - 0.5) * 50; y = rp() * 9; palette = LEAF_COLORS;
    } else if (i < P.leaves + P.sparks) {
      kind = 1; x = spawn.x + (rp() - 0.5) * 7; z = spawn.z + (rp() - 0.5) * 7; y = rp() * 7; palette = SPARK_COLORS;
    } else {
      kind = 2; x = spawn.x + (rp() - 0.5) * 36; z = spawn.z + (rp() - 0.5) * 36; y = rp() * 3; palette = FIREFLY_COLORS;
    }
    pp.set([x, y, z], i * 3);
    rr.set([rp(), rp(), rp(), rp()], i * 4);
    kk[i] = kind;
    cTmp.set(palette[Math.floor(rp() * palette.length)]);
    cc.set([cTmp.r, cTmp.g, cTmp.b], i * 3);
  }
  const fxGeo = new THREE.BufferGeometry();
  fxGeo.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  fxGeo.setAttribute('aRand', new THREE.BufferAttribute(rr, 4));
  fxGeo.setAttribute('aColor', new THREE.BufferAttribute(cc, 3));
  fxGeo.setAttribute('aKind', new THREE.BufferAttribute(kk, 1));
  const fxMat = makeParticleMaterial(THREE);
  const fx = new THREE.Points(fxGeo, fxMat);
  fx.frustumCulled = false;
  scene.add(fx);

  // البنت والشخصيات
  const girl = buildGirl(THREE);
  girl.group.position.set(spawn.x, spawn.y, spawn.z);
  scene.add(girl.group);
  const cast = createCast(THREE, world, scene);

  // الكاميرا: بتدور حوالين البنت، وفي المقدمة بتطلع من فوق وبتقرب لوشها
  const cam = { angle: 0.6, dist: 12, height: 3.2, auto: true, resumeAt: 0, dragging: false, lastX: 0, lastY: 0 };
  const girlHead = new THREE.Vector3(spawn.x, spawn.y + 1.95, spawn.z);
  const headFront = new THREE.Vector3(spawn.x + 0.12, spawn.y + 2.05, spawn.z + 1.9);
  const wantPos = new THREE.Vector3();
  const wantLook = new THREE.Vector3();
  const curLook = new THREE.Vector3().copy(girlHead);
  let faceMode = false;
  let camReady = false;

  const domEl = renderer.domElement;
  const onDown = (e) => { cam.dragging = true; cam.lastX = e.clientX; cam.lastY = e.clientY; cam.auto = false; cam.resumeAt = performance.now() + 6000; domEl.setPointerCapture?.(e.pointerId); };
  const onMove = (e) => {
    if (!cam.dragging) return;
    cam.angle -= (e.clientX - cam.lastX) * 0.008;
    cam.height = Math.min(Math.max(cam.height - (e.clientY - cam.lastY) * 0.03, 0.8), 14);
    cam.lastX = e.clientX; cam.lastY = e.clientY;
  };
  const onUp = () => { cam.dragging = false; cam.resumeAt = performance.now() + 6000; };
  const onWheel = (e) => {
    e.preventDefault();
    cam.dist = Math.min(Math.max(cam.dist * (e.deltaY > 0 ? 1.08 : 0.92), 3), 60);
    cam.auto = false; cam.resumeAt = performance.now() + 6000;
  };
  domEl.addEventListener('pointerdown', onDown);
  domEl.addEventListener('pointermove', onMove);
  domEl.addEventListener('pointerup', onUp);
  domEl.addEventListener('pointerleave', onUp);
  domEl.addEventListener('wheel', onWheel, { passive: false });

  function applyQuality(id) {
    const qq = QUALITY[id] || QUALITY.high;
    renderer.setPixelRatio(pixelRatioFor(id, window.devicePixelRatio));
    renderer.shadowMap.enabled = qq.shadows;
    sun.castShadow = qq.shadows;
    for (const m of [rockMesh, bushMesh, headMesh, stemMesh]) m.castShadow = false;
    q.id = id; Object.assign(q, qq);
  }

  function setCounts(s) {
    const gTotal = visibleCount(q.id, world.grass.length, 'grass');
    const fTotal = visibleCount(q.id, world.flowers.length, 'flower');
    grassMesh.count = Math.floor(gTotal * s.grow);
    stemMesh.count = headMesh.count = Math.floor(fTotal * s.grow);
    rockMesh.count = Math.floor(world.rocks.length * s.grow);
    bushMesh.count = Math.floor(world.bushes.length * s.grow);
  }

  function update(dt, now, s = FULL_STATE) {
    const step = Math.min(Math.max(dt || 0, 0), 0.1);
    const day = clamp01(s.sky);
    skyMat.uniforms.uDay.value = day;
    skyMat.uniforms.uTime.value = now;
    const sunA = -0.25 + day * 1.05;
    const sunDir = new THREE.Vector3(Math.cos(sunA) * 0.6, Math.sin(sunA), 0.45).normalize();
    skyMat.uniforms.uSunDir.value.copy(sunDir);
    sun.position.copy(centre).addScaledVector(sunDir, 80);
    sun.intensity = 0.08 + day * 1.5;
    sun.color.setRGB(1, 0.86 + 0.1 * day, 0.7 + 0.25 * day);
    hemi.intensity = 0.28 + day * 0.7;
    const fg = new THREE.Color().setRGB(
      fogNight.x + (fogDay.x - fogNight.x) * day, fogNight.y + (fogDay.y - fogNight.y) * day, fogNight.z + (fogDay.z - fogNight.z) * day);
    scene.fog.color.copy(fg);
    terrain.position.y = (s.ground - 1) * 4;
    pond.position.y = world.waterLevel + (s.ground - 1) * 4;
    setCounts(s);
    grassMat.userData.uTime.value = now;

    // الأشجار بتكبر واحدة ورا التانية
    for (const { group, k } of treeGroups) {
      const p = clamp01((s.grow - (k / treeGroups.length) * 0.5) / 0.5);
      group.scale.setScalar(Math.max(0.0001, easeOutBack(p)));
      group.visible = p > 0;
    }

    fxMat.uniforms.uTime.value = now;
    fxMat.uniforms.uNight.value = 1 - day;
    fxMat.uniforms.uPixel.value = renderer.getPixelRatio() * renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    fxMat.uniforms.uAlpha.value = 0.55 + day * 0.35;

    girl.update(now, { appear: s.girl, smile: 0.4 * s.girl + 0.6 * s.close, sparkle: s.close });
    cast.update(step, now, s);

    // الكاميرا
    if (!cam.dragging && !cam.auto && performance.now() > cam.resumeAt) cam.auto = true;
    if (cam.auto && !s.done) {
      // المقدمة: الكاميرا بتطلع من فوق وتنزل لحد البنت
      const g = clamp01(s.girl);
      const orbitAngle = 0.5 + now * 0.05;
      const dist = 60 - 49 * smooth(clamp01(s.grow)) * 0.3 - 40 * smooth(g);
      const h = 34 - 30 * smooth(g);
      wantPos.set(centre.x + Math.sin(orbitAngle) * dist, h, centre.z + Math.cos(orbitAngle) * dist);
      wantLook.copy(centre).lerp(girlHead, smooth(g));
      wantLook.y += 0.2;
      if (s.close > 0) {
        wantPos.lerp(headFront, smooth(s.close));
        wantLook.lerp(girlHead, smooth(s.close));
      }
    } else if (faceMode) {
      wantPos.copy(headFront);
      wantLook.copy(girlHead);
    } else {
      if (cam.auto) cam.angle += step * 0.08;
      wantPos.set(spawn.x + Math.sin(cam.angle) * cam.dist, spawn.y + cam.height + 1.2, spawn.z + Math.cos(cam.angle) * cam.dist);
      wantLook.set(spawn.x, spawn.y + 1.4, spawn.z);
    }
    // الحركة بتعتمد على الوقت مش على عدد الفريمات، والكاميرا بتنزل مكانها من أول فريم
    if (!camReady) {
      camera.position.copy(wantPos);
      curLook.copy(wantLook);
      camReady = true;
    }
    const follow = 1 - Math.exp(-step * (s.done ? 3.5 : 5));
    camera.position.lerp(wantPos, follow);
    curLook.lerp(wantLook, follow);
    camera.lookAt(curLook);

    renderer.render(scene, camera);
  }

  function resize() {
    const w = Math.max(200, container.clientWidth), h = Math.max(200, container.clientHeight);
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.fov = w / h < 0.8 ? 64 : 50;  // على الموبايل الطول بيبان أكتر
    camera.updateProjectionMatrix();
  }

  function focusFace() {
    faceMode = true;
  }

  function dispose() {
    domEl.removeEventListener('pointerdown', onDown);
    domEl.removeEventListener('pointermove', onMove);
    domEl.removeEventListener('pointerup', onUp);
    domEl.removeEventListener('pointerleave', onUp);
    domEl.removeEventListener('wheel', onWheel);
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
      for (const m of mats) { for (const key in m) { if (m[key] && m[key].isTexture) m[key].dispose(); } m.dispose(); }
    });
    renderer.dispose();
    domEl.remove();
  }

  window.addEventListener('resize', resize);
  resize();

  return {
    scene, camera, renderer, update, resize, dispose, applyQuality, focusFace,
    girl, cast, quality: q,
  };
}
