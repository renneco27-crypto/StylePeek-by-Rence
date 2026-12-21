/**
 * StylePeek — Asset Optimization & Lottie / SVG Micro-Tools
 * js/sp_asset_tools.js
 *
 * - Interactive Auto-Snap SVG Picker (finds & snaps to <svg> even behind text/overlays)
 * - SVG Cleaner/Optimizer (strips comments, metadata, editor bloat, precision)
 * - Selected Image -> WebP Converter (browser-native canvas WebP encoder)
 * - Lottie / Rive JSON Detector & Downloader
 */
(function () {
  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;

  function triggerDownload(blob, filename) {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({ action: "downloadFile", url: dataUrl, filename }, (resp) => {
          if (chrome.runtime.lastError || !resp || !resp.ok) {
            fallbackAnchorDownload(blob, filename);
          }
        });
      } else {
        fallbackAnchorDownload(blob, filename);
      }
    };
    reader.onerror = () => fallbackAnchorDownload(blob, filename);
    reader.readAsDataURL(blob);
  }

  function fallbackAnchorDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2500);
  }

  function optimizeSvgString(rawSvg) {
    return String(rawSvg || "")
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<metadata[\s\S]*?<\/metadata>/gi, "")
      .replace(/<title[\s\S]*?<\/title>/gi, "")
      .replace(/\s+(?:xmlns:xlink|xml:space|data-[\w-]+|sketch:[\w-]+|inkscape:[\w-]+|sodipodi:[\w-]+)="[^"]*"/gi, "")
      .replace(/(\d+\.\d{2})\d+/g, "$1")
      .replace(/>\s+</g, "><")
      .trim();
  }

  function exportOptimizedSvg(targetEl) {
    const el = targetEl || (SP.state && SP.state.selectedEl);
    const svg = el && el.tagName?.toLowerCase() === "svg"
      ? el
      : (el?.querySelector?.("svg") || document.querySelector("svg"));
    if (!svg) {
      if (window.showToast) window.showToast("No SVG found on page");
      return false;
    }
    const cleaned = optimizeSvgString(svg.outerHTML);
    const nameBase = (svg.id || svg.getAttribute("aria-label") || "icon").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32) || "icon";
    triggerDownload(new Blob([cleaned], { type: "image/svg+xml" }), `optimized-${nameBase}.svg`);
    if (window.showToast) window.showToast(`Saved optimized-${nameBase}.svg!`);
    return true;
  }

  /**
   * Interactive Auto-Snap SVG Picker:
   * Scans ALL visible <svg> nodes on the page (piercing text, overlays & pointer-events:none)
   * and snaps to the closest <svg> under or within 48px of the cursor.
   */
  let svgPickerCleanup = null;
  function startSvgSnapPicker() {
    if (svgPickerCleanup) svgPickerCleanup();

    const svgs = Array.from(document.querySelectorAll("svg")).filter((s) => {
      if (window.isOwn && window.isOwn(s)) return false;
      const r = s.getBoundingClientRect();
      return r.width >= 6 && r.height >= 6;
    });

    if (!svgs.length) {
      if (window.showToast) window.showToast("No SVG icons found on this page");
      return false;
    }

    const box = document.createElement("div");
    box.id = "sp-svg-snap-box";
    box.setAttribute("data-sp-ui", "true");
    box.style.cssText = "position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #10B981;background:rgba(16,185,129,0.16);border-radius:6px;box-shadow:0 0 0 2px rgba(16,185,129,0.35);display:none;transition:all 0.06s ease;";

    const badge = document.createElement("div");
    badge.style.cssText = "position:absolute;top:-24px;left:0;background:#064E3B;color:#ECFDF5;font:700 10.5px/1 monospace;padding:4px 7px;border-radius:5px;white-space:nowrap;";
    box.appendChild(badge);
    document.body.appendChild(box);

    let snappedSvg = null;

    function findNearestSvg(cx, cy) {
      let best = null;
      let bestScore = Infinity;
      for (const s of svgs) {
        if (!document.contains(s)) continue;
        const r = s.getBoundingClientRect();
        if (r.width < 6 || r.height < 6) continue;
        const dx = cx < r.left ? r.left - cx : (cx > r.right ? cx - r.right : 0);
        const dy = cy < r.top ? r.top - cy : (cy > r.bottom ? cy - r.bottom : 0);
        const dist = Math.hypot(dx, dy);
        if (dist > 56) continue;
        // Prefer smaller SVGs when cursor is directly inside overlapping SVGs
        const area = r.width * r.height;
        const score = dist * 10000 + area * 0.01;
        if (score < bestScore) {
          bestScore = score;
          best = { svg: s, rect: r };
        }
      }
      return best;
    }

    const onMove = (e) => {
      const hit = findNearestSvg(e.clientX, e.clientY);
      if (!hit) {
        snappedSvg = null;
        box.style.display = "none";
        return;
      }
      snappedSvg = hit.svg;
      const r = hit.rect;
      box.style.display = "block";
      box.style.left = `${Math.round(r.left)}px`;
      box.style.top = `${Math.round(r.top)}px`;
      box.style.width = `${Math.round(r.width)}px`;
      box.style.height = `${Math.round(r.height)}px`;
      badge.textContent = `SVG (${Math.round(r.width)}×${Math.round(r.height)}) · Click to optimize`;
      badge.style.top = r.top < 30 ? `${Math.round(r.height + 4)}px` : "-24px";
    };

    const onClick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      const target = snappedSvg || findNearestSvg(e.clientX, e.clientY)?.svg;
      cleanup();
      if (target) {
        exportOptimizedSvg(target);
      } else if (window.showToast) {
        window.showToast("No SVG under cursor — cancelled");
      }
    };

    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cleanup();
        if (window.showToast) window.showToast("SVG picker cancelled");
      }
    };

    const prevCursor = document.body.style.cursor;
    document.body.style.cursor = "crosshair";

    function cleanup() {
      window.removeEventListener("mousemove", onMove, true);
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("keydown", onKey, true);
      document.body.style.cursor = prevCursor;
      box.remove();
      svgPickerCleanup = null;
    }
    svgPickerCleanup = cleanup;

    window.addEventListener("mousemove", onMove, true);
    window.addEventListener("click", onClick, true);
    window.addEventListener("keydown", onKey, true);

    if (window.showToast) {
      window.showToast(`SVG Auto-Snap active (${svgs.length} SVGs found) — hover & click any SVG (Esc to cancel)`, 3200);
    }
    return true;
  }

  async function convertImageToWebP(targetEl, quality = 0.85) {
    const el = targetEl || (SP.state && SP.state.selectedEl);
    const img = el && el.tagName?.toLowerCase() === "img"
      ? el
      : (el?.querySelector?.("img") || document.querySelector("img"));
    if (!img) {
      if (window.showToast) window.showToast("No image found — select an <img> first");
      return false;
    }
    try {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth || img.width || 512;
      canvas.height = img.naturalHeight || img.height || 512;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", quality));
      if (!blob) throw new Error("CORS tainted or WebP unsupported");
      triggerDownload(blob, "converted-image.webp");
      if (window.showToast) window.showToast("Saved converted-image.webp!");
      return true;
    } catch {
      if (window.showToast) window.showToast("Image blocked by CORS for direct WebP export");
      return false;
    }
  }

  function detectLottieAndRiveUrls() {
    const urls = new Set();
    document.querySelectorAll("lottie-player[src], dotlottie-player[src]").forEach((el) => {
      const s = el.getAttribute("src");
      if (s) urls.add(new URL(s, location.href).href);
    });
    try {
      for (const entry of performance.getEntriesByType("resource")) {
        const name = entry.name || "";
        if (/\.(lottie|riv)(\?|$)/i.test(name) || /lottie.*\.json(\?|$)/i.test(name)) {
          urls.add(name);
        }
      }
    } catch {}
    return Array.from(urls);
  }

  function downloadDetectedLottieOrRive() {
    const urls = detectLottieAndRiveUrls();
    if (!urls.length) {
      if (window.showToast) window.showToast("No Lottie (.json/.lottie) or Rive (.riv) animations detected");
      return 0;
    }
    urls.forEach((url, idx) => {
      const ext = /\.riv/i.test(url) ? "riv" : /\.lottie/i.test(url) ? "lottie" : "json";
      if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({ action: "downloadFile", url, filename: `animation-${idx + 1}.${ext}` });
      }
    });
    if (window.showToast) window.showToast(`Found ${urls.length} Lottie/Rive asset(s)!`);
    return urls.length;
  }

  SP.assetTools = {
    optimizeSvgString,
    exportOptimizedSvg,
    startSvgSnapPicker,
    convertImageToWebP,
    detectLottieAndRiveUrls,
    downloadDetectedLottieOrRive
  };
  window.spExportOptimizedSvg = exportOptimizedSvg;
  window.spStartSvgSnapPicker = startSvgSnapPicker;
  window.spConvertImageToWebP = convertImageToWebP;
  window.spDownloadLottieRive = downloadDetectedLottieOrRive;
})();
