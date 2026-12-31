import { storageGet, storageSet, escapeHtml, renderRichText, timeLabel, toArabicDigits, uid } from './util.js?v=7';
import { memberAvailability, isAvailable } from './providers.js?v=7';
import { runJob, resolveMember, OWNER_NAME } from './team.js?v=7';

const K_KEYS = 'team.v1.keys';
const K_SETTINGS = 'team.v1.settings';
const K_ROOM = 'team.v1.room';

const state = {
  registry: null,
  members: [],
  keys: storageGet(K_KEYS, {}),
  settings: Object.assign({ verify: true, speakFinal: false }, storageGet(K_SETTINGS, {})),
  addressed: null,
  running: false,
  lastBoard: null,
  room: storageGet(K_ROOM, [])
};

const el = {
  members: document.getElementById('members'),
  room: document.getElementById('room'),
  input: document.getElementById('input'),
  send: document.getElementById('send'),
  toLine: document.getElementById('to-line'),
  status: document.getElementById('status'),
  settingsBtn: document.getElementById('settings-btn'),
  boardBtn: document.getElementById('board-btn'),
  sheet: document.getElementById('sheet'),
  sheetBody: document.getElementById('sheet-body'),
  sheetTitle: document.getElementById('sheet-title')
};

function envForRun() {
  return {
    fetch: typeof fetch !== 'undefined' ? fetch.bind(window) : null,
    hasSpeech: typeof speechSynthesis !== 'undefined',
    speechSynthesis: typeof speechSynthesis !== 'undefined' ? speechSynthesis : null,
    SpeechSynthesisUtterance: typeof SpeechSynthesisUtterance !== 'undefined' ? SpeechSynthesisUtterance : null,
    onEvent: (evt) => {
      if (evt.type === 'message') {
        renderMessage(evt.message, true);
        state.room.push(evt.message);
        trimRoom();
        saveRoom();
      }
    }
  };
}

function trimRoom() {
  if (state.room.length > 300) state.room = state.room.slice(-300);
}

function saveRoom() {
  storageSet(K_ROOM, state.room);
}

function saveKeys() {
  storageSet(K_KEYS, state.keys);
}

function saveSettings() {
  storageSet(K_SETTINGS, state.settings);
}

// ---------- شريط الأعضاء ----------

function renderMembers() {
  const env = { hasSpeech: typeof speechSynthesis !== 'undefined' };
  const parts = [];
  const allActive = !state.addressed;
  parts.push(
    `<button class="member all ${allActive ? 'active' : ''}" data-member="">الفريق كله</button>`
  );
  for (const m of state.members) {
    const av = memberAvailability(m, state.registry, state.keys, env);
    const active = state.addressed === m.id ? 'active' : '';
    const off = av.available ? '' : 'off';
    parts.push(
      `<button class="member ${active} ${off}" data-member="${m.id}" title="${escapeHtml(m.role)}">
        <span>${m.emoji}</span><span>${escapeHtml(m.name)}</span><span class="dot"></span>
      </button>`
    );
  }
  el.members.innerHTML = parts.join('');
  el.members.querySelectorAll('.member').forEach((b) => {
    b.addEventListener('click', () => {
      const id = b.getAttribute('data-member') || null;
      state.addressed = id || null;
      renderMembers();
      updateToLine();
      el.input.focus();
    });
  });
}

function updateToLine() {
  if (state.addressed) {
    const m = state.members.find((x) => x.id === state.addressed);
    el.toLine.innerHTML = m ? `بتكلم <b>${escapeHtml(m.name)}</b> — ${escapeHtml(m.role)}` : '';
    el.input.placeholder = m ? `اكتب لـ${m.name}…` : 'اكتب طلبك…';
  } else {
    el.toLine.innerHTML = `بتكلم <b>الفريق</b> — المنسّق بيوزّع على اللي شاطر في الشغل`;
    el.input.placeholder = 'اكتب طلبك… المنسّق بيختار مين ينفّذه';
  }
}

// ---------- الغرفة ----------

function memberInfo(id) {
  return state.members.find((m) => m.id === id) || null;
}

