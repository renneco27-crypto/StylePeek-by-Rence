/**
 * StylePeek Studio — Local Free Android App & APK Packager (Median.co Alternative)
 * js/sp_android_export.js
 *
 * Generates a complete, ready-to-build Android Studio / Gradle project (.zip) with:
 * - Automatic Favicon -> mipmap launcher icons (mdpi..xxxhdpi + round + 512px)
 * - Native Safe-Area Insets (Status Bar + Display Cutout + Bottom Navigation Bar)
 * - Zero visible scrollbars (CSS + WebView native scrollbar disable)
 * - Median-style Branding, Interface, Permissions, Web Overrides, and Free Native Plugins
 *   (Firebase Cloud Messaging + google-services.json, Firebase Analytics, OneSignal,
 *    Haptics, Biometric, QR Scanner, Native Share, Offline Caching)
 * - 1-Click Wired USB or Wireless ADB (`IP:PORT`) build & install scripts (.bat & .ps1)
 */

(function () {
  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;

  function sanitizePackageSegment(str) {
    const clean = (str || "myapp").toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!clean) return "myapp";
    return /^[0-9]/.test(clean) ? "app" + clean : clean;
  }

  function escapeXml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function escapeJava(str) {
    return String(str || "")
      .replace(/\\/g, "\\\\")
      .replace(/"/g, '\\"')
      .replace(/\r/g, "")
      .replace(/\n/g, "\\n");
  }

  function drawRoundedRectPath(ctx, x, y, w, h, r) {
    const rad = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function inspectImageTransparency(img) {
    try {
      const probeSize = 64;
      const probe = document.createElement("canvas");
      probe.width = probeSize;
      probe.height = probeSize;
      const pctx = probe.getContext("2d");
      if (!pctx) return { isTransparentCutout: false, avgLum: 128, opaqueCount: 0 };
      pctx.clearRect(0, 0, probeSize, probeSize);
      pctx.drawImage(img, 0, 0, probeSize, probeSize);
      const data = pctx.getImageData(0, 0, probeSize, probeSize).data;
      const total = probeSize * probeSize;
      let opaqueCount = 0;
      let transCount = 0;
      let edgeTransCount = 0;
      let lumSum = 0;
      for (let y = 0; y < probeSize; y++) {
        for (let x = 0; x < probeSize; x++) {
          const i = (y * probeSize + x) * 4;
          const a = data[i + 3];
          if (a < 240) {
            transCount++;
            if (x < 3 || x >= probeSize - 3 || y < 3 || y >= probeSize - 3) edgeTransCount++;
          }
          if (a > 40) {
            opaqueCount++;
            lumSum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          }
        }
      }
      const isTransparentCutout = opaqueCount > 0 && (edgeTransCount >= 16 || transCount / total >= 0.04);
      const avgLum = opaqueCount > 0 ? lumSum / opaqueCount : 128;
      return { isTransparentCutout, avgLum, opaqueCount };
    } catch {
      return { isTransparentCutout: false, avgLum: 128, opaqueCount: 0 };
    }
  }

  function drawImageContained(ctx, img, boxX, boxY, boxW, boxH) {
    const iw = img.naturalWidth || img.width || boxW;
    const ih = img.naturalHeight || img.height || boxH;
    const scale = Math.min(boxW / iw, boxH / ih);
    const dw = Math.max(1, Math.round(iw * scale));
    const dh = Math.max(1, Math.round(ih * scale));
    const dx = Math.round(boxX + (boxW - dw) / 2);
    const dy = Math.round(boxY + (boxH - dh) / 2);
    ctx.drawImage(img, dx, dy, dw, dh);
  }

  function renderIconToCanvas(canvas, img, size, { round = false, bgColor = "#FFFFFF", isCustomIcon = false } = {}) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;
    const { isTransparentCutout, avgLum, opaqueCount } = inspectImageTransparency(img);
    const encloseDefaultCutout = !isCustomIcon && isTransparentCutout;

    ctx.clearRect(0, 0, size, size);
    ctx.save();

    if (round) {
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
      ctx.clip();
    } else if (encloseDefaultCutout) {
      drawRoundedRectPath(ctx, 0, 0, size, size, Math.round(size * 0.22));
      ctx.clip();
    }

    if (encloseDefaultCutout) {
      // Enclose transparent default favicon inside a clean white curved-corners fill so it never looks cutout
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, size, size);
      const pad = Math.round(size * 0.16);
      drawImageContained(ctx, img, pad, pad, size - pad * 2, size - pad * 2);
    } else {
      // Custom icon or opaque default icon
      let effectiveBg = bgColor;
      if (opaqueCount > 0 && isTransparentCutout) {
        const isLightBg = !effectiveBg || /^#?(fff|ffffff|faf|f8f|f4f|eee)/i.test(String(effectiveBg).trim());
        if (avgLum > 170 && isLightBg) effectiveBg = "#0F1115";
      }
      if (effectiveBg && effectiveBg !== "transparent") {
        ctx.fillStyle = effectiveBg;
        ctx.fillRect(0, 0, size, size);
      }
      const pad = Math.round(size * 0.12);
      drawImageContained(ctx, img, pad, pad, size - pad * 2, size - pad * 2);
    }

    ctx.restore();
    return true;
  }

  /**
   * Previews how a default favicon will look in the app (encloses transparent cutouts in white curved corners).
   */
  async function encloseDefaultFaviconDataUrl(iconSrc, size = 256) {
    if (!iconSrc) return iconSrc;
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const { isTransparentCutout } = inspectImageTransparency(img);
          if (!isTransparentCutout) return resolve(iconSrc);
          const canvas = document.createElement("canvas");
          canvas.width = size;
          canvas.height = size;
          if (!renderIconToCanvas(canvas, img, size, { round: false, bgColor: "#FFFFFF", isCustomIcon: false })) {
            return resolve(iconSrc);
          }
          resolve(canvas.toDataURL("image/png"));
        } catch {
          resolve(iconSrc);
        }
      };
      img.onerror = () => resolve(iconSrc);
      img.src = iconSrc;
    });
  }

  /**
   * Renders a DataURL or image URL into a square PNG Uint8Array at target size.
   */
  async function renderIconPngBytes(iconSrc, size, round = false, bgColor = "#FFFFFF", isCustomIcon = false) {
    return new Promise((resolve) => {
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) return resolve(null);

      const drawFallback = () => {
        ctx.clearRect(0, 0, size, size);
        ctx.save();
        if (round) {
          ctx.beginPath();
          ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
          ctx.clip();
        } else {
          drawRoundedRectPath(ctx, 0, 0, size, size, Math.round(size * 0.22));
          ctx.clip();
        }
        ctx.fillStyle = bgColor || "#18181B";
        ctx.fillRect(0, 0, size, size);
        ctx.fillStyle = "#FFFFFF";
        ctx.font = `700 ${Math.round(size * 0.45)}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("A", size / 2, size / 2 + size * 0.03);
        ctx.restore();
        canvas.toBlob(async (blob) => {
          if (!blob) return resolve(null);
          resolve(new Uint8Array(await blob.arrayBuffer()));
        }, "image/png");
      };

      if (!iconSrc) return drawFallback();

      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        renderIconToCanvas(canvas, img, size, { round, bgColor, isCustomIcon });
        canvas.toBlob(async (blob) => {
          if (!blob) return drawFallback();
          resolve(new Uint8Array(await blob.arrayBuffer()));
        }, "image/png");
      };
      img.onerror = drawFallback;
      img.src = iconSrc;
    });
  }

  function buildMobileCssInjection(cfg) {
    const parts = [];
    if (cfg.hideScrollbars !== false) {
      parts.push(`
/* StylePeek Native App: Hide All Scrollbars */
html, body, * {
  scrollbar-width: none !important;
  -ms-overflow-style: none !important;
}
*::-webkit-scrollbar,
html::-webkit-scrollbar,
body::-webkit-scrollbar {
  display: none !important;
  width: 0 !important;
  height: 0 !important;
  background: transparent !important;
}`);
    }
    // Always remove Android WebView's default light-blue tap/hold highlight box on every app
    parts.push(`
/* StylePeek Native App: Always Remove Android WebView Light-Blue Tap/Hold Highlight Flash */
html, body, *, *::before, *::after {
  -webkit-tap-highlight-color: transparent !important;
  -webkit-tap-highlight-color: rgba(0, 0, 0, 0) !important;
  -webkit-touch-callout: none !important;
}
a, button, [role="button"], [onclick], label, summary {
  -webkit-user-select: none !important;
  user-select: none !important;
  touch-action: manipulation;
}
a:focus:not(:focus-visible),
button:focus:not(:focus-visible),
[role="button"]:focus:not(:focus-visible),
div:focus:not(:focus-visible) {
  outline: none !important;
}`);
    if (cfg.safeAreas !== false) {
      parts.push(`
/* StylePeek Native App: Safe-Area Insets */
:root {
  --sp-safe-top: env(safe-area-inset-top, 0px);
  --sp-safe-bottom: env(safe-area-inset-bottom, 0px);
  --sp-safe-left: env(safe-area-inset-left, 0px);
  --sp-safe-right: env(safe-area-inset-right, 0px);
}
html, body {
  overscroll-behavior-y: ${cfg.pullToRefresh ? "auto" : "none"};
  -webkit-tap-highlight-color: transparent;
  box-sizing: border-box !important;
}`);
    }
    if (cfg.notifNativeOnly) {
      parts.push(`
/* StylePeek Native-Only Notifications: Hide Web Bell & Dropdown */
#notif-dropdown, #notif-dropdown-backdrop, [id*="notif-bell" i], [id*="notif-btn" i],
button[aria-label*="notification" i], button[title*="notification" i] {
  display: none !important;
}`);
    }
    if (cfg.customCss && cfg.customCss.trim()) {
      parts.push(`\n/* User Custom CSS Override */\n${cfg.customCss.trim()}`);
    }
    return parts.join("\n");
  }

  function buildOfflineInterceptorJava(pkgId) {
    return `package ${pkgId};

import android.content.Context;
import android.content.res.AssetManager;
import android.net.Uri;
import android.util.Log;
import android.webkit.MimeTypeMap;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class OfflineResourceInterceptor {
    private static final String TAG = "OfflineInterceptor";
    private static final ExecutorService SWR_POOL = Executors.newFixedThreadPool(3);

    public static void clearHttpCache(Context context) {
        try {
            File dir = new File(context.getCacheDir(), "sp_http_cache");
            if (dir.exists() && dir.isDirectory()) {
                File[] files = dir.listFiles();
                if (files != null) {
                    for (File f : files) f.delete();
                }
            }
        } catch (Exception ignored) {}
    }

    private static String sha256Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] b = md.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte x : b) sb.append(String.format("%02x", x));
            return sb.toString();
        } catch (Exception e) {
            return String.valueOf(input.hashCode());
        }
    }

    private static boolean isCacheableAssetUrl(String urlLower) {
        return urlLower.matches(".*\\\\.(png|jpe?g|webp|gif|svg|avif|ico|woff2?|ttf|css|js)(\\\\?.*)?$")
            || urlLower.contains("/storage/v1/object/");
    }

    private static boolean isCacheablePanelRequest(WebResourceRequest request, String urlLower) {
        if (urlLower.contains("/api/") || urlLower.contains("/auth") || urlLower.contains("/login") || urlLower.contains("/logout") || urlLower.contains("/signout")) {
            return false;
        }
        if (request.isForMainFrame()) return true;
        Map<String, String> hdrs = request.getRequestHeaders();
        String accept = hdrs != null ? String.valueOf(hdrs.get("Accept")).toLowerCase() : "";
        return accept.contains("text/html") || urlLower.matches(".*\\\\.html?(\\\\?.*)?$");
    }

    private static String resolveFallbackMime(WebResourceRequest request, String savedMime) {
        if (savedMime != null && !savedMime.isEmpty()) return savedMime;
        String path = request.getUrl().getPath() != null ? request.getUrl().getPath() : "";
        if (request.isForMainFrame() || path.isEmpty() || !path.contains(".")) return "text/html";
        return getMimeType(path);
    }

    private static WebResourceResponse handleSwrDiskCache(Context context, WebResourceRequest request) {
        String fullUrl = request.getUrl().toString();
        File cacheDir = new File(context.getCacheDir(), "sp_http_cache");
        if (!cacheDir.exists()) cacheDir.mkdirs();
        String key = sha256Hex(fullUrl);
        File dataFile = new File(cacheDir, key + ".bin");
        File metaFile = new File(cacheDir, key + ".meta");

        if (dataFile.exists() && dataFile.length() > 0) {
            String mime = getMimeType(request.getUrl().getPath() != null ? request.getUrl().getPath() : "");
            String savedEtag = "";
            try {
                if (metaFile.exists()) {
                    try (FileInputStream mis = new FileInputStream(metaFile)) {
                        byte[] mb = new byte[(int) Math.min(metaFile.length(), 1024)];
                        int mn = mis.read(mb);
                        String metaStr = new String(mb, 0, Math.max(0, mn), StandardCharsets.UTF_8);
                        String[] parts = metaStr.split("\\\\n", 2);
                        if (parts.length >= 1 && !parts[0].isEmpty()) mime = parts[0];
                        if (parts.length >= 2) savedEtag = parts[1];
                    }
                }
            } catch (Exception ignored) {}

            // Stale-While-Revalidate: return cached image/asset/HTML panel immediately (0ms), check server in background
            final String etagToCheck = savedEtag;
            SWR_POOL.execute(() -> fetchAndStoreAsset(fullUrl, dataFile, metaFile, etagToCheck));
            try {
                return new WebResourceResponse(resolveFallbackMime(request, mime), "UTF-8", 200, "OK", getCorsHeaders(), new FileInputStream(dataFile));
            } catch (Exception ignored) {}
        }

        // First load: fetch synchronously, store to disk cache, and serve
        byte[] fresh = fetchAndStoreAsset(fullUrl, dataFile, metaFile, "");
        if (fresh != null && fresh.length > 0) {
            return new WebResourceResponse(resolveFallbackMime(request, ""), "UTF-8", 200, "OK", getCorsHeaders(), new ByteArrayInputStream(fresh));
        }
        return null;
    }

    private static byte[] fetchAndStoreAsset(String fullUrl, File dataFile, File metaFile, String ifNoneMatch) {
        try {
            HttpURLConnection conn = (HttpURLConnection) new URL(fullUrl).openConnection();
            conn.setConnectTimeout(4500);
            conn.setReadTimeout(7000);
            conn.setInstanceFollowRedirects(true);
            if (ifNoneMatch != null && !ifNoneMatch.isEmpty()) {
                conn.setRequestProperty("If-None-Match", ifNoneMatch);
            }
            int code = conn.getResponseCode();
            if (code == 304) return null; // Server version unchanged
            if (code < 200 || code >= 300) return null;
            String ct = conn.getContentType();
            String mime = (ct != null && !ct.isEmpty()) ? ct.split(";")[0].trim() : "application/octet-stream";
            String etag = conn.getHeaderField("ETag");
            if (etag == null) etag = conn.getHeaderField("Last-Modified");
            if (etag == null) etag = "";
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            try (InputStream is = conn.getInputStream()) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = is.read(buf)) != -1) {
                    if (bos.size() + n > 12 * 1024 * 1024) return null; // cap single cached file at 12MB
                    bos.write(buf, 0, n);
                }
            }
            byte[] bytes = bos.toByteArray();
            if (bytes.length > 0) {
                File tmp = new File(dataFile.getParentFile(), dataFile.getName() + ".tmp");
                try (FileOutputStream fos = new FileOutputStream(tmp)) { fos.write(bytes); }
                tmp.renameTo(dataFile);
                try (FileOutputStream mfos = new FileOutputStream(metaFile)) {
                    mfos.write((mime + "\\n" + etag).getBytes(StandardCharsets.UTF_8));
                }
            }
            return bytes;
        } catch (Exception ignored) {
            return null;
        }
    }

    public static void attachServiceWorkerInterceptor(Context context) {
        try {
            ServiceWorkerController swController = ServiceWorkerController.getInstance();
            swController.setServiceWorkerClient(new ServiceWorkerClient() {
                @Override
                public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
                    return intercept(context, request);
                }
            });
        } catch (Throwable t) {
            Log.w(TAG, "ServiceWorkerController not supported", t);
        }
    }

    public static WebResourceResponse intercept(Context context, WebResourceRequest request) {
        if (request == null || request.getUrl() == null) return null;
        Uri uri = request.getUrl();
        String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";
        String urlStr = uri.toString().toLowerCase();

        if (host.contains("googlesyndication.com") ||
            host.contains("doubleclick.net") ||
            host.contains("googleadservices.com") ||
            host.contains("taboola.com") ||
            host.contains("outbrain.com") ||
            urlStr.contains("adsbygoogle")) {
            return new WebResourceResponse("text/plain", "UTF-8", 204, "No Content", getCorsHeaders(), null);
        }

        if (!"appassets.androidplatform.net".equals(host)) {
            if ("GET".equalsIgnoreCase(request.getMethod()) && (urlStr.startsWith("https://") || urlStr.startsWith("http://"))
                && (isCacheableAssetUrl(urlStr) || isCacheablePanelRequest(request, urlStr))) {
                return handleSwrDiskCache(context, request);
            }
            return null;
        }

        String path = uri.getPath();
        if (path == null || path.isEmpty() || path.equals("/")) {
            path = "/index.html";
        }
        String cleanPath = path.startsWith("/") ? path.substring(1) : path;

        try {
            File localFile = new File(new File(context.getFilesDir(), "webapp"), cleanPath);
            if (!localFile.exists() && !cleanPath.contains(".")) {
                localFile = new File(new File(context.getFilesDir(), "webapp"), cleanPath + ".html");
            }
            if (localFile.exists() && localFile.isFile()) {
                return new WebResourceResponse(getMimeType(localFile.getName()), "UTF-8", 200, "OK", getCorsHeaders(), new FileInputStream(localFile));
            }
        } catch (Exception ignored) {}

        AssetManager assets = context.getAssets();
        String[] candidates = new String[] {
            "public/" + cleanPath,
            "public/" + cleanPath + ".html",
            "public/" + cleanPath + "/index.html",
            "public/index.html"
        };

        for (String candidate : candidates) {
            try {
                InputStream is = assets.open(candidate);
                return new WebResourceResponse(getMimeType(candidate), "UTF-8", 200, "OK", getCorsHeaders(), is);
            } catch (Exception ignored) {}
        }
        return null;
    }

    private static Map<String, String> getCorsHeaders() {
        Map<String, String> headers = new HashMap<>();
        headers.put("Access-Control-Allow-Origin", "*");
        headers.put("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
        headers.put("Cache-Control", "public, max-age=31536000, immutable");
        return headers;
    }

    private static String getMimeType(String fileName) {
        String lower = fileName.toLowerCase();
        if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".gif")) return "image/gif";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".woff")) return "font/woff";
        if (lower.endsWith(".ttf")) return "font/ttf";
        String ext = MimeTypeMap.getFileExtensionFromUrl(fileName);
        if (ext != null) {
            String guessed = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
            if (guessed != null) return guessed;
        }
        return "application/octet-stream";
    }
}
`;
  }

  function buildStylePeekBridgeJs(cfg) {
    const schemaJson = JSON.stringify(cfg.notifSchemaMap || null);
    const appTitleJson = JSON.stringify(cfg.appName || "Notification");
    const nativeOnly = Boolean(cfg.notifNativeOnly);
    return `/* StylePeek WebView Bridge (externalized asset — never breaks MainActivity.java compilation) */
