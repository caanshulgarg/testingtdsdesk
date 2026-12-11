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
import { sweep, isStale, noticesOf, noticeWords, JOB_WORDS, istWhen } from "../server/assistant-night/postsweep.js";

let fails = 0, n = 0;
const ok = (c, w) => { n++; console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const NOW = Date.parse("2026-12-11T06:30:00Z");                // 12:00 IST
const H = 3600000, iso = (ms) => new Date(ms).toISOString();
const F1 = "11111111-1111-4111-8111-111111111111", F2 = "22222222-2222-4222-8222-222222222222";
const D1 = "dddddddd-0000-4000-8000-000000000001";
let seq = 0;
const job = (o) => Object.assign({ id: "00000000-0000-4000-8000-" + String(++seq).padStart(12, "0"), firm_id: F1, client_id: "c-sample", company: "Sample Traders Pvt Ltd", device_id: D1, status: "waiting", n: 1, done: 0,
  created_at: iso(NOW - 30 * H), updated_at: iso(NOW - 30 * H), taken_by: null, taken_at: null, first_taken_at: null, seq: null, stop_reason: null, checking: false, message: "", confirmed_at: null }, o);

// ---- the stand: PostgREST's filters, as the sweep writes them, judged on each row
function stand(rows, o = {}) {
  const db = { jobs: rows.map((r) => Object.assign({}, r)), alerts: [], calls: [], beats: o.beats || { [D1]: iso(NOW - 40 * H) }, clients: o.clients || { [F1 + "|c-sample"]: "Sample Traders", [F1 + "|c-other"]: "Other Sample Co", [F2 + "|c-sample"]: "Second Firm Client" } };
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
    if (p === "/rest/v1/tally_post_jobs" && m === "GET") {
      if (o.noConfirmed && /confirmed_at/.test(q.get("select"))) throw Object.assign(new Error("column tally_post_jobs.confirmed_at does not exist"), { status: 400 });
      const out = db.jobs.filter((r) => match(r, q)).sort((a, b) => a.created_at.localeCompare(b.created_at)).map((r) => Object.assign({}, r));
      if (o.noConfirmed) out.forEach((r) => delete r.confirmed_at);
      if (o.afterRead) o.afterRead(db);        // (a bridge, or a person, acts between the read and the update)
      return out;
    }
    if (p === "/rest/v1/tally_post_jobs" && m === "PATCH") {
      const b = JSON.parse(init.body), hit = db.jobs.filter((r) => match(r, q));
      hit.forEach((r) => Object.assign(r, b));
      return hit.map((r) => ({ id: r.id }));
    }
    if (p === "/rest/v1/tally_devices") return Object.entries(db.beats).map(([id, at]) => ({ id, at }));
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

console.log(fails ? fails + " of " + n + " FAILED" : "all " + n + " passed");
process.exit(fails ? 1 : 0);
