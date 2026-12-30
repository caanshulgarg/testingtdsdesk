// Sub-users (PLAN §4, mockups a–f): the People list, Add person, Give clients (Settings › Sign-in and people, Admins only),
// a client's People section (Client setup › People), the no-access page, the "your N clients" lines, and the clearing of
// this device's copy of a client no longer given to the person; for an Admin, the postings held when access was taken
// (D3: the bell and the Tally page, Send / Cancel), the access asks (the bell, Give / Dismiss) and the warning before a
// client is taken from someone. Drawn only while the "subusers" flag is on (gate.js).
// Every server call is in api.js.
import { useEffect, useState } from "react";
import ListTable from "../parts/ListTable.jsx";
import { api } from "./api.js";
import { isAdmin } from "./gate.js";
import "./sub.css";

const ROLE = { owner: "Admin", staff: "Sub-user", readonly: "Sub-user · look only" };
const nm = (p) => (p && (p.name || p.email)) || "Someone";
const first = (p) => nm(p).split(/[\s@]/)[0];
const ini = (p) => nm(p).split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
const tone = (p) => 1 + ([...String(p.email || p.name || "")].reduce((a, c) => a + c.charCodeAt(0), 0) % 5);
const Av = ({ p }) => <span className={"su-av su-a" + tone(p)} aria-hidden="true">{ini(p)}</span>;
const myId = () => (Cloud.sess() || {}).user_id || "";
const clientsAll = () => Object.values(S.companies || {}).filter((c) => c && !c.deleted).sort((a, b) => String(a.name).localeCompare(String(b.name)));
const admins = (people) => (people || []).filter((p) => p.role === "owner" && p.active !== false);
const err = (e) => toast((e && e.message) || "That did not go through. Try again.");
const when = (s) => {
  if (!s) return "";
  const d = new Date(s), days = Math.floor((Date.now() - d) / 864e5);
  return days < 1 && d.getDate() === new Date().getDate() ? "Today " + d.toTimeString().slice(0, 5) : days < 2 ? "Yesterday" : days < 30 ? days + " days ago" : fmtDate(String(s).slice(0, 10));
};
function pill(p, seen) {
  if (p.active === false) return ["Switched off", "off"];
  if (!seen[p.user_id] && p.user_id !== myId()) return ["Invited · waiting", "wait"];
  return [ROLE[p.role] || p.role, p.role === "owner" ? "admin" : p.role === "readonly" ? "look" : "sub"];
}
const Pill = ({ p, seen }) => { const [w, k] = pill(p, seen); return <span className={"tag su-pill su-" + k} data-su-role={k}>{w}</span>; };

// people, who has which client, and when each last signed in: read when the screen opens, again after a change
function useFirm() {
  const [d, setD] = useState(null), [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    Promise.all([api.people(), api.grants(), api.seen().catch(() => [])]).then(([people, grants, seen]) => {
      const s = {}; (seen || []).forEach((r) => { if (!s[r.user_id]) s[r.user_id] = r.at; });
      if (live) setD({ people: people || [], grants: grants || [], seen: s });
    }, (e) => live && setD({ error: (e && e.message) || "Could not read the people of the firm." }));
    return () => { live = false; };
  }, [n]);
  return [d, () => setN((x) => x + 1)];
}
const given = (d, uid) => new Set(d.grants.filter((g) => g.user_id === uid).map((g) => g.client_id));
const holders = (d, cid) => d.grants.filter((g) => g.client_id === cid).map((g) => d.people.find((p) => p.user_id === g.user_id)).filter((p) => p && p.active !== false);

function Head({ title, sub, back }) {
  return <div className="su-head"><button type="button" className="btn small" data-su-back="" onClick={back}>← Back</button>
    <div><h2>{title}</h2>{sub && <span className="note">{sub}</span>}</div></div>;
}
const go = (v) => { S.suView = v; render(); window.scrollTo(0, 0); };