(function () {
  if (!window.__SP_BACK_INIT__) {
    window.__SP_BACK_INIT__ = true;
    var spPanelStack = [];
    var spLastNavKey = "";
    function spKey(el) {
      if (!el) return "";
      return (
        el.id ||
        el.getAttribute("data-panel") ||
        el.getAttribute("data-tab") ||
        el.getAttribute("data-view") ||
        el.getAttribute("href") ||
        (el.innerText || "").trim().slice(0, 24)
      );
    }
    document.addEventListener("click", function (e) {
      var b = e.target && e.target.closest
        ? e.target.closest('button,[role=tab],[data-panel],[data-tab],[data-view],.nav-item,.tab-btn,a[href^="#"]')
        : null;
      if (!b) return;
      var k = spKey(b);
      if (!k || k === spLastNavKey) return;
      if (/back|close|dismiss|cancel/i.test(k)) return;
      spPanelStack.push({ el: b, key: k, url: location.href });
      if (spPanelStack.length > 25) spPanelStack.shift();
      spLastNavKey = k;
    }, true);

    window.__SP_HANDLE_BACK__ = function () {
      var modals = Array.from(
        document.querySelectorAll("[aria-modal=true],[role=dialog],.modal.open,.modal.show,.drawer.open,.sheet.open,.vpopup.is-open,.popup.open,[data-open=true]")
      ).filter(function (el) {
        var cs = getComputedStyle(el);
        return cs.display !== "none" && cs.visibility !== "hidden" && parseFloat(cs.opacity) > 0.05;
      });
      if (modals.length) {
        var top = modals[modals.length - 1];
        var closeBtn = top.querySelector("[data-close],[aria-label*=close i],[aria-label*=back i],.close,.btn-close,.back-btn");
        if (closeBtn) { closeBtn.click(); return "handled"; }
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        return "handled";
      }
      var visBack = Array.from(document.querySelectorAll("button,[role=button],a")).find(function (el) {
        var cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.1) return false;
        var r = el.getBoundingClientRect();
        if (r.width < 16 || r.height < 16 || r.top < 0 || r.top > 180) return false;
        var lb = (el.getAttribute("aria-label") || el.innerText || "").trim();
        return /^(back|\\u2190|\\u2039)$/i.test(lb) || /go back|back to/i.test(lb);
      });
      if (visBack) { visBack.click(); return "handled"; }
      if (spPanelStack.length > 1) {
        spPanelStack.pop();
        var prev = spPanelStack[spPanelStack.length - 1];
        if (prev && prev.el && document.contains(prev.el)) {
          spLastNavKey = prev.key;
          prev.el.click();
          return "handled";
        }
      }
      return "exit";
    };
  }

  if (!window.StylePeekNotif) {
    window.StylePeekNotif = {
      toJson: function (elOrSel) {
        var el = typeof elOrSel === "string" ? document.querySelector(elOrSel) : elOrSel;
        if (!el) return null;
        var titleEl = el.querySelector("[data-slot=title],.text-block,.title,h1,h2,h3,h4,strong");
        var bodyEl = el.querySelector("[data-slot=body],.subtext,.body,.detail,p");
        var photoEl = el.querySelector("[data-slot=photo],img[data-photo]");
        var logoEl = el.querySelector("[data-slot=logo],[class*=logo i] img,[class*=avatar i] img,img:not([data-photo])");
        var logoAlt = (logoEl ? (logoEl.getAttribute("alt") || logoEl.getAttribute("aria-label") || "") : "").toLowerCase();
        var logoMode = (logoEl && (logoEl.getAttribute("data-logo-mode") === "app" || /logo\\s+for\\s+(the\\s+)?app|app\\s+logo/.test(logoAlt))) ? "app" : "sender";
        var actions = Array.from(el.querySelectorAll("button,[role=button],[data-action],a[href],[onclick]")).slice(0, 3).map(function (b, i) {
          return {
            id: b.getAttribute("data-action") || ("act_" + i),
            label: (b.innerText || "Action").trim().slice(0, 24),
            remoteInput: b.hasAttribute("data-reply") || /reply/i.test(b.innerText || "")
          };
        });
        return {
          id: Number(el.getAttribute("data-notif-id")) || (Date.now() % 100000),
          style: el.getAttribute("data-style") || "default",
          logoMode: logoMode,
          title: (titleEl ? titleEl.innerText : "Notification").trim(),
          body: (bodyEl ? bodyEl.innerText : "").trim(),
          accentColor: el.getAttribute("data-color") || "",
          imageUrl: photoEl ? (photoEl.currentSrc || photoEl.src || "") : "",
          logoUrl: logoMode === "app" ? "" : (logoEl ? (logoEl.currentSrc || logoEl.src || "") : ""),
          actions: actions
        };
      },
      fromElement: function (elOrSel) {
        var j = window.StylePeekNotif.toJson(elOrSel);
        if (j && window.StylePeekNative && window.StylePeekNative.showNotification) {
          window.StylePeekNative.showNotification(JSON.stringify(j));
        }
        return j;
      },
      watch: function (elOrSel) {
        var el = typeof elOrSel === "string" ? document.querySelector(elOrSel) : elOrSel;
        if (!el || el.__spNotifObs) return null;
        var lastSig = "", timer = null;
        var emit = function () {
          var j = window.StylePeekNotif.toJson(el);
          if (!j || (!j.title && !j.body)) return;
          var sig = JSON.stringify([j.title, j.body, j.imageUrl, j.logoUrl, j.accentColor, j.style, j.actions]);
          if (sig === lastSig) return;
          lastSig = sig;
          window.StylePeekNotif.fromElement(el);
        };
        var obs = new MutationObserver(function () { clearTimeout(timer); timer = setTimeout(emit, 120); });
        obs.observe(el, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["src", "data-color", "data-style", "data-notif-id", "style"] });
        el.__spNotifObs = obs;
        return obs;
      },
      watchEndpoint: function (url, ms) {
        var lastSig = "";
        var poll = function () {
          fetch(url, { cache: "no-store" })
            .then(function (r) { return r.ok ? r.text() : ""; })
            .then(function (html) {
              if (!html) return;
              var doc = new DOMParser().parseFromString(html, "text/html");
              var card = doc.querySelector("[data-sp-notif]");
              if (!card) return;
              var j = window.StylePeekNotif.toJson(card);
              if (!j || (!j.title && !j.body)) return;
              var sig = JSON.stringify([j.id, j.title, j.body, j.imageUrl, j.logoUrl, j.accentColor, j.style, j.actions]);
              if (sig === lastSig) return;
              lastSig = sig;
              if (window.StylePeekNative && window.StylePeekNative.showNotification) {
                window.StylePeekNative.showNotification(JSON.stringify(j));
              }
            })
            .catch(function () {});
        };
        poll();
        return setInterval(poll, Math.max(4000, Number(ms) || 15000));
      }
    };

    Array.from(document.querySelectorAll("[data-sp-notif=auto],[data-dynamic=true],[data-const=false]")).forEach(function (n) {
      var card = n.closest("[data-sp-notif]") || n;
      window.StylePeekNotif.watch(card);
    });
    new MutationObserver(function () {
      Array.from(document.querySelectorAll("[data-sp-notif=auto],[data-dynamic=true],[data-const=false]")).forEach(function (n) {
        var card = n.closest("[data-sp-notif]") || n;
        window.StylePeekNotif.watch(card);
      });
    }).observe(document.documentElement, { childList: true, subtree: true });

    var spLastNotifTs = 0, spSeenNotifs = {};
    var spEmitSafe = function (p) {
      if (!p || (!p.title && !p.body)) return;
      var now = Date.now();
      var sig = (p.id || "") + "|" + (p.title || "") + "|" + (p.body || "");
      if (spSeenNotifs[sig] && (now - spSeenNotifs[sig]) < 30000) return;
      if (now - spLastNotifTs < 1500) return;
      spLastNotifTs = now;
      spSeenNotifs[sig] = now;
      if (window.StylePeekNative && window.StylePeekNative.showNotification) {
        window.StylePeekNative.showNotification(JSON.stringify(p));
      }
    };

    if (typeof window.Notification === "function" && !window.__SP_WEB_NOTIF_HOOKED__) {
      window.__SP_WEB_NOTIF_HOOKED__ = true;
      var OrigN = window.Notification;
      window.Notification = function (t, o) {
        o = o || {};
        spEmitSafe({
          id: Date.now() % 100000,
          style: "message",
          title: String(t || ""),
          body: String(o.body || ""),
          logoUrl: String(o.icon || ""),
          imageUrl: String(o.image || "")
        });
        try { return new OrigN(t, o); } catch (e) { return {}; }
      };
      window.Notification.permission = "granted";
      window.Notification.requestPermission = function () { return Promise.resolve("granted"); };
    }

    // Facebook-style Stale-While-Revalidate (SWR) IndexedDB Data Cache + Logout Clear
    if (!window.StylePeekCache) {
      var DB_NAME = "sp_swr_cache_v1", STORE_NAME = "api_records";
      var openCacheDb = function () {
        return new Promise(function (resolve) {
          if (typeof indexedDB === "undefined") return resolve(null);
          try {
            var req = indexedDB.open(DB_NAME, 1);
            req.onupgradeneeded = function () {
              var db = req.result;
              if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: "id" });
            };
            req.onsuccess = function () { resolve(req.result); };
            req.onerror = function () { resolve(null); };
          } catch (e) { resolve(null); }
        });
      };
      var hashStr = function (s) {
        var h = 2166136261;
        for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
        return (h >>> 0).toString(16);
      };
      window.StylePeekCache = {
        get: function (id) {
          return openCacheDb().then(function (db) {
            if (!db) return null;
            return new Promise(function (resolve) {
              try {
                var tx = db.transaction(STORE_NAME, "readonly");
                var r = tx.objectStore(STORE_NAME).get(String(id));
                r.onsuccess = function () { resolve(r.result || null); };
                r.onerror = function () { resolve(null); };
              } catch (e) { resolve(null); }
            });
          });
        },
        set: function (id, bodyText, versionTag) {
          return openCacheDb().then(function (db) {
            if (!db) return false;
            return new Promise(function (resolve) {
              try {
                var tx = db.transaction(STORE_NAME, "readwrite");
                tx.objectStore(STORE_NAME).put({ id: String(id), body: String(bodyText), version: String(versionTag || hashStr(String(bodyText))), updatedAt: Date.now() });
                tx.oncomplete = function () { resolve(true); };
                tx.onerror = function () { resolve(false); };
              } catch (e) { resolve(false); }
            });
          });
        },
        clearOnLogout: function () {
          try { if (window.StylePeekNative && window.StylePeekNative.clearUserCache) window.StylePeekNative.clearUserCache(); } catch (e) {}
          return openCacheDb().then(function (db) {
            if (!db) return;
            return new Promise(function (resolve) {
              try {
                var tx = db.transaction(STORE_NAME, "readwrite");
                tx.objectStore(STORE_NAME).clear();
                tx.oncomplete = function () { resolve(); };
                tx.onerror = function () { resolve(); };
              } catch (e) { resolve(); }
            });
          });
        }
      };
    }

    var spSchema = ${schemaJson};
    if (typeof window.fetch === "function" && !window.__SP_FETCH_HOOKED__) {
      window.__SP_FETCH_HOOKED__ = true;
      var origFetch = window.fetch;
      window.fetch = function (input, init) {
        var reqUrl = (typeof input === "string") ? input : (input && input.url ? input.url : "");
        var method = ((init && init.method) || (input && input.method) || "GET").toUpperCase();
        if (/\\/(logout|signout|sign-out)(\\?|$)/i.test(reqUrl)) {
          try { window.StylePeekCache && window.StylePeekCache.clearOnLogout(); } catch (e) {}
        }
        var shouldCacheGet = method === "GET" && reqUrl && !/\\/(auth|login|logout|signout|token)(\\/|\\?|$)/i.test(reqUrl);
        return origFetch.apply(this, arguments).then(function (resp) {
          try {
            var ct = (resp.headers && resp.headers.get("content-type")) || "";
            if (resp.ok && ct.indexOf("application/json") !== -1) {
              resp.clone().text().then(function (txt) {
                if (shouldCacheGet && window.StylePeekCache) {
                  var ver = (resp.headers.get("etag") || resp.headers.get("last-modified") || "");
                  window.StylePeekCache.get(reqUrl).then(function (prev) {
                    var nextVer = ver || (function (s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); })(txt);
                    if (!prev || prev.version !== nextVer) window.StylePeekCache.set(reqUrl, txt, nextVer);
                  });
                }
                if (spSchema) {
                  var j = JSON.parse(txt);
                  var node = j;
                  if (spSchema.listPath) {
                    spSchema.listPath.split(".").forEach(function (k) { if (node) node = node[k]; });
                  }
                  var isUnread = function (r) {
                    if (!spSchema.unreadKey) return true;
                    var u = r[spSchema.unreadKey];
                    return spSchema.unreadInverted ? (u === false || u === 0) : (u !== false && u !== 0);
                  };
                  var row = Array.isArray(node)
                    ? (node.find(function (r) { return r && typeof r === "object" && isUnread(r); }) || null)
                    : node;
                  if (row && typeof row === "object" && isUnread(row)) {
                    spEmitSafe({
                      id: Number(row[spSchema.idKey]) || (Date.now() % 100000),
                      style: "message",
                      title: String(row[spSchema.titleKey] || ""),
                      body: String(row[spSchema.bodyKey] || ""),
                      logoUrl: String(row[spSchema.logoKey] || ""),
                      imageUrl: String(row[spSchema.imageKey] || "")
                    });
                  }
                }
              }).catch(function () {});
            }
          } catch (e) {}
          return resp;
        }).catch(function (err) {
          if (shouldCacheGet && window.StylePeekCache) {
            return window.StylePeekCache.get(reqUrl).then(function (cached) {
              if (cached && cached.body) {
                return new Response(cached.body, { status: 200, headers: { "Content-Type": "application/json", "X-StylePeek-Cache": "offline-swr" } });
              }
              throw err;
            });
          }
          throw err;
        });
      };
    }
    ${nativeOnly ? `if (typeof window.showToast === "function" && !window.__SP_TOAST_HOOKED__) {
      window.__SP_TOAST_HOOKED__ = true;
      var origToast = window.showToast;
      window.showToast = function (msg) {
        if (msg) {
          spEmitSafe({ id: Date.now() % 100000, style: "default", logoMode: "app", title: ${appTitleJson}, body: String(msg) });
        }
        return origToast.apply(this, arguments);
      };
    }` : ""}
  }
})();
`;
  }

  function buildMainActivityJava(pkgId, cfg) {
    const isHttpTarget = Boolean(cfg.targetUrl && /^https?:\/\//i.test(cfg.targetUrl.trim()));
    // PNPMAndroid Standalone Invariant: never embed file:///C:/Users/... computer paths into the APK!
    const startUrl = (cfg.mode === "live" && isHttpTarget)
      ? escapeJava(cfg.targetUrl.trim())
      : "https://appassets.androidplatform.net/index.html";
    const statusBg = escapeJava(cfg.statusBarBg || "#000000");
    const navBg = escapeJava(cfg.navBarBg || "#000000");
    const injectedCss = escapeJava(buildMobileCssInjection(cfg));
    const customJs = escapeJava(cfg.customJs || "");
    const customUa = escapeJava(cfg.customUserAgent || "");
    const isLightStatus = cfg.statusBarStyle === "light";
    const isLightNav = cfg.navBarStyle === "light";

    return `package ${pkgId};

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.Rect;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.MediaStore;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.Toast;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;
${cfg.plugins?.biometric ? `import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;` : ""}
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.RemoteInput;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
${cfg.plugins?.fcm ? `import com.google.firebase.messaging.FirebaseMessaging;` : ""}
${cfg.plugins?.firebaseAnalytics ? `import com.google.firebase.analytics.FirebaseAnalytics;` : ""}
${cfg.plugins?.oneSignal ? `import com.onesignal.OneSignal;` : ""}
${cfg.plugins?.qrScanner ? `import com.google.mlkit.vision.barcode.BarcodeScanning;
import com.google.mlkit.vision.barcode.common.Barcode;
import com.google.mlkit.vision.common.InputImage;` : ""}