function renderWelcome() {
  const wrap = document.createElement('div');
  wrap.className = 'welcome';
  wrap.id = 'welcome';
  wrap.innerHTML = `
    <h1>غرفة فريقك</h1>
    <p>${toArabicDigits(state.members.length)} عضو، كل واحد في تخصصه. اكتب طلبك والمنسّق بيختار مين ينفّذه — والأعضاء بيتكلموا معاك ومع بعض في نفس الغرفة.</p>
    <div class="chips">
      <button class="chip">ابحث عن أهرامات الجيزة واكتبلي ملخص قصير</button>
      <button class="chip">احسب ٢٠٪ من ٣٥٠٠</button>
      <button class="chip">ارسم شعار لمتجر لعب أطفال</button>
    </div>`;
  wrap.querySelectorAll('.chip').forEach((c) => {
    c.addEventListener('click', () => {
      el.input.value = c.textContent.trim();
      el.input.focus();
      autoGrow();
    });
  });
  el.room.appendChild(wrap);
}

function clearWelcome() {
  const w = document.getElementById('welcome');
  if (w) w.remove();
}

const pendingBy = new Map();

function clearPending(memberId) {
  const node = pendingBy.get(memberId);
  if (node && node.parentNode) node.remove();
  pendingBy.delete(memberId);
}

function renderMessage(m, live = false) {
  clearWelcome();

  if (m.kind === 'working') {
    clearPending(m.from);
    const node = document.createElement('div');
    node.className = 'event working';
    node.innerHTML = `<span>${m.meta && m.meta.emoji ? m.meta.emoji : '…'}</span>
      <span class="route-txt"><b>${escapeHtml(m.fromName)}</b> ${escapeHtml(m.text)}</span>
      <span class="typing"><i></i><i></i><i></i></span>`;
    el.room.appendChild(node);
    pendingBy.set(m.from, node);
    scrollDown();
    return;
  }

  if (m.kind === 'route' || m.kind === 'why' || m.kind === 'decision' || m.kind === 'warning') {
    if (m.kind !== 'why') clearPending(m.from);
    const cls = m.kind === 'decision' ? 'decision' : m.kind === 'warning' ? 'warning' : '';
    const needsKey = /مفتاح|الحد المجاني|مش متاح/.test(m.text || '');
    const node = document.createElement('div');
    node.className = 'event ' + cls;
    node.innerHTML = `<span class="k">${m.kind === 'warning' ? '⚠️' : '🧭'}</span>
      <span class="route-txt">${escapeHtml(m.text)}</span>
      ${needsKey ? '<button class="mini-btn" data-open-settings>ضيف مفتاح</button>' : ''}`;
    const btn = node.querySelector('[data-open-settings]');
    if (btn) btn.addEventListener('click', openSettings);
    el.room.appendChild(node);
    scrollDown();
    return;
  }

  if (m.kind === 'ask' || m.kind === 'answer' || m.kind === 'handoff') {
    clearPending(m.from);
    const target = memberInfo(m.to);
    const label = m.kind === 'ask' ? 'بيسأل' : m.kind === 'answer' ? 'رد على' : 'حوّل لـ';
    const node = document.createElement('div');
    node.className = 'event ' + m.kind;
    node.innerHTML = `<span class="k">${m.kind === 'handoff' ? '↪️' : m.kind === 'ask' ? '💬' : '✅'}</span>
      <span class="route-txt"><b>${escapeHtml(m.fromName)}</b> ${label} <b>${escapeHtml(target ? target.name : m.to)}</b>: ${escapeHtml(m.text)}</span>`;
    el.room.appendChild(node);
    scrollDown();
    return;
  }

  if (m.kind === 'final') {
    const node = document.createElement('div');
    node.className = 'final-card';
    node.innerHTML = `<span class="ok">✓</span><span>${escapeHtml(m.text)}</span>`;
    el.room.appendChild(node);
    scrollDown();
    return;
  }

  if (m.kind === 'deliver') {
    clearPending(m.from);
    const member = memberInfo(m.from);
    const node = document.createElement('div');
    node.className = 'msg';
    const tags = [];
    if (m.meta && m.meta.provenance === 'model') tags.push('<span class="tag gen">مولّد</span>');
    if (m.meta && m.meta.provenance === 'source') tags.push('<span class="tag src">من مصدر</span>');
    if (m.meta && m.meta.provenance === 'computed') tags.push('<span class="tag calc">محسوب</span>');
    if (m.meta && m.meta.provenance === 'device') tags.push('<span class="tag">صوت الجهاز</span>');
    if (m.meta && m.meta.revised) tags.push('<span class="tag calc">بعد المراجعة</span>');

    const sources = (m.meta && m.meta.sources) || [];
    const img = m.meta && m.meta.imageUrl
      ? `<img class="gen" src="${escapeHtml(m.meta.imageUrl)}" alt="صورة" loading="lazy" data-gen="1">`
      : '';

    node.innerHTML = `
      <div class="avatar">${member ? member.emoji : '🤖'}</div>
      <div class="bubble">
        <div class="who"><b>${escapeHtml(m.fromName)}</b><span>${timeLabel(m.ts)}</span></div>
        ${renderRichText(m.text || '')}
        ${img}
        ${tags.length ? `<div class="tags">${tags.join('')}</div>` : ''}
        ${sources.length ? `<div class="sources">${sources
          .map((s) => `<a href="${escapeHtml(s.url)}" target="_blank" rel="noopener">${escapeHtml(s.title)}</a>`)
          .join('')}</div>` : ''}
      </div>`;
    el.room.appendChild(node);
    const image = node.querySelector('img[data-gen]');
    if (image) {
      image.addEventListener('load', scrollDown);
      image.addEventListener('error', () => {
        image.replaceWith(
          Object.assign(document.createElement('div'), {
            className: 'event warning',
            innerHTML: '<span>⚠️</span><span class="route-txt">الصورة مجتش من المزوّد. جرّب تاني.</span>'
          })
        );
      });
    }
    scrollDown();
    return;
  }

  if (m.kind === 'user') {
    const node = document.createElement('div');
    node.className = 'msg me';
    node.innerHTML = `
      <div class="avatar">أ</div>
      <div class="bubble">
        <div class="who"><b>${OWNER_NAME}</b><span>${timeLabel(m.ts)}</span></div>
        ${renderRichText(m.text)}
      </div>`;
    el.room.appendChild(node);
    scrollDown();
    return;
  }
}

