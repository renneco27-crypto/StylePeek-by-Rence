/**
 * StylePeek Studio — Shared PPT_DEV_META Data Contract & OpenXML Tag Bridge
 * js/sp_ppt_meta.js
 */
(function () {
  window.StylePeek = window.StylePeek || {};
  const SP = window.StylePeek;

  const PPT_DEV_META_TAG = "PPT_DEV_META";
  const PPT_DOM_ID_TAG = "DOM_ID";
  const MORPH_PREFIX = "!!";

  function sanitizeDomId(rawId, fallbackIndex = 1) {
    const cleaned = String(rawId || "")
      .replace(/^!!+/, "")
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "");
    return cleaned || `el-${fallbackIndex}`;
  }

  function toMorphName(domId) {
    return `${MORPH_PREFIX}${sanitizeDomId(domId)}`;
  }

  function createDefaultPptDevMeta(overrides = {}) {
    const domId = sanitizeDomId(overrides.domId || overrides.morphName || "element-1");
    const statesIn = overrides.states || {};
    const baseDefaults = {
      x: 0, y: 0, z: 0, width: 200, height: 100,
      pitch: 0, yaw: 0, roll: 0,
      opacity: 1, scale: 1, scaleX: 1, scaleY: 1,
      fill: "#FAF9F6", stroke: "#DCD9CE", strokeWidth: 0, borderRadius: 0,
      textColor: "#1C1C1E", fontSize: 16, fontFamily: "Inter, sans-serif",
      fontWeight: "400", textAlign: "left", textContent: "",
      backdropBlur: 0, boxShadow: "", gradientCss: ""
    };
    const hoverDefaults = {
      enabled: false, opacity: 1, backdropBlur: 16, specularBorder: true,
      z: 0, pitch: 0, yaw: 0, roll: 0, scale: 1, scaleX: 1, scaleY: 1,
      fill: "", textColor: "", effectSocket: "none",
      socketParams: {
        hoverOpacity: 0.25, blurRadius: 16, specularStrength: 0.65,
        rippleFreq: 0.025, rippleScale: 18, flameSpeed: 2.4,
        flameIntensity: 1.0, magnetStrength: 0.35, splitGapPx: 8
      }
    };
    const clickDefaults = {
      enabled: false, scale: 0.95, targetSlide: null, url: "", toggleClass: ""
    };

    return {
      version: "1.0.0",
      domId,
      morphName: toMorphName(domId),
      tagName: String(overrides.tagName || "div").toLowerCase(),
      groupRole: overrides.groupRole || "none",
      originalCss: overrides.originalCss || "",
      originalClasses: overrides.originalClasses || "",
      selectorPath: overrides.selectorPath || `[data-ppt-dom-id="${domId}"]`,
      flexGridLayout: Object.assign({
        display: "block", flexDirection: "row", justifyContent: "flex-start",
        alignItems: "stretch", flexWrap: "nowrap", gapPx: 0,
        gridColumns: "", paddingPx: [0, 0, 0, 0], parentDomId: ""
      }, overrides.flexGridLayout || {}),
      breakpointConfig: Object.assign({
        preset: "desktop-1440", viewportWidth: 1440, viewportHeight: 810, linkedBreakpoints: []
      }, overrides.breakpointConfig || {}),
      states: {
        base: Object.assign({}, baseDefaults, statesIn.base || {}),
        hover: Object.assign({}, hoverDefaults, statesIn.hover || {}, {
          socketParams: Object.assign({}, hoverDefaults.socketParams, (statesIn.hover && statesIn.hover.socketParams) || {})
        }),
        click: Object.assign({}, clickDefaults, statesIn.click || {})
      },
      zStackConfig: Object.assign({
        enabled: false, zGapPx: 25, fanAngleDeg: 0, hingeAnchor: "left-center",
        orthoFrontLock: true, unfoldMode: "none", sliceCount: 12, castInterLayerShadows: true
      }, overrides.zStackConfig || {}),
      cameraRigConfig: Object.assign({
        scrollMode: "none", scrollDepthPct: 0, fov: 45, camX: 0, camY: 0, camZ: 800, camYaw: 0, camPitch: 0
      }, overrides.cameraRigConfig || {}),
      loopRigConfig: Object.assign({
        preset: "none", speed: 1.0, amplitude: 16, glbAutoPlay: true
      }, overrides.loopRigConfig || {}),
      physicsBlocksConfig: Object.assign({
        enabled: false, algorithm: "two-pass-uv", cols: 8, rows: 8,
        restitution: 0.55, dropHeight: 340, chaosSeed: 42,
        kp: 28, kd: 7.5, durationSec: 2.4, multiStateTargetDomId: "", backFaceImageSrc: ""
      }, overrides.physicsBlocksConfig || {}),
      boneRigConfig: Object.assign({
        enabled: false, pins: [], physicsMode: "none", stiffness: 0.22, damping: 0.85, waveSpeed: 2.0
      }, overrides.boneRigConfig || {}),
      lightingMaterialConfig: Object.assign({
        materialPreset: "none", cursorLight: false, cursorLightColor: "#FFFFFF", cursorLightIntensity: 1.5, lights: []
      }, overrides.lightingMaterialConfig || {}),
      curveConfig: Object.assign({
        gradientEnabled: false, customEaseEnabled: false,
        bezierPoints: [0.25, 0.1, 0.25, 1.0],
        splineControlPoints: [{ x: 0, y: 0 }, { x: 0.33, y: 0.25 }, { x: 0.66, y: 0.78 }, { x: 1, y: 1 }],
        colorA: "#C84B44", colorB: "#7CE0D3", colorSpace: "oklch", angleDeg: 135,
        meshEnabled: false, meshNodes: []
      }, overrides.curveConfig || {}),
      motionBlur: Object.assign({ enabled: false, intensity: 0.75 }, overrides.motionBlur || {}),
      maskConfig: Object.assign({ isMask: false, mode: "eraser-holdout", targetIds: [], occluderZ: 20 }, overrides.maskConfig || {}),
      gsapBindings: Object.assign({
        splitText: "none", staggerDelay: 0.04, dropSpinPhysics: 0, waveEasing: "back.out(1.7)",
        inlineStickers: {}, motionPathId: "", elasticStringPhysics: false, stretchAttachedText: false,
        logoRevealMode: "none", splineDots: [], morphTargetId: "", microPreset: "none",
        staggerStartSec: 0, staggerDurationSec: 0.8, tileGridSize: 4
      }, overrides.gsapBindings || {}),
      customSnippet: Object.assign({
        rawCode: "", scopedCode: "", extractedSliders: {}, extractedColors: {}
      }, overrides.customSnippet || {}),
      universalAsset: Object.assign({
        kind: "none", sourceName: "", glslCode: "", lottieJson: "", assetDataUri: "", trigger: "loop"
      }, overrides.universalAsset || {}),
      proxyBake: Object.assign({
        enabled: true, hasProxyFill: false, originalFillBackup: null, lastHash: ""
      }, overrides.proxyBake || {})
    };
  }

  function xmlEscapeAttr(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function buildOpenXmlTagListXml(tagsDict) {
    const entries = Object.entries(tagsDict || {})
      .map(([k, v]) => `  <p:tag name="${xmlEscapeAttr(k)}" val="${xmlEscapeAttr(v)}"/>`)
      .join("\n");
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:tagLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">\n${entries}\n</p:tagLst>`;
  }

  async function injectDevMetaIntoPptxZip(zip, slideShapeMetas = [], devmodeBundle = null) {
    let globalTagIndex = 100;
    Object.keys(zip.files).forEach(p => {
      const m = /ppt\/tags\/tag(\d+)\.xml$/i.exec(p);
      if (m) globalTagIndex = Math.max(globalTagIndex, Number(m[1]) + 1);
    });

    const addedTagParts = [];
    for (let sIdx = 0; sIdx < slideShapeMetas.length; sIdx++) {
      const slideNum = sIdx + 1;
      const slidePath = `ppt/slides/slide${slideNum}.xml`;
      const relsPath = `ppt/slides/_rels/slide${slideNum}.xml.rels`;
      if (!zip.file(slidePath)) continue;

      let slideXml = await zip.file(slidePath).async("string");
      let relsXml = zip.file(relsPath)
        ? await zip.file(relsPath).async("string")
        : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';

      let maxRelId = 50;
      for (const rm of relsXml.matchAll(/Id="rId(\d+)"/g)) {
        maxRelId = Math.max(maxRelId, Number(rm[1]) + 1);
      }

      const metas = slideShapeMetas[sIdx] || [];
      let metaCursor = 0;
      let seenRootGrp = false;

      slideXml = slideXml.replace(
        /(<p:nv(?:Sp|Pic|GrpSp|CxnSp|GraphicFrame)Pr>)([\s\S]*?)(<\/p:nv(?:Sp|Pic|GrpSp|CxnSp|GraphicFrame)Pr>)/g,
        (fullBlock, openTag, innerXml, closeTag) => {
          if (openTag === "<p:nvGrpSpPr>" && !seenRootGrp) {
            seenRootGrp = true;
            return fullBlock;
          }
          if (metaCursor >= metas.length) return fullBlock;

          const meta = createDefaultPptDevMeta(metas[metaCursor++]);
          const morphName = toMorphName(meta.domId);
          const tagPartIndex = ++globalTagIndex;
          const rId = `rId${++maxRelId}`;
          const tagPartRelTarget = `../tags/tag${tagPartIndex}.xml`;
          const tagPartZipPath = `ppt/tags/tag${tagPartIndex}.xml`;

          zip.file(tagPartZipPath, buildOpenXmlTagListXml({
            [PPT_DOM_ID_TAG]: meta.domId,
            [PPT_DEV_META_TAG]: JSON.stringify(meta)
          }));
          addedTagParts.push(`/${tagPartZipPath}`);

          const relEntry = `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/tags" Target="${tagPartRelTarget}"/>`;
          relsXml = relsXml.replace(/<\/Relationships>/i, `${relEntry}</Relationships>`);

          let updatedInner = innerXml.replace(
            /(<p:cNvPr\b[^>]*?\bname=")([^"]*)(")/,
            `$1${xmlEscapeAttr(morphName)}$3`
          );

          if (/<p:nvPr\s*\/>/.test(updatedInner)) {
            updatedInner = updatedInner.replace(
              /<p:nvPr\s*\/>/,
              `<p:nvPr><p:custDataLst><p:tags r:id="${rId}"/></p:custDataLst></p:nvPr>`
            );
          } else if (/<p:nvPr\b[^>]*>/.test(updatedInner)) {
            if (/<p:custDataLst>/.test(updatedInner)) {
              updatedInner = updatedInner.replace(/<\/p:custDataLst>/, `<p:tags r:id="${rId}"/></p:custDataLst>`);
            } else {
              updatedInner = updatedInner.replace(/<\/p:nvPr>/, `<p:custDataLst><p:tags r:id="${rId}"/></p:custDataLst></p:nvPr>`);
            }
          }
          return `${openTag}${updatedInner}${closeTag}`;
        }
      );

      zip.file(slidePath, slideXml);
      zip.file(relsPath, relsXml);
    }

    if (devmodeBundle) {
      if (devmodeBundle.originalHtml) zip.file("ppt/devmode/original_site.html", devmodeBundle.originalHtml);
      if (devmodeBundle.domManifest) zip.file("ppt/devmode/dom_manifest.json", JSON.stringify(devmodeBundle.domManifest, null, 2));
    }

    if (zip.file("[Content_Types].xml")) {
      let ctXml = await zip.file("[Content_Types].xml").async("string");
      if (!/Extension="html"/i.test(ctXml)) {
        ctXml = ctXml.replace(/<Types\b([^>]*)>/i, '<Types$1><Default Extension="html" ContentType="text/html"/>');
      }
      if (!/Extension="json"/i.test(ctXml)) {
        ctXml = ctXml.replace(/<Types\b([^>]*)>/i, '<Types$1><Default Extension="json" ContentType="application/json"/>');
      }
      for (const partName of addedTagParts) {
        if (!ctXml.includes(`PartName="${partName}"`)) {
          ctXml = ctXml.replace(
            /<\/Types>/i,
            `<Override PartName="${partName}" ContentType="application/vnd.openxmlformats-officedocument.presentationml.tags+xml"/></Types>`
          );
        }
      }
      zip.file("[Content_Types].xml", ctXml);
    }
    return zip;
  }

  SP.pptMeta = {
    PPT_DEV_META_TAG,
    PPT_DOM_ID_TAG,
    MORPH_PREFIX,
    sanitizeDomId,
    toMorphName,
    createDefaultPptDevMeta,
    buildOpenXmlTagListXml,
    injectDevMetaIntoPptxZip
  };
})();
