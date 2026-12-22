/**
 * StylePeek Local Dev Server Loopback Daemon (Zero dependencies)
 * Usage: node tools/sp_local_daemon.mjs [projectDir]
 * Listens strictly on 127.0.0.1:47821 and launches detected Node/Python/PHP dev servers.
 */
import http from "node:http";
import { spawn, execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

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

function autoDetectDirectoryServer(startDir, walkParents = true) {
  let cur = startDir;
  const maxDepth = walkParents ? 2 : 0;
  for (let depth = 0; depth <= maxDepth; depth++) {
    const has = (f) => fs.existsSync(path.join(cur, f));
    if (has("package.json")) {
      try {
        const pkg = JSON.parse(fs.readFileSync(path.join(cur, "package.json"), "utf8"));
        const scripts = pkg.scripts || {};
        const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
        const port = deps.vite ? 5173 : deps.astro ? 4321 : 3000;
        if (scripts.dev) return { isStatic: false, projectDir: cur, command: "pnpm dev", port, framework: "Node.js (pnpm dev)" };
        if (scripts.start) return { isStatic: false, projectDir: cur, command: "pnpm start", port, framework: "Node.js (pnpm start)" };
      } catch {}
    }
    if (has("manage.py")) return { isStatic: false, projectDir: cur, command: "python manage.py runserver", port: 8000, framework: "Django" };
    if (has("main.py") && (has("requirements.txt") || has("pyproject.toml"))) {
      return { isStatic: false, projectDir: cur, command: "uvicorn main:app --reload", port: 8000, framework: "FastAPI / Python" };
    }
    if (has("app.py")) return { isStatic: false, projectDir: cur, command: "python app.py", port: 5000, framework: "Python App" };
    if (has("index.php")) return { isStatic: false, projectDir: cur, command: "php -S 127.0.0.1:8080", port: 8080, framework: "PHP" };
    if (has("docker-compose.yml") || has("docker-compose.yaml") || has("compose.yaml")) {
      return { isStatic: false, projectDir: cur, command: "docker compose up", port: 3000, framework: "Docker Compose" };
    }
    const parent = path.dirname(cur);
    if (!parent || parent === cur) break;
    cur = parent;
  }
  return { isStatic: true, projectDir: startDir, command: "python -m http.server 8080", port: 8080, framework: "Static Live Server" };
}

function openBrowser(url) {
  const cmd = process.platform === "win32" ? "cmd" : process.platform === "darwin" ? "open" : "xdg-open";
  const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];
  try {
    spawn(cmd, args, { detached: true, stdio: "ignore" }).unref();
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
      const statusPath = path.join(getCachedBuildDir(pkg), "build_status.json");
      if (!fs.existsSync(statusPath)) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, state: "idle", percent: 0, message: "" }));
        return;
      }
      const raw = fs.readFileSync(statusPath, "utf8").replace(/^\uFEFF/, "");
      const parsed = JSON.parse(raw);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, ...parsed }));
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
          // Run install_to_phone.ps1 directly and stream live stdout/stderr into build.log + build_status.json
          // so the website progress bar ALWAYS moves and NEVER gets stuck silently!
          const proc = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps1Path], {
            cwd: buildDir,
            windowsHide: true
          });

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
            writeStatus("error", 100, `Failed to start PowerShell: ${err.message}`);
          });
          proc.on("close", (code) => {
            finished = true;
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
    req.on("end", () => {
      try {
        const parsed = JSON.parse(body || "{}");
        let targetDir = parsed.cwd && fs.existsSync(parsed.cwd) ? path.resolve(parsed.cwd) : DEFAULT_CWD;
        let command = parsed.command;
        let port = parsed.port || 8080;
        let framework = parsed.framework || "";
        if (parsed.autoDetect || !command) {
          const detected = autoDetectDirectoryServer(targetDir, true);
          command = detected.command;
          port = detected.port;
          framework = detected.framework;
          if (detected.projectDir) targetDir = detected.projectDir;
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
        const rawSlug = (parsed.entryFile ? parsed.entryFile.replace(/\.[^.]+$/, "") : path.basename(targetDir)) || "site";
        const hostSlug = rawSlug.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "site";
        const openUrl = `http://${hostSlug}.localhost:${Number(port) || 8080}${entryPath}`;
        if (!parsed.noBrowserOpen) {
          setTimeout(() => openBrowser(openUrl), 1600);
        }

        // Brief wait so the spawned server binds its port before Chrome opens the tab
        setTimeout(() => {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, command, framework, cwd: targetDir, url: openUrl }));
        }, 900);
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
  const hostSlug = hostPart.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "site";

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
