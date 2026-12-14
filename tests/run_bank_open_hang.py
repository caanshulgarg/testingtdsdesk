"""python3 tests/run_bank_open_hang.py - next-fix-bank-open: opening a statement on the Bank page of a large client held
the page for 6-10 s in ONE task at a 4x slower CPU (found with run_bank_idb_hang.py's books: 15,000 made-up entries,
4,188 ledgers; a statement of 1,500 lines, a quarter needing a ledger), under IDBRequest.onsuccess (BankDB.get in
openStatement): suggestAll(b.rows, true) matched every open line's party name against every ledger of the list
(suggestRow: nameSim for each ledger, lines x ledgers; 9.6 s of the 20 s task at 4x under the profiler), and its drawing
asked NewLed.guess of every open line (NewLed.similar: nameSim with every ledger again, 8.3 s; NewLed.groupFor, 2.1 s).
Now (src/js/21 nearLedgers, src/js/22 bankSuggestSoft) the ledgers like a name are found by an index, the statement is
drawn first (its first lines, bankDrawSoft) and its lines suggested after in parts, each a task, then the new ledgers
offered worked out in parts too before they are drawn (NewLed.similar by nearLedgers too); the page itself is drawn
before the statement is read, its first drawing a task of its own.

In the built app (TDSDESK_SITE, default app/dist-test), made-up data only: a client with books of NV (15,000) made-up
entries (tests/mis_big_books.py's Day Book and masters: 4,188 ledgers) and three statements of NR (1,500) lines, every
fourth needing a ledger (its party a ledger's own name, the name with a letter changed, cut short, as a UPI handle, or
made up). With the computer SPEED_CPU (4) times slower:
 - the Bank page opened (loadBank: the newest statement read from this browser's store and suggested), then another
   statement chosen (openStatement): no task over TASK_MS (400) in either, and the statement's lines on the page within
   SHOW_MS (2,500) of each;
 - every line's suggestion once all are made exactly as before the fix: REF (default tests/fixtures/bank_open_ref.json,
   made by the app before the fix with BANKOPEN_SAVE_REF=1: a digest of each line's ledger, level and everything else a
   suggestion sets), and the same as suggestAll gives in one go for a copy of the lines;
 - a person acting while the lines are suggested in parts (statement st1): a line cleared stays cleared, a line said not
   to be its Tally entry is never ready, a bill held by a line confirmed meanwhile is not given to another line too.
Made-up data only. BANKOPEN_PORT (8617), SPEED_CPU, TASK_MS, SHOW_MS, NV, NR, BIG_DIR (a folder with mis_big_books.py's
Master.xml and DayBook.xml), BANKOPEN_PROFILE=1 (where the time of the long tasks went). Run on the React build:
TDSDESK_SITE=../app/dist-test python3 run_bank_open_hang.py"""
import os, sys, json, shutil, hashlib, tempfile, threading, functools, subprocess, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__))
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("BANKOPEN_PORT") or 8617)
CPU = float(os.environ.get("SPEED_CPU") or 4)
TASK_MS = int(os.environ.get("TASK_MS") or 400)
SHOW_MS = int(os.environ.get("SHOW_MS") or 2500)
NV = int(os.environ.get("NV") or 15000)
NR = int(os.environ.get("NR") or 1500)
REF = os.environ.get("REF") or os.path.join(HERE, "fixtures", "bank_open_ref.json")
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
# a line's suggestion as the reference keeps it: [id, ledger, level, digest of the rest] in 10 hex digits
dig = lambda x: hashlib.sha1(json.dumps(x, separators=(",", ":")).encode()).hexdigest()[:10]
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
# the client, its books (kept in this browser's store as a save keeps them) and three statements (in the bank store)
SEED = r"""async ([nv, nr]) => {
  const c = newCompany({name: "ZZ Bank Open Traders", gstin: "07AAGCL4827M1Z3"}); c.id = "cOpen";
  c.bankAccounts = [0, 1, 2].map(i => ({id: "a" + i, bank: "Zeta Bank", acct: "00998877665" + i, last4: "665" + i, ledger: "Zeta Bank " + i}));
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; Store.saveCompany(c);
  const get = async u => new Blob([await (await fetch(u)).arrayBuffer()], {type: "text/xml"});
  const ms = await Books.importMasters(await get("/__big/Master.xml")), db = await Books.importDayBook(await get("/__big/DayBook.xml"));
  const out = [];
  for (let j = 0; out.length < nv; j++) for (const v of db.vouchers){ if (out.length >= nv) break; const w = j ? JSON.parse(JSON.stringify(v)) : v; if (j){ w.id = v.id + "-" + j; if (w.guid) w.guid = v.guid + "-" + j; } out.push(w); }
  const b = {cid: c.id, vouchers: out, challans: [], alloc: {}, meta: Object.assign({}, db.meta), ledInfo: ms.info, under: ms.under, groups: ms.groups, groupInfo: ms.groupInfo, states: ms.states, gstins: ms.gstins, pans: ms.pans};
  b.map = Books.mapLedgers(b.vouchers, {});
  await Books.saveHere(c.id, b);
  // the parties' names as the bank writes them: the ledger's own, a letter changed, cut short, a UPI handle, made up
  const parties = Object.keys(ms.info).filter(n => /Traders \d|Supplies \d/.test(n)).sort();
  const SY = ["ka", "ri", "mo", "ta", "ve", "lu", "si", "no", "pa", "de", "zo", "ha", "mi", "ru", "be", "fi", "go"];
  const word = n => { let s = ""; do { s += SY[n % SY.length]; n = Math.floor(n / SY.length); } while (n); return s.toUpperCase(); };
  const stmts = [], keys = {};
  for (let s = 0; s < 3; s++){
    const sid = "st" + s, rows = [];
    for (let i = 0; i < nr; i++){
      const d = "2026-" + String(4 + (i % 6)).padStart(2, "0") + "-" + String(1 + i % 28).padStart(2, "0"), amt = 500 + ((i * 7919 + s * 13) % 90000) + (i % 4) * 0.25;
      const open = i % 4 === 0, k = (i / 4 + s) % 6, led = parties[(i * 37 + s * 101) % parties.length].toUpperCase();
      const party = k === 0 ? led : k === 1 ? led.slice(0, 3) + (led[3] === "A" ? "E" : "A") + led.slice(4) : k === 2 ? led.replace(/\s+/g, "").slice(0, 11) : word(i % 700 + 40) + " " + word((i * 7) % 300 + 20) + " TRADERS";
      const narr = k === 4 ? "UPI/" + (700000000 + i * 31 + s) + "/" + led.toLowerCase().replace(/[^a-z]/g, "").slice(0, 14) + "@okzeta/PAYMENT" : "NEFT/N" + (900000 + i * 31 + s) + "/" + party + "/MADE UP";
      rows.push({id: sid + "-" + i, fp: "fp-open-" + sid + "-" + i, date: d, debit: i % 3 ? amt : 0, credit: i % 3 ? 0 : amt, balance: 0,
        narr, dec: decodeNarr(narr, c.name), ledger: open ? "" : "Zeta Bank Charges", state: open ? "attention" : "ready", balOk: true, userSet: !open});
      keys["open|" + sid + "|" + i] = sid;
    }
    stmts.push({id: sid, acctId: "a" + s, bank: "Zeta Bank", acct: "00998877665" + s, from: "2026-04-01", to: "2026-09-30", n: rows.length, fileName: "made-up-statement-" + s + ".csv", counts: countStates(rows)});
    await BankDB.set("stmt:" + c.id + ":" + sid, rows);
  }
  await BankDB.set("stmts:" + c.id, stmts); await BankDB.set("keys:" + c.id, keys);
  return out.length; }"""
