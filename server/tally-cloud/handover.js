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
// (re-review 7a) a result of the first computer that says the entry went (posted, sent with no answer, accepted, parked):
// such an entry is never sent again, also when it is on a re-send list (the first computer may have sent it again since)
const sentRes = (r) => !!r && (t(r.ok) || t(r.sent) || t(r.accepted) || t(r.parked) || t(r.held) || t(r.outcomeUnknown) || t(r.verified)
  || ["sending", "sent", "in_tally", "posted", "unknown"].includes(String(r.state || "")));
export function handoverSplit(job, ids, reg) {
  const rec = recordOf(job, ids, reg);
  const vouchers = arr(job && job.payload && job.payload.vouchers), masters = arr(job && job.payload && job.payload.masters);
  const resend = new Set(arr(job && job.resend_only).map(an).filter(Boolean));
  const send = [];
  const known = (ks) => ks.some((k) => rec.live.has(k) || ["sent", "in_tally", "needs_review", "refused"].includes(rec.state.get(k) || ""));
  for (const v of vouchers) {
    const ks = keysOf(v);
    if (!ks.length) continue;
    if (resend.size) { if (ks.some((k) => resend.has(k)) && !known(ks) && !ks.some((k) => sentRes(rec.res.get(k)))) send.push(String(v.id)); continue; }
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

// the company's Tally counter as a bridge's own beats last said it (re-review 7c: that bridge's entry, its watch.alt by the
// company's GUID; never the computer's last beat, which may be another bridge's); 0 unknown
export function companyAlt(entry, guid) {
  const g = gOf(guid), a = entry && entry.watch && typeof entry.watch === "object" && entry.watch.alt && typeof entry.watch.alt === "object" ? entry.watch.alt : null;
  const n = g && a ? Number(a[g]) : 0;
  return Number.isFinite(n) && n > 0 ? n : 0;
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

// --- review of 8880c3ee6 (FIX FIRST) -------------------------------------------------------------------------------------
// B1: a computer not heard from may still be posting (a bridge that cannot reach FinCom posts what it holds: post_ok's "go
// ahead"), so silence is never a reason to hand its posting over. Handed over by itself only when the first bridge's beat
// is FRESH and has said Tally closed, or the company not open, on end for HANDOVER_IDLE_MS (its watch, kept with its own
// entry in tally_devices.info.bridges from its beats); a silent first computer only with the owner's word on the Post page
// (timing.handoverOk: who, when, for which bridge and what was asked). L1: the first bridge 2.5.15 or later (it asks
// post_ok before each part, so it hears "moved").
const coKey = (x) => String(x ?? "").trim().replace(/\s+/g, " ").toLowerCase();
const verOf = (v) => { const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(v ?? "").trim()); return m ? [+m[1], +m[2], +m[3]] : null; };
export function verAtLeast(v, min) {
  const a = verOf(v), b = verOf(min);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return true;
}
// the beats' gap that breaks "on end": three of the bridge's beats missed and 30 s more, at least 3 minutes (as
// tally_bridge_serves' fresh beat)
const gapMs = (every) => Math.max(180000, (3 * Math.max(10, Math.min(600, Number(every) || 60)) + 30) * 1000);
// (re-review 5) a beat that answers clearly for this bridge's own Tally: every port it uses (a port another Windows user's
// Tally holds is skipped: never this bridge's) has nothing listening ("closed") or answered the company list ("open"),
// and every company open in those lists has its GUID known. A hung Tally ("not answering"), Tally busy, an owner not
// known, a beat without its ports (a bridge before 2.5.3): not clear. (The bridge's own "closed" also stands for "no clear
// answer", so it is never read alone)
export function beatClear(entry, body) {
  const ports = body && Array.isArray(body.ports) ? body.ports : null;
  if (!ports) return false;
  for (const p of ports) {
    if (!p || typeof p !== "object") return false;
    if (p.skipped === true) continue;
    const r = String(p.reason || "");
    if (r === "closed") continue;
    if (r === "open" && p.ok === true) continue;
    return false;
  }
  const cos = arr(entry && entry.cos).map((c) => coKey(arr(c)[0]));
  return arr(entry && entry.open).every((n) => !coKey(n) || cos.includes(coKey(n)));
}
// the watch kept with a bridge's entry at each of its beats: heard on end since (since), when each company (by its name,
// and by its GUID "g:<guid>", as the beat's open list) was last seen, and when a beat last did not answer clearly ("*":
// Tally busy, not answering, its list not known); a gap in the beats starts it again. alt: the company's Tally counter
// (AltVchId) by GUID as this bridge's own beats last said it (re-review 7c)
export function bridgeWatch(prev, entry, now, every, body) {
  const pw = prev && typeof prev.watch === "object" && prev.watch ? prev.watch : null;
  const pat = Date.parse((prev && prev.at) || "");
  const on = !!pw && typeof pw.since === "string" && Number.isFinite(pat) && now - pat <= gapMs(pw.every || every);
  const iso = new Date(now).toISOString(), cut = now - 86400000;
  const open = {};
  if (on && pw.open && typeof pw.open === "object") for (const [k, v] of Object.entries(pw.open)) if (Date.parse(String(v)) > cut && Object.keys(open).length < 80) open[k] = v;
  const st = String((entry && entry.tallyState) || (entry && entry.tally ? "open" : "closed"));
  if (st === "busy" || !beatClear(entry, body)) open["*"] = iso;
  if (st !== "closed") for (const c of arr(entry && entry.open).slice(0, 50)) if (coKey(c)) open[coKey(c)] = iso;
  for (const c of arr(entry && entry.cos).slice(0, 50)) { const g = gOf(arr(c)[1]); if (g) open["g:" + g] = iso; }
  const alt = {};
  if (pw && pw.alt && typeof pw.alt === "object") for (const [k, v] of Object.entries(pw.alt)) if (Object.keys(alt).length < 60) alt[k] = v;
  for (const c of arr(body && body.companies).slice(0, 200)) {
    const g = gOf(c && c.guid), n = Number(c && c.altvchid);
    if (g && Number.isFinite(n) && n > 0 && (alt[g] !== undefined || Object.keys(alt).length < 60)) alt[g] = n;
  }
  return { since: on ? pw.since : iso, every: Math.max(10, Math.min(600, Number(every) || 60)), open, alt };
}
// (re-review 2) a beat fresh enough to move a posting by itself: at most 2 minutes old, and within 1.5 of its beats
export const HANDOVER_FRESH_MS = 120000;
const freshMs = (every) => Math.min(HANDOVER_FRESH_MS, 1.5 * Math.max(10, Math.min(600, Number(every) || 60)) * 1000);
// the first bridge (its entry) and the company (its name and GUID): "silent" (no fresh beat), "old" (before 2.5.15),
// "watching" (heard, but not away on end for idleMs yet, or its last beat older than 2 minutes), "away" (a beat at most 2
// minutes old, and for idleMs on end nothing listening on Tally's port or a company list answered without the company)
export function firstAway(entry, company, now, idleMs, guid) {
  if (!entry || typeof entry !== "object") return "silent";
  const at = Date.parse(entry.at || ""), w = entry.watch && typeof entry.watch === "object" ? entry.watch : null;
  if (!Number.isFinite(at) || now - at > gapMs(w && w.every)) return "silent";
  if (!verAtLeast(entry.version, "2.5.15")) return "old";
  if (!w || typeof w.since !== "string" || !(Date.parse(w.since) <= now - idleMs)) return "watching";
  if (now - at > freshMs(w.every)) return "watching";
  const keys = [coKey(company), "*"].concat(gOf(guid) ? ["g:" + gOf(guid)] : []);
  const seen = keys.map((k) => Date.parse(String((w.open && w.open[k]) || ""))).filter(Number.isFinite);
  if (seen.some((t) => t > now - idleMs)) return "watching";
  const st = String(entry.tallyState || (entry.tally ? "open" : "closed"));
  if (st === "busy" || (st !== "closed" && arr(entry.open).some((c) => coKey(c) === coKey(company)))) return "watching";
  return "away";
}
// B2: a recent copy or a restored backup of the company passes the books' proof (it holds every entry posted before it
// was made), so the place is checked too, by the rules FinCom already reads a company by (migrations 110 and 127): a
// place the owner said is not the books (tally_link_places not_used) or one FinCom does not read the company from
// (tally_link_place_check false): never; else the same network folder as the first computer's (\\server\share..., as
// tally_folder_norm writes it), or only with the owner's word ("that computer's Tally has the same books")
export function uncNorm(p) {
  const s = String(p ?? "").trim().toLowerCase().replace(/\//g, "\\");
  if (!/^\\\\[^\\]+\\[^\\]+/.test(s)) return "";
  return ("\\\\" + s.slice(2).replace(/\\+/g, "\\")).replace(/\\+$/, "");
}
// (re-review 3) only a place the owner said is not the books refuses: the place check is false for a second computer on
// the same share (its location names the computer, migration 127), and the Tally page's two-places card hides places
// sharing a folder, so the owner could not settle it there: asked on the Post page instead. (re-review 4) Tally's data
// root (tally.ini) is not the company: a copy under a new company number in the same share has the same root, so "same"
// only when the company's own folder or number is known the same on both computers too (coSame); otherwise the owner
// is asked
export function placeVerdict(x) {
  const o = x || {};
  if (String(o.newState || "") === "not_used") return "notused";
  const a = uncNorm(o.newFolder), b = uncNorm(o.firstFolder);
  return o.check === true && a && b && a === b && o.coSame === true ? "same" : "confirm";
}
// (re-review 6) tally_link_place_check's answer read from the tables (the linked link's data_loc, this bridge's location),
// never written: no link, no real folder known, or no place chosen yet: true; else the link's own place only
export function placeCheckRead(link, loc) {
  if (!link || typeof link !== "object" || !loc) return true;
  return !link.data_loc || String(link.data_loc) === String(loc);
}
// the owner's word kept on the posting (timing.handoverOk {by, at, bridge, why}) covers this bridge and every need asked;
// (re-review 1) for 2 hours from its time only, and never across a take of the posting (takenAt: the posting's last
// taken_at; the first bridge took it again after the word: the word is for a stall that ended)
export const HANDOVER_OK_MS = 2 * 3600000;
export function ownerOk(timing, bridge, needs, now, takenAt) {
  const k = timing && typeof timing === "object" ? timing.handoverOk : null;
  if (!k || typeof k !== "object" || !k.by || !k.at || String(k.bridge || "") !== String(bridge || "")) return false;
  const at = Date.parse(String(k.at)), tk = Date.parse(String(takenAt || ""));
  if (!Number.isFinite(at) || !Number.isFinite(now) || now - at > HANDOVER_OK_MS || at > now + 60000) return false;
  if (Number.isFinite(tk) && tk > at) return false;
  const w = arr(k.why).map(String);
  return arr(needs).every((n) => w.includes(String(n)));
}
// what the Post page asks the owner (timing.handoverNeed {at, bridge, why: ["silent" | "place"]}), or null
export function ownerNeedOf(timing) {
  const n = timing && typeof timing === "object" ? timing.handoverNeed : null;
  if (!n || typeof n !== "object" || !/^go-[0-9a-f]{6,32}$/.test(String(n.bridge || "")) || !arr(n.why).length) return null;
  return { at: String(n.at || ""), bridge: String(n.bridge), why: arr(n.why).map(String).filter((w) => w === "silent" || w === "place") };
}
// (re-review 1) an ask made before the posting's last take is for a stall that ended: not current
export function needLive(need, takenAt) {
  if (!need || typeof need !== "object") return false;
  const at = Date.parse(String(need.at || "")), tk = Date.parse(String(takenAt || ""));
  return Number.isFinite(at) && !(Number.isFinite(tk) && tk > at);
}
// (re-review 1) the timing without the owner's ask and word: the first bridge reported on the posting (it is back)
export function withoutOwnerWord(timing) {
  const { handoverNeed: _n, handoverOk: _o, ...rest } = timing && typeof timing === "object" ? timing : {};
  return rest;
}
// M1: a bridge's refusal (FinCom's, or its own) kept on the posting (timing.handoverMiss {bridge: until}), at most 20
export function missActive(timing, bridge, now) {
  const m = timing && typeof timing === "object" && timing.handoverMiss && typeof timing.handoverMiss === "object" ? timing.handoverMiss : {};
  const u = Date.parse(String(m[bridge] || ""));
  return Number.isFinite(u) && u > now;
}
export function withMiss(timing, bridge, until) {
  const t = timing && typeof timing === "object" ? timing : {};
  const m = { ...(t.handoverMiss && typeof t.handoverMiss === "object" ? t.handoverMiss : {}), [bridge]: new Date(until).toISOString() };
  const kept = Object.entries(m).sort((a, b) => String(b[1]).localeCompare(String(a[1]))).slice(0, 20);
  return { ...t, handoverMiss: Object.fromEntries(kept) };
}
export const HANDOVER_ASK_OWNER = (co, why) => {
  const w = arr(why);
  const s = w.includes("silent") && w.includes("place")
    ? "the computer that started it has not been heard from, and FinCom cannot tell by itself that the other computer's Tally holds the same books"
    : w.includes("silent") ? "the computer that started it has not been heard from (it may still be posting while off the internet)"
    : "FinCom cannot tell by itself that the other computer's Tally holds the same books (not a copy or a backup)";
  return ("Waiting: another computer of the firm has " + co + " open in Tally, but " + s + ". Only the firm's owner can let it finish this posting (Post page).").slice(0, 500);
};
export const HANDOVER_PLACE = (co) => ("Not posted yet: another computer of the firm has " + co + " open, but FinCom was told that copy of " + co
  + " is not the books, so nothing is posted there. Choose which place is the books on the Tally page, or open " + co + " in Tally on the computer that started this posting.").slice(0, 500);

// --- next-any-computer (the owner, 18-Dec-2026: "There should not be 'waiting for its own computer' to post. Anyone opening
// Tally and FinCom can post that entry.") -----------------------------------------------------------------------------------
// A posting once taken moves AT ONCE to any FinCom Bridge (2.5.33 or later: it looks in its Tally before every part) of the
// firm whose own Tally has the same company open (the linked GUID), with no 30 minutes of watching and no owner's click,
// unless a separate copy of the company is detected (then the owner's click, as before). What is never sent: anything the
// first computer's record says is in Tally; anything FinCom's read of the books (tally_vouchers) has by FinCom's mark; an
// entry sent with no answer that FinCom's read of the books has by date, amount and party ledger (held for a person).

// an entry the first computer sent with no answer from Tally (or was sending): not accepted, not parked, not confirmed
export const unconfirmedRes = (r) => !!r && typeof r === "object" && !t(r.ok) && !t(r.accepted) && !t(r.parked) && !t(r.held) && !t(r.verified)
  && !t(r.needsReview) && !t(r.refused) && (t(r.outcomeUnknown) || t(r.sent) || ["sending", "sent", "unknown"].includes(String(r.state || "")));
const xmlText = (s) => String(s ?? "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_m, d) => String.fromCharCode(+d)).trim();
const ledKey = (s) => xmlText(s).replace(/\s+/g, " ").toLowerCase();
// the entry's party line (its date, the party ledger and its amount, as Tally keeps it in tally_lines): the line marked
// ISPARTYLEDGER Yes, else the line of PARTYLEDGERNAME, else the largest line; null when the XML says none of it
export function voucherParty(v) {
  const x = String((v && v.xml) || "");
  const d = voucherDate(v);
  if (!d) return null;
  const lines = [];
  const re = /<(ALLLEDGERENTRIES|LEDGERENTRIES)\.LIST\b[^>]*>([\s\S]*?)<\/\1\.LIST>/g;
  let m;
  while ((m = re.exec(x)) && lines.length < 200) {
    const b = m[2], n = /<LEDGERNAME>([\s\S]*?)<\/LEDGERNAME>/.exec(b), a = /<AMOUNT>\s*(-?[\d.,]+)\s*<\/AMOUNT>/.exec(b);
    if (!n || !a) continue;
    const amt = Number(a[1].replace(/,/g, ""));
    if (!ledKey(n[1]) || !Number.isFinite(amt)) continue;
    lines.push({ ledger: ledKey(n[1]), amount: Math.abs(amt), party: /<ISPARTYLEDGER>\s*Yes\s*<\/ISPARTYLEDGER>/i.test(b) });
  }
  if (!lines.length) return null;
  const pn = /<PARTYLEDGERNAME>([\s\S]*?)<\/PARTYLEDGERNAME>/.exec(x);
  const p = lines.find((l) => l.party) || (pn && lines.find((l) => l.ledger === ledKey(pn[1]))) || lines.slice().sort((a, b) => b.amount - a.amount)[0];
  return { day: d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6, 8), ledger: p.ledger, amount: Math.round(p.amount * 100) / 100 };
}
// the key a party line is matched by in FinCom's read of the books (tally_lines: day, ledger, amount)
export const partyKey = (day, ledger, amount) => String(day || "").slice(0, 10) + "|" + ledKey(ledger) + "|" + (Math.round(Math.abs(Number(amount) || 0) * 100) / 100).toFixed(2);

// the words of an entry not sent because FinCom's read of the books already has it (a result as the bridge writes one:
// resentHeld's shape, so the Post page shows it under Needs your attention)
export const COPY_HELD_MARK = "Not sent: FinCom's read of the books in Tally already has this entry (its FinCom mark). Check it in Tally; if it is there, choose \"It is in Tally: mark posted (Tally id)\".";
export const COPY_HELD_DAL = "Not sent again: the computer that started this posting sent it and Tally did not answer, and FinCom's read of the books has an entry of the same date, party ledger and amount. Check it in Tally; if it is there, choose \"It is in Tally: mark posted (Tally id)\", else \"Not in Tally - post again\".";
const heldRes = (id, words) => ({ id: String(id), kind: "voucher", ok: false, notSent: true, needsReview: true, checkFailed: true, state: "failed", message: words });

// handoverSplit for a posting another computer takes at once (next-any-computer): as handoverSplit, and
//   - an entry the first computer sent with no answer (a result, item or register "sent", never accepted, parked, held,
//     confirmed or refused) goes too, each looked for in Tally first by the new computer, but only when FinCom's read of
//     the books (cloud: {fids: Set of FinCom ids live in tally_vouchers, dal: Set of partyKey of tally_lines; unchecked: the
//     read of the books failed, so none goes}) has neither its
//     FinCom mark nor an entry of the same date, party ledger and amount; one it has, or one whose party line cannot be
//     read from its XML: not sent, its result kept (held for a person);
//   - an entry never sent whose FinCom mark FinCom's read of the books already has: not sent, held for a person.
// {send, keep, unconfirmed: [ids sent after the check], held: [ids held]}
export function handoverSplitAny(job, ids, reg, cloud) {
  const fids = cloud && cloud.fids instanceof Set ? cloud.fids : new Set(), dal = cloud && cloud.dal instanceof Set ? cloud.dal : new Set();
  const base = handoverSplit(job, ids, reg);
  if (arr(job && job.resend_only).length) return { ...base, unconfirmed: [], held: [] };
  const rec = recordOf(job, ids, reg);
  const fidOf = new Map();
  for (const i of arr(ids)) if (i && an(i.entry_id) && an(i.fincom_id)) fidOf.set(an(i.entry_id), an(i.fincom_id));
  const allKeys = (v) => { const ks = keysOf(v), f = fidOf.get(an(v && v.id)); return f ? ks.concat(f) : ks; };
  const inBook = (v) => allKeys(v).some((k) => fids.has(k));
  const sendSet = new Set(base.send.map(String)), extraKeep = [], held = [], unconfirmed = [], dropKeep = new Set();
  for (const v of arr(job && job.payload && job.payload.vouchers)) {
    const id = String((v && v.id) || ""), ks = allKeys(v);
    if (!id || !ks.length) continue;
    if (sendSet.has(id)) {
      // never sent by the first computer, but FinCom's read of the books has its FinCom mark: in Tally already
      if (inBook(v)) { sendSet.delete(id); held.push(id); extraKeep.push(heldRes(id, COPY_HELD_MARK)); }
      continue;
    }
    // sent with no answer only: nothing of the record says it is in Tally, refused or for a person
    if (ks.some((k) => rec.live.has(k) || rec.released.has(k))) continue;
    if (ks.some((k) => ["in_tally", "needs_review", "refused"].includes(rec.state.get(k) || ""))) continue;
    const r = ks.map((k) => rec.res.get(k)).find(Boolean), it = ks.map((k) => rec.item.get(k)).find(Boolean);
    if (r && !unconfirmedRes(r)) continue;
    const ist = String((it && it.state) || "");
    if (it && !["", "waiting", "sending", "sent", "unknown"].includes(ist)) continue;
    const said = !!r || ["sending", "sent", "unknown"].includes(ist) || ks.some((k) => rec.state.get(k) === "sent");
    if (!said) continue;
    const p = voucherParty(v);
    if (inBook(v) || !p || (cloud && cloud.unchecked) || dal.has(partyKey(p.day, p.ledger, p.amount))) {
      held.push(id);
      if (!r) extraKeep.push(heldRes(id, inBook(v) ? COPY_HELD_MARK : COPY_HELD_DAL));
      continue;
    }
    sendSet.add(id); unconfirmed.push(id); dropKeep.add(an(id));
  }
  const send = base.send.filter((x) => sendSet.has(String(x))).concat(unconfirmed);
  const keep = base.keep.filter((r) => !dropKeep.has(an(r.id))).concat(extraKeep);
  return { send, keep, unconfirmed, held };
}
// the entries whose party line FinCom's read of the books is asked for: those sent with no answer (as handoverSplitAny
// takes them), by day and ledger
export function unconfirmedParties(job, ids, reg) {
  const rec = recordOf(job, ids, reg), out = [];
  for (const v of arr(job && job.payload && job.payload.vouchers)) {
    const ks = keysOf(v);
    if (!ks.length) continue;
    const r = ks.map((k) => rec.res.get(k)).find(Boolean), it = ks.map((k) => rec.item.get(k)).find(Boolean);
    const said = (r && unconfirmedRes(r)) || (!r && ["sending", "sent", "unknown"].includes(String((it && it.state) || ""))) || ks.some((k) => rec.state.get(k) === "sent");
    if (!said) continue;
    const p = voucherParty(v);
    if (p) out.push(p);
  }
  return out;
}

// what FinCom can tell of a separate copy of the company (the same GUID: Tally keeps a company's GUID in its copies and
// restored backups) from where each computer's Tally reads its data (tally.ini's data folder, as each bridge's beat said it
// or its place was kept; tally_link_places) and the computers' names (each bridge's beat):
//   notused:  the owner said that place is not the books (tally_link_places not_used);
//   separate: detected: the same network server with another folder; both on the computers' own system drive (C:), on two
//             computers known to differ; or on the same computer, two different folders;
//   same:     the very same network folder (\\server\share\...), or the same folder on the same computer;
//   unknown:  anything else (a folder not known, a drive letter that may be mapped, two server names that may be one)
export function copyVerdict(x) {
  const o = x || {};
  if (String(o.newState || "") === "not_used") return "notused";
  const loc = (p) => String(p ?? "").trim().toLowerCase().replace(/\//g, "\\").replace(/\\+$/, "");
  const a = loc(o.newFolder), b = loc(o.firstFolder);
  if (!a || !b) return "unknown";
  const ua = uncNorm(a), ub = uncNorm(b);
  const host = (u) => u.slice(2).split("\\")[0];
  if (ua && ub) return ua === ub ? "same" : host(ua) === host(ub) ? "separate" : "unknown";
  const pa = String(o.newComputer || "").trim().toLowerCase(), pb = String(o.firstComputer || "").trim().toLowerCase();
  if (ua || ub) return "unknown";   // one on the network, one on a drive letter (maybe the server's own disk): not known
  if (pa && pb && pa === pb) return a.replace(/\\+/g, "\\") === b.replace(/\\+/g, "\\") ? "same" : "separate";
  if (pa && pb && pa !== pb && /^c:/.test(a) && /^c:/.test(b)) return "separate";
  return "unknown";
}
// the owner's ask when a separate copy is detected (timing.handoverNeed why ["place"], HandoverAsk.jsx's words)
export const HANDOVER_COPY = (co) => ("Waiting: another computer of the firm has " + co + " open in Tally, but FinCom found signs that it is a separate copy of " + co
  + " (its Tally reads the company from another place), not the same books. Only the firm's owner can let it finish this posting (Post page); or open " + co + " on a computer that uses the same books.").slice(0, 500);
// the posting's words once a computer of the firm took it at once (no proof in Tally to give: the first computer had put
// nothing into the books with a Tally id FinCom knows)
export const HANDOVER_TAKEN = (co) => ("Taken by another computer of the firm that has " + co + " open in Tally. It looks in Tally for every entry first and sends only what is not there.").slice(0, 500);

// --- review of next-any-computer (FIX FIRST) ----------------------------------------------------------------------------
// item 1: the first computer (A) is moved from at once ONLY when it is online and clear: its own beat at most 2 minutes old
// (firstAway with no time on end), newer than the moment the posting became waiting, that last beat answered clearly
// (beatClear: no "*" mark at it), Tally not busy, and neither the company's name nor its GUID seen in it. A silent A
// (laptop asleep, its network up without the internet) could post its own copy when it wakes (its "go ahead" rule): never
// moved by itself, only with the owner's click. "away" | "silent" | "old" | "watching"
export function firstClear(entry, company, guid, now, waitingSince) {
  const r = firstAway(entry, company, now, 0, guid);
  if (r !== "away") return r;
  const at = Date.parse(String(entry.at || "")), ws = Date.parse(String(waitingSince || ""));
  if (Number.isFinite(ws) && !(at > ws)) return "watching";   // not heard since the posting became waiting
  const w = entry.watch && typeof entry.watch === "object" ? entry.watch : {};
  const o = w.open && typeof w.open === "object" ? w.open : {};
  // the last beat's own marks (bridgeWatch writes them with that beat's time): not clear, or the company seen in it
  const keys = ["*", coKey(company)].concat(gOf(guid) ? ["g:" + gOf(guid)] : []);
  if (keys.some((k) => { const t = Date.parse(String(o[k] || "")); return Number.isFinite(t) && Number.isFinite(at) && t >= at - 1000; })) return "watching";
  return "away";
}
// item 2: a proof of the books from FinCom's read of them when the posting's own entries give none: the book's most recent
// vouchers FinCom posted (other postings; tally_vouchers rows with a FinCom mark in the narration and a GUID, live, not
// cancelled, not Optional) must be in the new computer's Tally with the same GUID; a FinCom voucher the read saw deleted
// (and not live again) must not be (an older copy still has it). The same shape as handoverProof's; ids "book-<FinCom id>"
export function bookProof(rows, deleted, maxDates = 7, maxPresent = 6) {
  const present = [], absent = [], dates = [], live = new Set();
  const tagOf = (r) => { const m = TAG.exec(String((r && r.narration) || "")); return m && an(m[0].slice(8)) === an(r.fincom_id) ? m[0] : ""; };
  const dayOf = (r) => String((r && r.day) || "").replace(/-/g, "").slice(0, 8);
  for (const r of arr(rows)) {
    if (!r || r.deleted_at || !an(r.fincom_id)) continue;
    live.add(an(r.fincom_id));
    if (t(r.cancelled) || t(r.optional) || !r.guid) continue;
    const tag = tagOf(r), d = dayOf(r);
    if (!tag || !/^\d{8}$/.test(d) || present.length >= maxPresent) continue;
    if (!dates.includes(d)) { if (dates.length >= maxDates - 1) continue; dates.push(d); }
    present.push({ id: "book-" + an(r.fincom_id), date: d, tag, guid: gOf(r.guid) });
  }
  for (const r of arr(deleted)) {
    if (!r || !r.deleted_at || !an(r.fincom_id) || live.has(an(r.fincom_id))) continue;
    const tag = tagOf(r), d = dayOf(r);
    if (!tag || !/^\d{8}$/.test(d)) continue;
    if (!dates.includes(d)) { if (dates.length >= maxDates) break; dates.push(d); }
    absent.push({ id: "book-" + an(r.fincom_id), date: d, tag });
    break;
  }
  return { dates, present, absent };
}
// the owner's ask when nothing can prove the books (no entry of this posting nor of the book with a Tally GUID FinCom knows)
export const HANDOVER_NO_PROOF = (co) => ("Waiting: another computer of the firm has " + co + " open in Tally, but FinCom cannot prove by itself that it holds the same books (not a copy or a backup). Only the firm's owner can let it finish this posting (Post page).").slice(0, 500);
// the owner's ask for a silent first computer (item 1: the owner's words of the review, no computer named in the cloud)
export const HANDOVER_SILENT = (co) => ("Waiting: the computer that started this posting is off. If it comes back without internet it could post its own copy. Another computer of the firm has "
  + co + " open in Tally: the firm's owner can move these entries to it with one click (Post page).").slice(0, 500);

// (item 5) every row of a read, a page of 1000 at a time (PostgREST answers 1000 rows at most; one read with .limit(20000)
// was cut at 1000 and the trace check failed open): {rows}; {rows, cut: true} when there were more than maxRows (the caller
// treats it as not read: unchecked, held); {rows, error} on an error. A store that ignores the range (all at once) ends at
// its first short page. q(from, to) is the read of one page
export async function pageAll(q, maxRows = 50000) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    if (from >= maxRows) return { rows, cut: true };
    const { data, error } = await q(from, from + 999);
    if (error) return { rows, error };
    const got = Array.isArray(data) ? data : [];
    rows.push(...got);
    if (got.length < 1000 || (from > 0 && rows.length > from + 1000)) return { rows };
  }
}

// next-zero-exceptions: the newest bridge version any entry of a posting needs (vouchers[].needs, stamped by the page for a
// voucher type Tally numbers by hand: app/src/lib/zeroExcGlue.js), "" when none. Such a posting is never handed to, nor
// taken over by, an older bridge (tally-ingest posts_take, handover_take)
export const NEEDS_VERSIONS = ["2.5.34", "2.5.31"];
// (final review of 9c60e3a37, item 3) an entry's "needs" that is not a version n.n.n (a number, "abc", "2.5", "2.5.31.1"):
// NEEDS_BAD, which no bridge's version meets (verAtLeast is false), so that posting goes to no bridge, as migration 248's
// tally_post_needs_ok refuses it; a posting none of whose entries has "needs" (or has it null): ""
export const NEEDS_BAD = "unreadable";
export function payloadNeeds(payload) {
  let best = "";
  for (const v of arr(payload && payload.vouchers)) {
    if (!v || typeof v !== "object" || !("needs" in v) || v.needs === null || v.needs === undefined) continue;
    const n = v.needs;
    if (typeof n !== "string" || !/^\d{1,4}\.\d{1,4}\.\d{1,6}$/.test(n)) return NEEDS_BAD;
    if (!best || verAtLeast(n, best)) best = n;
  }
  return best;
}
// the plain reason a posting gives while it waits for a bridge that numbers by hand (the owner's rule: nothing waits
// silently; anyone's computer may post it): written on the posting by tally-ingest, read on the Post page (postWait.js)
export const needsWords = (v) => "Needs FinCom Bridge " + v + " or later \u2014 open Tally and FinCom on a computer that has it, or update the bridge on this computer.";
// (third review, L4) a posting a bridge took and started, that bridge later downgraded: only that computer may finish it (no
// other computer takes over a posting another bridge started: never posted twice), so the words say exactly that
export const needsTakenWords = (v) => "Needs FinCom Bridge " + v + " or later \u2014 update FinCom Bridge on the computer that started this posting; it then finishes it there (no other computer takes it over, so it is never posted twice).";
// (third review, M2) the linked company is open on the computer it was sent to, but from another data place (a separate
// copy sharing its GUID): never posted there
// (final review of 9c60e3a37, item 1) another computer opens the linked company from a folder FinCom cannot prove is the
// same data (a local path or a mapped drive letter on another computer, or none known): never "a separate copy"
// (248 review) the bridge reports Tally's "Data:" (no folder): it cannot be confirmed as the linked data
export const noFolderWords = (company) => "Not posted yet: FinCom Bridge can't tell which folder Tally's data is in (it reports Data:) \u2014 so it can't confirm it is the linked data of " + String(company || "the company") + ".";
export const unconfirmedWords = (company) => "Not posted yet: " + String(company || "the company") + " is linked to its data on another computer of the firm; the computer it was sent to opens it from a folder FinCom can't confirm is the same data, so it isn't posted there. Open it on the linked computer, or the firm's owner can choose this computer's data on the Tally page.";
export const copyWords = (company) => "Not posted yet: " + String(company || "the company") + " is open on the computer it was sent to from another data folder than the linked one (a separate copy). Open the linked company there, or on another computer of the firm with FinCom Bridge 2.5.31 or later.";
// a waiting posting queued for a bridge that cannot take it may be moved to a bridge that can (tally-ingest needsTake):
// never taken (taken_by, taken_at and first_taken_at empty: migration 228/248's take then hands it to the new bridge), and
// its bridge older than it needs (after a downgrade, or gone from its computer: heard), or without the linked books open
// (booksThere false: Tally closed, the company not open, or a separate copy). The bridge it names never takes it, and
// while that bridge has a company of the same GUID open, 142's pick-up never hands it to another. Returns the version it
// needs, else ""
export function needsStuck(j, heard, mine, booksThere = true) {
  if (!j || j.status !== "waiting" || j.taken_by || j.taken_at || j.first_taken_at || Number(j.attempts || 0) > 0 || j.resend_only != null || j.checking || !j.target_bridge) return "";
  const nd = payloadNeeds(j.payload);
  if (!nd || !verAtLeast(mine, nd)) return "";
  return heard && heard.version && verAtLeast(heard.version, nd) && booksThere ? "" : nd;
}
