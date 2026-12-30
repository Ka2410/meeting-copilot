"use strict";

// v14 panel: «أكتب ردي» inside the action card under the suggested
// replies — same decision (what will I say). Static editor DOM that
// render() never rebuilds, so captions cannot wipe his draft/focus;
// a new question only adds a notice. His phrased reply is a third
// option marked «ردك», registered for echo recognition like the
// suggested replies.
// v13 panel: ask-mode echo lock. Once «عايز أسأل» phrasings are on
// screen, the user saying one is recognised (speaker label, or echo
// similarity when labels are missing) and only updates the slim
// «انت بتسأل» strip — never re-translated, never regenerated, and
// the phrasings stay until he dismisses them, their answer is
// translated, or a new other-side question takes focus.
// v10 panel: conversation-turn focus, direction before punctuation.
// Their question -> action card for this turn only; it stays while
// the user answers, then collapses when they resume. the user's OWN
// question never pins and never gets a reply to himself — it routes
// to «عايز أسأل» formulation and the tool waits for their answer.
// Statements are live understanding only. Follow-ups merge with a
// visible «سؤال 1 من 2» queue.
// v7 panel: think like a human interpreter, not a log.
// ONE live card. While someone speaks, only their English grows in
// place with a quiet «بيتكلم…». Nothing is translated until the
// sentence completes (punctuation or ~1.2s pause, decided by the
// content script's live tracker). Then ONE call: statement →
// translation only, reply area hidden; question → translation + 2
// replies together, automatically. Previous exchange collapses to
// one compact line; full history is folded at the bottom.
//
// Stuck-translation root cause (v6, a real-meeting screenshot 15:07): interim
// fragments were each translated, flooding a queue whose worker
// awaited a Gemini fetch with NO timeout — one hanging request
// blocked everything and every card stayed on «بيترجم…». v7 never
// translates fragments, runs one bounded call at a time, and every
// call has a timeout in the background (AbortController 12s) plus a
// panel-side race (15s), so failure always surfaces as one friendly
// Arabic line with «حاول تاني», never an eternal spinner.

const { MODELS, sanitizeModel } = window.MeetingModels;
const {
  withTimeout, createTurnMachine, createAskMode,
  createWriteReplyMode,
  RESCUE_PHRASES, CLOSING_PHRASES, readinessState, detectClosingSignal,
  buildSessionSummary, buildFollowUpEmail, buildLessonsNote,
  captionConfidence, highlightSegments, silenceState,
  questionDifficulty, detectTopic, detectRedFlags, meetingTimeState,
  buildMeetingLessons, mergeMeetingMemory, findRepeatedQuestion,
  memoryContextForBrain, memoryStats,
} = window.CaptionLogic;

const els = {};
[
  "statusDot", "statusText", "captureDiag", "connectRow", "connectBtn",
  "connectNote", "sendingToggle", "sendingLabel", "errorBanner",
  "errorText", "prevLine", "latestCard", "emptyState", "latestBody", "latestSpeaker",
  "latestBadge", "pinnedBadge", "dismissBtn", "latestInterim",
  "unclearBadge", "overlapBadge", "topicBadge", "repeatLine", "redFlagLine",
  "memoryStats", "exportMemoryBtn", "clearMemoryBtn",
  "latestEn", "latestAr", "liveStrip", "liveStripLabel", "liveStripText",
  "liveStripAr", "replyStep", "replies", "suggestBtn", "retryBtn",
  "writeReplyBtn", "writeReplyEditor", "writeReplyInput",
  "writeReplySubmit", "writeReplyClose", "writeReplyStatus",
  "writeReplyResult",
  "historySection", "history", "meetingContext", "apiKey", "model",
  "autoReply", "ignoreSelf", "sendingToggle2",
  "askBtn", "askPanel", "askInput", "askContext", "askSubmit", "askClose",
  "askStatus", "askResults", "askAnswer", "askAnswerText",
  "rescuePhrases", "closingBtn", "closingPanel",
  "preChecklist", "testKeyBtn", "testKeyStatus", "testKeyBtn2", "testKeyStatus2",
  "closingClose", "closingPhrases", "closingSummary", "followUpEmail",
  "copyEmailBtn", "lessonsNote", "exportSummaryBtn",
].forEach((id) => (els[id] = document.getElementById(id)));

// Completed sentences only. Entry: {id, speaker, en, ar, state,
// question, replies, at}
const session = []; // other-side completed sentences only
const ownQuestions = []; // the user's asked questions, for the summary
const machine = createTurnMachine({ ignoreSelf: true });
// v9 ask mode: own state, never touches the turn machine / pin.
const ask = createAskMode();
const writeReply = createWriteReplyMode();
let writeReplyResultSig = "";
let repliesSig = ""; let historySig = ""; // v22: live fragments must not rebuild reply/history DOM (focus, selection, battery)
let sawSpeech = false;
const cache = new Map(); // en -> {ar, replies}
let translating = null; // statement in flight (single-flight)
let translatingQuestion = null; // question lane runs in parallel
const pendingQueue = []; // completed sentences waiting their turn

let captionsFound = null;
let captureLayer = null;
let lastLineAt = 0;
let hasKey = null;
let lastErrorShown = "";
let lastStatusAt = 0;
let lastReinjectedAt = 0;
let brainLoaded = false;
let askAnswerEntry = null; // their answer in the reserved ask zone
let lastFocusId = null; // v17 «دورك» moment: flash once per new question
let lastSpeechAt = 0; // v17 silence affordance
let silenceHintFor = 0; // silence period already hinted (once, not nagging)
let keyPingOk = false; // v17 pre-meeting test ping passed
let askCollapseTimer = null;
let closingSuggested = false;
// v23 cross-meeting memory: loaded once, written ONLY at closing /
// export so live flow can never break. Local storage only.
let meetingMemory = null;
let meetingId = `m-${Date.now()}`;
let meetingStartedAt = 0;
let rescueUsed = 0;
function contextWithMemory() {
  const base = els.meetingContext.value.trim();
  const mem = memoryContextForBrain(meetingMemory);
  return [base, mem].filter(Boolean).join("\n");
}
async function loadMemory() {
  try {
    const stored = await chrome.storage.local.get(["meetingMemoryV1"]);
    meetingMemory = stored.meetingMemoryV1 || null;
  } catch { meetingMemory = null; }
  renderMemoryStats();
}
function renderMemoryStats() {
  if (!els.memoryStats) return;
  const st = memoryStats(meetingMemory);
  els.memoryStats.textContent = st.meetings
    ? `ذاكرة الميتنجات: ${st.meetings} ميتنج، ${st.questions} سؤال متعلم، ${st.speakers} متكلم معروف. محفوظة على جهازك بس، وملخصها بيتبعت مع طلبات الترجمة عشان الردود تتحسن.`
    : "ذاكرة الميتنجات: لسه فاضية. بتتحفظ على جهازك بس عند إقفال الميتنج، وملخصها بيتبعت مع طلبات الترجمة الجاية عشان الردود تتحسن.";
}
async function saveMemoryAtClosing() {
  if (!session.length && !ownQuestions.length) return;
  try {
    const lessons = buildMeetingLessons({
      id: meetingId, at: Date.now(), entries: session,
      ownQuestions, meetingContext: els.meetingContext.value.trim(),
      rescueUsed, note: els.lessonsNote?.value || "",
    });
    meetingMemory = mergeMeetingMemory(meetingMemory, lessons);
    await chrome.storage.local.set({ meetingMemoryV1: meetingMemory });
    renderMemoryStats();
  } catch { /* memory must never break closing */ }
}

const LAYER_NAMES = {
  jsname: "علامات Meet", region: "منطقة الكابشن",
  "aria-live": "النص الحي", structural: "الاحتياطي الشكلي",
};
const sendingOn = () => els.sendingToggle.checked;
// Main card: the pinned question if any, else the latest other-side
// statement. the user's own speech never becomes the main card.
const latest = () =>
  machine.state.focus || session[session.length - 1] || null;

