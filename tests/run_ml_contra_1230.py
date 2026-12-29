"""python3 run_ml_contra_1230.py - unit tests (no database) for the nightly job's 30-Dec-2026 bank improvements
(server/ml-nightly/train.py): the client's own money ledgers by their Tally groups (migration 300: ledger_kinds,
book_ledgers, own_accounts), each line's own account (tag_own), and a transfer between the client's own accounts
suggested as the other account (tag_pairs, acct_named, Model.rules), never on a line the >= 98% gate may pass, so that
bucket stays the model's line for line. Made-up data only."""
import datetime, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "server", "ml-nightly")); sys.path.insert(0, HERE)
import train

fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))

# 1. groups: the client's own money ledgers by Tally's reserved groups, anywhere up the chain
G = [("HDFC Bank 7032", "Bank Accounts", "Bank Accounts|Bank Accounts|Current Assets", "Current Assets"), ("Sweep in Credit 39758", "Kiosk Bank", "Kiosk Bank|Kiosk Bank|Bank Accounts|Current Assets", "Current Assets"),
     ("HDFC OD", "Bank OD A/c", "Bank OD A/c|Loans (Liability)", "Loans (Liability)"), ("Cash", "Cash-in-hand", "Cash-in-hand|", ""), ("Bank Guarantee HDFC", "Bank Guarantee", "Bank Guarantee|Investments", "Investments"),
     ("Petty Cash", "Petty Cash", "Petty Cash|Loans & Advances (Asset)|Current Assets", "Current Assets"), ("Electronic Cash Ledger", "Electronic Cash Ledger", "Electronic Cash Ledger|Duties & Taxes", "Current Liabilities"),
     ("Rent", "Indirect Expenses", "Indirect Expenses", "Indirect Expenses"), ("ICICI Bank", "", "", ""), ("HDFC Bank 4103", "My Banks", "My Banks", "")]
k = train.ledger_kinds(G)
ok({l for l, v in k.items() if v} == {"HDFC Bank 7032", "Sweep in Credit 39758", "HDFC OD", "Cash"} and "ICICI Bank" not in k and "HDFC Bank 4103" not in k,
   "ledger_kinds: Bank Accounts (also below a group of the client's own), Bank OD, Cash-in-hand; not Bank Guarantee, Petty Cash, the GST cash ledger; no group, or a chain not read (parent only): left out")
ok(train.book_ledgers([g[0] for g in G] + ["Kotak Current Account"], ["Rent"], k) == ["Petty Cash", "Electronic Cash Ledger"],
   "book_ledgers(kinds): own money ledgers out by group (Sweep in Credit, Cash), by name as before (ICICI Bank, HDFC Bank 4103, Bank Guarantee HDFC, Kotak Current Account), parking out")
ok(train.book_ledgers(["HDFC Bank", "Bank Charges", "Aryan Khanna"]) == ["Bank Charges", "Aryan Khanna"] and train.ledger_kinds(None) == {}, "   no groups (before migration 300): by name, as before")
ok(train.book_ledgers(["HDFC BANK LTD.", "Airtel Payment Bank", "TRF TO FD"], [], {"HDFC BANK LTD.": False, "Airtel Payment Bank": False, "TRF TO FD": True}) == [],
   "   a ledger named like a bank account stays out whatever its group (a loan or card ledger HDFC BANK LTD.), the group adds own ones (TRF TO FD)")
acc = [("ba1", "HDFC Bank 7032", "7032"), ("ba2", "ICICI Bank", "0682"), ("ba3", "", "1111"), ("ba4", "Kotak", "x12"), ("ba5", "SBI 2023-24", "")]
own = train.own_accounts(k, acc)
ok(own == {"HDFC Bank 7032": {"7032"}, "Sweep in Credit 39758": {"9758"}, "HDFC OD": set(), "Cash": set(), "ICICI Bank": {"0682"}, "Kotak": set(), "SBI 2023-24": set()},
   "own_accounts: own ledgers and every account's ledger, with the last 4 and the endings of numbers in the name, never a year (%s)" % own)

