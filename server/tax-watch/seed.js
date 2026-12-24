// The tax rules FinCom starts from: CSV files (from the research on the official sites) turned into one SQL file of
// tax_rates rows (created_by 'seed') and the tax_sources the watcher reads. Safe to run twice: a rule already there (same
// area, code, item, start date and value, the date checked aside) is not added again, so two rules for one code that
// differ only in their value (one HSN, two rates by description) are both kept; a source already there (same name) is
// kept as it is.
//   node server/tax-watch/seed.js <folder with the CSVs> > seed.sql      (the owner runs seed.sql, staging first)
// Files loaded (LOAD_NOW; any missing one is skipped): tds_tcs.csv, gst_rates.csv, gst_rcm.csv, gst_nil.csv, income_tax.csv,
// payroll_dues.csv.
// A row is verified (value.verified true) only when its source_quality is 'official' or 'primary' and its source_url is
// on a .gov.in or .nic.in host; anything else ('secondary', 'primary_bill': the Finance Bill as introduced) is loaded
// with verified false, and tax_rate_at ignores it. A row with no start date is loaded from its checked_on day, not
// verified (start_date_unknown); one with no start date but an end date (a past rule) is left out and named on stderr.
// Codes: GST one row a code printed in the HSN/SAC cell, digits only ("0101 21 00, 0101 29" -> 01012100 and 010129;
// "0910 [other than 0910 11 10" -> 0910, the cell kept as value.hsn_text); a cell with no code ("Any chapter") ->
// "any:" + the description. Reverse charge: "rcm:" + the code. Exemptions (gst_nil.csv): "nil:" + the code. TDS/TCS the new section, else the old; income tax the
// item; payroll the item, professional tax "pt:<state>" (pt:MH; several slab rows a state are kept as several rules).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isGovernment } from "./hosts.js";

// The official listing pages (checked from here 23-Dec-2026; see the commit messages for which loaded). CBIC lists GST
// notifications and circulars only through the JSON behind taxinformation.cbic.gov.in (cbic.ts reads it).
const CBIC_API = "https://taxinformation.cbic.gov.in/api/";
const cbicCategory = (c) => CBIC_API + "cbic-notification-msts/fetchNotificationByCategory/1000001/" + encodeURIComponent(c).replace(/%28/g, "(").replace(/%29/g, ")");
export const SOURCES = [
  { name: "CBIC GST: Central Tax notifications", area: "gst", kind: "notification", list_url: cbicCategory("Central Tax") },
  { name: "CBIC GST: Central Tax (Rate) notifications", area: "gst", kind: "notification", list_url: cbicCategory("Central Tax (Rate)") },
  { name: "CBIC GST: Integrated Tax (Rate) notifications", area: "gst", kind: "notification", list_url: cbicCategory("Integrated Tax (Rate)") },
  { name: "CBIC GST: Compensation Cess notifications", area: "gst", kind: "notification", list_url: cbicCategory("Compensation Cess") },
  { name: "CBIC GST: circulars", area: "gst", kind: "circular", list_url: CBIC_API + "cbic-circular-msts/fetchAllCircularsByTaxId/1000001" },
  { name: "GST Council: press releases", area: "gst", kind: "press", list_url: "https://gstcouncil.gov.in/archive-press-release" },
  { name: "Income Tax Department: notifications", area: "income_tax", kind: "notification", list_url: "https://incometaxindia.gov.in/Pages/communications/notifications.aspx" },
  { name: "Income Tax Department: circulars", area: "income_tax", kind: "circular", list_url: "https://incometaxindia.gov.in/Pages/communications/circulars.aspx" },
  { name: "Income Tax e-filing portal: latest news", area: "income_tax", kind: "notification", list_url: "https://www.incometax.gov.in/iec/foportal/latest-news" },
  { name: "EPFO: circulars", area: "payroll", kind: "circular", list_url: "https://www.epfindia.gov.in/site_en/circulars.php" },
  { name: "ESIC: circulars", area: "payroll", kind: "circular", list_url: "https://www.esic.gov.in/circulars" },
];

// RFC 4180: quoted fields, "" inside quotes, commas and line breaks inside quotes; blank lines skipped
export function parseCsv(text) {
  const rows = []; let row = [], f = "", q = false;
  const s = String(text).replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"' && s[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && s[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; }
    else f += c;
  }
  if (f !== "" || row.length) { row.push(f); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim() !== ""));
  if (!head) return [];
  const keys = head.map((h) => h.trim().toLowerCase());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}

