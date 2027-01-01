/* agents-team relay — طابور الغرفة + ذاكرة + مخرجات + (اختياري) نداءات بمفاتيح.
   الصفحة بتحط طلب، والدرايفر (متصفح) بياخده ويرجّع أحداث الغرفة.
   التوكن: DRIVER_TOKEN في env، أو بصمة SHA-256 بتاعته هنا (البصمة آمنة تنشر). */

const ALLOW_ORIGINS = [
  'https://ahmedelhadad5699-eg.github.io',
  'http://localhost:8000',
  'http://127.0.0.1:8000'
];

const PROVIDERS = {
  groq:     { kind:'openai', url:'https://api.groq.com/openai/v1/chat/completions', key:'GROQ_KEY',     model:'openai/gpt-oss-120b' },
  'groq-qwen': { kind:'openai', url:'https://api.groq.com/openai/v1/chat/completions', key:'GROQ_KEY',  model:'qwen/qwen3.8-27b' },
  'groq-allam':{ kind:'openai', url:'https://api.groq.com/openai/v1/chat/completions', key:'GROQ_KEY',  model:'allam-2-7b' },
  deepseek: { kind:'openai', url:'https://api.deepseek.com/v1/chat/completions',    key:'DEEPSEEK_KEY', model:'deepseek-chat' },
  kimi:     { kind:'openai', url:'https://api.moonshot.ai/v1/chat/completions',     key:'KIMI_KEY',     model:'kimi-k2-0905-preview' },
  glm:      { kind:'openai', url:'https://api.z.ai/api/paas/v4/chat/completions',   key:'ZAI_KEY',      model:'glm-4.6' },
  qwen:     { kind:'openai', url:'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions', key:'DASHSCOPE_KEY', model:'qwen-plus' },
  gemini:   { kind:'gemini', key:'GEMINI_KEY', model:'gemini-2.0-flash' },
  openrouter:{ kind:'openai', url:'https://openrouter.ai/api/v1/chat/completions', key:'OPENROUTER_KEY', model:'nvidia/nemotron-3.5-lightning:free' },
  'or-glm':   { kind:'openai', url:'https://openrouter.ai/api/v1/chat/completions', key:'OPENROUTER_KEY', model:'~z-ai/glm-latest:free' , tmo:45000, mt:1400 },
  'or-ultra': { kind:'openai', url:'https://openrouter.ai/api/v1/chat/completions', key:'OPENROUTER_KEY', model:'nvidia/nemotron-3-ultra-550b-a55b:free' , tmo:45000 },
  'nv-nemotron':{ kind:'openai', url:'https://integrate.api.nvidia.com/v1/chat/completions', key:'NVIDIA_KEY', model:'nvidia/nemotron-3.5-lightning-30b-a3b' , tmo:45000 },
  'nv-ultra':   { kind:'openai', url:'https://integrate.api.nvidia.com/v1/chat/completions', key:'NVIDIA_KEY', model:'nvidia/nemotron-3-ultra-550b-a55b' , tmo:55000 },
  'nv-nano':    { kind:'openai', url:'https://integrate.api.nvidia.com/v1/chat/completions', key:'NVIDIA_KEY', model:'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning' , tmo:45000 },
  'nv-super-vl':{ kind:'openai', url:'https://integrate.api.nvidia.com/v1/chat/completions', key:'NVIDIA_KEY', model:'nvidia/nemotron-3.5-super-vl-120b-a12b' , tmo:60000 },
  'nv-laguna':  { kind:'openai', url:'https://integrate.api.nvidia.com/v1/chat/completions', key:'NVIDIA_KEY', model:'poolside/laguna-xs-2.1' , tmo:45000 },
  'nv-qwen':    { kind:'openai', url:'https://integrate.api.nvidia.com/v1/chat/completions', key:'NVIDIA_KEY', model:'qwen/qwen4-35b-a3b' , tmo:45000 },
  'nv-inkling-mini':{ kind:'openai', url:'https://integrate.api.nvidia.com/v1/chat/completions', key:'NVIDIA_KEY', model:'thinkingmachines/inkling-2-mini' , tmo:60000, mt:1600 },
  'nv-inkling-small':{ kind:'openai', url:'https://integrate.api.nvidia.com/v1/chat/completions', key:'NVIDIA_KEY', model:'thinkingmachines/inkling-2-small' , tmo:60000, mt:1400 },
  'open-free':  { kind:'openai', url:'https://text.pollinations.ai/openai', key:'NO_KEY', model:'openai' }
};

