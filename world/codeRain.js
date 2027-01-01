// مشكاة — طبقة الكود اللي بتجري في الضلمة أول المقدمة. canvas عادي فوق المشهد، من غير THREE.

const GLYPHS = '01{}()<>;=+-*/#$%&[]ابتثجحخدذرزسشصضطظعغفقكلمنهوي';

export function createCodeRain(canvas) {
  const g = canvas.getContext('2d');
  let w = 0, h = 0, dpr = 1, fs = 16;
  let drops = [];

  function resize() {
    const cw = Math.max(1, canvas.clientWidth), ch = Math.max(1, canvas.clientHeight);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = cw; h = ch;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    fs = Math.max(12, Math.round(cw / 60));
    const cols = Math.ceil(cw / fs);
    drops = Array.from({ length: cols }, () => Math.random() * (ch / fs));
    g.fillStyle = '#03060e';
    g.fillRect(0, 0, w, h);
  }

  // alpha من 0 لـ1: 0 يعني مفيش كود خالص
  function update(alpha) {
    if (alpha <= 0.01) {
      canvas.style.opacity = '0';
      return;
    }
    canvas.style.opacity = String(Math.min(1, alpha));
    g.fillStyle = 'rgba(3, 6, 14, 0.16)';
    g.fillRect(0, 0, w, h);
    g.font = `${fs}px monospace`;
    g.textBaseline = 'top';
    for (let i = 0; i < drops.length; i++) {
      const ch = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
      const bright = Math.random() < 0.06;
      g.fillStyle = bright ? '#e6fff2' : '#5cf0a6';
      g.fillText(ch, i * fs, drops[i] * fs);
      drops[i] += 0.35 + Math.random() * 0.6;
      if (drops[i] * fs > h && Math.random() > 0.975) drops[i] = 0;
    }
  }

  function dispose() {
    canvas.style.opacity = '0';
  }

  return { resize, update, dispose };
}
