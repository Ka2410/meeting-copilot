import { BRAIN, translatePrompt, replyPrompt, combinedPrompt, askPrompt, writeReplyPrompt } from "./brain.js";
import "./models.js"; // sets globalThis.MeetingModels (preset ids only)

const { sanitizeModel } = globalThis.MeetingModels;

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  migrateSettings();
  // Self-heal (v4): reloading an unpacked extension does NOT reinject
  // content scripts into already-open pages — the user's 14:48 screenshot
  // had captions on screen and a panel that had heard nothing. Inject
  // into every open Meet tab right away; the content script's guard
  // flag makes repeat injections harmless.
  injectIntoMeetTabs();
});

chrome.runtime.onStartup.addListener(() => injectIntoMeetTabs());

const MEET_URL = "https://meet.google.com/*";

async function injectIntoTab(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["src/caption-logic.js", "src/content.js"],
    });
    return true;
  } catch {
    return false; // tab closed, still loading, or not injectable
  }
}

async function injectIntoMeetTabs() {
  const tabs = await chrome.tabs.query({ url: MEET_URL }).catch(() => []);
  await Promise.all(tabs.map((tab) => injectIntoTab(tab.id)));
  return tabs.length;
}

// Meet tab finished loading or became active: make sure the script is in.
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete" && tab.url?.startsWith("https://meet.google.com/")) {
    injectIntoTab(tabId);
  }
});
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (tab?.url?.startsWith("https://meet.google.com/")) injectIntoTab(tabId);
});

// Panel connect button: inject into the active tab if it is Meet;
// otherwise inject any open Meet tabs and tell the panel plainly.
async function connectToMeet() {
  const [active] = await chrome.tabs
    .query({ active: true, currentWindow: true })
    .catch(() => []);
  if (active?.url?.startsWith("https://meet.google.com/")) {
    const ok = await injectIntoTab(active.id);
    return ok
      ? { connected: true }
      : { connected: false, reason: "inject-failed" };
  }
  const meetTabs = await injectIntoMeetTabs();
  return meetTabs
    ? { connected: false, reason: "meet-in-other-tab" }
    : { connected: false, reason: "no-meet-tab" };
}

// v1 stored a free-text model; the user typed "Gemini" and every request
// failed with a 400. Reset any non-preset value to the default silently.
async function migrateSettings() {
  const stored = await chrome.storage.local.get(["model"]);
  const clean = sanitizeModel(stored.model);
  if (stored.model !== clean) {
    await chrome.storage.local.set({ model: clean });
  }
}

async function getSettings() {
  const stored = await chrome.storage.local.get(["apiKey", "model"]);
  return {
    apiKey: stored.apiKey || "",
    model: sanitizeModel(stored.model),
  };
}

// Friendly Arabic errors only. Raw API payloads never reach the panel.
function friendlyError(status) {
  if (status === 400) {
    return "طلب الترجمة اترفض. غالبًا المفتاح أو النموذج غلط، راجع الإعدادات تحت.";
  }
  if (status === 401 || status === 403) {
    return "المفتاح مش مقبول. اتأكد إن مفتاح Gemini صح ولسه شغال، من الإعدادات تحت.";
  }
  if (status === 404) {
    return "النموذج المختار مش موجود عند جوجل. اختار نموذج تاني من الإعدادات تحت.";
  }
  if (status === 429) {
    return "وصلت لحد الاستخدام المجاني دلوقتي. استنى دقيقة وجرّب تاني.";
  }
  if (status >= 500) {
    return "خدمة الترجمة واقعة عند جوجل دلوقتي. جرّب بعد شوية.";
  }
  return "الترجمة ما وصلتش. جرّب تاني، ولو اتكررت راجع المفتاح في الإعدادات.";
}

class CopilotError extends Error {
  constructor(message) {
    super(message);
    this.friendly = true;
  }
}

