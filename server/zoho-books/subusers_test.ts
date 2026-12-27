// deno test --no-check -A server/zoho-books/subusers_test.ts - sub-users (PLAN §2, migration 286): a Zoho connection is
// linked, read, posted, given up or hooked only by a person who has its client (the zoho_* functions are the service
// role's and check the firm only). A stubbed Supabase; Zoho never called. Made-up data only.
type Row = Record<string, any>;
function assert(c: unknown, w: string): asserts c { if (!c) throw new Error(w); }
const eq = (a: unknown, b: unknown, w: string) => assert(JSON.stringify(a) === JSON.stringify(b), w + ": got " + JSON.stringify(a) + ", expected " + JSON.stringify(b));
const SB = "http://sb.test", F = "11111111-1111-4111-8111-111111111111", ADM = "aaaaaaaa-0000-4000-8000-000000000001", SUB = "aaaaaaaa-0000-4000-8000-000000000002";
const TOK: Record<string, string> = { "jwt-adm": ADM, "jwt-sub": SUB };
const T: Record<string, Row[]> = {
  members: [{ user_id: ADM, firm_id: F, role: "owner", active: true }, { user_id: SUB, firm_id: F, role: "staff", active: true }],
  clients: [{ firm_id: F, id: "c3", name: "Off Co", status: "off", status_reason: "test" }],
  member_clients: [{ firm_id: F, user_id: SUB, client_id: "c1", taken_at: null }],
};
const rpcs: string[] = [];
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const rq = new Request(input, init), u = new URL(rq.url), auth = (rq.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const out = (j: unknown, s = 200) => new Response(JSON.stringify(j), { status: s, headers: { "Content-Type": "application/json" } });
  if (u.origin !== SB) throw new Error("no network in this test: " + rq.url);
  if (u.pathname === "/auth/v1/user") return TOK[auth] ? out({ id: TOK[auth], aud: "authenticated" }) : out({ message: "bad" }, 401);
  if (u.pathname.startsWith("/rest/v1/rpc/")) {
    const fn = u.pathname.split("/").pop()!, body = JSON.parse((await rq.text()) || "{}");
    rpcs.push(fn);
    if (fn === "mfa_ok") return out(true);
    if (fn === "zoho_member") return out({ firm: F });
    if (fn === "zoho_connection") {
      if (body.p_conn === "conn-err") return out({ message: "boom", code: "XX000" }, 500);
      if (body.p_conn === "conn-c3") return out({ id: "conn-c3", firm_id: F, client_id: "c3", status: "connected" });
      if (body.p_conn === "conn-c1") return out({ id: "conn-c1", firm_id: F, client_id: "c1", status: "connected" });
      return out(body.p_conn === "conn-c2" ? { id: "conn-c2", firm_id: F, client_id: "c2", status: "connected" }
        : body.p_conn === "conn-none" ? { id: "conn-none", firm_id: F, client_id: null, status: "connected" } : null);
    }
    return out(null);
  }
  const t = u.pathname.replace("/rest/v1/", "");
  return out((T[t] || []).filter((r) => [...u.searchParams].every(([k, v]) => ["select", "limit"].includes(k) || String(r[k]) === v.replace(/^eq\./, ""))));
}) as typeof fetch;
for (const [k, v] of Object.entries({ SUPABASE_URL: SB, SUPABASE_SERVICE_ROLE_KEY: "service-key", SUPABASE_ANON_KEY: "anon-key", ZOHO_CLIENT_ID: "", ZOHO_CLIENT_SECRET: "" })) Deno.env.set(k, v);
let serve: ((r: Request) => Promise<Response>) | null = null;
(Deno as any).serve = (h: any) => { serve = h; return { finished: Promise.resolve(), shutdown: async () => {} }; };
await import("./index.ts");
assert(serve, "index.ts serves its handler");
const call = async (jwt: string, b: Row) => { const r = await serve!(new Request("http://fn.test/", { method: "POST", headers: { Authorization: "Bearer " + jwt, "Content-Type": "application/json" }, body: JSON.stringify(b) })); return { status: r.status, j: await r.json() }; };
const TT = { sanitizeOps: false, sanitizeResources: false };

