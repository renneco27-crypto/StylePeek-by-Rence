/**
 * StylePeek — DevTools Sidebar Controller (Outside Mobile Viewport)
 * devtools-panel.js
 */
(function () {
  const $ = (id) => document.getElementById(id);
  const statusEl = $("statusMsg");

  function setStatus(msg) {
    if (statusEl) statusEl.textContent = msg;
  }

  function evalInPage(expr, cb) {
    chrome.devtools.inspectedWindow.eval(expr, (result, exceptionInfo) => {
      if (exceptionInfo && exceptionInfo.isException) {
        setStatus("Page error: " + (exceptionInfo.value || exceptionInfo.description || "eval failed"));
        return;
      }
      if (cb) cb(result);
    });
  }

  function refreshState() {
    evalInPage(`(function(){
      var sp = window.StylePeek;
      var el = (sp && sp.state && sp.state.selectedEl) || (typeof $0 !== 'undefined' ? $0 : null);
      var vw = window.innerWidth, vh = window.innerHeight;
      if (!el || el.nodeType !== 1) return { vw: vw, vh: vh, sel: null };
      var cs = getComputedStyle(el);
      var r = el.getBoundingClientRect();
      return {
        vw: vw, vh: vh,
        sel: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\\s+/).filter(c => !c.startsWith('sp-')).slice(0,2).join('.') : ''),
        fontSizeDvh: ((parseFloat(cs.fontSize) / Math.max(1, vh)) * 100).toFixed(2) + 'dvh',
        widthVw: ((r.width / Math.max(1, vw)) * 100).toFixed(1) + 'vw',
        radius: cs.borderRadius || '0px'
      };
    })()`, (info) => {
      if (!info) return;
      $("vpBadge").textContent = `${info.vw}×${info.vh} (100dvh)`;
      if (info.sel) {
        $("selLabel").textContent = `${info.sel} · ${info.widthVw} · ${info.fontSizeDvh}`;
        if (!$("inpFontSize").matches(":focus")) $("inpFontSize").value = info.fontSizeDvh;
        if (!$("inpWidth").matches(":focus")) $("inpWidth").value = info.widthVw;
        if (!$("inpRadius").matches(":focus")) $("inpRadius").value = info.radius;
      }
    });
  }

  // Auto-hide the on-page floating dock when DevTools sidebar is active so mobile viewport is 100% clean
  function setDockHidden(hidden = true) {
    evalInPage(`(function(){
      if (typeof window.turnOnStylePeek === 'function' && (!window.StylePeek?.state?.isEnabled)) {
        window.turnOnStylePeek('inspect');
      }
      var dock = document.getElementById('sp-sidebar-dock');
      if (dock) dock.style.setProperty('display', ${hidden ? "'none'" : "'flex'"}, 'important');
      if (window.StylePeek && window.StylePeek.state) window.StylePeek.state.isDevToolsExternal = ${hidden};
      return true;
    })()`, () => {
      setStatus(hidden ? "On-page dock hidden — mobile canvas is 100% clear" : "On-page dock shown");
    });
  }

  // Tool mode buttons
  document.querySelectorAll("[data-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.mode;
      document.querySelectorAll("[data-mode]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      evalInPage(`(function(){
        if (typeof window.turnOnStylePeek === 'function') window.turnOnStylePeek(${JSON.stringify(mode)});
        var dock = document.getElementById('sp-sidebar-dock');
        if (dock) dock.style.setProperty('display', 'none', 'important');
        if (window.StylePeek && window.StylePeek.state) {
          window.StylePeek.state.isDevToolsExternal = true;
          window.StylePeek.state.useResponsiveUnits = ${$("chkResponsiveUnits").checked};
        }
      })()`, () => setStatus(`Mode: ${mode} (responsive vw/dvh active)`));
    });
  });

  let dockHidden = true;
  $("btnHideDock").addEventListener("click", () => {
    dockHidden = !dockHidden;
    $("btnHideDock").textContent = dockHidden ? "Show On-Page Dock" : "Hide On-Page Dock";
    setDockHidden(dockHidden);
  });

  $("btnSyncSel").addEventListener("click", () => {
    evalInPage(`(function(){
      if (typeof $0 !== 'undefined' && $0 && $0.nodeType === 1 && typeof window.selectElement === 'function') {
        if (!window.StylePeek?.state?.isEnabled && typeof window.turnOnStylePeek === 'function') window.turnOnStylePeek('inspect');
        var dock = document.getElementById('sp-sidebar-dock');
        if (dock) dock.style.setProperty('display', 'none', 'important');
        window.selectElement($0, false, false);
        return true;
      }
      return false;
    })()`, () => { refreshState(); setStatus("Synced with DevTools $0"); });
  });

  $("btnEditText").addEventListener("click", () => {
    evalInPage(`(function(){
      var el = (window.StylePeek?.state?.selectedEl) || (typeof $0 !== 'undefined' ? $0 : null);
      if (el && typeof window.startInlineTextEdit === 'function') window.startInlineTextEdit(el);
    })()`, () => setStatus("Inline text edit active"));
  });

  $("btnDelete").addEventListener("click", () => {
    evalInPage(`(function(){
      var el = (window.StylePeek?.state?.selectedEl) || (typeof $0 !== 'undefined' ? $0 : null);
      if (el && typeof window.deleteElementNode === 'function') window.deleteElementNode(el);
    })()`, () => { setStatus("Deleted element (Undo to restore)"); refreshState(); });
  });

  $("btnUndo").addEventListener("click", () => {
    evalInPage(`(function(){ if (typeof window.performUndo === 'function') window.performUndo(); })()`, () => {
      setStatus("Undid last change");
      refreshState();
    });
  });

  function applyStyleProp(prop, val) {
    if (!val) return;
    evalInPage(`(function(){
      var el = (window.StylePeek?.state?.selectedEl) || (typeof $0 !== 'undefined' ? $0 : null);
      if (!el || el.nodeType !== 1) return false;
      if (window.StylePeek?.state?.undoStack) {
        window.StylePeek.state.undoStack.push({ type: 'style', node: el, oldStyle: el.getAttribute('style') || '' });
      }
      el.style.setProperty(${JSON.stringify(prop)}, ${JSON.stringify(val)}, 'important');
      el.setAttribute('data-sp-responsive-edited', 'true');
      if (typeof window.updateSelectBox === 'function') window.updateSelectBox(el);
      return true;
    })()`, () => setStatus(`Applied ${prop}: ${val}`));
  }

  $("inpFontSize").addEventListener("change", (e) => applyStyleProp("font-size", e.target.value.trim()));
  $("selFontWeight").addEventListener("change", (e) => applyStyleProp("font-weight", e.target.value));
  $("inpColor").addEventListener("input", (e) => applyStyleProp("color", e.target.value));
  $("inpBg").addEventListener("input", (e) => applyStyleProp("background-color", e.target.value));
  $("inpWidth").addEventListener("change", (e) => applyStyleProp("width", e.target.value.trim()));
  $("inpRadius").addEventListener("change", (e) => applyStyleProp("border-radius", e.target.value.trim()));

  // Responsive Nudge in vw / dvh (1% per click)
  document.querySelectorAll("[data-nudge]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const dir = btn.dataset.nudge;
      const dx = dir === "left" ? -1 : dir === "right" ? 1 : 0;
      const dy = dir === "up" ? -1 : dir === "down" ? 1 : 0;
      evalInPage(`(function(){
        var el = (window.StylePeek?.state?.selectedEl) || (typeof $0 !== 'undefined' ? $0 : null);
        if (!el || el.nodeType !== 1) return;
        var vx = parseFloat(el.dataset.spVx || '0') + (${dx});
        var vy = parseFloat(el.dataset.spVy || '0') + (${dy});
        el.dataset.spVx = String(vx);
        el.dataset.spVy = String(vy);
        el.style.setProperty('translate', vx + 'vw ' + vy + 'dvh', 'important');
        el.setAttribute('data-sp-responsive-edited', 'true');
        if (typeof window.updateSelectBox === 'function') window.updateSelectBox(el);
      })()`, () => { setStatus(`Nudged (${dx}vw, ${dy}dvh)`); refreshState(); });
    });
  });

  $("btnResetPos").addEventListener("click", () => {
    evalInPage(`(function(){
      var el = (window.StylePeek?.state?.selectedEl) || (typeof $0 !== 'undefined' ? $0 : null);
      if (!el || el.nodeType !== 1) return;
      el.dataset.spVx = '0'; el.dataset.spVy = '0';
      el.style.removeProperty('translate');
      if (typeof window.updateSelectBox === 'function') window.updateSelectBox(el);
    })()`, () => setStatus("Reset responsive position"));
  });

  // Toggle responsive vw / dvh overlay badges on modified elements for AI screenshots
  $("btnStampOverlay").addEventListener("click", () => {
    evalInPage(`(function(){
      if (typeof window.spToggleResponsiveScreenshotOverlay === 'function') {
        return window.spToggleResponsiveScreenshotOverlay();
      }
      return false;
    })()`, (on) => setStatus(on ? "vw / dvh screenshot overlay ON (ready to screenshot!)" : "Screenshot overlay hidden"));
  });

  // Copy structured responsive layout spec (vw / dvh / clamp) to clipboard
  $("btnCopyResponsiveSpec").addEventListener("click", () => {
    evalInPage(`(function(){
      if (typeof window.spBuildResponsiveLayoutSpec === 'function') {
        return window.spBuildResponsiveLayoutSpec();
      }
      return '';
    })()`, async (spec) => {
      if (!spec) { setStatus("No responsive edits yet"); return; }
      try {
        await navigator.clipboard.writeText(spec);
        setStatus("Copied responsive vw/dvh layout spec to clipboard!");
      } catch {
        setStatus("Spec ready (copy from page)");
      }
    });
  });

  // Sync automatically whenever DevTools Elements selection changes
  try {
    chrome.devtools.panels.elements.onSelectionChanged.addListener(() => {
      refreshState();
    });
  } catch {}

  setDockHidden(true);
  refreshState();
  setInterval(refreshState, 1200);
})();
