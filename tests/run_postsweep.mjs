// node tests/run_postsweep.mjs - the postings sweep (server/assistant-night/postsweep.js, next-fix-stuck-postings): a posting
// waiting for Tally over 6 hours that no FinCom Bridge took is failed in plain words, and the firm gets one bell line a
// client. On a stand-in of FinCom's cloud (PostgREST's filters as the sweep sends them, applied row by row as the database
// would), made-up data only:
//   1. waiting over 6 hours, never taken: failed, with the words; under 6 hours: left waiting
//   2. once in a bridge's hands (taken_by, taken_at, first_taken_at, seq), taken or running, stopped, held for checking,
//      or a held posting's words: left as they are
//   3. one bell line per client (not per posting), "N entries for <client> were not posted: Tally could not be reached since …"
//   4. twice: nothing more changes, no second line
//   5. a bridge that takes a posting between the sweep's read and its update wins: that posting is not failed
//   6. a Retry or "Post now" (migration 228) since: the wait starts again, left waiting
//   7. a cloud without migration 228's confirmed_at: read without it, the same
//   8. one client's night run touches that client's postings only
//   9. (TALLY-01) the real reason, from the link and the computers' beats: not linked (an owner must choose), paused,
//      the company not open in Tally, the computer off; else the old words. Never sent again by itself
//  10. (TALLY-04) a posting once taken and quiet: every entry in Tally by the register -> done; quiet for 7 days -> failed
//      with how many are in Tally and the real reason; held checks, a stop, or a person's recent action: left
import { sweep, isStale, noticesOf, noticeWords, JOB_WORDS, istWhen, causeOf, isQuiet, STUCK_MS } from "../server/assistant-night/postsweep.js";

