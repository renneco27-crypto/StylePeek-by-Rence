/**
 * StylePeek Local Dev Server Loopback Daemon (Zero dependencies)
 * Usage: node tools/sp_local_daemon.mjs [projectDir]
 * Listens strictly on 127.0.0.1:47821 and launches detected Node/Python/PHP dev servers.
 */
import http from "node:http";
import net from "node:net";
import { spawn, execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const DAEMON_DIR = path.dirname(fileURLToPath(import.meta.url));

const PORT = 47821;
const DEFAULT_CWD = path.resolve(process.argv[2] || process.cwd());
const activeAndroidBuilds = new Map(); // packageId -> { proc, pid, statusPath }

function killAndroidBuildEntry(entry, reason = "Cancelled (Android Studio tab closed)") {
  if (!entry) return false;
  try {
    if (entry.pid) {
      if (process.platform === "win32") {
        spawn("taskkill", ["/PID", String(entry.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
      } else {
        try { process.kill(entry.pid, "SIGTERM"); } catch {}
      }
    }
    if (entry.statusPath) {
      fs.writeFileSync(
        entry.statusPath,
        JSON.stringify({ state: "cancelled", percent: 0, message: reason, updatedAt: Date.now() }),
        "utf8"
      );
    }
    return true;
  } catch {
    return false;
  }
}

const ALLOWED_BINS = new Set([
  "pnpm",
  "npm",
  "npx",
  "bun",
  "node",
  "python",
  "python3",
  "py",
  "php",
  "go",
  "cargo",
  "rails",
  "docker"
]);

const UNSAFE_ARG_RE = /[;&|`$<>^\r\n]/;

function isSafeCommand(bin, args = []) {
  if (!bin || typeof bin !== "string") return false;
  const base = path.basename(bin).toLowerCase().replace(/\.(exe|cmd|bat)$/i, "");
  const isVenvPython = /(?:^|[\\/])\.?venv[\\/](?:scripts|bin)[\\/]python(?:3)?(?:\.exe)?$/i.test(bin) && fs.existsSync(bin);
  if (!ALLOWED_BINS.has(base) && !isVenvPython) return false;
  // Verified local .venv python binaries run with shell:false, so spaces and '&' in parent folder names are safe
  if (!isVenvPython && UNSAFE_ARG_RE.test(bin)) return false;
  if (!Array.isArray(args)) return false;
  for (const a of args) {
    if (typeof a !== "string" || UNSAFE_ARG_RE.test(a)) return false;
  }
  return true;
}

function parsePortFromText(text) {
  if (!text) return 0;
  const patterns = [
    /--port(?:=|\s+)(\d{2,5})/i,
    /(?:^|\s)-p\s+(\d{2,5})\b/i,
    /\bPORT\s*=\s*["']?(\d{2,5})["']?/i,
    /127\.0\.0\.1:(\d{2,5})/,
    /0\.0\.0\.0:(\d{2,5})/,
    /localhost:(\d{2,5})/i
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (m) {
      const n = Number(m[1]);
      if (n >= 1024 && n <= 65535) return n;
    }
  }
  return 0;
}

function readEnvPort(dir) {
  for (const name of [".env.local", ".env"]) {
    const p = path.join(dir, name);
    try {
      if (!fs.existsSync(p)) continue;
      const txt = fs.readFileSync(p, "utf8").slice(0, 8192);
      const m = /^\s*PORT\s*=\s*["']?(\d{2,5})["']?/m.exec(txt);
      if (m) {
        const n = Number(m[1]);
        if (n >= 1024 && n <= 65535) return n;
      }
    } catch {}
  }
  return 0;
}

function findProjectPython(dir) {
  const candidates = process.platform === "win32"
    ? [
        path.join(dir, ".venv", "Scripts", "python.exe"),
        path.join(dir, "venv", "Scripts", "python.exe")
      ]
    : [
        path.join(dir, ".venv", "bin", "python"),
        path.join(dir, "venv", "bin", "python")
      ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return "python";
}

function detectNodeStack(cur) {
  const pkgPath = path.join(cur, "package.json");
  if (!fs.existsSync(pkgPath)) return null;
  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  } catch {
    return null;
  }
  const scripts = pkg.scripts || {};
  const chosenScript = ["dev", "start:dev", "serve", "start", "preview"].find(
    (k) => typeof scripts[k] === "string" && scripts[k].trim().length > 0
  );
  // If package.json only declares dependencies (no runnable dev/start script), fall through to Python/YAML/etc.
  if (!chosenScript) return null;

  const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  const scriptVal = scripts[chosenScript];
  const has = (f) => fs.existsSync(path.join(cur, f));

  let fw = "Node.js";
  let defaultPort = 3000;
  let portStyle = "flag";
  if (deps.next || has("next.config.ts") || has("next.config.mjs") || has("next.config.js")) {
    fw = "Next.js";
    defaultPort = 3000;
  } else if (deps.vite || has("vite.config.ts") || has("vite.config.js") || has("vite.config.mjs")) {
    fw = "Vite";
    defaultPort = 5173;
  } else if (deps.astro || has("astro.config.mjs") || has("astro.config.ts")) {
    fw = "Astro";
    defaultPort = 4321;
  } else if (deps.nuxt || has("nuxt.config.ts") || has("nuxt.config.js")) {
    fw = "Nuxt";
    defaultPort = 3000;
  } else if (deps["@sveltejs/kit"] || has("svelte.config.js")) {
    fw = "SvelteKit";
    defaultPort = 5173;
  } else if (deps["@angular/cli"] || has("angular.json")) {
    fw = "Angular";
    defaultPort = 4200;
  } else if (deps["@remix-run/dev"]) {
    fw = "Remix";
    defaultPort = 3000;
  } else if (deps["react-scripts"]) {
    fw = "Create React App";
    defaultPort = 3000;
    portStyle = "env";
  } else if (deps.express || deps.fastify || deps.hono || deps["@nestjs/core"]) {
    fw = "Node.js API";
    defaultPort = 3000;
    portStyle = "env";
  }

  const port = parsePortFromText(scriptVal) || readEnvPort(cur) || defaultPort;
  const bin = "pnpm";
  const args = [chosenScript];
  const needsInstall = !fs.existsSync(path.join(cur, "node_modules"));

  return {
    isStatic: false,
    family: "node",
    projectDir: cur,
    bin,
    args,
    command: `${bin} ${args.join(" ")}`,
    port,
    portStyle,
    framework: `${fw} (${bin} ${chosenScript})`,
    needsInstall,
    installBin: bin,
    installArgs: ["install"]
  };
}

function parseStartCommandLine(rawCmd, cur, sourceLabel) {
  const cmd = String(rawCmd || "").trim().replace(/^["']|["']$/g, "");
  if (!cmd) return null;
  const py = findProjectPython(cur);
  const envPort = readEnvPort(cur);

  // uvicorn server:app ...
  const uvi = /^(?:python3?\s+-m\s+)?uvicorn\s+([a-zA-Z0-9_.-]+:[a-zA-Z0-9_]+)/i.exec(cmd);
  if (uvi) {
    const port = parsePortFromText(cmd) || envPort || 8000;
    const args = ["-m", "uvicorn", uvi[1], "--host", "127.0.0.1", "--port", String(port)];
    return {
      isStatic: false,
      family: "python",
      projectDir: cur,
      bin: py,
      args,
      command: `python ${args.join(" ")}`,
      port,
      portStyle: "uvicorn",
      framework: `FastAPI / Uvicorn (${sourceLabel})`
    };
  }

  // gunicorn module:app ... (on Windows translate ASGI/FastAPI to uvicorn or Flask to flask)
  const guni = /^gunicorn\s+.*?([a-zA-Z0-9_.-]+:[a-zA-Z0-9_]+)/i.exec(cmd);
  if (guni) {
    const target = guni[1];
    const port = parsePortFromText(cmd) || envPort || 8000;
    if (/uvicorn/i.test(cmd) || fs.existsSync(path.join(cur, "requirements.txt")) && /fastapi|uvicorn|starlette/i.test(fs.readFileSync(path.join(cur, "requirements.txt"), "utf8"))) {
      const args = ["-m", "uvicorn", target, "--host", "127.0.0.1", "--port", String(port)];
      return {
        isStatic: false,
        family: "python",
        projectDir: cur,
        bin: py,
        args,
        command: `python ${args.join(" ")}`,
        port,
        portStyle: "uvicorn",
        framework: `Python ASGI (${sourceLabel})`
      };
    }
    const mod = target.split(":")[0];
    const args = ["-m", "flask", "--app", mod, "run", "--host", "127.0.0.1", "--port", String(port)];
    return {
      isStatic: false,
      family: "python",
      projectDir: cur,
      bin: py,
      args,
      command: `python ${args.join(" ")}`,
      port,
      portStyle: "flask",
      framework: `Flask (${sourceLabel})`
    };
  }

  // streamlit run file.py
  const st = /^(?:python3?\s+-m\s+)?streamlit\s+run\s+([a-zA-Z0-9_./-]+\.py)/i.exec(cmd);
  if (st) {
    const port = parsePortFromText(cmd) || 8501;
    const args = ["-m", "streamlit", "run", st[1], "--server.port", String(port)];
    return {
      isStatic: false,
      family: "python",
      projectDir: cur,
      bin: py,
      args,
      command: `python ${args.join(" ")}`,
      port,
      portStyle: "streamlit",
      framework: `Streamlit (${sourceLabel})`
    };
  }

  // python server.py / app.py
  const pyRun = /^(?:python3?|py)\s+([a-zA-Z0-9_./-]+\.py)\b/i.exec(cmd);
  if (pyRun && fs.existsSync(path.join(cur, pyRun[1]))) {
    const port = parsePortFromText(cmd) || envPort || 8000;
    const args = [pyRun[1]];
    return {
      isStatic: false,
      family: "python",
      projectDir: cur,
      bin: py,
      args,
      command: `python ${pyRun[1]}`,
      port,
      portStyle: "env",
      framework: `Python (${sourceLabel})`
    };
  }

  // node server.js / index.js
  const nodeRun = /^node\s+([a-zA-Z0-9_./-]+\.(?:m?js|cjs))\b/i.exec(cmd);
  if (nodeRun && fs.existsSync(path.join(cur, nodeRun[1]))) {
    const port = parsePortFromText(cmd) || envPort || 3000;
    const args = [nodeRun[1]];
    return {
      isStatic: false,
      family: "node",
      projectDir: cur,
      bin: "node",
      args,
      command: `node ${nodeRun[1]}`,
      port,
      portStyle: "env",
      framework: `Node.js (${sourceLabel})`
    };
  }

  return null;
}

function detectYamlOrProcfileStack(cur) {
  // 1. render.yaml / render.yml
  for (const name of ["render.yaml", "render.yml"]) {
    const p = path.join(cur, name);
    if (!fs.existsSync(p)) continue;
    try {
      const txt = fs.readFileSync(p, "utf8");
      const m = /^\s*startCommand\s*:\s*(.+)$/m.exec(txt);
      if (m) {
        const parsed = parseStartCommandLine(m[1], cur, name);
        if (parsed) return parsed;
      }
    } catch {}
  }

  // 2. Procfile
  const procfile = path.join(cur, "Procfile");
  if (fs.existsSync(procfile)) {
    try {
      const txt = fs.readFileSync(procfile, "utf8");
      const m = /^\s*web\s*:\s*(.+)$/m.exec(txt);
      if (m) {
        const parsed = parseStartCommandLine(m[1], cur, "Procfile");
        if (parsed) return parsed;
      }
    } catch {}
  }

  return null;
}

function detectPythonStack(cur) {
  const py = findProjectPython(cur);
  const envPort = readEnvPort(cur);

  if (fs.existsSync(path.join(cur, "manage.py"))) {
    const port = envPort || 8000;
    const args = ["manage.py", "runserver", `127.0.0.1:${port}`];
    return {
      isStatic: false,
      family: "python",
      projectDir: cur,
      bin: py,
      args,
      command: `python ${args.join(" ")}`,
      port,
      portStyle: "django",
      framework: "Django"
    };
  }

  const pyCandidates = [
    "server.py",
    "main.py",
    "app.py",
    "api.py",
    "run.py",
    "wsgi.py",
    "asgi.py",
    "backend.py",
    path.join("app", "main.py"),
    path.join("src", "main.py"),
    path.join("backend", "main.py"),
    path.join("backend", "server.py")
  ];

  for (const rel of pyCandidates) {
    const full = path.join(cur, rel);
    if (!fs.existsSync(full)) continue;
    let src = "";
    try {
      const raw = fs.readFileSync(full, "utf8");
      // Read both head (imports/app init) and tail (if __name__ == "__main__") so large single-file servers like 2,000-line server.py are never truncated
      src = raw.length > 32000 ? (raw.slice(0, 16000) + "\n" + raw.slice(-16000)) : raw;
    } catch {
      continue;
    }
    const modName = rel.replace(/\.py$/i, "").replace(/[\\/]+/g, ".");

    // FastAPI / Starlette / Litestar -> uvicorn
    const asgiMatch = /\b([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(?:FastAPI|Starlette|Litestar)\s*\(/.exec(src);
    if (asgiMatch) {
      const varName = asgiMatch[1];
      const portMatch = /uvicorn\.run\([\s\S]{0,200}?port\s*=\s*(\d{2,5})/.exec(src);
      const port = (portMatch ? Number(portMatch[1]) : 0) || envPort || 8000;
      const args = ["-m", "uvicorn", `${modName}:${varName}`, "--host", "127.0.0.1", "--port", String(port)];
      return {
        isStatic: false,
        family: "python",
        projectDir: cur,
        bin: py,
        args,
        command: `python ${args.join(" ")}`,
        port,
        portStyle: "uvicorn",
        framework: "FastAPI / Uvicorn"
      };
    }

    // Flask
    const flaskMatch = /\b([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*Flask\s*\(/.exec(src);
    if (flaskMatch) {
      const portMatch = /\.run\([\s\S]{0,160}?port\s*=\s*(\d{2,5})/.exec(src);
      const port = (portMatch ? Number(portMatch[1]) : 0) || envPort || 5000;
      const args = ["-m", "flask", "--app", `${modName}:${flaskMatch[1]}`, "run", "--host", "127.0.0.1", "--port", String(port)];
      return {
        isStatic: false,
        family: "python",
        projectDir: cur,
        bin: py,
        args,
        command: `python ${args.join(" ")}`,
        port,
        portStyle: "flask",
        framework: "Flask"
      };
    }

    // Streamlit
    if (/\b(?:import\s+streamlit|from\s+streamlit)\b/.test(src)) {
      const port = envPort || 8501;
      const args = ["-m", "streamlit", "run", rel, "--server.port", String(port)];
      return {
        isStatic: false,
        family: "python",
        projectDir: cur,
        bin: py,
        args,
        command: `python ${args.join(" ")}`,
        port,
        portStyle: "streamlit",
        framework: "Streamlit"
      };
    }

    // Gradio
    if (/\b(?:import\s+gradio|from\s+gradio)\b/.test(src)) {
      const port = envPort || 7860;
      return {
        isStatic: false,
        family: "python",
        projectDir: cur,
        bin: py,
        args: [rel],
        command: `python ${rel}`,
        port,
        portStyle: "env",
        framework: "Gradio"
      };
    }

    // Generic runnable Python web server (http.server, ThreadingHTTPServer, aiohttp, tornado, etc.)
    if (/if\s+__name__\s*==\s*["']__main__["']/.test(src) && /(?:http\.server|HTTPServer|ThreadingHTTPServer|aiohttp|tornado|bottle|sanic|uvicorn\.run)/i.test(src)) {
      const portMatch = /port\s*=\s*(\d{2,5})/i.exec(src) || /os\.environ\.get\(\s*["']PORT["']\s*,\s*["']?(\d{2,5})["']?\s*\)/i.exec(src);
      const port = (portMatch ? Number(portMatch[1]) : 0) || envPort || 8000;
      return {
        isStatic: false,
        family: "python",
        projectDir: cur,
        bin: py,
        args: [rel],
        command: `python ${rel}`,
        port,
        portStyle: "env",
        framework: "Python Server"
      };
    }
  }

  return null;
}

function detectOtherStack(cur) {
  const has = (f) => fs.existsSync(path.join(cur, f));
  if (has("artisan") && has("composer.json")) {
    return {
      isStatic: false,
      family: "php",
      projectDir: cur,
      bin: "php",
      args: ["artisan", "serve", "--host=127.0.0.1", "--port=8000"],
      command: "php artisan serve --host=127.0.0.1 --port=8000",
      port: 8000,
      portStyle: "laravel",
      framework: "Laravel (PHP)"
    };
  }
  if (has("index.php")) {
    return {
      isStatic: false,
      family: "php",
      projectDir: cur,
      bin: "php",
      args: ["-S", "127.0.0.1:8080"],
      command: "php -S 127.0.0.1:8080",
      port: 8080,
      portStyle: "php",
      framework: "PHP"
    };
  }
  if (has("go.mod") && has("main.go")) {
    const port = readEnvPort(cur) || 8080;
    return {
      isStatic: false,
      family: "go",
      projectDir: cur,
      bin: "go",
      args: ["run", "."],
      command: "go run .",
      port,
      portStyle: "env",
      framework: "Go"
    };
  }
  if (has("Cargo.toml")) {
    const port = readEnvPort(cur) || 8080;
    return {
      isStatic: false,
      family: "rust",
      projectDir: cur,
      bin: "cargo",
      args: ["run"],
      command: "cargo run",
      port,
      portStyle: "env",
      framework: "Rust"
    };
  }
  if (has("Gemfile") && has(path.join("bin", "rails"))) {
    return {
      isStatic: false,
      family: "ruby",
      projectDir: cur,
      bin: "rails",
      args: ["server", "-p", "3000"],
      command: "rails server -p 3000",
      port: 3000,
      portStyle: "rails",
      framework: "Ruby on Rails"
    };
  }
  if (has("docker-compose.yml") || has("docker-compose.yaml") || has("compose.yaml")) {
    return {
      isStatic: false,
      family: "docker",
      projectDir: cur,
      bin: "docker",
      args: ["compose", "up"],
      command: "docker compose up",
      port: 3000,
      portStyle: "env",
      framework: "Docker Compose"
    };
  }
  return null;
}

function findGitRoot(startDir) {
  let cur = path.resolve(startDir);
  const homeDir = path.resolve(os.homedir()).toLowerCase();
  for (let depth = 0; depth <= 8; depth++) {
    if (!cur || cur.toLowerCase() === homeDir) break;
    if (fs.existsSync(path.join(cur, ".git"))) {
      return { gitRoot: cur, foundGit: true };
    }
    const parent = path.dirname(cur);
    if (!parent || parent === cur) break;
    cur = parent;
  }
  const detected = autoDetectDirectoryServer(path.resolve(startDir), true);
  return { gitRoot: detected.projectDir || path.resolve(startDir), foundGit: false };
}

function resolveDirFromRunningServersOrUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  if (/^file:\/\//i.test(rawUrl)) {
    try {
      const clean = rawUrl.replace(/[?#].*$/, "").replace(/^file:\/\/\//i, "");
      const decoded = decodeURIComponent(clean).replace(/\//g, path.sep);
      if (fs.existsSync(decoded)) {
        return fs.statSync(decoded).isDirectory() ? decoded : path.dirname(decoded);
      }
    } catch {}
  }
  try {
    const u = new URL(rawUrl);
    const host = (u.hostname || "").toLowerCase();
    const port = Number(u.port) || (u.protocol === "https:" ? 443 : 80);
    if (host === "localhost" || host === "127.0.0.1" || host.endsWith(".localhost")) {
      const slug = host.endsWith(".localhost") ? host.replace(/\.localhost$/, "") : "";
      for (const [dirKey, srv] of runningServers.entries()) {
        if (Number(srv.port) === port) return srv.cwd || dirKey;
        if (slug) {
          const dirSlug = path.basename(srv.cwd || dirKey).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
          if (dirSlug === slug) return srv.cwd || dirKey;
        }
      }
    }
  } catch {}
  return "";
}

function autoDetectDirectoryServer(startDir, walkParents = true) {
  let cur = path.resolve(startDir);
  const homeDir = path.resolve(os.homedir()).toLowerCase();
  const maxDepth = walkParents ? 6 : 0;

  for (let depth = 0; depth <= maxDepth; depth++) {
    if (cur.toLowerCase() === homeDir) break;
    const isGitRoot = fs.existsSync(path.join(cur, ".git"));

    const nodeMatch = detectNodeStack(cur);
    if (nodeMatch) return nodeMatch;

    const yamlMatch = detectYamlOrProcfileStack(cur);
    if (yamlMatch) return yamlMatch;

    const pyMatch = detectPythonStack(cur);
    if (pyMatch) return pyMatch;

    const otherMatch = detectOtherStack(cur);
    if (otherMatch) return otherMatch;

    if (isGitRoot) break;
    const parent = path.dirname(cur);
    if (!parent || parent === cur) break;
    cur = parent;
  }

  return {
    isStatic: true,
    family: "static",
    projectDir: path.resolve(startDir),
    bin: "python",
    args: ["-m", "http.server", "8080", "--bind", "127.0.0.1"],
    command: "python -m http.server 8080",
    port: 8080,
    portStyle: "http_server",
    framework: "Static Live Server"
  };
}

function isPortOpen(port, host = "127.0.0.1", timeoutMs = 350) {
  return new Promise((resolve) => {
    const sock = net.createConnection({ port: Number(port), host });
    let done = false;
    const finish = (val) => {
      if (done) return;
      done = true;
      try { sock.destroy(); } catch {}
      resolve(val);
    };
    sock.setTimeout(timeoutMs);
    sock.once("connect", () => finish(true));
    sock.once("timeout", () => finish(false));
    sock.once("error", () => finish(false));
  });
}

async function findFreePort(startPort) {
  let p = Number(startPort) || 8080;
  for (let i = 0; i < 40; i++) {
    if (!(await isPortOpen(p, "127.0.0.1", 200))) return p;
    p++;
  }
  return startPort;
}

function applyPortOverride(bin, args, portStyle, newPort) {
  const nextArgs = [...args];
  const pStr = String(newPort);
  if (portStyle === "uvicorn" || portStyle === "flask") {
    const idx = nextArgs.indexOf("--port");
    if (idx >= 0 && idx + 1 < nextArgs.length) nextArgs[idx + 1] = pStr;
    else nextArgs.push("--port", pStr);
  } else if (portStyle === "streamlit") {
    const idx = nextArgs.indexOf("--server.port");
    if (idx >= 0 && idx + 1 < nextArgs.length) nextArgs[idx + 1] = pStr;
    else nextArgs.push("--server.port", pStr);
  } else if (portStyle === "django") {
    const idx = nextArgs.indexOf("runserver");
    if (idx >= 0 && idx + 1 < nextArgs.length) nextArgs[idx + 1] = `127.0.0.1:${pStr}`;
    else nextArgs.push(`127.0.0.1:${pStr}`);
  } else if (portStyle === "php") {
    const idx = nextArgs.indexOf("-S");
    if (idx >= 0 && idx + 1 < nextArgs.length) nextArgs[idx + 1] = `127.0.0.1:${pStr}`;
  } else if (portStyle === "laravel") {
    const idx = nextArgs.findIndex((a) => a.startsWith("--port="));
    if (idx >= 0) nextArgs[idx] = `--port=${pStr}`;
    else nextArgs.push(`--port=${pStr}`);
  } else if (portStyle === "http_server") {
    const idx = nextArgs.indexOf("http.server");
    if (idx >= 0 && idx + 1 < nextArgs.length) nextArgs[idx + 1] = pStr;
  } else if (portStyle === "flag") {
    const idx = nextArgs.indexOf("--port");
    if (idx >= 0 && idx + 1 < nextArgs.length) nextArgs[idx + 1] = pStr;
    else nextArgs.push("--port", pStr);
  } else if (portStyle === "rails") {
    const idx = nextArgs.indexOf("-p");
    if (idx >= 0 && idx + 1 < nextArgs.length) nextArgs[idx + 1] = pStr;
  }
  return nextArgs;
}

function runCommandAsync(bin, args, cwd, timeoutMs = 180000) {
  return new Promise((resolve) => {
    const useShell = process.platform === "win32" && /^(pnpm|npm|npx|rails)$/i.test(path.basename(bin));
    const child = spawn(bin, args, {
      cwd,
      shell: useShell,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"]
    });
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      try { child.kill(); } catch {}
      resolve({ code: 1, out, err: err + "\nTimed out." });
    }, timeoutMs);
    child.stdout.on("data", (d) => { out = (out + d.toString("utf8")).slice(-8000); });
    child.stderr.on("data", (d) => { err = (err + d.toString("utf8")).slice(-8000); });
    child.on("error", (e) => {
      clearTimeout(timer);
      resolve({ code: 1, out, err: e.message });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, out, err });
    });
  });
}

const runningServers = new Map();

function openBrowser(url) {
  if (!url || !/^https?:\/\//i.test(url)) return;
  const cmd = process.platform === "win32" ? "explorer.exe" : process.platform === "darwin" ? "open" : "xdg-open";
  const args = [url];
  try {
    spawn(cmd, args, { detached: true, stdio: "ignore", windowsHide: true }).unref();
  } catch {}
}

function findAdbBinary() {
  const candidates = [
    path.join(os.homedir(), "AppData", "Local", "Android", "Sdk", "platform-tools", "adb.exe"),
    path.join(process.env.ANDROID_HOME || "", "platform-tools", "adb.exe"),
    "adb"
  ];
  for (const c of candidates) {
    if (c === "adb" || (c && fs.existsSync(c))) return c;
  }
  return "adb";
}

function getAdbDevices() {
  return new Promise((resolve) => {
    const adb = findAdbBinary();
    execFile(adb, ["devices"], { timeout: 3000 }, (err, stdout) => {
      if (err || !stdout) return resolve([]);
      const lines = stdout.split(/\r?\n/).slice(1);
      const devices = [];
      for (const line of lines) {
        const m = line.trim().match(/^(\S+)\s+(device|unauthorized|offline)$/);
        if (m) devices.push({ serial: m[1], status: m[2] });
      }
      resolve(devices);
    });
  });
}

function getCachedBuildDir(pkgId) {
  const safe = String(pkgId || "com.stylepeek.app").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || "app";
  return path.join(os.homedir(), ".stylepeek-android-builds", safe);
}

const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, cwd: DEFAULT_CWD, androidAutoBuild: true }));
    return;
  }

  if (req.method === "GET" && req.url === "/adb-status") {
    getAdbDevices().then((devices) => {
      const ready = devices.filter((d) => d.status === "device");
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, connected: ready.length > 0, devices }));
    });
    return;
  }

  if (req.method === "GET" && req.url.startsWith("/android-build-status")) {
    try {
      const u = new URL(req.url, `http://127.0.0.1:${PORT}`);
      const pkg = u.searchParams.get("pkg") || "";
      const buildDir = getCachedBuildDir(pkg);
      const statusPath = path.join(buildDir, "build_status.json");
      const logPath = path.join(buildDir, "build.log");
      if (!fs.existsSync(statusPath)) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, state: "idle", percent: 0, message: "", logTail: "" }));
        return;
      }
      const raw = fs.readFileSync(statusPath, "utf8").replace(/^\uFEFF/, "");
      const parsed = JSON.parse(raw);
      let logTail = "";
      try {
        if (fs.existsSync(logPath)) {
          const fullLog = fs.readFileSync(logPath, "utf8");
          const lines = fullLog.split(/\r?\n/);
          logTail = lines.slice(-80).join("\n").trim();
        }
      } catch {}
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, ...parsed, logTail }));
    } catch (err) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, state: "building", percent: 50, message: "Building APK..." }));
    }
    return;
  }

  if (req.method === "GET" && (req.url === "/health" || req.url.startsWith("/health?"))) {
    res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
    res.end(JSON.stringify({ ok: true, service: "stylepeek-daemon", port: PORT }));
    return;
  }

  if (req.method === "GET" && req.url && req.url.startsWith("/video-file")) {
    try {
      const u = new URL(req.url, `http://127.0.0.1:${PORT}`);
      const rawName = u.searchParams.get("name") || "";
      const safeName = path.basename(rawName);
      if (!safeName || safeName === "." || safeName === "..") {
        res.writeHead(400);
        res.end("Missing file name");
        return;
      }
      const outDir = path.join(os.homedir(), "Downloads", "StylePeek-Videos");
      const filePath = path.join(outDir, safeName);
      if (!fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end("Video not found");
        return;
      }
      const stat = fs.statSync(filePath);
      const total = stat.size;
      const ext = path.extname(safeName).toLowerCase();
      const mime = ext === ".webm" ? "video/webm" : (ext === ".m4a" ? "audio/mp4" : "video/mp4");
      const forceDl = u.searchParams.get("download") === "1";
      const baseHeaders = {
        "Content-Type": mime,
        "Accept-Ranges": "bytes",
        "Access-Control-Allow-Origin": "*"
      };
      if (forceDl) {
        baseHeaders["Content-Disposition"] = `attachment; filename="${safeName.replace(/"/g, "")}"`;
      }
      const range = req.headers.range;
      if (range && !forceDl) {
        const m = /^bytes=(\d+)-(\d*)$/i.exec(range);
        if (m) {
          const start = parseInt(m[1], 10);
          const end = m[2] ? Math.min(parseInt(m[2], 10), total - 1) : total - 1;
          if (start >= 0 && start < total && end >= start) {
            res.writeHead(206, {
              ...baseHeaders,
              "Content-Range": `bytes ${start}-${end}/${total}`,
              "Content-Length": end - start + 1
            });
            fs.createReadStream(filePath, { start, end }).pipe(res);
            return;
          }
        }
      }
      res.writeHead(200, { ...baseHeaders, "Content-Length": total });
      fs.createReadStream(filePath).pipe(res);
    } catch (err) {
      res.writeHead(500);
      res.end(err?.message || "Stream error");
    }
    return;
  }

  if (req.method === "POST" && req.url === "/download-video") {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      try {
        const { pageUrl, directUrl, manifestUrl, title } = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
        const targetUrl = manifestUrl || directUrl || pageUrl;
        if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: "No valid http(s) video URL" }));
          return;
        }
        const reqStartedAt = Date.now() - 1000;
        const outDir = path.join(os.homedir(), "Downloads", "StylePeek-Videos");
        fs.mkdirSync(outDir, { recursive: true });
        const safeTitle = String(title || "video").replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 48) || "video";
        const outTpl = path.join(outDir, `${safeTitle}_%(id)s.%(ext)s`);

        const findFfmpegDir = () => {
          try {
            const localApp = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
            const linksExe = path.join(localApp, "Microsoft", "WinGet", "Links", "ffmpeg.exe");
            if (fs.existsSync(linksExe)) return path.dirname(linksExe);
            const pkgsDir = path.join(localApp, "Microsoft", "WinGet", "Packages");
            if (fs.existsSync(pkgsDir)) {
              for (const pkg of fs.readdirSync(pkgsDir)) {
                if (!pkg.toLowerCase().includes("ffmpeg")) continue;
                const p1 = path.join(pkgsDir, pkg);
                for (const sub of fs.readdirSync(p1)) {
                  const candidate = path.join(p1, sub, "bin", "ffmpeg.exe");
                  if (fs.existsSync(candidate)) return path.dirname(candidate);
                }
              }
            }
            if (fs.existsSync("C:\\ffmpeg\\bin\\ffmpeg.exe")) return "C:\\ffmpeg\\bin";
          } catch {}
          return "";
        };
        const ffmpegDir = findFfmpegDir();

        // Prefer pageUrl for yt-dlp (supports 1,800+ sites: Instagram, TikTok, X, YouTube, Reddit, Vimeo)
        const ytdlpUrl = (pageUrl && /^https?:\/\//i.test(pageUrl)) ? pageUrl : targetUrl;
        const baseArgs = [
          "-m", "yt_dlp",
          "-f", "bv*+ba/b",
          "--merge-output-format", "mp4",
          "--no-playlist",
          "--print", "after_move:filepath",
          ...(ffmpegDir ? ["--ffmpeg-location", ffmpegDir] : []),
          "-o", outTpl,
          ytdlpUrl
        ];

        const runYtDlp = (extraArgs = [], urlOverride = ytdlpUrl) => new Promise((resolve) => {
          const p = spawn("python", [...baseArgs.slice(0, -1), ...extraArgs, urlOverride], {
            cwd: outDir,
            windowsHide: true
          });
          let out = "", err = "";
          p.stdout.on("data", (d) => { out += d.toString("utf8"); });
          p.stderr.on("data", (d) => { err += d.toString("utf8"); });
          p.on("close", (code) => resolve({ code, out, err }));
          p.on("error", (e) => resolve({ code: 1, out: "", err: e.message }));
        });

        const resolveFinalFilename = (stdoutText) => {
          const lines = String(stdoutText || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
          for (let i = lines.length - 1; i >= 0; i--) {
            if (fs.existsSync(lines[i])) return path.basename(lines[i]);
          }
          try {
            const files = fs.readdirSync(outDir)
              .filter((f) => /\.(mp4|webm|mkv|mov)$/i.test(f))
              .map((f) => ({ f, mtime: fs.statSync(path.join(outDir, f)).mtimeMs }))
              .filter((x) => x.mtime >= reqStartedAt)
              .sort((a, b) => b.mtime - a.mtime);
            if (files.length > 0) return files[0].f;
          } catch {}
          return "";
        };

        (async () => {
          let r = await runYtDlp([]);
          // If site requires login (e.g. Instagram / X), retry using Edge browser cookies automatically
          if (r.code !== 0 && /login|cookies|sign in|403|401|private/i.test(r.err)) {
            r = await runYtDlp(["--cookies-from-browser", "edge"]);
          }
          if (r.code === 0) {
            const filename = resolveFinalFilename(r.out);
            const localUrl = filename ? `http://127.0.0.1:${PORT}/video-file?name=${encodeURIComponent(filename)}` : "";
            const relPath = filename ? `./StylePeek-Videos/${filename}` : "";
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({
              ok: true,
              outDir,
              filename,
              relPath,
              localUrl,
              engine: "yt-dlp",
              message: filename ? `Saved ${filename} to Downloads\\StylePeek-Videos` : `Saved MP4 to Downloads\\StylePeek-Videos`
            }));
            return;
          }
          // Fallback: if a direct/manifest URL was sniffed, try yt-dlp directly on that URL
          if (targetUrl !== ytdlpUrl) {
            const r2 = await runYtDlp([], targetUrl);
            if (r2.code === 0) {
              const filename = resolveFinalFilename(r2.out);
              const localUrl = filename ? `http://127.0.0.1:${PORT}/video-file?name=${encodeURIComponent(filename)}` : "";
              const relPath = filename ? `./StylePeek-Videos/${filename}` : "";
              res.writeHead(200, { "Content-Type": "application/json" });
              res.end(JSON.stringify({
                ok: true,
                outDir,
                filename,
                relPath,
                localUrl,
                engine: "yt-dlp-direct",
                message: filename ? `Saved ${filename} to Downloads\\StylePeek-Videos` : `Saved MP4 to Downloads\\StylePeek-Videos`
              }));
              return;
            }
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: false, error: (r2.err || r.err || "yt-dlp failed").slice(0, 220) }));
            return;
          }
          res.writeHead(500, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: (r.err || "yt-dlp failed").slice(0, 220) }));
        })();
      } catch (err) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }

  if (req.method === "POST" && req.url === "/curator-brick") {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      try {
        const { filename, html, count } = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
        if (!filename || typeof html !== "string") {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: "Missing filename or html" }));
          return;
        }
        const safeName = path.basename(String(filename)).replace(/[^a-zA-Z0-9._-]/g, "_");
        const outDir = path.join(os.homedir(), "Downloads", "StylePeek-Curated");
        fs.mkdirSync(outDir, { recursive: true });
        const filePath = path.join(outDir, safeName.endsWith(".html") ? safeName : `${safeName}.html`);
        fs.writeFileSync(filePath, html, "utf8");
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, filePath, count: Number(count) || 0 }));
      } catch (err) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }

  if (req.method === "POST" && req.url === "/android-build-cancel") {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      try {
        const { packageId } = JSON.parse(body || "{}");
        let killed = 0;
        if (packageId && activeAndroidBuilds.has(packageId)) {
          if (killAndroidBuildEntry(activeAndroidBuilds.get(packageId))) killed++;
          activeAndroidBuilds.delete(packageId);
        } else {
          for (const [pkg, entry] of activeAndroidBuilds.entries()) {
            if (killAndroidBuildEntry(entry)) killed++;
            activeAndroidBuilds.delete(pkg);
          }
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, killed }));
      } catch (err) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }

  if (req.method === "POST" && req.url === "/android-build") {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      try {
        const bodyStr = Buffer.concat(chunks).toString("utf8");
        const { packageId, appName, files } = JSON.parse(bodyStr || "{}");
        if (!packageId || !Array.isArray(files) || files.length === 0) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: "Missing packageId or files" }));
          return;
        }
        const buildDir = getCachedBuildDir(packageId);
        fs.mkdirSync(buildDir, { recursive: true });

        // Sync updated project files into the persistent cached workspace (preserving .gradle & app/build for fast incremental builds!)
        for (const f of files) {
          if (!f || !f.path) continue;
          const cleanRel = f.path.replace(/\\/g, "/").replace(/^\/+/, "");
          if (cleanRel.includes("..")) continue;
          const dest = path.join(buildDir, cleanRel);
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          const buf = Buffer.from(f.base64 || "", "base64");
          // Only overwrite if content actually changed so Gradle incremental UP-TO-DATE checks stay hot!
          let unchanged = false;
          try {
            if (fs.existsSync(dest)) {
              const prev = fs.readFileSync(dest);
              if (prev.length === buf.length && prev.equals(buf)) unchanged = true;
            }
          } catch {}
          if (!unchanged) fs.writeFileSync(dest, buf);
        }

        const statusPath = path.join(buildDir, "build_status.json");
        const logPath = path.join(buildDir, "build.log");
        const writeStatus = (state, percent, message) => {
          try {
            fs.writeFileSync(
              statusPath,
              JSON.stringify({ state, percent, message, updatedAt: Date.now() }),
              "utf8"
            );
          } catch {}
        };
        writeStatus("building", 38, `Starting cached Android build for ${appName || packageId}...`);
        try { fs.writeFileSync(logPath, `=== StylePeek Build Log (${appName || packageId}) ===\r\n`, "utf8"); } catch {}

        const ps1Path = path.join(buildDir, "install_to_phone.ps1");
        if (process.platform === "win32") {
          // Kill any previous build for this package before spawning a fresh PowerShell/Gradle tree
          if (activeAndroidBuilds.has(packageId)) {
            killAndroidBuildEntry(activeAndroidBuilds.get(packageId), "Replaced by new build");
            activeAndroidBuilds.delete(packageId);
          }

          // Run install_to_phone.ps1 directly and stream live stdout/stderr into build.log + build_status.json
          // so the website progress bar ALWAYS moves and NEVER gets stuck silently!
          const proc = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps1Path], {
            cwd: buildDir,
            windowsHide: true
          });
          activeAndroidBuilds.set(packageId, { proc, pid: proc.pid, statusPath });

          let curPct = 40;
          let lastErrorLine = "";
          let finished = false;
          const handleChunk = (chunk, isErr) => {
            const text = chunk.toString("utf8");
            try { fs.appendFileSync(logPath, text, "utf8"); } catch {}
            if (finished) return;
            const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
            for (const line of lines) {
              if (isErr && !/Picked up _JAVA_OPTIONS|Generating 2,048|Storing /i.test(line)) {
                lastErrorLine = line.slice(0, 140);
              }
              if (isErr) continue;
              if (/^> Task :app:/i.test(line)) {
                curPct = Math.min(72, curPct + 2);
                writeStatus("building", curPct, `Gradle ${line.replace(/^> Task\s+/i, "")}...`);
              } else if (/Waiting for your phone|wait-for-device/i.test(line)) {
                curPct = 76;
                writeStatus("waiting_for_device", 76, "APK built! Plug in your phone via USB to install automatically...");
              } else if (/Performing Streamed Install|Installing APK/i.test(line)) {
                curPct = 90;
                writeStatus("installing", 90, "Phone detected! Installing APK onto your phone...");
              } else if (/Installed and launched/i.test(line)) {
                curPct = 100;
                finished = true;
                writeStatus("done", 100, line);
              }
            }
          };

          proc.stdout.on("data", (d) => handleChunk(d, false));
          proc.stderr.on("data", (d) => handleChunk(d, true));
          proc.on("error", (err) => {
            finished = true;
            if (activeAndroidBuilds.get(packageId)?.pid === proc.pid) activeAndroidBuilds.delete(packageId);
            writeStatus("error", 100, `Failed to start PowerShell: ${err.message}`);
          });
          proc.on("close", (code) => {
            finished = true;
            const tracked = activeAndroidBuilds.get(packageId);
            const wasCancelled = !tracked || tracked.pid !== proc.pid;
            if (tracked && tracked.pid === proc.pid) activeAndroidBuilds.delete(packageId);
            if (wasCancelled) return;
            if (code === 0) {
              writeStatus("done", 100, `Installed and launched ${appName || packageId} on your phone!`);
            } else {
              writeStatus("error", 100, `Build failed (exit ${code}): ${lastErrorLine || "See build.log"}`);
            }
          });
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, buildDir, logPath, packageId }));
      } catch (err) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }

  if (req.method === "POST" && req.url === "/locate-project") {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      try {
        const { cwd, url } = JSON.parse(body || "{}");
        let startDir = cwd && fs.existsSync(cwd) ? path.resolve(cwd) : resolveDirFromRunningServersOrUrl(url);
        if (!startDir || !fs.existsSync(startDir)) {
          res.writeHead(404, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: "Could not locate local project folder for this tab. Open a file:// or localhost dev server page." }));
          return;
        }
        const { gitRoot, foundGit } = findGitRoot(startDir);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, startDir, gitRoot, foundGit }));
      } catch (err) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }

  if (req.method === "POST" && req.url === "/obfuscate-project") {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", async () => {
      try {
        const { cwd, url, preset = "balanced", openFolder = true } = JSON.parse(body || "{}");
        let startDir = cwd && fs.existsSync(cwd) ? path.resolve(cwd) : resolveDirFromRunningServersOrUrl(url);
        if (!startDir || !fs.existsSync(startDir)) {
          res.writeHead(404, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: "Could not locate local project folder for this tab. Open a file:// or StylePeek localhost dev server page first." }));
          return;
        }
        const { gitRoot, foundGit } = findGitRoot(startDir);
        const parentDir = path.dirname(gitRoot);
        const folderName = path.basename(gitRoot);
        const outputDir = path.join(parentDir, `${folderName}-obfuscated`);
        const obfScript = path.join(DAEMON_DIR, "obfuscate_site.mjs");

        if (!fs.existsSync(obfScript)) {
          res.writeHead(500, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: `Missing obfuscator script: ${obfScript}` }));
          return;
        }

        const safePreset = ["fast", "balanced", "max"].includes(String(preset)) ? String(preset) : "balanced";
        const result = await runCommandAsync(
          process.execPath,
          [obfScript, gitRoot, outputDir, `--preset=${safePreset}`],
          parentDir,
          240000
        );

        if (result.code !== 0) {
          res.writeHead(500, { "Content-Type": "application/json" });
          res.end(JSON.stringify({
            ok: false,
            error: (result.err || result.out || "Obfuscation failed").trim().slice(-320)
          }));
          return;
        }

        if (openFolder && process.platform === "win32") {
          try {
            const exp = spawn("explorer.exe", [outputDir], { detached: true, stdio: "ignore", windowsHide: true });
            exp.unref();
          } catch {}
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          ok: true,
          foundGit,
          sourceDir: gitRoot,
          outputDir,
          preset: safePreset,
          log: (result.out || "").trim().slice(-400)
        }));
      } catch (err) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }

  if (req.method === "POST" && req.url === "/match-notif-schema") {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      try {
        const scriptPath = path.join(DAEMON_DIR, "sp_valentine_match.py");
        if (!fs.existsSync(scriptPath)) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: "sp_valentine_match.py not found" }));
          return;
        }
        const child = spawn("python", [scriptPath], { cwd: DAEMON_DIR, windowsHide: true });
        let out = "";
        let errOut = "";
        child.stdout.on("data", (d) => { out += d.toString(); });
        child.stderr.on("data", (d) => { errOut += d.toString(); });
        child.on("error", (err) => {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: err.message }));
        });
        child.on("close", () => {
          try {
            const parsed = JSON.parse(out.trim() || "{}");
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify(parsed));
          } catch {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: false, error: errOut.trim() || out.trim() || "Valentine parse error" }));
          }
        });
        child.stdin.write(body || "{}");
        child.stdin.end();
      } catch (err) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }

  if (req.method === "POST" && req.url === "/detect") {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      try {
        const { cwd } = JSON.parse(body || "{}");
        if (!cwd || !fs.existsSync(cwd)) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, isStatic: true }));
          return;
        }
        const info = autoDetectDirectoryServer(path.resolve(cwd), true);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, ...info }));
      } catch (err) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }

  if (req.method === "POST" && req.url === "/launch") {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", async () => {
      try {
        const parsed = JSON.parse(body || "{}");
        let targetDir = parsed.cwd && fs.existsSync(parsed.cwd) ? path.resolve(parsed.cwd) : DEFAULT_CWD;
        let detected = null;
        if (parsed.autoDetect || !parsed.command) {
          detected = autoDetectDirectoryServer(targetDir, true);
          if (detected.projectDir) targetDir = detected.projectDir;
        }

        let bin = detected?.bin || "";
        let args = detected?.args ? [...detected.args] : [];
        let port = Number(detected?.port || parsed.port) || 8080;
        let framework = detected?.framework || parsed.framework || "Live Server";
        const isStatic = detected ? Boolean(detected.isStatic) : false;
        const portStyle = detected?.portStyle || "env";

        if (!bin && parsed.command) {
          const parts = String(parsed.command).trim().split(/\s+/);
          bin = parts[0] || "";
          args = parts.slice(1);
        }

        if (!isSafeCommand(bin, args)) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: `Command not allowlisted: ${bin} ${args.join(" ")}` }));
          return;
        }

        // Project hostname slug ALWAYS comes from the project root folder, NEVER from an inner page filename
        const rawSlug = path.basename(targetDir) || "site";
        const hostSlug = rawSlug.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32).replace(/-+$/g, "") || "site";
        // Only append entryFile for pure static HTML sites; dynamic apps (FastAPI, Next.js, Vite, Django) open at "/"
        const entryPath = (isStatic && parsed.entryFile && /\.html?$/i.test(parsed.entryFile))
          ? `/${encodeURIComponent(parsed.entryFile)}`
          : "";

        const dirKey = targetDir.toLowerCase();
        const existing = runningServers.get(dirKey);
        if (existing && (await isPortOpen(existing.port, "127.0.0.1", 300))) {
          const openUrl = `http://${hostSlug}.localhost:${existing.port}${entryPath}`;
          if (!parsed.noBrowserOpen) openBrowser(openUrl);
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({
            ok: true,
            reused: true,
            command: existing.command,
            framework: existing.framework,
            cwd: targetDir,
            port: existing.port,
            url: openUrl
          }));
          return;
        }

        // If preferred port is already occupied by another process, pick a free port and override
        if (await isPortOpen(port, "127.0.0.1", 250)) {
          const freePort = await findFreePort(port + 1);
          if (freePort !== port) {
            port = freePort;
            args = applyPortOverride(bin, args, portStyle, port);
          }
        }

        // Auto-install Node dependencies if node_modules is missing (e.g. freshly cloned repo)
        if (detected?.needsInstall && detected.installBin) {
          const installRes = await runCommandAsync(detected.installBin, detected.installArgs || ["install"], targetDir, 180000);
          if (installRes.code !== 0) {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({
              ok: false,
              error: `Dependency install failed (${detected.installBin} install): ${(installRes.err || installRes.out).trim().slice(-300)}`
            }));
            return;
          }
        }

        const commandStr = `${path.basename(bin)} ${args.join(" ")}`.trim();
        const useShell = process.platform === "win32" && /^(pnpm|npm|npx|rails)$/i.test(path.basename(bin));
        const childEnv = { ...process.env, PORT: String(port) };
        const child = spawn(bin, args, {
          cwd: targetDir,
          env: childEnv,
          shell: useShell,
          windowsHide: true,
          detached: false,
          stdio: ["ignore", "pipe", "pipe"]
        });

        let logBuf = "";
        let exited = false;
        let exitCode = null;
        let detectedLivePort = port;
        const captureOutput = (chunk) => {
          const text = chunk.toString("utf8");
          logBuf = (logBuf + text).slice(-6000);
          const m = /https?:\/\/(?:127\.0\.0\.1|localhost|0\.0\.0\.0|\[::1\]):(\d{2,5})/i.exec(text);
          if (m) {
            const p = Number(m[1]);
            if (p >= 1024 && p <= 65535) detectedLivePort = p;
          }
        };
        child.stdout?.on("data", captureOutput);
        child.stderr?.on("data", captureOutput);
        child.on("error", (err) => {
          exited = true;
          exitCode = 1;
          logBuf += `\nSpawn error: ${err.message}`;
        });
        child.on("exit", (code) => {
          exited = true;
          exitCode = code;
          const curEntry = runningServers.get(dirKey);
          if (curEntry && curEntry.pid === child.pid) runningServers.delete(dirKey);
        });

        // Poll until server actually accepts TCP connections (up to 35s) or fail fast if process crashes
        let ready = false;
        const deadline = Date.now() + 35000;
        while (Date.now() < deadline) {
          if (exited) break;
          if (await isPortOpen(detectedLivePort, "127.0.0.1", 250)) {
            ready = true;
            break;
          }
          if (detectedLivePort !== port && (await isPortOpen(port, "127.0.0.1", 250))) {
            detectedLivePort = port;
            ready = true;
            break;
          }
          await new Promise((r) => setTimeout(r, 250));
        }

        if (!ready) {
          const errMsg = exited
            ? `Server exited (code ${exitCode}): ${logBuf.trim().slice(-320) || commandStr}`
            : `Server did not bind port ${detectedLivePort} within 35s: ${logBuf.trim().slice(-320) || commandStr}`;
          res.writeHead(500, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: errMsg, command: commandStr, framework, cwd: targetDir }));
          return;
        }

        runningServers.set(dirKey, {
          pid: child.pid,
          child,
          port: detectedLivePort,
          command: commandStr,
          framework,
          cwd: targetDir
        });

        const openUrl = `http://${hostSlug}.localhost:${detectedLivePort}${entryPath}`;
        if (!parsed.noBrowserOpen) {
          openBrowser(openUrl);
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          ok: true,
          command: commandStr,
          framework,
          cwd: targetDir,
          port: detectedLivePort,
          pid: child.pid,
          url: openUrl
        }));
      } catch (err) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }

  if (req.method === "POST" && req.url === "/stop-server") {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      try {
        const { cwd } = JSON.parse(body || "{}");
        const key = cwd ? path.resolve(cwd).toLowerCase() : "";
        const entry = key ? runningServers.get(key) : null;
        if (entry?.pid) {
          if (process.platform === "win32") {
            spawn("taskkill", ["/PID", String(entry.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
          } else {
            try { process.kill(entry.pid); } catch {}
          }
          runningServers.delete(key);
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, stopped: entry.cwd, pid: entry.pid }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, stopped: null }));
      } catch (err) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }

  if (req.method === "POST" && req.url === "/ad-purge-mirror") {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", async () => {
      try {
        const parsed = JSON.parse(body || "{}");
        const result = await startOrReuseAdPurgeMirror(parsed.url || "");
        if (parsed.openBrowser) {
          openBrowser(result.url);
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, url: result.url, port: result.port }));
      } catch (err) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: err?.message || String(err) }));
      }
    });
    return;
  }

  res.writeHead(404);
  res.end("Not found");
});

