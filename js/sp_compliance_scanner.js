/**
 * StylePeek Studio — Zero-LLM Store Compliance & Dynamic-Code Scanner
 * js/sp_compliance_scanner.js
 *
 * Uses the open-source Acorn JS AST parser (dist/acorn.min.js) + deterministic
 * HTML & HTTP Content-Type (MIME) rules to detect Play Store & Apple App Store
 * policy risks WITHOUT any LLM:
 *
 * - RED (High Risk — Apple Guideline 2.5.2 / Google Dynamic Code Loading):
 *     * Remote <script src="https://..."> not bundled offline
 *     * eval(), new Function(), remote dynamic import("https://...")
 *     * Remote JavaScript MIME responses (application/javascript, text/javascript)
 * - AMBER (Warning — Thin WebView / Remote Page Risk):
 *     * Remote <iframe src="https://...">
 *     * fetch("https://...").text() piped to .innerHTML / document.write()
 *     * Remote HTML MIME responses (text/html) instead of JSON SDUI
 *     * window.location navigating to a remote URL
 * - GREEN (Safe — Backend-Agnostic Server-Driven UI & Media):
 *     * Remote JSON API calls (fetch().json() / application/json) from ANY backend
 *       (Python FastAPI/Flask, Node/TypeScript, PHP Laravel, Go, Supabase, etc.)
 *     * Remote media / 3D assets (image/*, video/*, audio/*, model/gltf-binary)
 */
