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
    "https://easylist.to/easylist/easylist.txt",
    "https://pgl.yoyo.org/adservers/serverlist.php?hostformat=hosts&showintro=0&mimetype=plaintext"
  ],
  privacy: [
    "https://easylist.to/easylist/easyprivacy.txt"
  ]
};

const ALL_SUB_TYPES = ["sub_frame", "script", "image", "xmlhttprequest", "ping", "media", "other"];
const MAX_RULES_PER_SET = 12000;

async function fetchText(url) {
  const res = await fetch(url, { headers: { "User-Agent": "StylePeek-DNR-Compiler/1.0" } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return await res.text();
}

function parseDomainsFromFilterList(text, isHostsFormat = false) {
  const domains = new Set();
  const domainRe = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("!") || line.startsWith("#") || line.startsWith("[") || line.startsWith("@@")) continue;

    if (isHostsFormat) {
      const parts = line.split(/\s+/);
      const host = (parts.length >= 2 ? parts[1] : parts[0]).toLowerCase();
      if (domainRe.test(host) && host !== "localhost") domains.add(host);
      continue;
    }

    // Parse standard ABP/uBO domain rules: ||example.com^ or ||example.com^$third-party
    const m = /^\|\|([a-z0-9.-]+)\^(?:\$([a-z0-9,=~_-]+))?$/i.exec(line);
    if (!m) continue;
    const host = m[1].toLowerCase();
    const opts = (m[2] || "").toLowerCase();
    // Skip rules with complex domain= exceptions or document/elemhide flags
    if (opts.includes("domain=") || opts.includes("popup") || opts.includes("elemhide") || opts.includes("csp=")) continue;
    if (!domainRe.test(host)) continue;
    domains.add(host);
  }
  return Array.from(domains);
}

async function buildRulesets() {
  fs.mkdirSync(RULES_DIR, { recursive: true });

  // 1. Compile EasyList + Peter Lowe Ads ruleset
  const adDomains = new Set();
  for (const url of SOURCES.ads) {
    try {
      const txt = await fetchText(url);
      const isHosts = url.includes("hostformat=hosts");
      for (const d of parseDomainsFromFilterList(txt, isHosts)) adDomains.add(d);
      console.log(`[DNR] Loaded ${url} -> total ad domains: ${adDomains.size}`);
    } catch (err) {
      console.warn(`[DNR] Failed ${url}: ${err.message}`);
    }
  }

  // Prioritize known pop-under / main_frame redirector domains first
  const popunderHosts = new Set([
    "popads.net", "popcash.net", "propellerads.com", "adsterra.com",
    "highperformanceformat.com", "effectivegatecpm.com", "clickadu.com",
    "hilltopads.net", "exoclick.com", "exosrv.com", "adcash.com",
    "acscdn.com", "juicyads.com", "trafficjunky.net", "onclickmax.com", "monetag.com"
  ]);
  for (const p of popunderHosts) adDomains.add(p);

  const adRules = [];
  let nextId = 1;
  for (const host of adDomains) {
    if (adRules.length >= MAX_RULES_PER_SET) break;
    const isPop = popunderHosts.has(host);
    adRules.push({
      id: nextId++,
      priority: 2,
      action: { type: "block" },
      condition: {
        urlFilter: `||${host}^`,
        domainType: isPop ? undefined : "thirdParty",
        resourceTypes: isPop ? ["main_frame", ...ALL_SUB_TYPES] : ALL_SUB_TYPES
      }
    });
  }
  // Clean undefined keys
  adRules.forEach((r) => { if (!r.condition.domainType) delete r.condition.domainType; });

  fs.writeFileSync(path.join(RULES_DIR, "ad_redirect_rules.json"), JSON.stringify(adRules));
  console.log(`[DNR] Wrote rules/ad_redirect_rules.json (${adRules.length} rules)`);

  // 2. Compile EasyPrivacy Trackers + Sec-GPC/DNT Headers + Tracking Query-Param Stripper
  const trackerDomains = new Set();
  for (const url of SOURCES.privacy) {
    try {
      const txt = await fetchText(url);
      for (const d of parseDomainsFromFilterList(txt, false)) {
        if (!adDomains.has(d)) trackerDomains.add(d);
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
                "fbclid", "gclid", "dclid", "gbraid", "wbraid", "msclkid", "twclid", "ttclid",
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
    { id: 8, priority: 2, action: { type: "block" }, condition: { urlFilter: "*/matomo.php*", resourceTypes: ALL_SUB_TYPES } }
  ];

  let pId = 10;
  for (const host of trackerDomains) {
    if (privacyRules.length >= MAX_RULES_PER_SET) break;
    privacyRules.push({
      id: pId++,
      priority: 2,
      action: { type: "block" },
      condition: {
        urlFilter: `||${host}^`,
        domainType: "thirdParty",
        resourceTypes: ALL_SUB_TYPES
      }
    });
  }

  fs.writeFileSync(path.join(RULES_DIR, "privacy_tracker_rules.json"), JSON.stringify(privacyRules));
  console.log(`[DNR] Wrote rules/privacy_tracker_rules.json (${privacyRules.length} rules)`);
}

buildRulesets().catch((err) => {
  console.error(err);
  process.exit(1);
});