let fails = 0, n = 0;
const ok = (c, w) => { n++; console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const NOW = Date.parse("2026-12-11T06:30:00Z");                // 12:00 IST
const H = 3600000, iso = (ms) => new Date(ms).toISOString();
const F1 = "11111111-1111-4111-8111-111111111111", F2 = "22222222-2222-4222-8222-222222222222";
const D1 = "dddddddd-0000-4000-8000-000000000001";
let seq = 0;
const job = (o) => Object.assign({ id: "00000000-0000-4000-8000-" + String(++seq).padStart(12, "0"), firm_id: F1, client_id: "c-sample", company: "Sample Traders Pvt Ltd", device_id: D1, status: "waiting", n: 1, done: 0,
  created_at: iso(NOW - 30 * H), updated_at: iso(NOW - 30 * H), taken_by: null, taken_at: null, first_taken_at: null, seq: null, stop_reason: null, checking: false, message: "", confirmed_at: null, access_held_at: null }, o);

// ---- the stand: PostgREST's filters, as the sweep writes them, judged on each row
function stand(rows, o = {}) {
  const db = { jobs: rows.map((r) => Object.assign({}, r)), alerts: [], calls: [], patches: [], beats: o.beats || { [D1]: iso(NOW - 40 * H) }, clients: o.clients || { [F1 + "|c-sample"]: "Sample Traders", [F1 + "|c-other"]: "Other Sample Co", [F2 + "|c-sample"]: "Second Firm Client" } };
  const val = (v) => decodeURIComponent(v).replace(/^"|"$/g, "");
  const cond = (row, k, op) => {
    const [o1, ...rest] = op.split("."), v = val(rest.join("."));
    const x = row[k];
    if (o1 === "eq") return String(x) === v;
    if (o1 === "lt") return x !== null && x !== undefined && Date.parse(x) < Date.parse(v);
    if (o1 === "is") return v === "null" ? x === null || x === undefined : v === "true" ? x === true : x === false;
    if (o1 === "not") { const [o2, ...r2] = rest; return !cond(row, k, o2 + "." + r2.join(".")); }
    if (o1 === "in") return v.replace(/^\(|\)$/g, "").split(",").map((s) => s.replace(/^"|"$/g, "")).includes(String(x));
    throw new Error("the stand does not know " + k + "=" + op);
  };
  // and=(or(a.lt."x",a.is.null),or(...))
  const logic = (row, s) => {
    const ors = s.replace(/^\(|\)$/g, "").match(/or\(([^)]*)\)/g) || [];
    return ors.every((g) => g.slice(3, -1).split(/,(?=[a-z_]+\.)/).some((t) => { const i = t.indexOf("."); return cond(row, t.slice(0, i), t.slice(i + 1)); }));
  };
  const match = (row, q) => {
    for (const [k, v] of q) {
      if (["select", "order", "limit"].includes(k)) continue;
      if (k === "and") { if (!logic(row, v)) return false; continue; }
      if (!(k in row) && !(o.noConfirmed && k === "confirmed_at")) throw new Error("no such column " + k);
      if (!cond(row, k, v)) return false;
    }
    return true;
  };
  const rest = async (path, init = {}) => {
    const [p, qs] = path.split("?"), q = new URLSearchParams(qs || ""), m = init.method || "GET";
    db.calls.push(m + " " + p);
    // a cloud without migration 289 (sub-users: access_held_at)
    if (p === "/rest/v1/tally_post_jobs" && o.noHeld && /access_held_at/.test(path)) throw Object.assign(new Error("column tally_post_jobs.access_held_at does not exist"), { status: 400, code: "42703" });
    if (p === "/rest/v1/tally_post_jobs" && m === "GET") {
      if (o.noConfirmed && /confirmed_at/.test(q.get("select"))) throw Object.assign(new Error("column tally_post_jobs.confirmed_at does not exist"), { status: 400 });
      const out = db.jobs.filter((r) => match(r, q)).sort((a, b) => a.created_at.localeCompare(b.created_at)).map((r) => Object.assign({}, r));
      if (o.noConfirmed) out.forEach((r) => delete r.confirmed_at);
      if (o.noHeld) out.forEach((r) => delete r.access_held_at);
      if (o.afterRead) o.afterRead(db);        // (a bridge, or a person, acts between the read and the update)
      return out;
    }
    if (p === "/rest/v1/tally_post_jobs" && m === "PATCH") {
      const b = JSON.parse(init.body), hit = db.jobs.filter((r) => match(r, q));
      db.patches.push(b);
      hit.forEach((r) => Object.assign(r, b));
      return hit.map((r) => ({ id: r.id }));
    }
    if (p === "/rest/v1/tally_devices" && o.devices) { const f = q.get("firm_id"); return o.devices.filter((d) => !f || "eq." + d.firm_id === f).map((d) => ({ id: d.id, at: d.at, open: d.open || [], cos: d.cos || null })); }
    if (p === "/rest/v1/tally_devices") return Object.entries(db.beats).map(([id, at]) => ({ id, at }));
    if (p === "/rest/v1/rpc/tally_post_link_guid" && o.links) { const a = JSON.parse(init.body), l = o.links[a.p_firm + "|" + a.p_client]; return l ? l.guid : null; }
    if (p === "/rest/v1/rpc/tally_post_link_paused" && o.links) { const a = JSON.parse(init.body), l = o.links[a.p_firm + "|" + a.p_client]; return !!(l && l.paused); }
    // (PostgREST answers 1000 rows at most, whatever the limit asked; limit and offset honoured)
    const page = (all) => { const off = Number(q.get("offset") || 0), lim = Math.min(1000, Number(q.get("limit") || 1000)); return all.slice(off, off + lim); };
    if (p === "/rest/v1/tally_post_ids") { const j = val(q.get("job_id").slice(3)); return page((o.ids || {})[j] || []); }
    if (p === "/rest/v1/tally_post_register") { const j = val(q.get("job_id").slice(3)); return page((o.register || {})[j] || []); }
    // the register's judge of a posting (migration 111/201's tally_post_register_apply): a failed posting once taken: each
    // line not in Tally needs review; done: as it is
    if (p === "/rest/v1/rpc/tally_post_register_apply") { const a = JSON.parse(init.body), jb = db.jobs.find((x) => x.id === a.p_job);
      db.applied = (db.applied || []).concat([[a.p_job, jb && jb.status]]);
      if (jb && jb.status === "failed" && jb.first_taken_at) ((o.register || {})[a.p_job] || []).forEach((r) => { if (r.state !== "in_tally" && r.state !== "released") r.state = "needs_review"; });
      return { ok: true }; }
    if (p === "/rest/v1/tally_post_checks") { const j = val(q.get("job_id").slice(3)); return (o.checks || {})[j] || []; }
    if (p === "/rest/v1/clients") { const f = val(q.get("firm_id").slice(3)); return Object.entries(db.clients).filter(([k]) => k.startsWith(f + "|")).map(([k, name]) => ({ id: k.split("|")[1], name })); }
    if (p === "/rest/v1/tally_alerts" && m === "POST") {
      const a = JSON.parse(init.body), key = [a.firm_id, a.kind, a.book_id || "0", a.device_id || "0", a.day].join("|");
      if (db.alerts.some((x) => x.key === key)) throw Object.assign(new Error('duplicate key value violates unique constraint "tally_alerts_once"'), { status: 409 });
      db.alerts.push(Object.assign({ key }, a)); return null;
    }
    throw new Error("the stand has no " + m + " " + p);
  };
  return { db, rest };
}
const st = (db, id) => db.jobs.find((j) => j.id === id);