# every frame over 50 ms and its scripts (as the hang watch reads them, app/src/hangWatch.js), and every task over 50 ms
WATCH = """() => { window.__lf = []; window.__lt = []; if (window.__o) return; window.__o = 1;
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.duration < 50) return; window.__lf.push({d: Math.round(e.duration),
    sc: e.scripts.map((x) => [Math.round(x.duration), x.invoker || '', x.sourceFunctionName || '', (x.sourceURL || '').split('/').pop().split('?')[0]])}); })).observe({type: 'long-animation-frame'});
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push(Math.round(e.duration)))).observe({type: 'longtask'}); }"""
# the statement's lines on the page: polled from the press, the time they first show
SHOWN = """(sid) => new Promise((r) => { const t0 = window.__t0; const go = () => { const b = B();
  if (b && b.cur === sid && !b.loading && document.querySelectorAll('#app tbody tr[data-rid^="' + sid + '-"]').length >= 5) return r(Math.round(performance.now() - t0));
  if (performance.now() - t0 > 60000) return r(-1); setTimeout(go, 20); }; go(); })"""
# every suggestion made: no line left to suggest (the page's own mark while it suggests in parts, if it has one)
DONE = """() => new Promise((r) => { const t0 = performance.now(); const go = () => { const b = B();
  if (b && !b.loading && !b.sugRun) return r(Math.round(performance.now() - t0)); if (performance.now() - t0 > 120000) return r(-1); setTimeout(go, 50); }; go(); })"""
