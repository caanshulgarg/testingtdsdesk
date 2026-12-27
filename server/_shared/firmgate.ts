// The console's switches, checked at the door of every function that writes a firm's data with the service role on a
// person's request (console phase 1b, 27-Oct-2026; migration 118). The database refuses a paused firm's writes through
// can_write() and its posting to Tally through console_post_guard, but a function using the service role skips both, so
// each one asks here first:
//   firms.status      'active' | 'suspended' | 'closed'  (suspended or closed: the firm is read-only)
//   clients.status    'active' | 'deactivated'           (a switched-off company: no uploads, no posting)
//   subscriptions.status (billing, migration 119)        read_only, paused or cancelled: the firm is read-only too
//                                                        (integ-console); past_due and trial do not block anything
// Answer: null (go ahead) or {status: 403, reason, error} in plain words, the same words the app shows.
// Before migration 118 runs the columns are missing: the read fails and the answer is null (as before). Any other failure
// to read is also null, logged: the database's own guards still hold for everything that goes through can_write().
export type Gate = { status: number; reason: "firm_paused" | "company_off" | "billing_read_only" | "billing_paused" | "billing_cancelled"; error: string };
export type Read = (table: "firms" | "clients" | "subscriptions" | "members" | "member_clients", cols: string, eq: Record<string, string>) => Promise<any | null>;
const BILLING_BLOCKS = new Set(["read_only", "paused", "cancelled"]);

export const pausedWords = (reason?: string | null) =>
  "Your firm's FinCom account is paused" + (reason ? ": " + String(reason).slice(0, 300) : "") + ". You can still view your work. Contact FinCom.";
export const billingWords = (stage: string) =>
  stage === "paused" ? "Your firm's FinCom account is paused: the monthly fee is unpaid. Add credit or enter a coupon in Settings › Plan and credit to open it again."
  : stage === "cancelled" ? "Your firm's FinCom subscription is cancelled, so FinCom is read-only. Contact FinCom, or enter a coupon in Settings › Plan and credit."
  : "Your firm's FinCom account is read-only: the monthly fee could not be taken. Add credit or enter a coupon in Settings › Plan and credit.";
export const companyOffWords = (name?: string | null, reason?: string | null) =>
  (name ? String(name).slice(0, 120) : "This company") + " is switched off by FinCom" + (reason ? ": " + String(reason).slice(0, 300) : "") +
  ". You can still view its work; uploads and posting to Tally are off.";

// a PostgREST reader: rest(path, token) gives the rows (and throws on an error answer), as the functions' own helpers do
export const viaRest = (rest: (path: string, token: string) => Promise<any>, token: string): Read => async (t, cols, eq) => {
  const f = Object.entries(eq).map(([k, v]) => "&" + k + "=eq." + encodeURIComponent(v)).join("");
  const rows = await rest("/rest/v1/" + t + "?select=" + cols + f + "&limit=1", token);
  return Array.isArray(rows) ? rows[0] || null : null;
};
// a supabase-js client (the service role's)
// deno-lint-ignore no-explicit-any
export const viaClient = (db: any): Read => async (t, cols, eq) => {
  let q = db.from(t).select(cols);
  for (const [k, v] of Object.entries(eq)) q = q.eq(k, v);
  const { data, error } = await q.maybeSingle();
  if (error) throw new Error(error.message || String(error));
  return data || null;
};

export async function firmGate(read: Read, firm: string, client?: string | null): Promise<Gate | null> {
  if (!firm) return null;
  const quiet = (e: unknown) => {
    const m = String((e as Error)?.message || e);
    if (!/status|does not exist|42703|PGRST204|schema cache/i.test(m)) console.error("firmGate: could not read the firm's status", m.slice(0, 200));
    return null;
  };
  // both at once (one round trip, not two: the functions count their waves before the AI); each failure on its own
  const [f, c, s] = await Promise.all([read("firms", "status,status_reason", { id: firm }).catch(quiet),
    client ? read("clients", "name,status,status_reason", { firm_id: firm, id: String(client) }).catch(quiet) : Promise.resolve(null),
    read("subscriptions", "status", { firm_id: firm }).catch(quiet)]);
  if (f && f.status && f.status !== "active") return { status: 403, reason: "firm_paused", error: pausedWords(f.status_reason) };
  if (s && typeof s.status === "string" && BILLING_BLOCKS.has(s.status)) {
    return { status: 403, reason: ("billing_" + s.status) as Gate["reason"], error: billingWords(s.status) };
  }
  if (c && c.status && c.status !== "active") return { status: 403, reason: "company_off", error: companyOffWords(c.name, c.status_reason) };
  return null;
}

