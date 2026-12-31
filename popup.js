/* ══════════════════════════════════════════════════════════════════════════
   Style Peek Hybrid Studio — Popup Controller (v2.1)
   1. Website Code Extractor (foppgeakfpkdghmmmflmblcidoofpohm)
   2. Web Page Downloader + Scroll-Merge + Linked Pages (aeojmgngnebhbjpncamiplkimkbnmpmk)
   3. Ad-Safe Tree Button-Clicking State Crawler + Undo Engine
   4. zip2html.py Inliner (Zip2HtmlInliner)
   5. StitchCSV Offline Android App Generator (OfflineResourceInterceptor.java + Top/Bottom Safe Margins)
   6. Interactive Figma Capture & Relative Explorer (fkmaohpngenfoccdgceedjkfhkdcohmg + StylePeek 68eb4bf)
   7. Mutually Exclusive VisBug Live Drag & Fix (kdmdoinnkaeognnpegpkepdnggeaodkn)
   8. Website TechStack Detector (ngpdngfmjfnkdjlgdallobombenfdckg — Unlimited Free)
   ══════════════════════════════════════════════════════════════════════════ */

const EXTRA_MIMES = {
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".eot": "application/vnd.ms-fontobject",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".cur": "image/x-icon",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".ogg": "audio/ogg",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".wasm": "application/wasm",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".css": "text/css",
  ".js": "application/javascript",
  ".html": "text/html",
  ".htm": "text/html"
};

function guessMime(pathStr) {
  const clean = (pathStr || "").split("?")[0].split("#")[0].toLowerCase();
  const dot = clean.lastIndexOf(".");
  if (dot !== -1) {
    const ext = clean.slice(dot);
    if (EXTRA_MIMES[ext]) return EXTRA_MIMES[ext];
  }
  return "application/octet-stream";
}

function setStatus(message, type = "") {
  const el = document.getElementById("statusText");
  if (!el) return;
  el.textContent = message;
  el.className = type === "ok" ? "status-ok" : type === "err" ? "status-err" : "";
}

/* ──────────────────────────────────────────────────────────
   1. Full Website Scroll-Merge + Lazy Promotion + Ad Removal
      (Combines foppgeakfpkdghmmmflmblcidoofpohm + aeojmgngnebhbjpncamiplkimkbnmpmk)
   ────────────────────────────────────────────────────────── */
async function extractPageContentInTab(doAutoScroll = true, recordedBranches = []) {
  const origScrollX = window.scrollX || window.pageXOffset || 0;
  const origScrollY = window.scrollY || window.pageYOffset || 0;

  // All 17 lazy attributes from Web Page Downloader (aeojmgngnebhbjpncamiplkimkbnmpmk)
  const LAZY_ATTRS = [
    "data-src", "data-lazy-src", "data-original", "data-lazy", "data-bg",
    "data-bg-url", "data-srcset", "data-lazy-url", "data-image", "data-lazy-srcset",
    "data-original-src", "data-ll-status", "data-source", "data-src-small",
    "data-src-medium", "data-src-large", "loading-src"
  ];

  const promoteLazyNodes = () => {
    document.querySelectorAll("img, source, video, [data-bg], [data-bg-url]").forEach(el => {
      if (el.tagName === "IMG" && el.loading === "lazy") el.loading = "eager";
      for (const attr of LAZY_ATTRS) {
        const val = el.getAttribute(attr);
        if (!val || val.startsWith("data:image/gif") || val.startsWith("data:image/svg")) continue;
        if (attr.includes("srcset")) {
          if (!el.getAttribute("srcset")) el.setAttribute("srcset", val);
        } else if (attr.includes("bg")) {
          if (!el.style.backgroundImage) el.style.backgroundImage = `url("${val}")`;
        } else if (el.tagName === "IMG" || el.tagName === "SOURCE") {
          const curSrc = el.getAttribute("src") || "";
          if (!curSrc || curSrc.startsWith("data:image/gif") || curSrc.startsWith("data:image/svg")) {
            el.setAttribute("src", val);
          }
        }
      }
    });
  };

  promoteLazyNodes();

  if (doAutoScroll) {
    try {
      const getMaxScroll = () =>
        Math.max(
          document.body ? document.body.scrollHeight : 0,
          document.documentElement ? document.documentElement.scrollHeight : 0,
          window.innerHeight
        );

      let totalHeight = getMaxScroll();
      if (totalHeight > window.innerHeight + 60) {
        const step = Math.max(300, Math.floor(window.innerHeight * 0.7));
        for (let pos = 0; pos <= totalHeight; pos += step) {
          window.scrollTo({ top: pos, behavior: "smooth" });
          promoteLazyNodes();
          await new Promise(r => setTimeout(r, 300 + Math.floor(Math.random() * 200)));
          totalHeight = getMaxScroll();
        }
        window.scrollTo({ top: totalHeight, behavior: "smooth" });
        promoteLazyNodes();
        await new Promise(r => setTimeout(r, 400));
        window.scrollTo({ left: origScrollX, top: origScrollY, behavior: "smooth" });
        await new Promise(r => setTimeout(r, 300));
      }
    } catch {}
  }

  // Clone DOM and remove injected extension overlays + Google AdSense / Ad containers
  const docClone = document.documentElement.cloneNode(true);
  docClone
    .querySelectorAll(
      "#sp-root, [id^='sp-'], #__figma_h2d_chrome_extension_toolbar__, #__figma_html_to_design_toolbar_host__, #sp-h2d-interactive-modal, figma-html-to-design-toolbar, vis-bug, vis-bug-handles, vis-bug-hover, vis-bug-label, vis-bug-offscreen-label, vis-bug-distance, vis-bug-grip, vis-bug-boxmodel, vis-bug-metatip, vis-bug-ally, vis-bug-corners, vis-bug-hotkeys, ins.adsbygoogle, [id^='google_ads'], iframe#google_esf, [data-ad-client], [data-ad-slot], [data-google-query-id], amp-ad"
    )
    .forEach(el => el.remove());

  // Clean live temporary attributes on active document
  document.querySelectorAll("[data-sp-bid]").forEach(el => el.removeAttribute("data-sp-bid"));
  document.querySelectorAll("[data-sp-cid]").forEach(el => el.removeAttribute("data-sp-cid"));

  // Inject recorded Tree Button States + Offline State Playback Runtime into clone
  if (Array.isArray(recordedBranches) && recordedBranches.length > 0) {
    const cloneBody = docClone.querySelector("body") || docClone;
    const stateDataScript = document.createElement("script");
    stateDataScript.id = "sp-state-data";
    stateDataScript.type = "application/json";
    stateDataScript.textContent = JSON.stringify(recordedBranches);
    cloneBody.appendChild(stateDataScript);

    const offlineRuntimeScript = document.createElement("script");
    offlineRuntimeScript.id = "sp-offline-runtime";
    offlineRuntimeScript.textContent = `
(function() {
  try {
    var raw = document.getElementById("sp-state-data");
    if (!raw) return;
    var states = JSON.parse(raw.textContent || "[]");
    if (!states.length) return;
    var stateMap = {};
    states.forEach(function(s) { stateMap[s.bid] = s; });
    document.addEventListener("click", function(e) {
      var trigger = e.target.closest ? e.target.closest("[data-sp-bid]") : null;
      if (!trigger) return;
      var bid = trigger.getAttribute("data-sp-bid");
      var state = stateMap[bid];
      if (!state) return;
      if (trigger.tagName === "A") {
        var href = trigger.getAttribute("href") || "";
        if (href.startsWith("#") || href.startsWith("javascript:")) e.preventDefault();
      }
      if (Array.isArray(state.mutations)) {
        state.mutations.forEach(function(m) {
          var target = document.querySelector('[data-sp-cid="' + m.cid + '"]');
          if (!target) return;
          if (m.className !== undefined) target.className = m.className;
          if (m.attr && m.val !== undefined) {
            if (m.val === null) target.removeAttribute(m.attr);
            else target.setAttribute(m.attr, m.val);
          }
          if (m.innerHTML !== undefined) target.innerHTML = m.innerHTML;
        });
      }
    }, true);
  } catch(e) {}
})();
`;
    cloneBody.appendChild(offlineRuntimeScript);
  }

  // Also collect same-origin non-ad <a href> links for optional multi-page scraping
  const AD_URL_RE = /(googlesyndication\.com|doubleclick\.net|googleadservices\.com|adservice\.google|google\.com\/aclk|google\.com\/url\?|gclid=|utm_medium=cpc|taboola\.com|outbrain\.com)/i;
  const linkedPages = [];
  const seenLinks = new Set();
  document.querySelectorAll("a[href]").forEach(a => {
    const raw = (a.getAttribute("href") || "").trim();
    if (!raw || raw.startsWith("#") || raw.startsWith("javascript:") || raw.startsWith("mailto:") || raw.startsWith("tel:")) return;
    if (AD_URL_RE.test(raw)) return;
    try {
      const u = new URL(raw, window.location.href);
      if (u.origin === window.location.origin && u.pathname !== window.location.pathname) {
        const cleanHref = u.origin + u.pathname;
        if (!seenLinks.has(cleanHref) && linkedPages.length < 25) {
          seenLinks.add(cleanHref);
          linkedPages.push(cleanHref);
        }
      }
    } catch {}
  });

  return {
    html: "<!DOCTYPE html>\n" + docClone.outerHTML,
    linkedPages
  };
}

function toFolderName(url) {
  try {
    const u = new URL(url);
    if (u.hostname) {
      return u.hostname.replace(/^www\./, "").replace(/[^a-z0-9]/gi, "-").toLowerCase();
    }
    const base = u.pathname.split("/").filter(Boolean).pop() || "local-page";
    return base.replace(/\.[^.]+$/, "").replace(/[^a-z0-9]/gi, "-").toLowerCase() || "local-page";
  } catch {
    return "website-code";
  }
}

const AD_URL_REGEX = /(googlesyndication\.com|doubleclick\.net|googleadservices\.com|adservice\.google|taboola\.com|outbrain\.com|pagead|adsbygoogle|google-analytics\.com)/i;

function toAssetRelPath(urlObject, baseOrigin) {
  if (AD_URL_REGEX.test(urlObject.href)) return null;

  const isSameOrigin = baseOrigin && urlObject.origin === baseOrigin;
  let pathname = decodeURIComponent(urlObject.pathname || "/");
  pathname = pathname.replace(/^\/+([A-Za-z]:\/)/, ""); // strip Windows drive prefix on file:///

  // Strip trailing slashes or map root to index.html
  if (isSameOrigin) {
    if (pathname === "" || pathname === "/") pathname = "index.html";
    else if (pathname.endsWith("/")) pathname += "index.html";
    return pathname.replace(/^\/+/, "");
  }

  // Cross-origin external asset (e.g. Google Fonts or CDN)
  const hostFolder = urlObject.hostname
    ? urlObject.hostname.replace(/^www\./, "").replace(/[^a-z0-9.-]/gi, "-").toLowerCase()
    : "external-assets";
  if (pathname === "" || pathname === "/") pathname = "/index.html";
  else if (pathname.endsWith("/")) pathname += "index.html";
  if (!pathname.startsWith("/")) pathname = "/" + pathname;
  return ("_external/" + hostFolder + pathname).replace(/^\/+/, "");
}

function resolveResourceLinks(doc, baseUrl) {
  let baseOrigin = "";
  try {
    baseOrigin = new URL(baseUrl).origin;
  } catch {}

  // Strip Google AdSense & tracking containers from DOM
  doc.querySelectorAll(
    "ins.adsbygoogle, [id^='google_ads'], iframe#google_esf, [data-ad-client], [data-ad-slot], [data-google-query-id], amp-ad, script[src*='pagead'], script[src*='adsbygoogle'], script[src*='googlesyndication']"
  ).forEach(el => el.remove());

  const resourceElements = doc.querySelectorAll(
    "link[href], script[src], img[src], source[src], video[poster], image[href], object[data]"
  );
  const resourceUrls = [];
  const seen = new Set();

  const addResource = (absUrl, newRelPath) => {
    if (newRelPath && !seen.has(absUrl)) {
      seen.add(absUrl);
      resourceUrls.push({ absUrl, relPath: newRelPath });
    }
  };

  resourceElements.forEach(element => {
    const attrName = element.hasAttribute("href")
      ? "href"
      : element.hasAttribute("src")
      ? "src"
      : element.hasAttribute("poster")
      ? "poster"
      : element.hasAttribute("data")
      ? "data"
      : null;
    if (!attrName) return;
    const resourcePath = element.getAttribute(attrName);
    if (
      resourcePath &&
      !resourcePath.startsWith("data:") &&
      !resourcePath.startsWith("#") &&
      !resourcePath.startsWith("mailto:") &&
      !resourcePath.startsWith("javascript:")
    ) {
      try {
        const urlObject = new URL(resourcePath, baseUrl);
        if (AD_URL_REGEX.test(urlObject.href)) {
          element.remove();
          return;
        }
        if (urlObject.protocol === "http:" || urlObject.protocol === "https:" || urlObject.protocol === "file:") {
          const newPath = toAssetRelPath(urlObject, baseOrigin);
          if (newPath) {
            element.setAttribute(attrName, newPath);
            addResource(urlObject.href, newPath);
          }
        }
      } catch {}
    }
  });

  // Resolve srcset on img/source
  doc.querySelectorAll("[srcset]").forEach(element => {
    const rawSrcset = element.getAttribute("srcset");
    if (!rawSrcset) return;
    const newParts = rawSrcset.split(",").map(part => {
      const tokens = part.trim().split(/\s+/);
      if (!tokens[0] || tokens[0].startsWith("data:")) return part;
      try {
        const urlObject = new URL(tokens[0], baseUrl);
        if (AD_URL_REGEX.test(urlObject.href)) return "";
        if (urlObject.protocol === "http:" || urlObject.protocol === "https:" || urlObject.protocol === "file:") {
          const newPath = toAssetRelPath(urlObject, baseOrigin);
          if (newPath) {
            addResource(urlObject.href, newPath);
            tokens[0] = newPath;
          }
        }
      } catch {}
      return tokens.join(" ");
    }).filter(Boolean);
    if (newParts.length > 0) {
      element.setAttribute("srcset", newParts.join(", "));
    } else {
      element.removeAttribute("srcset");
    }
  });

  // Resolve inline style="...background-image: url(...)..."
  doc.querySelectorAll("[style*='url(']").forEach(element => {
    const rawStyle = element.getAttribute("style") || "";
    const updatedStyle = rawStyle.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (m, q, ref) => {
      const cleanRef = (ref || "").trim();
      if (!cleanRef || cleanRef.startsWith("data:") || cleanRef.startsWith("#")) return m;
      try {
        const u = new URL(cleanRef, baseUrl);
        if (AD_URL_REGEX.test(u.href)) return "none";
        if (u.protocol === "http:" || u.protocol === "https:" || u.protocol === "file:") {
          const newPath = toAssetRelPath(u, baseOrigin);
          if (newPath) {
            addResource(u.href, newPath);
            return `url("${newPath}")`;
          }
        }
      } catch {}
      return m;
    });
    element.setAttribute("style", updatedStyle);
  });

  return resourceUrls;
}

