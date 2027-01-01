// اختبارات وضع الفريق. بتشغيل: node --test tests/
// بتقرأ index.html وبتشغّل الكود المحدد بين TEAM-CORE-START و TEAM-CORE-END والمصفوفة MEMBERS الحقيقية،
// من غير DOM ومن غير أي اتصال بالريلاي (الـ fetch وهمي).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const SCRIPT = /<script>([\s\S]*?)<\/script>/.exec(HTML)[1];
const CORE = /\/\* TEAM-CORE-START \*\/([\s\S]*?)\/\* TEAM-CORE-END \*\//.exec(SCRIPT)[1];
const MEMBERS_SRC = /var MEMBERS=\[[\s\S]*?\n\];/.exec(SCRIPT)[0];

function makeContext(extra) {
  const ctx = vm.createContext(Object.assign({
    AbortController: globalThis.AbortController,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    console,
  }, extra || {}));
  vm.runInContext(MEMBERS_SRC + '\n' + CORE, ctx);
  return ctx;
}
const C = makeContext();
const MEMBERS = vm.runInContext('MEMBERS', C);
const plain = (x) => JSON.parse(JSON.stringify(x));

// fetch وهمي: الرد بيتحدد بالدالة respond(provider, body, callIndex)
function mockFetch(respond) {
  const calls = [];
  const fetch = (url, opts) => {
    const body = JSON.parse(opts.body);
    const idx = calls.length;
    calls.push({ url, provider: body.provider, system: body.system || '', messages: body.messages });
    const signal = opts.signal;
    return new Promise((resolve, reject) => {
      const out = respond(body.provider, body, idx);
      if (out === 'hang') {
        if (signal) signal.addEventListener('abort', () => {
          const e = new Error('aborted'); e.name = 'AbortError'; reject(e);
        });
        return;
      }
      setImmediate(() => resolve({ json: () => Promise.resolve(out) }));
    });
  };
  return { fetch, calls };
}

function deps(fetch, extra) {
  return Object.assign({
    fetch,
    relay: 'https://relay.test',
    setTimeout: (f, ms) => setTimeout(f, ms),
    clearTimeout: (h) => clearTimeout(h),
    AbortController: globalThis.AbortController,
    timeoutMs: 2000,
  }, extra || {});
}

const GOOD_PLAN = JSON.stringify({ steps: [
  { member: 'كاتب محتوى', task: 'اكتب الفقرة التعريفية' },
  { member: 'مطوّر واجهات', task: 'ابني الصفحة' },
] });
const ok = (t) => ({ text: t });
const fail = { error: { code: 'x', message: 'RAW internal detail' } };

// ---------- تحليل الخطة ----------
test('parseTeamPlan: JSON سليم بيتحوّل لخطوات بأسماء الأعضاء', () => {
  const p = C.parseTeamPlan(GOOD_PLAN, MEMBERS);
  assert.equal(p.length, 2);
  assert.equal(p[0].memberId, 'content-writer');
  assert.equal(p[0].name, 'كاتب محتوى');
  assert.equal(p[1].memberId, 'frontend-dev');
  assert.equal(p[1].task, 'ابني الصفحة');
});

test('parseTeamPlan: JSON داخل كلام وفنس كود بيتقري', () => {
  const raw = 'تمام:\n```json\n' + GOOD_PLAN + '\n```\nكده.';
  assert.equal(C.parseTeamPlan(raw, MEMBERS).length, 2);
});

test('parseTeamPlan: JSON مكسور بيرجع للسطور', () => {
  const raw = '{"steps":[{"member":"كاتب محتوى","task":"اكتب"\n1. مبرمج: اكتب الكود\n2. باحث: اشرح الفكرة';
  const p = C.parseTeamPlan(raw, MEMBERS);
  assert.ok(p && p.length >= 2);
  assert.deepEqual(plain(p.map((s) => s.memberId)), ['coder', 'researcher']);
});

test('parseTeamPlan: رد عشوائي من غير خطة بيرجع null', () => {
  assert.equal(C.parseTeamPlan('ده كلام عام من غير أي خطوات خالص', MEMBERS), null);
});

test('parseTeamPlan: أسماء مش معروفة بتتشال، ولو اتشالت لحد أقل من اتنين بيرجع null', () => {
  const raw = JSON.stringify({ steps: [
    { member: 'عضو خيالي', task: 'حاجة' },
    { member: 'كاتب محتوى', task: 'اكتب' },
  ] });
  assert.equal(C.parseTeamPlan(raw, MEMBERS), null);
});