async function callGemini(prompt, attempt = 0) {
  const { apiKey, model: chosen } = await getSettings();
  const models = (globalThis.MeetingModels?.MODELS || []).map((m) => m.id);
  const model = attempt === 0 ? chosen
    : (models.find((m) => m !== chosen) || chosen);
  if (!apiKey) {
    throw new CopilotError(
      "لسه مفيش مفتاح Gemini. افتح «السياق والإعدادات» تحت والصق مفتاحك هناك."
    );
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;
  let response;
  // v7 root-cause fix: v6 had NO timeout here. One hanging Gemini
  // request blocked the panel's queue worker forever and every card
  // stayed on «بيترجم…» (a real-meeting screenshot 2026-12-30 15:07). Abort at
  // 12s and surface one friendly line with a retry instead.
  const controller = new AbortController();
  const abortTimer = setTimeout(() => controller.abort(), 12000);
  try {
    response = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 1024, responseMimeType: "application/json" },
      }),
    });
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new CopilotError("الترجمة اتأخرت قوي ووقفناها. دوس «حاول تاني».");
    }
    if (attempt < 1) {
      await new Promise((r) => setTimeout(r, 800));
      return callGemini(prompt, attempt + 1);
    }
    throw new CopilotError("مفيش اتصال بالإنترنت يوصل لجوجل. اتأكد من النت وجرّب تاني.");
  } finally {
    clearTimeout(abortTimer);
  }
  if (!response.ok) {
    await response.text().catch(() => "");
    // v24: transient Google failures (429/5xx) and dead model (404)
    // retry once with backoff on a fallback model before surfacing.
    if (attempt < 2 && (response.status === 429 || response.status === 404 || response.status >= 500)) {
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      return callGemini(prompt, attempt + 1);
    }
    throw new CopilotError(friendlyError(response.status));
  }
  const data = await response.json().catch(() => null);
  const text =
    data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || "";
  try {
    return JSON.parse(text);
  } catch {
    throw new CopilotError("الرد رجع بصيغة مش مفهومة. جرّب تاني.");
  }
}

function handle(promise, sendResponse) {
  promise
    .then((result) => sendResponse({ ok: true, result }))
    .catch((error) =>
      sendResponse({
        ok: false,
        error: error?.friendly
          ? error.message
          : "حصلت مشكلة غير متوقعة. جرّب تاني.",
      })
    );
  return true;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "translate") {
    return handle(
      callGemini(translatePrompt(message.lines, message.meetingContext)),
      sendResponse
    );
  }
  if (message?.type === "readiness") {
    // v13 before-meeting glance: brain module actually loaded here.
    return handle(
      Promise.resolve({ brainLoaded: Boolean(BRAIN && BRAIN.length > 500) }),
      sendResponse
    );
  }
  if (message?.type === "test-key") {
    // v17 pre-meeting ping: prove key + model + network BEFORE the
    // real meeting, with the smallest possible Gemini call.
    return handle(
      (async () => {
        const { model } = await getSettings();
        await callGemini('Return JSON only: {"ok": true}');
        return { keyValid: true, model };
      })(),
      sendResponse
    );
  }
  if (message?.type === "panel-opened") {
    injectIntoMeetTabs();
    return false;
  }
  if (message?.type === "connect-meet") {
    return handle(connectToMeet(), sendResponse);
  }
  if (message?.type === "translate-reply") {
    // v5: one call returns translation + replies for a question line.
    return handle(
      callGemini(
        combinedPrompt(message.line, message.recentLines || [], message.meetingContext, message.guidance)
      ),
      sendResponse
    );
  }
  if (message?.type === "ask-phrase") {
    // v9 «عايز أسأل»: one call, 2 polite English phrasings of
    // the user's own question. Same timeout/friendly-error path.
    return handle(
      callGemini(askPrompt(message.question, message.recentLines || [], message.meetingContext)),
      sendResponse
    );
  }
  if (message?.type === "write-reply") {
    // v14 «أكتب ردي»: phrase the user's own reply idea for the current
    // question. Same timeout/friendly-error path as ask phrasing.
    return handle(
      callGemini(writeReplyPrompt(
        message.draft, message.question,
        message.recentLines || [], message.meetingContext)),
      sendResponse
    );
  }
  if (message?.type === "suggest-reply") {
    return handle(
      callGemini(replyPrompt(message.question, message.recentLines, message.meetingContext, message.guidance)),
      sendResponse
    );
  }
  return false;
});
