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
worse than the last good one (rollback_why) is recorded 'rolled_back' and the last good one's suggestions stay.

  python3 train.py               the nightly run (DSN from FINCOM_ML_DSN, else the file /etc/fincom-ml/env)
  python3 train.py --dry-run     reads only and prints the metrics; writes nothing (also with FINCOM_ML_DRYRUN=1)
Exit code: 0 when every client ran (or was skipped for too few examples), 1 when any failed, 2 with no database address.
"""
import argparse, hashlib, json, logging, math, multiprocessing, os, re, resource, signal, sys, time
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
HISTORY = False            # set in main: ml_tally_history_rows (migration 252) is there
TASKS_ON = False           # set in main: ml_task_history_rows (migration 256) is there
SHARED_ON = False          # set in main: ml_client_heads (migration 257) is there
SHARED_CLIENTS = 3         # a shared pattern needs this many different clients behind it (the owner's rule, 20-Dec-2026)
SHARED_MIN = 0.6           # and at least this share of its token's lines (smoothed) going to its head, to be suggested
VTYPES = ("Receipt", "Payment", "Contra")
AB = True                  # also score the model without the cleaned counterparty on the same holdout: model->'ab' {old, new}
ROLLBACK_ON = False        # set in main: 257 is there (its status 'rolled_back')
ROLLBACK_TOP1 = 0.03       # tonight's holdout top-1 more than 3 points under the last good model's: keep the last good one
ROLLBACK_MAX = 3           # but never more than 3 nights in a row (then the newer data wins, flagged as drift)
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
SUSPENSE = re.compile(r"suspense", re.I)   # belt and braces: the view already drops rows flagged is_suspense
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
           "ahmedabad jaipur thane andheri retail stores store online".split())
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
        self.lr = SGDClassifier(loss="modified_huber", alpha=1e-5, max_iter=30, tol=1e-3, random_state=0).fit(X, y)
        del X
        self.classes = list(self.lr.classes_)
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
        P = D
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
                if run >= 3 and last != OTHER:
                    w = 0.95 if run == sum(cnt.values()) else 0.7
                    P[i] *= 1 - w; P[i, idx[last]] += w
        if OTHER in idx:   # OTHER is never an answer: its share goes to the real ledgers
            P[:, idx[OTHER]] = 0
            s = P.sum(axis=1, keepdims=True); P = np.divide(P, s, out=P, where=s > 0)
        # Z: margin gap; the weakest share any seen key gave the top ledger (1 if none), keys short of it, keys seen; then per
        # kind of key: seen, share, its run (if the top ledger was its last), log times booked to the top ledger, and elsewhere
        Z = np.zeros((len(F), 4 + 5 * len(KINDS)))
        Z[:, 0], Z[:, 1] = gap, 1
        best = np.array(self.classes, dtype=object)[P.argmax(axis=1)] if len(F) else []
        for i, (k, b) in enumerate(zip(ks, best)):
            for j, t in enumerate(KINDS):
                e = self.mem.get(k.get(t, ""))
                if e:
                    tot = sum(e[2].values())
                    sh = e[2].get(b, 0) / tot
                    Z[i, 4 + 5 * j: 9 + 5 * j] = 1, sh, min(e[1], 10) / 10 if e[0] == b else 0, math.log1p(e[2].get(b, 0)), math.log1p(tot - e[2].get(b, 0))
                    Z[i, 1] = min(Z[i, 1], sh); Z[i, 2] += sh < 1; Z[i, 3] += 1
        return P, Z

    def proba(self, F):
        P, Z = self.score(F)   # the top certainty becomes how often it was right (never 98% uncalibrated); the others scale with it
        top = P.max(axis=1)
        c = self.cal.predict(Z) if self.cal is not None else np.minimum(top, TARGET - 0.001)
        P *= np.divide(c, top, out=np.zeros_like(top), where=top > 0)[:, None]
        return P


class Calibrator:
    """From the numbers about a line's top ledger (Z) to how often such a line was right, fitted on lines the model never
    trained on: a logistic regression, then isotonic. A line reads >= 98% only if its payee (party key, name or UPI
    handle) was booked to its top ledger 3+ times and >= 90% of the time (a nameless BY CLG 123456 AXIS, or a payee
    booked two ways, never auto-fills), and its score is at or above t: the lowest at which such calibration lines from
    there up were >= 98% right at 90% confidence (Clopper-Pearson lower bound), so a small or lucky group never
    auto-fills: 98% needs at least 114 right in a row."""
    def __init__(self, Z, ok):
        ok = ok.astype(float)
        self.lr = LogisticRegression(max_iter=500).fit(Z, ok) if 0 < ok.sum() < len(ok) else None
        s = self.s(Z)
        self.iso = IsotonicRegression(y_min=0, y_max=1, out_of_bounds="clip").fit(s, ok)
        e = self.sure(Z)
        o = np.argsort(-s[e])
        ss, k, n = s[e][o], np.cumsum(ok[e][o]), np.arange(1, e.sum() + 1)
        lb = np.where(k > 0, beta.ppf(1 - CONF, np.maximum(k, 1), n - k + 1), 0)
        good = np.where(np.r_[ss[1:] != ss[:-1], True] & (lb >= TARGET))[0]   # never split a tie
        self.t = ss[good[-1]] if len(good) else np.inf

    def sure(self, Z):
        j = np.array([4 + 5 * KINDS.index(t) for t in ("pk", "cp", "h", "ct")])
        return ((Z[:, j + 1] >= 0.9) & (Z[:, j + 3] >= math.log(4) - 1e-9)).any(axis=1)

    def s(self, Z):
        return self.lr.predict_proba(Z)[:, 1] if self.lr is not None else Z[:, 1]

    def predict(self, Z):
        if not len(Z): return np.zeros(0)
        s = self.s(Z); p = self.iso.predict(s)
        return np.where(self.sure(Z) & (s >= self.t), np.maximum(p, TARGET), np.minimum(p, TARGET - 0.001))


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
    cls, ps, Zs, tops = np.array(mdl.classes), [], [], []
    for i in range(b, c, CHUNK):
        P, Z = mdl.score(F[i:min(i + CHUNK, c)])
        o = np.argsort(-P, axis=1)[:, :3]
        ps.append(P.max(axis=1)); Zs.append(Z); tops.append(cls[o])
    truth, top = np.array(y[b:c]), np.vstack(tops)
    return mdl, np.concatenate(ps), np.vstack(Zs), top[:, 0] == truth, (top == truth[:, None]).any(axis=1)


def evaluate(F, y, cut):
    """Scores a model trained on the first 80% (by date) on the last 20%: repeat entries (party seen before) vs all, and
    at98: the share of the last 20% at a calibrated certainty >= 98% and how often it was right there. Honest: that
    calibration was fitted on two earlier windows (48-64% and 64-80% by date, each scored by a model trained on all
    before it), never on the lines it is measured on. Also returns cal for the final model, fitted on the two most
    recent windows (64-80% and the last 20%)."""
    c1, c2, cal, Zs, oks = int(cut * 0.6), int(cut * 0.8), None, [], []
    for a, b in ((c1, c2), (c2, cut)):
        if b - a >= 10 and len(set(y[:a])) >= 2:
            _, _, Z, ok, _ = scored(F, y, 0, a, b)
            Zs.append(Z); oks.append(ok)
    if sum(map(len, oks)) >= 20: cal = Calibrator(np.vstack(Zs), np.concatenate(oks))
    mdl, p, Z, ok1, ok3 = scored(F, y, 0, cut, len(F))
    del mdl
    pc = cal.predict(Z) if cal is not None else np.minimum(p, TARGET - 0.001)   # as Model.proba: never 98% uncalibrated
    seen = {pkey(f) for f in F[:cut] if pkey(f)}
    rep = np.array([bool(pkey(f)) and pkey(f) in seen for f in F[cut:]])
    t, cov = cover98(pc, ok1)
    at, raw = pc >= TARGET, p >= TARGET
    return {"holdout": len(ok1), "repeat_n": int(rep.sum()), "repeat_top1": float(ok1[rep].mean()) if rep.any() else None,
            "all_top1": float(ok1.mean()), "all_top3": float(ok3.mean()), "threshold98": t, "coverage98": float(cov),
            "at98": {"n": int(at.sum()), "coverage": round(float(at.mean()), 4), "accuracy": round(float(ok1[at].mean()), 4) if at.any() else None,
                     "calibrated": cal is not None, "raw_coverage": round(float(raw.mean()), 4), "raw_accuracy": round(float(ok1[raw].mean()), 4) if raw.any() else None},
            "cal": Calibrator(np.vstack(Zs[-1:] + [Z]), np.concatenate(oks[-1:] + [ok1]))}


def read_client(cur, firm, client):
    """Everything one client needs from the database, read before training (so no transaction stays open while it trains)."""
    cur.execute("select model, threshold98, run_id from ml_client_metrics where firm_id = %s and client_id = %s and status = 'ok' order by run_id desc limit 1", (firm, client))
    r = cur.fetchone()
    prev, thr = (r[0], r[1]) if r else (None, None)   # the last good model (a night rolled back is never it)
    cur.execute("select count(*) from ml_client_metrics where firm_id = %s and client_id = %s and status = 'rolled_back' and run_id > %s", (firm, client, r[2] if r else 0))
    streak = cur.fetchone()[0]
    # where last run's suggestions were used: decided by a person since (shadow mode: never auto-filled)
    cur.execute("""select count(*), count(*) filter (where t.label = p.ledger), count(*) filter (where t.label <> p.ledger),
                          count(*) filter (where p.certainty >= greatest(coalesce(%s, 2), %s)), count(*) filter (where p.certainty >= greatest(coalesce(%s, 2), %s) and t.label = p.ledger)
                     from ml_predictions p join ml_training_rows t on t.firm_id = p.firm_id and t.client_id = p.client_id
                      and t.task = 'bank_ledger' and t.item_ref = p.item_ref and t.decided_at > p.created_at
                    where p.firm_id = %s and p.client_id = %s""", (thr, TARGET, thr, TARGET, firm, client))
    used = dict(zip(["used_lines", "used_accepted", "used_changed", "used_autofill", "used_autofill_right"], cur.fetchone()))
    cur.execute("select features, label, event, decided_at, item_ref from ml_training_rows where firm_id = %s and client_id = %s and task = 'bank_ledger'", (firm, client))
    rows = cur.fetchall()
    if HISTORY:   # the client's own past Tally bank entries (migration 252), the same shape
        cur.execute("select features, label, event, decided_at, item_ref from ml_tally_history_rows(%s, %s)", (firm, client))
        rows += cur.fetchall()
    rows = [r for r in rows if r[1] and not SUSPENSE.search(r[1])]
    cur.execute("select item_ref, features from ml_open_bank_lines(%s, %s)", (firm, client))
    return prev, used, rows, cur.fetchall(), streak


def learn(prev, rows, lines, version, streak=0):
    """One client, from what read_client gave: (metrics, learned items, predictions). Touches no database."""
    try:
        return _learn(prev, rows, lines, version, streak)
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
    if got[0] != "ok": raise MemoryError(got[1]) if got[1].startswith("MemoryError") else RuntimeError(got[1])
    return got[1]


def bydate(rows):
    return sorted(rows, key=lambda r: (str((r[0] or {}).get("date") or "")[:10] or r[3].date().isoformat(), r[3]))


def rollback_why(prev, m, streak=0, at98=True):
    """why tonight's model must not replace the last good one (prev: that one's model json), else None: its holdout top-1
    more than 3 points lower, or (at98) its >= 98% bucket under 98% right where the last good one's was >= 98%. Never a
    ROLLBACK_MAX-th night in a row (streak: nights rolled back since the last good one): then tonight's is kept."""
    if not prev or streak >= ROLLBACK_MAX: return None
    why = []
    if prev.get("all_top1") is not None and m.get("all_top1") is not None and m["all_top1"] < prev["all_top1"] - ROLLBACK_TOP1 - 1e-9:
        why.append("top-1 fell from %.1f%% to %.1f%%" % (prev["all_top1"] * 100, m["all_top1"] * 100))
    pa, na = ((prev.get("at98") or {}).get("accuracy"), (m.get("at98") or {}).get("accuracy")) if at98 else (None, None)
    if pa is not None and na is not None and pa >= TARGET and na < TARGET:
        why.append("accuracy at 98%% fell from %.1f%% to %.1f%%" % (pa * 100, na * 100))
    return "; ".join(why) or None


