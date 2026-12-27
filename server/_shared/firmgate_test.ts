// deno test server/_shared/firmgate_test.ts (tests/run_firmgate.py): the console's switches at a function's door
import { billingWords, companyOffWords, firmGate, pausedWords, viaClient, viaRest } from "./firmgate.ts";

const assert = (c: unknown, w: string) => { if (!c) throw new Error(w); };
const eq = (a: unknown, b: unknown, w: string) => assert(JSON.stringify(a) === JSON.stringify(b), w + ": got " + JSON.stringify(a) + ", expected " + JSON.stringify(b));
const F = "11111111-1111-4111-8111-111111111111";

// a PostgREST stand: the tables as rows; a missing column answered as PostgREST does (400, 42703)
function rest(tables: Record<string, any[]> | null, seen: string[] = []) {
  return async (path: string, token: string) => {
    seen.push(token + " " + path);
    if (!tables) throw Object.assign(new Error("column firms.status does not exist"), { status: 400, code: "42703" });
    const u = new URL("http://x" + path), t = u.pathname.replace("/rest/v1/", "");
    return (tables[t] || []).filter((r) => [...u.searchParams].every(([k, v]) => k === "select" || k === "limit" || String(r[k]) === v.replace(/^eq\./, "")));
  };
}

Deno.test("an active firm and company: go ahead", async () => {
  const seen: string[] = [];
  const r = viaRest(rest({ firms: [{ id: F, status: "active" }], clients: [{ firm_id: F, id: "c1", status: "active" }] }, seen), "svc");
  eq(await firmGate(r, F, "c1"), null, "active");
  assert(seen.every((s) => s.startsWith("svc ")), "read with the service role");
  assert(seen.some((s) => s.includes("/rest/v1/firms?select=status,status_reason&id=eq." + F)), "the firm's row by id: " + seen);
});

Deno.test("a paused firm: refused with the app's words and the reason", async () => {
  for (const status of ["suspended", "closed"]) {
    const g = await firmGate(viaRest(rest({ firms: [{ id: F, status, status_reason: "unpaid" }] }), "svc"), F);
    eq(g && [g.status, g.reason], [403, "firm_paused"], status);
    eq(g && g.error, "Your firm's FinCom account is paused: unpaid. You can still view your work. Contact FinCom.", "words");
  }
  eq(pausedWords(null), "Your firm's FinCom account is paused. You can still view your work. Contact FinCom.", "no reason given");
});

Deno.test("a switched-off company: refused; the firm itself active", async () => {
  const r = viaRest(rest({ firms: [{ id: F, status: "active" }], clients: [{ firm_id: F, id: "c1", name: "Acme Ltd", status: "deactivated", status_reason: "closed down" }, { firm_id: F, id: "c2", status: "active" }] }), "svc");
  const g = await firmGate(r, F, "c1");
  eq(g && g.reason, "company_off", "c1 off");
  eq(g && g.error, companyOffWords("Acme Ltd", "closed down"), "words");
  eq(await firmGate(r, F, "c2"), null, "c2 on");
  eq(await firmGate(r, F), null, "no company named: the firm only");
});

Deno.test("before migration 118 (no status column) or a failed read: as before", async () => {
  eq(await firmGate(viaRest(rest(null), "svc"), F, "c1"), null, "no column");
  eq(await firmGate(async () => { throw new Error("network down"); }, F), null, "a failed read");
  const half: any = async (t: string) => { if (t === "clients") throw new Error("network down"); return { status: "suspended" }; };
  eq((await firmGate(half, F, "c1"))?.reason, "firm_paused", "the company's read failing does not hide a paused firm");
  eq(await firmGate(viaRest(rest({}), "svc"), "", null), null, "no firm");
});

