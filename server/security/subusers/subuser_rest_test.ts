// Sub-users: the REST test of PLAN §6.2, run against STAGING with real sign-in tokens once migrations 286-289 are applied
// and the phase-2 functions are deployed. It reads its setup from the environment and SKIPS when any of it is missing.
//
//   SUBUSER_URL         the project's URL (https://<ref>.supabase.co)
//   SUBUSER_ANON_KEY    its public (anon) key
//   SUBUSER_JWT         a sub-user S's access token (two-step sign-in done: aal2), S given client C1 only
//   SUBUSER_ADMIN_JWT   the same firm's Admin A's access token (aal2)
//   SUBUSER_FIRM        the made-up test firm's id
//   SUBUSER_C1 / SUBUSER_C2         client ids: C1 given to S, C2 not
//   SUBUSER_C1_BOOK / SUBUSER_C2_BOOK   a Tally book of each (tally_books.book_id)
//   SUBUSER_C1_GSTIN / SUBUSER_C2_GSTIN the clients' GSTINs (clients.gstin)
//
//   deno test --no-check -A server/security/subusers/subuser_rest_test.ts
//
// Use a made-up firm seeded for the test only. Every call that could write is one the guards refuse first (the guard is
// the first line), and each carries an empty or invalid payload, so a missing guard fails the test with a 4xx of its own
// rather than doing work. Two writes are tried as S on C2 (POST records, rpc tally_post_enqueue): if either is ever
// ACCEPTED the test fails and names the row to delete (records kind 'subuser-rest-test').
// Not covered here: Realtime (a subscription is a WebSocket; check by hand that S sees no C2 change on `records`).
type Row = Record<string, any>;
const E = (k: string) => Deno.env.get(k) || "";
const C = {
  url: E("SUBUSER_URL").replace(/\/+$/, ""), anon: E("SUBUSER_ANON_KEY"), sub: E("SUBUSER_JWT"), adm: E("SUBUSER_ADMIN_JWT"), firm: E("SUBUSER_FIRM"),
  c1: E("SUBUSER_C1"), c2: E("SUBUSER_C2"), b1: E("SUBUSER_C1_BOOK"), b2: E("SUBUSER_C2_BOOK"), g1: E("SUBUSER_C1_GSTIN"), g2: E("SUBUSER_C2_GSTIN"),
};
const missing = Object.entries(C).filter(([, v]) => !v).map(([k]) => k);
const ignore = missing.length > 0;
if (ignore) console.log("subuser_rest_test: skipped, not set: " + missing.join(", "));

function assert(c: unknown, w: string): asserts c { if (!c) throw new Error(w); }
const enc = encodeURIComponent;
async function req(path: string, jwt: string, init: RequestInit = {}) {
  const r = await fetch(C.url + path, { ...init, headers: { apikey: C.anon, Authorization: "Bearer " + jwt, "Content-Type": "application/json", ...(init.headers || {}) } });
  const t = await r.text();
  let j: any = null; try { j = t ? JSON.parse(t) : null; } catch { j = t; }
  return { status: r.status, j };
}
const rows = async (path: string, jwt: string) => { const r = await req("/rest/v1/" + path, jwt); assert(r.status === 200 && Array.isArray(r.j), path + ": " + r.status + " " + JSON.stringify(r.j).slice(0, 200)); return r.j as Row[]; };
const rpc = (fn: string, args: Row, jwt: string) => req("/rest/v1/rpc/" + fn, jwt, { method: "POST", body: JSON.stringify(args) });
const refused = (r: { status: number; j: any }, w: string) =>
  assert(r.status === 403 && /not_your_client/.test(JSON.stringify(r.j)), w + ": want 403 not_your_client, got " + r.status + " " + JSON.stringify(r.j).slice(0, 300));
const notRefused = (r: { status: number; j: any }, w: string) =>
  assert(!/not_your_client/.test(JSON.stringify(r.j)) && r.status !== 401, w + ": refused as not_your_client (" + r.status + " " + JSON.stringify(r.j).slice(0, 300) + ")");

