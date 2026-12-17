// deno test server/tally-cloud/handover_test.ts - next-handover (the owner's "Yes" of 17-Dec-2026): another computer of the
// firm takes over a posting stuck on the computer that took it, only with the same company (GUID) and the same books
// (handover.js). Made-up names and ids only.
import { handoverSplit, handoverProof, handoverJudge, companyAlt, altBehind, voucherTag, HANDOVER_MOVED, HANDOVER_REFUSED,
  bridgeWatch, firstAway, uncNorm, placeVerdict, ownerOk, ownerNeedOf, missActive, withMiss, HANDOVER_ASK_OWNER, HANDOVER_PLACE,
  beatClear, placeCheckRead, needLive, withoutOwnerWord, HANDOVER_OK_MS } from "./handover.js";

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
Deno.test("companyAlt / altBehind: the Tally counter of the company by its GUID, from that bridge's own entry (review 7c)", () => {
  const e = beats(T0 - 2 * MIN, T0, () => ({ companies: [{ name: "ZZ HERON CO", open: false, guid: "CO-GUID-1", altvchid: 900 }, { name: "ZZ OTHER", guid: "g2", altvchid: 5 }] }));
  assert(companyAlt(e, "co-guid-1") === 900 && companyAlt(e, "nope") === 0 && companyAlt({}, "co-guid-1") === 0 && companyAlt(null, "co-guid-1") === 0, "by GUID " + JSON.stringify(e.watch));
  // a later beat that does not name the company keeps the counter last said; the computer's last beat (info.beat, maybe
  // another bridge's) is never read
  const e2 = beats(T0 + 30000, T0 + 30000, () => ({ companies: [] }), e);
  assert(companyAlt(e2, "co-guid-1") === 900, "kept " + JSON.stringify(e2.watch));
  assert(companyAlt({ beat: { companies: [{ guid: "co-guid-1", altvchid: 900 }] } }, "co-guid-1") === 0, "never the computer's last beat");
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
// a beat's body as the bridge sends it: its ports (2.5.3: each port's reason) and its companies (each with its GUID and
// Tally counter); by default nothing listens on Tally's port
const CLOSED = [{ port: 9000, ok: false, state: "closed", reason: "closed" }], LISTED = [{ port: 9000, ok: true, state: "open", reason: "open" }];
const GH = "g-heron-0001";
// the first bridge's beats from t0 to t1, every `every` s (30), each as fn(t) says ({...entry, ports?, companies?})
function beats(t0: number, t1: number, fn: (t: number) => any, prev: any = null, every = 30) {
  let e = prev;
  for (let t = t0; t <= t1; t += every * 1000) {
    const { ports, companies, ...over } = fn(t) || ({} as any);
    const n: any = beatAt(t, over);
    const cos = (companies || []).filter((c: any) => c.open !== false && c.guid).map((c: any) => [c.name, String(c.guid).toLowerCase()]);
    if (cos.length) n.cos = cos;
    n.watch = bridgeWatch(e, n, t, every, { ports: ports === undefined ? CLOSED : ports, companies: companies || [] });
    e = n;
  }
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
  const other = beats(T0 - 40 * MIN, T0, () => ({ tally: true, tallyState: "open", open: ["ZZ OTHER"], ports: LISTED, companies: [{ name: "ZZ OTHER", open: true, guid: "g-other" }] }));
  assert(firstAway(other, "zz  heron co", T0, 30 * MIN) === "away", "another company open: away");
  const short = beats(T0 - 20 * MIN, T0, () => ({}));
  assert(firstAway(short, "ZZ HERON CO", T0, 30 * MIN) === "watching", "only 20 minutes heard: watching");
  // the company open 10 minutes ago, or Tally busy (its list not known): not yet
  const was = beats(T0 - 40 * MIN, T0, (t) => t >= T0 - 11 * MIN && t <= T0 - 10 * MIN ? { tally: true, tallyState: "open", open: ["ZZ Heron Co"], ports: LISTED, companies: [{ name: "ZZ Heron Co", open: true, guid: GH }] } : {});
  assert(firstAway(was, "ZZ HERON CO", T0, 30 * MIN) === "watching", "open 10 minutes ago: watching");
  const busy = beats(T0 - 40 * MIN, T0, (t) => t === T0 - 5 * MIN ? { tally: true, tallyState: "busy", open: [], ports: [{ port: 9000, ok: true, state: "busy", reason: "busy" }] } : {});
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
  const same = { check: true, newState: "chosen", newFolder: "\\\\Srv\\tally\\DATA", firstFolder: "//srv/tally/data/", coSame: true };
  assert(placeVerdict(same) === "same", "the same network folder and the company's own folder: the same place");
  // review 4: Tally's data root alone is not the company (a copy under a new company number in the same share)
  assert(placeVerdict({ ...same, coSame: false }) === "confirm" && placeVerdict({ ...same, coSame: undefined }) === "confirm", "the company's own folder not known the same: the owner asked");
  // review 3: the place check is false for a second computer on the same share (its location names the computer): asked
  assert(placeVerdict({ ...same, check: false }) === "confirm", "the same folder, place check false: the owner asked, never refused");
  assert(placeVerdict({ ...same, check: false, newFolder: "", firstFolder: "" }) === "confirm", "no folder known, place check false: the owner asked");
  assert(placeVerdict({ ...same, check: false, newFolder: "C:\\TallyPrime\\Data" }) === "confirm", "another folder, place check false: the owner asked");
  assert(placeVerdict({ ...same, newState: "not_used" }) === "notused", "a place the owner said is not the books: refused");
  assert(placeVerdict({ ...same, newFolder: "C:\\TallyPrime\\Data" }) === "confirm", "another folder: only with the owner's word");
  assert(placeVerdict({ ...same, firstFolder: "" }) === "confirm", "the first computer's folder not known: only with the owner's word");
});
Deno.test("B1/B2 ownerOk: the owner's one confirmation, for this bridge and what was asked", () => {
  const t = { handoverOk: { by: "u-owner", at: "2026-12-17T10:00:00Z", bridge: "go-aaaa000001", why: ["silent", "place"] } };
  assert(ownerOk(t, "go-aaaa000001", ["silent"], T0) && ownerOk(t, "go-aaaa000001", ["silent", "place"], T0) && ownerOk(t, "go-aaaa000001", [], T0), "confirmed");
  assert(!ownerOk(t, "go-bbbb000002", ["silent"], T0), "another computer's bridge: not confirmed for it");
  assert(!ownerOk({ handoverOk: { ...t.handoverOk, why: ["place"] } }, "go-aaaa000001", ["silent"], T0), "confirmed only what it was asked");
  assert(!ownerOk({}, "go-aaaa000001", ["silent"], T0) && !ownerOk(null, "x", ["silent"], T0), "none");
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
  const a = HANDOVER_ASK_OWNER("ZZ HERON CO", ["silent"]), b = HANDOVER_ASK_OWNER("ZZ HERON CO", ["place"]), c = HANDOVER_PLACE("ZZ HERON CO");
  assert(/not been heard from/.test(a) && /owner/.test(a) && /same books/.test(b) && /Tally page/.test(c), a + " / " + b + " / " + c);
});

// --- re-review (FIX FIRST) of 457769967 / 20f18b476 -----------------------------------------------------------------------
Deno.test("re-review 1: the owner's word lasts 2 hours from its time, and never across a take of the posting", () => {
  const t = { handoverOk: { by: "u-owner", at: "2026-12-17T10:00:00Z", bridge: "go-aaaa000001", why: ["silent"] } };
  assert(HANDOVER_OK_MS === 2 * 60 * MIN, "2 hours");
  assert(ownerOk(t, "go-aaaa000001", ["silent"], T0 + 119 * MIN), "within 2 hours: kept");
  assert(!ownerOk(t, "go-aaaa000001", ["silent"], T0 + 121 * MIN), "after 2 hours: gone (a later stall asks again)");
  assert(!ownerOk(t, "go-aaaa000001", ["silent"], NaN), "no time given: not kept");
  assert(!ownerOk(t, "go-aaaa000001", ["silent"], T0 + MIN, "2026-12-17T10:00:30Z"), "the posting taken again after the word: gone");
  assert(ownerOk(t, "go-aaaa000001", ["silent"], T0 + MIN, "2026-12-17T09:00:00Z"), "taken before the word: kept");
  assert(!ownerOk({ handoverOk: { ...t.handoverOk, at: "" } }, "go-aaaa000001", ["silent"], T0), "no time on it: not kept");
  // the ask itself: only one made after the posting's last take is current
  const n = ownerNeedOf({ handoverNeed: { at: "2026-12-17T09:00:00Z", bridge: "go-aaaa000001", why: ["silent"] } });
  assert(needLive(n, "2026-12-17T08:00:00Z") && needLive(n, null) && !needLive(n, "2026-12-17T09:30:00Z") && !needLive(null, null), "an ask older than the last take is stale");
  // the first bridge's report clears both (and keeps everything else of the timing)
  const w = withoutOwnerWord({ pauses: 1, handoverMiss: { x: "y" }, handedOver: { at: "z" }, handoverNeed: { at: "a" }, handoverOk: { at: "b" } });
  assert(JSON.stringify(w) === JSON.stringify({ pauses: 1, handoverMiss: { x: "y" }, handedOver: { at: "z" } }), "cleared " + JSON.stringify(w));
  assert(JSON.stringify(withoutOwnerWord(null)) === "{}", "none: {}");
});
Deno.test("re-review 2: 'away' only from a beat at most 2 minutes old (and within 1.5 beats)", () => {
  const e = beats(T0 - 40 * MIN, T0 - 100000, () => ({}));   // every 30 s: 1.5 beats = 45 s
  const l = Date.parse(e.at);
  assert(firstAway(e, "ZZ HERON CO", l + 100000, 30 * MIN, GH) === "watching", "the last beat 100 s old (beats every 30 s): not away yet " + firstAway(e, "ZZ HERON CO", l + 100000, 30 * MIN, GH));
  assert(firstAway(e, "ZZ HERON CO", l + 40000, 30 * MIN, GH) === "away", "40 s old: away");
  const slow2 = beats(T0 - 40 * MIN, T0, () => ({}), null, 300);
  const l2 = Date.parse(slow2.at);
  assert(firstAway(slow2, "ZZ HERON CO", l2 + 110000, 30 * MIN, GH) === "away", "beats every 5 minutes, the last 110 s old: away");
  assert(firstAway(slow2, "ZZ HERON CO", l2 + 130000, 30 * MIN, GH) === "watching", "the last 130 s old: more than 2 minutes, not away " + firstAway(slow2, "ZZ HERON CO", l2 + 130000, 30 * MIN, GH));
});
Deno.test("re-review 5: 'away' only when nothing listens on Tally's port, or a company list answered without the company (by GUID)", () => {
  const away = (fn: (t: number) => any) => firstAway(beats(T0 - 40 * MIN, T0, fn), "ZZ HERON CO", T0, 30 * MIN, GH);
  assert(away(() => ({})) === "away", "nothing listens on the port: away");
  assert(away(() => ({ ports: [] })) === "away", "no Tally running at all: away");
  // a hung Tally: the old bridge says "closed" when no Tally answers clearly; its port says why
  assert(away(() => ({ ports: [{ port: 9000, ok: false, state: "", reason: "not answering", error: "no answer in 2 s" }] })) === "watching", "Tally not answering: never away");
  assert(away(() => ({ ports: [{ port: 9000, ok: false, reason: "owner unknown" }] })) === "watching", "a Tally whose owner is not known: never away");
  assert(away(() => ({ ports: CLOSED.concat([{ port: 9001, ok: false, reason: "not answering" }]) })) === "watching", "one port closed, another not answering: never away");
  let e = beats(T0 - 40 * MIN, T0 - 40 * MIN, () => ({}));
  for (let t = T0 - 40 * MIN + 30000; t <= T0; t += 30000) { const n: any = beatAt(t, {}); n.watch = bridgeWatch(e, n, t, 30, {}); e = n; }
  assert(firstAway(e, "ZZ HERON CO", T0, 30 * MIN, GH) === "watching", "a beat without its ports: never away");
  // a list that answered: by the company's GUID, not its name
  const listed = (name: string, guid?: string) => () => ({ tally: true, tallyState: "open", open: [name], ports: LISTED, companies: [{ name, open: true, ...(guid ? { guid } : {}) }] });
  assert(away(listed("ZZ OTHER", "g-other")) === "away", "another company open (its GUID known): away");
  assert(away(listed("ZZ HERON RENAMED", GH)) === "watching", "the company open under another name (its GUID): never away");
  assert(away(listed("ZZ SOMETHING", "")) === "watching", "an open company whose GUID is not known: never away");
  assert(away(() => ({ tally: true, tallyState: "open", open: ["ZZ OTHER"], ports: [{ port: 9000, ok: true, reason: "busy", state: "busy" }], companies: [{ name: "ZZ OTHER", open: true, guid: "g-other" }] })) === "watching", "Tally busy: never away");
  assert(beatClear({ open: [] }, { ports: CLOSED }) && !beatClear({ open: [] }, {}) && !beatClear({ open: [] }, { ports: [{ reason: "not answering" }] }), "beatClear");
  assert(beatClear({ open: [], cos: [] }, { ports: [{ port: 9000, skipped: true, reason: "another user" }].concat(CLOSED as any) }), "a port of another Windows user (skipped) is not this bridge's Tally");
});
Deno.test("re-review 6: the place check read, not written (tally_link_place_check's answer from the tables)", () => {
  assert(placeCheckRead(null, "fabc") === true, "no linked link: true (as 110)");
  assert(placeCheckRead({ data_loc: "fabc" }, "") === true, "no real folder known: true");
  assert(placeCheckRead({ data_loc: null }, "fabc") === true, "the link has no place yet: true (the function would take this one)");
  assert(placeCheckRead({ data_loc: "fabc" }, "fabc") === true && placeCheckRead({ data_loc: "fabc" }, "fdef") === false, "the link's place, or not");
});
Deno.test("re-review 7a: a re-send list never sends an entry the first computer's result says it sent", () => {
  const j = { ...job(), resend_only: ["k7", "k8"], results: job().results.concat([{ id: "k7", ok: false, state: "notfound", byOwner: true }, { id: "k8", ok: true, byReply: true, state: "posted", vchId: "808" }]) };
  const s = handoverSplit(j, ids, reg);
  assert(JSON.stringify(s.send) === JSON.stringify(["k7"]), "only k7 " + JSON.stringify(s.send));
  for (const r of [{ id: "k8", ok: false, sent: true, outcomeUnknown: true }, { id: "k8", ok: false, accepted: true, parked: true }, { id: "k8", state: "in_tally" }]) {
    const j2 = { ...job(), resend_only: ["k8"], results: job().results.concat([r as any]) };
    assert(handoverSplit(j2, ids, reg).send.length === 0, "not sent: " + JSON.stringify(r));
  }
  assert(handoverSplit({ ...job(), resend_only: ["k8"], results: job().results.concat([{ id: "k8", ok: false, refused: true, state: "failed" } as any]) }, ids, reg).send.join() === "k8", "a refusal (nothing sent): sent");
});
