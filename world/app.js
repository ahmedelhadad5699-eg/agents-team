// مشكاة — نقطة الدخول للعالم ثلاثي الأبعاد: بتربط المولّدات والمشهد والشات مع الصفحة.
import * as THREE from 'three';
import { buildWorld } from './generators.js';
import { makeCharacters } from './characters.js';
import { buildScene } from './scene.js';
import { askGuide } from './chat.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage');
const statusEl = $('status');
const seedInput = $('seed');
const logEl = $('log');
const form = $('chatForm');
const input = $('chatInput');
const sendBtn = $('chatSend');

let current = null;   // { world, view }
let chatHistory = [];
let pending = false;
let rafId = 0;
let last = 0;

function seedFromUrl() {
  const s = new URLSearchParams(location.search).get('seed');
  const n = Number(s);
  return s && Number.isFinite(n) ? Math.trunc(n) : 7;
}

function setStatus(text) {
  statusEl.textContent = text;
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

function loop(now) {
  rafId = requestAnimationFrame(loop);
  if (!current) return;
  const dt = Math.min((now - last) / 1000 || 0, 0.1);
  last = now;
  current.view.update(dt, now);
}

function startWorld(seed) {
  if (current) {
    cancelAnimationFrame(rafId);
    current.view.dispose();
    current = null;
  }
  const world = buildWorld(seed);
  world.characters = makeCharacters(world);
  try {
    const view = buildScene(THREE, world, stage);
    current = { world, view };
    last = performance.now();
    rafId = requestAnimationFrame(loop);
    setStatus('العالم رقم ' + seed + '. اسحب بالماوس لتلف، ولف العجلة للتكبير.');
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

form.addEventListener('submit', onSend);

document.addEventListener('visibilitychange', () => {
  if (!current) return;
  if (document.hidden) {
    cancelAnimationFrame(rafId);
  } else {
    last = performance.now();
    rafId = requestAnimationFrame(loop);
  }
});

startWorld(seedFromUrl());
