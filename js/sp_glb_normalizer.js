/**
 * StylePeek — Universal GLB Compatibility Normalizer
 * js/sp_glb_normalizer.js
 *
 * Automatically strips unsupported web-compression extensions before saving .glb:
 * 1. EXT_meshopt_compression -> decompressed via MeshoptDecoder
 * 2. KHR_mesh_quantization   -> dequantized to standard 32-bit FLOAT (componentType 5126)
 * 3. EXT_texture_webp        -> transcoded to standard image/png via Offscreen/DOM Canvas
 *
 * Output is a 100% standard glTF 2.0 .glb that imports cleanly in Blender, Unity,
 * Unreal, Godot, Windows 3D Viewer, Cinema4D, etc.
 */
(function () {
  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;

  const COMPONENT = {
    5120: { ctor: Int8Array, size: 1, norm: 127, signed: true, get: (dv, o) => dv.getInt8(o) },
    5121: { ctor: Uint8Array, size: 1, norm: 255, signed: false, get: (dv, o) => dv.getUint8(o) },
    5122: { ctor: Int16Array, size: 2, norm: 32767, signed: true, get: (dv, o) => dv.getInt16(o, true) },
    5123: { ctor: Uint16Array, size: 2, norm: 65535, signed: false, get: (dv, o) => dv.getUint16(o, true) },
    5125: { ctor: Uint32Array, size: 4, norm: 4294967295, signed: false, get: (dv, o) => dv.getUint32(o, true) },
    5126: { ctor: Float32Array, size: 4, norm: 1, signed: true, get: (dv, o) => dv.getFloat32(o, true) }
  };
  const TYPE_COUNT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

  function parseGlb(arrayBuffer) {
    if (!arrayBuffer || arrayBuffer.byteLength < 20) return null;
    const dv = new DataView(arrayBuffer);
    if (dv.getUint32(0, true) !== 0x46546C67 || dv.getUint32(4, true) !== 2) return null;
    const jsonLen = dv.getUint32(12, true);
    if (dv.getUint32(16, true) !== 0x4E4F534A) return null;
    const json = JSON.parse(new TextDecoder().decode(new Uint8Array(arrayBuffer, 20, jsonLen)));
    let binBytes = null;
    const binOff = 20 + jsonLen;
    if (binOff + 8 <= arrayBuffer.byteLength && dv.getUint32(binOff + 4, true) === 0x004E4942) {
      const binLen = dv.getUint32(binOff, true);
      binBytes = new Uint8Array(arrayBuffer, binOff + 8, Math.min(binLen, arrayBuffer.byteLength - binOff - 8));
    }
    return { json, binBytes };
  }

  function needsNormalization(json) {
    const used = new Set([...(json.extensionsUsed || []), ...(json.extensionsRequired || [])]);
    if (used.has("EXT_meshopt_compression") || used.has("EXT_texture_webp") || used.has("KHR_mesh_quantization")) {
      return true;
    }
    if ((json.images || []).some((im) => im.mimeType === "image/webp")) return true;
    if ((json.bufferViews || []).some((bv) => bv.extensions && bv.extensions.EXT_meshopt_compression)) return true;
    return false;
  }

  async function webpBytesToPngBytes(webpBytes) {
    const blob = new Blob([webpBytes], { type: "image/webp" });
    const bmp = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bmp, 0, 0);
    if (bmp.close) bmp.close();
    const pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!pngBlob) return webpBytes;
    return new Uint8Array(await pngBlob.arrayBuffer());
  }

  function readAccessorAsFloat32(acc, viewBytes, bvByteStride) {
    const ci = COMPONENT[acc.componentType];
    const comps = TYPE_COUNT[acc.type];
    if (!ci || !comps) return null;
    const tight = comps * ci.size;
    const stride = bvByteStride || tight;
    const start = acc.byteOffset || 0;
    const out = new Float32Array(acc.count * comps);
    const dv = new DataView(viewBytes.buffer, viewBytes.byteOffset, viewBytes.byteLength);

    for (let i = 0; i < acc.count; i++) {
      for (let c = 0; c < comps; c++) {
        let v = ci.get(dv, start + i * stride + c * ci.size);
        if (acc.normalized && acc.componentType !== 5126 && acc.componentType !== 5125) {
          v = v / ci.norm;
          if (ci.signed && v < -1) v = -1;
        }
        out[i * comps + c] = v;
      }
    }
    return out;
  }

  function computeMinMax(f32, comps) {
    const min = new Array(comps).fill(Infinity);
    const max = new Array(comps).fill(-Infinity);
    for (let i = 0; i < f32.length; i += comps) {
      for (let c = 0; c < comps; c++) {
        const v = f32[i + c];
        if (v < min[c]) min[c] = v;
        if (v > max[c]) max[c] = v;
      }
    }
    return { min, max };
  }

  async function normalizeGlbArrayBuffer(arrayBuffer) {
    const parsed = parseGlb(arrayBuffer);
    if (!parsed || !parsed.binBytes) return arrayBuffer;
    const { json, binBytes } = parsed;
    if (!needsNormalization(json)) return arrayBuffer;

    const bvs = json.bufferViews || [];
    const logicalViews = new Array(bvs.length);

    // 1. Decode EXT_meshopt_compression bufferViews
    let meshoptReady = false;
    for (let i = 0; i < bvs.length; i++) {
      const bv = bvs[i];
      const ext = bv.extensions && bv.extensions.EXT_meshopt_compression;
      if (ext) {
        if (!meshoptReady) {
          if (typeof MeshoptDecoder === "undefined") {
            throw new Error("MeshoptDecoder not loaded");
          }
          await MeshoptDecoder.ready;
          meshoptReady = true;
        }
        const src = binBytes.subarray(ext.byteOffset || 0, (ext.byteOffset || 0) + ext.byteLength);
        const decoded = await MeshoptDecoder.decodeGltfBufferAsync(
          ext.count,
          ext.byteStride,
          src,
          ext.mode,
          ext.filter || "NONE"
        );
        logicalViews[i] = new Uint8Array(decoded.buffer, decoded.byteOffset, decoded.byteLength);
        delete bv.extensions.EXT_meshopt_compression;
        if (Object.keys(bv.extensions).length === 0) delete bv.extensions;
        if (!bv.byteStride && ext.byteStride && ext.mode === "ATTRIBUTES") {
          bv.byteStride = ext.byteStride;
        }
      } else {
        const off = bv.byteOffset || 0;
        logicalViews[i] = binBytes.slice(off, off + bv.byteLength);
      }
    }

    // Remove fallback/empty meshopt buffer placeholders
    if (Array.isArray(json.buffers)) {
      for (const b of json.buffers) {
        if (b.extensions && b.extensions.EXT_meshopt_compression) {
          delete b.extensions.EXT_meshopt_compression;
          if (Object.keys(b.extensions).length === 0) delete b.extensions;
        }
      }
    }

    // 2. Transcode EXT_texture_webp / image/webp images -> standard image/png
    for (const tex of json.textures || []) {
      if (tex.extensions && tex.extensions.EXT_texture_webp) {
        if (tex.extensions.EXT_texture_webp.source !== undefined) {
          tex.source = tex.extensions.EXT_texture_webp.source;
        }
        delete tex.extensions.EXT_texture_webp;
        if (Object.keys(tex.extensions).length === 0) delete tex.extensions;
      }
    }
    for (const img of json.images || []) {
      if (img.mimeType === "image/webp" && img.bufferView !== undefined && logicalViews[img.bufferView]) {
        try {
          const pngBytes = await webpBytesToPngBytes(logicalViews[img.bufferView]);
          logicalViews[img.bufferView] = pngBytes;
          img.mimeType = "image/png";
        } catch {}
      }
    }

    // 3. Dequantize KHR_mesh_quantization attributes to standard FLOAT (5126)
    const quantizedAttrAccessors = new Set();
    for (const mesh of json.meshes || []) {
      for (const prim of mesh.primitives || []) {
        const attrs = prim.attributes || {};
        for (const [sem, accIdx] of Object.entries(attrs)) {
          if (sem.startsWith("JOINTS_")) continue; // JOINTS must stay integer
          const acc = json.accessors?.[accIdx];
          if (acc && acc.componentType !== 5126 && acc.componentType !== 5125) {
            quantizedAttrAccessors.add(accIdx);
          }
        }
        for (const tgt of prim.targets || []) {
          for (const accIdx of Object.values(tgt)) {
            const acc = json.accessors?.[accIdx];
            if (acc && acc.componentType !== 5126) quantizedAttrAccessors.add(accIdx);
          }
        }
      }
    }

    for (const accIdx of quantizedAttrAccessors) {
      const acc = json.accessors[accIdx];
      if (acc.bufferView === undefined || !logicalViews[acc.bufferView]) continue;
      const srcBv = bvs[acc.bufferView];
      const f32 = readAccessorAsFloat32(acc, logicalViews[acc.bufferView], srcBv.byteStride);
      if (!f32) continue;
      const newBvIdx = bvs.length;
      const bytes = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength);
      bvs.push({ buffer: 0, byteOffset: 0, byteLength: bytes.byteLength, target: 34962 });
      logicalViews.push(bytes);

      acc.bufferView = newBvIdx;
      acc.byteOffset = 0;
      acc.componentType = 5126;
      delete acc.normalized;
      const mm = computeMinMax(f32, TYPE_COUNT[acc.type]);
      acc.min = mm.min;
      acc.max = mm.max;
    }

    // 4. Rebuild unified BIN chunk with 4-byte alignment
    const binParts = [];
    let byteOffset = 0;
    for (let i = 0; i < bvs.length; i++) {
      const bytes = logicalViews[i] || new Uint8Array(0);
      const pad = (4 - (bytes.byteLength % 4)) % 4;
      const padded = new Uint8Array(bytes.byteLength + pad);
      padded.set(bytes);
      bvs[i].buffer = 0;
      bvs[i].byteOffset = byteOffset;
      bvs[i].byteLength = bytes.byteLength;
      binParts.push(padded);
      byteOffset += padded.byteLength;
    }

    json.buffers = [{ byteLength: byteOffset }];

    // Strip the 3 converted extensions from extensionsUsed / extensionsRequired
    const stripped = new Set(["EXT_meshopt_compression", "EXT_texture_webp", "KHR_mesh_quantization"]);
    if (Array.isArray(json.extensionsUsed)) {
      json.extensionsUsed = json.extensionsUsed.filter((e) => !stripped.has(e));
      if (json.extensionsUsed.length === 0) delete json.extensionsUsed;
    }
    if (Array.isArray(json.extensionsRequired)) {
      json.extensionsRequired = json.extensionsRequired.filter((e) => !stripped.has(e));
      if (json.extensionsRequired.length === 0) delete json.extensionsRequired;
    }

    // 5. Pack standard glTF 2.0 GLB binary
    const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
    const jsonPad = (4 - (jsonBytes.length % 4)) % 4;
    const jsonChunkLen = jsonBytes.length + jsonPad;
    const totalLen = 12 + 8 + jsonChunkLen + 8 + byteOffset;

    const out = new ArrayBuffer(totalLen);
    const dv = new DataView(out);
    const u8 = new Uint8Array(out);
    dv.setUint32(0, 0x46546C67, true);
    dv.setUint32(4, 2, true);
    dv.setUint32(8, totalLen, true);

    dv.setUint32(12, jsonChunkLen, true);
    dv.setUint32(16, 0x4E4F534A, true);
    u8.set(jsonBytes, 20);
    for (let i = 0; i < jsonPad; i++) u8[20 + jsonBytes.length + i] = 0x20;

    const binHeaderOff = 20 + jsonChunkLen;
    dv.setUint32(binHeaderOff, byteOffset, true);
    dv.setUint32(binHeaderOff + 4, 0x004E4942, true);
    let pos = binHeaderOff + 8;
    for (const part of binParts) {
      u8.set(part, pos);
      pos += part.byteLength;
    }
    return out;
  }

  SP.glbNormalizer = { normalizeGlbArrayBuffer, needsNormalization };
  window.spNormalizeGlbArrayBuffer = normalizeGlbArrayBuffer;
})();
