/**
 * StylePeek Studio — MAIN World Document-Start Hooks
 * js/sp_main_hooks.js
 *
 * Injected at `document_start` in `world: "MAIN"` before any page scripts run:
 * 1. Forces `preserveDrawingBuffer: true` on WebGL/WebGL2 contexts (prevents blank 3D canvas snapshots)
 * 2. Captures both OPEN and CLOSED Shadow DOM roots via `attachShadow`
 * 3. Tracks SPA History API route transitions (`pushState`, `replaceState`, `popstate`)
 * 4. Records live `fetch` & `XMLHttpRequest` 3D/media/JSON payloads (.glb, .gltf, .bin, .wasm, .hdr, textures)
 * 5. Handles synchronous `requestAnimationFrame` canvas snapshots on demand
 */
(() => {
  if (window.__STYLEPEEK_MAIN_HOOKED__) return;
  window.__STYLEPEEK_MAIN_HOOKED__ = true;

  // 1. Force preserveDrawingBuffer: true on WebGL1 & WebGL2 contexts
  try {
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, attributes) {
      if (type === "webgl" || type === "webgl2" || type === "experimental-webgl") {
        const nextAttrs = Object.assign({}, attributes || {}, { preserveDrawingBuffer: true });
        try {
          this.setAttribute("data-stylepeek-3d-context", type);
          if (this.width * this.height >= window.innerWidth * window.innerHeight * 0.2) {
            this.setAttribute("data-stylepeek-primary-canvas", "true");
          }
        } catch {}
        return origGetContext.call(this, type, nextAttrs);
      }
      return origGetContext.call(this, type, attributes);
    };
  } catch {}

  // 2. Track both OPEN and CLOSED Shadow DOM roots
  try {
    const origAttachShadow = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) {
      const shadowRoot = origAttachShadow.call(this, init);
      try {
        Object.defineProperty(this, "__stylepeekShadowRoot", {
          value: shadowRoot,
          enumerable: false,
          configurable: true
        });
        this.setAttribute("data-stylepeek-has-shadow", (init && init.mode) || "open");
      } catch {}
      return shadowRoot;
    };
  } catch {}

  // 3. Intercept History API for SPA navigation detection
  try {
    const notifyUrlChange = (triggerType) => {
      window.dispatchEvent(new CustomEvent("__stylepeek_url_change", {
        detail: { href: window.location.href, triggerType }
      }));
    };

    const origPushState = history.pushState;
    history.pushState = function (...args) {
      const prev = window.location.href;
      const res = origPushState.apply(this, args);
      if (window.location.href !== prev) notifyUrlChange("pushState");
      return res;
    };

    const origReplaceState = history.replaceState;
    history.replaceState = function (...args) {
      const prev = window.location.href;
      const res = origReplaceState.apply(this, args);
      if (window.location.href !== prev) notifyUrlChange("replaceState");
      return res;
    };

    window.addEventListener("popstate", () => notifyUrlChange("popstate"));
  } catch {}

  // 4. Intercept fetch & XHR to record dynamic 3D assets, shaders, WASM decoders, textures & JSON
  const MODEL_3D_EXT_RE = /\.(glb|gltf|obj|mtl|fbx|stl|usdz|usd|usda|usdc|dae|3ds|ply|3mf|amf|step|stp|iges|igs|babylon|splinecode|splat|ksplat|spz|vrm|bvh|abc|x3d|wrl|off)(\?|#|$)/i;
  const INTERESTING_ASSET_RE = /\.(glb|gltf|bin|hdr|exr|ktx2|dds|wasm|splinecode|draco|obj|mtl|fbx|stl|usdz|usd|usda|usdc|dae|3ds|ply|3mf|amf|step|stp|iges|igs|babylon|splat|ksplat|spz|vrm|bvh|abc|x3d|wrl|off|json|glsl|vert|frag|png|jpe?g|webp|avif|gif|svg|woff2?|ttf|otf)(\?|#|$)/i;
  const MAX_SINGLE_ASSET_BYTES = 28 * 1024 * 1024;
  const MAX_TOTAL_MAIN_BYTES = 56 * 1024 * 1024;
  let totalCapturedBytes = 0;
  const capturedUrls = new Set();

  // Sniff binary magic headers so even extensionless CDN URLs serving 3D models are detected!
  const sniff3DFormatFromBytes = (buf) => {
    try {
      if (!buf || buf.byteLength < 12) return null;
      const b = new Uint8Array(buf, 0, Math.min(32, buf.byteLength));
      // GLB binary glTF: "glTF" (0x67 0x6C 0x54 0x46)
      if (b[0] === 0x67 && b[1] === 0x6c && b[2] === 0x54 && b[3] === 0x46) return "glb";
      // FBX Binary: "Kaydara FBX Binary"
      const headAscii = String.fromCharCode.apply(null, b);
      if (headAscii.startsWith("Kaydara FBX")) return "fbx";
      // PLY: "ply\n" or "ply\r\n"
      if (headAscii.startsWith("ply\n") || headAscii.startsWith("ply\r")) return "ply";
      // ASCII STL: "solid "
      if (headAscii.startsWith("solid ") && buf.byteLength > 84) return "stl";
      // Collada / X3D XML
      if (headAscii.includes("<COLLADA")) return "dae";
      // Draco compressed geometry: "DRACO"
      if (headAscii.startsWith("DRACO")) return "drc";
    } catch {}
    return null;
  };

  const arrayBufferToBase64 = (buffer) => {
    const bytes = new Uint8Array(buffer);
    const chunkSize = 0x8000;
    let binary = "";
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  };

  const emitCapturedNetworkAsset = (url, contentType, status, buf) => {
    try {
      if (!url || !buf || buf.byteLength === 0 || buf.byteLength > MAX_SINGLE_ASSET_BYTES) return;
      const absUrl = new URL(url, window.location.href).href;
      const ct = String(contentType || "application/octet-stream").split(";")[0].trim();
      const sniffed3D = sniff3DFormatFromBytes(buf);
      const extMatch = absUrl.match(MODEL_3D_EXT_RE);
      const is3DModel = Boolean(extMatch || sniffed3D || /model\/(gltf|obj|stl|vnd\.usdz|3mf)/i.test(ct));

      if (is3DModel) {
        const format = (extMatch ? extMatch[1] : (sniffed3D || "glb")).toLowerCase();
        window.dispatchEvent(new CustomEvent("__stylepeek_3d_model_detected", {
          detail: { url: absUrl, format, contentType: ct, size: buf.byteLength }
        }));
      }

      if (totalCapturedBytes + buf.byteLength > MAX_TOTAL_MAIN_BYTES) return;
      if (capturedUrls.has(absUrl)) return;
      const isInteresting =
        is3DModel ||
        INTERESTING_ASSET_RE.test(absUrl) ||
        /octet-stream|gltf|wasm|image\/|font\/|json/i.test(ct);
      if (!isInteresting) return;

      capturedUrls.add(absUrl);
      totalCapturedBytes += buf.byteLength;
      const base64Body = arrayBufferToBase64(buf);
      window.dispatchEvent(new CustomEvent("__stylepeek_network_asset", {
        detail: { url: absUrl, contentType: ct, status: status || 200, size: buf.byteLength, base64Body }
      }));
    } catch {}
  };

  try {
    const origFetch = window.fetch;
    if (origFetch) {
      window.fetch = async function (...args) {
        const response = await origFetch.apply(this, args);
        try {
          const reqUrl = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || response.url;
          if (response && response.ok && reqUrl && !reqUrl.startsWith("data:") && !reqUrl.startsWith("blob:")) {
            const clone = response.clone();
            const ct = clone.headers.get("content-type") || "application/octet-stream";
            clone.arrayBuffer().then(buf => {
              emitCapturedNetworkAsset(reqUrl, ct, clone.status, buf);
            }).catch(() => {});
          }
        } catch {}
        return response;
      };
    }
  } catch {}

  try {
    const origXhrOpen = XMLHttpRequest.prototype.open;
    const origXhrSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, url, ...rest) {
      this.__stylepeekUrl = url;
      this.__stylepeekMethod = method;
      return origXhrOpen.call(this, method, url, ...rest);
    };
    XMLHttpRequest.prototype.send = function (...args) {
      this.addEventListener("load", function () {
        try {
          if ((this.__stylepeekMethod || "GET").toUpperCase() !== "GET") return;
          if (this.status >= 200 && this.status < 300 && this.__stylepeekUrl) {
            const ct = this.getResponseHeader("content-type") || "application/octet-stream";
            if (this.responseType === "arraybuffer" && this.response instanceof ArrayBuffer) {
              emitCapturedNetworkAsset(this.__stylepeekUrl, ct, this.status, this.response);
            } else if (this.responseType === "blob" && this.response instanceof Blob) {
              this.response.arrayBuffer().then(buf => {
                emitCapturedNetworkAsset(this.__stylepeekUrl, ct || this.response.type, this.status, buf);
              }).catch(() => {});
            } else if (this.responseType === "" || this.responseType === "text") {
              const buf = new TextEncoder().encode(this.responseText || "").buffer;
              emitCapturedNetworkAsset(this.__stylepeekUrl, ct, this.status, buf);
            }
          }
        } catch {}
      });
      return origXhrSend.apply(this, args);
    };
  } catch {}

  // 5. Synchronous WebGL/2D Frame Snapshot Helper (runs in microtask right after Three.js rAF render, before buffer swap)
  window.addEventListener("__stylepeek_snapshot_canvases", () => {
    requestAnimationFrame(() => {
      queueMicrotask(() => {
        try {
          document.querySelectorAll("canvas").forEach((canvas, idx) => {
            try {
              if (canvas.width > 0 && canvas.height > 0) {
                const dataUrl = canvas.toDataURL("image/png");
                if (dataUrl && dataUrl.length > 200) {
                  canvas.setAttribute("data-stylepeek-canvas-snapshot", dataUrl);
                  canvas.setAttribute("data-stylepeek-canvas-id", `canvas-${idx}`);
                }
              }
            } catch {}
          });
        } catch {}
        window.dispatchEvent(new CustomEvent("__stylepeek_canvases_ready"));
      });
    });
  });
})();
