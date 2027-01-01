// مشكاة — العالم ثلاثي الأبعاد: أرقام عشوائية بـseed وضوضاء (simplex) كتبناها بإيدينا.
// دوال نقية: مفيش DOM ولا THREE هنا، عشان الاختبارات تشتغل في Node.

// تحويل أي رقم أو نص لـuint32 ثابت (نفس المدخل = نفس النتيجة دايمًا)
export function hashSeed(n) {
  let h;
  if (typeof n === 'string') {
    // FNV-1a على النص عشان 'tree:12:3' و'tree:12:4' يطلعوا أرقام مختلفة
    h = 0x811c9dc5;
    for (let i = 0; i < n.length; i++) {
      h ^= n.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    h >>>= 0;
  } else {
    h = (Math.trunc(Number(n)) || 0) >>> 0;
  }
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

// مولّد أرقام عشوائية بـseed (mulberry32): بيرجّع دالة بترجع أرقام بين 0 و1
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// جدول التبديل (permutation) من الـseed
export function makePerm(seed) {
  const rnd = mulberry32(hashSeed(seed));
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const tmp = p[i]; p[i] = p[j]; p[j] = tmp;
  }
  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  return perm;
}

const GRAD2 = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;

function corner(perm, i, j, x, y) {
  let t = 0.5 - x * x - y * y;
  if (t < 0) return 0;
  t *= t;
  const g = GRAD2[perm[(i + perm[j & 511]) & 511] & 7];
  return t * t * (g[0] * x + g[1] * y);
}

// simplex noise ثنائي الأبعاد، القيم تقريبًا بين -1 و1
export function simplex2(perm, xin, yin) {
  const s = (xin + yin) * F2;
  const i = Math.floor(xin + s);
  const j = Math.floor(yin + s);
  const t = (i + j) * G2;
  const x0 = xin - (i - t);
  const y0 = yin - (j - t);
  const i1 = x0 > y0 ? 1 : 0;
  const j1 = x0 > y0 ? 0 : 1;
  const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2;
  const x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
  const ii = i & 255, jj = j & 255;
  const n = corner(perm, ii, jj, x0, y0)
    + corner(perm, ii + i1, jj + j1, x1, y1)
    + corner(perm, ii + 1, jj + 1, x2, y2);
  return 70 * n;
}

// عدة طبقات من الضوضاء فوق بعض (تلال ونعومة)
export function fbm2(perm, x, y, octaves = 4, lacunarity = 2, gain = 0.5) {
  let amp = 1, freq = 1, sum = 0, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * simplex2(perm, x * freq, y * freq);
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return sum / norm;
}

// الـseed الواحد بيحدد كل حاجة في العالم: التضاريس والأشجار والعشب والصخور
export function makeNoise(seed) {
  const perm = makePerm(seed);
  return {
    seed: Math.trunc(Number(seed)) || 0,
    perm,
    simplex: (x, y) => simplex2(perm, x, y),
    fbm: (x, y, octaves) => fbm2(perm, x, y, octaves),
  };
}