Deno.test("a supabase-js client", async () => {
  const db = (rows: Record<string, any>, err?: any) => ({ from: (t: string) => { const f: Record<string, string> = {}; const q = { select: () => q, eq: (k: string, v: string) => { f[k] = v; return q; }, maybeSingle: async () => err ? { data: null, error: err } : { data: rows[t] && rows[t].id === (f.id || rows[t].id) ? rows[t] : null, error: null } }; return q; } });
  eq((await firmGate(viaClient(db({ firms: { id: F, status: "suspended", status_reason: "" } })), F))?.reason, "firm_paused", "paused");
  eq(await firmGate(viaClient(db({}, { message: "column firms.status does not exist" })), F), null, "no column");
});

// integ-console: billing's stages (migration 119, subscriptions.status): read_only, paused and cancelled refuse writes too
Deno.test("billing's read-only, paused or cancelled subscription: refused with words that say how to come back", async () => {
  for (const [st, words] of [["read_only", billingWords("read_only")], ["paused", billingWords("paused")], ["cancelled", billingWords("cancelled")]]) {
    const g = await firmGate(viaRest(rest({ firms: [{ id: F, status: "active" }], subscriptions: [{ firm_id: F, status: st }] }), "svc"), F);
    eq(g && [g.status, g.reason, g.error], [403, "billing_" + st, words], st);
  }
  for (const st of ["active", "trial", "past_due"]) {
    eq(await firmGate(viaRest(rest({ firms: [{ id: F, status: "active" }], subscriptions: [{ firm_id: F, status: st }] }), "svc"), F), null, st + ": go ahead");
  }
  assert(/Plan and credit/.test(billingWords("paused")) && /coupon/.test(billingWords("read_only")), "the words name Plan and credit and a coupon");
  const seen: string[] = [];
  await firmGate(viaRest(rest({ firms: [{ id: F, status: "active" }] }, seen), "svc"), F);
  assert(seen.some((s) => s.includes("/rest/v1/subscriptions?select=status&firm_id=eq." + F)), "the subscription read by firm: " + seen);
  eq(await firmGate(viaRest(rest({ firms: [{ id: F, status: "active" }] }), "svc"), F), null, "before migration 119 (no subscription row): as before");
  // the console's suspension speaks first
  eq((await firmGate(viaRest(rest({ firms: [{ id: F, status: "suspended" }], subscriptions: [{ firm_id: F, status: "paused" }] }), "svc"), F))?.reason, "firm_paused", "suspended first");
});

// ---------------------------------------------------------------------------------------------------------- sub-users
// clientGate / gstinGate (PLAN §2, migration 286): made-up people and clients only
import { clientGate, gstinGate, myGstins, notYourClientWords, rowsViaClient, rowsViaRest } from "./firmgate.ts";
const ADM = "aaaaaaaa-0000-4000-8000-000000000001", SUB = "aaaaaaaa-0000-4000-8000-000000000002", LOOK = "aaaaaaaa-0000-4000-8000-000000000003", OFF = "aaaaaaaa-0000-4000-8000-000000000004";
const people = () => ({
  members: [{ user_id: ADM, firm_id: F, role: "owner", active: true }, { user_id: SUB, firm_id: F, role: "staff", active: true },
    { user_id: LOOK, firm_id: F, role: "readonly", active: true }, { user_id: OFF, firm_id: F, role: "staff", active: false }],
  member_clients: [{ firm_id: F, user_id: SUB, client_id: "c1", taken_at: null }, { firm_id: F, user_id: SUB, client_id: "c3", taken_at: "2026-12-20T10:00:00Z" },
    { firm_id: F, user_id: LOOK, client_id: "c2", taken_at: null }, { firm_id: F, user_id: OFF, client_id: "c1", taken_at: null }],
  clients: [{ firm_id: F, id: "c1", gstin: "07AAAAA0000A1Z5" }, { firm_id: F, id: "c2", gstin: "27BBBBB1111B1Z6" }, { firm_id: F, id: "c3", gstin: "29CCCCC2222C1Z7" }],
});
// a PostgREST stand that also understands in.(...) lists
function restIn(tables: Record<string, any[]>, missing: string[] = []) {
  return async (path: string) => {
    const u = new URL("http://x" + path), t = u.pathname.replace("/rest/v1/", "");
    if (missing.includes(t)) throw Object.assign(new Error('relation "public.' + t + '" does not exist'), { status: 404, code: "42P01" });
    return (tables[t] || []).filter((r) => [...u.searchParams].every(([k, v]) => k === "select" || k === "limit" ||
      (v.startsWith("in.(") ? v.slice(4, -1).split(",").map((x) => x.replace(/^"|"$/g, "")).includes(String(r[k])) : String(r[k]) === v.replace(/^eq\./, ""))));
  };
}

