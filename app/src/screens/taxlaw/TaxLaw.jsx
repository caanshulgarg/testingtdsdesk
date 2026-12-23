// Tax law (#/tax-law; next-tax-page, the design the owner approved 23-Dec-2026): what the tax watcher (server/tax-watch,
// migration 271) read on the government sites and did with it, in four tabs: Updates (changes filled in by themselves) ·
// Needs a look (a change that waits for a person, its two readings side by side) · Rates in force (the rules the system
// uses, with their history) · Sites checked. Read with the person's own sign-in (271: anyone signed in may read).
// Undo, Use this reading and Not relevant: only for the platform owner (tax_review_allowed, migration 273b, the same check
// as tax_change_undo); everyone else sees the page read-only. A lazy chunk (Main.jsx).
import { useEffect, useState } from "react";
import { Search, Undo2 } from "lucide-react";
import "./taxlaw.css";
/* global Cloud, S, toast, render */

const api = (path, o) => Cloud.api(path, o);
const rpc = (fn, args) => api("rpc/" + fn, { method: "POST", body: args || {} });
const all = async (path) => { const out = []; for (let off = 0; off < 20000; off += 1000) { const r = await api(path + "&limit=1000&offset=" + off); out.push(...(r || [])); if (!r || r.length < 1000) break; } return out; };
const cloudOn = () => { try { return typeof Cloud === "object" && Cloud.on(); } catch (e) { return false; } };
const say = (m) => { try { toast(m); } catch (e) { /* no toast here */ } };
const oops = (e) => say(String((e && e.message) || e || "That did not work.").replace(/^.*?ERROR:\s*/, "").replace(/^tax_\w+:\s*/, ""));

// ------------------------------------------------------------------ words
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const day = (s) => { const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? +m[3] + " " + MON[+m[2] - 1] + " " + m[1] : ""; };
const clock = (d) => d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase().replace(/\s+/g, " ");
// "today 7:10 pm", "Mon 7:10 am" (this week), else "22 Dec, 7:10 pm"
export function when(s, now = new Date()) {
  const d = new Date(s); if (!s || isNaN(d)) return "";
  const a = new Date(d); a.setHours(0, 0, 0, 0); const b = new Date(now); b.setHours(0, 0, 0, 0);
  const n = Math.round((b - a) / 86400000);
  return (n === 0 ? "today" : n === 1 ? "yesterday" : n > 0 && n < 7 ? DAYS[d.getDay()] : d.getDate() + " " + MON[d.getMonth()] + ",") + " " + clock(d);
}
export const inr = (n) => "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const pct = (n) => typeof n === "number" ? n + "%" : String(n || "");
// a limit: a number, or words that start with one ("50000 per month or part")
const money = (v) => typeof v === "number" ? inr(v) : String(v || "").replace(/^(\d+(?:\.\d+)?)/, (x) => inr(+x));

export const AREA = { gst: "GST", tds_tcs: "TDS/TCS", income_tax: "Income tax", payroll: "PF/ESI", other: "Professional tax" };
const TONE = { gst: "violet", tds_tcs: "indigo", income_tax: "sky", payroll: "teal", other: "amber" };
// the tag on a row: TDS or TCS, PF or ESI, as the rule says
export function tagOf(area, r) {
  const v = (r && (r.value || r.new_value)) || {}, w = ((r && (r.code + " " + r.item)) || "") + " " + ((r && r.name) || "");
  if (area === "tds_tcs") return v.kind === "TCS" || /\bTCS\b/i.test(w) ? "TCS" : "TDS";
  if (area === "payroll") return /\bESI/i.test(w) ? "ESI" : "PF";
  if (area === "other") return /professional|\bPT\b/i.test(w) || !r ? "Prof. tax" : "Other";
  return AREA[area] || area;
}
const Tag = ({ area, r }) => <span className="tx-tag" data-tone={TONE[area] || "slate"}>{tagOf(area, r)}</span>;

