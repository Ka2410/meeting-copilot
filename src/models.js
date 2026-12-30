// Preset Gemini model ids only. No free-text model names anywhere:
// v1 let the user type "Gemini" and the API rejected it with a 400.
// Loaded as a classic script in the side panel (global MeetingModels),
// side-effect imported by the background module, required by node tests.
(function (global) {
  "use strict";

  const MODELS = [
    { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite — الأسرع (افتراضي)" },
    { id: "gemini-3.6-flash", label: "Gemini 3.6 Flash — أدق شوية" },
    { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash — الأقوى في الفلاش" },
  ];
  const DEFAULT_MODEL = MODELS[0].id;

  function isValidModel(id) {
    return MODELS.some((m) => m.id === id);
  }

  // Any stored value that is not a preset (e.g. "Gemini" from v1)
  // silently resets to the default instead of breaking every request.
  function sanitizeModel(id) {
    return isValidModel(id) ? id : DEFAULT_MODEL;
  }

  const api = { MODELS, DEFAULT_MODEL, isValidModel, sanitizeModel };
  global.MeetingModels = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof self !== "undefined" ? self : globalThis);
