// The live tax rules (migration 271's tax_rates, kept up to date from the government's notifications by the tax-watch
// job) for FinCom's checks. next-tax-use, phase 1: they only suggest or warn; no posted amount or filed figure reads them.
// The rules are read once a session and day for each area and kept here; until they are in, or when they cannot be read
// (offline, signed out, a cloud without migration 271), the built-in values answer (source() says which), so no screen
// ever waits for them. The legacy scripts reach this as the global TaxRates.
// Why the table and not tax_rates_in_force(area, today): a bill is checked on its own date, and a rule that has ended
// (28% on tobacco to 31-01-2026; the 1961 Act's TDS rules to 31-03-2026) is no longer "in force today". The rows are
// filtered exactly as tax_rates_in_force filters them (not undone, not verified false, effective_from <= day <=
// effective_to), here, for any day.

export const GST_RATE_CHANGE = "2025-09-22";   // GST rate rationalisation (Notification 9/2025-Central Tax (Rate))
// today's hardcoded list, every date (the fallback)
const BUILT_IN = [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28, 40];
// before 22-09-2025 the research holds only a few rules (56): the rates of that time come built-in, the live ones added
const BEFORE = [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28];
// rates of schemes, not of an HSN, valid any day: 0.1% to a merchant exporter (40/2017-CT(R)), 1% on affordable housing
const SCHEMES = [0, 0.1, 1];
const AREAS = ["gst", "tds_tcs"];

const st = { day: "", rows: null, busy: null, failedAt: 0 };
export function reset() { st.day = ""; st.rows = null; st.busy = null; st.failedAt = 0; }

// "2026-10-01", "20261001" (Tally) or "01-10-2026" -> "2026-10-01"; anything else: today
const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);   // India's day
export function isoDay(d) {
  const s = String(d == null ? "" : d).trim();
  let m = s.match(/^(\d{4})-?(\d{2})-?(\d{2})/); if (m) return m[1] + "-" + m[2] + "-" + m[3];
  m = s.match(/^(\d{2})[-/.](\d{2})[-/.](\d{4})$/); if (m) return m[3] + "-" + m[2] + "-" + m[1];
  return today();
}
const inForce = (r, d) => r.effective_from <= d && (!r.effective_to || r.effective_to >= d) && r.status !== "undone" && (r.value || {}).verified !== false;
const rateOf = (r) => { const v = (r.value || {}).rate_pct; return typeof v === "number" && isFinite(v) ? v : null; };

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

// the GST rates in force on a day (the document's date)
export function gstSlabsOn(date) {
  const rows = rowsOf("gst"), d = isoDay(date);
  const live = (rows || []).filter((r) => !/^(rcm|any):/.test(r.code) && inForce(r, d) && rateOf(r) !== null);
  // (no rules, or none in force that day: an empty answer is no answer, the built-in list)
  if (!live.length) return BUILT_IN.slice();
  const set = new Set(SCHEMES.concat(d < GST_RATE_CHANGE ? BEFORE : []));
  live.forEach((r) => set.add(rateOf(r)));
  return [...set].sort((a, b) => a - b);
}

// the rules for an HSN/SAC on a day: those of the longest code (4 digits or more) the HSN starts with
function hsnRules(prefix, hsn, date) {
  const rows = rowsOf("gst"), h = String(hsn == null ? "" : hsn).replace(/\D/g, ""), d = isoDay(date);
  if (!rows || h.length < 4) return [];
  let best = 0, out = [];
  rows.forEach((r) => {
    const c = r.code.startsWith(prefix) ? r.code.slice(prefix.length) : "";
    if (!/^\d{4,}$/.test(c) || !h.startsWith(c) || c.length < best || !inForce(r, d)) return;
    if (c.length > best) { best = c.length; out = []; }
    out.push(r);
  });
  // a heading's rule that leaves some of it out ("0910 [other than 0910 11 10]") does not answer for a longer HSN
  return out.some((r) => r.code.length - prefix.length < h.length && /other than|except/i.test((r.value || {}).hsn_text || "")) ? out.concat([null]) : out;
}
const one = (r) => ({ rate: rateOf(r), from: r.effective_from, notification: (r.value || {}).notification || "", code: r.code, item: r.item, rule: r });

