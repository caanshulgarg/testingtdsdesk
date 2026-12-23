// The tax rules FinCom starts from: CSV files (from the research on the official sites) turned into one SQL file of
// tax_rates rows (created_by 'seed') and the tax_sources the watcher reads. Safe to run twice: a rule already there (same
// area, code, item and start date) is not added again; a source already there (same name) is kept as it is.
//   node server/tax-watch/seed.js <folder with the CSVs> > seed.sql      (the owner runs seed.sql, staging first)
// Files (any may be missing; it is skipped): tds_tcs.csv, gst_rates.csv, gst_rcm.csv, income_tax.csv, payroll_dues.csv.
// A row is not verified (value.verified false; tax_rate_at ignores it) when its source_quality is 'secondary' or its
// source_url is not on a .gov.in or .nic.in host. A row with no valid effective_from is left out and named on stderr.
// Codes: GST the HSN/SAC; reverse charge "rcm:" + the HSN/SAC (or the description when there is none); TDS/TCS the new
// section, else the old; income tax the item; payroll the item, with "<state>:" in front when a state is given.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isGovernment } from "./hosts.js";

// The official listing pages (checked from here 23-Dec-2026; see the commit message for which loaded). CBIC's are off:
// CBIC now lists GST notifications and circulars only on taxinformation.cbic.gov.in, a page built by script (one page for
// every kind, chosen on the page), which the table reader cannot read; turn them on once a reader for that feed exists.
export const SOURCES = [
  { name: "CBIC GST: Central Tax notifications", area: "gst", kind: "notification", list_url: "https://taxinformation.cbic.gov.in/content-page/explore-notification", active: false },
  { name: "CBIC GST: Central Tax (Rate) notifications", area: "gst", kind: "notification", list_url: "https://taxinformation.cbic.gov.in/content-page/explore-notification", active: false },
  { name: "CBIC GST: Integrated Tax (Rate) notifications", area: "gst", kind: "notification", list_url: "https://taxinformation.cbic.gov.in/content-page/explore-notification", active: false },
  { name: "CBIC GST: circulars", area: "gst", kind: "circular", list_url: "https://taxinformation.cbic.gov.in/content-page/explore-circular", active: false },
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
const verified = (r) => String(r.source_quality || "").toLowerCase() !== "secondary" && isGovernment(r.source_url);
const meta = (r) => ({ verified: verified(r), source_quality: r.source_quality || undefined, checked_on: day(r.checked_on) || undefined });
// a value column of income tax and payroll: "4%" is a rate, a number is an amount, anything else is kept as text
const valueOf = (raw) => { const n = num(raw); return typeof n === "number" ? (/%\s*$/.test(raw) ? { rate_pct: n } : { amount_inr: n }) : { value_text: raw }; };

const MAP = {
  "tds_tcs.csv": (r) => ({ area: "tds_tcs", code: r.section_new || r.section_old, item: [r.nature, r.payee_type && r.payee_type !== "any" ? r.payee_type : ""].filter(Boolean).join(" — "),
    value: drop({ rate_pct: num(r.rate_pct), rate_no_pan_pct: num(r.rate_no_pan_pct), threshold_single_inr: num(r.threshold_single_inr), threshold_aggregate_inr: num(r.threshold_aggregate_inr),
      conditions: r.conditions, kind: r.kind, act: r.act, section_new: r.section_new, section_old: r.section_old, payee_type: r.payee_type, ...meta(r) }) }),
  "gst_rates.csv": (r) => ({ area: "gst", code: r.hsn_sac, item: r.description,
    value: drop({ rate_pct: num(r.rate_pct), cess_pct: num(r.cess_pct), conditions: r.conditions, rcm: yes(r.rcm), kind: r.kind, notification: r.notification, ...meta(r) }) }),
  "gst_rcm.csv": (r) => ({ area: "gst", code: "rcm:" + (r.hsn_sac || String(r.description || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60)), item: r.description,
    value: drop({ rate_pct: num(r.rate_pct), cess_pct: num(r.cess_pct), conditions: r.conditions, rcm: true, kind: r.kind, notification: r.notification, ...meta(r) }) }),
  "income_tax.csv": (r) => ({ area: "income_tax", code: r.item, item: r.applies_to || r.item, value: drop({ ...valueOf(r.value), applies_to: r.applies_to, ...meta(r) }) }),
  "payroll_dues.csv": (r) => ({ area: "payroll", code: (r.state ? r.state + ":" : "") + r.item, item: r.applies_to || r.item, value: drop({ ...valueOf(r.value), applies_to: r.applies_to, state: r.state, ...meta(r) }) }),
};

export function rowsFrom(dir) {
  const rows = [], skipped = [];
  for (const [file, map] of Object.entries(MAP)) {
    const p = path.join(dir, file);
    if (!fs.existsSync(p)) { skipped.push(file + ": no file"); continue; }
    parseCsv(fs.readFileSync(p, "utf8")).forEach((r, i) => {
      const x = map(r), from = day(r.effective_from);
      if (!from || !x.code || !x.item) { skipped.push(file + " row " + (i + 2) + ": no start date, code or item (" + (x.code || "") + ")"); return; }
      rows.push({ ...x, code: x.code.slice(0, 200), item: x.item.slice(0, 500), effective_from: from, effective_to: day(r.effective_to), source_url: r.source_url || null });
    });
  }
  // shortcut: a missing file shows as a skipped line, not an error; the research files are still being written
  return { rows, skipped: skipped.filter((s) => !/: no file$/.test(s)), missing: skipped.filter((s) => /: no file$/.test(s)) };
}

const lit = (v) => v === null || v === undefined ? "null" : "'" + String(v).replace(/'/g, "''") + "'";
export function buildSql(dir) {
  const { rows } = rowsFrom(dir);
  const out = ["-- tax-watch seed: made by server/tax-watch/seed.js; safe to run twice.", "begin;", "set local lock_timeout = '10s';", ""];
  out.push("insert into public.tax_sources (name, area, kind, list_url, active) values");
  out.push(SOURCES.map((s) => "  (" + [s.name, s.area, s.kind, s.list_url].map(lit).join(", ") + ", " + (s.active !== false) + ")").join(",\n"));
  out.push("on conflict (name) do nothing;", "");
  for (let i = 0; i < rows.length; i += 500) {
    out.push("insert into public.tax_rates (area, code, item, value, effective_from, effective_to, source_url, status, created_by)");
    out.push("select v.area, v.code, v.item, v.value::jsonb, v.f::date, v.t::date, v.u, 'active', 'seed' from (values");
    out.push(rows.slice(i, i + 500).map((r) => "  (" + [r.area, r.code, r.item, JSON.stringify(r.value), r.effective_from, r.effective_to, r.source_url].map(lit).join(", ") + ")").join(",\n"));
    out.push(") v(area, code, item, value, f, t, u)");
    out.push("where not exists (select 1 from public.tax_rates x where x.area = v.area and x.code = v.code and x.item = v.item and x.effective_from = v.f::date);", "");
  }
  out.push("commit;", "");
  return out.join("\n");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const dir = process.argv[2];
  if (!dir) { console.error("usage: node server/tax-watch/seed.js <folder with the CSVs> > seed.sql"); process.exit(2); }
  const { rows, skipped, missing } = rowsFrom(dir);
  for (const s of [...missing, ...skipped]) console.error("skipped: " + s);
  console.error(rows.length + " rules, " + rows.filter((r) => !r.value.verified).length + " not verified");
  process.stdout.write(buildSql(dir));
}