const NUM_KEYS = ["rate_pct", "cess_pct", "rate_no_pan_pct", "threshold_single_inr", "threshold_aggregate_inr", "amount_inr", "limit_inr", "interest_pct_month", "fee_inr_per_day"];
const KEY_WORD = { rate_pct: "", cess_pct: "cess", rate_no_pan_pct: "rate without PAN", threshold_single_inr: "limit", threshold_aggregate_inr: "limit",
  amount_inr: "amount", limit_inr: "limit", interest_pct_month: "interest", fee_inr_per_day: "late fee" };
const UNIT = { threshold_single_inr: " a payment", threshold_aggregate_inr: " a year", interest_pct_month: " a month", fee_inr_per_day: " a day" };
const fmtKey = (k, n) => typeof n !== "number" ? String(n || "") : /_inr$/.test(k) || k === "fee_inr_per_day" ? inr(n) : n + "%";
const lower = (s) => String(s || "").replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
// one plain sentence for a change: "GST on namkeen and bhujia cut from 12% to 5%", "TDS on professional fees: limit
// raised from ₹30,000 to ₹50,000 a year"
export function sentence(c) {
  const v = c.new_value || {}, o = c.old_value || {}, k = NUM_KEYS.find((x) => typeof v[x] === "number") || "rate_pct";
  const n = v[k], was = o[k], what = KEY_WORD[k], u = UNIT[k] || "";
  const on = tagOf(c.area, c) + " on " + lower(c.item || c.code) + (what ? ": " + what : "");
  if (typeof n !== "number") return on + " changed";
  return on + " " + (typeof was !== "number" ? "set at " + fmtKey(k, n) : was === n ? "kept at " + fmtKey(k, n) : (n < was ? "cut" : "raised") + " from " + fmtKey(k, was) + " to " + fmtKey(k, n)) + u;
}
// what a reading says, in a few words: "5%", "limit a year ₹50,000"
const valueWords = (v) => NUM_KEYS.filter((k) => typeof (v || {})[k] === "number").map((k) => (KEY_WORD[k] ? KEY_WORD[k] + " " : "") + fmtKey(k, v[k]) + (UNIT[k] || "")).join(" · ");

// the watcher's reasons (server/tax-watch/index.ts gate, 271 tax_change_apply), in plain words
const REASONS = [
  [/^only one read found/, "Only one of the two readings found this change."],
  [/^the read gave an incomplete/, "A reading left out the code, the item or the start date."],
  [/^the quoted sentence was not found/, "The sentence quoted for it is not in the notice."],
  [/^the quoted sentence does not state the new (\w+) \(([^)]+)\)/, (m) => "The sentence quoted does not state the new " + (KEY_WORD[m[1]] || "rate") + " (" + m[2] + ")."],
  [/serial|S\. ?No/i, "The notice changes a line of a schedule by its serial number, so which item it is is not certain."],
  [/^the document is not on a listed government site \(([^)]+)\)/, (m) => "This notice did not come from an official government site (" + m[1] + ")."],
  [/^no rules exist yet for the area (\w+)/, (m) => "FinCom has no rules yet for " + (AREA[m[1]] || m[1]) + "."],
  [/^the document's issue date is not known/, "The notice's date could not be read."],
  [/^the start date is more than 2 years/, "The start date is more than 2 years from the notice's date."],
  [/^several rules for this code/, "This code has several rules on that date (by description); choose by hand."],
  [/^a later rule for this code already exists/, "A later rule for this code is already there."],
  [/^a rule already starts on that date/, "A rule for this code already starts on that date."],
  [/^no start date/, "No start date was found."],
  [/scanned|no text/i, "This notice was a scanned image; it could not be read."],
];
export function plainReason(r, a, b) {
  // a reading's own failures are said under that reading
  const parts = String(r || "").split(/;\s*/).filter((p) => p && !/^reading [AB]: /.test(p));
  // two readings that both found it but differ: say on what
  if (a && b) {
    const on = [];
    if (valueWords(a.new_value) !== valueWords(b.new_value)) on.push("the value (" + valueWords(a.new_value) + " vs " + valueWords(b.new_value) + ")");
    if (a.effective_from !== b.effective_from) on.push("the start date (" + day(a.effective_from) + " vs " + day(b.effective_from) + ")");
    if ((a.effective_to || "") !== (b.effective_to || "")) on.push("the end date (" + (day(a.effective_to) || "none") + " vs " + (day(b.effective_to) || "none") + ")");
    if (on.length) return ["The two readings disagreed on " + on.join(" and ") + ".", ...parts.filter((p) => !/^the two readings disagreed/.test(p)).map(plainPart)].join(" ");
  }
  const out = parts.map(plainPart);
  return [...new Set(out)].join(" ") || "FinCom could not be certain of this change.";
}
function plainPart(p) { for (const [re, w] of REASONS) { const m = p.match(re); if (m) return typeof w === "function" ? w(m) : w; } return p.charAt(0).toUpperCase() + p.slice(1) + (/[.!?]$/.test(p) ? "" : "."); }
// a reading may be chosen only when it passed every evidence check on its own (the watcher's gate) and the change waits
// only because the readings disagreed or one read found it: the same rule as tax_review_choose (migration 273b)
const GATE = [["complete", "incomplete"], ["quote_in_doc", "the quote is not in the notice"], ["code_in_quote", "the quote does not name the code"],
  ["number_in_quote", "the quote does not state the new number"], ["official_host", "not an official government site"], ["area_known", "no rules yet for the area"],
  ["sane", "the value is not sane"], ["date_ok", "the date is not certain"]];
