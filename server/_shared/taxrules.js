// The live tax rules (migration 271's tax_rates, kept up to date from the government's notifications by the tax-watch
// job), answered from the rows however they were read: the app's app/src/lib/taxRates.js (a session's read) and the
// cloud's server/_shared/taxrates.js (a run's read, through the service role) both answer through taxRules here, so the
// app and the cloud work a figure out the same way. Plain JavaScript, no imports.
// Why the table and not tax_rates_in_force(area, today): a bill is checked on its own date, and a rule that has ended
// (28% on tobacco to 31-01-2026; the 1961 Act's TDS rules to 31-03-2026) is no longer "in force today". The rows are
// filtered exactly as tax_rates_in_force filters them (not undone, not verified false, effective_from <= day <=
// effective_to), here, for any day.

export const GST_RATE_CHANGE = "2025-09-22";   // GST rate rationalisation (Notification 9/2025-Central Tax (Rate))
// today's hardcoded list, every date (the fallback)
export const BUILT_IN = [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28, 40];
// before 22-09-2025 the research holds only a few rules (56): the rates of that time come built-in, the live ones added
const BEFORE = [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28];
// rates of schemes, not of an HSN, valid any day: 0.1% to a merchant exporter (40/2017-CT(R)), 1% on affordable housing
const SCHEMES = [0, 0.1, 1];

// "2026-10-01", "20261001" (Tally) or "01-10-2026" -> "2026-10-01"; anything else: today
export const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);   // India's day
export function isoDay(d) {
  const s = String(d == null ? "" : d).trim();
  let m = s.match(/^(\d{4})-?(\d{2})-?(\d{2})/); if (m) return m[1] + "-" + m[2] + "-" + m[3];
  m = s.match(/^(\d{2})[-/.](\d{2})[-/.](\d{4})$/); if (m) return m[3] + "-" + m[2] + "-" + m[1];
  return today();
}
const counts = (r) => r.status !== "undone" && (r.value || {}).verified !== false;
export const inForce = (r, d) => r.effective_from <= d && (!r.effective_to || r.effective_to >= d) && counts(r);
const rateOf = (r) => { const v = (r.value || {}).rate_pct; return typeof v === "number" && isFinite(v) ? v : null; };
const same = (a, b) => Math.abs(a - b) < 1e-9;
const ddmmyyyy = (d) => d.slice(8, 10) + "-" + d.slice(5, 7) + "-" + d.slice(0, 4);
const overlap = (a, b) => a.effective_from <= (b.effective_to || "9999") && b.effective_from <= (a.effective_to || "9999");
const oldSec = (s) => String(s || "").replace(/\s.*$/, "").replace(/-/g, "").toUpperCase();

