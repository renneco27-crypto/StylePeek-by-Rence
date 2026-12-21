/**
 * StylePeek Local Dev Server Loopback Daemon (Zero dependencies)
 * Usage: node tools/sp_local_daemon.mjs [projectDir]
 * Listens strictly on 127.0.0.1:47821 and launches detected Node/Python/PHP dev servers.
 */
import http from "node:http";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const PORT = 47821;
const DEFAULT_CWD = path.resolve(process.argv[2] || process.cwd());

const ALLOWED_COMMANDS = new Set([
  "pnpm dev",
  "pnpm start",
  "streamlit run app.py",
  "python app.py",
  "uvicorn main:app --reload",
  "python manage.py runserver",
  "flask run --reload",
  "php -S 127.0.0.1:8080",
  "python -m http.server 8080",
  "docker compose up"
]);

function autoDetectDirectoryServer(targetDir) {
  const has = (f) => fs.existsSync(path.join(targetDir, f));
  if (has("package.json")) {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(targetDir, "package.json"), "utf8"));
      const scripts = pkg.scripts || {};
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
      const port = deps.vite ? 5173 : deps.astro ? 4321 : 3000;
      if (scripts.dev) return { command: "pnpm dev", port, framework: "Node.js (pnpm dev)" };
      if (scripts.start) return { command: "pnpm start", port, framework: "Node.js (pnpm start)" };
    } catch {}
  }
  if (has("manage.py")) return { command: "python manage.py runserver", port: 8000, framework: "Django" };
  if (has("main.py") && (has("requirements.txt") || has("pyproject.toml"))) {
    return { command: "uvicorn main:app --reload", port: 8000, framework: "FastAPI / Python" };
  }
  if (has("app.py")) return { command: "python app.py", port: 5000, framework: "Python App" };
  if (has("index.php")) return { command: "php -S 127.0.0.1:8080", port: 8080, framework: "PHP" };
  if (has("docker-compose.yml") || has("docker-compose.yaml") || has("compose.yaml")) {
    return { command: "docker compose up", port: 3000, framework: "Docker Compose" };
  }
  return { command: "python -m http.server 8080", port: 8080, framework: "Static Live Server" };
}

function openBrowser(url) {
  const cmd = process.platform === "win32" ? "cmd" : process.platform === "darwin" ? "open" : "xdg-open";
  const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];
  try {
    spawn(cmd, args, { detached: true, stdio: "ignore" }).unref();
  } catch {}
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
    res.end(JSON.stringify({ ok: true, cwd: DEFAULT_CWD }));
    return;
  }

  if (req.method === "POST" && req.url === "/launch") {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      try {
        const parsed = JSON.parse(body || "{}");
        const targetDir = parsed.cwd && fs.existsSync(parsed.cwd) ? path.resolve(parsed.cwd) : DEFAULT_CWD;
        let command = parsed.command;
        let port = parsed.port || 8080;
        let framework = parsed.framework || "";
        if (parsed.autoDetect || !command) {
          const detected = autoDetectDirectoryServer(targetDir);
          command = detected.command;
          port = detected.port;
          framework = detected.framework;
        }
        if (!ALLOWED_COMMANDS.has(command)) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: `Command not allowlisted: ${command}` }));
          return;
        }
        const [bin, ...args] = command.split(" ");
        const child = spawn(bin, args, {
          cwd: targetDir,
          shell: process.platform === "win32",
          detached: true,
          stdio: "ignore"
        });
        child.unref();

        const entryPath = parsed.entryFile ? `/${encodeURIComponent(parsed.entryFile)}` : "";
        const openUrl = `http://127.0.0.1:${Number(port) || 8080}${entryPath}`;
        setTimeout(() => openBrowser(openUrl), 1600);

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, command, framework, cwd: targetDir, url: openUrl }));
      } catch (err) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }

  res.writeHead(404);
  res.end("Not found");
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`StylePeek Dev Server Bridge listening on http://127.0.0.1:${PORT} (cwd: ${DEFAULT_CWD})`);
});
