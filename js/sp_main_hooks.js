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
      const isInlineUrl = url.startsWith("data:") || url.startsWith("blob:");
      const absUrl = isInlineUrl ? url : new URL(url, window.location.href).href;
      const ct = String(contentType || "application/octet-stream").split(";")[0].trim();
      const sniffed3D = sniff3DFormatFromBytes(buf);
      const extMatch = isInlineUrl ? null : absUrl.match(MODEL_3D_EXT_RE);
      const is3DModel = Boolean(extMatch || sniffed3D || /model\/(gltf|obj|stl|vnd\.usdz|3mf)/i.test(ct));

      if (is3DModel) {
        const format = (extMatch ? extMatch[1] : (sniffed3D || "glb")).toLowerCase();
        const keyUrl = isInlineUrl ? `embedded://${format}/${buf.byteLength}_${Date.now()}` : absUrl;
        const base64Body = arrayBufferToBase64(buf);
        window.dispatchEvent(new CustomEvent("__stylepeek_3d_model_detected", {
          detail: {
            url: keyUrl,
            format,
            contentType: ct,
            size: buf.byteLength,
            dataUrl: `data:${ct || "model/gltf-binary"};base64,${base64Body}`
          }
        }));
        if (isInlineUrl) return;
      }

      if (isInlineUrl) return;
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
          if (response && response.ok && reqUrl) {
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

  // 4b. Hook URL.createObjectURL(blob) to catch Blob-based 3D models (Three.js, Meshy, Spline, Sketchfab)
  try {
    const origCreateObjectURL = URL.createObjectURL;
    if (origCreateObjectURL) {
      URL.createObjectURL = function (obj) {
        const blobUrl = origCreateObjectURL.call(this, obj);
        try {
          if (typeof MediaSource !== "undefined" && obj instanceof MediaSource) {
            obj.__spBlobUrl = blobUrl;
            window.__spMediaSources = window.__spMediaSources || new Map();
            window.__spMediaSources.set(blobUrl, obj);
            if (window.__spMediaSources.size > 4) {
              const oldest = window.__spMediaSources.keys().next().value;
              if (oldest) window.__spMediaSources.delete(oldest);
            }
          } else if (obj instanceof Blob && obj.size >= 64 && obj.size <= MAX_SINGLE_ASSET_BYTES) {
            obj.slice(0, 32).arrayBuffer().then((head) => {
              const sniffed = sniff3DFormatFromBytes(head);
              if (sniffed || /model\/(gltf|obj|stl|vnd\.usdz|3mf)/i.test(obj.type || "")) {
                obj.arrayBuffer().then((fullBuf) => {
                  emitCapturedNetworkAsset(blobUrl, obj.type || "model/gltf-binary", 200, fullBuf);
                }).catch(() => {});
              }
            }).catch(() => {});
          }
        } catch {}
        return blobUrl;
      };
    }
  } catch {}

  // 4e. Universal MediaSource / SourceBuffer.appendBuffer hook (lossless capture of blob: MSE video streams, zero site-specific hacks)
  try {
    if (typeof MediaSource !== "undefined" && MediaSource.prototype && !MediaSource.prototype.__spMsePatched) {
      MediaSource.prototype.__spMsePatched = true;
      const MAX_MSE_BYTES = 45 * 1024 * 1024;
      const origAddSB = MediaSource.prototype.addSourceBuffer;
      MediaSource.prototype.addSourceBuffer = function (mimeType) {
        const sb = origAddSB.apply(this, arguments);
        try {
          this.__spBuffers = this.__spBuffers || [];
          const record = { mime: String(mimeType || "video/mp4"), chunks: [], bytes: 0 };
          this.__spBuffers.push(record);
          const origAppend = sb.appendBuffer;
          if (typeof origAppend === "function") {
            sb.appendBuffer = function (data) {
              try {
                if (data && record.bytes < MAX_MSE_BYTES) {
                  const view = data instanceof ArrayBuffer
                    ? new Uint8Array(data)
                    : (ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : null);
                  if (view && view.byteLength > 0 && record.bytes + view.byteLength <= MAX_MSE_BYTES) {
                    record.chunks.push(view.slice());
                    record.bytes += view.byteLength;
                  }
                }
              } catch {}
              return origAppend.apply(this, arguments);
            };
          }
        } catch {}
        return sb;
      };

      window.addEventListener("__stylepeek_export_mse_video", (ev) => {
        const reqId = ev?.detail?.reqId || "";
        const blobUrl = ev?.detail?.blobUrl || "";
        try {
          const map = window.__spMediaSources;
          const ms = (map && blobUrl && map.get(blobUrl)) || (map && Array.from(map.values()).pop());
          const buffers = ms && Array.isArray(ms.__spBuffers) ? ms.__spBuffers : [];
          const vidTrack = buffers
            .filter((b) => /^video\//i.test(b.mime) && b.chunks.length > 0)
            .sort((a, b) => b.bytes - a.bytes)[0] || buffers.sort((a, b) => b.bytes - a.bytes)[0];
          if (!vidTrack || vidTrack.chunks.length === 0) {
            window.dispatchEvent(new CustomEvent("__stylepeek_mse_video_ready", { detail: { reqId, ok: false } }));
            return;
          }
          const baseMime = vidTrack.mime.split(";")[0].trim() || "video/mp4";
          const outBlob = new Blob(vidTrack.chunks, { type: baseMime });
          const outUrl = URL.createObjectURL(outBlob);
          window.dispatchEvent(new CustomEvent("__stylepeek_mse_video_ready", {
            detail: { reqId, ok: true, url: outUrl, mime: baseMime, size: outBlob.size }
          }));
        } catch {
          window.dispatchEvent(new CustomEvent("__stylepeek_mse_video_ready", { detail: { reqId, ok: false } }));
        }
      });
    }
  } catch {}

  // 4c. Scan window globals for embedded base64 GLB payloads (e.g. ramen-3d-data.js / GLTFLoader.parse)
  const emittedGlobalKeys = new Set();
  function scanGlobalEmbedded3DModels() {
    try {
      const checkVal = (val, label) => {
        if (typeof val !== "string" || val.length < 200 || emittedGlobalKeys.has(label)) return;
        let b64 = "";
        if (val.startsWith("Z2xURg")) {
          b64 = val;
        } else {
          const m = /^data:[^;]*;base64,(Z2xURg[A-Za-z0-9+/=\s]+)/.exec(val);
          if (m) b64 = m[1];
        }
        if (!b64) return;
        emittedGlobalKeys.add(label);
        const cleanB64 = b64.replace(/\s+/g, "");
        const approxBytes = Math.floor((cleanB64.length * 3) / 4);
        window.dispatchEvent(new CustomEvent("__stylepeek_3d_model_detected", {
          detail: {
            url: `embedded://glb/${label.replace(/[^a-zA-Z0-9._-]/g, "_")}.glb`,
            format: "glb",
            contentType: "model/gltf-binary",
            size: approxBytes,
            dataUrl: `data:model/gltf-binary;base64,${cleanB64}`
          }
        }));
      };

      for (const key of Object.keys(window)) {
        if (key.startsWith("__stylepeek") || key.startsWith("webkit")) continue;
        let v;
        try { v = window[key]; } catch { continue; }
        if (typeof v === "string") {
          checkVal(v, key);
        } else if (v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Node) && !(v instanceof Window)) {
          let subKeys;
          try { subKeys = Object.keys(v).slice(0, 24); } catch { continue; }
          for (const sk of subKeys) {
            try {
              if (typeof v[sk] === "string") checkVal(v[sk], `${key}_${sk}`);
            } catch {}
          }
        }
      }
    } catch {}
  }

  window.addEventListener("load", () => setTimeout(scanGlobalEmbedded3DModels, 800), { once: true });
  window.addEventListener("__stylepeek_rescan_3d_globals", scanGlobalEmbedded3DModels);

  // 4d. Patch window.Worker to intercept any GLB ArrayBuffer ('glTF' magic bytes) returned from Web Workers (Meshy, Draco, Three.js)
  try {
    const OrigWorker = window.Worker;
    if (typeof OrigWorker === "function" && !OrigWorker.__spPatched) {
      const hasGlbMagic = (buf) => {
        if (!(buf instanceof ArrayBuffer) || buf.byteLength < 12) return false;
        const b = new Uint8Array(buf, 0, 4);
        return b[0] === 0x67 && b[1] === 0x6c && b[2] === 0x54 && b[3] === 0x46;
      };
      const findGlbInPayload = (data) => {
        if (!data) return null;
        if (hasGlbMagic(data)) return data;
        if (data instanceof ArrayBuffer || typeof data !== "object") return null;
        if (hasGlbMagic(data.data)) return data.data;
        if (hasGlbMagic(data.buffer)) return data.buffer;
        if (hasGlbMagic(data.result)) return data.result;
        for (const k of Object.keys(data)) {
          const v = data[k];
          if (hasGlbMagic(v)) return v;
          if (v && typeof v === "object" && !(v instanceof ArrayBuffer)) {
            for (const k2 of Object.keys(v)) {
              if (hasGlbMagic(v[k2])) return v[k2];
            }
          }
        }
        return null;
      };
      const seenWorkerSizes = new Set();
      const inspectWorkerData = (data) => {
        try {
          const buf = findGlbInPayload(data);
          if (!buf || buf.byteLength > MAX_SINGLE_ASSET_BYTES) return;
          const sig = `${buf.byteLength}_${new Uint8Array(buf, 0, 16).join(",")}`;
          if (seenWorkerSizes.has(sig)) return;
          seenWorkerSizes.add(sig);
          const base64Body = arrayBufferToBase64(buf.slice(0));
          const titleSlug = (document.title || "model").replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 32) || "model";
          window.dispatchEvent(new CustomEvent("__stylepeek_3d_model_detected", {
            detail: {
              url: `embedded://glb/${titleSlug}_${buf.byteLength}.glb`,
              format: "glb",
              contentType: "model/gltf-binary",
              size: buf.byteLength,
              dataUrl: `data:model/gltf-binary;base64,${base64Body}`
            }
          }));
        } catch {}
      };

      class SPPatchedWorker extends OrigWorker {
        constructor(url, opts) {
          super(url, opts);
          let _handler = null;
          const self = this;
          try {
            Object.defineProperty(this, "onmessage", {
              get() { return _handler; },
              set(fn) {
                _handler = function (ev) {
                  inspectWorkerData(ev?.data);
                  return typeof fn === "function" ? fn.call(self, ev) : undefined;
                };
                Object.getOwnPropertyDescriptor(OrigWorker.prototype, "onmessage")?.set?.call(self, _handler);
              },
              configurable: true
            });
          } catch {}
          const origAEL = this.addEventListener.bind(this);
          this.addEventListener = function (type, fn, listenerOpts) {
            if (type === "message" && typeof fn === "function") {
              return origAEL(type, function (ev) {
                inspectWorkerData(ev?.data);
                return fn.call(self, ev);
              }, listenerOpts);
            }
            return origAEL(type, fn, listenerOpts);
          };
        }
      }
      SPPatchedWorker.__spPatched = true;
      window.Worker = SPPatchedWorker;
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

  // 4e. Universal Live WebGL Geometry + UVs + texImage2D Textures -> Binary .GLB (glTF 2.0) Fallback
  try {
    const glBufferDataMap = new WeakMap(); // WebGLBuffer -> TypedArray
    const glTextureCanvasMap = new WeakMap(); // WebGLTexture -> HTMLCanvasElement (PNG-ready)
    const capturedMeshes = [];
    const seenMeshHashes = new Set();

    const captureTextureSourceToCanvas = (src, wHint, hHint) => {
      try {
        if (!src) return null;
        let w = 0, h = 0;
        if (src instanceof HTMLImageElement) { w = src.naturalWidth || src.width; h = src.naturalHeight || src.height; }
        else if (src instanceof HTMLCanvasElement) { w = src.width; h = src.height; }
        else if (typeof ImageBitmap !== "undefined" && src instanceof ImageBitmap) { w = src.width; h = src.height; }
        else if (src instanceof ImageData) { w = src.width; h = src.height; }
        else if (src instanceof Uint8Array && wHint >= 32 && hHint >= 32 && src.length >= wHint * hHint * 4) {
          w = wHint; h = hHint;
        }
        if (w < 32 || h < 32) return null;
        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const cw = Math.max(1, Math.round(w * scale));
        const ch = Math.max(1, Math.round(h * scale));
        const c = document.createElement("canvas");
        c.width = cw;
        c.height = ch;
        const ctx = c.getContext("2d");
        if (src instanceof ImageData) {
          const tmp = document.createElement("canvas");
          tmp.width = w; tmp.height = h;
          tmp.getContext("2d").putImageData(src, 0, 0);
          ctx.drawImage(tmp, 0, 0, cw, ch);
        } else if (src instanceof Uint8Array) {
          const tmp = document.createElement("canvas");
          tmp.width = w; tmp.height = h;
          const id = new ImageData(new Uint8ClampedArray(src.buffer, src.byteOffset, w * h * 4), w, h);
          tmp.getContext("2d").putImageData(id, 0, 0);
          ctx.drawImage(tmp, 0, 0, cw, ch);
        } else {
          ctx.drawImage(src, 0, 0, cw, ch);
        }
        return c;
      } catch {
        return null;
      }
    };

    const patchGlProto = (Proto) => {
      if (!Proto || Proto.__spGlHooked) return;
      Proto.__spGlHooked = true;

      const origBindBuffer = Proto.bindBuffer;
      const origBufferData = Proto.bufferData;
      const origVertexAttribPointer = Proto.vertexAttribPointer;
      const origActiveTexture = Proto.activeTexture;
      const origBindTexture = Proto.bindTexture;
      const origTexImage2D = Proto.texImage2D;
      const origDrawElements = Proto.drawElements;
      const origDrawArrays = Proto.drawArrays;

      Proto.bindBuffer = function (target, buffer) {
        if (target === 0x8892) this.__spArrayBuf = buffer; // ARRAY_BUFFER
        else if (target === 0x8893) this.__spElemBuf = buffer; // ELEMENT_ARRAY_BUFFER
        return origBindBuffer.call(this, target, buffer);
      };

      Proto.activeTexture = function (unit) {
        this.__spActiveTexUnit = unit - 0x84C0;
        return origActiveTexture.call(this, unit);
      };

      Proto.bindTexture = function (target, tex) {
        if (target === 0x0DE1) { // TEXTURE_2D
          if (!this.__spBoundTex) this.__spBoundTex = new Map();
          this.__spBoundTex.set(this.__spActiveTexUnit || 0, tex);
        }
        return origBindTexture.call(this, target, tex);
      };

      Proto.texImage2D = function (...args) {
        try {
          if (args[0] === 0x0DE1 && this.__spBoundTex) {
            const tex = this.__spBoundTex.get(this.__spActiveTexUnit || 0);
            if (tex) {
              let src = null, w = 0, h = 0;
              if (args.length === 6) {
                src = args[5];
              } else if (args.length >= 9) {
                w = Number(args[3]) || 0;
                h = Number(args[4]) || 0;
                src = args[8];
              }
              const c = captureTextureSourceToCanvas(src, w, h);
              if (c) glTextureCanvasMap.set(tex, c);
            }
          }
        } catch {}
        return origTexImage2D.apply(this, args);
      };

      Proto.bufferData = function (target, data, usage, ...rest) {
        try {
          if (data && ArrayBuffer.isView(data) && data.byteLength >= 36 && data.byteLength <= 16 * 1024 * 1024) {
            const buf = target === 0x8892 ? this.__spArrayBuf : (target === 0x8893 ? this.__spElemBuf : null);
            if (buf) {
              const copy = new data.constructor(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
              glBufferDataMap.set(buf, copy);
            }
          }
        } catch {}
        return origBufferData.call(this, target, data, usage, ...rest);
      };

      Proto.vertexAttribPointer = function (index, size, type, normalized, stride, offset) {
        try {
          if (!this.__spAttribs) this.__spAttribs = new Map();
          this.__spAttribs.set(index, { buffer: this.__spArrayBuf, size, type, stride, offset });
        } catch {}
        return origVertexAttribPointer.call(this, index, size, type, normalized, stride, offset);
      };

      const recordDrawCall = (gl, mode, count, indexType, indexOffset) => {
        try {
          if (mode !== 4 || count < 12 || capturedMeshes.length >= 48) return; // 4 = TRIANGLES
          const attribs = gl.__spAttribs;
          if (!attribs || attribs.size === 0) return;
          let posAttr = attribs.get(0);
          if (!posAttr || posAttr.size !== 3 || posAttr.type !== 0x1406) {
            for (const a of attribs.values()) {
              if (a.size === 3 && a.type === 0x1406) { posAttr = a; break; }
            }
          }
          if (!posAttr || !posAttr.buffer) return;
          const rawPos = glBufferDataMap.get(posAttr.buffer);
          if (!rawPos || rawPos.byteLength < 36) return;

          const f32 = rawPos instanceof Float32Array ? rawPos : new Float32Array(rawPos.buffer, rawPos.byteOffset, Math.floor(rawPos.byteLength / 4));
          const strideFloats = posAttr.stride ? Math.floor(posAttr.stride / 4) : 3;
          const offFloats = posAttr.offset ? Math.floor(posAttr.offset / 4) : 0;
          const vertCount = Math.floor((f32.length - offFloats) / strideFloats);
          if (vertCount < 4 || vertCount > 250000) return;

          // Also capture TEXCOORD_0 (VEC2 float attribute)
          let uvs = null;
          for (const a of attribs.values()) {
            if (a !== posAttr && a.size === 2 && a.type === 0x1406 && a.buffer) {
              const rawUv = glBufferDataMap.get(a.buffer);
              if (rawUv) {
                const uf32 = rawUv instanceof Float32Array ? rawUv : new Float32Array(rawUv.buffer, rawUv.byteOffset, Math.floor(rawUv.byteLength / 4));
                const uStride = a.stride ? Math.floor(a.stride / 4) : 2;
                const uOff = a.offset ? Math.floor(a.offset / 4) : 0;
                if (Math.floor((uf32.length - uOff) / uStride) >= vertCount) {
                  uvs = new Float32Array(vertCount * 2);
                  for (let i = 0; i < vertCount; i++) {
                    const b = uOff + i * uStride;
                    uvs[i * 2] = uf32[b] || 0;
                    uvs[i * 2 + 1] = uf32[b + 1] || 0;
                  }
                  break;
                }
              }
            }
          }

          let indices = null;
          if (indexType && gl.__spElemBuf) {
            const rawIdx = glBufferDataMap.get(gl.__spElemBuf);
            if (rawIdx) {
              const isU32 = indexType === 0x1405;
              const idxArr = isU32
                ? new Uint32Array(rawIdx.buffer, rawIdx.byteOffset + (indexOffset || 0), Math.min(count, Math.floor((rawIdx.byteLength - (indexOffset || 0)) / 4)))
                : new Uint16Array(rawIdx.buffer, rawIdx.byteOffset + (indexOffset || 0), Math.min(count, Math.floor((rawIdx.byteLength - (indexOffset || 0)) / 2)));
              if (idxArr.length >= 3) indices = new Uint32Array(idxArr);
            }
          }

          const hash = `${vertCount}_${indices ? indices.length : count}_${f32[offFloats]?.toFixed(3)}_${f32[offFloats + 1]?.toFixed(3)}`;
          if (seenMeshHashes.has(hash)) return;
          seenMeshHashes.add(hash);

          const positions = new Float32Array(vertCount * 3);
          for (let i = 0; i < vertCount; i++) {
            const base = offFloats + i * strideFloats;
            positions[i * 3] = f32[base] || 0;
            positions[i * 3 + 1] = f32[base + 1] || 0;
            positions[i * 3 + 2] = f32[base + 2] || 0;
          }

          // Grab currently bound texture canvas (unit 0 or first bound unit with a captured canvas)
          let textureCanvas = null;
          if (gl.__spBoundTex) {
            const t0 = gl.__spBoundTex.get(0);
            if (t0 && glTextureCanvasMap.has(t0)) {
              textureCanvas = glTextureCanvasMap.get(t0);
            } else {
              for (const t of gl.__spBoundTex.values()) {
                if (t && glTextureCanvasMap.has(t)) { textureCanvas = glTextureCanvasMap.get(t); break; }
              }
            }
          }

          capturedMeshes.push({ positions, uvs, indices, textureCanvas });
        } catch {}
      };

      Proto.drawElements = function (mode, count, type, offset) {
        recordDrawCall(this, mode, count, type, offset);
        return origDrawElements.call(this, mode, count, type, offset);
      };
      Proto.drawArrays = function (mode, first, count) {
        recordDrawCall(this, mode, count, 0, 0);
        return origDrawArrays.call(this, mode, first, count);
      };
    };

    let glHooksInstalled = false;
    const ensureGlHooksInstalled = () => {
      if (glHooksInstalled) return;
      glHooksInstalled = true;
      if (typeof WebGLRenderingContext !== "undefined") patchGlProto(WebGLRenderingContext.prototype);
      if (typeof WebGL2RenderingContext !== "undefined") patchGlProto(WebGL2RenderingContext.prototype);
    };

    async function packMeshesToGlb(meshes) {
      if (!meshes || meshes.length === 0) return null;
      const binChunks = [];
      let byteOffset = 0;
      const bufferViews = [];
      const accessors = [];
      const gltfMeshes = [];
      const nodes = [];
      const images = [];
      const textures = [];
      const materials = [];
      const texCanvasToMatIdx = new Map();

      const pushBytes = (bytes, target) => {
        const pad = (4 - (bytes.byteLength % 4)) % 4;
        const padded = new Uint8Array(bytes.byteLength + pad);
        padded.set(bytes);
        const bvIdx = bufferViews.length;
        const bv = { buffer: 0, byteOffset, byteLength: bytes.byteLength };
        if (target) bv.target = target;
        bufferViews.push(bv);
        binChunks.push(padded);
        byteOffset += padded.byteLength;
        return bvIdx;
      };

      const pushTypedArray = (arr, target) => pushBytes(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength), target);

      for (let idx = 0; idx < meshes.length; idx++) {
        const m = meshes[idx];
        const pos = m.positions;
        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        for (let i = 0; i < pos.length; i += 3) {
          const x = pos[i], y = pos[i + 1], z = pos[i + 2];
          if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
          if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
        }
        if (!Number.isFinite(minX)) continue;

        const posBv = pushTypedArray(pos, 34962);
        const posAcc = accessors.length;
        accessors.push({
          bufferView: posBv,
          componentType: 5126,
          count: pos.length / 3,
          type: "VEC3",
          min: [minX, minY, minZ],
          max: [maxX, maxY, maxZ]
        });

        const prim = { attributes: { POSITION: posAcc }, mode: 4 };
        if (m.uvs && m.uvs.length === (pos.length / 3) * 2) {
          const uvBv = pushTypedArray(m.uvs, 34962);
          const uvAcc = accessors.length;
          accessors.push({
            bufferView: uvBv,
            componentType: 5126,
            count: m.uvs.length / 2,
            type: "VEC2"
          });
          prim.attributes.TEXCOORD_0 = uvAcc;
        }
        if (m.indices && m.indices.length >= 3) {
          const idxBv = pushTypedArray(m.indices, 34963);
          const idxAcc = accessors.length;
          accessors.push({
            bufferView: idxBv,
            componentType: 5125,
            count: m.indices.length,
            type: "SCALAR"
          });
          prim.indices = idxAcc;
        }

        if (m.textureCanvas && prim.attributes.TEXCOORD_0 !== undefined) {
          let matIdx = texCanvasToMatIdx.get(m.textureCanvas);
          if (matIdx === undefined) {
            try {
              const pngBlob = await new Promise((resolve) => m.textureCanvas.toBlob(resolve, "image/png"));
              if (pngBlob) {
                const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
                const imgBv = pushBytes(pngBytes, 0);
                const imgIdx = images.length;
                images.push({ bufferView: imgBv, mimeType: "image/png" });
                const texIdx = textures.length;
                textures.push({ source: imgIdx });
                matIdx = materials.length;
                materials.push({
                  name: `mat_${matIdx}`,
                  pbrMetallicRoughness: {
                    baseColorTexture: { index: texIdx },
                    metallicFactor: 0.1,
                    roughnessFactor: 0.7
                  }
                });
                texCanvasToMatIdx.set(m.textureCanvas, matIdx);
              }
            } catch {}
          }
          if (matIdx !== undefined) prim.material = matIdx;
        }

        const meshIdx = gltfMeshes.length;
        gltfMeshes.push({ name: `mesh_${idx}`, primitives: [prim] });
        nodes.push({ name: `node_${idx}`, mesh: meshIdx });
      }

      if (gltfMeshes.length === 0) return null;

      const jsonObj = {
        asset: { version: "2.0", generator: "StylePeek Live WebGL-to-GLB Exporter" },
        scene: 0,
        scenes: [{ nodes: nodes.map((_, i) => i) }],
        nodes,
        meshes: gltfMeshes,
        accessors,
        bufferViews,
        buffers: [{ byteLength: byteOffset }]
      };
      if (images.length) jsonObj.images = images;
      if (textures.length) jsonObj.textures = textures;
      if (materials.length) jsonObj.materials = materials;

      const jsonRaw = new TextEncoder().encode(JSON.stringify(jsonObj));
      const jsonPad = (4 - (jsonRaw.length % 4)) % 4;
      const jsonChunkLen = jsonRaw.length + jsonPad;
      const totalLen = 12 + 8 + jsonChunkLen + 8 + byteOffset;

      const out = new ArrayBuffer(totalLen);
      const dv = new DataView(out);
      const u8 = new Uint8Array(out);
      dv.setUint32(0, 0x46546C67, true);
      dv.setUint32(4, 2, true);
      dv.setUint32(8, totalLen, true);

      dv.setUint32(12, jsonChunkLen, true);
      dv.setUint32(16, 0x4E4F534A, true);
      u8.set(jsonRaw, 20);
      for (let i = 0; i < jsonPad; i++) u8[20 + jsonRaw.length + i] = 0x20;

      const binHeaderOff = 20 + jsonChunkLen;
      dv.setUint32(binHeaderOff, byteOffset, true);
      dv.setUint32(binHeaderOff + 4, 0x004E4942, true);
      let writePos = binHeaderOff + 8;
      for (const ch of binChunks) {
        u8.set(ch, writePos);
        writePos += ch.byteLength;
      }
      return out;
    }

    window.addEventListener("__stylepeek_export_webgl_glb", async () => {
      try {
        ensureGlHooksInstalled();
        if (capturedMeshes.length === 0) {
          await new Promise((r) => setTimeout(r, 250));
        }
        const glbBuf = await packMeshesToGlb(capturedMeshes);
        if (!glbBuf) return;
        const base64Body = arrayBufferToBase64(glbBuf);
        const titleSlug = (document.title || "webgl_scene").replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 32) || "webgl_scene";
        window.dispatchEvent(new CustomEvent("__stylepeek_3d_model_detected", {
          detail: {
            url: `embedded://glb/${titleSlug}_webgl_capture.glb`,
            format: "glb",
            contentType: "model/gltf-binary",
            size: glbBuf.byteLength,
            dataUrl: `data:model/gltf-binary;base64,${base64Body}`
          }
        }));
      } catch {}
    });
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
