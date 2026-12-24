// tax-watch: the tax law watcher. Twice a day (pg_cron in migration-271, 06:10 and 19:10 India time) it reads the
// government listing pages in tax_sources, keeps each new notification, circular, press release or amendment in
// tax_documents (with its sha256; CBIC's GST notifications and circulars through its JSON, cbic.ts), has Claude read
// each new document twice with two different prompts, and either applies the rate change to tax_rates by itself or
// leaves it for a person (tax_changes, status needs_review, with why).
// What it may change by itself (gate): both reads agree exactly on area, code, new value, start and end dates; a quoted
// sentence states the new number (citesNumber); both quoted
// sentences are in the document's own text (spaces aside); the document came over https from a listed government host
// (hosts.js); the area already has rules in tax_rates; the value is a sane number for its area (sane); and the start date
// is within two years of the document's issue date. Applying is tax_change_apply (migration-271): one transaction that
// closes the rule in force the day before and adds the new one; a future start date simply waits for its day.
// It writes only tax_sources, tax_documents and tax_changes (and tax_rates through tax_change_apply): never an entry, a
// return or any other table.
// The first time a source is read, what it already lists is noted as 'ignored' (old documents are not read: their
// changes are already in the seed). Then at most 20 new documents a run, one at a time, each at most 10 MB and 90 s
// (a document out of time twice is failed), all within 140 s (the rest wait for the next run). A site that does not answer is tried 3 times; then the source shows
// last_status 'no_answer' and last_error "Site did not answer (...)" (a page with no items: 'no_items'), a document
// status 'failed', and the run carries on. No source is ever skipped without its status saying why.
//   POST (x-cron-key: the timer's key, checked by gst_cron_ok; or the service key as Bearer) -> {ok, sources, documents}
// The Claude key: the platform's (platform_secrets "claude_api_key", service role), else the ANTHROPIC_API_KEY env
// secret; with neither the run answers {ok: false, error: "no Claude key"} and reads nothing.
//   POST {"probe": <source id>} (same keys) -> the first 1 MB of that stored source's listing page as fetched from here:
//   {ok, source_id, status, url (final), content_type, truncated, body}; no Claude key needed, nothing written.
//   With "via": "reader", what the reader fetches for that list instead (Income Tax: the list search's answer).
import { isOfficial, OFFICIAL_HOSTS } from "./hosts.js";
import { SONNET } from "../assistant/models.ts";
import { extractText } from "npm:unpdf@1.4.0";
import { isItList, itPageConfig, itSearchRequest, parseItSearch } from "./itindia.ts";
import { decodeDownload, downloadUrl, isCbic, isCbicApi, parseCbic, pemSha256, plainRef } from "./cbic.ts";
import { pinOf } from "./pinned.ts";
export { isOfficial };

export const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
// a run: at most 20 documents, each at most 10 MB and 90 s (download and both reads), all within 140 s
export const PROBE_BYTES = 1024 * 1024, PROBE_FILE_BYTES = 5 * 1024 * 1024;   // probe: a page as text, a file (PDF) as base64
export const MAX_DOCS = 20, MAX_BYTES = 10 * 1024 * 1024, DOC_MS = 90_000, RUN_MS = 140_000, MAX_ATTEMPTS = 2;
export const AREAS = ["gst", "tds_tcs", "income_tax", "payroll", "other"];
// IGST-equivalent GST rates in use (whole rate: CGST and SGST together)
export const GST_SLABS = [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28, 40];

export type Item = { ref_no: string, title: string, issued_on: string | null, url: string };
// a reading's own evidence, kept on it (read_a.gate, read_b.gate): the owner may choose a reading only when every check
// is true (migration 273b tax_review_choose); why: the failed checks in words
export type Gate = { complete: boolean, quote_in_doc: boolean, code_in_quote: boolean, number_in_quote: boolean, official_host: boolean,
  area_known: boolean, sane: boolean, date_ok: boolean, why: string[] };
export type Change = { area: string, code: string, item: string, new_value: Record<string, unknown>, effective_from: string, effective_to?: string | null, citation: string, citations?: string[], gate?: Gate };
export type Gated = { change: Change, other: Change | null, status: "proposed" | "needs_review", reason: string };
type Deps = { env: (k: string) => string | undefined, fetch: typeof fetch, pdfText: (bytes: Uint8Array) => Promise<string>, now?: () => number, sleep?: (ms: number) => Promise<unknown>, docMs?: number,
  // an HTTP client that also trusts the given certificates (Deno.createHttpClient), or null where the runtime has none
  httpClient?: (caCerts: string[]) => unknown | null };
// a government site that does not answer is tried 3 times, 2 s and then 5 s apart (sites block or time out now and then);
// a listing page gets 15 s a try, a document 60 s
export const RETRY_MS = [2_000, 5_000];