test('parseTeamPlan: الأعضاء اللي محتاجين مفتاح أو قنوات حقيقية أو مستبعدين مش بيدخلوا', () => {
  const raw = JSON.stringify({ steps: [
    { member: 'Gemini', task: 'a' },
    { member: 'إنستنكت', task: 'b' },
    { member: 'هايڤ', task: 'c' },
    { member: 'منتقد', task: 'd' },
    { member: 'أمين الذاكرة', task: 'e' },
    { member: 'Nemotron Inkling', task: 'f' },
  ] });
  assert.equal(C.parseTeamPlan(raw, MEMBERS), null);
});

test('parseTeamPlan: التكرار بيتشال والحد ٤ خطوات', () => {
  const raw = JSON.stringify({ steps: [
    { member: 'كاتب محتوى', task: '1' },
    { member: 'كاتب محتوى', task: 'dup' },
    { member: 'مبرمج', task: '2' },
    { member: 'باحث', task: '3' },
    { member: 'محلل', task: '4' },
    { member: 'مترجم', task: '5' },
  ] });
  const p = C.parseTeamPlan(raw, MEMBERS);
  assert.equal(p.length, 4);
  assert.equal(p[0].task, '1');
  assert.equal(new Set(p.map((s) => s.memberId)).size, 4);
});

test('parseTeamPlan: خطة فاضية أو مفيش نص بيرجع null', () => {
  assert.equal(C.parseTeamPlan('', MEMBERS), null);
  assert.equal(C.parseTeamPlan(undefined, MEMBERS), null);
  assert.equal(C.parseTeamPlan('{"steps":[]}', MEMBERS), null);
  assert.equal(C.parseTeamPlan('{"steps":"مش مصفوفة"}', MEMBERS), null);
});

// ---------- الخطة الاحتياطية ----------
test('fallbackPlan: الكود بيختار مبرمج ومطوّر واجهات', () => {
  const p = plain(C.fallbackPlan('اعمل صفحة HTML فيها زرار', MEMBERS));
  assert.deepEqual(p.map((s) => s.name), ['مبرمج', 'مطوّر واجهات']);
});

test('fallbackPlan: الترجمة بتختار مترجم وكاتب محتوى', () => {
  const p = plain(C.fallbackPlan('ترجم الفقرة دي للإنجليزي', MEMBERS));
  assert.deepEqual(p.map((s) => s.name), ['مترجم', 'كاتب محتوى']);
});

test('fallbackPlan: الافتراضي كاتب محتوى وباحث، وكل خطوة فيها نص المهمة', () => {
  const p = plain(C.fallbackPlan('فكّر في فكرة لحملة', MEMBERS));
  assert.deepEqual(p.map((s) => s.name), ['كاتب محتوى', 'باحث']);
  assert.ok(p.every((s) => s.task.indexOf('فكّر في فكرة لحملة') >= 0));
});

test('fallbackPlan: كل الأعضاء في الخطة الاحتياطية متاحين فعلًا', () => {
  const ok2 = plain(C.fallbackPlan('كود', MEMBERS)).every((s) => {
    const m = MEMBERS.find((x) => x.id === s.memberId);
    return C.teamEligible(m);
  });
  assert.ok(ok2);
});

// ---------- الأهلية ----------
test('teamEligible: بيستبعد الأعضاء الممنوعين والمحتاجين مفتاح والقنوات الحقيقية', () => {
  const ids = MEMBERS.filter((m) => C.teamEligible(m)).map((m) => m.id);
  for (const bad of ['coord', 'bug-reviewer', 'critic', 'memory-keeper', 'nv-inkling-mini', 'nv-inkling-small', 'open-free', 'or-glm', 'instinct', 'hyv', 'gh-tools', 'mousa', 'gemini', 'mistral']) {
    assert.ok(!ids.includes(bad), bad + ' should not be eligible');
  }
  assert.ok(ids.includes('coder'));
  assert.ok(ids.includes('content-writer'));
});

// ---------- ميزانية النداءات ----------
test('teamBudget: الحجز بيمنع تجاوز الحد', () => {
  const b = C.teamBudget(10);
  let n = 0;
  while (b.allow(3)) { b.take(); n++; }
  assert.equal(n, 7);
  assert.ok(b.allow(0) === true);
  assert.equal(b.used(), 7);
});

// ---------- النداء والإعادة والإيقاف والمهلة ----------
test('teamCallRetry: فشل واحد بيتعاد مرة واحدة بس', async () => {
  const { fetch, calls } = mockFetch(() => fail);
  const ctl = C.teamControl();
  const b = C.teamBudget(10);
  const r = await C.teamCallRetry(deps(fetch), ctl, b, 0, 'p', [{ role: 'user', content: 'x' }], '');
  assert.equal(r.ok, false);
  assert.equal(calls.length, 2);
  assert.equal(b.used(), 2);
});

