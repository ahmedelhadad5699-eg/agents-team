// مشكاة — الشخصيات اللي حوالين البنت: بتظهر، بتمشي، بتتكلم، وبتعمل حركات بسيطة.
// المنطق (الحركة والأماكن) في characters.js. هنا الرسم والـAPI اللي بتكلمه الصفحة.

import { makeCharacters, stepCharacter, isDryPoint } from './characters.js';
import { makeLabelSprite, makeBubbleSprite } from './materials.js';
import { sampleHeight } from './generators.js';

const EMOTES = Object.freeze(['wave', 'hop', 'laugh']);

const easeOutBack = (t) => {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

// شكل الشخصية: جسم وفستان/قميص، رجلين، راس بشعر، دراعين، ولسان باسم فوق الراس
export function buildCharacterMesh(THREE, ch) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const shirt = new THREE.MeshLambertMaterial({ color: ch.palette.shirt });
  const skin = new THREE.MeshLambertMaterial({ color: ch.palette.skin });
  const hair = new THREE.MeshLambertMaterial({ color: ch.palette.hair });
  const pants = new THREE.MeshLambertMaterial({ color: '#2b2a3a' });
  const dark = new THREE.MeshBasicMaterial({ color: '#1a1420' });
  const add = (geo, mat, x, y, z, parent = body) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  add(new THREE.CylinderGeometry(0.3, 0.36, 0.9, 14), shirt, 0, 1.0, 0);

  const legs = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.13, 0.8, 0);
    add(new THREE.CylinderGeometry(0.09, 0.08, 0.8, 10), pants, 0, -0.4, 0, pivot);
    body.add(pivot);
    legs.push(pivot);
  }

  const head = new THREE.Group();
  head.position.set(0, 1.75, 0);
  body.add(head);
  add(new THREE.SphereGeometry(0.22, 18, 14), skin, 0, 0, 0, head);
  add(new THREE.SphereGeometry(0.235, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hair, 0, 0.03, -0.01, head);
  for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.03, 8, 6), dark, s * 0.08, 0.01, 0.19, head);

  const arms = {};
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.36, 1.5, 0);
    add(new THREE.CylinderGeometry(0.07, 0.06, 0.7, 10), shirt, 0, -0.35, 0, pivot);
    add(new THREE.SphereGeometry(0.07, 10, 8), skin, 0, -0.75, 0, pivot);
    body.add(pivot);
    arms[s < 0 ? 'left' : 'right'] = pivot;
  }

  const name = makeLabelSprite(THREE, ch.name, ch.icon);
  name.position.set(0, 2.45, 0);
  root.add(name);

  return { root, body, head, legs, arms, name, materials: [shirt, skin, hair, pants, dark] };
}