// ------------------------------------------------------------------ reading listing pages
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const iso = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return y > 1990 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
};
// the first date in the text: 08-10-2026, 17.09.2025, 17/09/2025, 2025-09-22, 16-Dec-2026, 24th June, 2025, 22 Sep 2025
export function parseDate(s: string): string | null {
  const t = String(s || "");
  let m = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = t.match(/\b(\d{1,2})[-./](\d{1,2})[-./](\d{4})\b/);
  if (m) return iso(+m[3], +m[2], +m[1]);
  m = t.match(/\b(\d{1,2})-([A-Za-z]{3})-(\d{4})\b/);
  if (m && MONTHS.includes(m[2].toLowerCase())) return iso(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]);
  m = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:day\s+of\s+)?([A-Za-z]{3,9})\.?,?\s+(\d{4})\b/);
  if (m && MONTHS.includes(m[2].slice(0, 3).toLowerCase())) return iso(+m[3], MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, +m[1]);
  return null;
}
const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export const plain = (html: string) => String(html || "")
  .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<[^>]+>/g, " ")
  .replace(/&(#\d+|[a-z]+);/gi, (x, e) => e[0] === "#" ? String.fromCharCode(+e.slice(1)) : ENT[e.toLowerCase()] ?? x)
  .replace(/\s+/g, " ").trim();
// the number after "Notification No." / "Circular No." / "Order No.": 9/2025-Central Tax (Rate), 250/07/2025-GST
const REF = /\b(?:notification|circular|order|instruction)s?\s*(?:no\.?|number)?\s*[:.]?\s*(\d+(?:\s*\/\s*[0-9A-Za-z]+)+(?:\s*-\s*[A-Za-z][A-Za-z.]*(?:\s+[A-Za-z][A-Za-z.]*)?(?:\s*\([A-Za-z ]+\))?)?)/i;
// One item a table row, list item, Drupal "views-row" block or WordPress "download-box" (EPFO) with a link and a date
// or a document number; menus and footers have neither. The title is the item's heading, else the link's words (unless
// they are only "View PDF", "Click here" ...), else the row's text; the date is the first one outside the heading (a
// title often names another date: "as on 31.12.2025").
const ITEM = /<(?:tr|li)[\s>]|<div[^>]*class="[^"]*\b(?:views-row|download-box)\b/i;
const ITEM_END = /<\/(?:tr|li)>|<div[^>]*class="[^"]*\b(?:views-row|download-box)\b/i;
const GENERIC = /^(view( pdf)?|click here|download|pdf|open|read more|details?|link)$/i;
export function parseListing(html: string, base: string): Item[] {
  const out: Item[] = [], seen = new Set<string>();
  for (const part of String(html || "").split(ITEM).slice(1)) {
    const row = part.split(ITEM_END)[0];
    const a = row.match(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!a || /^(#|javascript:|mailto:)/i.test(a[1].trim())) continue;
    let url: string;
    try { url = new URL(a[1].trim().replace(/&amp;/g, "&").replace(/#+$/, ""), base).toString(); } catch { continue; }
    const head = row.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i), heading = head ? plain(head[1]) : "";
    const text = plain(row), ref = text.match(REF), issued = parseDate(plain(head ? row.replace(head[0], " ") : row)) || parseDate(text);
    if (!ref && !issued) continue;
    const ref_no = (ref ? ref[1].replace(/\s*\/\s*/g, "/").replace(/\s*-\s*/, "-").trim() : url).slice(0, 300);
    if (seen.has(ref_no)) continue;
    seen.add(ref_no);
    const words = plain(a[2]);
    out.push({ ref_no, title: (heading || (words && !GENERIC.test(words) ? words : text)).slice(0, 500), issued_on: issued, url });
  }
  return out;
}

// ------------------------------------------------------------------ the gate
// the same JSON whatever the key order
export function canon(v: unknown): string {
  if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v as object).sort().map((k) => JSON.stringify(k) + ":" + canon((v as any)[k])).join(",") + "}";
  return JSON.stringify(v);
}
const squash = (s: string) => String(s || "").replace(/\s+/g, " ").trim();
const RATE_MAX: Record<string, number> = { tds_tcs: 40, income_tax: 50, payroll: 30, other: 100 };
const NUM_KEYS = ["rate_pct", "cess_pct", "rate_no_pan_pct", "threshold_single_inr", "threshold_aggregate_inr", "amount_inr", "limit_inr", "interest_pct_month", "fee_inr_per_day"];
// the keys a new value may have, by area (anything else waits for a person)
const COMMON = ["rate_pct", "threshold_single_inr", "threshold_aggregate_inr", "amount_inr", "limit_inr", "interest_pct_month", "fee_inr_per_day"];
export const KEYS: Record<string, string[]> = {
  gst: [...COMMON, "cess_pct", "rcm"], tds_tcs: [...COMMON, "rate_no_pan_pct"], income_tax: COMMON, payroll: COMMON, other: [...NUM_KEYS, "rcm"],
};
const CRORE_100 = 1_000_000_000;
// "" when the new value is a sane number for its area, else why not
export function sane(c: Change): string {
  const v = c.new_value || {};
  const odd = Object.keys(v).filter((k) => !(KEYS[c.area] || []).includes(k));
  if (odd.length) return "the new value has keys " + (KEYS[c.area] ? c.area : "this area") + " does not use (" + odd.join(", ") + ")";
  if ("rcm" in v && typeof (v as any).rcm !== "boolean") return "rcm is not true or false";
  const known = NUM_KEYS.filter((k) => k in v);
  if (!known.length) return "no rate, threshold or amount in the new value";
  for (const k of known) {
    const n = (v as any)[k];
    if (typeof n !== "number" || !Number.isFinite(n)) return k + " is not a number";
    if (k === "rate_pct" && c.area === "gst" && !GST_SLABS.includes(n)) return "GST rate " + n + "% is not one of the GST rates";
    if (k === "rate_pct" && c.area !== "gst" && (n < 0 || n > RATE_MAX[c.area])) return c.area + " rate " + n + "% is outside 0-" + RATE_MAX[c.area] + "%";
    if (k === "rate_no_pan_pct" && (n < 0 || n > 40)) return "rate without PAN " + n + "% is outside 0-40%";
    if (k === "cess_pct" && (n < 0 || n > 300)) return "cess " + n + "% is outside 0-300%";
    if (k === "interest_pct_month" && (n < 0 || n > 3)) return "interest " + n + "% a month is outside 0-3%";
    if (k === "fee_inr_per_day" && !(n > 0 && n <= 100_000)) return "a fee of ₹" + n + " a day is outside ₹1-₹1,00,000";
    if (/_inr$/.test(k) && k !== "fee_inr_per_day" && !(n > 0 && n <= CRORE_100)) return k + " must be more than 0 and at most ₹100 crore";
  }
  return "";
}
// The quoted sentence states the new number, however written, and only where it sits next to a money or rate word:
// 5%, 5 per cent, 5 percent, five per cent, ₹50,000, Rs. 50000, 50000 rupees, 50 lakh, 1 crore, fifty thousand rupees.
// Notification numbers, dates and section numbers never count. A GST rate may be quoted as its half (2.5 for 5) only
// when the sentence names Central Tax, CGST, State Tax, SGST or UTGST.
const WORDS: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALE: Record<string, number> = { thousand: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, crore: 1e7, crores: 1e7 };
const BIG = /^(lakhs?|lacs?|crores?)$/;
const BEFORE = (t: string[], i: number) => /^(₹|rs|inr|rupees)$/.test(t[i - 1] || "") || (t[i - 1] === "." && t[i - 2] === "rs");
const AFTER = (t: string[], j: number) => /^(%|percent|rupees)$/.test(t[j] || "") || (t[j] === "per" && t[j + 1] === "cent");
function numbersIn(text: string): number[] {
  const t = [...String(text || "").toLowerCase().matchAll(/\d[\d,]*(?:\.\d+)?|[a-z]+|\S/g)].map((m) => m[0]), out: number[] = [];
  for (let i = 0; i < t.length; i++) {
    let n: number, j = i, big = false;
    if (/^\d/.test(t[i])) {
      n = Number(t[i].replace(/,/g, "")); j = i + 1;
      if (t[j] in SCALE) { big = BIG.test(t[j]); n *= SCALE[t[j]]; j++; }
    } else if (t[i] in WORDS) {
      let total = 0, cur = 0;
      for (; j < t.length; j++) {
        if (t[j] in WORDS) cur += WORDS[t[j]];
        else if (t[j] === "-" && t[j + 1] in WORDS) continue;
        else if (t[j] === "hundred") cur = (cur || 1) * 100;
        else if (t[j] in SCALE) { big ||= BIG.test(t[j]); total += (cur || 1) * SCALE[t[j]]; cur = 0; }
        else break;
      }
      n = total + cur;
    } else continue;
    if (Number.isFinite(n) && (big || BEFORE(t, i) || AFTER(t, j))) out.push(n);
    i = j - 1;
  }
  return out;
}
const HALF_NAMED = /\b(central tax|cgst|state tax|sgst|utgst|union territory tax)\b/i;
export function citesNumber(text: string, n: number, area: string, key: string): boolean {
  const want = area === "gst" && key === "rate_pct" && HALF_NAMED.test(text) ? [n, n / 2] : [n];
  return numbersIn(text).some((x) => want.some((w) => Math.abs(x - w) < 1e-9));
}
// The quoted sentence names the code being changed: GST the HSN/SAC (digits; spaces and dots inside it ignored, a longer
// code is not this one); TDS/TCS and income tax the section; professional tax the state. Other payroll rules have no code
// to look for.
export const SERIAL = "the notice changes a serial number; the code was not in the quoted sentence";
const STATE_NAMES: Record<string, string[]> = { AP: ["andhra pradesh"], AS: ["assam"], BR: ["bihar"], DL: ["delhi"], GJ: ["gujarat"], HR: ["haryana"],
  KA: ["karnataka"], KL: ["kerala"], MH: ["maharashtra"], MP: ["madhya pradesh"], OD: ["odisha", "orissa"], PB: ["punjab"], RJ: ["rajasthan"],
  TG: ["telangana"], TN: ["tamil nadu"], UP: ["uttar pradesh"], WB: ["west bengal"] };
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function citesCode(text: string, c: Change): boolean {
  const t = String(text || "").toLowerCase(), code = String(c.code || "").trim();
  if (c.area === "gst") {
    const d = code.replace(/^rcm:/, "");
    return /^\d+$/.test(d) && new RegExp("(?<!\\d)" + d + "(?!\\d)").test(t.replace(/(\d)[ .]+(?=\d)/g, "$1"));
  }
  if (c.area === "payroll") {
    const m = code.match(/^(?:pt|lwf):([A-Z]{2})$/);
    return m ? (STATE_NAMES[m[1]] || []).some((n) => t.includes(n)) : true;
  }
  if (!code) return false;
  const pat = [...code.toLowerCase().replace(/\s+/g, "")].map(esc).join("\\s*");
  return new RegExp("(?<![a-z0-9])" + pat + "(?![a-z0-9])").test(t);
}
const quotesOf = (c: Change) => [...new Set([c.citation, ...(c.citations || [])].map((q) => String(q || "")).filter((q) => q.trim()))].slice(0, 3);
const DAY = 86_400_000;
const isDay = (s: unknown) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
// Each change of read A is paired with an equal change of read B (area, code, new value, start and end dates); a change only one
// read found, or any check that fails, waits for a person with the reason. Two reads that both changed the same code but
// differ (value or dates) are ONE change that waits, with both readings, so the person chooses between them.
const hostOf = (u: string) => { try { return new URL(u).hostname; } catch { return "no host"; } };
type Ctx = { text: string, url: string, issued_on: string | null, areas: Set<string> };
// the checks on some quotes for a change: [failures in words, the gate's booleans]
function checks(c: Change, quotes: string[], text: string, ctx: Ctx): Gate {
  const why: string[] = [], g: Gate = { complete: true, quote_in_doc: true, code_in_quote: true, number_in_quote: true, official_host: true, area_known: true, sane: true, date_ok: true, why };
  if (!AREAS.includes(c.area) || !c.code || !isDay(c.effective_from)) { g.complete = false; why.push("the read gave an incomplete change"); }
  if (!quotes.length || quotes.some((q) => squash(q).length < 15 || !text.includes(squash(q)))) { g.quote_in_doc = false; why.push("the quoted sentence was not found in the document"); }
  // one quote must hold both the code and the new number: a notice that amends a schedule by serial number
  // ("against S. No. 45, for 12% substitute 5%") leaves the reads to map the number to an item, which is not certain
  for (const k of NUM_KEYS) {
    const n = (c.new_value || {} as any)[k];
    if (typeof n !== "number") continue;
    if (!quotes.some((q) => citesNumber(q, n, c.area, k))) { g.number_in_quote = false; g.code_in_quote = quotes.some((q) => citesCode(q, c)); why.push("the quoted sentence does not state the new " + k + " (" + n + ")"); break; }
    if (!quotes.some((q) => citesNumber(q, n, c.area, k) && citesCode(q, c))) { g.code_in_quote = false; why.push(SERIAL); break; }
  }
  if (!NUM_KEYS.some((k) => typeof (c.new_value || {} as any)[k] === "number")) { g.number_in_quote = false; g.code_in_quote = quotes.some((q) => citesCode(q, c)); }
  if (!isOfficial(ctx.url)) { g.official_host = false; why.push("the document is not on a listed government site (" + hostOf(ctx.url) + ")"); }
  if (!ctx.areas.has(c.area)) { g.area_known = false; why.push("no rules exist yet for the area " + c.area); }
  const s = sane(c); if (s) { g.sane = false; why.push(s); }
  if (!ctx.issued_on) { g.date_ok = false; why.push("the document's issue date is not known"); }
  else if (isDay(c.effective_from) && Math.abs(Date.parse(c.effective_from) - Date.parse(ctx.issued_on)) > 730 * DAY) { g.date_ok = false; why.push("the start date is more than 2 years from the issue date"); }
  return g;
}
const fmtVal = (v: Record<string, unknown>) => NUM_KEYS.filter((k) => typeof (v || {} as any)[k] === "number").map((k) => (v as any)[k] + (/_inr$|per_day$/.test(k) ? "" : "%")).join(" + ") || canon(v);
function disagreement(a: Change, b: Change): string {
  const on: string[] = [];
  if (canon(a.new_value) !== canon(b.new_value)) on.push("the value (" + fmtVal(a.new_value) + " vs " + fmtVal(b.new_value) + ")");
  if (a.effective_from !== b.effective_from) on.push("the start date (" + a.effective_from + " vs " + b.effective_from + ")");
  if ((a.effective_to ?? "") !== (b.effective_to ?? "")) on.push("the end date (" + (a.effective_to || "none") + " vs " + (b.effective_to || "none") + ")");
  return "the two readings disagreed on " + (on.join(" and ") || "the item");
}
export function gate(a: Change[], b: Change[], ctx: Ctx): Gated[] {
  const key = (c: Change) => [c.area, c.code, canon(c.new_value), c.effective_from, c.effective_to ?? ""].join("\u0001");
  const text = squash(ctx.text), left = [...b], out: Gated[] = [], alone: Change[] = [];
  const own = (c: Change) => ({ ...c, gate: checks(c, quotesOf(c), text, ctx) });
  for (const c of a) {
    const i = left.findIndex((x) => key(x) === key(c));
    if (i < 0) { alone.push(c); continue; }
    const other = left.splice(i, 1)[0];
    // both reads agree: the quotes of both count together (one may hold the number, the other the date)
    const why = checks(c, [...quotesOf(c), ...quotesOf(other)], text, ctx).why;
    out.push({ change: own(c), other: own(other), status: why.length ? "needs_review" : "proposed", reason: why.join("; ") });
  }
  for (const c of alone) {
    // the same code in the other read, but not the same change: one change with both readings
    const i = left.findIndex((x) => x.area === c.area && String(x.code) === String(c.code));
    const other = i >= 0 ? left.splice(i, 1)[0] : null;
    const ra = own(c), rb = other ? own(other) : null;
    const why = [other ? disagreement(c, other) : "only one read found this change"];
    if (ra.gate.why.length) why.push((other ? "reading A: " : "") + ra.gate.why.join(", "));
    if (rb && rb.gate.why.length) why.push("reading B: " + rb.gate.why.join(", "));
    out.push({ change: ra, other: rb, status: "needs_review", reason: why.join("; ") });
  }
  for (const c of left) { const r = own(c); out.push({ change: r, other: null, status: "needs_review", reason: ["only one read found this change", ...r.gate.why].join("; ") }); }
  return out;
}

// ------------------------------------------------------------------ plain words
const AREA_NAME: Record<string, string> = { gst: "GST", tds_tcs: "TDS/TCS", income_tax: "Income tax", payroll: "Payroll", other: "Tax" };
const inr = (n: number) => "₹" + n.toLocaleString("en-IN");
const day = (d: string) => { const t = new Date(d + "T00:00:00Z"); return t.getUTCDate() + " " + ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][t.getUTCMonth()] + " " + t.getUTCFullYear(); };
// "GST rate on X cut from 12% to 5% from 22 Sep 2025 (Notification 9/2025-Central Tax (Rate))"
export function summaryLine(c: Change, old: Record<string, unknown> | null, ref: string): string {
  const v = c.new_value || {};
  const k = NUM_KEYS.find((x) => typeof (v as any)[x] === "number") || "rate_pct";
  const what = k.startsWith("threshold") ? "threshold" : k === "cess_pct" ? "cess" : k === "rate_no_pan_pct" ? "rate without PAN" : /_inr$/.test(k) ? "amount" : "rate";
  const fmt = (n: unknown) => typeof n !== "number" ? "?" : /_inr$/.test(k) ? inr(n) : n + "%";
  const n = (v as any)[k], o = old ? (old as any)[k] : undefined;
  const on = c.item + (c.area === "gst" ? "" : " (" + c.code + ")");
  const verb = typeof o !== "number" ? "set at " + fmt(n) : o === n ? "kept at " + fmt(n) : (n < o ? "cut" : "raised") + " from " + fmt(o) + " to " + fmt(n);
  return AREA_NAME[c.area] + " " + what + " on " + on + " " + verb + " from " + day(c.effective_from) + " (" + ref + ")";
}

// ------------------------------------------------------------------ the two reads
const FORMAT = `Reply with JSON only: {"document_date": the date printed on the document as "YYYY-MM-DD", or null, "changes": [ ... ]};
"changes" is [] when the document changes no rate, threshold or amount.
Each change: {"area": one of "gst" | "tds_tcs" | "income_tax" | "payroll" | "other",
 "code": GST: the HSN or SAC as written, digits only (e.g. "2106"); TDS/TCS: the section (e.g. "194J"); others: the section or rule,
 "item": the goods, service or payment in a few words,
 "new_value": numbers only, with these keys as they apply: rate_pct (GST: the whole rate, CGST and SGST together, or IGST), cess_pct (GST),
   rate_no_pan_pct (TDS/TCS), threshold_single_inr, threshold_aggregate_inr, amount_inr, limit_inr, interest_pct_month, fee_inr_per_day;
   rcm (GST: true or false) is the only key that is not a number; no text and no other keys in new_value,
 "effective_from": "YYYY-MM-DD", "effective_to": "YYYY-MM-DD" or null,
 "citation": one sentence copied word for word from the document that states the change, including the new number,
 "citations": up to 2 such sentences; when the document has one, give a sentence that names the code (HSN, SAC, section
   or state) together with the new number}.`;
export const PROMPT_A = "You read an official Indian tax notification, circular, press release or amendment and list every tax rate, threshold or fixed amount it changes, as data for an accounting system. Be exact; leave out anything you are unsure of.\n" + FORMAT;
export const PROMPT_B = "You are checking a government tax document for an Indian accountant. Find each place where it sets a new rate, limit or amount for a tax (GST, TDS, TCS, income tax, PF, ESI, professional tax) and the date that takes effect. Report only what the document itself says, never what you know from elsewhere.\n" + FORMAT;

function b64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
type Read = { changes: Change[], date: string | null };
function changesOf(msg: any): Read {
  const t = String((msg?.content || []).filter((c: any) => c.type === "text").map((c: any) => c.text).join(""));
  const j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
  if (!j || !Array.isArray(j.changes)) throw new Error("the read gave no changes list");
  return { date: isDay(j.document_date) ? j.document_date : null, changes: j.changes.filter((c: any) => c && typeof c === "object").map((c: any) => ({
    area: String(c.area || ""), code: String(c.code || "").trim(), item: String(c.item || "").slice(0, 300),
    new_value: c.new_value && typeof c.new_value === "object" && !Array.isArray(c.new_value) ? c.new_value : {},
    effective_from: String(c.effective_from || ""), effective_to: isDay(c.effective_to) ? c.effective_to : null,
    citations: (Array.isArray(c.citations) ? c.citations : []).filter((q: unknown) => typeof q === "string").slice(0, 2).map((q: string) => q.slice(0, 2000)),
    citation: String(c.citation || (Array.isArray(c.citations) && c.citations[0]) || "").slice(0, 2000) })) };
}

// ------------------------------------------------------------------ the run
export function handler(deps: Deps) {
  const env = deps.env, doFetch = deps.fetch, now = deps.now || Date.now, sleep = deps.sleep || ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const URL_ = String(env("SUPABASE_URL") || "").replace(/\/+$/, ""), SERVICE = String(env("SUPABASE_SERVICE_ROLE_KEY") || "");
  const MODEL = String(env("TAX_WATCH_MODEL") || SONNET);
  let KEY = "";   // the Claude key for this run: never logged, never in an answer
  const rest = async (path: string, init: RequestInit = {}, prefer = "") => {
    const r = await doFetch(URL_ + "/rest/v1/" + path, { ...init, headers: { apikey: SERVICE, Authorization: "Bearer " + SERVICE, "Content-Type": "application/json", ...(prefer ? { Prefer: prefer } : {}) } });
    const t = await r.text();
    let j: any = null; try { j = t ? JSON.parse(t) : null; } catch { j = t; }
    if (!r.ok) throw new Error("database " + r.status + ": " + ((j && (j.message || j.error)) || t).toString().slice(0, 200));
    return j;
  };
  const patch = (table: string, id: number, body: unknown) => rest(table + "?id=eq." + id, { method: "PATCH", body: JSON.stringify(body) }, "return=minimal");
  const rpc = (fn: string, args: unknown) => rest("rpc/" + fn, { method: "POST", body: JSON.stringify(args) });

  // CBIC's site (and mptax.mp.gov.in) leaves out its intermediate certificate: its requests go through a client that
  // also trusts that certificate (pinned.ts, pinned by SHA-256), one a host; where none can be made, the host is not
  // fetched and its sources say why
  const pinClients = new Map<string, Promise<{ client?: unknown, problem?: string }>>();
  const pinned = (pin: { name: string, pem: string, sha256: string }) => {
    if (!pinClients.has(pin.name)) pinClients.set(pin.name, (async () => {
      if (await pemSha256(pin.pem) !== pin.sha256) return { problem: "the kept " + pin.name + " intermediate certificate does not match its pin" };
      const client = deps.httpClient ? deps.httpClient([pin.pem]) : null;
      return client ? { client } : { problem: "this runtime cannot add " + pin.name + "'s missing intermediate certificate (Deno.createHttpClient is not available); " + pin.name + " sources cannot be read" };
    })());
    return pinClients.get(pin.name)!;
  };
  const certProblem = (why: string) => Object.assign(new Error("Certificate problem: " + why), { certProblem: true });

  // a page or document, at most MAX_BYTES, read as it arrives
  // Only listed government hosts over https, before every request; a move (redirect) is followed by hand, at most 3 times,
  // and only to such a host. Answers the final address.
  // probe: an error page is answered (with its status) and a long page cut at max instead of refused
  async function download(url: string, ms: number, stop?: AbortSignal, max = MAX_BYTES, probe = false): Promise<{ bytes: Uint8Array, type: string, url: string, status: number, truncated: boolean, cookies: string[] }> {
    const signal = stop ? AbortSignal.any([AbortSignal.timeout(ms), stop]) : AbortSignal.timeout(ms);
    let r: Response | null = null;
    for (let hop = 0; ; hop++) {
      if (!isOfficial(url)) throw Object.assign(new Error("not a listed government site (" + hostOf(url) + ")"), { refused: true });
      let client: unknown = undefined;
      const pin = pinOf(url);
      if (pin) { const c = await pinned(pin); if (!c.client) throw certProblem(c.problem!); client = c.client; }
      try {
        r = await doFetch(url, { headers: { "User-Agent": "Mozilla/5.0 (FinCom tax watcher)" }, redirect: "manual", signal, ...(client ? { client } : {}) } as RequestInit);
      } catch (e) {
        if (/certificate|UnknownIssuer|invalid peer/i.test(String((e as Error).message))) throw certProblem(String((e as Error).message).slice(0, 200));
        throw e;
      }
      if (r.status < 300 || r.status > 399) break;
      await r.body?.cancel();
      const to = r.headers.get("location");
      if (!to || hop >= 3) throw new Error(to ? "moved more than 3 times" : "moved without an address");
      url = new URL(to, url).toString();
    }
    if (!r.ok && !probe) { await r.body?.cancel(); throw new Error("HTTP " + r.status + " from " + new URL(url).hostname); }
    if (!probe && Number(r.headers.get("content-length") || 0) > max) { await r.body?.cancel(); throw new Error("larger than 10 MB"); }
    const parts: Uint8Array[] = []; let n = 0, truncated = false;
    if (r.body) for await (const p of r.body) {
      if (n + p.length > max) {
        if (!probe) throw new Error("larger than 10 MB");
        parts.push(p.subarray(0, max - n)); n = max; truncated = true; break;
      }
      n += p.length; parts.push(p);
    }
    const bytes = new Uint8Array(n); let o = 0;
    for (const p of parts) { bytes.set(p, o); o += p.length; }
    return { bytes, type: r.headers.get("content-type") || "", url, status: r.status, truncated,
      cookies: typeof r.headers.getSetCookie === "function" ? r.headers.getSetCookie() : [] };
  }
  // download with retries; a site that never answers says so in plain words ("Site did not answer (HTTP 403 ...)")
  async function fetchRetry(url: string, ms: number, stop?: AbortSignal, max = MAX_BYTES) {
    let last: Error = new Error("no answer");
    for (let i = 0; i <= RETRY_MS.length; i++) {
      try { return await download(url, ms, stop, max); } catch (e) {
        last = e as Error;
        if (/10 MB/.test(last.message) || (last as any).refused || (last as any).certProblem || stop?.aborted) throw last;
        if (i < RETRY_MS.length) await sleep(RETRY_MS[i]);
      }
    }
    throw Object.assign(new Error("Site did not answer (" + String(last.message || last).slice(0, 200) + ")"), { noAnswer: true, retry: true });
  }
  async function read(system: string, content: unknown[], stop: AbortSignal): Promise<Read> {
    const res = await doFetch(ANTHROPIC_URL, { method: "POST", headers: { "x-api-key": KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: MODEL, max_tokens: 4000, system, messages: [{ role: "user", content }] }), signal: stop });
    const msg = await res.json().catch(() => null);
    if (!res.ok || !msg) throw new Error("the reading service answered " + res.status);
    return changesOf(msg);
  }

  // Income Tax lists (itindia.ts): the page's session cookie and token, then the list's own search call
  async function itSearch(listUrl: string, max: number) {
    const page = await fetchRetry(listUrl, 20_000, undefined, 4 * MAX_BYTES);
    const cfg = itPageConfig(new TextDecoder().decode(page.bytes));
    if (!cfg) throw Object.assign(new Error("The page answered but its list settings were not found (the page may have changed)"), { status: "no_items" });
    const req = itSearchRequest(cfg, 50);
    if (!isOfficial(req.url)) throw new Error("not a listed government site (" + hostOf(req.url) + ")");
    const cookie = page.cookies.map((c) => c.split(";")[0]).filter(Boolean).join("; ");
    const r = await doFetch(req.url, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(30_000), body: JSON.stringify(req.body),
      headers: { "User-Agent": "Mozilla/5.0 (FinCom tax watcher)", "Content-Type": "application/json", "Accept-Language": "en-US", "x-csrf-token": cfg.authToken, ...(cookie ? { cookie } : {}) } });
    const buf = new Uint8Array(await r.arrayBuffer());
    return { status: r.status, url: req.url, type: r.headers.get("content-type") || "", truncated: buf.length > max, text: new TextDecoder().decode(buf.subarray(0, max)) };
  }

  async function checkSource(s: any) {
    try {
      let items;
      if (isItList(s.list_url)) {
        const r = await itSearch(s.list_url, 4 * MAX_BYTES);
        if (r.status !== 200) throw Object.assign(new Error("Site did not answer (HTTP " + r.status + " from the Income Tax list search)"), { noAnswer: true });
        items = parseItSearch(JSON.parse(r.text)).filter((it) => isOfficial(it.url));
      } else {
        const page = await fetchRetry(s.list_url, isCbicApi(s.list_url) ? 45_000 : 15_000, undefined, 4 * MAX_BYTES);
        const text = new TextDecoder().decode(page.bytes);
        // CBIC: its JSON list; elsewhere the page's table. Links to sites not listed are never kept: no fetch, no read
        items = (isCbicApi(s.list_url) ? parseCbic(JSON.parse(text)) : parseListing(text, page.url)).filter((it) => isOfficial(it.url));
      }
      if (!items.length) throw Object.assign(new Error("The page answered but no items were found on it (the page may have changed)"), { status: "no_items" });
      const first = !s.last_ok_at;   // the first read only notes what is already listed
      for (let i = 0; i < items.length; i += 200) {
        await rest("tax_documents?on_conflict=source_id,ref_no", { method: "POST", body: JSON.stringify(items.slice(i, i + 200).map((it) => ({
          source_id: s.id, ref_no: it.ref_no, title: it.title, issued_on: it.issued_on, url: it.url, status: first ? "ignored" : "new",
          ...(first ? { summary_plain: "Listed before the watcher started; not read." } : {}) }))) }, "resolution=ignore-duplicates,return=minimal");
      }
      await patch("tax_sources", s.id, { last_checked_at: new Date(now()).toISOString(), last_ok_at: new Date(now()).toISOString(), last_error: null, last_status: "ok" });
    } catch (e) {
      const err = e as Error & { noAnswer?: boolean, status?: string, certProblem?: boolean };
      await patch("tax_sources", s.id, { last_checked_at: new Date(now()).toISOString(), last_error: String(err.message || err).slice(0, 500),
        last_status: err.certProblem ? "cert_problem" : err.noAnswer ? "no_answer" : err.status || "error" }).catch(() => null);
    }
  }

  const areaKnown = new Map<string, boolean>();
  async function areas(list: Change[]): Promise<Set<string>> {
    for (const a of new Set(list.map((c) => c.area))) {
      if (!areaKnown.has(a)) areaKnown.set(a, AREAS.includes(a) && ((await rest("tax_rates?area=eq." + a + "&select=id&limit=1")) || []).length > 0);
    }
    return new Set([...areaKnown].filter(([, k]) => k).map(([a]) => a));
  }

  async function readDocument(d: any, src: any, stop: AbortSignal) {
    // CBIC: the PDF comes as base64 inside JSON from its API; the viewer link stays the document's address
    const api = isCbic(d.url) && src ? downloadUrl(d.url, src.list_url) : null;
    if (api) await sleep(1000);   // CBIC asks for about a second between downloads
    const got = api ? await fetchRetry(api, 60_000, stop, Math.ceil(MAX_BYTES * 1.4)).then((g) => ({ ...g, bytes: decodeDownload(g.bytes), type: "application/pdf", url: d.url }))
      : await fetchRetry(d.url, 60_000, stop);
    const { bytes, type } = got;
    if (bytes.length > MAX_BYTES) throw new Error("larger than 10 MB");
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(bytes))), (x) => x.toString(16).padStart(2, "0")).join("");
    const pdf = bytes.length > 4 && String.fromCharCode(...bytes.subarray(0, 4)) === "%PDF" || /pdf/i.test(type);
    const text = pdf ? await deps.pdfText(bytes) : plain(new TextDecoder().decode(bytes));
    await patch("tax_documents", d.id, { file_sha256: hash, fetched_at: new Date(now()).toISOString(), url: got.url });
    const ask = "Document " + d.ref_no + (d.issued_on ? ", issued " + d.issued_on : "") + ", from " + got.url + ".";
    const content = pdf ? [{ type: "document", source: { type: "base64", media_type: "application/pdf", data: b64(bytes) } }, { type: "text", text: ask }]
      : [{ type: "text", text: ask + "\n\n" + text.slice(0, 150_000) }];
    const [ra, rb] = await Promise.all([read(PROMPT_A, content, stop), read(PROMPT_B, content, stop)]);
    const a = ra.changes, b = rb.changes;
    // the date printed in the document is its legal date (a listing can be a day off): used when the reads give one
    // and do not disagree; otherwise the listed date stays
    const printed = ra.date && rb.date ? (ra.date === rb.date ? ra.date : null) : ra.date || rb.date;
    const issued = printed || d.issued_on;
    if (printed && printed !== d.issued_on) await patch("tax_documents", d.id, { issued_on: printed });
    const results = gate(a, b, { text, url: got.url, issued_on: issued, areas: await areas([...a, ...b]) });
    const num = plainRef(d.ref_no);
    const ref = (/^\d/.test(num) ? (/circular/i.test(d.title || "") || /-GST$/.test(num) ? "Circular " : "Notification ") : "") + num;
    const lines: string[] = [];
    let review = 0;
    for (const g of results) {
      const c = g.change;
      const [row] = await rest("tax_changes", { method: "POST", body: JSON.stringify({ document_id: d.id, area: c.area, code: c.code, item: c.item, new_value: c.new_value,
        effective_from: isDay(c.effective_from) ? c.effective_from : null, effective_to: c.effective_to || null, citation: c.citation, read_a: c, read_b: g.other,
        agree: !!g.other, status: g.status, reason: g.reason || null }) }, "return=representation");
      let status = g.status as string, old: any = null, reason = g.reason;
      if (g.status === "proposed") {
        const r = await rpc("tax_change_apply", { p_id: row.id });
        if (r?.ok) { status = "applied"; old = r.old_value || null; } else { status = "needs_review"; reason = r?.reason || "could not be applied"; }
      }
      if (status !== "applied") review++;
      lines.push(isDay(c.effective_from) && c.item ? summaryLine(c, old, ref) + (status === "applied" ? "" : " — needs review: " + reason) : "A change that needs review: " + reason);
    }
    const status = !results.length ? "read" : review ? "needs_review" : "applied";
    await patch("tax_documents", d.id, { status, summary_plain: (lines.join("; ") || "No rate, threshold or amount changed (" + ref + ").").slice(0, 4000) });
  }

  return async (req: Request): Promise<Response> => {
    const reply = (code: number, body: unknown) => new Response(JSON.stringify(body), { status: code, headers: { "Content-Type": "application/json" } });
    if (req.method !== "POST") return reply(405, { ok: false, error: "POST only" });
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, ""), ck = req.headers.get("x-cron-key") || "";
    const inside = (SERVICE && jwt === SERVICE) || (ck && (await rpc("gst_cron_ok", { k: ck }).catch(() => false)) === true);
    if (!inside) return reply(401, { ok: false, error: "Not allowed." });
    const body = await req.json().catch(() => ({}));
    // {probe: <source id>}: that stored source's own page as fetched from here (status, final address, type, body or
    // body_b64), to write its reader or read a document the sandbox cannot reach; never a URL from the request; nothing is written or read by Claude
    if (body && body.probe !== undefined) {
      const [src] = (await rest("tax_sources?select=id,list_url&id=eq." + encodeURIComponent(String(Number(body.probe))))) || [];
      if (!src) return reply(404, { ok: false, error: "no such source" });
      try {
        // via "reader": what the reader itself fetches for the list (Income Tax: the search call's answer)
        if (body.via === "reader" && isItList(src.list_url)) {
          const r = await itSearch(src.list_url, PROBE_BYTES);
          return reply(200, { ok: true, source_id: src.id, status: r.status, url: r.url, content_type: r.type, truncated: r.truncated, body: r.text });
        }
        // a page (text, JSON, XML) comes back as text, at most 1 MB; anything else (a PDF) whole as base64 in body_b64,
        // at most 5 MB, since decoding a binary file as text breaks it
        const g = await download(src.list_url, 30_000, undefined, PROBE_FILE_BYTES, true);
        const text = /^text\/|json|xml|javascript/i.test(g.type) && !(g.bytes[0] === 0x25 && g.bytes[1] === 0x50 && g.bytes[2] === 0x44 && g.bytes[3] === 0x46);
        const head = { ok: true, source_id: src.id, status: g.status, url: g.url, content_type: g.type };
        return reply(200, text
          ? { ...head, truncated: g.truncated || g.bytes.length > PROBE_BYTES, body: new TextDecoder().decode(g.bytes.subarray(0, PROBE_BYTES)) }
          : { ...head, truncated: g.truncated, body_b64: b64(g.bytes) });
      } catch (e) {
        return reply(200, { ok: false, source_id: src.id, error: String((e as Error).message || e).slice(0, 500) });
      }
    }
    // the platform's Claude key (platform_secrets "claude_api_key", read with the service role, as fincom-assistant
    // reads it), else the ANTHROPIC_API_KEY env secret; with neither the run reads nothing
    try { const k = await rest("platform_secrets?select=value&name=eq.claude_api_key"); KEY = String((k && k[0] && k[0].value) || ""); } catch { KEY = ""; }
    KEY ||= String(env("ANTHROPIC_API_KEY") || "");
    if (!KEY) return reply(500, { ok: false, error: "no Claude key" });
    const t0 = now();
    const sources = (await rest("tax_sources?active=eq.true&select=*&order=id")) || [];
    const byId = new Map(sources.map((s: any) => [s.id, s]));
    await Promise.all(sources.map(checkSource));   // side by side (a slow site does not hold up the rest); each failure is kept on its source
    const docs = (await rest("tax_documents?status=eq.new&select=*&order=id&limit=" + MAX_DOCS)) || [];
    let done = 0, failed = 0;
    for (const d of docs) {
      const left = RUN_MS - (now() - t0);
      if (left < 20_000) break;   // the rest wait, still 'new', for the next run
      // each document its own deadline: its download and both reads stop there; twice out of time and it fails
      const stop = AbortSignal.timeout(Math.min(deps.docMs ?? DOC_MS, left)), attempts = (d.attempts || 0) + 1;
      await patch("tax_documents", d.id, { attempts });
      try { await readDocument(d, byId.get(d.source_id), stop); done++; } catch (e) {
        const why = stop.aborted ? "ran out of time" + (attempts >= MAX_ATTEMPTS ? " " + attempts + " times" : "") : String((e as Error).message || e).slice(0, 400);
        // out of time, or a site that did not answer (CBIC answers 500 for some documents now and then): tried once more
        if ((stop.aborted || (e as any).retry) && attempts < MAX_ATTEMPTS) {
          await patch("tax_documents", d.id, { summary_plain: (stop.aborted ? "Ran out of time" : "The site did not answer") + "; will be tried again." }).catch(() => null);
          continue;
        }
        failed++;
        await patch("tax_documents", d.id, { status: "failed", summary_plain: "Could not be read: " + why }).catch(() => null);
        await patch("tax_sources", d.source_id, { last_error: (d.ref_no + ": " + why).slice(0, 500) }).catch(() => null);
      }
    }
    return reply(200, { ok: true, sources: sources.length, documents: done, failed, hosts: OFFICIAL_HOSTS.length });
  };
}

// a PDF's text for the quoted-sentence check (a scanned PDF has none: its changes then wait for a person)
async function pdfText(bytes: Uint8Array): Promise<string> {
  try {
    const r = await extractText(new Uint8Array(bytes), { mergePages: true });
    return String(r.text || "");
  } catch { return ""; }
}
export function main() {
  const make = (Deno as any).createHttpClient;
  Deno.serve(handler({ env: (k) => Deno.env.get(k), fetch: (...a) => fetch(...a), pdfText,
    httpClient: (caCerts) => typeof make === "function" ? make({ caCerts }) : null }));
}
if (import.meta.main) main();