function lastLineLabel() {
  if (!lastLineAt) return "";
  const secs = Math.max(0, Math.round((Date.now() - lastLineAt) / 1000));
  return secs < 20 ? "" : "مفيش كلام جديد من شوية";
}

function updateStatus() {
  // v18: statusbar = ONE short state word, never a truncated
  // sentence. The instruction/detail lives once, in the diag line.
  let dot = "dot-waiting", text;
  if (!sendingOn()) { dot = "dot-paused"; text = "الإرسال واقف"; }
  else if (hasKey === false) text = "المفتاح ناقص";
  else if (captionsFound === true) {
    dot = "dot-ok";
    text = machine.state.turn === "answering" ? "انت بتجاوب"
      : machine.state.turn === "awaiting-answer" ? "مستني إجابتهم"
      : machine.state.turn === "action" ? "دورك تجاوب"
      : "بيسمع";
  }
  else if (captionsFound === false) text = "الكابشن مش شغال";
  else text = "مستني Meet";
  els.statusDot.className = "dot " + dot;
  els.statusText.textContent = text;
  // v20: readiness is ONE line + at most ONE button. No checklist.
  if (els.testKeyBtn) {
    els.testKeyBtn.hidden = keyPingOk;
    els.testKeyBtn.textContent = hasKey === false
      ? "حط مفتاح Gemini الأول"
      : "اختبر المفتاح والاتصال";
  }
  els.closingBtn.classList.toggle("suggested", closingSuggested);
  const steps = document.getElementById("firstSteps");
  if (steps) steps.hidden = hasKey !== false;
  els.sendingLabel.textContent = sendingOn() ? "الإرسال شغال" : "الإرسال واقف";
  // v18: the single instruction/detail line. It never repeats the
  // state word above; it says exactly what to tap, or the one
  // useful detail (last speech / missing speaker labels).
  els.captureDiag.hidden = false;
  if (!sendingOn()) {
    els.captureDiag.textContent = "مفيش حاجة بتطلع من جهازك. شغّل مفتاح «الإرسال» اللي فوق عشان الترجمة تشتغل";
    els.captureDiag.className = "capture-diag bad";
  } else if (hasKey === false) {
    els.captureDiag.textContent = "خطوة واحدة: حط مفتاح Gemini من الإعدادات";
    els.captureDiag.className = "capture-diag bad";
  } else if (captionsFound === true && sawSpeech && !machine.state.labelsKnown) {
    els.captureDiag.textContent =
      "الكابشن شغال، بس أسماء المتكلمين مش ظاهرة فمش قادر أفرّق كلامك من كلامهم" +
      (lastLineLabel() ? ` — ${lastLineLabel()}` : "");
    els.captureDiag.className = "capture-diag bad";
  } else if (captionsFound === true) {
    els.captureDiag.textContent = !keyPingOk
      ? "الكابشن شغال — فاضل اختبار المفتاح"
      : (lastLineLabel() ? `جاهز ✓ — ${lastLineLabel()}` : "جاهز ✓");
    els.captureDiag.className = "capture-diag ok";
  } else if (captionsFound === false) {
    els.captureDiag.textContent = "دوس أيقونة CC تحت في Meet واختار لغة الكابشن إنجليزي";
    els.captureDiag.className = "capture-diag bad";
  } else {
    els.captureDiag.textContent = "افتح الميتنج في Meet ودوس أيقونة CC تحت عشان الكابشن يشتغل";
    els.captureDiag.className = "capture-diag";
  }
}

function showError(message) {
  if (!message || message === lastErrorShown) return;
  lastErrorShown = message;
  els.errorText.textContent = message;
  els.errorBanner.hidden = false;
}
function clearError() { lastErrorShown = ""; els.errorBanner.hidden = true; }
document.getElementById("errorDismiss").addEventListener("click", clearError);

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.append(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    ta.remove(); return ok;
  }
}

// --- Rendering: previous line → ONE live card → folded history ---

function replyNode(reply) {
  const item = document.createElement("div");
  item.className = "reply" + (reply.own ? " own" : "");
  const en = document.createElement("div");
  en.className = "en"; en.textContent = reply.en;
  const say = document.createElement("div");
  say.className = "say";
  say.textContent = reply.say ? `قولها: ${reply.say}` : "";
  const ar = document.createElement("div");
  ar.className = "ar"; ar.textContent = reply.ar;
  const copy = document.createElement("button");
  copy.type = "button"; copy.textContent = "نسخ الرد";
  copy.setAttribute("aria-label", `نسخ الرد: ${reply.en}`);
  copy.addEventListener("click", async () => {
    copy.textContent = await copyText(reply.en) ? "اتنسخ ✓" : "النسخ ما نفعش";
    setTimeout(() => (copy.textContent = "نسخ الرد"), 1500);
  });
  if (reply.own) {
    const badge = document.createElement("span");
    badge.className = "reply-own-badge";
    badge.textContent = reply.stale ? "ردك — لسؤال فات" : "ردك";
    item.append(badge);
  }
  item.append(en, say, ar, copy);
  return item;
}

// v17: numbers/dates/money highlighted in place — salary and start
// dates are what the user must not miss. Segments never alter text.
function renderFactText(el, text) {
  el.innerHTML = "";
  highlightSegments(text).forEach((seg) => {
    if (!seg.fact) { el.append(document.createTextNode(seg.text)); return; }
    const mark = document.createElement("mark");
    mark.className = "fact";
    mark.textContent = seg.text;
    el.append(mark);
  });
}

function questionTextOf(entry) {
  return (entry.questions || [entry]).map((q) => q.en).join(" ");
}
function questionKeyOf(entry) {
  return `${entry.id}|${questionTextOf(entry)}`;
}
// Echo registry: suggested replies + his own phrased reply, so
// saying any of them is recognised as the user answering.
function registerSuggestedReplies(entry) {
  const own = writeReply.state.result;
  machine.setSuggestedReplies([
    ...(entry?.replies || []),
    ...(own ? [own] : []),
  ]);
}
// Static editor zone: update text/visibility only. The input node
// is never rebuilt and its value is never overwritten while focused,
// so incoming captions cannot disturb typing.
function renderWriteReply() {
  const st = writeReply.state;
  els.writeReplyEditor.hidden = !st.open;
  els.writeReplyBtn.setAttribute("aria-expanded", String(st.open));
  els.writeReplyBtn.textContent = st.open ? "أكتب ردي ✓" : "أكتب ردي";
  if (document.activeElement !== els.writeReplyInput &&
      els.writeReplyInput.value !== st.draft) {
    els.writeReplyInput.value = st.draft;
  }
  els.writeReplySubmit.disabled = st.busy;
  els.writeReplyStatus.textContent = st.busy
    ? "…بيصيّغ ردك"
    : st.error || st.notice;
  els.writeReplyStatus.className =
    "write-reply-status" + (st.error ? " bad" : "");
  const sig = st.result
    ? `${st.result.en}|${st.result.say}|${st.result.note}|${st.result.stale}`
    : "";
  if (sig !== writeReplyResultSig) {
    writeReplyResultSig = sig;
    els.writeReplyResult.innerHTML = "";
    if (st.result) {
      els.writeReplyResult.append(replyNode({
        en: st.result.en, say: st.result.say,
        ar: st.result.note, own: true, stale: st.result.stale,
      }));
    }
  }
}

