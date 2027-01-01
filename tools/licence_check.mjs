#!/usr/bin/env node
// Licence gate (reports/Open source repos for FinCom.md, licence section): no GPL, AGPL, LGPL, SSPL, BSL or
// non-commercial code in what FinCom hands out (browser app, phone app, Windows bridge), and none of the
// "must publish / may not sell" kinds on the servers either. Fails (exit 1) on anything not allowed and not reviewed.
//
//   node tools/licence_check.mjs                 all parts below
//   node tools/licence_check.mjs npm vendored    only these parts (npm and vendored need no network)
//   node tools/licence_check.mjs npm --notices app/public/open-source-notices.txt   also write the notices file
//
// Parts:
//   npm       app/package-lock.json. Shipped packages (not dev-only) must carry a SHIPPED licence; dev-only ones (vite,
//             icon makers) must not carry a SERVER_FORBIDDEN one. Needs no node_modules (--notices does).
//   vendored  every script/wasm under assets/ and app/public/ must be listed in VENDORED with its licence.
//   deno      npm:/jsr: imports of the edge functions (server/), licence looked up on registry.npmjs.org.
//   python    packages pip-installed by server/**/*.sh|*.in and server/**/requirements*.txt, looked up on pypi.org.
//   go        bridge-go with google/go-licenses, for Linux and Windows builds (restricted, reciprocal,
//             forbidden or unknown licences fail).
//
// To let a package through after a person has read its licence: add it to EXCEPTIONS with the exact licence
// string it carries now (a later relicence then fails again) and why it is fine.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// permissive: keep the notice, never any duty to publish FinCom's code
const SHIPPED = new Set(["MIT", "MIT-0", "ISC", "BSD-2-Clause", "BSD-3-Clause", "0BSD", "Apache-2.0", "BlueOak-1.0.0",
  "CC0-1.0", "Unlicense", "Zlib", "Python-2.0", "OFL-1.1"]);
// copyleft without LGPL (LGPL is fine on a server or in a build tool, never inside what is shipped), network
// copyleft, source-available and non-commercial licences
export const SERVER_FORBIDDEN = /AGPL|Affero|(?<!L)GPL|(?<!Lesser )General Public|SSPL|Server Side Public|BUSL|Business Source|Commons[- ]Clause|Non-?Commercial|-NC\b|\bNC-|PolyForm|Elastic License|Elastic-2/i;
const UNKNOWN = /^$|SEE LICEN[CS]E|UNLICENSED|Custom|Proprietary|Commercial/i;

// reviewed: name -> { licence: the exact string it carries now, why }
export const EXCEPTIONS = {
  "@capgo/capacitor-native-biometric": { licence: "MPL-2.0", why: "file-level copyleft: used unmodified (from npm, not patched), so nothing of FinCom's is covered. If its files are ever patched, those patched files (only) must be published" },
  "@trapezedev/project": { licence: "SEE LICENSE", why: "dev-only (Capacitor icon/project tooling); its LICENSE file is MIT (Drifty Co.), read 01-Jan-2027" },
  "@trapezedev/gradle-parse": { licence: "SEE LICENSE", why: "dev-only, same Ionic trapeze repo, MIT" },
};

// every script/wasm under assets/ and app/public/: path -> licence (FinCom = FinCom's own code)
export const VENDORED = {
  "assets/xlsx.js": "Apache-2.0 (SheetJS Community Edition 0.20.3, not SheetJS Pro)",
  "assets/exceljs.min.js": "MIT (ExcelJS 4.4.0, assets/exceljs-LICENSE.txt)",
  "assets/docx.iife.js": "MIT (docx, assets/docx-LICENSE.txt)",
  "assets/pdf.min.mjs": "Apache-2.0 (Mozilla pdf.js 4.10.38)",
  "assets/pdf.worker.min.mjs": "Apache-2.0 (Mozilla pdf.js 4.10.38)",
  "assets/tess-core.js": "Apache-2.0 (Tesseract core 5.1.1)",
  "assets/mediapipe/vision_bundle.mjs": "Apache-2.0 (Google MediaPipe, assets/mediapipe/LICENSE.txt)",
  "assets/mediapipe/vision_wasm_internal.js": "Apache-2.0 (Google MediaPipe)",
  "assets/mediapipe/vision_wasm_internal.wasm": "Apache-2.0 (Google MediaPipe)",
  "assets/connector/TDSBridge.ps1": "FinCom",
  "app/public/guard.js": "FinCom",
  "app/public/oldcheck.js": "FinCom",
};
const LICENCE_TEXTS = ["assets/exceljs-LICENSE.txt", "assets/docx-LICENSE.txt", "assets/mediapipe/LICENSE.txt"];

