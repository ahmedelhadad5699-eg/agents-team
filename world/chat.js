// مشكاة — شات الدليل داخل العالم: بيكلّم الريلاي بنفس شكل الصفحة الرئيسية (POST /chat).
// الدوال هنا نقية ومعاها fetch بيتحقن من بره، عشان الاختبارات تشغّلها من غير شبكة.

export const RELAY = 'https://agents-team-relay.alaqadelrateb-eg.workers.dev';
export const GUIDE_PROVIDER = 'groq-qwen';
export const TIMEOUT_MS = 45000;
export const MAX_HISTORY = 12;

const SYSTEM = 'أنت دليل في عالم مشكاة ثلاثي الأبعاد. ردّ بالعربي البسيط وبجمل قصيرة. ' +
  'لو حد سألك عن حاجة في العالم، اوصفها بالكلام بس. ما تخترعش أرقام أو أسماء أماكن.';

// الرسالة بتتحول لشكل الريلاي: آخر كام رسالة بس، ومن غير أي حقول تانية
export function buildChatBody(history, text, opts = {}) {
  const clean = String(text || '').trim().slice(0, 1200);
  const past = (history || [])
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-MAX_HISTORY)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 1200) }));
  return {
    provider: opts.provider || GUIDE_PROVIDER,
    system: SYSTEM,
    messages: [...past, { role: 'user', content: clean }],
  };
}

// بنقرأ الرد ونرجّع نص بس. أي حاجة غلط بترجع رسالة عربي جاهزة، من غير الخطأ الخام.
export function readReply(json) {
  if (json && typeof json.text === 'string' && json.text.trim()) {
    return { ok: true, text: json.text.trim() };
  }
  return { ok: false, message: 'الدليل مش قادر يرد دلوقتي. جرّب تاني بعد شوية.' };
}

// النداء نفسه. deps.fetch و deps.AbortController بيتحقنوا في الاختبار.
export async function askGuide(deps, history, text, opts = {}) {
  const fetchFn = deps.fetch;
  const relay = deps.relay || RELAY;
  const timeoutMs = opts.timeoutMs || TIMEOUT_MS;
  const Ctl = deps.AbortController || globalThis.AbortController;
  const ctl = Ctl ? new Ctl() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  try {
    const res = await fetchFn(relay + '/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(buildChatBody(history, text, opts)),
      signal: ctl ? ctl.signal : undefined,
    });
    if (!res || !res.ok) {
      return { ok: false, message: 'الدليل مش متاح دلوقتي. جرّب تاني بعد شوية.' };
    }
    const json = await res.json();
    return readReply(json);
  } catch (e) {
    const timedOut = e && e.name === 'AbortError';
    return {
      ok: false,
      message: timedOut
        ? 'الدليل اتأخر في الرد. جرّب تاني.'
        : 'في مشكلة في الاتصال. جرّب تاني بعد شوية.',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