def _learn(prev, rows, lines, version, streak=0):
    rows = bydate(rows)
    m = {"examples": len(rows)}
    rows = rows[-MAX_LINES:]   # the most recent, in date order: keeps a very large client inside its time box
    F, y = [r[0] or {} for r in rows], [r[1] for r in rows]
    if len(rows) < MIN_EXAMPLES or len(set(y)) < 2:
        return dict(m, status="skipped", error="too few examples (%d)" % len(rows) if len(rows) < MIN_EXAMPLES else "one ledger only"), [], []
    cut = int(len(rows) * 0.8)
    if len(set(y[:cut])) >= 2:
        global CLEAN
        if AB:   # the same holdout without the cleaned counterparty (the model before 20-Dec-2026): the gain on real lines
            t0, CLEAN = time.time(), False
            try: o = evaluate(F, y, cut)
            finally: CLEAN = True
            ab_old = {"all_top1": o["all_top1"], "all_top3": o["all_top3"], "at98": o["at98"], "seconds": round(time.time() - t0, 1)}
            del o
        t0 = time.time()
        m.update(evaluate(F, y, cut))
        if AB: m["ab"] = {"old": ab_old, "new": {"all_top1": m["all_top1"], "all_top3": m["all_top3"], "at98": m["at98"], "seconds": round(time.time() - t0, 1)}}
    else:
        m["error"] = "not evaluated: one ledger only in the first 80% by date"
    m["status"] = "ok"
    cal = m.pop("cal", None)
    why = rollback_why(prev, m, streak) if ROLLBACK_ON else None
    if why:   # the last good model's suggestions stay (nothing is written over them); this night's numbers are recorded
        return dict(m, status="rolled_back", error="rolled back: " + why, model={"version": version, "all_top1": m.get("all_top1"), "at98": m.get("at98"), "ab": m.get("ab"),
                                                                              "rolled_back": why}), [], []
    pats = patterns(F, y, [r[2] for r in rows])
    old = (prev or {}).get("patterns") or {}
    learned = list(diff(old, pats)) if prev else [("new", k, l, None, s, n) for k, (l, n, s) in pats.items()]
    # drift: accuracy fell, many more new parties, or many patterns corrected at once ("practice changed?")
    why, unseen = [], (1 - m["repeat_n"] / m["holdout"]) if m.get("holdout") else None
    if prev and prev.get("all_top1") is not None and m.get("all_top1") is not None and m["all_top1"] < prev["all_top1"] - 0.05:
        why.append("accuracy fell from %.0f%% to %.0f%%" % (prev["all_top1"] * 100, m["all_top1"] * 100))
    if prev and prev.get("unseen") is not None and unseen is not None and unseen > prev["unseen"] + 0.15:
        why.append("new parties rose from %.0f%% to %.0f%% of lines" % (prev["unseen"] * 100, unseen * 100))
    if old and sum(1 for x in learned if x[0] == "corrected") > 0.1 * len(old):
        why.append("many patterns corrected at once: practice changed?")
    m.update(drift=bool(why), drift_why="; ".join(why) or None)
    # the final model learns from all of the client's lines and scores its open ones
    mdl, open_line = Model().fit(F, y), True
    mdl.cal = cal
    if not lines:   # no open line found: score the recent examples' lines, so the run still shows what it would say
        lines, open_line = [(r[4], r[0] or {}) for r in rows[-200:]], False
    preds = []
    cls = np.array(mdl.classes)
    for i in range(0, len(lines), CHUNK):
        for (ref, _), p in zip(lines[i:i + CHUNK], mdl.proba([l[1] or {} for l in lines[i:i + CHUNK]])):
            o = [j for j in np.argsort(-p) if cls[j] != OTHER][:3]
            preds.append((ref, str(cls[o[0]]), float(p[o[0]]), [{"ledger": str(cls[j]), "p": round(float(p[j]), 4)} for j in o], open_line))
    m.update(predictions=len(preds), model={"version": version, "patterns": pats, "ledgers": len(mdl.classes), "unseen": unseen,
                                            "all_top1": m.get("all_top1"), "open_lines": open_line,
                                            "at98": m.get("at98"), "ab": m.get("ab")})
    return m, learned, preds


