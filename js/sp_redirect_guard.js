/**
 * StylePeek Studio — Zero-Prototype-Patching Redirect & Clickjacking Guard
 * js/sp_redirect_guard.js (runs at document_start in ISOLATED world)
 *
 * Uses strictly standard browser primitives (NO Date/EventTarget/location prototype monkey-patching):
 * 1. Standard Navigation API (`window.navigation`) to cancel unwanted ad-domain or cross-origin same-tab hijacks.
 * 2. Narrow capture-phase heuristic to neutralize full-screen invisible clickjacking overlays before they fire.
 * 3. Syncs per-tab strict "Anti-Redirect Lock" state with background.js service worker.
 */
(function () {
  if (window.__spRedirectGuardInstalled) return;
  window.__spRedirectGuardInstalled = true;

  const AD_REDIRECT_SUFFIXES = [
    "popads.net", "popcash.net", "propellerads.com", "adsterra.com",
    "highperformanceformat.com", "effectivegatecpm.com", "clickadu.com",
    "hilltopads.net", "exoclick.com", "exosrv.com", "adcash.com",
    "acscdn.com", "juicyads.com", "trafficjunky.net", "onclickmax.com",
    "monetag.com", "doubleclick.net", "googleadservices.com"
  ];

  let isTabLocked = false;

  function matchesAdRedirectHost(rawUrl) {
    try {
      const host = new URL(rawUrl, location.href).hostname.toLowerCase();
      return AD_REDIRECT_SUFFIXES.some((sfx) => host === sfx || host.endsWith("." + sfx));
    } catch {
      return false;
    }
  }

  function notifyBlocked(reasonHost) {
    try {
      chrome.runtime.sendMessage({ action: "reportBlockedRedirect", host: reasonHost || "" }).catch?.(() => {});
    } catch {}
    if (typeof window.showToast === "function") {
      window.showToast(`Blocked redirect${reasonHost ? ` to ${reasonHost}` : ""}`);
    }
  }

  // Hydrate initial global stealth state synchronously at document_start (2s post-DOMContentLoaded purge)
  let stealthTimer = null;
  let stealthGraceStarted = false;
  let cosmeticCssInjected = false;

  function requestCosmeticCssInjection() {
    if (cosmeticCssInjected) return;
    cosmeticCssInjected = true;
    try {
      chrome.runtime?.sendMessage?.({ action: "injectCosmeticCss" }, () => {
        void chrome.runtime?.lastError;
      });
    } catch {}
  }

  function applyAdStealthGrace(enabled) {
    const docEl = document.documentElement;
    if (!docEl) return;
    try {
      sessionStorage.setItem("sp_ad_stealth", enabled ? "1" : "0");
    } catch {}
    if (!enabled) {
      clearTimeout(stealthTimer);
      stealthGraceStarted = false;
      delete docEl.dataset.spAdStealth;
      document.getElementById("sp-stealth-css")?.remove();
      requestCosmeticCssInjection();
      return;
    }
    if (stealthGraceStarted) return;
    stealthGraceStarted = true;
    // Leave bait elements unhidden in normal layout flow until DOMContentLoaded + 2s so offsetParent & hydration checks pass,
    // then remove data-sp-ad-stealth and inject all 2,500+ cosmetic rules via chrome.scripting.insertCSS!
    docEl.dataset.spAdStealth = "1";
    document.getElementById("sp-stealth-css")?.remove();
    const startPurgeTimer = () => {
      clearTimeout(stealthTimer);
      stealthTimer = setTimeout(() => {
        delete docEl.dataset.spAdStealth;
        requestCosmeticCssInjection();
        sweepDynamicAdOverlays();
      }, 2000);
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", startPurgeTimer, { once: true });
    } else {
      startPurgeTimer();
    }
  }

  // Synchronous document_start hydration (ON by default unless explicitly toggled OFF)
  try {
    if (sessionStorage.getItem("sp_ad_stealth") !== "0") {
      applyAdStealthGrace(true);
    }
  } catch {}

  try {
    if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
      chrome.runtime.sendMessage({ action: "getRedirectLockStatus" }, (resp) => {
        if (!chrome.runtime.lastError && resp && typeof resp.locked === "boolean") {
          isTabLocked = resp.locked;
        }
      });
      chrome.runtime.sendMessage({ action: "getAdStealthStatus" }, (resp) => {
        if (!chrome.runtime.lastError && resp) {
          applyAdStealthGrace(resp.stealth !== false);
        }
      });
      chrome.runtime.onMessage.addListener((msg, _, res) => {
        if (!msg || typeof msg !== "object") return false;
        if (msg.action === "setRedirectLockState") {
          isTabLocked = Boolean(msg.locked);
          res({ ok: true, locked: isTabLocked });
          return false;
        }
        if (msg.action === "setAdStealthState") {
          applyAdStealthGrace(Boolean(msg.stealth));
          res({ ok: true });
          return false;
        }
        return false;
      });
    }
  } catch {}

  // 1. Standard Navigation API — cancels same-tab ad/cross-origin hijacks without prototype wrapping
  if ("navigation" in window && window.navigation && typeof window.navigation.addEventListener === "function") {
    window.navigation.addEventListener("navigate", (event) => {
      try {
        if (!event.cancelable) return;
        const dest = new URL(event.destination.url, location.href);
        if (dest.protocol !== "http:" && dest.protocol !== "https:") return;
        const isCrossOrigin = dest.origin !== location.origin;
        if (matchesAdRedirectHost(dest.href) || (isTabLocked && isCrossOrigin)) {
          event.preventDefault();
          notifyBlocked(dest.hostname);
        }
      } catch {}
    });
  }

  const LONG_VIDEO_SECONDS = 120;

  function hasProtectedLongVideo(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.tagName === "VIDEO") {
      return el.dataset?.spProtectedVideo === "1" || (Number.isFinite(el.duration) && el.duration > LONG_VIDEO_SECONDS);
    }
    try {
      const videos = el.querySelectorAll?.("video");
      if (!videos || videos.length === 0) return false;
      for (let i = 0; i < videos.length; i++) {
        const v = videos[i];
        if (v.dataset?.spProtectedVideo === "1" || (Number.isFinite(v.duration) && v.duration > LONG_VIDEO_SECONDS)) {
          return true;
        }
      }
    } catch {}
    return false;
  }

  function evaluateVideoDuration(video) {
    if (!video || video.nodeType !== 1 || video.tagName !== "VIDEO") return;
    try {
      const dur = video.duration;
      if (Number.isFinite(dur) && dur > LONG_VIDEO_SECONDS) {
        video.dataset.spProtectedVideo = "1";
        let cur = video;
        while (cur && cur !== document.body && cur !== document.documentElement) {
          if (cur.dataset?.spOverlayHidden === "1") {
            cur.style.removeProperty("display");
            cur.style.removeProperty("pointer-events");
            delete cur.dataset.spOverlayHidden;
          }
          cur = cur.parentElement;
        }
      } else if (Number.isFinite(dur) && dur > 0 && dur <= LONG_VIDEO_SECONDS) {
        delete video.dataset.spProtectedVideo;
      }
    } catch {}
  }

  document.addEventListener("loadedmetadata", (e) => evaluateVideoDuration(e.target), true);
  document.addEventListener("durationchange", (e) => evaluateVideoDuration(e.target), true);
  document.addEventListener("DOMContentLoaded", () => {
    try { document.querySelectorAll("video").forEach(evaluateVideoDuration); } catch {}
  }, { once: true });

  // 2. Narrow capture-phase neutralizer for invisible full-screen clickjacking overlays (e.g. streaming portals)
  function isInvisibleClickjackOverlay(el) {
    if (!el || el.nodeType !== 1 || el === document.body || el === document.documentElement) return false;
    if (el.id && el.id.startsWith("sp-")) return false;
    if (hasProtectedLongVideo(el) || el.closest?.('[data-sp-protected-video="1"]')) return false;
    try {
      const cs = getComputedStyle(el);
      const pos = cs.position;
      if (pos !== "fixed" && pos !== "absolute") return false;
      const z = parseInt(cs.zIndex, 10);
      if (Number.isNaN(z) || z < 50) return false;
      const r = el.getBoundingClientRect();
      const vw = window.innerWidth || 1200;
      const vh = window.innerHeight || 800;
      const coversMost = r.width >= vw * 0.6 && r.height >= vh * 0.6;
      if (!coversMost) return false;

      const opacity = parseFloat(cs.opacity);
      const bg = cs.backgroundColor || "";
      const isTransparent = opacity <= 0.05 || bg === "transparent" || bg === "rgba(0, 0, 0, 0)";
      const hasNoRealText = (el.innerText || "").trim().length === 0;
      const hasMedia = Boolean(el.querySelector && el.querySelector("video, img, canvas, input, button"));
      if (!isTransparent || !hasNoRealText || hasMedia) return false;

      // External anchor overlay OR strict tab lock
      const link = el.tagName === "A" ? el : (el.closest ? el.closest("a[href]") : null);
      if (link && link.href) {
        try {
          const u = new URL(link.href, location.href);
          if (u.origin !== location.origin || matchesAdRedirectHost(u.href)) return true;
        } catch {}
      }
      if (isTabLocked && (el.tagName === "DIV" || el.tagName === "A" || el.tagName === "IFRAME")) {
        return true;
      }
    } catch {}
    return false;
  }

  function handleOverlayClick(e) {
    const target = e.target;
    if (!target || target.nodeType !== 1) return;
    if (isInvisibleClickjackOverlay(target)) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      target.style.setProperty("pointer-events", "none", "important");
      target.style.setProperty("display", "none", "important");
      notifyBlocked("clickjack overlay");
    }
  }

  window.addEventListener("pointerdown", handleOverlayClick, true);
  window.addEventListener("click", handleOverlayClick, true);

  // 3. Universal behavioral observer for dynamically injected ad interstitials & fake in-page push popups
  //    (runs automatically at document_start — zero popup/navbar interaction needed, zero prototype patching)
  function isDynamicAdOverlay(el) {
    if (!el || el.nodeType !== 1 || el === document.body || el === document.documentElement) return false;
    if (el.id && el.id.startsWith("sp-")) return false;
    if (hasProtectedLongVideo(el)) return false;
    try {
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") return false;
      if (cs.position !== "fixed" && cs.position !== "absolute") return false;
      const z = parseInt(cs.zIndex, 10);
      if (Number.isNaN(z) || z < 900) return false;

      // Sandboxed ad containers (__clb-*) or iframes pointing to ad domains
      if (el.id && el.id.startsWith("__clb-")) return true;
      const text = (el.innerText || "").trim();
      if (text.length > 0 && text.length < 350) {
        const hasAdBadge = /(^|\n)\s*(Ad|Sponsored|Advertisement)\s*(\n|$)/i.test(text);
        const hasCloseAd = /\bClose\s+Ad\b/i.test(text);
        const hasPushBait = /\b(Are you 18\+|Click to get for free|CLICK HERE To continue watching)\b/i.test(text);
        if ((hasAdBadge && (hasCloseAd || hasPushBait)) || (hasCloseAd && hasPushBait)) {
          return true;
        }
      }
    } catch {}
    return false;
  }

  let sweepScheduled = false;
  function sweepDynamicAdOverlays() {
    sweepScheduled = false;
    if (document.documentElement?.dataset?.spAdStealth === "1") return;
    const root = document.body || document.documentElement;
    if (!root) return;
    try {
      const candidates = root.querySelectorAll("div, section, aside, iframe");
      for (let i = 0; i < candidates.length; i++) {
        const el = candidates[i];
        if (isDynamicAdOverlay(el)) {
          el.dataset.spOverlayHidden = "1";
          el.style.setProperty("display", "none", "important");
          el.style.setProperty("pointer-events", "none", "important");
        }
      }
    } catch {}
  }

  const mo = new MutationObserver(() => {
    if (!sweepScheduled) {
      sweepScheduled = true;
      requestAnimationFrame(sweepDynamicAdOverlays);
    }
  });
  mo.observe(document.documentElement, { childList: true, subtree: true });
})();
