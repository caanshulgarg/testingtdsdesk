// deno test --no-check -A server/assistant/subusers_test.ts - sub-users (PLAN §2, migration 286): FinCom Assistant asks
// clientGate before anything is read for a client (a stubbed Supabase, no network, no model call). Made-up data only.
import { handler } from "./index.ts";

const eq = (a: unknown, b: unknown, w: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(w + ": got " + JSON.stringify(a) + ", want " + JSON.stringify(b)); };
const F = "11111111-1111-4111-8111-111111111111", ADM = "aaaaaaaa-0000-4000-8000-000000000001", SUB = "aaaaaaaa-0000-4000-8000-000000000002";
const TOK: Record<string, string> = { "tok-adm": ADM, "tok-sub": SUB };

function stand(given: any[]) {
  const T: Record<string, any[]> = {
    members: [{ user_id: ADM, firm_id: F, role: "owner", active: true }, { user_id: SUB, firm_id: F, role: "staff", active: true }],
    member_clients: given, clients: [{ id: "c1", firm_id: F, name: "Larkspur Made-up Traders", deleted: false }, { id: "c2", firm_id: F, name: "Orchid Made-up LLP", deleted: false }],
    assistant_settings: [], assistant_mismatches: [],
  };
  const seen: string[] = [];
  const fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const u = new URL(String(input)), auth = String((init.headers as any)?.Authorization || "").replace("Bearer ", ""), m = (init.method || "GET").toUpperCase();
    const out = (j: unknown, s = 200) => new Response(JSON.stringify(j), { status: s });
    if (u.pathname === "/auth/v1/user") return TOK[auth] ? out({ id: TOK[auth] }) : out({ message: "bad" }, 401);
    if (u.pathname === "/rest/v1/rpc/mfa_ok") return out(true);
    const t = u.pathname.replace("/rest/v1/", "");
    seen.push(m + " " + t);
    if (m === "POST") { const rows = [].concat(JSON.parse(String(init.body))).map((r: any, i: number) => ({ id: i + 1, ...r })); (T[t] = T[t] || []).push(...rows); return out(rows); }
    return out((T[t] || []).filter((r) => [...u.searchParams].every(([k, v]) => ["select", "limit", "order"].includes(k) || String(r[k]) === v.replace(/^eq\./, ""))));
  }) as typeof globalThis.fetch;
  const h = handler({ env: (k) => ({ SUPABASE_URL: "http://sb", SUPABASE_SERVICE_ROLE_KEY: "service", SUPABASE_ANON_KEY: "anon" } as Record<string, string>)[k], fetch,
    sentry: { report: () => {}, mismatch: () => {} } as any });
  const call = (tok: string, b: unknown) => h(new Request("http://fn/", { method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify(b) }))
    .then(async (r) => ({ status: r.status, j: await r.json() }));
  return { T, seen, call };
}
const REPORT = (c: string) => ({ action: "report", client_id: c, question: "Cash at year end?", note: "made-up", tools: ["tb"] });

Deno.test("a sub-user: only a client given to them; refused before anything is read or written for it", async () => {
  const s = stand([{ firm_id: F, user_id: SUB, client_id: "c1", taken_at: null }]);
  let r = await s.call("tok-sub", REPORT("c2"));
  eq([r.status, r.j.kind, r.j.reason], [403, "client", "not_your_client"], "c2 not theirs");
  eq([s.T.assistant_mismatches.length, s.seen.includes("GET clients")], [0, false], "nothing written, the client not even read");
  r = await s.call("tok-sub", REPORT("c1"));
  eq([r.status, r.j.ok, s.T.assistant_mismatches.length], [200, true, 1], "c1 theirs");
});
Deno.test("an Admin: every client; a question with no client: no gate", async () => {
  const s = stand([]);
  eq((await s.call("tok-adm", REPORT("c2"))).status, 200, "Admin");
  eq((await s.call("tok-sub", { action: "report", question: "x", tools: [] })).status, 200, "no client named");
});