// rowsOf(area) -> the area's rows, or null while there are none to go by (not read yet, or could not be)
export function taxRules(rowsOf) {
  // the GST rates in force on a day (the document's date)
  function gstSlabsOn(date) {
    const rows = rowsOf("gst"), d = isoDay(date);
    const live = (rows || []).filter((r) => !/^(rcm|any|nil):/.test(r.code) && inForce(r, d) && rateOf(r) !== null);
    // (no rules, or none in force that day: an empty answer is no answer, the built-in list)
    if (!live.length) return BUILT_IN.slice();
    const set = new Set(SCHEMES.concat(d < GST_RATE_CHANGE ? BEFORE : []));
    live.forEach((r) => set.add(rateOf(r)));
    return [...set].sort((a, b) => a - b);
  }

  // next-tax-use2: the list a posted or filed rate is chosen from (snapped to) on a document's date. The caller's own
  // list, the one it has always used, changed only where the live rules change it:
  //   - an own rate goes once every rule at that rate has ended before the date (28% after 31-01-2026); never a scheme's
  //     rate, nor before 22-09-2025 a rate of that time, nor a rate no rule has (the rules are not every HSN);
  //   - a rate the built-in list does not have comes in on the days a rule at it is in force (a new rate notified).
  // A rule only ever moves documents dated on or after its effective_from (or after its effective_to). own, as it is:
  // when the rules are not in, or filed (the document's month has a GST return filed: a filed figure never moves).
  const cache = { rows: null, m: new Map() };
  function slabsOn(date, own, filed) {
    const rows = rowsOf("gst"), list = own || BUILT_IN;
    // (filed: a boolean, or a function asked only when the rules change the list that day)
    if (filed === true || !rows || !rows.length) return list.slice();
    const d = isoDay(date), key = d + "|" + list.join(",");
    if (cache.rows !== rows) { cache.rows = rows; cache.m = new Map(); }
    const moved = (out) => (out.length !== list.length || out.some((x, i) => !same(x, list[i]))) && !(typeof filed === "function" && filed());
    if (cache.m.has(key)) { const out = cache.m.get(key); return moved(out) ? out.slice() : list.slice(); }
    const gst = rows.filter((r) => !/^(rcm|any|nil):/.test(r.code) && counts(r) && rateOf(r) !== null);
    const at = (x) => gst.filter((r) => same(rateOf(r), x));
    const ended = (x) => { const a = at(x); return a.length > 0 && a.every((r) => r.effective_to && r.effective_to < d); };
    const kept = list.filter((x) => SCHEMES.some((s) => same(s, x)) || (d < GST_RATE_CHANGE && BEFORE.some((s) => same(s, x))) || !ended(x));
    const added = [];
    gst.forEach((r) => { const x = rateOf(r); if (inForce(r, d) && !BUILT_IN.some((s) => same(s, x)) && !list.some((s) => same(s, x)) && !added.some((s) => same(s, x))) added.push(x); });
    const out = added.length ? kept.concat(added).sort((a, b) => a - b) : kept;
    cache.m.set(key, out);
    return moved(out) ? out.slice() : list.slice();
  }

  // the rules for an HSN/SAC on a day: those of the longest code (4 digits or more) the HSN starts with. A rate-0 rule
  // (an exemption: 12/2017-CT(R) entries are seeded as nil:<sac>, but a plain one too) holds its code's length and never
  // answers: an exemption is for named suppliers or uses ("Fair Price Shops"), not the SAC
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
    if (prefix === "") out = out.filter((r) => rateOf(r) !== 0);
    // a heading's rule that leaves some of it out ("0910 [other than 0910 11 10]") does not answer for a longer HSN
    return out.some((r) => r.code.length - prefix.length < h.length && /other than|except/i.test((r.value || {}).hsn_text || "")) ? out.concat([null]) : out;
  }
  const one = (r) => ({ rate: rateOf(r), from: r.effective_from, notification: (r.value || {}).notification || "", code: r.code, item: r.item, rule: r });

  // the GST rate of an HSN/SAC on a day: {rate, from, notification, ...}; {several: true, rates, rules} when the rate
  // depends on the item (a description that is exactly one rule's item picks it); null when no live rule says
  function gstRateFor(hsn, date, description) {
    let rules = hsnRules("", hsn, date);
    if (!rules.length) return null;
    const want = String(description || "").trim().toLowerCase();
    if (rules.length > 1 && want) { const m = rules.filter((r) => r && r.item.trim().toLowerCase() === want); if (m.length === 1) rules = m; }
    if (rules.length === 1 && rateOf(rules[0]) !== null) return one(rules[0]);
    const ok = rules.filter(Boolean);
    return { several: true, rates: [...new Set(ok.map(rateOf).filter((x) => x !== null))].sort((a, b) => a - b), rules: ok };
  }

  // reverse charge on a code that day (the rcm: rules): {item, from, notification, rule}, {several, rules} or null
  function rcmOn(code, date) {
    const rules = hsnRules("rcm:", code, date);
    if (!rules.length) return null;
    return rules.length === 1 ? one(rules[0]) : { several: true, rules: rules.filter(Boolean) };
  }

  // the TDS / TCS rule of a section on a day, by the 2025 Act's section ("393(1) Sl.6(i)") or the 1961 Act's ("194C",
  // "194-I"); payeeType ("resident individual/HUF", "resident other", ...) picks among a section's rules, a rule "for any"
  // payee kept when none is the payee's own. {rate, code, value, ...}, {several, rules} or null
  function tdsRuleFor(section, date, payeeType) {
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
  function wholeHeading(code) {
    const all = (rowsOf("gst") || []).filter((r) => r.code === code && counts(r));
    return all.every((r) => /^[\d\s.]+$/.test((r.value || {}).hsn_text || "") && String(r.value.hsn_text).replace(/\D/g, "") === code)
      && all.every((a, i) => all.every((b, j) => i === j || !overlap(a, b)));
  }
  function hsnRateWarning(hsn, rate, date) {
    const r = Number(rate), x = rate === "" || rate == null || !isFinite(r) || r === 0 ? null : gstRateFor(hsn, date);
    if (!x || x.several || x.rate === null || Math.abs(x.rate - r) < 0.001) return "";
    if (x.code.length < String(hsn).replace(/\D/g, "").length && !wholeHeading(x.code)) return "";
    return "GST on " + String(hsn).trim() + " is " + x.rate + "% from " + ddmmyyyy(x.from) + (x.notification ? " (Notification " + x.notification + ")" : "") + "; this bill has " + r + "%.";
  }

  // the warning on a GST rate (worked out from a document's figures) that is no rate in force on its date by the live
  // rules: "" when it is (or when the rules are not in), a 0% or blank rate never said
  function rateNotInForce(rate, date) {
    const r = Number(rate);
    if (rate === "" || rate == null || !isFinite(r) || r === 0 || !(rowsOf("gst") || []).length) return "";
    if (gstSlabsOn(date).some((x) => Math.abs(x - r) < 0.05)) return "";
    return "GST at " + r + "% is not a rate in force on " + ddmmyyyy(isoDay(date)) + " (the government's rate notifications).";
  }

  return { gstSlabsOn, slabsOn, gstRateFor, rcmOn, tdsRuleFor, hsnRateWarning, rateNotInForce };
}