// ──────────────────────────────────────────────────────────
// Full Site Bundler (.ZIP packaged with dev server)
// ──────────────────────────────────────────────────────────
async function buildWebsiteZipFromTab(tab, options = {}) {
  const doAutoScroll = options.autoScroll !== false;
  const doTreeCrawl = Boolean(options.treeCrawl);
  const doScrapeLinks = Boolean(options.scrapeLinks);
  const keepScripts = Boolean(options.keepScripts);

  let recordedBranches = [];
  let minedStyles = [];
  let pageContent = "";
  let linkedPages = [];

  // 1. Ensure crawler engine is injected into the active tab
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["js/sp_crawler.js"]
    });
  } catch {}

  // 2. Automated DOM tree climbing & smooth button clicking (1-3s random delay)
  if (doTreeCrawl) {
    setStatus("Tree navigation: climbing DOM tree & smooth clicking (1-3s delay)...");
    try {
      const crawlRes = await chrome.tabs.sendMessage(tab.id, { action: "crawlTreeStates", maxInteractions: 12 });
      if (crawlRes?.ok && Array.isArray(crawlRes.states)) {
        recordedBranches = crawlRes.states;
      }
    } catch {}
  }

  // 3. Smooth scrolling & full DOM + in-memory CSS extraction
  setStatus("Smooth scrolling & extracting DOM + in-memory stylesheets...");
  try {
    const extractRes = await chrome.tabs.sendMessage(tab.id, {
      action: "extractFullPage",
      options: { autoScroll: doAutoScroll, treeCrawl: false }
    });
    if (extractRes?.ok && extractRes.result) {
      pageContent = extractRes.result.html;
      minedStyles = extractRes.result.minedStyles || [];
      linkedPages = extractRes.result.linkedPages || [];
    }
  } catch {}

  // Fallback if content script message was unavailable
  if (!pageContent) {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: extractPageContentInTab,
      args: [doAutoScroll, recordedBranches]
    });
    const payload = results?.[0]?.result;
    pageContent = typeof payload === "string" ? payload : payload?.html;
    linkedPages = payload?.linkedPages || [];
  }

  if (!pageContent) {
    throw new Error("Could not read page HTML on this tab.");
  }

  const baseUrl = tab.url;
  let baseOrigin = "";
  try {
    baseOrigin = new URL(baseUrl).origin;
  } catch {}
  const websiteName = toFolderName(baseUrl);
  const zip = new JSZip();

  const parser = new DOMParser();
  const doc = parser.parseFromString(pageContent, "text/html");

  // If user did not check 'Keep Scripts', remove dynamic hydration scripts that crash offline
  if (!keepScripts) {
    doc.querySelectorAll("script").forEach(s => {
      const type = (s.getAttribute("type") || "").toLowerCase();
      // Keep JSON data scripts and offline runtime
      if (type === "application/json" || type === "application/ld+json" || s.id === "sp-state-data" || s.id === "sp-offline-runtime") {
        return;
      }
      s.remove();
    });
  }

  const resourceUrls = resolveResourceLinks(doc, baseUrl);

  // Inlined stylesheets fallback map (indexed by sheet href)
  const minedStyleMap = new Map();
  for (const ms of minedStyles) {
    if (ms.href) minedStyleMap.set(ms.href, ms.cssText);
  }

  const updatedPageContent = "<!DOCTYPE html>\n" + doc.documentElement.outerHTML;
  zip.file("index.html", updatedPageContent);

  const fetchedSet = new Set();
  const cssAssetsToFetch = [];

  await Promise.all(
    resourceUrls.map(async ({ absUrl, relPath }) => {
      if (fetchedSet.has(absUrl)) return;
      fetchedSet.add(absUrl);
      try {
        let response = null;
        let isCss = relPath.toLowerCase().endsWith(".css");
        let cssText = "";

        try {
          response = await fetch(absUrl);
        } catch {}

        if (response && response.ok) {
          const contentType = (response.headers.get("content-type") || "").toLowerCase();
          if (contentType.includes("text/css")) isCss = true;
          if (isCss) {
            cssText = await response.text();
          }
        } else if (isCss && minedStyleMap.has(absUrl)) {
          // Zero-missing-styles guarantee: Use in-memory sheet rules from active tab!
          cssText = minedStyleMap.get(absUrl);
        }

        if (isCss && cssText) {
          cssText = cssText.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (m, q, rawRef) => {
            const ref = rawRef.trim();
            if (!ref || ref.startsWith("data:") || ref.startsWith("#")) return m;
            try {
              const u = new URL(ref, absUrl);
              if (AD_URL_REGEX.test(u.href)) return "none";
              if (u.protocol === "http:" || u.protocol === "https:" || u.protocol === "file:") {
                const subRel = toAssetRelPath(u, baseOrigin);
                if (subRel) {
                  cssAssetsToFetch.push({ absUrl: u.href, relPath: subRel });
                  return `url("/${subRel}")`;
                }
              }
            } catch {}
            return m;
          });
          zip.file(relPath, cssText);
        } else if (response && response.ok) {
          const buf = await response.arrayBuffer();
          zip.file(relPath, buf);
        }
      } catch {}
    })
  );

  // Fetch secondary CSS assets (fonts, background images referenced via url(...))
  await Promise.all(
    cssAssetsToFetch.map(async ({ absUrl, relPath }) => {
      if (fetchedSet.has(absUrl)) return;
      fetchedSet.add(absUrl);
      try {
        const response = await fetch(absUrl);
        if (response.ok || absUrl.startsWith("file:")) {
          const buf = await response.arrayBuffer();
          zip.file(relPath, buf);
        }
      } catch {}
    })
  );

  // Optional: Depth-3 Bounded BFS Same-Origin Crawler + Offline Link Rewriter
  if (doScrapeLinks && linkedPages.length > 0 && baseOrigin) {
    const MAX_CRAWL_DEPTH = 3;
    const MAX_CRAWL_PAGES = 30;
    const TRACK_RE = /^(utm_[a-z0-9_]+|fbclid|gclid|dclid|msclkid|twclid|mc_cid|mc_eid|_ga|_gl|igshid|ref_src)$/i;
    const normCrawlUrl = (raw, base) => {
      try {
        const u = new URL(raw, base);
        if (u.protocol !== "http:" && u.protocol !== "https:") return null;
        u.hash = "";
        const kept = [];
        for (const [k, v] of u.searchParams.entries()) {
          if (!TRACK_RE.test(k)) kept.push([k, v]);
        }
        kept.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
        const sp = new URLSearchParams();
        for (const [k, v] of kept) sp.append(k, v);
        u.search = sp.toString() ? `?${sp.toString()}` : "";
        if (u.pathname.length > 1 && u.pathname.endsWith("/")) u.pathname = u.pathname.replace(/\/+$/, "");
        return u.toString();
      } catch { return null; }
    };
    const toPageSlug = (normUrl) => {
      const u = new URL(normUrl);
      const safe = (u.pathname === "/" ? "home" : u.pathname).replace(/^\/+|\/+$/g, "").replace(/[^a-z0-9_-]+/gi, "_").slice(0, 50) || "page";
      let h = 0x811c9dc5;
      for (let i = 0; i < normUrl.length; i++) { h ^= normUrl.charCodeAt(i); h = Math.imul(h, 0x01000193); }
      return `pages/${safe}_${(h >>> 0).toString(16).padStart(8, "0")}.html`;
    };

    const seedNorm = normCrawlUrl(baseUrl, baseUrl);
    const siteMap = new Map(); // normUrl -> { filename, html, depth }
    if (seedNorm) siteMap.set(seedNorm, { filename: "index.html", html: null, depth: 0 });

    const bfsQueue = [];
    for (const lp of linkedPages) {
      const n = normCrawlUrl(lp, baseUrl);
      if (n && !siteMap.has(n) && new URL(n).origin === baseOrigin && siteMap.size < MAX_CRAWL_PAGES) {
        siteMap.set(n, { filename: toPageSlug(n), html: null, depth: 1 });
        bfsQueue.push({ url: n, depth: 1 });
      }
    }

    let idx = 0;
    while (idx < bfsQueue.length) {
      const batch = bfsQueue.slice(idx, idx + 4);
      idx += batch.length;
      setStatus(`Depth-3 crawl: fetching ${Math.min(idx, bfsQueue.length)}/${bfsQueue.length} linked pages...`);
      await Promise.all(batch.map(async (item) => {
        try {
          const res = await fetch(item.url);
          if (!res.ok) return;
          const ct = res.headers.get("content-type") || "";
          if (ct && !ct.includes("html")) return;
          const htmlText = await res.text();
          const entry = siteMap.get(item.url);
          if (entry) entry.html = htmlText;

          if (item.depth < MAX_CRAWL_DEPTH && siteMap.size < MAX_CRAWL_PAGES) {
            const subDoc = parser.parseFromString(htmlText, "text/html");
            subDoc.querySelectorAll("a[href]").forEach(a => {
              const raw = (a.getAttribute("href") || "").trim();
              if (!raw || raw.startsWith("#") || raw.startsWith("javascript:") || raw.startsWith("mailto:") || raw.startsWith("tel:")) return;
              const childNorm = normCrawlUrl(raw, item.url);
              if (childNorm && !siteMap.has(childNorm) && new URL(childNorm).origin === baseOrigin && siteMap.size < MAX_CRAWL_PAGES) {
                siteMap.set(childNorm, { filename: toPageSlug(childNorm), html: null, depth: item.depth + 1 });
                bfsQueue.push({ url: childNorm, depth: item.depth + 1 });
              }
            });
          }
        } catch {}
      }));
    }

    // Rewrite internal links on captured pages & write into ZIP
    for (const [pageUrl, entry] of siteMap.entries()) {
      if (entry.depth === 0 || !entry.html) continue;
      try {
        const subDoc = parser.parseFromString(entry.html, "text/html");
        subDoc.querySelectorAll("a[href]").forEach(a => {
          const raw = (a.getAttribute("href") || "").trim();
          if (!raw || raw.startsWith("#") || raw.startsWith("javascript:")) return;
          const targetNorm = normCrawlUrl(raw, pageUrl);
          const targetEntry = targetNorm && siteMap.get(targetNorm);
          if (targetEntry && (targetEntry.depth === 0 || targetEntry.html)) {
            a.setAttribute("href", "../" + targetEntry.filename);
          }
        });
        zip.file(entry.filename, "<!DOCTYPE html>\n" + subDoc.documentElement.outerHTML);
      } catch {
        zip.file(entry.filename, entry.html);
      }
    }

    // Also rewrite internal links on root index.html so clicking them works offline
    doc.querySelectorAll("a[href]").forEach(a => {
      const raw = (a.getAttribute("href") || "").trim();
      if (!raw || raw.startsWith("#") || raw.startsWith("javascript:")) return;
      const targetNorm = normCrawlUrl(raw, baseUrl);
      const targetEntry = targetNorm && siteMap.get(targetNorm);
      if (targetEntry && targetEntry.depth > 0 && targetEntry.html) {
        a.setAttribute("href", "./" + targetEntry.filename);
      }
    });
  }

  // Package with pnpm / npm dev server configuration (Law: zero-friction local run)
  const packageJson = JSON.stringify(
    {
      name: websiteName || "captured-website",
      version: "1.0.0",
      private: true,
      type: "module",
      scripts: {
        dev: "sirv . --port 3000 --open --cors --dev",
        start: "sirv . --port 3000 --open --cors",
        serve: "npx serve ."
      },
      devDependencies: {
        "sirv-cli": "^2.0.2"
      }
    },
    null,
    2
  );

  const readmeMd = `# ${websiteName || "Captured Website"}

Captured and packaged with StylePeek.

## Quick Start (with pnpm):
\`\`\`bash
pnpm install
pnpm dev
\`\`\`
Your browser will automatically open \`http://localhost:3000\` with all styles, fonts, and assets running cleanly under a local HTTP server!

## Alternative (npm / yarn):
\`\`\`bash
npm install
npm run dev
\`\`\`

## Instant Run (No install needed):
\`\`\`bash
npx serve .
\`\`\`
`;

  zip.file("package.json", packageJson);
  zip.file("README.md", readmeMd);

  return { zip, websiteName, baseUrl, branchCount: recordedBranches.length };
}

/* ──────────────────────────────────────────────────────────
   2. Direct Port of zip2html.py (Zip2HtmlInliner)
   ────────────────────────────────────────────────────────── */
const SKIP_PREFIXES = ["data:", "http:", "https:", "mailto:", "tel:", "javascript:", "blob:", "about:", "#", "//"];

function normalizeZipPath(p) {
  const parts = [];
  for (const seg of (p || "").replace(/\\/g, "/").split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") {
      parts.pop();
    } else {
      parts.push(seg);
    }
  }
  return parts.join("/");
}

function dirnameZipPath(p) {
  const norm = normalizeZipPath(p);
  const idx = norm.lastIndexOf("/");
  return idx === -1 ? "" : norm.slice(0, idx);
}

class Zip2HtmlInliner {
  constructor(fileMap, baseDir, options = {}) {
    this.fileMap = fileMap;
    this.baseDir = normalizeZipPath(baseDir);
    this.maxBytes = options.maxBytes ?? 25 * 1024 * 1024;
    this.keepScripts = Boolean(options.keepScripts);
    this.cache = new Map();
    this.stats = { inlined: 0, skippedExternal: 0, skippedTooBig: 0, missing: 0 };
  }

