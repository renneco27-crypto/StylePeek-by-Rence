/**
 * StylePeek Studio — AI Scrollbar Pinpoint HUD
 * js/sp_scroll_pinpoint.js
 *
 * When the user presses or drags the scrollbar (window or inner scroll container),
 * computes an exact, AI-readable pinpoint of the current scroll position:
 * - scrollY / maxScroll (%), viewport & document dimensions
 * - Active section/landmark selector + local progress (%) inside that section
 * - Center-viewport visible element selector (piercing sticky / pointer-events:none wrappers)
 * - Nearest visible heading + text snippet
 * Displays a live HUD pill next to the scrollbar and copies the structured AI pinpoint to clipboard.
 */
(function () {
  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;
  const state = SP.state || {};

  let hudEl = null;
  let hideTimer = null;
  let isTrackingScrollbar = false;
  let activeScrollTarget = null;
  let lastPinpointText = "";
  let lastClickY = 120;

  function buildShortSelector(el) {
    if (!el || el.nodeType !== 1) return "";
    const parts = [];
    let cur = el;
    let depth = 0;
    while (cur && cur.nodeType === 1 && cur !== document.documentElement && depth < 5) {
      const tag = cur.tagName.toLowerCase();
      if (tag === "body") {
        parts.unshift("body");
        break;
      }
      let seg = tag;
      if (cur.id && typeof cur.id === "string" && cur.id.length < 48 && !/^:r[0-9a-z]+:$/i.test(cur.id)) {
        seg += `#${cur.id}`;
        parts.unshift(seg);
        break;
      }
      const testId = cur.getAttribute && cur.getAttribute("data-testid");
      if (testId && testId.length < 48) {
        seg += `[data-testid="${testId}"]`;
        parts.unshift(seg);
        break;
      }
      if (cur.classList && cur.classList.length > 0) {
        const cls = Array.from(cur.classList)
          .filter(c => !c.startsWith("sp-") && c.length < 28 && !/[:[\]()]/.test(c))
          .slice(0, 2);
        if (cls.length) seg += "." + cls.join(".");
      }
      parts.unshift(seg);
      cur = cur.parentElement;
      depth++;
    }
    return parts.join(" > ");
  }

  function findActiveSection(vw, vh) {
    const midY = vh * 0.5;
    const candidates = Array.from(
      document.querySelectorAll("section, article, [data-testid], [data-scene], main > div[id], main > section")
    );
    let best = null;
    let bestScore = Infinity;

    for (const el of candidates) {
      if (!el || (window.isOwn && window.isOwn(el))) continue;
      if (el.id === "sp-root" || (el.closest && el.closest("#sp-root"))) continue;
      const r = el.getBoundingClientRect();
      if (r.height < 60 || r.width < 120) continue;
      if (r.bottom < 0 || r.top > vh) continue;

      const containsCenter = r.top <= midY && r.bottom >= midY;
      const dist = containsCenter ? 0 : Math.min(Math.abs(r.top - midY), Math.abs(r.bottom - midY));
      // Prefer tighter sections that contain the viewport center
      const score = dist * 1000 + r.height;
      if (score < bestScore) {
        bestScore = score;
        best = { el, rect: r };
      }
    }

    if (!best) return null;
    const { el, rect } = best;
    const scrollY = window.scrollY || window.pageYOffset || 0;
    const absTop = Math.round(rect.top + scrollY);
    const absBottom = Math.round(rect.bottom + scrollY);
    const span = Math.max(1, rect.height - vh);
    const localProgress = rect.height > vh
      ? Math.max(0, Math.min(100, Math.round(((-rect.top) / span) * 1000) / 10))
      : Math.max(0, Math.min(100, Math.round(((midY - rect.top) / Math.max(1, rect.height)) * 1000) / 10));

    return {
      selector: buildShortSelector(el),
      absTop,
      absBottom,
      height: Math.round(rect.height),
      localProgress
    };
  }

  function findVisibleHeading(vh) {
    const headings = document.querySelectorAll("h1, h2, h3, [role='heading']");
    let bestText = "";
    let bestDist = Infinity;
    const midY = vh * 0.45;
    for (const h of headings) {
      if (!h || (window.isOwn && window.isOwn(h))) continue;
      if (h.closest && h.closest("#sp-root")) continue;
      const r = h.getBoundingClientRect();
      if (r.width < 10 || r.height < 8 || r.bottom < 0 || r.top > vh) continue;
      const cs = window.getComputedStyle(h);
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.05) continue;
      const txt = (h.innerText || h.textContent || "").replace(/\s+/g, " ").trim();
      if (!txt) continue;
      const dist = Math.abs((r.top + r.bottom) * 0.5 - midY);
      if (dist < bestDist) {
        bestDist = dist;
        bestText = txt.slice(0, 90);
      }
    }
    return bestText;
  }

  function computeScrollPinpoint(scrollContainer) {
    const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
    const vh = window.innerHeight || 800;

    let scrollY, maxScroll, docHeight, containerLabel;
    if (scrollContainer && scrollContainer !== window && scrollContainer !== document.documentElement && scrollContainer !== document.body) {
      scrollY = Math.round(scrollContainer.scrollTop || 0);
      docHeight = Math.round(scrollContainer.scrollHeight || vh);
      maxScroll = Math.max(1, docHeight - Math.round(scrollContainer.clientHeight || vh));
      containerLabel = buildShortSelector(scrollContainer);
    } else {
      scrollY = Math.round(window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0);
      docHeight = Math.round(Math.max(
        document.body ? document.body.scrollHeight : 0,
        document.documentElement ? document.documentElement.scrollHeight : 0,
        vh
      ));
      maxScroll = Math.max(1, docHeight - vh);
      containerLabel = "window";
    }

    const hasScrollbar = docHeight > vh + 4;
    const pct = hasScrollbar ? Math.max(0, Math.min(100, Math.round((scrollY / maxScroll) * 1000) / 10)) : 0;
    const section = findActiveSection(vw, vh);
    const heading = findVisibleHeading(vh);

    // Probe viewport center (piercing sticky / pointer-events:none wrappers via visbugPickElement)
    let centerEl = null;
    try {
      centerEl = window.visbugPickElement
        ? window.visbugPickElement(vw * 0.5, vh * 0.5)
        : document.elementFromPoint(vw * 0.5, vh * 0.5);
    } catch {}
    const centerSel = centerEl ? buildShortSelector(centerEl) : "none";
    const centerSnippet = centerEl
      ? (centerEl.innerText || centerEl.getAttribute?.("aria-label") || "").replace(/\s+/g, " ").trim().slice(0, 80)
      : "";

    const pageName = location.protocol === "file:"
      ? decodeURIComponent(location.pathname.split("/").pop() || location.href)
      : (location.origin + location.pathname + location.search);

    const scrollLine = hasScrollbar
      ? `Scroll (${containerLabel}): y=${scrollY}px / max=${maxScroll}px (${pct}%) | DocHeight: ${docHeight}px | Viewport: ${vw}x${vh}`
      : `Scroll (${containerLabel}): Single-Viewport Page (no scrollbar) | Viewport: ${vw}x${vh} (100vw x 100dvh)`;

    const lines = [
      "[StylePeek Page Pinpoint]",
      `Page: ${pageName}`,
      scrollLine,
      section
        ? `Active Section: ${section.selector} (y=${section.absTop}..${section.absBottom}px, section progress: ${section.localProgress}%)`
        : "Active Section: (top-level document)",
      `Center Element: ${centerSel}${centerSnippet ? ` ("${centerSnippet}")` : ""}`,
      heading ? `Visible Heading: "${heading}"` : ""
    ].filter(Boolean);

    return {
      pct,
      hasScrollbar,
      scrollY,
      maxScroll,
      docHeight,
      vw,
      vh,
      containerLabel,
      section,
      centerSel,
      centerSnippet,
      heading,
      aiText: lines.join("\n")
    };
  }

  function ensureHud() {
    if (hudEl && document.contains(hudEl)) return hudEl;
    hudEl = document.createElement("div");
    hudEl.id = "sp-scroll-pinpoint";
    hudEl.style.cssText = [
      "position:fixed !important",
      "right:78px !important",
      "top:120px !important",
      "z-index:2147483647 !important",
      "background:#1C1C1E !important",
      "color:#F4F3EE !important",
      "border:1px solid #C84B44 !important",
      "border-radius:10px !important",
      "padding:10px 12px !important",
      "font:600 11px/1.45 SFMono-Regular,Menlo,Consolas,monospace !important",
      "box-shadow:0 10px 28px rgba(0,0,0,0.45) !important",
      "max-width:340px !important",
      "pointer-events:auto !important",
      "user-select:text !important",
      "display:none !important"
    ].join(";");

    hudEl.addEventListener("mouseenter", () => {
      if (hideTimer) clearTimeout(hideTimer);
    });
    hudEl.addEventListener("mouseleave", () => {
      scheduleHide(3500);
    });

    (document.body || document.documentElement).appendChild(hudEl);
    return hudEl;
  }

  function scheduleHide(ms = 5500) {
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (hudEl && !isTrackingScrollbar) {
        hudEl.style.setProperty("display", "none", "important");
      }
    }, ms);
  }

  async function copyPinpointToClipboard(info, silent = false) {
    if (!info || !info.aiText) return false;
    lastPinpointText = info.aiText;
    let copied = false;

    // 1. Synchronous execCommand("copy") with an in-viewport, focusable textarea (no opacity:0 / pointer-events:none / -9999px!)
    try {
      const ta = document.createElement("textarea");
      ta.value = info.aiText;
      ta.style.cssText = [
        "position:fixed !important",
        "top:0 !important",
        "left:0 !important",
        "width:2em !important",
        "height:2em !important",
        "padding:0 !important",
        "border:none !important",
        "outline:none !important",
        "box-shadow:none !important",
        "background:transparent !important",
        "color:transparent !important",
        "font-size:12pt !important",
        "z-index:2147483647 !important",
        "pointer-events:auto !important",
        "user-select:text !important"
      ].join(";");
      (document.body || document.documentElement).appendChild(ta);
      ta.focus({ preventScroll: true });
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      copied = document.execCommand("copy");
      ta.remove();
    } catch {}

    // 2. Fallback to async Clipboard API
    if (!copied && navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(info.aiText);
        copied = true;
      } catch {}
    }

    if (!silent && window.showToast) {
      const secTag = info.section ? ` · ${info.section.selector.split(" > ").pop()}` : "";
      window.showToast(
        copied
          ? `Copied AI Pinpoint (${info.pct}% · y=${info.scrollY}px${secTag})`
          : `Pinpoint ready (${info.pct}% · y=${info.scrollY}px) — click Copy AI on badge`
      );
    }
    return copied;
  }

  function renderHud(info, anchorY) {
    const el = ensureHud();
    const vh = window.innerHeight || 800;
    const clampedTop = Math.max(16, Math.min(vh - 150, (anchorY || lastClickY) - 40));
    el.style.setProperty("top", `${Math.round(clampedTop)}px`, "important");
    el.style.setProperty("display", "block", "important");

    const secLine = info.section
      ? `<div style="color:#7CE0D3 !important;margin-top:3px !important;word-break:break-word !important;">Section: ${info.section.selector} (${info.section.localProgress}%)</div>`
      : "";
    const headLine = info.heading
      ? `<div style="color:#E5E7EB !important;margin-top:2px !important;opacity:0.9 !important;">Heading: "${info.heading.slice(0, 56)}"</div>`
      : "";
    const centerLine = `<div style="color:#A8A29E !important;margin-top:2px !important;word-break:break-word !important;">Center: ${info.centerSel}</div>`;

    const headerTitle = info.hasScrollbar
      ? `PINPOINT ${info.pct}% · y=${info.scrollY}px / ${info.maxScroll}px`
      : `PINPOINT · ${info.vw}×${info.vh} (No Scrollbar)`;
    el.innerHTML = `
      <div style="display:flex !important;align-items:center !important;justify-content:space-between !important;gap:10px !important;margin-bottom:4px !important;">
        <span style="color:#F87171 !important;font-weight:800 !important;">${headerTitle}</span>
        <button type="button" id="sp-pinpoint-copy-btn" style="background:#C84B44 !important;color:#FFF !important;border:none !important;border-radius:5px !important;padding:3px 7px !important;font:700 10px/1 sans-serif !important;cursor:pointer !important;flex-shrink:0 !important;">Copy AI</button>
      </div>
      ${secLine}
      ${headLine}
      ${centerLine}
    `;

    el.querySelector("#sp-pinpoint-copy-btn")?.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      copyPinpointToClipboard(info, false);
    });
  }

  function isPressOnWindowScrollbar(e) {
    const docClientW = document.documentElement ? document.documentElement.clientWidth : window.innerWidth;
    const winW = window.innerWidth || docClientW;
    // Vertical scrollbar on right edge (handles both standard 12-17px scrollbar and overlay scrollbar)
    const hasVertScroll = (document.documentElement.scrollHeight || 0) > (window.innerHeight || 0) + 2;
    if (hasVertScroll && docClientW > 0 && e.clientX >= docClientW - 2 && e.clientX <= winW + 2) {
      return true;
    }
    return false;
  }

  function findInnerScrollbarTarget(e) {
    const target = e.target;
    if (!target || target.nodeType !== 1 || target === document.documentElement || target === document.body) return null;
    if (window.isOwn && window.isOwn(target)) return null;
    if (target.scrollHeight > target.clientHeight + 4) {
      const r = target.getBoundingClientRect();
      if (e.clientX >= r.left + target.clientWidth - 2 && e.clientX <= r.right + 2) {
        return target;
      }
    }
    return null;
  }

  function initScrollPinpoint() {
    if (window.__spScrollPinpointInit) return;
    window.__spScrollPinpointInit = true;

    const onScrollbarDown = (e) => {
      if (!SP.state || !SP.state.isEnabled) return;
      if (e.button !== undefined && e.button !== 0) return;
      if (hudEl && (e.target === hudEl || hudEl.contains(e.target))) return;

      const onWinBar = isPressOnWindowScrollbar(e);
      const innerBar = onWinBar ? null : findInnerScrollbarTarget(e);
      if (!onWinBar && !innerBar) return;

      isTrackingScrollbar = true;
      activeScrollTarget = innerBar || window;
      lastClickY = e.clientY || 120;
      if (hideTimer) clearTimeout(hideTimer);

      const info = computeScrollPinpoint(activeScrollTarget);
      renderHud(info, lastClickY);
      copyPinpointToClipboard(info, true);
    };

    window.addEventListener("mousedown", onScrollbarDown, true);
    window.addEventListener("pointerdown", onScrollbarDown, true);

    const onScrollUpdate = () => {
      if (!isTrackingScrollbar) return;
      const info = computeScrollPinpoint(activeScrollTarget);
      renderHud(info, lastClickY);
    };
    window.addEventListener("scroll", onScrollUpdate, true);

    const onScrollbarRelease = () => {
      if (!isTrackingScrollbar) return;
      isTrackingScrollbar = false;
      const info = computeScrollPinpoint(activeScrollTarget);
      renderHud(info, lastClickY);
      copyPinpointToClipboard(info, false);
      scheduleHide(6000);
    };
    window.addEventListener("mouseup", onScrollbarRelease, true);
    window.addEventListener("pointerup", onScrollbarRelease, true);
  }

  function captureAndCopyPinpoint() {
    const info = computeScrollPinpoint(window);
    const activeEl = state.selectedEl || SP.lastSelectedEl;
    if (activeEl && document.contains(activeEl)) {
      const selPath = buildShortSelector(activeEl);
      const sr = activeEl.getBoundingClientRect();
      const selTxt = (activeEl.innerText || activeEl.getAttribute?.("aria-label") || "").replace(/\s+/g, " ").trim().slice(0, 80);
      info.aiText += `\nSelected Element: ${selPath} (rect: x=${Math.round(sr.left)}, y=${Math.round(sr.top)}, ${Math.round(sr.width)}x${Math.round(sr.height)})${selTxt ? ` ("${selTxt}")` : ""}`;
    }
    // Copy FIRST synchronously inside the click gesture so file:/// clipboard never loses activation
    copyPinpointToClipboard(info, false);
    renderHud(info, Math.round((window.innerHeight || 800) * 0.25));
    scheduleHide(6000);
    return info;
  }

  SP.scrollPinpoint = {
    initScrollPinpoint,
    computeScrollPinpoint,
    copyPinpointToClipboard,
    captureAndCopyPinpoint,
    getLastPinpoint: () => lastPinpointText
  };
  window.initScrollPinpoint = initScrollPinpoint;
  window.captureAndCopyPinpoint = captureAndCopyPinpoint;
  window.getStylePeekScrollPinpoint = () => computeScrollPinpoint(window);
})();