const day = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || "") && !Number.isNaN(Date.parse(s)) ? s : null;
// "50,000" -> 50000; "" -> undefined; text stays text
const num = (s) => { const t = String(s ?? "").replace(/[,₹\s]/g, "").replace(/%$/, ""); return t === "" ? undefined : /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : String(s).trim(); };
const yes = (s) => /^(y|yes|true|1)$/i.test(String(s || "").trim());
const drop = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ""));
const verified = (r) => ["official", "primary"].includes(String(r.source_quality || "").toLowerCase()) && isGovernment(r.source_url);
const meta = (r) => ({ verified: verified(r), source_quality: r.source_quality || undefined, checked_on: day(r.checked_on) || undefined });
// a value column of income tax and payroll: "4%" is a rate, a number is an amount, anything else is kept as text
const valueOf = (raw) => { const n = num(raw); return typeof n === "number" ? (/%\s*$/.test(raw) ? { rate_pct: n } : { amount_inr: n }) : { value_text: raw }; };

// the codes printed in an HSN/SAC cell: digit groups, before any "[other than" / "(except" (an exclusion is not a code)
export function hsnCodes(cell) {
  const t = String(cell || "").replace(/\s+/g, " ").trim();
  if (/\bany\b[^,]*chapter/i.test(t)) return [];
  const head = t.split(/[[(]\s*(?:other than|except)\b/i)[0];
  return [...new Set([...head.matchAll(/\d{2,}(?: \d{2,})*/g)].map((m) => m[0].replace(/ /g, "")))];
}
const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
const gstCodes = (r, item) => { const c = hsnCodes(r.hsn_sac); return c.length ? c : ["any:" + slug(item)]; };
const gstItem = (r) => r.description || r.conditions || r.hsn_sac;

// a state's short code (vehicle-style); a two-letter code is kept as it is
const STATES = { "andhra pradesh": "AP", assam: "AS", delhi: "DL", gujarat: "GJ", haryana: "HR", karnataka: "KA", kerala: "KL", "madhya pradesh": "MP",
  maharashtra: "MH", odisha: "OD", "tamil nadu": "TN", telangana: "TG", "uttar pradesh": "UP", "west bengal": "WB", punjab: "PB", rajasthan: "RJ", bihar: "BR" };
const stateCode = (s) => /^[A-Z]{2}$/.test(String(s || "").trim()) ? s.trim() : STATES[String(s || "").trim().toLowerCase()] || slug(s);
const ALL_INDIA = (s) => !s || /^all india$/i.test(String(s).trim());
// professional tax "pt:<state>", labour welfare fund "lwf:<state>"; another state rule "<state>:<item>"; central: the item
const payrollCode = (r) => ALL_INDIA(r.state) ? r.item
  : /professional tax/i.test(r.item) ? "pt:" + stateCode(r.state) : /labour welfare|\blwf\b/i.test(r.item) ? "lwf:" + stateCode(r.state) : stateCode(r.state) + ":" + r.item;

const MAP = {
  "tds_tcs.csv": (r) => ({ area: "tds_tcs", codes: [r.section_new || r.section_old], item: [r.nature, r.payee_type && r.payee_type !== "any" ? r.payee_type : ""].filter(Boolean).join(" — "),
    value: drop({ rate_pct: num(r.rate_pct), rate_no_pan_pct: num(r.rate_no_pan_pct), threshold_single_inr: num(r.threshold_single_inr), threshold_aggregate_inr: num(r.threshold_aggregate_inr),
      conditions: r.conditions, kind: r.kind, act: r.act, section_new: r.section_new, section_old: r.section_old, payee_type: r.payee_type, ...meta(r) }) }),
  "gst_rates.csv": (r) => ({ area: "gst", codes: gstCodes(r, gstItem(r)), item: gstItem(r),
    value: drop({ rate_pct: num(r.rate_pct), cess_pct: num(r.cess_pct), conditions: r.conditions, rcm: yes(r.rcm), kind: r.kind, notification: r.notification, hsn_text: r.hsn_sac, ...meta(r) }) }),
  // id, kind, sl_no, hsn_sac, description, supplier, recipient, effective_from, effective_to, notification, source_url, source_quality, checked_on, notes
  "gst_rcm.csv": (r) => ({ area: "gst", codes: gstCodes(r, gstItem(r)).map((c) => "rcm:" + c), item: gstItem(r),
    value: drop({ rcm: true, supplier: r.supplier, recipient: r.recipient, kind: r.kind, notification: r.notification, notes: r.notes, research_id: r.id, hsn_text: r.hsn_sac, ...meta(r) }) }),
  // exemptions (12/2017-CT(R)): gst_rates.csv's columns, each code "nil:" + the code, so no GST rate lookup reads them
  "gst_nil.csv": (r) => { const x = MAP["gst_rates.csv"](r); return { ...x, codes: x.codes.map((c) => "nil:" + c) }; },
  "income_tax.csv": (r) => ({ area: "income_tax", codes: [r.item], item: r.applies_to || r.item, value: drop({ ...valueOf(r.value), applies_to: r.applies_to, ...meta(r) }) }),
  "payroll_dues.csv": (r) => ({ area: "payroll", codes: [payrollCode(r)], item: r.applies_to || r.item, value: drop({ ...valueOf(r.value), applies_to: r.applies_to, state: r.state, ...meta(r) }) }),
};

export const LOAD_NOW = ["tds_tcs.csv", "gst_rates.csv", "gst_rcm.csv", "gst_nil.csv", "income_tax.csv", "payroll_dues.csv"];
export function rowsFrom(dir, files = LOAD_NOW) {
  const rows = [], skipped = [];
  for (const file of files) {
    const map = MAP[file];
    const p = path.join(dir, file);
    if (!fs.existsSync(p)) { skipped.push(file + ": no file"); continue; }
    parseCsv(fs.readFileSync(p, "utf8")).forEach((r, i) => {
      const x = map(r);
      let from = day(r.effective_from);
      // no start date: a rule still in force is kept, from the day it was checked and not verified (tax_rate_at ignores
      // it until a person sets its date); a past rule (it has an end date) cannot be placed and is left out
      if (!from && !day(r.effective_to) && day(r.checked_on)) { from = day(r.checked_on); x.value = { ...x.value, verified: false, start_date_unknown: true }; }
      if (!from || !x.codes[0] || !x.item) { skipped.push(file + " row " + (i + 2) + ": no start date, code or item (" + (x.codes[0] || "") + ")"); return; }
      for (const code of x.codes) rows.push({ area: x.area, code: code.slice(0, 200), item: x.item.slice(0, 500), value: x.value, effective_from: from, effective_to: day(r.effective_to), source_url: r.source_url || null });
    });
  }
  // shortcut: a missing file shows as a skipped line, not an error; the research files are still being written
  return { rows, skipped: skipped.filter((s) => !/: no file$/.test(s)), missing: skipped.filter((s) => /: no file$/.test(s)) };
}

const lit = (v) => v === null || v === undefined ? "null" : "'" + String(v).replace(/'/g, "''") + "'";
export function buildSql(dir, files = LOAD_NOW) {
  const { rows } = rowsFrom(dir, files);
  const out = ["-- tax-watch seed: made by server/tax-watch/seed.js; safe to run twice.", "begin;", "set local lock_timeout = '10s';", ""];
  out.push("insert into public.tax_sources (name, area, kind, list_url, active) values");
  out.push(SOURCES.map((s) => "  (" + [s.name, s.area, s.kind, s.list_url].map(lit).join(", ") + ", " + (s.active !== false) + ")").join(",\n"));
  out.push("on conflict (name) do nothing;", "");
  for (let i = 0; i < rows.length; i += 500) {
    out.push("insert into public.tax_rates (area, code, item, value, effective_from, effective_to, source_url, status, created_by)");
    out.push("select v.area, v.code, v.item, v.value::jsonb, v.f::date, v.t::date, v.u, 'active', 'seed' from (values");
    out.push(rows.slice(i, i + 500).map((r) => "  (" + [r.area, r.code, r.item, JSON.stringify(r.value), r.effective_from, r.effective_to, r.source_url].map(lit).join(", ") + ")").join(",\n"));
    out.push(") v(area, code, item, value, f, t, u)");
    out.push("where not exists (select 1 from public.tax_rates x where x.area = v.area and x.code = v.code and x.item = v.item and x.effective_from = v.f::date\n" +
      "                    and (x.value - 'checked_on') = (v.value::jsonb - 'checked_on'));", "");
  }
  out.push("commit;", "");
  return out.join("\n");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const dir = process.argv[2];
  if (!dir) { console.error("usage: node server/tax-watch/seed.js <folder with the CSVs> > seed.sql"); process.exit(2); }
  const { rows, skipped, missing } = rowsFrom(dir);
  for (const a of [...new Set(rows.map((r) => r.area))]) {
    const n = rows.filter((r) => r.area === a), v = n.filter((r) => r.value.verified).length;
    console.error(a + ": " + n.length + " rules, " + v + " verified, " + (n.length - v) + " not verified");
  }
  for (const s of [...missing, ...skipped]) console.error("skipped: " + s);
  console.error(rows.length + " rules, " + rows.filter((r) => !r.value.verified).length + " not verified");
  process.stdout.write(buildSql(dir));
}
