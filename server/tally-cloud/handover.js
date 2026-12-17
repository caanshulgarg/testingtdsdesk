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
