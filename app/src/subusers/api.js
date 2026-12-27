// Sub-users: every call to the server, in one place (PLAN §2), so a name can be changed here alone once the database work
// (branch next-subusers-db) and the admin function land. The server's rules are the real guard; the screens only hide.
// The contract as written on next-subusers-db (migrations 286, 289) and next-subusers-fn (functions/admin):
//   tables  members (unchanged), member_clients (read only; taken_at set = taken away, the row is kept),
//           access_asks (read only: Admins all, a sub-user their own), activity (sign-ins; a client's recent work),
//           tally_post_jobs (+ access_held_at, access_held_why: held for an Admin, migration 289)
//   rpc     my_clients() -> setof text; access_ask(p_client) -> {ok, asked|already, error};
//           tally_post_access_send(p_job) -> {ok, error} (Admin only); tally_post_cancel(p_id) (existing)
//           access_ask_dismiss(p_ask) -> {ok, error} (Admin only, migration 290; a give answers asks by itself)
//   admin   invite_person {email, name, role, client_ids, redirect}, set_person {email, role},
//           set_clients {email, add, remove} -> {ok, given, taken}
//   errors  42501 not_your_client (src/js/27 Cloud.api / Cloud.fn send "fincom:not-your-client"); the admin function's
//           reason not_ready (migration 286 not run), last_admin, own_access
const enc = encodeURIComponent;
const said = (r) => { if (r && r.ok === false) throw new Error(r.error || "That did not go through. Try again."); return r; };
const ids = (r) => (Array.isArray(r) ? r.map((x) => (x && typeof x === "object" ? x.my_clients || x.client_id || x.id : x)).filter(Boolean).map(String) : null);

export const api = {
  people: () => Cloud.api("members?select=user_id,name,email,role,active&order=name"),
  grants: () => Cloud.api("member_clients?select=user_id,client_id,given_by,given_at&taken_at=is.null"),
  // the last sign-in of each person (activity "signin", as 43-two-step.js writes it)
  seen: () => Cloud.api("activity?select=user_id,at&what=eq.signin&order=at.desc&limit=500"),
  recent: (cid) => Cloud.api("activity?select=user_id,at,what,detail&client_id=eq." + enc(cid) + "&order=at.desc&limit=8"),
  // null when the answer is not a list (the function not there yet): nothing is cleared on a doubt
  myClients: () => Cloud.rpc("my_clients").then(ids),
  invite: (p) => Cloud.fn("admin", { action: "invite_person", redirect: location.origin + location.pathname, email: p.email, name: p.name, role: p.role, client_ids: p.clientIds }),
  setRole: (email, role) => Cloud.fn("admin", { action: "set_person", email, role }),
  setClients: (email, add, remove) => Cloud.fn("admin", { action: "set_clients", email, add, remove }),
  // access_asks has no insert grant: the function writes it (it answers ok: false with its reason, e.g. 20 already waiting)
  ask: (cid) => Cloud.rpc("access_ask", { p_client: cid }).then(said),
  // open asks only (answered_at null): a give or an Admin's Dismiss answers them for every Admin (migration 290)
  asks: () => Cloud.api("access_asks?select=id,user_id,client_id,asked_at&answered_at=is.null&order=asked_at.desc&limit=50"),
  // postings held for an Admin (migration 289): the column, never the message
  held: () => Cloud.api("tally_post_jobs?select=id,client_id,company,n,created_by,created_at,access_held_at,access_held_why&status=eq.waiting&access_held_at=not.is.null&order=access_held_at.desc&limit=200"),
  // ok: false only when it was answered already (another Admin, or a give): gone from the bell either way
  dismiss: (id) => Cloud.rpc("access_ask_dismiss", { p_ask: id }),
  send: (id) => Cloud.rpc("tally_post_access_send", { p_job: id }).then(said),
  cancel: (id) => Cloud.rpc("tally_post_cancel", { p_id: id }).then(said),
  // before taking clients from a person: their last work on them, and their postings still waiting
  lastWork: (uid, cids) => Cloud.api("activity?select=at&user_id=eq." + enc(uid) + "&client_id=in.(" + cids.map(enc).join(",") + ")&order=at.desc&limit=1").then((r) => ((r || [])[0] || {}).at || null),
  waiting: (uid, cids) => Cloud.api("tally_post_jobs?select=id&created_by=eq." + enc(uid) + "&client_id=in.(" + cids.map(enc).join(",") + ")&status=eq.waiting").then((r) => (r || []).length),
};