// ---------------------------------------------------------------------------------------------------------- sub-users
// Sub-users (PLAN §2, migration 286): an Admin (an active owner) opens every client of the firm; anyone else only the
// clients given to them (member_clients, a live row: taken_at empty). The database refuses a person's own reads and RPCs
// (row level security, assert_client); a function that reads or writes with the service role on a person's request skips
// both, so it asks here, right after firmGate, wherever the request names a client, a book or a GSTIN.
// Call it with the PERSON's id only. No person (the service role, the database's timer, a drop key, the bridge): null.
// Answer: null (go ahead) or {status, reason, error}: 403 not_your_client (also a switched-off or unknown person), or 503
// access_unread when the access could not be read (closed, never open: the service role has no other wall).
// Before migration 286 (no member_clients table) nobody is a sub-user yet: null, as before.
export type ClientGate = { status: number; reason: "not_your_client" | "access_unread"; error: string };
export const notYourClientWords = "This client is not one of yours. Ask your admin for access.";
export const NOT_YOURS: ClientGate = { status: 403, reason: "not_your_client", error: notYourClientWords };
export const UNREAD: ClientGate = { status: 503, reason: "access_unread", error: "Your access to this client could not be checked just now. Try again in a moment." };
const NO_TABLE = /member_clients.*does not exist|42P01|PGRST205|Could not find the table/i;
const said = (e: unknown) => String((e as Error)?.message || e);
const unread = (e: unknown) => { console.error("clientGate: could not read the person's access", said(e).slice(0, 200)); return UNREAD; };

export async function clientGate(read: Read, userId: string | null | undefined, clientId: string | null | undefined): Promise<ClientGate | null> {
  if (!userId || !clientId) return null;
  let m: any;
  try { m = await read("members", "firm_id,role,active", { user_id: String(userId) }); } catch (e) { return unread(e); }
  if (!m || !m.active || !m.firm_id) return NOT_YOURS;
  if (m.role === "owner") return null;
  let g: any;
  try { g = await read("member_clients", "taken_at", { firm_id: String(m.firm_id), user_id: String(userId), client_id: String(clientId) }); }
  catch (e) { return NO_TABLE.test(said(e)) ? null : unread(e); }
  return g && !g.taken_at ? null : NOT_YOURS;
}

// many rows (eq: a value, or a list for "in"): for the GSTIN lists of gst-taxpro and gst-2b-match
export type Rows = (table: "members" | "member_clients" | "clients", cols: string, eq: Record<string, string | string[]>) => Promise<any[]>;
// shortcut: one read of at most 10,000 rows (PostgREST's max_rows may cap it lower); page it if a firm ever has more clients
export const rowsViaRest = (rest: (path: string, token: string) => Promise<any>, token: string): Rows => async (t, cols, eq) => {
  const f = Object.entries(eq).map(([k, v]) => "&" + k + "=" + (Array.isArray(v) ? "in.(" + v.map((x) => encodeURIComponent('"' + x.replace(/["\\]/g, "") + '"')).join(",") + ")" : "eq." + encodeURIComponent(v))).join("");
  const rows = await rest("/rest/v1/" + t + "?select=" + cols + f + "&limit=10000", token);
  return Array.isArray(rows) ? rows : [];
};
// deno-lint-ignore no-explicit-any
export const rowsViaClient = (db: any): Rows => async (t, cols, eq) => {
  let q = db.from(t).select(cols);
  for (const [k, v] of Object.entries(eq)) q = Array.isArray(v) ? q.in(k, v) : q.eq(k, v);
  const { data, error } = await q.limit(10000);
  if (error) throw new Error(error.message || String(error));
  return data || [];
};

// the GSTINs a person may open (as my_gstins(): clients.gstin of their clients, upper case), or null for every one: an
// Admin, no person, or before migration 286. Throws when it cannot be read (the caller answers 503, never "all")
export async function myGstins(rows: Rows, userId: string | null | undefined): Promise<Set<string> | null> {
  if (!userId) return null;
  const m = (await rows("members", "firm_id,role,active", { user_id: String(userId) }))[0];
  if (!m || !m.active || !m.firm_id) return new Set();
  if (m.role === "owner") return null;
  let given: any[];
  try { given = await rows("member_clients", "client_id,taken_at", { firm_id: String(m.firm_id), user_id: String(userId) }); }
  catch (e) { if (NO_TABLE.test(said(e))) return null; throw e; }
  const ids = given.filter((g) => g && !g.taken_at).map((g) => String(g.client_id));
  if (!ids.length) return new Set();
  const cs = await rows("clients", "id,gstin", { firm_id: String(m.firm_id), id: ids });
  return new Set(cs.map((c) => String(c.gstin || "").trim().toUpperCase()).filter(Boolean));
}
export async function gstinGate(rows: Rows, userId: string | null | undefined, gstin: string | null | undefined): Promise<ClientGate | null> {
  if (!userId || !gstin) return null;
  let mine: Set<string> | null;
  try { mine = await myGstins(rows, userId); } catch (e) { return unread(e); }
  return !mine || mine.has(String(gstin).trim().toUpperCase()) ? null : NOT_YOURS;
}
