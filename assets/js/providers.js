// طبقة المزوّدين: نداءات حقيقية لكل نوع قدرة. مفيش أي إجابة وهمية هنا.

export class ProviderError extends Error {
  constructor(code, message, detail) {
    super(message || code);
    this.name = 'ProviderError';
    this.code = code;
    this.detail = detail || null;
  }
}

const TIMEOUT_MS = 75000;

function withTimeout(env, ms = TIMEOUT_MS) {
  const fetchImpl = env.fetch || (typeof fetch !== 'undefined' ? fetch.bind(globalThis) : null);
  if (!fetchImpl) throw new ProviderError('env', 'مفيش اتصال متاح');
  return async (url, options = {}) => {
    if (typeof AbortController === 'undefined') return fetchImpl(url, options);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    try {
      return await fetchImpl(url, { ...options, signal: ctrl.signal });
    } finally {
      clearTimeout(timer);
    }
  };
}

export function providerById(registry, id) {
  return registry.providers.find((p) => p.id === id) || null;
}

export function keyFor(keys, providerId) {
  const k = keys && keys[providerId];
  return typeof k === 'string' && k.trim() ? k.trim() : '';
}

export function isAvailable(provider, keys, env = {}) {
  if (!provider) return false;
  if (provider.needsKey && !keyFor(keys, provider.id)) return false;
  if (provider.adapter === 'webspeech' && env.hasSpeech === false) return false;
  return true;
}

export function availability(provider, keys, env = {}) {
  if (!provider) return { available: false, reason: 'المزوّد مش موجود في السجل' };
  if (provider.needsKey && !keyFor(keys, provider.id)) {
    return { available: false, reason: 'محتاج مفتاح في الإعدادات' };
  }
  if (provider.adapter === 'webspeech' && env.hasSpeech === false) {
    return { available: false, reason: 'المتصفح ده مبيقراش صوت' };
  }
  return { available: true, reason: 'متاح' };
}

// أول مزوّد متاح في سلسلة العضو
export function pickProvider(member, registry, keys, env = {}) {
  for (const id of member.chain || []) {
    const p = providerById(registry, id);
    if (p && isAvailable(p, keys, env)) return p;
  }
  return null;
}

export function memberAvailability(member, registry, keys, env = {}) {
  const tried = [];
  for (const id of member.chain || []) {
    const p = providerById(registry, id);
    if (!p) { tried.push({ id, reason: 'مش في السجل' }); continue; }
    const a = availability(p, keys, env);
    if (a.available) return { available: true, provider: p, tried };
    tried.push({ id, reason: a.reason });
  }
  return { available: false, provider: null, tried };
}

async function readJson(res) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

async function checkHttp(res, provider) {
  if (res.ok) return;
  const body = await res.text().catch(() => '');
  const short = body.slice(0, 300);
  if (res.status === 401 || res.status === 403) throw new ProviderError('auth', 'المفتاح مرفوض', short);
  if (res.status === 402) throw new ProviderError('quota', 'الحد المجاني خلص', short);
  if (res.status === 429) throw new ProviderError('rate', 'زحمة على المزوّد', short);
  if (res.status >= 500) throw new ProviderError('server', 'المزوّد وقع', short);
  throw new ProviderError('http', 'رد غير متوقع (' + res.status + ')', short);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// ---------- محادثة ----------

async function chatOpenAI(provider, key, payload, env) {
  const models = payload.model ? [payload.model] : [provider.model, ...(provider.modelFallbacks || [])].filter(Boolean);
  let lastErr = null;
  for (const model of models) {
    try {
      return await chatOpenAIOnce(provider, key, { ...payload, model }, env);
    } catch (err) {
      lastErr = err;
      if (!(err instanceof ProviderError) || !['quota', 'rate', 'server', 'empty'].includes(err.code)) throw err;
    }
  }
  throw lastErr || new ProviderError('empty', 'رد فاضي');
}

async function chatOpenAIOnce(provider, key, payload, env) {
  const doFetch = withTimeout(env);
  const res = await doFetch(provider.baseUrl.replace(/\/$/, '') + '/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(key ? { Authorization: 'Bearer ' + key } : {})
    },
    body: JSON.stringify({
      model: payload.model || provider.model,
      messages: [{ role: 'system', content: payload.system }, ...payload.messages],
      temperature: payload.temperature ?? 0.5,
      max_tokens: payload.maxTokens || provider.maxTokens || 1200
    })
  });
  await checkHttp(res, provider);
  const data = await readJson(res);
  const text = data?.choices?.[0]?.message?.content;
  if (!text || !String(text).trim()) throw new ProviderError('empty', 'رد فاضي');
  return { text: String(text).trim(), provider: provider.id, model: data?.model || provider.model };
}

