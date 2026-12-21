/**
 * StylePeek Studio — Zero-AI Deterministic DESIGN.md Generator
 * js/sp_design_md.js
 *
 * Extracts a complete 10-section DESIGN.md specification directly from any live website
 * (Visual Theme, Color Palette & Roles, Typography Rules, Component Stylings, Layout Principles,
 * Depth & Elevation, Do's & Don'ts, Responsive Behavior, Agent Prompt Guide, and CSS Custom Properties)
 * in <300ms with zero external AI calls. Downloads <site>-DESIGN.md and copies to clipboard.
 */
(function () {
  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;

  function rgbToHex(colorStr) {
    if (!colorStr) return null;
    const s = String(colorStr).trim();
    if (s === "transparent" || s === "rgba(0, 0, 0, 0)") return null;
    if (/^#[0-9a-f]{3,8}$/i.test(s)) {
      if (s.length === 4) {
        return ("#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toLowerCase();
      }
      return s.slice(0, 7).toLowerCase();
    }
    const m = s.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/i);
    if (!m) return null;
    const a = m[4] !== undefined ? parseFloat(m[4]) : 1;
    if (a < 0.05) return null;
    const r = Math.max(0, Math.min(255, Math.round(parseFloat(m[1]))));
    const g = Math.max(0, Math.min(255, Math.round(parseFloat(m[2]))));
    const b = Math.max(0, Math.min(255, Math.round(parseFloat(m[3]))));
    return "#" + [r, g, b].map(v => v.toString(16).padStart(2, "0")).join("");
  }

  function hexToRgb(hex) {
    if (!hex || !hex.startsWith("#") || hex.length < 7) return { r: 0, g: 0, b: 0 };
    return {
      r: parseInt(hex.slice(1, 3), 16) || 0,
      g: parseInt(hex.slice(3, 5), 16) || 0,
      b: parseInt(hex.slice(5, 7), 16) || 0
    };
  }

  function luminance(hex) {
    const { r, g, b } = hexToRgb(hex);
    const toLin = (c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
  }

  function saturation(hex) {
    const { r, g, b } = hexToRgb(hex);
    const rn = r / 255, gn = g / 255, bn = b / 255;
    const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
    if (max === min) return 0;
    const l = (max + min) / 2;
    return l > 0.5 ? (max - min) / (2 - max - min) : (max - min) / (max + min);
  }

  function firstFontFamily(fontFamilyStr) {
    if (!fontFamilyStr) return "system-ui";
    const first = String(fontFamilyStr).split(",")[0] || "system-ui";
    return first.replace(/["']/g, "").trim() || "system-ui";
  }

  function isLoadedWebFont(fontName) {
    try {
      if (!document.fonts) return false;
      const lower = fontName.toLowerCase();
      for (const f of document.fonts) {
        if (f.status === "loaded" && f.family.replace(/["']/g, "").trim().toLowerCase() === lower) {
          return true;
        }
      }
    } catch {}
    return false;
  }

  function formatPx(n) {
    const num = Number(n);
    if (!Number.isFinite(num)) return "0px";
    return `${Math.round(num * 10000) / 10000}px`;
  }

  function getSiteDisplayName() {
    try {
      const host = (location.hostname || "").replace(/^www\./i, "");
      if (host) {
        const base = host.split(".")[0];
        return base.charAt(0).toUpperCase() + base.slice(1);
      }
    } catch {}
    const title = (document.title || "Website").split(/[|\-—–]/)[0].trim();
    return title.slice(0, 40) || "Website";
  }

  function extractCssCustomProperties() {
    const vars = new Map();
    try {
      for (const sheet of Array.from(document.styleSheets || [])) {
        let rules;
        try { rules = sheet.cssRules; } catch { continue; }
        if (!rules) continue;
        for (const rule of Array.from(rules)) {
          if (rule.type === 1 && rule.selectorText && /(:root|\bhtml\b)/i.test(rule.selectorText)) {
            const st = rule.style;
            for (let i = 0; i < st.length; i++) {
              const prop = st[i];
              if (prop && prop.startsWith("--") && !prop.startsWith("--sp-")) {
                const val = st.getPropertyValue(prop).trim();
                if (val) vars.set(prop, val);
              }
            }
          }
        }
      }
    } catch {}
    try {
      const rootStyle = document.documentElement.style;
      for (let i = 0; i < rootStyle.length; i++) {
        const prop = rootStyle[i];
        if (prop && prop.startsWith("--") && !prop.startsWith("--sp-")) {
          const val = rootStyle.getPropertyValue(prop).trim();
          if (val) vars.set(prop, val);
        }
      }
    } catch {}

    const colorVars = [], spacingVars = [], typoVars = [], otherVars = [];
    for (const [k, v] of vars.entries()) {
      const lk = k.toLowerCase(), lv = v.toLowerCase();
      if (/^#[0-9a-f]{3,8}$/i.test(lv) || /^(rgb|rgba|hsl|hsla|oklch|oklab|color-mix|linear-gradient|radial-gradient)/i.test(lv) || /(color|bg|background|surface|text|border|accent|danger|success|warning|ink|fill|glow|wash|figma|brand)/i.test(lk)) {
        colorVars.push([k, v]);
      } else if (/(font|text-size|leading|tracking|line-height|letter)/i.test(lk)) {
        typoVars.push([k, v]);
      } else if (/(space|gap|pad|margin|radius|width|height|size|inset|blur|perspective|lift|offset)/i.test(lk) || /^-?[\d.]+(px|rem|em|vh|vw|%)$/.test(lv)) {
        spacingVars.push([k, v]);
      } else {
        otherVars.push([k, v]);
      }
    }
    return { total: vars.size, colorVars, spacingVars, typoVars, otherVars };
  }

  function generateDesignSystemMarkdown() {
    const siteName = getSiteDisplayName();
    const today = new Date().toISOString().slice(0, 10);
    const pageUrl = location.href;

    const bodyStyle = window.getComputedStyle(document.body || document.documentElement);
    const htmlStyle = window.getComputedStyle(document.documentElement);
    const bgHex = rgbToHex(bodyStyle.backgroundColor) || rgbToHex(htmlStyle.backgroundColor) || "#ffffff";
    const isDark = luminance(bgHex) < 0.35;
    const textPrimaryHex = rgbToHex(bodyStyle.color) || (isDark ? "#f5f5f5" : "#111111");

    // Scan visible DOM elements (bounded at 650 nodes for <300ms Doherty Threshold!)
    const allNodes = Array.from(document.querySelectorAll("body *")).filter(el => {
      if (!el || (window.isOwn && window.isOwn(el))) return false;
      if (el.id === "sp-root" || (el.closest && el.closest("#sp-root, #sp-3d-toast, #sp-record-btn, #sp-scroll-pinpoint"))) return false;
      const tag = el.tagName.toLowerCase();
      if (tag === "script" || tag === "style" || tag === "noscript" || tag === "meta" || tag === "link") return false;
      return true;
    }).slice(0, 650);

    const colorMap = new Map(); // hex -> { hex, area, roles: Set, count }
    const fontCounts = new Map();
    const fontSizes = new Set();
    const spacingVals = new Map();
    const radiusEntries = [];
    const seenRadii = new Set();
    const shadows = new Map();
    const buttonStyles = [];
    const seenBtnSigs = new Set();
    let cardCss = null;

    const recordColor = (hex, area, role) => {
      if (!hex) return;
      const cur = colorMap.get(hex) || { hex, area: 0, roles: new Set(), count: 0 };
      cur.area += Math.max(1, area);
      cur.count += 1;
      if (role) cur.roles.add(role);
      colorMap.set(hex, cur);
    };

    const recordSpacing = (val) => {
      const n = parseFloat(val);
      if (Number.isFinite(n) && n >= 1 && n <= 128) {
        const key = formatPx(n);
        spacingVals.set(key, (spacingVals.get(key) || 0) + 1);
      }
    };

    let h1Sample = null, h2Sample = null, h3Sample = null, bodySample = null, codeSample = null;
    let heroHeadline = "";

    for (const el of allNodes) {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const cs = window.getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.05) continue;

      const tag = el.tagName.toLowerCase();
      const area = r.width * r.height;
      const bg = rgbToHex(cs.backgroundColor);
      const fg = rgbToHex(cs.color);
      const bc = parseFloat(cs.borderTopWidth) > 0 ? rgbToHex(cs.borderTopColor) : null;

      const isBtn = tag === "button" || el.getAttribute("role") === "button" || (tag === "a" && (bg || parseFloat(cs.borderTopWidth) > 0));
      const isCard = !isBtn && (tag === "article" || (bg && bg !== bgHex && area > 12000 && area < window.innerWidth * window.innerHeight * 0.6));

      if (bg) recordColor(bg, area, isBtn ? "button" : (area > 40000 ? "block" : "badge"));
      if (fg) recordColor(fg, Math.min(area, 4000), saturation(fg) > 0.25 ? "text-accent" : "text");
      if (bc) recordColor(bc, 500, "border");

      // Typography
      const fam = firstFontFamily(cs.fontFamily);
      const fSize = parseFloat(cs.fontSize) || 16;
      fontSizes.add(Math.round(fSize * 10000) / 10000);
      fontCounts.set(fam, (fontCounts.get(fam) || 0) + 1);

      const sampleObj = {
        font: fam,
        size: cs.fontSize || "16px",
        weight: cs.fontWeight || "400",
        lineHeight: cs.lineHeight || "normal",
        letterSpacing: cs.letterSpacing || "normal"
      };
      if (tag === "h1" && !h1Sample) {
        h1Sample = sampleObj;
        heroHeadline = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 90);
      } else if (tag === "h2" && !h2Sample) {
        h2Sample = sampleObj;
      } else if (tag === "h3" && !h3Sample) {
        h3Sample = sampleObj;
      } else if (tag === "p" && !bodySample && (el.innerText || "").trim().length > 20) {
        bodySample = sampleObj;
      } else if ((tag === "code" || tag === "pre") && !codeSample) {
        codeSample = sampleObj;
      }

      // Spacing
      recordSpacing(cs.gap);
      recordSpacing(cs.rowGap);
      recordSpacing(cs.paddingTop);
      recordSpacing(cs.paddingLeft);

      // Border radius
      const brVal = cs.borderTopLeftRadius;
      const brPx = parseFloat(brVal);
      if (Number.isFinite(brPx) && brPx >= 2 && radiusEntries.length < 8) {
        const cleanBr = brPx >= 999 ? "999px" : formatPx(brPx);
        const roleTag = isBtn ? "button" : (isCard ? "card" : "element");
        const key = `${roleTag}:${cleanBr}`;
        if (!seenRadii.has(key)) {
          seenRadii.add(key);
          radiusEntries.push({ token: `radius-${roleTag}`, value: cleanBr, element: roleTag });
        }
      }

      // Box shadows
      if (cs.boxShadow && cs.boxShadow !== "none" && shadows.size < 10) {
        shadows.set(cs.boxShadow, (shadows.get(cs.boxShadow) || 0) + 1);
      }

      // Buttons
      if (isBtn && buttonStyles.length < 6) {
        const bgStr = bg || "transparent";
        const fgStr = fg || textPrimaryHex;
        const radStr = brPx >= 999 ? "999px" : formatPx(brPx || 0);
        const padStr = `${cs.paddingTop} ${cs.paddingLeft}`;
        const borderStr = parseFloat(cs.borderTopWidth) > 0 ? `${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}` : "none";
        const sig = `${bgStr}|${fgStr}|${radStr}|${padStr}`;
        if (!seenBtnSigs.has(sig)) {
          seenBtnSigs.add(sig);
          let kind = "Primary Button";
          if (radStr === "999px") kind = "Pill Button";
          else if (bgStr === "transparent") kind = "Ghost Button";
          else if (buttonStyles.length > 0) kind = "Filled Button";
          buttonStyles.push({
            kind,
            background: bgStr,
            color: fgStr,
            borderRadius: radStr,
            padding: padStr,
            fontSize: cs.fontSize,
            fontWeight: cs.fontWeight,
            border: borderStr
          });
        }
      }

      // Card
      if (isCard && !cardCss) {
        cardCss = {
          background: bg,
          borderRadius: brPx >= 999 ? "999px" : formatPx(brPx || 0),
          padding: cs.paddingTop === cs.paddingLeft ? cs.paddingTop : `${cs.paddingTop} ${cs.paddingLeft}`,
          boxShadow: cs.boxShadow && cs.boxShadow !== "none" ? cs.boxShadow : "none"
        };
      }
    }

    // Fallbacks for typography samples
    const fallbackBody = {
      font: firstFontFamily(bodyStyle.fontFamily),
      size: bodyStyle.fontSize || "16px",
      weight: bodyStyle.fontWeight || "400",
      lineHeight: bodyStyle.lineHeight || "normal",
      letterSpacing: bodyStyle.letterSpacing || "normal"
    };
    bodySample = bodySample || fallbackBody;
    h1Sample = h1Sample || { ...bodySample, size: "40px", weight: "600" };
    h2Sample = h2Sample || { ...h1Sample, size: "28px", weight: "500" };
    h3Sample = h3Sample || { ...h1Sample, size: "18px", weight: "500" };
    codeSample = codeSample || { font: "SFMono-Regular", size: "13px", weight: "400", lineHeight: "1.5", letterSpacing: "normal" };

    const headingFont = h1Sample.font;
    const bodyFont = bodySample.font;
    const headingWebFontNote = isLoadedWebFont(headingFont) ? " (custom web font loaded via @font-face)" : "";

    // Palette analysis
    const sortedColors = Array.from(colorMap.values()).sort((a, b) => b.area - a.area);
    const accentedColors = sortedColors.filter(c => saturation(c.hex) >= 0.28 && c.hex !== bgHex);
    const surfaceColors = sortedColors.filter(c => c.hex !== bgHex && saturation(c.hex) < 0.25 && (isDark ? luminance(c.hex) < 0.35 : luminance(c.hex) > 0.7));
    const mutedTextColors = sortedColors.filter(c => c.hex !== textPrimaryHex && c.hex !== bgHex && saturation(c.hex) < 0.2 && Math.abs(luminance(c.hex) - luminance(bgHex)) > 0.15);

    const primaryAccent = (accentedColors[0] && accentedColors[0].hex) || (isDark ? "#38bdf8" : "#2563eb");
    const secondaryAccent = (accentedColors[1] && accentedColors[1].hex) || primaryAccent;
    const bgSecondary = (surfaceColors[0] && surfaceColors[0].hex) || (isDark ? "#141414" : "#f4f4f5");
    const textSecondary = (mutedTextColors[0] && mutedTextColors[0].hex) || (isDark ? "#999999" : "#666666");
    const borderHex = (sortedColors.find(c => c.roles.has("border"))?.hex) || bgSecondary;

    const topPalette = sortedColors.slice(0, 8).map((c, i) => {
      const role = Array.from(c.roles)[0] || "block";
      const areaBucket = c.area > 50000 ? "large" : (c.area > 8000 ? "medium" : "small");
      const contrast = luminance(c.hex) > 0.42 ? "text-dark" : "text-light";
      return `| ${i + 1} | \`${c.hex}\` | \`--palette-${i + 1}\` | ${role} | ${areaBucket} | ${contrast} |`;
    });

    // Type scale sorted descending
    const sortedSizes = Array.from(fontSizes).sort((a, b) => b - a).slice(0, 10);
    const scaleNames = ["Display", "H1", "H2", "H3", "H4", "Body L", "Body", "Small", "XS", "Caption"];
    const typeScaleRows = sortedSizes.map((sz, i) => {
      const usage = i < 5 ? "headings" : "body / supporting text";
      return `| ${scaleNames[i] || `Step ${i + 1}`} | \`${formatPx(sz)}\` | ${usage} |`;
    });

    // Spacing scale
    const sortedSpacing = Array.from(spacingVals.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const baseUnitNum = sortedSpacing.length ? parseFloat(sortedSpacing[0][0]) : 8;
    const baseUnitStr = formatPx(baseUnitNum);
    const spacingRows = sortedSpacing.map(([val], i) => `| spacing-${i + 1} | \`${val}\` | element |`);

    // Radius scale
    const radiusRows = radiusEntries.length
      ? radiusEntries.map(r => `| ${r.token} | \`${r.value}\` | ${r.element} |`)
      : ["| radius-button | `8px` | button |", "| radius-card | `12px` | card |"];
    const avgRadius = radiusEntries.length
      ? radiusEntries.reduce((s, r) => s + Math.min(24, parseFloat(r.value) || 0), 0) / radiusEntries.length
      : 8;
    const radiusFlavor = avgRadius >= 10 ? "Rounded corners (12px+) creating a friendly, approachable feel" : (avgRadius >= 4 ? "Subtle rounded corners (4–10px) balancing clarity and warmth" : "Crisp architectural corners (0–4px)");

    // Shadows
    const shadowList = Array.from(shadows.keys());
    const shadowRows = shadowList.slice(0, 6).map(sh => {
      const isHigh = /rgba?\([^)]*0\.[4-9]\)/.test(sh) && !sh.includes("inset");
      const level = isHigh ? "High" : "Low";
      const usage = isHigh ? "Modals, floating elements" : "Cards, subtle elevation";
      const trimmed = sh.length > 92 ? sh.slice(0, 89) + "..." : sh;
      return `| ${level} | \`${trimmed}\` | ${usage} |`;
    });

    // Component stylings markdown
    const kindCounts = {};
    const btnBlocks = buttonStyles.map(b => {
      kindCounts[b.kind] = (kindCounts[b.kind] || 0) + 1;
      const title = kindCounts[b.kind] > 1 ? `${b.kind} ${kindCounts[b.kind]}` : b.kind;
      const cls = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^/, "btn-").replace(/^btn-btn-/, "btn-");
      return `### ${title}\n\n\`\`\`css\n.${cls} {\n  background: ${b.background};\n  color: ${b.color};\n  border-radius: ${b.borderRadius};\n  padding: ${b.padding};\n  font-size: ${b.fontSize};\n  font-weight: ${b.fontWeight};\n  border: ${b.border};\n  cursor: pointer;\n}\n\`\`\``;
    });
    if (cardCss) {
      btnBlocks.push(`### Card\n\n\`\`\`css\n.card {\n  background: ${cardCss.background};\n  border-radius: ${cardCss.borderRadius};\n  padding: ${cardCss.padding};\n  box-shadow: ${cardCss.boxShadow};\n}\n\`\`\``);
    }

    // CSS Custom Properties
    const customProps = extractCssCustomProperties();
    const renderVarTable = (list, limit = 25) => {
      if (!list.length) return "_None detected._";
      const rows = list.slice(0, limit).map(([k, v]) => `| \`${k}\` | \`${v.replace(/\|/g, "\\|")}\` |`);
      if (list.length > limit) rows.push(`| ... | *(${list.length - limit} more)* |`);
      return `| Variable | Value |\n|---|---|\n${rows.join("\n")}`;
    };

    const tags = [
      isDark ? "dark" : "light",
      avgRadius >= 8 ? "rounded" : "sharp",
      accentedColors.length ? "accented" : "monochrome",
      codeSample ? "monospace" : null,
      /serif/i.test(bodyFont) ? "serif" : "sans-serif"
    ].filter(Boolean).join(", ");

    const md = `# Design System Inspired by ${siteName}

> Auto-extracted from \`${pageUrl}\` on ${today}

## 1. Visual Theme & Atmosphere

${isDark ? "Refined dark mode with muted tones — cinematic and premium." : "Clean light mode canvas with high-clarity surface contrast."}
${heroHeadline ? `\nThe hero section leads with "${heroHeadline}".\n` : ""}
**Key Characteristics:**
- ${headingFont} as the heading font${headingWebFontNote}
- ${bodyFont} as the body font for all running text
- Heading weight ${h1Sample.weight}, letter-spacing ${h1Sample.letterSpacing}
- ${isDark ? "Dark" : "Light"} background (${bgHex}) as the primary canvas
- Primary accent \`${primaryAccent}\` used for CTAs and brand highlights
- ${shadowList.length} shadow level(s) detected${shadowList.length ? " — layered elevation" : " — flat surface system"}
- ${radiusFlavor}
- Tags: ${tags}

## 2. Color Palette & Roles

### Primary
- **Primary Accent** (\`${primaryAccent}\`) · \`--color-primary\`: Brand color, CTA backgrounds, link text, interactive highlights.
- **Secondary Accent** (\`${secondaryAccent}\`) · \`--color-secondary\`: Secondary brand, hover states, complementary highlights.
- **Background** (\`${bgHex}\`) · \`--color-bg\`: Page background, primary canvas.
- **Background Secondary** (\`${bgSecondary}\`) · \`--color-bg-secondary\`: Cards, surfaces, alternating sections.

### Text
- **Text Primary** (\`${textPrimaryHex}\`) · \`--color-text\`: Headings and body text.
- **Text Secondary** (\`${textSecondary}\`) · \`--color-text-secondary\`: Muted text, captions, placeholders.

### Borders & Surfaces
- **Border** (\`${borderHex}\`) · \`--color-border\`: Dividers, outlines, input borders.

### Full Extracted Palette

| # | Hex | CSS Variable | Role | Area | Contrast |
|---|---|---|---|---|---|
${topPalette.join("\n")}

## 3. Typography Rules

- **Heading Font:** \`${headingFont}\`${isLoadedWebFont(headingFont) ? " (web font)" : ""}
- **Body Font:** \`${bodyFont}\`${isLoadedWebFont(bodyFont) ? " (web font)" : ""}

### Type Hierarchy

| Role | Font | Size | Weight | Line Height | Letter Spacing |
|---|---|---|---|---|---|
| H1 | ${h1Sample.font} | ${h1Sample.size} | ${h1Sample.weight} | ${h1Sample.lineHeight} | ${h1Sample.letterSpacing} |
| H2 | ${h2Sample.font} | ${h2Sample.size} | ${h2Sample.weight} | ${h2Sample.lineHeight} | ${h2Sample.letterSpacing} |
| H3 | ${h3Sample.font} | ${h3Sample.size} | ${h3Sample.weight} | ${h3Sample.lineHeight} | ${h3Sample.letterSpacing} |
| Body | ${bodySample.font} | ${bodySample.size} | ${bodySample.weight} | ${bodySample.lineHeight} | ${bodySample.letterSpacing} |
| Code | ${codeSample.font} | ${codeSample.size} | ${codeSample.weight} | ${codeSample.lineHeight} | ${codeSample.letterSpacing} |

### Type Scale

| Token | Size | Suggested Usage |
|---|---|---|
${typeScaleRows.join("\n")}

## 4. Component Stylings

${btnBlocks.length ? btnBlocks.join("\n\n") : "_No distinct button/card surfaces detected._"}

## 5. Layout Principles

- **Base spacing unit:** \`${baseUnitStr}\` — use multiples (${formatPx(baseUnitNum * 2)}, ${formatPx(baseUnitNum * 3)}, ${formatPx(baseUnitNum * 4)}, etc.)

### Spacing Scale (extracted from real elements)

| Token | Value | Role |
|---|---|---|
${spacingRows.length ? spacingRows.join("\n") : "| spacing-1 | `8px` | element |"}

### Border Radius Scale

| Token | Value | Element |
|---|---|---|
${radiusRows.join("\n")}

## 6. Depth & Elevation

| Level | Shadow | Usage |
|---|---|---|
${shadowRows.length ? shadowRows.join("\n") : "| Flat | `none` | Crisp border-separated surfaces |"}

## 7. Do's and Don'ts

### Do
- Use \`${bgHex}\` as the primary background color
- Use \`${headingFont}\` for all headings and \`${bodyFont}\` for body text
- Use \`${primaryAccent}\` as the single dominant accent/CTA color
- Maintain \`${baseUnitStr}\` as the base spacing unit — all gaps should be multiples
- Keep the overall feel ${isDark ? "dark — use dark surfaces throughout" : "light and airy — keep surfaces high-contrast"}
- ${avgRadius >= 8 ? "Use rounded corners consistently for all interactive elements" : "Keep border radii tight and geometric"}
- Apply the extracted shadow values for elevation instead of generic defaults
- Use weight ${h1Sample.weight} for headings to match the brand's typographic voice

### Don't
- Don't use colors outside the extracted palette without justification
- Don't substitute ${headingFont}/${bodyFont} with generic alternatives
- Don't use irregular spacing — stick to the \`${baseUnitStr}\` grid
- ${isDark ? "Don't introduce bright white surfaces — they break the dark palette" : "Don't introduce heavy dark blocks that clash with the light canvas"}
- Don't add decorative elements not present in the original design — no unprompted badges, ribbons, banners, or ornaments
- Don't invent UI patterns the source site doesn't have

## 8. Responsive Behavior

| Breakpoint | Width | Notes |
|---|---|---|
| Mobile | < 640px | Single column, stack sections, reduce font sizes ~80% |
| Tablet | 640–1024px | 2-column where appropriate, maintain spacing ratios |
| Desktop | 1024–1440px | Full layout as designed |
| Wide | > 1440px | Max-width container, center content |

- Touch targets: minimum 44×44px on mobile
- Maintain \`${baseUnitStr}\` base unit across breakpoints — only scale multipliers

## 9. Agent Prompt Guide

### Quick Color Reference

\`\`\`
Background:  ${bgHex}
Text:        ${textPrimaryHex}
Accent:      ${primaryAccent}
Secondary:   ${secondaryAccent}
Border:      ${borderHex}
\`\`\`

### Example Prompts

1. "Build a hero section with a \`${bgHex}\` background, \`${headingFont}\` heading in \`${textPrimaryHex}\`, and a \`${primaryAccent}\` CTA button."
2. "Create a pricing card using background \`${bgSecondary}\`, border \`${borderHex}\`, \`${bodyFont}\` for text, and ${formatPx(baseUnitNum * 3)} padding."
3. "Design a navigation bar — \`${bgHex}\` background, \`${textPrimaryHex}\` links, \`${primaryAccent}\` for active state."
4. "Build a feature grid with 3 columns, ${formatPx(baseUnitNum * 3)} gap, each card using the card component style."
5. "Create a footer with \`${bgSecondary}\` background, \`${textPrimaryHex}\` text, and ${formatPx(baseUnitNum * 2)} padding."

### Iteration Guide

1. Start with layout structure (sections, grid, spacing)
2. Apply colors from the palette — background first, then text, then accents
3. Set typography — font families, sizes from the type scale, weights
4. Add components — buttons, cards, inputs using the specs above
5. Apply border-radius consistently across all elements
6. Add shadows for depth — use the extracted shadow values, not defaults
7. Check responsive behavior — test mobile and tablet layouts
8. Final pass — verify all colors match, spacing is consistent, fonts are correct

## 10. CSS Custom Properties

> ${customProps.total} custom properties extracted from \`:root\` / \`html\` stylesheets.

### Color Variables

${renderVarTable(customProps.colorVars, 30)}

### Spacing Variables

${renderVarTable(customProps.spacingVars, 20)}

### Typography Variables

${renderVarTable(customProps.typoVars, 20)}

### Other Variables

${renderVarTable(customProps.otherVars, 20)}
`;

    return { markdown: md, siteName, customPropCount: customProps.total, paletteCount: topPalette.length };
  }

  async function exportDesignMarkdown() {
    const res = generateDesignSystemMarkdown();
    const safeName = res.siteName.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 32) || "Site";
    const filename = `${safeName}-DESIGN.md`;

    // 1. Copy to clipboard cleanly (in-viewport textarea + async fallback)
    let copied = false;
    try {
      const ta = document.createElement("textarea");
      ta.value = res.markdown;
      ta.style.cssText = "position:fixed;top:0;left:0;width:2em;height:2em;background:transparent;color:transparent;border:none;outline:none;z-index:2147483647;";
      (document.body || document.documentElement).appendChild(ta);
      ta.focus({ preventScroll: true });
      ta.select();
      copied = document.execCommand("copy");
      ta.remove();
    } catch {}
    if (!copied && navigator.clipboard && navigator.clipboard.writeText) {
      try { await navigator.clipboard.writeText(res.markdown); copied = true; } catch {}
    }

    // 2. Download .md file
    const blob = new Blob([res.markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.style.display = "none";
    (document.body || document.documentElement).appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 12000);

    if (window.showToast) {
      window.showToast(`Saved ${filename} (${res.customPropCount} CSS vars)${copied ? " & copied!" : ""}`);
    }
    return { ok: true, filename, customPropCount: res.customPropCount, copied };
  }

  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg && msg.action === "generateDesignMd") {
        exportDesignMarkdown()
          .then(r => sendResponse(r))
          .catch(err => sendResponse({ ok: false, error: err && err.message ? err.message : String(err) }));
        return true;
      }
      return false;
    });
  }

  SP.designMd = {
    generateDesignSystemMarkdown,
    exportDesignMarkdown
  };
  window.generateDesignSystemMarkdown = generateDesignSystemMarkdown;
  window.exportDesignMarkdown = exportDesignMarkdown;
})();