# each line's suggestion: [id, ledger, level, a digest of every other field a suggestion sets]
SUGS = """() => { const h = (s) => { let x = 5381; for (let i = 0; i < s.length; i++) x = ((x * 33) ^ s.charCodeAt(i)) >>> 0; return x.toString(16); };
  return B().rows.map((r) => [r.id, r.ledger || '', r.level || '', h(JSON.stringify([r.state, r.why, r.source, r.srcLabel, r.vtype, r.billId || null, r.billRef || '', r.tdsAtPay || 0, r.salesIds || null, r.splits || [], r.userSet || false, r.ruleId || null]))]); }"""
# the same lines, read again from the store and suggested in one go (suggestAll on a copy, the page's lines untouched)
ONEGO = """async (sid) => { const b = B(), was = b.rows, rows = (await BankDB.get('stmt:' + b.cid + ':' + sid)) || [];
  b.rows = rows; try { suggestAll(rows, true); } finally { b.rows = was; }
  const h = (s) => { let x = 5381; for (let i = 0; i < s.length; i++) x = ((x * 33) ^ s.charCodeAt(i)) >>> 0; return x.toString(16); };
  return rows.map((r) => [r.id, r.ledger || '', r.level || '', h(JSON.stringify([r.state, r.why, r.source, r.srcLabel, r.vtype, r.billId || null, r.billRef || '', r.tdsAtPay || 0, r.salesIds || null, r.splits || [], r.userSet || false, r.ruleId || null]))]); }"""

FN, UNDER = os.environ.get("BANKOPEN_FN"), os.environ.get("BANKOPEN_UNDER")
def profile_top(prof, n=int(os.environ.get("BANKOPEN_TOP") or 14)):
    # (as run_bank_idb_hang.py) the samples split into tasks at the idle ones; for each long task, its functions
    nodes = {x["id"]: x for x in prof["nodes"]}; parent = {}
    for x in prof["nodes"]:
        for c in x.get("children") or []: parent[c] = x["id"]
    name = lambda f: "%s %s:%d:%d" % (f["functionName"] or "(anon)", f["url"].rsplit("/", 1)[-1].split("?")[0], f["lineNumber"], f["columnNumber"])
    dt = prof.get("timeDeltas") or []; smp = prof.get("samples") or []
    tasks, cur = [], None
    for i, sid in enumerate(smp):
        d = dt[i + 1] if i + 1 < len(dt) else 0
        if nodes[sid]["callFrame"]["functionName"] == "(idle)":
            if cur: tasks.append(cur); cur = None
            continue
        cur = cur or {"ms": 0, "incl": {}}; cur["ms"] += d / 1000
        seen, x = set(), sid
        # (BANKOPEN_UNDER: the frames' own time under that function, by frame)
        if UNDER:
            chain, y = [], sid
            while y is not None: chain.append(nodes[y]["callFrame"]); y = parent.get(y)
            if any(f["functionName"] == UNDER for f in chain): k = "  [%s] %s" % (UNDER, name(chain[0])); cur["incl"][k] = cur["incl"].get(k, 0) + d / 1000
        while x is not None:
            k = name(nodes[x]["callFrame"])
            if k not in seen and not k.startswith("("): seen.add(k); cur["incl"][k] = cur["incl"].get(k, 0) + d / 1000
            # (BANKOPEN_FN: the callers of that function, two frames up)
            if FN and nodes[x]["callFrame"]["functionName"] == FN and parent.get(x) is not None:
                p1 = parent[x]; p2 = parent.get(p1); c = "  <- " + name(nodes[p1]["callFrame"]) + (" <- " + name(nodes[p2]["callFrame"]) if p2 is not None else "")
                if c not in seen: seen.add(c); cur["incl"][c] = cur["incl"].get(c, 0) + d / 1000
            x = parent.get(x)
    if cur: tasks.append(cur)
    return [(t["ms"], sorted(t["incl"].items(), key=lambda kv: -kv[1])[:n]) for t in sorted(tasks, key=lambda t: -t["ms"])[:3] if t["ms"] > 100]