// ---- 0. the rule itself
ok(isStale(job({}), NOW), "waiting 30 hours, never taken: stale");
ok(!isStale(job({ created_at: iso(NOW - 5 * H), updated_at: iso(NOW - 5 * H) }), NOW), "waiting 5 hours: not yet");
ok(!isStale(job({ created_at: iso(NOW - 6 * H + 60000), updated_at: iso(NOW - 6 * H + 60000) }), NOW), "waiting 5 h 59 min: not yet");
ok(!isStale(job({ taken_by: "go-abc123" }), NOW) && !isStale(job({ first_taken_at: iso(NOW - 29 * H) }), NOW) && !isStale(job({ seq: 2 }), NOW), "once taken: never");
ok(!isStale(job({ status: "taken" }), NOW) && !isStale(job({ status: "running" }), NOW), "taken or running: never");
ok(!isStale(job({ confirmed_at: iso(NOW - 2 * H) }), NOW), "Post now 2 hours ago: the wait starts again");
ok(istWhen(Date.parse("2026-12-09T14:30:00Z")) === "09-Dec-2026 20:00 IST", "the time in India's words: " + istWhen(Date.parse("2026-12-09T14:30:00Z")));

// ---- 1-3. a sweep
seq = 0;
const A1 = job({ n: 3 }), A2 = job({ created_at: iso(NOW - 10 * 24 * H), updated_at: iso(NOW - 10 * 24 * H), n: 2 }), A3 = job({ client_id: "c-other", device_id: null, created_at: iso(NOW - 8 * H), updated_at: iso(NOW - 8 * H) });
const FRESH = job({ created_at: iso(NOW - 2 * H), updated_at: iso(NOW - 2 * H) });
const TAKEN = job({ status: "taken", taken_by: "go-abc123", taken_at: iso(NOW - 20 * H), first_taken_at: iso(NOW - 20 * H) });
const RUN = job({ status: "running", taken_by: "go-abc123", taken_at: iso(NOW - 20 * H), first_taken_at: iso(NOW - 20 * H), seq: 1 });
const BACK = job({ taken_by: "go-abc123", first_taken_at: iso(NOW - 20 * H), message: "No word from the FinCom Bridge on this posting for 2 hours" });   // put back for the same bridge
const ONCE = job({ first_taken_at: iso(NOW - 20 * H), message: "Retry: waiting for the Tally computer" });                                          // a Retry after a take
const STOP = job({ stop_reason: "Stopped by a person." }), HELD = job({ checking: true }), STARTED = job({ message: "Started on the Tally computer; ..." });
const DONE = job({ status: "done" }), FAILED_BEFORE = job({ status: "failed", message: "Tally refused it." });
const s1 = stand([A1, A2, A3, FRESH, TAKEN, RUN, BACK, ONCE, STOP, HELD, STARTED, DONE, FAILED_BEFORE]);
const r1 = await sweep({ rest: s1.rest, now: NOW });
ok(r1.ok && r1.failed === 3 && r1.notices === 2, "three postings failed, two bell lines: " + JSON.stringify(r1));
ok([A1, A2, A3].every((j) => st(s1.db, j.id).status === "failed" && st(s1.db, j.id).message === JOB_WORDS), "each says: " + JOB_WORDS);
ok([A1, A2, A3].every((j) => st(s1.db, j.id).updated_at === iso(NOW)), "updated now (the page reads it as new)");
ok(st(s1.db, FRESH.id).status === "waiting" && st(s1.db, FRESH.id).message === "", "under 6 hours: still waiting, untouched");
for (const [w, j] of [["taken", TAKEN], ["running", RUN], ["put back for the same bridge", BACK], ["retried after a take", ONCE], ["stopped", STOP], ["held for checking", HELD], ["a held posting's words", STARTED], ["done", DONE], ["failed before", FAILED_BEFORE]])
  ok(JSON.stringify(st(s1.db, j.id)) === JSON.stringify(j), w + ": not touched");
