// مشكاة — الشخصيات في العالم: حركة تجول بسيطة وبناء الشكل من مكعبات وكرات.
// الجزء اللي بيتحسب (المسار والمكان) دوال نقية. بناء الشكل بياخد THREE كمعامل من بره، فالملف ما بيستوردهوش.

import { mulberry32, hashSeed } from './noise.js';
import { sampleHeight } from './generators.js';

export const CHARACTER_PALETTE = Object.freeze([
  { shirt: 0x2f6b4f, skin: 0xe0b48a, hair: 0x2b2118 }, // أخضر وذهبي
  { shirt: 0xb8912e, skin: 0xc68e62, hair: 0x15110c }, // ذهبي
  { shirt: 0x3a3a3a, skin: 0xf0c9a4, hair: 0x5a3b22 }, // فحمي
  { shirt: 0xd9d2c2, skin: 0x8d5a3b, hair: 0x101010 }, // أوف-وايت
]);

// قايمة الشخصيات اللي بتتولد من الـseed (عدد ثابت من الـseed نفسه)
export function makeCharacters(world, count = 4) {
  const rnd = mulberry32(hashSeed('chars:' + world.seed));
  const out = [];
  const span = world.size * world.cell;
  for (let k = 0; k < count; k++) {
    const home = pickDry(world, rnd, span);
    out.push({
      id: 'npc-' + k,
      name: ['ياسين', 'ليلى', 'عمر', 'سلمى'][k % 4],
      home,
      pos: { x: home.x, z: home.z },
      target: null,
      speed: 0.9 + rnd() * 0.5,
      palette: CHARACTER_PALETTE[k % CHARACTER_PALETTE.length],
      rnd,
    });
  }
  return out;
}

// مكان أرض ناشفة (فوق خط الميه) عشان الشخصية ما تقعش في البحر
function pickDry(world, rnd, span) {
  for (let t = 0; t < 200; t++) {
    const x = span * (0.1 + rnd() * 0.8);
    const z = span * (0.1 + rnd() * 0.8);
    const y = sampleHeight(world.map, x, z);
    if (y > world.waterLevel + 0.3) return { x, z, y };
  }
  return { x: span / 2, z: span / 2, y: sampleHeight(world.map, span / 2, span / 2) };
}

// بنختار هدف جديد قريب من البيت وفي الأرض الناشفة
export function pickWanderTarget(world, character, radius = 5) {
  const rnd = character.rnd;
  const span = world.size * world.cell;
  for (let t = 0; t < 30; t++) {
    const ang = rnd() * Math.PI * 2;
    const d = rnd() * radius;
    const x = Math.min(Math.max(character.home.x + Math.cos(ang) * d, 0.5), span - 0.5);
    const z = Math.min(Math.max(character.home.z + Math.sin(ang) * d, 0.5), span - 0.5);
    const y = sampleHeight(world.map, x, z);
    if (y > world.waterLevel + 0.3) return { x, z, y };
  }
  return { x: character.home.x, z: character.home.z, y: character.home.y };
}

// خطوة واحدة نحو الهدف. بترجع true لما توصل.
export function stepCharacter(world, character, dt) {
  if (!character.target) {
    character.target = pickWanderTarget(world, character);
    character.wait = 0;
  }
  if (character.wait > 0) {
    character.wait -= dt;
    return false;
  }
  const dx = character.target.x - character.pos.x;
  const dz = character.target.z - character.pos.z;
  const dist = Math.sqrt(dx * dx + dz * dz);
  const move = character.speed * dt;
  if (dist <= move) {
    character.pos.x = character.target.x;
    character.pos.z = character.target.z;
    character.target = null;
    character.wait = 1 + character.rnd() * 3;
    return true;
  }
  character.pos.x += (dx / dist) * move;
  character.pos.z += (dz / dist) * move;
  character.heading = Math.atan2(dx, dz);
  return false;
}

// بناء الشكل بالـTHREE اللي بيجي من بره. بيرجع Group فيه رأس وجسم ورجلين.
export function buildCharacterMesh(THREE, character) {
  const g = new THREE.Group();
  const p = character.palette;
  const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 0.3), mat(p.shirt));
  body.position.y = 0.95;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), mat(p.skin));
  head.position.y = 1.62;
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.235, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    mat(p.hair),
  );
  hair.position.y = 1.66;
  const legGeo = new THREE.BoxGeometry(0.18, 0.6, 0.2);
  const legL = new THREE.Mesh(legGeo, mat(0x2a2a2a));
  legL.position.set(-0.13, 0.3, 0);
  const legR = new THREE.Mesh(legGeo, mat(0x2a2a2a));
  legR.position.set(0.13, 0.3, 0);
  g.add(body, head, hair, legL, legR);
  g.userData = { id: character.id, name: character.name };
  return g;
}