Deno.test("clientGate: an Admin every client; a sub-user only a live given client; nobody named: go ahead", async () => {
  const r = viaRest(restIn(people()), "svc");
  eq(await clientGate(r, ADM, "c2"), null, "Admin");
  eq(await clientGate(r, SUB, "c1"), null, "sub-user, given");
  eq((await clientGate(r, SUB, "c2"))?.reason, "not_your_client", "sub-user, not given");
  eq((await clientGate(r, SUB, "c3"))?.reason, "not_your_client", "sub-user, taken away (row kept, taken_at set)");
  eq(await clientGate(r, LOOK, "c2"), null, "look-only, given: may open (writing is can_write's / the role check's)");
  eq((await clientGate(r, OFF, "c1"))?.reason, "not_your_client", "switched off");
  eq((await clientGate(r, "aaaaaaaa-0000-4000-8000-000000000009", "c1"))?.reason, "not_your_client", "not a member");
  const g = await clientGate(r, SUB, "c2");
  eq(g && [g.status, g.error], [403, notYourClientWords], "words");
  eq(await clientGate(r, null, "c2"), null, "no person (service role, timer, drop key)");
  eq(await clientGate(r, SUB, null), null, "no client named");
});

Deno.test("clientGate: before migration 286 nobody is a sub-user; a failed read refuses (503), never lets through", async () => {
  eq(await clientGate(viaRest(restIn(people(), ["member_clients"]), "svc"), SUB, "c2"), null, "no member_clients table");
  const down: any = async (t: string) => { if (t === "member_clients") throw new Error("network down"); return { firm_id: F, role: "staff", active: true }; };
  eq((await clientGate(down, SUB, "c1"))?.status, 503, "member_clients unread");
  eq((await clientGate(async () => { throw new Error("network down"); }, SUB, "c1"))?.reason, "access_unread", "members unread");
  // the read is by the primary key, with the service role
  const seen: string[] = [];
  await clientGate(viaRest(rest(people(), seen), "svc"), SUB, "c1");
  assert(seen.some((s) => s === "svc /rest/v1/member_clients?select=taken_at&firm_id=eq." + F + "&user_id=eq." + SUB + "&client_id=eq.c1&limit=1"), "member_clients by key: " + seen);
});

Deno.test("gstinGate / myGstins: the GSTINs of a sub-user's live clients; an Admin all (null)", async () => {
  const rows = rowsViaRest(restIn(people()), "svc");
  eq(await myGstins(rows, ADM), null, "Admin: every GSTIN");
  eq([...(await myGstins(rows, SUB))!], ["07AAAAA0000A1Z5"], "sub-user: c1's only (c3 taken)");
  eq([...(await myGstins(rows, OFF))!], [], "switched off: none");
  eq(await myGstins(rows, null), null, "no person");
  eq(await gstinGate(rows, SUB, "07aaaaa0000a1z5"), null, "own client's GSTIN, any case");
  eq((await gstinGate(rows, SUB, "27BBBBB1111B1Z6"))?.reason, "not_your_client", "another client's GSTIN");
  eq(await gstinGate(rowsViaRest(restIn(people(), ["member_clients"]), "svc"), SUB, "27BBBBB1111B1Z6"), null, "before migration 286");
  eq((await gstinGate(async () => { throw new Error("down"); }, SUB, "07AAAAA0000A1Z5"))?.status, 503, "unread: refused");
  // supabase-js: in() for the list
  const calls: string[] = [];
  const db = { from: (t: string) => { const f: [string, string, unknown][] = []; const q: any = { select: () => q, eq: (k: string, v: string) => { f.push(["eq", k, v]); return q; }, in: (k: string, v: string[]) => { f.push(["in", k, v]); return q; },
    limit: async () => { calls.push(t + JSON.stringify(f)); return { data: (people() as any)[t].filter((r: any) => f.every(([o, k, v]) => o === "eq" ? String(r[k]) === v : (v as string[]).includes(String(r[k])))), error: null }; } }; return q; } };
  eq([...(await myGstins(rowsViaClient(db), SUB))!], ["07AAAAA0000A1Z5"], "supabase-js");
  assert(calls.some((c) => c.startsWith('clients[["eq","firm_id"') && c.includes('["in","id",["c1"]]')), "clients read by id list: " + calls);
});

