/* الغرفة: طلب → خطة على أكتر من وكيل → الطابور → الدرايفر (متصفح) → أحداث في الغرفة.
   مفيش أي نص بيتولّد هنا: كل كلام عضو جاي من شات موقعه. */
(function (global) {
  'use strict';
  var A = global.Agents;

  var Room = {
    mode: 'bridge',
    onEvent: null,
    onDriver: null,
    onState: null,
    seq: 0,
    job: null,
    jobs: [],
    artifacts: [],
    memory: [],
    polling: false,
    stopped: false,
    timer: null,

    init: function (opts) {
      if (opts && opts.mode) this.mode = opts.mode;
      this.seq = 0;
      this.loadProviders();
    },

    /* مزوّدو السيرفر المتاحين دلوقتي — عشان أول رد ييجي فورًا */
    serverOk: {},
    loadProviders: function () {
      var self = this;
      return fetch(A.RELAY + '/health').then(function (r) { return r.json(); }).then(function (d) {
        var p = (d && d.providers) || {}, ok = {};
        Object.keys(p).forEach(function (k) { if (p[k] && p[k].configured) ok[k] = true; });
        self.serverOk = ok;
        if (typeof self.onProviders === 'function') self.onProviders(ok);
        return ok;
      }).catch(function () { return {}; });
    },
    isServer: function (id) { return !!this.serverOk[id] || !!(A.nimFor && A.nimFor(id)); },

    emit: function (ev) { if (typeof this.onEvent === 'function') this.onEvent(ev); },
    setDriver: function (d) { if (typeof this.onDriver === 'function') this.onDriver(d || { online:false }); },
    setState: function (st) { if (typeof this.onState === 'function') this.onState(st); },

    stop: function () {
      this.stopped = true;
      if (this.mode === 'api' && this.abort) this.abort.abort();
      if (this.mode === 'bridge' && this.job) {
        fetch(A.RELAY + '/q/cancel', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({ job:this.job }) }).catch(function () {});
      }
      this.emit({ type:'note', text:'وقفت الشغل.', meta:{ kind:'info' } });
    },

    send: function (text, planIn) {
      this.stopped = false;
      this.emit({ type:'user', text:text });
      var plan = planIn || A.planFor(text);
      if (A.HEADS_ONLY) {
        var allowed = A.HEADS_ONLY;
        plan.steps = plan.steps.filter(function (st) { return allowed.indexOf(st.member) >= 0; });
        if (!plan.steps.length) plan.steps = [{ id:'s1', member:plan.primary, title:'يبدأ الشغل', kind:'work', group:1 }];
      }
      if (this.mode === 'api') return this.runApi(text, plan);
      return this.runBridge(text, plan);
    },

    /* ---------- وضع المتصفح ---------- */
    runBridge: function (text, plan) {
      var self = this;
      return fetch(A.RELAY + '/q/send', {
        method:'POST', headers:{'content-type':'application/json'},
        body: JSON.stringify({ text:text, plan:plan })
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) { return { ok:r.ok, status:r.status, j:j }; });
      }).then(function (res) {
        var j = res.j;
        if (!res.ok || !j || !j.job) {
          /* الطابور رفض الطلب (توكن الدرايفر مطلوب) — منسيبش المستخدم معلّق:
             بنسأل مزوّدي السيرفر مباشرة، وده أسرع طريق متاح. */
          return self.runDirect(text, plan, (j && j.error && j.error.message) || ('HTTP ' + res.status));
        }
        self.job = j.job;
        if (typeof j.seq === 'number' && j.seq > self.seq) self.bump(j.seq - 1);
        self.startPolling(700);
        return j;
      }).catch(function (e) {
        self.emit({ type:'note', warn:true, text:'الطلب مخرجش: ' + (e && e.message ? e.message : 'مشكلة في الشبكة'), meta:{ kind:'fail', retry:true } });
      });
    },

    /* رد مباشر من مزوّدي السيرفر — نفس الطلب، من غير طابور */
    runDirect: function (text, plan, why) {
      var self = this;
      var steps = (plan && plan.steps) || [];
      var srv = steps.filter(function (st) { return st && self.isServer(st.member); });
      var web = steps.filter(function (st) { return st && !self.isServer(st.member); });
      if (!srv.length) {
        self.emit({ type:'note', warn:true, text:'مفيش عضو بمفتاح في الخطة دي (' + why + ') — الأعضاء على المتصفح محتاجين دورة الدرايفر.', meta:{ kind:'fail' } });
        return Promise.resolve(null);
      }
      web.forEach(function (st) {
        self.emit({ type:'note', text:'(' + ((A.memberById(st.member) || {}).name || st.member) + ' على المتصفح — محتاج دورة الدرايفر، فمش هيجاوب في الطلب ده.)', meta:{ kind:'info' } });
      });
      var mem = self.memory || [];
      var jobs = srv.map(function (st) {
        var t0 = Date.now();
        self.emit({ type:'thinking', member:st.member, meta:{ via:'السيرفر' } });
        var mm = (A.memberById ? A.memberById(st.member) : null) || { name:st.member, role:'' };
        var sys = (A.systemFor ? A.systemFor(mm, 'direct') : '') || '';
        var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        var killer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 45000) : null;
        return fetch(A.RELAY + '/chat', {
          method:'POST', headers:{'content-type':'application/json'},
          body: JSON.stringify((function () {
            var nim = (A.nimFor && A.nimFor(st.member)) || null;
            var body = { provider: nim ? nim.provider : st.member, system:sys, messages:[{ role:'user', content:text }] };
            if (nim && nim.model) body.model = nim.model;
            return body;
          })()),
          signal: ctl ? ctl.signal : undefined
        }).then(function (r) { if (killer) clearTimeout(killer); return r.json().then(function (j) { return { ok:r.ok, j:j }; }); }).then(function (res) {
          if (res.ok && res.j && res.j.text) {
            self.emit({ type:'agent', member:st.member, text:res.j.text, meta:{ via:'السيرفر', ms:Date.now() - t0 } });
          } else {
            self.emit({ type:'note', warn:true, text:((A.memberById(st.member) || {}).name || st.member) + ': ' + ((res.j && res.j.error && res.j.error.message) || 'مردش'), meta:{ kind:'fail' } });
          }
        }).catch(function (e) {
          if (killer) clearTimeout(killer);
          var msg = (e && e.name === 'AbortError') ? 'المزوّد مردش في ٤٥ ثانية' : (e && e.message ? e.message : 'شبكة');
          self.emit({ type:'note', warn:true, text:((A.memberById(st.member) || {}).name || st.member) + ': ' + msg, meta:{ kind:'fail' } });
        });
      });
      return Promise.all(jobs).then(function () { self.emit({ type:'done', text:'خلص.' }); return null; });
    },

    bump: function (n) { this.seq = Math.max(this.seq, n); },

    startPolling: function (delay) {
      var self = this;
      if (this.polling) return;
      this.polling = true;
      var tick = function () {
        if (typeof document !== 'undefined' && document.hidden) { self.timer = setTimeout(tick, 4000); return; }
        self.poll().catch(function () {}).then(function () {
          self.timer = setTimeout(tick, self.job ? 700 : 2500);
        });
      };
      this.timer = setTimeout(tick, delay || 700);
    },

    poll: function () {
      var self = this;
      var healOnce = function () {
        try {
          if (localStorage.getItem('mt_user') && !sessionStorage.getItem('mt_healed')) {
            localStorage.removeItem('mt_user');
            sessionStorage.setItem('mt_healed', '1');
            self.emit({ type:'note', text:'كان فيه جلسة قديمة مش مسموح لها بالغرفة دي — اتنضفت، وبعيد التحميل كزائر.', meta:{ kind:'route' } });
            setTimeout(function () { location.reload(); }, 700);
            return true;
          }
        } catch (e) {}
        return false;
      };
      return fetch(A.RELAY + '/q/events?since=' + this.seq).catch(function (err) {
        /* الطلب نفسه اتقطع (توكن قديم بيمنع الـCORS): ننضف ونعيد التحميل مرة واحدة */
        if (healOnce()) return { status: 403, json: function () { return { __locked: true }; } };
        throw err;
      }).then(function (r) {
        if (r.status === 403) {
          if (healOnce()) {
            if (self.timer) { clearTimeout(self.timer); self.timer = null; }
            self.polling = false;
            return { __locked:true };
          }
          if (!self.locked) { self.locked = true; self.emit({ type:'note', text:'الغرفة دي مش متاحة للحساب الحالي. جرّب تعيد تحميل الصفحة.', meta:{ kind:'locked' } }); }
          if (self.timer) { clearTimeout(self.timer); self.timer = null; }
          self.polling = false;
          return { __locked:true };
        }
        return r.json();
      }).then(function (j) {
        if (!j || j.__locked) return;
        if (j.driver) self.setDriver(j.driver);
        var evs = j.events || [];
        for (var i = 0; i < evs.length; i++) {
          var ev = evs[i];
          if (ev.job && self.job && ev.job !== self.job && ev.type !== 'agent') { /* من طلب تاني */ }
          self.emit(ev);
          if (ev.type === 'done' && ev.job === self.job) self.job = null;
        }
        if (typeof j.next === 'number' && j.next > self.seq) self.bump(j.next);
        if (Array.isArray(j.jobs)) self.jobs = j.jobs;
        if (Array.isArray(j.artifacts)) self.artifacts = j.artifacts;
        self.setState({ jobs:self.jobs, artifacts:self.artifacts, memoryCount:j.memoryCount || 0 });
      });
    },

    loadMemory: function () {
      return fetch(A.RELAY + '/q/memory').then(function (r) { return r.json(); }).then(function (j) { return j.memory || []; });
    },
    addMemory: function (text) {
      return fetch(A.RELAY + '/q/memory', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({ text:text, source:'user' }) }).then(function (r) { return r.json(); });
    },
    delMemory: function (id) {
      return fetch(A.RELAY + '/q/memory/delete', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({ id:id }) }).then(function (r) { return r.json(); });
    },
    getArtifact: function (id) {
      return fetch(A.RELAY + '/q/artifact?id=' + encodeURIComponent(id)).then(function (r) { return r.json(); }).then(function (j) { return j.artifact; });
    },

    /* ---------- وضع المفاتيح (اختياري) ---------- */
    runApi: function (text, plan) {
      var self = this;
      this.abort = new AbortController();
      var visited = {};
      var depth = 0;
      var chain = (plan.chain || []).slice();
      var memberId = plan.primary;

      function callMember(id, messages) {
        var m = A.memberById(id);
        var t0 = Date.now();
        return fetch(A.RELAY + '/chat', {
          method:'POST', headers:{'content-type':'application/json'},
          body: JSON.stringify({ provider:id, system:A.systemFor(m, 'api'), messages:messages, max_tokens:900, temperature:0.6 }),
          signal: self.abort.signal
        }).then(function (r) { return r.json().then(function (j) { return { ok:r.ok, status:r.status, j:j }; }); }).then(function (res) {
          if (!res.ok || (res.j && res.j.error)) {
            var code = (res.j && res.j.error && res.j.error.code) || 'upstream';
            var detail = (res.j && res.j.error && res.j.error.message) || ('HTTP ' + res.status);
            var e = new Error(A.errText(code, detail)); e.code = code; throw e;
          }
          return { text:res.j.text, ms:Date.now() - t0, model:res.j.model };
        });
      }

      function step(id, messages, stepId) {
        if (self.stopped) return Promise.resolve();
        if (!id) { self.emit({ type:'note', warn:true, text:'مفيش وكيل فاضي للشغل ده.', meta:{ kind:'fail' } }); return Promise.resolve(); }
        visited[id] = true;
        var m = A.memberById(id);
        return callMember(id, messages).then(function (out) {
          var proto = A.parseProtocol(out.text);
          if (proto && proto.type === 'ask' && depth < 2 && !visited[proto.to]) {
            depth++;
            var asked = A.memberById(proto.to);
            if (!asked) return finish(out, stepId);
            self.emit({ type:'note', text:m.name + ' سأل ' + asked.name + ': ' + proto.q, meta:{ kind:'ask' } });
            return callMember(proto.to, [{ role:'user', content:proto.q }]).then(function (ans) {
              self.emit({ type:'agent', member:proto.to, text:ans.text, meta:{ via:asked.site, ms:ans.ms, asked:true } });
              return step(id, messages.concat([
                { role:'assistant', content:out.text },
                { role:'user', content:'رد ' + asked.name + ' عليك:\n' + ans.text + '\nكمّل وادّي أحمد الجواب النهائي.' }
              ]), stepId);
            }).catch(function (e) {
              self.emit({ type:'note', warn:true, text:asked.name + ' مش قادر يرد: ' + e.message, meta:{ kind:'fail' } });
              return finish(out, stepId);
            });
          }
          if (proto && proto.type === 'handoff' && !visited[proto.to]) {
            var to = A.memberById(proto.to);
            if (to) {
              self.emit({ type:'note', text:m.name + ' حوّل الشغل لـ ' + to.name + (proto.why ? ' — ' + proto.why : ''), meta:{ kind:'ask' } });
              return step(proto.to, [{ role:'user', content:proto.subjob || messages[0].content }], stepId);
            }
          }
          return finish(out, stepId);
        }).catch(function (e) {
          self.emit({ type:'note', warn:true, text:m.name + ' مش قادر يرد: ' + e.message, meta:{ kind:'fail' } });
          var next = chain.filter(function (x) { return !visited[x]; })[0];
          if (next) return step(next, messages, stepId);
          self.emit({ type:'note', warn:true, text:'مفيش وكيل تاني ياخد الشغل ده دلوقتي.', meta:{ kind:'fail' } });
        });
      }

      function finish(out, stepId) {
        self.emit({ type:'agent', member:memberId, step:stepId || null, text:out.text, meta:{ via:A.memberById(memberId).site, ms:out.ms, model:out.model } });
      }

      var p = step(memberId, [{ role:'user', content:text }], plan.steps && plan.steps[0] ? plan.steps[0].id : null);
      if (plan.steps && plan.steps[2]) {
        p = p.then(function () {
          var rev = plan.steps[2].member;
          self.emit({ type:'note', text:'المراجعة عند ' + (A.memberById(rev) || {}).name, meta:{ kind:'route' } });
          return step(rev, [{ role:'user', content:'راجع الجواب ده بسرعة وقلّي لو فيه غلط أو ناقص:\n' + text }], plan.steps[2].id);
        });
      }
      return p;
    }
  };

  global.Room = Room;
})(typeof window !== 'undefined' ? window : globalThis);
