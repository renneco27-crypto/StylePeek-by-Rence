/**
 * StylePeek Studio — Bi-Directional HTML-to-PPTX Compiler (Paired with PPT-DevMode 3D & GSAP Studio)
 * js/sp_html2pptx.js
 *
 * Converts any live webpage DOM into a multi-slide or full-canvas editable OpenXML .pptx presentation:
 * 1. Stamps deterministic data-ppt-dom-id onto every visual DOM box so original HTML remembers every <div>
 * 2. Captures lossless self-contained original_site.html (preserving scripts for non-destructive round-trip)
 * 3. Extracts computed styles, Flexbox/Grid layout rules, :hover CSS rules, SVGs, and raster images
 * 4. Compiles native OpenXML .pptx slides with !!domId Morph names, PPT_DEV_META Shape.Tags, and /ppt/devmode/*
 */
(function () {
  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;

  const EMU_PER_PX = 9525; // 914400 EMU/inch / 96 px/inch
  const DEFAULT_SLIDE_W_PX = 1440;
  const DEFAULT_SLIDE_H_PX = 810;

  function rgbStringToHex(rawColor) {
    if (!rawColor || rawColor === "transparent") return null;
    const s = String(rawColor).trim();
    if (/^#[0-9a-f]{6}$/i.test(s)) return s.toUpperCase();
    if (/^#[0-9a-f]{3}$/i.test(s)) {
      return ("#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toUpperCase();
    }
    const m = s.match(/rgba?\(\s*([\d.]+)\s*[, ]\s*([\d.]+)\s*[, ]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)/i);
    if (!m) return null;
    const r = Math.max(0, Math.min(255, Math.round(Number(m[1]))));
    const g = Math.max(0, Math.min(255, Math.round(Number(m[2]))));
    const b = Math.max(0, Math.min(255, Math.round(Number(m[3]))));
    const a = m[4] !== undefined ? Number(m[4]) : 1;
    if (a <= 0.01) return null;
    return {
      hex: "#" + [r, g, b].map(v => v.toString(16).padStart(2, "0")).join("").toUpperCase(),
      alpha: Math.max(0, Math.min(1, a))
    };
  }

  function normalizeColorObj(rawColor, fallbackHex = "#FAF9F6") {
    const res = rgbStringToHex(rawColor);
    if (!res) return null;
    if (typeof res === "string") return { hex: res, alpha: 1 };
    return res.hex ? res : { hex: fallbackHex, alpha: 1 };
  }

  function xmlEsc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function mineHoverRulesForElement(el) {
    const hoverDelta = {};
    try {
      for (const sheet of Array.from(document.styleSheets || [])) {
        let rules;
        try { rules = sheet.cssRules; } catch { continue; }
        if (!rules) continue;
        for (const rule of Array.from(rules)) {
          if (!rule.selectorText || !rule.selectorText.includes(":hover")) continue;
          const parts = rule.selectorText.split(",");
          for (const rawSel of parts) {
            if (!rawSel.includes(":hover")) continue;
            const baseSel = rawSel.replace(/:hover\b/g, "").trim();
            if (!baseSel) continue;
            try {
              if (el.matches(baseSel)) {
                const st = rule.style;
                if (st.backgroundColor) {
                  const c = normalizeColorObj(st.backgroundColor);
                  if (c) hoverDelta.fill = c.hex;
                }
                if (st.color) {
                  const tc = normalizeColorObj(st.color);
                  if (tc) hoverDelta.textColor = tc.hex;
                }
                if (st.opacity) hoverDelta.opacity = parseFloat(st.opacity);
                if (st.backdropFilter || st.webkitBackdropFilter) {
                  const bf = st.backdropFilter || st.webkitBackdropFilter;
                  const bm = /blur\(([\d.]+)px\)/.exec(bf);
                  if (bm) {
                    hoverDelta.backdropBlur = parseFloat(bm[1]);
                    hoverDelta.effectSocket = "glassmorphism";
                  }
                }
                if (st.transform && /scale\(([\d.]+)\)/.test(st.transform)) {
                  hoverDelta.scale = parseFloat(RegExp.$1);
                }
              }
            } catch {}
          }
        }
      }
    } catch {}
    return hoverDelta;
  }

  function hasDirectText(el) {
    for (const child of Array.from(el.childNodes || [])) {
      if (child.nodeType === 3 && child.nodeValue && child.nodeValue.trim().length > 0) {
        return true;
      }
    }
    return false;
  }

  function deriveSemanticDomId(el, index, usedSet) {
    const sanitize = SP.pptMeta ? SP.pptMeta.sanitizeDomId : (s => String(s || "el").replace(/[^a-zA-Z0-9_-]+/g, "-"));
    const existingAttr = el.getAttribute("data-ppt-dom-id");
    if (existingAttr && !usedSet.has(existingAttr)) {
      usedSet.add(existingAttr);
      return existingAttr;
    }
    let candidate = "";
    if (el.id && !el.id.startsWith("sp-")) {
      candidate = sanitize(el.id, index);
    } else {
      const tag = el.tagName.toLowerCase();
      const firstClass = (typeof el.className === "string" ? el.className : "")
        .split(/\s+/)
        .find(c => c && !c.startsWith("sp-") && !c.includes(":") && !c.includes("[") && c.length < 28);
      candidate = sanitize(firstClass ? `${tag}-${firstClass}` : `${tag}-box-${index}`, index);
    }
    let unique = candidate;
    let suffix = 1;
    while (usedSet.has(unique)) {
      unique = `${candidate}-${++suffix}`;
    }
    usedSet.add(unique);
    return unique;
  }

  async function rasterizeImageOrSvgToPngDataUri(el, w, h) {
    try {
      const tag = el.tagName.toLowerCase();
      if (tag === "img") {
        if (el.src && el.src.startsWith("data:image/png")) return el.src;
        if (el.naturalWidth > 0 && el.complete) {
          const c = document.createElement("canvas");
          c.width = Math.min(2048, el.naturalWidth);
          c.height = Math.min(2048, el.naturalHeight);
          const ctx = c.getContext("2d");
          ctx.drawImage(el, 0, 0, c.width, c.height);
          return c.toDataURL("image/png");
        }
      } else if (tag === "svg") {
        const clone = el.cloneNode(true);
        if (!clone.getAttribute("xmlns")) clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
        clone.setAttribute("width", String(Math.max(16, Math.round(w))));
        clone.setAttribute("height", String(Math.max(16, Math.round(h))));
        const xml = new XMLSerializer().serializeToString(clone);
        const svg64 = "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(xml)));
        const img = new Image();
        const loaded = await new Promise(resolve => {
          img.onload = () => resolve(true);
          img.onerror = () => resolve(false);
          img.src = svg64;
        });
        if (loaded) {
          const c = document.createElement("canvas");
          c.width = Math.max(16, Math.round(w * 2));
          c.height = Math.max(16, Math.round(h * 2));
          const ctx = c.getContext("2d");
          ctx.drawImage(img, 0, 0, c.width, c.height);
          return c.toDataURL("image/png");
        }
      }
    } catch {}
    return null;
  }

  async function captureSelfContainedOriginalHtml(keepScripts = true) {
    const rootOverlay = document.getElementById("sp-root");
    if (rootOverlay && rootOverlay.parentNode) rootOverlay.remove();
    const docClone = document.documentElement.cloneNode(true);
    if (rootOverlay) (document.body || document.documentElement).appendChild(rootOverlay);

    docClone.querySelectorAll(
      "#sp-root, [id^='sp-'], #__figma_h2d_chrome_extension_toolbar__, ins.adsbygoogle, [id^='google_ads'], iframe#google_esf"
    ).forEach(e => e.remove());

    if (!keepScripts) {
      docClone.querySelectorAll("script").forEach(s => s.remove());
    }

    // Inline images as data URIs where CORS permits
    const origImgs = Array.from(document.querySelectorAll("img"));
    const cloneImgs = Array.from(docClone.querySelectorAll("img"));
    for (let i = 0; i < cloneImgs.length; i++) {
      const cImg = cloneImgs[i];
      const oImg = origImgs[i];
      if (oImg && oImg.naturalWidth && oImg.complete) {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = oImg.naturalWidth;
          canvas.height = oImg.naturalHeight;
          canvas.getContext("2d").drawImage(oImg, 0, 0);
          cImg.setAttribute("src", canvas.toDataURL("image/png"));
        } catch {
          if (oImg.src) cImg.setAttribute("src", oImg.src);
        }
      }
    }

    // Inline active stylesheets
    let cssBundle = "\n/* StylePeek Original Site Style Snapshot */\n";
    for (const sheet of Array.from(document.styleSheets || [])) {
      try {
        if (sheet.ownerNode && sheet.ownerNode.closest && sheet.ownerNode.closest("#sp-root")) continue;
        if (sheet.cssRules) {
          cssBundle += Array.from(sheet.cssRules).map(r => r.cssText).join("\n") + "\n";
        }
      } catch {}
    }

    let head = docClone.querySelector("head");
    if (!head) {
      head = document.createElement("head");
      docClone.insertBefore(head, docClone.firstChild);
    }
    const inlinedStyle = document.createElement("style");
    inlinedStyle.setAttribute("data-ppt-devmode-base-styles", "1");
    inlinedStyle.textContent = cssBundle;
    head.appendChild(inlinedStyle);

    return "<!DOCTYPE html>\n" + docClone.outerHTML;
  }

  /**
   * Walks live DOM, stamps data-ppt-dom-id, extracts renderable boxes + PPT_DEV_META.
   */
  async function extractDomBoxesForPptx(options = {}) {
    const scrollX = window.scrollX || window.pageXOffset || 0;
    const scrollY = window.scrollY || window.pageYOffset || 0;
    const vpWidth = Math.max(390, Math.min(1920, Math.round(window.innerWidth || DEFAULT_SLIDE_W_PX)));
    const vpHeight = Math.max(540, Math.round(window.innerHeight || DEFAULT_SLIDE_H_PX));

    const usedIds = new Set();
    const items = [];
    const domManifest = {};

    const bodyCs = window.getComputedStyle(document.body || document.documentElement);
    const htmlCs = window.getComputedStyle(document.documentElement);
    const pageBg = normalizeColorObj(bodyCs.backgroundColor) || normalizeColorObj(htmlCs.backgroundColor) || { hex: "#FFFFFF", alpha: 1 };

    const rawNodes = Array.from((document.body || document.documentElement).querySelectorAll("*"));
    const allNodes = (SP.sceneExtractor && SP.sceneExtractor.sortElementsByStackingContext)
      ? SP.sceneExtractor.sortElementsByStackingContext(rawNodes, document.body || document.documentElement)
      : rawNodes;
    let idx = 0;

    for (const el of allNodes) {
      if (items.length >= 260) break;
      if (el.id === "sp-root" || (el.closest && (el.closest("#sp-root") || el.closest("svg") && el.tagName.toLowerCase() !== "svg"))) {
        continue;
      }
      const tag = el.tagName.toLowerCase();
      if (["script", "style", "noscript", "meta", "link", "head", "title", "br", "wbr", "template"].includes(tag)) {
        continue;
      }

      const cs = window.getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity || "1") <= 0.01) {
        continue;
      }

      const rect = el.getBoundingClientRect();
      const rawAbsRect = { left: rect.left + scrollX, top: rect.top + scrollY, width: rect.width, height: rect.height };
      const tf = (SP.sceneExtractor && SP.sceneExtractor.decomposeCssTransform)
        ? SP.sceneExtractor.decomposeCssTransform(cs.transform, el.offsetWidth, el.offsetHeight, rawAbsRect)
        : { rotDeg: 0, pitchDeg: 0, yawDeg: 0, tz: 0 };

      let absX = tf.unrotatedX !== undefined ? tf.unrotatedX : rawAbsRect.left;
      let absY = tf.unrotatedY !== undefined ? tf.unrotatedY : rawAbsRect.top;
      let w = tf.unrotatedW !== undefined ? tf.unrotatedW : rawAbsRect.width;
      let h = tf.unrotatedH !== undefined ? tf.unrotatedH : rawAbsRect.height;
      if (w < 6 || h < 6 || absX + w < 0 || absY + h < 0) continue;

      const clipRes = (SP.sceneExtractor && SP.sceneExtractor.computeOverflowClip)
        ? SP.sceneExtractor.computeOverflowClip(el, absX, absY, w, h, scrollX, scrollY)
        : { visible: true, x: absX, y: absY, w, h, crop: null };
      if (!clipRes.visible) continue;
      absX = clipRes.x; absY = clipRes.y; w = clipRes.w; h = clipRes.h;
      const imgCrop = clipRes.crop;

      const bgObj = normalizeColorObj(cs.backgroundColor);
      const borderW = parseFloat(cs.borderTopWidth || "0") || 0;
      const borderObj = borderW > 0 ? normalizeColorObj(cs.borderTopColor) : null;
      const hasBgGrad = cs.backgroundImage && cs.backgroundImage !== "none" && cs.backgroundImage.includes("gradient");
      const isMedia = tag === "img" || tag === "svg";
      const directTxt = !isMedia && hasDirectText(el);
      const leafText = directTxt ? (el.innerText || el.textContent || "").trim() : "";

      const isVisualBox = Boolean(bgObj || borderObj || hasBgGrad || isMedia || leafText.length > 0);
      if (!isVisualBox) continue;

      idx++;
      const domId = deriveSemanticDomId(el, idx, usedIds);
      el.setAttribute("data-ppt-dom-id", domId);

      const parentTagged = el.parentElement && el.parentElement.closest ? el.parentElement.closest("[data-ppt-dom-id]") : null;
      const parentCs = el.parentElement ? window.getComputedStyle(el.parentElement) : null;

      const corners = [
        parseFloat(cs.borderTopLeftRadius || "0") || 0,
        parseFloat(cs.borderTopRightRadius || "0") || 0,
        parseFloat(cs.borderBottomRightRadius || "0") || 0,
        parseFloat(cs.borderBottomLeftRadius || "0") || 0
      ];
      const borderRadiusPx = Math.round((corners[0] + corners[1] + corners[2] + corners[3]) / 4);
      const textLines = (leafText && SP.sceneExtractor && SP.sceneExtractor.extractExactTextLines)
        ? SP.sceneExtractor.extractExactTextLines(el, leafText)
        : (leafText ? leafText.split(/\r?\n/) : []);
      if (leafText && !bgObj && !borderObj && !hasBgGrad && !isMedia) {
        w = Math.round(w * 1.02 * 100) / 100;
      }
      const textColorObj = normalizeColorObj(cs.color) || { hex: "#1C1C1E", alpha: 1 };
      const fontSizePx = parseFloat(cs.fontSize || "16") || 16;
      const fontWeight = cs.fontWeight || "400";
      const fontFamily = (cs.fontFamily || "Inter").split(",")[0].replace(/['"]/g, "").trim() || "Inter";
      const textAlign = cs.textAlign || "left";
      const opacity = Math.max(0, Math.min(1, parseFloat(cs.opacity || "1")));

      const originalCss = [
        `display: ${cs.display}`,
        bgObj ? `background-color: ${bgObj.hex}` : "",
        hasBgGrad ? `background-image: ${cs.backgroundImage}` : "",
        borderRadiusPx ? `border-radius: ${Math.round(borderRadiusPx)}px` : "",
        borderW > 0 && borderObj ? `border: ${Math.round(borderW)}px solid ${borderObj.hex}` : "",
        cs.boxShadow && cs.boxShadow !== "none" ? `box-shadow: ${cs.boxShadow}` : "",
        `color: ${textColorObj.hex}`,
        `font-family: ${cs.fontFamily}`,
        `font-size: ${Math.round(fontSizePx)}px`,
        `font-weight: ${fontWeight}`
      ].filter(Boolean).join("; ") + ";";

      const hoverDelta = mineHoverRulesForElement(el);
      let imageDataUri = null;
      if (isMedia) {
        imageDataUri = await rasterizeImageOrSvgToPngDataUri(el, w, h);
      }

      const createMeta = SP.pptMeta ? SP.pptMeta.createDefaultPptDevMeta : (o => o);
      const meta = createMeta({
        domId,
        tagName: tag,
        originalCss,
        originalClasses: typeof el.className === "string" ? el.className : "",
        selectorPath: `[data-ppt-dom-id="${domId}"]`,
        flexGridLayout: {
          display: cs.display || "block",
          flexDirection: cs.flexDirection || "row",
          justifyContent: cs.justifyContent || "flex-start",
          alignItems: cs.alignItems || "stretch",
          flexWrap: cs.flexWrap || "nowrap",
          gapPx: parseFloat(cs.gap || cs.columnGap || "0") || 0,
          gridColumns: cs.gridTemplateColumns && cs.gridTemplateColumns !== "none" ? cs.gridTemplateColumns : "",
          paddingPx: [
            parseFloat(cs.paddingTop || "0") || 0,
            parseFloat(cs.paddingRight || "0") || 0,
            parseFloat(cs.paddingBottom || "0") || 0,
            parseFloat(cs.paddingLeft || "0") || 0
          ],
          parentDomId: parentTagged ? parentTagged.getAttribute("data-ppt-dom-id") : (parentCs && (parentCs.display.includes("flex") || parentCs.display.includes("grid")) ? "root" : "")
        },
        breakpointConfig: {
          preset: vpWidth <= 480 ? "mobile-390" : vpWidth <= 900 ? "tablet-768" : "desktop-1440",
          viewportWidth: vpWidth,
          viewportHeight: vpHeight
        },
        states: {
          base: {
            x: Math.round(absX * 100) / 100,
            y: Math.round(absY * 100) / 100,
            z: Math.round((tf.tz || 0) * 100) / 100,
            width: Math.round(w * 100) / 100,
            height: Math.round(h * 100) / 100,
            pitch: tf.pitchDeg || 0,
            yaw: tf.yawDeg || 0,
            roll: tf.rotDeg || 0,
            opacity: bgObj ? Math.round(opacity * bgObj.alpha * 1000) / 1000 : opacity,
            scale: 1,
            fill: bgObj ? bgObj.hex : "transparent",
            stroke: borderObj ? borderObj.hex : "",
            strokeWidth: borderW,
            borderRadius: Math.round(borderRadiusPx),
            textColor: textColorObj.hex,
            fontSize: Math.round(fontSizePx * 10) / 10,
            fontFamily,
            fontWeight,
            textAlign,
            textContent: leafText,
            boxShadow: cs.boxShadow && cs.boxShadow !== "none" ? cs.boxShadow : "",
            gradientCss: hasBgGrad ? cs.backgroundImage : ""
          },
          hover: Object.keys(hoverDelta).length > 0 ? Object.assign({ enabled: true }, hoverDelta) : { enabled: false }
        }
      });

      domManifest[domId] = {
        domId,
        tagName: tag,
        absX: meta.states.base.x,
        absY: meta.states.base.y,
        width: meta.states.base.width,
        height: meta.states.base.height,
        originalCss
      };

      items.push({
        el,
        domId,
        tag,
        absX,
        absY,
        w,
        h,
        rotDeg: tf.rotDeg || 0,
        corners,
        bgObj,
        borderObj,
        borderW,
        borderRadiusPx,
        leafText,
        textLines,
        textColorObj,
        fontSizePx,
        fontWeight,
        fontFamily,
        textAlign,
        imageDataUri,
        imgCrop,
        meta
      });
    }

    const originalHtml = await captureSelfContainedOriginalHtml(options.keepScripts !== false);
    const maxBottom = items.reduce((acc, it) => Math.max(acc, it.absY + it.h), vpHeight);

    return {
      vpWidth,
      vpHeight,
      maxBottom,
      pageBg,
      items,
      originalHtml,
      domManifest,
      title: document.title || window.location.hostname || "StylePeek-Website"
    };
  }

  /**
   * Builds a 100% compliant OpenXML .pptx JSZip archive from extracted DOM boxes + original_site.html.
   */
  async function compileExtractedDomToPptxBlob(extracted, options = {}) {
    if (typeof JSZip === "undefined") {
      throw new Error("JSZip is required to compile .pptx");
    }
    const zip = new JSZip();
    const slideW = extracted.vpWidth || DEFAULT_SLIDE_W_PX;
    const paginate = options.paginateSlides !== false;
    const slideH = paginate
      ? (extracted.vpHeight || DEFAULT_SLIDE_H_PX)
      : Math.min(4800, Math.max(extracted.vpHeight || DEFAULT_SLIDE_H_PX, Math.ceil(extracted.maxBottom + 40)));

    const slideCount = paginate
      ? Math.max(1, Math.min(18, Math.ceil(extracted.maxBottom / slideH)))
      : 1;

    const cxEmu = Math.round(slideW * EMU_PER_PX);
    const cyEmu = Math.round(slideH * EMU_PER_PX);
    const bgHexClean = (extracted.pageBg?.hex || "#FFFFFF").replace("#", "");

    // Group items into slides (or live Web Animations API RDP-segmented Morph slides with pre-wired ROYGBIV noodles!)
    const liveAnimSlides = (options.captureAnimations !== false && SP.sceneExtractor && SP.sceneExtractor.captureLiveAnimationsToMorphSlides)
      ? SP.sceneExtractor.captureLiveAnimationsToMorphSlides(extracted.items, slideH)
      : null;

    let slidesItems;
    let finalSlideCount = slideCount;
    if (liveAnimSlides && liveAnimSlides.length >= 2) {
      slidesItems = liveAnimSlides;
      finalSlideCount = liveAnimSlides.length;
    } else {
      slidesItems = Array.from({ length: slideCount }, () => []);
      for (const item of extracted.items) {
        const sIdx = paginate ? Math.min(slideCount - 1, Math.max(0, Math.floor(item.absY / slideH))) : 0;
        const localY = paginate ? (item.absY - sIdx * slideH) : item.absY;
        const clonedMeta = JSON.parse(JSON.stringify(item.meta));
        clonedMeta.states.base.y = Math.round(localY * 100) / 100;
        clonedMeta.states.base.pageAbsY = Math.round(item.absY * 100) / 100;
        slidesItems[sIdx].push(Object.assign({}, item, { localY, meta: clonedMeta }));
      }
    }

    // Core package files
    zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`);

    zip.file("ppt/theme/theme1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="StylePeekStudioTheme">
  <a:themeElements>
    <a:clrScheme name="StylePeek">
      <a:dk1><a:srgbClr val="1C1C1E"/></a:dk1>
      <a:lt1><a:srgbClr val="FAF9F6"/></a:lt1>
      <a:dk2><a:srgbClr val="78716C"/></a:dk2>
      <a:lt2><a:srgbClr val="F4F3EE"/></a:lt2>
      <a:accent1><a:srgbClr val="C84B44"/></a:accent1>
      <a:accent2><a:srgbClr val="7CE0D3"/></a:accent2>
      <a:accent3><a:srgbClr val="F2C94C"/></a:accent3>
      <a:accent4><a:srgbClr val="8ECAE6"/></a:accent4>
      <a:accent5><a:srgbClr val="6366F1"/></a:accent5>
      <a:accent6><a:srgbClr val="10B981"/></a:accent6>
      <a:hlink><a:srgbClr val="2563EB"/></a:hlink>
      <a:folHlink><a:srgbClr val="7C3AED"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="StylePeekFonts">
      <a:majorFont><a:latin typeface="Inter"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>
      <a:minorFont><a:latin typeface="Inter"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="StylePeekFmt">
      <a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>
      <a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="28575"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>
      <a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>
      <a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements>
</a:theme>`);

    zip.file("ppt/slideMasters/slideMaster1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`);

    zip.file("ppt/slideMasters/_rels/slideMaster1.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`);

    zip.file("ppt/slideLayouts/slideLayout1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">
  <p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>`);

    zip.file("ppt/slideLayouts/_rels/slideLayout1.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`);

    let mediaCounter = 0;
    const slideIdEntries = [];
    const presRelsEntries = [
      `  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>`,
      `  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>`
    ];
    const ctOverrides = [
      `  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>`,
      `  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>`,
      `  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>`,
      `  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>`
    ];
    const slideShapeMetas = [];

    for (let sIdx = 0; sIdx < finalSlideCount; sIdx++) {
      const slideNum = sIdx + 1;
      const presRelId = `rId${slideNum + 2}`;
      slideIdEntries.push(`    <p:sldId id="${256 + sIdx}" r:id="${presRelId}"/>`);
      presRelsEntries.push(`  <Relationship Id="${presRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${slideNum}.xml"/>`);
      ctOverrides.push(`  <Override PartName="/ppt/slides/slide${slideNum}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`);

      const sItems = slidesItems[sIdx];
      const sMetas = [];
      const slideRels = [
        `  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>`
      ];
      let relSeq = 2;
      let shapeIdSeq = 2;
      let shapesXml = "";

      for (const it of sItems) {
        const spId = shapeIdSeq++;
        const xEmu = Math.max(0, Math.round(it.absX * EMU_PER_PX));
        const yEmu = Math.max(0, Math.round(it.localY * EMU_PER_PX));
        const wEmu = Math.max(EMU_PER_PX, Math.round(it.w * EMU_PER_PX));
        const hEmu = Math.max(EMU_PER_PX, Math.round(it.h * EMU_PER_PX));
        const morphName = `!!${it.domId}`;
        sMetas.push(it.meta);

        if (it.imageDataUri && it.imageDataUri.startsWith("data:image/png;base64,")) {
          mediaCounter++;
          const mediaFile = `image${mediaCounter}.png`;
          const b64 = it.imageDataUri.slice("data:image/png;base64,".length);
          zip.file(`ppt/media/${mediaFile}`, b64, { base64: true });
          const imgRelId = `rId${relSeq++}`;
          slideRels.push(`  <Relationship Id="${imgRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${mediaFile}"/>`);

          const rotAttrPic = it.rotDeg && Math.abs(it.rotDeg) > 0.05
            ? ` rot="${Math.round((((it.rotDeg % 360) + 360) % 360) * 60000)}"`
            : "";
          const srcRectXml = it.imgCrop
            ? `\n          <a:srcRect l="${it.imgCrop.l}" t="${it.imgCrop.t}" r="${it.imgCrop.r}" b="${it.imgCrop.b}"/>`
            : "";

          shapesXml += `
      <p:pic>
        <p:nvPicPr>
          <p:cNvPr id="${spId}" name="${xmlEsc(morphName)}" descr="${xmlEsc(it.domId)}"/>
          <p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr>
          <p:nvPr/>
        </p:nvPicPr>
        <p:blipFill>
          <a:blip r:embed="${imgRelId}"/>${srcRectXml}
          <a:stretch><a:fillRect/></a:stretch>
        </p:blipFill>
        <p:spPr>
          <a:xfrm${rotAttrPic}><a:off x="${xEmu}" y="${yEmu}"/><a:ext cx="${wEmu}" cy="${hEmu}"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
        </p:spPr>
      </p:pic>`;
          continue;
        }

        // Standard vector box / card / typography shape (with 4-corner custom yellow handles when corners differ!)
        const rotAttrSp = it.rotDeg && Math.abs(it.rotDeg) > 0.05
          ? ` rot="${Math.round((((it.rotDeg % 360) + 360) % 360) * 60000)}"`
          : "";
        const cArr = it.corners || [it.borderRadiusPx || 0, it.borderRadiusPx || 0, it.borderRadiusPx || 0, it.borderRadiusPx || 0];
        const unequalC = !(cArr[0] === cArr[1] && cArr[1] === cArr[2] && cArr[2] === cArr[3]);
        const isRounded = it.borderRadiusPx >= 2 || cArr.some(v => v >= 2);
        const minSide = Math.max(1, Math.min(it.w, it.h));
        const adjVal = isRounded ? Math.min(50000, Math.round((it.borderRadiusPx / minSide) * 100000)) : 0;
        const geomXml = (unequalC && SP.sceneExtractor && SP.sceneExtractor.buildFourCornerOpenXmlCustGeom)
          ? SP.sceneExtractor.buildFourCornerOpenXmlCustGeom(it.w, it.h, cArr)
          : (isRounded
            ? `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${adjVal}"/></a:avLst></a:prstGeom>`
            : `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>`);

        let fillXml = "<a:noFill/>";
        if (it.bgObj && it.bgObj.hex) {
          const hexClean = it.bgObj.hex.replace("#", "");
          const alphaVal = Math.round(Math.max(0.01, Math.min(1, it.bgObj.alpha)) * 100000);
          fillXml = alphaVal < 99900
            ? `<a:solidFill><a:srgbClr val="${hexClean}"><a:alpha val="${alphaVal}"/></a:srgbClr></a:solidFill>`
            : `<a:solidFill><a:srgbClr val="${hexClean}"/></a:solidFill>`;
        }

        let lineXml = "";
        if (it.borderW > 0 && it.borderObj && it.borderObj.hex) {
          const lnW = Math.max(9525, Math.round(it.borderW * EMU_PER_PX));
          lineXml = `<a:ln w="${lnW}"><a:solidFill><a:srgbClr val="${it.borderObj.hex.replace("#", "")}"/></a:solidFill></a:ln>`;
        }

        let txBodyXml = `<p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" rtlCol="0"/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody>`;
        if (it.leafText) {
          const ptHundredths = Math.max(600, Math.min(16000, Math.round((it.fontSizePx * 72 / 96) * 100)));
          const isBold = Number(it.fontWeight) >= 600 || it.fontWeight === "bold" ? ' b="1"' : "";
          const algn = it.textAlign === "center" ? "ctr" : it.textAlign === "right" ? "r" : "l";
          const txtHex = (it.textColorObj?.hex || "#1C1C1E").replace("#", "");
          const lines = (it.textLines && it.textLines.length) ? it.textLines : it.leafText.split(/\r?\n/);
          const paras = lines.map(line => `
          <a:p>
            <a:pPr algn="${algn}"/>
            <a:r>
              <a:rPr lang="en-US" sz="${ptHundredths}"${isBold} dirty="0">
                <a:solidFill><a:srgbClr val="${txtHex}"/></a:solidFill>
                <a:latin typeface="${xmlEsc(it.fontFamily || "Inter")}"/>
              </a:rPr>
              <a:t>${xmlEsc(line)}</a:t>
            </a:r>
          </a:p>`).join("");
          txBodyXml = `<p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr"/><a:lstStyle/>${paras}</p:txBody>`;
        }

        shapesXml += `
      <p:sp>
        <p:nvSpPr>
          <p:cNvPr id="${spId}" name="${xmlEsc(morphName)}"/>
          <p:cNvSpPr/>
          <p:nvPr/>
        </p:nvSpPr>
        <p:spPr>
          <a:xfrm${rotAttrSp}><a:off x="${xEmu}" y="${yEmu}"/><a:ext cx="${wEmu}" cy="${hEmu}"/></a:xfrm>
          ${geomXml}
          ${fillXml}
          ${lineXml}
        </p:spPr>
        ${txBodyXml}
      </p:sp>`;
      }

      slideShapeMetas.push(sMetas);

      // Include native PowerPoint Morph transition between multi-slides so slide-to-slide !!domId morphs work immediately!
      const transitionXml = sIdx > 0
        ? `\n  <mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice Requires="p159"><p:transition xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main" spd="med"><p159:morph option="byObject"/></p:transition></mc:Choice><mc:Fallback><p:transition spd="med"><p:fade/></p:transition></mc:Fallback></mc:AlternateContent>`
        : "";

      zip.file(`ppt/slides/slide${slideNum}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld name="Slide ${slideNum}">
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="${bgHexClean}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${shapesXml}
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${transitionXml}
</p:sld>`);

      zip.file(`ppt/slides/_rels/slide${slideNum}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${slideRels.join("\n")}
</Relationships>`);
    }

    zip.file("ppt/presentation.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" saveSubsetFonts="1">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>
${slideIdEntries.join("\n")}
  </p:sldIdLst>
  <p:sldSz cx="${cxEmu}" cy="${cyEmu}"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`);

    zip.file("ppt/_rels/presentation.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${presRelsEntries.join("\n")}
</Relationships>`);

    zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Default Extension="html" ContentType="text/html"/>
  <Default Extension="json" ContentType="application/json"/>
${ctOverrides.join("\n")}
</Types>`);

    // Inject PPT_DEV_META + DOM_ID OpenXML Shape.Tags + /ppt/devmode/original_site.html
    if (SP.pptMeta && SP.pptMeta.injectDevMetaIntoPptxZip) {
      await SP.pptMeta.injectDevMetaIntoPptxZip(zip, slideShapeMetas, {
        originalHtml: extracted.originalHtml,
        domManifest: extracted.domManifest
      });
    }

    const blob = await zip.generateAsync({
      type: "blob",
      mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      compression: "DEFLATE"
    });

    return {
      blob,
      slideCount: finalSlideCount,
      shapeCount: extracted.items.length,
      originalHtml: extracted.originalHtml,
      domManifest: extracted.domManifest,
      title: extracted.title
    };
  }

  /**
   * End-to-end tab exporter: captures page -> generates .pptx -> caches original HTML -> triggers download
   * and optionally sends directly to local PowerPoint Studio Add-in on 127.0.0.1:17890.
   */
  async function exportCurrentPageToPptx(options = {}) {
    if (window.showToast) window.showToast("Compiling website DOM boxes into PowerPoint (.pptx)...");
    if (options.autoScroll !== false && SP.crawler && SP.crawler.smoothScrollPage) {
      try { await SP.crawler.smoothScrollPage(); } catch {}
    }

    const extracted = await extractDomBoxesForPptx(options);
    const compiled = await compileExtractedDomToPptxBlob(extracted, options);
    const cleanName = (compiled.title || "website").trim().replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 40) || "website";
    const filename = `${cleanName}.pptx`;

    // Cache original HTML in chrome.storage.local keyed by filename & hostname for instant round-trip patching
    try {
      if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
        await chrome.storage.local.set({
          sp_last_pptx_cache: {
            filename,
            hostname: window.location.hostname || "local",
            url: window.location.href,
            timestamp: Date.now(),
            shapeCount: compiled.shapeCount,
            originalHtml: compiled.originalHtml,
            domManifest: compiled.domManifest
          }
        });
      }
    } catch {}

    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("Failed to encode PPTX blob"));
      reader.readAsDataURL(compiled.blob);
    });

    if (options.sendToLivePowerPoint) {
      try {
        const res = await fetch("http://127.0.0.1:17890/api/import-pptx", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ filename, dataUrl })
        });
        if (res.ok) {
          if (window.showToast) window.showToast(`Opened ${filename} live in PowerPoint Studio`);
          return { success: true, filename, slideCount: compiled.slideCount, shapeCount: compiled.shapeCount, openedLive: true };
        }
      } catch {}
    }

    let downloaded = false;
    try {
      if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
        downloaded = await new Promise(resolve => {
          chrome.runtime.sendMessage({ action: "downloadFile", url: dataUrl, filename }, resp => {
            resolve(Boolean(resp && (resp.ok || resp.success)));
          });
          setTimeout(() => resolve(false), 2000);
        });
      }
    } catch {}

    if (!downloaded) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(compiled.blob);
      a.download = filename;
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      setTimeout(() => a.remove(), 1500);
    }

    if (window.showToast) window.showToast(`Saved ${filename} (${compiled.shapeCount} editable shapes)`);
    return {
      success: true,
      filename,
      slideCount: compiled.slideCount,
      shapeCount: compiled.shapeCount
    };
  }

  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _, sendResponse) => {
      if (msg && msg.action === "exportPageToPptx") {
        (async () => {
          try {
            const result = await exportCurrentPageToPptx(msg.options || {});
            sendResponse(result);
          } catch (err) {
            sendResponse({ success: false, error: err?.message || String(err) });
          }
        })();
        return true;
      }
      return false;
    });
  }

  SP.html2pptx = {
    extractDomBoxesForPptx,
    compileExtractedDomToPptxBlob,
    exportCurrentPageToPptx
  };
})();
