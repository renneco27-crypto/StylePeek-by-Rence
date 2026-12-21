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
  "php -S 127.0.0.1:8080"
]);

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
        const { command, port = 5173, cwd } = JSON.parse(body || "{}");
        if (!ALLOWED_COMMANDS.has(command)) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: `Command not allowlisted: ${command}` }));
          return;
        }
        const targetDir = cwd && fs.existsSync(cwd) ? path.resolve(cwd) : DEFAULT_CWD;
        const [bin, ...args] = command.split(" ");
        const child = spawn(bin, args, {
          cwd: targetDir,
          shell: process.platform === "win32",
          detached: true,
          stdio: "ignore"
        });
        child.unref();

        const openUrl = `http://127.0.0.1:${Number(port) || 5173}`;
        setTimeout(() => openBrowser(openUrl), 1800);

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, command, cwd: targetDir, url: openUrl }));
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