import java.util.ArrayList;
import java.util.List;
${cfg.plugins?.biometric ? `import java.util.concurrent.Executor;` : ""}

public class MainActivity extends AppCompatActivity {
    public static volatile boolean isAppInForeground = false;
    private static volatile MainActivity activeInstance = null;
    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private PermissionRequest pendingWebPermissionRequest;
    private String pendingGeoOrigin;
    private GeolocationPermissions.Callback pendingGeoCallback;
    private String cachedFcmToken = "";
    private boolean initialPermissionsRequested = false;
    private long lastBackPressMs = 0L;
    private static final String SP_NOTIF_CHANNEL_ID = "sp_custom_notifications";
    private static final String SP_NOTIF_ACTION_BROADCAST = "${pkgId}.SP_NOTIF_ACTION";
    private static final String SP_REMOTE_INPUT_KEY = "sp_reply_text";
    private BroadcastReceiver notifActionReceiver;
    private static final int FILE_CHOOSER_REQ = 1001;
    private static final int WEB_PERM_REQ = 2002;
    private static final int GEO_PERM_REQ = 2004;
    private static final int QR_CAMERA_REQ = 3001;
    private static final String START_URL = "${startUrl}";
    private static final String INJECTED_CSS = "${injectedCss}";
    private static final String CUSTOM_JS = "${customJs}";

