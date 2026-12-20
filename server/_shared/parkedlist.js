// FinCom Bridge 2.5.39 (next-parked-read, migration 259): Tally's parked entries (TallyPrime 3.0+'s Import Exceptions), as
// the bridge's FinComParked read sends them ({kind:"parked_list"}), and the one line FinCom shows beside a held entry.
// Shared by tally-ingest (parkedPart: what it takes) and the app (parkedLine: what it says). Pure. Shown and logged only:
// nothing here sends, resends or settles an entry (migration 258's rules are unchanged).
export const PARKED_MAX = 2000;
export const PARKED_CANT = "This Tally can't show FinCom its parked entries; check Alt+O (Import) › Exceptions.";
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// a FinCom mark as the register keeps it (tally_fincom_id: letters and digits only)
export const markKey = (s) => String(s ?? "").replace(/^\s*TDSDesk:/i, "").replace(/[^A-Za-z0-9]/g, "");

const day8 = (v) => {
  const x = String(v ?? "");
  if (!/^\d{8}$/.test(x)) return "";
  const t = new Date(Date.UTC(+x.slice(0, 4), +x.slice(4, 6) - 1, +x.slice(6, 8)));
  return t.getUTCFullYear() === +x.slice(0, 4) && t.getUTCMonth() === +x.slice(4, 6) - 1 && t.getUTCDate() === +x.slice(6, 8) ? x.slice(0, 4) + "-" + x.slice(4, 6) + "-" + x.slice(6, 8) : "";
};

// when the bridge read Tally (its read_at, RFC 3339): null when absent, unreadable, ahead of now by more than 5 minutes or
// older than 3 days (the database then keeps the time it was received)
function readAtOf(v, now) {
  const t = Date.parse(String(v ?? ""));
  return Number.isFinite(t) && t <= now + 300000 && t >= now - 3 * 864e5 ? new Date(t).toISOString() : null;
}
// the bridge's call checked: {day, readAt, ok, why, form, rows, unmarked, more} or null (not one FinCom takes). rows:
// [[mark, error type, date, voucher type, number, guid]] of entries carrying a FinCom mark only, trimmed; an entry without
// one (a person's own, in Tally) is a count only (unmarked): nothing else of it is taken. Forms 0 and 1 only (bridge
// 2.5.39 after the independent review). A list that cannot be read carries no rows
export function parkedPart(body, now = Date.now()) {
  const day = day8(body?.at);
  if (!day || typeof body?.ok !== "boolean") return null;
  const s = (v, n) => (typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, n) : "");
  const readAt = readAtOf(body.read_at, now);
  if (!body.ok) return { day, readAt, ok: false, why: s(body.why, 200) || "Tally can't list parked entries here", form: null, rows: [], unmarked: 0, more: false };
  const form = body.form, rows = body.rows, un = body.unmarked ?? 0;
  if (!Number.isInteger(form) || form < 0 || form > 1 || !Array.isArray(rows) || rows.length > PARKED_MAX || !Number.isInteger(un) || un < 0 || un > 1e6) return null;
  return { day, readAt, ok: true, why: "", form, more: body.more === true, unmarked: un,
    rows: rows.filter((r) => Array.isArray(r) && markKey(r[0])).map((r) => [markKey(r[0]).slice(0, 80), s(r[1], 120), s(r[2], 8), s(r[3], 60), s(r[4], 60), s(r[5], 100)]) };
}

// when a register record last moved: the latest of its sent_at, queued_at and changed_at (ms; 0: none known)
export function entryMovedAt(g) {
  return Math.max(0, ...[g?.sent_at, g?.queued_at, g?.changed_at].map((x) => Date.parse(String(x ?? ""))).filter(Number.isFinite));
}

// a timestamp's day in India time, as 19-Dec-2026
export function istDay(t) {
  const x = typeof t === "number" ? t : Date.parse(String(t ?? ""));
  if (!Number.isFinite(x)) return "";
  const d = new Date(x + 19800000);
  return String(d.getUTCDate()).padStart(2, "0") + "-" + MON[d.getUTCMonth()] + "-" + d.getUTCFullYear();
}

// the line beside one held entry (its FinCom id), from its book's latest list ({read_at: when the bridge read Tally, ok,
// items}); moved: when the entry's record last moved (entryMovedAt). "" when there is nothing to say: no list, or a list
// read before the entry was sent, queued or changed again, which cannot speak for it
export function parkedLine(fincomId, list, moved) {
  if (!list || !list.read_at) return "";
  const at = Date.parse(String(list.read_at)), m = typeof moved === "number" ? moved : Date.parse(String(moved ?? ""));
  if (!Number.isFinite(at) || (Number.isFinite(m) && m > at)) return "";
  if (list.ok === false) return PARKED_CANT;
  const k = markKey(fincomId), on = istDay(list.read_at);
  if (!k || !on) return "";
  const hit = (Array.isArray(list.items) ? list.items : []).find((r) => Array.isArray(r) && r[0] && markKey(r[0]) === k);
  if (hit) return "Seen parked in Tally’s Import Exceptions on " + on + (String(hit[1] || "").trim() ? ": " + String(hit[1]).trim() : "") + ".";
  return list.more ? "" : "Not in Tally’s parked list on " + on + ".";   // (a list cut at 2,000 cannot say "not in")
}

// a card's lines (one a held entry) as one: each line once, with how many entries it is said of when more than one
export function parkedSummary(lines) {
  const n = new Map();
  for (const l of lines || []) if (l) n.set(l, (n.get(l) || 0) + 1);
  return [...n].map(([l, c]) => (c > 1 ? c + " entries: " : "") + l).join(" ");
}
