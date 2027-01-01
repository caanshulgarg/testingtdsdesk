#!/usr/bin/env python3
"""FinCom nightly learning job (ML phase 1, shadow mode; migration 249).

For each client: read its labelled bank lines (ml_training_rows; never Suspense, undo, ignore or reject; and, with migration
252, its own past bank entries read from Tally, ml_tally_history_rows), train one model on
that client's lines only, score it on the last 20% by date, and write what it would suggest for the client's open bank lines
(ml_predictions), how right it was (ml_client_metrics), and what it learnt since the last run (ml_learned). Nothing changes
in the app's lines. One client failing, running past its time box or losing the connection never stops the others.
With migration 257, a shared generic model (shared_*): across every firm, the KIND of ledger (a canonical head, by
ml_client_heads) a narration's generic words point to, kept only where 3+ different clients support it (ml_shared_patterns,
with no firm or client column; parties' names never counted), and for each client's open bank lines that head mapped back to the client's own ledger
(ml_shared_predictions, capped at 0.979; the app shows it only where the client's own model shows nothing).
With migration 256, every other task too (TASKS: purchase and sales ledger, GST rate, TDS section, pay head, Schedule III
head, 2B match, card ledger), each a small model of its own (TaskModel), trained per client one task after another in the
same bounded child process, from the client's ml_training_rows and its own Tally history, into their own tables
(ml_task_metrics, ml_task_predictions; the bank's are untouched). A task whose labels cannot yet be trusted to suggest
(SUGGEST) is trained and measured only: no suggestions, no coverage at 98%.
Bank lines are cleaned first (clean: the channel and one counterparty token beside the raw text); AB also scores the model
without it on the same holdout (model->'ab'). Rollback (257): a client's model, a task's or the shared one that measures
worse than the last good one (rollback_why) is recorded 'rolled_back' and the last good one's suggestions stay; after
ROLLBACK_MAX nights the newer one wins, except over a last good model with a proven >= 98% bucket (hold_why, 27-Dec-2026), and
is flagged as drift. 28-Dec-2026: with examples added since the last good run, the comparison is on tonight's holdout (that
model's data scored there, model->'same_holdout'; every new line in the holdout: the same training lines, so tonight is its
own baseline and rollback is moot, and drift reads the stored number); suggestions are written only for a client the app
shows (shows: its bar).
Phase 2 (shadow): two challengers measured on the same holdout every night, in model->'models' {linear, trees, meaning}:
boosted trees re-ranking the linear model's top 3 with tabular features (Trees), and a local multilingual sentence-embedding
model's neighbours (learn_meaning, its own child process; files from install.sh, embeddings cached in STATE_DIR). From a
client's 8th night a challenger is served only if it beats the linear model on both top-1 and accuracy at 98% (choose);
the rollback applies to whichever is served (finish). 29-Dec-2026 (the owner's "ok"): or the meaning one on top-1 alone, 5+
points better on the same 50+ holdout lines and never where a >= 98% bucket exists (on_top1); the app's bar reads the served one's top-1. --no-ab / --no-shadow turn the extra measuring off.
29-Dec-2026 (the owner: "improve it"): a payee the linear model never saw gets the ledger of the client's own books its
narration names (book_match; never above 97.9%: the >= 98% gate needs the payee booked 3+ times), and a fourth model,
the blend of the linear and meaning ones (blend_eval: weight chosen on the window before the holdout; served 2+ points
better on 50+ lines, blend_ok), which keeps the linear model's >= 98% lines as they are, so the bucket is the same.
30-Dec-2026 (migration 300, its own data only): the client's bank, bank OD and cash ledgers by their Tally groups
(ml_client_ledger_groups), and as before any ledger named like one, are never a books match; each line's own account
(tag_own: a Tally row's bank, an app line's account's ledger, ml_client_bank_accounts) lets a transfer between the client's
own accounts be suggested as the other account (Model.rules: the matching line on it, or its number in a self-transfer's
narration), only on lines the >= 98% gate can never pass (so the linear model's bucket is the same, line for line; the
trees read the linear model's top 3 from before the rule, so theirs is too), its certainty its own
holdout record (never above 97.9%); model->'rules' counts its holdout lines [answered, right, the model's right], and a
rule no better than the model on 5+ of them is off for that client that night (model->'rules_off').
Phase 3: before training (and the shared model), clean_labels drops parking labels (suspense, misc, unclassified, to be
identified, a Suspense A/c ledger) and older decisions on an item, merges near-duplicate spellings into the Tally ledger,
and weighs examples a bill / invoice / TDS link or Tally's read-back confirms (ml_bank_line_links, 257) KNOWN_W times;
model->'labels' counts them, model->'ab_weight' the same holdout without the weights.
The law (24-Dec-2026): the government's rules in tax_rates (migration 271; verified and active only; ml_worker reads them
with migration 277), read once a night (Law): the trees' GST features use the slabs in force that day (40% included); a
gst_rate label against the one rule in force for its HSN that day is left out (law_labels); a client's GST rate is
overruled where it contradicts that rule (law_guard, flagged law_override, never more certain than the model was); a
client with too few examples is suggested the law's one answer for gst_rate (law_cold, model 'law', at most LAW_CAP
0.979: never auto-filled; TDS cold start is off, LAW_COLD_TDS). Counted in
ml_task_metrics.model: labels_excluded_by_law, law_overrides, cold_start_served. tax_rates unreachable: as before.

  python3 train.py               the nightly run (DSN from FINCOM_ML_DSN, else the file /etc/fincom-ml/env)
  python3 train.py --dry-run     reads only and prints the metrics; writes nothing (also with FINCOM_ML_DRYRUN=1)
  python3 train.py --nightly     as the timer starts it (install.sh): 02:30 IST, then hourly to 06:30 and at 07:00 (nightly):
                                 one copy at a time, nothing more once a run finished; the database unreachable at the start or
                                 lost mid-run: tried again at the next firing; at 07:00 still not run: ml_runs gets a failed row
                                 'database unreachable since HH:MM'; a retry that runs notes 'ran on retry at HH:MM' in its error
Exit code: 0 when every client ran (or was skipped for too few examples), 1 when any failed, 2 with no database address,
75 (--nightly) the database unreachable: tried again at the next firing.
30-Dec-2026: the shared model's rollback compares tonight's model with the last good one's data on the same holdout
(shared_holdout old: no longer its stored number); a drop on fewer than ROLLBACK_MIN (30) holdout lines is never a rollback
(1-Jan-2027: nor when the last good model was scored on fewer; its count kept in model->'served'/'holdout' and a task's model->'holdout'),
model->'too_few' says so ("too few to judge"); model->'filled' (migration 307): the lines auto-fill filled, kept, changed.
1-Jan-2027 (split conformal): a line also needs its prediction set at ALPHA 0.02, calibrated on the client's own lines the
payee gate lets near 98% (Mondrian), to be one ledger (conformal_t); under 30 such lines: no auto-fill. model->'at98'->'conformal'.
"""
import argparse, datetime, hashlib, json, logging, math, multiprocessing, os, re, resource, signal, sys, time
from collections import Counter
import numpy as np
import psycopg
from psycopg.types.json import Jsonb
from scipy.sparse import hstack
from scipy.stats import beta
from sklearn.feature_extraction import DictVectorizer
from sklearn.feature_extraction.text import HashingVectorizer, TfidfTransformer
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression, SGDClassifier
from threadpoolctl import threadpool_limits

log = logging.getLogger("fincom-ml")
MIN_EXAMPLES = 30          # fewer: the client is skipped (too little to learn from)
MIN_LEDGER = 3            # a ledger with fewer examples trains as OTHER, which is never suggested
OTHER = "(other: rare ledgers)"
BUDGET_MB = 400            # the model's estimated size; above it the features shrink, then the client is skipped
CLIENT_MB = 1000           # address space a client's child process may add (RLIMIT_AS); the unit's MemoryMax is 1500M
MAX_LINES = 40000          # a client trains on its most recent lines only (100k lines took 690 s against the 600 s box)
CHUNK = 1000               # lines scored at a time (each holds lines x ledgers floats)
CONF = 0.9                 # how sure the >= 98% bucket must be of being >= 98% right (see Calibrator)
TARGET = 0.98              # auto-fill only at >= 98% certainty (shadow mode: measured, never done)
ALPHA = 0.02               # and only when the split conformal prediction set at this alpha holds one ledger (conformal_t)
HISTORY = False            # set in main: ml_tally_history_rows (migration 252) is there
TASKS_ON = False           # set in main: ml_task_history_rows (migration 256) is there
SHARED_ON = False          # set in main: ml_client_heads (migration 257) is there
GROUPS_ON = False          # set in main: ml_client_ledger_groups and ml_client_bank_accounts (migration 300) are there
SHARED_CLIENTS = 3         # a shared pattern needs this many different clients behind it (the owner's rule, 20-Dec-2026)
SHARED_MIN = 0.6           # and at least this share of its token's lines (smoothed) going to its head, to be suggested
VTYPES = ("Receipt", "Payment", "Contra")
AB = True                  # also score the model without the cleaned counterparty on the same holdout: model->'ab' {old, new}
ROLLBACK_ON = False        # set in main: 257 is there (its status 'rolled_back')
ROLLBACK_TOP1 = 0.03       # tonight's holdout top-1 more than 3 points under the last good model's: keep the last good one
ROLLBACK_MAX = 3           # but never more than 3 nights in a row (then the newer data wins, flagged as drift),
CONF_MIN = MIN_EXAMPLES    # fewer calibration lines: no conformal threshold, so no auto-fill
ROLLBACK_MIN = MIN_EXAMPLES  # a drop on fewer holdout lines never rolls back (on 14 lines one line is 7 points): "too few to judge" (30-Dec-2026)
FILLED_ON = False          # set in main: ml_bank_filled (migration 307) is there: the lines auto-fill filled, kept and changed
HOLD_TOP1 = 0.05           # unless the last good model's >= 98% bucket was proven and tonight's is clearly worse (hold_why)
BAR, MIN98 = 0.8, 20       # the app's bar (app/src/lib/mlShow.js): suggestions are written only for a client it shows (shows)
# words of a client's own ledger names are dropped before the shared model sees a line, except these (the heads' own words)
GENERIC = set("electricity electric elec power telephone phone mobile internet broadband fuel petrol diesel software subscription bank charges charge "
              "commission interest fixed deposit esi esic epf epfo provident fund tds gst cash ledger professional tax salary salaries wages payable "
              "staff reimbursement rent challan cpin".split())
TASKS = ["purchase_ledger", "sales_ledger", "gst_rate", "tds_section", "payroll_head", "schedule3", "gstr2b_match", "card_ledger"]
# suggestions written only where the labels teach the right thing: gst_rate until its holdout is shown not to leak, schedule3
# (its labels are a rule on the input itself), payroll_head (the input is the label), tds_section and 2B until people's
# own examples come in, card_ledger until it has its own model
SUGGEST = {"purchase_ledger": True, "sales_ledger": True}
# a task's certainty is measured on Tally history but scored on app drafts: never "98% sure" until people's decisions on these
# suggestions prove a level (then lift the cap); threshold98 and coverage98 are not written for tasks
TASK_CAP = 0.979
# belt and braces (the view drops rows flagged is_suspense): Suspense, SUSPENS, SUSPENCES; never Suspension / Suspended
SUSPENSE = re.compile(r"suspen[cs]e|\bsuspens\b", re.I)
COLS = {"status": None, "error": None, "examples": 0, "holdout": 0, "repeat_n": 0, "repeat_top1": None, "all_top1": None, "all_top3": None,
        "coverage98": None, "threshold98": None, "drift": False, "drift_why": None, "used_lines": 0, "used_accepted": 0, "used_changed": 0,
        "used_autofill": 0, "used_autofill_right": 0, "predictions": 0, "seconds": None}   # ml_client_metrics, with the defaults written


def pkey(f):
    return str(f.get("key") or f.get("upi") or "").strip().lower()


MODES = ((r"\bupi\b", "upi"), (r"\bneft\b", "neft"), (r"\brtgs\b", "rtgs"), (r"\bimps\b|\bmmt\b", "imps"), (r"\bn?ach\b|\becs\b", "ach"),
         (r"\bpos\b|\bvps\b|\bpca\b|\becom\b", "card"), (r"\batm\b|\bnwd\b|\bcash\b", "cash"), (r"\bchq\b|\bcheque\b|\bclg\b|\bcts\b", "cheque"),
         (r"\bint\.?\s?pd\b|\binterest\b", "interest"), (r"\bchrg|\bcharges?\b|\bfee\b", "charges"), (r"\btransfer\b|\btrf\b|\bib\b", "transfer"))
# bank boilerplate: said by the mode token, dropped from the text
BOILER = set("upi neft rtgs imps mmt ach nach ecs pos vps pca ecom atm nwd wdl chq cheque clg cts micr by to from trf transfer ib inb mb mob net dr cr "
             "p2a p2m p2p ref refno no txn tran trn utr rrn id payment paid pay a ac acct ftr fund funds the for of in tp sent via pur dep".split())
# never a payee's name: banks, UPI apps, months (rent for nov = rent for dec)
NOTNAME = set("sbi sbin hdfc hdfcbank icici icic axis utib kotak kkbk yes yesb pnb punb bob barb canara cnrb union ubin idfc idfb indusind indb paytm "
              "ptm bank ltd pvt private limited llp ms phonepe gpay googlepay bhim upi collect request jan feb mar apr may jun jul aug sep sept oct nov dec january february "
              "march april june july august september october november december".split())
MONTHS = NOTNAME & set("jan feb mar apr may jun jul aug sep sept oct nov dec january february march april june july august september october november december".split())


def parse(narr):
    """(mode, normalised text, counterparty, UPI handle) of a bank narration. Text: lower case; any word with a digit
    (dates, UTR / reference / cheque numbers, masked cards, IFSC) and month names become #; bank boilerplate dropped.
    Counterparty: of the pieces between separators (/ - * : |), the one with the most real words left once those are gone
    (the first on a tie), which is where UPI/../NAME/.., NEFT-IFSC-NAME-.., IMPS/P2A/../NAME, ACH D- TP ACH NAME-.., POS card
    NAME, CHQ PAID-MICR CTS-CITY-NAME and BY TRANSFER-...*NAME put the payee."""
    s = str(narr or "").lower()
    mode = next((m for rx, m in MODES if re.search(rx, s)), "")
    h = re.search(r"[a-z0-9._]+@[a-z]+", s)
    words, cp = [], []
    for seg in re.split(r"[/\\|*:;,()\[\]_-]+", s):
        t = []
        for w in re.findall(r"[a-z0-9@.&']+", seg):
            w = w.strip(".'&")
            if not w or "@" in w or w in BOILER: continue
            # shortcut: a name with a digit (A1 TRADERS, 3M INDIA) loses that word with the references; keep short ones if it shows
            t.append("#" if any(c.isdigit() for c in w) or re.fullmatch(r"x+", w) or w in MONTHS else w)
        words += t
        name = [w for w in t if w != "#" and w not in NOTNAME and len(w) > 1]
        if len(name) > len(cp): cp = name[:4]
    words = [w for i, w in enumerate(words) if w != "#" or not i or words[i - 1] != "#"]
    return mode, " ".join(words), " ".join(cp), h.group(0) if h else ""


# never the counterparty: UPI apps' and people's remarks, legal suffixes, web and city words
NOTE = set("payment payments from ph sent cash wdl int pd using paid via google gpay phonepe paytm bhim amazonpay na nil none remarks upi advance bill bills inv invoice "
           "salary rent fees fee charges charge collect request order refund cashback purchase transfer txn trf self ms ltd pvt private limited llp "
           "co company and the www com in net org india mumbai pune delhi new bangalore bengaluru gurgaon gurugram noida chennai hyderabad kolkata "
           "ahmedabad jaipur thane andheri retail stores store online "
           # a bank's own codes (ICICI: INF / INFT transfers, BIL / ONL bill pay, VIN card, GIB GST, NFS ATM) and a statement's
           # time (AM / PM): first on the line, they won every tie and became one token over every ledger (27-Dec-2026)
           "inf inft bil onl vin gib nfs am pm".split())
CLEAN = True   # the cleaned counterparty token as a feature and a memory key; off: the model as before 20-Dec-2026 (the A/B)


def clean(narr):
    """(channel, counterparty) of an Indian bank narration: channel upi / neft / rtgs / imps / ach / card / cash / cheque /
    interest / charges / transfer / ''; counterparty one token, the payee's name words (of the piece between separators
    with the most of them; never numbers, references, dates, masked cards, bank codes, VPA handles, banks, UPI apps,
    months, remarks or legal suffixes) run together and cut at 12 letters, so a name cut at 16 or 20 letters by the bank
    is still one token; with no name, a VPA's own letters (swiggy.stores@axb -> swiggystores; a phone number: none)."""
    mode, best, h = names(narr)
    cp = "".join(best)[:12] or (h[:12] if len(h) >= 3 and h not in NOTNAME else "")
    return mode, cp


def names(narr):
    """(channel, the counterparty's name words, a VPA's letters) for clean"""
    s = str(narr or "").lower()
    mode = next((m for rx, m in MODES if re.search(rx, s)), "")
    best, h = [], ""
    for seg in re.split(r"[/\\|*:;,()\[\]_-]+", s):
        if "@" in seg:
            local = re.findall(r"[a-z0-9.]+$", seg.split("@")[0])
            if not h and local and not re.search(r"\d", local[0]): h = local[0].replace(".", "")
            continue
        name = [w for w in re.findall(r"[a-z0-9]+", seg) if w.isalpha() and len(w) > 1 and not re.fullmatch(r"x+", w) and w not in BOILER and w not in NOTNAME and w not in NOTE]
        if len(name) > len(best): best = name
    return mode, best, h


def meta(f, pr):
    amt, d = abs(float(f.get("amt") or 0)), f.get("dir") or "in"
    m = {"dir=" + d: 1, "amt=%s|%d" % (d, int(math.log10(amt + 1) * 4)): 1, "mode=" + str(f.get("mode") or ""): 1, "bm=%s|%s" % (pr[0], d): 1}
    for r in (100, 1000, 10000):
        if amt and amt % r == 0: m["round%d" % r] = 1
    if pkey(f): m["pk=%s|%s" % (pkey(f), d)] = 3                   # the party is the strongest signal
    if pr[2]: m["cp=%s|%s" % (pr[2], d)] = 3                       # so is the payee named in the narration
    if pr[3]: m["h=%s|%s" % (pr[3], d)] = 3
    if len(pr) > 4 and pr[4]: m["ct=%s|%s" % (pr[4], d)] = 3          # the cleaned counterparty (CLEAN)
    return m


class TooLarge(Exception):
    pass


# 29-Dec-2026: 16% of the holdout's lines went to a ledger the model had seen under 3 times, mostly a party's own ledger
# opened for a new payee; a third of those the narration spells out. BOOKS (set in learn: the client's own live Tally
# ledgers, never another client's) lets the linear model answer them (Model.score); None: off
BOOKS = None
BORN = {}                  # set in learn: each ledger's first booking date in the client's own data (no look-ahead: Model.score)
NAME_W = 0.7               # the share a books match takes for a line none of whose keys the model has seen
OWN = {}                   # set in learn: the client's own money ledgers -> their number endings (own_accounts); {}: no transfer rule
RULE_W = 0.7               # the share the transfer rule's answer takes
RULES = ("pair", "number")   # Model.rule: 1 + the index of the rule that answered a line, 0 none
SELF_WORDS = re.compile(r"\bself\b|\bown a/?c\b|\bown account\b|\bsweep\b|\bfund transfer to own\b", re.I)
LEGAL = set("private limited pvt ltd llp the co company india and ms".split())


