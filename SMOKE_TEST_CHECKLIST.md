# StylePeek-by-Rence — Smoke Test Checklist (Last 5 Hours)

> Reload the extension in `edge://extensions` (or `chrome://extensions`) before testing.

## 0. How Creating an Android App Works in StylePeek
1. Open the website you want to turn into an app (e.g., `https://example.com` or your local dev server).
2. Click the **StylePeek** extension icon → **Export** tab → **More Export Tools** → **Create Offline Android App**.
3. A dedicated **Local Android App Studio** tab (`android-studio.html`) opens with:
   - **Left sidebar**: App config (Overview, Branding & Icon, Interface, Links & Permissions, Web Overrides, Free Native Plugins, Build & ADB Deploy, SQL & `.env` Security).
   - **Center pane**: Settings (automatically pulls the page's title, URL, and favicon as the app launcher icon).
   - **Right pane**: Live responsive phone simulator (iPhone 16 Pro, Pixel 9, Samsung S24, iPhone SE, iPad Mini, or Custom `W×H`, Rotate, Dark Frame).
4. In **Build & ADB Deploy**, pick **Wired USB** or **Wireless ADB (`IP:PORT` + optional pairing code)**.
5. Click **Build & Download Android Project + 1-Click Phone Installer (.ZIP)**.
6. Unzip the downloaded `.zip` and double-click **`install_to_phone.bat`** (requires Android Studio/Gradle + `adb` in PATH or `%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe`). It builds `app-debug.apk`, connects to your phone, installs with `adb install -r`, and launches your app.

---

## 1. Undo & Selection Badge Fixes
- [ ] **Delete + Undo (`Ctrl+Z`)**: Select any element → press `D`, `Delete`, or `Backspace` → element disappears. Press `Ctrl+Z` → element returns.
- [ ] **Delete Persists Across Refresh + Undo**: Delete an element → refresh the page → confirm it stays deleted → press `Ctrl+Z` → confirm it is restored.
- [ ] **Smart Cut Undo**: Click **Cut** on the selection badge → trace a cut → press `Ctrl+Z` → confirm the cutout & SVG mask are undone.
- [ ] **Style Drawer Undo**: Change an element's text/fill/border color in the Style drawer → press `Ctrl+Z` → confirm styles revert.
- [ ] **Image URL Swap Undo**: Open **Code** on an `<img>` → change URL → press `Ctrl+Z` → confirm previous `src` restores.
- [ ] **Insert Element Undo**: Add text or drop an image → press `Ctrl+Z` → confirm inserted node is removed.
- [ ] **Selection Badge Viewport Clamp**: Select elements near the **top**, **bottom**, **left**, and **right** edges of the screen → confirm `#sp-select-badge` never clips outside the viewport.

---

## 2. Local Android App Studio (Free Median.co Alternative)
- [ ] **Open Studio**: Popup → **Export** → **More Export Tools** → **Create Offline Android App** opens `android-studio.html` in a new tab.
- [ ] **Auto Favicon Hydration**: Confirm your tab's favicon appears in the top-left sidebar and **Branding & Icon** preview.
- [ ] **Phone Simulator Presets**: Switch between iPhone 16 Pro, Pixel 9, Samsung S24, iPhone SE, iPad Mini, and **Custom Width × Height**.
- [ ] **Rotate & Theme Toggles**: Click **Rotate** (Portrait ↔ Landscape) and **Dark** frame toggle.
- [ ] **Safe Areas & Scrollbar Toggles**: Toggle **Safe Area Insets** / **Hide All Scrollbars** / **Fullscreen** and verify the status/nav bar and caption update live.
- [ ] **Free Native Plugins**: Toggle Firebase Cloud Messaging / Analytics / OneSignal / Haptics / Biometric / QR / Share / Offline Cache and upload/paste a `google-services.json`.
- [ ] **Export Wired USB `.ZIP`**: Build in **Wired USB** mode → unzip → verify `android/app/src/main/res/mipmap-*/ic_launcher.png`, `MainActivity.java` (with `setVerticalScrollBarEnabled(false)` & `WindowInsetsCompat`), `stylepeek-app-config.json`, and `install_to_phone.bat`.
- [ ] **Export Wireless ADB `.ZIP`**: Switch to **Wireless ADB**, enter `IP:PORT` (+ optional pairing code), build → verify `install_to_phone.ps1` contains `adb connect` (and `adb pair` if entered).
- [ ] **Offline Bundle Mode**: Change **App Packaging Mode** to **Offline Bundled Snapshot** → build → verify `android/app/src/main/assets/public/index.html` contains the captured page.

---

## 3. SQL Schema & `.env` Security Tools (inside Android Studio → `SQL & .env Security`)
- [ ] **SQL Boolean Generator**: Paste or load a `.sql` file with `CREATE TABLE ... (..., is_admin boolean, ...)` → click **Generate Boolean & Notify Queries** → verify `TRUE`/`FALSE`/toggle/select queries + `app_notifications` table are generated.
- [ ] **Download `.sql`**: Click **Download .sql** → confirm `stylepeek_admin_boolean_queries.sql` downloads.
- [ ] **`.env` / `env.js` Text Scan**: Paste a fake secret pattern (e.g., `AIza...` or `sk-...`) → click **Run Security & Cloudflare Audit** → verify `[CRITICAL]` warning + Cloudflare Turnstile/WAF checklist appear.
- [ ] **Project Folder `.env` Scan**: Click **Scan Project Folder** → pick a local project folder → confirm `.env` file paths and client-side `env.js` warnings are listed.

---

## 4. Designer & Dev Toolkit (Popup → `Export` → `Designer & Dev Toolkit`)
- [ ] **Auto-Detect Runtime Toast**: Open a Vite / Next.js / Astro / Flask / FastAPI / PHP page → confirm bottom-right toast appears with **Run Dev Server**. Open a pure static HTML page → confirm **no** toast appears.
- [ ] **Local Dev Server Daemon**: Run `node tools/sp_local_daemon.mjs <projectDir>` in a terminal → click **Run Dev Server** on the toast → confirm it triggers `/launch` (or copies command if daemon is off).
- [ ] **Right-Click Image → AI Prompt (Gemini)**: Enter your Gemini API key in **Designer & Dev Toolkit** → right-click any webpage image → **StylePeek: Image -> AI Prompt (Gemini)** → confirm prompt modal opens & copies to clipboard.
- [ ] **React + Tailwind (`.md`)**: Select an element (or section) → click **React + Tailwind (.md)** → confirm `COMPONENT_REACT_TAILWIND.md` downloads and clean JSX is copied.
- [ ] **Animations / GSAP (`.md`)**: Click **Animations / GSAP (.md)** on an animated page → confirm `ANIMATIONS_REUSABLE.md` downloads with `@keyframes` / WAAPI timing / GSAP recipe.
- [ ] **Pause / Resume Animations**: Click **Pause / Resume Animations** → confirm page animations pause and resume on second click.
- [ ] **Designer Craft Audit (`.md`)**: Click **Designer Craft Audit (.md)** → confirm `CRAFT_AUDIT.md` downloads with fonts, WCAG contrast issues, 4px spacing drift, and overflow elements.
- [ ] **Optimize SVG Icon**: Select an `<svg>` → click **Optimize SVG Icon** → confirm `optimized-icon.svg` downloads.
- [ ] **Convert Image → WebP**: Select a same-origin `<img>` → click **Convert Image → WebP** → confirm `converted-image.webp` downloads.
- [ ] **Download Lottie / Rive**: On a page with Lottie/Rive animations, click **Download Lottie / Rive** → confirm detected assets download (or toast reports none found).