def slow(pg, cdp, what, js, arg, sid):
    """js run with the computer CPU times slower: the longest task and frame, and when the lines showed"""
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU})
    pg.evaluate(WATCH); pg.wait_for_timeout(500); pg.evaluate("() => { window.__lf.splice(0); window.__lt.splice(0); }")
    prof = os.environ.get("BANKOPEN_PROFILE")
    if prof: cdp.send("Profiler.enable"); cdp.send("Profiler.setSamplingInterval", {"interval": 500}); cdp.send("Profiler.start")
    pg.evaluate("([js, a]) => { window.__t0 = performance.now(); (0, eval)(js)(a); }", [js, arg])
    shown = pg.evaluate(SHOWN, sid)
    done = pg.evaluate(DONE)
    pg.wait_for_timeout(1500)
    lf, lt = pg.evaluate("() => [window.__lf.splice(0), window.__lt.splice(0)]")
    if prof:
        for ms, top in profile_top(cdp.send("Profiler.stop")["profile"]):
            print("    a task of %d ms (profiled):" % ms); [print("      %7.0f ms  %s" % (v, k)) for k, v in top]
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
    top_t = max(lt + [0]); top_f = max([f["d"] for f in lf] + [0])
    for f in sorted(lf, key=lambda x: -x["d"])[:2]: print("    frame %d ms: %s" % (f["d"], f["sc"][:3]))
    print("  %s: longest task %d ms, longest frame %d ms, lines shown after %d ms, every suggestion made %d ms later" % (what, top_t, top_f, shown, done))
    ok(top_t <= TASK_MS, "%s, the computer %gx slower: no task over %d ms (%d ms)" % (what, CPU, TASK_MS, top_t))
    ok(0 <= shown <= SHOW_MS, "%s: the statement's lines on the page within %d ms (%d ms)" % (what, SHOW_MS, shown))
    ok(done >= 0, "%s: every suggestion made (%d ms after the lines showed)" % (what, done))