function scrollDown() {
  requestAnimationFrame(() => {
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
  });
}

function renderRoom() {
  el.room.innerHTML = '';
  if (!state.room.length) {
    renderWelcome();
    return;
  }
  for (const m of state.room) renderMessage(m, false);
  clearPending('__none__');
}

// ---------- الإرسال ----------

function autoGrow() {
  el.input.style.height = 'auto';
  el.input.style.height = Math.min(132, el.input.scrollHeight) + 'px';
}

function detectAddress(text) {
  if (state.addressed) return state.addressed;
  const trimmed = text.trim();
  const at = trimmed.match(/^@([^\s]+)/);
  const ya = trimmed.match(/^(?:يا|لل|لـ)\s*([^\s،,.]+)/);
  const token = at ? at[1] : ya ? ya[1] : null;
  if (!token) return null;
  const m = resolveMember(state.members, token);
  return m ? m.id : null;
}

async function send() {
  if (state.running) return;
  const text = el.input.value.trim();
  if (!text) return;

  const addressed = detectAddress(text);
  el.input.value = '';
  autoGrow();
  setRunning(true);

  const userMsg = { id: uid('m'), ts: new Date().toISOString(), from: 'user', fromName: OWNER_NAME, to: 'room', kind: 'user', text };
  state.room.push(userMsg);
  renderMessage(userMsg, true);
  saveRoom();

  const env = envForRun();
  try {
    const out = await runJob({
      text,
      members: state.members,
      registry: state.registry,
      keys: state.keys,
      env,
      addressed,
      settings: state.settings
    });
    state.lastBoard = out.board;
    storageSet('team.v1.lastBoard', out.board);
    if (!out.ok) {
      setStatus('');
    }
  } catch (err) {
    const msg = {
      id: uid('m'),
      ts: new Date().toISOString(),
      from: 'coordinator',
      fromName: 'المنسّق',
      to: 'room',
      kind: 'warning',
      text: 'حصل خطأ وأنا بوزّع الشغل: ' + (err && err.message ? err.message : String(err))
    };
    renderMessage(msg, true);
    state.room.push(msg);
    saveRoom();
  } finally {
    setRunning(false);
    state.addressed = state.addressed || null;
  }
}

