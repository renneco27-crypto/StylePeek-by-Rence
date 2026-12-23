/* ══════════════════════════════════════════════════════════════════════════
   Hybrid Background Service Worker:
   1. Website Code Extractor & Downloader (foppgeakfpkdghmmmflmblcidoofpohm + StylePeek)
   2. H2D Element & Code Capture Engine (fkmaohpngenfoccdgceedjkfhkdcohmg)
   3. VisBug Live Dragging & Design Tools (kdmdoinnkaeognnpegpkepdnggeaodkn)
   ══════════════════════════════════════════════════════════════════════════ */

const TOOLBAR_CAPTURES_STORAGE_KEY_PREFIX = "figma_h2d_toolbar_captures_";
const TOOLBAR_OPEN_STORAGE_KEY_PREFIX = "figma_h2d_toolbar_open_";

class ToolbarTabStorage {
  constructor(tabId) {
    this.tabId = tabId;
    this.capturesKey = `${TOOLBAR_CAPTURES_STORAGE_KEY_PREFIX}${this.tabId}`;
    this.openKey = `${TOOLBAR_OPEN_STORAGE_KEY_PREFIX}${this.tabId}`;
  }
  static forTab(tabId) {
    return new ToolbarTabStorage(tabId);
  }
  async isOpen() {
    return (await chrome.storage.local.get(this.openKey))[this.openKey] ?? false;
  }
  async open() {
    await chrome.storage.local.set({ [this.openKey]: true });
  }
  async close() {
    await chrome.storage.local.remove(this.openKey);
  }
  async clear() {
    await chrome.storage.local.remove([this.capturesKey, this.openKey]);
  }
}

/* ──────────────────────────────────────────────────────────
   MHTML Reader & Code Capture (from fkmaohpngenfoccdgceedjkfhkdcohmg)
   ────────────────────────────────────────────────────────── */
const HEADER_CONTINUATION_REGEX = /\r?\n[ \t]+/g;
const LINE_SPLIT_REGEX = /\r?\n/;
const CONTENT_TYPE_BOUNDARY_REGEX = /boundary=(?:"([^"]+)"|([^;\s]+))/i;
const CONTENT_TYPE_CHARSET_REGEX = /charset=(?:"([^"]+)"|([^;\s]+))/i;
const SOFT_LINE_BREAK_REGEX = /=\r?\n/g;
const QUOTED_PRINTABLE_HEX_REGEX = /=([0-9A-Fa-f]{2})/g;
const TEXT_MIME_TYPES = new Set([
  "text/html",
  "text/css",
  "text/javascript",
  "application/javascript",
  "application/x-javascript",
  "image/svg+xml",
  "application/xml",
  "text/xml",
  "application/json",
  "text/plain"
]);

function isTextMimeType(mimeType) {
  return TEXT_MIME_TYPES.has(mimeType) || mimeType.startsWith("text/");
}

function parseHeaders(rawHeaders) {
  const unfolded = rawHeaders.replace(HEADER_CONTINUATION_REGEX, " ");
  const headers = new Map();
  for (const line of unfolded.split(LINE_SPLIT_REGEX)) {
    const colonIndex = line.indexOf(":");
    if (colonIndex === -1) continue;
    const key = line.slice(0, colonIndex).trim().toLowerCase();
    const value = line.slice(colonIndex + 1).trim();
    headers.set(key, value);
  }
  return headers;
}

function splitHeaderAndBody(rawPart) {
  const crlfIndex = rawPart.indexOf("\r\n\r\n");
  if (crlfIndex !== -1) {
    return [rawPart.slice(0, crlfIndex), rawPart.slice(crlfIndex + 4)];
  }
  const lfIndex = rawPart.indexOf("\n\n");
  if (lfIndex !== -1) {
    return [rawPart.slice(0, lfIndex), rawPart.slice(lfIndex + 2)];
  }
  return null;
}

function decodeQuotedPrintableBytes(input) {
  const withoutSoftBreaks = input.replace(SOFT_LINE_BREAK_REGEX, "");
  const bytes = [];
  let index = 0;
  while (index < withoutSoftBreaks.length) {
    if (withoutSoftBreaks[index] === "=") {
      const hex = withoutSoftBreaks.slice(index + 1, index + 3);
      if (QUOTED_PRINTABLE_HEX_REGEX.test(`=${hex}`)) {
        bytes.push(parseInt(hex, 16));
        index += 3;
        QUOTED_PRINTABLE_HEX_REGEX.lastIndex = 0;
        continue;
      }
      QUOTED_PRINTABLE_HEX_REGEX.lastIndex = 0;
    }
    bytes.push(withoutSoftBreaks.charCodeAt(index));
    index += 1;
  }
  return new Uint8Array(bytes);
}

