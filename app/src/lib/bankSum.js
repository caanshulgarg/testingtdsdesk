// next-fix-cloudcopy (the owner, 18-Dec-2026: "why is the amber line .. it should have an option to delete"): "The
// statement's opening and closing do not agree with its lines" was the check made when the statement was read
// (st.summaryOk, st.totDr, st.totCr), never made again when its lines changed after (pages read again, a line turned
// round, lines brought in): ICICI ··4921 of 08-21 Oct 2026 kept withdrawals 6,56,817 and deposits 17,400 from its first
// reading while its 37 lines now sum to 9,87,979 and 7,67,400, and 2,61,353 - 9,87,979 + 7,67,400 = 40,774, its closing.
// Here: the check made again from the lines as they are now (every line of the statement: one set aside, ignored or
// under "Didn't go through" is still printed on it; or, as BankOverlap's refigure keeps the figures, without the lines
// held aside), the gap said in rupees, and the lines that would explain it when one can be told.
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const known = (x) => x !== undefined && x !== null && x !== "" && isFinite(Number(x));

// {ok, dr, cr, want (what the lines make of the opening), gap (closing - want), n} or null (opening or closing not known)
export function sumOf(st, rows, aside) {
  if (!st || !known(st.opening) || !known(st.closing)) return null;
  const all = (rows || []).filter(Boolean), list = aside ? all.filter((r) => !aside(r)) : all;
  let dr = 0, cr = 0;
  list.forEach((r) => { dr += Number(r.debit) || 0; cr += Number(r.credit) || 0; });
  dr = r2(dr); cr = r2(cr);
  const want = r2(Number(st.opening) - dr + cr), gap = r2(Number(st.closing) - want);
  return { ok: Math.abs(gap) <= 0.011, dr, cr, want, gap, n: list.length };
}

// the check for the statement whose lines are given: agreeing with every line, or with the lines not held aside
export function sumCheck(st, rows, aside) {
  const a = sumOf(st, rows, null);
  if (!a || a.ok || !aside) return a;
  const b = sumOf(st, rows, aside);
  return b && b.ok ? b : a;
}

// the lines that would explain a gap: one line of exactly the gap (left out, or in twice), or one whose amount is half
// of it (read on the wrong side: a withdrawal taken for a deposit moves the sum by twice its amount)
export function gapLines(rows, gap) {
  const g = Math.abs(r2(gap)), amt = (r) => r2((Number(r.debit) || 0) + (Number(r.credit) || 0));
  if (!g) return { same: [], half: [] };
  const list = (rows || []).filter(Boolean);
  return { same: list.filter((r) => Math.abs(amt(r) - g) <= 0.011).map((r) => r.id), half: list.filter((r) => Math.abs(2 * amt(r) - g) <= 0.011).map((r) => r.id) };
}

// a statement whose lines now agree: its kept figures put right (said nowhere any more); true when they changed
export function sumHeal(st, s) {
  if (!st || !s || !s.ok) return false;
  if (st.summaryOk === true && r2(st.totDr) === s.dr && r2(st.totCr) === s.cr) return false;
  st.summaryOk = true; st.totDr = s.dr; st.totCr = s.cr; delete st.sumOff;
  return true;
}

// dismissed for this statement at this gap (st.sumOff, kept with the statement): shown again only if the gap changes
export function sumDismissed(st, s) { return !!(st && s && !s.ok && known(st.sumOff) && Math.abs(r2(st.sumOff) - s.gap) <= 0.011); }
