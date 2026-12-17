// Credit cards (the owner, 17-Dec-2026: "There should be separate tab in purchase"): Purchase › Credit cards is the
// bank statements' page (screens/Bank.jsx BankPage: the same upload, review, rules, guards, posting and words) showing the
// client's credit cards only (S.cardTab; the Bank page shows the other accounts). The card's reading, account, suggestions
// and vouchers: src/js/96-bank-card.js (lib/bankCard.js). Here: the row of Purchase's two pages, the page itself, the
// question asked once per account whose statement says it is a credit card, the card's Tally ledger (a liability), the
// statement's own figures, and the words when a bank statement is uploaded in Credit cards.
import { useState } from "react";
import "../../lib/bankCard.js";
import Button from "../Button.jsx";
import LedgerSelect from "../LedgerSelect.jsx";
import "./card.css";

// the page: the bank page's own, for the cards
export { BankPage as default } from "../../screens/Bank.jsx";

const cardWhere = (a) => (a.bank || "Credit card") + (a.last4 ? " ··" + a.last4 : "");
// "This looks like a credit card statement": once per account, from its title (never guessed from anything weaker)
export function CardAsk({ acc, st }) {
  if (!acc || !acc.id || cardKind(acc) !== "card?") return null;
  const c = (st && st.card) || {};
  const saw = ["its title says “Credit Card Statement”", c.number ? "the card number " + c.number : "", typeof c.due === "number" ? "a total amount due of " + money(c.due) : "", c.dueDate ? "a payment due date (" + fmtDate(c.dueDate) + ")" : ""].filter(Boolean);
  return <div className="bk-setup card-ask" data-card-ask={acc.id}>
    <div><b>Is {cardWhere(acc)} a credit card?</b>
      <div className="note">This statement looks like a credit card statement: {saw.join(", ")}. Credit cards are kept in Purchase › Credit cards, posted with the card’s own Tally ledger. Nothing of this statement is posted until you say.</div></div>
    <span className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <Button type="button" className="btn small primary" data-card-yes="" onClick={() => cardAnswer(acc.id, true)}>Yes, a credit card: move it to Purchase › Credit cards</Button>
      <Button type="button" className="btn small" data-card-no="" onClick={() => cardAnswer(acc.id, false)}>No, a bank account</Button>
    </span>
  </div>;
}

// Which Tally ledger is this credit card? An existing ledger, in whatever group the company keeps its cards (Current
// Liabilities, Loans (Liability), Bank OD A/c: the owner, 17-Dec-2026; never suggested to move), or one made now in the
// group chosen (the bank page's new ledger: created in Tally with the next posting, or at once when Tally is connected)
const CARD_GROUPS = /current liabilities|bank od|loans \(liability\)|unsecured loans/i;
export function CardLedger({ co, acc }) {
  const [pick, setPick] = useState(null), [name, setName] = useState(null), [grp, setGrp] = useState(CARD_LED_GROUPS[0]);
  if (!co || !acc || !acc.id) return null;
  const c = bankLedgerChoice(co, acc), guess = c.state === "guessed" ? exactLedger(c.value) : "";
  const sel = pick !== null ? pick : c.state === "confirmed" && !c.gone ? exactLedger(c.value) || "" : "";
  const nm = name !== null ? name : cardLedName(acc), listed = hasLedgerList();
  return <div className="bk-setup card-led" data-card-ledger={acc.id} data-state={c.gone ? "gone" : c.value ? c.state : "none"}>
    <div><b>{c.gone ? c.value + " is no longer in Tally. Choose again." : "Which Tally ledger is this credit card?"}</b>
      <div className="note">{cardWhere(acc)} · the card’s ledger, in the group your company keeps it{guess ? " · Suggested: " + guess + " — pick to use" : ""}</div></div>
    {listed ? <span className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <LedgerSelect aria-label="Tally ledger for this credit card" selected={sel} prefer={CARD_GROUPS} onPick={setPick} />
      <Button type="button" className="btn small primary" data-card-ledger-confirm="" disabled={!sel} onClick={() => { if (sel && bankConfirmAccLedger(acc.id, sel)) setPick(null); }}>Confirm</Button>
      <span className="note">or make it:</span>
      <input className="card-led-name" aria-label="Name of the new ledger" value={nm} onChange={(ev) => setName(ev.target.value)} />
      <select className="card-led-grp" aria-label="Group of the new ledger" data-card-ledger-group="" value={grp} onChange={(ev) => setGrp(ev.target.value)}>{CARD_LED_GROUPS.map((g) => <option key={g}>{g}</option>)}</select>
      <Button type="button" className="btn small" data-card-ledger-new="" disabled={!nm.trim()} title={"A new ledger under " + grp + ": made in Tally at once when Tally is connected, else with the next posting"}
        onClick={() => cardNewLedger(acc.id, nm, grp)}>Create</Button>
    </span> : <span className="note">{B() && B().ledgersLoading ? "Loading the ledger list…" : "Import the ledger list first."}</span>}
  </div>;
}

