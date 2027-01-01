// node designs/oss-2027-01/mock/shoot.js [OUTDIR] [scene-filter]
// Design mockups only (next-oss-designs, 01-Jan-2027): opens the staging app (staging.fincom.live/review/, the build of
// staging-next) "without an account", with a made-up firm (Demo Associates) and a made-up client, then draws each new
// feature's state into the app's own page with mocks.js and mock.css (plus the Assistant's own assistant.css), and takes a
// screenshot at 1280 px (device scale 2) and on an iPhone 14. Nothing is saved to the staging database: the app stays offline.
const { chromium, devices } = require("playwright");
const fs = require("fs"), path = require("path");
const HERE = __dirname, OUT = process.argv[2] || path.join(HERE, ".."), ONLY = process.argv[3] || "";
const URL = process.env.FINCOM_URL || "https://staging.fincom.live/review/";
const ASST_CSS = path.join(HERE, "../../../app/src/parts/assistant.css");

const SCENES = [
  // [file name, where, what to draw, full page?]
  ["1-billing-active", "#/settings/plan", "MOCK.billing('active')", true],
  ["1-billing-payment-failed", "#/settings/plan", "MOCK.billing('failed')", false],
  ["1-billing-change-plan", "#/settings/plan", "MOCK.changePlan()", false],
  ["2-voice-listening", "client", "MOCK.voice('listening')", false],
  ["2-voice-review-transcript", "client", "MOCK.voice('review')", false],
  ["2-voice-error", "client", "MOCK.voice('error')", false],
  ["3-tour-0-welcome", "client", "MOCK.tour(0)", false],
  ["3-tour-1-tally", "client", "MOCK.tour(1)", false],
  ["3-tour-2-bank", "client", "MOCK.tour(2)", false],
  ["3-tour-3-gst", "client", "MOCK.tour(3)", false],
  ["3-tour-4-ask", "client", "MOCK.tour(4)", false],
  ["4-status-help-link", "#/help", "MOCK.help('ok')", false],
  ["4-status-all-working", "#/help", "MOCK.status('ok')", true],
  ["4-status-incident", "#/help", "MOCK.status('incident')", true],
];

async function scene(br, opt, tag, [name, where, draw, full]) {
  const ctx = await br.newContext({ ...opt, bypassCSP: true }), p = await ctx.newPage(), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto(URL); await p.waitForFunction(() => typeof doAct === "function" && typeof S === "object" && S && S.firm, null, { timeout: 30000 });
  await p.evaluate(() => { if (signInNeeded()) doAct("useOffline"); }); await p.waitForTimeout(1500);
  // a made-up firm; a made-up client for the client pages (kept in this browser context only, thrown away after)
  await p.evaluate(async (where) => {
    S.firm.firmName = "Demo Associates"; try { Store.saveFirm(); } catch (e) { /* offline */ }
    if (where === "client") { const c = newCompany({ name: "Sunrise Demo Traders Pvt Ltd", gstin: "27AAACD1234F1Z5" }); S.companies[c.id] = c; await openCompany(c.id); }
    else location.hash = where;
  }, where);
  await p.waitForTimeout(2500);
  // the "Saved here" line can carry this computer's words; a mockup shows none
  await p.addStyleTag({ content: "[data-pc-label],[data-trust-line]{visibility:hidden}" });
  await p.addStyleTag({ path: ASST_CSS }); await p.addStyleTag({ path: path.join(HERE, "mock.css") });
  await p.addScriptTag({ path: path.join(HERE, "mocks.js") });
  await p.evaluate(draw); await p.waitForTimeout(600);
  const file = path.join(OUT, `${name}-${tag}.png`);
  await p.screenshot({ path: file, fullPage: !!full });
  const words = await p.evaluate(() => document.body.innerText);
  if (/\\|DESKTOP-|LAPTOP-/.test(words)) errs.push("a computer name or Windows login is on the page");
  await ctx.close();
  console.log((errs.length ? "WARN " : "ok   ") + file + (errs.length ? "  " + errs.slice(0, 2).join(" | ") : ""));
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const br = await chromium.launch();
  for (const s of SCENES) {
    if (ONLY && !s[0].includes(ONLY)) continue;
    for (const [tag, o] of [["desktop", { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }], ["phone", { ...devices["iPhone 14"] }]])
      await scene(br, o, tag, s).catch((e) => console.log("FAIL " + s[0] + "-" + tag + "  " + String(e.message).split("\n")[0]));
  }
  await br.close();
})();
