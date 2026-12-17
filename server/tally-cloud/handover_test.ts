// deno test server/tally-cloud/handover_test.ts - next-handover (the owner's "Yes" of 17-Dec-2026): another computer of the
// firm takes over a posting stuck on the computer that took it, only with the same company (GUID) and the same books
// (handover.js). Made-up names and ids only.
import { handoverSplit, handoverProof, handoverJudge, companyAlt, altBehind, voucherTag, HANDOVER_MOVED, HANDOVER_REFUSED,
  bridgeWatch, firstAway, uncNorm, placeVerdict, ownerOk, ownerNeedOf, missActive, withMiss, HANDOVER_ASK_OWNER, HANDOVER_PLACE } from "./handover.js";

function assert(c: unknown, w: string) { if (!c) throw new Error(w); }
const V = (id: string, date: string, tag = "TDSDesk:" + id) => ({ id, xml: "<VOUCHER><DATE>" + date + "</DATE><NARRATION>" + tag + " | made up</NARRATION></VOUCHER>" });
// a made-up posting: k1..k3 posted by the first computer, k4 accepted (not confirmed), k5 parked, k6 needs review, k7 and k8
// never sent (waiting)
const job = () => ({
  id: "job-made-up", company: "ZZ HERON CO", resend_only: null,
  payload: { vouchers: [V("k1", "20261201"), V("k2", "20261202"), V("k3", "20261203"), V("k4", "20261204"), V("k5", "20261205"), V("k6", "20261206"), V("k7", "20261207"), V("k8", "20261208")] },
  results: [
    { id: "k1", ok: true, byReply: true, state: "posted", vchId: "101" },
    { id: "k2", ok: true, byReply: true, state: "posted", vchId: "" },
    { id: "k3", ok: true, verified: true, state: "in_tally" },
    { id: "k4", ok: false, accepted: true, state: "unknown", outcomeUnknown: true },
    { id: "k5", ok: false, accepted: true, parked: true, needsReview: true },
    { id: "k6", ok: false, needsReview: true, accepted: true },
  ],
  items: [{ id: "k1", state: "posted" }, { id: "k2", state: "posted" }, { id: "k3", state: "in_tally" }, { id: "k4", state: "unknown" }, { id: "k5", state: "needs_review" },
    { id: "k6", state: "needs_review" }, { id: "k7", state: "waiting" }, { id: "k8", state: "waiting" }],
});
const ids = [{ fincom_id: "fk1", entry_id: "k1", accepted_at: "2026-12-01T10:00:00Z" }, { fincom_id: "fk2", entry_id: "k2", accepted_at: "2026-12-02T10:00:00Z" },
  { fincom_id: "fk3", entry_id: "k3", accepted_at: "2026-12-03T10:00:00Z" }, { fincom_id: "fk7", entry_id: "k7" }, { fincom_id: "fk8", entry_id: "k8" }];
const reg = [{ fincom_id: "fk3", entry_id: "k3", state: "in_tally", master_id: 303, id_inferred: false }, { fincom_id: "fk2", entry_id: "k2", state: "in_tally", master_id: 202, id_inferred: true },
  { fincom_id: "fk7", entry_id: "k7", state: "queued" }];
const book = [{ fincom_id: "fk2", guid: "CO-GUID-1-000000ca", deleted_at: null }];