def books_index(books):
    """the client's own ledger names for book_match: lower-case letters and digits run together, legal words dropped, kept
    at 5+ characters and not digits only (AC, K9, Car never match), by their first 5; two ledgers the same that way: neither"""
    seen, ix = Counter(), {}
    ks = [("".join(w for w in re.findall(r"[a-z0-9]+", str(l).lower()) if w not in LEGAL), l) for l in books or ()]
    seen.update(k for k, _ in ks)
    for k, l in ks:
        if len(k) >= 5 and not k.isdigit() and seen[k] == 1: ix.setdefault(k[:5], []).append((k, l))
    return ix


# a bank account or OD ledger by its name, for a ledger whose Tally group FinCom does not have (no migration 300, or a
# ledger with no group): a bank's name in every narration would name it on every line; charges and interest stay
BANK_ACC = re.compile(r"\b(bank|hdfc|icici|axis|kotak|sbi|idfc|indusind|federal|canara|pnb|baroda|yes bank|rbl|au small)\b|\b(o/?d|cc|current a/?c|current account|savings? a/?c|savings? account)\b", re.I)
BANK_KEEP = re.compile(r"charge|interest|commission|\bfees?\b|deposit|\bfd\b|loan|life|insurance|lombard|ergo|prudential|electric|traders", re.I)
# 30-Dec-2026 (migration 300): the client's own money ledgers by Tally's reserved groups, anywhere up the ledger's chain
OWN_GROUP = re.compile(r"(^|\|)\s*(bank accounts|bank od a/c|bank occ a/c|cash-in-hand)\s*(\||$)", re.I)


def ledger_kinds(groups):
    """{ledger: True where its Tally groups (ml_client_ledger_groups: ledger, parent, groups, primary group) make it a bank
    account, bank OD / OCC or cash ledger; False only where its chain reaches a primary group (a ledger whose chain was
    cleared, parent only, might sit under a group of the client's own below Bank Accounts)}; else left out (its name decides:
    book_ledgers)"""
    out = {}
    for l, _, g, pg in groups or ():
        if l and OWN_GROUP.search(str(g or "")): out[l] = True
        elif l and str(pg or "").strip(): out[l] = False
    return out


def book_ledgers(ledgers, parking=(), kinds=None):
    """the client's live ledgers a books match may name: never a parking ledger (under Suspense A/c), a bank account / OD /
    cash ledger by its Tally group (kinds: Sweep A/c, TRF TO FD, Cash), nor one named like a bank account whatever its group
    (a loan or card ledger called HDFC BANK LTD. would match every narration that names the bank: 7R lost 2 points so)"""
    pk, kinds = set(parking), kinds or {}
    return [l for l in ledgers if l not in pk and not kinds.get(l) and not (BANK_ACC.search(l) and not BANK_KEEP.search(l))]


def own_accounts(kinds, accs=()):
    """the client's own money ledgers (kinds True, and every bank account's confirmed ledger: accs (id, ledger, last4)) ->
    the 4-digit endings a narration may name them by: the account's last 4, and the last 4 of each 4+ digit run in its name"""
    own = {l: set() for l, k in (kinds or {}).items() if k}
    for _, l, l4 in accs or ():
        if l: own.setdefault(l, set()).update([l4] if re.fullmatch(r"\d{4}", str(l4 or "")) else [])
    for l, s in own.items(): s.update(x[-4:] for x in re.findall(r"\d{4,}", l) if not (len(x) == 4 and 1900 <= int(x) <= 2099))   # a year in the name is no account number
    return own


def tag_own(rows, lines, accs, kinds=None):
    """(rows, lines) copies with each line's own account (features '_own'): a Tally history row's bank ledger (item_ref
    tally:<book>:<guid>:<bank>; its voucher '_vch' too), an app line's account's confirmed ledger (item_ref <account id>|...);
    unknown: none"""
    acc = {str(i): l for i, l, _ in accs or () if i and l}
    def tag(f, ref):
        ref, f = str(ref or ""), f or {}
        if ref.startswith("tally:"):
            x = (ref.split(":", 3) + ["", "", "", ""])
            return dict(f, _own=x[3], _vch=x[1] + ":" + x[2]) if x[3] else f
        o = acc.get(ref.split("|", 1)[0], "")
        return dict(f, _own=o) if o else f
    return [(tag(r[0], r[4]),) + tuple(r[1:]) for r in rows], [(l[0], tag(l[1], l[0])) for l in lines]


def tag_pairs(F, own):
    """sets '_pair' on a line one other line of the client matches: the same amount the other way, on another of its own
    accounts (own), the same or the next day, with a reference (a UTR / IMPS number: 9+ digits, never a mobile number) in common (a round sum paid
    out of one account and another received into the other is no transfer), never the other side of the same Tally voucher
    (that would be its own answer read back); the one account all such lines are on (two or more accounts: none)"""
    by = {}
    for i, f in enumerate(F):
        d = day(f.get("date"))
        if f.get("_own") in own and d and float(f.get("amt") or 0):
            refs = {x for x in re.findall(r"\d{9,}", str(f.get("narr") or "")) if not re.fullmatch(r"[6-9]\d{9}", x)}   # a mobile number is no reference
            if refs: by.setdefault(round(abs(float(f["amt"])), 2), []).append((d, f.get("dir") or "in", f["_own"], i, f.get("_vch") or i, refs))
    for v in by.values():
        if len(v) < 2 or len(v) > 200: continue   # shortcut: an amount on 200+ lines (a fixed fee) pairs nothing; enough for a contra
        for d, dr, o, i, vc, refs in v:
            hit = {o2 for d2, dr2, o2, j, vc2, r2 in v if vc2 != vc and dr2 != dr and o2 != o and abs((d2 - d).days) <= 1 and refs & r2}
            if len(hit) == 1: F[i]["_pair"] = hit.pop()


def acct_named(f, own):
    """the one other own account (not the line's) whose number ending a 4+ digit run of the narration ends with, else None"""
    runs = re.findall(r"\d{4,}", str(f.get("narr") or ""))
    hit = {l for l, ns in own.items() if l != f.get("_own") and any(r.endswith(n) for r in runs for n in ns)} if runs else ()
    return next(iter(hit)) if len(hit) == 1 else None


def book_match(f, ix):
    """the one ledger of the client's books whose name a piece of the narration (between separators) or the party's name
    spells out, letters only: the ledger's name inside the piece, or the piece (6+ letters, a name the bank cut short) the
    start of the ledger's; the longest match wins, a tie between two ledgers: None (never a guess)"""
    if not ix: return None
    best = {}
    for seg in re.split(r"[/\\|*:;,()\[\]_\-\t]+|\s{2,}", (str(f.get("narr") or "") + "/" + str(f.get("name") or "")).lower()):
        sk = re.sub(r"[^a-z0-9]", "", seg)
        for j in range(len(sk) - 4):
            for k, l in ix.get(sk[j:j + 5], ()):
                if sk.startswith(k, j) or (j == 0 and len(sk) >= 6 and k.startswith(sk)):
                    best[l] = max(best.get(l, 0), min(len(k), len(sk) - j))
    if not best: return None
    top = sorted(best.values(), reverse=True)
    return None if len(top) > 1 and top[0] == top[1] else max(best, key=best.get)


KINDS = ("pk", "nk", "cp", "h", "ct")


def keys(f, pr):
    """exact keys a line is remembered by, each with its direction: party key, normalised narration, payee, UPI handle,
    cleaned counterparty (CLEAN only)"""
    d = "|" + (f.get("dir") or "in")
    return {t: t + ":" + v + d for t, v in zip(KINDS, (pkey(f),) + tuple(pr[1:])) if v}


class Model:
    """Hashed char 3-5-grams and word 1-2-grams (TF-IDF) of the normalised narration + mode, amount bucket and round
    flags, direction, party key, payee and UPI handle, into a linear model (one weight row per ledger, so memory is
    ledgers x features: estimated before fitting, features shrunk to fit BUDGET_MB), blended with the party's own history
    and an exact-key memory (a party, narration, payee or handle booked to one ledger 3+ times in a row leans hard to it).
    cal (a Calibrator, fitted on lines the model never trained on) turns the top certainty into a real share right."""
    cal = None
    conf_t = None              # the client's conformal threshold (_learn: from its holdout); none: nothing reads >= 98%
    allow = frozenset(RULES)   # the transfer rules this model may use (_learn: not one its holdout showed no better than the model)
    rule_p = {}                # a rule's answer's certainty: its holdout record (_learn); none: half

    def X(self, F, fit=False):
        prs = [parse(f.get("narr")) + ((clean(f.get("narr"))[1],) if CLEAN else ()) for f in F]
        tx = [p[1] for p in prs]
        if fit: self.dv = DictVectorizer(); M = self.dv.fit_transform([meta(f, p) for f, p in zip(F, prs)])
        else: M = self.dv.transform([meta(f, p) for f, p in zip(F, prs)])
        return tx, M, prs

    def fit(self, F, y):
        n = Counter(y)
        if sum(1 for l, c in n.items() if c >= MIN_LEDGER) >= 2:   # rare ledgers pool into OTHER, never suggested
            y = [l if n[l] >= MIN_LEDGER else OTHER for l in y]
        tx, M, prs = self.X(F, fit=True)
        k = len(set(y))
        for bits in range(18, 11, -1):   # SGD one-vs-rest: coef plus about one working copy, float64; words get half the chars' width
            if k * ((1 << bits) + (1 << (bits - 1)) + M.shape[1]) * 8 * 2 <= BUDGET_MB * 2**20: break
        else:
            raise TooLarge("too large tonight (%d ledgers)" % k)
        self.bits = bits
        self.hv = HashingVectorizer(analyzer="char_wb", ngram_range=(3, 5), n_features=1 << bits, alternate_sign=False, norm=None)
        self.hw = HashingVectorizer(analyzer="word", token_pattern=r"\S+", ngram_range=(1, 2), n_features=1 << (bits - 1), alternate_sign=False, norm=None)
        self.tf, self.tw = TfidfTransformer(sublinear_tf=True), TfidfTransformer(sublinear_tf=True)
        X = hstack([self.tf.fit_transform(self.hv.transform(tx)), self.tw.fit_transform(self.hw.transform(tx)), M]).tocsr()
        del tx, M
        w = np.array([f.get("_w", 1) for f in F], dtype=float) if WEIGHT else None   # known matches (phase 3) weigh more
        # adaptive steps, to convergence: the default schedule at this alpha never converged in 30 passes, so the fit was a draw
        # of the shuffle, which one line more reorders (28-Dec-2026: one example moved a client's top-1 4 points, top-3 13); small
        # steps cut short after 2 flat passes converge in about 20-40 (a pass costs about 1.6x the old one: the time box)
        self.lr = SGDClassifier(loss="modified_huber", alpha=1e-5, max_iter=60, tol=1e-3, learning_rate="adaptive", eta0=0.005, n_iter_no_change=2,
                                random_state=0).fit(X, y, sample_weight=w)
        del X
        self.bix, self.born, self.own = BOOKS, BORN, OWN   # the books' (and own accounts') ledgers it never trained on: extra classes, only ever a rule's answer
        extra = ({l for v in BOOKS.values() for _, l in v} if BOOKS else set()) | set(OWN)
        self.classes = list(self.lr.classes_) + sorted(extra - set(self.lr.classes_))
        self.hist, self.mem = {}, {}
        for f, pr, l in zip(F, prs, y):   # in date order: [last ledger, times in a row, {ledger: times}] per exact key
            if pkey(f) and l != OTHER: self.hist.setdefault(pkey(f) + "|" + (f.get("dir") or "in"), Counter())[l] += 1
            for key in keys(f, pr).values():
                e = self.mem.setdefault(key, [l, 0, {}])
                e[1] = e[1] + 1 if e[0] == l else 1; e[0] = l; e[2][l] = e[2].get(l, 0) + 1
        return self

    def score(self, F):
        """(P, Z): each line's ledger shares, and the few numbers the calibrator reads about its top one"""
        tx, M, prs = self.X(F)
        X = hstack([self.tf.transform(self.hv.transform(tx)), self.tw.transform(self.hw.transform(tx)), M]).tocsr()
        W = self.lr.coef_   # X @ W.T copies all of W (ledgers x features) for scipy: 256 ledgers at a time instead
        D = np.empty((X.shape[0], len(W)))
        for c in range(0, len(W), 256): D[:, c:c + 256] = X @ W[c:c + 256].T
        D += self.lr.intercept_
        if D.shape[1] == 1: D = np.c_[-D, D]
        del X
        r, j1 = np.arange(len(D)), D.argmax(axis=1)   # in place throughout: D is lines x ledgers, the largest array here
        d1 = D[r, j1].copy(); D[r, j1] = -np.inf; d2 = D.max(axis=1); D[r, j1] = d1
        gap = (d1 - d2) / (np.abs(d1) + np.abs(d2) + 1e-9)   # scale-free: margins grow with the lines trained on
        D -= d1[:, None]; np.exp(D, out=D); D /= D.sum(axis=1, keepdims=True)   # softmax of the margins
        P = D if len(self.classes) == D.shape[1] else np.hstack([D, np.zeros((len(D), len(self.classes) - D.shape[1]))])
        named = np.zeros(len(F))
        idx = {c: i for i, c in enumerate(self.classes)}
        ks = [keys(f, pr) for f, pr in zip(F, prs)]
        for i, f in enumerate(F):
            h = self.hist.get(pkey(f) + "|" + (f.get("dir") or "in"))
            if h:
                n, hp = sum(h.values()), np.zeros(len(self.classes))
                for l, c in h.items(): hp[idx[l]] = c / n
                w = n / (n + 1)
                P[i] = (1 - w) * P[i] + w * hp
            for key in ks[i].values():   # exact-key memory: the last ledger, 3+ times in a row (0.95; 0.7 if it was ever booked elsewhere)
                last, run, cnt = self.mem.get(key, (OTHER, 0, None))
                # a cleaned token whose last ledger has under half its lines names no counterparty (a bank code, a shared
                # word): it never leans (27-Dec-2026: 3 lines in a row dragged every line of one such token); Z still reads it
                if run >= 3 and last != OTHER and not (key[:3] == "ct:" and 2 * cnt[last] < sum(cnt.values())):
                    w = 0.95 if run == sum(cnt.values()) else 0.7
                    P[i] *= 1 - w; P[i, idx[last]] += w
            if self.bix and not any(k in self.mem for k in ks[i].values()):   # a payee never seen: the ledger its narration names
                b, d = book_match(f, self.bix), str(f.get("date") or "")[:10]
                if b in idx and not (d and b in self.born and self.born[b] >= d):   # never a ledger first booked on or after the line's day
                    named[i] = idx[b] + 1
        if OTHER in idx:   # OTHER is never an answer: its share goes to the real ledgers
            P[:, idx[OTHER]] = 0
            s = P.sum(axis=1, keepdims=True); P = np.divide(P, s, out=P, where=s > 0)
        self.plain = P.argmax(axis=1) if len(F) else np.zeros(0, int)   # each line's answer without the books match (evaluate's calibrator)
        for i in np.nonzero(named)[0]:
            P[i] *= 1 - NAME_W; P[i, int(named[i]) - 1] += NAME_W
        named = named > 0
        P, Z = self.rules(F, ks, P, idx, named, gap)
        return P, Z

    def rules(self, F, ks, P, idx, named, gap):
        """Z for each line's answer as the model (and a books match) gave it, then (30-Dec-2026) on the lines Z can never put at
        >= 98% (Calibrator.sure: no payee booked to that answer 3+ times and >= 90% of the time) a transfer to one of the
        client's own other accounts: pair, the matching line on that account (tag_pairs); number, its number in a narration
        that reads as the client's own transfer (selfish, acct_named). The rule's answer keeps the line's Z (its certainty is
        the one the model's answer had, under 98%), Z's last column set as for a books match; self.rule says which answered.
        (A payee booked to several ledgers: the latest booking, the amount band's or the day of the month's ledger in place of
        the model's measured worse on the 17 staging clients, 30-Dec-2026: not used.)"""
        # Z: margin gap; the weakest share any seen key gave the top ledger (1 if none), keys short of it, keys seen; then per
        # kind of key: seen, share, its run (if the top ledger was its last), log times booked to the top ledger, and elsewhere
        Z = np.zeros((len(F), 5 + 5 * len(KINDS)))   # the last column: a books match chose the answer
        Z[:, 0], Z[:, 1], Z[:, -1] = gap, 1, named
        best = np.array(self.classes, dtype=object)[P.argmax(axis=1)] if len(F) else []
        for i, (k, b) in enumerate(zip(ks, best)):
            for j, t in enumerate(KINDS):
                e = self.mem.get(k.get(t, ""))
                if e:
                    tot = sum(e[2].values())
                    sh = e[2].get(b, 0) / tot
                    Z[i, 4 + 5 * j: 9 + 5 * j] = 1, sh, min(e[1], 10) / 10 if e[0] == b else 0, math.log1p(e[2].get(b, 0)), math.log1p(tot - e[2].get(b, 0))
                    Z[i, 1] = min(Z[i, 1], sh); Z[i, 2] += sh < 1; Z[i, 3] += 1
        self.rule, self.pre, self.before = np.zeros(len(F), int), P.argmax(axis=1) if len(F) else np.zeros(0, int), {}   # pre / before: each line's answer / shares before the rule
        if not len(F): return P, Z
        free = ~Calibrator.sure(Z)   # never a line the >= 98% gate may pass: its bucket stays the model's, line for line
        for i in (np.nonzero(free)[0] if self.own else ()):
            f = F[i]
            if not f.get("_own"): continue
            for r, alt in ((1, "pair" in self.allow and f.get("_pair")), (2, "number" in self.allow and self.selfish(f, ks[i]) and acct_named(f, self.own))):
                if alt and alt != f["_own"] and alt in idx:
                    if alt != best[i]: self.before[i] = P[i].copy(); P[i] *= 1 - RULE_W; P[i, idx[alt]] += RULE_W; Z[i, -1] = 1; self.rule[i] = r
                    break
        return P, Z

    def top3(self, P, before=False):
        """each line's top 3 (indices, shares); before: as the model gave them before the transfer rule (the trees' candidates,
        so their shadow numbers and >= 98% bucket stay the ones they had)"""
        o = np.argsort(-P, axis=1)[:, :3]
        v = np.take_along_axis(P, o, axis=1)
        if before and self.before:
            o, v = o.copy(), v.copy()
            for i, row in self.before.items():
                o[i] = np.argsort(-row)[:3]; v[i] = row[o[i]]
        return o, v

    def selfish(self, f, k):
        """the line reads as a transfer of the client's own: a self-transfer word, or its payee, name or narration booked to the
        client's own money ledgers half the time or more (an own account's number in a payee's UTR is chance)"""
        if SELF_WORDS.search(str(f.get("narr") or "")): return True
        for t in ("ct", "cp", "nk"):
            e = self.mem.get(k.get(t, ""))
            if e and 2 * sum(c for l, c in e[2].items() if l in self.own) >= sum(e[2].values()): return True
        return False

    def proba(self, F, PZ=None):
        P, Z = PZ or self.score(F)   # the top certainty becomes how often it was right (never 98% uncalibrated); the others scale with it
        top = P.max(axis=1)
        c = self.cal.predict(Z) if self.cal is not None else np.minimum(top, TARGET - 0.001)
        c = gate(c, self.top3(P)[1], self.conf_t)   # >= 98% only where the prediction set is one ledger
        c = np.maximum(c, 1e-4)   # a certainty of 0 would zero every share and lose the order (top 3 by class order); 1e-4 lifts nothing toward 98%
        if getattr(self, "rule", None) is not None and len(self.rule) == len(c) and self.rule.any():   # a rule's answer: its own record, never the replaced answer's
            c = np.where(self.rule > 0, [min(self.rule_p.get(RULES[r - 1], 0.5), TASK_CAP) if r else 0 for r in self.rule], c)
        P *= np.divide(c, top, out=np.zeros_like(top), where=top > 0)[:, None]
        return P


