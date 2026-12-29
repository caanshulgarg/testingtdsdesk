"""python3 run_not_through_tabs.py - "Didn't go through (n)" on every posting page (next-problem-tabs, 18-Dec-2026), on the
React build (TDSDESK_SITE=../app/dist-test). Made-up clients, lines, invoices, bills and register records only.
Per page (Bank, Purchase › Credit cards, Sales, Purchase bills with a journal, Payroll):
  - the tab and its count: only records refused, held in Import Exceptions or stuck, never closed, never a wait;
  - those entries are not under Ready to post (and its count), the waits are, each with its grey line (the FinCom label
    of the computer, never a Windows name);
  - the table (next-problem-table): Date | Voucher type | Party / narration | Bill or voucher no. | Amount | Problem | Sub problem |
    What to do | Action (one button, the rest in a small menu), Tally's words, the posting and the computer under Details;
    the counts by Problem equal the rows (each a filter), the search, the sort; phone width: no page scroll sideways;
  - FinCom's own proof (migration 247, tally_post_register_resolve): closures read the register again; a possible duplicate
    is closed with one press; "Deleted in Tally after posting" offers Post again and is never sent by itself;
  - Purchase › Problem lists only Purchase's own entries (no bank line, sales invoice or payroll voucher), its count = its rows;
  - closed entries hidden; Closed (n) lists them with Reopen (owner);
  - Delete (one, and Delete selected with Select all): the register's close as superseded with who and when, in batches of
    2,000 ids; the entry leaves the tab for Closed; uploaded again it comes in afresh and goes once (bank: the statement
    again, its line ready, a release of the bridge's own record sent; sales: the same file and number; bills: deleted in
    FinCom, the same file again);
  - the suggestions (owner only): "Already in Tally as <voucher>" with Close as duplicate, "Mark posted (Tally made it)";
  - 1,000 lines: the page drawn and the tab drawn, timed; one read of the register for the page.
SHOTS=<dir>: screenshots of each page's tab and of Ready to post's waiting line (deviceScaleFactor 2)."""
import os, re, json, time, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("NTT_PORT") or os.environ.get("STAB_PORT") or 8493)
SHOTS = os.environ.get("SHOTS", "")
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

SETUP = r"""async (o) => {
  const G = "Contour Demo Pvt Ltd", BANK = "Demo Bank", RCPT = "Sundry Receipts", PAY = "Office Rent";
  const c = newCompany({name: G, gstin: "09AAKFZ1234C1Z5"}); c.tallyName = G; c.bankAccounts = [{id: "a1", bank: "Demo Bank", acct: "0001", ledger: BANK}];
  choiceConfirm(c, "bank:a1", BANK); choiceConfirm(c, "postTo", G);
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank"; c.stats = {};
  S.data[c.id] = {parties: {}, entries: {}, loaded: true};
  const t = (m) => new Date(Date.now() - m * 60000).toISOString();
  Cloud.on = () => true; Cloud.st.firm = "f-1"; Cloud.st.members = [{user_id: "u-1", name: "Demo Owner"}];
  S.account = {me: {user_id: "u-1", role: o.role || "owner", name: "Demo Owner"}};
  TCloud.st[c.id] = {at: Date.now(), books: [{from: "2025-04-01", book: "bk1", company: G, daysAt: new Date().toISOString(), state: {doneTo: "20261201", skipped: []}}]};
  const N = o.n || 12;
  const rows = Array.from({length: N}, (_, i) => { const cr = i % 2 === 0, amt = 3000 + 57 * i, d = new Date(Date.UTC(2026, 11, 1 + (i % 15)));
    return {id: "s1-" + i, fp: ["a1", d.toISOString().slice(0, 10), cr ? 0 : amt, cr ? amt : 0, "", normName("demo line " + i).slice(0, 30)].join("|"), date: d.toISOString().slice(0, 10), debit: cr ? 0 : amt, credit: cr ? amt : 0,
      narr: (cr ? "NEFT CR DEMO CUSTOMER " : "NEFT DR DEMO LANDLORD ") + i, dec: {name: (cr ? "DEMO CUSTOMER " : "DEMO LANDLORD ") + i, mode: "NEFT"}, ledger: cr ? RCPT : PAY, state: "ready", balOk: true, userSet: true}; });
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "a1", bank: "Demo Bank", acct: "0001", from: "2026-12-01", to: "2026-12-31"}], cur: "s1", rows, rules: [], wrules: [],
    ledgers: {list: [{name: BANK, group: "Bank Accounts"}, {name: RCPT, group: "Sundry Debtors"}, {name: PAY, group: "Indirect Expenses"}, {name: "Sales 18%", group: "Sales Accounts"}, {name: "CGST Output", group: "Duties & Taxes"}, {name: "SGST Output", group: "Duties & Taxes"},
      {name: "Demo Buyer sv1", group: "Sundry Debtors"}, {name: "Demo Buyer sv2", group: "Sundry Debtors"}, {name: "Demo Buyer sv3", group: "Sundry Debtors"}, {name: "Demo Buyer sv4", group: "Sundry Debtors"},
      {name: "Demo Travels", group: "Sundry Creditors"}, {name: "Demo Stationers", group: "Sundry Creditors"}, {name: "Demo Consultants", group: "Sundry Creditors"}, {name: "Professional Charges", group: "Indirect Expenses"}, {name: "TDS Payable - Professional", group: "Duties & Taxes"}], importedAt: new Date().toISOString(), live: true}, newLed: [], keys: {}, books: {}, filter: "ready", grouped: false,
    showSettings: false, q: "", limit: 2000, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  rows.forEach(r => { S.bank.keys[r.fp] = "s1"; });
  // FinCom's copy of Tally's bank book: line 4 entered by hand in Tally (no FinCom tag)
  S.bank.books.a1 = {entries: [{date: rows[4].date, vt: "Receipt", vn: "3397", debit: rows[4].credit, credit: 0, party: "Demo Customer 4", narr: "by hand", guid: "g-hand"},
    {date: rows[8].date, vt: "Receipt", vn: "3401", debit: rows[8].credit, credit: 0, party: "Demo Customer 8", narr: "by hand", guid: "g-h8a"},
    {date: rows[8].date, vt: "Receipt", vn: "3402", debit: rows[8].credit, credit: 0, party: "Demo Customer 8", narr: "by hand", guid: "g-h8b"}]};
  // the sales list
  S.sales = {cid: c.id, loading: false, list: [], cfg: {ledgers: {sales: "Sales 18%", cgst: "CGST Output", sgst: "SGST Output"}}, sel: new Set(), sticky: new Set(), undo: null, filter: "ready", q: "", hist: {}};
  const inv = (id, no, st, more) => Object.assign({id, status: st, customerLedger: "Demo Buyer " + id, hash: "h-" + id, x: {date: "2026-12-05", number: no, customerName: "Demo Buyer " + id, customerGstin: "", taxable: 1000, cgst: 90, sgst: 90, igst: 0, total: 1180, rate: 18}}, more || {});
  S.sales.list = [inv("sv1", "INV-1", "ready"), inv("sv2", "INV-2", "ready"), inv("sv3", "INV-3", "ready"), inv("sv4", "INV-4", "ready")];
  // what the bridge said and what the register holds
  const reg = (fid, kind, state, words, more) => Object.assign({fincom_id: fid, entry_id: fid, kind, company: G, state, master_id: null, id_inferred: false, vch_type: kind === "bank" ? "Payment" : kind === "sales" ? "Sales" : "Journal", vch_no: "", vch_date: "2026-12-05", amount: 1180,
    tally_words: words, job_id: "jq", source: "reply", changed_by: null, changed_at: t(30), queued_at: t(3000), sent_at: t(2990), settled_at: t(30), sub_code: null, closed_at: null, closed_as: null, closed_note: null}, more || {});
  const R = window.__reg = [
    reg("s1-0", "bank", "refused", "Not sent: Tally has more than one ledger matching 'Sundry Receipts'. Choose one."),
    reg("s1-1", "bank", "needs_review", "Tally's reply: created 0 of 1, exceptions 1: Ledger 'Demo Office Rent' does not exist!"),
    reg("s1-2", "bank", "sent", "No word from the FinCom Bridge on this posting for 2 hours"),
    reg("s1-3", "bank", "refused", "Not posted yet: Tally is closed on the computer that has this client", {job_id: "jw"}),
    reg("s1-4", "bank", "refused", "Tally's reply: created 0 of 1, exceptions 1"),
    reg("s1-5", "bank", "refused", "Voucher No. is missing", {closed_at: t(60), closed_as: "duplicate", closed_note: "Same as Payment 12 (Demo Owner)"}),
    reg("s1-6", "bank", "queued", "", {job_id: "jw", queued_at: t(60), changed_at: t(60)}),   // (queued an hour ago: a wait; over a day: stuck, BANK-03)
    reg("s1-7", "bank", "needs_review", "Tally's reply: created 3 of 4, exceptions 1: Ledger 'Somebody Else' does not exist!"),
    reg("s1-8", "bank", "refused", "Tally's reply: created 0 of 1, exceptions 1", {job_id: "jw"}),
    reg("dc-tp-202611-cmx-p1", "voucher", "needs_review", "Tally's reply: created 0 of 1, exceptions 1", {vch_type: "Payroll", vch_no: "", job_id: "jp"}),
    reg("dc-tp-202611-cmx-p4", "voucher", "in_tally", "", {vch_type: "Payroll", vch_no: "132313", master_id: "132313"}),
    reg("sv1", "sales", "refused", "Tally's reply: created 0 of 1: GSTIN of the party is not valid"),
    reg("sv2", "sales", "refused", "FinCom Bridge could not be reached for over 6 hours", {job_id: "jw"}),
    reg("sv3", "sales", "needs_review", "Tally's reply: created 0 of 1, exceptions 1: Duplicate Voucher Number"),
    reg("pb1", "bill", "refused", "Tally's reply: created 0 of 1, exceptions 1: Ledger 'Demo Travel' does not exist!"),
    reg("pb2", "bill", "refused", "Not posted yet: Tally is closed on the computer that has this client", {job_id: "jw"}),
    reg("jv-demo-1", "journal", "refused", "Tally's reply: created 0 of 1: Voucher type 'Demo JV' is inactive", {vch_no: "JV-7"}),
    reg("dc-tp-demo-1", "voucher", "refused", "Tally's reply: created 0 of 1, exceptions 1: Cost Centre 'Demo Employee' does not exist!", {vch_type: "Payroll", vch_no: "PR-11"})];
  for (let i = 0; i < (o.extra || 0); i++) R.push(reg("s1-" + (12 + i), "bank", i % 4 === 0 ? "queued" : "refused", i % 4 === 0 ? "" : i % 2 ? "Voucher No. is missing" : "Not posted yet: Tally is closed", {job_id: "jw", queued_at: t(60), changed_at: t(60)}));
  // a bank line's record is by its FinCom tag (the fingerprint's), as FinCom's posting keeps it
  R.forEach(g => { if (g.kind === "bank" && g.fincom_id === g.entry_id){ const r = rows.find(x => x.id === g.entry_id); if (r) g.fincom_id = fpHash(r.fp); } });
  window.__regAsked = [];
  TCloud.restAll = async (u) => {
    if (/^tally_post_register/.test(u)){ window.__regAsked.push(u); return JSON.parse(JSON.stringify(window.__reg)); }
    if (/tally_post_jobs/.test(u)) return JSON.parse(JSON.stringify(window.__jobs));
    return []; };
  window.__jobs = [{id: "jq", client_id: c.id, company: G, status: "done", n: 1, created_at: t(3000), updated_at: t(2990), taken_by: "go-old", entry_ids: [], results: [], items: []},
    {id: "jw", client_id: c.id, company: G, status: "waiting", n: 4, done: 0, created_at: "2026-12-16T05:00:00Z", updated_at: t(200), taken_by: "go-a", device_id: "dev-a", first_taken_at: "2026-12-16T05:01:00Z", attempts: 1,
      entry_ids: ["s1-3", "s1-6", "sv2", "pb2"], results: [], items: [{id: "s1-3", state: "waiting"}, {id: "s1-6", state: "waiting"}, {id: "sv2", state: "waiting"}, {id: "pb2", state: "waiting"}]}];
  window.__rpc = [];
  TCloud.rpc = async (fn, a) => { window.__rpc.push([fn, JSON.parse(JSON.stringify(a || {}))]);
    if (fn === "tally_status") return TCloud.st[a.p_client] ? TCloud.st[a.p_client].books : [];
    if (fn === "tally_post_register_claim"){ const g = window.__reg.find(x => x.fincom_id === a.p_fincom_id); if (!g) return {ok: false, error: "not in this firm's register"};
      if (g.claimed_by && g.claimed_by !== a.p_entry_id && !a.p_force_if_gone) return {ok: false, claimed_by: g.claimed_by}; g.claimed_by = a.p_entry_id; return {ok: true, claimed_by: a.p_entry_id}; }
    if (fn === "tally_post_register_close"){ let n = 0; const sk = []; a.p_fincom_ids.forEach(id => { const g = window.__reg.find(x => x.fincom_id === id); if (!g){ sk.push({id, why: "not in this firm's register"}); return; }
        if (a.p_reopen){ g.closed_at = null; g.closed_as = null; g.closed_note = null; } else { g.closed_at = new Date().toISOString(); g.closed_as = a.p_as; g.closed_note = a.p_note; } n++; });
      return {ok: true, closed: a.p_reopen ? 0 : n, reopened: a.p_reopen ? n : 0, skipped: sk}; }
    return {ok: true}; };
  Cloud.api = async () => [];
  CloudJobs.list = null; CloudJobs.at = 0; CloudJobs.tried = {};
  const dev = {id: "dev-a", name: "PC-SECRETNAME · SECRET\\asha", revoked: false, last_seen: "2026-12-16T08:00:00Z",
    info: {computer: "PC-SECRETNAME", beat: {at: "2026-12-16T08:00:00Z", every: 30, tally: false, tallyState: "closed", open: []}, bridges: {"go-a": {computer: "PC-SECRETNAME", user: "SECRET\\asha", at: "2026-12-16T08:00:00Z", every: 30, tallyState: "closed", open: []}, "go-old": {version: "2.5.30", at: "2026-12-16T08:00:00Z", every: 30}}}};
  TLight.refresh = function(){ return Promise.resolve(); };
  TLight.st = {at: Date.now(), busy: false, by: {}, devs: [dev], all: [dev], cos: [{company: G, client_id: c.id, device_id: "dev-a"}]};
  PcName.label = (id) => id === "dev-a" ? "Computer K7R" : "a computer";
  PostCheck.due = () => false;
  await openCompany(c.id);
  S.bank.loading = false;
  const mk = (id, n, no, amt) => { const e = newEntry("Manual entry"); e.id = id; Object.assign(e.x, {vendorName: n, vendorGstin: "", invoiceNo: no, invoiceDate: "2026-12-03", taxable: amt, total: amt});
    e.natureId = "professional"; e.partyLedger = n; e.expenseLedger = "Professional Charges"; e.fileHash = "fh-" + id; S.data[c.id].entries[e.id] = e; approve(e); e.approvedAt = t(5000); return e; };
  mk("pb1", "Demo Travels", "DT/1", 4200); mk("pb2", "Demo Stationers", "DS/9", 950); mk("pb3", "Demo Consultants", "DC/3", 15000);
  c.hashes = Object.assign({}, c.hashes, {"fh-pb1": {e: "pb1"}});
  TallyProof.at[c.id] = Date.now(); TallyProof.check = async () => 0;
  window.autoPostTo = async () => {};
  await CloudJobs.load(true);
  render();
  for (let i = 0; i < 150 && (typeof PostReg === "undefined" || typeof FCNotThrough === "undefined"); i++) await new Promise(r => setTimeout(r, 100));
  await PostReg.load(c.id, true);
  render();
  return c.id;
}"""

