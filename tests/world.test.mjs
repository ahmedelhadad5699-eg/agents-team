// اختبارات العالم ثلاثي الأبعاد. بتشغيل: node --test tests/world.test.mjs
// كل الدوال هنا نقية (من غير DOM ومن غير THREE ومن غير شبكة): الـfetch وهمي.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { hashSeed, mulberry32, makeNoise, simplex2, makePerm } from '../world/noise.js';
import {
  buildWorld, buildHeightmap, sampleHeight, WORLD_DEFAULTS,
} from '../world/generators.js';
import { makeCharacters, stepCharacter } from '../world/characters.js';
import { buildChatBody, readReply, askGuide, MAX_HISTORY, GUIDE_PROVIDER } from '../world/chat.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('hashSeed: نفس المدخل بيطلع نفس الرقم، والنصوص المختلفة بتطلع أرقام مختلفة', () => {
  assert.equal(hashSeed(42), hashSeed(42));
  assert.notEqual(hashSeed('tree:1:0'), hashSeed('tree:1:1'));
  assert.notEqual(hashSeed('trees:7'), hashSeed('rocks:7'));
  assert.ok(Number.isInteger(hashSeed('x')) && hashSeed('x') >= 0);
});

test('mulberry32: أرقام بين 0 و1 وثابتة لنفس الـseed', () => {
  const a = mulberry32(5), b = mulberry32(5);
  for (let i = 0; i < 200; i++) {
    const v = a();
    assert.equal(v, b());
    assert.ok(v >= 0 && v < 1);
  }
});

test('makePerm: جدول تبديل كامل (كل القيم 0..255 موجودة مرة)', () => {
  const p = makePerm(9);
  assert.equal(p.length, 512);
  const seen = new Set(p.slice(0, 256));
  assert.equal(seen.size, 256);
  for (let i = 0; i < 256; i++) assert.equal(p[i], p[i + 256]);
});

test('simplex2: القيم محدودة تقريبًا بين -1 و1 وفيها تنوع', () => {
  const perm = makePerm(3);
  let mn = Infinity, mx = -Infinity;
  for (let i = 0; i < 2000; i++) {
    const v = simplex2(perm, i * 0.37, i * 0.21);
    mn = Math.min(mn, v); mx = Math.max(mx, v);
  }
  assert.ok(mn >= -1.05 && mx <= 1.05, `range ${mn} ${mx}`);
  assert.ok(mx - mn > 0.5, 'قيم الضوضاء متقاربة أوي');
});

test('makeNoise: نفس الـseed بيعطي نفس الضوضاء', () => {
  const a = makeNoise(77), b = makeNoise(77), c = makeNoise(78);
  assert.equal(a.fbm(1.5, 2.5, 4), b.fbm(1.5, 2.5, 4));
  assert.notEqual(a.fbm(1.5, 2.5, 4), c.fbm(1.5, 2.5, 4));
});

test('buildHeightmap: حجم المصفوفة صح وكل القيم أرقام صحيحة', () => {
  const m = buildHeightmap(12, { size: 16 });
  assert.equal(m.data.length, 17 * 17);
  for (const v of m.data) assert.ok(Number.isFinite(v));
});

test('sampleHeight: عند نقطة شبكة بترجع نفس القيمة اللي في المصفوفة', () => {
  const m = buildHeightmap(12, { size: 16 });
  assert.equal(sampleHeight(m, 3, 5), m.data[5 * 17 + 3]);
});

test('buildWorld: نفس الـseed بيعمل نفس العالم بالظبط، والـseed التاني بيعمل عالم مختلف', () => {
  const a = buildWorld(42), b = buildWorld(42), c = buildWorld(43);
  assert.deepEqual(a.trees, b.trees);
  assert.deepEqual(a.rocks, b.rocks);
  assert.deepEqual(a.grass, b.grass);
  assert.notDeepEqual(a.trees.slice(0, 3), c.trees.slice(0, 3));
});

test('buildWorld: الأعداد بتساوي الافتراضي، والأشجار فوق الميه وبينها مسافة', () => {
  const w = buildWorld(2026);
  assert.equal(w.trees.length, WORLD_DEFAULTS.trees);
  assert.equal(w.rocks.length, WORLD_DEFAULTS.rocks);
  assert.equal(w.grass.length, WORLD_DEFAULTS.grass);
  for (const t of w.trees) assert.ok(t.y > w.waterLevel, 'شجرة تحت الميه');
  for (let i = 0; i < w.trees.length; i++) {
    for (let j = i + 1; j < w.trees.length; j++) {
      const dx = w.trees[i].x - w.trees[j].x, dz = w.trees[i].z - w.trees[j].z;
      assert.ok(Math.hypot(dx, dz) >= 2.2 - 1e-9, 'شجرتين لزقوا');
    }
  }
});