class Calibrator:
    """From the numbers about a line's top ledger (Z) to how often such a line was right, fitted on lines the model never
    trained on: a logistic regression, then isotonic. A line reads >= 98% only if its payee (party key, name or UPI
    handle) was booked to its top ledger 3+ times and >= 90% of the time (a nameless BY CLG 123456 AXIS, or a payee
    booked two ways, never auto-fills), and its score is at or above t: the lowest at which such calibration lines from
    there up were >= 98% right at 90% confidence (Clopper-Pearson lower bound), so a small or lucky group never
    auto-fills: 98% needs at least 114 right in a row. Z's last column (a books match answered) is not one of its
    features, and evaluate fits it on whether the answer without the books was right (Model.plain), so its threshold and
    the >= 98% bucket are the ones the model has without the books (a books-matched line is never >= 98%)."""
    def __init__(self, Z, ok):
        ok = ok.astype(float)
        self.lr = LogisticRegression(max_iter=500).fit(Z[:, :-1], ok) if 0 < ok.sum() < len(ok) else None
        s = self.s(Z)
        self.iso = IsotonicRegression(y_min=0, y_max=1, out_of_bounds="clip").fit(s, ok)
        self.t = cp_threshold(s, ok, self.sure(Z))

    @staticmethod
    def sure(Z):
        j = np.array([4 + 5 * KINDS.index(t) for t in ("pk", "cp", "h", "ct")])
        return ((Z[:, j + 1] >= 0.9) & (Z[:, j + 3] >= math.log(4) - 1e-9)).any(axis=1)

    def s(self, Z):
        return self.lr.predict_proba(Z[:, :-1])[:, 1] if self.lr is not None else Z[:, 1]

    def predict(self, Z):
        if not len(Z): return np.zeros(0)
        s = self.s(Z); p = self.iso.predict(s)
        return np.where(self.sure(Z) & (s >= self.t), np.maximum(p, TARGET), np.minimum(p, TARGET - 0.001))


def cp_threshold(s, ok, gate):
    """the lowest score t at which the gated lines from t up (ties never split) were >= 98% right at 90% confidence
    (Clopper-Pearson lower bound): 98% needs at least 114 right in a row; none: inf"""
    s, ok = s[gate], np.asarray(ok, float)[gate]
    o = np.argsort(-s)
    ss, k, n = s[o], np.cumsum(ok[o]), np.arange(1, len(s) + 1)
    lb = np.where(k > 0, beta.ppf(1 - CONF, np.maximum(k, 1), n - k + 1), 0)
    good = np.where(np.r_[ss[1:] != ss[:-1], True] & (lb >= TARGET))[0]
    return ss[good[-1]] if len(good) else np.inf


def conformal_t(p_true, alpha=ALPHA):
    """Split conformal (LAC score 1 - share), per client (evaluate: on the lines Calibrator.sure lets near 98%): the share a ledger needs to be in a line's prediction set so the
    set holds the right ledger >= 1 - alpha of the time (exchangeable lines): the ceil((n+1)(1-alpha))-th largest share
    the right ledger had on the n calibration lines. None (no set is ever one ledger) under CONF_MIN lines, or when n is
    too small for the rank (alpha 0.02: under 49)."""
    n = len(p_true); k = math.ceil((n + 1) * (1 - alpha) - 1e-9)
    return float(np.sort(p_true)[::-1][k - 1]) if n >= CONF_MIN and k <= n else None


def single(v, t):
    """each line's prediction set is exactly one ledger: its top share (v: top shares, descending) >= t, its second < t"""
    if t is None: return np.zeros(len(v), bool)
    return (v[:, 0] >= t) & ((v[:, 1] if v.shape[1] > 1 else 0) < t)


def gate(pc, v, t):
    """the certainty stays >= 98% only on a line whose prediction set is one ledger (single)"""
    return np.where(single(v, t), pc, np.minimum(pc, TARGET - 0.001))


def cover98(p, ok):
    """The lowest certainty t at which every line with certainty >= t (ties included) was >= 98% right, at least 20 of them,
    and their share; never a t below TARGET. Measured on the holdout it was chosen on, so optimistic; used_autofill_right is the next night's check."""
    o = np.argsort(-p)
    ps, k = p[o], np.arange(1, len(p) + 1)
    prec = np.cumsum(ok[o]) / k
    ends = np.r_[ps[1:] != ps[:-1], True]           # only the last line of a run of equal certainties is a valid cut
    good = np.where(ends & (prec >= TARGET) & (k >= 20) & (ps >= TARGET))[0]   # never below the 98% rule: else none (null)
    if not len(good): return None, 0.0
    return float(ps[good[-1]]), (good[-1] + 1) / len(p)


def patterns(F, y, events):
    """party / direction -> [ledger, lines, source]: what the model has learnt, small enough to keep each night."""
    by = {}
    for f, l, e in zip(F, y, events):
        if pkey(f): by.setdefault("%s / %s" % (pkey(f), f.get("dir") or "in"), []).append((l, e))
    out = {}
    for k, v in by.items():
        l, n = Counter(x[0] for x in v).most_common(1)[0]
        if n >= 2: out[k] = [l, n, Counter(x[1] for x in v if x[0] == l).most_common(1)[0][0]]
    return dict(sorted(out.items(), key=lambda kv: -kv[1][1])[:3000])


def diff(old, new):
    for k, (l, n, src) in new.items():
        if k not in old: yield ("new", k, l, None, src, n)
        elif old[k][0] != l: yield ("corrected", k, l, old[k][0], src, n)
    for k, (l, n, src) in old.items():
        if k not in new: yield ("forgotten", k, None, l, src, n)


def scored(F, y, a, b, c):
    """A model trained on lines [a, b) scored on [b, c): (model, top certainty, Z, top-1 right, top-3 right). Scored
    CHUNK lines at a time, so lines x ledgers is never held for them all."""
    mdl = Model().fit(F[a:b], y[a:b])
    cls, ps, Zs, tops, tps, pl, ru, pr, bt, pt = np.array(mdl.classes), [], [], [], [], [], [], [], [], []
    idx = {l: j for j, l in enumerate(mdl.classes)}
    for i in range(b, c, CHUNK):
        P, Z = mdl.score(F[i:min(i + CHUNK, c)])
        j = np.array([idx.get(l, -1) for l in y[i:min(i + CHUNK, c)]])
        pt.append(np.where(j >= 0, P[np.arange(len(P)), np.maximum(j, 0)], 0.0))   # a ledger the model has no class for (rare: OTHER, never an answer): 0
        o, v = mdl.top3(P)
        Zs.append(Z); tops.append(cls[o]); tps.append(v); pl.append(mdl.plain); ru.append(mdl.rule); pr.append(mdl.pre)
        o, v = mdl.top3(P, before=True); bt.append((cls[o], v)); ps.append(v[:, 0])   # the top share before the rule (at98's raw numbers stay the model's)
    truth, top = np.array(y[b:c]), np.vstack(tops)
    mdl.top3s = (top, np.vstack(tps))   # for the blend's candidates
    mdl.top3_before = (np.vstack([x[0] for x in bt]), np.vstack([x[1] for x in bt]))   # for the trees' (shadow), before the transfer rule
    mdl.ok_plain = cls[np.concatenate(pl).astype(int)] == truth if pl else np.zeros(0, bool)   # right without the books match: the calibrator's
    mdl.rule_hits = np.concatenate(ru) if ru else np.zeros(0, int)   # which rule answered each line (Model.rules)
    mdl.ok_pre = cls[np.concatenate(pr).astype(int)] == truth if pr else np.zeros(0, bool)   # right before the rule
    mdl.p_true = np.concatenate(pt) if pt else np.zeros(0)   # the right ledger's share: conformal_t's calibration
    return mdl, np.concatenate(ps), np.vstack(Zs), top[:, 0] == truth, (top == truth[:, None]).any(axis=1)


def evaluate(F, y, cut):
    """Scores a model trained on the first 80% (by date) on the last 20%: repeat entries (party seen before) vs all, and
    at98: the share of the last 20% at a calibrated certainty >= 98% and how often it was right there. Honest: that
    calibration was fitted on two earlier windows (48-64% and 64-80% by date, each scored by a model trained on all
    before it), never on the lines it is measured on. Also returns cal for the final model, fitted on the two most
    recent windows (64-80% and the last 20%)."""
    c1, c2, cal, Zs, oks, wins, twins, pts = int(cut * 0.6), int(cut * 0.8), None, [], [], [], [], []
    for a, b in ((c1, c2), (c2, cut)):
        if b - a >= 10 and len(set(y[:a])) >= 2:
            w, _, Z, ok, _ = scored(F, y, 0, a, b)
            Zs.append(Z); oks.append(w.ok_plain); wins.append((a, b) + w.top3s); twins.append((a, b) + w.top3_before); pts.append(w.p_true)
            del w
    if sum(map(len, oks)) >= 20: cal = Calibrator(np.vstack(Zs), np.concatenate(oks))
    mdl, p, Z, ok1, ok3 = scored(F, y, 0, cut, len(F))
    wins.append((cut, len(F)) + mdl.top3s); twins.append((cut, len(F)) + mdl.top3_before); okp = mdl.ok_plain
    # conformal: measured on the holdout with the threshold from the two earlier windows (as cal); served with the holdout's
    # Mondrian: calibrated on the lines the payee gate lets near 98% (Calibrator.sure) only, as only those can auto-fill; all lines,
    # a ledger the model never had (under 3 lines: 6-16% of them) has share 0, so t is 0 and no set is ever one ledger
    pw = np.concatenate(pts)[Calibrator.sure(np.vstack(Zs))] if pts else np.zeros(0)
    th = conformal_t(pw)
    v, ptrue, sh = mdl.top3s[1], mdl.p_true, Calibrator.sure(Z)
    one = single(v, th) & sh   # the report's singletons: on the gated lines, the group it is calibrated for
    # each rule on the holdout: [lines it answered, right, the model's own answer right there]; one that answered 5+ and was no
    # better than the model is off for this client tonight (rules_off: its lines read as the model's, and _learn's model skips it)
    rh = mdl.rule_hits
    rules = {n: [int((rh == j + 1).sum()), int(ok1[rh == j + 1].sum()), int(mdl.ok_pre[rh == j + 1].sum())] for j, n in enumerate(RULES)}
    off = [n for n, (a, r, p) in rules.items() if a >= 5 and r <= p]
    for n in off: ok1 = np.where(rh == RULES.index(n) + 1, mdl.ok_pre, ok1)
    del mdl
    pc = gate(cal.predict(Z) if cal is not None else np.minimum(p, TARGET - 0.001), v, th)   # as Model.proba: never 98% uncalibrated, nor off a one-ledger set
    conf = {"alpha": ALPHA, "n_cal": len(pw), "t": th, "set_coverage": round(float((ptrue[sh] >= th).mean()), 4) if th is not None and sh.any() else None,
            "singles": round(float(one.mean()), 4), "singles_accuracy": round(float(ok1[one].mean()), 4) if one.any() else None}
    seen = {pkey(f) for f in F[:cut] if pkey(f)}
    rep = np.array([bool(pkey(f)) and pkey(f) in seen for f in F[cut:]])
    t, cov = cover98(pc, ok1)
    return {"holdout": len(ok1), "repeat_n": int(rep.sum()), "repeat_top1": float(ok1[rep].mean()) if rep.any() else None,
            "all_top1": float(ok1.mean()), "all_top3": float(ok3.mean()), "threshold98": t, "coverage98": float(cov), "at98": dict(at98(pc, p, ok1, cal), conformal=conf),
            "cal": Calibrator(np.vstack(Zs[-1:] + [Z]), np.concatenate(oks[-1:] + [okp])), "wins": wins, "twins": twins, "cal_h": cal, "pc": pc, "rules": rules, "rules_off": off,
            "conf_h": th, "conf_t": conformal_t(ptrue[sh]), "conf_n": int(sh.sum())}


def at98(pc, p, ok1, cal):
    """the holdout's >= 98% bucket: calibrated (pc) and raw (p) certainty, top-1 right (ok1)"""
    at, raw = pc >= TARGET, p >= TARGET
    return {"n": int(at.sum()), "coverage": round(float(at.mean()), 4), "accuracy": round(float(ok1[at].mean()), 4) if at.any() else None,
            "calibrated": cal is not None, "raw_coverage": round(float(raw.mean()), 4), "raw_accuracy": round(float(ok1[raw].mean()), 4) if raw.any() else None}


NIGHTS = "count(distinct (r.started_at at time zone 'Asia/Kolkata')::date)"   # a night: the IST date its run started


def read_client(cur, firm, client):
    """Everything one client needs from the database, read before training (so no transaction stays open while it trains)."""
    cur.execute("select m.model, m.threshold98, m.run_id, r.started_at from ml_client_metrics m join ml_runs r on r.id = m.run_id"
                " where m.firm_id = %s and m.client_id = %s and m.status = 'ok' order by m.run_id desc limit 1", (firm, client))
    r = cur.fetchone()
    since = r and r[3]
    prev, thr = (r[0], r[1]) if r else (None, None)   # the last good model (a night rolled back is never it)
    # nights, not rows: a run retried the same night (or run again by hand) counts once
    cur.execute("select %s from ml_client_metrics m join ml_runs r on r.id = m.run_id where m.firm_id = %%s and m.client_id = %%s and m.status = 'rolled_back' and m.run_id > %%s" % NIGHTS,
                (firm, client, r[2] if r else 0))
    streak = cur.fetchone()[0]
    cur.execute("""select %s from ml_client_metrics m join ml_runs r on r.id = m.run_id where m.firm_id = %%s and m.client_id = %%s
                    and exists (select 1 from jsonb_each(coalesce(model -> 'models', '{}')) e where e.key <> 'linear' and e.value ->> 'all_top1' is not null)""" % NIGHTS, (firm, client))
    nights = cur.fetchone()[0]   # nights a challenger was really measured (served from night SERVE_AFTER + 1)
    # where last run's suggestions were used: decided by a person since (shadow mode: never auto-filled)
    cur.execute("""select count(*), count(*) filter (where t.label = p.ledger), count(*) filter (where t.label <> p.ledger),
                          count(*) filter (where p.certainty >= greatest(coalesce(%s, 2), %s)), count(*) filter (where p.certainty >= greatest(coalesce(%s, 2), %s) and t.label = p.ledger)
                     from ml_predictions p join ml_training_rows t on t.firm_id = p.firm_id and t.client_id = p.client_id
                      and t.task = 'bank_ledger' and t.item_ref = p.item_ref and t.decided_at > p.created_at
                    where p.firm_id = %s and p.client_id = %s""", (thr, TARGET, thr, TARGET, firm, client))
    used = dict(zip(["used_lines", "used_accepted", "used_changed", "used_autofill", "used_autofill_right"], cur.fetchone()))
    if FILLED_ON:   # (used_autofill above: >= 98% suggestions a person decided, filled or not) the lines auto-fill really filled
        used["filled"] = read_filled(cur, firm, client)
    cur.execute("select features, label, event, decided_at, item_ref, created_at from ml_training_rows where firm_id = %s and client_id = %s and task = 'bank_ledger'", (firm, client))
    # added since the last good model's run (_new): _learn scores that model's data on tonight's holdout (shortcut: Tally
    # history rows carry no insert time, so they never count as new; a night of new history is compared as before)
    rows = [((dict(r[0] or {}, _new=1) if since and r[5] and r[5] > since else r[0]),) + tuple(r[1:5]) for r in cur.fetchall()]
    if HISTORY:   # the client's own past Tally bank entries (migration 252), the same shape
        cur.execute("select features, label, event, decided_at, item_ref from ml_tally_history_rows(%s, %s)", (firm, client))
        rows += cur.fetchall()
    rows = [r for r in rows if r[1] and not SUSPENSE.search(r[1])]
    cur.execute("select item_ref, features from ml_open_bank_lines(%s, %s)", (firm, client))
    return prev, used, rows, cur.fetchall(), streak, nights


def read_filled(cur, firm, client):
    """the client's bank lines auto-fill filled (mlShow.js fill: source 'model'), all time: still waiting for a person (the
    line's source still 'model', no one's decision; migration 307's ml_bank_filled), and decided by a person, from the
    example its press sent (features ml 'filled', the person's latest decision of the line): kept (the filled ledger) or
    changed (another ledger). filled_by_model = waiting + kept + changed"""
    cur.execute("select waiting from ml_bank_filled(%s, %s)", (firm, client))
    waiting = cur.fetchone()[0]
    cur.execute("""select count(*) filter (where label = suggested), count(*) filter (where label is distinct from suggested) from ml_training_rows
                    where firm_id = %s and client_id = %s and task = 'bank_ledger' and features ->> 'ml' = 'filled' and suggested_by = 'model'""", (firm, client))
    kept, changed = cur.fetchone()
    return {"filled_by_model": waiting + kept + changed, "filled_waiting": waiting, "filled_kept": kept, "filled_changed": changed}


def learn(prev, rows, lines, version, books=(), own=None):
    """One client, from what read_client gave (books: its own live Tally ledgers, for book_match; own: its own money ledgers,
    own_accounts, with rows and lines tagged by tag_own): (metrics, learned items, predictions). Touches no database."""
    global BOOKS, BORN, OWN
    OWN = {l: frozenset(v) for l, v in (own or {}).items()}
    if OWN: tag_pairs([r[0] for r in rows if r[0]] + [l[1] for l in lines if l[1]], OWN)
    ix = books_index(books)
    if ix:   # only ledgers some line (examples, open lines) names become extra classes: memory is lines x classes
        used = {book_match(f, ix) for f in [r[0] or {} for r in rows] + [(l[1] or {}) for l in lines]} - {None}
        ix = {k: [x for x in v if x[1] in used] for k, v in ix.items()}
        ix = {k: v for k, v in ix.items() if v}
    BOOKS, BORN = ix or None, {}
    for r in rows:
        d = str((r[0] or {}).get("date") or "")[:10]
        if d and (r[1] not in BORN or d < BORN[r[1]]): BORN[r[1]] = d
    try:
        return _learn(prev, rows, lines, version)
    except TooLarge as e:
        return {"examples": len(rows), "status": "skipped", "error": str(e)}, [], []