Deno.test("handoverSplit: only what the first computer never sent; accepted, parked, needs review kept", () => {
  const s = handoverSplit(job(), ids, reg);
  assert(JSON.stringify(s.send) === JSON.stringify(["k7", "k8"]), "send " + JSON.stringify(s.send));
  assert(s.keep.length === 6 && s.keep.some((r: any) => r.id === "k5" && r.parked), "keep: the first computer's results as they are");
  // the register says sent, or the id live and accepted: never sent by the new computer
  const s2 = handoverSplit(job(), ids.concat([{ fincom_id: "fk8", entry_id: "k8", accepted_at: "2026-12-08T10:00:00Z" }]), reg.concat([{ fincom_id: "fk7", entry_id: "k7", state: "sent" }] as any));
  assert(s2.send.length === 0, "a live acceptance or the register's sent: not sent " + JSON.stringify(s2.send));
});
Deno.test("handoverSplit: a re-send list (resend_only): only those, never one live and accepted", () => {
  const j = { ...job(), resend_only: ["k1", "k7"], results: job().results.concat([{ id: "k7", ok: false, state: "notfound", byOwner: true }]) };
  const s = handoverSplit(j, ids, reg);
  assert(JSON.stringify(s.send) === JSON.stringify(["k7"]), "resend " + JSON.stringify(s.send));
  assert(!s.keep.some((r: any) => r.id === "k7") && s.keep.some((r: any) => r.id === "k1"), "the entry sent again keeps no result (it would never go)");
});
Deno.test("handoverProof: the entries posted with a GUID or master id known, the last sent first, at most 7 dates", () => {
  const p = handoverProof(job(), ids, reg, book);
  const got = Object.fromEntries(p.present.map((e: any) => [e.id, e]));
  assert(got.k1?.masterId === "101" && got.k2?.guid === "co-guid-1-000000ca" && got.k3?.masterId === "303", "present " + JSON.stringify(p.present));
  assert(!got.k2?.masterId, "an inferred master id is never a proof");
  assert(!got.k4 && !got.k5 && !got.k6, "only posted entries prove the books");
  assert(p.dates[0] === "20261203", "the last sent first: " + p.dates);
  const many = { ...job(), payload: { vouchers: Array.from({ length: 20 }, (_, i) => V("m" + i, "202612" + String(i + 1).padStart(2, "0"))) },
    results: Array.from({ length: 20 }, (_, i) => ({ id: "m" + i, ok: true, byReply: true, state: "posted", vchId: String(500 + i) })) };
  assert(handoverProof(many, [], [], []).dates.length === 7, "at most 7 dates");
});
Deno.test("handoverProof: an entry deleted in Tally and released is looked for too (it must be absent)", () => {
  const j = { ...job(), resend_only: ["k7"] };
  const i2 = ids.map((i) => i.entry_id === "k7" ? { ...i, released_at: "2026-12-10T00:00:00Z", released_by: "owner" } : i);
  const p = handoverProof(j, i2, reg, book.concat([{ fincom_id: "fk7", guid: "co-guid-1-00000777", deleted_at: "2026-12-09T00:00:00Z" }]));
  assert(p.absent.length === 1 && p.absent[0].id === "k7" && p.dates.includes("20261207"), "absent " + JSON.stringify(p));
});
Deno.test("handoverJudge: same books, another book, an older copy, not proven, not looked", () => {
  const p = handoverProof(job(), ids, reg, book);
  const all = p.present.map((e: any) => ({ id: e.id, guid: e.guid || "co-guid-1-x", masterId: e.masterId || "9" }));
  assert(handoverJudge(p, all, p.dates).ok, "every posted entry found with its GUID / master id: same books");
  assert(handoverJudge(p, all.map((f: any) => f.id === "k1" ? { ...f, masterId: " 0101" } : f), p.dates).ok, "a master id as Tally writes it");
  assert(handoverJudge(p, all.filter((f: any) => f.id !== "k3"), p.dates).why === "notsame", "one missing: not the same books");
  assert(handoverJudge(p, all.map((f: any) => f.id === "k2" ? { ...f, guid: "co-guid-9-000000ca" } : f), p.dates).why === "notsame", "another GUID: another book");
  assert(handoverJudge(p, all, p.dates.slice(1)).why === "unable", "a date not looked at: nothing decided");
  assert(handoverJudge({ dates: [], present: [], absent: [] }, [], []).why === "unproven", "nothing to compare: not proven");
  const q = { ...p, absent: [{ id: "k7", date: p.dates[0], tag: "TDSDesk:k7" }] };
  assert(handoverJudge(q, all.concat([{ id: "k7", guid: "g", masterId: "7" }]), p.dates).why === "oldcopy", "an entry deleted in Tally is there: an older copy");
});
Deno.test("companyAlt / altBehind: the Tally counter of the company by its GUID", () => {
  const info = { beat: { companies: [{ name: "ZZ HERON CO", guid: "CO-GUID-1", altvchid: 900 }, { name: "ZZ OTHER", guid: "g2", altvchid: 5 }] } };
  assert(companyAlt(info, "co-guid-1") === 900 && companyAlt(info, "nope") === 0 && companyAlt({}, "co-guid-1") === 0, "by GUID");
  assert(altBehind(800, 900) && !altBehind(900, 900) && !altBehind(0, 900) && !altBehind(800, 0), "behind only when both known");
});
Deno.test("the words name no computer and no Windows user", () => {
  assert(voucherTag(V("a-1", "20261201", "TDSDesk:fa1")) === "TDSDesk:fa1" && voucherTag({ id: "a-1", xml: "<VOUCHER/>" }) === "TDSDesk:a1", "the mark");
  const m = HANDOVER_MOVED("ZZ HERON CO"), r = HANDOVER_REFUSED("ZZ HERON CO", "oldcopy");
  assert(m.startsWith("Moved to another computer of the firm") && r.startsWith("Not posted yet: another computer of the firm") && r.includes("older copy"), m + " / " + r);
});

