// deno run --allow-all (for /proc/self/stat, the CPU) tests/run_gst_cloud_deno.ts IN.json OUT.json - the gst-run function
// (server/gst-run/handler.ts) with a fake Supabase (REST as PostgREST reads it, the user check, and migration 153's
// functions as the database would answer them), on the made-up client tests/run_gst_cloud.js writes. Called by
// tests/run_gst_cloud.js; nothing of a real database. Each background run's CPU is measured without the fake's own.
import { handler } from "../server/gst-run/handler.ts";
import { load } from "../server/gst-run/data.ts";
// @ts-ignore plain JavaScript
import { step } from "../server/gst-run/engine.js";
const [inFile, outFile] = Deno.args;
const IN = JSON.parse(await Deno.readTextFile(inFile));
const rows = IN.rows, old = IN.old || null, FIRM = IN.firm, OTHER = "f1530000-0000-4000-8000-000000000002";
const USER = "u1530000-0000-4000-8000-00000000000a", OUTSIDER = "u1530000-0000-4000-8000-00000000000b";
const BK = rows.book.book_id;
const T = {
  members: [
    {
      user_id: USER,
      firm_id: FIRM,
      role: "viewer",
      active: true
    }
  ],
  clients: [
    {
      id: rows.client,
      firm_id: FIRM,
      data: rows.co,
      deleted: false,
      status: "active"
    },
    {
      id: "cli-other",
      firm_id: OTHER,
      data: {
        name: "Another Firm's Client"
      },
      deleted: false
    }
  ],
  firms: [
    {
      id: FIRM,
      status: "active"
    }
  ],
  subscriptions: [],
  tally_books: [
    Object.assign({
      open_as_on: "2025-04-01"
    }, rows.book, {
      open_as_on: rows.book.open_as_on || "2025-04-01"
    })
  ].concat(old ? [
    Object.assign({}, old.book, {
      firm_id: FIRM,
      client_id: rows.client
    })
  ] : []),
  tally_vouchers: rows.heads.map((h)=>({
      ...h,
      book_id: BK
    })).concat(old ? old.heads.map((h)=>({
      ...h,
      book_id: old.book.book_id
    })) : []),
  tally_lines: rows.lines.map((l, i)=>({
      ...l,
      id: i + 1,
      book_id: BK
    })).concat(old ? old.lines.map((l, i)=>({
      ...l,
      id: 900000 + i,
      book_id: old.book.book_id
    })) : []),
  tally_bills: rows.bills.map((l, i)=>({
      ...l,
      id: i + 1,
      book_id: BK
    })).concat(old ? old.bills.map((l, i)=>({
      ...l,
      id: 900000 + i,
      book_id: old.book.book_id
    })) : []),
  tally_ledgers: rows.ledgers.map((l)=>({
      ...l,
      book_id: BK,
      merged_into: null,
      deleted_at: null
    })).concat(old ? rows.ledgers.map((l)=>({
      ...l,
      book_id: old.book.book_id,
      merged_into: null,
      deleted_at: null
    })) : []),
  tally_groups: rows.groups.map((l)=>({
      ...l,
      book_id: BK
    })).concat(old ? rows.groups.map((l)=>({
      ...l,
      book_id: old.book.book_id
    })) : []),
  client_book_items: rows.items.map((r)=>({
      ...r,
      firm_id: FIRM,
      client_id: rows.client
    })),
  records: rows.sales.map((d)=>({
      firm_id: FIRM,
      client_id: rows.client,
      kind: "sales",
      id: rows.client + ":" + d.id,
      data: d,
      deleted: null
    })),
  gst_2b_runs: Object.entries(rows.runs).map(([k, r])=>({
      id: r.id,
      firm_id: FIRM,
      client_id: rows.client,
      gstin: k.split("|")[0],
      fy: k.split("|")[1],
      status: "done",
      done_at: r.at,
      queued_at: r.at,
      result: r.result
    })),
  gst_2b_decisions: [],
  tally_calc_results: [],
  gst_calc_queue: [],
  gst_calc_prep: []
};
// the fake's answers for the books' tables, kept between writes (only the tests write to them, and clear these)
const pages = new Map(), sorted = new Map();
let clock = Date.parse("2026-11-09T10:00:00Z"), reads = 0, fakeCpu = 0, failOn = "", prepPuts = 0, prepGets = 0;
const HELD = new Set(); // tally_recorder's messages not applied yet (gst_calc_held)
// the CPU of the thread JavaScript runs on (user and system; not V8's helper threads) from /proc, in ms (10 ms steps)
const cpu = ()=>{
  const f = Deno.readTextFileSync("/proc/thread-self/stat"), x = f.slice(f.lastIndexOf(")") + 2).split(" ");
  return (+x[11] + +x[12]) * 10;
};
const pass = (row, k, v)=>{
  const x = row[k];
  if (v.startsWith("eq.")) return String(x) === v.slice(3);
  if (v.startsWith("like.")) {
    const p = v.slice(5);
    return p.endsWith("*") ? String(x).startsWith(p.slice(0, -1)) : String(x) === p;
  }
  if (v === "is.null") return x == null;
  if (v === "not.is.null") return x != null;
  if (v === "is.false") return x === false;
  if (v === "is.true") return x === true;
  if (v === "not.is.true") return x !== true;
  if (v.startsWith("in.(")) return v.slice(4, -1).split(",").map((s)=>s.replace(/^"|"$/g, "")).includes(String(x));
  throw new Error("filter " + k + "=" + v);
};
const s32 = (s)=>{
  let h = 0;
  for(let i = 0; i < s.length; i++)h = Math.imul(h, 31) + s.charCodeAt(i) | 0;
  return (h >>> 0).toString(16);
};
const lastDay = (ym)=>{
  const y = +ym.slice(0, 4), m = +ym.slice(4, 6);
  return ym.slice(0, 4) + "-" + ym.slice(4, 6) + "-" + String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0");
};
// migration 153's functions, as the database answers them
const RPC = {
  gst_calc_book: (a)=>{
    const d = lastDay(a.p_ym);
    return (T.tally_books.filter((b)=>b.client_id === a.p_client && b.firm_id === a.p_firm && b.from_date && b.open_as_on && b.open_as_on <= d).sort((x, y)=>Number(y.from_date <= d) - Number(x.from_date <= d) || String(y.from_date).localeCompare(String(x.from_date)))[0] || {}).book_id || null;
  },
  gst_calc_gstins: (a)=>Array.from(new Set(T.tally_vouchers.filter((v)=>v.book_id === a.p_book && v.cmp_gstin).map((v)=>String(v.cmp_gstin).toUpperCase()).concat(T.clients.filter((c)=>c.id === a.p_client && c.data && c.data.gstin).map((c)=>String(c.data.gstin).toUpperCase())))).filter((g)=>/^\d{2}[A-Z0-9]{13}$/.test(g)).sort(),
  // migration 152's version of a book (here: everything of the book's own rows)
  tally_calc_version: (a)=>"b" + s32(JSON.stringify([
      T.tally_vouchers.filter((v)=>v.book_id === a.p_book),
      T.tally_lines.filter((v)=>v.book_id === a.p_book),
      T.tally_bills.filter((v)=>v.book_id === a.p_book),
      T.tally_ledgers.filter((v)=>v.book_id === a.p_book)
    ])),
  // migration 162: the book's entries as gst-run made them, kept on the book's version and the engine
  gst_calc_prep_put: (a)=>{
    const bk = T.tally_books.find((b)=>b.book_id === a.p_book);
    if (!bk || !String(a.p_vouchers || "").startsWith("[")) return false;
    const row = {
      book_id: a.p_book,
      firm_id: bk.firm_id,
      version: a.p_version,
      engine: a.p_engine,
      vouchers: String(a.p_vouchers),
      n: 0,
      at: clock
    }, i = T.gst_calc_prep.findIndex((x)=>x.book_id === a.p_book);
    if (i >= 0) T.gst_calc_prep[i] = row;
    else T.gst_calc_prep.push(row);
    prepPuts++;
    return true;
  },
  gst_calc_version: (a)=>"v" + s32(JSON.stringify([
      T.tally_vouchers,
      T.tally_lines,
      T.tally_bills,
      T.tally_ledgers,
      T.client_book_items,
      T.clients.filter((c)=>c.id === a.p_client),
      T.records,
      T.gst_2b_runs,
      T.gst_2b_decisions
    ])),
  // migration 153's queue, as the database answers it
  gst_calc_want: (a)=>{
    const af = a.p_after ?? null;
    const q = T.gst_calc_queue.find((x)=>x.client_id === a.p_client && x.firm_id === a.p_firm);
    if (!q) {
      T.gst_calc_queue.push({
        firm_id: a.p_firm,
        client_id: a.p_client,
        why: a.p_why,
        wanted_at: clock,
        first_wanted: clock,
        asked_at: clock,
        after_msg: af,
        taken_at: null,
        ran_at: null,
        attempts: 0,
        too_big: false,
        big_n: 0,
        rev: null
      });
      return af == null;
    }
    if (q.too_big && (q.ran_at == null || q.ran_at < clock - 86400000 || a.p_rev != null && a.p_rev !== q.rev)) Object.assign(q, {
      too_big: false,
      attempts: 0,
      big_n: 0
    });
    const was = {
      ...q
    };
    q.wanted_at = Math.min(q.wanted_at ?? clock, clock);
    q.asked_at = clock;
    q.why = a.p_why || q.why;
    if (af != null) q.after_msg = Math.max(q.after_msg || 0, af);
    return !was.too_big && af == null && !HELD.has(was.after_msg) && (was.taken_at == null || was.taken_at < clock - 120000);
  },
  gst_calc_take: (a)=>{
    T.gst_calc_queue.forEach((x)=>{
      if (!x.too_big && x.attempts >= 3 && (x.taken_at == null || x.taken_at < clock - 120000)) {
        x.too_big = true;
        x.taken_at = null;
        x.ran_at = clock;
      }
    });
    const going = T.gst_calc_queue.filter((x)=>x.taken_at != null && x.taken_at >= clock - 120000).length;
    if (going >= 3) return [];
    return T.gst_calc_queue.filter((x)=>!x.too_big && x.attempts < 3 && x.wanted_at <= clock && !HELD.has(x.after_msg) && (x.taken_at == null || x.taken_at < clock - 120000) && (x.ran_at == null || x.ran_at < clock - 20000)).sort((p, q)=>p.first_wanted - q.first_wanted || p.wanted_at - q.wanted_at).slice(0, Math.max(1, Math.min(a.p_n || 1, 5, 3 - going))).map((q)=>{
      q.taken_at = clock;
      q.attempts++;
      return {
        firm_id: q.firm_id,
        client_id: q.client_id,
        why: q.why
      };
    });
  },
  gst_calc_done: (a)=>{
    const q = T.gst_calc_queue.find((x)=>x.client_id === a.p_client && x.firm_id === a.p_firm);
    if (!q) return null;
    if (a.p_big) Object.assign(q, {
      big_n: q.big_n + 1,
      too_big: q.big_n + 1 >= 2,
      rev: a.p_rev,
      taken_at: null,
      ran_at: clock
    });
    else if (!a.p_ok) Object.assign(q, {
      taken_at: null,
      ran_at: clock,
      rev: a.p_rev
    });
    else if (!a.p_more && q.taken_at != null && (q.asked_at ?? q.wanted_at) <= q.taken_at) T.gst_calc_queue.splice(T.gst_calc_queue.indexOf(q), 1);
    else Object.assign(q, {
      taken_at: null,
      ran_at: clock,
      attempts: 0,
      rev: a.p_rev
    });
    return null;
  },
  gst_calc_book_months: (a)=>{
    const bs = T.tally_books.filter((b)=>b.firm_id === a.p_firm && b.client_id === a.p_client && b.from_date && b.open_as_on);
    if (!bs.length) return [];
    let m = bs.map((b)=>String(b.from_date).replace(/-/g, "").slice(0, 6)).sort()[0];
    const by = new Map();
    while(m <= a.p_to){
      const bk = RPC.gst_calc_book({
        p_firm: a.p_firm,
        p_client: a.p_client,
        p_ym: m
      });
      if (bk) (by.get(bk) || by.set(bk, []).get(bk)).push(m);
      const y = +m.slice(0, 4), mo = +m.slice(4, 6);
      m = mo === 12 ? y + 1 + "01" : y + String(mo + 1).padStart(2, "0");
    }
    return [
      ...by
    ].map(([book_id, months])=>({
        book_id,
        months
      }));
  },
  gst_cron_ok: (a)=>a.k === "cron-key",
  gst_calc_rows: (a)=>rowsCache.get(a.p_book) || (rowsCache.set(a.p_book, rowsOf(a)), rowsCache.get(a.p_book))
};
const rowsCache = new Map();
function rowsOf(a) {
  return (()=>{
    const cols = "guid,day,alter_id,vtype,vno,party,narration,cancelled,optional,deleted_at,gstin,pos,ref,ref_date,cmp_gstin,irn,irn_ack_date,gst_reg_type,gst_country,gst_rcm,gst_nature,gst_taxability,gst_supply,gst_ineligible,gst_mixed,gst_alter_id".split(",");
    const ls = T.tally_lines.filter((l)=>l.book_id === a.p_book), bs = T.tally_bills.filter((b)=>b.book_id === a.p_book);
    const names = Array.from(new Set(ls.map((l)=>l.ledger).concat(bs.map((b)=>b.ledger)).filter((x)=>x != null))).sort(), at = new Map(names.map((n, i)=>[
        n,
        i
      ]));
    const L = new Map(), B = new Map();
    ls.slice().sort((x, y)=>x.id - y.id).forEach((l)=>{
      (L.get(l.guid) || L.set(l.guid, []).get(l.guid)).push([
        at.get(l.ledger),
        l.amount,
        l.hsn ?? null,
        l.rate ?? null
      ]);
    });
    bs.slice().sort((x, y)=>x.id - y.id).forEach((b)=>{
      (B.get(b.guid) || B.set(b.guid, []).get(b.guid)).push([
        at.get(b.ledger),
        b.name ?? null,
        b.type ?? null,
        b.amount,
        b.credit_days ?? null
      ]);
    });
    const hs = T.tally_vouchers.filter((v)=>v.book_id === a.p_book).slice().sort((x, y)=>x.day < y.day ? -1 : x.day > y.day ? 1 : x.guid < y.guid ? -1 : x.guid > y.guid ? 1 : 0);
    return {
      ledgers: names,
      heads: hs.map((v)=>cols.map((c)=>v[c] ?? null).concat([
          L.get(v.guid) || [],
          B.get(v.guid) || []
        ]))
    };
  })();
}
const RPC_DUMMY = {};
const kicks = [];
const fake = async (input, init)=>{
  const c0 = cpu();
  try {
    const u = new URL(String(input)), auth = String(init?.headers?.Authorization || "");
    const json = (b, s = 200)=>new Response(JSON.stringify(b), {
        status: s,
        headers: {
          "Content-Type": "application/json"
        }
      });
    if (u.pathname === "/functions/v1/gst-run") {
      kicks.push(JSON.parse(String(init.body)));
      return json({
        ok: true
      });
    }
    if (u.pathname === "/auth/v1/user") {
      const t = auth.replace("Bearer ", "");
      return t === "tok-member" ? json({
        id: USER
      }) : t === "tok-outsider" ? json({
        id: OUTSIDER
      }) : json({
        msg: "bad jwt"
      }, 401);
    }
    if (auth !== "Bearer service-key") return json({
      message: "service role only here"
    }, 401);
    // gst_calc_prep_get returns the kept text as it is (the column's text cast to json: PostgREST sends it unchanged)
    if (u.pathname === "/rest/v1/rpc/gst_calc_prep_get") {
      const a = JSON.parse(String(init.body || "{}")), p = T.gst_calc_prep.find((x)=>x.book_id === a.p_book && x.version === a.p_version && x.engine === a.p_engine);
      if (p) prepGets++;
      return new Response(p ? p.vouchers : "null", {
        status: 200,
        headers: {
          "Content-Type": "application/json"
        }
      });
    }
    if (u.pathname.startsWith("/rest/v1/rpc/")) {
      const fn = u.pathname.slice(13);
      if (!RPC[fn]) return json({
        message: "no function " + fn
      }, 404);
      return json(RPC[fn](JSON.parse(String(init.body || "{}"))));
    }
    const table = u.pathname.replace("/rest/v1/", "");
    if (failOn && table === failOn) return json({
      message: "the database is down"
    }, 503);
    if (!T[table]) return json({
      message: "relation " + table + " does not exist"
    }, 404);
    if ((init?.method || "GET") === "POST") {
      JSON.parse(String(init.body)).forEach((r)=>{
        const i = T[table].findIndex((x)=>x.book_id === r.book_id && x.kind === r.kind && x.args === r.args);
        if (i >= 0) T[table][i] = r;
        else T[table].push(r);
      });
      return new Response(null, {
        status: 201
      });
    }
    reads++;
    const hit = pages.get(u.pathname + u.search);
    if (hit) return new Response(hit, {
      status: 200,
      headers: {
        "Content-Type": "application/json"
      }
    });
    let out = T[table];
    let limit = Infinity, offset = 0, order = "";
    for (const [k, v] of u.searchParams.entries()){
      if (k === "select") continue;
      if (k === "limit") {
        limit = +v;
        continue;
      }
      if (k === "offset") {
        offset = +v;
        continue;
      }
      if (k === "order") {
        order = v;
        continue;
      }
      out = out.filter((r)=>pass(r, k, v));
    }
    if (order) {
      const ck = table + "|" + u.searchParams.toString().replace(/&?(limit|offset)=\d+/g, ""), was = sorted.get(ck);
      if (was) out = was;
      else {
        const cols = order.split(",").map((c)=>c.split("."));
        out = out.slice().sort((a, b)=>{
          for (const [c, d] of cols){
            const x = a[c], y = b[c];
            if (x === y) continue;
            const r = (x ?? "") < (y ?? "") ? -1 : 1;
            return d === "desc" ? -r : r;
          }
          return 0;
        });
        sorted.set(ck, out);
      }
    }
    const text = JSON.stringify(out.slice(offset, offset + limit));
    if ([
      "tally_vouchers",
      "tally_lines",
      "tally_bills",
      "tally_ledgers",
      "tally_groups",
      "client_book_items",
      "records"
    ].includes(table)) pages.set(u.pathname + u.search, text);
    return new Response(text, {
      status: 200,
      headers: {
        "Content-Type": "application/json"
      }
    });
  } finally{
    fakeCpu += cpu() - c0;
  }
};
const env = {
  SUPABASE_URL: "https://fake.example",
  SUPABASE_SERVICE_ROLE_KEY: "service-key",
  SUPABASE_ANON_KEY: "anon-key"
};
// GST_READY_MS / GST_TOTAL_MS: a slower machine's budget, to check the figures there (the function's own is 1.1 s / 1.5 s)
const envMs = (k)=>Number(Deno.env.get(k) || 0) || undefined;
const h = handler({
  env: (k)=>env[k],
  fetch: fake,
  now: ()=>new Date(Date.parse(IN.today || "2026-04-20T06:00:00Z")),
  later: (p)=>{
    p.catch(()=>{});
  },
  ready: envMs("GST_READY_MS"),
  total: envMs("GST_TOTAL_MS")
});
const call = async (body, tok = "tok-member", extra = {})=>{
  const r = await h(new Request("https://fake.example/functions/v1/gst-run", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + tok,
      "Content-Type": "application/json",
      Origin: "https://staging.fincom.live",
      ...extra
    },
    body: JSON.stringify(body)
  }));
  return {
    status: r.status,
    cors: r.headers.get("Access-Control-Allow-Origin") || "",
    ...await r.json()
  };
};
// one background run, its CPU (the fake's own taken out) and the memory at its end
const runs = [];
let rss = 0;
// memory: the heap the run itself held, sampled while it runs (each await) and at its end, over the heap after a
// collection before it (the fake's tables and its kept answers are in that base)
const gc = globalThis.gc;
const warm = async (tok = "service-key", extra = {})=>{
  if (gc) gc();
  const base = Deno.memoryUsage().heapUsed;
  let peak = base;
  const tick = setInterval(()=>{
    peak = Math.max(peak, Deno.memoryUsage().heapUsed);
  }, 1);
  const f0 = fakeCpu, c0 = cpu(), t0 = performance.now();
  const r = await call({
    action: "warm"
  }, tok, extra);
  clearInterval(tick);
  peak = Math.max(peak, Deno.memoryUsage().heapUsed);
  const c = cpu() - c0 - (fakeCpu - f0), m = Deno.memoryUsage().rss;
  rss = Math.max(rss, m);
  const all = (()=>{
    const f = Deno.readTextFileSync("/proc/self/stat"), y = f.slice(f.lastIndexOf(")") + 2).split(" ");
    return (+y[11] + +y[12]) * 10;
  })();
  const x = {
    ...r,
    procCpu: all,
    cpu: Math.round(c),
    wall: Math.round(performance.now() - t0),
    rss: Math.round(m / 1048576),
    heap: Math.round((peak - base) / 1048576)
  };
  runs.push(x);
  return x;
};
const out = {};
// gst-run's reading, as a run does it (for the memory and the made-entries checks)
const svc = async (p)=>{
  const r = await fake("https://fake.example" + p, {
    headers: {
      Authorization: "Bearer service-key"
    }
  });
  return r.json();
};
const rpcF = async (fn, a)=>{
  const r = await fake("https://fake.example/rest/v1/rpc/" + fn, {
    method: "POST",
    headers: {
      Authorization: "Bearer service-key"
    },
    body: JSON.stringify(a)
  });
  return r.json();
};
const month = (ym, tok = "tok-member")=>call({
    action: "month",
    client_id: rows.client,
    reg: "07",
    ym
  }, tok);