def run_child(fn, args, mb, seconds):
    """fn(*args) in a forked child limited to mb more MB of address space: a MemoryError, a crash or the OOM killer there
    fails this client only. Returns fn's result, with the child's peak memory (MB) as result[0]['peak_mb']."""
    rd, wr = multiprocessing.Pipe(duplex=False)
    def child():
        try:
            try: open("/proc/self/oom_score_adj", "w").write("1000")   # the OOM killer takes this child, never the run
            except OSError: pass
            vm = int(next(l for l in open("/proc/self/status") if l.startswith("VmSize")).split()[1]) * 1024
            resource.setrlimit(resource.RLIMIT_AS, (vm + mb * 2**20, resource.getrlimit(resource.RLIMIT_AS)[1]))
            r = fn(*args)
            r[0]["peak_mb"] = round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024)
            wr.send(("ok", r))
        except BaseException as e:
            wr.send(("err", "%s: %s" % (type(e).__name__, str(e)[:300])))
    p = multiprocessing.get_context("fork").Process(target=child, daemon=True)
    p.start(); wr.close()
    try:
        got = rd.recv() if rd.poll(seconds) else ("err", "TimeBox: ran past its time box")
    except EOFError:
        p.join(5)
        got = ("err", "child died (exit %s%s)" % (p.exitcode, ": killed, out of memory?" if p.exitcode == -signal.SIGKILL else ""))
    finally:
        if p.is_alive(): p.kill()
        p.join(); rd.close()
    if got[0] != "ok":   # (onnxruntime says std::bad_alloc where Python says MemoryError)
        raise MemoryError(got[1]) if got[1].startswith("MemoryError") or "bad_alloc" in got[1] else RuntimeError(got[1])
    return got[1]


def bydate(rows):
    return sorted(rows, key=lambda r: (str((r[0] or {}).get("date") or "")[:10] or r[3].date().isoformat(), r[3]))


def rollback_why(prev, m, streak=0, at98=True):
    """_rollback_why, but a drop measured on fewer than ROLLBACK_MIN holdout lines - tonight's (m['holdout']) or the last
    good model's (prev['holdout'], stored since 1-Jan-2027; missing in older records: unknown, judged on tonight's alone)
    - is no rollback: it is noted in m['too_few'] ("too few to judge") and None returned"""
    why, n, pn = _rollback_why(prev, m, streak, at98), m.get("holdout"), (prev or {}).get("holdout")
    if why and n is not None and n < ROLLBACK_MIN:
        m["too_few"] = "too few to judge (%d holdout lines, under %d): %s" % (n, ROLLBACK_MIN, why)
        return None
    if why and pn is not None and pn < ROLLBACK_MIN:
        m["too_few"] = "too few to judge (last good model on %d holdout lines, under %d): %s" % (pn, ROLLBACK_MIN, why)
        return None
    return why


def _rollback_why(prev, m, streak=0, at98=True):
    """why tonight's model must not replace the last good one (prev: that one's model json), else None: its holdout top-1
    more than 3 points lower, or (at98) its >= 98% bucket under 98% right where the last good one's was >= 98%. Never a
    ROLLBACK_MAX-th night in a row (streak: nights rolled back since the last good one): then tonight's is kept, unless
    hold_why says the last good one must stay."""
    if not prev: return None
    at98 = at98 and gated(prev, m)
    if streak >= ROLLBACK_MAX:
        h = hold_why(prev, m) if at98 else None
        return h and "kept past the %d-night limit (%d nights held): %s" % (ROLLBACK_MAX, streak + 1, h)
    why = []
    if prev.get("all_top1") is not None and m.get("all_top1") is not None and m["all_top1"] < prev["all_top1"] - ROLLBACK_TOP1 - 1e-9:
        why.append("top-1 fell from %.1f%% to %.1f%%" % (prev["all_top1"] * 100, m["all_top1"] * 100))
    pa, na = ((prev.get("at98") or {}).get("accuracy"), (m.get("at98") or {}).get("accuracy")) if at98 else (None, None)
    if pa is not None and na is not None and pa >= TARGET and na < TARGET:
        why.append("accuracy at 98%% fell from %.1f%% to %.1f%%" % (pa * 100, na * 100))
    return "; ".join(why) or None


def shows(m):
    """the app shows this client's suggestions (mlShow.js barOk or proven, on the numbers it reads): holdout top-1 >= BAR, or
    its >= 98% bucket >= 98% right on MIN98+ lines with a threshold98 in (0, 1]"""
    t, a = m.get("threshold98"), (m.get("model") or {}).get("at98") or {}
    return (m.get("all_top1") or 0) >= BAR or (t is not None and 0 < t <= 1 and (a.get("accuracy") or 0) >= TARGET and (a.get("n") or 0) >= MIN98)


def gated(prev, m):
    """both >= 98% buckets measured with the conformal gate, or both without (a last good model from before 1-Jan-2027
    had none: its bucket is not compared, so it never holds back the gated model)"""
    return ("conformal" in (prev.get("at98") or {})) == ("conformal" in (m.get("at98") or {}))


def hold_why(prev, m):
    """why a last good model whose >= 98% bucket was proven (>= 98% right on 20 lines or more, as the app's proven()) is never
    replaced by tonight's, however many nights: tonight's top-1 more than HOLD_TOP1 lower, or its >= 98% bucket lost (under
    98% right, or no line at 98%)"""
    pa = (prev.get("at98") or {}).get("accuracy")
    if pa is None or pa < TARGET or (prev.get("at98") or {}).get("n", 0) < 20 or not gated(prev, m): return None
    why, na = [], (m.get("at98") or {}).get("accuracy")
    if prev.get("all_top1") is not None and m.get("all_top1") is not None and m["all_top1"] < prev["all_top1"] - HOLD_TOP1 - 1e-9:
        why.append("top-1 fell from %.1f%% to %.1f%%" % (prev["all_top1"] * 100, m["all_top1"] * 100))
    if na is None or na < TARGET:
        why.append("the >= 98%% bucket (%.1f%% right) lost: %s" % (pa * 100, "none tonight" if na is None else "%.1f%% right" % (na * 100)))
    return "; ".join(why) or None


def _learn(prev, rows, lines, version):
    rows = bydate(rows)
    m, t0 = {"examples": len(rows)}, time.time()
    rows = rows[-MAX_LINES:]   # the most recent, in date order: keeps a very large client inside its time box
    F, y = [r[0] or {} for r in rows], [r[1] for r in rows]
    if len(rows) < MIN_EXAMPLES or len(set(y)) < 2:
        return dict(m, status="skipped", error="too few examples (%d)" % len(rows) if len(rows) < MIN_EXAMPLES else "one ledger only"), [], []
    cut = int(len(rows) * 0.8)
    big = len(rows) > SHADOW_MAX_LINES
    if big: m["shadow"] = "skipped: %d lines, over %d (the A/B and the challengers; the linear model alone)" % (len(rows), SHADOW_MAX_LINES)
    if len(set(y[:cut])) >= 2:
        global CLEAN, WEIGHT
        if AB and not big:   # the same holdout without the cleaned counterparty (the model before 20-Dec-2026): the gain on real lines
            t0, CLEAN = time.time(), False
            try: o = evaluate(F, y, cut)
            finally: CLEAN = True
            ab_old = {"all_top1": o["all_top1"], "all_top3": o["all_top3"], "at98": o["at98"], "seconds": round(time.time() - t0, 1)}
            del o
        t0 = time.time()
        m.update(evaluate(F, y, cut))
        if AB and not big: m["ab"] = {"old": ab_old, "new": {"all_top1": m["all_top1"], "all_top3": m["all_top3"], "at98": m["at98"], "seconds": round(time.time() - t0, 1)}}
        if AB and not big and WEIGHT and any(f.get("_w", 1) != 1 for f in F[:cut]):   # the same holdout without the known-match weights
            WEIGHT = False
            try: o = evaluate(F, y, cut)
            finally: WEIGHT = True
            m["ab_weight"] = {"off": {"all_top1": o["all_top1"], "at98": o["at98"]}, "on": {"all_top1": m["all_top1"], "at98": m["at98"]}}
            del o
        new = sum(1 for f in F if f.get("_new"))
        if prev and new and not big:   # the last good model's data on tonight's holdout: what rollback and drift compare with
            keep = [i for i in range(cut) if not F[i].get("_new")]
            if len(keep) == cut:   # every new line in the holdout: the same training lines, tonight is its own baseline
                m["same_holdout"] = {"new": new, "same_training": True, "all_top1": m["all_top1"], "all_top3": m["all_top3"], "at98": m["at98"]}
            elif len({y[i] for i in keep}) >= 2:   # one fit, its >= 98% bucket by tonight's windows' calibrator (one evaluate costs 3)
                w, p, Z, ok1, ok3 = scored([F[i] for i in keep] + F[cut:], [y[i] for i in keep] + y[cut:], 0, len(keep), len(keep) + len(F) - cut)
                cal = m.get("cal_h")
                m["same_holdout"] = {"new": new, "all_top1": float(ok1.mean()), "all_top3": float(ok3.mean()),
                                     "at98": dict(at98(gate(cal.predict(Z) if cal is not None else np.minimum(p, TARGET - 0.001), w.top3s[1], m.get("conf_h")), p, ok1, cal),
                                                  conformal={"alpha": ALPHA, "t": m.get("conf_h")})}
                del w
    else:
        m["error"] = "not evaluated: one ledger only in the first 80% by date"
    m["status"] = "ok"
    cal, wins, twins, _, pc = m.pop("cal", None), m.pop("wins", None), m.pop("twins", None), m.pop("cal_h", None), m.pop("pc", None)
    conf_t, conf_n, _ = m.pop("conf_t", None), m.pop("conf_n", 0), m.pop("conf_h", None)
    # for the blend (learn_meaning): the linear model's raw top 3 on the window before the holdout and on the holdout, and
    # the holdout's calibrated certainty (its >= 98% lines are kept as they are)
    lin = {"w2": next(((t, p) for a, b, t, p in (wins or []) if a == int(cut * 0.8) and b == cut), None),
           "ho": (wins[-1][2], wins[-1][3], pc) if wins and pc is not None else None, "open": []}
    models = {"linear": {"all_top1": m.get("all_top1"), "all_top3": m.get("all_top3"), "at98": m.get("at98"), "seconds": round(time.time() - t0, 1) if wins else None}}
    tr = None
    if MODELS_ON and wins and not big:   # shadow: the boosted trees, measured on the same holdout
        t1 = time.time()
        try:
            tr, models["trees"] = trees_eval(F, y, twins)
        except MemoryError:
            models["trees"] = {"status": "shadow_skipped: memory"}
        models["trees"]["seconds"] = round(time.time() - t1, 1)
    del wins, twins
    pats = patterns(F, y, [r[2] for r in rows])
    old = (prev or {}).get("patterns") or {}
    learned = list(diff(old, pats)) if prev else [("new", k, l, None, s, n) for k, (l, n, s) in pats.items()]
    # drift: accuracy fell, many more new parties, or many patterns corrected at once ("practice changed?")
    why, unseen, ref = [], (1 - m["repeat_n"] / m["holdout"]) if m.get("holdout") else None, m.get("same_holdout") or prev
    if ref and ref.get("same_training"): ref = prev   # tonight compared with itself says nothing: drift reads the stored number then
    if prev and ref.get("all_top1") is not None and m.get("all_top1") is not None and m["all_top1"] < ref["all_top1"] - 0.05:
        why.append("accuracy fell from %.0f%% to %.0f%%" % (ref["all_top1"] * 100, m["all_top1"] * 100))
    if prev and prev.get("unseen") is not None and unseen is not None and unseen > prev["unseen"] + 0.15:
        why.append("new parties rose from %.0f%% to %.0f%% of lines" % (prev["unseen"] * 100, unseen * 100))
    if old and sum(1 for x in learned if x[0] == "corrected") > 0.1 * len(old):
        why.append("many patterns corrected at once: practice changed?")
    m.update(drift=bool(why), drift_why="; ".join(why) or None)
    # the final model learns from all of the client's lines and scores its open ones
    mdl, open_line = Model().fit(F, y), True
    mdl.cal, mdl.conf_t = cal, conf_t
    if m.get("at98"): m["at98"]["conformal"].update(served_t=conf_t, served_n=conf_n)
    mdl.allow = frozenset(RULES) - set(m.get("rules_off") or ())
    mdl.rule_p = {n: (r + 1) / (a + 2) for n, (a, r, _) in (m.get("rules") or {}).items()}
    if not lines:   # no open line found: score the recent examples' lines, so the run still shows what it would say
        lines, open_line = [(r[4], r[0] or {}) for r in rows[-200:]], False
    preds, tpreds = [], []
    cls = np.array(mdl.classes)
    H = Hist(F, y) if tr else None
    for i in range(0, len(lines), CHUNK):
        G = [l[1] or {} for l in lines[i:i + CHUNK]]
        P, Z = mdl.score(G)
        o = np.argsort(-P, axis=1)[:, :3]
        lin["open"] += [(cls[a], b) for a, b in zip(o, np.take_along_axis(P, o, axis=1))]   # raw, before calibration
        if tr: tin = (lambda ob, vb: (cls[ob], vb))(*mdl.top3(P, before=True))   # the trees' candidates: before the transfer rule
        for (ref, _), p in zip(lines[i:i + CHUNK], mdl.proba(G, (P, Z))):
            o = [j for j in np.argsort(-p) if cls[j] != OTHER][:3]
            preds.append((ref, str(cls[o[0]]), float(p[o[0]]), [{"ledger": str(cls[j]), "p": round(float(p[j]), 4)} for j in o], open_line))
        if tr:
            tpreds += [(ref,) + x + (open_line,) for (ref, _), x in zip(lines[i:i + CHUNK], tr.predict(G, tin[0], tin[1], H))]
    m.update(predictions=len(preds), model={"version": version, "patterns": pats, "ledgers": len(mdl.classes), "unseen": unseen,
                                            "all_top1": m.get("all_top1"), "open_lines": open_line,
                                            "at98": m.get("at98"), "ab": m.get("ab"), "ab_weight": m.get("ab_weight"), "shadow": m.get("shadow"),
                                            "same_holdout": m.get("same_holdout"), "rules": m.get("rules"), "rules_off": m.get("rules_off")})
    lin["open"] = [(a, b, p[2]) for (a, b), p in zip(lin["open"], preds)]   # with the served certainty: >= 98% lines are kept
    m["models"], m["_tpreds"], m["_lin"] = models, tpreds, lin
    return m, learned, preds


# ---------- phase 3 (20-Dec-2026, "Ok"): bad labels out, near-duplicate ledger names merged, known matches weigh more ----------
BAD_LABEL = re.compile(SUSPENSE.pattern + r"|\bmisc\b|miscellan|unclassified|unidentified|to be identified|sundry expenses? *\(?unclear", re.I)
LEDGER_TASKS = ("purchase_ledger", "sales_ledger", "card_ledger")   # tasks whose label is a ledger: clean_labels applies
KNOWN_W = 2.0              # (x2: x3 measured slightly worse on made-up data) an example whose ledger a bill / invoice / TDS link or Tally's own read-back makes certain
WEIGHT = True              # off: the known-match weights are not used (the A/B, model->'ab_weight')


def lkey(name):
    return re.sub(r"[^a-z0-9]", "", str(name or "").lower())


def clean_labels(rows, ledgers=(), parking=(), links=None):
    """a client's examples made fit to learn from: (rows, stats). Dropped: a label that is parking, not an answer
    (BAD_LABEL's names: suspense, misc, miscellaneous, unclassified, to be identified ...; or a ledger under Suspense A/c in
    its Tally books: parking), and an older decision on the same item (only the latest, so a correction wins). Merged: a
    label spelt differently from a ledger in its Tally books only in case, spaces or punctuation becomes that ledger (never
    a letter or a digit apart: Sales 28% / Sales 18%, Input SGST / Input CGST, Sohan Lal / Mohan Lal stay apart); a ledger
    is never invented (with no books, such spellings merge into the one used most). Weighted: an example whose item
    the bank line links to a bill, an invoice or a TDS payment, or that Tally's read-back confirmed, with that ledger
    (links: {item_ref: (ledger, kind)}), gets KNOWN_W."""
    st = {"dropped_bad": 0, "dropped_older": 0, "merged": 0, "weighted": 0}
    rows = [(r[0] if r[0] is not None else {},) + tuple(r[1:]) for r in rows]
    last = {}
    for r in rows:
        k = r[4]
        if k is None or k not in last or (r[3], str(r[0] and r[0].get("date"))) >= (last[k][3], str(last[k][0] and last[k][0].get("date"))): last[k] = r
    st["dropped_older"] = len(rows) - len(last)
    rows = list(last.values()) if all(r[4] is not None for r in rows) else rows
    park = {lkey(x) for x in parking}
    led = {}
    for l in ledgers: led.setdefault(lkey(l), l)
    if not led:   # no books: spellings of one key merge into the one used most
        n = Counter(r[1] for r in rows)
        for l, _ in n.most_common(): led.setdefault(lkey(l), l)
    out = []
    for r in rows:
        l = r[1]
        if not l or BAD_LABEL.search(l) or lkey(l) in park:
            st["dropped_bad"] += 1; continue
        k = lkey(l)
        to = led.get(k)
        if to and to != l: st["merged"] += 1; r = (r[0], to) + tuple(r[2:])
        x = links and links.get(r[4])
        if x and lkey(x[0]) == lkey(r[1]):
            r[0]["_w"] = KNOWN_W; st["weighted"] += 1
            st[x[1]] = st.get(x[1], 0) + 1
        out.append(r)
    return out, st


def read_links(cur, firm, client):
    cur.execute("select item_ref, ledger, link from ml_bank_line_links(%s, %s)", (firm, client))
    return {r[0]: (r[1], r[2]) for r in cur.fetchall()}


# ---------- phase 2 (20-Dec-2026, "Ok build it.."): two challengers in shadow, and which model a client is served ----------
# every GST slab a line may be before tax (%): the built-in list, used as is when tax_rates is unreachable; else a slab
# counts only on a day tax_rates has a rule at that rate in force (Law.slabs)
GST = (0.25, 1.5, 3, 5, 12, 18, 28, 40)
NCOL = 3 + len(GST) + 4    # tfeatures' column of how often the counterparty was seen (log)
CHANNELS = ("", "upi", "neft", "rtgs", "imps", "ach", "card", "cash", "cheque", "interest", "charges", "transfer")
MODELS_ON = True           # measure the trees and the meaning model every night (shadow)
SHADOW_MAX_LINES = 15000   # a client with more lines: no A/B, no challengers tonight (the linear model alone keeps it inside its time box)
SERVE_AFTER = 7            # nights of shadow numbers a client needs before a challenger may be served (from night 8)
BLEND_WS, BLEND_TOP1 = (0.25, 0.5, 0.75), 0.02   # the blend's meaning weights tried (on the window before the holdout); served 2+ points better
SWITCH_TOP1, SWITCH_MIN = 0.05, 50   # on_top1: the meaning model served 5+ points better on 50+ holdout lines (below 50, 5 points is 2 lines: chance)


def ckey(f):
    """the line's counterparty for the trees' history: the cleaned token, else the party key; with its direction"""
    c = clean(f.get("narr"))[1] or pkey(f)
    return c + "|" + (f.get("dir") or "in") if c else ""


class Hist:
    """what a client's lines so far say about each counterparty: [times, last ledger, last date, {ledger: times}]"""
    def __init__(self, F, y):
        self.d = {}
        for f, l in zip(F, y):
            k = ckey(f)
            if k:
                e = self.d.setdefault(k, [0, None, None, Counter()])
                e[0] += 1; e[1] = l; e[2] = str(f.get("date") or "")[:10] or None; e[3][l] += 1


