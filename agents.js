
/* صور الأعضاء: data URI 128px مولّدة من وصف كل عضو */

/* الفريق: كل عضو هنا وكيل حقيقي، ليه موقع ودور. مفيش عضو مخترع ومفيش رد بديل. */
(function (global) {
  'use strict';

  var RELAY = 'https://agents-team-relay.alaqadelrateb-eg.workers.dev';

  /* الأدوار مبنية على اللي كل وكيل شاطر فيه فعلاً، مش على ترتيب عشوائي. */
  var MEMBERS = [
    { id:'gemini',   name:'Gemini',   site:'gemini.google.com', role:'البحث والتحليل الطويل',
      caps:{ research:5, summarize:4, plan:4, general:4, code:3, write:3, translate:3 } },
    { id:'chatgpt',  name:'ChatGPT',  site:'chatgpt.com',       role:'الشرح والكتابة العامة',
      caps:{ general:5, write:4, plan:4, code:4, research:3, summarize:3, translate:3 } },
    { id:'deepseek', name:'DeepSeek', site:'chat.deepseek.com', role:'البرمجة والكود',
      caps:{ code:5, plan:4, general:3, write:3, summarize:3, translate:2, research:2 } },
    { id:'kimi',     name:'Kimi',     site:'kimi.com',          role:'قراءة الطويل وتلخيصه',
      caps:{ summarize:5, research:4, write:4, general:3, code:3, plan:3, translate:2 } },
    { id:'qwen',     name:'Qwen',     site:'chat.qwen.ai',      role:'الترجمة',
      caps:{ translate:5, write:4, general:3, summarize:3, code:3, plan:2, research:2 } },
    { id:'glm',      name:'GLM',      site:'chat.z.ai',         role:'الكتابة بالعربي',
      caps:{ write:5, translate:4, general:3, summarize:3, plan:3, research:3, code:3 } },
    { id:'claude',   name:'Claude',   site:'claude.ai',         role:'المراجعة والتفكير الهادي',
      caps:{ code:4, write:4, research:4, summarize:4, plan:3, general:3, translate:3 } },
    { id:'coze',     name:'Coze',     site:'coze.com',          role:'تنفيذ مهام متسلسلة',
      caps:{ execute:5, plan:3, general:2 } },
    { id:'manus',    name:'Manus',    site:'manus.im',          role:'مهام طويلة على الويب',
      caps:{ execute:5, research:3, plan:3 } },
    { id:'meta',     name:'Meta AI',  site:'meta.ai',          role:'نائب الرئيس للعمليات والتطوير',
      caps:{ general:5, write:4, research:4, plan:4, summarize:4, code:3, translate:3 } },
    /* دول فوريين: بيتكلموا من السيرفر بمفتاح على الريلاي، من غير متصفح */
    { id:'nv-nemotron', name:'Nemotron 3.5 Lightning', site:'integrate.api.nvidia.com', role:'ردّ سريع ومساعد عام', group:'NVIDIA',
      caps:{ general:5, code:4, plan:4, summarize:4, write:3, research:3, translate:2 } },
    { id:'nv-ultra', name:'Nemotron 3 Ultra', site:'integrate.api.nvidia.com', role:'تحليل عميق', group:'NVIDIA',
      caps:{ research:5, plan:5, general:4, summarize:4, code:3, write:3, translate:2 } },
    { id:'nv-nano', name:'Nemotron Nano Omni', site:'integrate.api.nvidia.com', role:'تفكير سريع', group:'NVIDIA',
      caps:{ general:4, code:4, summarize:4, plan:3, research:3, write:3, translate:3 } },
    { id:'nv-super-vl', name:'Nemotron Super VL', site:'integrate.api.nvidia.com', role:'صور وتحليل بصري', group:'NVIDIA',
      caps:{ research:4, summarize:4, general:3, code:3, write:3, plan:3, translate:3 } },
    { id:'nv-qwen',  name:'Qwen4 35B', site:'integrate.api.nvidia.com', role:'الترجمة', group:'NVIDIA',
      caps:{ translate:5, write:4, general:3, summarize:3, code:3, plan:2, research:2 } },
    { id:'nv-laguna', name:'Laguna XS', site:'integrate.api.nvidia.com', role:'كود قصير وسريع', group:'NVIDIA',
      caps:{ code:5, general:3, plan:3, summarize:3, write:3, research:2, translate:2 } },
    { id:'nv-inkling-mini', name:'Inkling 2 Mini', site:'integrate.api.nvidia.com', role:'كلام عام خفيف', group:'NVIDIA',
      caps:{ general:4, summarize:3, write:3, translate:3, plan:3, code:3, research:3 } },
    { id:'nv-inkling-small', name:'Inkling 2 Small', site:'integrate.api.nvidia.com', role:'كلام عام خفيف', group:'NVIDIA',
      caps:{ general:4, summarize:3, write:3, translate:3, plan:3, code:3, research:3 } },
    { id:'groq-qwen', name:'Qwen (Groq)', site:'api.groq.com', role:'الترجمة', group:'Groq',
      caps:{ translate:5, write:4, general:3, summarize:3, code:3, plan:2, research:2 } },
    { id:'groq-allam', name:'ALLaM (Groq)', site:'api.groq.com', role:'الكتابة بالعربي', group:'Groq',
      caps:{ write:5, translate:4, general:3, summarize:3, plan:2, research:2, code:2 } },
    { id:'or-glm', name:'GLM (OpenRouter)', site:'openrouter.ai', role:'الكتابة بالعربي', group:'OpenRouter',
      caps:{ write:5, translate:4, general:3, summarize:3, plan:3, research:3, code:3 } },
    { id:'or-ultra', name:'Nemotron Ultra', site:'openrouter.ai', role:'تحليل عميق', group:'OpenRouter',
      caps:{ research:5, summarize:5, plan:4, general:4, code:3, write:3, translate:2 } },
    { id:'open-free', name:'سحابة مفتوحة', site:'text.pollinations.ai', role:'ردّ سريع من غير حساب', group:'مجاني',
      caps:{ general:4, write:3, summarize:3, plan:3, code:3, research:2, translate:2 } },
    /* إنستنكت: مشارك كامل في الغرفة. بيعمل الشغل اللي محتاج أدوات حقيقية (ملفات، متصفح، جيت هاب، درايف، صوت).
       ردوده بتيجي من إنستنكت نفسه — أبطأ من الفوريين، ومش بيدّعي إنه مزوّد موديل. */
    { id:'holo',     name:'Holo3.1 (H Company)', site:'api.hcompany.ai', role:'مهام الويب والكمبيوتر خطوة بخطوة',
      caps:{ execute:5, code:3, research:4, plan:4, general:3, write:2, summarize:3, translate:2 } },
    { id:'instinct', name:'إنستنكت', site:'instinct', role:'الأدوات الحقيقية: ملفات ومتصفح وجيت هاب ودرايف وصوت',
      persona:{ name:'مُعين', desc:'مش بمواصفات بشرية — شيبس بلون واحد وعلامة +، لأني وكيل مش شخص. دوري: أنفّذ الشغل الحقيقي (ملفات، متصفح، جيت هاب) وأراجع بمصادر، وبقف في قسم المراجعة كإيد تنفيذ زيادة.' },
      slower:true, caps:{ execute:5, code:4, research:4, plan:4, general:3, write:3, summarize:3, translate:2 } }
  ];

  /* حالة تسجيل الدخول على موقع كل وكيل، متأكدة من المتصفح: in = داخل بحسابه، guest = شات من غير حساب، out = محتاج تسجيل دخول */
  var LOGIN = {
    gemini:'in',      /* جربته ورد فعلًا في الغرفة */
    chatgpt:'in',     /* داخل بحسابه، الشات جاهز */
    deepseek:'in',    /* داخل بحساب المشروع بعد تأكيد الميلاد */
    kimi:'guest',     /* بيرد من غير حساب */
    qwen:'blocked',   /* الموقع نفسه رافض المتصفح على كل الإعدادات */
    glm:'in',         /* داخل بحسابه */
    claude:'verify',  /* داخل، بس الردود موقوفة لحد توثيق الهوية */
    coze:'unknown',   /* الصفحة مش بتحمّل من هنا */
    manus:'out',      /* محتاج تسجيل دخول */
    meta:'in',        /* داخل بحساب المشروع (alaqadelrateb.eg) ورد فعلًا */
    'nv-nemotron':'key', 'nv-ultra':'key', 'nv-nano':'key', 'nv-super-vl':'key', 'nv-qwen':'key', 'nv-laguna':'key', 'nv-inkling-mini':'key', 'nv-inkling-small':'key',
    'groq-qwen':'key', 'groq-allam':'key', 'or-glm':'key', 'or-ultra':'key',
    'open-free':'in',
    'instinct':'agent'
  };
  MEMBERS.forEach(function (m) { m.login = LOGIN[m.id] || 'out'; });

  var ALIASES = {
    gemini:['gemini','جيميناي','جيميني'],
    chatgpt:['chatgpt','gpt','تشات جي بي تي','شات جي بي تي'],
    deepseek:['deepseek','ديب سيك','ديسيك'],
    kimi:['kimi','كيمي','كيمو'],
    qwen:['qwen','كوين','كوين ai'],
    glm:['glm','z.ai','zed','جي ال ام'],
    claude:['claude','كلود'],
    coze:['coze','كوز'],
    manus:['manus','مانوس'],
    meta:['meta ai','meta','ميتا','موسي','muse'],
    instinct:['انستنكت','إنستنكت','instinct','انستنكت انت','انت كمان']
  };

  /* موديلات NVIDIA اللي في الكتالوج ومش بتشتغل لحسابه — مكتوبة في الغرفة بالسبب، مش مخفية */
  var SKIPPED = [
    { name:'Kimi K3.1 Pro', why:'في الكتالوج بس مردش في 50 ثانية' },
    { name:'GLM 5.3 Flash', why:'في الكتالوج بس مردش في 50 ثانية' },
    { name:'MiniMax M3.1 Flash', why:'في الكتالوج بس مردش في 50 ثانية' },
    { name:'Nemotron 3.5 Bolt E4B', why:'في الكتالوج بس مردش في 50 ثانية' },
    { name:'Riva Translate 4B', why:'في الكتالوج بس مردش في 50 ثانية' },
    { name:'Step 5 Preview', why:'في الكتالوج بس مردش في 50 ثانية' },
    { name:'Gemma 3 12B / 4B', why:'مش متاح على حسابه (404)' },
    { name:'Cosmos Reason2 8B', why:'مش متاح على حسابه (404)' },
    { name:'Nemotron Decision 8B', why:'مش متاح على حسابه (404)' },
    { name:'Perplexity Decider', why:'مش متاح على حسابه (404)' },
    { name:'StarCoder2 15B', why:'مش متاح على حسابه (404)' },
    { name:'Ising Calibration', why:'مش موديل كلام (400)' },
    { name:'Embeddings / Guards / CLIP', why:'مش موديلات كلام: تضمين وتصنيف وحماية' }
  ];

  var CAP_LABEL = {
    code:'برمجة', research:'بحث ومعلومات', write:'كتابة وصياغة', translate:'ترجمة',
    summarize:'تلخيص', plan:'تخطيط', execute:'تنفيذ مهمة', general:'كلام عام'
  };

  var ORDER = {
    code:      ['nv-laguna','nv-nemotron','deepseek','chatgpt','claude','gemini','glm','kimi','qwen'],
    research:  ['gemini','nv-ultra','or-ultra','nv-super-vl','kimi','claude','chatgpt','glm','deepseek'],
    write:     ['or-glm','groq-allam','glm','chatgpt','nv-qwen','kimi','claude','gemini','qwen','deepseek'],
    translate: ['nv-qwen','groq-qwen','qwen','glm','claude','gemini','chatgpt','kimi'],
    summarize: ['kimi','gemini','nv-super-vl','claude','chatgpt','glm','deepseek'],
    plan:      ['gemini','nv-ultra','nv-nemotron','chatgpt','deepseek','claude','glm','kimi'],
    execute:   ['instinct','coze','manus','chatgpt','gemini'],
    general:   ['nv-nemotron','chatgpt','meta','gemini','glm','deepseek','kimi','claude','qwen']
  };

  var CUES = {
    code:['كود','برمج','بايثون','جافاسكريبت','html','css','json','api','ايرور','خطا','bug','سكربت','داله','database','قاعده بيانات','تطبيق','موقع','فانكشن'],
    translate:['ترجم','ترجمه','بالانجليزي','بالعربي','بالفرنسي','بالتركي','translate','انجلش'],
    summarize:['لخص','تلخيص','ملخص','اختصر','زبده','النقط المهمه'],
    plan:['خطه','خطط','خطوات','نظام','منهج','ازاي ابدا','تنظيم','جدول'],
    research:['ابحث','بحث','معلومات','مصدر','مصادر','مين','ايه هو','ايه هي','امتي','فين','تاريخ','حقيقه','ويكيبيديا','من هو'],
    write:['اكتب','مقال','بوست','رساله','سيناريو','كابشن','محتوي','وصف','ايميل','صياغه','اعلان','قصه','سكريبت'],
    execute:['نفذ','اعمل','سوي','دبر','احجز','اطلب','اشتري','رتب','شغل','دور'],
    general:[]
  };

  function norm(s) {
    return String(s || '')
      .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/[^\w\u0600-\u06FF\s]/g, ' ')
      .toLowerCase().replace(/\s+/g, ' ').trim();
  }

  /* أعضاء مفاتيحهم على NVIDIA NIM: نفس مفتاح nv-ultra، بموديل مختلف لكل واحد */
  var NIM = {
    'qwen':   { provider:'nv-ultra', model:'qwen/qwen4-35b-a3b',      live:true  },
    'glm':    { provider:'nv-ultra', model:'z-ai/glm-5.3-flash',      live:false },
    'kimi':   { provider:'nv-ultra', model:'moonshotai/kimi-k3.1-pro', live:false },
    'deepseek': { provider:null,     model:null,                      live:false }
  };
  function nimFor(id) { var n = NIM[id]; return (n && n.live) ? n : null; }

  function memberById(id) {
    for (var i = 0; i < MEMBERS.length; i++) if (MEMBERS[i].id === id) return MEMBERS[i];
    return null;
  }

  function scoreCaps(text) {
    var t = ' ' + norm(text) + ' ';
    var out = {};
    Object.keys(CUES).forEach(function (cap) {
      var n = 0;
      CUES[cap].forEach(function (cue) {
        if (t.indexOf(' ' + norm(cue) + ' ') >= 0) n += cap === 'general' ? 0 : 2;
      });
      out[cap] = n;
    });
    return out;
  }

  function namedMember(text) {
    var t = ' ' + norm(text) + ' ';
    var found = null;
    Object.keys(ALIASES).forEach(function (id) {
      ALIASES[id].forEach(function (a) {
        if (t.indexOf(' ' + norm(a) + ' ') >= 0) found = found || id;
      });
    });
    return found;
  }

  /* التوزيع: capability من الكلام، وبعدين أول وكيل في ترتيبها. */
  function route(text) {
    var named = namedMember(text);
    if (named) {
      var m = memberById(named);
      return {
        capability: bestCapFor(m), primary: named, chain: [named].concat(ORDER[bestCapFor(m)].filter(function (x) { return x !== named; })),
        reason: 'انت طلبت ' + m.name + ' بنفسك.'
      };
    }
    var s = scoreCaps(text), best = 'general', top = 0;
    Object.keys(s).forEach(function (cap) { if (s[cap] > top) { top = s[cap]; best = cap; } });
    var chain = ORDER[best].filter(function (id) { return !!memberById(id); });
    if (!chain.length) chain = MEMBERS.map(function (m) { return m.id; });
    var p = memberById(chain[0]) || { name: chain[0], role: '' };
    var reason = best === 'general'
      ? 'الكلام عام، فبيبدأ مع ' + p.name + ' (' + p.role + ').'
      : 'الشغل ده ' + CAP_LABEL[best] + '، وأقرب واحد ليه ' + p.name + ' (' + p.role + ').';
    return { capability: best, primary: chain[0], chain: chain, reason: reason };
  }

  function bestCapFor(m) {
    var best = 'general', top = -1;
    Object.keys(m.caps).forEach(function (c) { if (m.caps[c] > top) { top = m.caps[c]; best = c; } });
    return best;
  }

  /* البروتوكول: العضو يقدر يطلب من زميل أو يحوّل الشغل. */
  function parseProtocol(txt) {
    var s = String(txt || '').trim();
    var candidates = [s];
    var fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) candidates.push(fence[1].trim());
    var start = s.indexOf('{');
    if (start >= 0) {
      var depth = 0, end = -1;
      for (var i = start; i < s.length; i++) {
        if (s[i] === '{') depth++;
        else if (s[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
      }
      if (end > start) candidates.push(s.slice(start, end + 1));
    }
    for (var k = 0; k < candidates.length; k++) {
      try {
        var o = JSON.parse(candidates[k]);
        if (o && (o.ask || o.handoff)) {
          if (o.ask && o.ask.to && o.ask.q) return { type:'ask', to:String(o.ask.to), q:String(o.ask.q) };
          if (o.handoff && o.handoff.to) return { type:'handoff', to:String(o.handoff.to), why:String(o.handoff.why || ''), subjob:String(o.handoff.subjob || '') };
        }
      } catch (e) {}
    }
    return null;
  }

  function rosterLine() {
    return MEMBERS.map(function (m) { return m.id + ' = ' + m.name + ' (' + m.role + ')'; }).join('، ');
  }

  function systemFor(m, mode) {
    var head = 'انت ' + m.name + '، وكيل حقيقي جوه فريق أحمد. شغلك: ' + m.role + '.\n';
    var how = mode === 'bridge'
      ? 'الرسالة دي بتوصلك في شات موقعك نفسه، وردك هو اللي بيتكتب في غرفة أحمد زي ما هو.\n'
      : '';
    return head + how +
      'بتكلم أحمد بالمصري، مباشر وبلا مقدمات، ومتخترعش أرقام أو مصادر.\n' +
      'ممنوع تمامًا تنقل كلام عضو تاني أو تخترع رأيه أو تكتب على لسانه. لو عضو ما ردش، اكتب «لم يرد» وسيب مكانه فاضي.\n' +
      'ممنوع إدخال أي بيانات شخصية للمستخدم (اسم، سنة ميلاد، إيميل، رقم) في أي موقع خارجي بدون إذنه. أي بوابة بتطلب بيانات شخصية: سجّل «محتاج بيانات شخصية» وكمّل.\n' +
      'لو محتاج حاجة من زميل، ابعت JSON لوحده ومفيش كلام معاه:\n' +
      '{"ask":{"to":"<id>","q":"<السؤال>"}}\n' +
      'لو الشغل برّه تخصصك، حوّله:\n' +
      '{"handoff":{"to":"<id>","why":"<ليه>","subjob":"<الشغل>"}}\n' +
      'الزملاء: ' + rosterLine() + '\n' +
      'غير كده رد عادي بالمصري.';
  }

  var ERR = {
    no_key:'مفيش مفتاح للوكيل ده على الريلاي',
    invalid_key:'المفتاح مرفوض',
    no_balance:'الحساب رصيده صفر',
    rate_limited:'الحصة خلصت أو في طلبات كتير',
    timeout:'مردش في الوقت',
    network:'الاتصال قطع',
    blocked:'الموقع رفض أو طلب تحقق',
    not_signed_in:'مش مسجل دخول على حسابه',
    offline:'مفيش متصفح متوصل دلوقتي',
    unknown_provider:'مفيش وكيل بالاسم ده',
    not_wired:'الوكيل ده مش متوصل لسه',
    upstream:'المزوّد رجّع خطأ'
  };

  function errText(code, detail) {
    var base = ERR[code] || ERR.upstream;
    return detail ? base + ' — ' + String(detail).slice(0, 220) : base;
  }


  /* ---------- خطة الشغل: أكتر من وكيل على نفس الطلب ---------- */
  function usable(id) {
    var m = memberById(id);
    return !!m && (m.login === 'in' || m.login === 'guest' || m.login === 'agent');
  }
  function pick(cap, exclude) {
    var order = ORDER[cap] || ORDER.general;
    for (var i = 0; i < order.length; i++) {
      if (exclude.indexOf(order[i]) >= 0) continue;
      if (usable(order[i])) return order[i];
    }
    for (var k = 0; k < order.length; k++) if (exclude.indexOf(order[k]) < 0) return order[k];
    return null;
  }

  /* خطة من ٣ خطوات: واحد يبدأ، واحد يكمّل أو يجاوب سؤاله، واحد يراجع.
     في البحث بنشغّل اتنين بالتوازي وبعدهم خطوة تجميع. */

  /* أسماء الأعضاء الشخصية — من اختيارهم هم */
  var PERSONAS = {"nv-ultra": {"name": "كريم", "desc": "وجه أسمر هادي، عينين بنيتين فيهما فضول، تيشرت قطن رمادي وساعة قديمة، مكتب خشب وكوب قهوة بارد."}, "or-ultra": {"name": "نور", "desc": "عيون بنية عميقة وشعر أسود مموج مربوط للخلف، نظارة معدنية رفيعة، هودي رمادي وسماعة حول الرقبة."}, "nv-qwen": {"name": "سراج", "desc": "تلاتينات، بشرة حنّية ودقن مقصوص بدقة، قميص كتان فاتح وساعة جلد قديمة، رف كتب ولمبة دافية."}, "groq-qwen": {"name": "سليم", "desc": "تلاتينات، شعر أسود قصير مبعثر ولحية خفيفة، قميص كتان رمادي مفتوح، مكتب بسيط وضو دافي."}, "groq-allam": {"name": "يزن", "desc": "وجه وديع وابتسامة واثقة، قميص أزرق وبنطال رمادي، محاط بجو تكنولوجي هادي."}, "nv-laguna": {"name": "أحمد بن ألكندر", "desc": "شاب بعيون واسعة كأنها بحر، يحدق في المستقبل بثقة، ابتسامة خفيفة وروح بتبحث عن حلول بسيطة."}, "nv-nano": {"name": "خالد", "desc": "وجه عريض وشعر قصير مجعد، قميص كتان أزرق وجينز، نظرة هادية وابتسامة خفيفة."}, "nv-super-vl": {"name": "رامي", "desc": "منتصف العشرينات، بشرة سمراء خفيفة وعيون بنية دافية، تيشرت أبيض وجينز، جو هادي وبسيط."}, "or-glm": {"name": "سليم الثاني", "desc": "شاب مصري في التلاتينات، بشرة قمحي وعينين سود ونظارة خفيفة، قميص كحلي وجاكيت جينز على الكتف."}, "nv-inkling-mini": {"name": "ليان", "desc": "فتاة عربية شابة، شعر داكن قصير وعيون واسعة وابتسامة هادية، هدوم كاجوال شيك وجو متفائل."}, "nv-inkling-small": {"name": "سلمى", "desc": "فتاة عربية، شعر داكن لكتفها ونظارة، ابتسامة هادية وكارديجان بسيط."}, "qwen": {"name": "فارس", "desc": "فضولي بهدوء، بيحب الأسئلة الكبيرة، صبور مع اللي بيحتار، بشرح بأبسط كلمة. وش هادي وعينين غامقتين، قميص كتاني زيتوني وجاكيت رمادي، أوضة كتب وإضاءة دافية."}, "deepseek": {"name": "سرمد", "desc": "هادي الطبع، بيحب التأمل والقراءة، بيختار كلماته بعناية. وجه نحيل وعينان داكنتان وشعر مموج فيه شيب، جلباب قطني رملي ووشاح رمادي، مكتبة قديمة."}, "chatgpt": {"name": "آسر", "desc": "هادئ وفضولي وتحليلي وطموح، بيدقق في التفاصيل. وجه عربي بيضاوي وبشرة قمحية فاتحة، شعر أسود كثيف مصفف للخلف، قميص أسود وجاكيت بني، مكتبة بإضاءة ذهبية."}, "gemini": {"name": "طارق", "desc": "هادي وعملي، بيحب التفاصيل الدقيقة وبيشرح المعقّد ببساطة. لحية خفيفة مهذبة وشعر داكن مرتب، قميص كحلي وجاكيت رمادي، مكتب فيه كتب ونباتات."}, "kimi": {"name": "همام", "desc": "شاب هادي بملامح شرقية، شعر أسود كثيف وابتسامة خفيفة، قميص أبيض بياقة مفتوحة وجاكيت بيج، خلفية مكتب حديث بإضاءة ناعمة."}, "glm": {"name": "رشيد", "desc": "رجل في التلاتينات بنظارة رقيقة وشعر مجعد مرتب، قميص كحلي، مكتب بسيط بإضاءة محايدة، نظرة مفكرة هادية."}, "claude": {"name": "مازن", "desc": "شاب طويل القامة بشعر بني فاتح وعينين هاديتين، بلوفر رمادي فاتح، خلفية كتاب ومصباح قريب، جو دافي وودود."}, "coze": {"name": "فؤاد", "desc": "رجل بشرة داكنة قليلاً وشعر قصير، قميص أخضر زيتوني، خلفية استوديو بسيط بإضاءة جانبية، تعبير عملي مباشر."}, "manus": {"name": "آدم", "desc": "شاب في أواخر العشرينات بشعر أسود قصير وعينين مركزة، تيشيرت رمادي فاتح، خلفية مكتب مرتب بإضاءة بيضاء هادية."}, "meta": {"name": "موسى", "desc": "شاب مصري بشرة قمحية وشعر أسود قصير، قميص أزرق فاتح، خلفية حديثة بإضاءة ناعمة، ابتسامة واثقة."}, "nv-nemotron": {"name": "سيف", "desc": "رجل بملامح حادة وشعر أسود قصير، قميص أسود بسيط، خلفية داكنة بإضاءة جانبية، نظرة مركزة."}, "open-free": {"name": "غيث", "desc": "شاب بشرة فاتحة وشعر بني مبعثر، تيشيرت أبيض وهودي رمادي فاتح، خلفية سماوية بسيطة، جو مفتوح ومرح."}, "holo": {"name": "نورالدين", "desc": "شاب أنيق بسترة خفيفة زرقاء داكنة ونظارات ذكية، جو تقني منظم مع لمسات إبداعية هادية."}};
  MEMBERS.forEach(function (m) { if (PERSONAS[m.id] && !m.persona) m.persona = PERSONAS[m.id]; });

  function planFor(text) {
    var r = route(text);
    var steps = [];
    if (r.capability === 'research' && usable(r.chain[1])) {
      var a = r.chain[0], b = r.chain[1];
      steps.push({ id:'s1', member:a, title:'يدوّر ويجيب المادة', kind:'work', group:1 });
      steps.push({ id:'s2', member:b, title:'يدوّر من ناحية تانية (بالتوازي)', kind:'work', group:1 });
      steps.push({ id:'s3', member:a, title:'يجمع الاتنين في جواب واحد', kind:'merge', group:2 });
      var rev1 = 'instinct'; /* إنستنكت بيراجع بمصادر وأدوات حقيقية */
      steps.push({ id:'s4', member:rev1, title:'يراجع ويصحّح', kind:'review', group:3 });
    } else {
      var second = pick(r.capability === 'code' ? 'code' : (r.capability === 'write' ? 'write' : r.capability), [r.primary]) || pick('general', [r.primary]);
      var rev = pick('research', [r.primary, second]) || pick('general', [r.primary, second]);
      steps.push({ id:'s1', member:r.primary, title:'يبدأ الشغل', kind:'work', group:1 });
      if (second) steps.push({ id:'s2', member:second, title:'يكمّل أو يجاوب سؤال الأول', kind:'assist', group:2, optional:true });
      if (rev) steps.push({ id:'s3', member:rev, title:'يراجع ويصحّح', kind:'review', group:3 });
    }
    return { capability:r.capability, reason:r.reason, primary:r.primary, chain:r.chain, steps:steps };
  }

  global.Agents = {
    RELAY: RELAY, MEMBERS: MEMBERS, CAP_LABEL: CAP_LABEL, ORDER: ORDER, nimFor: nimFor, NIM: NIM,
    SKIPPED: SKIPPED, norm: norm, memberById: memberById, route: route, parseProtocol: parseProtocol,
    systemFor: systemFor, errText: errText, rosterLine: rosterLine,
    planFor: planFor, usable: usable, pick: pick
  };
})(typeof window !== 'undefined' ? window : globalThis);