async function chatGemini(provider, key, payload, env) {
  const doFetch = withTimeout(env);
  const url =
    provider.baseUrl.replace(/\/$/, '') +
    '/models/' + encodeURIComponent(payload.model || provider.model) +
    ':generateContent?key=' + encodeURIComponent(key);
  const res = await doFetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: payload.system }] },
      contents: payload.messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }]
      })),
      generationConfig: { temperature: payload.temperature ?? 0.5, maxOutputTokens: payload.maxTokens || 1200 }
    })
  });
  await checkHttp(res, provider);
  const data = await readJson(res);
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const text = parts.map((p) => p.text || '').join('').trim();
  if (!text) throw new ProviderError('empty', 'رد فاضي');
  return { text, provider: provider.id, model: payload.model || provider.model };
}

export async function callChat(provider, keys, payload, env = {}) {
  const key = keyFor(keys, provider.id);
  if (provider.needsKey && !key) throw new ProviderError('no_key', 'محتاج مفتاح');
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      if (provider.adapter === 'gemini') return await chatGemini(provider, key, payload, env);
      return await chatOpenAI(provider, key, payload, env);
    } catch (err) {
      lastErr = err;
      const retryable = err instanceof ProviderError && (err.code === 'rate' || err.code === 'server' || err.code === 'network');
      if (!retryable || attempt === 1) break;
      await sleep(1200);
    }
  }
  if (lastErr instanceof ProviderError) throw lastErr;
  throw new ProviderError('network', 'الاتصال فشل', String(lastErr && lastErr.message ? lastErr.message : lastErr));
}

// ---------- بحث ----------

const STOP_PHRASES = [
  'ابحث عن', 'ابحث لي عن', 'ابحث لي', 'ابحث', 'دور على', 'دور لي على', 'فتش عن',
  'معلومات عن', 'معلومات', 'اكتبلي', 'اكتب لي', 'اكتب', 'وقولي', 'قولي', 'قلي',
  'عايز اعرف', 'عايز', 'محتاج', 'من فضلك', 'لو سمحت', 'وكمان', 'وبعدين',
  'ملخص', 'تلخيص', 'لخص', 'قصير', 'سريع', 'مختصر', 'ثم', 'وبرضه'
];

