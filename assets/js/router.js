// الموزّع: بيقرا الطلب ويختار مين يستلمه — وبيقدر يقول ليه بالعربي.

import { normalizeArabic, toArabicDigits, clamp } from './util.js';

const DEPENDENCY_ORDER = ['research', 'math', 'translator', 'summarizer', 'code', 'planner', 'writer', 'verifier', 'artist', 'voice', 'general'];

const DETECTORS = [
  {
    id: 'code',
    weight: 6,
    test: (t) => /```|function\s|const\s|let\s|var\s|class\s|def\s|import\s|console\.|npm |git |python|جافا سكريبت|كود|ايرور|خطا في الكود|bug|stack ?trace|html|css|react|sql/i.test(t),
    reason: 'فيه كلام برمجة أو كود'
  },
  {
    id: 'math',
    weight: 6,
    test: (t) => /\d+\s*[-+*/×÷^%]\s*\d+|\d+\s*%\s*(من|of)|\d+\s*كيلو\s*(كام|الي)|احسب|نسبه|مئويه|معادله|مساحه/.test(t),
    reason: 'فيه أرقام وتعبير حسابي'
  },
  {
    id: 'translator',
    weight: 6,
    test: (t) => /ترجم|ترجمه|بالانجليزي|بالعربي|بالفرنسي|بالتركي|translate|in english|بالانقلش/.test(t),
    reason: 'طلب ترجمة صريح'
  },
  {
    id: 'artist',
    weight: 5,
    test: (t) => /ارسم|صمم|تصميم صوره|لوجو|شعار|بوستر|خلفيه|ايقونه|صوره ل|رسمه/.test(t),
    reason: 'طلب صورة أو رسم'
  },
  {
    id: 'summarizer',
    weight: 5,
    test: (t) => /لخص|تلخيص|ملخص|اختصر|الزبده|النقط المهمه/.test(t),
    reason: 'طلب تلخيص'
  },
  {
    id: 'planner',
    weight: 4,
    test: (t) => /خطه|خطط|خطوات|ازاي ابدا|منهج|جدول زمني/.test(t),
    reason: 'طلب خطة أو خطوات'
  },
  {
    id: 'voice',
    weight: 4,
    test: (t) => /اقرا(لي)?|بصوت|اسمعه|نطق/.test(t),
    reason: 'طلب قراءة بصوت'
  },
  {
    id: 'research',
    weight: 3,
    test: (t) => /ابحث|بحث|معلومات|مصدر|مصادر|تاريخ|مين هو|من هو|من هي|ايه هو|ايه هي|ازاي حصل|حقيقه|تعريف/.test(t),
    reason: 'طلب معلومة أو مصدر'
  },
  {
    id: 'writer',
    weight: 3,
    test: (t) => /اكتب|كتابه|مقال|بوست|رساله|سكريبت|سيناريو|قصه|محتوي|كابشن|اعلان|ايميل|صياغه/.test(t),
    reason: 'طلب كتابة أو صياغة'
  },
  {
    id: 'verifier',
    weight: 3,
    test: (t) => /راجع|دقق|اتاكد|صحح|صح كده/.test(t),
    reason: 'طلب مراجعة'
  }
];

export function scoreMembers(text, members) {
  const norm = normalizeArabic(text);
  const scores = [];
  for (const m of members) {
    if (m.id === 'general') continue;
    let score = 0;
    const hits = [];
    for (const kw of m.keywords || []) {
      const needle = normalizeArabic(kw.w);
      if (!needle) continue;
      if (norm.includes(needle)) {
        const bonus = needle.includes(' ') ? 1 : 0;
        score += (kw.weight || 1) + bonus;
        hits.push(kw.w);
      }
    }
    for (const d of DETECTORS) {
      if (d.id !== m.id) continue;
      if (d.test(norm)) {
        score += d.weight;
        hits.push(d.reason);
      }
    }
    // تعبير حسابي خالص = الحسّاب
    if (m.id === 'math' && /^[\s\d+\-*/^%().=؟?]+$/.test(norm) && /\d/.test(norm)) score += 10;
    scores.push({ id: m.id, name: m.name, score, hits: [...new Set(hits)] });
  }
  scores.sort((a, b) => b.score - a.score || DEPENDENCY_ORDER.indexOf(a.id) - DEPENDENCY_ORDER.indexOf(b.id));
  return scores;
}

export function routeJob(text, members, options = {}) {
  const scores = scoreMembers(text, members);
  const byId = Object.fromEntries(members.map((m) => [m.id, m]));
  const addressed = options.addressed && byId[options.addressed] ? options.addressed : null;

  if (addressed) {
    const m = byId[addressed];
    return {
      primary: m.id,
      pipeline: [m.id],
      scores,
      confidence: 100,
      why: [{ id: m.id, text: 'انت كلّمت ' + m.name + ' بنفسك، فالشغل راح له على طول.' }],
      addressed: true
    };
  }

  const top = scores[0];
  const FLOOR = 4;
  if (!top || top.score < FLOOR) {
    const general = byId.general || members[0];
    return {
      primary: general.id,
      pipeline: [general.id],
      scores,
      confidence: 35,
      why: [{ id: general.id, text: 'الشغل مش واضح تخصصه، فالمساعد خده وهيوّجه لو احتاج.' }],
      addressed: false
    };
  }

  const chosen = scores.filter((s) => s.score >= Math.max(FLOOR, top.score * 0.6)).slice(0, 2);
  const pipeline = chosen
    .map((s) => s.id)
    .sort((a, b) => DEPENDENCY_ORDER.indexOf(a) - DEPENDENCY_ORDER.indexOf(b));

  const total = scores.reduce((acc, s) => acc + s.score, 0) || 1;
  const confidence = clamp(Math.round((top.score / total) * 100) + 20, 35, 96);

  const ordered = [...chosen].sort((a, b) => pipeline.indexOf(a.id) - pipeline.indexOf(b.id));
  const why = ordered.map((s) => {
    const m = byId[s.id];
    const evidence = s.hits.slice(0, 3).map((h) => '«' + h + '»').join('، ');
    return {
      id: s.id,
      text: evidence
        ? m.name + ' لأن الشغل فيه ' + evidence + '.'
        : m.name + ' لأن ده تخصصه.'
    };
  });

  if (pipeline.length > 1) {
    why.push({
      id: pipeline[0],
      text: 'الشغل مركّب، فماشي بالترتيب: ' + pipeline.map((id) => byId[id].name).join(' ثم ') + '.'
    });
  }

  return { primary: pipeline[0], pipeline, scores, confidence, why, addressed: false };
}

export function confidenceLabel(c) {
  return 'ثقة ' + toArabicDigits(c) + '٪';
}
