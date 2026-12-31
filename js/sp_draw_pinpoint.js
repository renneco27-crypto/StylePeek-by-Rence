/**
 * StylePeek Studio — Freehand Draw, Vector Sculpting & Spatial AI Shape Coordinates
 * js/sp_draw_pinpoint.js
 *
 * Features:
 * - Freehand draw any shape or circle directly on any webpage
 * - Interactive vertex dragging + click-and-stretch ANY line segment to contour to objects
 * - Automatic 2D polygon boolean union (powered by polygon-clipping): intersecting closed shapes
 *   merge into a single shared outline instead of overlapping
 * - Per-shape Auto-Clean button: straightens a selected squiggly line/triangle/quad into crisp
 *   straight polygon edges, or snaps a hand-drawn circle into a perfect circle/ellipse
 * - Auto-copies exact Route/URL, active panel & scroll container, circled DOM elements,
 *   peaks/valleys, page-coordinate polyline, and smooth/straight SVG <path d="...">
 */
(function () {
  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;
  const state = SP.state || {};

  const SVG_NS = "http://www.w3.org/2000/svg";

  let overlaySvg = null;
  let strokesGroup = null;
  let hudEl = null;
  let isActive = false;
  let isDrawing = false;
  let activePointerId = null;

  let strokes = [];
  let undoHistory = [];
  let selectedStrokeIdx = -1;
  let currentRawPts = [];
  let currentPathEl = null;
  let lastAiPayload = "";

  // Dragging an existing vertex or stretching a line segment
  let dragEdit = null; // { strokeIdx, vertexIdx, pointerId }

  /* ── Snapshot History for Clean Undo ── */
  function pushHistory() {
    const snap = strokes.map(s => ({
      pts: s.simplified.map(p => ({ x: p.x, y: p.y })),
      isClosed: s.isClosed,
      straight: Boolean(s.straight),
      forcedKind: s.forcedKind || ""
    }));
    undoHistory.push(snap);
    if (undoHistory.length > 40) undoHistory.shift();
  }

  /* ── Selector & DOM Context Helpers ── */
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

  function isOwnEl(el) {
    if (!el) return false;
    if (el.nodeType === 3) el = el.parentElement;
    if (!el || el.nodeType !== 1) return false;
    if (window.isOwn && window.isOwn(el)) return true;
    return Boolean(el.closest && (el.closest("#sp-draw-overlay") || el.closest("#sp-draw-hud") || el.closest("#sp-root")));
  }

  /* ── Geometry: Ramer-Douglas-Peucker Simplification ── */
  function perpDist(pt, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(pt.x - a.x, pt.y - a.y);
    let t = ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy));
  }

  function simplifyRDP(pts, epsilon) {
    if (!pts || pts.length <= 2) return pts ? pts.slice() : [];
    let maxD = 0;
    let maxIdx = 0;
    const end = pts.length - 1;
    for (let i = 1; i < end; i++) {
      const d = perpDist(pts[i], pts[0], pts[end]);
      if (d > maxD) {
        maxD = d;
        maxIdx = i;
      }
    }
    if (maxD > epsilon) {
      const left = simplifyRDP(pts.slice(0, maxIdx + 1), epsilon);
      const right = simplifyRDP(pts.slice(maxIdx), epsilon);
      return left.slice(0, -1).concat(right);
    }
    return [pts[0], pts[end]];
  }

  function simplifyAdaptive(rawPts, bbox, maxPts = 28) {
    if (!rawPts || rawPts.length <= 3) return rawPts ? rawPts.slice() : [];
    const diag = Math.max(10, Math.hypot(bbox.w, bbox.h));
    let eps = Math.max(2.5, diag * 0.015);
    let simp = simplifyRDP(rawPts, eps);
    let guard = 0;
    while (simp.length > maxPts && guard < 8) {
      eps *= 1.35;
      simp = simplifyRDP(rawPts, eps);
      guard++;
    }
    return simp;
  }

  /* ── Geometry: Straight Polyline or Smooth Catmull-Rom Cubic Bezier SVG Path ── */
  function pointsToStraightSvgPath(pts, closed) {
    if (!pts || pts.length === 0) return "";
    const r = (n) => Math.round(n * 10) / 10;
    let d = `M ${r(pts[0].x)} ${r(pts[0].y)}`;
    for (let i = 1; i < pts.length; i++) {
      d += ` L ${r(pts[i].x)} ${r(pts[i].y)}`;
    }
    if (closed) d += " Z";
    return d;
  }

  function pointsToSmoothSvgPath(pts, closed) {
    if (!pts || pts.length === 0) return "";
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
    if (pts.length === 2) return `M ${pts[0].x} ${pts[0].y} L ${pts[1].x} ${pts[1].y}${closed ? " Z" : ""}`;

    const r = (n) => Math.round(n * 10) / 10;
    const p = pts;
    const n = p.length;
    let d = `M ${r(p[0].x)} ${r(p[0].y)}`;

    const segCount = closed ? n : n - 1;
    for (let i = 0; i < segCount; i++) {
      const p0 = p[(i - 1 + n) % n];
      const p1 = p[i % n];
      const p2 = p[(i + 1) % n];
      const p3 = p[(i + 2) % n];

      const a0 = (!closed && i === 0) ? p1 : p0;
      const a3 = (!closed && i === segCount - 1) ? p2 : p3;

      const cp1x = p1.x + (p2.x - a0.x) / 6;
      const cp1y = p1.y + (p2.y - a0.y) / 6;
      const cp2x = p2.x - (a3.x - p1.x) / 6;
      const cp2y = p2.y - (a3.y - p1.y) / 6;

      d += ` C ${r(cp1x)} ${r(cp1y)}, ${r(cp2x)} ${r(cp2y)}, ${r(p2.x)} ${r(p2.y)}`;
    }
    if (closed) d += " Z";
    return d;
  }

  /* ── Geometry: Point-in-Polygon (Ray Casting) ── */
  function pointInPolygon(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const intersect = ((yi > py) !== (yj > py)) &&
        (px < (xj - xi) * (py - yi) / ((yj - yi) || 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  /* ── Build Full Stroke Object From Control Points ── */
  function buildStrokeFromPoints(pts, { isClosed = false, straight = false, forcedKind = "", skipSimplify = false } = {}) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let totalLen = 0;

    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
      if (i > 0) totalLen += Math.hypot(pt.x - pts[i - 1].x, pt.y - pts[i - 1].y);
    }
    if (isClosed && pts.length > 2) {
      totalLen += Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y);
    }

    const w = Math.max(1, maxX - minX);
    const h = Math.max(1, maxY - minY);
    const bbox = {
      x: Math.round(minX),
      y: Math.round(minY),
      w: Math.round(w),
      h: Math.round(h),
      cx: Math.round(minX + w * 0.5),
      cy: Math.round(minY + h * 0.5)
    };

    let simplified = skipSimplify ? pts.map(p => ({ x: Math.round(p.x), y: Math.round(p.y) })) : simplifyAdaptive(pts, bbox);
    // Avoid duplicate closing point in closed shapes so vertex handles don't stack
    if (isClosed && simplified.length > 3) {
      const f = simplified[0];
      const l = simplified[simplified.length - 1];
      if (Math.hypot(l.x - f.x, l.y - f.y) < 12) simplified = simplified.slice(0, -1);
    }
    simplified = simplified.map(p => ({ x: Math.round(p.x), y: Math.round(p.y) }));

    // Detect peaks (local Y minima = visual ups) & valleys (local Y maxima = visual downs)
    const peaks = [];
    const valleys = [];
    const minSwing = Math.max(6, h * 0.06);
    for (let i = 1; i < simplified.length - 1; i++) {
      const prev = simplified[i - 1];
      const cur = simplified[i];
      const next = simplified[i + 1];
      const dPrev = cur.y - prev.y;
      const dNext = next.y - cur.y;
      if (dPrev < 0 && dNext > 0 && (Math.abs(dPrev) >= minSwing || Math.abs(dNext) >= minSwing)) {
        peaks.push({ x: cur.x, y: cur.y, nx: Math.round(((cur.x - minX) / w) * 100), ny: Math.round(((cur.y - minY) / h) * 100) });
      } else if (dPrev > 0 && dNext < 0 && (Math.abs(dPrev) >= minSwing || Math.abs(dNext) >= minSwing)) {
        valleys.push({ x: cur.x, y: cur.y, nx: Math.round(((cur.x - minX) / w) * 100), ny: Math.round(((cur.y - minY) / h) * 100) });
      }
    }

    const scale = 100 / Math.max(w, h);
    const vbW = Math.max(1, Math.round(w * scale));
    const vbH = Math.max(1, Math.round(h * scale));
    const normPts = simplified.map(pt => ({
      x: Math.round((pt.x - minX) * scale * 10) / 10,
      y: Math.round((pt.y - minY) * scale * 10) / 10
    }));

    const svgPathPage = straight ? pointsToStraightSvgPath(simplified, isClosed) : pointsToSmoothSvgPath(simplified, isClosed);
    const svgPathNorm = straight ? pointsToStraightSvgPath(normPts, isClosed) : pointsToSmoothSvgPath(normPts, isClosed);

    let shapeKind = forcedKind;
    if (!shapeKind) {
      if (isClosed) {
        if (straight && simplified.length === 3) shapeKind = "triangle";
        else if (straight && simplified.length === 4) shapeKind = "quad-polygon";
        else if (straight) shapeKind = `${simplified.length}-gon`;
        else shapeKind = "closed-loop";
      } else if (straight && simplified.length === 2) {
        shapeKind = "straight-line";
      } else if (peaks.length >= 2) {
        shapeKind = "multi-peak-contour";
      } else {
        shapeKind = "open-contour";
      }
    }

    return {
      simplified,
      normPts,
      normViewBox: `0 0 ${vbW} ${vbH}`,
      svgPathPage,
      svgPathNorm,
      bbox,
      totalLen: Math.round(totalLen),
      isClosed,
      straight,
      forcedKind,
      shapeKind,
      peaks,
      valleys
    };
  }

  function analyzeRawStroke(rawPts) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let totalLen = 0;
    for (let i = 0; i < rawPts.length; i++) {
      const pt = rawPts[i];
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
      if (i > 0) totalLen += Math.hypot(pt.x - rawPts[i - 1].x, pt.y - rawPts[i - 1].y);
    }
    const diag = Math.hypot(Math.max(1, maxX - minX), Math.max(1, maxY - minY));
    const endDist = Math.hypot(rawPts[rawPts.length - 1].x - rawPts[0].x, rawPts[rawPts.length - 1].y - rawPts[0].y);
    const isClosed = rawPts.length >= 6 &&
      totalLen > Math.max(40, endDist * 2.0) &&
      (endDist <= Math.max(38, diag * 0.25));

    return buildStrokeFromPoints(rawPts, { isClosed, straight: false, skipSimplify: false });
  }

  /* ── 2D Polygon Boolean Union (Merge Intersecting Closed Shapes via polygon-clipping) ── */
  function strokeToClipPoly(s) {
    const ring = s.simplified.map(p => [p.x, p.y]);
    if (ring.length < 3) return null;
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) ring.push([first[0], first[1]]);
    return [[ring]];
  }

  function mergeIntersectingClosedShapes(targetIdx) {
    const pc = window.polygonClipping;
    if (!pc || typeof pc.union !== "function" || typeof pc.intersection !== "function") return targetIdx;
    if (targetIdx < 0 || targetIdx >= strokes.length) return targetIdx;
    if (!strokes[targetIdx].isClosed) return targetIdx;

    let mergedAny = false;
    let curIdx = targetIdx;

    let keepChecking = true;
    while (keepChecking) {
      keepChecking = false;
      const curStroke = strokes[curIdx];
      const polyA = strokeToClipPoly(curStroke);
      if (!polyA) break;

      for (let j = 0; j < strokes.length; j++) {
        if (j === curIdx || !strokes[j].isClosed) continue;
        const other = strokes[j];
        // Fast AABB rejection
        if (
          curStroke.bbox.x + curStroke.bbox.w < other.bbox.x ||
          other.bbox.x + other.bbox.w < curStroke.bbox.x ||
          curStroke.bbox.y + curStroke.bbox.h < other.bbox.y ||
          other.bbox.y + other.bbox.h < curStroke.bbox.y
        ) continue;

        const polyB = strokeToClipPoly(other);
        if (!polyB) continue;

        try {
          const inter = pc.intersection(polyA, polyB);
          if (inter && inter.length > 0) {
            const un = pc.union(polyA, polyB);
            if (un && un.length > 0 && un[0] && un[0][0] && un[0][0].length >= 4) {
              const outerRing = un[0][0];
              const mergedPts = outerRing.slice(0, -1).map(([x, y]) => ({ x: Math.round(x), y: Math.round(y) }));
              const bothStraight = Boolean(curStroke.straight && other.straight);
              const mergedStroke = buildStrokeFromPoints(mergedPts, {
                isClosed: true,
                straight: bothStraight,
                skipSimplify: mergedPts.length <= 28
              });

              const keepIdx = Math.min(curIdx, j);
              const dropIdx = Math.max(curIdx, j);
              strokes[keepIdx] = mergedStroke;
              strokes.splice(dropIdx, 1);
              curIdx = keepIdx;
              mergedAny = true;
              keepChecking = true;
              break;
            }
          }
        } catch {}
      }
    }

    if (mergedAny && window.showToast) {
      window.showToast("Merged intersecting shapes into 1 shared outline");
    }
    return curIdx;
  }

  /* ── Auto-Clean: Snap ONLY the Selected Shape to Straight Polygon / Perfect Circle / Straight Line ── */
  function autoCleanSelectedShape() {
    if (!strokes.length) return;
    const idx = (selectedStrokeIdx >= 0 && selectedStrokeIdx < strokes.length)
      ? selectedStrokeIdx
      : strokes.length - 1;
    selectedStrokeIdx = idx;
    const s = strokes[idx];
    if (!s || s.simplified.length < 2) return;

    pushHistory();

    if (!s.isClosed) {
      // Open path: straighten squiggly line into crisp straight line or clean multi-segment polyline
      const diag = Math.max(10, Math.hypot(s.bbox.w, s.bbox.h));
      const first = s.simplified[0];
      const last = s.simplified[s.simplified.length - 1];
      let maxDev = 0;
      for (let i = 1; i < s.simplified.length - 1; i++) {
        maxDev = Math.max(maxDev, perpDist(s.simplified[i], first, last));
      }
      if (maxDev <= Math.max(18, diag * 0.14)) {
        strokes[idx] = buildStrokeFromPoints([first, last], {
          isClosed: false,
          straight: true,
          forcedKind: "straight-line",
          skipSimplify: true
        });
      } else {
        const cleanPts = simplifyRDP(s.simplified, Math.max(10, diag * 0.065));
        strokes[idx] = buildStrokeFromPoints(cleanPts, {
          isClosed: false,
          straight: true,
          forcedKind: "straight-polyline",
          skipSimplify: true
        });
      }
    } else {
      // Closed shape: check if it's a circle/ellipse OR a polygon (triangle, quad, pentagon...)
      const pts = s.simplified;
      const cx = s.bbox.x + s.bbox.w * 0.5;
      const cy = s.bbox.y + s.bbox.h * 0.5;
      const rx = Math.max(4, s.bbox.w * 0.5);
      const ry = Math.max(4, s.bbox.h * 0.5);

      // Measure normalized ellipse fit error + detect sharp corners
      let errSum = 0;
      for (const p of pts) {
        const nx = (p.x - cx) / rx;
        const ny = (p.y - cy) / ry;
        const d = Math.hypot(nx, ny);
        errSum += Math.abs(d - 1);
      }
      const avgRadialErr = errSum / pts.length;

      // Check how cleanly it collapses to a small polygon (3..6 corners)
      const diag = Math.max(12, Math.hypot(s.bbox.w, s.bbox.h));
      const loopClosed = pts.concat([pts[0]]);
      let polyPts = simplifyRDP(loopClosed, Math.max(9, diag * 0.065));
      if (polyPts.length > 1) polyPts = polyPts.slice(0, -1);

      // Remove nearly-collinear vertices along closed polygon edges
      const pruneCollinear = (arr) => {
        if (arr.length <= 3) return arr;
        const out = [];
        for (let i = 0; i < arr.length; i++) {
          const prev = arr[(i - 1 + arr.length) % arr.length];
          const cur = arr[i];
          const next = arr[(i + 1) % arr.length];
          const d = perpDist(cur, prev, next);
          if (d >= Math.max(6, diag * 0.035)) out.push(cur);
        }
        return out.length >= 3 ? out : arr;
      };
      polyPts = pruneCollinear(polyPts);

      const isCircleLike = avgRadialErr < 0.145 && pts.length >= 7 && polyPts.length >= 5;

      if (isCircleLike) {
        const aspect = Math.min(rx, ry) / Math.max(rx, ry);
        const makePerfectCircle = aspect >= 0.78;
        const finalRx = makePerfectCircle ? (rx + ry) * 0.5 : rx;
        const finalRy = makePerfectCircle ? (rx + ry) * 0.5 : ry;
        const steps = 28;
        const circlePts = [];
        for (let i = 0; i < steps; i++) {
          const a = (i / steps) * Math.PI * 2;
          circlePts.push({
            x: Math.round(cx + Math.cos(a) * finalRx),
            y: Math.round(cy + Math.sin(a) * finalRy)
          });
        }
        strokes[idx] = buildStrokeFromPoints(circlePts, {
          isClosed: true,
          straight: false,
          forcedKind: makePerfectCircle ? "perfect-circle" : "perfect-ellipse",
          skipSimplify: true
        });
      } else {
        strokes[idx] = buildStrokeFromPoints(polyPts, {
          isClosed: true,
          straight: true,
          skipSimplify: true
        });
      }
    }

    selectedStrokeIdx = mergeIntersectingClosedShapes(idx);
    renderAllStrokes();
    copyPayload(false);
    if (window.showToast && strokes[selectedStrokeIdx]) {
      window.showToast(`Snapped shape -> ${strokes[selectedStrokeIdx].shapeKind}`);
    }
  }

  /* ── DOM Hit-Testing: Active Panel & Circled/Touched Elements ── */
  function findEnclosingPanel(el) {
    let cur = el;
    while (cur && cur.nodeType === 1 && cur !== document.body && cur !== document.documentElement) {
      if (isOwnEl(cur)) {
        cur = cur.parentElement;
        continue;
      }
      const tag = cur.tagName.toLowerCase();
      const role = (cur.getAttribute("role") || "").toLowerCase();
      const cls = typeof cur.className === "string" ? cur.className.toLowerCase() : "";
      const cs = window.getComputedStyle(cur);
      const isScrollable = (
        (/(auto|scroll)/.test(cs.overflowY) && cur.scrollHeight > cur.clientHeight + 8) ||
        (/(auto|scroll)/.test(cs.overflowX) && cur.scrollWidth > cur.clientWidth + 8)
      );
      const isPanelLike = (
        role === "dialog" || role === "tabpanel" || role === "region" || role === "complementary" ||
        tag === "dialog" || tag === "aside" || tag === "section" || tag === "article" || tag === "main" ||
        /\b(modal|drawer|panel|sidebar|sheet|slide|swiper-slide|carousel|tab-pane|card)\b/.test(cls) ||
        isScrollable
      );
      if (isPanelLike) {
        const r = cur.getBoundingClientRect();
        if (r.width >= 80 && r.height >= 40) {
          return {
            el: cur,
            selector: buildShortSelector(cur),
            rect: r,
            scrollTop: Math.round(cur.scrollTop || 0),
            scrollLeft: Math.round(cur.scrollLeft || 0),
            scrollHeight: Math.round(cur.scrollHeight || r.height),
            scrollWidth: Math.round(cur.scrollWidth || r.width),
            isScrollable
          };
        }
      }
      cur = cur.parentElement;
    }
    return null;
  }

  function inspectTargetContext(allStrokes) {
    if (!allStrokes.length) return { panel: null, elements: [], unionBox: null };

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const s of allStrokes) {
      minX = Math.min(minX, s.bbox.x);
      minY = Math.min(minY, s.bbox.y);
      maxX = Math.max(maxX, s.bbox.x + s.bbox.w);
      maxY = Math.max(maxY, s.bbox.y + s.bbox.h);
    }
    const unionBox = {
      x: Math.round(minX),
      y: Math.round(minY),
      w: Math.max(1, Math.round(maxX - minX)),
      h: Math.max(1, Math.round(maxY - minY)),
      cx: Math.round((minX + maxX) * 0.5),
      cy: Math.round((minY + maxY) * 0.5)
    };

    const scrollX = window.scrollX || window.pageXOffset || 0;
    const scrollY = window.scrollY || window.pageYOffset || 0;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;

    const prevDisplay = overlaySvg ? overlaySvg.style.display : "";
    if (overlaySvg) overlaySvg.style.setProperty("display", "none", "important");

    const hitMap = new Map();
    let centerHitEl = null;

    function probePagePt(px, py) {
      const vx = px - scrollX;
      const vy = py - scrollY;
      if (vx < 0 || vy < 0 || vx > vw || vy > vh) return null;
      const els = document.elementsFromPoint(vx, vy) || [];
      for (const el of els) {
        if (!el || el.nodeType !== 1 || isOwnEl(el)) continue;
        const tag = el.tagName.toLowerCase();
        if (tag === "html" || tag === "body") continue;
        const cs = window.getComputedStyle(el);
        if (cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.02) continue;
        hitMap.set(el, (hitMap.get(el) || 0) + 1);
        return el;
      }
      return null;
    }

    try {
      centerHitEl = probePagePt(unionBox.cx, unionBox.cy);
      for (const s of allStrokes) {
        for (const pt of s.simplified) probePagePt(pt.x, pt.y);
        if (s.isClosed) {
          for (let r = 1; r < 6; r++) {
            for (let c = 1; c < 6; c++) {
              const gx = s.bbox.x + (s.bbox.w * c) / 6;
              const gy = s.bbox.y + (s.bbox.h * r) / 6;
              if (pointInPolygon(gx, gy, s.simplified)) probePagePt(gx, gy);
            }
          }
        }
      }
    } finally {
      if (overlaySvg) overlaySvg.style.setProperty("display", prevDisplay || "block", "important");
    }

    const ranked = Array.from(hitMap.entries())
      .map(([el, hits]) => {
        const r = el.getBoundingClientRect();
        const area = Math.max(1, r.width * r.height);
        const ex = Math.round(r.left + scrollX);
        const ey = Math.round(r.top + scrollY);
        const txt = (el.innerText || el.getAttribute?.("aria-label") || el.getAttribute?.("alt") || "")
          .replace(/\s+/g, " ").trim().slice(0, 64);
        return {
          el,
          hits,
          area,
          selector: buildShortSelector(el),
          tag: el.tagName.toLowerCase(),
          rect: { x: ex, y: ey, w: Math.round(r.width), h: Math.round(r.height) },
          text: txt
        };
      })
      .sort((a, b) => (b.hits - a.hits) || (a.area - b.area));

    const elements = [];
    for (const item of ranked) {
      if (elements.length >= 6) break;
      if (elements.some(e => e.selector === item.selector)) continue;
      elements.push(item);
    }

    const panel = findEnclosingPanel(centerHitEl || (elements[0] && elements[0].el) || null);
    return { panel, elements, unionBox };
  }

  /* ── Build Structured AI Prompt Payload ── */
  function buildAiPayload() {
    if (!strokes.length) return "";

    const scrollX = Math.round(window.scrollX || window.pageXOffset || 0);
    const scrollY = Math.round(window.scrollY || window.pageYOffset || 0);
    const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
    const vh = window.innerHeight || 800;
    const docW = Math.round(Math.max(document.body?.scrollWidth || 0, document.documentElement?.scrollWidth || 0, vw));
    const docH = Math.round(Math.max(document.body?.scrollHeight || 0, document.documentElement?.scrollHeight || 0, vh));
    const scrollPct = docH > vh ? Math.round((scrollY / Math.max(1, docH - vh)) * 1000) / 10 : 0;

    const route = location.protocol === "file:"
      ? decodeURIComponent(location.pathname.split("/").pop() || location.href)
      : (location.origin + location.pathname + location.search + location.hash);

    const { panel, elements, unionBox } = inspectTargetContext(strokes);
    const anyClosed = strokes.some(s => s.isClosed);

    const lines = [
      "[StylePeek Spatial Shape Coordinates]",
      `Route: ${route}`,
      `Viewport: ${vw}x${vh} | Document: ${docW}x${docH} | Scroll: (${scrollX}, ${scrollY}) (${scrollPct}%)`
    ];

    if (panel) {
      const pPageX = Math.round(panel.rect.left + scrollX);
      const pPageY = Math.round(panel.rect.top + scrollY);
      const localX = unionBox.x - pPageX + panel.scrollLeft;
      const localY = unionBox.y - pPageY + panel.scrollTop;
      const pctX = Math.round((localX / Math.max(1, panel.scrollWidth)) * 1000) / 10;
      const pctY = Math.round((localY / Math.max(1, panel.scrollHeight)) * 1000) / 10;
      lines.push(`Active Panel: ${panel.selector} (page: ${pPageX},${pPageY} ${Math.round(panel.rect.width)}x${Math.round(panel.rect.height)} | panelScroll: ${panel.scrollLeft},${panel.scrollTop})`);
      lines.push(`Position Inside Panel: local=(${localX}px, ${localY}px) [${pctX}%, ${pctY}%] | size=${unionBox.w}x${unionBox.h}px`);
    } else {
      const pctX = Math.round((unionBox.x / Math.max(1, docW)) * 1000) / 10;
      const pctY = Math.round((unionBox.y / Math.max(1, docH)) * 1000) / 10;
      lines.push(`Region Bounds (Page): x=${unionBox.x}px, y=${unionBox.y}px, w=${unionBox.w}px, h=${unionBox.h}px (${pctX}%, ${pctY}% of document)`);
    }

    if (elements.length) {
      lines.push(anyClosed ? "Circled / Inside Elements:" : "Elements Under Drawing:");
      elements.forEach((el, idx) => {
        const snippet = el.text ? ` "${el.text}"` : "";
        lines.push(`  ${idx + 1}. ${el.selector}${snippet} @ (${el.rect.x}, ${el.rect.y}, ${el.rect.w}x${el.rect.h})`);
      });
    }

    strokes.forEach((s, idx) => {
      const num = idx + 1;
      lines.push("");
      lines.push(`Stroke #${num} [${s.shapeKind}]: bbox=(${s.bbox.x},${s.bbox.y} ${s.bbox.w}x${s.bbox.h}px) | length=${s.totalLen}px | points=${s.simplified.length}`);
      if (s.peaks.length) {
        lines.push(`  Peaks (up): ${s.peaks.map(p => `(${p.x},${p.y} [${p.nx}%,${p.ny}%])`).join(", ")}`);
      }
      if (s.valleys.length) {
        lines.push(`  Valleys (down): ${s.valleys.map(v => `(${v.x},${v.y} [${v.nx}%,${v.ny}%])`).join(", ")}`);
      }
      lines.push(`  Coordinates (page x,y): ${s.simplified.map(pt => `[${pt.x},${pt.y}]`).join(" ")}`);
      lines.push(`  SVG Path (normalized viewBox="${s.normViewBox}"): <path d="${s.svgPathNorm}" />`);
    });

    lastAiPayload = lines.join("\n");
    return lastAiPayload;
  }

  /* ── Clipboard Copy ── */
  async function copyPayload(silent = false) {
    const text = buildAiPayload();
    if (!text) {
      if (!silent && window.showToast) window.showToast("Draw a shape first to copy coordinates");
      return false;
    }

    let copied = false;
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.cssText = [
        "position:fixed !important",
        "top:0 !important",
        "left:0 !important",
        "width:2em !important",
        "height:2em !important",
        "padding:0 !important",
        "border:none !important",
        "outline:none !important",
        "background:transparent !important",
        "color:transparent !important",
        "z-index:2147483647 !important",
        "pointer-events:auto !important"
      ].join(";");
      (document.body || document.documentElement).appendChild(ta);
      ta.focus({ preventScroll: true });
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      copied = document.execCommand("copy");
      ta.remove();
    } catch {}

    if (!copied && navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {}
    }

    if (!silent && window.showToast) {
      const sCount = strokes.length;
      const cur = strokes[selectedStrokeIdx >= 0 ? selectedStrokeIdx : strokes.length - 1];
      window.showToast(
        copied
          ? `Copied Coords (${sCount} shape${sCount > 1 ? "s" : ""}${cur ? ` · ${cur.shapeKind}` : ""})`
          : "Coords ready — click Copy Coords"
      );
    }
    return copied;
  }

  /* ── Edge Hit-Test Helper (Find Closest Segment on Stroke to Insert & Stretch) ── */
  function findClosestEdgeIndex(pts, closed, px, py) {
    let bestIdx = 0;
    let bestDist = Infinity;
    const segCount = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < segCount; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const d = perpDist({ x: px, y: py }, a, b);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i + 1;
      }
    }
    return { insertIdx: bestIdx, dist: bestDist };
  }

  /* ── SVG Rendering (Interactive Edges + Draggable Vertex Handles) ── */
  function syncOverlayTransform() {
    if (!strokesGroup) return;
    const sx = window.scrollX || window.pageXOffset || 0;
    const sy = window.scrollY || window.pageYOffset || 0;
    strokesGroup.setAttribute("transform", `translate(${-sx}, ${-sy})`);
  }

  function renderAllStrokes() {
    if (!strokesGroup) return;
    strokesGroup.innerHTML = "";
    syncOverlayTransform();

    strokes.forEach((s, sIdx) => {
      const isSelected = sIdx === selectedStrokeIdx;

      // 1. Visible shape path
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", s.svgPathPage);
      path.setAttribute("fill", s.isClosed ? (isSelected ? "rgba(224, 90, 82, 0.16)" : "rgba(224, 90, 82, 0.08)") : "none");
      path.setAttribute("stroke", isSelected ? "#FF6B63" : "#E05A52");
      path.setAttribute("stroke-width", isSelected ? "3.2" : "2.5");
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      path.setAttribute("style", "filter: drop-shadow(0 1px 3px rgba(0,0,0,0.45)); pointer-events: none;");
      strokesGroup.appendChild(path);

      // 2. Wide invisible hit-target along the outline so user can click to select OR drag-stretch the line!
      const hitEdge = document.createElementNS(SVG_NS, "path");
      hitEdge.setAttribute("d", s.svgPathPage);
      hitEdge.setAttribute("fill", "none");
      hitEdge.setAttribute("stroke", "transparent");
      hitEdge.setAttribute("stroke-width", "16");
      hitEdge.setAttribute("style", "cursor: grab; pointer-events: stroke;");
      hitEdge.addEventListener("pointerdown", (e) => {
        if (!isActive || e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();

        const sx = window.scrollX || window.pageXOffset || 0;
        const sy = window.scrollY || window.pageYOffset || 0;
        const px = Math.round(e.clientX + sx);
        const py = Math.round(e.clientY + sy);

        selectedStrokeIdx = sIdx;

        // Check if near an existing vertex first, otherwise insert a new point on the edge & stretch it!
        const pts = s.simplified.map(p => ({ x: p.x, y: p.y }));
        let nearV = -1;
        for (let i = 0; i < pts.length; i++) {
          if (Math.hypot(pts[i].x - px, pts[i].y - py) <= 12) {
            nearV = i;
            break;
          }
        }

        pushHistory();
        let vIdx = nearV;
        if (vIdx === -1) {
          const { insertIdx } = findClosestEdgeIndex(pts, s.isClosed, px, py);
          pts.splice(insertIdx, 0, { x: px, y: py });
          vIdx = insertIdx;
          strokes[sIdx] = buildStrokeFromPoints(pts, {
            isClosed: s.isClosed,
            straight: s.straight,
            forcedKind: "",
            skipSimplify: true
          });
        }

        dragEdit = { strokeIdx: sIdx, vertexIdx: vIdx, pointerId: e.pointerId };
        try { overlaySvg.setPointerCapture(e.pointerId); } catch {}
        renderAllStrokes();
      });
      strokesGroup.appendChild(hitEdge);

      // 3. Clickable interior fill to select a closed shape without drawing
      if (s.isClosed) {
        const hitFill = document.createElementNS(SVG_NS, "path");
        hitFill.setAttribute("d", s.svgPathPage);
        hitFill.setAttribute("fill", "transparent");
        hitFill.setAttribute("stroke", "none");
        hitFill.setAttribute("style", "cursor: pointer; pointer-events: fill;");
        hitFill.addEventListener("pointerdown", (e) => {
          if (!isActive || e.button !== 0) return;
          // Only select on click; if user drags inside, let them draw a new overlapping shape
          selectedStrokeIdx = sIdx;
          renderAllStrokes();
        });
        strokesGroup.insertBefore(hitFill, path);
      }

      // 4. Draggable vertex handles (shown clearly on the selected shape, subtle on others)
      if (isSelected) {
        s.simplified.forEach((pt, vIdx) => {
          const handle = document.createElementNS(SVG_NS, "circle");
          handle.setAttribute("cx", pt.x);
          handle.setAttribute("cy", pt.y);
          handle.setAttribute("r", "5.5");
          handle.setAttribute("fill", "#FFFFFF");
          handle.setAttribute("stroke", "#C84B44");
          handle.setAttribute("stroke-width", "2");
          handle.setAttribute("style", "cursor: move; pointer-events: all;");

          handle.addEventListener("pointerdown", (e) => {
            if (!isActive || e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            selectedStrokeIdx = sIdx;
            pushHistory();
            dragEdit = { strokeIdx: sIdx, vertexIdx: vIdx, pointerId: e.pointerId };
            try { overlaySvg.setPointerCapture(e.pointerId); } catch {}
          });

          // Double-click a vertex to remove it
          handle.addEventListener("dblclick", (e) => {
            e.preventDefault();
            e.stopPropagation();
            const minPts = s.isClosed ? 3 : 2;
            if (s.simplified.length <= minPts) return;
            pushHistory();
            const nextPts = s.simplified.filter((_, i) => i !== vIdx);
            strokes[sIdx] = buildStrokeFromPoints(nextPts, {
              isClosed: s.isClosed,
              straight: s.straight,
              skipSimplify: true
            });
            renderAllStrokes();
            copyPayload(true);
          });

          strokesGroup.appendChild(handle);
        });
      }
    });

    updateHudStatus();
  }

  function ensureOverlay() {
    if (overlaySvg && document.contains(overlaySvg)) return overlaySvg;

    overlaySvg = document.createElementNS(SVG_NS, "svg");
    overlaySvg.id = "sp-draw-overlay";
    overlaySvg.setAttribute("aria-label", "StylePeek Freehand Shape Overlay");
    overlaySvg.style.cssText = [
      "position:fixed !important",
      "inset:0 !important",
      "width:100vw !important",
      "height:100vh !important",
      "z-index:2147483640 !important",
      "pointer-events:auto !important",
      "cursor:crosshair !important",
      "touch-action:none !important",
      "user-select:none !important",
      "display:none !important"
    ].join(";");

    strokesGroup = document.createElementNS(SVG_NS, "g");
    overlaySvg.appendChild(strokesGroup);

    overlaySvg.addEventListener("pointerdown", onPointerDown);
    overlaySvg.addEventListener("pointermove", onPointerMove);
    overlaySvg.addEventListener("pointerup", onPointerUp);
    overlaySvg.addEventListener("pointercancel", onPointerUp);

    (document.body || document.documentElement).appendChild(overlaySvg);
    return overlaySvg;
  }

  function ensureHud() {
    if (hudEl && document.contains(hudEl)) return hudEl;

    hudEl = document.createElement("div");
    hudEl.id = "sp-draw-hud";
    hudEl.style.cssText = [
      "position:fixed !important",
      "bottom:22px !important",
      "left:50% !important",
      "transform:translateX(-50%) !important",
      "z-index:2147483647 !important",
      "background:#1C1C1E !important",
      "color:#F4F3EE !important",
      "border:1px solid rgba(255,255,255,0.14) !important",
      "border-radius:12px !important",
      "padding:8px 12px !important",
      "font:500 12px/1.3 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif !important",
      "box-shadow:0 12px 32px rgba(0,0,0,0.45) !important",
      "display:none !important",
      "align-items:center !important",
      "gap:8px !important",
      "max-width:94vw !important",
      "pointer-events:auto !important"
    ].join(";");

    hudEl.innerHTML = `
      <span id="sp-draw-drag" title="Drag bar anywhere" style="cursor:grab;color:#A1A1AA;display:inline-flex;align-items:center;padding:2px 4px;user-select:none;">&#8942;&#8942;</span>
      <span style="width:8px;height:8px;border-radius:50%;background:#E05A52;flex-shrink:0;"></span>
      <span id="sp-draw-status" style="font-family:SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;color:#E4E4E7;white-space:nowrap;cursor:grab;user-select:none;">Draw or drag any line to sculpt</span>
      <button id="sp-draw-autoclean" type="button" title="Snap selected shape into straight polygon edges, straight line, or perfect circle" style="background:#2C2C2E;color:#F4F3EE;border:1px solid rgba(255,255,255,0.16);border-radius:7px;padding:5px 9px;font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap;">Auto-Straight</button>
      <button id="sp-draw-undo" type="button" style="background:#2C2C2E;color:#F4F3EE;border:1px solid rgba(255,255,255,0.12);border-radius:7px;padding:5px 9px;font-size:11px;font-weight:600;cursor:pointer;">Undo</button>
      <button id="sp-draw-clear" type="button" style="background:#2C2C2E;color:#F4F3EE;border:1px solid rgba(255,255,255,0.12);border-radius:7px;padding:5px 9px;font-size:11px;font-weight:600;cursor:pointer;">Clear</button>
      <button id="sp-draw-copy" type="button" style="background:#C84B44;color:#FFF;border:none;border-radius:7px;padding:5px 12px;font-size:11px;font-weight:700;cursor:pointer;box-shadow:0 2px 0 #932F2A;white-space:nowrap;">Copy Coords</button>
      <button id="sp-draw-done" type="button" style="background:transparent;border:none;color:#A1A1AA;cursor:pointer;font-size:11px;padding:4px 6px;white-space:nowrap;">Done (Esc)</button>
    `;

    hudEl.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      if (e.target.closest && e.target.closest("button")) return;
      if (e.button !== 0) return;
      const r = hudEl.getBoundingClientRect();
      const ox = e.clientX - r.left;
      const oy = e.clientY - r.top;
      hudEl.style.setProperty("transform", "none", "important");
      hudEl.style.setProperty("bottom", "auto", "important");
      hudEl.style.setProperty("left", `${r.left}px`, "important");
      hudEl.style.setProperty("top", `${r.top}px`, "important");
      const onMove = (mv) => {
        const nx = Math.max(8, Math.min(window.innerWidth - hudEl.offsetWidth - 8, mv.clientX - ox));
        const ny = Math.max(8, Math.min(window.innerHeight - hudEl.offsetHeight - 8, mv.clientY - oy));
        hudEl.style.setProperty("left", `${nx}px`, "important");
        hudEl.style.setProperty("top", `${ny}px`, "important");
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove, true);
        window.removeEventListener("pointerup", onUp, true);
      };
      window.addEventListener("pointermove", onMove, true);
      window.addEventListener("pointerup", onUp, true);
    });

    hudEl.querySelector("#sp-draw-autoclean")?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      autoCleanSelectedShape();
    });
    hudEl.querySelector("#sp-draw-undo")?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      undoLastStroke();
    });
    hudEl.querySelector("#sp-draw-clear")?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      clearStrokes();
    });
    const copyBtn = hudEl.querySelector("#sp-draw-copy");
    copyBtn?.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const ok = await copyPayload(false);
      if (ok && copyBtn) {
        copyBtn.textContent = "Copied!";
        setTimeout(() => { copyBtn.textContent = "Copy Coords"; }, 1400);
      }
    });
    hudEl.querySelector("#sp-draw-done")?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      deactivateDrawMode();
    });

    (document.body || document.documentElement).appendChild(hudEl);
    return hudEl;
  }

  function updateHudStatus() {
    if (!hudEl) return;
    const statusEl = hudEl.querySelector("#sp-draw-status");
    if (!statusEl) return;
    if (!strokes.length) {
      statusEl.textContent = "Draw or drag any line to sculpt";
      return;
    }
    const cur = strokes[selectedStrokeIdx >= 0 && selectedStrokeIdx < strokes.length ? selectedStrokeIdx : strokes.length - 1];
    statusEl.textContent = `${strokes.length} shape${strokes.length > 1 ? "s" : ""} · ${cur.shapeKind} · ${cur.bbox.w}x${cur.bbox.h}px`;
  }

  /* ── Pointer Drawing & Vertex/Edge Drag Handlers ── */
  function onPointerDown(e) {
    if (!isActive || e.button !== 0) return;
    if (dragEdit) return;
    e.preventDefault();
    e.stopPropagation();

    isDrawing = true;
    activePointerId = e.pointerId;
    try { overlaySvg.setPointerCapture(e.pointerId); } catch {}

    const sx = window.scrollX || window.pageXOffset || 0;
    const sy = window.scrollY || window.pageYOffset || 0;
    const pt = { x: e.clientX + sx, y: e.clientY + sy };
    currentRawPts = [pt];

    syncOverlayTransform();
    currentPathEl = document.createElementNS(SVG_NS, "path");
    currentPathEl.setAttribute("fill", "none");
    currentPathEl.setAttribute("stroke", "#E05A52");
    currentPathEl.setAttribute("stroke-width", "2.75");
    currentPathEl.setAttribute("stroke-linecap", "round");
    currentPathEl.setAttribute("stroke-linejoin", "round");
    currentPathEl.setAttribute("d", `M ${pt.x} ${pt.y}`);
    strokesGroup.appendChild(currentPathEl);
  }

  function onPointerMove(e) {
    const sx = window.scrollX || window.pageXOffset || 0;
    const sy = window.scrollY || window.pageYOffset || 0;

    // Live vertex / edge stretching
    if (dragEdit && e.pointerId === dragEdit.pointerId) {
      e.preventDefault();
      e.stopPropagation();
      const s = strokes[dragEdit.strokeIdx];
      if (!s) return;
      const pts = s.simplified.map(p => ({ x: p.x, y: p.y }));
      pts[dragEdit.vertexIdx] = { x: Math.round(e.clientX + sx), y: Math.round(e.clientY + sy) };
      strokes[dragEdit.strokeIdx] = buildStrokeFromPoints(pts, {
        isClosed: s.isClosed,
        straight: s.straight,
        skipSimplify: true
      });
      renderAllStrokes();
      return;
    }

    if (!isDrawing || e.pointerId !== activePointerId) return;
    e.preventDefault();
    e.stopPropagation();

    const x = e.clientX + sx;
    const y = e.clientY + sy;
    const prev = currentRawPts[currentRawPts.length - 1];
    if (prev && Math.hypot(x - prev.x, y - prev.y) < 2.5) return;

    currentRawPts.push({ x, y });
    if (currentPathEl) {
      const prevD = currentPathEl.getAttribute("d") || "";
      currentPathEl.setAttribute("d", `${prevD} L ${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`);
    }
  }

  function onPointerUp(e) {
    // Finish vertex / edge stretch & auto-merge if it now intersects another closed shape
    if (dragEdit && e.pointerId === dragEdit.pointerId) {
      const sIdx = dragEdit.strokeIdx;
      dragEdit = null;
      try { overlaySvg.releasePointerCapture(e.pointerId); } catch {}
      selectedStrokeIdx = mergeIntersectingClosedShapes(sIdx);
      renderAllStrokes();
      copyPayload(true);
      return;
    }

    if (!isDrawing || (activePointerId !== null && e.pointerId !== activePointerId)) return;
    isDrawing = false;
    activePointerId = null;
    try { overlaySvg.releasePointerCapture(e.pointerId); } catch {}

    if (currentPathEl) {
      currentPathEl.remove();
      currentPathEl = null;
    }

    if (currentRawPts.length >= 3) {
      pushHistory();
      const analyzed = analyzeRawStroke(currentRawPts);
      strokes.push(analyzed);
      selectedStrokeIdx = mergeIntersectingClosedShapes(strokes.length - 1);
      renderAllStrokes();
      copyPayload(false);
    }
    currentRawPts = [];
  }

  /* ── Public Mode Controls ── */
  function activateDrawMode() {
    ensureOverlay();
    ensureHud();
    isActive = true;
    overlaySvg.style.setProperty("display", "block", "important");
    overlaySvg.style.setProperty("pointer-events", "auto", "important");
    hudEl.style.setProperty("display", "flex", "important");
    syncOverlayTransform();
    renderAllStrokes();
    if (window.showToast) {
      window.showToast("Draw mode: sketch a shape, drag any edge to stretch, or click Auto-Straight");
    }
  }

  function deactivateDrawMode(keepStrokesVisible = false) {
    isActive = false;
    isDrawing = false;
    dragEdit = null;
    activePointerId = null;
    if (overlaySvg) {
      if (keepStrokesVisible && strokes.length) {
        overlaySvg.style.setProperty("pointer-events", "none", "important");
      } else {
        overlaySvg.style.setProperty("display", "none", "important");
      }
    }
    if (hudEl) {
      hudEl.style.setProperty("display", "none", "important");
    }
    if (state.activeToolMode === "draw") {
      state.activeToolMode = "inspect";
      if (typeof window.syncDockUI === "function") window.syncDockUI("inspect");
    }
  }

  function undoLastStroke() {
    if (undoHistory.length) {
      const prev = undoHistory.pop();
      strokes = prev.map(item => buildStrokeFromPoints(item.pts, {
        isClosed: item.isClosed,
        straight: item.straight,
        forcedKind: item.forcedKind,
        skipSimplify: true
      }));
      selectedStrokeIdx = strokes.length - 1;
      renderAllStrokes();
      if (strokes.length) copyPayload(true);
      if (window.showToast) window.showToast("Undid last shape edit");
      return true;
    }
    if (!strokes.length) return false;
    strokes.pop();
    selectedStrokeIdx = strokes.length - 1;
    renderAllStrokes();
    if (strokes.length) copyPayload(true);
    if (window.showToast) window.showToast("Undid last stroke");
    return true;
  }

  function clearStrokes() {
    if (strokes.length) pushHistory();
    strokes = [];
    selectedStrokeIdx = -1;
    renderAllStrokes();
    if (window.showToast) window.showToast("Cleared drawn shapes");
  }

  window.addEventListener("scroll", syncOverlayTransform, { passive: true, capture: true });

  window.addEventListener("stylepeek:closed", () => {
    strokes = [];
    undoHistory = [];
    selectedStrokeIdx = -1;
    deactivateDrawMode(false);
  });

  /* ── Export API ── */
  SP.drawPinpoint = {
    activate: activateDrawMode,
    deactivate: deactivateDrawMode,
    isActive: () => isActive,
    undo: undoLastStroke,
    clear: clearStrokes,
    autoClean: autoCleanSelectedShape,
    copy: copyPayload,
    getLastPayload: () => lastAiPayload,
    getStrokes: () => strokes.slice()
  };
  window.spActivateDrawMode = activateDrawMode;
  window.spDeactivateDrawMode = deactivateDrawMode;
  window.spUndoDrawStroke = undoLastStroke;
})();
