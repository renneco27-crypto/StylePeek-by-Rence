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
  let isCustomIcon = false;
  let isLandscape = false;
  let isDarkSim = false;
  let isThreeBtnNav = false;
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

  async function setIconPreview(rawDataUrl, custom) {
    currentIconDataUrl = rawDataUrl;
    isCustomIcon = Boolean(custom);
    let previewUrl = rawDataUrl;
    if (!isCustomIcon && typeof window.StylePeek?.encloseDefaultFaviconDataUrl === "function") {
      previewUrl = await window.StylePeek.encloseDefaultFaviconDataUrl(rawDataUrl, 256);
    }
    $("sidebarAppIcon").src = previewUrl;
    $("brandingIconPreview").src = previewUrl;
  }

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
    statusBar.style.background = $("cfgStatusBg").value || "#000000";
    statusBar.style.color = $("cfgStatusStyle").value === "light" ? "#111827" : "#F8FAFC";
    navBar.style.background = $("cfgNavBg").value || "#000000";
    navBar.style.color = $("cfgStatusStyle").value === "light" ? "#111827" : "#F8FAFC";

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
  window.addEventListener("resize", updatePhoneSimulator);

  updatePhoneSimulator();
  loadSimUrl();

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
      navBarStyle: $("cfgStatusStyle").value,
      splashBgLight: $("cfgSplashLight").value,
      safeAreas: $("cfgSafeAreas").checked,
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
    if (!wrap) return;
    wrap.classList.add("show");
    wrap.classList.toggle("done", state === "done");
    wrap.classList.toggle("err", state === "err");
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
  let statusPollTimer = null;
  let lastPhoneConnected = false;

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
          setBuildProgress(100, st.message || "Build failed — check PowerShell window.", 1, "err");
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
            return {
              html: "<!DOCTYPE html>\n" + document.documentElement.outerHTML,
              resources,
              fileInputs,
              scriptUrls
            };
          }
        }).catch(() => [{}]);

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

  /* ── FCM + Biometric Setup Cards + Coding Agent Integration Prompt (.MD) ── */
  function syncPluginSetupCards() {
    const fcmOn = Boolean($("plugFcm")?.checked);
    const bioOn = Boolean($("plugBiometric")?.checked);
    const fcmCard = $("fcmSetupPromptCard");
    const bioCard = $("biometricSetupCard");
    if (fcmCard) fcmCard.style.display = fcmOn ? "block" : "none";
    if (bioCard) bioCard.style.display = bioOn ? "block" : "none";
  }

  $("plugFcm")?.addEventListener("change", () => {
    syncPluginSetupCards();
    if ($("plugFcm")?.checked && !$("cfgGoogleServices")?.value.trim()) {
      $("cfgGoogleServices")?.focus();
    }
  });
  $("plugBiometric")?.addEventListener("change", syncPluginSetupCards);
  syncPluginSetupCards();

  // Keep Render Server URL synced between Overview and Native Plugins
  $("cfgBackendApiUrl")?.addEventListener("input", () => {
    if ($("cfgPluginRenderUrl")) $("cfgPluginRenderUrl").value = $("cfgBackendApiUrl").value;
  });
  $("cfgPluginRenderUrl")?.addEventListener("input", () => {
    if ($("cfgBackendApiUrl")) $("cfgBackendApiUrl").value = $("cfgPluginRenderUrl").value;
  });

  function buildAgentIntegrationMarkdown() {
    const appName = $("cfgAppName")?.value.trim() || "MyApp";
    const renderUrl = ($("cfgBackendApiUrl")?.value || $("cfgPluginRenderUrl")?.value || "https://your-app.onrender.com").trim().replace(/\/+$/, "");
    const fcmEnabled = Boolean($("plugFcm")?.checked);
    const bioEnabled = Boolean($("plugBiometric")?.checked);

    return `# ${appName} — StylePeek Mobile + Python Render JSON Backend Integration Guide

> Copy-paste this guide into your coding agent so the frontend, Android native bridges (\`window.StylePeekNative\`), SQL database, and Render Python server work together cleanly (Google Play & Apple 2.5.2 safe).

---

## 1. How Phone <-> Render Python Server Communicates (JSON SDUI)
- **Rule:** Never send \`<script>\` or raw HTML pages from the server to execute on the phone. Always send **JSON** from \`${renderUrl}\`.
- **Render Endpoint:** \`${renderUrl}\`

\`\`\`python
# Python (FastAPI / ThreadingHTTPServer) — JSON endpoint example
# GET ${renderUrl}/api/ui/home -> returns pure JSON
{
  "version": 1,
  "blocks": [
    {"type": "banner", "title": "Exam Week", "body": "Midterm permits are ready.", "visible": True}
  ]
}
\`\`\`

\`\`\`javascript
// Frontend JS inside the app (already bundled offline)
const res = await fetch("${renderUrl}/api/ui/home", { headers: { Accept: "application/json" } });
const data = await res.json();
// Render blocks locally (or call window.StylePeekSDUI.render("/api/ui/home", "#mount"))
\`\`\`

---

## 2. ${fcmEnabled ? "ACTIVE" : "Optional"}: Firebase Cloud Messaging (FCM) + SQL Push Tokens
1. Download \`google-services.json\` from Firebase Console and load it in StylePeek Android Studio -> **Native Plugins**.
2. Add this SQL table to your SQLite / PostgreSQL / Supabase database:

\`\`\`sql
CREATE TABLE IF NOT EXISTS device_push_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  fcm_token TEXT NOT NULL UNIQUE,
  platform TEXT DEFAULT 'android',
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
\`\`\`

3. In your frontend JS after login, read the native Android FCM token and save it to your Render backend:

\`\`\`javascript
async function registerPushToken(userId) {
  const token = window.__STYLEPEEK_FCM_TOKEN__ || window.StylePeekNative?.getFcmToken?.() || "";
  if (!token) return;
  await fetch("${renderUrl}/api/devices/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user_id: userId, fcm_token: token, platform: "android" })
  });
}
window.addEventListener("stylepeek:fcm-token", (e) => {
  if (window.currentUserId) registerPushToken(window.currentUserId);
});
\`\`\`

4. In Python on Render, send push notifications using **Zero-SDK FCM HTTP v1** (no \`firebase-admin\` bloat needed, just standard \`requests\` + \`cryptography\` or \`google-auth\`):

\`\`\`python
# Render Server ONLY — store FIREBASE_SERVICE_ACCOUNT_JSON in Render Environment Variables (never in APK!)
import json, os, time, urllib.request
from google.oauth2 import service_account
from google.auth.transport.requests import Request

def send_fcm_v1(fcm_token: str, title: str, body: str, data: dict | None = None):
    sa = json.loads(os.environ["FIREBASE_SERVICE_ACCOUNT_JSON"])
    creds = service_account.Credentials.from_service_account_info(
        sa, scopes=["https://www.googleapis.com/auth/firebase.messaging"]
    )
    creds.refresh(Request())
    url = f"https://fcm.googleapis.com/v1/projects/{sa['project_id']}/messages:send"
    payload = {
        "message": {
            "token": fcm_token,
            "notification": {"title": title, "body": body},
            "data": data or {},
            "android": {"priority": "HIGH"},
        }
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Authorization": f"Bearer {creds.token}", "Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        return json.loads(resp.read().decode("utf-8"))
\`\`\`

---

## 3. ${bioEnabled ? "ACTIVE" : "Optional"}: Native Biometric Auth (Fingerprint / Face Unlock on Next Login)
When the user logs in once and enables Biometric Login, store a flag locally and use \`window.StylePeekNative.authenticateBiometric()\` on the next login:

\`\`\`javascript
function promptBiometricLogin(onSuccess) {
  if (!window.StylePeekNative?.authenticateBiometric) return;
  window.onStylePeekBiometricResult = (ok, message) => {
    if (ok) {
      // Unlock saved session / refresh token from ${renderUrl}/api/auth/session
      onSuccess();
    } else {
      console.warn("Biometric cancelled/failed:", message);
    }
  };
  window.StylePeekNative.authenticateBiometric("Unlock ${appName}", "Use Fingerprint or Face to sign in");
}
\`\`\`

---

## 4. Complete \`window.StylePeekNative\` Bridge Cheat Sheet (Web <-> Android)
\`\`\`javascript
// 1. FCM Push Token & Topic
const fcmToken = window.__STYLEPEEK_FCM_TOKEN__ || window.StylePeekNative?.getFcmToken?.();
window.StylePeekNative?.subscribeTopic?.("all_devices");

// 2. Firebase Analytics Event
window.StylePeekNative?.logEvent?.("deck_opened", JSON.stringify({ deck_id: "123" }));

// 3. OneSignal Subscription ID
const osId = window.StylePeekNative?.getOneSignalId?.();

// 4. Haptics / Vibration
window.StylePeekNative?.vibrate?.(40);

// 5. Biometric Fingerprint / Face Unlock
window.StylePeekNative?.authenticateBiometric?.("Unlock ${appName}", "Verify identity");

// 6. ML Kit QR / Barcode Scanner
window.onStylePeekQrResult = (code, err) => console.log("Scanned QR:", code, err);
window.StylePeekNative?.scanQrCode?.();

// 7. Native Share Sheet & Runtime Permissions
window.StylePeekNative?.share?.("${appName}", "Check this out", "${renderUrl}");
window.StylePeekNative?.requestPermission?.("camera"); // "camera" | "microphone" | "location" | "notifications" | "photos" | "storage"
\`\`\`
`;
  }

  async function copyAgentIntegrationMd(btnEl) {
    const md = buildAgentIntegrationMarkdown();
    try {
      await navigator.clipboard.writeText(md);
      if (btnEl) {
        const prev = btnEl.textContent;
        btnEl.textContent = "Copied .MD!";
        setTimeout(() => { btnEl.textContent = prev; }, 1600);
      }
      setBuildStatus("Copied Coding Agent Setup Prompt (.md) to clipboard!", "ok");
    } catch {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([md], { type: "text/markdown" }));
      a.download = "STYLEPEEK_BACKEND_INTEGRATION.md";
      a.click();
    }
  }

  $("btnCopyAgentIntegrationMd")?.addEventListener("click", () => copyAgentIntegrationMd($("btnCopyAgentIntegrationMd")));
  $("btnCopyOverviewAgentMd")?.addEventListener("click", () => copyAgentIntegrationMd($("btnCopyOverviewAgentMd")));
})();