def day(s):
    try: return datetime.date.fromisoformat(str(s or "")[:10])
    except ValueError: return None


def tfeatures(F, tops, ps, H):
    """one row per line and candidate ledger (the linear model's top 3): the line's amount (log, round 100 / 1000, a whole
    number before GST at a slab in force that day (GST, Law.slabs)), money in, day of month, weekday, channel, how often and how long ago its
    counterparty was seen; the candidate's rank and share, its gap to the first, and whether it is the counterparty's
    last ledger and its share of the counterparty's lines"""
    X = []
    for f, cs, pp in zip(F, tops, ps):
        amt, d = abs(float(f.get("amt") or 0)), day(f.get("date"))
        e = H.d.get(ckey(f))
        n, last = (e[0], day(e[2])) if e else (0, None)
        sl = LAW.slabs(d)
        base = [math.log10(amt + 1), amt > 0 and amt % 100 == 0, amt > 0 and amt % 1000 == 0] + [amt > 0 and r in sl and abs(amt / (1 + r / 100) - round(amt / (1 + r / 100))) < 0.006 for r in GST] + \
               [f.get("dir") == "in", d.day if d else -1, d.weekday() if d else -1, CHANNELS.index(clean(f.get("narr"))[0]), math.log1p(n), (d - last).days if d and last else -1]
        for k, (c, p) in enumerate(zip(cs, pp)):
            X.append(base + [k, p, pp[0] - p, bool(e) and e[1] == c, e[3][c] / n if e else 0])
    return np.array(X, dtype=float)


class Trees:
    """boosted trees (sklearn's HistGradientBoostingClassifier, no new package) re-ranking the linear model's top 3 with
    the line's tabular features (tfeatures): is this candidate the ledger? Certainty: the chosen candidate's score; >= 98%
    only behind the same gate as the linear model's (its counterparty booked 3+ times, >= 90% to it) and at or above t,
    fitted on lines it never trained on with the same Clopper-Pearson rule."""
    t = np.inf

    def fit(self, X, ok):
        from sklearn.ensemble import HistGradientBoostingClassifier
        with threadpool_limits(1):   # each OpenMP thread's malloc arena is address space the child's RLIMIT_AS counts
            self.hgb = HistGradientBoostingClassifier(max_iter=100, learning_rate=0.1, max_leaf_nodes=15, min_samples_leaf=10, random_state=0).fit(X, ok)
        return self

    def rank(self, X, k):
        """(order of the candidates per line, best first; the best one's score; the gate)"""
        with threadpool_limits(1):
            s = self.hgb.predict_proba(X)[:, 1].reshape(-1, k)
        g = X[:, -1].reshape(-1, k); n = np.expm1(X[:, NCOL].reshape(-1, k))
        o = np.argsort(-s, axis=1)
        b = o[:, 0]; r = np.arange(len(s))
        return o, s[r, b], (g[r, b] >= 0.9) & (n[r, b] >= 3)

    def predict(self, F, tops, ps, H):
        """[(ledger, certainty, top3)] for lines scored by the linear model (tops, ps: its top 3)"""
        k = tops.shape[1]
        o, s, gate = self.rank(tfeatures(F, tops, ps, H), k)
        out = []
        for c, oo, sc, g in zip(tops, o, s, gate):
            p = max(sc, TARGET) if g and sc >= self.t else min(sc, TARGET - 0.001)
            out.append((str(c[oo[0]]), float(p), [{"ledger": str(c[j]), "p": round(float(p) if i == 0 else 0.0, 4)} for i, j in enumerate(oo) if c[j] != OTHER]))
        return out


def trees_eval(F, y, wins):
    """the trees on evaluate's windows: trained on the first window (its candidates scored by a linear model that never saw
    it), t fitted on the second, measured on the holdout (the last 20%, the linear model's own); then refitted on the
    second window and the holdout for serving. (Trees or None, metrics)"""
    if len(wins) < 3: return None, {"status": "not evaluated: too few lines before the holdout"}
    X, oks, ks = [], [], [w[2].shape[1] for w in wins]
    for a, b, top, tp in wins:
        X.append(tfeatures(F[a:b], top, tp, Hist(F[:a], y[:a])))
        oks.append((top == np.array(y[a:b])[:, None]).ravel())
    if oks[0].all() or not oks[0].any(): return None, {"status": "not evaluated: the first window is all right or all wrong"}
    tr = Trees().fit(X[0], oks[0])
    o, s, g = tr.rank(X[1], ks[1])
    tr.t = cp_threshold(s, oks[1].reshape(-1, ks[1])[np.arange(len(o)), o[:, 0]], g)
    o, s, g = tr.rank(X[2], ks[2])
    okh = oks[2].reshape(-1, ks[2])
    r = np.arange(len(o))
    ok1, ok3 = okh[r, o[:, 0]], okh.any(axis=1)
    at = g & (s >= tr.t)
    met = {"status": "ok", "holdout": int(len(ok1)), "all_top1": float(ok1.mean()), "all_top3": float(ok3.mean()),
           "at98": {"n": int(at.sum()), "coverage": round(float(at.mean()), 4), "accuracy": round(float(ok1[at].mean()), 4) if at.any() else None}}
    t = tr.t
    Xs, os_ = np.vstack(X[1:]), np.concatenate(oks[1:])
    tr = Trees().fit(Xs, os_) if 0 < os_.sum() < len(os_) else tr
    tr.t = t
    return tr, met


# the meaning model: an open-source multilingual sentence-embedding model (paraphrase-multilingual-MiniLM-L12-v2,
# quantised ONNX, run here on the CPU: no outside API, nothing leaves this server), neighbours by meaning
EMB_DIR = os.environ.get("FINCOM_ML_EMB") or "/opt/fincom-ml/model/minilm"     # model.onnx + tokenizer.json (install.sh)
STATE_DIR = os.environ.get("FINCOM_ML_STATE") or "/var/lib/fincom-ml"            # the embeddings cache (systemd StateDirectory)
KNN = 10


def mtext(f):
    """the cleaned narration the meaning model reads: the channel, the counterparty and the words left (no numbers)"""
    ch, cp = clean(f.get("narr"))
    return " ".join(x for x in (ch, parse(f.get("narr"))[1].replace("#", " ").strip(), cp) if x)[:200]


class Embedder:
    def __init__(self, d=None):
        import onnxruntime as ort
        from tokenizers import Tokenizer
        d = d or EMB_DIR
        so = ort.SessionOptions(); so.intra_op_num_threads = 2; so.inter_op_num_threads = 1; so.enable_cpu_mem_arena = False
        self.s = ort.InferenceSession(os.path.join(d, "model.onnx"), so, providers=["CPUExecutionProvider"])
        self.names = {i.name for i in self.s.get_inputs()}
        self.tok = Tokenizer.from_file(os.path.join(d, "tokenizer.json"))
        self.tok.enable_truncation(48); self.tok.enable_padding()

    def __call__(self, texts):
        out = []
        for i in range(0, len(texts), 64):
            e = self.tok.encode_batch(texts[i:i + 64])
            ids, am = np.array([x.ids for x in e], dtype=np.int64), np.array([x.attention_mask for x in e], dtype=np.int64)
            feed = {"input_ids": ids, "attention_mask": am}
            if "token_type_ids" in self.names: feed["token_type_ids"] = np.zeros_like(ids)
            h = self.s.run(None, feed)[0]
            v = (h * am[..., None]).sum(1) / np.maximum(am.sum(1, keepdims=True), 1)
            out.append((v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)).astype(np.float32))
        return np.vstack(out) if out else np.zeros((0, 384), np.float32)


def embed_all(texts, key, emb=None):
    """each distinct text embedded once; with a cache file per client (STATE_DIR, by the text's hash) only new texts are"""
    uniq = sorted(set(texts))
    hs = [hashlib.sha1(t.encode()).hexdigest()[:20] for t in uniq]
    path = os.path.join(STATE_DIR, "emb-%s.npz" % hashlib.sha1(key.encode()).hexdigest()[:20]) if key else None
    have = {}
    if path and os.path.exists(path):
        try:
            z = np.load(path)
            have = dict(zip(z["h"].tolist(), z["v"]))
        except Exception: have = {}
    new = [i for i, h in enumerate(hs) if h not in have]
    if new:
        emb = emb or Embedder()
        for i, v in zip(new, emb([uniq[i] for i in new])): have[hs[i]] = v.astype(np.float16)
        if path:
            try:
                keep = set(hs)   # shortcut: the cache keeps only tonight's texts (a client's lines are read whole each night)
                np.savez(path + ".tmp.npz", h=np.array([h for h in have if h in keep]), v=np.array([have[h] for h in have if h in keep]))
                os.replace(path + ".tmp.npz", path)
            except OSError: pass
    at = {t: have[h] for t, h in zip(uniq, hs)}
    return np.array([at[t] for t in texts], dtype=np.float32).reshape(len(texts), -1), len(new)


def knn(E, y, dirs, Q, qdirs):
    """per query: (classes in order of their vote, their shares, the gate: 3+ neighbours at >= 0.9 similarity, >= 90%
    of the vote to the first). Votes weighted by similarity (sharp), neighbours of the same direction only."""
    y, out = np.array(y, dtype=object), []
    for i in range(0, len(Q), 1000):
        S = Q[i:i + 1000] @ E.T
        S[np.array(qdirs[i:i + 1000])[:, None] != np.array(dirs)[None, :]] = -2
        k = min(KNN, S.shape[1])
        nb = np.argpartition(-S, k - 1, axis=1)[:, :k]
        for row, js in zip(S, nb):
            sims = row[js]; ok = sims > -2
            w = np.exp((sims[ok] - 1) * 20)
            v = Counter()
            for l, x in zip(y[js[ok]], w): v[l] += x
            tot = sum(v.values()) or 1
            ranked = v.most_common(3)
            first = ranked[0][0] if ranked else None
            gate = bool(ranked) and ranked[0][1] / tot >= 0.9 and int(((sims >= 0.9) & ok & (y[js] == first)).sum()) >= 3
            out.append(([l for l, _ in ranked], [x / tot for _, x in ranked], gate))
    return out


def blend_pick(ltop, lp, mlab, msh, a):
    """the blend of one line: (1 - a) x the linear model's raw share + a x the meaning model's vote, over their top 3s
    (OTHER never an answer): (ledger, score, [(ledger, score)] best 3); nothing to say: (None, 0, [])"""
    s = {}
    for l, x in zip(ltop, lp):
        if l != OTHER: s[l] = s.get(l, 0) + (1 - a) * float(x)
    for l, x in zip(mlab, msh): s[l] = s.get(l, 0) + a * float(x)
    r = sorted(s.items(), key=lambda kv: -kv[1])[:3]
    return (r[0][0], r[0][1], r) if r else (None, 0.0, [])


def blend_eval(lin, y, c2, cut, w2, ho):
    """the blend on the meaning model's windows: its weight chosen on 64-80% (w2: neighbours from before 64%; the linear
    model's top 3 by one trained before 64%), measured on the holdout, where a line the linear model put at >= 98% keeps
    its answer (so the >= 98% bucket is the linear one's, line for line): (metrics with 'weight', or None)"""
    if not lin or lin.get("w2") is None or lin.get("ho") is None or len(lin["w2"][0]) != cut - c2 or len(lin["ho"][0]) != len(y) - cut: return None
    hit = lambda a, T, Q, V, Y: sum(blend_pick(t, q, v[0], v[1], a)[0] == l for t, q, v, l in zip(T, Q, V, Y))
    a = max(BLEND_WS, key=lambda a: (hit(a, lin["w2"][0], lin["w2"][1], w2, y[c2:cut]), -a))
    ht, hp, pc = lin["ho"]
    picks = [(t[0], [t[0]]) if c >= TARGET else (lambda b: (b[0], [x for x, _ in b[2]]))(blend_pick(t, q, v[0], v[1], a)) for t, q, v, c in zip(ht, hp, ho, pc)]
    ok1 = np.array([p[0] == l for p, l in zip(picks, y[cut:])]); ok3 = np.array([l in p[1] or (c >= TARGET and l in t) for p, l, t, c in zip(picks, y[cut:], ht, pc)])
    at = np.asarray(pc) >= TARGET
    return {"status": "ok", "weight": a, "holdout": len(ok1), "all_top1": float(ok1.mean()), "all_top3": float(ok3.mean()),
            "at98": {"n": int(at.sum()), "coverage": round(float(at.mean()), 4), "accuracy": round(float(ok1[at].mean()), 4) if at.any() else None}}


def learn_meaning(rows, lines, key, emb_dir=None, lin=None):
    """the meaning model, shadow, in its own child process: (metrics, predictions). The same holdout as the linear model's
    (the last 20% by date), t fitted on 64-80% with neighbours from before 64%; model files missing: skipped. With lin (the
    linear model's raw top 3s, _learn), the blend too: metrics['blend'] (blend_eval) and metrics['_bpreds'], one per line
    as the linear model's suggestions (None: a line the linear model has at >= 98%, kept as it is; else capped at 97.9%)."""
    t0 = time.time()
    if not os.path.exists(os.path.join(emb_dir or EMB_DIR, "model.onnx")):
        return {"status": "shadow_skipped: no model files (paste install.sh again)"}, []
    rows = bydate(rows)[-MAX_LINES:]
    F, y = [r[0] or {} for r in rows], [r[1] for r in rows]
    if len(rows) < MIN_EXAMPLES or len(set(y)) < 2: return {"status": "skipped: too few examples"}, []
    open_line = True
    if not lines: lines, open_line = [(r[4], r[0] or {}) for r in rows[-200:]], False
    emb = Embedder(emb_dir)
    E, n_new = embed_all([mtext(f) for f in F], key, emb)
    Q, _ = embed_all([mtext(l[1] or {}) for l in lines], None, emb)
    dirs = [f.get("dir") or "in" for f in F]
    cut = int(len(rows) * 0.8); c2 = int(cut * 0.8)
    m = {"status": "ok", "embedded": n_new}
    if c2 >= 10 and cut - c2 >= 10:
        cal = knn(E[:c2], y[:c2], dirs[:c2], E[c2:cut], dirs[c2:cut])
        s = np.array([x[1][0] if x[1] else 0 for x in cal]); okc = np.array([bool(x[0]) and x[0][0] == l for x, l in zip(cal, y[c2:cut])])
        t = cp_threshold(s, okc, np.array([x[2] for x in cal]))
        ho = knn(E[:cut], y[:cut], dirs[:cut], E[cut:], dirs[cut:])
        ok1 = np.array([bool(x[0]) and x[0][0] == l for x, l in zip(ho, y[cut:])]); ok3 = np.array([l in x[0] for x, l in zip(ho, y[cut:])])
        at = np.array([x[2] and bool(x[1]) and x[1][0] >= t for x in ho])
        m.update(holdout=len(ho), all_top1=float(ok1.mean()), all_top3=float(ok3.mean()),
                 at98={"n": int(at.sum()), "coverage": round(float(at.mean()), 4), "accuracy": round(float(ok1[at].mean()), 4) if at.any() else None})
        bl = blend_eval(lin, y, c2, cut, [x[:2] for x in cal], [x[:2] for x in ho])
        if bl: m["blend"] = bl
    else:
        t = np.inf
    preds, mo = [], knn(E, y, dirs, Q, [(l[1] or {}).get("dir") or "in" for l in lines])
    if m.get("blend") and len(lin.get("open") or ()) == len(lines):
        bp = []
        for (ref, _), (lt, lp, c), (cs, ss, _) in zip(lines, lin["open"], mo):
            if c >= TARGET: bp.append(None); continue
            _, _, r = blend_pick(lt, lp, cs, ss, m["blend"]["weight"])
            bp.append((ref, str(r[0][0]), min(float(r[0][1]), TASK_CAP), [{"ledger": str(l), "p": round(min(float(x), TASK_CAP), 4)} for l, x in r], open_line) if r else None)
        m["_bpreds"] = bp
    for (ref, _), (cs, ss, g) in zip(lines, mo):
        if not cs: continue
        p = max(ss[0], TARGET) if g and ss[0] >= t else min(ss[0], TARGET - 0.001)
        preds.append((ref, str(cs[0]), float(p), [{"ledger": str(c), "p": round(float(p) if i == 0 else min(x, TARGET - 0.001), 4)} for i, (c, x) in enumerate(zip(cs, ss))], open_line))
    m["seconds"] = round(time.time() - t0, 1)
    return m, preds


def choose(models, nights, prev=None):
    """the model a client is served: the linear one for its first SERVE_AFTER nights of shadow numbers; then the one whose
    >= 98% bucket is >= 98% right and covers the most lines (a tie: top-1), and only if it beats the linear one on BOTH
    top-1 and accuracy at 98%; else of the meaning one where on_top1 allows it and the blend where blend_ok does, the
    higher top-1; else the linear one"""
    if nights < SERVE_AFTER: return "linear"
    lin = models.get("linear") or {}
    acc = lambda x: (x.get("at98") or {}).get("accuracy")
    best = None
    for name in ("trees", "meaning"):
        x = models.get(name) or {}
        if x.get("status", "ok") != "ok" or x.get("all_top1") is None or acc(x) is None or acc(x) < TARGET: continue
        if not (x["all_top1"] > (lin.get("all_top1") or 0) and acc(x) > (acc(lin) or 0)): continue
        k = ((x["at98"].get("coverage") or 0), x["all_top1"])
        if best is None or k > best[0]: best = (k, name)
    if best: return best[1]
    alt = [(models["meaning"]["all_top1"], "meaning")] if on_top1(models, prev) == "meaning" else []
    if blend_ok(models, prev): alt.append((models["blend"]["all_top1"], "blend"))
    return max(alt)[1] if alt else "linear"


def blend_ok(models, prev):
    """the blend may be served: BLEND_TOP1 or more better than the linear model on the same holdout of SWITCH_MIN+ lines (once
    served, kept while it is still better). Its >= 98% bucket is the linear one's, line for line (blend_eval), so a client's
    bucket and auto-fill stay as they are; its other suggestions are capped at 97.9%"""
    lin, x, last = models.get("linear") or {}, models.get("blend") or {}, (prev or {}).get("served") or prev or {}
    if x.get("status") != "ok" or x.get("all_top1") is None or lin.get("all_top1") is None: return False
    if (x.get("holdout") or 0) < SWITCH_MIN or x.get("holdout") != lin.get("holdout"): return False
    return x["all_top1"] - lin["all_top1"] >= (1e-9 if last.get("name") == "blend" else BLEND_TOP1 - 1e-9)


def on_top1(models, prev):
    """the meaning model served on top-1 alone (the owner, 29-Dec-2026): SWITCH_TOP1 or more better than the linear one on
    the same holdout of SWITCH_MIN+ lines (once served, kept while it still beats it: no flip-flop into a rollback), and
    never where the linear one tonight or the last good served model has a line at >= 98% (a served challenger is capped
    at 97.9%, so a client's >= 98% bucket and auto-fill are never touched); else the linear one"""
    lin, x, last = models.get("linear") or {}, models.get("meaning") or {}, (prev or {}).get("served") or prev or {}
    has98 = lambda a: ((a.get("at98") or {}).get("n") or 0) > 0 or ((a.get("at98") or {}).get("coverage") or 0) > 0
    if x.get("status", "ok") != "ok" or x.get("all_top1") is None or lin.get("all_top1") is None: return "linear"
    if (x.get("holdout") or 0) < SWITCH_MIN or x.get("holdout") != lin.get("holdout") or has98(lin) or (has98(last) and last.get("name", "linear") == "linear"): return "linear"   # a served challenger was capped: its own at98 never live
    need = 1e-9 if last.get("name") == "meaning" else SWITCH_TOP1 - 1e-9
    return "meaning" if x["all_top1"] - lin["all_top1"] >= need else "linear"


