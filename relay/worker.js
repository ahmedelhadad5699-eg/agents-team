/* agents-team relay — طابور الغرفة + ذاكرة + مخرجات + (اختياري) نداءات بمفاتيح.
   الصفحة بتحط طلب، والدرايفر (متصفح) بياخده ويرجّع أحداث الغرفة.
   التوكن: DRIVER_TOKEN في env، أو بصمة SHA-256 بتاعته هنا (البصمة آمنة تنشر). */

const ALLOW_ORIGINS = [
  'https://ahmedelhadad5699-eg.github.io',
  'http://localhost:8000',
  'http://127.0.0.1:8000'
];

const PROVIDERS = {
  groq:     { kind:'openai', url:'https://api.groq.com/openai/v1/chat/completions', key:'GROQ_KEY',     model:'llama-3.3-70b-versatile' },
  deepseek: { kind:'openai', url:'https://api.deepseek.com/v1/chat/completions',    key:'DEEPSEEK_KEY', model:'deepseek-chat' },
  kimi:     { kind:'openai', url:'https://api.moonshot.ai/v1/chat/completions',     key:'KIMI_KEY',     model:'kimi-k2-0905-preview' },
  glm:      { kind:'openai', url:'https://api.z.ai/api/paas/v4/chat/completions',   key:'ZAI_KEY',      model:'glm-4.6' },
  qwen:     { kind:'openai', url:'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions', key:'DASHSCOPE_KEY', model:'qwen-plus' },
  gemini:   { kind:'gemini', key:'GEMINI_KEY', model:'gemini-2.0-flash' }
};

const DRIVER_SHA256 = '2174156ea9e1fbcc29b0610ffdf0195e439ff73b1af1a9ea0e93b1f229742a90';

function corsHeaders(origin) {
  const ok = ALLOW_ORIGINS.indexOf(origin) >= 0;
  return {
    'Access-Control-Allow-Origin': ok ? origin : ALLOW_ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'content-type,x-driver',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}
function json(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: Object.assign({ 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store' }, corsHeaders(origin))
  });
}
function fail(code, message, status, origin, extra) {
  return json(Object.assign({ error:{ code:code, message:message } }, extra || {}), status || 400, origin);
}

async function driverOk(req, env) {
  const tok = req.headers.get('x-driver') || '';
  if (!tok) return false;
  if (env && env.DRIVER_TOKEN) return tok === env.DRIVER_TOKEN;
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(tok));
  const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return hex === DRIVER_SHA256;
}

const hits = new Map();
function limited(ip, max) {
  const now = Date.now();
  const slot = hits.get(ip) || { n:0, t:now };
  if (now - slot.t > 60000) { slot.n = 0; slot.t = now; }
  slot.n += 1;
  hits.set(ip, slot);
  return slot.n > (max || 40);
}

