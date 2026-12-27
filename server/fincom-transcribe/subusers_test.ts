// deno test --no-check -A server/fincom-transcribe/subusers_test.ts - sub-users (PLAN §2, migration 286): voice typing
// with a client open reads that client's ledger names with the service role, so a client not given to the person is
// refused first (a stubbed Supabase; Groq never called). Made-up data only.
import { handler } from "./index.ts";

const eq = (a: unknown, b: unknown, w: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(w + ": got " + JSON.stringify(a) + ", want " + JSON.stringify(b)); };
const F = "11111111-1111-4111-8111-111111111111", SUB = "aaaaaaaa-0000-4000-8000-000000000002";

Deno.test("a client not given to the person: refused before its ledgers are read or Groq is called", async () => {
  const T: Record<string, any[]> = { members: [{ user_id: SUB, firm_id: F, role: "staff", active: true }], member_clients: [{ firm_id: F, user_id: SUB, client_id: "c1", taken_at: null }],
    clients: [{ id: "c1", firm_id: F, name: "Larkspur Made-up Traders", deleted: false }, { id: "c2", firm_id: F, name: "Orchid Made-up LLP", deleted: false }], assistant_settings: [], assistant_log: [] };
  const seen: string[] = [];
  const fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const u = new URL(String(input)), auth = String(new Headers(init.headers || {}).get("Authorization") || "");
    const out = (j: unknown, s = 200) => new Response(JSON.stringify(j), { status: s });
    seen.push(u.host + u.pathname);
    if (u.host !== "sb") return out({ text: "" });
    if (u.pathname === "/auth/v1/user") return auth === "Bearer tok-sub" ? out({ id: SUB }) : out({}, 401);
    if (u.pathname === "/rest/v1/rpc/mfa_ok") return out(true);
    if (u.pathname === "/rest/v1/rpc/ai_allowed") return out({ ok: true, reason: "on", model: null });
    if (u.pathname.startsWith("/rest/v1/rpc/")) return out(null);
    const t = u.pathname.replace("/rest/v1/", "");
    return out((T[t] || []).filter((r) => [...u.searchParams].every(([k, v]) => ["select", "limit", "order"].includes(k) || String(r[k]) === v.replace(/^eq\./, ""))));
  }) as typeof globalThis.fetch;
  const h = handler({ env: (k) => ({ SUPABASE_URL: "http://sb", SUPABASE_SERVICE_ROLE_KEY: "service", SUPABASE_ANON_KEY: "anon" } as Record<string, string>)[k], fetch });
  const clip = (c: string) => h(new Request("http://fn/?lang=en&secs=3&client=" + c, { method: "POST", headers: { Authorization: "Bearer tok-sub", "Content-Type": "audio/webm" }, body: new Uint8Array([1, 2, 3, 4]) }))
    .then(async (r) => ({ status: r.status, j: await r.json() }));
  const r = await clip("c2");
  eq([r.status, r.j.kind, r.j.reason], [403, "client", "not_your_client"], "c2 not theirs");
  eq(seen.some((s) => s.includes("tally_books") || s.includes("tally_ledgers") || !s.startsWith("sb")), false, "no ledgers read, nothing sent out");
  const ok = await clip("c1");
  eq(ok.j.reason === "not_your_client", false, "c1 theirs: goes on (" + ok.status + ")");
});
