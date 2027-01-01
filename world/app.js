// مشكاة — نقطة الدخول للعالم ثلاثي الأبعاد: بتربط المولّدات والمشهد والمقدمة والشات مع الصفحة.
import * as THREE from 'three';
import { buildWorld } from './generators.js';
import { buildScene, FULL_STATE } from './scene.js';
import { createCodeRain } from './codeRain.js';
import { introState, shouldSkipIntro } from './timeline.js';
import { QUALITY, pickQuality, nextQuality } from './quality.js';
import { askGuide } from './chat.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage');
const statusEl = $('status');
const seedInput = $('seed');
const logEl = $('log');
const form = $('chatForm');
const input = $('chatInput');
const sendBtn = $('chatSend');
const shotBtn = $('shotBtn');
const qualBtn = $('qualBtn');
const skipBtn = $('skipBtn');
const rainCanvas = $('rain');
const QUALITY_KEY = 'mishkat-world-quality';

let current = null;    // { world, view }
let rain = null;
let chatHistory = [];
let pending = false;
let rafId = 0;
let last = 0;
let introStart = 0;
let skipIntro = false;
let quality = 'high';

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const isMobile = () => window.matchMedia?.('(max-width: 760px)').matches || /Mobi|Android/i.test(navigator.userAgent || '');

function seedFromUrl() {
  const s = new URLSearchParams(location.search).get('seed');
  const n = Number(s);
  return s && Number.isFinite(n) ? Math.trunc(n) : 7;
}

function savedQuality() {
  try { return localStorage.getItem(QUALITY_KEY); } catch (e) { return null; }
}

function saveQuality(id) {
  try { localStorage.setItem(QUALITY_KEY, id); } catch (e) { /* التخزين مش متاح: ماشي */ }
}

function setStatus(text) {
  statusEl.textContent = text;
}

function showQualityLabel() {
  qualBtn.textContent = 'الجودة: ' + QUALITY[quality].label;
}

function addLine(who, text) {
  const p = document.createElement('p');
  p.className = who === 'me' ? 'me' : 'guide';
  const b = document.createElement('b');
  b.textContent = who === 'me' ? 'أنت: ' : 'الدليل: ';
  p.appendChild(b);
  p.appendChild(document.createTextNode(text));
  logEl.appendChild(p);
  logEl.scrollTop = logEl.scrollHeight;
}

// الوقت بالثواني من بداية المقدمة. لو اتخطت أو الحركة قليلة بيبقى كله ظاهر
function introFor(now) {
  if (skipIntro) return FULL_STATE;
  return introState((now - introStart) / 1000);
}

function frame(now) {
  rafId = requestAnimationFrame(frame);
  if (!current) return;
  const dt = Math.min((now - last) / 1000 || 0, 0.1);
  last = now;
  const s = introFor(now);
  current.view.update(dt, now / 1000, s);
  if (rain) rain.update(s.code);
  if (s.done && !skipIntro && !current.introDone) {
    current.introDone = true;
    setStatus('العالم رقم ' + current.world.seed + '. اسحب بالماوس لتلف، ولف العجلة للتكبير.');
  }
}

function startWorld(seed) {
  if (current) {
    cancelAnimationFrame(rafId);
    current.view.dispose();
    current = null;
  }
  const world = buildWorld(seed);
  skipIntro = shouldSkipIntro(location.search, reducedMotion());
  introStart = performance.now();
  try {
    const view = buildScene(THREE, world, stage, { quality });
    current = { world, view, introDone: false };
    rain?.resize();
    last = performance.now();
    rafId = requestAnimationFrame(frame);
    setStatus(skipIntro
      ? 'العالم رقم ' + seed + '. اسحب بالماوس لتلف، ولف العجلة للتكبير.'
      : 'العالم بيتبني قدامك…');
    if (new URLSearchParams(location.search).get('view') === 'face') view.focusFace();
  } catch (e) {
    // WebGL مش متاح: بنقول ده بالعربي من غير الخطأ الخام
    setStatus('المتصفح ده مش بيدعم العرض ثلاثي الأبعاد. الشات تحت لسه شغال.');
  }
  seedInput.value = String(seed);
  const url = new URL(location.href);
  url.searchParams.set('seed', String(seed));
  history.replaceState(null, '', url);
}

async function onSend(e) {
  e.preventDefault();
  const text = input.value.trim();
  if (!text || pending) return;
  input.value = '';
  addLine('me', text);
  pending = true;
  sendBtn.disabled = true;
  sendBtn.textContent = 'بيفكّر…';
  const res = await askGuide({ fetch: (u, o) => fetch(u, o), AbortController }, chatHistory, text);
  pending = false;
  sendBtn.disabled = false;
  sendBtn.textContent = 'ابعت';
  if (res.ok) {
    chatHistory.push({ role: 'user', content: text }, { role: 'assistant', content: res.text });
    chatHistory = chatHistory.slice(-12);
    addLine('guide', res.text);
    // البنت بتقول رد الدليل في فقاعة
    current?.view.girl.speak(res.text, 9000);
  } else {
    addLine('guide', res.message);
  }
}

$('seedForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const n = Math.trunc(Number(seedInput.value));
  if (!Number.isFinite(n)) {
    setStatus('اكتب رقم صحيح للعالم.');
    return;
  }
  startWorld(n);
});

$('randomSeed').addEventListener('click', () => {
  startWorld(Math.floor(Math.random() * 100000));
});

shotBtn.addEventListener('click', () => {
  if (!current) return;
  current.view.renderer.domElement.toBlob((blob) => {
    if (!blob) {
      setStatus('ماقدرناش نجهز الصورة دلوقتي. جرب تاني.');
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'mishkat-world-' + current.world.seed + '.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, 'image/png');
});

qualBtn.addEventListener('click', () => {
  quality = nextQuality(quality);
  saveQuality(quality);
  showQualityLabel();
  current?.view.applyQuality(quality);
});

skipBtn.addEventListener('click', () => {
  if (!current) return;
  skipIntro = true;
  setStatus('العالم رقم ' + current.world.seed + '. اسحب بالماوس لتلف، ولف العجلة للتكبير.');
});

form.addEventListener('submit', onSend);

document.addEventListener('visibilitychange', () => {
  if (!current) return;
  if (document.hidden) {
    cancelAnimationFrame(rafId);
  } else {
    last = performance.now();
    rafId = requestAnimationFrame(frame);
  }
});

window.addEventListener('resize', () => rain?.resize());

quality = pickQuality({ saved: savedQuality(), mobile: isMobile() });
showQualityLabel();
rain = createCodeRain(rainCanvas);
startWorld(seedFromUrl());