function decodeQuotedPrintableText(input, charset) {
  const bytes = decodeQuotedPrintableBytes(input);
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

function encodeBytesToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function decodeBase64ToText(input, charset) {
  const cleaned = input.replace(/\s+/g, "");
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

function extractCharset(contentTypeHeader) {
  if (!contentTypeHeader) return "utf-8";
  const match = CONTENT_TYPE_CHARSET_REGEX.exec(contentTypeHeader);
  return (match?.[1] ?? match?.[2] ?? "utf-8").trim().toLowerCase();
}

function extractMimeType(contentTypeHeader) {
  if (!contentTypeHeader) return "application/octet-stream";
  const semi = contentTypeHeader.indexOf(";");
  const raw = semi === -1 ? contentTypeHeader : contentTypeHeader.slice(0, semi);
  return raw.trim().toLowerCase() || "application/octet-stream";
}

function parsePart(rawPart) {
  const split = splitHeaderAndBody(rawPart);
  if (!split) return null;
  const [rawHeaders, rawBody] = split;
  const headers = parseHeaders(rawHeaders);
  const contentType = headers.get("content-type");
  const mimeType = extractMimeType(contentType);
  const charset = extractCharset(contentType);
  const encoding = (headers.get("content-transfer-encoding") ?? "").toLowerCase();
  const url = (headers.get("content-location") ?? "").trim();
  const rawContentId = headers.get("content-id")?.trim();
  const contentId = rawContentId && rawContentId.length > 0 ? rawContentId : undefined;
  const trimmedBody = rawBody.replace(/\r?\n$/, "");

  if (encoding === "base64") {
    if (isTextMimeType(mimeType)) {
      return {
        url,
        contentId,
        mimeType,
        transferEncoding: "utf8",
        body: decodeBase64ToText(trimmedBody, charset)
      };
    }
    return {
      url,
      contentId,
      mimeType,
      transferEncoding: "base64",
      body: trimmedBody.replace(/\s+/g, "")
    };
  }

  if (encoding === "quoted-printable") {
    if (isTextMimeType(mimeType)) {
      return {
        url,
        contentId,
        mimeType,
        transferEncoding: "utf8",
        body: decodeQuotedPrintableText(trimmedBody, charset)
      };
    }
    return {
      url,
      contentId,
      mimeType,
      transferEncoding: "base64",
      body: encodeBytesToBase64(decodeQuotedPrintableBytes(trimmedBody))
    };
  }

  return {
    url,
    contentId,
    mimeType,
    transferEncoding: "utf8",
    body: trimmedBody
  };
}

function readMhtmlArchive(rawMhtml) {
  const topSplit = splitHeaderAndBody(rawMhtml);
  if (!topSplit) return null;
  const [topHeadersRaw, multipartBody] = topSplit;
  const topHeaders = parseHeaders(topHeadersRaw);
  const contentType = topHeaders.get("content-type") ?? "";
  const boundaryMatch = CONTENT_TYPE_BOUNDARY_REGEX.exec(contentType);
  const boundary = boundaryMatch?.[1] ?? boundaryMatch?.[2];
  if (!boundary) return null;

  const delimiter = `--${boundary}`;
  const rawSegments = multipartBody.split(delimiter);
  const parts = [];
  for (let i = 1; i < rawSegments.length; i += 1) {
    const segment = rawSegments[i];
    if (segment.startsWith("--")) break;
    const stripped = segment.replace(/^\r?\n/, "");
    const parsed = parsePart(stripped);
    if (parsed) parts.push(parsed);
  }
  const rootIndex = parts.findIndex(part => part.mimeType === "text/html");
  if (rootIndex === -1) return null;
  const rootResource = parts[rootIndex];
  const resources = parts.filter((_, index) => index !== rootIndex);
  return { rootResource, resources };
}

const MAX_MHTML_ARCHIVE_BYTES = 45 * 1024 * 1024;
const inFlightByTab = new Set();
const pageGenerationByTab = new Map();

function getPageGeneration(tabId) {
  return pageGenerationByTab.get(tabId) ?? 0;
}

function isCapturablePageUrl(url) {
  if (!url) return false;
  return url.startsWith("http://") || url.startsWith("https://") || url.startsWith("file://");
}

function saveTabAsMhtml(tabId) {
  return new Promise((resolve, reject) => {
    if (!chrome.pageCapture?.saveAsMHTML) {
      reject(new Error("pageCapture API unavailable"));
      return;
    }
    chrome.pageCapture.saveAsMHTML({ tabId }, mhtmlData => {
      const lastError = chrome.runtime.lastError;
      if (lastError) {
        reject(new Error(lastError.message));
        return;
      }
      resolve(mhtmlData ?? null);
    });
  });
}

async function captureCodeForTab(tabId) {
  if (inFlightByTab.has(tabId)) {
    return { status: "error", reason: "busy" };
  }
  const startGeneration = getPageGeneration(tabId);
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  const tabUrl = tab?.url;
  if (!tab || !isCapturablePageUrl(tabUrl)) {
    return { status: "error", reason: "unavailable" };
  }
  inFlightByTab.add(tabId);
  try {
    let mhtmlBlob;
    try {
      mhtmlBlob = await saveTabAsMhtml(tabId);
    } catch {
      return { status: "error", reason: "unavailable" };
    }
    if (getPageGeneration(tabId) !== startGeneration) {
      return { status: "error", reason: "page-changed" };
    }
    if (!mhtmlBlob || mhtmlBlob.size === 0) {
      return { status: "error", reason: "unavailable" };
    }
    if (mhtmlBlob.size > MAX_MHTML_ARCHIVE_BYTES) {
      return { status: "error", reason: "too-large" };
    }
    const rawMhtml = await mhtmlBlob.text();
    if (getPageGeneration(tabId) !== startGeneration) {
      return { status: "error", reason: "page-changed" };
    }
    const archive = readMhtmlArchive(rawMhtml);
    if (!archive) {
      return { status: "error", reason: "unavailable" };
    }
    const latestTab = await chrome.tabs.get(tabId).catch(() => null);
    if (!latestTab || getPageGeneration(tabId) !== startGeneration) {
      return { status: "error", reason: "page-changed" };
    }
    const viewport =
      typeof latestTab.width === "number" &&
      latestTab.width > 0 &&
      typeof latestTab.height === "number" &&
      latestTab.height > 0
        ? { width: latestTab.width, height: latestTab.height }
        : undefined;
    const capture = {
      type: "mhtml",
      html: archive.rootResource.body,
      resources: archive.resources,
      capturedUrl: archive.rootResource.url || tabUrl,
      title: latestTab.title || undefined,
      viewport
    };
    if (new Blob([JSON.stringify(capture)]).size > MAX_MHTML_ARCHIVE_BYTES) {
      return { status: "error", reason: "too-large" };
    }
    return { status: "captured", capture };
  } finally {
    inFlightByTab.delete(tabId);
  }
}

/* ──────────────────────────────────────────────────────────
   H2D Preview & Asset Recovery (from fkmaohpngenfoccdgceedjkfhkdcohmg)
   ────────────────────────────────────────────────────────── */
const PREVIEW_MAX_WIDTH = 320;
const PREVIEW_MAX_HEIGHT = 180;
const PREVIEW_QUALITY = 0.7;

async function arrayBufferToDataUrl(buffer, mimeType = "application/octet-stream") {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const chunks = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return `data:${mimeType};base64,${btoa(chunks.join(""))}`;
}

async function captureVisibleTabDataUrl(windowId) {
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: "png" });
    const response = await fetch(dataUrl);
    const blob = await response.blob();
    const bitmap = await createImageBitmap(blob);
    try {
      const scale = Math.min(1, PREVIEW_MAX_WIDTH / bitmap.width, PREVIEW_MAX_HEIGHT / bitmap.height);
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext("2d");
      if (!ctx) return undefined;
      ctx.drawImage(bitmap, 0, 0, width, height);
      const outBlob = await canvas.convertToBlob({ type: "image/jpeg", quality: PREVIEW_QUALITY });
      return await arrayBufferToDataUrl(await outBlob.arrayBuffer(), "image/jpeg");
    } finally {
      bitmap.close();
    }
  } catch {
    return undefined;
  }
}

async function captureElementPreview(windowId, payload) {
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: "png" });
    const response = await fetch(dataUrl);
    const blob = await response.blob();
    const bitmap = await createImageBitmap(blob);
    try {
      const { rect, devicePixelRatio } = payload;
      const dpr = devicePixelRatio > 0 ? devicePixelRatio : 1;
      const sx = Math.max(0, Math.round(rect.x * dpr));
      const sy = Math.max(0, Math.round(rect.y * dpr));
      const sw = Math.min(bitmap.width - sx, Math.round(rect.width * dpr));
      const sh = Math.min(bitmap.height - sy, Math.round(rect.height * dpr));
      if (sw <= 0 || sh <= 0) return undefined;
      const scale = Math.min(1, PREVIEW_MAX_WIDTH / sw, PREVIEW_MAX_HEIGHT / sh);
      const outWidth = Math.max(1, Math.round(sw * scale));
      const outHeight = Math.max(1, Math.round(sh * scale));
      const canvas = new OffscreenCanvas(outWidth, outHeight);
      const ctx = canvas.getContext("2d");
      if (!ctx) return undefined;
      ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, outWidth, outHeight);
      const outBlob = await canvas.convertToBlob({ type: "image/jpeg", quality: PREVIEW_QUALITY });
      return await arrayBufferToDataUrl(await outBlob.arrayBuffer(), "image/jpeg");
    } finally {
      bitmap.close();
    }
  } catch {
    return undefined;
  }
}

async function captureElementPng(windowId, payload) {
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: "png" });
    const response = await fetch(dataUrl);
    const blob = await response.blob();
    const bitmap = await createImageBitmap(blob);
    try {
      const { rect, devicePixelRatio } = payload || {};
      if (!rect) return dataUrl;
      const dpr = devicePixelRatio > 0 ? devicePixelRatio : 1;
      const sx = Math.max(0, Math.round(rect.x * dpr));
      const sy = Math.max(0, Math.round(rect.y * dpr));
      const sw = Math.min(bitmap.width - sx, Math.max(1, Math.round(rect.width * dpr)));
      const sh = Math.min(bitmap.height - sy, Math.max(1, Math.round(rect.height * dpr)));
      if (sw <= 0 || sh <= 0) return dataUrl;
      const canvas = new OffscreenCanvas(sw, sh);
      const ctx = canvas.getContext("2d");
      if (!ctx) return dataUrl;
      ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
      const outBlob = await canvas.convertToBlob({ type: "image/png" });
      return await arrayBufferToDataUrl(await outBlob.arrayBuffer(), "image/png");
    } finally {
      bitmap.close();
    }
  } catch {
    return undefined;
  }
}

const IMAGE_TRANSCODE_FORMATS = new Set(["image/avif", "image/heif", "image/heic"]);

async function transcodeImageBlobToWebp(blob) {
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Failed to get OffscreenCanvas 2d context");
    ctx.drawImage(bitmap, 0, 0);
    return await canvas.convertToBlob({ type: "image/webp", quality: 1 });
  } finally {
    bitmap.close();
  }
}

async function fetchOneAssetAsBase64(url) {
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    return { url, blob: null };
  }
  try {
    const response = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(5000) });
    if (!response.ok) return { url, blob: null };
    let blob = await response.blob();
    if (IMAGE_TRANSCODE_FORMATS.has(blob.type)) {
      blob = await transcodeImageBlobToWebp(blob);
    }
    const buffer = await blob.arrayBuffer();
    const base64Blob = await arrayBufferToDataUrl(buffer, "application/octet-stream");
    return { url, blob: { type: blob.type, base64Blob } };
  } catch {
    return { url, blob: null };
  }
}

async function fetchAssetsAsBase64(urls) {
  return Promise.all((urls || []).map(fetchOneAssetAsBase64));
}

/* ──────────────────────────────────────────────────────────
   VisBug Live Dragging & Design State (from kdmdoinnkaeognnpegpkepdnggeaodkn)
   & Strict Mutual Exclusion (VisBug <-> Figma H2D Toolbar)
   ────────────────────────────────────────────────────────── */
const visbugState = {
  loaded: {},
  injected: {}
};

