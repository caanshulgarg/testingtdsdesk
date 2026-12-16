// FinCom Bridge 2.5.31 (the owner's "Ok" of 16-Dec-2026): Update now carries the company it was pressed for. Plain JS (no
// Deno or Supabase API) so the rules are tested on their own (updatenow_test.mjs).
//
// A press from FinCom 2.5.31 on ("wake", what "now", client) sets the computer's want_update_at (as the database's
// tally_want_update does) and, in the same write, keeps the press's companies in tally_devices.info.nowFor ({company:
// at}; no new table, column or migration). The heartbeat's answer then says updateNow:{companies:[…]} (bridge 2.5.31 reads
// only those; an older bridge reads a non-empty object as true: every company, as before), or plain true when the press
// that set want_update_at came from an older FinCom (tally_want_update, no company): every company, as before.

export const NOW_ALL = "*";          // a press with no company (an older FinCom's, not yet told) among those kept
const KEEP_MS = 3600000;             // a press's company kept an hour at most
const MAX_COS = 20;

const ms = (v) => { const t = Date.parse(String(v ?? "")); return Number.isFinite(t) ? t : NaN; };
const plain = (x) => !!x && typeof x === "object" && !Array.isArray(x);

// the computer has a press its bridge was not told of yet that came from an older FinCom (want_update_at newer than
// want_sent_at, and no company kept at that very time)
export function pendingOldPress(want, sent, nowFor) {
  const w = ms(want), s = ms(sent);
  if (!Number.isFinite(w) || (Number.isFinite(s) && w <= s)) return false;
  return !Object.values(plain(nowFor) ? nowFor : {}).some((v) => ms(v) === w);
}

// info.nowFor after a press at `at` for these companies: kept an hour, the press's companies at `at`; NOW_ALL too when
// an older FinCom's press is still to be told (so it is not narrowed to this press's companies)
export function nowForAdd(prev, cos, at, oldPending, now = Date.now()) {
  const out = {};
  for (const [k, v] of Object.entries(plain(prev) ? prev : {})) if (ms(v) > now - KEEP_MS) out[k] = String(v);
  for (const c of cos || []) { const n = String(c ?? "").trim().slice(0, 200); if (n) out[n] = at; }
  if (oldPending) out[NOW_ALL] = at;
  return out;
}

// the heartbeat's updateNow: false (nothing pressed since the bridge was last told), true (every company: an older
// FinCom's press, or none kept), or {companies} (only these, pressed since the bridge was last told)
export function updateNowAnswer(want, sent, nowFor) {
  const w = ms(want), s = ms(sent);
  if (!Number.isFinite(w) || (Number.isFinite(s) && w <= s)) return false;
  const kept = Object.entries(plain(nowFor) ? nowFor : {}).filter(([, v]) => { const t = ms(v); return t <= w && (!Number.isFinite(s) || t > s); });
  if (!kept.some(([, v]) => ms(v) === w)) return true;          // the last press set no company: every company
  if (kept.some(([k]) => k === NOW_ALL)) return true;
  const cos = [...new Set(kept.map(([k]) => k))].sort();
  if (!cos.length || cos.length > MAX_COS) return true;
  return { companies: cos };
}