def boot(br, scale=1, role="owner", n=12, extra=0):
    ctx = br.new_context(viewport={"width": 1440, "height": 950}, device_scale_factor=scale)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    pg.evaluate("() => { POSTED_KEEP_MS = 1e13; }")
    cid = pg.evaluate(SETUP, {"role": role, "n": n, "extra": extra}); pg.wait_for_timeout(1200)
    if pg.locator(".firmsetup-scrim button:has-text('Later')").count(): pg.click(".firmsetup-scrim button:has-text('Later')"); pg.wait_for_timeout(300)
    return ctx, pg, cid

E = None
def txt(pg, sel): return pg.inner_text(sel).replace("\n", " ").strip() if pg.locator(sel).count() else ""
def ntrows(pg): return pg.evaluate("Array.from(document.querySelectorAll('#app [data-nt-panel] [data-nt-row]')).map(r => [r.getAttribute('data-nt-row'), r.getAttribute('data-nt-main'), r.getAttribute('data-nt-sub')])")
def heads(pg, sel="[data-nt-panel]"): return pg.evaluate("(s) => Array.from(document.querySelectorAll('#app ' + s + ' [data-pt-table] thead th')).map(t => t.innerText.replace(/[↑↓]/g, '').trim()).filter(Boolean)", sel)
def jsclick(pg, sel): pg.evaluate("(s) => document.querySelector(s).click()", sel); pg.wait_for_timeout(300)
def tc(pg, sel): return pg.evaluate("(s) => { const e = document.querySelector(s); return e ? e.textContent.replace(/\\s+/g, ' ').trim() : ''; }", sel)
def count(pg): return int((re.findall(r"\d+", txt(pg, '#app [data-nt-tab] [data-nt-count]')) or ["-1"])[0])
def open_tab(pg): pg.click("#app [data-nt-tab]"); pg.wait_for_timeout(500)
def back_ready(pg): pg.click('#app .statebar [data-state="ready"]'); pg.wait_for_timeout(500)
def shot(pg, name):
    if SHOTS: os.makedirs(SHOTS, exist_ok=True); pg.screenshot(path=os.path.join(SHOTS, name), full_page=False)
def confirm(pg, fill=None):
    pg.wait_for_selector("#confirmBox", timeout=3000)
    for k, v in (fill or {}).items(): pg.fill("#confirmBox " + k, v)
    pg.click('#confirmBox [data-cbx="yes"]'); pg.wait_for_timeout(900)
COLS = ["Date", "Voucher type", "Party / narration", "Bill or voucher no.", "Amount", "Problem", "Sub problem", "What to do", "Action"]

