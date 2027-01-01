// مشكاة — البنت: شخصية أنمي بسيطة من أشكال هندسية. شعر لافندر طويل، فستان أبيض وأخضر،
// وعصاية فيها توهج. بتتنفس وبترمش وبتبتسم، وبتقدر تتكلم في فقاعة.

import { makeGlowTexture, makeBubbleSprite } from './materials.js';

const WHITE = '#f4fbf2';
const GREEN = '#2fa86c';
const LAV = '#b9a0ff';
const LAV_DARK = '#8f74e0';
const SKIN = '#ffe0cc';
const IRIS = '#3b2a6b';
const BLUSH = '#ff8fa8';
const MOUTH = '#c9475f';

export const GIRL_HEIGHT = 2.6;

export function buildGirl(THREE) {
  const root = new THREE.Group();     // المكان في العالم
  const body = new THREE.Group();     // الجسم كله (بيتنفس)
  root.add(body);

  const std = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
  const basic = (color, extra = {}) => new THREE.MeshBasicMaterial({ color, ...extra });
  const mesh = (geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    return m;
  };

  // الفستان: شكل دوّار من الخصر لحد الأرض
  const profile = [[0.28, 1.08], [0.34, 0.86], [0.44, 0.5], [0.58, 0.14], [0.63, 0.0]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  body.add(mesh(new THREE.LatheGeometry(profile, 40), std(WHITE, { side: THREE.DoubleSide }), 0, 0, 0));
  const hem = mesh(new THREE.TorusGeometry(0.61, 0.028, 8, 48), std(GREEN), 0, 0.03, 0);
  hem.rotation.x = Math.PI / 2;
  body.add(hem);
  body.add(mesh(new THREE.CylinderGeometry(0.3, 0.27, 0.46, 24), std(GREEN), 0, 1.3, 0));
  // زرار وشريط صغير على الصدر
  body.add(mesh(new THREE.SphereGeometry(0.035, 10, 8), basic(LAV), 0, 1.36, 0.28));
  // جزمة صغيرة تحت الفستان
  for (const s of [-1, 1]) {
    body.add(mesh(new THREE.SphereGeometry(0.09, 12, 8), std('#2b2140'), s * 0.14, 0.05, 0.12)).scale.set(1, 0.6, 1.4);
  }

  // الرقبة والراس
  body.add(mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.18, 14), std(SKIN), 0, 1.6, 0));
  const head = new THREE.Group();
  head.position.set(0, 1.92, 0);
  body.add(head);

  const face = mesh(new THREE.SphereGeometry(0.31, 32, 24), std(SKIN), 0, 0, 0);
  face.scale.set(1, 1.08, 0.95);
  head.add(face);
  const backHair = mesh(new THREE.SphereGeometry(0.34, 28, 20), std(LAV), 0, 0.03, -0.05);
  backHair.scale.set(1, 1.06, 1);
  head.add(backHair);
  // الغرّة: نص كورة فوق الجبين مايلة لقدام
  const bangs = mesh(new THREE.SphereGeometry(0.335, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), std(LAV), 0, 0.05, 0.02);
  bangs.rotation.x = -0.35;
  head.add(bangs);
  // خصلتين على الجنب
  const locks = [];
  for (const s of [-1, 1]) {
    const lock = new THREE.Group();
    lock.position.set(s * 0.27, 0.05, 0.02);
    lock.add(mesh(new THREE.CylinderGeometry(0.1, 0.05, 0.8, 14), std(LAV), 0, -0.4, 0));
    head.add(lock);
    locks.push(lock);
  }
  // الشعر الطويل اللي ورا الضهر
  const tails = [];
  for (const s of [-1, 1]) {
    const tail = new THREE.Group();
    tail.position.set(s * 0.14, 0.0, -0.22);
    tail.add(mesh(new THREE.CylinderGeometry(0.2, 0.06, 1.6, 20, 1, true), std(LAV_DARK, { side: THREE.DoubleSide }), 0, -0.8, 0));
    head.add(tail);
    tails.push(tail);
  }

  // العيون: بيضا ولون بنفسجي وضوء صغير. الجفن بيتقفل بـscale
  const eyes = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(s * 0.11, -0.02, 0.27);
    const white = mesh(new THREE.SphereGeometry(0.085, 18, 14), basic('#ffffff'), 0, 0, 0);
    white.scale.set(1, 1.2, 0.45);
    const iris = mesh(new THREE.SphereGeometry(0.062, 16, 12), std(IRIS), 0, -0.01, 0.025);
    const shine = mesh(new THREE.SphereGeometry(0.022, 8, 6), basic('#ffffff'), 0.02, 0.025, 0.06);
    const lid = mesh(new THREE.TorusGeometry(0.085, 0.012, 6, 20, Math.PI), std('#2b2140'), 0, 0.04, 0.02);
    lid.rotation.z = Math.PI;
    eye.add(white, iris, shine, lid);
    head.add(eye);
    eyes.push(eye);
  }
  // الخدود
  for (const s of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.CircleGeometry(0.055, 16), basic(BLUSH, { transparent: true, opacity: 0.5, depthWrite: false }));
    b.position.set(s * 0.19, -0.1, 0.287);
    head.add(b);
  }
  // الفم: قوس صغير بيكبر مع الابتسامة
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.013, 8, 16, Math.PI), basic(MOUTH));
  mouth.position.set(0, -0.13, 0.285);
  mouth.rotation.z = Math.PI;
  head.add(mouth);

  // الدراعين والعصاية (اليمين بتشيل العصاية)
  const arms = {};
  const makeArm = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.29, 1.46, 0);
    pivot.add(mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.56, 12), std(WHITE), 0, -0.28, 0));
    pivot.add(mesh(new THREE.TorusGeometry(0.07, 0.015, 6, 14), std(GREEN), 0, -0.52, 0)).rotation.x = Math.PI / 2;
    const hand = mesh(new THREE.SphereGeometry(0.07, 12, 10), std(SKIN), 0, -0.6, 0);
    pivot.add(hand);
    body.add(pivot);
    return { pivot, hand };
  };
  arms.left = makeArm(-1);
  arms.right = makeArm(1);
  arms.left.pivot.rotation.z = 0.12;
  arms.right.pivot.rotation.x = -1.05;
  arms.right.pivot.rotation.z = -0.25;

  // العصاية: عود فاتح وراسه بتوهج
  const wand = new THREE.Group();
  wand.position.set(0, -0.6, 0);
  wand.add(mesh(new THREE.CylinderGeometry(0.018, 0.024, 1.05, 10), std('#e9dcc0'), 0, 0.5, 0));
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 12), basic('#aef3ff'));
  tip.position.set(0, 1.08, 0);
  wand.add(tip);
  const glowTex = makeGlowTexture(THREE);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0x9fe8ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  glow.position.set(0, 1.08, 0);
  glow.scale.set(0.9, 0.9, 1);
  wand.add(glow);
  arms.right.pivot.add(wand);

  root.userData.parts = { body, head, eyes, mouth, tails, locks, arms, wand, glow, tip };
  root.scale.setScalar(0.0001);
  root.visible = false;

  const state = { appear: 0, smile: 0, clock: 0, speakUntil: 0, bubble: null, blinkAt: 0.9 };

  function setBubble(text, ms) {
    if (state.bubble) { root.remove(state.bubble); state.bubble.material.map.dispose(); state.bubble.material.dispose(); }
    state.bubble = makeBubbleSprite(THREE, text);
    state.bubble.position.set(0, 2.9, 0);
    root.add(state.bubble);
    state.speakUntil = state.clock + ms / 1000;
  }

  function speak(text, ms = 7000) {
    setBubble(String(text).slice(0, 220), ms);
  }

  function update(t, opts = {}) {
    state.clock = t;
    const appear = opts.appear ?? 1;
    state.appear = appear;
    const s = easeOutBack(Math.min(1, Math.max(0, appear)));
    root.scale.setScalar(Math.max(0.0001, s));
    root.visible = appear > 0.01;
    state.smile += ((opts.smile ?? 0) - state.smile) * 0.08;

    body.scale.y = 1 + Math.sin(t * 2) * 0.008;
    head.rotation.y = Math.sin(t * 0.45) * 0.14;
    head.rotation.z = Math.sin(t * 0.7) * 0.03;
    const blinking = (t % 3.8) < 0.12;
    for (const e of eyes) e.scale.y = blinking ? 0.12 : 1;
    tails.forEach((tl, i) => { tl.rotation.x = 0.06 + Math.sin(t * 1.3 + i) * 0.05; tl.rotation.z = Math.sin(t * 0.9 + i * 2) * 0.05; });
    locks.forEach((lk, i) => { lk.rotation.z = Math.sin(t * 1.1 + i) * 0.06; });

    const talking = state.speakUntil > t;
    const talk = talking ? 0.3 * Math.abs(Math.sin(t * 16)) : 0;
    mouth.scale.set(1 + state.smile * 0.45, 0.55 + state.smile * 0.9 + talk, 1);

    const k = 0.55 + Math.sin(t * 3.1) * 0.08 + (opts.sparkle ?? 0) * 0.4;
    glow.scale.set(k, k, 1);
    arms.right.pivot.rotation.z = -0.25 + Math.sin(t * 1.4) * 0.05;
    if (state.bubble && !talking) {
      root.remove(state.bubble);
      state.bubble.material.map.dispose();
      state.bubble.material.dispose();
      state.bubble = null;
    }
  }

  return {
    group: root,
    parts: root.userData.parts,
    update,
    speak,
    // مكان الراس بالعالم (للكاميرا)
    headPosition(out = new THREE.Vector3()) {
      return out.set(root.position.x, root.position.y + 1.92 * root.scale.y, root.position.z);
    },
  };
}

function easeOutBack(t) {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}
