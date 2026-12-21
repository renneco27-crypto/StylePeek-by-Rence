/**
 * StylePeek — Native Edge/Chrome Side Panel Controller
 * Controls the active webpage completely outside the mobile viewport.
 */
(function () {
  const $ = (id) => document.getElementById(id);
  const statusEl = $("statusMsg");
  let dockHidden = true;

  function setStatus(msg) {
    if (statusEl) statusEl.textContent = msg;
  }

  const urlParams = new URLSearchParams(location.search);
  const pinnedTabId = Number(urlParams.get("tabId") || 0) || null;

  async function resolveTargetTabId() {
    if (pinnedTabId) {
      try {
        const t = await chrome.tabs.get(pinnedTabId);
        if (t?.id) return t.id;
      } catch {}
    }
    const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const webTab = tabs.find(t => t.url && !t.url.startsWith("chrome-extension://"));
    if (webTab?.id) return webTab.id;
    const allActive = await chrome.tabs.query({ active: true });
    return allActive.find(t => t.url && !t.url.startsWith("chrome-extension://"))?.id || null;
  }

  async function runInActiveTab(func, args = []) {
    try {
      const tabId = await resolveTargetTabId();
      if (!tabId) return null;
      const [{ result } = {}] = await chrome.scripting.executeScript({
        target: { tabId },
        func,
        args
      });
      return result;
    } catch (e) {
      setStatus("Refresh tab once to connect Side Panel");
      return null;
    }
  }

  async function refreshState() {
    const info = await runInActiveTab(() => {
      const sp = window.StylePeek;
      const el = sp?.state?.selectedEl;
      const vw = window.innerWidth, vh = window.innerHeight;
      if (!el || el.nodeType !== 1) return { vw, vh, sel: null };
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const locked = el.getAttribute("data-sp-locked") === "true";
      return {
        vw, vh, locked,
        sel: el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (typeof el.className === "string" && el.className.trim() ? "." + el.className.trim().split(/\s+/).filter(c => !c.startsWith("sp-")).slice(0, 2).join(".") : ""),
        fontSizeDvh: ((parseFloat(cs.fontSize) / Math.max(1, vh)) * 100).toFixed(2) + "dvh",
        widthVw: ((r.width / Math.max(1, vw)) * 100).toFixed(1) + "vw",
        radius: cs.borderRadius || "0px"
      };
    });
    if (!info) return;
    $("vpBadge").textContent = `${info.vw}×${info.vh}`;
    if (info.sel) {
      $("selLabel").textContent = `${info.locked ? "[LOCKED] " : ""}${info.sel} · ${info.widthVw} · ${info.fontSizeDvh}`;
      $("btnLockEl").textContent = info.locked ? "Unlock" : "Lock";
      $("btnLockEl").classList.toggle("active", Boolean(info.locked));
      if (!$("inpFontSize").matches(":focus")) $("inpFontSize").value = info.fontSizeDvh;
      if (!$("inpWidth").matches(":focus")) $("inpWidth").value = info.widthVw;
      if (!$("inpRadius").matches(":focus")) $("inpRadius").value = info.radius;
    }
  }

  // Boot Studio with on-page dock hidden so mobile canvas is 100% clear
  async function syncDockHidden(hide) {
    dockHidden = hide;
    $("btnToggleDock").textContent = hide ? "Show Dock" : "Hide Dock";
    await runInActiveTab((shouldHide) => {
      if (typeof window.turnOnStylePeek === "function" && !window.StylePeek?.state?.isEnabled) {
        window.turnOnStylePeek("inspect");
      }
      const dock = document.getElementById("sp-sidebar-dock");
      if (dock) dock.style.setProperty("display", shouldHide ? "none" : "flex", "important");
      if (window.StylePeek?.state) {
        window.StylePeek.state.isDevToolsExternal = shouldHide;
        window.StylePeek.state.useResponsiveUnits = true;
      }
    }, [hide]);
  }

  document.querySelectorAll("[data-mode]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const mode = btn.dataset.mode;
      document.querySelectorAll("[data-mode]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      await runInActiveTab((m, hide) => {
        if (typeof window.turnOnStylePeek === "function") window.turnOnStylePeek(m);
        const dock = document.getElementById("sp-sidebar-dock");
        if (dock && hide) dock.style.setProperty("display", "none", "important");
        if (window.StylePeek?.state) window.StylePeek.state.useResponsiveUnits = true;
      }, [mode, dockHidden]);
      setStatus(`Mode: ${mode}`);
    });
  });

  $("btnToggleDock").addEventListener("click", () => syncDockHidden(!dockHidden));

  $("btnEditText").addEventListener("click", async () => {
    await runInActiveTab(() => {
      const el = window.StylePeek?.state?.selectedEl;
      if (el && typeof window.startInlineTextEdit === "function") window.startInlineTextEdit(el);
    });
    setStatus("Editing text inline on page");
  });

  $("btnLockEl").addEventListener("click", async () => {
    await runInActiveTab(() => {
      if (typeof window.spToggleLockElement === "function") window.spToggleLockElement();
    });
    refreshState();
  });

  $("btnDelete").addEventListener("click", async () => {
    await runInActiveTab(() => {
      const el = window.StylePeek?.state?.selectedEl;
      if (el && typeof window.deleteElementNode === "function") window.deleteElementNode(el);
    });
    setStatus("Deleted (Ctrl+Z or Undo to restore)");
    refreshState();
  });

  $("btnUndo").addEventListener("click", async () => {
    await runInActiveTab(() => { if (typeof window.performUndo === "function") window.performUndo(); });
    setStatus("Undid last change");
    refreshState();
  });

  $("btnResetEl").addEventListener("click", async () => {
    await runInActiveTab(() => { if (typeof window.spResetSelectedElement === "function") window.spResetSelectedElement(); });
    setStatus("Reset selected element styles");
    refreshState();
  });

  $("btnCloseStudio").addEventListener("click", async () => {
    await runInActiveTab(() => { if (typeof window.turnOffStylePeek === "function") window.turnOffStylePeek(); });
    setStatus("Studio turned off");
  });

  async function applyProp(prop, val) {
    if (!val) return;
    await runInActiveTab((p, v) => {
      const el = window.StylePeek?.state?.selectedEl;
      if (!el || el.nodeType !== 1) return;
      if (el.getAttribute("data-sp-locked") === "true") {
        if (window.showToast) window.showToast("Element is locked (Ctrl+` to unlock)");
        return;
      }
      if (window.StylePeek?.state?.undoStack) {
        window.StylePeek.state.undoStack.push({ type: "style", node: el, oldStyle: el.getAttribute("style") || "" });
      }
      el.style.setProperty(p, v, "important");
      el.setAttribute("data-sp-responsive-edited", "true");
      if (typeof window.updateSelectBox === "function") window.updateSelectBox(el);
    }, [prop, val]);
    setStatus(`Set ${prop}: ${val}`);
  }

  $("inpFontSize").addEventListener("change", (e) => applyProp("font-size", e.target.value.trim()));
  $("selFontWeight").addEventListener("change", (e) => applyProp("font-weight", e.target.value));
  $("inpColor").addEventListener("input", (e) => applyProp("color", e.target.value));
  $("inpBg").addEventListener("input", (e) => applyProp("background-color", e.target.value));
  $("inpWidth").addEventListener("change", (e) => applyProp("width", e.target.value.trim()));
  $("inpRadius").addEventListener("change", (e) => applyProp("border-radius", e.target.value.trim()));

  document.querySelectorAll("[data-nudge]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const dir = btn.dataset.nudge;
      const dx = dir === "left" ? -1 : dir === "right" ? 1 : 0;
      const dy = dir === "up" ? -1 : dir === "down" ? 1 : 0;
      await runInActiveTab((x, y) => {
        const el = window.StylePeek?.state?.selectedEl;
        if (!el || el.getAttribute("data-sp-locked") === "true") return;
        const vx = parseFloat(el.dataset.spVx || "0") + x;
        const vy = parseFloat(el.dataset.spVy || "0") + y;
        el.dataset.spVx = String(vx);
        el.dataset.spVy = String(vy);
        el.style.setProperty("translate", `${vx}vw ${vy}dvh`, "important");
        el.setAttribute("data-sp-responsive-edited", "true");
        if (typeof window.updateSelectBox === "function") window.updateSelectBox(el);
      }, [dx, dy]);
      refreshState();
    });
  });

  $("btnCenterEl").addEventListener("click", async () => {
    await runInActiveTab(() => {
      const el = window.StylePeek?.state?.selectedEl;
      if (!el || el.getAttribute("data-sp-locked") === "true") return;
      const curT = window.getElementTranslate ? window.getElementTranslate(el) : { x: 0, y: 0 };
      const r = el.getBoundingClientRect();
      const vw = document.documentElement.clientWidth || window.innerWidth;
      const dx = (vw - r.width) / 2 - r.left;
      if (window.setElementTranslate) window.setElementTranslate(el, curT.x + dx, curT.y);
      if (typeof window.updateSelectBox === "function") window.updateSelectBox(el);
    });
    setStatus("Centered horizontally on viewport");
  });

  $("btnStampOverlay").addEventListener("click", async () => {
    const on = await runInActiveTab(() => window.spToggleResponsiveScreenshotOverlay?.());
    setStatus(on ? "vw / dvh overlay ON — ready to screenshot!" : "Overlay hidden");
  });

  $("btnCopySpec").addEventListener("click", async () => {
    const spec = await runInActiveTab(() => window.spBuildResponsiveLayoutSpec?.() || "");
    if (spec) {
      try { await navigator.clipboard.writeText(spec); setStatus("Copied responsive vw/dvh spec!"); } catch {}
    }
  });

  syncDockHidden(true);
  refreshState();
  setInterval(refreshState, 1000);
})();