async function disableH2DToolbar(tabId) {
  if (!tabId) return;
  try {
    await ToolbarTabStorage.forTab(tabId).close();
  } catch {}
  try {
    await chrome.tabs.sendMessage(tabId, {
      type: "FIGMA_H2D_TOOLBAR_COMMAND",
      command: "close"
    });
  } catch {}
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        const host = document.getElementById("__figma_h2d_chrome_extension_toolbar__");
        if (host) host.remove();
        const altHost = document.getElementById("__figma_html_to_design_toolbar_host__");
        if (altHost) altHost.remove();
        const modal = document.getElementById("sp-h2d-interactive-modal");
        if (modal) modal.remove();
      }
    });
  } catch {}
}

async function disableVisBug(tabId) {
  if (!tabId) return;
  if (visbugState.loaded[tabId] && visbugState.injected[tabId]) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ["toolbar/eject.js"]
      });
    } catch {}
    visbugState.injected[tabId] = false;
  }
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        document.querySelectorAll("vis-bug, vis-bug-handles, vis-bug-hover, vis-bug-label, vis-bug-offscreen-label, vis-bug-distance, vis-bug-grip, vis-bug-boxmodel, vis-bug-metatip, vis-bug-ally, vis-bug-corners, vis-bug-hotkeys").forEach(el => el.remove());
      }
    });
  } catch {}
}

async function injectH2DToolbar(tabId, command) {
  // Mutual Exclusion: Turning ON Figma Toolbar automatically turns OFF VisBug
  await disableVisBug(tabId);
  try {
    await chrome.tabs.sendMessage(tabId, { action: "disableAllModes" });
  } catch {}

  if (command === "toggle") {
    const alreadyOpen = await ToolbarTabStorage.forTab(tabId).isOpen();
    if (alreadyOpen) {
      await disableH2DToolbar(tabId);
      return false;
    }
  }

  await ToolbarTabStorage.forTab(tabId).open();
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ["js/h2d_toolbar.js"]
  });
  if (command && command !== "toggle") {
    await chrome.tabs.sendMessage(tabId, {
      type: "FIGMA_H2D_TOOLBAR_COMMAND",
      command
    }).catch(() => {});
  }
  return true;
}

async function toggleVisBug(tabId) {
  if (!tabId) return false;

  // Ensure any legacy <vis-bug> UI elements are removed so only our StylePeek Studio frontend opens
  await disableVisBug(tabId);

  // Check if our StylePeek Studio is currently active in the tab
  let status = null;
  try {
    status = await chrome.tabs.sendMessage(tabId, { action: "getStatus" });
  } catch {
    status = null;
  }

  if (status && status.active) {
    try {
      await chrome.tabs.sendMessage(tabId, { action: "turnOff" });
    } catch {}
    visbugState.injected[tabId] = false;
    return false;
  }

  // Mutual Exclusion: Turning ON StylePeek Studio automatically turns OFF Figma H2D Toolbar
  await disableH2DToolbar(tabId);

  // If content.js wasn't injected yet (e.g. tab was opened before extension reload), inject our Studio CSS + JS
  if (!status) {
    try {
      await chrome.scripting.insertCSS({
        target: { tabId },
        files: ["tokens.css", "content.css"]
      });
    } catch {}
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: [
          "technologies.js",
          "js/sp_utils.js",
          "js/sp_palette.js",
          "js/sp_panel.js",
          "js/sp_deep_layers.js",
          "js/sp_style.js",
          "js/sp_move.js",
          "js/sp_transform.js",
          "js/sp_inspect.js",
          "js/sp_tech_capture.js",
          "content.js"
        ]
      });
    } catch {}
  }

  try {
    await chrome.tabs.sendMessage(tabId, { action: "turnOn", mode: "inspect" });
    visbugState.loaded[tabId] = true;
    visbugState.injected[tabId] = true;
    return true;
  } catch {
    return false;
  }
}

/* ──────────────────────────────────────────────────────────
   Website TechStack Detector HTTP Header Capture
   (from ngpdngfmjfnkdjlgdallobombenfdckg)
   ────────────────────────────────────────────────────────── */
const tabResponseHeaders = new Map();

if (chrome.webRequest && chrome.webRequest.onHeadersReceived) {
  try {
    chrome.webRequest.onHeadersReceived.addListener(
      details => {
        if (details.type !== "main_frame" || details.tabId < 0) return;
        const headersObj = {};
        for (const h of details.responseHeaders || []) {
          if (h.name) {
            headersObj[h.name.toLowerCase()] = h.value || "";
          }
        }
        tabResponseHeaders.set(details.tabId, headersObj);
      },
      { urls: ["<all_urls>"] },
      ["responseHeaders"]
    );
  } catch {}
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === "loading") {
    pageGenerationByTab.set(tabId, getPageGeneration(tabId) + 1);
    visbugState.loaded[tabId] = false;
    visbugState.injected[tabId] = false;
  } else if (changeInfo.status === "complete") {
    ToolbarTabStorage.forTab(tabId).isOpen().then(open => {
      if (open) {
        chrome.scripting.executeScript({
          target: { tabId },
          files: ["js/h2d_toolbar.js"]
        }).catch(() => {});
      }
    }).catch(() => {});
  }
});

chrome.tabs.onRemoved.addListener(tabId => {
  inFlightByTab.delete(tabId);
  pageGenerationByTab.delete(tabId);
  delete visbugState.loaded[tabId];
  delete visbugState.injected[tabId];
  tabResponseHeaders.delete(tabId);
  ToolbarTabStorage.forTab(tabId).clear().catch(() => {});
});

