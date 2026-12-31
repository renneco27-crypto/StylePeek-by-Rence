#!/usr/bin/env node
/**
 * StylePeek — Zero-LLM One-Way Website JavaScript Obfuscator CLI
 * tools/obfuscate_site.mjs
 *
 * Uses the battle-tested open-source `javascript-obfuscator` (via `pnpm dlx`)
 * to apply one-way identifier mangling, string-array encoding, and optional
 * control-flow flattening to any website folder or single .js file, while
 * automatically stripping .map source maps. Zero LLM calls, 100% deterministic.
 *
 * Usage:
 *   node tools/obfuscate_site.mjs <input-file-or-dir> [output-dir] [--preset=balanced|max|fast] [--domain=example.com]
 */

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
if (!args.length || args.includes("--help") || args.includes("-h")) {
  console.log(`
StylePeek Zero-LLM Website Obfuscator (powered by javascript-obfuscator)

Usage:
  node tools/obfuscate_site.mjs <input-dir-or-file> [output-dir] [options]

Options:
  --preset=fast       Identifier mangling + compact only (lowest runtime overhead)
  --preset=balanced   Mangling + string-array base64 encoding + self-defending (default)
  --preset=max        Balanced + control-flow flattening + dead-code injection (hardest to reverse)
  --domain=host.com   Optional domain-lock (comma-separated allowed hostnames)
  --keep-maps         Keep .map files (by default, .map source maps are stripped)
`);
  process.exit(0);
}

const positional = args.filter((a) => !a.startsWith("--"));
const flags = Object.fromEntries(
  args
    .filter((a) => a.startsWith("--"))
    .map((a) => {
      const [k, ...rest] = a.slice(2).split("=");
      return [k, rest.length ? rest.join("=") : true];
    })
);

const inputPath = path.resolve(positional[0]);
if (!fs.existsSync(inputPath)) {
  console.error(`[Error] Input path not found: ${inputPath}`);
  process.exit(1);
}

const isDir = fs.statSync(inputPath).isDirectory();
const outputPath = positional[1]
  ? path.resolve(positional[1])
  : isDir
    ? `${inputPath}-obfuscated`
    : inputPath.replace(/(\.[^.]+)$/, ".obf$1");

const preset = String(flags.preset || "balanced").toLowerCase();
const domainLock = typeof flags.domain === "string" ? flags.domain.trim() : "";
const keepMaps = Boolean(flags["keep-maps"]);

const presetArgs = {
  fast: [
    "--compact", "true",
    "--identifier-names-generator", "mangled",
    "--rename-globals", "false",
    "--string-array", "false",
    "--control-flow-flattening", "false"
  ],
  balanced: [
    "--compact", "true",
    "--identifier-names-generator", "hexadecimal",
    "--string-array", "true",
    "--string-array-encoding", "base64",
    "--string-array-rotate", "true",
    "--string-array-shuffle", "true",
    "--string-array-threshold", "0.75",
    "--self-defending", "true",
    "--disable-console-output", "false",
    "--control-flow-flattening", "false"
  ],
  max: [
    "--compact", "true",
    "--identifier-names-generator", "hexadecimal",
    "--string-array", "true",
    "--string-array-encoding", "rc4",
    "--string-array-rotate", "true",
    "--string-array-shuffle", "true",
    "--string-array-threshold", "0.85",
    "--split-strings", "true",
    "--split-strings-chunk-length", "8",
    "--control-flow-flattening", "true",
    "--control-flow-flattening-threshold", "0.65",
    "--dead-code-injection", "true",
    "--dead-code-injection-threshold", "0.25",
    "--self-defending", "true"
  ]
};

const selectedArgs = presetArgs[preset] || presetArgs.balanced;
if (domainLock) {
  selectedArgs.push("--domain-lock", domainLock);
}

// Copy non-JS assets when input is a directory so output is a complete deployable site
function copyDirSync(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      copyDirSync(s, d);
    } else {
      if (!keepMaps && entry.name.endsWith(".map")) continue;
      fs.copyFileSync(s, d);
    }
  }
}

function collectJsFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      collectJsFiles(full, out);
    } else if (/\.(js|mjs)$/i.test(entry.name) && !/\.min\.js$/i.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

console.log(`[StylePeek Obfuscator] Preset: ${preset} | Source: ${inputPath}`);

const isWin = process.platform === "win32";
const pnpmCmd = isWin ? "pnpm.cmd" : "pnpm";

if (isDir) {
  copyDirSync(inputPath, outputPath);
  const jsFiles = collectJsFiles(outputPath);
  console.log(`[StylePeek Obfuscator] Found ${jsFiles.length} JS file(s) to obfuscate in ${outputPath}`);

  for (const file of jsFiles) {
    const rel = path.relative(outputPath, file);
    process.stdout.write(`  -> Obfuscating ${rel}... `);
    const res = spawnSync(
      pnpmCmd,
      ["dlx", "javascript-obfuscator", file, "--output", file, ...selectedArgs],
      { stdio: "pipe", encoding: "utf8", shell: isWin }
    );
    if (res.status !== 0) {
      console.log("FAILED");
      console.error(res.stderr || res.stdout);
      process.exit(res.status || 1);
    }
    console.log("OK");
  }
  console.log(`\n[Done] One-way obfuscated site written to: ${outputPath} (source maps stripped)`);
} else {
  const res = spawnSync(
    pnpmCmd,
    ["dlx", "javascript-obfuscator", inputPath, "--output", outputPath, ...selectedArgs],
    { stdio: "inherit", shell: isWin }
  );
  if (res.status !== 0) process.exit(res.status || 1);
  console.log(`\n[Done] One-way obfuscated file written to: ${outputPath}`);
}
