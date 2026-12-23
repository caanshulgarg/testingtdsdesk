// tax-watch: the tax law watcher. Twice a day (pg_cron in migration-271, 06:10 and 19:10 India time) it reads the
// government listing pages in tax_sources, keeps each new notification, circular, press release or amendment in
// tax_documents (with its sha256), has Claude read each new document twice with two different prompts, and either
// applies the rate change to tax_rates by itself or leaves it for a person (tax_changes, status needs_review, with why).
// What it may change by itself (gate): both reads agree exactly on area, code, new value and start date; both quoted
// sentences are in the document's own text (spaces aside); the document came over https from a listed government host
// (hosts.js); the area already has rules in tax_rates; the value is a sane number for its area (sane); and the start date
// is within two years of the document's issue date. Applying is tax_change_apply (migration-271): one transaction that
// closes the rule in force the day before and adds the new one; a future start date simply waits for its day.
// It writes only tax_sources, tax_documents and tax_changes (and tax_rates through tax_change_apply): never an entry, a
// return or any other table.
// The first time a source is read, what it already lists is noted as 'ignored' (old documents are not read: their
// changes are already in the seed). Then at most 20 new documents a run, one at a time, each at most 10 MB, within about
// two minutes (the rest wait for the next run). A site that does not answer is tried 3 times; then the source shows
// last_status 'no_answer' and last_error "Site did not answer (...)" (a page with no items: 'no_items'), a document
// status 'failed', and the run carries on. No source is ever skipped without its status saying why.
//   POST (x-cron-key: the timer's key, checked by gst_cron_ok; or the service key as Bearer) -> {ok, sources, documents}
import { isOfficial, OFFICIAL_HOSTS } from "./hosts.js";
import { SONNET } from "../assistant/models.ts";
export { isOfficial };

export const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
export const MAX_DOCS = 20, MAX_BYTES = 10 * 1024 * 1024, TIME_BUDGET_MS = 120_000;
export const AREAS = ["gst", "tds_tcs", "income_tax", "payroll", "other"];
// IGST-equivalent GST rates in use (whole rate: CGST and SGST together)
export const GST_SLABS = [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28, 40];