// one SPDX expression: true when some OR-branch is all SHIPPED; nested brackets are not parsed (false: review it)
export function shippedOk(lic) {
  const s = String(lic || "").trim().replace(/^\((.*)\)$/, "$1");
  if (/[()]/.test(s)) return false;
  return s.split(/\s+OR\s+/).some((alt) => alt.split(/\s+AND\s+/).every((x) => SHIPPED.has(x.trim())));
}
export function serverBad(lic) {
  const s = String(lic || "").trim();
  if (SERVER_FORBIDDEN.test(s)) return "forbidden licence";
  if (UNKNOWN.test(s)) return "unknown licence";
  return "";
}
function excepted(name, lic) {
  const e = EXCEPTIONS[name];
  return e && e.licence === lic;
}

// lock: parsed package-lock.json. Returns [problems, shipped [{name, version, licence, dir}]]
export function checkNpmLock(lock) {
  const bad = [], shipped = [];
  for (const [p, v] of Object.entries(lock.packages || {})) {
    if (!p || v.link) continue;
    const name = v.name || p.slice(p.lastIndexOf("node_modules/") + 13);
    const lic = typeof v.license === "string" ? v.license : v.license ? JSON.stringify(v.license) : "";
    const devOnly = v.dev === true; // devOptional counts as shipped (it is reachable from a shipped package)
    if (!devOnly) shipped.push({ name, version: v.version, licence: lic, dir: p });
    if (excepted(name, lic)) continue;
    if (devOnly) { const why = serverBad(lic); if (why) bad.push(`npm (dev) ${name}@${v.version}: ${why} "${lic}"`); }
    else if (!shippedOk(lic)) bad.push(`npm (shipped in the app) ${name}@${v.version}: "${lic || "no licence"}" is not on the shipped list`);
  }
  return [bad, shipped];
}

function walk(dir, keep, root = ROOT) {
  const abs = path.join(root, dir);
  if (!fs.existsSync(abs)) return [];
  return fs.readdirSync(abs, { recursive: true }).map((f) => path.posix.join(dir, String(f).split(path.sep).join("/")))
    .filter((f) => keep(f) && fs.statSync(path.join(root, f)).isFile());
}

// app/public/assets/ is build.py --react's copy of assets/ (gitignored), checked as assets/ itself
export function checkVendored(root = ROOT) {
  const files = [...walk("assets", (f) => /\.(m?js|wasm|ps1)$/.test(f), root),
    ...walk("app/public", (f) => /\.(m?js|wasm)$/.test(f) && !/^app\/public\/(itr-schema|assets)\//.test(f), root)];
  // shortcut: checks the file name, not its bytes; pin SHA-256s if a swapped-in Pro build becomes a worry
  return files.filter((f) => !VENDORED[f]).map((f) => `vendored ${f}: not in VENDORED (tools/licence_check.mjs): read its licence and add it`);
}

async function getJson(url) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (r.ok) return await r.json(); if (r.status === 404) return null; }
    catch { /* try again */ }
    await new Promise((res) => setTimeout(res, 1500 * (i + 1)));
  }
  throw new Error(`could not read ${url}`);
}

