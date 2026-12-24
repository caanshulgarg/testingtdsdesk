// next-tax-use2: the live tax rules (tax_rates, migration 271) for the cloud's functions, read once a run through the
// service role and answered by server/_shared/taxrules.js, as the app's app/src/lib/taxRates.js answers them. A run that
// cannot read them (a cloud without migration 271, a failed read) answers with the built-in values, as the app does.
// The run puts what this gives on globalThis.TaxRates (useTaxRates), where server/_shared/gst3b.js, match2b.js,
// nightchecks.js and dailyjournals.js look for it, as they do in the app.
import { taxRules } from "./taxrules.js";

const AREAS = ["gst", "tds_tcs"];
const VALUE = ["rate_pct", "notification", "hsn_text", "section_old", "payee_type", "verified"];
const PAGE = 1000;   // PostgREST's usual max-rows: read page by page

// rest(path) -> the JSON of a GET with the service role (each function's own rest helper)
export async function loadTaxRates(rest) {
  let rows = null;
  try {
    const out = {};
    for (const a of AREAS) {
      const list = [];
      for (let off = 0; off < 50 * PAGE; off += PAGE) {
        const page = await rest("/rest/v1/tax_rates?select=code,item,effective_from,effective_to,status," + VALUE.map((k) => k + ":value->" + k).join(",") +
          "&area=eq." + a + "&status=neq.undone&order=id.asc&limit=" + PAGE + "&offset=" + off);
        if (!Array.isArray(page)) throw new Error("tax_rates: not a list");
        page.forEach((r) => list.push({ code: r.code, item: r.item, effective_from: r.effective_from, effective_to: r.effective_to, status: r.status, value: Object.fromEntries(VALUE.map((k) => [k, r[k]])) }));
        if (page.length < PAGE) break;
      }
      out[a] = list;
    }
    rows = out;
  } catch (e) { rows = null; /* built-in values */ }
  const day = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  return Object.assign(taxRules((area) => (rows ? rows[area] || [] : null)), {
    source: () => (rows ? "live" : "built-in"),
    sig: () => (rows ? "live " + day : ""),
  });
}

// the run's rules on globalThis.TaxRates: read at the start of each run (a request), so a warm worker never keeps a
// day's rules into the next
export async function useTaxRates(rest) {
  const t = await loadTaxRates(rest);
  globalThis.TaxRates = t;
  return t;
}
