// مشكاة — خط زمن المقدمة: العالم بيتبني قدام الناس من الضلمة لحد الشمس والبنت.
// دالة نقية: بتاخد الوقت (بالثواني من بداية المقدمة) وترجع حالة كل حاجة.

export const INTRO_TOTAL = 30;

export const INTRO_STEPS = Object.freeze([
  { name: 'code', from: 0, to: 5 },    // ضلمة وكود بيجري
  { name: 'ground', from: 5, to: 9 },  // الأرض بتطلع من الكود
  { name: 'grow', from: 9, to: 16 },   // الشجر والعشب والزهور والصخور
  { name: 'sky', from: 16, to: 21 },   // السما بتتفتح والشمس بتطلع
  { name: 'girl', from: 21, to: 27 },  // البنت بتظهر وبتبتسم
  { name: 'close', from: 27, to: 30 }, // الكاميرا بتقرب من وشها
]);

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const ease = (t) => t * t * (3 - 2 * t);

export function introState(t) {
  const x = Math.max(0, Number(t) || 0);
  const done = x >= INTRO_TOTAL;
  let step = INTRO_STEPS[INTRO_STEPS.length - 1];
  for (const s of INTRO_STEPS) {
    if (x < s.to) { step = s; break; }
  }
  return {
    phase: done ? 'done' : step.name,
    progress: done ? 1 : clamp01((x - step.from) / (step.to - step.from)),
    done,
    code: 1 - ease(clamp01((x - 5) / 4)),    // شفافية الكود اللي بيجري
    ground: ease(clamp01((x - 5) / 4)),      // الأرض بتطلع
    grow: ease(clamp01((x - 9) / 7)),        // الحاجات بتتبني
    sky: ease(clamp01((x - 16) / 5)),        // 0 ليل، 1 نهار
    girl: ease(clamp01((x - 21) / 6)),       // البنت بتظهر
    close: ease(clamp01((x - 27) / 3)),      // الكاميرا قريبة من وشها
  };
}

// المقدمة بتتخطى لو المستخدم طلب كده، أو لو حاسس بحركة قليلة في جهازه
export function shouldSkipIntro(search = '', reducedMotion = false) {
  if (reducedMotion) return true;
  return new URLSearchParams(search).get('intro') === '0';
}
