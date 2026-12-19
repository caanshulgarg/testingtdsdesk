// Migration 251 (postToBooks in index.ts): the accepted entries of one report put into FinCom's books, worked out here so the
// rules are tested without Deno (postbooks_test.mjs). Plain JavaScript.
//   posts    tally_post_xml_for's answer: [{fid, fincomId, xml}] (the live, accepted posting of each FinCom id)
//   results  the report's results (the bridge's): indexed once by the FinCom id in letters and digits (a Map, never a
//            search per entry)
//   held     the FinCom ids the books hold already (a live row of FinCom's, or Tally's own row): skipped
//   read     (xml, guid) -> {voucher, lines} | null: the posted XML read as a Day Book is (parse.js, withIds)
// An entry Tally created in another company (wrongCompany) is never this book's: skipped. Tally's GUID when the reply gave
// one, else fincom:<id>; the voucher number from the reply when the XML has none.
export const an = (v) => String(v ?? "").replace(/[^A-Za-z0-9]/g, "");
export function booksItems(posts, results, held, read) {
  const resBy = new Map();
  for (const r of results || []) { const k = r && an(r.id); if (k && !resBy.has(k)) resBy.set(k, r); }
  const items = [], seen = new Set();
  for (const p of posts || []) {
    const fid = String((p && (p.fincomId || p.fid)) || "");
    if (!fid || seen.has(fid) || held.has(fid) || typeof p.xml !== "string") continue;
    seen.add(fid);
    const r0 = resBy.get(an(fid)) || {};
    if (r0.wrongCompany) continue;
    const guid = typeof r0.guid === "string" && r0.guid.trim() ? r0.guid.trim().slice(0, 100) : "fincom:" + fid;
    const got = read(p.xml, guid);
    if (!got || !got.voucher) continue;
    const v = got.voucher;
    items.push({ fid, vouchers: [{ ...v, no: v.no || String(r0.vchNumber || r0.vchNo || "").slice(0, 60) }], lines: got.lines || [] });
  }
  return items;
}
// a list in parts of n, in order
export function parts(list, n) { const out = []; for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n)); return out; }
