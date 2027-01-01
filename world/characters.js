// مشكاة — الشخصيات اللي بتتحرك في العالم (اللي غير البنت). منطق نقي من غير THREE.
// الرسم والأسماء فوق الراس والكلام بتاعهم في cast.js.

import { mulberry32, hashSeed } from './noise.js';
import { sampleHeight } from './generators.js';

export const CHARACTER_PALETTE = Object.freeze([
  { shirt: '#3d7fd9', skin: '#e0ac7e', hair: '#2a1b12' },
  { shirt: '#e0527a', skin: '#c68a5e', hair: '#141013' },
  { shirt: '#f0b13a', skin: '#f1c9a0', hair: '#7a4a1e' },
  { shirt: '#5bbd72', skin: '#8d5a3b', hair: '#1b1b24' },
]);

export const NPC_NAMES = Object.freeze(['ياسين', 'ليلى', 'عمر', 'سلمى']);
export const NPC_ICONS = Object.freeze(['star', 'moon', 'leaf', 'sun']);

const SPAWN_CLEAR = 7;  // مساحة فاضية حوالين المنصة اللي البنت واقفة عليها

// مكان ناشف ومش جوه البركة ولا المنصة
export function isDryPoint(world, x, z) {
  const span = world.size * world.cell;
  if (x < 1 || z < 1 || x > span - 1 || z > span - 1) return false;
  const h = sampleHeight(world.map, x, z);
  if (h <= world.waterLevel + 0.3) return false;
  const p = world.pond;
  if (Math.hypot(x - p.x, z - p.z) < p.r * 2.0) return false;
  if (Math.hypot(x - world.spawn.x, z - world.spawn.z) < SPAWN_CLEAR) return false;
  return true;
}

export function pickDry(world, rnd, tries = 400) {
  const span = world.size * world.cell;
  for (let t = 0; t < tries; t++) {
    const x = rnd() * span, z = rnd() * span;
    if (isDryPoint(world, x, z)) return { x, y: sampleHeight(world.map, x, z), z };
  }
  // احتياطي: نقطة قريبة من الأشجار أو الحواف، أو أي مكان ناشف
  return { x: world.spawn.x + 12, y: sampleHeight(world.map, world.spawn.x + 12, world.spawn.z), z: world.spawn.z };
}

// أربع شخصيات بمكانها الثابت لكل seed. كل واحدة عندها بيتها وإحداثياتها
export function makeCharacters(world, count = 4) {
  const rnd = mulberry32(hashSeed('cast:' + world.seed));
  const out = [];
  for (let k = 0; k < count; k++) {
    const home = pickDry(world, rnd);
    const palette = CHARACTER_PALETTE[k % CHARACTER_PALETTE.length];
    out.push({
      id: 'npc-' + k,
      name: NPC_NAMES[k % NPC_NAMES.length],
      icon: NPC_ICONS[k % NPC_ICONS.length],
      home: { ...home },
      pos: { x: home.x, y: home.y, z: home.z },
      target: null,
      heading: 0,
      speed: 1.1 + rnd() * 0.5,
      palette,
      rnd: mulberry32(hashSeed('wander:' + world.seed + ':' + k)),
      walking: false,
      wait: rnd() * 2,
    });
  }
  return out;
}

// هدف عشوائي قريب من البيت (ناشف)
export function pickWanderTarget(world, character, radius = 5) {
  for (let t = 0; t < 30; t++) {
    const a = character.rnd() * Math.PI * 2;
    const d = character.rnd() * radius;
    const x = character.home.x + Math.cos(a) * d;
    const z = character.home.z + Math.sin(a) * d;
    if (isDryPoint(world, x, z)) return { x, z, y: sampleHeight(world.map, x, z) };
  }
  return null;
}

// تحريك الشخصية خطوة. بترجع true لما توصل الهدف
export function stepCharacter(world, character, dt) {
  const span = world.size * world.cell;
  if (character.wait > 0) {
    character.wait -= dt;
    character.walking = false;
    return false;
  }
  if (!character.target) {
    character.target = pickWanderTarget(world, character);
    if (!character.target) { character.wait = 1; return false; }
  }
  const tg = character.target;
  const dx = tg.x - character.pos.x, dz = tg.z - character.pos.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.15) {
    character.target = null;
    character.walking = false;
    character.wait = 1.5 + character.rnd() * 3;
    return true;
  }
  const step = Math.min(dist, character.speed * dt);
  character.pos.x = Math.min(Math.max(character.pos.x + (dx / dist) * step, 0), span);
  character.pos.z = Math.min(Math.max(character.pos.z + (dz / dist) * step, 0), span);
  character.pos.y = sampleHeight(world.map, character.pos.x, character.pos.z);
  character.heading = Math.atan2(dx, dz);
  character.walking = true;
  return false;
}
