// مشكاة — مولّدات العالم: التضاريس والميه والأشجار والصخور والزهور، كلها من الـseed.
// دوال نقية (من غير THREE): الناتج أرقام وقوايم، والمشهد بيرسمها في scene.js.

import { makeNoise, mulberry32, hashSeed } from './noise.js';

export const WORLD_DEFAULTS = Object.freeze({
  size: 96,          // عدد المربعات على كل ضلع (الأرض مربعة)
  cell: 1,           // طول الضلع الواحد بالوحدات
  heightScale: 3.4,  // مدى التلال الناعمة
  waterLevel: -0.4,  // سطح البركة
  trees: 90,
  rocks: 50,
  grass: 700,
  flowers: 160,
  bushes: 40,
});

export const SPAWN_RADIUS = 2.2;  // المنصة المسطحة اللي البنت واقفة عليها
const SPAWN_BLEND = 5;            // المسافة اللي بتتدمج فيها التلال مع المنصة
const BED_LEVEL = -1.1;           // قاع البركة

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smoothstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const softFloor = (h) => 0.35 * Math.log(1 + Math.exp(h / 0.35)); // ما ينزلش تحت الصفر بشكل حاد

// شكل التلال الناعمة (من غير تعديل البركة أو المنصة)
export function heightAt(noise, x, z, heightScale = WORLD_DEFAULTS.heightScale) {
  const hills = noise.fbm(x * 0.028, z * 0.028, 3);
  const bumps = noise.simplex(x * 0.09 + 3.1, z * 0.09 - 1.7) * 0.12;
  return (hills * 0.9 + bumps) * heightScale + 0.35;
}

// مكان البركة: بعيدة عن الوسط، والـseed بيحدد اتجاهها
export function pondLayout(seed, size = WORLD_DEFAULTS.size, cell = WORLD_DEFAULTS.cell) {
  const rnd = mulberry32(hashSeed('pond:' + seed));
  const mid = (size * cell) / 2;
  const angle = rnd() * Math.PI * 2;
  const dist = 20 + rnd() * 5;
  return {
    x: mid + Math.cos(angle) * dist,
    z: mid + Math.sin(angle) * dist,
    r: 3.6 + rnd() * 1.2,
  };
}

export function spawnPoint(size = WORLD_DEFAULTS.size, cell = WORLD_DEFAULTS.cell) {
  return { x: (size * cell) / 2, z: (size * cell) / 2 };
}

// الارتفاع النهائي: تلال + بركة محفورة + منصة مسطحة في النص
function shapedHeight(noise, x, z, o, pond, spawn) {
  let h = softFloor(heightAt(noise, x, z, o.heightScale));
  const dp = Math.hypot(x - pond.x, z - pond.z);
  const inPond = smoothstep(pond.r * 1.9, pond.r * 0.95, dp);
  h = lerp(h, BED_LEVEL + 0.3 * (dp / pond.r) ** 2, inPond);
  const ds = Math.hypot(x - spawn.x, z - spawn.z);
  const flat = softFloor(heightAt(noise, spawn.x, spawn.z, o.heightScale));
  h = lerp(flat, h, smoothstep(SPAWN_RADIUS, SPAWN_RADIUS + SPAWN_BLEND, ds));
  return h;
}

// مصفوفة ارتفاعات (size+1) × (size+1) عشان الحواف تتقابل
export function buildHeightmap(seed, opts = {}) {
  const o = { ...WORLD_DEFAULTS, ...opts };
  const noise = makeNoise(seed);
  const n = o.size + 1;
  const pond = pondLayout(seed, o.size, o.cell);
  const spawn = spawnPoint(o.size, o.cell);
  const data = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      data[j * n + i] = shapedHeight(noise, i * o.cell, j * o.cell, o, pond, spawn);
    }
  }
  return { size: o.size, cell: o.cell, data, noise, heightScale: o.heightScale, pond, spawn };
}

// ارتفاع مستوى الأرض عند نقطة (x,z) بالوحدات، بالاستيفاء بين الخلايا
export function sampleHeight(map, x, z) {
  const n = map.size + 1;
  const fx = Math.min(Math.max(x / map.cell, 0), map.size - 1e-6);
  const fz = Math.min(Math.max(z / map.cell, 0), map.size - 1e-6);
  const i = Math.floor(fx), j = Math.floor(fz);
  const tx = fx - i, tz = fz - j;
  const h00 = map.data[j * n + i];
  const h10 = map.data[j * n + i + 1];
  const h01 = map.data[(j + 1) * n + i];
  const h11 = map.data[(j + 1) * n + i + 1];
  const a = h00 + (h10 - h00) * tx;
  const b = h01 + (h11 - h01) * tx;
  return a + (b - a) * tz;
}

// تقييم الميل (كام الأرض بتنحدر) عند نقطة: بيستخدم الفرق بين النقاط المجاورة
export function slopeAt(map, x, z) {
  const d = map.cell * 0.5;
  const dx = sampleHeight(map, x + d, z) - sampleHeight(map, x - d, z);
  const dz = sampleHeight(map, x, z + d) - sampleHeight(map, x, z - d);
  return Math.sqrt(dx * dx + dz * dz) / (2 * d);
}

// بنعرف المكان اللي يتحط فيه حاجة: فوق الميه، ومش منحدر أوي، ومش جوه البركة أو المنصة
function isDry(map, x, z, opts) {
  const h = sampleHeight(map, x, z);
  if (h <= opts.waterLevel + 0.2) return false;
  if (slopeAt(map, x, z) > opts.maxSlope) return false;
  if (opts.avoid && opts.avoid(x, z)) return false;
  return true;
}

