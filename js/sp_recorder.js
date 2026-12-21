/**
 * StylePeek Studio — Floating Red Button Live HTML Recorder
 * js/sp_recorder.js
 *
 * Triggered from "Record Site as .HTML" below "Download Site as .PPTX" in popup.html:
 * 1. Spawns a draggable pulsing red button (#sp-record-btn) on the active page.
 * 2. While active, the user freely scrolls, clicks tabs/menus, triggers lazy 3D/media loads,
 *    or edits the page — this recorder tracks all network/3D assets loaded during the session
 *    and promotes lazy images as they enter view.
 * 3. Pressing the red button stops recording and immediately saves the complete standalone .HTML
 *    with all recorded DOM state, styles, scripts, and network/3D assets (no forced auto-scroll).
 */
(function () {
  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;

  let recordBtn = null;
  let isRecording = false;
  let isSaving = false;
  let recordStartTime = 0;
  let timerInterval = null;
  let perfObserver = null;
  let recordedResourceUrls = new Set();
  let isDraggingBtn = false;
  let dragMoved = false;

  function formatDuration(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const mins = String(Math.floor(totalSec / 60)).padStart(2, "0");
    const secs = String(totalSec % 60).padStart(2, "0");
    return `${mins}:${secs}`;
  }

  function ensurePulseStyles() {
    if (document.getElementById("sp-recorder-styles")) return;
    const style = document.createElement("style");
    style.id = "sp-recorder-styles";
    style.textContent = `
      @keyframes spRecPulse {
        0%, 100% { opacity: 1; transform: scale(1); }
        50% { opacity: 0.35; transform: scale(0.82); }
      }
      #sp-record-btn {
        position: fixed !important;
        top: 18px !important;
        right: 18px !important;
        z-index: 2147483647 !important;
        display: inline-flex !important;
        align-items: center !important;
        gap: 8px !important;
        padding: 9px 15px !important;
        background: #DC2626 !important;
        color: #FFFFFF !important;
        border: 2px solid #FCA5A5 !important;
        border-radius: 999px !important;
        font: 700 12px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, monospace !important;
        letter-spacing: 0.03em !important;
        cursor: pointer !important;
        user-select: none !important;
        pointer-events: auto !important;
        box-shadow: 0 8px 26px rgba(220, 38, 38, 0.48), 0 2px 6px rgba(0, 0, 0, 0.35) !important;
        transition: transform 0.12s ease, background-color 0.12s ease !important;
      }
      #sp-record-btn:hover {
        background: #B91C1C !important;
        transform: scale(1.03) !important;
      }
      #sp-record-btn .sp-rec-dot {
        width: 10px !important;
        height: 10px !important;
        border-radius: 50% !important;
        background: #FFFFFF !important;
        flex-shrink: 0 !important;
        display: inline-block !important;
        animation: spRecPulse 1.1s ease-in-out infinite !important;
      }
      #sp-record-btn .sp-rec-stop-sq {
        width: 9px !important;
        height: 9px !important;
        border-radius: 2px !important;
        background: #FFFFFF !important;
        flex-shrink: 0 !important;
        display: inline-block !important;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function promoteVisibleLazyMedia() {
    try {
      document.querySelectorAll("img[loading='lazy'], img[data-src], img[data-lazy-src], [data-bg], [data-bg-url]").forEach((el) => {
        if (el.tagName === "IMG" && el.loading === "lazy") el.loading = "eager";
        const lazySrc = el.getAttribute("data-src") || el.getAttribute("data-lazy-src");
        if (lazySrc && el.tagName === "IMG" && (!el.src || el.src.startsWith("data:image/gif") || el.src.startsWith("data:image/svg"))) {
          el.src = lazySrc;
        }
        const bgSrc = el.getAttribute("data-bg") || el.getAttribute("data-bg-url");
        if (bgSrc && !el.style.backgroundImage) {
          el.style.backgroundImage = `url("${bgSrc}")`;
        }
      });
    } catch {}
  }

  function countRecordedAssets() {
    const liveCount = SP.liveNetworkAssets ? SP.liveNetworkAssets.size : 0;
    return Math.max(liveCount, recordedResourceUrls.size);
  }

  function stopObserversAndRemoveButton() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    if (perfObserver) {
      try { perfObserver.disconnect(); } catch {}
      perfObserver = null;
    }
    if (recordBtn && recordBtn.parentNode) {
      recordBtn.remove();
    }
    recordBtn = null;
  }

  function spawnHtmlRecordButton() {
    ensurePulseStyles();
    stopObserversAndRemoveButton();

    recordBtn = document.createElement("button");
    recordBtn.id = "sp-record-btn";
    recordBtn.type = "button";
    recordBtn.title = "Click to stop recording and save standalone .HTML (drag to move)";
    recordBtn.innerHTML = `<span class="sp-rec-dot"></span><span id="sp-rec-timer">REC HTML 00:00</span><span id="sp-rec-assets" style="opacity:0.85 !important;">· 0 assets</span><span style="opacity:0.65 !important;">|</span><span class="sp-rec-stop-sq"></span><span>Save .HTML</span>`;

    // Draggable so it never gets in the way while user interacts with the page
    let startX = 0, startY = 0, origLeft = 0, origTop = 0;
    recordBtn.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      isDraggingBtn = true;
      dragMoved = false;
      const r = recordBtn.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      origLeft = r.left;
      origTop = r.top;
      e.stopPropagation();
    });

    const onMouseMove = (e) => {
      if (!isDraggingBtn || !recordBtn) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
        dragMoved = true;
        const maxX = Math.max(8, (window.innerWidth || 1280) - recordBtn.offsetWidth - 8);
        const maxY = Math.max(8, (window.innerHeight || 800) - recordBtn.offsetHeight - 8);
        recordBtn.style.setProperty("right", "auto", "important");
        recordBtn.style.setProperty("left", `${Math.max(8, Math.min(maxX, origLeft + dx))}px`, "important");
        recordBtn.style.setProperty("top", `${Math.max(8, Math.min(maxY, origTop + dy))}px`, "important");
      }
    };

    const onMouseUp = () => {
      isDraggingBtn = false;
    };

    window.addEventListener("mousemove", onMouseMove, true);
    window.addEventListener("mouseup", onMouseUp, true);

    recordBtn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (dragMoved) {
        dragMoved = false;
        return;
      }
      await stopAndSaveHtmlRecording();
    });

    (document.body || document.documentElement).appendChild(recordBtn);
  }

  function startHtmlRecording() {
    if (isRecording) return { ok: true, state: "recording" };
    isRecording = true;
    isSaving = false;
    recordStartTime = Date.now();
    recordedResourceUrls = new Set();

    // Seed with existing performance entries
    try {
      const entries = performance.getEntriesByType ? performance.getEntriesByType("resource") : [];
      for (const pe of entries) {
        if (pe && pe.name && pe.name.startsWith("http")) recordedResourceUrls.add(pe.name);
      }
    } catch {}

    // Watch all new network/3D resources triggered as the user scrolls & interacts
    if (typeof PerformanceObserver === "function") {
      try {
        perfObserver = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (entry && entry.name && entry.name.startsWith("http")) {
              recordedResourceUrls.add(entry.name);
            }
          }
        });
        perfObserver.observe({ entryTypes: ["resource"] });
      } catch {}
    }

    promoteVisibleLazyMedia();
    spawnHtmlRecordButton();

    timerInterval = setInterval(() => {
      if (!isRecording || isSaving) return;
      promoteVisibleLazyMedia();
      const timerEl = document.getElementById("sp-rec-timer");
      const assetsEl = document.getElementById("sp-rec-assets");
      if (timerEl) timerEl.textContent = `REC HTML ${formatDuration(Date.now() - recordStartTime)}`;
      if (assetsEl) assetsEl.textContent = `· ${countRecordedAssets()} assets`;
    }, 600);

    if (window.spPlayKeyClick) window.spPlayKeyClick(220);
    if (window.showToast) window.showToast("Recording HTML — interact with the site, then press the red button to save .HTML");
    return { ok: true, state: "recording" };
  }

  async function stopAndSaveHtmlRecording() {
    if (isSaving) return;
    isSaving = true;
    isRecording = false;
    if (window.spPlayKeyClick) window.spPlayKeyClick(160);

    // Update button to show saving state briefly, then remove it BEFORE cloning DOM
    if (recordBtn) {
      recordBtn.innerHTML = `<span class="sp-rec-dot"></span><span>Saving .HTML...</span>`;
    }
    promoteVisibleLazyMedia();
    stopObserversAndRemoveButton();

    try {
      if (typeof window.captureVisibleViewport === "function") {
        // Save the EXACT state the user recorded without hijacking scroll position!
        await window.captureVisibleViewport({ autoScroll: false, keepScripts: true });
      } else {
        // Fallback if sp_tech_capture.js isn't loaded
        const html = "<!DOCTYPE html>\n" + document.documentElement.outerHTML;
        const blob = new Blob([html], { type: "text/html;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        const title = (document.title || "recorded_site").replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 35) || "recorded_site";
        a.href = url;
        a.download = `${title}.html`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      }
    } finally {
      isSaving = false;
    }
  }

  async function spawnHtmlRecorder() {
    if (isRecording) {
      await stopAndSaveHtmlRecording();
      return { ok: true, state: "saved" };
    }
    return startHtmlRecording();
  }

  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg && (msg.action === "spawnHtmlRecorder" || msg.action === "spawnSiteRecorder")) {
        spawnHtmlRecorder()
          .then(res => sendResponse(res))
          .catch(err => sendResponse({ ok: false, error: err && err.message ? err.message : String(err) }));
        return true;
      }
      return false;
    });
  }

  SP.recorder = {
    spawnHtmlRecorder,
    stopAndSaveHtmlRecording,
    isRecording: () => isRecording
  };
  window.spawnHtmlRecorder = spawnHtmlRecorder;
})();