# 2. each line's own account
rows = [({"narr": "x"}, "Rent", "tally_history", None, "tally:b1:g1:HDFC Bank 7032"), ({"narr": "y"}, "Rent", "confirm", None, "ba2|2026-10-01|5|0|9|y"),
        ({"narr": "z"}, "Rent", "confirm", None, "zz|2026-10-01"), (None, "Rent", "confirm", None, "ba3|q")]
lines = [("ba1|2026-11-01|1", {"narr": "o"}), ("nobank", {"narr": "p"})]
r2, l2 = train.tag_own(rows, lines, acc, k)
ok([r[0].get("_own") for r in r2] == ["HDFC Bank 7032", "ICICI Bank", None, None] and [l[1].get("_own") for l in l2] == ["HDFC Bank 7032", None] and r2[0][0]["_vch"] == "b1:g1" and "_vch" not in r2[1][0],
   "tag_own: a Tally row's bank and voucher (its item_ref), an app line's account's ledger; unknown or no ledger: none")
ok("_own" not in rows[0][0] and "_own" not in lines[0][1] and r2[3][0] == {}, "   the inputs untouched (copies)")

# 3. the matching line on another own account: same amount the other way, same or next day, a UTR / IMPS number in common
def L(own_, d, dr, amt, narr, vch=None): return dict({"_own": own_, "date": "2026-10-%02d" % d, "dir": dr, "amt": amt, "narr": narr}, **({"_vch": vch} if vch else {}))
F = [L("HDFC Bank 7032", 5, "out", 50000, "IMPS/631716594467/SELF"), L("ICICI Bank", 6, "in", 50000, "MMT/IMPS/631716594467/FROM HDFC"),
     L("HDFC OD", 5, "in", 50000, "NEFT/998877665544/A CUSTOMER"),                    # a round sum with no reference in common: no pair
     L("HDFC Bank 7032", 9, "out", 20000, "TRF 777777777", "b:g1"), L("Cash", 9, "in", 20000, "TRF 777777777", "b:g1"),   # one Tally voucher's two sides: its own answer, never
     L("HDFC Bank 7032", 12, "out", 30000, "TRF 123456789"), L("ICICI Bank", 12, "in", 30000, "TRF 123456789"), L("Cash", 13, "in", 30000, "x 123456789"),   # two accounts: none
     L("HDFC Bank 7032", 20, "out", 40000, "TRF 555555555"), L("ICICI Bank", 23, "in", 40000, "TRF 555555555"),   # 3 days apart
     L("HDFC Bank 7032", 25, "out", 7000, "TRF 444444444"), L("HDFC Bank 7032", 25, "in", 7000, "TRF 444444444"),   # the same account (a reversal)
     L("Rent", 25, "in", 7000, "TRF 444444444"), {"narr": "TRF 444444444", "amt": 7000, "dir": "in", "date": "2026-10-25"},   # not an own account, no own: never
     L("HDFC Bank 7032", 27, "out", 9000, ""), L("ICICI Bank", 27, "in", 9000, ""),   # empty narrations: nothing in common
     L("HDFC Bank 7032", 28, "out", 8000, "UPI/9876543210/A"), L("ICICI Bank", 28, "in", 8000, "UPI/12345678/9876543210"),   # a mobile number in common: no pair
     L("HDFC Bank 7032", 29, "out", 6000, "TRF 20261229"), L("ICICI Bank", 29, "in", 6000, "TRF 20261229")]   # a date (8 digits) in common: no pair
train.tag_pairs(F, own)
ok([f.get("_pair") for f in F] == ["ICICI Bank", "HDFC Bank 7032", None, None, None, None, "HDFC Bank 7032", "HDFC Bank 7032"] + [None] * 12,
   "tag_pairs: a 9+ digit reference in common, the other way, within a day, one other own account; never one voucher's two sides, a mobile number or a date (%s)" % [f.get("_pair") for f in F])