function uid(prefix) {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/* ---------------- الغرفة (Durable Object) ---------------- */
export class Room {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.db = { seq:0, events:[], jobs:[], memory:[], artifacts:[], driver:{ last:0, note:'' } };
    this.ready = null;
  }
  async load() {
    if (!this.ready) {
      this.ready = this.state.storage.get('db').then((d) => { if (d) this.db = Object.assign(this.db, d); });
    }
    return this.ready;
  }
  async save() { await this.state.storage.put('db', this.db); }

  append(ev) {
    this.db.seq += 1;
    ev.seq = this.db.seq;
    this.db.events.push(ev);
    if (this.db.events.length > 600) this.db.events = this.db.events.slice(-500);
    return ev.seq;
  }

  jobView(j) {
    return { id:j.id, text:j.text, ts:j.ts, state:j.state, plan:j.plan || null, steps:j.steps || [], artifacts:j.artifacts || [] };
  }

  async fetch(req) {
    await this.load();
    const url = new URL(req.url);
    const p = url.pathname;
    const now = Date.now();

    if (p === '/send') {
      const body = await req.json().catch(() => ({}));
      const text = String(body.text || '').slice(0, 4000);
      if (!text) return json({ error:{ code:'empty', message:'مفيش نص' } }, 400);
      const plan = body.plan || null;
      const steps = (plan && Array.isArray(plan.steps) ? plan.steps : []).slice(0, 6).map((s, i) => ({
        id: String(s.id || ('s' + (i + 1))).slice(0, 12),
        member: String(s.member || '').slice(0, 40),
        title: String(s.title || '').slice(0, 160),
        kind: String(s.kind || 'work').slice(0, 12),
        group: Number(s.group) || (i + 1),
        state: 'todo',
        note: ''
      }));
      const job = { id: uid('j'), text:text, plan:plan, steps:steps, ts:now, state:'pending', artifacts:[] };
      this.db.jobs.unshift(job);
      this.db.jobs = this.db.jobs.slice(0, 40);
      const seq = this.append({ type:'user', text:text, job:job.id, ts:now });
      await this.save();
      return json({ job:job.id, seq:seq });
    }

    if (p === '/events') {
      const since = parseInt(url.searchParams.get('since') || '0', 10) || 0;
      const events = this.db.events.filter((e) => e.seq > since).slice(-140);
      const next = events.length ? events[events.length - 1].seq : this.db.seq;
      return json({
        events:events,
        next:next,
        driver:{ online: now - (this.db.driver.last || 0) < 90000, last:this.db.driver.last || 0, note:this.db.driver.note || '' },
        jobs:this.db.jobs.slice(0, 8).map((j) => this.jobView(j)),
        artifacts:this.db.artifacts.slice(-12).reverse(),
        memoryCount:this.db.memory.length
      });
    }

    if (p === '/job') {
      const id = url.searchParams.get('id');
      const j = this.db.jobs.find((x) => x.id === id);
      if (!j) return json({ error:{ code:'not_found' } }, 404);
      return json({ job:this.jobView(j), artifacts:this.db.artifacts.filter((a) => a.job === id) });
    }

    if (p === '/hello') {
      this.db.driver.last = now;
      const body = await req.json().catch(() => ({}));
      if (body && body.note) this.db.driver.note = String(body.note).slice(0, 160);
      await this.save();
      return json({ ok:true, online:true, pending:this.db.jobs.filter((j) => j.state === 'pending').length });
    }

    if (p === '/pending') {
      this.db.driver.last = now;
      await this.save();
      return json({
        jobs:this.db.jobs.filter((j) => j.state === 'pending' || j.state === 'running').map((j) => this.jobView(j)),
        memory:this.db.memory.slice(-40)
      });
    }

    if (p === '/event') {
      const body = await req.json().catch(() => ({}));
      const list = Array.isArray(body.events) ? body.events : (body.type ? [body] : []);
      const seqs = [];
      for (const raw of list) {
        if (!raw || !raw.type) continue;
        seqs.push(this.append({
          type:String(raw.type).slice(0, 20),
          member:raw.member ? String(raw.member).slice(0, 40) : null,
          step:raw.step ? String(raw.step).slice(0, 12) : null,
          text:String(raw.text || '').slice(0, 12000),
          meta:raw.meta || null,
          job:raw.job ? String(raw.job) : null,
          ts:now
        }));
      }
      if (body.step && body.step.id) this.setStep(body.job, body.step);
      if (body.job && body.state) {
        const j = this.db.jobs.find((x) => x.id === body.job);
        if (j) {
          j.state = String(body.state);
          if (j.state === 'done') j.doneAt = now;
        }
      }
      this.db.driver.last = now;
      await this.save();
      return json({ ok:true, seqs:seqs });
    }

    if (p === '/cancel') {
      const body = await req.json().catch(() => ({}));
      const j = this.db.jobs.find((x) => x.id === body.job);
      if (j) j.state = 'canceled';
      this.append({ type:'note', text:'اتلغى الطلب.', job:body.job || null, ts:now, meta:{ kind:'info' } });
      await this.save();
      return json({ ok:true });
    }

    if (p === '/memory') {
      if (req.method === 'POST') {
        const body = await req.json().catch(() => ({}));
        const text = String(body.text || '').trim().slice(0, 600);
        if (!text) return json({ error:{ code:'empty' } }, 400);
        const fact = { id:uid('m'), ts:now, text:text, tags:(body.tags || []).slice(0, 6), source:String(body.source || 'driver').slice(0, 12) };
        const dup = this.db.memory.find((m) => m.text === text);
        if (!dup) this.db.memory.push(fact);
        if (this.db.memory.length > 120) this.db.memory = this.db.memory.slice(-100);
        await this.save();
        return json({ ok:true, fact:dup || fact, total:this.db.memory.length });
      }
      return json({ memory:this.db.memory.slice(-60) });
    }

    if (p === '/memory/delete') {
      const body = await req.json().catch(() => ({}));
      const before = this.db.memory.length;
      this.db.memory = this.db.memory.filter((m) => m.id !== body.id);
      await this.save();
      return json({ ok:true, removed:before - this.db.memory.length });
    }

    if (p === '/artifact') {
      if (req.method === 'POST') {
        const body = await req.json().catch(() => ({}));
        if (body.id) {
          const ex = this.db.artifacts.find((x) => x.id === body.id);
          if (!ex) return json({ error:{ code:'not_found' } }, 404);
          if (body.link) ex.link = String(body.link).slice(0, 500);
          if (body.title) ex.title = String(body.title).slice(0, 160);
          await this.save();
          return json({ ok:true, id:ex.id, link:ex.link || null });
        }
        const title = String(body.title || 'مخرج').slice(0, 160);
        const bodyText = String(body.body || '').slice(0, 60000);
        if (!bodyText.trim()) return json({ error:{ code:'empty' } }, 400);
        const art = { id:uid('a'), ts:now, job:body.job || null, title:title, kind:String(body.kind || 'md').slice(0, 10), body:bodyText, member:body.member || null, link:body.link ? String(body.link).slice(0, 500) : null };
        this.db.artifacts.push(art);
        if (this.db.artifacts.length > 60) this.db.artifacts = this.db.artifacts.slice(-40);
        const j = this.db.jobs.find((x) => x.id === body.job);
        if (j) { j.artifacts = (j.artifacts || []).concat([art.id]); }
        await this.save();
        return json({ ok:true, id:art.id, title:title });
      }
      const id = url.searchParams.get('id');
      if (id) {
        const a = this.db.artifacts.find((x) => x.id === id);
        if (!a) return json({ error:{ code:'not_found' } }, 404);
        return json({ artifact:a });
      }
      return json({ artifacts:this.db.artifacts.slice(-20).reverse() });
    }

    return json({ error:{ code:'not_found', message:'مسار مش معروف' } }, 404);
  }

  setStep(jobId, step) {
    const j = this.db.jobs.find((x) => x.id === jobId);
    if (!j) return;
    const s = (j.steps || []).find((x) => x.id === step.id);
    if (!s) return;
    if (step.state) s.state = String(step.state).slice(0, 12);
    if (step.note != null) s.note = String(step.note).slice(0, 300);
    if (s.state === 'doing') s.startedAt = s.startedAt || Date.now();
    if (s.state === 'done' || s.state === 'failed') s.endedAt = Date.now();
  }
}