function render() {
  // v17 eye path: the whole panel knows whose turn it is; CSS
  // recedes non-essentials while the user speaks and quiets the reply
  // zone while they speak. Geometry never changes — only emphasis.
  document.body.dataset.turn = machine.state.turn;
  document.body.dataset.live = machine.state.live
    ? (machine.state.live.self ? "self" : "other") : "";
  const entry = latest();
  const pinned = machine.state.focus;
  const strip = machine.state.live;
  els.emptyState.hidden = Boolean(entry);
  els.latestBody.hidden = !entry;
  els.emptyState.classList.toggle("all-ready", keyPingOk && captionsFound === true);
  els.emptyState.classList.toggle("live-waiting", !entry && sawSpeech);

  // Previous exchange: one compact line. A collapsed ask phrasing
  // competes by recency with the previous action card.
  const prev = machine.state.prev;
  const askPrev = ask.state.previous;
  if (askPrev && askPrev.phrasings?.length &&
      (!prev || (askPrev.at || 0) >= (prev.at || 0))) {
    els.prevLine.hidden = false;
    els.prevLine.textContent = `سؤالك اللي فات: ${askPrev.phrasings[0].en}`;
  } else if (prev && prev.ar && prev !== entry) {
    els.prevLine.hidden = false;
    els.prevLine.textContent = `اللي فات: ${prev.ar}`;
  } else {
    els.prevLine.hidden = true;
  }

  if (entry) {
    els.latestSpeaker.textContent = entry.speaker;
    els.latestBadge.hidden = !entry.question;
    const qCount = (entry.questions || []).length;
    els.latestBadge.textContent = qCount > 1 ? `سؤال 1 من ${qCount}` : "سؤال";
    els.pinnedBadge.hidden = entry !== pinned;
    els.pinnedBadge.textContent = "دورك دلوقتي";
    // Garbled caption: say so instead of confident wrong meaning.
    const unclear = entry.unclear ??
      (captionConfidence(entry.en).level === "unclear");
    entry.unclear = unclear;
    els.unclearBadge.hidden = !unclear;
    if (unclear) els.pinnedBadge.hidden = true;
    els.overlapBadge.hidden =
      !(machine.state.overlapAt && Date.now() - machine.state.overlapAt < 8000);
    // v23 quiet logic signals: topic, repeated question, red flag.
    const topic = detectTopic(entry.en);
    els.topicBadge.hidden = !topic;
    els.topicBadge.textContent = topic ? topic.ar : "";
    const repeated = entry.question ? findRepeatedQuestion(meetingMemory, entry.en) : null;
    els.repeatLine.hidden = !repeated;
    if (repeated) els.repeatLine.textContent =
      `سألوك ده قبل كده (${repeated.count} مرة)${repeated.reply ? ` — الرد اللي اشتغل: ${repeated.reply}` : ""}`;
    const flags = detectRedFlags(entry.en);
    els.redFlagLine.hidden = !flags.length;
    if (flags.length) els.redFlagLine.textContent = flags[0].ar;
    // Rescue phrase highlighted exactly when he may need it.
    els.rescuePhrases.querySelectorAll(".rescue-phrase").forEach((btn, i) => {
      btn.classList.toggle("rescue-highlight", (unclear || entry.state === "failed") && i === 0);
    });
    // v26 the user order: rescue NEVER auto-opens. Unclear/failed only
    // highlights the rescue button; he alone opens/closes it.
    document.getElementById("rescueToggle")?.classList.toggle(
      "rescue-needed", unclear || entry.state === "failed");
    // «دورك» moment: one gentle ring when a new question lands.
    if (pinned && pinned.id !== lastFocusId) {
      lastFocusId = pinned.id;
      els.latestCard.classList.remove("turn-flash");
      void els.latestCard.offsetWidth;
      els.latestCard.classList.add("turn-flash");
      setTimeout(() => els.latestCard.classList.remove("turn-flash"), 900);
    }
    if (!pinned) lastFocusId = null;
    els.dismissBtn.hidden = entry !== pinned;
    els.latestInterim.hidden = true;
    renderFactText(els.latestEn, (entry.questions || [entry])
      .map((q) => q.en).join(" "));
    if (entry.state === "done") {
      renderFactText(els.latestAr, entry.ar);
      els.latestAr.className = "means";
    } else if (entry.state === "failed") {
      els.latestAr.textContent = "الترجمة ما وصلتش للجملة دي — جمل الإنقاذ تحت شغالة، ودوس «حاول تاني».";
      els.latestAr.className = "means pending";
    } else if (entry.state === "paused") {
      els.latestAr.textContent = "الإرسال واقف، فمفيش ترجمة. شغّله من فوق لو عايز.";
      els.latestAr.className = "means pending";
    } else {
      els.latestAr.textContent = "…بيترجم الجملة";
      els.latestAr.className = "means pending";
    }
    const showReplies = entry.question || (entry.replies || []).length > 0;
    els.replyStep.hidden = false; // reserved slot, visibility via class
    els.replyStep.classList.toggle("slot-empty", !showReplies);
    const rSig = showReplies
      ? entry.id + "|" + entry.state + "|" + (entry.replies || []).map((r) => r.en).join("~")
      : "";
    if (rSig !== repliesSig) {
      repliesSig = rSig;
      els.replies.innerHTML = "";
      if (showReplies) {
        if (entry.state === "pending") {
          const note = document.createElement("p");
          note.className = "replies-note";
          note.textContent = "…بيجهز الترجمة وردين تقدر تقولهم";
          els.replies.append(note);
        }
        (entry.replies || []).forEach((r) => els.replies.append(replyNode(r)));
      }
    }
    if (entry.question) {
      // New question while typing: draft preserved, notice shown.
      writeReply.onNewQuestion(questionKeyOf(entry), questionTextOf(entry));
    }
    renderWriteReply();
    els.retryBtn.hidden = entry.state !== "failed";
    // v13 reading stability: NEVER auto-scroll the action card.
    // Replies land in their reserved zone at a fixed position;
    // nothing moves under the user's eyes while he speaks them.
  }

  // Slim live strip: current speech, either side. Never overwrites pin.
  if (strip && strip.text && !(strip.entry && strip.entry === entry)) {
    els.liveStrip.hidden = false;
    els.liveStrip.className = "live-strip" + (strip.self ? " self" : "");
    els.liveStripLabel.textContent = strip.self
      ? (strip.asking ? "انت بتسأل"
        : strip.answering ? "انت بتجاوب" : "انت بتتكلم")
      : strip.entry ? strip.speaker : `${strip.speaker} بيتكلم…`;
    els.liveStripText.dir = "ltr";
    els.liveStripText.textContent = strip.text;
    els.liveStripAr.textContent =
      !strip.self && strip.entry
        ? strip.entry.state === "done" ? strip.entry.ar
          : strip.entry.state === "failed" ? "الترجمة ما وصلتش"
          : "…بيترجم"
        : "";
  } else if (document.body.classList.contains("silence-hint")) {
    // Long silence: gentle affordance in the reserved strip slot.
    els.liveStrip.hidden = false;
    els.liveStrip.className = "live-strip silence";
    els.liveStripLabel.textContent = "هدوء";
    els.liveStripText.dir = "rtl";
    els.liveStripText.textContent = "عايز تسأل حاجة؟ دوس «عايز أسأل» تحت";
    els.liveStripAr.textContent = "";
  } else {
    els.liveStrip.hidden = true;
  }

  // Folded history: other-side sentences except the main card.
  // v15 long meeting: render newest 60 history items only; the
  // full session stays in memory for summary/export.
  const past = session.filter((s) => s !== entry).slice(-60).reverse();
  els.historySection.hidden = past.length === 0;
  const hSig = past.map((x) => x.id + x.state).join("~");
  if (hSig !== historySig) {
  historySig = hSig;
  els.history.innerHTML = "";
  past.forEach((s) => {
    const item = document.createElement("article");
    item.className = "history-item";
    const speaker = document.createElement("div");
    speaker.className = "speaker";
    speaker.textContent = s.speaker + (s.question ? " · سؤال" : "");
    const said = document.createElement("div");
    said.className = "said"; said.textContent = s.en;
    const means = document.createElement("div");
    means.className = "means";
    means.textContent = s.state === "done" ? s.ar : "من غير ترجمة";
    item.append(speaker, said, means);
    (s.replies || []).forEach((r) => item.append(replyNode(r)));
    els.history.append(item);
  });
  }
  renderAskAnswer();
  updateStatus();
}