# 4. an own account's number in the narration
an = lambda narr, o="HDFC Bank 7032": train.acct_named({"narr": narr, "_own": o}, own)
ok(an("TRF TO XXXXXXXX0682 SELF") == "ICICI Bank" and an("IFT/10210770682/AddMoney") == "ICICI Bank", "acct_named: another own account's last 4 ending a number")
ok(an("TRF FROM 7032") is None and an("0682 39758") is None and an("UPI/ABC") is None, "   the line's own account, two accounts, no number: none")

# 5. the model: a transfer line it cannot be sure of gets the other account, under 98%; a line the gate may pass is untouched
d0 = datetime.date(2026, 4, 1)
def line(i, narr, amt=1000, key="", o="HDFC Bank 7032", dr="out"):
    return {"narr": narr, "amt": amt + i, "dir": dr, "key": key, "date": (d0 + datetime.timedelta(days=i)).isoformat(), "_own": o}
Fm, ym = [], []
for i in range(160):
    p = i % 4
    Fm.append(line(i, "UPI/%d/PAYEE%s SHOP/x%d@ybl" % (i, "ABCD"[p], p), key="upi:x%d" % p)); ym.append(["Rent", "Staff Welfare", "Office Expenses", "Conveyance"][p])
new = [dict(line(300, "IMPS/631716594467/SALESIFY/AddMoney"), _pair="ICICI Bank"),                   # never seen, the pair: ICICI Bank
       dict(line(301, "UPI/9/PAYEEA SHOP/x0@ybl", key="upi:x0"), _pair="ICICI Bank"),               # Rent's payee 40 times: sure, untouched
       line(302, "NEFT/12345/SELF TRANSFER/XXXX0682"),                                               # a self-transfer word and ICICI's number
       dict(line(303, "IMPS/7/SALESIFY"), _pair="HDFC Bank 7032")]                                   # its own account: never
train.OWN = {}
m0 = train.Model().fit(Fm, ym); P0 = m0.proba(new); c0 = np.array(m0.classes)
train.OWN = {l: frozenset(v) for l, v in own.items()}
m1 = train.Model().fit(Fm, ym); P1 = m1.proba(new); c1 = np.array(m1.classes)
ok(set(c1[len(c0):]) == set(own) - set(c0), "Model: the own accounts it never trained on are extra classes")
ok(c1[P1[0].argmax()] == "ICICI Bank" and P1[0].max() == 0.5 and m1.rule[0] == 1, "   the pair's account first, at the rule's own certainty (none measured: half) (%.3f)" % P1[0].max())
ok(c1[P1[1].argmax()] == "Rent" and abs(P1[1].max() - P0[1].max()) < 1e-9 and m1.rule[1] == 0, "   a payee it is sure of: the same answer and certainty, the pair ignored")
ok(c1[P1[2].argmax()] == "ICICI Bank" and P1[2].max() < train.TARGET and m1.rule[2] == 2, "   a self transfer naming ICICI's number: ICICI Bank (number)")
ok(c1[P1[3].argmax()] == c0[P0[3].argmax()] and m1.rule[3] == 0, "   a pair naming its own account: never")
ok(c1[m1.proba([line(304, "NEFT/12345/A CUSTOMER/XXXX0682")])[0].argmax()] != "ICICI Bank", "   an own account's number in a payee's line (no self word, payee not the client's): never")
train.OWN = {}
m2 = train.Model().fit(Fm, ym)
ok(m2.classes == m0.classes and np.allclose(m2.proba(new), P0), "   no own accounts (before migration 300): as before")