const L1 = s1.db.alerts.find((a) => a.client_id === "c-sample"), L2 = s1.db.alerts.find((a) => a.client_id === "c-other");
ok(s1.db.alerts.length === 2 && L1 && L2, "one line per client, not per posting");
ok(L1.words === "5 entries for Sample Traders were not posted: Tally could not be reached since 01-Dec-2026 12:00 IST. Send them again on Post to Tally once FinCom Bridge is on and the company is open in Tally.", "the line: " + (L1 && L1.words));
ok(L2.words === "1 entry for Other Sample Co was not posted: Tally could not be reached since 11-Dec-2026 04:00 IST. Send it again on Post to Tally once FinCom Bridge is on and the company is open in Tally.", "one entry, no bridge known (since its wait): " + (L2 && L2.words));
ok(L1.kind === "summary" && L1.firm_id === F1 && L1.book_id === null && L1.day === "2026-12-11" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(L1.device_id), "the bell's own row (kind summary, India's day, a key of its own)");
ok(JSON.stringify(L1.data.jobs) === JSON.stringify([A1.id, A2.id].sort()) && L1.data.what === "post_bridge_off" && L1.data.n === 5, "the line names its postings");
ok(!/\\|DESKTOP-|go-abc/i.test(s1.db.alerts.map((a) => a.words).join(" ")), "no computer, login or bridge id in the words");

// ---- 4. twice
const before = JSON.stringify(s1.db.jobs), c0 = s1.db.calls.length, r2 = await sweep({ rest: s1.rest, now: NOW + 60000 });
ok(r2.failed === 0 && r2.notices === 0 && JSON.stringify(s1.db.jobs) === before && s1.db.alerts.length === 2, "the second run changes nothing: " + JSON.stringify(r2));
ok(!s1.db.calls.slice(c0).some((c) => /PATCH|POST/.test(c)), "and writes nothing (" + s1.db.calls.slice(c0).join(", ") + ")");

// ---- 5. a bridge takes one between the read and the update: it wins
seq = 100;
const B1 = job({}), B2 = job({});
const s3 = stand([B1, B2], { afterRead: (db) => Object.assign(db.jobs.find((j) => j.id === B1.id), { status: "taken", taken_by: "go-abc123", taken_at: iso(NOW), first_taken_at: iso(NOW) }) });
const r3 = await sweep({ rest: s3.rest, now: NOW });
ok(r3.failed === 1 && st(s3.db, B1.id).status === "taken" && st(s3.db, B2.id).status === "failed", "the bridge's take wins; the other is failed");
ok(s3.db.alerts.length === 1 && s3.db.alerts[0].words.startsWith("1 entry for Sample Traders"), "the line counts only what was failed");

// ---- 6. a Retry or Post now between the read and the update
seq = 200;
const C1 = job({}), C2 = job({});
const s4 = stand([C1, C2], { afterRead: (db) => { Object.assign(db.jobs.find((j) => j.id === C1.id), { updated_at: iso(NOW), attempts: 1, message: "Retry: waiting for the Tally computer" }); Object.assign(db.jobs.find((j) => j.id === C2.id), { confirmed_at: iso(NOW) }); } });
const r4 = await sweep({ rest: s4.rest, now: NOW });
ok(r4.failed === 0 && st(s4.db, C1.id).status === "waiting" && st(s4.db, C2.id).status === "waiting" && !s4.db.alerts.length, "a person's Retry or Post now since the read: left waiting, no line");

// ---- 7. no confirmed_at in this cloud
seq = 300;
const E1 = job({});
const s5 = stand([E1], { noConfirmed: true });
const r5 = await sweep({ rest: s5.rest, now: NOW });
ok(r5.failed === 1 && st(s5.db, E1.id).status === "failed", "a cloud without migration 228: the same");

// ---- 8. one client's night run
seq = 400;
const G1 = job({}), G2 = job({ client_id: "c-other" }), G3 = job({ firm_id: F2 });
const s6 = stand([G1, G2, G3]);
const r6 = await sweep({ rest: s6.rest, now: NOW, scope: { firm: F1, client: "c-sample" } });
ok(r6.failed === 1 && st(s6.db, G1.id).status === "failed" && st(s6.db, G2.id).status === "waiting" && st(s6.db, G3.id).status === "waiting", "only that client's postings");

// ---- the words, by themselves
const g = noticesOf([job({ n: 1, created_at: iso(NOW - 7 * H), updated_at: iso(NOW - 7 * H) })], {})[0];
ok(noticeWords(g, "") .startsWith("1 entry for this client was not posted: Tally could not be reached since "), "no name read: \"this client\"");

