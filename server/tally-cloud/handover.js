// next-handover (the owner's "Yes" of 17-Dec-2026 to "Should another computer of the firm be allowed to post those 879
// entries when it has the same Tally company open?"): a posting pinned to the computer that took it (taken_by, device_id;
// migration 203's hand-out gives it to no other) may be taken over by another computer of the SAME firm, only when
//   - its own Tally has the SAME company open: the client's linked GUID, the one the posting was stamped with
//     (tally_post_linked_ok: the GUID in that bridge's own list, no other open company of that name with another GUID);
//   - it is the SAME set of books, not a separate copy. Proven in Tally (handoverProof / handoverJudge): the entries the
//     first computer posted are found in this Tally by FinCom's mark (FinComTag, one look per date, the 2 s stop) with
//     the very Tally GUID FinCom's cloud book read from the first computer (tally_vouchers, by FinCom id) or the Tally
//     master id Tally gave it (the posting register, not inferred; the reply's exact vchId); and the entries deleted in
//     that Tally (the book saw them deleted, the owner released them) are NOT in this one (a copy made before the
//     deletion still has them). A company whose Tally counter (AltVchId, the beat) is behind the one the first computer
//     last said is an older copy (altBehind). Nothing known to check: not proven, never handed over.
// The new computer then looks for every entry in Tally first (2.5.19's FinComTag route) and never sends one already there;
// an entry the first computer posted, had accepted, parked or that needs review is never sent (handoverSplit). Words
// never name a computer or a Windows user. Pure functions (deno test server/tally-cloud/handover_test.ts).

const an = (v) => String(v ?? "").replace(/[^A-Za-z0-9]/g, "");
const arr = (v) => (Array.isArray(v) ? v : []);
const t = (v) => v === true || v === 1 || String(v).toLowerCase() === "true";
const TAG = /TDSDesk:[A-Za-z0-9._-]+/;

// FinCom's mark of a voucher as the bridge stamps it (safety.go stampFinComID): the one in its XML, else TDSDesk:<id>
export function voucherTag(v) {
  const x = String((v && v.xml) || "");
  const m = TAG.exec(x);
  if (m) return m[0];
  const k = an(v && v.id);
  return k ? "TDSDesk:" + k : "";
}
// its date as yyyymmdd ("" when none)
export function voucherDate(v) {
  const m = /<DATE(?:\s[^>]*)?>\s*(\d{8})\s*<\/DATE>/.exec(String((v && v.xml) || ""));
  return m ? m[1] : "";
}
// a Tally master id compared as Tally writes it (" 41", "0041"): its digits, no leading zeros
export const midOf = (v) => String(v ?? "").replace(/\D/g, "").replace(/^0+(?=\d)/, "");
const gOf = (v) => String(v ?? "").trim().toLowerCase();

// what the first computer's record says of an entry: a result of it (any: posted, accepted, parked, needs review, sent
// with no answer, refused), its item past waiting, its id live and accepted (tally_post_ids), or the register past queued
function recordOf(job, ids, reg) {
  const res = new Map(), item = new Map(), live = new Set(), released = new Set(), state = new Map();
  for (const r of arr(job && job.results)) if (r && an(r.id)) res.set(an(r.id), r);
  for (const x of arr(job && job.items)) if (x && an(x.id)) item.set(an(x.id), x);
  for (const i of arr(ids)) {
    const ks = [an(i && i.fincom_id), an(i && i.entry_id)].filter(Boolean);
    if (i && i.accepted_at && !i.released_at) ks.forEach((k) => live.add(k));
    if (i && i.released_at && !(i.accepted_at && Date.parse(i.accepted_at) > Date.parse(i.released_at))) ks.forEach((k) => released.add(k));
  }
  for (const g of arr(reg)) for (const k of [an(g && g.fincom_id), an(g && g.entry_id)]) if (k && g.state) state.set(k, String(g.state));
  return { res, item, live, released, state };
}
const keysOf = (v) => [an(v && v.id), an(voucherTag(v).slice(8))].filter(Boolean);

