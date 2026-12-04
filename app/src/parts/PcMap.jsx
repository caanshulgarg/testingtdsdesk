// Help & support's map of the computers' labels to their names (next-fix-no-names: the one place the names are shown, so
// support can match "Computer 2" in a page or a note to the computer it is). Closed until asked (S.tallyMore.pcmap). The
// owner sees every computer of the firm with its logins; a member of staff only their own computer and their own login
// (next-tally-own-status: never another person's). On the Tally page's For support and on the Help page; "Which computer
// is this?", or a label itself, opens a small box for that one computer (lib/pcLabels.js pcWho).
import { pcCtx, pcMap } from "../lib/pcLabels.js";

const isOwner = () => !!(S.account && S.account.me && S.account.me.role === "owner");
const lc = (s) => String(s || "").split("\\").pop().split("@")[0].trim().toLowerCase();
export default function PcMap({ where = "tally" }) {
  if (typeof TCloud !== "object" || !TCloud.on()) return null;
  const c = pcCtx(), owner = isOwner();
  let me = ""; try { me = (globalThis.FCOwn && (FCOwn.bridge() || {}).user) || (Bridge.st && Bridge.st.user) || ""; } catch (e) { me = ""; }
  const m = pcMap(c).filter((x) => owner || x.ids.some((id) => id === c.here || id === c.own))
    .map((x) => (owner ? x : Object.assign({}, x, { users: x.users.filter((u) => !!me && lc(u.login) === lc(me)) })));
  if (!m.length) return null;
  const open = !!(S.tallyMore && S.tallyMore.pcmap);
  const flip = () => { S.tallyMore = Object.assign({}, S.tallyMore || {}, { pcmap: !open }); render(); };
  return <div className="tpcmap" data-pc-map={where}>
    <button className="linkbtn" data-more-toggle="pcmap" data-pc-map-toggle="" aria-expanded={open ? "true" : "false"} onClick={flip}>{open ? "Hide the computers' names" : "Which computer is which (names, for support)"}</button>
    {open && <ul className="note" style={{ margin: "4px 0 0", paddingLeft: 18 }}>{m.map((x) => <li key={x.id} data-pc-map-row={x.id} data-pc-map-removed={x.removed ? "" : undefined}>
      {x.word + " = " + (x.pcs[0] || "a computer with no name") + (x.removed ? " (removed)" : "") + (x.note ? " · " + x.note : "")}
      {x.users.length > 0 && <ul style={{ margin: 0, paddingLeft: 16 }}>{x.users.map((u) => <li key={u.login}>{x.word + " · " + (u.as === "your login" ? "your login" : u.as) + " = " + u.login}</li>)}</ul>}</li>)}</ul>}</div>;
}