const activeMirrors = new Map();
let nextMirrorPort = 8810;

const MIRROR_AD_HOST_RE = /(googlesyndication|doubleclick|adservice\.google|adnxs|taboola|outbrain|criteo|popads|popcash|propellerads|adsterra|mgid|revcontent|getadmiral|antiadblocksystems|pagead|adsbygoogle|securepubads)/i;
const MIRROR_AD_PATH_RE = /(\/pagead\/|\/adsbygoogle|doubleclick\.net|popads\.net|adsterra\.com)/i;

function purgeMirrorHtml(html, targetOrigin, mirrorOrigin) {
  let out = String(html || "");
  out = out.replace(/<meta[^>]+http-equiv=["']?Content-Security-Policy["']?[^>]*>/gi, "");
  out = out.replace(/<script\b[^>]*\bsrc=["'][^"']*(googlesyndication|doubleclick|adservice\.google|adnxs|taboola|outbrain|criteo|popads|popcash|propellerads|adsterra|mgid|revcontent|getadmiral|antiadblocksystems|pagead|adsbygoogle|securepubads)[^"']*["'][^>]*>[\s\S]*?<\/script>/gi, "");
  out = out.replace(/<ins\b[^>]*class=["'][^"']*adsbygoogle[^"']*["'][^>]*>[\s\S]*?<\/ins>/gi, "");
  out = out.replace(/<amp-ad\b[^>]*>[\s\S]*?<\/amp-ad>/gi, "");
  out = out.replace(/<iframe\b[^>]*\bsrc=["'][^"']*(googlesyndication|doubleclick|adservice\.google|adnxs|taboola|outbrain|criteo|popads|popcash|propellerads|adsterra|mgid|revcontent)[^"']*["'][^>]*>[\s\S]*?<\/iframe>/gi, "");
  if (targetOrigin && mirrorOrigin) {
    const escaped = targetOrigin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`((?:href|src|action)=["'])${escaped}`, "gi"), `$1${mirrorOrigin}`);
  }
  const purgeStyle = `<style id="sp-mirror-purge">:is(ins.adsbygoogle,amp-ad,[id^="div-gpt-ad"],[id^="__clb-"]):not(:has(video[data-sp-protected-video="1"])){position:absolute!important;left:-99999px!important;top:-99999px!important;opacity:0!important;pointer-events:none!important;clip-path:inset(100%)!important;z-index:-2147483647!important;}</style>`;
  if (/<head[^>]*>/i.test(out)) {
    out = out.replace(/<head[^>]*>/i, `$&\n${purgeStyle}`);
  } else {
    out = `${purgeStyle}\n${out}`;
  }
  return out;
}

function bindMirrorServer(mirrorServer, port) {
  return new Promise((resolve, reject) => {
    const onErr = (err) => {
      mirrorServer.removeListener("listening", onListen);
      reject(err);
    };
    const onListen = () => {
      mirrorServer.removeListener("error", onErr);
      resolve(port);
    };
    mirrorServer.once("error", onErr);
    mirrorServer.once("listening", onListen);
    mirrorServer.listen(port, "127.0.0.1");
  });
}

async function startOrReuseAdPurgeMirror(rawUrl) {
  const u = new URL(rawUrl);
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error("Only http:// or https:// URLs can be mirrored.");
  }
  const targetOrigin = u.origin;
  const entryPath = `${u.pathname || "/"}${u.search || ""}`;
  if (activeMirrors.has(targetOrigin)) {
    const m = activeMirrors.get(targetOrigin);
    return { url: `http://${m.hostSlug}.localhost:${m.port}${entryPath}`, port: m.port };
  }

  const hostPart = u.hostname.replace(/^www\./i, "").split(".")[0] || "site";
  const hostSlug = hostPart.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32).replace(/-+$/g, "") || "site";

  let boundPort = nextMirrorPort++;
  let mirrorOrigin = `http://${hostSlug}.localhost:${boundPort}`;

  const mirrorServer = http.createServer(async (mreq, mres) => {
    try {
      const reqUrl = mreq.url || "/";
      const upstreamUrl = `${targetOrigin}${reqUrl.startsWith("/") ? reqUrl : "/" + reqUrl}`;
      if (MIRROR_AD_PATH_RE.test(upstreamUrl) || MIRROR_AD_HOST_RE.test(reqUrl)) {
        mres.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8", "Access-Control-Allow-Origin": "*" });
        mres.end("/* StylePeek Ad-Purge Mirror Inert Stub */");
        return;
      }
      const upstream = await fetch(upstreamUrl, {
        method: mreq.method === "HEAD" ? "HEAD" : "GET",
        redirect: "follow",
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
          "Accept": mreq.headers["accept"] || "*/*",
          "Accept-Language": "en-US,en;q=0.9"
        }
      });
      const ct = upstream.headers.get("content-type") || "application/octet-stream";
      if (mreq.method === "HEAD") {
        mres.writeHead(upstream.status, { "Content-Type": ct, "Access-Control-Allow-Origin": "*" });
        mres.end();
        return;
      }
      if (ct.toLowerCase().includes("text/html")) {
        const html = await upstream.text();
        const cleaned = purgeMirrorHtml(html, targetOrigin, mirrorOrigin);
        mres.writeHead(upstream.status, { "Content-Type": "text/html; charset=utf-8", "Access-Control-Allow-Origin": "*" });
        mres.end(cleaned);
        return;
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      mres.writeHead(upstream.status, { "Content-Type": ct, "Access-Control-Allow-Origin": "*" });
      mres.end(buf);
    } catch (err) {
      mres.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
      mres.end(`Mirror fetch failed: ${err?.message || err}`);
    }
  });

  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      await bindMirrorServer(mirrorServer, boundPort);
      mirrorOrigin = `http://${hostSlug}.localhost:${boundPort}`;
      break;
    } catch (err) {
      if (err?.code === "EADDRINUSE") {
        boundPort = nextMirrorPort++;
        continue;
      }
      throw err;
    }
  }

  activeMirrors.set(targetOrigin, { port: boundPort, hostSlug, server: mirrorServer });
  return { url: `http://${hostSlug}.localhost:${boundPort}${entryPath}`, port: boundPort };
}

server.on("error", (err) => {
  if (err && err.code === "EADDRINUSE") {
    process.exit(0);
  }
  throw err;
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`StylePeek Dev Server Bridge listening on http://127.0.0.1:${PORT} (cwd: ${DEFAULT_CWD})`);
});
