// deno test --no-check server/tally-cloud/clientof_test.ts - sub-users (PLAN §2): which client a browser's request to
// tally-ingest names, and clientGate on it (made-up people, books and clients)
import { uploadClient } from "./clientof.ts";
import { clientGate, viaClient } from "../_shared/firmgate.ts";

const eq = (a: unknown, b: unknown, w: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(w + ": got " + JSON.stringify(a) + ", want " + JSON.stringify(b)); };
const F = "11111111-1111-4111-8111-111111111111", B1 = "bbbbbbbb-0000-4000-8000-000000000001", B2 = "bbbbbbbb-0000-4000-8000-000000000002";
const SUB = "aaaaaaaa-0000-4000-8000-000000000002";
const books: Record<string, string> = { [B1]: "c1", [B2]: "c2" };
const bookClient = async (b: string) => books[b] || null;
const J1 = "dddddddd-0000-4000-8000-000000000001", J2 = "dddddddd-0000-4000-8000-000000000002";
const jobs: Record<string, string> = { [J1]: "c1", [J2]: "c2" };
const jobClient = async (j: string) => jobs[j] || null;

const one = async (b: unknown) => { const r = await uploadClient(b, bookClient, jobClient); return r.clash ? "clash" : r.client; };
Deno.test("uploadClient: the client named, else the book's; a firm-level request none", async () => {
  eq(await one({ kind: "reparse", client: "c1" }), "c1", "client named");
  eq(await one({ kind: "month_days", book: B2, month: "202610" }), "c2", "the book's client");
  eq(await one({ kind: "pause", book: "not-a-book" }), null, "not a book id: nothing read");
  eq(await one({ kind: "install_log", text: "x" }), null, "firm-level");
  eq(await one({ kind: "month_days", book: "bbbbbbbb-0000-4000-8000-000000000009" }), null, "a book not of the firm");
  eq(await one({ kind: "month_days", client: "c1", book: B1 }), "c1", "client and its own book");
});

// review HOLD: {client: theirs, book: another client's} gated on body.client alone and read the other client's day files
Deno.test("uploadClient: a book of another client than the one named is a clash (refused), whoever asks", async () => {
  eq(await one({ kind: "month_days", client: "c1", book: B2, month: "202610" }), "clash", "c1 named, c2's book");
  eq(await one({ kind: "pause", client: "c1", book: B2 }), "clash", "pause c2's book under c1");
  eq(await one({ kind: "month_days", client: "c1", book: "bbbbbbbb-0000-4000-8000-000000000009" }), "c1", "a book not of the firm: refused later (404)");
});
// coordinator (b): upload_done (and stage_days, upload_fail) act on a job with the service role: gated on the job's own client
Deno.test("uploadClient: a job is gated on its tally_jobs row's client; another client's job beside body.client is a clash", async () => {
  eq(await one({ kind: "upload_done", job: J2 }), "c2", "the job's client, no client named");
  eq(await one({ kind: "upload_done", client: "c1", job: J1 }), "c1", "client and its own job");
  eq(await one({ kind: "upload_done", client: "c1", job: J2, path: "x" }), "clash", "c1 named, c2's job");
  eq(await one({ kind: "stage_days", client: "c1", job: J2, days: [] }), "clash", "stage_days into c2's job");
  eq(await one({ kind: "upload_done", client: "c1", job: "dddddddd-0000-4000-8000-000000000009" }), "c1", "a job not of the firm: refused later (404)");
  eq(await one({ kind: "month_days", book: B1, job: J2 }), "clash", "book of c1, job of c2");
});

Deno.test("a sub-user with c1 only: c1's requests go ahead, c2's book is refused (the service role reads its day files)", async () => {
  const rows: Record<string, any[]> = { members: [{ user_id: SUB, firm_id: F, role: "staff", active: true }], member_clients: [{ firm_id: F, user_id: SUB, client_id: "c1", taken_at: null }] };
  const db = { from: (t: string) => { const f: Record<string, string> = {}; const q: any = { select: () => q, eq: (k: string, v: string) => { f[k] = v; return q; },
    maybeSingle: async () => ({ data: (rows[t] || []).find((r) => Object.entries(f).every(([k, v]) => String(r[k]) === v)) || null, error: null }) }; return q; } };
  eq(await clientGate(viaClient(db), SUB, await one({ kind: "month_days", book: B1 })), null, "c1's book");
  eq((await clientGate(viaClient(db), SUB, await one({ kind: "month_days", book: B2 })))?.reason, "not_your_client", "c2's book");
  eq((await clientGate(viaClient(db), SUB, await one({ kind: "link_now", client: "c2", company: "X" })))?.reason, "not_your_client", "link c2");
});