test('teamCallRetry: نجاح بعد فشل بيقف عند المحاولة التانية', async () => {
  let n = 0;
  const { fetch, calls } = mockFetch(() => (n++ === 0 ? fail : ok('تمام')));
  const r = await C.teamCallRetry(deps(fetch), C.teamControl(), C.teamBudget(10), 0, 'p', [], '');
  assert.equal(r.ok, true);
  assert.equal(r.text, 'تمام');
  assert.equal(calls.length, 2);
});

test('teamCallRetry: الإعادة بتتمنع لو الميزانية مش كفاية', async () => {
  const { fetch, calls } = mockFetch(() => fail);
  const b = C.teamBudget(3);
  const r = await C.teamCallRetry(deps(fetch), C.teamControl(), b, 2, 'p', [], '');
  assert.equal(r.ok, false);
  assert.equal(calls.length, 1);
});

test('teamCall: المهلة بتوقف النداء وبتعمل abort', async () => {
  let aborted = false;
  const { fetch } = mockFetch(() => 'hang');
  const ctl = C.teamControl();
  const wrapped = (u, o) => { o.signal.addEventListener('abort', () => { aborted = true; }); return fetch(u, o); };
  const r = await C.teamCall(deps(wrapped, { timeoutMs: 30 }), ctl, 'p', [], '');
  assert.equal(r.kind, 'timeout');
  assert.equal(aborted, true);
  assert.equal(C.teamErrText(r), 'المزوّد ما ردّش في ٤٥ ثانية');
});

test('teamStop: بيوقف نداء معلق ومش بيبعت نداءات تانية', async () => {
  const { fetch, calls } = mockFetch(() => 'hang');
  const ctl = C.teamControl();
  const p = C.teamCall(deps(fetch, { timeoutMs: 5000 }), ctl, 'p', [], '');
  setTimeout(() => C.teamStop(ctl), 10);
  const r = await p;
  assert.equal(r.kind, 'stopped');
  assert.equal(ctl.stopped, true);
  const after = await C.teamCallRetry(deps(fetch), ctl, C.teamBudget(10), 0, 'p', [], '');
  assert.equal(after.kind, 'stopped');
  assert.equal(calls.length, 1);
});

test('teamErrText: مفيش نص خطأ خام بيظهر للعضو', () => {
  for (const kind of ['relay', 'network', 'abort', 'timeout', 'budget', 'stopped', undefined]) {
    const t = C.teamErrText({ ok: false, kind, msg: 'RAW internal detail' });
    assert.ok(!/RAW|Error|relay|Exception/i.test(t), t);
  }
});

// ---------- الخط الكامل ----------
const isCoord = (body) => (body.system || '').indexOf('منسّق') >= 0;

function happyResponder(provider, body) {
  if (isCoord(body)) return ok(GOOD_PLAN);
  if (provider === 'nv-laguna') return ok('- لا توجد أخطاء كبيرة');
  if (provider === 'holo') return ok('- الصياغة تحتاج تبسيط');
  if (provider === 'nv-nano') return ok('الصفحة جاهزة بالنص والكود.');
  return ok('رد من ' + provider);
}

test('runTeamCore: الخط السعيد بيعمل ٥ نداءات بالظبط لخطة من خطوتين', async () => {
  const { fetch, calls } = mockFetch(happyResponder);
  const events = [];
  const res = await C.runTeamCore('اعمل صفحة تعريف', MEMBERS, deps(fetch), (ev) => events.push(ev), C.teamControl());
  assert.equal(res.status, 'ok');
  assert.equal(res.planFrom, 'coord');
  assert.equal(res.steps.length, 2);
  assert.ok(res.steps.every((s) => s.status === 'done'));
  assert.equal(res.review.status, 'done');
  assert.equal(res.critic.status, 'done');
  assert.equal(res.final, 'الصفحة جاهزة بالنص والكود.');
  assert.equal(res.finalRaw, false);
  assert.equal(calls.length, 1 + 2 + 2 + 1);
  assert.equal(calls.filter((c) => c.system.indexOf('منسّق') >= 0).length, 1);
  assert.ok(events.includes('plan') && events.includes('final') && events.includes('done'));
});

test('runTeamCore: العامل التاني بيشوف مخرجات الأول', async () => {
  const { fetch, calls } = mockFetch(happyResponder);
  await C.runTeamCore('اعمل صفحة', MEMBERS, deps(fetch), null, C.teamControl());
  const workerCalls = calls.filter((c) => c.system.indexOf('جزء واحد') >= 0);
  assert.equal(workerCalls.length, 2);
  assert.ok(workerCalls[1].messages[0].content.indexOf('اللي اتعمل قبلك') >= 0);
  assert.ok(workerCalls[1].messages[0].content.indexOf('رد من ') >= 0);
});

