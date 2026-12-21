/**
 * StylePeek — Live CSS / WAAPI / GSAP Animation Inspector & Reusable Markdown Exporter
 * js/sp_anim_inspector.js
 */
(function () {
  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;

  let isPaused = false;

  function collectKeyframes() {
    const frames = [];
    for (const sheet of Array.from(document.styleSheets)) {
      let rules;
      try { rules = sheet.cssRules || sheet.rules; } catch { continue; }
      if (!rules) continue;
      for (const rule of Array.from(rules)) {
        if (rule.type === CSSRule.KEYFRAMES_RULE) {
          frames.push({ name: rule.name, cssText: rule.cssText });
        }
      }
    }
    return frames;
  }

  function collectWebAnimations() {
    const list = [];
    if (typeof document.getAnimations !== "function") return list;
    for (const anim of document.getAnimations({ subtree: true })) {
      try {
        const eff = anim.effect;
        const timing = eff?.getTiming ? eff.getTiming() : {};
        const target = eff?.target;
        const selector = target && window.getElementSelector ? window.getElementSelector(target) : (target?.tagName?.toLowerCase() || "element");
        list.push({
          id: anim.animationName || anim.id || "waapi-anim",
          selector,
          duration: timing.duration || 0,
          delay: timing.delay || 0,
          easing: timing.easing || "linear",
          iterations: timing.iterations === Infinity ? "infinite" : (timing.iterations || 1),
          keyframes: eff?.getKeyframes ? eff.getKeyframes().slice(0, 6) : []
        });
      } catch {}
    }
    return list;
  }

  function collectGsapSummary() {
    const g = window.gsap;
    if (!g || !g.globalTimeline) return null;
    try {
      const children = g.globalTimeline.getChildren(true, true, true) || [];
      return children.slice(0, 40).map((tw) => ({
        duration: typeof tw.duration === "function" ? Number(tw.duration().toFixed(2)) : 0,
        delay: typeof tw.delay === "function" ? Number(tw.delay().toFixed(2)) : 0,
        ease: tw.vars?.ease ? String(tw.vars.ease) : "power1.out",
        targets: Array.isArray(tw._targets)
          ? tw._targets.slice(0, 3).map((t) => (t?.tagName ? `${t.tagName.toLowerCase()}${t.id ? "#" + t.id : ""}` : "obj"))
          : [],
        scrollTrigger: Boolean(tw.scrollTrigger)
      }));
    } catch {
      return null;
    }
  }

  function togglePauseAllAnimations() {
    isPaused = !isPaused;
    if (typeof document.getAnimations === "function") {
      for (const a of document.getAnimations({ subtree: true })) {
        try { isPaused ? a.pause() : a.play(); } catch {}
      }
    }
    if (window.gsap && window.gsap.globalTimeline) {
      try { isPaused ? window.gsap.globalTimeline.pause() : window.gsap.globalTimeline.resume(); } catch {}
    }
    if (window.showToast) window.showToast(isPaused ? "All animations paused" : "Animations resumed");
    return isPaused;
  }

  function buildAnimationsMarkdown() {
    const keyframes = collectKeyframes();
    const waapi = collectWebAnimations();
    const gsapList = collectGsapSummary();

    const lines = [
      `# Reusable Animations & Motion Spec`,
      "",
      `> Extracted from \`${location.href}\` on ${new Date().toISOString().slice(0, 10)}`,
      `- **CSS @keyframes found:** ${keyframes.length}`,
      `- **Active Web Animations (WAAPI):** ${waapi.length}`,
      `- **GSAP Tweens detected:** ${gsapList ? gsapList.length : 0}`,
      ""
    ];

    if (keyframes.length > 0) {
      lines.push("## 1. CSS `@keyframes`");
      lines.push("```css");
      for (const kf of keyframes.slice(0, 30)) {
        lines.push(kf.cssText);
        lines.push("");
      }
      lines.push("```", "");
    }

    if (waapi.length > 0) {
      lines.push("## 2. Active Web Animations & Cubic-Bezier Timing");
      lines.push("| Animation | Selector | Duration | Delay | Easing | Iterations |");
      lines.push("|---|---|---|---|---|---|");
      for (const a of waapi.slice(0, 35)) {
        lines.push(`| \`${a.id}\` | \`${a.selector}\` | ${a.duration}ms | ${a.delay}ms | \`${a.easing}\` | ${a.iterations} |`);
      }
      lines.push("");
    }

    if (gsapList && gsapList.length > 0) {
      lines.push("## 3. Reusable GSAP Timeline Recipe");
      lines.push("```js");
      lines.push(`import gsap from "gsap";`);
      lines.push(`const tl = gsap.timeline({ defaults: { ease: "${gsapList[0].ease}" } });`);
      for (const tw of gsapList.slice(0, 20)) {
        const tgt = tw.targets.join(", ") || ".target";
        lines.push(`// duration: ${tw.duration}s, delay: ${tw.delay}s${tw.scrollTrigger ? " [ScrollTrigger]" : ""}`);
        lines.push(`tl.to("${tgt}", { duration: ${tw.duration}, ease: "${tw.ease}" }, "+=${tw.delay}");`);
      }
      lines.push("```", "");
    }

    if (keyframes.length === 0 && waapi.length === 0 && (!gsapList || gsapList.length === 0)) {
      lines.push("## No active CSS/WAAPI/GSAP animations detected on this frame.");
      lines.push("Scroll or trigger hover states, then export again.");
    }

    return lines.join("\n");
  }

  function exportAnimationsMd() {
    const md = buildAnimationsMarkdown();
    const blob = new Blob([md], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ANIMATIONS_REUSABLE.md";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2500);
    if (window.showToast) window.showToast("Exported ANIMATIONS_REUSABLE.md!");
    return md;
  }

  function isInViewport(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.closest("#sp-root, [data-sp-ui='true']")) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return false;
    return r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth;
  }

  function buildVisibleAnimationsMarkdown() {
    const allKeyframes = collectKeyframes();
    const kfMap = new Map(allKeyframes.map((k) => [k.name, k.cssText]));
    const waapiByTarget = new Map();
    if (typeof document.getAnimations === "function") {
      for (const anim of document.getAnimations({ subtree: true })) {
        try {
          const target = anim.effect?.target;
          if (!target || !isInViewport(target)) continue;
          if (!waapiByTarget.has(target)) waapiByTarget.set(target, []);
          const t = anim.effect.getTiming ? anim.effect.getTiming() : {};
          waapiByTarget.get(target).push({
            name: anim.animationName || anim.id || "waapi",
            duration: t.duration || 0,
            delay: t.delay || 0,
            easing: t.easing || "linear",
            iterations: t.iterations === Infinity ? "infinite" : (t.iterations || 1),
            keyframes: anim.effect.getKeyframes ? anim.effect.getKeyframes().slice(0, 6) : []
          });
        } catch {}
      }
    }

    const isolated = [];
    const usedKeyframeNames = new Set();
    const seenEls = new Set();

    const addEl = (el, kind, detail, cssRuleNames = []) => {
      if (seenEls.has(el)) return;
      seenEls.add(el);
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const sel = window.getElementSelector ? window.getElementSelector(el) : (el.tagName.toLowerCase() + (el.id ? `#${el.id}` : ""));
      cssRuleNames.forEach((n) => { if (kfMap.has(n)) usedKeyframeNames.add(n); });
      const rawHtml = (el.outerHTML || "").replace(/\s+/g, " ").trim();
      isolated.push({
        selector: sel,
        tag: el.tagName.toLowerCase(),
        kind,
        detail,
        rect: `${Math.round(r.left)},${Math.round(r.top)} (${Math.round(r.width)}×${Math.round(r.height)}px)`,
        animationCss: cs.animation && !cs.animation.startsWith("none") ? cs.animation : "",
        transitionCss: cs.transition && cs.transition !== "all 0s ease 0s" && !/^all 0s/.test(cs.transition) ? cs.transition : "",
        transformCss: cs.transform && cs.transform !== "none" ? cs.transform : "",
        html: rawHtml.length > 900 ? rawHtml.slice(0, 900) + " ...<!-- truncated -->" : rawHtml,
        waapi: waapiByTarget.get(el) || []
      });
    };

    // 1. Elements with active Web Animations in viewport
    for (const [el, list] of waapiByTarget.entries()) {
      const names = list.map((a) => a.name).filter(Boolean);
      addEl(el, "WAAPI / CSS Keyframe", list.map((a) => `${a.name} (${a.duration}ms, ${a.easing})`).join("; "), names);
    }

    // 2. Visible DOM elements with CSS animations, transitions, SVG SMIL, Lottie/Rive, or Video
    for (const el of document.querySelectorAll("*")) {
      if (isolated.length >= 40) break;
      if (!isInViewport(el) || seenEls.has(el)) continue;
      const tag = el.tagName.toLowerCase();
      if (tag === "lottie-player" || tag === "dotlottie-player" || el.hasAttribute("data-lottie")) {
        addEl(el, "Lottie Player", `src=${el.getAttribute("src") || el.getAttribute("data-src") || "inline"}`);
        continue;
      }
      if (tag === "video" && !el.paused) {
        addEl(el, "Playing Video", `src=${el.currentSrc || el.getAttribute("src") || "embedded"}`);
        continue;
      }
      if (tag === "svg" && el.querySelector("animate, animateTransform, animateMotion")) {
        addEl(el, "SVG SMIL Animation", `${el.querySelectorAll("animate, animateTransform, animateMotion").length} SMIL node(s)`);
        continue;
      }
      const cs = getComputedStyle(el);
      if (cs.animationName && cs.animationName !== "none") {
        const names = cs.animationName.split(",").map((s) => s.trim()).filter((s) => s && s !== "none");
        addEl(el, "CSS @keyframes", `${cs.animationName} (${cs.animationDuration}, ${cs.animationTimingFunction})`, names);
      } else if (cs.transitionDuration && cs.transitionDuration.split(",").some((d) => parseFloat(d) > 0) && /transform|opacity|filter|clip-path|background|scale|translate/i.test(cs.transitionProperty || "")) {
        addEl(el, "CSS Transition", `${cs.transitionProperty} (${cs.transitionDuration}, ${cs.transitionTimingFunction})`);
      }
    }

    const lines = [
      `# Isolated On-Screen Animations`,
      ``,
      `> Captured from \`${location.href}\` on ${new Date().toISOString()}`,
      `- **Viewport:** \`${window.innerWidth}×${window.innerHeight}px\` (Scroll Y: \`${Math.round(window.scrollY)}px\`)`,
      `- **Visible Animated Elements Isolated:** ${isolated.length}`,
      `- **Matching \`@keyframes\` Rules Extracted:** ${usedKeyframeNames.size}`,
      ``
    ];

    if (isolated.length === 0) {
      lines.push(`## No Animated Elements Currently Visible in Viewport`);
      lines.push(`Scroll until the animated section is visible on screen, then click **Isolate On-Screen Animations (.md)** again.`);
      return { md: lines.join("\n"), count: 0 };
    }

    lines.push(`## 1. On-Screen Animated Elements Overview`, ``);
    lines.push(`| # | Selector | Type | Screen Rect | Timing / Details |`);
    lines.push(`| :--- | :--- | :--- | :--- | :--- |`);
    isolated.forEach((item, idx) => {
      lines.push(`| ${idx + 1} | \`${item.selector}\` | ${item.kind} | \`${item.rect}\` | ${item.detail} |`);
    });
    lines.push(``);

    if (usedKeyframeNames.size > 0) {
      lines.push(`## 2. Isolated CSS \`@keyframes\` (Only Used On-Screen)`, ``, "```css");
      for (const name of usedKeyframeNames) {
        lines.push(kfMap.get(name), "");
      }
      lines.push("```", ``);
    }

    lines.push(`## 3. Isolated Element Snippets & Motion Rules`, ``);
    isolated.forEach((item, idx) => {
      lines.push(`### ${idx + 1}. \`${item.selector}\` (${item.kind})`);
      lines.push(`- **Screen Position:** \`${item.rect}\``);
      if (item.animationCss) lines.push(`- **CSS \`animation\`:** \`${item.animationCss}\``);
      if (item.transitionCss) lines.push(`- **CSS \`transition\`:** \`${item.transitionCss}\``);
      if (item.transformCss) lines.push(`- **Current \`transform\`:** \`${item.transformCss}\``);
      if (item.waapi.length) {
        lines.push(`- **Web Animations API:** \`${JSON.stringify(item.waapi[0].keyframes)}\``);
      }
      lines.push(``, "```html", item.html, "```", ``);
    });

    return { md: lines.join("\n"), count: isolated.length };
  }

  SP.animInspector = { collectKeyframes, collectWebAnimations, togglePauseAllAnimations, buildAnimationsMarkdown, buildVisibleAnimationsMarkdown, exportAnimationsMd };
  window.spExportAnimationsMd = exportAnimationsMd;
  window.spBuildVisibleAnimationsMd = buildVisibleAnimationsMarkdown;
  window.spTogglePauseAnimations = togglePauseAllAnimations;
})();