// review: PGRST205 (member_clients not in PostgREST's schema cache) was taken as "before 286" and let everyone through, also
// right after 286 while a copy of PostgREST had not reloaded. Now: Postgres's own 42P01 stays "before 286"; PGRST205 asks
// the activity table for 286's marks; marks there: refused (503); none: before 286; the marks unread: refused
function stale(tables: Record<string, any[]>, opts: { activityDown?: boolean } = {}) {
  const seen: string[] = [];
  const inner = restIn(tables);
  return { seen, rest: async (path: string) => {
    seen.push(path);
    if (path.startsWith("/rest/v1/member_clients")) throw Object.assign(new Error("Could not find the table 'public.member_clients' in the schema cache"), { status: 404, code: "PGRST205" });
    if (path.startsWith("/rest/v1/activity") && opts.activityDown) throw new Error("network down");
    return await inner(path);
  } };
}
Deno.test("clientGate / gstinGate: a stale schema cache after 286 refuses (503); before 286 (no marks) goes ahead; 42P01 as before", async () => {
  const F2 = "22222222-2222-4222-8222-222222222222";
  const after = { ...people(), activity: [{ firm_id: F, what: "access.backfill" }] };
  const s1 = stale(after);
  eq((await clientGate(viaRest(s1.rest, "svc"), SUB, "c2"))?.status, 503, "286 ran, cache stale: clientGate refuses");
  assert(s1.seen.some((p) => p.startsWith("/rest/v1/activity?select=what&firm_id=eq." + F + "&what=in.(")), "the firm's marks asked: " + s1.seen);
  eq((await gstinGate(rowsViaRest(stale(after).rest, "svc"), SUB, "27BBBBB1111B1Z6"))?.status, 503, "gstinGate refuses too");
  eq((await gstinGate(rowsViaRest(stale(after).rest, "svc"), SUB, "07AAAAA0000A1Z5"))?.status, 503, "even its own GSTIN: nothing can be told");
  eq(await clientGate(viaRest(stale(after).rest, "svc"), ADM, "c2"), null, "an Admin: member_clients never read");
  // no marks for this firm (another firm's do not count): before 286, as before
  const before = { ...people(), members: people().members.map((m) => ({ ...m, firm_id: F2 })), activity: [{ firm_id: F, what: "access.give" }, { firm_id: F2, what: "admin.invite_person" }] };
  eq(await clientGate(viaRest(stale(before).rest, "svc"), SUB, "c2"), null, "before 286 (PGRST205, no marks): go ahead");
  eq(await myGstins(rowsViaRest(stale(before).rest, "svc"), SUB), null, "myGstins: every one");
  // the marks unread: closed
  eq((await clientGate(viaRest(stale(after, { activityDown: true }).rest, "svc"), SUB, "c1"))?.reason, "access_unread", "marks unread: refused");
  eq((await gstinGate(rowsViaRest(stale(after, { activityDown: true }).rest, "svc"), SUB, "07AAAAA0000A1Z5"))?.status, 503, "gstinGate: marks unread");
  // Postgres's own word that the table is missing: before 286, no marks asked
  const pg: string[] = [];
  const r = restIn(people(), ["member_clients"]);
  eq(await clientGate(viaRest(async (p: string) => { pg.push(p); return await r(p); }, "svc"), SUB, "c2"), null, "42P01: before 286");
  assert(!pg.some((p) => p.includes("activity")), "no marks read for 42P01");
});