export function whyNot(c, r, name) {
  if (!r) return "There is no reading " + name.toUpperCase() + ".";
  if (!r.new_value || !/^\d{4}-\d{2}-\d{2}$/.test(String(r.effective_from || ""))) return "Reading " + name.toUpperCase() + " has no value or no start date.";
  const failed = GATE.filter(([k]) => !(r.gate && r.gate[k] === true)).map(([, w]) => w);
  if (failed.length) return "Reading " + name.toUpperCase() + " failed the evidence check (" + failed.join(", ") + "); it cannot be applied.";
  const other = String(c.reason || "").split(/;\s*/).filter((p) => p && !/^(the two readings disagreed|only one read found this change|reading [AB]: )/.test(p));
  if (other.length) return "This change waits for another reason (" + other.map(plainPart).join(" ") + "); it cannot be applied from here.";
  return "";
}

// a rule's cells
export function codeOf(r) {
  const v = r.value || {};
  if (r.area === "gst") return { main: (/^99/.test(r.code) ? "SAC " : "HSN ") + r.code, old: "" };
  return { main: r.code, old: v.section_old && v.section_old !== r.code ? v.section_old : "" };
}
export function rateOf(v) {
  v = v || {};
  if (v.rate_pct != null) return pct(v.rate_pct) + (typeof v.cess_pct === "number" && v.cess_pct ? " + cess " + v.cess_pct + "%" : "");
  if (typeof v.amount_inr === "number") return inr(v.amount_inr);
  return "—";
}
export function limitOf(v) {
  v = v || {};
  const s = v.threshold_single_inr, a = v.threshold_aggregate_inr, out = [];
  if (s != null && s !== 0) out.push(money(s) + (typeof s === "number" ? " a payment" : ""));
  if (a != null && a !== 0) out.push(money(a) + " a year");
  if (typeof v.limit_inr === "number") out.push(inr(v.limit_inr));
  if (!out.length && (s === 0 || a === 0)) return "No limit";
  return out.join(", ") || "—";
}
export function sourceOf(r) {
  const v = r.value || {};
  if (v.notification) return "Notification " + v.notification;
  if (v.act) return "Income-tax Act " + v.act;
  try { return new URL(r.source_url).hostname.replace(/^www\./, ""); } catch (e) { return ""; }
}
const today = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
export const inForce = (r, on = today()) => r.status !== "undone" && r.effective_from <= on && (!r.effective_to || r.effective_to >= on);
export const unverified = (r) => (r.value || {}).verified === false;

// the next check (271's schedule: 06:10 and 19:10 India time)
const nextCheck = () => { const ist = new Date(Date.now() + 5.5 * 3600000), m = ist.getUTCHours() * 60 + ist.getUTCMinutes(); return m >= 370 && m < 1150 ? "7:10 pm" : "6:10 am"; };
export function siteStatus(s) {
  switch (s.last_status) {
    case "ok": return { ok: true, w: "Read ✓" };
    case "no_answer": return { w: "Site did not answer — tried 3 times, will try again " + nextCheck() };
    case "no_items": return { w: "Site answered, but no notices were found — the page may have changed" };
    case "cert_problem": return { w: "The site's security certificate is incomplete — nothing was read" };
    case "error": return { w: "Could not be read" + (s.last_error ? ": " + String(s.last_error).slice(0, 80) : "") + " — will try again " + nextCheck() };
    default: return { w: "Not checked yet" };
  }
}
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch (e) { return ""; } };

