// What Upload statement did, said once per file and kept until dismissed (owner, 04-Dec-2026: "When I uploaded the registry
// copy in bank statement, it did not reply anything.. it remains blank ... It should answer clearly"). At the top of the
// Bank page in both looks and on every Bank tab: while a file is read, its progress ("Reading <file>… page 3 of 12"); then,
// in the same place, one card per file with the file's name, what FinCom did or why not, and the one next step. The cards
// and their actions: src/js/96-bank-upload-say.js (bankSayCards, bankSayAct). The answers of earlier uploads fold into one
// line ("9 earlier answers: show"), except those waiting for the person, which come first; when the answers would not fit
// (8 or more), several answers of one kind with the same next step and nothing to press fold into one line that keeps
// that next step ("10 files are empty (0 bytes). Download the statement again ...: show"; on a phone's width the "not a
// bank statement" answers too, each with its own button once shown); Dismiss all is above the cards. A card whose file no reader could
// follow offers the columns of a sheet (ColsChoose) or the best reader, and the details for support behind a small link.
import { useState } from "react";
import { ColsChoose } from "./ColsRead.jsx";
import "./uploadSay.css";

const ICON = { ok: "✓", warn: "!", bad: "✕", info: "i" };

function PwBox({ c, run }) {
  const [v, setV] = useState("");
  const go = (ev) => { ev.preventDefault(); run(v); };
  return <form className="up-pw" onSubmit={go}>
    <label>Password <input type="password" autoComplete="one-time-code" data-upsay-pw="" value={v} onChange={(e) => setV(e.target.value)} aria-label={"Password of " + c.file} /></label>
    <button type="submit" className="btn small primary" data-upsay-act="0" disabled={!!c.busy}>{c.acts[0] ? c.acts[0].label : "Open"}</button>
  </form>;
}

// after Dismiss, the focus goes to the next card's Dismiss, or to the page's Upload statement (never lost on the page)
function focusAfter(id) {
  setTimeout(() => {
    const next = id && document.querySelector('[data-upsay-id="' + id + '"] [data-upsay-x]');
    const up = [...document.querySelectorAll("#app button")].find((x) => /Upload statement/i.test(x.innerText || ""));
    const el = next || document.querySelector("[data-upsay-x]") || up;
    if (el) el.focus();
  }, 0);
}

function Card({ b, c, next }) {
  const act = (i, arg) => () => bankSayAct(b, c.id, i, arg);
  const shut = <button type="button" className="up-x" data-upsay-x="" aria-label={"Dismiss the message about " + c.file} title="Dismiss" onClick={() => { bankSayDismiss(b, c.id); focusAfter(next); }}>×</button>;
  return <div className={"up-card up-" + c.tone} data-upsay-card={c.kind} data-upsay-file={c.file} data-upsay-id={c.id} role={c.tone === "ok" ? undefined : "alert"}>
    <span className="up-ic" aria-hidden="true">{ICON[c.tone] || "i"}</span>
    <div className="up-body">
      {c.title.indexOf(c.file) < 0 && <p className="up-f">{c.file}</p>}
      <p className="up-t">{c.title}</p>
      {c.text && <p className="up-d">{c.text}</p>}
      {c.pw ? <PwBox c={c} run={(v) => bankSayAct(b, c.id, 0, v)} />
        : c.acts && c.acts.length > 0 && <div className="up-acts">{c.acts.map((a, i) => a.cols && c.head
          ? <ColsChoose key={i} f={{ head: c.head }} read={act(i)} />
          : <button key={i} type="button" data-upsay-act={i} disabled={!!c.busy}
            className={a.link ? "linkbtn up-link" : "btn small" + (a.primary ? " primary" : "")} onClick={act(i)}>{c.busy === i + 1 ? "Working…" : a.label}</button>)}</div>}
    </div>
    {shut}
  </div>;
}

export default function UploadSay({ b }) {
  if (!b || typeof bankSayProgress !== "function") return null;
  const p = bankSayProgress(b), all = bankSayCards(b), sum = bankSaySummary(b);
  const old = all.filter((c) => c.old), open = b.sayOld ? all : all.filter((c) => !c.old);
  if (!p && !all.length) return null;
  const more = () => { b.sayOld = true; render(); };
  // the cards that wait for the person first (review 3: a 24-file upload put them two screens down)
  const sorted = open.filter((c) => c.wait).concat(open.filter((c) => !c.wait));
  // (a phone's width: the "not a bank statement" answers fold too, review 6)
  const narrow = typeof window === "object" && window.innerWidth <= 600;
  const kindOf = (c) => typeof bankSayGroup === "function" ? bankSayGroup(c, narrow) : "", count = {}, first = {};
  sorted.forEach((c) => { const k = kindOf(c); if (k){ count[k] = (count[k] || 0) + 1; first[k] = first[k] || c; } });
  // (a few answers are never folded: review 4, three iPhone photos hid "save it as JPG" behind a fold)
  const shut = (k) => !!k && sorted.length >= 8 && count[k] >= 3 && !b.sayOld && !(b.sayGroup || {})[k];
  const cards = sorted.filter((c) => !shut(kindOf(c))), groups = Object.keys(count).filter(shut);
  const show = (k) => () => { b.sayGroup = Object.assign({}, b.sayGroup, { [k]: true }); render(); };
  return <section className="up-say" data-upsay="" aria-label="Upload statement" aria-live="polite">
    {p && <div className="up-card up-prog" data-upsay-prog="" role="status">
      <span className="up-spin" aria-hidden="true" />
      <div className="up-body"><p className="up-t">{p.title}{p.of && <span className="up-of"> · {p.of}</span>}</p>{p.detail && <p className="up-d" data-upsay-step="">{p.detail}</p>}</div>
    </div>}
    {(sum || (all.length > 1 && !p)) && <div className="up-top">
      {sum && <p className="up-sum" data-upsay-sum="">{sum}.</p>}
      {all.length > 1 && !p && <button type="button" className="linkbtn up-all" data-upsay-all="" onClick={() => bankSayDismiss(b, "")}>Dismiss all</button>}
    </div>}
    {cards.map((c, i) => <Card key={c.id} b={b} c={c} next={(cards[i + 1] || cards[i - 1] || {}).id} />)}
    {groups.map((k) => <p key={k} className="up-group" data-upsay-group={first[k].kind}>{bankSayGroupLine(first[k], count[k])}{" "}
      <button type="button" className="linkbtn up-more" onClick={show(k)}>show</button></p>)}
    {!b.sayOld && old.length > 0 && <button type="button" className="linkbtn up-more" data-upsay-more="" onClick={more}>
      {old.length + (old.length === 1 ? " earlier answer" : " earlier answers") + ": show"}</button>}
  </section>;
}