test('buildWorld: الأشجار مختلفة في الحجم (مش نسخ مكررة)', () => {
  const w = buildWorld(5);
  assert.ok(new Set(w.trees.map((t) => t.height.toFixed(4))).size > w.trees.length / 2);
});

test('makeCharacters: عدد ثابت وكل شخصية واقفة على أرض ناشفة', () => {
  const w = buildWorld(11);
  const chars = makeCharacters(w, 4);
  assert.equal(chars.length, 4);
  for (const c of chars) assert.ok(c.home.y > w.waterLevel, `${c.name} واقفة في الميه`);
  assert.deepEqual(
    makeCharacters(buildWorld(11), 4).map((c) => [c.home.x, c.home.z]),
    chars.map((c) => [c.home.x, c.home.z]),
  );
});

test('stepCharacter: الشخصية بتتحرك وبتفضل جوه حدود العالم وفوق الميه', () => {
  const w = buildWorld(11);
  const [c] = makeCharacters(w, 1);
  const span = w.size * w.cell;
  let moved = false;
  const start = { x: c.pos.x, z: c.pos.z };
  for (let i = 0; i < 2000; i++) {
    stepCharacter(w, c, 1 / 30);
    assert.ok(c.pos.x >= 0 && c.pos.x <= span && c.pos.z >= 0 && c.pos.z <= span);
    if (Math.hypot(c.pos.x - start.x, c.pos.z - start.z) > 0.5) moved = true;
  }
  assert.ok(moved, 'الشخصية ما اتحركتش');
});

test('buildChatBody: بيقص التاريخ لآخر ' + MAX_HISTORY + ' ويشيل الأدوار الغلط', () => {
  const hist = [];
  for (let i = 0; i < 30; i++) hist.push({ role: i % 2 ? 'assistant' : 'user', content: 'm' + i });
  hist.push({ role: 'system', content: 'ignore me' }, { role: 'user', content: 5 });
  const body = buildChatBody(hist, '  سؤال  ');
  assert.equal(body.provider, GUIDE_PROVIDER);
  assert.ok(body.messages.length <= MAX_HISTORY + 1);
  assert.equal(body.messages.at(-1).content, 'سؤال');
  assert.ok(body.messages.every((m) => m.role === 'user' || m.role === 'assistant'));
});

test('readReply: نص فاضي أو شكل غلط بيرجع رسالة عربي جاهزة', () => {
  assert.deepEqual(readReply({ text: ' أهلا ' }), { ok: true, text: 'أهلا' });
  const bad = readReply({ error: { code: 'x', message: 'RAW internal' } });
  assert.equal(bad.ok, false);
  assert.ok(!/RAW|internal|error/i.test(bad.message));
});

test('askGuide: رد ناجح بيرجع النص، والنداء بيروح للريلاي بـPOST', async () => {
  let seen = null;
  const fakeFetch = async (url, opts) => {
    seen = { url, opts };
    return { ok: true, json: async () => ({ text: 'تمام' }) };
  };
  const r = await askGuide({ fetch: fakeFetch, relay: 'https://relay.example' }, [], 'ازيك');
  assert.deepEqual(r, { ok: true, text: 'تمام' });
  assert.equal(seen.url, 'https://relay.example/chat');
  assert.equal(seen.opts.method, 'POST');
});

test('askGuide: خطأ في الشبكة أو HTTP بيرجع رسالة عربي من غير الخطأ الخام', async () => {
  const boom = await askGuide({ fetch: async () => { throw new Error('ECONNRESET secret-host'); } }, [], 'x');
  assert.equal(boom.ok, false);
  assert.ok(!/ECONNRESET|secret-host/.test(boom.message));
  const http = await askGuide({ fetch: async () => ({ ok: false, status: 500 }) }, [], 'x');
  assert.equal(http.ok, false);
  assert.ok(/[؀-ۿ]/.test(http.message));
});

test('askGuide: المهلة بتقطع النداء لو اتأخر', async () => {
  const fakeFetch = (url, opts) => new Promise((_, reject) => {
    opts.signal.addEventListener('abort', () => {
      const e = new Error('aborted'); e.name = 'AbortError'; reject(e);
    });
  });
  const r = await askGuide({ fetch: fakeFetch }, [], 'x', { timeoutMs: 20 });
  assert.equal(r.ok, false);
  assert.ok(/اتأخر/.test(r.message));
});

test('الملفات: world.html بيحمّل app.js، وindex.html فيه الرابط للعالم', () => {
  const html = read('world.html');
  assert.ok(html.includes('src="world/app.js"'));
  assert.ok(html.includes('"three":"https://cdn.jsdelivr.net/npm/three@'));
  assert.ok(read('index.html').includes('href="world.html"'));
});

