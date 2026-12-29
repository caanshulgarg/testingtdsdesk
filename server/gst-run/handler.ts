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
//     once first (gst_itc_mark: either deploy order works). share_parity, for a registration's month (as many a run
//     as fit in its time, each from what the months before kept; the night's runs go on from there), also works out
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
import { clientGate, firmGate, viaRest } from "../_shared/firmgate.ts";
// @ts-ignore plain JavaScript, shared with the Node test
import { step, ENGINE, REV, madeOf, contextOf, ctxOf, ctxDiff, shares, engineMonth, cloudSums, compare, itcMonths, engineItc, itcCompare } from "./engine.js";
import { load, pickBook, fyOf, unpack } from "./data.ts";
import { useTaxRates } from "../_shared/taxrates.js";   // next-tax-use2: the live tax rules, read once a run

export type Deps = { env: (k: string) => string | undefined, fetch: typeof fetch, now?: () => Date, later?: (p: Promise<unknown>) => void, max?: number, ready?: number, total?: number, wall?: number, itcMax?: number, itcDocs?: number };
const enc = encodeURIComponent;
const YM = /^20\d{2}(0[1-9]|1[0-2])$/, REG = /^\d{2}$/;
const istYm = (d: Date) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 7).replace("-", "");
const nextYm = (ym: string) => { const y = +ym.slice(0, 4), m = +ym.slice(4, 6); return m === 12 ? (y + 1) + "01" : y + String(m + 1).padStart(2, "0"); };
const fysOf = (from: string, to: string) => { const out: string[] = []; let y = +fyOf(from).slice(0, 4); const e = +fyOf(to).slice(0, 4); while (y <= e) { out.push(y + "-" + String((y + 1) % 100).padStart(2, "0")); y++; } return out; };