/* ──────────────────────────────────────────────────────────
   Unified Runtime Message Listener
   ────────────────────────────────────────────────────────── */
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // 1. StylePeek & Hybrid file downloader (supports https:// and local file:///)
  if (msg && msg.action === "downloadFile") {
    chrome.downloads.download(
      {
        url: msg.url,
        filename: msg.filename || "captured-page.html",
        saveAs: false
      },
      downloadId => {
        if (chrome.runtime.lastError) {
          sendResponse({ ok: false, error: chrome.runtime.lastError.message });
        } else {
          sendResponse({ ok: true, downloadId });
        }
      }
    );
    return true;
  }

  // 1b. CORS-free text fetch proxy for cross-origin S3/CDN stylesheets & scripts
  if (msg && msg.action === "fetchText" && msg.url) {
    fetch(msg.url, { credentials: "omit", signal: AbortSignal.timeout(4500) })
      .then(async (r) => {
        if (!r.ok) return sendResponse({ ok: false, status: r.status });
        const text = await r.text();
        sendResponse({ ok: true, text });
      })
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  // 1c. CORS-free binary/network asset fetch proxy for 3D models (.glb/.gltf/.hdr/.wasm/.splinecode),
  //     textures, fonts, images, JSON, and scripts sent over the network
  if (msg && msg.action === "fetchBinaryBase64" && msg.url) {
    const maxBytes = Number(msg.maxBytes) > 0 ? Number(msg.maxBytes) : 8 * 1024 * 1024;
    fetch(msg.url, { credentials: "include", signal: AbortSignal.timeout(4500) })
      .catch(() => fetch(msg.url, { credentials: "omit", signal: AbortSignal.timeout(4500) }))
      .then(async (r) => {
        if (!r || !r.ok) return sendResponse({ ok: false, status: r ? r.status : 0 });
        const cl = parseInt(r.headers.get("content-length") || "0", 10);
        if (cl > maxBytes) return sendResponse({ ok: false, error: "too_large", size: cl });
        const buf = await r.arrayBuffer();
        if (buf.byteLength > maxBytes) return sendResponse({ ok: false, error: "too_large", size: buf.byteLength });
        const mime = extractMimeType(r.headers.get("content-type"));
        const base64 = encodeBytesToBase64(new Uint8Array(buf));
        sendResponse({ ok: true, mime, base64, size: buf.byteLength });
      })
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  // 2. Get active tool states & HTTP headers for popup
  if (msg && msg.action === "getToolStates") {
    const tabId = msg.tabId || sender?.tab?.id;
    if (!tabId) {
      sendResponse({ ok: true, h2dOpen: false, visbugActive: false, headers: {} });
      return false;
    }
    ToolbarTabStorage.forTab(tabId).isOpen().then(h2dOpen => {
      sendResponse({
        ok: true,
        h2dOpen: Boolean(h2dOpen),
        visbugActive: Boolean(visbugState.injected[tabId]),
        headers: tabResponseHeaders.get(tabId) || {}
      });
    }).catch(() => {
      sendResponse({
        ok: true,
        h2dOpen: false,
        visbugActive: Boolean(visbugState.injected[tabId]),
        headers: tabResponseHeaders.get(tabId) || {}
      });
    });
    return true;
  }

  if (msg && msg.action === "getTabHeaders") {
    const tabId = msg.tabId || sender?.tab?.id;
    sendResponse({ ok: true, headers: (tabId && tabResponseHeaders.get(tabId)) || {} });
    return false;
  }

  // 3. Popup triggers for H2D Toolbar & VisBug (Strictly Mutually Exclusive)
  if (msg && msg.action === "launchH2DToolbar") {
    const tabId = msg.tabId || sender?.tab?.id;
    if (!tabId) {
      sendResponse({ ok: false, error: "No active tab" });
      return false;
    }
    injectH2DToolbar(tabId, msg.command)
      .then(active => sendResponse({ ok: true, active, visbugActive: false }))
      .catch(err => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (msg && msg.action === "closeH2DToolbar") {
    const tabId = msg.tabId || sender?.tab?.id;
    disableH2DToolbar(tabId)
      .then(() => sendResponse({ ok: true, active: false }))
      .catch(() => sendResponse({ ok: true, active: false }));
    return true;
  }

  if (msg && msg.action === "toggleVisBug") {
    const tabId = msg.tabId || sender?.tab?.id;
    if (!tabId) {
      sendResponse({ ok: false, error: "No active tab" });
      return false;
    }
    toggleVisBug(tabId)
      .then(active => sendResponse({ ok: true, active, h2dOpen: false }))
      .catch(err => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  // 4. H2D Toolbar background commands (H2D_*)
  if (msg && typeof msg.cmd === "string") {
    const handleCmd = async () => {
      switch (msg.cmd) {
        case "H2D_GET_TAB_ID":
          return sender?.tab?.id ?? null;
        case "H2D_CAPTURE_VISIBLE_TAB":
          if (sender?.tab?.windowId == null) return undefined;
          return await captureVisibleTabDataUrl(sender.tab.windowId);
        case "H2D_CAPTURE_CODE":
          if (sender?.tab?.id == null) return { status: "error", reason: "unavailable" };
          return await captureCodeForTab(sender.tab.id);
        case "H2D_CAPTURE_ELEMENT_PREVIEW":
          if (sender?.tab?.windowId == null) return undefined;
          return await captureElementPreview(sender.tab.windowId, msg.payload);
        case "H2D_CAPTURE_ELEMENT_PNG":
          if (sender?.tab?.windowId == null) return undefined;
          return await captureElementPng(sender.tab.windowId, msg.payload);
        case "H2D_FETCH_ASSETS":
          return await fetchAssetsAsBase64(msg.payload?.urls || []);
        case "H2D_TOOLBAR_CLOSED":
          if (sender?.tab?.id != null) {
            await ToolbarTabStorage.forTab(sender.tab.id).clear();
          }
          return undefined;
        case "TRACK":
        case "SENTRY_EXCEPTION":
          return undefined;
        default:
          return undefined;
      }
    };
    handleCmd()
      .then(value => sendResponse({ success: true, value }))
      .catch(err => sendResponse({ success: false, error: { message: err?.message || String(err) } }));
    return true;
  }

  return false;
});

/* ──────────────────────────────────────────────────────────
   StylePeek Right-Click "Image -> AI Prompt" (Gemini API)
   ────────────────────────────────────────────────────────── */
function ensureImagePromptContextMenu() {
  try {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: "sp-image-to-prompt",
        title: "StylePeek: Image -> AI Prompt (Gemini)",
        contexts: ["image"]
      });
    });
  } catch {}
}

chrome.runtime.onInstalled.addListener(() => {
  ensureImagePromptContextMenu();
  initGlobalStealth();
});
chrome.runtime.onStartup?.addListener(() => {
  ensureImagePromptContextMenu();
  initGlobalStealth();
});

chrome.contextMenus?.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "sp-image-to-prompt" && tab?.id && info.srcUrl) {
    chrome.tabs.sendMessage(tab.id, {
      action: "triggerImageToPrompt",
      imageUrl: info.srcUrl
    }).catch(() => {});
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.action !== "geminiImageToPrompt") return false;
  (async () => {
    const apiKey = (msg.apiKey || "").trim();
    const imageUrl = (msg.imageUrl || "").trim();
    if (!apiKey) throw new Error("Missing Gemini API key.");
    if (!imageUrl) throw new Error("Missing image URL.");

    let base64 = "";
    let mimeType = "image/png";
    if (imageUrl.startsWith("data:")) {
      const m = imageUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (!m) throw new Error("Unsupported data URL format.");
      mimeType = m[1];
      base64 = m[2];
    } else {
      const imgRes = await fetch(imageUrl);
      if (!imgRes.ok) throw new Error(`Failed to fetch image (${imgRes.status})`);
      mimeType = (imgRes.headers.get("content-type") || "image/png").split(";")[0];
      const buf = new Uint8Array(await imgRes.arrayBuffer());
      base64 = encodeBytesToBase64(buf);
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const body = {
      contents: [{
        parts: [
          {
            text: "Write a single, high-craft visual generation prompt (for Midjourney / Flux / Imagen) describing this image's subject, composition, lighting, lens/camera, color palette, typography/UI style (if UI), and art direction. Return ONLY the prompt text with no preamble."
          },
          {
            inline_data: {
              mime_type: mimeType,
              data: base64
            }
          }
        ]
      }]
    };

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json?.error?.message || `Gemini API error (${res.status})`);
    }
    const prompt = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!prompt) throw new Error("Gemini returned an empty response.");
    return { ok: true, prompt };
  })()
    .then((data) => sendResponse(data))
    .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
  return true;
});

/* ──────────────────────────────────────────────────────────
   Native Chromium/Edge Mobile Device Emulation (CDP Emulation)
   Triggers real @media queries, true window.innerWidth, true 100vw/100dvh
   ────────────────────────────────────────────────────────── */
const mobileEmulatedTabs = new Set();

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.action !== "setNativeMobileEmulation") return false;
  const tabId = msg.tabId || sender?.tab?.id;
  if (!tabId) {
    sendResponse({ ok: false, error: "No tabId" });
    return false;
  }

  (async () => {
    const target = { tabId };
    if (msg.enable) {
      const width = Math.max(280, Math.min(900, Number(msg.width) || 393));
      const height = Math.max(480, Math.min(1200, Number(msg.height) || 852));
      if (!mobileEmulatedTabs.has(tabId)) {
        await chrome.debugger.attach(target, "1.3");
        mobileEmulatedTabs.add(tabId);
      }
      // Compute host viewport dimensions before overriding so the phone frame fits cleanly without clipping
      let scale = 1;
      try {
        const metrics = await chrome.debugger.sendCommand(target, "Page.getLayoutMetrics");
        const hostH = metrics?.layoutViewport?.clientHeight || metrics?.cssLayoutViewport?.clientHeight || 0;
        const hostW = metrics?.layoutViewport?.clientWidth || metrics?.cssLayoutViewport?.clientWidth || 0;
        if (hostH > 200 && hostW > 200) {
          scale = Math.min(1, (hostH - 24) / height, (hostW - 24) / width);
          scale = Math.max(0.4, Math.round(scale * 100) / 100);
        }
      } catch {}
      await chrome.debugger.sendCommand(target, "Emulation.setDefaultBackgroundColorOverride", {
        color: { r: 36, g: 36, b: 38, a: 1 }
      }).catch(() => {});
      await chrome.debugger.sendCommand(target, "Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 3,
        mobile: true,
        scale,
        fitWindow: true,
        screenWidth: width,
        screenHeight: height
      });
      await chrome.debugger.sendCommand(target, "Emulation.setTouchEmulationEnabled", {
        enabled: true,
        maxTouchPoints: 5
      });
      return { ok: true, enabled: true, width, height, scale };
    } else {
      if (mobileEmulatedTabs.has(tabId)) {
        try { await chrome.debugger.sendCommand(target, "Emulation.clearDeviceMetricsOverride"); } catch {}
        try { await chrome.debugger.sendCommand(target, "Emulation.setDefaultBackgroundColorOverride", {}); } catch {}
        try { await chrome.debugger.sendCommand(target, "Emulation.setTouchEmulationEnabled", { enabled: false }); } catch {}
        try { await chrome.debugger.detach(target); } catch {}
        mobileEmulatedTabs.delete(tabId);
      }
      return { ok: true, enabled: false };
    }
  })()
    .then((res) => sendResponse(res))
    .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
  return true;
});