def finish(prev, streak, nights, m, learned, preds, tpreds=(), mm=None, mpreds=()):
    """the night's decision for one client, after its models ran: which is served (choose), its suggestions, and the
    rollback (rollback_why, on the served model's numbers against the last good night's served ones): rolled back, nothing
    is written over the last good suggestions. Returns (metrics, learned, predictions)."""
    if m.get("status") != "ok": return m, learned, preds
    models = m.pop("models", None) or {"linear": {"all_top1": m.get("all_top1"), "at98": m.get("at98")}}
    tpreds = m.pop("_tpreds", tpreds); m.pop("_lin", None)
    bpreds = []
    if mm is not None:
        mm = dict(mm); bl, bpreds = mm.pop("blend", None), mm.pop("_bpreds", None) or []
        models["meaning"] = mm
        if bl: models["blend"] = bl
    models["linear"].setdefault("holdout", m.get("holdout"))   # on_top1: the meaning one's must be the same lines
    served = choose(models, nights, prev) if MODELS_ON else "linear"
    cand = {"linear": preds, "trees": list(tpreds), "meaning": list(mpreds),
            "blend": [lp if b is None else (b[0], b[1], min(b[2], TASK_CAP), [dict(x, p=min(x["p"], TASK_CAP)) for x in b[3]], b[4])
                      for b, lp in zip(bpreds, preds)] if len(bpreds) == len(preds) else []}   # None: the linear one's, kept
    if not cand[served]: served = "linear"   # a challenger with nothing to say tonight is never served empty
    preds = cand[served]
    if served not in ("linear", "blend"):   # (the blend capped its own, but for the linear model's >= 98% lines) never auto-filled from a challenger until its threshold is recalibrated on the refit model it serves
        preds = [(ref, l, min(p, TASK_CAP), [dict(x, p=min(x.get("p", 0), TASK_CAP)) for x in top], op) for ref, l, p, top, op in preds]
    sm = models.get(served) or {}
    if served != "linear":   # the app's bar (all_top1) and shows judge the model whose suggestions are written; the linear one's stay in models
        m.update(all_top1=sm.get("all_top1"), all_top3=sm.get("all_top3", m.get("all_top3")))
    m.setdefault("model", {}).update(models=models, served_model=served, served={"name": served, "all_top1": sm.get("all_top1"), "at98": sm.get("at98"), "holdout": m.get("holdout")}, nights=nights + 1)
    m["predictions"] = len(preds)
    last, judge = (prev or {}).get("served") or prev, sm
    # compared on tonight's holdout: the linear model against the last good data's; the blend is judged so too (its >= 98%
    # bucket is the linear one's, and last night's blend top-1 was on another holdout: review of ed3fb3663)
    if served in ("linear", "blend") and m["model"].get("same_holdout"): last, judge = m["model"]["same_holdout"], models["linear"]
    jm = {"all_top1": judge.get("all_top1"), "at98": judge.get("at98"), "holdout": m.get("holdout")}
    why = rollback_why(last, jm, streak) if ROLLBACK_ON else None
    if jm.get("too_few"): m["model"]["too_few"] = jm["too_few"]
    lj = dict(jm)
    late = ROLLBACK_ON and not why and streak >= ROLLBACK_MAX and rollback_why(last, lj)
    if lj.get("too_few"): m["model"].setdefault("too_few", lj["too_few"])   # past the limit, on too few lines: noted too (review 4)
    if late:   # kept past the limit although worse: flagged as drift
        m.update(drift=True, drift_why="; ".join(x for x in (m.get("drift_why"), "kept past the %d-night rollback limit: %s" % (ROLLBACK_MAX, late)) if x))
    if why:   # the last good model's suggestions stay (nothing is written over them); this night's numbers are recorded
        m["model"]["rolled_back"] = why
        return dict(m, status="rolled_back", error="rolled back (%s model): %s" % (served, why)), [], []
    if not shows(m): preds = []   # under the app's bar it shows none: none written (the last ones deleted)
    m["predictions"] = len(preds)
    return m, learned, preds


def write(cur, run_id, firm, client, version, m, learned, preds):
    cols = list(COLS)
    cur.execute("insert into ml_client_metrics (run_id, firm_id, client_id, model, %s) values (%%s, %%s, %%s, %%s, %s)" % (", ".join(cols), ", ".join(["%s"] * len(cols)))
                + " on conflict (run_id, firm_id, client_id) do update set (model, %s) = (excluded.model, %s)" % (", ".join(cols), ", ".join("excluded." + c for c in cols)),   # resumed: over its failed row
                [run_id, firm, client, Jsonb(m.get("model") or {})] + [m[c] if m.get(c) is not None else COLS[c] for c in cols])
    cur.executemany("insert into ml_learned (run_id, firm_id, client_id, kind, pattern, ledger, was_ledger, source, n) values (%s, %s, %s, %s, %s, %s, %s, %s, %s)",
                    [(run_id, firm, client) + tuple(x) for x in learned])
    if m["status"] != "ok": return
    cur.execute("delete from ml_predictions where firm_id = %s and client_id = %s", (firm, client))
    cur.executemany("insert into ml_predictions (firm_id, client_id, item_ref, ledger, certainty, top3, model_version, open_line, run_id) values (%s, %s, %s, %s, %s, %s, %s, %s, %s)",
                    [(firm, client, ref, l, p, Jsonb(top), version, op, run_id) for ref, l, p, top, op in preds])


# ---------- the shared generic model (migration 257): generic words -> canonical head, 3+ clients behind each pattern ----------
def shared_words(path=None):
    """the shared model's allow-list (shared_words.txt beside this file, written by install.sh): generic accounting words
    and public brands only. Missing or unreadable: empty, so the shared model learns nothing (fails closed)."""
    try:
        with open(path or os.path.join(os.path.dirname(os.path.abspath(__file__)), "shared_words.txt")) as fh:
            return frozenset(w for line in fh for w in line.split("#")[0].lower().split() if re.fullmatch(r"[a-z]{2,}", w))
    except OSError:
        return frozenset()


ALLOW = shared_words()


def stoks(narr, drop=frozenset()):
    """the generic words of a narration: parse's normalised text (numbers, references, handles and boilerplate gone),
    words on the allow-list (ALLOW) only - anything else, a person's or a company's name above all, never gets in - minus
    drop; and each two of them side by side"""
    w = parse(narr)[1].split()
    keep = [t in ALLOW and t not in drop for t in w]
    return {t for t, k in zip(w, keep) if k} | {a + " " + b for a, b, ka, kb in zip(w, w[1:], keep, keep[1:]) if ka and kb}


def words(s):
    return set(re.findall(r"[a-z]+", str(s or "").lower()))


PARTY_MODES = ("upi", "neft", "rtgs", "imps", "ach", "card", "cash", "cheque", "transfer")   # their named counterparty is a party


def shared_client(rows, heads, since=None):
    """one client's labelled lines as counts by (token, dir, head or None) and (token, dir, head, vtype), and its holdout
    (the last 20% by date): their counts, and those lines as {(tokens, dir, head): n}. Before counting, client-identifying
    words go: its own ledger names' (but the heads' generic words), the line's UPI name, and the named counterparty of a
    UPI / NEFT / RTGS / IMPS / ACH / card / cash / cheque / transfer line (a party: a person, a vendor, a merchant);
    numbers, amounts and handles never get this far (stoks). A label with no head counts as None: in the share's
    denominator, never a pattern. new: the counts of the first 80%'s lines decided after since (the last good shared
    model's run), so the same holdout can be scored on that model's data too (shared_holdout old)."""
    drop = set().union(*map(words, heads)) - GENERIC if heads else set()
    c, v, c20, hold, new = Counter(), Counter(), Counter(), Counter(), Counter()
    rows = bydate(rows)
    cut = int(len(rows) * 0.8)
    for i, r in enumerate(rows):
        f, h = r[0] or {}, heads.get(r[1])
        d = f.get("dir") or "in"
        mode, party, _ = names(f.get("narr"))
        ts = stoks(f.get("narr"), drop | (words(f.get("name")) - GENERIC) | ((set(party) - GENERIC) if mode in PARTY_MODES else set()))
        for t in ts:
            c[(t, d, h)] += 1
            if i >= cut: c20[(t, d, h)] += 1
            elif since and r[3] and r[3] > since: new[(t, d, h)] += 1
            if h and f.get("vtype") in VTYPES: v[(t, d, h, f["vtype"])] += 1
        if i >= cut and ts: hold[(frozenset(ts), d, h)] += 1
    return c, v, c20, hold, new


def shared_patterns(clients):
    """{client: (counts, vtypes)} -> [(token, dir, head, clients, lines, share, vtype)], only the patterns 3+ different
    clients support. share: lines to the head / (all lines with the token and direction + 1)."""
    lines, nc, tot, vt = Counter(), Counter(), Counter(), Counter()
    for c, v in clients.values():
        for (t, d, h), n in c.items():
            tot[(t, d)] += n
            if h: lines[(t, d, h)] += n; nc[(t, d, h)] += 1
        vt.update(v)
    out = []
    for k, n in lines.items():
        if nc[k] >= SHARED_CLIENTS:
            vn, vtype = max((vt[k + (x,)], x) for x in VTYPES)
            out.append(k + (nc[k], n, round(n / (tot[k[:2]] + 1), 4), vtype if vn else None))
    return out


def by_token(pats):
    by = {}
    for t, d, h, nc, n, sh, vt in pats: by.setdefault((t, d), []).append((sh, h))
    return by


def shared_holdout(clients, old=False):
    """the shared model learnt from every client's first 80% by date, scored on their last 20%: (lines, coverage, precision)
    - of the holdout lines it suggests a head for (share >= SHARED_MIN), how many had that head (a line of no head: wrong).
    old: learnt from those lines less the ones decided since the last good shared model (its data), on the same holdout"""
    by = by_token(shared_patterns({k: (x[0] - x[2] - (x[4] if old else Counter()), x[1]) for k, x in clients.items()}))
    n = said = right = 0
    for x in clients.values():
        for (ts, d, h), k in x[3].items():
            n += k
            best = max((p for t in ts for p in by.get((t, d), ())), default=None)
            if best and best[0] >= SHARED_MIN: said += k; right += k * (best[1] == h)
    return n, (said / n if n else None), (right / said if said else None)


def shared_predict(pats, lines, heads, used):
    """a client's open lines -> [(ref, its own ledger, head, certainty)]: the line's best pattern (largest share), if
    >= SHARED_MIN, mapped to the client's one ledger of that head (of several, the one it booked most; a tie or none:
    nothing). Never a second-best head when the best has no ledger here."""
    by = {}
    for l, h in heads.items():
        if h: by.setdefault(h, []).append(l)
    own = {}
    for h, ls in by.items():
        ls = sorted(ls, key=lambda l: -used[l])
        if len(ls) == 1 or used[ls[0]] > used[ls[1]]: own[h] = ls[0]
    out = []
    for ref, f in lines:
        f = f or {}
        d = f.get("dir") or "in"
        best = max((p for t in stoks(f.get("narr")) for p in pats.get((t, d), ())), default=None)
        if best and best[0] >= SHARED_MIN and best[1] in own:
            out.append((ref, own[best[1]], best[1], min(best[0], TASK_CAP)))
    return out


def read_heads(cur, firm, client):
    """(ledger -> head, every live ledger of its books, those under Suspense A/c)"""
    cur.execute("select ledger, head, parking from ml_client_heads(%s, %s)", (firm, client))
    r = cur.fetchall()
    return {x[0]: x[1] for x in r}, [x[0] for x in r], [x[0] for x in r if x[2]]


def read_groups(cur, firm, client):
    """(ledger_kinds of its Tally groups, its bank accounts [(id, ledger, last4)]): migration 300's, the client's own only"""
    cur.execute("select ledger, parent, groups, primary_group from ml_client_ledger_groups(%s, %s)", (firm, client))
    kinds = ledger_kinds(cur.fetchall())
    cur.execute("select account_id, ledger, last4 from ml_client_bank_accounts(%s, %s)", (firm, client))
    return kinds, cur.fetchall()


def shared_run(cur, run_id, version, clients, kept, dry):
    """learn the shared patterns from every client's counts, measure them (first 80% by date -> last 20%), and unless that
    is more than 3 points less precise than the last good shared model's data on the same holdout (shared_holdout old;
    30-Dec-2026: no longer its stored number, measured on another night's lines; no line new since it: the same model,
    never a rollback; fewer than ROLLBACK_MIN lines suggested on: too few to judge) - then its patterns and suggestions
    stay - write them (all at once), then each client's suggestions; a row in ml_shared_metrics either way. Returns a report row."""
    pats = shared_patterns({k: x[:2] for k, x in clients.items()})
    hn, hcov, hprec = shared_holdout(clients)
    by = by_token(pats)
    preds = {k: shared_predict(by, lines, heads, used) for k, (heads, used, lines, _) in kept.items()}
    cold = [k for k, x in kept.items() if str(x[3] or "").startswith("too few examples")]   # cold start: its own model has too few
    m = {"status": "ok", "error": None, "patterns": len(pats), "clients": len(clients), "holdout": hn, "coverage": hcov, "precision": hprec,
         "predictions": sum(map(len, preds.values())), "cold_clients": len(cold), "cold_served": sum(1 for k in cold if preds[k])}
    if not dry:
        cur.execute("select model, run_id from ml_shared_metrics where status = 'ok' order by run_id desc limit 1")
        r = cur.fetchone()
        cur.execute("select %s from ml_shared_metrics m join ml_runs r on r.id = m.run_id where m.status = 'rolled_back' and m.run_id > %%s" % NIGHTS, (r[1] if r else 0,))
        streak, fresh = cur.fetchone()[0], any(x[4] for x in clients.values())
        same = shared_holdout(clients, old=True)[2] if fresh else hprec
        jm = {"all_top1": hprec, "holdout": round(hn * hcov) if hcov is not None else 0}   # precision is over the lines it suggested on
        why = rollback_why(r and {"all_top1": same}, jm, streak, at98=False)
        if why: m.update(status="rolled_back", error="rolled back: " + why.replace("top-1", "precision"))
        sm = {"version": version, "precision": hprec, "coverage": hcov, "same_holdout": {"precision": same, "same_training": not fresh} if r else None}
        if jm.get("too_few"): sm["too_few"] = jm["too_few"].replace("top-1", "precision")
        cur.execute("insert into ml_shared_metrics (run_id, status, error, patterns, clients, holdout, coverage, precision, predictions, cold_clients, cold_served, model)"
                    " values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)", (run_id, m["status"], m["error"], m["patterns"], m["clients"], hn, hcov, hprec,
                                                                             m["predictions"], m["cold_clients"], m["cold_served"], Jsonb(sm)))
        if not why:
            cur.execute("delete from ml_shared_patterns")
            cur.executemany("insert into ml_shared_patterns (token, dir, head, clients, lines, share, vtype, model_version) values (%s, %s, %s, %s, %s, %s, %s, %s)",
                            [p + (version,) for p in pats])
            for (firm, client), ps in preds.items():
                cur.execute("delete from ml_shared_predictions where firm_id = %s and client_id = %s", (firm, client))
                cur.executemany("insert into ml_shared_predictions (firm_id, client_id, item_ref, ledger, head, certainty, model_version, run_id) values (%s, %s, %s, %s, %s, %s, %s, %s)",
                                [(firm, client, ref, l, h, p, version, run_id) for ref, l, h, p in ps])
    return dict(m, client="(shared model)", task="shared", heads=len({p[2] for p in pats}), peak_mb=round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024))


# ---------- every other task (migration 256): one small model per task, apart from the bank's ----------
def tclean(t):
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9@. ]+", " ", re.sub(r"\d{6,}", " ", str(t or "").lower()))).strip()   # long numbers are references


def tparty(f):
    return tclean(f.get("party"))[:60]


def ttext(f):
    return " | ".join(tclean(f.get(k)) for k in ("narr", "party", "nature", "ledger", "chain") if f.get(k))


def tmeta(f):
    amt, hsn = abs(float(f.get("amt") or 0)), re.sub(r"\D", "", str(f.get("hsn") or ""))
    m = {"amt=%d" % int(math.log10(amt + 1) * 2): 1, "vtype=" + tclean(f.get("vtype")): 1}
    if tparty(f): m["party=" + tparty(f)] = 3                       # the party (a group, for a ledger) is the strongest signal
    if f.get("gstin"): m["gstin=" + str(f["gstin"]).upper()[:15]] = 3
    if hsn: m["hsn4=" + hsn[:4]] = 2; m["hsn=" + hsn[:8]] = 1
    if f.get("nature"): m["nature=" + tclean(f["nature"])] = 1
    return m


class TaskModel:
    """Hashed char n-grams (TF-IDF) of the item's words (narration, party, nature, ledger, group chain) + its party, GSTIN,
    HSN, voucher type and amount bucket, into one linear model; memory estimated before fitting as the bank's (labels x
    features), features shrunk to fit BUDGET_MB, else TooLarge. Rare labels pool into OTHER, never suggested."""
    def fit(self, F, y):
        n = Counter(y)
        if sum(1 for l, c in n.items() if c >= MIN_LEDGER) >= 2:
            y = [l if n[l] >= MIN_LEDGER else OTHER for l in y]
        self.dv = DictVectorizer()
        M = self.dv.fit_transform([tmeta(f) for f in F])
        k = len(set(y))
        for bits in range(17, 11, -1):
            if k * ((1 << bits) + M.shape[1]) * 8 * 2 <= BUDGET_MB * 2**20: break
        else:
            raise TooLarge("too large tonight (%d labels)" % k)
        self.hv = HashingVectorizer(analyzer="char_wb", ngram_range=(3, 5), n_features=1 << bits, alternate_sign=False, norm=None)
        self.tf = TfidfTransformer(sublinear_tf=True)
        X = hstack([self.tf.fit_transform(self.hv.transform([ttext(f) for f in F])), M]).tocsr()
        self.lr = SGDClassifier(loss="modified_huber", alpha=1e-5, max_iter=30, tol=1e-3, random_state=0).fit(X, y)
        self.classes = list(self.lr.classes_)
        return self

    def proba(self, F):
        X = hstack([self.tf.transform(self.hv.transform([ttext(f) for f in F])), self.dv.transform([tmeta(f) for f in F])]).tocsr()
        P = self.lr.predict_proba(X)
        if len(self.classes) == 2 and P.shape[1] == 1: P = np.hstack([1 - P, P])
        if OTHER in self.classes:
            P[:, self.classes.index(OTHER)] = 0
            s = P.sum(axis=1, keepdims=True); P = np.divide(P, s, out=P, where=s > 0)
        return P