def run(br, base):
    ctx = br.new_context(viewport={"width": 1440, "height": 900}, service_workers="block")
    ctx.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:300]))
    pg.goto(base); pg.wait_for_timeout(2500); pg.evaluate(READY); pg.wait_for_timeout(800)
    n = pg.evaluate(SEED, [NV, NR])
    # opened afresh, as after a reload: the books and the statements read from this browser's stores
    pg.reload(); pg.wait_for_timeout(2500); pg.evaluate(READY); pg.wait_for_timeout(1500)
    got = pg.evaluate("""async (cid) => { await openCompany(cid); Ledgers.list(cid); return [S.books && S.books.cid === cid && (S.books.vouchers || []).length, (Ledgers.list(cid) || []).length]; }""", "cOpen")
    # (the client's own work after it is opened, its checks of the books in idle parts, is let finish first: up to a
    # minute, until three seconds go by with no task over 50 ms)
    pg.evaluate(WATCH); pg.wait_for_timeout(3000)
    for i in range(60):
        if not pg.evaluate("() => window.__lt.splice(0).length"): break
        pg.wait_for_timeout(3000)
    got = pg.evaluate("(cid) => [S.books && S.books.cid === cid && (S.books.vouchers || []).length, (Ledgers.list(cid) || []).length]", "cOpen")
    ok(got[0] == NV and got[1] > 4000, "the client's books: %d made-up entries, %d ledgers (%s)" % (n, got[1], got))
    cdp = ctx.new_cdp_session(pg)
    print("The Bank page opened (the newest statement, st2), then statement st0 chosen; the computer %gx slower" % CPU)
    slow(pg, cdp, "the Bank page opened", "(cid) => { S.tab = 'bank'; loadBank(cid); }", "cOpen", "st2")
    s2 = pg.evaluate(SUGS)
    slow(pg, cdp, "another statement chosen", "(sid) => openStatement(sid)", "st0", "st0")
    s0 = pg.evaluate(SUGS)
    one2, one0 = pg.evaluate(ONEGO, "st2"), pg.evaluate(ONEGO, "st0")
    have = {"st2": s2, "st0": s0}
    sug = lambda rows: sum(1 for r in rows if r[1])
    print("  lines given a ledger: st2 %d of %d, st0 %d of %d" % (sug(s2), len(s2), sug(s0), len(s0)))
    ok(len(s2) == NR and len(s0) == NR and sug(s2) > 50 and sug(s0) > 50, "both statements' %d lines, many of the open ones suggested a ledger (%d, %d)" % (NR, sug(s2), sug(s0)))
    ok(s2 == one2 and s0 == one0, "every line's suggestion as suggestAll gives in one go for the same lines (%d, %d differ)" % (sum(1 for a, b in zip(s2, one2) if a != b), sum(1 for a, b in zip(s0, one0) if a != b)))
    if os.environ.get("BANKOPEN_SAVE_REF"):
        os.makedirs(os.path.dirname(REF), exist_ok=True)
        with open(REF, "w") as f: json.dump({"nv": NV, "nr": NR, "lines": {k: [dig(x) for x in v] for k, v in have.items()}}, f, separators=(",", ":"))
        print("  (the suggestions saved as the reference: %s)" % REF)
    ref = json.load(open(REF)) if os.path.exists(REF) else None
    if ref and ref.get("nv") == NV and ref.get("nr") == NR:
        for sid in ("st2", "st0"):
            diff = [a for a, b in zip(have[sid], ref["lines"][sid]) if dig(a) != b]
            for a in diff[:3]: print("    %s now %s, not as before" % (sid, a))
            ok(len(have[sid]) == len(ref["lines"][sid]) and not diff, "%s: every line's suggestion exactly as before the fix (%d of %d differ)" % (sid, len(diff), len(have[sid])))
    else: ok(False, "the suggestions before the fix (%s) for NV %d, NR %d" % (REF, NV, NR))
    race(pg, cdp)
    post_switch(pg, cdp)
    saves(pg)
    ctx.close()

# Post pressed while the lines are being suggested, then another statement opened: nothing posted, said plainly (N1)
POST_SWITCH = r"""async () => { const said = [], t0 = window.toast, c0 = Bridge.call; let calls = 0;
  window.toast = (m, o) => { said.push(String(m)); return t0(m, o); }; Bridge.call = async (...a) => { calls++; return c0.apply(Bridge, a); };
  try {
    openStatement('st0'); const t = performance.now();
    while (!(B().cur === 'st0' && B().sugRun) && performance.now() - t < 30000) await new Promise(r => setTimeout(r, 10));
    const was = B().rows.filter(r => r.state === 'sent').length, on = !!B().sugRun;
    const p = postBankToTally(); await new Promise(r => setTimeout(r, 30)); const busy = B().busy;
    await openStatement('st2'); await p;
    const b = B(); await new Promise(r => setTimeout(r, 300));
    const st0 = (await BankDB.get('stmt:' + b.cid + ':st0')) || [];
    return {on, busy, said, calls, cur: b.cur, sent0: st0.filter(r => r.state === 'sent').length, was, busyAfter: b.busy};
  } finally { window.toast = t0; Bridge.call = c0; } }"""
def post_switch(pg, cdp):
    print("Post pressed while statement st0's lines are suggested, then st2 opened, the computer %gx slower" % CPU)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU})
    res = pg.evaluate(POST_SWITCH)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
    pg.evaluate(DONE); print("  %s" % {k: (v[-3:] if k == "said" else v) for k, v in res.items()})
    ok(res["on"] and "suggestions" in (res["busy"] or ""), "the press waits for the suggestions, and says so (%r)" % res["busy"])
    ok(any("Another statement was opened before its lines were ready to post, so nothing was posted" in m for m in res["said"]) and not res["calls"] and res["sent0"] == res["was"] and res["cur"] == "st2" and not res["busyAfter"],
       "st2 opened meanwhile: nothing posted, nothing sent to the bridge, said in plain words (%d bridge calls)" % res["calls"])

