/**
 * StylePeek — One-Click DOM -> Clean React + Tailwind / shadcn/ui Extractor
 * js/sp_react_extractor.js
 *
 * Converts the selected DOM node (or page section) into clean, copyable JSX + Tailwind
 * and downloads a reusable `.md` component specification file.
 */
(function () {
  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;

  const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
  const SKIP_TAGS = new Set(["script", "style", "noscript", "template"]);

  function pxToTw(px, prefix) {
    const n = parseFloat(px);
    if (!Number.isFinite(n) || n === 0) return "";
    const step = Math.round(n / 4);
    if (Math.abs(step * 4 - n) <= 1 && step >= 0 && step <= 24) {
      return `${prefix}-${step}`;
    }
    return `${prefix}-[${Math.round(n)}px]`;
  }

  function computedToTailwind(el) {
    const cs = window.getComputedStyle(el);
    const cls = new Set();

    if (cs.display === "flex") cls.add("flex");
    else if (cs.display === "inline-flex") cls.add("inline-flex");
    else if (cs.display === "grid") cls.add("grid");
    else if (cs.display === "none") cls.add("hidden");

    if (cs.display.includes("flex")) {
      if (cs.flexDirection === "column") cls.add("flex-col");
      if (cs.alignItems === "center") cls.add("items-center");
      else if (cs.alignItems === "flex-start") cls.add("items-start");
      else if (cs.alignItems === "flex-end") cls.add("items-end");
      if (cs.justifyContent === "center") cls.add("justify-center");
      else if (cs.justifyContent === "space-between") cls.add("justify-between");
      else if (cs.justifyContent === "flex-end") cls.add("justify-end");
      if (parseFloat(cs.gap) > 0) cls.add(pxToTw(cs.gap, "gap"));
    }

    const pt = parseFloat(cs.paddingTop), pr = parseFloat(cs.paddingRight), pb = parseFloat(cs.paddingBottom), pl = parseFloat(cs.paddingLeft);
    if (pt > 0 && pt === pr && pt === pb && pt === pl) cls.add(pxToTw(pt, "p"));
    else {
      if (pt > 0 && pt === pb) cls.add(pxToTw(pt, "py"));
      else { if (pt > 0) cls.add(pxToTw(pt, "pt")); if (pb > 0) cls.add(pxToTw(pb, "pb")); }
      if (pl > 0 && pl === pr) cls.add(pxToTw(pl, "px"));
      else { if (pl > 0) cls.add(pxToTw(pl, "pl")); if (pr > 0) cls.add(pxToTw(pr, "pr")); }
    }

    const br = parseFloat(cs.borderTopLeftRadius);
    if (br >= 999) cls.add("rounded-full");
    else if (br >= 16) cls.add("rounded-2xl");
    else if (br >= 12) cls.add("rounded-xl");
    else if (br >= 8) cls.add("rounded-lg");
    else if (br >= 4) cls.add("rounded");

    const fs = parseFloat(cs.fontSize);
    if (fs >= 36) cls.add("text-4xl");
    else if (fs >= 30) cls.add("text-3xl");
    else if (fs >= 24) cls.add("text-2xl");
    else if (fs >= 20) cls.add("text-xl");
    else if (fs >= 18) cls.add("text-lg");
    else if (fs >= 16) cls.add("text-base");
    else if (fs >= 14) cls.add("text-sm");
    else if (fs >= 12) cls.add("text-xs");

    const fw = parseInt(cs.fontWeight, 10);
    if (fw >= 800) cls.add("font-extrabold");
    else if (fw >= 700) cls.add("font-bold");
    else if (fw >= 600) cls.add("font-semibold");
    else if (fw >= 500) cls.add("font-medium");

    if (cs.textAlign === "center") cls.add("text-center");
    else if (cs.textAlign === "right") cls.add("text-right");

    const bg = cs.backgroundColor;
    if (bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent") {
      const hex = window.rgbToHex ? window.rgbToHex(bg) : bg;
      if (hex) cls.add(`bg-[${hex}]`);
    }
    const col = cs.color;
    if (col) {
      const hex = window.rgbToHex ? window.rgbToHex(col) : col;
      if (hex) cls.add(`text-[${hex}]`);
    }

    if (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none") {
      cls.add("border");
    }

    return Array.from(cls).filter(Boolean).join(" ");
  }

  function nodeToJsx(node, depth = 2) {
    const pad = "  ".repeat(depth);
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = node.textContent.replace(/\s+/g, " ").trim();
      return txt ? `${pad}${txt}` : "";
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const tag = node.tagName.toLowerCase();
    if (SKIP_TAGS.has(tag)) return "";
    if (window.isOwn && window.isOwn(node)) return "";

    const tw = computedToTailwind(node);
    const attrs = [];
    if (tw) attrs.push(`className="${tw}"`);

    for (const attr of Array.from(node.attributes)) {
      const name = attr.name.toLowerCase();
      if (["class", "style", "id", "data-sp-ui"].includes(name) || name.startsWith("on")) continue;
      if (name === "for") attrs.push(`htmlFor="${attr.value}"`);
      else if (name === "src" || name === "href" || name === "alt" || name === "type" || name === "placeholder" || name === "role") {
        attrs.push(`${name}="${attr.value.replace(/"/g, "&quot;")}"`);
      }
    }

    const attrStr = attrs.length ? " " + attrs.join(" ") : "";
    if (VOID_TAGS.has(tag)) {
      return `${pad}<${tag}${attrStr} />`;
    }
    if (tag === "svg") {
      return `${pad}{/* inline SVG icon */}\n${pad}<svg${attrStr} viewBox="${node.getAttribute("viewBox") || "0 0 24 24"}">...</svg>`;
    }

    const children = Array.from(node.childNodes)
      .map((c) => nodeToJsx(c, depth + 1))
      .filter(Boolean);

    if (children.length === 0) return `${pad}<${tag}${attrStr} />`;
    if (children.length === 1 && !children[0].includes("\n") && children[0].trim().length < 60) {
      return `${pad}<${tag}${attrStr}>${children[0].trim()}</${tag}>`;
    }
    return `${pad}<${tag}${attrStr}>\n${children.join("\n")}\n${pad}</${tag}>`;
  }

  function extractComponentMarkdown(targetEl) {
    const el = targetEl || (SP.state && SP.state.selectedEl) || document.querySelector("main") || document.body.firstElementChild || document.body;
    const jsx = nodeToJsx(el, 2);
    const compName = "ExtractedSection";
    const md = [
      `# ${compName} (React + Tailwind JSX)`,
      "",
      `> Extracted from \`${location.href}\` on ${new Date().toISOString().slice(0, 10)}`,
      "",
      "## Component Code",
      "",
      "```tsx",
      `export function ${compName}() {`,
      "  return (",
      jsx,
      "  );",
      "}",
      "```",
      "",
      "## Notes",
      "- Dead/default computed styles were stripped automatically.",
      "- Replace arbitrary color tokens (`bg-[#...]`, `text-[#...]`) with your `DESIGN.md` semantic theme variables.",
      "- Convert repeated sibling cards into a `.map()` array component."
    ].join("\n");
    return { md, jsx, compName };
  }

  function downloadFile(content, filename, mime = "text/markdown") {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2500);
  }

  function exportReactTailwindMd(targetEl) {
    const { md, jsx } = extractComponentMarkdown(targetEl);
    try { navigator.clipboard.writeText(jsx); } catch {}
    downloadFile(md, "COMPONENT_REACT_TAILWIND.md");
    if (window.showToast) window.showToast("Exported COMPONENT_REACT_TAILWIND.md & copied JSX!");
    return { md, jsx };
  }

  SP.reactExtractor = { extractComponentMarkdown, exportReactTailwindMd };
  window.spExportReactTailwindMd = exportReactTailwindMd;
})();