// توزيع نقاط عشوائية بـseed مع مسافة أدنى بينها (عشان الأشجار ما تتكدسش)
export function scatter(map, seed, count, opts = {}) {
  const o = { ...WORLD_DEFAULTS, maxSlope: 1.2, minGap: 1.6, ...opts };
  const rnd = mulberry32(hashSeed(seed));
  const span = map.size * map.cell;
  const out = [];
  const tries = count * 30;
  for (let t = 0; t < tries && out.length < count; t++) {
    const x = rnd() * span;
    const z = rnd() * span;
    if (!isDry(map, x, z, o)) continue;
    let ok = true;
    for (const p of out) {
      const dx = p.x - x, dz = p.z - z;
      if (dx * dx + dz * dz < o.minGap * o.minGap) { ok = false; break; }
    }
    if (!ok) continue;
    out.push({ x, z, y: sampleHeight(map, x, z), r: rnd() });
  }
  return out;
}

// الأماكن اللي لازم تفضل فاضية: البركة والمنصة وحواليها
function makeAvoid(map, extra = 0) {
  const { pond, spawn } = map;
  return (x, z) => (
    Math.hypot(x - pond.x, z - pond.z) < pond.r * 1.9 + extra ||
    Math.hypot(x - spawn.x, z - spawn.z) < SPAWN_RADIUS + SPAWN_BLEND + extra
  );
}

// الأشجار: أطول وأكبر من الأول، وارتفاعها وحجمها بيختلفوا بالعشوائية
export function placeTrees(map, seed, count = WORLD_DEFAULTS.trees) {
  const pts = scatter(map, 'trees:' + seed, count, { maxSlope: 0.9, minGap: 3.2, avoid: makeAvoid(map, 1) });
  return pts.map((p, k) => {
    const rnd = mulberry32(hashSeed('tree:' + seed + ':' + k));
    return {
      x: p.x, y: p.y, z: p.z,
      height: 3.2 + rnd() * 2.0,
      crown: 1.1 + rnd() * 0.7,
      rot: rnd() * Math.PI * 2,
      kind: rnd() < 0.35 ? 'pine' : 'round',
    };
  });
}

export function placeRocks(map, seed, count = WORLD_DEFAULTS.rocks) {
  const pts = scatter(map, 'rocks:' + seed, count, { maxSlope: 2.2, minGap: 1.6, avoid: makeAvoid(map) });
  return pts.map((p, k) => {
    const rnd = mulberry32(hashSeed('rock:' + seed + ':' + k));
    return { x: p.x, y: p.y, z: p.z, scale: 0.35 + rnd() * 0.7, rot: rnd() * Math.PI * 2 };
  });
}

export function placeGrass(map, seed, count = WORLD_DEFAULTS.grass) {
  const pts = scatter(map, 'grass:' + seed, count, { maxSlope: 1.0, minGap: 0.35, avoid: makeAvoid(map, -1) });
  return pts.map((p, k) => {
    const rnd = mulberry32(hashSeed('grass:' + seed + ':' + k));
    return { x: p.x, y: p.y, z: p.z, h: 0.35 + rnd() * 0.45, rot: rnd() * Math.PI * 2 };
  });
}

export const FLOWER_COLORS = ['#ffd84d', '#ff7aa8', '#ffffff', '#b99cff', '#ff9e5e'];

// زهور متفرقة على العشب + حلقة زهور حوالين المنصة
export function placeFlowers(map, seed, count = WORLD_DEFAULTS.flowers) {
  const pts = scatter(map, 'flowers:' + seed, count, { maxSlope: 0.8, minGap: 0.7, avoid: makeAvoid(map, -1) });
  const ring = [];
  const rnd = mulberry32(hashSeed('ring:' + seed));
  const n = 26;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + rnd() * 0.15;
    const r = SPAWN_RADIUS + 0.9 + rnd() * 0.5;
    const x = map.spawn.x + Math.cos(a) * r, z = map.spawn.z + Math.sin(a) * r;
    ring.push({ x, z, y: sampleHeight(map, x, z), r: rnd() });
  }
  return [...ring, ...pts].map((p, k) => {
    const rnd2 = mulberry32(hashSeed('flower:' + seed + ':' + k));
    return {
      x: p.x, y: p.y, z: p.z,
      color: FLOWER_COLORS[Math.floor(rnd2() * FLOWER_COLORS.length)],
      s: 0.7 + rnd2() * 0.6,
    };
  });
}

export function placeBushes(map, seed, count = WORLD_DEFAULTS.bushes) {
  const pts = scatter(map, 'bushes:' + seed, count, { maxSlope: 0.7, minGap: 2.4, avoid: makeAvoid(map, 1) });
  return pts.map((p, k) => {
    const rnd = mulberry32(hashSeed('bush:' + seed + ':' + k));
    return { x: p.x, y: p.y, z: p.z, s: 0.7 + rnd() * 0.7, rot: rnd() * Math.PI * 2 };
  });
}

// العالم كله من seed واحد
export function buildWorld(seed, opts = {}) {
  const o = { ...WORLD_DEFAULTS, ...opts };
  const map = buildHeightmap(seed, o);
  return {
    seed,
    size: o.size,
    cell: o.cell,
    waterLevel: o.waterLevel,
    map,
    pond: map.pond,
    spawn: { ...map.spawn, y: sampleHeight(map, map.spawn.x, map.spawn.z) },
    trees: placeTrees(map, seed, o.trees),
    rocks: placeRocks(map, seed, o.rocks),
    grass: placeGrass(map, seed, o.grass),
    flowers: placeFlowers(map, seed, o.flowers),
    bushes: placeBushes(map, seed, o.bushes),
  };
}
