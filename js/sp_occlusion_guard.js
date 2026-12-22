/**
 * StylePeek Studio — Visual Occlusion Guard, Pre-Popup Auto-Revert & URL Normalizer
 * js/sp_occlusion_guard.js
 *
 * Implements:
 * 1. Canonical URL normalization (strips hash-only jumps & tracking params)
 * 2. 20x15 Stratified `elementsFromPoint` Raycast + O(K log K) 2D Sweep-Line Union Area
 *    -> Detects when > 10% of the viewport is occluded (< 90% visible)
 * 3. 3-Tier Non-Destructive Popup Dismisser (Escape -> Safe Close Button -> CSS Hide)
 *    + Pre-Popup Checkpoint Auto-Revert when dismissal redirects or fails
 * 4. Early listener for MAIN-world live 3D/network asset captures (`__stylepeek_network_asset`)
 */
(function () {
  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;

  // Live network asset buffer filled by js/sp_main_hooks.js from document_start onward
  SP.liveNetworkAssets = SP.liveNetworkAssets || new Map();
  SP.lastSpaUrl = window.location.href;

  if (!window.__spMainBridgeListening) {
    window.__spMainBridgeListening = true;
    window.addEventListener("__stylepeek_network_asset", (e) => {
      const d = e && e.detail;
      if (d && d.url && d.base64Body) {
        SP.liveNetworkAssets.set(d.url, {
          url: d.url,
          contentType: d.contentType || "application/octet-stream",
          status: d.status || 200,
          size: d.size || Math.floor(d.base64Body.length * 0.75),
          dataUrl: `data:${d.contentType || "application/octet-stream"};base64,${d.base64Body}`
        });
      }
    });
    window.addEventListener("__stylepeek_url_change", (e) => {
      if (e && e.detail && e.detail.href) {
        SP.lastSpaUrl = e.detail.href;
      }
    });
  }

  /* ── 1. Canonical URL Normalizer & Deterministic Offline Filename ── */
  const TRACKING_PARAMS_REGEX = /^(utm_[a-z0-9_]+|fbclid|gclid|dclid|msclkid|twclid|mc_cid|mc_eid|_ga|_gl|igshid|vero_id|yclid|ref_src)$/i;

  function normalizeUrl(rawUrl, baseUrl) {
    try {
      const parsed = new URL(rawUrl, baseUrl || window.location.href);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;

      // Ignore hash-only jumps
      parsed.hash = "";

      // Strip tracking params & sort remaining query keys deterministically
      const cleanParams = [];
      for (const [key, val] of parsed.searchParams.entries()) {
        if (!TRACKING_PARAMS_REGEX.test(key)) cleanParams.push([key, val]);
      }
      cleanParams.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));

      const newSearch = new URLSearchParams();
      for (const [k, v] of cleanParams) newSearch.append(k, v);
      parsed.search = newSearch.toString() ? `?${newSearch.toString()}` : "";

      if ((parsed.protocol === "http:" && parsed.port === "80") ||
          (parsed.protocol === "https:" && parsed.port === "443")) {
        parsed.port = "";
      }
      if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
        parsed.pathname = parsed.pathname.replace(/\/+$/, "");
      }
      return parsed.toString();
    } catch {
      return null;
    }
  }

  function urlToLocalFilename(normalizedUrl, depth) {
    try {
      const u = new URL(normalizedUrl);
      if (depth === 0 && (u.pathname === "/" || u.pathname === "")) return "index.html";
      const safePath = (u.pathname === "/" ? "home" : u.pathname)
        .replace(/^\/+|\/+$/g, "")
        .replace(/[^a-zA-Z0-9_-]+/g, "_")
        .slice(0, 60) || "page";
      let hash = 0x811c9dc5;
      for (let i = 0; i < normalizedUrl.length; i++) {
        hash ^= normalizedUrl.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
      }
      const hexHash = (hash >>> 0).toString(16).padStart(8, "0");
      return `pages/${safePath}_${hexHash}.html`;
    } catch {
      return "pages/page.html";
    }
  }

  /* ── 2. Hybrid 20x15 Raycast + O(K log K) 2D Sweep-Line Viewport Occlusion Engine ── */
  function isVisuallyOrInteractivelyBlocking(el, style) {
    if (!style || style.display === "none" || style.visibility === "hidden") return false;
    const opacity = parseFloat(style.opacity);
    if (!Number.isNaN(opacity) && opacity < 0.05) return false;

    const bg = style.backgroundColor;
    const hasBgColor = bg && bg !== "transparent" && bg !== "rgba(0, 0, 0, 0)";
    const hasBgImage = style.backgroundImage && style.backgroundImage !== "none";
    const hasBackdrop =
      (style.backdropFilter && style.backdropFilter !== "none") ||
      (style.webkitBackdropFilter && style.webkitBackdropFilter !== "none");

    if (hasBgColor || hasBgImage || hasBackdrop) return true;
    if (el.tagName === "IFRAME" || el.tagName === "IMG" || el.tagName === "VIDEO") return true;
    if (el.matches && el.matches('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]')) {
      return true;
    }
    return false;
  }

  function findPrimaryContentRoots() {
    const roots = new Set();
    const mainEl = document.querySelector('main, [role="main"], #main, #app, #root, #__next, #___gatsby');
    if (mainEl) roots.add(mainEl);
    document.querySelectorAll('canvas[data-stylepeek-primary-canvas="true"]').forEach(c => roots.add(c));
    return roots;
  }

  function isRealSiteLayoutPanel(el, rect, vw, vh, isModalSemantic) {
    if (isModalSemantic) return false;
    const tag = el.tagName;
    const role = (el.getAttribute && el.getAttribute("role")) || "";
    if (tag === "HEADER" || tag === "NAV" || tag === "ASIDE" || tag === "FOOTER" ||
        role === "navigation" || role === "banner" || role === "complementary" || role === "contentinfo") {
      return true;
    }
    // Never treat an element that owns the page's primary <h1> or <nav> as a disposable popup
    if (el.querySelector && el.querySelector("h1, nav, [role='navigation']")) {
      return true;
    }
    // Never treat a docked full-height split-screen / sidebar column (e.g. Framer/Webflow fixed sidebars) as a popup
    const isFullHeightColumn = rect.height >= vh * 0.72 && rect.width <= vw * 0.58 && (rect.left <= 16 || rect.right >= vw - 16);
    if (isFullHeightColumn) {
      return true;
    }
    return false;
  }

  function findFloatingOverlayRoot(el, primaryRoots, vw, vh) {
    let curr = el;
    let highestFloatingAncestor = null;

    while (curr && curr !== document.body && curr !== document.documentElement) {
      if (window.isOwn && window.isOwn(curr)) return null;
      if (curr.id === "sp-root" || (curr.closest && curr.closest("#sp-root"))) return null;

      if (primaryRoots.has(curr)) {
        if (!highestFloatingAncestor) return null;
        break;
      }

      const style = window.getComputedStyle(curr);
      const pos = style.position;
      const zIndex = parseInt(style.zIndex, 10);
      const isModalSemantic = curr.matches && curr.matches(
        'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"], ' +
        '[class*="modal" i], [class*="popup" i], [class*="cookie" i], [class*="consent" i], ' +
        '[class*="overlay" i], [class*="paywall" i], [class*="interstitial" i], ' +
        '[id*="cookie" i], [id*="consent" i], [id*="onetrust" i], [id*="cybot" i]'
      );

      // Position:sticky is almost always real page layout (sticky sidebars/headers/scroll panels), never a popup unless semantically a modal.
      // Non-semantic position:fixed elements must have high z-index (>= 100) AND not be a legitimate site sidebar/nav/hero panel.
      const isFloatingCandidate =
        curr.tagName === "DIALOG" ||
        (isModalSemantic && (pos === "fixed" || pos === "absolute" || pos === "sticky")) ||
        (pos === "fixed" && !Number.isNaN(zIndex) && zIndex >= 100) ||
        (pos === "absolute" && !Number.isNaN(zIndex) && zIndex >= 500);

      if (isFloatingCandidate) {
        const rect = curr.getBoundingClientRect();
        const isStandardTopNavbar =
          (curr.tagName === "HEADER" || curr.tagName === "NAV" || curr.getAttribute("role") === "navigation") &&
          !isModalSemantic &&
          rect.top <= 5 &&
          rect.height <= vh * 0.12;

        if (!isStandardTopNavbar && !isRealSiteLayoutPanel(curr, rect, vw, vh, isModalSemantic)) {
          // For non-semantic fixed/absolute containers, require that it actually blocks the viewport center or has a dismiss control
          const coversCenter =
            rect.left <= vw * 0.5 && rect.right >= vw * 0.5 &&
            rect.top <= vh * 0.5 && rect.bottom >= vh * 0.5;
          if (isModalSemantic || coversCenter || findSafeDismissButtons(curr).length > 0) {
            highestFloatingAncestor = curr;
          }
        }
      }

      const rootNode = curr.getRootNode ? curr.getRootNode() : null;
      curr = curr.parentElement || (rootNode && rootNode instanceof ShadowRoot ? rootNode.host : null);
    }

    return highestFloatingAncestor;
  }

  function computeRectUnionArea(rects) {
    if (!rects || rects.length === 0) return 0;
    const events = [];
    for (const r of rects) {
      if (r.x2 > r.x1 && r.y2 > r.y1) {
        events.push({ x: r.x1, type: 1, y1: r.y1, y2: r.y2 });
        events.push({ x: r.x2, type: -1, y1: r.y1, y2: r.y2 });
      }
    }
    if (events.length === 0) return 0;
    events.sort((a, b) => a.x - b.x || b.type - a.type);

    const activeYIntervals = [];
    let totalArea = 0;
    let prevX = events[0].x;

    const getActiveYLength = () => {
      if (activeYIntervals.length === 0) return 0;
      const sorted = [...activeYIntervals].sort((a, b) => a.y1 - b.y1);
      let totalY = 0;
      let curY1 = sorted[0].y1;
      let curY2 = sorted[0].y2;
      for (let i = 1; i < sorted.length; i++) {
        if (sorted[i].y1 < curY2) {
          curY2 = Math.max(curY2, sorted[i].y2);
        } else {
          totalY += curY2 - curY1;
          curY1 = sorted[i].y1;
          curY2 = sorted[i].y2;
        }
      }
      totalY += curY2 - curY1;
      return totalY;
    };

    for (const ev of events) {
      const dx = ev.x - prevX;
      if (dx > 0 && activeYIntervals.length > 0) {
        totalArea += dx * getActiveYLength();
      }
      prevX = ev.x;
      if (ev.type === 1) {
        activeYIntervals.push({ y1: ev.y1, y2: ev.y2 });
      } else {
        const idx = activeYIntervals.findIndex(iv => iv.y1 === ev.y1 && iv.y2 === ev.y2);
        if (idx !== -1) activeYIntervals.splice(idx, 1);
      }
    }
    return totalArea;
  }

  function computeViewportOcclusionRatio() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const viewportArea = vw * vh;
    if (viewportArea <= 0 || typeof document.elementsFromPoint !== "function") {
      return { occlusionRatio: 0, visibleRatio: 1, isOccluded: false, occluderRoots: [], isScrollLocked: false };
    }

    const primaryRoots = findPrimaryContentRoots();
    const confirmedOccluderRoots = new Set();
    const blockingLeafRects = [];

    const COLS = 20;
    const ROWS = 15;
    const totalSamples = COLS * ROWS;
    let occludedSamples = 0;

    for (let r = 0; r < ROWS; r++) {
      const y = ((r + 0.5) / ROWS) * vh;
      for (let c = 0; c < COLS; c++) {
        const x = ((c + 0.5) / COLS) * vw;
        const hitStack = document.elementsFromPoint(x, y);

        let pointOccluded = false;
        for (const hitEl of hitStack) {
          if (hitEl === document.body || hitEl === document.documentElement) break;
          if (window.isOwn && window.isOwn(hitEl)) continue;
          if (hitEl.id === "sp-root" || (hitEl.closest && hitEl.closest("#sp-root"))) continue;
          if (primaryRoots.has(hitEl)) break;

          const overlayRoot = findFloatingOverlayRoot(hitEl, primaryRoots, vw, vh);
          if (!overlayRoot) break;

          const hitStyle = window.getComputedStyle(hitEl);
          const rootStyle = window.getComputedStyle(overlayRoot);

          if (isVisuallyOrInteractivelyBlocking(hitEl, hitStyle) ||
              isVisuallyOrInteractivelyBlocking(overlayRoot, rootStyle)) {
            pointOccluded = true;
            confirmedOccluderRoots.add(overlayRoot);

            const targetForRect = isVisuallyOrInteractivelyBlocking(overlayRoot, rootStyle)
              ? overlayRoot
              : hitEl;
            const b = targetForRect.getBoundingClientRect();
            blockingLeafRects.push({
              x1: Math.max(0, b.left),
              y1: Math.max(0, b.top),
              x2: Math.min(vw, b.right),
              y2: Math.min(vh, b.bottom)
            });
            break;
          }
        }

        if (pointOccluded) occludedSamples++;
      }
    }

    const unionArea = computeRectUnionArea(blockingLeafRects);
    const sweepLineRatio = Math.min(1, unionArea / viewportArea);
    const gridRatio = occludedSamples / totalSamples;
    const occlusionRatio = Number(Math.max(gridRatio, sweepLineRatio).toFixed(4));
    const visibleRatio = Number((1 - occlusionRatio).toFixed(4));

    const htmlStyle = window.getComputedStyle(document.documentElement);
    const bodyStyle = document.body ? window.getComputedStyle(document.body) : {};
    const isScrollLocked =
      htmlStyle.overflow === "hidden" ||
      bodyStyle.overflow === "hidden" ||
      bodyStyle.position === "fixed";

    return {
      occlusionRatio,
      visibleRatio,
      isOccluded: occlusionRatio > 0.10, // > 10% covered (< 90% visible)
      occluderRoots: Array.from(confirmedOccluderRoots),
      isScrollLocked
    };
  }

  /* ── 3. Checkpoint Manager & 3-Tier Occlusion Recovery ── */
  function unlockPageScroll() {
    const savedY = window.scrollY || Math.abs(parseInt((document.body && document.body.style.top) || "0", 10)) || 0;
    for (const el of [document.documentElement, document.body]) {
      if (!el) continue;
      const computed = window.getComputedStyle(el);
      if (computed.overflow === "hidden" || computed.overflowY === "hidden") {
        el.style.setProperty("overflow", "auto", "important");
        el.style.setProperty("overflow-y", "auto", "important");
      }
      if (computed.position === "fixed") {
        el.style.setProperty("position", "static", "important");
        el.style.setProperty("top", "auto", "important");
      }
      el.classList.remove("modal-open", "no-scroll", "overflow-hidden", "noscroll", "is-locked");
    }
    document.querySelectorAll('[inert], #app[aria-hidden="true"], #root[aria-hidden="true"], main[aria-hidden="true"]')
      .forEach(el => {
        el.removeAttribute("inert");
        el.removeAttribute("aria-hidden");
        el.style.setProperty("filter", "none", "important");
        el.style.setProperty("pointer-events", "auto", "important");
      });
    if (savedY > 0) {
      try { window.scrollTo(0, savedY); } catch {}
    }
  }

  class CheckpointManager {
    constructor() {
      this.cleanCheckpoint = null;
    }

    captureCheckpoint() {
      const mainEl = document.querySelector('main, [role="main"], article, #app, #root') || document.body;
      const baselineTextLength = ((mainEl && mainEl.innerText) || "").trim().length;
      const spRoot = document.getElementById("sp-root");
      if (spRoot && spRoot.parentNode) spRoot.remove();
      const bodyClone = document.body ? document.body.cloneNode(true) : null;
      if (spRoot) (document.body || document.documentElement).appendChild(spRoot);

      this.cleanCheckpoint = {
        url: window.location.href,
        normalizedUrl: normalizeUrl(window.location.href, window.location.origin),
        bodyClone,
        htmlClassName: document.documentElement.className,
        htmlStyleCss: document.documentElement.getAttribute("style") || "",
        scrollX: window.scrollX || 0,
        scrollY: window.scrollY || 0,
        baselineTextLength,
        timestamp: Date.now()
      };
      return this.cleanCheckpoint;
    }

    restoreCheckpoint() {
      if (!this.cleanCheckpoint || !this.cleanCheckpoint.bodyClone) return false;
      const cp = this.cleanCheckpoint;
      if (window.location.href !== cp.url) {
        try { window.history.replaceState(null, "", cp.url); } catch {}
      }
      document.documentElement.className = cp.htmlClassName;
      if (cp.htmlStyleCss) {
        document.documentElement.setAttribute("style", cp.htmlStyleCss);
      } else {
        document.documentElement.removeAttribute("style");
      }

      const spRoot = document.getElementById("sp-root");
      if (spRoot && spRoot.parentNode) spRoot.remove();
      const restoredBody = cp.bodyClone.cloneNode(true);
      if (document.body) document.body.replaceWith(restoredBody);
      if (spRoot) (document.body || document.documentElement).appendChild(spRoot);

      unlockPageScroll();
      try { window.scrollTo(cp.scrollX, cp.scrollY); } catch {}
      return true;
    }
  }

  function findSafeDismissButtons(occluderRoot) {
    const candidates = occluderRoot.querySelectorAll(
      'button, [role="button"], input[type="button"], [aria-label], [class*="close" i], [class*="dismiss" i]'
    );
    const SAFE_CLOSE_REGEX = /\b(close|dismiss|no\s*thanks|skip|not\s*now|maybe\s*later|continue\s*without|reject\s*all|accept\s*all|got\s*it|allow\s*necessary)\b/i;
    const UNSAFE_ACTION_REGEX = /\b(sign\s*in|log\s*in|register|subscribe|buy|checkout|pay|upgrade|install|download)\b/i;

    const scored = [];
    for (const el of candidates) {
      if (el.tagName === "A" && el.hasAttribute("href") && !el.getAttribute("href").startsWith("#")) {
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0 || rect.width > 350 || rect.height > 100) continue;

      const label = [
        el.getAttribute("aria-label") || "",
        el.getAttribute("title") || "",
        el.getAttribute("data-testid") || "",
        el.innerText || ""
      ].join(" ").trim();

      if (UNSAFE_ACTION_REGEX.test(label)) continue;

      let score = 0;
      if (SAFE_CLOSE_REGEX.test(label)) score += 50;
      if (/^(×|✕|✖|x|close)$/i.test((el.innerText || "").trim())) score += 60;
      if (/close|dismiss/i.test(String(el.className || ""))) score += 30;
      if (el.hasAttribute("data-dismiss") || el.hasAttribute("data-close")) score += 40;
      if (score >= 30) scored.push({ el, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.map(item => item.el);
  }

  async function recoverFromViewportOcclusion(checkpointMgr, expectedNormalizedUrl) {
    const expected = expectedNormalizedUrl || normalizeUrl(window.location.href, window.location.origin);
    let check = computeViewportOcclusionRatio();
    if (!check.isOccluded) {
      return { resolved: true, reverted: false, finalOcclusionRatio: check.occlusionRatio, method: "NONE_NEEDED" };
    }

    const sleep = ms => new Promise(r => setTimeout(r, ms));

    const verifyPageIntegrity = (occlusionResult) => {
      const currentNormUrl = normalizeUrl(window.location.href, window.location.origin);
      if (expected && currentNormUrl && currentNormUrl !== expected) return false;
      if (occlusionResult.isOccluded) return false;
      const mainEl = document.querySelector('main, [role="main"], article, #app, #root') || document.body;
      const currentTextLen = ((mainEl && mainEl.innerText) || "").trim().length;
      const baselineLen = (checkpointMgr && checkpointMgr.cleanCheckpoint && checkpointMgr.cleanCheckpoint.baselineTextLength) || 0;
      if (baselineLen > 200 && currentTextLen < baselineLen * 0.5) return false;
      return true;
    };

    // Tier 1: Synthetic Escape key sequence
    try {
      const escInit = { key: "Escape", code: "Escape", keyCode: 27, which: 27, bubbles: true, cancelable: true };
      const target = document.activeElement || document.body;
      if (target) {
        target.dispatchEvent(new KeyboardEvent("keydown", escInit));
        target.dispatchEvent(new KeyboardEvent("keyup", escInit));
      }
      document.dispatchEvent(new KeyboardEvent("keydown", escInit));
      window.dispatchEvent(new KeyboardEvent("keydown", escInit));
    } catch {}
    await sleep(220);

    check = computeViewportOcclusionRatio();
    if (verifyPageIntegrity(check)) {
      unlockPageScroll();
      return { resolved: true, reverted: false, finalOcclusionRatio: check.occlusionRatio, method: "TIER1_ESCAPE" };
    }

    // Tier 2: Safe Semantic Close/Dismiss Button Click (with window.open blocked)
    const origWindowOpen = window.open;
    window.open = () => null;
    try {
      for (const root of check.occluderRoots) {
        const buttons = findSafeDismissButtons(root);
        if (buttons.length > 0) {
          buttons[0].click();
          await sleep(280);
          break;
        }
      }
    } catch {} finally {
      window.open = origWindowOpen;
    }

    check = computeViewportOcclusionRatio();
    if (verifyPageIntegrity(check)) {
      unlockPageScroll();
      return { resolved: true, reverted: false, finalOcclusionRatio: check.occlusionRatio, method: "TIER2_BUTTON_CLICK" };
    }

    if (expected && normalizeUrl(window.location.href, window.location.origin) !== expected && checkpointMgr) {
      checkpointMgr.restoreCheckpoint();
      check = computeViewportOcclusionRatio();
    }

    // Tier 3: Surgical Non-Destructive CSS Suppression (defeats MutationObserver paywall re-injection)
    for (const root of check.occluderRoots) {
      root.setAttribute("data-stylepeek-suppressed-overlay", "true");
      root.style.setProperty("display", "none", "important");
      root.style.setProperty("visibility", "hidden", "important");
      root.style.setProperty("opacity", "0", "important");
      root.style.setProperty("pointer-events", "none", "important");
    }
    unlockPageScroll();
    await sleep(100);

    check = computeViewportOcclusionRatio();
    if (verifyPageIntegrity(check)) {
      return { resolved: true, reverted: false, finalOcclusionRatio: check.occlusionRatio, method: "TIER3_DOM_HIDE" };
    }

    // Fallback: Auto-Revert to Last Clean Pre-Popup Checkpoint
    const revertedOk = checkpointMgr ? checkpointMgr.restoreCheckpoint() : false;
    const postRevertCheck = computeViewportOcclusionRatio();
    if (postRevertCheck.isOccluded) {
      for (const root of postRevertCheck.occluderRoots) {
        root.setAttribute("data-stylepeek-suppressed-overlay", "true");
        root.style.setProperty("display", "none", "important");
        root.style.setProperty("pointer-events", "none", "important");
      }
      unlockPageScroll();
    }
    const finalCheck = computeViewportOcclusionRatio();
    return {
      resolved: !finalCheck.isOccluded,
      reverted: revertedOk,
      finalOcclusionRatio: finalCheck.occlusionRatio,
      method: "AUTO_REVERT_CHECKPOINT"
    };
  }

  /* ── Exports ── */
  SP.occlusionGuard = {
    normalizeUrl,
    urlToLocalFilename,
    computeViewportOcclusionRatio,
    computeRectUnionArea,
    unlockPageScroll,
    CheckpointManager,
    recoverFromViewportOcclusion
  };
  window.spNormalizeUrl = normalizeUrl;
  window.spComputeViewportOcclusionRatio = computeViewportOcclusionRatio;
  window.spRecoverFromViewportOcclusion = recoverFromViewportOcclusion;
  window.SpCheckpointManager = CheckpointManager;
})();