  resolve(rawRef, fromDir = null) {
    if (!rawRef) return null;
    const ref = rawRef.trim().replace(/^["']|["']$/g, "");
    if (!ref) return null;
    const lower = ref.toLowerCase();
    for (const prefix of SKIP_PREFIXES) {
      if (lower.startsWith(prefix)) {
        this.stats.skippedExternal += 1;
        return null;
      }
    }
    let clean = ref.split("#")[0].split("?")[0];
    try {
      clean = decodeURIComponent(clean);
    } catch {}
    clean = clean.replace(/\\/g, "/");
    if (!clean) return null;

    const searchDirs = [];
    if (fromDir != null) searchDirs.push(normalizeZipPath(fromDir));
    if (!searchDirs.includes(this.baseDir)) searchDirs.push(this.baseDir);
    if (!searchDirs.includes("")) searchDirs.push("");

    const relClean = clean.replace(/^\/+/, "");
    for (const base of searchDirs) {
      const candidate = normalizeZipPath(base ? `${base}/${relClean}` : relClean);
      if (this.fileMap.has(candidate)) {
        return candidate;
      }
    }

    for (const key of this.fileMap.keys()) {
      if (key === relClean || key.endsWith("/" + relClean)) {
        return key;
      }
    }

    this.stats.missing += 1;
    return null;
  }

  toDataUri(pathKey) {
    if (this.cache.has(pathKey)) return this.cache.get(pathKey);
    const bytes = this.fileMap.get(pathKey);
    if (!bytes) return null;
    if (bytes.byteLength > this.maxBytes) {
      this.stats.skippedTooBig += 1;
      this.cache.set(pathKey, null);
      return null;
    }
    const mime = guessMime(pathKey);
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    const uri = `data:${mime};base64,${btoa(binary)}`;
    this.cache.set(pathKey, uri);
    this.stats.inlined += 1;
    return uri;
  }

  readText(pathKey) {
    const bytes = this.fileMap.get(pathKey);
    if (!bytes) return null;
    return new TextDecoder("utf-8").decode(bytes);
  }

  inlineCss(cssText, cssDir, depth = 0) {
    if (!cssText || depth > 5) return cssText || "";

    cssText = cssText.replace(
      /@import\s+(?:url\(\s*(['"]?)([^'")]+)\1\s*\)|(['"])([^'"]+)\3)[^;]*;/gi,
      (m, q1, u1, q2, u2) => {
        const ref = u1 || u2;
        const target = this.resolve(ref, cssDir);
        if (!target) return "";
        const subCss = this.readText(target);
        if (subCss == null) return "";
        return `/* inlined @import ${ref} */\n` + this.inlineCss(subCss, dirnameZipPath(target), depth + 1);
      }
    );

    cssText = cssText.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (m, q, rawRef) => {
      const ref = (rawRef || "").trim();
      if (!ref || ref.startsWith("data:") || ref.startsWith("#")) return m;
      const target = this.resolve(ref, cssDir);
      if (!target) return m;
      const uri = this.toDataUri(target);
      return uri ? `url("${uri}")` : m;
    });

    return cssText;
  }

  processHtml(htmlText, sourceName = "archive.zip") {
    if (!this.keepScripts) {
      // Preserve offline interactive state runtime scripts (#sp-state-data and #sp-offline-runtime) while stripping external scripts
      htmlText = htmlText.replace(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi, (full, attrs, body) => {
        if (/id=["']sp-(state-data|offline-runtime)["']/i.test(attrs)) return full;
        return "";
      });
    }

    htmlText = htmlText.replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe\s*>/gi, "");

    htmlText = htmlText.replace(/<link\b[^>]*>/gi, tag => {
      const relM = tag.match(/\brel\s*=\s*(?:["']([^"']*)["']|([^\s>]+))/i);
      const hrefM = tag.match(/\bhref\s*=\s*(?:["']([^"']*)["']|([^\s>]+))/i);
      const rel = (relM ? relM[1] || relM[2] || "" : "").toLowerCase();
      const href = hrefM ? hrefM[1] || hrefM[2] || "" : "";
      const relTokens = new Set(rel.split(/\s+/).filter(Boolean));

      if (relTokens.has("stylesheet")) {
        if (!href) return "";
        const target = this.resolve(href, this.baseDir);
        if (!target) return "";
        const cssText = this.readText(target);
        if (cssText == null) return "";
        const inlined = this.inlineCss(cssText, dirnameZipPath(target));
        return `<style>\n/* inlined: ${href} */\n${inlined}\n</style>`;
      }

      if (
        ["preload", "modulepreload", "prefetch", "dns-prefetch", "preconnect", "manifest"].some(t =>
          relTokens.has(t)
        )
      ) {
        return "";
      }

      if ((relTokens.has("icon") || relTokens.has("shortcut") || relTokens.has("apple-touch-icon")) && href) {
        const target = this.resolve(href, this.baseDir);
        if (target) {
          const uri = this.toDataUri(target);
          if (uri) return tag.replace(href, uri);
        }
        return "";
      }

      return tag;
    });

    htmlText = htmlText.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style\s*>)/gi, (m, open, body, close) => {
      return open + this.inlineCss(body, this.baseDir) + close;
    });

    htmlText = htmlText.replace(/(\bstyle\s*=\s*)(["'])([\s\S]*?)\2/gi, (m, prefix, quote, body) => {
      return prefix + quote + this.inlineCss(body, this.baseDir) + quote;
    });

    htmlText = htmlText.replace(/(\bsrcset\s*=\s*)(["'])([\s\S]*?)\2/gi, (m, prefix, quote, body) => {
      const newParts = [];
      for (const part of body.split(",")) {
        const tokens = part.trim().split(/\s+/).filter(Boolean);
        if (!tokens.length) continue;
        const urlPart = tokens[0];
        const descriptor = tokens.slice(1).join(" ");
        const target = this.resolve(urlPart, this.baseDir);
        if (target) {
          const uri = this.toDataUri(target);
          if (uri) {
            newParts.push(descriptor ? `${uri} ${descriptor}` : uri);
            continue;
          }
        }
        if (urlPart.startsWith("data:")) {
          newParts.push(part.trim());
        }
      }
      return `${prefix}${quote}${newParts.join(", ")}${quote}`;
    });

    htmlText = htmlText.replace(
      /(<(?:img|source|video|audio|input|embed|object|image|use)\b[^>]*?\b(?:src|href|xlink:href|poster|data-src)\s*=\s*)(["'])([^"']+)\2/gi,
      (m, prefix, quote, ref) => {
        const target = this.resolve(ref, this.baseDir);
        if (!target) return m;
        const uri = this.toDataUri(target);
        return uri ? `${prefix}${quote}${uri}${quote}` : m;
      }
    );

    htmlText = htmlText.replace(/\s+(?:integrity|crossorigin)\s*=\s*(?:["'][^"']*["']|[^\s>]+)/gi, "");

    const banner = `<!-- saved from ${sourceName} by zip2html -->\n`;
    if (!/<meta\s+charset=/i.test(htmlText) && /<head\b[^>]*>/i.test(htmlText)) {
      htmlText = htmlText.replace(/(<head\b[^>]*>)/i, '$1\n<meta charset="utf-8">');
    }
    return banner + htmlText;
  }
}

async function convertJSZipToStandaloneHtml(zip, sourceName = "website.zip", options = {}) {
  const fileMap = new Map();
  const entries = [];

  for (const [rawPath, zipObj] of Object.entries(zip.files)) {
    if (zipObj.dir) continue;
    const norm = normalizeZipPath(rawPath);
    entries.push({ norm, zipObj });
  }

  await Promise.all(
    entries.map(async ({ norm, zipObj }) => {
      const bytes = await zipObj.async("uint8array");
      fileMap.set(norm, bytes);
    })
  );

  const htmlPaths = Array.from(fileMap.keys()).filter(
    p => p.toLowerCase().endsWith(".html") || p.toLowerCase().endsWith(".htm")
  );
  if (htmlPaths.length === 0) {
    throw new Error("No .html file found inside ZIP archive.");
  }

  htmlPaths.sort((a, b) => {
    const depthA = a.split("/").length;
    const depthB = b.split("/").length;
    if (depthA !== depthB) return depthA - depthB;
    const baseA = a.split("/").pop().toLowerCase();
    const baseB = b.split("/").pop().toLowerCase();
    const isIdxA = baseA === "index.html" || baseA === "index.htm" ? 0 : 1;
    const isIdxB = baseB === "index.html" || baseB === "index.htm" ? 0 : 1;
    if (isIdxA !== isIdxB) return isIdxA - isIdxB;
    return a.length - b.length;
  });

  const indexHtmlPath = htmlPaths[0];
  const baseDir = dirnameZipPath(indexHtmlPath);
  const rawHtml = new TextDecoder("utf-8").decode(fileMap.get(indexHtmlPath));
  const inliner = new Zip2HtmlInliner(fileMap, baseDir, options);
  const finalHtml = inliner.processHtml(rawHtml, sourceName);
  return { finalHtml, stats: inliner.stats, indexHtmlPath };
}

/* ──────────────────────────────────────────────────────────
   3. StitchCSV Offline Android App Generator
      (Modularized into js/sp_android_export.js for Law 43)
   ────────────────────────────────────────────────────────── */
// generateOfflineAndroidAppZip is loaded from js/sp_android_export.js

async function buildZipFromFileList(fileList, defaultFolderName = "parent-folder") {
  const zip = new JSZip();
  let folderName = defaultFolderName;
  const files = Array.from(fileList || []);
  if (files.length === 0) throw new Error("No files in selected parent folder.");

  if (files[0].webkitRelativePath) {
    const firstRoot = files[0].webkitRelativePath.split("/")[0];
    if (firstRoot) folderName = firstRoot;
  }

  await Promise.all(
    files.map(async file => {
      const relPath = file.webkitRelativePath || `${folderName}/${file.name}`;
      const buf = await file.arrayBuffer();
      zip.file(relPath, buf);
    })
  );

  return { zip, folderName, fileCount: files.length };
}

function downloadBlobOrDataUrl(blob, filename) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    chrome.downloads.download(
      {
        url,
        filename,
        saveAs: false
      },
      downloadId => {
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(downloadId);
        }
      }
    );
  });
}

/* ──────────────────────────────────────────────────────────
   4. Popup UI Wiring & Mutual Exclusion Status Sync
   ────────────────────────────────────────────────────────── */
document.addEventListener("DOMContentLoaded", async () => {
  // Segmented Control Tabs (Hick's Law - 3 Clear Modes)
  const tabButtons = document.querySelectorAll(".segment-tab");
  const viewPanels = {
    edit: document.getElementById("view-edit"),
    capture: document.getElementById("view-capture"),
    palette: document.getElementById("view-palette"),
    export: document.getElementById("view-export")
  };

  tabButtons.forEach(btn => {
    btn.addEventListener("click", () => {
      tabButtons.forEach(b => b.classList.remove("active"));
      Object.values(viewPanels).forEach(p => p && p.classList.remove("active"));
      btn.classList.add("active");
      const target = btn.getAttribute("data-tab");
      if (viewPanels[target]) {
        viewPanels[target].classList.add("active");
        if (target === "palette") {
          loadPopupPalette();
        }
      }
    });
  });

  // Action Buttons
  const btnLaunchStudio = document.getElementById("btnLaunchStudio");

  const btnCaptureElement = document.getElementById("btnCaptureElement");
  const btnOpenPreview = document.getElementById("btnOpenPreview");
  const btnCopyLastCode = document.getElementById("btnCopyLastCode");
  const btnToggleFigmaBar = document.getElementById("btnToggleFigmaBar");

  const btnExportPptx = document.getElementById("btnExportPptx");
  const btnSendLivePptx = document.getElementById("btnSendLivePptx");
  const btnImportPptxToHtml = document.getElementById("btnImportPptxToHtml");
  const btnExportHtml = document.getElementById("btnExportHtml");
  const btnExportZip = document.getElementById("btnExportZip");
  const btnDetectTech = document.getElementById("btnDetectTech");
  const btnBuildAndroid = document.getElementById("btnBuildAndroid");

  const autoScrollToggle = document.getElementById("autoScrollToggle");
  const paginateSlidesToggle = document.getElementById("paginateSlidesToggle");
  const treeCrawlToggle = document.getElementById("treeCrawlToggle");
  const scrapeLinksToggle = document.getElementById("scrapeLinksToggle");
  const keepScriptsToggle = document.getElementById("keepScriptsToggle");

  const pptxFileInput = document.getElementById("pptxFileInput");
  const zipFileInput = document.getElementById("zipFileInput");
  const parentFolderPicker = document.getElementById("parentFolderPicker");
  const statusPill = document.getElementById("statusPill");

  async function syncToolStates() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id) return;
      const state = await chrome.runtime.sendMessage({ action: "getToolStates", tabId: tab.id }).catch(() => null);
      if (state?.ok && statusPill) {
        if (state.visbugActive) {
          statusPill.textContent = "Studio Active";
          statusPill.classList.add("active");
        } else if (state.h2dOpen) {
          statusPill.textContent = "Capture Active";
          statusPill.classList.add("active");
        } else {
          statusPill.textContent = "Ready";
          statusPill.classList.remove("active");
        }
      }
    } catch {}
  }

  await syncToolStates();

  // Detect local file:// pages where browser blocks extensions unless "Allow access to file URLs" is ON
  try {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (activeTab?.url?.startsWith("file://") && chrome.extension?.isAllowedFileSchemeAccess) {
      chrome.extension.isAllowedFileSchemeAccess((allowed) => {
        if (!allowed) {
          const banner = document.getElementById("fileAccessBanner");
          if (banner) banner.style.display = "block";
          setStatus("Enable 'Allow access to file URLs'", "err");
        }
      });
    }
    document.getElementById("btnOpenFileAccess")?.addEventListener("click", () => {
      const isEdge = /Edg\//.test(navigator.userAgent);
      const base = isEdge ? "edge://extensions/?id=" : "chrome://extensions/?id=";
      chrome.tabs.create({ url: base + chrome.runtime.id });
    });
  } catch {}

  // Show the 12-icon Studio Navbar ONLY inside the Edge Side Panel (keep toolbar popup clean)
  const isSidePanelView = new URLSearchParams(location.search).get("sidepanel") === "1";
  const spNavEl = document.getElementById("popupStudioNavbar");
  const spOpenBtn = document.getElementById("btnOpenSidePanel");
  let popupMobileOn = false;
  let sidePanelTabId = null;

  if (isSidePanelView) {
    if (spNavEl) spNavEl.style.display = "grid";
    if (spOpenBtn) spOpenBtn.style.display = "none";
    // Auto-enter native mobile emulation (393x852) + activate Studio when Side Panel opens
    (async () => {
      try {
        const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        if (!tab?.id) return;
        sidePanelTabId = tab.id;
        const resp = await chrome.runtime.sendMessage({
          action: "setNativeMobileEmulation",
          tabId: tab.id,
          enable: true,
          width: 393,
          height: 852
        }).catch(() => null);
        if (resp?.ok) {
          popupMobileOn = true;
          setStatus("Native Mobile (393×852) + Studio Ready", "ok");
        }
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => {
            if (typeof window.turnOnStylePeek === "function") window.turnOnStylePeek("inspect");
          }
        }).catch(() => {});
      } catch {}
    })();

    // Auto-restore desktop viewport when Side Panel closes
    window.addEventListener("pagehide", () => {
      if (popupMobileOn && sidePanelTabId) {
        chrome.runtime.sendMessage({ action: "setNativeMobileEmulation", tabId: sidePanelTabId, enable: false }).catch(() => {});
      }
    });
  }