# 6. evaluate: the >= 98% bucket line for line the same with the rule on; the rule's lines counted
import ml_realistic as R
rr = train.bydate(R.client(*R.CLIENTS[0][1:]))
Fr, yr = [dict(r[0], _own="HDFC Bank 7032") for r in rr], [r[1] for r in rr]
for i in range(0, len(Fr), 3): Fr[i]["_pair"] = "ICICI Bank"   # a third of the lines say "transfer" (most of them wrongly)
cut = int(len(rr) * 0.8)
train.OWN = {}
e0 = train.evaluate(Fr, yr, cut)
train.OWN = {l: frozenset(v) for l, v in own.items()}
e1 = train.evaluate(Fr, yr, cut)
ok(e0["at98"]["n"] > 0 and e0["at98"] == e1["at98"] and e0["cal_h"].t == e1["cal_h"].t and np.array_equal(e0["pc"] >= train.TARGET, e1["pc"] >= train.TARGET),
   "evaluate: with the rule, the same >= 98%% bucket line for line (%s)" % e1["at98"])
ok(e1["rules"]["pair"][0] > 0 and e0["rules"] == {"pair": [0, 0, 0], "number": [0, 0, 0]}, "   the rule's lines counted: [answered, right, the model's right] %s" % e1["rules"])
ok(all(np.array_equal(x[2], z[2]) and np.allclose(x[3], z[3]) for x, z in zip(e0["wins"], e1["twins"])) and not all(np.array_equal(x[2], z[2]) for x, z in zip(e0["wins"], e1["wins"])),
   "   the trees' candidates are the model's before the rule (their shadow numbers unchanged); the blend's have it")
ok(e1["rules_off"] == ["pair"] and e1["all_top1"] == e0["all_top1"], "   a rule no better than the model on 5+ lines is off for the client: its lines read as the model's (top-1 %.3f = %.3f)" % (e1["all_top1"], e0["all_top1"]))
m6 = train.Model().fit(Fr[:cut], yr[:cut]); m6.allow = frozenset(train.RULES) - {"pair"}
m6.score(Fr[cut:]); ok(not (m6.rule == 1).any(), "   and a model it is off for never uses it")
m6.allow, m6.rule_p = frozenset(train.RULES), {"pair": 0.99}
P6 = m6.proba(Fr[cut:]); ok((m6.rule == 1).any() and np.allclose(P6.max(axis=1)[m6.rule == 1], train.TASK_CAP), "   a rule's certainty is its own record, capped at 97.9%")
train.OWN = {}

# 7. learn: own accounts in, pairs tagged, the rule's numbers in the model; no own: off
rows7 = [(f, l, "tally_history", datetime.datetime(2026, 4, 1, tzinfo=datetime.timezone.utc), "r%d" % i) for i, (f, l) in enumerate(zip(Fm, ym))]
rows7 += [(dict(line(170 + i, "IMPS/63171659446%d/SALESIFY" % i, amt=50000, o=o, dr=dr)), lab, "tally_history", datetime.datetime(2026, 4, 1, tzinfo=datetime.timezone.utc), "t%d%s" % (i, dr))
          for i in range(6) for o, dr, lab in (("HDFC Bank 7032", "out", "ICICI Bank"), ("ICICI Bank", "in", "HDFC Bank 7032"))]
for r in rows7[-12:]: r[0]["amt"] = 50000 + int(r[4][1])
train.AB = train.MODELS_ON = False
m7, _, preds = train.learn(None, rows7, [("o1", line(400, "IMPS/777777777/SALESIFY", amt=9000)), ("o2", dict(line(400, "IMPS/777777777/X", amt=9000), _own="ICICI Bank", dir="in"))], "v", [], own)
ok(m7["status"] == "ok" and preds[0][1] == "ICICI Bank" and preds[0][2] < train.TARGET and preds[1][1] == "HDFC Bank 7032", "learn(own): the open lines' pair found among them, each the other account, under 98%% (%s)" % [p[:3] for p in preds])
ok(set(m7["model"]["rules"]) == {"pair", "number"}, "   model->'rules' %s" % m7["model"]["rules"])
m8, _, p8 = train.learn(None, rows7, [("o1", line(400, "IMPS/777777777/SALESIFY", amt=9000))], "v", [])
ok(train.OWN == {} and m8["model"]["rules"]["pair"] == [0, 0, 0], "   no own: no rule")
train.AB = train.MODELS_ON = True

print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