# a save of the lines while a statement is being read, or while another is being opened, writes nothing for it; a change
# after it is open is kept (b.rowsOf)
SAVES = r"""async () => { const b = B(), cid = b.cid, get = async (sid) => (await BankDB.get('stmt:' + cid + ':' + sid)) || [];
  const sig = (rows) => rows.length + ':' + rows.map(r => r.id + r.state + r.ledger).join('').length;
  const before = {st0: sig(await get('st0')), st2: sig(await get('st2'))};
  const p = openStatement('st0'); const during = [b.cur, b.rowsOf]; saveBank({rows: true}); bankFlush(); await p;
  while (B().sugRun) await new Promise(r => setTimeout(r, 50)); bankFlush();
  const after = {st0: sig(await get('st0')), st2: sig(await get('st2'))};
  const r = B().rows.find(x => x.state === 'attention'); const id = r && r.id; if (r){ r.note = 'made-up note'; r.ledger = ''; } saveBank({rows: true}); bankFlush(); await new Promise(r => setTimeout(r, 200));
  const kept = ((await get('st0')).find(x => x.id === id) || {}).note;
  const s0 = await get('st0'); return {before, after, during, kept, n0: s0.length, own: s0.every(x => x.id.startsWith('st0-'))}; }"""
def saves(pg):
    res = pg.evaluate(SAVES)
    print("  %s" % res)
    ok(res["during"] == ["st0", None] and res["after"]["st2"] == res["before"]["st2"] and res["n0"] == NR and res["own"], "a save while st0 is being opened (st2's lines on the page) writes nothing under st0, st2's lines are as they were (%s)" % res)
    ok(res["kept"] == "made-up note", "a change once st0 is open is kept (%s)" % res["kept"])

# A person acting while the lines are suggested in parts (review of cd94312f5), on statement st1 (not opened yet), the
# computer 4x slower: line A (suggested before) cleared by the person: stays cleared (F1); line R, which a written rule
# makes ready at once, is one the person said is not its Tally entry: never ready nor sendable (F2); line L2 (suggested
# before with bill X) confirmed by the person: bill X is not given to line L1 too, though L1 pays the same amount (F3)
RACE_SET = r"""async () => { const b = B(), cid = b.cid, key = 'stmt:' + cid + ':st1', rows = await BankDB.get(key), led = (n) => exactLedger(n);
  const sup = Ledgers.list(cid).map(l => l.name).filter(n => /Supplies \d/.test(n)), A = rows[1196], R = rows[1220], L1 = rows[1496], L2 = rows[1448], lA = sup[3], lR = sup[5], vend = sup[7];
  Object.assign(A, {state: 'suggested', ledger: lA, source: 'ledger', level: 'suggest', why: 'made up', userSet: false});
  R.notTally = ['2026-05-01|Payment|9|1|0']; b.rules.push({key: R.dec.key, dir: R.debit ? 'out' : 'in', ledger: lR, auto: true, label: 'made up', at: '2026-12-01'});
  const amt = 4321.5;
  [L1, L2].forEach(r => { r.debit = amt; r.credit = 0; r.narr = 'NEFT/N55/' + vend.toUpperCase() + '/MADE UP'; r.dec = decodeNarr(r.narr, CO(cid).name); });
  Object.assign(L2, {state: 'suggested', ledger: vend, billId: 'eRaceX', billRef: 'MU/1', source: 'bill', level: 'suggest', why: 'made up', userSet: false});
  (S.data[cid] || (S.data[cid] = {parties: {}, entries: {}, loaded: true})).entries.eRaceX = {id: 'eRaceX', status: 'approved', partyLedger: vend, snapshot: {total: amt, tds: 0}, x: {vendorName: vend, invoiceDate: '2026-03-01', invoiceNo: 'MU/1'}};
  // (L1 pays bill X when no other line holds it: suggested in one go, L2 without it)
  const c = JSON.parse(JSON.stringify(rows)), was = b.rows; Object.assign(c[1448], {billId: null, state: 'ready', userSet: true, debit: 1});
  b.rows = c; try { suggestAll(c, true); } finally { b.rows = was; }
  await BankDB.set(key, rows); return [A.id, R.id, L1.id, L2.id, lA, lR, vend, c[1496].billId, c[1220].level, c[1220].ledger, c[1220].state]; }"""