// the entries the new computer may send (send: entry ids) and the first computer's results it keeps as they are (keep).
// A posting handed back to send some entries again (resend_only): only those, and only while not live and accepted. Else
// only an entry the first computer never sent: no result, its item still waiting, its id not accepted, the register
// queued (or none). A master only when nothing is known of it
export function handoverSplit(job, ids, reg) {
  const rec = recordOf(job, ids, reg);
  const vouchers = arr(job && job.payload && job.payload.vouchers), masters = arr(job && job.payload && job.payload.masters);
  const resend = new Set(arr(job && job.resend_only).map(an).filter(Boolean));
  const send = [];
  const known = (ks) => ks.some((k) => rec.live.has(k) || ["sent", "in_tally", "needs_review", "refused"].includes(rec.state.get(k) || ""));
  for (const v of vouchers) {
    const ks = keysOf(v);
    if (!ks.length) continue;
    if (resend.size) { if (ks.some((k) => resend.has(k)) && !known(ks)) send.push(String(v.id)); continue; }
    const it = ks.map((k) => rec.item.get(k)).find(Boolean);
    if (ks.some((k) => rec.res.has(k)) || (it && !["", "waiting"].includes(String(it.state || ""))) || known(ks)) continue;
    send.push(String(v.id));
  }
  if (!resend.size) for (const m of masters) { const k = an(m && m.id); if (k && !rec.res.has(k) && !(rec.item.get(k) && !["", "waiting"].includes(String(rec.item.get(k).state || "")))) send.push(String(m.id)); }
  // (an entry to send again, a re-send list's "not found" one, keeps no result: it goes, its new result follows)
  const sending = new Set(send.map(an));
  const keep = arr(job && job.results).filter((r) => r && typeof r === "object" && an(r.id) && !sending.has(an(r.id)));
  return { send, keep };
}

// an entry the first computer's record says is in Tally (and not released since)
function postedHere(r) {
  return !!r && !t(r.postOnly) && (t(r.verified) || ["posted", "in_tally", "sent"].includes(String(r.state || "")) || (t(r.byReply) && t(r.ok)) || t(r.ok));
}
// the entries to look for in the new computer's Tally, by date (at most maxDates dates, one FinComTag each):
//   present: entries the first computer posted, with what Tally gave it: its GUID as FinCom's book read it from the first
//            computer's Tally (book: [{fincom_id, guid, deleted_at}]), else its master id (the register's, not inferred;
//            the reply's exact vchId). The last sent first (a copy taken before them lacks them)
//   absent:  entries the owner released after they were deleted in that Tally (the book saw them deleted): a copy taken
//            before the deletion still has them
export function handoverProof(job, ids, reg, book, maxDates = 7) {
  const rec = recordOf(job, ids, reg);
  const fidOf = new Map();
  for (const i of arr(ids)) if (i && an(i.entry_id) && an(i.fincom_id)) fidOf.set(an(i.entry_id), an(i.fincom_id));
  const liveGuid = new Map(), gone = new Set();
  for (const b of arr(book)) {
    const k = an(b && b.fincom_id);
    if (!k) continue;
    if (b.deleted_at) gone.add(k); else if (b.guid) liveGuid.set(k, gOf(b.guid));
  }
  const regMid = new Map();
  for (const g of arr(reg)) if (g && g.state === "in_tally" && !g.id_inferred && midOf(g.master_id)) for (const k of [an(g.fincom_id), an(g.entry_id)]) if (k) regMid.set(k, midOf(g.master_id));
  const order = new Map(arr(job && job.results).map((r, i) => [an(r && r.id), i]));
  const present = [], absent = [];
  for (const v of arr(job && job.payload && job.payload.vouchers)) {
    const ks = keysOf(v), fid = fidOf.get(an(v && v.id)) || "";
    const all = fid ? ks.concat(fid) : ks;
    const date = voucherDate(v), tag = voucherTag(v);
    if (!date || !tag || !ks.length) continue;
    const r = ks.map((k) => rec.res.get(k)).find(Boolean);
    const released = all.some((k) => rec.released.has(k));
    if (!released && !all.some((k) => gone.has(k)) && (postedHere(r) || all.some((k) => rec.live.has(k)))) {
      const guid = all.map((k) => liveGuid.get(k)).find(Boolean) || "";
      const mid = all.map((k) => regMid.get(k)).find(Boolean) || (r && midOf(r.vchId)) || "";
      if (guid || mid) present.push({ id: String(v.id), date, tag, ...(guid ? { guid } : {}), ...(mid ? { masterId: mid } : {}), at: order.has(ks[0]) ? order.get(ks[0]) : -1 });
    } else if (released && all.some((k) => gone.has(k)) && !all.some((k) => liveGuid.has(k))) {
      absent.push({ id: String(v.id), date, tag, at: order.has(ks[0]) ? order.get(ks[0]) : -1 });
    }
  }
  // the dates: the last sent entries' first, one date kept for an entry deleted in Tally when there is one
  present.sort((a, b) => b.at - a.at);
  absent.sort((a, b) => b.at - a.at);
  const dates = [];
  const room = absent.length ? maxDates - 1 : maxDates;
  for (const p of present) { if (dates.length >= room) break; if (!dates.includes(p.date)) dates.push(p.date); }
  if (absent.length && !dates.includes(absent[0].date) && dates.length < maxDates) dates.push(absent[0].date);
  const on = (x) => dates.includes(x.date);
  const strip = ({ at: _at, ...x }) => x;
  return { dates, present: present.filter(on).map(strip), absent: absent.filter(on).map(strip) };
}

