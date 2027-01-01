// مشكاة — إعدادات الجودة: عادية (للموبايل والأجهزة الضعيفة) وعالية.
// دوال نقية: بتحدد الإعداد، ومش بتلمس الشاشة.

export const QUALITY = Object.freeze({
  low: Object.freeze({ id: 'low', label: 'عادية', maxPixelRatio: 1, shadows: false, grassShare: 0.45, flowerShare: 0.5, stars: 500 }),
  high: Object.freeze({ id: 'high', label: 'عالية', maxPixelRatio: 2, shadows: true, grassShare: 1, flowerShare: 1, stars: 1400 }),
});

// لو المستخدم اختار قبل كده بنحترم اختياره، غير كده الموبايل بياخد العادية
export function pickQuality({ saved = null, mobile = false } = {}) {
  if (saved === 'low' || saved === 'high') return saved;
  return mobile ? 'low' : 'high';
}

export function nextQuality(current) {
  return current === 'high' ? 'low' : 'high';
}

export function pixelRatioFor(quality, devicePixelRatio = 1) {
  const q = QUALITY[quality] || QUALITY.high;
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.min(dpr, q.maxPixelRatio);
}

// عدد الحاجات اللي بتتعرض فعلًا (العشب والزهور) حسب الجودة
export function visibleCount(quality, total, kind = 'grass') {
  const q = QUALITY[quality] || QUALITY.high;
  const share = kind === 'flower' ? q.flowerShare : q.grassShare;
  return Math.max(0, Math.floor(total * share));
}
