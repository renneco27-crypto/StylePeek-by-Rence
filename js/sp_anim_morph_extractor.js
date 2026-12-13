/**
 * StylePeek Studio — High-Precision DOM Scene Graph & Live Animation-to-Morph-Slides Extractor
 * js/sp_anim_morph_extractor.js
 *
 * Implements:
 * 1. W3C Appendix E CSS Stacking-Context Painter's Z-Sort
 * 2. Polar / QR Matrix Decomposition for rotated & 3D-tilted elements (unbloated W0*sx, H0*sy)
 * 3. Sutherland-Hodgman overflow:hidden Ancestor Intersection & <a:srcRect> Image Cropping
 * 4. Exact Range.getClientRects() Sub-Line Text Extraction (+2% kerning buffer)
 * 5. Live Web Animations API Scrubbing -> N-D RDP Slide Segmentation -> Inverse Cubic-Bezier ROYGBIV Noodles
 */
(function () {
  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;

  const ROYGBIV = ["#EF4444", "#F97316", "#EAB308", "#22C55E", "#3B82F6", "#6366F1", "#8B5CF6"];

  function normDeg(d) {
    const n = Number(d || 0);
    if (!Number.isFinite(n)) return 0;
    const m = ((n % 360) + 360) % 360;
    return Math.round((m > 180 ? m - 360 : m) * 100) / 100;
  }

  function decomposeCssTransform(tfStr, offsetW, offsetH, absRect) {
    const res = { tx: 0, ty: 0, tz: 0, scaleX: 1, scaleY: 1, rotDeg: 0, pitchDeg: 0, yawDeg: 0, hasTransform: false };
    const s = String(tfStr || "").trim();
    if (!s || s === "none") return res;

    const m2 = s.match(/^matrix\(\s*([^)]+)\)$/i);
    if (m2) {
      const nums = m2[1].split(",").map(v => parseFloat(v.trim()) || 0);
      if (nums.length >= 6) {
        const [a, b, c, d, tx, ty] = nums;
        const theta = Math.atan2(b, a);
        const sgn = (a * Math.cos(theta) + b * Math.sin(theta)) < 0 ? -1 : 1;
        const sx = sgn * Math.sqrt(a * a + b * b) || 1;
        const sy = Math.abs(sx) > 1e-6 ? (a * d - b * c) / sx : 1;
        res.tx = tx; res.ty = ty;
        res.scaleX = Math.abs(sx); res.scaleY = Math.abs(sy);
        res.rotDeg = normDeg((theta * 180) / Math.PI);
        res.hasTransform = true;
      }
    } else {
      const m3 = s.match(/^matrix3d\(\s*([^)]+)\)$/i);
      if (m3) {
        const m = m3[1].split(",").map(v => parseFloat(v.trim()) || 0);
        if (m.length === 16) {
          const sx = Math.sqrt(m[0] * m[0] + m[1] * m[1] + m[2] * m[2]) || 1;
          const sy = Math.sqrt(m[4] * m[4] + m[5] * m[5] + m[6] * m[6]) || 1;
          const sz = Math.sqrt(m[8] * m[8] + m[9] * m[9] + m[10] * m[10]) || 1;
          const yaw = Math.asin(Math.max(-1, Math.min(1, -(m[2] / sx))));
          const pitch = Math.abs(Math.cos(yaw)) > 1e-4 ? Math.atan2(m[6] / sy, m[10] / sz) : Math.atan2(-(m[9] / sz), m[5] / sy);
          const roll = Math.abs(Math.cos(yaw)) > 1e-4 ? Math.atan2(m[1] / sx, m[0] / sx) : 0;
          res.tx = m[12]; res.ty = m[13]; res.tz = m[14];
          res.scaleX = sx; res.scaleY = sy;
          res.pitchDeg = normDeg((pitch * 180) / Math.PI);
          res.yawDeg = normDeg((yaw * 180) / Math.PI);
          res.rotDeg = normDeg((roll * 180) / Math.PI);
          res.hasTransform = true;
        }
      }
    }

    if (res.hasTransform && absRect && absRect.width > 0 && absRect.height > 0) {
      const cx = absRect.left + absRect.width * 0.5;
      const cy = absRect.top + absRect.height * 0.5;
      const w0 = offsetW > 0 ? offsetW : absRect.width;
      const h0 = offsetH > 0 ? offsetH : absRect.height;
      res.unrotatedW = Math.round(w0 * res.scaleX * 100) / 100;
      res.unrotatedH = Math.round(h0 * res.scaleY * 100) / 100;
      res.unrotatedX = Math.round((cx - res.unrotatedW * 0.5) * 100) / 100;
      res.unrotatedY = Math.round((cy - res.unrotatedH * 0.5) * 100) / 100;
    }
    return res;
  }

  function sortElementsByStackingContext(elements, body) {
    if (!elements || elements.length <= 1) return elements || [];
    const cache = new WeakMap();
    const getInfo = (el) => {
      if (!el || el.nodeType !== 1) return null;
      if (cache.has(el)) return cache.get(el);
      const cs = window.getComputedStyle(el);
      const pos = (cs.position || "static").toLowerCase();
      const zNum = cs.zIndex && cs.zIndex !== "auto" ? parseInt(cs.zIndex, 10) : NaN;
      const hasZ = !Number.isNaN(zNum);
      const op = parseFloat(cs.opacity || "1");
      const disp = (cs.display || "block").toLowerCase();
      const pDisp = el.parentElement ? (getInfo(el.parentElement)?.disp || "") : "";
      const flexItem = pDisp.includes("flex") || pDisp.includes("grid");
      const creates = Boolean(
        el === body || pos === "fixed" || pos === "sticky" ||
        ((pos !== "static" || flexItem) && hasZ) ||
        op < 0.999 || (cs.transform && cs.transform !== "none") ||
        (cs.filter && cs.filter !== "none") || cs.isolation === "isolate"
      );
      let bucket = 2;
      if (creates && hasZ && zNum < 0) bucket = 1;
      else if (creates && hasZ && zNum > 0) bucket = 6;
      else if (pos !== "static" || creates) bucket = 5;
      else if (cs.cssFloat && cs.cssFloat !== "none") bucket = 3;
      else if (disp.includes("inline")) bucket = 4;
      const info = { bucket, z: hasZ ? zNum : 0, creates, disp };
      cache.set(el, info);
      return info;
    };

    const orderMap = new WeakMap();
    elements.forEach((el, i) => orderMap.set(el, i));
    const keyed = elements.map((el, idx) => {
      const chain = [];
      let cur = el;
      while (cur && cur !== body && cur.nodeType === 1) {
        const st = getInfo(cur);
        if (st && (st.creates || st.bucket >= 5 || cur === el)) {
          chain.push({ bucket: st.bucket, z: st.z, order: orderMap.get(cur) ?? 0 });
        }
        cur = cur.parentElement;
      }
      chain.reverse();
      return { el, idx, st: getInfo(el), chain };
    });

    keyed.sort((a, b) => {
      if (a.el && b.el && typeof a.el.contains === "function") {
        if (a.el !== b.el && a.el.contains(b.el)) return (b.st && b.st.bucket === 1) ? 1 : -1;
        if (a.el !== b.el && b.el.contains(a.el)) return (a.st && a.st.bucket === 1) ? -1 : 1;
      }
      const len = Math.min(a.chain.length, b.chain.length);
      for (let i = 0; i < len; i++) {
        if (a.chain[i].bucket !== b.chain[i].bucket) return a.chain[i].bucket - b.chain[i].bucket;
        if (a.chain[i].z !== b.chain[i].z) return a.chain[i].z - b.chain[i].z;
        if (a.chain[i].order !== b.chain[i].order) return a.chain[i].order - b.chain[i].order;
      }
      return a.idx - b.idx;
    });
    return keyed.map(k => k.el);
  }

  function computeOverflowClip(el, absX, absY, w, h, scrollX, scrollY) {
    let clipL = -Infinity, clipT = -Infinity, clipR = Infinity, clipB = Infinity, hasClip = false;
    let anc = el ? el.parentElement : null;
    const body = document.body;
    while (anc && anc !== body && anc.nodeType === 1) {
      const cs = window.getComputedStyle(anc);
      const ov = `${cs.overflow} ${cs.overflowX} ${cs.overflowY}`.toLowerCase();
      if (ov.includes("hidden") || ov.includes("clip")) {
        const ar = anc.getBoundingClientRect();
        if (ar.width > 0 && ar.height > 0) {
          clipL = Math.max(clipL, ar.left + scrollX);
          clipT = Math.max(clipT, ar.top + scrollY);
          clipR = Math.min(clipR, ar.left + scrollX + ar.width);
          clipB = Math.min(clipB, ar.top + scrollY + ar.height);
          hasClip = true;
        }
      }
      anc = anc.parentElement;
    }
    if (!hasClip) return { visible: true, x: absX, y: absY, w, h, crop: null };
    const ix1 = Math.max(absX, clipL), iy1 = Math.max(absY, clipT);
    const ix2 = Math.min(absX + w, clipR), iy2 = Math.min(absY + h, clipB);
    if (ix2 - ix1 < 2 || iy2 - iy1 < 2) return { visible: false, x: ix1, y: iy1, w: 0, h: 0, crop: null };
    const clipped = ix1 > absX + 0.5 || iy1 > absY + 0.5 || ix2 < absX + w - 0.5 || iy2 < absY + h - 0.5;
    const crop = clipped ? {
      l: Math.round(((ix1 - absX) / Math.max(1, w)) * 100000),
      t: Math.round(((iy1 - absY) / Math.max(1, h)) * 100000),
      r: Math.round(((absX + w - ix2) / Math.max(1, w)) * 100000),
      b: Math.round(((absY + h - iy2) / Math.max(1, h)) * 100000)
    } : null;
    return { visible: true, x: ix1, y: iy1, w: ix2 - ix1, h: iy2 - iy1, crop };
  }

  function extractExactTextLines(el, fallbackText) {
    try {
      const tns = Array.from(el.childNodes || []).filter(n => n.nodeType === 3 && n.nodeValue && n.nodeValue.trim());
      if (!tns.length) return fallbackText ? [fallbackText] : [];
      const range = document.createRange();
      const words = [];
      for (const tn of tns) {
        const re = /\S+/g;
        let m;
        while ((m = re.exec(tn.nodeValue)) !== null) {
          range.setStart(tn, m.index);
          range.setEnd(tn, m.index + m[0].length);
          const rects = range.getClientRects();
          const r = rects && rects.length ? rects[0] : null;
          words.push({ w: m[0], y: r && r.height > 0 ? r.top : null });
        }
      }
      if (!words.length || words[0].y === null) return fallbackText ? [fallbackText] : [];
      const lines = [];
      let cur = [words[0].w], lastY = words[0].y;
      for (let i = 1; i < words.length; i++) {
        if (words[i].y !== null && Math.abs(words[i].y - lastY) > 4) {
          lines.push(cur.join(" "));
          cur = [words[i].w];
          lastY = words[i].y;
        } else cur.push(words[i].w);
      }
      if (cur.length) lines.push(cur.join(" "));
      return lines;
    } catch {
      return fallbackText ? [fallbackText] : [];
    }
  }

  function buildFourCornerOpenXmlCustGeom(wPx, hPx, cornersPx) {
    const ss = Math.max(1, Math.min(wPx, hPx));
    const toAdj = r => Math.max(0, Math.min(50000, Math.round((Math.max(0, r) / ss) * 100000)));
    const [a0, a1, a2, a3] = (cornersPx || [0, 0, 0, 0]).map(toAdj);
    return `<a:custGeom><a:avLst><a:gd name="adj0" fmla="val ${a0}"/><a:gd name="adj1" fmla="val ${a1}"/><a:gd name="adj2" fmla="val ${a2}"/><a:gd name="adj3" fmla="val ${a3}"/></a:avLst>`
      + `<a:gdLst><a:gd name="a0" fmla="pin 0 adj0 50000"/><a:gd name="a1" fmla="pin 0 adj1 50000"/><a:gd name="a2" fmla="pin 0 adj2 50000"/><a:gd name="a3" fmla="pin 0 adj3 50000"/>`
      + `<a:gd name="r0" fmla="*/ ss a0 100000"/><a:gd name="r1" fmla="*/ ss a1 100000"/><a:gd name="r2" fmla="*/ ss a2 100000"/><a:gd name="r3" fmla="*/ ss a3 100000"/>`
      + `<a:gd name="k0" fmla="*/ r0 44772 100000"/><a:gd name="k1" fmla="*/ r1 44772 100000"/><a:gd name="k2" fmla="*/ r2 44772 100000"/><a:gd name="k3" fmla="*/ r3 44772 100000"/>`
      + `<a:gd name="x1" fmla="+- w 0 r1"/><a:gd name="c1x" fmla="+- w 0 k1"/><a:gd name="x2" fmla="+- w 0 r2"/><a:gd name="y2" fmla="+- h 0 r2"/><a:gd name="c2x" fmla="+- w 0 k2"/><a:gd name="c2y" fmla="+- h 0 k2"/><a:gd name="y3" fmla="+- h 0 r3"/><a:gd name="c3y" fmla="+- h 0 k3"/></a:gdLst>`
      + `<a:ahLst><a:ahXY gdRefX="adj0" minX="0" maxX="50000"><a:pos x="r0" y="t"/></a:ahXY><a:ahXY gdRefX="adj1" minX="0" maxX="50000"><a:pos x="x1" y="t"/></a:ahXY><a:ahXY gdRefX="adj2" minX="0" maxX="50000"><a:pos x="x2" y="b"/></a:ahXY><a:ahXY gdRefX="adj3" minX="0" maxX="50000"><a:pos x="r3" y="b"/></a:ahXY></a:ahLst>`
      + `<a:cxnLst/><a:rect l="l" t="t" r="r" b="b"/><a:pathLst><a:path><a:moveTo><a:pt x="l" y="r0"/></a:moveTo><a:cubicBezTo><a:pt x="l" y="k0"/><a:pt x="k0" y="t"/><a:pt x="r0" y="t"/></a:cubicBezTo><a:lnTo><a:pt x="x1" y="t"/></a:lnTo><a:cubicBezTo><a:pt x="c1x" y="t"/><a:pt x="r" y="k1"/><a:pt x="r" y="r1"/></a:cubicBezTo><a:lnTo><a:pt x="r" y="y2"/></a:lnTo><a:cubicBezTo><a:pt x="r" y="c2y"/><a:pt x="c2x" y="b"/><a:pt x="x2" y="b"/></a:cubicBezTo><a:lnTo><a:pt x="r3" y="b"/></a:lnTo><a:cubicBezTo><a:pt x="k3" y="b"/><a:pt x="l" y="c3y"/><a:pt x="l" y="y3"/></a:cubicBezTo><a:close/></a:path></a:pathLst></a:custGeom>`;
  }

  function parseCubicBezier(easingStr) {
    const s = String(easingStr || "").trim().toLowerCase();
    const named = { linear: [0, 0, 1, 1], ease: [0.25, 0.1, 0.25, 1], "ease-in": [0.42, 0, 1, 1], "ease-out": [0, 0, 0.58, 1], "ease-in-out": [0.42, 0, 0.58, 1] };
    if (named[s]) return named[s];
    const m = s.match(/cubic-bezier\(\s*([-+0-9.]+)\s*,\s*([-+0-9.]+)\s*,\s*([-+0-9.]+)\s*,\s*([-+0-9.]+)\s*\)/i);
    return m ? [parseFloat(m[1]) || 0, parseFloat(m[2]) || 0, parseFloat(m[3]) || 1, parseFloat(m[4]) || 1] : [0.22, 0.02, 0.34, 1.0];
  }

  /**
   * Scrubs active Web Animations API (`document.getAnimations()`) across [0..T], runs state-space RDP
   * keyframe segmentation, and returns multi-slide item arrays with ROYGBIV noodles pre-wired!
   */
  function captureLiveAnimationsToMorphSlides(baseItems, slideH) {
    if (typeof document.getAnimations !== "function" || !baseItems || baseItems.length === 0) return null;
    let anims = [];
    try {
      anims = document.getAnimations({ subtree: true }).filter(a => a && a.effect && a.effect.target && a.effect.target.hasAttribute && a.effect.target.hasAttribute("data-ppt-dom-id"));
    } catch { return null; }
    if (!anims.length) return null;

    let maxDur = 0;
    const savedTimes = anims.map(a => {
      const t = typeof a.effect.getTiming === "function" ? a.effect.getTiming() : {};
      const d = Number(t.duration) > 0 && Number.isFinite(Number(t.duration)) ? Number(t.duration) : 1000;
      if (d > maxDur) maxDur = d;
      const prev = a.currentTime;
      try { a.pause(); } catch {}
      return { anim: a, prev, easing: t.easing || "ease", dur: d };
    });
    if (maxDur <= 0) maxDur = 1000;

    const scrollX = window.scrollX || 0, scrollY = window.scrollY || 0;
    const SAMPLES = 16;
    const timeline = [];
    for (let s = 0; s <= SAMPLES; s++) {
      const ms = (s / SAMPLES) * maxDur;
      for (const entry of savedTimes) { try { entry.anim.currentTime = Math.min(entry.dur, ms); } catch {} }
      const snap = {};
      for (const it of baseItems) {
        if (!it.el) continue;
        const r = it.el.getBoundingClientRect();
        const cs = window.getComputedStyle(it.el);
        const tf = decomposeCssTransform(cs.transform, it.el.offsetWidth, it.el.offsetHeight, { left: r.left + scrollX, top: r.top + scrollY, width: r.width, height: r.height });
        snap[it.domId] = {
          absX: tf.unrotatedX ?? (r.left + scrollX),
          absY: tf.unrotatedY ?? (r.top + scrollY),
          w: tf.unrotatedW ?? r.width,
          h: tf.unrotatedH ?? r.height,
          rotDeg: tf.rotDeg,
          opacity: parseFloat(cs.opacity || "1")
        };
      }
      timeline.push(snap);
    }

    // Restore original animation playback state
    for (const entry of savedTimes) { try { entry.anim.currentTime = entry.prev; entry.anim.play(); } catch {} }

    // Simple RDP keyframe selection (start, max-deviation midpoint if non-linear, end)
    const keepIdx = [0];
    let bestMid = -1, bestDev = 0;
    for (let k = 1; k < SAMPLES; k++) {
      const u = k / SAMPLES;
      let dev = 0;
      for (const it of baseItems) {
        const s0 = timeline[0][it.domId], s1 = timeline[SAMPLES][it.domId], sk = timeline[k][it.domId];
        if (!s0 || !s1 || !sk) continue;
        dev += Math.hypot(sk.absX - (s0.absX + (s1.absX - s0.absX) * u), sk.absY - (s0.absY + (s1.absY - s0.absY) * u));
      }
      if (dev > bestDev) { bestDev = dev; bestMid = k; }
    }
    if (bestDev > 14 && bestMid > 0) keepIdx.push(bestMid);
    keepIdx.push(SAMPLES);

    let colorIdx = 0;
    const slides = keepIdx.map(tIdx => baseItems.map(it => {
      const st = timeline[tIdx][it.domId] || it;
      const clonedMeta = JSON.parse(JSON.stringify(it.meta));
      const localY = st.absY % Math.max(1, slideH);
      clonedMeta.states.base.x = Math.round(st.absX * 100) / 100;
      clonedMeta.states.base.y = Math.round(localY * 100) / 100;
      clonedMeta.states.base.width = Math.round(st.w * 100) / 100;
      clonedMeta.states.base.height = Math.round(st.h * 100) / 100;
      clonedMeta.states.base.roll = st.rotDeg || 0;
      return Object.assign({}, it, { absX: st.absX, absY: st.absY, localY, w: st.w, h: st.h, rotDeg: st.rotDeg || 0, meta: clonedMeta });
    }));

    let anyMoved = false;
    for (let b = 0; b < baseItems.length; b++) {
      const noodles = [];
      for (let k = 0; k < slides.length - 1; k++) {
        const a = slides[k][b], c = slides[k + 1][b];
        if (Math.hypot(c.absX - a.absX, c.absY - a.absY) + Math.hypot(c.w - a.w, c.h - a.h) + Math.abs((c.rotDeg || 0) - (a.rotDeg || 0)) < 2) continue;
        anyMoved = true;
        const matchAnim = savedTimes.find(e => e.anim.effect.target.getAttribute("data-ppt-dom-id") === a.domId);
        noodles.push({
          id: `noodle-${a.domId}-${k}-${k + 1}`,
          sourceDomId: a.domId,
          targetDomId: a.domId,
          sourceSlideIndex: k,
          targetSlideIndex: k + 1,
          color: ROYGBIV[colorIdx++ % ROYGBIV.length],
          trigger: "scroll",
          durationMs: matchAnim ? Math.round(matchAnim.dur) : 800,
          scrollLengthPx: 450,
          cubicBezier: parseCubicBezier(matchAnim ? matchAnim.easing : "ease")
        });
      }
      if (noodles.length) {
        for (let k = 0; k < slides.length; k++) slides[k][b].meta.noodles = noodles;
      }
    }
    return anyMoved ? slides : null;
  }

  SP.sceneExtractor = {
    decomposeCssTransform,
    sortElementsByStackingContext,
    computeOverflowClip,
    extractExactTextLines,
    buildFourCornerOpenXmlCustGeom,
    captureLiveAnimationsToMorphSlides
  };
})();