/* ---------------- نداءات المزوّدين (وضع المفاتيح الاختياري) ---------------- */
async function callOpenAI(p, key, body) {
  const messages = [];
  if (body.system) messages.push({ role:'system', content:String(body.system) });
  for (const m of body.messages || []) messages.push({ role:m.role === 'assistant' ? 'assistant' : 'user', content:String(m.content || '') });
  const r = await fetch(p.url, {
    method:'POST',
    headers:{ 'content-type':'application/json', authorization:'Bearer ' + key },
    body:JSON.stringify({
      model: body.model || p.model,
      messages: messages,
      temperature: typeof body.temperature === 'number' ? body.temperature : 0.6,
      max_tokens: Math.min(Math.max(parseInt(body.max_tokens, 10) || 900, 64), 3000)
    }),
    signal: AbortSignal.timeout(45000)
  });
  const raw = await r.text();
  let j = {}; try { j = JSON.parse(raw); } catch (e) {}
  if (!r.ok) {
    const detail = (j.error && (j.error.message || j.error.type)) || raw.slice(0, 300) || ('HTTP ' + r.status);
    return { status:r.status, detail:String(detail) };
  }
  const c = j.choices && j.choices[0];
  const text = c && c.message && (c.message.content || '') || '';
  if (!String(text).trim()) return { status:502, detail:'رد فاضي من المزوّد' };
  return { text:String(text).trim(), model:j.model || p.model, usage:j.usage || null };
}