(function () {
  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;

  const REMOTE_URL_RE = /^(https?:)?\/\//i;
  const LOCAL_HOST_RE = /^https?:\/\/(localhost|127\.0\.0\.1|appassets\.androidplatform\.net)/i;

  function isRemoteUrl(url) {
    if (!url || typeof url !== "string") return false;
    const trimmed = url.trim();
    if (!REMOTE_URL_RE.test(trimmed)) return false;
    if (LOCAL_HOST_RE.test(trimmed)) return false;
    return true;
  }

  /* ── Generic Acorn AST Walker (zero extra dependencies) ── */
  function walkAst(node, visitor, ancestors = []) {
    if (!node || typeof node !== "object") return;
    visitor(node, ancestors);
    ancestors.push(node);
    for (const key of Object.keys(node)) {
      if (key === "start" || key === "end" || key === "loc" || key === "type") continue;
      const val = node[key];
      if (Array.isArray(val)) {
        for (const item of val) {
          if (item && typeof item.type === "string") walkAst(item, visitor, ancestors);
        }
      } else if (val && typeof val.type === "string") {
        walkAst(val, visitor, ancestors);
      }
    }
    ancestors.pop();
  }

  function extractStaticString(node) {
    if (!node) return "";
    if (node.type === "Literal" && typeof node.value === "string") return node.value;
    if (node.type === "TemplateLiteral" && node.quasis && node.quasis.length) {
      return node.quasis.map((q) => q.value?.raw || "").join("${...}");
    }
    return "";
  }

  /* ── 1. Acorn AST JavaScript Scanner ── */
  function scanJsSource(code, filename = "inline.js") {
    const findings = [];
    if (!code || !code.trim()) return findings;

    const add = (severity, rule, message, snippet = "", line = 0) => {
      findings.push({
        severity, // "red" | "amber" | "green"
        rule,
        file: filename,
        line,
        message,
        snippet: String(snippet || "").slice(0, 110)
      });
    };

    const getLine = (pos) => {
      if (typeof pos !== "number" || pos <= 0) return 1;
      return code.slice(0, pos).split("\n").length;
    };

    let ast = null;
    if (window.acorn && typeof window.acorn.parse === "function") {
      try {
        ast = window.acorn.parse(code, { ecmaVersion: "latest", sourceType: "module", allowHashBang: true });
      } catch {
        try {
          ast = window.acorn.parse(code, { ecmaVersion: "latest", sourceType: "script", allowHashBang: true });
        } catch {
          ast = null;
        }
      }
    }

    if (ast) {
      walkAst(ast, (node) => {
        // 1. eval(...) or new Function(...)
        if (node.type === "CallExpression" && node.callee?.type === "Identifier" && node.callee.name === "eval") {
          add("red", "eval-exec", "Dynamic eval() detected — violates Apple 2.5.2 & Google DCL if fed remote data.", "eval(...)", getLine(node.start));
        }
        if (node.type === "NewExpression" && node.callee?.type === "Identifier" && node.callee.name === "Function") {
          add("red", "new-function", "new Function() dynamic code execution detected.", "new Function(...)", getLine(node.start));
        }

        // 2. Dynamic import("https://...")
        if (node.type === "ImportExpression") {
          const src = extractStaticString(node.source);
          if (isRemoteUrl(src)) {
            add("red", "remote-import", "Remote ES module import() fetches executable JS from a server.", `import("${src}")`, getLine(node.start));
          }
        }

        // 3. document.write(...)
        if (
          node.type === "CallExpression" &&
          node.callee?.type === "MemberExpression" &&
          node.callee.object?.name === "document" &&
          (node.callee.property?.name === "write" || node.callee.property?.name === "writeln")
        ) {
          add("amber", "document-write", "document.write() injects raw HTML dynamically (flag per Mozilla no-unsanitized).", "document.write(...)", getLine(node.start));
        }

        // 4. .innerHTML / .outerHTML assignment (flag if non-literal or looks fetched)
        if (
          node.type === "AssignmentExpression" &&
          node.left?.type === "MemberExpression" &&
          (node.left.property?.name === "innerHTML" || node.left.property?.name === "outerHTML")
        ) {
          const rhsSlice = code.slice(node.right.start, Math.min(node.right.end, node.right.start + 90));
          if (/fetch|response|html|res\b|data\b/i.test(rhsSlice)) {
            add("amber", "remote-innerhtml", "Dynamic .innerHTML assignment from fetched/variable content — prefer JSON SDUI rendering instead of remote HTML.", `.innerHTML = ${rhsSlice}`, getLine(node.start));
          }
        }

        // 5. script.src = "https://..."
        if (
          node.type === "AssignmentExpression" &&
          node.left?.type === "MemberExpression" &&
          node.left.property?.name === "src"
        ) {
          const objName = node.left.object?.name || "";
          const rhsUrl = extractStaticString(node.right);
          if (/script/i.test(objName) && isRemoteUrl(rhsUrl)) {
            add("red", "dynamic-remote-script", "Dynamically injecting a remote <script> URL — bundle locally instead.", `${objName}.src = "${rhsUrl}"`, getLine(node.start));
          }
        }

        // 6. window.location = "https://..."
        if (
          node.type === "AssignmentExpression" &&
          node.left?.type === "MemberExpression" &&
          ((node.left.object?.name === "window" && node.left.property?.name === "location") ||
            (node.left.object?.property?.name === "location" && node.left.property?.name === "href") ||
            (node.left.object?.name === "location" && node.left.property?.name === "href"))
        ) {
          const url = extractStaticString(node.right);
          if (isRemoteUrl(url)) {
            add("amber", "remote-navigation", "Navigating WebView out to a remote website URL instead of a local screen.", `location = "${url}"`, getLine(node.start));
          }
        }

        // 7. fetch("https://...") classification (JSON vs text/HTML)
        if (node.type === "CallExpression" && node.callee?.type === "Identifier" && node.callee.name === "fetch") {
          const url = extractStaticString(node.arguments?.[0]);
          if (isRemoteUrl(url)) {
            const lookahead = code.slice(node.start, Math.min(code.length, node.end + 220));
            if (/\.text\s*\(/i.test(lookahead) && !/\.json\s*\(/i.test(lookahead)) {
              add("amber", "fetch-remote-text", "fetch() reads remote .text() (possible HTML/code fetch) instead of .json().", `fetch("${url}") -> .text()`, getLine(node.start));
            } else if (/\.json\s*\(/i.test(lookahead) || /application\/json/i.test(lookahead) || /\/api\//i.test(url)) {
              add("green", "safe-json-fetch", "Safe JSON API fetch (backend-agnostic: Python / TS / PHP / Go).", `fetch("${url}")`, getLine(node.start));
            } else {
              add("amber", "remote-fetch-unknown", "Remote fetch() without explicit .json() — verify server returns JSON or media, not HTML/JS.", `fetch("${url}")`, getLine(node.start));
            }
          }
        }
      });
    } else {
      // Lightweight fallback if file uses non-standard syntax
      if (/\beval\s*\(/.test(code)) add("red", "eval-exec", "Dynamic eval() detected.", "eval(...)");
      if (/\bnew\s+Function\s*\(/.test(code)) add("red", "new-function", "new Function() detected.", "new Function(...)");
    }

    return findings;
  }

  /* ── 2. Static HTML Scanner ── */
  function scanHtmlSource(html, filename = "index.html") {
    const findings = [];
    if (!html || !html.trim()) return findings;

    // Remote <script src="https://...">
    const scriptTagRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
    let m;
    while ((m = scriptTagRe.exec(html)) !== null) {
      const attrs = m[1] || "";
      const body = m[2] || "";
      const srcMatch = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs);
      if (srcMatch && isRemoteUrl(srcMatch[1])) {
        findings.push({
          severity: "red",
          rule: "remote-script-tag",
          file: filename,
          line: html.slice(0, m.index).split("\n").length,
          message: "Remote <script src> loads executable JS from the internet. Bundle locally for Play Store / App Store compliance.",
          snippet: `<script src="${srcMatch[1].slice(0, 90)}">`
        });
      } else if (body.trim()) {
        findings.push(...scanJsSource(body, `${filename} (inline <script>)`));
      }
    }

    // Remote <iframe src="https://...">
    const iframeRe = /<iframe\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;
    while ((m = iframeRe.exec(html)) !== null) {
      if (isRemoteUrl(m[1])) {
        findings.push({
          severity: "amber",
          rule: "remote-iframe",
          file: filename,
          line: html.slice(0, m.index).split("\n").length,
          message: "Remote <iframe> embeds an external webpage instead of local UI or JSON data.",
          snippet: `<iframe src="${m[1].slice(0, 90)}">`
        });
      }
    }

    return findings;
  }

  /* ── 3. Live HTTP MIME-Type Resource Scanner ── */
  function scanLiveResources(resources = []) {
    const findings = [];
    for (const r of resources) {
      const url = r.url || "";
      if (!isRemoteUrl(url)) continue;
      const ct = String(r.contentType || "").toLowerCase();
      const lowerUrl = url.toLowerCase().split("?")[0];

      if (ct.includes("javascript") || ct.includes("ecmascript") || /\.(js|mjs)$/i.test(lowerUrl)) {
        findings.push({
          severity: "red",
          rule: "live-remote-js",
          file: "Live Network",
          line: 0,
          message: "Remote JavaScript fetched over network (should be bundled offline in APK/IPA).",
          snippet: `${ct || "js"} · ${url.slice(0, 95)}`
        });
      } else if (ct.includes("text/html") || /\.html?$/i.test(lowerUrl)) {
        findings.push({
          severity: "amber",
          rule: "live-remote-html",
          file: "Live Network",
          line: 0,
          message: "Remote HTML page fetched over network instead of JSON Server-Driven UI.",
          snippet: `${ct || "html"} · ${url.slice(0, 95)}`
        });
      } else if (ct.includes("application/json") || /\.json$/i.test(lowerUrl)) {
        findings.push({
          severity: "green",
          rule: "live-safe-json",
          file: "Live Network",
          line: 0,
          message: "Safe JSON API response (compliant with Google Play & Apple 2.5.2).",
          snippet: `${ct || "json"} · ${url.slice(0, 95)}`
        });
      }
    }
    return findings;
  }

  /* ── 4. Aggregate & Score Report ── */
  function summarizeFindings(findings = []) {
    // Deduplicate identical (rule + file + snippet)
    const seen = new Set();
    const unique = [];
    for (const f of findings) {
      const key = `${f.severity}|${f.rule}|${f.file}|${f.snippet}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(f);
    }

    const red = unique.filter((f) => f.severity === "red");
    const amber = unique.filter((f) => f.severity === "amber");
    const green = unique.filter((f) => f.severity === "green");

    const status = red.length > 0 ? "fail" : amber.length > 0 ? "warn" : "pass";
    const summaryText =
      status === "fail"
        ? `${red.length} high-risk remote code issue(s) · ${amber.length} warning(s) · ${green.length} safe JSON call(s)`
        : status === "warn"
          ? `${amber.length} warning(s) (remote HTML/nav) · ${green.length} safe JSON call(s)`
          : `Store-Ready! 0 remote code/HTML issues · ${green.length} safe JSON API call(s)`;

    return {
      status,
      redCount: red.length,
      amberCount: amber.length,
      greenCount: green.length,
      summaryText,
      findings: [...red, ...amber, ...green]
    };
  }

  async function scanSourceZip(sourceWebZip) {
    const all = [];
    if (!sourceWebZip || !sourceWebZip.files) return summarizeFindings(all);
    for (const [filePath, zipObj] of Object.entries(sourceWebZip.files)) {
      if (zipObj.dir) continue;
      const lower = filePath.toLowerCase();
      if (lower.endsWith(".html") || lower.endsWith(".htm")) {
        const html = await zipObj.async("string");
        all.push(...scanHtmlSource(html, filePath));
      } else if ((lower.endsWith(".js") || lower.endsWith(".mjs")) && !lower.includes("sp_guard")) {
        const js = await zipObj.async("string");
        // Skip huge vendor minified bundles (> 400KB) to keep UI instant
        if (js.length <= 400000) {
          all.push(...scanJsSource(js, filePath));
        }
      }
    }
    return summarizeFindings(all);
  }

  /* ── 5. Zero-LLM Auto-Detector for Required Android Permissions ── */
  function detectRequiredPermissions(html = "", extraJs = "") {
    const src = `${html || ""}\n${extraJs || ""}`;
    const detected = {
      media: false,
      storage: false,
      camera: false,
      microphone: false,
      location: false,
      notifications: false,
      bluetooth: false,
      vibrate: false,
      usesSystemPhotoPicker: false,
      reasons: []
    };

    // Inspect <input type="file" ...> tags in HTML
    const fileInputRe = /<input\b[^>]*\btype\s*=\s*["']?file["']?[^>]*>/gi;
    let m;
    while ((m = fileInputRe.exec(html || "")) !== null) {
      const tag = m[0];
      const acceptMatch = /\baccept\s*=\s*["']([^"']+)["']/i.exec(tag);
      const hasCapture = /\bcapture\b/i.test(tag);
      if (hasCapture) {
        detected.camera = true;
        detected.reasons.push('Camera: <input type="file" capture> detected');
      }
      if (!acceptMatch) {
        // Unfiltered file input -> can pick PDFs, ZIPs, docs, etc. -> External Storage
        detected.storage = true;
        detected.reasons.push('Storage: unfiltered <input type="file"> accepts any file type');
      } else {
        const tokens = acceptMatch[1].split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
        const isImageOrVideoToken = (t) =>
          t.startsWith("image/") || t.startsWith("video/") ||
          /^\.(png|jpe?g|webp|gif|svg|avif|bmp|ico|heic|mp4|webm|mov)$/.test(t);
        const anyMedia = tokens.some(isImageOrVideoToken);
        const anyNonMedia = tokens.some((t) => !isImageOrVideoToken(t));
        if (anyMedia) {
          detected.media = true;
          detected.usesSystemPhotoPicker = true;
          detected.reasons.push(`Photos/Images: <input accept="${acceptMatch[1].slice(0, 48)}"> (uses Android 13+ System Photo Picker)`);
        }
        if (anyNonMedia) {
          detected.storage = true;
          detected.reasons.push(`External Files: <input accept="${acceptMatch[1].slice(0, 48)}"> requests non-image files`);
        }
      }
      if (/\bwebkitdirectory\b/i.test(tag)) {
        detected.storage = true;
        detected.reasons.push("External Files: webkitdirectory folder upload detected");
      }
    }

    // JS File System Access API & dynamic file inputs
    if (/\b(showSaveFilePicker|showDirectoryPicker)\s*\(/.test(src)) {
      detected.storage = true;
      detected.reasons.push("External Files: File System Access API (save/directory picker) detected");
    }
    if (/\bshowOpenFilePicker\s*\(/.test(src)) {
      if (/image\/|\.png|\.jpe?g|\.webp/i.test(src) && !/\.pdf|\.zip|\.csv|\.json|\.glb|\.txt|application\//i.test(src)) {
        detected.media = true;
        detected.usesSystemPhotoPicker = true;
        detected.reasons.push("Photos/Images: showOpenFilePicker() for images detected");
      } else {
        detected.storage = true;
        detected.reasons.push("External Files: showOpenFilePicker() for general files detected");
      }
    }

    // Camera & Microphone (WebRTC getUserMedia, BarcodeDetector, SpeechRecognition)
    if (/getUserMedia\s*\([^)]*video/i.test(src) || /\bBarcodeDetector\b/.test(src)) {
      detected.camera = true;
      detected.reasons.push("Camera: getUserMedia(video) / BarcodeDetector detected");
    }
    if (/getUserMedia\s*\([^)]*audio/i.test(src) || /\b(SpeechRecognition|webkitSpeechRecognition)\b/.test(src)) {
      detected.microphone = true;
      detected.reasons.push("Microphone: getUserMedia(audio) / SpeechRecognition detected");
    }

    // Geolocation, Notifications, Bluetooth, Vibrate
    if (/navigator\.geolocation\b/.test(src)) {
      detected.location = true;
      detected.reasons.push("Location: navigator.geolocation detected");
    }
    if (/Notification\.requestPermission|PushManager|serviceWorker\.ready/.test(src) && /Notification|pushManager/i.test(src)) {
      detected.notifications = true;
      detected.reasons.push("Notifications: Web Notifications / Push API detected");
    }
    if (/navigator\.bluetooth\b/.test(src)) {
      detected.bluetooth = true;
      detected.reasons.push("Bluetooth: navigator.bluetooth detected");
    }
    if (/navigator\.vibrate\b/.test(src)) {
      detected.vibrate = true;
      detected.reasons.push("Vibrate: navigator.vibrate detected");
    }

    // Deduplicate reasons
    detected.reasons = Array.from(new Set(detected.reasons));
    return detected;
  }

  SP.complianceScanner = {
    scanJsSource,
    scanHtmlSource,
    scanLiveResources,
    scanSourceZip,
    summarizeFindings,
    detectRequiredPermissions
  };
  window.spComplianceScanner = SP.complianceScanner;
})();
