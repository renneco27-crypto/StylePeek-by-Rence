/**
 * StylePeek — Free-Form Figma Layer Exporter (Zero Auto-Layout / Zero Snapping)
 * js/sp_figma_freeform.js
 *
 * Flattens every visible element on the page into independent, absolute-positioned
 * top-level SVG vector/image layers:
 * - Inlines all <img> and CSS background-image pictures as base64 data URLs (so Figma renders 100% of images)
 * - Captures WebGL / Three.js / GLB <canvas>, <model-viewer>, and <spline-viewer> as isolated PNG cutouts
 *   (uses direct canvas snapshot first, and crops from the live viewport screenshot if WebGL is tainted/blank)
 * - Preserves all buttons, gradients, borders, shadows, inputs, SVGs, and text nodes
 */
(function () {
  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;

  function escXml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function cleanLayerName(el) {
    const tag = (el.tagName || "layer").toLowerCase();
    const id = el.id ? `#${el.id}` : "";
    const cls = typeof el.className === "string"
      ? el.className.trim().split(/\s+/).filter((c) => c && !c.startsWith("sp-")).slice(0, 1).join("")
      : "";
    return escXml(`${tag}${id}${cls ? "." + cls : ""}`.slice(0, 48));
  }

  function fetchUrlAsDataUrl(url) {
    if (!url) return Promise.resolve("");
    if (url.startsWith("data:")) return Promise.resolve(url);
    return new Promise((resolve) => {
      if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
        try {
          chrome.runtime.sendMessage({ action: "fetchAsset", url }, (resp) => {
            if (!chrome.runtime.lastError && resp && resp.ok && resp.base64) {
              resolve(`data:${resp.mime || "image/png"};base64,${resp.base64}`);
              return;
            }
            resolve("");
          });
          setTimeout(() => resolve(""), 2500);
          return;
        } catch {}
      }
      fetch(url)
        .then((r) => (r.ok ? r.blob() : null))
        .then((blob) => {
          if (!blob) return resolve("");
          const fr = new FileReader();
          fr.onloadend = () => resolve(typeof fr.result === "string" ? fr.result : "");
          fr.onerror = () => resolve("");
          fr.readAsDataURL(blob);
        })
        .catch(() => resolve(""));
    });
  }

  async function imageElToDataUrl(imgEl) {
    const src = imgEl.currentSrc || imgEl.src || "";
    if (!src) return "";
    if (src.startsWith("data:")) return src;
    try {
      if (imgEl.complete && imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0) {
        const c = document.createElement("canvas");
        c.width = Math.min(imgEl.naturalWidth, 1600);
        c.height = Math.min(imgEl.naturalHeight, 1600);
        const ctx = c.getContext("2d");
        ctx.drawImage(imgEl, 0, 0, c.width, c.height);
        const d = c.toDataURL("image/png");
        if (d && d.length > 100) return d;
      }
    } catch {}
    return await fetchUrlAsDataUrl(src);
  }

  function loadImageObj(src) {
    return new Promise((resolve) => {
      if (!src) return resolve(null);
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = src;
    });
  }

  function cropRectFromScreenshot(screenImg, rect) {
    if (!screenImg || !rect) return "";
    try {
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      // Only crop if at least partially inside current viewport
      const visLeft = Math.max(0, rect.left);
      const visTop = Math.max(0, rect.top);
      const visRight = Math.min(vw, rect.right);
      const visBottom = Math.min(vh, rect.bottom);
      const visW = visRight - visLeft;
      const visH = visBottom - visTop;
      if (visW < 4 || visH < 4) return "";

      const scaleX = screenImg.naturalWidth / vw;
      const scaleY = screenImg.naturalHeight / vh;
      const sx = Math.round(visLeft * scaleX);
      const sy = Math.round(visTop * scaleY);
      const sw = Math.max(1, Math.round(visW * scaleX));
      const sh = Math.max(1, Math.round(visH * scaleY));

      const c = document.createElement("canvas");
      c.width = sw;
      c.height = sh;
      const ctx = c.getContext("2d");
      ctx.drawImage(screenImg, sx, sy, sw, sh, 0, 0, sw, sh);
      return c.toDataURL("image/png");
    } catch {
      return "";
    }
  }

  function isCanvasBlank(dataUrl) {
    return !dataUrl || dataUrl.length < 350;
  }

  function requestFreshCanvasSnapshots() {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      window.addEventListener("__stylepeek_canvases_ready", finish, { once: true });
      window.dispatchEvent(new CustomEvent("__stylepeek_snapshot_canvases"));
      setTimeout(finish, 350);
    });
  }

  function parseGradientFallbackColor(bgImage) {
    const m = String(bgImage || "").match(/#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)/);
    return m ? m[0] : "";
  }

  async function stitchFullPageSlices(slices, docW, docH) {
    if (!Array.isArray(slices) || slices.length === 0) return { canvas: null, dataUrl: "" };
    try {
      const c = document.createElement("canvas");
      c.width = Math.max(1, docW);
      c.height = Math.max(1, docH);
      const ctx = c.getContext("2d");
      if (!ctx) return { canvas: null, dataUrl: "" };
      for (const s of slices) {
        if (!s || !s.dataUrl) continue;
        const im = await loadImageObj(s.dataUrl);
        if (!im) continue;
        const vw = s.viewportW || window.innerWidth || docW;
        const vh = s.viewportH || window.innerHeight || im.naturalHeight;
        const sy = Math.max(0, Math.min(s.scrollY || 0, Math.max(0, docH - vh)));
        ctx.drawImage(im, 0, sy, vw, vh);
      }
      let dataUrl = "";
      try { dataUrl = c.toDataURL("image/jpeg", 0.85); } catch {}
      return { canvas: c, dataUrl };
    } catch {
      return { canvas: null, dataUrl: "" };
    }
  }

  function cropFromFullCanvas(canvas, docX, docY, w, h) {
    if (!canvas || w < 2 || h < 2) return "";
    try {
      const sx = Math.max(0, Math.min(Math.round(docX), canvas.width - 1));
      const sy = Math.max(0, Math.min(Math.round(docY), canvas.height - 1));
      const sw = Math.max(1, Math.min(Math.round(w), canvas.width - sx));
      const sh = Math.max(1, Math.min(Math.round(h), canvas.height - sy));
      const out = document.createElement("canvas");
      out.width = sw;
      out.height = sh;
      const ctx = out.getContext("2d");
      ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
      return out.toDataURL("image/png");
    } catch {
      return "";
    }
  }

  function videoElToDataUrl(video) {
    try {
      if (!video || video.readyState < 2) return "";
      const w = Math.min(video.videoWidth || 640, 1280);
      const h = Math.min(video.videoHeight || 360, 1280);
      if (w < 4 || h < 4) return "";
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d");
      ctx.drawImage(video, 0, 0, w, h);
      return c.toDataURL("image/png");
    } catch {
      return "";
    }
  }

  async function buildFreeFormFigmaSvg(slicesOrScreenshot = "") {
    await requestFreshCanvasSnapshots();
    const isSliceList = Array.isArray(slicesOrScreenshot);
    const screenImg = (!isSliceList && slicesOrScreenshot) ? await loadImageObj(slicesOrScreenshot) : null;

    const scrollX = window.scrollX || 0;
    const scrollY = window.scrollY || 0;
    const docW = Math.max(window.innerWidth || 1280, document.documentElement.scrollWidth || 0);
    const docH = Math.max(window.innerHeight || 800, Math.min(document.documentElement.scrollHeight || 0, 16000));

    const stitched = isSliceList
      ? await stitchFullPageSlices(slicesOrScreenshot, docW, docH)
      : { canvas: null, dataUrl: "" };

    const defs = [];
    const bgLayers = [];
    const mediaLayers = [];
    const vectorLayers = [];
    const textLayers = [];
    let clipSeq = 0;

    const bgBody = window.getComputedStyle(document.body).backgroundColor || "#FFFFFF";
    bgLayers.push(`    <rect id="Page-Background" x="0" y="0" width="${docW}" height="${docH}" fill="${escXml(bgBody)}" />`);

    const nodes = Array.from(document.querySelectorAll("body *"));
    const bgUrlCache = new Map();
    let count = 0;

    const cropMediaFallback = (r, x, y, w, h) => {
      if (stitched.canvas) return cropFromFullCanvas(stitched.canvas, x, y, w, h);
      if (screenImg) return cropRectFromScreenshot(screenImg, r);
      return "";
    };

    const makeClipAttr = (x, y, w, h, cs) => {
      const rx = Math.min(Math.round(parseFloat(cs.borderTopLeftRadius) || 0), Math.round(Math.min(w, h) / 2));
      if (rx <= 2) return "";
      clipSeq++;
      const cid = `sp-clip-${clipSeq}`;
      defs.push(`    <clipPath id="${cid}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" /></clipPath>`);
      return ` clip-path="url(#${cid})"`;
    };

    for (const el of nodes) {
      if (count > 4000) break;
      if (!el || el.nodeType !== 1) continue;
      if (window.isOwn && window.isOwn(el)) continue;
      if (el.closest && el.closest("svg") && el.tagName.toLowerCase() !== "svg") continue;

      const tag = el.tagName.toLowerCase();
      if (["script", "style", "noscript", "template", "meta", "link"].includes(tag)) continue;

      const cs = window.getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.03) continue;

      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;

      const x = Math.round(r.left + scrollX);
      const y = Math.round(r.top + scrollY);
      const w = Math.round(r.width);
      const h = Math.round(r.height);
      const name = cleanLayerName(el);
      const opacityAttr = parseFloat(cs.opacity) < 0.99 ? ` opacity="${Number(cs.opacity).toFixed(2)}"` : "";

      // 1. Inline SVG -> independent vector group
      if (tag === "svg") {
        const vb = el.getAttribute("viewBox");
        const inner = el.innerHTML;
        if (inner && inner.trim()) {
          vectorLayers.push(
            `    <svg id="${name}" x="${x}" y="${y}" width="${w}" height="${h}"${vb ? ` viewBox="${escXml(vb)}"` : ""}${opacityAttr}>${inner}</svg>`
          );
          count++;
        }
        continue;
      }

      // 2. 3D / GLB / WebGL <canvas>, <model-viewer>, <spline-viewer> -> isolated PNG cutout!
      if (tag === "canvas" || tag === "model-viewer" || tag === "spline-viewer") {
        let pngDataUrl = "";
        if (tag === "canvas") {
          pngDataUrl = el.getAttribute("data-stylepeek-canvas-snapshot") || "";
          if (isCanvasBlank(pngDataUrl)) {
            try { pngDataUrl = el.toDataURL("image/png"); } catch {}
          }
        } else if (el.shadowRoot) {
          const innerCanvas = el.shadowRoot.querySelector("canvas");
          if (innerCanvas) {
            try { pngDataUrl = innerCanvas.toDataURL("image/png"); } catch {}
          }
        }
        if (isCanvasBlank(pngDataUrl)) {
          pngDataUrl = cropMediaFallback(r, x, y, w, h);
        }
        if (pngDataUrl) {
          const clipAttr = makeClipAttr(x, y, w, h, cs);
          mediaLayers.push(
            `    <image id="3d-${name}" x="${x}" y="${y}" width="${w}" height="${h}" href="${escXml(pngDataUrl)}" preserveAspectRatio="xMidYMid meet"${clipAttr}${opacityAttr} />`
          );
          count++;
        }
        continue;
      }

      // 2B. <video> -> capture frame or stitched full-page crop
      if (tag === "video") {
        let vidDataUrl = videoElToDataUrl(el);
        if (!vidDataUrl) vidDataUrl = cropMediaFallback(r, x, y, w, h);
        if (vidDataUrl) {
          const clipAttr = makeClipAttr(x, y, w, h, cs);
          mediaLayers.push(
            `    <image id="video-${name}" x="${x}" y="${y}" width="${w}" height="${h}" href="${escXml(vidDataUrl)}" preserveAspectRatio="xMidYMid slice"${clipAttr}${opacityAttr} />`
          );
          count++;
        }
        continue;
      }

      // 3. <img> -> embedded base64 data URL so Figma always displays every picture
      if (tag === "img") {
        let dataUrl = await imageElToDataUrl(el);
        if (!dataUrl) {
          dataUrl = cropMediaFallback(r, x, y, w, h);
        }
        if (dataUrl) {
          const clipAttr = makeClipAttr(x, y, w, h, cs);
          mediaLayers.push(
            `    <image id="${name}" x="${x}" y="${y}" width="${w}" height="${h}" href="${escXml(dataUrl)}" preserveAspectRatio="xMidYMid slice"${clipAttr}${opacityAttr} />`
          );
          count++;
        }
        continue;
      }

      // 4. CSS background-image: url(...) -> embedded base64 image layer
      const bgImg = cs.backgroundImage || "";
      const urlMatch = bgImg.match(/url\(["']?([^"')]+)["']?\)/i);
      if (urlMatch && urlMatch[1] && !urlMatch[1].startsWith("data:image/svg+xml;empty")) {
        const bgSrc = urlMatch[1];
        let bgData = bgUrlCache.get(bgSrc);
        if (bgData === undefined) {
          bgData = await fetchUrlAsDataUrl(bgSrc);
          bgUrlCache.set(bgSrc, bgData);
        }
        if (bgData) {
          const clipAttr = makeClipAttr(x, y, w, h, cs);
          mediaLayers.push(
            `    <image id="bg-${name}" x="${x}" y="${y}" width="${w}" height="${h}" href="${escXml(bgData)}" preserveAspectRatio="xMidYMid slice"${clipAttr}${opacityAttr} />`
          );
          count++;
        }
      }

      // 5. Visual box (buttons, cards, inputs, gradient fills, borders, or shadows) -> independent rect layer
      const bg = cs.backgroundColor;
      const hasSolidBg = bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent";
      const hasGradientBg = !hasSolidBg && /gradient\(/i.test(bgImg);
      const gradColor = hasGradientBg ? parseGradientFallbackColor(bgImg) : "";
      const bw = Math.max(
        parseFloat(cs.borderTopWidth) || 0,
        parseFloat(cs.borderBottomWidth) || 0,
        parseFloat(cs.borderLeftWidth) || 0,
        parseFloat(cs.borderRightWidth) || 0
      );
      const hasBorder = bw > 0 && cs.borderTopStyle !== "none";
      const hasShadow = cs.boxShadow && cs.boxShadow !== "none";
      const isControl = tag === "button" || tag === "input" || tag === "select" || tag === "textarea";

      if (hasSolidBg || gradColor || hasBorder || (isControl && hasShadow)) {
        const rx = Math.min(Math.round(parseFloat(cs.borderTopLeftRadius) || 0), Math.round(Math.min(w, h) / 2));
        const fill = hasSolidBg ? escXml(bg) : (gradColor ? escXml(gradColor) : (isControl ? "#FFFFFF" : "none"));
        const strokeColor = cs.borderTopColor || cs.borderColor || "#D4D4D8";
        const strokeAttr = hasBorder ? ` stroke="${escXml(strokeColor)}" stroke-width="${bw}"` : "";
        bgLayers.push(
          `    <rect id="${name}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"${strokeAttr}${opacityAttr} />`
        );
        count++;
      }

      // 6. Form control value/placeholder text (<input>, <textarea>, <select>)
      if (tag === "input" || tag === "textarea" || tag === "select") {
        let ctrlText = "";
        if (tag === "select") {
          ctrlText = el.selectedOptions?.[0]?.textContent?.trim() || "";
        } else {
          ctrlText = (el.value || el.getAttribute("placeholder") || "").trim();
        }
        if (ctrlText) {
          const fs = Math.max(10, Math.round(parseFloat(cs.fontSize) || 14));
          const padL = Math.round(parseFloat(cs.paddingLeft) || 10);
          const fam = (cs.fontFamily || "Inter, sans-serif").split(",")[0].replace(/["']/g, "").trim();
          const fill = el.value ? (cs.color || "#111111") : "#9CA3AF";
          textLayers.push(
            `    <text id="input-${name}" x="${x + padL}" y="${Math.round(y + h / 2 + fs * 0.35)}" font-family="${escXml(fam)}" font-size="${fs}" font-weight="${escXml(cs.fontWeight || "400")}" fill="${escXml(fill)}"${opacityAttr}>${escXml(ctrlText)}</text>`
          );
          count++;
        }
        continue;
      }

      // 7. Direct text nodes -> independent editable text layers
      for (const child of Array.from(el.childNodes)) {
        if (child.nodeType !== 3) continue;
        const txt = child.textContent.replace(/\s+/g, " ").trim();
        if (!txt) continue;
        try {
          const range = document.createRange();
          range.selectNodeContents(child);
          const tr = range.getBoundingClientRect();
          const useRect = tr.width >= 1 && tr.height >= 1 ? tr : r;
          const tx = Math.round(useRect.left + scrollX);
          const fs = Math.max(8, Math.round(parseFloat(cs.fontSize) || 14));
          const ty = Math.round(useRect.top + scrollY + fs * 0.85);
          const fam = (cs.fontFamily || "Inter, sans-serif").split(",")[0].replace(/["']/g, "").trim();
          const fw = cs.fontWeight || "400";
          const fill = cs.color || "#111111";
          textLayers.push(
            `    <text id="text-${name}" x="${tx}" y="${ty}" font-family="${escXml(fam)}" font-size="${fs}" font-weight="${escXml(fw)}" fill="${escXml(fill)}"${opacityAttr}>${escXml(txt)}</text>`
          );
          count++;
        } catch {}
      }
    }

    const groups = [];
    if (defs.length > 0) {
      groups.push(`  <defs>\n${defs.join("\n")}\n  </defs>`);
    }
    if (stitched.dataUrl) {
      groups.push(
        `  <g id="00-FullPage-Reference" opacity="0">\n    <image id="FullPage-Screenshot" x="0" y="0" width="${docW}" height="${docH}" href="${escXml(stitched.dataUrl)}" preserveAspectRatio="none" />\n  </g>`
      );
    }
    groups.push(`  <g id="01-Sections-and-Backgrounds">\n${bgLayers.join("\n")}\n  </g>`);
    groups.push(`  <g id="02-Images-and-Media">\n${mediaLayers.join("\n")}\n  </g>`);
    groups.push(`  <g id="03-Vectors-and-Icons">\n${vectorLayers.join("\n")}\n  </g>`);
    groups.push(`  <g id="04-Editable-Text">\n${textLayers.join("\n")}\n  </g>`);

    const svg = [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<svg xmlns="http://www.w3.org/2000/svg" width="${docW}" height="${docH}" viewBox="0 0 ${docW} ${docH}">`,
      ...groups,
      `</svg>`
    ].join("\n");

    return {
      svg,
      layerCount: count,
      width: docW,
      height: docH,
      sliceCount: isSliceList ? slicesOrScreenshot.length : (slicesOrScreenshot ? 1 : 0)
    };
  }

  SP.figmaFreeForm = { buildFreeFormFigmaSvg };
  window.spBuildFreeFormFigmaSvg = buildFreeFormFigmaSvg;
})();