def write(cur, run_id, firm, client, version, m, learned, preds):
    cols = list(COLS)
    cur.execute("insert into ml_client_metrics (run_id, firm_id, client_id, model, %s) values (%%s, %%s, %%s, %%s, %s)" % (", ".join(cols), ", ".join(["%s"] * len(cols))),
                [run_id, firm, client, Jsonb(m.get("model") or {})] + [m[c] if m.get(c) is not None else COLS[c] for c in cols])
    cur.executemany("insert into ml_learned (run_id, firm_id, client_id, kind, pattern, ledger, was_ledger, source, n) values (%s, %s, %s, %s, %s, %s, %s, %s, %s)",
                    [(run_id, firm, client) + tuple(x) for x in learned])
    if m["status"] != "ok": return
    cur.execute("delete from ml_predictions where firm_id = %s and client_id = %s", (firm, client))
    cur.executemany("insert into ml_predictions (firm_id, client_id, item_ref, ledger, certainty, top3, model_version, open_line, run_id) values (%s, %s, %s, %s, %s, %s, %s, %s, %s)",
                    [(firm, client, ref, l, p, Jsonb(top), version, op, run_id) for ref, l, p, top, op in preds])


# ---------- the shared generic model (migration 257): generic words -> canonical head, 3+ clients behind each pattern ----------
def stoks(narr, drop=frozenset()):
    """the generic words of a narration: parse's normalised text (numbers, references, handles and boilerplate gone), words
    of 3+ letters only, minus drop; and each two of them side by side"""
    w = parse(narr)[1].split()
    keep = [bool(re.fullmatch(r"[a-z]{3,}", t)) and t not in drop for t in w]
    return {t for t, k in zip(w, keep) if k} | {a + " " + b for a, b, ka, kb in zip(w, w[1:], keep, keep[1:]) if ka and kb}


