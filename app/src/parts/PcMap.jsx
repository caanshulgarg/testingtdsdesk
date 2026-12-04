// Help & support's map of the computers' labels to their names (next-fix-no-names: the one place the names are shown, so
// support can match "Computer 2" in a page or a note to the computer it is). Closed until asked (S.tallyMore.pcmap). The
// owner sees every computer of the firm with its logins; a member of staff only their own computer and their own login
// (next-tally-own-status: never another person's). On the Tally page's For support and on the Help page; "Which computer
// is this?" beside a label opens it (src/js/49 pcMapOpen).
import { pcCtx, pcMap } from "../lib/pcLabels.js";

const isOwner = () => !!(S.account && S.account.me && S.account.me.role === "owner");
const lc = (s) => String(s || "").split("\\").pop().split("@")[0].trim().toLowerCase();
export default function PcMap({ where = "tally" }) {
  if (typeof TCloud !== "object" || !TCloud.on()) return null;
  const c = pcCtx(), owner = isOwner();
  let me = ""; try { me = (globalThis.FCOwn && (FCOwn.bridge() || {}).user) || (Bridge.st && Bridge.st.user) || ""; } catch (e) { me = ""; }
  const m = pcMap(c).filter((x) => owner || (!!x.id && (x.id === c.here || x.id === c.own)))
    .map((x) => (owner ? x : Object.assign({}, x, { users: x.users.filter((u) => !!me && lc(u) === lc(me)) })));
  if (!m.length) return null;
  const open = !!(S.tallyMore && S.tallyMore.pcmap);
  const flip = () => { S.tallyMore = Object.assign({}, S.tallyMore || {}, { pcmap: !open }); render(); };
  return <div className="tpcmap" data-pc-map={where}>
    <button className="linkbtn" data-more-toggle="pcmap" data-pc-map-toggle="" aria-expanded={open ? "true" : "false"} onClick={flip}>{open ? "Hide the computers' names" : "Which computer is which (names, for support)"}</button>
    {open && <ul className="note" style={{ margin: "4px 0 0", paddingLeft: 18 }}>{m.map((x) => <li key={x.id} data-pc-map-row={x.id}>
      {x.word + " = " + (x.pcs[0] || "a computer with no name") + (x.users.length ? " (Windows login" + (x.users.length === 1 ? " " : "s ") + x.users.join(", ") + ")" : "")}</li>)}</ul>}</div>;
}
