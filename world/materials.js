// مشكاة — الخامات والشيدرات: السما (ليل ونهار وشمس وسحب ونجوم)، العشب اللي بيتحرك مع الريح،
// الجزيئات (ورق وشرار ويراع)، والعلامات والفقاعات الكلام.

export function hex3(THREE, hex) {
  // ألوان الشيدر بتتكتب كما هي (من غير تحويل) عشان تظهر بنفس الدرجة
  const n = parseInt(hex.slice(1), 16);
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const SKY_FRAG = /* glsl */`
uniform vec3 uTop; uniform vec3 uHorizon;
uniform vec3 uNightTop; uniform vec3 uNightHorizon;
uniform vec3 uSunDir; uniform float uDay; uniform float uTime;
varying vec3 vDir;
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.02; a *= 0.5; } return v; }
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -0.2, 1.0);
  vec3 day = mix(uHorizon, uTop, smoothstep(0.0, 0.55, h));
  vec3 night = mix(uNightHorizon, uNightTop, smoothstep(0.0, 0.55, h));
  vec3 col = mix(night, day, uDay);
  float s = max(dot(d, normalize(uSunDir)), 0.0);
  float disc = smoothstep(0.9990, 0.9996, s);
  float halo = pow(s, 10.0) * 0.55;
  col += vec3(1.0, 0.93, 0.72) * (disc * 1.3 + halo) * uDay;
  if (d.y > 0.0) {
    vec3 q = vec3(d.x / (d.y + 0.18), 0.0, d.z / (d.y + 0.18)) * 3.0 + vec3(uTime * 0.012, 0.0, 0.0);
    float c = fbm(q * 1.3);
    float cl = smoothstep(0.57, 0.76, c) * smoothstep(0.0, 0.3, d.y);
    col = mix(col, vec3(1.0, 0.99, 0.97), cl * 0.7 * uDay);
  }
  vec3 sd = floor(d * 170.0);
  float hs = hash(sd);
  float st = step(0.9968, hs);
  float tw = 0.65 + 0.35 * sin(uTime * 2.5 + hs * 60.0);
  col += vec3(0.85, 0.92, 1.0) * st * tw * (1.0 - uDay) * smoothstep(0.0, 0.25, d.y);
  gl_FragColor = vec4(col, 1.0);
}`;

export function makeSkyMaterial(THREE) {
  const uniforms = {
    uTop: { value: hex3(THREE, '#3f9bf0') },
    uHorizon: { value: hex3(THREE, '#cdeeff') },
    uNightTop: { value: hex3(THREE, '#03050d') },
    uNightHorizon: { value: hex3(THREE, '#0d1836') },
    uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.5).normalize() },
    uDay: { value: 0 },
    uTime: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  return mat;
}

// العشب: مادة Lambert عادية، بس بنزود حركة الريح على الرأس
export function makeGrassMaterial(THREE) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  mat.userData.uTime = { value: 0 };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = mat.userData.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float sway = sin(uTime * 1.7 + instanceMatrix[3].x * 0.6 + instanceMatrix[3].z * 0.45) * 0.22 * position.y;
        transformed.x += sway;
        transformed.z += sway * 0.45;`);
  };
  return mat;
}

// جزيئات: ورق بيقع، وشرار بيطلع، ويراع بالليل. نقطة واحدة فيها النوع واللون
export function makeParticleMaterial(THREE) {
  const uniforms = {
    uTime: { value: 0 }, uPixel: { value: 1 }, uSize: { value: 0.35 }, uNight: { value: 0 }, uAlpha: { value: 1 },
  };
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */`
      attribute vec4 aRand; attribute vec3 aColor; attribute float aKind;
      uniform float uTime; uniform float uPixel; uniform float uSize; uniform float uNight; uniform float uAlpha;
      varying vec3 vColor; varying float vA;
      void main() {
        vec3 p = position;
        if (aKind < 0.5) {
          float hgt = 9.0;
          p.y = mod(p.y - uTime * (0.4 + aRand.x * 0.3), hgt);
          p.x += sin(uTime * (0.7 + aRand.y) + aRand.z * 6.28) * 1.3;
          p.z += cos(uTime * 0.6 + aRand.w * 6.28) * 0.9;
        } else if (aKind < 1.5) {
          p.y = mod(p.y + uTime * (0.9 + aRand.x), 7.0);
          p.x += sin(uTime * 1.3 + aRand.y * 6.28) * 0.25;
        } else {
          p.y = 0.4 + 1.8 * (0.5 + 0.5 * sin(uTime * 0.5 + aRand.w * 6.28));
          p.x += sin(uTime * 0.6 + aRand.y * 6.28) * 0.9;
          p.z += cos(uTime * 0.5 + aRand.z * 6.28) * 0.9;
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float k = aKind < 0.5 ? 1.0 : (aKind < 1.5 ? 0.55 : 0.9);
        gl_PointSize = min(uSize * k * uPixel * (1.0 / max(-mv.z, 0.5)) * 0.3, 40.0);
        vColor = aColor;
        float tw = 0.6 + 0.4 * sin(uTime * (2.0 + aRand.y * 3.0) + aRand.z * 6.28);
        vA = aKind > 1.5 ? uNight * tw : (aKind < 1.5 ? uAlpha : uAlpha * tw);
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vColor; varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d) * vA;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vColor, a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}

