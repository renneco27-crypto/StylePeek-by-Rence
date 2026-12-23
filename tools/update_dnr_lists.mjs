/**
 * StylePeek Studio — Official EasyList + EasyPrivacy + Peter Lowe MV3 DNR Compiler
 * tools/update_dnr_lists.mjs
 *
 * Fetches real, community-maintained upstream filter lists and compiles pure C++
 * Chrome Manifest V3 declarativeNetRequest static rulesets (ZERO prototype monkey-patching).
 *
 * Usage: node tools/update_dnr_lists.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RULES_DIR = path.resolve(__dirname, "..", "rules");

const SOURCES = {
  ads: [
    // High-signal curated ad/tracker server lists FIRST (Peter Lowe + uBlock Origin uAssets + AdGuard Base + EasyList)
    "https://pgl.yoyo.org/adservers/serverlist.php?hostformat=hosts&showintro=0&mimetype=plaintext",
    "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/filters.txt",
    "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/badware.txt",
    "https://filters.adtidy.org/extension/ublock/filters/2.txt",
    "https://easylist.to/easylist/easylist.txt"
  ],
  privacy: [
    "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/privacy.txt",
    "https://filters.adtidy.org/extension/ublock/filters/3.txt",
    "https://easylist.to/easylist/easyprivacy.txt"
  ]
};

const ALL_SUB_TYPES = ["sub_frame", "script", "image", "object", "xmlhttprequest", "ping", "media", "other"];
const MAX_RULES_PER_SET = 14900; // 29,800 total (fits cleanly under Chrome MV3 30,000 guaranteed static rule floor)

// High-priority dedicated ad & tracker networks (always included first, without domainType:"thirdParty"
// so Chromium MV3 DNR also blocks blob: Web Worker fetches — fixes w3c/webextensions#737!)
const PRIORITY_AD_HOSTS = [
  "doubleclick.net", "googlesyndication.com", "googleadservices.com", "imasdk.googleapis.com",
  "adservice.google.com", "fundingchoicesmessages.google.com", "adeventtracker.appspot.com",
  "afs.googlesyndication.com", "pagead2.googlesyndication.com", "tpc.googlesyndication.com",
  "steadfastsystem.com", "getadmiral.com", "bannersnack.com", "cdn.bannersnack.com",
  "adnxs.com", "amazon-adsystem.com", "criteo.com", "criteo.net", "outbrain.com", "taboola.com",
  "rubiconproject.com", "pubmatic.com", "openx.net", "casalemedia.com", "adsrvr.org", "media.net",
  "smartadserver.com", "teads.tv", "spotxchange.com", "mgid.com", "revcontent.com", "adform.net",
  "bidswitch.net", "sharethrough.com", "triplelift.com", "33across.com", "advertising.com",
  "ads-twitter.com", "ads.linkedin.com", "ads.tiktok.com", "ads.pinterest.com", "ads.reddit.com",
  "popads.net", "popcash.net", "propellerads.com", "adsterra.com", "highperformanceformat.com",
  "effectivegatecpm.com", "clickadu.com", "hilltopads.net", "exoclick.com", "exosrv.com",
  "adcash.com", "acscdn.com", "juicyads.com", "trafficjunky.net", "onclickmax.com", "monetag.com"
];

const PRIORITY_TRACKER_HOSTS = [
  "google-analytics.com", "googletagmanager.com", "analytics.google.com", "connect.facebook.net",
  "px.ads.linkedin.com", "snap.licdn.com", "analytics.twitter.com", "analytics.tiktok.com",
  "ct.pinterest.com", "sc-static.net", "bat.bing.com", "clarity.ms", "hotjar.com", "fullstory.com",
  "mouseflow.com", "logrocket.com", "smartlook.com", "crazyegg.com", "mixpanel.com", "segment.io",
  "segment.com", "amplitude.com", "posthog.com", "plausible.io", "heapanalytics.com",
  "fingerprintjs.com", "fpjs.io", "openfpcdn.io", "scorecardresearch.com", "quantserve.com",
  "awin1.com", "shareasale.com", "anrdoezrs.net", "skimresources.com", "viglink.com", "adroll.com",
  "newrelic.com", "nr-data.net", "cloudflareinsights.com"
];

const FIRST_PARTY_PROTECTED_HOSTS = new Set([
  "youtube.com", "youtu.be", "google.com", "reddit.com", "facebook.com", "instagram.com",
  "twitter.com", "x.com", "tiktok.com", "linkedin.com", "github.com", "amazon.com",
  "vimeo.com", "twitch.tv", "spotify.com", "discord.com", "pinterest.com", "netflix.com",
  "cloudflare.com", "microsoft.com", "apple.com", "whatsapp.com", "messenger.com", "threads.net",
  "msn.com", "bing.com", "live.com", "outlook.com", "office.com", "yahoo.com", "duckduckgo.com",
  "wikipedia.org", "stackoverflow.com", "gitlab.com", "vercel.com", "netlify.com", "supabase.com",
  "riotgames.com", "leagueoflegends.com", "chess.com", "lichess.org", "zhihu.com", "cnn.com",
  "bbc.com", "nytimes.com", "ebay.com", "paypal.com", "stripe.com", "shopify.com", "notion.so",
  "figma.com", "canva.com"
]);

const DEDICATED_TRACKER_SUBDOMAIN_RE = /^(?:ads?|adservice|adserver|analytics?|beacon|collect|events?|log|logs|metrics?|pixel|rum|stats?|tag|telemetry|track|tracker|tracking|vortex|zmetrics)\./i;

const ABP_TYPE_TO_DNR = {
  script: "script",
  image: "image",
  subdocument: "sub_frame",
  xmlhttprequest: "xmlhttprequest",
  xhr: "xmlhttprequest",
  ping: "ping",
  beacon: "ping",
  media: "media",
  object: "object",
  other: "other",
  stylesheet: "stylesheet",
  font: "font",
  websocket: "websocket"
};

async function fetchText(url) {
  const res = await fetch(url, { headers: { "User-Agent": "StylePeek-DNR-Compiler/1.0" } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return await res.text();
}

function mergeDomainRule(map, host, { thirdParty, resourceTypes }) {
  const prev = map.get(host);
  if (!prev) {
    map.set(host, {
      thirdParty: Boolean(thirdParty),
      resourceTypes: resourceTypes ? Array.from(new Set(resourceTypes)) : null
    });
    return;
  }
  // Keep the safer (more restrictive) scope when merging duplicate host entries
  prev.thirdParty = prev.thirdParty && Boolean(thirdParty);
  if (prev.resourceTypes && resourceTypes) {
    prev.resourceTypes = Array.from(new Set([...prev.resourceTypes, ...resourceTypes]));
  } else if (!prev.resourceTypes && resourceTypes) {
    // Preserve narrower type scope if a later rule was type-restricted
    prev.resourceTypes = Array.from(new Set(resourceTypes));
  }
}

function parseDomainsFromFilterList(text, isHostsFormat = false, defaultThirdPartyForRoots = false) {
  const entries = new Map();
  const domainRe = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("!") || line.startsWith("#") || line.startsWith("[") || line.startsWith("@@")) continue;

    if (isHostsFormat) {
      const parts = line.split(/\s+/);
      const host = (parts.length >= 2 ? parts[1] : parts[0]).toLowerCase();
      if (domainRe.test(host) && host !== "localhost" && !FIRST_PARTY_PROTECTED_HOSTS.has(host)) {
        const isApex = host.split(".").length <= 2;
        mergeDomainRule(entries, host, { thirdParty: defaultThirdPartyForRoots && isApex, resourceTypes: null });
      }
      continue;
    }

    // Parse standard ABP/uBO domain rules: ||example.com^ or ||example.com^$third-party,script
    const m = /^\|\|([a-z0-9.-]+)\^(?:\$([a-z0-9,=~_-]+))?$/i.exec(line);
    if (!m) continue;
    const host = m[1].toLowerCase();
    const rawOpts = (m[2] || "").toLowerCase();
    const opts = rawOpts ? rawOpts.split(",").filter(Boolean) : [];

    // Skip complex/unsupported or modifier-only rules so we never over-block first-party sites
    if (opts.some((o) =>
      o.startsWith("domain=") || o.startsWith("from=") || o.startsWith("to=") ||
      o.startsWith("csp=") || o.startsWith("redirect") || o.startsWith("removeparam") ||
      o.startsWith("header=") || o.startsWith("permissions=") || o.startsWith("replace=") ||
      o.startsWith("~") || o === "popup" || o === "popunder" || o === "elemhide" ||
      o === "generichide" || o === "genericblock" || o === "badfilter" || o === "document" ||
      o === "doc" || o === "all" || o === "first-party" || o === "1p" || o === "strict1p"
    )) continue;

    if (!domainRe.test(host) || FIRST_PARTY_PROTECTED_HOSTS.has(host)) continue;

    const explicitThirdParty = opts.includes("third-party") || opts.includes("3p") || opts.includes("strict3p");
    const explicitTypes = [];
    for (const o of opts) {
      if (ABP_TYPE_TO_DNR[o]) explicitTypes.push(ABP_TYPE_TO_DNR[o]);
    }
    const isApex = host.split(".").length <= 2;
    const isDedicatedTrackerSub = DEDICATED_TRACKER_SUBDOMAIN_RE.test(host);
    // CRITICAL: Never turn a root domain (e.g. msn.com, zhihu.com) into a first-party full-site blocker!
    const thirdParty = explicitThirdParty || (defaultThirdPartyForRoots && !isDedicatedTrackerSub) || (isApex && !isDedicatedTrackerSub);

    mergeDomainRule(entries, host, {
      thirdParty,
      resourceTypes: explicitTypes.length > 0 ? explicitTypes : null
    });
  }
  return entries;
}

function parseGenericPathRules(text, outSet) {
  for (const rawLine of text.split(/\r?\n/)) {
    const l = rawLine.trim();
    if (!l || l.startsWith("!") || l.startsWith("[") || l.startsWith("@@") || l.includes("##") || l.includes("#@#")) continue;
    if (l.startsWith("||") || l.startsWith("/^")) continue;
    if (l.includes("$domain=") || l.includes("third-party") || l.includes("elemhide") || l.includes("popup") || l.includes("csp=")) continue;
    const clean = l.split("$")[0];
    if (clean.length < 6 || clean.length > 48) continue;
    if (/^[a-z0-9._/*^-]+$/i.test(clean) && /(ad[_-]?banner|ads_banner|advertising|adserver|admanager|adanalytics|adscript|\/banners\/|\/ads\/|\/pagead|sponsor|preroll|vast\.xml)/i.test(clean)) {
      const uf = clean.startsWith("*") ? clean : `*${clean}`;
      outSet.add(uf);
    }
  }
}

// Automatically extract generic CSS cosmetic hiding selectors (##.class / ###id / ##[attr]) from upstream EasyList/uAssets
function parseGenericCosmeticSelectors(text, outSet) {
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith("##")) continue;
    const sel = line.slice(2).trim();
    // Skip uBO procedural/extended selectors (:has-text, :upward, +js, etc.)
    if (!sel || sel.length > 90 || /[:()]/.test(sel) && !/^\[[^\]]+\]$/.test(sel)) {
      if (/:(has-text|xpath|upward|matches-css|matches-path|style|remove|watch-attr)|\+js\(/i.test(sel)) continue;
    }
    if (/^[.#\[]/.test(sel) && !/[,{}]/.test(sel) && !/script|style|head|body|html/i.test(sel)) {
      outSet.add(sel);
    }
  }
}

async function buildRulesets() {
  fs.mkdirSync(RULES_DIR, { recursive: true });

  // 1. Compile Priority Ad Networks + Peter Lowe + EasyList Ads ruleset + Upstream Cosmetic CSS + Generic Path Rules
  const adDomains = new Map();
  for (const h of PRIORITY_AD_HOSTS) {
    adDomains.set(h, { thirdParty: false, resourceTypes: null });
  }
  const genericSelectors = new Set();
  const genericPaths = new Set();
  for (const url of SOURCES.ads) {
    try {
      const txt = await fetchText(url);
      const isHosts = url.includes("hostformat=hosts");
      const parsed = parseDomainsFromFilterList(txt, isHosts, false);
      for (const [d, cfg] of parsed.entries()) {
        if (!adDomains.has(d)) adDomains.set(d, cfg);
      }
      if (!isHosts) {
        parseGenericCosmeticSelectors(txt, genericSelectors);
        parseGenericPathRules(txt, genericPaths);
      }
      console.log(`[DNR] Loaded ${url} -> total ad domains: ${adDomains.size}, cosmetic: ${genericSelectors.size}, paths: ${genericPaths.size}`);
    } catch (err) {
      console.warn(`[DNR] Failed ${url}: ${err.message}`);
    }
  }

  // Write compiled generic cosmetic CSS from upstream EasyList + uAssets (capped at top 2,500 safe selectors)
  const safeSelectors = Array.from(genericSelectors).slice(0, 2500);
  if (safeSelectors.length > 0) {
    const cssPath = path.resolve(__dirname, "..", "css", "sp_cosmetic_upstream.css");
    fs.mkdirSync(path.dirname(cssPath), { recursive: true });
    const cssBody = `/* Auto-compiled from upstream EasyList + uBlock Origin uAssets (${safeSelectors.length} generic selectors) */\n` +
      `html:not([data-sp-ad-stealth="1"]) :is(\n` +
      safeSelectors.join(",\n") +
      `\n):not([data-sp-protected-video="1"]):not(:has(video[data-sp-protected-video="1"])) {\n  display: none !important;\n  visibility: hidden !important;\n  height: 0 !important;\n  min-height: 0 !important;\n  width: 0 !important;\n  overflow: hidden !important;\n  pointer-events: none !important;\n}\n`;
    fs.writeFileSync(cssPath, cssBody, "utf8");
    console.log(`[COSMETIC] Wrote css/sp_cosmetic_upstream.css (${safeSelectors.length} selectors)`);
  }

  // Known pop-under / main_frame redirector domains
  const popunderHosts = new Set([
    "popads.net", "popcash.net", "propellerads.com", "adsterra.com",
    "highperformanceformat.com", "effectivegatecpm.com", "clickadu.com",
    "hilltopads.net", "exoclick.com", "exosrv.com", "adcash.com",
    "acscdn.com", "juicyads.com", "trafficjunky.net", "onclickmax.com", "monetag.com"
  ]);

  const adRules = [
    // Brave-style Google Ads & YouTube Ads first-party/path blocking (C++ DNR, zero JS overhead)
    { id: 1, priority: 3, action: { type: "block" }, condition: { urlFilter: "||adservice.google.", resourceTypes: ALL_SUB_TYPES } },
    { id: 2, priority: 3, action: { type: "block" }, condition: { urlFilter: "||google.com/pagead/", resourceTypes: ALL_SUB_TYPES } },
    { id: 3, priority: 3, action: { type: "block" }, condition: { urlFilter: "||google.com/aclk", resourceTypes: ["main_frame", ...ALL_SUB_TYPES] } },
    { id: 4, priority: 3, action: { type: "block" }, condition: { urlFilter: "||google.com/ads/", resourceTypes: ALL_SUB_TYPES } },
    { id: 5, priority: 3, action: { type: "block" }, condition: { urlFilter: "||youtube.com/pagead/", resourceTypes: ALL_SUB_TYPES } },
    { id: 6, priority: 3, action: { type: "block" }, condition: { urlFilter: "||youtube.com/api/stats/ads", resourceTypes: ALL_SUB_TYPES } },
    { id: 7, priority: 3, action: { type: "block" }, condition: { urlFilter: "||youtube.com/ptracking", resourceTypes: ALL_SUB_TYPES } },
    { id: 8, priority: 3, action: { type: "block" }, condition: { urlFilter: "||youtube.com/get_midroll_info", resourceTypes: ALL_SUB_TYPES } },
    { id: 9, priority: 3, action: { type: "block" }, condition: { urlFilter: "||youtubei.googleapis.com/youtubei/v1/player/ad_break", resourceTypes: ALL_SUB_TYPES } },
    { id: 10, priority: 3, action: { type: "block" }, condition: { urlFilter: "*/wp-content/plugins/interstitial-ads/*", resourceTypes: ALL_SUB_TYPES } },
    // Universal anti-adblock / rotating-DGA ad-delivery path patterns (domain-agnostic)
    { id: 11, priority: 3, action: { type: "block" }, condition: { urlFilter: "*/adx/get/*", resourceTypes: ALL_SUB_TYPES } },
    { id: 12, priority: 3, action: { type: "block" }, condition: { urlFilter: "||adsco.re^", resourceTypes: ALL_SUB_TYPES } },
    { id: 13, priority: 3, action: { type: "block" }, condition: { urlFilter: "||antiadblocksystems.com^", resourceTypes: ALL_SUB_TYPES } },
    { id: 14, priority: 3, action: { type: "block" }, condition: { urlFilter: "||bncloudfl.com^", resourceTypes: ALL_SUB_TYPES } },
    { id: 15, priority: 3, action: { type: "block" }, condition: { urlFilter: "||pncloudfl.com^", resourceTypes: ALL_SUB_TYPES } },
    { id: 16, priority: 3, action: { type: "block" }, condition: { urlFilter: "*/chicken.gif*", resourceTypes: ["image", "xmlhttprequest", "other"] } },
    { id: 17, priority: 3, action: { type: "block" }, condition: { urlFilter: "*/whob.gif*", resourceTypes: ["image", "xmlhttprequest", "other"] } }
  ];
  let nextId = 25;
  for (const uf of Array.from(genericPaths).slice(0, 1200)) {
    if (adRules.length >= MAX_RULES_PER_SET) break;
    adRules.push({
      id: nextId++,
      priority: 2,
      action: { type: "block" },
      condition: {
        urlFilter: uf,
        resourceTypes: ["script", "image", "object", "sub_frame", "xmlhttprequest", "other"]
      }
    });
  }
  for (const [host, cfg] of adDomains.entries()) {
    if (adRules.length >= MAX_RULES_PER_SET) break;
    const isPop = popunderHosts.has(host);
    const rTypes = isPop
      ? ["main_frame", ...ALL_SUB_TYPES]
      : (cfg.resourceTypes && cfg.resourceTypes.length > 0 ? cfg.resourceTypes : ALL_SUB_TYPES);
    const condition = {
      urlFilter: `||${host}^`,
      resourceTypes: rTypes
    };
    if (cfg.thirdParty && !isPop) {
      condition.domainType = "thirdParty";
    }
    adRules.push({
      id: nextId++,
      priority: 2,
      action: { type: "block" },
      condition
    });
  }

  fs.writeFileSync(path.join(RULES_DIR, "ad_redirect_rules.json"), JSON.stringify(adRules));
  console.log(`[DNR] Wrote rules/ad_redirect_rules.json (${adRules.length} rules)`);

  // 2. Compile Priority Trackers + EasyPrivacy Trackers + Sec-GPC/DNT Headers + Tracking Query-Param Stripper
  const trackerDomains = new Map();
  for (const h of PRIORITY_TRACKER_HOSTS) {
    if (!adDomains.has(h)) trackerDomains.set(h, { thirdParty: false, resourceTypes: null });
  }
  for (const url of SOURCES.privacy) {
    try {
      const txt = await fetchText(url);
      const parsed = parseDomainsFromFilterList(txt, false, true);
      for (const [d, cfg] of parsed.entries()) {
        if (!adDomains.has(d) && !trackerDomains.has(d)) trackerDomains.set(d, cfg);
      }
      console.log(`[DNR] Loaded ${url} -> total unique tracker domains: ${trackerDomains.size}`);
    } catch (err) {
      console.warn(`[DNR] Failed ${url}: ${err.message}`);
    }
  }

  const privacyRules = [
    {
      id: 1,
      priority: 1,
      action: {
        type: "modifyHeaders",
        requestHeaders: [
          { header: "Sec-GPC", operation: "set", value: "1" },
          { header: "DNT", operation: "set", value: "1" }
        ]
      },
      condition: {
        urlFilter: "|http",
        resourceTypes: ["main_frame", "sub_frame", "xmlhttprequest", "script", "image", "ping", "other"]
      }
    },
    {
      id: 2,
      priority: 1,
      action: {
        type: "redirect",
        redirect: {
          transform: {
            queryTransform: {
              removeParams: [
                "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "utm_id",
                "fbclid", "gclid", "dclid", "gbraid", "wbraid", "gad_source", "gad_campaignid",
                "srsltid", "msclkid", "twclid", "ttclid",
                "mc_cid", "mc_eid", "igshid", "yclid", "_ga", "_gl", "ref_src", "trk", "click_id"
              ]
            }
          }
        }
      },
      condition: {
        urlFilter: "|http",
        resourceTypes: ["main_frame", "sub_frame", "xmlhttprequest", "image", "ping", "other"]
      }
    },
    // Universal EasyPrivacy path filters for self-hosted analytics/pixels
    { id: 3, priority: 2, action: { type: "block" }, condition: { urlFilter: "||facebook.com/tr", resourceTypes: ALL_SUB_TYPES } },
    { id: 4, priority: 2, action: { type: "block" }, condition: { urlFilter: "||s.pinimg.com/ct/", resourceTypes: ALL_SUB_TYPES } },
    { id: 5, priority: 2, action: { type: "block" }, condition: { urlFilter: "||redditstatic.com/ads/", resourceTypes: ALL_SUB_TYPES } },
    { id: 6, priority: 2, action: { type: "block" }, condition: { urlFilter: "*/matomo.js*", resourceTypes: ALL_SUB_TYPES } },
    { id: 7, priority: 2, action: { type: "block" }, condition: { urlFilter: "*/piwik.js*", resourceTypes: ALL_SUB_TYPES } },
    { id: 8, priority: 2, action: { type: "block" }, condition: { urlFilter: "*/matomo.php*", resourceTypes: ALL_SUB_TYPES } },
    // Official EasyPrivacy *$ping,third-party rule: blocks ALL third-party background tracking beacons natively in C++!
    { id: 9, priority: 2, action: { type: "block" }, condition: { domainType: "thirdParty", resourceTypes: ["ping"] } },
    // Brave-style native engine header policy: disables Google Privacy Sandbox (Topics, FLEDGE/Protected Audience, Attribution Reporting)
    {
      id: 10,
      priority: 1,
      action: {
        type: "modifyHeaders",
        responseHeaders: [
          {
            header: "Permissions-Policy",
            operation: "set",
            value: "browsing-topics=(), run-ad-auction=(), join-ad-interest-group=(), attribution-reporting=()"
          }
        ]
      },
      condition: {
        urlFilter: "|http",
        resourceTypes: ["main_frame", "sub_frame"]
      }
    }
  ];

  let pId = 20;
  for (const [host, cfg] of trackerDomains.entries()) {
    if (privacyRules.length >= MAX_RULES_PER_SET) break;
    const condition = {
      urlFilter: `||${host}^`,
      resourceTypes: cfg.resourceTypes && cfg.resourceTypes.length > 0 ? cfg.resourceTypes : ALL_SUB_TYPES
    };
    if (cfg.thirdParty) {
      condition.domainType = "thirdParty";
    }
    privacyRules.push({
      id: pId++,
      priority: 2,
      action: { type: "block" },
      condition
    });
  }

  fs.writeFileSync(path.join(RULES_DIR, "privacy_tracker_rules.json"), JSON.stringify(privacyRules));
  console.log(`[DNR] Wrote rules/privacy_tracker_rules.json (${privacyRules.length} rules)`);
}

buildRulesets().catch((err) => {
  console.error(err);
  process.exit(1);
});
