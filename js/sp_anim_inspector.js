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

  SP.animInspector = { collectKeyframes, collectWebAnimations, togglePauseAllAnimations, buildAnimationsMarkdown, exportAnimationsMd };
  window.spExportAnimationsMd = exportAnimationsMd;
  window.spTogglePauseAnimations = togglePauseAllAnimations;
})();