// Reserved answer zone below the ask phrasings: fixed geometry,
// text swaps only. Their answer never displaces the phrasings.
function renderAskAnswer() {
  if (!els.askAnswerText) return;
  const entry = askAnswerEntry;
  if (!entry) {
    els.askAnswerText.textContent = ask.state.locked
      ? "لسه مستني إجابتهم…"
      : "إجابتهم هتظهر هنا من غير ما الصياغات تتحرك.";
    return;
  }
  els.askAnswerText.textContent = entry.state === "done"
    ? `${entry.en} — ${entry.ar}`
    : entry.state === "failed"
      ? `${entry.en} — الترجمة ما وصلتش، الصياغات ثابتة فوق.`
      : `${entry.en} — …بيترجم`;
}

// Gentle collapse: fade/slide the ask panel, then release its zone.
// Transform/opacity only; toolbar and reading zones never jump.
function collapseAskVisual() {
  if (els.askPanel.hidden) { renderAsk(); return; }
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  els.askPanel.classList.add("collapsing");
  clearTimeout(askCollapseTimer);
  askCollapseTimer = setTimeout(() => {
    els.askPanel.classList.remove("collapsing");
    askAnswerEntry = null;
    renderAsk();
    render();
  }, reduced ? 0 : 240);
}
function cancelAskCollapseVisual() {
  clearTimeout(askCollapseTimer);
  els.askPanel.classList.remove("collapsing");
}

// --- One bounded call per completed sentence ---

function recentLines() {
  return session.slice(-8).map((s) => ({ speaker: s.speaker, text: s.en }));
}

async function callBackground(message) {
  // Panel-side race too: even if the service worker dies mid-call,
  // the panel settles within 15s with a friendly line, never hangs.
  return withTimeout(
    chrome.runtime.sendMessage(message),
    15000,
    () => new Error("الترجمة اتأخرت قوي ووقفناها. دوس «حاول تاني».")
  );
}

// Their answer arrived while ask phrasings were locked on screen:
// collapse them to the previous line only once the translation is
// actually shown. Failure/paused keeps the lock and the phrasings.
function maybeCollapseAsk(entry) {
  if (!entry?.collapseAskOnDone || entry.state !== "done") return;
  entry.collapseAskOnDone = false;
  if (machine.completeAskAnswer().action === "ask-collapsed") {
    ask.collapse("answer");
    collapseAskVisual();
  }
}

// v15: bounded cache (long meetings), keyed by meeting context so
// the same sentence in a different meeting never reuses old replies.
function cacheSet(key, entry) {
  cache.set(key, { ar: entry.ar, replies: entry.replies });
  while (cache.size > 200) cache.delete(cache.keys().next().value);
}

async function translateEntry(entry) {
  const cacheKey = els.meetingContext.value.trim() + "|" + entry.en;
  const hit = cache.get(cacheKey);
  if (hit) {
    entry.ar = hit.ar;
    entry.replies = entry.question ? hit.replies : [];
    entry.state = "done";
    maybeCollapseAsk(entry);
    render();
    return;
  }
  if (!sendingOn()) { entry.state = "paused"; render(); return; }
  if (navigator.onLine === false) {
    entry.state = "failed";
    showError("النت قطع. آخر ترجمة وجمل الإنقاذ ثابتين، وأول ما النت يرجع هحاول تاني لوحدي.");
    render();
    return;
  }
  entry.state = "pending";
  render();
  const wantReplies = entry.question && els.autoReply.checked;
  let response;
  try {
    response = await callBackground(
      wantReplies
        ? { type: "translate-reply",
            line: { speaker: entry.speaker, text: entry.en },
            recentLines: recentLines(),
            meetingContext: contextWithMemory(), guidance: questionDifficulty(entry.en).guidance }
        : { type: "translate",
            lines: [{ id: entry.id, speaker: entry.speaker, text: entry.en }],
            meetingContext: contextWithMemory(), guidance: questionDifficulty(entry.en).guidance }
    );
  } catch (error) {
    entry.state = "failed";
    showError(error?.message || "الترجمة ما وصلتش. دوس «حاول تاني».");
    render();
    return;
  }
  if (!response?.ok) {
    entry.state = "failed";
    showError(response?.error || "الترجمة ما وصلتش. دوس «حاول تاني».");
    render();
    return;
  }
  const result = response.result || {};
  entry.ar = wantReplies
    ? result.ar || ""
    : result.translations?.[0]?.ar || "";
  entry.replies = wantReplies
    ? (result.replies || []).map((en, i) => ({ en, ar: result.replies_ar?.[i] || "", say: result.replies_say?.[i] || "" }))
    : [];
  entry.state = entry.ar ? "done" : "failed";
  if (entry.state === "done") {
    if (entry.replies?.length) registerSuggestedReplies(entry);
    cacheSet(cacheKey, entry);
    clearError();
  } else {
    showError("الترجمة رجعت فاضية. دوس «حاول تاني».");
  }
  maybeCollapseAsk(entry);
  render();
  persistSession();
}

// Single-flight FIFO: sentences translate in order, each bounded by
// timeout, so the queue always drains.
async function pump() {
  // v19 simulation: «Great. And what is…?» — the question waited a
  // full statement translation before «دورك» replies even started.
  // Questions get their own lane; statements stay single-flight.
  const qi = pendingQueue.findIndex((e) => e.question);
  if (qi !== -1 && !translatingQuestion) {
    const entry = pendingQueue.splice(qi, 1)[0];
    translatingQuestion = entry;
    try { await translateEntry(entry); }
    finally { translatingQuestion = null; pump(); }
    if (!pendingQueue.some((e) => !e.question) || translating) return;
  }
  if (translating) return;
  const entry = pendingQueue.shift();
  if (!entry) return;
  if (entry.question && translatingQuestion) { pendingQueue.unshift(entry); return; }
  translating = entry;
  try { await translateEntry(entry); }
  finally { translating = null; pump(); }
}
function enqueue(entry) {
  // v15 speed under rapid speech: never queue the same entry twice
  // (retry + auto-retry used to double-call), questions jump ahead
  // of plain statements (the user is waiting to answer), and a long
  // plain backlog drops its oldest instead of translating stale
  // lines while the meeting has moved on.
  if (translating === entry || translatingQuestion === entry || pendingQueue.includes(entry)) return;
  if (entry.question) {
    const at = pendingQueue.findIndex((e) => !e.question);
    if (at === -1) pendingQueue.push(entry);
    else pendingQueue.splice(at, 0, entry);
  } else {
    pendingQueue.push(entry);
    const plain = pendingQueue.filter((e) => !e.question);
    if (plain.length > 8) {
      const drop = plain[0];
      pendingQueue.splice(pendingQueue.indexOf(drop), 1);
      drop.state = "done";
      drop.ar = drop.ar || "(اتخطت عشان الكلام كان سريع)";
    }
  }
  pump();
}

function onLive(line) {
  sawSpeech = true;
  lastSpeechAt = Date.now();
  document.body.classList.remove("silence-hint");
  machine.onLive(line);
  render();
}