# ---------- the law (24-Dec-2026): the government's rates (tax_rates, migration 271; read by ml_worker with 277) ----------
# Only a rule tax_rates marks verified and active counts. Where the law gives one answer (exactly one rule in force for the
# HSN that day) a GST rate label against it is left out, a client's model is overruled, and a client with too few examples
# is suggested it for gst_rate (model 'law', at most LAW_CAP: never auto-filled). Several rules, none, or tax_rates unreachable: the
# law says nothing and everything runs as before. It reads no client's data: the same for every client.
LAW_TASKS = ("gst_rate", "tds_section")
LAW_CAP = 0.979            # law suggestions never auto-fill, whatever TASK_CAP becomes
LAW_COLD_TDS = False       # TDS cold start off: matching a payment's nature by shared words is not strict enough
QUALIFIED = re.compile(r"other than|excluding|except|of a kind", re.I)   # a rule for part of its code only: never "the one rule"
TDS_STOP = set("payment payments paid payable to of for the and or by any other resident non person persons not incl on in from under with tds tcs "
               "deduction deducted section sum sums".split())


def digits(s):
    return re.sub(r"\D", "", str(s or ""))


def rate_label(r):
    return "%g" % r   # as Tally's rate reads in the labels (trim_scale): 5, 18, 0.25, 1.5


def sec_label(s):
    """a section as ml_tds_section writes the labels: 194-I(b) -> 194I, 194-IB -> 194IB, 206C(1) scrap -> 206C"""
    return re.sub(r"[^0-9A-Z]", "", re.sub(r"\(.*", "", str(s or "").upper()))


def twords(s):
    out = set()
    for w in re.findall(r"[a-z]+", str(s or "").lower()):
        w = w[:-1] if w.endswith("s") and len(w) > 3 else w
        if len(w) > 2 and w not in TDS_STOP: out.add(w)
    return out


class Law:
    """the rules of tax_rates in force (rows: (area, code, item, value, effective_from, effective_to); None: unreachable)"""
    def __init__(self, rows=None):
        self.gst, self.tds, self.by_code, self.by_pref, self._slabs, self._rate = [], [], {}, {}, {}, {}
        for area, code, item, v, f, t in rows or ():   # (gst rules: code, rate, from, to, its description the bare code)
            v = v or {}
            # a GST rate rule has a bare code: rcm: / nil: (exemptions, seed-279) / any: are other kinds of rule
            if area == "gst" and re.fullmatch(r"\d+", str(code or "")):
                try: r = float(v.get("rate_pct"))
                except (TypeError, ValueError): r = None   # a rate in words: an answer the job cannot read, so never one
                bare = bool(re.fullmatch(r"[\d\s.]+", str(v.get("hsn_text") or ""))) and digits(v.get("hsn_text")) == digits(code) and not QUALIFIED.search(str(item or ""))
                x = (digits(code), r, f, t, bare)
                self.gst.append(x)
                self.by_code.setdefault(x[0], []).append(x)
                for k in range(1, len(x[0]) + 1): self.by_pref.setdefault(x[0][:k], []).append(x)
            elif area == "tds_tcs" and v.get("section_old"):
                self.tds.append((twords(str(item or "").split(" \u2014 ")[0]), sec_label(v["section_old"]), f, t))
        self.ok = bool(self.gst or self.tds)
        self.status = "tax_rates: %d GST and %d TDS/TCS rules" % (len(self.gst), len(self.tds)) if self.ok else "tax_rates unreachable or empty: built-in GST slabs, no law"

    def slabs(self, on):
        """the GST slabs with a rule in force that day; none known (unreachable, no date, a day before any rule): GST"""
        if not self.ok or on is None: return GST
        s = self._slabs.get(on)
        if s is None:
            s = self._slabs[on] = frozenset(r for _, r, f, t, _ in self.gst if r is not None and f <= on and (t is None or t >= on)) or GST
        return s

    def gst_rate(self, hsn, on):
        """the rate when exactly one rule in force that day covers the HSN (its own code, or a shorter one it starts with)
        and none is more specific (a longer code under it: the item may be that one), and that rule is strictly the one
        (whole, as the app's wholeHeading); else None (several, none, unknown)"""
        h = digits(hsn)
        if not self.ok or len(h) < 2 or on is None: return None
        if (h, on) not in self._rate:
            live = lambda x: x[2] <= on and (x[3] is None or x[3] >= on)
            rs = [x for k in range(1, len(h) + 1) for x in self.by_code.get(h[:k], []) if live(x)]
            finer = any(live(x) and len(x[0]) > len(h) for x in self.by_pref.get(h, []))
            self._rate[(h, on)] = rs[0][1] if len(rs) == 1 and not finer and self.whole(rs[0], h) else None
        return self._rate[(h, on)]

    def whole(self, x, h):
        """the app's wholeHeading (app/src/lib/taxRates.js), stricter: the rule's description is the bare code (no list of
        codes, no "other than", "excluding", "of a kind"); it is its code's only rule on every date (no two overlap); and a
        code shorter than the item's HSN has no other rule under it (the heading's only rule)"""
        same = self.by_code[x[0]]
        over = lambda a, b: a[2] <= (b[3] or datetime.date.max) and b[2] <= (a[3] or datetime.date.max)
        return x[4] and not any(over(a, b) for i, a in enumerate(same) for b in same[i + 1:]) \
            and (len(x[0]) >= len(h) or all(y[0] == x[0] for y in self.by_pref[x[0]]))

    def tds_section(self, nature, on):
        """the section (as the labels write it) of the rules in force whose description shares the most words with the
        payment's nature, when they all give one section; a tie between sections, no shared word: None"""
        w = twords(nature)
        if not self.ok or not w or on is None: return None
        best, secs = 0, set()
        for iw, sec, f, t in self.tds:
            if f <= on and (t is None or t >= on):
                n = len(w & iw)
                if n > best: best, secs = n, {sec}
                elif n == best and n: secs.add(sec)
        return next(iter(secs)) if best and len(secs) == 1 else None


LAW = Law(None)   # set in main from tax_rates; the forked children inherit it


def read_law(cur):
    """tax_rates' verified, active GST and TDS / TCS rules; not there, not readable (277 not run) or failing: Law(None)"""
    try:
        cur.execute("select to_regclass('public.tax_rates') is not null")
        if not cur.fetchone()[0]: return Law(None)
        cur.execute("select area, code, item, value, effective_from, effective_to from public.tax_rates"
                    " where area in ('gst', 'tds_tcs') and status = 'active' and value ->> 'verified' = 'true'")
        return Law(cur.fetchall())
    except Exception as e:   # never stops the learning: the built-in slabs, and no law
        cur.connection.rollback()
        log.warning("tax_rates not read (%s): built-in GST slabs, no law tonight", str(e)[:200])
        return Law(None)


def when(f, at=None):
    """the day a rule must be in force for: the item's own date, else when it was decided, else today"""
    return day(f.get("date")) or (at.date() if hasattr(at, "date") else None) or datetime.date.today()


def law_labels(rows, law):
    """gst_rate examples the law did not allow: (rows kept, how many left out). Left out only where tax_rates gives the
    HSN exactly one rule in force on the entry's date and the label is another rate (12% on an item cut to 5% from
    22-09-2025); several rules, none, an unreadable label or tax_rates unreachable: kept."""
    out, n = [], 0
    for r in rows:
        f = r[0] or {}
        legal = law.gst_rate(f.get("hsn"), when(f, r[3]))
        try: bad = legal is not None and abs(float(r[1]) - legal) > 1e-6
        except (TypeError, ValueError): bad = False
        if bad: n += 1
        else: out.append(r)
    return out, n


def law_cold(task, items, law):
    """a client with too few examples of its own: the law's one answer for each open item (model 'law', LAW_CAP)"""
    out = []
    for ref, f in items:
        f = f or {}
        a = law.gst_rate(f.get("hsn"), when(f)) if task == "gst_rate" else law.tds_section(f.get("nature") or f.get("narr"), when(f))
        if a is not None:
            a = rate_label(a) if task == "gst_rate" else a
            out.append((ref, a, LAW_CAP, [{"ledger": a, "p": LAW_CAP, "model": "law"}]))
    return out


def law_guard(preds, items, law):
    """a client model's GST rate against the law: where its top rate is not the one rule in force for the HSN that day,
    the legal rate replaces it, flagged law_override (what the model said kept), at the model's own certainty or less
    (never raised). Returns (predictions, overrides)."""
    out, n = [], 0
    for (ref, l, p, top), (_, f) in zip(preds, items):
        legal = law.gst_rate((f or {}).get("hsn"), when(f or {}))
        try: wrong = legal is not None and abs(float(l) - legal) > 1e-6
        except (TypeError, ValueError): wrong = legal is not None
        if wrong:
            n += 1; a = rate_label(legal); p = min(p, LAW_CAP)
            ref, l, p, top = ref, a, p, [{"ledger": a, "p": p, "model": "law", "law_override": True, "model_said": l}] + [x for x in top if x["ledger"] != a][:2]
        out.append((ref, l, p, top))
    return out, n


def learn_task(task, rows, items, version, prev=None, streak=0):
    """One client's one task, from read_task: (metrics, predictions). Touches no database; runs in run_child."""
    if task == "schedule3":   # a ledger has no date that matters: the holdout is a fixed hashed fifth, not the newest
        rows = sorted(rows, key=lambda r: hashlib.md5(str(r[4]).encode()).hexdigest())
    else:
        rows = sorted(rows, key=lambda r: (str((r[0] or {}).get("date") or "")[:10] or r[3].date().isoformat(), r[3], str(r[4])))
    F, y = [r[0] or {} for r in rows], [r[1] for r in rows]
    m, suggest = {"examples": len(rows), "task": task}, SUGGEST.get(task, False)
    if len(rows) < MIN_EXAMPLES or len(set(y)) < 2:
        m.update(status="skipped", error="too few examples (%d)" % len(rows) if len(rows) < MIN_EXAMPLES else "one label only")
        preds = law_cold(task, items, LAW) if len(rows) < MIN_EXAMPLES and (task == "gst_rate" or (task == "tds_section" and LAW_COLD_TDS)) else []
        if preds:   # cold start from the law alone (no client's data): written although the task does not suggest yet
            m.update(predictions=len(preds), model={"version": version, "task": task, "served_model": "law", "cold_start_served": len(preds), "certainty_cap": LAW_CAP})
        return m, preds
    try:
        cut = int(len(rows) * 0.8)
        if len(set(y[:cut])) >= 2:
            mdl, truth = TaskModel().fit(F[:cut], y[:cut]), np.array(y[cut:])
            P, cls = mdl.proba(F[cut:]), np.array(mdl.classes)
            top = cls[np.argsort(-P, axis=1)[:, :3]]
            ok1, ok3 = top[:, 0] == truth, (top == truth[:, None]).any(axis=1)
            seen = {tparty(f) for f in F[:cut] if tparty(f)}
            rep = np.array([bool(tparty(f)) and tparty(f) in seen for f in F[cut:]])
            m.update(holdout=len(truth), repeat_n=int(rep.sum()), repeat_top1=float(ok1[rep].mean()) if rep.any() else None, all_top1=float(ok1.mean()), all_top3=float(ok3.mean()))
        else:
            m["error"] = "not evaluated: one label only in the first 80% by date"
        why = rollback_why(prev, m, streak, at98=False) if ROLLBACK_ON else None   # (tasks have no 98% bucket: top-1 only)
        if why:
            return dict(m, status="rolled_back", error="rolled back: " + why, model={"version": version, "task": task, "all_top1": m.get("all_top1"), "rolled_back": why}), []
        mdl, preds, overrides = TaskModel().fit(F, y), [], 0
        guard = task == "gst_rate" and LAW.ok
        if items and (suggest or guard):   # only where an open source exists (draft bills, open invoices); never the examples
            P, cls = mdl.proba([f or {} for _, f in items]), np.array(mdl.classes)
            for (ref, _), p in zip(items, P):
                o = [j for j in np.argsort(-p) if cls[j] != OTHER][:3]
                preds.append((ref, str(cls[o[0]]), min(float(p[o[0]]), TASK_CAP), [{"ledger": str(cls[j]), "p": round(min(float(p[j]), TASK_CAP), 4)} for j in o]))
            if guard: preds, overrides = law_guard(preds, items, LAW)
            if not suggest: preds = []   # shadow: the overrides are counted (what the law would have corrected), nothing written
    except TooLarge as e:
        return dict(m, status="skipped", error=str(e)), []
    m.update(status="ok", suggest=suggest, predictions=len(preds), model={"version": version, "task": task, "labels": len(mdl.classes), "all_top1": m.get("all_top1"), "holdout": m.get("holdout"),
                                                           "all_top3": m.get("all_top3"), "measured_on": "Tally history (the last 20% by date)", "certainty_cap": TASK_CAP})
    if m.get("too_few"): m["model"]["too_few"] = m.pop("too_few")
    if task == "gst_rate": m["model"]["law_overrides"] = overrides
    return m, preds


def read_task(cur, firm, client, task):
    """One task's examples (the client's own, never Suspense) and open items, read before training."""
    cur.execute("select features, label, event, decided_at, item_ref from ml_training_rows where firm_id = %s and client_id = %s and task = %s", (firm, client, task))
    rows = cur.fetchall()
    cur.execute("select features, label, event, decided_at, item_ref from ml_task_history_rows(%s, %s, %s)", (firm, client, task))
    rows = [r for r in rows + cur.fetchall() if r[1] and not SUSPENSE.search(r[1])]
    items = []
    if SUGGEST.get(task) or ((task == "gst_rate" or (task == "tds_section" and LAW_COLD_TDS)) and LAW.ok):   # (the law's cold start and guard need them too)
        cur.execute("select item_ref, features from ml_open_task_items(%s, %s, %s)", (firm, client, task))
        items = cur.fetchall()
    cur.execute("select threshold98, model, run_id from ml_task_metrics where firm_id = %s and client_id = %s and task = %s and status = 'ok' order by run_id desc limit 1", (firm, client, task))
    r = cur.fetchone()
    cur.execute("select %s from ml_task_metrics m join ml_runs r on r.id = m.run_id where m.firm_id = %%s and m.client_id = %%s and m.task = %%s and m.status = 'rolled_back' and m.run_id > %%s" % NIGHTS,
                (firm, client, task, r[2] if r else 0))
    streak = cur.fetchone()[0]
    cur.execute("""select count(*), count(*) filter (where t.label = p.ledger), count(*) filter (where t.label <> p.ledger),
                          count(*) filter (where p.certainty >= coalesce(%s, 2)), count(*) filter (where p.certainty >= coalesce(%s, 2) and t.label = p.ledger)
                     from ml_task_predictions p join ml_training_rows t on t.firm_id = p.firm_id and t.client_id = p.client_id
                      and t.task = p.task and t.item_ref = p.item_ref and t.decided_at > p.created_at
                    where p.firm_id = %s and p.client_id = %s and p.task = %s""", (r and r[0], r and r[0], firm, client, task))
    used = dict(zip(["used_lines", "used_accepted", "used_changed", "used_autofill", "used_autofill_right"], cur.fetchone()))
    return rows, items, used, (r[1] if r else None), streak


def write_task(cur, run_id, firm, client, task, version, m, preds):
    cols = list(COLS)
    cols = [c for c in cols if c not in ("drift", "drift_why")]   # (no drift measure for these yet)
    cur.execute("insert into ml_task_metrics (run_id, firm_id, client_id, task, suggest, model, %s) values (%%s, %%s, %%s, %%s, %%s, %%s, %s)" % (", ".join(cols), ", ".join(["%s"] * len(cols)))
                + " on conflict (run_id, firm_id, client_id, task) do update set (suggest, model, %s) = (excluded.suggest, excluded.model, %s)" % (", ".join(cols), ", ".join("excluded." + c for c in cols)),
                [run_id, firm, client, task, bool(m.get("suggest")), Jsonb(m.get("model") or {})] + [m[c] if m.get(c) is not None else COLS[c] for c in cols])
    law = (m.get("model") or {}).get("served_model") == "law"   # a cold start from the law: recorded as model 'law'
    if m["status"] != "ok" and not law: return
    cur.execute("delete from ml_task_predictions where firm_id = %s and client_id = %s and task = %s", (firm, client, task))
    if not (m.get("suggest") or law): return
    cur.executemany("insert into ml_task_predictions (firm_id, client_id, task, item_ref, ledger, certainty, top3, model_version, run_id) values (%s, %s, %s, %s, %s, %s, %s, %s, %s)",
                    [(firm, client, task, ref, l, p, Jsonb(top), "law" if law else version, run_id) for ref, l, p, top in preds])


class TimeBox(Exception):
    pass


def _alarm(*_):
    raise TimeBox("ran past its time box")


def connect(dsn, read_only):
    # shortcut: sslmode=require encrypts but does not check the server's certificate; switch to verify-full with
    # Supabase's CA (Database settings: SSL configuration) once the installer can fetch it from a stable official URL
    kw = {} if "sslmode=" in dsn or re.search(r"@(localhost|127\.0\.0\.1)[:/]", dsn) else {"sslmode": "require"}
    conn = psycopg.connect(dsn, autocommit=False, prepare_threshold=None, connect_timeout=30, **kw)
    conn.read_only = read_only
    return conn


def close(conn):
    try: conn.close()
    except Exception: pass


IST = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
CUTOFF = datetime.time(7, 0)   # the owner's rule: no learning starts at or after 07:00 IST; the failure is recorded then


def db_down(e):
    """the database could not be reached or the connection was lost (not an error the server answered with, such as a
    statement timeout): 08xxx connection errors, 57P0x the server shutting down, or none (the client's own)"""
    sqlstate = getattr(e, "sqlstate", None) or "08"
    return isinstance(e, (psycopg.OperationalError, psycopg.InterfaceError)) and (sqlstate.startswith("08") or sqlstate.startswith("57P"))


def read_dsn(env):
    dsn = os.environ.get("FINCOM_ML_DSN")
    if not dsn and os.path.exists(env):   # read here, not by systemd, so a password with quotes or $ needs no escaping
        for line in open(env):
            if line.startswith("FINCOM_ML_DSN="): dsn = line.split("=", 1)[1].strip()
    return dsn


def record_unreachable(dsn, since, at):
    """the night's failure, for the morning report: a run left 'running' closed, and one failed ml_runs row (since, at: ISO, IST)"""
    conn = connect(dsn, False)
    try:
        cur = conn.cursor()
        cur.execute("update ml_runs set status = 'failed', finished_at = now(), error = 'stopped without finishing' where status = 'running'")
        cur.execute("insert into ml_runs (started_at, finished_at, status, error) values (%s, %s, 'failed', %s)", (since, at, "database unreachable since " + since[11:16]))
        conn.commit()
    finally:
        close(conn)