chrome.debugger?.onDetach.addListener((source) => {
  if (source?.tabId) mobileEmulatedTabs.delete(source.tabId);
});

/* ──────────────────────────────────────────────────────────
   Global Per-Tab 3D Model Network Tracker (webRequest)
   Captures .glb/.gltf/.obj/.fbx/.stl/.usdz/.ply/.dae/.3mf/.splinecode
   from page load — works with ZERO page refresh!
   ────────────────────────────────────────────────────────── */
const tabDetected3DModels = new Map(); // tabId -> Map(url -> { url, format, size, contentType })
const tabDetectedVideos = new Map();   // tabId -> Map(canonicalUrl -> { url, rawUrl, mime, size, isManifest, ts })
const BG_3D_EXT_RE = /\.(glb|gltf|obj|mtl|fbx|stl|usdz|usd|usda|usdc|dae|3ds|ply|3mf|amf|step|stp|iges|igs|babylon|splinecode|splat|ksplat|spz|vrm|bvh|abc|x3d|wrl|off)(\?|#|$)/i;

function classifyMediaVideoRequest(url, contentType, contentLength) {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  const ct = String(contentType || "").toLowerCase().split(";")[0].trim();
  const isVideoMime = /^video\/(mp4|webm|quicktime|ogg|x-matroska|mp2t)$/i.test(ct);
  const isManifestMime = /^(application\/(vnd\.apple\.mpegurl|x-mpegurl|dash\+xml)|audio\/mpegurl)$/i.test(ct);
  const isVideoExt = /\.(mp4|webm|m4v|mov)(\?|#|$)/i.test(url);
  const isManifestExt = /\.(m3u8|mpd)(\?|#|$)/i.test(url);
  if (!isVideoMime && !isManifestMime && !isVideoExt && !isManifestExt) return null;
  // Skip tiny init/probe segments (<12KB) unless it's a playlist manifest
  const isManifest = isManifestMime || isManifestExt;
  if (!isManifest && contentLength > 0 && contentLength < 12 * 1024) return null;
  let canonicalUrl = url;
  try {
    const u = new URL(url);
    ["bytestart", "byteend", "range"].forEach((k) => u.searchParams.delete(k));
    canonicalUrl = u.href;
  } catch {}
  return {
    url: canonicalUrl,
    rawUrl: url,
    mime: ct || (isManifest ? "application/vnd.apple.mpegurl" : "video/mp4"),
    size: contentLength || 0,
    isManifest,
    ts: Date.now()
  };
}

function classify3DRequest(url, contentType, contentLength) {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  const m = url.match(BG_3D_EXT_RE);
  if (m) return m[1].toLowerCase();
  const ct = String(contentType || "").toLowerCase();
  if (ct.includes("gltf-binary")) return "glb";
  if (ct.includes("gltf+json") || ct.includes("model/gltf")) return "gltf";
  if (ct.includes("model/obj")) return "obj";
  if (ct.includes("model/stl") || ct.includes("application/sla")) return "stl";
  if (ct.includes("usdz")) return "usdz";
  if (ct.includes("3mf")) return "3mf";
  if (ct.includes("fbx")) return "fbx";
  if ((ct.includes("octet-stream") || ct === "") && contentLength > 50000) {
    const low = url.toLowerCase();
    if (/\/(output|cdn-models|models|meshes|3d)\//i.test(low)) return "glb";
  }
  return null;
}

if (chrome.webRequest?.onHeadersReceived) {
  chrome.webRequest.onHeadersReceived.addListener(
    (details) => {
      if (!details || details.tabId < 0 || !details.url) return;
      let ct = "";
      let size = 0;
      for (const h of details.responseHeaders || []) {
        const k = (h.name || "").toLowerCase();
        if (k === "content-type") ct = h.value || "";
        else if (k === "content-length") size = Number(h.value || 0) || 0;
      }
      const format = classify3DRequest(details.url, ct, size);
      if (format) {
        if (!tabDetected3DModels.has(details.tabId)) tabDetected3DModels.set(details.tabId, new Map());
        tabDetected3DModels.get(details.tabId).set(details.url, {
          url: details.url,
          format,
          size,
          contentType: ct
        });
      }
      const videoHit = classifyMediaVideoRequest(details.url, ct, size);
      if (videoHit) {
        if (!tabDetectedVideos.has(details.tabId)) tabDetectedVideos.set(details.tabId, new Map());
        const vMap = tabDetectedVideos.get(details.tabId);
        vMap.set(videoHit.url, videoHit);
        if (vMap.size > 40) {
          const oldestKey = vMap.keys().next().value;
          if (oldestKey) vMap.delete(oldestKey);
        }
      }
    },
    { urls: ["<all_urls>"] },
    ["responseHeaders"]
  );
}

chrome.tabs?.onRemoved?.addListener((tabId) => {
  tabDetected3DModels.delete(tabId);
  tabDetectedVideos.delete(tabId);
  lockedRedirectTabs.delete(tabId);
  tabBlockedRedirectCount.delete(tabId);
  recentSpawnedTabs.delete(tabId);
});

/* ──────────────────────────────────────────────────────────
   Production Anti-Redirect & Pop-Under Guard (MV3 Service Worker)
   - Kills spawned pop-under / ad tabs via webNavigation.onCreatedNavigationTarget
   - Re-checks about:blank late-navigating pop-unders in webNavigation.onBeforeNavigate
   - Per-tab Strict "Lock Redirects" state machine + session DNR CSP option
   ────────────────────────────────────────────────────────── */
const lockedRedirectTabs = new Set();        // tabIds with strict anti-redirect lock ON
const AD_BLOCKER_RULESETS = ["sp_ad_redirect_rules", "sp_privacy_tracker_rules"];
let adBlockerMasterEnabled = true;             // Master Ad & Tracker Blocker toggle (Export tab), ON by default
let adStealthGlobalEnabled = true;             // Global Anti-Adblock Stealth (1s render & purge + inert surrogates), ON by default
const tabBlockedRedirectCount = new Map();   // tabId -> count of blocked redirects/pop-unders
const recentSpawnedTabs = new Map();         // spawnedTabId -> { sourceTabId, ts } (3.5s window)

const AD_REDIRECT_SUFFIXES = [
  "popads.net", "popcash.net", "propellerads.com", "adsterra.com",
  "highperformanceformat.com", "effectivegatecpm.com", "clickadu.com",
  "hilltopads.net", "exoclick.com", "exosrv.com", "adcash.com",
  "acscdn.com", "juicyads.com", "trafficjunky.net", "onclickmax.com",
  "monetag.com", "doubleclick.net", "googleadservices.com"
];

function matchesAdRedirectList(rawUrl) {
  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return false;
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return AD_REDIRECT_SUFFIXES.some((sfx) => host === sfx || host.endsWith("." + sfx));
  } catch {
    return false;
  }
}

function incrementBlockedRedirect(sourceTabId) {
  if (!sourceTabId || sourceTabId < 0) return;
  tabBlockedRedirectCount.set(sourceTabId, (tabBlockedRedirectCount.get(sourceTabId) || 0) + 1);
}

async function killSpawnedPopunder(tabId, sourceTabId) {
  try {
    await chrome.tabs.remove(tabId);
    incrementBlockedRedirect(sourceTabId);
    if (sourceTabId && sourceTabId >= 0) {
      await chrome.tabs.update(sourceTabId, { active: true }).catch(() => {});
    }
  } catch {}
}

if (chrome.webNavigation?.onCreatedNavigationTarget) {
  chrome.webNavigation.onCreatedNavigationTarget.addListener(async (details) => {
    const { tabId, sourceTabId, url } = details || {};
    if (!tabId || tabId < 0) return;

    const isLocked = lockedRedirectTabs.has(sourceTabId);
    const isBlankOrPending = !url || url === "about:blank" || url.startsWith("about:");

    // Track recently spawned tabs (3.5s) to catch about:blank -> late-navigating pop-unders
    recentSpawnedTabs.set(tabId, { sourceTabId, ts: Date.now() });
    setTimeout(() => recentSpawnedTabs.delete(tabId), 3500);

    if (isLocked || (!isBlankOrPending && matchesAdRedirectList(url))) {
      await killSpawnedPopunder(tabId, sourceTabId);
    }
  });
}

if (chrome.webNavigation?.onBeforeNavigate) {
  chrome.webNavigation.onBeforeNavigate.addListener(async (details) => {
    if (!details || details.frameId !== 0) return;
    const spawned = recentSpawnedTabs.get(details.tabId);
    if (!spawned) return;
    if (Date.now() - spawned.ts > 3500) {
      recentSpawnedTabs.delete(details.tabId);
      return;
    }
    const isLocked = lockedRedirectTabs.has(spawned.sourceTabId);
    if (isLocked || matchesAdRedirectList(details.url)) {
      recentSpawnedTabs.delete(details.tabId);
      await killSpawnedPopunder(details.tabId, spawned.sourceTabId);
    }
  });
}

async function syncTabSessionDnrRule(tabId, locked) {
  if (!chrome.declarativeNetRequest?.updateSessionRules) return;
  const ruleId = 90000 + (Number(tabId) % 5000);
  try {
    if (locked) {
      // Session-scoped DNR rule: block third-party sub_frame popups on the locked tab
      await chrome.declarativeNetRequest.updateSessionRules({
        removeRuleIds: [ruleId],
        addRules: [{
          id: ruleId,
          priority: 2,
          action: { type: "block" },
          condition: {
            tabIds: [tabId],
            domainType: "thirdParty",
            resourceTypes: ["sub_frame"]
          }
        }]
      });
    } else {
      await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [ruleId] });
    }
  } catch {}
}

const STEALTH_RULE_IDS = [95001, 95002, 95003, 95004, 95005, 95006];
const STEALTH_DOMAINS = [
  "googlesyndication.com",
  "doubleclick.net",
  "googletagmanager.com",
  "google-analytics.com",
  "googleadservices.com",
  "adservice.google.com",
  "amazon-adsystem.com",
  "criteo.com",
  "taboola.com",
  "outbrain.com"
];

async function syncGlobalStealthDnrRules(enabled) {
  if (!chrome.declarativeNetRequest?.updateSessionRules) return;
  try {
    if (enabled) {
      await chrome.declarativeNetRequest.updateSessionRules({
        removeRuleIds: STEALTH_RULE_IDS,
        addRules: [
          {
            id: 95001,
            priority: 10,
            action: { type: "redirect", redirect: { extensionPath: "/rules/noop_ads.js" } },
            condition: { requestDomains: STEALTH_DOMAINS, resourceTypes: ["script", "xmlhttprequest", "other"] }
          },
          {
            id: 95002,
            priority: 10,
            action: { type: "redirect", redirect: { extensionPath: "/rules/noop_ads.js" } },
            condition: { urlFilter: "*/ads.js*", resourceTypes: ["script", "xmlhttprequest", "other"] }
          },
          {
            id: 95003,
            priority: 10,
            action: { type: "redirect", redirect: { extensionPath: "/rules/noop_img.png" } },
            condition: { requestDomains: STEALTH_DOMAINS, resourceTypes: ["image"] }
          },
          {
            id: 95004,
            priority: 10,
            action: { type: "redirect", redirect: { extensionPath: "/rules/noop_frame.html" } },
            condition: { requestDomains: STEALTH_DOMAINS, resourceTypes: ["sub_frame"] }
          },
          {
            id: 95005,
            priority: 15,
            action: { type: "allow" },
            condition: { requestDomains: STEALTH_DOMAINS, requestMethods: ["head"] }
          },
          {
            id: 95006,
            priority: 15,
            action: { type: "allow" },
            condition: { requestDomains: STEALTH_DOMAINS, urlFilter: "*/favicon.ico*", resourceTypes: ["image"] }
          }
        ]
      });
    } else {
      await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: STEALTH_RULE_IDS });
    }
  } catch {}
}

