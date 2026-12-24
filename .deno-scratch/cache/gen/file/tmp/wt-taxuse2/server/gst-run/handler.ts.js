// gst-run (next-cloud-gst, 09-Nov-2026): a client's GSTR-3B month by month, worked out in the cloud by the browser's own
// engine (server/_shared/gst3b.js through engine.js) and kept, so a page can read it instead of working it out on a large
// book. index.ts serves it; tests/run_gst_cloud_deno.ts gives it a fake Supabase.
// Review of 18ad47515: no request works out more than a month or two (about 1 s of CPU; an edge function has about 2 s).
//   POST {action: "month", client_id, reg: "07", ym: "202510"} from a signed-in member of the client's firm (any role):
//     the month kept, when it is current (the same as gst_calc_cached gives the page); else nothing is worked out here:
//     the client is queued (gst_calc_want) and a background run started, and the reply says pending. The page never
//     waits on it: on a miss it works the month out itself, as today.
//   POST {action: "warm"} from the service role or the database's timer (x-cron-key, gst_cron_ok; migration 153's pg_cron
//     job every minute): one queued client (gst_calc_take), its books newest first (each for the months gst_calc_book
//     gives it), the first registration with months not kept: at most 2 months, each from the credit the month before
//     carried (kept), within the run's own work budget (reading the answers and making the books over 1.1 s, or a month
//     that would end past 1.5 s: nothing stored, the client marked too big and left to the app). Kept in
//     tally_calc_results (migration 151) kind "gst-3b", args "<reg>|<ym>" (and "<reg>|all": the engine's months of the
//     book), with the version (gst_calc_version), the engine and the fingerprint of the inputs (result.fp). More to do:
//     the client waits its 20 seconds; the timer or a member's miss starts the next run (a run never starts another). A
//     run that fails counts as an attempt; after 3 the client is too big (gst_calc_take); so is one whose runs passed
//     their budget twice. At most 3 runs at once (gst_calc_take).
//   A large book (next-gst-big, 11-Nov-2026: 40,000 entries took 1.3-1.7 s to read and make, so every run was too big):
//     a run over budget on the book's own rows keeps the entries it made of them (gst_calc_prep_put, migration 162, on
//     the book's tally_calc_version and the engine) and stops there (more to do, not too big); the next runs read those
//     (gst_calc_prep_get) instead of the rows, and take the fingerprint from a month kept on the same version, so a month
//     fits. Too big as before only when a run is over budget even so. Without migration 162 nothing is kept: as before.
//   next-gst-share (part A, SHADOW: nothing reads what these keep; the page and the 3B above are as they were):
//   POST {action: "share_sweep", book_id, limit?} from the service role or the timer's key: each entry's GST share kept
//     (gst_share, migration 164), a batch a run. When the book's context (its ledger list, groups, GSTINs and places of
//     supply typed: gst_share_ctx_version) moved, or the engine changed, the run makes the context from the whole book
//     (as "warm" reads it: the entries kept by gst_calc_prep when current, else the rows) and keeps it
//     (gst_share_ctx_put: the entries on the ledgers whose part changed are due again) and stops there. Otherwise it
//     takes the due entries (gst_share_pick: days written since (tally_calc_dirty), entries altered, deleted, cancelled,
//     new or gone; at most
//     o.limit, 3000), reads them (gst_share_rows), works out their shares (engine.js shares, entryShares of gst3b.js) and
//     writes them (gst_share_put: the months touched summed again under the book's lock). An entry on a ledger the
//     context has not got: nothing kept, the context is made again on the next run. -> {ok, ctx | entries, more}
//   POST {action: "share_parity", book_id, ym?, reg?}: the month (none: every month the book has sums for, each
//     registration and all; the timer's nightly run) by today's engine on the whole book against the sums
//     (gst_month_get), every figure to the paisa, kept in calc_parity (gst_parity_put); a context that differs from the
//     one kept with the same version (a guess that moved with the entries) marks its entries due. -> {ok, same, checked}
//   next-gst-share (part B, SHADOW, migration 171): the sweep keeps each entry's document (2B matching) and bill-wise
//     allocations (rule 37) beside its shares (gst_share_put_itc, one transaction with gst_share_put; without 171: only
//     the shares, as before, and the reply says itc false); a book not swept with 171 there yet has every entry made due
//     once first (gst_itc_mark: either deploy order works). share_parity, for a registration's month (one a run, within
//     its time; the night's runs go month by month from what the runs before kept), also works out
//     3B tables 4, 5 and 6 by today's engine on what the cloud keeps (engine.js itcMonths: the month sums, the documents
//     and allocations, the suppliers' movement, the 2Bs and decisions in the client's work, gst-2b-match's run, and the
//     credit the month before carried, kept in order in gst_itc_month on the version: gst_itc_inputs) against today's
//     engine on the whole book (engineItc), every box to the paisa, kept in calc_parity as calc 'gst-itc'
//     (gst_itc_parity_put). The outward side's month-level parts of 3.1 (advances, GSTR-1 amendments, the customers'
//     IMS) are not kept by entry yet: for table 6 they are taken from today's engine (notes.out says so).
//   POST {action: "share_engine"} from the service role or the timer's key (migration 170's job, every 10 minutes): only
//     writes the engine this function runs (gst_share_engine_put; every share_* call writes it too), so the books whose
//     context another engine made are due (gst_share_books_due) soon after a deploy. -> {ok, moved, engine, rev}
//   Both: one run a book at a time (gst_share_lease; a book busy is skipped: {busy: true}); the firm's switches as
//     above; within the run's own time (deps.total, 1500 ms): a rebuild of the context that cannot finish backs off
//     (gst_share_backoff: 10 minutes, doubling to a day), a parity that cannot is kept as not checked (ok null,
//     notes.skipped). An entry whose share fails is kept as an error (calc_seen) and the batch goes on.
//   A paused firm or a switched-off client (the console's switches) is refused, by both.
//   Any failure: JSON {ok: false, error} with the CORS headers.
import { corsFor } from "../_shared/cors.ts";
import { firmGate, viaRest } from "../_shared/firmgate.ts";
// @ts-ignore plain JavaScript, shared with the Node test
import { step, ENGINE, REV, contextOf, ctxOf, ctxDiff, shares, engineMonth, cloudSums, compare, itcMonths, engineItc, itcCompare } from "./engine.js";
import { load, pickBook, fyOf, unpack } from "./data.ts";
import { useTaxRates } from "../_shared/taxrates.js"; // next-tax-use2: the live tax rules, read once a run
const enc = encodeURIComponent;
const YM = /^20\d{2}(0[1-9]|1[0-2])$/, REG = /^\d{2}$/;
const istYm = (d)=>new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 7).replace("-", "");
const nextYm = (ym)=>{
  const y = +ym.slice(0, 4), m = +ym.slice(4, 6);
  return m === 12 ? y + 1 + "01" : y + String(m + 1).padStart(2, "0");
};
const fysOf = (from, to)=>{
  const out = [];
  let y = +fyOf(from).slice(0, 4);
  const e = +fyOf(to).slice(0, 4);
  while(y <= e){
    out.push(y + "-" + String((y + 1) % 100).padStart(2, "0"));
    y++;
  }
  return out;
};
export function handler(deps) {
  const env = deps.env, doFetch = deps.fetch, now = deps.now || (()=>new Date()), later = deps.later || ((p)=>{
    p.catch(()=>{});
  });
  const URL_ = String(env("SUPABASE_URL") || "").replace(/\/+$/, ""), SERVICE = String(env("SUPABASE_SERVICE_ROLE_KEY") || ""), ANON = String(env("SUPABASE_ANON_KEY") || "");
  // everything a request uses, made for each request
  const per = ()=>{
    // the request's own work on the answers (their text and JSON read, the rows unpacked): the run's budget counts it,
    // never the wait for the database's answer to begin. One counter per request (two requests in one isolate never share it)
    let spent = 0;
    const rest = async (path, token = SERVICE, init = {})=>{
      const r = await doFetch(URL_ + path, {
        ...init,
        headers: {
          apikey: token === SERVICE ? SERVICE : ANON,
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
          ...init.headers || {}
        }
      });
      const p0 = Date.now();
      const t = await r.text();
      let j = null;
      try {
        j = t ? JSON.parse(t) : null;
      } catch  {
        j = t;
      }
      spent += Date.now() - p0;
      if (!r.ok) throw Object.assign(new Error(j && (j.message || j.error) || "HTTP " + r.status), {
        status: r.status
      });
      return j;
    };
    const rpc = (fn, args)=>rest("/rest/v1/rpc/" + fn, SERVICE, {
        method: "POST",
        body: JSON.stringify(args)
      });
    // the next background run, not waited on (EdgeRuntime.waitUntil in index.ts keeps it going)
    const kick = ()=>later(doFetch(URL_ + "/functions/v1/gst-run", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + SERVICE,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          action: "warm"
        })
      }));
    const keptOf = async (book, reg, version)=>{
      const rows = await rest("/rest/v1/tally_calc_results?select=args,version,result&book_id=eq." + enc(book) + "&kind=eq.gst-3b&args=like." + enc(reg + "|*"));
      const k = {};
      (rows || []).forEach((r)=>{
        if (r.version === version && r.result && r.result.engine === ENGINE) k[String(r.args).slice(3)] = r.result;
      });
      return k;
    };
    // the client's books, newest first, each with the months gst_calc_book gives it up to this month (one call:
    // gst_calc_book_months, migration 153)
    const booksOf = async (firm, client, ym)=>{
      const bm = await rpc("gst_calc_book_months", {
        p_firm: firm,
        p_client: client,
        p_to: ym
      }) || [];
      if (!bm.length) return [];
      const bs = await rest("/rest/v1/tally_books?select=book_id,firm_id,client_id,company,from_date,open_as_on,ledgers_at&book_id=in.(" + bm.map((x)=>enc(String(x.book_id))).join(",") + ")") || [];
      return bm.map((x)=>({
          book: bs.find((b)=>b.book_id === x.book_id),
          months: (x.months || []).map(String).sort()
        })).filter((x)=>x.book && x.months.length).sort((p, q)=>q.months[0].localeCompare(p.months[0]));
    };
    // one background run: one client; its first book (newest first) and registration with months not kept, a month or two
    async function warm() {
      spent = 0;
      await useTaxRates((p)=>rest(p));
      const job = (await rpc("gst_calc_take", {
        p_n: 1
      }) || [])[0];
      if (!job) return {
        ok: true,
        idle: true
      };
      const firm = String(job.firm_id), client = String(job.client_id);
      let more = false, okRun = false, big = false;
      try {
        const gate = await firmGate(viaRest(rest, SERVICE), firm, client);
        if (gate) {
          okRun = true;
          return {
            ok: false,
            kind: "gate",
            reason: gate.reason,
            error: gate.error,
            client
          };
        }
        const cl = (await rest("/rest/v1/clients?select=id,data,deleted&firm_id=eq." + enc(firm) + "&id=eq." + enc(client)) || [])[0];
        if (!cl || cl.deleted) {
          okRun = true;
          return {
            ok: true,
            client,
            gone: true
          };
        }
        const ym = istYm(now()), list = await booksOf(firm, client, ym);
        for(let bi = 0; bi < list.length; bi++){
          const { book, months: covers } = list[bi];
          const version = String(await rpc("gst_calc_version", {
            p_book: book.book_id,
            p_client: client
          }) || "");
          const gstins = await rpc("gst_calc_gstins", {
            p_book: book.book_id,
            p_client: client
          }) || [];
          const regs = Array.from(new Set(gstins.map((g)=>g.slice(0, 2)))).sort();
          // what is kept for the book, and its months as the engine has them (args "<reg>|all"), on this version
          const kept = {};
          for (const reg of regs)kept[reg] = await keptOf(book.book_id, reg, version);
          const left = (reg)=>{
            const all = kept[reg].all ? kept[reg].all.months : null;
            return all ? covers.filter((m)=>all.includes(m) && !kept[reg][m]) : covers.filter((m)=>!kept[reg][m]);
          };
          const reg = regs.find((r)=>left(r).length);
          if (!reg) continue;
          // a large book's entries as an earlier run made them (gst_calc_prep, migration 162), when kept on the book's
          // version (tally_calc_version) and this engine: the book's rows are then not read again
          const bver = String(await rpc("tally_calc_version", {
            p_book: book.book_id
          }).catch(()=>"") || "");
          const prep = bver ? await rpc("gst_calc_prep_get", {
            p_book: book.book_id,
            p_version: bver,
            p_engine: ENGINE
          }).catch(()=>null) : null;
          const rows = await load((p)=>rest(p), rpc, firm, client, book, cl.data || {}, fysOf(covers[0], covers[covers.length - 1]), gstins, Array.isArray(prep) ? prep : undefined);
          spent += rows.unpackMs || 0;
          const t0 = Date.now();
          const months = Object.assign({}, kept[reg]);
          delete months.all;
          // the fingerprint of the inputs, as a month kept on this version and engine has it (the same inputs: the version
          // counts every one of them), so it is not made again; the first run of a version makes it
          const fpKept = regs.map((x)=>Object.keys(kept[x]).filter((m)=>m !== "all").map((m)=>kept[x][m].fp).find(Boolean)).find(Boolean);
          const r = step(rows, reg, months, {
            max: deps.max || 2,
            spent,
            ready: deps.ready,
            total: deps.total,
            only: covers,
            keep: !!bver,
            fp: fpKept ? Object.assign({}, fpKept, {
              run: ""
            }) : undefined
          });
          const fromPrep = rows.fromPrep;
          rows.heads = rows.lines = rows.bills = [];
          rows.made = null;
          if (r.big) {
            // over budget on the book's own rows: the entries made of them kept for the next run (no month worked out
            // here, the client not marked too big); over budget from those too, or nothing kept: too big, as before
            if (r.made && !fromPrep) {
              const put = await rpc("gst_calc_prep_put", {
                p_book: book.book_id,
                p_version: bver,
                p_engine: ENGINE,
                p_vouchers: r.made
              }).catch(()=>false);
              r.made = undefined;
              if (put === true) {
                more = true;
                okRun = true;
                return {
                  ok: true,
                  client,
                  reg,
                  book: book.book_id,
                  prep: true,
                  more: true,
                  spentMs: spent,
                  readyMs: r.atReady,
                  booksMs: r.booksMs
                };
              }
            }
            big = true;
            okRun = true;
            return {
              ok: true,
              client,
              reg,
              book: book.book_id,
              big: true,
              fromPrep,
              spentMs: spent,
              readyMs: r.atReady
            };
          }
          const per = Math.max(1, Math.round((Date.now() - t0) / Math.max(1, r.months.length)));
          const put = r.months.map((d)=>({
              book_id: book.book_id,
              firm_id: firm,
              kind: "gst-3b",
              args: reg + "|" + d.ym,
              version,
              result: d.result,
              ms: per,
              at: new Date().toISOString()
            }));
          put.push({
            book_id: book.book_id,
            firm_id: firm,
            kind: "gst-3b",
            args: reg + "|all",
            version,
            result: {
              months: r.all,
              engine: ENGINE
            },
            ms: 0,
            at: new Date().toISOString()
          });
          await rest("/rest/v1/tally_calc_results?on_conflict=book_id,kind,args", SERVICE, {
            method: "POST",
            headers: {
              Prefer: "resolution=merge-duplicates,return=minimal"
            },
            body: JSON.stringify(put)
          });
          // more: this registration, another of this book, or an older book (looked at by the next run)
          more = r.more || regs.some((x)=>x !== reg && left(x).length) || bi < list.length - 1;
          okRun = true;
          return {
            ok: true,
            client,
            reg,
            book: book.book_id,
            version,
            months: r.months.map((d)=>d.ym),
            ms: Date.now() - t0,
            spentMs: spent,
            booksMs: r.booksMs,
            readyMs: r.atReady,
            fromPrep,
            more
          };
        }
        okRun = true;
        return {
          ok: true,
          client,
          more: false
        };
      } finally{
        // no next run started from here: the timer (every minute) and the members' misses take the client again
        await rpc("gst_calc_done", {
          p_firm: firm,
          p_client: client,
          p_more: more,
          p_ok: okRun,
          p_big: big,
          p_rev: REV
        }).catch(()=>null);
      }
    }
    // next-gst-share: the book, its client's record and the whole book's rows as "warm" reads them (no 2B: the shares
    // read none), with the entries gst_calc_prep keeps when current
    // (part B's parity: with the 2B matching gst-2b-match kept for the client's GSTINs and the years asked, fys)
    const wholeBook = async (book, fys)=>{
      const firm = String(book.firm_id), client = String(book.client_id);
      const cl = (await rest("/rest/v1/clients?select=id,data,deleted&firm_id=eq." + enc(firm) + "&id=eq." + enc(client)) || [])[0];
      const bver = String(await rpc("tally_calc_version", {
        p_book: book.book_id
      }).catch(()=>"") || "");
      const prep = bver ? await rpc("gst_calc_prep_get", {
        p_book: book.book_id,
        p_version: bver,
        p_engine: ENGINE
      }).catch(()=>null) : null;
      const gstins = fys && fys.length ? await rpc("gst_calc_gstins", {
        p_book: book.book_id,
        p_client: client
      }).catch(()=>[]) || [] : [];
      const rows = await load((p)=>rest(p), rpc, firm, client, book, cl && cl.data || {}, fys || [], gstins, Array.isArray(prep) ? prep : undefined);
      return {
        rows,
        cl
      };
    };
    const bookOf = async (id)=>(await rest("/rest/v1/tally_books?select=book_id,firm_id,client_id,company,from_date,open_as_on,ledgers_at&book_id=eq." + enc(id)) || [])[0] || null;
    // the run's own time (reading answers and the work here; never the wait for the database): over SHARE_BUDGET a
    // context rebuild or a parity stops, says so and backs off (gst_share_backoff) instead of trying again every minute
    const SHARE_BUDGET = deps.total || 1500;
    // part B's share of a parity run: months a run (1) and the documents a run reads at most (30,000: about 1.4 s of the
    // database and 6 MB, migration 171's test)
    const ITC_MAX = deps.itcMax || 1, ITC_DOCS = deps.itcDocs || 30000;
    // one run a book at a time (gst_share_lease): the lease is let go at the end, or runs out
    async function underLease(id, fn) {
      const run = crypto.randomUUID();
      if (await rpc("gst_share_lease", {
        p_book: id,
        p_run: run,
        p_secs: 120
      }) !== true) return {
        ok: true,
        busy: true
      };
      try {
        return await fn(run);
      } finally{
        await rpc("gst_share_unlease", {
          p_book: id,
          p_run: run
        }).catch(()=>null);
      }
    }
    async function shareSweep(id, limit, run) {
      spent = 0;
      await useTaxRates((p)=>rest(p));
      const book = await bookOf(id);
      if (!book || !book.client_id) return {
        ok: false,
        error: "no such book"
      };
      const gate = await firmGate(viaRest(rest, SERVICE), String(book.firm_id), String(book.client_id));
      if (gate) return {
        ok: false,
        kind: "gate",
        reason: gate.reason,
        error: gate.error
      };
      const stamp = String(await rpc("gst_share_ctx_version", {
        p_book: book.book_id
      }) || "");
      const kept = await rpc("gst_share_ctx_get", {
        p_book: book.book_id
      }) || null;
      if (!kept || !kept.ctx || kept.stamp !== stamp || kept.engine !== ENGINE) {
        if (kept && kept.backoff) return {
          ok: true,
          book: book.book_id,
          ctx: true,
          backoff: kept.backoff,
          more: false
        };
        // the context made from the whole book, and the entries it moves due; a book too big to read and make within the
        // run's time: nothing kept, backed off
        const t0 = Date.now();
        let ctx;
        try {
          const { rows } = await wholeBook(book);
          if (spent > SHARE_BUDGET * 0.7) {
            const until = await rpc("gst_share_backoff", {
              p_book: book.book_id,
              p_what: "ctx",
              p_why: "reading the book took " + spent + " ms of the run's " + SHARE_BUDGET
            });
            return {
              ok: true,
              book: book.book_id,
              ctx: true,
              big: true,
              backoff: until,
              spentMs: spent,
              more: false
            };
          }
          ctx = contextOf(rows);
          rows.heads = rows.lines = rows.bills = [];
          rows.made = null;
        } catch (e) {
          const until = await rpc("gst_share_backoff", {
            p_book: book.book_id,
            p_what: "ctx",
            p_why: String(e?.message || e).slice(0, 300)
          }).catch(()=>null);
          return {
            ok: false,
            book: book.book_id,
            ctx: true,
            error: String(e?.message || e).slice(0, 300),
            backoff: until
          };
        }
        const d = kept && kept.ctx && kept.engine === ENGINE ? ctxDiff(kept.ctx, ctx) : {
          all: true,
          ledgers: [],
          guids: []
        };
        const put = await rpc("gst_share_ctx_put", {
          p_book: book.book_id,
          p_run: run,
          p_stamp: stamp,
          p_engine: ENGINE,
          p_ctx: ctx,
          p_ledgers: d.ledgers,
          p_guids: d.guids,
          p_all: d.all
        });
        if (put && put.ok) await rpc("gst_share_backoff_clear", {
          p_book: book.book_id,
          p_what: "ctx"
        }).catch(()=>null);
        return {
          ok: !!(put && put.ok),
          error: put && put.error,
          book: book.book_id,
          ctx: true,
          all: d.all,
          ledgers: d.ledgers.length,
          guids: d.guids.length,
          due: put && put.due,
          ms: Date.now() - t0,
          spentMs: spent,
          more: true
        };
      }
      // part B (review of 8ba35788d, M4): a book not yet swept with migration 171 there (gst-run deployed first, or the
      // schema cache did not know 171): every entry made due once (gst_itc_mark), so their documents are kept. Without 171
      // (not found): as before
      const marked = await rpc("gst_itc_book", {
        p_book: book.book_id
      }).catch((e)=>{
        if (e && e.status === 404) return null;
        throw e;
      });
      if (marked === false) {
        const mk = await rpc("gst_itc_mark", {
          p_book: book.book_id,
          p_run: run
        });
        return {
          ok: !!(mk && mk.ok),
          error: mk && mk.error,
          book: book.book_id,
          itcMark: true,
          due: mk && mk.due,
          spentMs: spent,
          more: true
        };
      }
      const pick = await rpc("gst_share_pick", {
        p_book: book.book_id,
        p_limit: limit
      });
      if (!pick || !pick.ok) return {
        ok: false,
        error: pick && pick.error || "the pick failed"
      };
      const guids = pick.guids || [];
      if (!guids.length) return {
        ok: true,
        book: book.book_id,
        entries: 0,
        more: false
      };
      // the client's record, as the engine's month has it (CO())
      const cl = (await rest("/rest/v1/clients?select=id,data&firm_id=eq." + enc(String(book.firm_id)) + "&id=eq." + enc(String(book.client_id))) || [])[0];
      const packed = await rpc("gst_share_rows", {
        p_book: book.book_id,
        p_guids: guids
      });
      const t0 = Date.now(), { heads, lines, bills } = unpack(packed);
      const r = shares({
        client: String(book.client_id),
        co: cl && cl.data || {},
        heads,
        lines,
        bills
      }, kept.ctx);
      // what is kept as seen: the copy at the pick (an entry changed since is picked again); gone from the copy: forgotten
      const seen = Array.isArray(pick.seen) ? pick.seen : [];
      if (r.unknown.length || (r.isdNew || []).length) {
        // a ledger the context has not got, or a supplier Tally types ISD that it does not list (review of ee1fe32c5; a
        // type gone is migration 180's version): the context made again first (nothing kept of this batch)
        await rpc("gst_share_ctx_put", {
          p_book: book.book_id,
          p_run: run,
          p_stamp: "stale:" + stamp,
          p_engine: ENGINE,
          p_ctx: kept.ctx,
          p_ledgers: [],
          p_guids: [],
          p_all: false
        });
        return {
          ok: true,
          book: book.book_id,
          entries: 0,
          unknown: r.unknown.slice(0, 20),
          isdNew: (r.isdNew || []).slice(0, 20),
          more: true
        };
      }
      const ms = Date.now() - t0;
      // part B: the entries' documents and allocations in the same transaction (migration 171); without it the shares alone
      const args = {
        p_book: book.book_id,
        p_run: run,
        p_at: pick.at,
        p_shares: r.shares,
        p_seen: seen,
        p_errors: r.errors
      };
      let itc = true;
      let put = await rpc("gst_share_put_itc", Object.assign({
        p_docs: r.docs
      }, args)).catch((e)=>{
        if (e && e.status === 404) {
          itc = false;
          return null;
        }
        throw e;
      });
      if (!itc) {
        put = await rpc("gst_share_put", args);
        // the book marked, yet the put with documents not found (a schema cache that did not know 171 yet): the mark taken
        // away, so the next run makes every entry due again once the put is found
        if (marked === true) await rpc("gst_itc_unmark", {
          p_book: book.book_id
        }).catch(()=>null);
      }
      return {
        ok: !!(put && put.ok),
        error: put && put.error,
        book: book.book_id,
        entries: seen.length,
        shares: r.shares.length,
        docs: itc ? r.docs.length : 0,
        itc,
        errors: r.errors.length,
        months: put && put.months,
        ms,
        spentMs: spent,
        more: !!pick.more
      };
    }
    // ym "" (the timer's nightly run): every month the book has sums for, each registration and all, as far as the run's
    // time goes (the months left said in the last row's notes)
    async function shareParity(id, ym, reg, run) {
      spent = 0;
      await useTaxRates((p)=>rest(p));
      const book = await bookOf(id);
      if (!book || !book.client_id) return {
        ok: false,
        error: "no such book"
      };
      const gate = await firmGate(viaRest(rest, SERVICE), String(book.firm_id), String(book.client_id));
      if (gate) return {
        ok: false,
        kind: "gate",
        reason: gate.reason,
        error: gate.error
      };
      let asks = [
        [
          ym,
          reg
        ]
      ];
      // part B (migration 171): the registrations' months whose tables 4, 5 and 6 are to be checked (the month asked; the
      // night's run: those this engine has not checked in the last 20 hours), and the book's years for their 2B matching
      let itcWant = ym && reg ? [
        [
          ym,
          reg
        ]
      ] : [], fys = [];
      const fyOfYm = (m)=>{
        const y = +m.slice(0, 4), mo = +m.slice(4, 6), s0 = mo >= 4 ? y : y - 1;
        return s0 + "-" + String((s0 + 1) % 100).padStart(2, "0");
      };
      const since = new Date(Date.now() - 20 * 3600 * 1000).toISOString();
      const checked = async (calc)=>new Set((await rest("/rest/v1/calc_parity?select=ym,reg&calc=eq." + calc + "&book_id=eq." + enc(book.book_id) + "&engine=eq." + enc(ENGINE) + "&ok=not.is.null&at=gte." + enc(since)) || []).map((d)=>String(d.ym) + "|" + String(d.reg || "")));
      if (!ym) {
        const ms = await rest("/rest/v1/gst_month?select=ym,reg&book_id=eq." + enc(book.book_id) + "&order=ym") || [];
        const yms = Array.from(new Set(ms.map((m)=>String(m.ym)))).sort(), regs = Array.from(new Set(ms.map((m)=>String(m.reg)).filter(Boolean))).sort();
        asks = yms.flatMap((m)=>[
            [
              m,
              ""
            ]
          ].concat(regs.map((g)=>[
              m,
              g
            ])));
        // the night's later runs go on where the last one stopped: a month and registration this engine checked in the
        // last 20 hours (ok true or false, not a skip) is not checked again (12-Nov-2026: one run's 1.5 s covers a few months)
        const seen = await checked("gst-share");
        asks = asks.filter(([m, g])=>!seen.has(m + "|" + g));
        const seenItc = await checked("gst-itc").catch(()=>new Set());
        itcWant = yms.flatMap((m)=>regs.map((g)=>[
              m,
              g
            ])).filter(([m, g])=>!seenItc.has(m + "|" + g));
        fys = Array.from(new Set(yms.map(fyOfYm))).sort();
      } else fys = [
        fyOfYm(ym)
      ];
      const skip = async (why, left)=>{
        for (const [m, g] of left.slice(0, 1))await rpc("gst_parity_put", {
          p_book: book.book_id,
          p_ym: m,
          p_reg: g,
          p_engine: ENGINE,
          p_ok: null,
          p_max: 0,
          p_diffs: [],
          p_notes: {
            skipped: why,
            left: left.length,
            spentMs: spent
          }
        });
        return {
          ok: true,
          book: book.book_id,
          skipped: why,
          left: left.length
        };
      };
      const itcOn = itcWant.length > 0 && await rpc("gst_itc_ready", {}).catch(()=>false) === true;
      if (!asks.length && !itcOn) return {
        ok: true,
        book: book.book_id,
        checked: 0
      };
      const { rows } = await wholeBook(book, itcOn ? fys : undefined);
      const itcSkip = async (m, g, why, extra)=>{
        await rpc("gst_itc_parity_put", {
          p_book: book.book_id,
          p_ym: m,
          p_reg: g,
          p_engine: ENGINE,
          p_ok: null,
          p_max: 0,
          p_diffs: [],
          p_notes: Object.assign({
            skipped: why,
            left: itcWant.length,
            spentMs: spent
          }, extra || {})
        }).catch(()=>null);
        return {
          checked: 0,
          skipped: why
        };
      };
      if (spent > SHARE_BUDGET * 0.7) {
        const why = "reading the book took " + spent + " ms of the run's " + SHARE_BUDGET;
        if (itcOn) await itcSkip(itcWant[0][0], itcWant[0][1], why);
        return asks.length ? await skip(why, asks) : {
          ok: true,
          book: book.book_id,
          skipped: why,
          checked: 0
        };
      }
      const t0 = Date.now(), used = ()=>spent + Date.now() - t0;
      let b = null, done = 0, same = 0, first = null;
      const kept = await rpc("gst_share_ctx_get", {
        p_book: book.book_id
      }) || null;
      for(let k = 0; k < asks.length; k++){
        if (k && used() > SHARE_BUDGET) return Object.assign(await skip("over the run's time after " + done + " checks", asks.slice(k)), {
          checked: done,
          same
        });
        const [m, g] = asks[k], e = engineMonth(rows, m, g, b ? {
          books: b
        } : undefined);
        b = e.books;
        const month = await rpc("gst_month_get", {
          p_book: book.book_id,
          p_ym: m
        }) || [];
        const c = compare(e.sums, cloudSums(month, g)), head = month.find((x)=>x.sec === "*");
        const notes = {
          status: head ? head.status : "none",
          market: e.market,
          ms: used()
        };
        await rpc("gst_parity_put", {
          p_book: book.book_id,
          p_ym: m,
          p_reg: g,
          p_engine: ENGINE,
          p_ok: c.ok,
          p_max: c.max,
          p_diffs: c.diffs.slice(0, 500),
          p_notes: notes
        });
        done++;
        if (c.ok) same++;
        else if (!first) first = {
          ym: m,
          reg: g,
          diffs: c.diffs.slice(0, 5)
        };
      }
      // part B: tables 4, 5 and 6, the month step against today's engine, one month a run (deps.itcMax), within the run's
      // time (review of 8ba35788d, M2): over half of it spent, or more documents than a run reads (deps.itcDocs), kept as
      // not checked (ok null, notes.skipped) and left to the next run. The night's run takes the first month of the book
      // that is asked or whose check was not kept (the months before it all kept: today's engine starts from their 3Bs
      // (ref) and the month step from their carried credit, so a run works one month out, never the year again); a month
      // asked by name takes the months before from what is kept, else works them out. What a check worked out is kept
      // (gst_itc_month) only when every month up to it is fresh (M3)
      let itc = null;
      if (itcOn) itc = await (async ()=>{
        const want = itcWant.slice(), regsW = Array.from(new Set(want.map(([, g])=>g))).sort(), out = {
          checked: 0,
          sameN: 0,
          first: null,
          skipped: null
        };
        if (!kept || !kept.ctx) return Object.assign(out, {
          skipped: "no context yet"
        });
        const version = String(await rpc("gst_calc_version", {
          p_book: book.book_id,
          p_client: String(book.client_id)
        }).catch(()=>"") || "");
        for (const g of regsW){
          if (out.checked >= ITC_MAX) break;
          const wantG = want.filter(([, x])=>x === g).map(([m])=>m).sort();
          if (used() > SHARE_BUDGET * 0.5) return Object.assign(out, await itcSkip(wantG[0], g, "over the run's time before part B (" + used() + " ms)"), {
            checked: out.checked
          });
          let inp;
          try {
            inp = await rpc("gst_itc_inputs", {
              p_book: book.book_id,
              p_reg: g,
              p_engine: ENGINE,
              p_version: version
            }) || {};
          } catch (err) {
            await itcSkip(wantG[0], g, String(err?.message || err).slice(0, 300));
            continue;
          }
          const docsN = (inp.docs || []).length;
          if (docsN > ITC_DOCS) {
            await itcSkip(wantG[0], g, "too many documents for one run (" + docsN + ")");
            out.skipped = "documents";
            continue;
          }
          if (used() > SHARE_BUDGET * 0.6) return Object.assign(out, await itcSkip(wantG[0], g, "over the run's time after reading part B's inputs (" + used() + " ms)"), {
            checked: out.checked
          });
          const carry = inp.carry || {}, refs = inp.refs || {}, has = (m)=>!!(carry[m] && refs[m]);
          const months = [];
          for(let x = String(inp.first || ""); x && x <= String(inp.last || "") && months.length < 240; x = nextYm(x))months.push(x);
          const last = wantG[wantG.length - 1];
          const m = ym ? ym : months.find((x)=>x <= last && (wantG.includes(x) || !has(x)));
          if (!m) continue;
          try {
            const i = months.indexOf(m), prevKept = i <= 0 || has(months[i - 1]);
            const kRefs = {};
            Object.keys(refs).forEach((k)=>{
              if (k < m && carry[k]) kRefs[k] = refs[k];
            });
            // the outward month-level parts the month step needs: its quarter's months when the month before is kept
            const outFrom = prevKept && i >= 2 ? months[i - 2] : "";
            const ref = engineItc(rows, g, [
              m
            ], {
              books: b || undefined,
              kept: kRefs,
              outFrom
            });
            b = b || ref.books;
            const cl = itcMonths({
              client: String(book.client_id),
              co: rows.co,
              items: rows.items,
              ctx: kept.ctx,
              sales: rows.sales,
              salesSeen: rows.salesSeen,
              runs: rows.runs,
              first: inp.first,
              last: inp.last,
              gstins: inp.gstins || [],
              months: inp.months || {},
              docs: inp.docs || [],
              bills: inp.bills || [],
              moves: inp.moves || {},
              carry,
              out: ref.out
            }, g, [
              m
            ]).months[0];
            const ic = itcCompare(ref.months[m], cl.result), stale = Object.keys(inp.status || {}).filter((x)=>x <= m && inp.status[x] !== "fresh").sort();
            await rpc("gst_itc_parity_put", {
              p_book: book.book_id,
              p_ym: m,
              p_reg: g,
              p_engine: ENGINE,
              p_ok: ic.ok,
              p_max: ic.max,
              p_diffs: ic.diffs.slice(0, 500),
              p_notes: {
                tables: ic.tables,
                stale,
                kept: !stale.length,
                out: "3.1's advances, amendments and customers' IMS from today's engine",
                carryKept: Object.keys(carry).length,
                refsKept: Object.keys(kRefs).length,
                docs: docsN,
                left: want.length - 1,
                ms: used()
              }
            });
            if (!stale.length) await rpc("gst_itc_month_put", {
              p_book: book.book_id,
              p_ym: m,
              p_reg: g,
              p_engine: ENGINE,
              p_version: version,
              p_carry: cl.carry,
              p_result: cl.result,
              p_ref: ref.months[m]
            });
            out.checked++;
            if (ic.ok) out.sameN++;
            else if (!out.first) out.first = {
              ym: m,
              reg: g,
              diffs: ic.diffs.slice(0, 5)
            };
          } catch (err) {
            await itcSkip(m, g, String(err?.message || err).slice(0, 300));
          }
        }
        return Object.assign(out, {
          same: out.sameN === out.checked
        });
      })();
      // the context the shares were made on against the whole book's now (the same version: a guess moved with the entries)
      let drift = null;
      if (b && kept && kept.ctx && kept.engine === ENGINE) {
        const now = ctxOf(b), d = ctxDiff(kept.ctx, now);
        if (d.all || d.ledgers.length || d.guids.length) {
          drift = {
            all: d.all,
            ledgers: d.ledgers.slice(0, 50),
            guids: d.guids.slice(0, 50)
          };
          await rpc("gst_share_ctx_put", {
            p_book: book.book_id,
            p_run: run,
            p_stamp: kept.stamp,
            p_engine: ENGINE,
            p_ctx: now,
            p_ledgers: d.ledgers,
            p_guids: d.guids,
            p_all: d.all
          });
        }
      }
      return {
        ok: true,
        book: book.book_id,
        ym,
        reg,
        checked: done,
        same: same === done,
        sameN: same,
        first,
        drift,
        itc,
        ms: used()
      };
    }
    return {
      rest,
      rpc,
      kick,
      warm,
      shareSweep,
      shareParity,
      underLease
    };
  };
  return async (req)=>{
    const cors = corsFor(req);
    const { rest, rpc, kick, warm, shareSweep, shareParity, underLease } = per();
    const reply = (code, body)=>new Response(JSON.stringify(body), {
        status: code,
        headers: {
          ...cors,
          "Content-Type": "application/json"
        }
      });
    try {
      if (req.method === "OPTIONS") return new Response("ok", {
        headers: cors
      });
      if (req.method !== "POST") return reply(405, {
        ok: false,
        error: "POST only"
      });
      let body;
      try {
        body = await req.json();
      } catch  {
        return reply(400, {
          ok: false,
          error: "Bad request"
        });
      }
      const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      const action = String(body?.action || "");
      if (action === "warm") {
        const ck = req.headers.get("x-cron-key") || "";
        const inside = SERVICE && jwt === SERVICE || ck && await rpc("gst_cron_ok", {
          k: ck
        }).catch(()=>false) === true;
        if (!inside) return reply(401, {
          ok: false,
          error: "Not allowed."
        });
        return reply(200, await warm());
      }
      if (action === "share_sweep" || action === "share_parity" || action === "share_engine") {
        const ck = req.headers.get("x-cron-key") || "";
        const inside = SERVICE && jwt === SERVICE || ck && await rpc("gst_cron_ok", {
          k: ck
        }).catch(()=>false) === true;
        if (!inside) return reply(401, {
          ok: false,
          error: "Not allowed."
        });
        // the engine this function runs, kept for gst_share_books_due (migration 170: a book whose context another engine
        // made is due); written only when it moved. Without 170: nothing kept, the share actions go on as before
        const said = await rpc("gst_share_engine_put", {
          p_engine: ENGINE,
          p_rev: REV
        }).then((m)=>({
            ok: true,
            moved: m === true
          }), (e)=>({
            ok: false,
            error: String(e?.message || e).slice(0, 300)
          }));
        if (action === "share_engine") return reply(200, {
          ...said,
          engine: ENGINE,
          rev: REV
        });
        const id = String(body.book_id || "");
        if (!/^[0-9a-f-]{36}$/i.test(id)) return reply(400, {
          ok: false,
          error: "Say the book (book_id)."
        });
        if (action === "share_sweep") {
          const n = Math.max(1, Math.min(5000, Number(body.limit) || 3000));
          return reply(200, await underLease(id, (run)=>shareSweep(id, n, run)));
        }
        const ym = String(body.ym || ""), reg = String(body.reg || "");
        if (ym && !YM.test(ym) || reg && (!REG.test(reg) || !ym)) return reply(400, {
          ok: false,
          error: "Say the month (YYYYMM; none: every month) and, if one, the registration (its state code)."
        });
        return reply(200, await underLease(id, (run)=>shareParity(id, ym, reg, run)));
      }
      if (action !== "month") return reply(400, {
        ok: false,
        error: "Unknown action."
      });
      const client = String(body.client_id || ""), reg = String(body.reg || ""), ym = String(body.ym || "");
      if (!client || client.length > 200 || !REG.test(reg) || !YM.test(ym)) return reply(400, {
        ok: false,
        error: "Say the client, the registration (its state code) and the month (YYYYMM)."
      });
      // the caller: a signed-in, active member of the client's firm
      if (!jwt || jwt === ANON || jwt === SERVICE) return reply(401, {
        ok: false,
        kind: "auth",
        error: "Sign in to the firm account first."
      });
      let user;
      try {
        user = await rest("/auth/v1/user", jwt);
      } catch  {
        return reply(401, {
          ok: false,
          kind: "auth",
          error: "Sign in again."
        });
      }
      if (!user?.id) return reply(401, {
        ok: false,
        kind: "auth",
        error: "Sign in again."
      });
      const mem = await rest("/rest/v1/members?select=firm_id,role,active&user_id=eq." + enc(user.id)).catch(()=>[]);
      const member = (mem || []).find((m)=>m.active);
      if (!member) return reply(403, {
        ok: false,
        kind: "firm",
        error: "This account is not part of a firm."
      });
      const firm = String(member.firm_id);
      const cl = (await rest("/rest/v1/clients?select=id,deleted&firm_id=eq." + enc(firm) + "&id=eq." + enc(client)).catch(()=>[]) || [])[0];
      if (!cl || cl.deleted) return reply(404, {
        ok: false,
        kind: "client",
        error: "No such client in your firm."
      });
      const gate = await firmGate(viaRest(rest, SERVICE), firm, client);
      if (gate) return reply(gate.status, {
        ok: false,
        kind: "gate",
        reason: gate.reason,
        error: gate.error
      });
      const book = await pickBook(rest, rpc, firm, client, ym);
      if (!book) return reply(404, {
        ok: false,
        kind: "books",
        error: "FinCom's cloud has no books of this client for " + ym + "."
      });
      const version = String(await rpc("gst_calc_version", {
        p_book: book.book_id,
        p_client: client
      }) || "");
      const k = (await rest("/rest/v1/tally_calc_results?select=args,version,result,at&book_id=eq." + enc(book.book_id) + "&kind=eq.gst-3b&args=eq." + enc(reg + "|" + ym)) || [])[0];
      if (k && k.version === version && k.result && k.result.engine === ENGINE) return reply(200, {
        ok: true,
        book: book.book_id,
        version,
        reg,
        ym,
        result: k.result,
        at: k.at,
        cached: true
      });
      // a miss: queued and a background run started (gst_calc_take keeps one client to a run each 20 seconds)
      const started = await rpc("gst_calc_want", {
        p_firm: firm,
        p_client: client,
        p_why: "asked",
        p_rev: REV
      }) === true;
      if (started) kick();
      return reply(200, {
        ok: true,
        book: book.book_id,
        version,
        reg,
        ym,
        result: null,
        pending: true,
        started
      });
    } catch (e) {
      return reply(500, {
        ok: false,
        error: String(e?.message || e).slice(0, 300)
      });
    }
  };
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbImZpbGU6Ly8vdG1wL3d0LXRheHVzZTIvc2VydmVyL2dzdC1ydW4vaGFuZGxlci50cyJdLCJzb3VyY2VzQ29udGVudCI6WyIvLyBnc3QtcnVuIChuZXh0LWNsb3VkLWdzdCwgMDktTm92LTIwMjYpOiBhIGNsaWVudCdzIEdTVFItM0IgbW9udGggYnkgbW9udGgsIHdvcmtlZCBvdXQgaW4gdGhlIGNsb3VkIGJ5IHRoZSBicm93c2VyJ3Mgb3duXG4vLyBlbmdpbmUgKHNlcnZlci9fc2hhcmVkL2dzdDNiLmpzIHRocm91Z2ggZW5naW5lLmpzKSBhbmQga2VwdCwgc28gYSBwYWdlIGNhbiByZWFkIGl0IGluc3RlYWQgb2Ygd29ya2luZyBpdCBvdXQgb24gYSBsYXJnZVxuLy8gYm9vay4gaW5kZXgudHMgc2VydmVzIGl0OyB0ZXN0cy9ydW5fZ3N0X2Nsb3VkX2Rlbm8udHMgZ2l2ZXMgaXQgYSBmYWtlIFN1cGFiYXNlLlxuLy8gUmV2aWV3IG9mIDE4YWQ0NzUxNTogbm8gcmVxdWVzdCB3b3JrcyBvdXQgbW9yZSB0aGFuIGEgbW9udGggb3IgdHdvIChhYm91dCAxIHMgb2YgQ1BVOyBhbiBlZGdlIGZ1bmN0aW9uIGhhcyBhYm91dCAyIHMpLlxuLy8gICBQT1NUIHthY3Rpb246IFwibW9udGhcIiwgY2xpZW50X2lkLCByZWc6IFwiMDdcIiwgeW06IFwiMjAyNTEwXCJ9IGZyb20gYSBzaWduZWQtaW4gbWVtYmVyIG9mIHRoZSBjbGllbnQncyBmaXJtIChhbnkgcm9sZSk6XG4vLyAgICAgdGhlIG1vbnRoIGtlcHQsIHdoZW4gaXQgaXMgY3VycmVudCAodGhlIHNhbWUgYXMgZ3N0X2NhbGNfY2FjaGVkIGdpdmVzIHRoZSBwYWdlKTsgZWxzZSBub3RoaW5nIGlzIHdvcmtlZCBvdXQgaGVyZTpcbi8vICAgICB0aGUgY2xpZW50IGlzIHF1ZXVlZCAoZ3N0X2NhbGNfd2FudCkgYW5kIGEgYmFja2dyb3VuZCBydW4gc3RhcnRlZCwgYW5kIHRoZSByZXBseSBzYXlzIHBlbmRpbmcuIFRoZSBwYWdlIG5ldmVyXG4vLyAgICAgd2FpdHMgb24gaXQ6IG9uIGEgbWlzcyBpdCB3b3JrcyB0aGUgbW9udGggb3V0IGl0c2VsZiwgYXMgdG9kYXkuXG4vLyAgIFBPU1Qge2FjdGlvbjogXCJ3YXJtXCJ9IGZyb20gdGhlIHNlcnZpY2Ugcm9sZSBvciB0aGUgZGF0YWJhc2UncyB0aW1lciAoeC1jcm9uLWtleSwgZ3N0X2Nyb25fb2s7IG1pZ3JhdGlvbiAxNTMncyBwZ19jcm9uXG4vLyAgICAgam9iIGV2ZXJ5IG1pbnV0ZSk6IG9uZSBxdWV1ZWQgY2xpZW50IChnc3RfY2FsY190YWtlKSwgaXRzIGJvb2tzIG5ld2VzdCBmaXJzdCAoZWFjaCBmb3IgdGhlIG1vbnRocyBnc3RfY2FsY19ib29rXG4vLyAgICAgZ2l2ZXMgaXQpLCB0aGUgZmlyc3QgcmVnaXN0cmF0aW9uIHdpdGggbW9udGhzIG5vdCBrZXB0OiBhdCBtb3N0IDIgbW9udGhzLCBlYWNoIGZyb20gdGhlIGNyZWRpdCB0aGUgbW9udGggYmVmb3JlXG4vLyAgICAgY2FycmllZCAoa2VwdCksIHdpdGhpbiB0aGUgcnVuJ3Mgb3duIHdvcmsgYnVkZ2V0IChyZWFkaW5nIHRoZSBhbnN3ZXJzIGFuZCBtYWtpbmcgdGhlIGJvb2tzIG92ZXIgMS4xIHMsIG9yIGEgbW9udGhcbi8vICAgICB0aGF0IHdvdWxkIGVuZCBwYXN0IDEuNSBzOiBub3RoaW5nIHN0b3JlZCwgdGhlIGNsaWVudCBtYXJrZWQgdG9vIGJpZyBhbmQgbGVmdCB0byB0aGUgYXBwKS4gS2VwdCBpblxuLy8gICAgIHRhbGx5X2NhbGNfcmVzdWx0cyAobWlncmF0aW9uIDE1MSkga2luZCBcImdzdC0zYlwiLCBhcmdzIFwiPHJlZz58PHltPlwiIChhbmQgXCI8cmVnPnxhbGxcIjogdGhlIGVuZ2luZSdzIG1vbnRocyBvZiB0aGVcbi8vICAgICBib29rKSwgd2l0aCB0aGUgdmVyc2lvbiAoZ3N0X2NhbGNfdmVyc2lvbiksIHRoZSBlbmdpbmUgYW5kIHRoZSBmaW5nZXJwcmludCBvZiB0aGUgaW5wdXRzIChyZXN1bHQuZnApLiBNb3JlIHRvIGRvOlxuLy8gICAgIHRoZSBjbGllbnQgd2FpdHMgaXRzIDIwIHNlY29uZHM7IHRoZSB0aW1lciBvciBhIG1lbWJlcidzIG1pc3Mgc3RhcnRzIHRoZSBuZXh0IHJ1biAoYSBydW4gbmV2ZXIgc3RhcnRzIGFub3RoZXIpLiBBXG4vLyAgICAgcnVuIHRoYXQgZmFpbHMgY291bnRzIGFzIGFuIGF0dGVtcHQ7IGFmdGVyIDMgdGhlIGNsaWVudCBpcyB0b28gYmlnIChnc3RfY2FsY190YWtlKTsgc28gaXMgb25lIHdob3NlIHJ1bnMgcGFzc2VkXG4vLyAgICAgdGhlaXIgYnVkZ2V0IHR3aWNlLiBBdCBtb3N0IDMgcnVucyBhdCBvbmNlIChnc3RfY2FsY190YWtlKS5cbi8vICAgQSBsYXJnZSBib29rIChuZXh0LWdzdC1iaWcsIDExLU5vdi0yMDI2OiA0MCwwMDAgZW50cmllcyB0b29rIDEuMy0xLjcgcyB0byByZWFkIGFuZCBtYWtlLCBzbyBldmVyeSBydW4gd2FzIHRvbyBiaWcpOlxuLy8gICAgIGEgcnVuIG92ZXIgYnVkZ2V0IG9uIHRoZSBib29rJ3Mgb3duIHJvd3Mga2VlcHMgdGhlIGVudHJpZXMgaXQgbWFkZSBvZiB0aGVtIChnc3RfY2FsY19wcmVwX3B1dCwgbWlncmF0aW9uIDE2Miwgb25cbi8vICAgICB0aGUgYm9vaydzIHRhbGx5X2NhbGNfdmVyc2lvbiBhbmQgdGhlIGVuZ2luZSkgYW5kIHN0b3BzIHRoZXJlIChtb3JlIHRvIGRvLCBub3QgdG9vIGJpZyk7IHRoZSBuZXh0IHJ1bnMgcmVhZCB0aG9zZVxuLy8gICAgIChnc3RfY2FsY19wcmVwX2dldCkgaW5zdGVhZCBvZiB0aGUgcm93cywgYW5kIHRha2UgdGhlIGZpbmdlcnByaW50IGZyb20gYSBtb250aCBrZXB0IG9uIHRoZSBzYW1lIHZlcnNpb24sIHNvIGEgbW9udGhcbi8vICAgICBmaXRzLiBUb28gYmlnIGFzIGJlZm9yZSBvbmx5IHdoZW4gYSBydW4gaXMgb3ZlciBidWRnZXQgZXZlbiBzby4gV2l0aG91dCBtaWdyYXRpb24gMTYyIG5vdGhpbmcgaXMga2VwdDogYXMgYmVmb3JlLlxuLy8gICBuZXh0LWdzdC1zaGFyZSAocGFydCBBLCBTSEFET1c6IG5vdGhpbmcgcmVhZHMgd2hhdCB0aGVzZSBrZWVwOyB0aGUgcGFnZSBhbmQgdGhlIDNCIGFib3ZlIGFyZSBhcyB0aGV5IHdlcmUpOlxuLy8gICBQT1NUIHthY3Rpb246IFwic2hhcmVfc3dlZXBcIiwgYm9va19pZCwgbGltaXQ/fSBmcm9tIHRoZSBzZXJ2aWNlIHJvbGUgb3IgdGhlIHRpbWVyJ3Mga2V5OiBlYWNoIGVudHJ5J3MgR1NUIHNoYXJlIGtlcHRcbi8vICAgICAoZ3N0X3NoYXJlLCBtaWdyYXRpb24gMTY0KSwgYSBiYXRjaCBhIHJ1bi4gV2hlbiB0aGUgYm9vaydzIGNvbnRleHQgKGl0cyBsZWRnZXIgbGlzdCwgZ3JvdXBzLCBHU1RJTnMgYW5kIHBsYWNlcyBvZlxuLy8gICAgIHN1cHBseSB0eXBlZDogZ3N0X3NoYXJlX2N0eF92ZXJzaW9uKSBtb3ZlZCwgb3IgdGhlIGVuZ2luZSBjaGFuZ2VkLCB0aGUgcnVuIG1ha2VzIHRoZSBjb250ZXh0IGZyb20gdGhlIHdob2xlIGJvb2tcbi8vICAgICAoYXMgXCJ3YXJtXCIgcmVhZHMgaXQ6IHRoZSBlbnRyaWVzIGtlcHQgYnkgZ3N0X2NhbGNfcHJlcCB3aGVuIGN1cnJlbnQsIGVsc2UgdGhlIHJvd3MpIGFuZCBrZWVwcyBpdFxuLy8gICAgIChnc3Rfc2hhcmVfY3R4X3B1dDogdGhlIGVudHJpZXMgb24gdGhlIGxlZGdlcnMgd2hvc2UgcGFydCBjaGFuZ2VkIGFyZSBkdWUgYWdhaW4pIGFuZCBzdG9wcyB0aGVyZS4gT3RoZXJ3aXNlIGl0XG4vLyAgICAgdGFrZXMgdGhlIGR1ZSBlbnRyaWVzIChnc3Rfc2hhcmVfcGljazogZGF5cyB3cml0dGVuIHNpbmNlICh0YWxseV9jYWxjX2RpcnR5KSwgZW50cmllcyBhbHRlcmVkLCBkZWxldGVkLCBjYW5jZWxsZWQsXG4vLyAgICAgbmV3IG9yIGdvbmU7IGF0IG1vc3Rcbi8vICAgICBvLmxpbWl0LCAzMDAwKSwgcmVhZHMgdGhlbSAoZ3N0X3NoYXJlX3Jvd3MpLCB3b3JrcyBvdXQgdGhlaXIgc2hhcmVzIChlbmdpbmUuanMgc2hhcmVzLCBlbnRyeVNoYXJlcyBvZiBnc3QzYi5qcykgYW5kXG4vLyAgICAgd3JpdGVzIHRoZW0gKGdzdF9zaGFyZV9wdXQ6IHRoZSBtb250aHMgdG91Y2hlZCBzdW1tZWQgYWdhaW4gdW5kZXIgdGhlIGJvb2sncyBsb2NrKS4gQW4gZW50cnkgb24gYSBsZWRnZXIgdGhlXG4vLyAgICAgY29udGV4dCBoYXMgbm90IGdvdDogbm90aGluZyBrZXB0LCB0aGUgY29udGV4dCBpcyBtYWRlIGFnYWluIG9uIHRoZSBuZXh0IHJ1bi4gLT4ge29rLCBjdHggfCBlbnRyaWVzLCBtb3JlfVxuLy8gICBQT1NUIHthY3Rpb246IFwic2hhcmVfcGFyaXR5XCIsIGJvb2tfaWQsIHltPywgcmVnP306IHRoZSBtb250aCAobm9uZTogZXZlcnkgbW9udGggdGhlIGJvb2sgaGFzIHN1bXMgZm9yLCBlYWNoXG4vLyAgICAgcmVnaXN0cmF0aW9uIGFuZCBhbGw7IHRoZSB0aW1lcidzIG5pZ2h0bHkgcnVuKSBieSB0b2RheSdzIGVuZ2luZSBvbiB0aGUgd2hvbGUgYm9vayBhZ2FpbnN0IHRoZSBzdW1zXG4vLyAgICAgKGdzdF9tb250aF9nZXQpLCBldmVyeSBmaWd1cmUgdG8gdGhlIHBhaXNhLCBrZXB0IGluIGNhbGNfcGFyaXR5IChnc3RfcGFyaXR5X3B1dCk7IGEgY29udGV4dCB0aGF0IGRpZmZlcnMgZnJvbSB0aGVcbi8vICAgICBvbmUga2VwdCB3aXRoIHRoZSBzYW1lIHZlcnNpb24gKGEgZ3Vlc3MgdGhhdCBtb3ZlZCB3aXRoIHRoZSBlbnRyaWVzKSBtYXJrcyBpdHMgZW50cmllcyBkdWUuIC0+IHtvaywgc2FtZSwgY2hlY2tlZH1cbi8vICAgbmV4dC1nc3Qtc2hhcmUgKHBhcnQgQiwgU0hBRE9XLCBtaWdyYXRpb24gMTcxKTogdGhlIHN3ZWVwIGtlZXBzIGVhY2ggZW50cnkncyBkb2N1bWVudCAoMkIgbWF0Y2hpbmcpIGFuZCBiaWxsLXdpc2Vcbi8vICAgICBhbGxvY2F0aW9ucyAocnVsZSAzNykgYmVzaWRlIGl0cyBzaGFyZXMgKGdzdF9zaGFyZV9wdXRfaXRjLCBvbmUgdHJhbnNhY3Rpb24gd2l0aCBnc3Rfc2hhcmVfcHV0OyB3aXRob3V0IDE3MTogb25seVxuLy8gICAgIHRoZSBzaGFyZXMsIGFzIGJlZm9yZSwgYW5kIHRoZSByZXBseSBzYXlzIGl0YyBmYWxzZSk7IGEgYm9vayBub3Qgc3dlcHQgd2l0aCAxNzEgdGhlcmUgeWV0IGhhcyBldmVyeSBlbnRyeSBtYWRlIGR1ZVxuLy8gICAgIG9uY2UgZmlyc3QgKGdzdF9pdGNfbWFyazogZWl0aGVyIGRlcGxveSBvcmRlciB3b3JrcykuIHNoYXJlX3Bhcml0eSwgZm9yIGEgcmVnaXN0cmF0aW9uJ3MgbW9udGggKG9uZSBhIHJ1biwgd2l0aGluXG4vLyAgICAgaXRzIHRpbWU7IHRoZSBuaWdodCdzIHJ1bnMgZ28gbW9udGggYnkgbW9udGggZnJvbSB3aGF0IHRoZSBydW5zIGJlZm9yZSBrZXB0KSwgYWxzbyB3b3JrcyBvdXRcbi8vICAgICAzQiB0YWJsZXMgNCwgNSBhbmQgNiBieSB0b2RheSdzIGVuZ2luZSBvbiB3aGF0IHRoZSBjbG91ZCBrZWVwcyAoZW5naW5lLmpzIGl0Y01vbnRoczogdGhlIG1vbnRoIHN1bXMsIHRoZSBkb2N1bWVudHNcbi8vICAgICBhbmQgYWxsb2NhdGlvbnMsIHRoZSBzdXBwbGllcnMnIG1vdmVtZW50LCB0aGUgMkJzIGFuZCBkZWNpc2lvbnMgaW4gdGhlIGNsaWVudCdzIHdvcmssIGdzdC0yYi1tYXRjaCdzIHJ1biwgYW5kIHRoZVxuLy8gICAgIGNyZWRpdCB0aGUgbW9udGggYmVmb3JlIGNhcnJpZWQsIGtlcHQgaW4gb3JkZXIgaW4gZ3N0X2l0Y19tb250aCBvbiB0aGUgdmVyc2lvbjogZ3N0X2l0Y19pbnB1dHMpIGFnYWluc3QgdG9kYXknc1xuLy8gICAgIGVuZ2luZSBvbiB0aGUgd2hvbGUgYm9vayAoZW5naW5lSXRjKSwgZXZlcnkgYm94IHRvIHRoZSBwYWlzYSwga2VwdCBpbiBjYWxjX3Bhcml0eSBhcyBjYWxjICdnc3QtaXRjJ1xuLy8gICAgIChnc3RfaXRjX3Bhcml0eV9wdXQpLiBUaGUgb3V0d2FyZCBzaWRlJ3MgbW9udGgtbGV2ZWwgcGFydHMgb2YgMy4xIChhZHZhbmNlcywgR1NUUi0xIGFtZW5kbWVudHMsIHRoZSBjdXN0b21lcnMnXG4vLyAgICAgSU1TKSBhcmUgbm90IGtlcHQgYnkgZW50cnkgeWV0OiBmb3IgdGFibGUgNiB0aGV5IGFyZSB0YWtlbiBmcm9tIHRvZGF5J3MgZW5naW5lIChub3Rlcy5vdXQgc2F5cyBzbykuXG4vLyAgIFBPU1Qge2FjdGlvbjogXCJzaGFyZV9lbmdpbmVcIn0gZnJvbSB0aGUgc2VydmljZSByb2xlIG9yIHRoZSB0aW1lcidzIGtleSAobWlncmF0aW9uIDE3MCdzIGpvYiwgZXZlcnkgMTAgbWludXRlcyk6IG9ubHlcbi8vICAgICB3cml0ZXMgdGhlIGVuZ2luZSB0aGlzIGZ1bmN0aW9uIHJ1bnMgKGdzdF9zaGFyZV9lbmdpbmVfcHV0OyBldmVyeSBzaGFyZV8qIGNhbGwgd3JpdGVzIGl0IHRvbyksIHNvIHRoZSBib29rcyB3aG9zZVxuLy8gICAgIGNvbnRleHQgYW5vdGhlciBlbmdpbmUgbWFkZSBhcmUgZHVlIChnc3Rfc2hhcmVfYm9va3NfZHVlKSBzb29uIGFmdGVyIGEgZGVwbG95LiAtPiB7b2ssIG1vdmVkLCBlbmdpbmUsIHJldn1cbi8vICAgQm90aDogb25lIHJ1biBhIGJvb2sgYXQgYSB0aW1lIChnc3Rfc2hhcmVfbGVhc2U7IGEgYm9vayBidXN5IGlzIHNraXBwZWQ6IHtidXN5OiB0cnVlfSk7IHRoZSBmaXJtJ3Mgc3dpdGNoZXMgYXNcbi8vICAgICBhYm92ZTsgd2l0aGluIHRoZSBydW4ncyBvd24gdGltZSAoZGVwcy50b3RhbCwgMTUwMCBtcyk6IGEgcmVidWlsZCBvZiB0aGUgY29udGV4dCB0aGF0IGNhbm5vdCBmaW5pc2ggYmFja3Mgb2ZmXG4vLyAgICAgKGdzdF9zaGFyZV9iYWNrb2ZmOiAxMCBtaW51dGVzLCBkb3VibGluZyB0byBhIGRheSksIGEgcGFyaXR5IHRoYXQgY2Fubm90IGlzIGtlcHQgYXMgbm90IGNoZWNrZWQgKG9rIG51bGwsXG4vLyAgICAgbm90ZXMuc2tpcHBlZCkuIEFuIGVudHJ5IHdob3NlIHNoYXJlIGZhaWxzIGlzIGtlcHQgYXMgYW4gZXJyb3IgKGNhbGNfc2VlbikgYW5kIHRoZSBiYXRjaCBnb2VzIG9uLlxuLy8gICBBIHBhdXNlZCBmaXJtIG9yIGEgc3dpdGNoZWQtb2ZmIGNsaWVudCAodGhlIGNvbnNvbGUncyBzd2l0Y2hlcykgaXMgcmVmdXNlZCwgYnkgYm90aC5cbi8vICAgQW55IGZhaWx1cmU6IEpTT04ge29rOiBmYWxzZSwgZXJyb3J9IHdpdGggdGhlIENPUlMgaGVhZGVycy5cbmltcG9ydCB7IGNvcnNGb3IgfSBmcm9tIFwiLi4vX3NoYXJlZC9jb3JzLnRzXCI7XG5pbXBvcnQgeyBmaXJtR2F0ZSwgdmlhUmVzdCB9IGZyb20gXCIuLi9fc2hhcmVkL2Zpcm1nYXRlLnRzXCI7XG4vLyBAdHMtaWdub3JlIHBsYWluIEphdmFTY3JpcHQsIHNoYXJlZCB3aXRoIHRoZSBOb2RlIHRlc3RcbmltcG9ydCB7IHN0ZXAsIEVOR0lORSwgUkVWLCBjb250ZXh0T2YsIGN0eE9mLCBjdHhEaWZmLCBzaGFyZXMsIGVuZ2luZU1vbnRoLCBjbG91ZFN1bXMsIGNvbXBhcmUsIGl0Y01vbnRocywgZW5naW5lSXRjLCBpdGNDb21wYXJlIH0gZnJvbSBcIi4vZW5naW5lLmpzXCI7XG5pbXBvcnQgeyBsb2FkLCBwaWNrQm9vaywgZnlPZiwgdW5wYWNrIH0gZnJvbSBcIi4vZGF0YS50c1wiO1xuaW1wb3J0IHsgdXNlVGF4UmF0ZXMgfSBmcm9tIFwiLi4vX3NoYXJlZC90YXhyYXRlcy5qc1wiOyAgIC8vIG5leHQtdGF4LXVzZTI6IHRoZSBsaXZlIHRheCBydWxlcywgcmVhZCBvbmNlIGEgcnVuXG5cbmV4cG9ydCB0eXBlIERlcHMgPSB7IGVudjogKGs6IHN0cmluZykgPT4gc3RyaW5nIHwgdW5kZWZpbmVkLCBmZXRjaDogdHlwZW9mIGZldGNoLCBub3c/OiAoKSA9PiBEYXRlLCBsYXRlcj86IChwOiBQcm9taXNlPHVua25vd24+KSA9PiB2b2lkLCBtYXg/OiBudW1iZXIsIHJlYWR5PzogbnVtYmVyLCB0b3RhbD86IG51bWJlciwgaXRjTWF4PzogbnVtYmVyLCBpdGNEb2NzPzogbnVtYmVyIH07XG5jb25zdCBlbmMgPSBlbmNvZGVVUklDb21wb25lbnQ7XG5jb25zdCBZTSA9IC9eMjBcXGR7Mn0oMFsxLTldfDFbMC0yXSkkLywgUkVHID0gL15cXGR7Mn0kLztcbmNvbnN0IGlzdFltID0gKGQ6IERhdGUpID0+IG5ldyBEYXRlKGQuZ2V0VGltZSgpICsgNS41ICogMzYwMF8wMDApLnRvSVNPU3RyaW5nKCkuc2xpY2UoMCwgNykucmVwbGFjZShcIi1cIiwgXCJcIik7XG5jb25zdCBuZXh0WW0gPSAoeW06IHN0cmluZykgPT4geyBjb25zdCB5ID0gK3ltLnNsaWNlKDAsIDQpLCBtID0gK3ltLnNsaWNlKDQsIDYpOyByZXR1cm4gbSA9PT0gMTIgPyAoeSArIDEpICsgXCIwMVwiIDogeSArIFN0cmluZyhtICsgMSkucGFkU3RhcnQoMiwgXCIwXCIpOyB9O1xuY29uc3QgZnlzT2YgPSAoZnJvbTogc3RyaW5nLCB0bzogc3RyaW5nKSA9PiB7IGNvbnN0IG91dDogc3RyaW5nW10gPSBbXTsgbGV0IHkgPSArZnlPZihmcm9tKS5zbGljZSgwLCA0KTsgY29uc3QgZSA9ICtmeU9mKHRvKS5zbGljZSgwLCA0KTsgd2hpbGUgKHkgPD0gZSkgeyBvdXQucHVzaCh5ICsgXCItXCIgKyBTdHJpbmcoKHkgKyAxKSAlIDEwMCkucGFkU3RhcnQoMiwgXCIwXCIpKTsgeSsrOyB9IHJldHVybiBvdXQ7IH07XG5cbmV4cG9ydCBmdW5jdGlvbiBoYW5kbGVyKGRlcHM6IERlcHMpIHtcbiAgY29uc3QgZW52ID0gZGVwcy5lbnYsIGRvRmV0Y2ggPSBkZXBzLmZldGNoLCBub3cgPSBkZXBzLm5vdyB8fCAoKCkgPT4gbmV3IERhdGUoKSksIGxhdGVyID0gZGVwcy5sYXRlciB8fCAoKHA6IFByb21pc2U8dW5rbm93bj4pID0+IHsgcC5jYXRjaCgoKSA9PiB7fSk7IH0pO1xuICBjb25zdCBVUkxfID0gU3RyaW5nKGVudihcIlNVUEFCQVNFX1VSTFwiKSB8fCBcIlwiKS5yZXBsYWNlKC9cXC8rJC8sIFwiXCIpLCBTRVJWSUNFID0gU3RyaW5nKGVudihcIlNVUEFCQVNFX1NFUlZJQ0VfUk9MRV9LRVlcIikgfHwgXCJcIiksIEFOT04gPSBTdHJpbmcoZW52KFwiU1VQQUJBU0VfQU5PTl9LRVlcIikgfHwgXCJcIik7XG4gIC8vIGV2ZXJ5dGhpbmcgYSByZXF1ZXN0IHVzZXMsIG1hZGUgZm9yIGVhY2ggcmVxdWVzdFxuICBjb25zdCBwZXIgPSAoKSA9PiB7XG4gIC8vIHRoZSByZXF1ZXN0J3Mgb3duIHdvcmsgb24gdGhlIGFuc3dlcnMgKHRoZWlyIHRleHQgYW5kIEpTT04gcmVhZCwgdGhlIHJvd3MgdW5wYWNrZWQpOiB0aGUgcnVuJ3MgYnVkZ2V0IGNvdW50cyBpdCxcbiAgLy8gbmV2ZXIgdGhlIHdhaXQgZm9yIHRoZSBkYXRhYmFzZSdzIGFuc3dlciB0byBiZWdpbi4gT25lIGNvdW50ZXIgcGVyIHJlcXVlc3QgKHR3byByZXF1ZXN0cyBpbiBvbmUgaXNvbGF0ZSBuZXZlciBzaGFyZSBpdClcbiAgbGV0IHNwZW50ID0gMDtcbiAgY29uc3QgcmVzdCA9IGFzeW5jIChwYXRoOiBzdHJpbmcsIHRva2VuID0gU0VSVklDRSwgaW5pdDogUmVxdWVzdEluaXQgPSB7fSkgPT4ge1xuICAgIGNvbnN0IHIgPSBhd2FpdCBkb0ZldGNoKFVSTF8gKyBwYXRoLCB7IC4uLmluaXQsIGhlYWRlcnM6IHsgYXBpa2V5OiB0b2tlbiA9PT0gU0VSVklDRSA/IFNFUlZJQ0UgOiBBTk9OLCBBdXRob3JpemF0aW9uOiBcIkJlYXJlciBcIiArIHRva2VuLCBcIkNvbnRlbnQtVHlwZVwiOiBcImFwcGxpY2F0aW9uL2pzb25cIiwgLi4uKGluaXQuaGVhZGVycyB8fCB7fSkgfSB9KTtcbiAgICBjb25zdCBwMCA9IERhdGUubm93KCk7XG4gICAgY29uc3QgdCA9IGF3YWl0IHIudGV4dCgpO1xuICAgIGxldCBqOiBhbnkgPSBudWxsOyB0cnkgeyBqID0gdCA/IEpTT04ucGFyc2UodCkgOiBudWxsOyB9IGNhdGNoIHsgaiA9IHQ7IH1cbiAgICBzcGVudCArPSBEYXRlLm5vdygpIC0gcDA7XG4gICAgaWYgKCFyLm9rKSB0aHJvdyBPYmplY3QuYXNzaWduKG5ldyBFcnJvcigoaiAmJiAoai5tZXNzYWdlIHx8IGouZXJyb3IpKSB8fCAoXCJIVFRQIFwiICsgci5zdGF0dXMpKSwgeyBzdGF0dXM6IHIuc3RhdHVzIH0pO1xuICAgIHJldHVybiBqO1xuICB9O1xuICBjb25zdCBycGMgPSAoZm46IHN0cmluZywgYXJnczogUmVjb3JkPHN0cmluZywgdW5rbm93bj4pID0+IHJlc3QoXCIvcmVzdC92MS9ycGMvXCIgKyBmbiwgU0VSVklDRSwgeyBtZXRob2Q6IFwiUE9TVFwiLCBib2R5OiBKU09OLnN0cmluZ2lmeShhcmdzKSB9KTtcbiAgLy8gdGhlIG5leHQgYmFja2dyb3VuZCBydW4sIG5vdCB3YWl0ZWQgb24gKEVkZ2VSdW50aW1lLndhaXRVbnRpbCBpbiBpbmRleC50cyBrZWVwcyBpdCBnb2luZylcbiAgY29uc3Qga2ljayA9ICgpID0+IGxhdGVyKGRvRmV0Y2goVVJMXyArIFwiL2Z1bmN0aW9ucy92MS9nc3QtcnVuXCIsIHsgbWV0aG9kOiBcIlBPU1RcIiwgaGVhZGVyczogeyBBdXRob3JpemF0aW9uOiBcIkJlYXJlciBcIiArIFNFUlZJQ0UsIFwiQ29udGVudC1UeXBlXCI6IFwiYXBwbGljYXRpb24vanNvblwiIH0sIGJvZHk6IEpTT04uc3RyaW5naWZ5KHsgYWN0aW9uOiBcIndhcm1cIiB9KSB9KSk7XG4gIGNvbnN0IGtlcHRPZiA9IGFzeW5jIChib29rOiBzdHJpbmcsIHJlZzogc3RyaW5nLCB2ZXJzaW9uOiBzdHJpbmcpID0+IHtcbiAgICBjb25zdCByb3dzID0gKGF3YWl0IHJlc3QoXCIvcmVzdC92MS90YWxseV9jYWxjX3Jlc3VsdHM/c2VsZWN0PWFyZ3MsdmVyc2lvbixyZXN1bHQmYm9va19pZD1lcS5cIiArIGVuYyhib29rKSArIFwiJmtpbmQ9ZXEuZ3N0LTNiJmFyZ3M9bGlrZS5cIiArIGVuYyhyZWcgKyBcInwqXCIpKSkgYXMgYW55W107XG4gICAgY29uc3QgazogUmVjb3JkPHN0cmluZywgYW55PiA9IHt9O1xuICAgIChyb3dzIHx8IFtdKS5mb3JFYWNoKChyKSA9PiB7IGlmIChyLnZlcnNpb24gPT09IHZlcnNpb24gJiYgci5yZXN1bHQgJiYgci5yZXN1bHQuZW5naW5lID09PSBFTkdJTkUpIGtbU3RyaW5nKHIuYXJncykuc2xpY2UoMyldID0gci5yZXN1bHQ7IH0pO1xuICAgIHJldHVybiBrO1xuICB9O1xuXG4gIC8vIHRoZSBjbGllbnQncyBib29rcywgbmV3ZXN0IGZpcnN0LCBlYWNoIHdpdGggdGhlIG1vbnRocyBnc3RfY2FsY19ib29rIGdpdmVzIGl0IHVwIHRvIHRoaXMgbW9udGggKG9uZSBjYWxsOlxuICAvLyBnc3RfY2FsY19ib29rX21vbnRocywgbWlncmF0aW9uIDE1MylcbiAgY29uc3QgYm9va3NPZiA9IGFzeW5jIChmaXJtOiBzdHJpbmcsIGNsaWVudDogc3RyaW5nLCB5bTogc3RyaW5nKSA9PiB7XG4gICAgY29uc3QgYm0gPSAoKGF3YWl0IHJwYyhcImdzdF9jYWxjX2Jvb2tfbW9udGhzXCIsIHsgcF9maXJtOiBmaXJtLCBwX2NsaWVudDogY2xpZW50LCBwX3RvOiB5bSB9KSkgfHwgW10pIGFzIGFueVtdO1xuICAgIGlmICghYm0ubGVuZ3RoKSByZXR1cm4gW107XG4gICAgY29uc3QgYnMgPSAoKGF3YWl0IHJlc3QoXCIvcmVzdC92MS90YWxseV9ib29rcz9zZWxlY3Q9Ym9va19pZCxmaXJtX2lkLGNsaWVudF9pZCxjb21wYW55LGZyb21fZGF0ZSxvcGVuX2FzX29uLGxlZGdlcnNfYXQmYm9va19pZD1pbi4oXCIgKyBibS5tYXAoKHgpID0+IGVuYyhTdHJpbmcoeC5ib29rX2lkKSkpLmpvaW4oXCIsXCIpICsgXCIpXCIpKSB8fCBbXSkgYXMgYW55W107XG4gICAgcmV0dXJuIGJtLm1hcCgoeCkgPT4gKHsgYm9vazogYnMuZmluZCgoYikgPT4gYi5ib29rX2lkID09PSB4LmJvb2tfaWQpLCBtb250aHM6ICgoeC5tb250aHMgfHwgW10pIGFzIGFueVtdKS5tYXAoU3RyaW5nKS5zb3J0KCkgYXMgc3RyaW5nW10gfSkpLmZpbHRlcigoeCkgPT4geC5ib29rICYmIHgubW9udGhzLmxlbmd0aClcbiAgICAgIC5zb3J0KChwLCBxKSA9PiBxLm1vbnRoc1swXS5sb2NhbGVDb21wYXJlKHAubW9udGhzWzBdKSk7XG4gIH07XG4gIC8vIG9uZSBiYWNrZ3JvdW5kIHJ1bjogb25lIGNsaWVudDsgaXRzIGZpcnN0IGJvb2sgKG5ld2VzdCBmaXJzdCkgYW5kIHJlZ2lzdHJhdGlvbiB3aXRoIG1vbnRocyBub3Qga2VwdCwgYSBtb250aCBvciB0d29cbiAgYXN5bmMgZnVuY3Rpb24gd2FybSgpIHtcbiAgICBzcGVudCA9IDA7XG4gICAgYXdhaXQgdXNlVGF4UmF0ZXMoKHA6IHN0cmluZykgPT4gcmVzdChwKSk7XG4gICAgY29uc3Qgam9iID0gKChhd2FpdCBycGMoXCJnc3RfY2FsY190YWtlXCIsIHsgcF9uOiAxIH0pKSB8fCBbXSlbMF07XG4gICAgaWYgKCFqb2IpIHJldHVybiB7IG9rOiB0cnVlLCBpZGxlOiB0cnVlIH07XG4gICAgY29uc3QgZmlybSA9IFN0cmluZyhqb2IuZmlybV9pZCksIGNsaWVudCA9IFN0cmluZyhqb2IuY2xpZW50X2lkKTtcbiAgICBsZXQgbW9yZSA9IGZhbHNlLCBva1J1biA9IGZhbHNlLCBiaWcgPSBmYWxzZTtcbiAgICB0cnkge1xuICAgICAgY29uc3QgZ2F0ZSA9IGF3YWl0IGZpcm1HYXRlKHZpYVJlc3QocmVzdCwgU0VSVklDRSksIGZpcm0sIGNsaWVudCk7XG4gICAgICBpZiAoZ2F0ZSkgeyBva1J1biA9IHRydWU7IHJldHVybiB7IG9rOiBmYWxzZSwga2luZDogXCJnYXRlXCIsIHJlYXNvbjogZ2F0ZS5yZWFzb24sIGVycm9yOiBnYXRlLmVycm9yLCBjbGllbnQgfTsgfVxuICAgICAgY29uc3QgY2wgPSAoKGF3YWl0IHJlc3QoXCIvcmVzdC92MS9jbGllbnRzP3NlbGVjdD1pZCxkYXRhLGRlbGV0ZWQmZmlybV9pZD1lcS5cIiArIGVuYyhmaXJtKSArIFwiJmlkPWVxLlwiICsgZW5jKGNsaWVudCkpKSB8fCBbXSlbMF07XG4gICAgICBpZiAoIWNsIHx8IGNsLmRlbGV0ZWQpIHsgb2tSdW4gPSB0cnVlOyByZXR1cm4geyBvazogdHJ1ZSwgY2xpZW50LCBnb25lOiB0cnVlIH07IH1cbiAgICAgIGNvbnN0IHltID0gaXN0WW0obm93KCkpLCBsaXN0ID0gYXdhaXQgYm9va3NPZihmaXJtLCBjbGllbnQsIHltKTtcbiAgICAgIGZvciAobGV0IGJpID0gMDsgYmkgPCBsaXN0Lmxlbmd0aDsgYmkrKykge1xuICAgICAgICBjb25zdCB7IGJvb2ssIG1vbnRoczogY292ZXJzIH0gPSBsaXN0W2JpXTtcbiAgICAgICAgY29uc3QgdmVyc2lvbiA9IFN0cmluZyhhd2FpdCBycGMoXCJnc3RfY2FsY192ZXJzaW9uXCIsIHsgcF9ib29rOiBib29rLmJvb2tfaWQsIHBfY2xpZW50OiBjbGllbnQgfSkgfHwgXCJcIik7XG4gICAgICAgIGNvbnN0IGdzdGluczogc3RyaW5nW10gPSAoYXdhaXQgcnBjKFwiZ3N0X2NhbGNfZ3N0aW5zXCIsIHsgcF9ib29rOiBib29rLmJvb2tfaWQsIHBfY2xpZW50OiBjbGllbnQgfSkpIHx8IFtdO1xuICAgICAgICBjb25zdCByZWdzID0gQXJyYXkuZnJvbShuZXcgU2V0KGdzdGlucy5tYXAoKGcpID0+IGcuc2xpY2UoMCwgMikpKSkuc29ydCgpO1xuICAgICAgICAvLyB3aGF0IGlzIGtlcHQgZm9yIHRoZSBib29rLCBhbmQgaXRzIG1vbnRocyBhcyB0aGUgZW5naW5lIGhhcyB0aGVtIChhcmdzIFwiPHJlZz58YWxsXCIpLCBvbiB0aGlzIHZlcnNpb25cbiAgICAgICAgY29uc3Qga2VwdDogUmVjb3JkPHN0cmluZywgUmVjb3JkPHN0cmluZywgYW55Pj4gPSB7fTtcbiAgICAgICAgZm9yIChjb25zdCByZWcgb2YgcmVncykga2VwdFtyZWddID0gYXdhaXQga2VwdE9mKGJvb2suYm9va19pZCwgcmVnLCB2ZXJzaW9uKTtcbiAgICAgICAgY29uc3QgbGVmdCA9IChyZWc6IHN0cmluZykgPT4geyBjb25zdCBhbGwgPSBrZXB0W3JlZ10uYWxsID8ga2VwdFtyZWddLmFsbC5tb250aHMgOiBudWxsOyByZXR1cm4gYWxsID8gY292ZXJzLmZpbHRlcigobTogc3RyaW5nKSA9PiBhbGwuaW5jbHVkZXMobSkgJiYgIWtlcHRbcmVnXVttXSkgOiBjb3ZlcnMuZmlsdGVyKChtOiBzdHJpbmcpID0+ICFrZXB0W3JlZ11bbV0pOyB9O1xuICAgICAgICBjb25zdCByZWcgPSByZWdzLmZpbmQoKHIpID0+IGxlZnQocikubGVuZ3RoKTtcbiAgICAgICAgaWYgKCFyZWcpIGNvbnRpbnVlO1xuICAgICAgICAvLyBhIGxhcmdlIGJvb2sncyBlbnRyaWVzIGFzIGFuIGVhcmxpZXIgcnVuIG1hZGUgdGhlbSAoZ3N0X2NhbGNfcHJlcCwgbWlncmF0aW9uIDE2MiksIHdoZW4ga2VwdCBvbiB0aGUgYm9vaydzXG4gICAgICAgIC8vIHZlcnNpb24gKHRhbGx5X2NhbGNfdmVyc2lvbikgYW5kIHRoaXMgZW5naW5lOiB0aGUgYm9vaydzIHJvd3MgYXJlIHRoZW4gbm90IHJlYWQgYWdhaW5cbiAgICAgICAgY29uc3QgYnZlciA9IFN0cmluZyhhd2FpdCBycGMoXCJ0YWxseV9jYWxjX3ZlcnNpb25cIiwgeyBwX2Jvb2s6IGJvb2suYm9va19pZCB9KS5jYXRjaCgoKSA9PiBcIlwiKSB8fCBcIlwiKTtcbiAgICAgICAgY29uc3QgcHJlcCA9IGJ2ZXIgPyBhd2FpdCBycGMoXCJnc3RfY2FsY19wcmVwX2dldFwiLCB7IHBfYm9vazogYm9vay5ib29rX2lkLCBwX3ZlcnNpb246IGJ2ZXIsIHBfZW5naW5lOiBFTkdJTkUgfSkuY2F0Y2goKCkgPT4gbnVsbCkgOiBudWxsO1xuICAgICAgICBjb25zdCByb3dzID0gYXdhaXQgbG9hZCgocDogc3RyaW5nKSA9PiByZXN0KHApLCBycGMsIGZpcm0sIGNsaWVudCwgYm9vaywgY2wuZGF0YSB8fCB7fSwgZnlzT2YoY292ZXJzWzBdLCBjb3ZlcnNbY292ZXJzLmxlbmd0aCAtIDFdKSwgZ3N0aW5zLCBBcnJheS5pc0FycmF5KHByZXApID8gcHJlcCA6IHVuZGVmaW5lZCk7XG4gICAgICAgIHNwZW50ICs9IHJvd3MudW5wYWNrTXMgfHwgMDtcbiAgICAgICAgY29uc3QgdDAgPSBEYXRlLm5vdygpO1xuICAgICAgICBjb25zdCBtb250aHMgPSBPYmplY3QuYXNzaWduKHt9LCBrZXB0W3JlZ10pOyBkZWxldGUgbW9udGhzLmFsbDtcbiAgICAgICAgLy8gdGhlIGZpbmdlcnByaW50IG9mIHRoZSBpbnB1dHMsIGFzIGEgbW9udGgga2VwdCBvbiB0aGlzIHZlcnNpb24gYW5kIGVuZ2luZSBoYXMgaXQgKHRoZSBzYW1lIGlucHV0czogdGhlIHZlcnNpb25cbiAgICAgICAgLy8gY291bnRzIGV2ZXJ5IG9uZSBvZiB0aGVtKSwgc28gaXQgaXMgbm90IG1hZGUgYWdhaW47IHRoZSBmaXJzdCBydW4gb2YgYSB2ZXJzaW9uIG1ha2VzIGl0XG4gICAgICAgIGNvbnN0IGZwS2VwdCA9IHJlZ3MubWFwKCh4KSA9PiBPYmplY3Qua2V5cyhrZXB0W3hdKS5maWx0ZXIoKG0pID0+IG0gIT09IFwiYWxsXCIpLm1hcCgobSkgPT4ga2VwdFt4XVttXS5mcCkuZmluZChCb29sZWFuKSkuZmluZChCb29sZWFuKTtcbiAgICAgICAgY29uc3QgciA9IHN0ZXAocm93cywgcmVnLCBtb250aHMsIHsgbWF4OiBkZXBzLm1heCB8fCAyLCBzcGVudCwgcmVhZHk6IGRlcHMucmVhZHksIHRvdGFsOiBkZXBzLnRvdGFsLCBvbmx5OiBjb3ZlcnMsIGtlZXA6ICEhYnZlciwgZnA6IGZwS2VwdCA/IE9iamVjdC5hc3NpZ24oe30sIGZwS2VwdCwgeyBydW46IFwiXCIgfSkgOiB1bmRlZmluZWQgfSk7XG4gICAgICAgIGNvbnN0IGZyb21QcmVwID0gcm93cy5mcm9tUHJlcDtcbiAgICAgICAgcm93cy5oZWFkcyA9IHJvd3MubGluZXMgPSByb3dzLmJpbGxzID0gW107IHJvd3MubWFkZSA9IG51bGw7XG4gICAgICAgIGlmIChyLmJpZykge1xuICAgICAgICAgIC8vIG92ZXIgYnVkZ2V0IG9uIHRoZSBib29rJ3Mgb3duIHJvd3M6IHRoZSBlbnRyaWVzIG1hZGUgb2YgdGhlbSBrZXB0IGZvciB0aGUgbmV4dCBydW4gKG5vIG1vbnRoIHdvcmtlZCBvdXRcbiAgICAgICAgICAvLyBoZXJlLCB0aGUgY2xpZW50IG5vdCBtYXJrZWQgdG9vIGJpZyk7IG92ZXIgYnVkZ2V0IGZyb20gdGhvc2UgdG9vLCBvciBub3RoaW5nIGtlcHQ6IHRvbyBiaWcsIGFzIGJlZm9yZVxuICAgICAgICAgIGlmIChyLm1hZGUgJiYgIWZyb21QcmVwKSB7XG4gICAgICAgICAgICBjb25zdCBwdXQgPSBhd2FpdCBycGMoXCJnc3RfY2FsY19wcmVwX3B1dFwiLCB7IHBfYm9vazogYm9vay5ib29rX2lkLCBwX3ZlcnNpb246IGJ2ZXIsIHBfZW5naW5lOiBFTkdJTkUsIHBfdm91Y2hlcnM6IHIubWFkZSB9KS5jYXRjaCgoKSA9PiBmYWxzZSk7XG4gICAgICAgICAgICByLm1hZGUgPSB1bmRlZmluZWQ7XG4gICAgICAgICAgICBpZiAocHV0ID09PSB0cnVlKSB7IG1vcmUgPSB0cnVlOyBva1J1biA9IHRydWU7IHJldHVybiB7IG9rOiB0cnVlLCBjbGllbnQsIHJlZywgYm9vazogYm9vay5ib29rX2lkLCBwcmVwOiB0cnVlLCBtb3JlOiB0cnVlLCBzcGVudE1zOiBzcGVudCwgcmVhZHlNczogci5hdFJlYWR5LCBib29rc01zOiByLmJvb2tzTXMgfTsgfVxuICAgICAgICAgIH1cbiAgICAgICAgICBiaWcgPSB0cnVlOyBva1J1biA9IHRydWU7IHJldHVybiB7IG9rOiB0cnVlLCBjbGllbnQsIHJlZywgYm9vazogYm9vay5ib29rX2lkLCBiaWc6IHRydWUsIGZyb21QcmVwLCBzcGVudE1zOiBzcGVudCwgcmVhZHlNczogci5hdFJlYWR5IH07XG4gICAgICAgIH1cbiAgICAgICAgY29uc3QgcGVyID0gTWF0aC5tYXgoMSwgTWF0aC5yb3VuZCgoRGF0ZS5ub3coKSAtIHQwKSAvIE1hdGgubWF4KDEsIHIubW9udGhzLmxlbmd0aCkpKTtcbiAgICAgICAgY29uc3QgcHV0ID0gci5tb250aHMubWFwKChkOiBhbnkpID0+ICh7IGJvb2tfaWQ6IGJvb2suYm9va19pZCwgZmlybV9pZDogZmlybSwga2luZDogXCJnc3QtM2JcIiwgYXJnczogcmVnICsgXCJ8XCIgKyBkLnltLCB2ZXJzaW9uLCByZXN1bHQ6IGQucmVzdWx0LCBtczogcGVyLCBhdDogbmV3IERhdGUoKS50b0lTT1N0cmluZygpIH0pKTtcbiAgICAgICAgcHV0LnB1c2goeyBib29rX2lkOiBib29rLmJvb2tfaWQsIGZpcm1faWQ6IGZpcm0sIGtpbmQ6IFwiZ3N0LTNiXCIsIGFyZ3M6IHJlZyArIFwifGFsbFwiLCB2ZXJzaW9uLCByZXN1bHQ6IHsgbW9udGhzOiByLmFsbCwgZW5naW5lOiBFTkdJTkUgfSwgbXM6IDAsIGF0OiBuZXcgRGF0ZSgpLnRvSVNPU3RyaW5nKCkgfSk7XG4gICAgICAgIGF3YWl0IHJlc3QoXCIvcmVzdC92MS90YWxseV9jYWxjX3Jlc3VsdHM/b25fY29uZmxpY3Q9Ym9va19pZCxraW5kLGFyZ3NcIiwgU0VSVklDRSwgeyBtZXRob2Q6IFwiUE9TVFwiLCBoZWFkZXJzOiB7IFByZWZlcjogXCJyZXNvbHV0aW9uPW1lcmdlLWR1cGxpY2F0ZXMscmV0dXJuPW1pbmltYWxcIiB9LCBib2R5OiBKU09OLnN0cmluZ2lmeShwdXQpIH0pO1xuICAgICAgICAvLyBtb3JlOiB0aGlzIHJlZ2lzdHJhdGlvbiwgYW5vdGhlciBvZiB0aGlzIGJvb2ssIG9yIGFuIG9sZGVyIGJvb2sgKGxvb2tlZCBhdCBieSB0aGUgbmV4dCBydW4pXG4gICAgICAgIG1vcmUgPSByLm1vcmUgfHwgcmVncy5zb21lKCh4KSA9PiB4ICE9PSByZWcgJiYgbGVmdCh4KS5sZW5ndGgpIHx8IGJpIDwgbGlzdC5sZW5ndGggLSAxO1xuICAgICAgICBva1J1biA9IHRydWU7XG4gICAgICAgIHJldHVybiB7IG9rOiB0cnVlLCBjbGllbnQsIHJlZywgYm9vazogYm9vay5ib29rX2lkLCB2ZXJzaW9uLCBtb250aHM6IHIubW9udGhzLm1hcCgoZDogYW55KSA9PiBkLnltKSwgbXM6IERhdGUubm93KCkgLSB0MCwgc3BlbnRNczogc3BlbnQsIGJvb2tzTXM6IHIuYm9va3NNcywgcmVhZHlNczogci5hdFJlYWR5LCBmcm9tUHJlcCwgbW9yZSB9O1xuICAgICAgfVxuICAgICAgb2tSdW4gPSB0cnVlO1xuICAgICAgcmV0dXJuIHsgb2s6IHRydWUsIGNsaWVudCwgbW9yZTogZmFsc2UgfTtcbiAgICB9IGZpbmFsbHkge1xuICAgICAgLy8gbm8gbmV4dCBydW4gc3RhcnRlZCBmcm9tIGhlcmU6IHRoZSB0aW1lciAoZXZlcnkgbWludXRlKSBhbmQgdGhlIG1lbWJlcnMnIG1pc3NlcyB0YWtlIHRoZSBjbGllbnQgYWdhaW5cbiAgICAgIGF3YWl0IHJwYyhcImdzdF9jYWxjX2RvbmVcIiwgeyBwX2Zpcm06IGZpcm0sIHBfY2xpZW50OiBjbGllbnQsIHBfbW9yZTogbW9yZSwgcF9vazogb2tSdW4sIHBfYmlnOiBiaWcsIHBfcmV2OiBSRVYgfSkuY2F0Y2goKCkgPT4gbnVsbCk7XG4gICAgfVxuICB9XG5cbiAgLy8gbmV4dC1nc3Qtc2hhcmU6IHRoZSBib29rLCBpdHMgY2xpZW50J3MgcmVjb3JkIGFuZCB0aGUgd2hvbGUgYm9vaydzIHJvd3MgYXMgXCJ3YXJtXCIgcmVhZHMgdGhlbSAobm8gMkI6IHRoZSBzaGFyZXNcbiAgLy8gcmVhZCBub25lKSwgd2l0aCB0aGUgZW50cmllcyBnc3RfY2FsY19wcmVwIGtlZXBzIHdoZW4gY3VycmVudFxuICAvLyAocGFydCBCJ3MgcGFyaXR5OiB3aXRoIHRoZSAyQiBtYXRjaGluZyBnc3QtMmItbWF0Y2gga2VwdCBmb3IgdGhlIGNsaWVudCdzIEdTVElOcyBhbmQgdGhlIHllYXJzIGFza2VkLCBmeXMpXG4gIGNvbnN0IHdob2xlQm9vayA9IGFzeW5jIChib29rOiBhbnksIGZ5cz86IHN0cmluZ1tdKSA9PiB7XG4gICAgY29uc3QgZmlybSA9IFN0cmluZyhib29rLmZpcm1faWQpLCBjbGllbnQgPSBTdHJpbmcoYm9vay5jbGllbnRfaWQpO1xuICAgIGNvbnN0IGNsID0gKChhd2FpdCByZXN0KFwiL3Jlc3QvdjEvY2xpZW50cz9zZWxlY3Q9aWQsZGF0YSxkZWxldGVkJmZpcm1faWQ9ZXEuXCIgKyBlbmMoZmlybSkgKyBcIiZpZD1lcS5cIiArIGVuYyhjbGllbnQpKSkgfHwgW10pWzBdO1xuICAgIGNvbnN0IGJ2ZXIgPSBTdHJpbmcoYXdhaXQgcnBjKFwidGFsbHlfY2FsY192ZXJzaW9uXCIsIHsgcF9ib29rOiBib29rLmJvb2tfaWQgfSkuY2F0Y2goKCkgPT4gXCJcIikgfHwgXCJcIik7XG4gICAgY29uc3QgcHJlcCA9IGJ2ZXIgPyBhd2FpdCBycGMoXCJnc3RfY2FsY19wcmVwX2dldFwiLCB7IHBfYm9vazogYm9vay5ib29rX2lkLCBwX3ZlcnNpb246IGJ2ZXIsIHBfZW5naW5lOiBFTkdJTkUgfSkuY2F0Y2goKCkgPT4gbnVsbCkgOiBudWxsO1xuICAgIGNvbnN0IGdzdGluczogc3RyaW5nW10gPSBmeXMgJiYgZnlzLmxlbmd0aCA/ICgoYXdhaXQgcnBjKFwiZ3N0X2NhbGNfZ3N0aW5zXCIsIHsgcF9ib29rOiBib29rLmJvb2tfaWQsIHBfY2xpZW50OiBjbGllbnQgfSkuY2F0Y2goKCkgPT4gW10pKSB8fCBbXSkgOiBbXTtcbiAgICBjb25zdCByb3dzID0gYXdhaXQgbG9hZCgocDogc3RyaW5nKSA9PiByZXN0KHApLCBycGMsIGZpcm0sIGNsaWVudCwgYm9vaywgKGNsICYmIGNsLmRhdGEpIHx8IHt9LCBmeXMgfHwgW10sIGdzdGlucywgQXJyYXkuaXNBcnJheShwcmVwKSA/IHByZXAgOiB1bmRlZmluZWQpO1xuICAgIHJldHVybiB7IHJvd3MsIGNsIH07XG4gIH07XG4gIGNvbnN0IGJvb2tPZiA9IGFzeW5jIChpZDogc3RyaW5nKSA9PiAoKGF3YWl0IHJlc3QoXCIvcmVzdC92MS90YWxseV9ib29rcz9zZWxlY3Q9Ym9va19pZCxmaXJtX2lkLGNsaWVudF9pZCxjb21wYW55LGZyb21fZGF0ZSxvcGVuX2FzX29uLGxlZGdlcnNfYXQmYm9va19pZD1lcS5cIiArIGVuYyhpZCkpKSB8fCBbXSlbMF0gfHwgbnVsbDtcbiAgLy8gdGhlIHJ1bidzIG93biB0aW1lIChyZWFkaW5nIGFuc3dlcnMgYW5kIHRoZSB3b3JrIGhlcmU7IG5ldmVyIHRoZSB3YWl0IGZvciB0aGUgZGF0YWJhc2UpOiBvdmVyIFNIQVJFX0JVREdFVCBhXG4gIC8vIGNvbnRleHQgcmVidWlsZCBvciBhIHBhcml0eSBzdG9wcywgc2F5cyBzbyBhbmQgYmFja3Mgb2ZmIChnc3Rfc2hhcmVfYmFja29mZikgaW5zdGVhZCBvZiB0cnlpbmcgYWdhaW4gZXZlcnkgbWludXRlXG4gIGNvbnN0IFNIQVJFX0JVREdFVCA9IGRlcHMudG90YWwgfHwgMTUwMDtcbiAgLy8gcGFydCBCJ3Mgc2hhcmUgb2YgYSBwYXJpdHkgcnVuOiBtb250aHMgYSBydW4gKDEpIGFuZCB0aGUgZG9jdW1lbnRzIGEgcnVuIHJlYWRzIGF0IG1vc3QgKDMwLDAwMDogYWJvdXQgMS40IHMgb2YgdGhlXG4gIC8vIGRhdGFiYXNlIGFuZCA2IE1CLCBtaWdyYXRpb24gMTcxJ3MgdGVzdClcbiAgY29uc3QgSVRDX01BWCA9IGRlcHMuaXRjTWF4IHx8IDEsIElUQ19ET0NTID0gZGVwcy5pdGNEb2NzIHx8IDMwMDAwO1xuICAvLyBvbmUgcnVuIGEgYm9vayBhdCBhIHRpbWUgKGdzdF9zaGFyZV9sZWFzZSk6IHRoZSBsZWFzZSBpcyBsZXQgZ28gYXQgdGhlIGVuZCwgb3IgcnVucyBvdXRcbiAgYXN5bmMgZnVuY3Rpb24gdW5kZXJMZWFzZTxUPihpZDogc3RyaW5nLCBmbjogKHJ1bjogc3RyaW5nKSA9PiBQcm9taXNlPFQ+KTogUHJvbWlzZTxUIHwgeyBvazogdHJ1ZSwgYnVzeTogdHJ1ZSB9PiB7XG4gICAgY29uc3QgcnVuID0gY3J5cHRvLnJhbmRvbVVVSUQoKTtcbiAgICBpZiAoKGF3YWl0IHJwYyhcImdzdF9zaGFyZV9sZWFzZVwiLCB7IHBfYm9vazogaWQsIHBfcnVuOiBydW4sIHBfc2VjczogMTIwIH0pKSAhPT0gdHJ1ZSkgcmV0dXJuIHsgb2s6IHRydWUsIGJ1c3k6IHRydWUgfTtcbiAgICB0cnkgeyByZXR1cm4gYXdhaXQgZm4ocnVuKTsgfSBmaW5hbGx5IHsgYXdhaXQgcnBjKFwiZ3N0X3NoYXJlX3VubGVhc2VcIiwgeyBwX2Jvb2s6IGlkLCBwX3J1bjogcnVuIH0pLmNhdGNoKCgpID0+IG51bGwpOyB9XG4gIH1cbiAgYXN5bmMgZnVuY3Rpb24gc2hhcmVTd2VlcChpZDogc3RyaW5nLCBsaW1pdDogbnVtYmVyLCBydW46IHN0cmluZykge1xuICAgIHNwZW50ID0gMDtcbiAgICBhd2FpdCB1c2VUYXhSYXRlcygocDogc3RyaW5nKSA9PiByZXN0KHApKTtcbiAgICBjb25zdCBib29rID0gYXdhaXQgYm9va09mKGlkKTtcbiAgICBpZiAoIWJvb2sgfHwgIWJvb2suY2xpZW50X2lkKSByZXR1cm4geyBvazogZmFsc2UsIGVycm9yOiBcIm5vIHN1Y2ggYm9va1wiIH07XG4gICAgY29uc3QgZ2F0ZSA9IGF3YWl0IGZpcm1HYXRlKHZpYVJlc3QocmVzdCwgU0VSVklDRSksIFN0cmluZyhib29rLmZpcm1faWQpLCBTdHJpbmcoYm9vay5jbGllbnRfaWQpKTtcbiAgICBpZiAoZ2F0ZSkgcmV0dXJuIHsgb2s6IGZhbHNlLCBraW5kOiBcImdhdGVcIiwgcmVhc29uOiBnYXRlLnJlYXNvbiwgZXJyb3I6IGdhdGUuZXJyb3IgfTtcbiAgICBjb25zdCBzdGFtcCA9IFN0cmluZyhhd2FpdCBycGMoXCJnc3Rfc2hhcmVfY3R4X3ZlcnNpb25cIiwgeyBwX2Jvb2s6IGJvb2suYm9va19pZCB9KSB8fCBcIlwiKTtcbiAgICBjb25zdCBrZXB0ID0gKGF3YWl0IHJwYyhcImdzdF9zaGFyZV9jdHhfZ2V0XCIsIHsgcF9ib29rOiBib29rLmJvb2tfaWQgfSkpIHx8IG51bGw7XG4gICAgaWYgKCFrZXB0IHx8ICFrZXB0LmN0eCB8fCBrZXB0LnN0YW1wICE9PSBzdGFtcCB8fCBrZXB0LmVuZ2luZSAhPT0gRU5HSU5FKSB7XG4gICAgICBpZiAoa2VwdCAmJiBrZXB0LmJhY2tvZmYpIHJldHVybiB7IG9rOiB0cnVlLCBib29rOiBib29rLmJvb2tfaWQsIGN0eDogdHJ1ZSwgYmFja29mZjoga2VwdC5iYWNrb2ZmLCBtb3JlOiBmYWxzZSB9O1xuICAgICAgLy8gdGhlIGNvbnRleHQgbWFkZSBmcm9tIHRoZSB3aG9sZSBib29rLCBhbmQgdGhlIGVudHJpZXMgaXQgbW92ZXMgZHVlOyBhIGJvb2sgdG9vIGJpZyB0byByZWFkIGFuZCBtYWtlIHdpdGhpbiB0aGVcbiAgICAgIC8vIHJ1bidzIHRpbWU6IG5vdGhpbmcga2VwdCwgYmFja2VkIG9mZlxuICAgICAgY29uc3QgdDAgPSBEYXRlLm5vdygpO1xuICAgICAgbGV0IGN0eDogYW55O1xuICAgICAgdHJ5IHtcbiAgICAgICAgY29uc3QgeyByb3dzIH0gPSBhd2FpdCB3aG9sZUJvb2soYm9vayk7XG4gICAgICAgIGlmIChzcGVudCA+IFNIQVJFX0JVREdFVCAqIDAuNykge1xuICAgICAgICAgIGNvbnN0IHVudGlsID0gYXdhaXQgcnBjKFwiZ3N0X3NoYXJlX2JhY2tvZmZcIiwgeyBwX2Jvb2s6IGJvb2suYm9va19pZCwgcF93aGF0OiBcImN0eFwiLCBwX3doeTogXCJyZWFkaW5nIHRoZSBib29rIHRvb2sgXCIgKyBzcGVudCArIFwiIG1zIG9mIHRoZSBydW4ncyBcIiArIFNIQVJFX0JVREdFVCB9KTtcbiAgICAgICAgICByZXR1cm4geyBvazogdHJ1ZSwgYm9vazogYm9vay5ib29rX2lkLCBjdHg6IHRydWUsIGJpZzogdHJ1ZSwgYmFja29mZjogdW50aWwsIHNwZW50TXM6IHNwZW50LCBtb3JlOiBmYWxzZSB9O1xuICAgICAgICB9XG4gICAgICAgIGN0eCA9IGNvbnRleHRPZihyb3dzKTtcbiAgICAgICAgcm93cy5oZWFkcyA9IHJvd3MubGluZXMgPSByb3dzLmJpbGxzID0gW107IHJvd3MubWFkZSA9IG51bGw7XG4gICAgICB9IGNhdGNoIChlKSB7XG4gICAgICAgIGNvbnN0IHVudGlsID0gYXdhaXQgcnBjKFwiZ3N0X3NoYXJlX2JhY2tvZmZcIiwgeyBwX2Jvb2s6IGJvb2suYm9va19pZCwgcF93aGF0OiBcImN0eFwiLCBwX3doeTogU3RyaW5nKChlIGFzIEVycm9yKT8ubWVzc2FnZSB8fCBlKS5zbGljZSgwLCAzMDApIH0pLmNhdGNoKCgpID0+IG51bGwpO1xuICAgICAgICByZXR1cm4geyBvazogZmFsc2UsIGJvb2s6IGJvb2suYm9va19pZCwgY3R4OiB0cnVlLCBlcnJvcjogU3RyaW5nKChlIGFzIEVycm9yKT8ubWVzc2FnZSB8fCBlKS5zbGljZSgwLCAzMDApLCBiYWNrb2ZmOiB1bnRpbCB9O1xuICAgICAgfVxuICAgICAgY29uc3QgZCA9IGtlcHQgJiYga2VwdC5jdHggJiYga2VwdC5lbmdpbmUgPT09IEVOR0lORSA/IGN0eERpZmYoa2VwdC5jdHgsIGN0eCkgOiB7IGFsbDogdHJ1ZSwgbGVkZ2VyczogW10sIGd1aWRzOiBbXSB9O1xuICAgICAgY29uc3QgcHV0ID0gYXdhaXQgcnBjKFwiZ3N0X3NoYXJlX2N0eF9wdXRcIiwgeyBwX2Jvb2s6IGJvb2suYm9va19pZCwgcF9ydW46IHJ1biwgcF9zdGFtcDogc3RhbXAsIHBfZW5naW5lOiBFTkdJTkUsIHBfY3R4OiBjdHgsIHBfbGVkZ2VyczogZC5sZWRnZXJzLCBwX2d1aWRzOiBkLmd1aWRzLCBwX2FsbDogZC5hbGwgfSk7XG4gICAgICBpZiAocHV0ICYmIHB1dC5vaykgYXdhaXQgcnBjKFwiZ3N0X3NoYXJlX2JhY2tvZmZfY2xlYXJcIiwgeyBwX2Jvb2s6IGJvb2suYm9va19pZCwgcF93aGF0OiBcImN0eFwiIH0pLmNhdGNoKCgpID0+IG51bGwpO1xuICAgICAgcmV0dXJuIHsgb2s6ICEhKHB1dCAmJiBwdXQub2spLCBlcnJvcjogcHV0ICYmIHB1dC5lcnJvciwgYm9vazogYm9vay5ib29rX2lkLCBjdHg6IHRydWUsIGFsbDogZC5hbGwsIGxlZGdlcnM6IGQubGVkZ2Vycy5sZW5ndGgsIGd1aWRzOiBkLmd1aWRzLmxlbmd0aCwgZHVlOiBwdXQgJiYgcHV0LmR1ZSwgbXM6IERhdGUubm93KCkgLSB0MCwgc3BlbnRNczogc3BlbnQsIG1vcmU6IHRydWUgfTtcbiAgICB9XG4gICAgLy8gcGFydCBCIChyZXZpZXcgb2YgOGJhMzU3ODhkLCBNNCk6IGEgYm9vayBub3QgeWV0IHN3ZXB0IHdpdGggbWlncmF0aW9uIDE3MSB0aGVyZSAoZ3N0LXJ1biBkZXBsb3llZCBmaXJzdCwgb3IgdGhlXG4gICAgLy8gc2NoZW1hIGNhY2hlIGRpZCBub3Qga25vdyAxNzEpOiBldmVyeSBlbnRyeSBtYWRlIGR1ZSBvbmNlIChnc3RfaXRjX21hcmspLCBzbyB0aGVpciBkb2N1bWVudHMgYXJlIGtlcHQuIFdpdGhvdXQgMTcxXG4gICAgLy8gKG5vdCBmb3VuZCk6IGFzIGJlZm9yZVxuICAgIGNvbnN0IG1hcmtlZCA9IGF3YWl0IHJwYyhcImdzdF9pdGNfYm9va1wiLCB7IHBfYm9vazogYm9vay5ib29rX2lkIH0pLmNhdGNoKChlOiBhbnkpID0+IHsgaWYgKGUgJiYgZS5zdGF0dXMgPT09IDQwNCkgcmV0dXJuIG51bGw7IHRocm93IGU7IH0pO1xuICAgIGlmIChtYXJrZWQgPT09IGZhbHNlKSB7XG4gICAgICBjb25zdCBtayA9IGF3YWl0IHJwYyhcImdzdF9pdGNfbWFya1wiLCB7IHBfYm9vazogYm9vay5ib29rX2lkLCBwX3J1bjogcnVuIH0pO1xuICAgICAgcmV0dXJuIHsgb2s6ICEhKG1rICYmIG1rLm9rKSwgZXJyb3I6IG1rICYmIG1rLmVycm9yLCBib29rOiBib29rLmJvb2tfaWQsIGl0Y01hcms6IHRydWUsIGR1ZTogbWsgJiYgbWsuZHVlLCBzcGVudE1zOiBzcGVudCwgbW9yZTogdHJ1ZSB9O1xuICAgIH1cbiAgICBjb25zdCBwaWNrID0gYXdhaXQgcnBjKFwiZ3N0X3NoYXJlX3BpY2tcIiwgeyBwX2Jvb2s6IGJvb2suYm9va19pZCwgcF9saW1pdDogbGltaXQgfSk7XG4gICAgaWYgKCFwaWNrIHx8ICFwaWNrLm9rKSByZXR1cm4geyBvazogZmFsc2UsIGVycm9yOiAocGljayAmJiBwaWNrLmVycm9yKSB8fCBcInRoZSBwaWNrIGZhaWxlZFwiIH07XG4gICAgY29uc3QgZ3VpZHM6IHN0cmluZ1tdID0gcGljay5ndWlkcyB8fCBbXTtcbiAgICBpZiAoIWd1aWRzLmxlbmd0aCkgcmV0dXJuIHsgb2s6IHRydWUsIGJvb2s6IGJvb2suYm9va19pZCwgZW50cmllczogMCwgbW9yZTogZmFsc2UgfTtcbiAgICAvLyB0aGUgY2xpZW50J3MgcmVjb3JkLCBhcyB0aGUgZW5naW5lJ3MgbW9udGggaGFzIGl0IChDTygpKVxuICAgIGNvbnN0IGNsID0gKChhd2FpdCByZXN0KFwiL3Jlc3QvdjEvY2xpZW50cz9zZWxlY3Q9aWQsZGF0YSZmaXJtX2lkPWVxLlwiICsgZW5jKFN0cmluZyhib29rLmZpcm1faWQpKSArIFwiJmlkPWVxLlwiICsgZW5jKFN0cmluZyhib29rLmNsaWVudF9pZCkpKSkgfHwgW10pWzBdO1xuICAgIGNvbnN0IHBhY2tlZCA9IGF3YWl0IHJwYyhcImdzdF9zaGFyZV9yb3dzXCIsIHsgcF9ib29rOiBib29rLmJvb2tfaWQsIHBfZ3VpZHM6IGd1aWRzIH0pO1xuICAgIGNvbnN0IHQwID0gRGF0ZS5ub3coKSwgeyBoZWFkcywgbGluZXMsIGJpbGxzIH0gPSB1bnBhY2socGFja2VkKTtcbiAgICBjb25zdCByID0gc2hhcmVzKHsgY2xpZW50OiBTdHJpbmcoYm9vay5jbGllbnRfaWQpLCBjbzogKGNsICYmIGNsLmRhdGEpIHx8IHt9LCBoZWFkcywgbGluZXMsIGJpbGxzIH0sIGtlcHQuY3R4KTtcbiAgICAvLyB3aGF0IGlzIGtlcHQgYXMgc2VlbjogdGhlIGNvcHkgYXQgdGhlIHBpY2sgKGFuIGVudHJ5IGNoYW5nZWQgc2luY2UgaXMgcGlja2VkIGFnYWluKTsgZ29uZSBmcm9tIHRoZSBjb3B5OiBmb3Jnb3R0ZW5cbiAgICBjb25zdCBzZWVuID0gQXJyYXkuaXNBcnJheShwaWNrLnNlZW4pID8gcGljay5zZWVuIDogW107XG4gICAgaWYgKHIudW5rbm93bi5sZW5ndGggfHwgKHIuaXNkTmV3IHx8IFtdKS5sZW5ndGgpIHtcbiAgICAgIC8vIGEgbGVkZ2VyIHRoZSBjb250ZXh0IGhhcyBub3QgZ290LCBvciBhIHN1cHBsaWVyIFRhbGx5IHR5cGVzIElTRCB0aGF0IGl0IGRvZXMgbm90IGxpc3QgKHJldmlldyBvZiBlZTFmZTMyYzU7IGFcbiAgICAgIC8vIHR5cGUgZ29uZSBpcyBtaWdyYXRpb24gMTgwJ3MgdmVyc2lvbik6IHRoZSBjb250ZXh0IG1hZGUgYWdhaW4gZmlyc3QgKG5vdGhpbmcga2VwdCBvZiB0aGlzIGJhdGNoKVxuICAgICAgYXdhaXQgcnBjKFwiZ3N0X3NoYXJlX2N0eF9wdXRcIiwgeyBwX2Jvb2s6IGJvb2suYm9va19pZCwgcF9ydW46IHJ1biwgcF9zdGFtcDogXCJzdGFsZTpcIiArIHN0YW1wLCBwX2VuZ2luZTogRU5HSU5FLCBwX2N0eDoga2VwdC5jdHgsIHBfbGVkZ2VyczogW10sIHBfZ3VpZHM6IFtdLCBwX2FsbDogZmFsc2UgfSk7XG4gICAgICByZXR1cm4geyBvazogdHJ1ZSwgYm9vazogYm9vay5ib29rX2lkLCBlbnRyaWVzOiAwLCB1bmtub3duOiByLnVua25vd24uc2xpY2UoMCwgMjApLCBpc2ROZXc6IChyLmlzZE5ldyB8fCBbXSkuc2xpY2UoMCwgMjApLCBtb3JlOiB0cnVlIH07XG4gICAgfVxuICAgIGNvbnN0IG1zID0gRGF0ZS5ub3coKSAtIHQwO1xuICAgIC8vIHBhcnQgQjogdGhlIGVudHJpZXMnIGRvY3VtZW50cyBhbmQgYWxsb2NhdGlvbnMgaW4gdGhlIHNhbWUgdHJhbnNhY3Rpb24gKG1pZ3JhdGlvbiAxNzEpOyB3aXRob3V0IGl0IHRoZSBzaGFyZXMgYWxvbmVcbiAgICBjb25zdCBhcmdzID0geyBwX2Jvb2s6IGJvb2suYm9va19pZCwgcF9ydW46IHJ1biwgcF9hdDogcGljay5hdCwgcF9zaGFyZXM6IHIuc2hhcmVzLCBwX3NlZW46IHNlZW4sIHBfZXJyb3JzOiByLmVycm9ycyB9O1xuICAgIGxldCBpdGMgPSB0cnVlO1xuICAgIGxldCBwdXQgPSBhd2FpdCBycGMoXCJnc3Rfc2hhcmVfcHV0X2l0Y1wiLCBPYmplY3QuYXNzaWduKHsgcF9kb2NzOiByLmRvY3MgfSwgYXJncykpLmNhdGNoKChlOiBhbnkpID0+IHsgaWYgKGUgJiYgZS5zdGF0dXMgPT09IDQwNCkgeyBpdGMgPSBmYWxzZTsgcmV0dXJuIG51bGw7IH0gdGhyb3cgZTsgfSk7XG4gICAgaWYgKCFpdGMpIHtcbiAgICAgIHB1dCA9IGF3YWl0IHJwYyhcImdzdF9zaGFyZV9wdXRcIiwgYXJncyk7XG4gICAgICAvLyB0aGUgYm9vayBtYXJrZWQsIHlldCB0aGUgcHV0IHdpdGggZG9jdW1lbnRzIG5vdCBmb3VuZCAoYSBzY2hlbWEgY2FjaGUgdGhhdCBkaWQgbm90IGtub3cgMTcxIHlldCk6IHRoZSBtYXJrIHRha2VuXG4gICAgICAvLyBhd2F5LCBzbyB0aGUgbmV4dCBydW4gbWFrZXMgZXZlcnkgZW50cnkgZHVlIGFnYWluIG9uY2UgdGhlIHB1dCBpcyBmb3VuZFxuICAgICAgaWYgKG1hcmtlZCA9PT0gdHJ1ZSkgYXdhaXQgcnBjKFwiZ3N0X2l0Y191bm1hcmtcIiwgeyBwX2Jvb2s6IGJvb2suYm9va19pZCB9KS5jYXRjaCgoKSA9PiBudWxsKTtcbiAgICB9XG4gICAgcmV0dXJuIHsgb2s6ICEhKHB1dCAmJiBwdXQub2spLCBlcnJvcjogcHV0ICYmIHB1dC5lcnJvciwgYm9vazogYm9vay5ib29rX2lkLCBlbnRyaWVzOiBzZWVuLmxlbmd0aCwgc2hhcmVzOiByLnNoYXJlcy5sZW5ndGgsIGRvY3M6IGl0YyA/IHIuZG9jcy5sZW5ndGggOiAwLCBpdGMsIGVycm9yczogci5lcnJvcnMubGVuZ3RoLCBtb250aHM6IHB1dCAmJiBwdXQubW9udGhzLCBtcywgc3BlbnRNczogc3BlbnQsIG1vcmU6ICEhcGljay5tb3JlIH07XG4gIH1cbiAgLy8geW0gXCJcIiAodGhlIHRpbWVyJ3MgbmlnaHRseSBydW4pOiBldmVyeSBtb250aCB0aGUgYm9vayBoYXMgc3VtcyBmb3IsIGVhY2ggcmVnaXN0cmF0aW9uIGFuZCBhbGwsIGFzIGZhciBhcyB0aGUgcnVuJ3NcbiAgLy8gdGltZSBnb2VzICh0aGUgbW9udGhzIGxlZnQgc2FpZCBpbiB0aGUgbGFzdCByb3cncyBub3RlcylcbiAgYXN5bmMgZnVuY3Rpb24gc2hhcmVQYXJpdHkoaWQ6IHN0cmluZywgeW06IHN0cmluZywgcmVnOiBzdHJpbmcsIHJ1bjogc3RyaW5nKSB7XG4gICAgc3BlbnQgPSAwO1xuICAgIGF3YWl0IHVzZVRheFJhdGVzKChwOiBzdHJpbmcpID0+IHJlc3QocCkpO1xuICAgIGNvbnN0IGJvb2sgPSBhd2FpdCBib29rT2YoaWQpO1xuICAgIGlmICghYm9vayB8fCAhYm9vay5jbGllbnRfaWQpIHJldHVybiB7IG9rOiBmYWxzZSwgZXJyb3I6IFwibm8gc3VjaCBib29rXCIgfTtcbiAgICBjb25zdCBnYXRlID0gYXdhaXQgZmlybUdhdGUodmlhUmVzdChyZXN0LCBTRVJWSUNFKSwgU3RyaW5nKGJvb2suZmlybV9pZCksIFN0cmluZyhib29rLmNsaWVudF9pZCkpO1xuICAgIGlmIChnYXRlKSByZXR1cm4geyBvazogZmFsc2UsIGtpbmQ6IFwiZ2F0ZVwiLCByZWFzb246IGdhdGUucmVhc29uLCBlcnJvcjogZ2F0ZS5lcnJvciB9O1xuICAgIGxldCBhc2tzOiBbc3RyaW5nLCBzdHJpbmddW10gPSBbW3ltLCByZWddXTtcbiAgICAvLyBwYXJ0IEIgKG1pZ3JhdGlvbiAxNzEpOiB0aGUgcmVnaXN0cmF0aW9ucycgbW9udGhzIHdob3NlIHRhYmxlcyA0LCA1IGFuZCA2IGFyZSB0byBiZSBjaGVja2VkICh0aGUgbW9udGggYXNrZWQ7IHRoZVxuICAgIC8vIG5pZ2h0J3MgcnVuOiB0aG9zZSB0aGlzIGVuZ2luZSBoYXMgbm90IGNoZWNrZWQgaW4gdGhlIGxhc3QgMjAgaG91cnMpLCBhbmQgdGhlIGJvb2sncyB5ZWFycyBmb3IgdGhlaXIgMkIgbWF0Y2hpbmdcbiAgICBsZXQgaXRjV2FudDogW3N0cmluZywgc3RyaW5nXVtdID0geW0gJiYgcmVnID8gW1t5bSwgcmVnXV0gOiBbXSwgZnlzOiBzdHJpbmdbXSA9IFtdO1xuICAgIGNvbnN0IGZ5T2ZZbSA9IChtOiBzdHJpbmcpID0+IHsgY29uc3QgeSA9ICttLnNsaWNlKDAsIDQpLCBtbyA9ICttLnNsaWNlKDQsIDYpLCBzMCA9IG1vID49IDQgPyB5IDogeSAtIDE7IHJldHVybiBzMCArIFwiLVwiICsgU3RyaW5nKChzMCArIDEpICUgMTAwKS5wYWRTdGFydCgyLCBcIjBcIik7IH07XG4gICAgY29uc3Qgc2luY2UgPSBuZXcgRGF0ZShEYXRlLm5vdygpIC0gMjAgKiAzNjAwICogMTAwMCkudG9JU09TdHJpbmcoKTtcbiAgICBjb25zdCBjaGVja2VkID0gYXN5bmMgKGNhbGM6IHN0cmluZykgPT4gbmV3IFNldCgoKChhd2FpdCByZXN0KFwiL3Jlc3QvdjEvY2FsY19wYXJpdHk/c2VsZWN0PXltLHJlZyZjYWxjPWVxLlwiICsgY2FsYyArIFwiJmJvb2tfaWQ9ZXEuXCIgKyBlbmMoYm9vay5ib29rX2lkKSArIFwiJmVuZ2luZT1lcS5cIiArIGVuYyhFTkdJTkUpICtcbiAgICAgIFwiJm9rPW5vdC5pcy5udWxsJmF0PWd0ZS5cIiArIGVuYyhzaW5jZSkpKSB8fCBbXSkgYXMgYW55W10pLm1hcCgoZCkgPT4gU3RyaW5nKGQueW0pICsgXCJ8XCIgKyBTdHJpbmcoZC5yZWcgfHwgXCJcIikpKTtcbiAgICBpZiAoIXltKSB7XG4gICAgICBjb25zdCBtcyA9ICgoYXdhaXQgcmVzdChcIi9yZXN0L3YxL2dzdF9tb250aD9zZWxlY3Q9eW0scmVnJmJvb2tfaWQ9ZXEuXCIgKyBlbmMoYm9vay5ib29rX2lkKSArIFwiJm9yZGVyPXltXCIpKSB8fCBbXSkgYXMgYW55W107XG4gICAgICBjb25zdCB5bXMgPSBBcnJheS5mcm9tKG5ldyBTZXQobXMubWFwKChtKSA9PiBTdHJpbmcobS55bSkpKSkuc29ydCgpLCByZWdzID0gQXJyYXkuZnJvbShuZXcgU2V0KG1zLm1hcCgobSkgPT4gU3RyaW5nKG0ucmVnKSkuZmlsdGVyKEJvb2xlYW4pKSkuc29ydCgpO1xuICAgICAgYXNrcyA9IHltcy5mbGF0TWFwKChtKSA9PiBbW20sIFwiXCJdIGFzIFtzdHJpbmcsIHN0cmluZ11dLmNvbmNhdChyZWdzLm1hcCgoZykgPT4gW20sIGddIGFzIFtzdHJpbmcsIHN0cmluZ10pKSk7XG4gICAgICAvLyB0aGUgbmlnaHQncyBsYXRlciBydW5zIGdvIG9uIHdoZXJlIHRoZSBsYXN0IG9uZSBzdG9wcGVkOiBhIG1vbnRoIGFuZCByZWdpc3RyYXRpb24gdGhpcyBlbmdpbmUgY2hlY2tlZCBpbiB0aGVcbiAgICAgIC8vIGxhc3QgMjAgaG91cnMgKG9rIHRydWUgb3IgZmFsc2UsIG5vdCBhIHNraXApIGlzIG5vdCBjaGVja2VkIGFnYWluICgxMi1Ob3YtMjAyNjogb25lIHJ1bidzIDEuNSBzIGNvdmVycyBhIGZldyBtb250aHMpXG4gICAgICBjb25zdCBzZWVuID0gYXdhaXQgY2hlY2tlZChcImdzdC1zaGFyZVwiKTtcbiAgICAgIGFza3MgPSBhc2tzLmZpbHRlcigoW20sIGddKSA9PiAhc2Vlbi5oYXMobSArIFwifFwiICsgZykpO1xuICAgICAgY29uc3Qgc2Vlbkl0YyA9IGF3YWl0IGNoZWNrZWQoXCJnc3QtaXRjXCIpLmNhdGNoKCgpID0+IG5ldyBTZXQ8c3RyaW5nPigpKTtcbiAgICAgIGl0Y1dhbnQgPSB5bXMuZmxhdE1hcCgobSkgPT4gcmVncy5tYXAoKGcpID0+IFttLCBnXSBhcyBbc3RyaW5nLCBzdHJpbmddKSkuZmlsdGVyKChbbSwgZ10pID0+ICFzZWVuSXRjLmhhcyhtICsgXCJ8XCIgKyBnKSk7XG4gICAgICBmeXMgPSBBcnJheS5mcm9tKG5ldyBTZXQoeW1zLm1hcChmeU9mWW0pKSkuc29ydCgpO1xuICAgIH0gZWxzZSBmeXMgPSBbZnlPZlltKHltKV07XG4gICAgY29uc3Qgc2tpcCA9IGFzeW5jICh3aHk6IHN0cmluZywgbGVmdDogW3N0cmluZywgc3RyaW5nXVtdKSA9PiB7XG4gICAgICBmb3IgKGNvbnN0IFttLCBnXSBvZiBsZWZ0LnNsaWNlKDAsIDEpKSBhd2FpdCBycGMoXCJnc3RfcGFyaXR5X3B1dFwiLCB7IHBfYm9vazogYm9vay5ib29rX2lkLCBwX3ltOiBtLCBwX3JlZzogZywgcF9lbmdpbmU6IEVOR0lORSwgcF9vazogbnVsbCwgcF9tYXg6IDAsIHBfZGlmZnM6IFtdLFxuICAgICAgICBwX25vdGVzOiB7IHNraXBwZWQ6IHdoeSwgbGVmdDogbGVmdC5sZW5ndGgsIHNwZW50TXM6IHNwZW50IH0gfSk7XG4gICAgICByZXR1cm4geyBvazogdHJ1ZSwgYm9vazogYm9vay5ib29rX2lkLCBza2lwcGVkOiB3aHksIGxlZnQ6IGxlZnQubGVuZ3RoIH07XG4gICAgfTtcbiAgICBjb25zdCBpdGNPbiA9IGl0Y1dhbnQubGVuZ3RoID4gMCAmJiAoYXdhaXQgcnBjKFwiZ3N0X2l0Y19yZWFkeVwiLCB7fSkuY2F0Y2goKCkgPT4gZmFsc2UpKSA9PT0gdHJ1ZTtcbiAgICBpZiAoIWFza3MubGVuZ3RoICYmICFpdGNPbikgcmV0dXJuIHsgb2s6IHRydWUsIGJvb2s6IGJvb2suYm9va19pZCwgY2hlY2tlZDogMCB9O1xuICAgIGNvbnN0IHsgcm93cyB9ID0gYXdhaXQgd2hvbGVCb29rKGJvb2ssIGl0Y09uID8gZnlzIDogdW5kZWZpbmVkKTtcbiAgICBjb25zdCBpdGNTa2lwID0gYXN5bmMgKG06IHN0cmluZywgZzogc3RyaW5nLCB3aHk6IHN0cmluZywgZXh0cmE/OiBhbnkpID0+IHsgYXdhaXQgcnBjKFwiZ3N0X2l0Y19wYXJpdHlfcHV0XCIsIHsgcF9ib29rOiBib29rLmJvb2tfaWQsIHBfeW06IG0sIHBfcmVnOiBnLCBwX2VuZ2luZTogRU5HSU5FLCBwX29rOiBudWxsLCBwX21heDogMCwgcF9kaWZmczogW10sXG4gICAgICBwX25vdGVzOiBPYmplY3QuYXNzaWduKHsgc2tpcHBlZDogd2h5LCBsZWZ0OiBpdGNXYW50Lmxlbmd0aCwgc3BlbnRNczogc3BlbnQgfSwgZXh0cmEgfHwge30pIH0pLmNhdGNoKCgpID0+IG51bGwpOyByZXR1cm4geyBjaGVja2VkOiAwLCBza2lwcGVkOiB3aHkgfTsgfTtcbiAgICBpZiAoc3BlbnQgPiBTSEFSRV9CVURHRVQgKiAwLjcpIHtcbiAgICAgIGNvbnN0IHdoeSA9IFwicmVhZGluZyB0aGUgYm9vayB0b29rIFwiICsgc3BlbnQgKyBcIiBtcyBvZiB0aGUgcnVuJ3MgXCIgKyBTSEFSRV9CVURHRVQ7XG4gICAgICBpZiAoaXRjT24pIGF3YWl0IGl0Y1NraXAoaXRjV2FudFswXVswXSwgaXRjV2FudFswXVsxXSwgd2h5KTtcbiAgICAgIHJldHVybiBhc2tzLmxlbmd0aCA/IGF3YWl0IHNraXAod2h5LCBhc2tzKSA6IHsgb2s6IHRydWUsIGJvb2s6IGJvb2suYm9va19pZCwgc2tpcHBlZDogd2h5LCBjaGVja2VkOiAwIH07XG4gICAgfVxuICAgIGNvbnN0IHQwID0gRGF0ZS5ub3coKSwgdXNlZCA9ICgpID0+IHNwZW50ICsgRGF0ZS5ub3coKSAtIHQwO1xuICAgIGxldCBiOiBhbnkgPSBudWxsLCBkb25lID0gMCwgc2FtZSA9IDAsIGZpcnN0OiBhbnkgPSBudWxsO1xuICAgIGNvbnN0IGtlcHQgPSAoYXdhaXQgcnBjKFwiZ3N0X3NoYXJlX2N0eF9nZXRcIiwgeyBwX2Jvb2s6IGJvb2suYm9va19pZCB9KSkgfHwgbnVsbDtcbiAgICBmb3IgKGxldCBrID0gMDsgayA8IGFza3MubGVuZ3RoOyBrKyspIHtcbiAgICAgIGlmIChrICYmIHVzZWQoKSA+IFNIQVJFX0JVREdFVCkgcmV0dXJuIE9iamVjdC5hc3NpZ24oYXdhaXQgc2tpcChcIm92ZXIgdGhlIHJ1bidzIHRpbWUgYWZ0ZXIgXCIgKyBkb25lICsgXCIgY2hlY2tzXCIsIGFza3Muc2xpY2UoaykpLCB7IGNoZWNrZWQ6IGRvbmUsIHNhbWUgfSk7XG4gICAgICBjb25zdCBbbSwgZ10gPSBhc2tzW2tdLCBlID0gZW5naW5lTW9udGgocm93cywgbSwgZywgYiA/IHsgYm9va3M6IGIgfSA6IHVuZGVmaW5lZCk7IGIgPSBlLmJvb2tzO1xuICAgICAgY29uc3QgbW9udGggPSAoKGF3YWl0IHJwYyhcImdzdF9tb250aF9nZXRcIiwgeyBwX2Jvb2s6IGJvb2suYm9va19pZCwgcF95bTogbSB9KSkgfHwgW10pIGFzIGFueVtdO1xuICAgICAgY29uc3QgYyA9IGNvbXBhcmUoZS5zdW1zLCBjbG91ZFN1bXMobW9udGgsIGcpKSwgaGVhZCA9IG1vbnRoLmZpbmQoKHgpID0+IHguc2VjID09PSBcIipcIik7XG4gICAgICBjb25zdCBub3RlcyA9IHsgc3RhdHVzOiBoZWFkID8gaGVhZC5zdGF0dXMgOiBcIm5vbmVcIiwgbWFya2V0OiBlLm1hcmtldCwgbXM6IHVzZWQoKSB9O1xuICAgICAgYXdhaXQgcnBjKFwiZ3N0X3Bhcml0eV9wdXRcIiwgeyBwX2Jvb2s6IGJvb2suYm9va19pZCwgcF95bTogbSwgcF9yZWc6IGcsIHBfZW5naW5lOiBFTkdJTkUsIHBfb2s6IGMub2ssIHBfbWF4OiBjLm1heCwgcF9kaWZmczogYy5kaWZmcy5zbGljZSgwLCA1MDApLCBwX25vdGVzOiBub3RlcyB9KTtcbiAgICAgIGRvbmUrKzsgaWYgKGMub2spIHNhbWUrKzsgZWxzZSBpZiAoIWZpcnN0KSBmaXJzdCA9IHsgeW06IG0sIHJlZzogZywgZGlmZnM6IGMuZGlmZnMuc2xpY2UoMCwgNSkgfTtcbiAgICB9XG4gICAgLy8gcGFydCBCOiB0YWJsZXMgNCwgNSBhbmQgNiwgdGhlIG1vbnRoIHN0ZXAgYWdhaW5zdCB0b2RheSdzIGVuZ2luZSwgb25lIG1vbnRoIGEgcnVuIChkZXBzLml0Y01heCksIHdpdGhpbiB0aGUgcnVuJ3NcbiAgICAvLyB0aW1lIChyZXZpZXcgb2YgOGJhMzU3ODhkLCBNMik6IG92ZXIgaGFsZiBvZiBpdCBzcGVudCwgb3IgbW9yZSBkb2N1bWVudHMgdGhhbiBhIHJ1biByZWFkcyAoZGVwcy5pdGNEb2NzKSwga2VwdCBhc1xuICAgIC8vIG5vdCBjaGVja2VkIChvayBudWxsLCBub3Rlcy5za2lwcGVkKSBhbmQgbGVmdCB0byB0aGUgbmV4dCBydW4uIFRoZSBuaWdodCdzIHJ1biB0YWtlcyB0aGUgZmlyc3QgbW9udGggb2YgdGhlIGJvb2tcbiAgICAvLyB0aGF0IGlzIGFza2VkIG9yIHdob3NlIGNoZWNrIHdhcyBub3Qga2VwdCAodGhlIG1vbnRocyBiZWZvcmUgaXQgYWxsIGtlcHQ6IHRvZGF5J3MgZW5naW5lIHN0YXJ0cyBmcm9tIHRoZWlyIDNCc1xuICAgIC8vIChyZWYpIGFuZCB0aGUgbW9udGggc3RlcCBmcm9tIHRoZWlyIGNhcnJpZWQgY3JlZGl0LCBzbyBhIHJ1biB3b3JrcyBvbmUgbW9udGggb3V0LCBuZXZlciB0aGUgeWVhciBhZ2Fpbik7IGEgbW9udGhcbiAgICAvLyBhc2tlZCBieSBuYW1lIHRha2VzIHRoZSBtb250aHMgYmVmb3JlIGZyb20gd2hhdCBpcyBrZXB0LCBlbHNlIHdvcmtzIHRoZW0gb3V0LiBXaGF0IGEgY2hlY2sgd29ya2VkIG91dCBpcyBrZXB0XG4gICAgLy8gKGdzdF9pdGNfbW9udGgpIG9ubHkgd2hlbiBldmVyeSBtb250aCB1cCB0byBpdCBpcyBmcmVzaCAoTTMpXG4gICAgbGV0IGl0YzogYW55ID0gbnVsbDtcbiAgICBpZiAoaXRjT24pIGl0YyA9IGF3YWl0IChhc3luYyAoKSA9PiB7XG4gICAgICBjb25zdCB3YW50ID0gaXRjV2FudC5zbGljZSgpLCByZWdzVyA9IEFycmF5LmZyb20obmV3IFNldCh3YW50Lm1hcCgoWywgZ10pID0+IGcpKSkuc29ydCgpLCBvdXQ6IGFueSA9IHsgY2hlY2tlZDogMCwgc2FtZU46IDAsIGZpcnN0OiBudWxsLCBza2lwcGVkOiBudWxsIH07XG4gICAgICBpZiAoIWtlcHQgfHwgIWtlcHQuY3R4KSByZXR1cm4gT2JqZWN0LmFzc2lnbihvdXQsIHsgc2tpcHBlZDogXCJubyBjb250ZXh0IHlldFwiIH0pO1xuICAgICAgY29uc3QgdmVyc2lvbiA9IFN0cmluZyhhd2FpdCBycGMoXCJnc3RfY2FsY192ZXJzaW9uXCIsIHsgcF9ib29rOiBib29rLmJvb2tfaWQsIHBfY2xpZW50OiBTdHJpbmcoYm9vay5jbGllbnRfaWQpIH0pLmNhdGNoKCgpID0+IFwiXCIpIHx8IFwiXCIpO1xuICAgICAgZm9yIChjb25zdCBnIG9mIHJlZ3NXKSB7XG4gICAgICAgIGlmIChvdXQuY2hlY2tlZCA+PSBJVENfTUFYKSBicmVhaztcbiAgICAgICAgY29uc3Qgd2FudEcgPSB3YW50LmZpbHRlcigoWywgeF0pID0+IHggPT09IGcpLm1hcCgoW21dKSA9PiBtKS5zb3J0KCk7XG4gICAgICAgIGlmICh1c2VkKCkgPiBTSEFSRV9CVURHRVQgKiAwLjUpIHJldHVybiBPYmplY3QuYXNzaWduKG91dCwgYXdhaXQgaXRjU2tpcCh3YW50R1swXSwgZywgXCJvdmVyIHRoZSBydW4ncyB0aW1lIGJlZm9yZSBwYXJ0IEIgKFwiICsgdXNlZCgpICsgXCIgbXMpXCIpLCB7IGNoZWNrZWQ6IG91dC5jaGVja2VkIH0pO1xuICAgICAgICBsZXQgaW5wOiBhbnk7XG4gICAgICAgIHRyeSB7IGlucCA9IChhd2FpdCBycGMoXCJnc3RfaXRjX2lucHV0c1wiLCB7IHBfYm9vazogYm9vay5ib29rX2lkLCBwX3JlZzogZywgcF9lbmdpbmU6IEVOR0lORSwgcF92ZXJzaW9uOiB2ZXJzaW9uIH0pKSB8fCB7fTsgfVxuICAgICAgICBjYXRjaCAoZXJyKSB7IGF3YWl0IGl0Y1NraXAod2FudEdbMF0sIGcsIFN0cmluZygoZXJyIGFzIEVycm9yKT8ubWVzc2FnZSB8fCBlcnIpLnNsaWNlKDAsIDMwMCkpOyBjb250aW51ZTsgfVxuICAgICAgICBjb25zdCBkb2NzTiA9IChpbnAuZG9jcyB8fCBbXSkubGVuZ3RoO1xuICAgICAgICBpZiAoZG9jc04gPiBJVENfRE9DUykgeyBhd2FpdCBpdGNTa2lwKHdhbnRHWzBdLCBnLCBcInRvbyBtYW55IGRvY3VtZW50cyBmb3Igb25lIHJ1biAoXCIgKyBkb2NzTiArIFwiKVwiKTsgb3V0LnNraXBwZWQgPSBcImRvY3VtZW50c1wiOyBjb250aW51ZTsgfVxuICAgICAgICBpZiAodXNlZCgpID4gU0hBUkVfQlVER0VUICogMC42KSByZXR1cm4gT2JqZWN0LmFzc2lnbihvdXQsIGF3YWl0IGl0Y1NraXAod2FudEdbMF0sIGcsIFwib3ZlciB0aGUgcnVuJ3MgdGltZSBhZnRlciByZWFkaW5nIHBhcnQgQidzIGlucHV0cyAoXCIgKyB1c2VkKCkgKyBcIiBtcylcIiksIHsgY2hlY2tlZDogb3V0LmNoZWNrZWQgfSk7XG4gICAgICAgIGNvbnN0IGNhcnJ5ID0gaW5wLmNhcnJ5IHx8IHt9LCByZWZzID0gaW5wLnJlZnMgfHwge30sIGhhcyA9IChtOiBzdHJpbmcpID0+ICEhKGNhcnJ5W21dICYmIHJlZnNbbV0pO1xuICAgICAgICBjb25zdCBtb250aHM6IHN0cmluZ1tdID0gW107IGZvciAobGV0IHggPSBTdHJpbmcoaW5wLmZpcnN0IHx8IFwiXCIpOyB4ICYmIHggPD0gU3RyaW5nKGlucC5sYXN0IHx8IFwiXCIpICYmIG1vbnRocy5sZW5ndGggPCAyNDA7IHggPSBuZXh0WW0oeCkpIG1vbnRocy5wdXNoKHgpO1xuICAgICAgICBjb25zdCBsYXN0ID0gd2FudEdbd2FudEcubGVuZ3RoIC0gMV07XG4gICAgICAgIGNvbnN0IG0gPSB5bSA/IHltIDogbW9udGhzLmZpbmQoKHgpID0+IHggPD0gbGFzdCAmJiAod2FudEcuaW5jbHVkZXMoeCkgfHwgIWhhcyh4KSkpO1xuICAgICAgICBpZiAoIW0pIGNvbnRpbnVlO1xuICAgICAgICB0cnkge1xuICAgICAgICAgIGNvbnN0IGkgPSBtb250aHMuaW5kZXhPZihtKSwgcHJldktlcHQgPSBpIDw9IDAgfHwgaGFzKG1vbnRoc1tpIC0gMV0pO1xuICAgICAgICAgIGNvbnN0IGtSZWZzOiBSZWNvcmQ8c3RyaW5nLCBhbnk+ID0ge307IE9iamVjdC5rZXlzKHJlZnMpLmZvckVhY2goKGspID0+IHsgaWYgKGsgPCBtICYmIGNhcnJ5W2tdKSBrUmVmc1trXSA9IHJlZnNba107IH0pO1xuICAgICAgICAgIC8vIHRoZSBvdXR3YXJkIG1vbnRoLWxldmVsIHBhcnRzIHRoZSBtb250aCBzdGVwIG5lZWRzOiBpdHMgcXVhcnRlcidzIG1vbnRocyB3aGVuIHRoZSBtb250aCBiZWZvcmUgaXMga2VwdFxuICAgICAgICAgIGNvbnN0IG91dEZyb20gPSBwcmV2S2VwdCAmJiBpID49IDIgPyBtb250aHNbaSAtIDJdIDogXCJcIjtcbiAgICAgICAgICBjb25zdCByZWYgPSBlbmdpbmVJdGMocm93cywgZywgW21dLCB7IGJvb2tzOiBiIHx8IHVuZGVmaW5lZCwga2VwdDoga1JlZnMsIG91dEZyb20gfSk7XG4gICAgICAgICAgYiA9IGIgfHwgcmVmLmJvb2tzO1xuICAgICAgICAgIGNvbnN0IGNsID0gaXRjTW9udGhzKHsgY2xpZW50OiBTdHJpbmcoYm9vay5jbGllbnRfaWQpLCBjbzogcm93cy5jbywgaXRlbXM6IHJvd3MuaXRlbXMsIGN0eDoga2VwdC5jdHgsIHNhbGVzOiByb3dzLnNhbGVzLCBzYWxlc1NlZW46IHJvd3Muc2FsZXNTZWVuLCBydW5zOiByb3dzLnJ1bnMsIGZpcnN0OiBpbnAuZmlyc3QsIGxhc3Q6IGlucC5sYXN0LCBnc3RpbnM6IGlucC5nc3RpbnMgfHwgW10sXG4gICAgICAgICAgICBtb250aHM6IGlucC5tb250aHMgfHwge30sIGRvY3M6IGlucC5kb2NzIHx8IFtdLCBiaWxsczogaW5wLmJpbGxzIHx8IFtdLCBtb3ZlczogaW5wLm1vdmVzIHx8IHt9LCBjYXJyeSwgb3V0OiByZWYub3V0IH0sIGcsIFttXSkubW9udGhzWzBdO1xuICAgICAgICAgIGNvbnN0IGljID0gaXRjQ29tcGFyZShyZWYubW9udGhzW21dLCBjbC5yZXN1bHQpLCBzdGFsZSA9IE9iamVjdC5rZXlzKGlucC5zdGF0dXMgfHwge30pLmZpbHRlcigoeCkgPT4geCA8PSBtICYmIGlucC5zdGF0dXNbeF0gIT09IFwiZnJlc2hcIikuc29ydCgpO1xuICAgICAgICAgIGF3YWl0IHJwYyhcImdzdF9pdGNfcGFyaXR5X3B1dFwiLCB7IHBfYm9vazogYm9vay5ib29rX2lkLCBwX3ltOiBtLCBwX3JlZzogZywgcF9lbmdpbmU6IEVOR0lORSwgcF9vazogaWMub2ssIHBfbWF4OiBpYy5tYXgsIHBfZGlmZnM6IGljLmRpZmZzLnNsaWNlKDAsIDUwMCksXG4gICAgICAgICAgICBwX25vdGVzOiB7IHRhYmxlczogaWMudGFibGVzLCBzdGFsZSwga2VwdDogIXN0YWxlLmxlbmd0aCwgb3V0OiBcIjMuMSdzIGFkdmFuY2VzLCBhbWVuZG1lbnRzIGFuZCBjdXN0b21lcnMnIElNUyBmcm9tIHRvZGF5J3MgZW5naW5lXCIsIGNhcnJ5S2VwdDogT2JqZWN0LmtleXMoY2FycnkpLmxlbmd0aCwgcmVmc0tlcHQ6IE9iamVjdC5rZXlzKGtSZWZzKS5sZW5ndGgsXG4gICAgICAgICAgICAgIGRvY3M6IGRvY3NOLCBsZWZ0OiB3YW50Lmxlbmd0aCAtIDEsIG1zOiB1c2VkKCkgfSB9KTtcbiAgICAgICAgICBpZiAoIXN0YWxlLmxlbmd0aCkgYXdhaXQgcnBjKFwiZ3N0X2l0Y19tb250aF9wdXRcIiwgeyBwX2Jvb2s6IGJvb2suYm9va19pZCwgcF95bTogbSwgcF9yZWc6IGcsIHBfZW5naW5lOiBFTkdJTkUsIHBfdmVyc2lvbjogdmVyc2lvbiwgcF9jYXJyeTogY2wuY2FycnksIHBfcmVzdWx0OiBjbC5yZXN1bHQsIHBfcmVmOiByZWYubW9udGhzW21dIH0pO1xuICAgICAgICAgIG91dC5jaGVja2VkKys7IGlmIChpYy5vaykgb3V0LnNhbWVOKys7IGVsc2UgaWYgKCFvdXQuZmlyc3QpIG91dC5maXJzdCA9IHsgeW06IG0sIHJlZzogZywgZGlmZnM6IGljLmRpZmZzLnNsaWNlKDAsIDUpIH07XG4gICAgICAgIH0gY2F0Y2ggKGVycikge1xuICAgICAgICAgIGF3YWl0IGl0Y1NraXAobSwgZywgU3RyaW5nKChlcnIgYXMgRXJyb3IpPy5tZXNzYWdlIHx8IGVycikuc2xpY2UoMCwgMzAwKSk7XG4gICAgICAgIH1cbiAgICAgIH1cbiAgICAgIHJldHVybiBPYmplY3QuYXNzaWduKG91dCwgeyBzYW1lOiBvdXQuc2FtZU4gPT09IG91dC5jaGVja2VkIH0pO1xuICAgIH0pKCk7XG4gICAgLy8gdGhlIGNvbnRleHQgdGhlIHNoYXJlcyB3ZXJlIG1hZGUgb24gYWdhaW5zdCB0aGUgd2hvbGUgYm9vaydzIG5vdyAodGhlIHNhbWUgdmVyc2lvbjogYSBndWVzcyBtb3ZlZCB3aXRoIHRoZSBlbnRyaWVzKVxuICAgIGxldCBkcmlmdDogYW55ID0gbnVsbDtcbiAgICBpZiAoYiAmJiBrZXB0ICYmIGtlcHQuY3R4ICYmIGtlcHQuZW5naW5lID09PSBFTkdJTkUpIHtcbiAgICAgIGNvbnN0IG5vdyA9IGN0eE9mKGIpLCBkID0gY3R4RGlmZihrZXB0LmN0eCwgbm93KTtcbiAgICAgIGlmIChkLmFsbCB8fCBkLmxlZGdlcnMubGVuZ3RoIHx8IGQuZ3VpZHMubGVuZ3RoKSB7XG4gICAgICAgIGRyaWZ0ID0geyBhbGw6IGQuYWxsLCBsZWRnZXJzOiBkLmxlZGdlcnMuc2xpY2UoMCwgNTApLCBndWlkczogZC5ndWlkcy5zbGljZSgwLCA1MCkgfTtcbiAgICAgICAgYXdhaXQgcnBjKFwiZ3N0X3NoYXJlX2N0eF9wdXRcIiwgeyBwX2Jvb2s6IGJvb2suYm9va19pZCwgcF9ydW46IHJ1biwgcF9zdGFtcDoga2VwdC5zdGFtcCwgcF9lbmdpbmU6IEVOR0lORSwgcF9jdHg6IG5vdywgcF9sZWRnZXJzOiBkLmxlZGdlcnMsIHBfZ3VpZHM6IGQuZ3VpZHMsIHBfYWxsOiBkLmFsbCB9KTtcbiAgICAgIH1cbiAgICB9XG4gICAgcmV0dXJuIHsgb2s6IHRydWUsIGJvb2s6IGJvb2suYm9va19pZCwgeW0sIHJlZywgY2hlY2tlZDogZG9uZSwgc2FtZTogc2FtZSA9PT0gZG9uZSwgc2FtZU46IHNhbWUsIGZpcnN0LCBkcmlmdCwgaXRjLCBtczogdXNlZCgpIH07XG4gIH1cblxuICAgIHJldHVybiB7IHJlc3QsIHJwYywga2ljaywgd2FybSwgc2hhcmVTd2VlcCwgc2hhcmVQYXJpdHksIHVuZGVyTGVhc2UgfTtcbiAgfTtcblxuICByZXR1cm4gYXN5bmMgKHJlcTogUmVxdWVzdCk6IFByb21pc2U8UmVzcG9uc2U+ID0+IHtcbiAgICBjb25zdCBjb3JzID0gY29yc0ZvcihyZXEpO1xuICAgIGNvbnN0IHsgcmVzdCwgcnBjLCBraWNrLCB3YXJtLCBzaGFyZVN3ZWVwLCBzaGFyZVBhcml0eSwgdW5kZXJMZWFzZSB9ID0gcGVyKCk7XG4gICAgY29uc3QgcmVwbHkgPSAoY29kZTogbnVtYmVyLCBib2R5OiB1bmtub3duKSA9PiBuZXcgUmVzcG9uc2UoSlNPTi5zdHJpbmdpZnkoYm9keSksIHsgc3RhdHVzOiBjb2RlLCBoZWFkZXJzOiB7IC4uLmNvcnMsIFwiQ29udGVudC1UeXBlXCI6IFwiYXBwbGljYXRpb24vanNvblwiIH0gfSk7XG4gICAgdHJ5IHtcbiAgICAgIGlmIChyZXEubWV0aG9kID09PSBcIk9QVElPTlNcIikgcmV0dXJuIG5ldyBSZXNwb25zZShcIm9rXCIsIHsgaGVhZGVyczogY29ycyB9KTtcbiAgICAgIGlmIChyZXEubWV0aG9kICE9PSBcIlBPU1RcIikgcmV0dXJuIHJlcGx5KDQwNSwgeyBvazogZmFsc2UsIGVycm9yOiBcIlBPU1Qgb25seVwiIH0pO1xuICAgICAgbGV0IGJvZHk6IGFueTtcbiAgICAgIHRyeSB7IGJvZHkgPSBhd2FpdCByZXEuanNvbigpOyB9IGNhdGNoIHsgcmV0dXJuIHJlcGx5KDQwMCwgeyBvazogZmFsc2UsIGVycm9yOiBcIkJhZCByZXF1ZXN0XCIgfSk7IH1cbiAgICAgIGNvbnN0IGp3dCA9IChyZXEuaGVhZGVycy5nZXQoXCJBdXRob3JpemF0aW9uXCIpIHx8IFwiXCIpLnJlcGxhY2UoL15CZWFyZXJcXHMrL2ksIFwiXCIpO1xuICAgICAgY29uc3QgYWN0aW9uID0gU3RyaW5nKGJvZHk/LmFjdGlvbiB8fCBcIlwiKTtcbiAgICAgIGlmIChhY3Rpb24gPT09IFwid2FybVwiKSB7XG4gICAgICAgIGNvbnN0IGNrID0gcmVxLmhlYWRlcnMuZ2V0KFwieC1jcm9uLWtleVwiKSB8fCBcIlwiO1xuICAgICAgICBjb25zdCBpbnNpZGUgPSAoU0VSVklDRSAmJiBqd3QgPT09IFNFUlZJQ0UpIHx8IChjayAmJiAoYXdhaXQgcnBjKFwiZ3N0X2Nyb25fb2tcIiwgeyBrOiBjayB9KS5jYXRjaCgoKSA9PiBmYWxzZSkpID09PSB0cnVlKTtcbiAgICAgICAgaWYgKCFpbnNpZGUpIHJldHVybiByZXBseSg0MDEsIHsgb2s6IGZhbHNlLCBlcnJvcjogXCJOb3QgYWxsb3dlZC5cIiB9KTtcbiAgICAgICAgcmV0dXJuIHJlcGx5KDIwMCwgYXdhaXQgd2FybSgpKTtcbiAgICAgIH1cbiAgICAgIGlmIChhY3Rpb24gPT09IFwic2hhcmVfc3dlZXBcIiB8fCBhY3Rpb24gPT09IFwic2hhcmVfcGFyaXR5XCIgfHwgYWN0aW9uID09PSBcInNoYXJlX2VuZ2luZVwiKSB7XG4gICAgICAgIGNvbnN0IGNrID0gcmVxLmhlYWRlcnMuZ2V0KFwieC1jcm9uLWtleVwiKSB8fCBcIlwiO1xuICAgICAgICBjb25zdCBpbnNpZGUgPSAoU0VSVklDRSAmJiBqd3QgPT09IFNFUlZJQ0UpIHx8IChjayAmJiAoYXdhaXQgcnBjKFwiZ3N0X2Nyb25fb2tcIiwgeyBrOiBjayB9KS5jYXRjaCgoKSA9PiBmYWxzZSkpID09PSB0cnVlKTtcbiAgICAgICAgaWYgKCFpbnNpZGUpIHJldHVybiByZXBseSg0MDEsIHsgb2s6IGZhbHNlLCBlcnJvcjogXCJOb3QgYWxsb3dlZC5cIiB9KTtcbiAgICAgICAgLy8gdGhlIGVuZ2luZSB0aGlzIGZ1bmN0aW9uIHJ1bnMsIGtlcHQgZm9yIGdzdF9zaGFyZV9ib29rc19kdWUgKG1pZ3JhdGlvbiAxNzA6IGEgYm9vayB3aG9zZSBjb250ZXh0IGFub3RoZXIgZW5naW5lXG4gICAgICAgIC8vIG1hZGUgaXMgZHVlKTsgd3JpdHRlbiBvbmx5IHdoZW4gaXQgbW92ZWQuIFdpdGhvdXQgMTcwOiBub3RoaW5nIGtlcHQsIHRoZSBzaGFyZSBhY3Rpb25zIGdvIG9uIGFzIGJlZm9yZVxuICAgICAgICBjb25zdCBzYWlkID0gYXdhaXQgcnBjKFwiZ3N0X3NoYXJlX2VuZ2luZV9wdXRcIiwgeyBwX2VuZ2luZTogRU5HSU5FLCBwX3JldjogUkVWIH0pLnRoZW4oKG0pID0+ICh7IG9rOiB0cnVlLCBtb3ZlZDogbSA9PT0gdHJ1ZSB9KSwgKGUpID0+ICh7IG9rOiBmYWxzZSwgZXJyb3I6IFN0cmluZygoZSBhcyBFcnJvcik/Lm1lc3NhZ2UgfHwgZSkuc2xpY2UoMCwgMzAwKSB9KSk7XG4gICAgICAgIGlmIChhY3Rpb24gPT09IFwic2hhcmVfZW5naW5lXCIpIHJldHVybiByZXBseSgyMDAsIHsgLi4uc2FpZCwgZW5naW5lOiBFTkdJTkUsIHJldjogUkVWIH0pO1xuICAgICAgICBjb25zdCBpZCA9IFN0cmluZyhib2R5LmJvb2tfaWQgfHwgXCJcIik7XG4gICAgICAgIGlmICghL15bMC05YS1mLV17MzZ9JC9pLnRlc3QoaWQpKSByZXR1cm4gcmVwbHkoNDAwLCB7IG9rOiBmYWxzZSwgZXJyb3I6IFwiU2F5IHRoZSBib29rIChib29rX2lkKS5cIiB9KTtcbiAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJzaGFyZV9zd2VlcFwiKSB7IGNvbnN0IG4gPSBNYXRoLm1heCgxLCBNYXRoLm1pbig1MDAwLCBOdW1iZXIoYm9keS5saW1pdCkgfHwgMzAwMCkpOyByZXR1cm4gcmVwbHkoMjAwLCBhd2FpdCB1bmRlckxlYXNlKGlkLCAocnVuKSA9PiBzaGFyZVN3ZWVwKGlkLCBuLCBydW4pKSk7IH1cbiAgICAgICAgY29uc3QgeW0gPSBTdHJpbmcoYm9keS55bSB8fCBcIlwiKSwgcmVnID0gU3RyaW5nKGJvZHkucmVnIHx8IFwiXCIpO1xuICAgICAgICBpZiAoKHltICYmICFZTS50ZXN0KHltKSkgfHwgKHJlZyAmJiAoIVJFRy50ZXN0KHJlZykgfHwgIXltKSkpIHJldHVybiByZXBseSg0MDAsIHsgb2s6IGZhbHNlLCBlcnJvcjogXCJTYXkgdGhlIG1vbnRoIChZWVlZTU07IG5vbmU6IGV2ZXJ5IG1vbnRoKSBhbmQsIGlmIG9uZSwgdGhlIHJlZ2lzdHJhdGlvbiAoaXRzIHN0YXRlIGNvZGUpLlwiIH0pO1xuICAgICAgICByZXR1cm4gcmVwbHkoMjAwLCBhd2FpdCB1bmRlckxlYXNlKGlkLCAocnVuKSA9PiBzaGFyZVBhcml0eShpZCwgeW0sIHJlZywgcnVuKSkpO1xuICAgICAgfVxuICAgICAgaWYgKGFjdGlvbiAhPT0gXCJtb250aFwiKSByZXR1cm4gcmVwbHkoNDAwLCB7IG9rOiBmYWxzZSwgZXJyb3I6IFwiVW5rbm93biBhY3Rpb24uXCIgfSk7XG4gICAgICBjb25zdCBjbGllbnQgPSBTdHJpbmcoYm9keS5jbGllbnRfaWQgfHwgXCJcIiksIHJlZyA9IFN0cmluZyhib2R5LnJlZyB8fCBcIlwiKSwgeW0gPSBTdHJpbmcoYm9keS55bSB8fCBcIlwiKTtcbiAgICAgIGlmICghY2xpZW50IHx8IGNsaWVudC5sZW5ndGggPiAyMDAgfHwgIVJFRy50ZXN0KHJlZykgfHwgIVlNLnRlc3QoeW0pKSByZXR1cm4gcmVwbHkoNDAwLCB7IG9rOiBmYWxzZSwgZXJyb3I6IFwiU2F5IHRoZSBjbGllbnQsIHRoZSByZWdpc3RyYXRpb24gKGl0cyBzdGF0ZSBjb2RlKSBhbmQgdGhlIG1vbnRoIChZWVlZTU0pLlwiIH0pO1xuICAgICAgLy8gdGhlIGNhbGxlcjogYSBzaWduZWQtaW4sIGFjdGl2ZSBtZW1iZXIgb2YgdGhlIGNsaWVudCdzIGZpcm1cbiAgICAgIGlmICghand0IHx8IGp3dCA9PT0gQU5PTiB8fCBqd3QgPT09IFNFUlZJQ0UpIHJldHVybiByZXBseSg0MDEsIHsgb2s6IGZhbHNlLCBraW5kOiBcImF1dGhcIiwgZXJyb3I6IFwiU2lnbiBpbiB0byB0aGUgZmlybSBhY2NvdW50IGZpcnN0LlwiIH0pO1xuICAgICAgbGV0IHVzZXI6IGFueTtcbiAgICAgIHRyeSB7IHVzZXIgPSBhd2FpdCByZXN0KFwiL2F1dGgvdjEvdXNlclwiLCBqd3QpOyB9IGNhdGNoIHsgcmV0dXJuIHJlcGx5KDQwMSwgeyBvazogZmFsc2UsIGtpbmQ6IFwiYXV0aFwiLCBlcnJvcjogXCJTaWduIGluIGFnYWluLlwiIH0pOyB9XG4gICAgICBpZiAoIXVzZXI/LmlkKSByZXR1cm4gcmVwbHkoNDAxLCB7IG9rOiBmYWxzZSwga2luZDogXCJhdXRoXCIsIGVycm9yOiBcIlNpZ24gaW4gYWdhaW4uXCIgfSk7XG4gICAgICBjb25zdCBtZW0gPSAoYXdhaXQgcmVzdChcIi9yZXN0L3YxL21lbWJlcnM/c2VsZWN0PWZpcm1faWQscm9sZSxhY3RpdmUmdXNlcl9pZD1lcS5cIiArIGVuYyh1c2VyLmlkKSkuY2F0Y2goKCkgPT4gW10pKSBhcyBhbnlbXTtcbiAgICAgIGNvbnN0IG1lbWJlciA9IChtZW0gfHwgW10pLmZpbmQoKG0pID0+IG0uYWN0aXZlKTtcbiAgICAgIGlmICghbWVtYmVyKSByZXR1cm4gcmVwbHkoNDAzLCB7IG9rOiBmYWxzZSwga2luZDogXCJmaXJtXCIsIGVycm9yOiBcIlRoaXMgYWNjb3VudCBpcyBub3QgcGFydCBvZiBhIGZpcm0uXCIgfSk7XG4gICAgICBjb25zdCBmaXJtID0gU3RyaW5nKG1lbWJlci5maXJtX2lkKTtcbiAgICAgIGNvbnN0IGNsID0gKChhd2FpdCByZXN0KFwiL3Jlc3QvdjEvY2xpZW50cz9zZWxlY3Q9aWQsZGVsZXRlZCZmaXJtX2lkPWVxLlwiICsgZW5jKGZpcm0pICsgXCImaWQ9ZXEuXCIgKyBlbmMoY2xpZW50KSkuY2F0Y2goKCkgPT4gW10pKSB8fCBbXSlbMF07XG4gICAgICBpZiAoIWNsIHx8IGNsLmRlbGV0ZWQpIHJldHVybiByZXBseSg0MDQsIHsgb2s6IGZhbHNlLCBraW5kOiBcImNsaWVudFwiLCBlcnJvcjogXCJObyBzdWNoIGNsaWVudCBpbiB5b3VyIGZpcm0uXCIgfSk7XG4gICAgICBjb25zdCBnYXRlID0gYXdhaXQgZmlybUdhdGUodmlhUmVzdChyZXN0LCBTRVJWSUNFKSwgZmlybSwgY2xpZW50KTtcbiAgICAgIGlmIChnYXRlKSByZXR1cm4gcmVwbHkoZ2F0ZS5zdGF0dXMsIHsgb2s6IGZhbHNlLCBraW5kOiBcImdhdGVcIiwgcmVhc29uOiBnYXRlLnJlYXNvbiwgZXJyb3I6IGdhdGUuZXJyb3IgfSk7XG4gICAgICBjb25zdCBib29rID0gYXdhaXQgcGlja0Jvb2socmVzdCwgcnBjLCBmaXJtLCBjbGllbnQsIHltKTtcbiAgICAgIGlmICghYm9vaykgcmV0dXJuIHJlcGx5KDQwNCwgeyBvazogZmFsc2UsIGtpbmQ6IFwiYm9va3NcIiwgZXJyb3I6IFwiRmluQ29tJ3MgY2xvdWQgaGFzIG5vIGJvb2tzIG9mIHRoaXMgY2xpZW50IGZvciBcIiArIHltICsgXCIuXCIgfSk7XG4gICAgICBjb25zdCB2ZXJzaW9uID0gU3RyaW5nKGF3YWl0IHJwYyhcImdzdF9jYWxjX3ZlcnNpb25cIiwgeyBwX2Jvb2s6IGJvb2suYm9va19pZCwgcF9jbGllbnQ6IGNsaWVudCB9KSB8fCBcIlwiKTtcbiAgICAgIGNvbnN0IGsgPSAoKGF3YWl0IHJlc3QoXCIvcmVzdC92MS90YWxseV9jYWxjX3Jlc3VsdHM/c2VsZWN0PWFyZ3MsdmVyc2lvbixyZXN1bHQsYXQmYm9va19pZD1lcS5cIiArIGVuYyhib29rLmJvb2tfaWQpICsgXCIma2luZD1lcS5nc3QtM2ImYXJncz1lcS5cIiArIGVuYyhyZWcgKyBcInxcIiArIHltKSkpIHx8IFtdKVswXTtcbiAgICAgIGlmIChrICYmIGsudmVyc2lvbiA9PT0gdmVyc2lvbiAmJiBrLnJlc3VsdCAmJiBrLnJlc3VsdC5lbmdpbmUgPT09IEVOR0lORSkgcmV0dXJuIHJlcGx5KDIwMCwgeyBvazogdHJ1ZSwgYm9vazogYm9vay5ib29rX2lkLCB2ZXJzaW9uLCByZWcsIHltLCByZXN1bHQ6IGsucmVzdWx0LCBhdDogay5hdCwgY2FjaGVkOiB0cnVlIH0pO1xuICAgICAgLy8gYSBtaXNzOiBxdWV1ZWQgYW5kIGEgYmFja2dyb3VuZCBydW4gc3RhcnRlZCAoZ3N0X2NhbGNfdGFrZSBrZWVwcyBvbmUgY2xpZW50IHRvIGEgcnVuIGVhY2ggMjAgc2Vjb25kcylcbiAgICAgIGNvbnN0IHN0YXJ0ZWQgPSAoYXdhaXQgcnBjKFwiZ3N0X2NhbGNfd2FudFwiLCB7IHBfZmlybTogZmlybSwgcF9jbGllbnQ6IGNsaWVudCwgcF93aHk6IFwiYXNrZWRcIiwgcF9yZXY6IFJFViB9KSkgPT09IHRydWU7XG4gICAgICBpZiAoc3RhcnRlZCkga2ljaygpO1xuICAgICAgcmV0dXJuIHJlcGx5KDIwMCwgeyBvazogdHJ1ZSwgYm9vazogYm9vay5ib29rX2lkLCB2ZXJzaW9uLCByZWcsIHltLCByZXN1bHQ6IG51bGwsIHBlbmRpbmc6IHRydWUsIHN0YXJ0ZWQgfSk7XG4gICAgfSBjYXRjaCAoZSkge1xuICAgICAgcmV0dXJuIHJlcGx5KDUwMCwgeyBvazogZmFsc2UsIGVycm9yOiBTdHJpbmcoKGUgYXMgRXJyb3IpPy5tZXNzYWdlIHx8IGUpLnNsaWNlKDAsIDMwMCkgfSk7XG4gICAgfVxuICB9O1xufVxuIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiJBQUFBLHlIQUF5SDtBQUN6SCwwSEFBMEg7QUFDMUgsa0ZBQWtGO0FBQ2xGLHlIQUF5SDtBQUN6SCx3SEFBd0g7QUFDeEgsd0hBQXdIO0FBQ3hILG9IQUFvSDtBQUNwSCxzRUFBc0U7QUFDdEUsMEhBQTBIO0FBQzFILHNIQUFzSDtBQUN0SCxzSEFBc0g7QUFDdEgsd0hBQXdIO0FBQ3hILHlHQUF5RztBQUN6Ryx1SEFBdUg7QUFDdkgsd0hBQXdIO0FBQ3hILHdIQUF3SDtBQUN4SCxzSEFBc0g7QUFDdEgsa0VBQWtFO0FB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
// denoCacheMetadata=16198838288952425798,6158589801000688687