def nightly(argv, clock=lambda: datetime.datetime.now(IST)):
    """the timer's entry (--nightly): the hourly retries, the lock, the 'done for tonight' marker and the 07:00 cutoff, kept in
    STATE_DIR/nightly.json. Without --nightly (a run by hand) or in a dry run: main as before."""
    import fcntl
    nightly_run = "--nightly" in argv
    argv = [x for x in argv if x != "--nightly"]
    if "--dry-run" in argv or os.environ.get("FINCOM_ML_DRYRUN") == "1":
        return main(argv)   # reads only: no lock, no state
    if not nightly_run and not os.path.isdir(STATE_DIR):
        return main(argv)   # a run by hand where the timer never ran: nothing to wait for
    os.makedirs(STATE_DIR, exist_ok=True)
    lock = os.open(os.path.join(STATE_DIR, "nightly.lock"), os.O_RDONLY | os.O_CREAT, 0o644)
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:   # a run by hand must not start beside the nightly one (it would mark the live run's row failed)
        os.close(lock)
        if nightly_run: log.info("another copy of the job is running: this one stops"); return 0
        log.error("the nightly run is going; try later"); return 1
    if not nightly_run:
        try: return main(argv)
        finally: os.close(lock)
    try:
        path, t = os.path.join(STATE_DIR, "nightly.json"), clock()
        try: st = json.load(open(path))
        except (OSError, ValueError): st = {}
        if not isinstance(st, dict): st = {}
        if st.get("night") != t.date().isoformat():   # a new night; a failure row not yet written is kept
            st = {"night": t.date().isoformat(), "pending": st.get("pending")}

        def save():
            with open(path + ".tmp", "w") as f: json.dump(st, f)
            os.replace(path + ".tmp", path)

        def flush():   # a failure row waiting for the database: written as soon as it answers
            if not st.get("pending"): return
            try:
                record_unreachable(read_dsn(argv[argv.index("--env") + 1] if "--env" in argv else "/etc/fincom-ml/env"), st["pending"]["since"], st["pending"]["at"])
                log.info("recorded: database unreachable since %s", st["pending"]["since"][11:16]); st["pending"] = None
            except Exception as e:
                log.error("the failure row is not written yet (it will be at the next firing): %s", str(e)[:300])
            save()

        def cutoff(now):   # 07:00 reached and the night not run: stop retrying, record why
            st["done"] = True
            if st.get("down_since"): st["pending"] = {"since": st["down_since"], "at": now.isoformat()}
            save(); flush()
            return 1 if st.get("down_since") else 0

        if st.get("done"):
            log.info("tonight's run already finished: nothing to do"); flush(); return 0
        if t.time() >= CUTOFF:
            return cutoff(t)
        flush()
        note = "ran on retry at %s (database unreachable since %s)" % (t.strftime("%H:%M"), st["down_since"][11:16]) if st.get("down_since") else None
        try:
            code = main(argv + (["--resume", "--note", note] if note else []))   # a retry carries on tonight's unfinished run
        except Exception as e:
            if not db_down(e):
                st["done"] = True; save(); raise
            now = clock()
            st["down_since"] = st.get("down_since") or now.isoformat()
            log.error("database unreachable (%s): %s", str(e)[:200], "no retry after 07:00" if now.time() >= CUTOFF else "tried again at the next hourly firing")
            if now.time() >= CUTOFF: return cutoff(now)
            save(); return 75
        st["done"] = True; save()
        return code
    finally:
        os.close(lock)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--dry-run", action="store_true", help="read only and print the metrics; write nothing")
    ap.add_argument("--client-seconds", type=int, default=600, help="time box for one client")
    ap.add_argument("--client-mb", type=int, default=CLIENT_MB, help="memory one client's child process may add (MB)")
    ap.add_argument("--env", default="/etc/fincom-ml/env")
    ap.add_argument("--no-ab", action="store_true", help="do not also score the model without the cleaned counterparty (model->'ab')")
    ap.add_argument("--no-shadow", action="store_true", help="do not measure the trees and the meaning model (the linear model only)")
    ap.add_argument("--resume", action="store_true", help=argparse.SUPPRESS)   # nightly's retry: carry on tonight's unfinished run
    ap.add_argument("--note", help=argparse.SUPPRESS)   # nightly: 'ran on retry at HH:MM (...)', kept in ml_runs.error
    a = ap.parse_args(argv)
    a.dry_run = a.dry_run or os.environ.get("FINCOM_ML_DRYRUN") == "1"   # install.sh: a dry run inside the real unit's sandbox
    logging.basicConfig(stream=sys.stdout, level=logging.INFO, format="%(levelname)s %(message)s")   # journald under systemd
    dsn = read_dsn(a.env)
    if not dsn:
        log.error("no database address: set FINCOM_ML_DSN, or put FINCOM_ML_DSN=postgresql://... in %s (paste install.sh again)", a.env)
        return 2
    conn = connect(dsn, a.dry_run)
    cur = conn.cursor()
    run_id, version, status, reason = None, "v1-" + time.strftime("%Y%m%d"), "failed", None
    ok = failed = tfailed = examples = predictions = tasks_ok = 0
    report = []
    try:
        global HISTORY, TASKS_ON, SHARED_ON, ROLLBACK_ON, AB, MODELS_ON, GROUPS_ON, FILLED_ON   # migration 252 not run yet: learn from ml_training_rows alone (256 not run: the bank only; 257: no shared model; 300: groups by name, no transfer rule)
        cur.execute("select to_regprocedure('public.ml_tally_history_rows(uuid,text)') is not null, to_regprocedure('public.ml_task_history_rows(uuid,text,text)') is not null,"
                    " to_regclass('public.ml_shared_metrics') is not null,"   # 300: there and runnable by this role (else by name, as before)
                    " coalesce(has_function_privilege(to_regprocedure('public.ml_client_ledger_groups(uuid,text)'), 'execute')"
                    " and has_function_privilege(to_regprocedure('public.ml_client_bank_accounts(uuid,text)'), 'execute'), false),"
                    " coalesce(has_function_privilege(to_regprocedure('public.ml_bank_filled(uuid,text)'), 'execute'), false)")   # 307
        HISTORY, TASKS_ON, SHARED_ON, GROUPS_ON, FILLED_ON = cur.fetchone()
        ROLLBACK_ON, AB, MODELS_ON = SHARED_ON, not a.no_ab, not a.no_shadow   # 257 allows the status rolled_back
        global LAW
        LAW = read_law(cur); conn.commit()
        log.info("the law: %s", LAW.status)
        # migration 262: the entries FinCom posted that a person later changed or deleted in Tally, recorded first (the ledger
        # swapped becomes a 'correct_after_post' example, so tonight's learning takes Tally's correction). Not in a dry run
        cur.execute("select to_regprocedure('public.tally_corrections_scan(integer)') is not null")
        if cur.fetchone()[0] and not a.dry_run:
            try:
                cur.execute("select tally_corrections_scan(30)"); found = cur.fetchone()[0]; conn.commit()
                log.info("corrections after posting: %s new", found)
            except Exception as e:   # never stops the learning
                conn.rollback(); log.error("corrections after posting: not scanned: %s", str(e)[:300])
        sclients, skept = {}, {}   # the shared model's counts per client; per client its heads, booked ledgers, open lines, own status
        ssince = None   # the last good shared model's run: lines decided after it are not its data (shared_holdout old)
        if SHARED_ON:
            cur.execute("select r.started_at from ml_shared_metrics m join ml_runs r on r.id = m.run_id where m.status = 'ok' order by m.run_id desc limit 1")
            ssince = (cur.fetchone() or [None])[0]
        cur.execute("select firm_id, client_id from ml_training_rows where task = 'bank_ledger' group by 1, 2"
                    + (" union select firm_id, client_id from ml_tally_history_clients()" if HISTORY else "") + " order by 1, 2")
        clients = cur.fetchall()
        done, tdone, shared_done = {}, set(), False   # --resume: what tonight's unfinished run already learnt (never learnt twice)
        if not a.dry_run:
            if a.resume:   # nightly's retry after the database was lost: tonight's last run, if it did not finish, is carried on
                cur.execute("select id from ml_runs where id = (select max(id) from ml_runs) and status in ('running', 'failed')"
                            " and (started_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date")
                r = cur.fetchone(); run_id = r and r[0]
            # a run killed before it finished (out of memory, the unit's time limit) left its row 'running': close it
            cur.execute("update ml_runs set status = 'failed', finished_at = now(), error = 'stopped without finishing' where status = 'running' and id is distinct from %s", (run_id,))
            if run_id:
                cur.execute("update ml_runs set status = 'running', finished_at = null, error = null where id = %s returning model_version", (run_id,))
                version = (cur.fetchone()[0] or version) + "-r%d" % run_id
                cur.execute("select firm_id, client_id, status, error, examples, predictions from ml_client_metrics where run_id = %s and status <> 'failed'", (run_id,))
                done = {(f, c): x for f, c, *x in cur.fetchall()}
                if TASKS_ON:
                    cur.execute("select firm_id, client_id, task from ml_task_metrics where run_id = %s and status <> 'failed'", (run_id,)); tdone = set(cur.fetchall())
                if SHARED_ON:
                    cur.execute("select 1 from ml_shared_metrics where run_id = %s", (run_id,)); shared_done = bool(cur.fetchone())
                log.info("run %s resumed: %d clients already learnt tonight", run_id, len(done))
            else:
                cur.execute("insert into ml_runs (model_version) values (%s) returning id", (version,))
                run_id = cur.fetchone()[0]
                version += "-r%d" % run_id
        conn.commit()
        log.info("run %s: %d clients%s", run_id, len(clients), " (dry run: nothing is written)" if a.dry_run else "")
        signal.signal(signal.SIGALRM, _alarm)
        for firm, client in clients:
            t0 = time.time()
            try:
                signal.alarm(a.client_seconds)
                prev, used, rows, lines, streak, nights = read_client(cur, firm, client)
                heads, ledgers, parking = read_heads(cur, firm, client) if SHARED_ON else (None, (), ())
                links = read_links(cur, firm, client) if SHARED_ON else None
                kinds, accs = read_groups(cur, firm, client) if GROUPS_ON else ({}, [])
                conn.commit()                                   # reads done: no transaction stays open while it trains
                rows, lst = clean_labels(rows, ledgers, parking, links)
                if (firm, client) in done:   # learnt earlier tonight (resumed run): only its counts for the shared model
                    st_, err_, ex_, pr_ = done[(firm, client)]; signal.alarm(0)
                    ok += 1; examples += ex_; predictions += pr_
                    if heads is not None:
                        sclients[(firm, client)] = shared_client(rows, heads, ssince)
                        skept[(firm, client)] = ({l: h for l, h in heads.items() if h}, Counter(r[1] for r in rows if heads.get(r[1])), [(r, f) for r, f in lines], err_ if st_ == "skipped" else None)
                    log.info("client %s: already learnt tonight (%s)", client, st_)
                    continue
                # its own live books only (book_match): never another client's ledgers, a parking one or a bank / cash account;
                # its own accounts only (the transfer rule: tag_own's copies, for the linear model alone)
                m, learned, preds = run_child(learn, (prev, *tag_own(rows, lines, accs, kinds), version, book_ledgers(ledgers, parking, kinds), own_accounts(kinds, accs)), a.client_mb, a.client_seconds)
                mm, mpreds, lin = None, [], m.pop("_lin", None)
                if (m.get("model") or {}).get("shadow"): log.info("client %s: %s", client, m["model"]["shadow"])
                if MODELS_ON and m.get("status") == "ok" and not (m.get("model") or {}).get("shadow"):   # the meaning model, shadow, in its own child (its memory apart)
                    t1 = time.time()
                    try:
                        mm, mpreds = run_child(learn_meaning, (rows, lines, "%s|%s" % (firm, client), None, lin), a.client_mb, a.client_seconds)
                    except MemoryError:
                        mm = {"status": "shadow_skipped: memory"}
                    except Exception as e:   # never fails the client: its numbers say why
                        mm = {"status": "failed: %s" % str(e)[:200]}
                    mm.setdefault("seconds", round(time.time() - t1, 1))
                m, learned, preds = finish(prev, streak, nights, m, learned, preds, mm=mm, mpreds=mpreds)
                m.setdefault("model", {})["labels"] = lst
                m.update(used, seconds=round(time.time() - t0, 2))
                if "filled" in m: m["model"]["filled"] = m.pop("filled")   # model->'filled' (no column for it)
                if not a.dry_run:
                    write(cur, run_id, firm, client, version, m, learned, preds)
                conn.commit()
                signal.alarm(0)
                ok += 1; examples += m["examples"]; predictions += len(preds)
                if heads is not None:   # the shared model's counts: this firm's, summed over its clients (never kept per client)
                    sclients[(firm, client)] = shared_client(rows, heads, ssince)
                    skept[(firm, client)] = ({l: h for l, h in heads.items() if h}, Counter(r[1] for r in rows if heads.get(r[1])), [(r, f) for r, f in lines],
                                             m.get("error") if m["status"] == "skipped" else None)
                log.info("client %s: %s%s, %d examples, top-1 %s, %d suggestions, %d learnt, peak %s MB", client, m["status"], " (%s)" % m["error"] if m.get("error") else "",
                         m["examples"], "%.2f" % m["all_top1"] if m.get("all_top1") is not None else "-", len(preds), len(learned), m.get("peak_mb"))
                report.append(dict({k: v for k, v in m.items() if k != "model"}, client=client, task="bank_ledger", learned=len(learned)))
            except Exception as e:   # one client's failure never stops the others
                signal.alarm(0)
                failed += 1
                err = "%s: %s" % (type(e).__name__, str(e)[:300])
                log.error("client %s failed: %s", client, err)
                report.append({"client": client, "status": "failed", "error": err})
                close(conn)          # a time box or a dropped connection can leave it unusable: start afresh
                conn = connect(dsn, a.dry_run); cur = conn.cursor()
                if not a.dry_run:
                    try:
                        cur.execute("insert into ml_client_metrics (run_id, firm_id, client_id, status, error, seconds) values (%s, %s, %s, 'failed', %s, %s)"
                                    " on conflict (run_id, firm_id, client_id) do update set (status, error, seconds) = (excluded.status, excluded.error, excluded.seconds)",
                                    (run_id, firm, client, err, round(time.time() - t0, 2)))
                        conn.commit()
                    except Exception as e2:
                        log.error("client %s: could not record the failure: %s", client, e2)
                        close(conn); conn = connect(dsn, a.dry_run); cur = conn.cursor()
        if SHARED_ON and not shared_done:   # the shared generic model, from every firm's counts; a failure here stops nothing else
            try:
                signal.alarm(a.client_seconds)
                sr = shared_run(cur, run_id, version, sclients, skept, a.dry_run)
                conn.commit(); signal.alarm(0)
                predictions += sr["predictions"]; report.append(sr)
                log.info("shared model: %s%s, %d patterns over %d heads from %d clients, holdout precision %s coverage %s, %d suggestions; cold start: %d of %d too-few-examples clients get suggestions; peak %s MB",
                         sr["status"], " (%s)" % sr["error"] if sr["error"] else "", sr["patterns"], sr["heads"], sr["clients"], sr["precision"], sr["coverage"], sr["predictions"],
                         sr["cold_served"], sr["cold_clients"], sr["peak_mb"])
            except Exception as e:
                signal.alarm(0); tfailed += 1
                err = "%s: %s" % (type(e).__name__, str(e)[:300])
                log.error("shared model failed: %s", err)
                report.append({"client": "(shared model)", "task": "shared", "status": "failed", "error": err})
                close(conn); conn = connect(dsn, a.dry_run); cur = conn.cursor()
            sclients = skept = None
        if TASKS_ON:   # every other task, client by client, one task after another (peak memory: one task's child at a time)
            cur.execute("select firm_id, client_id from ml_training_rows where task = any(%s) group by 1, 2 union select firm_id, client_id from ml_tally_history_clients() order by 1, 2", (TASKS,))
            tclients = cur.fetchall(); conn.commit()
            for firm, client in tclients:
                try:
                    _, tled, tpark = read_heads(cur, firm, client) if SHARED_ON else (None, (), ())
                    conn.commit()
                except Exception:
                    close(conn); conn = connect(dsn, a.dry_run); cur = conn.cursor(); tled, tpark = (), ()
                for task in TASKS:
                    if (firm, client, task) in tdone: tasks_ok += 1; continue   # learnt earlier tonight (resumed run)
                    t0 = time.time()
                    try:
                        signal.alarm(a.client_seconds)
                        rows, items, used, tprev, tstreak = read_task(cur, firm, client, task)
                        conn.commit()
                        rows, tst = clean_labels(rows, tled, tpark) if task in LEDGER_TASKS else (rows, None)
                        rows, nlaw = law_labels(rows, LAW) if task == "gst_rate" else (rows, 0)
                        m, preds = run_child(learn_task, (task, rows, items, version, tprev, tstreak), a.client_mb, a.client_seconds)
                        if tst: m.setdefault("model", {})["labels"] = tst
                        if task in LAW_TASKS:   # the morning report's counters (section: law)
                            m["model"] = dict({"law_overrides": 0, "cold_start_served": 0}, **(m.get("model") or {}), law=LAW.status, labels_excluded_by_law=nlaw)
                        m.update(used, seconds=round(time.time() - t0, 2))
                        if not a.dry_run:
                            write_task(cur, run_id, firm, client, task, version, m, preds)
                        conn.commit()
                        signal.alarm(0)
                        examples += m["examples"]; predictions += len(preds); tasks_ok += 1
                        log.info("client %s %s: %s%s, %d examples, top-1 %s, %d suggestions, peak %s MB", client, task, m["status"], " (%s)" % m["error"] if m.get("error") else "",
                                 m["examples"], "%.2f" % m["all_top1"] if m.get("all_top1") is not None else "-", len(preds), m.get("peak_mb"))
                        report.append(dict({k: v for k, v in m.items() if k != "model"}, client=client))
                    except Exception as e:   # one task failing never stops the others
                        signal.alarm(0)
                        tfailed += 1
                        err = "%s: %s" % (type(e).__name__, str(e)[:300])
                        log.error("client %s %s failed: %s", client, task, err)
                        report.append({"client": client, "task": task, "status": "failed", "error": err})
                        close(conn); conn = connect(dsn, a.dry_run); cur = conn.cursor()
                        if not a.dry_run:
                            try:
                                cur.execute("insert into ml_task_metrics (run_id, firm_id, client_id, task, status, error, seconds) values (%s, %s, %s, %s, 'failed', %s, %s)"
                                            " on conflict (run_id, firm_id, client_id, task) do update set (status, error, seconds) = (excluded.status, excluded.error, excluded.seconds)",
                                            (run_id, firm, client, task, err, round(time.time() - t0, 2)))
                                conn.commit()
                            except Exception as e2:
                                log.error("client %s %s: could not record the failure: %s", client, task, e2)
                                close(conn); conn = connect(dsn, a.dry_run); cur = conn.cursor()
        status = "ok" if not failed and not tfailed else "partial" if ok or tasks_ok else "failed"
        reason = "; ".join(([("%d client(s) failed; see ml_client_metrics" % failed)] if failed else []) + ([("%d task(s) failed; see ml_task_metrics" % tfailed)] if tfailed else []) + ([a.note] if a.note else [])) or None
    except BaseException as e:
        reason = "%s: %s" % (type(e).__name__, str(e)[:300])
        log.error("run %s stopped: %s", run_id, reason)
        raise
    finally:
        signal.alarm(0)
        if run_id is not None:   # the run row is always closed, whatever stopped it
            try:
                close(conn); conn = connect(dsn, False); cur = conn.cursor()
                cur.execute("update ml_runs set finished_at = now(), status = %s, clients_ok = %s, clients_failed = %s, examples = %s, predictions = %s, error = %s where id = %s",
                            (status, ok, failed, examples, predictions, reason, run_id))
                conn.commit()
            except Exception as e:
                log.error("run %s: could not close the run row: %s", run_id, e)
        close(conn)
    if a.dry_run:
        print(json.dumps({"status": status, "clients": report}, indent=1, default=str))
    log.info("run %s: %s (%d ok, %d failed, %d suggestions)", run_id, status, ok, failed, predictions)
    return 0 if status == "ok" else 1


if __name__ == "__main__":
    sys.exit(nightly(sys.argv[1:]))
