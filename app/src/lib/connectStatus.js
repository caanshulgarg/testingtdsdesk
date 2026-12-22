// Tally connect (W3): the one place the app names W1's server contract (migration 269: tally_connect_status, and
// tally-ingest's user kinds mint_install, pause, resume, resume_all), so the names line up in one edit. Everything the
// Tally page draws comes from tally_connect_status, read again while the page is open; the speed of reading ("about 1,200
// entries/min · about 20 min left") is worked out here from successive reads, with no call of its own.
export const FN_STATUS = "tally_connect_status";
export const KIND = { mint: "mint_install", pause: "pause", resume: "resume", resumeAll: "resume_all" };
// the support number for "Get help on WhatsApp" (digits, country code first); empty: WhatsApp opens with the reason
// written and the person picks whom to send it to
export const SUPPORT_WA = "";

const missingFn = (e) => /PGRST202|Could not find the function|schema cache|does not exist|\b404\b/i.test(String((e && e.message) || e));
const num = (v) => (v == null || v === "" || isNaN(Number(v)) ? null : Number(v));

// masters by type, as the page names them. W1 (migration 269) sends {ledgers, groups, debtors, creditors, stockItems,
// costCentres, voucherTypes, readAt, ...}: the kinds FinCom keeps no list of come null and are not shown (never a 0);
// Parties are the debtors and creditors
export const MASTER_TYPES = [["ledgers", "Ledgers"], ["groups", "Groups"], ["parties", "Parties"], ["stockItems", "Stock items"], ["costCentres", "Cost centres"], ["voucherTypes", "Voucher types"]];
function mastersOf(m) {
  if (!m || typeof m !== "object") return [];
  const at = m.readAt || "", v = Object.assign({}, m, { parties: m.debtors == null && m.creditors == null ? null : (num(m.debtors) || 0) + (num(m.creditors) || 0) });
  return MASTER_TYPES.filter(([k]) => num(v[k]) != null).map(([k]) => ({ type: k, count: num(v[k]), read_at: at }));
}
// done | reading | stopped | paused | queued (W1's words)
function yearsOf(ys) {
  return [].concat(ys || []).filter(Boolean).map((y) => {
    const count = num(y.entries) || 0, tally = num(y.tallyCount), state = String(y.state || "queued");
    return { fy: String(y.fy || ""), count, tally, state, pct: num(y.pct), from: y.from || "", to: y.to || "" };
  });   // (newest first, as sent)
}
// a computer's label, never its Windows name (W1's `computer` is tally_devices.name): the app's own "Computer K7R"
const pcWord = (id) => { try { const w = typeof PcName === "object" && id ? PcName.label(id) : ""; return w ? w.charAt(0).toUpperCase() + w.slice(1) : "Tally computer"; } catch (e) { return "Tally computer"; } };
// one row a linked client (W1's columns)
export function normRow(x) {
  return {
    client: String(x.client_id || ""), name: x.client_name || "", company: x.company || "", book: String(x.book_id || ""),
    how: x.how || "auto", linkedAt: x.linked_at || "", paused: !!x.paused, pausedAt: x.paused_at || "",
    device: String(x.device_id || ""), computer: pcWord(x.device_id), online: x.bridge_online == null ? null : !!x.bridge_online,
    lastSeen: x.last_seen || "", lastChange: x.last_change_at || "", masters: mastersOf(x.masters), years: yearsOf(x.years), fail: x.fail_reason || "",
    totals: null,   // (no totals in W1: the totals check stays hidden until FinCom has both sides)
  };
}
export const entriesOf = (r) => r.years.reduce((a, y) => a + y.count, 0);
export const mastersCount = (r) => r.masters.reduce((a, m) => a + (m.count || 0), 0);
export const fully = (r) => r.years.length > 0 && r.years.every((y) => y.state === "done");
export const readingNow = (r) => !r.paused && r.years.some((y) => y.state === "reading");
export const stoppedOf = (r) => r.years.find((y) => y.state === "stopped") || null;
// what is left of the year(s) being read now, when Tally's own count of them is known, else null (the older years
// waiting have no count until they are read: their time is not guessed)
export function leftOf(r) {
  let n = 0, any = false;
  for (const y of r.years) { if (y.state !== "reading") continue; if (y.tally == null) return null; n += Math.max(0, y.tally - y.count); any = true; }
  return any ? n : null;
}

