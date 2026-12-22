/**
 * StylePeek Studio — Pick & Record Media (.HTML) Sub-Mode
 * js/sp_media_curator.js
 *
 * Sibling sub-mode to Record Site as .HTML (never overwrites sp_recorder.js):
 * 1. Directional Low-RAM Virtualizer: tracks scroll direction, keeps only on-screen + incoming
 *    media alive, freezes off-screen <video> into static posters (hard-evicting GPU decoders),
 *    and swaps far off-screen <img> to size-locked 1px placeholders so heavy sites never lag/crash.
 * 2. Client-Side Click-to-Pick: capture-phase click interception prevents site popups/navigation;
 *    clicking an image or video ONLY picks/unpicks it client-side.
 * 3. Brick-by-Brick Live HTML Builder: constructs & persists each picked item immediately as a
 *    brick on every click (streaming to local disk via 127.0.0.1:47821 when available, plus
 *    instant standalone .HTML download with built-in 60fps virtualized playback).
 */
(function () {
  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;

  const BLANK_GIF = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  const MAX_ACTIVE_VIDEOS = 2;

  let active = false;
  let pickPaused = false;
  let barEl = null;
  let hoverRingEl = null;
  let hoveredMedia = null;
  let lastScrollY = window.scrollY || 0;
  let scrollDir = 1; // 1 = scrolling down, -1 = scrolling up
  let scrollRaf = 0;
  let scrollIdleTimer = null;
  let domObserver = null;
  let evictedCount = 0;
  let diskSavePath = "";

  const bricks = []; // ordered list of { id, type, src, poster, alt, width, height, pageUrl, brickHtml }
  const pickedElToId = new WeakMap();
  const idToEl = new Map();
  const idToBadge = new Map();
  let brickSeq = 0;

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getSiteSlug() {
    const raw = (document.title || location.hostname || "curated-media")
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 36);
    return `${raw || "curated"}_media_record`;
  }

  function ensureStyles() {
    if (document.getElementById("sp-curator-styles")) return;
    const st = document.createElement("style");
    st.id = "sp-curator-styles";
    st.textContent = `
      #sp-curator-bar {
        position: fixed !important;
        top: 16px !important;
        right: 16px !important;
        z-index: 2147483647 !important;
        display: flex !important;
        align-items: center !important;
        gap: 8px !important;
        padding: 8px 12px !important;
        background: #111318 !important;
        color: #F4F4F5 !important;
        border: 1.5px solid #10B981 !important;
        border-radius: 999px !important;
        font: 600 12px/1.2 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.42) !important;
        user-select: none !important;
        pointer-events: auto !important;
        cursor: grab !important;
        touch-action: none !important;
      }
      #sp-curator-bar.dragging { cursor: grabbing !important; }
      #sp-curator-bar .sp-cur-grip {
        color: #71717A !important;
        font-size: 12px !important;
        letter-spacing: -1px !important;
        line-height: 1 !important;
        margin-right: -2px !important;
      }
      #sp-curator-bar .sp-cur-dot {
        width: 9px !important;
        height: 9px !important;
        border-radius: 50% !important;
        background: #10B981 !important;
        flex-shrink: 0 !important;
      }
      #sp-curator-bar .sp-cur-meta {
        font-size: 11px !important;
        color: #A1A1AA !important;
        font-variant-numeric: tabular-nums !important;
      }
      #sp-curator-bar button {
        border: none !important;
        border-radius: 999px !important;
        padding: 5px 10px !important;
        font: 700 11px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif !important;
        cursor: pointer !important;
        transition: opacity 0.12s ease !important;
      }
      #sp-curator-bar button:hover { opacity: 0.88 !important; }
      #sp-curator-pause { background: #27272A !important; color: #E4E4E7 !important; }
      #sp-curator-pause.paused { background: #F59E0B !important; color: #111318 !important; }
      #sp-curator-save { background: #10B981 !important; color: #052E16 !important; }
      #sp-curator-close { background: #3F3F46 !important; color: #FAFAFA !important; padding: 5px 8px !important; }
      #sp-curator-hover-ring {
        position: fixed !important;
        z-index: 2147483645 !important;
        pointer-events: none !important;
        border: 2.5px solid #10B981 !important;
        border-radius: 8px !important;
        box-shadow: 0 0 0 2px rgba(16, 185, 129, 0.25) !important;
        display: none !important;
        box-sizing: border-box !important;
      }
      .sp-cur-picked-badge {
        position: fixed !important;
        z-index: 2147483646 !important;
        pointer-events: none !important;
        background: #10B981 !important;
        color: #052E16 !important;
        font: 800 11px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif !important;
        padding: 4px 8px !important;
        border-radius: 999px !important;
        box-shadow: 0 3px 10px rgba(0, 0, 0, 0.35) !important;
      }
      [data-sp-cur-picked="true"] {
        outline: 3px solid #10B981 !important;
        outline-offset: -3px !important;
      }
    `;
    (document.head || document.documentElement).appendChild(st);
  }

  /* ── 1. Directional Low-RAM Virtualizer (Video-to-Poster Freeze + Off-Screen Eviction) ── */
  function captureVideoPosterQuick(video) {
    if (video.poster) return video.poster;
    if (video.dataset.spCurPoster) return video.dataset.spCurPoster;
    try {
      if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        const c = document.createElement("canvas");
        const scale = Math.min(1, 360 / video.videoWidth);
        c.width = Math.max(1, Math.round(video.videoWidth * scale));
        c.height = Math.max(1, Math.round(video.videoHeight * scale));
        const ctx = c.getContext("2d");
        if (ctx) {
          ctx.drawImage(video, 0, 0, c.width, c.height);
          const dataUrl = c.toDataURL("image/webp", 0.65);
          if (dataUrl && dataUrl.length > 80) {
            video.dataset.spCurPoster = dataUrl;
            return dataUrl;
          }
        }
      }
    } catch {}
    return "";
  }

  function stripRangeParams(url) {
    try {
      const u = new URL(url, location.href);
      ["bytestart", "byteend", "range"].forEach((k) => u.searchParams.delete(k));
      return u.href;
    } catch {
      return url;
    }
  }

  function querySniffedNetworkVideos() {
    return new Promise((resolve) => {
      if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
        try {
          chrome.runtime.sendMessage({ action: "getDetectedMedia" }, (resp) => {
            if (!chrome.runtime.lastError && resp?.ok && Array.isArray(resp.videos)) {
              resolve(resp.videos);
              return;
            }
            resolve([]);
          });
          setTimeout(() => resolve([]), 1200);
          return;
        } catch {}
      }
      resolve([]);
    });
  }

  function exportMseSourceBufferVideo(blobUrl) {
    return new Promise((resolve) => {
      const reqId = `mse_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const timer = setTimeout(() => {
        window.removeEventListener("__stylepeek_mse_video_ready", onReady);
        resolve(null);
      }, 1800);
      function onReady(ev) {
        if (ev?.detail?.reqId !== reqId) return;
        clearTimeout(timer);
        window.removeEventListener("__stylepeek_mse_video_ready", onReady);
        resolve(ev.detail.ok ? ev.detail : null);
      }
      window.addEventListener("__stylepeek_mse_video_ready", onReady);
      window.dispatchEvent(new CustomEvent("__stylepeek_export_mse_video", { detail: { reqId, blobUrl } }));
    });
  }

  function getVideoPrimaryUrl(video) {
    if (video.dataset.spOrigVideoSrc && !video.dataset.spOrigVideoSrc.startsWith("blob:")) {
      return video.dataset.spOrigVideoSrc;
    }
    const direct = video.currentSrc || video.getAttribute("src") || "";
    if (direct && !direct.startsWith("blob:")) return stripRangeParams(direct);
    const srcEl = video.querySelector("source[src]");
    if (srcEl) {
      const s = srcEl.getAttribute("src") || "";
      if (s && !s.startsWith("blob:")) return stripRangeParams(s);
    }
    return direct || "";
  }

  function triggerExtensionDownload(url, filename) {
    return new Promise((resolve) => {
      if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
        try {
          chrome.runtime.sendMessage({ action: "downloadFile", url, filename }, (resp) => {
            if (!chrome.runtime.lastError && resp && (resp.ok || resp.success)) {
              resolve(true);
              return;
            }
            resolve(false);
          });
          setTimeout(() => resolve(false), 1500);
          return;
        } catch {}
      }
      resolve(false);
    });
  }

  async function downloadRenderedVideo(video) {
    if (!video) {
      // Fall back to the most centered visible <video> on screen
      const vids = Array.from(document.querySelectorAll("video")).filter((v) => {
        const r = v.getBoundingClientRect();
        return r.width > 40 && r.height > 40 && r.bottom > 0 && r.top < (window.innerHeight || 800);
      });
      if (vids.length > 0) {
        vids.sort((a, b) => {
          const mid = (window.innerHeight || 800) / 2;
          const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
          return Math.abs((ra.top + ra.bottom) / 2 - mid) - Math.abs((rb.top + rb.bottom) / 2 - mid);
        });
        video = vids[0];
      }
    }

    const baseName = `${getSiteSlug()}_video_${Date.now()}`;
    const directUrl = video ? getVideoPrimaryUrl(video) : "";
    const sniffed = await querySniffedNetworkVideos();
    const bestDirect = sniffed.find((v) => !v.isManifest && /^https?:\/\//i.test(v.url));
    const bestManifest = sniffed.find((v) => v.isManifest && /^https?:\/\//i.test(v.url));

    // Tier 0 (Best): Local yt-dlp + ffmpeg daemon via background.js bridge (immune to CSP/Mixed Content!)
    try {
      if (window.showToast) window.showToast("Downloading merged MP4 via yt-dlp + ffmpeg...");
      const postUrl = resolvePostUrlForMedia(video);
      const data = await postToLocalDaemon("/download-video", {
        pageUrl: postUrl,
        directUrl: (/^https?:\/\//i.test(directUrl) ? directUrl : (bestDirect?.url || "")),
        manifestUrl: bestManifest?.url || "",
        title: getSiteSlug()
      });
      if (data?.ok) {
        if (video) {
          const existingId = pickedElToId.get(video);
          const b = existingId ? bricks.find((x) => x.id === existingId) : null;
          if (b && data.localUrl) {
            b.src = data.relPath || data.localUrl;
            b.localUrl = data.localUrl;
            persistBrickToDiskAsync();
          }
        }
        if (window.showToast) window.showToast(data.message || "Saved MP4 to Downloads\\StylePeek-Videos!");
        return;
      }
    } catch {}

    // Tier 1: Direct http(s) <video> URL (lossless original)
    if (directUrl && /^https?:\/\//i.test(directUrl)) {
      const ext = /\.webm(\?|$)/i.test(directUrl) ? "webm" : "mp4";
      const ok = await triggerExtensionDownload(directUrl, `${baseName}.${ext}`);
      if (ok) {
        if (window.showToast) window.showToast(`Downloading ${baseName}.${ext}...`);
        return;
      }
    }

    // Tier 2: Network MIME Sniffer (chrome.webRequest.onHeadersReceived in background.js — zero DOM/React hacks!)
    if (bestDirect) {
      const ext = /webm/i.test(bestDirect.mime) ? "webm" : "mp4";
      const ok = await triggerExtensionDownload(bestDirect.url, `${baseName}.${ext}`);
      if (ok) {
        if (window.showToast) window.showToast(`Downloading sniffed ${ext.toUpperCase()} (${Math.round((bestDirect.size || 0) / 1024) || "?"} KB)...`);
        return;
      }
    }

    // Tier 3: Lossless SourceBuffer.appendBuffer capture (for pure blob: MSE streams!)
    const blobSrc = (video && (video.currentSrc || video.getAttribute("src") || "")) || "";
    const mseResult = await exportMseSourceBufferVideo(blobSrc);
    if (mseResult && mseResult.url) {
      const ext = /webm/i.test(mseResult.mime || "") ? "webm" : "mp4";
      const a = document.createElement("a");
      a.href = mseResult.url;
      a.download = `${baseName}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(mseResult.url), 10000);
      if (window.showToast) window.showToast(`Saved buffered MSE video: ${baseName}.${ext}`);
      return;
    }

    if (window.showToast) window.showToast("Play the video for 1-2s first so the browser buffers it, then click ⬇ Video.");
  }

  function getVideoSources(video) {
    if (video.dataset.spOrigSources) {
      try { return JSON.parse(video.dataset.spOrigSources); } catch {}
    }
    const list = [];
    video.querySelectorAll("source").forEach((s) => {
      const src = s.getAttribute("src") || s.getAttribute("data-src") || "";
      if (src) list.push({ src, type: s.getAttribute("type") || "" });
    });
    return list;
  }

  function evictVideo(video) {
    if (video.dataset.spEvicted === "1") return;
    if (video === hoveredMedia) return; // Never evict the video currently under the user's cursor
    const url = getVideoPrimaryUrl(video);
    const sources = getVideoSources(video);
    // Do not evict if we have no restorable URL (e.g., pure MSE blob stream with no fallback URL)
    if ((!url || url.startsWith("blob:")) && sources.length === 0) {
      try { video.pause(); } catch {}
      return;
    }
    const poster = captureVideoPosterQuick(video);
    const r = video.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && !video.dataset.spOrigStyle) {
      video.dataset.spOrigStyle = video.getAttribute("style") || "";
      video.style.minWidth = `${Math.round(r.width)}px`;
      video.style.minHeight = `${Math.round(r.height)}px`;
    }
    if (url && !url.startsWith("blob:")) video.dataset.spOrigVideoSrc = url;
    if (sources.length > 0) video.dataset.spOrigSources = JSON.stringify(sources);
    if (poster) {
      video.dataset.spCurPoster = poster;
      video.setAttribute("poster", poster);
      video.style.backgroundImage = `url("${poster}")`;
      video.style.backgroundSize = "cover";
      video.style.backgroundPosition = "center";
    }
    try {
      video.pause();
      video.removeAttribute("src");
      video.querySelectorAll("source").forEach((s) => s.remove());
      video.load(); // Forces Chromium to free hardware GPU video decoder immediately
    } catch {}
    video.style.contentVisibility = "auto";
    video.dataset.spEvicted = "1";
    evictedCount++;
  }

  function restoreVideo(video, allowPlay) {
    if (!video) return;
    video.style.contentVisibility = "visible";
    if (video.dataset.spEvicted === "1") {
      const sources = getVideoSources(video);
      const url = video.dataset.spOrigVideoSrc || "";
      if (sources.length > 0 && video.querySelectorAll("source").length === 0) {
        sources.forEach((item) => {
          const s = document.createElement("source");
          s.src = item.src;
          if (item.type) s.type = item.type;
          video.appendChild(s);
        });
      } else if (url && !url.startsWith("blob:") && !video.getAttribute("src")) {
        video.setAttribute("src", url);
      }
      try { video.load(); } catch {}
      video.dataset.spEvicted = "0";
      evictedCount = Math.max(0, evictedCount - 1);
    } else {
      // Promote lazy data-src on videos that haven't loaded yet
      const lazySrc = video.getAttribute("data-src") || video.getAttribute("data-video-src");
      if (lazySrc && !video.getAttribute("src") && !video.currentSrc) {
        video.setAttribute("src", lazySrc);
        try { video.load(); } catch {}
      }
    }
    if (allowPlay) {
      try {
        video.muted = true;
        video.playsInline = true;
        video.play().catch(() => {});
      } catch {}
    }
  }

  function evictImage(img) {
    if (img.dataset.spEvicted === "1") return;
    if (img === hoveredMedia) return; // Never evict the image currently under the user's cursor
    const src = img.currentSrc || img.getAttribute("src") || "";
    if (!src || src === BLANK_GIF || src.startsWith("data:image/svg")) return;
    // Never evict an image that hasn't finished decoding yet (keeps blank placeholders from getting frozen)
    if (!img.complete || img.naturalWidth === 0) return;
    const r = img.getBoundingClientRect();
    if (r.width < 48 || r.height < 48) return; // Don't bother evicting tiny UI icons
    img.dataset.spOrigSrc = img.getAttribute("src") || src;
    if (img.getAttribute("srcset")) {
      img.dataset.spOrigSrcset = img.getAttribute("srcset");
      img.removeAttribute("srcset");
    }
    img.dataset.spOrigStyle = img.getAttribute("style") || "";
    img.style.width = `${Math.round(r.width)}px`;
    img.style.height = `${Math.round(r.height)}px`;
    img.style.background = "rgba(128,128,128,0.12)";
    img.style.contentVisibility = "auto";
    img.setAttribute("src", BLANK_GIF);
    img.dataset.spEvicted = "1";
    evictedCount++;
  }

  function restoreImage(img) {
    if (!img) return;
    img.style.contentVisibility = "visible";
    if (img.loading === "lazy") img.loading = "eager";
    if (img.dataset.spEvicted === "1") {
      if (img.dataset.spOrigSrcset) img.setAttribute("srcset", img.dataset.spOrigSrcset);
      if (img.dataset.spOrigSrc) img.setAttribute("src", img.dataset.spOrigSrc);
      img.dataset.spEvicted = "0";
      evictedCount = Math.max(0, evictedCount - 1);
    } else {
      // Promote site lazy-load attributes so blank on-screen images render immediately
      const lazySrc =
        img.getAttribute("data-src") ||
        img.getAttribute("data-lazy-src") ||
        img.getAttribute("data-original") ||
        img.getAttribute("data-lazy");
      const cur = img.getAttribute("src") || "";
      if (lazySrc && (!cur || cur === BLANK_GIF || cur.startsWith("data:image/svg") || cur.startsWith("data:image/gif"))) {
        img.setAttribute("src", lazySrc);
      }
      const lazySrcset = img.getAttribute("data-srcset");
      if (lazySrcset && !img.getAttribute("srcset")) {
        img.setAttribute("srcset", lazySrcset);
      }
    }
  }

  // Instant hover-to-hydrate: hovering ANY media forces it to load & render in memory immediately
  function hydrateMediaOnDemand(el) {
    if (!el) return;
    if (el.tagName === "VIDEO") {
      restoreVideo(el, true);
    } else if (el.tagName === "IMG") {
      restoreImage(el);
      try {
        el.decoding = "sync";
        if (typeof el.decode === "function") el.decode().catch(() => {});
      } catch {}
    }
  }

  function runDirectionalVirtualizer(isIdle = false) {
    if (!active) return;
    const vh = window.innerHeight || 800;
    const vw = window.innerWidth || 1200;
    // Generous safe window around viewport so NOTHING visible on screen is ever blank,
    // while still keeping far off-screen media evicted in the opposite scroll direction!
    const topBound = scrollDir >= 0 ? -vh * 1.1 : -vh * 2.2;
    const bottomBound = scrollDir >= 0 ? vh * 3.0 : vh * 2.1;
    const leftBound = -vw * 0.5;
    const rightBound = vw * 1.5;

    // 1. Virtualize images
    const imgs = document.querySelectorAll("img");
    for (let i = 0; i < imgs.length; i++) {
      const img = imgs[i];
      if (img.closest("#sp-curator-bar")) continue;
      const r = img.getBoundingClientRect();
      // Ignore collapsed/hidden elements so we never corrupt off-tab images
      if (r.width === 0 && r.height === 0) continue;
      const inWindow =
        r.bottom >= topBound && r.top <= bottomBound &&
        r.right >= leftBound && r.left <= rightBound;
      if (inWindow || img === hoveredMedia) restoreImage(img);
      else evictImage(img);
    }

    // 2. Virtualize videos (max MAX_ACTIVE_VIDEOS active + hovered video; all others frozen to static poster!)
    const videos = Array.from(document.querySelectorAll("video"));
    const onScreenVideos = [];
    for (const v of videos) {
      if (v.closest("#sp-curator-bar")) continue;
      const r = v.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const visible = r.bottom > -vh * 0.25 && r.top < vh * 1.25 && r.right > 0 && r.left < vw;
      if (visible || v === hoveredMedia) {
        const centerDist = v === hoveredMedia ? -1 : Math.abs((r.top + r.bottom) / 2 - vh / 2);
        onScreenVideos.push({ v, centerDist });
      } else {
        evictVideo(v);
      }
    }
    onScreenVideos.sort((a, b) => a.centerDist - b.centerDist);
    onScreenVideos.forEach((item, idx) => {
      if (idx < MAX_ACTIVE_VIDEOS || item.v === hoveredMedia) {
        restoreVideo(item.v, item.v === hoveredMedia || (isIdle && idx === 0));
      } else {
        evictVideo(item.v);
      }
    });

    updateBadgesPositions();
    updateBarText();
  }

  function restoreAllEvictedMedia() {
    document.querySelectorAll("img[data-sp-evicted='1']").forEach(restoreImage);
    document.querySelectorAll("video[data-sp-evicted='1']").forEach((v) => restoreVideo(v, false));
    evictedCount = 0;
  }

  function postToLocalDaemon(reqPath, body) {
    return new Promise((resolve) => {
      try {
        if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
          chrome.runtime.sendMessage({ action: "spDaemonPost", path: reqPath, body }, (resp) => {
            if (!chrome.runtime.lastError && resp && resp.data) {
              resolve(resp.data);
              return;
            }
            fetch(`http://127.0.0.1:47821${reqPath}`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body || {})
            })
              .then((r) => r.json())
              .then(resolve)
              .catch(() => resolve(null));
          });
          return;
        }
      } catch {}
      fetch(`http://127.0.0.1:47821${reqPath}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body || {})
      })
        .then((r) => r.json())
        .then(resolve)
        .catch(() => resolve(null));
    });
  }

  function resolvePostUrlForMedia(el) {
    try {
      if (/\/(p|reel|tv)\/[A-Za-z0-9_-]+/i.test(location.pathname) || /\/(watch|video|status)\//i.test(location.pathname)) {
        if (!/\/reels\/audio\//i.test(location.pathname)) {
          return location.href;
        }
      }
      const isGoodPostHref = (href) =>
        href && !/\/reels\/audio\//i.test(href) && (/\/(p|reel|tv)\/[A-Za-z0-9_-]+/i.test(href) || /\/(watch|video|status)\//i.test(href));
      if (el && el.closest) {
        const link = el.closest("a[href]");
        if (link && isGoodPostHref(link.href)) {
          return link.href;
        }
        const art = el.closest("article, [role='presentation'], [role='dialog']");
        if (art) {
          const postLinks = art.querySelectorAll("a[href]");
          for (const pl of postLinks) {
            if (isGoodPostHref(pl.href)) return pl.href;
          }
        }
      }
    } catch {}
    return location.href;
  }

  /* ── 2. Brick-by-Brick Live HTML Builder ── */
  function buildBrickHtml(brick, index) {
    const playableSrc = brick.relPath || brick.localUrl || (/^blob:/i.test(brick.src || "") ? "" : brick.src);
    const needsDaemon = brick.type === "video" && !playableSrc;
    const dlHref = playableSrc || "#";
    const postUrl = brick.pageUrl || location.href;

    const mediaTag = brick.type === "video"
      ? `<div class="sp-media-box" data-type="video" data-src="${escapeHtml(playableSrc)}" data-page-url="${escapeHtml(postUrl)}" data-poster="${escapeHtml(brick.poster || "")}">
           ${brick.poster ? `<img class="sp-poster" src="${escapeHtml(brick.poster)}" alt="${escapeHtml(brick.alt)}" loading="lazy">` : `<div class="sp-poster-ph">VIDEO</div>`}
           <span class="sp-play-pill">▶ Video</span>
         </div>`
      : `<div class="sp-media-box" data-type="image" data-src="${escapeHtml(brick.src)}">
           <img class="sp-lazy-img" data-src="${escapeHtml(brick.src)}" src="${BLANK_GIF}" alt="${escapeHtml(brick.alt)}" loading="lazy">
         </div>`;

    return `  <article class="sp-brick" data-brick-id="${escapeHtml(brick.id)}" data-type="${brick.type}" data-idx="${index}">
    ${mediaTag}
    <div class="sp-brick-meta">
      <span class="sp-brick-num">#${index + 1}</span>
      <span class="sp-brick-label" title="${escapeHtml(brick.alt || brick.src)}">${escapeHtml(brick.alt || (brick.type === "video" ? "Picked Video" : "Picked Image"))}</span>
      <a class="sp-brick-link" href="${escapeHtml(dlHref)}" data-page-url="${escapeHtml(postUrl)}" data-needs-daemon="${needsDaemon ? "1" : "0"}" ${needsDaemon ? "" : 'download target="_blank" rel="noopener"'}>Download ⬇</a>
    </div>
  </article>`;
  }

  function assembleCuratedHtmlDocument() {
    const title = escapeHtml(document.title || location.hostname || "Curated Media");
    const sourceUrl = escapeHtml(location.href);
    const brickMarkup = bricks.map((b, i) => buildBrickHtml(b, i)).join("\n");

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title} — Curated Media (${bricks.length})</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #0E0F12; color: #F4F4F5; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; padding: 20px; }
    header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; max-width: 1400px; margin: 0 auto 20px; padding-bottom: 14px; border-bottom: 1px solid #27272A; }
    h1 { font-size: 18px; font-weight: 700; }
    .sub { font-size: 12px; color: #A1A1AA; margin-top: 3px; }
    .sub a { color: #10B981; text-decoration: none; }
    .filters { display: flex; gap: 6px; }
    .filters button { background: #18181B; color: #E4E4E7; border: 1px solid #27272A; border-radius: 999px; padding: 6px 12px; font-size: 12px; font-weight: 600; cursor: pointer; }
    .filters button.active { background: #10B981; color: #052E16; border-color: #10B981; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 16px; max-width: 1400px; margin: 0 auto; }
    .sp-brick { background: #16181D; border: 1px solid #262932; border-radius: 12px; overflow: hidden; display: flex; flex-direction: column; content-visibility: auto; contain-intrinsic-size: 300px 320px; }
    .sp-brick.hidden { display: none; }
    .sp-media-box { position: relative; width: 100%; aspect-ratio: 4 / 3; background: #0B0C0F; overflow: hidden; cursor: pointer; }
    .sp-media-box img, .sp-media-box video { width: 100%; height: 100%; object-fit: cover; display: block; }
    .sp-poster-ph { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; color: #71717A; font-weight: 700; font-size: 13px; letter-spacing: 0.08em; }
    .sp-play-pill { position: absolute; bottom: 10px; right: 10px; background: rgba(0,0,0,0.75); color: #fff; font-size: 11px; font-weight: 700; padding: 4px 9px; border-radius: 999px; pointer-events: none; }
    .sp-brick-meta { display: flex; align-items: center; gap: 8px; padding: 10px 12px; font-size: 12px; }
    .sp-brick-num { color: #10B981; font-weight: 700; flex-shrink: 0; }
    .sp-brick-label { flex: 1; color: #D4D4D8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sp-brick-link { color: #93C5FD; text-decoration: none; font-size: 11px; flex-shrink: 0; }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>${title}</h1>
      <div class="sub">${bricks.length} curated items &middot; Source: <a href="${sourceUrl}" target="_blank" rel="noopener">${sourceUrl}</a></div>
    </div>
    <div class="filters">
      <span id="spDaemonStatus" style="font-size:11px;color:#A1A1AA;align-self:center;margin-right:4px;">Checking Video Engine...</span>
      <a id="spWakeDaemon" href="stylepeek-daemon://start" style="display:none;background:#3B82F6;color:#fff;border-radius:999px;padding:6px 12px;font-size:12px;font-weight:600;text-decoration:none;">Wake Video Engine</a>
      <button class="active" data-f="all">All (${bricks.length})</button>
      <button data-f="image">Images (${bricks.filter((b) => b.type === "image").length})</button>
      <button data-f="video">Videos (${bricks.filter((b) => b.type === "video").length})</button>
    </div>
  </header>
  <main class="grid" id="spGrid">
${brickMarkup}
  </main>
  <script>
  (function(){
    // Built-in 60fps Directional Virtualizer + 1-Video Pool so huge curated HTML files stay fast
    var BLANK = "${BLANK_GIF}";
    var lastY = window.scrollY || 0, dir = 1, activeVid = null, activeBox = null;
    function freeVideo(){
      if(!activeVid) return;
      try { activeVid.pause(); activeVid.removeAttribute("src"); activeVid.load(); } catch(e){}
      if(activeVid.parentNode) activeVid.remove();
      activeVid = null; activeBox = null;
    }
    var wakeTried = false;
    async function pingDaemonHealth(){
      try {
        var c = new AbortController();
        var t = setTimeout(function(){ c.abort(); }, 1200);
        var r = await fetch("http://127.0.0.1:47821/health", { signal: c.signal });
        clearTimeout(t);
        if(r.ok) return true;
      } catch(e){}
      return false;
    }
    async function ensureDaemonRunning(autoWake){
      var st = document.getElementById("spDaemonStatus");
      var wk = document.getElementById("spWakeDaemon");
      if(await pingDaemonHealth()){
        if(st){ st.textContent = "● Video Engine Ready"; st.style.color = "#10B981"; }
        if(wk) wk.style.display = "none";
        return true;
      }
      if(st){ st.textContent = autoWake ? "Waking Video Engine..." : "Video Engine Offline"; st.style.color = "#F59E0B"; }
      if(wk) wk.style.display = "inline-block";
      if(autoWake && !wakeTried){
        wakeTried = true;
        try {
          var ifr = document.createElement("iframe");
          ifr.style.display = "none";
          ifr.src = "stylepeek-daemon://start";
          document.body.appendChild(ifr);
          setTimeout(function(){ try { ifr.remove(); } catch(e){} }, 1500);
        } catch(e){}
        for(var k = 0; k < 8; k++){
          await new Promise(function(r){ setTimeout(r, 600); });
          if(await pingDaemonHealth()){
            if(st){ st.textContent = "● Video Engine Ready"; st.style.color = "#10B981"; }
            if(wk) wk.style.display = "none";
            return true;
          }
        }
        if(st){ st.textContent = "Click Wake Video Engine"; st.style.color = "#F59E0B"; }
      }
      return false;
    }
    ensureDaemonRunning(true);
    async function resolveVideoViaDaemon(pageUrl, btnEl){
      if(!pageUrl) return "";
      await ensureDaemonRunning(true);
      try {
        if(btnEl) btnEl.textContent = "Fetching MP4...";
        var res = await fetch("http://127.0.0.1:47821/download-video", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pageUrl: pageUrl, title: document.title || "video" })
        });
        var data = await res.json();
        if(res.ok && data && data.ok && data.localUrl){
          return data.localUrl;
        }
      } catch(e){}
      return "";
    }
    async function mountVideo(box){
      var src = box.getAttribute("data-src");
      if(!src || src.indexOf("blob:") === 0){
        var pill = box.querySelector(".sp-play-pill");
        src = await resolveVideoViaDaemon(box.getAttribute("data-page-url"), pill);
        if(src){
          box.setAttribute("data-src", src);
          var art = box.closest(".sp-brick");
          var lnk = art && art.querySelector(".sp-brick-link");
          if(lnk){ lnk.href = src + "&download=1"; lnk.setAttribute("data-needs-daemon", "0"); lnk.setAttribute("download", ""); }
        }
        if(pill) pill.textContent = src ? "▶ Playing" : "▶ Video (Start daemon)";
      }
      if(!src) return;
      if(activeBox === box && activeVid) return;
      freeVideo();
      var v = document.createElement("video");
      v.src = src; v.controls = true; v.autoplay = true; v.muted = false; v.loop = true; v.playsInline = true;
      v.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;background:#000;";
      box.appendChild(v);
      activeVid = v; activeBox = box;
    }
    function syncWindow(){
      var vh = window.innerHeight || 800;
      var topB = dir >= 0 ? -vh * 0.5 : -vh * 1.5;
      var botB = dir >= 0 ? vh * 2.5 : vh * 1.5;
      document.querySelectorAll("img.sp-lazy-img").forEach(function(img){
        var r = img.getBoundingClientRect();
        if(r.bottom >= topB && r.top <= botB){
          var ds = img.getAttribute("data-src");
          if(ds && img.getAttribute("src") !== ds) img.setAttribute("src", ds);
        } else if(img.getAttribute("src") !== BLANK){
          img.setAttribute("src", BLANK);
        }
      });
      if(activeBox){
        var br = activeBox.getBoundingClientRect();
        if(br.bottom < 0 || br.top > vh) freeVideo();
      }
    }
    document.getElementById("spGrid").addEventListener("click", async function(e){
      var lnk = e.target.closest(".sp-brick-link");
      if(lnk){
        var href = lnk.getAttribute("href") || "";
        if(lnk.getAttribute("data-needs-daemon") === "1" || href === "#" || href.indexOf("blob:") === 0){
          e.preventDefault();
          var localUrl = await resolveVideoViaDaemon(lnk.getAttribute("data-page-url"), lnk);
          if(localUrl){
            lnk.href = localUrl + "&download=1";
            lnk.setAttribute("data-needs-daemon", "0");
            lnk.setAttribute("download", "");
            lnk.textContent = "Download ⬇";
            var a = document.createElement("a");
            a.href = localUrl + "&download=1";
            a.download = "";
            document.body.appendChild(a);
            a.click();
            a.remove();
          } else {
            lnk.textContent = "Run daemon first";
          }
        }
        return;
      }
      var box = e.target.closest(".sp-media-box[data-type='video']");
      if(box) mountVideo(box);
    });
    document.querySelectorAll(".filters button").forEach(function(btn){
      btn.addEventListener("click", function(){
        document.querySelectorAll(".filters button").forEach(function(b){ b.classList.remove("active"); });
        btn.classList.add("active");
        var f = btn.getAttribute("data-f");
        document.querySelectorAll(".sp-brick").forEach(function(el){
          el.classList.toggle("hidden", f !== "all" && el.getAttribute("data-type") !== f);
        });
        syncWindow();
      });
    });
    window.addEventListener("scroll", function(){
      var y = window.scrollY || 0;
      dir = y >= lastY ? 1 : -1;
      lastY = y;
      requestAnimationFrame(syncWindow);
    }, { passive: true });
    syncWindow();
  })();
  </script>
</body>
</html>`;
  }

  // Stream updated brick-by-brick HTML to disk immediately after every click (when local daemon is running)
  function persistBrickToDiskAsync() {
    const filename = `${getSiteSlug()}.html`;
    const html = assembleCuratedHtmlDocument();
    postToLocalDaemon("/curator-brick", { filename, html, count: bricks.length })
      .then((d) => {
        if (d?.ok && d.filePath) {
          diskSavePath = d.filePath;
          updateBarText();
        }
      })
      .catch(() => {});
  }

  /* ── 3. Client-Side Click-to-Pick (Blocks Site Popups & Navigation) ── */
  function resolveMediaTarget(target, clientX, clientY) {
    if (!target || target.nodeType !== 1) return null;
    if (target.closest("#sp-curator-bar") || target.closest("#sp-root")) return null;

    // 1. Pierce through ANY transparent overlay divs / play scrims at exact pointer coordinates (Instagram, Reels, TikTok, X, etc.)
    if (typeof clientX === "number" && typeof clientY === "number" && typeof document.elementsFromPoint === "function") {
      try {
        const stack = document.elementsFromPoint(clientX, clientY);
        let firstImg = null;
        for (const el of stack) {
          if (!el || el.nodeType !== 1) continue;
          if (el.id === "sp-curator-hover-ring" || el.classList?.contains("sp-cur-picked-badge")) continue;
          if (el.closest("#sp-curator-bar") || el.closest("#sp-root")) return null;
          if (el.tagName === "VIDEO") {
            const r = el.getBoundingClientRect();
            if (r.width >= 40 && r.height >= 40) return el;
          }
          if (!firstImg && el.tagName === "IMG") {
            const r = el.getBoundingClientRect();
            if (r.width >= 48 && r.height >= 48) firstImg = el;
          }
        }
        // Check ancestor wrappers of top-most hit element for sibling <video> covering the pointer
        let cur = target;
        for (let depth = 0; cur && depth < 6 && cur !== document.body; depth++, cur = cur.parentElement) {
          const vids = cur.querySelectorAll("video");
          for (const v of vids) {
            const r = v.getBoundingClientRect();
            if (r.width >= 40 && r.height >= 40 && clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
              return v;
            }
          }
        }
        if (firstImg) return firstImg;
      } catch {}
    }

    // 2. Direct <img> or <video> fallback
    if (target.tagName === "VIDEO" || target.tagName === "IMG") return target;

    // 3. Walk up card/container wrappers for tightly wrapped media
    let cur = target.parentElement;
    for (let depth = 0; cur && depth < 5 && cur !== document.body; depth++, cur = cur.parentElement) {
      const vid = cur.querySelector("video");
      if (vid) {
        const vr = vid.getBoundingClientRect();
        if (vr.width >= 60 && vr.height >= 60) return vid;
      }
      const img = cur.querySelector("img");
      if (img) {
        const ir = img.getBoundingClientRect();
        const cr = cur.getBoundingClientRect();
        if (ir.width >= 60 && ir.height >= 60 && cr.width <= ir.width * 1.6 && cr.height <= ir.height * 1.8) {
          return img;
        }
      }
    }
    return null;
  }

  function extractMediaInfo(el) {
    const r = el.getBoundingClientRect();
    if (el.tagName === "VIDEO") {
      const src = getVideoPrimaryUrl(el);
      if (!src) return null;
      let absSrc = src;
      try { absSrc = new URL(src, location.href).href; } catch {}
      const poster = captureVideoPosterQuick(el);
      return {
        type: "video",
        src: absSrc,
        poster,
        alt: el.getAttribute("aria-label") || el.getAttribute("title") || "Video",
        width: Math.round(r.width),
        height: Math.round(r.height)
      };
    }
    const rawSrc = el.dataset.spOrigSrc || el.currentSrc || el.getAttribute("src") || "";
    if (!rawSrc || rawSrc === BLANK_GIF) return null;
    let absSrc = rawSrc;
    try { absSrc = new URL(rawSrc, location.href).href; } catch {}
    return {
      type: "image",
      src: absSrc,
      poster: "",
      alt: el.getAttribute("alt") || el.getAttribute("title") || "",
      width: Math.round(r.width),
      height: Math.round(r.height)
    };
  }

  function refreshAllBadges() {
    // Re-number badges after add/remove
    bricks.forEach((b, idx) => {
      let badge = idToBadge.get(b.id);
      if (!badge) {
        badge = document.createElement("div");
        badge.className = "sp-cur-picked-badge";
        document.body.appendChild(badge);
        idToBadge.set(b.id, badge);
      }
      badge.textContent = `✓ #${idx + 1}`;
    });
    updateBadgesPositions();
  }

  function updateBadgesPositions() {
    for (const [id, badge] of idToBadge.entries()) {
      const el = idToEl.get(id);
      if (!el || !el.isConnected) {
        badge.style.display = "none";
        continue;
      }
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight || r.width < 10) {
        badge.style.display = "none";
      } else {
        badge.style.display = "block";
        badge.style.left = `${Math.max(4, Math.round(r.left + 8))}px`;
        badge.style.top = `${Math.max(4, Math.round(r.top + 8))}px`;
      }
    }
  }

  function togglePickElement(el) {
    const existingId = pickedElToId.get(el);
    if (existingId) {
      // Unpick & remove brick immediately
      const idx = bricks.findIndex((b) => b.id === existingId);
      if (idx !== -1) bricks.splice(idx, 1);
      pickedElToId.delete(el);
      idToEl.delete(existingId);
      el.removeAttribute("data-sp-cur-picked");
      const badge = idToBadge.get(existingId);
      if (badge) { badge.remove(); idToBadge.delete(existingId); }
      refreshAllBadges();
      updateBarText();
      persistBrickToDiskAsync();
      return;
    }

    const info = extractMediaInfo(el);
    if (!info) return;
    const id = `b_${++brickSeq}`;
    const postUrl = resolvePostUrlForMedia(el);
    const brick = { id, ...info, pageUrl: postUrl, localUrl: "", relPath: "", _dlStatus: "", _dlPromise: null };
    bricks.push(brick);
    pickedElToId.set(el, id);
    idToEl.set(id, el);
    el.setAttribute("data-sp-cur-picked", "true");
    refreshAllBadges();
    updateBarText();
    // Build & persist brick immediately on click!
    persistBrickToDiskAsync();

    // Auto-download video to static ./StylePeek-Videos/*.mp4 via 2-worker queue
    if (brick.type === "video" && (/^blob:/i.test(brick.src || "") || /instagram\.com|tiktok\.com|youtube\.com|youtu\.be|x\.com|twitter\.com|reddit\.com/i.test(location.hostname))) {
      enqueueVideoBrickDownload(brick);
    }
  }

  const videoDownloadQueue = [];
  let activeVideoDownloads = 0;
  function pumpVideoDownloadQueue() {
    while (activeVideoDownloads < 2 && videoDownloadQueue.length > 0) {
      const job = videoDownloadQueue.shift();
      activeVideoDownloads++;
      job.run().finally(() => {
        activeVideoDownloads--;
        pumpVideoDownloadQueue();
      });
    }
  }

  function enqueueVideoBrickDownload(brick) {
    if (!brick || brick.relPath || brick._dlPromise) return brick?._dlPromise || Promise.resolve();
    brick._dlStatus = "queued";
    brick._dlPromise = new Promise((resolve) => {
      videoDownloadQueue.push({
        run: async () => {
          brick._dlStatus = "downloading";
          try {
            const d = await postToLocalDaemon("/download-video", {
              pageUrl: brick.pageUrl,
              directUrl: /^https?:\/\//i.test(brick.src || "") ? brick.src : "",
              title: getSiteSlug()
            });
            if (d?.ok && (d.relPath || d.localUrl)) {
              brick.relPath = d.relPath || d.localUrl;
              brick.localUrl = d.localUrl || "";
              brick.src = d.relPath || d.localUrl;
              brick._dlStatus = "done";
              persistBrickToDiskAsync();
            } else {
              brick._dlStatus = "error";
            }
          } catch {
            brick._dlStatus = "error";
          }
          resolve();
        }
      });
      pumpVideoDownloadQueue();
    });
    return brick._dlPromise;
  }

  function onPointerMove(e) {
    if (!active || pickPaused || e.altKey) {
      if (hoverRingEl) hoverRingEl.style.display = "none";
      hoveredMedia = null;
      return;
    }
    const media = resolveMediaTarget(e.target, e.clientX, e.clientY);
    if (media && media !== hoveredMedia) {
      hoveredMedia = media;
      // Immediately hydrate & render hovered image/video in memory so it is NEVER blank!
      hydrateMediaOnDemand(media);
    } else if (!media) {
      hoveredMedia = null;
    }
    if (!media || !hoverRingEl) {
      if (hoverRingEl) hoverRingEl.style.display = "none";
      return;
    }
    const r = media.getBoundingClientRect();
    hoverRingEl.style.display = "block";
    hoverRingEl.style.left = `${Math.round(r.left)}px`;
    hoverRingEl.style.top = `${Math.round(r.top)}px`;
    hoverRingEl.style.width = `${Math.round(r.width)}px`;
    hoverRingEl.style.height = `${Math.round(r.height)}px`;
  }

  function interceptClientClick(e) {
    if (!active || pickPaused || e.altKey) return;
    if (e.target && e.target.closest && e.target.closest("#sp-curator-bar")) return;
    const media = resolveMediaTarget(e.target, e.clientX, e.clientY);
    if (!media) return;
    // Block site popup/modal/navigation completely — click is strictly client-side!
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    if (e.type === "click") {
      togglePickElement(media);
    }
  }

  function onScroll() {
    const y = window.scrollY || 0;
    if (Math.abs(y - lastScrollY) > 2) {
      scrollDir = y >= lastScrollY ? 1 : -1;
      lastScrollY = y;
    }
    if (!scrollRaf) {
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0;
        runDirectionalVirtualizer(false);
      });
    }
    clearTimeout(scrollIdleTimer);
    scrollIdleTimer = setTimeout(() => runDirectionalVirtualizer(true), 180);
  }

  function updateBarText() {
    if (!barEl) return;
    const countEl = barEl.querySelector("#sp-cur-count");
    const metaEl = barEl.querySelector("#sp-cur-meta");
    if (countEl) countEl.textContent = `${bricks.length} picked`;
    if (metaEl) {
      metaEl.textContent = pickPaused
        ? "Picker OFF — click site normally"
        : (diskSavePath ? `${evictedCount} freed · auto-saved` : `${evictedCount} off-screen freed`);
    }
  }

  async function downloadCuratedHtml() {
    if (bricks.length === 0) {
      if (window.showToast) window.showToast("Click at least 1 image or video to pick it first!");
      return;
    }
    const saveBtn = barEl?.querySelector("#sp-curator-save");
    const pendingVideos = bricks.filter((b) => b.type === "video" && !b.relPath && (/^blob:/i.test(b.src || "") || b._dlStatus === "queued" || b._dlStatus === "downloading"));
    if (pendingVideos.length > 0) {
      let doneCnt = 0;
      if (saveBtn) saveBtn.textContent = `Saving 0/${pendingVideos.length} MP4...`;
      if (window.showToast) window.showToast(`Downloading ${pendingVideos.length} video(s) as static MP4s before saving .HTML...`);
      await Promise.allSettled(
        pendingVideos.map((b) =>
          enqueueVideoBrickDownload(b).then(() => {
            doneCnt++;
            if (saveBtn) saveBtn.textContent = `Saving ${doneCnt}/${pendingVideos.length} MP4...`;
          })
        )
      );
    }
    if (saveBtn) saveBtn.textContent = "Save .HTML";

    const html = assembleCuratedHtmlDocument();
    const filename = `${getSiteSlug()}.html`;
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    if (window.showToast) window.showToast(`Saved ${filename} (${bricks.length} picked items)`);
  }

  function isTypingElement(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
    return Boolean(el.isContentEditable);
  }

  function togglePickPause() {
    if (!active || !barEl) return;
    pickPaused = !pickPaused;
    const pBtn = barEl.querySelector("#sp-curator-pause");
    const dot = barEl.querySelector(".sp-cur-dot");
    if (pBtn) {
      pBtn.classList.toggle("paused", pickPaused);
      pBtn.textContent = pickPaused ? "Resume Pick" : "Pause";
    }
    if (dot) dot.style.setProperty("background", pickPaused ? "#F59E0B" : "#10B981", "important");
    if (pickPaused && hoverRingEl) hoverRingEl.style.display = "none";
    updateBarText();
  }

  function handleSpaceKey(e) {
    if (!active) return;
    if (e.code !== "Space" && e.key !== " ") return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isTypingElement(document.activeElement) || isTypingElement(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    if (e.type === "keydown" && !e.repeat) {
      togglePickPause();
    }
  }

  function stopMediaCurator() {
    active = false;
    window.removeEventListener("pointermove", onPointerMove, true);
    window.removeEventListener("pointerdown", interceptClientClick, true);
    window.removeEventListener("mousedown", interceptClientClick, true);
    window.removeEventListener("click", interceptClientClick, true);
    window.removeEventListener("scroll", onScroll, true);
    window.removeEventListener("keydown", handleSpaceKey, true);
    window.removeEventListener("keypress", handleSpaceKey, true);
    window.removeEventListener("keyup", handleSpaceKey, true);
    if (domObserver) { domObserver.disconnect(); domObserver = null; }
    clearTimeout(scrollIdleTimer);
    if (barEl) { barEl.remove(); barEl = null; }
    if (hoverRingEl) { hoverRingEl.remove(); hoverRingEl = null; }
    for (const badge of idToBadge.values()) badge.remove();
    idToBadge.clear();
    document.querySelectorAll("[data-sp-cur-picked]").forEach((el) => el.removeAttribute("data-sp-cur-picked"));
    restoreAllEvictedMedia();
  }

  function applySavedBarPosition(el, pos) {
    if (!el || !pos || typeof pos.left !== "number" || typeof pos.top !== "number") return;
    const rect = el.getBoundingClientRect();
    const maxL = Math.max(8, (window.innerWidth || 1200) - (rect.width || 280) - 8);
    const maxT = Math.max(8, (window.innerHeight || 800) - (rect.height || 44) - 8);
    const left = Math.max(8, Math.min(maxL, Math.round(pos.left)));
    const top = Math.max(8, Math.min(maxT, Math.round(pos.top)));
    el.style.setProperty("left", `${left}px`, "important");
    el.style.setProperty("top", `${top}px`, "important");
    el.style.setProperty("right", "auto", "important");
    el.style.setProperty("bottom", "auto", "important");
  }

  function loadSavedBarPosition(el) {
    try {
      if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get(["sp_curator_bar_pos"], (res) => {
          if (res && res.sp_curator_bar_pos) applySavedBarPosition(el, res.sp_curator_bar_pos);
        });
        return;
      }
    } catch {}
    try {
      const raw = localStorage.getItem("sp_curator_bar_pos");
      if (raw) applySavedBarPosition(el, JSON.parse(raw));
    } catch {}
  }

  function saveBarPosition(pos) {
    try {
      if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ sp_curator_bar_pos: pos });
      }
    } catch {}
    try { localStorage.setItem("sp_curator_bar_pos", JSON.stringify(pos)); } catch {}
  }

  function makeBarDraggable(el) {
    let dragging = false;
    let startX = 0, startY = 0, origL = 0, origT = 0;

    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      if (e.target && e.target.closest && e.target.closest("button")) return;
      dragging = true;
      el.classList.add("dragging");
      const r = el.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      origL = r.left;
      origT = r.top;
      try { el.setPointerCapture(e.pointerId); } catch {}
      e.preventDefault();
      e.stopPropagation();
    });

    el.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const nextPos = { left: origL + (e.clientX - startX), top: origT + (e.clientY - startY) };
      applySavedBarPosition(el, nextPos);
      e.preventDefault();
      e.stopPropagation();
    });

    const finishDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      el.classList.remove("dragging");
      try { el.releasePointerCapture(e.pointerId); } catch {}
      const r = el.getBoundingClientRect();
      saveBarPosition({ left: Math.round(r.left), top: Math.round(r.top) });
    };
    el.addEventListener("pointerup", finishDrag);
    el.addEventListener("pointercancel", finishDrag);
  }

  function startMediaCurator() {
    if (active) {
      updateBarText();
      return { success: true, active: true, count: bricks.length };
    }
    active = true;
    pickPaused = false;
    ensureStyles();

    hoverRingEl = document.createElement("div");
    hoverRingEl.id = "sp-curator-hover-ring";
    document.body.appendChild(hoverRingEl);

    barEl = document.createElement("div");
    barEl.id = "sp-curator-bar";
    barEl.title = "Drag anywhere to move";
    barEl.innerHTML = `
      <span class="sp-cur-grip" aria-hidden="true">⋮⋮</span>
      <span class="sp-cur-dot"></span>
      <strong id="sp-cur-count">0 picked</strong>
      <span id="sp-cur-meta" class="sp-cur-meta">Low-RAM active</span>
      <button type="button" id="sp-curator-pause" title="Pause or Resume picking (Spacebar, or hold Alt)">Pause</button>
      <button type="button" id="sp-curator-dl-vid" title="Download the currently visible/hovered rendered video (.mp4 / .webm)" style="background:#3B82F6 !important;color:#FFFFFF !important;">⬇ Video</button>
      <button type="button" id="sp-curator-save" title="Download brick-by-brick curated .HTML">Save .HTML</button>
      <button type="button" id="sp-curator-close" title="Exit Pick & Record Media">✕</button>
    `;
    document.body.appendChild(barEl);
    makeBarDraggable(barEl);
    loadSavedBarPosition(barEl);

    barEl.querySelector("#sp-curator-pause").addEventListener("click", togglePickPause);
    barEl.querySelector("#sp-curator-dl-vid").addEventListener("click", () => {
      const targetVid = (hoveredMedia && hoveredMedia.tagName === "VIDEO") ? hoveredMedia : null;
      downloadRenderedVideo(targetVid);
    });
    barEl.querySelector("#sp-curator-save").addEventListener("click", downloadCuratedHtml);
    barEl.querySelector("#sp-curator-close").addEventListener("click", stopMediaCurator);

    window.addEventListener("pointermove", onPointerMove, true);
    window.addEventListener("pointerdown", interceptClientClick, true);
    window.addEventListener("mousedown", interceptClientClick, true);
    window.addEventListener("click", interceptClientClick, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("keydown", handleSpaceKey, true);
    window.addEventListener("keypress", handleSpaceKey, true);
    window.addEventListener("keyup", handleSpaceKey, true);

    domObserver = new MutationObserver(() => {
      if (!scrollRaf) {
        scrollRaf = requestAnimationFrame(() => {
          scrollRaf = 0;
          runDirectionalVirtualizer(false);
        });
      }
    });
    domObserver.observe(document.body || document.documentElement, { childList: true, subtree: true });

    runDirectionalVirtualizer(true);
    if (window.showToast) window.showToast("Pick & Record Media ON — click images/videos to add bricks (popups blocked, Low-RAM active)");
    return { success: true, active: true, count: bricks.length };
  }

  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _, res) => {
      if (!msg || typeof msg !== "object") return false;
      if (msg.action === "spawnMediaCurator") {
        res(startMediaCurator());
        return true;
      }
      if (msg.action === "stopMediaCurator") {
        stopMediaCurator();
        res({ success: true, active: false });
        return true;
      }
      return false;
    });
  }

  SP.mediaCurator = { startMediaCurator, stopMediaCurator, downloadCuratedHtml };
})();
