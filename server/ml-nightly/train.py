#!/usr/bin/env python3
"""FinCom nightly learning job (ML phase 1, shadow mode; migration 249).

For each client: read its labelled bank lines (ml_training_rows; never Suspense, undo, ignore or reject; and, with migration
252, its own past bank entries read from Tally, ml_tally_history_rows), train one model on
that client's lines only, score it on the last 20% by date, and write what it would suggest for the client's open bank lines
(ml_predictions), how right it was (ml_client_metrics), and what it learnt since the last run (ml_learned). Nothing changes
in the app's lines. One client failing, running past its time box or losing the connection never stops the others.
With migration 256, every other task too (TASKS: purchase and sales ledger, GST rate, TDS section, pay head, Schedule III
head, 2B match, card ledger), each a small model of its own (TaskModel), trained per client one task after another in the
same bounded child process, from the client's ml_training_rows and its own Tally history, into their own tables
(ml_task_metrics, ml_task_predictions; the bank's are untouched). A task whose labels cannot yet be trusted to suggest
(SUGGEST) is trained and measured only: no suggestions, no coverage at 98%.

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
from sklearn.feature_extraction import DictVectorizer
from sklearn.feature_extraction.text import HashingVectorizer, TfidfTransformer
from sklearn.linear_model import SGDClassifier

log = logging.getLogger("fincom-ml")
MIN_EXAMPLES = 30          # fewer: the client is skipped (too little to learn from)
MIN_LEDGER = 3            # a ledger with fewer examples trains as OTHER, which is never suggested
OTHER = "(other: rare ledgers)"
BUDGET_MB = 400            # the model's estimated size; above it the features shrink, then the client is skipped
CLIENT_MB = 1000           # address space a client's child process may add (RLIMIT_AS); the unit's MemoryMax is 1500M
TARGET = 0.98              # auto-fill only at >= 98% certainty (shadow mode: measured, never done)
HISTORY = False            # set in main: ml_tally_history_rows (migration 252) is there
TASKS_ON = False           # set in main: ml_task_history_rows (migration 256) is there
TASKS = ["purchase_ledger", "sales_ledger", "gst_rate", "tds_section", "payroll_head", "schedule3", "gstr2b_match", "card_ledger"]
# suggestions written only where the labels teach the right thing: gst_rate until its holdout is shown not to leak, schedule3
# (its labels are a rule on the input itself), payroll_head (the input is the label), tds_section and 2B until people's
# own examples come in, card_ledger until it has its own model
SUGGEST = {"purchase_ledger": True, "sales_ledger": True}
SUSPENSE = re.compile(r"suspense", re.I)   # belt and braces: the view already drops rows flagged is_suspense
COLS = {"status": None, "error": None, "examples": 0, "holdout": 0, "repeat_n": 0, "repeat_top1": None, "all_top1": None, "all_top3": None,
        "coverage98": None, "threshold98": None, "drift": False, "drift_why": None, "used_lines": 0, "used_accepted": 0, "used_changed": 0,
        "used_autofill": 0, "used_autofill_right": 0, "predictions": 0, "seconds": None}   # ml_client_metrics, with the defaults written


def pkey(f):
    return str(f.get("key") or f.get("upi") or "").strip().lower()


def clean(narr):
    n = re.sub(r"\d{3,}", " ", str(narr or "").lower())          # reference numbers say nothing about the ledger
    return re.sub(r"\s+", " ", re.sub(r"[^a-z@. ]+", " ", n)).strip()


def meta(f):
    amt, d = abs(float(f.get("amt") or 0)), f.get("dir") or "in"
    m = {"dir=" + d: 1, "amt=%d" % int(math.log10(amt + 1) * 2): 1, "mode=" + str(f.get("mode") or ""): 1}
    if amt and amt % 1000 == 0: m["round"] = 1
    if pkey(f): m["pk=%s|%s" % (pkey(f), d)] = 3                   # the party is the strongest signal
    return m


class TooLarge(Exception):
    pass


class Model:
    """Hashed char n-grams (TF-IDF) of the narration + amount bucket, direction and party key, into a linear model (one
    weight row per ledger, so memory is ledgers x features: estimated before fitting, features shrunk to fit BUDGET_MB),
    blended with the party's own history (a party booked the same way before leans hard to that ledger)."""
    def fit(self, F, y):
        n = Counter(y)
        if sum(1 for l, c in n.items() if c >= MIN_LEDGER) >= 2:   # rare ledgers pool into OTHER, never suggested
            y = [l if n[l] >= MIN_LEDGER else OTHER for l in y]
        self.dv = DictVectorizer()
        M = self.dv.fit_transform([meta(f) for f in F])
        k = len(set(y))
        for bits in range(18, 11, -1):   # SGD one-vs-rest: coef plus about one working copy, float64
            if k * ((1 << bits) + M.shape[1]) * 8 * 2 <= BUDGET_MB * 2**20: break
        else:
            raise TooLarge("too large tonight (%d ledgers)" % k)
        self.bits = bits
        self.hv = HashingVectorizer(analyzer="char_wb", ngram_range=(3, 5), n_features=1 << bits, alternate_sign=False, norm=None)
        self.tf = TfidfTransformer(sublinear_tf=True)
        X = hstack([self.tf.fit_transform(self.hv.transform([clean(f.get("narr")) for f in F])), M]).tocsr()
        self.lr = SGDClassifier(loss="modified_huber", alpha=1e-5, max_iter=30, tol=1e-3, random_state=0).fit(X, y)
        self.classes = list(self.lr.classes_)
        self.hist = {}
        for f, l in zip(F, y):
            if pkey(f) and l != OTHER: self.hist.setdefault(pkey(f) + "|" + (f.get("dir") or "in"), Counter())[l] += 1
        return self

    def proba(self, F):
        X = hstack([self.tf.transform(self.hv.transform([clean(f.get("narr")) for f in F])), self.dv.transform([meta(f) for f in F])]).tocsr()
        P, idx = self.lr.predict_proba(X), {c: i for i, c in enumerate(self.classes)}
        for i, f in enumerate(F):
            h = self.hist.get(pkey(f) + "|" + (f.get("dir") or "in"))
            if h:
                n, hp = sum(h.values()), np.zeros(len(self.classes))
                for l, c in h.items(): hp[idx[l]] = c / n
                w = n / (n + 1)
                P[i] = (1 - w) * P[i] + w * hp
        if OTHER in idx:   # OTHER is never an answer: its share goes to the real ledgers
            P[:, idx[OTHER]] = 0
            s = P.sum(axis=1, keepdims=True); P = np.divide(P, s, out=P, where=s > 0)
        return P


