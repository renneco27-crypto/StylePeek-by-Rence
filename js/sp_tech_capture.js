/**
 * StylePeek Studio — Tech Stack Detector & Full-Page Viewport Capture
 * js/sp_tech_capture.js
 */

(function () {
  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;
  const state = SP.state;

  /* ══════════════════════════════════════════════════════════
     Website TechStack Detector
     ══════════════════════════════════════════════════════════ */
  function detectPageJsGlobals(techCatalog) {
    try {
      const results = {};
      const allGlobals = [];
      for (const [, catData] of Object.entries(techCatalog || {})) {
        for (const tech of catData.technologies || []) {
          if (tech.patterns && tech.patterns.js) {
            const jsVars = Array.isArray(tech.patterns.js) ? tech.patterns.js : [tech.patterns.js];
            for (const g of jsVars) {
              allGlobals.push({ tech: tech.name, prop: g });
            }
          }
        }
      }

      // 1. Direct window checks
      for (const { tech, prop } of allGlobals) {
        try {
          const parts = prop.split('.');
          let val = window;
          for (const p of parts) {
            val = val?.[p];
          }
          if (val !== undefined && val !== null && val !== false) {
            results[tech] = true;
          }
        } catch {}
      }

      // 2. Scan existing script tag texts and identifiers safely without executing code
      const scripts = Array.from(document.querySelectorAll("script"));
      const scriptText = scripts.map(s => (s.textContent || "").slice(0, 1000)).join(" ");
      for (const { tech, prop } of allGlobals) {
        if (!results[tech]) {
          const simpleProp = prop.replace(/\./g, "[._]");
          try {
            if (new RegExp(`\\b${simpleProp}\\b`, "i").test(scriptText)) {
              results[tech] = true;
            }
          } catch {}
        }
      }

      return results;
    } catch {
      return {};
    }
  }

  function detectTechnologiesOnPage(responseHeaders = {}) {
    const TECH_CATALOG =
      (typeof technologies !== "undefined" ? technologies : null) ||
      (typeof window !== "undefined" && window.technologies ? window.technologies : null);
    if (!TECH_CATALOG) {
      return { success: false, grouped: {}, technologies: [], count: 0 };
    }

    const jsGlobalHits = detectPageJsGlobals(TECH_CATALOG);
    const scripts = Array.from(document.querySelectorAll("script[src]"));
    const links = Array.from(document.querySelectorAll('link[rel="stylesheet"], link[href]'));
    const metas = Array.from(document.querySelectorAll("meta"));
    const cookies = document.cookie || "";
    const detectedTechs = [];
    const grouped = {};

    function checkPatterns(tech) {
      if (!tech || !tech.patterns) return false;
      const checks = [];

      if (tech.patterns.js) {
        const jsVars = Array.isArray(tech.patterns.js) ? tech.patterns.js : [tech.patterns.js];
        checks.push(
          Boolean(jsGlobalHits[tech.name]) ||
            jsVars.some(varName => typeof window[varName] !== "undefined")
        );
      }

      if (tech.patterns.dom) {
        try {
          checks.push(document.querySelector(tech.patterns.dom) !== null);
        } catch {
          checks.push(false);
        }
      }

      if (tech.patterns.script) {
        checks.push(scripts.some(script => tech.patterns.script.test(script.src)));
      }

      if (tech.patterns.css) {
        checks.push(links.some(link => tech.patterns.css.test(link.href)));
      }

      if (tech.patterns.meta) {
        checks.push(
          metas.some(meta => {
            const nameMatch =
              !tech.patterns.meta.name ||
              meta.getAttribute("name") === tech.patterns.meta.name ||
              meta.getAttribute("property") === tech.patterns.meta.name;
            const contentMatch =
              !tech.patterns.meta.content ||
              (meta.getAttribute("content") &&
                tech.patterns.meta.content.test(meta.getAttribute("content")));
            return nameMatch && contentMatch;
          })
        );
      }

      if (tech.patterns.cookie) {
        checks.push(cookies.includes(tech.patterns.cookie));
      }

      return checks.some(c => c === true);
    }

    for (const [categoryKey, categoryData] of Object.entries(TECH_CATALOG)) {
      const catLabel = `${categoryData.icon || "🔧"} ${categoryData.name || categoryKey}`;
      for (const tech of categoryData.technologies || []) {
        if (checkPatterns(tech)) {
          const item = {
            name: tech.name,
            icon: tech.icon || categoryData.icon || "⚡",
            category: categoryKey,
            categoryName: catLabel,
            color: "#38bdf8",
            description: categoryData.name || categoryKey
          };
          detectedTechs.push(item);
          if (!grouped[catLabel]) grouped[catLabel] = [];
          grouped[catLabel].push(item);
        }
      }
    }

    const headerRules = [
      { header: "cf-ray", name: "Cloudflare", icon: "☁️", cat: "☁️ Hosting & CDN" },
      { header: "x-vercel-id", name: "Vercel", icon: "▲", cat: "☁️ Hosting & CDN" },
      { header: "x-nf-request-id", name: "Netlify", icon: "🌐", cat: "☁️ Hosting & CDN" },
      { header: "x-powered-by", regex: /next\.js/i, name: "Next.js", icon: "▲", cat: "⚛️ Frontend Frameworks & Libraries" },
      { header: "x-powered-by", regex: /express/i, name: "Express.js", icon: "🚂", cat: "🔧 Other Tools & Libraries" },
      { header: "server", regex: /cloudflare/i, name: "Cloudflare", icon: "☁️", cat: "☁️ Hosting & CDN" },
      { header: "server", regex: /nginx/i, name: "Nginx", icon: "🟩", cat: "☁️ Hosting & CDN" }
    ];
    for (const hr of headerRules) {
      const val = responseHeaders && responseHeaders[hr.header];
      if (val && (!hr.regex || hr.regex.test(val))) {
        if (!detectedTechs.some(t => t.name === hr.name)) {
          const item = {
            name: hr.name,
            icon: hr.icon,
            category: "hosting",
            categoryName: hr.cat,
            color: "#38bdf8",
            description: `Detected via HTTP header (${hr.header})`
          };
          detectedTechs.push(item);
          if (!grouped[hr.cat]) grouped[hr.cat] = [];
          grouped[hr.cat].push(item);
        }
      }
    }

    return {
      success: true,
      grouped,
      technologies: detectedTechs,
      count: detectedTechs.length,
      url: window.location.href,
      hostname: window.location.hostname || "local-file"
    };
  }

  /* ══════════════════════════════════════════════════════════
     Full-Page Site Auto-Scroll Capture & Download (Full Frontend Code)
     ══════════════════════════════════════════════════════════ */
  const AD_SCRIPT_OR_FRAME_RE = /(googlesyndication\.com|doubleclick\.net|googleadservices\.com|pagead|adsbygoogle|adservice\.google|taboola\.com|outbrain\.com)/i;

  function isStylePeekOrAdScript(scriptEl) {
    if (!scriptEl) return true;
    const id = (scriptEl.id || "").toLowerCase();
    if (id.startsWith("sp-") && id !== "sp-state-data" && id !== "sp-offline-runtime") return true;
    const src = (scriptEl.getAttribute("src") || "").trim();
    if (src.startsWith("chrome-extension://") || src.startsWith("moz-extension://")) return true;
    if (src && AD_SCRIPT_OR_FRAME_RE.test(src)) return true;
    return false;
  }

  async function captureVisibleViewport(options = {}) {
    const keepScripts = options.keepScripts !== false;
    const doAutoScroll = options.autoScroll !== false;
    if (window.showToast) window.showToast("Capturing full frontend HTML, CSS, 3D & scripts...");

    try {
      const origScrollX = window.scrollX || window.pageXOffset || 0;
      const origScrollY = window.scrollY || window.pageYOffset || 0;

      // 1. Auto-scroll down website panel and window to trigger lazy images/chunks
      if (doAutoScroll) {
        try {
          const promoteLazy = () => {
            document.querySelectorAll("img, [data-src], [data-lazy-src], [data-original], [data-lazy], [data-bg], [data-bg-url]").forEach(el => {
              if (el.tagName === "IMG" && el.loading === "lazy") el.loading = "eager";
              const lazySrc = el.getAttribute("data-src") || el.getAttribute("data-lazy-src") || el.getAttribute("data-original") || el.getAttribute("data-lazy");
              if (lazySrc && el.tagName === "IMG" && (!el.src || el.src.startsWith("data:image/svg") || el.src.startsWith("data:image/gif"))) {
                el.src = lazySrc;
              }
              const bgSrc = el.getAttribute("data-bg") || el.getAttribute("data-bg-url");
              if (bgSrc && !el.style.backgroundImage) {
                el.style.backgroundImage = `url("${bgSrc}")`;
              }
            });
          };
          promoteLazy();

          const candidates = Array.from(document.querySelectorAll("main, [role='main'], [class*='deck'], [class*='slide'], [class*='panel'], [class*='content'], article, section, div"));
          let scrollablePanel = null;
          let maxScrollHeight = 0;
          for (const el of candidates) {
            if (el.clientHeight > 150 && el.scrollHeight > el.clientHeight + 60) {
              const cs = window.getComputedStyle(el);
              const oy = cs.overflowY || cs.overflow;
              if (oy === "auto" || oy === "scroll" || oy === "overlay") {
                if (el.scrollHeight > maxScrollHeight) {
                  maxScrollHeight = el.scrollHeight;
                  scrollablePanel = el;
                }
              }
            }
          }

          if (scrollablePanel) {
            const pOrigY = scrollablePanel.scrollTop;
            const pTotal = scrollablePanel.scrollHeight;
            const step = Math.max(250, Math.floor(scrollablePanel.clientHeight * 0.65));
            for (let pos = 0; pos <= pTotal; pos += step) {
              scrollablePanel.scrollTop = pos;
              promoteLazy();
              await new Promise(r => setTimeout(r, 65));
            }
            scrollablePanel.scrollTop = pTotal;
            promoteLazy();
            await new Promise(r => setTimeout(r, 120));
            scrollablePanel.scrollTop = pOrigY;
            await new Promise(r => setTimeout(r, 80));
          }

          const scrollHeight = Math.max(
            document.body ? document.body.scrollHeight : 0,
            document.documentElement ? document.documentElement.scrollHeight : 0,
            window.innerHeight
          );
          if (scrollHeight > window.innerHeight + 60) {
            const step = Math.max(280, Math.floor(window.innerHeight * 0.65));
            for (let pos = 0; pos <= scrollHeight; pos += step) {
              window.scrollTo({ top: pos, behavior: "instant" });
              promoteLazy();
              await new Promise(r => setTimeout(r, 65));
            }
            window.scrollTo({ top: scrollHeight, behavior: "instant" });
            promoteLazy();
            await new Promise(r => setTimeout(r, 120));
            // Return cleanly to top (0, 0) so scroll-driven hero animations & clip-path/opacity reset!
            window.scrollTo({ left: 0, top: 0, behavior: "instant" });
            window.dispatchEvent(new Event("scroll"));
            await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 280))));
          }
        } catch (e) {}
      }

      // 2. Hide extension overlays before cloning
      const toast = document.getElementById("sp-toast");
      const selectBox = document.getElementById("sp-select-box");
      const hoverBox = document.getElementById("sp-hover-box");
      const hoverLbl = document.getElementById("sp-hover-label");
      if (toast) toast.classList.remove("sp-show");
      if (selectBox) selectBox.style.display = "none";
      if (hoverBox) hoverBox.style.display = "none";
      if (hoverLbl) hoverLbl.style.display = "none";

      // 2a. Auto-dismiss or revert any blocking popup covering >10% of the viewport (<90% visible)
      if (SP.occlusionGuard && typeof SP.occlusionGuard.recoverFromViewportOcclusion === "function") {
        try {
          const cpMgr = new SP.occlusionGuard.CheckpointManager();
          cpMgr.captureCheckpoint();
          await SP.occlusionGuard.recoverFromViewportOcclusion(cpMgr, SP.occlusionGuard.normalizeUrl(window.location.href));
        } catch {}
      }

      // 2b. Trigger synchronous rAF WebGL/2D canvas snapshot in MAIN world (where preserveDrawingBuffer: true was forced)
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 420);
        window.addEventListener("__stylepeek_canvases_ready", () => {
          clearTimeout(timer);
          resolve();
        }, { once: true });
        window.dispatchEvent(new CustomEvent("__stylepeek_snapshot_canvases"));
      });

      const liveCanvases = Array.from(document.querySelectorAll("canvas"));
      const canvasSnapshots = liveCanvases.map((cv) => {
        try {
          const mainSnap = cv.getAttribute("data-stylepeek-canvas-snapshot");
          cv.removeAttribute("data-stylepeek-canvas-snapshot");
          if (mainSnap && mainSnap.length > 200) return mainSnap;
          if (cv.width > 0 && cv.height > 0) {
            const url = cv.toDataURL("image/png");
            if (url && url.length > 200) return url;
          }
        } catch {}
        return null;
      });
      const liveShadowHosts = Array.from(document.querySelectorAll("*")).filter((el) => el.shadowRoot || el.__stylepeekShadowRoot);
      const shadowMarkAttr = "data-sp-shadow-idx";
      liveShadowHosts.forEach((el, i) => {
        try { el.setAttribute(shadowMarkAttr, String(i)); } catch {}
      });

      // 2c. Capture live Web Animations API (WAAPI) loops (e.g. Framer Ticker/Marquee, floating/spinning/pulsing micro-interactions)
      //     into pure CSS @keyframes so they animate even offline or before JS hydration!
      const waapiCssRules = [];
      const waapiMarkedEls = [];
      try {
        if (typeof document.getAnimations === "function") {
          const anims = document.getAnimations();
          let waIdx = 0;
          for (const anim of anims) {
            try {
              if (!anim || anim.playState === "finished" || anim.playState === "idle") continue;
              const eff = anim.effect;
              if (!eff || !eff.target || eff.target.nodeType !== 1) continue;
              const el = eff.target;
              if (el.closest && el.closest("#sp-root")) continue;
              const timing = eff.getTiming ? eff.getTiming() : {};
              const dur = Number(timing.duration) || 0;
              const iters = timing.iterations;
              // Capture continuous/looping WAAPI animations (marquees, tickers, spinners, ambient motion)
              if (dur <= 0 || (iters !== Infinity && iters < 2)) continue;
              const kfs = eff.getKeyframes ? eff.getKeyframes() : [];
              if (!kfs || kfs.length < 2) continue;

              const animName = `sp-wa-${++waIdx}`;
              const frameLines = [];
              kfs.forEach((kf, kIdx) => {
                const off = typeof kf.computedOffset === "number"
                  ? kf.computedOffset
                  : (typeof kf.offset === "number" ? kf.offset : (kIdx / (kfs.length - 1)));
                const pct = `${Math.round(off * 10000) / 100}%`;
                const decls = [];
                for (const [prop, val] of Object.entries(kf)) {
                  if (prop === "offset" || prop === "computedOffset" || prop === "easing" || prop === "composite" || val === undefined || val === null || val === "") continue;
                  const cssProp = prop.replace(/[A-Z]/g, m => "-" + m.toLowerCase());
                  decls.push(`${cssProp}:${val}`);
                }
                if (decls.length > 0) frameLines.push(`${pct}{${decls.join(";")}}`);
              });
              if (frameLines.length >= 2) {
                el.setAttribute("data-sp-waapi-id", animName);
                waapiMarkedEls.push(el);
                const iterStr = iters === Infinity ? "infinite" : String(iters);
                const dirStr = timing.direction || "normal";
                const easeStr = timing.easing || "linear";
                const delayStr = Number(timing.delay) ? `${timing.delay}ms` : "0s";
                waapiCssRules.push(
                  `@keyframes ${animName}{${frameLines.join("")}}\n` +
                  `[data-sp-waapi-id="${animName}"]{animation:${animName} ${dur}ms ${easeStr} ${delayStr} ${iterStr} ${dirStr};will-change:transform;}`
                );
              }
            } catch {}
          }
        }
      } catch {}

      // 3. Detach root before cloning
      const root = document.getElementById("sp-root");
      if (root && root.parentNode) root.remove();
      const docClone = document.documentElement.cloneNode(true);
      liveShadowHosts.forEach((el) => {
        try { el.removeAttribute(shadowMarkAttr); } catch {}
      });
      waapiMarkedEls.forEach((el) => {
        try { el.removeAttribute("data-sp-waapi-id"); } catch {}
      });

      // Embed open & closed Shadow DOM (<spline-viewer>, <model-viewer>, Web Components) as Declarative Shadow DOM
      liveShadowHosts.forEach((origHost, i) => {
        try {
          const cloneHost = docClone.querySelector(`[${shadowMarkAttr}="${i}"]`);
          const shadow = origHost.shadowRoot || origHost.__stylepeekShadowRoot;
          if (cloneHost && shadow) {
            cloneHost.removeAttribute(shadowMarkAttr);
            const tpl = document.createElement("template");
            tpl.setAttribute("shadowrootmode", "open");
            let adoptedCss = "";
            if (shadow.adoptedStyleSheets && shadow.adoptedStyleSheets.length > 0) {
              adoptedCss = Array.from(shadow.adoptedStyleSheets).map(sheet => {
                try { return Array.from(sheet.cssRules).map(r => r.cssText).join("\n"); }
                catch { return ""; }
              }).join("\n");
            }
            tpl.innerHTML = (adoptedCss ? `<style>${adoptedCss}</style>` : "") + shadow.innerHTML;
            cloneHost.insertBefore(tpl, cloneHost.firstChild);
          }
        } catch {}
      });

      // Reattach root and restore original scroll position
      if (root) {
        (document.body || document.documentElement).appendChild(root);
        if (state.isEnabled && state.selectedEl && typeof window.updateSelectBox === "function") {
          window.updateSelectBox(state.selectedEl);
        }
      }
      if (origScrollX || origScrollY) {
        try { window.scrollTo({ left: origScrollX, top: origScrollY, behavior: "instant" }); } catch {}
      }

      // 4. Purge ONLY StylePeek UI overlays, suppressed popup overlays, and ad/tracker frames — KEEP all frontend scripts & 3D/animations!
      docClone.querySelectorAll(
        "[data-stylepeek-suppressed-overlay='true'], #sp-root, #sp-panel, #sp-toast, #sp-scroll-pinpoint, #sp-record-btn, #sp-recorder-styles, #sp-3d-toast, #sp-select-box, #sp-hover-box, #sp-hover-label, #sp-dock, #sp-sidebar-dock, #sp-drawer, #sp-context-menu, #sp-code-modal, #sp-palette-modal, #sp-h2d-interactive-modal, #sp-snap-guide-h, #sp-snap-guide-v, #__figma_h2d_chrome_extension_toolbar__, #__figma_html_to_design_toolbar_host__, figma-html-to-design-toolbar, ins.adsbygoogle, [id^='google_ads'], iframe#google_esf, [data-ad-client], [data-ad-slot], amp-ad"
      ).forEach(e => e.remove());

      docClone.querySelectorAll("iframe").forEach(f => {
        const fsrc = f.getAttribute("src") || "";
        if (AD_SCRIPT_OR_FRAME_RE.test(fsrc)) f.remove();
      });

      // Live progress heartbeat to background.js (keeps MV3 service worker awake & prevents stuck 28% UI!)
      const reportProgress = (percent, message) => {
        try {
          if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
            chrome.runtime.sendMessage({ action: "captureProgress", percent, message }, () => {
              void chrome.runtime.lastError;
            });
          }
        } catch {}
      };

      // Concurrency helper with optional time budget so heavy CDN sites (e.g. Riot Games) never hang
      const runPool = async (items, concurrency, fn, budgetMs = 15000) => {
        const deadline = Date.now() + budgetMs;
        let idx = 0;
        const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
          while (idx < items.length) {
            if (Date.now() > deadline) return;
            const cur = idx++;
            try { await fn(items[cur], cur); } catch {}
          }
        });
        await Promise.all(workers);
      };

      // CORS-free text & binary fetch helpers via background.js service worker (strict timeouts)
      const fetchCrossOriginText = async (absUrl) => {
        try {
          const res = await fetch(absUrl, { signal: AbortSignal.timeout(4000) });
          if (res.ok) return await res.text();
        } catch {}
        if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
          return await new Promise((resolve) => {
            let done = false;
            const finish = (v) => { if (!done) { done = true; resolve(v); } };
            try {
              chrome.runtime.sendMessage({ action: "fetchText", url: absUrl }, (resp) => {
                if (chrome.runtime.lastError || !resp || !resp.ok) finish(null);
                else finish(resp.text || null);
              });
              setTimeout(() => finish(null), 5000);
            } catch { finish(null); }
          });
        }
        return null;
      };

      const fetchCrossOriginBinaryDataUrl = async (absUrl, maxBytes = 8 * 1024 * 1024) => {
        if (!absUrl || absUrl.startsWith("data:") || absUrl.startsWith("blob:")) return null;
        if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
          const bgRes = await new Promise((resolve) => {
            let done = false;
            const finish = (v) => { if (!done) { done = true; resolve(v); } };
            try {
              chrome.runtime.sendMessage({ action: "fetchBinaryBase64", url: absUrl, maxBytes }, (resp) => {
                if (chrome.runtime.lastError || !resp || !resp.ok || !resp.base64) finish(null);
                else finish(resp);
              });
              setTimeout(() => finish(null), 5500);
            } catch { finish(null); }
          });
          if (bgRes && bgRes.base64) {
            return { dataUrl: `data:${bgRes.mime || "application/octet-stream"};base64,${bgRes.base64}`, size: bgRes.size || bgRes.base64.length };
          }
        }
        try {
          const r = await fetch(absUrl, { signal: AbortSignal.timeout(3500) });
          if (!r.ok) return null;
          const blob = await r.blob();
          if (blob.size > maxBytes) return null;
          const dataUrl = await new Promise((res) => {
            const fr = new FileReader();
            fr.onloadend = () => res(fr.result || null);
            fr.onerror = () => res(null);
            fr.readAsDataURL(blob);
          });
          return dataUrl ? { dataUrl, size: blob.size } : null;
        } catch {
          return null;
        }
      };

      // Handle <script> tags: preserve ALL real frontend JS (React/CRACO/Webpack, Three.js, Spline, GSAP, camera rigs, app logic)
      reportProgress(32, "Inlining frontend scripts...");
      const cloneBodyForScripts = docClone.querySelector("body") || docClone;
      const deferredInlinedScripts = [];
      const clonedScripts = Array.from(docClone.querySelectorAll("script"));
      const scriptsToInline = [];
      for (const s of clonedScripts) {
        if (isStylePeekOrAdScript(s)) {
          s.remove();
          continue;
        }
        if (!keepScripts) {
          const stype = (s.getAttribute("type") || "").toLowerCase();
          if (stype !== "application/json" && stype !== "application/ld+json" && stype !== "importmap") {
            s.remove();
          }
          continue;
        }
        const rawSrc = (s.getAttribute("src") || "").trim();
        const stype = (s.getAttribute("type") || "").toLowerCase();
        const wasDeferred = s.hasAttribute("defer") || s.hasAttribute("async");
        const inHead = Boolean(s.closest && s.closest("head"));
        if (rawSrc && !rawSrc.startsWith("data:") && !rawSrc.startsWith("blob:")) {
          try {
            const absUrl = new URL(rawSrc, window.location.href).href;
            s.setAttribute("src", absUrl);
            if (stype !== "module" && (absUrl.startsWith("http://") || absUrl.startsWith("https://"))) {
              scriptsToInline.push({ s, absUrl, wasDeferred, inHead });
            }
          } catch {}
        }
      }
      await runPool(scriptsToInline, 6, async ({ s, absUrl, wasDeferred, inHead }) => {
        const jsText = await fetchCrossOriginText(absUrl);
        if (jsText && jsText.length < 8 * 1024 * 1024) {
          s.removeAttribute("src");
          s.removeAttribute("defer");
          s.removeAttribute("async");
          s.removeAttribute("integrity");
          s.removeAttribute("crossorigin");
          s.setAttribute("data-sp-inlined-src", absUrl);
          s.textContent = jsText.replace(/<\/script/gi, "<\\/script");
          if (wasDeferred || inHead) deferredInlinedScripts.push(s);
        }
      }, 10000);
      for (const ds of deferredInlinedScripts) {
        try { cloneBodyForScripts.appendChild(ds); } catch {}
      }

      // Preserve live <canvas> snapshots as fallback posters so 3D WebGL/Spline/Three.js scenes are NEVER blank!
      // Mark cloned canvases with data-sp-cloned-canvas="true" so Patch #6 auto-evicts dead clones when live WebGL boots.
      const clonedCanvases = Array.from(docClone.querySelectorAll("canvas"));
      clonedCanvases.forEach((cv, idx) => {
        const snap = canvasSnapshots[idx];
        const isEngine = cv.hasAttribute("data-engine");
        // Only remove anonymous dynamically-created engine canvases (e.g. R3F).
        // If <canvas> has an id (like <canvas id="ramen-canvas">), KEEP it intact without locking a 2D context so Three.js boots & animates!
        if (keepScripts && isEngine && !cv.id) {
          if (snap && cv.parentNode) {
            const fallbackImg = document.createElement("img");
            fallbackImg.src = snap;
            fallbackImg.setAttribute("data-sp-webgl-poster", "1");
            fallbackImg.style.cssText = (cv.getAttribute("style") || "") + ";position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none;z-index:0;";
            cv.parentNode.insertBefore(fallbackImg, cv);
          }
          cv.remove();
        } else if (keepScripts && isEngine && cv.id) {
          cv.removeAttribute("data-engine");
          if (snap) {
            cv.style.backgroundImage = `url("${snap}")`;
            cv.style.backgroundSize = "100% 100%";
            cv.style.backgroundRepeat = "no-repeat";
          }
        } else {
          cv.setAttribute("data-sp-cloned-canvas", "true");
          if (snap) {
            cv.setAttribute("data-sp-canvas-poster", snap);
            cv.style.backgroundImage = `url("${snap}")`;
            cv.style.backgroundSize = "100% 100%";
            cv.style.backgroundRepeat = "no-repeat";
          }
        }
      });

      // 5. Clean residual attributes (preserve data-sp-canvas-poster / data-sp-webgl-poster / data-sp-inlined-src / data-sp-cloned-canvas)
      const allClonedNodes = Array.from(docClone.querySelectorAll("*"));
      for (const node of allClonedNodes) {
        if (!node.parentNode) continue;
        Array.from(node.attributes || []).forEach(attr => {
          if (
            attr.name.startsWith("data-sp-") &&
            attr.name !== "data-sp-canvas-poster" &&
            attr.name !== "data-sp-webgl-poster" &&
            attr.name !== "data-sp-inlined-src" &&
            attr.name !== "data-sp-cloned-canvas" &&
            attr.name !== "data-sp-waapi-id"
          ) {
            node.removeAttribute(attr.name);
          }
        });
        if (node.classList) {
          node.classList.remove("sp-free-dragging", "sp-inline-editing", "sp-custom-element", "sp-layer-isolated", "sp-multi-selected");
          if (node.className === "") node.removeAttribute("class");
        }
      }

      // 6. Inline ALL visible images in parallel (with CORS-free background.js fallback & strict time budget!)
      reportProgress(38, "Inlining page images...");
      const cloneBody = docClone.querySelector("body") || docClone;
      const origImages = Array.from(document.querySelectorAll("img"));
      const cloneImages = Array.from(cloneBody.querySelectorAll("img")).filter(im => !im.hasAttribute("data-sp-webgl-poster"));

      const crossOriginImgTasks = [];
      for (let i = 0; i < cloneImages.length; i++) {
        const cImg = cloneImages[i];
        const srcAttr = cImg.getAttribute("src") || "";
        if (srcAttr.startsWith("data:")) continue;
        const oImg = origImages.find(img => img.getAttribute("src") === srcAttr || img.src === cImg.src) || origImages[i];
        let inlinedImg = false;
        if (oImg && oImg.naturalWidth && oImg.complete) {
          try {
            const canvas = document.createElement("canvas");
            canvas.width = oImg.naturalWidth;
            canvas.height = oImg.naturalHeight;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(oImg, 0, 0);
            cImg.src = canvas.toDataURL("image/png");
            cImg.removeAttribute("srcset");
            inlinedImg = true;
          } catch {}
        }
        if (!inlinedImg && (srcAttr || oImg?.currentSrc)) {
          try {
            const absUrl = new URL(oImg?.currentSrc || srcAttr, window.location.href).href;
            cImg.src = absUrl;
            if (absUrl.startsWith("http://") || absUrl.startsWith("https://")) {
              crossOriginImgTasks.push({ cImg, absUrl });
            }
          } catch {}
        }
      }
      let imgBudgetBytes = 0;
      const MAX_IMG_BUDGET = 12 * 1024 * 1024;
      await runPool(crossOriginImgTasks.slice(0, 60), 8, async ({ cImg, absUrl }) => {
        if (imgBudgetBytes >= MAX_IMG_BUDGET) return;
        const bin = await fetchCrossOriginBinaryDataUrl(absUrl, 2.5 * 1024 * 1024);
        if (bin && bin.dataUrl && imgBudgetBytes + bin.size <= MAX_IMG_BUDGET) {
          imgBudgetBytes += bin.size;
          cImg.src = bin.dataUrl;
          cImg.removeAttribute("srcset");
        }
      }, 10000);

      // 6b. Record ALL network resources (3D .glb/.gltf/.hdr/.exr/.ktx2/.wasm/.splinecode, ES modules .js/.mjs, JSON, textures, fonts, media)
      //     into window.__SP_NET_CACHE so Three.js/Spline/GSAP/camera rigs replay 100% offline with zero CORS failures!
      const NET_ASSET_RE = /\.(glb|gltf|bin|hdr|exr|ktx2|dds|wasm|splinecode|draco|obj|mtl|fbx|usdz|json|glsl|vert|frag|png|jpe?g|webp|avif|gif|svg|woff2?|ttf|otf|m?js)(\?|#|$)/i;
      const netUrls = new Set();
      try {
        const perfEntries = performance.getEntriesByType ? performance.getEntriesByType("resource") : [];
        for (const pe of perfEntries) {
          const u = pe && pe.name ? String(pe.name) : "";
          if (!u || !u.startsWith("http") || AD_SCRIPT_OR_FRAME_RE.test(u)) continue;
          const isImportantInit = pe.initiatorType === "fetch" || pe.initiatorType === "xmlhttprequest" || pe.initiatorType === "other" || pe.initiatorType === "script" || pe.initiatorType === "img";
          if (NET_ASSET_RE.test(u) || isImportantInit) {
            netUrls.add(u);
          }
        }
      } catch {}
      // Scan <script type="module"> tags for remote ES module imports (e.g. Three.js CDN) so importmap can serve them offline!
      document.querySelectorAll('script[type="module"]').forEach((sc) => {
        const src = (sc.getAttribute("src") || "").trim();
        if (src && !src.startsWith("data:") && !src.startsWith("blob:")) {
          try {
            const abs = new URL(src, window.location.href).href;
            if (abs.startsWith("http") && !AD_SCRIPT_OR_FRAME_RE.test(abs)) netUrls.add(abs);
          } catch {}
        }
        const txt = sc.textContent || "";
        const importRe = /(?:(?:import|export)\s+[^'"`\n;]*?from\s*|import\s*\(\s*(?:\/\*[\s\S]*?\*\/\s*)?|import\s*)(['"`])(https?:\/\/[^'"`$]+)\1/g;
        let m;
        while ((m = importRe.exec(txt)) !== null) {
          if (m[2] && !AD_SCRIPT_OR_FRAME_RE.test(m[2])) netUrls.add(m[2]);
        }
      });
      // Also collect explicit <model-viewer src>, <spline-viewer url>, <video src>, <source src>
      document.querySelectorAll("model-viewer[src], spline-viewer[url], video[src], source[src], audio[src]").forEach((el) => {
        const ref = el.getAttribute("src") || el.getAttribute("url") || "";
        if (ref && !ref.startsWith("data:") && !ref.startsWith("blob:")) {
          try { netUrls.add(new URL(ref, window.location.href).href); } catch {}
        }
      });

      const netCache = {};
      let netBudgetBytes = 0;
      // Keep total embedded network payload under 22 MB so serialized HTML stays safely below Chrome's 64 MiB MV3 IPC limit
      const MAX_NET_BUDGET = 22 * 1024 * 1024;

      // 6b-i. First import all live 3D/media/JSON payloads already captured at document_start by sp_main_hooks.js!
      if (SP.liveNetworkAssets && SP.liveNetworkAssets.size > 0) {
        for (const [u, item] of SP.liveNetworkAssets.entries()) {
          if (!item || !item.dataUrl) continue;
          const sz = item.size || Math.floor(item.dataUrl.length * 0.75);
          if (netBudgetBytes + sz > MAX_NET_BUDGET) continue;
          netBudgetBytes += sz;
          netCache[u] = item.dataUrl;
          try {
            const parsed = new URL(u);
            const relKey = parsed.pathname + parsed.search;
            if (relKey && !netCache[relKey]) netCache[relKey] = item.dataUrl;
          } catch {}
        }
      }

      // Prioritize 3D models, shaders, WASM, and ES modules first before generic images/media
      const PRIORITY_3D_RE = /\.(glb|gltf|bin|hdr|exr|ktx2|dds|wasm|splinecode|draco|obj|mtl|fbx|usdz|glsl|vert|frag|m?js)(\?|#|$)/i;
      const netUrlList = Array.from(netUrls)
        .filter(u => !netCache[u] && !/\.(mp4|webm|m3u8|ts|mov|mkv)(\?|#|$)/i.test(u))
        .sort((a, b) => (PRIORITY_3D_RE.test(b) ? 1 : 0) - (PRIORITY_3D_RE.test(a) ? 1 : 0))
        .slice(0, 80);
      reportProgress(44, `Caching ${netUrlList.length} 3D, shader & network assets...`);
      if (window.showToast && (netUrlList.length > 0 || Object.keys(netCache).length > 0)) {
        window.showToast(`Recording ${netUrlList.length + Object.keys(netCache).length} network/3D assets into HTML...`);
      }
      await runPool(netUrlList, 8, async (u) => {
        if (netBudgetBytes >= MAX_NET_BUDGET) return;
        const res = await fetchCrossOriginBinaryDataUrl(u, 8 * 1024 * 1024);
        if (res && res.dataUrl && netBudgetBytes + res.size <= MAX_NET_BUDGET) {
          netBudgetBytes += res.size;
          netCache[u] = res.dataUrl;
          try {
            const parsed = new URL(u);
            const relKey = parsed.pathname + parsed.search;
            if (relKey && !netCache[relKey]) netCache[relKey] = res.dataUrl;
          } catch {}
        }
      }, 12000);
      reportProgress(52, "Inlining stylesheets & finalizing HTML...");

      // 6c. Convert cached <script type="module" src="..."> into inline import "..." so browser routes it through Patch #1 <script type="importmap"> offline!
      if (keepScripts) {
        docClone.querySelectorAll('script[type="module"][src]').forEach((ms) => {
          const rawSrc = (ms.getAttribute("src") || "").trim();
          if (!rawSrc || rawSrc.startsWith("data:") || rawSrc.startsWith("blob:")) return;
          try {
            const abs = new URL(rawSrc, window.location.href).href;
            if (netCache[abs]) {
              ms.removeAttribute("src");
              ms.removeAttribute("integrity");
              ms.removeAttribute("crossorigin");
              ms.setAttribute("data-sp-module-src", abs);
              ms.textContent = `import ${JSON.stringify(abs)};`;
            }
          } catch {}
        });
      }

      // 7. Inline stylesheets (including cross-origin S3/CDN CSS via background.js CORS-free fetch)
      const absolutizeCssUrls = (cssText, baseCssUrl) => {
        if (!cssText) return "";
        return cssText.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (m, q, rawRef) => {
          const ref = (rawRef || "").trim();
          if (!ref || ref.startsWith("data:") || ref.startsWith("#") || ref.startsWith("blob:")) return m;
          try {
            const abs = new URL(ref, baseCssUrl).href;
            if (netCache[abs]) return `url("${netCache[abs]}")`;
            return `url("${abs}")`;
          } catch {
            return m;
          }
        });
      };

      let fullCSS = `\n/* ── StylePeek Studio: Full-Page Clean Site Export ── */\n* { box-sizing: border-box; }\nhtml { margin: 0; padding: 0; min-height: 100vh; width: 100%; scroll-behavior: smooth; }\nbody { margin: 0; padding: 0; min-height: 100vh; width: 100%; }\n` +
        (waapiCssRules.length ? `\n/* Captured Live WAAPI Animations (Marquees / Tickers / Loops) */\n${waapiCssRules.join("\n")}\n` : "");

      const inlinedHrefs = new Set();
      const styleLinks = Array.from(document.querySelectorAll("link[rel~='stylesheet'], link[rel='preload'][as='style']"));
      for (const link of styleLinks) {
        const href = link.getAttribute("href");
        if (!href) continue;
        let absUrl = href;
        try { absUrl = new URL(href, window.location.href).href; } catch {}
        if (inlinedHrefs.has(absUrl)) continue;

        let inlined = false;
        try {
          if (link.sheet && link.sheet.cssRules) {
            const rulesText = Array.from(link.sheet.cssRules).map(r => r.cssText).join("\n");
            if (rulesText) {
              fullCSS += `\n/* Inlined from sheet ${absUrl} */\n` + absolutizeCssUrls(rulesText, absUrl) + "\n";
              inlined = true;
            }
          }
        } catch (e) {}

        if (!inlined) {
          const fetchedCss = await fetchCrossOriginText(absUrl);
          if (fetchedCss) {
            fullCSS += `\n/* Inlined from fetch ${absUrl} */\n` + absolutizeCssUrls(fetchedCss, absUrl) + "\n";
            inlined = true;
          }
        }

        if (inlined) {
          inlinedHrefs.add(href);
          inlinedHrefs.add(absUrl);
        }
      }

      const styleTags = Array.from(document.querySelectorAll("head style"));
      for (const st of styleTags) {
        if (st.closest && st.closest("#sp-root")) continue;
        fullCSS += "\n" + (st.textContent || "") + "\n";
      }
      if (document.adoptedStyleSheets && document.adoptedStyleSheets.length > 0) {
        for (const sheet of document.adoptedStyleSheets) {
          try {
            const rulesText = Array.from(sheet.cssRules).map(r => r.cssText).join("\n");
            if (rulesText) fullCSS += "\n/* adoptedStyleSheet */\n" + absolutizeCssUrls(rulesText, window.location.href) + "\n";
          } catch {}
        }
      }

      let cloneHead = docClone.querySelector("head");
      if (!cloneHead) {
        cloneHead = document.createElement("head");
        docClone.insertBefore(cloneHead, cloneBody);
      }

      // Only remove <link> stylesheets that were actually inlined; keep failed ones with absolute URLs!
      cloneHead.querySelectorAll("link[rel~='stylesheet'], link[rel='preload'][as='style']").forEach(el => {
        const rawHref = el.getAttribute("href") || "";
        let absHref = rawHref;
        try { absHref = new URL(rawHref, window.location.href).href; } catch {}
        if (inlinedHrefs.has(rawHref) || inlinedHrefs.has(absHref)) {
          el.remove();
        } else if (absHref) {
          el.setAttribute("href", absHref);
          if (el.getAttribute("rel") === "preload") el.setAttribute("rel", "stylesheet");
        }
      });
      cloneHead.querySelectorAll("style").forEach(el => el.remove());

      if (window.location.protocol.startsWith("http") && window.location.origin && window.location.origin !== "null") {
        let baseEl = cloneHead.querySelector("base");
        if (!baseEl) {
          baseEl = document.createElement("base");
          cloneHead.insertBefore(baseEl, cloneHead.firstChild);
        }
        baseEl.href = window.location.origin + "/";
      }

      const styleEl = document.createElement("style");
      styleEl.textContent = fullCSS.replace(/<\/style/gi, "<\\/style");
      cloneHead.appendChild(styleEl);

      // Inject Offline Virtual Network Replay & 3D Canvas Poster Fallback at the VERY TOP of <head>
      // so Three.js / Spline / GLTFLoader / RGBELoader / GSAP / camera rigs replay every recorded network asset offline!
      const replayScript = document.createElement("script");
      replayScript.id = "sp-network-replay";
      const safeCacheJson = JSON.stringify(netCache).replace(/<\/script/gi, "<\\/script");
      const origOriginStr = JSON.stringify(window.location.origin || "");
      replayScript.textContent = `(function(){
  var C=${safeCacheJson};
  var ORIG=${origOriginStr};
  window.__SP_NET_CACHE=C;
  function lookup(u){
    if(!u)return null;
    var s=String(u);
    if(C[s])return C[s];
    try{
      var a=new URL(s,ORIG||location.href);
      if(C[a.href])return C[a.href];
      var rel=a.pathname+a.search;
      if(C[rel])return C[rel];
    }catch(e){}
    return null;
  }
  function dataUrlToParts(du){
    var idx=du.indexOf(",");
    var hdr=du.slice(5,idx);
    var mime=hdr.split(";")[0]||"application/octet-stream";
    var bin=atob(du.slice(idx+1));
    var buf=new Uint8Array(bin.length);
    for(var i=0;i<bin.length;i++)buf[i]=bin.charCodeAt(i);
    return {mime:mime,buf:buf};
  }
  var origFetch=window.fetch;
  if(origFetch){
    window.fetch=function(input,init){
      var url=(typeof input==="string")?input:(input&&input.url?input.url:"");
      var hit=lookup(url);
      if(hit){
        try{
          var p=dataUrlToParts(hit);
          return Promise.resolve(new Response(p.buf,{status:200,headers:{"Content-Type":p.mime}}));
        }catch(e){}
      }
      return origFetch.apply(this,arguments);
    };
  }
  var OrigXHR=window.XMLHttpRequest;
  if(OrigXHR){
    var origOpen=OrigXHR.prototype.open;
    var origSend=OrigXHR.prototype.send;
    OrigXHR.prototype.open=function(m,u){
      this.__spUrl=u;
      return origOpen.apply(this,arguments);
    };
    OrigXHR.prototype.send=function(){
      var hit=lookup(this.__spUrl);
      if(hit){
        var self=this;
        try{
          var p=dataUrlToParts(hit);
          setTimeout(function(){
            Object.defineProperty(self,"status",{configurable:true,get:function(){return 200;}});
            Object.defineProperty(self,"readyState",{configurable:true,get:function(){return 4;}});
            var resp=p.buf.buffer;
            if(self.responseType==="blob")resp=new Blob([p.buf],{type:p.mime});
            else if(!self.responseType||self.responseType==="text"){
              resp=new TextDecoder().decode(p.buf);
              Object.defineProperty(self,"responseText",{configurable:true,get:function(){return resp;}});
            }else if(self.responseType==="json"){
              try{resp=JSON.parse(new TextDecoder().decode(p.buf));}catch(e){}
            }
            Object.defineProperty(self,"response",{configurable:true,get:function(){return resp;}});
            if(typeof self.onreadystatechange==="function")self.onreadystatechange();
            if(typeof self.onload==="function")self.onload();
            self.dispatchEvent(new Event("load"));
          },0);
          return;
        }catch(e){}
      }
      return origSend.apply(this,arguments);
    };
  }
  try{
    var imgDesc=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,"src");
    if(imgDesc&&imgDesc.set){
      Object.defineProperty(HTMLImageElement.prototype,"src",{
        configurable:true,
        get:imgDesc.get,
        set:function(v){
          var hit=lookup(v);
          if(hit){
            try{this.removeAttribute("crossorigin");}catch(e){}
            return imgDesc.set.call(this,hit);
          }
          return imgDesc.set.call(this,v);
        }
      });
    }
  }catch(e){}
  if(window.WebAssembly&&typeof WebAssembly.instantiateStreaming==="function"){
    var origInstStream=WebAssembly.instantiateStreaming;
    WebAssembly.instantiateStreaming=function(respPromise,imports){
      return Promise.resolve(respPromise).then(function(resp){
        if(resp&&typeof resp.arrayBuffer==="function"){
          return resp.clone().arrayBuffer().then(function(buf){
            return WebAssembly.instantiate(buf,imports);
          });
        }
        return origInstStream.call(WebAssembly,Promise.resolve(resp),imports);
      }).catch(function(){
        return origInstStream.call(WebAssembly,respPromise,imports);
      });
    };
  }
  // Patch #1: Synchronous <script type="importmap"> from cached ES modules with recursive relative-import rewriting
  // Supports single, double, and backtick quotes, inline /* comments */, and import.meta.url across all bundlers (Vite, Rollup, esbuild, Framer, Astro, Three.js)
  try{
    var imImports={};
    var imBaseMap={};
    var imCount=0;
    var relImportRe=/(\\b(?:import|export)\\b[^'"\\x60\\n;]*?\\bfrom\\s*|\\bimport\\s*\\(\\s*(?:\\/\\*[\\s\\S]*?\\*\\/\\s*)?|\\bimport\\s*)(['"\\x60])(\\.\\.?\\/[^'"\\x60$]+)\\2/g;
    Object.keys(C).forEach(function(k){
      var du=C[k];
      if(!du||typeof du!=="string")return;
      var isJs=/\\.(m?js)(\\?|#|$)/i.test(k)||/^data:[^;]*(javascript|ecmascript)/i.test(du);
      if(isJs){
        try{
          var p=dataUrlToParts(du);
          var txt=new TextDecoder().decode(p.buf);
          if(/^https?:\\/\\//i.test(k)){
            // Rewrite relative ES module specifiers (single, double, or template quotes) to absolute URLs against original module URL k
            txt=txt.replace(relImportRe,function(m,pre,q,rel){
              try{return pre+q+new URL(rel,k).href+q;}catch(e){return m;}
            });
            // Preserve import.meta.url inside blob: modules so new URL('./asset', import.meta.url) resolves cleanly
            txt=txt.replace(/\\bimport\\.meta\\.url\\b/g,JSON.stringify(k));
            // Strip sourcemap comments to prevent harmless .mjs.map 404 noise in DevTools
            txt=txt.replace(/\\/\\/#\\s*sourceMappingURL=[^\\r\\n]*/g,"");
          }
          var bu=URL.createObjectURL(new Blob([txt],{type:"text/javascript"}));
          imImports[k]=bu;
          imCount++;
          try{
            var pu=new URL(k);
            imImports[pu.pathname]=bu;
            imImports[pu.pathname+pu.search]=bu;
            var seg=pu.pathname.split("/").pop();
            if(seg&&/\\.m?js$/i.test(seg)){
              var relKey="./"+seg;
              imBaseMap[relKey]=imBaseMap[relKey]===undefined?bu:null;
            }
          }catch(e){}
        }catch(e){}
      }
    });
    Object.keys(imBaseMap).forEach(function(rk){
      if(imBaseMap[rk]&&!imImports[rk])imImports[rk]=imBaseMap[rk];
    });
    if(imCount>0&&document.currentScript){
      var mapEl=document.createElement("script");
      mapEl.type="importmap";
      mapEl.textContent=JSON.stringify({imports:imImports});
      document.currentScript.after(mapEl);
    }
  }catch(e){}
  // Patch #1b: Fix Webpack 5 autoPublicPath (document.currentScript.src) for inlined scripts + replay dynamic JS chunks from cache
  try{
    var scDesc=Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype,"src");
    if(scDesc&&scDesc.get&&scDesc.set){
      Object.defineProperty(HTMLScriptElement.prototype,"src",{
        configurable:true,
        get:function(){
          var v=scDesc.get.call(this);
          return v||this.getAttribute("data-sp-inlined-src")||"";
        },
        set:function(v){
          var hit=lookup(v);
          if(hit){
            try{
              var p=dataUrlToParts(hit);
              var bu=URL.createObjectURL(new Blob([p.buf],{type:"text/javascript"}));
              this.removeAttribute("crossorigin");
              this.removeAttribute("integrity");
              return scDesc.set.call(this,bu);
            }catch(e){}
          }
          return scDesc.set.call(this,v);
        }
      });
    }
  }catch(e){}
  // Patch #3: Wrap window.Worker so Draco/KTX2/Basis/Rapier workers replay cached WASM/JS offline & on file://
  try{
    var OrigWorker=window.Worker;
    if(OrigWorker){
      window.Worker=function(scriptUrl,opts){
        try{
          var hit=lookup(scriptUrl);
          if(hit||location.protocol==="file:"){
            var code=hit?new TextDecoder().decode(dataUrlToParts(hit).buf):('importScripts('+JSON.stringify(String(scriptUrl))+');');
            var wCache={};
            Object.keys(C).forEach(function(k){if(/\\.(wasm|m?js|bin)(\\?|#|$)/i.test(k))wCache[k]=C[k];});
            var boot='var __C='+JSON.stringify(wCache)+';var __of=self.fetch;self.fetch=function(u,o){var s=typeof u==="string"?u:(u&&u.url||"");var h=__C[s];if(!h){try{h=__C[new URL(s,"https://x.local").pathname];}catch(e){}}if(h){var i=h.indexOf(",");var m=h.slice(5,i).split(";")[0]||"application/wasm";var b=atob(h.slice(i+1));var a=new Uint8Array(b.length);for(var j=0;j<b.length;j++)a[j]=b.charCodeAt(j);return Promise.resolve(new Response(a,{status:200,headers:{"Content-Type":m}}));}return __of.apply(self,arguments);};\\n'+code;
            return new OrigWorker(URL.createObjectURL(new Blob([boot],{type:"text/javascript"})),opts);
          }
        }catch(e){}
        return new OrigWorker(scriptUrl,opts);
      };
      window.Worker.prototype=OrigWorker.prototype;
    }
  }catch(e){}
  // Patch #5: Guard History.pushState / replaceState against file:// SecurityError
  try{
    ["pushState","replaceState"].forEach(function(fn){
      var origH=History.prototype[fn];
      if(origH){
        History.prototype[fn]=function(){
          try{return origH.apply(this,arguments);}catch(e){return undefined;}
        };
      }
    });
  }catch(e){}
  // Patch #6: Force preserveDrawingBuffer:true AND auto-evict dead cloned <canvas> when live WebGL boots or mounts
  try{
    var origGC=HTMLCanvasElement.prototype.getContext;
    if(origGC){
      HTMLCanvasElement.prototype.getContext=function(type,attrs){
        if(type&&String(type).indexOf("webgl")!==-1){
          attrs=Object.assign({},attrs||{},{preserveDrawingBuffer:true});
          this.__spLiveWebGL=true;
          this.removeAttribute("data-sp-cloned-canvas");
          this.style.removeProperty("background-image");
          if(this.parentElement){
            var selfCv=this;
            this.parentElement.querySelectorAll("canvas[data-sp-cloned-canvas]").forEach(function(dead){
              if(dead!==selfCv)dead.remove();
            });
          }
        }
        return origGC.call(this,type,attrs);
      };
    }
    var origAppend=Node.prototype.appendChild;
    Node.prototype.appendChild=function(child){
      if(child&&child.tagName==="CANVAS"&&child.__spLiveWebGL&&this.querySelectorAll){
        this.querySelectorAll("canvas[data-sp-cloned-canvas]").forEach(function(dead){
          if(dead!==child)dead.remove();
        });
      }
      return origAppend.call(this,child);
    };
    var origInsert=Node.prototype.insertBefore;
    Node.prototype.insertBefore=function(child,ref){
      if(child&&child.tagName==="CANVAS"&&child.__spLiveWebGL&&this.querySelectorAll){
        this.querySelectorAll("canvas[data-sp-cloned-canvas]").forEach(function(dead){
          if(dead!==child)dead.remove();
        });
      }
      return origInsert.call(this,child,ref);
    };
  }catch(e){}
  document.addEventListener("DOMContentLoaded",function(){
    document.querySelectorAll("canvas[data-sp-canvas-poster]").forEach(function(cv){
      var u=cv.getAttribute("data-sp-canvas-poster");
      if(!u)return;
      var im=new Image();
      im.onload=function(){try{var ctx=cv.getContext("2d");if(ctx)ctx.drawImage(im,0,0,cv.width,cv.height);}catch(e){}};
      im.src=u;
    });
    // Auto-hide 3D WebGL fallback poster once a live WebGL canvas boots on top
    var posters=document.querySelectorAll("img[data-sp-webgl-poster]");
    if(posters.length){
      setTimeout(function(){
        posters.forEach(function(p){
          var live=p.parentElement&&p.parentElement.querySelector("canvas");
          if(live&&live.width>0&&live.height>0){p.style.display="none";}
        });
      },1800);
    }
    // Patch #7: Universal 20 Micro-Interactions Offline Safety Runtime (non-destructive fallback)
    try{
      // 1. Custom Cursor fallback (if site hides OS cursor via .framer-cursor-none / cursor:none and hydration didn't mount one)
      var bodyCS=document.body?getComputedStyle(document.body):null;
      var hidesCursor=(document.body&&document.body.classList.contains("framer-cursor-none"))||(bodyCS&&bodyCS.cursor==="none");
      if(hidesCursor){
        var spCur=document.createElement("div");
        spCur.id="sp-fallback-cursor";
        spCur.style.cssText="position:fixed;top:0;left:0;width:18px;height:18px;border-radius:50%;background:rgba(255,255,255,0.92);mix-blend-mode:difference;pointer-events:none;z-index:2147483640;transform:translate(-50%,-50%);transition:width 0.16s ease,height 0.16s ease,opacity 0.16s ease;opacity:0;";
        document.body.appendChild(spCur);
        var curX=-100,curY=-100,curVis=false;
        window.addEventListener("pointermove",function(e){
          curX=e.clientX;curY=e.clientY;
          // If native Framer/site cursor is already visible & tracking, stay hidden
          var nativeCur=document.querySelector("[data-framer-cursor], .custom-cursor, .cursor-follower");
          if(nativeCur&&getComputedStyle(nativeCur).opacity!=="0"&&nativeCur.getBoundingClientRect().width>0){
            spCur.style.opacity="0";return;
          }
          if(!curVis){spCur.style.opacity="1";curVis=true;}
          spCur.style.transform="translate3d("+curX+"px,"+curY+"px,0) translate(-50%,-50%)";
          var interactive=e.target&&e.target.closest&&e.target.closest("a,button,[role='button'],input,select,textarea");
          spCur.style.width=interactive?"34px":"18px";
          spCur.style.height=interactive?"34px":"18px";
        },{passive:true});
        window.addEventListener("pointerleave",function(){spCur.style.opacity="0";curVis=false;});
      }
      // 2. Marquee / Ticker pause-on-hover for captured WAAPI loops
      document.querySelectorAll("[data-sp-waapi-id]").forEach(function(el){
        el.addEventListener("mouseenter",function(){el.style.animationPlayState="paused";});
        el.addEventListener("mouseleave",function(){el.style.animationPlayState="running";});
      });
      // 3. Scroll-Reveal / Framer Appear unsticker (prevents opacity:0.001 frozen text)
      var revealTargets=document.querySelectorAll("[data-framer-appear-id],[data-aos],[data-reveal],.reveal");
      if(revealTargets.length&&"IntersectionObserver"in window){
        var revIO=new IntersectionObserver(function(entries){
          entries.forEach(function(en){
            if(en.isIntersecting){
              var cs=getComputedStyle(en.target);
              if(parseFloat(cs.opacity)<0.15){
                en.target.style.transition="opacity 0.55s ease, transform 0.55s ease";
                en.target.style.opacity="1";
                en.target.style.transform="none";
              }
              revIO.unobserve(en.target);
            }
          });
        },{threshold:0.05});
        revealTargets.forEach(function(t){revIO.observe(t);});
      }
      // 4 & 5 & 6. Magnetic buttons, 3D Tilt cards & Cursor Spotlight (--mouse-x / --mouse-y)
      document.querySelectorAll("[data-magnetic]").forEach(function(el){
        el.addEventListener("pointermove",function(e){
          var r=el.getBoundingClientRect();
          var dx=(e.clientX-(r.left+r.width/2))*0.22;
          var dy=(e.clientY-(r.top+r.height/2))*0.22;
          el.style.transform="translate3d("+dx+"px,"+dy+"px,0)";
        });
        el.addEventListener("pointerleave",function(){el.style.transform="";});
      });
      document.querySelectorAll("[data-tilt]").forEach(function(el){
        el.addEventListener("pointermove",function(e){
          var r=el.getBoundingClientRect();
          var rx=((e.clientY-r.top)/r.height-0.5)*-10;
          var ry=((e.clientX-r.left)/r.width-0.5)*10;
          el.style.transform="perspective(800px) rotateX("+rx+"deg) rotateY("+ry+"deg)";
        });
        el.addEventListener("pointerleave",function(){el.style.transform="";});
      });
      window.addEventListener("pointermove",function(e){
        document.documentElement.style.setProperty("--mouse-x",e.clientX+"px");
        document.documentElement.style.setProperty("--mouse-y",e.clientY+"px");
      },{passive:true});
      // 7 & 8 & 9. Parallax layers, Scroll Progress (--scroll-progress) & Sticky Header .scrolled state
      var parallaxEls=document.querySelectorAll("[data-parallax],[data-speed]");
      var progEls=document.querySelectorAll("[data-scroll-progress]");
      var onScrollMicro=function(){
        var sy=window.scrollY||0;
        var maxS=Math.max(1,(document.documentElement.scrollHeight||1)-window.innerHeight);
        var p=Math.min(1,Math.max(0,sy/maxS));
        document.documentElement.style.setProperty("--scroll-progress",String(p));
        document.documentElement.classList.toggle("sp-scrolled",sy>24);
        progEls.forEach(function(el){el.style.transform="scaleX("+p+")";});
        parallaxEls.forEach(function(el){
          var spd=parseFloat(el.getAttribute("data-parallax")||el.getAttribute("data-speed")||"0.15")||0.15;
          el.style.transform="translate3d(0,"+Math.round(sy*spd)+"px,0)";
        });
      };
      window.addEventListener("scroll",onScrollMicro,{passive:true});
      onScrollMicro();
      // 10. Smooth Anchor Scroll (safe on file:// without breaking relative base URL)
      document.addEventListener("click",function(e){
        var a=e.target&&e.target.closest&&e.target.closest('a[href^="#"]');
        if(!a)return;
        var id=(a.getAttribute("href")||"").slice(1);
        if(!id)return;
        var tgt=document.getElementById(id);
        if(tgt){e.preventDefault();tgt.scrollIntoView({behavior:"smooth",block:"start"});}
      });
      // 11, 12, 13, 14, 18, 20. Accessible fallbacks for Copy, Hover Video, Count-Up Counters
      document.addEventListener("click",function(e){
        var cp=e.target&&e.target.closest&&e.target.closest("[data-copy]");
        if(cp&&navigator.clipboard){
          var val=cp.getAttribute("data-copy")||cp.textContent||"";
          navigator.clipboard.writeText(val).catch(function(){});
          var prev=cp.textContent;cp.setAttribute("data-copied","true");
          setTimeout(function(){cp.removeAttribute("data-copied");if(prev&&cp.textContent==="Copied!")cp.textContent=prev;},1400);
        }
      });
      document.querySelectorAll("video[muted],video[autoplay]").forEach(function(v){
        v.muted=true;v.playsInline=true;
        v.addEventListener("mouseenter",function(){v.play().catch(function(){});});
        v.play().catch(function(){});
      });
      var counters=document.querySelectorAll("[data-count-to]");
      if(counters.length&&"IntersectionObserver"in window){
        var cIO=new IntersectionObserver(function(entries){
          entries.forEach(function(en){
            if(!en.isIntersecting)return;
            var el=en.target,end=parseFloat(el.getAttribute("data-count-to"))||0,st=performance.now();
            var tick=function(now){
              var t=Math.min(1,(now-st)/900);
              el.textContent=String(Math.round(end*(1-Math.pow(1-t,3))));
              if(t<1)requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);cIO.unobserve(el);
          });
        },{threshold:0.2});
        counters.forEach(function(c){cIO.observe(c);});
      }
    }catch(e){}
  });
})();`;
      cloneHead.insertBefore(replayScript, cloneHead.firstChild);

      // Replace leftover "emergent" branding/copy in visible text & human-facing attributes with "Lawrence" (skipping <script>/<style> syntax)
      try {
        const EMERGENT_WORD_RE = /\b[a-zA-Z0-9_-]*emergent[a-zA-Z0-9_-]*\b/gi;
        const replaceEmergent = (str) => str.replace(EMERGENT_WORD_RE, (m) => {
          if (m === m.toUpperCase() && m.length > 1) return "LAWRENCE";
          if (m[0] && m[0] === m[0].toUpperCase()) return "Lawrence";
          return "lawrence";
        });
        const walker = document.createTreeWalker(docClone, NodeFilter.SHOW_TEXT, null);
        let tNode;
        while ((tNode = walker.nextNode())) {
          const parentTag = tNode.parentElement ? tNode.parentElement.tagName : "";
          if (parentTag === "SCRIPT" || parentTag === "STYLE" || parentTag === "NOSCRIPT") continue;
          if (tNode.nodeValue && /emergent/i.test(tNode.nodeValue)) {
            tNode.nodeValue = replaceEmergent(tNode.nodeValue);
          }
        }
        docClone.querySelectorAll("[alt], [title], [aria-label], [placeholder]").forEach((el) => {
          ["alt", "title", "aria-label", "placeholder"].forEach((attr) => {
            const val = el.getAttribute(attr);
            if (val && /emergent/i.test(val)) {
              el.setAttribute(attr, replaceEmergent(val));
            }
          });
        });
      } catch {}

      const finalHtml = "<!DOCTYPE html>\n" + docClone.outerHTML;
      const rawTitle = (document.title || window.location.hostname || "website").trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 35) || "page";
      const filename = `${rawTitle}.html`;

      if (options.returnHtmlOnly) {
        return { filename, html: finalHtml };
      }

      const blob = new Blob([finalHtml], { type: "text/html;charset=utf-8" });
      const blobUrl = URL.createObjectURL(blob);

      const dataUrl = await new Promise((resolve) => {
        try {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result);
          reader.onerror = () => resolve(blobUrl);
          reader.readAsDataURL(blob);
        } catch (e) {
          resolve(blobUrl);
        }
      });

      let downloaded = false;
      try {
        if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
          downloaded = await new Promise((resolve) => {
            chrome.runtime.sendMessage({
              action: "downloadFile",
              url: dataUrl,
              filename: filename
            }, response => {
              if (chrome.runtime.lastError || !response || (!response.ok && !response.success)) {
                resolve(false);
              } else {
                resolve(true);
              }
            });
            setTimeout(() => resolve(false), 1200);
          });
        }
      } catch (err) {}

      if (!downloaded) {
        try {
          const a = document.createElement("a");
          a.href = dataUrl;
          a.download = filename;
          a.style.display = "none";
          document.body.appendChild(a);
          a.click();
          setTimeout(() => a.remove(), 1000);
          downloaded = true;
        } catch (err) {}
      }

      if (downloaded) {
        if (window.showToast) window.showToast(`Saved ${filename}`);
        return filename;
      } else {
        if (window.showToast) window.showToast("Could not trigger download. Check download permissions.");
        return null;
      }
    } catch (err) {
      console.error("[StylePeek] captureVisibleViewport error:", err);
      if (window.showToast) window.showToast("Capture error: " + (err.message || "Failed to save"));
      return null;
    }
  }

  /* ── Chrome Extension Messaging ── */
  function initChromeMessaging() {
    if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
      chrome.runtime.onMessage.addListener((msg, _, res) => {
        if (!msg || typeof msg !== "object") return false;
        if (msg.action === "turnOn") {
          if (typeof window.turnOnStylePeek === "function") window.turnOnStylePeek(msg.mode || "inspect");
          res({ active: state.isEnabled, mode: state.activeToolMode });
        } else if (msg.action === "turnOff" || msg.action === "disableAllModes") {
          if (typeof window.turnOffStylePeek === "function") window.turnOffStylePeek();
          res({ active: state.isEnabled });
        } else if (msg.action === "toggleInspect") {
          if (state.isEnabled && state.activeToolMode === "inspect") {
            if (typeof window.turnOffStylePeek === "function") window.turnOffStylePeek();
          } else {
            if (typeof window.turnOnStylePeek === "function") window.turnOnStylePeek("inspect");
          }
          res({ active: state.isEnabled, mode: state.activeToolMode });
        } else if (msg.action === "toggleDrag") {
          if (state.isEnabled && state.activeToolMode === "move") {
            if (typeof window.turnOffStylePeek === "function") window.turnOffStylePeek();
          } else {
            if (typeof window.turnOnStylePeek === "function") window.turnOnStylePeek("move");
          }
          res({ active: state.isEnabled, mode: state.activeToolMode });
        } else if (msg.action === "startTool") {
          if (typeof window.turnOnStylePeek === "function") window.turnOnStylePeek(msg.mode);
          res({ active: state.isEnabled, mode: state.activeToolMode });
        } else if (msg.action === "getStatus") {
          res({ active: state.isEnabled, mode: state.activeToolMode, hasSelection: !!state.selectedEl });
        } else if (msg.action === "captureViewport") {
          captureVisibleViewport(msg.options || {}).then(out => {
            if (out && typeof out === "object" && out.html) {
              res({ success: true, filename: out.filename, html: out.html });
            } else {
              res({ success: true, filename: out });
            }
          }).catch(err => {
            res({ success: false, error: err?.message || String(err) });
          });
          return true;
        } else if (msg.action === "detectTechStack" || msg.type === "DETECT_TECH") {
          const result = detectTechnologiesOnPage(msg.headers || {});
          res(result);
        } else if (msg.action === "extractWebsitePalette") {
          const palette = SP.palette?.extractWebsitePalette ? SP.palette.extractWebsitePalette() : (window.extractWebsitePalette ? window.extractWebsitePalette() : null);
          res({ success: true, palette });
          return true;
        } else if (msg.action === "pickEyedropper") {
          const picker = SP.palette?.pickEyedropper || window.pickEyedropper;
          if (picker) {
            picker().then(result => res(result));
            return true;
          } else {
            res({ success: false, error: "Eyedropper unavailable" });
          }
        } else if (msg.action === "openPaletteModal") {
          if (typeof window.openPaletteModal === "function") window.openPaletteModal();
          res({ success: true });
          return true;
        }
        return true;
      });
    }
  }

  function initTechCapture() {
    initChromeMessaging();
  }

  /* ── Export ── */
  SP.techCapture = {
    initTechCapture,
    detectPageJsGlobals,
    detectTechnologiesOnPage,
    captureVisibleViewport
  };

  window.detectPageJsGlobals = detectPageJsGlobals;
  window.detectTechnologiesOnPage = detectTechnologiesOnPage;
  window.captureVisibleViewport = captureVisibleViewport;
  window.initTechCapture = initTechCapture;
})();