    public class StylePeekNativeBridge {
        @JavascriptInterface
        public void vibrate(long ms) {
            try {
                Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                if (v == null) return;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    v.vibrate(VibrationEffect.createOneShot(Math.max(10, Math.min(ms, 500)), VibrationEffect.DEFAULT_AMPLITUDE));
                } else {
                    v.vibrate(Math.max(10, Math.min(ms, 500)));
                }
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void share(String title, String text, String url) {
            Intent intent = new Intent(Intent.ACTION_SEND);
            intent.setType("text/plain");
            intent.putExtra(Intent.EXTRA_SUBJECT, title != null ? title : "");
            intent.putExtra(Intent.EXTRA_TEXT, (text != null ? text + " " : "") + (url != null ? url : ""));
            startActivity(Intent.createChooser(intent, "Share"));
        }

        @JavascriptInterface
        public void requestPermission(String kind) {
            if (kind == null) return;
            runOnUiThread(() -> {
                List<String> req = new ArrayList<>();
                String k = kind.trim().toLowerCase();
                if (k.equals("camera")) req.add(Manifest.permission.CAMERA);
                else if (k.equals("microphone") || k.equals("mic") || k.equals("audio")) req.add(Manifest.permission.RECORD_AUDIO);
                else if (k.equals("location") || k.equals("gps")) req.add(Manifest.permission.ACCESS_FINE_LOCATION);
                else if (k.equals("notifications") && Build.VERSION.SDK_INT >= 33) req.add(Manifest.permission.POST_NOTIFICATIONS);
                else if (k.equals("photos") || k.equals("images") || k.equals("media")) {
                    if (Build.VERSION.SDK_INT >= 33) req.add(Manifest.permission.READ_MEDIA_IMAGES);
                    else req.add(Manifest.permission.READ_EXTERNAL_STORAGE);
                } else if (k.equals("storage") || k.equals("files")) {
                    if (Build.VERSION.SDK_INT >= 33) {
                        req.add(Manifest.permission.READ_MEDIA_IMAGES);
                        req.add(Manifest.permission.READ_MEDIA_VIDEO);
                    } else {
                        req.add(Manifest.permission.READ_EXTERNAL_STORAGE);
                    }
                } else if (k.equals("bluetooth") || k.equals("ble")) {
                    if (Build.VERSION.SDK_INT >= 31) {
                        req.add(Manifest.permission.BLUETOOTH_CONNECT);
                        req.add(Manifest.permission.BLUETOOTH_SCAN);
                    } else {
                        req.add(Manifest.permission.ACCESS_FINE_LOCATION);
                    }
                } else if (k.equals("contacts")) {
                    req.add(Manifest.permission.READ_CONTACTS);
                }
                if (!req.isEmpty()) {
                    ActivityCompat.requestPermissions(MainActivity.this, req.toArray(new String[0]), 2003);
                }
            });
        }

        @JavascriptInterface
        public String getPairedBluetoothDevices() {
            ${cfg.permissions?.bluetooth ? `try {
                if (Build.VERSION.SDK_INT >= 31 && ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
                    requestPermission("bluetooth");
                    return "[]";
                }
                android.bluetooth.BluetoothManager bm = (android.bluetooth.BluetoothManager) getSystemService(Context.BLUETOOTH_SERVICE);
                android.bluetooth.BluetoothAdapter adapter = bm != null ? bm.getAdapter() : android.bluetooth.BluetoothAdapter.getDefaultAdapter();
                if (adapter == null || !adapter.isEnabled()) return "[]";
                org.json.JSONArray arr = new org.json.JSONArray();
                java.util.Set<android.bluetooth.BluetoothDevice> bonded = adapter.getBondedDevices();
                if (bonded != null) {
                    for (android.bluetooth.BluetoothDevice d : bonded) {
                        org.json.JSONObject obj = new org.json.JSONObject();
                        obj.put("name", d.getName() != null ? d.getName() : "Unknown");
                        obj.put("address", d.getAddress() != null ? d.getAddress() : "");
                        arr.put(obj);
                    }
                }
                return arr.toString();
            } catch (Exception e) { return "[]"; }` : `return "[]";`}
        }

        @JavascriptInterface
        public void openBluetoothSettings() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(android.provider.Settings.ACTION_BLUETOOTH_SETTINGS));
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void openLocationSettings() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(android.provider.Settings.ACTION_LOCATION_SOURCE_SETTINGS));
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void clearUserCache() {
            OfflineResourceInterceptor.clearHttpCache(MainActivity.this);
            runOnUiThread(() -> {
                try {
                    android.webkit.WebStorage.getInstance().deleteAllData();
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public String getFcmToken() {
            return cachedFcmToken != null ? cachedFcmToken : "";
        }

        @JavascriptInterface
        public void authenticateBiometric(String title, String subtitle) {
            ${cfg.plugins?.biometric ? `runOnUiThread(() -> showNativeBiometricPrompt(title, subtitle));` : `runOnUiThread(() -> dispatchBiometricResult(false, "Biometric plugin not enabled in build"));`}
        }

        @JavascriptInterface
        public void subscribeTopic(String topic) {
            ${cfg.plugins?.fcm ? `if (topic != null && !topic.trim().isEmpty()) {
                try { FirebaseMessaging.getInstance().subscribeToTopic(topic.trim()); } catch (Exception ignored) {}
            }` : ""}
        }

        @JavascriptInterface
        public void logEvent(String name, String jsonParams) {
            ${cfg.plugins?.firebaseAnalytics ? `if (name == null || name.trim().isEmpty()) return;
            try {
                Bundle b = new Bundle();
                if (jsonParams != null && !jsonParams.trim().isEmpty()) {
                    org.json.JSONObject obj = new org.json.JSONObject(jsonParams);
                    java.util.Iterator<String> keys = obj.keys();
                    while (keys.hasNext()) {
                        String k = keys.next();
                        b.putString(k, String.valueOf(obj.opt(k)));
                    }
                }
                FirebaseAnalytics.getInstance(MainActivity.this).logEvent(name.trim(), b);
            } catch (Exception ignored) {}` : ""}
        }

        @JavascriptInterface
        public String getOneSignalId() {
            ${cfg.plugins?.oneSignal ? `try { return OneSignal.getUser().getPushSubscription().getId(); } catch (Exception ignored) {}` : ""}
            return "";
        }

        @JavascriptInterface
        public void scanQrCode() {
            ${cfg.plugins?.qrScanner ? `runOnUiThread(() -> {
                try {
                    Intent camIntent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                    startActivityForResult(camIntent, QR_CAMERA_REQ);
                } catch (Exception e) {
                    dispatchQrResult("", e.getMessage() != null ? e.getMessage() : "Camera unavailable");
                }
            });` : `runOnUiThread(() -> dispatchQrResult("", "QR Scanner plugin not enabled in build"));`}
        }

        @JavascriptInterface
        public void showNotification(String jsonSpec) {
            if (jsonSpec == null || jsonSpec.trim().isEmpty()) return;
            new Thread(() -> showNativeNotificationFromJson(jsonSpec)).start();
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        ${cfg.keepScreenOn ? "getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);" : ""}
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        setContentView(R.layout.activity_main);

        try {
            View rootContainer = findViewById(R.id.root_container);
            if (rootContainer != null) rootContainer.setBackgroundColor(Color.parseColor("${statusBg}"));
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
            getWindow().setStatusBarColor(Color.parseColor("${statusBg}"));
            getWindow().setNavigationBarColor(Color.parseColor("${navBg}"));
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                getWindow().setNavigationBarContrastEnforced(false);
            }
            WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            if (controller != null) {
                controller.setAppearanceLightStatusBars(${isLightStatus ? "true" : "false"});
                controller.setAppearanceLightNavigationBars(${isLightNav ? "true" : "false"});
                ${cfg.fullscreen ? "controller.hide(WindowInsetsCompat.Type.systemBars()); controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);" : ""}
            }
            ${isLightNav ? `if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                int flags = getWindow().getDecorView().getSystemUiVisibility();
                getWindow().getDecorView().setSystemUiVisibility(flags | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
            }` : ""}
        } catch (Exception ignored) {}

        webView = findViewById(R.id.webview);

        ${cfg.hideScrollbars !== false ? `
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setScrollBarStyle(View.SCROLLBARS_OUTSIDE_OVERLAY);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);` : ""}

        final int extraTopPadPx = Math.round(${Math.max(0, Math.min(80, Number(cfg.topPaddingPx ?? 10) || 0))}f * getResources().getDisplayMetrics().density);
        ${cfg.safeAreas !== false && !cfg.fullscreen ? `
        ViewCompat.setOnApplyWindowInsetsListener(webView, (view, windowInsets) -> {
            Insets bars = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime()
            );
            ViewGroup.MarginLayoutParams lp = (ViewGroup.MarginLayoutParams) view.getLayoutParams();
            lp.topMargin = bars.top + extraTopPadPx;
            lp.bottomMargin = bars.bottom;
            lp.leftMargin = bars.left;
            lp.rightMargin = bars.right;
            view.setLayoutParams(lp);
            return WindowInsetsCompat.CONSUMED;
        });` : `
        if (extraTopPadPx > 0) {
            ViewGroup.MarginLayoutParams lp = (ViewGroup.MarginLayoutParams) webView.getLayoutParams();
            lp.topMargin = extraTopPadPx;
            webView.setLayoutParams(lp);
        }`}

        OfflineResourceInterceptor.attachServiceWorkerInterceptor(this);
        registerNotificationActionReceiver();

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setGeolocationEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportZoom(${cfg.pinchToZoom ? "true" : "false"});
        settings.setBuiltInZoomControls(${cfg.pinchToZoom ? "true" : "false"});
        settings.setDisplayZoomControls(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        ${customUa ? `settings.setUserAgentString("${customUa}");` : ""}

        ${cfg.plugins?.fcm ? `fetchAndExposeFcmToken();` : ""}
        ${cfg.plugins?.oneSignal && cfg.pluginTokens?.oneSignalAppId ? `try { OneSignal.initWithContext(this, "${escapeJava(cfg.pluginTokens.oneSignalAppId)}"); } catch (Exception ignored) {}` : ""}
        ${cfg.plugins?.biometric && cfg.biometricOnLaunch !== false ? `showNativeBiometricPrompt("Unlock ${escapeJava(cfg.appName || "App")}", "Verify with Fingerprint or Face");` : ""}

        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        webView.addJavascriptInterface(new StylePeekNativeBridge(), "StylePeekNative");
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = callback;
                try {
                    String[] accepts = params != null ? params.getAcceptTypes() : new String[0];
                    boolean wantsMediaOnly = false;
                    boolean wantsImageOnly = true;
                    int nonEmpty = 0;
                    if (accepts != null) {
                        for (String raw : accepts) {
                            if (raw == null || raw.trim().isEmpty()) continue;
                            for (String tok : raw.split(",")) {
                                String t = tok.trim().toLowerCase();
                                if (t.isEmpty()) continue;
                                nonEmpty++;
                                boolean isImg = t.startsWith("image/") || t.matches("^\\\\.(png|jpe?g|webp|gif|bmp|heic|avif)$");
                                boolean isVid = t.startsWith("video/") || t.matches("^\\\\.(mp4|webm|mov)$");
                                if (isImg || isVid) {
                                    wantsMediaOnly = true;
                                    if (isVid) wantsImageOnly = false;
                                } else {
                                    wantsMediaOnly = false;
                                    wantsImageOnly = false;
                                    break;
                                }
                            }
                        }
                    }

                    Intent intent;
                    // Android 13+ (API 33+): Use built-in System Photo Picker for image/video inputs (Zero storage permission needed!)
                    if (Build.VERSION.SDK_INT >= 33 && nonEmpty > 0 && wantsMediaOnly) {
                        intent = new Intent(MediaStore.ACTION_PICK_IMAGES);
                        if (wantsImageOnly) intent.setType("image/*");
                        if (params != null && params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                            intent.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, MediaStore.getPickImagesMaxLimit());
                        }
                    } else {
                        intent = params != null ? params.createIntent() : new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    }
                    startActivityForResult(intent, FILE_CHOOSER_REQ);
                    return true;
                } catch (Exception e) {
                    try {
                        Intent fallback = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                        fallback.addCategory(Intent.CATEGORY_OPENABLE);
                        fallback.setType("*/*");
                        startActivityForResult(fallback, FILE_CHOOSER_REQ);
                        return true;
                    } catch (Exception e2) {
                        filePathCallback = null;
                        return false;
                    }
                }
            }

            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> {
                    List<String> missing = new ArrayList<>();
                    for (String res : request.getResources()) {
                        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)
                                && ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                            missing.add(Manifest.permission.CAMERA);
                        }
                        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)
                                && ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                            missing.add(Manifest.permission.RECORD_AUDIO);
                        }
                    }
                    if (missing.isEmpty()) {
                        request.grant(request.getResources());
                    } else {
                        pendingWebPermissionRequest = request;
                        ActivityCompat.requestPermissions(MainActivity.this, missing.toArray(new String[0]), WEB_PERM_REQ);
                    }
                });
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                runOnUiThread(() -> {
                    boolean hasFine = ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
                    boolean hasCoarse = ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
                    if (hasFine || hasCoarse) {
                        ensureLocationServiceEnabled();
                        callback.invoke(origin, true, false);
                    } else {
                        pendingGeoOrigin = origin;
                        pendingGeoCallback = callback;
                        ActivityCompat.requestPermissions(
                            MainActivity.this,
                            new String[] { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION },
                            GEO_PERM_REQ
                        );
                    }
                });
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                WebResourceResponse offline = OfflineResourceInterceptor.intercept(MainActivity.this, request);
                if (offline != null) return offline;
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
                if (!scheme.equals("http") && !scheme.equals("https")) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                        return true;
                    } catch (Exception ignored) {}
                }
                ${cfg.externalLinksInBrowser ? `
                String startHost = Uri.parse(START_URL).getHost();
                String targetHost = uri.getHost();
                if (startHost != null && targetHost != null && !targetHost.equalsIgnoreCase(startHost) && !targetHost.endsWith("." + startHost)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                        return true;
                    } catch (Exception ignored) {}
                }` : ""}
                return false;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                String cssJs = "(function(){if(!document.getElementById('sp-native-mobile-css')){var s=document.createElement('style');s.id='sp-native-mobile-css';s.textContent=" + org.json.JSONObject.quote(INJECTED_CSS) + ";(document.head||document.documentElement).appendChild(s);}var m=document.querySelector('meta[name=viewport]');if(m&&m.content.indexOf('viewport-fit=cover')===-1){m.content+=', viewport-fit=cover';}})();";
                view.evaluateJavascript(cssJs, null);
                String bridgeJs = readAssetText("stylepeek_bridge.js");
                if (bridgeJs != null && !bridgeJs.isEmpty()) {
                    view.evaluateJavascript(bridgeJs, null);
                }
                if (!CUSTOM_JS.isEmpty()) {
                    view.evaluateJavascript(CUSTOM_JS, null);
                }
                if (!initialPermissionsRequested) {
                    initialPermissionsRequested = true;
                    view.postDelayed(() -> requestDeclaredRuntimePermissions(), 600);
                }
            }
        });

        webView.loadUrl(START_URL);
    }

    private String readAssetText(String assetName) {
        try (java.io.InputStream is = getAssets().open(assetName);
             java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream()) {
            byte[] buf = new byte[4096];
            int n;
            while ((n = is.read(buf)) != -1) bos.write(buf, 0, n);
            return bos.toString("UTF-8");
        } catch (Exception e) {
            return "";
        }
    }

    private void requestDeclaredRuntimePermissions() {
        List<String> needed = new ArrayList<>();
        ${cfg.permissions?.camera || cfg.plugins?.qrScanner ? `if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) needed.add(Manifest.permission.CAMERA);` : ""}
        ${cfg.permissions?.microphone ? `if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) needed.add(Manifest.permission.RECORD_AUDIO);` : ""}
        ${cfg.permissions?.location ? `if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) needed.add(Manifest.permission.ACCESS_FINE_LOCATION);` : ""}
        ${cfg.permissions?.notifications || cfg.plugins?.fcm || cfg.plugins?.oneSignal ? `if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) needed.add(Manifest.permission.POST_NOTIFICATIONS);` : ""}
        ${cfg.permissions?.storage ? `if (Build.VERSION.SDK_INT < 33 && ContextCompat.checkSelfPermission(this, Manifest.permission.READ_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) needed.add(Manifest.permission.READ_EXTERNAL_STORAGE);` : ""}
        ${cfg.permissions?.bluetooth ? `if (Build.VERSION.SDK_INT >= 31) { if (ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) needed.add(Manifest.permission.BLUETOOTH_CONNECT); if (ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_SCAN) != PackageManager.PERMISSION_GRANTED) needed.add(Manifest.permission.BLUETOOTH_SCAN); }` : ""}
        ${cfg.permissions?.contacts ? `if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) needed.add(Manifest.permission.READ_CONTACTS);` : ""}
        if (!needed.isEmpty()) {
            ActivityCompat.requestPermissions(this, needed.toArray(new String[0]), 2001);
        }
    }

    private void dispatchBiometricResult(boolean ok, String message) {
        if (webView == null) return;
        String js = "window.__STYLEPEEK_BIOMETRIC_OK__=" + (ok ? "true" : "false") + ";" +
            "if(typeof window.onStylePeekBiometricResult==='function'){window.onStylePeekBiometricResult(" + (ok ? "true" : "false") + "," + org.json.JSONObject.quote(message != null ? message : "") + ");}" +
            "window.dispatchEvent(new CustomEvent('stylepeek:biometric',{detail:{ok:" + (ok ? "true" : "false") + ",message:" + org.json.JSONObject.quote(message != null ? message : "") + "}}));";
        webView.evaluateJavascript(js, null);
    }

    ${cfg.plugins?.biometric ? `
    private void showNativeBiometricPrompt(String title, String subtitle) {
        try {
            BiometricManager bm = BiometricManager.from(this);
            int authenticators = BiometricManager.Authenticators.BIOMETRIC_STRONG | BiometricManager.Authenticators.DEVICE_CREDENTIAL;
            if (bm.canAuthenticate(authenticators) != BiometricManager.BIOMETRIC_SUCCESS) {
                dispatchBiometricResult(false, "No fingerprint/face or screen lock enrolled on device");
                return;
            }
            Executor executor = ContextCompat.getMainExecutor(this);
            BiometricPrompt prompt = new BiometricPrompt(this, executor, new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                    super.onAuthenticationSucceeded(result);
                    dispatchBiometricResult(true, "Authenticated");
                }

                @Override
                public void onAuthenticationError(int errorCode, CharSequence errString) {
                    super.onAuthenticationError(errorCode, errString);
                    dispatchBiometricResult(false, errString != null ? errString.toString() : "Biometric error");
                }

                @Override
                public void onAuthenticationFailed() {
                    super.onAuthenticationFailed();
                    dispatchBiometricResult(false, "Biometric mismatch");
                }
            });
            BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                .setTitle(title != null && !title.isEmpty() ? title : "Biometric Unlock")
                .setSubtitle(subtitle != null && !subtitle.isEmpty() ? subtitle : "Confirm Fingerprint or Face")
                .setAllowedAuthenticators(authenticators)
                .build();
            prompt.authenticate(info);
        } catch (Exception e) {
            dispatchBiometricResult(false, e.getMessage() != null ? e.getMessage() : "Biometric failed");
        }
    }` : ""}

    ${cfg.plugins?.fcm ? `
    private void fetchAndExposeFcmToken() {
        try {
            FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
                if (!task.isSuccessful() || task.getResult() == null) return;
                cachedFcmToken = task.getResult();
                if (webView != null) {
                    String js = "window.__STYLEPEEK_FCM_TOKEN__=" + org.json.JSONObject.quote(cachedFcmToken) + ";" +
                        "window.dispatchEvent(new CustomEvent('stylepeek:fcm-token',{detail:{token:" + org.json.JSONObject.quote(cachedFcmToken) + "}}));";
                    webView.post(() -> webView.evaluateJavascript(js, null));
                }
            });
        } catch (Exception ignored) {}
    }` : ""}

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == WEB_PERM_REQ && pendingWebPermissionRequest != null) {
            boolean allGranted = grantResults != null && grantResults.length > 0;
            if (grantResults != null) {
                for (int r : grantResults) {
                    if (r != PackageManager.PERMISSION_GRANTED) { allGranted = false; break; }
                }
            }
            if (allGranted) pendingWebPermissionRequest.grant(pendingWebPermissionRequest.getResources());
            else pendingWebPermissionRequest.deny();
            pendingWebPermissionRequest = null;
        } else if (requestCode == GEO_PERM_REQ && pendingGeoCallback != null) {
            boolean anyGranted = false;
            if (grantResults != null) {
                for (int r : grantResults) {
                    if (r == PackageManager.PERMISSION_GRANTED) { anyGranted = true; break; }
                }
            }
            if (anyGranted) ensureLocationServiceEnabled();
            pendingGeoCallback.invoke(pendingGeoOrigin, anyGranted, false);
            pendingGeoOrigin = null;
            pendingGeoCallback = null;
        }
    }

    private void ensureLocationServiceEnabled() {
        try {
            LocationManager lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
            if (lm == null) return;
            boolean gpsOn = lm.isProviderEnabled(LocationManager.GPS_PROVIDER);
            boolean netOn = lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
            if (gpsOn || netOn) return;
            new AlertDialog.Builder(this)
                .setTitle("Turn On Location")
                .setMessage("Location (GPS) is currently turned off. Turn it on to continue.")
                .setPositiveButton("Turn On", (d, w) -> {
                    try {
                        startActivity(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS));
                    } catch (Exception ignored) {}
                })
                .setNegativeButton("Not Now", null)
                .show();
        } catch (Exception ignored) {}
    }

    private void dispatchQrResult(String value, String error) {
        if (webView == null) return;
        String js = "window.__STYLEPEEK_QR_RESULT__=" + org.json.JSONObject.quote(value != null ? value : "") + ";" +
            "if(typeof window.onStylePeekQrResult==='function'){window.onStylePeekQrResult(" + org.json.JSONObject.quote(value != null ? value : "") + "," + org.json.JSONObject.quote(error != null ? error : "") + ");}" +
            "window.dispatchEvent(new CustomEvent('stylepeek:qr',{detail:{value:" + org.json.JSONObject.quote(value != null ? value : "") + ",error:" + org.json.JSONObject.quote(error != null ? error : "") + "}}));";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == QR_CAMERA_REQ) {
            ${cfg.plugins?.qrScanner ? `if (resultCode == RESULT_OK && data != null && data.getExtras() != null) {
                Object rawBmp = data.getExtras().get("data");
                if (rawBmp instanceof Bitmap) {
                    InputImage img = InputImage.fromBitmap((Bitmap) rawBmp, 0);
                    BarcodeScanning.getClient().process(img)
                        .addOnSuccessListener(barcodes -> {
                            String val = (barcodes != null && !barcodes.isEmpty() && barcodes.get(0).getRawValue() != null)
                                ? barcodes.get(0).getRawValue() : "";
                            dispatchQrResult(val, val.isEmpty() ? "No QR/barcode found" : "");
                        })
                        .addOnFailureListener(e -> dispatchQrResult("", e.getMessage()));
                    return;
                }
            }
            dispatchQrResult("", "QR scan cancelled");` : ""}
            return;
        }
        if (requestCode == FILE_CHOOSER_REQ && filePathCallback != null) {
            Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    private void registerNotificationActionReceiver() {
        try {
            notifActionReceiver = new BroadcastReceiver() {
                @Override
                public void onReceive(Context context, Intent intent) {
                    if (intent == null) return;
                    String actionId = intent.getStringExtra("sp_action_id");
                    int notifId = intent.getIntExtra("sp_notif_id", 0);
                    String replyText = "";
                    Bundle remote = RemoteInput.getResultsFromIntent(intent);
                    if (remote != null) {
                        CharSequence seq = remote.getCharSequence(SP_REMOTE_INPUT_KEY);
                        if (seq != null) replyText = seq.toString();
                    }
                    try {
                        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                        if (nm != null && notifId != 0) nm.cancel(notifId);
                    } catch (Exception ignored) {}
                    if (webView != null) {
                        String js = "if(typeof window.onStylePeekNotificationAction==='function'){window.onStylePeekNotificationAction(" +
                            org.json.JSONObject.quote(actionId != null ? actionId : "") + "," +
                            org.json.JSONObject.quote(replyText) + "," + notifId + ");}" +
                            "window.dispatchEvent(new CustomEvent('stylepeek:notification-action',{detail:{actionId:" +
                            org.json.JSONObject.quote(actionId != null ? actionId : "") + ",replyText:" +
                            org.json.JSONObject.quote(replyText) + ",id:" + notifId + "}}));";
                        webView.post(() -> webView.evaluateJavascript(js, null));
                    }
                }
            };
            IntentFilter filter = new IntentFilter(SP_NOTIF_ACTION_BROADCAST);
            if (Build.VERSION.SDK_INT >= 33) {
                registerReceiver(notifActionReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(notifActionReceiver, filter);
            }
        } catch (Exception ignored) {}
    }

    private Bitmap downloadNotifBitmap(String rawUrl) {
        if (rawUrl == null || !rawUrl.startsWith("http")) return null;
        try {
            java.net.HttpURLConnection conn = (java.net.HttpURLConnection) new java.net.URL(rawUrl).openConnection();
            conn.setConnectTimeout(4000);
            conn.setReadTimeout(5000);
            try (java.io.InputStream is = conn.getInputStream()) {
                return BitmapFactory.decodeStream(is);
            }
        } catch (Exception ignored) {
            return null;
        }
    }

    private void showNativeNotificationFromJson(String jsonSpec) {
        try {
            org.json.JSONObject obj = new org.json.JSONObject(jsonSpec);
            int notifId = obj.optInt("id", (int) (System.currentTimeMillis() % 100000));
            String style = obj.optString("style", "default").toLowerCase();
            String title = obj.optString("title", "${escapeJava(cfg.appName || "Notification")}");
            String body = obj.optString("body", "");
            String accentHex = obj.optString("accentColor", "");
            String imageUrl = obj.optString("imageUrl", "");
            String logoMode = obj.optString("logoMode", "sender");
            String logoUrl = "app".equalsIgnoreCase(logoMode) ? "" : obj.optString("logoUrl", "");

            if (${cfg.notifBackgroundOnly !== false ? "true" : "false"} && MainActivity.isAppInForeground) {
                org.json.JSONObject inApp = new org.json.JSONObject();
                inApp.put("id", notifId);
                inApp.put("style", style);
                inApp.put("title", title);
                inApp.put("body", body);
                inApp.put("logoUrl", logoUrl);
                inApp.put("imageUrl", imageUrl);
                inApp.put("accentColor", accentHex);
                MainActivity.deliverInAppNotification(inApp.toString());
                return;
            }

            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm.getNotificationChannel(SP_NOTIF_CHANNEL_ID) == null) {
                NotificationChannel ch = new NotificationChannel(SP_NOTIF_CHANNEL_ID, "App Notifications", NotificationManager.IMPORTANCE_HIGH);
                ch.enableVibration(true);
                nm.createNotificationChannel(ch);
            }

            Intent launch = new Intent(this, MainActivity.class);
            launch.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int piFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                ? (PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)
                : PendingIntent.FLAG_UPDATE_CURRENT;
            PendingIntent contentPi = PendingIntent.getActivity(this, notifId, launch, piFlags);

            NotificationCompat.Builder b = new NotificationCompat.Builder(this, SP_NOTIF_CHANNEL_ID)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(body)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setContentIntent(contentPi);

            try {
                if (accentHex != null && !accentHex.trim().isEmpty()) {
                    b.setColor(Color.parseColor(accentHex.trim()));
                }
                if ("call".equals(style)) {
                    b.setCategory(NotificationCompat.CATEGORY_CALL);
                    if (accentHex != null && !accentHex.trim().isEmpty()) b.setColorized(true);
                    b.setOngoing(true);
                } else if ("message".equals(style)) {
                    b.setCategory(NotificationCompat.CATEGORY_MESSAGE);
                }
            } catch (Exception ignored) {}

            Bitmap logoBmp = toCircleBitmap(downloadNotifBitmap(logoUrl));
            Bitmap photoBmp = downloadNotifBitmap(imageUrl);
            if (logoBmp != null) b.setLargeIcon(logoBmp);
            else if (photoBmp != null) b.setLargeIcon(photoBmp);
            if (photoBmp != null) {
                b.setStyle(new NotificationCompat.BigPictureStyle().bigPicture(photoBmp).setSummaryText(body));
            } else if (body.length() > 48) {
                b.setStyle(new NotificationCompat.BigTextStyle().bigText(body));
            }

            org.json.JSONArray actions = obj.optJSONArray("actions");
            if (actions != null) {
                for (int i = 0; i < Math.min(actions.length(), 3); i++) {
                    org.json.JSONObject act = actions.optJSONObject(i);
                    if (act == null) continue;
                    String actId = act.optString("id", "act_" + i);
                    String label = act.optString("label", "Action");
                    boolean isReply = act.optBoolean("remoteInput", false);

                    Intent actIntent = new Intent(SP_NOTIF_ACTION_BROADCAST);
                    actIntent.setPackage(getPackageName());
                    actIntent.putExtra("sp_action_id", actId);
                    actIntent.putExtra("sp_notif_id", notifId);
                    int mutFlags = Build.VERSION.SDK_INT >= 31
                        ? (PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE)
                        : PendingIntent.FLAG_UPDATE_CURRENT;
                    PendingIntent actPi = PendingIntent.getBroadcast(this, notifId * 10 + i, actIntent, isReply ? mutFlags : piFlags);

                    NotificationCompat.Action.Builder ab = new NotificationCompat.Action.Builder(0, label, actPi);
                    if (isReply) {
                        RemoteInput ri = new RemoteInput.Builder(SP_REMOTE_INPUT_KEY).setLabel(label).build();
                        ab.addRemoteInput(ri);
                    }
                    b.addAction(ab.build());
                }
            }

            nm.notify(notifId, b.build());
        } catch (Exception ignored) {}
    }

    public static void deliverInAppNotification(String jsonPayload) {
        MainActivity act = activeInstance;
        if (act == null || act.webView == null || jsonPayload == null) return;
        String js = "try{var d=" + jsonPayload + ";" +
            "if(typeof window.onStylePeekInAppNotification==='function'){window.onStylePeekInAppNotification(d);}" +
            "window.dispatchEvent(new CustomEvent('stylepeek:in-app-notification',{detail:d}));}catch(e){}";
        act.webView.post(() -> act.webView.evaluateJavascript(js, null));
    }

    public static Bitmap toCircleBitmap(Bitmap src) {
        if (src == null) return null;
        try {
            int size = Math.min(src.getWidth(), src.getHeight());
            Bitmap out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(out);
            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
            float r = size / 2f;
            canvas.drawCircle(r, r, r, paint);
            paint.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.SRC_IN));
            int sx = (src.getWidth() - size) / 2;
            int sy = (src.getHeight() - size) / 2;
            canvas.drawBitmap(src, new Rect(sx, sy, sx + size, sy + size), new Rect(0, 0, size, size), paint);
            return out;
        } catch (Exception ignored) {
            return src;
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        isAppInForeground = true;
        activeInstance = this;
    }

    @Override
    protected void onPause() {
        isAppInForeground = false;
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (activeInstance == this) activeInstance = null;
        isAppInForeground = false;
        if (notifActionReceiver != null) {
            try { unregisterReceiver(notifActionReceiver); } catch (Exception ignored) {}
            notifActionReceiver = null;
        }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (webView != null) {
            webView.evaluateJavascript("(function(){try{return window.__SP_HANDLE_BACK__?window.__SP_HANDLE_BACK__():'exit';}catch(e){return 'exit';}})()", value -> {
                if (value != null && value.contains("handled")) {
                    return;
                }
                if (webView.canGoBack()) {
                    webView.goBack();
                    return;
                }
                long now = System.currentTimeMillis();
                if (now - lastBackPressMs < 2000L) {
                    MainActivity.super.onBackPressed();
                } else {
                    lastBackPressMs = now;
                    Toast.makeText(MainActivity.this, "Press back again to exit", Toast.LENGTH_SHORT).show();
                }
            });
            return;
        }
        super.onBackPressed();
    }
}
`;
  }

  function buildAndroidManifestXml(pkgId, cfg) {
    const perms = new Set([
      "android.permission.INTERNET",
      "android.permission.ACCESS_NETWORK_STATE"
    ]);
    if (cfg.permissions?.storage) {
      perms.add("android.permission.READ_EXTERNAL_STORAGE");
      perms.add("android.permission.WRITE_EXTERNAL_STORAGE");
    }
    if (cfg.permissions?.media) {
      perms.add("android.permission.READ_MEDIA_IMAGES");
      perms.add("android.permission.READ_MEDIA_VIDEO");
      perms.add("android.permission.READ_MEDIA_AUDIO");
    }
    if (cfg.permissions?.camera || cfg.plugins?.qrScanner) perms.add("android.permission.CAMERA");
    if (cfg.permissions?.microphone) perms.add("android.permission.RECORD_AUDIO");
    if (cfg.permissions?.location) {
      perms.add("android.permission.ACCESS_FINE_LOCATION");
      perms.add("android.permission.ACCESS_COARSE_LOCATION");
    }
    if (cfg.permissions?.notifications || cfg.plugins?.fcm || cfg.plugins?.oneSignal) {
      perms.add("android.permission.POST_NOTIFICATIONS");
    }
    if (cfg.permissions?.contacts) perms.add("android.permission.READ_CONTACTS");
    if (cfg.permissions?.bluetooth) {
      perms.add("android.permission.BLUETOOTH_CONNECT");
      perms.add("android.permission.BLUETOOTH_SCAN");
    }
    if (cfg.permissions?.vibrate || cfg.plugins?.haptics) perms.add("android.permission.VIBRATE");
    if (cfg.permissions?.biometric || cfg.plugins?.biometric) perms.add("android.permission.USE_BIOMETRIC");
    if (cfg.permissions?.wakeLock || cfg.keepScreenOn) perms.add("android.permission.WAKE_LOCK");

    const orientation = cfg.orientation || "portrait";
    const orientationAttr = orientation === "portrait"
      ? '\n            android:screenOrientation="portrait"'
      : orientation === "landscape"
        ? '\n            android:screenOrientation="landscape"'
        : "";

    const sec = cfg.security || {};
    const hardened = sec.zeroEnvHardening !== false;
    const publisher = escapeXml(sec.devName || "StylePeek Developer");
    const versionName = escapeXml(sec.versionName || "1.0.0");

    return `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