def cover98(p, ok):
    """The lowest certainty t at which every line with certainty >= t (ties included) was >= 98% right, at least 20 of them,
    and their share. Measured on the holdout it was chosen on, so optimistic; used_autofill_right is the next night's check."""
    o = np.argsort(-p)
    ps, k = p[o], np.arange(1, len(p) + 1)
    prec = np.cumsum(ok[o]) / k
    ends = np.r_[ps[1:] != ps[:-1], True]           # only the last line of a run of equal certainties is a valid cut
    good = np.where(ends & (prec >= TARGET) & (k >= 20))[0]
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


def evaluate(F, y, cut):
    """Scores a model trained on the first 80% (by date) on the last 20%: repeat entries (party seen before) vs all."""
    mdl = Model().fit(F[:cut], y[:cut])
    P, truth = mdl.proba(F[cut:]), np.array(y[cut:])
    cls = np.array(mdl.classes)
    top = cls[np.argsort(-P, axis=1)[:, :3]]
    ok1, ok3 = top[:, 0] == truth, (top == truth[:, None]).any(axis=1)
    seen = {pkey(f) for f in F[:cut] if pkey(f)}
    rep = np.array([bool(pkey(f)) and pkey(f) in seen for f in F[cut:]])
    t, cov = cover98(P.max(axis=1), ok1)
    return {"holdout": len(truth), "repeat_n": int(rep.sum()), "repeat_top1": float(ok1[rep].mean()) if rep.any() else None,
            "all_top1": float(ok1.mean()), "all_top3": float(ok3.mean()), "threshold98": t, "coverage98": float(cov)}