// v15: session survives panel close / extension reload mid-meeting
// via chrome.storage.session (cleared when the browser closes, so
// nothing lingers on disk).
let persistTimer = null;
function persistSession() {
  if (!chrome.storage?.session) return;
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    chrome.storage.session.set({
      savedLessons: els.lessonsNote?.value || "",
      savedAskDraft: els.askInput?.value || "",
      savedSession: session.slice(-200).map((e) => ({
        speaker: e.speaker, en: e.en, ar: e.ar, state: e.state,
        question: e.question, replies: e.replies, at: e.at,
      })),
      savedOwnQuestions: ownQuestions.slice(-100),
    }).catch(() => {
      // Quota: keep the newest 60 sentences rather than losing all.
      chrome.storage.session.set({
        savedSession: session.slice(-60).map((e) => ({
          speaker: e.speaker, en: e.en, ar: e.ar, state: e.state,
          question: e.question, replies: [], at: e.at,
        })),
      }).catch(() => {});
    });
  }, 800);
}
async function restoreSession() {
  try {
    const saved = await chrome.storage.session.get(
      ["savedSession", "savedOwnQuestions", "savedLessons", "savedAskDraft"]);
    if (saved.savedLessons && els.lessonsNote) els.lessonsNote.value = saved.savedLessons;
    if (saved.savedAskDraft && els.askInput) els.askInput.value = saved.savedAskDraft;
    if (session.length || !saved.savedSession?.length) return;
    saved.savedSession.forEach((e, i) => session.push({
      id: `restored-${i}`,
      ...e, state: e.state === "pending" ? "failed" : e.state,
    }));
    (saved.savedOwnQuestions || []).forEach((q) => ownQuestions.push(q));
    sawSpeech = true;
    render();
  } catch { /* fresh start is fine */ }
}

function onSentence(line) {
  sawSpeech = true;
  if (!meetingStartedAt) meetingStartedAt = Date.now();
  lastSpeechAt = Date.now();
  document.body.classList.remove("silence-hint");
  const entry = {
    id: line.id,
    speaker: line.speaker || "Speaker",
    en: line.text,
    ar: "", state: "pending",
    question: Boolean(line.question),
    unclear: captionConfidence(line.text).level === "unclear",
    replies: [],
    at: Date.now(),
  };
  const result = machine.onSentence(entry);
  const { action } = result;
  if (action === "ask-echo" || action === "ask-echo-duplicate" ||
      action === "ask-locked-own-speech") {
    // He is saying the suggested question (or anything else) while
    // phrasings are locked on screen: slim indicator only. No
    // translation, no regenerated phrasings, panel untouched.
    render();
    return;
  }
  if (action === "own-question") {
    // Direction is outward: formulation help, never a reply to
    // himself, focus untouched. Wait for their answer.
    ownQuestions.push({ speaker: "أنت", en: entry.en, ar: "", question: true, self: true, at: entry.at });
    render();
    openAsk(entry.en);
    submitAsk();
    return;
  }
  if (action === "ignore-self" || action === "self-statement") {
    render();
    return;
  }
  if (result.askCollapsed) {
    // New other-side question took focus: phrasings collapse gently.
    ask.collapse("new-question");
    collapseAskVisual();
  }
  if (result.askCollapsePending) {
    entry.collapseAskOnDone = true;
    askAnswerEntry = entry; // reserved answer zone below phrasings
  }
  if (detectClosingSignal(entry.en)) closingSuggested = true;
  session.push(entry);
  render();
  enqueue(entry);
  persistSession();
}

els.sendingToggle2.addEventListener("change", () => {
  els.sendingToggle.checked = els.sendingToggle2.checked;
  els.sendingToggle.dispatchEvent(new Event("change"));
});
els.dismissBtn.addEventListener("click", () => {
  machine.dismiss();
  render();
});

els.retryBtn.addEventListener("click", () => {
  const entry = latest();
  if (!entry || entry.state !== "failed") return;
  clearError();
  enqueue(entry);
});

els.suggestBtn.addEventListener("click", async () => {
  const entry = latest();
  if (!entry) return;
  if (!sendingOn()) { showError("الإرسال واقف. شغّله من فوق لو عايز اقتراح رد."); return; }
  entry.state = "pending";
  render();
  let response;
  try {
    response = await callBackground({
      type: "translate-reply",
      line: { speaker: entry.speaker, text: entry.en },
      recentLines: recentLines(),
      meetingContext: contextWithMemory(), guidance: questionDifficulty(entry.en).guidance,
    });
  } catch (error) {
    entry.state = entry.ar ? "done" : "failed";
    showError(error?.message || "اقتراح الرد ما وصلش. جرّب تاني.");
    render();
    return;
  }
  if (!response?.ok) {
    entry.state = entry.ar ? "done" : "failed";
    showError(response?.error || "اقتراح الرد ما وصلش. جرّب تاني.");
    render();
    return;
  }
  entry.ar = response.result?.ar || entry.ar;
  entry.replies = (response.result?.replies || []).map((en, i) => ({
    en, ar: response.result?.replies_ar?.[i] || "",
    say: response.result?.replies_say?.[i] || "",
  }));
  entry.state = "done";
  if (entry.replies?.length) registerSuggestedReplies(entry);
  cacheSet(els.meetingContext.value.trim() + "|" + entry.en, entry);
  maybeCollapseAsk(entry);
  render();
});

// --- v14 «أكتب ردي»: his words, phrased simple ---
async function submitWriteReply() {
  const entry = latest();
  const submitted = writeReply.submit();
  renderWriteReply();
  if (!submitted || !entry) return;
  if (!sendingOn()) {
    writeReply.setError("الإرسال واقف. شغّله من فوق لو عايز صياغة.", submitted.requestId);
    renderWriteReply();
    return;
  }
  let response;
  try {
    response = await callBackground({
      type: "write-reply",
      draft: submitted.draft,
      question: questionTextOf(entry),
      recentLines: recentLines(),
      meetingContext: contextWithMemory(),
    });
  } catch (error) {
    writeReply.setError(error?.message || "الصياغة ما وصلتش. جرّب تاني.", submitted.requestId);
    renderWriteReply();
    return;
  }
  if (!response?.ok) {
    writeReply.setError(response?.error || "الصياغة ما وصلتش. جرّب تاني.", submitted.requestId);
    renderWriteReply();
    return;
  }
  const result = writeReply.setResult(
    response.result, submitted.requestId, submitted.questionKey);
  if (result) {
    registerSuggestedReplies(entry);
    clearError();
  }
  renderWriteReply();
}
els.writeReplyBtn.addEventListener("click", () => {
  const entry = latest();
  if (!entry?.question) return;
  if (writeReply.state.open) { writeReply.close(); renderWriteReply(); return; }
  writeReply.open(questionKeyOf(entry), questionTextOf(entry));
  renderWriteReply();
  els.writeReplyInput.focus();
  els.writeReplyInput.select();
});
els.writeReplyClose.addEventListener("click", () => {
  writeReply.close(); // draft + result kept for reopening
  renderWriteReply();
});
els.writeReplyInput.addEventListener("input", () => {
  writeReply.setDraft(els.writeReplyInput.value);
});
els.writeReplyInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") { event.preventDefault(); submitWriteReply(); }
  if (event.key === "Escape") {
    event.preventDefault();
    writeReply.close();
    renderWriteReply();
  }
});
els.writeReplySubmit.addEventListener("click", submitWriteReply);

// --- v9 «عايز أسأل»: the user's own question, phrased politely ---
// Separate panel; the pinned question/reply is never overwritten and
// listening continues underneath. After phrasings arrive the panel
// stays readable until the user dismisses it (× or Esc).
// v13: shown phrasings are registered with the turn machine for
// echo detection and state-locked. His speech while locked never
// reaches submitAsk again; only a manual typed submit replaces them.
function renderAsk() {
  // During the gentle collapse the phrasings stay painted while
  // fading; renderAsk must not yank them away mid-transition.
  if (els.askPanel.classList.contains("collapsing")) return;
  els.askPanel.hidden = !ask.state.open;
  els.askPanel.classList.toggle("locked", ask.state.locked);
  els.askSubmit.disabled = ask.state.busy;
  els.askStatus.textContent = ask.state.busy
    ? "…بيصيّغ سؤالك"
    : ask.state.error;
  els.askStatus.className = "ask-status" + (ask.state.error ? " bad" : "");
  els.askResults.innerHTML = "";
  ask.state.phrasings.forEach((p) => {
    els.askResults.append(replyNode({ en: p.en, ar: p.note, say: p.say }));
  });
}

