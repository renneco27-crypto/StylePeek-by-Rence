/**
 * StylePeek Studio — Global Public 3D Model Detector & Downloader Toast
 * js/sp_3d_detector.js
 *
 * Runs globally on every page (ISOLATED world at document_start):
 * - Detects ALL common 3D formats (.glb, .gltf, .obj, .mtl, .fbx, .stl, .usdz, .usd, .dae,
 *   .3ds, .ply, .3mf, .amf, .step, .stp, .iges, .babylon, .splinecode, .splat, .ksplat, .spz, .vrm, .bvh, .x3d)
 *   via MAIN-world fetch/XHR/magic-byte hooks, PerformanceObserver, and <model-viewer>/<spline-viewer> tags.
 * - When a public 3D model is rendered on screen, shows a compact bottom-right toast
 *   with 1-click Download (using cached bytes or CORS-free background fetch).
 */
(function () {
  if (window.__sp3DDetectorInit) return;
  window.__sp3DDetectorInit = true;

  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;

  const MODEL_3D_RE = /\.(glb|gltf|obj|mtl|fbx|stl|usdz|usd|usda|usdc|dae|3ds|ply|3mf|amf|step|stp|iges|igs|babylon|splinecode|splat|ksplat|spz|vrm|bvh|abc|x3d|wrl|off|drc)(\?|#|$)/i;

  const detectedModels = new Map(); // absUrl -> { url, filename, format, size }
  let toastEl = null;
  let dismissedByUser = false;
  let renderCheckTimer = null;

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function deriveFilename(url, format) {
    try {
      const u = new URL(url, window.location.href);
      const rawSeg = decodeURIComponent(u.pathname.split("/").filter(Boolean).pop() || "");
      const clean = rawSeg.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 64);
      if (clean && clean.includes(".")) return clean;
      if (clean) return `${clean}.${format || "glb"}`;
    } catch {}
    return `model_${Date.now()}.${format || "glb"}`;
  }

  function hasRendered3DSurface() {
    try {
      if (document.querySelector("model-viewer, spline-viewer, a-scene")) return true;
      const canvases = document.querySelectorAll("canvas");
      for (const cv of canvases) {
        const r = cv.getBoundingClientRect();
        if (r.width >= 60 && r.height >= 60) {
          const is3D = cv.hasAttribute("data-stylepeek-3d-context") || cv.hasAttribute("data-engine") || (r.width >= 160 && r.height >= 120);
          if (is3D) return true;
        }
      }
    } catch {}
    return false;
  }

  function register3DModel(url, formatHint = "", sizeHint = 0, dataUrl = "") {
    if (!url || typeof url !== "string") return;
    const isEmbedded = url.startsWith("embedded://");
    if (!isEmbedded && (url.startsWith("data:") || url.startsWith("blob:"))) return;
    let absUrl = url;
    if (!isEmbedded) {
      try { absUrl = new URL(url, window.location.href).href; } catch {}
      if (!absUrl.startsWith("http://") && !absUrl.startsWith("https://") && !absUrl.startsWith("file://")) return;
    }

    const extMatch = absUrl.match(MODEL_3D_RE);
    const format = (formatHint || (extMatch ? extMatch[1] : "")).toLowerCase();
    if (!format) return;

    const existing = detectedModels.get(absUrl);
    if (existing) {
      if (sizeHint > 0 && !existing.size) existing.size = sizeHint;
      if (dataUrl && !existing.dataUrl) existing.dataUrl = dataUrl;
      return;
    }

    const filename = isEmbedded
      ? (absUrl.split("/").pop() || `model_${Date.now()}.${format}`)
      : deriveFilename(absUrl, format);
    detectedModels.set(absUrl, {
      url: absUrl,
      filename,
      format: format.toUpperCase(),
      size: sizeHint || 0,
      dataUrl: dataUrl || ""
    });

    SP.detected3DModels = Array.from(detectedModels.values());
    scheduleToastCheck();
  }

  function scheduleToastCheck() {
    if (dismissedByUser || detectedModels.size === 0) return;
    if (renderCheckTimer) clearTimeout(renderCheckTimer);
    renderCheckTimer = setTimeout(() => {
      renderCheckTimer = null;
      if (dismissedByUser || detectedModels.size === 0) return;
      if (!document.body) return;
      // Show toast globally whenever a public 3D model is rendered on screen
      if (hasRendered3DSurface() || document.querySelector("model-viewer, spline-viewer, a-scene")) {
        render3DToast();
      }
    }, 450);
  }

  async function getModelArrayBuffer(model) {
    // 1. Embedded dataUrl
    if (model.dataUrl && model.dataUrl.startsWith("data:")) {
      const r = await fetch(model.dataUrl);
      if (r.ok) return await r.arrayBuffer();
    }
    // 2. Cached in SP.liveNetworkAssets
    const cached = SP.liveNetworkAssets && SP.liveNetworkAssets.get(model.url);
    if (cached && cached.dataUrl) {
      const r = await fetch(cached.dataUrl);
      if (r.ok) return await r.arrayBuffer();
    }
    // 3. CORS-free background.js fetchAsset
    if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage && /^https?:\/\//i.test(model.url)) {
      const b64 = await new Promise((resolve) => {
        try {
          chrome.runtime.sendMessage({ action: "fetchAsset", url: model.url }, (resp) => {
            if (!chrome.runtime.lastError && resp && resp.ok && resp.base64) resolve(resp.base64);
            else resolve("");
          });
          setTimeout(() => resolve(""), 8000);
        } catch { resolve(""); }
      });
      if (b64) {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return bytes.buffer;
      }
    }
    // 4. Direct fetch fallback
    const r = await fetch(model.url);
    if (r.ok) return await r.arrayBuffer();
    return null;
  }

  async function download3DModel(model) {
    if (!model || !model.url) return;
    const btn = toastEl && toastEl.querySelector("#sp-3d-dl-btn");
    const origText = btn ? btn.textContent : "Download";
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Converting...";
    }

    try {
      // For .glb files, auto-decompress EXT_meshopt_compression, KHR_mesh_quantization & EXT_texture_webp -> standard PNG/FLOAT GLB!
      if ((model.format || "").toLowerCase() === "glb" && typeof window.spNormalizeGlbArrayBuffer === "function") {
        try {
          const rawBuf = await getModelArrayBuffer(model);
          if (rawBuf && rawBuf.byteLength >= 20) {
            const cleanBuf = await window.spNormalizeGlbArrayBuffer(rawBuf);
            const blob = new Blob([cleanBuf], { type: "model/gltf-binary" });
            const bu = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = bu;
            a.download = model.filename;
            a.style.display = "none";
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(bu), 12000);
            if (window.showToast) window.showToast(`Downloaded standard GLB: ${model.filename}`);
            return;
          }
        } catch (normErr) {
          console.warn("[StylePeek] GLB normalize fallback to raw download:", normErr);
        }
      }

      // 0. Prefer embedded dataUrl captured directly from base64/blob/data: 3D payload
      if (model.dataUrl) {
        const a = document.createElement("a");
        a.href = model.dataUrl;
        a.download = model.filename;
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        a.remove();
        if (window.showToast) window.showToast(`Downloaded 3D model: ${model.filename}`);
        return;
      }

      // 1. Prefer already-captured binary from SP.liveNetworkAssets (zero extra network hit!)
      const cached = SP.liveNetworkAssets && SP.liveNetworkAssets.get(model.url);
      if (cached && cached.dataUrl) {
        const a = document.createElement("a");
        a.href = cached.dataUrl;
        a.download = model.filename;
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        a.remove();
        if (window.showToast) window.showToast(`Downloaded 3D model: ${model.filename}`);
        return;
      }

      // 2. Use MV3 background.js chrome.downloads (bypasses page CORS cleanly)
      if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
        const ok = await new Promise((resolve) => {
          try {
            chrome.runtime.sendMessage(
              { action: "downloadFile", url: model.url, filename: model.filename },
              (resp) => {
                if (chrome.runtime.lastError || !resp || (!resp.ok && !resp.success)) resolve(false);
                else resolve(true);
              }
            );
            setTimeout(() => resolve(false), 6000);
          } catch {
            resolve(false);
          }
        });
        if (ok) {
          if (window.showToast) window.showToast(`Downloading 3D model: ${model.filename}`);
          return;
        }
      }

      // 3. Direct fetch -> Blob fallback
      const r = await fetch(model.url);
      if (r.ok) {
        const blob = await r.blob();
        const bu = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = bu;
        a.download = model.filename;
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(bu), 12000);
      }
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = origText;
      }
    }
  }

  function render3DToast() {
    if (!document.body || detectedModels.size === 0 || dismissedByUser) return;
    const list = Array.from(detectedModels.values());

    if (!toastEl || !document.contains(toastEl)) {
      toastEl = document.createElement("div");
      toastEl.id = "sp-3d-toast";
      toastEl.setAttribute("data-sp-ui", "true");
      toastEl.style.cssText = [
        "position:fixed !important",
        "right:18px !important",
        "bottom:18px !important",
        "z-index:2147483646 !important",
        "background:#1C1C1E !important",
        "color:#F4F3EE !important",
        "border:1px solid #3A3A3F !important",
        "border-radius:12px !important",
        "padding:10px 12px !important",
        "box-shadow:0 12px 32px rgba(0,0,0,0.45) !important",
        "font:600 12px/1.35 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif !important",
        "display:flex !important",
        "align-items:center !important",
        "gap:10px !important",
        "max-width:390px !important",
        "pointer-events:auto !important",
        "user-select:none !important"
      ].join(";");
      document.body.appendChild(toastEl);
    }

    const activeIdx = Math.min(Number(toastEl.dataset.selectedIdx || 0), list.length - 1);
    const active = list[activeIdx];
    const sizeStr = formatBytes(active.size);

    const selectorHtml = list.length > 1
      ? `<select id="sp-3d-select" style="background:#2A2A2E !important;color:#F4F3EE !important;border:1px solid #4A4A52 !important;border-radius:6px !important;padding:3px 6px !important;font:600 11px/1.2 monospace !important;max-width:170px !important;cursor:pointer !important;">${list.map((m, i) => `<option value="${i}" ${i === activeIdx ? "selected" : ""}>${m.filename}${m.size ? ` (${formatBytes(m.size)})` : ""}</option>`).join("")}</select>`
      : `<div style="min-width:0 !important;overflow:hidden !important;text-overflow:ellipsis !important;white-space:nowrap !important;max-width:180px !important;" title="${active.url}">${active.filename}${sizeStr ? ` <span style="color:#A8A29E !important;font-weight:500 !important;">(${sizeStr})</span>` : ""}</div>`;

    toastEl.innerHTML = `
      <span style="background:#7CE0D3 !important;color:#103833 !important;font:800 10px/1 monospace !important;padding:4px 6px !important;border-radius:5px !important;flex-shrink:0 !important;">${active.format}</span>
      <div style="display:flex !important;flex-direction:column !important;gap:2px !important;min-width:0 !important;">
        <span style="font-size:10px !important;color:#A8A29E !important;text-transform:uppercase !important;letter-spacing:0.05em !important;">3D Model Rendered${list.length > 1 ? ` (${list.length})` : ""}</span>
        ${selectorHtml}
      </div>
      <button type="button" id="sp-3d-dl-btn" style="background:#C84B44 !important;color:#FFFFFF !important;border:none !important;border-radius:7px !important;padding:6px 11px !important;font:700 11px/1 sans-serif !important;cursor:pointer !important;flex-shrink:0 !important;">Download</button>
      <button type="button" id="sp-3d-close-btn" title="Dismiss" style="background:transparent !important;color:#A8A29E !important;border:none !important;font:700 14px/1 sans-serif !important;cursor:pointer !important;padding:2px 4px !important;flex-shrink:0 !important;">×</button>
    `;

    toastEl.querySelector("#sp-3d-select")?.addEventListener("change", (ev) => {
      toastEl.dataset.selectedIdx = String(ev.target.value || 0);
      render3DToast();
    });
    toastEl.querySelector("#sp-3d-dl-btn")?.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const idx = Math.min(Number(toastEl.dataset.selectedIdx || 0), list.length - 1);
      download3DModel(list[idx]);
    });
    toastEl.querySelector("#sp-3d-close-btn")?.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      dismissedByUser = true;
      if (toastEl) toastEl.remove();
      toastEl = null;
    });
  }

  function scanExistingResourcesAndTags() {
    // 1. Performance resource entries
    try {
      const perf = performance.getEntriesByType ? performance.getEntriesByType("resource") : [];
      for (const pe of perf) {
        if (pe && pe.name && MODEL_3D_RE.test(pe.name)) {
          register3DModel(pe.name, "", pe.transferSize || pe.encodedBodySize || 0);
        }
      }
    } catch {}

    // 2. <model-viewer>, <spline-viewer>, <a-asset-item>, data-* attributes, links, iframes
    try {
      document.querySelectorAll("model-viewer[src], spline-viewer[url], a-asset-item[src], a[href], iframe[src], source[src]").forEach((el) => {
        const ref = el.getAttribute("src") || el.getAttribute("url") || el.getAttribute("href") || el.getAttribute("ios-src") || "";
        if (ref && (MODEL_3D_RE.test(ref) || el.tagName.toLowerCase() === "model-viewer" || el.tagName.toLowerCase() === "spline-viewer")) {
          const hint = el.tagName.toLowerCase() === "spline-viewer" ? "splinecode" : (el.tagName.toLowerCase() === "model-viewer" ? "glb" : "");
          register3DModel(ref, hint, 0);
        }
      });
      const dataAttrs = ["data-src", "data-url", "data-model", "data-glb", "data-gltf", "data-asset", "data-model-src"];
      document.querySelectorAll("[data-src],[data-url],[data-model],[data-glb],[data-gltf],[data-asset],[data-model-src]").forEach((el) => {
        for (const attr of dataAttrs) {
          const val = el.getAttribute(attr);
          if (val && MODEL_3D_RE.test(val)) register3DModel(val, "", 0);
        }
      });
    } catch {}

    // 3. Inline <script> blocks (URLs and embedded base64 GLB strings)
    try {
      const urlRe = /https?:\/\/[^\s"'<>)\]]+?\.(?:glb|gltf|obj|fbx|stl|usdz|usd|ply|dae|3mf|splinecode|splat|vrm)(?:\?[^\s"'<>)\]]*)?/gi;
      document.querySelectorAll("script").forEach((s) => {
        const txt = s.textContent || "";
        if (!txt || txt.length > 15000000) return;
        const matches = txt.match(urlRe);
        if (matches) matches.forEach((u) => register3DModel(u, "", 0));
      });
    } catch {}

    // 4. Sync any webRequest-captured 3D URLs from background.js (works even if tab opened before reload!)
    try {
      if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({ action: "getDetected3DModels" }, (resp) => {
          if (chrome.runtime.lastError || !resp || !Array.isArray(resp.models)) return;
          for (const m of resp.models) {
            if (m && m.url) register3DModel(m.url, m.format || "", m.size || 0);
          }
        });
      }
    } catch {}
  }

  // 1. Listen to MAIN-world 3D model detections (including magic-byte sniffed, blob:, data:, and global base64 GLBs)
  window.addEventListener("__stylepeek_3d_model_detected", (e) => {
    const d = e && e.detail;
    if (d && d.url) register3DModel(d.url, d.format || "", d.size || 0, d.dataUrl || "");
  });

  // Global 3D toast stays active; re-scan if Studio is launched
  window.addEventListener("stylepeek:launched", () => {
    dismissedByUser = false;
    window.dispatchEvent(new CustomEvent("__stylepeek_rescan_3d_globals"));
    scanExistingResourcesAndTags();
    scheduleToastCheck();
  });

  window.spExportRendered3D = async function () {
    dismissedByUser = false;
    window.dispatchEvent(new CustomEvent("__stylepeek_rescan_3d_globals"));
    scanExistingResourcesAndTags();
    await new Promise((r) => setTimeout(r, 180));
    if (detectedModels.size === 0) {
      // Universal fallback: pack live rendered WebGL vertex/index buffers directly into a binary .glb!
      window.dispatchEvent(new CustomEvent("__stylepeek_export_webgl_glb"));
      await new Promise((r) => setTimeout(r, 220));
    }
    const list = Array.from(detectedModels.values());
    if (list.length === 0) {
      return { ok: false, count: 0, message: "No rendered 3D model (.glb/.gltf/.obj/.stl/.usdz/.fbx/.splinecode) detected on this page." };
    }
    render3DToast();
    await download3DModel(list[0]);
    return { ok: true, count: list.length, filename: list[0].filename, formats: list.map((m) => m.format) };
  };

  // 2. Watch all PerformanceObserver resource entries globally
  if (typeof PerformanceObserver === "function") {
    try {
      const po = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry && entry.name && MODEL_3D_RE.test(entry.name)) {
            register3DModel(entry.name, "", entry.transferSize || entry.encodedBodySize || 0);
          }
        }
      });
      po.observe({ entryTypes: ["resource"] });
    } catch {}
  }

  // 3. Scan DOM & existing resources once page loads
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => setTimeout(scanExistingResourcesAndTags, 600), { once: true });
  } else {
    setTimeout(scanExistingResourcesAndTags, 600);
  }
  window.addEventListener("load", () => setTimeout(scanExistingResourcesAndTags, 1200), { once: true });

  SP.detector3D = {
    getDetectedModels: () => Array.from(detectedModels.values()),
    download3DModel,
    scanExistingResourcesAndTags
  };
})();