// the GST rate of an HSN/SAC on a day: {rate, from, notification, ...}; {several: true, rates, rules} when the rate
// depends on the item (a description that is exactly one rule's item picks it); null when no live rule says
export function gstRateFor(hsn, date, description) {
  let rules = hsnRules("", hsn, date);
  if (!rules.length) return null;
  const want = String(description || "").trim().toLowerCase();
  if (rules.length > 1 && want) { const m = rules.filter((r) => r && r.item.trim().toLowerCase() === want); if (m.length === 1) rules = m; }
  if (rules.length === 1 && rateOf(rules[0]) !== null) return one(rules[0]);
  const ok = rules.filter(Boolean);
  return { several: true, rates: [...new Set(ok.map(rateOf).filter((x) => x !== null))].sort((a, b) => a - b), rules: ok };
}

// reverse charge on a code that day (the rcm: rules): {item, from, notification, rule}, {several, rules} or null
export function rcmOn(code, date) {
  const rules = hsnRules("rcm:", code, date);
  if (!rules.length) return null;
  return rules.length === 1 ? one(rules[0]) : { several: true, rules: rules.filter(Boolean) };
}

// the TDS / TCS rule of a section on a day, by the 2025 Act's section ("393(1) Sl.6(i)") or the 1961 Act's ("194C",
// "194-I"); payeeType ("resident individual/HUF", "resident other", ...) picks among a section's rules, a rule "for any"
// payee kept when none is the payee's own. {rate, code, value, ...}, {several, rules} or null
const oldSec = (s) => String(s || "").replace(/\s.*$/, "").replace(/-/g, "").toUpperCase();
export function tdsRuleFor(section, date, payeeType) {
  const rows = rowsOf("tds_tcs"), d = isoDay(date), s = String(section || "").trim();
  if (!rows || !s) return null;
  let rules = rows.filter((r) => inForce(r, d) && (r.code === s || oldSec((r.value || {}).section_old || r.code) === oldSec(s)));
  if (payeeType && rules.length > 1) {
    const own = rules.filter((r) => (r.value || {}).payee_type === payeeType), any = rules.filter((r) => /^(any|resident \(any\))$/.test((r.value || {}).payee_type || ""));
    rules = own.length ? own : any.length ? any : rules;
  }
  if (!rules.length) return null;
  if (rules.length > 1) return { several: true, rules };
  return Object.assign(one(rules[0]), { value: rules[0].value });
}

// the warning on a bill's item (purchase or sale) whose HSN/SAC has exactly one live rate that day and the item another;
// "" otherwise: no HSN, no live rule, several rules, a nil / exempt / blank rate (the exemption lists are not all in the
// rules), or a heading's rule for a longer HSN unless it is the heading's only rule on every date and printed as the bare
// code (no "other than", no description qualifying it)
const ddmmyyyy = (d) => d.slice(8, 10) + "-" + d.slice(5, 7) + "-" + d.slice(0, 4);
const overlap = (a, b) => a.effective_from <= (b.effective_to || "9999") && b.effective_from <= (a.effective_to || "9999");
function wholeHeading(code) {
  const all = (rowsOf("gst") || []).filter((r) => r.code === code && r.status !== "undone" && (r.value || {}).verified !== false);
  return all.every((r) => /^[\d\s.]+$/.test((r.value || {}).hsn_text || "") && String(r.value.hsn_text).replace(/\D/g, "") === code)
    && all.every((a, i) => all.every((b, j) => i === j || !overlap(a, b)));
}
export function hsnRateWarning(hsn, rate, date) {
  const r = Number(rate), x = rate === "" || rate == null || !isFinite(r) || r === 0 ? null : gstRateFor(hsn, date);
  if (!x || x.several || x.rate === null || Math.abs(x.rate - r) < 0.001) return "";
  if (x.code.length < String(hsn).replace(/\D/g, "").length && !wholeHeading(x.code)) return "";
  return "GST on " + String(hsn).trim() + " is " + x.rate + "% from " + ddmmyyyy(x.from) + (x.notification ? " (Notification " + x.notification + ")" : "") + "; this bill has " + r + "%.";
}

const api = { GST_RATE_CHANGE, load, reset, source, isoDay, gstSlabsOn, gstRateFor, rcmOn, tdsRuleFor, hsnRateWarning };
if (typeof globalThis === "object") globalThis.TaxRates = api;
export default api;