const JSR_SCOPES = { std: "MIT (Deno standard library)", supabase: "MIT (supabase-js)" };
async function checkDeno() {
  const seen = new Map();
  for (const f of walk("server", (f) => /\.(ts|tsx|js|mjs)$/.test(f))) {
    const src = fs.readFileSync(path.join(ROOT, f), "utf8");
    for (const m of src.matchAll(/["'](npm|jsr):((?:@[^/"'@\s]+\/)?[^/"'@\s]+)(?:@([^/"'\s]+))?/g)) seen.set(`${m[1]}:${m[2]}@${m[3] || ""}`, f);
  }
  const bad = [];
  for (const [spec, f] of seen) {
    const [, kind, name, ver] = spec.match(/^(npm|jsr):(.+)@(.*)$/);
    if (kind === "jsr") { const scope = name.replace(/^@/, "").split("/")[0]; if (!JSR_SCOPES[scope]) bad.push(`deno ${spec} (${f}): jsr scope @${scope} not reviewed; add it to JSR_SCOPES`); continue; }
    // shortcut: a range (not an exact version) is checked at the package's latest version; pin versions in imports
    const meta = await getJson(`https://registry.npmjs.org/${name.replace("/", "%2F")}/${/^\d+\.\d+\.\d+/.test(ver) ? ver : "latest"}`);
    const lic = meta ? (typeof meta.license === "string" ? meta.license : JSON.stringify(meta.license || "")) : "";
    if (!meta) bad.push(`deno ${spec} (${f}): not found on registry.npmjs.org`);
    else if (!excepted(name, lic) && !shippedOk(lic) && serverBad(lic)) bad.push(`deno ${spec} (${f}): ${serverBad(lic)} "${lic}"`);
  }
  return bad;
}

// the packages a requirements file (isReq) or the pip install lines of a script name: Map name -> exact version
// or undefined (a range, or none: the latest is checked). readReq(relPath) gives a -r file's text, or null
export function pipPackages(src, isReq, readReq = () => null, pkgs = new Map()) {
  const lines = isReq ? src.split("\n").map((l) => l.replace(/#.*/, "")) : [...src.matchAll(/\bpip3?["']?\s+install\s+([^;&|\n]+)/g)].map((m) => m[1]);
  for (const l of lines) {
    const toks = l.trim().split(/\s+/).map((t) => t.replace(/["']/g, "")).filter(Boolean);
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t === "-r" || t === "--requirement") { const r = readReq(toks[++i] || ""); if (r != null) pipPackages(r, true, readReq, pkgs); continue; }
      if (/^(-c|--constraint|-i|--index-url|--extra-index-url|-f|--find-links)$/.test(t)) { i++; continue; }
      if (t.startsWith("-")) continue;
      const m = t.match(/^([A-Za-z0-9][A-Za-z0-9_.-]*)(?:\[[^\]]*\])?(?:(===?|>=|<=|~=|!=|>|<)([^,;\s]*))?/);
      if (!m || m[0].length === 0 || /[/:$]/.test(t.slice(0, m[1].length + 1))) continue;
      pkgs.set(m[1].toLowerCase(), /^==/.test(m[2] || "") && /^[0-9][0-9A-Za-z.+!-]*$/.test(m[3] || "") && !/[,*]/.test(t) ? m[3] : undefined);
    }
  }
  return pkgs;
}

async function checkPython() {
  const pkgs = new Map();
  for (const f of walk("server", (f) => /(\.sh|\.in|requirements[^/]*\.txt)$/.test(f))) {
    const src = fs.readFileSync(path.join(ROOT, f), "utf8");
    const readReq = (rel) => { const p = path.resolve(path.dirname(path.join(ROOT, f)), rel); return rel && !rel.includes("$") && fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null; };
    for (const [name, ver] of pipPackages(src, /requirements/.test(f), readReq)) pkgs.set(name, { ver, f });
  }
  const bad = [];
  for (const [name, { ver, f }] of pkgs) {
    const j = await getJson(`https://pypi.org/pypi/${name}/${ver ? ver + "/" : ""}json`);
    if (!j) { bad.push(`python ${name} (${f}): not found on pypi.org`); continue; }
    const i = j.info;
    const lic = i.license_expression || (i.classifiers || []).filter((c) => c.startsWith("License ::")).join("; ") || String(i.license || "").slice(0, 200);
    if (!excepted(name, lic) && serverBad(lic)) bad.push(`python ${name}${ver ? "==" + ver : ""} (${f}): ${serverBad(lic)} "${lic}"`);
  }
  return bad;
}

function checkGo() {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), "golic-"));
  const dir = path.join(ROOT, "bridge-go");
  const bad = [];
  try {
    execFileSync("go", ["install", "github.com/google/go-licenses/v2@v2.0.1"], { cwd: dir, env: { ...process.env, GOBIN: bin, GOOS: "" }, stdio: "inherit" });
    for (const goos of ["linux", "windows"]) {
      try {
        execFileSync(path.join(bin, "go-licenses"), ["check", "./...", "--ignore", "fincom/bridge", "--disallowed_types=forbidden,restricted,reciprocal,unknown"], { cwd: dir, env: { ...process.env, GOOS: goos }, stdio: "inherit" });
      } catch { bad.push(`go bridge-go (GOOS=${goos}): go-licenses check failed (its output above)`); }
    }
  } finally { fs.rmSync(bin, { recursive: true, force: true }); }
  return bad;
}

function writeNotices(file, shipped) {
  const out = ["Open-source notices for FinCom", "", "FinCom includes the following open-source software. Each is used under its own licence, reproduced below.", ""];
  for (const p of shipped.sort((a, b) => a.name.localeCompare(b.name))) {
    out.push("=".repeat(78), `${p.name} ${p.version || ""} (${p.licence})`, "");
    const d = path.join(ROOT, "app", p.dir);
    const lf = fs.existsSync(d) ? fs.readdirSync(d).find((x) => /^(licen[cs]e|copying)/i.test(x)) : null;
    out.push(lf ? fs.readFileSync(path.join(d, lf), "utf8").trim() : `(no licence file in the package; licence: ${p.licence})`, "");
  }
  for (const [f, lic] of Object.entries(VENDORED)) if (lic !== "FinCom") out.push("=".repeat(78), `${f}: ${lic}`, "");
  for (const f of LICENCE_TEXTS) if (fs.existsSync(path.join(ROOT, f))) out.push("=".repeat(78), f, "", fs.readFileSync(path.join(ROOT, f), "utf8").trim(), "");
  fs.writeFileSync(path.resolve(file), out.join("\n") + "\n");
  console.log(`notices: ${path.resolve(file)} (${shipped.length} packages)`);
}

async function main(argv) {
  const ni = argv.indexOf("--notices");
  const notices = ni >= 0 ? argv.splice(ni, 2)[1] : null;
  const parts = argv.length ? argv : ["npm", "vendored", "deno", "python", "go"];
  const bad = [];
  for (const part of parts) {
    if (part === "npm") {
      const [b, shipped] = checkNpmLock(JSON.parse(fs.readFileSync(path.join(ROOT, "app/package-lock.json"), "utf8")));
      bad.push(...b);
      if (notices) writeNotices(notices, shipped);
    } else if (part === "vendored") bad.push(...checkVendored());
    else if (part === "deno") bad.push(...(await checkDeno()));
    else if (part === "python") bad.push(...(await checkPython()));
    else if (part === "go") bad.push(...checkGo());
    else { console.error(`unknown part ${part}`); process.exit(2); }
    console.log(`licence check: ${part} done`);
  }
  if (bad.length) {
    console.error(`\nLicence check FAILED (${bad.length}). FinCom must never have to publish its code (reports/Open source repos for FinCom.md):`);
    for (const b of bad) console.error("  - " + b);
    console.error("Replace the package, or, once a person has read its licence and it is safe, add it to EXCEPTIONS in tools/licence_check.mjs.");
    process.exit(1);
  }
  console.log(`licence check: OK (${parts.join(", ")})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main(process.argv.slice(2));
