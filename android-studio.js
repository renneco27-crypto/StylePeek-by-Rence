/**
 * StylePeek — Local Android App Studio Controller (Free Median.co Alternative)
 * android-studio.js
 */
(function () {
  const params = new URLSearchParams(location.search);
  const initialUrl = params.get("url") || "";
  const initialTitle = params.get("title") || "";
  const initialFavicon = params.get("favicon") || "";
  const sourceTabId = Number(params.get("tabId") || 0) || null;

  let currentIconDataUrl = initialFavicon || "";
  let rawOriginalIconDataUrl = initialFavicon || "";
  let isCustomIcon = false;
  let isLandscape = false;
  let isDarkSim = false;
  let isThreeBtnNav = true;
  let activeLiveSimUrl = "";

  const $ = (id) => document.getElementById(id);

  function slugify(str) {
    return (str || "myapp").toLowerCase().replace(/[^a-z0-9]/g, "") || "myapp";
  }

  function guessAppName(title, url) {
    if (title && title.trim()) {
      return title.split(/[|\-–—]/)[0].trim().slice(0, 28) || "MyApp";
    }
    try {
      const host = new URL(url).hostname.replace(/^www\./, "").split(".")[0];
      return host.charAt(0).toUpperCase() + host.slice(1);
    } catch {
      return "MyApp";
    }
  }

  function setBuildStatus(msg, cls = "") {
    const el = $("buildStatus");
    if (!el) return;
    el.textContent = msg;
    el.className = "status-pill show" + (cls ? " " + cls : "");
  }

  /* ── Sidebar Navigation ── */
  let autoBuildTriggeredForSession = false;
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".nav-item").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".section-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      const target = $("sec-" + btn.dataset.sec);
      if (target) target.classList.add("active");
    });
  });

  /* ── Initial Hydration ── */
  const isLocalPcUrl = (u) => /^file:\/\//i.test(u || "") || /^[a-zA-Z]:[\\/]/.test(u || "");
  const isLocalSiteUrl = (u) =>
    isLocalPcUrl(u) || /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(u || "");

  function syncLocalUrlNotice() {
    const url = ($("cfgTargetUrl").value || "").trim();
    const isLocalFile = isLocalPcUrl(url);
    const isLocal = isLocalSiteUrl(url);
    $("localFileNotice")?.classList.toggle("show", isLocalFile);
    if ($("cfgMode")) {
      $("cfgMode").value = isLocal ? "offline" : "live";
    }
  }

  const appName = guessAppName(initialTitle, initialUrl);
  $("cfgAppName").value = appName;
  $("cfgPackageId").value = `com.stylepeek.${slugify(appName)}`;
  $("cfgTargetUrl").value = initialUrl;
  $("sidebarAppName").textContent = appName;
  syncLocalUrlNotice();

  $("btnDismissAuditReminder")?.addEventListener("click", () => {
    const el = $("securityAuditReminder");
    if (el) el.style.display = "none";
  });
  $("btnDownloadSecurityPlan")?.addEventListener("click", () => {
    if (typeof window.downloadSecuritySetupPlan === "function") {
      window.downloadSecuritySetupPlan({
        appName: $("cfgAppName")?.value || appName,
        packageId: $("cfgPackageId")?.value || "",
        targetUrl: $("cfgTargetUrl")?.value || initialUrl
      });
    }
  });
  $("btnReceiverHelp")?.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    $("receiverHelpPopover")?.classList.toggle("open");
  });

  function sampleLogoEdgeColor(dataUrl) {
    return new Promise((resolve) => {
      if (!dataUrl) return resolve(null);
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const size = 64;
          const c = document.createElement("canvas");
          c.width = size;
          c.height = size;
          const ctx = c.getContext("2d");
          if (!ctx) return resolve(null);
          ctx.clearRect(0, 0, size, size);
          ctx.drawImage(img, 0, 0, size, size);
          const data = ctx.getImageData(0, 0, size, size).data;
          const buckets = new Map();
          let opaqueEdgeCount = 0;
          let opaqueTotal = 0;
          let lumSum = 0;

          for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
              const i = (y * size + x) * 4;
              const a = data[i + 3];
              if (a > 40) {
                opaqueTotal++;
                lumSum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
              }
              const isEdge = x < 3 || x >= size - 3 || y < 3 || y >= size - 3;
              if (isEdge && a >= 200) {
                opaqueEdgeCount++;
                // Quantize slightly (step 8) so anti-aliased edge noise groups cleanly
                const qr = Math.min(255, Math.round(data[i] / 8) * 8);
                const qg = Math.min(255, Math.round(data[i + 1] / 8) * 8);
                const qb = Math.min(255, Math.round(data[i + 2] / 8) * 8);
                const key = `${qr},${qg},${qb}`;
                const prev = buckets.get(key) || { count: 0, r: 0, g: 0, b: 0 };
                prev.count++;
                prev.r += data[i];
                prev.g += data[i + 1];
                prev.b += data[i + 2];
                buckets.set(key, prev);
              }
            }
          }

          if (opaqueEdgeCount >= 12 && buckets.size > 0) {
            let best = null;
            for (const b of buckets.values()) {
              if (!best || b.count > best.count) best = b;
            }
            if (best) {
              const hex = "#" + [best.r / best.count, best.g / best.count, best.b / best.count]
                .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
                .join("")
                .toUpperCase();
              return resolve(hex);
            }
          }

          // Transparent cutout logo: pick high-contrast clean background
          const avgLum = opaqueTotal > 0 ? lumSum / opaqueTotal : 128;
          return resolve(avgLum > 175 ? "#000000" : "#FFFFFF");
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }

  // Senior edge-connected BFS flood-fill background remover (never punches holes inside closed interior shapes)
  async function removeSolidBorderBackground(dataUrl) {
    return new Promise((resolve) => {
      if (!dataUrl) return resolve(dataUrl);
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const maxDim = 512;
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round((img.width || 64) * scale));
          const h = Math.max(1, Math.round((img.height || 64) * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, w, h);
          const imgData = ctx.getImageData(0, 0, w, h);
          const d = imgData.data;

          // 1. Sample ONLY the 2px outer border to detect if a uniform solid background exists
          let totalBorder = 0, transBorder = 0, opaqueBorder = 0;
          const buckets = new Map();
          const borderCoords = [];
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              if (x >= 2 && x < w - 2 && y >= 2 && y < h - 2) continue;
              totalBorder++;
              const idx = (y * w + x) * 4;
              const a = d[idx + 3];
              if (a < 24) { transBorder++; continue; }
              opaqueBorder++;
              borderCoords.push([x, y]);
              const qr = Math.round(d[idx] / 12) * 12;
              const qg = Math.round(d[idx + 1] / 12) * 12;
              const qb = Math.round(d[idx + 2] / 12) * 12;
              const key = `${qr},${qg},${qb}`;
              const prev = buckets.get(key) || { r: 0, g: 0, b: 0, count: 0 };
              prev.r += d[idx]; prev.g += d[idx + 1]; prev.b += d[idx + 2]; prev.count++;
              buckets.set(key, prev);
            }
          }

          // Already a transparent PNG cutout -> keep untouched
          if (totalBorder > 0 && (transBorder / totalBorder) >= 0.25) return resolve(dataUrl);
          if (opaqueBorder < 12 || buckets.size === 0) return resolve(dataUrl);

          let best = null;
          for (const b of buckets.values()) {
            if (!best || b.count > best.count) best = b;
          }
          if (!best || (best.count / opaqueBorder) < 0.45) return resolve(dataUrl);

          const bgR = best.r / best.count;
          const bgG = best.g / best.count;
          const bgB = best.b / best.count;
          const colorDist = (idx) => {
            const dr = d[idx] - bgR, dg = d[idx + 1] - bgG, db = d[idx + 2] - bgB;
            return Math.sqrt(dr * dr + dg * dg + db * db);
          };

          // 2. BFS flood-fill strictly from outer edges inward (interior white shapes stay 100% safe!)
          const hardTol = 26;
          const softTol = 44;
          const visited = new Uint8Array(w * h);
          const queue = new Int32Array(w * h);
          let head = 0, tail = 0;

          for (const [bx, by] of borderCoords) {
            const p = by * w + bx;
            const idx = p * 4;
            if (!visited[p] && colorDist(idx) <= softTol) {
              visited[p] = 1;
              queue[tail++] = p;
            }
          }

          let removedCount = 0;
          while (head < tail) {
            const p = queue[head++];
            const idx = p * 4;
            const dist = colorDist(idx);
            if (dist <= hardTol) {
              d[idx + 3] = 0;
              removedCount++;
              const x = p % w, y = (p - x) / w;
              if (x > 0) { const np = p - 1; if (!visited[np] && d[np * 4 + 3] > 0 && colorDist(np * 4) <= softTol) { visited[np] = 1; queue[tail++] = np; } }
              if (x < w - 1) { const np = p + 1; if (!visited[np] && d[np * 4 + 3] > 0 && colorDist(np * 4) <= softTol) { visited[np] = 1; queue[tail++] = np; } }
              if (y > 0) { const np = p - w; if (!visited[np] && d[np * 4 + 3] > 0 && colorDist(np * 4) <= softTol) { visited[np] = 1; queue[tail++] = np; } }
              if (y < h - 1) { const np = p + w; if (!visited[np] && d[np * 4 + 3] > 0 && colorDist(np * 4) <= softTol) { visited[np] = 1; queue[tail++] = np; } }
            } else if (dist <= softTol) {
              // Smooth alpha feathering on the boundary so there's no jagged halo
              const t = (dist - hardTol) / (softTol - hardTol);
              d[idx + 3] = Math.min(d[idx + 3], Math.round(t * 255));
            }
          }

          if (removedCount < 10) return resolve(dataUrl);
          ctx.putImageData(imgData, 0, 0);
          resolve(canvas.toDataURL("image/png"));
        } catch {
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  async function setIconPreview(rawDataUrl, custom) {
    rawOriginalIconDataUrl = rawDataUrl;
    const shouldStripBg = $("cfgRemoveLogoBg") ? $("cfgRemoveLogoBg").checked : true;
    const processedUrl = shouldStripBg ? await removeSolidBorderBackground(rawDataUrl) : rawDataUrl;
    currentIconDataUrl = processedUrl;
    isCustomIcon = Boolean(custom);
    let previewUrl = processedUrl;
    if (!isCustomIcon && typeof window.StylePeek?.encloseDefaultFaviconDataUrl === "function") {
      previewUrl = await window.StylePeek.encloseDefaultFaviconDataUrl(processedUrl, 256);
    }
    $("sidebarAppIcon").src = previewUrl;
    $("brandingIconPreview").src = previewUrl;

    // Auto-match Icon / Splash Background to the uploaded/hydrated logo's edge color
    const edgeHex = await sampleLogoEdgeColor(processedUrl);
    if (edgeHex && $("cfgSplashLight") && $("cfgSplashLightHex")) {
      $("cfgSplashLight").value = edgeHex;
      $("cfgSplashLightHex").value = edgeHex;
    }
  }

  $("cfgRemoveLogoBg")?.addEventListener("change", () => {
    if (rawOriginalIconDataUrl) setIconPreview(rawOriginalIconDataUrl, isCustomIcon);
  });

  async function hydrateFavicon(url, faviconUrl, asCustom = false) {
    const candidates = [faviconUrl];
    try {
      const origin = new URL(url).origin;
      candidates.push(`${origin}/favicon.ico`, `${origin}/apple-touch-icon.png`);
    } catch {}
    for (const src of candidates.filter(Boolean)) {
      try {
        const res = await fetch(src);
        if (!res.ok) continue;
        const blob = await res.blob();
        const dataUrl = await new Promise((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(r.result);
          r.onerror = () => resolve("");
          r.readAsDataURL(blob);
        });
        if (dataUrl) {
          await setIconPreview(dataUrl, asCustom);
          return;
        }
      } catch {}
    }
    if (faviconUrl) {
      await setIconPreview(faviconUrl, asCustom);
    }
  }

  hydrateFavicon(initialUrl, initialFavicon, false);

  $("cfgAppName").addEventListener("input", () => {
    const val = $("cfgAppName").value.trim() || "My Mobile App";
    $("sidebarAppName").textContent = val;
  });

  /* ── Custom Icon Upload + Drag & Drop ── */
  function applyCustomIconFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setIconPreview(reader.result, true);
    };
    reader.readAsDataURL(file);
  }

  $("btnUploadIcon").addEventListener("click", () => $("iconFileInput").click());
  $("iconFileInput").addEventListener("change", (e) => {
    applyCustomIconFile(e.target.files?.[0]);
  });

  const iconDropZone = $("iconDropZone");
  const btnUploadIcon = $("btnUploadIcon");
  [iconDropZone, btnUploadIcon].filter(Boolean).forEach((el) => {
    el.addEventListener("dragover", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (iconDropZone) {
        iconDropZone.style.borderColor = "#C84B44";
        iconDropZone.style.background = "#FEF2F2";
      }
    });
    el.addEventListener("dragleave", (e) => {
      e.preventDefault();
      if (iconDropZone && !iconDropZone.contains(e.relatedTarget)) {
        iconDropZone.style.borderColor = "";
        iconDropZone.style.background = "";
      }
    });
    el.addEventListener("drop", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (iconDropZone) {
        iconDropZone.style.borderColor = "";
        iconDropZone.style.background = "";
      }
      const file = e.dataTransfer?.files?.[0];
      if (file && (file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|svg|ico|bmp|avif)$/i.test(file.name))) {
        applyCustomIconFile(file);
        return;
      }
      // Fallback: dragged image URL or HTML <img> from another tab
      let imgUrl = e.dataTransfer?.getData("text/uri-list") || e.dataTransfer?.getData("text/plain") || "";
      if (!imgUrl) {
        const html = e.dataTransfer?.getData("text/html") || "";
        const m = /<img[^>]+src=["']([^"']+)["']/i.exec(html);
        if (m) imgUrl = m[1];
      }
      imgUrl = imgUrl.trim().split(/\r?\n/)[0];
      if (imgUrl) {
        if (imgUrl.startsWith("data:image/")) {
          await setIconPreview(imgUrl, true);
        } else {
          await hydrateFavicon(imgUrl, imgUrl, true);
        }
      }
    });
  });

  /* ── Color Input Sync ── */
  function bindColorPair(pickerId, hexId, onChange) {
    const p = $(pickerId), h = $(hexId);
    p.addEventListener("input", () => { h.value = p.value.toUpperCase(); onChange?.(); });
    h.addEventListener("input", () => {
      if (/^#[0-9a-fA-F]{6}$/.test(h.value.trim())) {
        p.value = h.value.trim();
        onChange?.();
      }
    });
  }
  bindColorPair("cfgStatusBg", "cfgStatusBgHex", updatePhoneSimulator);
  bindColorPair("cfgNavBg", "cfgNavBgHex", updatePhoneSimulator);
  bindColorPair("cfgSplashLight", "cfgSplashLightHex");

  /* ── Wireless ADB Toggle ── */
  $("cfgAdbMode").addEventListener("change", () => {
    $("wirelessAdbFields").style.display = $("cfgAdbMode").value === "wireless" ? "block" : "none";
  });

  /* ── Google Services JSON Loader ── */
  $("btnUploadGoogleServices").addEventListener("click", () => $("googleServicesInput").click());
  $("googleServicesInput").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    $("cfgGoogleServices").value = await file.text();
    $("plugFcm").checked = true;
  });

  /* ── Live Phone Simulator ── */
  function updatePhoneSimulator() {
    const baseW = Math.max(260, Math.min(1400, Number($("simWidth").value) || 393));
    const baseH = Math.max(260, Math.min(1600, Number($("simHeight").value) || 852));
    const w = baseW;
    const h = baseH;

    const stage = $("simStage");
    const scaleBox = $("phoneScaleBox");
    const bezel = $("phoneBezel");
    const screen = $("phoneScreen");
    const statusBar = $("phoneStatusBar");
    const navBar = $("phoneNavBar");

    const bezelW = w + 26;
    const bezelH = h + 26;
    if (stage) stage.classList.toggle("sim-expanded-landscape", isSimExpanded && w > h);
    const maxW = Math.max(240, (stage.clientWidth || 460) - 24);
    const maxH = Math.max(240, (stage.clientHeight || 680) - 24);
    const scale = Math.min(1, maxW / bezelW, maxH / bezelH);

    if (scaleBox) {
      scaleBox.style.width = `${Math.round(bezelW * scale)}px`;
      scaleBox.style.height = `${Math.round(bezelH * scale)}px`;
    }
    bezel.style.width = `${bezelW}px`;
    bezel.style.height = `${bezelH}px`;
    bezel.style.transform = `scale(${scale.toFixed(4)})`;
    bezel.classList.toggle("landscape", w > h);

    const safeOn = $("cfgSafeAreas").checked && !$("cfgFullscreen").checked;
    statusBar.style.display = safeOn ? "flex" : "none";
    navBar.style.display = safeOn ? "flex" : "none";
    navBar.classList.toggle("three-btn", isThreeBtnNav);
    $("simNavStyleBtn")?.classList.toggle("active", isThreeBtnNav);
    const statusBgVal = $("cfgStatusBg").value || "#000000";
    const navBgVal = $("cfgNavBg").value || "#000000";
    const isLightHex = (hex) => {
      const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
      if (!m) return false;
      const r = parseInt(m[1].slice(0, 2), 16);
      const g = parseInt(m[1].slice(2, 4), 16);
      const b = parseInt(m[1].slice(4, 6), 16);
      return (0.299 * r + 0.587 * g + 0.114 * b) > 155;
    };
    statusBar.style.background = statusBgVal;
    statusBar.style.color = $("cfgStatusStyle").value === "light" ? "#111827" : "#F8FAFC";
    navBar.style.background = navBgVal;
    navBar.style.color = isLightHex(navBgVal) ? "#111827" : "#F8FAFC";

    const topPad = Math.max(0, Math.min(80, Number($("cfgTopPadding")?.value ?? 10) || 0));
    if ($("cfgTopPaddingVal")) $("cfgTopPaddingVal").textContent = `${topPad}px`;
    const phoneScreen = $("phoneScreen");
    if (phoneScreen) {
      phoneScreen.style.background = statusBgVal;
    }
    const iframeWrap = document.querySelector(".phone-iframe-wrap");
    if (iframeWrap) {
      iframeWrap.style.paddingTop = `${topPad}px`;
      iframeWrap.style.background = statusBgVal;
    }
    const simIframe = $("simIframe");
    if (simIframe) {
      if ($("cfgHideScrollbars")?.checked) {
        if (!window.__SP_SCROLLBAR_W__) {
          const probe = document.createElement("div");
          probe.style.cssText = "position:fixed;top:-9999px;width:80px;height:80px;overflow:scroll;";
          document.body.appendChild(probe);
          window.__SP_SCROLLBAR_W__ = Math.max(15, probe.offsetWidth - probe.clientWidth);
          probe.remove();
        }
        simIframe.style.width = `calc(100% + ${window.__SP_SCROLLBAR_W__}px)`;
      } else {
        simIframe.style.width = "100%";
      }
    }

    screen.classList.toggle("dark-mode", isDarkSim);

    const presetText = $("simDevicePreset").selectedOptions[0]?.textContent?.split(" (")[0] || "Custom";
    const scrollText = $("cfgHideScrollbars").checked ? "Scrollbars Hidden" : "Scrollbars Visible";
    const orientText = w > h ? "Landscape" : "Portrait";
    const navText = isThreeBtnNav ? "3-Button Nav" : "Gesture Nav";
    $("simCaption").textContent = `${presetText} (${orientText}) · ${w} × ${h} · ${navText} · Safe Areas ${safeOn ? "ON" : "OFF"} · ${scrollText}`;
  }

  async function captureSourceTabForPreview() {
    if (!sourceTabId || typeof chrome === "undefined" || !chrome.scripting) return null;
    try {
      const [{ result: html } = {}] = await chrome.scripting.executeScript({
        target: { tabId: sourceTabId },
        func: () => {
          const clone = document.documentElement.cloneNode(true);
          clone.querySelectorAll("#sp-root, [id^='sp-'], [data-sp-ui='true']").forEach((n) => n.remove());
          // Inline loaded CSS rules so file:// or relative stylesheets render inside srcdoc
          let inlinedCss = "";
          for (const sheet of Array.from(document.styleSheets || [])) {
            try {
              for (const rule of Array.from(sheet.cssRules || [])) {
                inlinedCss += rule.cssText + "\n";
              }
            } catch {}
          }
          const head = clone.querySelector("head") || clone.insertBefore(document.createElement("head"), clone.firstChild);
          if (!clone.querySelector("base")) {
            const base = document.createElement("base");
            base.href = location.href;
            head.insertBefore(base, head.firstChild);
          }
          if (inlinedCss.trim()) {
            const st = document.createElement("style");
            st.id = "sp-sim-inlined-css";
            st.textContent = inlinedCss;
            head.appendChild(st);
          }
          const ux = document.createElement("style");
          ux.id = "sp-sim-scrollbar-hide";
          ux.textContent = "html,body,*{scrollbar-width:none!important;-ms-overflow-style:none!important;}*::-webkit-scrollbar{display:none!important;width:0!important;height:0!important;}";
          head.appendChild(ux);
          return "<!DOCTYPE html>\n" + clone.outerHTML;
        }
      });
      return html || null;
    } catch {
      return null;
    }
  }

  async function bootLocalLiveServerForSim(fileUrl) {
    try {
      const decoded = decodeURIComponent(fileUrl.replace(/^file:\/\/\//i, "")).replace(/\//g, "\\");
      const lastSlash = decoded.lastIndexOf("\\");
      if (lastSlash <= 0) return "";
      const cwd = decoded.slice(0, lastSlash);
      const entryFile = decoded.slice(lastSlash + 1);
      const res = await fetch("http://127.0.0.1:47821/launch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cwd, entryFile, url: fileUrl, autoDetect: true, noBrowserOpen: true })
      });
      if (!res.ok) return "";
      const data = await res.json();
      return data?.url || "";
    } catch {
      return "";
    }
  }

  let isSimExpanded = false;
  let simServerPollTimer = null;

  function setSimExpanded(expanded) {
    const stage = $("simStage");
    if (!stage || isSimExpanded === expanded) return;
    isSimExpanded = expanded;
    stage.classList.toggle("sim-expanded", expanded);
    requestAnimationFrame(() => updatePhoneSimulator());
  }

  $("simStage")?.addEventListener("dblclick", (e) => {
    if (!isSimExpanded) {
      e.preventDefault();
      setSimExpanded(true);
    }
  });
  document.addEventListener("pointerdown", (e) => {
    if (!isSimExpanded) return;
    const phoneBox = $("phoneScaleBox");
    if (phoneBox && !phoneBox.contains(e.target)) {
      setSimExpanded(false);
    }
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isSimExpanded) setSimExpanded(false);
  });

  function waitForLocalServerAndReload(liveUrl) {
    if (simServerPollTimer) clearInterval(simServerPollTimer);
    let attempts = 0;
    const probe = async () => {
      attempts++;
      if (attempts > 30) {
        clearInterval(simServerPollTimer);
        simServerPollTimer = null;
        return;
      }
      try {
        await fetch(liveUrl, { mode: "no-cors", cache: "no-store" });
        // Server is up! Auto-reload the phone preview iframe cleanly
        clearInterval(simServerPollTimer);
        simServerPollTimer = null;
        const iframe = $("simIframe");
        if (iframe) {
          iframe.removeAttribute("srcdoc");
          const sep = liveUrl.includes("?") ? "&" : "?";
          iframe.src = `${liveUrl}${sep}_sp_r=${Date.now()}`;
        }
      } catch {}
    };
    simServerPollTimer = setInterval(probe, 600);
    probe();
  }

  async function loadSimUrl() {
    syncLocalUrlNotice();
    const url = ($("cfgTargetUrl").value || "").trim();
    const iframe = $("simIframe");
    if (!iframe) return;

    if (url && /^https?:\/\//i.test(url)) {
      activeLiveSimUrl = url;
      iframe.removeAttribute("srcdoc");
      iframe.src = url;
      if (isLocalSiteUrl(url)) waitForLocalServerAndReload(url);
      return;
    }

    // For local file:// URLs: auto-boot local Live Server (127.0.0.1) so ALL buttons & JS work interactively!
    if (url && /^file:\/\//i.test(url)) {
      const liveUrl = activeLiveSimUrl || await bootLocalLiveServerForSim(url);
      if (liveUrl) {
        activeLiveSimUrl = liveUrl;
        iframe.removeAttribute("srcdoc");
        iframe.src = liveUrl;
        // Auto-reload iframe the instant the Python/Node local server finishes binding its port!
        waitForLocalServerAndReload(liveUrl);
        return;
      }
    }

    // Fallback if local daemon is offline: static srcdoc snapshot
    const captured = await captureSourceTabForPreview();
    if (captured) {
      iframe.removeAttribute("src");
      iframe.srcdoc = captured;
    } else {
      iframe.removeAttribute("src");
      iframe.srcdoc = `<!doctype html><html><body style="font-family:system-ui;padding:24px;color:#3f3f46;background:#faf9f6;text-align:center;"><h3>Preview Unavailable</h3><p style="font-size:13px;">Enter an <code>https://</code> URL or keep the source tab open and click <strong>Reload</strong>.</p></body></html>`;
    }
  }

  $("simDevicePreset").addEventListener("change", () => {
    const val = $("simDevicePreset").value;
    if (val !== "custom") {
      const [w, h] = val.split("x").map(Number);
      $("simWidth").value = isLandscape ? h : w;
      $("simHeight").value = isLandscape ? w : h;
    }
    updatePhoneSimulator();
  });
  ["simWidth", "simHeight"].forEach((id) => {
    $(id).addEventListener("input", () => {
      $("simDevicePreset").value = "custom";
      isLandscape = Number($("simWidth").value) > Number($("simHeight").value);
      $("simRotateBtn").classList.toggle("active", isLandscape);
      updatePhoneSimulator();
    });
  });
  $("simRotateBtn").addEventListener("click", () => {
    const curW = Number($("simWidth").value) || 393;
    const curH = Number($("simHeight").value) || 852;
    $("simWidth").value = curH;
    $("simHeight").value = curW;
    isLandscape = curH > curW;
    $("simRotateBtn").classList.toggle("active", isLandscape);
    updatePhoneSimulator();
  });
  $("simNavStyleBtn")?.addEventListener("click", () => {
    isThreeBtnNav = !isThreeBtnNav;
    $("simNavStyleBtn").classList.toggle("active", isThreeBtnNav);
    updatePhoneSimulator();
  });
  $("phoneBtnBack")?.addEventListener("click", () => {
    try { $("simIframe").contentWindow.history.back(); } catch { loadSimUrl(); }
  });
  $("phoneBtnHome")?.addEventListener("click", () => loadSimUrl());
  $("simThemeBtn").addEventListener("click", () => {
    isDarkSim = !isDarkSim;
    $("simThemeBtn").classList.toggle("active", isDarkSim);
    updatePhoneSimulator();
  });
  $("simReloadBtn").addEventListener("click", loadSimUrl);
  $("cfgTargetUrl").addEventListener("change", loadSimUrl);
  ["cfgSafeAreas", "cfgHideScrollbars", "cfgFullscreen", "cfgStatusStyle"].forEach((id) => {
    $(id).addEventListener("change", updatePhoneSimulator);
  });
  $("cfgTopPadding")?.addEventListener("input", updatePhoneSimulator);
  window.addEventListener("resize", updatePhoneSimulator);

  updatePhoneSimulator();
  loadSimUrl();

  let learnedNotifSchema = null;
  let notifBeforeSnapshot = null;
  let notifBeforeUrl = "";

  async function fetchFirstJsonEndpoint() {
    const ep = ($("cfgNotifTestEndpoint")?.value || "/api/notifications/test").trim();
    const base = resolveServerUrl();
    const primaryUrl = /^https?:\/\//i.test(ep) ? ep : `${base}/${ep.replace(/^\/+/, "")}`;
    const candidates = [primaryUrl];
    if (!/^https?:\/\//i.test(ep)) {
      ["/api/notifications", "/api/state"].forEach((fb) => {
        const u = `${base}${fb}`;
        if (!candidates.includes(u)) candidates.push(u);
      });
    }
    let lastErr = null;
    for (const fullUrl of candidates) {
      try {
        const resp = await fetch(fullUrl, { headers: { Accept: "application/json" }, cache: "no-store" });
        if (!resp.ok) { lastErr = new Error(`HTTP ${resp.status} at ${fullUrl}`); continue; }
        const ct = resp.headers.get("content-type") || "";
        if (!ct.includes("application/json")) { lastErr = new Error(`Non-JSON at ${fullUrl}`); continue; }
        return { fullUrl, json: await resp.json() };
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error("No JSON endpoint responded");
  }

  async function refineSchemaWithValentine(schema, probe) {
    if (!schema || !Array.isArray(schema.sampleRows) || !schema.sampleRows.length) return schema;
    try {
      const resp = await fetch("http://127.0.0.1:47821/match-notif-schema", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: schema.sampleRows, probe })
      });
      if (!resp.ok) return schema;
      const valRes = await resp.json();
      if (valRes && valRes.ok && typeof window.spComplianceScanner?.mergeValentineMapping === "function") {
        return window.spComplianceScanner.mergeValentineMapping(schema, valRes, probe);
      }
    } catch {}
    return schema;
  }

  function showLockedSchemaStatus(statusEl, fullUrl, map) {
    if (!statusEl) return;
    statusEl.style.display = "block";
    statusEl.style.color = "#15803D";
    const engineTag = [map.discoveryMethod, map.valentineEngine].filter(Boolean).join(" + ") || "shape";
    statusEl.textContent = `Locked [${engineTag}] (${new URL(fullUrl).pathname}): ${map.listPath ? map.listPath + "[]" : "root"}.{id:${map.idKey || "-"}, title:${map.titleKey || "-"}, body:${map.bodyKey || "-"}, unread:${map.unreadKey || "-"}}`;
  }

  $("btnNotifDiffBefore")?.addEventListener("click", async () => {
    const statusEl = $("notifSchemaStatus");
    if (statusEl) { statusEl.style.display = "block"; statusEl.style.color = "#57534E"; statusEl.textContent = "Capturing snapshot..."; }
    try {
      const { fullUrl, json } = await fetchFirstJsonEndpoint();
      notifBeforeSnapshot = json;
      notifBeforeUrl = fullUrl;
      if ($("notifStep1Row")) $("notifStep1Row").style.display = "none";
      if ($("notifStep2Row")) $("notifStep2Row").style.display = "flex";
      if (statusEl) {
        statusEl.style.color = "#0369A1";
        statusEl.textContent = `Snapshot saved (${new URL(fullUrl).pathname}).`;
      }
    } catch (err) {
      if (statusEl) { statusEl.style.color = "#DC2626"; statusEl.textContent = `Snapshot failed (${err.message || err}).`; }
    }
  });

  $("btnNotifDiffAfter")?.addEventListener("click", async () => {
    const statusEl = $("notifSchemaStatus");
    if (!notifBeforeSnapshot) {
      if (statusEl) { statusEl.style.display = "block"; statusEl.style.color = "#DC2626"; statusEl.textContent = "Take Step 1 snapshot first."; }
      return;
    }
    if (statusEl) { statusEl.style.display = "block"; statusEl.style.color = "#57534E"; statusEl.textContent = "Detecting notification fields..."; }
    try {
      const resp = await fetch(notifBeforeUrl, { headers: { Accept: "application/json" }, cache: "no-store" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const afterJson = await resp.json();
      const canary = ($("cfgNotifCanaryText")?.value || "").trim();
      const probe = canary ? { title: canary, body: canary } : {};
      let map = window.spComplianceScanner?.discoverNotificationSchemaFromDiff?.(notifBeforeSnapshot, afterJson, probe);
      if (!map) throw new Error("No new notification detected yet");
      map = await refineSchemaWithValentine(map, probe);
      const { sampleRows, ...cleanMap } = map;
      learnedNotifSchema = { ...cleanMap, endpoint: notifBeforeUrl };
      if ($("notifStep2Row")) $("notifStep2Row").style.display = "none";
      if ($("notifStep1Row")) $("notifStep1Row").style.display = "flex";
      showLockedSchemaStatus(statusEl, notifBeforeUrl, learnedNotifSchema);
    } catch (err) {
      if (statusEl) { statusEl.style.color = "#DC2626"; statusEl.textContent = `Detect failed (${err.message || err}).`; }
    }
  });

  $("btnLearnNotifSchema")?.addEventListener("click", async () => {
    const statusEl = $("notifSchemaStatus");
    if (statusEl) { statusEl.style.display = "block"; statusEl.style.color = "#57534E"; statusEl.textContent = "Probing JSON + Valentine schema matcher..."; }
    try {
      const { fullUrl, json } = await fetchFirstJsonEndpoint();
      const canary = ($("cfgNotifCanaryText")?.value || "").trim();
      const probe = canary ? { title: canary, body: canary } : {};
      let map = window.spComplianceScanner?.discoverNotificationSchemaFromSample?.(json, probe);
      if (!map || (!map.titleKey && !map.bodyKey)) throw new Error("No notification fields found in JSON");
      map = await refineSchemaWithValentine(map, probe);
      const { sampleRows, ...cleanMap } = map;
      learnedNotifSchema = { ...cleanMap, endpoint: fullUrl };
      showLockedSchemaStatus(statusEl, fullUrl, learnedNotifSchema);
    } catch (err) {
      if (statusEl) {
        statusEl.style.color = "#DC2626";
        statusEl.textContent = `Probe failed (${err.message || err}) — use 1. Before / 2. After Diff for zero-guess discovery.`;
      }
    }
  });

  /* ── Build & Download Android Project + 1-Click ADB Installer ── */
  function collectAppConfig() {
    return {
      appName: $("cfgAppName").value.trim() || "StylePeekApp",
      packageId: $("cfgPackageId").value.trim(),
      targetUrl: $("cfgTargetUrl").value.trim(),
      mode: $("cfgMode").value,
      iconDataUrl: currentIconDataUrl,
      isCustomIcon,
      statusBarBg: $("cfgStatusBg").value,
      statusBarStyle: $("cfgStatusStyle").value,
      navBarBg: $("cfgNavBg").value,
      navBarStyle: (() => {
        const m = /^#?([0-9a-f]{6})$/i.exec(String($("cfgNavBg").value || "").trim());
        if (!m) return $("cfgStatusStyle").value;
        const lum = 0.299 * parseInt(m[1].slice(0, 2), 16) + 0.587 * parseInt(m[1].slice(2, 4), 16) + 0.114 * parseInt(m[1].slice(4, 6), 16);
        return lum > 155 ? "light" : "dark";
      })(),
      splashBgLight: $("cfgSplashLight").value,
      safeAreas: $("cfgSafeAreas").checked,
      topPaddingPx: Math.max(0, Math.min(80, Number($("cfgTopPadding")?.value ?? 10) || 0)),
      hideScrollbars: $("cfgHideScrollbars").checked,
      fullscreen: $("cfgFullscreen").checked,
      keepScreenOn: $("cfgKeepScreenOn").checked,
      pinchToZoom: $("cfgPinchZoom").checked,
      orientation: $("cfgOrientation").value,
      externalLinksInBrowser: $("cfgExternalBrowser").checked,
      permissions: {
        storage: $("permStorage").checked,
        media: $("permMedia").checked,
        camera: $("permCamera").checked,
        microphone: $("permMic").checked,
        location: $("permLocation").checked,
        notifications: $("permNotifications").checked,
        contacts: $("permContacts").checked,
        bluetooth: $("permBluetooth").checked,
        biometric: $("permBiometric").checked,
        vibrate: $("permVibrate").checked,
        wakeLock: $("permWakeLock").checked
      },
      customUserAgent: $("cfgUserAgent").value.trim(),
      customCss: $("cfgCustomCss").value,
      customJs: $("cfgCustomJs").value,
      plugins: {
        fcm: $("plugFcm").checked,
        firebaseAnalytics: $("plugAnalytics").checked,
        oneSignal: $("plugOneSignal").checked,
        haptics: $("plugHaptics").checked,
        biometric: $("plugBiometric").checked,
        qrScanner: $("plugQr").checked,
        share: $("plugShare").checked,
        offline: $("plugOffline").checked
      },
      pluginTokens: {
        oneSignalAppId: $("cfgOneSignalAppId")?.value.trim() || "",
        fcmSenderId: $("cfgFcmSenderId")?.value.trim() || "",
        firebaseMeasurementId: $("cfgFirebaseMeasurementId")?.value.trim() || "",
        customPluginToken: $("cfgCustomPluginToken")?.value.trim() || ""
      },
      googleServicesJson: $("cfgGoogleServices").value,
      biometricOnLaunch: $("cfgBiometricOnLaunch") ? $("cfgBiometricOnLaunch").checked : true,
      notifBackgroundOnly: $("cfgNotifBackgroundOnly") ? $("cfgNotifBackgroundOnly").checked : true,
      notifNativeOnly: Boolean($("cfgNotifNativeOnly")?.checked),
      notifSchemaMap: learnedNotifSchema,
      backend: {
        apiUrl: ($("cfgBackendApiUrl")?.value || $("cfgPluginRenderUrl")?.value || "").trim(),
        template: $("cfgBackendTemplate")?.value || "none"
      },
      security: {
        buildType: $("cfgBuildType")?.value || "release",
        devName: $("cfgDevName")?.value.trim() || "StylePeek Developer",
        devOrg: $("cfgDevOrg")?.value.trim() || "Independent",
        devCountry: ($("cfgDevCountry")?.value.trim() || "US").toUpperCase().slice(0, 2),
        versionName: $("cfgVersionName")?.value.trim() || "1.0.0",
        versionCode: Math.max(1, Number($("cfgVersionCode")?.value) || 1),
        playAdiSnippet: $("cfgPlayAdiSnippet")?.value.trim() || "",
        enableR8: $("cfgEnableR8")?.checked !== false,
        enableWasmEncrypt: $("cfgEnableWasmEncrypt")?.checked !== false,
        zeroEnvHardening: $("cfgZeroEnvHardening")?.checked !== false
      },
      adbMode: $("cfgAdbMode").value,
      adbAddress: $("cfgAdbAddress").value.trim(),
      adbPairAddress: $("cfgAdbPairAddr").value.trim(),
      adbPairCode: $("cfgAdbPairCode").value.trim()
    };
  }

  function setBuildProgress(percent, msg, step = 1, state = "active") {
    const wrap = $("buildProgressWrap");
    const fill = $("buildProgressFill");
    const pct = $("buildProgressPct");
    const txt = $("buildProgressText");
    const stopBtn = $("btnCancelAndroidBuild");
    if (!wrap) return;
    wrap.classList.add("show");
    wrap.classList.toggle("done", state === "done");
    wrap.classList.toggle("err", state === "err");
    if (stopBtn) stopBtn.style.display = state === "active" ? "inline-flex" : "none";
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    if (fill) fill.style.width = `${clamped}%`;
    if (pct) pct.textContent = state === "err" ? "Failed" : `${clamped}%`;
    if (txt) txt.textContent = msg;
    const steps = [$("bpStep1"), $("bpStep2"), $("bpStep3")];
    steps.forEach((el, idx) => {
      if (!el) return;
      el.classList.remove("active", "done");
      if (state === "done") {
        el.classList.add("done");
      } else if (idx + 1 < step) {
        el.classList.add("done");
      } else if (idx + 1 === step) {
        el.classList.add("active");
      }
    });
  }

  function sendTabMessageWithTimeout(tabId, message, timeoutMs = 6000) {
    return Promise.race([
      chrome.tabs.sendMessage(tabId, message).catch(() => null),
      new Promise((resolve) => setTimeout(() => resolve(null), timeoutMs))
    ]);
  }

  /* ── Remember Auto-run on USB plug-in preference ── */
  try {
    const savedAutoBuild = localStorage.getItem("sp_android_auto_build");
    if (savedAutoBuild !== null && $("cfgAutoBuild")) {
      $("cfgAutoBuild").checked = savedAutoBuild === "true";
    }
    $("cfgAutoBuild")?.addEventListener("change", () => {
      try { localStorage.setItem("sp_android_auto_build", String($("cfgAutoBuild").checked)); } catch {}
    });
  } catch {}

  let buildInFlight = false;
  let activeBuildPackageId = "";
  let statusPollTimer = null;
  let lastPhoneConnected = false;

  // When this Android Studio tab is closed, kill any hidden PowerShell / Gradle / ADB build tree it spawned
  let cancelSentOnClose = false;
  function cancelActiveAndroidBuildOnClose() {
    if (cancelSentOnClose) return;
    if (!buildInFlight && !activeBuildPackageId) return;
    cancelSentOnClose = true;
    const payload = JSON.stringify({ packageId: activeBuildPackageId || "" });
    try {
      const blob = new Blob([payload], { type: "application/json" });
      if (navigator.sendBeacon && navigator.sendBeacon("http://127.0.0.1:47821/android-build-cancel", blob)) return;
    } catch {}
    try {
      fetch("http://127.0.0.1:47821/android-build-cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        keepalive: true
      }).catch(() => {});
    } catch {}
  }
  window.addEventListener("pagehide", cancelActiveAndroidBuildOnClose);
  window.addEventListener("beforeunload", cancelActiveAndroidBuildOnClose);

  async function pollAdbPhoneStatus() {
    const pill = $("phoneLivePill");
    const txt = $("phoneLiveText");
    if (!pill || !txt) return;
    try {
      const res = await fetch("http://127.0.0.1:47821/adb-status");
      if (!res.ok) throw new Error("offline");
      const data = await res.json();
      const connected = Boolean(data?.connected);
      pill.classList.toggle("connected", connected);
      if (connected) {
        const serial = data.devices?.find((d) => d.status === "device")?.serial || "Android Phone";
        txt.textContent = `Phone connected (${serial})`;
        // If user just plugged in their phone while on Install tab with Auto-Build ON, trigger automatically!
        if (!lastPhoneConnected && $("sec-deploy")?.classList.contains("active") && $("cfgAutoBuild")?.checked && !buildInFlight && !autoBuildTriggeredForSession) {
          autoBuildTriggeredForSession = true;
          runAndroidBuild(false);
        }
      } else {
        txt.textContent = "Waiting for USB phone — plug in anytime";
      }
      lastPhoneConnected = connected;
    } catch {
      pill.classList.remove("connected");
      txt.textContent = "Local auto-installer offline (will download .ZIP)";
    }
  }
  pollAdbPhoneStatus();
  setInterval(pollAdbPhoneStatus, 2500);

  function startBuildStatusPolling(packageId) {
    if (statusPollTimer) clearInterval(statusPollTimer);
    statusPollTimer = setInterval(async () => {
      try {
        const res = await fetch(`http://127.0.0.1:47821/android-build-status?pkg=${encodeURIComponent(packageId)}`);
        if (!res.ok) return;
        const st = await res.json();
        if (!st || !st.state || st.state === "idle") return;
        const logDetails = $("buildLogDetails");
        const logPre = $("buildLogPre");
        if (st.logTail && logDetails && logPre) {
          logDetails.style.display = "block";
          logPre.textContent = st.logTail;
          logPre.scrollTop = logPre.scrollHeight;
        }
        if (st.state === "building") {
          setBuildProgress(st.percent || 50, st.message || "Building APK with shared cache...", 1, "active");
        } else if (st.state === "waiting_for_device") {
          setBuildProgress(st.percent || 75, st.message || "APK ready! Plug in your phone via USB...", 2, "active");
        } else if (st.state === "installing") {
          setBuildProgress(st.percent || 90, st.message || "Installing APK onto your phone...", 2, "active");
        } else if (st.state === "done") {
          setBuildProgress(100, st.message || "Installed and launched on your phone!", 3, "done");
          clearInterval(statusPollTimer);
          statusPollTimer = null;
          buildInFlight = false;
          $("btnDownloadAndroidZip").disabled = false;
        } else if (st.state === "error") {
          setBuildProgress(100, st.message || "Build failed — expand arrow below for exact error.", 1, "err");
          clearInterval(statusPollTimer);
          statusPollTimer = null;
          buildInFlight = false;
          $("btnDownloadAndroidZip").disabled = false;
        }
      } catch {}
    }, 1200);
  }

  async function runAndroidBuild(forceZipOnly = false) {
    if (buildInFlight) return;
    buildInFlight = true;
    const btn = $("btnDownloadAndroidZip");
    btn.disabled = true;
    let handedOffToDaemon = false;
    try {
      const cfg = collectAppConfig();
      const isLocal = isLocalSiteUrl(cfg.targetUrl);
      let sourceWebZip = null;

      // Only capture & bundle HTML when the site is local (file://, localhost, LAN).
      // Public https:// websites load directly without slow DOM capture.
      if (isLocal) {
        cfg.mode = "offline";
        setBuildProgress(12, "Reading local site files...", 1, "active");
        let capturedHtml = "";

        // Fast path: if local file:// is already a saved HTML file, read directly via fetch (<100ms, never hangs!)
        if (isLocalPcUrl(cfg.targetUrl)) {
          try {
            const resp = await fetch(cfg.targetUrl);
            if (resp.ok) {
              const txt = await resp.text();
              if (txt && /<html|<body|<!doctype/i.test(txt)) capturedHtml = txt;
            }
          } catch {}
        }

        // Fast DOM snapshot from the local tab if fetch didn't read it
        if (!capturedHtml && sourceTabId && typeof chrome !== "undefined" && chrome.scripting) {
          setBuildProgress(20, "Capturing local site...", 1, "active");
          try {
            const [{ result: fastSnap } = {}] = await chrome.scripting.executeScript({
              target: { tabId: sourceTabId },
              func: () => ({
                isSelfContained: Boolean(document.getElementById("sp-network-replay")),
                html: "<!DOCTYPE html>\n" + document.documentElement.outerHTML
              })
            }).catch(() => [{}]);

            if (fastSnap?.isSelfContained && fastSnap?.html) {
              capturedHtml = fastSnap.html;
            } else {
              const capRes = await sendTabMessageWithTimeout(sourceTabId, {
                action: "captureViewport",
                options: { keepScripts: true, autoScroll: false, returnHtmlOnly: true }
              }, 6000);
              capturedHtml = (capRes?.success && capRes?.html) ? capRes.html : (fastSnap?.html || "");
            }
          } catch {}
        }

        if (capturedHtml) {
          sourceWebZip = new JSZip();
          sourceWebZip.file("index.html", capturedHtml);
        }
      } else {
        cfg.mode = "live";
        setBuildProgress(20, "Live website — skipping local capture...", 1, "active");
      }

      // Pre-build: fetch /notifications endpoint (if present) and compile its HTML/CSS notification cards into StylePeekFirebaseMessagingService.java
      try {
        const baseOrigin = resolveServerUrl();
        if (baseOrigin && /^https?:\/\//i.test(baseOrigin) && !baseOrigin.includes("your-app.onrender.com")) {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 2500);
          const nResp = await fetch(`${baseOrigin}/notifications`, { signal: ctrl.signal, cache: "no-store" }).catch(() => null);
          clearTimeout(t);
          if (nResp && nResp.ok) {
            const nHtml = await nResp.text();
            if (window.spComplianceScanner && typeof window.spComplianceScanner.extractNotificationSlotsFromHtml === "function") {
              const extracted = window.spComplianceScanner.extractNotificationSlotsFromHtml(nHtml, baseOrigin);
              if (extracted.length) cfg.notificationTemplates = extracted;
            }
          }
        }
      } catch {}

      setBuildProgress(30, "Generating Android project & app icons...", 1, "active");
      const { outZip, cleanAppName, packageId } = await window.generateOfflineAndroidAppZip(sourceWebZip, cfg);

      // Try automatic cached local PowerShell build & phone install via StylePeek local daemon first!
      if (!forceZipOnly) {
        try {
          const health = await fetch("http://127.0.0.1:47821/health").then((r) => r.json()).catch(() => null);
          if (health?.ok && health?.androidAutoBuild) {
            setBuildProgress(38, "Syncing to cached build folder & launching PowerShell...", 1, "active");
            const files = [];
            const entries = Object.values(outZip.files).filter((f) => !f.dir);
            for (const entry of entries) {
              const b64 = await entry.async("base64");
              files.push({ path: entry.name, base64: b64 });
            }
            const res = await fetch("http://127.0.0.1:47821/android-build", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ packageId, appName: cfg.appName || cleanAppName, files })
            });
            const data = await res.json();
            if (res.ok && data?.ok) {
              handedOffToDaemon = true;
              activeBuildPackageId = packageId;
              cancelSentOnClose = false;
              setBuildProgress(45, "PowerShell opened — building APK with shared cache...", 1, "active");
              startBuildStatusPolling(packageId);
              return;
            }
          }
        } catch {}
      }

      // Fallback: download .ZIP manually
      const blob = await outZip.generateAsync({ type: "blob" }, (meta) => {
        const p = 50 + Math.round((meta.percent || 0) * 0.45);
        setBuildProgress(p, "Packaging .ZIP installer...", 2, "active");
      });
      setBuildProgress(98, "Saving .ZIP to your Downloads...", 3, "active");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${cleanAppName}-Android-Studio.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);

      setBuildProgress(100, `Downloaded ${cleanAppName}-Android-Studio.zip! Unzip & run install_to_phone.bat.`, 3, "done");
    } catch (e) {
      setBuildProgress(100, `Build failed: ${e.message || e}`, 1, "err");
    } finally {
      if (!handedOffToDaemon) {
        buildInFlight = false;
        btn.disabled = false;
      }
    }
  }

  $("btnDownloadAndroidZip").addEventListener("click", () => runAndroidBuild(false));
  $("btnDownloadZipOnly")?.addEventListener("click", () => runAndroidBuild(true));
  $("btnCancelAndroidBuild")?.addEventListener("click", async () => {
    const stopBtn = $("btnCancelAndroidBuild");
    if (stopBtn) { stopBtn.disabled = true; stopBtn.textContent = "Stopping..."; }
    try {
      await fetch("http://127.0.0.1:47821/android-build-cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packageId: activeBuildPackageId || "" })
      });
    } catch {}
    if (statusPollTimer) { clearInterval(statusPollTimer); statusPollTimer = null; }
    buildInFlight = false;
    activeBuildPackageId = "";
    cancelSentOnClose = false;
    $("btnDownloadAndroidZip").disabled = false;
    if (stopBtn) { stopBtn.disabled = false; stopBtn.textContent = "Stop Build"; stopBtn.style.display = "none"; }
    setBuildProgress(0, "Build stopped. You can adjust settings and build again.", 1, "err");
  });
  $("btnCopyBuildLog")?.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    const txt = $("buildLogPre")?.textContent || "";
    if (!txt) return;
    navigator.clipboard.writeText(txt).then(() => {
      const btn = $("btnCopyBuildLog");
      if (btn) { btn.textContent = "Copied!"; setTimeout(() => { btn.textContent = "Copy Log"; }, 1400); }
    }).catch(() => {});
  });

  /* ── Zero-LLM Store Compliance Scanner (Acorn AST + Live Network MIME) ── */
  function escapeHtml(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function renderComplianceReport(report) {
    const box = $("complianceReportBox");
    if (!box || !report) return;
    box.style.display = "block";

    const badgeColor = report.status === "fail" ? "#DC2626" : report.status === "warn" ? "#D97706" : "#15803D";
    const badgeBg = report.status === "fail" ? "#FEE2E2" : report.status === "warn" ? "#FEF3C7" : "#DCFCE7";
    const badgeLabel = report.status === "fail" ? "HIGH RISK" : report.status === "warn" ? "WARNINGS" : "STORE-READY";

    let html = `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
      <strong style="color:${badgeColor};background:${badgeBg};padding:2px 8px;border-radius:999px;font-size:11px;">${badgeLabel}</strong>
      <span style="font-family:var(--font-mono);font-size:11px;color:#3F3F46;">${escapeHtml(report.summaryText)}</span>
    </div>`;

    if (report.findings.length) {
      html += `<div style="display:flex;flex-direction:column;gap:6px;max-height:220px;overflow-y:auto;">`;
      report.findings.slice(0, 25).forEach((f) => {
        const col = f.severity === "red" ? "#DC2626" : f.severity === "amber" ? "#B45309" : "#15803D";
        const tag = f.severity === "red" ? "RED" : f.severity === "amber" ? "WARN" : "SAFE";
        html += `<div style="border-left:3px solid ${col};padding:4px 8px;background:#FFFFFF;border-radius:4px;">
          <div style="font-size:11.5px;font-weight:700;color:${col};">[${tag}] ${escapeHtml(f.rule)} <span style="font-weight:400;color:#71717A;">(${escapeHtml(f.file)}${f.line ? `:${f.line}` : ""})</span></div>
          <div style="font-size:11.5px;color:#18181B;">${escapeHtml(f.message)}</div>
          ${f.snippet ? `<div style="font-family:var(--font-mono);font-size:10.5px;color:#52525B;margin-top:2px;word-break:break-all;">${escapeHtml(f.snippet)}</div>` : ""}
        </div>`;
      });
      html += `</div>`;
    }
    box.innerHTML = html;
  }

  async function runStoreComplianceScan() {
    const btn = $("btnRunComplianceScan");
    const box = $("complianceReportBox");
    if (!window.spComplianceScanner || !box) return;
    if (btn) btn.disabled = true;
    box.style.display = "block";
    box.innerHTML = `<span style="color:#71717A;">Scanning HTML, JS AST (Acorn), and network resources...</span>`;

    try {
      const targetUrl = ($("cfgTargetUrl")?.value || "").trim();
      const allFindings = [];

      let scannedHtml = "";
      let liveFileInputs = [];
      let externalScriptTexts = [];
      if (isLocalPcUrl(targetUrl)) {
        const resp = await fetch(targetUrl).catch(() => null);
        if (resp && resp.ok) {
          scannedHtml = await resp.text();
          allFindings.push(...window.spComplianceScanner.scanHtmlSource(scannedHtml, targetUrl.split("/").pop() || "index.html"));
        }
      } else if (sourceTabId && typeof chrome !== "undefined" && chrome.scripting) {
        const [{ result } = {}] = await chrome.scripting.executeScript({
          target: { tabId: sourceTabId },
          func: () => {
            const resources = (performance.getEntriesByType("resource") || []).map((e) => ({
              url: e.name,
              contentType: e.contentType || "",
              initiatorType: e.initiatorType || ""
            }));
            const fileInputs = Array.from(document.querySelectorAll('input[type="file"]')).map((el) => ({
              accept: el.getAttribute("accept") || "",
              capture: el.hasAttribute("capture"),
              webkitdirectory: el.hasAttribute("webkitdirectory")
            }));
            const scriptUrls = Array.from(document.querySelectorAll("script[src]"))
              .map((s) => s.src)
              .filter((u) => u && u.startsWith(location.origin))
              .slice(0, 15);

            // Sample top & bottom edge colors of the rendered page so Status Bar & Android Nav Bar blend seamlessly
            const rgbToHex = (rgb) => {
              const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i.exec(rgb || "");
              if (!m) return null;
              if (m[4] !== undefined && parseFloat(m[4]) < 0.2) return null;
              return "#" + [m[1], m[2], m[3]].map((n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, "0")).join("").toUpperCase();
            };
            const sampleEdgeColor = (y) => {
              const xs = [window.innerWidth * 0.5, window.innerWidth * 0.25, window.innerWidth * 0.75];
              for (const x of xs) {
                const els = document.elementsFromPoint(Math.round(x), Math.round(y)) || [];
                for (const el of els) {
                  const hex = rgbToHex(window.getComputedStyle(el).backgroundColor);
                  if (hex) return hex;
                }
              }
              return rgbToHex(window.getComputedStyle(document.body).backgroundColor) ||
                rgbToHex(window.getComputedStyle(document.documentElement).backgroundColor) || null;
            };
            const topEdgeColor = sampleEdgeColor(6);
            const bottomEdgeColor = sampleEdgeColor(Math.max(6, window.innerHeight - 6));

            return {
              html: "<!DOCTYPE html>\n" + document.documentElement.outerHTML,
              resources,
              fileInputs,
              scriptUrls,
              topEdgeColor,
              bottomEdgeColor
            };
          }
        }).catch(() => [{}]);

        // Auto-match Status Bar (top) and Android Nav Bar (bottom) to the page's actual edge colors on initial scan
        if (!window.__spUserEditedBarColors) {
          const isLight = (hex) => {
            const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
            if (!m) return false;
            return (0.299 * parseInt(m[1].slice(0, 2), 16) + 0.587 * parseInt(m[1].slice(2, 4), 16) + 0.114 * parseInt(m[1].slice(4, 6), 16)) > 155;
          };
          if (result?.topEdgeColor && $("cfgStatusBg") && $("cfgStatusBgHex")) {
            $("cfgStatusBg").value = result.topEdgeColor;
            $("cfgStatusBgHex").value = result.topEdgeColor;
            if ($("cfgStatusStyle")) $("cfgStatusStyle").value = isLight(result.topEdgeColor) ? "light" : "dark";
          }
          // Keep Android Nav Bar #000000 by default so the 3-button / gesture nav bar is always high-contrast
          updatePhoneSimulator();
        }

        if (result?.html) {
          scannedHtml = result.html;
          allFindings.push(...window.spComplianceScanner.scanHtmlSource(result.html, "index.html"));
        }
        if (result?.resources) {
          allFindings.push(...window.spComplianceScanner.scanLiveResources(result.resources));
        }
        if (Array.isArray(result?.fileInputs)) {
          liveFileInputs = result.fileInputs;
        }
        if (Array.isArray(result?.scriptUrls) && result.scriptUrls.length) {
          const fetched = await Promise.all(
            result.scriptUrls.map((u) =>
              fetch(u).then((r) => (r.ok ? r.text() : "")).catch(() => "")
            )
          );
          externalScriptTexts = fetched.filter((t) => t && t.length <= 450000);
        }
      }

      // Auto-tick required Android permissions based on live DOM + inline & external JS bundles (Acorn AST)
      const combinedExtraJs = [$("cfgCustomJs")?.value || "", ...externalScriptTexts].filter(Boolean).join("\n");
      if ((scannedHtml || combinedExtraJs || liveFileInputs.length) && typeof window.spComplianceScanner.detectRequiredPermissions === "function") {
        const det = window.spComplianceScanner.detectRequiredPermissions(scannedHtml, combinedExtraJs, liveFileInputs);
        const map = [
          ["permMedia", det.media],
          ["permStorage", det.storage],
          ["permCamera", det.camera],
          ["permMic", det.microphone],
          ["permLocation", det.location],
          ["permNotifications", det.notifications],
          ["permBluetooth", det.bluetooth],
          ["permVibrate", det.vibrate]
        ];
        map.forEach(([id, needed]) => {
          const cb = $(id);
          if (cb && needed) cb.checked = true;
        });
        det.reasons.forEach((reason) => {
          allFindings.push({
            severity: "green",
            rule: "auto-permission",
            file: "Permissions Auto-Ticked",
            line: 0,
            message: reason,
            snippet: ""
          });
        });
      }

      const report = window.spComplianceScanner.summarizeFindings(allFindings);
      renderComplianceReport(report);
    } catch (e) {
      box.innerHTML = `<span style="color:#DC2626;">Scan failed: ${escapeHtml(e.message || e)}</span>`;
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  $("btnRunComplianceScan")?.addEventListener("click", runStoreComplianceScan);
  // Auto-run once on studio open so permissions are pre-ticked automatically!
  setTimeout(() => { runStoreComplianceScan().catch(() => {}); }, 600);

  /* ── Unified 2-Part Agent Prompt (.MD): Part 1 (Security) + Part 2 (API Calling & Native Bridges) ── */
  function syncPluginSetupCards() {
    const fcmOn = Boolean($("plugFcm")?.checked);
    const bioOn = Boolean($("plugBiometric")?.checked);
    const notifPermOn = Boolean($("permNotifications")?.checked);
    const fcmCard = $("fcmSetupPromptCard");
    const bioCard = $("biometricSetupCard");
    const notifRow = $("notifPermMdRow");
    if (fcmCard) fcmCard.style.display = fcmOn ? "block" : "none";
    if (bioCard) bioCard.style.display = bioOn ? "block" : "none";
    if (notifRow) notifRow.style.display = notifPermOn ? "flex" : "none";
  }

  $("plugFcm")?.addEventListener("change", () => {
    syncPluginSetupCards();
    if ($("plugFcm")?.checked && !$("cfgGoogleServices")?.value.trim()) {
      $("cfgGoogleServices")?.focus();
    }
  });
  $("plugBiometric")?.addEventListener("change", syncPluginSetupCards);
  $("permNotifications")?.addEventListener("change", syncPluginSetupCards);
  syncPluginSetupCards();

  // Keep Render Server URL synced across Overview, Links & Permissions, and Native Plugins (and auto-fill from https:// target URL)
  const renderUrlInputs = [$("cfgBackendApiUrl"), $("cfgPermRenderUrl"), $("cfgPluginRenderUrl")].filter(Boolean);
  function syncRenderUrlInputs(val, exceptEl = null) {
    renderUrlInputs.forEach((el) => {
      if (el && el !== exceptEl) el.value = val;
    });
  }
  renderUrlInputs.forEach((el) => {
    el.addEventListener("input", () => syncRenderUrlInputs(el.value, el));
  });
  try {
    if (initialUrl && /^https?:\/\//i.test(initialUrl)) {
      const origin = new URL(initialUrl).origin;
      if (!isLocalSiteUrl(origin)) syncRenderUrlInputs(origin);
    }
  } catch {}

  function resolveServerUrl() {
    for (const el of renderUrlInputs) {
      if (el && el.value.trim()) return el.value.trim().replace(/\/+$/, "");
    }
    try {
      const t = ($("cfgTargetUrl")?.value || "").trim();
      if (/^https?:\/\//i.test(t)) return new URL(t).origin;
    } catch {}
    return "https://your-app.onrender.com";
  }

  function buildAgentIntegrationMarkdown(mode = "all") {
    const appName = $("cfgAppName")?.value.trim() || "MyApp";
    const renderUrl = resolveServerUrl();
    const rawTarget = ($("cfgTargetUrl")?.value || "").trim();
    let pagePath = "/requirements";
    try {
      if (/^https?:\/\//i.test(rawTarget)) {
        const p = new URL(rawTarget).pathname;
        if (p && p !== "/") pagePath = p;
      }
    } catch {}
    const notifEpRaw = ($("cfgNotifTestEndpoint")?.value || "/api/notifications/test").trim();
    const notifEndpoint = /^https?:\/\//i.test(notifEpRaw)
      ? (() => { try { return new URL(notifEpRaw).pathname; } catch { return "/api/notifications/test"; } })()
      : `/${notifEpRaw.replace(/^\/+/, "")}`;

    const fcmOn = Boolean($("plugFcm")?.checked);
    const bioOn = Boolean($("plugBiometric")?.checked || $("permBiometric")?.checked);
    const analyticsOn = Boolean($("plugAnalytics")?.checked);
    const oneSignalOn = Boolean($("plugOneSignal")?.checked);
    const qrOn = Boolean($("plugQr")?.checked);
    const hapticsOn = Boolean($("plugHaptics")?.checked || $("permVibrate")?.checked);
    const shareOn = Boolean($("plugShare")?.checked);

    const tickedPerms = [];
    if ($("permStorage")?.checked) tickedPerms.push("storage");
    if ($("permMedia")?.checked) tickedPerms.push("photos (Android 13+ System Photo Picker)");
    if ($("permCamera")?.checked) tickedPerms.push("camera");
    if ($("permMic")?.checked) tickedPerms.push("microphone");
    if ($("permLocation")?.checked) tickedPerms.push("location");
    if ($("permNotifications")?.checked) tickedPerms.push("notifications");
    if ($("permContacts")?.checked) tickedPerms.push("contacts");
    if ($("permBluetooth")?.checked) tickedPerms.push("bluetooth");
    if (bioOn) tickedPerms.push("biometric");

    const header = [
      `# ${appName} — Master Setup Prompt (Security + API Calling)`,
      `> Server URL: \`${renderUrl}\` | Package: \`${$("cfgPackageId")?.value.trim() || "com.example.app"}\``,
      `> Divided into **Part 1: Security** and **Part 2: API Calling & Native Bridges** (includes ONLY ticked features).`
    ].join("\n");

    const securitySections = [];
    securitySections.push(`# PART 1 — SECURITY`);
    securitySections.push(
      `## 1.1 Strict OAuth-Only Database Access & Receiver-Only Phone \`.env\`\n` +
      `- **Phone / APK \`.env\` is RECEIVER-ONLY:** Only bundle public \`SUPABASE_URL\` + \`SUPABASE_ANON_KEY\` (never \`SUPABASE_SERVICE_ROLE_KEY\`, \`FIREBASE_SERVICE_ACCOUNT_JSON\`, or admin secrets in the APK/frontend).\n` +
      `- **Zero Unauthenticated DB Access:** Nobody can read or write the database unless logged in and authorized via **Supabase OAuth** (\`supabase.auth.signInWithOAuth({ provider: "google" })\`).\n` +
      `- **Mandatory OAuth Token Check:** Every request from the phone attaches \`Authorization: Bearer <session.access_token>\`. If missing, expired, or not OAuth-authenticated, BOTH the Render Python server (\`401 Unauthorized\`) and Supabase **RLS** reject database access:\n` +
      `\`\`\`sql\n` +
      `-- Block all anonymous/unauthenticated DB access completely:\n` +
      `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;\n` +
      `ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;\n\n` +
      `-- Require logged-in Google OAuth session for BOTH reading and sending:\n` +
      `CREATE POLICY "oauth_logged_in_read" ON notifications FOR SELECT TO authenticated\n` +
      `  USING (auth.uid() IS NOT NULL AND (auth.jwt()->'app_metadata'->>'provider') = 'google');\n` +
      `CREATE POLICY "oauth_logged_in_send" ON notifications FOR INSERT TO authenticated\n` +
      `  WITH CHECK (auth.uid() IS NOT NULL AND (auth.jwt()->'app_metadata'->>'provider') = 'google');\n` +
      `\`\`\``
    );

    if (typeof window.buildSecuritySetupPlanMd === "function") {
      const fullSec = window.buildSecuritySetupPlanMd({
        appName,
        packageId: $("cfgPackageId")?.value.trim() || "com.example.app",
        targetUrl: ($("cfgTargetUrl")?.value || renderUrl).trim()
      });
      securitySections.push(`## 1.2 Full Infrastructure, Cloudflare WAF, Turnstile & RLS Checklist\n\n${fullSec}`);
    }

    const apiSections = [];
    apiSections.push(`# PART 2 — API CALLING & NATIVE ANDROID BRIDGES`);
    apiSections.push(
      `Create this app with a **Python backend hosted on Render** at \`${renderUrl}\` and wire ONLY the ticked Android features below.\n` +
      `- **Render Base URL (give to StylePeek):** \`${renderUrl}\`\n` +
      `- **HTML Design Route:** Create and serve the mobile-first HTML/CSS design at \`${renderUrl}${pagePath}\`\n` +
      `- **JSON Endpoint (give to StylePeek):** \`${renderUrl}${notifEndpoint}\` (returns \`Content-Type: application/json\`, never remote \`<script>\` tags for UI updates)`
    );

    apiSections.push(
      `## 2.1 Python Backend Structure (Render)\n` +
      `Build \`server.py\` (FastAPI or Python \`ThreadingHTTPServer\`) listening on \`PORT = int(os.environ.get("PORT", 8080))\` with:\n` +
      `1. \`GET ${pagePath}\` — serves the app's HTML/CSS design.\n` +
      `2. \`GET ${notifEndpoint}\` — returns JSON notifications/state (requires valid OAuth Bearer token for DB access).\n` +
      `3. \`POST /api/send\` (and ALL database-backed routes) — verifies the caller's logged-in Supabase OAuth JWT and rejects unauthenticated/unauthorized callers with \`401 Unauthorized\`.\n` +
      `\`\`\`python\n` +
      `import os, json, urllib.request\n` +
      `from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler\n\n` +
      `SUPABASE_URL = os.environ["SUPABASE_URL"]          # Server env only\n` +
      `SUPABASE_ANON_KEY = os.environ["SUPABASE_ANON_KEY"]\n\n` +
      `def verify_oauth_supabase_token(auth_header: str):\n` +
      `    if not auth_header or not auth_header.startswith("Bearer "):\n` +
      `        return None\n` +
      `    jwt = auth_header.split(" ", 1)[1].strip()\n` +
      `    req = urllib.request.Request(\n` +
      `        f"{SUPABASE_URL}/auth/v1/user",\n` +
      `        headers={"Authorization": f"Bearer {jwt}", "apikey": SUPABASE_ANON_KEY}\n` +
      `    )\n` +
      `    try:\n` +
      `        with urllib.request.urlopen(req, timeout=8) as r:\n` +
      `            user = json.loads(r.read().decode("utf-8"))\n` +
      `            meta = user.get("app_metadata") or {}\n` +
      `            providers = meta.get("providers") or []\n` +
      `            if "google" not in providers and meta.get("provider") != "google":\n` +
      `                return None\n` +
      `            return user\n` +
      `    except Exception:\n` +
      `        return None\n` +
      `# Reject ANY database read/write request with HTTP 401 if verify_oauth_supabase_token(headers.get("Authorization")) is None!\n` +
      `\`\`\``
    );

    const sections = apiSections;

    sections.push(
      `## Modular File Architecture (No Monolith Files)\n` +
      `- Split frontend & backend code cleanly into small, single-responsibility modules (e.g. \`api/client.js\`, \`cache/swrStore.js\`, \`notifications/bridge.js\`, \`auth/oauth.js\`, \`ui/panels/*.js\`, and separate Python route modules) instead of stuffing everything into one giant \`index.html\` or \`server.py\`.`
    );

    sections.push(
      `## Offline SWR Caching (Facebook Pattern: IndexedDB + ETag + Logout Wipe)\n` +
      `- **Server (\`ETag\` / \`version\`):** Include an \`ETag\` or \`version\`/\`updated_at\` field on \`GET\` JSON responses and static assets so StylePeek only replaces cached items when the server version is newer.\n` +
      `- **Data (IndexedDB — Automatic in APK):** StylePeek's \`window.StylePeekCache\` automatically caches \`GET\` JSON responses in IndexedDB keyed by permanent ID/URL + version hash, serving the saved copy offline.\n` +
      `- **Logout Cleanup (Mandatory):** Call \`await window.StylePeekCache?.clearOnLogout?.();\` on your sign-out button handler so personal IndexedDB records, WebStorage, and cached images are wiped before the next user signs in.`
    );

    if (tickedPerms.length) {
      const permRecipes = [];
      if ($("permBluetooth")?.checked) {
        permRecipes.push(
          `// Bluetooth Devices (Android WebView has no navigator.bluetooth — use StylePeekNative):\n` +
          `window.StylePeekNative?.requestPermission?.("bluetooth");\n` +
          `const paired = JSON.parse(window.StylePeekNative?.getPairedBluetoothDevices?.() || "[]");\n` +
          `// Open Android Bluetooth pairing screen:\n` +
          `window.StylePeekNative?.openBluetoothSettings?.();`
        );
      }
      if ($("permCamera")?.checked) {
        permRecipes.push(
          `// Camera (native popup + WebRTC):\n` +
          `window.StylePeekNative?.requestPermission?.("camera");\n` +
          `const camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });`
        );
      }
      if ($("permMic")?.checked) {
        permRecipes.push(
          `// Microphone:\n` +
          `window.StylePeekNative?.requestPermission?.("microphone");\n` +
          `const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });`
        );
      }
      if ($("permLocation")?.checked) {
        permRecipes.push(
          `// GPS Location (auto-prompts to enable Location if off):\n` +
          `window.StylePeekNative?.requestPermission?.("location");\n` +
          `navigator.geolocation.getCurrentPosition((pos) => console.log(pos.coords.latitude, pos.coords.longitude));\n` +
          `// Or open Android GPS settings directly: window.StylePeekNative?.openLocationSettings?.();`
        );
      }
      if ($("permMedia")?.checked) {
        permRecipes.push(
          `// Photos/Videos (uses Play-Store-safe Android 13+ System Photo Picker automatically):\n` +
          `// Use standard <input type="file" accept="image/*" /> — MainActivity launches ACTION_PICK_IMAGES.`
        );
      }
      if ($("permStorage")?.checked) {
        permRecipes.push(
          `// Files & Documents (launches native Android ACTION_OPEN_DOCUMENT picker):\n` +
          `// Use <input type="file" accept=".pdf,.zip,.csv,*/*" />`
        );
      }
      if ($("permContacts")?.checked) {
        permRecipes.push(
          `// Contacts:\n` +
          `window.StylePeekNative?.requestPermission?.("contacts");`
        );
      }
      sections.push(
        `## Enabled Android Permissions & Native Bridge Calls (\`window.StylePeekNative\`)\n` +
        tickedPerms.map((p) => `- \`${p}\``).join("\n") +
        (permRecipes.length ? `\n\n\`\`\`javascript\n${permRecipes.join("\n\n")}\n\`\`\`` : `\n\nOn-demand JS trigger: \`window.StylePeekNative?.requestPermission?.("<permission>")\``)
      );
    }

    if (fcmOn) {
      sections.push(
        `## Firebase Cloud Messaging (FCM Push + SQL)\n` +
        `1. Create SQL table \`device_push_tokens (id, user_id, fcm_token UNIQUE, platform, updated_at)\`.\n` +
        `2. Create \`POST ${renderUrl}/api/devices/register\` to save \`{ user_id, fcm_token, platform: "android" }\`.\n` +
        `3. In frontend JS after login:\n` +
        `\`\`\`javascript\n` +
        `const token = window.__STYLEPEEK_FCM_TOKEN__ || window.StylePeekNative?.getFcmToken?.() || "";\n` +
        `if (token) {\n` +
        `  fetch("${renderUrl}/api/devices/register", {\n` +
        `    method: "POST",\n` +
        `    headers: { "Content-Type": "application/json" },\n` +
        `    body: JSON.stringify({ user_id: currentUserId, fcm_token: token, platform: "android" })\n` +
        `  });\n` +
        `}\n` +
        `window.StylePeekNative?.subscribeTopic?.("all_devices");\n` +
        `\`\`\`\n` +
        `4. On the server (using \`FIREBASE_SERVICE_ACCOUNT_JSON\` env var), POST to \`https://fcm.googleapis.com/v1/projects/<project_id>/messages:send\` (Zero-SDK FCM HTTP v1).`
      );
    }

    if ($("permNotifications")?.checked || fcmOn) {
      const bgOnly = $("cfgNotifBackgroundOnly") ? $("cfgNotifBackgroundOnly").checked : true;
      const nativeOnly = Boolean($("cfgNotifNativeOnly")?.checked);
      sections.push(
        `## Custom Native Notifications, Sprite Slots & Supabase SQL (\`/notifications\`)\n` +
        `- **Display Mode:** ${nativeOnly ? "**Android-Only Mode ON** — web notification bell/dropdown is hidden; all notifications (`showToast`, `#notif-dropdown-list`, `/notifications`, FCM) go straight to native Android notifications." : bgOnly ? "**Background-Only ON** — when app is open, notifications fire `window.onStylePeekInAppNotification(notif)`; when closed/locked, Android shows the native glassmorphic notification." : "**Always Show** — Android shows a native notification even when the app is open."}\n` +
        `- **Logo Rule:** Name \`alt="Logo for App"\` (or \`data-logo-mode="app"\`) to **always** show the App Logo. Otherwise, StylePeek automatically shows the **sender's circular profile picture** (\`logoUrl\`).\n` +
        `- **Non-Const / Changing Text Boolean:** Add \`data-dynamic="true"\` (or \`data-const="false"\`) on any changing title/subtext/image so StylePeek's \`MutationObserver\` & \`/notifications\` compiler always capture live updates.\n` +
        `- **Sprite Slot Mapping (Zero-AI):** \`data-slot="logo"\` (or \`.logo\`/\`.avatar\`), \`data-slot="title"\` (or \`.text-block\`/\`h1-h4\`), \`data-slot="body"\` (or \`.subtext\`/\`p\`), \`data-slot="photo" data-photo\`, and up to 3 \`<button data-action="...">\` (add \`data-reply\` for inline Reply).\n\n` +
        `### Supabase SQL Schema + Storage Bucket + Geo-Sharded Targeting\n` +
        `\`\`\`sql\n` +
        `-- 1. Device Push Tokens with Role & Geo-Shard (e.g. 'PH-LEYTE', 'PH-CEBU')\n` +
        `CREATE TABLE IF NOT EXISTS public.device_push_tokens (\n` +
        `  id BIGSERIAL PRIMARY KEY,\n` +
        `  user_id TEXT NOT NULL,\n` +
        `  role TEXT DEFAULT 'student',\n` +
        `  region_shard TEXT DEFAULT 'GLOBAL',\n` +
        `  fcm_token TEXT NOT NULL UNIQUE,\n` +
        `  updated_at TIMESTAMPTZ DEFAULT NOW()\n` +
        `);\n\n` +
        `-- 2. Notifications Table (image_path points to Supabase Storage bucket 'notification-media')\n` +
        `CREATE TABLE IF NOT EXISTS public.notifications (\n` +
        `  id BIGSERIAL PRIMARY KEY,\n` +
        `  target_user_id TEXT,             -- NULL = broadcast / group / geo-shard\n` +
        `  target_region_shard TEXT,        -- e.g. 'PH-LEYTE' for geo-sharding\n` +
        `  sender_avatar_url TEXT,\n` +
        `  logo_mode TEXT DEFAULT 'sender', -- 'sender' | 'app'\n` +
        `  title TEXT NOT NULL,\n` +
        `  body TEXT NOT NULL,\n` +
        `  image_bucket_path TEXT,          -- e.g. 'banners/exam_alert.png' (serve via 60s signed URL)\n` +
        `  unread BOOLEAN DEFAULT TRUE,\n` +
        `  created_at TIMESTAMPTZ DEFAULT NOW()\n` +
        `);\n\n` +
        `-- Example Targeting Queries:\n` +
        `-- Single user:   SELECT fcm_token FROM device_push_tokens WHERE user_id = '2026-001';\n` +
        `-- First N users: SELECT fcm_token FROM device_push_tokens WHERE role = 'student' LIMIT 50;\n` +
        `-- Geo-shard:     SELECT fcm_token FROM device_push_tokens WHERE region_shard = 'PH-LEYTE';\n` +
        `-- Everybody:     Send to FCM topic 'all_devices' (or SELECT fcm_token FROM device_push_tokens);\n` +
        `\`\`\`\n\n` +
        `### Connect Frontend (1 Line)\n` +
        `\`\`\`javascript\n` +
        `window.StylePeekNotif?.watchEndpoint?.("${renderUrl}/notifications", 15000);\n` +
        `window.onStylePeekInAppNotification = (notif) => { /* render in-app banner when app is open */ };\n` +
        `window.onStylePeekNotificationAction = (actionId, replyText, notifId) => { /* handle button tap or inline reply */ };\n` +
        `\`\`\``
      );
    }

    if (bioOn) {
      sections.push(
        `## Biometric Auth (Fingerprint / Face Unlock)\n` +
        `Wire \`POST ${renderUrl}/api/auth/session\` and trigger native Android BiometricPrompt on next login:\n` +
        `\`\`\`javascript\n` +
        `window.onStylePeekBiometricResult = (ok, msg) => {\n` +
        `  if (ok) { /* restore user session */ }\n` +
        `};\n` +
        `window.StylePeekNative?.authenticateBiometric?.("Unlock ${appName}", "Use Fingerprint or Face");\n` +
        `\`\`\``
      );
    }

    const activeBridges = [];
    if (analyticsOn) activeBridges.push(`window.StylePeekNative?.logEvent?.("event_name", JSON.stringify({ key: "value" }));`);
    if (oneSignalOn) activeBridges.push(`const oneSignalId = window.StylePeekNative?.getOneSignalId?.();`);
    if (qrOn) activeBridges.push(`window.onStylePeekQrResult = (code, err) => console.log(code, err);\nwindow.StylePeekNative?.scanQrCode?.();`);
    if (hapticsOn) activeBridges.push(`window.StylePeekNative?.vibrate?.(40);`);
    if (shareOn) activeBridges.push(`window.StylePeekNative?.share?.("${appName}", "Share text", "${renderUrl}");`);

    if (activeBridges.length) {
      sections.push(
        `## Enabled Native JS Bridges\n\`\`\`javascript\n${activeBridges.join("\n")}\n\`\`\``
      );
    }

    if (mode === "security") {
      return [
        `# ${appName} — Security Prompt (.MD)`,
        `> Server URL: \`${renderUrl}\` | Package: \`${$("cfgPackageId")?.value.trim() || "com.example.app"}\``,
        ...securitySections
      ].join("\n\n");
    }
    if (mode === "api") {
      return [
        `# ${appName} — API Calling & Native Android Bridges Prompt (.MD)`,
        `> Server URL: \`${renderUrl}\` | Package: \`${$("cfgPackageId")?.value.trim() || "com.example.app"}\``,
        ...sections
      ].join("\n\n");
    }
    return [header, ...securitySections, "---", ...sections].join("\n\n");
  }

  async function copyAgentIntegrationMd(btnEl, mode = "all") {
    const md = buildAgentIntegrationMarkdown(mode);
    const label = mode === "security" ? "Security Prompt (.MD)" : mode === "api" ? "API Prompt (.MD)" : "Security + API (.MD)";
    try {
      await navigator.clipboard.writeText(md);
      if (btnEl) {
        const prev = btnEl.textContent;
        btnEl.textContent = `Copied ${mode === "security" ? "Security" : mode === "api" ? "API" : "All"}!`;
        setTimeout(() => { btnEl.textContent = prev; }, 1600);
      }
      setBuildStatus(`Copied ${label}!`, "ok");
    } catch {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([md], { type: "text/markdown" }));
      a.download = mode === "security" ? "STYLEPEEK_SECURITY_PROMPT.md" : mode === "api" ? "STYLEPEEK_API_PROMPT.md" : "STYLEPEEK_AGENT_PROMPT.md";
      a.click();
    }
  }

  $("btnCopySecurityPromptMd")?.addEventListener("click", () => copyAgentIntegrationMd($("btnCopySecurityPromptMd"), "security"));
  $("btnCopyApiPromptMd")?.addEventListener("click", () => copyAgentIntegrationMd($("btnCopyApiPromptMd"), "api"));
})();