  // Wire compact Studio Navbar inside Side Panel
  document.querySelectorAll("#popupStudioNavbar .sp-nav-mini").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const tool = btn.dataset.spTool;
      const act = btn.dataset.spAction;
      try {
        const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        if (!tab?.id) return;
        if (act === "mobile") {
          popupMobileOn = !popupMobileOn;
          const resp = await chrome.runtime.sendMessage({
            action: "setNativeMobileEmulation",
            tabId: tab.id,
            enable: popupMobileOn,
            width: 393,
            height: 852
          });
          setStatus(resp?.ok ? (popupMobileOn ? "Native Phone View ON (393×852)" : "Returned to Desktop") : (resp?.error || "Close DevTools first to toggle"), resp?.ok ? "ok" : "err");
          return;
        }
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: (t, a) => {
            if (a === "power") {
              if (typeof window.turnOffStylePeek === "function") window.turnOffStylePeek();
              return;
            }
            if (a === "undo") {
              if (typeof window.performUndo === "function") window.performUndo();
              return;
            }
            if (a === "redo") {
              if (typeof window.performRedo === "function") window.performRedo();
              return;
            }
            if (a === "pinpoint") {
              if (typeof window.captureAndCopyPinpoint === "function") window.captureAndCopyPinpoint();
              return;
            }
            if (t) {
              if (!window.StylePeek?.state?.isEnabled && typeof window.turnOnStylePeek === "function") {
                window.turnOnStylePeek(t);
              } else {
                const dockBtn = document.querySelector(`#sp-sidebar-dock [data-tool="${t}"]`);
                if (dockBtn) dockBtn.click();
                else if (typeof window.turnOnStylePeek === "function") window.turnOnStylePeek(t);
              }
            }
          },
          args: [tool || "", act || ""]
        });
        setStatus(tool ? `Tool: ${tool}` : `Action: ${act}`, "ok");
      } catch (e) {
        setStatus(`Studio error: ${e.message || e}`, "err");
      }
    });
  });

  document.getElementById("btnOpenSidePanel")?.addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.windowId != null && chrome.sidePanel?.open) {
        try {
          await chrome.sidePanel.open({ windowId: tab.windowId });
          window.close();
          return;
        } catch {}
      }
      // Edge / universal fallback: open a slim detached floating StylePeek Side Panel window outside the webpage
      const panelUrl = chrome.runtime.getURL("popup.html?sidepanel=1") + (tab?.id ? `&tabId=${tab.id}` : "");
      await chrome.windows.create({
        url: panelUrl,
        type: "popup",
        width: 340,
        height: 820,
        focused: true
      });
      window.close();
    } catch (e) {
      setStatus(`Side Panel error: ${e.message || e}`, "err");
    }
  });

  // Mode 1: Edit Page & Layers
  btnLaunchStudio?.addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      if (!tab || !tab.id) {
        setStatus("No active webpage tab found", "err");
        return;
      }
      if (tab.url?.startsWith("chrome://") || tab.url?.startsWith("edge://") || tab.url?.startsWith("about:")) {
        setStatus("Cannot edit browser system pages", "err");
        return;
      }
      setStatus("Launching Studio...");
      // Directly activate StylePeek Studio on the tab (instant, works in Side Panel & Popup!)
      const [{ result } = {}] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          if (typeof window.turnOnStylePeek === "function") {
            window.turnOnStylePeek("inspect");
            return true;
          }
          return false;
        }
      });
      if (result) {
        setStatus("Studio Active", "ok");
        if (!isSidePanelView) setTimeout(() => window.close(), 250);
      } else {
        setStatus("Refresh page once to activate Studio", "err");
      }
    } catch (e) {
      setStatus(`Error: ${e.message || e}`, "err");
    }
  });

  // Mode 2: Capture
  btnCaptureElement?.addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id) return;
      if (tab.url?.startsWith("chrome://") || tab.url?.startsWith("edge://") || tab.url?.startsWith("about:")) {
        setStatus("Cannot capture browser system pages", "err");
        return;
      }
      setStatus("Activating selection mode...");
      const res = await chrome.runtime.sendMessage({ action: "launchH2DToolbar", tabId: tab.id, command: "select_element" }).catch(() => null);
      if (res?.ok) window.close();
      else setStatus("Could not launch selection on this page", "err");
    } catch (e) {
      setStatus(`Error: ${e.message || e}`, "err");
    }
  });

  btnOpenPreview?.addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id) return;
      if (tab.url?.startsWith("chrome://") || tab.url?.startsWith("edge://") || tab.url?.startsWith("about:")) {
        setStatus("Cannot open preview on browser system pages", "err");
        return;
      }
      const res = await chrome.runtime.sendMessage({ action: "launchH2DToolbar", tabId: tab.id, command: "open_preview" }).catch(() => null);
      if (res?.ok) window.close();
      else setStatus("No preview available yet", "err");
    } catch (e) {
      setStatus(`Error: ${e.message || e}`, "err");
    }
  });

  btnCopyLastCode?.addEventListener("click", async () => {
    try {
      const data = await chrome.storage.local.get(["sp_last_captured_code"]);
      const code = data?.sp_last_captured_code;
      if (!code) {
        setStatus("No captured code yet — select an element first", "err");
        return;
      }
      await navigator.clipboard.writeText(code);
      setStatus(`Copied ${Math.round(code.length / 1024)} KB code!`, "ok");
    } catch (e) {
      setStatus(`Copy failed: ${e.message || e}`, "err");
    }
  });

  btnToggleFigmaBar?.addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id) return;
      if (tab.url?.startsWith("chrome://") || tab.url?.startsWith("edge://") || tab.url?.startsWith("about:")) {
        setStatus("Cannot toggle on browser system pages", "err");
        return;
      }
      const res = await chrome.runtime.sendMessage({ action: "launchH2DToolbar", tabId: tab.id, command: "toggle" }).catch(() => null);
      setStatus(res?.active ? "Capture Bar ON" : "Capture Bar OFF", res?.active ? "ok" : "");
    } catch (e) {
      setStatus(`Error: ${e.message || e}`, "err");
    }
  });

  // Mode: Palette Picker
  const btnCapturePalette = document.getElementById("btnCapturePalette");
  const btnPopupEyedropper = document.getElementById("btnPopupEyedropper");
  const btnPopupRescanPalette = document.getElementById("btnPopupRescanPalette");
  const popupPaletteGrid = document.getElementById("popupPaletteGrid");
  const popupPaletteSiteInfo = document.getElementById("popupPaletteSiteInfo");
  const popupSelectedColorBar = document.getElementById("popupSelectedColorBar");
  const popupSelectedColorPreview = document.getElementById("popupSelectedColorPreview");
  const popupSelectedColorHex = document.getElementById("popupSelectedColorHex");
  const popupSelectedColorRole = document.getElementById("popupSelectedColorRole");
  const btnCopySelectedHex = document.getElementById("btnCopySelectedHex");
  const btnOpenFullPaletteStudio = document.getElementById("btnOpenFullPaletteStudio");
  const btnCopyPaletteCss = document.getElementById("btnCopyPaletteCss");
  const btnCopyPaletteTailwind = document.getElementById("btnCopyPaletteTailwind");

  let cachedPalette = null;
  let activePopupFilter = "all";
  let activeSelectedHex = null;

  btnCapturePalette?.addEventListener("click", () => {
    tabButtons.forEach(b => b.classList.remove("active"));
    Object.values(viewPanels).forEach(p => p && p.classList.remove("active"));
    const palTabBtn = document.querySelector('.segment-tab[data-tab="palette"]');
    if (palTabBtn) palTabBtn.classList.add("active");
    if (viewPanels.palette) viewPanels.palette.classList.add("active");
    loadPopupPalette();
  });

  async function loadPopupPalette(force = false) {
    if (cachedPalette && !force) {
      renderPopupPalette(cachedPalette);
      return;
    }

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id) {
        if (popupPaletteSiteInfo) popupPaletteSiteInfo.textContent = "No active webpage tab found";
        return;
      }
      if (tab.url?.startsWith("chrome://") || tab.url?.startsWith("edge://") || tab.url?.startsWith("about:")) {
        if (popupPaletteSiteInfo) popupPaletteSiteInfo.textContent = "Cannot extract colors from browser pages";
        return;
      }

      if (popupPaletteSiteInfo) popupPaletteSiteInfo.textContent = "Scanning website colors...";

      let res = await chrome.tabs.sendMessage(tab.id, { action: "extractWebsitePalette" }).catch(() => null);

      if (!res || !res.palette) {
        // Inject sp_utils.js and sp_palette.js dynamically if content script wasn't ready
        try {
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ["js/sp_utils.js", "js/sp_palette.js"]
          });
          res = await chrome.tabs.sendMessage(tab.id, { action: "extractWebsitePalette" }).catch(() => null);
        } catch (injErr) {}
      }

      if (res && res.palette) {
        cachedPalette = res.palette;
        renderPopupPalette(cachedPalette);
        setStatus(`Detected ${cachedPalette.totalColors || 0} colors`, "ok");
      } else {
        if (popupPaletteSiteInfo) popupPaletteSiteInfo.textContent = "Could not extract palette on this page";
        setStatus("Could not extract palette", "err");
      }
    } catch (err) {
      if (popupPaletteSiteInfo) popupPaletteSiteInfo.textContent = "Extraction error";
      setStatus(`Error: ${err.message || err}`, "err");
    }
  }

  function renderPopupPalette(palette) {
    if (!palette || !popupPaletteGrid) return;

    if (popupPaletteSiteInfo) {
      popupPaletteSiteInfo.textContent = `${palette.host || "Site"} · ${palette.totalColors || 0} colors`;
    }

    let list = palette.all || [];
    if (activePopupFilter === "dominant") list = palette.dominant || [];
    else if (activePopupFilter === "surfaces") list = palette.surfaces || [];
    else if (activePopupFilter === "accents") list = palette.accents || [];
    else if (activePopupFilter === "text") list = palette.text || [];

    const sampled = (palette.sampled || []).map(hex => ({
      hex,
      roles: ["sampled"],
      count: "Dropper"
    }));

    const displayList = activePopupFilter === "all" ? [...sampled, ...list] : list;

    popupPaletteGrid.innerHTML = "";

    if (displayList.length === 0) {
      popupPaletteGrid.innerHTML = `<div style="grid-column:1/-1;padding:20px 4px;text-align:center;font-size:10.5px;color:#78716C;">No colors in this category.</div>`;
      return;
    }

    if (!activeSelectedHex || !displayList.some(c => c.hex === activeSelectedHex)) {
      activeSelectedHex = displayList[0].hex;
    }
    updateSelectedColorBar(displayList.find(c => c.hex === activeSelectedHex) || displayList[0]);

    displayList.forEach(item => {
      const swatch = document.createElement("div");
      swatch.className = "popup-swatch-item" + (item.hex === activeSelectedHex ? " active" : "");
      swatch.style.backgroundColor = item.hex;
      swatch.title = `${item.hex} · Click to copy`;

      const hexLabel = document.createElement("span");
      hexLabel.className = "popup-swatch-hex";
      hexLabel.textContent = item.hex;
      swatch.appendChild(hexLabel);

      swatch.addEventListener("click", () => {
        activeSelectedHex = item.hex;
        popupPaletteGrid.querySelectorAll(".popup-swatch-item").forEach(s => s.classList.remove("active"));
        swatch.classList.add("active");
        updateSelectedColorBar(item);

        navigator.clipboard.writeText(item.hex);
        setStatus(`Copied ${item.hex}!`, "ok");
      });

      popupPaletteGrid.appendChild(swatch);
    });
  }

  function updateSelectedColorBar(item) {
    if (!popupSelectedColorBar || !item) return;
    popupSelectedColorBar.style.display = "flex";
    if (popupSelectedColorPreview) popupSelectedColorPreview.style.backgroundColor = item.hex;
    if (popupSelectedColorHex) popupSelectedColorHex.textContent = item.hex;
    if (popupSelectedColorRole) {
      const roleText = item.roles && item.roles[0] ? item.roles[0] : (item.count ? `${item.count}× on page` : "Detected");
      popupSelectedColorRole.textContent = roleText;
    }
  }

  btnCopySelectedHex?.addEventListener("click", () => {
    if (!activeSelectedHex) return;
    navigator.clipboard.writeText(activeSelectedHex);
    setStatus(`Copied ${activeSelectedHex}!`, "ok");
  });

  btnPopupEyedropper?.addEventListener("click", async () => {
    try {
      if (typeof window.EyeDropper !== "undefined") {
        const dropper = new window.EyeDropper();
        const res = await dropper.open();
        if (res && res.sRGBHex) {
          const hex = res.sRGBHex.toUpperCase();
          navigator.clipboard.writeText(hex);
          setStatus(`Sampled ${hex} (Copied!)`, "ok");
          if (cachedPalette) {
            cachedPalette.sampled = cachedPalette.sampled || [];
            if (!cachedPalette.sampled.includes(hex)) cachedPalette.sampled.unshift(hex);
            renderPopupPalette(cachedPalette);
          }
          return;
        }
      }

      // Fallback: send message to tab to run eyedropper
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id) {
        chrome.tabs.sendMessage(tab.id, { action: "pickEyedropper" }).catch(() => {});
        window.close();
      }
    } catch (e) {
      if (e.name !== "AbortError") {
        setStatus(`Eyedropper: ${e.message || e}`, "err");
      }
    }
  });

  btnPopupRescanPalette?.addEventListener("click", () => {
    loadPopupPalette(true);
  });

  // Filter Pills
  document.querySelectorAll("#popupPaletteFilter .filter-pill").forEach(pill => {
    pill.addEventListener("click", () => {
      document.querySelectorAll("#popupPaletteFilter .filter-pill").forEach(p => p.classList.remove("active"));
      pill.classList.add("active");
      activePopupFilter = pill.dataset.filter || "all";
      if (cachedPalette) renderPopupPalette(cachedPalette);
    });
  });

  btnOpenFullPaletteStudio?.addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) return;
      await chrome.tabs.sendMessage(tab.id, { action: "openPaletteModal" }).catch(() => null);
      window.close();
    } catch (e) {}
  });

  btnCopyPaletteCss?.addEventListener("click", () => {
    if (!cachedPalette || !cachedPalette.all) {
      setStatus("No palette loaded yet", "err");
      return;
    }
    const vars = cachedPalette.all.slice(0, 16).map((c, i) => {
      const name = c.cssVarNames && c.cssVarNames.length > 0 ? c.cssVarNames[0] : `--site-color-${i + 1}`;
      return `  ${name}: ${c.hex};`;
    });
    const code = `:root {\n  /* Extracted from ${cachedPalette.host || "website"} via StylePeek */\n${vars.join("\n")}\n}`;
    navigator.clipboard.writeText(code);
    setStatus("Copied CSS Variables!", "ok");
  });

  btnCopyPaletteTailwind?.addEventListener("click", () => {
    if (!cachedPalette || !cachedPalette.all) {
      setStatus("No palette loaded yet", "err");
      return;
    }
    const colorsObj = {};
    cachedPalette.all.slice(0, 16).forEach((c, i) => {
      const cleanName = (c.roles[0] || "color") + (i > 0 ? `-${i + 1}` : "");
      colorsObj[cleanName] = c.hex;
    });
    const code = `// Tailwind config colors snippet\nmodule.exports = {\n  theme: {\n    extend: {\n      colors: ${JSON.stringify(colorsObj, null, 8).replace(/\n\s*}/, "\n      }")}\n    }\n  }\n};`;
    navigator.clipboard.writeText(code);
    setStatus("Copied Tailwind Config!", "ok");
  });

  // Mode 3A: Export Website DOM Boxes as Editable PowerPoint (.PPTX) + Embedded Original HTML
  async function triggerPptxExport(sendToLivePowerPoint = false) {
    const activeBtn = sendToLivePowerPoint ? btnSendLivePptx : btnExportPptx;
    if (activeBtn) activeBtn.disabled = true;
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id) throw new Error("No active tab");
      if (tab.url?.startsWith("chrome://") || tab.url?.startsWith("edge://") || tab.url?.startsWith("about:")) {
        throw new Error("Cannot export browser system pages");
      }
      setStatus(sendToLivePowerPoint ? "Sending live DOM to PowerPoint Studio..." : "Compiling DOM boxes to .PPTX...");

      const exportOpts = {
        autoScroll: autoScrollToggle?.checked ?? true,
        paginateSlides: paginateSlidesToggle?.checked ?? true,
        keepScripts: keepScriptsToggle?.checked ?? true,
        sendToLivePowerPoint
      };

      let res = await chrome.tabs.sendMessage(tab.id, { action: "exportPageToPptx", options: exportOpts }).catch(() => null);
      if (!res?.success) {
        const pptFiles = [
          "dist/jszip.min.js",
          "js/sp_crawler.js",
          "js/sp_ppt_meta.js",
          "js/sp_html2pptx.js"
        ];
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: pptFiles }).catch(() => {});
        res = await chrome.tabs.sendMessage(tab.id, { action: "exportPageToPptx", options: exportOpts }).catch(() => null);
      }

      if (res?.success) {
        const msg = res.openedLive
          ? `Opened ${res.filename} in PowerPoint`
          : `Saved ${res.filename} (${res.shapeCount || 0} shapes)`;
        setStatus(msg, "ok");
      } else {
        throw new Error(res?.error || "PPTX export failed on this page.");
      }
    } catch (err) {
      setStatus(`PPTX error: ${err.message || err}`, "err");
    } finally {
      if (activeBtn) activeBtn.disabled = false;
    }
  }

  btnExportPptx?.addEventListener("click", () => triggerPptxExport(false));
  btnSendLivePptx?.addEventListener("click", () => triggerPptxExport(true));

  // Master Ad Blocker Toggle on Export tab
  const btnToggleAdBlocker = document.getElementById("btnToggleAdBlocker");
  const adBlockerLabel = document.getElementById("adBlockerLabel");
  const adBlockerDot = document.getElementById("adBlockerDot");
  function renderAdBlockerUi(enabled) {
    if (!btnToggleAdBlocker || !adBlockerLabel) return;
    adBlockerLabel.textContent = enabled ? "Ad Blocker: ON" : "Ad Blocker: OFF";
    btnToggleAdBlocker.style.color = enabled ? "#15803D" : "";
    if (adBlockerDot) adBlockerDot.style.background = enabled ? "#10B981" : "#9CA3AF";
  }
  chrome.runtime.sendMessage({ action: "getAdBlockerStatus" }, (resp) => {
    if (!chrome.runtime.lastError && resp?.ok) renderAdBlockerUi(resp.enabled);
  });
  btnToggleAdBlocker?.addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      chrome.runtime.sendMessage({ action: "toggleAdBlocker", tabId: tab?.id }, (resp) => {
        if (chrome.runtime.lastError || !resp?.ok) return;
        renderAdBlockerUi(resp.enabled);
        setStatus(
          resp.enabled
            ? "Ad Blocker ON — reload page to apply network & stealth protection"
            : "Ad Blocker OFF — reload page for unfiltered requests",
          "ok"
        );
      });
    } catch {}
  });

  // Open current page in StylePeek's local Ad-Purge Live Mirror (<site>.localhost:<port>)
  document.getElementById("btnOpenAdPurgeMirror")?.addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.url || !/^https?:\/\//i.test(tab.url)) {
        setStatus("Open an http:// or https:// website first to mirror it.", "error");
        return;
      }
      setStatus("Starting Ad-Purge Live Mirror...", "ok");
      const res = await fetch("http://127.0.0.1:47821/ad-purge-mirror", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: tab.url, openBrowser: false })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data?.url) {
        throw new Error(data?.error || "Mirror failed");
      }
      await chrome.tabs.create({ url: data.url });
      setStatus(`Ad-Purge Mirror live at ${data.url}`, "ok");
    } catch (err) {
      setStatus(`Start StylePeek daemon (node tools/sp_local_daemon.mjs): ${err?.message || err}`, "error");
    }
  });

  // Mode 3G: Per-tab Anti-Adblock Stealth (1.2s off-screen render + inert noop_ads.js stub + memory purge)
  const btnToggleAdStealth = document.getElementById("btnToggleAdStealth");
  const adStealthLabel = document.getElementById("adStealthLabel");
  async function syncAdStealthUi() {
    if (!btnToggleAdStealth || !adStealthLabel) return;
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) return;
      chrome.runtime.sendMessage({ action: "getAdStealthStatus", tabId: tab.id }, (resp) => {
        if (chrome.runtime.lastError || !resp?.ok) return;
        adStealthLabel.textContent = resp.stealth
          ? "Anti-Adblock Stealth (1s Purge): ON"
          : "Anti-Adblock Stealth (1s Purge): OFF";
        btnToggleAdStealth.style.color = resp.stealth ? "#15803D" : "";
      });
    } catch {}
  }
  syncAdStealthUi();
  btnToggleAdStealth?.addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) return;
      chrome.runtime.sendMessage({ action: "toggleAdStealth", tabId: tab.id }, (resp) => {
        if (chrome.runtime.lastError || !resp?.ok) return;
        adStealthLabel.textContent = resp.stealth
          ? "Anti-Adblock Stealth (1s Purge): ON"
          : "Anti-Adblock Stealth (1s Purge): OFF";
        btnToggleAdStealth.style.color = resp.stealth ? "#15803D" : "";
        setStatus(
          resp.stealth
            ? "Anti-Adblock Stealth ON — reload page to pass 'Disable Adblocker' checks with 1s purge"
            : "Anti-Adblock Stealth OFF (strict blocking restored)",
          "ok"
        );
      });
    } catch {}
  });

  // Mode 3F: Strict per-tab Anti-Redirect & Pop-Under Lock (DNR + webNavigation + standard Navigation API)
  const btnToggleRedirectLock = document.getElementById("btnToggleRedirectLock");
  const redirectLockLabel = document.getElementById("redirectLockLabel");
  async function syncRedirectLockUi() {
    if (!btnToggleRedirectLock || !redirectLockLabel) return;
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) return;
      chrome.runtime.sendMessage({ action: "getRedirectLockStatus", tabId: tab.id }, (resp) => {
        if (chrome.runtime.lastError || !resp?.ok) return;
        const cnt = resp.blockedCount ? ` (${resp.blockedCount} blocked)` : "";
        redirectLockLabel.textContent = resp.locked
          ? `Lock Redirects & Pop-Ups: ON${cnt}`
          : `Lock Redirects & Pop-Ups: OFF${cnt}`;
        btnToggleRedirectLock.style.color = resp.locked ? "#15803D" : "";
      });
    } catch {}
  }
  syncRedirectLockUi();
  btnToggleRedirectLock?.addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) return;
      chrome.runtime.sendMessage({ action: "toggleRedirectLock", tabId: tab.id }, (resp) => {
        if (chrome.runtime.lastError || !resp?.ok) return;
        const cnt = resp.blockedCount ? ` (${resp.blockedCount} blocked)` : "";
        redirectLockLabel.textContent = resp.locked
          ? `Lock Redirects & Pop-Ups: ON${cnt}`
          : `Lock Redirects & Pop-Ups: OFF${cnt}`;
        btnToggleRedirectLock.style.color = resp.locked ? "#15803D" : "";
        setStatus(
          resp.locked
            ? "Anti-Redirect Lock ON — pop-unders, cross-origin hijacks & clickjack overlays blocked on this tab"
            : "Anti-Redirect Lock OFF (default DNR ad-redirect protection remains active)",
          "ok"
        );
      });
    } catch {}
  });

  // Mode 3E: Download Security Audit Setup Plan (.md) — agent-ready MCP + web skill pointers + Server<->SaaS / Admin<->SaaS checklist
  const btnExportSecurityPlan = document.getElementById("btnExportSecurityPlan");
  btnExportSecurityPlan?.addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const filename = window.downloadSecuritySetupPlan?.({
        appName: tab?.title || "MyApp",
        packageId: `com.stylepeek.${String(tab?.title || "app").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 24) || "app"}`,
        targetUrl: tab?.url || ""
      });
      if (filename) setStatus(`Saved ${filename} — paste into any coding agent!`, "ok");
    } catch (err) {
      setStatus(`Security Plan error: ${err.message || err}`, "err");
    }
  });

  // Mode 3D: Pick & Record Media (.HTML) — Low-RAM directional virtualizer + client-side click-to-pick brick-by-brick builder
  const btnCurateMedia = document.getElementById("btnCurateMedia");
  btnCurateMedia?.addEventListener("click", async () => {
    btnCurateMedia.disabled = true;
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id || /^(chrome|edge|about|chrome-extension):/i.test(tab.url || "")) {
        throw new Error("Cannot run Media Curator on browser system pages");
      }
      let res = await chrome.tabs.sendMessage(tab.id, { action: "spawnMediaCurator" }).catch(() => null);
      if (!res?.success) {
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["js/sp_media_curator.js"] }).catch(() => {});
        res = await chrome.tabs.sendMessage(tab.id, { action: "spawnMediaCurator" }).catch(() => null);
      }
      if (res?.success) {
        setStatus("Pick & Record Media active — click images/videos to add bricks (popups blocked)", "ok");
        setTimeout(() => window.close(), 550);
      } else {
        throw new Error(res?.error || "Could not start Pick & Record Media on this tab");
      }
    } catch (err) {
      setStatus(`Curator error: ${err.message || err}`, "err");
      btnCurateMedia.disabled = false;
    }
  });

  // Mode 3C: Spawn floating red Record HTML button on the active site (records interactions & assets, saves .HTML on press)
  const btnRecordSite = document.getElementById("btnRecordSite");
  btnRecordSite?.addEventListener("click", async () => {
    btnRecordSite.disabled = true;
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id) throw new Error("No active tab");
      if (tab.url?.startsWith("chrome://") || tab.url?.startsWith("edge://") || tab.url?.startsWith("about:")) {
        throw new Error("Cannot record browser system pages");
      }

      let res = await chrome.tabs.sendMessage(tab.id, { action: "spawnHtmlRecorder" }).catch(() => null);
      if (!res?.ok) {
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["js/sp_recorder.js"] }).catch(() => {});
        res = await chrome.tabs.sendMessage(tab.id, { action: "spawnHtmlRecorder" }).catch(() => null);
      }

      if (res?.ok) {
        setStatus("HTML Recorder active — press the red button on the page to save .HTML", "ok");
        setTimeout(() => window.close(), 180);
      } else {
        throw new Error(res?.error || "Could not start HTML recorder on this tab");
      }
    } catch (err) {
      setStatus(`Record error: ${err.message || err}`, "err");
      btnRecordSite.disabled = false;
    }
  });

  // Mode 3D: Zero-AI 10-Section DESIGN.md Generator (downloads .md + copies to clipboard)
  async function triggerDesignMdExport(btnEl) {
    if (btnEl) btnEl.disabled = true;
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id) throw new Error("No active tab");
      if (tab.url?.startsWith("chrome://") || tab.url?.startsWith("edge://") || tab.url?.startsWith("about:")) {
        throw new Error("Cannot inspect browser system pages");
      }
      setStatus("Extracting DESIGN.md tokens...");
      let res = await chrome.tabs.sendMessage(tab.id, { action: "generateDesignMd" }).catch(() => null);
      if (!res?.ok) {
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["js/sp_design_md.js"] }).catch(() => {});
        res = await chrome.tabs.sendMessage(tab.id, { action: "generateDesignMd" }).catch(() => null);
      }
      if (res?.ok) {
        setStatus(`Saved ${res.filename} (${res.customPropCount || 0} CSS vars)`, "ok");
      } else {
        throw new Error(res?.error || "Could not generate DESIGN.md on this page");
      }
    } catch (err) {
      setStatus(`DESIGN.md error: ${err.message || err}`, "err");
    } finally {
      if (btnEl) btnEl.disabled = false;
    }
  }
  const btnGenerateDesignMd = document.getElementById("btnGenerateDesignMd");
  const btnExportDesignMd = document.getElementById("btnExportDesignMd");
  btnGenerateDesignMd?.addEventListener("click", () => triggerDesignMdExport(btnGenerateDesignMd));
  btnExportDesignMd?.addEventListener("click", () => triggerDesignMdExport(btnExportDesignMd));

  // Mode 3B: Round-Trip PPTX -> Enhanced Original Website .HTML
  btnImportPptxToHtml?.addEventListener("click", () => {
    if (pptxFileInput) {
      pptxFileInput.value = "";
      pptxFileInput.click();
    }
  });

  pptxFileInput?.addEventListener("change", async () => {
    const file = pptxFileInput.files?.[0];
    if (!file) return;
    try {
      setStatus(`Patching ${file.name} back to .HTML...`);
      const buf = await file.arrayBuffer();
      let fallbackHtml = null;
      try {
        const stored = await chrome.storage.local.get(["sp_last_pptx_cache"]);
        fallbackHtml = stored?.sp_last_pptx_cache?.originalHtml || null;
      } catch {}
      const converter = window.StylePeek?.pptx2html?.convertPptxArrayBufferToEnhancedHtml;
      if (!converter) throw new Error("PPTX-to-HTML patcher unavailable");
      const out = await converter(buf, fallbackHtml);
      const baseName = file.name.replace(/\.pptx$/i, "");
      const outBlob = new Blob([out.html], { type: "text/html;charset=utf-8" });
      await downloadBlobOrDataUrl(outBlob, `${baseName}-enhanced.html`);
      setStatus(`Built ${baseName}-enhanced.html (${out.patchedCount} boxes)`, "ok");
    } catch (err) {
      setStatus(`PPTX->HTML failed: ${err.message || err}`, "err");
    }
  });

  // Shared High-Fidelity Capture + Relative 3D Model (.GLB) ZIP Bundler
  async function exportSiteWithRelative3D(tab, forceZip = false) {
    const captureOpts = {
      keepScripts: keepScriptsToggle?.checked ?? true,
      autoScroll: autoScrollToggle?.checked ?? true,
      returnHtmlOnly: true
    };
    let res = await chrome.tabs.sendMessage(tab.id, { action: "captureViewport", options: captureOpts }).catch(() => null);
    if (!res?.success || !res?.html) {
      const spContentFiles = [
        "technologies.js", "js/sp_utils.js", "js/sp_container_lock.js", "js/sp_panel.js", "js/sp_deep_layers.js",
        "js/sp_style.js", "js/sp_move.js", "js/sp_transform.js", "js/sp_inspect.js",
        "js/sp_tech_capture.js", "content.js"
      ];
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: spContentFiles }).catch(() => {});
      res = await chrome.tabs.sendMessage(tab.id, { action: "captureViewport", options: captureOpts }).catch(() => null);
    }
    if (!res?.success || !res?.html) {
      throw new Error(res?.error || "Capture failed. Make sure page is loaded.");
    }

    // Collect any detected 3D models (.glb/.gltf/.obj/.stl/.usdz/.splinecode) from tab + background webRequest
    const modelsMap = new Map();
    try {
      const [{ result: tabModels } = {}] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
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
    try {
      const bgRes = await chrome.runtime.sendMessage({ action: "getDetected3DModels", tabId: tab.id }).catch(() => null);
      for (const m of bgRes?.models || []) {
        if (m && m.url && !modelsMap.has(m.url)) {
          const rawName = (m.url.split("/").pop() || `model.${m.format || "glb"}`).split("?")[0];
          const fname = rawName.includes(".") ? rawName : `${rawName}.${m.format || "glb"}`;
          modelsMap.set(m.url, { url: m.url, filename: fname, format: (m.format || "GLB").toUpperCase() });
        }
      }
    } catch {}

    const detectedModels = Array.from(modelsMap.values());
    const websiteName = toFolderName(tab.url || "website");

    // If no 3D models and user clicked "Download Site as .HTML", save standalone .html directly
    if (!forceZip && detectedModels.length === 0) {
      const fname = res.filename || `${websiteName}.html`;
      const htmlBlob = new Blob([res.html], { type: "text/html;charset=utf-8" });
      await downloadBlobOrDataUrl(htmlBlob, fname);
      return { filename: fname, modelCount: 0, isZip: false };
    }

    // Bundle index.html + all 3D models into a .zip with 100% relative ./assets/models/ paths!
    const zip = new JSZip();
    let htmlOut = res.html;
    const relativeMap = {};
    let bundledCount = 0;

    for (const m of detectedModels) {
      try {
        let bytes = null;
        if (m.dataUrl && m.dataUrl.startsWith("data:")) {
          const r = await fetch(m.dataUrl);
          if (r.ok) bytes = new Uint8Array(await r.arrayBuffer());
        } else if (/^https?:\/\//i.test(m.url)) {
          const b64Res = await chrome.runtime.sendMessage({ action: "fetchAsset", url: m.url }).catch(() => null);
          if (b64Res?.ok && b64Res.base64) {
            const bin = atob(b64Res.base64);
            bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          } else {
            const r = await fetch(m.url);
            if (r.ok) bytes = new Uint8Array(await r.arrayBuffer());
          }
        }
        if (!bytes || bytes.byteLength < 16) continue;
        const safeName = (m.filename || `model_${bundledCount + 1}.glb`).replace(/[^a-zA-Z0-9._-]+/g, "_");
        const relPath = `./assets/models/${safeName}`;
        zip.file(`assets/models/${safeName}`, bytes);
        bundledCount++;

        // Rewrite matching URLs in HTML + record for runtime relative fetch/XHR redirector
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

    // Inject tiny relative-path runtime redirector so JS fetch()/XHR for 3D models always resolve locally!
    if (Object.keys(relativeMap).length > 0) {
      const redirectScript = `<script id="sp-relative-3d-map">(function(){var M=${JSON.stringify(relativeMap)};function r(u){if(typeof u!=="string")return u;if(M[u])return M[u];try{var p=new URL(u,location.href).pathname;if(M[p])return M[p];}catch(e){}return u;}var f=window.fetch;if(f){window.fetch=function(a,b){if(typeof a==="string")a=r(a);else if(a&&a.url){var nu=r(a.url);if(nu!==a.url)a=new Request(nu,a);}return f.call(this,a,b);};}var xo=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){arguments[1]=r(u);return xo.apply(this,arguments);};})();</script>`;
      if (/<head[^>]*>/i.test(htmlOut)) {
        htmlOut = htmlOut.replace(/<head[^>]*>/i, `$&\n${redirectScript}`);
      } else {
        htmlOut = redirectScript + "\n" + htmlOut;
      }
    }

    zip.file("index.html", htmlOut);
    const hostSlug = (websiteName || "site").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "site";
    zip.file(
      "start_live_server.bat",
      `@echo off\r\ncd /d "%~dp0"\r\nstart "" http://${hostSlug}.localhost:8080/index.html\r\npython -m http.server 8080 || npx --yes serve -l 8080 .\r\npause\r\n`
    );
    const content = await zip.generateAsync({ type: "blob" });
    const zipName = `${websiteName}.zip`;
    await downloadBlobOrDataUrl(content, zipName);
    return { filename: zipName, modelCount: bundledCount, isZip: true };
  }

  /* ── Persistent Bottom Progress Bar Sync (Survives Popup Close!) ── */
  const jobProgressWrap = document.getElementById("jobProgressWrap");
  const jobProgressText = document.getElementById("jobProgressText");
  const jobProgressPct = document.getElementById("jobProgressPct");
  const jobProgressFill = document.getElementById("jobProgressFill");

  function renderJobProgress(job) {
    if (!jobProgressWrap) return;
    const statusBar = document.getElementById("statusText");
    const ageMs = Date.now() - (job?.updatedAt || 0);
    const isStaleRunning = job?.status === "running" && ageMs > 65000;
    if (!job || isStaleRunning || (job.status !== "running" && ageMs > 15000)) {
      if (isStaleRunning) {
        chrome?.storage?.local?.remove?.(["sp_active_job"]);
      }
      jobProgressWrap.style.display = "none";
      if (statusBar) statusBar.style.display = "";
      return;
    }
    jobProgressWrap.style.display = "block";
    if (statusBar) statusBar.style.display = "none";
    const pct = Math.max(0, Math.min(100, Number(job.percent) || 0));
    if (jobProgressText) jobProgressText.textContent = job.message || "Working...";
    if (jobProgressPct) jobProgressPct.textContent = `${pct}%`;
    if (jobProgressFill) {
      jobProgressFill.style.width = `${pct}%`;
      jobProgressFill.style.background =
        job.status === "done" ? "#16A34A" : job.status === "error" ? "#DC2626" : "#C84B44";
    }
  }

  if (chrome?.storage?.local) {
    chrome.storage.local.get(["sp_active_job"], (data) => {
      if (data?.sp_active_job) renderJobProgress(data.sp_active_job);
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.sp_active_job) {
        renderJobProgress(changes.sp_active_job.newValue);
      }
    });
  }

  // Mode 3C: Export HTML (Runs persistently in background.js — closing popup never cancels or resets progress!)
  btnExportHtml?.addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id) throw new Error("No active tab");
      renderJobProgress({ status: "running", percent: 8, message: "Starting background capture...", updatedAt: Date.now() });
      const resp = await chrome.runtime.sendMessage({
        action: "startBackgroundExport",
        tabId: tab.id,
        forceZip: false,
        keepScripts: keepScriptsToggle?.checked ?? true,
        autoScroll: autoScrollToggle?.checked ?? true
      });
      if (!resp?.ok) throw new Error(resp?.error || "Could not start export");
    } catch (err) {
      renderJobProgress({ status: "error", percent: 100, message: `Export failed: ${err.message || err}`, updatedAt: Date.now() });
    }
  });

  btnExportZip?.addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id) throw new Error("No active tab");
      renderJobProgress({ status: "running", percent: 8, message: "Starting background .ZIP bundle...", updatedAt: Date.now() });
      const resp = await chrome.runtime.sendMessage({
        action: "startBackgroundExport",
        tabId: tab.id,
        forceZip: true,
        keepScripts: keepScriptsToggle?.checked ?? true,
        autoScroll: autoScrollToggle?.checked ?? true
      });
      if (!resp?.ok) throw new Error(resp?.error || "Could not start ZIP export");
    } catch (err) {
      renderJobProgress({ status: "error", percent: 100, message: `Zip error: ${err.message || err}`, updatedAt: Date.now() });
    }
  });

  btnDetectTech?.addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) return;
      setStatus("Scanning tech stack...");
      const hdrRes = await chrome.runtime.sendMessage({ action: "getTabHeaders", tabId: tab.id }).catch(() => ({}));
      const headers = hdrRes?.headers || {};
      let res = await chrome.tabs.sendMessage(tab.id, { action: "detectTechStack", headers }).catch(() => null);
      if (!res?.grouped) {
        const spContentFiles = [
          "technologies.js", "js/sp_utils.js", "js/sp_panel.js", "js/sp_deep_layers.js",
          "js/sp_style.js", "js/sp_move.js", "js/sp_transform.js", "js/sp_inspect.js",
          "js/sp_tech_capture.js", "content.js"
        ];
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: spContentFiles }).catch(() => {});
        res = await chrome.tabs.sendMessage(tab.id, { action: "detectTechStack", headers }).catch(() => null);
      }
      if (res?.count) {
        const topTech = Object.values(res.grouped).flat().map(i => i.name).slice(0, 4).join(", ");
        setStatus(`Found ${res.count}: ${topTech}`, "ok");
      } else {
        setStatus("Static HTML/CSS/JS detected", "ok");
      }
    } catch (e) {
      setStatus("Scan failed", "err");
    }
  });

  btnBuildAndroid?.addEventListener("click", async () => {
    btnBuildAndroid.disabled = true;
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) throw new Error("No active tab");
      const studioUrl = chrome.runtime.getURL("android-studio.html") +
        `?url=${encodeURIComponent(tab.url || "")}` +
        `&title=${encodeURIComponent(tab.title || "")}` +
        `&favicon=${encodeURIComponent(tab.favIconUrl || "")}` +
        `&tabId=${encodeURIComponent(String(tab.id || ""))}`;
      await chrome.tabs.create({ url: studioUrl });
      setStatus("Opened Local Android App Studio", "ok");
    } catch (e) {
      setStatus(`Android Studio error: ${e.message || e}`, "err");
    } finally {
      btnBuildAndroid.disabled = false;
    }
  });

  /* ── Designer & Dev Toolkit (React/Tailwind, GSAP .md, Craft Audit, Assets, Gemini Key) ── */
  const geminiKeyInput = document.getElementById("geminiApiKeyInput");
  if (geminiKeyInput && chrome?.storage?.local) {
    chrome.storage.local.get(["sp_gemini_api_key"], (res) => {
      if (res?.sp_gemini_api_key) geminiKeyInput.value = res.sp_gemini_api_key;
    });
    geminiKeyInput.addEventListener("change", () => {
      chrome.storage.local.set({ sp_gemini_api_key: geminiKeyInput.value.trim() });
      setStatus("Saved Gemini API key", "ok");
    });
  }

  async function runPageToolkitFn(fnName, okMsg, closePopup = false) {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error("No active tab");
      const [{ result } = {}] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: (name) => {
          if (typeof window[name] === "function") return { ok: true, value: window[name]() };
          return { ok: false };
        },
        args: [fnName]
      });
      if (!result || !result.ok) {
        setStatus("Refresh this page once after reloading StylePeek", "err");
        return null;
      }
      setStatus(okMsg, "ok");
      if (closePopup) window.close();
      return result.value;
    } catch (e) {
      setStatus(`Toolkit error: ${e.message || e}`, "err");
      return null;
    }
  }

  async function downloadFullSpecMarkdown() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error("No active tab");
      const [{ result } = {}] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const sp = window.StylePeek;
          if (!sp) return { ok: false };
          const parts = [
            `# Full Page Spec (React + Animations + Craft Audit)`,
            `> Exported from \`${location.href}\` on ${new Date().toISOString().slice(0, 10)}`,
            ""
          ];
          if (sp.reactExtractor) {
            const { md, jsx } = sp.reactExtractor.extractComponentMarkdown();
            try { navigator.clipboard.writeText(jsx); } catch {}
            parts.push("---\n", md, "");
          }
          if (sp.animInspector) {
            parts.push("---\n", sp.animInspector.buildAnimationsMarkdown(), "");
          }
          if (sp.craftAudit) {
            parts.push("---\n", sp.craftAudit.runCraftAudit().md, "");
          }
          return { ok: true, md: parts.join("\n") };
        }
      });
      if (!result || !result.ok || !result.md) {
        setStatus("Refresh this page once after reloading StylePeek", "err");
        return;
      }
      const slug = toFolderName(tab.url || "page");
      const blob = new Blob([result.md], { type: "text/markdown;charset=utf-8" });
      await downloadBlobOrDataUrl(blob, `${slug}-FULL-SPEC.md`);
      setStatus(`Downloaded ${slug}-FULL-SPEC.md`, "ok");
    } catch (e) {
      setStatus(`Export error: ${e.message || e}`, "err");
    }
  }

  document.getElementById("btnExportFullSpecMd")?.addEventListener("click", downloadFullSpecMarkdown);

  // GoFullPage -> HTML to Figma (Scroll-stitched full-page capture + editable SVG layers for Figma!)
  document.getElementById("btnOpenFigmaFreeForm")?.addEventListener("click", async () => {
    let tabId = null;
    let origX = 0;
    let origY = 0;
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error("No active tab");
      tabId = tab.id;
      setStatus("Measuring full page for GoFullPage -> Figma capture...");

      const [{ result: metrics } = {}] = await chrome.scripting.executeScript({
        target: { tabId },
        func: () => ({
          sw: Math.max(window.innerWidth || 1280, document.documentElement.scrollWidth || 0),
          sh: Math.max(window.innerHeight || 800, Math.min(document.documentElement.scrollHeight || 0, 16000)),
          vw: window.innerWidth || 1280,
          vh: window.innerHeight || 800,
          origX: window.scrollX || 0,
          origY: window.scrollY || 0
        })
      });
      if (!metrics) throw new Error("Cannot access page metrics");
      origX = metrics.origX;
      origY = metrics.origY;

      const offsets = [];
      for (let y = 0; y < metrics.sh && offsets.length < 18; y += metrics.vh) {
        offsets.push(y);
      }
      if (offsets.length === 0) offsets.push(0);

      const slices = [];
      for (let i = 0; i < offsets.length; i++) {
        setStatus(`GoFullPage capture ${i + 1}/${offsets.length}...`);
        const [{ result: pos } = {}] = await chrome.scripting.executeScript({
          target: { tabId },
          func: (y, hideFixed) => {
            window.scrollTo(0, y);
            if (hideFixed) {
              document.querySelectorAll("body *").forEach((el) => {
                const p = getComputedStyle(el).position;
                if (p === "fixed" || p === "sticky") {
                  el.setAttribute("data-sp-gfp-hid", el.style.visibility || "__empty__");
                  el.style.visibility = "hidden";
                }
              });
            }
            return { actualY: window.scrollY || 0, vw: window.innerWidth || 1280, vh: window.innerHeight || 800 };
          },
          args: [offsets[i], i > 0]
        });
        await new Promise((r) => setTimeout(r, 550));
        try {
          const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
          slices.push({
            scrollY: pos?.actualY ?? offsets[i],
            dataUrl,
            viewportW: pos?.vw || metrics.vw,
            viewportH: pos?.vh || metrics.vh
          });
        } catch {}
      }

      // Restore fixed/sticky elements & scroll to top before reading DOM coordinates
      await chrome.scripting.executeScript({
        target: { tabId },
        func: () => {
          document.querySelectorAll("[data-sp-gfp-hid]").forEach((el) => {
            const prev = el.getAttribute("data-sp-gfp-hid");
            el.style.visibility = prev === "__empty__" ? "" : prev;
            el.removeAttribute("data-sp-gfp-hid");
          });
          window.scrollTo(0, 0);
        }
      });

      setStatus("Building editable Figma layers (text, shapes, vectors, images)...");
      const [{ result } = {}] = await chrome.scripting.executeScript({
        target: { tabId },
        func: async (capturedSlices) => {
          if (typeof window.spBuildFreeFormFigmaSvg !== "function") return { ok: false };
          return { ok: true, ...(await window.spBuildFreeFormFigmaSvg(capturedSlices)) };
        },
        args: [slices]
      });
      if (!result || !result.ok || !result.svg) {
        setStatus("Refresh this page once after reloading StylePeek", "err");
        return;
      }

      try { await navigator.clipboard.writeText(result.svg); } catch {}
      const slug = toFolderName(tab.url || "page");
      const blob = new Blob([result.svg], { type: "image/svg+xml;charset=utf-8" });
      await downloadBlobOrDataUrl(blob, `${slug}-gofullpage-figma.svg`);
      await chrome.tabs.create({ url: "https://www.figma.com/design/new" });
      setStatus(`GoFullPage -> Figma: ${result.layerCount} editable layers (${result.sliceCount} slices) copied — Ctrl+V!`, "ok");
    } catch (e) {
      setStatus(`Figma export error: ${e.message || e}`, "err");
    } finally {
      if (tabId) {
        chrome.scripting.executeScript({
          target: { tabId },
          func: (x, y) => {
            document.querySelectorAll("[data-sp-gfp-hid]").forEach((el) => {
              const prev = el.getAttribute("data-sp-gfp-hid");
              el.style.visibility = prev === "__empty__" ? "" : prev;
              el.removeAttribute("data-sp-gfp-hid");
            });
            window.scrollTo(x, y);
          },
          args: [origX, origY]
        }).catch(() => {});
      }
    }
  });
  document.getElementById("btnToggleAnimPause")?.addEventListener("click", () =>
    runPageToolkitFn("spTogglePauseAnimations", "Toggled animation playback")
  );
  document.getElementById("btnOptimizeSvg")?.addEventListener("click", () =>
    runPageToolkitFn("spStartSvgSnapPicker", "Hover & click any SVG on page", true)
  );
  document.getElementById("btnConvertWebp")?.addEventListener("click", () =>
    runPageToolkitFn("spConvertImageToWebP", "Saved converted-image.webp")
  );
  document.getElementById("btnIsolateVisibleAnims")?.addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error("No active tab");
      setStatus("Isolating animated elements visible on screen...");
      const [{ result } = {}] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          if (typeof window.spBuildVisibleAnimationsMd !== "function") return { ok: false };
          return { ok: true, ...window.spBuildVisibleAnimationsMd() };
        }
      });
      if (!result || !result.ok || !result.md) {
        setStatus("Refresh this page once after reloading StylePeek", "err");
        return;
      }
      const slug = toFolderName(tab.url || "page");
      const blob = new Blob([result.md], { type: "text/markdown;charset=utf-8" });
      await downloadBlobOrDataUrl(blob, `${slug}-ONSCREEN-ANIMATIONS.md`);
      setStatus(`Saved ${slug}-ONSCREEN-ANIMATIONS.md (${result.count} on-screen animations)`, "ok");
    } catch (e) {
      setStatus(`Animation isolate error: ${e.message || e}`, "err");
    }
  });

  /* ── Export Rendered 3D Model (.GLB / .GLTF / .OBJ / .STL / .USDZ / .SPLINECODE) — ZERO REFRESH ── */
  document.getElementById("btnExport3D")?.addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error("No active tab");
      setStatus("Scanning page & network for rendered 3D models...");

      // 1. Auto-inject 3D hooks, meshopt decoder, GLB normalizer & detector on the fly (ZERO refresh required!)
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, world: "MAIN", files: ["js/sp_main_hooks.js"] }).catch(() => {});
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["dist/meshopt_decoder.js", "js/sp_glb_normalizer.js", "js/sp_3d_detector.js"] }).catch(() => {});

      // 2. Run in-page scan (globals, base64 GLB, Worker/Blob/fetch cache, DOM, scripts, performance)
      const [{ result } = {}] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: async () => {
          if (typeof window.spExportRendered3D === "function") {
            return await window.spExportRendered3D();
          }
          return { ok: false, count: 0 };
        }
      });
      if (result?.ok) {
        setStatus(`Exported 3D: ${result.filename} (${result.count} found)`, "ok");
        return;
      }

      // 3. Fallback: check background.js webRequest per-tab 3D capture log and download directly!
      const bgRes = await chrome.runtime.sendMessage({ action: "getDetected3DModels", tabId: tab.id }).catch(() => null);
      const bgModels = Array.isArray(bgRes?.models) ? bgRes.models : [];
      if (bgModels.length > 0) {
        const m = bgModels[0];
        const fname = (m.url.split("/").pop() || `model.${m.format || "glb"}`).split("?")[0];
        await chrome.downloads.download({ url: m.url, filename: fname.includes(".") ? fname : `${fname}.${m.format || "glb"}`, saveAs: false });
        setStatus(`Exported 3D: ${fname} (${bgModels.length} found)`, "ok");
        return;
      }

      setStatus("No 3D model detected yet. If the model loaded via a Web Worker (e.g. Meshy), click the model once to trigger reload.", "err");
    } catch (e) {
      setStatus(`3D export failed: ${e.message || e}`, "err");
    }
  });

  /* ── Obfuscate Local Project Copy (.git Parent Folder -> <folder>-obfuscated, Zero-LLM) ── */
  document.getElementById("btnObfuscateProject")?.addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) throw new Error("No active tab");
      const rawUrl = tab.url || "";
      let localDir = "";

      if (rawUrl.startsWith("file:///")) {
        const cleanFileUrl = rawUrl.replace(/[?#].*$/, "").replace(/^file:\/\/\//i, "");
        const decoded = decodeURIComponent(cleanFileUrl).replace(/\//g, "\\");
        const lastSlash = decoded.lastIndexOf("\\");
        if (lastSlash > 0) localDir = decoded.slice(0, lastSlash);
      }

      setStatus("Locating .git project root & obfuscating copy...");
      const tryObfuscate = async () => {
        const res = await fetch("http://127.0.0.1:47821/obfuscate-project", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cwd: localDir, url: rawUrl, preset: "balanced", openFolder: true })
        });
        const data = await res.json().catch(() => null);
        return { res, data };
      };

      let daemonReached = false;
      try {
        const { res, data } = await tryObfuscate();
        daemonReached = true;
        if (res.ok && data?.ok) {
          const outName = (data.outputDir || "").split(/[\\/]/).pop() || "obfuscated";
          setStatus(`Obfuscated copy ready: ${outName} (${data.foundGit ? ".git root" : "project folder"})`, "ok");
          return;
        }
        if (data?.error) {
          setStatus(`Obfuscate failed: ${data.error}`, "err");
          return;
        }
      } catch {}

      if (!daemonReached) {
        setStatus("Waking StylePeek daemon...");
        try {
          const wakeTab = await chrome.tabs.create({ url: "stylepeek-daemon://start", active: false });
          for (let i = 0; i < 8; i++) {
            await new Promise((r) => setTimeout(r, 350));
            try {
              const h = await fetch("http://127.0.0.1:47821/health");
              if (h.ok) { daemonReached = true; break; }
            } catch {}
          }
          if (wakeTab?.id) chrome.tabs.remove(wakeTab.id).catch(() => {});
          if (daemonReached) {
            setStatus("Locating .git project root & obfuscating copy...");
            const { res, data } = await tryObfuscate();
            if (res.ok && data?.ok) {
              const outName = (data.outputDir || "").split(/[\\/]/).pop() || "obfuscated";
              setStatus(`Obfuscated copy ready: ${outName}`, "ok");
              return;
            }
            if (data?.error) {
              setStatus(`Obfuscate failed: ${data.error}`, "err");
              return;
            }
          }
        } catch {}
      }

      setStatus("StylePeek local daemon is not running. Run tools/install_autostart.ps1 once.", "err");
    } catch (e) {
      setStatus(`Obfuscate error: ${e.message || e}`, "err");
    }
  });

  /* ── Open Live Server (Auto-Detect package.json / Python / PHP / Static HTML) ── */
  document.getElementById("btnOpenLiveServer")?.addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) throw new Error("No active tab");
      const rawUrl = tab.url || "";
      let localDir = "";
      let entryFile = "";

      if (rawUrl.startsWith("file:///")) {
        const cleanFileUrl = rawUrl.replace(/[?#].*$/, "").replace(/^file:\/\/\//i, "");
        const decoded = decodeURIComponent(cleanFileUrl).replace(/\//g, "\\");
        const lastSlash = decoded.lastIndexOf("\\");
        if (lastSlash > 0) {
          localDir = decoded.slice(0, lastSlash);
          entryFile = decoded.slice(lastSlash + 1);
        }
      }

      setStatus("Detecting stack & booting Live Server...");
      const tryLaunch = async () => {
        const res = await fetch("http://127.0.0.1:47821/launch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cwd: localDir, entryFile, url: rawUrl, autoDetect: true, noBrowserOpen: true })
        });
        const data = await res.json().catch(() => null);
        return { res, data };
      };

      let daemonReached = false;
      try {
        const { res, data } = await tryLaunch();
        daemonReached = true;
        if (res.ok && data?.ok && data?.url) {
          await chrome.tabs.create({ url: data.url });
          setStatus(`Live Server (${data.framework || "HTTP"}): ${data.url}`, "ok");
          return;
        }
        if (data?.error) {
          setStatus(`Live Server failed: ${data.error}`, "err");
          return;
        }
      } catch {}

      // If daemon was asleep, auto-wake via stylepeek-daemon://start and retry automatically
      if (!daemonReached) {
        setStatus("Waking StylePeek daemon...");
        try {
          const wakeTab = await chrome.tabs.create({ url: "stylepeek-daemon://start", active: false });
          for (let i = 0; i < 8; i++) {
            await new Promise((r) => setTimeout(r, 350));
            try {
              const h = await fetch("http://127.0.0.1:47821/health");
              if (h.ok) { daemonReached = true; break; }
            } catch {}
          }
          if (wakeTab?.id) chrome.tabs.remove(wakeTab.id).catch(() => {});
          if (daemonReached) {
            setStatus("Detecting stack & booting Live Server...");
            const { res, data } = await tryLaunch();
            if (res.ok && data?.ok && data?.url) {
              await chrome.tabs.create({ url: data.url });
              setStatus(`Live Server (${data.framework || "HTTP"}): ${data.url}`, "ok");
              return;
            }
            if (data?.error) {
              setStatus(`Live Server failed: ${data.error}`, "err");
              return;
            }
          }
        } catch {}
      }

      if (daemonReached) {
        setStatus("Live Server failed to start. Check project dependencies.", "err");
        return;
      }

      // Daemon still offline: copy PowerShell-safe daemon start command (never cmd.exe 'cd /d && python -m http.server')
      const runCmd = `node "C:\\Users\\yuze2\\Desktop\\StylePeek-by-Rence-master\\tools\\sp_local_daemon.mjs"`;
      try { await navigator.clipboard.writeText(runCmd); } catch {}
      setStatus("StylePeek daemon offline. Start command copied — paste in PowerShell, then click Live Server again!", "err");
    } catch (e) {
      setStatus(`Live server error: ${e.message || e}`, "err");
    }
  });

  /* ── Shared Page Code Collector (for .env Audit & SQL/GET/POST Schema Extractor) ── */
  async function collectPageCodeSources(tabId) {
    const [{ result } = {}] = await chrome.scripting.executeScript({
      target: { tabId },
      func: async () => {
        const sources = [{ label: location.href, code: document.documentElement.outerHTML }];
        const scripts = Array.from(document.querySelectorAll("script[src]"))
          .map((s) => s.src)
          .filter(Boolean)
          .slice(0, 20);
        for (const src of scripts) {
          try {
            const u = new URL(src, location.href);
            if (u.origin === location.origin || u.protocol === "file:") {
              const r = await fetch(u.href);
              if (r.ok) {
                const txt = await r.text();
                if (txt.length < 600000) sources.push({ label: u.pathname || u.href, code: txt });
              }
            }
          } catch {}
        }
        const forms = Array.from(document.querySelectorAll("form")).map((f) => ({
          method: (f.getAttribute("method") || "GET").toUpperCase(),
          action: f.getAttribute("action") || location.pathname,
          fields: Array.from(f.querySelectorAll("input[name], select[name], textarea[name]")).map((el) => el.getAttribute("name"))
        }));
        return { url: location.href, sources, forms };
      }
    });
    return result || { url: "", sources: [], forms: [] };
  }

  /* ── Export: Download .env & Secret Leak Audit (Render.com Ready) ── */
  document.getElementById("btnExportEnvFile")?.addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error("No active tab");
      setStatus("Scanning page & scripts for .env keys and env.js leaks...");
      const { url, sources } = await collectPageCodeSources(tab.id);

      const envKeys = new Set();
      const leakAlerts = [];
      const envJsFiles = [];
      const SECRET_PATTERNS = [
        { name: "Supabase Service/Anon JWT", re: /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]{20,}/g },
        { name: "AWS Access Key", re: /AKIA[0-9A-Z]{16}/g },
        { name: "OpenAI / Stripe Secret Key", re: /\b(sk-(?:live|proj|test)?-?[A-Za-z0-9_-]{20,})\b/g },
        { name: "Google / Firebase API Key", re: /AIza[0-9A-Za-z_-]{35}/g },
        { name: "Private Key Block", re: /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/g },
        { name: "Database Connection String", re: /(?:postgres|postgresql|mongodb\+srv|mysql):\/\/[^/\s]+:[^@\s]+@/gi }
      ];

      for (const { label, code } of sources) {
        if (/(^|\/)(env|config|secrets)\.m?js(\?|$)/i.test(label)) envJsFiles.push(label);
        const keyRe = /(?:process\.env\.|import\.meta\.env\.|window\.__ENV__\.)([A-Z][A-Z0-9_]{2,})/g;
        let km;
        while ((km = keyRe.exec(code)) !== null) envKeys.add(km[1]);
        const prefixRe = /\b((?:NEXT_PUBLIC|VITE|REACT_APP|SUPABASE|FIREBASE|ONESIGNAL|CLOUDFLARE|GEMINI|DATABASE|STRIPE)_[A-Z0-9_]{2,})\b/g;
        let pm;
        while ((pm = prefixRe.exec(code)) !== null) envKeys.add(pm[1]);

        for (const { name, re } of SECRET_PATTERNS) {
          const hits = code.match(re);
          if (hits && hits.length) {
            leakAlerts.push(`# [CRITICAL] ${name} found in ${label} (${hits.length} match${hits.length > 1 ? "es" : ""}) — move to server env!`);
          }
        }
      }

      const lines = [
        `# ============================================================================`,
        `# StylePeek Auto-Extracted .env Template & Security Audit`,
        `# Source: ${url}`,
        `# Generated: ${new Date().toISOString()}`,
        `# Copy these KEY=VALUE pairs into Render.com -> Service -> Environment`,
        `# ============================================================================`,
        ``
      ];

      if (envJsFiles.length) {
        lines.push(`# [WARN] Client-side env/config JS files loaded by this page:`);
        envJsFiles.forEach((f) => lines.push(`#   - ${f}`));
        lines.push(``);
      }

      if (leakAlerts.length) {
        lines.push(`# --- SECURITY VULNERABILITY ALERTS ---`);
        leakAlerts.forEach((a) => lines.push(a));
        lines.push(``);
      } else {
        lines.push(`# [OK] No hardcoded high-risk secret patterns detected in loaded client scripts.`);
        lines.push(``);
      }

      lines.push(`# --- DETECTED ENVIRONMENT VARIABLES ---`);
      if (envKeys.size > 0) {
        Array.from(envKeys).sort().forEach((k) => lines.push(`${k}=`));
      } else {
        lines.push(`# (No env variable references detected in client bundle; standard starter keys below)`);
        lines.push(`NEXT_PUBLIC_SUPABASE_URL=`);
        lines.push(`NEXT_PUBLIC_SUPABASE_ANON_KEY=`);
        lines.push(`SUPABASE_SERVICE_ROLE_KEY=`);
        lines.push(`FIREBASE_PROJECT_ID=`);
        lines.push(`ONESIGNAL_APP_ID=`);
        lines.push(`CLOUDFLARE_TURNSTILE_SITE_KEY=`);
        lines.push(`CLOUDFLARE_TURNSTILE_SECRET_KEY=`);
      }

      lines.push(``);
      lines.push(`# --- PRE-PUBLISH CLOUDFLARE SECURITY CHECKLIST ---`);
      lines.push(`# 1. Enable Cloudflare Turnstile anti-bot on login, signup, and public POST endpoints.`);
      lines.push(`# 2. Keep .env and google-services.json in .gitignore (never commit secrets).`);
      lines.push(`# 3. Enable Cloudflare WAF Managed Ruleset + Rate Limiting on /api/*.`);

      const slug = toFolderName(tab.url || "site");
      const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
      await downloadBlobOrDataUrl(blob, `${slug}.env`);
      setStatus(`Downloaded ${slug}.env (${envKeys.size} keys, ${leakAlerts.length} alerts)`, leakAlerts.length ? "err" : "ok");
    } catch (e) {
      setStatus(`.env export failed: ${e.message || e}`, "err");
    }
  });

  /* ── Export: Download SQL Schema & GET/POST Queries (.md) ── */
  document.getElementById("btnExportSqlMd")?.addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error("No active tab");
      setStatus("Extracting SQL tables, Supabase calls & GET/POST schemas...");
      const { url, sources, forms } = await collectPageCodeSources(tab.id);

      const tables = new Map(); // tableName -> Set(ops/cols)
      const boolColumns = []; // { table, col }
      const endpoints = new Map(); // "METHOD /path" -> { method, path, fields: Set }

      const addTable = (name, detail) => {
        if (!name || name.length > 64) return;
        if (!tables.has(name)) tables.set(name, new Set());
        if (detail) tables.get(name).add(detail);
      };
      const addEndpoint = (method, path, fields = []) => {
        const key = `${method.toUpperCase()} ${path}`;
        if (!endpoints.has(key)) endpoints.set(key, { method: method.toUpperCase(), path, fields: new Set() });
        fields.forEach((f) => f && endpoints.get(key).fields.add(f));
      };

      for (const f of forms) {
        addEndpoint(f.method, f.action, f.fields);
      }

      for (const { code } of sources) {
        // 1. SQL CREATE TABLE statements
        const createRe = /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:["`]?[\w]+["`]?\.)?["`]?([\w]+)["`]?\s*\(([\s\S]*?)\);/gi;
        let cm;
        while ((cm = createRe.exec(code)) !== null) {
          const tName = cm[1];
          addTable(tName, "DDL CREATE TABLE");
          for (const line of cm[2].split(/\r?\n/)) {
            const bm = /^\s*["`]?([\w]+)["`]?\s+(?:bool|boolean|tinyint\(1\))/i.exec(line);
            if (bm) boolColumns.push({ table: tName, col: bm[1] });
          }
        }

        // 2. Supabase .from('table').select/insert/update/upsert/delete + .rpc('fn') + PostgREST /rest/v1/<table>
        const sbRe = /\.from\(\s*['"`]([\w.-]+)['"`]\s*\)\s*\.\s*(select|insert|update|upsert|delete)\s*\(/gi;
        let sm;
        while ((sm = sbRe.exec(code)) !== null) {
          addTable(sm[1], `Supabase .${sm[2]}()`);
        }
        const rpcRe = /\.rpc\(\s*['"`]([\w.-]+)['"`]/gi;
        let rm;
        while ((rm = rpcRe.exec(code)) !== null) {
          addEndpoint("POST", `/rest/v1/rpc/${rm[1]}`, ["Supabase RPC"]);
        }
        const restRe = /\/rest\/v1\/([a-zA-Z_][\w-]{0,60})(?:\?([^'"`\s)]+))?/gi;
        let pgr;
        while ((pgr = restRe.exec(code)) !== null) {
          if (pgr[1] !== "rpc") addTable(pgr[1], "PostgREST /rest/v1");
        }
        // Detect boolean flags in Supabase .eq('col', true/false) or .update({ col: true/false })
        const sbBoolRe = /\.from\(\s*['"`]([\w.-]+)['"`]\s*\)[\s\S]{0,160}?(?:\.eq\(\s*['"`]([\w]+)['"`]\s*,\s*(?:true|false)|\{\s*['"`]?([\w]+)['"`]?\s*:\s*(?:true|false))/gi;
        let sbm;
        while ((sbm = sbBoolRe.exec(code)) !== null) {
          const col = sbm[2] || sbm[3];
          if (col && !boolColumns.some((b) => b.table === sbm[1] && b.col === col)) {
            boolColumns.push({ table: sbm[1], col });
          }
        }

        // 2b. Non-brittle Supabase PostgREST OpenAPI Introspection (if public supabase.co URL + anon key exist in page)
        const sbUrlMatch = /https:\/\/([a-z0-9-]+)\.supabase\.co/i.exec(code);
        const sbAnonMatch = /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.exec(code);
        if (sbUrlMatch && sbAnonMatch && !tables.has("__sp_openapi_checked")) {
          tables.set("__sp_openapi_checked", new Set());
          try {
            const oaRes = await fetch(`https://${sbUrlMatch[1]}.supabase.co/rest/v1/`, {
              headers: { apikey: sbAnonMatch[0], Authorization: `Bearer ${sbAnonMatch[0]}` }
            });
            if (oaRes.ok) {
              const oa = await oaRes.json();
              const defs = oa?.definitions || {};
              for (const [tbl, def] of Object.entries(defs)) {
                addTable(tbl, "Live Supabase OpenAPI");
                const props = def?.properties || {};
                for (const [colName, colDef] of Object.entries(props)) {
                  if (colDef?.type === "boolean" || colDef?.format === "boolean") {
                    if (!boolColumns.some((b) => b.table === tbl && b.col === colName)) {
                      boolColumns.push({ table: tbl, col: colName });
                    }
                  }
                }
              }
            }
          } catch {}
        }

        // 3. Raw SQL SELECT/INSERT/UPDATE/DELETE references
        const sqlOpRe = /\b(SELECT\s+[\w*,.\s]{1,40}\s+FROM|INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+["`]?([a-zA-Z_][\w]{1,40})["`]?/gi;
        let om;
        while ((om = sqlOpRe.exec(code)) !== null) {
          const op = om[1].split(/\s+/)[0].toUpperCase();
          addTable(om[2], `SQL ${op}`);
        }

        // 4. fetch('/api/...') & axios.get/post/put/delete(...)
        const fetchRe = /fetch\(\s*['"`]([^'"`\s]+)['"`](?:\s*,\s*\{([\s\S]{0,400}?)\})?/gi;
        let fm;
        while ((fm = fetchRe.exec(code)) !== null) {
          const ep = fm[1];
          const opts = fm[2] || "";
          const meth = /method\s*:\s*['"`](GET|POST|PUT|PATCH|DELETE)['"`]/i.exec(opts)?.[1] || "GET";
          const bodyKeys = [];
          const jsonKeyRe = /['"`]?([a-zA-Z_][\w]{1,32})['"`]?\s*:/g;
          let jk;
          while ((jk = jsonKeyRe.exec(opts)) !== null) {
            if (!/^(method|headers|body|credentials|mode|cache|signal|Content|Accept|Authorization)$/i.test(jk[1])) {
              bodyKeys.push(jk[1]);
            }
          }
          addEndpoint(meth, ep, bodyKeys);
        }

        const axiosRe = /axios\.(get|post|put|patch|delete)\(\s*['"`]([^'"`\s]+)['"`]/gi;
        let am;
        while ((am = axiosRe.exec(code)) !== null) {
          addEndpoint(am[1], am[2]);
        }
      }

      const md = [
        `# SQL Schema, GET/POST Endpoints & Admin Queries`,
        `> Auto-extracted from \`${url}\` on ${new Date().toISOString()}`,
        ``,
        `## 1. Detected GET / POST Endpoints & Payload Schemas`,
        ``
      ];

      if (endpoints.size > 0) {
        md.push(`| Method | Endpoint / Route | Detected Fields / Keys |`);
        md.push(`| :--- | :--- | :--- |`);
        for (const ep of endpoints.values()) {
          const fList = ep.fields.size ? Array.from(ep.fields).slice(0, 10).map((f) => `\`${f}\``).join(", ") : "—";
          md.push(`| **${ep.method}** | \`${ep.path}\` | ${fList} |`);
        }
      } else {
        md.push(`_No client-side \`fetch()\` / \`axios\` / HTML form endpoints detected on this page._`);
      }

      tables.delete("__sp_openapi_checked");
      md.push(``, `## 2. Detected Database Tables (SQL & Supabase)`, ``);
      if (tables.size > 0) {
        md.push(`| Table | Detected Operations |`);
        md.push(`| :--- | :--- |`);
        for (const [t, ops] of tables.entries()) {
          md.push(`| \`${t}\` | ${Array.from(ops).join(", ")} |`);
        }
      } else {
        md.push(`_No direct SQL or Supabase \`.from()\` table references found in client scripts._`);
      }

      md.push(``, `## 3. Commented Boolean Admin & Role Queries (SQL)`, ``, "```sql");
      if (boolColumns.length > 0) {
        for (const { table, col } of boolColumns) {
          md.push(`-- Enable ${col} on ${table}`);
          md.push(`UPDATE ${table} SET ${col} = TRUE WHERE email = 'user@example.com';`);
          md.push(`-- Disable ${col} on ${table}`);
          md.push(`UPDATE ${table} SET ${col} = FALSE WHERE email = 'user@example.com';`);
          md.push(`-- Toggle ${col} on ${table}`);
          md.push(`UPDATE ${table} SET ${col} = NOT COALESCE(${col}, FALSE) WHERE email = 'user@example.com';\n`);
        }
      } else {
        md.push(`-- Promote a user to admin`);
        md.push(`UPDATE profiles SET is_admin = TRUE WHERE email = 'admin@example.com';`);
        md.push(`-- Demote a user from admin`);
        md.push(`UPDATE profiles SET is_admin = FALSE WHERE email = 'admin@example.com';`);
        md.push(`-- List all active admins`);
        md.push(`SELECT id, email, is_admin FROM profiles WHERE is_admin = TRUE LIMIT 100;`);
      }
      md.push("```", ``);

      md.push(`## 4. Supabase -> Firebase Cloud Messaging (FCM) Phone Notification SQL`, ``, "```sql");
      md.push(`-- Create notification queue table for Android push notifications`);
      md.push(`CREATE TABLE IF NOT EXISTS app_notifications (`);
      md.push(`  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),`);
      md.push(`  user_id uuid NOT NULL,`);
      md.push(`  title text NOT NULL,`);
      md.push(`  body text NOT NULL,`);
      md.push(`  is_read boolean NOT NULL DEFAULT FALSE,`);
      md.push(`  is_sent boolean NOT NULL DEFAULT FALSE,`);
      md.push(`  created_at timestamptz NOT NULL DEFAULT now()`);
      md.push(`);`);
      md.push(``);
      md.push(`-- Queue a push notification to be dispatched to Firebase FCM`);
      md.push(`INSERT INTO app_notifications (user_id, title, body)`);
      md.push(`VALUES ('<TARGET_USER_UUID>', 'Update', 'Your account status was updated.');`);
      md.push(``);
      md.push(`-- Mark notifications as read`);
      md.push(`UPDATE app_notifications SET is_read = TRUE WHERE user_id = '<TARGET_USER_UUID>' AND is_read = FALSE;`);
      md.push("```");

      const slug = toFolderName(tab.url || "site");
      const blob = new Blob([md.join("\n")], { type: "text/markdown;charset=utf-8" });
      await downloadBlobOrDataUrl(blob, `${slug}-SQL-SCHEMA.md`);
      setStatus(`Downloaded ${slug}-SQL-SCHEMA.md (${tables.size} tables, ${endpoints.size} endpoints)`, "ok");
    } catch (e) {
      setStatus(`SQL export failed: ${e.message || e}`, "err");
    }
  });
});
