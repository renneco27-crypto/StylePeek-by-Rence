/**
 * StylePeek Studio — Smart Free-Cut Tool (Shape & Pixel-Edge Snapping + Half-Eaten Cutout)
 * js/sp_smart_cut.js
 *
 * Lets the user freehand-trace around any part of an element/image:
 * - Recognizes clean geometric intent (Circle/Ellipse, Square/Rect, Semi-Square/Rounded-Rect)
 *   eliminating hand-drawn squiggles, or snaps custom polygons to high-contrast pixel edges
 *   via Ramer-Douglas-Peucker simplification.
 * - Creates a draggable, resizable cutout clone of the traced piece.
 * - Applies an inverted SVG <mask> to the original element leaving a clean "half-eaten" hole
 *   while preserving the page background underneath.
 */
(function () {
  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;

  let activeOverlay = null;
  let cutCounter = 0;

  function polygonArea(pts) {
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
      const p1 = pts[i], p2 = pts[(i + 1) % pts.length];
      a += p1.x * p2.y - p2.x * p1.y;
    }
    return Math.abs(a) * 0.5;
  }

  function polygonPerimeter(pts) {
    let p = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      p += Math.hypot(b.x - a.x, b.y - a.y);
    }
    return p;
  }

  function rdpSimplify(pts, eps) {
    if (pts.length <= 3) return pts;
    let maxD = 0, idx = 0;
    const first = pts[0], last = pts[pts.length - 1];
    const dx = last.x - first.x, dy = last.y - first.y;
    const lenSq = dx * dx + dy * dy;
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i];
      let d;
      if (lenSq === 0) d = Math.hypot(p.x - first.x, p.y - first.y);
      else {
        const t = Math.max(0, Math.min(1, ((p.x - first.x) * dx + (p.y - first.y) * dy) / lenSq));
        d = Math.hypot(p.x - (first.x + t * dx), p.y - (first.y + t * dy));
      }
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > eps) {
      const left = rdpSimplify(pts.slice(0, idx + 1), eps);
      const right = rdpSimplify(pts.slice(idx), eps);
      return left.slice(0, -1).concat(right);
    }
    return [first, last];
  }

  /**
   * Optional pixel-edge refinement: if the target is a same-origin <img>/<canvas>,
   * nudges each simplified vertex up to 10px toward the strongest local luminance gradient.
   */
  function refinePointsToPixelEdges(pts, el, rect) {
    if (!el || (el.tagName !== "IMG" && el.tagName !== "CANVAS")) return pts;
    try {
      const cw = Math.max(16, Math.min(600, Math.round(rect.width)));
      const ch = Math.max(16, Math.min(600, Math.round(rect.height)));
      const off = document.createElement("canvas");
      off.width = cw;
      off.height = ch;
      const ctx = off.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(el, 0, 0, cw, ch);
      const imgData = ctx.getImageData(0, 0, cw, ch).data;
      const sx = cw / Math.max(1, rect.width);
      const sy = ch / Math.max(1, rect.height);
      const luma = (x, y) => {
        const cx = Math.max(0, Math.min(cw - 1, x));
        const cy = Math.max(0, Math.min(ch - 1, y));
        const o = (cy * cw + cx) * 4;
        return 0.299 * imgData[o] + 0.587 * imgData[o + 1] + 0.114 * imgData[o + 2];
      };
      return pts.map((p) => {
        const px = Math.round(p.x * sx), py = Math.round(p.y * sy);
        let bestX = px, bestY = py, bestG = 18;
        for (let dy = -8; dy <= 8; dy += 2) {
          for (let dx = -8; dx <= 8; dx += 2) {
            const gx = Math.abs(luma(px + dx + 1, py + dy) - luma(px + dx - 1, py + dy));
            const gy = Math.abs(luma(px + dx, py + dy + 1) - luma(px + dx, py + dy - 1));
            const g = gx + gy;
            if (g > bestG) { bestG = g; bestX = px + dx; bestY = py + dy; }
          }
        }
        return { x: bestX / sx, y: bestY / sy };
      });
    } catch {
      return pts;
    }
  }

  /**
   * Classifies a freehand stroke into a clean geometric shape (Circle/Ellipse, Square/Rect,
   * Semi-Square/Rounded-Rect, or Clean Simplified Polygon) with zero squiggly lines.
   */
  function classifySmartShape(rawPts, el, rect) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of rawPts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const bw = Math.max(8, maxX - minX);
    const bh = Math.max(8, maxY - minY);
    const cx = minX + bw / 2;
    const cy = minY + bh / 2;
    const area = polygonArea(rawPts);
    const perim = Math.max(1, polygonPerimeter(rawPts));
    const circularity = (4 * Math.PI * area) / (perim * perim);
    const rectangularity = area / (bw * bh);
    const aspect = bw / bh;

    // 1. Circle / Ellipse
    if (circularity >= 0.74) {
      const rx = aspect > 0.85 && aspect < 1.18 ? (bw + bh) / 4 : bw / 2;
      const ry = aspect > 0.85 && aspect < 1.18 ? rx : bh / 2;
      const label = rx === ry ? "Circle" : "Ellipse";
      return {
        kind: "ellipse",
        label,
        clipPath: `ellipse(${rx.toFixed(1)}px ${ry.toFixed(1)}px at ${cx.toFixed(1)}px ${cy.toFixed(1)}px)`,
        svgMaskShape: `<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="black"/>`
      };
    }

    // 2. Square / Rectangle (sharp corners)
    const top = minY, right = Math.max(0, rect.width - maxX), bottom = Math.max(0, rect.height - maxY), left = minX;
    if (rectangularity >= 0.86) {
      return {
        kind: "rect",
        label: aspect > 0.85 && aspect < 1.18 ? "Square" : "Rectangle",
        clipPath: `inset(${top.toFixed(1)}px ${right.toFixed(1)}px ${bottom.toFixed(1)}px ${left.toFixed(1)}px round 0px)`,
        svgMaskShape: `<rect x="${minX.toFixed(1)}" y="${minY.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="0" fill="black"/>`
      };
    }

    // 3. Semi-Square / Rounded Rectangle
    if (rectangularity >= 0.72) {
      const rad = Math.round(Math.min(bw, bh) * 0.22);
      return {
        kind: "roundrect",
        label: "Semi-Square",
        clipPath: `inset(${top.toFixed(1)}px ${right.toFixed(1)}px ${bottom.toFixed(1)}px ${left.toFixed(1)}px round ${rad}px)`,
        svgMaskShape: `<rect x="${minX.toFixed(1)}" y="${minY.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="${rad}" ry="${rad}" fill="black"/>`
      };
    }

    // 4. Clean Simplified Polygon (snapped to pixel edges when possible, zero squiggles)
    const eps = Math.max(4, Math.min(bw, bh) * 0.045);
    const simple = refinePointsToPixelEdges(rdpSimplify(rawPts, eps), el, rect);
    const polyCss = simple.map((p) => `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`).join(", ");
    const polySvg = simple.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    return {
      kind: "polygon",
      label: "Smart Shape",
      clipPath: `polygon(${polyCss})`,
      svgMaskShape: `<polygon points="${polySvg}" fill="black"/>`
    };
  }

  function applyHalfEatenCut(el, shape, rect) {
    const maskId = `sp-smartcut-mask-${++cutCounter}`;
    let defsSvg = document.getElementById("sp-smartcut-svg-defs");
    if (!defsSvg) {
      defsSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      defsSvg.id = "sp-smartcut-svg-defs";
      defsSvg.setAttribute("data-sp-ui", "true");
      defsSvg.style.cssText = "position:fixed;width:0;height:0;pointer-events:none;overflow:hidden;";
      document.body.appendChild(defsSvg);
    }

    const mask = document.createElementNS("http://www.w3.org/2000/svg", "mask");
    mask.setAttribute("id", maskId);
    mask.setAttribute("maskUnits", "userSpaceOnUse");
    mask.setAttribute("x", "0");
    mask.setAttribute("y", "0");
    mask.setAttribute("width", String(Math.ceil(rect.width)));
    mask.setAttribute("height", String(Math.ceil(rect.height)));
    mask.innerHTML = `<rect x="0" y="0" width="${Math.ceil(rect.width)}" height="${Math.ceil(rect.height)}" fill="white"/>${shape.svgMaskShape}`;
    defsSvg.appendChild(mask);

    // 1. Create the draggable, resizable cutout clone right over the element
    const clone = el.cloneNode(true);
    clone.removeAttribute("id");
    clone.classList.remove("sp-multi-selected");
    clone.style.setProperty("position", "fixed", "important");
    clone.style.setProperty("left", `${rect.left}px`, "important");
    clone.style.setProperty("top", `${rect.top}px`, "important");
    clone.style.setProperty("width", `${rect.width}px`, "important");
    clone.style.setProperty("height", `${rect.height}px`, "important");
    clone.style.setProperty("margin", "0", "important");
    clone.style.setProperty("z-index", "999990", "important");
    clone.style.setProperty("clip-path", shape.clipPath, "important");
    clone.style.setProperty("-webkit-clip-path", shape.clipPath, "important");
    clone.setAttribute("data-sp-smart-cutout", shape.kind);
    document.body.appendChild(clone);

    // 2. Punch the matching transparent "half-eaten" hole in the original element (background stays intact!)
    const oldMask = el.style.getPropertyValue("mask");
    const oldWebkitMask = el.style.getPropertyValue("-webkit-mask");
    el.style.setProperty("mask", `url(#${maskId})`, "important");
    el.style.setProperty("-webkit-mask", `url(#${maskId})`, "important");

    if (SP.state && Array.isArray(SP.state.undoStack)) {
      SP.state.undoStack.push({
        type: "smart-cut",
        originalEl: el,
        cloneEl: clone,
        maskEl: mask,
        oldMask,
        oldWebkitMask
      });
    }

    if (typeof window.selectElement === "function") window.selectElement(clone, false, false);
    if (typeof window.showToast === "function") {
      window.showToast(`Smart Cut (${shape.label}) — drag or resize your cutout piece! (Ctrl+Z to undo)`);
    }
  }

  function stopSmartCut() {
    if (activeOverlay) {
      activeOverlay.remove();
      activeOverlay = null;
    }
  }

  function startSmartCut(el) {
    stopSmartCut();
    if (!el || el.nodeType !== 1) return;
    const rect = el.getBoundingClientRect();
    if (rect.width < 12 || rect.height < 12) return;

    const overlay = document.createElement("div");
    overlay.id = "sp-smartcut-overlay";
    overlay.setAttribute("data-sp-ui", "true");
    overlay.style.cssText = `position:fixed;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;z-index:2147483645;cursor:crosshair;background:rgba(56,189,248,0.08);outline:2px dashed #38bdf8;`;

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", String(rect.width));
    svg.setAttribute("height", String(rect.height));
    svg.style.cssText = "width:100%;height:100%;pointer-events:none;display:block;";
    const previewPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
    previewPath.setAttribute("fill", "rgba(56,189,248,0.22)");
    previewPath.setAttribute("stroke", "#38bdf8");
    previewPath.setAttribute("stroke-width", "2.5");
    previewPath.setAttribute("stroke-dasharray", "5 3");
    svg.appendChild(previewPath);
    overlay.appendChild(svg);
    document.body.appendChild(overlay);
    activeOverlay = overlay;

    let drawing = false;
    let pts = [];

    const onDown = (e) => {
      e.preventDefault(); e.stopPropagation();
      drawing = true;
      pts = [{ x: e.clientX - rect.left, y: e.clientY - rect.top }];
    };
    const onMove = (e) => {
      if (!drawing) return;
      const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      const prev = pts[pts.length - 1];
      if (!prev || Math.hypot(x - prev.x, y - prev.y) >= 3) {
        pts.push({ x, y });
        const d = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ") + " Z";
        previewPath.setAttribute("d", d);
      }
    };
    const onUp = () => {
      if (!drawing) return;
      drawing = false;
      stopSmartCut();
      if (pts.length >= 4) {
        const shape = classifySmartShape(pts, el, rect);
        applyHalfEatenCut(el, shape, rect);
      }
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        stopSmartCut();
        window.removeEventListener("keydown", onKey, true);
      }
    };

    overlay.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", () => {
      onUp();
      window.removeEventListener("pointermove", onMove);
    }, { once: true });
    window.addEventListener("keydown", onKey, true);

    if (typeof window.showToast === "function") {
      window.showToast("Smart Cut active — trace a shape on the element (Esc to cancel)");
    }
  }

  SP.smartCut = { startSmartCut, stopSmartCut, classifySmartShape };
  window.spStartSmartCut = startSmartCut;
})();
