// One upload's progress (the owner, 08-Dec-2026: "Loader while uploading bank statement or sales works very terribly..it
// should be calm and smooth..it should show progress also"). What the reading of a bank statement is doing now, for the
// one calm panel at the top of the Bank page (parts/UpProgress.jsx, shown by parts/bank/UploadSay.jsx), fed by small hooks
// in the reading (src/js/20, 21, 22: typeof upStep == "function" && upStep(kind, ...)), which never change what is read:
//   upStep("file", name, n, i)   file i of n begins ("Opening the file…")
//   upStep("page", p, n, k)      the PDF's text, page p of n, k lines read so far ("page 3 of 12 · 120 lines so far")
//   upStep("check", p, n)        its layout, page p of n, the second reader ("Checking page 3 of 12")
//   upStep("say", words)         the reader's own words (OCR, Claude: "Reading page 2 of 5…")
//   upStep("lines", n)           read ("Read 700 lines")
//   upStep("match")              the lines matched to ledgers and Tally ("Matching ledgers…")
//   upStep("end")                the upload is over (its answer is the card in the same place)
// The run is data, for whichever look shows it (parts/UpProgress.jsx draws it; another look reads the same): {cid, file,
// i, n (file i of n), step ("open" | "page" | "check" | "say" | "lines" | "match"), page, pages, lines, words (the step
// in plain words), pct (0-100, never less than before), t0 (when it began: the time taken is now - t0)}.
// The bar only moves forward: each file is its share of the whole, each step a part of its file. A step returns a
// promise: "page" and "check" give the browser its turn when the work has held it for 40 ms (the bar keeps moving),
// "lines" and "match" wait for the words to be drawn before the work that follows.
const subs = new Set();
let run = null, last = 0;
const tell = () => subs.forEach((f) => f());
export const UpProg = {
  sub(f) { subs.add(f); return () => subs.delete(f); },
  get: () => run,
  // each file's run as it was when the file was over (the step it reached, its lines), by the file's name, for the answer
  // that takes the card's place (parts/bank/UploadSay.jsx); the last upload's only
  ended: {},
};
const close = () => { if (run && run.file) UpProg.ended[run.file] = run; };
// the steps of a bank statement's reading (UpProgress), from the run: going on, or over (end: {ok} or {why})
const BANK = ["File opened", "Reading lines", "Matching ledgers"];
export function bankSteps(r, end) {
  if (!r) return [];
  const at = { open: 0, match: 2 }[r.step] ?? 1, lines = r.lines ? r.lines + " line" + (r.lines === 1 ? "" : "s") : "";
  const count = r.step === "page" ? "page " + r.page + " of " + r.pages + (r.lines ? " · " + lines + " so far" : "")
    : r.step === "check" ? "checking page " + r.page + " of " + r.pages
    : r.step === "say" ? String(r.words || "").replace(/^./, (x) => x.toLowerCase()) : r.step === "lines" ? lines : "";
  return BANK.map((label, i) => {
    if (end && end.ok) return { label, state: "done", count: i === 1 ? lines : "" };
    if (i < at) return { label, state: "done", count: i === 1 ? lines : "" };
    if (i > at) return { label, state: "wait" };
    return end ? { label, state: "stop", why: end.why } : { label, state: "now", count: i === 1 ? count : "" };
  });
}
// the browser's turn: a frame drawn (or 80 ms, in a tab not shown), then the next task
// (a tab not shown: no pause at all; the browser would stretch each one to about a second)
const hidden = () => typeof document === "object" && document.visibilityState === "hidden";
export function paintTurn() {
  if (hidden()) { last = performance.now(); return Promise.resolve(); }
  return new Promise((ok) => {
    let done = false; const go = () => { if (!done) { done = true; setTimeout(ok, 0); } };
    try { requestAnimationFrame(go); } catch (e) { /* no frames */ }
    setTimeout(go, 80);
  }).then(() => { last = performance.now(); });
}
function turn() {
  if (performance.now() - last < 40 || hidden()) return Promise.resolve();
  return new Promise((ok) => setTimeout(ok, 0)).then(() => { last = performance.now(); });
}
const of = (a, n) => Math.max(0, Math.min(1, n ? a / n : 0));
function set(words, part, o) {
  if (!run) return;
  const pct = Math.round(((run.i - 1) + of(part, 100)) / run.n * 1000) / 10;
  run = { ...run, ...o, words, pct: Math.max(run.pct, pct) };
  tell();
}
export function upStep(kind, a, b, c) {
  if (kind === "file") {
    const cid = (typeof S === "object" && S && S.bank && S.bank.cid) || "";
    const i = Math.max(1, c || 1);
    if (!run || run.cid !== cid) { UpProg.ended = {}; run = { cid, t0: Date.now(), pct: 0, i, n: Math.max(1, b || 1), file: a, words: "" }; }
    else { if (run.file !== a) close(); run = { ...run, i: Math.max(run.i, i), n: Math.max(1, b || run.n), file: a, t0: run.file !== a ? Date.now() : run.t0 }; }
    set("Opening the file…", 2, { step: "open", page: 0, pages: 0, lines: 0 });
    return paintTurn();
  }
  if (kind === "end") { close(); run = null; tell(); return Promise.resolve(); }
  if (!run) return kind === "page" || kind === "check" ? turn() : Promise.resolve();
  if (kind === "page") { set("Reading page " + a + " of " + b, 5 + 40 * of(a, b), { step: "page", page: a, pages: b, lines: c || 0 }); return turn(); }
  if (kind === "check") { set("Checking page " + a + " of " + b, 45 + 25 * of(a, b), { step: "check", page: a, pages: b }); return turn(); }
  if (kind === "say") {
    const w = String(a || "").replace(/[….\s]+$/, ""), m = w.match(/(\d+) of (\d+)/);
    set(w, m ? 5 + 65 * of(+m[1], +m[2]) : 5, m && /page/i.test(w) ? { step: "say", page: +m[1], pages: +m[2] } : { step: "say" });
    return Promise.resolve();
  }
  if (kind === "lines") { set("Read " + a + " line" + (a === 1 ? "" : "s"), 72, { step: "lines", lines: a }); return paintTurn(); }
  if (kind === "match") { set("Matching ledgers…", 82, { step: "match" }); return paintTurn(); }
  return Promise.resolve();
}
if (typeof window !== "undefined") { window.upStep = upStep; window.UpProg = UpProg; }
