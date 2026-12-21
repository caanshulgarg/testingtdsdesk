// Getting started (the owner's plan "A new CA firm sees value in 10 minutes", step 4; the approved design Main.dc.html,
// board 1; next-health): four steps on a new firm's home (Today), each ticking itself from real state only:
//   1 Firm set up             the firm's name and address in its record (S.firm.firmName, firmAddress: Settings › Firm
//                             details, FirmSetup.jsx). FinCom keeps no state or GSTIN for the firm itself.
//   2 FinCom Bridge installed a computer of the firm whose beat says Tally is answering (TLight's devices: tally / tallyState
//                             open or busy / a company open), or time-to-first-value's tally_answering
//   3 First company linked    a client linked to its Tally company (tallyLinkOf), or time-to-first-value's company_linked
//   4 Health check seen       time-to-first-value's health_opened, or a health check opened in this browser
// The time each was done: FinCom's cloud's time-to-first-value marks (ttfv_mine, migration 266: the caller's own firm only),
// shown as the time from sign-up ("Done · 2:15"); without 266 a step just says "Done".
// startOf(facts) is pure (tests/health_test.mjs); startFacts() reads the page's state.
const DAY = 864e5;
export const STEPS = [
  { id: "firm", t: "Firm set up", todo: "Your firm’s name and address, for the header, letters and reports.", btn: "Fill in firm details" },
  { id: "bridge", t: "FinCom Bridge installed", todo: "Install it once on the computer where TallyPrime runs.", btn: "Download bridge" },
  { id: "linked", t: "Link your first Tally company", todo: "Pick the company open in Tally and FinCom reads it straight away.", btn: "Choose company" },
  { id: "health", t: "See the client’s health check", todo: "GST returns, input credit, bank lines not posted and TDS to check, on one screen.", btn: "See health check" },
];
// "2:15" (minutes and seconds) within the hour, "3 h 05 min" within two days, else days
export function sinceWords(at, from) {
  const a = Date.parse(at || ""), f = Date.parse(from || "");
  if (!a || !f) return "";
  const s = Math.max(0, Math.round((a - f) / 1000));
  if (s < 3600) return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  if (s < 2 * DAY / 1000) return Math.floor(s / 3600) + " h " + String(Math.floor((s % 3600) / 60)).padStart(2, "0") + " min";
  return Math.round(s / 86400) + " days";
}
// facts: {firm, bridge, linked, health: {done, at, words}, signedUp (iso), now (ms), hidden, cloud}
// -> {steps: [{id, t, sub, done, when, now, after, btn}], n, show}
// Shown to a firm signed in to FinCom's cloud, not hidden by its owner, with a step left, that signed up in the last 30
// days (or, its sign-up not known, has no company linked yet).
export function startOf(x) {
  const f = x || {}, cur = STEPS.findIndex((s) => !(f[s.id] || {}).done);
  const steps = STEPS.map((s, i) => {
    const v = f[s.id] || {}, done = !!v.done, since = done ? sinceWords(v.at, f.signedUp) : "";
    return { id: s.id, t: s.t, sub: (done ? v.words : v.todo) || (done ? "" : s.todo), done, when: done ? "Done" + (since ? " · " + since : "") : "",
      now: i === cur, after: !done && i !== cur && i > 0 ? "After step " + i : "", btn: !done && i === cur ? s.btn : "" };
  });
  const n = steps.filter((s) => s.done).length, now = Number(f.now) || Date.now(), up = Date.parse(f.signedUp || "");
  const fresh = up ? now - up < 30 * DAY : !(f.linked || {}).done;
  return { steps, n, show: !!f.cloud && !f.hidden && n < STEPS.length && fresh };
}

// ---------- the page's state
const MINE = { at: 0, busy: false, off: 0, v: null };
const missing = (e) => /PGRST202|Could not find the function|schema cache|does not exist|\b404\b/i.test(String((e && e.message) || e));
// FinCom's cloud's milestones of this firm (migration 266), asked at most once a minute (a cloud without 266: every 10 minutes)
export function askMine(done) {
  if (typeof TCloud !== "object" || !TCloud.rpc || MINE.busy || Date.now() - MINE.at < 60000 || Date.now() - MINE.off < 600000) return MINE.v;
  MINE.busy = true;
  Promise.resolve(TCloud.rpc("ttfv_mine", {})).then((v) => { if (v && typeof v === "object") MINE.v = v; }, (e) => { if (missing(e)) MINE.off = Date.now(); })
    .finally(() => { MINE.at = Date.now(); MINE.busy = false; if (done) done(); });
  return MINE.v;
}
// the health check opened in this browser, for this firm
export const seenKey = () => "fincom:healthSeen:" + ((typeof Cloud === "object" && Cloud.st && Cloud.st.firm) || "local");
const ls = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
export function startFacts(mine, h) {
  const m = mine || {}, firm = (typeof S === "object" && S.firm) || {}, x = h || {};
  const name = String(firm.firmName || "").trim(), addr = String(firm.firmAddress || "").trim();
  const linked = Object.values((typeof S === "object" && S.companies) || {}).filter((c) => c && !c.deleted && typeof tallyLinkOf === "function" && tallyLinkOf(c).state !== "unlinked");
  const seen = ls(seenKey());
  const open = Number(x.open) || 0;
  return {
    firm: { done: !!(name && addr), at: m.firm_set_up, words: name ? name + ", " + addr.split(/\n/)[0] : "" },
    bridge: { done: !!x.answering || !!m.tally_answering, at: m.tally_answering, words: "Tally found and answering." },
    linked: { done: linked.length > 0 || !!m.company_linked, at: m.company_linked, words: linked.length ? linked[0].name + " is linked." : "A company is linked.",
      todo: open ? "We found " + open + (open === 1 ? " company" : " companies") + " open in Tally. Pick one and FinCom reads it straight away." : "" },
    health: { done: !!m.health_opened || !!seen, at: m.health_opened || seen, words: "Opened." },
    signedUp: m.signed_up || "", now: Date.now(), hidden: !!firm.startHide, cloud: typeof Cloud === "object" && Cloud.on && Cloud.on(),
    cid: (Object.keys((typeof S === "object" && S.firstWeek) || {}).find((k) => S.companies && S.companies[k]) || (linked[0] || {}).id || ""),
  };
}
