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

// the bridge's call checked: {day, ok, why, form, rows, more} or null (not one FinCom takes). rows: [[mark, error type,
// date, voucher type, number, guid]] trimmed; a list that cannot be read carries no rows
export function parkedPart(body) {
  const day = day8(body?.at);
  if (!day || typeof body?.ok !== "boolean") return null;
  const s = (v, n) => (typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, n) : "");
  if (!body.ok) return { day, ok: false, why: s(body.why, 200) || "Tally can't list parked entries here", form: null, rows: [], more: false };
  const form = body.form, rows = body.rows;
  if (!Number.isInteger(form) || form < 0 || form > 2 || !Array.isArray(rows) || rows.length > PARKED_MAX) return null;
  return { day, ok: true, why: "", form, more: body.more === true,
    rows: rows.filter((r) => Array.isArray(r)).map((r) => [markKey(r[0]).slice(0, 80), s(r[1], 120), s(r[2], 8), s(r[3], 60), s(r[4], 60), s(r[5], 100)]) };
}

// a timestamp's day in India time, as 19-Dec-2026
export function istDay(t) {
  const x = typeof t === "number" ? t : Date.parse(String(t ?? ""));
  if (!Number.isFinite(x)) return "";
  const d = new Date(x + 19800000);
  return String(d.getUTCDate()).padStart(2, "0") + "-" + MON[d.getUTCMonth()] + "-" + d.getUTCFullYear();
}

// the line beside one held entry (its FinCom id), from its book's latest list ({read_at, ok, items}); "" when there is
// nothing to say: no list, or a list read before the entry was sent (sentAt), which cannot speak for it
export function parkedLine(fincomId, list, sentAt) {
  if (!list || !list.read_at) return "";
  const at = Date.parse(String(list.read_at)), sent = sentAt ? Date.parse(String(sentAt)) : NaN;
  if (Number.isFinite(sent) && Number.isFinite(at) && at < sent) return "";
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