export function buildSearchVariants(text) {
  let s = String(text || '')
    .replace(/[\u064B-\u0652]/g, '')
    .replace(/[؟?!.,،;:"'()\[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  for (const phrase of STOP_PHRASES) {
    s = s.replace(new RegExp('(^|\\s)و?' + phrase.replace(/ /g, '\\s+') + '(?=\\s|$)', 'g'), ' ');
  }
  s = s.replace(/\s+/g, ' ').trim();
  const words = s.split(' ').filter(Boolean);
  const variants = [];
  if (words.length) {
    variants.push(words.join(' '));
    if (words.length > 3) variants.push(words.slice(0, 3).join(' '));
    if (words.length > 2) variants.push(words.slice(0, 2).join(' '));
  }
  if (text && !variants.includes(String(text).trim())) variants.push(String(text).trim());
  return [...new Set(variants.filter((v) => v && v.length > 1))];
}

export async function callSearch(provider, query, env = {}) {
  const doFetch = withTimeout(env, 30000);
  const variants = buildSearchVariants(query);
  let last = { results: [], lang: provider.lang, query };
  for (const v of variants) {
    last = await searchOnce(provider, v, doFetch);
    if (last.results.length) return { ...last, usedQuery: v };
  }
  return last;
}

async function searchOnce(provider, query, doFetch) {
  const base = provider.baseUrl;
  const searchParams = new URLSearchParams({
    action: 'query',
    list: 'search',
    srsearch: query,
    srlimit: '3',
    format: 'json',
    origin: '*'
  });
  const res = await doFetch(base + '?' + searchParams.toString());
  await checkHttp(res, provider);
  const data = await readJson(res);
  const hits = data?.query?.search || [];
  if (!hits.length) return { results: [], lang: provider.lang, query };
  const titles = hits.map((h) => h.title).slice(0, 2);
  const exParams = new URLSearchParams({
    action: 'query',
    prop: 'extracts',
    explaintext: '1',
    exintro: '1',
    redirects: '1',
    titles: titles.join('|'),
    format: 'json',
    origin: '*'
  });
  const res2 = await doFetch(base + '?' + exParams.toString());
  await checkHttp(res2, provider);
  const data2 = await readJson(res2);
  const pages = data2?.query?.pages ? Object.values(data2.query.pages) : [];
  const results = pages
    .filter((p) => p.extract && p.extract.trim())
    .map((p) => ({
      title: p.title,
      extract: p.extract.trim().slice(0, 1600),
      url: 'https://' + (provider.lang || 'ar') + '.wikipedia.org/wiki/' + encodeURIComponent(p.title.replace(/ /g, '_')),
      lang: provider.lang
    }));
  return { results, lang: provider.lang, query, hits: hits.map((h) => h.title) };
}

// ---------- رسم ----------

export function buildImageUrl(provider, prompt, opts = {}) {
  const seed = opts.seed || Math.floor(Math.random() * 1e6);
  const params = new URLSearchParams({
    width: String(opts.width || 768),
    height: String(opts.height || 768),
    model: opts.model || provider.model || 'flux',
    nologo: 'true',
    seed: String(seed)
  });
  return provider.baseUrl.replace(/\/$/, '') + '/' + encodeURIComponent(prompt) + '?' + params.toString();
}

export async function callImage(provider, prompt, env = {}) {
  const url = buildImageUrl(provider, prompt);
  const doFetch = withTimeout(env, 90000);
  const res = await doFetch(url, { method: 'GET' });
  if (!res.ok) {
    if (res.status === 429) throw new ProviderError('rate', 'زحمة على الرسم');
    throw new ProviderError('http', 'الرسم فشل (' + res.status + ')');
  }
  const type = res.headers && res.headers.get ? res.headers.get('content-type') || '' : '';
  if (type && !type.startsWith('image/')) throw new ProviderError('http', 'الرد مش صورة');
  return { url, prompt };
}

// ---------- صوت ----------

export async function callSpeech(provider, text, env = {}) {
  const synth = env.speechSynthesis || (typeof speechSynthesis !== 'undefined' ? speechSynthesis : null);
  if (!synth) throw new ProviderError('env', 'المتصفح ده مبيقراش صوت');
  const utter = new (env.SpeechSynthesisUtterance || SpeechSynthesisUtterance)(text);
  const voices = synth.getVoices ? synth.getVoices() : [];
  const arabic = voices.find((v) => /ar/i.test(v.lang)) || voices[0];
  if (arabic) utter.lang = arabic.lang;
  utter.rate = 1;
  await new Promise((resolve, reject) => {
    utter.onend = () => resolve();
    utter.onerror = () => reject(new ProviderError('speech', 'الصوت مطلعش'));
    synth.speak(utter);
    setTimeout(resolve, Math.min(60000, 4000 + text.length * 90));
  });
  return { spoken: true, voice: arabic ? arabic.name : 'صوت افتراضي' };
}

// ---------- حساب على الجهاز ----------

function tokenize(expr) {
  const tokens = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < expr.length && /[0-9.]/.test(expr[j])) j++;
      const num = Number(expr.slice(i, j));
      if (!Number.isFinite(num)) throw new Error('رقم غلط');
      tokens.push({ type: 'num', value: num });
      i = j;
      continue;
    }
    if ('+-*/^%()'.includes(ch)) { tokens.push({ type: 'op', value: ch }); i++; continue; }
    throw new Error('رمز مش مفهوم: ' + ch);
  }
  return tokens;
}

