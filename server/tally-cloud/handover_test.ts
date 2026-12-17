// deno test server/tally-cloud/handover_test.ts - next-handover (the owner's "Yes" of 17-Dec-2026): another computer of the
// firm takes over a posting stuck on the computer that took it, only with the same company (GUID) and the same books
// (handover.js). Made-up names and ids only.
import { handoverSplit, handoverProof, handoverJudge, companyAlt, altBehind, voucherTag, HANDOVER_MOVED, HANDOVER_REFUSED } from "./handover.js";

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
