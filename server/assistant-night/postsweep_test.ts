// deno test --no-check server/assistant-night/postsweep_test.ts - the postings sweep inside assistant-night (handler.ts):
// the timer's "post_sweep", before "remind" (never stopping it), and each client's night run (that client only). A
// stand-in database (no network), made-up data only. The sweep's own rules: tests/run_postsweep.mjs.
import { handler } from "./handler.ts";

const eq = (a: unknown, b: unknown, w: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(w + ": got " + JSON.stringify(a) + ", want " + JSON.stringify(b)); };
const F = "11111111-1111-4111-8111-111111111111", J1 = "00000000-0000-4000-8000-000000000001";
const NOW = new Date("2026-12-11T06:30:00Z");
function stand(o: { jobsFail?: boolean } = {}) {
  const calls: string[] = [], patched: any[] = [], alerts: any[] = [];
  const fetch = async (url: string | URL | Request, init: RequestInit = {}) => {
    const u = String(url), m = init.method || "GET", auth = (init.headers as any || {}).Authorization;
    calls.push(m + " " + u.replace("https://stand.example", ""));
    if (u.endsWith("/rest/v1/rpc/gst_cron_ok")) return new Response(JSON.parse(String(init.body)).k === "the-cron-key" ? "true" : "false");
    if (auth !== "Bearer service") return new Response(JSON.stringify({ message: "permission denied" }), { status: 401 });
    if (u.includes("/rest/v1/tally_post_jobs?select=")) {
      if (o.jobsFail) return new Response(JSON.stringify({ message: "the database did not answer" }), { status: 503 });
      return new Response(JSON.stringify([{ id: J1, firm_id: F, client_id: "c-sample", company: "Sample Traders Pvt Ltd", device_id: null, status: "waiting", n: 2, created_at: "2026-12-01T06:30:00Z", updated_at: "2026-12-01T06:30:00Z",
        taken_by: null, taken_at: null, first_taken_at: null, seq: null, stop_reason: null, checking: false, message: "", confirmed_at: null }]));
    }
    if (u.includes("/rest/v1/tally_post_jobs?id=in.") && m === "PATCH") { patched.push({ u, body: JSON.parse(String(init.body)) }); return new Response(JSON.stringify([{ id: J1 }])); }
    if (u.includes("/rest/v1/clients?")) return new Response(JSON.stringify([{ id: "c-sample", name: "Sample Traders" }]));
    if (u.endsWith("/rest/v1/tally_alerts") && m === "POST") { alerts.push(JSON.parse(String(init.body))); return new Response("", { status: 201 }); }
    if (u.endsWith("/rest/v1/rpc/remind_due")) return new Response("[]");
    return new Response(JSON.stringify({ message: "not here" }), { status: 404 });
  };
  return { fetch: fetch as typeof globalThis.fetch, calls, patched, alerts };
}
const env = (k: string) => ({ SUPABASE_URL: "https://stand.example", SUPABASE_SERVICE_ROLE_KEY: "service" } as Record<string, string>)[k];
const call = (h: (r: Request) => Promise<Response>, body: unknown, headers: Record<string, string> = { "x-cron-key": "the-cron-key" }) =>
  h(new Request("https://fn.example", { method: "POST", headers, body: JSON.stringify(body) })).then(async (r) => ({ status: r.status, j: await r.json() }));

Deno.test("post_sweep: the timer only", async () => {
  const s = stand();
  eq((await call(handler({ env, fetch: s.fetch, now: () => NOW }), { action: "post_sweep" }, { Authorization: "Bearer user-token" })).status, 401, "a signed-in person");
  eq(s.patched.length + s.alerts.length, 0, "nothing written");
});

Deno.test("post_sweep: fails the posting in plain words, one line in the bell", async () => {
  const s = stand();
  const r = await call(handler({ env, fetch: s.fetch, now: () => NOW }), { action: "post_sweep" });
  eq([r.status, r.j.failed, r.j.notices], [200, 1, 1], "one failed, one line");
  eq(s.patched[0].body.status, "failed", "status failed");
  eq(s.patched[0].body.message, "Tally could not be reached for over 6 hours (FinCom Bridge off, or the company not open in Tally), so this was not posted. Send it again once both are on.", "the words");
  if (!/status=eq\.waiting/.test(s.patched[0].u) || !/taken_by=is\.null/.test(s.patched[0].u) || !/first_taken_at=is\.null/.test(s.patched[0].u)) throw new Error("the update carries the conditions: " + s.patched[0].u);
  eq(s.alerts[0].words, "2 entries for Sample Traders were not posted: Tally could not be reached since 01-Dec-2026 12:00 IST. Send them again on Post to Tally once FinCom Bridge is on and the company is open in Tally.", "the line");
});

Deno.test("remind: the sweep first, and a sweep that fails never stops the reminders", async () => {
  const s = stand({ jobsFail: true });
  const r = await call(handler({ env, fetch: s.fetch, now: () => NOW }), { action: "remind" });
  eq([r.status, r.j.ok, r.j.reminders, r.j.postSweep && r.j.postSweep.ok], [200, true, 0, false], "reminders answered, the sweep's failure said");
  const s2 = stand();
  const r2 = await call(handler({ env, fetch: s2.fetch, now: () => NOW }), { action: "remind" });
  eq([r2.status, r2.j.postSweep.failed], [200, 1], "the sweep ran before the reminders");
});

Deno.test("a client's night run sweeps that client only, and goes on when the sweep fails", async () => {
  const s = stand();
  await call(handler({ env, fetch: s.fetch, now: () => NOW }), { action: "client", firm_id: F, client_id: "c-sample" });
  const read = s.calls.find((c) => c.includes("/rest/v1/tally_post_jobs?select="));
  if (!read || !read.includes("firm_id=eq." + F) || !read.includes("client_id=eq.c-sample")) throw new Error("scoped to the client: " + read);
  const s2 = stand({ jobsFail: true });
  await call(handler({ env, fetch: s2.fetch, now: () => NOW }), { action: "client", firm_id: F, client_id: "c-sample" });
  if (!s2.calls.some((c) => !c.includes("tally_post_jobs") && !c.includes("gst_cron_ok"))) throw new Error("the night went on after the sweep failed: " + JSON.stringify(s2.calls));
});
