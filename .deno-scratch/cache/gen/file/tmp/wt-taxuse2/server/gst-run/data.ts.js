// gst-run: what a client's 3B is worked out from, read from FinCom's cloud with the service role (the handler has checked
// the caller first). The book is picked as tally_pick and mis-run's fetchBook pick it (started by the day, the latest such);
// its entries are read with the columns the app reads (BookSrc.HEADS_GST, src/js/67), every line and bill allocation
// (gst_calc_rows, migration 153: one compact answer),
// the ledgers and groups; the client's work (client_book_items), its record (clients), its marketplace sales (records,
// kind 'sales'), and the 2B matching gst-2b-match kept for each of its GSTINs and years (gst_2b_runs, gst_2b_decisions).
const enc = encodeURIComponent;
async function all(rest, path, order) {
  const out = [];
  for(let off = 0; off < 5_000_000; off += 1000){
    const rows = await rest(path + "&order=" + order + "&limit=1000&offset=" + off);
    if (!Array.isArray(rows)) throw new Error("the cloud copy could not be read");
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}
export const HEADS = "guid,day,alter_id,vtype,vno,party,narration,cancelled,optional,deleted_at,gstin,pos,ref,ref_date,cmp_gstin,irn,irn_ack_date,gst_reg_type,gst_country,gst_rcm,gst_nature,gst_taxability,gst_supply,gst_ineligible,gst_mixed,gst_alter_id";
// the month's book: gst_calc_book (migration 153), the same function gst_calc_cached picks it with
export async function pickBook(rest, rpc, firm, client, ym) {
  const id = await rpc("gst_calc_book", {
    p_firm: firm,
    p_client: client,
    p_ym: ym
  });
  if (!id) return null;
  return (await rest("/rest/v1/tally_books?select=book_id,firm_id,client_id,company,from_date,open_as_on,ledgers_at&book_id=eq." + enc(String(id))) || [])[0] || null;
}
const fyOf = (ym)=>{
  const y = +ym.slice(0, 4), m = +ym.slice(4, 6), s = m >= 4 ? y : y - 1;
  return s + "-" + String((s + 1) % 100).padStart(2, "0");
};
// gst_calc_rows' compact answer as the rows BookSrc.fromCopy reads (each name one string, shared by its lines)
const COLS = HEADS.split(",");
export function unpack(p) {
  if (!p) return {
    heads: [],
    lines: [],
    bills: []
  };
  const L = p && p.ledgers || [], heads = [], lines = [], bills = [];
  (p && p.heads || []).forEach((x)=>{
    const h = {};
    COLS.forEach((c, i)=>{
      h[c] = x[i];
    });
    heads.push(h);
    // (migration 210) the FinCom id after the lines and bills, when the cloud gives it
    if (x.length > COLS.length + 2 && x[COLS.length + 2]) h.fincom_id = String(x[COLS.length + 2]);
    (x[COLS.length] || []).forEach((l)=>lines.push({
        guid: h.guid,
        ledger: L[l[0]],
        amount: l[1],
        hsn: l[2],
        rate: l[3]
      }));
    (x[COLS.length + 1] || []).forEach((b)=>bills.push({
        guid: h.guid,
        ledger: L[b[0]],
        name: b[1],
        type: b[2],
        amount: b[3],
        credit_days: b[4]
      }));
  });
  return {
    heads,
    lines,
    bills
  };
}
// gstins: the client's GSTINs as gst_calc_gstins gives them (the version counts the 2B runs and decisions of the same)
// made: the book's entries as gst-run made them before (gst_calc_prep, migration 162: BookSrc.fromCopy's list, kept on
// the book's version and the engine); the book's own rows are then not read (heads, lines and bills empty)
export async function load(rest, rpc, firm, client, book, co, fys, gstins, made) {
  const bk = "book_id=eq." + enc(book.book_id);
  const [packed, ledgers, groups, items, sales] = await Promise.all([
    made ? null : rpc("gst_calc_rows", {
      p_book: book.book_id
    }),
    all(rest, "/rest/v1/tally_ledgers?select=name,parent,open,pan,gstin&merged_into=is.null&deleted_at=is.null&" + bk, "name"),
    all(rest, "/rest/v1/tally_groups?select=name,parent&" + bk, "name").catch(()=>[]),
    all(rest, "/rest/v1/client_book_items?select=key,item,ord,data,deleted&firm_id=eq." + enc(firm) + "&client_id=eq." + enc(client) + "&deleted=eq.false", "key,item"),
    all(rest, "/rest/v1/records?select=id,data&firm_id=eq." + enc(firm) + "&client_id=eq." + enc(client) + "&kind=eq.sales&deleted=not.is.true", "id")
  ]);
  const u0 = Date.now(), { heads, lines, bills } = unpack(packed), unpackMs = Date.now() - u0;
  // the 2B matching kept by gst-2b-match, as its "get" shows it to the app (the run, with the decisions taken on it)
  const runs = {};
  for (const g of gstins)for (const fy of fys){
    const w = "firm_id=eq." + enc(firm) + "&gstin=eq." + enc(g) + "&fy=eq." + enc(fy);
    const run = (await rest("/rest/v1/gst_2b_runs?select=id,status,done_at,queued_at,result&" + w + "&status=eq.done&order=id.desc&limit=1").catch(()=>[]) || [])[0];
    if (!run) continue;
    const dec = await rest("/rest/v1/gst_2b_decisions?select=pair_id,decision&" + w).catch(()=>[]) || [];
    runs[g + "|" + fy] = {
      id: run.id,
      status: run.status,
      at: run.done_at || run.queued_at,
      result: run.result,
      decisions: Object.fromEntries(dec.map((r)=>[
          r.pair_id,
          r.decision
        ]))
    };
  }
  const salesData = sales.map((r)=>r.data).filter(Boolean);
  return {
    client,
    co,
    book,
    heads,
    lines,
    bills,
    made: made || null,
    fromPrep: !!made,
    ledgers,
    groups,
    items,
    sales: salesData,
    salesSeen: await salesSeen(rest, bk, salesData),
    runs,
    unpackMs
  };
}
// (re-review of ffd1402d0) which marketplace invoices of Sales the book's entries show (GSTR.inBooks: an invoice in the
// books is counted as its entry, else from Sales): the entries carrying their FinCom ids (tally_vouchers.fincom_id,
// migration 37, read by the bridge from the whole narration), and, for one found already in Tally (intally), the sales of
// its number (Tally's own, tallyMatch, when known) with each one's total (its largest line: the party's). The month step
// has no entries of its own to look in.
// (final review of 157da641f) a read that fails is an error: the run fails and the app works the month out itself (as
// "nothing seen" it would count a posted invoice twice); every marketplace invoice but an ignored one is asked about, in
// any status (one still "ready" whose tagged entry is already in the book is counted once, as the app counts it), 200 at
// a time, 4 requests at once
const SEEN_BATCH = 200, SEEN_AT_ONCE = 4;
async function inBatches(xs, fn) {
  const parts = [];
  for(let i = 0; i < xs.length; i += SEEN_BATCH)parts.push(xs.slice(i, i + SEEN_BATCH));
  for(let i = 0; i < parts.length; i += SEEN_AT_ONCE)await Promise.all(parts.slice(i, i + SEEN_AT_ONCE).map(fn));
}
export async function salesSeen(rest, bk, sales) {
  const ms = sales.filter((v)=>v && v.source === "market" && v.status !== "ignored" && v.id);
  const fids = [], heads = [];
  const q = (xs)=>xs.map((x)=>enc('"' + String(x).replace(/"/g, "") + '"')).join(",");
  const list = (r)=>{
    if (!Array.isArray(r)) throw new Error("the cloud copy's entries could not be read");
    return r;
  };
  const ids = ms.map((v)=>String(v.id));
  const tin = ms.filter((v)=>v.status === "intally");
  const nos = Array.from(new Set(tin.map((v)=>String((v.tallyMatch || {}).number || (v.x || {}).number || "").trim()).filter(Boolean)));
  await inBatches(ids, async (part)=>{
    list(await rest("/rest/v1/tally_vouchers?select=fincom_id&" + bk + "&deleted_at=is.null&fincom_id=in.(" + q(part) + ")")).forEach((x)=>{
      if (x && x.fincom_id) fids.push(String(x.fincom_id));
    });
  });
  const found = [];
  await inBatches(nos, async (part)=>{
    list(await rest("/rest/v1/tally_vouchers?select=guid,vno,day,vtype&" + bk + "&deleted_at=is.null&vno=in.(" + q(part) + ")")).forEach((x)=>{
      if (x && x.vno && x.guid) found.push(x);
    });
  });
  const tot = {};
  await inBatches(found.map((x)=>String(x.guid)), async (part)=>{
    list(await rest("/rest/v1/tally_lines?select=guid,amount&" + bk + "&guid=in.(" + q(part) + ")")).forEach((l)=>{
      const a = Math.abs(Number(l && l.amount) || 0);
      if (l && l.guid && a > (tot[l.guid] || 0)) tot[l.guid] = a;
    });
  });
  found.forEach((x)=>heads.push({
      vno: x.vno,
      day: x.day,
      vtype: x.vtype,
      total: Math.round((tot[x.guid] || 0) * 100) / 100
    }));
  return {
    fids,
    heads
  };
}
export { fyOf };
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbImZpbGU6Ly8vdG1wL3d0LXRheHVzZTIvc2VydmVyL2dzdC1ydW4vZGF0YS50cyJdLCJzb3VyY2VzQ29udGVudCI6WyIvLyBnc3QtcnVuOiB3aGF0IGEgY2xpZW50J3MgM0IgaXMgd29ya2VkIG91dCBmcm9tLCByZWFkIGZyb20gRmluQ29tJ3MgY2xvdWQgd2l0aCB0aGUgc2VydmljZSByb2xlICh0aGUgaGFuZGxlciBoYXMgY2hlY2tlZFxuLy8gdGhlIGNhbGxlciBmaXJzdCkuIFRoZSBib29rIGlzIHBpY2tlZCBhcyB0YWxseV9waWNrIGFuZCBtaXMtcnVuJ3MgZmV0Y2hCb29rIHBpY2sgaXQgKHN0YXJ0ZWQgYnkgdGhlIGRheSwgdGhlIGxhdGVzdCBzdWNoKTtcbi8vIGl0cyBlbnRyaWVzIGFyZSByZWFkIHdpdGggdGhlIGNvbHVtbnMgdGhlIGFwcCByZWFkcyAoQm9va1NyYy5IRUFEU19HU1QsIHNyYy9qcy82NyksIGV2ZXJ5IGxpbmUgYW5kIGJpbGwgYWxsb2NhdGlvblxuLy8gKGdzdF9jYWxjX3Jvd3MsIG1pZ3JhdGlvbiAxNTM6IG9uZSBjb21wYWN0IGFuc3dlciksXG4vLyB0aGUgbGVkZ2VycyBhbmQgZ3JvdXBzOyB0aGUgY2xpZW50J3Mgd29yayAoY2xpZW50X2Jvb2tfaXRlbXMpLCBpdHMgcmVjb3JkIChjbGllbnRzKSwgaXRzIG1hcmtldHBsYWNlIHNhbGVzIChyZWNvcmRzLFxuLy8ga2luZCAnc2FsZXMnKSwgYW5kIHRoZSAyQiBtYXRjaGluZyBnc3QtMmItbWF0Y2gga2VwdCBmb3IgZWFjaCBvZiBpdHMgR1NUSU5zIGFuZCB5ZWFycyAoZ3N0XzJiX3J1bnMsIGdzdF8yYl9kZWNpc2lvbnMpLlxuZXhwb3J0IHR5cGUgUmVzdCA9IChwYXRoOiBzdHJpbmcpID0+IFByb21pc2U8YW55PjtcbmNvbnN0IGVuYyA9IGVuY29kZVVSSUNvbXBvbmVudDtcblxuYXN5bmMgZnVuY3Rpb24gYWxsKHJlc3Q6IFJlc3QsIHBhdGg6IHN0cmluZywgb3JkZXI6IHN0cmluZyk6IFByb21pc2U8YW55W10+IHtcbiAgY29uc3Qgb3V0OiBhbnlbXSA9IFtdO1xuICBmb3IgKGxldCBvZmYgPSAwOyBvZmYgPCA1XzAwMF8wMDA7IG9mZiArPSAxMDAwKSB7XG4gICAgY29uc3Qgcm93cyA9IGF3YWl0IHJlc3QocGF0aCArIFwiJm9yZGVyPVwiICsgb3JkZXIgKyBcIiZsaW1pdD0xMDAwJm9mZnNldD1cIiArIG9mZik7XG4gICAgaWYgKCFBcnJheS5pc0FycmF5KHJvd3MpKSB0aHJvdyBuZXcgRXJyb3IoXCJ0aGUgY2xvdWQgY29weSBjb3VsZCBub3QgYmUgcmVhZFwiKTtcbiAgICBvdXQucHVzaCguLi5yb3dzKTsgaWYgKHJvd3MubGVuZ3RoIDwgMTAwMCkgYnJlYWs7XG4gIH1cbiAgcmV0dXJuIG91dDtcbn1cblxuZXhwb3J0IGNvbnN0IEhFQURTID0gXCJndWlkLGRheSxhbHRlcl9pZCx2dHlwZSx2bm8scGFydHksbmFycmF0aW9uLGNhbmNlbGxlZCxvcHRpb25hbCxkZWxldGVkX2F0LGdzdGluLHBvcyxyZWYscmVmX2RhdGUsY21wX2dzdGluLGlybixpcm5fYWNrX2RhdGUsZ3N0X3JlZ190eXBlLGdzdF9jb3VudHJ5LGdzdF9yY20sZ3N0X25hdHVyZSxnc3RfdGF4YWJpbGl0eSxnc3Rfc3VwcGx5LGdzdF9pbmVsaWdpYmxlLGdzdF9taXhlZCxnc3RfYWx0ZXJfaWRcIjtcblxuLy8gdGhlIG1vbnRoJ3MgYm9vazogZ3N0X2NhbGNfYm9vayAobWlncmF0aW9uIDE1MyksIHRoZSBzYW1lIGZ1bmN0aW9uIGdzdF9jYWxjX2NhY2hlZCBwaWNrcyBpdCB3aXRoXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gcGlja0Jvb2socmVzdDogUmVzdCwgcnBjOiAoZm46IHN0cmluZywgYTogUmVjb3JkPHN0cmluZywgdW5rbm93bj4pID0+IFByb21pc2U8YW55PiwgZmlybTogc3RyaW5nLCBjbGllbnQ6IHN0cmluZywgeW06IHN0cmluZykge1xuICBjb25zdCBpZCA9IGF3YWl0IHJwYyhcImdzdF9jYWxjX2Jvb2tcIiwgeyBwX2Zpcm06IGZpcm0sIHBfY2xpZW50OiBjbGllbnQsIHBfeW06IHltIH0pO1xuICBpZiAoIWlkKSByZXR1cm4gbnVsbDtcbiAgcmV0dXJuICgoYXdhaXQgcmVzdChcIi9yZXN0L3YxL3RhbGx5X2Jvb2tzP3NlbGVjdD1ib29rX2lkLGZpcm1faWQsY2xpZW50X2lkLGNvbXBhbnksZnJvbV9kYXRlLG9wZW5fYXNfb24sbGVkZ2Vyc19hdCZib29rX2lkPWVxLlwiICsgZW5jKFN0cmluZyhpZCkpKSkgfHwgW10pWzBdIHx8IG51bGw7XG59XG5cbmNvbnN0IGZ5T2YgPSAoeW06IHN0cmluZykgPT4geyBjb25zdCB5ID0gK3ltLnNsaWNlKDAsIDQpLCBtID0gK3ltLnNsaWNlKDQsIDYpLCBzID0gbSA+PSA0ID8geSA6IHkgLSAxOyByZXR1cm4gcyArIFwiLVwiICsgU3RyaW5nKChzICsgMSkgJSAxMDApLnBhZFN0YXJ0KDIsIFwiMFwiKTsgfTtcblxuLy8gZ3N0X2NhbGNfcm93cycgY29tcGFjdCBhbnN3ZXIgYXMgdGhlIHJvd3MgQm9va1NyYy5mcm9tQ29weSByZWFkcyAoZWFjaCBuYW1lIG9uZSBzdHJpbmcsIHNoYXJlZCBieSBpdHMgbGluZXMpXG5jb25zdCBDT0xTID0gSEVBRFMuc3BsaXQoXCIsXCIpO1xuZXhwb3J0IGZ1bmN0aW9uIHVucGFjayhwOiBhbnkpIHtcbiAgaWYgKCFwKSByZXR1cm4geyBoZWFkczogW10sIGxpbmVzOiBbXSwgYmlsbHM6IFtdIH07XG4gIGNvbnN0IEw6IHN0cmluZ1tdID0gKHAgJiYgcC5sZWRnZXJzKSB8fCBbXSwgaGVhZHM6IGFueVtdID0gW10sIGxpbmVzOiBhbnlbXSA9IFtdLCBiaWxsczogYW55W10gPSBbXTtcbiAgKChwICYmIHAuaGVhZHMpIHx8IFtdKS5mb3JFYWNoKCh4OiBhbnlbXSkgPT4ge1xuICAgIGNvbnN0IGg6IGFueSA9IHt9OyBDT0xTLmZvckVhY2goKGMsIGkpID0+IHsgaFtjXSA9IHhbaV07IH0pOyBoZWFkcy5wdXNoKGgpO1xuICAgIC8vIChtaWdyYXRpb24gMjEwKSB0aGUgRmluQ29tIGlkIGFmdGVyIHRoZSBsaW5lcyBhbmQgYmlsbHMsIHdoZW4gdGhlIGNsb3VkIGdpdmVzIGl0XG4gICAgaWYgKHgubGVuZ3RoID4gQ09MUy5sZW5ndGggKyAyICYmIHhbQ09MUy5sZW5ndGggKyAyXSkgaC5maW5jb21faWQgPSBTdHJpbmcoeFtDT0xTLmxlbmd0aCArIDJdKTtcbiAgICAoeFtDT0xTLmxlbmd0aF0gfHwgW10pLmZvckVhY2goKGw6IGFueVtdKSA9PiBsaW5lcy5wdXNoKHsgZ3VpZDogaC5ndWlkLCBsZWRnZXI6IExbbFswXV0sIGFtb3VudDogbFsxXSwgaHNuOiBsWzJdLCByYXRlOiBsWzNdIH0pKTtcbiAgICAoeFtDT0xTLmxlbmd0aCArIDFdIHx8IFtdKS5mb3JFYWNoKChiOiBhbnlbXSkgPT4gYmlsbHMucHVzaCh7IGd1aWQ6IGguZ3VpZCwgbGVkZ2VyOiBMW2JbMF1dLCBuYW1lOiBiWzFdLCB0eXBlOiBiWzJdLCBhbW91bnQ6IGJbM10sIGNyZWRpdF9kYXlzOiBiWzRdIH0pKTtcbiAgfSk7XG4gIHJldHVybiB7IGhlYWRzLCBsaW5lcywgYmlsbHMgfTtcbn1cbi8vIGdzdGluczogdGhlIGNsaWVudCdzIEdTVElOcyBhcyBnc3RfY2FsY19nc3RpbnMgZ2l2ZXMgdGhlbSAodGhlIHZlcnNpb24gY291bnRzIHRoZSAyQiBydW5zIGFuZCBkZWNpc2lvbnMgb2YgdGhlIHNhbWUpXG4vLyBtYWRlOiB0aGUgYm9vaydzIGVudHJpZXMgYXMgZ3N0LXJ1biBtYWRlIHRoZW0gYmVmb3JlIChnc3RfY2FsY19wcmVwLCBtaWdyYXRpb24gMTYyOiBCb29rU3JjLmZyb21Db3B5J3MgbGlzdCwga2VwdCBvblxuLy8gdGhlIGJvb2sncyB2ZXJzaW9uIGFuZCB0aGUgZW5naW5lKTsgdGhlIGJvb2sncyBvd24gcm93cyBhcmUgdGhlbiBub3QgcmVhZCAoaGVhZHMsIGxpbmVzIGFuZCBiaWxscyBlbXB0eSlcbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBsb2FkKHJlc3Q6IFJlc3QsIHJwYzogKGZuOiBzdHJpbmcsIGE6IFJlY29yZDxzdHJpbmcsIHVua25vd24+KSA9PiBQcm9taXNlPGFueT4sIGZpcm06IHN0cmluZywgY2xpZW50OiBzdHJpbmcsIGJvb2s6IGFueSwgY286IGFueSwgZnlzOiBzdHJpbmdbXSwgZ3N0aW5zOiBzdHJpbmdbXSwgbWFkZT86IGFueVtdKSB7XG4gIGNvbnN0IGJrID0gXCJib29rX2lkPWVxLlwiICsgZW5jKGJvb2suYm9va19pZCk7XG4gIGNvbnN0IFtwYWNrZWQsIGxlZGdlcnMsIGdyb3VwcywgaXRlbXMsIHNhbGVzXSA9IGF3YWl0IFByb21pc2UuYWxsKFtcbiAgICBtYWRlID8gbnVsbCA6IHJwYyhcImdzdF9jYWxjX3Jvd3NcIiwgeyBwX2Jvb2s6IGJvb2suYm9va19pZCB9KSxcbiAgICBhbGwocmVzdCwgXCIvcmVzdC92MS90YWxseV9sZWRnZXJzP3NlbGVjdD1uYW1lLHBhcmVudCxvcGVuLHBhbixnc3RpbiZtZXJnZWRfaW50bz1pcy5udWxsJmRlbGV0ZWRfYXQ9aXMubnVsbCZcIiArIGJrLCBcIm5hbWVcIiksXG4gICAgYWxsKHJlc3QsIFwiL3Jlc3QvdjEvdGFsbHlfZ3JvdXBzP3NlbGVjdD1uYW1lLHBhcmVudCZcIiArIGJrLCBcIm5hbWVcIikuY2F0Y2goKCkgPT4gW10pLFxuICAgIGFsbChyZXN0LCBcIi9yZXN0L3YxL2NsaWVudF9ib29rX2l0ZW1zP3NlbGVjdD1rZXksaXRlbSxvcmQsZGF0YSxkZWxldGVkJmZpcm1faWQ9ZXEuXCIgKyBlbmMoZmlybSkgKyBcIiZjbGllbnRfaWQ9ZXEuXCIgKyBlbmMoY2xpZW50KSArIFwiJmRlbGV0ZWQ9ZXEuZmFsc2VcIiwgXCJrZXksaXRlbVwiKSxcbiAgICBhbGwocmVzdCwgXCIvcmVzdC92MS9yZWNvcmRzP3NlbGVjdD1pZCxkYXRhJmZpcm1faWQ9ZXEuXCIgKyBlbmMoZmlybSkgKyBcIiZjbGllbnRfaWQ9ZXEuXCIgKyBlbmMoY2xpZW50KSArIFwiJmtpbmQ9ZXEuc2FsZXMmZGVsZXRlZD1ub3QuaXMudHJ1ZVwiLCBcImlkXCIpLFxuICBdKTtcbiAgY29uc3QgdTAgPSBEYXRlLm5vdygpLCB7IGhlYWRzLCBsaW5lcywgYmlsbHMgfSA9IHVucGFjayhwYWNrZWQpLCB1bnBhY2tNcyA9IERhdGUubm93KCkgLSB1MDtcbiAgLy8gdGhlIDJCIG1hdGNoaW5nIGtlcHQgYnkgZ3N0LTJiLW1hdGNoLCBhcyBpdHMgXCJnZXRcIiBzaG93cyBpdCB0byB0aGUgYXBwICh0aGUgcnVuLCB3aXRoIHRoZSBkZWNpc2lvbnMgdGFrZW4gb24gaXQpXG4gIGNvbnN0IHJ1bnM6IFJlY29yZDxzdHJpbmcsIGFueT4gPSB7fTtcbiAgZm9yIChjb25zdCBnIG9mIGdzdGlucykgZm9yIChjb25zdCBmeSBvZiBmeXMpIHtcbiAgICBjb25zdCB3ID0gXCJmaXJtX2lkPWVxLlwiICsgZW5jKGZpcm0pICsgXCImZ3N0aW49ZXEuXCIgKyBlbmMoZykgKyBcIiZmeT1lcS5cIiArIGVuYyhmeSk7XG4gICAgY29uc3QgcnVuID0gKChhd2FpdCByZXN0KFwiL3Jlc3QvdjEvZ3N0XzJiX3J1bnM/c2VsZWN0PWlkLHN0YXR1cyxkb25lX2F0LHF1ZXVlZF9hdCxyZXN1bHQmXCIgKyB3ICsgXCImc3RhdHVzPWVxLmRvbmUmb3JkZXI9aWQuZGVzYyZsaW1pdD0xXCIpLmNhdGNoKCgpID0+IFtdKSkgfHwgW10pWzBdO1xuICAgIGlmICghcnVuKSBjb250aW51ZTtcbiAgICBjb25zdCBkZWMgPSAoYXdhaXQgcmVzdChcIi9yZXN0L3YxL2dzdF8yYl9kZWNpc2lvbnM/c2VsZWN0PXBhaXJfaWQsZGVjaXNpb24mXCIgKyB3KS5jYXRjaCgoKSA9PiBbXSkpIHx8IFtdO1xuICAgIHJ1bnNbZyArIFwifFwiICsgZnldID0geyBpZDogcnVuLmlkLCBzdGF0dXM6IHJ1bi5zdGF0dXMsIGF0OiBydW4uZG9uZV9hdCB8fCBydW4ucXVldWVkX2F0LCByZXN1bHQ6IHJ1bi5yZXN1bHQsIGRlY2lzaW9uczogT2JqZWN0LmZyb21FbnRyaWVzKGRlYy5tYXAoKHI6IGFueSkgPT4gW3IucGFpcl9pZCwgci5kZWNpc2lvbl0pKSB9O1xuICB9XG4gIGNvbnN0IHNhbGVzRGF0YSA9IHNhbGVzLm1hcCgocjogYW55KSA9PiByLmRhdGEpLmZpbHRlcihCb29sZWFuKTtcbiAgcmV0dXJuIHsgY2xpZW50LCBjbywgYm9vaywgaGVhZHMsIGxpbmVzLCBiaWxscywgbWFkZTogbWFkZSB8fCBudWxsLCBmcm9tUHJlcDogISFtYWRlLCBsZWRnZXJzLCBncm91cHMsIGl0ZW1zLCBzYWxlczogc2FsZXNEYXRhLCBzYWxlc1NlZW46IGF3YWl0IHNhbGVzU2VlbihyZXN0LCBiaywgc2FsZXNEYXRhKSwgcnVucywgdW5wYWNrTXMgfTtcbn1cbi8vIChyZS1yZXZpZXcgb2YgZmZkMTQwMmQwKSB3aGljaCBtYXJrZXRwbGFjZSBpbnZvaWNlcyBvZiBTYWxlcyB0aGUgYm9vaydzIGVudHJpZXMgc2hvdyAoR1NUUi5pbkJvb2tzOiBhbiBpbnZvaWNlIGluIHRoZVxuLy8gYm9va3MgaXMgY291bnRlZCBhcyBpdHMgZW50cnksIGVsc2UgZnJvbSBTYWxlcyk6IHRoZSBlbnRyaWVzIGNhcnJ5aW5nIHRoZWlyIEZpbkNvbSBpZHMgKHRhbGx5X3ZvdWNoZXJzLmZpbmNvbV9pZCxcbi8vIG1pZ3JhdGlvbiAzNywgcmVhZCBieSB0aGUgYnJpZGdlIGZyb20gdGhlIHdob2xlIG5hcnJhdGlvbiksIGFuZCwgZm9yIG9uZSBmb3VuZCBhbHJlYWR5IGluIFRhbGx5IChpbnRhbGx5KSwgdGhlIHNhbGVzIG9mXG4vLyBpdHMgbnVtYmVyIChUYWxseSdzIG93biwgdGFsbHlNYXRjaCwgd2hlbiBrbm93bikgd2l0aCBlYWNoIG9uZSdzIHRvdGFsIChpdHMgbGFyZ2VzdCBsaW5lOiB0aGUgcGFydHkncykuIFRoZSBtb250aCBzdGVwXG4vLyBoYXMgbm8gZW50cmllcyBvZiBpdHMgb3duIHRvIGxvb2sgaW4uXG4vLyAoZmluYWwgcmV2aWV3IG9mIDE1N2RhNjQxZikgYSByZWFkIHRoYXQgZmFpbHMgaXMgYW4gZXJyb3I6IHRoZSBydW4gZmFpbHMgYW5kIHRoZSBhcHAgd29ya3MgdGhlIG1vbnRoIG91dCBpdHNlbGYgKGFzXG4vLyBcIm5vdGhpbmcgc2VlblwiIGl0IHdvdWxkIGNvdW50IGEgcG9zdGVkIGludm9pY2UgdHdpY2UpOyBldmVyeSBtYXJrZXRwbGFjZSBpbnZvaWNlIGJ1dCBhbiBpZ25vcmVkIG9uZSBpcyBhc2tlZCBhYm91dCwgaW5cbi8vIGFueSBzdGF0dXMgKG9uZSBzdGlsbCBcInJlYWR5XCIgd2hvc2UgdGFnZ2VkIGVudHJ5IGlzIGFscmVhZHkgaW4gdGhlIGJvb2sgaXMgY291bnRlZCBvbmNlLCBhcyB0aGUgYXBwIGNvdW50cyBpdCksIDIwMCBhdFxuLy8gYSB0aW1lLCA0IHJlcXVlc3RzIGF0IG9uY2VcbmNvbnN0IFNFRU5fQkFUQ0ggPSAyMDAsIFNFRU5fQVRfT05DRSA9IDQ7XG5hc3luYyBmdW5jdGlvbiBpbkJhdGNoZXMoeHM6IHN0cmluZ1tdLCBmbjogKHBhcnQ6IHN0cmluZ1tdKSA9PiBQcm9taXNlPHZvaWQ+KSB7XG4gIGNvbnN0IHBhcnRzOiBzdHJpbmdbXVtdID0gW107XG4gIGZvciAobGV0IGkgPSAwOyBpIDwgeHMubGVuZ3RoOyBpICs9IFNFRU5fQkFUQ0gpIHBhcnRzLnB1c2goeHMuc2xpY2UoaSwgaSArIFNFRU5fQkFUQ0gpKTtcbiAgZm9yIChsZXQgaSA9IDA7IGkgPCBwYXJ0cy5sZW5ndGg7IGkgKz0gU0VFTl9BVF9PTkNFKSBhd2FpdCBQcm9taXNlLmFsbChwYXJ0cy5zbGljZShpLCBpICsgU0VFTl9BVF9PTkNFKS5tYXAoZm4pKTtcbn1cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBzYWxlc1NlZW4ocmVzdDogUmVzdCwgYms6IHN0cmluZywgc2FsZXM6IGFueVtdKSB7XG4gIGNvbnN0IG1zID0gc2FsZXMuZmlsdGVyKCh2OiBhbnkpID0+IHYgJiYgdi5zb3VyY2UgPT09IFwibWFya2V0XCIgJiYgdi5zdGF0dXMgIT09IFwiaWdub3JlZFwiICYmIHYuaWQpO1xuICBjb25zdCBmaWRzOiBzdHJpbmdbXSA9IFtdLCBoZWFkczogYW55W10gPSBbXTtcbiAgY29uc3QgcSA9ICh4czogc3RyaW5nW10pID0+IHhzLm1hcCgoeCkgPT4gZW5jKCdcIicgKyBTdHJpbmcoeCkucmVwbGFjZSgvXCIvZywgXCJcIikgKyAnXCInKSkuam9pbihcIixcIik7XG4gIGNvbnN0IGxpc3QgPSAocjogYW55KSA9PiB7IGlmICghQXJyYXkuaXNBcnJheShyKSkgdGhyb3cgbmV3IEVycm9yKFwidGhlIGNsb3VkIGNvcHkncyBlbnRyaWVzIGNvdWxkIG5vdCBiZSByZWFkXCIpOyByZXR1cm4gcjsgfTtcbiAgY29uc3QgaWRzID0gbXMubWFwKCh2OiBhbnkpID0+IFN0cmluZyh2LmlkKSk7XG4gIGNvbnN0IHRpbiA9IG1zLmZpbHRlcigodjogYW55KSA9PiB2LnN0YXR1cyA9PT0gXCJpbnRhbGx5XCIpO1xuICBjb25zdCBub3MgPSBBcnJheS5mcm9tKG5ldyBTZXQodGluLm1hcCgodjogYW55KSA9PiBTdHJpbmcoKCh2LnRhbGx5TWF0Y2ggfHwge30pLm51bWJlcikgfHwgKHYueCB8fCB7fSkubnVtYmVyIHx8IFwiXCIpLnRyaW0oKSkuZmlsdGVyKEJvb2xlYW4pKSk7XG4gIGF3YWl0IGluQmF0Y2hlcyhpZHMsIGFzeW5jIChwYXJ0KSA9PiB7XG4gICAgbGlzdChhd2FpdCByZXN0KFwiL3Jlc3QvdjEvdGFsbHlfdm91Y2hlcnM/c2VsZWN0PWZpbmNvbV9pZCZcIiArIGJrICsgXCImZGVsZXRlZF9hdD1pcy5udWxsJmZpbmNvbV9pZD1pbi4oXCIgKyBxKHBhcnQpICsgXCIpXCIpKS5mb3JFYWNoKCh4OiBhbnkpID0+IHsgaWYgKHggJiYgeC5maW5jb21faWQpIGZpZHMucHVzaChTdHJpbmcoeC5maW5jb21faWQpKTsgfSk7XG4gIH0pO1xuICBjb25zdCBmb3VuZDogYW55W10gPSBbXTtcbiAgYXdhaXQgaW5CYXRjaGVzKG5vcywgYXN5bmMgKHBhcnQpID0+IHtcbiAgICBsaXN0KGF3YWl0IHJlc3QoXCIvcmVzdC92MS90YWxseV92b3VjaGVycz9zZWxlY3Q9Z3VpZCx2bm8sZGF5LHZ0eXBlJlwiICsgYmsgKyBcIiZkZWxldGVkX2F0PWlzLm51bGwmdm5vPWluLihcIiArIHEocGFydCkgKyBcIilcIikpLmZvckVhY2goKHg6IGFueSkgPT4geyBpZiAoeCAmJiB4LnZubyAmJiB4Lmd1aWQpIGZvdW5kLnB1c2goeCk7IH0pO1xuICB9KTtcbiAgY29uc3QgdG90OiBSZWNvcmQ8c3RyaW5nLCBudW1iZXI+ID0ge307XG4gIGF3YWl0IGluQmF0Y2hlcyhmb3VuZC5tYXAoKHgpID0+IFN0cmluZyh4Lmd1aWQpKSwgYXN5bmMgKHBhcnQpID0+IHtcbiAgICBsaXN0KGF3YWl0IHJlc3QoXCIvcmVzdC92MS90YWxseV9saW5lcz9zZWxlY3Q9Z3VpZCxhbW91bnQmXCIgKyBiayArIFwiJmd1aWQ9aW4uKFwiICsgcShwYXJ0KSArIFwiKVwiKSkuZm9yRWFjaCgobDogYW55KSA9PiB7IGNvbnN0IGEgPSBNYXRoLmFicyhOdW1iZXIobCAmJiBsLmFtb3VudCkgfHwgMCk7IGlmIChsICYmIGwuZ3VpZCAmJiBhID4gKHRvdFtsLmd1aWRdIHx8IDApKSB0b3RbbC5ndWlkXSA9IGE7IH0pO1xuICB9KTtcbiAgZm91bmQuZm9yRWFjaCgoeCkgPT4gaGVhZHMucHVzaCh7IHZubzogeC52bm8sIGRheTogeC5kYXksIHZ0eXBlOiB4LnZ0eXBlLCB0b3RhbDogTWF0aC5yb3VuZCgodG90W3guZ3VpZF0gfHwgMCkgKiAxMDApIC8gMTAwIH0pKTtcbiAgcmV0dXJuIHsgZmlkcywgaGVhZHMgfTtcbn1cbmV4cG9ydCB7IGZ5T2YgfTtcbiJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiQUFBQSwwSEFBMEg7QUFDMUgsNkhBQTZIO0FBQzdILHFIQUFxSDtBQUNySCxzREFBc0Q7QUFDdEQsdUhBQXVIO0FBQ3ZILHlIQUF5SDtBQUV6SCxNQUFNLE1BQU07QUFFWixlQUFlLElBQUksSUFBVSxFQUFFLElBQVksRUFBRSxLQUFhO0VBQ3hELE1BQU0sTUFBYSxFQUFFO0VBQ3JCLElBQUssSUFBSSxNQUFNLEdBQUcsTUFBTSxXQUFXLE9BQU8sS0FBTTtJQUM5QyxNQUFNLE9BQU8sTUFBTSxLQUFLLE9BQU8sWUFBWSxRQUFRLHdCQUF3QjtJQUMzRSxJQUFJLENBQUMsTUFBTSxPQUFPLENBQUMsT0FBTyxNQUFNLElBQUksTUFBTTtJQUMxQyxJQUFJLElBQUksSUFBSTtJQUFPLElBQUksS0FBSyxNQUFNLEdBQUcsTUFBTTtFQUM3QztFQUNBLE9BQU87QUFDVDtBQUVBLE9BQU8sTUFBTSxRQUFRLDBPQUEwTztBQUUvUCxtR0FBbUc7QUFDbkcsT0FBTyxlQUFlLFNBQVMsSUFBVSxFQUFFLEdBQTZELEVBQUUsSUFBWSxFQUFFLE1BQWMsRUFBRSxFQUFVO0VBQ2hKLE1BQU0sS0FBSyxNQUFNLElBQUksaUJBQWlCO0lBQUUsUUFBUTtJQUFNLFVBQVU7SUFBUSxNQUFNO0VBQUc7RUFDakYsSUFBSSxDQUFDLElBQUksT0FBTztFQUNoQixPQUFPLENBQUMsQUFBQyxNQUFNLEtBQUssOEdBQThHLElBQUksT0FBTyxTQUFVLEVBQUUsQ0FBQyxDQUFDLEVBQUUsSUFBSTtBQUNuSztBQUVBLE1BQU0sT0FBTyxDQUFDO0VBQWlCLE1BQU0sSUFBSSxDQUFDLEdBQUcsS0FBSyxDQUFDLEdBQUcsSUFBSSxJQUFJLENBQUMsR0FBRyxLQUFLLENBQUMsR0FBRyxJQUFJLElBQUksS0FBSyxJQUFJLElBQUksSUFBSTtFQUFHLE9BQU8sSUFBSSxNQUFNLE9BQU8sQ0FBQyxJQUFJLENBQUMsSUFBSSxLQUFLLFFBQVEsQ0FBQyxHQUFHO0FBQU07QUFFaEssK0dBQStHO0FBQy9HLE1BQU0sT0FBTyxNQUFNLEtBQUssQ0FBQztBQUN6QixPQUFPLFNBQVMsT0FBTyxDQUFNO0VBQzNCLElBQUksQ0FBQyxHQUFHLE9BQU87SUFBRSxPQUFPLEVBQUU7SUFBRSxPQUFPLEVBQUU7SUFBRSxPQUFPLEVBQUU7RUFBQztFQUNqRCxNQUFNLElBQWMsQUFBQyxLQUFLLEVBQUUsT0FBTyxJQUFLLEVBQUUsRUFBRSxRQUFlLEVBQUUsRUFBRSxRQUFlLEVBQUUsRUFBRSxRQUFlLEVBQUU7RUFDbkcsQ0FBQyxBQUFDLEtBQUssRUFBRSxLQUFLLElBQUssRUFBRSxFQUFFLE9BQU8sQ0FBQyxDQUFDO0lBQzlCLE1BQU0sSUFBUyxDQUFDO0lBQUcsS0FBSyxPQUFPLENBQUMsQ0FBQyxHQUFHO01BQVEsQ0FBQyxDQUFDLEVBQUUsR0FBRyxDQUFDLENBQUMsRUFBRTtJQUFFO0lBQUksTUFBTSxJQUFJLENBQUM7SUFDeEUsbUZBQW1GO0lBQ25GLElBQUksRUFBRSxNQUFNLEdBQUcsS0FBSyxNQUFNLEdBQUcsS0FBSyxDQUFDLENBQUMsS0FBSyxNQUFNLEdBQUcsRUFBRSxFQUFFLEVBQUUsU0FBUyxHQUFHLE9BQU8sQ0FBQyxDQUFDLEtBQUssTUFBTSxHQUFHLEVBQUU7SUFDN0YsQ0FBQyxDQUFDLENBQUMsS0FBSyxNQUFNLENBQUMsSUFBSSxFQUFFLEVBQUUsT0FBTyxDQUFDLENBQUMsSUFBYSxNQUFNLElBQUksQ0FBQztRQUFFLE1BQU0sRUFBRSxJQUFJO1FBQUUsUUFBUSxDQUFDLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQztRQUFFLFFBQVEsQ0FBQyxDQUFDLEVBQUU7UUFBRSxLQUFLLENBQUMsQ0FBQyxFQUFFO1FBQUUsTUFBTSxDQUFDLENBQUMsRUFBRTtNQUFDO0lBQzdILENBQUMsQ0FBQyxDQUFDLEtBQUssTUFBTSxHQUFHLEVBQUUsSUFBSSxFQUFFLEVBQUUsT0FBTyxDQUFDLENBQUMsSUFBYSxNQUFNLElBQUksQ0FBQztRQUFFLE1BQU0sRUFBRSxJQUFJO1FBQUUsUUFBUSxDQUFDLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQztRQUFFLE1BQU0sQ0FBQyxDQUFDLEVBQUU7UUFBRSxNQUFNLENBQUMsQ0FBQyxFQUFFO1FBQUUsUUFBUSxDQUFDLENBQUMsRUFBRTtRQUFFLGFBQWEsQ0FBQyxDQUFDLEVBQUU7TUFBQztFQUN2SjtFQUNBLE9BQU87SUFBRTtJQUFPO0lBQU87RUFBTTtBQUMvQjtBQUNBLHVIQUF1SDtBQUN2SCx1SEFBdUg7QUFDdkgsMkdBQTJHO0FBQzNHLE9BQU8sZUFBZSxLQUFLLElBQVUsRUFBRSxHQUE2RCxFQUFFLElBQVksRUFBRSxNQUFjLEVBQUUsSUFBUyxFQUFFLEVBQU8sRUFBRSxHQUFhLEVBQUUsTUFBZ0IsRUFBRSxJQUFZO0VBQ25NLE1BQU0sS0FBSyxnQkFBZ0IsSUFBSSxLQUFLLE9BQU87RUFDM0MsTUFBTSxDQUFDLFFBQVEsU0FBUyxRQUFRLE9BQU8sTUFBTSxHQUFHLE1BQU0sUUFBUSxHQUFHLENBQUM7SUFDaEUsT0FBTyxPQUFPLElBQUksaUJBQWlCO01BQUUsUUFBUSxLQUFLLE9BQU87SUFBQztJQUMxRCxJQUFJLE1BQU0scUdBQXFHLElBQUk7SUFDbkgsSUFBSSxNQUFNLDhDQUE4QyxJQUFJLFFBQVEsS0FBSyxDQUFDLElBQU0sRUFBRTtJQUNsRixJQUFJLE1BQU0sNEVBQTRFLElBQUksUUFBUSxtQkFBbUIsSUFBSSxVQUFVLHFCQUFxQjtJQUN4SixJQUFJLE1BQU0sZ0RBQWdELElBQUksUUFBUSxtQkFBbUIsSUFBSSxVQUFVLHNDQUFzQztHQUM5STtFQUNELE1BQU0sS0FBSyxLQUFLLEdBQUcsSUFBSSxFQUFFLEtBQUssRUFBRSxLQUFLLEVBQUUsS0FBSyxFQUFFLEdBQUcsT0FBTyxTQUFTLFdBQVcsS0FBSyxHQUFHLEtBQUs7RUFDekYsbUhBQW1IO0VBQ25ILE1BQU0sT0FBNEIsQ0FBQztFQUNuQyxLQUFLLE1BQU0sS0FBSyxPQUFRLEtBQUssTUFBTSxNQUFNLElBQUs7SUFDNUMsTUFBTSxJQUFJLGdCQUFnQixJQUFJLFFBQVEsZUFBZSxJQUFJLEtBQUssWUFBWSxJQUFJO0lBQzlFLE1BQU0sTUFBTSxDQUFDLEFBQUMsTUFBTSxLQUFLLG9FQUFvRSxJQUFJLHlDQUF5QyxLQUFLLENBQUMsSUFBTSxFQUFFLEtBQU0sRUFBRSxDQUFDLENBQUMsRUFBRTtJQUNwSyxJQUFJLENBQUMsS0FBSztJQUNWLE1BQU0sTUFBTSxBQUFDLE1BQU0sS0FBSyx1REFBdUQsR0FBRyxLQUFLLENBQUMsSUFBTSxFQUFFLEtBQU0sRUFBRTtJQUN4RyxJQUFJLENBQUMsSUFBSSxNQUFNLEdBQUcsR0FBRztNQUFFLElBQUksSUFBSSxFQUFFO01BQUUsUUFBUSxJQUFJLE1BQU07TUFBRSxJQUFJLElBQUksT0FBTyxJQUFJLElBQUksU0FBUztNQUFFLFFBQVEsSUFBSSxNQUFNO01BQUUsV0FBVyxPQUFPLFdBQVcsQ0FBQyxJQUFJLEdBQUcsQ0FBQyxDQUFDLElBQVc7VUFBQyxFQUFFLE9BQU87VUFBRSxFQUFFLFFBQVE7U0FBQztJQUFHO0VBQzNMO0VBQ0EsTUFBTSxZQUFZLE1BQU0sR0FBRyxDQUFDLENBQUMsSUFBVyxFQUFFLElBQUksRUFBRSxNQUFNLENBQUM7RUFDdkQsT0FBTztJQUFFO0lBQVE7SUFBSTtJQUFNO0lBQU87SUFBTztJQUFPLE1BQU0sUUFBUTtJQUFNLFVBQVUsQ0FBQyxDQUFDO0lBQU07SUFBUztJQUFRO0lBQU8sT0FBTztJQUFXLFdBQVcsTUFBTSxVQUFVLE1BQU0sSUFBSTtJQUFZO0lBQU07RUFBUztBQUNsTTtBQUNBLHdIQUF3SDtBQUN4SCxvSEFBb0g7QUFDcEgsMEhBQTBIO0FBQzFILHlIQUF5SDtBQUN6SCx3Q0FBd0M7QUFDeEMsc0hBQXNIO0FBQ3RILHlIQUF5SDtBQUN6SCx5SEFBeUg7QUFDekgsNkJBQTZCO0FBQzdCLE1BQU0sYUFBYSxLQUFLLGVBQWU7QUFDdkMsZUFBZSxVQUFVLEVBQVksRUFBRSxFQUFxQztFQUMxRSxNQUFNLFFBQW9CLEVBQUU7RUFDNUIsSUFBSyxJQUFJLElBQUksR0FBRyxJQUFJLEdBQUcsTUFBTSxFQUFFLEtBQUssV0FBWSxNQUFNLElBQUksQ0FBQyxHQUFHLEtBQUssQ0FBQyxHQUFHLElBQUk7RUFDM0UsSUFBSyxJQUFJLElBQUksR0FBRyxJQUFJLE1BQU0sTUFBTSxFQUFFLEtBQUssYUFBYyxNQUFNLFFBQVEsR0FBRyxDQUFDLE1BQU0sS0FBSyxDQUFDLEdBQUcsSUFBSSxjQUFjLEdBQUcsQ0FBQztBQUM5RztBQUNBLE9BQU8sZUFBZSxVQUFVLElBQVUsRUFBRSxFQUFVLEVBQUUsS0FBWTtFQUNsRSxNQUFNLEtBQUssTUFBTSxNQUFNLENBQUMsQ0FBQyxJQUFXLEtBQUssRUFBRSxNQUFNLEtBQUssWUFBWSxFQUFFLE1BQU0sS0FBSyxhQUFhLEVBQUUsRUFBRTtFQUNoRyxNQUFNLE9BQWlCLEVBQUUsRUFBRSxRQUFlLEVBQUU7RUFDNUMsTUFBTSxJQUFJLENBQUMsS0FBaUIsR0FBRyxHQUFHLENBQUMsQ0FBQyxJQUFNLElBQUksTUFBTSxPQUFPLEdBQUcsT0FBTyxDQUFDLE1BQU0sTUFBTSxNQUFNLElBQUksQ0FBQztFQUM3RixNQUFNLE9BQU8sQ0FBQztJQUFhLElBQUksQ0FBQyxNQUFNLE9BQU8sQ0FBQyxJQUFJLE1BQU0sSUFBSSxNQUFNO0lBQStDLE9BQU87RUFBRztFQUMzSCxNQUFNLE1BQU0sR0FBRyxHQUFHLENBQUMsQ0FBQyxJQUFXLE9BQU8sRUFBRSxFQUFFO0VBQzFDLE1BQU0sTUFBTSxHQUFHLE1BQU0sQ0FBQyxDQUFDLElBQVcsRUFBRSxNQUFNLEtBQUs7RUFDL0MsTUFBTSxNQUFNLE1BQU0sSUFBSSxDQUFDLElBQUksSUFBSSxJQUFJLEdBQUcsQ0FBQyxDQUFDLElBQVcsT0FBTyxBQUFDLENBQUMsRUFBRSxVQUFVLElBQUksQ0FBQyxDQUFDLEVBQUUsTUFBTSxJQUFLLENBQUMsRUFBRSxDQUFDLElBQUksQ0FBQyxDQUFDLEVBQUUsTUFBTSxJQUFJLElBQUksSUFBSSxJQUFJLE1BQU0sQ0FBQztFQUNwSSxNQUFNLFVBQVUsS0FBSyxPQUFPO0lBQzFCLEtBQUssTUFBTSxLQUFLLDhDQUE4QyxLQUFLLHVDQUF1QyxFQUFFLFFBQVEsTUFBTSxPQUFPLENBQUMsQ0FBQztNQUFhLElBQUksS0FBSyxFQUFFLFNBQVMsRUFBRSxLQUFLLElBQUksQ0FBQyxPQUFPLEVBQUUsU0FBUztJQUFJO0VBQ3hNO0VBQ0EsTUFBTSxRQUFlLEVBQUU7RUFDdkIsTUFBTSxVQUFVLEtBQUssT0FBTztJQUMxQixLQUFLLE1BQU0sS0FBSyx1REFBdUQsS0FBSyxpQ0FBaUMsRUFBRSxRQUFRLE1BQU0sT0FBTyxDQUFDLENBQUM7TUFBYSxJQUFJLEtBQUssRUFBRSxHQUFHLElBQUksRUFBRSxJQUFJLEVBQUUsTUFBTSxJQUFJLENBQUM7SUFBSTtFQUM5TDtFQUNBLE1BQU0sTUFBOEIsQ0FBQztFQUNyQyxNQUFNLFVBQVUsTUFBTSxHQUFHLENBQUMsQ0FBQyxJQUFNLE9BQU8sRUFBRSxJQUFJLElBQUksT0FBTztJQUN2RCxLQUFLLE1BQU0sS0FBSyw2Q0FBNkMsS0FBSyxlQUFlLEVBQUUsUUFBUSxNQUFNLE9BQU8sQ0FBQyxDQUFDO01BQWEsTUFBTSxJQUFJLEtBQUssR0FBRyxDQUFDLE9BQU8sS0FBSyxFQUFFLE1BQU0sS0FBSztNQUFJLElBQUksS0FBSyxFQUFFLElBQUksSUFBSSxJQUFJLENBQUMsR0FBRyxDQUFDLEVBQUUsSUFBSSxDQUFDLElBQUksQ0FBQyxHQUFHLEdBQUcsQ0FBQyxFQUFFLElBQUksQ0FBQyxHQUFHO0lBQUc7RUFDck87RUFDQSxNQUFNLE9BQU8sQ0FBQyxDQUFDLElBQU0sTUFBTSxJQUFJLENBQUM7TUFBRSxLQUFLLEVBQUUsR0FBRztNQUFFLEtBQUssRUFBRSxHQUFHO01BQUUsT0FBTyxFQUFFLEtBQUs7TUFBRSxPQUFPLEtBQUssS0FBSyxDQUFDLENBQUMsR0FBRyxDQUFDLEVBQUUsSUFBSSxDQUFDLElBQUksQ0FBQyxJQUFJLE9BQU87SUFBSTtFQUM1SCxPQUFPO0lBQUU7SUFBTTtFQUFNO0FBQ3ZCO0FBQ0EsU0FBUyxJQUFJLEdBQUcifQ==
// denoCacheMetadata=16846712400157600976,6793636601534134278