with sync_playwright() as p:
    br = p.chromium.launch()
    # ------------------------------------------------------------------ Bank
    print("Bank")
    ctx, pg, cid = boot(br, 2 if SHOTS else 1)
    E = pg.evaluate
    pg.evaluate("() => { S.tab = 'bank'; S.bank.filter = 'ready'; render(); }"); pg.wait_for_timeout(900)
    # (next-fix-popup) besides the firm-wide notice's one read (every client: entries not in Tally yet, lib/notInTally.js)
    own = [u for u in E("window.__regAsked") if not u.startswith("tally_post_register?select=client_id,fincom_id,entry_id,kind,state,sub_code,tally_words,")]
    ok(len(own) >= 1 and all("client_id=eq." in u and "closed_at" in u for u in own), "one read of the register for the client, with sub_code and closed_at (%d reads)" % len(own))
    tabs = E("Object.fromEntries(S.bank.rows.map(r => [r.id, bankTabOf(r)]))")
    ok(count(pg) == 6, "the tab's count: 6 (refused, held, stuck, a batch held, two set aside) (%s; %s)" % (count(pg), tabs))
    ready = E("tabCounts(bankRangeRows()).ready")
    ok(tabs["s1-3"] == "ready" and tabs["s1-6"] == "ready" and tabs["s1-5"] == "closed" and all(tabs["s1-%d" % i] == "gone" for i in (0, 1, 2, 4, 7, 8)) and ready == 5,
       "Ready to post keeps the waits (Tally closed, queued) and not the 6 nor the closed one (ready %d)" % ready)
    lines = E("Array.from(document.querySelectorAll('#app [data-nt-wait]')).map(x => x.innerText)")
    ok(len(lines) == 2 and any(re.match(r"Waiting: FinCom Bridge on the Tally computer is off since 1:30 PM on 16-Dec", l) for l in lines) and any(l.startswith("Not posted on 16-Dec: Tally was closed.") for l in lines) and not any(re.search("SECRET|asha|PC-|K7R", l) for l in lines),
       "the two waits' grey lines: no computer name or label; off since the bridge's last beat (%s)" % lines)
    shot(pg, "bank-ready-waiting-line.png")
    # (review 8) Post leaves the lines under the tab and the closed one out, quietly; their own Send again lets one through
    ids = E("FCGone.bankPostIds(B()).sort()")
    ok(sorted(ids) == sorted(["s1-3", "s1-6"] + ["s1-%d" % i for i in range(9, 12)]), "Bank Post sends only the ready lines, none under the tab or closed (%s)" % ids)
    ok("s1-0" in E("(FCGone.sendNow(['s1-0']), FCGone.bankPostIds(B(), ['s1-0', 's1-1']) || ['s1-0', 's1-1'])"), "Send again lets its own line through, not the others")
    # (review 1) a line uploaded again whose record an owner closed as a DUPLICATE: held, never posted afresh, no release
    dup = E("""() => { const b = S.bank, o = b.rows.find(r => r.id === 's1-5'), n = Object.assign({}, o, {id: 'sX-5', ntDel: undefined}); b.rows.push(n); PostStep.memo = null;
      const out = {tab: bankTabOf(n), why: bankSendWhy(n, b), rel: postReleased([n]).length}; b.rows.pop(); PostStep.memo = null; return out; }""")
    ok(dup["tab"] == "closed" and dup["why"] == "closed" and dup["rel"] == 0, "a re-uploaded copy of a line closed as a duplicate stays held, no bridge release (%s)" % dup)
    open_tab(pg)
    r = ntrows(pg)
    ok(heads(pg)[-9:] == COLS, "the columns (%s)" % heads(pg))
    ok(dict((x[0], x[1]) for x in r) == {"s1-0": "refused", "s1-1": "exception", "s1-2": "stuck", "s1-4": "duplicate", "s1-7": "exception", "s1-8": "duplicate"}, "the rows and their problems (the two alike in Tally: Duplicate) (%s)" % r)
    ok("Demo Office Rent" in txt(pg, '#app [data-nt-row="s1-1"] [data-nt-act=create_ledger]'), "a missing ledger: Create ledger “Demo Office Rent” (%s)" % txt(pg, '#app [data-nt-row="s1-1"] .pt-acts'))
    ok(E("!!document.querySelector('#app [data-nt-row=\"s1-0\"] [data-nt-act=edit_entry]')"), "two ledgers alike: Open the entry")
    ok(not E("!!document.querySelector('#app [data-nt-row=\"s1-2\"] [data-nt-act]')"), "stuck with no word: FinCom puts it back by itself (words, no button)")
    ok("Receipt 3397" in txt(pg, '#app [data-nt-row="s1-4"] [data-nt-fix]') and txt(pg, '#app [data-nt-row="s1-4"] [data-nt-sug-close]') == "Close as duplicate" and "entered by hand" in txt(pg, '#app [data-nt-row="s1-4"] [data-pt-sub]'),
       "possible duplicate: looks like Receipt 3397 in Tally (entered by hand), Close as duplicate the one button (%s)" % txt(pg, '#app [data-nt-row="s1-4"]'))
    ok(txt(pg, '#app [data-nt-row="s1-8"] [data-nt-fix]').startswith("2 possible matches in Tally; check") and not E("!!document.querySelector('#app [data-nt-row=\"s1-8\"] [data-nt-sug-close]')"), "two vouchers alike: '2 possible matches in Tally; check…', no one-press Close")
    ok("2.5.30" in tc(pg, '#app [data-nt-row="s1-4"] [data-nt-act=install_bridge]') and not E("!!document.querySelector('#app [data-nt-row=\"s1-8\"] [data-nt-act=install_bridge]')"), "Get FinCom Bridge only where the posting's bridge is known older than 2.5.34")
    ok(E("!!document.querySelector('#app [data-nt-row=\"s1-7\"] [data-nt-sug-mark]')"), "suggested: Mark posted (Tally made it) for the line the batch reply did not name")
    ok(E("FCNotThrough.nameLike('Demo Customer 4', 'DEMO CUSTOMER 4')") and not E("FCNotThrough.nameLike('Demo Customer 4', 'Demo Customer 5')") and not E("FCNotThrough.nameLike('Sundry Receipts', 'Demo Customer 4')"), "names compared word for word, numbers too")
    ok(E("FCNotThrough.ntList('bank') === FCNotThrough.ntList('bank')"), "the list worked out once for the same data")
    oth = E("""async () => { window.__reg.push(Object.assign({}, window.__reg[0], {fincom_id: 'tag-other', entry_id: 's9-1', vch_no: '77', vch_date: '2026-11-03', tally_words: 'Voucher No. is missing'})); await PostReg.load(S.coId, true);
      const l = FCNotThrough.ntList('bank').rows.filter(it => it.kind === 'bankOther').map(it => it.id); S.cardTab = true; const c = FCNotThrough.ntList('bank').rows.filter(it => it.kind === 'bankOther').length; S.cardTab = false;
      window.__reg.pop(); await PostReg.load(S.coId, true); return {l, c}; }""")
    ok(oth == {"l": ["s9-1"], "c": 0}, "the Bank count covers the client's other statements too (from the register); not on the card page (%s)" % oth)
    kinds = E("Object.fromEntries(FCNotThrough.ntList('bank').rows.map(it => [it.id, FCNotThrough.delKind(it)]))")
    ok(kinds == {"s1-0": "safe", "s1-1": "held", "s1-2": "", "s1-4": "safe", "s1-7": "check", "s1-8": "safe"}, "Delete: refused safe, in review held, a batch made in part to be checked first, stuck none (%s)" % kinds)
    shot(pg, "bank-didnt-go-through.png")
    # (next-problem-table) the counts by Problem equal the rows, each a filter; the search; the sort; Details closed until asked
    sm = E("""() => { const p = document.querySelector('#app [data-nt-panel]'); const n = (k) => +((p.querySelector('[data-pt-filter=\"' + k + '\"] b') || {}).textContent || -1);
      return {all: n(''), dup: n('duplicate'), ref: n('refused'), held: n('exception'), stuck: n('stuck'), rows: p.querySelectorAll('[data-nt-row]').length, tab: +p.getAttribute('data-nt-n')}; }""")
    ok(sm["all"] == sm["rows"] == sm["tab"] == count(pg) == 6 and sm["dup"] + sm["ref"] + sm["held"] + sm["stuck"] == sm["all"] and sm["dup"] == 2, "the counts at the top: %s; the tab's count = the rows shown" % sm)
    pg.click('#app [data-nt-panel] [data-pt-filter="duplicate"]'); pg.wait_for_timeout(300)
    ok(sorted(x[0] for x in ntrows(pg)) == ["s1-4", "s1-8"], "the filter Duplicate: its 2 rows (%s)" % ntrows(pg))
    pg.click('#app [data-nt-panel] [data-pt-filter=""]'); pg.wait_for_timeout(300)
    pg.fill('#app [data-nt-panel] [data-pt-search]', "somebody else"); pg.wait_for_timeout(300)
    ok([x[0] for x in ntrows(pg)] == ["s1-7"], "the search (Tally's words too): %s" % ntrows(pg))
    pg.fill('#app [data-nt-panel] [data-pt-search]', ""); pg.wait_for_timeout(300)
    pg.click('#app [data-nt-panel] [data-pt-sort="amount"]'); pg.wait_for_timeout(300)
    am = E("Array.from(document.querySelectorAll('#app [data-nt-panel] [data-nt-row] .pt-c-amount')).map(t => +t.textContent.replace(/[^0-9.]/g, ''))")
    ok(am == sorted(am) and len(am) == 6, "sorted by amount (%s)" % am)
    main_txt = E("Array.from(document.querySelectorAll('#app [data-nt-panel] [data-nt-row]')).map(r => r.innerText).join(' | ')")
    ok(E("document.querySelectorAll('#app [data-pt-details-row]').length") == 0 and not re.search(r"\bjq\b|\bjw\b|already sent|Tally's reply:|SECRET|asha|PC-", main_txt), "the rows: no Tally's raw words, no posting id, no Windows name (%s)" % main_txt[:160])
    pg.click('#app [data-nt-row="s1-1"] [data-pt-details]'); pg.wait_for_timeout(300)
    det = txt(pg, '#app [data-pt-details-row="bank:s1-1"]')
    ok("Tally's reply: created 0 of 1, exceptions 1: Ledger 'Demo Office Rent' does not exist!" in det and "jq" in det and not re.search("SECRET|asha|PC-", det), "Details: Tally's words and the posting, never a Windows name (%s)" % det[:200])
    shot(pg, "bank-problem-table-details.png")
    # FinCom's proof (migration 247): one call; what it closed is read again; possible: Close with one press; deleted: Post
    # again, never sent by itself
    pf = E("""async () => { const tag = (i) => String(fpHash(S.bank.rows.find(r => r.id === i).fp)), rpc0 = TCloud.rpc, sent = []; window.__res = 0;
      const pb0 = window.postBankToTally; window.postBankToTally = function () { sent.push([].slice.call(arguments)); return Promise.resolve(); };
      TCloud.rpc = async (fn, a) => { if (fn === 'tally_post_register_resolve') { window.__res++; const g = window.__reg.find(x => x.entry_id === 's1-2'); return {ok: true, closed: 0, settled: 0,
          items: [{fincom_id: tag('s1-0'), verdict: 'possible', n: 1, vch_type: 'Receipt', vch_no: '3501', vch_date: '2026-12-05'}, {fincom_id: tag('s1-1'), verdict: 'deleted', deleted_vno: '4201', deleted_at: '2026-12-12T05:54:00Z'},
          {fincom_id: tag('s1-8'), verdict: 'possible', n: 1, vch_type: 'Receipt', vch_no: '3602', vch_date: '2026-12-09', own_ledger: 'Demo Bank A', twin_ledger: 'Demo Bank B'},
          {fincom_id: tag('s1-7'), verdict: 'possible', why: 'readdressed', n: 1, vch_type: 'Payment', vch_no: '3702', vch_date: '2026-12-08', own_ledger: 'Demo Bank B', twin_ledger: 'Demo Bank B', first_ledger: 'Demo Bank A'}]}; }
        if (/^tally_post_(register_(release|claim)|settle_ask|job_retry)|queue/.test(fn)) sent.push(fn); return rpc0(fn, a); };
      FCNotThrough.proofAgain(); await PostReg.load(S.coId, true); render(); await new Promise(r => setTimeout(r, 900));
      const row = (i) => document.querySelector('#app [data-nt-row="' + i + '"]');
      const out = {asked: window.__res, s0: row('s1-0').getAttribute('data-nt-main') + '|' + row('s1-0').querySelector('[data-pt-sub]').textContent + '|' + ((row('s1-0').querySelector('[data-nt-sug-close]') || {}).textContent || ''),
        s7: row('s1-7').querySelector('[data-pt-sub]').textContent + '|' + row('s1-7').querySelector('[data-nt-fix]').textContent + '|' + ((row('s1-7').querySelector('[data-nt-sug-close]') || {}).textContent || ''),
        s8: row('s1-8').querySelector('[data-pt-sub]').textContent + '|' + row('s1-8').querySelector('[data-nt-fix]').textContent + '|' + ((row('s1-8').querySelector('[data-nt-sug-close]') || {}).textContent || ''),
        s1: row('s1-1').querySelector('[data-pt-sub]').textContent + '|' + ((row('s1-1').querySelector('.pt-primary') || {}).textContent || '') + '|' + row('s1-1').querySelector('[data-nt-fix]').textContent, sent: sent.slice()};
      window.__pf = {rpc0, pb0, sent}; return out; }""")
    ok(pf["asked"] >= 1 and pf["s0"] == "duplicate|Possible duplicate|Close as duplicate", "FinCom's proof: a possible duplicate, with Close as duplicate (%s)" % pf)
    ok(pf["s1"].startswith("Deleted in Tally after posting|Post again|Posted as") and "4201" in pf["s1"] and pf["sent"] == [], "deleted in Tally after posting: Post again offered, nothing sent by itself (%s)" % pf)
    ok(pf["s7"].startswith("Possible duplicate (bank changed)|Possible duplicate — first sent to Demo Bank A, later to Demo Bank B; the copy in Tally is in Demo Bank B") and pf["s7"].endswith("|Close as duplicate"),
       "(second review) the bank re-addressed: possible, both ledgers named, never closed by FinCom, one press for the owner (%s)" % pf["s7"])
    ok(pf["s8"].startswith("Possible duplicate (other bank ledger)|Possible duplicate — the same entry is in Tally under Demo Bank B, not Demo Bank A") and pf["s8"].endswith("|Close as duplicate"),
       "the same entry in Tally under another bank ledger: possible, both ledgers named, Close for the owner (%s)" % pf["s8"])
    shot(pg, "bank-problem-table-proof.png")
    # (review M2) Post again on an entry FinCom's cloud closed in the background: the register read afresh, nothing sent
    E("() => { window.__t = []; window.toast = (m) => window.__t.push(String(m)); const g = window.__reg.find(x => x.fincom_id === String(fpHash(S.bank.rows.find(r => r.id === 's1-1').fp))); g.closed_at = new Date().toISOString(); g.closed_as = 'duplicate'; g.closed_note = 'Duplicate — already in Tally as Receipt 4999 dated 02-Dec-2026. Closed by FinCom'; }")
    n3 = len(E("window.__rpc"))
    pg.click('#app [data-nt-row="s1-1"] [data-nt-post-again]'); pg.wait_for_timeout(900)
    sent3 = [f for f, a in E("window.__rpc")[n3:] if f not in ("tally_post_register_resolve",)]
    ok(any(t.startswith("Not sent: this entry was just closed as a duplicate") for t in E("window.__t")) and not [f for f in sent3 if re.search("release|settle|enqueue|claim", f)] and E("window.__pf.sent.length") == 0,
       "(M2) Post again after a close in the background: the register read afresh, said, nothing sent (%s; %s)" % (E("window.__t")[-1:], sent3))
    E("async () => { const g = window.__reg.find(x => x.closed_note && /Receipt 4999/.test(x.closed_note)); g.closed_at = null; g.closed_as = null; g.closed_note = null; await PostReg.load(S.coId, true); render(); }"); pg.wait_for_timeout(400)
    n0 = len([1 for f, a in E("window.__rpc") if f == "tally_post_register_close"])
    pg.click('#app [data-nt-row="s1-0"] [data-nt-sug-close]'); pg.wait_for_timeout(800)
    cl = [a for f, a in E("window.__rpc") if f == "tally_post_register_close"][n0:]
    ok(len(cl) == 1 and cl[0]["p_as"] == "duplicate" and cl[0]["p_note"].startswith("Already in Tally as Receipt 3501") and "Demo Owner" in cl[0]["p_note"], "Close as duplicate: one press, the note says of what (%s)" % cl)
    # (review M1) Close selected as duplicates: the one in Tally under another bank ledger named in a confirm; the real count
    E("() => { window.__t = []; window.toast = (m) => window.__t.push(String(m)); }")
    n2 = len([1 for f, a in E("window.__rpc") if f == "tally_post_register_close"])
    pg.click('#app [data-nt-tick="s1-8"]'); pg.click('#app [data-nt-tick="s1-4"]'); pg.wait_for_timeout(200)
    pg.click("#app [data-nt-close-sel]"); pg.wait_for_selector("#confirmBox")
    led = txt(pg, "#confirmBox [data-nt-ledgers]")
    ok("in Tally under Demo Bank B, not Demo Bank A" in led and "DEMO CUSTOMER 4" not in led, "(M1) bulk close: the entry under another bank ledger named in a confirm (%s)" % led)
    pg.click('#confirmBox [data-cbx="yes"]'); pg.wait_for_timeout(900)
    cl2 = [a for f, a in E("window.__rpc") if f == "tally_post_register_close"][n2:]
    ok(len(cl2) == 2 and E("window.__t.slice(-1)[0]").startswith("2 entries closed as duplicates."), "(M1) one call each, the real count said (%s)" % E("window.__t.slice(-1)[0]"))
    E("async () => { window.__reg.forEach(g => { if (g.closed_as === 'duplicate' && /Already in Tally as/.test(g.closed_note || '')) { g.closed_at = null; g.closed_as = null; g.closed_note = null; } }); await PostReg.load(S.coId, true); render(); }")
    E("async () => { const g = window.__reg.find(x => x.closed_as === 'duplicate' && x.entry_id === 's1-0'); if (g) { g.closed_at = null; g.closed_as = null; g.closed_note = null; } TCloud.rpc = window.__pf.rpc0; window.postBankToTally = window.__pf.pb0; FCGone && 0; await PostReg.load(S.coId, true); render(); }")
    E("() => FCNotThrough.proofOff()"); pg.wait_for_timeout(500)
    # phone width: no page scroll sideways
    pg.set_viewport_size({"width": 390, "height": 844}); pg.wait_for_timeout(600)
    sw = E("() => ({doc: document.documentElement.scrollWidth, win: window.innerWidth, rows: document.querySelectorAll('#app [data-nt-row]').length})")
    ok(sw["doc"] <= sw["win"] and sw["rows"] >= 5, "phone width (390): no page scroll sideways (%s)" % sw)
    pg.set_viewport_size({"width": 1440, "height": 950}); pg.wait_for_timeout(400)
    # (review 2) Check Tally first, then Delete
    ok(pg.locator('#app [data-nt-row="s1-7"] [data-nt-del]').count() == 0 and pg.locator('#app [data-nt-row="s1-7"] [data-nt-check]').count() == 1, "s1-7 (may already be in Tally): Check Tally first, no Delete yet")
    jsclick(pg, '#app [data-nt-row="s1-7"] [data-nt-check]'); pg.wait_for_timeout(700)
    ck = [a for f, a in E("window.__rpc") if f == "tally_post_settle_ask"]
    ok(ck and ck[-1]["p_job"] == "jq", "Check Tally first asks the bridge to look (tally_post_settle_ask), nothing sent (%s)" % ck[-1:])
    E("""() => { PostChecks.by[S.coId] = {at: Date.now(), key: 'k', m: new Map([['jq|s1-7', {job_id: 'jq', entry_id: 's1-7', state: 'notseen'}]]), sig: 'x'}; PostChecks.load = async () => {}; render(); }"""); pg.wait_for_timeout(500)
    ok(pg.locator('#app [data-nt-row="s1-7"] [data-nt-del][data-nt-del-kind=held]').count() == 1, "once the bridge did not find it: Delete, with the person's word")
    # Closed (1), Reopen
    ok(txt(pg, "#app [data-nt-closed-link]") == "Closed (1)", "Closed (1) (%s)" % txt(pg, "#app [data-nt-closed-link]"))
    pg.click("#app [data-nt-closed-link]"); pg.wait_for_timeout(400)
    ok([x[0] for x in ntrows(pg)] == ["s1-5"] and pg.locator("#app [data-nt-reopen]").count() == 1, "Closed lists the closed line, with Reopen")
    pg.click("#app [data-nt-reopen]"); confirm(pg, {"input#ntWhy": "not a duplicate"})
    rp = [a for f, a in E("window.__rpc") if f == "tally_post_register_close"]
    ok(rp and rp[-1]["p_reopen"] is True and len(rp[-1]["p_fincom_ids"]) == 1, "Reopen: tally_post_register_close(ids, null, note, true) (%s)" % rp[-1:])
    pg.click("#app [data-nt-closed-link]"); pg.wait_for_timeout(400)
    ok(count(pg) == 7, "reopened: back in the tab (%d)" % count(pg))
    # Delete one (refused: safe)
    jsclick(pg, '#app [data-nt-row="s1-0"] [data-nt-del]')
    body = txt(pg, "#confirmBox")
    ok("The entry may already be in Tally, or a copy may be sitting in Tally's Import Exceptions" in body and "ntSure" not in E("document.getElementById('confirmBox').innerHTML"), "Delete asks once; a refused entry needs no 'I checked Tally'")
    confirm(pg)
    rp = [a for f, a in E("window.__rpc") if f == "tally_post_register_close"][-1]
    T = lambda i: E("(i) => fpHash(S.bank.rows.find(r => r.id === i).fp)", i)
    ok(rp["p_as"] == "superseded" and rp["p_fincom_ids"] == [T("s1-0")] and rp["p_note"].startswith("Deleted from FinCom's list by Demo Owner on ") and rp["p_reopen"] is False, "Delete: closed as superseded, who and when (%s)" % rp)
    ok(count(pg) == 6 and E("bankTabOf(S.bank.rows.find(r => r.id === 's1-0'))") == "closed" and E("!!S.bank.rows.find(r => r.id === 's1-0').ntDel"), "deleted: off the tab, under Closed, marked on the line")
    # Delete selected: Select all (not the stuck one), untick one; the ones in review need the person's word
    pg.click("#app [data-nt-all]"); pg.wait_for_timeout(300)
    n_sel = int(re.findall(r"\d+", txt(pg, "#app [data-nt-del-sel]"))[0])
    ok(n_sel == 5, "Select all ticks the 5 that can be deleted (not the stuck one) (%d)" % n_sel)
    pg.click('#app [data-nt-tick="s1-4"]'); pg.wait_for_timeout(200)
    pg.click("#app [data-nt-del-sel]"); pg.wait_for_selector("#confirmBox")
    held = E("Array.from(document.querySelectorAll('#confirmBox [data-nt-held-list] li')).map(l => l.innerText)")
    ok(len(held) == 2 and "I checked Tally: this entry is not in the books, and I deleted its copy from Import Exceptions" in txt(pg, "#confirmBox"), "the entries in review are listed, with 'I checked Tally…' (%s)" % held)
    before = len(E("window.__rpc"))
    pg.click('#confirmBox [data-cbx="yes"]'); pg.wait_for_timeout(500)
    ok(len(E("window.__rpc")) == before and pg.locator("#confirmBox").is_visible(), "not ticked: nothing is deleted")
    pg.check("#confirmBox #ntSure"); pg.click('#confirmBox [data-cbx="yes"]'); pg.wait_for_timeout(900)
    rp = [a for f, a in E("window.__rpc") if f == "tally_post_register_close"][-1]
    ok(sorted(rp["p_fincom_ids"]) == sorted([T("s1-1"), T("s1-5"), T("s1-7"), T("s1-8")]) and "checked Tally" in rp["p_note"], "Delete selected (4): one call, the person's word in the note (%s)" % rp["p_fincom_ids"])
    ok(count(pg) == 2, "left in the tab: 2 (%d)" % count(pg))
    nb = E("""async () => { const before = window.__rpc.length; await FCNotThrough.closeIds(Array.from({length: 4500}, (_, i) => 'x' + i), 'superseded', 'demo', false); return window.__rpc.slice(before).map(x => x[1].p_fincom_ids.length); }""")
    ok(nb == [2000, 2000, 500], "4,500 ids: calls of 2,000, 2,000 and 500 (%s)" % nb)
    # upload again: the deleted lines come in afresh, post once with the bridge's release
    up = E("""() => { const b = S.bank, del = b.rows.filter(r => r.ntDel).map(r => r.fp);
      const list = b.rows.slice(0, 3).map((r, i) => ({date: r.date, debit: r.debit, credit: r.credit, balance: null, narr: 'demo line ' + i}));
      const o = bankNewRows(list, {id: 'a1'}, b.keys, b.stmts, 's2', 'Demo');
      const added = o.rows.map(r => r.fp);
      const n = o.rows.find(r => r.fp === b.rows[0].fp); if (!n) return {added};
      n.ledger = b.rows[0].ledger; n.state = 'ready'; n.userSet = true; n.balOk = true; b.rows.push(n);
      // (as the upload does: the statement kept, the account's fingerprint index names it)
      Object.assign(b.keys, o.nk); b.stmts.push({id: 's2', acctId: 'a1', bank: 'Demo Bank', acct: '0001', from: '2026-12-01', to: '2026-12-31'});
      PostStep.memo = null;
      return {added: added.sort().join('|') === del.filter(f => b.rows.slice(0, 3).some(r => r.fp === f)).sort().join('|'), n: added.length, tab: bankTabOf(n), why: bankSendWhy(n, b), rel: postReleased([n]).map(x => x.id), oldTab: bankTabOf(b.rows[0]), post: (FCGone.bankPostIds(b) || []).includes(n.id)}; }""")
    ok(up.get("added") is True and up["n"] == 2 and up["tab"] == "ready" and up["why"] in ("", "vch") and up["rel"] == ["s2-0"] and up["oldTab"] == "closed",
       "bank uploaded again: only the deleted lines come in (2 of 3), ready to post, sendable once, with a release of the bridge's own record (%s)" % up)
    # (review 5) Reopen refused while the copy uploaded again is live
    E("() => { S.notThrough = Object.assign({}, S.notThrough, {closed: true}); render(); }"); pg.wait_for_timeout(500)
    E("() => { window.__t = []; window.toast = (m) => window.__t.push(String(m)); }")
    before = len([1 for f, a in E("window.__rpc") if f == "tally_post_register_close"])
    pg.click('#app [data-nt-row="s1-0"] [data-nt-reopen]'); pg.wait_for_timeout(500)
    ok(len([1 for f, a in E("window.__rpc") if f == "tally_post_register_close"]) == before and any(t.startswith("Not reopened: the line of ") for t in E("window.__t")), "Reopen refused: the copy uploaded again is live (%s)" % E("window.__t")[-1:])
    # (review L5) a line FinCom closed as a duplicate from Tally's books, its twin line live beside it: Reopen is the person's word
    E("""async () => { const b = S.bank, r = b.rows.find(x => x.id === 's1-2'), g = window.__reg.find(x => x.entry_id === 's1-2' || x.fincom_id === String(fpHash(r.fp)));
      g.closed_at = new Date().toISOString(); g.closed_as = 'duplicate'; g.closed_note = 'Duplicate — already in Tally as Receipt 3403 dated 03-Dec-2026. Closed by FinCom: the same bank line, bank ledger, date and amount';
      b.rows.push(Object.assign({}, r, {id: 'sT-2', ntDel: undefined})); PostStep.memo = null; await PostReg.load(S.coId, true); render(); }"""); pg.wait_for_timeout(600)
    n1 = len([1 for f, a in E("window.__rpc") if f == "tally_post_register_close"])
    pg.click('#app [data-nt-row="s1-2"] [data-nt-reopen]'); pg.wait_for_timeout(400)
    ok(pg.locator("#confirmBox").count() == 1, "(L5) Reopen of FinCom's own close of a bank line, its twin line live: asked, not refused (%s)" % E("window.__t")[-1:])
    confirm(pg, {"input#ntWhy": "not the same payment"})
    rp = [a for f, a in E("window.__rpc") if f == "tally_post_register_close"][n1:]
    ok(len(rp) == 1 and rp[0]["p_reopen"] is True, "(L5) reopened: tally_post_register_close(…, reopen) (%s)" % rp)
    E("async () => { S.bank.rows = S.bank.rows.filter(x => x.id !== 'sT-2'); PostStep.memo = null; await PostReg.load(S.coId, true); render(); }"); pg.wait_for_timeout(300)
    if not E("!!(S.notThrough && S.notThrough.closed)"): pg.click("#app [data-nt-closed-link]"); pg.wait_for_timeout(300)
    # (re-review 1, 2) the usual case: the statement uploaded again as SEPARATE statements, opened alone. Line 0 was taken
    # by s2's copy already; s3 brings line 1 (deleted, free) and goes once with the release; s4 (overlapping) brings
    # nothing; a copy forced in s4 is held; the cloud's claim (migration 244) holds a copy in another browser's index too;
    # a line closed as a duplicate stays held
    sep = E("""async () => { const b = S.bank, s1 = b.rows.filter(r => /^s1-/.test(r.id)), r4 = s1.find(r => r.id === 's1-4'), up = (sid) => {
        const list = s1.slice(5, 9).map((r, i) => ({date: r.date, debit: r.debit, credit: r.credit, balance: null, narr: 'demo line ' + (5 + i)}));
        const o = bankNewRows(list, {id: 'a1'}, b.keys, b.stmts, sid, 'Demo'); Object.assign(b.keys, o.nk);
        b.stmts.push({id: sid, acctId: 'a1', bank: 'Demo Bank', acct: '0001', from: '2026-12-01', to: '2026-12-31'}); return o.rows; };
      const g4 = window.__reg.find(x => x.entry_id === 's1-4'); g4.closed_at = new Date().toISOString(); g4.closed_as = 'duplicate'; g4.closed_note = 'Same as Receipt 3397 (by hand)'; await PostReg.load(S.coId, true);
      const out = {};
      const r3 = up('s3'); out.s3 = r3.map(r => r.id);
      b.cur = 's3'; const x4 = Object.assign({}, r4, {id: 's3-9', ntDel: undefined});
      b.rows = r3.concat([x4]); b.rows.forEach(r => { const src = s1.find(q => q.fp === r.fp); r.ledger = src.ledger; r.state = 'ready'; r.userSet = true; r.balOk = true; });
      PostStep.memo = null;
      const n1 = b.rows.find(r => r.id === 's3-0'); if (!n1) { out.keys = s1.slice(5, 9).map(r => [r.id, b.keys[r.fp], !!r.ntDel, postRegDelTag(r)]); out.recs = PostReg.by[S.coId].rows.filter(g => g.closed_at).map(g => [g.entry_id, g.closed_as, String(g.closed_note).slice(0, 12), g.claimed_by || '']); return out; }
      const ids = FCGone.bankPostIds(b) || b.rows.filter(r => r.state === 'ready').map(r => r.id);
      Object.assign(out, {tab: bankTabOf(n1), why: bankSendWhy(n1, b), sends: ids.filter(i => i === 's3-0').length, rel: postReleased(b.rows).map(x => x.id), dupTab: bankTabOf(x4), dupSends: ids.includes('s3-9')});
      out.s4 = up('s4').map(r => r.id);
      const x2 = Object.assign({}, n1, {id: 's4-0'}); b.rows.push(x2); PostStep.memo = null;
      out.forced = {tab: bankTabOf(x2), sends: (FCGone.bankPostIds(b) || []).includes('s4-0'), rel: postReleased([x2]).length, why: bankSendWhy(x2, b)};
      const lost = await FCGone.claimAll(b, [n1]); out.claim = window.__rpc.filter(x => x[0] === 'tally_post_register_claim').map(x => x[1].p_entry_id);
      b.keys[x2.fp] = 's4'; PostStep.memo = null;   // (another browser's index names its own copy)
      out.other = {tab: bankTabOf(x2), rel: postReleased([x2]).length, n1: bankTabOf(n1), lost};
      // (migration 244's takeover) the holder's line live: a copy in s5 is held, no claim asked; its statement deleted: the
      // copy claims with p_force_if_gone (the cloud checks it), and only then
      const n0 = window.__rpc.length, x6 = Object.assign({}, n1, {id: 's5-0'}); b.rows.push(x6); b.stmts.push({id: 's5', acctId: 'a1', bank: 'Demo Bank', acct: '0001', from: '2026-12-01', to: '2026-12-31'});
      out.live5 = {afresh: !!postRegAfreshFor(x6), lost: await FCGone.claimAll(b, [x6]), asked: window.__rpc.length - n0};
      b.stmts = b.stmts.filter(x => x.id !== 's3'); b.rows = b.rows.filter(r => !/^s3-/.test(r.id)); b.keys[x6.fp] = 's5'; PostStep.memo = null;
      const n2 = window.__rpc.length; out.gone5 = {afresh: !!postRegAfreshFor(x6), lost: await FCGone.claimAll(b, [x6])};
      out.gone5.args = window.__rpc.slice(n2).filter(x => x[0] === 'tally_post_register_claim').map(x => x[1]);
      out.first = window.__rpc.filter(x => x[0] === 'tally_post_register_claim')[0][1];
      // (re-review) any "not ok", also with no holder named (it was just sent from another copy): not sent, said plainly
      const rpc0 = TCloud.rpc; TCloud.rpc = async (fn, a) => fn === 'tally_post_register_claim' ? {ok: false, error: "not an entry deleted from FinCom's list", claimed_by: null} : rpc0(fn, a);
      window.__t = []; window.toast = (m) => window.__t.push(String(m));
      const g6 = PostReg.by[S.coId].m.get(String(postRegTag(x6))); if (g6) g6.claimed_by = null;
      out.nok = {lost: await FCGone.claimAll(b, [x6]), said: window.__t.slice(-1)[0] || ''}; TCloud.rpc = rpc0;
      const x5 = s1.find(r => r.id === 's1-5'), keep = b.rows; b.rows = []; out.live = FCNotThrough.liveCopy({kind: 'bank', id: 's1-5', x: x5, p: {reg: PostReg.by[S.coId].m.get(String(postRegTag(x5)))}}); b.rows = keep;
      return out; }""")
    ok(str(sep.get("live", "")).startswith("the same line uploaded again in the statement of Demo Bank"), "Reopen's guard finds the copy in another statement (not open), by the account's index (%s)" % sep.get("live"))
    ok(sep["s3"] == ["s3-0", "s3-2", "s3-3"] and sep["tab"] == "ready" and sep["why"] in ("", "vch") and sep["sends"] == 1 and sep["rel"] == ["s3-0", "s3-2", "s3-3"],
       "uploaded again as a separate statement: the 3 deleted lines come in (not the live one beside them), Ready, sent once with the bridge's release (%s)" % sep)
    ok(sep["s4"] == [] and sep["forced"]["tab"] == "closed" and not sep["forced"]["sends"] and sep["forced"]["rel"] == 0,
       "uploaded a third time (overlapping): nothing comes in; a copy forced in is held, no release (%s)" % sep)
    ok(sep["claim"] == ["s3-0"] and sep["other"] == {"tab": "closed", "rel": 0, "n1": "ready", "lost": []},
       "the cloud's claim (migration 244): s3's line holds it; another browser's copy is held (%s)" % sep)
    ok(sep["live5"] == {"afresh": False, "lost": [], "asked": 0} and sep["gone5"]["afresh"] and sep["gone5"]["lost"] == []
       and [a.get("p_force_if_gone") for a in sep["gone5"]["args"]] == [True] and "p_force_if_gone" not in sep["first"],
       "a claim is taken over (p_force_if_gone) only when the holder's statement is gone by the account's index; never while it is there; a first claim never forces (%s)" % {k: sep[k] for k in ("live5", "gone5", "first")})
    ok(sep["nok"]["lost"] == ["s5-0"] and sep["nok"]["said"].startswith("This entry was just sent from another copy"), "a claim not ok with no holder named: not sent, said plainly (%s)" % sep["nok"])
    ok(sep["dupTab"] == "closed" and not sep["dupSends"], "a line closed as a duplicate, in the separate statement: held, never sent (%s)" % sep)
    ctx.close()

    # ------------------------------------------------------------------ Credit cards (Purchase › Credit cards: the Bank page)
    print("Purchase › Credit cards")
    ctx, pg, cid = boot(br, 2 if SHOTS else 1)
    E = pg.evaluate
    E("() => { const a = CO().bankAccounts[0]; a.kind = 'card'; S.bank.stmts[0].kind = 'card'; S.bank.stmts[0].card = {number: 'XX4242'}; S.cardTab = true; S.tab = 'bank'; S.bank.filter = 'ready'; render(); }"); pg.wait_for_timeout(1000)
    ok(pg.locator("#app [data-nt-tab]").count() == 1 and count(pg) == 6, "the card's page has the tab, 6 (%s)" % count(pg))
    open_tab(pg)
    ok(len(ntrows(pg)) == 6 and heads(pg)[-9:] == COLS, "the card's lines under it, the same columns")
    shot(pg, "cards-didnt-go-through.png")
    ctx.close()

    # ------------------------------------------------------------------ Sales
    print("Sales")
    ctx, pg, cid = boot(br, 2 if SHOTS else 1)
    E = pg.evaluate
    E("() => { S.tab = 'sales'; S.sales.filter = 'ready'; render(); }"); pg.wait_for_timeout(1200)
    sc = E("salesCounts()")
    ok(count(pg) == 2 and sc["ready"] == 2 and sc["done"] == 0, "Sales: 2 under the tab (GSTIN not taken, duplicate number held), Ready 2 (the bridge-off wait and one clean), none counted In Tally (%s, %s)" % (count(pg), sc))
    lines = E("Array.from(document.querySelectorAll('#app [data-nt-wait]')).map(x => x.innerText)")
    ok(len(lines) == 1 and "K7R" not in lines[0] and lines[0], "the wait's grey line, no computer label (%s)" % lines)
    ok(E("postRegHeld(S.coId, S.sales.list[0])") is True and E("postRegHeld(S.coId, S.sales.list[1])") is False, "Post leaves out the one under the tab, sends the wait")
    open_tab(pg)
    r = dict((x[0], (x[1], x[2])) for x in ntrows(pg))
    ok(r == {"sv1": ("exception", "gst_details"), "sv3": ("exception", "duplicate_number")} and heads(pg)[-9:] == COLS, "the rows (%s)" % r)
    ok(E("!!document.querySelector('#app [data-nt-row=\"sv3\"] [data-nt-act=accept_in_tally]')"), "duplicate number: It is in Tally: mark posted")
    shot(pg, "sales-didnt-go-through.png")
    # (review 6) a sales voucher with no party never matches; one with the party, the number and the date does
    sg = E("""() => { const s = S.sales; s.copySeen = [{number: 'INV-1', date: '20261205', party: '', type: 'Sales'}, {number: 'INV-3', date: '20261205', party: 'Demo Buyer sv3', type: 'Sales'}]; s.list = s.list.slice();
      const l = FCNotThrough.ntList('sales'); return Object.fromEntries(l.rows.map(it => [it.id, it.sug ? it.sug.kind : '']));}""")
    ok(sg == {"sv1": "", "sv3": "one"}, "sales: no match without the party; the party, number and date: Already in Tally (%s)" % sg)
    # (review 3, 4) one by one and Post never send an invoice under the tab, closed, or deleted (also with no register read)
    ob = E("""async () => { window.__t = []; window.toast = (m) => window.__t.push(String(m)); const v = S.sales.list.find(x => x.id === 'sv1'); v.status = 'review'; v.refused = {hint: 'demo'}; PostStep.memo = null; render();
      await new Promise(r => setTimeout(r, 300)); const banner = !!document.querySelector('#app [data-sales-onebyone]'); await salesPostOneByOne(); return {banner, said: window.__t.slice(-1)[0] || ''}; }""")
    ok(not ob["banner"] and "No invoice refused in a batch is waiting" in ob["said"], "Post one by one: not offered, nothing sent for an invoice under the tab (%s)" % ob)
    nd = E("() => { const v = Object.assign({}, S.sales.list[3], {id: 'svz', ntDel: 'x'}); const was = PostReg.readable; PostReg.readable = false; const h = postRegHeld(S.coId, v); PostReg.readable = was; return h; }")
    ok(nd is True, "an invoice deleted from the list is held, the register not read")
    nc = E("""async () => { const v = {id: 'svc', status: 'review', needsCheck: true, customerLedger: 'Demo Buyer sv4', hash: 'h-svc', x: Object.assign({}, S.sales.list[3].x, {number: 'INV-9'})}; S.sales.list.push(v);
      const g = Object.assign({}, window.__reg.find(x => x.fincom_id === 'sv3'), {fincom_id: 'svc', entry_id: 'svc'}); window.__reg.push(g); await PostReg.load(S.coId, true); PostStep.memo = null;
      const a = postRegHeld(S.coId, v); g.closed_at = new Date().toISOString(); g.closed_as = 'superseded'; g.closed_note = 'Deleted from FinCom demo'; await PostReg.load(S.coId, true); PostStep.memo = null;
      const b = postRegHeld(S.coId, v); window.__reg.pop(); await PostReg.load(S.coId, true); return [a, b]; }""")
    ok(nc == [False, True], "an invoice not confirmed: its Try again goes (it looks in Tally first); closed, held (%s)" % nc)
    # next-zero-exceptions (second review, 4): an invoice the check before sending holds (no created count: nothing went to
    # Tally), sent one by one or with Send anyway: the check's own words, never "Not confirmed: check Tally", and not sent
    gw = E("""async () => { const said = 'Not sent: voucher type \u201cMade Up Sales\u201d is numbered by hand in Tally, but this client is set to let Tally number its entries. Give it a number, then send again.';
      const b0 = Bridge.post, e0 = window.ensureTallyCompany, c0 = window.salesCheckSafe, sent = [];
      Bridge.post = async (p) => { sent.push(p.vouchers.map(v => v.id + (v.dupNoOk ? '|' + v.dupNoOk : '')).join()); return {ok: true, results: p.vouchers.map(v => ({id: v.id, ok: false, gate: true, sub: 'voucher_no_missing', message: said}))}; };
      window.ensureTallyCompany = async () => CO(); window.salesCheckSafe = async () => {};
      const mk = (id, o) => { const v = Object.assign({}, S.sales.list[3], {id, status: 'review', hash: 'h-' + id, postError: '', x: Object.assign({}, S.sales.list[3].x, {number: 'G-' + id})}, o); delete v.ntDel; S.sales.list.push(v); return v; };
      const a = mk('svg1', {refused: {single: true, hint: 'demo'}}), b = mk('svg2', {dupNo: {number: 'G-svg2'}});
      try { await salesPostOneByOne(['svg1']); await salesSendAnyway('svg2'); } finally { Bridge.post = b0; window.ensureTallyCompany = e0; window.salesCheckSafe = c0; }
      const st = (v) => ({status: v.status, needsCheck: !!v.needsCheck, err: v.postError, posted: !!v.postedAt});
      return {sent, a: st(a), b: st(b), rows: (S.sales.oneByOne || {}).rows || [], said}; }""")
    ok(gw["a"]["err"] == gw["said"] and not gw["a"]["needsCheck"] and gw["a"]["status"] != "posted" and not gw["a"]["posted"],
       "one by one, held by the check before sending: its own words, not \"Not confirmed: check Tally\", and not sent (%s)" % gw["a"])
    ok(gw["b"]["err"] == gw["said"] and not gw["b"]["needsCheck"] and gw["b"]["status"] != "posted" and gw["sent"] == ["svg1", "svg2|G-svg2"] and gw["rows"] and gw["rows"][-1]["word"].startswith("Not sent: voucher type"),
       "  Send anyway, held the same way: the check's words, the invoice stays unsent (%s, %s)" % (gw["b"], gw["rows"][-1:] if gw["rows"] else None))
    # (third review L5) an invoice sent on its own through another computer's bridge: those words alone (no "Queued", no
    # "update the bridge on this computer"); a wait of the check names the place the invoice is really in
    l5 = E("""async () => { const routed = 'Sent on its own through FinCom Bridge 2.5.31 or later on Computer B2, which numbers voucher types Tally numbers by hand: it posts there by itself.';
      const wait = 'Waiting: needs FinCom Bridge 2.5.34 on Computer A1 (it has 2.5.30): voucher type \u201cMade Up Sales\u201d is numbered by hand in Tally. Install it from the Tally page; the entry stays in Ready to post and posts after the update. Nothing was sent, so nothing went to Tally\u2019s Import Exceptions.';
      const b0 = Bridge.post, e0 = window.ensureTallyCompany, c0 = window.salesCheckSafe;
      Bridge.post = async (p) => ({ok: true, results: p.vouchers.map(v => v.id === 'svg3' ? {id: v.id, ok: false, held: true, routed: true, job: 'job-made-up-3', message: routed} : {id: v.id, ok: false, gate: true, sub: 'needs_bridge', message: wait})});
      window.ensureTallyCompany = async () => CO(); window.salesCheckSafe = async () => {};
      const mk = (id) => { const v = Object.assign({}, S.sales.list[3], {id, status: 'review', hash: 'h-' + id, postError: '', refused: {single: true, hint: 'demo'}, x: Object.assign({}, S.sales.list[3].x, {number: 'G-' + id})}); delete v.ntDel; S.sales.list.push(v); return v; };
      const a = mk('svg3'), b = mk('svg4');
      try { await salesPostOneByOne(['svg3']); const r1 = S.sales.oneByOne.rows.slice(-1)[0]; await salesPostOneByOne(['svg4']); const r2 = S.sales.oneByOne.rows.slice(-1)[0];
        return {routed, w1: r1.word, e1: a.postError, s2: b.status, e2: b.postError, w2: r2.word}; }
      finally { Bridge.post = b0; window.ensureTallyCompany = e0; window.salesCheckSafe = c0; } }""")
    ok(l5["w1"] == l5["routed"] and l5["e1"] == l5["routed"], "L5. one by one, routed: only the routed words (%r)" % l5["w1"])
    place = "To review" if l5["s2"] == "review" else "Ready to post"
    ok(("stays in %s" % place) in l5["e2"] and ("stays in %s" % ("Ready to post" if place == "To review" else "To review")) not in l5["e2"] and l5["w2"].startswith("Not sent: needs FinCom Bridge"),
       "L5. a wait of the check names the place the invoice is in (%s): %r" % (l5["s2"], l5["e2"][:160]))
    jsclick(pg, '#app [data-nt-row="sv1"] [data-nt-del]'); confirm(pg)
    re_up = E("""() => { const v = S.sales.list.find(x => x.id === 'sv1'); return {ntDel: !!v.ntDel, hash: v.hash, st: salesSt(v), same: S.sales.list.some(x => x.hash === 'h-sv1' && !x.ntDel), twin: S.sales.list.some(x => !x.ntDel && x.x.number === 'INV-1')}; }""")
    ok(re_up["ntDel"] and re_up["hash"] == "" and re_up["st"] == "closed" and not re_up["same"] and not re_up["twin"], "sales deleted: the same file and number are not 'already uploaded' (%s)" % re_up)
    nv = E("""() => { const v = {id: 'sv9', status: 'ready', customerLedger: 'Demo Buyer sv1', hash: 'h-sv1', x: Object.assign({}, S.sales.list[0].x)}; S.sales.list.push(v); PostStep.memo = null; return {st: salesSt(v), held: postRegHeld(S.coId, v)}; }""")
    ok(nv["st"] == "ready" and nv["held"] is False, "uploaded again: ready, and Post sends it (%s)" % nv)
    ctx.close()

    # ------------------------------------------------------------------ Purchase (bills) and a journal
    print("Purchase (bills) and a journal")
    ctx, pg, cid = boot(br, 2 if SHOTS else 1)
    E = pg.evaluate
    E("() => { goStep('post', 'bills'); }"); pg.wait_for_timeout(1500)
    ok(pg.locator("#app [data-nt-tab]").count() == 1, "Purchase's row of states has the tab")
    c0 = count(pg)
    top = sorted(E("postBills(S.coId).ready.map(e => e.id)"))
    ok(c0 == 2 and top == ["pb2", "pb3"], "the tab: 2 (the bill Tally set aside, the journal); Ready to post: the wait (Tally closed) and the clean bill (%s, %s)" % (c0, top))
    back_ready(pg)
    lines = E("Array.from(document.querySelectorAll('#app [data-post-ready] [data-nt-wait]')).map(x => x.innerText)")
    pb2 = txt(pg, '#app [data-post-ready] [data-post-row="pb2"] [data-nt-wait]')
    ok(pb2.startswith("Not posted on 16-Dec: Tally was closed.") and lines and not any("K7R" in l for l in lines), "the bill that waits (and the queued entry) have their grey line under Ready to post (%s)" % lines)
    shot(pg, "purchase-ready-waiting-line.png")
    errs = E("postTabRows(S.coId, 'errors').shown.map(x => x.id)")
    ok("pb1" not in errs and "jv-demo-1" not in errs, "not under Errors too (%s)" % errs)
    # (next-problem-table) Purchase › Problem: only Purchase's own entries; the bank lines of a statement uploaded twice
    # (each under two postings) and the register's bank, sales and payroll records are on their own pages
    E("""async () => { const t = (m) => new Date(Date.now() - m * 60000).toISOString(), c = S.coId;
      const ids = (p) => Array.from({length: 3}, (_, i) => p + '-' + i);
      window.__jobs.push({id: "jb1", client_id: c, company: CO().tallyName, status: "done", n: 3, created_at: t(900), updated_at: t(890), entry_ids: ids("stdemofirst1"), results: ids("stdemofirst1").map(id => ({id, ok: false, message: "Voucher No. is missing", vchType: "Receipt"})), items: ids("stdemofirst1").map(id => ({id, state: "failed", reason: "Voucher No. is missing"}))},
        {id: "jb2", client_id: c, company: CO().tallyName, status: "failed", n: 3, created_at: t(800), updated_at: t(790), entry_ids: ids("stdemosecnd1"), results: ids("stdemosecnd1").map(id => ({id, ok: false, alreadySent: true, message: "already sent from this computer on 11-12-2026 (Tally id 99001), job 00000000-demo"})), items: ids("stdemosecnd1").map(id => ({id, state: "failed"}))},
        {id: "jf", client_id: c, company: CO().tallyName, status: "failed", n: 1, created_at: t(700), updated_at: t(690), entry_ids: ["pb3"], results: [{id: "pb3", ok: false, message: "Tally's reply: created 0 of 1, exceptions 1: Ledger 'Demo Consult' does not exist!", vchType: "Purchase"}], items: [{id: "pb3", state: "failed", reason: "Tally's reply: created 0 of 1, exceptions 1: Ledger 'Demo Consult' does not exist!"}]});
      // the second upload's lines have their register records (the page's own: Bank); the first upload's have none anywhere
      ids("stdemosecnd1").forEach(id => window.__reg.push({fincom_id: "tag-" + id, entry_id: id, kind: "bank", company: CO().tallyName, state: "needs_review", vch_type: "Receipt", vch_no: "", vch_date: "2026-12-05", amount: 5546,
        tally_words: "already sent from this computer on 11-12-2026 (Tally id 99001), job demo", job_id: "jb2", source: "reply", changed_at: t(790), sub_code: "duplicate_guard", closed_at: null, closed_as: null, closed_note: null}));
      await PostReg.load(c, true);
      CloudJobs.list = null; CloudJobs.at = 0; await CloudJobs.load(true); PostStep.memo = null; render(); }""")
    pg.wait_for_timeout(800)
    E("() => { S.notThrough = null; goState('errors', 'bills'); }"); pg.wait_for_timeout(1200)
    pe = E("""() => { const sh = postTabRows(S.coId, 'errors').shown.map(x => x.id), n = pageStates('bills').find(x => x[0] === 'errors');
      return {ids: sh, n: n ? n[2] : 0, bar: +((document.querySelector('#app .statebar [data-state="errors"] [data-state-n]') || {}).textContent || -1),
        rows: Array.from(document.querySelectorAll('#app [data-entry-list=errors] [data-entry-row]')).map(r => r.getAttribute('data-row-key'))}; }""")
    ok(pe["ids"] and all(not re.match(r"^(s1-|sv|dc-tp|stdemosecnd)", i) for i in pe["ids"]) and "pb3" in pe["ids"], "Purchase › Problem: no bank line with a record (its page lists it), sales invoice or payroll voucher; the bill is there (%s)" % pe["ids"])
    ok(sorted(i for i in pe["ids"] if i.startswith("stdemofirst1")) == ["stdemofirst1-0", "stdemofirst1-1", "stdemofirst1-2"], "(L4) a failed posting's lines FinCom has no record of: they stay here, never invisible (%s)" % pe["ids"])
    own = E("""() => ({bank: FCNotThrough.ntList('bank').rows.map(i => i.id), sales: FCNotThrough.ntList('sales').rows.map(i => i.id), pay: FCNotThrough.ntList('payroll').rows.map(i => i.id)})""")
    ok(all(("stdemosecnd1-%d" % i) in own["bank"] for i in range(3)) and "s1-1" in own["bank"] and "sv1" in own["sales"] and "dc-tp-demo-1" in own["pay"],
       "(L4) what left Purchase is on its own page: Bank's Didn't go through (the second upload's lines, the statement's), Sales, Payroll (%s)" % own)
    ok(pe["n"] == len(pe["ids"]) == len(pe["rows"]) and pe["bar"] == pe["n"], "its count = its rows (%s)" % pe)
    ok(heads(pg, "[data-entry-list=errors]")[-9:] == COLS, "the same table (%s)" % heads(pg, "[data-entry-list=errors]"))
    ok(pg.locator("#app [data-entry-list=errors] .pe-raw, #app [data-entry-list=errors] .pe-why").count() == 0 and pg.locator("#app [data-entry-list=errors] [data-pt-sum]").count() == 1, "no yellow block of Tally's words; the counts at the top")
    shot(pg, "purchase-problem-table.png")
    E("() => { S.notThrough = null; goState('ready', 'bills'); }"); pg.wait_for_timeout(600)
    open_tab(pg)
    r = dict((x[0], x[1]) for x in ntrows(pg))
    ok(r == {"pb1": "exception", "jv-demo-1": "exception"} and heads(pg)[-9:] == COLS, "the bill and the journal (%s)" % r)
    ok("journal" in txt(pg, '#app [data-nt-row="jv-demo-1"] .pt-c-party') and txt(pg, '#app [data-nt-row="jv-demo-1"] .pt-c-no') == "JV-7", "the journal is marked as one, its number in its column")
    shot(pg, "purchase-didnt-go-through.png")
    cb = E("""async () => { const g = window.__reg.find(x => x.fincom_id === 'pb2'); g.closed_at = new Date().toISOString(); g.closed_as = 'duplicate'; g.closed_note = 'demo'; await PostReg.load(S.coId, true);
      const r = {b: postBucket(D().entries.pb2, {jobs: postJobStates(S.coId)}), ready: postBills(S.coId).ready.map(e => e.id)}; g.closed_at = null; await PostReg.load(S.coId, true); return r; }""")
    ok(cb["b"] == "closed" and "pb2" not in cb["ready"], "a closed bill is in no list and never posted (%s)" % cb)
    jsclick(pg, '#app [data-nt-row="pb1"] [data-nt-del]'); confirm(pg)
    b = E("() => { const e = D().entries.pb1; return {st: e.status, hash: !!(CO().hashes || {})['fh-pb1'], dup: findDuplicate(Object.assign({}, e, {id: 'pb1-again', status: 'draft'}), S.coId)}; }")
    ok(b["st"] == "deleted" and not b["hash"] and not (b["dup"] and b["dup"].get("strong")), "a bill deleted: deleted in FinCom too, its file and number can come again (no strong duplicate; a note at most) (%s)" % b)
    pg.click("#app [data-nt-closed-link]"); pg.wait_for_timeout(400)
    ok([x[0] for x in ntrows(pg)] == ["pb1"], "the bill under Closed")
    ctx.close()

    # ------------------------------------------------------------------ Payroll
    print("Payroll")
    ctx, pg, cid = boot(br, 2 if SHOTS else 1)
    E = pg.evaluate
    E("async () => { S.books = null; await openBooks(S.coId); S.view = 'company'; S.tab = 'books'; S.booksTab = 'payroll'; S.step = null; render(); }"); pg.wait_for_timeout(2500)
    ok(pg.locator("#app [data-nt-block=payroll]").count() == 1 and count(pg) == 2, "Payroll: the two tabs, 2 vouchers did not go through (%s)" % count(pg))
    open_tab(pg)
    r = ntrows(pg)
    ok(sorted(x[0] for x in r) == ["dc-tp-202611-cmx-p1", "dc-tp-demo-1"] and heads(pg)[-9:] == COLS and txt(pg, '#app [data-nt-row="dc-tp-demo-1"] .pt-c-vtype') == "Payroll" and txt(pg, '#app [data-nt-row="dc-tp-demo-1"] .pt-c-no') == "PR-11", "the payroll vouchers (%s)" % r)
    P1 = '#app [data-nt-row="dc-tp-202611-cmx-p1"]'
    ok("This month is already in Tally as Payroll 132313: delete this copy from Tally's Import Exceptions, don't accept it." in txt(pg, P1 + " [data-nt-fix]") and pg.locator(P1 + " [data-nt-sug-stale]").count() == 1,
       "a stale part of a month in Tally (part 4, 132313): said so, Close this copy as superseded (%s)" % txt(pg, P1 + " [data-nt-fix]"))
    ok(pg.locator("#app [data-nt-row] [data-nt-act=install_bridge]").count() == 0 and tc(pg, P1 + " [data-nt-del]") == "Close this copy", "payroll: no Get FinCom Bridge; its delete says Close this copy")
    shot(pg, "payroll-didnt-go-through.png")
    ctx.close()

    # ------------------------------------------------------------------ not an owner
    print("A member who is not the owner")
    ctx, pg, cid = boot(br, 1, role="member")
    E = pg.evaluate
    E("() => { S.tab = 'bank'; S.bank.filter = 'ready'; render(); }"); pg.wait_for_timeout(800); open_tab(pg)
    ok(pg.locator("#app [data-nt-del], #app [data-nt-close], #app [data-nt-all], #app [data-nt-sug-close], #app [data-nt-sug-mark]").count() == 0 and pg.locator("#app [data-nt-owner-only]").count() == 1,
       "no Delete, Close or suggestion for a member; said they are the owner's")
    ctx.close()

    # ------------------------------------------------------------------ 1,000 lines
    print("1,000 lines")
    ctx, pg, cid = boot(br, 1, n=1000, extra=988)
    E = pg.evaluate
    asked0 = len(E("window.__regAsked"))
    t = E("""async () => { const m = []; for (const f of ['ready', 'ready']) { PostStep.memo = null; S.notThrough = null; S.tab = 'bank'; S.bank.filter = f; const t0 = performance.now(); render(); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); m.push(performance.now() - t0); }
      const t1 = performance.now(); S.notThrough = {page: 'bank', cid: S.coId}; render(); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); m.push(performance.now() - t1);
      return {ready: m[0], readyAgain: m[1], tab: m[2], rows: document.querySelectorAll('#app [data-nt-row]').length, n: ntCountNow()};
      function ntCountNow(){ return Number((document.querySelector('#app [data-nt-tab] [data-nt-count]') || {}).textContent || -1); } }""")
    print("    render (ms):", json.dumps(t))
    ok(t["rows"] == 200 and t["n"] > 400 and t["tab"] < 3000 and t["readyAgain"] < 3000, "1,000 lines: Ready to post drawn in %.0f ms (again %.0f ms), the tab (%d of %d rows drawn) in %.0f ms" % (t["ready"], t["readyAgain"], t["rows"], t["n"], t["tab"]))
    ok(len(E("window.__regAsked")) == asked0, "no read of the register per row or per drawing (%d reads)" % len(E("window.__regAsked")))
    E("() => { S.notThrough = {page: 'bank', cid: S.coId}; render(); }"); pg.wait_for_timeout(800)
    pg.click("#app [data-nt-all]"); pg.wait_for_timeout(500)
    pg.click("#app [data-nt-del-sel]"); pg.wait_for_selector("#confirmBox")
    hid = E("() => { const h = document.querySelector('#confirmBox [data-nt-hidden-n]'); return {n: h ? +h.getAttribute('data-nt-hidden-n') : 0, list: document.querySelectorAll('#confirmBox [data-nt-all-list] li').length, sel: +document.querySelector('#app [data-nt-del-sel]').getAttribute('data-nt-del-sel')}; }")
    ok(hid["n"] > 0 and hid["list"] == hid["sel"] and hid["sel"] - hid["n"] <= 200, "Select all beyond the 200 drawn: the confirm says how many are not shown and lists them all (%s)" % hid)
    pg.click('#confirmBox [data-cbx="no"]') if pg.locator('#confirmBox [data-cbx="no"]').count() else None
    ctx.close()
    ok(not errors, "no page error (%s)" % errors[:3])
    br.close()
srv.shutdown()
print("\n%s: %d" % ("FAILED" if fails else "PASSED", len(fails)))
raise SystemExit(1 if fails else 0)
