// الفريق: غرفة واحدة، لوحة مشتركة، تحويلات بين الأعضاء، ومنسّق بيحل الخلافات.
// كل خطوة هنا نداء حقيقي. لو عضو مش قادر، بيقولها في الغرفة وبيحوّل الشغل.

import { routeJob } from './router.js?v=6';
import {
  ProviderError,
  memberAvailability,
  availability,
  pickProvider,
  callChat,
  callSearch,
  callImage,
  callSpeech,
  callCompute,
  round
} from './providers.js?v=6';
import { uid, nowIso } from './util.js?v=6';

export const LIMITS = { maxDepth: 3, maxSteps: 7, maxAsks: 2, maxVisits: 2 };
export const OWNER_NAME = 'أحمد';

const PROTOCOL = `بروتوكول الغرفة (مهم):
- لو محتاج معلومة من زميل قبل ما تكمّل، ابعت JSON بس بالشكل: {"ask":{"to":"<id>","q":"<سؤالك>"}}
- لو الشغل كله مش تخصصك ولازم زميل يكمله، ابعت JSON بس بالشكل: {"handoff":{"to":"<id>","why":"<ليه>","subjob":"<الشغل>"}}
- غير كده ابعت التسليم النهائي على طول، من غير أي JSON.
- ممنوع تخترع معلومة أو رقم. لو مش عارف، قول مش عارف بصراحة.`;

export function memberList(members) {
  return members
    .filter((m) => m.id !== 'general')
    .map((m) => `${m.name} (${m.id}): ${m.role}`)
    .join('\n');
}

export function systemPromptFor(member, members, board) {
  return `انت ${member.name}، عضو في فريق ${OWNER_NAME} للذكاء الاصطناعي.
دورك: ${member.role}.
بتتكلم مصري بسيط ومباشر. كلامك بيظهر لـ${OWNER_NAME} في غرفة الفريق، فخليه واضح ومختصر من غير مقدمات ولا حشو.
اعمل شغلك انت بس، ومتتكلمش بالنيابة عن زملائك.
${PROTOCOL}
أعضاء الفريق:
${memberList(members)}
اللوحة المشتركة (اللي اتعمل واللي لسه):
${JSON.stringify(board)}`;
}

export function parseProtocol(text) {
  if (!text) return { kind: 'final', text: '' };
  const raw = String(text).trim();
  const candidates = [];
  candidates.push(raw);
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) candidates.push(fenced[1].trim());
  const first = raw.indexOf('{');
  if (first >= 0) {
    let depth = 0;
    for (let i = first; i < raw.length; i++) {
      if (raw[i] === '{') depth++;
      else if (raw[i] === '}') {
        depth--;
        if (depth === 0) {
          candidates.push(raw.slice(first, i + 1));
          break;
        }
      }
    }
  }
  for (const c of candidates) {
    try {
      const obj = JSON.parse(c);
      if (obj && obj.ask && typeof obj.ask === 'object' && obj.ask.to) {
        return { kind: 'ask', to: String(obj.ask.to).trim(), q: String(obj.ask.q || '').trim() };
      }
      if (obj && obj.handoff && typeof obj.handoff === 'object' && obj.handoff.to) {
        return {
          kind: 'handoff',
          to: String(obj.handoff.to).trim(),
          why: String(obj.handoff.why || '').trim(),
          subjob: String(obj.handoff.subjob || '').trim()
        };
      }
      if (obj && typeof obj.ok === 'boolean') {
        return { kind: 'verdict', ok: obj.ok, why: String(obj.why || '').trim() };
      }
    } catch {
      /* جرّب اللي بعده */
    }
  }
  return { kind: 'final', text: raw };
}

export function resolveMember(members, token) {
  if (!token) return null;
  const t = String(token).trim().toLowerCase();
  return (
    members.find((m) => m.id.toLowerCase() === t) ||
    members.find((m) => m.name === token) ||
    members.find((m) => m.name.includes(token)) ||
    members.find((m) => t.includes(m.id.toLowerCase())) ||
    null
  );
}

function emptyBoard(job) {
  return { job, open: [], done: [], facts: [] };
}

