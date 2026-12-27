// deno test --no-check server/tally-cloud/clientof_test.ts - sub-users (PLAN §2): which client a browser's request to
// tally-ingest names, and clientGate on it (made-up people, books and clients)
import { uploadClient } from "./clientof.ts";
import { clientGate, viaClient } from "../_shared/firmgate.ts";

const eq = (a: unknown, b: unknown, w: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(w + ": got " + JSON.stringify(a) + ", want " + JSON.stringify(b)); };
const F = "11111111-1111-4111-8111-111111111111", B1 = "bbbbbbbb-0000-4000-8000-000000000001", B2 = "bbbbbbbb-0000-4000-8000-000000000002";
const SUB = "aaaaaaaa-0000-4000-8000-000000000002";
const books: Record<string, string> = { [B1]: "c1", [B2]: "c2" };
const bookClient = async (b: string) => books[b] || null;

Deno.test("uploadClient: the client named, else the book's; a firm-level request none", async () => {
  eq(await uploadClient({ kind: "reparse", client: "c1" }, bookClient), "c1", "client named");
  eq(await uploadClient({ kind: "month_days", book: B2, month: "202610" }, bookClient), "c2", "the book's client");
  eq(await uploadClient({ kind: "pause", book: "not-a-book" }, bookClient), null, "not a book id: nothing read");
  eq(await uploadClient({ kind: "install_log", text: "x" }, bookClient), null, "firm-level");
  eq(await uploadClient({ kind: "month_days", book: "bbbbbbbb-0000-4000-8000-000000000009" }, bookClient), null, "a book not of the firm");
});

Deno.test("a sub-user with c1 only: c1's requests go ahead, c2's book is refused (the service role reads its day files)", async () => {
  const rows: Record<string, any[]> = { members: [{ user_id: SUB, firm_id: F, role: "staff", active: true }], member_clients: [{ firm_id: F, user_id: SUB, client_id: "c1", taken_at: null }] };
  const db = { from: (t: string) => { const f: Record<string, string> = {}; const q: any = { select: () => q, eq: (k: string, v: string) => { f[k] = v; return q; },
    maybeSingle: async () => ({ data: (rows[t] || []).find((r) => Object.entries(f).every(([k, v]) => String(r[k]) === v)) || null, error: null }) }; return q; } };
  eq(await clientGate(viaClient(db), SUB, await uploadClient({ kind: "month_days", book: B1 }, bookClient)), null, "c1's book");
  eq((await clientGate(viaClient(db), SUB, await uploadClient({ kind: "month_days", book: B2 }, bookClient)))?.reason, "not_your_client", "c2's book");
  eq((await clientGate(viaClient(db), SUB, await uploadClient({ kind: "link_now", client: "c2", company: "X" }, bookClient)))?.reason, "not_your_client", "link c2");
});
