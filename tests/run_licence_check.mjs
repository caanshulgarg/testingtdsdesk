// node run_licence_check.mjs - the licence gate (tools/licence_check.mjs) lets permissive licences into the shipped app,
// stops GPL / AGPL / LGPL / SSPL / BSL / non-commercial ones, and passes on today's app/package-lock.json (no network)
import fs from "fs";
import os from "os";
import path from "path";
import { shippedOk, serverBad, checkNpmLock, checkVendored, pipPackages } from "../tools/licence_check.mjs";
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };

for (const l of ["MIT", "Apache-2.0", "(MIT OR GPL-3.0-or-later)", "BSD-3-Clause AND MIT", "ISC", "OFL-1.1"]) ok(shippedOk(l), `shipped: ${l} allowed`);
for (const l of ["GPL-3.0", "AGPL-3.0-only", "LGPL-3.0-or-later", "MPL-2.0", "SSPL-1.0", "BUSL-1.1", "CC-BY-NC-4.0", "Elastic-2.0",
  "MIT AND GPL-2.0", "GPL-3.0 AND (MIT OR BSD-3-Clause)", "SEE LICENSE IN LICENSE", "", undefined]) ok(!shippedOk(l), `shipped: ${JSON.stringify(l)} refused`);

for (const l of ["AGPL-3.0", "GPL-2.0-only", "GNU General Public License v3 (GPLv3)", "SSPL-1.0", "BUSL-1.1", "Business Source License 1.1",
  "CC-BY-NC-SA-4.0", "PolyForm-Noncommercial-1.0.0", "Elastic-2.0", "Dual Licensed - GNU AFFERO GPL 3.0 or Artifex Commercial License",
  "SEE LICENSE IN LICENSE", "UNLICENSED", ""]) ok(serverBad(l), `server/dev: ${JSON.stringify(l)} refused`);
for (const l of ["MIT", "LGPL-3.0-only", "License :: OSI Approved :: GNU Lesser General Public License v3 (LGPLv3)", "Apache-2.0 AND LGPL-3.0-or-later",
  "CC-BY-4.0", "MPL-2.0", "BSL-1.0"]) ok(!serverBad(l), `server/dev: ${JSON.stringify(l)} allowed`);

const lock = (pkgs) => ({ packages: { "": {}, ...pkgs } });
let [bad] = checkNpmLock(lock({ "node_modules/evil": { version: "1.0.0", license: "GPL-3.0" } }));
ok(bad.length === 1 && /shipped/.test(bad[0]), "a GPL package in the shipped app fails");
[bad] = checkNpmLock(lock({ "node_modules/sharp-libvips": { version: "1.0.0", license: "LGPL-3.0-or-later", dev: true } }));
ok(bad.length === 0, "an LGPL build tool (dev only) passes");
[bad] = checkNpmLock(lock({ "node_modules/a/node_modules/tool": { version: "1.0.0", license: "AGPL-3.0", dev: true } }));
ok(bad.length === 1, "an AGPL dev tool fails");
[bad] = checkNpmLock(lock({ "node_modules/x": { version: "1.0.0", license: "LGPL-3.0", devOptional: true } }));
ok(bad.length === 1, "devOptional counts as shipped: LGPL fails");
[bad] = checkNpmLock(lock({ "node_modules/@capgo/capacitor-native-biometric": { version: "9.0.2", license: "MPL-2.0" } }));
ok(bad.length === 0, "a reviewed exception passes");
[bad] = checkNpmLock(lock({ "node_modules/@capgo/capacitor-native-biometric": { version: "10.0.0", license: "GPL-3.0" } }));
ok(bad.length === 1, "an exception relicensed later fails again");

const [today, shipped] = checkNpmLock(JSON.parse(fs.readFileSync(new URL("../app/package-lock.json", import.meta.url), "utf8")));
ok(today.length === 0, `today's app/package-lock.json passes (${shipped.length} shipped packages)${today.length ? ": " + today.join("; ") : ""}`);

// the vendored part after build.py --react, which copies assets/ into app/public/assets/ (made in a throwaway tree)
const T = fs.mkdtempSync(path.join(os.tmpdir(), "licgate-"));
try {
  const put = (f) => { fs.mkdirSync(path.dirname(path.join(T, f)), { recursive: true }); fs.writeFileSync(path.join(T, f), "x"); };
  ["assets/xlsx.js", "assets/mediapipe/vision_bundle.mjs", "app/public/guard.js", "app/public/assets/xlsx.js",
    "app/public/assets/mediapipe/vision_bundle.mjs", "app/public/assets/connector/TDSBridge.ps1", "app/public/itr-schema/x.js"].forEach(put);
  ok(checkVendored(T).length === 0, "vendored: a tree where build.py --react has copied assets/ into app/public/assets/ passes");
  put("assets/apexcharts.min.js");
  ok(checkVendored(T).length === 1 && /assets\/apexcharts/.test(checkVendored(T)[0]), "vendored: a new unlisted script in assets/ fails (once, not again for its copy)");
  fs.rmSync(path.join(T, "assets/apexcharts.min.js")); put("app/public/chart.js");
  ok(checkVendored(T).length === 1, "vendored: a new unlisted script in app/public/ fails");
} finally { fs.rmSync(T, { recursive: true, force: true }); }
// the vendored part on this checkout, with app/public/assets/ in it when build.py --react has run here
ok(checkVendored().length === 0, `vendored: this checkout passes${fs.existsSync(new URL("../app/public/assets", import.meta.url)) ? " (with build.py --react's app/public/assets/)" : ""}`);

// the Python part's reading of pip lines and requirements files
const reqs = { "base.txt": "scipy>=1.11\n# note\nPyMuPDF[extra]==1.26.0  # AGPL\n" };
const pp = pipPackages('"$APP/venv/bin/pip" install -q -U "onnxruntime==1.32.0" "numpy==$NP" tokenizers~=0.21 -r base.txt -i https://x/simple', false, (r) => reqs[r] ?? null);
ok(JSON.stringify([...pp]) === JSON.stringify([["onnxruntime", "1.32.0"], ["numpy", undefined], ["tokenizers", undefined], ["scipy", undefined], ["pymupdf", "1.26.0"]]),
  `python: pip line with flags, ranges, a variable version and -r read right (${JSON.stringify([...pp])})`);
const rq = pipPackages("a==1.0\nb>=2,<3\nc==1.*\n-r more.txt\n", true, (r) => (r === "more.txt" ? "d\n" : null));
ok(JSON.stringify([...rq]) === JSON.stringify([["a", "1.0"], ["b", undefined], ["c", undefined], ["d", undefined]]), `python: requirements file (${JSON.stringify([...rq])})`);

console.log(fails ? `FAIL (${fails})` : "PASS");
process.exit(fails ? 1 : 0);