// ------------------------------------------------------------------ data
// the page's first load: applied changes of the last 90 days (at most 200), the ones that wait (at most 200), the sites;
// the rules only when Rates in force opens (loadRates), a code's history only when its row opens (loadHistory)
const CH = "tax_changes?select=id,document_id,area,code,item,old_value,new_value,effective_from,effective_to,citation,read_a,read_b,agree,status,reason,created_at,applied_at";
export async function loadTaxLaw() {
  const month = new Date(); month.setDate(1); month.setHours(0, 0, 0, 0);
  const since = new Date(Date.now() - 90 * 86400000).toISOString();
  const [applied, review, sources, monthDocs, owner] = await Promise.all([
    api(CH + "&status=eq.applied&applied_at=gte." + encodeURIComponent(since) + "&order=applied_at.desc,id.desc&limit=200"),
    api(CH + "&status=eq.needs_review&order=created_at.desc,id.desc&limit=200"),
    api("tax_sources?select=id,name,area,kind,list_url,active,last_checked_at,last_ok_at,last_error,last_status&order=id"),
    all("tax_documents?select=source_id&created_at=gte." + encodeURIComponent(month.toISOString()) + "&order=id"),
    rpc("tax_review_allowed", {}).catch(() => false),
  ]);
  const changes = [...(applied || []), ...(review || [])];
  const ids = [...new Set(changes.map((c) => c.document_id).filter(Boolean))];
  const docs = ids.length ? await api("tax_documents?select=id,source_id,ref_no,title,url,issued_on,status,summary_plain&id=in.(" + ids.join(",") + ")") : [];
  return { changes, sources: sources || [], monthDocs, docs: new Map((docs || []).map((d) => [d.id, d])), owner: owner === true };
}

// ------------------------------------------------------------------ the page
// [key, words, words on a phone]
const TABS = [["updates", "Updates", "Updates"], ["review", "Needs a look", "Needs a look"], ["rates", "Rates in force", "Rates"], ["sites", "Sites checked", "Sites"]];
const Ok = ({ s = 16 }) => <span className="tx-okdot" style={{ width: s, height: s, fontSize: s * 0.6 }} aria-hidden="true">✓</span>;
const Notice = ({ d, btn }) => d && d.url ? <a className={btn ? "btn small" : "tx-link"} href={d.url} target="_blank" rel="noopener noreferrer">Open notice ↗</a> : null;
const FOOT = "Posted entries and filed returns are never changed. New entries use the new rate; older entries are checked against the rate of their date.";