// ---- the speed of reading, from the reads of tally_connect_status in the last minutes (per book)
const SAMPLES = new Map(), WINDOW = 10 * 60000;
export function sample(key, n, t) {
  const a = (SAMPLES.get(key) || []).filter((s) => t - s.t <= WINDOW && s.n <= n);   // (a count that went down: a fresh start)
  if (!a.length || a[a.length - 1].n !== n || t - a[a.length - 1].t > 60000) a.push({ t, n });
  SAMPLES.set(key, a);
}
// {perMin, minLeft} or null: needs 45 s of reads and entries that moved; minLeft only when what is left is known
export function rateOf(key, left) {
  const a = SAMPLES.get(key) || [];
  if (a.length < 2) return null;
  const f = a[0], l = a[a.length - 1], mins = (l.t - f.t) / 60000;
  if (mins < 0.75 || l.n <= f.n) return null;
  const perMin = (l.n - f.n) / mins;
  return { perMin, minLeft: left == null ? null : Math.max(1, Math.ceil(left / perMin)) };
}
const nfIn = (n) => Math.round(n).toLocaleString("en-IN");
const roundRate = (n) => (n >= 1000 ? Math.round(n / 100) * 100 : n >= 100 ? Math.round(n / 10) * 10 : Math.max(1, Math.round(n)));
export function rateWords(x) {
  if (!x) return "";
  const m = x.minLeft, left = m == null ? "" : m < 60 ? " · about " + m + " min left" : " · about " + (Math.round(m / 6) / 10).toString().replace(/\.0$/, "") + " h left";
  return "about " + nfIn(roundRate(x.perMin)) + " entries/min" + left;
}

// ---- the read itself, kept for every part of the page; null until answered, {off: true} on a cloud without it
export const ST = { rows: null, at: 0, off: false, err: "", busy: false };
const call = (fn, args) => TCloud.rpc(fn, args || {});
export async function readStatus() {
  if (ST.busy || ST.off || typeof TCloud !== "object" || !TCloud.on()) return ST;   // (known missing: not asked again this session)
  ST.busy = true;
  try {
    const j = await call(FN_STATUS);
    const list = Array.isArray(j) ? j : null;
    if (!list) throw new Error("FinCom's cloud answered without the clients");
    const t = Date.now();
    ST.rows = list.map(normRow);
    ST.rows.forEach((r) => sample(r.book || r.client, entriesOf(r), t));
    ST.at = t; ST.err = ""; ST.off = false;
  } catch (e) {
    if (missingFn(e)) ST.off = true; else ST.err = String((e && e.message) || e);
  } finally { ST.busy = false; }
  return ST;
}
// the new page is on once FinCom's cloud answers tally_connect_status (AutoLink and the first-week message step aside)
export const connectOn = () => !!ST.rows && !ST.off;

// a cloud before migration 269 answers the kinds 409 {notReady}: the page as before
const post = (body) => TCloudUp.post(body, {}).catch((e) => { if (e && e.status === 409) { ST.off = true; if (typeof render === "function") render(); } throw e; });
export const mintInstall = () => post({ kind: KIND.mint });   // -> {token, expires_at}
export const pauseBook = (book) => post({ kind: KIND.pause, book });
export const resumeBook = (book) => post({ kind: KIND.resume, book });
export const resumeAll = () => post({ kind: KIND.resumeAll });
// the setup's file name carries the install token (the installer reads it: W2's FinComBridge.nsi)
export const tokenFile = (file, token) => String(file || "FinComBridge-Setup.exe").replace(/\.exe$/i, "") + "-" + token + ".exe";
export const okToken = (t) => /^[0-9a-f]{32}$/.test(String(t || ""));