def words(s):
    return set(re.findall(r"[a-z]+", str(s or "").lower()))


PARTY_MODES = ("upi", "neft", "rtgs", "imps", "ach", "card", "cash", "cheque", "transfer")   # their named counterparty is a party


def shared_client(rows, heads):
    """one client's labelled lines as counts by (token, dir, head or None) and (token, dir, head, vtype), and its holdout
    (the last 20% by date): their counts, and those lines as {(tokens, dir, head): n}. Before counting, client-identifying
    words go: its own ledger names' (but the heads' generic words), the line's UPI name, and the named counterparty of a
    UPI / NEFT / RTGS / IMPS / ACH / card / cash / cheque / transfer line (a party: a person, a vendor, a merchant);
    numbers, amounts and handles never get this far (stoks). A label with no head counts as None: in the share's
    denominator, never a pattern."""
    drop = set().union(*map(words, heads)) - GENERIC if heads else set()
    c, v, c20, hold = Counter(), Counter(), Counter(), Counter()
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
            if h and f.get("vtype") in VTYPES: v[(t, d, h, f["vtype"])] += 1
        if i >= cut and ts: hold[(frozenset(ts), d, h)] += 1
    return c, v, c20, hold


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


def shared_holdout(clients):
    """the shared model learnt from every client's first 80% by date, scored on their last 20%: (lines, coverage, precision)
    - of the holdout lines it suggests a head for (share >= SHARED_MIN), how many had that head (a line of no head: wrong)"""
    by = by_token(shared_patterns({k: (c - c20, v) for k, (c, v, c20, _) in clients.items()}))
    n = said = right = 0
    for _, _, _, hold in clients.values():
        for (ts, d, h), k in hold.items():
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
    cur.execute("select ledger, head from ml_client_heads(%s, %s)", (firm, client))
    return dict(cur.fetchall())


