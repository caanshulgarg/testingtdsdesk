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
import { ColsChoose } from "./ColsRead.jsx";
import "./uploadSay.css";
import { useSyncExternalStore } from "react";
import UpProgress from "../UpProgress.jsx";
import { UpProg, bankSteps } from "../../lib/upProgress.js";

const ICON = { ok: "✓", warn: "!", bad: "✕", info: "i" };

// after Dismiss, the focus goes to the next card's Dismiss, or to the page's Upload statement (never lost on the page)
function focusAfter(id) {
  setTimeout(() => {
    const next = id && document.querySelector('[data-upsay-id="' + id + '"] [data-upsay-x]');
    const up = [...document.querySelectorAll("#app button")].find((x) => /Upload statement/i.test(x.innerText || ""));
    const el = next || document.querySelector("[data-upsay-x]") || up;
    if (el) el.focus();
  }, 0);
}

// the reading's steps as they ended, for the answer of a file read in this upload: all ticked (added), or stopped at the
// step it reached with the reason under it (not added); none for a file only found already here or filed elsewhere
function endSteps(b, c) {
  const r = UpProg.ended[c.file];
  if (!r || c.batch !== b.upBatch || c.old || r.cid !== b.cid || /^(held|moved)$/.test(c.kind)) return null;
  return c.kind === "ok" ? bankSteps(r, { ok: true }) : bankSteps(r, { why: c.title.replace(c.file + " ", "").replace(/^./, (x) => x.toUpperCase()) });
}
function Card({ b, c, next }) {
  const act = (i, arg) => () => bankSayAct(b, c.id, i, arg);
  const shut = <button type="button" className="up-x" data-upsay-x="" aria-label={"Dismiss the message about " + c.file} title="Dismiss" onClick={() => { bankSayDismiss(b, c.id); focusAfter(next); }}>×</button>;
  const acts = c.acts && c.acts.length > 0 && <div className="up-acts">{c.acts.map((a, i) => a.cols && c.head
    ? <ColsChoose key={i} f={{ head: c.head }} read={act(i)} />
    : <button key={i} type="button" data-upsay-act={i} disabled={!!c.busy}
      className={a.link ? "linkbtn up-link" : "btn small" + (a.primary ? " primary" : "")} onClick={act(i)}>{c.busy === i + 1 ? "Working…" : a.label}</button>)}</div>;
  // (the owner's look B: the same card as while it was read, its steps ticked or stopped, then the result and the next step)
  const steps = endSteps(b, c);
  if (steps) return <div className="up-card up-steps" data-upsay-card={c.kind} data-upsay-file={c.file} data-upsay-id={c.id}>
    <UpProgress p={{ file: c.file, steps, result: c.kind === "ok" ? c.title.replace(c.file, "").replace(/^[\s:·.-]+/, "") : "" }}>
      {c.text && <p className="up-d">{c.text}</p>}{acts}
    </UpProgress>
    {shut}
  </div>;
  return <div className={"up-card up-" + c.tone} data-upsay-card={c.kind} data-upsay-file={c.file} data-upsay-id={c.id} role={c.tone === "ok" ? undefined : "alert"}>
    <span className="up-ic" aria-hidden="true">{ICON[c.tone] || "i"}</span>
    <div className="up-body">
      {c.title.indexOf(c.file) < 0 && <p className="up-f">{c.file}</p>}
      <p className="up-t">{c.title}</p>
      {c.text && <p className="up-d">{c.text}</p>}
      {c.acts && c.acts.length > 0 && <div className="up-acts">{c.acts.map((a, i) => a.cols && c.head
          ? <ColsChoose key={i} f={{ head: c.head }} read={act(i)} />
          : <button key={i} type="button" data-upsay-act={i} disabled={!!c.busy}
            className={a.link ? "linkbtn up-link" : "btn small" + (a.primary ? " primary" : "")} onClick={act(i)}>{c.busy === i + 1 ? "Working…" : a.label}</button>)}</div>}
    </div>
    {shut}
  </div>;
}

// the reading going on, in the one progress panel (UpProgress; lib/upProgress.js): from the moment the file is chosen
// (before the answers' part is loaded) to its answer, which takes its place; never beside the answer of the same file
function Reading({ b, run, p }) {
  const n = run ? run.n : 0, i = run ? run.i : 0;
  const steps = run ? bankSteps(run) : bankSteps({ step: "say", words: (p && p.detail) || "" });
  return <UpProgress p={{ file: (run && run.file) || (b.upNow && b.upNow.file) || "The statement", steps,
    of: n > 1 ? "File " + i + " of " + n : p && p.of, t0: (run && run.t0) || (b.upNow && b.upNow.at) }} />;
}
export default function UploadSay({ b }) {
  const run0 = useSyncExternalStore(UpProg.sub, UpProg.get);
  if (!b) return null;
  const run = run0 && run0.cid === b.cid ? run0 : null;
  if (typeof bankSayProgress !== "function") return run ? <section className="up-say" data-upsay="" aria-label="Upload statement"><Reading b={b} run={run} /></section> : null;
  const p0 = bankSayProgress(b), all = bankSayCards(b), sum = bankSaySummary(b);
  // (the file's answer is up: the panel gives way to it at once, in the same place)
  const answered = run && all.some((c) => c.batch === b.upBatch && c.file === run.file && !c.old);
  const p = (run || p0) && !answered ? (p0 || {}) : null;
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
    {p && <div data-upsay-prog=""><Reading b={b} run={run} p={p0} /></div>}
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
