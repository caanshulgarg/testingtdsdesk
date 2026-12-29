// node tests/run_bridge_sweep.js [root] - next-fix-local-allow, review of round 2 (1): a press that could not reach this
// computer's FinCom Bridge is worded in ONE place. Bridge.call throws {code: "bridge_blocked", message: Bridge.BLOCKED}
// when the browser may not reach 127.0.0.1; a caller that words a failure itself does it through Bridge.say(e, words),
// which gives Bridge.BLOCKED when that is the cause (src/js/24-tally-bridge.js). Two checks, on the source:
//   1. the census: every Bridge.call( site, per file, reviewed (below, with how its failure reaches the person); a new site
//      fails this test until it is reviewed and added;
//   2. the wording: a line that words "the bridge is not there" ("not answering. Start it", "not running on this
//      computer", "Connect FinCom Bridge first", "Tally is not connected.", "The bridge could not do it", ...) says it
//      through Bridge.say( on that line; the few exceptions are listed with why.
// The pages that reach each site in the blocked state are driven by tests/run_local_allow.py (R2-1 ... and F3-F5, H3).
// Review of round 4: also the words of the client's Tally sign (tallySignNow, tallyHereNow), the top Tally sign (tallyStatus)
// and its panel, and the Post to Tally line (postLineFor): each says its own cause only after the one decision
// (Bridge.leaveOff) said no: an exception with gate N needs an `if (... leaveOff()) return` within the N lines above it, in that file;
// tests/run_local_allow_r4.py drives every surface in each permission x record x cloud state.
const fs = require("fs"), path = require("path");
const ROOT = process.argv[2] || path.join(__dirname, "..");
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const walk = (d, out) => { for (const f of fs.readdirSync(d, {withFileTypes: true})) { const p = path.join(d, f.name);
  if (f.isDirectory()) { if (f.name !== "node_modules") walk(p, out); } else if (/\.(js|jsx)$/.test(f.name)) out.push(p); } return out; };
