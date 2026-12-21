/**
 * StylePeek Studio — Container-Locked Coordinates, Aspect-Ratio & Proportional cqw/% Scaling
 * js/sp_container_lock.js
 *
 * Solves viewport-vs-container coordinate drift, aspect-ratio mismatch, and vw/px font drift:
 * - Measures exact container-relative percentages (left%, top%, width%, height%)
 * - Reads true naturalWidth/naturalHeight of background-image or <img> for exact CSS aspect-ratio
 * - Sets container-type: inline-size on parent and scales text via cqw and images/boxes via %
 */
(function () {
  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;

  function round2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  function extractBgImageUrl(el) {
    if (!el || el.nodeType !== 1) return null;
    const bg = window.getComputedStyle(el).backgroundImage || "";
    const m = bg.match(/url\(["']?([^"')]+)["']?\)/i);
    return m ? m[1] : null;
  }

  /**
   * Finds the nearest meaningful reference container for relative % / cqw positioning:
   * 1) Nearest ancestor with a background-image or container-type: inline-size
   * 2) Nearest positioned ancestor (offsetParent)
   * 3) Immediate parentElement (fallback)
   */
  function findReferenceContainer(el) {
    if (!el || el.nodeType !== 1) return null;
    let cur = el.parentElement;
    let positionedFallback = null;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      if (window.isOwn && window.isOwn(cur)) {
        cur = cur.parentElement;
        continue;
      }
      const cs = window.getComputedStyle(cur);
      const hasBgImg = cs.backgroundImage && cs.backgroundImage !== "none" && cs.backgroundImage.includes("url(");
      const isContainer = cs.containerType && cs.containerType.includes("inline-size");
      const hasLockedAttr = cur.getAttribute("data-sp-container-root") === "true";
      if (hasBgImg || isContainer || hasLockedAttr) return cur;
      if (!positionedFallback && cs.position && cs.position !== "static") {
        positionedFallback = cur;
      }
      cur = cur.parentElement;
    }
    return positionedFallback || el.parentElement || document.body;
  }

  /**
   * Computes exact container-relative percentages and cqw font size for `el`.
   */
  function measureRelativeToContainer(el, containerOverride = null) {
    if (!el || el.nodeType !== 1) return null;
    const container = containerOverride || findReferenceContainer(el);
    if (!container) return null;

    const r = el.getBoundingClientRect();
    const cr = container.getBoundingClientRect();
    const cw = Math.max(1, cr.width);
    const ch = Math.max(1, cr.height);
    const cs = window.getComputedStyle(el);
    const fontPx = parseFloat(cs.fontSize) || 16;

    return {
      container,
      containerWidth: cw,
      containerHeight: ch,
      leftPct: round2(((r.left - cr.left) / cw) * 100),
      topPct: round2(((r.top - cr.top) / ch) * 100),
      widthPct: round2((r.width / cw) * 100),
      heightPct: round2((r.height / ch) * 100),
      fontCqw: round2((fontPx / cw) * 100),
      fontPx: round2(fontPx)
    };
  }

  /**
   * Reads natural pixel dimensions of an element's background-image or <img>.
   */
  function probeNaturalImageSize(el) {
    return new Promise((resolve) => {
      if (!el || el.nodeType !== 1) return resolve(null);
      if (el.tagName === "IMG" && el.naturalWidth > 0 && el.naturalHeight > 0) {
        return resolve({ width: el.naturalWidth, height: el.naturalHeight });
      }
      const directImg = el.querySelector(":scope > img");
      if (directImg && directImg.naturalWidth > 0 && directImg.naturalHeight > 0) {
        const dr = directImg.getBoundingClientRect();
        const er = el.getBoundingClientRect();
        if (dr.width >= er.width * 0.85 && dr.height >= er.height * 0.85) {
          return resolve({ width: directImg.naturalWidth, height: directImg.naturalHeight });
        }
      }
      const bgUrl = extractBgImageUrl(el);
      if (!bgUrl) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          return resolve({ width: Math.round(r.width), height: Math.round(r.height), fromBox: true });
        }
        return resolve(null);
      }
      const probe = new Image();
      probe.onload = () => {
        if (probe.naturalWidth > 0 && probe.naturalHeight > 0) {
          resolve({ width: probe.naturalWidth, height: probe.naturalHeight, url: bgUrl });
        } else {
          resolve(null);
        }
      };
      probe.onerror = () => resolve(null);
      probe.src = bgUrl;
    });
  }

  /**
   * Ensures a container element has container-type: inline-size, position: relative,
   * and locked exact aspect-ratio matching its background picture / natural dimensions.
   */
  async function lockContainerRoot(container) {
    if (!container || container === document.body || container === document.documentElement) return null;
    const cs = window.getComputedStyle(container);
    if (cs.position === "static") {
      container.style.setProperty("position", "relative", "important");
    }
    container.style.setProperty("container-type", "inline-size", "important");
    container.setAttribute("data-sp-container-root", "true");

    const nat = await probeNaturalImageSize(container);
    if (nat && nat.width > 0 && nat.height > 0) {
      container.style.setProperty("aspect-ratio", `${nat.width} / ${nat.height}`, "important");
      if (extractBgImageUrl(container)) {
        container.style.setProperty("background-size", "100% 100%", "important");
        container.style.setProperty("background-repeat", "no-repeat", "important");
      }
    }
    return nat;
  }

  /**
   * Locks a child element's position (left%, top%), width (%), and font-size (cqw)
   * relative to its parent container / background picture so any screen size preserves alignment.
   */
  async function lockElementToContainer(el, opts = {}) {
    if (!el || el.nodeType !== 1) return null;
    const container = opts.container || findReferenceContainer(el);
    if (!container) return null;

    // Snapshot geometry BEFORE mutating container or element
    const m = measureRelativeToContainer(el, container);
    if (!m) return null;

    const nat = await lockContainerRoot(container);

    // Bake any StylePeek pixel translate offset directly into the % coordinates
    el.style.removeProperty("translate");
    el._spTranslate = { x: 0, y: 0 };

    el.style.setProperty("position", "absolute", "important");
    el.style.setProperty("left", `${m.leftPct}%`, "important");
    el.style.setProperty("top", `${m.topPct}%`, "important");
    el.style.setProperty("margin", "0", "important");

    const isMediaOrBox =
      el.tagName === "IMG" ||
      el.tagName === "SVG" ||
      el.tagName === "CANVAS" ||
      el.querySelector("img, svg, canvas") !== null ||
      opts.lockWidth !== false;

    if (isMediaOrBox) {
      el.style.setProperty("width", `${m.widthPct}%`, "important");
      if (el.tagName === "IMG") {
        el.style.setProperty("height", "auto", "important");
      }
    }

    const hasText = (el.textContent || "").trim().length > 0 && el.tagName !== "IMG" && el.tagName !== "SVG";
    if (hasText) {
      el.style.setProperty("font-size", `${m.fontCqw}cqw`, "important");
    }

    el.setAttribute("data-sp-container-locked", "true");
    return { metrics: m, containerAspect: nat };
  }

  /**
   * Updates font-size in cqw relative to the element's reference container.
   */
  async function setElementFontCqw(el, cqwValue) {
    if (!el || el.nodeType !== 1) return;
    const val = round2(Math.max(0.2, Math.min(40, Number(cqwValue) || 2)));
    const container = findReferenceContainer(el);
    if (container) await lockContainerRoot(container);
    el.style.setProperty("font-size", `${val}cqw`, "important");
    // Also scale direct text spans/paragraphs inside if this is a text wrapper
    el.querySelectorAll(":scope > span, :scope > p, :scope > strong, :scope > b").forEach((child) => {
      child.style.setProperty("font-size", "inherit", "important");
    });
    el.setAttribute("data-sp-container-locked", "true");
  }

  /**
   * Updates element (image or inner box) width in % relative to its parent container.
   */
  async function setElementWidthPct(el, pctValue) {
    if (!el || el.nodeType !== 1) return;
    const val = round2(Math.max(1, Math.min(100, Number(pctValue) || 25)));
    const container = findReferenceContainer(el);
    if (container) await lockContainerRoot(container);
    el.style.setProperty("width", `${val}%`, "important");
    el.style.removeProperty("min-width");
    el.style.removeProperty("max-width");
    if (el.tagName === "IMG") {
      el.style.setProperty("height", "auto", "important");
    }
    el.setAttribute("data-sp-container-locked", "true");
  }

  /**
   * When a parent div is resized from oldW -> newW, proportionally scales any non-cqw
   * child fonts and images inside it if proportional child scaling is enabled.
   */
  function scaleChildrenProportionallyOnDivResize(divEl, oldWidth, newWidth) {
    if (!divEl || !oldWidth || !newWidth || oldWidth <= 0 || newWidth <= 0) return;
    const ratio = newWidth / oldWidth;
    if (Math.abs(ratio - 1) < 0.001) return;

    // Ensure container-type: inline-size so cqw children auto-scale natively
    const cs = window.getComputedStyle(divEl);
    if (!cs.containerType || !cs.containerType.includes("inline-size")) {
      divEl.style.setProperty("container-type", "inline-size", "important");
    }

    const children = divEl.querySelectorAll("*");
    children.forEach((child) => {
      if (window.isOwn && window.isOwn(child)) return;
      const inlineFs = child.style.fontSize || "";
      if (!inlineFs.endsWith("cqw")) {
        const curFs = parseFloat(window.getComputedStyle(child).fontSize);
        if (curFs > 0) {
          const cqw = round2((curFs / oldWidth) * 100);
          child.style.setProperty("font-size", `${cqw}cqw`, "important");
        }
      }
      if (child.tagName === "IMG" || child.tagName === "SVG") {
        const inlineW = child.style.width || "";
        if (!inlineW.endsWith("%")) {
          const cr = child.getBoundingClientRect();
          if (cr.width > 0) {
            const pct = round2(Math.min(100, (cr.width / oldWidth) * 100));
            child.style.setProperty("width", `${pct}%`, "important");
            if (child.tagName === "IMG") child.style.setProperty("height", "auto", "important");
          }
        }
      }
    });
  }

  /**
   * Formats a clean CSS rule snippet showing the locked container + child rules.
   */
  function buildLockedCssSnippet(el, lockResult) {
    if (!el || !lockResult || !lockResult.metrics) return "";
    const m = lockResult.metrics;
    const cSel = window.getElementSelector ? window.getElementSelector(m.container) : ".container";
    const eSel = window.getElementSelector ? window.getElementSelector(el) : ".overlay";
    const aspectLine = lockResult.containerAspect
      ? `  aspect-ratio: ${lockResult.containerAspect.width} / ${lockResult.containerAspect.height};\n`
      : "";
    return `${cSel} {\n  position: relative;\n${aspectLine}  container-type: inline-size;\n}\n${eSel} {\n  position: absolute;\n  left: ${m.leftPct}%;\n  top: ${m.topPct}%;\n  width: ${m.widthPct}%;\n  font-size: ${m.fontCqw}cqw;\n}`;
  }

  /**
   * Snapshots an element's own font/padding/line-height/alignment and all inner text/image/SVG descendants
   * at the start of a resize drag so scaling stays drift-free, centered, and strictly inside the box.
   */
  function snapshotElementContentForResize(el) {
    if (!el || el.nodeType !== 1) return null;
    const cs = window.getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const tag = el.tagName ? el.tagName.toUpperCase() : "";
    const hasOwnText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim().length > 0);
    const isCentered =
      cs.textAlign === "center" ||
      cs.justifyContent === "center" ||
      tag === "BUTTON" ||
      (tag === "A" && (cs.display.includes("flex") || cs.display === "inline-block" || parseFloat(cs.borderRadius) > 4));
    const items = [];
    const descendants = el.querySelectorAll("*");
    descendants.forEach((child) => {
      if (window.isOwn && window.isOwn(child)) return;
      const ccs = window.getComputedStyle(child);
      const cr = child.getBoundingClientRect();
      const ctag = child.tagName ? child.tagName.toUpperCase() : "";
      const isMedia = ctag === "IMG" || ctag === "SVG" || ctag === "VIDEO" || ctag === "CANVAS";
      const childHasText = !isMedia && Array.from(child.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim().length > 0);
      if (isMedia || childHasText) {
        items.push({
          node: child,
          isMedia,
          fontSize: parseFloat(ccs.fontSize) || 0,
          lineHeight: parseFloat(ccs.lineHeight) || 0,
          width: cr.width,
          height: cr.height
        });
      }
    });
    return {
      width: Math.max(1, r.width),
      height: Math.max(1, r.height),
      display: cs.display || "",
      flexDirection: cs.flexDirection || "",
      isCentered,
      hasOwnText,
      fontSize: parseFloat(cs.fontSize) || 0,
      lineHeight: parseFloat(cs.lineHeight) || 0,
      padT: parseFloat(cs.paddingTop) || 0,
      padR: parseFloat(cs.paddingRight) || 0,
      padB: parseFloat(cs.paddingBottom) || 0,
      padL: parseFloat(cs.paddingLeft) || 0,
      items
    };
  }

  /**
   * Proportionally scales an element's own text, padding, line-height AND inner text/images/SVGs,
   * preserving center alignment and guaranteeing text stays strictly inside the resized div box.
   */
  function applyProportionalResizeScale(el, snap, scaleX, scaleY, isUniform) {
    if (!el || !snap) return;
    const ratio = isUniform ? scaleX : Math.min(scaleX, scaleY);
    if (!Number.isFinite(ratio) || ratio <= 0) return;

    el.style.setProperty("box-sizing", "border-box", "important");
    el.style.setProperty("overflow", "hidden", "important");

    // Scale padding proportionally so buttons/cards don't push text out when shrunk
    if (snap.padT || snap.padR || snap.padB || snap.padL) {
      el.style.setProperty(
        "padding",
        `${round2(snap.padT * scaleY)}px ${round2(snap.padR * scaleX)}px ${round2(snap.padB * scaleY)}px ${round2(snap.padL * scaleX)}px`,
        "important"
      );
    }

    // Keep centered pills/buttons/containers dead-center inside their box
    if (snap.isCentered) {
      const targetDisplay = snap.display.startsWith("inline") ? "inline-flex" : "flex";
      el.style.setProperty("display", targetDisplay, "important");
      el.style.setProperty("align-items", "center", "important");
      el.style.setProperty("justify-content", "center", "important");
      el.style.setProperty("text-align", "center", "important");
    }

    // Wrap & contain text inside the resized box
    el.style.setProperty("white-space", "normal", "important");
    el.style.setProperty("overflow-wrap", "break-word", "important");
    el.style.setProperty("word-break", "break-word", "important");

    const curW = Math.max(8, snap.width * scaleX);
    const curH = Math.max(8, snap.height * scaleY);
    const isTallVerticalText = snap.hasOwnText && !isUniform && (curH > curW * 1.5) && (scaleY > scaleX * 1.25);

    if (snap.hasOwnText && snap.fontSize > 0) {
      if (isTallVerticalText) {
        // Tall vertical rectangle -> orient text vertically to fill the height naturally
        el.style.setProperty("writing-mode", "vertical-rl", "important");
        el.style.setProperty("text-orientation", "mixed", "important");
      } else {
        el.style.removeProperty("writing-mode");
        el.style.removeProperty("text-orientation");
      }
      const baseScale = isTallVerticalText ? Math.min(scaleY, Math.max(scaleX * 1.6, 0.85)) : ratio;
      let fs = Math.max(6, snap.fontSize * baseScale);
      el.style.setProperty("font-size", `${round2(fs)}px`, "important");
      el.style.setProperty("line-height", "1.15", "important");
      // Auto-fit pass: if text still overflows width or height, shrink font smoothly to fit inside box
      for (let pass = 0; pass < 4; pass++) {
        const ow = el.scrollWidth > el.clientWidth + 1 ? el.clientWidth / Math.max(1, el.scrollWidth) : 1;
        const oh = el.scrollHeight > el.clientHeight + 1 ? el.clientHeight / Math.max(1, el.scrollHeight) : 1;
        const fit = Math.min(ow, oh);
        if (fit >= 0.98 || fs <= 6) break;
        fs = Math.max(6, fs * fit * 0.96);
        el.style.setProperty("font-size", `${round2(fs)}px`, "important");
      }
    }

    const maxInnerW = Math.max(4, el.clientWidth || (snap.width * scaleX));
    const maxInnerH = Math.max(4, el.clientHeight || (snap.height * scaleY));

    for (const item of snap.items) {
      if (item.isMedia) {
        // Keep exact original proportion to the div and NEVER exceed the div's bounds
        if (item.width > 0 && item.height > 0) {
          let targetW = Math.max(4, item.width * ratio);
          let targetH = Math.max(4, item.height * ratio);
          if (targetW > maxInnerW || targetH > maxInnerH) {
            const clamp = Math.min(maxInnerW / targetW, maxInnerH / targetH);
            targetW = Math.max(4, targetW * clamp);
            targetH = Math.max(4, targetH * clamp);
          }
          item.node.style.setProperty("width", `${round2(targetW)}px`, "important");
          item.node.style.setProperty("height", `${round2(targetH)}px`, "important");
          item.node.style.setProperty("max-width", "100%", "important");
          item.node.style.setProperty("max-height", "100%", "important");
          item.node.style.setProperty("object-fit", "contain", "important");
        }
      } else if (item.fontSize > 0) {
        item.node.style.setProperty("max-width", "100%", "important");
        item.node.style.setProperty("max-height", "100%", "important");
        item.node.style.setProperty("white-space", "normal", "important");
        item.node.style.setProperty("overflow-wrap", "break-word", "important");
        item.node.style.setProperty("font-size", `${round2(Math.max(6, item.fontSize * ratio))}px`, "important");
        item.node.style.setProperty("line-height", "1.2", "important");
      }
    }

    // Final container-wide auto-fit pass for multi-child divs (like Image 4: Central Office / address)
    if (snap.items.length > 0 && el.clientWidth > 10 && el.clientHeight > 10) {
      const ow = el.scrollWidth > el.clientWidth + 2 ? el.clientWidth / Math.max(1, el.scrollWidth) : 1;
      const oh = el.scrollHeight > el.clientHeight + 2 ? el.clientHeight / Math.max(1, el.scrollHeight) : 1;
      const fit = Math.min(ow, oh);
      if (fit < 0.98) {
        for (const item of snap.items) {
          if (!item.isMedia && item.fontSize > 0) {
            const cur = parseFloat(item.node.style.fontSize) || item.fontSize * ratio;
            item.node.style.setProperty("font-size", `${round2(Math.max(6, cur * fit * 0.95))}px`, "important");
          }
        }
      }
    }
  }

  function snapshotMultiResize(multiSet, primaryEl) {
    const list = [];
    if (!multiSet || multiSet.size <= 1) return list;
    multiSet.forEach((node) => {
      if (node === primaryEl) return;
      const mr = node.getBoundingClientRect();
      list.push({ node, width: mr.width, height: mr.height, snap: snapshotElementContentForResize(node) });
    });
    return list;
  }

  function applyMultiResize(multiSnaps, scaleX, scaleY, isUniform, shouldScaleContent) {
    if (!multiSnaps || !multiSnaps.length) return;
    multiSnaps.forEach((ms) => {
      const mw = Math.max(8, Math.round(ms.width * scaleX));
      const mh = Math.max(8, Math.round(ms.height * (isUniform ? scaleX : scaleY)));
      if (window.applySizeToElement) window.applySizeToElement(ms.node, mw, mh);
      else { ms.node.style.width = mw + "px"; ms.node.style.height = mh + "px"; }
      if (shouldScaleContent && ms.snap) applyProportionalResizeScale(ms.node, ms.snap, scaleX, scaleY, isUniform);
    });
  }

  SP.containerLock = {
    findReferenceContainer,
    measureRelativeToContainer,
    probeNaturalImageSize,
    lockContainerRoot,
    lockElementToContainer,
    setElementFontCqw,
    setElementWidthPct,
    scaleChildrenProportionallyOnDivResize,
    snapshotElementContentForResize,
    applyProportionalResizeScale,
    snapshotMultiResize,
    applyMultiResize,
    buildLockedCssSnippet
  };

  window.spMeasureRelativeToContainer = measureRelativeToContainer;
  window.spLockElementToContainer = lockElementToContainer;
  window.spScaleChildrenOnDivResize = scaleChildrenProportionallyOnDivResize;
})();
