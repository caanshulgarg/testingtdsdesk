// deno run --allow-all tests/run_gst_sales_seen.ts - gst-run's view of the marketplace invoices of Sales that the book's
// entries show (server/gst-run/data.ts salesSeen, engine.js seenOf; GSTR.inBooks reads it), on made-up rows only.
// Run by tests/run_gst_cloud.js (section 6). The final review of 157da641f:
//   B. a failed read is an error (the run fails and the app works the month out itself), never "nothing seen", which
//      would count a posted invoice twice; gst_calc_rows' heads carry the FinCom id (migration 210, read when there)
//   1. an invoice found already in Tally on a sale of the client's own type ("Tax Invoice", "Amazon Invoice") is seen
//   2. only invoices posted, queued for posting or in Tally are asked about; 4,000 of them within the run's budget
//      (SHARE_BUDGET, 1,500 ms) with each answer taking 30 ms
//   3. (with run_gst_audit_fix.js 10) the entry's total goes with its number and date
import { salesSeen, unpack, HEADS } from "../server/gst-run/data.ts";
import { seenOf } from "../server/gst-run/engine.js";
import * as E from "../server/_shared/gst3b.js";
let fails = 0;
const ok = (c, w)=>{
  console.log((c ? "  ok   " : "  FAIL ") + w);
  if (!c) fails++;
};
const BK = "book_id=eq.bk-1";
const inv = (id, no, status, o = {})=>Object.assign({
    id,
    source: "market",
    status,
    x: {
      number: no,
      date: "2025-10-01",
      total: 11800,
      taxable: 10000
    }
  }, o);