const files = walk(path.join(ROOT, "src", "js"), []).concat(walk(path.join(ROOT, "app", "src"), []));
const rel = (p) => path.relative(ROOT, p).split(path.sep).join("/");
// 1. every Bridge.call( site: how its failure reaches the person
//    msg     the caller shows e.message (Bridge.call's own words: Bridge.BLOCKED when blocked)
//    say     the caller words it through Bridge.say
//    gated   only run while this browser's bridge answers (Bridge.up / bridgeLive), and its failure is e.message
//    quiet   a background ask: nothing is said
const CENSUS = {
  "src/js/24-tally-bridge.js": [6, "bridgeLeftover /jobs, /jobs/resume: quiet; bank reconcile and Check posted lines (ledger lines x3): msg; Remove from Tally /unpost: msg"],
  "src/js/27-firm-account.js": [6, "/keepmode: say; /synced, /schedule (tallyCopyCheck): gated, msg; /ledgers (ledRead): gated, say before; /fvu: msg; /readtest: msg (leaveSay before)"],
  "src/js/44-lookup.js": [7, "/ledgernames: msg (leaveSay before); /synced /keep /schedule (autoFresh): gated; keepOn, keepSet: say; /keepcheck: msg"],
  "src/js/49-tally-cloud.js": [4, "/cloudlink x3 (TCloud.auto, autoOwn): gated (Bridge.up), quiet; /wake: gated, quiet"],
  "src/js/58-ledgers.js": [3, "/ledgers readBridge: msg; /ledgers/refresh, /keep (askTally): gated, msg"],
  "src/js/59-post-owner.js": [2, "/vouchers, /ledgervouchers (tallyHas): gated (Bridge.up), listed as not read"],
  "src/js/59-post-preview.js": [1, "PostCheck.live /vouchers: say"],
  "src/js/96-bank-sent-heal.js": [3, "bankJobAnswers /jobs: quiet (the line is left for review); reconDelete, removeTallyDuplicates /unpost: say (after LinkRec.sendTo: say)"],
  "src/js/98-link-record.js": [1, "LinkRec.sendTo /status: say (every posting or removal straight to the bridge)"],
  "src/js/90-autopost.js": [1, "AutoPost.unpostQuiet /unpost: after LinkRec.sendTo (say), out.why"],
  "src/js/99-bill-suppliers.js": [1, "fetchPartyYtd ledger lines: msg (leave thrown before)"],
  "src/js/99-screen-parts.js": [1, "the setup's /keep status: msg"],
  "src/js/51-tally-queue.js": [1, "tallyGet: the caller's msg"],
  "src/js/42-vendor-recon.js": [1, "vendor reconciliation ledger lines: gated (live), msg"],
  "app/src/parts/StuckJobs.jsx": [2, "/jobs/cancel: say; /jobs: gated (here), quiet"],
  "app/src/lib/tallyConnect.js": [3, "/cloudlink x2, /ports/use: msg() is Bridge.say"],
  "app/src/lib/bridgeFollow.js": [1, "/cloudlink follow: quiet (background)"],
  "app/src/screens/gst/BulkFix.jsx": [1, "/fix (GST bulk fix, Also in Tally: the place of supply): its answer's own words, a throw through Bridge.say, the row Waiting"],
  "app/src/screens/Tally.jsx": [1, "For support's log tail: msg"],
  // (a3f6ed2e0, 08-Dec-2026: the client's ledger list asked of the bridge again by itself)
  "app/src/lib/autoMasters.js": [1, "/ledgers/refresh (autoMasters): say (fail(..., Bridge.say(e)))"],
};
const seen = {};
for (const f of files) { const n = (fs.readFileSync(f, "utf8").match(/\bBridge\.call\(/g) || []).length; if (n) seen[rel(f)] = n; }
for (const [f, n] of Object.entries(seen)) {
  const c = CENSUS[f];
  ok(!!c && c[0] === n, "census " + f + ": " + n + " Bridge.call site(s)" + (c ? (c[0] === n ? " (" + c[1] + ")" : ", reviewed " + c[0] + ": review the new one and add it here") : ": not reviewed: add it here with how its failure is worded"));
}
for (const f of Object.keys(CENSUS)) if (!seen[f]) ok(false, "census " + f + ": listed but has no Bridge.call now: take it off");
// 2. the wording
const WORDS = /not answering\. Start it|FinCom Bridge is not running on |FinCom Bridge is not answering on this computer|Connect FinCom Bridge (?:first|to |and open)|"Tally is not connected\.|The bridge could not do it|FinCom Bridge did not answer \(|did not prove itself, so nothing was sent|"FinCom Bridge is not connected|"Bridge stopped"|Start FinCom Bridge: its icon|"Not answering"|FinCom Bridge is not set up on this computer\. Install|FinCom cannot reach FinCom Bridge on this computer|"Install FinCom Bridge"|Press Connect this computer on the Tally page|FinCom Bridge is not set up in this browser|FinCom Bridge is not on this computer, and no computer|" is not running"|is not running or cannot reach FinCom|No word from your FinCom Bridge|This browser is not connected to FinCom Bridge on this computer|Install FinCom Bridge on the computer where you use Tally|with the bridge running/;
// [file, a piece of the line, why it needs no Bridge.say, (optional) what the file must hold for that why to be true]
const EXCEPT = [
  ["src/js/24-tally-bridge.js", "\"FinCom Bridge is not running on this computer (\" + this.cfg().url", "Bridge.call itself: thrown only after its leaveOff / cut test"],
  ["src/js/24-tally-bridge.js", "\"FinCom Bridge is not running on this computer (\" + c.url", "Bridge.call itself: thrown only after its leaveOff / cut test"],
  ["src/js/24-tally-bridge.js", "FinCom Bridge is not running on this computer yet. Install", "Bridge.pair: thrown only after its cut test (run_local_allow F3)"],
  ["src/js/49-tally-cloud.js", "FinCom Bridge is not running on any computer of the firm", "the cloud's fact of the whole firm (no bridge heard anywhere), after the leaveOff line", null, 4],
  ["src/js/49-tally-cloud.js", "\"FinCom Bridge on \" + pick.computer + \" is not running or cannot reach FinCom", "another computer, from the cloud, after the leaveOff line", null, 3],
  ["src/js/49-tally-cloud.js", "This browser is not connected to FinCom Bridge on this computer.\", \"Press Connect", "tallySignNow: after the leaveOff line", null, 3],
  ["src/js/49-tally-cloud.js", "FinCom Bridge is not on this computer, and no computer of the firm", "tallyStatus: after the leaveOff line", null, 3],
  ["src/js/49-tally-cloud.js", "No word from your FinCom Bridge", "tallyStatus: after the leaveOff line", null, 4],
  ["src/js/49-tally-cloud.js", "hint: \"FinCom Bridge is not set up in this browser.\"", "tallyHereNow: after the leaveOff line", null, 4],
  // (fix round 2 of the check round, causes 1: the Post preview's "Nobody can post ... Install FinCom Bridge" words, after
  // noTargetWords' own leaveOff line, so the Through line and every other caller say the leave when it is the cause)
  ["src/js/49-tally-cloud.js", "FinCom has not heard from a FinCom Bridge of yours. Install FinCom Bridge", "noTargetWords: after its leaveOff line", null, 4],
  ["app/src/lib/toastNext.js", "^Connect FinCom Bridge first", "the button for a message (a regular expression), not words"],
  // (review of round 3, 4: the Tally sign, the Tally panel and the support page's checklist: each drawn only when the
  // browser's leave is not the cause, and run_local_allow R3-1 / R3-4 drive them in the blocked state)
  ["src/js/49-tally-cloud.js", "return out(\"stopped\", \"bad\", \"Bridge stopped\"", "tallyHereNow: after its leaveOff line (the browser's leave first)", /B\.leaveOff\(\)\) return out\("none"/],
  ["app/src/TopBar.jsx", "{live ? \"Connected\" : \"Not answering\"}", "the Tally panel: not drawn while leaveOff (leave)", /\{leave \? null : Bridge\.on\(\)/],
  ["app/src/TopBar.jsx", "FinCom Bridge is not set up on this computer. Install", "the Tally panel: not drawn while leaveOff (leave)", /\{leave \? null : Bridge\.on\(\)/],
  ["app/src/screens/Tally.jsx", "FinCom cannot reach FinCom Bridge on this computer", "DownHelp: not drawn while the browser's leave is the cause (BridgeSettings leave)", /leave \? <LeaveLine \/> :/],
  ["app/src/screens/Tally.jsx", "kind: \"install\", text: \"Install FinCom Bridge\" + (latest", "a bridge older than FinCom needs, heard by the cloud: its version, not this browser's reach"],
  ["src/js/62-post-reasons.js", "FinCom Bridge (?:on .* )?is not", "reads a posting's stored reason (a regular expression)"],
  // (4180664ba, 11-Dec-2026: bridgeSay's last words) bridgeSay is itself the one decision for this browser's bridge: the
  // browser's leave refused says BLOCKED and "prompt" says ASK in the lines above; "not running" only after both
  ["app/src/lib/ownBridge.js", "words: \"FinCom Bridge is not running on this computer: start it, or install it.\"", "bridgeSay: the leave's own words (BLOCKED, ASK) decided first, in the lines above",
    /if \(LOCALB\.perm === "denied"\) return \{ kind: "blocked", words: BLOCKED \};[\s\S]*if \(!list\.length && askable\(\) && ownFact\(\)\) return \{ kind: "ask", words: ASK \};\s*return \{ kind: list\.length \? "notrunning"/],
];
for (const f of files) {
  const r = rel(f);
  const all = fs.readFileSync(f, "utf8");
  all.split("\n").forEach((line, i) => {
    const t = line.trim();
    if (!WORDS.test(line) || t.startsWith("//") || t.startsWith("*") || t.startsWith("/*")) return;
    const code = line.replace(/\s\/\/ .*$/, "");
    if (!WORDS.test(code)) return;
    const lines = all.split("\n"), gated = (n) => lines.slice(Math.max(0, i - n), i).some((l) => /\bleaveOff\(\)\)\s*return\b/.test(l.replace(/^\s*\/\/.*$/, "")));
    const ex = EXCEPT.find(([ef, piece, , must, gate]) => ef === r && line.includes(piece) && (!must || must.test(all)) && (!gate || gated(gate)));
    ok(/\b(Bridge|this)\.say\(/.test(code) || !!ex, "wording " + r + ":" + (i + 1) + (ex ? " (" + ex[2] + ")" : /\b(Bridge|this)\.say\(/.test(code) ? " through Bridge.say" : ": words a missing bridge itself: " + t.slice(0, 160)));
  });
}
console.log("\n" + (fails ? "FAILED: " + fails : "PASSED: 0 failures"));
process.exit(fails ? 1 : 0);