async function syncAdBlockerMasterState(enabled) {
  try {
    if (chrome.declarativeNetRequest?.updateEnabledRulesets) {
      await chrome.declarativeNetRequest.updateEnabledRulesets({
        enableRulesetIds: enabled ? AD_BLOCKER_RULESETS : [],
        disableRulesetIds: enabled ? [] : AD_BLOCKER_RULESETS
      });
    }
  } catch {}
  await syncGlobalStealthDnrRules(Boolean(enabled && adStealthGlobalEnabled));
}

async function initGlobalStealth() {
  try {
    const data = await chrome.storage.local.get(["spAdBlockerEnabled", "spAdStealthGlobal"]);
    adBlockerMasterEnabled = data?.spAdBlockerEnabled !== false;
    adStealthGlobalEnabled = data?.spAdStealthGlobal !== false;
  } catch {
    adBlockerMasterEnabled = true;
    adStealthGlobalEnabled = true;
  }
  await syncAdBlockerMasterState(adBlockerMasterEnabled);
}

let stealthInitPromise = initGlobalStealth();

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return false;
  if (msg.action === "toggleAdBlocker") {
    stealthInitPromise.then(async () => {
      const nextEnabled = typeof msg.enabled === "boolean" ? msg.enabled : !adBlockerMasterEnabled;
      adBlockerMasterEnabled = nextEnabled;
      await chrome.storage.local.set({ spAdBlockerEnabled: nextEnabled }).catch(() => {});
      await syncAdBlockerMasterState(nextEnabled);
      try {
        const tabs = await chrome.tabs.query({});
        for (const t of tabs) {
          if (t?.id) {
            chrome.tabs.sendMessage(t.id, { action: "setAdBlockerState", enabled: nextEnabled }).catch(() => {});
          }
        }
      } catch {}
      sendResponse({ ok: true, enabled: nextEnabled });
    });
    return true;
  }
  if (msg.action === "getAdBlockerStatus") {
    stealthInitPromise.then(() => sendResponse({ ok: true, enabled: adBlockerMasterEnabled }));
    return true;
  }
  if (msg.action === "toggleAdStealth") {
    const tabId = msg.tabId || sender?.tab?.id;
    stealthInitPromise.then(async () => {
      const nextStealth = typeof msg.stealth === "boolean" ? msg.stealth : !adStealthGlobalEnabled;
      adStealthGlobalEnabled = nextStealth;
      await chrome.storage.local.set({ spAdStealthGlobal: nextStealth }).catch(() => {});
      await syncGlobalStealthDnrRules(adBlockerMasterEnabled && nextStealth);
      if (tabId) {
        chrome.tabs.sendMessage(tabId, { action: "setAdStealthState", stealth: nextStealth }).catch(() => {});
      }
      sendResponse({ ok: true, stealth: nextStealth });
    });
    return true;
  }
  if (msg.action === "getAdStealthStatus") {
    stealthInitPromise.then(() => sendResponse({ ok: true, stealth: adStealthGlobalEnabled }));
    return true;
  }
  if (msg.action === "injectCosmeticCss") {
    const tabId = sender?.tab?.id;
    const frameId = typeof sender?.frameId === "number" ? sender.frameId : 0;
    stealthInitPromise.then(async () => {
      if (!adBlockerMasterEnabled || !tabId) { sendResponse({ ok: false }); return; }
      try {
        await chrome.scripting.insertCSS({
          target: { tabId, frameIds: [frameId] },
          files: ["css/sp_cosmetic_block.css", "css/sp_cosmetic_upstream.css"],
          origin: "USER"
        });
        sendResponse({ ok: true });
      } catch {
        sendResponse({ ok: false });
      }
    });
    return true;
  }
  if (msg.action === "spDaemonPost") {
    const reqPath = String(msg.path || "");
    if (!reqPath.startsWith("/")) {
      sendResponse({ ok: false, error: "Invalid daemon path" });
      return false;
    }
    fetch(`http://127.0.0.1:47821${reqPath}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(msg.body || {})
    })
      .then(async (r) => {
        const data = await r.json().catch(() => null);
        sendResponse({ ok: r.ok, status: r.status, data });
      })
      .catch((err) => {
        sendResponse({ ok: false, error: err?.message || "Local daemon not reachable" });
      });
    return true;
  }
  if (msg.action === "toggleRedirectLock") {
    const tabId = msg.tabId || sender?.tab?.id;
    if (!tabId) { sendResponse({ ok: false }); return false; }
    const nextLocked = typeof msg.locked === "boolean" ? msg.locked : !lockedRedirectTabs.has(tabId);
    if (nextLocked) lockedRedirectTabs.add(tabId);
    else lockedRedirectTabs.delete(tabId);
    syncTabSessionDnrRule(tabId, nextLocked);
    chrome.tabs.sendMessage(tabId, { action: "setRedirectLockState", locked: nextLocked }).catch(() => {});
    sendResponse({ ok: true, locked: nextLocked, blockedCount: tabBlockedRedirectCount.get(tabId) || 0 });
    return false;
  }
  if (msg.action === "getRedirectLockStatus") {
    const tabId = msg.tabId || sender?.tab?.id;
    sendResponse({
      ok: true,
      locked: Boolean(tabId && lockedRedirectTabs.has(tabId)),
      blockedCount: (tabId && tabBlockedRedirectCount.get(tabId)) || 0
    });
    return false;
  }
  if (msg.action === "reportBlockedRedirect") {
    const tabId = sender?.tab?.id;
    if (tabId) incrementBlockedRedirect(tabId);
    sendResponse({ ok: true });
    return false;
  }
  return false;
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return false;
  if (msg.action === "getDetected3DModels") {
    const tabId = msg.tabId || sender?.tab?.id;
    const map = tabId ? tabDetected3DModels.get(tabId) : null;
    sendResponse({ ok: true, models: map ? Array.from(map.values()) : [] });
    return false;
  }
  if (msg.action === "getDetectedMedia") {
    const tabId = msg.tabId || sender?.tab?.id;
    const map = tabId ? tabDetectedVideos.get(tabId) : null;
    const videos = map ? Array.from(map.values()).sort((a, b) => (b.ts || 0) - (a.ts || 0)) : [];
    sendResponse({ ok: true, videos });
    return false;
  }
  return false;
});

/* ──────────────────────────────────────────────────────────
   Persistent Background Export Runner (Survives Popup Close!)
   Tracks progress in chrome.storage.local under "sp_active_job"
   so closing & reopening popup.html shows live progress bar.
   ────────────────────────────────────────────────────────── */
async function updateActiveJob(patch) {
  try {
    const cur = (await chrome.storage.local.get(["sp_active_job"]))?.sp_active_job || {};
    const next = { ...cur, ...patch, updatedAt: Date.now() };
    await chrome.storage.local.set({ sp_active_job: next });
    return next;
  } catch {
    return null;
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.action === "captureProgress") {
    updateActiveJob({
      status: "running",
      percent: Number(msg.percent) || 35,
      message: msg.message || "Capturing page assets..."
    });
    sendResponse({ ok: true });
    return false;
  }
  if (!msg || msg.action !== "startBackgroundExport") return false;
  const tabId = msg.tabId;
  if (!tabId) {
    sendResponse({ ok: false, error: "No active tab" });
    return false;
  }

  const jobId = `job_${Date.now()}`;
  const forceZip = Boolean(msg.forceZip);
  const keepScripts = msg.keepScripts !== false;
  const autoScroll = msg.autoScroll !== false;

  // Respond immediately so popup never blocks or dies if closed
  sendResponse({ ok: true, jobId });

  (async () => {
    try {
      await updateActiveJob({
        id: jobId,
        tabId,
        status: "running",
        percent: 12,
        message: "Preparing capture engine..."
      });

      const tab = await chrome.tabs.get(tabId);
      const tabUrl = tab?.url || "";
      const siteSlug = (() => {
        try {
          const u = new URL(tabUrl);
          if (u.hostname) return u.hostname.replace(/^www\./, "").replace(/[^a-z0-9]/gi, "-").toLowerCase();
          return (u.pathname.split("/").filter(Boolean).pop() || "site").replace(/\.[^.]+$/, "").replace(/[^a-z0-9]/gi, "-").toLowerCase();
        } catch { return "website"; }
      })();

      await updateActiveJob({ percent: 28, message: "Capturing HTML, CSS, images & scripts..." });

      const sendCaptureWithTimeout = (tid, opts, timeoutMs = 55000) => Promise.race([
        chrome.tabs.sendMessage(tid, { action: "captureViewport", options: opts }).catch(() => null),
        new Promise((resolve) => setTimeout(() => resolve({ success: false, error: "Capture timed out on this page — try toggling Keep Scripts or Auto-Scroll off." }), timeoutMs))
      ]);

      const captureOpts = { keepScripts, autoScroll, returnHtmlOnly: true };
      let res = await sendCaptureWithTimeout(tabId, captureOpts, 55000);
      if (!res?.success || !res?.html) {
        const spContentFiles = [
          "technologies.js", "js/sp_utils.js", "js/sp_container_lock.js", "js/sp_panel.js", "js/sp_deep_layers.js",
          "js/sp_style.js", "js/sp_move.js", "js/sp_transform.js", "js/sp_inspect.js",
          "js/sp_tech_capture.js", "content.js"
        ];
        await chrome.scripting.executeScript({ target: { tabId }, files: spContentFiles }).catch(() => {});
        res = await sendCaptureWithTimeout(tabId, captureOpts, 55000);
      }

      if (!res?.success || !res?.html) {
        throw new Error(res?.error || "Capture failed on this tab.");
      }

      await updateActiveJob({ percent: 58, message: "Scanning for rendered 3D (.glb) assets..." });

      const modelsMap = new Map();
      try {
        const [{ result: tabModels } = {}] = await chrome.scripting.executeScript({
          target: { tabId },
          func: () => {
            if (window.StylePeek?.detector3D?.scanExistingResourcesAndTags) {
              window.StylePeek.detector3D.scanExistingResourcesAndTags();
            }
            return window.StylePeek?.detector3D?.getDetectedModels ? window.StylePeek.detector3D.getDetectedModels() : [];
          }
        });
        for (const m of tabModels || []) {
          if (m && m.url) modelsMap.set(m.url, m);
        }
      } catch {}

      const bgMap = tabDetected3DModels.get(tabId);
      if (bgMap) {
        for (const m of bgMap.values()) {
          if (m && m.url && !modelsMap.has(m.url)) {
            const rawName = (m.url.split("/").pop() || `model.${m.format || "glb"}`).split("?")[0];
            const fname = rawName.includes(".") ? rawName : `${rawName}.${m.format || "glb"}`;
            modelsMap.set(m.url, { url: m.url, filename: fname, format: (m.format || "GLB").toUpperCase() });
          }
        }
      }

      const detectedModels = Array.from(modelsMap.values());

      // Case 1: Standalone .HTML (no 3D models & user didn't force .ZIP)
      if (!forceZip && detectedModels.length === 0) {
        await updateActiveJob({ percent: 88, message: "Saving standalone .HTML..." });
        const fname = res.filename || `${siteSlug}.html`;
        const b64 = encodeBytesToBase64(new TextEncoder().encode(res.html));
        await chrome.downloads.download({
          url: `data:text/html;charset=utf-8;base64,${b64}`,
          filename: fname,
          saveAs: false
        });
        await updateActiveJob({ status: "done", percent: 100, message: `Saved ${fname}` });
        return;
      }

      // Case 2: Bundle index.html + relative ./assets/models/*.glb into .ZIP using JSZip in page context
      await updateActiveJob({ percent: 74, message: `Packaging ${detectedModels.length} 3D model(s) + relative HTML into .ZIP...` });

      const [{ result: zipOut } = {}] = await chrome.scripting.executeScript({
        target: { tabId },
        func: async (htmlIn, models, slug) => {
          if (typeof JSZip === "undefined") return { ok: false, error: "JSZip unavailable on page" };
          const zip = new JSZip();
          let htmlOut = htmlIn;
          const relativeMap = {};
          let bundledCount = 0;

          // 0. Bundle ALL same-origin runtime resources (JS modules, Three.js vendor scripts, .woff2 fonts, .exr/.hdr env maps, .glb/.gltf/.bin/.wasm)
          // preserving their exact relative paths so running on http://127.0.0.1:8080 has ZERO CORS errors!
          const originPrefix = location.origin;
          const bundledRelPaths = new Set();
          const SAME_ORIGIN_ASSET_RE = /\.(js|mjs|css|woff2?|ttf|otf|glb|gltf|bin|wasm|hdr|exr|txt|json|png|jpe?g|webp|svg|avif|ico)(\?|#|$)/i;
          const candidateUrls = new Set();
          try {
            for (const pe of performance.getEntriesByType("resource") || []) {
              if (pe?.name && pe.name.startsWith(originPrefix + "/") && SAME_ORIGIN_ASSET_RE.test(pe.name)) {
                candidateUrls.add(pe.name);
              }
            }
          } catch {}
          // Also scan <script src>, <link href> in htmlOut for same-origin URLs
          try {
            const originRe = new RegExp(originPrefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "/[^\"'\\s<>)]+", "g");
            const matches = htmlOut.match(originRe) || [];
            for (const u of matches) {
              if (SAME_ORIGIN_ASSET_RE.test(u)) candidateUrls.add(u);
            }
          } catch {}

          const queue = Array.from(candidateUrls);
          const JS_REF_ASSET_RE = /(?:\.\/|\/)?(?:assets|images|img|media|models|fonts|static|vendor)\/[A-Za-z0-9_.\-\/]+\.(?:png|jpe?g|webp|svg|ico|gif|avif|woff2?|ttf|otf|glb|gltf|bin|hdr|exr|txt|json|js|mjs|css)/gi;

          for (let qi = 0; qi < queue.length && bundledRelPaths.size < 180; qi++) {
            const absUrl = queue[qi];
            try {
              const u = new URL(absUrl);
              const cleanRel = decodeURIComponent(u.pathname).replace(/^\/+/, "");
              if (!cleanRel || cleanRel.endsWith("/") || bundledRelPaths.has(cleanRel)) continue;
              const r = await fetch(absUrl).catch(() => null);
              if (!r || !r.ok) continue;
              const bytes = new Uint8Array(await r.arrayBuffer());
              if (bytes.byteLength === 0 || bytes.byteLength > 24 * 1024 * 1024) continue;
              zip.file(cleanRel, bytes);
              bundledRelPaths.add(cleanRel);
              // Rewrite exact URL (with or without ?query) -> ./<cleanRel>
              htmlOut = htmlOut.split(absUrl).join(`./${cleanRel}`);
              htmlOut = htmlOut.split(`${originPrefix}/${cleanRel}`).join(`./${cleanRel}`);

              // If this is a JS/CSS file, recursively discover assets referenced inside it (e.g. menu images in app-state.js!)
              if (/\.(js|mjs|css)$/i.test(cleanRel) && bytes.byteLength < 1024 * 1024) {
                const txt = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
                let rm;
                while ((rm = JS_REF_ASSET_RE.exec(txt)) !== null) {
                  try {
                    const resolved = new URL(rm[0], absUrl).href;
                    if (resolved.startsWith(originPrefix + "/") && !candidateUrls.has(resolved)) {
                      candidateUrls.add(resolved);
                      queue.push(resolved);
                    }
                  } catch {}
                }
              }
            } catch {}
          }

          for (const m of models) {
            try {
              let bytes = null;
              if (m.dataUrl && m.dataUrl.startsWith("data:")) {
                const r = await fetch(m.dataUrl);
                if (r.ok) bytes = new Uint8Array(await r.arrayBuffer());
              } else if (/^https?:\/\//i.test(m.url)) {
                // Skip if already bundled at exact same-origin path above
                try {
                  const mu = new URL(m.url);
                  const mRel = decodeURIComponent(mu.pathname).replace(/^\/+/, "");
                  if (mu.origin === originPrefix && bundledRelPaths.has(mRel)) {
                    bundledCount++;
                    continue;
                  }
                } catch {}
                const r = await fetch(m.url).catch(() => null);
                if (r && r.ok) bytes = new Uint8Array(await r.arrayBuffer());
              }
              if (!bytes || bytes.byteLength < 16) continue;
              const safeName = (m.filename || `model_${bundledCount + 1}.glb`).replace(/[^a-zA-Z0-9._-]+/g, "_");
              const relPath = `./assets/models/${safeName}`;
              zip.file(`assets/models/${safeName}`, bytes);
              bundledCount++;

              if (/^https?:\/\//i.test(m.url)) {
                htmlOut = htmlOut.split(m.url).join(relPath);
                relativeMap[m.url] = relPath;
                try {
                  const u = new URL(m.url);
                  if (u.pathname && u.pathname.length > 4) {
                    relativeMap[u.pathname] = relPath;
                    htmlOut = htmlOut.split(u.pathname).join(relPath);
                  }
                } catch {}
              }
            } catch {}
          }

          if (Object.keys(relativeMap).length > 0) {
            const redirectScript = `<script id="sp-relative-3d-map">(function(){var M=${JSON.stringify(relativeMap)};function r(u){if(typeof u!=="string")return u;if(M[u])return M[u];try{var p=new URL(u,location.href).pathname;if(M[p])return M[p];}catch(e){}return u;}var f=window.fetch;if(f){window.fetch=function(a,b){if(typeof a==="string")a=r(a);else if(a&&a.url){var nu=r(a.url);if(nu!==a.url)a=new Request(nu,a);}return f.call(this,a,b);};}var xo=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){arguments[1]=r(u);return xo.apply(this,arguments);};})();</script>`;
            if (/<head[^>]*>/i.test(htmlOut)) {
              htmlOut = htmlOut.replace(/<head[^>]*>/i, `$&\n${redirectScript}`);
            } else {
              htmlOut = redirectScript + "\n" + htmlOut;
            }
          }

          // Extract embedded data:image/* (favicon, <img>, CSS background images) into clean ./assets/images/ files
          // so index.html stays lightweight and references ./assets/images/... cleanly!
          const dataImgCache = new Map();
          let imgCounter = 0;
          const extFromMime = (mime) => {
            const m = String(mime || "").toLowerCase();
            if (m.includes("svg")) return "svg";
            if (m.includes("jpeg") || m.includes("jpg")) return "jpg";
            if (m.includes("webp")) return "webp";
            if (m.includes("gif")) return "gif";
            if (m.includes("icon") || m.includes("ico")) return "ico";
            if (m.includes("avif")) return "avif";
            return "png";
          };
          const extractDataImage = (fullDataUri, preferredName = "") => {
            if (dataImgCache.has(fullDataUri)) return dataImgCache.get(fullDataUri);
            const m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(fullDataUri);
            if (!m || m[2].length < 80) return fullDataUri;
            try {
              const ext = extFromMime(m[1]);
              const b64Clean = m[2].replace(/\s+/g, "");
              const bin = atob(b64Clean);
              const bytes = new Uint8Array(bin.length);
              for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
              imgCounter++;
              const fname = preferredName ? `${preferredName}.${ext}` : `img_${imgCounter}.${ext}`;
              const relPath = `./assets/images/${fname}`;
              zip.file(`assets/images/${fname}`, bytes);
              dataImgCache.set(fullDataUri, relPath);
              return relPath;
            } catch {
              return fullDataUri;
            }
          };

          // Strip <base href="https://..."> so relative ./assets/images/ and ./assets/models/ resolve locally!
          htmlOut = htmlOut.replace(/<base\b[^>]*>/gi, "");

          // 1. Extract favicon data URI first with clean name "favicon.<ext>"
          htmlOut = htmlOut.replace(
            /(<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]+href=["'])(data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=\s]+)(["'])/gi,
            (_all, pre, uri, post) => `${pre}${extractDataImage(uri, "favicon")}${post}`
          );
          // 2. Extract all remaining data:image/*;base64,... URIs (<img>, CSS url(...), etc.) into ./assets/images/
          htmlOut = htmlOut.replace(
            /data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]{100,}/g,
            (uri) => extractDataImage(uri)
          );

          // Rewrite any remaining same-origin asset URLs (e.g. <link rel="preload" href="https://.../assets/models/phone.glb">) to relative ./
          for (const rel of bundledRelPaths) {
            const fullBase = `${originPrefix}/${rel}`;
            if (htmlOut.includes(fullBase)) {
              htmlOut = htmlOut.split(fullBase).join(`./${rel}`);
            }
          }

          zip.file("index.html", htmlOut);
          const randomPort = 8100 + Math.floor(Math.random() * 800);
          const hostSlug = (slug || "site").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "site";
          zip.file(
            "start_live_server.bat",
            `@echo off\r\ncd /d "%~dp0"\r\nstart "" http://${hostSlug}.localhost:${randomPort}/index.html\r\npython -m http.server ${randomPort} || npx --yes serve -l ${randomPort} .\r\npause\r\n`
          );
          const b64 = await zip.generateAsync({ type: "base64" });
          return { ok: true, b64, filename: `${slug}.zip`, bundledCount };
        },
        args: [res.html, detectedModels, siteSlug]
      });

      if (!zipOut?.ok || !zipOut?.b64) {
        throw new Error(zipOut?.error || "Failed to assemble .ZIP");
      }

      await updateActiveJob({ percent: 94, message: `Saving ${zipOut.filename}...` });
      await chrome.downloads.download({
        url: `data:application/zip;base64,${zipOut.b64}`,
        filename: zipOut.filename,
        saveAs: false
      });

      await updateActiveJob({
        status: "done",
        percent: 100,
        message: zipOut.bundledCount > 0
          ? `Saved ${zipOut.filename} (+ ${zipOut.bundledCount} relative 3D model${zipOut.bundledCount > 1 ? "s" : ""})`
          : `Saved ${zipOut.filename}`
      });
    } catch (err) {
      await updateActiveJob({
        status: "error",
        percent: 100,
        message: `Export failed: ${err?.message || err}`
      });
    }
  })();

  return false;
});
