// node tests/run_ocr_mumbai_retry.js — Google OCR through the gateway, which may read a page on FinCom's Mumbai server
// first (server/ml-ocr; the answer says via "mumbai"). Review of next-oss-ocr (1-Jan-2027, B1): a Mumbai reading that
// lost text must never be the last word.
//   1. googleOcr / googleWords: engine "google" sent only when forced; which reader answered comes back (via)
//   2. googleThenForced: a Mumbai reading the checks refuse is asked again of Google itself, once; Google's own refusal,
//      and a Mumbai reading that passed, are not asked again
//   3. the callers: every "Google OCR" button, the statement's repair, Settings' test and the sales invoice force Google;
//      the bill reader's and the statement reader's automatic Google steps go through googleThenForced
// The app's own functions, taken by name from src/js, run in a Node context with the gateway stubbed. Made-up data only.
const fs = require("fs"), vm = require("vm"), path = require("path");
const SRC = f => fs.readFileSync(path.join(__dirname, "..", "src", "js", f), "utf8");
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
// a top-level function's source: from its declaration to the brace that closes it
function fnSrc(src, name){
  const i = src.search(new RegExp("\\n(async )?function " + name + "\\("));
  if (i < 0) throw new Error("no function " + name);
  let d = 0, j = src.indexOf("{", i);
  for (; j < src.length; j++){ if (src[j] === "{") d++; else if (src[j] === "}" && --d === 0) break; }
  return src.slice(i, j + 1);
}
const DOCS = SRC("01-documents-in-the-firm-account.js");