const DRIVER_SHA256 = '3c48be1a36764a9527ab3f7ce41d552c03a8f83b7cb0cdc360ee5c4673ece3ae';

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
    this.db = { seq:0, events:[], jobs:[], memory:[], artifacts:[], keys:{}, driver:{ last:0, note:'' }, users:{}, invites:{}, audit:[] };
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

    /* ---------- مستخدمين وصلاحيات ---------- */
    if (p === '/invite') {
      if (req.method !== 'POST') return json({ error:{ code:'method' } }, 405);
      const b = await req.json().catch(() => ({}));
      const code = 'inv-' + Math.random().toString(36).slice(2, 8);
      const inv = {
        code: code,
        name: String(b.name || 'ضيف').slice(0, 40),
        role: String(b.role || 'viewer').slice(0, 20),
        rooms: Array.isArray(b.rooms) ? b.rooms.map((r) => String(r).slice(0, 20)) : ['all'],
        canSend: !!b.canSend,
        members: Array.isArray(b.members) ? b.members.map((m) => String(m).slice(0, 30)) : [],
        ts: now
      };
      this.db.invites[code] = inv;
      this.db.audit.push({ ts:now, who:'owner', what:'invite', detail:code + ' ' + inv.role + ' ' + inv.rooms.join(',') + (inv.canSend ? ' send' : ' read-only') });
      this.db.audit = this.db.audit.slice(-200);
      await this.save();
      return json({ ok:true, invite:inv });
    }
    if (p === '/join') {
      if (req.method !== 'POST') return json({ error:{ code:'method' } }, 405);
      const b = await req.json().catch(() => ({}));
      const inv = this.db.invites[String(b.code || '')];
      if (!inv) return json({ error:{ code:'bad_invite', message:'كود الدعوة غلط أو اتستخدم' } }, 403);
      const token = 'u-' + Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
      this.db.users[token] = { token:token, name:inv.name, role:inv.role, rooms:inv.rooms, canSend:inv.canSend, members:inv.members, ts:now };
      delete this.db.invites[inv.code];
      this.db.audit.push({ ts:now, who:inv.name, what:'join', detail:inv.role + ' ' + inv.rooms.join(',') });
      this.db.audit = this.db.audit.slice(-200);
      await this.save();
      return json({ ok:true, token:token, name:inv.name, rooms:inv.rooms, canSend:inv.canSend });
    }
    if (p === '/audit') {
      return json({ count:this.db.audit.length, audit:this.db.audit.slice(-50) });
    }
    if (p === '/whoami') {
      const t = req.headers.get('x-user') || '';
      const u = this.db.users[t];
      return json({ user: u ? { name:u.name, role:u.role, rooms:u.rooms, canSend:u.canSend } : null });
    }

    if (p === '/key') {
      if (req.method === 'POST') {
        const body = await req.json().catch(() => ({}));
        const name = String(body.name || '').slice(0, 40);
        const value = String(body.value || '').slice(0, 400);
        if (!name || !value) return json({ error:{ code:'bad_key' } }, 400);
        this.db.keys[name] = value;
        await this.save();
        return json({ ok:true, name:name, configured:Object.keys(this.db.keys) });
      }
      const name = url.searchParams.get('name');
      return json({ name:name, value:(this.db.keys[name] || null), configured:Object.keys(this.db.keys) });
    }

    if (p === '/keys') {
      return json({ configured:Object.keys(this.db.keys).filter((k) => this.db.keys[k]) });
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
      if (!body.internal) this.db.driver.last = now;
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

    if (p === '/file') {
      if (req.method === 'POST') {
        const body = await req.json().catch(() => ({}));
        const id = String(body.id || '').slice(0, 60);
        if (!id) return json({ error:{ code:'bad_id' } }, 400);
        if (!this.db.files) this.db.files = {};
        const f = this.db.files[id] || { id:id, name:'', size:0, total:0, parts:{}, ts:now };
        if (body.name) f.name = String(body.name).slice(0, 140);
        if (body.size) f.size = Number(body.size) || 0;
        if (body.total) f.total = Number(body.total) || 0;
        if (typeof body.index === 'number' && typeof body.data === 'string') f.parts[String(body.index)] = body.data;
        this.db.files[id] = f;
        await this.save();
        return json({ ok:true, id:id, got:Object.keys(f.parts).length, total:f.total });
      }
      const id = url.searchParams.get('id');
      const f = (this.db.files || {})[id];
      if (!f) return json({ error:{ code:'not_found' } }, 404);
      let out = '';
      for (let i = 0; i < (f.total || 0); i++) out += (f.parts[String(i)] || '');
      return json({ id:f.id, name:f.name, size:f.size, total:f.total, data:out });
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


/* ---------------- التنفيذ على السيرفر (وكلاء بمفاتيح، رد فوري) ---------------- */
const MEMBER_INFO = {
  groq:     { name:'Groq',     role:'الردّ السريع والمساعد العام' },
  'groq-qwen':{ name:'Qwen (Groq)', role:'الترجمة' },
  'groq-allam':{ name:'ALLaM (Groq)', role:'الكتابة بالعربي' },
  gemini:   { name:'Gemini',   role:'البحث والتحليل الطويل' },
  deepseek: { name:'DeepSeek', role:'البرمجة والكود' },
  kimi:     { name:'Kimi',     role:'قراءة الطويل وتلخيصه' },
  glm:      { name:'GLM',      role:'الكتابة بالعربي' },
  qwen:     { name:'Qwen',     role:'الترجمة' },
  openrouter:{ name:'OpenRouter', role:'بوابة موديلات مجانية (بديل سريع)' },
  'or-glm':   { name:'GLM (OpenRouter)', role:'الكتابة بالعربي' },
  'or-ultra': { name:'Nemotron Ultra', role:'تحليل عميق' },
  'nv-nemotron':{ name:'Nemotron 3.5 Lightning', role:'ردّ سريع ومساعد عام' },
  'nv-ultra':   { name:'Nemotron 3 Ultra', role:'تحليل عميق' },
  'nv-nano':    { name:'Nemotron Nano Omni', role:'تفكير سريع' },
  'nv-super-vl':{ name:'Nemotron Super VL', role:'صور وتحليل بصري' },
  'nv-laguna':  { name:'Laguna XS', role:'كود قصير وسريع' },
  'nv-qwen':    { name:'Qwen4 35B', role:'الترجمة' },
  'nv-inkling-mini':{ name:'Inkling 2 Mini', role:'كلام عام خفيف' },
  'nv-inkling-small':{ name:'Inkling 2 Small', role:'كلام عام خفيف' },
  'open-free':  { name:'سحابة مفتوحة', role:'ردّ سريع من غير حساب' },
  instinct:     { name:'إنستنكت', role:'الأدوات الحقيقية: ملفات ومتصفح وجيت هاب ودرايف وصوت' }
};

async function roomFetch(stub, path, body) {
  const r = await stub.fetch(new Request('https://room.local' + path, body === undefined ? { method:'GET' } : {
    method:'POST', headers:{ 'content-type':'application/json' }, body:JSON.stringify(body)
  }));
  return r.json();
}

async function keyFor(env, stub, providerId) {
  const p = PROVIDERS[providerId];
  if (!p) return null;
  if (p.key === 'NO_KEY') return 'none';
  if (env && env[p.key]) return env[p.key];
  const got = await roomFetch(stub, '/key?name=' + encodeURIComponent(p.key));
  if (got && got.value) return got.value;
  /* المفاتيح متخزنة في غرفة الفريق؛ أي غرفة تانية (الرؤساء) بتقرا منها */
  try {
    const teamStub = env.ROOM.get(env.ROOM.idFromName('team'));
    const fb = await roomFetch(teamStub, '/key?name=' + encodeURIComponent(p.key));
    return (fb && fb.value) || null;
  } catch (e) { return null; }
}

async function serverAnswer(env, stub, providerId, system, messages) {
  const p = PROVIDERS[providerId];
  const key = await keyFor(env, stub, providerId);
  if (!key) throw new Error('مفيش مفتاح لـ ' + providerId);
  const maxTok = Number(p.mt) || 900;
  let lastErr = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const body = { system:system, messages:messages, max_tokens:maxTok, temperature: attempt === 1 ? 0.6 : 0.3 };
    const call = p.kind === 'gemini' ? callGemini(p, key, body) : callOpenAI(p, key, body);
    let out;
    try {
      out = await Promise.race([
        call,
        new Promise((_, rej) => setTimeout(() => rej(new Error('مردش في الوقت (' + (p.model || providerId) + ')')), Number(p.tmo) || 28000))
      ]);
    } catch (e) {
      lastErr = e;
      if (attempt === 2) throw e;
      continue;
    }
    if (out && out.text && String(out.text).trim()) return out.text;
    lastErr = new Error((out && out.detail) || 'المزوّد مردش');
    if (attempt === 2) throw lastErr;
  }
  throw lastErr || new Error('المزوّد مردش');
}

function protocolOf(txt) {
  const s = String(txt || '').trim();
  const cands = [s];
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) cands.push(fence[1].trim());
  const i = s.indexOf('{');
  if (i >= 0) {
    let d = 0, end = -1;
    for (let k = i; k < s.length; k++) {
      if (s[k] === '{') d++;
      else if (s[k] === '}') { d--; if (d === 0) { end = k; break; } }
    }
    if (end > i) cands.push(s.slice(i, end + 1));
  }
  for (const c of cands) {
    try {
      const o = JSON.parse(c);
      if (o && o.ask && o.ask.to && o.ask.q) return { type:'ask', to:String(o.ask.to), q:String(o.ask.q) };
      if (o && o.handoff && o.handoff.to) return { type:'handoff', to:String(o.handoff.to), subjob:String(o.handoff.subjob || '') };
    } catch (e) {}
  }
  return null;
}