function setRunning(on) {
  state.running = on;
  el.send.disabled = on;
  el.send.textContent = on ? '…' : 'ابعت';
  setStatus(on ? 'الفريق شغّال' : '');
}

function setStatus(t) {
  el.status.textContent = t;
  el.status.style.display = t ? 'inline-flex' : 'none';
}

// ---------- الإعدادات ----------

function openSheet(title, html) {
  el.sheetTitle.textContent = title;
  el.sheetBody.innerHTML = html;
  el.sheet.classList.add('open');
}

function closeSheet() {
  el.sheet.classList.remove('open');
}

function openSettings() {
  const env = { hasSpeech: typeof speechSynthesis !== 'undefined' };
  const rows = state.registry.providers.map((p) => {
    const av = isAvailable(p, state.keys, env);
    const val = state.keys[p.id] ? '••••••••' : '';
    return `
      <div class="row" data-provider="${p.id}">
        <div class="grow">
          <div class="name">${escapeHtml(p.label)}</div>
          <div class="hint">${p.needsKey ? 'محتاج مفتاح' : 'شغّال من غير مفتاح'}</div>
          ${p.needsKey ? `<input class="key-input" type="password" inputmode="text" autocomplete="off" spellcheck="false" data-key="${p.id}" placeholder="${p.keyPage ? 'الصق المفتاح — ' + escapeHtml(p.keyPage) : 'الصق المفتاح'}" value="${val}">` : ''}
        </div>
        <span class="pill ${av ? 'on' : 'off'}">${av ? 'متاح' : 'ناقص'}</span>
      </div>`;
  }).join('');

  const memberRows = state.members
    .map((m) => {
      const av = memberAvailability(m, state.registry, state.keys, env);
      return `<div class="row">
        <div class="grow">
          <div class="name">${m.emoji} ${escapeHtml(m.name)}</div>
          <div class="hint">${escapeHtml(m.role)}</div>
        </div>
        <span class="pill ${av.available ? 'on' : 'off'}">${av.available ? 'شغّال' : 'محتاج مفتاح'}</span>
      </div>`;
    })
    .join('');

  openSheet(
    'الإعدادات',
    `
    <h3>تشغيل</h3>
    <div class="row">
      <div class="grow">
        <div class="name">مراجعة المدقّق</div>
        <div class="hint">يراجع التسليم الطويل ويطلب تصحيح لو فيه غلط</div>
      </div>
      <button class="switch ${state.settings.verify ? 'on' : ''}" data-toggle="verify"></button>
    </div>
    <div class="row">
      <div class="grow">
        <div class="name">يقرا التسليم بصوت</div>
        <div class="hint">صوت الجهاز نفسه — مفيش مزوّد خارجي</div>
      </div>
      <button class="switch ${state.settings.speakFinal ? 'on' : ''}" data-toggle="speakFinal"></button>
    </div>

    <h3>الأعضاء</h3>
    ${memberRows}

    <h3>المفاتيح (اختياري)</h3>
    <div class="hint" style="margin-bottom:8px">التطبيق شغّال من غير أي مفتاح. المفاتيح بتوسّع الأعضاء اللي بيشتغلوا بموديلات أقوى، وبتتخزن في متصفحك انت بس.</div>
    ${rows}

    <button class="ghost-btn" id="clear-keys">امسح المفاتيح من الجهاز</button>
    <button class="ghost-btn danger" id="clear-room">امسح الغرفة</button>
    <div class="foot-note">فريق ${OWNER_NAME} — كل رد هنا جاي من نداء حقيقي لمزوّد شغّال.<br>لو عضو مش قادر، بيقولها في الغرفة وبيحوّل الشغل.</div>
    `
  );

  el.sheetBody.querySelectorAll('[data-toggle]').forEach((b) => {
    b.addEventListener('click', () => {
      const k = b.getAttribute('data-toggle');
      state.settings[k] = !state.settings[k];
      b.classList.toggle('on', state.settings[k]);
      saveSettings();
    });
  });

  el.sheetBody.querySelectorAll('input[data-key]').forEach((inp) => {
    inp.addEventListener('change', () => {
      const id = inp.getAttribute('data-key');
      const v = inp.value.trim();
      if (!v || v.startsWith('•')) return;
      state.keys[id] = v;
      saveKeys();
      renderMembers();
      inp.value = '••••••••';
      inp.blur();
    });
  });

  const clearKeys = el.sheetBody.querySelector('#clear-keys');
  if (clearKeys)
    clearKeys.addEventListener('click', () => {
      state.keys = {};
      saveKeys();
      renderMembers();
      closeSheet();
    });

  const clearRoom = el.sheetBody.querySelector('#clear-room');
  if (clearRoom)
    clearRoom.addEventListener('click', () => {
      state.room = [];
      state.lastBoard = null;
      storageSet('team.v1.lastBoard', null);
      saveRoom();
      renderRoom();
      closeSheet();
    });
}

