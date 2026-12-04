// What Upload statement did, said once per file and kept until dismissed (owner, 04-Dec-2026: "When I uploaded the registry
// copy in bank statement, it did not reply anything.. it remains blank ... It should answer clearly"). At the top of the
// Bank page in both looks and on every Bank tab: while a file is read, its progress ("Reading <file>… page 3 of 12"); then,
// in the same place, one card per file with the file's name, what FinCom did or why not, and the one next step. The cards
// and their actions: src/js/96-bank-upload-say.js (b.say, bankSayAct). fail: the classic tools for a statement no reader
// could follow (screens/Bank.jsx LastFail: try again with another reader, copy details, choose the columns).
import { useState } from "react";
import "./uploadSay.css";

const ICON = { ok: "✓", warn: "!", bad: "✕", info: "i" };

function PwBox({ c, run }) {
  const [v, setV] = useState("");
  const go = (ev) => { ev.preventDefault(); run(v); };
  return <form className="up-pw" onSubmit={go}>
    <label>Password <input type="password" autoComplete="off" data-upsay-pw="" value={v} onChange={(e) => setV(e.target.value)} aria-label={"Password of " + c.file} /></label>
    <button type="submit" className="btn small primary" data-upsay-act="0">{c.acts[0] ? c.acts[0].label : "Open"}</button>
  </form>;
}

function Card({ b, c, fail }) {
  const act = (i, arg) => () => bankSayAct(b, c.id, i, arg);
  const shut = <button type="button" className="up-x" data-upsay-x="" aria-label={"Dismiss the message about " + c.file} title="Dismiss" onClick={() => bankSayDismiss(b, c.id)}>×</button>;
  if (c.fail && b.lastFail && b.lastFail.file === c.file && fail) return <div className={"up-card up-" + c.tone} data-upsay-card={c.kind} data-upsay-file={c.file}>{fail(b.lastFail)}{shut}</div>;
  return <div className={"up-card up-" + c.tone} data-upsay-card={c.kind} data-upsay-file={c.file} role={c.tone === "ok" ? undefined : "alert"}>
    <span className="up-ic" aria-hidden="true">{ICON[c.tone] || "i"}</span>
    <div className="up-body">
      {c.title.indexOf(c.file) < 0 && <p className="up-f">{c.file}</p>}
      <p className="up-t">{c.title}</p>
      {c.text && <p className="up-d">{c.text}</p>}
      {c.pw ? <PwBox c={c} run={(v) => bankSayAct(b, c.id, 0, v)} />
        : c.acts && c.acts.length > 0 && <div className="up-acts">{c.acts.map((a, i) => <button key={i} type="button" data-upsay-act={i}
          className={a.link ? "linkbtn" : "btn small" + (a.primary ? " primary" : "")} onClick={act(i)}>{a.label}</button>)}</div>}
    </div>
    {shut}
  </div>;
}

export default function UploadSay({ b, fail }) {
  if (!b || typeof bankSayProgress !== "function") return null;
  const p = bankSayProgress(b), cards = (b.say || []).filter((c) => !c.fail || (b.lastFail && b.lastFail.file === c.file)), sum = bankSaySummary(b);
  if (!p && !cards.length) return null;
  return <section className="up-say" data-upsay="" aria-label="Upload statement" aria-live="polite">
    {p && <div className="up-card up-prog" data-upsay-prog="" role="status">
      <span className="up-spin" aria-hidden="true" />
      <div className="up-body"><p className="up-t">{p.title}{p.of && <span className="up-of"> · {p.of}</span>}</p>{p.detail && <p className="up-d" data-upsay-step="">{p.detail}</p>}</div>
    </div>}
    {sum && <p className="up-sum" data-upsay-sum="">{sum}.</p>}
    {cards.map((c) => <Card key={c.id} b={b} c={c} fail={fail} />)}
    {cards.length > 1 && !p && <button type="button" className="linkbtn up-all" data-upsay-all="" onClick={() => bankSayDismiss(b, "")}>Dismiss all</button>}
  </section>;
}
