// FinCom Bridge 2.5.36 (migration 251; the owner's decision of 19-Dec-2026: "Approved, read stock positions too"): one
// part of a day's stock positions from the bridge ({kind:"stock_positions", company, company_guid, at: yyyymmdd, part,
// parts, items: [[guid, MasterID, name, unit, quantity, value], ...]}), checked before tally_stock_positions_put keeps it.
// Pure: index.ts makes the database call. null: not a part FinCom takes.
export const STOCK_POS_MAX = 2000;
const day = (v) => {
  const x = String(v ?? "");
  if (!/^\d{8}$/.test(x)) return "";
  const t = new Date(Date.UTC(+x.slice(0, 4), +x.slice(4, 6) - 1, +x.slice(6, 8)));
  return t.getUTCFullYear() === +x.slice(0, 4) && t.getUTCMonth() === +x.slice(4, 6) - 1 && t.getUTCDate() === +x.slice(6, 8) ? x.slice(0, 4) + "-" + x.slice(4, 6) + "-" + x.slice(6, 8) : "";
};
export function stockPosPart(body) {
  const asOf = day(body?.at), part = body?.part, parts = body?.parts, items = body?.items;
  if (!asOf || !Number.isInteger(part) || !Number.isInteger(parts) || part < 0 || parts < 1 || part >= parts || parts > 1000) return null;
  if (!Array.isArray(items) || items.length > STOCK_POS_MAX) return null;
  const rows = items.filter((r) => Array.isArray(r) && r.length >= 6).map((r) => [String(r[0] ?? "").slice(0, 100), Number.isFinite(Number(r[1])) ? Math.trunc(Number(r[1])) : null,
    String(r[2] ?? "").slice(0, 200), String(r[3] ?? "").slice(0, 40), String(r[4] ?? "0"), String(r[5] ?? "0")]);
  return { asOf, part, parts, rows };
}
