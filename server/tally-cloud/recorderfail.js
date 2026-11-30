// Migration 225 (FINCOM-CLOUD-STAGING-J / -H, 25-Nov-2026): tally_recorder_apply no longer fails a whole recorder_lines request
// for one line that cannot be stored: on the direct path that line alone is answered 'failed', with its SQLSTATE and the
// constraint it broke (code, constraint), and FinCom Bridge sends it again by itself. Before 225 such a line reached Sentry
// through dbFail (that is how the fault was seen); this keeps it there: one report a request, made of the codes and constraint
// names only (never a line's words, ids or entry data). Lines 'failed' for any other reason (tally-ingest's own checks, a
// cloud before 225) carry no code and are not reported. Tested by recorderfail_test.mjs (node, no Deno needed).
const CODE = /^[0-9A-Z]{5}$/;
const NAME = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/;
export function storeFailReport(results) {
  const bad = (Array.isArray(results) ? results : []).filter((r) => r && typeof r === "object" && r.state === "failed" && typeof r.code === "string" && CODE.test(r.code));
  if (!bad.length) return null;
  const codes = [...new Set(bad.map((r) => r.code))].sort().slice(0, 5);
  const cons = [...new Set(bad.map((r) => (typeof r.constraint === "string" && NAME.test(r.constraint) ? r.constraint : "")).filter(Boolean))].sort().slice(0, 5);
  const err = new Error("recorder line not stored (SQLSTATE " + codes.join(", ") + (cons.length ? "; constraint " + cons.join(", ") : "") + ")");
  err.name = "RecorderLineNotStored";
  return { err, n: bad.length };
}