function openAsk(prefill) {
  document.body.classList.add("panel-open");
  cancelAskCollapseVisual();
  closeClosing();
  ask.open();
  // v18: his spoken question is context, not selected input text.
  els.askContext.hidden = !prefill;
  els.askContext.textContent = prefill ? `سؤالك اللي قلته: ${prefill}` : "";
  els.askInput.value = "";
  renderAsk();
  els.askInput.focus();
}
function closeAsk() {
  document.body.classList.remove("panel-open");
  // Manual dismiss only. Collapsing the ask panel never collapses
  // the action card (machine.dismissAsk, not machine.dismiss).
  ask.collapse("dismiss");
  machine.dismissAsk();
  collapseAskVisual();
  render();
}

// Register shown phrasings for echo detection + state lock, or
// release the pending guard when phrasing failed/returned empty.
function syncAskLock() {
  if (ask.state.phrasings.length) {
    machine.setSuggestedAskPhrasings(ask.state.phrasings, ask.state.question);
  } else {
    machine.clearAskPending();
  }
}

async function submitAsk() {
  const question = ask.submit(els.askInput.value);
  renderAsk();
  if (!question) return;
  // Guard the in-flight request too: his speech while phrasing must
  // not trigger a second submit.
  machine.beginAsk(question);
  askAnswerEntry = null;
  if (!ownQuestions.length ||
      ownQuestions[ownQuestions.length - 1].en !== question) {
    ownQuestions.push({ speaker: "أنت", en: question, ar: "", question: true, self: true, at: Date.now() });
  }
  const requestId = ask.state.requestId;
  if (!sendingOn()) {
    ask.setError("الإرسال واقف. شغّله من فوق لو عايز صياغة.");
    syncAskLock();
    renderAsk();
    return;
  }
  let response;
  try {
    response = await callBackground({
      type: "ask-phrase",
      question,
      recentLines: recentLines(),
      meetingContext: contextWithMemory(),
    });
  } catch (error) {
    if (requestId !== ask.state.requestId) return; // superseded
    ask.setError(error?.message || "الصياغة ما وصلتش. جرّب تاني.", requestId);
    syncAskLock();
    renderAsk();
    return;
  }
  if (requestId !== ask.state.requestId) return; // superseded
  if (!response?.ok) {
    ask.setError(response?.error || "الصياغة ما وصلتش. جرّب تاني.", requestId);
    syncAskLock();
    renderAsk();
    return;
  }
  ask.setResult(response.result?.phrasings, requestId);
  syncAskLock();
  if (machine.state.askAnswerPending) ask.state.awaitingAnswer = false;
  if (!ask.state.error) clearError();
  renderAsk();
}

els.askBtn.addEventListener("click", () => openAsk());
document.querySelectorAll("[data-quick-ask]").forEach((btn) =>
  btn.addEventListener("click", () => {
    els.askInput.value = btn.dataset.quickAsk;
    submitAsk();
  }));
document.addEventListener("keydown", (event) => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "");
  if (event.altKey && !typing && event.code === "KeyA") {
    event.preventDefault(); openAsk(); return;
  }
  if (event.altKey && !typing && event.code === "KeyK") {
    event.preventDefault(); openClosing(); return;
  }
  if (event.key !== "Escape") return;
  if (!menuPanel.hidden) {
    menuPanel.hidden = true;
    document.getElementById("menuBtn")?.setAttribute("aria-expanded", "false");
    return;
  }
  if (writeReply.state.open) { writeReply.close(); renderWriteReply(); return; }
  if (!els.askPanel.hidden) { closeAsk(); return; }
  if (!els.closingPanel.hidden) closeClosing();
});
els.askClose.addEventListener("click", closeAsk);
els.askSubmit.addEventListener("click", submitAsk);
els.askInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") { event.preventDefault(); submitAsk(); }
  if (event.key === "Escape") { event.preventDefault(); closeAsk(); }
});

// --- v13 rescue strip: permanent, one glance/tap away ---
function renderRescue() {
  els.rescuePhrases.innerHTML = "";
  RESCUE_PHRASES.forEach((phrase) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "rescue-phrase";
    btn.title = "دوس للنسخ";
    const en = document.createElement("span");
    en.className = "rescue-en"; en.dir = "ltr"; en.lang = "en";
    en.textContent = phrase.en;
    const say = document.createElement("span");
    say.className = "rescue-say";
    say.textContent = `قولها: ${phrase.say}`;
    btn.append(en, say);
    btn.addEventListener("click", async () => {
      rescueUsed++;
      if (!await copyText(phrase.en)) { showError("النسخ ما نفعش — اقرأ الجملة من الشاشة."); return; }
      btn.classList.add("copied");
      setTimeout(() => btn.classList.remove("copied"), 1200);
    });
    els.rescuePhrases.append(btn);
  });
}

