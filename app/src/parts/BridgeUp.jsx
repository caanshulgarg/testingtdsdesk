// bridgeup (the owner's approved design, 30-Dec-2026: "download bridge should be upfront and if someone is using older
// version then we should tell this"): this login's own FinCom Bridge against the latest (amber "old", never a block; red
// only "too old to work", lib/bridgeVer.js), and the office's bridges by login, folded to one line, with the owner's short
// name for each login (migration 303). Used by the Tally page (screens/Tally.jsx) and the Tally sign's popover (TallyPop).
import { useState } from "react";
import { ownBridge, bridgesOf } from "../lib/ownBridge.js";
import { verState, officeRows, officeCount, STATE_WORDS, cleanName } from "../lib/bridgeVer.js";
import "./bridgeUp.css";

const DL_ICON = <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 4v11" /><path d="M7 10l5 5 5-5" /><path d="M5 20h14" /></svg>;
// this login's own bridge's version ("" when none of this login's is known)
export const ownVer = () => { try { const b = ownBridge(); return b ? String(b.version || (b.local && b.local.version) || "") : ""; } catch (e) { return ""; } };
const isOwner = () => !!(S.account && S.account.me && S.account.me.role === "owner");

// set: {version, href, file} of the setup on this site. compact: the popover's short words
export function OwnOld({ set, compact }) {
  const v = ownVer(), st = set ? verState(v, set.version) : "";
  if (st !== "old" && st !== "tooold") return null;
  const head = st === "old" ? "Your FinCom Bridge is old (" + v + "). " : "Your FinCom Bridge is too old to work (" + v + "). ";
  return <div className={"bup-old" + (st === "tooold" ? " bad" : "") + (compact ? " compact" : "")} data-bup-old={st} role="status">
    <span className="bup-old-text"><b>{head}</b>{"Install " + set.version + (compact ? "." : " — it keeps your settings and your link to Tally. Takes about a minute.")}</span>
    <a className="btn small bup-old-btn" data-bup-download="" href={set.href} download={set.file}>{DL_ICON}{"Download " + set.version}</a>
  </div>;
}
// the Tally page's top: "For Windows…" and the Download, always; "✓ You have the latest (x)" when this login's is current
export function HaveLatest({ set }) {
  const v = ownVer();
  return set && verState(v, set.version) === "ok" ? <span className="bup-have" data-bup-have="">{"✓ You have the latest (" + v + ")"}</span> : null;
}

const agoW = (at) => {
  const t = Date.parse(String(at || "")); if (!t) return "—";
  const min = Math.max(0, Math.round((Date.now() - t) / 60000));
  return min < 2 ? "now" : min < 60 ? min + " min ago" : typeof fmtDateTime === "function" ? fmtDateTime(t) : new Date(t).toLocaleString();
};
const labelOf = (b) => {
  const P = globalThis.PcName; if (!P || !b.dev) return "";
  try { return b.user ? P.login(b.dev.id, b.user) : P.label(b.dev.id); } catch (e) { return ""; }
};
// a login's own key (two logins given the same name by the owner stay two rows); none known: its label
const keyOf = (b) => { const P = globalThis.PcName; try { return P && P.lcode && b.user && b.dev ? P.lcode(b.user, b.dev.id) : ""; } catch (e) { return ""; } };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function NameCell({ r }) {
  const P = globalThis.PcName, code = r.b.user && P && P.lcode ? P.lcode(r.b.user, r.b.dev.id) : "";
  const [ed, setEd] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const you = r.label === "your login";
  const shown = <>{cap(r.label)}{you && <span className="bup-you">you</span>}</>;
  if (!code || !isOwner() || typeof TCloud !== "object" || !TCloud.rpc) return shown;
  const save = async () => {
    const n = cleanName(ed); if (n == null) { setErr("At most 30 characters, plain words only."); return; }
    setBusy(true); setErr("");
    try { await TCloud.rpc("tally_login_name_set", { p_code: code, p_name: n }); await P.loadNames(true); setEd(null); }
    catch (e) { setErr(String((e && e.message) || e || "Not saved. Try again.")); }
    finally { setBusy(false); }
  };
  if (ed == null) return <>{shown}<button type="button" className="linkbtn bup-name-btn" data-bup-name={code} onClick={() => { setEd(P.loginNames.get(code) || ""); setErr(""); }}>{P.loginNames.get(code) ? "Rename" : "Name"}</button></>;
  return <span className="bup-name-ed">
    <input type="text" maxLength={30} value={ed} aria-label={"Name for Windows login " + code} placeholder={"Windows login " + code} data-bup-name-input={code}
      onChange={(e) => setEd(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") setEd(null); }} autoFocus />
    <button type="button" className="btn small" disabled={busy} data-bup-name-save="" onClick={save}>{busy ? "Saving…" : "Save"}</button>
    <button type="button" className="linkbtn" disabled={busy} onClick={() => setEd(null)}>Cancel</button>
    {err && <span className="note bad" role="alert">{err}</span>}
  </span>;
}

// the office: "FinCom Bridge in the office · N up to date · M old" folded; opened, each login. Everyone sees it (versions only)
export function Office({ latest }) {
  const [open, setOpen] = useState(false);
  let rows = []; try { rows = officeRows(bridgesOf(), latest, labelOf, Date.now(), keyOf); } catch (e) { rows = []; }
  if (!rows.length || !latest) return null;
  const n = officeCount(rows);
  const tags = <>{n.ok > 0 && <span className="bup-tag ok">{n.ok + " up to date"}</span>}{n.old > 0 && <span className="bup-tag old">{n.old + " old"}</span>}
    {n.tooold > 0 && <span className="bup-tag bad">{n.tooold + " too old"}</span>}</>;
  return <section className="pane bup-office" data-bup-office="" data-bup-open={open ? "" : undefined}>
    <div className="bup-office-head">
      <b>{open ? "FinCom Bridge on each login" : "FinCom Bridge in the office"}</b>{tags}
      {!open && <span className="note bup-latest">{"· latest is " + latest}</span>}
      <button type="button" className="linkbtn bup-toggle" aria-expanded={open ? "true" : "false"} data-bup-toggle="" onClick={() => setOpen(!open)}>{open ? "Hide ▴" : "See each login ▸"}</button>
    </div>
    {open && <>
      <p className="note bup-help">{"Latest is " + latest + ". Each person opens FinCom in their own Windows login and presses "}<b>{"Download FinCom Bridge " + latest}</b>{" — no administrator needed. A login turns “Up to date” here within a minute of installing."}</p>
      <table className="data bup-table" data-bup-table="">
        <thead><tr><th>Login</th><th>Version</th><th className="bup-heard">Last heard</th><th>State</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.key} data-bup-row={r.state || "unknown"}>
          <td><NameCell r={r} /></td><td>{r.version || "—"}</td><td className="bup-heard">{agoW(r.at)}</td>
          <td><span className={"bup-tag " + ({ ok: "ok", old: "old", tooold: "bad" }[r.state] || "")}>{STATE_WORDS[r.state]}</span></td></tr>)}</tbody>
      </table></>}
  </section>;
}