RACE_RUN = r"""async ([aid, rid, l1, l2]) => { openStatement('st1'); const seen = {acted: false, rReady: 0, rSend: 0, polls: 0};
  const t0 = performance.now(), row = (id) => B().rows.find(r => r.id === id);
  while (performance.now() - t0 < 180000){
    await new Promise(r => setTimeout(r, 20)); const b = B();
    if (b.cur !== 'st1' || !b.rows.length) continue;
    if (b.sugRun){ seen.polls++; const R = row(rid);
      if (R.state === 'ready') seen.rReady++;
      if (typeof bankSendWhy === 'function' && !bankSendWhy(R)) seen.rSend++;
      if (!seen.acted){ seen.acted = true; const A = row(aid), L2 = row(l2); seen.aWas = [A.state, A.ledger]; seen.l2Was = [L2.state, L2.billId];
        bankSetLedger(aid, ''); L2.state = 'ready'; L2.userSet = true; b.sticky.add(L2.id); saveBank({rows: true}); } }
    else if (seen.acted) break;
  }
  const A = row(aid), R = row(rid), L1 = row(l1), L2 = row(l2);
  return Object.assign(seen, {a: [A.state, A.ledger], r: [R.state, R.ledger], l1: [L1.state, L1.ledger, L1.billId], l2: [L2.state, L2.billId]}); }"""
def race(pg, cdp):
    print("A person acting while statement st1's lines are suggested in parts, the computer %gx slower" % CPU)
    ids = pg.evaluate(RACE_SET)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU})
    res = pg.evaluate(RACE_RUN, ids[:4])
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
    print("  %s" % res)
    ok(res["acted"] and res["aWas"] == ["suggested", ids[4]] and res["l2Was"] == ["suggested", "eRaceX"], "the person acted while the lines were being suggested, before A and L2 were reached (%s, %s)" % (res.get("aWas"), res.get("l2Was")))
    ok(res["a"] == ["attention", ""], "A, cleared by the person meanwhile, stays cleared (%s)" % res["a"])
    ok(res["polls"] > 3 and not res["rReady"] and not res["rSend"] and res["r"][0] != "ready" and res["r"][1] == ids[5], "R, not its Tally entry, is never ready nor sendable while suggested or after (%d of %d looks ready, %d sendable; %s)" % (res["rReady"], res["polls"], res["rSend"], res["r"]))
    ok(ids[7] == "eRaceX" and ids[8] == "auto" and ids[9] == ids[5] and ids[10] == "suggested", "(in one go: L1 pays bill X when it is free; R is given its rule's ledger at auto level, left to check: %s)" % ids[7:])
    ok(res["l2"] == ["ready", "eRaceX"] and res["l1"][2] != "eRaceX", "bill X, held by L2 confirmed meanwhile, is not given to L1 too (L1 %s)" % res["l1"])

root = tempfile.mkdtemp(prefix="bankopen-")
try:
    os.symlink(os.path.abspath(SITE), os.path.join(root, "review"))
    big = os.environ.get("BIG_DIR")
    if not big or not os.path.exists(os.path.join(big, "DayBook.xml")):
        big = os.path.join(root, "bigxml")
        subprocess.run([sys.executable, os.path.join(HERE, "mis_big_books.py"), big], check=True, stdout=subprocess.DEVNULL)
    os.symlink(os.path.abspath(big), os.path.join(root, "__big"))
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Quiet, directory=root)); srv.handle_error = lambda *a: None
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--js-flags=--max-old-space-size=8192"])
        run(br, "http://localhost:%d/review/" % PORT)
        br.close()
    srv.shutdown()
finally:
    shutil.rmtree(root, ignore_errors=True)
errs = [e for e in errors if "supabase" not in e.lower()]
ok(not errs, "no page errors %s" % errs[:3])
print("all passed" if not fails else "%d FAILED" % len(fails))
sys.exit(1 if fails else 0)