export function createCast(THREE, world, scene, opts = {}) {
  const list = makeCharacters(world, opts.count ?? 4);
  const npcs = list.map((ch) => {
    const mesh = buildCharacterMesh(THREE, ch);
    mesh.root.scale.setScalar(0.0001);
    mesh.root.visible = false;
    scene.add(mesh.root);
    return {
      ch,
      mesh,
      present: false,
      delay: 0,
      appear: 0,
      phase: 0,
      emote: null,
      emoteUntil: 0,
      speakUntil: 0,
      bubble: null,
    };
  });
  let clock = 0;
  let autoSummoned = false;

  const find = (idOrName) => npcs.find((n) => n.ch.id === idOrName || n.ch.name === idOrName) || null;

  function setBubble(n, text, ms) {
    if (n.bubble) disposeBubble(n);
    n.bubble = makeBubbleSprite(THREE, String(text).slice(0, 160));
    n.bubble.position.set(0, 2.95, 0);
    n.mesh.root.add(n.bubble);
    n.speakUntil = clock + ms / 1000;
  }

  function disposeBubble(n) {
    if (!n.bubble) return;
    n.mesh.root.remove(n.bubble);
    n.bubble.material.map?.dispose();
    n.bubble.material.dispose();
    n.bubble = null;
  }

  // ظهور شخصية قدام الناس (اختياري: بعد تأخير)
  function summon(idOrName, delay = 0) {
    const n = find(idOrName);
    if (!n) return false;
    n.present = true;
    n.delay = Math.max(0, delay);
    n.ch.custom = false;
    return true;
  }

  // تحريك شخصية لمكان معين (لو المكان مش ناشف بيرجع false)
  function moveTo(idOrName, x, z) {
    const n = find(idOrName);
    if (!n || !n.present) return false;
    if (!isDryPoint(world, x, z)) return false;
    n.ch.target = { x, z, y: sampleHeight(world.map, x, z) };
    n.ch.custom = true;
    n.ch.wait = 0;
    return true;
  }

  function speak(idOrName, text, ms = 6000) {
    const n = find(idOrName);
    if (!n || !n.present) return false;
    setBubble(n, text, ms);
    return true;
  }

  function emote(idOrName, kind = 'wave', ms = 2000) {
    const n = find(idOrName);
    if (!n || !n.present) return false;
    n.emote = EMOTES.includes(kind) ? kind : 'wave';
    n.emoteUntil = clock + ms / 1000;
    return true;
  }

  // رجوع للتجوال العادي حوالين بيته
  function idle(idOrName) {
    const n = find(idOrName);
    if (!n) return false;
    n.ch.custom = false;
    n.ch.target = null;
    return true;
  }

  function update(dt, now, s = {}) {
    const step = Math.min(Math.max(dt || 0, 0), 0.1);
    clock = now;
    // أول ما البنت تظهر الشخصيات بتظهر واحدة ورا التانية
    if (!autoSummoned && (s.girl ?? 0) > 0.6) {
      autoSummoned = true;
      npcs.forEach((n, k) => summon(n.ch.id, 0.5 + k * 0.9));
    }

    for (const n of npcs) {
      const ch = n.ch;
      if (n.delay > 0) n.delay -= step;
      const want = n.present && n.delay <= 0 ? 1 : 0;
      n.appear += (want - n.appear) * Math.min(1, step * 3.5);
      const pop = Math.max(0.0001, easeOutBack(Math.min(1, Math.max(0, n.appear))));
      n.mesh.root.scale.setScalar(pop);
      n.mesh.root.visible = n.appear > 0.02;
      if (!n.mesh.root.visible) continue;

      if (n.appear > 0.9) {
        const wasArrived = stepCharacter(world, ch, step);
        if (wasArrived && ch.custom) { ch.custom = false; ch.target = null; }
      }

      n.mesh.root.position.set(ch.pos.x, ch.pos.y, ch.pos.z);
      n.mesh.root.rotation.y = ch.heading;

      n.phase += step * (ch.walking ? ch.speed * 5.5 : 0);
      const swing = ch.walking ? Math.sin(n.phase) * 0.5 : 0;
      n.mesh.legs[0].rotation.x = swing;
      n.mesh.legs[1].rotation.x = -swing;
      n.mesh.arms.left.rotation.x = -swing * 0.8;
      n.mesh.arms.right.rotation.x = swing * 0.8;
      n.mesh.arms.left.rotation.z = 0.08;
      n.mesh.arms.right.rotation.z = -0.08;
      n.mesh.body.position.y = ch.walking ? Math.abs(Math.sin(n.phase * 2)) * 0.04 : 0;

      // حركات
      const emoting = n.emote && clock < n.emoteUntil;
      n.mesh.body.rotation.z = 0;
      n.mesh.head.rotation.z = 0;
      if (emoting && n.emote === 'wave') {
        n.mesh.arms.right.rotation.x = -2.6 + Math.sin(clock * 9) * 0.35;
        n.mesh.arms.right.rotation.z = -0.3;
      } else if (emoting && n.emote === 'hop') {
        n.mesh.body.position.y += Math.abs(Math.sin(clock * 7)) * 0.35;
      } else if (emoting && n.emote === 'laugh') {
        n.mesh.body.rotation.z = Math.sin(clock * 14) * 0.06;
        n.mesh.head.rotation.z = Math.sin(clock * 10) * 0.12;
      }
      if (!emoting) n.emote = null;

      // الكلام
      if (n.bubble && clock > n.speakUntil) disposeBubble(n);
    }
  }

  function dispose() {
    for (const n of npcs) {
      disposeBubble(n);
      scene.remove(n.mesh.root);
      n.mesh.root.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          o.material.map?.dispose();
          o.material.dispose();
        }
      });
    }
  }

  return { list, summon, moveTo, speak, emote, idle, find, update, dispose, EMOTES };
}
