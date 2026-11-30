// What the Payroll page says for a month whose Tally Payroll parts are in Tally (the review of next-payroll-posts, items 1
// and 2): the account line, and on lines of their own, whenever there is any, who on the sheet now is not in Tally (or
// has another net there) and who is in Tally but no longer on the sheet. Never "none left" while the two differ.
// Plain props (tests/run_payroll_page_words.mjs renders it as the page does).
import * as TPost from "../../lib/payrollPost.js";

export default function PostedSay({ total, past, now, label }) {
  const notIn = TPost.notInTallyWords(past, now, label), gone = TPost.goneWords(past, now, label);
  const inT = (past || []).filter((r) => r && r.ok).reduce((s, r) => s + (Number(r.employees) || 0), 0);
  const line = notIn || gone ? "In Tally for " + label + ": " + inT + " employee" + (inT === 1 ? "" : "s") + "; the sheet now has " + total + "."
    : TPost.accountWords(total, { ok: true, proof: past });
  return <>
    <p className={"pr-line" + (notIn || gone ? " bad" : "")} data-account="">{line}</p>
    {notIn && <p className="pr-line bad" data-not-in-tally="">{notIn}</p>}
    {gone && <p className="pr-line bad" data-gone-from-sheet="">{gone}</p>}
  </>;
}