def shared_run(cur, run_id, version, clients, kept, dry):
    """learn the shared patterns from every client's counts, measure them (first 80% by date -> last 20%), and unless that
    is more than 3 points less precise than the last good shared model's (then its patterns and suggestions stay), write
    them (all at once), then each client's suggestions; a row in ml_shared_metrics either way. Returns a report row."""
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
        cur.execute("select count(*) from ml_shared_metrics where status = 'rolled_back' and run_id > %s", (r[1] if r else 0,))
        why = rollback_why(r and {"all_top1": r[0].get("precision")}, {"all_top1": hprec}, cur.fetchone()[0], at98=False)
        if why: m.update(status="rolled_back", error="rolled back: " + why.replace("top-1", "precision"))
        cur.execute("insert into ml_shared_metrics (run_id, status, error, patterns, clients, holdout, coverage, precision, predictions, cold_clients, cold_served, model)"
                    " values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)", (run_id, m["status"], m["error"], m["patterns"], m["clients"], hn, hcov, hprec,
                                                                             m["predictions"], m["cold_clients"], m["cold_served"], Jsonb({"version": version, "precision": hprec, "coverage": hcov})))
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


def learn_task(task, rows, items, version, prev=None, streak=0):
    """One client's one task, from read_task: (metrics, predictions). Touches no database; runs in run_child."""
    if task == "schedule3":   # a ledger has no date that matters: the holdout is a fixed hashed fifth, not the newest
        rows = sorted(rows, key=lambda r: hashlib.md5(str(r[4]).encode()).hexdigest())
    else:
        rows = sorted(rows, key=lambda r: (str((r[0] or {}).get("date") or "")[:10] or r[3].date().isoformat(), r[3], str(r[4])))
    F, y = [r[0] or {} for r in rows], [r[1] for r in rows]
    m, suggest = {"examples": len(rows), "task": task}, SUGGEST.get(task, False)
    if len(rows) < MIN_EXAMPLES or len(set(y)) < 2:
        return dict(m, status="skipped", error="too few examples (%d)" % len(rows) if len(rows) < MIN_EXAMPLES else "one label only"), []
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
        mdl, preds = TaskModel().fit(F, y), []
        if items and suggest:   # only where an open source exists (draft bills, open invoices); never the examples
            P, cls = mdl.proba([f or {} for _, f in items]), np.array(mdl.classes)
            for (ref, _), p in zip(items, P):
                o = [j for j in np.argsort(-p) if cls[j] != OTHER][:3]
                preds.append((ref, str(cls[o[0]]), min(float(p[o[0]]), TASK_CAP), [{"ledger": str(cls[j]), "p": round(min(float(p[j]), TASK_CAP), 4)} for j in o]))
    except TooLarge as e:
        return dict(m, status="skipped", error=str(e)), []
    m.update(status="ok", suggest=suggest, predictions=len(preds), model={"version": version, "task": task, "labels": len(mdl.classes), "all_top1": m.get("all_top1"),
                                                           "all_top3": m.get("all_top3"), "measured_on": "Tally history (the last 20% by date)", "certainty_cap": TASK_CAP})
    return m, preds