(async () => {
  // 1. what is sent, and what comes back
  const calls = [];
  let answer = {ok: true, via: "mumbai", data: {responses: [{fullTextAnnotation: {text: "Invoice No 4821", pages: [{blocks: [{paragraphs: [{words: [
    {symbols: [{text: "4821"}], confidence: 0.97, boundingBox: {vertices: [{x: 10, y: 20}, {x: 70, y: 20}, {x: 70, y: 50}, {x: 10, y: 50}]}}]}]}]}]}}]}};
  const ctx = vm.createContext({Math, Object, JSON, Promise, String, Number, Array,
    googleSettings: () => ({}), Cloud: {on: () => true, fn: async (name, body) => { calls.push(body); return answer; }}, S: {account: {}},
    canvasJpeg: async () => "blob", blobToBase64: async () => "QUJD", render(){}});
  vm.runInContext(["googleWords", "googleOcr", "googleThenForced"].map(n => fnSrc(DOCS, n)).join("\n") + "\nthis.F = {googleWords, googleOcr, googleThenForced};", ctx);
  const F = ctx.F, canvas = {width: 1000, height: 1400};
  let o = await F.googleOcr(canvas);
  ok(o.text === "Invoice No 4821" && o.via === "mumbai", "googleOcr: the text, and via mumbai when the gateway says so");
  ok(!("engine" in calls[0]) && calls[0].what === "vision", "googleOcr: no engine when not forced (the gateway may ask Mumbai)");
  o = await F.googleOcr(canvas, true);
  ok(calls[1].engine === "google", "googleOcr forced: engine google");
  answer = Object.assign({}, answer, {via: undefined});
  o = await F.googleOcr(canvas);
  ok(o.via === "google", "googleOcr: via google when the gateway names no other");
  answer.via = "mumbai";
  let w = await F.googleWords(canvas);
  ok(w.length === 1 && w[0].s === "4821" && w[0].conf === 97 && w.via === "mumbai", "googleWords: the words, and via mumbai");
  ok(!("engine" in calls[3]), "googleWords: no engine when not forced");
  w = await F.googleWords(canvas, true);
  ok(calls[4].engine === "google", "googleWords forced: engine google");

  // 2. the retry
  const seen = [];
  const reader = answers => async forced => { seen.push(forced); return answers[forced ? 1 : 0]; };
  let r = await F.googleThenForced(reader([{via: "mumbai", ok: false}, {via: "google", ok: true, from: "google"}]));
  ok(JSON.stringify(seen) === "[false,true]" && r.from === "google", "a Mumbai reading the checks refused: asked of Google itself, once; Google's reading taken");
  seen.length = 0;
  r = await F.googleThenForced(reader([{via: "mumbai", ok: false}, {via: "google", ok: false, from: "google"}]));
  ok(JSON.stringify(seen) === "[false,true]" && r.from === "google", "Google refuses too: no third try (Claude or the person next, as before)");
  seen.length = 0;
  await F.googleThenForced(reader([{via: "mumbai", ok: true}]));
  ok(JSON.stringify(seen) === "[false]", "a Mumbai reading that passed the checks: taken, Google not asked (no charge)");
  seen.length = 0;
  await F.googleThenForced(reader([{via: "google", ok: false}]));
  ok(JSON.stringify(seen) === "[false]", "Google's own reading refused (Mumbai not used): not asked again, as before");

  // 3. the callers
  const BILLS = SRC("01-reading-bills.js"), extract = BILLS.slice(BILLS.indexOf('if (force === "google"){'));
  ok(/if \(force === "google"\)\{\s*if \(!googleReady\(\)\) throw \{code: "no_google_key"\};\s*const o = await googleOcr\(canvases\[0\], true\)/.test(extract), "bills: \"Read again with Google OCR\" (rereadEntry -> extract force google) forces Google");
  ok(/await googleThenForced\(async forced => \{\s*const o = await googleOcr\(canvases\[0\], forced\)/.test(BILLS), "bills: the automatic Google step goes through googleThenForced");
  ok(/step\(o\.via === "mumbai" \? "Mumbai OCR" : "Google OCR"/.test(BILLS), "bills: the trace says Mumbai OCR when Mumbai read it");
  ok((BILLS.match(/googleOcr\(/g) || []).length === 2, "bills: no other googleOcr call");
  ok(/googleOcr\(canvases\[0\] \|\| \(await imageToCanvas\(file\)\), true\)/.test(SRC("26-sales-invoice.js")) && (SRC("26-sales-invoice.js").match(/googleOcr\(/g) || []).length === 1, "sales invoice: its Google OCR button forces Google");
  ok(/const o = await googleOcr\(c, true\);/.test(fnSrc(DOCS, "testGoogle")), "Settings: the Google test tests Google itself");
  const REP = SRC("21-repairing-a-statement.js");
  ok(/force === "google" \? await googleWords\(src, true\)/.test(REP), "statement repair: \"Google OCR\" pages force Google");
  ok(/await googleThenForced\(async forced => \{\s*const gPages = await parseScannedStatement\(file, progress, "google", forced \|\| force === "google"\)/.test(REP), "statement reader: the Google step through googleThenForced; asked for Google, forced");
  ok(/return \{via: gPages\.via, ok: !!best && best\.score >= 3\}/.test(REP), "statement reader: a Mumbai reading with no usable statement is retried");
  const PSS = fnSrc(SRC("20-bank-statements.js"), "parseScannedStatement");
  ok(/googleWords\(src, forced\)/.test(PSS) && /if \(words\.via === "mumbai"\) pages\.via = "mumbai"/.test(PSS), "parseScannedStatement: forced passed on, via carried on the pages");
  const all = fs.readdirSync(path.join(__dirname, "..", "src", "js")).map(f => [f, SRC(f)]);
  const words = all.flatMap(([f, s]) => (s.match(/googleWords\([^)]*\)/g) || []).filter(m => !/^googleWords\(canvas, forced\)$/.test(m)).map(m => f + ": " + m));
  ok(JSON.stringify(words.sort()) === JSON.stringify(["20-bank-statements.js: googleWords(src, forced)", "21-repairing-a-statement.js: googleWords(src, true)"]), "googleWords called only by those two: " + words.join("; "));

  console.log(fails ? `\n${fails} FAILED` : "\nall passed");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
