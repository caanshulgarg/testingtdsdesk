// next-fix-payroll-tds (a salary sheet with Basic, Special Allowance and HRA twice: the monthly rate, then what was earned
// for the days paid): a saved layout that reads the earnings from the first group adds up only for employees paid for the
// whole month. When the twin columns ("Basic (2)", ...) make every employee add up and the layout's do not, FinCom says so
// and offers to read the twins instead (one press: the layout saved again). Plain JavaScript, no globals (the page and the
// tests read the same file).
//   twinFix(rule, grid, hi, o) -> null | {rule (the layout reading the twins), read (PS.apply's result with it), from
//                                 (the columns read now), to (the twins), mapping (for PS.makeRule)}
import * as PS from "./payrollSheet.js";

export function twinFix(rule, grid, hi, o = {}) {
  if (!rule || !Array.isArray(grid) || !(rule.earn || []).length) return null;
  const labels = PS.uniqHead(grid[hi] || []).map((h) => String(h == null ? "" : h).trim()), head = labels.map(PS.norm);
  const used = new Set(Object.values(rule.map || {}).concat(rule.earn || [], rule.ded || []));
  const swap = {};
  (rule.earn || []).forEach((n) => { const t = n + "2"; if (head.includes(t) && !used.has(t)) swap[n] = t; });
  if (!Object.keys(swap).length) return null;
  if (PS.check(PS.apply(rule, grid, hi, o).rows).ok) return null;
  const earn = rule.earn.map((n) => swap[n] || n), earnAs = {};
  Object.entries(rule.earnAs || {}).forEach(([k, v]) => { earnAs[swap[k] || k] = v; });
  const mapping = { map: Object.assign({}, rule.map || {}), earn, ded: (rule.ded || []).slice(), earnAs, ai: !!rule.ai };
  const rule2 = Object.assign({}, rule, { earn, earnAs, headers: head, labels });
  const read = PS.apply(rule2, grid, hi, o);
  if (!read.rows.length || !PS.check(read.rows).ok) return null;
  // (review) a total the reading left out (proven the total of the others) is not saved back into the layout
  const out = (read.totalCols || []).filter((t) => t.proven).map((t) => t.n);
  if (out.length) { mapping.earn = mapping.earn.filter((n) => !out.includes(n)); mapping.ded = mapping.ded.filter((n) => !out.includes(n)); }
  const lab = (n) => labels[head.indexOf(n)] || n;
  return { rule: rule2, read, from: Object.keys(swap).map(lab), to: Object.values(swap).map(lab), mapping };
}