function toRpn(tokens) {
  const out = [];
  const ops = [];
  const prec = { '+': 1, '-': 1, '*': 2, '/': 2, '%': 3, '^': 4, u: 5 };
  const rightAssoc = { '^': true, u: true };
  let prev = null;
  for (const t of tokens) {
    if (t.type === 'num') { out.push(t); prev = t; continue; }
    const v = t.value;
    if (v === '(') { ops.push(t); prev = t; continue; }
    if (v === ')') {
      while (ops.length && ops[ops.length - 1].value !== '(') out.push(ops.pop());
      if (!ops.length) throw new Error('قوس مقفول من غير فتح');
      ops.pop();
      prev = t;
      continue;
    }
    if (v === '-' && (!prev || (prev.type === 'op' && prev.value !== ')'))) {
      ops.push({ type: 'op', value: 'u' });
      prev = { type: 'op', value: 'u' };
      continue;
    }
    while (ops.length) {
      const top = ops[ops.length - 1];
      if (top.value === '(') break;
      const p1 = prec[v];
      const p2 = prec[top.value];
      if (p2 > p1 || (p2 === p1 && !rightAssoc[v])) out.push(ops.pop());
      else break;
    }
    ops.push(t);
    prev = t;
  }
  while (ops.length) {
    const op = ops.pop();
    if (op.value === '(') throw new Error('قوس مفتوح من غير قفل');
    out.push(op);
  }
  return out;
}

function evalRpn(rpn) {
  const st = [];
  for (const t of rpn) {
    if (t.type === 'num') { st.push(t.value); continue; }
    if (t.value === 'u') {
      if (!st.length) throw new Error('ناقص رقم');
      st.push(-st.pop());
      continue;
    }
    const b = st.pop();
    const a = st.pop();
    if (a === undefined || b === undefined) throw new Error('تعبير ناقص');
    switch (t.value) {
      case '+': st.push(a + b); break;
      case '-': st.push(a - b); break;
      case '*': st.push(a * b); break;
      case '/': if (b === 0) throw new Error('قسمة على صفر'); st.push(a / b); break;
      case '%': st.push(a % b); break;
      case '^': st.push(Math.pow(a, b)); break;
      default: throw new Error('عملية غريبة');
    }
  }
  if (st.length !== 1) throw new Error('التعبير مش مظبوط');
  return st[0];
}

const UNITS = {
  'كيلو|كجم|كج|kg': { group: 'mass', factor: 1 },
  'باوند|رطل|lb|lbs|pound': { group: 'mass', factor: 0.45359237 },
  'جرام|جم|g': { group: 'mass', factor: 0.001 },
  'بوصه|بوصة|انش|inch|in': { group: 'len', factor: 0.0254 },
  'سنتيمتر|سم|cm': { group: 'len', factor: 0.01 },
  'متر|m': { group: 'len', factor: 1 },
  'كيلومتر|كم|km': { group: 'len', factor: 1000 },
  'ميل|mile|mi': { group: 'len', factor: 1609.344 }
};

