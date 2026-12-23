/**
 * StylePeek — Auto-Detect Server Runtime & One-Click Local Dev Server Bridge
 * js/sp_runtime_bridge.js
 *
 * Fingerprints Node.js (Vite, Next.js, CRA, Astro, Remix), Python
 * (Flask, FastAPI, Django, Streamlit, Gradio), PHP, vs pure static sites.
 * If pure static -> shows NOTHING.
 * If a dynamic runtime is detected -> shows a subtle bottom-right toast with
 * ONE button ("Run Dev Server") wired to the local 127.0.0.1:47821 daemon.
 */
(function () {
  if (window.__spRuntimeBridgeLoaded) return;
  window.__spRuntimeBridgeLoaded = true;

  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;

  const DAEMON_URL = "http://127.0.0.1:47821";

  function detectRuntime(headers = {}) {
    const html = document.documentElement ? document.documentElement.outerHTML.slice(0, 60000) : "";
    const scripts = Array.from(document.querySelectorAll("script[src]"))
      .map((s) => s.getAttribute("src") || "")
      .join(" ");
    const poweredBy = String(headers["x-powered-by"] || headers["server"] || "").toLowerCase();
    const metaGen = (document.querySelector('meta[name="generator"]')?.getAttribute("content") || "").toLowerCase();

    // Node.js frameworks
    if (document.getElementById("__NEXT_DATA__") || /\/_next\/static\//i.test(html + scripts) || poweredBy.includes("next.js")) {
      return { family: "node", framework: "Next.js", command: "pnpm dev", port: 3000 };
    }
    if (/astro-island|\/_astro\//i.test(html + scripts) || metaGen.includes("astro")) {
      return { family: "node", framework: "Astro", command: "pnpm dev", port: 4321 };
    }
    if (window.__remixContext || /\/build\/_shared\//i.test(scripts)) {
      return { family: "node", framework: "Remix", command: "pnpm dev", port: 3000 };
    }
    if (/\/@vite\/client|vite-plugin/i.test(html + scripts)) {
      return { family: "node", framework: "Vite", command: "pnpm dev", port: 5173 };
    }
    if (/static\/js\/bundle\.js|static\/js\/main\.[a-f0-9]+\.js/i.test(scripts) && document.getElementById("root")) {
      return { family: "node", framework: "CRA / Webpack", command: "pnpm start", port: 3000 };
    }

    // Python frameworks
    if (document.querySelector('[data-testid="stApp"]') || /streamlit/i.test(metaGen + scripts + poweredBy)) {
      return { family: "python", framework: "Streamlit", command: "streamlit run app.py", port: 8501 };
    }
    if (document.querySelector("gradio-app") || /gradio/i.test(html + poweredBy)) {
      return { family: "python", framework: "Gradio", command: "python app.py", port: 7860 };
    }
    if (poweredBy.includes("uvicorn") || /\/openapi\.json|swagger-ui/i.test(html)) {
      return { family: "python", framework: "FastAPI", command: "uvicorn main:app --reload", port: 8000 };
    }
    if (document.querySelector('input[name="csrfmiddlewaretoken"]') || /\/static\/admin\//i.test(html)) {
      return { family: "python", framework: "Django", command: "python manage.py runserver", port: 8000 };
    }
    if (poweredBy.includes("werkzeug") || poweredBy.includes("flask")) {
      return { family: "python", framework: "Flask", command: "flask run --reload", port: 5000 };
    }

    // PHP
    if (poweredBy.includes("php") || /\.php(\?|$)/i.test(location.pathname) || /wp-content\//i.test(html)) {
      return { family: "php", framework: "PHP", command: "php -S 127.0.0.1:8080", port: 8080 };
    }

    // Pure static site -> return null so NOTHING appears
    return null;
  }

  function showRuntimeToast(info) {
    if (!info || !document.body) return;
    if (document.getElementById("sp-runtime-toast")) return;

    const toast = document.createElement("div");
    toast.id = "sp-runtime-toast";
    toast.setAttribute("data-sp-ui", "true");
    toast.style.cssText = [
      "position:fixed",
      "right:16px",
      "bottom:16px",
      "z-index:2147483640",
      "display:flex",
      "align-items:center",
      "gap:10px",
      "padding:8px 10px 8px 12px",
      "border-radius:10px",
      "background:#18181B",
      "color:#FAF9F6",
      "border:1px solid rgba(255,255,255,0.12)",
      "box-shadow:0 10px 28px rgba(0,0,0,0.35)",
      "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif",
      "font-size:12px",
      "line-height:1"
    ].join(";");

    const label = document.createElement("span");
    label.textContent = `${info.framework} detected`;
    label.style.fontWeight = "600";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "Run Dev Server";
    btn.style.cssText = [
      "all:unset",
      "background:#C84B44",
      "color:#FFFFFF",
      "font-size:11px",
      "font-weight:700",
      "padding:6px 10px",
      "border-radius:6px",
      "cursor:pointer"
    ].join(";");

    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "×";
    close.setAttribute("aria-label", "Dismiss");
    close.style.cssText = [
      "all:unset",
      "color:#A1A1AA",
      "font-size:15px",
      "padding:0 2px",
      "cursor:pointer"
    ].join(";");

    close.addEventListener("click", () => toast.remove());

    btn.addEventListener("click", async () => {
      btn.textContent = "Starting...";
      try {
        const res = await fetch(`${DAEMON_URL}/launch`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            family: info.family,
            framework: info.framework,
            command: info.command,
            port: info.port,
            cwd: info.cwd || "",
            entryFile: info.entryFile || "",
            autoDetect: true,
            url: location.href
          })
        });
        if (res.ok) {
          const data = await res.json().catch(() => null);
          btn.textContent = `Running :${data?.port || info.port}`;
          setTimeout(() => toast.remove(), 3000);
          return;
        }
      } catch {}
      // Zero-friction fallback: copy exact command & tell user how to run daemon
      try { await navigator.clipboard.writeText(info.command); } catch {}
      btn.textContent = "Copied cmd";
      label.textContent = `${info.framework}: run '${info.command}'`;
      setTimeout(() => { btn.textContent = "Run Dev Server"; }, 3500);
    });

    toast.appendChild(label);
    toast.appendChild(btn);
    toast.appendChild(close);
    document.body.appendChild(toast);
  }

  function getLocalFolderAndFile() {
    if (location.protocol !== "file:") return { cwd: "", entryFile: "" };
    const cleanFileUrl = location.href.replace(/[?#].*$/, "").replace(/^file:\/\/\//i, "");
    const decoded = decodeURIComponent(cleanFileUrl).replace(/\//g, "\\");
    const lastSlash = decoded.lastIndexOf("\\");
    if (lastSlash <= 0) return { cwd: "", entryFile: "" };
    return { cwd: decoded.slice(0, lastSlash), entryFile: decoded.slice(lastSlash + 1) };
  }

  async function runDetection() {
    // Only auto-show the "Run Dev Server" toast on local files (file:///) — never on live public websites
    if (location.protocol !== "file:") return;
    const { cwd, entryFile } = getLocalFolderAndFile();

    // 1. Ask local daemon to inspect the actual folder (and parents) for package.json / Python / PHP / Docker
    if (cwd) {
      try {
        const res = await fetch(`${DAEMON_URL}/detect`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cwd })
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.ok && !data.isStatic) {
            showRuntimeToast({
              family: data.command?.startsWith("pnpm") ? "node" : "server",
              framework: data.framework || "Dev Server",
              command: data.command,
              port: data.port || 3000,
              cwd: data.projectDir || cwd,
              entryFile
            });
            return;
          }
        }
      } catch {}
    }

    // 2. Fallback: HTML/DOM runtime fingerprint
    const info = detectRuntime({});
    if (info) {
      info.cwd = cwd;
      info.entryFile = entryFile;
      showRuntimeToast(info);
    }
  }

  SP.runtimeBridge = { detectRuntime, showRuntimeToast, runDetection };
  // Auto-detect dynamic runtimes (Vite/Next/Astro/Flask/FastAPI/PHP); pure static sites stay 100% silent
  if (document.readyState === "complete") {
    setTimeout(runDetection, 900);
  } else {
    window.addEventListener("load", () => setTimeout(runDetection, 900), { once: true });
  }
  window.addEventListener("stylepeek:launched", () => setTimeout(runDetection, 250));
})();
