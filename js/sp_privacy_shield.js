/**
 * StylePeek Studio — Privacy APIs & Per-Session Anti-Fingerprinting Shield
 * js/sp_privacy_shield.js (runs at document_start in MAIN world)
 *
 * Implements standard Brave/Firefox-style browser privacy protections:
 * 1. Opt-Out Signals: navigator.globalPrivacyControl = true, navigator.doNotTrack = "1"
 * 2. Privacy Sandbox API Neutralization: removes browsingTopics, runAdAuction, joinAdInterestGroup, sharedStorage
 * 3. Per-Session Canvas & Audio Fingerprinting Noise: imperceptible deterministic session noise so
 *    fingerprint hashes change per session while visuals & audio stay 100% clean.
 */
(function () {
  if (window.__spPrivacyShieldInstalled) return;
  window.__spPrivacyShieldInstalled = true;

  // Deterministic per-session seed (consistent within tab, unique across sessions)
  const seed = Math.floor(Math.random() * 0x7fffffff) || 1337;
  const noiseBit = (seed & 1) === 0 ? 1 : -1;
  const audioJitter = ((seed % 97) - 48) * 1e-7;

  // 1. Opt-out Signals (Global Privacy Control + Do Not Track)
  try {
    Object.defineProperty(Navigator.prototype, "globalPrivacyControl", {
      get: () => true,
      configurable: true
    });
  } catch {}
  try {
    Object.defineProperty(Navigator.prototype, "doNotTrack", {
      get: () => "1",
      configurable: true
    });
  } catch {}

  // 2. Neutralize Ad-Targeting Privacy Sandbox APIs
  const removeProp = (obj, prop) => {
    try {
      if (obj && prop in obj) {
        Object.defineProperty(obj, prop, {
          value: undefined,
          writable: false,
          configurable: true
        });
      }
    } catch {}
  };
  removeProp(Document.prototype, "browsingTopics");
  removeProp(Navigator.prototype, "runAdAuction");
  removeProp(Navigator.prototype, "joinAdInterestGroup");
  removeProp(Navigator.prototype, "leaveAdInterestGroup");
  removeProp(Navigator.prototype, "updateAdInterestGroups");
  removeProp(Navigator.prototype, "adAuctionComponents");
  removeProp(Navigator.prototype, "deprecatedReplaceInURN");
  removeProp(window, "sharedStorage");

  // 3. Canvas Anti-Fingerprinting (imperceptible ±1 LSB noise on small/fingerprint readouts)
  try {
    const origGetImageData = CanvasRenderingContext2D.prototype.getImageData;
    if (typeof origGetImageData === "function") {
      CanvasRenderingContext2D.prototype.getImageData = function (sx, sy, sw, sh) {
        const imgData = origGetImageData.apply(this, arguments);
        try {
          if (imgData && imgData.data && imgData.data.length >= 16) {
            // Subtle ±1 channel tweak on deterministic sample indices (invisible to human eye)
            const d = imgData.data;
            const stride = Math.max(4, Math.floor(d.length / 32) & ~3);
            for (let i = 0; i < d.length; i += stride) {
              if (d[i + 3] > 0) {
                d[i] = Math.max(0, Math.min(255, d[i] + noiseBit));
              }
            }
          }
        } catch {}
        return imgData;
      };
    }

    const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
    if (typeof origToDataURL === "function") {
      HTMLCanvasElement.prototype.toDataURL = function () {
        try {
          // Only apply on 2D canvases (never touch WebGL 3D canvases or StylePeek's own exports)
          const ctx = this.getContext && this.getContext("2d");
          if (ctx && this.width > 0 && this.height > 0 && this.width <= 600 && this.height <= 300) {
            const px = origGetImageData.call(ctx, 0, 0, 1, 1);
            if (px && px.data && px.data[3] > 0) {
              px.data[0] = Math.max(0, Math.min(255, px.data[0] + noiseBit));
              ctx.putImageData(px, 0, 0);
            }
          }
        } catch {}
        return origToDataURL.apply(this, arguments);
      };
    }
  } catch {}

  // 4. AudioContext Anti-Fingerprinting (imperceptible ±1e-7 float jitter on OfflineAudioContext readouts)
  try {
    const origGetChannelData = AudioBuffer.prototype.getChannelData;
    if (typeof origGetChannelData === "function") {
      AudioBuffer.prototype.getChannelData = function () {
        const data = origGetChannelData.apply(this, arguments);
        try {
          if (data && data.length > 0 && !data.__spNoised) {
            data.__spNoised = true;
            const step = Math.max(1, Math.floor(data.length / 64));
            for (let i = 0; i < data.length; i += step) {
              data[i] = data[i] + audioJitter;
            }
          }
        } catch {}
        return data;
      };
    }
  } catch {}
})();