test('runTeamCore: لو المنسّق ما ردّش بخطة بيستخدم الاحتياطي ويكمّل', async () => {
  const { fetch } = mockFetch((provider, body) => (isCoord(body) ? ok('كلام مش خطة') : happyResponder(provider, body)));
  const res = await C.runTeamCore('اعمل صفحة HTML', MEMBERS, deps(fetch), null, C.teamControl());
  assert.equal(res.planFrom, 'fallback');
  assert.equal(res.status, 'ok');
});

test('runTeamCore: كل الأعضاء فشلوا بيخلّص في failed من غير مراجعة ولا دمج', async () => {
  const { fetch, calls } = mockFetch((provider, body) => (isCoord(body) ? ok(GOOD_PLAN) : fail));
  const res = await C.runTeamCore('اعمل صفحة', MEMBERS, deps(fetch), null, C.teamControl());
  assert.equal(res.status, 'failed');
  assert.ok(res.steps.every((s) => s.status === 'failed'));
  assert.equal(res.review, null);
  assert.equal(res.final, '');
  assert.ok(calls.every((c) => c.provider !== 'nv-nano'));
  assert.ok(res.steps.every((s) => s.error && s.error.indexOf('RAW') < 0));
});

test('runTeamCore: سقف ١٠ نداءات حتى لو كل حاجة بتفشل', async () => {
  const { fetch, calls } = mockFetch(() => fail);
  const res = await C.runTeamCore('اعمل صفحة', MEMBERS, deps(fetch), null, C.teamControl());
  assert.ok(calls.length <= 10, 'calls=' + calls.length);
  assert.ok(res.calls <= 10);
});

test('runTeamCore: لو الدمج فشل بتظهر النتايج الخام ومش بتتكسر', async () => {
  const { fetch } = mockFetch((provider, body) => (provider === 'nv-nano' ? fail : happyResponder(provider, body)));
  const res = await C.runTeamCore('اعمل صفحة', MEMBERS, deps(fetch), null, C.teamControl());
  assert.equal(res.finalRaw, true);
  assert.ok(res.final.indexOf('[كاتب محتوى]') >= 0);
  assert.equal(res.status, 'partial');
});

test('runTeamCore: الإيقاف في النص بيوقف الخط وبيرجع stopped', async () => {
  const ctl = C.teamControl();
  const { fetch, calls } = mockFetch((provider, body, idx) => {
    if (isCoord(body)) return ok(GOOD_PLAN);
    if (idx === 2) { setTimeout(() => C.teamStop(ctl), 5); return 'hang'; }
    return ok('رد');
  });
  const res = await C.runTeamCore('اعمل صفحة', MEMBERS, deps(fetch, { timeoutMs: 5000 }), null, ctl);
  assert.equal(res.status, 'stopped');
  assert.ok(!calls.some((c) => c.provider === 'nv-laguna' || c.provider === 'holo'));
  assert.ok(res.final === '');
});

test('runTeamCore: الحدث done بيتبعت دايمًا وفيه قايمة مين عمل إيه', async () => {
  const { fetch } = mockFetch(happyResponder);
  let done = null;
  await C.runTeamCore('اعمل صفحة', MEMBERS, deps(fetch), (ev, p) => { if (ev === 'done') done = p; }, C.teamControl());
  assert.ok(done);
  const list = C.teamWhoList(plain(done));
  assert.ok(list.indexOf('كاتب محتوى') >= 0 && list.indexOf('تم') >= 0);
  assert.ok(list.indexOf('مراجع أخطاء') >= 0 && list.indexOf('منتقد') >= 0);
});

test('runTeamCore: emit بيرمي خطأ ما بيوقفش الخط', async () => {
  const { fetch } = mockFetch(happyResponder);
  const res = await C.runTeamCore('اعمل صفحة', MEMBERS, deps(fetch), () => { throw new Error('ui broke'); }, C.teamControl());
  assert.equal(res.status, 'ok');
});

// ---------- سلامة الصفحة ----------
test('الصفحة: كل الـ ids مختلفين', () => {
  const ids = [...HTML.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  assert.deepEqual(dup, []);
});

test('الصفحة: السكريبت الكامل بيتقري نحويًا (syntax)', () => {
  assert.doesNotThrow(() => new vm.Script(SCRIPT, { filename: 'index-inline.js' }));
});

test('الصفحة: مفيش innerHTML بيدخل فيه نص من الموديل في اللوحة', () => {
  const board = /function tboardRender[\s\S]*?(?=\nvar TEAM_HEAD)/.exec(SCRIPT)[0];
  assert.ok(!/innerHTML/.test(board));
});
