// مشكاة — مولّدات العالم: التضاريس والأشجار والعشب والصخور، كلها من الـseed.
// دوال نقية (من غير THREE): الناتج أرقام وقوايم، والمشهد بيرسمها في scene.js.

import { makeNoise, mulberry32, hashSeed } from './noise.js';

export const WORLD_DEFAULTS = Object.freeze({
  size: 64,        // عدد المربعات على كل ضلع (الأرض مربعة)
  cell: 1,         // طول الضلع الواحد بالوحدات
  heightScale: 6,  // أقصى ارتفاع للتلال
  waterLevel: -0.9, // الأرض اللي تحت الخط دا بتبقى ميه
  trees: 70,
  rocks: 40,
  grass: 220,
});

// ارتفاع نقطة في العالم: قيمة بين تقريبًا -1 و1 بعد ما نحوّلها لتلال ناعمة
export function heightAt(noise, x, z, heightScale = WORLD_DEFAULTS.heightScale) {
  const base = noise.fbm(x * 0.06, z * 0.06, 4);
  // نخلي الوسط أعلى شوية عشان العالم ما يبقاش مسطح
  const ridge = 1 - Math.abs(noise.simplex(x * 0.03 + 11.7, z * 0.03 - 4.2));
  const v = base * 0.8 + ridge * 0.25;
  return v * heightScale;
}

// مصفوفة ارتفاعات (size+1) × (size+1) عشان الحواف تتقابل
export function buildHeightmap(seed, opts = {}) {
  const o = { ...WORLD_DEFAULTS, ...opts };
  const noise = makeNoise(seed);
  const n = o.size + 1;
  const data = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      data[j * n + i] = heightAt(noise, i * o.cell, j * o.cell, o.heightScale);
    }
  }
  return { size: o.size, cell: o.cell, data, noise, heightScale: o.heightScale };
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

// بنعرف المكان اللي يتحط فيه حاجة: فوق الميه، ومش منحدر أوي
function isDry(map, x, z, opts) {
  const h = sampleHeight(map, x, z);
  if (h <= opts.waterLevel + 0.2) return false;
  if (slopeAt(map, x, z) > opts.maxSlope) return false;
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

// الأشجار: ارتفاعها وحجمها بيختلفوا بالعشوائية اللي جوّه كل نقطة
export function placeTrees(map, seed, count = WORLD_DEFAULTS.trees) {
  const pts = scatter(map, 'trees:' + seed, count, { maxSlope: 0.9, minGap: 2.2 });
  return pts.map((p, k) => {
    const rnd = mulberry32(hashSeed('tree:' + seed + ':' + k));
    return {
      x: p.x, y: p.y, z: p.z,
      height: 1.6 + rnd() * 1.6,
      crown: 0.7 + rnd() * 0.6,
      rot: rnd() * Math.PI * 2,
      kind: rnd() < 0.35 ? 'pine' : 'round',
    };
  });
}

export function placeRocks(map, seed, count = WORLD_DEFAULTS.rocks) {
  const pts = scatter(map, 'rocks:' + seed, count, { maxSlope: 2.2, minGap: 1.2 });
  return pts.map((p, k) => {
    const rnd = mulberry32(hashSeed('rock:' + seed + ':' + k));
    return {
      x: p.x, y: p.y, z: p.z,
      scale: 0.35 + rnd() * 0.7,
      rot: rnd() * Math.PI * 2,
    };
  });
}

export function placeGrass(map, seed, count = WORLD_DEFAULTS.grass) {
  const pts = scatter(map, 'grass:' + seed, count, { maxSlope: 1.0, minGap: 0.45 });
  return pts.map((p, k) => {
    const rnd = mulberry32(hashSeed('grass:' + seed + ':' + k));
    return { x: p.x, y: p.y, z: p.z, h: 0.25 + rnd() * 0.35, rot: rnd() * Math.PI * 2 };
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
    trees: placeTrees(map, seed, o.trees),
    rocks: placeRocks(map, seed, o.rocks),
    grass: placeGrass(map, seed, o.grass),
  };
}
