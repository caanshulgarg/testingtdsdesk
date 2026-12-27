// deno test --no-check -A server/gst-run/subusers_test.ts - sub-users (PLAN §2, migration 286): a person's "month" ask
// for a client not given to them is refused before the books are looked at (a stubbed Supabase). Made-up data only.
import { handler } from "./handler.ts";

const eq = (a: unknown, b: unknown, w: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(w + ": got " + JSON.stringify(a) + ", want " + JSON.stringify(b)); };
const F = "11111111-1111-4111-8111-111111111111", SUB = "aaaaaaaa-0000-4000-8000-000000000002";

Deno.test("month: a sub-user only for a client given to them; the service key and the timer are never asked about a person", async () => {
  const T: Record<string, any[]> = { members: [{ user_id: SUB, firm_id: F, role: "staff", active: true }], member_clients: [{ firm_id: F, user_id: SUB, client_id: "c1", taken_at: null }],
    clients: [{ id: "c1", firm_id: F, deleted: false }, { id: "c2", firm_id: F, deleted: false }] };
  const rpcs: string[] = [];
  const fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const u = new URL(String(input)), auth = String((init.headers as any)?.Authorization || "");
    const out = (j: unknown, s = 200) => new Response(JSON.stringify(j), { status: s });
    if (u.pathname === "/auth/v1/user") return auth === "Bearer tok-sub" ? out({ id: SUB }) : out({}, 401);
    if (u.pathname.startsWith("/rest/v1/rpc/")) { const fn = u.pathname.split("/").pop()!; rpcs.push(fn); return out(fn === "gst_cron_ok" ? false : fn === "gst_calc_take" ? [] : null); }
    const t = u.pathname.replace("/rest/v1/", "");
    return out((T[t] || []).filter((r) => [...u.searchParams].every(([k, v]) => ["select", "limit", "order"].includes(k) || String(r[k]) === v.replace(/^eq\./, ""))));
  }) as typeof globalThis.fetch;
  const h = handler({ env: (k) => ({ SUPABASE_URL: "http://sb", SUPABASE_SERVICE_ROLE_KEY: "service", SUPABASE_ANON_KEY: "anon" } as Record<string, string>)[k], fetch });
  const ask = (b: unknown, tok = "tok-sub") => h(new Request("http://fn/", { method: "POST", headers: { Authorization: "Bearer " + tok }, body: JSON.stringify(b) })).then(async (r) => ({ status: r.status, j: await r.json() }));
  let r = await ask({ action: "month", client_id: "c2", reg: "07", ym: "202610" });
  eq([r.status, r.j.reason], [403, "not_your_client"], "c2 not theirs");
  eq(rpcs.filter((x) => x.startsWith("gst_calc")), [], "nothing looked up or queued");
  r = await ask({ action: "month", client_id: "c1", reg: "07", ym: "202610" });
  eq([r.status, r.j.kind], [404, "books"], "c1 theirs: on to its books (none in this stand)");
  r = await ask({ action: "warm" }, "service");
  eq([r.status, r.j.idle], [200, true], "the service role's run: no person, no gate");
});
