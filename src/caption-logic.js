// Pure caption logic: normalization, speech-vs-UI-announcement filtering,
// question detection, dedupe/finalization.
// Loaded as a classic script in the content script (global CaptionLogic)
// and required by node tests via module.exports when available.
//
// v2 lesson from the user's real Meet test: Meet's aria-live regions announce
// UI events in Arabic ("لقد انضممت إلى المكالمة…", "إغلاق close اجتماعك جاهز")
// and v1 treated them as speech and sent them for translation. Only
// plausible English speech captions pass isLikelySpeechCaption now.
(function (global) {
  "use strict";

  // v15 long-meeting memory: dedupe maps prune old entries so a
  // 2-hour meeting does not grow them without bound.
  function pruneMap(map, nowMs, windowMs) {
    if (map.size < 300) return;
    for (const [k, at] of map) if (nowMs - at >= windowMs) map.delete(k);
    while (map.size > 600) map.delete(map.keys().next().value);
  }

  function normalizeText(text) {
    return String(text || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function isQuestion(text) {
    const t = normalizeText(text);
    if (!t) return false;
    if (t.endsWith("?")) return true;
    // v15: declarative wh-clauses are statements, not questions
    // ("How we built this is simple." / "What we do is dashboards.").
    // Caption punctuation is unreliable, so only this clear shape is
    // excluded; a real question without "?" still matches below.
    if (/^(how|what|when|where|why) (we|i|you|they|he|she|it) (built|build|do|did|work|worked|use|used|make|made|handle|handled|started|start)\b/i.test(t)) return false;
    return /^(what|why|how|when|where|who|which|can|could|would|do|does|did|are|is|have|has|tell me|describe|explain|walk me|talk about|give me an example)\b/i.test(
      t
    );
  }

  const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/g;
  const LATIN_RE = /[A-Za-z]/g;

  // Meet UI announcements and controls, English. Phrase-specific so real
  // speech that merely mentions a camera in a full sentence still passes.
  const ANNOUNCEMENT_PATTERNS = [
    /\b(joined|left) the (call|meeting)\b/i,
    /\byou('re| are) the first\b/i,
    /\bfirst (one|person) here\b/i,
    /\byour meeting is ready\b/i,
    /\bmeeting is ready\b/i,
    /\b(camera|microphone|mic) (is )?(on|off|muted|unmuted)\b/i,
    /\bturn(ed)? (on|off) (your )?(camera|microphone|mic|captions?)\b/i,
    /\b(you('re| are)|you have been) (muted|unmuted)\b/i,
    /\b(raised|lowered) (your|their|his|her) hand\b/i,
    /\bhand (raised|lowered)\b/i,
    /\b(is|are) presenting\b/i,
    /\bstarted presenting\b/i,
    /\b(screen|tab|window) sharing\b/i,
    /\b(recording|transcription) (started|stopped|is on|is off)\b/i,
    /\bcaptions? (turned )?(on|off)\b/i,
    /\bwaiting (to be admitted|for others)\b/i,
    /\bjoin (now|the meeting)\b/i,
    /\bleave (the )?(call|meeting)\b/i,
    /\bmore options\b/i,
    /\bpresent now\b/i,
    /\bshare screen\b/i,
    /\bturn on captions\b/i,
  ];

  const UI_LABELS = new Set([
    "close", "leave", "join", "join now", "present now", "share screen",
    "more options", "settings", "chat", "people", "activities", "captions",
    "turn on captions", "turn off captions",
    "إغلاق", "انضمام", "مغادرة", "الإعدادات",
  ]);

  // True only for text that plausibly is English speech from a participant.
  function isLikelySpeechCaption(text) {
    const t = normalizeText(text);
    if (!t) return false;

    const arabicCount = (t.match(ARABIC_RE) || []).length;
    const latinCount = (t.match(LATIN_RE) || []).length;

    // English speech captions contain no Arabic script. Any real Arabic
    // presence means a UI announcement in the user's Arabic Meet UI (or a
    // mixed label like "إغلاق close اجتماعك جاهز"), never English speech.
    if (arabicCount >= 2) return false;
    if (latinCount < 4) return false;
    if (arabicCount > 0 && arabicCount >= latinCount) return false;

    const lower = t.toLowerCase().replace(/[.!؟?]+$/g, "").trim();
    if (UI_LABELS.has(lower)) return false;

    // A lone short label with no sentence shape is a control, not speech.
    const words = lower.split(/\s+/).filter(Boolean);
    if (words.length <= 2 && !t.endsWith("?") && latinCount < 12) {
      const shortSpeech =
        /^(yes|yeah|no|okay|ok|sure|thanks|thank you|hello|hi|hey|great|perfect|exactly|right|agreed|sounds good)\b/i;
      if (!shortSpeech.test(t)) return false;
    }

    for (const pattern of ANNOUNCEMENT_PATTERNS) {
      if (pattern.test(t)) return false;
    }
    // v15: caption garbage — filler/repetition with almost no unique
    // content ("um um um um", "the the the the") is not speech worth
    // translating. Real short answers passed the checks above.
    const content = words.filter((w) => !/^(um|uh|er|ah|hmm|the|a|an)$/.test(w));
    if (words.length >= 4 && content.length === 0) return false;
    if (words.length >= 5 && new Set(words).size / words.length < 0.34) return false;
    return true;
  }

  // Tracks interim caption lines per speaker and emits finalized lines.
  // Non-speech lines are ignored entirely: they never finalize a pending
  // speech line and are never emitted.
  //
  // v5: with { emitInterim: true } every interim update is emitted too,
  // carrying a stable line id, so the panel can show and translate the
  // line while it is still being spoken and update it in place. The
  // final event reuses the same id. Default stays final-only so the
  // original behaviour/tests are unchanged. Dedupe is a short window
  // (default 20s), not forever: the same sentence said again later in
  // the meeting is a new line, not a duplicate to swallow.
  function createTracker(options) {
    const opts = options || {};
    const emitInterim = Boolean(opts.emitInterim);
    const dedupeWindowMs = opts.dedupeWindowMs ?? 20000;
    const now = opts.now || (() => Date.now());
    let pending = null;
    let nextId = 1;
    const emitted = new Map(); // key -> emitted-at ms

    function keyOf(line) {
      return line.speaker + "|" + line.text.toLowerCase();
    }

    function finalize(line, events) {
      const clean = {
        id: line.id ?? nextId++,
        speaker: normalizeText(line.speaker) || "Speaker",
        text: normalizeText(line.text),
      };
      if (!isLikelySpeechCaption(clean.text)) return;
      const key = keyOf(clean);
      const at = emitted.get(key);
      if (at !== undefined && now() - at < dedupeWindowMs) return;
      emitted.set(key, now()); pruneMap(emitted, now(), dedupeWindowMs);
      events.push({
        ...clean,
        question: isQuestion(clean.text),
        interim: false,
        final: true,
      });
    }

    function push(input) {
      const events = [];
      const speaker = normalizeText(input && input.speaker) || "Speaker";
      const text = normalizeText(input && input.text);
      if (!text) return events;
      if (!isLikelySpeechCaption(text)) return events;

      if (pending) {
        const sameSpeaker = pending.speaker === speaker;
        const extendsPending =
          sameSpeaker &&
          (text.toLowerCase().startsWith(pending.text.toLowerCase()) ||
            pending.text.toLowerCase().startsWith(text.toLowerCase()));
        if (!extendsPending) {
          finalize(pending, events);
          pending = null;
        }
      }

      if (input.final) {
        finalize({ id: pending ? pending.id : undefined, speaker, text }, events);
        pending = null;
      } else if (!pending || text.length >= pending.text.length) {
        const changed = !pending || pending.text !== text || pending.speaker !== speaker;
        pending = { id: pending ? pending.id : nextId++, speaker, text };
        if (emitInterim && changed) {
          events.push({
            ...pending,
            question: isQuestion(text),
            interim: true,
            final: false,
          });
        }
      }
      return events;
    }

    function flush() {
      const events = [];
      if (pending) {
        finalize(pending, events);
        pending = null;
      }
      return events;
    }

    function reset() {
      pending = null;
      emitted.clear();
    }

    return { push, flush, reset };
  }

  // --- v5: translation queue with coalescing (pure) ---
  // Rapid caption lines must never be silently dropped. Jobs are keyed
  // by line id: enqueueing the same id again replaces its payload with
  // the newest text (interim growth) instead of adding a second job,
  // while distinct lines always keep their own job. planJobs groups a
  // drained batch for execution: question lines each get one combined
  // translate+replies call, plain lines share one batched call.
  function createTranslationQueue() {
    const jobs = new Map(); // id -> job, insertion-ordered

    function enqueue(job) {
      if (!job || job.id === undefined || job.id === null) return jobs.size;
      const existing = jobs.get(job.id);
      // A question job supersedes a plain job for the same line; a plain
      // job never downgrades a queued question job.
      if (existing && existing.kind === "question" && job.kind !== "question") {
        jobs.set(job.id, { ...job, kind: "question" });
      } else {
        jobs.set(job.id, { ...job });
      }
      return jobs.size;
    }

    function takeAll() {
      const drained = [...jobs.values()];
      jobs.clear();
      return drained;
    }

    return {
      enqueue,
      takeAll,
      get size() {
        return jobs.size;
      },
      has: (id) => jobs.has(id),
      clear: () => jobs.clear(),
    };
  }

  // Group drained jobs: questions first (the user is waiting to answer),
  // each alone for its combined call; plain lines batched together.
  function planJobs(jobs) {
    const list = jobs || [];
    const groups = list
      .filter((j) => j.kind === "question")
      .map((job) => ({ kind: "question", jobs: [job] }));
    const plain = list.filter((j) => j.kind !== "question");
    if (plain.length) groups.push({ kind: "translate", jobs: plain });
    return groups;
  }

  // --- v3: layered Meet caption-region detection helpers (pure) ---
  // Meet uses obfuscated class names, so v2's [class*="caption"] search
  // never matched the real container (a real-meeting screenshot 2026-12-30: caption
  // visible, panel waiting). Detection layers live in content.js; the
  // label/parse/candidate rules are pure here so they are unit-tested.
  const CAPTION_LABEL_RE =
    /(caption|subtitle|closed caption|الترجمة|التسميات التوضيحية|الكابشن|النصوص التوضيحية|الترجمة المصاحبة)/i;

  function isCaptionRegionLabel(label) {
    return CAPTION_LABEL_RE.test(normalizeText(label));
  }

  // v10 root-cause fix: in the user's solo test his OWN question pinned as
  // if the other side asked it. The label was being lost or merged into
  // the text on the generic extraction path (speaker fell back to
  // "Speaker", or "أنت <question>" arrived as one string), so direction
  // was decided by punctuation alone. normalizeSpeakerLabel recovers
  // the label from either place before any turn logic runs.
  const SELF_PREFIX_RE =
    /^(أنت|انت|you|me|the user(?:\s+\S+){0,2}?)(?:\s*\((?:أنت|انت|you)\))?\s*[:\-–—]\s+/i;
  const SELF_PAREN_RE = /\((أنت|انت|you)\)/i;

  // v25 live meeting: Meet translated captions label the
  // block «Presenter translated from English» beside the plain
  // «Presenter» block. Same person, two tracker identities ->
  // duplicated sentences and split state. Strip the translation
  // suffix so one presenter is one speaker.
  function stripTranslatedSpeaker(name) {
    return normalizeText(name)
      .replace(/\s+translated from\s+.+$/i, "")
      .replace(/\s*\(translated[^)]*\)\s*$/i, "")
      .replace(/\s+(مترجم|مترجمة)\s+(من|عن)\s+.+$/, "")
      .trim();
  }

  function isArabicDominant(text) {
    const t = normalizeText(text);
    const ar = (t.match(ARABIC_RE) || []).length;
    const la = (t.match(LATIN_RE) || []).length;
    return ar >= 2 && ar >= la;
  }

  // Translated-caption blocks carry the Arabic translation AND the
  // English source as sibling parts. Joining them made one mixed
  // string that isLikelySpeechCaption rightly rejected, so the
  // English line was missed entirely. Keep English speech parts,
  // drop Arabic-dominant parts and «translated from…» labels.
  function cleanCaptionParts(parts) {
    return (parts || []).map(normalizeText).filter(Boolean).filter((p) =>
      !isArabicDominant(p) &&
      !/\btranslated from\b/i.test(p) &&
      !/^(مترجم|مترجمة)\s+(من|عن)\b/.test(p));
  }

  function normalizeSpeakerLabel(speaker, text) {
    let name = stripTranslatedSpeaker(speaker);
    let body = normalizeText(text);
    if ((!name || /^(speaker|unknown)$/i.test(name)) && body) {
      const m = body.match(SELF_PREFIX_RE);
      if (m) {
        name = normalizeText(m[1]);
        body = normalizeText(body.slice(m[0].length));
      } else {
        // "أنت What is the salary?" — label glued without punctuation.
        const glued = body.match(/^(أنت|انت)\s+(?=[A-Za-z])/);
        if (glued) {
          name = glued[1];
          body = normalizeText(body.slice(glued[0].length));
        }
      }
    }
    return { speaker: name || "Speaker", text: body };
  }

  // Parts of one speaker block, e.g. ["Sarah", "Are you available now?"].
  function extractLineFromParts(parts) {
    const raw = (parts || []).map(normalizeText).filter(Boolean);
    if (!raw.length) return null;
    // Speaker may sit in an Arabic-labelled part («Presenter
    // translated from English»); keep it, clean the speech parts.
    const clean = cleanCaptionParts(raw);
    if (!clean.length) return null;
    if (clean.length >= 2 && clean[0].length <= 40 &&
        !isLikelySpeechCaption(clean[0])) {
      return normalizeSpeakerLabel(clean[0], clean.slice(1).join(" "));
    }
    if (raw.length >= 2 && raw[0].length <= 60 &&
        // Short Arabic label («أنت») is a speaker; a long Arabic
        // sentence is the translation, never a speaker name.
        (!isArabicDominant(raw[0]) || raw[0].split(/\s+/).length <= 3) &&
        clean.length && !clean.includes(raw[0])) {
      return normalizeSpeakerLabel(raw[0], clean.join(" "));
    }
    return normalizeSpeakerLabel("Speaker", clean.join(" "));
  }

  // jsname block: speaker from r4nke, text from bVV8Bd spans; parts fallback.
  function parseSpeakerBlock(block) {
    const speaker = normalizeText(block && block.speaker);
    const text = normalizeText(block && block.text);
    if (text && !isArabicDominant(text)) {
      return normalizeSpeakerLabel(speaker, text);
    }
    // Text was the Arabic translation; English source is in parts.
    const fromParts = extractLineFromParts(block && block.parts);
    if (fromParts && fromParts.text) {
      return normalizeSpeakerLabel(
        speaker || fromParts.speaker, fromParts.text);
    }
    return text ? normalizeSpeakerLabel(speaker, text) : fromParts;
  }

  // v25 stale-region decision (pure): a cached caption region is
  // stale when disconnected or hidden, or when it sits empty while
  // a freshly found region carries speech (Meet replaced the DOM
  // node; the old one lingers connected but dead).
  function isCaptionRegionStale(cached, fresh) {
    if (!cached) return true;
    if (!cached.isConnected || !cached.visible) return true;
    if (cached.empty && fresh && fresh.hasSpeech && !fresh.sameEl) return true;
    return false;
  }

  // Structural fallback candidate: a block low in the viewport with an
  // avatar image and plausible English speech, not a control bar.
  function isStructuralCaptionCandidate(c) {
    if (!c || !c.hasAvatar) return false;
    if (!(c.viewportHeight > 0)) return false;
    if (c.top < c.viewportHeight * 0.45) return false;
    if (c.bottom > c.viewportHeight + 8) return false;
    if (c.height < 24 || c.height > 260) return false;
    if (c.width < 200) return false;
    if ((c.buttonCount || 0) > 2) return false;
    const lines = String(c.text || "").split(/\n+/);
    return lines.some((line) => isLikelySpeechCaption(line)) ||
      isLikelySpeechCaption(c.text);
  }


  // --- v6: delta extraction + sentence segmentation (the brain) ---
  // Meet's caption block ACCUMULATES: one growing paragraph per speaker
  // ("Okay. Introduce yourself. Please introduce yourself. ...").
  // v5 treated the whole block as one line and translated the lump.
  // v6 diffs each new block against the previous one per speaker,
  // segments only the new delta into sentences, and emits each
  // sentence as its own line. Interim tail (no final punctuation)
  // emits as interim and finalizes on punctuation or pause (flush).

  // Split into complete sentences + interim tail. A period inside a
  // word (Next.js, e.g. v2.5) is not a boundary: punctuation must be
  // followed by space or end of text.
  function splitSentences(text) {
    const t = normalizeText(text);
    if (!t) return { sentences: [], tail: "" };
    const sentences = [];
    let start = 0;
    for (let i = 0; i < t.length; i++) {
      if (!".?!".includes(t[i])) continue;
      let j = i;
      while (j + 1 < t.length && ".?!".includes(t[j + 1])) j++;
      while (j + 1 < t.length && "\"')\]]".includes(t[j + 1])) j++;
      const next = t[j + 1];
      if (next === undefined || next === " " || /[A-Z]/.test(next)) {
        const sentence = normalizeText(t.slice(start, j + 1));
        if (sentence) sentences.push(sentence);
        start = j + 1;
        i = j;
      }
    }
    return { sentences, tail: normalizeText(t.slice(start)) };
  }

  // New speech in curr that was not in prev. Word-level longest common
  // prefix, so Meet rewriting interim words ("reactivius" -> "React")
  // yields only the changed suffix, never the whole block again.
  function extractDelta(prev, curr) {
    const a = normalizeText(prev);
    const b = normalizeText(curr);
    if (!b) return "";
    if (!a) return b;
    if (b.toLowerCase().startsWith(a.toLowerCase())) {
      return normalizeText(b.slice(a.length));
    }
    const aWords = a.split(" ");
    const bWords = b.split(" ");
    let i = 0;
    while (
      i < aWords.length &&
      i < bWords.length &&
      aWords[i].toLowerCase() === bWords[i].toLowerCase()
    ) i++;
    // If the common prefix is tiny, the block rolled off or restarted;
    // sentence alignment in the tracker handles that case, and the
    // delta is the whole current block.
    if (i < 2) return b;
    return normalizeText(bWords.slice(i).join(" "));
  }

  function createSentenceTracker(options) {
    const opts = options || {};
    const dedupeWindowMs = opts.dedupeWindowMs ?? 20000;
    const now = opts.now || (() => Date.now());
    let nextId = 1;
    const speakers = new Map(); // speaker -> {sentences:[], tail, tailId}
    const emitted = new Map(); // speaker|sentence -> at ms

    function stateFor(speaker) {
      if (!speakers.has(speaker)) {
        speakers.set(speaker, { sentences: [], tail: "", tailId: null });
      }
      return speakers.get(speaker);
    }

    function emitFinal(events, speaker, text, reuseId) {
      const clean = normalizeText(text);
      if (!isLikelySpeechCaption(clean)) return false;
      const key = speaker + "|" + clean.toLowerCase();
      const at = emitted.get(key);
      if (at !== undefined && now() - at < dedupeWindowMs) return false;
      emitted.set(key, now()); pruneMap(emitted, now(), dedupeWindowMs);
      events.push({
        id: reuseId ?? nextId++,
        speaker,
        text: clean,
        question: isQuestion(clean),
        interim: false,
        final: true,
      });
      return true;
    }

    // Sentences in curr beyond the longest suffix-of-prev that is a
    // prefix of curr (handles growth and roll-off). Falls back to
    // common-prefix alignment for rewrites; dedupe stops re-emits.
    function newSentences(prev, curr) {
      const eq = (x, y) => x.toLowerCase() === y.toLowerCase();
      for (let k = Math.min(prev.length, curr.length); k > 0; k--) {
        const suffix = prev.slice(prev.length - k);
        if (suffix.every((s, i) => eq(s, curr[i]))) return curr.slice(k);
      }
      let i = 0;
      while (i < prev.length && i < curr.length && eq(prev[i], curr[i])) i++;
      return curr.slice(i);
    }

    function push(input) {
      const events = [];
      const speaker = normalizeText(input && input.speaker) || "Speaker";
      const block = normalizeText(input && input.text);
      if (!block) return events;
      if (!isLikelySpeechCaption(block) && !/[A-Za-z]{4,}/.test(block)) {
        return events;
      }
      const state = stateFor(speaker);
      let { sentences, tail } = splitSentences(block);
      if (input.final && tail) {
        sentences = [...sentences, tail];
        tail = "";
      }
      const fresh = newSentences(state.sentences, sentences);
      fresh.forEach((sentence, index) => {
        const reuse = index === 0 && state.tailId !== null ? state.tailId : null;
        if (emitFinal(events, speaker, sentence, reuse) && reuse !== null) {
          state.tailId = null;
        }
      });
      state.sentences = sentences;
      if (tail && tail !== state.tail) {
        if (state.tailId === null) state.tailId = nextId++;
        if (/[A-Za-z]{3,}/.test(tail)) {
          events.push({
            id: state.tailId,
            speaker,
            text: tail,
            question: isQuestion(tail),
            interim: true,
            final: false,
          });
        }
      }
      if (!tail) state.tailId = null;
      state.tail = tail;
      return events;
    }

    function flush() {
      const events = [];
      for (const [speaker, state] of speakers) {
        if (state.tail) {
          emitFinal(events, speaker, state.tail, state.tailId);
          state.sentences = [...state.sentences, state.tail];
          state.tail = "";
          state.tailId = null;
        }
      }
      return events;
    }

    function reset() {
      speakers.clear();
      emitted.clear();
    }

    return { push, flush, reset };
  }

  // --- v7: one live line, completed sentences only ---
  // a real-meeting screenshot 2026-12-30 15:07: interim fragments became separate
  // history cards, each stuck on «بيترجم…». A human interpreter does not
  // log fragments: they listen, then translate the finished sentence.
  // This tracker emits exactly two event kinds:
  //   {kind:"live", speaker, text}     — the growing unfinished tail,
  //                                      same line updated in place
  //   {kind:"sentence", speaker, text} — one completed sentence
  // Interim tails NEVER emit as sentences/cards. A sentence completes on
  // final punctuation, or on flush() after a speech pause (~1.2s, timed
  // by the content script).
  function createLiveTracker(options) {
    const opts = options || {};
    const dedupeWindowMs = opts.dedupeWindowMs ?? 20000;
    const now = opts.now || (() => Date.now());
    let nextId = 1;
    // speaker -> {sentences:[], tail, liveId}. The current block is the
    // truth: Meet rewrites interim words in place ("exp" -> "experience"),
    // so state is re-derived from the block each push, never delta-appended
    // (delta-append produced "...and exp experience." in testing).
    const speakers = new Map();
    const emitted = new Map();

    function stateFor(speaker) {
      if (!speakers.has(speaker)) {
        speakers.set(speaker, { sentences: [], tail: "", liveId: null });
      }
      return speakers.get(speaker);
    }

    function emitSentence(events, speaker, raw) {
      const text = normalizeText(raw).replace(/^[.!?,\s]+/, "");
      if (!isLikelySpeechCaption(text)) return;
      const key = speaker + "|" + text.toLowerCase();
      const at = emitted.get(key);
      if (at !== undefined && now() - at < dedupeWindowMs) return;
      emitted.set(key, now()); pruneMap(emitted, now(), dedupeWindowMs);
      events.push({
        kind: "sentence", id: nextId++, speaker, text,
        question: isQuestion(text), final: true, interim: false,
      });
    }

    // Sentences in curr beyond prev (growth + roll-off alignment).
    function newSentences(prev, curr) {
      const eq = (x, y) => x.toLowerCase() === y.toLowerCase();
      for (let k = Math.min(prev.length, curr.length); k > 0; k--) {
        const suffix = prev.slice(prev.length - k);
        if (suffix.every((s, i) => eq(s, curr[i]))) return curr.slice(k);
      }
      let i = 0;
      while (i < prev.length && i < curr.length && eq(prev[i], curr[i])) i++;
      return curr.slice(i);
    }

    function push(input) {
      const events = [];
      const speaker = normalizeText(input && input.speaker) || "Speaker";
      const block = normalizeText(input && input.text);
      if (!block) return events;
      if (!isLikelySpeechCaption(block) && !/[A-Za-z]{4,}/.test(block)) return events;
      const state = stateFor(speaker);
      let { sentences, tail } = splitSentences(block);
      if (input.final && tail) { sentences = [...sentences, tail]; tail = ""; }
      newSentences(state.sentences, sentences)
        .forEach((s) => emitSentence(events, speaker, s));
      state.sentences = sentences;
      if (tail) {
        if (state.liveId === null) state.liveId = nextId++;
        if (tail !== state.tail) {
          events.push({
            kind: "live", id: state.liveId, speaker, text: tail,
            question: false, final: false, interim: true,
          });
        }
      } else {
        state.liveId = null;
      }
      state.tail = tail;
      return events;
    }

    // Speech pause: the unfinished tail is a completed sentence now.
    function flush() {
      const events = [];
      for (const [speaker, state] of speakers) {
        if (state.tail) {
          emitSentence(events, speaker, state.tail);
          state.sentences = [...state.sentences, state.tail];
          state.tail = "";
          state.liveId = null;
        }
      }
      return events;
    }

    function reset() { speakers.clear(); emitted.clear(); }
    return { push, flush, reset };
  }

  // v7 stuck-translation guard: a promise that never settles must not
  // leave the panel on «بيترجم…» forever. Rejects after ms so callers
  // can show one friendly Arabic line with a retry.
  function withTimeout(promise, ms, makeError) {
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(
        () => reject(makeError ? makeError() : new Error("timeout")), ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
  }

  // --- v10: conversation-turn focus, direction before punctuation ---
  // the user's own spoken question pinned as if the other side asked it,
  // with a suggested reply to himself. Two failures combined: the
  // speaker label was lost/merged during extraction (fixed above in
  // normalizeSpeakerLabel), and the machine decided by "?" alone.
  // Correct logic: WHO speaks decides meaning.
  //   other-side question -> action card (focus) with replies
  //   the user's own question -> never pins, never a reply to himself;
  //                           routes to ask-mode, wait for their answer
  //   statements          -> live understanding only
  // Focus is not a permanent pin: it lives for the current turn —
  // appears on their question, stays while the user answers, collapses
  // to the previous-exchange line once he has answered and they
  // resume, on topic shift (their statement after his answer), or on
  // dismiss. Follow-up questions before he answers merge into the
  // focus with a visible queue («سؤال 1 من 2»).
  const SELF_LABELS = new Set([
    "أنت", "انت", "you", "me",
  ]);

  function isSelfSpeaker(speaker) {
    const raw = normalizeText(speaker);
    if (!raw) return false;
    if (SELF_PAREN_RE.test(raw)) return true;
    const name = raw.replace(/\s*\([^)]*\)\s*$/, "").trim().toLowerCase();
    if (SELF_LABELS.has(name)) return true;
    return false;
  }

  function hasSpeakerLabel(speaker) {
    const name = normalizeText(speaker);
    return Boolean(name) && !/^(speaker|unknown)$/i.test(name);
  }

  // Suggestion-echo fallback: when labels are unavailable, a sentence
  // that substantially matches a line the user was just shown to say —
  // a suggested reply OR an «عايز أسأل» phrasing — is the user saying it.
  // v13 root cause: ask phrasings were never registered here, so when
  // the user said the suggested question it was treated as a brand-new
  // question, re-translated/re-phrased, and the phrasings vanished.
  function tokensOf(text) {
    return new Set(
      normalizeText(text).toLowerCase().replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/).filter((w) => w.length > 2));
  }
  function suggestionText(suggestion) {
    return typeof suggestion === "string"
      ? suggestion
      : suggestion && suggestion.en;
  }
  function isSuggestionEcho(text, suggestions, options) {
    const partial = Boolean(options && options.partial);
    const said = tokensOf(text);
    if (said.size < 2) return false;
    return (suggestions || []).some((suggestion) => {
      const suggested = tokensOf(suggestionText(suggestion));
      if (suggested.size < 2) return false;
      let hit = 0;
      said.forEach((w) => { if (suggested.has(w)) hit++; });
      if (partial) {
        // Interim fragment of the line being spoken: nearly every
        // content word heard so far belongs to the suggestion. This
        // only drives the slim «انت بتسأل» indicator, never an action.
        return hit >= 2 && hit / said.size >= 0.8;
      }
      // Short simple questions («When do I start?») have only two
      // content words, so two exact hits count there; longer lines
      // keep the substantial-overlap rule.
      return hit >= 2 &&
        hit / Math.min(said.size, suggested.size) >= 0.65 &&
        (hit >= 3 || suggested.size <= 4);
    });
  }
  // Back-compatible name: reply echo is suggestion echo.
  function isReplyEcho(text, replies) {
    return isSuggestionEcho(text, replies);
  }
  function isAskEcho(text, phrasings, options) {
    return isSuggestionEcho(text, phrasings, options);
  }

  // Direction classification, pure: self | other, question | statement.
  // suggestions: array (replies, legacy) or {replies, askPhrasings}.
  function classifySentence(entry, suggestions, options) {
    const norm = normalizeSpeakerLabel(
      entry && entry.speaker, entry && (entry.text || entry.en));
    const labeled = hasSpeakerLabel(norm.speaker);
    const replies = Array.isArray(suggestions)
      ? suggestions
      : (suggestions && suggestions.replies) || [];
    const askPhrasings = Array.isArray(suggestions)
      ? []
      : (suggestions && suggestions.askPhrasings) || [];
    const echo = !labeled && isAskEcho(norm.text, askPhrasings, options)
      ? "ask"
      : !labeled && isReplyEcho(norm.text, replies)
        ? "reply"
        : null;
    const self = isSelfSpeaker(norm.speaker) || Boolean(echo);
    return {
      speaker: norm.speaker, text: norm.text, labeled, self, echo,
      question: Boolean(entry && entry.question) || isQuestion(norm.text),
    };
  }

  function createTurnMachine(options) {
    const opts = options || {};
    let ignoreSelf = opts.ignoreSelf !== false;
    const now = opts.now || (() => Date.now());
    const echoDedupeWindowMs = opts.echoDedupeWindowMs ?? 20000;
    const state = {
      focus: null,       // current-turn action card (their question)
      pinned: null,      // alias of focus, kept in sync for the panel
      queue: [],         // follow-up questions merged into the focus
      live: null,        // slim strip {speaker, text, self, entry?}
      prev: null,        // previous exchange, one compact line
      turn: "listening", // listening|action|answering|awaiting-answer
      answered: false,   // the user has spoken since the focus appeared
      awaitingAnswer: false, // the user asked; waiting for their answer
      ownQuestion: null,
      selfSpeaking: false,
      labelsKnown: false,
      // v13 ask lock: once phrasings are shown, the user saying one is
      // the expected next event, not a new question. The lock holds
      // until he dismisses, their answer is translated, or a new
      // other-side question takes focus. Own speech in between only
      // updates the slim indicator — it never mutates the ask panel
      // or the action card.
      askPending: false,      // phrasing request in flight
      askLocked: false,       // phrasings shown, awaiting their answer
      askQuestion: "",
      askPhrasings: [],
      askAnswerPending: false, // their answer arrived, translating
      askPrevious: null,      // collapsed {question, phrasings, reason, at}
      // v17 overlap: both sides spoke at once. The last complete
      // question (focus) is kept; the UI only flags the moment so
      // the user knows a word may have been lost, never reshuffles.
      overlapAt: 0,
      presentation: false, // v24 group orientation monologue
      otherTimes: [],
      lastSelfLiveAt: 0,
      lastOtherLiveAt: 0,
    };
    let suggestedReplies = [];
    let suggestedAskPhrasings = [];
    const echoedAt = new Map(); // normalized echoed line -> at ms

    function sync() { state.pinned = state.focus; }
    function collapse() {
      if (state.focus) state.prev = state.focus;
      state.focus = null;
      state.queue = [];
      state.answered = false;
      sync();
    }
    function noteLabel(speaker) {
      if (hasSpeakerLabel(speaker)) state.labelsKnown = true;
    }
    function classify(entry, options) {
      const c = classifySentence(entry, {
        replies: suggestedReplies,
        askPhrasings: suggestedAskPhrasings,
      }, options);
      noteLabel(c.speaker);
      return c;
    }
    function askGuardActive() {
      return state.askLocked || state.askPending;
    }
    // Release the lock, collapsing the phrasings to a previous line.
    function collapseAsk(reason) {
      if (state.askPhrasings.length || state.askQuestion) {
        state.askPrevious = {
          question: state.askQuestion,
          phrasings: state.askPhrasings,
          reason: reason || "dismiss",
          at: now(),
        };
      }
      state.askPending = false;
      state.askLocked = false;
      state.askAnswerPending = false;
      state.awaitingAnswer = false;
      state.ownQuestion = null;
      state.askQuestion = "";
      state.askPhrasings = [];
      suggestedAskPhrasings = [];
      return state.askPrevious;
    }
    // Repeated caption lines of the echoed question (label changes,
    // block roll-off) must not retrigger anything inside the window.
    function echoDuplicate(text) {
      const key = normalizeText(text).toLowerCase();
      const at = echoedAt.get(key);
      if (at !== undefined && now() - at < echoDedupeWindowMs) return true;
      echoedAt.set(key, now()); pruneMap(echoedAt, now(), echoDedupeWindowMs);
      return false;
    }

    function noteOverlap(self) {
      const at = now();
      const otherAt = self ? state.lastOtherLiveAt : state.lastSelfLiveAt;
      if (otherAt && at - otherAt < 2500) state.overlapAt = at;
      if (self) state.lastSelfLiveAt = at; else state.lastOtherLiveAt = at;
      return Boolean(state.overlapAt && at - state.overlapAt < 2500);
    }

    function onLive(line) {
      // Interim fragments never trigger actions. Partial echo matching
      // only lets the slim strip say «انت بتسأل» while he is mid-line.
      const c = classify(line, { partial: true });
      const self = c.self && (ignoreSelf || askGuardActive());
      const overlap = noteOverlap(self);
      state.live = {
        speaker: c.speaker, text: c.text, self,
        asking: Boolean(self && askGuardActive()),
        answering: Boolean(self && state.focus && !askGuardActive()),
        overlap,
      };
      state.selfSpeaking = self;
      state.turn = askGuardActive() ? "awaiting-answer"
        : self && state.focus ? "answering"
        : state.awaitingAnswer ? "awaiting-answer"
        : state.focus ? "action" : "listening";
      return {
        action: self && askGuardActive() ? "ask-locked-live"
          : self ? "self-live" : "live",
        self: c.self, echo: c.echo,
      };
    }

    function onSentence(entry) {
      const c = classify(entry);
      if (entry) { entry.speaker = c.speaker; entry.text = c.text; entry.question = c.question; }
      if (c.self) {
        state.presentation = false; state.otherTimes = [];
        state.live = {
          speaker: c.speaker, text: c.text, self: true, entry,
          asking: askGuardActive(),
          answering: Boolean(state.focus && !askGuardActive()),
        };
        state.lastSelfLiveAt = now();
        state.selfSpeaking = true;
        if (askGuardActive()) {
          // The lock: his speech — the suggested question itself, a
          // repeat of it, or anything else — is only the slim
          // indicator. No re-translation, no regenerated phrasings,
          // no ask-panel or action-card mutation.
          state.turn = "awaiting-answer";
          if (c.echo === "ask" && echoDuplicate(c.text)) {
            return { action: "ask-echo-duplicate", entry, echo: c.echo };
          }
          return {
            action: c.echo === "ask" ? "ask-echo" : "ask-locked-own-speech",
            entry, echo: c.echo,
          };
        }
        if (c.question) {
          // His question: direction is outward. Never pin, never a
          // reply to himself — route to ask-mode and wait for them.
          state.awaitingAnswer = true;
          state.ownQuestion = entry;
          state.turn = "awaiting-answer";
          return { action: "own-question", entry };
        }
        if (state.focus) state.answered = true;
        state.turn = state.focus ? "answering" : "listening";
        return { action: ignoreSelf ? "ignore-self" : "self-statement", entry };
      }
      // Other side resumed. If the user was mid-sentence, that is an
      // interruption: flag it, keep the last complete question.
      if (state.selfSpeaking && !state.answered && state.lastSelfLiveAt &&
          now() - state.lastSelfLiveAt < 2500) state.overlapAt = now();
      state.selfSpeaking = false;
      const wasAwaiting = state.awaitingAnswer;
      if (state.focus && state.answered) collapse(); // turn finished
      // v24 presentation mode: group orientation (130 people) —
      // presenter monologue/rhetorical questions are NOT the user's turn.
      // 6+ other sentences in 90s with no self speech, or a 3rd
      // queued question, means presentation: translate only.
      const tNow = now();
      state.otherTimes = state.otherTimes.filter((t) => tNow - t < 90000);
      state.otherTimes.push(tNow);
      if (!state.presentation &&
          (state.otherTimes.length >= 6 ||
           (c.question && state.queue.length >= 1))) {
        state.presentation = true;
        collapse();
      }
      if (state.presentation && c.question) {
        entry.question = false; c.question = false;
        state.live = { speaker: c.speaker, text: c.text, self: false, entry };
        state.turn = "listening";
        return { action: "presentation", entry };
      }
      if (c.question) {
        // A new other-side question takes focus: the ask panel
        // collapses to the previous line and the lock releases.
        const askCollapsed = askGuardActive()
          ? collapseAsk("new-question") : null;
        state.awaitingAnswer = false;
        state.ownQuestion = null;
        if (state.focus) {
          // Follow-up before he answered: merge, queue visibly.
          state.queue.push(entry);
          state.focus.questions = [state.focus, ...state.queue];
          state.turn = "action";
          return {
            action: "follow-up", entry, queue: state.queue.length,
            askCollapsed,
          };
        }
        state.focus = entry;
        state.queue = [];
        entry.questions = [entry];
        state.answered = false;
        state.live = null;
        state.turn = "action";
        sync();
        return { action: "focus", entry, askCollapsed };
      }
      state.live = { speaker: c.speaker, text: c.text, self: false, entry };
      if (state.askLocked || (state.askPending && state.awaitingAnswer)) {
        // Their answer (possibly while phrasings are still being
        // generated after he already asked aloud). Keep the lock
        // and phrasings until the panel confirms the translation
        // landed via completeAskAnswer(); only then collapse.
        state.askAnswerPending = true;
        state.awaitingAnswer = false;
        state.ownQuestion = null;
        state.turn = state.focus ? "action" : "listening";
        return { action: "their-answer", entry, askCollapsePending: true };
      }
      state.awaitingAnswer = false;
      state.ownQuestion = null;
      state.turn = state.focus ? "action" : "listening";
      return { action: wasAwaiting ? "their-answer" : "statement", entry };
    }

    function dismiss() {
      collapse();
      collapseAsk("dismiss");
      state.turn = "listening";
      return { action: "dismiss" };
    }
    // Closing the ask panel must not collapse the action card.
    function dismissAsk() {
      const previous = collapseAsk("dismiss");
      state.turn = state.focus ? "action" : "listening";
      return { action: "ask-dismiss", previous };
    }
    function reset() {
      collapse();
      state.prev = null;
      state.live = null;
      state.selfSpeaking = false;
      state.overlapAt = 0;
      state.presentation = false;
      state.otherTimes = [];
      state.lastSelfLiveAt = 0;
      state.lastOtherLiveAt = 0;
      state.turn = "listening";
      suggestedReplies = [];
      echoedAt.clear();
      collapseAsk("reset");
      state.askPrevious = null;
      state.askQuestion = "";
      state.askPhrasings = [];
    }
    return {
      state, onLive, onSentence, dismiss, dismissAsk, reset,
      setIgnoreSelf(value) { ignoreSelf = Boolean(value); },
      get ignoreSelf() { return ignoreSelf; },
      setSuggestedReplies(replies) { suggestedReplies = replies || []; },
      // Manual submit: guard against his own speech re-triggering a
      // second phrasing request while the first is in flight.
      beginAsk(question) {
        state.askPending = true;
        state.askLocked = false;
        state.askAnswerPending = false;
        state.askQuestion = normalizeText(question);
        state.askPhrasings = [];
        suggestedAskPhrasings = [];
        state.turn = "awaiting-answer";
        return { action: "ask-pending" };
      },
      // Phrasings are on screen: register them for echo detection
      // and lock the state until dismiss / translated answer / a
      // new other-side question.
      setSuggestedAskPhrasings(phrasings, question) {
        suggestedAskPhrasings = (phrasings || []).filter(
          (p) => normalizeText(suggestionText(p)));
        state.askPhrasings = suggestedAskPhrasings;
        if (question !== undefined) {
          state.askQuestion = normalizeText(question);
        }
        state.askPending = false;
        state.askLocked = suggestedAskPhrasings.length > 0;
        // If their answer already arrived during generation, we are
        // no longer awaiting it — only its translation.
        state.awaitingAnswer = state.askLocked && !state.askAnswerPending;
        if (state.awaitingAnswer) state.turn = "awaiting-answer";
        return { action: state.askLocked ? "ask-locked" : "ask-unlocked" };
      },
      clearAskPending() {
        state.askPending = false;
        if (!state.askLocked) {
          state.awaitingAnswer = false;
          state.turn = state.focus ? "action" : "listening";
        }
        return { action: "ask-pending-cleared" };
      },
      // Panel confirms their answer's translation is on screen:
      // now the phrasings collapse to the previous line.
      completeAskAnswer() {
        if ((!state.askLocked && !state.askPending) ||
            !state.askAnswerPending) {
          return { action: "ask-answer-not-pending" };
        }
        const previous = collapseAsk("answer");
        state.turn = state.focus ? "action" : "listening";
        return { action: "ask-collapsed", previous };
      },
    };
  }

  // --- v9: «عايز أسأل» ask mode ---
  // Direction matters: a question coming TO the user gets a suggested
  // reply (pinned zone); a question the user wants to ASK gets phrasing
  // help. Ask mode is a separate, dismissible panel with its own
  // state — it never reads or writes the turn machine, so opening,
  // submitting, or closing it cannot disturb the pinned question/reply
  // while the user is mid-answer. After phrasings arrive the panel stays
  // readable until dismissed, and listening continues underneath.
  //
  // v13 state lock: once phrasings are shown they are LOCKED on
  // screen (locked/awaitingAnswer). the user saying one of them is the
  // expected next event — captions never re-submit, regenerate, or
  // close the panel. It collapses to a previous line only when he
  // dismisses it, their answer has been translated, or a new
  // other-side question takes focus (the panel wires those events
  // through collapse(); the turn machine owns echo detection).
  function createAskMode(options) {
    const opts = options || {};
    const now = opts.now || (() => Date.now());
    const state = {
      open: false,
      busy: false,
      question: "",
      phrasings: [], // [{en, say, note}] v12: say = Arabic pronunciation
      error: "",
      locked: false,        // phrasings shown, awaiting their answer
      awaitingAnswer: false,
      previous: null,       // collapsed {question, phrasings, reason, at}
      requestId: 0,         // invalidates stale phrasing responses
    };
    function open() {
      state.open = true;
      state.error = "";
      return { action: "ask-open" };
    }
    // Collapse the shown phrasings to a previous line and close.
    // Reasons: dismiss | answer | new-question | reset.
    function collapse(reason) {
      state.requestId++; // a late phrasing response must not reopen
      if (state.phrasings.length || state.question) {
        state.previous = {
          question: state.question,
          phrasings: state.phrasings,
          reason: reason || "dismiss",
          at: now(),
        };
      }
      state.open = false;
      state.busy = false;
      state.locked = false;
      state.awaitingAnswer = false;
      state.question = "";
      state.phrasings = [];
      state.error = "";
      return { action: "ask-collapse", previous: state.previous };
    }
    function close(reason) {
      return collapse(reason || "dismiss");
    }
    function reset() {
      collapse("reset");
      state.previous = null;
      return { action: "ask-reset" };
    }
    // Validate before any network call. Returns the trimmed question
    // to send, or null with a friendly Arabic error in state. This is
    // a MANUAL submit only — caption echoes never reach here because
    // the turn machine's lock intercepts his speech first.
    function submit(raw) {
      const question = normalizeText(raw);
      if (!question) {
        state.error = "اكتب سؤالك الأول، بالمصري أو إنجليزي مكسر، وأنا أصيغه.";
        return null;
      }
      state.open = true;
      state.busy = true;
      state.requestId++;
      state.locked = false;
      state.awaitingAnswer = false;
      state.question = question;
      state.phrasings = [];
      state.error = "";
      return question;
    }
    function setResult(phrasings, requestId) {
      if (requestId !== undefined && requestId !== state.requestId) {
        return []; // stale: dismissed / superseded while generating
      }
      state.busy = false;
      state.phrasings = (Array.isArray(phrasings) ? phrasings : [])
        .map((p) => ({
          en: normalizeText(p && p.en),
          say: normalizeText(p && (p.say_ar || p.say)),
          note: normalizeText(p && (p.note_ar || p.note)),
        }))
        .filter((p) => p.en)
        .slice(0, 2);
      if (!state.phrasings.length) {
        state.locked = false;
        state.awaitingAnswer = false;
        state.error = "الصياغة رجعت فاضية. جرّب تاني.";
      } else {
        // Phrasings on screen: lock until dismiss / translated
        // answer / new other-side question.
        state.locked = true;
        state.awaitingAnswer = true;
        state.error = "";
      }
      return state.phrasings;
    }
    function setError(message, requestId) {
      if (requestId !== undefined && requestId !== state.requestId) return;
      state.busy = false;
      state.locked = false;
      state.awaitingAnswer = false;
      state.error = normalizeText(message) || "الصياغة ما وصلتش. جرّب تاني.";
    }
    return {
      state, open, close, collapse, reset, submit, setResult, setError,
    };
  }

  // --- v14: «أكتب ردي» write-my-reply mode ---
  // Same decision as the suggested replies — what will the user say —
  // so it lives inside the action card under them, never in the
  // bottom bar or settings. He types HIS idea in Egyptian Arabic or
  // rough English; one call phrases it in simple English with the
  // «قولها» pronunciation, shown as a third option marked «ردك».
  // The draft is sacred: incoming captions, a new question, closing
  // the editor, or a stale phrasing response never lose his text.
  // A new question only adds a notice; he rephrases for it himself.
  function createWriteReplyMode(options) {
    const opts = options || {};
    const now = opts.now || (() => Date.now());
    const state = {
      open: false,
      busy: false,
      draft: "",
      questionKey: "",
      questionEn: "",
      result: null, // {en, say, note, own:true, questionKey, stale, at}
      error: "",
      notice: "",
      requestId: 0,
    };
    function open(questionKey, questionEn) {
      if (questionKey && state.questionKey &&
          questionKey !== state.questionKey &&
          (state.draft || state.result)) {
        state.notice = "جه سؤال جديد، ومسودتك محفوظة زي ما هي. صيّغها للسؤال الجديد لو عايز.";
        if (state.result) state.result.stale = true;
      }
      if (questionKey) state.questionKey = questionKey;
      if (questionEn) state.questionEn = normalizeText(questionEn);
      state.open = true;
      state.error = "";
      return { action: "write-reply-open" };
    }
    // Closing the editor keeps draft + result for reopening.
    function close() {
      state.open = false;
      return { action: "write-reply-close" };
    }
    function setDraft(raw) {
      state.draft = String(raw ?? "");
      if (normalizeText(state.draft)) state.error = "";
      return state.draft;
    }
    // A new other-side question while typing: keep every character,
    // invalidate any in-flight phrasing for the old question, and
    // say so plainly. Returns true only when a notice was raised.
    function onNewQuestion(questionKey, questionEn) {
      if (!questionKey || questionKey === state.questionKey) return false;
      const hadWork = state.open || Boolean(normalizeText(state.draft)) ||
        Boolean(state.result) || state.busy;
      state.questionKey = questionKey;
      state.questionEn = normalizeText(questionEn);
      if (!hadWork) return false;
      state.requestId++;
      state.busy = false;
      if (state.result) state.result.stale = true;
      state.notice = "جه سؤال جديد، ومسودتك محفوظة زي ما هي. صيّغها للسؤال الجديد لو عايز.";
      return true;
    }
    function submit() {
      const draft = normalizeText(state.draft);
      if (!draft) {
        state.error = "اكتب فكرتك الأول، بالمصري أو إنجليزي مكسر، وأنا أصيغها.";
        return null;
      }
      state.open = true;
      state.busy = true;
      state.requestId++;
      state.error = "";
      state.notice = "";
      return { draft, requestId: state.requestId, questionKey: state.questionKey };
    }
    function setResult(payload, requestId, questionKey) {
      if (requestId !== undefined && requestId !== state.requestId) {
        return null; // stale: superseded or question changed mid-call
      }
      state.busy = false;
      const en = normalizeText(payload && payload.en);
      if (!en) {
        state.error = "الصياغة رجعت فاضية. جرّب تاني.";
        return null;
      }
      state.result = {
        en,
        say: normalizeText(payload && (payload.say_ar || payload.say)),
        note: normalizeText(payload && (payload.note_ar || payload.note)),
        own: true,
        questionKey: questionKey || state.questionKey,
        stale: Boolean(questionKey && questionKey !== state.questionKey),
        at: now(),
      };
      state.error = "";
      return state.result;
    }
    function setError(message, requestId) {
      if (requestId !== undefined && requestId !== state.requestId) return;
      state.busy = false;
      state.error = normalizeText(message) || "الصياغة ما وصلتش. جرّب تاني.";
    }
    function reset() {
      state.open = false;
      state.busy = false;
      state.draft = "";
      state.questionKey = "";
      state.questionEn = "";
      state.result = null;
      state.error = "";
      state.notice = "";
      state.requestId++;
      return { action: "write-reply-reset" };
    }
    return {
      state, open, close, setDraft, onNewQuestion,
      submit, setResult, setError, reset,
    };
  }

  // --- v13 journey: readiness, rescue, closing, summary ---
  // Thought as the user using the tool: before the meeting he needs one
  // glance of readiness; during it, rescue phrases instantly; at the
  // end, a correct close (thank + next step), a grounded summary,
  // and a follow-up draft. All local/deterministic — no extra call,
  // no invented facts.
  const RESCUE_PHRASES = [
    { en: "Please say it again slowly.", say: "بليز ساي إت أجين سلولي.", ar: "قولها تاني ببطء" },
    { en: "One moment, please.", say: "وان مومنت، بليز.", ar: "لحظة واحدة" },
    { en: "Sorry, I did not understand.", say: "سوري، آي ديد نوت أندرستاند.", ar: "آسف، ما فهمتش" },
    { en: "Can you write it in the chat?", say: "كان يو رايت إت إن ذا تشات؟", ar: "اكتبها في الشات" },
  ];
  const CLOSING_PHRASES = [
    {
      en: "Thank you for your time. What is the next step?",
      say: "ثانك يو فور يور تايم. وات إز ذا نكست ستيب؟",
      ar: "شكرًا لوقتك. إيه الخطوة الجاية؟",
    },
    {
      en: "Thank you. I am happy to talk today.",
      say: "ثانك يو. آي آم هابي تو توك توداي.",
      ar: "شكرًا. مبسوط إني اتكلمت النهارده",
    },
    {
      en: "Please send me the next step by email.",
      say: "بليز سيند مي ذا نكست ستيب باي إيميل.",
      ar: "ابعتلي الخطوة الجاية بالإيميل",
    },
  ];

  function readinessState(input) {
    const checks = [
      { id: "key", label: "المفتاح", ok: Boolean(input && input.hasKey) },
      { id: "captions", label: "CC", ok: Boolean(input && input.captionsFound) },
      { id: "brain", label: "العقل", ok: Boolean(input && input.brainLoaded) },
      { id: "sending", label: "الإرسال", ok: Boolean(input && input.sendingOn) },
    ];
    const readyCount = checks.filter((c) => c.ok).length;
    return {
      checks, readyCount, total: checks.length,
      ready: readyCount === checks.length,
      label: readyCount === checks.length
        ? "جاهز للميتنج"
        : `جاهزية ${readyCount}/${checks.length}`,
    };
  }

  const CLOSING_SIGNAL_RE =
    /\b(thank you for your time|thanks for your time|we will get back|we'll get back|get back to you|that is all|that's all|any (final|last) questions|next steps?)\b/i;
  function detectClosingSignal(text) {
    return CLOSING_SIGNAL_RE.test(normalizeText(text));
  }

  const FLAG_PATTERNS = [
    { kind: "next-step", re: /\b(next step|get back to you|follow up|send you|email you|schedule|book a call)\b/i },
    { kind: "deadline", re: /\b(deadline|due|by (monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|next week)|within \d+ (days?|weeks?))\b/i },
    { kind: "date", re: /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|next week|\d{1,2}[:.]\d{2}\s*(am|pm)?|\d{4}-\d{2}-\d{2})\b/i },
    { kind: "money", re: /(\$\s?\d[\d,.]*|\b\d[\d,.]*\s*(dollars?|usd|egp|pounds?|per month|a month)\b)/i },
    { kind: "number", re: /\b\d[\d,.]*\s*(hours?|days?|weeks?|months?|years?|%)\b/i },
  ];
  function extractFlags(entries) {
    const flags = [];
    for (const entry of entries || []) {
      // v15: flags/next-steps come from the OTHER side only. the user
      // asking "What is the next step?" must not become a quoted
      // commitment in his own follow-up email.
      if (entry && entry.self) continue;
      const text = normalizeText(entry && (entry.en || entry.text));
      if (!text) continue;
      for (const { kind, re } of FLAG_PATTERNS) {
        if (re.test(text)) flags.push({ kind, text, speaker: entry.speaker || "" });
      }
    }
    return flags;
  }

  // entries: [{speaker, en, ar, question, self}]
  function buildSessionSummary(entries, meetingContext) {
    const list = (entries || []).filter((e) => normalizeText(e && (e.en || e.text)));
    const theirQuestions = list.filter((e) => !e.self && e.question);
    const ownQuestions = list.filter((e) => e.self && e.question);
    const answers = list.filter((e) => !e.self && !e.question);
    const flags = extractFlags(list);
    const nextSteps = flags.filter((f) => f.kind === "next-step");
    return {
      meetingContext: normalizeText(meetingContext),
      theirQuestions, ownQuestions, answers, flags, nextSteps,
      counts: {
        total: list.length,
        theirQuestions: theirQuestions.length,
        ownQuestions: ownQuestions.length,
        answers: answers.length,
        flags: flags.length,
      },
    };
  }

  function buildFollowUpEmail(summary) {
    const context = summary && summary.meetingContext;
    const next = summary && summary.nextSteps && summary.nextSteps[0];
    const lines = [
      "Subject: Thank you for the meeting",
      "",
      "Hello,",
      "",
      context
        ? `Thank you for your time today. I enjoyed our talk about ${context}.`
        : "Thank you for your time today. I enjoyed our talk.",
      next
        ? `I understand the next step from our talk: "${next.text}"`
        : "Please let me know the next step.",
      "I am happy to answer any question.",
      "",
      "Best regards,",
      "[Your name]",
    ];
    return lines.join("\n");
  }

  function buildLessonsNote(summary) {
    const flags = (summary && summary.flags) || [];
    return [
      "## دروس لتحديث العقل",
      "- الكابشن غلط في إيه؟ (اكتب الكلمة الصح)",
      "- أنهي رد اشتغل كويس وأنهي رد كان صعب يتقال؟",
      "- سؤال اتسأل وماكانش جاهز؟ ضيفه لأسئلة العقل الشائعة.",
      flags.length
        ? `- أرقام/مواعيد اتقالت ولازم تتأكد: ${flags.map((f) => f.text).join(" | ")}`
        : "- مفيش أرقام أو مواعيد اترصدت في الجلسة دي.",
      "- حدّث سياقك في الإعدادات باللي اتعلمته من الميتنج ده.",
    ].join("\n");
  }

  // --- v17: meeting-logic signals the UI renders ---
  // Sitting in the user's seat: the worst failure is a confident wrong
  // translation of a garbled caption. captionConfidence flags lines
  // that look like recognition errors so the panel can say
  // «الكابشن مش واضح» and highlight the rescue phrase instead.
  const COMMON_WORDS = new Set((
    "the a an and or but if then so as at by for from in into of off on onto out over to under up upon with without within about above after again against all also am an any are because been before being below between both can cannot could did do does doing down during each few further had has have having he her here hers herself him himself his how i if in is it its itself just me more most my no nor not now of off once only or other our ours out over own same she should so some such than that the their theirs them themselves then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours yourself " +
    "hello hi hey thanks thank please sorry yes yeah okay ok sure great perfect right exactly agreed sounds good welcome clear joining joined clearly understood understand morning afternoon evening today tomorrow yesterday week month year years time day days hour hours minute minutes " +
    "work working job role team company project projects client clients product products user users feature features build building built develop development developer engineer engineering software application applications website websites dashboard dashboards design designs interface interfaces experience years skills skill learn learning study student university college degree graduate remote hybrid office home salary range start starting available availability immediately contract full part intern internship junior senior lead manager interview question questions answer talk tell describe explain example examples " +
    "react next typescript javascript node tailwind rest api apis frontend backend fullstack stack database databases mysql postgresql mongodb laravel django flutter mobile state management query zustand redux form forms validation component components page pages screen screens data fetch fetching cache performance fast slow loading deploy deployment server client side code coding test testing bug bugs fix fixed feature release version " +
    "portfolio github linkedin marketplace orders drivers admin audit copilot lecture quiz generator ops " +
    "tell walk give show share send email call meeting schedule next step steps follow process round rounds technical culture values mission vision growth mentor mentorship feedback review reviews task tasks ticket tickets sprint agile scrum daily standup " +
    "money dollars dollar pounds pound month monthly per hour hourly rate budget price cost offer offers benefits insurance vacation leave holidays " +
    "monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december " +
    "one two three four five six seven eight nine ten first second third last final new old big small large different same other another many much more most less least better best good well really very quite just also even still already always never often sometimes usually " +
    "know think feel want need like love hope believe understand understood mean means meant say said speak speaking listen hear heard read write written look looking see saw find found make made take took get got go going come came keep kept let put set try tried use used using work worked help helped start started finish finished join joined leave left move moved live lived " +
    "what why how when where who which can could would do does did are is have has tell describe explain " +
    "orientation selection session sessions everyone everybody participants participant agenda program programmes training stipend certificate certificates assessment assessments evaluation criteria eligible eligibility attendance camera microphone mute unmute chat raise hand recording recorded presentation presenter slide slides document documents form forms submit submitted deadline deadlines announcement announcements instructions instruction guidelines policy policies agreement agreements signature sign signed identity verification verified " +
    "technologies technology framework frameworks library libraries tool tools platform platforms system systems architecture scalable design patterns clean code quality security authentication authorization payment payments map maps location tracking realtime notifications chat search filter filters sort pagination theme themes dark light responsive mobile desktop"
  ).split(/\s+/));

  function captionConfidence(text) {
    const t = normalizeText(text);
    const words = t.toLowerCase().replace(/[^a-z'\s-]/g, " ")
      .split(/\s+/).filter(Boolean);
    if (words.length < 3) return { level: "ok", reasons: [] };
    const reasons = [];
    const unknown = words.filter((w) =>
      w.length > 2 && !COMMON_WORDS.has(w.replace(/'s$/, "")));
    const unknownRatio = unknown.length / words.length;
    if (unknown.length >= 2 && unknownRatio >= 0.34) reasons.push("unknown-words");
    // Long unknown word: classic mishearing shape («reactivius»).
    if (unknown.some((w) => w.length >= 10)) reasons.push("long-unknown-word");
    if (words.some((w) => w.length >= 5 && !/[aeiouy]/.test(w))) {
      reasons.push("no-vowel-word");
    }
    if (words.some((w) => /[^aeiouy\s]{5,}/.test(w))) {
      reasons.push("consonant-cluster");
    }
    const repeated = words.some((w, i) => i > 0 && w === words[i - 1] && w.length > 2);
    if (repeated) reasons.push("repeated-word");
    return { level: reasons.length >= 2 ||
      (reasons.includes("long-unknown-word") && words.length <= 8)
      ? "unclear" : "ok", reasons };
  }

  // Numbers/dates/money/names are what the user must not miss (salary,
  // start date, deadline). highlightSegments splits text into plain
  // and fact segments for rendering; it never alters the text.
  const FACT_RE = new RegExp([
    String.raw`(?:[$€£]\s?\d[\d,.]*|\d[\d,.]*\s?(?:dollars?|usd|egp|pounds?|جنيه|دولار))`,
    String.raw`\d[\d,.]*\s?%`,
    String.raw`\b\d{1,2}[:.]\d{2}\s?(?:am|pm|صباحًا|مساءً)?\b`,
    String.raw`\b\d{4}-\d{2}-\d{2}\b`,
    String.raw`\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december|tomorrow|next week|next month)\b`,
    String.raw`(?:الاثنين|الثلاثاء|الأربعاء|الخميس|الجمعة|السبت|الأحد|بكرة|الأسبوع الجاي|الشهر الجاي)`,
    String.raw`\b\d[\d,.]*\s?(?:hours?|days?|weeks?|months?|years?|ساعات|ساعة|أيام|يوم|أسابيع|أسبوع|شهور|شهر|سنين|سنة)\b`,
    String.raw`[0-9٠-٩][0-9٠-٩,.]*`,
  ].join("|"), "gi");

  function highlightSegments(text) {
    const t = String(text || "");
    const segments = [];
    let last = 0;
    FACT_RE.lastIndex = 0;
    let m;
    while ((m = FACT_RE.exec(t)) !== null) {
      if (m.index > last) segments.push({ text: t.slice(last, m.index), fact: false });
      segments.push({ text: m[0], fact: true });
      last = m.index + m[0].length;
      if (m[0].length === 0) FACT_RE.lastIndex++;
    }
    if (last < t.length) segments.push({ text: t.slice(last), fact: false });
    return segments.length ? segments : [{ text: t, fact: false }];
  }

  // Long silence is a moment, not an error: after ~45s with no
  // speech, gently offer «عايز تسأل حاجة؟» once per silence period.
  function silenceState(input) {
    const lastSpeechAt = (input && input.lastSpeechAt) || 0;
    const nowMs = (input && input.nowMs) || 0;
    const thresholdMs = (input && input.thresholdMs) || 45000;
    if (!lastSpeechAt) return { silentMs: 0, suggestAsk: false };
    const silentMs = Math.max(0, nowMs - lastSpeechAt);
    return { silentMs, suggestAsk: silentMs >= thresholdMs };
  }

  // --- v23: cross-meeting memory + deeper meeting logic ---
  // the user uses this in MANY meetings: the tool must learn. Memory is
  // local-only (chrome.storage.local), bounded, written ONLY at
  // closing/export so live flow can never break, clearable/exportable
  // in settings. Lessons sent to Gemini next meeting are the bounded
  // context string below — disclosed in settings copy.
  const MEMORY_LIMITS = { meetings: 20, questions: 60, stuck: 30, speakers: 30, flags: 30 };
  function questionKey(text) {
    return normalizeText(text).toLowerCase().replace(/[^a-z0-9\u0600-\u06FF ]/g, " ")
      .split(/\s+/).filter((w) => w.length > 2 && !/^(the|a|an|is|are|do|does|did|you|your|what|how|can|could|would|please)$/.test(w))
      .sort().join(" ");
  }
  function tokenSet(text) { return new Set(questionKey(text).split(" ").filter(Boolean)); }
  function similarity(a, b) {
    const A = tokenSet(a), B = tokenSet(b);
    if (!A.size || !B.size) return 0;
    let hit = 0; A.forEach((w) => { if (B.has(w)) hit++; });
    return hit / Math.max(A.size, B.size);
  }
  // Difficulty: complex = long, multi-part, or clause-heavy. Reply
  // guidance: simple -> 1 short sentence; complex -> answer in parts.
  function questionDifficulty(text) {
    const t = normalizeText(text);
    const words = t.split(/\s+/).filter(Boolean).length;
    const parts = (t.match(/\?/g) || []).length;
    const clauses = (t.match(/\b(because|although|however|while|whereas|given that|in terms of|as well as)\b/gi) || []).length;
    const wh = (t.match(/\b(what|how|why|when|where|which|who)\b/gi) || []).length;
    const complex = words > 22 || parts > 1 || wh >= 3 || clauses >= 2 || (words > 14 && clauses >= 1);
    return { level: complex ? "complex" : "simple", words, parts,
      guidance: complex
        ? "This is a complex/multi-part question: reply in 2-3 very short sentences, one part per sentence, simple words."
        : "This is a simple question: reply in 1-2 very short simple sentences." };
  }
  const TOPICS = [
    ["salary", "المرتب", /\b(salary|stipend|pay|paid|compensation|rate|budget|money|dollars?|egp)\b/i],
    ["remote", "ريموت", /\b(remote|hybrid|office|on-?site|work from home|timezone|hours? per week)\b/i],
    ["tech", "تقني", /\b(react|next|typescript|javascript|node|api|database|state|component|deploy|performance|architecture|system design|code|testing|bug)\b/i],
    ["project", "مشروع", /\b(project|built|build|dashboard|marketplace|client|product|feature|portfolio)\b/i],
    ["team", "فريق", /\b(team|manager|mentor|standup|agile|scrum|review|feedback|culture)\b/i],
    ["process", "خطوات", /\b(next step|process|interview|round|task|assessment|schedule|start|contract|offer)\b/i],
    ["study", "دراسة", /\b(student|study|university|college|graduate|degree|course|learn)\b/i],
  ];
  function detectTopic(text) {
    const t = normalizeText(text);
    for (const [id, ar, re] of TOPICS) if (re.test(t)) return { id, ar };
    return null;
  }
  // Red flags the user's paid-only rule cares about. Gentle warning,
  // never an accusation: the other side may clarify.
  const RED_FLAGS = [
    ["unpaid", /\b(unpaid|no salary|without pay|volunteer|for exposure|exposure only)\b/i, "خلي بالك: الكلام فيه شغل من غير مرتب. اسأل عن الـstipend قبل ما توافق على أي حاجة."],
    ["fee", /\b(pay a fee|training fee|deposit|registration fee|pay us|investment required)\b/i, "خلي بالك: فيه طلب دفع فلوس. ما تدفعش حاجة عشان تشتغل، واسأل بوضوح."],
    ["commission", /\b(commission only|only commission|no base salary)\b/i, "خلي بالك: الدخل عمولة بس من غير أساسي. اسأل عن مرتب ثابت."],
    ["vague-pay", /\b(salary later|pay later|we will discuss salary later|competitive salary)\b/i, "المرتب لسه مش واضح. اسأل عن الرقم أو النطاق قبل الخطوة الجاية."],
  ];
  function detectRedFlags(text) {
    const t = normalizeText(text);
    return RED_FLAGS.filter(([, re]) => re.test(t)).map(([id, , ar]) => ({ id, ar }));
  }
  function meetingTimeState(input) {
    const startedAt = (input && input.startedAt) || 0;
    const nowMs = (input && input.nowMs) || 0;
    if (!startedAt) return { minutes: 0, suggestClosing: false };
    const minutes = Math.max(0, Math.floor((nowMs - startedAt) / 60000));
    return { minutes, suggestClosing: minutes >= 45 };
  }
  // Build one meeting's structured lessons from panel session data.
  function buildMeetingLessons(input) {
    const entries = (input && input.entries) || [];
    const own = (input && input.ownQuestions) || [];
    const theirs = entries.filter((e) => e && !e.self && e.question);
    return {
      id: (input && input.id) || "",
      at: (input && input.at) || 0,
      context: normalizeText(input && input.meetingContext).slice(0, 200),
      questions: theirs.slice(-30).map((e) => ({
        q: normalizeText(e.en).slice(0, 300), ar: normalizeText(e.ar).slice(0, 300),
        reply: normalizeText(e.replies && e.replies[0] && e.replies[0].en).slice(0, 300),
        topic: (detectTopic(e.en) || {}).id || "",
      })).filter((x) => x.q),
      ownQuestions: own.slice(-20).map((e) => normalizeText(e.en).slice(0, 200)).filter(Boolean),
      stuck: entries.filter((e) => e && (e.unclear || e.state === "failed"))
        .slice(-15).map((e) => normalizeText(e.en).slice(0, 200)).filter(Boolean),
      rescueUsed: Math.max(0, (input && input.rescueUsed) || 0),
      speakers: [...new Set(entries.map((e) => normalizeText(e && e.speaker))
        .filter((s) => s && s !== "Speaker" && !/^(أنت|انت|you)$/i.test(s)))].slice(0, 10),
      flags: extractFlags(entries).slice(-15).map((f) => ({ kind: f.kind, text: f.text.slice(0, 200) })),
      redFlags: [...new Set(entries.flatMap((e) => detectRedFlags(e && e.en).map((f) => f.id)))],
      note: normalizeText(input && input.note).slice(0, 500),
    };
  }
  function emptyMemory() {
    return { version: 1, meetings: [], questions: [], stuck: [], speakers: [], flags: [] };
  }
  // Merge one meeting into memory. Idempotent by meeting id (closing
  // then exporting must not double-count). Bounded everywhere.
  function mergeMeetingMemory(prev, meeting) {
    const mem = prev && prev.version === 1 ? JSON.parse(JSON.stringify(prev)) : emptyMemory();
    if (!meeting || !meeting.id) return mem;
    if (mem.meetings.some((m) => m.id === meeting.id)) return mem;
    mem.meetings.push({ id: meeting.id, at: meeting.at, context: meeting.context,
      questions: meeting.questions.length, rescueUsed: meeting.rescueUsed,
      redFlags: meeting.redFlags || [], note: meeting.note || "" });
    mem.meetings = mem.meetings.slice(-MEMORY_LIMITS.meetings);
    for (const item of meeting.questions || []) {
      const key = questionKey(item.q);
      const found = mem.questions.find((x) => x.key === key);
      if (found) { found.count++; found.lastAt = meeting.at;
        if (item.reply) found.reply = item.reply; if (item.ar) found.ar = item.ar; }
      else mem.questions.push({ key, q: item.q, ar: item.ar, reply: item.reply,
        topic: item.topic || "", count: 1, lastAt: meeting.at });
    }
    mem.questions.sort((a, b) => (b.count - a.count) || (b.lastAt - a.lastAt));
    mem.questions = mem.questions.slice(0, MEMORY_LIMITS.questions);
    mem.stuck = [...new Set([...(meeting.stuck || []), ...mem.stuck])].slice(0, MEMORY_LIMITS.stuck);
    for (const name of meeting.speakers || []) {
      const found = mem.speakers.find((s) => s.name === name);
      if (found) { found.count++; found.lastAt = meeting.at; }
      else mem.speakers.push({ name, count: 1, lastAt: meeting.at });
    }
    mem.speakers = mem.speakers.slice(-MEMORY_LIMITS.speakers);
    mem.flags = [...(meeting.flags || []), ...mem.flags].slice(0, MEMORY_LIMITS.flags);
    return mem;
  }
  function findRepeatedQuestion(memory, text) {
    if (!memory || !Array.isArray(memory.questions)) return null;
    let best = null;
    for (const item of memory.questions) {
      const score = similarity(text, item.q);
      if (score >= 0.6 && (!best || score > best.score)) best = { ...item, score };
    }
    return best;
  }
  // Bounded brain context for the next meeting (~1200 chars max).
  function memoryContextForBrain(memory) {
    if (!memory || !memory.meetings || !memory.meetings.length) return "";
    const lines = [`Past meeting lessons (local memory, ${memory.meetings.length} meeting(s)):`];
    memory.questions.slice(0, 6).forEach((x) =>
      lines.push(`- Asked before (${x.count}x): "${x.q}"${x.reply ? ` -> reply that worked: "${x.reply}"` : ""}`));
    if (memory.stuck.length) lines.push(`- Captions the user got stuck on: ${memory.stuck.slice(0, 4).join(" | ")}`);
    if (memory.speakers.length) lines.push(`- Known speakers: ${memory.speakers.slice(0, 6).map((s) => s.name).join(", ")}`);
    const notes = memory.meetings.map((m) => m.note).filter(Boolean).slice(-2);
    notes.forEach((n) => lines.push(`- the user note: ${n}`));
    return lines.join("\n").slice(0, 1200);
  }
  function memoryStats(memory) {
    if (!memory) return { meetings: 0, questions: 0, speakers: 0 };
    return { meetings: (memory.meetings || []).length,
      questions: (memory.questions || []).length,
      speakers: (memory.speakers || []).length };
  }

  const api = {
    normalizeText, isQuestion, isLikelySpeechCaption, createTracker,
    splitSentences, extractDelta, createSentenceTracker,
    createLiveTracker, withTimeout,
    isSelfSpeaker, hasSpeakerLabel, normalizeSpeakerLabel,
    isReplyEcho, isSuggestionEcho, isAskEcho,
    classifySentence, createTurnMachine, createAskMode,
    createWriteReplyMode,
    RESCUE_PHRASES, CLOSING_PHRASES, readinessState,
    detectClosingSignal, extractFlags, buildSessionSummary,
    buildFollowUpEmail, buildLessonsNote,
    captionConfidence, highlightSegments, silenceState,
    questionDifficulty, detectTopic, detectRedFlags, meetingTimeState,
    buildMeetingLessons, mergeMeetingMemory, findRepeatedQuestion,
    memoryContextForBrain, memoryStats, emptyMemory, MEMORY_LIMITS,
    createTranslationQueue, planJobs,
    isCaptionRegionLabel, extractLineFromParts, parseSpeakerBlock,
    isStructuralCaptionCandidate,
    stripTranslatedSpeaker, isArabicDominant, cleanCaptionParts,
    isCaptionRegionStale,
  };
  global.CaptionLogic = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof self !== "undefined" ? self : globalThis);
