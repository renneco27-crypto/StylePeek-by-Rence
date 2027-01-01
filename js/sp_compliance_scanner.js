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

  /* ── 5. Zero-LLM Auto-Detector for Required Android Permissions (Live DOM + Acorn AST) ── */
  function isImageOrVideoToken(t) {
    return t.startsWith("image/") || t.startsWith("video/") ||
      /^\.(png|jpe?g|webp|gif|svg|avif|bmp|ico|heic|mp4|webm|mov)$/.test(t);
  }

  function classifyFileInputDescriptor(detected, { accept = "", capture = false, webkitdirectory = false, sourceLabel = "<input type=\"file\">" } = {}) {
    if (capture) {
      detected.camera = true;
      detected.reasons.push(`Camera: ${sourceLabel} capture detected`);
    }
    if (webkitdirectory) {
      detected.storage = true;
      detected.reasons.push(`External Files: ${sourceLabel} webkitdirectory folder upload detected`);
    }
    const cleanAccept = String(accept || "").trim();
    if (!cleanAccept) {
      detected.storage = true;
      detected.reasons.push(`Storage: unfiltered ${sourceLabel} accepts any file type`);
      return;
    }
    const tokens = cleanAccept.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
    const anyMedia = tokens.some(isImageOrVideoToken);
    const anyNonMedia = tokens.some((t) => !isImageOrVideoToken(t));
    if (anyMedia) {
      detected.media = true;
      detected.usesSystemPhotoPicker = true;
      detected.reasons.push(`Photos/Images: ${sourceLabel} accept="${cleanAccept.slice(0, 48)}" (uses Android 13+ System Photo Picker)`);
    }
    if (anyNonMedia) {
      detected.storage = true;
      detected.reasons.push(`External Files: ${sourceLabel} accept="${cleanAccept.slice(0, 48)}" requests non-image files`);
    }
  }

  function scanJsPermissionsAst(jsCode, detected) {
    if (!jsCode || !jsCode.trim()) return false;
    if (!window.acorn || typeof window.acorn.parse !== "function") return false;
    let ast = null;
    try {
      ast = window.acorn.parse(jsCode, { ecmaVersion: "latest", sourceType: "module", allowHashBang: true });
    } catch {
      try {
        ast = window.acorn.parse(jsCode, { ecmaVersion: "latest", sourceType: "script", allowHashBang: true });
      } catch {
        return false;
      }
    }

    // Track variable names assigned document.createElement("input") regardless of what AI named them
    const inputVars = new Map(); // varName -> { isFile: false, accept: "", capture: false }

    walkAst(ast, (node) => {
      // const foo = document.createElement("input")
      if (node.type === "VariableDeclarator" && node.id?.type === "Identifier" && node.init?.type === "CallExpression") {
        const callee = node.init.callee;
        if (callee?.type === "MemberExpression" && callee.object?.name === "document" && callee.property?.name === "createElement") {
          const arg0 = extractStaticString(node.init.arguments?.[0]).toLowerCase();
          if (arg0 === "input") inputVars.set(node.id.name, { isFile: false, accept: "", capture: false });
        }
      }

      // foo.type = "file" | foo.accept = "image/*" | foo.capture = ...
      if (node.type === "AssignmentExpression" && node.left?.type === "MemberExpression" && node.left.object?.type === "Identifier") {
        const varName = node.left.object.name;
        const prop = node.left.property?.name;
        if (inputVars.has(varName)) {
          const info = inputVars.get(varName);
          const val = extractStaticString(node.right);
          if (prop === "type" && val.toLowerCase() === "file") info.isFile = true;
          else if (prop === "accept" && val) info.accept = val;
          else if (prop === "capture") info.capture = true;
        }
      }

      // foo.setAttribute("type", "file") / foo.setAttribute("accept", "...")
      if (node.type === "CallExpression" && node.callee?.type === "MemberExpression" && node.callee.object?.type === "Identifier" && node.callee.property?.name === "setAttribute") {
        const varName = node.callee.object.name;
        if (inputVars.has(varName)) {
          const info = inputVars.get(varName);
          const k = extractStaticString(node.arguments?.[0]).toLowerCase();
          const v = extractStaticString(node.arguments?.[1]);
          if (k === "type" && v.toLowerCase() === "file") info.isFile = true;
          else if (k === "accept" && v) info.accept = v;
          else if (k === "capture") info.capture = true;
        }
      }

      // Fixed Web API calls (immune to arbitrary variable/component names)
      if (node.type === "CallExpression") {
        const propName = node.callee?.type === "MemberExpression" ? node.callee.property?.name : node.callee?.name;
        if (propName === "showSaveFilePicker" || propName === "showDirectoryPicker") {
          detected.storage = true;
          detected.reasons.push(`External Files: ${propName}() detected (Acorn AST)`);
        } else if (propName === "showOpenFilePicker") {
          const argSlice = jsCode.slice(node.start, Math.min(node.end + 40, jsCode.length));
          if (/image\/|\.png|\.jpe?g|\.webp/i.test(argSlice) && !/\.pdf|\.zip|\.csv|\.json|\.glb|\.txt|application\//i.test(argSlice)) {
            detected.media = true;
            detected.usesSystemPhotoPicker = true;
            detected.reasons.push("Photos/Images: showOpenFilePicker() for images detected (Acorn AST)");
          } else {
            detected.storage = true;
            detected.reasons.push("External Files: showOpenFilePicker() for general files detected (Acorn AST)");
          }
        } else if (propName === "getUserMedia") {
          const argSlice = jsCode.slice(node.start, node.end);
          if (/video/i.test(argSlice)) {
            detected.camera = true;
            detected.reasons.push("Camera: getUserMedia(video) detected (Acorn AST)");
          }
          if (/audio/i.test(argSlice)) {
            detected.microphone = true;
            detected.reasons.push("Microphone: getUserMedia(audio) detected (Acorn AST)");
          }
        } else if (propName === "vibrate" && node.callee?.object?.name === "navigator") {
          detected.vibrate = true;
          detected.reasons.push("Vibrate: navigator.vibrate() detected (Acorn AST)");
        }
      }

      if (node.type === "NewExpression") {
        const ctorName = node.callee?.type === "Identifier"
          ? node.callee.name
          : (node.callee?.type === "MemberExpression" ? node.callee.property?.name : "");
        if (ctorName === "BarcodeDetector" || ctorName === "Html5Qrcode" || ctorName === "Html5QrcodeScanner" || ctorName === "QrScanner" || ctorName === "BrowserMultiFormatReader" || ctorName === "BrowserQRCodeReader") {
          detected.camera = true;
          detected.reasons.push(`Camera: ${ctorName} camera/QR scanner detected (Acorn AST)`);
        } else if (ctorName === "SpeechRecognition" || ctorName === "webkitSpeechRecognition") {
          detected.microphone = true;
          detected.reasons.push("Microphone: SpeechRecognition detected (Acorn AST)");
        }
      }

      if (node.type === "Property" && (node.key?.name === "facingMode" || node.key?.value === "facingMode")) {
        detected.camera = true;
        detected.reasons.push("Camera: facingMode camera constraint detected (Acorn AST)");
      }

      if (node.type === "MemberExpression" && node.object?.name === "navigator") {
        if (node.property?.name === "geolocation") {
          detected.location = true;
          detected.reasons.push("Location: navigator.geolocation detected (Acorn AST)");
        } else if (node.property?.name === "bluetooth") {
          detected.bluetooth = true;
          detected.reasons.push("Bluetooth: navigator.bluetooth detected (Acorn AST)");
        }
      }
    });

    for (const info of inputVars.values()) {
      if (info.isFile) {
        classifyFileInputDescriptor(detected, {
          accept: info.accept,
          capture: info.capture,
          sourceLabel: 'dynamic createElement("input")'
        });
      }
    }
    return true;
  }

  function detectRequiredPermissions(html = "", extraJs = "", liveFileInputs = []) {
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

    // 1. Live DOM <input type="file"> snapshot (catches React/Vue/Svelte components instantly)
    if (Array.isArray(liveFileInputs)) {
      liveFileInputs.forEach((inp) => {
        classifyFileInputDescriptor(detected, {
          accept: inp?.accept || "",
          capture: Boolean(inp?.capture),
          webkitdirectory: Boolean(inp?.webkitdirectory),
          sourceLabel: 'live DOM <input type="file">'
        });
      });
    }

    // 2. Static HTML <input type="file"> tags
    const fileInputRe = /<input\b[^>]*\btype\s*=\s*["']?file["']?[^>]*>/gi;
    let m;
    while ((m = fileInputRe.exec(html || "")) !== null) {
      const tag = m[0];
      const acceptMatch = /\baccept\s*=\s*["']([^"']+)["']/i.exec(tag);
      classifyFileInputDescriptor(detected, {
        accept: acceptMatch ? acceptMatch[1] : "",
        capture: /\bcapture\b/i.test(tag),
        webkitdirectory: /\bwebkitdirectory\b/i.test(tag),
        sourceLabel: '<input type="file">'
      });
    }

    // 3. Acorn AST walk on inline <script> blocks + extraJs (immune to AI variable/function names)
    let astRan = false;
    const inlineScriptRe = /<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi;
    while ((m = inlineScriptRe.exec(html || "")) !== null) {
      if (m[1] && m[1].trim()) {
        if (scanJsPermissionsAst(m[1], detected)) astRan = true;
      }
    }
    if (extraJs && extraJs.trim()) {
      if (scanJsPermissionsAst(extraJs, detected)) astRan = true;
    }

    // 4. Regex fallback only when Acorn AST wasn't available or couldn't parse
    if (!astRan) {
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
      if (
        /getUserMedia\s*\([^)]*video/i.test(src) ||
        /\b(BarcodeDetector|Html5Qrcode|Html5QrcodeScanner|QrScanner|BrowserMultiFormatReader|BrowserQRCodeReader|Quagga)\b/.test(src) ||
        /\bfacingMode\s*:\s*["'](?:environment|user)["']/i.test(src)
      ) {
        detected.camera = true;
        detected.reasons.push("Camera: camera / QR scanner API detected");
      }
      if (/getUserMedia\s*\([^)]*audio/i.test(src) || /\b(SpeechRecognition|webkitSpeechRecognition)\b/.test(src)) {
        detected.microphone = true;
        detected.reasons.push("Microphone: getUserMedia(audio) / SpeechRecognition detected");
      }
      if (/navigator\.geolocation\b/.test(src)) {
        detected.location = true;
        detected.reasons.push("Location: navigator.geolocation detected");
      }
      if (/navigator\.bluetooth\b/.test(src)) {
        detected.bluetooth = true;
        detected.reasons.push("Bluetooth: navigator.bluetooth detected");
      }
      if (/navigator\.vibrate\b/.test(src)) {
        detected.vibrate = true;
        detected.reasons.push("Vibrate: navigator.vibrate detected");
      }
    }

    if (/Notification\.requestPermission|PushManager|serviceWorker\.ready/.test(src) && /Notification|pushManager/i.test(src)) {
      detected.notifications = true;
      detected.reasons.push("Notifications: Web Notifications / Push API detected");
    }

    // Detect Notification Bell icon / trigger in HTML (no AI needed)
    if (/<(?:button|a|div|span|svg)\b[^>]*(?:id|class|aria-label|title)\s*=\s*["'][^"']*(?:notif|bell)[^"']*["']/i.test(html || "")) {
      detected.notifications = true;
      detected.reasons.push("Notifications: Notification bell / icon detected in page UI");
    }

    detected.reasons = Array.from(new Set(detected.reasons));
    return detected;
  }

  /* ── 6. Zero-AI Algorithmic Notification Card / Sprite Slot Extractor ── */
  function extractNotificationSlotsFromHtml(htmlString = "", baseOrigin = "") {
    if (!htmlString || typeof DOMParser === "undefined") return [];
    const doc = new DOMParser().parseFromString(htmlString, "text/html");
    let cards = Array.from(doc.querySelectorAll("[data-sp-notif]"));
    if (!cards.length) {
      const rootCandidate = doc.querySelector(".card, [role='alert'], [role='status'], body > div") || doc.body;
      if (rootCandidate) cards = [rootCandidate];
    }

    const resolveUrl = (u) => {
      if (!u) return "";
      if (/^data:/i.test(u)) return u;
      try { return baseOrigin ? new URL(u, baseOrigin).href : u; } catch { return u; }
    };

    return cards.map((card) => {
      // 1. Logo / Sender Avatar vs Photo (heuristic: class/slot/size)
      const logoEl =
        card.querySelector("[data-slot='logo'], [class*='logo' i] img, [class*='avatar' i] img, [class*='pfp' i] img, img[class*='logo' i], img[class*='avatar' i]") ||
        card.querySelector("img:not([data-photo])");
      const photoEl =
        card.querySelector("[data-slot='photo'], img[data-photo], [class*='photo' i] img, [class*='image' i] img") ||
        Array.from(card.querySelectorAll("img")).find((im) => im !== logoEl) || null;

      // 2. Title (Main Text) & Subtext (Body) by semantic tag / class / order
      const titleEl =
        card.querySelector("[data-slot='title'], .text-block, .title, h1, h2, h3, h4, strong");
      const bodyEl =
        card.querySelector("[data-slot='body'], .subtext, .subtitle, .body, .detail, .details, p") ||
        Array.from(card.querySelectorAll("p, span, div")).find((el) => el !== titleEl && el.children.length === 0 && (el.textContent || "").trim().length > 2) || null;

      // 3. Clickable Action Buttons (buttons, links, [role=button], [onclick])
      const clickableEls = Array.from(card.querySelectorAll("button, [role='button'], [data-action], a[href], [onclick]"))
        .filter((b) => !b.hasAttribute("hidden"))
        .slice(0, 3);
      const actions = clickableEls.map((b, i) => {
        const label = (b.textContent || b.getAttribute("aria-label") || "Action").replace(/\s+/g, " ").trim().slice(0, 24);
        const explicit = b.getAttribute("data-action");
        const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || `act_${i}`;
        return {
          id: explicit || slug,
          label,
          remoteInput: b.hasAttribute("data-reply") || /\breply\b/i.test(label)
        };
      });

      const logoAlt = (logoEl?.getAttribute?.("alt") || logoEl?.getAttribute?.("aria-label") || "").toLowerCase();
      const logoMode = (logoEl?.getAttribute?.("data-logo-mode") === "app" || /logo\s+for\s+(the\s+)?app|app\s+logo/.test(logoAlt))
        ? "app"
        : "sender";
      const isDynamic = (el) => Boolean(el && (el.getAttribute?.("data-dynamic") === "true" || el.getAttribute?.("data-const") === "false"));

      return {
        style: card.getAttribute("data-style") || (actions.some((a) => /mute|end_call/i.test(a.id)) ? "call" : "message"),
        accentColor: card.getAttribute("data-color") || "",
        logoMode,
        dynamicTitle: isDynamic(titleEl),
        dynamicBody: isDynamic(bodyEl),
        dynamicImage: isDynamic(photoEl),
        title: (titleEl?.textContent || "").replace(/\s+/g, " ").trim(),
        body: (bodyEl && bodyEl !== titleEl ? bodyEl.textContent : "").replace(/\s+/g, " ").trim(),
        logoUrl: logoMode === "app" ? "" : resolveUrl(logoEl?.getAttribute?.("src") || ""),
        imageUrl: resolveUrl(photoEl?.getAttribute?.("src") || ""),
        actions
      };
    }).filter((c) => c.title || c.body);
  }

  /* ── 7. Zero-Word-Guessing Notification Schema Discovery (jsondiffpatch Diff + Canary Probe + Pure Data-Shape + Valentine Merge) ── */
  function profileNotificationRecordShape(sampleObj, probe = {}, opts = {}) {
    if (!sampleObj || typeof sampleObj !== "object") return null;
    const norm = (v) => String(v || "").trim().toLowerCase();
    const probeTitle = norm(probe.title);
    const probeBody = norm(probe.body);
    const probeImage = norm(probe.image);
    const isIsoOrTime = (s) => /^\d{4}-\d{2}-\d{2}[T\s]/.test(s) || /^\d+\s*(s|m|h|d|min|hr)s?(\s+ago)?$/i.test(s) || /^just now$/i.test(s);
    const isImgUrl = (s) => /^https?:\/\/.+\.(png|jpe?g|webp|gif|avif|ico)(\?.*)?$/i.test(s) || /\/storage\/v1\/object\/|data:image\//i.test(s);
    const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

    const entries = Object.entries(sampleObj);
    let idKey = "";
    let titleKey = "";
    let bodyKey = "";
    let logoKey = "";
    let imageKey = "";
    let unreadKey = "";
    let actionsKey = "";

    // Pass 1: Exact canary value probe matches (100% deterministic, zero key-name assumptions)
    if (probeTitle || probeBody || probeImage) {
      for (const [k, v] of entries) {
        if (typeof v !== "string") continue;
        const nv = norm(v);
        if (probeTitle && !titleKey && nv.includes(probeTitle)) titleKey = k;
        else if (probeBody && !bodyKey && nv.includes(probeBody)) bodyKey = k;
        else if (probeImage && !imageKey && nv.includes(probeImage)) imageKey = k;
      }
    }

    // Pass 2a: Pure data-type ID detection (integer/UUID primary identifier first so numeric 1 never collides with unread)
    for (const [k, v] of entries) {
      if ((typeof v === "number" && Number.isInteger(v)) || (typeof v === "string" && /^[0-9a-f-]{16,}$/i.test(v))) {
        idKey = k;
        break;
      }
    }

    // Pass 2b: Pure data-shape profiling (zero key-name regexes — works identically on x1, x2, x3)
    const plainStrings = [];
    const imgKeys = [];
    for (const [k, v] of entries) {
      if (k !== idKey && !unreadKey) {
        if (typeof v === "boolean") {
          unreadKey = k;
        } else if (v === 0 || v === 1) {
          unreadKey = k;
        }
      }
      if (!actionsKey && Array.isArray(v) && v.length && typeof v[0] === "object") {
        actionsKey = k;
      }
      if (typeof v === "string") {
        const s = v.trim();
        if (!s || isIsoOrTime(s)) continue;
        if (isImgUrl(s)) {
          imgKeys.push(k);
        } else if (!/^https?:\/\//i.test(s) && !isEmail(s) && k !== idKey) {
          plainStrings.push({ key: k, len: s.length });
        }
      }
    }

    if (!titleKey || !bodyKey) {
      const sorted = plainStrings
        .filter((p) => p.key !== titleKey && p.key !== bodyKey)
        .sort((a, b) => a.len - b.len);
      if (!titleKey && sorted.length) titleKey = sorted.shift().key;
      if (!bodyKey && sorted.length) bodyKey = sorted.pop().key;
    }

    if (imgKeys.length && !logoKey && !imageKey) {
      logoKey = imgKeys[0];
      imageKey = imgKeys[1] || "";
    }

    // Pure mathematical polarity detection (ZERO language/word regexes!):
    // A newly inserted notification row (from jsondiffpatch diff) is unread by definition,
    // so if its flag value is false or 0 (e.g. Tagalog nabasa_na:false, seen:0, x99:0), unreadInverted = true!
    let unreadInverted = false;
    if (unreadKey) {
      const flagVal = sampleObj[unreadKey];
      if (opts.isNewlyInserted) {
        unreadInverted = (flagVal === false || flagVal === 0);
      } else {
        unreadInverted = Boolean((flagVal === false || flagVal === 0) && /^read$|^is_?read$|^seen$/i.test(unreadKey));
      }
    }
    return { idKey, titleKey, bodyKey, logoKey, imageKey, unreadKey, unreadInverted, actionsKey };
  }

  function discoverNotificationSchemaFromDiff(beforeJson, afterJson, probe = {}) {
    if (!beforeJson || !afterJson || typeof beforeJson !== "object" || typeof afterJson !== "object") return null;

    let inserted = null; // { listPath, insertedRow, rows }

    // 1. Primary: benjamine/jsondiffpatch (LCS + objectHash) — 0% word-guessing
    if (typeof window !== "undefined" && window.jsondiffpatch && typeof window.jsondiffpatch.create === "function") {
      try {
        const differ = window.jsondiffpatch.create({
          objectHash: (obj, idx) => {
            if (!obj || typeof obj !== "object") return String(idx);
            const firstScalar = Object.values(obj).find((v) => typeof v === "number" || typeof v === "string");
            return firstScalar !== undefined ? `${firstScalar}:${JSON.stringify(obj).slice(0, 64)}` : `$$idx:${idx}`;
          },
          arrays: { detectMove: true }
        });
        const delta = differ.diff(beforeJson, afterJson);
        if (delta && typeof delta === "object") {
          const walkDelta = (dNode, afterNode, pathParts = []) => {
            if (inserted || !dNode || typeof dNode !== "object") return;
            if (dNode._t === "a" && Array.isArray(afterNode)) {
              // Array delta in jsondiffpatch: numeric key with [newValue] array of length 1 means inserted item!
              for (const [k, v] of Object.entries(dNode)) {
                if (k === "_t" || k.startsWith("_")) continue;
                if (Array.isArray(v) && v.length === 1 && v[0] && typeof v[0] === "object" && !Array.isArray(v[0])) {
                  inserted = { listPath: pathParts.join("."), insertedRow: v[0], rows: afterNode };
                  return;
                }
              }
            }
            for (const [k, v] of Object.entries(dNode)) {
              if (k === "_t" || k.startsWith("_")) continue;
              if (v && typeof v === "object" && afterNode && afterNode[k] !== undefined) {
                walkDelta(v, afterNode[k], pathParts.concat(k));
                if (inserted) return;
              }
            }
          };
          walkDelta(delta, afterJson, []);
        }
      } catch {}
    }

    // 2. Built-in structural array-growth diff fallback (still 0% word-guessing)
    if (!inserted) {
      const walkArrays = (bNode, aNode, pathParts = [], depth = 0) => {
        if (inserted || !aNode || typeof aNode !== "object" || depth > 5) return;
        if (Array.isArray(aNode)) {
          const bArr = Array.isArray(bNode) ? bNode : [];
          if (aNode.length > bArr.length) {
            const bSet = new Set(bArr.map((x) => JSON.stringify(x)));
            const added = aNode.find((x) => x && typeof x === "object" && !Array.isArray(x) && !bSet.has(JSON.stringify(x)));
            if (added) {
              inserted = { listPath: pathParts.join("."), insertedRow: added, rows: aNode };
              return;
            }
          }
          return;
        }
        for (const [k, v] of Object.entries(aNode)) {
          if (v && typeof v === "object") {
            walkArrays(bNode && typeof bNode === "object" ? bNode[k] : null, v, pathParts.concat(k), depth + 1);
            if (inserted) return;
          }
        }
      };
      walkArrays(beforeJson, afterJson, []);
    }

    if (!inserted) return null;
    const profiled = profileNotificationRecordShape(inserted.insertedRow, probe, { isNewlyInserted: true });
    if (!profiled) return null;
    return {
      listPath: inserted.listPath,
      ...profiled,
      sampleRows: inserted.rows.slice(0, 25),
      discoveryMethod: "jsondiffpatch"
    };
  }

  function discoverNotificationSchemaFromSample(payload, probe = {}) {
    if (!payload || typeof payload !== "object") return null;
    const norm = (v) => String(v || "").trim().toLowerCase();
    const probeTitle = norm(probe.title);
    const probeBody = norm(probe.body);
    const probeImage = norm(probe.image);
    const isIsoOrTime = (s) => /^\d{4}-\d{2}-\d{2}[T\s]/.test(s) || /^\d+\s*(s|m|h|d|min|hr)s?(\s+ago)?$/i.test(s) || /^just now$/i.test(s);
    const isImgUrl = (s) => /^https?:\/\/.+\.(png|jpe?g|webp|gif|avif|ico)(\?.*)?$/i.test(s) || /\/storage\/v1\/object\/|data:image\//i.test(s);
    const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

    // Pure Canary Value + Pure Data-Shape scoring (ZERO hardcoded domain/table word lists)
    const candidates = [];

    function scoreCandidate(pathStr, arrOrObj) {
      const items = Array.isArray(arrOrObj)
        ? arrOrObj.filter((x) => x && typeof x === "object" && !Array.isArray(x))
        : [arrOrObj];
      const sample = items[0] || null;
      if (!sample || typeof sample !== "object") return null;

      // 1. Exact canary probe value match wins unconditionally (works on any key/array name)
      if (probeTitle || probeBody || probeImage) {
        const matched = items.find((item) => {
          const vals = Object.values(item).map(norm);
          return (probeTitle && vals.some((v) => v.includes(probeTitle))) ||
                 (probeBody && vals.some((v) => v.includes(probeBody))) ||
                 (probeImage && vals.some((v) => v.includes(probeImage)));
        });
        if (matched) return { pathStr, sample: matched, rows: items, score: 1000, method: "canary" };
      }

      // 2. Pure value-shape scoring only (booleans, relative/ISO timestamps, short title + longer sentence body)
      let score = 0;
      const vals = Object.values(sample);
      const hasBool = vals.some((v) => typeof v === "boolean");
      const hasTime = vals.some((v) => typeof v === "string" && isIsoOrTime(v.trim()));
      const textLens = vals
        .filter((v) => typeof v === "string" && v.trim().length >= 3 && !isIsoOrTime(v.trim()) && !isImgUrl(v.trim()) && !isEmail(v.trim()) && !/^https?:\/\//i.test(v.trim()))
        .map((v) => v.trim().length)
        .sort((a, b) => a - b);
      const hasShortAndLongText = textLens.length >= 2 && textLens[0] <= 60 && textLens[textLens.length - 1] >= textLens[0] + 6;
      const hasSentenceSpace = vals.some((v) => typeof v === "string" && /\s/.test(v.trim()) && v.trim().length >= 12);

      if (hasBool) score += 30;
      if (hasTime) score += 25;
      if (hasShortAndLongText) score += 25;
      if (hasSentenceSpace) score += 10;

      return { pathStr, sample, rows: items, score, method: "shape" };
    }

    function collectCandidates(node, pathParts = [], depth = 0) {
      if (!node || typeof node !== "object" || depth > 5) return;
      if (Array.isArray(node)) {
        const cand = scoreCandidate(pathParts.join("."), node);
        if (cand) candidates.push(cand);
        return;
      }
      if (probeTitle || probeBody || probeImage) {
        const cand = scoreCandidate(pathParts.join("."), node);
        if (cand && cand.score >= 1000) candidates.push(cand);
      }
      for (const [k, v] of Object.entries(node)) {
        if (v && typeof v === "object") collectCandidates(v, pathParts.concat(k), depth + 1);
      }
    }

    collectCandidates(payload, []);
    candidates.sort((a, b) => b.score - a.score);

    let listPath = "";
    let sampleObj = null;
    let sampleRows = [];
    let discoveryMethod = "shape";
    if (candidates.length) {
      listPath = candidates[0].pathStr;
      sampleObj = candidates[0].sample;
      sampleRows = candidates[0].rows.slice(0, 25);
      discoveryMethod = candidates[0].method;
    } else if (!Array.isArray(payload)) {
      sampleObj = payload;
      sampleRows = [payload];
    }
    if (!sampleObj) return null;

    const profiled = profileNotificationRecordShape(sampleObj, probe);
    if (!profiled) return null;
    return { listPath, ...profiled, sampleRows, discoveryMethod };
  }

  function mergeValentineMapping(baseSchema, valentineRes, probe = {}) {
    if (!baseSchema) return null;
    const valMap = valentineRes && valentineRes.ok && valentineRes.mapping ? valentineRes.mapping : null;
    if (!valMap) return baseSchema;
    // Priority: 1. Canary probe lock (if probe provided) > 2. Valentine COMA/Distribution match > 3. Data-shape profile
    const hasProbeTitle = Boolean(String(probe.title || "").trim());
    const hasProbeBody = Boolean(String(probe.body || "").trim());
    const hasProbeImage = Boolean(String(probe.image || "").trim());
    return {
      ...baseSchema,
      idKey: valMap.idKey || baseSchema.idKey,
      titleKey: (hasProbeTitle ? baseSchema.titleKey : "") || valMap.titleKey || baseSchema.titleKey,
      bodyKey: (hasProbeBody ? baseSchema.bodyKey : "") || valMap.bodyKey || baseSchema.bodyKey,
      logoKey: valMap.logoKey || baseSchema.logoKey,
      imageKey: (hasProbeImage ? baseSchema.imageKey : "") || valMap.imageKey || baseSchema.imageKey,
      unreadKey: valMap.unreadKey || baseSchema.unreadKey,
      valentineEngine: valentineRes.engine || "valentine",
      valentineScores: valentineRes.scores || {}
    };
  }

  SP.complianceScanner = {
    scanJsSource,
    scanHtmlSource,
    scanLiveResources,
    scanSourceZip,
    summarizeFindings,
    detectRequiredPermissions,
    extractNotificationSlotsFromHtml,
    discoverNotificationSchemaFromSample,
    discoverNotificationSchemaFromDiff,
    mergeValentineMapping
  };
  window.spComplianceScanner = SP.complianceScanner;
})();