// the judgement of what the new computer found in its Tally ({id, guid, masterId} for each entry of the proof it found
// by FinCom's mark, not cancelled, on the dates it looked): "same", or why not
//   unable:   not every date of the proof was looked at (Tally did not answer): nothing decided, asked again later
//   unproven: nothing to compare (no entry posted with a Tally GUID or master id known)
//   notsame:  an entry posted from the first computer is not there, or is there with another GUID / master id
//   oldcopy:  an entry deleted in the first computer's Tally is still there
export function handoverJudge(proof, found, looked) {
  const p = proof || {}, ds = arr(p.dates), lk = new Set(arr(looked).map(String));
  if (!ds.length || !arr(p.present).length) return { ok: false, why: "unproven" };
  if (ds.some((d) => !lk.has(d))) return { ok: false, why: "unable" };
  const by = new Map();
  for (const f of arr(found)) if (f && an(f.id)) by.set(an(f.id), f);
  for (const e of arr(p.present)) {
    const f = by.get(an(e.id));
    if (!f) return { ok: false, why: "notsame", id: e.id };
    if (e.guid && gOf(f.guid) !== gOf(e.guid)) return { ok: false, why: "notsame", id: e.id };
    if (e.masterId && midOf(f.masterId) !== midOf(e.masterId)) return { ok: false, why: "notsame", id: e.id };
  }
  for (const e of arr(p.absent)) if (by.has(an(e.id))) return { ok: false, why: "oldcopy", id: e.id };
  return { ok: true, why: "same", n: arr(p.present).length };
}

// the company's Tally counter as a computer's last beat said it (info.beat.companies, the one with that GUID); 0 unknown
export function companyAlt(info, guid) {
  const g = gOf(guid);
  for (const c of arr(info && info.beat && info.beat.companies)) if (c && gOf(c.guid) === g && g) { const n = Number(c.altvchid); return Number.isFinite(n) && n > 0 ? n : 0; }
  return 0;
}
// the new computer's company is behind what the first computer last said: an older copy
export const altBehind = (mine, first) => mine > 0 && first > 0 && mine < first;

// the posting's words (no computer and no Windows user named)
export const HANDOVER_MOVED = (co) => ("Moved to another computer of the firm: it has " + co + " open in Tally with the same books (checked in Tally). It looks in Tally for every entry first and sends only what is not there.").slice(0, 500);
const WHY = {
  notsame: "its Tally does not have the entries this posting already put into the books",
  oldcopy: "it is an older copy: an entry deleted in Tally is still in it",
  behind: "it is an older copy: its Tally is behind the books FinCom last read",
  unproven: "FinCom cannot prove it is the same books, not a separate copy",
};
export const HANDOVER_REFUSED = (co, why) => ("Not posted yet: another computer of the firm has " + co + " open, but not the same set of books (" + (WHY[why] || WHY.unproven) + "), so nothing is posted there. Open " + co + " in Tally on the computer that started this posting.").slice(0, 500);
export const HANDOVER_GONE = "This posting moved to another computer of the firm; nothing more is sent from this one.";
