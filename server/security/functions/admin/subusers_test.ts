// deno test --no-check -A server/security/functions/admin/subusers_test.ts - the admin function's sub-user actions
// (PLAN §2, migration 286) against a stubbed Supabase (auth, the admin API, PostgREST, member_clients_set). Nothing leaves
// the process. Made-up people and clients only.
//   1. set_clients: an Admin gives and takes a person's clients through member_clients_set (the service role), in one call
//   2. never their own; never someone of another firm; bad lists refused; before migration 286 said so
//   3. invite_person with client_ids: a new login gets them at once; an existing login gets them when it accepts
//   4. set_person: the last Admin cannot step down (the function's check, and the database's last_admin in plain words)
type Row = Record<string, any>;
function assert(c: unknown, w: string): asserts c { if (!c) throw new Error(w); }
const eq = (a: unknown, b: unknown, w: string) => assert(JSON.stringify(a) === JSON.stringify(b), w + ": got " + JSON.stringify(a) + ", expected " + JSON.stringify(b));

const SB = "http://sb.test", FIRM = "11111111-1111-4111-8111-111111111111", FIRM2 = "22222222-2222-4222-8222-222222222222";
const ADM = "aaaaaaaa-0000-4000-8000-000000000001", ADM2 = "aaaaaaaa-0000-4000-8000-000000000005", SUB = "aaaaaaaa-0000-4000-8000-000000000002",
  OTHER = "aaaaaaaa-0000-4000-8000-000000000003", LONE = "aaaaaaaa-0000-4000-8000-000000000004", NEWU = "aaaaaaaa-0000-4000-8000-000000000009";
const TOK: Record<string, string> = { "jwt-adm": ADM, "jwt-adm2": ADM2, "jwt-sub": SUB, "jwt-lone": LONE };
const S = {
  users: [] as Row[], members: [] as Row[], calls: [] as Row[], activity: [] as Row[], writes: [] as string[], rpcError: null as Row | null, updateError: null as Row | null,
};
const reset = () => {
  S.users = [
    { id: ADM, email: "admin@samplefirm.example", email_confirmed_at: "2026-01-01T00:00:00Z", app_metadata: {} },
    { id: ADM2, email: "admin2@samplefirm.example", email_confirmed_at: "2026-01-01T00:00:00Z", app_metadata: {} },
    { id: SUB, email: "priya@samplefirm.example", email_confirmed_at: "2026-01-01T00:00:00Z", app_metadata: {} },
    { id: OTHER, email: "someone@otherfirm.example", email_confirmed_at: "2026-01-01T00:00:00Z", app_metadata: {} },
    { id: LONE, email: "lone@nofirm.example", email_confirmed_at: "2026-01-01T00:00:00Z", app_metadata: {} },
  ];
  S.members = [
    { user_id: ADM, firm_id: FIRM, role: "owner", active: true }, { user_id: SUB, firm_id: FIRM, role: "staff", active: true },
    { user_id: OTHER, firm_id: FIRM2, role: "staff", active: true },
  ];
  S.calls = []; S.writes = []; S.activity = []; S.rpcError = null; S.updateError = null;
};
const out = (code: number, j: unknown) => new Response(JSON.stringify(j), { status: code, headers: { "Content-Type": "application/json" } });
const filt = (rows: Row[], u: URL) => rows.filter((r) => [...u.searchParams].every(([k, v]) => ["select", "limit", "order", "on_conflict"].includes(k) || String(r[k]) === v.replace(/^eq\./, "")));
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const rq = new Request(input, init), u = new URL(rq.url), method = rq.method.toUpperCase();
  const auth = (rq.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const text = method === "GET" ? "" : await rq.text();
  const body = text ? JSON.parse(text) : null;
  if (u.origin !== SB) throw new Error("no network in this test: " + rq.url);
  const p = u.pathname;
  if (p === "/auth/v1/user") { const id = TOK[auth]; const usr = S.users.find((x) => x.id === id); return usr ? out(200, { ...usr, aud: "authenticated", role: "authenticated" }) : out(401, { message: "bad jwt" }); }
  if (p === "/auth/v1/admin/users" && method === "GET") return out(200, { users: S.users, aud: "authenticated" });
  if (p.startsWith("/auth/v1/admin/users/") && method === "PUT") {
    const usr = S.users.find((x) => x.id === p.split("/").pop());
    if (usr && body.app_metadata) usr.app_metadata = { ...usr.app_metadata, ...body.app_metadata };
    S.writes.push("auth.update " + p.split("/").pop());
    return out(200, usr || {});
  }
  if (p === "/auth/v1/invite") { const usr = { id: NEWU, email: body.email, invited_at: "2026-12-27T00:00:00Z", app_metadata: {} }; S.users.push(usr); return out(200, usr); }
  if (p.startsWith("/rest/v1/rpc/")) {
    const fn = p.split("/").pop()!;
    if (fn === "mfa_ok") return out(200, true);
    if (fn === "member_clients_set") {
      S.calls.push({ auth, ...body });
      if (S.rpcError) return out(400, S.rpcError);
      return out(200, { ok: true, given: (body.p_add || []).length, taken: (body.p_remove || []).length });
    }
    return out(404, { code: "PGRST202", message: "no function " + fn });
  }
  const table = p.replace("/rest/v1/", "");
  if (table === "members") {
    if (method === "GET") return out(200, filt(S.members, u));
    if (method === "PATCH") {
      if (S.updateError) return out(400, S.updateError);
      const id = (u.searchParams.get("user_id") || "").replace(/^eq\./, "");
      const m = S.members.find((x) => x.user_id === id); if (m) Object.assign(m, body);
      S.writes.push("members.update " + id); return new Response(null, { status: 204 });
    }
    const rows = Array.isArray(body) ? body : [body];
    for (const r of rows) { S.members = S.members.filter((x) => x.user_id !== r.user_id); S.members.push(r); }
    S.writes.push("members." + method.toLowerCase() + " " + rows.map((r) => r.user_id).join(","));
    return out(201, []);
  }
  if (table === "platform_admins") return out(200, []);
  if (table === "activity" && method === "POST") { S.activity.push(...(Array.isArray(body) ? body : [body])); return out(201, []); }
  if (method !== "GET") { S.writes.push(method + " " + table); return out(201, []); }
  return out(200, []);   // firms, clients, subscriptions (firmGate): nothing, so the firm is active
}) as typeof fetch;

