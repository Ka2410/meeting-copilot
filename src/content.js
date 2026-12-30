// Content script: reads Google Meet live captions from the page DOM.
// No audio capture, no recording. v5 sends interim updates as well as
// finalized lines (stable line id), so no spoken line waits for a
// stability timeout before the panel can show and translate it.
//
// v3 layered caption-region detection (a real-meeting screenshot 2026-12-30 14:45:
// caption visible on screen, v2 panel waiting — Meet's obfuscated class
// names never matched [class*="caption"]):
//   1. jsname attributes (tgaKEf window, YSxPC speaker blocks)
//   2. role="region" with a caption aria-label (English + Arabic UI)
//   3. aria-live="polite" regions containing plausible English speech
//   4. structural fallback: bottom-of-viewport block with avatar + speech
// Announcement filtering from v2 stays: only English speech lines pass.
(function () {
  "use strict";
  // Double-injection guard (v4): background injects this script into
  // already-open Meet tabs after an extension reload, and also on panel
  // open / tab activation. The flag lives in this isolated world, so a
  // repeat injection of the same version exits, while a fresh injection
  // after a reload (new isolated world, flag absent) runs normally.
  if (window.__meetingCopilotInjected) return;
  window.__meetingCopilotInjected = true;
  const Logic = self.CaptionLogic;
  const tracker = Logic.createLiveTracker(); // v7: one live line, completed sentences only
  let lastScanAt = 0;
  let stabilityTimer = null;
  let lastSnapshot = "";
  let lastStatusKey = null;
  let structuralCache = null;
  let regionCache = null; // {el, layer} — reused between full rescans
  let lastLineAt = 0; // last interim/final line sent, for diagnostics

  function isAnnouncementRegion(el) {
    const role = el.getAttribute && el.getAttribute("role");
    if (role === "alert" || role === "status") return true;
    return Boolean(el.closest && el.closest('[role="alert"], [role="status"]'));
  }

  function visible(el) {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function textWithoutControls(node) {
    // v25 heavy-load: cloning + innerText forced layout on every
    // part of every scan in a 140-person meeting. textContent is
    // layout-free; clone only when controls actually exist.
    if (!node.querySelector('button, [role="button"], input, select, textarea')) {
      return (node.textContent || "").trim();
    }
    const clone = node.cloneNode(true);
    clone
      .querySelectorAll('button, [role="button"], input, select, textarea')
      .forEach((n) => n.remove());
    return (clone.textContent || "").trim();
  }

  function hasSpeechText(el) {
    return textWithoutControls(el)
      .split(/\n+/)
      .some((line) => Logic.isLikelySpeechCaption(line));
  }

  // Layer 1: jsname. tgaKEf is the caption window; YSxPC speaker blocks
  // alone also count if the window attribute changed.
  function findByJsname() {
    const win = document.querySelector('[jsname="tgaKEf"]');
    if (win && !isAnnouncementRegion(win)) return win;
    const blocks = document.querySelectorAll('[jsname="YSxPC"]');
    for (const block of blocks) {
      if (!isAnnouncementRegion(block) && block.parentElement) {
        return block.parentElement;
      }
    }
    return null;
  }

  // Layer 2: role="region" whose aria-label names captions, English or
  // Arabic (the user's Meet UI is Arabic). An empty region still counts:
  // captions are on, nobody has spoken yet.
  function findByRegionLabel() {
    const regions = document.querySelectorAll('[role="region"][aria-label]');
    for (const el of regions) {
      if (isAnnouncementRegion(el)) continue;
      if (Logic.isCaptionRegionLabel(el.getAttribute("aria-label"))) return el;
    }
    return null;
  }

  // Layer 3: aria-live="polite" only, and only when it holds plausible
  // English speech — Arabic announcement regions never claim "found"
  // (that was v2's false green dot).
  function findByAriaLive() {
    const regions = document.querySelectorAll('[aria-live="polite"]');
    for (const el of regions) {
      if (isAnnouncementRegion(el) || !visible(el)) continue;
      if (hasSpeechText(el)) return el;
    }
    return null;
  }

  // Layer 4: structural. Smallest bottom-of-viewport block containing an
  // avatar image and English speech, excluding the control bar.
  function findStructural() {
    if (structuralCache && structuralCache.isConnected && hasSpeechText(structuralCache)) {
      return structuralCache;
    }
    structuralCache = null;
    const vh = window.innerHeight;
    let best = null;
    let bestArea = Infinity;
    for (const el of document.querySelectorAll("div")) {
      if (isAnnouncementRegion(el)) continue;
      if (!el.querySelector("img")) continue;
      const rect = el.getBoundingClientRect();
      const ok = Logic.isStructuralCaptionCandidate({
        top: rect.top,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
        viewportHeight: vh,
        hasAvatar: true,
        buttonCount: el.querySelectorAll('button, [role="button"]').length,
        text: textWithoutControls(el),
      });
      if (!ok) continue;
      const area = rect.width * rect.height;
      if (area < bestArea) {
        bestArea = area;
        best = el;
      }
    }
    structuralCache = best;
    return best;
  }

  function findCaptionRegion(forceRescan) {
    // v25 stale DOM: Meet replaces the caption node; the old one can
    // stay connected but empty/hidden while visible captions live in
    // a new node, and the tool missed current lines. Cheap layers
    // (jsname/region) re-run on heartbeat; the expensive structural
    // walk stays throttled by the caller. A cached region that is
    // disconnected, hidden, or empty while a fresh region carries
    // speech is stale and replaced.
    const cached = regionCache;
    if (!forceRescan && cached && cached.el.isConnected && visible(cached.el)) {
      return cached;
    }
    const cheap = [["jsname", findByJsname], ["region", findByRegionLabel],
      ["aria-live", findByAriaLive]];
    for (const [layer, find] of cheap) {
      const el = find();
      if (!el) continue;
      if (cached && el !== cached.el) {
        const stale = Logic.isCaptionRegionStale(
          { isConnected: cached.el.isConnected, visible: visible(cached.el),
            empty: !(cached.el.textContent || "").trim() },
          { hasSpeech: hasSpeechText(el), sameEl: false });
        if (!stale && cached.el.isConnected) return cached;
      }
      regionCache = { el, layer };
      return regionCache;
    }
    if (cached && cached.el.isConnected && visible(cached.el)) return cached;
    const el = findStructural();
    regionCache = el ? { el, layer: "structural" } : null;
    return regionCache;
  }

  // Speaker blocks via jsname: YSxPC per speaker (r4nke name, bVV8Bd
  // text), dsyhDe rows in some Meet versions.
  function extractJsnameLines(region) {
    const blocks = region.querySelectorAll('[jsname="YSxPC"], [jsname="dsyhDe"]');
    const lines = [];
    blocks.forEach((block) => {
      const speakerEl = block.querySelector('[jsname="r4nke"]');
      const textEls = block.querySelectorAll('[jsname="bVV8Bd"]');
      const parts = [...block.querySelectorAll(":scope > div, :scope > span")]
        .map((n) => textWithoutControls(n))
        .filter(Boolean);
      const line = Logic.parseSpeakerBlock({
        speaker: speakerEl ? textWithoutControls(speakerEl) : "",
        text: [...textEls].map((n) => textWithoutControls(n)).join(" "),
        parts,
      });
      if (line && line.text) lines.push(line);
    });
    return lines;
  }

  function extractGenericLines(region) {
    const lines = [];
    const blocks = region.querySelectorAll(":scope > div, :scope > span");
    const targets = blocks.length ? blocks : [region];
    targets.forEach((block) => {
      const parts = [...block.querySelectorAll(":scope > div, :scope > span")]
        .map((n) => textWithoutControls(n))
        .filter(Boolean);
      const line = Logic.extractLineFromParts(
        parts.length ? parts : [textWithoutControls(block)]
      );
      if (line && line.text) lines.push(line);
    });
    return lines;
  }

  function extractLines(region) {
    const byJsname = extractJsnameLines(region);
    return byJsname.length ? byJsname : extractGenericLines(region);
  }

  // Orphaned copy after an extension reload: chrome.runtime.id goes
  // undefined and sends throw. Tear down quietly; the fresh injection
  // (new isolated world) takes over.
  let tornDown = false;
  function teardown() {
    if (tornDown) return;
    tornDown = true;
    observer.disconnect();
    clearInterval(heartbeatTimer);
    clearInterval(rescanTimer);
    clearTimeout(stabilityTimer);
  }
  function safeSend(message) {
    if (tornDown) return;
    try {
      if (!chrome.runtime?.id) return teardown();
      chrome.runtime.sendMessage(message).catch(() => {});
    } catch {
      teardown();
    }
  }

  function sendStatus(found, layer, force) {
    const key = found + "|" + (layer || "") + "|" + lastLineAt;
    if (!force && key === lastStatusKey) return;
    lastStatusKey = key;
    safeSend({ type: "captions-status", found, layer, lastLineAt });
  }

  let lastFullRescanAt = 0;
  function scan(final, forceStatus) {
    if (tornDown) return;
    // v15: heartbeat forces STATUS, not a full layered rescan (the
    // structural layer walks every div). Full rescan at most every
    // 10s, or immediately when no region is cached.
    // Heartbeat rescans cheap layers every time (stale-node guard);
    // lastFullRescanAt > 10000 still throttles structural walks via
    // structuralCache reuse inside findStructural.
    const forceRescan = Boolean(forceStatus);
    if (forceStatus && Date.now() - lastFullRescanAt > 10000) {
      lastFullRescanAt = Date.now();
      structuralCache = null;
    }
    const region = findCaptionRegion(forceRescan);
    if (!region) {
      sendStatus(false, null, forceStatus);
      observeScope();
      return;
    }
    observeScope();
    sendStatus(true, region.layer, forceStatus);
    const snapshot = region.el.textContent || ""; // layout-free
    if (snapshot === lastSnapshot && !final) return;
    lastSnapshot = snapshot;

    const events = [];
    extractLines(region.el).forEach((line) => {
      events.push(...tracker.push({ ...line, final }));
    });
    if (final) events.push(...tracker.flush());

    if (events.length) lastLineAt = Date.now();
    events.forEach((event) => {
      safeSend({ type: "caption-line", line: event });
    });
  }

  const observer = new MutationObserver(() => {
    const now = Date.now();
    if (now - lastScanAt > 250) {
      lastScanAt = now;
      const before = lastSnapshot;
      scan(false);
      // v15: only a real caption change resets the pause timer.
      // Unrelated page mutations (chat, reactions, participant
      // tiles) used to delay sentence completion indefinitely.
      if (lastSnapshot !== before) {
        clearTimeout(stabilityTimer);
        stabilityTimer = setTimeout(() => scan(true), 1200);
      }
    }
  });

  // v25 heavy load: observing all of document.body in a 140-person
  // meeting fired on every tile/chat/reaction mutation. Observe the
  // caption region only once found; body only until then, and the
  // 2s heartbeat re-scans cheap layers to catch region replacement.
  let observedEl = null;
  function observeScope() {
    const target = (regionCache && regionCache.el.isConnected)
      ? regionCache.el : document.body;
    if (target === observedEl) return;
    observedEl = target;
    observer.disconnect();
    observer.observe(target, {
      childList: true, subtree: true, characterData: true,
    });
  }
  observeScope();

  // Heartbeat every 2s: status is force-sent even when unchanged, so the
  // panel always knows this script is alive and which layer found the
  // caption region (v4). Also catches CC toggled after injection.
  const heartbeatTimer = setInterval(() => scan(false, true), 2000);
  // Periodic rescan (v5): catches caption text the MutationObserver
  // missed (e.g. characterData swaps outside the observed subtree).
  // Snapshot comparison makes an unchanged rescan nearly free.
  // Only poll while no region is known; scoped observer + heartbeat
  // cover the found case without a 1s full scan under heavy load.
  const rescanTimer = setInterval(() => { if (!regionCache) scan(false); }, 1000);
  setTimeout(() => scan(false, true), 300);
})();
