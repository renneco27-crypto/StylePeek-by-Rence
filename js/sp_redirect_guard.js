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

  // Hydrate initial global ad blocker + stealth state synchronously at document_start
  let adBlockerEnabled = true;
  try {
    if (sessionStorage.getItem("sp_ad_blocker_enabled") === "0") {
      adBlockerEnabled = false;
    }
  } catch {}

  let stealthTimer = null;
  let stealthGraceStarted = false;
  let cosmeticCssInjected = false;

  function restoreHiddenAdContainers() {
    try {
      const hidden = document.querySelectorAll('[data-sp-overlay-hidden="1"]');
      for (let i = 0; i < hidden.length; i++) {
        const cur = hidden[i];
        cur.style.removeProperty("display");
        cur.style.removeProperty("position");
        cur.style.removeProperty("left");
        cur.style.removeProperty("top");
        cur.style.removeProperty("opacity");
        cur.style.removeProperty("pointer-events");
        cur.style.removeProperty("clip-path");
        cur.style.removeProperty("z-index");
        delete cur.dataset.spOverlayHidden;
      }
    } catch {}
  }

  function applyAdBlockerState(enabled) {
    adBlockerEnabled = Boolean(enabled);
    try {
      sessionStorage.setItem("sp_ad_blocker_enabled", adBlockerEnabled ? "1" : "0");
    } catch {}
    if (!adBlockerEnabled) {
      clearTimeout(stealthTimer);
      restoreHiddenAdContainers();
    } else {
      scheduleOverlaySweep();
    }
  }

  function requestCosmeticCssInjection() {
    if (!adBlockerEnabled || cosmeticCssInjected) return;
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
    // then remove data-sp-ad-stealth and hide ONLY existent real ads on demand (no blanket CSS injection in Stealth Mode)!
    docEl.dataset.spAdStealth = "1";
    document.getElementById("sp-stealth-css")?.remove();
    const startPurgeTimer = () => {
      clearTimeout(stealthTimer);
      stealthTimer = setTimeout(() => {
        delete docEl.dataset.spAdStealth;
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
      chrome.runtime.sendMessage({ action: "getAdBlockerStatus" }, (resp) => {
        if (!chrome.runtime.lastError && resp && typeof resp.enabled === "boolean") {
          applyAdBlockerState(resp.enabled);
        }
      });
      chrome.runtime.sendMessage({ action: "getAdStealthStatus" }, (resp) => {
        if (!chrome.runtime.lastError && resp) {
          applyAdStealthGrace(resp.stealth !== false);
        }
      });
      chrome.runtime.onMessage.addListener((msg, _, res) => {
        if (!msg || typeof msg !== "object") return false;
        if (msg.action === "setAdBlockerState") {
          applyAdBlockerState(Boolean(msg.enabled));
          res({ ok: true, enabled: adBlockerEnabled });
          return false;
        }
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
            cur.style.removeProperty("position");
            cur.style.removeProperty("left");
            cur.style.removeProperty("top");
            cur.style.removeProperty("opacity");
            cur.style.removeProperty("pointer-events");
            cur.style.removeProperty("clip-path");
            cur.style.removeProperty("z-index");
            delete cur.dataset.spOverlayHidden;
          }
          cur = cur.parentElement;
        }
      } else if (Number.isFinite(dur) && dur > 0 && dur <= LONG_VIDEO_SECONDS) {
        delete video.dataset.spProtectedVideo;
        scheduleOverlaySweep();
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

  function isFloatingMediaAd(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName;
    if (tag === "HTML" || tag === "BODY" || tag === "HEADER" || tag === "NAV" || tag === "FOOTER" || tag === "MAIN" || tag === "ARTICLE" || tag === "DIALOG") {
      return false;
    }
    if (el.id && el.id.startsWith("sp-")) return false;
    if (hasProtectedLongVideo(el)) return false;
    if (
      el.matches?.('[role="dialog"], [role="navigation"], [role="banner"], [role="toolbar"], [role="menu"]') ||
      el.closest?.('nav, header, footer, [role="dialog"], [role="navigation"], [role="banner"], [role="toolbar"], [role="menu"]')
    ) {
      return false;
    }
    try {
      if (el.querySelector?.("input, textarea, form, [contenteditable='true']")) return false;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") return false;
      const z = parseInt(cs.zIndex, 10);
      if (Number.isNaN(z) || z < 20) return false;
      if (cs.position !== "fixed" && !(cs.position === "sticky" && z >= 50)) return false;

      const r = el.getBoundingClientRect();
      const vw = window.innerWidth || 1200;
      const vh = window.innerHeight || 800;
      // Exclude full-page overlays/modals and tiny UI icons/avatars
      if (r.width > vw * 0.85 && r.height > vh * 0.65) return false;
      if (r.width < 110 || r.height < 40) return false;
      // Exclude top site navbars
      if (r.top <= 12 && r.width >= vw * 0.7 && r.height <= 110) return false;

      const isCornerOrSideWidget = r.width <= Math.min(560, vw * 0.55) && r.height <= Math.min(420, vh * 0.55);
      const isBottomStickyBanner = r.bottom >= vh - 36 && r.height >= 45 && r.height <= 140;
      if (!isCornerOrSideWidget && !isBottomStickyBanner) return false;

      const attrBlob = ((el.id || "") + " " + (typeof el.className === "string" ? el.className : "")).toLowerCase();
      const hasAdAttr = /\b(sticky[-_]?ad|float[-_]?ad|outstream|corner[-_]?ad|ad[-_]?float|ad[-_]?sticky|ad[-_]?popup|promo[-_]?float|banner[-_]?float|video[-_]?ad|player[-_]?ad|pip[-_]?ad|floating[-_]?video|floating[-_]?banner)\b/i.test(attrBlob);
      const hasCloseBtn = Boolean(
        el.querySelector?.('[aria-label*="close" i], [title*="close" i], [class*="close" i], [id*="close" i], button')
      );

      let hasExternalLink = false;
      const links = el.querySelectorAll?.("a[href]");
      if (links && links.length > 0) {
        for (let i = 0; i < links.length; i++) {
          try {
            const rawHref = links[i].getAttribute("href") || "";
            const u = new URL(links[i].href, location.href);
            if (u.origin !== location.origin || matchesAdRedirectHost(u.href) || /(\/click|\/redirect|utm_|sponsor|promo|adserver)/i.test(rawHref)) {
              hasExternalLink = true;
              break;
            }
          } catch {}
        }
      }

      // Case A: Floating short video (<= 120s)
      const videos = el.querySelectorAll?.("video");
      if (videos && videos.length > 0) {
        for (let i = 0; i < videos.length; i++) {
          const v = videos[i];
          const vr = v.getBoundingClientRect();
          if (vr.width < 90 || vr.height < 50) continue;
          if (Number.isFinite(v.duration) && v.duration > 0 && v.duration <= LONG_VIDEO_SECONDS) {
            return true;
          }
          if (Number.isNaN(v.duration) && (hasAdAttr || hasExternalLink || (v.muted && v.autoplay && hasCloseBtn))) {
            return true;
          }
        }
      }

      // Case B: Floating small GIF or ad image (media-dominant widget)
      const textLen = (el.innerText || "").trim().length;
      if (textLen < 120) {
        const imgs = el.querySelectorAll?.("img");
        if (imgs && imgs.length > 0) {
          const boxArea = Math.max(1, r.width * r.height);
          for (let i = 0; i < imgs.length; i++) {
            const img = imgs[i];
            const ir = img.getBoundingClientRect();
            if (ir.width < 80 || ir.height < 40) continue;
            if ((ir.width * ir.height) / boxArea < 0.35) continue;
            const src = (img.currentSrc || img.src || "").toLowerCase();
            if (/\.gif(\?|$|#)/i.test(src) || hasExternalLink || hasAdAttr || hasCloseBtn) {
              return true;
            }
          }
        }
      }
    } catch {}
    return false;
  }

  function hideAdContainer(el) {
    el.dataset.spOverlayHidden = "1";
    // Render off-screen in memory/DOM so anti-adblock layout checks (offsetParent/offsetHeight) stay valid while invisible on screen
    el.style.setProperty("position", "absolute", "important");
    el.style.setProperty("left", "-99999px", "important");
    el.style.setProperty("top", "-99999px", "important");
    el.style.setProperty("opacity", "0", "important");
    el.style.setProperty("pointer-events", "none", "important");
    el.style.setProperty("clip-path", "inset(100%)", "important");
    el.style.setProperty("z-index", "-2147483647", "important");
    try {
      const vids = el.querySelectorAll?.("video");
      if (vids) {
        for (let i = 0; i < vids.length; i++) {
          vids[i].muted = true;
          vids[i].pause();
        }
      }
    } catch {}
  }

  const EXPLICIT_AD_TAG_SELECTOR =
    'ins.adsbygoogle, amp-ad, amp-embed[type="adsense"], iframe[id^="google_ads"], iframe[id^="aswift_"], [id^="div-gpt-ad"], ytd-ad-slot-renderer, ytd-in-feed-ad-layout-renderer, ytd-promoted-sparkles-web-renderer, ytd-display-ad-renderer, ytd-companion-slot-renderer, #player-ads, .ytp-ad-module, .ytp-ad-overlay-container, yt-mealbar-promo-renderer, [id^="__clb-"], #interads, .interads';

  const CANDIDATE_AD_CONTAINER_SELECTOR =
    ".ad-banner, .ad-container, .ad-slot, .ad-unit, .ad-wrapper, .advertisement, .sponsored-ad, .sponsored-content, .native-ad, .sticky-ad, .interstitial-ad, .OUTBRAIN, .TRC_RelatedList";

  function hasRealAdPayload(el) {
    if (!el || el.nodeType !== 1 || el.dataset?.spOverlayHidden === "1") return false;
    if (el.id && el.id.startsWith("sp-")) return false;
    if (hasProtectedLongVideo(el)) return false;
    try {
      const iframes = el.querySelectorAll?.("iframe");
      if (iframes) {
        for (let i = 0; i < iframes.length; i++) {
          const fr = iframes[i];
          const frRect = fr.getBoundingClientRect();
          if ((fr.getAttribute("src") || "").trim() || (frRect.width > 0 && frRect.height > 0)) {
            return true;
          }
        }
      }
      const videos = el.querySelectorAll?.("video");
      if (videos) {
        for (let i = 0; i < videos.length; i++) {
          const v = videos[i];
          if (Number.isFinite(v.duration) && v.duration > 0 && v.duration <= LONG_VIDEO_SECONDS) {
            return true;
          }
        }
      }
      const links = el.querySelectorAll?.("a[href]");
      if (links) {
        for (let i = 0; i < links.length; i++) {
          try {
            const rawHref = links[i].getAttribute("href") || "";
            const u = new URL(links[i].href, location.href);
            if (u.origin !== location.origin || matchesAdRedirectHost(u.href) || /(\/click|\/redirect|utm_|sponsor|adserver)/i.test(rawHref)) {
              return true;
            }
          } catch {}
        }
      }
      const imgs = el.querySelectorAll?.("img");
      if (imgs) {
        for (let i = 0; i < imgs.length; i++) {
          const img = imgs[i];
          const ir = img.getBoundingClientRect();
          if (ir.width < 60 || ir.height < 40) continue;
          const rawSrc = img.currentSrc || img.src || "";
          if (!rawSrc) continue;
          try {
            const iu = new URL(rawSrc, location.href);
            if (/\.gif(\?|$|#)/i.test(rawSrc) || iu.origin !== location.origin || matchesAdRedirectHost(iu.href)) {
              return true;
            }
          } catch {}
        }
      }
    } catch {}
    return false;
  }

  let sweepScheduled = false;
  function scheduleOverlaySweep() {
    if (!sweepScheduled) {
      sweepScheduled = true;
      requestAnimationFrame(sweepDynamicAdOverlays);
    }
  }

  function sweepDynamicAdOverlays() {
    sweepScheduled = false;
    if (!adBlockerEnabled) return;
    if (document.documentElement?.dataset?.spAdStealth === "1") return;
    const root = document.body || document.documentElement;
    if (!root) return;
    try {
      const explicitAds = root.querySelectorAll(EXPLICIT_AD_TAG_SELECTOR);
      for (let i = 0; i < explicitAds.length; i++) {
        const el = explicitAds[i];
        if (el.dataset?.spOverlayHidden === "1" || hasProtectedLongVideo(el)) continue;
        hideAdContainer(el);
      }
      const candidateAds = root.querySelectorAll(CANDIDATE_AD_CONTAINER_SELECTOR);
      for (let i = 0; i < candidateAds.length; i++) {
        const el = candidateAds[i];
        if (hasRealAdPayload(el)) {
          hideAdContainer(el);
        }
      }
      const candidates = root.querySelectorAll("div, section, aside, iframe");
      for (let i = 0; i < candidates.length; i++) {
        const el = candidates[i];
        if (el.dataset?.spOverlayHidden === "1") continue;
        if (isDynamicAdOverlay(el) || isFloatingMediaAd(el)) {
          hideAdContainer(el);
        }
      }
    } catch {}
  }

  const mo = new MutationObserver((mutations) => {
    for (let i = 0; i < mutations.length; i++) {
      const added = mutations[i].addedNodes;
      if (!added || added.length === 0) continue;
      for (let j = 0; j < added.length; j++) {
        const n = added[j];
        if (n.nodeType === 1 && !(n.id && n.id.startsWith("sp-"))) {
          scheduleOverlaySweep();
          return;
        }
      }
    }
  });
  mo.observe(document.documentElement, { childList: true, subtree: true });
})();
