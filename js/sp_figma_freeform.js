/**
 * StylePeek — Free-Form Figma Layer Exporter (Zero Auto-Layout / Zero Snapping)
 * js/sp_figma_freeform.js
 *
 * Flattens every visible element on the page into independent, absolute-positioned
 * top-level SVG vector layers (rects, text, images, inline SVGs).
 * Paste directly into Figma (Ctrl+V) or drag the .svg file in — every layer is
 * 100% free-form and movable anywhere with ZERO Auto-Layout lock/snapping.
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

  function buildFreeFormFigmaSvg() {
    const scrollX = window.scrollX || 0;
    const scrollY = window.scrollY || 0;
    const docW = Math.max(window.innerWidth || 1280, document.documentElement.scrollWidth || 0);
    const docH = Math.max(window.innerHeight || 800, Math.min(document.documentElement.scrollHeight || 0, 12000));

    const layers = [];
    const bgBody = window.getComputedStyle(document.body).backgroundColor || "#FFFFFF";
    layers.push(`  <rect id="Page-Background" x="0" y="0" width="${docW}" height="${docH}" fill="${escXml(bgBody)}" />`);

    const nodes = Array.from(document.querySelectorAll("body *"));
    let count = 0;

    for (const el of nodes) {
      if (count > 650) break;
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

      // 1. Inline SVG icon -> independent vector group
      if (tag === "svg") {
        const vb = el.getAttribute("viewBox");
        const inner = el.innerHTML;
        if (inner && inner.trim()) {
          layers.push(
            `  <svg id="${name}" x="${x}" y="${y}" width="${w}" height="${h}"${vb ? ` viewBox="${escXml(vb)}"` : ""}${opacityAttr}>${inner}</svg>`
          );
          count++;
        }
        continue;
      }

      // 2. Image -> independent image layer
      if (tag === "img") {
        const src = el.currentSrc || el.src || "";
        if (src) {
          layers.push(
            `  <image id="${name}" x="${x}" y="${y}" width="${w}" height="${h}" href="${escXml(src)}" preserveAspectRatio="xMidYMid meet"${opacityAttr} />`
          );
          count++;
        }
        continue;
      }

      // 3. Visual box (background color or visible border) -> independent rect layer
      const bg = cs.backgroundColor;
      const hasBg = bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent";
      const bw = parseFloat(cs.borderTopWidth) || 0;
      const hasBorder = bw > 0 && cs.borderTopStyle !== "none";
      if (hasBg || hasBorder) {
        const rx = Math.min(Math.round(parseFloat(cs.borderTopLeftRadius) || 0), Math.round(Math.min(w, h) / 2));
        const fill = hasBg ? escXml(bg) : "none";
        const strokeAttr = hasBorder ? ` stroke="${escXml(cs.borderTopColor || "#000")}" stroke-width="${bw}"` : "";
        layers.push(
          `  <rect id="${name}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"${strokeAttr}${opacityAttr} />`
        );
        count++;
      }

      // 4. Direct text nodes -> independent editable text layers (placed at exact visual rect)
      for (const child of Array.from(el.childNodes)) {
        if (child.nodeType !== 3) continue;
        const txt = child.textContent.replace(/\s+/g, " ").trim();
        if (!txt) continue;
        try {
          const range = document.createRange();
          range.selectNodeContents(child);
          const tr = range.getBoundingClientRect();
          if (tr.width < 1 || tr.height < 1) continue;
          const tx = Math.round(tr.left + scrollX);
          const fs = Math.max(8, Math.round(parseFloat(cs.fontSize) || 14));
          const ty = Math.round(tr.top + scrollY + fs * 0.85);
          const fam = (cs.fontFamily || "Inter, sans-serif").split(",")[0].replace(/["']/g, "").trim();
          const fw = cs.fontWeight || "400";
          const fill = cs.color || "#111111";
          layers.push(
            `  <text id="text-${name}" x="${tx}" y="${ty}" font-family="${escXml(fam)}" font-size="${fs}" font-weight="${escXml(fw)}" fill="${escXml(fill)}"${opacityAttr}>${escXml(txt)}</text>`
          );
          count++;
        } catch {}
      }
    }

    const svg = [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<svg xmlns="http://www.w3.org/2000/svg" width="${docW}" height="${docH}" viewBox="0 0 ${docW} ${docH}">`,
      ...layers,
      `</svg>`
    ].join("\n");

    return { svg, layerCount: count, width: docW, height: docH };
  }

  SP.figmaFreeForm = { buildFreeFormFigmaSvg };
  window.spBuildFreeFormFigmaSvg = buildFreeFormFigmaSvg;
})();