export default function TaxLaw() {
  const [data, setData] = useState(null), [err, setErr] = useState(""), [tab, setTab] = useState(S.taxTab || "updates"), [busy, setBusy] = useState(0);
  const load = () => loadTaxLaw().then((d) => {
    setData(d); setErr("");
    const n = d.changes.filter((c) => c.status === "needs_review").length;
    if (n < 200 && S.taxReview !== n) { S.taxReview = n; try { render(); } catch (e) { /* the sidebar shows it next time */ } }
  }, (e) => setErr(String((e && e.message) || e)));
  useEffect(() => { if (cloudOn()) load(); }, []);
  const pick = (t) => { S.taxTab = t; setTab(t); };
  const act = async (id, fn, args, done) => {
    setBusy(id);
    try { const r = await rpc(fn, args); if (r && r.ok === false) say("Not filled in: " + plainReason(r.reason)); else say(done); await load(); }
    catch (e) { oops(e); } finally { setBusy(0); }
  };
  if (!cloudOn()) return <div className="tx" data-taxlaw=""><p className="note" data-none="cloud">Sign in to see the tax law updates FinCom has read from the government sites.</p></div>;
  if (err && !data) return <div className="tx" data-taxlaw=""><p className="note" data-none="error">The tax law updates could not be loaded. <button className="linkbtn" onClick={load}>Try again</button></p></div>;
  if (!data) return <div className="tx" data-taxlaw="" data-loading-page=""><p className="note">Loading the tax law updates…</p></div>;

  const applied = data.changes.filter((c) => c.status === "applied"), review = data.changes.filter((c) => c.status === "needs_review");
  const week = Date.now() - 7 * 86400000, thisWeek = applied.filter((c) => Date.parse(c.applied_at || c.created_at) >= week).length;
  const active = data.sources.filter((s) => s.active), last = active.map((s) => s.last_checked_at).filter(Boolean).sort().pop();
  const allOk = active.length && active.every((s) => s.last_status === "ok");
  return <div className="tx" data-taxlaw="">
    <div className="pane tx-sum" data-tx-sum="">
      <span className={"tx-okdot" + (allOk ? "" : " warn")} aria-hidden="true">{allOk ? "✓" : "!"}</span>
      <span>Last checked <b>{last ? when(last) : "not yet"}</b></span><span className="note tx-dot">·</span>
      <span><b>{active.length.toLocaleString("en-IN")}</b> official sites</span><span className="note tx-dot">·</span>
      <span><b>{thisWeek.toLocaleString("en-IN")}</b> {thisWeek === 1 ? "change" : "changes"} this week</span>
      {review.length ? <><span className="note tx-dot">·</span><button type="button" className="tx-warnlink" onClick={() => pick("review")}>{review.length} {review.length === 1 ? "needs" : "need"} a look</button></> : null}
      <span className="note tx-twice">Checked twice a day</span>
    </div>
    <div className="tx-tabs" role="tablist">
      {TABS.map(([k, w, sw]) => <button key={k} type="button" role="tab" className="tx-tab" data-tx-tab={k} aria-selected={tab === k} onClick={() => pick(k)}>
        <span className="tx-long">{w}</span><span className="tx-short">{sw}</span>{k === "review" && review.length ? <span className="tx-n" data-tx-count="">{review.length}</span> : null}</button>)}
      <span className="note tx-who" data-tx-who={data.owner ? "owner" : "read"}>{data.owner ? "You can undo and choose readings" : "Read-only — only FinCom's owner can undo or choose"}</span>
    </div>
    {tab === "updates" && <Updates list={applied} docs={data.docs} owner={data.owner} busy={busy} undo={(c) => act(c.id, "tax_change_undo", { p_id: c.id }, "Undone: the rule before it is back in force.")} />}
    {tab === "review" && <Review list={review} docs={data.docs} sources={data.sources} owner={data.owner} busy={busy}
      choose={(c, r) => act(c.id, "tax_review_choose", { p_id: c.id, p_read: r }, "Filled in with reading " + r.toUpperCase() + ".")}
      ignore={(c) => act(c.id, "tax_review_ignore", { p_id: c.id }, "Set aside: nothing was filled in.")} />}
    {tab === "rates" && <Rates />}
    {tab === "sites" && <Sites sources={data.sources} monthDocs={data.monthDocs} />}
    <p className="note tx-foot" data-tx-foot="">{tab === "review" ? "Something lands here when the two readings differ, the quoted sentence is not in the notice, the notice could not be read, or it did not come from an official government site."
      : tab === "sites" ? "FinCom only fills in from official government sites (.gov.in / .nic.in). News and blogs are never used." : FOOT}</p>
    {tab === "review" || tab === "sites" ? <p className="note tx-foot">{FOOT}</p> : null}
  </div>;
}