// نقطة متوهجة دائرية (للشرار والعصا والتوهج)
export function makeGlowTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function wrapLines(g, text, maxWidth, maxLines) {
  const words = String(text).replace(/\s+/g, ' ').trim().split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (g.measureText(test).width > maxWidth && line) { lines.push(line); line = w; }
    else line = test;
    if (lines.length === maxLines) break;
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

function spriteFrom(THREE, canvas, scaleY) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  const aspect = canvas.width / canvas.height;
  sp.scale.set(scaleY * aspect, scaleY, 1);
  sp.userData.canvas = canvas;
  sp.userData.tex = tex;
  return sp;
}

// اسم الشخصية مع أيقونتها فوق راسها
export function makeLabelSprite(THREE, name, icon, color = '#ffffff') {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.direction = 'rtl';
  g.fillStyle = 'rgba(8,14,24,0.62)';
  roundRect(g, 6, 20, 500, 88, 44);
  g.fill();
  drawIcon(g, icon, 70, 64, 30, color);
  g.fillStyle = '#ffffff';
  g.font = '700 50px "Noto Kufi Arabic", "Noto Naskh Arabic", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(name), 330, 66);
  return spriteFrom(THREE, c, 0.75);
}

// فقاعة كلام فوق البنت أو أي شخصية
export function makeBubbleSprite(THREE, text) {
  const c = document.createElement('canvas');
  c.width = 640; c.height = 300;
  const g = c.getContext('2d');
  g.direction = 'rtl';
  g.font = '600 34px "Noto Kufi Arabic", "Noto Naskh Arabic", sans-serif';
  const lines = wrapLines(g, text, 560, 4);
  const h = 40 + lines.length * 48;
  g.fillStyle = 'rgba(255,255,255,0.95)';
  roundRect(g, 10, 10, 620, h, 28);
  g.fill();
  g.fillStyle = '#17324a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((ln, i) => g.fillText(ln, 320, 34 + i * 48 + 24 - 4));
  return spriteFrom(THREE, c, 1.4);
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function drawIcon(g, kind, x, y, r, color) {
  g.save();
  g.fillStyle = color;
  g.strokeStyle = color;
  g.lineWidth = 6;
  g.beginPath();
  if (kind === 'moon') {
    g.arc(x, y, r, 0.6, Math.PI * 2 - 0.6);
    g.arc(x + r * 0.45, y - r * 0.2, r * 0.85, Math.PI * 2 - 0.9, 0.9, true);
    g.fill();
  } else if (kind === 'sun') {
    g.arc(x, y, r * 0.55, 0, Math.PI * 2); g.fill();
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      g.beginPath(); g.moveTo(x + Math.cos(a) * r * 0.75, y + Math.sin(a) * r * 0.75);
      g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); g.stroke();
    }
  } else if (kind === 'leaf') {
    g.ellipse(x, y, r * 0.5, r, Math.PI / 4, 0, Math.PI * 2); g.fill();
  } else {
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
      const rr = k % 2 ? r * 0.45 : r;
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath(); g.fill();
  }
  g.restore();
}