async function callGemini(p, key, body) {
  const contents = (body.messages || []).map((m) => ({ role:m.role === 'assistant' ? 'model' : 'user', parts:[{ text:String(m.content || '') }] }));
  const payload = {
    contents: contents,
    generationConfig: { temperature: typeof body.temperature === 'number' ? body.temperature : 0.6, maxOutputTokens: Math.min(Math.max(parseInt(body.max_tokens, 10) || 900, 64), 3000) }
  };
  if (body.system) payload.systemInstruction = { parts:[{ text:String(body.system) }] };
  const model = body.model || p.model;
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
    method:'POST',
    headers:{ 'content-type':'application/json', 'x-goog-api-key':key },
    body:JSON.stringify(payload),
    signal: AbortSignal.timeout(45000)
  });
  const raw = await r.text();
  let j = {}; try { j = JSON.parse(raw); } catch (e) {}
  if (!r.ok) {
    const detail = (j.error && (j.error.message || j.error.status)) || raw.slice(0, 300) || ('HTTP ' + r.status);
    return { status:r.status, detail:String(detail) };
  }
  const cand = j.candidates && j.candidates[0];
  const parts = (cand && cand.content && cand.content.parts) || [];
  const text = parts.map((x) => x.text || '').join('').trim();
  if (!text) return { status:502, detail:'رد فاضي من المزوّد' + (cand && cand.finishReason ? ' (' + cand.finishReason + ')' : '') };
  return { text:text, model:model, usage:j.usageMetadata || null };
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const url = new URL(req.url);
    const ip = req.headers.get('cf-connecting-ip') || 'x';

    if (req.method === 'OPTIONS') return new Response(null, { status:204, headers:corsHeaders(origin) });

    if (url.pathname === '/health' || url.pathname === '/') {
      const providers = {};
      for (const id of Object.keys(PROVIDERS)) {
        const p = PROVIDERS[id];
        providers[id] = { configured: !!(env && env[p.key]), model:p.model, kind:p.kind };
      }
      return json({ ok:true, service:'agents-team-relay', v:2, driverToken:!!(env && env.DRIVER_TOKEN) || !!DRIVER_SHA256, providers:providers }, 200, origin);
    }

    if (url.pathname.startsWith('/q/')) {
      const sub = url.pathname.slice(2);
      const id = env.ROOM.idFromName('team');
      const stub = env.ROOM.get(id);
      const driverOnly = ['/q/event', '/q/hello', '/q/pending'];
      if (driverOnly.indexOf(url.pathname) >= 0) {
        if (!(await driverOk(req, env))) return fail('forbidden', 'توكن الدرايفر غلط', 403, origin);
      }
      if (sub === '/send' && limited(ip, 20)) return fail('rate_limited', 'طلبات كتير', 429, origin);
      const target = new URL(req.url);
      target.pathname = sub;
      const r = await stub.fetch(new Request(target.toString(), {
        method:req.method,
        headers:req.headers,
        body:(req.method === 'GET' || req.method === 'DELETE') ? undefined : await req.text()
      }));
      const body = await r.text();
      return new Response(body, { status:r.status, headers:Object.assign({ 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store' }, corsHeaders(origin)) });
    }

    if (url.pathname === '/chat') {
      if (req.method !== 'POST') return fail('method', 'POST بس', 405, origin);
      if (limited(ip, 40)) return fail('rate_limited', 'طلبات كتير في وقت قصير', 429, origin);
      let body = {};
      try { body = await req.json(); } catch (e) { return fail('bad_json', 'الجسم مش JSON', 400, origin); }
      const p = PROVIDERS[body.provider];
      if (!p) return fail('unknown_provider', 'مفيش مزوّد بالاسم ده: ' + body.provider, 400, origin);
      const key = env && env[p.key];
      if (!key) return fail('no_key', 'مفيش مفتاح لـ ' + body.provider + ' على الريلاي', 503, origin, { provider:body.provider });
      const started = Date.now();
      try {
        const out = p.kind === 'gemini' ? await callGemini(p, key, body) : await callOpenAI(p, key, body);
        if (out.text) return json({ text:out.text, provider:body.provider, model:out.model, usage:out.usage, ms:Date.now() - started }, 200, origin);
        const code = out.status === 401 || out.status === 403 ? 'invalid_key'
          : out.status === 402 ? 'no_balance'
          : out.status === 429 ? 'rate_limited'
          : out.status === 404 ? 'bad_model'
          : 'upstream';
        return fail(code, out.detail, out.status || 502, origin, { provider:body.provider });
      } catch (e) {
        const msg = String((e && e.message) || e);
        const timeout = /timeout|abort/i.test(msg);
        return fail(timeout ? 'timeout' : 'network', timeout ? 'المزوّد مردش في الوقت' : msg.slice(0, 300), timeout ? 504 : 502, origin, { provider:body.provider });
      }
    }

    return fail('not_found', 'مفيش المسار ده', 404, origin);
  }
};
