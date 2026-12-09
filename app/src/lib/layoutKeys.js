// What makes two uploaded sheets "the same layout", shared by the register reader (registers.js), the bank and 24Q column
// memory (aiColumns.js) and Payroll (payrollSheet.js). The owner (09-Dec-2026): what a column means is learnt once and used
// for every client and every user of the firm; the ledger and pay-head choices stay with each client.
//   tabKey(sheet)           -> a worksheet's name without its month or figures ("Sales Nov 2026" and "Sales Dec 2026" alike)
//   headSet(head, norm)     -> the heading names, normalised, blanks left out
//   overlap(a, b)           -> {same, of, pct}: how many heading names two layouts share, of the larger of the two
// a month only as a word of its own or beside a figure ("Nov 2026", "Salary_October", "NOV-26", "2026Nov"), never inside a
// word: "Summary" and "Marketing" keep their "mar"
const LK_MONTHS = "january|february|march|april|may|june|july|august|september|october|november|december|sept|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec";
const LK_MONTH_TOKEN = new RegExp("(^|[^a-z])(?:" + LK_MONTHS + ")(?=[^a-z]|$)", "g");
const lkSquash = (s) => s.replace(/\d+/g, "#").replace(/[^a-z#]+/g, "").replace(/#+/g, "#");
export const tabKey = (sheet) => { let s = String(sheet || "").toLowerCase(), t; while ((t = s.replace(LK_MONTH_TOKEN, "$1")) !== s) s = t; return lkSquash(s); };
// the key Payroll saved its layouts under before 09-Dec-2026 (a month taken out wherever its letters stood): still found
const LK_MONTH_ANYWHERE = new RegExp("(" + LK_MONTHS + ")", "g");
export const tabKeyWas = (sheet) => lkSquash(String(sheet || "").toLowerCase().replace(LK_MONTH_ANYWHERE, ""));
export const headSet = (head, norm) => new Set((head || []).map((h) => (norm ? norm(h) : String(h || ""))).filter(Boolean));
export function overlap(a, b) {
  const A = a instanceof Set ? a : new Set(a || []), B = b instanceof Set ? b : new Set(b || []);
  let same = 0; A.forEach((x) => { if (B.has(x)) same++; });
  const of = Math.max(A.size, B.size);
  return { same, of, pct: of ? same / of : 0 };
}
// firm-wide, a layout near a saved one is read by it only when this share of the heading names is the same (the owner,
// 09-Dec-2026: two different layouts with similar headings are never taken for each other without a question)
export const FIRM_NEAR = 0.9;
// below this share of the heading names (and of the saved mapping's own columns still there), a saved layout is not
// offered as the closest one to start from: a sheet only somewhat like it is read once by FinCom's AI, as a new layout
export const CLOSEST = 0.85;
export default { tabKey, tabKeyWas, headSet, overlap, FIRM_NEAR, CLOSEST };