${Array.from(perms).map(p => `    <uses-permission android:name="${p}" />`).join("\n")}

    <application
        android:allowBackup="${hardened ? "false" : "true"}"
        android:fullBackupContent="false"
        android:icon="@mipmap/ic_launcher"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:label="${escapeXml(cfg.appName || "StylePeekApp")}"
        android:supportsRtl="true"
        android:networkSecurityConfig="@xml/network_security_config"
        android:usesCleartextTraffic="${hardened ? "false" : "true"}"
        android:theme="@style/Theme.AppCompat.DayNight.NoActionBar">
        <meta-data android:name="com.stylepeek.publisher" android:value="${publisher}" />
        <meta-data android:name="com.stylepeek.release_version" android:value="${versionName}" />
        <meta-data android:name="com.stylepeek.hardened" android:value="${hardened ? "true" : "false"}" />${sec.playAdiSnippet ? `\n        <meta-data android:name="com.google.android.play.adi_registration" android:value="${escapeXml(sec.playAdiSnippet.slice(0, 240))}" />` : ""}
        <activity
            android:name=".MainActivity"
            android:exported="true"${orientationAttr}
            android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>${cfg.plugins?.fcm ? `
        <service
            android:name=".StylePeekFirebaseMessagingService"
            android:exported="false">
            <intent-filter>
                <action android:name="com.google.firebase.MESSAGING_EVENT" />
            </intent-filter>
        </service>` : ""}
    </application>
</manifest>
`;
  }

  function buildFirebaseMessagingServiceJava(pkgId, cfg) {
    const templates = Array.isArray(cfg.notificationTemplates) && cfg.notificationTemplates.length
      ? cfg.notificationTemplates
      : [{
          style: "default",
          accentColor: "",
          title: cfg.appName || "Notification",
          body: "",
          logoUrl: "",
          imageUrl: "",
          actions: [{ id: "mark_read", label: "Mark as Read", remoteInput: false }]
        }];
    const templatesJsonEsc = escapeJava(JSON.stringify(templates));

    return `package ${pkgId};

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.Rect;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.RemoteInput;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Map;

/**
 * Auto-generated by StylePeek from your /notifications HTML/CSS endpoint.
 * Static design tokens (colors, style, default logo, action buttons) are compiled here,
 * while dynamic fields (title, body, imageUrl, logoUrl, accentColor) override live from FCM data.
 */
