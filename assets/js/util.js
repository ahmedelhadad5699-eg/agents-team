// أدوات صغيرة مشتركة — عربي: تطبيع، إحصاء، تخزين.

export function normalizeArabic(input) {
  if (!input) return '';
  let s = String(input);
  s = s.replace(/[\u0617-\u061A\u064B-\u0652\u0670\u06D6-\u06ED]/g, ''); // تشكيل
  s = s.replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');
  s = s.replace(/\u0640/g, '');
  s = s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  s = s.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function toArabicDigits(n) {
  return String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

export function uid(prefix = 'x') {
  return prefix + '-' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
}

export function nowIso() {
  return new Date().toISOString();
}

export function timeLabel(ts, locale = 'ar-EG') {
  try {
    return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function dayLabel(ts, locale = 'ar-EG') {
  try {
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

export function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// يحوّل نص بسيط (بدون HTML) لصياغة آمنة: أسطر، قوائم، كود.
export function renderRichText(text) {
  const esc = escapeHtml(text);
  const withCode = esc.replace(/```([\s\S]*?)```/g, (_, code) => `<pre class="code">${code.trim()}</pre>`);
  const lines = withCode.split(/\n/);
  const out = [];
  let list = null;
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    const li = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (li) {
      if (!list) { list = []; }
      list.push(`<li>${inline(li[1])}</li>`);
      continue;
    }
    if (list) { out.push(`<ul>${list.join('')}</ul>`); list = null; }
    if (!line.trim()) { out.push('<div class="gap"></div>'); continue; }
    if (line.startsWith('<pre class="code">')) { out.push(line); continue; }
    out.push(`<p>${inline(line)}</p>`);
  }
  if (list) out.push(`<ul>${list.join('')}</ul>`);
  return out.join('');
}

function inline(s) {
  return s
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|\s)\*(?!\s)(.+?)\*(?=\s|$)/g, '$1<em>$2</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

export function storageGet(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function storageSet(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function byteSize(n) {
  if (!n && n !== 0) return '';
  if (n < 1024) return toArabicDigits(n) + ' بايت';
  if (n < 1024 * 1024) return toArabicDigits((n / 1024).toFixed(1)) + ' ك.ب';
  return toArabicDigits((n / 1024 / 1024).toFixed(1)) + ' م.ب';
}
