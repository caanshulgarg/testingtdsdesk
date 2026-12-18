// Loads named top-level declarations from the app's main script into a Node context, so the
// real Books / GSTR / GSTAdv / GSTRev code runs against real Tally files.
const fs = require("fs"), vm = require("vm");
const CORE = ["namesDecode", "namesBreaks", "namesClean", "namesKey", "ledNm", "ledEnt", "ledClean", "ledKey", "LED_IDX", "ledIdx", "ledLook", "ledUnder", "ledGroupPath", "toDateObj", "MONTHS3"];
// the names server/_shared/gst3b.js makes (its export line)
const GST3B_NAMES = (() => { try { const t = fs.readFileSync(require("path").join(__dirname, "..", "server", "_shared", "gst3b.js"), "utf8"); return (t.match(/^export \{([^}]*)\};/m) || ["", ""])[1].split(",").map(x => x.trim()).filter(Boolean); } catch (e){ return []; } })();
function load(htmlPath, names){
  const s = fs.readFileSync(htmlPath, "utf8");
  const i = s.indexOf('<script id="app-main">') + '<script id="app-main">'.length, j = s.indexOf("</script>", i);
  const js = s.slice(i, j);
  const re = /\n(?:async function|function|const|let|var|class) ([A-Za-z_$][\w$]*)/g;
  const decl = []; let m;
  while ((m = re.exec(js))) decl.push({name: m[1], at: m.index});
  // next-cloud-gst: the 3B engine's objects are made in server/_shared/gst3b.js (at the head of the app) and the rest of
  // each is put on it in src/js with "Object.assign(GSTR, {": each such block is loaded right after its object
  const more = /\nObject\.assign\(([A-Za-z_$][\w$]*), \{\n/g;
  while ((m = more.exec(js))) if (GST3B_NAMES.includes(m[1])) decl.push({name: "+" + m[1], at: m.index});
  // Speed plan #9 (569d20732): methods only the React screens call were moved out of their files into
  // src/js/99-screen-parts.js, each block "// ---- from src/js/<file>" then "Object.assign(X, {" (TDSCH.billIndex, ...);
  // the one-file site keeps them at its end. Each such block is loaded right after its object, as the object was whole
  const moved = /\n\/\/ ---- from src\/js\/[^\n]*\nObject\.assign\(([A-Za-z_$][\w$]*), \{\n/g;
  while ((m = moved.exec(js))) if (!GST3B_NAMES.includes(m[1])) decl.push({name: "+" + m[1], at: m.index + 1});
  decl.sort((a, c) => a.at - c.at);
  // the ledger-name helpers every report uses to find a ledger's group (00-core.js): always loaded, so a test's list of
  // names need not know them
  names = CORE.filter(n => !names.includes(n) && decl.some(d => d.name === n)).concat(names);
  // the 2B matching rules shared with the server (server/_shared/match2b.js, at the head of the app): always loaded too,
  // since GST2B.fromJson reads a 2B through them
  names = decl.filter(d => /^(m2b|M2B_)/.test(d.name) && !names.includes(d.name)).map(d => d.name).concat(names);
  // next-tds-interest2: TDSReg's allocation actions live in src/js/86 (TDSRegActs, put on TDSReg there): loaded with TDSReg
  // the TDS check of 22-Oct-2026: TDS26Q's file builders live in src/js/92 (TDS26QFile, put on TDS26Q there): loaded with TDS26Q
  const fi = names.indexOf("TDS26Q");
  if (fi >= 0 && !names.includes("TDS26QFile") && decl.some(d => d.name === "TDS26QFile")) names = names.slice(0, fi + 1).concat(["TDS26QFile"], names.slice(fi + 1));
  const ri = names.indexOf("TDSReg");
  if (ri >= 0 && !names.includes("TDSRegActs") && decl.some(d => d.name === "TDSRegActs")) names = names.slice(0, ri + 1).concat(["TDSRegActs"], names.slice(ri + 1));
  names = [].concat(...names.map(n => [n].concat(decl.filter(d => d.name === "+" + n).length && !names.includes("+" + n) ? ["+" + n] : [])));
  const parts = names.map(n => {
    const ks = decl.map((d, i) => d.name === n ? i : -1).filter(i => i >= 0);
    if (!ks.length) throw new Error("not found: " + n);
    return (n[0] === "+" ? ks : ks.slice(0, 1)).map(k => js.slice(decl[k].at, k + 1 < decl.length ? decl[k + 1].at : js.length)).join("\n");
  });
  const ctx = {console, TextDecoder, Intl, Math, JSON, Date, Set, Map, Array, Object, String, Number, RegExp, isFinite, parseFloat,
    S: {books: null, coId: "t"}, saveFile(){}, toast(){}, CO: () => ({name: "Test"})};
  vm.createContext(ctx);
  vm.runInContext(parts.join("\n") + "\n;globalThis.__x = {" + names.filter(n => n[0] !== "+").join(",") + "};", ctx);
  return {ctx, x: ctx.__x};
}
// next-zero-exceptions (third review M1): the page's GSTR-3B always carries its table-4 credit (app/src/lib/itcFinal.js, with
// app/src/lib/itcSync.js and ITCLock, src/js/47-itc-lock.js), and the MIS gives no GST figure without it (MIS.gstOk). A test
// that works out the MIS's GST loads them here, as the page does (their imports and exports taken off)
function withItc(ctx){
  const lib = (f) => fs.readFileSync(require("path").join(__dirname, "..", "app", "src", "lib", f), "utf8").replace(/^import .*$/mg, "").replace(/^export (const|function|async function) /mg, "$1 ");
  const lock = fs.readFileSync(require("path").join(__dirname, "..", "src", "js", "47-itc-lock.js"), "utf8");
  vm.runInContext(lock + "\n;globalThis.__sync = (function(){" + lib("itcSync.js") + "\n; return {DECS, DEC_LABEL}; })();\n(function(){ const {DECS, DEC_LABEL} = globalThis.__sync;\n" + lib("itcFinal.js") + "\n})();", ctx);
  return ctx;
}
async function openBlob(p){ return fs.openAsBlob(p); }
const path = require("path");
const HTML = process.env.TDSDESK_HTML || path.join(__dirname, "..", "site-test", "index.html");
const OUT = process.env.TDSDESK_OUT || path.join(__dirname, "out");
require("fs").mkdirSync(OUT, {recursive: true});
// the books the tests read: TDSDESK_DATA, else a real client's export in tests/data (never committed), else the made-up
// books committed in tests/fixtures/books (FIXTURE true: the tests check the figures worked out by hand in EXPECTED.md)
const REAL_DIR = path.join(__dirname, "data"), FIXTURE_DIR = path.join(__dirname, "fixtures", "books");
const DATA = process.env.TDSDESK_DATA || (fs.existsSync(path.join(REAL_DIR, "Master.xml")) ? REAL_DIR : FIXTURE_DIR);
const FIXTURE = path.resolve(DATA) === path.resolve(FIXTURE_DIR);
const FIXTURE_CACHE = path.join(OUT, "fixture-books-cache.json");
function fixtureCache(){
  // read again when the day book or the app is newer than the cache
  const t = f => { try { return fs.statSync(f).mtimeMs; } catch (e){ return 0; } };
  if (!process.env.TDSDESK_NO_FIXCACHE && t(FIXTURE_CACHE) < Math.max(t(path.join(FIXTURE_DIR, "DayBook.xml")), t(HTML)))
    require("child_process").execFileSync(process.execPath, [path.join(__dirname, "fixture_cache.js"), FIXTURE_CACHE], {stdio: "inherit"});
  return FIXTURE_CACHE;
}
const CACHE = process.env.TDSDESK_CACHE || (FIXTURE ? fixtureCache() : path.join(__dirname, "data", "books-cache.json"));
// next-challan-match: every top-level name of the shared TDS challan matcher (server/_shared/tdsmatch.js), for a test that
// loads TDSMatch (src/js/86) or a builder that reads its splits
const TM_NAMES = (() => { try { const t = fs.readFileSync(path.join(__dirname, "..", "server", "_shared", "tdsmatch.js"), "utf8"), out = [], re = /\n(?:function|const) ([A-Za-z_$][\w$]*)/g; let m; while ((m = re.exec(t))) out.push(m[1]); return out; } catch (e){ return []; } })();
module.exports = {load, withItc, openBlob, HTML, DATA, CACHE, OUT, FIXTURE, FIXTURE_DIR, FIXTURE_CACHE, TM_NAMES};
