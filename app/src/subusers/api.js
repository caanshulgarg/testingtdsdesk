// Sub-users: every call to the server, in one place (PLAN §2), so a name can be changed here alone once the database work
// (branch next-subusers-db) and the admin function land. The server's rules are the real guard; the screens only hide.
//   tables  members (unchanged), member_clients (read; no write grant), access_asks (a sub-user's "Ask your admin"),
//           activity (sign-ins; a client's recent work)
//   rpc     my_clients() -> setof text
//   admin   invite_person {client_ids}, set_person {role}, set_clients {email, add, remove}
//   errors  42501 not_your_client (src/js/27 Cloud.api / Cloud.fn send "fincom:not-your-client")
const enc = encodeURIComponent;
const ids = (r) => (Array.isArray(r) ? r.map((x) => (x && typeof x === "object" ? x.my_clients || x.client_id || x.id : x)).filter(Boolean).map(String) : null);

export const api = {
  people: () => Cloud.api("members?select=user_id,name,email,role,active&order=name"),
  grants: () => Cloud.api("member_clients?select=user_id,client_id,given_by,given_at"),
  // the last sign-in of each person (activity "signin", as 43-two-step.js writes it)
  seen: () => Cloud.api("activity?select=user_id,at&what=eq.signin&order=at.desc&limit=500"),
  recent: (cid) => Cloud.api("activity?select=user_id,at,what,detail&client_id=eq." + enc(cid) + "&order=at.desc&limit=8"),
  // null when the answer is not a list (the function not there yet): nothing is cleared on a doubt
  myClients: () => Cloud.rpc("my_clients").then(ids),
  invite: (p) => Cloud.fn("admin", { action: "invite_person", redirect: location.origin + location.pathname, email: p.email, name: p.name, role: p.role, client_ids: p.clientIds }),
  setRole: (email, role) => Cloud.fn("admin", { action: "set_person", email, role }),
  setClients: (email, add, remove) => Cloud.fn("admin", { action: "set_clients", email, add, remove }),
  // firm_id and user_id are the server's to check (RLS); sent because the table has no defaults for them
  ask: (cid) => Cloud.api("access_asks", { method: "POST", headers: { Prefer: "return=minimal" }, body: { client_id: cid, firm_id: (S.account && S.account.firm && S.account.firm.id) || Cloud.st.firm, user_id: (Cloud.sess() || {}).user_id } }),
};