test('الملفات: وحدات المنطق ما بتستوردش THREE (عشان تتجرب في Node)', () => {
  for (const f of ['noise.js', 'generators.js', 'characters.js', 'chat.js', 'timeline.js', 'quality.js']) {
    assert.ok(!/from\s+['"]three['"]/.test(read('world/' + f)), f + ' بيستورد three');
  }
});

import { introState, shouldSkipIntro, INTRO_TOTAL, INTRO_STEPS } from '../world/timeline.js';
import { QUALITY, pickQuality, nextQuality, pixelRatioFor, visibleCount } from '../world/quality.js';
import { SPAWN_RADIUS, FLOWER_COLORS } from '../world/generators.js';

test('خط زمن المقدمة: الحالة بتتقدم بشكل متصل ومنتهي عند 30 ثانية', () => {
  let prev = introState(0);
  for (let t = 0.5; t <= INTRO_TOTAL + 2; t += 0.5) {
    const cur = introState(t);
    for (const k of ['ground', 'grow', 'sky', 'girl', 'close']) {
      assert.ok(cur[k] >= prev[k] - 1e-9, k + ' مش متزايد عند ' + t);
      assert.ok(cur[k] >= 0 && cur[k] <= 1, k + ' خارج 0..1');
    }
    assert.ok(cur.code <= prev.code + 1e-9, 'الكود لازم يخف');
    prev = cur;
  }
  const end = introState(INTRO_TOTAL);
  assert.equal(end.done, true);
  assert.equal(end.phase, 'done');
  assert.equal(end.close, 1);
  assert.equal(introState(0).code, 1);
  assert.equal(INTRO_STEPS.length, 6);
});

test('خط زمن المقدمة: التخطي بالرابط أو بتقليل الحركة', () => {
  assert.equal(shouldSkipIntro('?intro=0'), true);
  assert.equal(shouldSkipIntro('?seed=7'), false);
  assert.equal(shouldSkipIntro('', true), true);
  assert.equal(shouldSkipIntro(''), false);
});

test('الجودة: الموبايل يبدأ بعادية، والاختيار المحفوظ له الأولوية', () => {
  assert.equal(pickQuality({ mobile: true }), 'low');
  assert.equal(pickQuality({ mobile: false }), 'high');
  assert.equal(pickQuality({ saved: 'low', mobile: false }), 'low');
  assert.equal(pickQuality({ saved: 'bogus', mobile: true }), 'low');
  assert.equal(nextQuality('high'), 'low');
  assert.equal(nextQuality('low'), 'high');
  assert.equal(pixelRatioFor('low', 3), 1);
  assert.equal(pixelRatioFor('high', 3), 2);
  assert.equal(pixelRatioFor('high', NaN), 1);
  assert.ok(visibleCount('low', 700, 'grass') < visibleCount('high', 700, 'grass'));
  assert.equal(visibleCount('high', 160, 'flower'), 160);
  assert.ok(QUALITY.low.shadows === false && QUALITY.high.shadows === true);
});

test('العالم: البركة بعيدة عن المنصة، والمنصة مستوية، وفي زهور وشجيرات', () => {
  const w = buildWorld(11);
  const mid = (w.size * w.cell) / 2;
  const dPond = Math.hypot(w.pond.x - mid, w.pond.z - mid);
  assert.ok(dPond >= 18, 'البركة قريبة من المنصة: ' + dPond);
  const base = sampleHeight(w.map, mid, mid);
  for (let a = 0; a < 6.28; a += 0.7) {
    for (const r of [0.5, 1.2, 1.9]) {
      const h = sampleHeight(w.map, mid + Math.cos(a) * r, mid + Math.sin(a) * r);
      assert.ok(Math.abs(h - base) < 0.05, 'المنصة مش مستوية عند r=' + r);
    }
  }
  assert.ok(w.flowers.length > 0 && w.bushes.length > 0);
  assert.ok(w.flowers.every((f) => FLOWER_COLORS.includes(f.color)));
  assert.equal(SPAWN_RADIUS, 2.2);
});

test('الملفات: المقدمة والجودة والمشهد والكاميرا موجودين وبيتربطوا', () => {
  const html = read('world.html');
  for (const id of ['skipBtn', 'qualBtn', 'shotBtn', 'rain']) {
    assert.ok(html.includes('id="' + id + '"'), 'ناقص ' + id);
  }
  const app = read('world/app.js');
  assert.ok(app.includes("from './scene.js'") && app.includes("from './timeline.js'"));
  for (const f of ['scene.js', 'cast.js', 'codeRain.js', 'app.js', 'girl.js', 'materials.js']) {
    assert.ok(fs.existsSync(path.join(ROOT, 'world', f)), 'ملف ناقص: ' + f);
  }
});