export function handler(deps: Deps) {
  const env = deps.env, doFetch = deps.fetch, now = deps.now || (() => new Date()), later = deps.later || ((p: Promise<unknown>) => { p.catch(() => {}); });
  const URL_ = String(env("SUPABASE_URL") || "").replace(/\/+$/, ""), SERVICE = String(env("SUPABASE_SERVICE_ROLE_KEY") || ""), ANON = String(env("SUPABASE_ANON_KEY") || "");
  // everything a request uses, made for each request
  const per = () => {
  // the request's own work on the answers (their text and JSON read, the rows unpacked): the run's budget counts it,
  // never the wait for the database's answer to begin. One counter per request (two requests in one isolate never share it)
  let spent = 0;
  // next-fix-parity-time-1229: the wall time spent waiting for the database's answer to begin, so a run's clock (work())
  // can leave it out (staging 28-Dec: a 2.6 s gst_itc_inputs counted as the run's own time and skipped part B)
  let waited = 0;
  const rest = async (path: string, token = SERVICE, init: RequestInit = {}) => {
    const w0 = Date.now();
    const r = await doFetch(URL_ + path, { ...init, headers: { apikey: token === SERVICE ? SERVICE : ANON, Authorization: "Bearer " + token, "Content-Type": "application/json", ...(init.headers || {}) } });
    const p0 = Date.now();
    waited += p0 - w0;
    const t = await r.text();
    let j: any = null; try { j = t ? JSON.parse(t) : null; } catch { j = t; }
    spent += Date.now() - p0;
    if (!r.ok) throw Object.assign(new Error((j && (j.message || j.error)) || ("HTTP " + r.status)), { status: r.status });
    return j;
  };
  const rpc = (fn: string, args: Record<string, unknown>) => rest("/rest/v1/rpc/" + fn, SERVICE, { method: "POST", body: JSON.stringify(args) });
  // the next background run, not waited on (EdgeRuntime.waitUntil in index.ts keeps it going)
  const kick = () => later(doFetch(URL_ + "/functions/v1/gst-run", { method: "POST", headers: { Authorization: "Bearer " + SERVICE, "Content-Type": "application/json" }, body: JSON.stringify({ action: "warm" }) }));
  const keptOf = async (book: string, reg: string, version: string) => {
    const rows = (await rest("/rest/v1/tally_calc_results?select=args,version,result&book_id=eq." + enc(book) + "&kind=eq.gst-3b&args=like." + enc(reg + "|*"))) as any[];
    const k: Record<string, any> = {};
    (rows || []).forEach((r) => { if (r.version === version && r.result && r.result.engine === ENGINE) k[String(r.args).slice(3)] = r.result; });
    return k;
  };

  // the client's books, newest first, each with the months gst_calc_book gives it up to this month (one call:
  // gst_calc_book_months, migration 153)
  const booksOf = async (firm: string, client: string, ym: string) => {
    const bm = ((await rpc("gst_calc_book_months", { p_firm: firm, p_client: client, p_to: ym })) || []) as any[];
    if (!bm.length) return [];
    const bs = ((await rest("/rest/v1/tally_books?select=book_id,firm_id,client_id,company,from_date,open_as_on,ledgers_at&book_id=in.(" + bm.map((x) => enc(String(x.book_id))).join(",") + ")")) || []) as any[];
    return bm.map((x) => ({ book: bs.find((b) => b.book_id === x.book_id), months: ((x.months || []) as any[]).map(String).sort() as string[] })).filter((x) => x.book && x.months.length)
      .sort((p, q) => q.months[0].localeCompare(p.months[0]));
  };
  // one background run: one client; its first book (newest first) and registration with months not kept, a month or two
  async function warm() {
    spent = 0;
    await useTaxRates((p: string) => rest(p));
    const job = ((await rpc("gst_calc_take", { p_n: 1 })) || [])[0];
    if (!job) return { ok: true, idle: true };
    const firm = String(job.firm_id), client = String(job.client_id);
    let more = false, okRun = false, big = false;
    try {
      const gate = await firmGate(viaRest(rest, SERVICE), firm, client);
      if (gate) { okRun = true; return { ok: false, kind: "gate", reason: gate.reason, error: gate.error, client }; }
      const cl = ((await rest("/rest/v1/clients?select=id,data,deleted&firm_id=eq." + enc(firm) + "&id=eq." + enc(client))) || [])[0];
      if (!cl || cl.deleted) { okRun = true; return { ok: true, client, gone: true }; }
      const ym = istYm(now()), list = await booksOf(firm, client, ym);
      for (let bi = 0; bi < list.length; bi++) {
        const { book, months: covers } = list[bi];
        const version = String(await rpc("gst_calc_version", { p_book: book.book_id, p_client: client }) || "");
        const gstins: string[] = (await rpc("gst_calc_gstins", { p_book: book.book_id, p_client: client })) || [];
        const regs = Array.from(new Set(gstins.map((g) => g.slice(0, 2)))).sort();
        // what is kept for the book, and its months as the engine has them (args "<reg>|all"), on this version
        const kept: Record<string, Record<string, any>> = {};
        for (const reg of regs) kept[reg] = await keptOf(book.book_id, reg, version);
        const left = (reg: string) => { const all = kept[reg].all ? kept[reg].all.months : null; return all ? covers.filter((m: string) => all.includes(m) && !kept[reg][m]) : covers.filter((m: string) => !kept[reg][m]); };
        const reg = regs.find((r) => left(r).length);
        if (!reg) continue;
        // a large book's entries as an earlier run made them (gst_calc_prep, migration 162), when kept on the book's
        // version (tally_calc_version) and this engine: the book's rows are then not read again
        const bver = String(await rpc("tally_calc_version", { p_book: book.book_id }).catch(() => "") || "");
        const prep = bver ? await rpc("gst_calc_prep_get", { p_book: book.book_id, p_version: bver, p_engine: ENGINE }).catch(() => null) : null;
        const rows = await load((p: string) => rest(p), rpc, firm, client, book, cl.data || {}, fysOf(covers[0], covers[covers.length - 1]), gstins, Array.isArray(prep) ? prep : undefined);
        spent += rows.unpackMs || 0;
        const t0 = Date.now();
        const months = Object.assign({}, kept[reg]); delete months.all;
        // the fingerprint of the inputs, as a month kept on this version and engine has it (the same inputs: the version
        // counts every one of them), so it is not made again; the first run of a version makes it
        const fpKept = regs.map((x) => Object.keys(kept[x]).filter((m) => m !== "all").map((m) => kept[x][m].fp).find(Boolean)).find(Boolean);
        const r = step(rows, reg, months, { max: deps.max || 2, spent, ready: deps.ready, total: deps.total, only: covers, keep: !!bver, fp: fpKept ? Object.assign({}, fpKept, { run: "" }) : undefined });
        const fromPrep = rows.fromPrep;
        rows.heads = rows.lines = rows.bills = []; rows.made = null;
        if (r.big) {
          // over budget on the book's own rows: the entries made of them kept for the next run (no month worked out
          // here, the client not marked too big); over budget from those too, or nothing kept: too big, as before
          if (r.made && !fromPrep) {
            const put = await rpc("gst_calc_prep_put", { p_book: book.book_id, p_version: bver, p_engine: ENGINE, p_vouchers: r.made }).catch(() => false);
            r.made = undefined;
            if (put === true) { more = true; okRun = true; return { ok: true, client, reg, book: book.book_id, prep: true, more: true, spentMs: spent, readyMs: r.atReady, booksMs: r.booksMs }; }
          }
          big = true; okRun = true; return { ok: true, client, reg, book: book.book_id, big: true, fromPrep, spentMs: spent, readyMs: r.atReady };
        }
        const per = Math.max(1, Math.round((Date.now() - t0) / Math.max(1, r.months.length)));
        const put = r.months.map((d: any) => ({ book_id: book.book_id, firm_id: firm, kind: "gst-3b", args: reg + "|" + d.ym, version, result: d.result, ms: per, at: new Date().toISOString() }));
        put.push({ book_id: book.book_id, firm_id: firm, kind: "gst-3b", args: reg + "|all", version, result: { months: r.all, engine: ENGINE }, ms: 0, at: new Date().toISOString() });
        await rest("/rest/v1/tally_calc_results?on_conflict=book_id,kind,args", SERVICE, { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(put) });
        // more: this registration, another of this book, or an older book (looked at by the next run)
        more = r.more || regs.some((x) => x !== reg && left(x).length) || bi < list.length - 1;
        okRun = true;
        return { ok: true, client, reg, book: book.book_id, version, months: r.months.map((d: any) => d.ym), ms: Date.now() - t0, spentMs: spent, booksMs: r.booksMs, readyMs: r.atReady, fromPrep, more };
      }
      okRun = true;
      return { ok: true, client, more: false };
    } finally {
      // no next run started from here: the timer (every minute) and the members' misses take the client again
      await rpc("gst_calc_done", { p_firm: firm, p_client: client, p_more: more, p_ok: okRun, p_big: big, p_rev: REV }).catch(() => null);
    }
  }

  // next-gst-share: the book, its client's record and the whole book's rows as "warm" reads them (no 2B: the shares
  // read none), with the entries gst_calc_prep keeps when current
  // (part B's parity: with the 2B matching gst-2b-match kept for the client's GSTINs and the years asked, fys)
  const wholeBook = async (book: any, fys?: string[]) => {
    const firm = String(book.firm_id), client = String(book.client_id);
    const cl = ((await rest("/rest/v1/clients?select=id,data,deleted&firm_id=eq." + enc(firm) + "&id=eq." + enc(client))) || [])[0];
    const bver = String(await rpc("tally_calc_version", { p_book: book.book_id }).catch(() => "") || "");
    const prep = bver ? await rpc("gst_calc_prep_get", { p_book: book.book_id, p_version: bver, p_engine: ENGINE }).catch(() => null) : null;
    const gstins: string[] = fys && fys.length ? ((await rpc("gst_calc_gstins", { p_book: book.book_id, p_client: client }).catch(() => [])) || []) : [];
    const rows = await load((p: string) => rest(p), rpc, firm, client, book, (cl && cl.data) || {}, fys || [], gstins, Array.isArray(prep) ? prep : undefined);
    // next-fix-srv-1228: the entries made of the book's rows kept once, as soon as they are made (gst_calc_prep, as "warm"
    // keeps them): the night's next runs, and assistant-night, read those instead of reading and making the whole book
    // again, and a run cut off by the CPU limit after this leaves them. Without migration 162: nothing kept, as before
    let kept = false;
    const keepMade = async () => {
      if (kept || rows.fromPrep || !rows.made || !bver) return false;
      kept = true;
      return (await rpc("gst_calc_prep_put", { p_book: book.book_id, p_version: bver, p_engine: ENGINE, p_vouchers: JSON.stringify(rows.made) }).catch(() => false)) === true;
    };
    return { rows, cl, keepMade };
  };
  const bookOf = async (id: string) => ((await rest("/rest/v1/tally_books?select=book_id,firm_id,client_id,company,from_date,open_as_on,ledgers_at&book_id=eq." + enc(id))) || [])[0] || null;
  // the run's own time (reading answers and the work here; never the wait for the database): over SHARE_BUDGET a
  // context rebuild or a parity stops, says so and backs off (gst_share_backoff) instead of trying again every minute
  const SHARE_BUDGET = deps.total || 1500, SHARE_WALL = deps.wall || 60000;
  // part B's share of a parity run: months a run (1) and the documents a run reads at most (30,000: about 1.4 s of the
  // database and 6 MB, migration 171's test)
  // next-fix-parity-time-1229: as many months a run as fit in its time (was 1: a book of 21 months, or 2 registrations
  // of 12, could not finish in the night's ~18 runs); deps.itcMax caps it
  const ITC_MAX = deps.itcMax || 240, ITC_DOCS = deps.itcDocs || 30000;
  // one run a book at a time (gst_share_lease): the lease is let go at the end, or runs out
  async function underLease<T>(id: string, fn: (run: string) => Promise<T>): Promise<T | { ok: true, busy: true }> {
    const run = crypto.randomUUID();
    if ((await rpc("gst_share_lease", { p_book: id, p_run: run, p_secs: 120 })) !== true) return { ok: true, busy: true };
    try { return await fn(run); } finally { await rpc("gst_share_unlease", { p_book: id, p_run: run }).catch(() => null); }
  }
  async function shareSweep(id: string, limit: number, run: string) {
    spent = 0;
    await useTaxRates((p: string) => rest(p));
    const book = await bookOf(id);
    if (!book || !book.client_id) return { ok: false, error: "no such book" };
    const gate = await firmGate(viaRest(rest, SERVICE), String(book.firm_id), String(book.client_id));
    if (gate) return { ok: false, kind: "gate", reason: gate.reason, error: gate.error };
    const stamp = String(await rpc("gst_share_ctx_version", { p_book: book.book_id }) || "");
    const kept = (await rpc("gst_share_ctx_get", { p_book: book.book_id })) || null;
    if (!kept || !kept.ctx || kept.stamp !== stamp || kept.engine !== ENGINE) {
      if (kept && kept.backoff) return { ok: true, book: book.book_id, ctx: true, backoff: kept.backoff, more: false };
      // the context made from the whole book, and the entries it moves due; a book too big to read and make within the
      // run's time: nothing kept, backed off
      const t0 = Date.now();
      let ctx: any;
      try {
        const w = await wholeBook(book), rows = w.rows;
        if (spent > SHARE_BUDGET * 0.7) {
          const until = await rpc("gst_share_backoff", { p_book: book.book_id, p_what: "ctx", p_why: "reading the book took " + spent + " ms of the run's " + SHARE_BUDGET });
          return { ok: true, book: book.book_id, ctx: true, big: true, backoff: until, spentMs: spent, more: false };
        }
        ctx = contextOf(rows);
        await w.keepMade();
        rows.heads = rows.lines = rows.bills = []; rows.made = null;
      } catch (e) {
        const until = await rpc("gst_share_backoff", { p_book: book.book_id, p_what: "ctx", p_why: String((e as Error)?.message || e).slice(0, 300) }).catch(() => null);
        return { ok: false, book: book.book_id, ctx: true, error: String((e as Error)?.message || e).slice(0, 300), backoff: until };
      }
      const d = kept && kept.ctx && kept.engine === ENGINE ? ctxDiff(kept.ctx, ctx) : { all: true, ledgers: [], guids: [] };
      const put = await rpc("gst_share_ctx_put", { p_book: book.book_id, p_run: run, p_stamp: stamp, p_engine: ENGINE, p_ctx: ctx, p_ledgers: d.ledgers, p_guids: d.guids, p_all: d.all });
      if (put && put.ok) await rpc("gst_share_backoff_clear", { p_book: book.book_id, p_what: "ctx" }).catch(() => null);
      return { ok: !!(put && put.ok), error: put && put.error, book: book.book_id, ctx: true, all: d.all, ledgers: d.ledgers.length, guids: d.guids.length, due: put && put.due, ms: Date.now() - t0, spentMs: spent, more: true };
    }
    // part B (review of 8ba35788d, M4): a book not yet swept with migration 171 there (gst-run deployed first, or the
    // schema cache did not know 171): every entry made due once (gst_itc_mark), so their documents are kept. Without 171
    // (not found): as before
    const marked = await rpc("gst_itc_book", { p_book: book.book_id }).catch((e: any) => { if (e && e.status === 404) return null; throw e; });
    if (marked === false) {
      const mk = await rpc("gst_itc_mark", { p_book: book.book_id, p_run: run });
      return { ok: !!(mk && mk.ok), error: mk && mk.error, book: book.book_id, itcMark: true, due: mk && mk.due, spentMs: spent, more: true };
    }
    const pick = await rpc("gst_share_pick", { p_book: book.book_id, p_limit: limit });
    if (!pick || !pick.ok) return { ok: false, error: (pick && pick.error) || "the pick failed" };
    const guids: string[] = pick.guids || [];
    if (!guids.length) return { ok: true, book: book.book_id, entries: 0, more: false };
    // the client's record, as the engine's month has it (CO())
    const cl = ((await rest("/rest/v1/clients?select=id,data&firm_id=eq." + enc(String(book.firm_id)) + "&id=eq." + enc(String(book.client_id)))) || [])[0];
    const packed = await rpc("gst_share_rows", { p_book: book.book_id, p_guids: guids });
    const t0 = Date.now(), { heads, lines, bills } = unpack(packed);
    const r = shares({ client: String(book.client_id), co: (cl && cl.data) || {}, heads, lines, bills }, kept.ctx);
    // what is kept as seen: the copy at the pick (an entry changed since is picked again); gone from the copy: forgotten
    const seen = Array.isArray(pick.seen) ? pick.seen : [];
    if (r.unknown.length || (r.isdNew || []).length) {
      // a ledger the context has not got, or a supplier Tally types ISD that it does not list (review of ee1fe32c5; a
      // type gone is migration 180's version): the context made again first (nothing kept of this batch)
      await rpc("gst_share_ctx_put", { p_book: book.book_id, p_run: run, p_stamp: "stale:" + stamp, p_engine: ENGINE, p_ctx: kept.ctx, p_ledgers: [], p_guids: [], p_all: false });
      return { ok: true, book: book.book_id, entries: 0, unknown: r.unknown.slice(0, 20), isdNew: (r.isdNew || []).slice(0, 20), more: true };
    }
    const ms = Date.now() - t0;
    // part B: the entries' documents and allocations in the same transaction (migration 171); without it the shares alone
    const args = { p_book: book.book_id, p_run: run, p_at: pick.at, p_shares: r.shares, p_seen: seen, p_errors: r.errors };
    let itc = true;
    let put = await rpc("gst_share_put_itc", Object.assign({ p_docs: r.docs }, args)).catch((e: any) => { if (e && e.status === 404) { itc = false; return null; } throw e; });
    if (!itc) {
      put = await rpc("gst_share_put", args);
      // the book marked, yet the put with documents not found (a schema cache that did not know 171 yet): the mark taken
      // away, so the next run makes every entry due again once the put is found
      if (marked === true) await rpc("gst_itc_unmark", { p_book: book.book_id }).catch(() => null);
    }
    return { ok: !!(put && put.ok), error: put && put.error, book: book.book_id, entries: seen.length, shares: r.shares.length, docs: itc ? r.docs.length : 0, itc, errors: r.errors.length, months: put && put.months, ms, spentMs: spent, more: !!pick.more };
  }
  // ym "" (the timer's nightly run): every month the book has sums for, each registration and all, as far as the run's
  // time goes (the months left said in the last row's notes)
  async function shareParity(id: string, ym: string, reg: string, run: string) {
    spent = 0;
    const tRun = Date.now();
    await useTaxRates((p: string) => rest(p));
    const book = await bookOf(id);
    if (!book || !book.client_id) return { ok: false, error: "no such book" };
    const gate = await firmGate(viaRest(rest, SERVICE), String(book.firm_id), String(book.client_id));
    if (gate) return { ok: false, kind: "gate", reason: gate.reason, error: gate.error };
    let asks: [string, string][] = [[ym, reg]];
    // part B (migration 171): the registrations' months whose tables 4, 5 and 6 are to be checked (the month asked; the
    // night's run: those this engine has not checked in the last 20 hours), and the book's years for their 2B matching
    let itcWant: [string, string][] = ym && reg ? [[ym, reg]] : [], fys: string[] = [];
    const fyOfYm = (m: string) => { const y = +m.slice(0, 4), mo = +m.slice(4, 6), s0 = mo >= 4 ? y : y - 1; return s0 + "-" + String((s0 + 1) % 100).padStart(2, "0"); };
    const since = new Date(Date.now() - 20 * 3600 * 1000).toISOString();
    const checked = async (calc: string) => new Set((((await rest("/rest/v1/calc_parity?select=ym,reg&calc=eq." + calc + "&book_id=eq." + enc(book.book_id) + "&engine=eq." + enc(ENGINE) +
      "&ok=not.is.null&at=gte." + enc(since))) || []) as any[]).map((d) => String(d.ym) + "|" + String(d.reg || "")));
    if (!ym) {
      const ms = ((await rest("/rest/v1/gst_month?select=ym,reg&book_id=eq." + enc(book.book_id) + "&order=ym")) || []) as any[];
      const yms = Array.from(new Set(ms.map((m) => String(m.ym)))).sort(), regs = Array.from(new Set(ms.map((m) => String(m.reg)).filter(Boolean))).sort();
      asks = yms.flatMap((m) => [[m, ""] as [string, string]].concat(regs.map((g) => [m, g] as [string, string])));
      // the night's later runs go on where the last one stopped: a month and registration this engine checked in the
      // last 20 hours (ok true or false, not a skip) is not checked again (12-Nov-2026: one run's 1.5 s covers a few months)
      const seen = await checked("gst-share");
      asks = asks.filter(([m, g]) => !seen.has(m + "|" + g));
      const seenItc = await checked("gst-itc").catch(() => new Set<string>());
      itcWant = yms.flatMap((m) => regs.map((g) => [m, g] as [string, string])).filter(([m, g]) => !seenItc.has(m + "|" + g));
      fys = Array.from(new Set(yms.map(fyOfYm))).sort();
    } else fys = [fyOfYm(ym)];
    const skip = async (why: string, left: [string, string][]) => {
      for (const [m, g] of left.slice(0, 1)) await rpc("gst_parity_put", { p_book: book.book_id, p_ym: m, p_reg: g, p_engine: ENGINE, p_ok: null, p_max: 0, p_diffs: [],
        p_notes: { skipped: why, left: left.length, spentMs: spent } });
      return { ok: true, book: book.book_id, skipped: why, left: left.length };
    };
    const itcOn = itcWant.length > 0 && (await rpc("gst_itc_ready", {}).catch(() => false)) === true;
    if (!asks.length && !itcOn) return { ok: true, book: book.book_id, checked: 0 };
    const { rows, keepMade } = await wholeBook(book, itcOn ? fys : undefined);
    const itcSkip = async (m: string, g: string, why: string, extra?: any) => { await rpc("gst_itc_parity_put", { p_book: book.book_id, p_ym: m, p_reg: g, p_engine: ENGINE, p_ok: null, p_max: 0, p_diffs: [],
      p_notes: Object.assign({ skipped: why, left: itcWant.length, spentMs: spent }, extra || {}) }).catch(() => null); return { checked: 0, skipped: why }; };
    if (spent > SHARE_BUDGET * 0.7) {
      const why = "reading the book took " + spent + " ms of the run's " + SHARE_BUDGET;
      // next-fix-srv-1228: the rest of the run makes the entries (only them: no books, no context) and keeps them (as
      // "warm" does), so the next run starts from them and checks; never the rows again on this version
      const prep = !rows.fromPrep && !!(madeOf(rows), await keepMade());
      if (itcOn) await itcSkip(itcWant[0][0], itcWant[0][1], why);
      return Object.assign(asks.length ? await skip(why, asks) : { ok: true, book: book.book_id, skipped: why, checked: 0 }, { prep });
    }
    // the run's own time: what reading the book took, then the wall time since less the waits for the database
    const t0 = Date.now(), s0 = spent, w0 = waited, used = () => s0 + Date.now() - t0 - (waited - w0);
    // review: the waits are left out of used(), so the run's wall time is capped on its own: SHARE_WALL (60 s) from the
    // run's start, half the lease (gst_share_lease, 120 s) and gst_run_post's 120 s timeout, well under the edge
    // runtime's wall limit (150 s), so a run that stops at it still writes its last check and lets the lease go in time
    const walled = () => Date.now() - tRun > SHARE_WALL;
    let b: any = null, done = 0, same = 0, first: any = null;
    const kept = (await rpc("gst_share_ctx_get", { p_book: book.book_id })) || null;
    for (let k = 0; k < asks.length; k++) {
      if (k && (used() > SHARE_BUDGET || walled())) return Object.assign(await skip((walled() ? "over the run's wall time" : "over the run's time") + " after " + done + " checks", asks.slice(k)), { checked: done, same });
      const [m, g] = asks[k], e = engineMonth(rows, m, g, b ? { books: b } : undefined); b = e.books;
      if (!k) await keepMade();
      const month = ((await rpc("gst_month_get", { p_book: book.book_id, p_ym: m })) || []) as any[];
      const c = compare(e.sums, cloudSums(month, g)), head = month.find((x) => x.sec === "*");
      const notes = { status: head ? head.status : "none", market: e.market, ms: used() };
      await rpc("gst_parity_put", { p_book: book.book_id, p_ym: m, p_reg: g, p_engine: ENGINE, p_ok: c.ok, p_max: c.max, p_diffs: c.diffs.slice(0, 500), p_notes: notes });
      done++; if (c.ok) same++; else if (!first) first = { ym: m, reg: g, diffs: c.diffs.slice(0, 5) };
    }
    // part B: tables 4, 5 and 6, the month step against today's engine, month after month while the next fits in the
    // run's time (next-fix-parity-time-1229; deps.itcMax caps them; review of 8ba35788d, M2): a first month that does
    // not fit, or more documents than a run reads (deps.itcDocs), kept as not checked (ok null, notes.skipped) and left
    // to the next run. The night's run takes the first month of the book
    // that is asked or whose check was not kept (the months before it all kept: today's engine starts from their 3Bs
    // (ref) and the month step from their carried credit, so a run works one month out, never the year again); a month
    // asked by name takes the months before from what is kept, else works them out. What a check worked out is kept
    // (gst_itc_month) only when every month up to it is fresh (M3)
    let itc: any = null;
    if (itcOn) itc = await (async () => {
      const want = itcWant.slice(), regsW = Array.from(new Set(want.map(([, g]) => g))).sort(), out: any = { checked: 0, sameN: 0, first: null, skipped: null };
      if (!kept || !kept.ctx) return Object.assign(out, { skipped: "no context yet" });
      const version = String(await rpc("gst_calc_version", { p_book: book.book_id, p_client: String(book.client_id) }).catch(() => "") || "");
      // a month's cost (reading its inputs, then the engine's work on them): a guess at first, then the last month's here
      let est = SHARE_BUDGET * 0.3, estWork = SHARE_BUDGET * 0.3;
      for (const g of regsW) {
        // next-fix-parity-time-1229: month after month while the next fits in the run's time; each month from the inputs
        // read again (gst_itc_inputs: what the month before just kept), so the run does what the next runs would
        const doneHere = new Set<string>();
        while (out.checked < ITC_MAX) {
          const wantG = want.filter(([, x]) => x === g).map(([m]) => m).sort();
          if (!wantG.length) break;
          const u0 = used();
          if (u0 + est > SHARE_BUDGET || walled()) return Object.assign(out, out.checked ? {} : await itcSkip(wantG[0], g, (walled() ? "over the run's wall time" : "over the run's time") + " before part B (" + u0 + " ms)"), { checked: out.checked, same: out.sameN === out.checked });
          let inp: any;
          try { inp = (await rpc("gst_itc_inputs", { p_book: book.book_id, p_reg: g, p_engine: ENGINE, p_version: version })) || {}; }
          catch (err) { await itcSkip(wantG[0], g, String((err as Error)?.message || err).slice(0, 300)); break; }
          const docsN = (inp.docs || []).length;
          if (docsN > ITC_DOCS) { await itcSkip(wantG[0], g, "too many documents for one run (" + docsN + ")"); out.skipped = "documents"; break; }
          const u1 = used();
          if (u1 + estWork > SHARE_BUDGET || walled()) return Object.assign(out, out.checked ? {} : await itcSkip(wantG[0], g, (walled() ? "over the run's wall time" : "over the run's time") + " after reading part B's inputs (" + u1 + " ms)"), { checked: out.checked, same: out.sameN === out.checked });
          const carry = inp.carry || {}, refs = inp.refs || {}, has = (m: string) => !!(carry[m] && refs[m]);
          const months: string[] = []; for (let x = String(inp.first || ""); x && x <= String(inp.last || "") && months.length < 240; x = nextYm(x)) months.push(x);
          const last = wantG[wantG.length - 1];
          const m = ym ? ym : months.find((x) => x <= last && (wantG.includes(x) || !has(x)));
          // a month checked here already (asked by name, or not kept: stale) is the next run's, as before
          if (!m || doneHere.has(m)) break;
          doneHere.add(m);
          try {
            const i = months.indexOf(m), prevKept = i <= 0 || has(months[i - 1]);
            const kRefs: Record<string, any> = {}; Object.keys(refs).forEach((k) => { if (k < m && carry[k]) kRefs[k] = refs[k]; });
            // the outward month-level parts the month step needs: its quarter's months when the month before is kept
            const outFrom = prevKept && i >= 2 ? months[i - 2] : "";
            const ref = engineItc(rows, g, [m], { books: b || undefined, kept: kRefs, outFrom });
            b = b || ref.books;
            await keepMade();
            const cl = itcMonths({ client: String(book.client_id), co: rows.co, items: rows.items, ctx: kept.ctx, sales: rows.sales, salesSeen: rows.salesSeen, runs: rows.runs, first: inp.first, last: inp.last, gstins: inp.gstins || [],
              months: inp.months || {}, docs: inp.docs || [], bills: inp.bills || [], moves: inp.moves || {}, carry, out: ref.out }, g, [m]).months[0];
            const ic = itcCompare(ref.months[m], cl.result), stale = Object.keys(inp.status || {}).filter((x) => x <= m && inp.status[x] !== "fresh").sort();
            const wi = want.findIndex(([x, y]) => x === m && y === g); if (wi >= 0) want.splice(wi, 1);
            await rpc("gst_itc_parity_put", { p_book: book.book_id, p_ym: m, p_reg: g, p_engine: ENGINE, p_ok: ic.ok, p_max: ic.max, p_diffs: ic.diffs.slice(0, 500),
              p_notes: { tables: ic.tables, stale, kept: !stale.length, out: "3.1's advances, amendments and customers' IMS from today's engine", carryKept: Object.keys(carry).length, refsKept: Object.keys(kRefs).length,
                docs: docsN, left: want.length, ms: used() } });
            if (!stale.length) await rpc("gst_itc_month_put", { p_book: book.book_id, p_ym: m, p_reg: g, p_engine: ENGINE, p_version: version, p_carry: cl.carry, p_result: cl.result, p_ref: ref.months[m] });
            out.checked++; if (ic.ok) out.sameN++; else if (!out.first) out.first = { ym: m, reg: g, diffs: ic.diffs.slice(0, 5) };
            const u2 = used(); est = Math.max(est, u2 - u0); estWork = Math.max(estWork, u2 - u1);   // the dearest month so far (review)
          } catch (err) {
            await itcSkip(m, g, String((err as Error)?.message || err).slice(0, 300));
            break;
          }
        }
      }
      return Object.assign(out, { same: out.sameN === out.checked });
    })();
    // the context the shares were made on against the whole book's now (the same version: a guess moved with the entries)
    let drift: any = null;
    if (b && kept && kept.ctx && kept.engine === ENGINE) {
      const now = ctxOf(b), d = ctxDiff(kept.ctx, now);
      if (d.all || d.ledgers.length || d.guids.length) {
        drift = { all: d.all, ledgers: d.ledgers.slice(0, 50), guids: d.guids.slice(0, 50) };
        await rpc("gst_share_ctx_put", { p_book: book.book_id, p_run: run, p_stamp: kept.stamp, p_engine: ENGINE, p_ctx: now, p_ledgers: d.ledgers, p_guids: d.guids, p_all: d.all });
      }
    }
    return { ok: true, book: book.book_id, ym, reg, checked: done, same: same === done, sameN: same, first, drift, itc, ms: used() };
  }

    return { rest, rpc, kick, warm, shareSweep, shareParity, underLease };
  };

  return async (req: Request): Promise<Response> => {
    const cors = corsFor(req);
    const { rest, rpc, kick, warm, shareSweep, shareParity, underLease } = per();
    const reply = (code: number, body: unknown) => new Response(JSON.stringify(body), { status: code, headers: { ...cors, "Content-Type": "application/json" } });
    try {
      if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
      if (req.method !== "POST") return reply(405, { ok: false, error: "POST only" });
      let body: any;
      try { body = await req.json(); } catch { return reply(400, { ok: false, error: "Bad request" }); }
      const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      const action = String(body?.action || "");
      if (action === "warm") {
        const ck = req.headers.get("x-cron-key") || "";
        const inside = (SERVICE && jwt === SERVICE) || (ck && (await rpc("gst_cron_ok", { k: ck }).catch(() => false)) === true);
        if (!inside) return reply(401, { ok: false, error: "Not allowed." });
        return reply(200, await warm());
      }
      if (action === "share_sweep" || action === "share_parity" || action === "share_engine") {
        const ck = req.headers.get("x-cron-key") || "";
        const inside = (SERVICE && jwt === SERVICE) || (ck && (await rpc("gst_cron_ok", { k: ck }).catch(() => false)) === true);
        if (!inside) return reply(401, { ok: false, error: "Not allowed." });
        // the engine this function runs, kept for gst_share_books_due (migration 170: a book whose context another engine
        // made is due); written only when it moved. Without 170: nothing kept, the share actions go on as before
        const said = await rpc("gst_share_engine_put", { p_engine: ENGINE, p_rev: REV }).then((m) => ({ ok: true, moved: m === true }), (e) => ({ ok: false, error: String((e as Error)?.message || e).slice(0, 300) }));
        if (action === "share_engine") return reply(200, { ...said, engine: ENGINE, rev: REV });
        const id = String(body.book_id || "");
        if (!/^[0-9a-f-]{36}$/i.test(id)) return reply(400, { ok: false, error: "Say the book (book_id)." });
        if (action === "share_sweep") { const n = Math.max(1, Math.min(5000, Number(body.limit) || 3000)); return reply(200, await underLease(id, (run) => shareSweep(id, n, run))); }
        const ym = String(body.ym || ""), reg = String(body.reg || "");
        if ((ym && !YM.test(ym)) || (reg && (!REG.test(reg) || !ym))) return reply(400, { ok: false, error: "Say the month (YYYYMM; none: every month) and, if one, the registration (its state code)." });
        return reply(200, await underLease(id, (run) => shareParity(id, ym, reg, run)));
      }
      if (action !== "month") return reply(400, { ok: false, error: "Unknown action." });
      const client = String(body.client_id || ""), reg = String(body.reg || ""), ym = String(body.ym || "");
      if (!client || client.length > 200 || !REG.test(reg) || !YM.test(ym)) return reply(400, { ok: false, error: "Say the client, the registration (its state code) and the month (YYYYMM)." });
      // the caller: a signed-in, active member of the client's firm
      if (!jwt || jwt === ANON || jwt === SERVICE) return reply(401, { ok: false, kind: "auth", error: "Sign in to the firm account first." });
      let user: any;
      try { user = await rest("/auth/v1/user", jwt); } catch { return reply(401, { ok: false, kind: "auth", error: "Sign in again." }); }
      if (!user?.id) return reply(401, { ok: false, kind: "auth", error: "Sign in again." });
      const mem = (await rest("/rest/v1/members?select=firm_id,role,active&user_id=eq." + enc(user.id)).catch(() => [])) as any[];
      const member = (mem || []).find((m) => m.active);
      if (!member) return reply(403, { ok: false, kind: "firm", error: "This account is not part of a firm." });
      const firm = String(member.firm_id);
      const cl = ((await rest("/rest/v1/clients?select=id,deleted&firm_id=eq." + enc(firm) + "&id=eq." + enc(client)).catch(() => [])) || [])[0];
      if (!cl || cl.deleted) return reply(404, { ok: false, kind: "client", error: "No such client in your firm." });
      const gate = await firmGate(viaRest(rest, SERVICE), firm, client);
      if (gate) return reply(gate.status, { ok: false, kind: "gate", reason: gate.reason, error: gate.error });
      // sub-users (PLAN §2): only a client given to this person (read and queued with the service role)
      const cg = await clientGate(viaRest(rest, SERVICE), user.id, client);
      if (cg) return reply(cg.status, { ok: false, kind: "client", reason: cg.reason, error: cg.error });
      const book = await pickBook(rest, rpc, firm, client, ym);
      if (!book) return reply(404, { ok: false, kind: "books", error: "FinCom's cloud has no books of this client for " + ym + "." });
      const version = String(await rpc("gst_calc_version", { p_book: book.book_id, p_client: client }) || "");
      const k = ((await rest("/rest/v1/tally_calc_results?select=args,version,result,at&book_id=eq." + enc(book.book_id) + "&kind=eq.gst-3b&args=eq." + enc(reg + "|" + ym))) || [])[0];
      if (k && k.version === version && k.result && k.result.engine === ENGINE) return reply(200, { ok: true, book: book.book_id, version, reg, ym, result: k.result, at: k.at, cached: true });
      // a miss: queued and a background run started (gst_calc_take keeps one client to a run each 20 seconds)
      const started = (await rpc("gst_calc_want", { p_firm: firm, p_client: client, p_why: "asked", p_rev: REV })) === true;
      if (started) kick();
      return reply(200, { ok: true, book: book.book_id, version, reg, ym, result: null, pending: true, started });
    } catch (e) {
      return reply(500, { ok: false, error: String((e as Error)?.message || e).slice(0, 300) });
    }
  };
}
