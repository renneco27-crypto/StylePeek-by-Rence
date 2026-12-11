/**
 * StylePeek Studio — Full Bi-Directional PPTX-to-HTML Non-Destructive Round-Trip Patcher
 * js/sp_pptx2html.js (Module J.2)
 *
 * Reads modified .pptx files (via PPTX2HTML + PPT_DEV_META Shape.Tags + /ppt/devmode/original_site.html)
 * and builds the enhanced original website .html with surgical CSS + self-contained Modules A-M runtime JS
 * while preserving every existing website <script> and DOM structure untouched.
 */
(function () {
  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;

  function rgbToHex(c) {
    if (!c) return "";
    return "#" + [c.r, c.g, c.b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v || 0))).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();
  }

  function computeOrthoPerspective(pitch, yaw) {
    const tilt = Math.hypot(Number(pitch || 0), Number(yaw || 0));
    if (tilt < 0.15) return Infinity;
    return Math.round(1100 + Math.max(0, 1 - Math.min(1, tilt / 15)) * 12000);
  }

  function compileSurgicalCss(metas) {
    const blocks = ["/* PPT-DevMode 3D & GSAP Studio — StylePeek Surgical CSS Patch */"];
    const mediaGroups = {};

    for (const meta of metas) {
      if (!meta || !meta.domId) continue;
      const sel = `[data-ppt-dom-id="${meta.domId}"]`;
      const base = (meta.states && meta.states.base) || {};
      const decls = [];

      if (meta.curveConfig && meta.curveConfig.gradientEnabled && base.gradientCss) {
        decls.push(`background: ${base.gradientCss} !important`);
      } else if (base.bg && base.bg !== "transparent") {
        decls.push(`background-color: ${base.bg} !important`);
      } else if (base.fill && base.fill !== "transparent") {
        decls.push(`background-color: ${base.fill} !important`);
      }

      if (base.opacity !== undefined && base.opacity !== 1) decls.push(`opacity: ${base.opacity}`);
      if (base.borderRadius > 0) decls.push(`border-radius: ${Number(base.borderRadius)}px`);
      if (base.backdropBlur > 0 || (meta.hoverSockets && meta.hoverSockets.glassmorphism)) {
        const b = base.backdropBlur > 0 ? base.backdropBlur : 14;
        decls.push(`backdrop-filter: blur(${b}px) saturate(140%)`);
        decls.push(`-webkit-backdrop-filter: blur(${b}px) saturate(140%)`);
      }

      const pitch = Number(base.pitch || 0);
      const yaw = Number(base.yaw || 0);
      const roll = Number(base.roll || 0);
      const z = Number(base.z || 0);
      const scX = base.scaleX !== undefined ? base.scaleX : (base.scale !== undefined ? base.scale : 1);
      const scY = base.scaleY !== undefined ? base.scaleY : (base.scale !== undefined ? base.scale : 1);
      if (pitch || yaw || roll || z || scX !== 1 || scY !== 1 || (meta.zStackConfig && meta.zStackConfig.enabled)) {
        const persp = meta.zStackConfig && meta.zStackConfig.orthographicLock
          ? computeOrthoPerspective(pitch, yaw)
          : 1100;
        const pStr = persp === Infinity ? "" : `perspective(${persp}px) `;
        decls.push(`transform: ${pStr}translate3d(0px, 0px, ${z}px) rotateX(${pitch}deg) rotateY(${yaw}deg) rotateZ(${roll}deg) scale(${scX}, ${scY})`);
        decls.push("transform-style: preserve-3d");
        decls.push("will-change: transform");
      }
      if (meta.zStackConfig && meta.zStackConfig.hingeOrigin) {
        decls.push(`transform-origin: ${meta.zStackConfig.hingeOrigin}`);
      }

      if (meta.maskConfig && meta.maskConfig.enabled) {
        if (meta.maskConfig.mode === "eraser") decls.push("mix-blend-mode: destination-out");
        if (meta.maskConfig.mode === "portal") {
          decls.push("overflow: hidden");
          decls.push("clip-path: inset(0 round 12px)");
        }
      }

      if (decls.length > 0) blocks.push(`${sel} {\n  ${decls.join(";\n  ")};\n}`);

      // Hover & OnClick interactive state deltas (Module A.2)
      const hover = meta.states && meta.states.hover;
      if (hover && hover.enabled) {
        const hDecls = ["transition: all 0.28s cubic-bezier(0.22,1,0.36,1)"];
        if (hover.bg) hDecls.push(`background-color: ${hover.bg} !important`);
        if (hover.opacity !== undefined) hDecls.push(`opacity: ${hover.opacity}`);
        if (hover.pitch || hover.yaw || hover.roll || hover.z || hover.scale) {
          hDecls.push(`transform: perspective(1100px) translate3d(0px,0px,${hover.z || 0}px) rotateX(${hover.pitch || 0}deg) rotateY(${hover.yaw || 0}deg) rotateZ(${hover.roll || 0}deg) scale(${hover.scale || 1})`);
        }
        blocks.push(`${sel}:hover {\n  ${hDecls.join(";\n  ")};\n}`);
      }

      const click = meta.states && meta.states.click;
      if (click && click.enabled) {
        const cDecls = ["transition: all 0.24s cubic-bezier(0.22,1,0.36,1)"];
        if (click.bg) cDecls.push(`background-color: ${click.bg} !important`);
        if (click.scale) cDecls.push(`transform: scale(${click.scale})`);
        blocks.push(`${sel}.ppt-state-click {\n  ${cDecls.join(";\n  ")};\n}`);
      }

      if (meta.hoverSockets && meta.hoverSockets.glassmorphism) {
        blocks.push(`${sel}:hover { backdrop-filter: blur(18px) saturate(180%); -webkit-backdrop-filter: blur(18px) saturate(180%); }`);
      }

      // Auto-scoped custom CSS snippets (Module D.2)
      if (Array.isArray(meta.customSnippets)) {
        for (const snip of meta.customSnippets) {
          if (snip && snip.lang === "css" && snip.scopedCode) blocks.push(snip.scopedCode);
        }
      }

      // Responsive Breakpoint overrides (Module A.1)
      if (meta.breakpoints) {
        for (const [bpKey, bpVal] of Object.entries(meta.breakpoints)) {
          if (!bpVal || !bpVal.maxWidth) continue;
          const q = `(max-width: ${bpVal.maxWidth}px)`;
          if (!mediaGroups[q]) mediaGroups[q] = [];
          const rDecls = [];
          if (bpVal.w) rDecls.push(`width: ${bpVal.w}px`);
          if (bpVal.h) rDecls.push(`height: ${bpVal.h}px`);
          if (bpVal.flexDirection) rDecls.push(`flex-direction: ${bpVal.flexDirection}`);
          if (rDecls.length) mediaGroups[q].push(`  ${sel} { ${rDecls.join("; ")}; }`);
        }
      }
    }

    for (const [q, rules] of Object.entries(mediaGroups)) {
      if (rules.length) blocks.push(`@media ${q} {\n${rules.join("\n")}\n}`);
    }
    return blocks.join("\n\n");
  }

  function compileRuntimeScript(metas) {
    const safeJson = JSON.stringify(metas).replace(/<\/script/gi, "<\\/script");
    return `(function(){
  var METAS = ${safeJson};
  function findEl(id){ return document.querySelector('[data-ppt-dom-id="'+id+'"]') || document.getElementById(id); }
  function boot(){
    for (var i=0;i<METAS.length;i++){
      var m = METAS[i], el = findEl(m.domId);
      if (!el) continue;
      if (m.states && m.states.click && m.states.click.enabled){
        (function(n){ n.addEventListener("click", function(){ n.classList.toggle("ppt-state-click"); }); })(el);
      }
      if (m.hoverSockets && m.hoverSockets.magnetic){
        (function(n){
          n.addEventListener("pointermove", function(ev){
            var r = n.getBoundingClientRect();
            var dx = ((ev.clientX - r.left)/Math.max(1,r.width) - 0.5)*18;
            var dy = ((ev.clientY - r.top)/Math.max(1,r.height) - 0.5)*18;
            n.style.transform = "translate3d("+dx.toFixed(1)+"px,"+dy.toFixed(1)+"px,0)";
          });
          n.addEventListener("pointerleave", function(){ n.style.transform = ""; });
        })(el);
      }
      if (m.gifLoop && m.gifLoop.enabled && m.gifLoop.preset){
        var stId = "ppt-sp-gif-kf";
        if (!document.getElementById(stId)){
          var s = document.createElement("style"); s.id = stId;
          s.textContent = "@keyframes ppt-loop-turntable{from{transform:perspective(1100px) rotateY(0deg)}to{transform:perspective(1100px) rotateY(360deg)}}@keyframes ppt-loop-zero-g{0%,100%{transform:translateY(0)}50%{transform:translateY(-14px)}}";
          document.head.appendChild(s);
        }
        el.style.animation = "ppt-loop-" + m.gifLoop.preset + " " + (m.gifLoop.durationSec || 4) + "s ease-in-out infinite";
      }
      if (m.gsapText && m.gsapText.splitMode && m.gsapText.splitMode !== "none" && el.children.length === 0){
        var txt = el.textContent || ""; el.textContent = "";
        for (var c=0;c<txt.length;c++){
          var sp = document.createElement("span"); sp.textContent = txt[c];
          sp.style.display = "inline-block"; sp.style.transitionDelay = (c*22)+"ms";
          el.appendChild(sp);
        }
      }
      if (m.physicsConfig && m.physicsConfig.enabled) el.setAttribute("data-ppt-physics", JSON.stringify(m.physicsConfig));
      if (m.logoReveal && m.logoReveal.enabled) el.setAttribute("data-ppt-logo-reveal", m.logoReveal.mode || "drawsvg");
      if (m.motionBlur && m.motionBlur.intensity > 0) el.setAttribute("data-ppt-motion-blur", String(m.motionBlur.intensity));
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();`;
  }

  async function convertPptxArrayBufferToEnhancedHtml(arrayBuffer, fallbackOriginalHtml = null) {
    if (typeof PPTX2HTML === "undefined" || !PPTX2HTML.loadPresentation) {
      throw new Error("PPTX2HTML engine not loaded");
    }
    const bytes = new Uint8Array(arrayBuffer);
    const pres = PPTX2HTML.loadPresentation(bytes);
    const originalHtml = (pres.devmode && pres.devmode.originalHtml) || fallbackOriginalHtml;

    if (!originalHtml) {
      const rendered = PPTX2HTML.convert(bytes, { mode: "list", player: true });
      return {
        html: rendered.html,
        patchedCount: pres.slides.reduce((n, s) => n + s.elements.length, 0),
        mode: "standalone"
      };
    }

    const parser = new DOMParser();
    const doc = parser.parseFromString(originalHtml, "text/html");
    const metas = [];
    let patchedCount = 0;

    for (const slide of pres.slides || []) {
      for (const el of slide.elements || []) {
        const domId = el.devDomId || (el.devMeta && el.devMeta.domId);
        if (!domId) continue;
        const target = doc.querySelector(`[data-ppt-dom-id="${domId}"]`) || doc.getElementById(domId);
        if (!target) continue;

        const rawMeta = el.devMeta || (SP.pptMeta ? SP.pptMeta.createDefaultPptDevMeta({ domId }) : { domId, states: { base: {} } });
        const meta = JSON.parse(JSON.stringify(rawMeta));
        meta.states = meta.states || { base: {} };
        meta.states.base = meta.states.base || {};

        if (el.fill && el.fill.type === "solid" && el.fill.color) {
          meta.states.base.bg = rgbToHex(el.fill.color);
          if (el.fill.color.a !== undefined && el.fill.color.a < 0.999) {
            meta.states.base.opacity = Math.round(el.fill.color.a * 1000) / 1000;
          }
        }
        if (el.scene3d && (el.scene3d.pitch || el.scene3d.yaw || el.scene3d.roll)) {
          meta.states.base.pitch = el.scene3d.pitch || 0;
          meta.states.base.yaw = el.scene3d.yaw || 0;
          meta.states.base.roll = el.scene3d.roll || 0;
          if (el.sp3d && el.sp3d.z) meta.states.base.z = el.sp3d.z;
        }

        if (el.text && Array.isArray(el.text.paragraphs)) {
          const pptText = el.text.paragraphs.map((p) => (p.runs || []).map((r) => r.text || "").join("")).join("\n").trim();
          if (pptText && target.children.length === 0 && pptText !== (target.textContent || "").trim()) {
            target.textContent = pptText;
          }
        }

        metas.push(meta);
        patchedCount++;
      }
    }

    doc.querySelectorAll("#ppt-devmode-surgical-patch, #ppt-devmode-meta-payload, #ppt-devmode-runtime-js").forEach((n) => n.remove());

    const head = doc.head || doc.documentElement;
    const stylePatch = doc.createElement("style");
    stylePatch.id = "ppt-devmode-surgical-patch";
    stylePatch.textContent = compileSurgicalCss(metas);
    head.appendChild(stylePatch);

    const body = doc.body || doc.documentElement;
    const metaScript = doc.createElement("script");
    metaScript.id = "ppt-devmode-meta-payload";
    metaScript.type = "application/json";
    metaScript.textContent = JSON.stringify(metas);
    body.appendChild(metaScript);

    const runtimeScript = doc.createElement("script");
    runtimeScript.id = "ppt-devmode-runtime-js";
    runtimeScript.textContent = compileRuntimeScript(metas);
    body.appendChild(runtimeScript);

    return {
      html: "<!DOCTYPE html>\n" + doc.documentElement.outerHTML,
      patchedCount,
      mode: "round-trip"
    };
  }

  SP.pptx2html = {
    convertPptxArrayBufferToEnhancedHtml,
    compileSurgicalCss,
    compileRuntimeScript
  };
})();