function openBoard() {
  const b = state.lastBoard || storageGet('team.v1.lastBoard', null);
  if (!b) {
    openSheet('اللوحة', '<div class="board-empty">لسه مفيش شغل. ابعت أول طلب واللوحة هتتملى.</div>');
    return;
  }
  const done = b.done && b.done.length
    ? `<ul class="board-list">${b.done.map((d) => `<li><b>${escapeHtml(d.by)}</b>: ${escapeHtml(d.summary)}</li>`).join('')}</ul>`
    : '<div class="board-empty">لسه مفيش حاجة خلصت.</div>';
  const open = b.open && b.open.length
    ? `<ul class="board-list">${b.open.map((o) => `<li><b>${escapeHtml(o.to)}</b> عليه: ${escapeHtml(o.text)}</li>`).join('')}</ul>`
    : '<div class="board-empty">مفيش حاجة معلّقة.</div>';
  const facts = b.facts && b.facts.length
    ? `<ul class="board-list">${b.facts
        .map((f) => `<li>${escapeHtml(f.text)} ${f.source ? `<a href="${escapeHtml(f.source)}" target="_blank" rel="noopener" style="color:#9fd8ff">المصدر</a>` : ''}</li>`)
        .join('')}</ul>`
    : '<div class="board-empty">مفيش حقائق مسجّلة.</div>';
  openSheet(
    'اللوحة المشتركة',
    `<div class="hint">الطلب: ${escapeHtml(b.job || '')}</div>
     <h3>اتعمل</h3>${done}
     <h3>لسه شغّال</h3>${open}
     <h3>حقائق بمصادرها</h3>${facts}`
  );
}

// ---------- بدء ----------

async function boot() {
  const [provRes, memRes] = await Promise.all([
    fetch('./assets/data/providers.json'),
    fetch('./assets/data/specialists.json')
  ]);
  state.registry = await provRes.json();
  const mem = await memRes.json();
  state.members = mem.members;

  renderMembers();
  updateToLine();
  renderRoom();

  el.send.addEventListener('click', send);
  el.input.addEventListener('input', autoGrow);
  el.input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      send();
    }
  });
  el.settingsBtn.addEventListener('click', openSettings);
  el.boardBtn.addEventListener('click', openBoard);
  document.getElementById('sheet-close').addEventListener('click', closeSheet);
  el.sheet.querySelector('.sheet-bg').addEventListener('click', closeSheet);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSheet();
  });
}

boot().catch((err) => {
  document.getElementById('room').innerHTML =
    `<div class="event warning"><span>⚠️</span><span class="route-txt">التطبيق مش قادر يحمّل ملفاته: ${escapeHtml(
      err && err.message ? err.message : String(err)
    )}</span></div>`;
});