// each edge function with a client of the test (read-only or empty requests: the gate comes before any work). The fourth
// item: false for the two that could make something once let through (payroll_now's entry, a Zoho posting job): they are
// only tried where they must be refused
const fnCalls = (c: string, book: string, gstin: string): [string, string, RequestInit, boolean?][] => [
  ["fincom-assistant", "", { body: JSON.stringify({ action: "ledger_guess", client_id: c, ledgers: [], parties: [] }) }],
  ["gst-run", "", { body: JSON.stringify({ action: "month", client_id: c, reg: gstin.slice(0, 2), ym: "202610" }) }],
  ["gst-2b-match", "", { body: JSON.stringify({ action: "latest", client_id: c, gstin, fy: "2026-27" }) }],
  ["tds-challan-match", "", { body: JSON.stringify({ action: "suggest", client_id: c, form: "26Q", fy: "2026-27", q: "Q1", ai: false, rows: [], challans: [] }) }],
  ["mis-run", "", { body: JSON.stringify({ action: "now", client: c, from: "20260401", to: "20260930" }) }],
  ["assistant-night", "", { body: JSON.stringify({ action: "payroll_now", client_id: c, ym: "202001" }) }, false],
  ["assistant-send", "", { body: JSON.stringify({ client_id: c, ask_ids: ["00000000-0000-4000-8000-000000000000"] }) }],
  ["fincom-call", "", { body: JSON.stringify({ action: "history", client_id: c }) }],
  ["zoho-books", "", { body: JSON.stringify({ kind: "post", client: c, entries: [] }) }, false],
  ["tally-ingest", "", { body: JSON.stringify({ kind: "month_days", book, month: "202610" }) }],
  ["gst-taxpro", "", { body: JSON.stringify({ action: "return", gstin, form: "R1", period: "092026" }) }],
  ["fincom-transcribe", "?lang=en&secs=1&client=" + enc(c), { body: new Uint8Array([26, 69, 223, 163]), headers: { "Content-Type": "audio/webm" } }],
];
const callFn = (name: string, q: string, init: RequestInit, jwt: string) => req("/functions/v1/" + name + q, jwt, { method: "POST", ...init });

Deno.test({ name: "S reads nothing of C2 through REST: records, tally_vouchers, clients", ignore }, async () => {
  assert((await rows("records?select=id&client_id=eq." + enc(C.c2) + "&limit=5", C.sub)).length === 0, "records of C2");
  assert((await rows("tally_vouchers?select=guid&book_id=eq." + enc(C.b2) + "&limit=5", C.sub)).length === 0, "tally_vouchers of C2's book");
  assert((await rows("clients?select=id&id=eq." + enc(C.c2), C.sub)).length === 0, "the client C2 itself");
});

Deno.test({ name: "S's RPCs and writes on C2 are refused (42501 not_your_client)", ignore }, async () => {
  refused(await rpc("tally_ledger", { p_client: C.c2, p_ledger: "Cash", p_from: "2026-04-01", p_to: "2026-09-30" }, C.sub), "rpc tally_ledger");
  refused(await rpc("tally_post_enqueue", { p_id: crypto.randomUUID(), p_client: C.c2, p_payload: {} }, C.sub), "rpc tally_post_enqueue");
  const id = "subuser-rest-test-" + Date.now();
  const w = await req("/rest/v1/records", C.sub, { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ firm_id: C.firm, client_id: C.c2, kind: "subuser-rest-test", id, data: {} }) });
  assert(w.status === 403 || w.status === 401, "POST records for C2: want 403 (row level security), got " + w.status + (w.status < 300 ? ". A ROW WAS WRITTEN: delete records kind 'subuser-rest-test' id " + id : " " + JSON.stringify(w.j).slice(0, 200)));
  const s = await fetch(C.url + "/storage/v1/object/authenticated/client-docs/" + C.firm + "/" + enc(C.c2) + "/x.pdf", { headers: { apikey: C.anon, Authorization: "Bearer " + C.sub } });
  await s.body?.cancel();
  assert([400, 403, 404].includes(s.status), "storage client-docs of C2: want 400/403/404, got " + s.status);
});

Deno.test({ name: "every edge function refuses S on C2 with 403 not_your_client", ignore }, async () => {
  const bad: string[] = [];
  for (const [name, q, init] of fnCalls(C.c2, C.b2, C.g2)) {
    const r = await callFn(name, q, init, C.sub);
    if (!(r.status === 403 && r.j && r.j.reason === "not_your_client")) bad.push(name + " " + r.status + " " + JSON.stringify(r.j).slice(0, 160));
  }
  assert(!bad.length, "not refused:\n" + bad.join("\n"));
});

Deno.test({ name: "the same for C1 is not refused for S; A is refused for neither client", ignore }, async () => {
  assert((await rows("clients?select=id&id=eq." + enc(C.c1), C.sub)).length === 1, "S sees C1");
  notRefused(await rpc("tally_ledger", { p_client: C.c1, p_ledger: "Cash", p_from: "2026-04-01", p_to: "2026-09-30" }, C.sub), "S rpc tally_ledger C1");
  for (const [jwt, who, cs] of [[C.sub, "S", [[C.c1, C.b1, C.g1]]], [C.adm, "A", [[C.c1, C.b1, C.g1], [C.c2, C.b2, C.g2]]]] as [string, string, string[][]][]) {
    for (const [c, b, g] of cs) for (const [name, q, init, safe] of fnCalls(c, b, g)) if (safe !== false) notRefused(await callFn(name, q, init, jwt), who + " " + name + " " + c);
  }
  assert((await rows("clients?select=id&id=eq." + enc(C.c2), C.adm)).length === 1, "A sees C2");
});