def read_client(cur, firm, client):
    """Everything one client needs from the database, read before training (so no transaction stays open while it trains)."""
    cur.execute("select model, threshold98 from ml_client_metrics where firm_id = %s and client_id = %s and status = 'ok' order by run_id desc limit 1", (firm, client))
    r = cur.fetchone()
    prev, thr = (r[0], r[1]) if r else (None, None)
    # where last run's suggestions were used: decided by a person since (shadow mode: never auto-filled)
    cur.execute("""select count(*), count(*) filter (where t.label = p.ledger), count(*) filter (where t.label <> p.ledger),
                          count(*) filter (where p.certainty >= coalesce(%s, 2)), count(*) filter (where p.certainty >= coalesce(%s, 2) and t.label = p.ledger)
                     from ml_predictions p join ml_training_rows t on t.firm_id = p.firm_id and t.client_id = p.client_id
                      and t.task = 'bank_ledger' and t.item_ref = p.item_ref and t.decided_at > p.created_at
                    where p.firm_id = %s and p.client_id = %s""", (thr, thr, firm, client))
    used = dict(zip(["used_lines", "used_accepted", "used_changed", "used_autofill", "used_autofill_right"], cur.fetchone()))
    cur.execute("select features, label, event, decided_at, item_ref from ml_training_rows where firm_id = %s and client_id = %s and task = 'bank_ledger'", (firm, client))
    rows = cur.fetchall()
    if HISTORY:   # the client's own past Tally bank entries (migration 252), the same shape
        cur.execute("select features, label, event, decided_at, item_ref from ml_tally_history_rows(%s, %s)", (firm, client))
        rows += cur.fetchall()
    rows = [r for r in rows if r[1] and not SUSPENSE.search(r[1])]
    cur.execute("select item_ref, features from ml_open_bank_lines(%s, %s)", (firm, client))
    return prev, used, rows, cur.fetchall()


def learn(prev, rows, lines, version):
    """One client, from what read_client gave: (metrics, learned items, predictions). Touches no database."""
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
    if got[0] != "ok": raise MemoryError(got[1]) if got[1].startswith("MemoryError") else RuntimeError(got[1])
    return got[1]


def _learn(prev, rows, lines, version):
    rows = sorted(rows, key=lambda r: (str((r[0] or {}).get("date") or "")[:10] or r[3].date().isoformat(), r[3]))
    F, y = [r[0] or {} for r in rows], [r[1] for r in rows]
    m = {"examples": len(rows)}
    if len(rows) < MIN_EXAMPLES or len(set(y)) < 2:
        return dict(m, status="skipped", error="too few examples (%d)" % len(rows) if len(rows) < MIN_EXAMPLES else "one ledger only"), [], []
    cut = int(len(rows) * 0.8)
    if len(set(y[:cut])) >= 2:
        m.update(evaluate(F, y, cut))
    else:
        m["error"] = "not evaluated: one ledger only in the first 80% by date"
    m["status"] = "ok"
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
    if not lines:   # no open line found: score the recent examples' lines, so the run still shows what it would say
        lines, open_line = [(r[4], r[0] or {}) for r in rows[-200:]], False
    preds = []
    P, cls = mdl.proba([l[1] or {} for l in lines]), np.array(mdl.classes)
    for (ref, _), p in zip(lines, P):
        o = [j for j in np.argsort(-p) if cls[j] != OTHER][:3]
        preds.append((ref, str(cls[o[0]]), float(p[o[0]]), [{"ledger": str(cls[j]), "p": round(float(p[j]), 4)} for j in o], open_line))
    m.update(predictions=len(preds), model={"version": version, "patterns": pats, "ledgers": len(mdl.classes), "unseen": unseen,
                                            "all_top1": m.get("all_top1"), "open_lines": open_line})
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