// a miss: nothing worked out, queued, a background run started
out.miss = await month(IN.asks[IN.asks.length - 1].ym);
out.kicked = kicks.length;
out.keptAtMiss = T.tally_calc_results.length;
out.missAgain = await month(IN.asks[IN.asks.length - 1].ym); // still waiting, not taken: may start a run
out.kickedAgain = kicks.length;
// the background runs, one after another (each run waits its 20 seconds before the client is taken again)
out.limited = null;
const k0 = kicks.length;
for(let i = 0; i < 80; i++){
  const r = await warm();
  if (i === 0) {
    const again = await call({
      action: "warm"
    }, "service-key");
    out.limited = again;
  }
  if (r.idle || !r.more) break;
  clock += 21000;
}
out.runs = runs.map((r)=>({
    months: r.months,
    book: r.book,
    cpu: r.cpu,
    wall: r.wall,
    rss: r.rss,
    heap: r.heap,
    ok: r.ok,
    more: r.more,
    big: r.big,
    prep: r.prep,
    fromPrep: r.fromPrep,
    error: r.error,
    spentMs: r.spentMs,
    readyMs: r.readyMs,
    booksMs: r.booksMs,
    ms: r.ms
  }));
out.prepPuts = prepPuts;
out.prepGets = prepGets;
out.prepBytes = T.gst_calc_prep.map((p)=>p.vouchers.length);
out.kept = T.tally_calc_results.map((k)=>({
    book: k.book_id,
    args: k.args,
    result: k.result,
    version: k.version
  }));