// B. a failing fetch
{
  const rest = async (_p)=>{
    throw Object.assign(new Error("HTTP 503"), {
      status: 503
    });
  };
  let err = "";
  try {
    await salesSeen(rest, BK, [
      inv("mk1", "AMZ-21", "posted")
    ]);
  } catch (e) {
    err = String(e.message || e);
  }
  ok(/503/.test(err), "B. a read that fails is an error, never nothing seen (" + (err || "no error") + ")");
  const p = {
    ledgers: [
      "Retail Customer",
      "Sales"
    ],
    heads: [
      [
        ...HEADS.split(",").map((c)=>c === "guid" ? "g1" : c === "vno" ? "AMZ-21" : c === "day" ? "2025-10-01" : c === "vtype" ? "Sales" : null),
        [
          [
            0,
            -100,
            null,
            null
          ],
          [
            1,
            100,
            null,
            null
          ]
        ],
        [],
        "mk1"
      ]
    ]
  };
  const u = unpack(p), v = E.BookSrc.fromCopy(u.heads, u.lines, u.bills)[0];
  ok(u.heads[0].fincom_id === "mk1" && v && v.fid === "mk1", "B. gst_calc_rows' heads with the FinCom id after the bills (migration 210): the entry's fid (" + (v && v.fid) + ")");
  const u0 = unpack({
    ledgers: [],
    heads: [
      [
        ...HEADS.split(",").map((c)=>c === "guid" ? "g1" : null),
        [],
        []
      ]
    ]
  });
  ok(u0.heads.length === 1 && !u0.heads[0].fincom_id, "B. an answer without it (migration 210 not applied) read as before");
}// 1. a sale of the client's own voucher type
{
  const s = seenOf({
    fids: [],
    heads: [
      {
        vno: "AMZ-21",
        day: "2025-10-01",
        vtype: "Tax Invoice",
        total: 11800
      },
      {
        vno: "FK-31",
        day: "2025-10-01",
        vtype: "Amazon Invoice",
        total: 5900
      }
    ]
  });
  const ks = (s && s.nos || []).map((n)=>n.k);
  ok(ks.includes(E.GSTR.saleNoKey("AMZ-21", "20251001")) && ks.includes(E.GSTR.saleNoKey("FK-31", "20251001")), "1. sales of the types \"Tax Invoice\" and \"Amazon Invoice\" are seen (" + JSON.stringify(ks) + ")");
}// 2. which invoices are asked about, how many at a time, and the time
{
  const asked = [];
  let calls = 0, open = 0, most = 0;
  const rest = async (p)=>{
    calls++;
    open++;
    most = Math.max(most, open);
    await new Promise((r)=>setTimeout(r, 30));
    open--;
    const m = /fincom_id=in\.\(([^)]*)\)/.exec(p);
    if (m) {
      const ids = decodeURIComponent(m[1]).split(",").map((x)=>x.replace(/"/g, ""));
      asked.push(...ids);
      return ids.filter((x)=>/0$/.test(x)).map((x)=>({
          fincom_id: x
        }));
    }
    return [];
  };
  const list = [];
  for(let i = 0; i < 4000; i++)list.push(inv("p" + i, "P-" + i, i % 3 === 0 ? "posted" : i % 3 === 1 ? "review" : "ready", i % 3 === 2 ? {
    postJob: "job-" + i
  } : {}));
  list.push(inv("r-never", "R-1", "review"), inv("ig", "I-1", "ignored"));
  const t0 = Date.now(), s = await salesSeen(rest, BK, list), ms = Date.now() - t0;
  // (closing the edge) every invoice but an ignored one is asked about: one in any status whose tagged entry is in the books
  const want = list.filter((v)=>v.status !== "ignored").length;
  ok(asked.length === want && asked.includes("r-never") && asked.includes("p1") && !asked.includes("ig"), "2. every marketplace invoice but the ignored one is asked about: " + asked.length + " of " + list.length + " (" + want + ")");
  ok(ms <= 1500 && calls <= Math.ceil(want / 200) + 2 && most > 1 && most <= 4, "2. " + want + " invoices in " + calls + " requests, " + most + " at a time, " + ms + " ms (within the run's 1,500 ms)");
  ok(s.fids.length === asked.filter((x)=>/0$/.test(x)).length, "2. the FinCom ids found: " + s.fids.length);
}// 3. an invoice in Tally: its number (Tally's own, tallyMatch) with the entry's total
{
  const rest = async (p)=>{
    if (/vno=in/.test(p)) return [
      {
        guid: "g9",
        vno: "AMZ21",
        day: "2025-10-02",
        vtype: "Tax Invoice"
      }
    ];
    if (/tally_lines/.test(p)) return [
      {
        guid: "g9",
        amount: -5900
      },
      {
        guid: "g9",
        amount: 5000
      },
      {
        guid: "g9",
        amount: 900
      }
    ];
    return [];
  };
  const s = await salesSeen(rest, BK, [
    inv("t1", "AMZ-21", "intally", {
      tallyMatch: {
        number: "AMZ21",
        date: "20251002"
      }
    })
  ]);
  ok(s.heads.length === 1 && s.heads[0].total === 5900 && s.heads[0].vno === "AMZ21", "3. an invoice in Tally: the entry of Tally's number AMZ21, its total 5,900 (" + JSON.stringify(s.heads) + ")");
}// 4. an invoice still "ready" whose tagged entry is in the book (the entry came back before the invoice was marked): gst-run
// sees it and counts it once, as its entry, never from Sales too
{
  const rest = async (p)=>/fincom_id=in/.test(p) && /rdy1/.test(decodeURIComponent(p)) ? [
      {
        fincom_id: "rdy1"
      }
    ] : [];
  const r = inv("rdy1", "AMZ-41", "ready", {
    x: {
      number: "AMZ-41",
      date: "2025-10-01",
      total: 1180,
      taxable: 1000,
      igst: 180,
      cgst: 0,
      sgst: 0,
      ecommerce: "amazon"
    }
  });
  const seen = await salesSeen(rest, BK, [
    r
  ]);
  const G = globalThis, was = G.S;
  G.S = {
    coId: "c1",
    books: {
      cid: "c1",
      vouchers: [],
      meta: {},
      salesSeen: seenOf(seen)
    },
    sales: {
      cid: "c1",
      list: [
        r
      ]
    }
  };
  try {
    const rows = E.GSTR.marketRows("202510");
    ok(seen.fids.includes("rdy1") && rows.length === 1 && rows[0].booked && !E.GSTR.fromSales("202510").length, "4. a \"ready\" invoice whose tagged entry is in the book: seen by gst-run, counted as its entry only, none from Sales (" + JSON.stringify(seen.fids) + ")");
  } finally{
    G.S = was;
  }
}console.log(fails ? "\n" + fails + " FAILED" : "\nall passed");
Deno.exit(fails ? 1 : 0);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbImZpbGU6Ly8vdG1wL3d0LXRheHVzZTIvdGVzdHMvcnVuX2dzdF9zYWxlc19zZWVuLnRzIl0sInNvdXJjZXNDb250ZW50IjpbIi8vIGRlbm8gcnVuIC0tYWxsb3ctYWxsIHRlc3RzL3J1bl9nc3Rfc2FsZXNfc2Vlbi50cyAtIGdzdC1ydW4ncyB2aWV3IG9mIHRoZSBtYXJrZXRwbGFjZSBpbnZvaWNlcyBvZiBTYWxlcyB0aGF0IHRoZSBib29rJ3Ncbi8vIGVudHJpZXMgc2hvdyAoc2VydmVyL2dzdC1ydW4vZGF0YS50cyBzYWxlc1NlZW4sIGVuZ2luZS5qcyBzZWVuT2Y7IEdTVFIuaW5Cb29rcyByZWFkcyBpdCksIG9uIG1hZGUtdXAgcm93cyBvbmx5LlxuLy8gUnVuIGJ5IHRlc3RzL3J1bl9nc3RfY2xvdWQuanMgKHNlY3Rpb24gNikuIFRoZSBmaW5hbCByZXZpZXcgb2YgMTU3ZGE2NDFmOlxuLy8gICBCLiBhIGZhaWxlZCByZWFkIGlzIGFuIGVycm9yICh0aGUgcnVuIGZhaWxzIGFuZCB0aGUgYXBwIHdvcmtzIHRoZSBtb250aCBvdXQgaXRzZWxmKSwgbmV2ZXIgXCJub3RoaW5nIHNlZW5cIiwgd2hpY2hcbi8vICAgICAgd291bGQgY291bnQgYSBwb3N0ZWQgaW52b2ljZSB0d2ljZTsgZ3N0X2NhbGNfcm93cycgaGVhZHMgY2FycnkgdGhlIEZpbkNvbSBpZCAobWlncmF0aW9uIDIxMCwgcmVhZCB3aGVuIHRoZXJlKVxuLy8gICAxLiBhbiBpbnZvaWNlIGZvdW5kIGFscmVhZHkgaW4gVGFsbHkgb24gYSBzYWxlIG9mIHRoZSBjbGllbnQncyBvd24gdHlwZSAoXCJUYXggSW52b2ljZVwiLCBcIkFtYXpvbiBJbnZvaWNlXCIpIGlzIHNlZW5cbi8vICAgMi4gb25seSBpbnZvaWNlcyBwb3N0ZWQsIHF1ZXVlZCBmb3IgcG9zdGluZyBvciBpbiBUYWxseSBhcmUgYXNrZWQgYWJvdXQ7IDQsMDAwIG9mIHRoZW0gd2l0aGluIHRoZSBydW4ncyBidWRnZXRcbi8vICAgICAgKFNIQVJFX0JVREdFVCwgMSw1MDAgbXMpIHdpdGggZWFjaCBhbnN3ZXIgdGFraW5nIDMwIG1zXG4vLyAgIDMuICh3aXRoIHJ1bl9nc3RfYXVkaXRfZml4LmpzIDEwKSB0aGUgZW50cnkncyB0b3RhbCBnb2VzIHdpdGggaXRzIG51bWJlciBhbmQgZGF0ZVxuaW1wb3J0IHsgc2FsZXNTZWVuLCB1bnBhY2ssIEhFQURTIH0gZnJvbSBcIi4uL3NlcnZlci9nc3QtcnVuL2RhdGEudHNcIjtcbmltcG9ydCB7IHNlZW5PZiB9IGZyb20gXCIuLi9zZXJ2ZXIvZ3N0LXJ1bi9lbmdpbmUuanNcIjtcbmltcG9ydCAqIGFzIEUgZnJvbSBcIi4uL3NlcnZlci9fc2hhcmVkL2dzdDNiLmpzXCI7XG5cbmxldCBmYWlscyA9IDA7XG5jb25zdCBvayA9IChjOiBib29sZWFuLCB3OiBzdHJpbmcpID0+IHsgY29uc29sZS5sb2coKGMgPyBcIiAgb2sgICBcIiA6IFwiICBGQUlMIFwiKSArIHcpOyBpZiAoIWMpIGZhaWxzKys7IH07XG5jb25zdCBCSyA9IFwiYm9va19pZD1lcS5iay0xXCI7XG5jb25zdCBpbnYgPSAoaWQ6IHN0cmluZywgbm86IHN0cmluZywgc3RhdHVzOiBzdHJpbmcsIG86IGFueSA9IHt9KSA9PiBPYmplY3QuYXNzaWduKHsgaWQsIHNvdXJjZTogXCJtYXJrZXRcIiwgc3RhdHVzLCB4OiB7IG51bWJlcjogbm8sIGRhdGU6IFwiMjAyNS0xMC0wMVwiLCB0b3RhbDogMTE4MDAsIHRheGFibGU6IDEwMDAwIH0gfSwgbyk7XG5cbi8vIEIuIGEgZmFpbGluZyBmZXRjaFxue1xuICBjb25zdCByZXN0ID0gYXN5bmMgKF9wOiBzdHJpbmcpID0+IHsgdGhyb3cgT2JqZWN0LmFzc2lnbihuZXcgRXJyb3IoXCJIVFRQIDUwM1wiKSwgeyBzdGF0dXM6IDUwMyB9KTsgfTtcbiAgbGV0IGVyciA9IFwiXCI7XG4gIHRyeSB7IGF3YWl0IHNhbGVzU2VlbihyZXN0LCBCSywgW2ludihcIm1rMVwiLCBcIkFNWi0yMVwiLCBcInBvc3RlZFwiKV0pOyB9IGNhdGNoIChlKSB7IGVyciA9IFN0cmluZygoZSBhcyBFcnJvcikubWVzc2FnZSB8fCBlKTsgfVxuICBvaygvNTAzLy50ZXN0KGVyciksIFwiQi4gYSByZWFkIHRoYXQgZmFpbHMgaXMgYW4gZXJyb3IsIG5ldmVyIG5vdGhpbmcgc2VlbiAoXCIgKyAoZXJyIHx8IFwibm8gZXJyb3JcIikgKyBcIilcIik7XG4gIGNvbnN0IHAgPSB7IGxlZGdlcnM6IFtcIlJldGFpbCBDdXN0b21lclwiLCBcIlNhbGVzXCJdLCBoZWFkczogW1suLi5IRUFEUy5zcGxpdChcIixcIikubWFwKChjKSA9PiBjID09PSBcImd1aWRcIiA/IFwiZzFcIiA6IGMgPT09IFwidm5vXCIgPyBcIkFNWi0yMVwiIDogYyA9PT0gXCJkYXlcIiA/IFwiMjAyNS0xMC0wMVwiIDogYyA9PT0gXCJ2dHlwZVwiID8gXCJTYWxlc1wiIDogbnVsbCksIFtbMCwgLTEwMCwgbnVsbCwgbnVsbF0sIFsxLCAxMDAsIG51bGwsIG51bGxdXSwgW10sIFwibWsxXCJdXSB9O1xuICBjb25zdCB1ID0gdW5wYWNrKHApLCB2ID0gRS5Cb29rU3JjLmZyb21Db3B5KHUuaGVhZHMsIHUubGluZXMsIHUuYmlsbHMpWzBdO1xuICBvayh1LmhlYWRzWzBdLmZpbmNvbV9pZCA9PT0gXCJtazFcIiAmJiB2ICYmIHYuZmlkID09PSBcIm1rMVwiLCBcIkIuIGdzdF9jYWxjX3Jvd3MnIGhlYWRzIHdpdGggdGhlIEZpbkNvbSBpZCBhZnRlciB0aGUgYmlsbHMgKG1pZ3JhdGlvbiAyMTApOiB0aGUgZW50cnkncyBmaWQgKFwiICsgKHYgJiYgdi5maWQpICsgXCIpXCIpO1xuICBjb25zdCB1MCA9IHVucGFjayh7IGxlZGdlcnM6IFtdLCBoZWFkczogW1suLi5IRUFEUy5zcGxpdChcIixcIikubWFwKChjKSA9PiBjID09PSBcImd1aWRcIiA/IFwiZzFcIiA6IG51bGwpLCBbXSwgW11dXSB9KTtcbiAgb2sodTAuaGVhZHMubGVuZ3RoID09PSAxICYmICF1MC5oZWFkc1swXS5maW5jb21faWQsIFwiQi4gYW4gYW5zd2VyIHdpdGhvdXQgaXQgKG1pZ3JhdGlvbiAyMTAgbm90IGFwcGxpZWQpIHJlYWQgYXMgYmVmb3JlXCIpO1xufVxuXG4vLyAxLiBhIHNhbGUgb2YgdGhlIGNsaWVudCdzIG93biB2b3VjaGVyIHR5cGVcbntcbiAgY29uc3QgcyA9IHNlZW5PZih7IGZpZHM6IFtdLCBoZWFkczogW3sgdm5vOiBcIkFNWi0yMVwiLCBkYXk6IFwiMjAyNS0xMC0wMVwiLCB2dHlwZTogXCJUYXggSW52b2ljZVwiLCB0b3RhbDogMTE4MDAgfSwgeyB2bm86IFwiRkstMzFcIiwgZGF5OiBcIjIwMjUtMTAtMDFcIiwgdnR5cGU6IFwiQW1hem9uIEludm9pY2VcIiwgdG90YWw6IDU5MDAgfV0gfSk7XG4gIGNvbnN0IGtzID0gKHMgJiYgcy5ub3MgfHwgW10pLm1hcCgobjogYW55KSA9PiBuLmspO1xuICBvayhrcy5pbmNsdWRlcyhFLkdTVFIuc2FsZU5vS2V5KFwiQU1aLTIxXCIsIFwiMjAyNTEwMDFcIikpICYmIGtzLmluY2x1ZGVzKEUuR1NUUi5zYWxlTm9LZXkoXCJGSy0zMVwiLCBcIjIwMjUxMDAxXCIpKSwgXCIxLiBzYWxlcyBvZiB0aGUgdHlwZXMgXFxcIlRheCBJbnZvaWNlXFxcIiBhbmQgXFxcIkFtYXpvbiBJbnZvaWNlXFxcIiBhcmUgc2VlbiAoXCIgKyBKU09OLnN0cmluZ2lmeShrcykgKyBcIilcIik7XG59XG5cbi8vIDIuIHdoaWNoIGludm9pY2VzIGFyZSBhc2tlZCBhYm91dCwgaG93IG1hbnkgYXQgYSB0aW1lLCBhbmQgdGhlIHRpbWVcbntcbiAgY29uc3QgYXNrZWQ6IHN0cmluZ1tdID0gW107IGxldCBjYWxscyA9IDAsIG9wZW4gPSAwLCBtb3N0ID0gMDtcbiAgY29uc3QgcmVzdCA9IGFzeW5jIChwOiBzdHJpbmcpID0+IHtcbiAgICBjYWxscysrOyBvcGVuKys7IG1vc3QgPSBNYXRoLm1heChtb3N0LCBvcGVuKTtcbiAgICBhd2FpdCBuZXcgUHJvbWlzZSgocikgPT4gc2V0VGltZW91dChyLCAzMCkpO1xuICAgIG9wZW4tLTtcbiAgICBjb25zdCBtID0gL2ZpbmNvbV9pZD1pblxcLlxcKChbXildKilcXCkvLmV4ZWMocCk7XG4gICAgaWYgKG0pIHsgY29uc3QgaWRzID0gZGVjb2RlVVJJQ29tcG9uZW50KG1bMV0pLnNwbGl0KFwiLFwiKS5tYXAoKHgpID0+IHgucmVwbGFjZSgvXCIvZywgXCJcIikpOyBhc2tlZC5wdXNoKC4uLmlkcyk7IHJldHVybiBpZHMuZmlsdGVyKCh4KSA9PiAvMCQvLnRlc3QoeCkpLm1hcCgoeCkgPT4gKHsgZmluY29tX2lkOiB4IH0pKTsgfVxuICAgIHJldHVybiBbXTtcbiAgfTtcbiAgY29uc3QgbGlzdDogYW55W10gPSBbXTtcbiAgZm9yIChsZXQgaSA9IDA7IGkgPCA0MDAwOyBpKyspIGxpc3QucHVzaChpbnYoXCJwXCIgKyBpLCBcIlAtXCIgKyBpLCBpICUgMyA9PT0gMCA/IFwicG9zdGVkXCIgOiBpICUgMyA9PT0gMSA/IFwicmV2aWV3XCIgOiBcInJlYWR5XCIsIGkgJSAzID09PSAyID8geyBwb3N0Sm9iOiBcImpvYi1cIiArIGkgfSA6IHt9KSk7XG4gIGxpc3QucHVzaChpbnYoXCJyLW5ldmVyXCIsIFwiUi0xXCIsIFwicmV2aWV3XCIpLCBpbnYoXCJpZ1wiLCBcIkktMVwiLCBcImlnbm9yZWRcIikpO1xuICBjb25zdCB0MCA9IERhdGUubm93KCksIHMgPSBhd2FpdCBzYWxlc1NlZW4ocmVzdCwgQkssIGxpc3QpLCBtcyA9IERhdGUubm93KCkgLSB0MDtcbiAgLy8gKGNsb3NpbmcgdGhlIGVkZ2UpIGV2ZXJ5IGludm9pY2UgYnV0IGFuIGlnbm9yZWQgb25lIGlzIGFza2VkIGFib3V0OiBvbmUgaW4gYW55IHN0YXR1cyB3aG9zZSB0YWdnZWQgZW50cnkgaXMgaW4gdGhlIGJvb2tzXG4gIGNvbnN0IHdhbnQgPSBsaXN0LmZpbHRlcigodikgPT4gdi5zdGF0dXMgIT09IFwiaWdub3JlZFwiKS5sZW5ndGg7XG4gIG9rKGFza2VkLmxlbmd0aCA9PT0gd2FudCAmJiBhc2tlZC5pbmNsdWRlcyhcInItbmV2ZXJcIikgJiYgYXNrZWQuaW5jbHVkZXMoXCJwMVwiKSAmJiAhYXNrZWQuaW5jbHVkZXMoXCJpZ1wiKSwgXCIyLiBldmVyeSBtYXJrZXRwbGFjZSBpbnZvaWNlIGJ1dCB0aGUgaWdub3JlZCBvbmUgaXMgYXNrZWQgYWJvdXQ6IFwiICsgYXNrZWQubGVuZ3RoICsgXCIgb2YgXCIgKyBsaXN0Lmxlbmd0aCArIFwiIChcIiArIHdhbnQgKyBcIilcIik7XG4gIG9rKG1zIDw9IDE1MDAgJiYgY2FsbHMgPD0gTWF0aC5jZWlsKHdhbnQgLyAyMDApICsgMiAmJiBtb3N0ID4gMSAmJiBtb3N0IDw9IDQsIFwiMi4gXCIgKyB3YW50ICsgXCIgaW52b2ljZXMgaW4gXCIgKyBjYWxscyArIFwiIHJlcXVlc3RzLCBcIiArIG1vc3QgKyBcIiBhdCBhIHRpbWUsIFwiICsgbXMgKyBcIiBtcyAod2l0aGluIHRoZSBydW4ncyAxLDUwMCBtcylcIik7XG4gIG9rKHMuZmlkcy5sZW5ndGggPT09IGFza2VkLmZpbHRlcigoeCkgPT4gLzAkLy50ZXN0KHgpKS5sZW5ndGgsIFwiMi4gdGhlIEZpbkNvbSBpZHMgZm91bmQ6IFwiICsgcy5maWRzLmxlbmd0aCk7XG59XG5cbi8vIDMuIGFuIGludm9pY2UgaW4gVGFsbHk6IGl0cyBudW1iZXIgKFRhbGx5J3Mgb3duLCB0YWxseU1hdGNoKSB3aXRoIHRoZSBlbnRyeSdzIHRvdGFsXG57XG4gIGNvbnN0IHJlc3QgPSBhc3luYyAocDogc3RyaW5nKSA9PiB7XG4gICAgaWYgKC92bm89aW4vLnRlc3QocCkpIHJldHVybiBbeyBndWlkOiBcImc5XCIsIHZubzogXCJBTVoyMVwiLCBkYXk6IFwiMjAyNS0xMC0wMlwiLCB2dHlwZTogXCJUYXggSW52b2ljZVwiIH1dO1xuICAgIGlmICgvdGFsbHlfbGluZXMvLnRlc3QocCkpIHJldHVybiBbeyBndWlkOiBcImc5XCIsIGFtb3VudDogLTU5MDAgfSwgeyBndWlkOiBcImc5XCIsIGFtb3VudDogNTAwMCB9LCB7IGd1aWQ6IFwiZzlcIiwgYW1vdW50OiA5MDAgfV07XG4gICAgcmV0dXJuIFtdO1xuICB9O1xuICBjb25zdCBzID0gYXdhaXQgc2FsZXNTZWVuKHJlc3QsIEJLLCBbaW52KFwidDFcIiwgXCJBTVotMjFcIiwgXCJpbnRhbGx5XCIsIHsgdGFsbHlNYXRjaDogeyBudW1iZXI6IFwiQU1aMjFcIiwgZGF0ZTogXCIyMDI1MTAwMlwiIH0gfSldKTtcbiAgb2socy5oZWFkcy5sZW5ndGggPT09IDEgJiYgcy5oZWFkc1swXS50b3RhbCA9PT0gNTkwMCAmJiBzLmhlYWRzWzBdLnZubyA9PT0gXCJBTVoyMVwiLCBcIjMuIGFuIGludm9pY2UgaW4gVGFsbHk6IHRoZSBlbnRyeSBvZiBUYWxseSdzIG51bWJlciBBTVoyMSwgaXRzIHRvdGFsIDUsOTAwIChcIiArIEpTT04uc3RyaW5naWZ5KHMuaGVhZHMpICsgXCIpXCIpO1xufVxuXG4vLyA0LiBhbiBpbnZvaWNlIHN0aWxsIFwicmVhZHlcIiB3aG9zZSB0YWdnZWQgZW50cnkgaXMgaW4gdGhlIGJvb2sgKHRoZSBlbnRyeSBjYW1lIGJhY2sgYmVmb3JlIHRoZSBpbnZvaWNlIHdhcyBtYXJrZWQpOiBnc3QtcnVuXG4vLyBzZWVzIGl0IGFuZCBjb3VudHMgaXQgb25jZSwgYXMgaXRzIGVudHJ5LCBuZXZlciBmcm9tIFNhbGVzIHRvb1xue1xuICBjb25zdCByZXN0ID0gYXN5bmMgKHA6IHN0cmluZykgPT4gL2ZpbmNvbV9pZD1pbi8udGVzdChwKSAmJiAvcmR5MS8udGVzdChkZWNvZGVVUklDb21wb25lbnQocCkpID8gW3sgZmluY29tX2lkOiBcInJkeTFcIiB9XSA6IFtdO1xuICBjb25zdCByID0gaW52KFwicmR5MVwiLCBcIkFNWi00MVwiLCBcInJlYWR5XCIsIHsgeDogeyBudW1iZXI6IFwiQU1aLTQxXCIsIGRhdGU6IFwiMjAyNS0xMC0wMVwiLCB0b3RhbDogMTE4MCwgdGF4YWJsZTogMTAwMCwgaWdzdDogMTgwLCBjZ3N0OiAwLCBzZ3N0OiAwLCBlY29tbWVyY2U6IFwiYW1hem9uXCIgfSB9KTtcbiAgY29uc3Qgc2VlbiA9IGF3YWl0IHNhbGVzU2VlbihyZXN0LCBCSywgW3JdKTtcbiAgY29uc3QgRzogYW55ID0gZ2xvYmFsVGhpcywgd2FzID0gRy5TO1xuICBHLlMgPSB7IGNvSWQ6IFwiYzFcIiwgYm9va3M6IHsgY2lkOiBcImMxXCIsIHZvdWNoZXJzOiBbXSwgbWV0YToge30sIHNhbGVzU2Vlbjogc2Vlbk9mKHNlZW4pIH0sIHNhbGVzOiB7IGNpZDogXCJjMVwiLCBsaXN0OiBbcl0gfSB9O1xuICB0cnkge1xuICAgIGNvbnN0IHJvd3MgPSBFLkdTVFIubWFya2V0Um93cyhcIjIwMjUxMFwiKTtcbiAgICBvayhzZWVuLmZpZHMuaW5jbHVkZXMoXCJyZHkxXCIpICYmIHJvd3MubGVuZ3RoID09PSAxICYmIHJvd3NbMF0uYm9va2VkICYmICFFLkdTVFIuZnJvbVNhbGVzKFwiMjAyNTEwXCIpLmxlbmd0aCwgXCI0LiBhIFxcXCJyZWFkeVxcXCIgaW52b2ljZSB3aG9zZSB0YWdnZWQgZW50cnkgaXMgaW4gdGhlIGJvb2s6IHNlZW4gYnkgZ3N0LXJ1biwgY291bnRlZCBhcyBpdHMgZW50cnkgb25seSwgbm9uZSBmcm9tIFNhbGVzIChcIiArIEpTT04uc3RyaW5naWZ5KHNlZW4uZmlkcykgKyBcIilcIik7XG4gIH0gZmluYWxseSB7IEcuUyA9IHdhczsgfVxufVxuXG5jb25zb2xlLmxvZyhmYWlscyA/IFwiXFxuXCIgKyBmYWlscyArIFwiIEZBSUxFRFwiIDogXCJcXG5hbGwgcGFzc2VkXCIpO1xuRGVuby5leGl0KGZhaWxzID8gMSA6IDApO1xuIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiJBQUFBLHlIQUF5SDtBQUN6SCxrSEFBa0g7QUFDbEgsNEVBQTRFO0FBQzVFLHFIQUFxSDtBQUNySCxxSEFBcUg7QUFDckgsc0hBQXNIO0FBQ3RILG1IQUFtSDtBQUNuSCw4REFBOEQ7QUFDOUQsc0ZBQXNGO0FBQ3RGLFNBQVMsU0FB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
// denoCacheMetadata=3889005881627698329,10500091637706599078