// the statement's own figures (a card has no running balance): total due, minimum due, due date, the limit, and whether
// the previous balance, the charges and the credits add up to the total due
export function CardFigures({ st, sum }) {
  const c = (st && st.card) || {}, has = (v) => typeof v === "number";
  return <dl className="bk-figs card-figs" data-card-figs="">
    <div data-bank-dr=""><dt>Charges (Dr)</dt><dd>{sum("debit")}</dd></div>
    <div data-bank-cr=""><dt>Payments and credits (Cr)</dt><dd>{sum("credit")}</dd></div>
    <div data-card-due=""><dt>Total due</dt><dd>{has(c.due) ? money(c.due) : "—"}{c.sumOk === true && <span className="nl-ok" title="The previous balance, the charges and the credits add up to it"> ✓</span>}</dd></div>
    <div data-card-duedate=""><dt>Due</dt><dd>{c.dueDate ? fmtDate(c.dueDate) : "—"}{has(c.min) ? <small className="note">{" · minimum " + money(c.min)}</small> : null}</dd></div>
  </dl>;
}
// the words under the head: the statement's sum not agreeing, and a bank statement uploaded here
export function CardSay({ b, st }) {
  const c = (st && st.card) || {}, say = b.cardSay && Date.now() - b.cardSay.at < 600000 ? b.cardSay : null;
  return <>
    {c.sumOk === false && <div className="bk-alert" data-card-sum="">The previous balance {money(c.prev)}, the charges {money(c.charges)} and the payments and credits {money(c.credits)} come to {money(c.prev + c.charges - c.credits)}, not the total due of {money(c.due)} printed on the statement. Check for a line not read.</div>}
    {say && <div className="bk-alert" data-card-bank="">{say.file} reads as a bank statement (its table has withdrawals, deposits and a running balance), so it is on the Bank page, not here.{" "}
      <button type="button" className="linkbtn" onClick={() => { S.cardTab = false; b.cardSay = null; goClient("bank"); }}>Open Bank</button>{" "}
      <button type="button" className="linkbtn" onClick={() => { b.cardSay = null; render(); }}>Dismiss</button></div>}
  </>;
}
// the empty page of Credit cards
export function CardEmpty() {
  return <div className="bk-empty" id="bankDrop" tabIndex={0} role="button" data-card-empty="" onClick={() => bankAct("bankPick")} onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); bankAct("bankPick"); } }}>
    <div className="bk-empty-ic">⤒</div><h2>No credit card statement yet</h2>
    <p className="note">Drop a credit card statement here, or click to choose one: the PDF the card’s bank sends, or its Excel or CSV download. Its charges, payments, fees, GST and interest are read, reviewed and posted to Tally with the card’s own ledger.</p>
  </div>;
}
