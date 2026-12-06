"""Posting without holds, fix round 3 (check round 1 of 06-Dec-2026): the real page pressed. Made-up data only.

  cd tests && PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers TDSDESK_SITE=../app/dist-test python3 run_basics_2_r3.py

The rules (the decision's own table is tests/run_bank_no_table.js; the scene, the made-up Bridge and the helpers are those
of tests/run_basics_2.py, taken from its head so that both press the same page the same way):
  - when the Tally ledger confirmed for a bank account is asked about, the words say the true cause and nothing else: its
    number in Tally is not this bank account's number (the statement fits it: the statement is never blamed), or the
    statement's number is not that ledger's (the ledger's number fits what is kept of the account: never "not this
    account's"); the question of Post to Tally and a line's own Post say the same
  - FinCom never suggests a ledger whose number in Tally (full, a last 4 or a mask) the statement's number contradicts;
    such a ledger is said so beside it in the question
  - a ledger a person picks in the question asked for this statement is their say for it: the pick posts, and that press
    never asks about the same ledger again
  - a mask with as many places as the account's number is laid on it place by place ("01XXXXXX44" is not 0011223344)
  - an earlier posting that was cancelled is said as cancelled, not finished
"""
import os
os.environ.setdefault("BASICS2_PORT", "8979")
_src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "run_basics_2.py"), encoding="utf-8").read()
_a = _src.index("\nimport "); _b = _src.index("\nwith sync_playwright() as p:")
exec(compile(_src[_a:_b], "run_basics_2.py (head)", "exec"))

