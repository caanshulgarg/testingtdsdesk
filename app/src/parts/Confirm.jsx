// "Confirm once, keep, show only when needed" (review 18-21): the one shared piece every settings page and every choice
// uses, so all of them behave the same. The model is in src/js/60-choices.js (Drafts, choiceGet / choiceConfirm, …).
//
//   <Confirm id label stores>…</Confirm> — a section of settings: what the person changes in it is a draft until Save
//     (the footer: "Not saved yet" with Save and Don't save; after Save, "Saved · <time> · <who>"). stores says what the
//     section changes: "client", "parties", "firm", "books:<key,key>", "salescfg", "reading"; or custom={dirty, save,
//     discard} for a section with its own way of saving (the ledger check's ticks). Leaving the page with unsaved
//     changes asks "Save your changes?" (Drafts.onPage).
//   <ChoiceTag co k /> — beside a choice of Client setup: "guessed · Confirm" when FinCom filled it, ✔ when confirmed.
//   <BankLedger co acc /> — which Tally ledger a bank account is: chosen and confirmed once, then one line
//     "Tally ledger: HDFC BANK · Change"; asked again only for a new account, or when the ledger has gone from Tally.
import "../../../src/js/96-bank-decide.js";
import "../../../src/js/99-screen-parts.js";
import { useEffect, useRef, useState } from "react";
import Tag from "./Tag.jsx";
import Button from "./Button.jsx";
import LedgerSelect from "./LedgerSelect.jsx";

function useCapture(id) {
  const el = useRef(null);
  useEffect(() => {
    const box = el.current; if (!box) return;
    const on = () => Drafts.touch(id);
    const evs = ["keydown", "input", "change", "click", "focusout", "pointerdown"];
    evs.forEach((e) => box.addEventListener(e, on, true));
    return () => evs.forEach((e) => box.removeEventListener(e, on, true));
  }, [id]);
  return el;
}

export function SavedLine({ id, cid, dirty, empty, count }) {
  const rec = Drafts.savedRec(id, cid), n = dirty && count ? Drafts.changes(id).length : 0;
  if (dirty) return <span className="cfm-state unsaved" data-cfm-state="unsaved">{"Not saved yet" + (n ? ": " + n + (n === 1 ? " change" : " changes") : "")}</span>;
  // data-why: the reason a disabled Save is disabled, already in sight (app/src/parts/WhyNotes.jsx adds nothing more)
  if (rec) return <span className="cfm-state saved" data-cfm-state="saved" data-why="">{"Saved · " + fmtDateTime(rec.at) + " · " + (rec.by || "this computer")}</span>;
  return <span className="cfm-state" data-cfm-state="none" data-why="">{empty || "No changes"}</span>;
}

// count: the bar says how many changes are not saved; discardText: Don't save's own words (GST settings)
export function ConfirmFooter({ id, cid, label, saveText = "Save", empty, count, discardText = "Don’t save" }) {
  const dirty = Drafts.dirty(id), s = Drafts.secs[id], ready = !!(s && s.custom && s.custom.canSave && s.custom.canSave());
  // clean-up batch 3: the Save bar shows only when something changed (or a section with its own saving is ready); until
  // then one quiet line says when it was last saved
  if (!dirty && !ready) return <div className="cfm-foot cfm-clean" data-confirm-foot={id} aria-label={"Save " + (label || "")}>{(Drafts.savedRec(id, cid) || empty) && <SavedLine id={id} cid={cid} dirty={dirty} empty={empty} />}</div>;
  return <div className="cfm-foot cfm-dirty" data-confirm-foot={id} aria-label={"Save " + (label || "")}>
    <SavedLine id={id} cid={cid} dirty={dirty} empty={empty} count={count} />
    <span className="cfm-btns">
      {dirty && <Button type="button" className="btn small" data-cfm="discard" onClick={() => Drafts.discard(id)}>{discardText}</Button>}
      <Button type="button" className={"btn small" + (dirty || ready ? " primary" : "")} data-cfm="save" disabled={!dirty && !ready} title={!dirty && !ready ? "Nothing to save: change something first" : undefined} onClick={() => { if (Drafts.save(id)) toast((label || "Settings") + ": saved."); }}>{saveText}</Button>
    </span>
  </div>;
}

// a settings panel opened again over changes not saved when it was last closed (next-fix-settings-panels; the owner,
// 22-Oct-2026: "Yes, same as others"): closing never asks, the changes stay as a draft (Drafts), and the panel says so
// once, at its top, with Discard. Save (the footer) clears it like Discard.
export function KeptLine({ id }) {
  const kept = useRef(null), [, tick] = useState(0);
  if (kept.current === null) kept.current = !!Drafts.dirty(id);
  if (!kept.current || !Drafts.dirty(id)) return null;
  return <p className="note cfm-kept" data-draft-kept="">Unsaved changes kept · <button type="button" className="linkbtn" data-draft-discard="" onClick={() => { Drafts.discard(id); kept.current = false; tick((n) => n + 1); }}>Discard</button></p>;
}

