// The live tax rules (migration 271's tax_rates, kept up to date from the government's notifications by the tax-watch
// job) for FinCom. next-tax-use, phase 1: the checks' warnings. Phase 2 (next-tax-use2): the rate lists a posted or filed
// GST rate is chosen from (slabsOn, through Books.slabsOn in server/_shared/gst3b.js), only where a rule changes them and
// never for a month whose GST return is filed. The rules are read once a session and day for each area and kept here;
// until they are in, or when they cannot be read (offline, signed out, a cloud without migration 271), the built-in values
// answer (source() says which), so no screen ever waits for them. The legacy scripts reach this as the global TaxRates.
// The answers themselves are server/_shared/taxrules.js's, the same the cloud's functions give (server/_shared/taxrates.js).
import { GST_RATE_CHANGE, isoDay, today, taxRules } from "../../../server/_shared/taxrules.js";
export { GST_RATE_CHANGE, isoDay };
const AREAS = ["gst", "tds_tcs"];

const st = { day: "", rows: null, busy: null, failedAt: 0 };
export function reset() { st.day = ""; st.rows = null; st.busy = null; st.failedAt = 0; }

// the rows of one area, every rule (FinCom's cloud: tax_rates is readable by anyone signed in), only the fields used
// (not the whole value), put back in the shape of a row
const VALUE = ["rate_pct", "notification", "hsn_text", "section_old", "payee_type", "verified"];
const fetchRows = (area) => TCloud.restPages("tax_rates?select=code,item,effective_from,effective_to,status," + VALUE.map((k) => k + ":value->" + k).join(",") + "&area=eq." + area + "&status=neq.undone&order=id.asc")
  .then((rows) => (rows || []).map((r) => ({ code: r.code, item: r.item, effective_from: r.effective_from, effective_to: r.effective_to, status: r.status, value: Object.fromEntries(VALUE.map((k) => [k, r[k]])) })));
const canFetch = () => typeof TCloud === "object" && typeof Cloud === "object" && Cloud.on();

// read every area once for the day; never throws. fetch(area) -> rows (tests pass their own)
export function load(fetch, day) {
  const d = day || today();
  if (st.rows && st.day === d) return Promise.resolve(true);
  if (st.busy) return st.busy;
  st.busy = Promise.all(AREAS.map((a) => Promise.resolve(fetch(a)).then((r) => [a, Array.isArray(r) ? r : []])))
    .then((list) => { st.rows = Object.fromEntries(list); st.day = d; st.failedAt = 0; return true; }, () => { st.failedAt = Date.now(); return false; })
    .finally(() => { st.busy = null; });
  return st.busy;
}
// on any question: read the rules in the background if they are not in for today (a failure tried again after 15 minutes)
function kick() {
  if ((st.rows && st.day === today()) || st.busy || Date.now() - st.failedAt < 15 * 60e3 || !canFetch()) return;
  load(fetchRows).then((done) => { if (done && typeof render === "function") try { render(); } catch (e) { /* a screen not up yet */ } });
}
const rowsOf = (area) => { kick(); return (st.rows && st.rows[area]) || null; };
export const source = () => (st.rows ? "live" : "built-in");
// the rules' state, for the keys a figure worked out from them is kept by (Books.rateSig)
export const sig = () => (st.rows ? "live " + st.day : "");

const R = taxRules(rowsOf);
export const { gstSlabsOn, slabsOn, gstRateFor, rcmOn, tdsRuleFor, hsnRateWarning, rateNotInForce } = R;

const api = { GST_RATE_CHANGE, load, reset, source, sig, isoDay, gstSlabsOn, slabsOn, gstRateFor, rcmOn, tdsRuleFor, hsnRateWarning, rateNotInForce };
if (typeof globalThis === "object") globalThis.TaxRates = api;
export default api;
