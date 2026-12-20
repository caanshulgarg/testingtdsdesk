"""python3 run_ml_labels.py - unit tests (no database) for the nightly job's phase 3 (server/ml-nightly/train.py,
20-Dec-2026): clean_labels drops parking labels (suspense, misc, unclassified, to be identified, a ledger under Suspense
A/c) and older decisions on an item (the correction wins), merges near-duplicate spellings into the ledger that exists
in Tally (never inventing one), and weighs known matches (a bill / invoice / TDS link or Tally's read-back). Made-up data."""
import datetime, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "server", "ml-nightly"))
import train

fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
T0 = datetime.datetime(2026, 12, 1, 10)
def row(ref, label, mins=0, narr="NEFT/X"):
    return ({"narr": narr, "dir": "out", "date": "2026-12-01"}, label, "confirm", T0 + datetime.timedelta(minutes=mins), ref)

BAD = ["Suspense A/c", "SUSPENSE", "Suspence Account", "Misc Expenses", "Miscellaneous", "Unclassified Payments", "To be identified", "Unidentified receipts",
       "Sundry Expenses (unclear)"]
GOOD = ["Office Rent", "Bank Charges", "Sundry Creditors", "Commission Paid", "Staff Welfare"]
rows, st = train.clean_labels([row("b%d" % i, l) for i, l in enumerate(BAD)] + [row("g%d" % i, l) for i, l in enumerate(GOOD)])
ok(sorted(r[1] for r in rows) == sorted(GOOD) and st["dropped_bad"] == len(BAD), "parking labels dropped (%d), real ledgers kept, Sundry Creditors too (%s)" % (st["dropped_bad"], sorted(r[1] for r in rows)))
rows, st = train.clean_labels([row("p1", "Unknown Receipts"), row("p2", "Office Rent")], ["Unknown Receipts", "Office Rent"], ["Unknown Receipts"])
ok([r[1] for r in rows] == ["Office Rent"] and st["dropped_bad"] == 1, "a ledger under Suspense A/c in the books (any name) is dropped")
rows, st = train.clean_labels([row("x", "Office Rent", 0), row("x", "Staff Welfare", 5), row("y", "Bank Charges", 1)])
ok(sorted((r[4], r[1]) for r in rows) == [("x", "Staff Welfare"), ("y", "Bank Charges")] and st["dropped_older"] == 1, "a line confirmed, then corrected: only the correction is learnt")
TALLY = ["Office Rent", "Office Expenses", "Printing And Stationery", "Bank Charges", "Staff Welfare", "Sales 28%", "Sales 18%", "Mohan Lal", "Input CGST 9%"]
rows, st = train.clean_labels([row("1", "office rent."), row("2", "Office  Rent"), row("3", "Ofice Rent"), row("4", "Printing and stationery"), row("5", "Staf Welfare"),
                               row("6", "Courier Charges"), row("7", "Bank Charges")], TALLY)
got = {r[4]: r[1] for r in rows}
ok(got == {"1": "Office Rent", "2": "Office Rent", "3": "Ofice Rent", "4": "Printing And Stationery", "5": "Staf Welfare", "6": "Courier Charges", "7": "Bank Charges"} and st["merged"] == 3,
   "merged into the Tally ledger only by case, spaces, punctuation; a letter apart is never merged; a label not in the books kept (never invented) (%s)" % got)
rows, st = train.clean_labels([row("1", "Sales 18%"), row("2", "Sohan Lal"), row("3", "Input SGST 9%"), row("4", "sales 28 %")], TALLY)
got = {r[4]: r[1] for r in rows}
ok(got == {"1": "Sales 18%", "2": "Sohan Lal", "3": "Input SGST 9%", "4": "Sales 28%"} and st["merged"] == 1,
   "   Sales 28%%/18%%, Sohan/Mohan Lal, Input SGST/CGST 9%%: never merged (%s)" % got)
rows, st = train.clean_labels([row("1", "Office Rent"), row("2", "office rent"), row("3", "Office Rent"), row("4", "Ofice Rent")])
ok([r[1] for r in rows] == ["Office Rent", "Office Rent", "Office Rent", "Ofice Rent"] and st["merged"] == 1, "no books: only case / space / punctuation spellings merge, into the one used most; a typo is not guessed")
rows, st = train.clean_labels([row("a", "Office Rent"), row("b", "Bank Charges"), row("c", "Staff Welfare")], TALLY,
                              links={"a": ("Office Rent", "bill"), "b": ("Commission Paid", "tally"), "c": ("staff welfare", "tally")})
w = {r[4]: r[0].get("_w", 1) for r in rows}
ok(w == {"a": train.KNOWN_W, "b": 1, "c": train.KNOWN_W} and st["weighted"] == 2 and st.get("bill") == 1 and st.get("tally") == 1,
   "known matches weigh x%s: linked to a bill, or confirmed by Tally's read-back, with the same ledger; another ledger there: not (%s)" % (train.KNOWN_W, w))
# the weights reach the model (and can be switched off for the A/B)
F = [{"narr": "UPI/P%d/%d" % (i % 3, i), "dir": "out", "_w": 2 if i % 2 else 1} for i in range(30)]
m = train.Model().fit(F, ["L%d" % (i % 3) for i in range(30)])
ok(len(m.classes) == 3, "Model.fit takes the weights (sample_weight)")

print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