const refOf = (c, d) => (d && (d.ref_no || d.title)) || c.citation || "";
function Updates({ list, docs, owner, busy, undo }) {
  if (!list.length) return <p className="note tx-empty" data-tx-empty="updates">No changes have been filled in yet. FinCom checks the government sites twice a day.</p>;
  return <div data-tx-list="updates">{list.map((c) => {
    const d = docs.get(c.document_id);
    return <div key={c.id} className="pane tx-card" data-tx-change={c.id}>
      <div className="tx-area"><Tag area={c.area} r={c} /></div>
      <div className="tx-body">
        <div className="tx-title">{sentence(c)}</div>
        <div className="tx-meta">From <b>{day(c.effective_from)}</b>{c.effective_to ? <> to <b>{day(c.effective_to)}</b></> : null}{refOf(c, d) ? " · " + refOf(c, d) : ""}{d && d.url ? " · " : ""}<Notice d={d} /></div>
        <div className="tx-filled"><Ok /> Filled in automatically — both readings agreed <span className="note tx-at">found {when(c.applied_at || c.created_at)}</span></div>
      </div>
      {owner && <button type="button" className="btn small tx-undo" data-tx-undo={c.id} disabled={busy === c.id} onClick={() => undo(c)}><Undo2 width={14} height={14} aria-hidden="true" /> Undo</button>}
    </div>;
  })}</div>;
}

function Reading({ name, r, on, pick, owner, why, group }) {
  if (!r) return <div className="tx-read none" data-tx-read={name}><div className="tx-rh"><b>Reading {name.toUpperCase()}</b></div><div className="tx-q">The second reading did not find this change.</div></div>;
  const quote = r.citation || (r.citations || [])[0] || "";
  return <label className={"tx-read" + (on ? " on" : "")} data-tx-read={name}>
    {owner && <input type="radio" name={group} checked={on} onChange={pick} className="tx-radio" />}
    <div className="tx-rh"><b>Reading {name.toUpperCase()}</b><span className="note">·</span><span>starts <b>{day(r.effective_from) || "not given"}</b></span>
      {valueWords(r.new_value) ? <><span className="note">·</span><span>{valueWords(r.new_value)}</span></> : null}</div>
    {quote ? <div className="tx-q">“{quote}” {r.gate && r.gate.quote_in_doc ? <span className="tx-found">✓ found in notice</span> : <span className="tx-notfound">not found in the notice</span>}</div> : null}
    {why ? <div className="tx-rwhy" data-tx-rwhy={name}>{why}</div> : null}
  </label>;
}
function ReviewCard({ c, d, src, owner, busy, choose, ignore }) {
  const a = c.read_a, b = c.read_b, wa = whyNot(c, a, "a"), wb = whyNot(c, b, "b");
  // the reading picked first: one that may be used (A when both or neither may)
  const [sel, setSel] = useState(!wa || wb ? "a" : "b");
  const usable = !(sel === "a" ? wa : wb);
  return <div className="pane tx-card tx-look" data-tx-review={c.id}>
    <div className="tx-lh"><Tag area={c.area} r={c} /><b className="tx-title">{c.item ? sentence(c) : (d && d.title) || "A new notice"}</b></div>
    <div className="note tx-meta">{refOf(c, d) || (src && src.name) || ""} · found {when(c.created_at)}{d && d.url ? " · " : ""}<Notice d={d} /></div>
    <div className="tx-why" data-tx-why=""><b>!</b><span>{plainReason(c.reason, a, b)}</span></div>
    {a || b ? <div className="tx-reads"><Reading name="a" r={a} on={sel === "a"} pick={() => setSel("a")} owner={owner} why={wa} group={"tx-read-" + c.id} /><Reading name="b" r={b} on={sel === "b"} pick={() => setSel("b")} owner={owner} why={b ? wb : ""} group={"tx-read-" + c.id} /></div>
      : <div className="tx-none">No reading could be taken from this notice, so FinCom did not guess. Open it and tell FinCom if it changes a rate.</div>}
    <div className="tx-acts">
      <Notice d={d} btn />
      {owner && <button type="button" className={"btn small" + (usable ? " primary" : "")} data-tx-choose={c.id} disabled={!usable || busy === c.id} title={usable || !(a || b) ? undefined : (sel === "a" ? wa : wb)} onClick={() => choose(c, sel)}>{a || b ? "Use reading " + sel.toUpperCase() : "Use this reading"}</button>}
      {owner && <button type="button" className="btn small" data-tx-ignore={c.id} disabled={busy === c.id} onClick={() => ignore(c)}>Not relevant</button>}
      <span className="note tx-until">{owner ? "Nothing is filled in until you choose." : "Nothing is filled in until FinCom's owner chooses."}</span>
    </div>
  </div>;
}
function Review({ list, docs, sources, owner, busy, choose, ignore }) {
  if (!list.length) return <p className="note tx-empty" data-tx-empty="review">Nothing needs a look. Every change found so far was certain and is filled in.</p>;
  const bySrc = new Map(sources.map((s) => [s.id, s]));
  return <div data-tx-list="review">{list.map((c) => { const d = docs.get(c.document_id); return <ReviewCard key={c.id} c={c} d={d} src={d && bySrc.get(d.source_id)} owner={owner} busy={busy} choose={choose} ignore={ignore} />; })}</div>;
}