def read_task(cur, firm, client, task):
    """One task's examples (the client's own, never Suspense) and open items, read before training."""
    cur.execute("select features, label, event, decided_at, item_ref from ml_training_rows where firm_id = %s and client_id = %s and task = %s", (firm, client, task))
    rows = cur.fetchall()
    cur.execute("select features, label, event, decided_at, item_ref from ml_task_history_rows(%s, %s, %s)", (firm, client, task))
    rows = [r for r in rows + cur.fetchall() if r[1] and not SUSPENSE.search(r[1])]
    items = []
    if SUGGEST.get(task):
        cur.execute("select item_ref, features from ml_open_task_items(%s, %s, %s)", (firm, client, task))
        items = cur.fetchall()
    cur.execute("select threshold98, model, run_id from ml_task_metrics where firm_id = %s and client_id = %s and task = %s and status = 'ok' order by run_id desc limit 1", (firm, client, task))
    r = cur.fetchone()
    cur.execute("select count(*) from ml_task_metrics where firm_id = %s and client_id = %s and task = %s and status = 'rolled_back' and run_id > %s", (firm, client, task, r[2] if r else 0))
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
    cur.execute("insert into ml_task_metrics (run_id, firm_id, client_id, task, suggest, model, %s) values (%%s, %%s, %%s, %%s, %%s, %%s, %s)" % (", ".join(cols), ", ".join(["%s"] * len(cols))),
                [run_id, firm, client, task, bool(m.get("suggest")), Jsonb(m.get("model") or {})] + [m[c] if m.get(c) is not None else COLS[c] for c in cols])
    if m["status"] != "ok": return
    cur.execute("delete from ml_task_predictions where firm_id = %s and client_id = %s and task = %s", (firm, client, task))
    if not m.get("suggest"): return
    cur.executemany("insert into ml_task_predictions (firm_id, client_id, task, item_ref, ledger, certainty, top3, model_version, run_id) values (%s, %s, %s, %s, %s, %s, %s, %s, %s)",
                    [(firm, client, task, ref, l, p, Jsonb(top), version, run_id) for ref, l, p, top in preds])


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


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--dry-run", action="store_true", help="read only and print the metrics; write nothing")
    ap.add_argument("--client-seconds", type=int, default=600, help="time box for one client")
    ap.add_argument("--client-mb", type=int, default=CLIENT_MB, help="memory one client's child process may add (MB)")
    ap.add_argument("--env", default="/etc/fincom-ml/env")
    ap.add_argument("--no-ab", action="store_true", help="do not also score the model without the cleaned counterparty (model->'ab')")
    a = ap.parse_args(argv)
    a.dry_run = a.dry_run or os.environ.get("FINCOM_ML_DRYRUN") == "1"   # install.sh: a dry run inside the real unit's sandbox
    logging.basicConfig(stream=sys.stdout, level=logging.INFO, format="%(levelname)s %(message)s")   # journald under systemd
    dsn = os.environ.get("FINCOM_ML_DSN")
    if not dsn and os.path.exists(a.env):   # read here, not by systemd, so a password with quotes or $ needs no escaping
        for line in open(a.env):
            if line.startswith("FINCOM_ML_DSN="): dsn = line.split("=", 1)[1].strip()
    if not dsn:
        log.error("no database address: set FINCOM_ML_DSN, or put FINCOM_ML_DSN=postgresql://... in %s (paste install.sh again)", a.env)
        return 2
    conn = connect(dsn, a.dry_run)
    cur = conn.cursor()
    run_id, version, status, reason = None, "v1-" + time.strftime("%Y%m%d"), "failed", None
    ok = failed = tfailed = examples = predictions = tasks_ok = 0
    report = []
    try:
        global HISTORY, TASKS_ON, SHARED_ON, ROLLBACK_ON, AB   # migration 252 not run yet: learn from ml_training_rows alone (256 not run: the bank only; 257: no shared model)
        cur.execute("select to_regprocedure('public.ml_tally_history_rows(uuid,text)') is not null, to_regprocedure('public.ml_task_history_rows(uuid,text,text)') is not null,"
                    " to_regclass('public.ml_shared_metrics') is not null")
        HISTORY, TASKS_ON, SHARED_ON = cur.fetchone()
        ROLLBACK_ON, AB = SHARED_ON, not a.no_ab   # 257 allows the status rolled_back
        sclients, skept = {}, {}   # the shared model's counts per client; per client its heads, booked ledgers, open lines, own status
        cur.execute("select firm_id, client_id from ml_training_rows where task = 'bank_ledger' group by 1, 2"
                    + (" union select firm_id, client_id from ml_tally_history_clients()" if HISTORY else "") + " order by 1, 2")
        clients = cur.fetchall()
        if not a.dry_run:
            # a run killed before it finished (out of memory, the unit's time limit) left its row 'running': close it
            cur.execute("update ml_runs set status = 'failed', finished_at = now(), error = 'stopped without finishing' where status = 'running'")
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
                prev, used, rows, lines, streak = read_client(cur, firm, client)
                heads = read_heads(cur, firm, client) if SHARED_ON else None
                conn.commit()                                   # reads done: no transaction stays open while it trains
                m, learned, preds = run_child(learn, (prev, rows, lines, version, streak), a.client_mb, a.client_seconds)
                m.update(used, seconds=round(time.time() - t0, 2))
                if not a.dry_run:
                    write(cur, run_id, firm, client, version, m, learned, preds)
                conn.commit()
                signal.alarm(0)
                ok += 1; examples += m["examples"]; predictions += len(preds)
                if heads is not None:   # the shared model's counts: this firm's, summed over its clients (never kept per client)
                    sclients[(firm, client)] = shared_client(rows, heads)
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
                        cur.execute("insert into ml_client_metrics (run_id, firm_id, client_id, status, error, seconds) values (%s, %s, %s, 'failed', %s, %s)",
                                    (run_id, firm, client, err, round(time.time() - t0, 2)))
                        conn.commit()
                    except Exception as e2:
                        log.error("client %s: could not record the failure: %s", client, e2)
                        close(conn); conn = connect(dsn, a.dry_run); cur = conn.cursor()
        if SHARED_ON:   # the shared generic model, from every firm's counts; a failure here stops nothing else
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
                for task in TASKS:
                    t0 = time.time()
                    try:
                        signal.alarm(a.client_seconds)
                        rows, items, used, tprev, tstreak = read_task(cur, firm, client, task)
                        conn.commit()
                        m, preds = run_child(learn_task, (task, rows, items, version, tprev, tstreak), a.client_mb, a.client_seconds)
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
                                cur.execute("insert into ml_task_metrics (run_id, firm_id, client_id, task, status, error, seconds) values (%s, %s, %s, %s, 'failed', %s, %s)",
                                            (run_id, firm, client, task, err, round(time.time() - t0, 2)))
                                conn.commit()
                            except Exception as e2:
                                log.error("client %s %s: could not record the failure: %s", client, task, e2)
                                close(conn); conn = connect(dsn, a.dry_run); cur = conn.cursor()
        status = "ok" if not failed and not tfailed else "partial" if ok or tasks_ok else "failed"
        reason = "; ".join(([("%d client(s) failed; see ml_client_metrics" % failed)] if failed else []) + ([("%d task(s) failed; see ml_task_metrics" % tfailed)] if tfailed else [])) or None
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
    sys.exit(main())
