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
  let isLandscape = false;
  let isDarkSim = false;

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
  const appName = guessAppName(initialTitle, initialUrl);
  $("cfgAppName").value = appName;
  $("cfgPackageId").value = `com.stylepeek.${slugify(appName)}`;
  $("cfgTargetUrl").value = initialUrl;
  $("sidebarAppName").textContent = appName;

  async function hydrateFavicon(url, faviconUrl) {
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
          currentIconDataUrl = dataUrl;
          $("sidebarAppIcon").src = dataUrl;
          $("brandingIconPreview").src = dataUrl;
          return;
        }
      } catch {}
    }
    if (faviconUrl) {
      $("sidebarAppIcon").src = faviconUrl;
      $("brandingIconPreview").src = faviconUrl;
    }
  }

  hydrateFavicon(initialUrl, initialFavicon);

  $("cfgAppName").addEventListener("input", () => {
    const val = $("cfgAppName").value.trim() || "My Mobile App";
    $("sidebarAppName").textContent = val;
  });

  /* ── Custom Icon Upload ── */
  $("btnUploadIcon").addEventListener("click", () => $("iconFileInput").click());
  $("iconFileInput").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      currentIconDataUrl = reader.result;
      $("sidebarAppIcon").src = currentIconDataUrl;
      $("brandingIconPreview").src = currentIconDataUrl;
    };
    reader.readAsDataURL(file);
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
    let w = Math.max(260, Math.min(1200, Number($("simWidth").value) || 393));
    let h = Math.max(400, Math.min(1600, Number($("simHeight").value) || 852));
    if (isLandscape) [w, h] = [h, w];

    const stage = $("simStage");
    const bezel = $("phoneBezel");
    const screen = $("phoneScreen");
    const statusBar = $("phoneStatusBar");
    const navBar = $("phoneNavBar");

    const maxW = Math.max(240, (stage.clientWidth || 460) - 36);
    const maxH = Math.max(320, (stage.clientHeight || 680) - 36);
    const scale = Math.min(1, maxW / (w + 26), maxH / (h + 26));

    bezel.style.width = `${w + 26}px`;
    bezel.style.height = `${h + 26}px`;
    bezel.style.transform = `scale(${scale.toFixed(3)})`;

    const safeOn = $("cfgSafeAreas").checked && !$("cfgFullscreen").checked;
    statusBar.style.display = safeOn ? "flex" : "none";
    navBar.style.display = safeOn ? "flex" : "none";
    statusBar.style.background = $("cfgStatusBg").value || "#0F172A";
    statusBar.style.color = $("cfgStatusStyle").value === "light" ? "#111827" : "#F8FAFC";
    navBar.style.background = $("cfgNavBg").value || "#0F172A";

    screen.classList.toggle("dark-mode", isDarkSim);

    const presetText = $("simDevicePreset").selectedOptions[0]?.textContent?.split(" (")[0] || "Custom";
    const scrollText = $("cfgHideScrollbars").checked ? "Scrollbars Hidden" : "Scrollbars Visible";
    $("simCaption").textContent = `${presetText} · ${w} × ${h} · Safe Areas ${safeOn ? "ON" : "OFF"} · ${scrollText}`;
  }

  function loadSimUrl() {
    const url = ($("cfgTargetUrl").value || "").trim();
    if (url && /^https?:\/\//i.test(url)) {
      $("simIframe").src = url;
    }
  }

  $("simDevicePreset").addEventListener("change", () => {
    const val = $("simDevicePreset").value;
    if (val !== "custom") {
      const [w, h] = val.split("x").map(Number);
      $("simWidth").value = w;
      $("simHeight").value = h;
    }
    updatePhoneSimulator();
  });
  ["simWidth", "simHeight"].forEach((id) => {
    $(id).addEventListener("input", () => {
      $("simDevicePreset").value = "custom";
      updatePhoneSimulator();
    });
  });
  $("simRotateBtn").addEventListener("click", () => {
    isLandscape = !isLandscape;
    $("simRotateBtn").classList.toggle("active", isLandscape);
    updatePhoneSimulator();
  });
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
        camera: $("permCamera").checked,
        microphone: $("permMic").checked,
        location: $("permLocation").checked,
        notifications: $("permNotifications").checked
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
      googleServicesJson: $("cfgGoogleServices").value,
      adbMode: $("cfgAdbMode").value,
      adbAddress: $("cfgAdbAddress").value.trim(),
      adbPairAddress: $("cfgAdbPairAddr").value.trim(),
      adbPairCode: $("cfgAdbPairCode").value.trim()
    };
  }

  $("btnDownloadAndroidZip").addEventListener("click", async () => {
    const btn = $("btnDownloadAndroidZip");
    btn.disabled = true;
    try {
      const cfg = collectAppConfig();
      let sourceWebZip = null;
      if (cfg.mode === "offline" && sourceTabId && typeof chrome !== "undefined" && chrome.scripting) {
        setBuildStatus("Capturing active tab HTML for offline bundle...");
        const [{ result: html } = {}] = await chrome.scripting.executeScript({
          target: { tabId: sourceTabId },
          func: () => "<!DOCTYPE html>\n" + document.documentElement.outerHTML
        }).catch(() => [{}]);
        if (html) {
          sourceWebZip = new JSZip();
          sourceWebZip.file("index.html", html);
        }
      }

      setBuildStatus("Generating Android project, favicon mipmaps & ADB installer...");
      const { outZip, cleanAppName, packageId } = await window.generateOfflineAndroidAppZip(sourceWebZip, cfg);
      const blob = await outZip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${cleanAppName}-Android-Studio.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);

      setBuildStatus(`Saved ${cleanAppName}-Android-Studio.zip (${packageId}). Unzip & double-click install_to_phone.bat!`, "ok");
    } catch (e) {
      setBuildStatus(`Build failed: ${e.message || e}`, "err");
    } finally {
      btn.disabled = false;
    }
  });

  /* ── 8A. Auto SQL Schema Boolean-Logic & Notification Generator ── */
  function generateSqlFromSchema(schemaText) {
    const out = [
      "-- ============================================================================",
      "-- StylePeek Auto-Generated SQL Admin, Boolean Logic & Notification Queries",
      `-- Generated on ${new Date().toISOString()}`,
      "-- ============================================================================\n"
    ];

    const tableRegex = /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:["`]?[\w]+["`]?\.)?["`]?([\w]+)["`]?\s*\(([\s\S]*?)\);/gi;
    let match;
    let tableCount = 0;

    while ((match = tableRegex.exec(schemaText)) !== null) {
      tableCount++;
      const tableName = match[1];
      const body = match[2];
      const boolCols = [];
      const idCol = /\b(id|user_id|uuid)\b/i.exec(body)?.[1] || "id";
      const emailCol = /\b(email|username)\b/i.exec(body)?.[1] || null;

      for (const line of body.split(/\r?\n/)) {
        const m = /^\s*["`]?([\w]+)["`]?\s+(?:bool|boolean|tinyint\(1\))/i.exec(line);
        if (m) boolCols.push(m[1]);
      }

      if (boolCols.length > 0) {
        out.push(`-- ── Table: ${tableName} (Boolean Flags: ${boolCols.join(", ")}) ──`);
        for (const col of boolCols) {
          const whereClause = emailCol ? `WHERE ${emailCol} = 'user@example.com'` : `WHERE ${idCol} = '<TARGET_ID>'`;
          out.push(`-- Enable ${col} on ${tableName}`);
          out.push(`UPDATE ${tableName} SET ${col} = TRUE ${whereClause};`);
          out.push(`-- Disable ${col} on ${tableName}`);
          out.push(`UPDATE ${tableName} SET ${col} = FALSE ${whereClause};`);
          out.push(`-- Toggle ${col} on ${tableName}`);
          out.push(`UPDATE ${tableName} SET ${col} = NOT COALESCE(${col}, FALSE) ${whereClause};`);
          out.push(`-- List all rows where ${col} is TRUE`);
          out.push(`SELECT * FROM ${tableName} WHERE ${col} = TRUE LIMIT 100;\n`);
        }
      }
    }

    if (tableCount === 0) {
      out.push("-- No CREATE TABLE statements detected; generating standard Supabase/Postgres template:");
      out.push("-- Promote a user to admin");
      out.push("UPDATE profiles SET is_admin = TRUE WHERE email = 'admin@example.com';");
      out.push("-- Demote a user from admin");
      out.push("UPDATE profiles SET is_admin = FALSE WHERE email = 'admin@example.com';\n");
    }

    // Add Supabase / Postgres -> Firebase Cloud Messaging (FCM) Notification Helper
    out.push("-- ── Push Notification Queue + Trigger (Supabase / Postgres -> Firebase FCM) ──");
    out.push(`CREATE TABLE IF NOT EXISTS app_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  is_read boolean NOT NULL DEFAULT FALSE,
  is_sent boolean NOT NULL DEFAULT FALSE,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Queue a notification for a user
INSERT INTO app_notifications (user_id, title, body)
VALUES ('<TARGET_USER_UUID>', 'Update', 'Your status has changed.');

-- Mark all notifications read for a user
UPDATE app_notifications SET is_read = TRUE WHERE user_id = '<TARGET_USER_UUID>' AND is_read = FALSE;
`);

    return out.join("\n");
  }

  $("btnLoadSqlFile").addEventListener("click", () => $("sqlFileInput").click());
  $("sqlFileInput").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    $("sqlSchemaInput").value = await file.text();
    $("sqlGeneratedOut").value = generateSqlFromSchema($("sqlSchemaInput").value);
  });
  $("btnGenerateSql").addEventListener("click", () => {
    $("sqlGeneratedOut").value = generateSqlFromSchema($("sqlSchemaInput").value);
  });
  $("btnDownloadSql").addEventListener("click", () => {
    const sql = $("sqlGeneratedOut").value.trim() || generateSqlFromSchema($("sqlSchemaInput").value);
    const blob = new Blob([sql], { type: "application/sql" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "stylepeek_admin_boolean_queries.sql";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  });

  /* ── 8B. .env / env.js Vulnerability Scanner & Pre-Publish Cloudflare Audit ── */
  const SECRET_PATTERNS = [
    { name: "Supabase Service Role Key", re: /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]{20,}/g },
    { name: "AWS Access Key", re: /AKIA[0-9A-Z]{16}/g },
    { name: "OpenAI / Stripe Secret Key", re: /\b(sk-(?:live|proj|test)?-?[A-Za-z0-9_-]{20,})\b/g },
    { name: "Google / Firebase API Key", re: /AIza[0-9A-Za-z_-]{35}/g },
    { name: "Private Key Block", re: /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/g },
    { name: "Database Connection String", re: /(?:postgres|postgresql|mongodb\+srv|mysql):\/\/[^/\s]+:[^@\s]+@/gi }
  ];

  function buildCloudflarePrePublishPrompt() {
    return [
      "",
      "=== PRE-PUBLISH CLOUDFLARE SECURITY AUDIT CHECKLIST ===",
      "[?] Before publishing publicly, would you like to run a Cloudflare Security Audit?",
      "    1. Enable Cloudflare Turnstile (invisible anti-bot challenge) on login/signup/API forms.",
      "    2. Move all secret keys out of client-side env.js into Render.com Environment Variables.",
      "    3. Verify .env, .env.local, and google-services.json are in .gitignore.",
      "    4. Enable Cloudflare WAF Managed Ruleset + Rate Limiting on /api/* endpoints."
    ].join("\n");
  }

  function runTextEnvAudit(text, sourceLabel = "Pasted Input") {
    const lines = [`=== StylePeek .env / env.js Security Audit (${sourceLabel}) ===`];
    let findings = 0;
    for (const { name, re } of SECRET_PATTERNS) {
      const matches = text.match(re);
      if (matches && matches.length) {
        findings += matches.length;
        lines.push(`[CRITICAL] ${name} detected (${matches.length} match${matches.length > 1 ? "es" : ""}) — DO NOT expose in client-side JS!`);
      }
    }
    if (findings === 0) {
      lines.push("[OK] No hardcoded high-risk secret patterns found in the scanned text.");
    }
    lines.push(buildCloudflarePrePublishPrompt());
    return lines.join("\n");
  }

  $("btnRunEnvAudit").addEventListener("click", () => {
    $("envAuditOut").value = runTextEnvAudit($("envScanInput").value || "");
  });

  $("btnScanFolderEnv").addEventListener("click", () => $("envFolderInput").click());
  $("envFolderInput").addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    const report = [`=== Folder Scan (${files.length} files inspected) ===`];
    const envFiles = [];
    const clientEnvJs = [];

    for (const f of files) {
      const rel = f.webkitRelativePath || f.name;
      if (/node_modules|\.git[\\/]/i.test(rel)) continue;
      if (/(^|[\\/])\.env(\..+)?$/i.test(rel)) {
        envFiles.push(rel);
      } else if (/(^|[\\/])(env|config|secrets)\.m?js$/i.test(rel)) {
        clientEnvJs.push({ rel, file: f });
      }
    }

    report.push("\n--- .env Files Found (Copy these key=value pairs to Render.com -> Environment) ---");
    if (envFiles.length) {
      envFiles.forEach((p) => report.push(`  • ${p}`));
    } else {
      report.push("  (None found in selected folder)");
    }

    report.push("\n--- Client-Side env.js / config.js Vulnerability Check ---");
    if (clientEnvJs.length === 0) {
      report.push("  [OK] No client-side env.js / secrets.js files found.");
    } else {
      for (const { rel, file } of clientEnvJs) {
        const txt = await file.text();
        let hit = false;
        for (const { name, re } of SECRET_PATTERNS) {
          if (re.test(txt)) {
            hit = true;
            report.push(`  [CRITICAL] ${rel} exposes ${name}! Remove from frontend & move to server env.`);
          }
        }
        if (!hit) report.push(`  [WARN] ${rel} exists — double-check that it contains only public keys.`);
      }
    }

    report.push(buildCloudflarePrePublishPrompt());
    $("envAuditOut").value = report.join("\n");
  });
})();