def learn_task(task, rows, items, version):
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
            if suggest:   # (a task that does not suggest has no auto-fill level: none is measured)
                t, cov = cover98(P.max(axis=1), ok1)
                m.update(threshold98=t, coverage98=float(cov))
        else:
            m["error"] = "not evaluated: one label only in the first 80% by date"
        mdl, preds = TaskModel().fit(F, y), []
        if items and suggest:   # only where an open source exists (draft bills, open invoices); never the examples
            P, cls = mdl.proba([f or {} for _, f in items]), np.array(mdl.classes)
            for (ref, _), p in zip(items, P):
                o = [j for j in np.argsort(-p) if cls[j] != OTHER][:3]
                preds.append((ref, str(cls[o[0]]), float(p[o[0]]), [{"ledger": str(cls[j]), "p": round(float(p[j]), 4)} for j in o]))
    except TooLarge as e:
        return dict(m, status="skipped", error=str(e)), []
    m.update(status="ok", suggest=suggest, predictions=len(preds), model={"version": version, "task": task, "labels": len(mdl.classes), "all_top1": m.get("all_top1")})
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
    cur.execute("select threshold98 from ml_task_metrics where firm_id = %s and client_id = %s and task = %s and status = 'ok' order by run_id desc limit 1", (firm, client, task))
    r = cur.fetchone()
    cur.execute("""select count(*), count(*) filter (where t.label = p.ledger), count(*) filter (where t.label <> p.ledger),
                          count(*) filter (where p.certainty >= coalesce(%s, 2)), count(*) filter (where p.certainty >= coalesce(%s, 2) and t.label = p.ledger)
                     from ml_task_predictions p join ml_training_rows t on t.firm_id = p.firm_id and t.client_id = p.client_id
                      and t.task = p.task and t.item_ref = p.item_ref and t.decided_at > p.created_at
                    where p.firm_id = %s and p.client_id = %s and p.task = %s""", (r and r[0], r and r[0], firm, client, task))
    used = dict(zip(["used_lines", "used_accepted", "used_changed", "used_autofill", "used_autofill_right"], cur.fetchone()))
    return rows, items, used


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
    ok = failed = examples = predictions = tasks_ok = 0
    report = []
    try:
        global HISTORY, TASKS_ON   # migration 252 not run yet: learn from ml_training_rows alone (256 not run: the bank only)
        cur.execute("select to_regprocedure('public.ml_tally_history_rows(uuid,text)') is not null, to_regprocedure('public.ml_task_history_rows(uuid,text,text)') is not null")
        HISTORY, TASKS_ON = cur.fetchone()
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
                prev, used, rows, lines = read_client(cur, firm, client)
                conn.commit()                                   # reads done: no transaction stays open while it trains
                m, learned, preds = run_child(learn, (prev, rows, lines, version), a.client_mb, a.client_seconds)
                m.update(used, seconds=round(time.time() - t0, 2))
                if not a.dry_run:
                    write(cur, run_id, firm, client, version, m, learned, preds)
                conn.commit()
                signal.alarm(0)
                ok += 1; examples += m["examples"]; predictions += len(preds)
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
        if TASKS_ON:   # every other task, client by client, one task after another (peak memory: one task's child at a time)
            cur.execute("select firm_id, client_id from ml_training_rows where task = any(%s) group by 1, 2 union select firm_id, client_id from ml_tally_history_clients() order by 1, 2", (TASKS,))
            tclients = cur.fetchall(); conn.commit()
            for firm, client in tclients:
                for task in TASKS:
                    t0 = time.time()
                    try:
                        signal.alarm(a.client_seconds)
                        rows, items, used = read_task(cur, firm, client, task)
                        conn.commit()
                        m, preds = run_child(learn_task, (task, rows, items, version), a.client_mb, a.client_seconds)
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
                        failed += 1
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
        status = "ok" if not failed else "partial" if ok or tasks_ok else "failed"
        reason = "%d client(s) failed; see ml_client_metrics (a task counts as one: ml_task_metrics)" % failed if failed else None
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