const CAP = 200;
const RATE = "tax_rates?select=id,area,code,item,value,effective_from,effective_to,source_url,document_id,status";
// PostgREST's quoted value: no quotes or backslashes of the person's own
const quoted = (w) => '"' + String(w).replace(/["\\]/g, "") + '"';
// the rules in force (open-ended, active, started), searched and filtered on the server, at most 200
export function ratesPath(q, area, unc) {
  const and = [], w = String(q || "").trim().replace(/["\\]/g, "").replace(/\*/g, "");
  if (!unc) and.push("or(value->>verified.is.null,value->>verified.neq.false)");
  if (w) and.push("or(" + ["item", "code", "value->>section_old"].map((k) => k + ".ilike." + quoted("*" + w + "*")).join(",") + ")");
  return RATE + "&effective_to=is.null&status=eq.active&effective_from=lte." + today() + (area ? "&area=eq." + encodeURIComponent(area) : "")
    + (and.length ? "&and=" + encodeURIComponent("(" + and.join(",") + ")") : "") + "&order=area,code,id&limit=" + CAP;
}
export const historyPath = (r) => RATE + "&area=eq." + encodeURIComponent(r.area) + "&code=eq." + encodeURIComponent(r.code) + "&status=neq.undone&order=effective_from,id&limit=50";
function Rates() {
  const [q, setQ] = useState(""), [area, setArea] = useState(""), [unc, setUnc] = useState(false), [open, setOpen] = useState(null);
  const [rows, setRows] = useState(null), [err, setErr] = useState(""), [hist, setHist] = useState({});
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => api(ratesPath(q, area, unc)).then((r) => { if (live) { setRows(r || []); setErr(""); } }, (e) => { if (live) setErr(String((e && e.message) || e)); }), q ? 250 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [q, area, unc]);
  const toggle = (r) => {
    if (open === r.id) return setOpen(null);
    setOpen(r.id);
    const k = r.area + "|" + r.code;
    if (!hist[k]) api(historyPath(r)).then((h) => setHist((m) => ({ ...m, [k]: h || [] })), () => setHist((m) => ({ ...m, [k]: [] })));
  };
  const on = today(), shown = rows || [];
  return <div data-tx-list="rates">
    <div className="tx-tools">
      <span className="tx-search"><Search width={16} height={16} aria-hidden="true" /><input type="search" value={q} placeholder="Search item or section" aria-label="Search item or section" data-tx-search="" onChange={(e) => setQ(e.target.value)} /></span>
      <span className="tx-chips">{Object.entries(AREA).map(([k, w]) => <button key={k} type="button" className="tx-chip" data-tx-chip={k} aria-pressed={area === k} onClick={() => setArea(area === k ? "" : k)}>{w}</button>)}</span>
      <label className="tx-unc"><input type="checkbox" checked={unc} data-tx-unc="" onChange={(e) => setUnc(e.target.checked)} /> Show unconfirmed (not used)</label>
    </div>
    {err ? <p className="note tx-empty" data-tx-empty="error">The rules could not be loaded: {err}</p> : rows == null ? <p className="note tx-empty" data-tx-loading="">Loading the rules in force…</p> :
      !shown.length ? <p className="note tx-empty" data-tx-empty="rates">No rule in force matches.</p> :
      <div className="pane tx-tablewrap"><table className="tx-table">
        <colgroup><col className="c-item" /><col className="c-code" /><col className="c-rate" /><col /><col className="c-from" /><col className="c-src" /></colgroup>
        <thead><tr><th>Item</th><th>Code</th><th>Rate</th><th>Limit</th><th>From</th><th>Source</th></tr></thead>
        <tbody>{shown.map((r) => {
          const c = codeOf(r), o = open === r.id, hs = o ? hist[r.area + "|" + r.code] : null;
          return [<tr key={r.id} className={"tx-row" + (o ? " open" : "") + (unverified(r) ? " unc" : "")} data-tx-rate={r.id} data-unverified={unverified(r) ? "" : undefined} onClick={() => toggle(r)}>
            <td><button type="button" className="tx-exp" aria-expanded={o} onClick={(e) => { e.stopPropagation(); toggle(r); }}><span className="tx-chev" aria-hidden="true">{o ? "▾" : "▸"}</span><Tag area={r.area} r={r} /><b>{r.item}</b></button>
              {unverified(r) && <span className="tx-uncw">Unconfirmed — not used</span>}</td>
            <td className="nw"><b>{c.main}</b>{c.old ? <span className="note"> (old {c.old})</span> : null}</td>
            <td className="nw"><b>{rateOf(r.value)}</b></td><td>{limitOf(r.value)}</td><td className="nw">{day(r.effective_from)}</td>
            <td className="note">{r.source_url ? <a href={r.source_url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>{sourceOf(r)}</a> : sourceOf(r)}</td>
          </tr>, o ? <tr key={r.id + "h"} className="tx-histrow"><td colSpan={6}><div className="tx-hist" data-tx-hist={r.id}>
            <div className="tx-hh">History — each entry is checked against the rate of its date</div>
            {!hs ? <div className="note tx-h">Loading…</div> : hs.map((h, i) => { const now = inForce(h, on), hc = codeOf(h); return <div key={h.id} className={"tx-h" + (now ? " now" : "")}>
              {now ? <Ok /> : <span className="tx-ring" aria-hidden="true" />}<b>{rateOf(h.value)}</b><span>{limitOf(h.value)}</span><span>{hc.main}{hc.old ? " (old " + hc.old + ")" : ""}</span>
              <span>{h.effective_to ? (i === 0 ? "until " : day(h.effective_from) + " – ") + day(h.effective_to) : "from " + day(h.effective_from)}</span>
              <span className="note">{sourceOf(h)}{now ? <> · <b className="tx-inforce">in force</b></> : h.effective_from > on ? " · from a later date" : ""}{unverified(h) ? " · unconfirmed" : ""}</span></div>; })}
          </div></td></tr> : null];
        })}</tbody></table></div>}
    {shown.length >= CAP && <p className="note tx-more" data-tx-more="">Showing the first {CAP.toLocaleString("en-IN")} rules. Search or choose an area to narrow.</p>}
  </div>;
}

function Sites({ sources, monthDocs }) {
  const n = new Map(); monthDocs.forEach((d) => n.set(d.source_id, (n.get(d.source_id) || 0) + 1));
  const list = sources.filter((s) => s.active);
  if (!list.length) return <p className="note tx-empty" data-tx-empty="sites">No government sites are set up yet.</p>;
  return <div className="pane tx-tablewrap" data-tx-list="sites"><table className="tx-table tx-sites">
    <colgroup><col /><col className="c-area" /><col className="c-last" /><col className="c-status" /><col className="c-found" /></colgroup>
    <thead><tr><th>Official site</th><th>Area</th><th>Last checked</th><th>Status</th><th className="r">Found this month</th></tr></thead>
    <tbody>{list.map((s) => { const st = siteStatus(s), k = n.get(s.id) || 0; return <tr key={s.id} className={st.ok ? "" : "tx-bad"} data-tx-site={s.id}>
      <td><b>{String(s.name).replace(/:\s*/, " — ")}</b><div className="note tx-host">{hostOf(s.list_url)}</div></td>
      <td><Tag area={s.area} r={{ code: "", item: "", name: s.name }} /></td>
      <td className="nw">{s.last_checked_at ? when(s.last_checked_at) : "—"}</td>
      <td>{st.ok ? <span className="tx-read-ok">{st.w}</span> : <span className="tx-warn" data-tx-status={s.last_status || "none"}>{st.w}</span>}</td>
      <td className="r">{k ? <b>{k.toLocaleString("en-IN")}</b> : <span className="note">0</span>}</td></tr>; })}</tbody></table></div>;
}