out.queueLeft = T.gst_calc_queue.length;
out.kicksDuringRuns = kicks.length - k0;
out.peakRss = Math.round(rss / 1048576);
// what a run holds alive at its fullest (after a collection): the rows read and the books made from them, one month
// worked out (gst-run's reading and the engine, as a run does them; the fake's tables are in the base)
if (gc) {
  gc();
  const h0 = Deno.memoryUsage().heapUsed;
  const lr = await load(svc, rpcF, FIRM, rows.client, T.tally_books[0], rows.co, [
    "2025-26"
  ], RPC.gst_calc_gstins({
    p_book: BK,
    p_client: rows.client
  }));
  gc();
  const h1 = Deno.memoryUsage().heapUsed;
  const st = step(lr, "07", {}, {
    max: 1,
    budget: 1
  });
  gc();
  const h2 = Deno.memoryUsage().heapUsed;
  out.live = {
    rows: Math.round((h1 - h0) / 1048576),
    rowsAndBooks: Math.round((h2 - h0) / 1048576),
    months: st.months.length,
    base: Math.round(h0 / 1048576)
  };
}
if (!IN.timing) {
  out.hits = [];
  for (const a of IN.asks)out.hits.push(await month(a.ym));
  // a new entry: the version moves, a miss again (and only a queued run, nothing worked out in the request)
  T.tally_vouchers.push({
    ...T.tally_vouchers[0],
    guid: "syn-new-1",
    alter_id: 999999,
    day: "2026-03-30"
  });
  pages.clear();
  sorted.clear();
  rowsCache.clear();
  out.changed = await month("202603");
  out.other = await month("202603").then(()=>call({
      action: "month",
      client_id: "cli-other",
      reg: "07",
      ym: "202603"
    }));
  out.noauth = await month("202603", "");
  out.nomember = await month("202603", "tok-outsider");
  out.warmNoKey = await call({
    action: "warm"
  }, "tok-member");
  out.warmCron = await call({
    action: "warm"
  }, "anon-key", {
    "x-cron-key": "cron-key"
  });
  // the console's switches: a switched-off client, a paused firm (the member's request and the background run)
  T.clients[0].status = "off";
  out.clientOff = await month("202603");
  clock += 21000;
  T.gst_calc_queue = [
    {
      firm_id: FIRM,
      client_id: rows.client,
      why: "t",
      wanted_at: 0,
      taken_at: null,
      ran_at: null,
      attempts: 0,
      too_big: false
    }
  ];
  out.clientOffWarm = await call({
    action: "warm"
  }, "service-key");
  T.clients[0].status = "active";
  T.firms[0].status = "paused";
  out.firmPaused = await month("202603");
  T.firms[0].status = "active";
  // a failure inside: JSON with the CORS headers, not a crash
  failOn = "tally_calc_results";
  out.failure = await month("202603");
  failOn = "";
  // the queue (migration 153's rules): a change while a run holds the client is kept for the next run; a run taken and
  // never finished three times leaves the client to the app; at most 3 runs at once; first wanted, first taken; a delay
  const Q = (id)=>T.gst_calc_queue.find((x)=>x.client_id === id);
  const W = (id, o = {})=>RPC.gst_calc_want({
      p_firm: FIRM,
      p_client: id,
      p_why: "t",
      ...o
    });
  T.gst_calc_queue = [];
  clock += 600000;
  W("cli-q");
  const tk = RPC.gst_calc_take({
    p_n: 1
  });
  clock += 1000;
  out.q = {
    taken: tk.length,
    wantWhileTaken: W("cli-q"),
    takenAgainWithin2min: RPC.gst_calc_take({
      p_n: 1
    }).length
  };
  RPC.gst_calc_done({
    p_firm: FIRM,
    p_client: "cli-q",
    p_more: false,
    p_ok: true
  });
  out.q.keptAfterDone = !!Q("cli-q");
  clock += 21000;
  RPC.gst_calc_take({
    p_n: 1
  });
  RPC.gst_calc_done({
    p_firm: FIRM,
    p_client: "cli-q",
    p_more: false,
    p_ok: true
  });
  out.q.goneWhenNothingNew = !Q("cli-q");
  T.gst_calc_queue = [];
  W("cli-k");
  for(let i = 0; i < 3; i++){
    RPC.gst_calc_take({
      p_n: 1
    });
    clock += 121000;
  }
  out.q.afterThreeKilled = {
    taken: RPC.gst_calc_take({
      p_n: 1
    }).length,
    tooBig: Q("cli-k").too_big,
    want: W("cli-k")
  };
  clock += 86400000 + 1000;
  out.q.afterADay = {
    want: W("cli-k"),
    tooBig: Q("cli-k").too_big
  };
  T.gst_calc_queue = [];
  [
    "c-a",
    "c-b",
    "c-c",
    "c-d",
    "c-e"
  ].forEach((c, i)=>{
    clock += 10;
    W(c);
  });
  const first3 = RPC.gst_calc_take({
    p_n: 5
  }).map((x)=>x.client_id);
  out.q.cap = {
    first3,
    more: RPC.gst_calc_take({
      p_n: 5
    }).length
  };
  // lines queued for the drain (its message 77 waiting): not taken until the drain has applied them; a want never puts
  // off one already due; a run taken and dead (2 minutes) is started again by a miss
  T.gst_calc_queue = [];
  HELD.add(77);
  out.q.held = {
    start: W("c-late", {
      p_after: 77
    }),
    now: RPC.gst_calc_take({
      p_n: 1
    }).length
  };
  clock += 300000;
  out.q.held.stillHeld = RPC.gst_calc_take({
    p_n: 1
  }).length;
  HELD.delete(77);
  out.q.held.applied = RPC.gst_calc_take({
    p_n: 1
  }).length;
  T.gst_calc_queue = [];
  W("c-due");
  const due0 = Q("c-due").wanted_at;
  clock += 5000;
  W("c-due");
  out.q.dueKept = Q("c-due").wanted_at === due0;
  RPC.gst_calc_take({
    p_n: 1
  });
  clock += 1000;
  out.q.dead = {
    within: W("c-due")
  };
  clock += 121000;
  out.q.dead.after = W("c-due");
  // a run whose reading and books take longer than its budget (here 1 ms): nothing stored, the client too big
  T.gst_calc_queue = [];
  clock += 600000;
  const n0 = T.tally_calc_results.length;
  W(rows.client);
  T.client_book_items.push({
    ...T.client_book_items[0],
    key: "gst3b",
    item: ".07|209901",
    data: {
      rev2: {
        igst: 1
      }
    },
    deleted: false
  });
  pages.clear();
  sorted.clear();
  const h2 = handler({
    env: (k)=>env[k],
    fetch: fake,
    now: ()=>new Date(Date.parse(IN.today || "2026-04-20T06:00:00Z")),
    later: ()=>{},
    ready: 1
  });
  const r2 = await h2(new Request("https://fake.example/functions/v1/gst-run", {
    method: "POST",
    headers: {
      Authorization: "Bearer service-key",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      action: "warm"
    })
  }));
  out.tooBigRun = {
    prepRun: await r2.json()
  };
  out.tooBigRun.prepStored = T.gst_calc_prep.some((p)=>p.book_id === BK);
  out.tooBigRun.afterPrep = {
    ...Q(rows.client)
  };
  clock += 21000;
  const r2b = await h2(new Request("https://fake.example/functions/v1/gst-run", {
    method: "POST",
    headers: {
      Authorization: "Bearer service-key",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      action: "warm"
    })
  }));
  Object.assign(out.tooBigRun, await r2b.json());
  out.tooBigRun.stored = T.tally_calc_results.length - n0;
  out.tooBigRun.afterOne = {
    ...Q(rows.client)
  };
  clock += 21000;
  const r3 = await h2(new Request("https://fake.example/functions/v1/gst-run", {
    method: "POST",
    headers: {
      Authorization: "Bearer service-key",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      action: "warm"
    })
  }));
  out.tooBigRun.second = await r3.json();
  out.tooBigRun.stored = T.tally_calc_results.length - n0;
  out.tooBigRun.queued = {
    ...Q(rows.client)
  };
  out.tooBigRun.backOnNewEngine = W(rows.client, {
    p_rev: "another-engine"
  }) === true && Q(rows.client).too_big === false;
  // two runs at once in one isolate: each has its own budget (two clients, both taken, both run)
  T.gst_calc_queue = [];
  clock += 600000;
  T.clients.push({
    id: "cli-two",
    firm_id: FIRM,
    data: rows.co,
    deleted: false,
    status: "active"
  });
  W(rows.client);
  W("cli-two");
  const both = await Promise.all([
    1,
    2
  ].map(()=>h(new Request("https://fake.example/functions/v1/gst-run", {
      method: "POST",
      headers: {
        Authorization: "Bearer service-key",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        action: "warm"
      })
    })).then((r)=>r.json())));
  // the entries kept for the book (gst_calc_prep, made by the too-big run above) give every month as the book's own rows do
  {
    const pr = T.gst_calc_prep.find((p)=>p.book_id === BK && p.version === RPC.tally_calc_version({
        p_book: BK
      }));
    out.prepSame = null;
    if (pr) {
      const g = RPC.gst_calc_gstins({
        p_book: BK,
        p_client: rows.client
      });
      const a = await load(svc, rpcF, FIRM, rows.client, T.tally_books[0], rows.co, [
        "2025-26"
      ], g), b = await load(svc, rpcF, FIRM, rows.client, T.tally_books[0], rows.co, [
        "2025-26"
      ], g, JSON.parse(pr.vouchers));
      const sa = step(a, "07", {}, {
        max: 12,
        ready: 1e9,
        total: 1e9
      }), sb = step(b, "07", {}, {
        max: 12,
        ready: 1e9,
        total: 1e9
      });
      out.prepSame = {
        n: sa.months.length,
        noRows: !b.heads.length && !b.lines.length,
        same: JSON.stringify(sa.months) === JSON.stringify(sb.months) && JSON.stringify(sa.all) === JSON.stringify(sb.all),
        fp: JSON.stringify(sa.fp) === JSON.stringify(sb.fp)
      };
    }
  }
  out.twoAtOnce = both.map((x)=>({
      ok: x.ok,
      client: x.client,
      big: !!x.big,
      spentMs: x.spentMs
    }));
}
await Deno.writeTextFile(outFile, JSON.stringify(out));
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbImZpbGU6Ly8vdG1wL3d0LXRheHVzZTIvdGVzdHMvcnVuX2dzdF9jbG91ZF9kZW5vLnRzIl0sInNvdXJjZXNDb250ZW50IjpbIi8vIGRlbm8gcnVuIC0tYWxsb3ctYWxsIChmb3IgL3Byb2Mvc2VsZi9zdGF0LCB0aGUgQ1BVKSB0ZXN0cy9ydW5fZ3N0X2Nsb3VkX2Rlbm8udHMgSU4uanNvbiBPVVQuanNvbiAtIHRoZSBnc3QtcnVuIGZ1bmN0aW9uXG4vLyAoc2VydmVyL2dzdC1ydW4vaGFuZGxlci50cykgd2l0aCBhIGZha2UgU3VwYWJhc2UgKFJFU1QgYXMgUG9zdGdSRVNUIHJlYWRzIGl0LCB0aGUgdXNlciBjaGVjaywgYW5kIG1pZ3JhdGlvbiAxNTMnc1xuLy8gZnVuY3Rpb25zIGFzIHRoZSBkYXRhYmFzZSB3b3VsZCBhbnN3ZXIgdGhlbSksIG9uIHRoZSBtYWRlLXVwIGNsaWVudCB0ZXN0cy9ydW5fZ3N0X2Nsb3VkLmpzIHdyaXRlcy4gQ2FsbGVkIGJ5XG4vLyB0ZXN0cy9ydW5fZ3N0X2Nsb3VkLmpzOyBub3RoaW5nIG9mIGEgcmVhbCBkYXRhYmFzZS4gRWFjaCBiYWNrZ3JvdW5kIHJ1bidzIENQVSBpcyBtZWFzdXJlZCB3aXRob3V0IHRoZSBmYWtlJ3Mgb3duLlxuaW1wb3J0IHsgaGFuZGxlciB9IGZyb20gXCIuLi9zZXJ2ZXIvZ3N0LXJ1bi9oYW5kbGVyLnRzXCI7XG5pbXBvcnQgeyBsb2FkIH0gZnJvbSBcIi4uL3NlcnZlci9nc3QtcnVuL2RhdGEudHNcIjtcbi8vIEB0cy1pZ25vcmUgcGxhaW4gSmF2YVNjcmlwdFxuaW1wb3J0IHsgc3RlcCB9IGZyb20gXCIuLi9zZXJ2ZXIvZ3N0LXJ1bi9lbmdpbmUuanNcIjtcblxuY29uc3QgW2luRmlsZSwgb3V0RmlsZV0gPSBEZW5vLmFyZ3M7XG5jb25zdCBJTiA9IEpTT04ucGFyc2UoYXdhaXQgRGVuby5yZWFkVGV4dEZpbGUoaW5GaWxlKSk7XG5jb25zdCByb3dzID0gSU4ucm93cywgb2xkID0gSU4ub2xkIHx8IG51bGwsIEZJUk0gPSBJTi5maXJtLCBPVEhFUiA9IFwiZjE1MzAwMDAtMDAwMC00MDAwLTgwMDAtMDAwMDAwMDAwMDAyXCI7XG5jb25zdCBVU0VSID0gXCJ1MTUzMDAwMC0wMDAwLTQwMDAtODAwMC0wMDAwMDAwMDAwMGFcIiwgT1VUU0lERVIgPSBcInUxNTMwMDAwLTAwMDAtNDAwMC04MDAwLTAwMDAwMDAwMDAwYlwiO1xuY29uc3QgQksgPSByb3dzLmJvb2suYm9va19pZDtcbmNvbnN0IFQ6IFJlY29yZDxzdHJpbmcsIGFueVtdPiA9IHtcbiAgbWVtYmVyczogW3sgdXNlcl9pZDogVVNFUiwgZmlybV9pZDogRklSTSwgcm9sZTogXCJ2aWV3ZXJcIiwgYWN0aXZlOiB0cnVlIH1dLFxuICBjbGllbnRzOiBbeyBpZDogcm93cy5jbGllbnQsIGZpcm1faWQ6IEZJUk0sIGRhdGE6IHJvd3MuY28sIGRlbGV0ZWQ6IGZhbHNlLCBzdGF0dXM6IFwiYWN0aXZlXCIgfSwgeyBpZDogXCJjbGktb3RoZXJcIiwgZmlybV9pZDogT1RIRVIsIGRhdGE6IHsgbmFtZTogXCJBbm90aGVyIEZpcm0ncyBDbGllbnRcIiB9LCBkZWxldGVkOiBmYWxzZSB9XSxcbiAgZmlybXM6IFt7IGlkOiBGSVJNLCBzdGF0dXM6IFwiYWN0aXZlXCIgfV0sIHN1YnNjcmlwdGlvbnM6IFtdLFxuICB0YWxseV9ib29rczogW09iamVjdC5hc3NpZ24oeyBvcGVuX2FzX29uOiBcIjIwMjUtMDQtMDFcIiB9LCByb3dzLmJvb2ssIHsgb3Blbl9hc19vbjogcm93cy5ib29rLm9wZW5fYXNfb24gfHwgXCIyMDI1LTA0LTAxXCIgfSldLmNvbmNhdChvbGQgPyBbT2JqZWN0LmFzc2lnbih7fSwgb2xkLmJvb2ssIHsgZmlybV9pZDogRklSTSwgY2xpZW50X2lkOiByb3dzLmNsaWVudCB9KV0gOiBbXSksXG4gIHRhbGx5X3ZvdWNoZXJzOiByb3dzLmhlYWRzLm1hcCgoaDogYW55KSA9PiAoeyAuLi5oLCBib29rX2lkOiBCSyB9KSkuY29uY2F0KG9sZCA/IG9sZC5oZWFkcy5tYXAoKGg6IGFueSkgPT4gKHsgLi4uaCwgYm9va19pZDogb2xkLmJvb2suYm9va19pZCB9KSkgOiBbXSksXG4gIHRhbGx5X2xpbmVzOiByb3dzLmxpbmVzLm1hcCgobDogYW55LCBpOiBudW1iZXIpID0+ICh7IC4uLmwsIGlkOiBpICsgMSwgYm9va19pZDogQksgfSkpLmNvbmNhdChvbGQgPyBvbGQubGluZXMubWFwKChsOiBhbnksIGk6IG51bWJlcikgPT4gKHsgLi4ubCwgaWQ6IDkwMDAwMCArIGksIGJvb2tfaWQ6IG9sZC5ib29rLmJvb2tfaWQgfSkpIDogW10pLFxuICB0YWxseV9iaWxsczogcm93cy5iaWxscy5tYXAoKGw6IGFueSwgaTogbnVtYmVyKSA9PiAoeyAuLi5sLCBpZDogaSArIDEsIGJvb2tfaWQ6IEJLIH0pKS5jb25jYXQob2xkID8gb2xkLmJpbGxzLm1hcCgobDogYW55LCBpOiBudW1iZXIpID0+ICh7IC4uLmwsIGlkOiA5MDAwMDAgKyBpLCBib29rX2lkOiBvbGQuYm9vay5ib29rX2lkIH0pKSA6IFtdKSxcbiAgdGFsbHlfbGVkZ2Vyczogcm93cy5sZWRnZXJzLm1hcCgobDogYW55KSA9PiAoeyAuLi5sLCBib29rX2lkOiBCSywgbWVyZ2VkX2ludG86IG51bGwsIGRlbGV0ZWRfYXQ6IG51bGwgfSkpLmNvbmNhdChvbGQgPyByb3dzLmxlZGdlcnMubWFwKChsOiBhbnkpID0+ICh7IC4uLmwsIGJvb2tfaWQ6IG9sZC5ib29rLmJvb2tfaWQsIG1lcmdlZF9pbnRvOiBudWxsLCBkZWxldGVkX2F0OiBudWxsIH0pKSA6IFtdKSxcbiAgdGFsbHlfZ3JvdXBzOiByb3dzLmdyb3Vwcy5tYXAoKGw6IGFueSkgPT4gKHsgLi4ubCwgYm9va19pZDogQksgfSkpLmNvbmNhdChvbGQgPyByb3dzLmdyb3Vwcy5tYXAoKGw6IGFueSkgPT4gKHsgLi4ubCwgYm9va19pZDogb2xkLmJvb2suYm9va19pZCB9KSkgOiBbXSksXG4gIGNsaWVudF9ib29rX2l0ZW1zOiByb3dzLml0ZW1zLm1hcCgocjogYW55KSA9PiAoeyAuLi5yLCBmaXJtX2lkOiBGSVJNLCBjbGllbnRfaWQ6IHJvd3MuY2xpZW50IH0pKSxcbiAgcmVjb3Jkczogcm93cy5zYWxlcy5tYXAoKGQ6IGFueSkgPT4gKHsgZmlybV9pZDogRklSTSwgY2xpZW50X2lkOiByb3dzLmNsaWVudCwga2luZDogXCJzYWxlc1wiLCBpZDogcm93cy5jbGllbnQgKyBcIjpcIiArIGQuaWQsIGRhdGE6IGQsIGRlbGV0ZWQ6IG51bGwgfSkpLFxuICBnc3RfMmJfcnVuczogT2JqZWN0LmVudHJpZXMocm93cy5ydW5zKS5tYXAoKFtrLCByXTogW3N0cmluZywgYW55XSkgPT4gKHsgaWQ6IHIuaWQsIGZpcm1faWQ6IEZJUk0sIGNsaWVudF9pZDogcm93cy5jbGllbnQsIGdzdGluOiBrLnNwbGl0KFwifFwiKVswXSwgZnk6IGsuc3BsaXQoXCJ8XCIpWzFdLCBzdGF0dXM6IFwiZG9uZVwiLCBkb25lX2F0OiByLmF0LCBxdWV1ZWRfYXQ6IHIuYXQsIHJlc3VsdDogci5yZXN1bHQgfSkpLFxuICBnc3RfMmJfZGVjaXNpb25zOiBbXSwgdGFsbHlfY2FsY19yZXN1bHRzOiBbXSwgZ3N0X2NhbGNfcXVldWU6IFtdLFxuICBnc3RfY2FsY19wcmVwOiBbXSwgICAgIC8vIG1pZ3JhdGlvbiAxNjI6IGEgYm9vaydzIGVudHJpZXMgbWFkZSBvbmNlIGZvciBnc3QtcnVuICh7Ym9va19pZCwgZmlybV9pZCwgdmVyc2lvbiwgZW5naW5lLCB2b3VjaGVyczogdGV4dH0pXG59O1xuLy8gdGhlIGZha2UncyBhbnN3ZXJzIGZvciB0aGUgYm9va3MnIHRhYmxlcywga2VwdCBiZXR3ZWVuIHdyaXRlcyAob25seSB0aGUgdGVzdHMgd3JpdGUgdG8gdGhlbSwgYW5kIGNsZWFyIHRoZXNlKVxuY29uc3QgcGFnZXMgPSBuZXcgTWFwPHN0cmluZywgc3RyaW5nPigpLCBzb3J0ZWQgPSBuZXcgTWFwPHN0cmluZywgYW55W10+KCk7XG5sZXQgY2xvY2sgPSBEYXRlLnBhcnNlKFwiMjAyNi0xMS0wOVQxMDowMDowMFpcIiksIHJlYWRzID0gMCwgZmFrZUNwdSA9IDAsIGZhaWxPbiA9IFwiXCIsIHByZXBQdXRzID0gMCwgcHJlcEdldHMgPSAwO1xuY29uc3QgSEVMRCA9IG5ldyBTZXQ8bnVtYmVyPigpOyAgICAgLy8gdGFsbHlfcmVjb3JkZXIncyBtZXNzYWdlcyBub3QgYXBwbGllZCB5ZXQgKGdzdF9jYWxjX2hlbGQpXG4vLyB0aGUgQ1BVIG9mIHRoZSB0aHJlYWQgSmF2YVNjcmlwdCBydW5zIG9uICh1c2VyIGFuZCBzeXN0ZW07IG5vdCBWOCdzIGhlbHBlciB0aHJlYWRzKSBmcm9tIC9wcm9jLCBpbiBtcyAoMTAgbXMgc3RlcHMpXG5jb25zdCBjcHUgPSAoKSA9PiB7IGNvbnN0IGYgPSBEZW5vLnJlYWRUZXh0RmlsZVN5bmMoXCIvcHJvYy90aHJlYWQtc2VsZi9zdGF0XCIpLCB4ID0gZi5zbGljZShmLmxhc3RJbmRleE9mKFwiKVwiKSArIDIpLnNwbGl0KFwiIFwiKTsgcmV0dXJuICgreFsxMV0gKyAreFsxMl0pICogMTA7IH07XG5jb25zdCBwYXNzID0gKHJvdzogYW55LCBrOiBzdHJpbmcsIHY6IHN0cmluZykgPT4ge1xuICBjb25zdCB4ID0gcm93W2tdO1xuICBpZiAodi5zdGFydHNXaXRoKFwiZXEuXCIpKSByZXR1cm4gU3RyaW5nKHgpID09PSB2LnNsaWNlKDMpO1xuICBpZiAodi5zdGFydHNXaXRoKFwibGlrZS5cIikpIHsgY29uc3QgcCA9IHYuc2xpY2UoNSk7IHJldHVybiBwLmVuZHNXaXRoKFwiKlwiKSA/IFN0cmluZyh4KS5zdGFydHNXaXRoKHAuc2xpY2UoMCwgLTEpKSA6IFN0cmluZyh4KSA9PT0gcDsgfVxuICBpZiAodiA9PT0gXCJpcy5udWxsXCIpIHJldHVybiB4ID09IG51bGw7IGlmICh2ID09PSBcIm5vdC5pcy5udWxsXCIpIHJldHVybiB4ICE9IG51bGw7XG4gIGlmICh2ID09PSBcImlzLmZhbHNlXCIpIHJldHVybiB4ID09PSBmYWxzZTsgaWYgKHYgPT09IFwiaXMudHJ1ZVwiKSByZXR1cm4geCA9PT0gdHJ1ZTsgaWYgKHYgPT09IFwibm90LmlzLnRydWVcIikgcmV0dXJuIHggIT09IHRydWU7XG4gIGlmICh2LnN0YXJ0c1dpdGgoXCJpbi4oXCIpKSByZXR1cm4gdi5zbGljZSg0LCAtMSkuc3BsaXQoXCIsXCIpLm1hcCgocykgPT4gcy5yZXBsYWNlKC9eXCJ8XCIkL2csIFwiXCIpKS5pbmNsdWRlcyhTdHJpbmcoeCkpO1xuICB0aHJvdyBuZXcgRXJyb3IoXCJmaWx0ZXIgXCIgKyBrICsgXCI9XCIgKyB2KTtcbn07XG5jb25zdCBzMzIgPSAoczogc3RyaW5nKSA9PiB7IGxldCBoID0gMDsgZm9yIChsZXQgaSA9IDA7IGkgPCBzLmxlbmd0aDsgaSsrKSBoID0gKE1hdGguaW11bChoLCAzMSkgKyBzLmNoYXJDb2RlQXQoaSkpIHwgMDsgcmV0dXJuIChoID4+PiAwKS50b1N0cmluZygxNik7IH07XG5jb25zdCBsYXN0RGF5ID0gKHltOiBzdHJpbmcpID0+IHsgY29uc3QgeSA9ICt5bS5zbGljZSgwLCA0KSwgbSA9ICt5bS5zbGljZSg0LCA2KTsgcmV0dXJuIHltLnNsaWNlKDAsIDQpICsgXCItXCIgKyB5bS5zbGljZSg0LCA2KSArIFwiLVwiICsgU3RyaW5nKG5ldyBEYXRlKERhdGUuVVRDKHksIG0sIDApKS5nZXRVVENEYXRlKCkpLnBhZFN0YXJ0KDIsIFwiMFwiKTsgfTtcbi8vIG1pZ3JhdGlvbiAxNTMncyBmdW5jdGlvbnMsIGFzIHRoZSBkYXRhYmFzZSBhbnN3ZXJzIHRoZW1cbmNvbnN0IFJQQzogUmVjb3JkPHN0cmluZywgKGE6IGFueSkgPT4gYW55PiA9IHtcbiAgZ3N0X2NhbGNfYm9vazogKGEpID0+IHsgY29uc3QgZCA9IGxhc3REYXkoYS5wX3ltKTsgcmV0dXJuIChULnRhbGx5X2Jvb2tzLmZpbHRlcigoYikgPT4gYi5jbGllbnRfaWQgPT09IGEucF9jbGllbnQgJiYgYi5maXJtX2lkID09PSBhLnBfZmlybSAmJiBiLmZyb21fZGF0ZSAmJiBiLm9wZW5fYXNfb24gJiYgYi5vcGVuX2FzX29uIDw9IGQpXG4gICAgLnNvcnQoKHgsIHkpID0+IChOdW1iZXIoeS5mcm9tX2RhdGUgPD0gZCkgLSBOdW1iZXIoeC5mcm9tX2RhdGUgPD0gZCkpIHx8IFN0cmluZyh5LmZyb21fZGF0ZSkubG9jYWxlQ29tcGFyZShTdHJpbmcoeC5mcm9tX2RhdGUpKSlbMF0gfHwge30pLmJvb2tfaWQgfHwgbnVsbDsgfSxcbiAgZ3N0X2NhbGNfZ3N0aW5zOiAoYSkgPT4gQXJyYXkuZnJvbShuZXcgU2V0KFQudGFsbHlfdm91Y2hlcnMuZmlsdGVyKCh2KSA9PiB2LmJvb2tfaWQgPT09IGEucF9ib29rICYmIHYuY21wX2dzdGluKS5tYXAoKHYpID0+IFN0cmluZyh2LmNtcF9nc3RpbikudG9VcHBlckNhc2UoKSlcbiAgICAuY29uY2F0KFQuY2xpZW50cy5maWx0ZXIoKGMpID0+IGMuaWQgPT09IGEucF9jbGllbnQgJiYgYy5kYXRhICYmIGMuZGF0YS5nc3RpbikubWFwKChjKSA9PiBTdHJpbmcoYy5kYXRhLmdzdGluKS50b1VwcGVyQ2FzZSgpKSkpKS5maWx0ZXIoKGcpID0+IC9eXFxkezJ9W0EtWjAtOV17MTN9JC8udGVzdChnKSkuc29ydCgpLFxuICAvLyBtaWdyYXRpb24gMTUyJ3MgdmVyc2lvbiBvZiBhIGJvb2sgKGhlcmU6IGV2ZXJ5dGhpbmcgb2YgdGhlIGJvb2sncyBvd24gcm93cylcbiAgdGFsbHlfY2FsY192ZXJzaW9uOiAoYSkgPT4gXCJiXCIgKyBzMzIoSlNPTi5zdHJpbmdpZnkoW1QudGFsbHlfdm91Y2hlcnMuZmlsdGVyKCh2KSA9PiB2LmJvb2tfaWQgPT09IGEucF9ib29rKSwgVC50YWxseV9saW5lcy5maWx0ZXIoKHYpID0+IHYuYm9va19pZCA9PT0gYS5wX2Jvb2spLCBULnRhbGx5X2JpbGxzLmZpbHRlcigodikgPT4gdi5ib29rX2lkID09PSBhLnBfYm9vayksIFQudGFsbHlfbGVkZ2Vycy5maWx0ZXIoKHYpID0+IHYuYm9va19pZCA9PT0gYS5wX2Jvb2spXSkpLFxuICAvLyBtaWdyYXRpb24gMTYyOiB0aGUgYm9vaydzIGVudHJpZXMgYXMgZ3N0LXJ1biBtYWRlIHRoZW0sIGtlcHQgb24gdGhlIGJvb2sncyB2ZXJzaW9uIGFuZCB0aGUgZW5naW5lXG4gIGdzdF9jYWxjX3ByZXBfcHV0OiAoYSkgPT4geyBjb25zdCBiayA9IFQudGFsbHlfYm9va3MuZmluZCgoYikgPT4gYi5ib29rX2lkID09PSBhLnBfYm9vayk7IGlmICghYmsgfHwgIVN0cmluZyhhLnBfdm91Y2hlcnMgfHwgXCJcIikuc3RhcnRzV2l0aChcIltcIikpIHJldHVybiBmYWxzZTtcbiAgICBjb25zdCByb3cgPSB7IGJvb2tfaWQ6IGEucF9ib29rLCBmaXJtX2lkOiBiay5maXJtX2lkLCB2ZXJzaW9uOiBhLnBfdmVyc2lvbiwgZW5naW5lOiBhLnBfZW5naW5lLCB2b3VjaGVyczogU3RyaW5nKGEucF92b3VjaGVycyksIG46IDAsIGF0OiBjbG9jayB9LCBpID0gVC5nc3RfY2FsY19wcmVwLmZpbmRJbmRleCgoeCkgPT4geC5ib29rX2lkID09PSBhLnBfYm9vayk7XG4gICAgaWYgKGkgPj0gMCkgVC5nc3RfY2FsY19wcmVwW2ldID0gcm93OyBlbHNlIFQuZ3N0X2NhbGNfcHJlcC5wdXNoKHJvdyk7IHByZXBQdXRzKys7IHJldHVybiB0cnVlOyB9LFxuICBnc3RfY2FsY192ZXJzaW9uOiAoYSkgPT4gXCJ2XCIgKyBzMzIoSlNPTi5zdHJpbmdpZnkoW1QudGFsbHlfdm91Y2hlcnMsIFQudGFsbHlfbGluZXMsIFQudGFsbHlfYmlsbHMsIFQudGFsbHlfbGVkZ2VycywgVC5jbGllbnRfYm9va19pdGVtcywgVC5jbGllbnRzLmZpbHRlcigoYykgPT4gYy5pZCA9PT0gYS5wX2NsaWVudCksIFQucmVjb3JkcywgVC5nc3RfMmJfcnVucywgVC5nc3RfMmJfZGVjaXNpb25zXSkpLFxuICAvLyBtaWdyYXRpb24gMTUzJ3MgcXVldWUsIGFzIHRoZSBkYXRhYmFzZSBhbnN3ZXJzIGl0XG4gIGdzdF9jYWxjX3dhbnQ6IChhKSA9PiB7IGNvbnN0IGFmID0gYS5wX2FmdGVyID8/IG51bGw7IGNvbnN0IHEgPSBULmdzdF9jYWxjX3F1ZXVlLmZpbmQoKHgpID0+IHguY2xpZW50X2lkID09PSBhLnBfY2xpZW50ICYmIHguZmlybV9pZCA9PT0gYS5wX2Zpcm0pO1xuICAgIGlmICghcSkgeyBULmdzdF9jYWxjX3F1ZXVlLnB1c2goeyBmaXJtX2lkOiBhLnBfZmlybSwgY2xpZW50X2lkOiBhLnBfY2xpZW50LCB3aHk6IGEucF93aHksIHdhbnRlZF9hdDogY2xvY2ssIGZpcnN0X3dhbnRlZDogY2xvY2ssIGFza2VkX2F0OiBjbG9jaywgYWZ0ZXJfbXNnOiBhZiwgdGFrZW5fYXQ6IG51bGwsIHJhbl9hdDogbnVsbCwgYXR0ZW1wdHM6IDAsIHRvb19iaWc6IGZhbHNlLCBiaWdfbjogMCwgcmV2OiBudWxsIH0pOyByZXR1cm4gYWYgPT0gbnVsbDsgfVxuICAgIGlmIChxLnRvb19iaWcgJiYgKHEucmFuX2F0ID09IG51bGwgfHwgcS5yYW5fYXQgPCBjbG9jayAtIDg2NDAwMDAwIHx8IChhLnBfcmV2ICE9IG51bGwgJiYgYS5wX3JldiAhPT0gcS5yZXYpKSkgT2JqZWN0LmFzc2lnbihxLCB7IHRvb19iaWc6IGZhbHNlLCBhdHRlbXB0czogMCwgYmlnX246IDAgfSk7XG4gICAgY29uc3Qgd2FzID0geyAuLi5xIH07IHEud2FudGVkX2F0ID0gTWF0aC5taW4ocS53YW50ZWRfYXQgPz8gY2xvY2ssIGNsb2NrKTsgcS5hc2tlZF9hdCA9IGNsb2NrOyBxLndoeSA9IGEucF93aHkgfHwgcS53aHk7IGlmIChhZiAhPSBudWxsKSBxLmFmdGVyX21zZyA9IE1hdGgubWF4KHEuYWZ0ZXJfbXNnIHx8IDAsIGFmKTtcbiAgICByZXR1cm4gIXdhcy50b29fYmlnICYmIGFmID09IG51bGwgJiYgIUhFTEQuaGFzKHdhcy5hZnRlcl9tc2cpICYmICh3YXMudGFrZW5fYXQgPT0gbnVsbCB8fCB3YXMudGFrZW5fYXQgPCBjbG9jayAtIDEyMDAwMCk7IH0sXG4gIGdzdF9jYWxjX3Rha2U6IChhKSA9PiB7XG4gICAgVC5nc3RfY2FsY19xdWV1ZS5mb3JFYWNoKCh4KSA9PiB7IGlmICgheC50b29fYmlnICYmIHguYXR0ZW1wdHMgPj0gMyAmJiAoeC50YWtlbl9hdCA9PSBudWxsIHx8IHgudGFrZW5fYXQgPCBjbG9jayAtIDEyMDAwMCkpIHsgeC50b29fYmlnID0gdHJ1ZTsgeC50YWtlbl9hdCA9IG51bGw7IHgucmFuX2F0ID0gY2xvY2s7IH0gfSk7XG4gICAgY29uc3QgZ29pbmcgPSBULmdzdF9jYWxjX3F1ZXVlLmZpbHRlcigoeCkgPT4geC50YWtlbl9hdCAhPSBudWxsICYmIHgudGFrZW5fYXQgPj0gY2xvY2sgLSAxMjAwMDApLmxlbmd0aDtcbiAgICBpZiAoZ29pbmcgPj0gMykgcmV0dXJuIFtdO1xuICAgIHJldHVybiBULmdzdF9jYWxjX3F1ZXVlLmZpbHRlcigoeCkgPT4gIXgudG9vX2JpZyAmJiB4LmF0dGVtcHRzIDwgMyAmJiB4LndhbnRlZF9hdCA8PSBjbG9jayAmJiAhSEVMRC5oYXMoeC5hZnRlcl9tc2cpICYmICh4LnRha2VuX2F0ID09IG51bGwgfHwgeC50YWtlbl9hdCA8IGNsb2NrIC0gMTIwMDAwKSAmJiAoeC5yYW5fYXQgPT0gbnVsbCB8fCB4LnJhbl9hdCA8IGNsb2NrIC0gMjAwMDApKVxuICAgICAgLnNvcnQoKHAsIHEpID0+IChwLmZpcnN0X3dhbnRlZCAtIHEuZmlyc3Rfd2FudGVkKSB8fCAocC53YW50ZWRfYXQgLSBxLndhbnRlZF9hdCkpLnNsaWNlKDAsIE1hdGgubWF4KDEsIE1hdGgubWluKGEucF9uIHx8IDEsIDUsIDMgLSBnb2luZykpKS5tYXAoKHEpID0+IHsgcS50YWtlbl9hdCA9IGNsb2NrOyBxLmF0dGVtcHRzKys7IHJldHVybiB7IGZpcm1faWQ6IHEuZmlybV9pZCwgY2xpZW50X2lkOiBxLmNsaWVudF9pZCwgd2h5OiBxLndoeSB9OyB9KTsgfSxcbiAgZ3N0X2NhbGNfZG9uZTogKGEpID0+IHsgY29uc3QgcSA9IFQuZ3N0X2NhbGNfcXVldWUuZmluZCgoeCkgPT4geC5jbGllbnRfaWQgPT09IGEucF9jbGllbnQgJiYgeC5maXJtX2lkID09PSBhLnBfZmlybSk7IGlmICghcSkgcmV0dXJuIG51bGw7XG4gICAgaWYgKGEucF9iaWcpIE9iamVjdC5hc3NpZ24ocSwgeyBiaWdfbjogcS5iaWdfbiArIDEsIHRvb19iaWc6IHEuYmlnX24gKyAxID49IDIsIHJldjogYS5wX3JldiwgdGFrZW5fYXQ6IG51bGwsIHJhbl9hdDogY2xvY2sgfSk7XG4gICAgZWxzZSBpZiAoIWEucF9vaykgT2JqZWN0LmFzc2lnbihxLCB7IHRha2VuX2F0OiBudWxsLCByYW5fYXQ6IGNsb2NrLCByZXY6IGEucF9yZXYgfSk7XG4gICAgZWxzZSBpZiAoIWEucF9tb3JlICYmIHEudGFrZW5fYXQgIT0gbnVsbCAmJiAocS5hc2tlZF9hdCA/PyBxLndhbnRlZF9hdCkgPD0gcS50YWtlbl9hdCkgVC5nc3RfY2FsY19xdWV1ZS5zcGxpY2UoVC5nc3RfY2FsY19xdWV1ZS5pbmRleE9mKHEpLCAxKTtcbiAgICBlbHNlIE9iamVjdC5hc3NpZ24ocSwgeyB0YWtlbl9hdDogbnVsbCwgcmFuX2F0OiBjbG9jaywgYXR0ZW1wdHM6IDAsIHJldjogYS5wX3JldiB9KTtcbiAgICByZXR1cm4gbnVsbDsgfSxcbiAgZ3N0X2NhbGNfYm9va19tb250aHM6IChhKSA9PiB7IGNvbnN0IGJzID0gVC50YWxseV9ib29rcy5maWx0ZXIoKGIpID0+IGIuZmlybV9pZCA9PT0gYS5wX2Zpcm0gJiYgYi5jbGllbnRfaWQgPT09IGEucF9jbGllbnQgJiYgYi5mcm9tX2RhdGUgJiYgYi5vcGVuX2FzX29uKTsgaWYgKCFicy5sZW5ndGgpIHJldHVybiBbXTtcbiAgICBsZXQgbSA9IGJzLm1hcCgoYikgPT4gU3RyaW5nKGIuZnJvbV9kYXRlKS5yZXBsYWNlKC8tL2csIFwiXCIpLnNsaWNlKDAsIDYpKS5zb3J0KClbMF07IGNvbnN0IGJ5ID0gbmV3IE1hcDxzdHJpbmcsIHN0cmluZ1tdPigpO1xuICAgIHdoaWxlIChtIDw9IGEucF90bykgeyBjb25zdCBiayA9IFJQQy5nc3RfY2FsY19ib29rKHsgcF9maXJtOiBhLnBfZmlybSwgcF9jbGllbnQ6IGEucF9jbGllbnQsIHBfeW06IG0gfSk7IGlmIChiaykgKGJ5LmdldChiaykgfHwgYnkuc2V0KGJrLCBbXSkuZ2V0KGJrKSkhLnB1c2gobSk7IGNvbnN0IHkgPSArbS5zbGljZSgwLCA0KSwgbW8gPSArbS5zbGljZSg0LCA2KTsgbSA9IG1vID09PSAxMiA/ICh5ICsgMSkgKyBcIjAxXCIgOiB5ICsgU3RyaW5nKG1vICsgMSkucGFkU3RhcnQoMiwgXCIwXCIpOyB9XG4gICAgcmV0dXJuIFsuLi5ieV0ubWFwKChbYm9va19pZCwgbW9udGhzXSkgPT4gKHsgYm9va19pZCwgbW9udGhzIH0pKTsgfSxcbiAgZ3N0X2Nyb25fb2s6IChhKSA9PiBhLmsgPT09IFwiY3Jvbi1rZXlcIixcbiAgZ3N0X2NhbGNfcm93czogKGEpID0+IHJvd3NDYWNoZS5nZXQoYS5wX2Jvb2spIHx8IChyb3dzQ2FjaGUuc2V0KGEucF9ib29rLCByb3dzT2YoYSkpLCByb3dzQ2FjaGUuZ2V0KGEucF9ib29rKSksXG59O1xuY29uc3Qgcm93c0NhY2hlID0gbmV3IE1hcDxzdHJpbmcsIGFueT4oKTtcbmZ1bmN0aW9uIHJvd3NPZihhOiBhbnkpIHsgcmV0dXJuICgoKSA9PiB7XG4gICAgY29uc3QgY29scyA9IFwiZ3VpZCxkYXksYWx0ZXJfaWQsdnR5cGUsdm5vLHBhcnR5LG5hcnJhdGlvbixjYW5jZWxsZWQsb3B0aW9uYWwsZGVsZXRlZF9hdCxnc3Rpbixwb3MscmVmLHJlZl9kYXRlLGNtcF9nc3Rpbixpcm4saXJuX2Fja19kYXRlLGdzdF9yZWdfdHlwZSxnc3RfY291bnRyeSxnc3RfcmNtLGdzdF9uYXR1cmUsZ3N0X3RheGFiaWxpdHksZ3N0X3N1cHBseSxnc3RfaW5lbGlnaWJsZSxnc3RfbWl4ZWQsZ3N0X2FsdGVyX2lkXCIuc3BsaXQoXCIsXCIpO1xuICAgIGNvbnN0IGxzID0gVC50YWxseV9saW5lcy5maWx0ZXIoKGwpID0+IGwuYm9va19pZCA9PT0gYS5wX2Jvb2spLCBicyA9IFQudGFsbHlfYmlsbHMuZmlsdGVyKChiKSA9PiBiLmJvb2tfaWQgPT09IGEucF9ib29rKTtcbiAgICBjb25zdCBuYW1lcyA9IEFycmF5LmZyb20obmV3IFNldChscy5tYXAoKGwpID0+IGwubGVkZ2VyKS5jb25jYXQoYnMubWFwKChiKSA9PiBiLmxlZGdlcikpLmZpbHRlcigoeCkgPT4geCAhPSBudWxsKSkpLnNvcnQoKSwgYXQgPSBuZXcgTWFwKG5hbWVzLm1hcCgobiwgaSkgPT4gW24sIGldKSk7XG4gICAgY29uc3QgTCA9IG5ldyBNYXA8c3RyaW5nLCBhbnlbXT4oKSwgQiA9IG5ldyBNYXA8c3RyaW5nLCBhbnlbXT4oKTtcbiAgICBscy5zbGljZSgpLnNvcnQoKHgsIHkpID0+IHguaWQgLSB5LmlkKS5mb3JFYWNoKChsKSA9PiB7IChMLmdldChsLmd1aWQpIHx8IEwuc2V0KGwuZ3VpZCwgW10pLmdldChsLmd1aWQpKSEucHVzaChbYXQuZ2V0KGwubGVkZ2VyKSwgbC5hbW91bnQsIGwuaHNuID8/IG51bGwsIGwucmF0ZSA/PyBudWxsXSk7IH0pO1xuICAgIGJzLnNsaWNlKCkuc29ydCgoeCwgeSkgPT4geC5pZCAtIHkuaWQpLmZvckVhY2goKGIpID0+IHsgKEIuZ2V0KGIuZ3VpZCkgfHwgQi5zZXQoYi5ndWlkLCBbXSkuZ2V0KGIuZ3VpZCkpIS5wdXNoKFthdC5nZXQoYi5sZWRnZXIpLCBiLm5hbWUgPz8gbnVsbCwgYi50eXBlID8/IG51bGwsIGIuYW1vdW50LCBiLmNyZWRpdF9kYXlzID8/IG51bGxdKTsgfSk7XG4gICAgY29uc3QgaHMgPSBULnRhbGx5X3ZvdWNoZXJzLmZpbHRlcigodikgPT4gdi5ib29rX2lkID09PSBhLnBfYm9vaykuc2xpY2UoKS5zb3J0KCh4LCB5KSA9PiB4LmRheSA8IHkuZGF5ID8gLTEgOiB4LmRheSA+IHkuZGF5ID8gMSA6IHguZ3VpZCA8IHkuZ3VpZCA/IC0xIDogeC5ndWlkID4geS5ndWlkID8gMSA6IDApO1xuICAgIHJldHVybiB7IGxlZGdlcnM6IG5hbWVzLCBoZWFkczogaHMubWFwKCh2KSA9PiBjb2xzLm1hcCgoYykgPT4gdltjXSA/PyBudWxsKS5jb25jYXQoW0wuZ2V0KHYuZ3VpZCkgfHwgW10sIEIuZ2V0KHYuZ3VpZCkgfHwgW11dKSkgfTtcbiAgfSkoKTsgfVxuY29uc3QgUlBDX0RVTU1ZOiBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiA9IHtcbn07XG5jb25zdCBraWNrczogYW55W10gPSBbXTtcbmNvbnN0IGZha2UgPSBhc3luYyAoaW5wdXQ6IHN0cmluZyB8IFVSTCB8IFJlcXVlc3QsIGluaXQ/OiBSZXF1ZXN0SW5pdCk6IFByb21pc2U8UmVzcG9uc2U+ID0+IHtcbiAgY29uc3QgYzAgPSBjcHUoKTtcbiAgdHJ5IHtcbiAgICBjb25zdCB1ID0gbmV3IFVSTChTdHJpbmcoaW5wdXQpKSwgYXV0aCA9IFN0cmluZygoaW5pdD8uaGVhZGVycyBhcyBhbnkpPy5BdXRob3JpemF0aW9uIHx8IFwiXCIpO1xuICAgIGNvbnN0IGpzb24gPSAoYjogdW5rbm93biwgcyA9IDIwMCkgPT4gbmV3IFJlc3BvbnNlKEpTT04uc3RyaW5naWZ5KGIpLCB7IHN0YXR1czogcywgaGVhZGVyczogeyBcIkNvbnRlbnQtVHlwZVwiOiBcImFwcGxpY2F0aW9uL2pzb25cIiB9IH0pO1xuICAgIGlmICh1LnBhdGhuYW1lID09PSBcIi9mdW5jdGlvbnMvdjEvZ3N0LXJ1blwiKSB7IGtpY2tzLnB1c2goSlNPTi5wYXJzZShTdHJpbmcoaW5pdCEuYm9keSkpKTsgcmV0dXJuIGpzb24oeyBvazogdHJ1ZSB9KTsgfVxuICAgIGlmICh1LnBhdGhuYW1lID09PSBcIi9hdXRoL3YxL3VzZXJcIikgeyBjb25zdCB0ID0gYXV0aC5yZXBsYWNlKFwiQmVhcmVyIFwiLCBcIlwiKTsgcmV0dXJuIHQgPT09IFwidG9rLW1lbWJlclwiID8ganNvbih7IGlkOiBVU0VSIH0pIDogdCA9PT0gXCJ0b2stb3V0c2lkZXJcIiA/IGpzb24oeyBpZDogT1VUU0lERVIgfSkgOiBqc29uKHsgbXNnOiBcImJhZCBqd3RcIiB9LCA0MDEpOyB9XG4gICAgaWYgKGF1dGggIT09IFwiQmVhcmVyIHNlcnZpY2Uta2V5XCIpIHJldHVybiBqc29uKHsgbWVzc2FnZTogXCJzZXJ2aWNlIHJvbGUgb25seSBoZXJlXCIgfSwgNDAxKTtcbiAgICAvLyBnc3RfY2FsY19wcmVwX2dldCByZXR1cm5zIHRoZSBrZXB0IHRleHQgYXMgaXQgaXMgKHRoZSBjb2x1bW4ncyB0ZXh0IGNhc3QgdG8ganNvbjogUG9zdGdSRVNUIHNlbmRzIGl0IHVuY2hhbmdlZClcbiAgICBpZiAodS5wYXRobmFtZSA9PT0gXCIvcmVzdC92MS9ycGMvZ3N0X2NhbGNfcHJlcF9nZXRcIikgeyBjb25zdCBhID0gSlNPTi5wYXJzZShTdHJpbmcoaW5pdCEuYm9keSB8fCBcInt9XCIpKSwgcCA9IFQuZ3N0X2NhbGNfcHJlcC5maW5kKCh4KSA9PiB4LmJvb2tfaWQgPT09IGEucF9ib29rICYmIHgudmVyc2lvbiA9PT0gYS5wX3ZlcnNpb24gJiYgeC5lbmdpbmUgPT09IGEucF9lbmdpbmUpO1xuICAgICAgaWYgKHApIHByZXBHZXRzKys7IHJldHVybiBuZXcgUmVzcG9uc2UocCA/IHAudm91Y2hlcnMgOiBcIm51bGxcIiwgeyBzdGF0dXM6IDIwMCwgaGVhZGVyczogeyBcIkNvbnRlbnQtVHlwZVwiOiBcImFwcGxpY2F0aW9uL2pzb25cIiB9IH0pOyB9XG4gICAgaWYgKHUucGF0aG5hbWUuc3RhcnRzV2l0aChcIi9yZXN0L3YxL3JwYy9cIikpIHsgY29uc3QgZm4gPSB1LnBhdGhuYW1lLnNsaWNlKDEzKTsgaWYgKCFSUENbZm5dKSByZXR1cm4ganNvbih7IG1lc3NhZ2U6IFwibm8gZnVuY3Rpb24gXCIgKyBmbiB9LCA0MDQpOyByZXR1cm4ganNvbihSUENbZm5dKEpTT04ucGFyc2UoU3RyaW5nKGluaXQhLmJvZHkgfHwgXCJ7fVwiKSkpKTsgfVxuICAgIGNvbnN0IHRhYmxlID0gdS5wYXRobmFtZS5yZXBsYWNlKFwiL3Jlc3QvdjEvXCIsIFwiXCIpO1xuICAgIGlmIChmYWlsT24gJiYgdGFibGUgPT09IGZhaWxPbikgcmV0dXJuIGpzb24oeyBtZXNzYWdlOiBcInRoZSBkYXRhYmFzZSBpcyBkb3duXCIgfSwgNTAzKTtcbiAgICBpZiAoIVRbdGFibGVdKSByZXR1cm4ganNvbih7IG1lc3NhZ2U6IFwicmVsYXRpb24gXCIgKyB0YWJsZSArIFwiIGRvZXMgbm90IGV4aXN0XCIgfSwgNDA0KTtcbiAgICBpZiAoKGluaXQ/Lm1ldGhvZCB8fCBcIkdFVFwiKSA9PT0gXCJQT1NUXCIpIHtcbiAgICAgIEpTT04ucGFyc2UoU3RyaW5nKGluaXQhLmJvZHkpKS5mb3JFYWNoKChyOiBhbnkpID0+IHsgY29uc3QgaSA9IFRbdGFibGVdLmZpbmRJbmRleCgoeCkgPT4geC5ib29rX2lkID09PSByLmJvb2tfaWQgJiYgeC5raW5kID09PSByLmtpbmQgJiYgeC5hcmdzID09PSByLmFyZ3MpOyBpZiAoaSA+PSAwKSBUW3RhYmxlXVtpXSA9IHI7IGVsc2UgVFt0YWJsZV0ucHVzaChyKTsgfSk7XG4gICAgICByZXR1cm4gbmV3IFJlc3BvbnNlKG51bGwsIHsgc3RhdHVzOiAyMDEgfSk7XG4gICAgfVxuICAgIHJlYWRzKys7XG4gICAgY29uc3QgaGl0ID0gcGFnZXMuZ2V0KHUucGF0aG5hbWUgKyB1LnNlYXJjaCk7XG4gICAgaWYgKGhpdCkgcmV0dXJuIG5ldyBSZXNwb25zZShoaXQsIHsgc3RhdHVzOiAyMDAsIGhlYWRlcnM6IHsgXCJDb250ZW50LVR5cGVcIjogXCJhcHBsaWNhdGlvbi9qc29uXCIgfSB9KTtcbiAgICBsZXQgb3V0ID0gVFt0YWJsZV07IGxldCBsaW1pdCA9IEluZmluaXR5LCBvZmZzZXQgPSAwLCBvcmRlciA9IFwiXCI7XG4gICAgZm9yIChjb25zdCBbaywgdl0gb2YgdS5zZWFyY2hQYXJhbXMuZW50cmllcygpKSB7XG4gICAgICBpZiAoayA9PT0gXCJzZWxlY3RcIikgY29udGludWU7IGlmIChrID09PSBcImxpbWl0XCIpIHsgbGltaXQgPSArdjsgY29udGludWU7IH0gaWYgKGsgPT09IFwib2Zmc2V0XCIpIHsgb2Zmc2V0ID0gK3Y7IGNvbnRpbnVlOyB9IGlmIChrID09PSBcIm9yZGVyXCIpIHsgb3JkZXIgPSB2OyBjb250aW51ZTsgfVxuICAgICAgb3V0ID0gb3V0LmZpbHRlcigocikgPT4gcGFzcyhyLCBrLCB2KSk7XG4gICAgfVxuICAgIGlmIChvcmRlcikgeyBjb25zdCBjayA9IHRhYmxlICsgXCJ8XCIgKyB1LnNlYXJjaFBhcmFtcy50b1N0cmluZygpLnJlcGxhY2UoLyY/KGxpbWl0fG9mZnNldCk9XFxkKy9nLCBcIlwiKSwgd2FzID0gc29ydGVkLmdldChjayk7XG4gICAgICBpZiAod2FzKSBvdXQgPSB3YXM7IGVsc2UgeyBjb25zdCBjb2xzID0gb3JkZXIuc3BsaXQoXCIsXCIpLm1hcCgoYykgPT4gYy5zcGxpdChcIi5cIikpOyBvdXQgPSBvdXQuc2xpY2UoKS5zb3J0KChhLCBiKSA9PiB7IGZvciAoY29uc3QgW2MsIGRdIG9mIGNvbHMpIHsgY29uc3QgeCA9IGFbY10sIHkgPSBiW2NdOyBpZiAoeCA9PT0geSkgY29udGludWU7IGNvbnN0IHIgPSAoeCA/PyBcIlwiKSA8ICh5ID8/IFwiXCIpID8gLTEgOiAxOyByZXR1cm4gZCA9PT0gXCJkZXNjXCIgPyAtciA6IHI7IH0gcmV0dXJuIDA7IH0pOyBzb3J0ZWQuc2V0KGNrLCBvdXQpOyB9IH1cbiAgICBjb25zdCB0ZXh0ID0gSlNPTi5zdHJpbmdpZnkob3V0LnNsaWNlKG9mZnNldCwgb2Zmc2V0ICsgbGltaXQpKTtcbiAgICBpZiAoW1widGFsbHlfdm91Y2hlcnNcIiwgXCJ0YWxseV9saW5lc1wiLCBcInRhbGx5X2JpbGxzXCIsIFwidGFsbHlfbGVkZ2Vyc1wiLCBcInRhbGx5X2dyb3Vwc1wiLCBcImNsaWVudF9ib29rX2l0ZW1zXCIsIFwicmVjb3Jkc1wiXS5pbmNsdWRlcyh0YWJsZSkpIHBhZ2VzLnNldCh1LnBhdGhuYW1lICsgdS5zZWFyY2gsIHRleHQpO1xuICAgIHJldHVybiBuZXcgUmVzcG9uc2UodGV4dCwgeyBzdGF0dXM6IDIwMCwgaGVhZGVyczogeyBcIkNvbnRlbnQtVHlwZVwiOiBcImFwcGxpY2F0aW9uL2pzb25cIiB9IH0pO1xuICB9IGZpbmFsbHkgeyBmYWtlQ3B1ICs9IGNwdSgpIC0gYzA7IH1cbn07XG5jb25zdCBlbnY6IFJlY29yZDxzdHJpbmcsIHN0cmluZz4gPSB7IFNVUEFCQVNFX1VSTDogXCJodHRwczovL2Zha2UuZXhhbXBsZVwiLCBTVVBBQkFTRV9TRVJWSUNFX1JPTEVfS0VZOiBcInNlcnZpY2Uta2V5XCIsIFNVUEFCQVNFX0FOT05fS0VZOiBcImFub24ta2V5XCIgfTtcbi8vIEdTVF9SRUFEWV9NUyAvIEdTVF9UT1RBTF9NUzogYSBzbG93ZXIgbWFjaGluZSdzIGJ1ZGdldCwgdG8gY2hlY2sgdGhlIGZpZ3VyZXMgdGhlcmUgKHRoZSBmdW5jdGlvbidzIG93biBpcyAxLjEgcyAvIDEuNSBzKVxuY29uc3QgZW52TXMgPSAoazogc3RyaW5nKSA9PiBOdW1iZXIoRGVuby5lbnYuZ2V0KGspIHx8IDApIHx8IHVuZGVmaW5lZDtcbmNvbnN0IGggPSBoYW5kbGVyKHsgZW52OiAoaykgPT4gZW52W2tdLCBmZXRjaDogZmFrZSBhcyB0eXBlb2YgZmV0Y2gsIG5vdzogKCkgPT4gbmV3IERhdGUoRGF0ZS5wYXJzZShJTi50b2RheSB8fCBcIjIwMjYtMDQtMjBUMDY6MDA6MDBaXCIpKSwgbGF0ZXI6IChwKSA9PiB7IHAuY2F0Y2goKCkgPT4ge30pOyB9LCByZWFkeTogZW52TXMoXCJHU1RfUkVBRFlfTVNcIiksIHRvdGFsOiBlbnZNcyhcIkdTVF9UT1RBTF9NU1wiKSB9KTtcbmNvbnN0IGNhbGwgPSBhc3luYyAoYm9keTogdW5rbm93biwgdG9rID0gXCJ0b2stbWVtYmVyXCIsIGV4dHJhOiBSZWNvcmQ8c3RyaW5nLCBzdHJpbmc+ID0ge30pID0+IHtcbiAgY29uc3QgciA9IGF3YWl0IGgobmV3IFJlcXVlc3QoXCJodHRwczovL2Zha2UuZXhhbXBsZS9mdW5jdGlvbnMvdjEvZ3N0LXJ1blwiLCB7IG1ldGhvZDogXCJQT1NUXCIsIGhlYWRlcnM6IHsgQXV0aG9yaXphdGlvbjogXCJCZWFyZXIgXCIgKyB0b2ssIFwiQ29udGVudC1UeXBlXCI6IFwiYXBwbGljYXRpb24vanNvblwiLCBPcmlnaW46IFwiaHR0cHM6Ly9zdGFnaW5nLmZpbmNvbS5saXZlXCIsIC4uLmV4dHJhIH0sIGJvZHk6IEpTT04uc3RyaW5naWZ5KGJvZHkpIH0pKTtcbiAgcmV0dXJuIHsgc3RhdHVzOiByLnN0YXR1cywgY29yczogci5oZWFkZXJzLmdldChcIkFjY2Vzcy1Db250cm9sLUFsbG93LU9yaWdpblwiKSB8fCBcIlwiLCAuLi4oYXdhaXQgci5qc29uKCkpIH07XG59O1xuLy8gb25lIGJhY2tncm91bmQgcnVuLCBpdHMgQ1BVICh0aGUgZmFrZSdzIG93biB0YWtlbiBvdXQpIGFuZCB0aGUgbWVtb3J5IGF0IGl0cyBlbmRcbmNvbnN0IHJ1bnM6IGFueVtdID0gW107IGxldCByc3MgPSAwO1xuLy8gbWVtb3J5OiB0aGUgaGVhcCB0aGUgcnVuIGl0c2VsZiBoZWxkLCBzYW1wbGVkIHdoaWxlIGl0IHJ1bnMgKGVhY2ggYXdhaXQpIGFuZCBhdCBpdHMgZW5kLCBvdmVyIHRoZSBoZWFwIGFmdGVyIGFcbi8vIGNvbGxlY3Rpb24gYmVmb3JlIGl0ICh0aGUgZmFrZSdzIHRhYmxlcyBhbmQgaXRzIGtlcHQgYW5zd2VycyBhcmUgaW4gdGhhdCBiYXNlKVxuY29uc3QgZ2MgPSAoZ2xvYmFsVGhpcyBhcyBhbnkpLmdjO1xuY29uc3Qgd2FybSA9IGFzeW5jICh0b2sgPSBcInNlcnZpY2Uta2V5XCIsIGV4dHJhOiBSZWNvcmQ8c3RyaW5nLCBzdHJpbmc+ID0ge30pID0+IHtcbiAgaWYgKGdjKSBnYygpO1xuICBjb25zdCBiYXNlID0gRGVuby5tZW1vcnlVc2FnZSgpLmhlYXBVc2VkOyBsZXQgcGVhayA9IGJhc2U7XG4gIGNvbnN0IHRpY2sgPSBzZXRJbnRlcnZhbCgoKSA9PiB7IHBlYWsgPSBNYXRoLm1heChwZWFrLCBEZW5vLm1lbW9yeVVzYWdlKCkuaGVhcFVzZWQpOyB9LCAxKTtcbiAgY29uc3QgZjAgPSBmYWtlQ3B1LCBjMCA9IGNwdSgpLCB0MCA9IHBlcmZvcm1hbmNlLm5vdygpO1xuICBjb25zdCByID0gYXdhaXQgY2FsbCh7IGFjdGlvbjogXCJ3YXJtXCIgfSwgdG9rLCBleHRyYSk7XG4gIGNsZWFySW50ZXJ2YWwodGljayk7IHBlYWsgPSBNYXRoLm1heChwZWFrLCBEZW5vLm1lbW9yeVVzYWdlKCkuaGVhcFVzZWQpO1xuICBjb25zdCBjID0gY3B1KCkgLSBjMCAtIChmYWtlQ3B1IC0gZjApLCBtID0gRGVuby5tZW1vcnlVc2FnZSgpLnJzczsgcnNzID0gTWF0aC5tYXgocnNzLCBtKTtcbiAgY29uc3QgYWxsID0gKCgpID0+IHsgY29uc3QgZiA9IERlbm8ucmVhZFRleHRGaWxlU3luYyhcIi9wcm9jL3NlbGYvc3RhdFwiKSwgeSA9IGYuc2xpY2UoZi5sYXN0SW5kZXhPZihcIilcIikgKyAyKS5zcGxpdChcIiBcIik7IHJldHVybiAoK3lbMTFdICsgK3lbMTJdKSAqIDEwOyB9KSgpO1xuICBjb25zdCB4ID0geyAuLi5yLCBwcm9jQ3B1OiBhbGwsIGNwdTogTWF0aC5yb3VuZChjKSwgd2FsbDogTWF0aC5yb3VuZChwZXJmb3JtYW5jZS5ub3coKSAtIHQwKSwgcnNzOiBNYXRoLnJvdW5kKG0gLyAxMDQ4NTc2KSwgaGVhcDogTWF0aC5yb3VuZCgocGVhayAtIGJhc2UpIC8gMTA0ODU3NikgfTsgcnVucy5wdXNoKHgpOyByZXR1cm4geDtcbn07XG5jb25zdCBvdXQ6IGFueSA9IHt9O1xuLy8gZ3N0LXJ1bidzIHJlYWRpbmcsIGFzIGEgcnVuIGRvZXMgaXQgKGZvciB0aGUgbWVtb3J5IGFuZCB0aGUgbWFkZS1lbnRyaWVzIGNoZWNrcylcbmNvbnN0IHN2YyA9IGFzeW5jIChwOiBzdHJpbmcpID0+IHsgY29uc3QgciA9IGF3YWl0IGZha2UoXCJodHRwczovL2Zha2UuZXhhbXBsZVwiICsgcCwgeyBoZWFkZXJzOiB7IEF1dGhvcml6YXRpb246IFwiQmVhcmVyIHNlcnZpY2Uta2V5XCIgfSB9KTsgcmV0dXJuIHIuanNvbigpOyB9O1xuY29uc3QgcnBjRiA9IGFzeW5jIChmbjogc3RyaW5nLCBhOiBhbnkpID0+IHsgY29uc3QgciA9IGF3YWl0IGZha2UoXCJodHRwczovL2Zha2UuZXhhbXBsZS9yZXN0L3YxL3JwYy9cIiArIGZuLCB7IG1ldGhvZDogXCJQT1NUXCIsIGhlYWRlcnM6IHsgQXV0aG9yaXphdGlvbjogXCJCZWFyZXIgc2VydmljZS1rZXlcIiB9LCBib2R5OiBKU09OLnN0cmluZ2lmeShhKSB9KTsgcmV0dXJuIHIuanNvbigpOyB9O1xuY29uc3QgbW9udGggPSAoeW06IHN0cmluZywgdG9rID0gXCJ0b2stbWVtYmVyXCIpID0+IGNhbGwoeyBhY3Rpb246IFwibW9udGhcIiwgY2xpZW50X2lkOiByb3dzLmNsaWVudCwgcmVnOiBcIjA3XCIsIHltIH0sIHRvayk7XG4vLyBhIG1pc3M6IG5vdGhpbmcgd29ya2VkIG91dCwgcXVldWVkLCBhIGJhY2tncm91bmQgcnVuIHN0YXJ0ZWRcbm91dC5taXNzID0gYXdhaXQgbW9udGgoSU4uYXNrc1tJTi5hc2tzLmxlbmd0aCAtIDFdLnltKTtcbm91dC5raWNrZWQgPSBraWNrcy5sZW5ndGg7IG91dC5rZXB0QXRNaXNzID0gVC50YWxseV9jYWxjX3Jlc3VsdHMubGVuZ3RoO1xub3V0Lm1pc3NBZ2FpbiA9IGF3YWl0IG1vbnRoKElOLmFza3NbSU4uYXNrcy5sZW5ndGggLSAxXS55bSk7ICAgLy8gc3RpbGwgd2FpdGluZywgbm90IHRha2VuOiBtYXkgc3RhcnQgYSBydW5cbm91dC5raWNrZWRBZ2FpbiA9IGtpY2tzLmxlbmd0aDtcbi8vIHRoZSBiYWNrZ3JvdW5kIHJ1bnMsIG9uZSBhZnRlciBhbm90aGVyIChlYWNoIHJ1biB3YWl0cyBpdHMgMjAgc2Vjb25kcyBiZWZvcmUgdGhlIGNsaWVudCBpcyB0YWtlbiBhZ2Fpbilcbm91dC5saW1pdGVkID0gbnVsbDsgY29uc3QgazAgPSBraWNrcy5sZW5ndGg7XG5mb3IgKGxldCBpID0gMDsgaSA8IDgwOyBpKyspIHtcbiAgY29uc3QgciA9IGF3YWl0IHdhcm0oKTtcbiAgaWYgKGkgPT09IDApIHsgY29uc3QgYWdhaW4gPSBhd2FpdCBjYWxsKHsgYWN0aW9uOiBcIndhcm1cIiB9LCBcInNlcnZpY2Uta2V5XCIpOyBvdXQubGltaXRlZCA9IGFnYWluOyB9XG4gIGlmIChyLmlkbGUgfHwgIXIubW9yZSkgYnJlYWs7XG4gIGNsb2NrICs9IDIxMDAwO1xufVxub3V0LnJ1bnMgPSBydW5zLm1hcCgocikgPT4gKHsgbW9udGhzOiByLm1vbnRocywgYm9vazogci5ib29rLCBjcHU6IHIuY3B1LCB3YWxsOiByLndhbGwsIHJzczogci5yc3MsIGhlYXA6IHIuaGVhcCwgb2s6IHIub2ssIG1vcmU6IHIubW9yZSwgYmlnOiByLmJpZywgcHJlcDogci5wcmVwLCBmcm9tUHJlcDogci5mcm9tUHJlcCwgZXJyb3I6IHIuZXJyb3IsIHNwZW50TXM6IHIuc3BlbnRNcywgcmVhZHlNczogci5yZWFkeU1zLCBib29rc01zOiByLmJvb2tzTXMsIG1zOiByLm1zIH0pKTtcbm91dC5wcmVwUHV0cyA9IHByZXBQdXRzOyBvdXQucHJlcEdldHMgPSBwcmVwR2V0czsgb3V0LnByZXBCeXRlcyA9IFQuZ3N0X2NhbGNfcHJlcC5tYXAoKHApID0+IHAudm91Y2hlcnMubGVuZ3RoKTtcbm91dC5rZXB0ID0gVC50YWxseV9jYWxjX3Jlc3VsdHMubWFwKChrKSA9PiAoeyBib29rOiBrLmJvb2tfaWQsIGFyZ3M6IGsuYXJncywgcmVzdWx0OiBrLnJlc3VsdCwgdmVyc2lvbjogay52ZXJzaW9uIH0pKTtcbm91dC5xdWV1ZUxlZnQgPSBULmdzdF9jYWxjX3F1ZXVlLmxlbmd0aDsgb3V0LmtpY2tzRHVyaW5nUnVucyA9IGtpY2tzLmxlbmd0aCAtIGswO1xub3V0LnBlYWtSc3MgPSBNYXRoLnJvdW5kKHJzcyAvIDEwNDg1NzYpO1xuLy8gd2hhdCBhIHJ1biBob2xkcyBhbGl2ZSBhdCBpdHMgZnVsbGVzdCAoYWZ0ZXIgYSBjb2xsZWN0aW9uKTogdGhlIHJvd3MgcmVhZCBhbmQgdGhlIGJvb2tzIG1hZGUgZnJvbSB0aGVtLCBvbmUgbW9udGhcbi8vIHdvcmtlZCBvdXQgKGdzdC1ydW4ncyByZWFkaW5nIGFuZCB0aGUgZW5naW5lLCBhcyBhIHJ1biBkb2VzIHRoZW07IHRoZSBmYWtlJ3MgdGFibGVzIGFyZSBpbiB0aGUgYmFzZSlcbmlmIChnYykge1xuICBnYygpOyBjb25zdCBoMCA9IERlbm8ubWVtb3J5VXNhZ2UoKS5oZWFwVXNlZDtcbiAgY29uc3QgbHIgPSBhd2FpdCBsb2FkKHN2YywgcnBjRiwgRklSTSwgcm93cy5jbGllbnQsIFQudGFsbHlfYm9va3NbMF0sIHJvd3MuY28sIFtcIjIwMjUtMjZcIl0sIFJQQy5nc3RfY2FsY19nc3RpbnMoeyBwX2Jvb2s6IEJLLCBwX2NsaWVudDogcm93cy5jbGllbnQgfSkpO1xuICBnYygpOyBjb25zdCBoMSA9IERlbm8ubWVtb3J5VXNhZ2UoKS5oZWFwVXNlZDtcbiAgY29uc3Qgc3QgPSBzdGVwKGxyLCBcIjA3XCIsIHt9LCB7IG1heDogMSwgYnVkZ2V0OiAxIH0pO1xuICBnYygpOyBjb25zdCBoMiA9IERlbm8ubWVtb3J5VXNhZ2UoKS5oZWFwVXNlZDtcbiAgb3V0LmxpdmUgPSB7IHJvd3M6IE1hdGgucm91bmQoKGgxIC0gaDApIC8gMTA0ODU3NiksIHJvd3NBbmRCb29rczogTWF0aC5yb3VuZCgoaDIgLSBoMCkgLyAxMDQ4NTc2KSwgbW9udGhzOiBzdC5tb250aHMubGVuZ3RoLCBiYXNlOiBNYXRoLnJvdW5kKGgwIC8gMTA0ODU3NikgfTtcbn1cbmlmICghSU4udGltaW5nKSB7XG4gIG91dC5oaXRzID0gW107IGZvciAoY29uc3QgYSBvZiBJTi5hc2tzKSBvdXQuaGl0cy5wdXNoKGF3YWl0IG1vbnRoKGEueW0pKTtcbiAgLy8gYSBuZXcgZW50cnk6IHRoZSB2ZXJzaW9uIG1vdmVzLCBhIG1pc3MgYWdhaW4gKGFuZCBvbmx5IGEgcXVldWVkIHJ1biwgbm90aGluZyB3b3JrZWQgb3V0IGluIHRoZSByZXF1ZXN0KVxuICBULnRhbGx5X3ZvdWNoZXJzLnB1c2goeyAuLi5ULnRhbGx5X3ZvdWNoZXJzWzBdLCBndWlkOiBcInN5bi1uZXctMVwiLCBhbHRlcl9pZDogOTk5OTk5LCBkYXk6IFwiMjAyNi0wMy0zMFwiIH0pOyBwYWdlcy5jbGVhcigpOyBzb3J0ZWQuY2xlYXIoKTsgcm93c0NhY2hlLmNsZWFyKCk7XG4gIG91dC5jaGFuZ2VkID0gYXdhaXQgbW9udGgoXCIyMDI2MDNcIik7XG4gIG91dC5vdGhlciA9IGF3YWl0IG1vbnRoKFwiMjAyNjAzXCIpLnRoZW4oKCkgPT4gY2FsbCh7IGFjdGlvbjogXCJtb250aFwiLCBjbGllbnRfaWQ6IFwiY2xpLW90aGVyXCIsIHJlZzogXCIwN1wiLCB5bTogXCIyMDI2MDNcIiB9KSk7XG4gIG91dC5ub2F1dGggPSBhd2FpdCBtb250aChcIjIwMjYwM1wiLCBcIlwiKTtcbiAgb3V0Lm5vbWVtYmVyID0gYXdhaXQgbW9udGgoXCIyMDI2MDNcIiwgXCJ0b2stb3V0c2lkZXJcIik7XG4gIG91dC53YXJtTm9LZXkgPSBhd2FpdCBjYWxsKHsgYWN0aW9uOiBcIndhcm1cIiB9LCBcInRvay1tZW1iZXJcIik7XG4gIG91dC53YXJtQ3JvbiA9IGF3YWl0IGNhbGwoeyBhY3Rpb246IFwid2FybVwiIH0sIFwiYW5vbi1rZXlcIiwgeyBcIngtY3Jvbi1rZXlcIjogXCJjcm9uLWtleVwiIH0pO1xuICAvLyB0aGUgY29uc29sZSdzIHN3aXRjaGVzOiBhIHN3aXRjaGVkLW9mZiBjbGllbnQsIGEgcGF1c2VkIGZpcm0gKHRoZSBtZW1iZXIncyByZXF1ZXN0IGFuZCB0aGUgYmFja2dyb3VuZCBydW4pXG4gIFQuY2xpZW50c1swXS5zdGF0dXMgPSBcIm9mZlwiOyBvdXQuY2xpZW50T2ZmID0gYXdhaXQgbW9udGgoXCIyMDI2MDNcIik7IGNsb2NrICs9IDIxMDAwOyBULmdzdF9jYWxjX3F1ZXVlID0gW3sgZmlybV9pZDogRklSTSwgY2xpZW50X2lkOiByb3dzLmNsaWVudCwgd2h5OiBcInRcIiwgd2FudGVkX2F0OiAwLCB0YWtlbl9hdDogbnVsbCwgcmFuX2F0OiBudWxsLCBhdHRlbXB0czogMCwgdG9vX2JpZzogZmFsc2UgfV07IG91dC5jbGllbnRPZmZXYXJtID0gYXdhaXQgY2FsbCh7IGFjdGlvbjogXCJ3YXJtXCIgfSwgXCJzZXJ2aWNlLWtleVwiKTsgVC5jbGllbnRzWzBdLnN0YXR1cyA9IFwiYWN0aXZlXCI7XG4gIFQuZmlybXNbMF0uc3RhdHVzID0gXCJwYXVzZWRcIjsgb3V0LmZpcm1QYXVzZWQgPSBhd2FpdCBtb250aChcIjIwMjYwM1wiKTsgVC5maXJtc1swXS5zdGF0dXMgPSBcImFjdGl2ZVwiO1xuICAvLyBhIGZhaWx1cmUgaW5zaWRlOiBKU09OIHdpdGggdGhlIENPUlMgaGVhZGVycywgbm90IGEgY3Jhc2hcbiAgZmFpbE9uID0gXCJ0YWxseV9jYWxjX3Jlc3VsdHNcIjsgb3V0LmZhaWx1cmUgPSBhd2FpdCBtb250aChcIjIwMjYwM1wiKTsgZmFpbE9uID0gXCJcIjtcbiAgLy8gdGhlIHF1ZXVlIChtaWdyYXRpb24gMTUzJ3MgcnVsZXMpOiBhIGNoYW5nZSB3aGlsZSBhIHJ1biBob2xkcyB0aGUgY2xpZW50IGlzIGtlcHQgZm9yIHRoZSBuZXh0IHJ1bjsgYSBydW4gdGFrZW4gYW5kXG4gIC8vIG5ldmVyIGZpbmlzaGVkIHRocmVlIHRpbWVzIGxlYXZlcyB0aGUgY2xpZW50IHRvIHRoZSBhcHA7IGF0IG1vc3QgMyBydW5zIGF0IG9uY2U7IGZpcnN0IHdhbnRlZCwgZmlyc3QgdGFrZW47IGEgZGVsYXlcbiAgY29uc3QgUSA9IChpZDogc3RyaW5nKSA9PiBULmdzdF9jYWxjX3F1ZXVlLmZpbmQoKHgpID0+IHguY2xpZW50X2lkID09PSBpZCk7XG4gIGNvbnN0IFcgPSAoaWQ6IHN0cmluZywgbzogYW55ID0ge30pID0+IFJQQy5nc3RfY2FsY193YW50KHsgcF9maXJtOiBGSVJNLCBwX2NsaWVudDogaWQsIHBfd2h5OiBcInRcIiwgLi4ubyB9KTtcbiAgVC5nc3RfY2FsY19xdWV1ZSA9IFtdOyBjbG9jayArPSA2MDAwMDA7XG4gIFcoXCJjbGktcVwiKTtcbiAgY29uc3QgdGsgPSBSUEMuZ3N0X2NhbGNfdGFrZSh7IHBfbjogMSB9KTsgY2xvY2sgKz0gMTAwMDtcbiAgb3V0LnEgPSB7IHRha2VuOiB0ay5sZW5ndGgsIHdhbnRXaGlsZVRha2VuOiBXKFwiY2xpLXFcIiksIHRha2VuQWdhaW5XaXRoaW4ybWluOiBSUEMuZ3N0X2NhbGNfdGFrZSh7IHBfbjogMSB9KS5sZW5ndGggfTtcbiAgUlBDLmdzdF9jYWxjX2RvbmUoeyBwX2Zpcm06IEZJUk0sIHBfY2xpZW50OiBcImNsaS1xXCIsIHBfbW9yZTogZmFsc2UsIHBfb2s6IHRydWUgfSk7IG91dC5xLmtlcHRBZnRlckRvbmUgPSAhIVEoXCJjbGktcVwiKTtcbiAgY2xvY2sgKz0gMjEwMDA7IFJQQy5nc3RfY2FsY190YWtlKHsgcF9uOiAxIH0pOyBSUEMuZ3N0X2NhbGNfZG9uZSh7IHBfZmlybTogRklSTSwgcF9jbGllbnQ6IFwiY2xpLXFcIiwgcF9tb3JlOiBmYWxzZSwgcF9vazogdHJ1ZSB9KTsgb3V0LnEuZ29uZVdoZW5Ob3RoaW5nTmV3ID0gIVEoXCJjbGktcVwiKTtcbiAgVC5nc3RfY2FsY19xdWV1ZSA9IFtdOyBXKFwiY2xpLWtcIik7XG4gIGZvciAobGV0IGkgPSAwOyBpIDwgMzsgaSsrKSB7IFJQQy5nc3RfY2FsY190YWtlKHsgcF9uOiAxIH0pOyBjbG9jayArPSAxMjEwMDA7IH1cbiAgb3V0LnEuYWZ0ZXJUaHJlZUtpbGxlZCA9IHsgdGFrZW46IFJQQy5nc3RfY2FsY190YWtlKHsgcF9uOiAxIH0pLmxlbmd0aCwgdG9vQmlnOiBRKFwiY2xpLWtcIikudG9vX2JpZywgd2FudDogVyhcImNsaS1rXCIpIH07XG4gIGNsb2NrICs9IDg2NDAwMDAwICsgMTAwMDsgb3V0LnEuYWZ0ZXJBRGF5ID0geyB3YW50OiBXKFwiY2xpLWtcIiksIHRvb0JpZzogUShcImNsaS1rXCIpLnRvb19iaWcgfTtcbiAgVC5nc3RfY2FsY19xdWV1ZSA9IFtdOyBbXCJjLWFcIiwgXCJjLWJcIiwgXCJjLWNcIiwgXCJjLWRcIiwgXCJjLWVcIl0uZm9yRWFjaCgoYywgaSkgPT4geyBjbG9jayArPSAxMDsgVyhjKTsgfSk7XG4gIGNvbnN0IGZpcnN0MyA9IFJQQy5nc3RfY2FsY190YWtlKHsgcF9uOiA1IH0pLm1hcCgoeDogYW55KSA9PiB4LmNsaWVudF9pZCk7XG4gIG91dC5xLmNhcCA9IHsgZmlyc3QzLCBtb3JlOiBSUEMuZ3N0X2NhbGNfdGFrZSh7IHBfbjogNSB9KS5sZW5ndGggfTtcbiAgLy8gbGluZXMgcXVldWVkIGZvciB0aGUgZHJhaW4gKGl0cyBtZXNzYWdlIDc3IHdhaXRpbmcpOiBub3QgdGFrZW4gdW50aWwgdGhlIGRyYWluIGhhcyBhcHBsaWVkIHRoZW07IGEgd2FudCBuZXZlciBwdXRzXG4gIC8vIG9mZiBvbmUgYWxyZWFkeSBkdWU7IGEgcnVuIHRha2VuIGFuZCBkZWFkICgyIG1pbnV0ZXMpIGlzIHN0YXJ0ZWQgYWdhaW4gYnkgYSBtaXNzXG4gIFQuZ3N0X2NhbGNfcXVldWUgPSBbXTsgSEVMRC5hZGQoNzcpOyBvdXQucS5oZWxkID0geyBzdGFydDogVyhcImMtbGF0ZVwiLCB7IHBfYWZ0ZXI6IDc3IH0pLCBub3c6IFJQQy5nc3RfY2FsY190YWtlKHsgcF9uOiAxIH0pLmxlbmd0aCB9O1xuICBjbG9jayArPSAzMDAwMDA7IG91dC5xLmhlbGQuc3RpbGxIZWxkID0gUlBDLmdzdF9jYWxjX3Rha2UoeyBwX246IDEgfSkubGVuZ3RoOyBIRUxELmRlbGV0ZSg3Nyk7IG91dC5xLmhlbGQuYXBwbGllZCA9IFJQQy5nc3RfY2FsY190YWtlKHsgcF9uOiAxIH0pLmxlbmd0aDtcbiAgVC5nc3RfY2FsY19xdWV1ZSA9IFtdOyBXKFwiYy1kdWVcIik7IGNvbnN0IGR1ZTAgPSBRKFwiYy1kdWVcIikud2FudGVkX2F0OyBjbG9jayArPSA1MDAwOyBXKFwiYy1kdWVcIik7IG91dC5xLmR1ZUtlcHQgPSBRKFwiYy1kdWVcIikud2FudGVkX2F0ID09PSBkdWUwO1xuICBSUEMuZ3N0X2NhbGNfdGFrZSh7IHBfbjogMSB9KTsgY2xvY2sgKz0gMTAwMDsgb3V0LnEuZGVhZCA9IHsgd2l0aGluOiBXKFwiYy1kdWVcIikgfTsgY2xvY2sgKz0gMTIxMDAwOyBvdXQucS5kZWFkLmFmdGVyID0gVyhcImMtZHVlXCIpO1xuICAvLyBhIHJ1biB3aG9zZSByZWFkaW5nIGFuZCBib29rcyB0YWtlIGxvbmdlciB0aGFuIGl0cyBidWRnZXQgKGhlcmUgMSBtcyk6IG5vdGhpbmcgc3RvcmVkLCB0aGUgY2xpZW50IHRvbyBiaWdcbiAgVC5nc3RfY2FsY19xdWV1ZSA9IFtdOyBjbG9jayArPSA2MDAwMDA7IGNvbnN0IG4wID0gVC50YWxseV9jYWxjX3Jlc3VsdHMubGVuZ3RoO1xuICBXKHJvd3MuY2xpZW50KTsgVC5jbGllbnRfYm9va19pdGVtcy5wdXNoKHsgLi4uVC5jbGllbnRfYm9va19pdGVtc1swXSwga2V5OiBcImdzdDNiXCIsIGl0ZW06IFwiLjA3fDIwOTkwMVwiLCBkYXRhOiB7IHJldjI6IHsgaWdzdDogMSB9IH0sIGRlbGV0ZWQ6IGZhbHNlIH0pOyBwYWdlcy5jbGVhcigpOyBzb3J0ZWQuY2xlYXIoKTtcbiAgY29uc3QgaDIgPSBoYW5kbGVyKHsgZW52OiAoaykgPT4gZW52W2tdLCBmZXRjaDogZmFrZSBhcyB0eXBlb2YgZmV0Y2gsIG5vdzogKCkgPT4gbmV3IERhdGUoRGF0ZS5wYXJzZShJTi50b2RheSB8fCBcIjIwMjYtMDQtMjBUMDY6MDA6MDBaXCIpKSwgbGF0ZXI6ICgpID0+IHt9LCByZWFkeTogMSB9KTtcbiAgY29uc3QgcjIgPSBhd2FpdCBoMihuZXcgUmVxdWVzdChcImh0dHBzOi8vZmFrZS5leGFtcGxlL2Z1bmN0aW9ucy92MS9nc3QtcnVuXCIsIHsgbWV0aG9kOiBcIlBPU1RcIiwgaGVhZGVyczogeyBBdXRob3JpemF0aW9uOiBcIkJlYXJlciBzZXJ2aWNlLWtleVwiLCBcIkNvbnRlbnQtVHlwZVwiOiBcImFwcGxpY2F0aW9uL2pzb25cIiB9LCBib2R5OiBKU09OLnN0cmluZ2lmeSh7IGFjdGlvbjogXCJ3YXJtXCIgfSkgfSkpO1xuICBvdXQudG9vQmlnUnVuID0geyBwcmVwUnVuOiBhd2FpdCByMi5qc29uKCkgfTsgb3V0LnRvb0JpZ1J1bi5wcmVwU3RvcmVkID0gVC5nc3RfY2FsY19wcmVwLnNvbWUoKHApID0+IHAuYm9va19pZCA9PT0gQkspOyBvdXQudG9vQmlnUnVuLmFmdGVyUHJlcCA9IHsgLi4uUShyb3dzLmNsaWVudCkgfTtcbiAgY2xvY2sgKz0gMjEwMDA7XG4gIGNvbnN0IHIyYiA9IGF3YWl0IGgyKG5ldyBSZXF1ZXN0KFwiaHR0cHM6Ly9mYWtlLmV4YW1wbGUvZnVuY3Rpb25zL3YxL2dzdC1ydW5cIiwgeyBtZXRob2Q6IFwiUE9TVFwiLCBoZWFkZXJzOiB7IEF1dGhvcml6YXRpb246IFwiQmVhcmVyIHNlcnZpY2Uta2V5XCIsIFwiQ29udGVudC1UeXBlXCI6IFwiYXBwbGljYXRpb24vanNvblwiIH0sIGJvZHk6IEpTT04uc3RyaW5naWZ5KHsgYWN0aW9uOiBcIndhcm1cIiB9KSB9KSk7XG4gIE9iamVjdC5hc3NpZ24ob3V0LnRvb0JpZ1J1biwgYXdhaXQgcjJiLmpzb24oKSk7IG91dC50b29CaWdSdW4uc3RvcmVkID0gVC50YWxseV9jYWxjX3Jlc3VsdHMubGVuZ3RoIC0gbjA7IG91dC50b29CaWdSdW4uYWZ0ZXJPbmUgPSB7IC4uLlEocm93cy5jbGllbnQpIH07XG4gIGNsb2NrICs9IDIxMDAwO1xuICBjb25zdCByMyA9IGF3YWl0IGgyKG5ldyBSZXF1ZXN0KFwiaHR0cHM6Ly9mYWtlLmV4YW1wbGUvZnVuY3Rpb25zL3YxL2dzdC1ydW5cIiwgeyBtZXRob2Q6IFwiUE9TVFwiLCBoZWFkZXJzOiB7IEF1dGhvcml6YXRpb246IFwiQmVhcmVyIHNlcnZpY2Uta2V5XCIsIFwiQ29udGVudC1UeXBlXCI6IFwiYXBwbGljYXRpb24vanNvblwiIH0sIGJvZHk6IEpTT04uc3RyaW5naWZ5KHsgYWN0aW9uOiBcIndhcm1cIiB9KSB9KSk7XG4gIG91dC50b29CaWdSdW4uc2Vjb25kID0gYXdhaXQgcjMuanNvbigpOyBvdXQudG9vQmlnUnVuLnN0b3JlZCA9IFQudGFsbHlfY2FsY19yZXN1bHRzLmxlbmd0aCAtIG4wOyBvdXQudG9vQmlnUnVuLnF1ZXVlZCA9IHsgLi4uUShyb3dzLmNsaWVudCkgfTtcbiAgb3V0LnRvb0JpZ1J1bi5iYWNrT25OZXdFbmdpbmUgPSBXKHJvd3MuY2xpZW50LCB7IHBfcmV2OiBcImFub3RoZXItZW5naW5lXCIgfSkgPT09IHRydWUgJiYgUShyb3dzLmNsaWVudCkudG9vX2JpZyA9PT0gZmFsc2U7XG4gIC8vIHR3byBydW5zIGF0IG9uY2UgaW4gb25lIGlzb2xhdGU6IGVhY2ggaGFzIGl0cyBvd24gYnVkZ2V0ICh0d28gY2xpZW50cywgYm90aCB0YWtlbiwgYm90aCBydW4pXG4gIFQuZ3N0X2NhbGNfcXVldWUgPSBbXTsgY2xvY2sgKz0gNjAwMDAwOyBULmNsaWVudHMucHVzaCh7IGlkOiBcImNsaS10d29cIiwgZmlybV9pZDogRklSTSwgZGF0YTogcm93cy5jbywgZGVsZXRlZDogZmFsc2UsIHN0YXR1czogXCJhY3RpdmVcIiB9KTtcbiAgVyhyb3dzLmNsaWVudCk7IFcoXCJjbGktdHdvXCIpO1xuICBjb25zdCBib3RoID0gYXdhaXQgUHJvbWlzZS5hbGwoWzEsIDJdLm1hcCgoKSA9PiBoKG5ldyBSZXF1ZXN0KFwiaHR0cHM6Ly9mYWtlLmV4YW1wbGUvZnVuY3Rpb25zL3YxL2dzdC1ydW5cIiwgeyBtZXRob2Q6IFwiUE9TVFwiLCBoZWFkZXJzOiB7IEF1dGhvcml6YXRpb246IFwiQmVhcmVyIHNlcnZpY2Uta2V5XCIsIFwiQ29udGVudC1UeXBlXCI6IFwiYXBwbGljYXRpb24vanNvblwiIH0sIGJvZHk6IEpTT04uc3RyaW5naWZ5KHsgYWN0aW9uOiBcIndhcm1cIiB9KSB9KSkudGhlbigocikgPT4gci5qc29uKCkpKSk7XG4gIC8vIHRoZSBlbnRyaWVzIGtlcHQgZm9yIHRoZSBib29rIChnc3RfY2FsY19wcmVwLCBtYWRlIGJ5IHRoZSB0b28tYmlnIHJ1biBhYm92ZSkgZ2l2ZSBldmVyeSBtb250aCBhcyB0aGUgYm9vaydzIG93biByb3dzIGRvXG4gIHsgY29uc3QgcHIgPSBULmdzdF9jYWxjX3ByZXAuZmluZCgocCkgPT4gcC5ib29rX2lkID09PSBCSyAmJiBwLnZlcnNpb24gPT09IFJQQy50YWxseV9jYWxjX3ZlcnNpb24oeyBwX2Jvb2s6IEJLIH0pKTtcbiAgICBvdXQucHJlcFNhbWUgPSBudWxsO1xuICAgIGlmIChwcikge1xuICAgICAgY29uc3QgZyA9IFJQQy5nc3RfY2FsY19nc3RpbnMoeyBwX2Jvb2s6IEJLLCBwX2NsaWVudDogcm93cy5jbGllbnQgfSk7XG4gICAgICBjb25zdCBhID0gYXdhaXQgbG9hZChzdmMsIHJwY0YsIEZJUk0sIHJvd3MuY2xpZW50LCBULnRhbGx5X2Jvb2tzWzBdLCByb3dzLmNvLCBbXCIyMDI1LTI2XCJdLCBnKSwgYiA9IGF3YWl0IGxvYWQoc3ZjLCBycGNGLCBGSVJNLCByb3dzLmNsaWVudCwgVC50YWxseV9ib29rc1swXSwgcm93cy5jbywgW1wiMjAyNS0yNlwiXSwgZywgSlNPTi5wYXJzZShwci52b3VjaGVycykpO1xuICAgICAgY29uc3Qgc2EgPSBzdGVwKGEsIFwiMDdcIiwge30sIHsgbWF4OiAxMiwgcmVhZHk6IDFlOSwgdG90YWw6IDFlOSB9KSwgc2IgPSBzdGVwKGIsIFwiMDdcIiwge30sIHsgbWF4OiAxMiwgcmVhZHk6IDFlOSwgdG90YWw6IDFlOSB9KTtcbiAgICAgIG91dC5wcmVwU2FtZSA9IHsgbjogc2EubW9udGhzLmxlbmd0aCwgbm9Sb3dzOiAhYi5oZWFkcy5sZW5ndGggJiYgIWIubGluZXMubGVuZ3RoLCBzYW1lOiBKU09OLnN0cmluZ2lmeShzYS5tb250aHMpID09PSBKU09OLnN0cmluZ2lmeShzYi5tb250aHMpICYmIEpTT04uc3RyaW5naWZ5KHNhLmFsbCkgPT09IEpTT04uc3RyaW5naWZ5KHNiLmFsbCksIGZwOiBKU09OLnN0cmluZ2lmeShzYS5mcCkgPT09IEpTT04uc3RyaW5naWZ5KHNiLmZwKSB9O1xuICAgIH0gfVxuICBvdXQudHdvQXRPbmNlID0gYm90aC5tYXAoKHg6IGFueSkgPT4gKHsgb2s6IHgub2ssIGNsaWVudDogeC5jbGllbnQsIGJpZzogISF4LmJpZywgc3BlbnRNczogeC5zcGVudE1zIH0pKTtcbn1cbmF3YWl0IERlbm8ud3JpdGVUZXh0RmlsZShvdXRGaWxlLCBKU09OLnN0cmluZ2lmeShvdXQpKTtcbiJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiQUFBQSwwSEFBMEg7QUFDMUgsb0hBQW9IO0FBQ3BILCtHQUErRztBQUMvRyxvSEFBb0g7QUFDcEgsU0FBUyxPQUFPLFFBQVEsK0JBQStCO0FBQ3ZELFNBQVMsSUFBSSxRQUFRLDRCQUE0QjtBQUNqRCw4QkFBOEI7QUFDOUIsU0FBUyxJQUFJLFFBQVEsOEJBQThCO0FBRW5ELE1BQU0sQ0FBQyxRQUFRLFFBQVEsR0FBRyxLQUFLLElBQUk7QUFDbkMsTUFBTSxLQUFLLEtBQUssS0FBSyxDQUFDLE1BQU0sS0FBSyxZQUFZLENBQUM7QUFDOUMsTUFBTSxPQUFPLEdBQUcsSUFBSSxFQUFFLE1BQU0sR0FBRyxHQUFHLElBQUksTUFBTSxPQUFPLEdBQUcsSUFBSSxFQUFFLFFBQVE7QUFDcEUsTUFBTSxPQUFPLHdDQUF3QyxXQUFXO0FBQ2hFLE1BQU0sS0FBSyxLQUFLLElBQUksQ0FBQyxPQUFPO0FBQzVCLE1BQU0sSUFBMkI7RUFDL0IsU0FBUztJQUFDO01BQUUsU0FBUztNQUFNLFNBQVM7TUFBTSxNQUFNO01BQVUsUUFBUTtJQUFLO0dBQUU7RUFDekUsU0FBUztJQUFDO01BQUUsSUFBSSxLQUFLLE1BQU07TUFBRSxTQUFTO01BQU0sTUFBTSxLQUFLLEVBQUU7TUFBRSxTQUFTO01BQU8sUUFBUTtJQUFTO0lBQUc7TUFBRSxJQUFJO01BQWEsU0FBUztNQUFPLE1BQU07UUFBRSxNQUFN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QU0sRUFBRSxPQUFPLEtBQUssRUFBRSxNQUFNLEdBQUcsS0FBSyxFQUFFLFdBQVcsQ0FBQyxNQUFNLENBQUMsQ0FBQyxJQUFNLEVBQUUsT0FBTyxLQUFLLEVBQUUsTUFBTTtJQUN2SCxNQUFNLFFBQVEsTUFBTSxJQUFJLENBQUMsSUFBSSxJQUFJLEdBQUcsR0FBRyxDQUFDLENBQUMsSUFBTSxFQUFFLE1BQU0sRUFBRSxNQUFNLENBQUMsR0FBRyxHQUFHLENBQUMsQ0FBQyxJQUFNLEVBQUUsTUFBTSxHQUFHLE1BQU0sQ0FBQyxDQUFDLElBQU0sS0FBSyxRQUFRLElBQUksSUFBSSxLQUFLLElBQUksSUFBSSxNQUFNLEdBQUcsQ0FBQyxDQUFDLEdBQUcsSUFBTTtRQUFDO1FBQUc7T0FBRTtJQUNuSyxNQUFNLElBQUksSUFBSSxPQUFzQixJQUFJLElBQUk7SUFDNUMsR0FBRyxLQUFLLEdBQUcsSUFBSSxDQUFDLENBQUMsR0FBRyxJQUFNLEVBQUUsRUFBRSxHQUFHLEVBQUUsRUFBRSxFQUFFLE9BQU8sQ0FBQyxDQUFDO01BQVEsQ0FBQyxFQUFFLEdBQUcsQ0FBQyxFQUFFLElBQUksS0FBSyxFQUFFLEdBQUcsQ0FBQyxFQUFFLElBQUksRUFBRSxFQUFFLEVBQUUsR0FBRyxDQUFDLEVBQUUsSUFBSSxDQUFDLEVBQUcsSUFBSSxDQUFDO1FBQUMsR0FBRyxHQUFHLENBQUMsRUFBRSxNQUFNO1FBQUcsRUFBRSxNQUFNO1FBQUUsRUFBRSxHQUFHLElBQUk7UUFBTSxFQUFFLElBQUksSUFBSTtPQUFLO0lBQUc7SUFDN0ssR0FBRyxLQUFLLEdBQUcsSUFBSSxDQUFDLENBQUMsR0FBRyxJQUFNLEVBQUUsRUFBRSxHQUFHLEVBQUUsRUFBRSxFQUFFLE9BQU8sQ0FBQyxDQUFDO01BQVEsQ0FBQyxFQUFFLEdBQUcsQ0FBQyxFQUFFLElBQUksS0FBSyxFQUFFLEdBQUcsQ0FBQyxFQUFFLElBQUksRUFBRSxFQUFFLEVBQUUsR0FBRyxDQUFDLEVBQUUsSUFBSSxDQUFDLEVBQUcsSUFBSSxDQUFDO1FBQUMsR0FBRyxHQUFHLENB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
// denoCacheMetadata=11064849699832710945,150783314454833155