// --- v13 closing: close the meeting correctly, then summary ---
function summaryEntries() {
  return [
    ...session.map((e) => ({
      speaker: e.speaker, en: e.en, ar: e.ar,
      question: e.question, self: false, at: e.at,
    })),
    ...ownQuestions,
  ].sort((a, b) => (a.at || 0) - (b.at || 0));
}
function currentSummary() {
  return buildSessionSummary(summaryEntries(), els.meetingContext.value.trim());
}
function summaryMarkdown() {
  const summary = currentSummary();
  const lines = ["# ملخص الميتنج", ""];
  if (summary.meetingContext) lines.push(`السياق: ${summary.meetingContext}`, "");
  const section = (title, items, fmt) => {
    lines.push(`## ${title}`, "");
    if (!items.length) lines.push("- مفيش", "");
    items.forEach((item) => lines.push(`- ${fmt(item)}`));
    if (items.length) lines.push("");
  };
  section("أسئلة اتسألت ليك", summary.theirQuestions,
    (e) => `${e.speaker}: ${e.en}${e.ar ? ` — ${e.ar}` : ""}`);
  section("أسئلة انت سألتها", summary.ownQuestions, (e) => e.en);
  section("إجابات وكلام مهم", summary.answers,
    (e) => `${e.speaker}: ${e.en}${e.ar ? ` — ${e.ar}` : ""}`);
  section("أرقام ومواعيد وخطوات جاية", summary.flags,
    (f) => `[${f.kind}] ${f.text}`);
  lines.push("## إيميل شكر جاهز", "", buildFollowUpEmail(summary), "");
  lines.push(buildLessonsNote(summary), "");
  const note = els.lessonsNote.value.trim();
  if (note) lines.push("## ملحوظتك", "", note, "");
  lines.push("## سجل الجلسة", "");
  session.forEach((e) => {
    lines.push(`**${e.speaker}:** ${e.en}`,
      `> ${e.state === "done" ? e.ar : "(من غير ترجمة)"}`, "");
    (e.replies || []).forEach((r) => lines.push(`- رد مقترح: ${r.en}`));
    if (e.replies?.length) lines.push("");
  });
  return lines.join("\n");
}
function downloadMarkdown(filename, text) {
  const blob = new Blob([text], { type: "text/markdown" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
function renderClosing() {
  const summary = currentSummary();
  els.closingPhrases.innerHTML = "";
  CLOSING_PHRASES.forEach((phrase) =>
    els.closingPhrases.append(replyNode(phrase)));
  const box = els.closingSummary;
  box.innerHTML = "";
  const addList = (title, items) => {
    const h = document.createElement("p");
    h.className = "closing-list-title";
    h.textContent = `${title} (${items.length})`;
    box.append(h);
    if (!items.length) {
      const p = document.createElement("p");
      p.className = "closing-empty";
      p.textContent = "مفيش";
      box.append(p);
      return;
    }
    const ul = document.createElement("ul");
    items.forEach((text) => {
      const li = document.createElement("li");
      li.textContent = text;
      ul.append(li);
    });
    box.append(ul);
  };
  addList("أسئلة اتسألت لك", summary.theirQuestions.map((e) => e.ar || e.en));
  addList("أسئلة انت سألتها", summary.ownQuestions.map((e) => e.en));
  addList("أرقام ومواعيد وخطوات جاية",
    summary.flags.map((f) => f.text));
  els.followUpEmail.textContent = buildFollowUpEmail(summary);
  if (!els.lessonsNote.value) {
    els.lessonsNote.placeholder = buildLessonsNote(summary);
  }
}
function openClosing() {
  saveMemoryAtClosing();
  document.body.classList.add("panel-open");
  // Meeting is ending: ask phrasings collapse, closing zone takes
  // the anchored bottom slot. Reading zones above do not move.
  cancelAskCollapseVisual();
  if (ask.state.open || machine.state.askLocked || machine.state.askPending) {
    ask.collapse("dismiss");
    machine.dismissAsk();
  }
  askAnswerEntry = null;
  els.askPanel.hidden = true;
  closingSuggested = false;
  renderClosing();
  els.closingPanel.hidden = false;
  updateStatus();
}
function closeClosing() {
  if (els.closingPanel) els.closingPanel.hidden = true;
  if (els.askPanel.hidden) document.body.classList.remove("panel-open");
}
els.closingBtn.addEventListener("click", openClosing);
els.closingClose.addEventListener("click", closeClosing);
els.copyEmailBtn.addEventListener("click", async () => {
  els.copyEmailBtn.textContent = await copyText(els.followUpEmail.textContent) ? "اتنسخ ✓" : "النسخ ما نفعش";
  setTimeout(() => (els.copyEmailBtn.textContent = "نسخ الإيميل"), 1500);
});
els.exportSummaryBtn.addEventListener("click", () => {
  saveMemoryAtClosing();
  downloadMarkdown("meeting-summary.md", summaryMarkdown());
});

els.sendingToggle.addEventListener("change", () => {
  els.sendingToggle2.checked = els.sendingToggle.checked;
  render();
  if (sendingOn()) {
    session.filter((s) => s.state === "paused").forEach(enqueue);
  }
});

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "caption-line") {
    lastLineAt = Date.now();
    if (message.line.kind === "live") onLive(message.line);
    else onSentence(message.line);
  }
  if (message?.type === "captions-status") {
    captionsFound = message.found;
    captureLayer = message.layer || null;
    if (message.lastLineAt) lastLineAt = Math.max(lastLineAt, message.lastLineAt);
    lastStatusAt = Date.now();
    els.connectRow.hidden = true;
    els.connectNote.textContent = "";
    updateStatus();
  }
});

// Settings: preset model dropdown only, auto-reply toggle persisted.
async function initSettings() {
  MODELS.forEach((m) => {
    const option = document.createElement("option");
    option.value = m.id;
    option.textContent = m.label;
    els.model.append(option);
  });
  const stored = await chrome.storage.local.get(["apiKey", "model", "autoReply", "ignoreSelf", "meetingContext"]);
  if (stored.meetingContext) els.meetingContext.value = stored.meetingContext;
  const cleanModel = sanitizeModel(stored.model);
  if (stored.model !== cleanModel) await chrome.storage.local.set({ model: cleanModel });
  els.model.value = cleanModel;
  els.apiKey.value = stored.apiKey || "";
  els.autoReply.checked = stored.autoReply !== false;
  els.ignoreSelf.checked = stored.ignoreSelf !== false;
  machine.setIgnoreSelf(els.ignoreSelf.checked);
  hasKey = Boolean(stored.apiKey);
  try {
    const readiness = await chrome.runtime.sendMessage({ type: "readiness" });
    brainLoaded = Boolean(readiness?.ok && readiness.result?.brainLoaded);
  } catch { brainLoaded = false; }
  updateStatus();
}
els.autoReply.addEventListener("change", async () => {
  await chrome.storage.local.set({ autoReply: els.autoReply.checked });
  render();
});
els.ignoreSelf.addEventListener("change", async () => {
  machine.setIgnoreSelf(els.ignoreSelf.checked);
  await chrome.storage.local.set({ ignoreSelf: els.ignoreSelf.checked });
  render();
});
document.getElementById("saveSettings").addEventListener("click", async () => {
  const apiKey = els.apiKey.value.trim();
  await chrome.storage.local.set({
    apiKey, model: sanitizeModel(els.model.value),
    autoReply: els.autoReply.checked,
    ignoreSelf: els.ignoreSelf.checked,
    meetingContext: els.meetingContext.value.trim(),
  });
  keyPingOk = false; // a changed key must re-prove itself
  hasKey = Boolean(apiKey);
  clearError();
  updateStatus();
  els.statusText.textContent = hasKey
    ? "الإعدادات اتحفظت — جاهز للميتنج"
    : "الإعدادات اتحفظت، بس لسه مفيش مفتاح";
  // Sentences that failed for lack of a key retry themselves.
  if (hasKey) session.filter((s) => s.state === "failed").forEach(enqueue);
});

document.getElementById("clearBtn").addEventListener("click", () => {
  if (session.length &&
      !confirm("تمسح الجلسة كلها؟ الملخص والترجمات هيروحوا.")) return;
  cache.clear();
  chrome.storage?.session?.remove(
    ["savedSession", "savedOwnQuestions", "savedLessons", "savedAskDraft"]).catch(() => {});
  session.length = 0;
  ownQuestions.length = 0;
  closingSuggested = false;
  meetingId = `m-${Date.now()}`;
  meetingStartedAt = 0;
  rescueUsed = 0;
  askAnswerEntry = null;
  cancelAskCollapseVisual();
  closeClosing();
  els.lessonsNote.value = "";
  machine.reset();
  ask.reset();
  writeReply.reset();
  writeReplyResultSig = "";
  renderAsk();
  sawSpeech = false;
  lastSpeechAt = 0;
  silenceHintFor = 0;
  document.body.classList.remove("silence-hint");
  pendingQueue.length = 0;
  clearError();
  render();
});

document.getElementById("exportBtn").addEventListener("click", () =>
  downloadMarkdown("meeting-summary.md", summaryMarkdown()));

// Self-heal: inject on panel open; watchdog re-injects if the
// heartbeat stops, then shows the manual connect button.
chrome.runtime.sendMessage({ type: "panel-opened" }).catch(() => {});
setInterval(() => {
  const now = Date.now();
  // v17 silence: hint once per quiet period, only while listening.
  if (sawSpeech && machine.state.turn === "listening" &&
      els.askPanel.hidden && els.closingPanel.hidden &&
      silenceState({ lastSpeechAt, nowMs: now }).suggestAsk &&
      silenceHintFor !== lastSpeechAt) {
    silenceHintFor = lastSpeechAt;
    document.body.classList.add("silence-hint");
    render();
  }
  if (meetingTimeState({ startedAt: meetingStartedAt, nowMs: now }).suggestClosing &&
      !closingSuggested && session.length) {
    closingSuggested = true; // 45+ min: gentle closing affordance
    updateStatus();
  }
  if (els.overlapBadge && !els.overlapBadge.hidden &&
      now - machine.state.overlapAt >= 8000) {
    els.overlapBadge.hidden = true;
  }
  if (lastStatusAt && now - lastStatusAt < 7000) { updateStatus(); return; }
  if (now - lastReinjectedAt > 10000) {
    lastReinjectedAt = now;
    chrome.runtime.sendMessage({ type: "panel-opened" }).catch(() => {});
  }
  if (!lastStatusAt || now - lastStatusAt > 12000) els.connectRow.hidden = false;
}, 3000);