public class StylePeekFirebaseMessagingService extends FirebaseMessagingService {
    private static final String CHANNEL_ID = "sp_custom_notifications";
    private static final String ACTION_BROADCAST = "${pkgId}.SP_NOTIF_ACTION";
    private static final String REMOTE_INPUT_KEY = "sp_reply_text";
    private static final String COMPILED_TEMPLATES_JSON = "${templatesJsonEsc}";
    private static final boolean ONLY_WHEN_BACKGROUND = ${cfg.notifBackgroundOnly !== false ? "true" : "false"};

    @Override
    public void onNewToken(@NonNull String token) {
        super.onNewToken(token);
        getSharedPreferences("sp_fcm_prefs", Context.MODE_PRIVATE)
            .edit()
            .putString("fcm_token", token)
            .apply();
    }

    private JSONObject findTemplate(String styleKey) {
        try {
            JSONArray arr = new JSONArray(COMPILED_TEMPLATES_JSON);
            JSONObject fallback = arr.length() > 0 ? arr.getJSONObject(0) : new JSONObject();
            if (styleKey != null && !styleKey.isEmpty()) {
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject item = arr.optJSONObject(i);
                    if (item != null && styleKey.equalsIgnoreCase(item.optString("style", ""))) {
                        return item;
                    }
                }
            }
            return fallback;
        } catch (Exception ignored) {
            return new JSONObject();
        }
    }

    private Bitmap fetchBitmap(String rawUrl) {
        if (rawUrl == null || !rawUrl.startsWith("http")) return null;
        try {
            HttpURLConnection conn = (HttpURLConnection) new URL(rawUrl).openConnection();
            conn.setConnectTimeout(4000);
            conn.setReadTimeout(5000);
            try (InputStream is = conn.getInputStream()) {
                return BitmapFactory.decodeStream(is);
            }
        } catch (Exception ignored) {
            return null;
        }
    }

    @Override
    public void onMessageReceived(@NonNull RemoteMessage msg) {
        super.onMessageReceived(msg);
        try {
            Map<String, String> data = msg.getData();
            String style = data.get("style");
            JSONObject tpl = findTemplate(style);
            if (style == null || style.isEmpty()) style = tpl.optString("style", "default");

            String title = data.get("title");
            if ((title == null || title.isEmpty()) && msg.getNotification() != null) title = msg.getNotification().getTitle();
            if (title == null || title.isEmpty()) title = tpl.optString("title", "${escapeJava(cfg.appName || "Notification")}");

            String body = data.get("body");
            if ((body == null || body.isEmpty()) && msg.getNotification() != null) body = msg.getNotification().getBody();
            if (body == null || body.isEmpty()) body = tpl.optString("body", "");

            String accentHex = data.get("accentColor");
            if (accentHex == null || accentHex.isEmpty()) accentHex = tpl.optString("accentColor", "");

            String imageUrl = data.get("imageUrl");
            if (imageUrl == null || imageUrl.isEmpty()) imageUrl = tpl.optString("imageUrl", "");

            String logoMode = data.get("logoMode");
            if (logoMode == null || logoMode.isEmpty()) logoMode = tpl.optString("logoMode", "sender");
            String logoUrl = "app".equalsIgnoreCase(logoMode) ? "" : data.get("logoUrl");
            if (!"app".equalsIgnoreCase(logoMode) && (logoUrl == null || logoUrl.isEmpty())) logoUrl = tpl.optString("logoUrl", "");

            int notifId = (int) (System.currentTimeMillis() % 100000);
            if (data.containsKey("id")) {
                try { notifId = Integer.parseInt(data.get("id")); } catch (Exception ignored) {}
            }

            if (${cfg.notifBackgroundOnly !== false ? "true" : "false"} && MainActivity.isAppInForeground) {
                org.json.JSONObject inApp = new org.json.JSONObject();
                inApp.put("id", notifId);
                inApp.put("style", style);
                inApp.put("title", title);
                inApp.put("body", body);
                inApp.put("logoUrl", logoUrl);
                inApp.put("imageUrl", imageUrl);
                inApp.put("accentColor", accentHex);
                MainActivity.deliverInAppNotification(inApp.toString());
                return;
            }

            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm.getNotificationChannel(CHANNEL_ID) == null) {
                NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "App Notifications", NotificationManager.IMPORTANCE_HIGH);
                ch.enableVibration(true);
                nm.createNotificationChannel(ch);
            }

            Intent launch = new Intent(this, MainActivity.class);
            launch.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int piFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                ? (PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)
                : PendingIntent.FLAG_UPDATE_CURRENT;
            PendingIntent contentPi = PendingIntent.getActivity(this, notifId, launch, piFlags);

            NotificationCompat.Builder b = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(body)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setContentIntent(contentPi);

            try {
                if (accentHex != null && !accentHex.trim().isEmpty()) {
                    b.setColor(Color.parseColor(accentHex.trim()));
                }
                if ("call".equalsIgnoreCase(style)) {
                    b.setCategory(NotificationCompat.CATEGORY_CALL);
                    if (accentHex != null && !accentHex.trim().isEmpty()) b.setColorized(true);
                    b.setOngoing(true);
                } else if ("message".equalsIgnoreCase(style)) {
                    b.setCategory(NotificationCompat.CATEGORY_MESSAGE);
                }
            } catch (Exception ignored) {}

            Bitmap logoBmp = MainActivity.toCircleBitmap(fetchBitmap(logoUrl));
            Bitmap photoBmp = fetchBitmap(imageUrl);
            if (logoBmp != null) b.setLargeIcon(logoBmp);
            else if (photoBmp != null) b.setLargeIcon(photoBmp);
            if (photoBmp != null) {
                b.setStyle(new NotificationCompat.BigPictureStyle().bigPicture(photoBmp).setSummaryText(body));
            } else if (body.length() > 48) {
                b.setStyle(new NotificationCompat.BigTextStyle().bigText(body));
            }

            JSONArray actions = tpl.optJSONArray("actions");
            if (data.containsKey("actions")) {
                try { actions = new JSONArray(data.get("actions")); } catch (Exception ignored) {}
            }
            if (actions != null) {
                for (int i = 0; i < Math.min(actions.length(), 3); i++) {
                    JSONObject act = actions.optJSONObject(i);
                    if (act == null) continue;
                    String actId = act.optString("id", "act_" + i);
                    String label = act.optString("label", "Action");
                    boolean isReply = act.optBoolean("remoteInput", false);

                    Intent actIntent = new Intent(ACTION_BROADCAST);
                    actIntent.setPackage(getPackageName());
                    actIntent.putExtra("sp_action_id", actId);
                    actIntent.putExtra("sp_notif_id", notifId);
                    int mutFlags = Build.VERSION.SDK_INT >= 31
                        ? (PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE)
                        : PendingIntent.FLAG_UPDATE_CURRENT;
                    PendingIntent actPi = PendingIntent.getBroadcast(this, notifId * 10 + i, actIntent, isReply ? mutFlags : piFlags);

                    NotificationCompat.Action.Builder ab = new NotificationCompat.Action.Builder(0, label, actPi);
                    if (isReply) {
                        ab.addRemoteInput(new RemoteInput.Builder(REMOTE_INPUT_KEY).setLabel(label).build());
                    }
                    b.addAction(ab.build());
                }
            }

            nm.notify(notifId, b.build());
        } catch (Exception ignored) {}
    }
}
`;
  }

  function buildNetworkSecurityConfigXml() {
    return `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="false">
        <trust-anchors>
            <certificates src="system" />
        </trust-anchors>
    </base-config>
</network-security-config>
`;
  }

  function buildProguardRules(pkgId) {
    return `# StylePeek R8 / ProGuard Anti-Reverse-Engineering Rules
-repackageclasses 'o'
-allowaccessmodification
-renamesourcefileattribute SourceFile
-keepattributes Signature,*Annotation*

# Keep entry Activity & WebView JS bridge methods
-keep class ${pkgId}.MainActivity { *; }
-keepclassmembers class ${pkgId}.MainActivity$StylePeekNativeBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Strip all verbose/debug logging from release APKs
-assumenosideeffects class android.util.Log {
    public static boolean isLoggable(java.lang.String, int);
    public static int v(...);
    public static int d(...);
    public static int i(...);
}
`;
  }

  async function buildAesGcmConfigJava(pkgId, plaintextJson) {
    const rawKey = crypto.getRandomValues(new Uint8Array(32)); // AES-256
    const iv = crypto.getRandomValues(new Uint8Array(12)); // 96-bit GCM IV
    const mask = crypto.getRandomValues(new Uint8Array(32));
    const maskedKey = rawKey.map((b, i) => b ^ mask[i]);

    const cryptoKey = await crypto.subtle.importKey("raw", rawKey, { name: "AES-GCM" }, false, ["encrypt"]);
    const cipherBuf = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, tagLength: 128 },
      cryptoKey,
      new TextEncoder().encode(plaintextJson)
    );
    const cipherBytes = new Uint8Array(cipherBuf);
    const toJavaBytes = (arr) => Array.from(arr).map((b) => `(byte)0x${b.toString(16).padStart(2, "0")}`).join(", ");

    return `package ${pkgId};

import java.nio.charset.StandardCharsets;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

public final class ObfuscatedConfig {
    private static final byte[] SHARD_A = new byte[] { ${toJavaBytes(maskedKey)} };
    private static final byte[] SHARD_B = new byte[] { ${toJavaBytes(mask)} };
    private static final byte[] IV = new byte[] { ${toJavaBytes(iv)} };
    private static final byte[] CIPHER = new byte[] { ${toJavaBytes(cipherBytes)} };

    public static String decryptConfigJson() {
        try {
            byte[] key = new byte[SHARD_A.length];
            for (int i = 0; i < SHARD_A.length; i++) {
                key[i] = (byte) (SHARD_A[i] ^ SHARD_B[i]);
            }
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, IV));
            byte[] plain = cipher.doFinal(CIPHER);
            return new String(plain, StandardCharsets.UTF_8);
        } catch (Exception e) {
            return "{}";
        }
    }
}
`;
  }

  /**
   * Generates a valid compiled WebAssembly (.wasm) binary exporting:
   * - unmask(byte: i32, key: i32) -> i32  (i32.xor)
   * - verify(hash: i32, expected: i32) -> i32  (i32.eq)
   */
  function buildSpGuardWasmBytes() {
    return new Uint8Array([
      0x00, 0x61, 0x73, 0x6d, // \0asm
      0x01, 0x00, 0x00, 0x00, // version 1
      // Type section (id=1): 1 type (i32, i32) -> i32
      0x01, 0x07, 0x01, 0x60, 0x02, 0x7f, 0x7f, 0x01, 0x7f,
      // Function section (id=3): 2 funcs of type 0
      0x03, 0x03, 0x02, 0x00, 0x00,
      // Export section (id=7): "unmask" -> func 0, "verify" -> func 1
      0x07, 0x13, 0x02,
      0x06, 0x75, 0x6e, 0x6d, 0x61, 0x73, 0x6b, 0x00, 0x00,
      0x06, 0x76, 0x65, 0x72, 0x69, 0x66, 0x79, 0x00, 0x01,
      // Code section (id=10):
      0x0a, 0x11, 0x02,
      // func 0: local.get 0; local.get 1; i32.xor; end
      0x07, 0x00, 0x20, 0x00, 0x20, 0x01, 0x73, 0x0b,
      // func 1: local.get 0; local.get 1; i32.eq; end
      0x07, 0x00, 0x20, 0x00, 0x20, 0x01, 0x46, 0x0b
    ]);
  }

  function buildSpGuardLoaderJs() {
    return `/* StylePeek WebAssembly Origin & Config Guard (sp_guard.js) */
(async function () {
  try {
    const allowed = ["appassets.androidplatform.net", "localhost", "127.0.0.1"];
    const res = await fetch("./sp_guard.wasm");
    const { instance } = await WebAssembly.instantiate(await res.arrayBuffer());
    const { unmask, verify } = instance.exports;
    const hostOk = allowed.includes(location.hostname) ? 1 : 0;
    window.__SP_WASM_GUARD__ = {
      verified: Boolean(verify(hostOk, 1)),
      decodeBytes: (bytes, key) => new TextDecoder().decode(new Uint8Array(bytes.map((b, i) => unmask(b, key[i % key.length]))))
    };
  } catch (e) {
    window.__SP_WASM_GUARD__ = { verified: false };
  }
})();
`;
  }

  function buildGradleFiles(pkgId, cfg) {
    const hasFirebase = Boolean(cfg.plugins?.fcm || cfg.plugins?.firebaseAnalytics);
    const deps = [
      `    implementation platform('org.jetbrains.kotlin:kotlin-bom:1.8.22')`,
      `    implementation 'androidx.appcompat:appcompat:1.6.1'`,
      `    implementation 'androidx.core:core:1.12.0'`,
      `    implementation 'androidx.webkit:webkit:1.11.0'`
    ];
    if (hasFirebase) {
      deps.push(`    implementation platform('com.google.firebase:firebase-bom:33.5.1')`);
    }
    if (cfg.plugins?.fcm) deps.push(`    implementation 'com.google.firebase:firebase-messaging'`);
    if (cfg.plugins?.firebaseAnalytics) deps.push(`    implementation 'com.google.firebase:firebase-analytics'`);
    if (cfg.plugins?.oneSignal) deps.push(`    implementation 'com.onesignal:OneSignal:[5.1.0, 5.1.99]'`);
    if (cfg.plugins?.biometric) deps.push(`    implementation 'androidx.biometric:biometric:1.1.0'`);
    if (cfg.plugins?.qrScanner) deps.push(`    implementation 'com.google.mlkit:barcode-scanning:17.3.0'`);

    const sec = cfg.security || {};
    const enableR8 = sec.enableR8 !== false;
    const versionCode = Math.max(1, Number(sec.versionCode) || 1);
    const versionName = escapeJava(sec.versionName || "1.0.0");

    const appGradle = `plugins {
    id 'com.android.application'${hasFirebase && cfg.googleServicesJson ? "\n    id 'com.google.gms.google-services'" : ""}
}

def keystorePropsFile = rootProject.file("keystore.properties")
def keystoreProps = new Properties()
if (keystorePropsFile.exists()) {
    keystoreProps.load(new FileInputStream(keystorePropsFile))
}
def resolvedVersionCode = keystoreProps['versionCode'] ? keystoreProps['versionCode'].toInteger() : ${versionCode}

