/**
 * StylePeek — Zero-AI Designer Craft Audit (WCAG Contrast, Fonts, Spacing Grid, Overflow)
 * js/sp_craft_audit.js
 */
(function () {
  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;

  function parseRgba(str) {
    const m = String(str || "").match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    if (!m) return null;
    return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) };
  }

  function relLum({ r, g, b }) {
    const f = (c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }

  function contrastRatio(c1, c2) {
    const l1 = relLum(c1), l2 = relLum(c2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  function getEffectiveBg(el) {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const bg = parseRgba(window.getComputedStyle(cur).backgroundColor);
      if (bg && bg.a > 0.2) return bg;
      cur = cur.parentElement;
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  }

  function runCraftAudit() {
    const contrastIssues = [];
    const spacingDrift = [];
    const overflowIssues = [];
    const fontSet = new Map();

    const docW = document.documentElement.clientWidth || window.innerWidth;
    const nodes = Array.from(document.querySelectorAll("body *")).slice(0, 900);

    for (const el of nodes) {
      if (window.isOwn && window.isOwn(el)) continue;
      const cs = window.getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.05) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) continue;

      const sel = window.getElementSelector ? window.getElementSelector(el) : el.tagName.toLowerCase();

      // 1. Font audit
      const fam = (cs.fontFamily || "").split(",")[0].replace(/["']/g, "").trim();
      if (fam) fontSet.set(fam, (fontSet.get(fam) || 0) + 1);

      // 2. WCAG contrast check on text elements
      const hasDirectText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim().length > 0);
      if (hasDirectText) {
        const fg = parseRgba(cs.color);
        const bg = getEffectiveBg(el);
        if (fg) {
          const cr = contrastRatio(fg, bg);
          const isLarge = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.6 && parseInt(cs.fontWeight, 10) >= 700);
          const minCr = isLarge ? 3.0 : 4.5;
          if (cr < minCr && contrastIssues.length < 25) {
            contrastIssues.push({ sel, cr: cr.toFixed(2), minCr, text: el.textContent.trim().slice(0, 32) });
          }
        }
      }

      // 3. 4px / 8px Spacing-grid drift check
      const pTop = parseFloat(cs.paddingTop);
      if (pTop > 0 && pTop % 4 !== 0 && spacingDrift.length < 20) {
        spacingDrift.push({ sel, prop: "padding-top", val: `${pTop}px` });
      }

      // 4. Horizontal overflow check
      if (rect.right > docW + 2 && cs.position !== "fixed" && overflowIssues.length < 15) {
        overflowIssues.push({ sel, overflowPx: Math.round(rect.right - docW) });
      }
    }

    const lines = [
      "# Designer Craft Audit (Zero-AI)",
      "",
      `> Audited \`${location.href}\` at \`${docW}px\` width on ${new Date().toISOString().slice(0, 10)}`,
      "",
      "## 1. Typography / Font Families",
      ...Array.from(fontSet.entries()).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([f, c]) => `- **${f}** (${c} elements)`),
      "",
      `## 2. WCAG Contrast Issues (${contrastIssues.length})`,
      ...(contrastIssues.length
        ? contrastIssues.map((i) => `- \`${i.sel}\` — **${i.cr}:1** (needs ≥ ${i.minCr}:1) · "${i.text}"`)
        : ["- All sampled text passes WCAG AA contrast."]),
      "",
      `## 3. 4px/8px Spacing-Grid Drift (${spacingDrift.length})`,
      ...(spacingDrift.length
        ? spacingDrift.map((i) => `- \`${i.sel}\` — \`${i.prop}: ${i.val}\` (off 4px grid)`)
        : ["- No off-grid padding drift detected."]),
      "",
      `## 4. Horizontal Overflow Elements (${overflowIssues.length})`,
      ...(overflowIssues.length
        ? overflowIssues.map((i) => `- \`${i.sel}\` — overflows right edge by **+${i.overflowPx}px**`)
        : ["- Zero horizontal overflow issues."])
    ];

    return { md: lines.join("\n"), contrastCount: contrastIssues.length, overflowCount: overflowIssues.length };
  }

  function exportCraftAuditMd() {
    const { md, contrastCount, overflowCount } = runCraftAudit();
    const blob = new Blob([md], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "CRAFT_AUDIT.md";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2500);
    if (window.showToast) window.showToast(`Craft Audit saved (${contrastCount} contrast, ${overflowCount} overflow)`);
    return md;
  }

  SP.craftAudit = { runCraftAudit, exportCraftAuditMd };
  window.spExportCraftAuditMd = exportCraftAuditMd;
})();