with sync_playwright() as p:
    br = p.chromium.launch()
    ctx = br.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2); A = ctx.new_page(); A.on("pageerror", lambda e: errors.append(str(e)[:300]))
    A.goto("http://localhost:%d/" % PORT); A.wait_for_timeout(2500); A.evaluate(READY); A.wait_for_timeout(800)
    G = A.evaluate(GST)
    A.evaluate("async () => { if (window.loadPart) await window.loadPart('bankdecide'); }")
    A.evaluate(STUB, [G, LEDS])
    cid = A.evaluate(NEWCO, G); A.wait_for_timeout(600)
    A.evaluate(ROWS); A.wait_for_timeout(1500)
    A.evaluate(SETL, cid); A.evaluate(STUB, [G, LEDS])
    A.evaluate(LINK, ["ZZ Basics Traders"]); A.evaluate("() => render()"); A.wait_for_timeout(800)
    ASKV = "() => { const s = document.querySelector('#app [data-post-ask-pick]'); return s ? {value: s.value, opts: [...s.options].map(o => [o.value, o.textContent])} : null; }"
    SETUP = """([leds, accts, choices, parents]) => { const c = CO(); window.__leds = leds.map(([name, group, acNo]) => ({name, group, acNo}));
      c.choices = {}; c.postTo = ''; c.postToBy = ''; c.bankAccounts = accts.map(a => Object.assign({ledger: ''}, a)); Object.entries(choices).forEach(([k, v]) => choiceConfirm(c, k, v)); Store.saveCompany(c);
      window.__parents = parents || {}; }"""
    SETP = "(cid) => { if (Ledgers.st[cid]) { Ledgers.st[cid].parents = window.__parents || {}; Ledgers.ver++; } if (S.bank && S.bank.ledgers) S.bank.ledgers.parents = window.__parents || {}; render(); }"
    A1 = {"id": "a1", "bank": "Zeta Bank", "acct": "001122334455", "last4": "4455"}
    BASE = [["Sundry Receipts", "Sundry Debtors", ""], ["Office Rent", "Indirect Expenses", ""], ["Cash", "Cash-in-Hand", ""]]
    def case(leds, accts, choices, rows):
        A.evaluate(SETUP, [leds + BASE, accts, choices, {}])
        A.evaluate(ROWS, rows); A.evaluate(SETL, cid); A.evaluate(SETP, cid)
        A.evaluate(LINK, ["ZZ Basics Traders"]); A.evaluate("() => render()"); A.wait_for_timeout(600); A.evaluate(RESET)

    print("fix round 3: the ledger question and a line's own Post say the true cause; no suggestion the statement's number contradicts; a ledger picked for this statement is not asked about again")
    QW = "() => { const a = document.querySelector('#app [data-post-ask]'); if (!a) return ''; const c = a.cloneNode(true); c.querySelectorAll('select, button').forEach(x => x.remove()); return a.getAttribute('data-post-ask') + ': ' + c.innerText.replace(/\\s+/g, ' '); }"
    SENT1 = [{"company": "ZZ Basics Traders", "ids": ["s1-0", "s1-1", "s1-2"]}]
    def this_account():
        if A.locator("#app [data-post-ask=which]").count():
            A.select_option("#app [data-post-ask-pick]", "this"); A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(2200)
    def close_ask():
        A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }"); A.wait_for_timeout(300)
    # (N1 / C1) the statement prints exactly the ledger's number; that ledger's number is not the account's
    case([["Zeta Bank Main", "Bank Accounts", "009988776655"]], [A1], {"bank:a1": "Zeta Bank Main", "postTo": "ZZ Basics Traders"}, {"acct": "009988776655", "acctId": "a1", "k": "r3a"})
    press(A, ms=1800); this_account()
    w = A.evaluate(QW)
    ok(A.evaluate("() => window.__sent") == [] and w.startswith("ledger:") and "The number of Zeta Bank Main in Tally (··6655) is not this bank account’s number (··4455). Which Tally ledger is it?" in w and "statement’s" not in w,
       "N1: the statement prints the ledger's own number: the question says the ledger's number is not the account's, never that the statement's is not the ledger's (%s)" % w[:260])
    close_ask()
    A.evaluate("() => { window.__toasts = []; const r = B().rows.find(x => x.state === 'ready'); bankRowAct('post', r.id); }"); A.wait_for_timeout(1500)
    tz = A.evaluate("() => window.__toasts")
    ok(A.evaluate("() => window.__sent") == [] and any("The number of Zeta Bank Main in Tally (··6655) is not this bank account’s number (··4455). Press Post to Tally to choose the ledger. Nothing was posted." in t for t in tz) and not any("statement’s" in t for t in tz),
       "N1: a line's own Post says the same, nothing sent (%s)" % tz)
    press(A, ms=1800)
    if A.locator("#app [data-post-ask=ledger]").count():
        A.select_option("#app [data-post-ask-pick]", "Zeta Bank Main"); A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(2200)
    ok(A.evaluate("() => window.__sent") == SENT1, "N1: the person picks that ledger: posted once (%s)" % A.evaluate("() => window.__sent"))
    close_ask()
    # (case 15) the ledger's number is one digit off the account's; the statement shows only the last 4, which fit both
    case([["Zeta Bank Cur", "Bank Accounts", "001122354455"]], [A1], {"bank:a1": "Zeta Bank Cur", "postTo": "ZZ Basics Traders"}, {"acct": "XXXXXXXX4455", "acctId": "a1", "k": "r3b"})
    press(A, ms=1800)
    w = A.evaluate(QW)
    ok(A.evaluate("() => window.__sent") == [] and "The number of Zeta Bank Cur in Tally (001122354455) is not this bank account’s number (001122334455). Which Tally ledger is it?" in w and "statement’s" not in w, "case 15: both numbers said whole when their last 4 are the same, the statement not blamed (%s)" % w[:260])
    close_ask()
    # (case 13) the account is kept by its last 4, the ledger's number ends with them: a line's own Post never says "not this account's"
    case([["Zeta Bank Main", "Bank Accounts", "001122334455"]], [{"id": "a1", "bank": "Zeta Bank", "acct": "", "last4": "4455"}], {"bank:a1": "Zeta Bank Main", "postTo": "ZZ Basics Traders"}, {"acct": "556677889900", "acctId": "a1", "k": "r3c"})
    press(A, ms=1800); this_account(); close_ask()
    A.evaluate("() => { window.__toasts = []; const r = B().rows.find(x => x.state === 'ready'); bankRowAct('post', r.id); }"); A.wait_for_timeout(1500)
    tz = A.evaluate("() => window.__toasts")
    ok(A.evaluate("() => window.__sent") == [] and any("(··9900) is not the number of Zeta Bank Main" in t and "choose the ledger" in t for t in tz) and not any("this account’s" in t for t in tz), "case 13: account by its last 4: a line's own Post names only the statement's number (%s)" % tz)
    # (C3) only the account's own ledger in Tally, none confirmed: after 'This account' ONE ledger question; the ledger is
    # said as not carrying this statement's number, never suggested, and the pick posts
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"postTo": "ZZ Basics Traders"}, {"acct": "556677889900", "acctId": "a1", "k": "r3d"})
    press(A, ms=1800); this_account()
    w = A.evaluate(QW); av = A.evaluate(ASKV) or {"value": "", "opts": []}
    zb = [t for v, t in av["opts"] if v == "Zeta Bank"]
    ok(A.evaluate("() => window.__sent") == [] and w.startswith("ledger:") and av["value"] != "Zeta Bank" and len(zb) == 1 and "Suggested" not in zb[0] and "its number in Tally is not this statement’s" in zb[0], "C3: the ledger asked, 'Zeta Bank' said as not carrying this statement's number, not suggested (%s | %s)" % (w[:160], zb))
    if w.startswith("ledger:"):
        A.select_option("#app [data-post-ask-pick]", "Zeta Bank"); A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(2200)
    ok(A.evaluate("() => window.__sent") == SENT1 and A.locator("#app [data-post-ask]").count() == 0, "C3: the pick posts once, no third question (%s | %s)" % (A.evaluate("() => window.__sent"), A.evaluate(QW)[:160]))
    close_ask()
    # (C8) two ledgers numbered 1585, a statement ending 1785: no suggestion, and picking the other ledger posts (no back-and-forth)
    case([["Zeta Bank OD", "Bank Accounts", "1585"], ["Zeta Bank Cur", "Bank Accounts", "1585"]], [{"id": "a1", "bank": "Zeta Bank", "acct": "", "last4": ""}], {"bank:a1": "Zeta Bank OD", "postTo": "ZZ Basics Traders"}, {"acct": "891601785", "acctId": "a1", "k": "r3e"})
    press(A, ms=1800); this_account()
    w = A.evaluate(QW); av = A.evaluate(ASKV) or {"value": "", "opts": []}
    ok(A.evaluate("() => window.__sent") == [] and w.startswith("ledger:") and "is not the number of Zeta Bank OD" in w and not any("Suggested" in t for v, t in av["opts"]) and [t for v, t in av["opts"] if v in ("Zeta Bank OD", "Zeta Bank Cur")] == ["Zeta Bank OD", "Zeta Bank Cur (its number in Tally is not this statement’s)"],
       "C8: asked about Zeta Bank OD with no suggestion; the other 1585 ledger said as not this statement's, the named one not said twice (%s | %s)" % (w[:200], av["opts"][:4]))
    if w.startswith("ledger:"):
        A.select_option("#app [data-post-ask-pick]", "Zeta Bank Cur"); A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(2200)
    ok(A.evaluate("() => window.__sent") == SENT1 and A.locator("#app [data-post-ask]").count() == 0 and (A.evaluate(CH, "bank:a1") or {}).get("value") == "Zeta Bank Cur", "C8: the person picks Zeta Bank Cur: posted once into it, no further question (%s | %s)" % (A.evaluate("() => window.__sent"), A.evaluate(QW)[:160]))
    close_ask()
    # (case 16) a ledger whose Tally number is only '4455' is never the suggestion for a ··9900 statement
    case([["Zeta Bank", "Bank Accounts", "5697714455"], ["Zeta Bank 4455", "Bank Accounts", "4455"]], [{"id": "a1", "bank": "Zeta Bank", "acct": "", "last4": "4455"}], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"acct": "556677889900", "acctId": "a1", "k": "r3f"})
    press(A, ms=1800); this_account()
    w = A.evaluate(QW); av = A.evaluate(ASKV) or {"value": "", "opts": []}
    ok(A.evaluate("() => window.__sent") == [] and w.startswith("ledger:") and not any("Suggested" in t for v, t in av["opts"]), "case 16: no 'Suggested: Zeta Bank 4455' for a ··9900 statement (%s | %s)" % (w[:160], [t for v, t in av["opts"] if "Suggested" in t]))
    close_ask()
    # (case 18) a mask with as many places as the account's number whose shown first digits differ at their place: asked
    case([["Zeta Bank", "Bank Accounts", "0011223344"]], [{"id": "a1", "bank": "Zeta Bank", "acct": "0011223344", "last4": "3344"}], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"acct": "01XXXXXX44", "acctId": "a1", "k": "r3g"})
    press(A, ms=1800)
    ok(A.evaluate("() => window.__sent") == [] and A.locator("#app [data-post-ask=which]").count() == 1, "case 18: '01XXXXXX44' on 0011223344: asked which account, nothing sent (%s | %s)" % (A.evaluate("() => window.__sent"), A.evaluate(QW)[:160]))
    close_ask()
    case([["Zeta Bank", "Bank Accounts", "0011223344"]], [{"id": "a1", "bank": "Zeta Bank", "acct": "0011223344", "last4": "3344"}], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"acct": "0011XXXX44", "acctId": "a1", "k": "r3h"})
    press(A, ms=1800)
    ok(A.evaluate("() => window.__sent") == SENT1, "case 18 control: '0011XXXX44' on 0011223344 posts at once (%s)" % A.evaluate("() => window.__sent"))
    close_ask()
    # ---- fix round 4 (check round 2 of 06-Dec-2026)
    print("fix round 4: an account kept as a mask whose end is not known posts as before; a ledger number with words or an IFSC beside it: the first pick posts")
    def pick(v):
        A.select_option("#app [data-post-ask-pick]", v); A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(2200)
    def rowpost():
        A.evaluate("() => { window.__toasts = []; const r = B().rows.find(x => x.state === 'ready'); if (r) bankRowAct('post', r.id); }"); A.wait_for_timeout(1500)
        return A.evaluate("() => window.__toasts")
    PT = {"postTo": "ZZ Basics Traders"}
    # (M1) the account is kept as a mask that does not end in 4 known digits; its confirmed ledger's number fits all it shows
    for tag, acc, led, stno in [
            ["HM1 head-only mask, the statement prints the whole number", {"acct": "0011XXXXXXXX", "last4": ""}, "001122334455", "001122334455"],
            ["HM2 head-only mask, the statement prints the same mask", {"acct": "0011XXXXXXXX", "last4": ""}, "001122334455", "0011XXXXXXXX"],
            ["K1 a mask as an upload keeps it (last 4 = the digits of the run)", {"acct": "1122XXXXXX44", "last4": "2244"}, "112233445544", "1122XXXXXX44"],
            ["K1b head-only mask, another number", {"acct": "1122XXXXXXXX", "last4": ""}, "112233445566", "112233445566"]]:
        case([["Zeta Bank", "Bank Accounts", led]], [dict({"id": "a1", "bank": "Zeta Bank"}, **acc)], dict(PT, **{"bank:a1": "Zeta Bank"}), {"acct": stno, "acctId": "a1", "k": "r4" + tag[:3]})
        press(A, ms=2200); w = A.evaluate(QW)
        ok(A.evaluate("() => window.__sent") == SENT1 and not w, "M1 %s: posted at once, no question (%s | %s)" % (tag, A.evaluate("() => window.__sent"), w[:200]))
        close_ask()
        case([["Zeta Bank", "Bank Accounts", led]], [dict({"id": "a1", "bank": "Zeta Bank"}, **acc)], dict(PT, **{"bank:a1": "Zeta Bank"}), {"acct": stno, "acctId": "a1", "k": "r4p" + tag[:3]})
        tz = rowpost()
        ok(len(A.evaluate("() => window.__sent")) == 1 and not any("is not" in t for t in tz), "M1 %s: a line's own Post posts, no false cause (%s | %s)" % (tag, A.evaluate("() => window.__sent"), tz))
    # (M1) the question never labels a head-only mask's first digits as its last ('Zeta Bank ··0011'), and still suggests the ledger
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [{"id": "a1", "bank": "Zeta Bank", "acct": "0011XXXXXXXX", "last4": ""}], PT, {"acct": "0011XXXXXXXX", "acctId": "a1", "k": "r4l"})
    press(A, ms=1800); w = A.evaluate(QW); av = A.evaluate(ASKV) or {"value": "", "opts": []}
    ok(A.evaluate("() => window.__sent") == [] and w.startswith("ledger:") and "··0011" not in w and "(··)" not in w and "Which Tally ledger is this bank account (Zeta Bank" in w, "M1: the ledger question of a head-only mask account shows no '··0011' (%s)" % w[:200])
    ok(any(v == "Zeta Bank" and "Suggested" in t for v, t in av["opts"]), "M1: with nothing confirmed, the ledger whose number fits the mask is the suggestion (%s)" % av["opts"][:3])
    close_ask()
    # (M1 control) an account whose last 4 are known and are not the ledger's: still asked, with both numbers said
    case([["Zeta Bank", "Bank Accounts", "009988776655"]], [{"id": "a1", "bank": "Zeta Bank", "acct": "XXXXXXXX4455", "last4": "4455"}], dict(PT, **{"bank:a1": "Zeta Bank"}), {"acct": "XXXXXXXX4455", "acctId": "a1", "k": "r4c"})
    press(A, ms=1800); w = A.evaluate(QW)
    ok(A.evaluate("() => window.__sent") == [] and w.startswith("ledger:") and "(··)" not in w, "M1 control: a mask ending 4455 against a ledger ending 6655 is still asked (%s)" % w[:220])
    close_ask()
    # (M2) the confirmed ledger's number in Tally has words or an IFSC beside it and is not the statement's: the FIRST pick posts
    for no, tag in [["009988776655 (Axis br)", "words beside"], ["ZETA0001234 009988776655", "an IFSC beside"], ["009988776655 Br 0263", "a branch code beside"], ["009988776655", "control: plain"]]:
        case([["Zeta Bank Cur", "Bank Accounts", no]], [A1], dict(PT, **{"bank:a1": "Zeta Bank Cur"}), {"acct": "001122334455", "acctId": "a1", "k": "r4m" + tag[:5]})
        press(A, ms=1800); w = A.evaluate(QW)
        ok(A.evaluate("() => window.__sent") == [] and w.startswith("ledger:"), "M2 %s: the ledger whose number is not the account's is asked first (%s)" % (tag, w[:160]))
        if w.startswith("ledger:"): pick("Zeta Bank Cur")
        ok(A.evaluate("() => window.__sent") == SENT1 and A.locator("#app [data-post-ask]").count() == 0, "M2 %s [%s]: the first pick posts once, the question does not come back (%s | %s)" % (tag, no, A.evaluate("() => window.__sent"), A.evaluate(QW)[:160]))
        close_ask()
    # (M2, K7) the account's own ledger with words beside its number, a statement the person says is this account
    case([["Zeta Bank", "Bank Accounts", "001122334455 (Axis br)"]], [A1], PT, {"acct": "556677889900", "acctId": "a1", "k": "r4k7"})
    press(A, ms=1800); this_account(); n = 0
    while A.locator("#app [data-post-ask=ledger]").count() and n < 2:
        pick("Zeta Bank"); n += 1
    ok(A.evaluate("() => window.__sent") == SENT1 and A.locator("#app [data-post-ask]").count() == 0, "M2 K7: 'This account', then the ledger picked (at most twice: confirmed, then said for this statement): posted (%s | %s)" % (A.evaluate("() => window.__sent"), A.evaluate(QW)[:160]))
    close_ask()
    # (the wrong-ledger block stays) a statement's full number that is not the ledger's full number still stops
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], dict(PT, **{"bank:a1": "Zeta Bank"}), {"acct": "556677889900", "acctId": "a1", "k": "r4w"})
    press(A, ms=1800); this_account(); w = A.evaluate(QW)
    ok(A.evaluate("() => window.__sent") == [] and w.startswith("ledger:") and "(··9900) is not the number of Zeta Bank" in w, "the wrong-ledger block: a statement's full number that is not the ledger's still stops (%s)" % w[:200])
    close_ask()
    # ---- fix round 5 (final check of 06-Dec-2026): an account kept as a mask whose END is not known still has digits; a
    # ledger whose full number contradicts them by the rule (bankNoCmp "no") is never the suggestion, and is asked about
    # when confirmed, with the account named by its kept mask
    print("fix round 5: a ledger whose full number contradicts the digits kept of a mask with an unknown end is never suggested")
    for tag, acc, led, stno in [
            ["S1 kept 0011XXXXXX55, statement 4455, the only bank ledger 998877664455", {"acct": "0011XXXXXX55", "last4": ""}, "998877664455", "4455"],
            ["S3 kept 00112233XXXX/2233, statement 0011XXXXXXXX, the only bank ledger 001199887766", {"acct": "00112233XXXX", "last4": "2233"}, "001199887766", "0011XXXXXXXX"]]:
        case([["Zeta Bank", "Bank Accounts", led]], [dict({"id": "a1", "bank": "Zeta Bank"}, **acc)], PT, {"acct": stno, "acctId": "a1", "k": "r5" + tag[:2]})
        press(A, ms=1800); this_account(); w = A.evaluate(QW); av = A.evaluate(ASKV) or {"value": "", "opts": []}
        ok(A.evaluate("() => window.__sent") == [] and w.startswith("ledger:") and "Suggested" not in w and not any("Suggested" in t for v, t in av["opts"]) and av["value"] != "Zeta Bank" and (A.evaluate(CH, "bank:a1") or {}).get("state") != "confirmed",
           "%s: asked with no suggestion, nothing sent, nothing confirmed (%s | %s)" % (tag, w[:200], av["opts"][:3]))
        close_ask()
    case([["Zeta Bank", "Bank Accounts", "998877664455"]], [{"id": "a1", "bank": "Zeta Bank", "acct": "0011XXXXXX55", "last4": ""}], dict(PT, **{"bank:a1": "Zeta Bank"}), {"acct": "XXXXXXXX4455", "acctId": "a1", "k": "r5p"})
    press(A, ms=1800); this_account(); w = A.evaluate(QW)
    ok(A.evaluate("() => window.__sent") == [] and "The number of Zeta Bank in Tally (··4455) is not this bank account’s number (0011XXXXXX55). Which Tally ledger is it?" in w, "P1: that ledger confirmed: asked, the account named by its kept mask (%s)" % w[:220])
    close_ask()
    # ---- fix round 6 (M5): an account kept as a first-digits mask with the last 4 an upload keeps beside it (the last digits
    # of the mask's digit run: '00112233XXXX' / '2233'): a statement printed in full that fits the mask posts at once as on
    # staging; a statement that shows only end digits may be asked about, and the account is named by its mask, never by
    # its first digits as "··2233"
    print("fix round 6: a full statement number that fits a first-digits mask posts at once; the account is never named by first digits as its last 4")
    K1N = {"id": "a1", "bank": "Zeta Bank", "acct": "00112233XXXX", "last4": "2233"}
    for stno in ["001122334455", "0011 2233 4455"]:
        case([["Zeta Bank", "Bank Accounts", "001122334455"]], [K1N], dict(PT, **{"bank:a1": "Zeta Bank"}), {"acct": stno, "acctId": "a1", "k": "r6" + stno[:5]})
        press(A, ms=2200); w = A.evaluate(QW)
        ok(A.evaluate("() => window.__sent") == SENT1 and not w, "K1n: statement '%s' on 00112233XXXX/2233: posted at once, no 'which account' (%s | %s)" % (stno, A.evaluate("() => window.__sent"), w[:220]))
        close_ask()
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [K1N], dict(PT, **{"bank:a1": "Zeta Bank"}), {"acct": "XXXXXXXX4455", "acctId": "a1", "k": "r6e"})
    press(A, ms=1800); w = A.evaluate(QW); av = A.evaluate(ASKV) or {"value": "", "opts": []}; al = " | ".join(t for v, t in av["opts"])
    ok("··2233" not in w and "··2233" not in al and (not w or (w.startswith("which:") and "00112233XXXX" in w + al)), "K1n: an end-digits-only statement: if asked, the account is named by its mask, never '··2233' (%s | %s)" % (w[:240], al[:200]))
    close_ask()
    # (outcomes-lock low 6) a posting that was cancelled is said as cancelled when the page is opened again, never "finished"
    lo = A.evaluate("""async () => { const row = CloudPost.row, on = TCloud.on, K = (String(cloudPostLeftover).match(/lsGet\("([^"]+)"\)/) || [])[1] || 'tdsdesk:cloudpost', was = localStorage.getItem(K); window.__toasts = [];
      try { localStorage.setItem(K, JSON.stringify({id: 'job-r3', at: Date.now()})); TCloud.on = () => true;
        CloudPost.row = async () => ({id: 'job-r3', status: 'cancelled', company: 'ZZ Ay Traders', n: 3, results: []}); await cloudPostLeftover();
        const a = window.__toasts.slice(); window.__toasts = []; localStorage.setItem(K, JSON.stringify({id: 'job-r3', at: Date.now()}));
        CloudPost.row = async () => ({id: 'job-r3', status: 'done', company: 'ZZ Ay Traders', n: 3, results: [{ok: true}, {ok: true}, {ok: false}]}); await cloudPostLeftover();
        return [a, window.__toasts.slice()]; }
      finally { CloudPost.row = row; TCloud.on = on; if (was == null) localStorage.removeItem(K); else localStorage.setItem(K, was); window.__toasts = []; } }""")
    ok(any("The earlier posting to ZZ Ay Traders was cancelled: 0 of 3 in Tally." in t for t in lo[0]) and not any("finished" in t for t in lo[0]) and any("finished: 2 of 3 in Tally" in t for t in lo[1]),
       "low 6: a cancelled earlier posting is said as cancelled, a finished one as finished (%s)" % lo)
    ctx.close()
    br.close()

if errors: print("page errors:", errors[:5])
ok(not errors, "no page errors")
print("\n%d failed" % len(fails) if fails else "\nall passed")
raise SystemExit(1 if fails else 0)