/* ---------------------------------------------------------------- (a) People, (b) Add person, (c) Give clients */
export function PeopleAdmin() {
  const [d, reload] = useFirm(), v = S.suView || {};
  if (!d) return <p className="note" data-su-loading="">Reading the people of the firm…</p>;
  if (d.error) return <p className="bk-alert warn" data-su-error="">{d.error}</p>;
  if (v.k === "add") return <AddPerson d={d} done={() => { go(null); reload(); }} />;
  const who = v.k === "give" && d.people.find((p) => p.email === v.email);
  if (who) return <GiveClients d={d} p={who} reload={reload} />;
  return <PeopleList d={d} />;
}

function PeopleList({ d }) {
  const all = clientsAll(), seen = d.seen;
  const nobody = all.filter((c) => !holders(d, c.id).length).length;
  const count = (p) => (p.active === false ? 0 : p.role === "owner" ? "All " + all.length : given(d, p.user_id).size);
  const subs = d.people.filter((p) => p.role !== "owner" && p.active !== false).length, adm = admins(d.people).length;
  return <div className="su" data-su-people="">
    <div className="su-intro"><p className="note">Admins see every client. A sub-user sees only the clients you give them. Only an Admin can add people, change roles and give clients.</p>
      <button type="button" className="btn primary" data-su-add="" onClick={() => go({ k: "add" })}>+ Add person</button></div>
    <ListTable name="suPeople" className="data su-people" rows={d.people} rowKey={(p) => p.user_id || p.email} unit={["person", "people"]}
      rowProps={(p) => (p.role !== "owner" && p.active !== false ? { "data-su-person": p.email, className: "rowlink", onClick: () => go({ k: "give", email: p.email }) } : { "data-su-person": p.email, style: p.active === false ? { opacity: 0.6 } : undefined })}
      cols={[
        { k: "name", role: "party", label: "Person", v: (p) => nm(p), cell: (p) => <span className="su-pr"><Av p={p} /><span><b>{nm(p)}{p.user_id === myId() && <span className="note"> (you)</span>}</b><span className="note">{p.email}</span></span></span> },
        { k: "role", role: "status", label: "Role", v: (p) => pill(p, seen)[0], cell: (p) => <Pill p={p} seen={seen} /> },
        { k: "cl", label: "Clients", cls: "n", v: (p) => String(count(p)), cell: (p) => { const c = count(p); return <b>{typeof c === "number" && c ? c + (c === 1 ? " client" : " clients") : c}</b>; } },
        { k: "seen", label: "Last active", v: (p) => seen[p.user_id] || "", cell: (p) => <span className="note">{p.user_id === myId() ? "Now" : seen[p.user_id] ? when(seen[p.user_id]) : "Not yet signed in"}</span> },
        { k: "ac", role: "act", cell: (p) => p.role !== "owner" && p.active !== false && <button type="button" className="btn small" data-su-open={p.email} onClick={(e) => { e.stopPropagation(); go({ k: "give", email: p.email }); }}>Clients ›</button> },
      ]} />
    <p className="note" data-su-foot="">{d.people.length + " people · " + adm + (adm === 1 ? " admin" : " admins") + " · " + subs + (subs === 1 ? " sub-user" : " sub-users") + ". "}
      Open a person to give or take clients or change their role.{nobody ? " " + nobody + (nobody === 1 ? " client has" : " clients have") + " nobody but the Admins." : ""}</p>
  </div>;
}

// the list of clients with a tick each (Add person, Give clients); note(c) is the line under the name
function Pick({ list, on, flip, note }) {
  return <div className="su-list" role="list">{list.map((c) => <label key={c.id} className="su-it" role="listitem" data-su-client={c.id}>
    <input type="checkbox" checked={on.has(c.id)} onChange={() => flip(c.id)} aria-label={c.name} />
    <span className="su-nm"><b>{c.name}</b><span className="note">{note(c)}</span></span></label>)}
    {!list.length && <p className="note su-none">No client matches.</p>}</div>;
}
const findIn = (list, q) => { const f = q.trim().toLowerCase(); return f ? list.filter((c) => [c.name, c.gstin, c.pan].some((x) => String(x || "").toLowerCase().includes(f))) : list; };
const Find = ({ q, setQ }) => <input type="search" className="su-find" placeholder="Search name, GSTIN or PAN" aria-label="Search clients" value={q} onChange={(e) => setQ(e.target.value)} />;