// --- review of 8880c3ee6 (FIX FIRST): B1 (a silent first computer may still be posting), B2 (a copy or a restored backup
// passes the books' proof), M1 (a refusal kept on the posting), L1 (the first bridge hears "moved")
const T0 = Date.parse("2026-12-17T10:00:00Z"), MIN = 60000;
const beatAt = (t: number, over: any = {}) => ({ at: new Date(t).toISOString(), version: "2.5.21", tally: false, tallyState: "closed", open: [], ...over });
// the first bridge's beats from t0 to t1, every 30 s, each as fn(t) says
function beats(t0: number, t1: number, fn: (t: number) => any, prev: any = null) {
  let e = prev;
  for (let t = t0; t <= t1; t += 30000) { const n: any = beatAt(t, fn(t)); n.watch = bridgeWatch(e, n, t, 30); e = n; }
  return e;
}
Deno.test("B1 bridgeWatch / firstAway: a silent first computer is never 'away' (it may be posting offline)", () => {
  const e = beats(T0 - 60 * MIN, T0 - 10 * MIN, () => ({}));
  assert(firstAway(e, "ZZ HERON CO", T0, 30 * MIN) === "silent", "no beat for 10 minutes: silent " + firstAway(e, "ZZ HERON CO", T0, 30 * MIN));
  assert(firstAway(null, "ZZ HERON CO", T0, 30 * MIN) === "silent", "never heard: silent");
});
Deno.test("B1: a fresh beat with Tally closed (or the company not open) for 30 minutes on end: away", () => {
  const closed = beats(T0 - 40 * MIN, T0, () => ({}));
  assert(firstAway(closed, "ZZ HERON CO", T0, 30 * MIN) === "away", "closed 40 minutes, heard all along: away");
  const other = beats(T0 - 40 * MIN, T0, () => ({ tally: true, tallyState: "open", open: ["ZZ OTHER"] }));
  assert(firstAway(other, "zz  heron co", T0, 30 * MIN) === "away", "another company open: away");
  const short = beats(T0 - 20 * MIN, T0, () => ({}));
  assert(firstAway(short, "ZZ HERON CO", T0, 30 * MIN) === "watching", "only 20 minutes heard: watching");
  // the company open 10 minutes ago, or Tally busy (its list not known): not yet
  const was = beats(T0 - 40 * MIN, T0, (t) => t >= T0 - 11 * MIN && t <= T0 - 10 * MIN ? { tally: true, tallyState: "open", open: ["ZZ Heron Co"] } : {});
  assert(firstAway(was, "ZZ HERON CO", T0, 30 * MIN) === "watching", "open 10 minutes ago: watching");
  const busy = beats(T0 - 40 * MIN, T0, (t) => t === T0 - 5 * MIN ? { tally: true, tallyState: "busy", open: [] } : {});
  assert(firstAway(busy, "ZZ HERON CO", T0, 30 * MIN) === "watching", "busy 5 minutes ago: watching");
  // a gap in the beats (silent 6 minutes) starts the 30 minutes again
  const gap = beats(T0 - 25 * MIN, T0, () => ({}), beats(T0 - 60 * MIN, T0 - 31 * MIN, () => ({})));
  assert(firstAway(gap, "ZZ HERON CO", T0, 30 * MIN) === "watching", "a gap in the beats: watching again");
  // L1: an older bridge (before 2.5.15 it never asks post_ok, so never hears "moved"): never
  const old = beats(T0 - 40 * MIN, T0, () => ({ version: "2.5.14" }));
  assert(firstAway(old, "ZZ HERON CO", T0, 30 * MIN) === "old", "2.5.14: old");
  assert(firstAway({ ...closed, version: "" }, "ZZ HERON CO", T0, 30 * MIN) === "old", "no version said: old");
  // a watch without its time (another call's entry): starts again, never 'away'
  assert(firstAway({ ...closed, watch: undefined }, "ZZ HERON CO", T0, 30 * MIN) === "watching", "no watch: watching");
});
Deno.test("B2 uncNorm / placeVerdict: the same books' place (migration 110/127 rules)", () => {
  assert(uncNorm("\\\\SRV\\Tally\\Data\\") === "\\\\srv\\tally\\data" && uncNorm("//srv/Tally//Data") === "\\\\srv\\tally\\data", "normalised: " + uncNorm("//srv/Tally//Data"));
  assert(uncNorm("C:\\TallyPrime\\Data") === "" && uncNorm("Data:") === "" && uncNorm("\\\\srv") === "", "not a network folder");
  const same = { check: true, newState: "chosen", newFolder: "\\\\Srv\\tally\\DATA", firstFolder: "//srv/tally/data/" };
  assert(placeVerdict(same) === "same", "the same network folder: the same place");
  assert(placeVerdict({ ...same, check: false }) === "otherplace", "the same GUID, a place FinCom does not read (tally_link_place_check false): refused");
  assert(placeVerdict({ ...same, newState: "not_used" }) === "notused", "a place the owner said is not the books: refused");
  assert(placeVerdict({ ...same, newFolder: "C:\\TallyPrime\\Data" }) === "confirm", "another folder: only with the owner's word");
  assert(placeVerdict({ ...same, firstFolder: "" }) === "confirm", "the first computer's folder not known: only with the owner's word");
});
Deno.test("B1/B2 ownerOk: the owner's one confirmation, for this bridge and what was asked", () => {
  const t = { handoverOk: { by: "u-owner", at: "2026-12-17T10:00:00Z", bridge: "go-aaaa000001", why: ["silent", "place"] } };
  assert(ownerOk(t, "go-aaaa000001", ["silent"]) && ownerOk(t, "go-aaaa000001", ["silent", "place"]) && ownerOk(t, "go-aaaa000001", []), "confirmed");
  assert(!ownerOk(t, "go-bbbb000002", ["silent"]), "another computer's bridge: not confirmed for it");
  assert(!ownerOk({ handoverOk: { ...t.handoverOk, why: ["place"] } }, "go-aaaa000001", ["silent"]), "confirmed only what it was asked");
  assert(!ownerOk({}, "go-aaaa000001", ["silent"]) && !ownerOk(null, "x", ["silent"]), "none");
  const n = ownerNeedOf({ handoverNeed: { at: "2026-12-17T09:00:00Z", bridge: "go-aaaa000001", why: ["silent"] } });
  assert(n && n.bridge === "go-aaaa000001" && n.why.join() === "silent", "the need as kept");
});
Deno.test("M1 withMiss / missActive: a refusal kept on the posting (timing), not in memory", () => {
  const t1 = withMiss({ pauses: 2 }, "go-aaaa000001", T0 + 30 * MIN);
  assert(t1.pauses === 2 && missActive(t1, "go-aaaa000001", T0) && !missActive(t1, "go-aaaa000001", T0 + 31 * MIN) && !missActive(t1, "go-bbbb000002", T0), "kept per bridge, until its time");
  let t = {};
  for (let i = 0; i < 30; i++) t = withMiss(t, "go-" + String(i).padStart(12, "0"), T0 + i);
  assert(Object.keys((t as any).handoverMiss).length <= 20, "at most 20 kept");
});
Deno.test("B1/B2 words: plain, no computer and no Windows user named", () => {
  const a = HANDOVER_ASK_OWNER("ZZ HERON CO", ["silent"]), b = HANDOVER_ASK_OWNER("ZZ HERON CO", ["place"]), c = HANDOVER_PLACE("ZZ HERON CO", "otherplace");
  assert(/not been heard from/.test(a) && /owner/.test(a) && /same books/.test(b) && /Tally page/.test(c), a + " / " + b + " / " + c);
});
