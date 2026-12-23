/**
 * StylePeek Studio — Transform, Insert, Reorder & Undo Engine
 * js/sp_transform.js
 */

(function () {
  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;
  const state = SP.state;

  let codeModal = null;
  let codeModalBadge = null;
  let codeModalTitle = null;
  let codeModalImgRow = null;
  let codeModalImgUrl = null;
  let codeModalImgApply = null;
  let codeModalTextarea = null;
  let codeModalApply = null;
  let codeModalCancel = null;
  let codeModalClose = null;

  function ensureTransformAttached() {
    codeModal = document.getElementById("sp-code-modal");
    if (codeModal) {
      codeModalBadge = codeModal.querySelector("#sp-code-modal-badge");
      codeModalTitle = codeModal.querySelector("#sp-code-modal-title");
      codeModalImgRow = codeModal.querySelector("#sp-code-modal-img-row");
      codeModalImgUrl = codeModal.querySelector("#sp-code-modal-img-url");
      codeModalImgApply = codeModal.querySelector("#sp-code-modal-img-apply");
      codeModalTextarea = codeModal.querySelector("#sp-code-modal-textarea");
      codeModalApply = codeModal.querySelector("#sp-code-modal-apply");
      codeModalCancel = codeModal.querySelector("#sp-code-modal-cancel");
      codeModalClose = codeModal.querySelector("#sp-code-modal-close");
    }
  }

  /* ── Blank-Click Text Insert & Element Insertion ── */
  function insertElementIntoLiveSite(newEl, toastMsg) {
    if (!newEl) return;
    if (window.ensurePositioned) window.ensurePositioned(newEl);

    if (state.selectedEl && state.selectedEl.parentElement && (!window.isOwn || !window.isOwn(state.selectedEl.parentElement))) {
      if (state.isDeepLayerMode && state.selectedEl !== document.body && state.selectedEl !== document.documentElement) {
        state.selectedEl.insertBefore(newEl, state.selectedEl.firstChild);
      } else {
        state.selectedEl.insertAdjacentElement("afterend", newEl);
      }
    } else {
      let centerEl = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
      while (centerEl && ((window.isOwn && window.isOwn(centerEl)) || centerEl === document.documentElement || centerEl === document.body)) {
        centerEl = centerEl.parentElement;
      }
      if (centerEl && centerEl.parentElement && (!window.isOwn || !window.isOwn(centerEl.parentElement))) {
        centerEl.insertAdjacentElement("afterend", newEl);
      } else {
        const mainContainer = document.querySelector("main") || document.querySelector("#root") || document.querySelector("#__next") || document.body;
        mainContainer.appendChild(newEl);
      }
    }

    try {
      newEl.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (e) {}

    if (typeof window.selectElement === "function") window.selectElement(newEl);
    state.undoStack.push({ type: "insert", node: newEl, parent: newEl.parentElement });
    if (toastMsg && window.showToast) window.showToast(toastMsg);
  }

  function insertDroppedImage(src, clientX, clientY) {
    if (!src) return;
    const img = document.createElement("img");
    img.className = "sp-custom-element";
    img.src = src;
    img.alt = "Inserted Image";
    img.style.position = "absolute";
    img.style.left = Math.round(clientX + (window.scrollX || 0) - 80) + "px";
    img.style.top = Math.round(clientY + (window.scrollY || 0) - 80) + "px";
    img.style.maxWidth = "340px";
    img.style.height = "auto";
    img.style.borderRadius = "8px";
    img.style.boxShadow = "0 8px 24px rgba(28,28,30,0.18)";
    img.style.display = "inline-block";
    img.style.zIndex = state.isDeepLayerMode ? "0" : "10000";
    img.style.cursor = "move";

    document.body.appendChild(img);
    if (window.ensurePositioned) window.ensurePositioned(img);
    state.undoStack.push({ type: "insert", node: img, parent: document.body });
    if (typeof window.selectElement === "function") window.selectElement(img);
    if (window.spPlayKeyClick) window.spPlayKeyClick(240);
    if (window.showToast) window.showToast("Image placed on page — drag anywhere or stretch corners");
  }

  function insertNewTextAt(clientX, clientY, container) {
    const p = document.createElement("p");
    p.className = "sp-custom-element";
    p.textContent = "New Text";
    p.style.position = "absolute";
    p.style.left = Math.round(clientX + (window.scrollX || 0)) + "px";
    p.style.top = Math.round(clientY + (window.scrollY || 0)) + "px";
    p.style.fontSize = "18px";
    p.style.fontWeight = "600";
    p.style.color = "#1C1C1E";
    p.style.margin = "0";
    p.style.padding = "4px 8px";
    p.style.borderRadius = "4px";
    p.style.zIndex = state.isDeepLayerMode ? "0" : "10000";
    p.style.cursor = "text";
    p.style.minWidth = "60px";

    const targetParent = (container && container.nodeType === 1 && (!window.isOwn || !window.isOwn(container))) ? container : document.body;
    targetParent.appendChild(p);

    if (window.ensurePositioned) window.ensurePositioned(p);
    state.undoStack.push({ type: "insert", node: p, parent: targetParent });
    // Single-shot Add Text: automatically exit Add mode so user must click '+' again for another text
    state.activeToolMode = "inspect";
    if (typeof window.syncDockUI === "function") window.syncDockUI("inspect");
    if (typeof window.selectElement === "function") window.selectElement(p);
    if (window.spPlayKeyClick) window.spPlayKeyClick(200);
    if (window.showToast) window.showToast("Text inserted — double-click to edit (click + again to add another)");
  }

  /* ── Sleek Code Transform Modal ── */
  function openCodeModal(target) {
    ensureTransformAttached();
    const el = target || state.selectedEl || window.__spLastH2DElement;
    if (!el || (window.isOwn && window.isOwn(el)) || (window.isPageRootOrFullWrapper && window.isPageRootOrFullWrapper(el))) {
      if (window.showToast) window.showToast("Select an element to transform code");
      return;
    }

    const root = document.getElementById("sp-root");
    if (root && root.style.display === "none") {
      root.style.setProperty("display", "block", "important");
    }

    if (typeof window.closeAllPopups === "function") window.closeAllPopups("codeModal");

    const tag = el.tagName.toLowerCase();
    if (codeModalBadge) codeModalBadge.textContent = `<${tag}>`;
    if (codeModalTitle) {
      codeModalTitle.textContent = tag === "img" ? "Transform Image Code & URL" : (tag === "button" ? "Transform Button Code" : "Transform Element Code");
    }

    if (codeModalImgRow) codeModalImgRow.style.display = "flex";
    if (codeModalImgUrl) {
      if (tag === "img") {
        codeModalImgUrl.value = el.currentSrc || el.src || el.getAttribute("src") || "";
      } else {
        const bgMatch = (window.getComputedStyle(el).backgroundImage || "").match(/url\(["']?([^"')]+)["']?\)/i);
        codeModalImgUrl.value = bgMatch ? bgMatch[1] : "";
      }
    }
    const fontInput = codeModal?.querySelector("#sp-code-modal-font-input");
    const fontSelect = codeModal?.querySelector("#sp-code-modal-font-select");
    if (fontInput) {
      const fam = (window.getComputedStyle(el).fontFamily || "").split(",")[0].replace(/["']/g, "").trim();
      fontInput.value = fam;
      if (fontSelect) fontSelect.value = Array.from(fontSelect.options).some(o => o.value === fam) ? fam : "";
    }

    if (codeModalTextarea) {
      const clone = el.cloneNode(true);
      clone.classList.remove("sp-multi-selected", "sp-front-passthrough", "sp-layer-isolated");
      clone.querySelectorAll("#sp-root, [id^='sp-'], [class^='sp-']").forEach(n => n.remove());
      codeModalTextarea.value = clone.outerHTML || el.outerHTML || el.textContent || "";
    }

    if (codeModal) {
      codeModal.style.display = "flex";
      if (window.spPlayKeyClick) window.spPlayKeyClick(200);
      setTimeout(() => { codeModalTextarea?.focus(); }, 50);
    }
  }

  function closeCodeModal() {
    if (codeModal) codeModal.style.display = "none";
  }

  function applyCodeModalTransform() {
    if (!state.selectedEl) return;
    const newCode = (codeModalTextarea?.value || "").trim();
    if (!newCode) return;
    executeElementTransform(state.selectedEl, newCode, true);
  }

  /* ── Robust HTML Snippet & Document Parser ── */
  function parseTransformedHtml(newCode, refEl) {
    const raw = (newCode || "").trim();
    if (!raw) return null;

    const parser = new DOMParser();
    const doc = parser.parseFromString(raw, "text/html");

    const styles = doc.querySelectorAll("style");
    styles.forEach(s => {
      if (s.textContent.trim()) {
        const pageStyle = document.createElement("style");
        pageStyle.textContent = s.textContent;
        document.head.appendChild(pageStyle);
      }
    });

    const isVisual = el => el && el.nodeType === Node.ELEMENT_NODE &&
      !["META", "SCRIPT", "TITLE", "LINK", "HEAD", "HTML", "BASE"].includes(el.tagName.toUpperCase());

    const bodyElements = Array.from(doc.body.children).filter(isVisual);
    if (bodyElements.length === 1) {
      return document.importNode(bodyElements[0], true);
    }
    if (bodyElements.length > 1) {
      const wrapperTag = refEl && refEl.tagName && !["IMG", "INPUT", "HR", "BR"].includes(refEl.tagName.toUpperCase())
        ? refEl.tagName.toLowerCase()
        : "div";
      const wrapper = document.createElement(wrapperTag);
      bodyElements.forEach(el => wrapper.appendChild(document.importNode(el, true)));
      return wrapper;
    }

    const allVisual = Array.from(doc.querySelectorAll("*")).filter(isVisual);
    if (allVisual.length === 1) {
      return document.importNode(allVisual[0], true);
    }
    if (allVisual.length > 1) {
      const topVisual = allVisual.find(el => el.parentElement === doc.body || el.parentElement === doc.documentElement) || allVisual[0];
      return document.importNode(topVisual, true);
    }

    const textContent = (doc.body.textContent || "").trim();
    return { isPlainText: true, text: textContent || raw };
  }

  function executeElementTransform(oldEl, newCode, isModal = false) {
    if (!oldEl) return;
    const parent = oldEl.parentElement;
    if (!parent || (window.isOwn && window.isOwn(parent))) {
      if (window.showToast) window.showToast("Cannot transform root container");
      return;
    }

    const parsed = parseTransformedHtml(newCode, oldEl);
    if (!parsed) {
      if (window.showToast) window.showToast("No valid content to apply");
      return;
    }

    if (parsed.isPlainText) {
      const oldText = oldEl.innerText || oldEl.textContent;
      state.undoStack.push({
        type: "text",
        node: oldEl,
        oldText: oldText,
        newText: parsed.text
      });
      oldEl.textContent = parsed.text;
      if (typeof window.updateSelectBox === "function") window.updateSelectBox(oldEl);
      if (window.spPlayKeyClick) window.spPlayKeyClick(210);
      if (isModal) closeCodeModal();
      if (window.showToast) window.showToast("Element text updated live");
      return;
    }

    const newEl = parsed;
    if (["META", "HEAD", "TITLE"].includes(newEl.tagName.toUpperCase())) {
      if (window.showToast) window.showToast("Cannot replace with headless meta/head element");
      return;
    }

    const trans = window.getElementTranslate ? window.getElementTranslate(oldEl) : { x: 0, y: 0 };
    if (trans.x !== 0 || trans.y !== 0) {
      if (window.setElementTranslate) window.setElementTranslate(newEl, trans.x, trans.y);
    }
    const nextSib = oldEl.nextElementSibling;
    state.undoStack.push({
      type: "transform",
      oldEl: oldEl,
      newEl: newEl,
      parent: parent,
      nextSibling: nextSib
    });

    parent.replaceChild(newEl, oldEl);
    state.selectedEl = newEl;
    if (typeof window.selectElement === "function") window.selectElement(newEl);
    if (window.spPlayKeyClick) window.spPlayKeyClick(220);
    if (isModal) closeCodeModal();
    if (window.showToast) window.showToast("Transformed element into new HTML structure");
  }

  function applyElementTransform() {
    const area = document.getElementById("sp-transform-code");
    if (!area || !state.selectedEl) return;
    const code = area.value.trim();
    if (!code) return;
    executeElementTransform(state.selectedEl, code, false);
  }

  /* ── Persistent DOM Deletion Engine (Survives Refresh & SPA Re-renders, Undoable with Ctrl+Z) ── */
  const PERSIST_DELETE_PREFIX = "sp_persisted_deletes::";
  const PERSIST_CHROME_KEY = "sp_persisted_deletes_map";
  let deleteObserver = null;
  let deleteObserverScheduled = false;
  let isApplyingPersistedDeletes = false;
  let persistedDeletesMemory = null;

  function getPageDeleteKey() {
    try {
      return PERSIST_DELETE_PREFIX + location.origin + location.pathname;
    } catch {
      return PERSIST_DELETE_PREFIX + "default";
    }
  }

  function cssEscapeIdent(str) {
    if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
      return CSS.escape(str);
    }
    return String(str).replace(/([ !"#$%&'()*+,./:;<=>?@[\\\]^`{|}~])/g, "\\$1");
  }

  function buildStructuralPath(el) {
    const parts = [];
    let cur = el;
    let depth = 0;
    while (cur && cur.nodeType === 1 && cur !== document.documentElement && depth < 32) {
      const tag = cur.tagName.toLowerCase();
      if (tag === "body") {
        parts.unshift("body");
        break;
      }
      const parent = cur.parentElement;
      if (!parent) {
        parts.unshift(tag);
        break;
      }
      let idx = 1;
      let sib = cur.previousElementSibling;
      while (sib) {
        if (sib.tagName === cur.tagName) idx++;
        sib = sib.previousElementSibling;
      }
      parts.unshift(`${tag}:nth-of-type(${idx})`);
      cur = parent;
      depth++;
    }
    return parts.join(" > ");
  }

  function buildDurableSelectors(el) {
    const fallbackSelector = buildStructuralPath(el);
    let primarySelector = fallbackSelector;

    try {
      // Prefer stable unique ID (skip ephemeral React/Radix IDs like ":r1:")
      if (el.id && !/^:r[0-9a-z]+:$/i.test(el.id) && el.id.length < 80) {
        const idSel = "#" + cssEscapeIdent(el.id);
        if (document.querySelectorAll(idSel).length === 1) {
          primarySelector = idSel;
          return { selector: primarySelector, fallbackSelector };
        }
      }
      // Prefer unique data-testid / data-cy / aria-label if unique on page
      const stableAttrs = ["data-testid", "data-test", "data-cy", "data-component", "aria-label"];
      for (const attr of stableAttrs) {
        const val = el.getAttribute && el.getAttribute(attr);
        if (val && val.length > 0 && val.length < 100) {
          const attrSel = `${el.tagName.toLowerCase()}[${attr}="${val.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"]`;
          if (document.querySelectorAll(attrSel).length === 1) {
            primarySelector = attrSel;
            return { selector: primarySelector, fallbackSelector };
          }
        }
      }
    } catch {}

    return { selector: primarySelector, fallbackSelector };
  }

  function readPersistedDeletesSync() {
    try {
      const raw = localStorage.getItem(getPageDeleteKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          persistedDeletesMemory = parsed;
          return parsed;
        }
      }
    } catch {}
    return Array.isArray(persistedDeletesMemory) ? persistedDeletesMemory.slice() : [];
  }

  function writePersistedDeletes(entries) {
    const key = getPageDeleteKey();
    const list = Array.isArray(entries) ? entries.slice(-150) : [];
    persistedDeletesMemory = list.slice();
    try {
      if (list.length === 0) {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, JSON.stringify(list));
      }
    } catch {}

    try {
      if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get([PERSIST_CHROME_KEY], res => {
          if (chrome.runtime && chrome.runtime.lastError) return;
          const map = (res && res[PERSIST_CHROME_KEY] && typeof res[PERSIST_CHROME_KEY] === "object")
            ? { ...res[PERSIST_CHROME_KEY] }
            : {};
          if (list.length === 0) {
            delete map[key];
          } else {
            map[key] = list;
          }
          chrome.storage.local.set({ [PERSIST_CHROME_KEY]: map });
        });
      }
    } catch {}
  }

  function persistDeleteEntry(entry) {
    const list = readPersistedDeletesSync();
    list.push(entry);
    writePersistedDeletes(list);
    ensureDeleteObserver();
  }

  function removePersistedDeleteById(id) {
    if (!id) return false;
    const list = readPersistedDeletesSync();
    const next = list.filter(item => item && item.id !== id);
    if (next.length === list.length) return false;
    writePersistedDeletes(next);
    if (next.length === 0) stopDeleteObserver();
    return true;
  }

  function hasPersistedDeletes() {
    return readPersistedDeletesSync().length > 0;
  }

  function findMatchingElementForDeleteEntry(entry) {
    if (!entry) return null;
    const candidates = [entry.selector, entry.fallbackSelector].filter(Boolean);
    for (const sel of candidates) {
      try {
        const el = document.querySelector(sel);
        if (!el) continue;
        if (el === document.documentElement || el === document.body) continue;
        if (window.isOwn && window.isOwn(el)) continue;
        if (window.isPageRootOrFullWrapper && window.isPageRootOrFullWrapper(el)) continue;
        return el;
      } catch {}
    }
    return null;
  }

  function applyPersistedDeletesPass() {
    if (isApplyingPersistedDeletes) return 0;
    const entries = readPersistedDeletesSync();
    if (!entries.length) {
      stopDeleteObserver();
      return 0;
    }

    isApplyingPersistedDeletes = true;
    let removedCount = 0;
    try {
      for (const entry of entries) {
        const el = findMatchingElementForDeleteEntry(entry);
        if (!el || !el.parentNode) continue;

        const parent = el.parentNode;
        const next = el.nextSibling;
        el.remove();
        removedCount++;

        // Update existing undo entry for this persistedId or push a new one so Ctrl+Z restores it
        const existingIdx = state.undoStack.findIndex(a => a && a.type === "delete" && a.persistedId === entry.id);
        const undoRecord = {
          type: "delete",
          node: el,
          parent,
          next,
          persistedId: entry.id,
          selector: entry.selector,
          fallbackSelector: entry.fallbackSelector
        };
        if (existingIdx >= 0) {
          state.undoStack[existingIdx] = undoRecord;
        } else {
          state.undoStack.push(undoRecord);
        }
      }
    } finally {
      isApplyingPersistedDeletes = false;
    }
    return removedCount;
  }

  function ensureDeleteObserver() {
    if (deleteObserver || !document.documentElement) return;
    deleteObserver = new MutationObserver(() => {
      if (isApplyingPersistedDeletes || deleteObserverScheduled) return;
      if (!readPersistedDeletesSync().length) {
        stopDeleteObserver();
        return;
      }
      deleteObserverScheduled = true;
      requestAnimationFrame(() => {
        deleteObserverScheduled = false;
        applyPersistedDeletesPass();
      });
    });
    deleteObserver.observe(document.documentElement, { childList: true, subtree: true });
  }

  function stopDeleteObserver() {
    if (deleteObserver) {
      try { deleteObserver.disconnect(); } catch {}
      deleteObserver = null;
    }
    deleteObserverScheduled = false;
  }

  function hydratePersistedDeletesOnLoad() {
    const syncEntries = readPersistedDeletesSync();
    if (syncEntries.length > 0) {
      applyPersistedDeletesPass();
      ensureDeleteObserver();
    }

    // Also check chrome.storage.local in case the page cleared localStorage
    try {
      if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
        const key = getPageDeleteKey();
        chrome.storage.local.get([PERSIST_CHROME_KEY], res => {
          if (chrome.runtime && chrome.runtime.lastError) return;
          const map = res && res[PERSIST_CHROME_KEY];
          const remoteEntries = map && Array.isArray(map[key]) ? map[key] : [];
          if (!remoteEntries.length) return;

          const current = readPersistedDeletesSync();
          const seenIds = new Set(current.map(e => e && e.id));
          let merged = false;
          for (const item of remoteEntries) {
            if (item && item.id && !seenIds.has(item.id)) {
              current.push(item);
              seenIds.add(item.id);
              merged = true;
            }
          }
          if (merged) {
            persistedDeletesMemory = current.slice();
            try { localStorage.setItem(key, JSON.stringify(current)); } catch {}
          }
          if (current.length > 0) {
            applyPersistedDeletesPass();
            ensureDeleteObserver();
          }
        });
      }
    } catch {}
  }

  function clearPersistedDeletesForPage() {
    writePersistedDeletes([]);
    stopDeleteObserver();
  }

  function deleteElementNode(target) {
    const el = target || state.selectedEl;
    if (!el || (window.isOwn && window.isOwn(el))) return;
    if (el.getAttribute && el.getAttribute("data-sp-locked") === "true") {
      if (window.showToast) window.showToast("Element is locked (Ctrl+` to unlock)");
      return;
    }
    if (window.isPageRootOrFullWrapper && window.isPageRootOrFullWrapper(el)) {
      if (window.showToast) window.showToast("Cannot delete page root container");
      return;
    }

    // Capture durable selectors BEFORE removing from DOM so nth-of-type indices are exact
    const { selector, fallbackSelector } = buildDurableSelectors(el);
    const parent = el.parentNode;
    const next = el.nextSibling;
    const parentSel = (parent && parent.nodeType === 1) ? buildStructuralPath(parent) : "";
    const childIdx = (parent && parent.children) ? Array.from(parent.children).indexOf(el) : -1;
    let outerHtmlSnap = "";
    try {
      outerHtmlSnap = (el.outerHTML || "").slice(0, 65536);
    } catch {}
    const persistedId = `spdel_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const entry = {
      id: persistedId,
      selector,
      fallbackSelector,
      parentSelector: parentSel,
      childIndex: childIdx,
      html: outerHtmlSnap,
      tag: (el.tagName || "").toLowerCase(),
      textHint: (el.textContent || "").trim().slice(0, 60),
      deletedAt: Date.now()
    };

    state.undoStack.push({
      type: "delete",
      node: el,
      parent,
      next,
      persistedId,
      selector,
      fallbackSelector,
      parentSelector: parentSel,
      childIndex: childIdx,
      html: outerHtmlSnap
    });

    el.remove();
    persistDeleteEntry(entry);

    if (el === state.selectedEl) {
      state.selectedEl = null;
      const selectBox = document.getElementById("sp-select-box");
      if (selectBox) selectBox.style.display = "none";
      if (typeof window.closeAllPopups === "function") window.closeAllPopups();
    }
    if (window.spPlayKeyClick) window.spPlayKeyClick(140);
    if (window.showToast) window.showToast("Element deleted & persisted (Ctrl+Z to undo, even after refresh)");
  }

  function copySelectedElement() {
    if (!state.selectedEl) return;
    SP.clipboardElement = state.selectedEl.cloneNode(true);
    if (window.showToast) window.showToast("Element copied (Ctrl+V to paste)");
  }

  function cutElementNodeTemporary(target) {
    const el = target || state.selectedEl || SP.lastSelectedEl;
    if (!el || !document.contains(el) || (window.isOwn && window.isOwn(el))) return;
    if (el.getAttribute && el.getAttribute("data-sp-locked") === "true") {
      if (window.showToast) window.showToast("Element is locked (Ctrl+` to unlock)");
      return;
    }
    if (window.isPageRootOrFullWrapper && window.isPageRootOrFullWrapper(el)) {
      if (window.showToast) window.showToast("Cannot cut page root container");
      return;
    }

    // Copy to clipboard so Ctrl+V can paste it elsewhere
    SP.clipboardElement = el.cloneNode(true);

    const parent = el.parentNode;
    const next = el.nextSibling;

    // Push temporary delete onto undoStack WITHOUT persisting to localStorage / chrome.storage
    state.undoStack.push({
      type: "delete",
      node: el,
      parent,
      next,
      persistedId: null
    });

    el.remove();

    if (el === state.selectedEl) {
      state.selectedEl = null;
      const selectBox = document.getElementById("sp-select-box");
      if (selectBox) selectBox.style.setProperty("display", "none", "important");
      if (typeof window.closeAllPopups === "function") window.closeAllPopups();
    }
    if (window.spPlayKeyClick) window.spPlayKeyClick(160);
    if (window.showToast) window.showToast("Element cut temporarily (Ctrl+V to paste, Ctrl+Z to undo, refresh restores)");
  }

  function pasteClipboardElement() {
    if (!SP.clipboardElement) return;
    const clone = SP.clipboardElement.cloneNode(true);
    insertElementIntoLiveSite(clone, "Pasted duplicate element");
  }

  /* ── 5-Layer Bounded Array Reordering ── */
  function getLocalLayerStack(el) {
    if (!el || !el.parentElement || (window.isOwn && window.isOwn(el))) return { parent: null, stack: [] };
    const parent = el.parentElement;

    const siblings = Array.from(parent.children).filter(c => {
      if (!c || (window.isOwn && window.isOwn(c))) return false;
      if (["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(c.tagName)) return false;
      const cs = window.getComputedStyle(c);
      if (cs.display === "none") return false;
      return true;
    });

    if (siblings.length <= 5) {
      return { parent, stack: siblings };
    }

    const idx = siblings.indexOf(el);
    let start = Math.max(0, idx - 2);
    let end = Math.min(siblings.length, start + 5);
    if (end - start < 5) start = Math.max(0, end - 5);
    return { parent, stack: siblings.slice(start, end) };
  }

  function moveElementToBackArray(el) {
    if (!el || (window.isOwn && window.isOwn(el))) return;
    const { parent, stack } = getLocalLayerStack(el);
    if (!parent || !stack.length) {
      if (window.showToast) window.showToast("Cannot reorder element");
      return;
    }

    if (window.spPlayKeyClick) window.spPlayKeyClick(150);

    const undoItems = stack.map(node => ({
      node,
      oldZ: node.style.zIndex,
      nextSibling: node.nextElementSibling,
      parent: node.parentElement
    }));
    state.undoStack.push({
      type: "layer-reorder",
      items: undoItems
    });

    const newStack = stack.filter(node => node !== el);
    newStack.unshift(el);

    newStack.forEach((node, i) => {
      if (window.ensurePositioned) window.ensurePositioned(node);
      const layerNum = i + 1;
      node.style.setProperty("z-index", String(layerNum), "important");
    });

    const nextInStack = newStack[1];
    if (nextInStack && nextInStack.parentElement === parent) {
      parent.insertBefore(el, nextInStack);
    } else {
      parent.insertBefore(el, parent.firstChild);
    }

    if (typeof window.updateSelectBox === "function") window.updateSelectBox(el);
    if (window.showToast) window.showToast(`Moved to back (Layer 1 of ${newStack.length} in layer array)`);
  }

  function bringElementToFrontArray(el) {
    if (!el || (window.isOwn && window.isOwn(el))) return;
    const { parent, stack } = getLocalLayerStack(el);
    if (!parent || !stack.length) {
      if (window.showToast) window.showToast("Cannot reorder element");
      return;
    }

    if (window.spPlayKeyClick) window.spPlayKeyClick(185);

    const undoItems = stack.map(node => ({
      node,
      oldZ: node.style.zIndex,
      nextSibling: node.nextElementSibling,
      parent: node.parentElement
    }));
    state.undoStack.push({
      type: "layer-reorder",
      items: undoItems
    });

    const newStack = stack.filter(node => node !== el);
    newStack.push(el);

    newStack.forEach((node, i) => {
      if (window.ensurePositioned) window.ensurePositioned(node);
      const layerNum = i + 1;
      node.style.setProperty("z-index", String(layerNum), "important");
    });

    const prevInStack = newStack[newStack.length - 2];
    if (prevInStack && prevInStack.nextElementSibling) {
      parent.insertBefore(el, prevInStack.nextElementSibling);
    } else {
      parent.appendChild(el);
    }

    if (typeof window.updateSelectBox === "function") window.updateSelectBox(el);
    if (window.showToast) window.showToast(`Brought to front (Layer ${newStack.length} of ${newStack.length} in layer array)`);
  }

  function sendElementToBack(el) {
    moveElementToBackArray(el);
  }

  function bringElementToFront(el) {
    bringElementToFrontArray(el);
  }

  /* ── Undo Stack Engine ── */
  function performUndo() {
    if (window.spPlayKeyClick) window.spPlayKeyClick(150);
    if (!state.undoStack.length) {
      // Fallback: if user refreshed and a persisted deletion hasn't mounted yet, remove its rule & re-insert saved HTML if available
      const persisted = readPersistedDeletesSync();
      if (persisted.length > 0) {
        const last = persisted.pop();
        writePersistedDeletes(persisted);
        if (persisted.length === 0) stopDeleteObserver();
        if (last && last.html) {
          try {
            const tpl = document.createElement("template");
            tpl.innerHTML = last.html;
            const restored = tpl.content.firstElementChild;
            const parent = (last.parentSelector ? document.querySelector(last.parentSelector) : null) || document.body;
            if (restored && parent) {
              const ref = (typeof last.childIndex === "number" && last.childIndex >= 0 && last.childIndex < parent.children.length)
                ? parent.children[last.childIndex]
                : null;
              parent.insertBefore(restored, ref);
              if (state.isEnabled && typeof window.selectElement === "function") window.selectElement(restored, false, false);
              if (window.showToast) window.showToast(`Restored deleted <${last.tag || "element"}>`);
              return;
            }
          } catch {}
        }
        if (window.showToast) window.showToast(`Removed persisted delete for <${last.tag || "element"}> (refresh to reload)`);
        return;
      }
      if (window.showToast) window.showToast("Nothing to undo");
      return;
    }
    const action = state.undoStack.pop();
    state.redoStack = state.redoStack || [];

    // Capture current post-edit state so Ctrl+Y can redo cleanly
    if (action.type === "style" && action.node) {
      action.redoStyle = action.node.getAttribute("style") || "";
    } else if (action.type === "text" && action.node) {
      action.redoHtml = action.node.innerHTML;
      action.redoText = action.node.innerText;
    } else if (action.type === "move" && action.node) {
      action.redoTranslate = window.getElementTranslate ? { ...window.getElementTranslate(action.node) } : { x: 0, y: 0 };
    } else if (action.type === "resize" && action.node) {
      if (action.beforeSnapshot && window.captureResizeSnapshot) {
        action.afterSnapshot = window.captureResizeSnapshot(action.node, action.extraNodes || []);
      } else {
        action.redoW = action.node.style.width;
        action.redoH = action.node.style.height;
        action.redoTranslate = window.getElementTranslate ? { ...window.getElementTranslate(action.node) } : { x: 0, y: 0 };
      }
    } else if (action.type === "attr" && action.node) {
      action.redoVal = action.node.getAttribute(action.attr);
    }
    state.redoStack.push(action);

    if (action.type === "insert") {
      if (action.node && action.node.parentNode) {
        if (state.selectedEl === action.node && typeof window.clearSelection === "function") {
          window.clearSelection();
        }
        action.node.remove();
      }
      if (window.showToast) window.showToast("Undid inserted element");
    } else if (action.type === "delete") {
      // Remove from persistent storage FIRST so MutationObserver does not re-delete it
      if (action.persistedId) {
        removePersistedDeleteById(action.persistedId);
      }
      if (action.node) {
        const parent = (action.parent && action.parent.isConnected)
          ? action.parent
          : ((action.parentSelector ? document.querySelector(action.parentSelector) : null) || document.body);
        if (parent) {
          const refNode = (action.next && action.next.parentNode === parent) ? action.next : null;
          parent.insertBefore(action.node, refNode);
          if (state.isEnabled && typeof window.selectElement === "function") {
            window.selectElement(action.node, false, false);
          }
        }
      }
      if (window.showToast) window.showToast("Restored deleted element");
    } else if (action.type === "smart-cut") {
      if (action.cloneEl && action.cloneEl.parentNode) action.cloneEl.remove();
      if (action.maskEl && action.maskEl.parentNode) action.maskEl.remove();
      if (action.originalEl) {
        if (action.oldMask) action.originalEl.style.setProperty("mask", action.oldMask);
        else action.originalEl.style.removeProperty("mask");
        if (action.oldWebkitMask) action.originalEl.style.setProperty("-webkit-mask", action.oldWebkitMask);
        else action.originalEl.style.removeProperty("-webkit-mask");
        if (state.isEnabled && typeof window.selectElement === "function") {
          window.selectElement(action.originalEl, false, false);
        }
      }
      if (window.showToast) window.showToast("Undid Smart Cut");
    } else if (action.type === "align" && action.node) {
      action.node.style.display = action.oldDisplay || "";
      action.node.style.justifyContent = action.oldJustify || "";
      action.node.style.alignItems = action.oldAlign || "";
      action.node.style.textAlign = action.oldTextAlign || "";
      if (typeof window.updateSelectBox === "function") window.updateSelectBox(action.node);
      if (window.showToast) window.showToast("Restored previous alignment");
    } else if (action.type === "attr" && action.node) {
      if (action.oldVal === null || action.oldVal === undefined) action.node.removeAttribute(action.attr);
      else action.node.setAttribute(action.attr, action.oldVal);
      if (typeof window.updateSelectBox === "function") window.updateSelectBox(action.node);
      if (window.showToast) window.showToast("Restored previous attribute");
    } else if ((action.type === "html" || action.type === "transform") && action.parent) {
      if (action.nextSibling && action.nextSibling.parentElement === action.parent) {
        action.parent.insertBefore(action.oldEl, action.nextSibling);
        if (action.newEl && action.newEl.parentElement === action.parent) {
          action.newEl.remove();
        }
      } else {
        if (action.newEl && action.newEl.parentElement === action.parent) {
          action.parent.replaceChild(action.oldEl, action.newEl);
        } else {
          action.parent.appendChild(action.oldEl);
        }
      }
      state.selectedEl = action.oldEl;
      if (typeof window.selectElement === "function") window.selectElement(state.selectedEl);
      if (window.showToast) window.showToast("Restored previous code");
    } else if (action.type === "style" && action.node) {
      if (action.oldStyle) {
        action.node.setAttribute("style", action.oldStyle);
      } else {
        action.node.removeAttribute("style");
      }
      if (window.ensurePositioned) window.ensurePositioned(action.node);
      if (typeof window.selectElement === "function") window.selectElement(action.node);
      if (window.showToast) window.showToast("Restored previous CSS styles");
    } else if (action.type === "text" && action.node) {
      if (action.oldHtml !== undefined) {
        action.node.innerHTML = action.oldHtml;
      } else if (action.oldText !== undefined) {
        action.node.innerText = action.oldText;
      }
      if (typeof window.updateSelectBox === "function") window.updateSelectBox(action.node);
      if (window.showToast) window.showToast("Restored original text");
    } else if (action.type === "move" && action.node) {
      const prev = action.oldTranslate || { x: 0, y: 0 };
      if (window.setElementTranslate) window.setElementTranslate(action.node, prev.x, prev.y);
      if (typeof window.updateSelectBox === "function") window.updateSelectBox(action.node);
      if (window.showToast) window.showToast("Restored original position");
    } else if (action.type === "multi-move" && Array.isArray(action.items)) {
      for (const item of action.items) {
        if (item.el && window.setElementTranslate) {
          window.setElementTranslate(item.el, item.oldX, item.oldY);
        }
      }
      if (typeof window.updateMultiSelectUI === "function") window.updateMultiSelectUI();
      if (window.showToast) window.showToast(`Restored positions of ${action.items.length} elements`);
    } else if (action.type === "resize" && action.node) {
      if (action.beforeSnapshot && window.restoreResizeSnapshot) {
        window.restoreResizeSnapshot(action.beforeSnapshot);
      } else {
        action.node.style.width = action.oldW;
        action.node.style.height = action.oldH;
        if (action.oldTranslate && window.setElementTranslate) {
          window.setElementTranslate(action.node, action.oldTranslate.x, action.oldTranslate.y);
        }
        if (typeof window.updateSelectBox === "function") window.updateSelectBox(action.node);
      }
      if (window.showToast) window.showToast("Restored original dimensions");
    } else if (action.type === "layer-reorder" && Array.isArray(action.items)) {
      for (const item of action.items) {
        if (item.node && item.parent) {
          item.parent.insertBefore(item.node, item.nextSibling || null);
          if (item.oldZ) item.node.style.zIndex = item.oldZ;
          else item.node.style.removeProperty("z-index");
        }
      }
      if (state.selectedEl && typeof window.updateSelectBox === "function") window.updateSelectBox(state.selectedEl);
      if (window.showToast) window.showToast("Restored layer order");
    }
  }

  /* ── Redo Stack Engine (Ctrl+Y / Ctrl+Shift+Z) ── */
  function performRedo() {
    if (window.spPlayKeyClick) window.spPlayKeyClick(185);
    state.redoStack = state.redoStack || [];
    if (!state.redoStack.length) {
      if (window.showToast) window.showToast("Nothing to redo");
      return;
    }
    const action = state.redoStack.pop();
    state.undoStack.push(action);

    if (action.type === "delete" && action.node) {
      action.node.remove();
      if (state.selectedEl === action.node) {
        state.selectedEl = null;
        const sb = document.getElementById("sp-select-box");
        if (sb) sb.style.setProperty("display", "none", "important");
      }
      if (window.showToast) window.showToast("Redid delete/cut");
    } else if (action.type === "insert" && action.node) {
      const parent = (action.parent && action.parent.isConnected) ? action.parent : document.body;
      if (parent) parent.appendChild(action.node);
      if (state.isEnabled && typeof window.selectElement === "function") window.selectElement(action.node, false, false);
      if (window.showToast) window.showToast("Redid insert");
    } else if (action.type === "style" && action.node) {
      if (action.redoStyle) action.node.setAttribute("style", action.redoStyle);
      else action.node.removeAttribute("style");
      if (typeof window.updateSelectBox === "function") window.updateSelectBox(action.node);
      if (window.showToast) window.showToast("Redid style change");
    } else if (action.type === "text" && action.node) {
      if (action.redoHtml !== undefined) action.node.innerHTML = action.redoHtml;
      else if (action.redoText !== undefined) action.node.innerText = action.redoText;
      if (typeof window.updateSelectBox === "function") window.updateSelectBox(action.node);
      if (window.showToast) window.showToast("Redid text edit");
    } else if (action.type === "move" && action.node) {
      const nextT = action.redoTranslate || { x: 0, y: 0 };
      if (window.setElementTranslate) window.setElementTranslate(action.node, nextT.x, nextT.y);
      if (typeof window.updateSelectBox === "function") window.updateSelectBox(action.node);
      if (window.showToast) window.showToast("Redid move");
    } else if (action.type === "resize" && action.node) {
      if (action.afterSnapshot && window.restoreResizeSnapshot) {
        window.restoreResizeSnapshot(action.afterSnapshot);
      } else {
        if (action.redoW !== undefined) action.node.style.width = action.redoW;
        if (action.redoH !== undefined) action.node.style.height = action.redoH;
        if (action.redoTranslate && window.setElementTranslate) {
          window.setElementTranslate(action.node, action.redoTranslate.x, action.redoTranslate.y);
        }
        if (typeof window.updateSelectBox === "function") window.updateSelectBox(action.node);
      }
      if (window.showToast) window.showToast("Redid resize");
    } else if (action.type === "attr" && action.node) {
      if (action.redoVal === null || action.redoVal === undefined) action.node.removeAttribute(action.attr);
      else action.node.setAttribute(action.attr, action.redoVal);
      if (typeof window.updateSelectBox === "function") window.updateSelectBox(action.node);
      if (window.showToast) window.showToast("Redid attribute change");
    } else if ((action.type === "html" || action.type === "transform") && action.parent && action.newEl) {
      if (action.oldEl && action.oldEl.parentElement === action.parent) {
        action.parent.replaceChild(action.newEl, action.oldEl);
      } else {
        action.parent.appendChild(action.newEl);
      }
      if (typeof window.selectElement === "function") window.selectElement(action.newEl);
      if (window.showToast) window.showToast("Redid code transform");
    } else if (action.type === "smart-cut" && action.cloneEl && action.originalEl) {
      if (action.maskEl) {
        const defs = document.getElementById("sp-smartcut-svg-defs");
        if (defs) defs.appendChild(action.maskEl);
        const mid = action.maskEl.getAttribute("id");
        if (mid) {
          action.originalEl.style.setProperty("mask", `url(#${mid})`, "important");
          action.originalEl.style.setProperty("-webkit-mask", `url(#${mid})`, "important");
        }
      }
      document.body.appendChild(action.cloneEl);
      if (typeof window.selectElement === "function") window.selectElement(action.cloneEl, false, false);
      if (window.showToast) window.showToast("Redid Smart Cut");
    }
  }

  function initTransformEvents() {
    ensureTransformAttached();

    function applyImageUrlToSelected(url) {
      const el = state.selectedEl || SP.lastSelectedEl;
      if (!el || !url) return;
      if (el.tagName === "IMG") {
        state.undoStack.push({ type: "attr", node: el, attr: "src", oldVal: el.getAttribute("src") });
        el.src = url;
      } else {
        state.undoStack.push({ type: "style", node: el, oldStyle: el.getAttribute("style") || "" });
        el.style.setProperty("background-image", `url("${url}")`, "important");
        el.style.setProperty("background-size", "cover", "important");
        el.style.setProperty("background-position", "center", "important");
      }
      if (codeModalImgUrl) codeModalImgUrl.value = url;
      if (codeModalTextarea) codeModalTextarea.value = el.outerHTML;
      if (typeof window.updateSelectBox === "function") window.updateSelectBox(el);
      if (window.showToast) window.showToast("Image applied live (Ctrl+Z to undo)");
    }

    codeModalImgApply?.addEventListener("click", () => {
      if (window.spPlayKeyClick) window.spPlayKeyClick(170);
      const url = (codeModalImgUrl?.value || "").trim();
      if (url) applyImageUrlToSelected(url);
    });

    // Drag & Drop an image file or URL directly onto the Image Source URL input
    const imgDropZone = codeModalImgUrl || codeModalImgRow;
    [codeModalImgRow, codeModalImgUrl].filter(Boolean).forEach(zone => {
      zone.addEventListener("dragover", e => {
        e.preventDefault();
        e.stopPropagation();
        if (codeModalImgUrl) codeModalImgUrl.style.outline = "2px dashed #7CE0D3";
      });
      zone.addEventListener("dragleave", () => {
        if (codeModalImgUrl) codeModalImgUrl.style.outline = "";
      });
      zone.addEventListener("drop", e => {
        e.preventDefault();
        e.stopPropagation();
        if (codeModalImgUrl) codeModalImgUrl.style.outline = "";
        const files = e.dataTransfer?.files;
        if (files && files.length > 0) {
          const imgFile = Array.from(files).find(f => f.type && f.type.startsWith("image/"));
          if (imgFile) {
            const reader = new FileReader();
            reader.onload = ev => applyImageUrlToSelected(ev.target.result);
            reader.readAsDataURL(imgFile);
            return;
          }
        }
        const droppedUrl = (e.dataTransfer?.getData("text/uri-list") || e.dataTransfer?.getData("text/plain") || "").trim();
        if (droppedUrl) applyImageUrlToSelected(droppedUrl);
      });
    });

    // Font Family Picker & Live Google Font Loader inside Code Modal
    const fontSelect = codeModal?.querySelector("#sp-code-modal-font-select");
    const fontInput = codeModal?.querySelector("#sp-code-modal-font-input");
    const fontApply = codeModal?.querySelector("#sp-code-modal-font-apply");

    function applyFontFamilyLive(fontName) {
      const fam = String(fontName || "").trim();
      const el = state.selectedEl || SP.lastSelectedEl;
      if (!el || !fam) return;
      // Load Google Font stylesheet automatically if not already loaded
      const linkId = "sp-gfont-" + fam.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      if (!document.getElementById(linkId) && !/^(system-ui|sans-serif|serif|monospace|arial|georgia|verdana)$/i.test(fam)) {
        const link = document.createElement("link");
        link.id = linkId;
        link.rel = "stylesheet";
        link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(fam)}:wght@300;400;500;600;700;800&display=swap`;
        document.head.appendChild(link);
      }
      state.undoStack.push({ type: "style", node: el, oldStyle: el.getAttribute("style") || "" });
      el.style.setProperty("font-family", `"${fam}", sans-serif`, "important");
      if (codeModalTextarea) codeModalTextarea.value = el.outerHTML;
      if (typeof window.updateSelectBox === "function") window.updateSelectBox(el);
      if (window.spPlayKeyClick) window.spPlayKeyClick(190);
      if (window.showToast) window.showToast(`Font changed to "${fam}" (Ctrl+Z to undo)`);
    }

    fontSelect?.addEventListener("change", () => {
      if (fontSelect.value) {
        if (fontInput) fontInput.value = fontSelect.value;
        applyFontFamilyLive(fontSelect.value);
      }
    });
    fontApply?.addEventListener("click", () => applyFontFamilyLive(fontInput?.value || fontSelect?.value));
    fontInput?.addEventListener("keydown", e => {
      if (e.key === "Enter") {
        e.preventDefault();
        applyFontFamilyLive(fontInput.value);
      }
    });

    codeModalImgUrl?.addEventListener("keydown", e => {
      if (e.key === "Enter") {
        e.preventDefault();
        codeModalImgApply?.click();
      }
    });

    codeModalApply?.addEventListener("click", () => {
      if (window.spPlayKeyClick) window.spPlayKeyClick(180);
      applyCodeModalTransform();
    });

    codeModalCancel?.addEventListener("click", () => {
      if (window.spPlayKeyClick) window.spPlayKeyClick(150);
      closeCodeModal();
    });

    codeModalClose?.addEventListener("click", () => {
      if (window.spPlayKeyClick) window.spPlayKeyClick(150);
      closeCodeModal();
    });

    codeModal?.addEventListener("click", e => {
      if (e.target === codeModal) closeCodeModal();
    });

    codeModalTextarea?.addEventListener("keydown", e => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        applyCodeModalTransform();
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeCodeModal();
      }
    });

    // Window drag-and-drop image drop
    window.addEventListener("dragover", e => {
      if (!state.isEnabled) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    }, true);

    window.addEventListener("drop", e => {
      if (!state.isEnabled || (window.isOwn && window.isOwn(e.target))) return;
      const files = e.dataTransfer?.files;
      if (files && files.length > 0) {
        const imgFile = Array.from(files).find(f => f.type && f.type.startsWith("image/"));
        if (imgFile) {
          e.preventDefault(); e.stopPropagation();
          const reader = new FileReader();
          reader.onload = ev => insertDroppedImage(ev.target.result, e.clientX, e.clientY);
          reader.readAsDataURL(imgFile);
          return;
        }
      }
      const textData = e.dataTransfer?.getData("text/uri-list") || e.dataTransfer?.getData("text/plain") || "";
      if (textData && (/^https?:\/\/.+\.(png|jpe?g|gif|webp|svg|bmp)(\?.*)?$/i.test(textData.trim()) || textData.startsWith("data:image/"))) {
        e.preventDefault(); e.stopPropagation();
        insertDroppedImage(textData.trim(), e.clientX, e.clientY);
      }
    }, true);
  }

  function initTransform() {
    ensureTransformAttached();
    initTransformEvents();
    hydratePersistedDeletesOnLoad();

    // Re-apply persisted deletions if SPA route changes
    window.addEventListener("popstate", () => setTimeout(hydratePersistedDeletesOnLoad, 50));
    window.addEventListener("hashchange", () => setTimeout(hydratePersistedDeletesOnLoad, 50));
  }

  /* ── Export ── */
  SP.transform = {
    initTransform,
    insertNewTextAt,
    insertDroppedImage,
    insertElementIntoLiveSite,
    openCodeModal,
    closeCodeModal,
    applyCodeModalTransform,
    parseTransformedHtml,
    executeElementTransform,
    applyElementTransform,
    deleteElementNode,
    cutElementNodeTemporary,
    copySelectedElement,
    pasteClipboardElement,
    moveElementToBackArray,
    bringElementToFrontArray,
    sendElementToBack,
    bringElementToFront,
    performUndo,
    performRedo,
    hasPersistedDeletes,
    clearPersistedDeletesForPage,
    hydratePersistedDeletesOnLoad
  };

  window.insertNewTextAt = insertNewTextAt;
  window.insertDroppedImage = insertDroppedImage;
  window.insertElementIntoLiveSite = insertElementIntoLiveSite;
  window.openCodeModal = openCodeModal;
  window.closeCodeModal = closeCodeModal;
  window.applyCodeModalTransform = applyCodeModalTransform;
  window.executeElementTransform = executeElementTransform;
  window.applyElementTransform = applyElementTransform;
  window.deleteElementNode = deleteElementNode;
  window.cutElementNodeTemporary = cutElementNodeTemporary;
  window.copySelectedElement = copySelectedElement;
  window.pasteClipboardElement = pasteClipboardElement;
  window.moveElementToBackArray = moveElementToBackArray;
  window.bringElementToFrontArray = bringElementToFrontArray;
  window.sendElementToBack = sendElementToBack;
  window.bringElementToFront = bringElementToFront;
  window.performUndo = performUndo;
  window.performRedo = performRedo;
  window.hasPersistedDeletes = hasPersistedDeletes;
  window.clearPersistedDeletesForPage = clearPersistedDeletesForPage;
  window.hydratePersistedDeletesOnLoad = hydratePersistedDeletesOnLoad;
  window.initTransform = initTransform;
})();