els.connectBtn.addEventListener("click", async () => {
  els.connectBtn.disabled = true;
  els.connectNote.textContent = "بنوصّل بصفحة الميتنج…";
  let response;
  try {
    response = await chrome.runtime.sendMessage({ type: "connect-meet" });
  } catch { response = null; }
  els.connectBtn.disabled = false;
  const result = response?.result;
  if (response?.ok && result?.connected) {
    els.connectNote.textContent = "اتوصّلنا — استنى ثانيتين وهيظهر الكلام هنا.";
  } else if (result?.reason === "meet-in-other-tab") {
    els.connectNote.textContent =
      "التبويب اللي انت عليه مش Meet، بس لقينا ميتنج مفتوح في تبويب تاني ووصّلنا بيه. روح لتبويب الميتنج.";
  } else if (result?.reason === "no-meet-tab") {
    els.connectNote.textContent =
      "مفيش صفحة Google Meet مفتوحة أصلًا. افتح الميتنج الأول وبعدين دوس الزرار.";
  } else {
    els.connectNote.textContent =
      "التوصيل ما نفعش. جرّب تحدّث صفحة الميتنج مرة واحدة (F5) وبعدين دوس الزرار.";
  }
});

// v17 reliability for a real meeting today: prove the key before
// going live; degrade gracefully if network/Gemini fails mid-meeting.
async function testKey() {
  const statuses = [els.testKeyStatus, els.testKeyStatus2].filter(Boolean);
  statuses.forEach((el) => { el.textContent = "…بنختبر المفتاح والاتصال"; el.className = "test-key-status"; });
  [els.testKeyBtn, els.testKeyBtn2].forEach((b) => { if (b) b.disabled = true; });
  let response;
  try {
    response = await callBackground({ type: "test-key" });
  } catch (error) {
    response = { ok: false, error: error?.message };
  }
  [els.testKeyBtn, els.testKeyBtn2].forEach((b) => { if (b) b.disabled = false; });
  if (response?.ok && response.result?.keyValid) {
    keyPingOk = true;
    hasKey = true;
    clearError();
    statuses.forEach((el) => {
      el.textContent = "المفتاح شغال والاتصال تمام — جاهز للميتنج ✓";
      el.className = "test-key-status ok";
    });
    session.filter((x) => x.state === "failed").forEach(enqueue);
  } else {
    keyPingOk = false;
    statuses.forEach((el) => {
      el.textContent = response?.error || "الاختبار فشل. راجع المفتاح في الإعدادات.";
      el.className = "test-key-status bad";
    });
  }
  updateStatus();
}
els.testKeyBtn?.addEventListener("click", () => hasKey === false ? openFold("settingsDetails") : testKey());
els.preChecklist?.querySelector('[data-check="ping"]')
  ?.addEventListener("click", () => { if (!keyPingOk) testKey(); });
els.testKeyBtn2?.addEventListener("click", testKey);

window.addEventListener("offline", () => {
  showError("النت قطع. آخر ترجمة وجمل الإنقاذ ثابتين قدامك، والجلسة محفوظة.");
  updateStatus();
});
window.addEventListener("online", () => {
  clearError();
  showError("النت رجع — بنحاول تاني في اللي فشل.");
  setTimeout(clearError, 4000);
  session.filter((x) => x.state === "failed").forEach(enqueue);
  if (hasKey && !keyPingOk) testKey();
});
// Panel reopened / tab switched back: re-heal the Meet connection.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    chrome.runtime.sendMessage({ type: "panel-opened" }).catch(() => {});
    updateStatus();
    render();
  }
});
// Autosave: context survives panel close; session re-persists on a
// timer too, not only on new sentences (no data loss mid-meeting).
let contextTimer = null;
els.meetingContext.addEventListener("input", () => {
  clearTimeout(contextTimer);
  contextTimer = setTimeout(() =>
    chrome.storage.local.set({ meetingContext: els.meetingContext.value }).catch(() => {}), 600);
});
els.lessonsNote?.addEventListener("input", persistSession);
els.askInput?.addEventListener("input", persistSession);
setInterval(persistSession, 30000);
// Battery warning in the checklist when the API exists.
navigator.getBattery?.().then((battery) => {
  const check = () => {
    const li = els.preChecklist?.querySelector('[data-check="power"]');
    if (!li) return;
    const low = !battery.charging && battery.level < 0.25;
    li.classList.toggle("warn", low);
    const main = li.querySelector(".check-main");
    const action = li.querySelector(".check-action");
    if (main) main.textContent = low
      ? `البطارية ${Math.round(battery.level * 100)}% بس`
      : "الشاحن متوصل والنت ثابت";
    if (action) action.textContent = low
      ? "وصّل الشاحن قبل الميتنج"
      : "وصّل الشاحن، وبعدين دوس هنا للتأكيد";
    if (battery.charging || battery.level >= 0.5) {
      li.classList.add("ok"); li.setAttribute("aria-pressed", "true");
    }
  };
  battery.addEventListener("levelchange", check);
  battery.addEventListener("chargingchange", check);
  check();
}).catch(() => {});

// v18 manual checklist items (mic/power): the user taps to confirm.
// Unchecked manual items show «!» + instruction, never a vague ○.
els.preChecklist?.querySelectorAll("li.manual").forEach((li) => {
  const toggle = () => {
    const ok = li.classList.toggle("ok");
    li.setAttribute("aria-pressed", String(ok));
    render();
  };
  li.addEventListener("click", toggle);
  li.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); toggle(); }
  });
});

// v20: one thing at a time — rescue and menu stay folded until tapped.
function setRescueOpen(open) {
  els.rescuePhrases.hidden = !open;
  document.getElementById("rescueToggle")?.setAttribute("aria-expanded", String(open));
}
document.getElementById("rescueToggle")?.addEventListener("click", () => {
  setRescueOpen(els.rescuePhrases.hidden);
});
const menuPanel = document.getElementById("menuPanel");
document.getElementById("menuBtn")?.addEventListener("click", (e) => {
  menuPanel.hidden = !menuPanel.hidden;
  e.currentTarget.setAttribute("aria-expanded", String(!menuPanel.hidden));
});
function openFold(which) {
  menuPanel.hidden = true;
  document.body.classList.add("fold-open");
  const details = document.getElementById(which);
  if (details) { details.hidden = false; details.open = true; details.scrollIntoView({block:"nearest"}); }
}
document.getElementById("settingsBtn")?.addEventListener("click", () => openFold("settingsDetails"));
document.getElementById("historyBtn")?.addEventListener("click", () => openFold("historySection"));

document.getElementById("toggleKeyBtn")?.addEventListener("click", (e) => {
  const show = els.apiKey.type === "password";
  els.apiKey.type = show ? "text" : "password";
  e.currentTarget.textContent = show ? "إخفاء" : "إظهار";
  e.currentTarget.setAttribute("aria-pressed", String(show));
});
const versionLine = document.getElementById("versionLine");
if (versionLine) {
  const v = chrome.runtime.getManifest?.().version;
  versionLine.textContent = v ? `النسخة ${v} — Alt+A سؤال · Alt+K إقفال · Esc قفل` : "";
}
els.exportMemoryBtn?.addEventListener("click", () =>
  downloadMarkdown("meeting-memory.json", JSON.stringify(meetingMemory || {}, null, 2)));
els.clearMemoryBtn?.addEventListener("click", async () => {
  if (!confirm("تمسح ذاكرة الميتنجات كلها من الجهاز؟")) return;
  meetingMemory = null;
  await chrome.storage.local.remove(["meetingMemoryV1"]).catch(() => {});
  renderMemoryStats();
});
renderRescue();
loadMemory();
initSettings();
restoreSession();
render();