Deno.test("a sub-user: another client's link, post, or connection (by its id) refused with not_your_client; their own goes on", TT, async () => {
  for (const b of [{ kind: "link", client: "c2", grant: "g", org: "o" }, { kind: "post", client: "c2", entries: [] }, { kind: "sync_now", connection: "conn-c2" },
    { kind: "disconnect", connection: "conn-c2" }, { kind: "hook_new", connection: "conn-c2" }]) {
    rpcs.length = 0;
    const r = await call("jwt-sub", b);
    eq([r.status, r.j.reason], [403, "not_your_client"], b.kind);
    assert(!rpcs.some((x) => /^zoho_(link|post_begin|disconnect|hook_set|need)$/.test(x)), b.kind + ": nothing done: " + rpcs);
  }
  // their own client: past the gate (Zoho is not set up in this stand, so it says so)
  const r = await call("jwt-sub", { kind: "link", client: "c1", grant: "g", org: "o" });
  eq([r.status, r.j.notSetUp], [200, true], "own client");
  eq((await call("jwt-adm", { kind: "sync_now", connection: "conn-c2" })).j.notSetUp, true, "an Admin: any client");
});

// review: cid = body.client || <connection's client> let {client: c1 (theirs), connection: c2's} through to c2's connection;
// then gating on the connection alone let {kind: post, client: c2, connection: c1's} post into c2's books (post acts on body.client)
Deno.test("every client a request names is gated: client and connection of different clients refused (400); unreadable: 503; no client: Admin only", TT, async () => {
  for (const b of [{ kind: "post", client: "c2", connection: "conn-c1", entries: [] }, { kind: "sync_now", client: "c1", connection: "conn-c2" },
    { kind: "disconnect", client: "c1", connection: "conn-c2" }, { kind: "hook_new", client: "c1", connection: "conn-c2" }, { kind: "link", client: "c2", connection: "conn-c1", grant: "g", org: "o" }]) {
    for (const jwt of ["jwt-sub", "jwt-adm"]) {
      rpcs.length = 0;
      const r = await call(jwt, b);
      eq([r.status, r.j.reason], [400, "client_mismatch"], jwt + " " + b.kind + " " + b.client + " beside " + b.connection);
      assert(!rpcs.some((x) => /^zoho_(link|post_begin|disconnect|hook_set|need)$/.test(x)), b.kind + ": nothing done: " + rpcs);
    }
  }
  eq((await call("jwt-sub", { kind: "post", client: "c1", connection: "conn-c1", entries: [] })).j.notSetUp, true, "post to their own client (and its connection): past the gate");
  eq((await call("jwt-sub", { kind: "post", client: "c1", entries: [] })).j.notSetUp, true, "post to their own client: past the gate");
  eq([(await call("jwt-sub", { kind: "sync_now", connection: "conn-c2" })).j.reason], ["not_your_client"], "sync_now on a connection not theirs");
  eq((await call("jwt-adm", { kind: "post", client: "c2", entries: [] })).j.notSetUp, true, "an Admin: past the gate");
  eq([(await call("jwt-sub", { kind: "sync_now", client: "c1", connection: "conn-err" })).status], [503], "connection unreadable");
  eq((await call("jwt-sub", { kind: "sync_now", connection: "conn-none" })).j.reason, "not_your_client", "a connection with no client: not a sub-user's");
  eq((await call("jwt-sub", { kind: "sync_now", client: "c1", connection: "conn-none" })).j.reason, "client_mismatch", "a connection with no client beside a client");
  eq((await call("jwt-adm", { kind: "sync_now", connection: "conn-none" })).j.notSetUp, true, "an Admin: past the gate");
  // firmGate's company-off check is on the connection's client (sync_now and hook_new send no body.client)
  for (const kind of ["sync_now", "hook_new"]) eq((await call("jwt-adm", { kind, connection: "conn-c3" })).j.reason, "company_off", kind + " on a switched-off client's connection");
});