android {
    namespace "${pkgId}"
    compileSdk 34

    buildFeatures {
        buildConfig true
    }

    defaultConfig {
        applicationId "${pkgId}"
        minSdk 24
        targetSdk 34
        versionCode resolvedVersionCode
        versionName "${versionName}"
    }

    signingConfigs {
        release {
            if (keystorePropsFile.exists()) {
                storeFile file(keystoreProps['storeFile'])
                storePassword keystoreProps['storePassword']
                keyAlias keystoreProps['keyAlias']
                keyPassword keystoreProps['keyPassword']
            }
        }
    }

    buildTypes {
        release {
            minifyEnabled ${enableR8 ? "true" : "false"}
            shrinkResources ${enableR8 ? "true" : "false"}
            proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'
            if (keystorePropsFile.exists()) {
                signingConfig signingConfigs.release
            }
        }
    }

    aaptOptions {
        // PNPMAndroid invariant: preserve _next/ folders while excluding .env & keystores from APK
        ignoreAssetsPattern '!.svn:!.git:!.ds_store:!*.scc:.*:!CVS:!thumbs.db:!picasa.ini:!*~:.env*:.env:*.jks:*.keystore:keystore.properties'
    }

    packagingOptions {
        resources {
            excludes += ['**/.env*', '**/*.env', '**/META-INF/.env*', '**/*.jks', '**/*.keystore', '**/keystore.properties']
        }
    }
}

// Hardening Guard: purge any accidental .env or keystore files from assets before building APK
tasks.register('purgeSensitiveAssets') {
    doLast {
        fileTree(dir: 'src/main/assets', includes: ['**/.env*', '**/*.env', '**/*.jks', '**/*.keystore', '**/keystore.properties']).each { f ->
            logger.warn("StylePeek Security Guard removed sensitive file from APK assets: " + f.name)
            f.delete()
        }
    }
}
preBuild.dependsOn(purgeSensitiveAssets)

dependencies {
${deps.join("\n")}
}
`;

    const rootGradle = `buildscript {
    repositories {
        google()
        mavenCentral()
    }
    dependencies {
        classpath 'com.android.tools.build:gradle:8.5.2'${hasFirebase && cfg.googleServicesJson ? "\n        classpath 'com.google.gms:google-services:4.4.2'" : ""}
    }
}

allprojects {
    repositories {
        google()
        mavenCentral()
    }
}
`;

    return { appGradle, rootGradle };
  }

  function buildAdbDeployScripts(pkgId, cfg) {
    const isWireless = cfg.adbMode === "wireless";
    const adbTarget = (cfg.adbAddress || "").trim();
    const pairAddr = (cfg.adbPairAddress || "").trim();
    const pairCode = (cfg.adbPairCode || "").trim();
    const sec = cfg.security || {};
    const isRelease = sec.buildType !== "debug";
    const devName = (sec.devName || "StylePeek Developer").replace(/"/g, "");
    const devOrg = (sec.devOrg || "Independent").replace(/"/g, "");
    const devCountry = (sec.devCountry || "US").replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase() || "US";
    const gradleTask = isRelease ? "assembleRelease" : "assembleDebug";
    const apkRelPath = isRelease
      ? "app\\build\\outputs\\apk\\release\\app-release.apk"
      : "app\\build\\outputs\\apk\\debug\\app-debug.apk";

    const ps1 = `# StylePeek Local Android APK Builder & ADB Installer (${cfg.appName || "App"})
$ErrorActionPreference = "Stop"
Write-Host "=== StylePeek Android Builder (${cfg.appName || "App"} - ${isRelease ? "SIGNED RELEASE + R8" : "DEBUG"}) ===" -ForegroundColor Cyan

# 1. Locate Android SDK & ADB
$statusFile = Join-Path $PSScriptRoot "build_status.json"
function Write-SpStatus([string]$state, [int]$pct, [string]$msg) {
    try {
        @{ state = $state; percent = $pct; message = $msg; updatedAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() } | ConvertTo-Json -Compress | Set-Content -Path $statusFile -Encoding UTF8
    } catch {}
}
Write-SpStatus "building" 40 "Preparing Android SDK & signing key..."

$sdkDir = if ($env:ANDROID_HOME -and (Test-Path $env:ANDROID_HOME)) { $env:ANDROID_HOME } elseif (Test-Path (Join-Path $env:LOCALAPPDATA "Android\\Sdk")) { Join-Path $env:LOCALAPPDATA "Android\\Sdk" } else { "" }
$adb = Get-Command adb -ErrorAction SilentlyContinue
if (-not $adb) {
    $sdkAdb = if ($sdkDir) { Join-Path $sdkDir "platform-tools\\adb.exe" } else { "" }
    if ($sdkAdb -and (Test-Path $sdkAdb)) { $adb = $sdkAdb }
    else { throw "ADB not found. Install Android SDK Platform-Tools first." }
} else {
    $adb = $adb.Source
}

Set-Location "$PSScriptRoot"

# 1b. Package Manager Pre-Build Check (catch frontend/TS/Vite/Next errors BEFORE Android Gradle!)
if (Test-Path ".\\package.json") {
    Write-Host "[Pre-Build] package.json detected - running 'pnpm run build' first..." -ForegroundColor Cyan
    pnpm run build
    if ($LASTEXITCODE -ne 0) { throw "Frontend 'pnpm run build' failed. Fix errors above before building APK." }
} elseif (Test-Path "..\\package.json") {
    Write-Host "[Pre-Build] Parent package.json detected - running 'pnpm run build' first..." -ForegroundColor Cyan
    Push-Location ".."
    pnpm run build
    $buildCode = $LASTEXITCODE
    Pop-Location
    if ($buildCode -ne 0) { throw "Frontend 'pnpm run build' failed. Fix errors above before building APK." }
}

# 1c. Quick JS syntax validation on bundled web assets (if Node is installed)
if (Get-Command node -ErrorAction SilentlyContinue) {
    $jsAssets = Get-ChildItem -Path "$PSScriptRoot\\android\\app\\src\\main\\assets\\public" -Filter "*.js" -Recurse -ErrorAction SilentlyContinue
    foreach ($jf in $jsAssets) {
        node --check $jf.FullName
        if ($LASTEXITCODE -ne 0) { throw "JS syntax error in $($jf.Name) - fix before Android build." }
    }
}

Set-Location "$PSScriptRoot\\android"
if ($sdkDir -and -not (Test-Path "local.properties")) {
    ("sdk.dir=" + ($sdkDir -replace '\\\\', '\\\\')) | Set-Content -Path "local.properties" -Encoding ASCII
}
if (-not (Test-Path ".\\gradlew.bat")) {
    $refWrapper = "C:\\Users\\yuze2\\Documents\\antigravity\\lucid-faraday\\PNPMAndroid\\pnpm-android-skill\\android"
    if (Test-Path (Join-Path $refWrapper "gradlew.bat")) {
        Copy-Item (Join-Path $refWrapper "gradlew.bat") ".\\gradlew.bat" -Force
        Copy-Item (Join-Path $refWrapper "gradle") ".\\gradle" -Recurse -Force
    }
}
${isRelease ? `
# 2. Persistent Per-App Release Keystore + Auto VersionCode Bump (Seamless In-Place Updates!)
$ksVault = Join-Path $env:USERPROFILE ".stylepeek-keystores"
if (-not (Test-Path $ksVault)) { New-Item -ItemType Directory -Path $ksVault -Force | Out-Null }
$ksFile = Join-Path $ksVault "${pkgId}.jks"
$ksPassFile = Join-Path $ksVault "${pkgId}.pass"
$verFile = Join-Path $ksVault "${pkgId}.version"
$ksProps = Join-Path "$PSScriptRoot\\android" "keystore.properties"

if (-not (Test-Path $ksFile)) {
    Write-Host "Generating persistent 2048-bit RSA signing key for ${pkgId} (reused on all future updates)..." -ForegroundColor Cyan
    $bytes = New-Object byte[] 18
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $pass = [Convert]::ToBase64String($bytes) -replace '[^a-zA-Z0-9]', 'A'
    $dname = "CN=${devName}, O=${devOrg}, C=${devCountry}"
    $prevKsEap = $ErrorActionPreference; $ErrorActionPreference = "Continue"
    & keytool -genkeypair -v -keystore $ksFile -alias stylepeek_release -keyalg RSA -keysize 2048 -validity 10000 -storepass $pass -keypass $pass -dname $dname 2>&1 | Out-Null
    $ksExit = $LASTEXITCODE
    $ErrorActionPreference = $prevKsEap
    if ($ksExit -ne 0 -and -not (Test-Path $ksFile)) { throw "keytool failed to create signing keystore (exit $ksExit)" }
    Set-Content -Path $ksPassFile -Value $pass -Encoding ASCII
    Set-Content -Path $verFile -Value "1" -Encoding ASCII
    $nextVer = 1
} else {
    $pass = (Get-Content -Path $ksPassFile -Raw).Trim()
    $curVer = if (Test-Path $verFile) { [int]((Get-Content -Path $verFile -Raw).Trim()) } else { 1 }
    $nextVer = $curVer + 1
    Set-Content -Path $verFile -Value "$nextVer" -Encoding ASCII
    Write-Host "Reusing persistent signing key for ${pkgId} - bumping versionCode to $nextVer for in-place app update!" -ForegroundColor Green
}

$ksEscaped = $ksFile -replace '\\\\', '/'
@"
storeFile=$ksEscaped
storePassword=$pass
keyAlias=stylepeek_release
keyPassword=$pass
versionCode=$nextVer
"@ | Set-Content -Path $ksProps -Encoding ASCII
` : ""}

Write-SpStatus "building" 48 "Compiling APK with shared Gradle cache..."

# 3. Build ${isRelease ? "Signed Release" : "Debug"} APK (using persistent build cache + daemon)
$gradleArgs = @("${gradleTask}", "--build-cache", "--parallel", "--daemon")
if (Test-Path ".\\gradlew.bat") {
    & .\\gradlew.bat @gradleArgs
} elseif (Get-Command gradle -ErrorAction SilentlyContinue) {
    gradle @gradleArgs
} else {
    Write-SpStatus "error" 100 "Gradle wrapper missing. Open android folder in Android Studio once."
    Write-Host "Open the 'android' folder in Android Studio once to generate gradlew, or install Gradle." -ForegroundColor Yellow
    exit 1
}
if ($LASTEXITCODE -ne 0) {
    Write-SpStatus "error" 100 "Gradle build failed (exit $LASTEXITCODE). Check PowerShell window."
    exit $LASTEXITCODE
}

$apkPath = Join-Path "$PSScriptRoot\\android" "${apkRelPath}"
if (-not (Test-Path $apkPath)) {
    Write-SpStatus "error" 100 "APK not found at $apkPath"
    throw "APK not found at $apkPath"
}

# 4. Connect Device (${isWireless ? "Wireless ADB" : "Wired USB"})
${isWireless ? `
$target = "${adbTarget}"
if (-not $target) { $target = Read-Host "Enter phone Wireless ADB IP:PORT (e.g. 192.168.1.42:5555)" }
${pairAddr && pairCode ? `& $adb pair "${pairAddr}" "${pairCode}"` : ""}
Write-SpStatus "waiting_for_device" 75 "Connecting to phone over Wi-Fi ($target)..."
Write-Host "Connecting via Wireless ADB to $target..." -ForegroundColor Cyan
& $adb connect $target
Write-SpStatus "installing" 88 "Installing APK onto phone..."
$prevEap = $ErrorActionPreference; $ErrorActionPreference = "Continue"
$installOut = & $adb -s $target install -r $apkPath 2>&1 | Out-String
$adbExit = $LASTEXITCODE
$ErrorActionPreference = $prevEap
if ($adbExit -ne 0 -and $installOut -match "INSTALL_FAILED_UPDATE_INCOMPATIBLE") {
    Write-Host "Old test signature detected - migrating once to persistent StylePeek keystore..." -ForegroundColor Yellow
    & $adb -s $target uninstall ${pkgId} | Out-Null
    & $adb -s $target install -r $apkPath
} elseif ($adbExit -ne 0) {
    Write-SpStatus "error" 100 "Install failed: $installOut"
    throw $installOut
}
& $adb -s $target shell monkey -p ${pkgId} -c android.intent.category.LAUNCHER 1
` : `
Write-SpStatus "waiting_for_device" 75 "APK ready! Plug in your phone via USB to install automatically..."
Write-Host "APK built! Waiting for your phone via USB (USB Debugging ON)..." -ForegroundColor Cyan
& $adb devices
& $adb wait-for-device
Start-Sleep -Seconds 2
Write-SpStatus "installing" 88 "Phone detected! Installing APK onto your phone..."
$adbExit = 1
$installOut = ""
for ($try = 1; $try -le 3; $try++) {
    $prevEap = $ErrorActionPreference; $ErrorActionPreference = "Continue"
    $installOut = & $adb install -r $apkPath 2>&1 | Out-String
    $adbExit = $LASTEXITCODE
    $ErrorActionPreference = $prevEap
    if ($adbExit -eq 0) { break }
    if ($installOut -match "INSTALL_FAILED_UPDATE_INCOMPATIBLE") {
        Write-Host "Old test signature detected - migrating once to persistent StylePeek keystore..." -ForegroundColor Yellow
        & $adb uninstall ${pkgId} | Out-Null
        $prevEap2 = $ErrorActionPreference; $ErrorActionPreference = "Continue"
        $installOut = & $adb install -r $apkPath 2>&1 | Out-String
        $adbExit = $LASTEXITCODE
        $ErrorActionPreference = $prevEap2
        if ($adbExit -eq 0) { break }
    }
    if ($try -lt 3) {
        Write-Host "Install attempt $try failed - retrying in 2s..." -ForegroundColor Yellow
        Start-Sleep -Seconds 2
    }
}
if ($adbExit -ne 0) {
    $cleanErr = ($installOut -replace "Performing Streamed Install", "").Trim()
    Write-SpStatus "error" 100 "Install failed: $cleanErr"
    throw "ADB install failed: $cleanErr"
}
& $adb shell monkey -p ${pkgId} -c android.intent.category.LAUNCHER 1
`}
Write-SpStatus "done" 100 "Installed and launched ${cfg.appName || "App"} on your phone!"
Write-Host "Installed and launched ${cfg.appName || "App"} on your phone!" -ForegroundColor Green
`;

    const bat = `@echo off