function unitMatch(text) {
  for (const key of Object.keys(UNITS)) {
    const re = new RegExp('^(' + key + ')$');
    if (re.test(text)) return UNITS[key];
  }
  return null;
}

export async function callCompute(provider, text, env = {}) {
  const norm = String(text)
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[×✕]/g, '*')
    .replace(/÷/g, '/')
    .replace(/٪/g, '%')
    .replace(/,/g, '')
    .replace(/\u060C/g, ',')
    .trim();

  // نسبة من رقم: "٢٠% من ٣٥٠"
  const pct = norm.match(/(\d+(?:\.\d+)?)\s*%\s*(?:من|of)\s*(\d+(?:\.\d+)?)/);
  if (pct) {
    const value = (Number(pct[1]) * Number(pct[2])) / 100;
    return {
      ok: true,
      value,
      expression: pct[1] + '% من ' + pct[2],
      display: {
        expression: arabizeDigits(pct[1]) + '٪ من ' + arabizeDigits(pct[2]),
        value: arabizeDigits(round(value))
      },
      steps: [
        arabizeDigits(pct[1]) + '٪ = ' + arabizeDigits(pct[1]) + '/١٠٠',
        arabizeDigits(pct[1]) + '/١٠٠ × ' + arabizeDigits(pct[2]) + ' = ' + arabizeDigits(round(value))
      ]
    };
  }

  // تحويل وحدات: "١٠ كيلو كام باوند"
  const conv = norm.match(/(\d+(?:\.\d+)?)\s*([^\s\d]+)\s*(?:كام|الي|إلى|ل|to|=)?\s*([^\s\d]+)?/);
  if (conv && conv[3]) {
    const from = unitMatch(conv[2].replace(/[^\u0621-\u064Aa-zA-Z]/g, ''));
    const to = unitMatch(conv[3].replace(/[^\u0621-\u064Aa-zA-Z]/g, ''));
    if (from && to && from.group === to.group) {
      const base = Number(conv[1]) * from.factor;
      const value = base / to.factor;
      return {
        ok: true,
        value,
        expression: conv[1] + ' ' + conv[2] + ' → ' + conv[3],
        display: {
          expression: arabizeDigits(conv[1]) + ' ' + conv[2] + ' = ',
          value: arabizeDigits(round(value)) + ' ' + conv[3]
        },
        steps: [
          arabizeDigits(conv[1]) + ' × ' + arabizeDigits(from.factor) + ' = ' + arabizeDigits(round(base)),
          arabizeDigits(round(base)) + ' ÷ ' + arabizeDigits(to.factor) + ' = ' + arabizeDigits(round(value))
        ]
      };
    }
  }

  // تعبير حسابي خالص
  const cleaned = norm
    .replace(/[=؟?]/g, ' ')
    .replace(/(?:احسب|احسبلي|كام|يساوي|الناتج|بكام|قد ايه|قد إيه)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const expr = cleaned.replace(/[^0-9+\-*/^%().\s]/g, '').trim();
  if (!expr || !/\d/.test(expr) || !/[+\-*/^%]/.test(expr)) {
    return { ok: false, reason: 'مفيش تعبير حسابي واضح في الكلام' };
  }
  try {
    const value = evalRpn(toRpn(tokenize(expr)));
    if (!Number.isFinite(value)) return { ok: false, reason: 'الناتج مش رقم حقيقي' };
    return {
      ok: true,
      value,
      expression: expr,
      display: { expression: arabizeDigits(expr), value: arabizeDigits(round(value)) },
      steps: [arabizeDigits(expr) + ' = ' + arabizeDigits(round(value))]
    };
  } catch (err) {
    return { ok: false, reason: 'مقدرتش أحسب: ' + err.message };
  }
}

export function arabizeDigits(s) {
  return String(s).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

export function round(n, digits = 6) {
  if (!Number.isFinite(n)) return String(n);
  const r = Math.round(n * Math.pow(10, digits)) / Math.pow(10, digits);
  return String(r);
}