function AddPerson({ d, done }) {
  const [f, setF] = useState({ name: "", email: "", admin: false, work: true }), [on, setOn] = useState(new Set()), [q, setQ] = useState(""), [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const flip = (id) => { const n = new Set(on); n.has(id) ? n.delete(id) : n.add(id); setOn(n); };
  const send = () => {
    const email = f.email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return toast("Type the person’s email address.");
    if (d.people.some((p) => String(p.email).toLowerCase() === email.toLowerCase())) return toast(email + " is already in the firm. Open them in the list to give clients.");
    setBusy(true);
    api.invite({ email, name: f.name.trim(), role: f.admin ? "owner" : f.work ? "staff" : "readonly", clientIds: f.admin ? [] : [...on] })
      .then((r) => { toast((r && r.note) || "Invite sent to " + email + "."); done(); }, (e) => { setBusy(false); err(e); });
  };
  const n = f.admin ? 0 : on.size;
  return <div className="su" data-su-addform="">
    <Head title="Add person" sub="Settings › People" back={() => go(null)} />
    <div className="su-card su-narrow">
      <h3>Add a person</h3><p className="note">They get an email with a link to set their own password.</p>
      <div className="su-two"><label className="f"><span>Name</span><input type="text" value={f.name} onChange={set("name")} data-su-name="" /></label>
        <label className="f"><span>Email</span><input type="email" value={f.email} onChange={set("email")} data-su-email="" /></label></div>
      <p className="su-q">What can they see?</p>
      <div className="su-choices" role="radiogroup" aria-label="What can they see?">
        <label className={"su-choice" + (f.admin ? " on" : "")} data-su-choice="admin"><input type="radio" name="su-role" checked={f.admin} onChange={() => setF({ ...f, admin: true })} />
          <span><b>Admin</b><span className="note">Every client. Can add people, change roles and give clients. Billing too.</span></span></label>
        <label className={"su-choice" + (f.admin ? "" : " on")} data-su-choice="sub"><input type="radio" name="su-role" checked={!f.admin} onChange={() => setF({ ...f, admin: false })} />
          <span style={{ flex: 1 }}><b>Sub-user</b><span className="note">Only the clients you give them. Cannot add people or see billing.</span>
            {!f.admin && <span className="su-tog"><span><b>Can change work</b><span className="note">Off = look only: can open, cannot save or post.</span></span>
              <input type="checkbox" role="switch" aria-label="Can change work" checked={f.work} data-su-work="" onChange={(e) => setF({ ...f, work: e.target.checked })} /></span>}</span></label>
      </div>
      {!f.admin && <><p className="su-q">Give clients now <span className="note">(you can change this later)</span></p>
        <Find q={q} setQ={setQ} />
        <Pick list={findIn(clientsAll(), q)} on={on} flip={flip} note={(c) => c.gstin || "No GSTIN"} /></>}
      <div className="su-row"><button type="button" className="btn primary" disabled={busy} data-su-send="" onClick={send}>{busy ? "Sending…" : "Send invite" + (f.admin ? "" : " · " + n + (n === 1 ? " client" : " clients"))}</button>
        <button type="button" className="btn ghost" onClick={() => go(null)}>Cancel</button></div>
      <p className="note">Until they accept, the invite shows as “Invited · waiting”. It lasts 14 days.</p>
    </div>
  </div>;
}

function GiveClients({ d, p, reload }) {
  const all = clientsAll(), had = given(d, p.user_id);
  const [on, setOn] = useState(had), [q, setQ] = useState(""), [show, setShow] = useState("all"), [busy, setBusy] = useState(false), [role, setRole] = useState(null), [warn, setWarn] = useState(false);
  useEffect(() => { setOn(given(d, p.user_id)); }, [d]);
  const others = (c) => holders(d, c.id).filter((x) => x.user_id !== p.user_id);
  const nobody = (c) => !others(c).length && !on.has(c.id);
  const F = { all: () => true, given: (c) => on.has(c.id), not: (c) => !on.has(c.id), nobody };
  const list = findIn(all, q).filter(F[show]);
  const flip = (id) => { const n = new Set(on); n.has(id) ? n.delete(id) : n.add(id); setOn(n); };
  const setMany = (yes) => { const n = new Set(on); list.forEach((c) => (yes ? n.add(c.id) : n.delete(c.id))); setOn(n); };
  const add = all.filter((c) => on.has(c.id) && !had.has(c.id)), rem = all.filter((c) => !on.has(c.id) && had.has(c.id)), n = add.length + rem.length;
  const name = (id) => (S.companies[id] || {}).name || "a client";
  const save = () => { setWarn(false); setBusy(true); api.setClients(p.email, add.map((c) => c.id), rem.map((c) => c.id)).then(() => { setBusy(false); toast("Saved for " + first(p) + "."); reload(); }, (e) => { setBusy(false); err(e); }); };
  const also = (c) => { const o = others(c); return o.length ? (on.has(c.id) ? "also " : "") + o.map((x) => first(x) + (x.role === "readonly" ? " (look only)" : d.seen[x.user_id] ? "" : " (invited)")).join(", ") : ""; };
  const note = (c) => { const a = also(c); return <>{c.gstin || "No GSTIN"}{a ? " · " + a : nobody(c) ? <> · <span className="su-warn">nobody has it</span></> : null}</>; };
  const chip = (k, w, c) => <button type="button" className={"tag su-chip" + (show === k ? " on" : "")} aria-pressed={show === k} data-su-filter={k} onClick={() => setShow(k)}>{w + " " + c}</button>;
  return <div className="su su-give" data-su-give={p.email}>
    <Head title="Give clients" sub={nm(p)} back={() => go(null)} />
    <div className="su-card su-who"><span className="su-pr"><Av p={p} /><span><b>{nm(p)}</b><span className="note">{p.role === "readonly" ? "Sub-user · look only" : "Sub-user · can change work"}</span></span></span>
      <button type="button" className="btn small" data-su-role-open="" onClick={() => setRole(role ? null : p.role)}>Role</button></div>
    {role && <RoleBox p={p} role={role} setRole={setRole} reload={reload} />}
    <Find q={q} setQ={setQ} />
    <div className="su-count"><span className="note"><b>{on.size + " of " + all.length}</b> given</span>
      <span className="su-row"><button type="button" className="btn small" data-su-all="give" onClick={() => setMany(true)}>Give all</button><button type="button" className="btn small" data-su-all="remove" onClick={() => setMany(false)}>Remove all</button></span></div>
    <div className="su-chips">{chip("all", "All", all.length)}{chip("given", "Given", on.size)}{chip("not", "Not given", all.length - on.size)}{chip("nobody", "Nobody has it", all.filter(nobody).length)}</div>
    <Pick list={list} on={on} flip={flip} note={note} />
    {n > 0 && warn && rem.length > 0 && <div className="su-bar"><TakeWarn p={p} cids={rem.map((c) => c.id)} go={save} keep={() => setWarn(false)} /></div>}
    {n > 0 && !(warn && rem.length) && <div className="su-bar" data-su-bar="" role="region" aria-label="Changes to save"><div style={{ flex: 1, minWidth: 0 }}><b>{n + (n === 1 ? " change" : " changes")}</b>
      <div className="note" data-su-changes="">{add.map((c) => "+ " + name(c.id)).concat(rem.map((c) => "− " + name(c.id))).join(" · ")}</div></div>
      <button type="button" className="btn ghost" data-su-undo="" onClick={() => setOn(new Set(had))}>Undo</button>
      <button type="button" className="btn primary" data-su-save="" disabled={busy} onClick={() => (rem.length ? setWarn(true) : save())}>{busy ? "Saving…" : "Save"}</button></div>}
  </div>;
}

function RoleBox({ p, role, setRole, reload }) {
  const opts = [["owner", "Admin", "Every client, people and billing."], ["staff", "Sub-user", "Their clients only; can change work."], ["readonly", "Sub-user · look only", "Their clients only; can open, cannot save or post."]];
  const save = () => api.setRole(p.email, role).then(() => { toast(first(p) + " is now " + ROLE[role] + "."); setRole(null); go(role === "owner" ? null : S.suView); reload(); }, err);
  return <div className="su-card" data-su-rolebox=""><div className="su-choices" role="radiogroup" aria-label={"Role of " + nm(p)}>{opts.map(([k, w, t]) =>
    <label key={k} className={"su-choice" + (role === k ? " on" : "")}><input type="radio" name="su-r" checked={role === k} onChange={() => setRole(k)} /><span><b>{w}</b><span className="note">{t}</span></span></label>)}</div>
    <div className="su-row"><button type="button" className="btn primary small" disabled={role === p.role} onClick={save}>Save role</button><button type="button" className="btn ghost small" onClick={() => setRole(null)}>Cancel</button></div></div>;
}

/* ---------------------------------------------------------------- (d) a client's People */
export function ClientPeople() {
  const co = CO(), [d, reload] = useFirm(), [rec, setRec] = useState(null), [pick, setPick] = useState(""), [take, setTake] = useState(null);
  useEffect(() => { api.recent(co.id).then(setRec, () => setRec([])); }, [co.id]);
  if (!d) return <p className="note">Reading who can open this client…</p>;
  if (d.error) return <p className="bk-alert warn">{d.error}</p>;
  const by = (id) => d.people.find((p) => p.user_id === id), mine = d.grants.filter((g) => g.client_id === co.id);
  const can = d.people.filter((p) => p.role !== "owner" && p.active !== false && !mine.some((g) => g.user_id === p.user_id));
  const change = (p, add) => api.setClients(p.email, add ? [co.id] : [], add ? [] : [co.id]).then(() => { toast(add ? "Given to " + first(p) + "." : "Taken from " + first(p) + "."); setPick(""); setTake(null); reload(); }, err);
  return <div className="su su-cp" data-su-client-people={co.id}>
    <div className="su-card"><h3>Who can open this client</h3><p className="note">Admins always can. Others only if given here or on their own page.</p>
      <div className="su-list">{admins(d.people).map((p) => <div key={p.user_id} className="su-it" data-su-holder={p.email}><Av p={p} /><span className="su-nm"><b>{nm(p)}</b><span className="note">Admin · every client</span></span><span className="tag su-pill su-admin">Admin</span></div>)}
        {mine.map((g) => { const p = by(g.user_id); if (!p) return null; const giver = by(g.given_by);
          return <div key={g.user_id} className="su-it" data-su-holder={p.email}><Av p={p} /><span className="su-nm"><b>{nm(p)}</b><span className="note">{"Given " + (g.given_at ? fmtDate(String(g.given_at).slice(0, 10)) : "") + (giver ? " by " + first(giver) : "")}</span></span>
            <span className={"tag su-pill " + (p.role === "readonly" ? "su-look" : "su-sub")}>{p.role === "readonly" ? "Look only" : "Can change"}</span>
            <button type="button" className="btn small su-danger" data-su-remove={p.email} onClick={() => setTake(p)}>Remove</button></div>; })}</div>
      {take && <TakeWarn p={take} cids={[co.id]} go={() => change(take, false)} keep={() => setTake(null)} />}
      {can.length > 0 && <div className="su-row" style={{ marginTop: 12 }}>
        <select aria-label="Give to a person" value={pick} onChange={(e) => setPick(e.target.value)} data-su-give-pick=""><option value="">Pick a person…</option>{can.map((p) => <option key={p.user_id} value={p.email}>{nm(p)}</option>)}</select>
        <button type="button" className="btn primary" disabled={!pick} data-su-give-to="" onClick={() => change(can.find((p) => p.email === pick), true)}>+ Give to a person</button></div>}
    </div>
    <div className="su-card"><h3>Recent work, by person</h3><p className="note">Every change carries who did it.</p>
      {rec == null ? <p className="note">Reading…</p> : !rec.length ? <p className="note">Nothing yet.</p> :
        <div className="su-list">{rec.map((r, i) => { const p = by(r.user_id) || {}; return <div key={i} className="su-it"><Av p={p} /><span className="su-nm"><b>{r.detail || r.what}</b><span className="note">{first(p) + " · " + when(r.at)}</span></span></div>; })}</div>}
    </div>
  </div>;
}

/* ---------------------------------------------------------------- (e) the lines, (f) no access */
const adminName = () => { const a = admins(Cloud.st.members)[0]; return a ? first(a) : ""; };
export function SubLine({ where }) {
  const n = clientsAll().length, w = n + (n === 1 ? " client" : " clients"), a = adminName();
  if (where === "today") return <p className="note su-line" data-su-line="today">Counts are for <b>your {w}</b> only.</p>;
  return <p className="su-banner" data-su-line="clients" role="status">You see the <b>{w}</b> {a ? a + " gave" : "given to"} you. Ask an Admin for more.</p>;
}

export function NoAccess() {
  const x = S.noAccess || {}, [asked, setAsked] = useState(false), a = admins(Cloud.st.members)[0];
  const ask = () => api.ask(x.cid).then(() => setAsked(true), err);
  return <div className="su su-lock su-card" data-su-noaccess="">
    <div className="su-lock-ic" aria-hidden="true"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg></div>
    <h3>{x.taken ? "Your access to this client was taken away" : "You don’t have this client"}</h3>
    <p className="note">{x.taken ? "An Admin took this client from you. Its copy on this device has been cleared. Anything you sent to Tally for it that had not gone yet is held for an Admin, who sends it on or cancels it." : "This client is not one of yours. Ask your admin for access."}</p>
    <div className="su-stack">
      {x.cid && (asked ? <p className="bk-alert" data-su-asked="">Asked. {a ? first(a) : "Your admin"} gets a note to give it to you.</p>
        : <button type="button" className="btn primary" data-su-ask="" onClick={ask}>{"Ask " + (a ? first(a) + " (Admin)" : "your admin") + " for access"}</button>)}
      <button type="button" className="btn" data-su-home="" onClick={() => { S.noAccess = null; navHome("clients"); }}>Back to my clients</button></div>
    <p className="note su-small">FinCom does not show you its name or any of its data, and none of it is kept on this device.</p>
  </div>;
}

/* ---------------------------------------------------------------- this device's copy */
// keys only (never the records) of this browser's database, those that pass test, from prefix on
const keys = (test, prefix = "") => IDBStore.run((db) => new Promise((ok, no) => {
  const out = [], q = db.transaction("docs").objectStore("docs").openKeyCursor(prefix ? IDBKeyRange.bound(prefix, prefix + "\uffff") : undefined);
  q.onsuccess = () => { const c = q.result; if (c) { if (test(String(c.key))) out.push(c.key); c.continue(); } else ok(out); };
  q.onerror = () => no(q.error);
}));
// every key that belongs to the client: companies/<id>…, file:<id>:…, tcup:<id>:…, the books'
const keysOf = (cid) => { const re = new RegExp("(^|[/:])" + cid.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "([/:]|$)"); return keys((k) => re.test(k)); };
export async function purge(cid) {
  if (!cid) return;
  try { await Books.drop(cid); } catch (e) { /* its keys go below */ }
  if (S.storeKind === "idb") await IDBStore.write((await keysOf(cid)).map((k) => [k, null]));
  delete S.data[cid]; delete S.companies[cid];
  if (S.storeKind === "local") Store.saveLocal();
  if (S.coId === cid) { S.coId = null; if (S.view === "company") S.view = "home"; }
}
// at sign-in and on return: clients this person no longer has. One with changes not yet sent stays (a client they just
// made is theirs once it reaches the server); the server refuses the rest, and lost() then clears it
export async function sweep() {
  const mine = await api.myClients().catch(() => null);
  if (!mine) return;
  const keep = new Set(mine), gone = new Set(Object.keys(S.companies || {}).filter((id) => !keep.has(id)));
  if (S.storeKind === "idb") (await keys(() => true, "companies/").catch(() => [])).forEach((k) => { const id = String(k).split("/")[1]; if (id && !keep.has(id)) gone.add(id); });
  let pend = new Set();
  try { pend = new Set((cloudChanges().changes || []).map((r) => r.client_id || (r.kind === "client" ? r.id : ""))); } catch (e) { /* none known */ }
  for (const id of gone) if (!pend.has(id)) await purge(id);
  if (gone.size) render();
}
// 42501 not_your_client: cleared only once the server's own list says the client is not theirs
export async function lost(cid) {
  if (!cid || isAdmin()) return;
  const mine = await api.myClients().catch(() => null);
  if (!mine || mine.includes(cid)) return;
  await purge(cid);
  S.noAccess = { cid, taken: true }; navHome("noaccess");
}

/* ---------------------------------------------------------------- the warning before taking clients from a person */
const ago = (s) => { const m = Math.round((Date.now() - Date.parse(s)) / 60000); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : when(s); };
const coName = (cid) => ((S.companies || {})[cid] || {}).name || "a client";
// "Priya last worked 4 min ago · 2 postings waiting — these will wait for you." (activity and tally_post_jobs, PLAN §3)
export function takeLine(p, cids, at, n) {
  const one = cids.length === 1, f = first(p);
  const a = at === undefined ? "" : at ? f + " last worked " + (one ? "" : "on these ") + ago(at) : f + " has not worked on " + (one ? "it" : "these") + " yet";
  const b = n == null ? "their waiting postings could not be read" : n === 1 ? "1 posting waiting — it will wait for you" : n ? n + " postings waiting — these will wait for you" : "nothing of theirs waiting";
  return [a, b].filter(Boolean).join(" · ").replace(/^./, (c) => c.toUpperCase()) + ".";
}
function TakeWarn({ p, cids, go, keep }) {
  const [w, setW] = useState(null), k = cids.join();
  useEffect(() => { let live = true; setW(null);
    Promise.all([api.lastWork(p.user_id, cids).catch(() => undefined), api.waiting(p.user_id, cids).catch(() => null)]).then(([at, n]) => live && setW({ at, n }));
    return () => { live = false; }; }, [p.user_id, k]);
  return <div className="su-take" role="alertdialog" aria-label={"Take from " + nm(p)} data-su-takewarn={p.email}>
    <b>{"Take " + (cids.length === 1 ? coName(cids[0]) : cids.length + " clients") + " from " + first(p) + "?"}</b>
    <span className="note" data-su-takewarn-line="">{w ? takeLine(p, cids, w.at, w.n) : "Reading what " + first(p) + " last did…"}</span>
    <span className="su-row"><button type="button" className="btn small primary su-take-go" data-su-take-go="" disabled={!w} onClick={go}>Remove</button>
      <button type="button" className="btn small ghost" data-su-take-keep="" onClick={keep}>Keep</button></span></div>;
}

/* ---------------------------------------------------------------- an Admin's: held postings (D3) and access asks */
// read on first need, again when the list of postings changed (Live: CloudJobs.at) or after a minute; a failed read keeps
// the last list (a held posting never drops out of sight on a doubt). A cloud without 289 / 286 answers an error: nothing.
const H = { held: null, asks: null, at: 0, key: "", busy: false, doing: {}, off: new Set() };
const who = (uid) => ((Cloud.st && Cloud.st.members) || []).find((m) => m.user_id === uid);
export function adminLoad(force) {
  const key = typeof CloudJobs === "object" ? String(CloudJobs.at || 0) : "";
  if (H.busy || (!force && H.key === key && Date.now() - H.at < 60000)) return;
  H.busy = true; H.key = key;
  Promise.all([api.held().catch(() => H.held), api.asks().catch(() => H.asks)]).then(([h, a]) => {
    H.held = h ? [].concat(h) : null; H.asks = a ? [].concat(a) : null; H.at = Date.now(); H.busy = false; render();
  });
}
const heldText = (j) => { const n = Number(j.n) || 0; return (n ? n + (n === 1 ? " entry" : " entries") : "A posting") + " for " + coName(j.client_id) + ", made by " + nm(who(j.created_by)) + ", " + (n === 1 || !n ? "is" : "are") + " held for an Admin."; };
const heldWhy = (j) => (j.access_held_why ? j.access_held_why.replace(/\.?$/, ". ") : "") + "Nothing of it was sent to Tally. Send it on, or Cancel it.";
function heldDo(j, send) {
  H.doing[j.id] = true; render();
  (send ? api.send(j.id) : api.cancel(j.id)).then((r) => {
    H.held = (H.held || []).filter((x) => x.id !== j.id);
    toast(send ? "Sent on: it goes to Tally when the Tally computer takes it." : (r && r.warn) || "Cancelled; nothing is sent to Tally. Its entries are ready to post again.");
  }, err).then(() => { delete H.doing[j.id]; if (typeof CloudJobs === "object") CloudJobs.load(true); render(); });
}
const askClear = (a) => (typeof AlertClear === "object" ? AlertClear.item("su-ask:" + a.id, ["su-ask:" + a.id], "Access asked") : null);
const hide = (a) => { H.off.add(a.id); const c = askClear(a); if (c) AlertClear.clear([c]); render(); };
// Dismiss answers the ask on the server (every Admin's bell); a cloud without 290 keeps the old this-device-only hide
function dismiss(a) {
  H.doing["a" + a.id] = true; render();
  api.dismiss(a.id).then(() => hide(a), (e) => (/access_ask_dismiss|PGRST202|schema cache/i.test(String((e && e.message) || e)) ? hide(a) : err(e)))
    .then(() => { delete H.doing["a" + a.id]; render(); });
}
function give(a) {
  const p = who(a.user_id);
  if (!p || p.role === "owner" || p.active === false) return dismiss(a);
  H.doing["a" + a.id] = true; render();
  api.setClients(p.email, [a.client_id], []).then(() => { toast("Given " + coName(a.client_id) + " to " + first(p) + "."); hide(a); }, err).then(() => { delete H.doing["a" + a.id]; render(); });
}
// the bell's items (parts/Bell.jsx, window.FCSubBell): a held posting has no Clear (it stays until Sent or Cancelled,
// "Needs your answer"); an ask too (Give or Dismiss answers it on the server: a Clear only here would hide its next asks)
export function bellItems() {
  adminLoad();
  const out = (H.held || []).map((j) => ({ key: "su-held:" + j.id, sev: "warn", cid: j.client_id, text: heldText(j), fix: heldWhy(j),
    need: "Needs your answer: Send or Cancel", acts: [{ label: "Send", hook: "su-held-send", off: !!H.doing[j.id], run: () => heldDo(j, true) }, { label: "Cancel", hook: "su-held-cancel", off: !!H.doing[j.id], run: () => heldDo(j, false) }] }));
  (H.asks || []).forEach((a) => {
    const c = askClear(a);
    if (H.off.has(a.id) || (c && AlertClear.cleared(c))) return;
    out.push({ key: "su-ask:" + a.id, need: "Needs your answer: Give or Dismiss", sev: "info", cid: a.client_id, text: nm(who(a.user_id)) + " asks for access to " + coName(a.client_id) + ".", fix: "Asked " + ago(a.asked_at) + ".",
      acts: [{ label: "Give", hook: "su-ask-give", off: !!H.doing["a" + a.id], run: () => give(a) }, { label: "Dismiss", hook: "su-ask-dismiss", off: !!H.doing["a" + a.id], run: () => dismiss(a) }] });
  });
  return out;
}
// the Tally page: every held posting of the firm, each with Send and Cancel
export function HeldPosts() {
  useEffect(() => { adminLoad(true); }, []);   // the Tally page opened: read afresh
  adminLoad();
  const list = H.held || [];
  if (!list.length) return null;
  return <section className="su su-card su-held" data-su-held="">
    <h3>{list.length === 1 ? "1 posting is held for you" : list.length + " postings are held for you"}</h3>
    <p className="note">The person who made {list.length === 1 ? "it" : "them"} no longer has the client. Nothing of {list.length === 1 ? "it" : "them"} was sent to Tally.</p>
    <div className="su-list">{list.map((j) => <div key={j.id} className="su-it" data-su-held-job={j.id}>
      <Av p={who(j.created_by) || {}} />
      <span className="su-nm"><b>{coName(j.client_id)}</b><span className="note">{(Number(j.n) ? j.n + (Number(j.n) === 1 ? " entry" : " entries") + " · " : "") + "made by " + first(who(j.created_by)) + " · held " + ago(j.access_held_at)}</span></span>
      <span className="su-row"><button type="button" className="btn small primary" data-su-held-send="" disabled={!!H.doing[j.id]} onClick={() => heldDo(j, true)}>Send</button>
        <button type="button" className="btn small" data-su-held-cancel="" disabled={!!H.doing[j.id]} onClick={() => heldDo(j, false)}>Cancel</button></span></div>)}</div>
  </section>;
}