function sysFor(id, memory, prev) {
  const info = MEMBER_INFO[id] || { name:id, role:'' };
  let s = 'انت ' + info.name + '، وكيل حقيقي جوه فريق أحمد. شغلك: ' + info.role + '.\n' +
    'بتكلم أحمد بالمصري، مباشر وبلا مقدمات، ومتخترعش أرقام أو مصادر.\n' +
    'ممنوع تمامًا تنقل كلام عضو تاني أو تخترع رأيه أو تكتب على لسانه. لو عضو ما ردش، اكتب «لم يرد» ومتكتبش كلام منسوب له.\n' +
    'ممنوع إدخال أي بيانات شخصية للمستخدم (اسم، سنة ميلاد، إيميل، رقم) في أي موقع خارجي بدون إذنه؛ لو بوابة طلبت بيانات شخصية سجّل «محتاج بيانات شخصية» وكمّل.\n';
  if (memory && memory.length) s += 'اللي الفريق فاكره عن شغله:\n' + memory.slice(-12).map((m) => '- ' + m.text).join('\n') + '\n';
  if (prev) s += 'اللي الخطوة اللي قبلك قالته:\n' + prev + '\n';
  s += 'لو محتاج حاجة من زميل: {"ask":{"to":"<id>","q":"<سؤال>"}} وبس. الزملاء: ' + Object.keys(MEMBER_INFO).join('، ') + '\n';
  return s;
}

