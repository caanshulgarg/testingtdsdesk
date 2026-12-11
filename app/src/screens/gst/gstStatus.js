// The status of a GST return for a period, as the GST page's year grid, its return card and the month-first page
// (MonthFirst.jsx) say it. Moved here from Gst.jsx (ux wave 3) so both read the one rule. Nothing here works out a figure.
const dmy = (s) => (s ? GSTAmend.dmy(String(s).replace(/-/g, "")) : "");
// the status of a return for a period: filed (the date kept: typed, or the ARN date of the portal's PDF), a mismatch
// (the return as filed, fetched from the portal, differs from FinCom's working), ready (the books have the month)
export function status(reg, form, ym, inBooks, cmp) {
  const on = GSTV.filedOn(reg, form, ym) || ((GSTV.copies(reg, form, ym)[0] || {}).arnDate) || "";
  const part = cmp && (form === "r3b" ? cmp.r3b : cmp.r1);
  const n = part && part.any ? part.rows.filter((r) => r.any).length : 0;
  if (n) return { st: "bad", n, lines: on ? ["filed " + dmy(on)] : [] };
  if (on) return { st: "filed", on: dmy(on), lines: part ? ["matches the books"] : [] };
  if (!inBooks) return { st: "none" };
  // G-E1 (10-Oct-2026): before filing, the month's errors to fix (GSTR.checks) show as "Errors N", as TDS's grid does
  const e = GSTR.errorsFor(ym, reg)[form === "r3b" ? "r3b" : "r1"];
  return e ? { st: "bad", errors: true, n: e, lines: ["to fix before filing"] } : { st: "ready" };
}

