// The last 7 days of a newly linked company read (the owner's plan "A new CA firm sees value in 10 minutes", step 2; next-autolink).
// FinCom's cloud says it (migration 265: tally_first_week(book) -> {days, read, skipped, done, doneAt, ledgersAt}); the moment
// it says done, ONE event for the client, once per page load:
//   window "fincom:first-week"  detail {client, book, doneAt, ledgersAt}   (the health check opens on it; time-to-first-value
//                                                                          records doneAt: the time the last of the 7 days was read)
//   S.firstWeek[client] = doneAt                                           (the same, for a page drawn later)
// A cloud without 265: null, nothing said (asked again after 10 minutes).
const AT = {}, OFF = { at: 0 };
const missing = (e) => /PGRST202|Could not find the function|schema cache|does not exist|\b404\b/i.test(String((e && e.message) || e));

export function weekOf(cid) { return (AT[cid] && AT[cid].w) || null; }

// read again when older than `every` ms (one call in flight a client); the answer through weekOf, the drawing told by `done`
export function askWeek(cid, book, every = 10000, done = () => {}) {
  if (!cid || !book || typeof TCloud !== "object" || !TCloud.rpc || Date.now() - OFF.at < 600000) return;
  const x = (AT[cid] = AT[cid] || { at: 0, busy: false, w: null });
  if (x.busy || Date.now() - x.at < every) return;
  x.busy = true;
  TCloud.rpc("tally_first_week", { p_book: book }).then((w) => {
    if (w && w.ok) { x.w = Object.assign({ book }, w); tell(cid, book, w); }
  }, (e) => { if (missing(e)) OFF.at = Date.now(); }).finally(() => { x.at = Date.now(); x.busy = false; done(); });
}

function tell(cid, book, w) {
  if (!w.done || !w.doneAt || typeof S !== "object") return;
  S.firstWeek = S.firstWeek || {};
  if (S.firstWeek[cid]) return;
  S.firstWeek[cid] = w.doneAt;
  try { window.dispatchEvent(new CustomEvent("fincom:first-week", { detail: { client: cid, book, doneAt: w.doneAt, ledgersAt: w.ledgersAt || null } })); } catch (e) { /* no window: S.firstWeek says it */ }
}

// "Last 7 days done · year 38%" / "Last 7 days: 3 of 7 days read" / "Reading the ledger list…"; pct: the bar's width
export function weekWords(w, yearPct) {
  if (!w || !w.period) return { words: "Reading the ledger list…", pct: 0 };
  if (w.done) return { words: "Last 7 days done · year " + Math.max(0, Math.min(100, Math.round(Number(yearPct) || 0))) + "%", pct: Math.max(0, Math.min(100, Number(yearPct) || 0)) };
  const n = Number(w.days) || 0, r = Number(w.read) || 0;
  if (!n) return { words: "Reading the year · " + Math.round(Number(yearPct) || 0) + "%", pct: Number(yearPct) || 0 };
  return { words: (w.ledgersAt ? "Ledgers in · " : "Reading the ledger list · ") + "last 7 days: " + r + " of " + n + " days read", pct: Math.round((r * 100) / n) };
}