async function runStep(stub, env, job, step, prevText) {
  const id = step.member;
  const key = await keyFor(env, stub, id);
  if (!key) {
    await roomFetch(stub, '/event', { job:job.id, internal:true, step:{ id:step.id, state:'failed', note:'مفيش مفتاح' },
      events:[{ type:'note', job:job.id, step:step.id, warn:true, text:((MEMBER_INFO[id] || {}).name || id) + ' مش متوصل على السيرفر (مفيش مفتاح).', meta:{ kind:'fail' } }] });
    return null;
  }
  await roomFetch(stub, '/event', { job:job.id, internal:true, step:{ id:step.id, state:'doing' },
    events:[{ type:'thinking', job:job.id, step:step.id, member:id, meta:{ via:'السيرفر' } }] });
  const t0 = Date.now();
  const mem = job.mem || [];
  try {
    const ask = step.kind === 'review'
      ? 'راجع الجواب ده وقلّي الغلط أو الناقص في نقاط قصيرة:\n' + (prevText || job.text)
      : job.text;
    let answer = await serverAnswer(env, stub, id, sysFor(id, mem, step.kind === 'review' ? '' : prevText), [{ role:'user', content:ask }]);
    /* منع اختراع كلام على لسان زملاء: لو الرد نسب كلام لعضوين أو أكتر بعلامات اقتباس، اترفض واتعاد مرة */
    const others = Object.keys(MEMBER_INFO).filter((x) => x !== id);
    const attributed = others.filter((o) => new RegExp('(^|[\\s*_])' + o.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([\\s*_:،]|$)').test(answer || '') && /["«”]/.test(answer || ''));
    if (attributed.length >= 2) {
      const retryAsk = ask + '\n\nمهم: متكتبش أي كلام منسوب لأعضاء تانيين ولا تخترع ردودهم. اتكلم بصفتك انت بس.';
      answer = await serverAnswer(env, stub, id, sysFor(id, mem, ''), [{ role:'user', content:retryAsk }]);
    }
    const proto = protocolOf(answer);
    if (proto && proto.type === 'ask' && MEMBER_INFO[proto.to] && await keyFor(env, stub, proto.to)) {
      await roomFetch(stub, '/event', { job:job.id, internal:true, events:[{ type:'note', job:job.id, step:step.id, text:((MEMBER_INFO[id] || {}).name || id) + ' سأل ' + ((MEMBER_INFO[proto.to] || {}).name || proto.to) + ': ' + proto.q, meta:{ kind:'ask' } }] });
      try {
        const other = await serverAnswer(env, stub, proto.to, sysFor(proto.to, mem, ''), [{ role:'user', content:proto.q }]);
        await roomFetch(stub, '/event', { job:job.id, internal:true, events:[{ type:'agent', job:job.id, member:proto.to, text:other, meta:{ via:'السيرفر' } }] });
        answer = await serverAnswer(env, stub, id, sysFor(id, mem, ''), [
          { role:'user', content:job.text },
          { role:'assistant', content:answer },
          { role:'user', content:'رد ' + ((MEMBER_INFO[proto.to] || {}).name || proto.to) + ' عليك:\n' + other + '\nكمّل وادّي أحمد الجواب النهائي.' }
        ]);
      } catch (e) {}
    }
    await roomFetch(stub, '/event', { job:job.id, internal:true, step:{ id:step.id, state:'done' },
      events:[{ type:'agent', job:job.id, step:step.id, member:id, text:answer, meta:{ via:'السيرفر', ms:Date.now() - t0 } }] });
    return { member:id, text:answer };
  } catch (e) {
    const msg = String((e && e.message) || e).slice(0, 160);
    await roomFetch(stub, '/event', { job:job.id, internal:true, step:{ id:step.id, state:'failed', note:msg },
      events:[{ type:'note', job:job.id, step:step.id, warn:true, text:((MEMBER_INFO[id] || {}).name || id) + ' مش قادر يرد من السيرفر: ' + msg, meta:{ kind:'fail' } }] });
    return null;
  }
}

/* الخطوات اللي في نفس المجموعة بتشتغل مع بعض (بالتوازي)، والمجموعات بالترتيب. */
async function runServerChain(stub, env, job) {
  const steps = (job.steps && job.steps.length) ? job.steps : [{ id:'s1', member:'groq', title:'يرد', kind:'work', group:1 }];
  job.mem = (await roomFetch(stub, '/memory')).memory || [];
  const groups = {};
  for (const st of steps) {
    const g = Number(st.group) || 1;
    (groups[g] = groups[g] || []).push(st);
  }
  let prevText = '';
  const hasInstinct = steps.some((x) => x.member === 'instinct');
  for (const g of Object.keys(groups).map(Number).sort((a, b) => a - b)) {
    const inst = groups[g].filter((st) => st.member === 'instinct');
    if (inst.length) {
      await roomFetch(stub, '/event', { job:job.id, internal:true, step:{ id:inst[0].id, state:'doing' },
        events:[{ type:'note', job:job.id, step:inst[0].id, text:'إنستنكت داخل الطلب ده — أبطأ من الفوريين، ورده هيوصل في الغرفة لما يخلص.', meta:{ kind:'route' } }] });
    }
    const list = groups[g].filter((st) => st.member !== 'instinct');
    if (!list.length) continue;
    if (list.length === 1) {
      const out = await runStep(stub, env, job, list[0], prevText);
      if (out) prevText = out.text;
    } else {
      await roomFetch(stub, '/event', { job:job.id, internal:true,
        events:[{ type:'note', job:job.id, text:list.length + ' وكلاء بيشتغلوا على الطلب ده في نفس الوقت.', meta:{ kind:'route' } }] });
      const outs = await Promise.all(list.map((st) => runStep(stub, env, job, st, prevText)));
      const texts = outs.filter(Boolean).map((o) => ((MEMBER_INFO[o.member] || {}).name || o.member) + ': ' + o.text);
      if (texts.length) prevText = texts.join('\n\n');
    }
  }
  const failed = (job.steps || []).filter((x) => x.state === 'failed').length;
  const finalState = hasInstinct ? 'pending' : (failed && failed === (job.steps || []).length ? 'pending' : 'done');
  if (finalState === 'pending') {
    await roomFetch(stub, '/event', { job:job.id, internal:true, state:'pending',
      events:[{ type:'note', job:job.id, text: hasInstinct ? 'الطلب فيه خطوة لإنستنكت، فمستني ردّه في الغرفة.' : 'مفيش وكيل فوري فاضي للطلب ده، فرجع للطابور والمتصفح هياخده.', meta:{ kind:'route' } }] });
  } else {
    await roomFetch(stub, '/event', { job:job.id, internal:true, state:'done', events:[{ type:'done', job:job.id, text:'خلص.' }] });
  }
}

export default {
  async fetch(req, env, ctx) {
    const origin = req.headers.get('Origin') || '';
    const url = new URL(req.url);
    const ip = req.headers.get('cf-connecting-ip') || 'x';
    /* غرف متعددة: نفس الوركر، DO لكل غرفة. /code/q/... = غرفة الكود، /q/... = الغرفة العامة */
    const ROOM_ALIAS = { h:'heads', code:'code', translate:'translate', data:'data', content:'content', review:'review', ceo:'ceo' };
    let roomName = 'team';
    const seg0 = url.pathname.split('/')[1] || '';
    if (ROOM_ALIAS[seg0]) { roomName = 'room-' + ROOM_ALIAS[seg0]; url.pathname = url.pathname.slice(seg0.length + 1); }

    if (req.method === 'OPTIONS') return new Response(null, { status:204, headers:corsHeaders(origin) });

    if (url.pathname === '/intake') {
      const html = '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>مفاتيح الغرفة</title>' +
        '<style>body{font-family:system-ui;background:#0b1020;color:#e6ebff;padding:20px;max-width:520px;margin:auto}' +
        'input,button{width:100%;padding:12px;margin:6px 0;border-radius:10px;border:1px solid #26335a;background:#121a33;color:#fff;font:inherit}' +
        'button{background:#37b7ab;color:#06231f;font-weight:700;border:0}</style>' +
        '<h2>مفاتيح الغرفة</h2><p style="color:#8b98c4;font-size:13px">المفاتيح بتتخزن على الريلاي بس، ومش بتظهر في أي صفحة.</p>' +
        '<input id="tok" placeholder="توكن الدرايفر"><input id="g" placeholder="GROQ_KEY"><input id="m" placeholder="GEMINI_KEY"><input id="o" placeholder="OPENROUTER_KEY"><input id="n" placeholder="NVIDIA_KEY">' +
        '<button onclick="save()">احفظ</button><pre id="out" style="font-size:12px;color:#8b98c4"></pre>' +
        '<script>async function save(){const o=document.getElementById("out");const t=document.getElementById("tok").value.trim();' +
        'const items=[["GROQ_KEY",document.getElementById("g").value.trim()],["GEMINI_KEY",document.getElementById("m").value.trim()],["OPENROUTER_KEY",document.getElementById("o").value.trim()],["NVIDIA_KEY",document.getElementById("n").value.trim()]];' +
        'for(const [n,v] of items){if(!v)continue;const r=await fetch("/q/keys",{method:"POST",headers:{"content-type":"application/json","x-driver":t},body:JSON.stringify({name:n,value:v})});o.textContent+=n+": "+(r.ok?"تم":"فشل")+"\n";}}' +
        '</script></html>';
      return new Response(html, { status:200, headers:{ 'content-type':'text/html; charset=utf-8' } });
    }

    if (url.pathname === '/invite') {
      const html = `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>دعوة عضو — مشكاة</title>
<style>
:root{color-scheme:dark}body{font-family:system-ui,'Cairo',sans-serif;background:#0b1020;color:#e6ebff;margin:0;padding:18px;max-width:560px;margin:auto}
h2{margin:6px 0 4px}h3{margin:18px 0 6px;font-size:15px;color:#9aa6cd}
input,select,button{width:100%;padding:11px;margin:5px 0;border-radius:12px;border:1px solid #26335a;background:#121a33;color:#fff;font:inherit}
button{background:#37b7ab;color:#06231f;font-weight:700;border:0}
.row{display:flex;gap:8px;flex-wrap:wrap}.row label{flex:1 1 45%;background:#121a33;border:1px solid #26335a;border-radius:10px;padding:8px;font-size:13px;display:flex;gap:6px;align-items:center}
pre{background:#121a33;border:1px solid #26335a;border-radius:12px;padding:10px;font-size:12px;white-space:pre-wrap;word-break:break-all}
.small{font-size:12px;color:#8b98c4}
</style>
<h2>دعوة عضو جديد</h2>
<p class="small">المالك بس اللي معاه توكن الدرايفر يقدر يعمل دعوة. العضو يدخل بكود الدعوة وياخد توكن خاص بيه.</p>
<h3>١) المالك: اعمل دعوة</h3>
<input id="tok" placeholder="توكن المالك (الدرايفر)">
<input id="name" placeholder="اسم العضو">
<select id="role"><option value="viewer">قراءة فقط</option><option value="editor">يقدر يبعت</option></select>
<div class="row" id="rooms"></div>
<button onclick="mk()">اعمل كود دعوة</button>
<pre id="out1">—</pre>
<h3>٢) العضو: ادخل بالكود</h3>
<input id="code" placeholder="كود الدعوة (inv-xxxxxx)">
<button onclick="join()">دخول</button>
<pre id="out2">—</pre>
<script>
const ROOMS=[['all','الكل'],['ceo','الرئيس التنفيذي'],['heads','الرؤساء'],['code','الكود'],['content','المحتوى'],['translate','الترجمة'],['review','المراجعة'],['data','البيانات']];
document.getElementById('rooms').innerHTML=ROOMS.map(([k,l])=>'<label><input type="checkbox" value="'+k+'"> '+l+'</label>').join('');
async function mk(){
  const tok=document.getElementById('tok').value.trim();
  const rooms=[...document.querySelectorAll('#rooms input:checked')].map(i=>i.value);
  const body={name:document.getElementById('name').value.trim()||'ضيف',role:document.getElementById('role').value,rooms:rooms.length?rooms:['all'],canSend:document.getElementById('role').value==='editor'};
  const r=await fetch('/q/invite',{method:'POST',headers:{'content-type':'application/json','x-driver':tok},body:JSON.stringify(body)});
  const j=await r.json();
  document.getElementById('out1').textContent=r.ok?('كود الدعوة: '+j.invite.code+'\\nالغرف: '+j.invite.rooms.join(', ')+'\\n'+(j.invite.canSend?'يقدر يبعت':'قراءة فقط')):('مرفوض: '+(j.error&&j.error.message||r.status));
}
async function join(){
  const code=document.getElementById('code').value.trim();
  const r=await fetch('/q/join',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({code})});
  const j=await r.json();
  if(!r.ok){document.getElementById('out2').textContent='مرفوض: '+(j.error&&j.error.message||r.status);return;}
  const link='https://ahmedelhadad5699-eg.github.io/mishkat/#u='+j.token;
  document.getElementById('out2').textContent='دخلت باسم: '+j.name+'\\nالغرف: '+j.rooms.join(', ')+'\\nاللينك بتاعك:\\n'+link;
}
</script></html>`;
      return new Response(html, { status:200, headers:{ 'content-type':'text/html; charset=utf-8', 'cache-control':'no-store' } });
    }

    if (url.pathname === '/health' || url.pathname === '/') {
      const providers = {};
      for (const id of Object.keys(PROVIDERS)) {
        const p = PROVIDERS[id];
        providers[id] = { configured: p.key === 'NO_KEY' ? true : !!(env && env[p.key]), model:p.model, kind:p.kind };
      }
      let stored = [];
      try { stored = (await roomFetch(env.ROOM.get(env.ROOM.idFromName(roomName)), '/keys')).configured || []; } catch (e) {}
      for (const id of Object.keys(providers)) {
        const p = PROVIDERS[id];
        if (stored.indexOf(p.key) >= 0) providers[id].configured = true;
      }
      return json({ ok:true, service:'agents-team-relay', v:3, driverToken:!!(env && env.DRIVER_TOKEN) || !!DRIVER_SHA256, providers:providers }, 200, origin);
    }

    if (url.pathname.startsWith('/q/')) {
      const sub = url.pathname.slice(2);
      const id = env.ROOM.idFromName(roomName);
      const stub = env.ROOM.get(id);
      /* صلاحيات المستخدم: المستخدمين والدعوات متخزنين في غرفة الفريق (global) */
      const userTok = req.headers.get('x-user') || '';
      let u = null;
      if (userTok && sub !== '/join' && sub !== '/whoami') {
        try {
          const teamStub2 = env.ROOM.get(env.ROOM.idFromName('team'));
          const wr = await teamStub2.fetch(new Request('https://do/whoami', { headers:{ 'x-user':userTok } }));
          u = (await wr.json()).user;
        } catch (e) {}
      }
      const driverOnly = ['/q/event', '/q/hello', '/q/pending', '/q/keys', '/q/send'];
      if (driverOnly.indexOf(url.pathname) >= 0) {
        const okDriver = await driverOk(req, env);
        if (sub === '/send' && u && !u.canSend) return fail('read_only', 'صلاحيتك قراءة فقط — مش مسموح لك تبعت', 403, origin);
        const okUserSend = (sub === '/send' && u && u.canSend);
        if (!okDriver && !okUserSend) return fail('forbidden', 'توكن الدرايفر غلط', 403, origin);
      }
      if (userTok && sub !== '/join' && sub !== '/whoami') {
        if (!u) return fail('bad_user', 'توكن المستخدم غلط', 403, origin);
        const roomKey = roomName === 'team' ? 'all' : roomName.replace('room-', '');
        if (u.rooms.indexOf('all') < 0 && u.rooms.indexOf(roomKey) < 0) {
          try { await stub.fetch(new Request('https://do/event', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({ type:'note', text:'محاولة دخول مرفوضة: ' + u.name + ' على غرفة ' + roomKey, meta:{ kind:'fail' } }) })); } catch (e) {}
          return fail('forbidden_room', 'مش مسموح لك تدخل الغرفة دي', 403, origin);
        }
        if (sub === '/send' && req.method === 'POST' && !u.canSend) {
          return fail('read_only', 'صلاحيتك قراءة فقط', 403, origin);
        }
      }
      if (sub === '/send' && limited(ip, 20)) return fail('rate_limited', 'طلبات كتير', 429, origin);
      if (sub === '/send' && req.method === 'POST') {
        const bodyText = await req.text();
        const parsed = (() => { try { return JSON.parse(bodyText); } catch (e) { return {}; } })();
        const first = parsed && parsed.plan && parsed.plan.steps && parsed.plan.steps[0] ? parsed.plan.steps[0].member : null;
        const target0 = new URL(req.url); target0.pathname = '/send';
        const r0 = await stub.fetch(new Request(target0.toString(), { method:'POST', headers:req.headers, body:bodyText }));
        const out = await r0.json();
        if (first && PROVIDERS[first]) {
          const key = await keyFor(env, stub, first);
          if (key) {
            const job = { id:out.job, text:parsed.text, steps:parsed.plan.steps };
            ctx.waitUntil(runServerChain(stub, env, job).catch(() => {}));
          }
        }
        return json(out, 200, origin);
      }
      const target = new URL(req.url);
      target.pathname = sub === '/keys' ? '/key' : sub;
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
      const stub0 = env.ROOM.get(env.ROOM.idFromName(roomName));
      const key = await keyFor(env, stub0, body.provider);
      if (!key) return fail('no_key', 'مفيش مفتاح لـ ' + body.provider + ' على الريلاي', 503, origin, { provider:body.provider });
      const started = Date.now();
      if (body.model) body.model = String(body.model).slice(0, 120);
      const pp = body.model ? Object.assign({}, p, { model: body.model }) : p;
      try {
        const out = pp.kind === 'gemini' ? await callGemini(pp, key, body) : await callOpenAI(pp, key, body);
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