for (const [k, v] of Object.entries({ SUPABASE_URL: SB, SUPABASE_SERVICE_ROLE_KEY: "service-key", SUPABASE_ANON_KEY: "anon-key", RESEND_API_KEY: "" })) Deno.env.set(k, v);
let serve: ((r: Request) => Promise<Response>) | null = null;
(Deno as any).serve = (h: any) => { serve = h; return { finished: Promise.resolve(), shutdown: async () => {} }; };
await import("./index.ts");
assert(serve, "index.ts serves its handler");
const call = async (jwt: string, body: Row) => {
  const r = await serve!(new Request("http://fn.test/", { method: "POST", headers: { Authorization: "Bearer " + jwt, "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  return { status: r.status, j: await r.json() };
};
const T = { sanitizeOps: false, sanitizeResources: false };

Deno.test("set_clients: an Admin gives and takes a person's clients in one call, through member_clients_set as the service role", T, async () => {
  reset();
  const r = await call("jwt-adm", { action: "set_clients", email: "Priya@SampleFirm.example", add: ["c1", "c2", "c1"], remove: ["c3"] });
  eq([r.status, r.j], [200, { ok: true, email: "priya@samplefirm.example", given: 2, taken: 1 }], "answer");
  eq(S.calls, [{ auth: "service-key", p_firm: FIRM, p_user: SUB, p_add: ["c1", "c2"], p_remove: ["c3"], p_by: ADM }], "one call, the service role, duplicates dropped");
});

Deno.test("set_clients: never one's own, never another firm's person, never by a sub-user; bad lists refused; before 286 said so", T, async () => {
  reset();
  let r = await call("jwt-adm", { action: "set_clients", email: "admin@samplefirm.example", add: ["c1"] });
  eq([r.status, r.j.reason], [400, "own_access"], "own access");
  r = await call("jwt-adm", { action: "set_clients", email: "someone@otherfirm.example", add: ["c1"] });
  eq(r.status, 403, "another firm's person");
  r = await call("jwt-sub", { action: "set_clients", email: "priya@samplefirm.example", add: ["c9"] });
  eq(r.status, 403, "a sub-user cannot give clients (not even to themselves)");
  for (const [b, w] of [[{ add: "c1" }, "not a list"], [{ add: ["x".repeat(121)] }, "too long an id"], [{}, "nothing to do"], [{ add: ["c1"], remove: ["c1"] }, "given and taken at once"]] as [Row, string][]) {
    r = await call("jwt-adm", { action: "set_clients", email: "priya@samplefirm.example", ...b });
    eq(r.status, 400, w);
  }
  eq(S.calls.length, 0, "member_clients_set never called on a refusal");
  S.rpcError = { code: "PGRST202", message: "Could not find the function public.member_clients_set" };
  r = await call("jwt-adm", { action: "set_clients", email: "priya@samplefirm.example", add: ["c1"] });
  eq([r.status, r.j.reason], [409, "not_ready"], "before migration 286");
  S.rpcError = { code: "22023", message: "not clients of this firm: c-gone" };
  r = await call("jwt-adm", { action: "set_clients", email: "priya@samplefirm.example", add: ["c-gone"] });
  assert(r.status === 400 && /c-gone/.test(r.j.error), "a client not of the firm: " + JSON.stringify(r));
});

Deno.test("invite_person with client_ids: a new login gets them with its member row; an Admin gets none", T, async () => {
  reset();
  let r = await call("jwt-adm", { action: "invite_person", redirect: "https://staging.fincom.live/", email: "new.person@samplefirm.example", name: "New Person", role: "readonly", client_ids: ["c1", "c2"] });
  eq([r.status, r.j.ok, r.j.role], [200, true, "readonly"], "invited");
  assert(S.writes.indexOf("members.post " + NEWU) >= 0, "member row first: " + S.writes);
  eq(S.calls, [{ auth: "service-key", p_firm: FIRM, p_user: NEWU, p_add: ["c1", "c2"], p_remove: [], p_by: ADM }], "clients given");
  reset();
  r = await call("jwt-adm", { action: "invite_person", redirect: "https://staging.fincom.live/", email: "boss@samplefirm.example", role: "owner", client_ids: ["c1"] });
  eq([r.status, S.calls.length], [200, 0], "an Admin sees every client: no rows");
  r = await call("jwt-adm", { action: "invite_person", email: "x@samplefirm.example", role: "staff", client_ids: "c1" });
  eq(r.status, 400, "client_ids not a list");
});

Deno.test("invite_person to an existing login: the clients wait on the invite and are given when they accept it", T, async () => {
  reset();
  let r = await call("jwt-adm", { action: "invite_person", redirect: "https://staging.fincom.live/", email: "lone@nofirm.example", name: "Lone", role: "staff", client_ids: ["c2"] });
  eq([r.status, r.j.pending], [200, true], "pending");
  const inv = S.users.find((x) => x.id === LONE)!.app_metadata.fincom_invite;
  eq([inv.firm_id, inv.role, inv.clients, inv.by], [FIRM, "staff", ["c2"], ADM], "kept on the login");
  eq(S.calls.length, 0, "nothing given before they accept");
  r = await call("jwt-lone", { action: "accept_invite" });
  eq([r.status, r.j.ok, r.j.role], [200, true, "staff"], "accepted");
  eq(S.calls, [{ auth: "service-key", p_firm: FIRM, p_user: LONE, p_add: ["c2"], p_remove: [], p_by: ADM }], "given by the Admin who invited them");
  eq(S.users.find((x) => x.id === LONE)!.app_metadata.fincom_invite, null, "the invite cleared");
});

Deno.test("set_person: the last Admin cannot step down; the database's last_admin is said in plain words", T, async () => {
  reset();
  let r = await call("jwt-adm", { action: "set_person", email: "admin@samplefirm.example", role: "staff" });
  eq([r.status, r.j.error], [400, "A firm must keep at least one owner."], "the function's own check");
  assert(!S.writes.some((w) => w.startsWith("members.update")), "nothing changed");
  // a second Admin: the function lets it through; the database refuses if the firm would still have none (a race)
  S.members.push({ user_id: ADM2, firm_id: FIRM, role: "owner", active: true });
  S.updateError = { code: "42501", message: "last_admin", hint: "A firm needs at least one Admin." };
  r = await call("jwt-adm", { action: "set_person", email: "admin@samplefirm.example", role: "staff" });
  eq([r.status, r.j.reason], [400, "last_admin"], "the database's wall");
  S.updateError = null;
  r = await call("jwt-adm", { action: "set_person", email: "priya@samplefirm.example", role: "readonly" });
  eq([r.status, S.members.find((m) => m.user_id === SUB)!.role], [200, "readonly"], "a sub-user made look-only");
});

// review: an invite lasts 14 days; an Admin stepped down or removed meanwhile must not still give clients through it
Deno.test("accept_invite: clients are given only while the inviter is still an active owner of the firm; else none, and the Admins are told", T, async () => {
  for (const [w, change] of [["stepped down", (m: Row) => { m.role = "staff"; }], ["switched off", (m: Row) => { m.active = false; }],
    ["moved to another firm", (m: Row) => { m.firm_id = FIRM2; }], ["removed", null]] as [string, ((m: Row) => void) | null][]) {
    reset();
    S.members.push({ user_id: ADM2, firm_id: FIRM, role: "owner", active: true });
    let r = await call("jwt-adm", { action: "invite_person", redirect: "https://staging.fincom.live/", email: "lone@nofirm.example", name: "Lone", role: "staff", client_ids: ["c2"] });
    eq(r.j.pending, true, w + ": pending");
    const m = S.members.find((x) => x.user_id === ADM)!;
    if (change) change(m); else S.members = S.members.filter((x) => x !== m);
    r = await call("jwt-lone", { action: "accept_invite" });
    eq([r.status, r.j.ok, r.j.role], [200, true, "staff"], w + ": they still join");
    eq(S.calls, [], w + ": no clients given");
    const note = S.activity.find((a) => a.what === "admin.invite_clients_not_given");
    assert(note && note.firm_id === FIRM && /no clients/.test(note.detail), w + ": a note for the Admins: " + JSON.stringify(S.activity));
  }
});