powershell -ExecutionPolicy Bypass -File "%~dp0install_to_phone.ps1"
pause
`;
    return { ps1, bat };
  }

  function normalizeZipPath(p) {
    const parts = [];
    for (const seg of (p || "").replace(/\\/g, "/").split("/")) {
      if (!seg || seg === ".") continue;
      if (seg === "..") parts.pop();
      else parts.push(seg);
    }
    return parts.join("/");
  }

  async function generateOfflineAndroidAppZip(sourceWebZip, appNameOrConfig = "OfflineWebApp") {
    const cfg = (typeof appNameOrConfig === "object" && appNameOrConfig !== null)
      ? appNameOrConfig
      : { appName: String(appNameOrConfig || "OfflineWebApp"), mode: "offline" };

    const cleanAppName = (cfg.appName || "OfflineWebApp").replace(/[^a-zA-Z0-9 _-]/g, "").trim() || "OfflineWebApp";
    const fileSlug = cleanAppName.replace(/[^a-zA-Z0-9_-]/g, "") || "OfflineWebApp";
    const pkgId = (cfg.packageId && /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(cfg.packageId))
      ? cfg.packageId
      : `com.stylepeek.${sanitizePackageSegment(fileSlug)}`;
    const pkgPath = pkgId.replace(/\./g, "/");
    const outZip = new JSZip();

    const mobileCss = buildMobileCssInjection(cfg);

    // 1. Copy website files into android/app/src/main/assets/public/ (when bundling offline)
    if (sourceWebZip && sourceWebZip.files) {
      const entries = [];
      for (const [rawPath, zipObj] of Object.entries(sourceWebZip.files)) {
        if (zipObj.dir) continue;
        entries.push({ norm: normalizeZipPath(rawPath), zipObj });
      }
      const firstSegs = new Set(entries.map(e => e.norm.split("/")[0]));
      const stripPrefix = firstSegs.size === 1 && entries.some(e => e.norm.includes("/"))
        ? Array.from(firstSegs)[0] + "/"
        : "";

      for (const { norm, zipObj } of entries) {
        const rel = stripPrefix && norm.startsWith(stripPrefix) ? norm.slice(stripPrefix.length) : norm;
        if (!rel) continue;
        if (rel.toLowerCase().endsWith(".html") || rel.toLowerCase().endsWith(".htm")) {
          let html = await zipObj.async("string");
          if (!/viewport-fit=cover/i.test(html)) {
            if (/<meta[^>]+name=["']viewport["'][^>]*>/i.test(html)) {
              html = html.replace(/(<meta[^>]+name=["']viewport["'][^>]+content=["'][^"']*)(["'])/i, "$1, viewport-fit=cover$2");
            } else if (/<head[^>]*>/i.test(html)) {
              html = html.replace(/<head[^>]*>/i, '$&\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">');
            }
          }
          if (/<\/head>/i.test(html)) {
            html = html.replace(/<\/head>/i, `<style id="sp-android-native-ux">${mobileCss}</style>\n</head>`);
          } else {
            html = `<style id="sp-android-native-ux">${mobileCss}</style>\n` + html;
          }
          outZip.file(`android/app/src/main/assets/public/${rel}`, html);
        } else {
          const bytes = await zipObj.async("uint8array");
          outZip.file(`android/app/src/main/assets/public/${rel}`, bytes);
        }
      }
    } else if (cfg.mode === "live") {
      // Minimal offline fallback page when in live URL wrapper mode
      outZip.file(
        "android/app/src/main/assets/public/offline.html",
        `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>body{font-family:system-ui;display:grid;place-items:center;min-height:100vh;margin:0;background:#0f172a;color:#f8fafc;text-align:center;padding:24px}</style></head><body><div><h2>Offline</h2><p>Reconnect to load ${escapeXml(cleanAppName)}.</p></div></body></html>`
      );
    }

    // 2. Generate Favicon -> Android mipmap icons
    const iconSizes = [
      ["mipmap-mdpi", 48],
      ["mipmap-hdpi", 72],
      ["mipmap-xhdpi", 96],
      ["mipmap-xxhdpi", 144],
      ["mipmap-xxxhdpi", 192]
    ];
    const splashBg = cfg.splashBgLight || cfg.statusBarBg || "#000000";
    const isCustomIcon = Boolean(cfg.isCustomIcon);
    for (const [folder, px] of iconSizes) {
      const sq = await renderIconPngBytes(cfg.iconDataUrl, px, false, splashBg, isCustomIcon);
      const rd = await renderIconPngBytes(cfg.iconDataUrl, px, true, splashBg, isCustomIcon);
      if (sq) outZip.file(`android/app/src/main/res/${folder}/ic_launcher.png`, sq);
      if (rd) outZip.file(`android/app/src/main/res/${folder}/ic_launcher_round.png`, rd);
    }
    const storeIcon = await renderIconPngBytes(cfg.iconDataUrl, 512, false, splashBg, isCustomIcon);
    if (storeIcon) outZip.file("android/app/src/main/ic_launcher-playstore.png", storeIcon);

    // 3. Java sources, layout, manifest, Gradle, and optional google-services.json
    outZip.file(`android/app/src/main/java/${pkgPath}/OfflineResourceInterceptor.java`, buildOfflineInterceptorJava(pkgId));
    outZip.file(`android/app/src/main/java/${pkgPath}/MainActivity.java`, buildMainActivityJava(pkgId, cfg));
    if (cfg.plugins?.fcm) {
      outZip.file(`android/app/src/main/java/${pkgPath}/StylePeekFirebaseMessagingService.java`, buildFirebaseMessagingServiceJava(pkgId, cfg));
    }
    outZip.file(
      "android/app/src/main/res/layout/activity_main.xml",
      `<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/root_container"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="${escapeXml(cfg.statusBarBg || "#000000")}">
    <WebView
        android:id="@+id/webview"
        android:layout_width="match_parent"
        android:layout_height="match_parent" />
</FrameLayout>
`
    );
    outZip.file("android/app/src/main/AndroidManifest.xml", buildAndroidManifestXml(pkgId, cfg));

    const { appGradle, rootGradle } = buildGradleFiles(pkgId, cfg);
    outZip.file("android/build.gradle", rootGradle);
    outZip.file("android/app/build.gradle", appGradle);
    outZip.file("android/app/proguard-rules.pro", buildProguardRules(pkgId));
    outZip.file("android/app/src/main/res/xml/network_security_config.xml", buildNetworkSecurityConfigXml(cfg));
    outZip.file("android/.gitignore", "keystore.properties\n*.jks\n*.keystore\n.env\n.env.*\n.gradle/\nbuild/\napp/build/\n");
    outZip.file("android/settings.gradle", `rootProject.name = "${escapeJava(fileSlug)}"\ninclude ':app'\nbuildCache {\n    local {\n        directory = new File(System.getProperty('user.home'), '.stylepeek-gradle-cache')\n    }\n}\n`);
    outZip.file("android/gradle.properties", "org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8\norg.gradle.daemon=true\norg.gradle.parallel=true\norg.gradle.caching=true\norg.gradle.configureondemand=true\nandroid.useAndroidX=true\nandroid.enableJetifier=false\n");

    if (cfg.googleServicesJson && cfg.googleServicesJson.trim()) {
      outZip.file("android/app/google-services.json", cfg.googleServicesJson.trim());
    }
    if (cfg.security?.playAdiSnippet && cfg.security.playAdiSnippet.trim()) {
      outZip.file("android/app/src/main/assets/adi-registration.properties", cfg.security.playAdiSnippet.trim() + "\n");
    }

    // 3b. Median.co / PNPMAndroid declarative appConfig.json + AES-256-GCM ObfuscatedConfig.java + WebAssembly Guard
    const appConfigJson = {
      general: {
        appName: cleanAppName,
        packageId: pkgId,
        screenOrientation: { androidPhone: cfg.orientation || "portrait", androidTablet: cfg.orientation || "portrait" },
        keepScreenOn: Boolean(cfg.keepScreenOn)
      },
      styling: {
        androidStatusBarStyle: cfg.statusBarStyle || "dark",
        androidStatusBarBackgroundColor: cfg.statusBarBg || "#000000",
        androidSystemNavBarColor: cfg.navBarBg || "#000000"
      },
      services: {
        firebaseMessaging: { active: Boolean(cfg.plugins?.fcm) },
        firebaseAnalytics: { active: Boolean(cfg.plugins?.firebaseAnalytics) },
        oneSignalV5: { active: Boolean(cfg.plugins?.oneSignal) },
        haptics: { active: Boolean(cfg.plugins?.haptics) },
        biometric: { active: Boolean(cfg.plugins?.biometric) },
        barcode: { active: Boolean(cfg.plugins?.qrScanner) },
        share: { active: Boolean(cfg.plugins?.share) }
      }
    };
    outZip.file("android/app/src/main/assets/appConfig.json", JSON.stringify(appConfigJson, null, 2));
    outZip.file("android/app/src/main/assets/stylepeek_bridge.js", buildStylePeekBridgeJs(cfg));

    // Encrypt all plugin tokens/IDs using AES-256-GCM (never stored plaintext in assets or strings.xml)
    if (cfg.security?.enableWasmEncrypt !== false) {
      const secretPayload = JSON.stringify({
        oneSignalAppId: cfg.pluginTokens?.oneSignalAppId || "",
        fcmSenderId: cfg.pluginTokens?.fcmSenderId || "",
        firebaseMeasurementId: cfg.pluginTokens?.firebaseMeasurementId || "",
        customPluginToken: cfg.pluginTokens?.customPluginToken || ""
      });
      const obfuscatedJava = await buildAesGcmConfigJava(pkgId, secretPayload);
      outZip.file(`android/app/src/main/java/${pkgPath}/ObfuscatedConfig.java`, obfuscatedJava);
      outZip.file("android/app/src/main/assets/public/sp_guard.wasm", buildSpGuardWasmBytes());
      outZip.file("android/app/src/main/assets/public/sp_guard.js", buildSpGuardLoaderJs());
    }

    // 3c. Backend-Agnostic JSON Server-Driven UI (SDUI) Bridge + Optional Starter Backend
    const backendApiUrl = (cfg.backend?.apiUrl || "").trim();
    const backendTemplate = cfg.backend?.template || "none";
    if (backendApiUrl || backendTemplate !== "none") {
      const sduiJs = `/* StylePeek Safe JSON Server-Driven UI (SDUI) Client — Zero eval(), Zero remote HTML */
(function () {
  window.STYLEPEEK_API_BASE = ${JSON.stringify(backendApiUrl)};
  async function renderSdui(endpointPath, mountSelector) {
    const base = (window.STYLEPEEK_API_BASE || "").replace(/\\/+$/, "");
    const url = /^https?:\\/\\//i.test(endpointPath) ? endpointPath : (base + "/" + String(endpointPath || "").replace(/^\\/+/, ""));
    const mount = typeof mountSelector === "string" ? document.querySelector(mountSelector) : mountSelector;
    if (!url || !mount) return null;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (!ct.includes("application/json")) {
      throw new Error("[StylePeek SDUI] Blocked non-JSON response (" + ct + ") for Play/App Store compliance.");
    }
    const payload = await res.json();
    const blocks = Array.isArray(payload.blocks) ? payload.blocks : [];
    mount.textContent = "";
    blocks.forEach((b) => {
      if (b.visible === false) return;
      const card = document.createElement("div");
      card.className = "sp-sdui-block sp-sdui-" + String(b.type || "card").replace(/[^a-z0-9_-]/gi, "");
      if (b.style && typeof b.style === "object") {
        Object.entries(b.style).forEach(([k, v]) => {
          if (/^(background|color|padding|margin|borderRadius|fontSize|gap)$/.test(k)) card.style[k] = String(v);
        });
      }
      if (b.image) {
        const img = document.createElement("img");
        img.src = String(b.image);
        img.alt = String(b.title || "");
        img.style.maxWidth = "100%";
        card.appendChild(img);
      }
      if (b.title) {
        const h = document.createElement("h3");
        h.textContent = String(b.title);
        card.appendChild(h);
      }
      if (b.body) {
        const p = document.createElement("p");
        p.textContent = String(b.body);
        card.appendChild(p);
      }
      mount.appendChild(card);
    });
    return payload;
  }
  window.StylePeekSDUI = { render: renderSdui };
})();
`;
      outZip.file("android/app/src/main/assets/public/sp_sdui.js", sduiJs);

      if (backendTemplate === "python-fastapi") {
        outZip.file("backend-starter/main.py", `from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="StylePeek JSON SDUI Backend")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET", "POST"], allow_headers=["*"])

@app.get("/api/ui/home")
def get_home_blocks():
    return {
        "version": 1,
        "blocks": [
            {"type": "banner", "title": "Live Update from Python", "body": "Rendered locally from pure JSON (Play Store & Apple 2.5.2 safe).", "visible": True},
            {"type": "card", "title": "Dynamic Card", "body": "Edit this JSON on your server to update the app without rebuilding.", "visible": True}
        ]
    }
`);
      } else if (backendTemplate === "typescript-hono") {
        outZip.file("backend-starter/server.ts", `import { Hono } from "hono";
import { cors } from "hono/cors";

const app = new Hono();
app.use("*", cors());

app.get("/api/ui/home", (c) =>
  c.json({
    version: 1,
    blocks: [
      { type: "banner", title: "Live Update from TypeScript", body: "Rendered locally from pure JSON (Play Store & Apple 2.5.2 safe).", visible: true },
      { type: "card", title: "Dynamic Card", body: "Edit this JSON on your server to update the app without rebuilding.", visible: true }
    ]
  })
);

export default app;
`);
      } else if (backendTemplate === "php-json") {
        outZip.file("backend-starter/api.php", `<?php
header("Content-Type: application/json; charset=utf-8");
header("Access-Control-Allow-Origin: *");
echo json_encode([
  "version" => 1,
  "blocks" => [
    ["type" => "banner", "title" => "Live Update from PHP", "body" => "Rendered locally from pure JSON (Play Store & Apple 2.5.2 safe).", "visible" => true],
    ["type" => "card", "title" => "Dynamic Card", "body" => "Edit this JSON on your server to update the app without rebuilding.", "visible" => true]
  ]
]);
`);
      } else if (backendTemplate === "divkit-json") {
        outZip.file("backend-starter/divkit-sample.json", JSON.stringify({
          log_id: "stylepeek_home",
          states: [{
            state_id: 0,
            div: {
              type: "container",
              orientation: "vertical",
              items: [
                { type: "text", text: "Hello from DivKit-style JSON SDUI!", font_size: 18 },
                { type: "text", text: "Works with Python, TypeScript, PHP, Go, or Supabase.", font_size: 14 }
              ]
            }
          }]
        }, null, 2));
      }
    }

    // 3d. Run Zero-LLM Acorn AST Store-Compliance Audit on bundled assets
    if (sourceWebZip && SP.complianceScanner && typeof SP.complianceScanner.scanSourceZip === "function") {
      try {
        const complianceReport = await SP.complianceScanner.scanSourceZip(sourceWebZip);
        outZip.file("store-compliance-report.json", JSON.stringify(complianceReport, null, 2));
      } catch {}
    }

    // 4. Save stylepeek-app-config.json so user can re-import/edit later
    outZip.file("stylepeek-app-config.json", JSON.stringify({ ...cfg, packageId: pkgId }, null, 2));

    // 5. 1-Click Wired USB / Wireless ADB installer scripts
    const { ps1, bat } = buildAdbDeployScripts(pkgId, cfg);
    outZip.file("install_to_phone.ps1", ps1);
    outZip.file("install_to_phone.bat", bat);

    return { outZip, cleanAppName: fileSlug, packageId: pkgId };
  }

  window.generateOfflineAndroidAppZip = generateOfflineAndroidAppZip;
  SP.generateOfflineAndroidAppZip = generateOfflineAndroidAppZip;
  SP.encloseDefaultFaviconDataUrl = encloseDefaultFaviconDataUrl;
})();
