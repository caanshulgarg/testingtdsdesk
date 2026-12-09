// What makes two uploaded sheets "the same layout", shared by the register reader (registers.js), the bank and 24Q column
// memory (aiColumns.js) and Payroll (payrollSheet.js). The owner (09-Dec-2026): what a column means is learnt once and used
// for every client and every user of the firm; the ledger and pay-head choices stay with each client.
//   tabKey(sheet)           -> a worksheet's name without its month or figures ("Sales Nov 2026" and "Sales Dec 2026" alike)
//   headSet(head, norm)     -> the heading names, normalised, blanks left out
//   overlap(a, b)           -> {same, of, pct}: how many heading names two layouts share, of the larger of the two
const MONTH_WORDS = /(january|february|march|april|june|july|august|september|october|november|december|sept|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/g;
export const tabKey = (sheet) => String(sheet || "").toLowerCase().replace(MONTH_WORDS, "").replace(/\d+/g, "#").replace(/[^a-z#]+/g, "").replace(/#+/g, "#");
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
export default { tabKey, headSet, overlap, FIRM_NEAR, CLOSEST };