function boardForPrompt(board) {
  return {
    المطلوب: board.job,
    اتعمل: board.done.map((d) => d.by + ': ' + d.summary).slice(-4),
    لسه: board.open.map((o) => o.to + ' عليه: ' + o.text).slice(-3),
    حقائق: board.facts.map((f) => f.text + (f.source ? ' (' + f.source + ')' : '')).slice(-4)
  };
}

function trimText(text, n = 2200) {
  const s = String(text || '').trim();
  return s.length > n ? s.slice(0, n) + '\n…' : s;
}


// وصف الصورة: ننضّف الفعل العربي، ولو فيه مزوّد محادثة شغّال نطلب وصف إنجليزي أدق.
export async function buildImagePrompt(text, registry, keys, env = {}) {
  const cleaned = String(text || '')
    .replace(/^\s*(ارسم|ارسملي|ارسم لي|صمم|صمملي|صمم لي|اعمل|اعملي|اعمل لي|حول|خليها)\s*/,'')
    .replace(/\s+/g, ' ')
    .trim() || String(text || '').trim();
  const chatIds = ['groq', 'deepseek', 'qwen', 'kimi', 'glm', 'openrouter', 'nvidia', 'open-cloud'];
  for (const id of chatIds) {
    const p = registry.providers.find((x) => x.id === id);
    if (!p || p.adapter !== 'openai' && p.adapter !== 'gemini') continue;
    if (!availability(p, keys, env).available) continue;
    try {
      const r = await callChat(
        p,
        keys,
        {
          system: 'You write image generation prompts. Reply with ONE short English prompt only, no quotes, no explanation. Describe subject, style, colors, composition.',
          messages: [{ role: 'user', content: cleaned }],
          maxTokens: 90,
          temperature: 0.7
        },
        env
      );
      const line = String(r.text).split('\n').map((x) => x.trim()).filter(Boolean)[0] || '';
      const prompt = line.replace(/^["'`]+|["'`]+$/g, '').slice(0, 400);
      if (prompt.length > 8) return prompt;
    } catch {
      /* جرّب المزوّد اللي بعده أو استخدم الوصف العربي */
    }
  }
  return cleaned;
}

// ---------- تشغيل عضو واحد ----------

async function runMember(member, opts) {
  const { registry, keys, env, board, members } = opts;
  const picked = memberAvailability(member, registry, keys, env);
  if (!picked.available) {
    return { ok: false, unavailable: true, reason: 'محتاج مفتاح شغّال', tried: picked.tried };
  }
  const provider = picked.provider;
  const task = opts.task || '';
  const system = systemPromptFor(member, members, boardForPrompt(board));

  try {
    if (provider.adapter === 'wikipedia') {
      // جرّب كل موسوعة في سلسلة العضو لحد ما نلاقي نتيجة
      let r = null;
      let used = provider;
      for (const id of member.chain) {
        const p = registry.providers.find((x) => x.id === id);
        if (!p || p.adapter !== 'wikipedia') continue;
        const avail = availability(p, keys, env);
        if (!avail.available) continue;
        r = await callSearch(p, opts.query || task, env);
        used = p;
        if (r.results.length) break;
      }
      if (!r || !r.results.length) {
        return { ok: false, empty: true, reason: 'مفيش نتايج في الموسوعة', provider: provider.id };
      }
      const lines = r.results.map((x, i) => `${i + 1}) ${x.title}\n${x.extract}`);
      return {
        ok: true,
        kind: 'text',
        provenance: 'source',
        text: lines.join('\n\n'),
        sources: r.results.map((x) => ({ title: x.title, url: x.url })),
        provider: used.id,
        usedQuery: r.usedQuery || null
      };
    }

    if (provider.adapter === 'local-math') {
      const r = await callCompute(provider, task, env);
      if (!r.ok) return { ok: false, empty: true, reason: r.reason, provider: provider.id, handoffWorthy: true };
      return {
        ok: true,
        kind: 'text',
        provenance: 'computed',
        text: `${(r.display && r.display.expression) || r.expression}\n= ${(r.display && r.display.value) || round(r.value)}\n\n${r.steps.join('\n')}`,
        computed: { expression: r.expression, value: r.value },
        provider: provider.id
      };
    }

    if (provider.adapter === 'pollinations-image') {
      const prompt = await buildImagePrompt(opts.imagePrompt || task, registry, keys, env);
      const r = await callImage(provider, prompt, env);
      return { ok: true, kind: 'image', imageUrl: r.url, text: prompt, provenance: 'generated', provider: provider.id };
    }

    if (provider.adapter === 'webspeech') {
      const r = await callSpeech(provider, opts.speakText || task, env);
      return { ok: true, kind: 'speech', text: opts.speakText || task, spoken: r, provenance: 'device', provider: provider.id };
    }

    // محادثة
    const messages = opts.messages && opts.messages.length
      ? opts.messages
      : [{ role: 'user', content: task }];
    const r = await callChat(provider, keys, { system, messages, maxTokens: opts.maxTokens || 900, temperature: opts.temperature ?? 0.5 }, env);
    return { ok: true, kind: 'text', text: r.text, provenance: 'model', provider: r.provider, model: r.model };
  } catch (err) {
    if (err instanceof ProviderError) {
      const map = {
        auth: 'المفتاح مرفوض',
        quota: 'الحد المجاني خلص',
        rate: 'زحمة على المزوّد',
        network: 'الاتصال قطع',
        server: 'المزوّد وقع',
        empty: 'رد فاضي',
        env: 'مفيش إمكانية هنا'
      };
      return { ok: false, reason: map[err.code] || err.message || 'فشل', code: err.code, provider: provider.id };
    }
    return { ok: false, reason: 'حصل خطأ: ' + (err && err.message ? err.message : String(err)), provider: provider.id };
  }
}

// ---------- المنسّق ----------

export async function runJob(input) {
  const { text, members, registry, keys, env = {}, addressed = null, settings = {} } = input;
  const emit = env.onEvent || (() => {});
  const board = emptyBoard(text);
  const messages = [];
  const visits = {};
  const steps = [];
  const startedAt = Date.now();

  const post = (msg) => {
    const m = { id: uid('m'), ts: nowIso(), ...msg };
    messages.push(m);
    emit({ type: 'message', message: m });
    return m;
  };

  const memberOf = (id) => members.find((m) => m.id === id) || null;

  const route = routeJob(text, members, { addressed });

  // رسالة التوزيع
  post({
    from: 'coordinator',
    fromName: 'المنسّق',
    to: 'room',
    kind: 'route',
    text: route.addressed
      ? route.why[0].text
      : `الشغل ده هيستلمه ${memberOf(route.primary).name}.` + (route.pipeline.length > 1 ? ` وماشي: ${route.pipeline.map((id) => memberOf(id).name).join(' ثم ')}.` : ''),
    meta: { route }
  });
  for (const w of route.why) {
    if (route.addressed && w.id === route.primary) continue;
    post({ from: 'coordinator', fromName: 'المنسّق', to: 'room', kind: 'why', text: w.text });
  }

  let deliverable = null;
  let stepCount = 0;
  let carry = '';

  const finish = (answer, ok = true) => ({
    jobId: uid('job'),
    ok,
    route,
    board,
    messages,
    steps,
    answer,
    elapsedMs: Date.now() - startedAt
  });

  const runOne = async (member, task, opts = {}) => {
    stepCount++;
    visits[member.id] = (visits[member.id] || 0) + 1;
    post({
      from: member.id,
      fromName: member.name,
      to: 'room',
      kind: 'working',
      text: opts.note || 'شغّال على الطلب…',
      meta: { emoji: member.emoji }
    });
    const result = await runMember(member, {
      registry,
      keys,
      env,
      board,
      members,
      task,
      ...opts
    });
    steps.push({ member: member.id, ok: result.ok, provider: result.provider || null, ms: Date.now() - startedAt });
    return result;
  };

  // تنفيذ عضو مع بروتوكول السؤال والتحويل
  const execute = async (member, task, depth, carried) => {
    if (depth > LIMITS.maxDepth || stepCount >= LIMITS.maxSteps) {
      post({
        from: 'coordinator',
        fromName: 'المنسّق',
        to: 'room',
        kind: 'decision',
        text: 'وقفت الشغل هنا: عدد الخطوات وصل الحد، ومش هدوّر في حلقة.'
      });
      return null;
    }

    let convo = [];
    let asks = 0;
    let forced = 0;
    let result = await runOne(member, carried ? task + '\n\nشغل اللي قبلك:\n' + carried : task, {
      messages: convo.length ? convo : undefined
    });

    while (true) {
      if (stepCount > LIMITS.maxSteps) {
        post({
          from: 'coordinator',
          fromName: 'المنسّق',
          to: 'room',
          kind: 'decision',
          text: 'وقفت الشغل: عدد الخطوات زاد عن الحد.'
        });
        return { failed: true, reason: 'الخطوات زادت', member };
      }
      if (!result.ok) {
        if (result.unavailable) {
          post({
            from: member.id,
            fromName: member.name,
            to: 'room',
            kind: 'warning',
            text: 'مش قادر أشتغل دلوقتي: ' + result.reason + '.'
          });
          return { failed: true, reason: result.reason, member };
        }
        post({
          from: member.id,
          fromName: member.name,
          to: 'room',
          kind: 'warning',
          text: 'حاولت ومقدرتش: ' + result.reason + '.'
        });
        return { failed: true, reason: result.reason, member };
      }

      const parsed = parseProtocol(result.text);

      if (parsed.kind === 'ask') {
        const target = resolveMember(members, parsed.to);
        if (!target || target.id === member.id || asks >= LIMITS.maxAsks) {
          if (forced >= 1) {
            post({
              from: 'coordinator',
              fromName: 'المنسّق',
              to: 'room',
              kind: 'decision',
              text: member.name + ' بيلف حول نفس الطلب ومش بيوصل لتسليم، فوقفت الشغل هنا.'
            });
            return { failed: true, reason: 'لف في الأسئلة', member };
          }
          forced++;
          // مش هيقدر يسأل: نكمّل باللي معاه
          convo.push({ role: 'assistant', content: result.text });
          convo.push({ role: 'user', content: 'مش متاح تسأل حد دلوقتي. كمّل باللي عندك، ولو ناقصك حاجة قولها صريحة.' });
          result = await runOne(member, '', { messages: convo, note: 'بيكمّل بعد محاولة سؤال…' });
          continue;
        }
        asks++;
        post({
          from: member.id,
          fromName: member.name,
          to: target.id,
          kind: 'ask',
          text: parsed.q || 'محتاج مساعدة في الطلب ده.'
        });
        const answer = await runOne(target, parsed.q, { note: 'بيرد على ' + member.name + '…' });
        if (!answer.ok) {
          post({
            from: target.id,
            fromName: target.name,
            to: member.id,
            kind: 'warning',
            text: 'مش قادر أرد: ' + answer.reason + '.'
          });
          convo.push({ role: 'assistant', content: result.text });
          convo.push({ role: 'user', content: target.name + ' مش قادر يرد. كمّل انت باللي تعرفه وقول الناقص.' });
        } else {
          const answerText = answer.kind === 'text' ? answer.text : 'عمل حاجة من نوع ' + answer.kind;
          post({
            from: target.id,
            fromName: target.name,
            to: member.id,
            kind: 'answer',
            text: trimText(answerText, 900),
            meta: { sources: answer.sources || [] }
          });
          if (answer.sources && answer.sources.length) {
            for (const s of answer.sources.slice(0, 2)) board.facts.push({ by: target.name, text: s.title, source: s.url });
          }
          convo.push({ role: 'assistant', content: result.text });
          convo.push({
            role: 'user',
            content: 'زميلك ' + target.name + ' رد عليك بالآتي:\n' + trimText(answerText, 1800) + '\nكمّل شغلك انت بالاعتماد على الرد ده.'
          });
        }
        result = await runOne(member, '', { messages: convo, note: 'بيكمّل بعد رد الزميل…' });
        continue;
      }

      if (parsed.kind === 'handoff') {
        const target = resolveMember(members, parsed.to);
        const looped = target && (visits[target.id] || 0) >= LIMITS.maxVisits;
        if (!target || target.id === member.id || looped) {
          if (forced >= 1) {
            post({
              from: 'coordinator',
              fromName: 'المنسّق',
              to: 'room',
              kind: 'decision',
              text: 'التحويلات بتلف في نفس المكان، فوقفت الشغل.'
            });
            return { failed: true, reason: 'لف في التحويلات', member };
          }
          forced++;
          post({
            from: 'coordinator',
            fromName: 'المنسّق',
            to: 'room',
            kind: 'decision',
            text: looped
              ? `مش هنحوّل تاني لـ${target.name}: اتنادى قبل كده، وده كان هيبقى لف.`
              : 'التحويل مش صح، فهنكمّل باللي معانا.'
          });
          convo.push({ role: 'assistant', content: result.text });
          convo.push({ role: 'user', content: 'مينفعش تحوّل. ابعت تسليمك انت دلوقتي.' });
          result = await runOne(member, '', { messages: convo, note: 'بيكمّل لوحده…' });
          continue;
        }
        post({
          from: member.id,
          fromName: member.name,
          to: target.id,
          kind: 'handoff',
          text: (parsed.why ? parsed.why + ' — ' : '') + 'بحوّل الشغل على ' + target.name + '.',
          meta: { subjob: parsed.subjob }
        });
        board.open.push({ by: member.name, to: target.name, text: parsed.subjob || parsed.why || 'يكمّل الشغل' });
        board.done.push({ by: member.name, summary: 'حوّل الشغل لـ' + target.name });
        const next = await execute(target, parsed.subjob || task, depth + 1, result.text);
        return next;
      }

      // تسليم
      board.done.push({ by: member.name, summary: trimText(result.text, 160).replace(/\n/g, ' ') });
      board.open = board.open.filter((o) => o.to !== member.name);
      post({
        from: member.id,
        fromName: member.name,
        to: 'room',
        kind: 'deliver',
        text: result.kind === 'text' ? result.text : result.kind === 'image' ? 'رسمت الصورة دي.' : 'قرأت الكلام بصوت.',
        meta: {
          kind: result.kind,
          imageUrl: result.imageUrl || null,
          provenance: result.provenance,
          sources: result.sources || [],
          computed: result.computed || null,
          spoken: result.spoken || null
        }
      });
      return { result, member };
    }
  };

  // المسار: الأعضاء المختارين بالترتيب
  let last = null;
  let pipeline = [...route.pipeline];
  let idx = 0;

  while (idx < pipeline.length) {
    const member = memberOf(pipeline[idx]);
    const available = memberAvailability(member, registry, keys, env);
    if (!available.available) {
      // دوّر على بديل: أعلى الأعضاء المتاحين اللي لسه ما اشتغلوش
      const alt = route.scores
        .map((s) => memberOf(s.id))
        .filter((m) => m && !pipeline.slice(0, idx + 1).includes(m.id))
        .find((m) => memberAvailability(m, registry, keys, env).available);
      post({
        from: 'coordinator',
        fromName: 'المنسّق',
        to: 'room',
        kind: 'decision',
        text: alt
          ? `${member.name} مش متاح دلوقتي (${available.tried.map((t) => t.reason).join('، ')}). الشغل اتحوّل على ${alt.name}.`
          : `${member.name} مش متاح دلوقتي: محتاج مفتاح شغّال.`
      });
      if (alt) {
        pipeline[idx] = alt.id;
        pipeline = pipeline.filter((id, i) => pipeline.indexOf(id) === i);
        continue;
      }
      if (idx === 0) {
        const keysNeeded = available.tried.map((t) => t.reason).filter((r) => r.includes('مفتاح'));
        post({
          from: 'coordinator',
          fromName: 'المنسّق',
          to: 'room',
          kind: 'final',
          text: 'مفيش عضو متاح للشغل ده دلوقتي.\n' + (keysNeeded.length ? 'المطلوب: مفتاح شغّال في الإعدادات.' : 'جرّب تاني بعد شوية.')
        });
        return finish({ kind: 'none', text: 'مفيش عضو متاح للشغل ده دلوقتي.' }, false);
      }
      break;
    }

    const carried = last && last.result && last.result.kind === 'text' ? last.result.text : '';
    const out = await execute(member, text, 0, carried);
    if (!out) break;
    if (out.failed) {
      const alt = route.scores
        .map((s) => memberOf(s.id))
        .filter((m) => m && m.id !== member.id)
        .find((m) => memberAvailability(m, registry, keys, env).available);
      if (alt && idx === 0) {
        post({
          from: 'coordinator',
          fromName: 'المنسّق',
          to: 'room',
          kind: 'decision',
          text: `الشغل راح على ${alt.name} بدل ${member.name}.`
        });
        pipeline[idx] = alt.id;
        pipeline = pipeline.filter((id, i) => pipeline.indexOf(id) === i);
        continue;
      }
      break;
    }
    last = out;
    idx++;
  }

  if (!last) {
    return finish({ kind: 'none', text: 'الشغل مكملش.' }, false);
  }

  let answer = last.result;

  // مراجعة المدقّق لو الشغل نص طويل ومولّد
  const verifier = memberOf('verifier');
  const wantVerify = settings.verify !== false;
  if (
    wantVerify &&
    answer.kind === 'text' &&
    answer.provenance === 'model' &&
    answer.text.length > 240 &&
    verifier &&
    last.member.id !== 'verifier' &&
    memberAvailability(verifier, registry, keys, env).available
  ) {
    const check = await runOne(verifier, '', {
      messages: [
        {
          role: 'user',
          content:
            'راجع التسليم ده من زميلك ' + last.member.name + ' للطلب: «' + text + '».\n\nالتسليم:\n' +
            answer.text +
            '\n\nلو فيه غلط واضح أو معلومة مخترعة أو رقم مش مظبوط، ابعت JSON: {"ok":false,"why":"السبب في سطر"}. لو سليم ابعت {"ok":true,"why":""}.'
        }
      ],
      note: 'بيراجع شغل ' + last.member.name + '…'
    });
    if (check.ok) {
      const verdict = parseProtocol(check.text);
      if (verdict.kind === 'verdict' && verdict.ok === false) {
        post({
          from: verifier.id,
          fromName: verifier.name,
          to: last.member.id,
          kind: 'objection',
          text: verdict.why || 'فيه ملاحظة على التسليم.'
        });
        const fixed = await runOne(last.member, '', {
          messages: [
            { role: 'assistant', content: answer.text },
            { role: 'user', content: 'المدقّق رفض التسليم بسبب: ' + (verdict.why || 'ملاحظة') + '\nصحّح التسليم وابعته تاني كامل، ومتخترعش حاجة.' }
          ],
          note: 'بيصلّح ملاحظة المدقّق…'
        });
        if (fixed.ok && fixed.kind === 'text') {
          answer = fixed;
          post({
            from: last.member.id,
            fromName: last.member.name,
            to: 'room',
            kind: 'deliver',
            text: fixed.text,
            meta: { kind: 'text', provenance: 'model', revised: true }
          });
          post({ from: 'coordinator', fromName: 'المنسّق', to: 'room', kind: 'decision', text: 'التسليم اتصحح بعد مراجعة المدقّق.' });
        }
      } else {
        post({ from: verifier.id, fromName: verifier.name, to: last.member.id, kind: 'decision', text: 'راجعت التسليم ومفيش فيه غلط واضح.' });
      }
    } else {
      post({ from: 'coordinator', fromName: 'المنسّق', to: 'room', kind: 'warning', text: 'المدقّق مش قادر يراجع دلوقتي: ' + check.reason + '.' });
    }
  }

  // قراءة بصوت لو المتكلّم موجود والتسليم نص
  if (settings.speakFinal && answer.kind === 'text') {
    const speaker = memberOf('voice');
    if (speaker && memberAvailability(speaker, registry, keys, env).available) {
      await runOne(speaker, '', { speakText: trimText(answer.text, 700), note: 'بيقرا التسليم بصوت…' });
    }
  }

  const path = steps.filter((s) => s.ok).map((s) => (memberOf(s.member) || {}).name).filter(Boolean);
  const uniquePath = path.filter((n, i) => path.indexOf(n) === i);

  post({
    from: 'coordinator',
    fromName: 'المنسّق',
    to: 'room',
    kind: 'final',
    text: 'خلصنا. التسليم من ' + last.member.name + (uniquePath.length > 1 ? ' — المسار: ' + uniquePath.join(' → ') : '') + '.'
  });

  return finish(
    {
      kind: answer.kind,
      text: answer.text,
      imageUrl: answer.imageUrl || null,
      provenance: answer.provenance,
      sources: answer.sources || [],
      computed: answer.computed || null,
      by: last.member.name,
      byId: last.member.id,
      emoji: last.member.emoji,
      path: uniquePath
    },
    true
  );
}

export function buildSpeechNote(answer) {
  if (!answer || !answer.computed) return '';
  return 'الناتج محسوب على الجهاز، مش تخمين.';
}
