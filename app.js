/* الواجهة: الغرفة، خطة الخطوات، المخرجات، الذاكرة، الإشعارات. مفيش نص بيتولّد هنا. */
(function () {
  'use strict';
  var A = window.Agents, R = window.Room;
  var $ = function (s) { return document.querySelector(s); };

  /* توكن مستخدم مدعو: ييجي في اللينك #u=... — بنتحقق منه الأول، ومبنبعتهوش غير لو الحساب مسموح له بالغرفة */
  var MY_BUILD = '20270101e';
  (function () {
    try {
      if (window.APP_BUILD && window.APP_BUILD !== MY_BUILD && !sessionStorage.getItem('mt_ver_reload')) {
        sessionStorage.setItem('mt_ver_reload', '1');
        location.reload();
        return;
      }
      sessionStorage.removeItem('mt_ver_reload');
    } catch (e) {}
  })();
  var RELAY_BASE = A.RELAY;
  var USER_TOKEN = (function () {
    var m = location.hash.match(/u=([A-Za-z0-9\-]+)/);
    if (m) { try { localStorage.setItem('mt_user', m[1]); } catch (e) {} return m[1]; }
    try { return localStorage.getItem('mt_user') || ''; } catch (e) { return ''; }
  })();
  var ME = null;
  function sendUserHeader(tok) {
    if (!tok || !window.fetch) return;
    var _fetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      var url = (typeof input === 'string') ? input : (input && input.url) || '';
      if (url.indexOf('workers.dev') >= 0) {
        init = init || {};
        var h = new Headers(init.headers || {});
        h.set('x-user', tok);
        init.headers = h;
      }
      return _fetch(input, init);
    };
  }
  function leaveAccount() {
    try { localStorage.removeItem('mt_user'); } catch (e) {}
    location.href = location.pathname + location.search;
  }
  function paintIdentity(u) {
    var who = document.querySelector('.who');
    if (!who || !u) return;
    var chip = document.createElement('p');
    chip.className = 'me-chip';
    chip.innerHTML = 'داخل كـ <b>' + String(u.name || '').replace(/[<>&]/g, '') + '</b> · ' +
      (u.canSend ? 'يقدر يبعت' : 'قراءة فقط') +
      ' <button type="button" class="leave">خروج</button>';
    chip.querySelector('.leave').addEventListener('click', leaveAccount);
    who.appendChild(chip);
  }

  /* غرف متعددة: نفس التطبيق، غرفة مستقلة على الريلاي لكل مجموعة */
  /* غرف متعددة: نفس التطبيق، غرفة مستقلة على الريلاي لكل مجموعة */
  var ROOM_LIST = [
    { key:'all',       label:'الكل',            icon:'🏠', prefix:'',           ids:null, group:'mine' },
    { key:'ceo',       label:'الرئيس التنفيذي', icon:'👑', prefix:'/ceo',       ids:['nv-ultra'], group:'mine' },
    { key:'heads',     label:'الرؤساء',         icon:'🧭', prefix:'/h',         ids:['nv-ultra','deepseek','groq-allam','nv-super-vl','or-ultra','glm'], group:'mine' },
    { key:'code',      label:'الكود',           icon:'⌨️', prefix:'/code',      ids:['deepseek','groq-qwen'], group:'dept' },
    { key:'content',   label:'المحتوى',         icon:'✍️', prefix:'/content',   ids:['or-ultra'], group:'dept' },
    { key:'translate', label:'الترجمة',         icon:'🌐', prefix:'/translate', ids:['groq-allam'], group:'dept' },
    { key:'review',    label:'المراجعة',        icon:'🔍', prefix:'/review',    ids:['glm','nv-qwen'], group:'dept' },
    { key:'data',      label:'البيانات',        icon:'📊', prefix:'/data',      ids:['nv-super-vl'], group:'dept' }
  ];
  var ROOMS = {};
  ROOM_LIST.forEach(function (r) { ROOMS[r.key] = r; });
  var roomKey = (function () {
    var m = location.search.match(/[?&]room=([a-z]+)/);
    var k = m ? m[1] : 'all';
    return ROOMS[k] ? k : 'all';
  })();
  var headsMode = roomKey !== 'all';
  if (headsMode && typeof A !== 'undefined') {
    var R0 = ROOMS[roomKey];
    A.HEADS_ONLY = (R0.ids || []).slice();
    A.RELAY = A.RELAY + R0.prefix;
    var keep = A.MEMBERS.filter(function (m) { return R0.ids.indexOf(m.id) >= 0; });
    A.MEMBERS.length = 0;
    Array.prototype.push.apply(A.MEMBERS, keep);
  }
  (function renderTabs() {
    var nav = document.getElementById('tabs');
    if (!nav) return;
    var total = (typeof A !== 'undefined' && A.MEMBERS) ? null : null;
    var mine = ROOM_LIST.filter(function (r) { return r.group === 'mine'; });
    var dept = ROOM_LIST.filter(function (r) { return r.group === 'dept'; });
    function tab(r) {
      var href = r.key === 'all' ? './' : ('./?room=' + r.key);
      var cur = (r.key === roomKey) ? ' aria-current="page"' : '';
      var n = r.ids ? r.ids.length : 24;
      return '<a class="tab" href="' + href + '"' + cur + '><span class="ti">' + r.icon + '</span>' +
             '<span class="tl">' + r.label + '</span><span class="tn">' + num(n) + '</span></a>';
    }
    nav.innerHTML = '<span class="tgroup">غرفتي</span>' + mine.map(tab).join('') +
                    '<span class="tsep" aria-hidden="true"></span>' +
                    '<span class="tgroup">الأقسام</span>' + dept.map(tab).join('');
  })();
  try {
    var q = (location.search || '').toLowerCase();
    var force = q.indexOf('theme=light') >= 0 ? 'light' : (q.indexOf('theme=dark') >= 0 ? 'dark' : '');
    if (force === 'light') document.documentElement.classList.add('light');
    else if (!force && window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) document.documentElement.classList.add('light');
  } catch (e) {}
  /* بلّغ عن مشكلة: بيفتح issue في الريبو وفيه الغرفة وآخر رسالة */
  (function () {
    var nav = document.getElementById('tabs');
    if (!nav || !nav.parentNode) return;
    var a = document.createElement('a');
    a.className = 'report-link';
    a.textContent = 'بلّغ عن مشكلة';
    a.target = '_blank';
    a.rel = 'noopener';
    function build() {
      var label = (ROOMS[roomKey] || {}).label || 'الكل';
      var body = 'الغرفة: ' + label + '\nآخر رسالة: ' + (lastSent || '—') + '\nاللينك: ' + location.href + '\n\nالوصف: ';
      a.href = 'https://github.com/ahmedelhadad5699-eg/mishkat/issues/new?title=' +
        encodeURIComponent('مشكلة في غرفة ' + label) + '&body=' + encodeURIComponent(body);
    }
    build();
    a.addEventListener('click', build);
    nav.parentNode.insertBefore(a, nav);
  })();
  var roomEl = $('#room'), rosterEl = $('#roster'), inputEl = $('#input'), sendBtn = $('#sendBtn');
  var stopBtn = $('#stopBtn'), hintEl = $('#hint'), sheet = $('#sheet'), memberList = $('#memberList');
  var driverDot = $('#driverDot'), driverText = $('#driverText'), modeLine = $('#modeLine');
  var modeToggle = $('#modeToggle'), modeHelp = $('#modeHelp'), planEl = $('#plan'), artsEl = $('#arts');
  var memList = $('#memList'), memForm = $('#memForm'), memInput = $('#memInput'), notifyBtn = $('#notifyBtn');
  var artModal = $('#artModal'), artTitle = $('#artTitle'), artBody = $('#artBody'), artDownload = $('#artDownload');
  var driver = { online:false, last:0 };
  var serverMembers = {};   /* وكيل بمفتاح على الريلاي = بيرد فورًا من غير متصفح */
  var currentPlan = null, seenDone = {}, memory = [];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c];
    });
  }
  function num(n) { try { return Number(n).toLocaleString('ar-EG'); } catch (e) { return String(n); } }
  function fmtTime(ts) { try { return new Date(ts || Date.now()).toLocaleTimeString('ar-EG', { hour:'2-digit', minute:'2-digit' }); } catch (e) { return ''; } }
  var stickBottom = true, scrollQueued = false;
  function nearBottom() { var d = document.documentElement; return (d.scrollHeight - (window.scrollY + window.innerHeight)) < 260; }
  window.addEventListener('scroll', function () { stickBottom = nearBottom(); }, { passive: true });
  function scrollDown(force) {
    if (!force && !stickBottom) return;
    if (scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(function () {
      scrollQueued = false;
      if (!force && !stickBottom) return;
      try { window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }); }
      catch (e) { window.scrollTo(0, document.documentElement.scrollHeight); }
    });
  }

  /* ---------- خطة الخطوات ---------- */
  function stepLabel(s) {
    var m = A.memberById(s.member) || { name:s.member };
    return m.name + ' — ' + s.title;
  }
  function renderPlan() {
    askedIds = {}; repliedIds = {}; jobDone = false;
    var job = R.jobs && R.jobs[0];
    var steps = (job && job.steps && job.steps.length) ? job.steps : (currentPlan ? currentPlan.steps : null);
    if (!steps || !steps.length) { planEl.hidden = true; return; }
    steps.forEach(function (s) { if (s && s.member) askedIds[s.member] = true; });
    var mark = { todo:'○', doing:'●', done:'✓', failed:'✕', skipped:'–' };
    planEl.hidden = false;
    planEl.innerHTML = '<span class="plan-tag">خطة الشغل</span>' + steps.map(function (s, i) {
      var st = s.state || 'todo';
      return '<span class="step ' + st + '"><b>' + (i + 1) + '</b> ' + esc(stepLabel(s)) +
        ' <i>' + (mark[st] || '○') + '</i></span>';
    }).join('<span class="arrow">←</span>');
  }

  /* ---------- المخرجات ---------- */
  function renderArts() {
    var list = (R.artifacts || []).slice(0, 6);
    if (!list.length) { artsEl.hidden = true; return; }
    artsEl.hidden = false;
    artsEl.innerHTML = '<span class="arts-tag">مخرجات جاهزة</span>' + list.map(function (a) {
      return '<button class="art-chip" data-id="' + esc(a.id) + '" type="button">📄 ' + esc(a.title) + '</button>';
    }).join('');
  }
  function openArtifact(id) {
    R.getArtifact(id).then(function (a) {
      if (!a) return;
      artTitle.textContent = a.title;
      artBody.textContent = a.body;
      var blob = new Blob([a.body], { type:'text/plain;charset=utf-8' });
      artDownload.href = URL.createObjectURL(blob);
      artDownload.download = (a.title || 'artifact').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60) + '.md';
      artModal.hidden = false;
    });
  }

  /* ---------- الذاكرة ---------- */
  function renderMemory() {
    if (!memory.length) { memList.innerHTML = '<li class="mem-empty">لسه مفيش حاجة محفوظة.</li>'; return; }
    memList.innerHTML = memory.slice(-20).reverse().map(function (m) {
      return '<li><span>' + esc(m.text) + '</span><button class="mem-del" data-id="' + esc(m.id) + '" type="button">×</button></li>';
    }).join('');
  }
  function refreshMemory() { R.loadMemory().then(function (list) { memory = list; renderMemory(); }).catch(function () {}); }

  /* ---------- رسائل الغرفة ---------- */
  var thinkingEls = {}, thinkingTimer = null, queuedEl = null;
  function clearQueued() { if (queuedEl && queuedEl.parentNode) queuedEl.parentNode.removeChild(queuedEl); queuedEl = null; }
  function removeThinking(id) {
    var el = thinkingEls[id];
    if (el && el.parentNode) el.parentNode.removeChild(el);
    delete thinkingEls[id];
    if (!Object.keys(thinkingEls).length && thinkingTimer) { clearInterval(thinkingTimer); thinkingTimer = null; }
  }
  function clearThinking(id) {
    if (id && thinkingEls[id]) { removeThinking(id); return; }
    Object.keys(thinkingEls).forEach(removeThinking);
  }
  function paintThinking(el) {
    var m = A.memberById(el._member) || { name:el._member || 'وكيل', role:'' };
    var secs = Math.max(0, Math.round((Date.now() - el._t0) / 1000));
    var via = el._via || '';
    var label = via === 'السيرفر' ? 'بيسأل السيرفر…' : 'بيكتب…';
    var extra = secs >= 90 ? ' · بياخد وقت أطول من المتوقع' : '';
    el.innerHTML = '<div class="head">' + avatarFor(m) + '<span class="hcol"><b>' + esc(displayName(m)) + '</b>' +
      '<span class="who-role">' + esc(m.role) + '</span></span>' +
      (via ? '<span class="via">' + esc(via) + '</span>' : '') + '</div>' +
      '<div class="body"><span class="pulse"></span> ' + label +
      ' <small>' + secs + 'ث' + extra + '</small></div>' +
      (secs >= 150 ? '<div class="status"><button class="retry" type="button">إعادة إرسال</button><span class="st fail">لم يرد في الوقت</span></div>' : '');
    var rb = el.querySelector('.retry');
    if (rb) rb.addEventListener('click', function () { if (lastSent) R.send(lastSent); });
  }
  function tickThinking() { Object.keys(thinkingEls).forEach(function (k) { paintThinking(thinkingEls[k]); }); }
  function showQueued(plan) {
    var m = A.memberById(plan && plan.primary);
    clearQueued();
    queuedEl = document.createElement('div');
    queuedEl.className = 'msg sys queued';
    queuedEl.innerHTML = 'الطلب في الطابور — ' + (m ? '<b>' + esc(m.name) + '</b> ' : '') +
      'هيبدأ خلال ٥ دقايق، وبعده الخطوات اللي في الخطة. المتصفح هو اللي بيفتح شات الوكيل ويرجّع رده هنا.';
    roomEl.appendChild(queuedEl);
    scrollDown();
  }
  function showThinking(memberId, site, via) {
    var id = memberId || '_';
    var el = thinkingEls[id];
    if (!el) {
      el = document.createElement('div');
      el.className = 'msg agent thinking';
      el._member = memberId;
      el._t0 = Date.now();
      thinkingEls[id] = el;
      roomEl.appendChild(el);
    }
    el._via = via || site || (R.isServer && R.isServer(memberId) ? 'السيرفر' : '');
    paintThinking(el);
    if (!thinkingTimer) thinkingTimer = setInterval(tickThinking, 1000);
    scrollDown();
  }

  function stepOf(jobId, stepId) {
    var j = (R.jobs || []).filter(function (x) { return x.id === jobId; })[0];
    if (!j || !stepId) return null;
    var s = (j.steps || []).filter(function (x) { return x.id === stepId; })[0];
    if (!s) return null;
    return { index:(j.steps.indexOf(s) + 1), total:j.steps.length };
  }

  function renderEvent(ev) {
    if (ev.type === 'thinking') { clearQueued(); showThinking(ev.member, ev.meta && ev.meta.via, ev.meta && ev.meta.via); return; }
    if (ev.type === 'agent') { clearThinking(ev.member); clearQueued(); }
    if (ev.type === 'done') { clearThinking(); clearQueued(); }

    var el = document.createElement('div');
    if (ev.type === 'user') {
      el.className = 'msg me';
      el.innerHTML = '<div class="body">' + esc(ev.text) + '</div><div class="status"><span>' + fmtTime(ev.ts) + '</span><span class="st ok">اتبعت ✓</span></div>';
    } else if (ev.type === 'agent') {
      var m = A.memberById(ev.member) || { name:ev.member || 'وكيل', role:'', site:'' };
      repliedIds[ev.member] = true;
      var meta = ev.meta || {};
      var st = stepOf(ev.job, ev.step);
      el.className = 'msg agent';
      el.innerHTML = '<div class="head">' + avatarFor(m) + '<span class="hcol"><b>' + esc(displayName(m)) + '</b>' +
        '<span class="who-role">' + esc(m.role) + '</span></span>' +
        (st ? '<span class="stepno">خطوة ' + num(st.index) + '/' + num(st.total) + '</span>' : '') +
        (meta.via ? '<span class="via">' + esc(meta.via) + '</span>' : '') +
        (meta.ms ? '<span>' + Math.round(meta.ms / 100) / 10 + 'ث</span>' : '') +
        '</div><div class="body">' + esc(ev.text) + '</div>' +
        '<div class="status"><span>' + fmtTime(ev.ts) + '</span><span class="st ok">وصل ✓</span></div>';
    } else if (ev.type === 'note') {
      if (ev.text && ev.text.indexOf('محاولة دخول مرفوضة') >= 0) return;
      if (ev.meta && ev.meta.kind === 'fail') { clearThinking(); clearQueued(); }
      el.className = 'msg sys' + (ev.warn || (ev.meta && ev.meta.kind === 'fail') ? ' warn' : '');
      if (ev.meta && ev.meta.kind === 'locked') {
        el.className = 'msg sys warn';
        el.innerHTML = esc(ev.text) + '<div class="status"><button class="retry" type="button">خروج من الحساب</button></div>';
        el.querySelector('.retry').addEventListener('click', leaveAccount);
        roomEl.appendChild(el); scrollDown(); return;
      }
      el.innerHTML = esc(ev.text) + ((ev.meta && ev.meta.retry) ? '<div class="status"><button class="retry" type="button">إعادة إرسال</button></div>' : '');
      var rb = el.querySelector('.retry');
      if (rb) rb.addEventListener('click', function () { if (lastSent) { R.send(lastSent); } });
    } else if (ev.type === 'done') {
      jobDone = true;
      try { renderMembers(); } catch (e) {}
      var line = document.createElement('div');
      line.className = 'done-line';
      line.textContent = 'خلصت الجولة — ' + fmtTime(ev.ts);
      roomEl.appendChild(line);
      scrollDown();
      return;
      el.className = 'msg sys';
      el.innerHTML = 'خلص.';
      notifyIfHidden(ev);
    } else { return; }
    roomEl.appendChild(el);
    scrollDown(ev.type === 'user');
  }

  /* ---------- إشعار الموبايل ---------- */
  var unread = 0;
  var baseTitle = document.title;
  function flashTitle() {
    unread += 1;
    document.title = '(' + unread + ') رد جديد — ' + baseTitle;
  }
  window.addEventListener('focus', function () { unread = 0; document.title = baseTitle; });
  function notifyIfHidden(ev) {
    if (!document.hidden) return;
    flashTitle();
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    var opts = { body:'افتح الغرفة تشوف رد الوكيل.', tag:'team-done', icon:'./assets/icon.svg', dir:'rtl', lang:'ar' };
    if (navigator.serviceWorker && navigator.serviceWorker.ready) {
      navigator.serviceWorker.ready.then(function (reg) { reg.showNotification('فريق أحمد — الرد جاهز', opts); }).catch(function () {
        try { new Notification('فريق أحمد — الرد جاهز', opts); } catch (e) {}
      });
    } else {
      try { new Notification('فريق أحمد — الرد جاهز', opts); } catch (e) {}
    }
  }
  function askNotify() {
    if (!('Notification' in window)) { notifyBtn.textContent = 'المتصفح ده مش بيدعم الإشعارات'; return; }
    Notification.requestPermission().then(function (p) {
      notifyBtn.textContent = p === 'granted' ? 'الإشعارات شغالة ✓' : 'الإشعارات مرفوضة من المتصفح';
    });
  }

  /* ---------- الفريق ---------- */
  function stateOf(m) {
    if (R.mode !== 'bridge') return { ready:true, text:'مفتاح على الريلاي' };
    var base;
    if (m.login === 'out') base = { ready:false, text:'محتاج تسجيل دخول' };
    else if (m.login === 'blocked') base = { ready:false, text:'الموقع رافض المتصفح' };
    else if (m.login === 'verify') base = { ready:false, text:'مسجل دخول — محتاج توثيق هوية' };
    else if (m.login === 'unknown') base = { ready:false, text:'مش عارف حالته' };
    else if (m.login === 'guest') base = { ready:true, text:'شغال كزائر' };
    else if (m.login === 'agent') base = { ready:true, text:'إنستنكت نفسه — أبطأ من الفوريين' };
    else base = { ready:true, text:'متوصل بحسابه' };
    if (!driver.online) { base.waiting = true; base.text += ' · المتصفح مش متوصل'; }
    return base;
  }

  /* ---------- صور الأعضاء (زي واتساب) ---------- */
  function hashHue(id) {
    var h = 0;
    for (var i = 0; i < String(id).length; i++) h = (h * 31 + String(id).charCodeAt(i)) % 360;
    return h;
  }
  function avatarFor(m, big) {
    var id = (m && m.id) || 'x';
    var display = (m && m.persona && m.persona.name) || (m && m.name) || '؟';
    var ch = display.trim().charAt(0);
    var hue = hashHue(id);
    var cls = 'av' + (big ? ' av-lg' : '');
    var img = (window.AVATARS && window.AVATARS[id]) || null;
    if (img) return '<img class="' + cls + ' av-img" src="' + img + '" alt="' + esc(display) + '" loading="lazy" width="' + (big ? 40 : 26) + '" height="' + (big ? 40 : 26) + '">';
    return '<span class="' + cls + '" style="background:hsl(' + hue + ',62%,42%);border-color:hsl(' + hue + ',62%,58%)">' + esc(ch) + '</span>';
  }
  function displayName(m) {
    return (m && m.persona && m.persona.name) ? (m.persona.name + ' · ' + m.name) : ((m && m.name) || '');
  }
  /* مين اتسأل ومين رد: اللي ما ردش يظهر «لم يرد» ومفيش فقاعة باسمه */
  var askedIds = {}, repliedIds = {}, jobDone = false, lastSent = '', sendWatch = null;

  function chipFor(m) {
    var st = stateOf(m);
    var silent = jobDone && askedIds[m.id] && !repliedIds[m.id];
    var label = silent ? 'لم يرد' : esc((m.persona && m.persona.name) || m.name);
    var cls = 'chip' + (st.ready ? '' : ' dim') + (st.server ? ' srv' : '') + (silent ? ' silent' : '');
    return '<div class="' + cls + '"><span class="dot ' + (st.ready && !st.waiting ? 'on' : 'off') + '"></span>' +
      avatarFor(m) + '<span class="nm">' + label + '</span>' + (m.slower ? ' <em class="slow">أبطأ</em>' : '') + ' <small>' + esc(m.role) + '</small></div>';
  }
  function renderRoster() {
    var groups = {}, order = [];
    A.MEMBERS.forEach(function (m) {
      var g = m.group || 'متصفح';
      if (!groups[g]) { groups[g] = []; order.push(g); }
      groups[g].push(m);
    });
    var html = order.map(function (g) {
      return '<span class="grp">' + esc(g) + '</span>' + groups[g].map(chipFor).join('');
    }).join('');
    if (A.SKIPPED && A.SKIPPED.length) {
      html += '<details class="skip"><summary>موديلات اتخطّت (' + A.SKIPPED.length + ')</summary><ul>' +
        A.SKIPPED.map(function (x) { return '<li>' + esc(x.name) + ' — ' + esc(x.why) + '</li>'; }).join('') +
        '</ul></details>';
    }
    rosterEl.innerHTML = html;
  }
  function renderMembers() {
    memberList.innerHTML = A.MEMBERS.map(function (m) {
      var st = stateOf(m);
      return '<li><div><div class="m-name">' + esc(m.name) + '</div>' +
        '<div class="m-role">' + esc(m.role) + ' · ' + esc(m.site) + '</div></div>' +
        '<div class="m-state ' + (st.ready ? 'ready' : 'blocked') + '">' + esc(st.text) + '</div></li>';
    }).join('');
  }

  function setDriver(d) {
    driver = { online: !!(d && d.online), last: (d && d.last) || 0 };
    driverDot.className = 'dot ' + (driver.online ? 'on' : 'off');
    driverText.textContent = driver.online ? 'المتصفح متوصل' : 'بستنى المتصفح';
    if (driver.online) hintEl.hidden = true;
    renderRoster(); renderMembers();
  }
  function showHint(html) { hintEl.innerHTML = html; hintEl.hidden = false; }

  function modeUI() {
    var bridge = R.mode === 'bridge';
    modeToggle.checked = !bridge;
    modeLine.textContent = bridge
      ? 'دلوقتي: كل وكيل بيتكلم من شات موقعه بحسابك — من غير أي مفتاح.'
      : 'دلوقتي: الريلاي بيكلم الوكيل بمفتاح متخزن عنده، من غير ما يعدّي على الصفحة.';
    modeHelp.textContent = bridge
      ? 'لو المتصفح مش متوصل، الطلب بيستنى في الطابور لحد أول دورة، وبيبان في الغرفة إنه مستني.'
      : 'المفاتيح على الريلاي بس.';
    renderRoster(); renderMembers();
  }

  /* أسرع عضو على السيرفر يناسب نوع الطلب — بيتأكد من /health الحيّ */
  var FAST_ORDER = {
    research:['groq','nv-ultra','or-ultra','meta','groq-qwen','openrouter'],
    code:['groq','nv-qwen','or-glm','nv-ultra','groq-qwen'],
    write:['groq','or-glm','groq-allam','nv-ultra','meta'],
    translate:['groq','groq-allam','groq-qwen','nv-ultra'],
    general:['groq','nv-ultra','or-ultra','meta','groq-qwen','holo','openrouter']
  };
  function fastServerFor(plan) {
    var list = FAST_ORDER[plan && plan.capability] || FAST_ORDER.general;
    for (var i = 0; i < list.length; i++) { if (R.isServer(list[i])) return list[i]; }
    var ok = R.serverOk || {};
    for (var k in ok) { if (ok[k]) return k; }
    return null;
  }

  /* ---------- إرسال ---------- */
  var sendBusy = false, sendQueue = [];
  function send() {
    var text = inputEl.value.trim();
    if (!text) return;
    inputEl.value = '';
    inputEl.style.height = 'auto';
    if (sendBusy) {
      sendQueue.push(text);
      var qn = document.createElement('div');
      qn.className = 'msg me queued-msg';
      qn.innerHTML = '<div class="body">' + esc(text) + '</div><div class="status"><span>في الطابور — هيتبعت بعد الرد الحالي</span></div>';
      roomEl.appendChild(qn);
      scrollDown();
      return;
    }
    sendBusy = true;
    lastSent = text;
    stopBtn.hidden = false;
    /* ساعة إنقاذ من أول لحظة: أي استثناء أو طلب معلّق بيرجّع الشريط بعد ٥٠ ثانية */
    var settled = false;
    var finish = function () {
      if (settled) return;
      settled = true;
      stopBtn.hidden = true;
      sendBusy = false;
      if (sendQueue.length) { var nx = sendQueue.shift(); inputEl.value = nx; send(); }
    };
    if (sendWatch) { clearTimeout(sendWatch); sendWatch = null; }
    sendWatch = setTimeout(function () {
      if (settled) return;
      settled = true;
      stopBtn.hidden = true;
      sendBusy = false;
      try { clearThinking(); } catch (e) {}
      var n = document.createElement('div');
      n.className = 'msg sys warn';
      n.innerHTML = 'مفيش رد في ٥٠ ثانية — الطلب لسه معلّق عند مزوّد أو في الطابور.<div class="status"><button class="retry" type="button">إعادة إرسال</button></div>';
      n.querySelector('.retry').addEventListener('click', function () { if (lastSent) { inputEl.value = lastSent; send(); } });
      roomEl.appendChild(n);
      scrollDown();
      if (sendQueue.length) { var nx = sendQueue.shift(); inputEl.value = nx; send(); }
    }, 50000);
    var plan = A.planFor(text);
    /* أول رد سريع: لو أول خطوة على المتصفح، نقدّم خطوة من مزوّد سيرفر متاح
       عشان الرد ييجي في نفس الطلب بدل ما يستنى دورة المتصفح. */
    var fast = fastServerFor(plan);
    if (fast && !(plan.steps[0] && plan.steps[0].member === fast)) {
      plan.steps = [{ id:'s0', member:fast, title:'رد سريع من السيرفر', kind:'work', group:1 }]
        .concat(plan.steps.map(function (st, i) {
          return { id:'s' + (i + 1), member:st.member, title:st.title, kind:st.kind, optional:st.optional, group:(Number(st.group) || 1) + 1 };
        }));
      plan.primary = fast;
      plan.fastFirst = true;
    }
    currentPlan = plan;
    if (R.mode === 'bridge') {
      plan.steps.forEach(function (st) {
        if (!st || !st.member) return;
        showThinking(st.member, '', R.isServer(st.member) ? 'السيرفر' : '');
      });
    }
    var webCount = plan.steps.filter(function (st) { return st && st.member && !R.isServer(st.member); }).length;
    if (R.mode === 'bridge' && webCount) {
      var wnote = document.createElement('div');
      wnote.className = 'msg sys preflight';
      wnote.textContent = num(webCount) + ' من الخطوات على المتصفح — ردهم بيوصل بعد دورة الدرايفر، مش في نفس الطلب.';
      roomEl.appendChild(wnote);
      scrollDown();
    }
    var p = null;
    var head = plan.steps && plan.steps[0] ? plan.steps[0].member : null;
    try {
      /* عضو بمفتاح: /chat مباشرة — من غير طابور ومن غير انتظار درايفر */
      var hasKeyed = (plan.steps || []).some(function (st) { return st && R.isServer(st.member); });
      p = hasKeyed ? R.runDirect(text, plan, 'عضو بمفتاح') : R.send(text, plan);
    } catch (err) {
      finish();
      var en = document.createElement('div');
      en.className = 'msg sys warn';
      en.textContent = 'الإرسال اتكسر: ' + ((err && err.message) ? err.message : 'خطأ غير معروف');
      roomEl.appendChild(en); scrollDown();
    }
    if (p && p.then) p.then(finish).catch(finish);
    if (R.mode === 'bridge' && !driver.online) showHint('المتصفح مش متوصل دلوقتي — أعضاء السيرفر هيردوا فورًا، والباقي هيستنى أول دورة للدرايفر.');
    renderPlan();
  }


  /* ---------- ملفات بأي حجم: IndexedDB + رفع على قطع ---------- */
  var DB = (function () {
    var dbp = null;
    function open() {
      if (dbp) return dbp;
      dbp = new Promise(function (res, rej) {
        var r = indexedDB.open('agents-team', 1);
        r.onupgradeneeded = function () { r.result.createObjectStore('files', { keyPath:'id' }); };
        r.onsuccess = function () { res(r.result); };
        r.onerror = function () { rej(r.error); };
      });
      return dbp;
    }
    return {
      put: function (rec) {
        return open().then(function (db) {
          return new Promise(function (res, rej) {
            var tx = db.transaction('files', 'readwrite');
            tx.objectStore('files').put(rec);
            tx.oncomplete = function () { res(rec.id); };
            tx.onerror = function () { rej(tx.error); };
          });
        });
      },
      get: function (id) {
        return open().then(function (db) {
          return new Promise(function (res, rej) {
            var tx = db.transaction('files', 'readonly');
            var rq = tx.objectStore('files').get(id);
            rq.onsuccess = function () { res(rq.result); };
            rq.onerror = function () { rej(rq.error); };
          });
        });
      }
    };
  })();

  function chunkUpload(file, id) {
    var CHUNK = 48 * 1024;
    var total = Math.max(1, Math.ceil(file.size / CHUNK));
    var seq = Promise.resolve();
    for (var i = 0; i < total; i++) {
      (function (idx) {
        seq = seq.then(function () {
          var slice = file.slice(idx * CHUNK, Math.min(file.size, (idx + 1) * CHUNK));
          return slice.arrayBuffer().then(function (buf) {
            var bytes = new Uint8Array(buf), bin = '';
            for (var k = 0; k < bytes.length; k++) bin += String.fromCharCode(bytes[k]);
            return fetch(A.RELAY + '/q/file', {
              method:'POST', headers:{ 'content-type':'application/json' },
              body: JSON.stringify({ id:id, name:file.name, size:file.size, total:total, index:idx, data:btoa(bin) })
            });
          });
        });
      })(i);
    }
    return seq.then(function () { return { id:id, total:total }; });
  }

  function shareFiles(files) {
    var list = Array.prototype.slice.call(files || []);
    if (!list.length) return;
    list.forEach(function (f) {
      var id = 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      DB.put({ id:id, name:f.name, size:f.size, type:f.type, blob:f }).catch(function () {});
      note('برفع ' + f.name + ' (' + Math.round(f.size / 1024) + ' كيلو)…', 'info');
      chunkUpload(f, id).then(function () {
        return fetch(A.RELAY + '/q/artifact', {
          method:'POST', headers:{ 'content-type':'application/json' },
          body: JSON.stringify({
            title: f.name, kind:'file', member:'ahmed',
            link: A.RELAY + '/q/file?id=' + encodeURIComponent(id),
            body: 'ملف من أحمد · ' + f.size + ' بايت · ' + (f.type || 'نوع غير معروف')
          })
        });
      }).then(function () {
        note('الملف اترفع: ' + f.name, 'info');
        refreshArtifacts();
      }).catch(function (e) {
        note('الرفع فشل: ' + (e && e.message ? e.message : 'مشكلة شبكة'), 'fail');
      });
    });
  }

  function note(text, kind) {
    var el = document.createElement('div');
    el.className = 'msg sys' + (kind === 'fail' ? ' warn' : '');
    el.innerHTML = esc(text);
    roomEl.appendChild(el);
    roomEl.scrollTop = roomEl.scrollHeight;
  }

  function refreshArtifacts() {
    fetch(A.RELAY + '/q/artifact').then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.artifacts) { R.artifacts = j.artifacts; renderArts(); }
    }).catch(function () {});
  }

  function proposeDiff() {
    var text = window.prompt('الصق الـdiff الكامل (unified diff) — هيتحفظ في الغرفة كتعديل مقترح باسمك:');
    if (!text || !text.trim()) return;
    fetch(A.RELAY + '/q/artifact', {
      method:'POST', headers:{ 'content-type':'application/json' },
      body: JSON.stringify({ title:'تعديل مقترح من أحمد', kind:'diff', member:'ahmed', body:text })
    }).then(function () { note('التعديل المقترح اتحفظ في الغرفة.', 'info'); refreshArtifacts(); })
      .catch(function () { note('مش قادر أحفظ التعديل.', 'fail'); });
  }

  function mountTools() {
    var bar = inputEl.parentNode;
    var fileBtn = document.createElement('button');
    fileBtn.type = 'button'; fileBtn.className = 'tool-btn'; fileBtn.title = 'ابعت ملف';
    fileBtn.textContent = '📎';
    var diffBtn = document.createElement('button');
    diffBtn.type = 'button'; diffBtn.className = 'tool-btn'; diffBtn.title = 'اقترح تعديل كود';
    diffBtn.textContent = '±';
    var picker = document.createElement('input');
    picker.type = 'file'; picker.multiple = true; picker.hidden = true;
    fileBtn.addEventListener('click', function () { picker.click(); });
    picker.addEventListener('change', function () { shareFiles(picker.files); picker.value = ''; });
    diffBtn.addEventListener('click', proposeDiff);
    bar.insertBefore(diffBtn, inputEl);
    bar.insertBefore(fileBtn, diffBtn);
    bar.appendChild(picker);
  }
  mountTools();

  sendBtn.addEventListener('click', function (e) { e.preventDefault(); send(); });
  inputEl.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
  inputEl.addEventListener('input', function () { inputEl.style.height = 'auto'; inputEl.style.height = Math.min(inputEl.scrollHeight, 140) + 'px'; });
  stopBtn.addEventListener('click', function () { R.stop(); stopBtn.hidden = true; sendBtn.disabled = false; });

  $('#teamBtn').addEventListener('click', function () { sheet.hidden = false; modeUI(); refreshMemory(); });
  $('#closeSheet').addEventListener('click', function () { sheet.hidden = true; });
  sheet.addEventListener('click', function (e) { if (e.target === sheet) sheet.hidden = true; });
  modeToggle.addEventListener('change', function () {
    R.mode = modeToggle.checked ? 'api' : 'bridge';
    localStorage.setItem('team.mode', R.mode);
    modeUI();
  });
  notifyBtn.addEventListener('click', askNotify);
  artsEl.addEventListener('click', function (e) {
    var b = e.target.closest('.art-chip');
    if (b) openArtifact(b.getAttribute('data-id'));
  });
  $('#artClose').addEventListener('click', function () { artModal.hidden = true; });
  artModal.addEventListener('click', function (e) { if (e.target === artModal) artModal.hidden = true; });
  memForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var t = memInput.value.trim();
    if (!t) return;
    R.addMemory(t).then(function () { memInput.value = ''; refreshMemory(); }).catch(function () {});
  });
  memList.addEventListener('click', function (e) {
    var b = e.target.closest('.mem-del');
    if (b) R.delMemory(b.getAttribute('data-id')).then(refreshMemory).catch(function () {});
  });

  /* ---------- تشغيل ---------- */
  function loadHealth() {
    fetch(A.RELAY + '/health').then(function (r) { return r.json(); }).then(function (j) {
      var p = (j && j.providers) || {};
      Object.keys(p).forEach(function (id) { if (p[id] && p[id].configured) serverMembers[id] = true; });
      renderRoster(); renderMembers();
    }).catch(function () {});
  }

  /* لوحة المفاتيح على الأندرويد: الشريط يفضل فوق الكيبورد (visualViewport) */
  (function () {
    var root = document.documentElement, vv = window.visualViewport;
    function sync() {
      if (!vv) return;
      var kb = Math.round(window.innerHeight - vv.height - (vv.offsetTop || 0));
      if (kb > 60) { root.style.setProperty('--kb', kb + 'px'); document.body.classList.add('kb-open'); }
      else { root.style.setProperty('--kb', '0px'); document.body.classList.remove('kb-open'); }
    }
    if (vv) { vv.addEventListener('resize', sync); vv.addEventListener('scroll', sync); }
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', function(){ setTimeout(sync, 120); });
    sync();
    var input = document.getElementById('input');
    if (input) {
      input.addEventListener('focus', function () {
        setTimeout(function () {
          try { window.scrollTo(0, document.documentElement.scrollHeight); } catch (e) {}
          sync();
        }, 260);
      });
    }
  })();

  var savedMode = localStorage.getItem('team.mode');
  R.init({ mode: savedMode === 'api' ? 'api' : 'bridge' });
  R.onEvent = renderEvent;
  R.onDriver = setDriver;
  R.onState = function (st) { renderPlan(); renderArts(); };
  modeUI();

  /* ---------- رسائل موسى + تفعيل الفريق ---------- */
  var mousaSeen = {};
  function renderMousa(m) {
    if (!m || !m.id || mousaSeen[m.id]) return;
    mousaSeen[m.id] = true;
    var el = document.createElement('div');
    el.className = 'msg agent mousa-msg';
    el.innerHTML = '<div class="head"><span class="hcol"><b>موسى</b><span class="who-role">نائب الرئيس للعمليات والتطوير</span></span><span class="via">تنسيق</span></div>' +
      '<div class="body">' + esc(m.text) + '</div><div class="status"><span>' + fmtTime(m.ts) + '</span><span class="st ok">وصل ✓</span></div>';
    roomEl.appendChild(el);
  }
  function loadMousaFeed() {
    fetch('./mousa-outbox.json?ts=' + Date.now()).then(function (r) { return r.json(); }).then(function (list) {
      (list || []).slice().sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); }).forEach(renderMousa);
    }).catch(function () {});
  }
  loadMousaFeed();
  setInterval(function () { if (!document.hidden) loadMousaFeed(); }, 60000);
  (function () {
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'pill'; btn.textContent = 'فعّل الفريق الآن';
    btn.style.cssText = 'margin:6px 14px;min-height:44px';
    roomEl.parentNode.insertBefore(btn, roomEl);
    btn.addEventListener('click', function () {
      btn.disabled = true; btn.textContent = 'الفريق بيرد…';
      var task = 'انت عضو في فريق مشكاة. موسى نائب الرئيس بيطلب: فكّر وجهّز ردك بنفسك، ورد بسرعة بجملة أو جملتين: حتة واحدة هتنفذها بنفسك النهاردة لتطوير المنصة، وازاي هتتعاون فيها مع رئيس قسمك أو قسم تاني. مخرج واضح لا كلام عام.';
      var heads = ['nv-ultra', 'groq', 'nv-inkling-mini', 'open-free'];
      Promise.all(heads.map(function (id) {
        renderEvent({ type:'thinking', member:id, meta:{ via:'السيرفر' } });
        return fetch(A.RELAY + '/chat', { method:'POST', headers:{ 'content-type':'application/json' },
          body: JSON.stringify({ provider:id, messages:[{ role:'user', content:task }] }) })
          .then(function (r) { return r.json(); })
          .then(function (j) { renderEvent({ type:'agent', member:id, text:(j && j.text) || 'مفيش رد وصل.', ts:Date.now(), meta:{ via:'السيرفر', ms:j && j.ms } }); })
          .catch(function () { renderEvent({ type:'note', warn:true, text:'عضو السيرفر ما ردش دلوقتي.', meta:{ kind:'fail' } }); });
      })).then(function () { btn.disabled = false; btn.textContent = 'فعّل الفريق الآن'; });
    });
  })();

  renderEvent({ type:'note', text:'الغرفة دي فيها وكلاء حقيقيين. كل رد جاي من شات الوكيل نفسه، ومفيش رد بيتولّد هنا.' });
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(function () {});
  }
  /* الهوية: لو فيه توكن دعوة، بنتأكد منه ومن صلاحية الغرفة قبل أي طلب */
  function bootIdentity(done) {
    if (!USER_TOKEN) return done(false);
    fetch(RELAY_BASE + '/q/whoami', { headers:{ 'x-user':USER_TOKEN } })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var u = j && j.user;
        if (!u) {
          /* توكن مش صالح: بنمسحه وبنكمل زائر — من غير ما نطلب من حد يعمل حاجة */
          try { localStorage.removeItem('mt_user'); } catch (e) {}
          USER_TOKEN = '';
          return done(false);
        }
        ME = u;
        var rooms = u.rooms || [];
        var ok = rooms.indexOf('all') >= 0 || rooms.indexOf(roomKey) >= 0;
        if (!ok) {
          var label = (ROOMS[roomKey] || {}).label || roomKey;
          if (inputEl) { inputEl.disabled = true; inputEl.placeholder = 'الغرفة دي مش مسموحة للحساب الحالي'; }
          if (sendBtn) sendBtn.disabled = true;
          var box = document.createElement('div');
          box.className = 'msg sys warn';
          box.innerHTML = 'الحساب اللي فاتح دلوقتي: <b>' + String(u.name || '').replace(/[<>&]/g, '') + '</b> — مش مسموح له يدخل غرفة ' + label + '.<br>' +
            'الغرف المسموحة: ' + (rooms.length ? rooms.join('، ') : 'مفيش') +
            '<div class="status"><button class="retry" type="button">ادخل كزائر</button></div>';
          box.querySelector('.retry').addEventListener('click', leaveAccount);
          roomEl.appendChild(box);
          return done(true);
        }
        sendUserHeader(USER_TOKEN);
        paintIdentity(u);
        done(false);
      })
      .catch(function () { sendUserHeader(USER_TOKEN); done(false); });
  }
  bootIdentity(function (locked) {
    if (locked) return;
    loadHealth();
    R.startPolling(400);
  });
})();