// a section of settings with its draft and its footer
export default function Confirm({ id, label, stores = [], cid, custom, onSave, saveText, empty, count, discardText, children, className = "" }) {
  const c = cid === undefined ? S.coId : cid;
  Drafts.reg(id, { label, stores, cid: c, custom, onSave });
  const el = useCapture(id);
  return <div ref={el} className={"cfm-sec " + className} data-confirm={id}>
    {children}
    <ConfirmFooter id={id} cid={c} label={label} saveText={saveText} empty={empty} count={count} discardText={discardText} />
  </div>;
}

// beside a choice of Client setup: guessed (FinCom filled it) with Confirm, or confirmed (who and when, on hover)
export function ChoiceTag({ co, k, value }) {
  const c = choiceGet(co, k);
  if (!c || !c.value) return null;
  const by = c.by ? " by " + c.by : "", at = c.at ? " on " + fmtDateTime(c.at) : "";
  if (c.state === "confirmed") return <span className="cfm-ok" data-choice={k} data-choice-state="confirmed" title={"Confirmed" + by + at}>✔ confirmed</span>;
  return <span className="cfm-guess" data-choice={k} data-choice-state="guessed">
    <Tag kind="warn" title={c.old ? "Saved before: a suggestion until confirmed" : c.why ? "FinCom’s guess: " + c.why : "FinCom’s guess"}>{c.old ? "saved before, confirm" : "guessed, confirm"}</Tag>{" "}
    <button type="button" className="linkbtn" data-choice-confirm={k} onClick={() => { choiceConfirm(co, k, value || c.value); toast("Confirmed: " + c.value + "."); render(); }}>Confirm</button>
  </span>;
}

// Which Tally ledger is this bank account?
export function BankLedger({ co, acc, compact }) {
  const [changing, setChanging] = useState(false);
  if (!co || !acc || !acc.id) return null;
  const c = bankLedgerChoice(co, acc), pid = "bankled:" + co.id + ":" + acc.id;
  const pick = Drafts.picks[pid];
  const ask = !c.value || c.gone || c.state !== "confirmed" || changing;
  const where = (acc.bank || "Bank") + (acc.last4 ? " ··" + acc.last4 : "") + (acc.ifsc ? " · " + acc.ifsc : "");
  if (!ask) return <div className="bk-ledline" data-bank-ledger={acc.id} data-state="confirmed">
    <span title={"Tally ledger: " + c.value}>Tally ledger: <b>{c.value}</b></span>{" · "}
    {/* no question first (spec K9, round 2): nothing changes until the new ledger is confirmed, and Cancel keeps this one */}
    <button type="button" className="linkbtn" data-bank-ledger-change="" onClick={() => setChanging(true)}>Change</button>
    {!compact && c.by && <span className="note">{" · confirmed by " + c.by + (c.at ? " " + fmtDateTime(c.at) : "")}</span>}
  </div>;
  // (next-fix-basics-2, the second review) preselected only a person's own confirmed ledger (Change) or FinCom's proven
  // exact match; a guess, kept or saved before, is at most the suggestion FinCom's one decision makes, to pick
  const d = typeof bankLedgerDecide === "function" ? bankLedgerDecide(co, acc, null) : { kind: "ask" };
  const sel = pick !== undefined ? pick : c.value && !c.gone && c.state === "confirmed" ? exactLedger(c.value) || "" : d.kind === "auto" ? exactLedger(d.pre) || d.pre : "";
  const listed = hasLedgerList();
  const choose = (v) => { Drafts.pick(pid, { value: v, label: "the Tally ledger of " + where, cid: co.id, save: (x) => bankConfirmAccLedger(acc.id, x) }); FinComReact.redraw(); };
  const confirm = () => { const v = sel; if (!v) { toast("Choose the Tally ledger first."); return; } delete Drafts.picks[pid]; delete Drafts.secs[pid]; if (bankConfirmAccLedger(acc.id, v)) setChanging(false); };
  return <div className="bk-setup" data-bank-ledger={acc.id} data-state={c.gone ? "gone" : c.value ? c.state : "none"}>
    <div><b>{c.gone ? c.value + " is no longer in Tally. Choose again." : "Which Tally ledger is this bank account?"}</b>
      <div className="note">{where}{d.kind === "suggest" && d.suggest ? " · Suggested: " + d.suggest + " — pick to use" : ""}</div></div>
    {listed ? <span className="row" style={{ gap: 8, alignItems: "center" }}>
      <LedgerSelect aria-label="Tally ledger for this bank account" selected={sel} prefer={BANK_GROUPS} onPick={choose} />
      <Button type="button" className="btn small primary" data-bank-ledger-confirm="" disabled={!sel} onClick={confirm}>Confirm</Button>
      {!sel && <span className="note" data-why="">Choose one first.</span>}
      {changing && <Button type="button" className="btn small" onClick={() => { delete Drafts.picks[pid]; delete Drafts.secs[pid]; setChanging(false); }}>Cancel</Button>}
      {sel && pick !== undefined && <span className="cfm-state unsaved" data-cfm-state="unsaved">Not saved yet</span>}
    </span> : <span className="note">{B() && B().ledgersLoading ? "Loading the ledger list…" : "Import the ledger list first."}</span>}
  </div>;
}