// ---- 9. the real reason (TALLY-01)
const L = (guid, paused) => ({ [F1 + "|c-sample"]: { guid, paused } });
const DV = (at, open) => [{ id: D1, firm_id: F1, at: iso(at), open }];
const CO = "Sample Traders Pvt Ltd";
let k9 = 0;
const w9 = async (links, devices, jo = {}) => { seq = 900 + 10 * (++k9); const j = job(jo); const s9 = stand([j], { links, devices }); const r = await sweep({ rest: s9.rest, now: NOW }); return { r, j: st(s9.db, j.id), a: s9.db.alerts[0], calls: s9.db.calls }; };
let x9 = await w9(L(null, false), DV(NOW - 60000, [CO]));
ok(x9.j.status === "failed" && /^Posting into Tally is not allowed for this posting now: the company isn't linked to a Tally company yet: an owner must choose it on the Tally page\./.test(x9.j.message), "no GUID: an owner must choose it: " + x9.j.message);
ok(/the company isn't linked to a Tally company yet: an owner must choose it on the Tally page/.test(x9.a.words) && !/could not be reached/.test(x9.a.words), "the bell says the same: " + x9.a.words);
x9 = await w9(L("guid-1", true), DV(NOW - 60000, [CO]));
ok(/^Posting into Tally is not allowed for this posting now: posting into Sample Traders Pvt Ltd is paused on the Tally page/.test(x9.j.message), "paused: " + x9.j.message);
x9 = await w9(L("guid-1", false), DV(NOW - 60000, ["Another Co"]));
ok(/^Not posted: for over 6 hours the company Sample Traders Pvt Ltd was not open in Tally/.test(x9.j.message), "not open: " + x9.j.message);
ok(/Sample Traders Pvt Ltd was not open in Tally/.test(x9.a.words), "the bell: " + x9.a.words);
x9 = await w9(L("guid-1", false), [{ id: D1, firm_id: F1, at: iso(NOW - 60000), cos: [{ name: "  sample traders pvt ltd ", open: false }] }]);
ok(/was not open in Tally/.test(x9.j.message), "a company the beat lists closed: not open");
x9 = await w9(L("guid-1", false), DV(NOW - 3 * H, [CO]));
ok(/^Not posted: for over 6 hours the Tally computer was off \(FinCom Bridge off, last heard 11-Dec-2026 09:00 IST\)/.test(x9.j.message), "the computer off: " + x9.j.message);
ok(!/DESKTOP|dddddddd/i.test(x9.j.message + x9.a.words), "no computer named");
x9 = await w9(L("guid-1", false), DV(NOW - 60000, [CO]));
ok(x9.j.message === JOB_WORDS, "on, open and linked: the old words");
x9 = await w9(null, null);
ok(x9.j.message === JOB_WORDS, "the facts not readable: the old words");
x9 = await w9(L("guid-1", false), [{ id: D1, firm_id: F1, at: iso(NOW - 3 * H), open: [] }, { id: "dddddddd-0000-4000-8000-000000000002", firm_id: F1, at: iso(NOW - 60000), open: [] }], { device_id: null });
ok(/was not open in Tally/.test(x9.j.message), "queued for any computer: one is on, the company open on none: not open");
ok(!x9.calls.some((c) => /rpc\/tally_post_enqueue|POST \/rest\/v1\/tally_post_jobs/.test(c)), "nothing sent again");
// (next-fix-tally-1228) the computer is on with a company of that name open, but its GUID is not the linked one (two
// companies of one name, as C&I's on 23-Dec-2026): the bridge never takes it (tally_post_linked_ok goes by the GUID).
// Said so, never "Tally could not be reached"; a beat without GUIDs, or the linked GUID open: as before
x9 = await w9(L("guid-1", false), [{ id: D1, firm_id: F1, at: iso(NOW - 60000), cos: [{ name: CO.toUpperCase(), guid: "guid-2", open: true }] }]);
ok(/^Not posted: for over 6 hours the company Sample Traders Pvt Ltd open in Tally was not the one linked to this client/.test(x9.j.message) && !/could not be reached/.test(x9.a.words), "another company of the same name open: said so: " + x9.j.message);
ok(/not the one linked/.test(x9.a.words), "the bell: " + x9.a.words);
x9 = await w9(L("guid-1", false), [{ id: D1, firm_id: F1, at: iso(NOW - 60000), cos: [{ name: CO, guid: "GUID-1", open: true }, { name: CO, guid: "guid-2", open: true }] }]);
ok(x9.j.message === JOB_WORDS, "the linked one open too: the old words");
x9 = await w9(L("guid-1", false), [{ id: D1, firm_id: F1, at: iso(NOW - 60000), cos: [{ name: CO, open: true }] }]);
ok(x9.j.message === JOB_WORDS, "a beat without GUIDs: the old words");
ok(causeOf({ company: CO, guid: null, paused: true, devs: [] }, NOW).code === "nolink" && causeOf({ company: CO, guid: "g", paused: true, devs: [] }, NOW).code === "paused" && causeOf({ company: CO, guid: "g", paused: false, devs: [] }, NOW).code === "off", "the order: link, pause, computer");

// ---- 10. a posting once taken and stuck (TALLY-04)
seq = 1000;
const D = 24 * H, taken = (o) => job(Object.assign({ n: 4, done: 4, created_at: iso(NOW - 30 * D), updated_at: iso(NOW - 60000), taken_by: "go-abc123", taken_at: null, first_taken_at: iso(NOW - 30 * D), seq: 9, row_version: 3, attempts: 1, resend_only: null }, o));
const K1 = taken({}), K2 = taken({ n: 3, done: 3, resend_only: ["e-2"] }), K3 = taken({ created_at: iso(NOW - 3 * D), first_taken_at: iso(NOW - 3 * D) }), K4 = taken({}), K5 = taken({}), K6 = taken({}), K7 = taken({ stop_reason: "Stopped." }), K8 = taken({ confirmed_at: iso(NOW - 2 * D) });
const ids = (j, k, o = {}) => Array.from({ length: k }, (_, i) => Object.assign({ fincom_id: j.id.slice(-4) + "-" + i, accepted_at: iso(NOW - 30 * D), released_at: null }, o.at && o.at(i)));
const reg = (j, nIn, nQ) => ids(j, nIn + nQ).map((r, i) => ({ fincom_id: r.fincom_id, state: i < nIn ? "in_tally" : "queued" }));
const s10 = stand([K1, K2, K3, K4, K5, K6, K7, K8], { links: { [F1 + "|c-sample"]: { guid: "g", paused: false } }, devices: DV(NOW - 60000, []),
  ids: { [K1.id]: ids(K1, 4), [K2.id]: ids(K2, 3, { at: (i) => i === 2 ? { released_at: iso(NOW - 26 * D) } : {} }), [K3.id]: ids(K3, 4), [K4.id]: ids(K4, 4, { at: (i) => i > 1 ? { accepted_at: null } : {} }), [K5.id]: ids(K5, 4), [K6.id]: ids(K6, 4), [K8.id]: ids(K8, 4) },
  register: { [K1.id]: reg(K1, 4, 0), [K2.id]: reg(K2, 2, 1), [K3.id]: reg(K3, 1, 3), [K4.id]: reg(K4, 2, 2), [K5.id]: reg(K5, 3, 0), [K6.id]: reg(K6, 1, 3), [K8.id]: reg(K8, 1, 3) },
  checks: { [K6.id]: [{ id: 1 }] } });
const r10 = await sweep({ rest: s10.rest, now: NOW });
ok(st(s10.db, K1.id).status === "done" && st(s10.db, K1.id).checking === false && /^Settled on 11-Dec-2026 12:00 IST: all 4 entries are in Tally/.test(st(s10.db, K1.id).message), "every entry in Tally by the register: done: " + st(s10.db, K1.id).message);
ok(st(s10.db, K2.id).status === "failed" && /2 of 3 entries are in Tally; the other 1 was not finished: the company Sample Traders Pvt Ltd was not open in Tally/.test(st(s10.db, K2.id).message), "done = n but one released to go again: failed with the reason: " + st(s10.db, K2.id).message);
ok(/Look in Tally before you send/.test(st(s10.db, K2.id).message) && /nothing happened since 15-Nov-2026/.test(st(s10.db, K2.id).message), "says to look in Tally first, and since when (its last release)");
ok(st(s10.db, K3.id).status === "waiting", "quiet 3 days: left waiting");
ok(st(s10.db, K4.id).status === "failed" && /2 of 4 entries are in Tally; the other 2 were not finished/.test(st(s10.db, K4.id).message), "part-way for a month: failed: " + st(s10.db, K4.id).message);
ok(st(s10.db, K5.id).status === "failed", "the register short of the posting's ids: never done");
ok(st(s10.db, K6.id).status === "waiting", "an entry being checked: left to the checks");
ok(st(s10.db, K7.id).status === "waiting" && st(s10.db, K8.id).status === "waiting", "stopped, or a person's Post now 2 days ago: left");
// (the register's own judge, tally_post_register_apply, is called: it reads the evidence; no row is written here)
// an allowlist: every write is one of these, and every job PATCH only fails or settles
const WRITES10 = ["PATCH /rest/v1/tally_post_jobs", "POST /rest/v1/tally_alerts", "POST /rest/v1/rpc/tally_post_link_guid", "POST /rest/v1/rpc/tally_post_link_paused", "POST /rest/v1/rpc/tally_post_register_apply"];
const odd10 = s10.db.calls.filter((c) => !c.startsWith("GET ") && !WRITES10.includes(c));
ok(odd10.length === 0 && s10.db.patches.length > 0 && s10.db.patches.every((b) => b.status === "failed" || b.status === "done"), "no entry marked posted, nothing sent again: only allowed writes (" + JSON.stringify(odd10) + "), every PATCH failed or done (" + JSON.stringify(s10.db.patches.map((b) => b.status)) + ")");
ok(r10.settled === 1 && r10.stuck === 3, "the answer counts them: " + JSON.stringify(r10));
ok(isQuiet(K3, [], NOW) === false && isQuiet(K4, [], NOW) === true && STUCK_MS === 7 * D, "the 7-day rule");
const before10 = JSON.stringify(s10.db.jobs); await sweep({ rest: s10.rest, now: NOW + 60000 });
ok(JSON.stringify(s10.db.jobs) === before10, "twice: nothing more");
// a bridge takes it between the read and the write (its row_version moves): left
seq = 1100;
const K9 = taken({});
const s11 = stand([K9], { links: { [F1 + "|c-sample"]: { guid: "g", paused: false } }, devices: DV(NOW - 60000, []), ids: { [K9.id]: ids(K9, 4) }, register: { [K9.id]: reg(K9, 1, 3) },
  afterRead: (db) => Object.assign(db.jobs.find((j) => j.id === K9.id), { row_version: 4, status: "taken" }) });
await sweep({ rest: s11.rest, now: NOW });
ok(st(s11.db, K9.id).status === "taken", "taken meanwhile: the bridge wins");


// ---- 11 (review of 5ae77d64f, 1): a posting larger than PostgREST's 1000 rows: all its ids and register lines read (paged),
// never "done" on a cut read
seq = 1200;
const K10 = taken({ n: 1500, done: 1500 });
const big = Array.from({ length: 1500 }, (_, i) => ({ fincom_id: "big-" + String(i).padStart(4, "0"), accepted_at: iso(NOW - 30 * D), released_at: null }));
const s12 = stand([K10], { links: { [F1 + "|c-sample"]: { guid: "g", paused: false } }, devices: DV(NOW - 60000, []), ids: { [K10.id]: big },
  register: { [K10.id]: big.map((r, i) => ({ fincom_id: r.fincom_id, state: i < 1000 ? "in_tally" : "queued" })) } });
await sweep({ rest: s12.rest, now: NOW });
ok(st(s12.db, K10.id).status !== "done", "1,500 entries, 1,000 in Tally: never marked done on a read cut at 1,000 (" + st(s12.db, K10.id).status + ")");
ok(st(s12.db, K10.id).status === "failed" && /1000 of 1500 entries are in Tally; the other 500 were not finished/.test(st(s12.db, K10.id).message), "every row read: 1000 of 1500 in Tally, failed with the reason: " + st(s12.db, K10.id).message);

// ---- 12 (review of 5ae77d64f, 3): the register judged in the same step as the fail, so a Retry right after is refused
seq = 1300;
const K11 = taken({});
const reg11 = reg(K11, 2, 2);
const s13 = stand([K11], { links: { [F1 + "|c-sample"]: { guid: "g", paused: false } }, devices: DV(NOW - 60000, []), ids: { [K11.id]: ids(K11, 4) }, register: { [K11.id]: reg11 } });
await sweep({ rest: s13.rest, now: NOW });
const at = s13.db.calls.indexOf("PATCH /rest/v1/tally_post_jobs"), ap = s13.db.calls.indexOf("POST /rest/v1/rpc/tally_post_register_apply");
ok(st(s13.db, K11.id).status === "failed" && ap > at && at >= 0 && JSON.stringify(s13.db.applied) === JSON.stringify([[K11.id, "failed"]]), "the register judged right after the fail, before the sweep returns (" + JSON.stringify(s13.db.applied) + ")");
// the retry guard (tally_post_register_retry_guard): back to waiting refused while a line needs review
const retry = (r) => { const w = r.filter((x) => x.state === "needs_review").map((x) => x.fincom_id); return w.length ? "Not sent again: " + w.join(", ") : "queued again"; };
ok(retry(reg11).startsWith("Not sent again: ") && reg11.filter((x) => x.state === "in_tally").length === 2 && reg11.filter((x) => x.state === "queued").length === 0, "right after the fail: a Retry or Post of its lines is refused (" + retry(reg11) + ")");
// settled done: judged too
seq = 1400;
const K12 = taken({});
const s14 = stand([K12], { links: { [F1 + "|c-sample"]: { guid: "g", paused: false } }, devices: DV(NOW - 60000, []), ids: { [K12.id]: ids(K12, 4) }, register: { [K12.id]: reg(K12, 4, 0) } });
await sweep({ rest: s14.rest, now: NOW });
ok(st(s14.db, K12.id).status === "done" && JSON.stringify(s14.db.applied) === JSON.stringify([[K12.id, "done"]]), "settled done: the register judged in the same step");

// ---- 13 (next-fix-tally-1228): a posting held for an Admin (migration 289: its maker lost the client) waits for an
// Admin's Send or Cancel. The sweep never fails it as "Tally could not be reached" (its hold words and the Admin's Send,
// which needs it waiting, would be lost); not before its read, not between the read and the write; a cloud without 289: as before
seq = 1500;
const HOLD = "Held for an Admin: Sample Staff no longer has this client. Nothing of it was sent to Tally. An Admin can Send it on or Cancel it.";
const H1 = job({ access_held_at: iso(NOW - 29 * H), message: HOLD }), H2 = job({}), H3 = taken({ access_held_at: iso(NOW - 20 * D), message: HOLD }), H4 = taken({});
const s15 = stand([H1, H2, H3, H4], { links: { [F1 + "|c-sample"]: { guid: "g", paused: false } }, devices: DV(NOW - 60000, []), ids: { [H3.id]: ids(H3, 4), [H4.id]: ids(H4, 4) }, register: { [H3.id]: reg(H3, 1, 3), [H4.id]: reg(H4, 1, 3) },
  afterRead: (db) => { const h = db.jobs.find((j) => j.id === H2.id); if (!h.access_held_at) Object.assign(h, { access_held_at: iso(NOW), message: HOLD }); } });
const r15 = await sweep({ rest: s15.rest, now: NOW });
ok(st(s15.db, H1.id).status === "waiting" && st(s15.db, H1.id).message === HOLD, "held for an Admin, never taken: left waiting with its hold words (" + st(s15.db, H1.id).status + ": " + st(s15.db, H1.id).message.slice(0, 60) + ")");
ok(st(s15.db, H2.id).status === "waiting" && st(s15.db, H2.id).message === HOLD, "held between the read and the write: left waiting (" + st(s15.db, H2.id).status + ")");
ok(st(s15.db, H3.id).status === "waiting" && st(s15.db, H3.id).message === HOLD, "held after a take, quiet 30 days: left for the Admin (" + st(s15.db, H3.id).status + ")");
ok(st(s15.db, H4.id).status === "failed", "the same, not held: failed as before");
ok(!s15.db.alerts.some((a) => (a.data.jobs || []).some((x) => x === H1.id || x === H2.id || x === H3.id)), "no bell line names a held posting");
seq = 1600;
const H5 = job({}), H6 = taken({});
const s16 = stand([H5, H6], { noHeld: true, links: { [F1 + "|c-sample"]: { guid: "g", paused: false } }, devices: DV(NOW - 60000, []), ids: { [H6.id]: ids(H6, 4) }, register: { [H6.id]: reg(H6, 1, 3) } });
const r16 = await sweep({ rest: s16.rest, now: NOW });
ok(st(s16.db, H5.id).status === "failed" && st(s16.db, H6.id).status === "failed" && r16.failed === 1 && r16.stuck === 1, "a cloud without migration 289: the same as before (" + JSON.stringify(r16) + ")");
console.log(fails ? fails + " of " + n + " FAILED" : "all " + n + " passed");
process.exit(fails ? 1 : 0);