export type Item = { ref_no: string, title: string, issued_on: string | null, url: string };
export type Change = { area: string, code: string, item: string, new_value: Record<string, unknown>, effective_from: string, effective_to?: string | null, citation: string };
export type Gated = { change: Change, other: Change | null, status: "proposed" | "needs_review", reason: string };
type Deps = { env: (k: string) => string | undefined, fetch: typeof fetch, pdfText: (bytes: Uint8Array) => Promise<string>, now?: () => number, sleep?: (ms: number) => Promise<unknown> };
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
// One item a table row, list item or Drupal "views-row" block with a link and a date or a document number; menus and footers have neither.
export function parseListing(html: string, base: string): Item[] {
  const out: Item[] = [], seen = new Set<string>();
  for (const part of String(html || "").split(/<(?:tr|li)[\s>]|<div[^>]*class="[^"]*\bviews-row\b/i).slice(1)) {
    const row = part.split(/<\/(?:tr|li)>|<div[^>]*class="[^"]*\bviews-row\b/i)[0];
    const a = row.match(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!a || /^(#|javascript:|mailto:)/i.test(a[1].trim())) continue;
    let url: string;
    try { url = new URL(a[1].trim().replace(/&amp;/g, "&").replace(/#+$/, ""), base).toString(); } catch { continue; }
    const text = plain(row), ref = text.match(REF), issued = parseDate(text);
    if (!ref && !issued) continue;
    const ref_no = (ref ? ref[1].replace(/\s*\/\s*/g, "/").replace(/\s*-\s*/, "-").trim() : url).slice(0, 300);
    if (seen.has(ref_no)) continue;
    seen.add(ref_no);
    out.push({ ref_no, title: (plain(a[2]) || text).slice(0, 500), issued_on: issued, url });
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
const NUM_KEYS = ["rate_pct", "cess_pct", "rate_no_pan_pct", "threshold_single_inr", "threshold_aggregate_inr", "amount_inr", "limit_inr"];
// "" when the new value is a sane number for its area, else why not
export function sane(c: Change): string {
  const v = c.new_value || {};
  const known = NUM_KEYS.filter((k) => k in v);
  if (!known.length) return "no rate, threshold or amount in the new value";
  for (const k of known) {
    const n = (v as any)[k];
    if (typeof n !== "number" || !Number.isFinite(n)) return k + " is not a number";
    if (k === "rate_pct" && c.area === "gst" && !GST_SLABS.includes(n)) return "GST rate " + n + "% is not one of the GST rates";
    if (k === "rate_pct" && c.area !== "gst" && (n < 0 || n > RATE_MAX[c.area])) return c.area + " rate " + n + "% is outside 0-" + RATE_MAX[c.area] + "%";
    if (k === "rate_no_pan_pct" && (n < 0 || n > 40)) return "rate without PAN " + n + "% is outside 0-40%";
    if (k === "cess_pct" && (n < 0 || n > 300)) return "cess " + n + "% is outside 0-300%";
    if (/_inr$/.test(k) && !(n > 0)) return k + " must be more than 0";
  }
  return "";
}
const DAY = 86_400_000;
const isDay = (s: unknown) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
// Each change of read A is paired with an equal change of read B (area, code, new value, start date); a change only one
// read found, or any check that fails, waits for a person with the reason.
export function gate(a: Change[], b: Change[], ctx: { text: string, url: string, issued_on: string | null, areas: Set<string> }): Gated[] {
  const key = (c: Change) => [c.area, c.code, canon(c.new_value), c.effective_from].join("\u0001");
  const text = squash(ctx.text), left = [...b], out: Gated[] = [];
  for (const c of a) {
    const i = left.findIndex((x) => key(x) === key(c));
    const other = i >= 0 ? left.splice(i, 1)[0] : null;
    const why: string[] = [];
    if (!other) why.push("only one read found this change");
    if (!AREAS.includes(c.area) || !c.code || !isDay(c.effective_from)) why.push("the read gave an incomplete change");
    for (const q of [c, other]) if (q && (squash(q.citation).length < 15 || !text.includes(squash(q.citation)))) { why.push("the quoted sentence was not found in the document"); break; }
    if (!isOfficial(ctx.url)) why.push("the document is not on a listed government site (" + (() => { try { return new URL(ctx.url).hostname; } catch { return "no host"; } })() + ")");
    if (!ctx.areas.has(c.area)) why.push("no rules exist yet for the area " + c.area);
    const s = sane(c); if (s) why.push(s);
    if (!ctx.issued_on) why.push("the document's issue date is not known");
    else if (isDay(c.effective_from) && Math.abs(Date.parse(c.effective_from) - Date.parse(ctx.issued_on)) > 730 * DAY) why.push("the start date is more than 2 years from the issue date");
    out.push({ change: c, other, status: why.length ? "needs_review" : "proposed", reason: why.join("; ") });
  }
  for (const c of left) out.push({ change: c, other: null, status: "needs_review", reason: "only one read found this change" });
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
const FORMAT = `Reply with JSON only: {"changes": [ ... ]}, or {"changes": []} when the document changes no rate, threshold or amount.
Each change: {"area": one of "gst" | "tds_tcs" | "income_tax" | "payroll" | "other",
 "code": GST: the HSN or SAC as written, digits only (e.g. "2106"); TDS/TCS: the section (e.g. "194J"); others: the section or rule,
 "item": the goods, service or payment in a few words,
 "new_value": numbers only, with these keys as they apply: rate_pct (GST: the whole rate, CGST and SGST together, or IGST), cess_pct,
   rate_no_pan_pct, threshold_single_inr, threshold_aggregate_inr, amount_inr, limit_inr; no text in new_value,
 "effective_from": "YYYY-MM-DD", "effective_to": "YYYY-MM-DD" or null,
 "citation": one sentence copied word for word from the document that states the change}.`;
export const PROMPT_A = "You read an official Indian tax notification, circular, press release or amendment and list every tax rate, threshold or fixed amount it changes, as data for an accounting system. Be exact; leave out anything you are unsure of.\n" + FORMAT;
export const PROMPT_B = "You are checking a government tax document for an Indian accountant. Find each place where it sets a new rate, limit or amount for a tax (GST, TDS, TCS, income tax, PF, ESI, professional tax) and the date that takes effect. Report only what the document itself says, never what you know from elsewhere.\n" + FORMAT;

function b64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function changesOf(msg: any): Change[] {
  const t = String((msg?.content || []).filter((c: any) => c.type === "text").map((c: any) => c.text).join(""));
  const j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
  if (!j || !Array.isArray(j.changes)) throw new Error("the read gave no changes list");
  return j.changes.filter((c: any) => c && typeof c === "object").map((c: any) => ({
    area: String(c.area || ""), code: String(c.code || "").trim(), item: String(c.item || "").slice(0, 300),
    new_value: c.new_value && typeof c.new_value === "object" && !Array.isArray(c.new_value) ? c.new_value : {},
    effective_from: String(c.effective_from || ""), effective_to: isDay(c.effective_to) ? c.effective_to : null, citation: String(c.citation || "").slice(0, 2000) }));
}

// ------------------------------------------------------------------ the run
export function handler(deps: Deps) {
  const env = deps.env, doFetch = deps.fetch, now = deps.now || Date.now, sleep = deps.sleep || ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const URL_ = String(env("SUPABASE_URL") || "").replace(/\/+$/, ""), SERVICE = String(env("SUPABASE_SERVICE_ROLE_KEY") || "");
  const KEY = String(env("ANTHROPIC_API_KEY") || ""), MODEL = String(env("TAX_WATCH_MODEL") || SONNET);
  const rest = async (path: string, init: RequestInit = {}, prefer = "") => {
    const r = await doFetch(URL_ + "/rest/v1/" + path, { ...init, headers: { apikey: SERVICE, Authorization: "Bearer " + SERVICE, "Content-Type": "application/json", ...(prefer ? { Prefer: prefer } : {}) } });
    const t = await r.text();
    let j: any = null; try { j = t ? JSON.parse(t) : null; } catch { j = t; }
    if (!r.ok) throw new Error("database " + r.status + ": " + ((j && (j.message || j.error)) || t).toString().slice(0, 200));
    return j;
  };
  const patch = (table: string, id: number, body: unknown) => rest(table + "?id=eq." + id, { method: "PATCH", body: JSON.stringify(body) }, "return=minimal");
  const rpc = (fn: string, args: unknown) => rest("rpc/" + fn, { method: "POST", body: JSON.stringify(args) });

  // a page or document, at most MAX_BYTES, read as it arrives
  async function download(url: string, ms: number): Promise<{ bytes: Uint8Array, type: string }> {
    const r = await doFetch(url, { headers: { "User-Agent": "Mozilla/5.0 (FinCom tax watcher)" }, signal: AbortSignal.timeout(ms) });
    if (!r.ok) { await r.body?.cancel(); throw new Error("HTTP " + r.status + " from " + new URL(url).hostname); }
    if (Number(r.headers.get("content-length") || 0) > MAX_BYTES) { await r.body?.cancel(); throw new Error("larger than 10 MB"); }
    const parts: Uint8Array[] = []; let n = 0;
    for await (const p of r.body!) { n += p.length; if (n > MAX_BYTES) throw new Error("larger than 10 MB"); parts.push(p); }
    const bytes = new Uint8Array(n); let o = 0;
    for (const p of parts) { bytes.set(p, o); o += p.length; }
    return { bytes, type: r.headers.get("content-type") || "" };
  }
  // download with retries; a site that never answers says so in plain words ("Site did not answer (HTTP 403 ...)")
  async function fetchRetry(url: string, ms: number) {
    let last: Error = new Error("no answer");
    for (let i = 0; i <= RETRY_MS.length; i++) {
      try { return await download(url, ms); } catch (e) {
        last = e as Error;
        if (/10 MB/.test(last.message)) throw last;
        if (i < RETRY_MS.length) await sleep(RETRY_MS[i]);
      }
    }
    throw Object.assign(new Error("Site did not answer (" + String(last.message || last).slice(0, 200) + ")"), { noAnswer: true });
  }
  async function read(system: string, content: unknown[]): Promise<Change[]> {
    const res = await doFetch(ANTHROPIC_URL, { method: "POST", headers: { "x-api-key": KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: MODEL, max_tokens: 4000, system, messages: [{ role: "user", content }] }), signal: AbortSignal.timeout(110_000) });
    const msg = await res.json().catch(() => null);
    if (!res.ok || !msg) throw new Error("the reading service answered " + res.status);
    return changesOf(msg);
  }

  async function checkSource(s: any) {
    try {
      const page = await fetchRetry(s.list_url, 15_000);
      const items = parseListing(new TextDecoder().decode(page.bytes), s.list_url);
      if (!items.length) throw Object.assign(new Error("The page answered but no items were found on it (the page may have changed)"), { status: "no_items" });
      const first = !s.last_ok_at;   // the first read only notes what is already listed
      for (let i = 0; i < items.length; i += 200) {
        await rest("tax_documents?on_conflict=source_id,ref_no", { method: "POST", body: JSON.stringify(items.slice(i, i + 200).map((it) => ({
          source_id: s.id, ref_no: it.ref_no, title: it.title, issued_on: it.issued_on, url: it.url, status: first ? "ignored" : "new",
          ...(first ? { summary_plain: "Listed before the watcher started; not read." } : {}) }))) }, "resolution=ignore-duplicates,return=minimal");
      }
      await patch("tax_sources", s.id, { last_checked_at: new Date(now()).toISOString(), last_ok_at: new Date(now()).toISOString(), last_error: null, last_status: "ok" });
    } catch (e) {
      const err = e as Error & { noAnswer?: boolean, status?: string };
      await patch("tax_sources", s.id, { last_checked_at: new Date(now()).toISOString(), last_error: String(err.message || err).slice(0, 500),
        last_status: err.noAnswer ? "no_answer" : err.status || "error" }).catch(() => null);
    }
  }

  const areaKnown = new Map<string, boolean>();
  async function areas(list: Change[]): Promise<Set<string>> {
    for (const a of new Set(list.map((c) => c.area))) {
      if (!areaKnown.has(a)) areaKnown.set(a, AREAS.includes(a) && ((await rest("tax_rates?area=eq." + a + "&select=id&limit=1")) || []).length > 0);
    }
    return new Set([...areaKnown].filter(([, k]) => k).map(([a]) => a));
  }

  async function readDocument(d: any) {
    const { bytes, type } = await fetchRetry(d.url, 60_000);
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (x) => x.toString(16).padStart(2, "0")).join("");
    const pdf = bytes.length > 4 && String.fromCharCode(...bytes.subarray(0, 4)) === "%PDF" || /pdf/i.test(type);
    const text = pdf ? await deps.pdfText(bytes) : plain(new TextDecoder().decode(bytes));
    await patch("tax_documents", d.id, { file_sha256: hash, fetched_at: new Date(now()).toISOString() });
    const ask = "Document " + d.ref_no + (d.issued_on ? ", issued " + d.issued_on : "") + ", from " + d.url + ".";
    const content = pdf ? [{ type: "document", source: { type: "base64", media_type: "application/pdf", data: b64(bytes) } }, { type: "text", text: ask }]
      : [{ type: "text", text: ask + "\n\n" + text.slice(0, 150_000) }];
    const [a, b] = await Promise.all([read(PROMPT_A, content), read(PROMPT_B, content)]);
    const results = gate(a, b, { text, url: d.url, issued_on: d.issued_on, areas: await areas([...a, ...b]) });
    const ref = (/^\d/.test(d.ref_no) ? (/circular/i.test(d.title || "") ? "Circular " : "Notification ") : "") + d.ref_no;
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
    if (!KEY) return reply(500, { ok: false, error: "ANTHROPIC_API_KEY is not set." });
    const t0 = now();
    const sources = (await rest("tax_sources?active=eq.true&select=*&order=id")) || [];
    await Promise.all(sources.map(checkSource));   // side by side (a slow site does not hold up the rest); each failure is kept on its source
    const docs = (await rest("tax_documents?status=eq.new&select=*&order=id&limit=" + MAX_DOCS)) || [];
    let done = 0, failed = 0;
    for (const d of docs) {
      if (now() - t0 > TIME_BUDGET_MS) break;   // the rest wait, still 'new', for the next run
      try { await readDocument(d); done++; } catch (e) {
        failed++;
        await patch("tax_documents", d.id, { status: "failed", summary_plain: "Could not be read: " + String((e as Error).message || e).slice(0, 400) }).catch(() => null);
        await patch("tax_sources", d.source_id, { last_error: (d.ref_no + ": " + String((e as Error).message || e)).slice(0, 500) }).catch(() => null);
      }
    }
    return reply(200, { ok: true, sources: sources.length, documents: done, failed, hosts: OFFICIAL_HOSTS.length });
  };
}

// a PDF's text for the quoted-sentence check (a scanned PDF has none: its changes then wait for a person)
async function pdfText(bytes: Uint8Array): Promise<string> {
  try {
    const { extractText } = await import("npm:unpdf@1.4.0");
    const r = await extractText(new Uint8Array(bytes), { mergePages: true });
    return String(r.text || "");
  } catch { return ""; }
}
export function main() {
  Deno.serve(handler({ env: (k) => Deno.env.get(k), fetch: (...a) => fetch(...a), pdfText }));
}
if (import.meta.main) main();
