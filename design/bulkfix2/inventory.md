# FinCom bulk fix, round 2: every other GST and TDS error list

DESIGN ONLY. Read from origin/staging-next at 879d21cc1 (29-Dec-2026). No product code changed.
Mockups: `/tmp/claude-0/s/657745756271/scratchpad/bulkfix2-design/*.png` (HTML beside each).

## The rule every list follows (same as the live "Tax type does not match the place of supply" fix)
Tick rows or Select all → sticky **Fix selected (n)** bar → (choice sheet if a person must choose) → **preview before → after**, with totals unchanged and an "I have checked" tick → **results**: Fixed / Failed (with the reason) / Waiting. Nothing is silent. Undo per row or for all. The fix is **kept in FinCom** and says honestly "Tally still shows the old value". Filed months/quarters go through the gate (GST: `GSTLock.gate`; TDS: `tdsFiled` → "file a correction"). Learning: "Same fix as last time"; automatic only at ≥98% and only with the owner-only switch (GST `co.gstAutofix`; TDS needs its own switch, see decisions). The switch is off by default.

**Fix type**
- **AUTO**: FinCom already holds the one right answer. The rows are tagged "Fix automatically". Preview still shown.
- **CHOICE**: the fix is clear once a person picks one way. One-choice sheet; one choice covers all ticked rows, with "Different for this one?" per row.
- **TYPE**: a value FinCom does not hold (a GSTIN or PAN) is typed or pasted **once per party** and fixes all that party's rows. It is a choice sheet with an input. FinCom suggests a value where one exists (2B, the GSTIN → PAN, the PAN book, last year's file) and never guesses.
- **MANUAL**: stays manual. The row says why and offers "Open the entry".
- **INFO**: not an error. No ticks.

**Tally**: none of the fixes below write to Tally by default. Where Tally *could* be changed later:
- **T-A**: an already-approved request kind (FinComFixVoucher VOUCHERNUMBER/PLACEOFSUPPLY/PARTYGSTIN, FinComFixLedger GSTIN/PAN; approved 23/24-Nov, bridge 2.5.20). It is approved but **no app caller exists yet**, so turning it on is still the owner's decision.
- **⚠ T-NEW**: a **new kind of Tally request**. It needs **owner approval** and is NOT designed as automatic.

## GST: GSTR-1 (GST › What to fix; `GSTR.checksMonth`, src/js/12 lines 15-55)
| # | List | Page | Count source | Fix type | What the fix is / what is stored | Guards | Learning task |
|---|---|---|---|---|---|---|---|
| G1 | Tax type does not match the place of supply | GSTR-1 › What to fix | `posBad` (gst3b.js posOfSale) | **LIVE** (AUTO/CHOICE/MANUAL) | already built: `b.gstPosFix[id].tax` / `.pos` | GSTLock, IRN, both heads, late CN | `gst_fix` (live) |
| G2 | Outward invoices with no place of supply | GSTR-1 › What to fix | `!r.posCode` | AUTO if B2B GSTIN gives state; else CHOICE (one state for all) | `b.gstPosFix[id].pos` (exists, PosPick) moves into the bf- bar/preview | GSTLock; IRN rows: manual (IRN carries POS) | `gst_fix` label `pos:<code>` |
| G3 | Invoices to a registered party with no GSTIN | GSTR-1 › What to fix | `kind==="B2B" && !gstin` | TYPE once per party (suggest: GSTIN already on another entry or ledger of the same name; the party's PAN + state → "check on portal", never filled) | **new** FinCom store `b.gstPosFix[id].gstin` (per entry) + `b.partyGstin[party]` (per party). Return shows it; Tally: T-A FinComFixLedger (owner) | GSTIN check digit; the GSTIN state vs the tax head re-checked → may move the row into G1 (not auto-changed); GSTLock; IRN → manual | `gst_fix` label `gstin:<party>` |
| G4 | Buyer GSTINs that are not valid | GSTR-1 › What to fix | `!gstinValid` | TYPE. A one-slip suggestion (one character away from a valid GSTIN in 2B/the ledger list) is offered and must be ticked | as G3 | as G3 | `gst_fix` label `gstin:<party>` |
| G5 | Outward invoices with no HSN / too few digits | GSTR-1 › What to fix | `!q.hsn \|\| len<sh` | AUTO per sales ledger (code Tally uses most on that ledger); CHOICE otherwise | HsnFix (exists: `b.map[ledger].hsnFix`, `b.gstPosFix[id].hsn`). Restyle to the bf- bar + preview + results. Tally write: ⚠ T-NEW (stock item/ledger HSN) | GSTLock; never over a line whose HSN Tally gives | `gst_fix` label `hsn:<code>` |
| G6 | Tax that does not fit the taxable value (not a slab) | GSTR-1 › What to fix | `!slabsOn.includes(rate)` | **MANUAL** | Money: either the rate or the taxable value is wrong, and both change the tax actually charged. Fixing it in the return only would file tax that differs from the invoice. Correct it in Tally. ⚠ T-NEW if ever wanted (ledger lines/amounts) | — | — |
| G7 | Credit notes after 30 Nov (s.34(2)) | GSTR-1 › What to fix | `GSTF.lateCn` | **MANUAL** | re-enter as a financial CN | — | — |
| G8 | Invoices to registered customers without an IRN | GSTR-1 › What to fix | `einv.missing` | **MANUAL** | only the IRP makes an IRN | — | — |
| G9 | E-invoices made more than 30 days late | GSTR-1 › What to fix | `einv.late` | **MANUAL** (info) | IRP refusal; nothing to change | — | — |
| G10 | Invoices with items at more than one rate | GSTR-1 › What to fix | `r.mixed` | **INFO** | split rate by rate already done | — | — |
| G11 | Summary entries with an e-invoice (IRN) | GSTR-1 › What to fix | `b2cSum && vIrn` | CHOICE: "Not a summary (report as B2B)" or "Cancel the IRN in IRP (leave)" | `b.gstPosFix[id].b2cSum=false` (exists per row; becomes bulk) | GSTLock | `gst_fix` label `b2csum:no` |
| G12 | Invoice numbers longer than 16 characters | GSTR-1 › What to fix | `dn.long` | AUTO where one rule shortens every ticked number and the result is unique in the year (drop the FY prefix "SR/2025-26/000412" → "SR/000412"); CHOICE between 2-3 rules otherwise. **Mockup 2** | **new** `b.r1Fix` number override per entry (`b.gstPosFix[id].no`). GSTR-1/JSON carries the new number; the screen says "Tally and the customer's copy still show SR/2025-26/000412". Tally: T-A VOUCHERNUMBER (owner) | **IRN or e-way bill on the entry → MANUAL** (the IRN locks the number); GSTLock; the new number must be unique in the FY, ≤16, allowed characters; the number used in an amendment/CN link follows the new one | `gst_fix` label `no:<rule>` |
| G13 | Invoice numbers with characters the portal does not take / only zeros | GSTR-1 › What to fix | `dn.chars` | AUTO (strip/replace the bad characters, e.g. "SR#412 " → "SR-412"); all-zeros → TYPE | as G12 | as G12 | `gst_fix` label `no:chars` |
| G14 | Invoice numbers used twice in the FY | GSTR-1 › What to fix | `dn.dup` | CHOICE per pair: which keeps the number (default: the earlier keeps it, the later gets "/A"). **Mockup 2** | as G12 | as G12, and a warning: the customer's copy and 2B carry the old number, so tell the customer | `gst_fix` label `no:dup` |
| G15 | Posted to Tally but not in the books read since | GSTR-1 › What to fix | `goneFromBooks` | CHOICE: "Deleted on purpose: drop from Sales" / "Keep counting (I will re-post)" | FinCom flag on the posted record. **Re-posting stays manual** (Import create is a write to Tally: a person presses Post) | GSTLock | — (rare) |
| G16 | Advances where the rate was assumed at 18% | GSTR-1 › What to fix / Advances | `adv.rateFrom==="assumed"` | CHOICE: one rate for all ticked (5/12/18/28) | `b.advFix` (exists) | GSTLock (advance month and adjustment month) | `gst_fix` label `advrate:<r>` |
| G17 | Advances kept on account, not counted | GSTR-1 › What to fix / Advances | `adv.untaxed /on account/` | CHOICE: "These are advances" / "Not advances (security, loan…)" | `b.advFix` | GSTLock | `gst_fix` label `adv:<yes/no>` |
| G18 | GSTR-1 Excel upload errors | GSTR-1 › Upload Excel | gstr1Fix.js preview | **EXISTS** (its own drawer, errors block, warnings ticked) | `b.r1Fix` | — | — |
| G19 | GSTR-1 amendments (filed month changed in Tally since) | Amendments | src/js/13, `b.amendFix` | CHOICE: "Report in next GSTR-1 (9A/9C)" / "Ignore" | `b.amendFix` (exists) | the filed month is the reason; the target month must be open | — |
| G20 | Rejected by customers in IMS | GST › Rejected by customers (CustIms) | CustIms.jsx | CHOICE: one "What to do" for the ticked rows (exists per row → bulk) | `custImsSet` (exists) | target month open | — |

## GST: GSTR-3B / purchase / 2B
| # | List | Page | Count source | Fix type | What the fix is / what is stored | Guards | Learning task |
|---|---|---|---|---|---|---|---|
| P1 | Purchases with no supplier GSTIN | GSTR-3B › What to fix; Checks › 2B vs books ("Input tax with no supplier GSTIN") | src/js/12 l.33; Recon.jsx | **CHOICE "pick from 2B"** where 2B has bills from one GSTIN with the same bill number and amount (±₹1). Otherwise **TYPE**. **Mockup 3** | **new** `b.partyGstin[supplier]` (+ per bill). 2B match and ITC then use it. Tally: T-A FinComFixLedger (owner) | GSTIN check digit; the picked GSTIN's state vs the bill's tax head (wrong head → listed, not changed); 3B month gate; RCM/import rows excluded | `gstr2b_match`? **no**: shared model. Use `gst_fix` label `gstin2b:<gstin>` |
| P2 | Supplier GSTINs that are not valid | GSTR-3B › What to fix | `!gstinValid` | as P1 (2B suggestion one character away) | as P1 | as P1 | as P1 |
| P3 | Purchases marked ITC not to be taken | GSTR-3B › What to fix | `r.blocked` | **INFO** | — | — | — |
| P4 | Inward supplies under reverse charge | GSTR-3B › What to fix | `r.rcm` | **INFO** | — | — | — |
| P5 | 2B reconciliation: amount differs / only in 2B / only in books / IMS pending-rejected / carried | Purchase › Reconciliation (PurchaseGst, ItcReco) | GST2B/M2B match | **EXISTS** (tick + "Set decision…": take, later month, follow up, reject). Restyle to the bf- bar + results | `b.itcDec` (exists) | 3B gate | `gstr2b_match` (exists) |
| P6 | In 2B, no entry in the books | InputRegister › "In 2B, not in the books"; Recon | GST2B | CHOICE: "Book later (follow up)" / "Not ours: reject in IMS" / "Already booked as …" (link) | `b.itcDec` | 3B gate. **Creating the purchase in Tally stays manual** (Import create: a person posts) | `gstr2b_match` |
| P7 | Optional entries with GST (in no return) | GSTR-3B › What to fix | optional vouchers | **MANUAL** | making a voucher regular = ⚠ T-NEW | — | — |
| P8 | Deleted in Tally, credit still claimed | GSTR-3B | goneFromBooks (purchase) | CHOICE: "Reverse in the next 3B (4B(2))" / "Deleted by mistake (re-post by hand)" | Return line in the next 3B (`ItcFinal` adjustments) | money: reversal is a 3B figure; preview shows the 3B line before → after; the next 3B must be open | — |
| P9 | Credit over 3B / final credit adjustments | Final ITC (ItcFinal) | itcFinal | **EXISTS** (Adjustments) | — | — | — |

## GST: filed vs books, GSTR-9
| # | List | Page | Count source | Fix type | What the fix is | Guards | Learning |
|---|---|---|---|---|---|---|---|
| F1 | Sales vs filed: books only / filed only / another period / another tax type / another value | Checks › Filed vs books (Recon, GSTX src/js/56-filed l.212-218) | `issues: period/taxtype/value` | CHOICE: "Report in the next GSTR-1 amendment (9A)" / "Books are wrong: open entry" | `b.amendFix` (exists) | the filed return is never changed; target month open | — |
| F2 | Credit notes not in any return | Filed vs books | GSTX | CHOICE "Report in the next GSTR-1" | `b.amendFix` / r1Fix | s.34(2) deadline: late CN → manual (G7) | — |
| F3 | Tax type over the year (GSTX.taxType) | Filed vs books | GSTX.taxType | same sheet as G1 for open months; filed months → F1 | as G1 | GSTLock | `gst_fix` |
| F4 | Filed returns vs FinCom's working, table by table | Filed returns against FinCom (FiledCompare) | per table figure | **MANUAL**: differences in totals, not documents | — | — | — |
| F5 | GSTR-9 6J gap (credit in 3Bs not in 6B-6H); Table 8 (2B vs books); Table 9 (tax by rate) | GSTR-9 (Annual.jsx, src/js/08) | annual workings | **MANUAL**: annual figures typed/explained; no per-document rows | — | — | — |
| F6 | GSTR-9C unreconciled difference | GSTR-9C | 9C table 5/6 | **MANUAL** (reasons are typed) | — | — | — |
| F7 | E-invoice pre-checks (no PIN, number >16, item HSN, totals differ, IGST/CGST by POS) | Sales invoice › e-invoice (src/js/55) | `EInv.check` | **MANUAL** per invoice (FinCom's own invoices: edit the invoice); number/HSN items reuse G5/G12 rules when the invoice is not yet IRN'd | — | — | — |

## TDS (TdsPage › Return26/Return24, Validate & file `checkReturn`, `TDSMatch.checks` src/js/86, `TDSAudit.notes` src/js/91, Certs, PanBook)
TDS fixes are FinCom's own (`b.tdsEdits`, `b.panFix`, `b.certs`, `b.alloc`, `b.tdsSplits`). **None write to Tally. No new Tally request is needed for TDS** (PAN into the Tally ledger would be T-A FinComFixLedger, owner).
TDS money guard for every row: **the TDS actually deducted and paid is never changed by a bulk fix.** The section, the rate as written, the date, the PAN, the challan link and the remark can change. Any short deduction stays visible as "short ₹x" with its 201(1A) interest.
| # | List | Page | Count source | Fix type | What the fix is / what is stored | Guards | Learning task |
|---|---|---|---|---|---|---|---|
| T1 | Deductees without a valid, operative PAN (206AA) | Validate & file › errors; Deductees | `nopan` (Validate l.~110), `Certs.validPan` | **TYPE once per deductee. Mockup 4.** Suggestions: GSTIN chars 3-12 (ledger/2B GSTIN, **AUTO** when the GSTIN is valid and the 4th character fits the deductee type), the PAN book, last year's filed 26Q, the Tally ledger PAN. Paste many (existing PanPaste) | `b.panFix[party]` (exists). Then the rate questions are worked out again: a 20% 206AA rate question goes away or stays as "short ₹x" | PAN form + 4th char vs type (P/C/F/H/T…); name initial check (5th char) is a warning only; **"operative" cannot be checked offline**: tag "Not checked with the portal"; filed quarter → listed "file a correction (PAN)" and not changed here | **new `tds_fix`** label `pan:<src>` (decision) |
| T2 | PAN inoperative (206AA via 139AA) | Deductees | `panInoperative` | **MANUAL** | only the deductee can link Aadhaar; FinCom cannot make it operative | — | — |
| T3 | Rate questions: section unknown / rate ≠ the law's / certificate (Certs.expected) | Validate & file › Rate questions; Deductions (DedSmart) | `TDSMatch` k:"section"/"rate"; `fixesOf` | **AUTO** for the "safe" ones (already live in DedSmart: the TDS is right and only the rate is written wrong; deduction date before credit). **CHOICE for the rest. Mockup 5**: "Section is wrong → 194J(b)…", "Lower-deduction certificate applies", "Booked rate is right (give the reason / remark)", "Short deducted: keep, show short + interest" | `b.tdsEdits[row]` (section, rate, remark), `b.certs` link | TDS amount unchanged; certificate: within its amount limit and dates, PAN matches; filed quarter → correction; Tally nature still says the old section ("Tally still shows 194C") | `tds_section` is the **shared** model → use new `tds_fix` label `sec:<from>→<to>` (decision) |
| T4 | Lower-deduction certificates (s.197): used beyond the limit / outside dates / PAN differs | Validate › Certificates under section 197 | Certs | CHOICE: "Rows beyond the limit at the normal rate (short ₹x)" / "Open the certificate" | `b.tdsEdits` remark/rate as written | money: TDS unchanged; the short amount is shown | `tds_fix` label `ldc` |
| T5 | Deductions on no challan (untagged) | Validate › errors; Match | `TDSMatch.checks` k:"untagged" | **EXISTS** (Match: tick → Move to challan, Confirm all). Restyle to the bf- bar/results | `b.alloc` (exists) | challan balance never exceeded | matcher rules (exist) |
| T6 | Challan used beyond its tax | Validate › Challans used beyond their amount | k:"over" | CHOICE: "Take the newest deductions off (suggested list)" / "Move them to challan …" | `b.alloc` | the preview shows the challan balance before → after (≥ 0) | — |
| T7 | Split rows gone stale | Validate › errors | k:"stale" | **AUTO** (undo the split and split it again by the same rule; preview) | `b.tdsSplits` | the challan balances checked | — |
| T8 | Deductions on a challan of another section | Validate | k:"chsec" | CHOICE: "Move to a challan of its section (suggested)" / "Leave (minor head is fine)" | `b.alloc` | challan balances | — |
| T9 | Challan of unknown type: which return? | Validate | k:"chtype" | CHOICE: one form (26Q/24Q/27Q/27EQ) for all ticked | challan type in FinCom | — | — |
| T10 | Challan differs between Tally and FinCom | Validate › "Tally and FinCom differ" | k:"tally" | CHOICE: "Use Tally's" / "Keep FinCom's" | `b.challans` | money: the preview shows the challan totals | — |
| T11 | Payment code to confirm (194T / FVU 8.7 / 27Q nature) | Validate | k:"paycode", fvu87 | CHOICE: one code for all ticked | `b.tdsPayKind` (exists) | — | `tds_fix` label `paycode` |
| T12 | Non-resident deductee details missing (27Q) | Validate › Non-resident deductees | k:"nrdetails" | TYPE once per deductee (country, TRC, address) | `b.nrInfo` (exists) | — | — |
| T13 | Collections without a collection code / TCS rate question (27EQ) | Validate › Collection codes | k:"nocode", "tcsrate" | CHOICE: one code for all ticked; rate as T3 | `b.tcsCodes` (exists) | TCS amount unchanged | `tds_fix` label `tcscode` |
| T14 | Possible duplicates | Validate › warnings | k:"dups" | CHOICE: "Not a duplicate" / "Take this one out of the return (kept in the books)" | `notDuplicate`, `tdsx-out` (exist) | money: the totals before → after shown | `tds_fix` label `dup` |
| T15 | Late deduction / late payment interest 201(1A); late fee 234E | Validate › Interest; Interest.jsx | k:"interest","fee" | **MANUAL**: worked out, not an error. The only action, allocating interest/fee on a challan, exists (portion) | — | — | — |
| T16 | Short deduction | Validate › Rate questions "short ₹x" | rate issues | **MANUAL**: the shortfall must be deducted/paid (next payment or own pocket + interest). FinCom never invents deducted tax | — | — | — |
| T17 | Changes in Tally since filing: file a correction | Validate | k:"corr" | **MANUAL**: correction statement on TRACES | — | — | — |
| T18 | TRACES defaults (short payment / short deduction / late) | Validate; TRACES files (src/js/70) | k:"traces" | **MANUAL**: pay via challan + correction; FinCom shows which rows | — | — | — |
| T19 | Deductor's TAN not valid / deductor details missing | Validate › Deductor | k:"tan","dreq" | **TYPE** once (one form, already "Fill in") | client setup | — | — |
| T20 | 24Q needs the salary sheet / salary TDS differs from the sheet | Validate | k:"nosheet","salary" | **MANUAL** (bring the sheet) | — | — | — |
| T21 | Audit notes: TDS top-up with no deductee, TDS debited back, payment far above deducted, receivable ledger, challan split/paise/draft, nature rate still old | Validate › notes (TDSAudit) | `TDSAudit.notes` k:topup/rev/payover/recv/chsplit/chpaise/chdraft/natrate | **MANUAL** (each needs reading the entry); `ledrate` and `sal192` are INFO | — | — | — |
| T22 | Deductions that go on the portal (26QB/QC/QD) | Validate › info | k:"portal" | **INFO** | — | — | — |
| T23 | Client's own 26AS / AIS vs books: only in 26AS / only in books / amount differs | GST · TDS · ITR › 26AS reconciliation (src/js/69 status matched/books/file) | 26AS match | CHOICE: "Book the TDS receivable" is a **write to Tally (Import create)** → manual post. "Not ours / next year" → FinCom note | FinCom note only | — | — |

## Counts (59 lists: GST 36, TDS 23)
| Type | GST (G, P, F) | TDS (T) | Total |
|---|---|---|---|
| Already bulk (live or existing tool: restyle to the bf- look only) | 6: G1 (+F3), G5, G18, P5, P9 | 1: T5 | **7** |
| AUTO (new, preview first) | 2: G12 (when one rule fits), G13 | 1: T7 (T1 rows where the GSTIN gives the PAN and T3 "safe" rows are AUTO inside their lists) | **3** |
| CHOICE (one-choice sheet) | 13: G2, G11, G14, G15, G16, G17, G19, G20, P1, P6, P8, F1, F2 | 10: T3, T4, T6, T8, T9, T10, T11, T13, T14, T23 | **23** |
| TYPE once per party | 3: G3, G4, P2 | 3: T1, T12, T19 | **6** |
| MANUAL | 9: G6, G7, G8, G9, P7, F4, F5, F6, F7 | 7: T2, T15, T16, T17, T18, T20, T21 | **16** |
| INFO (no ticks) | 3: G10, P3, P4 | 1: T22 | **4** |
Many lists are mixed: one list holds AUTO, CHOICE and MANUAL rows (like G1). Each is counted once, by its main type; the chips split the rows.

## Would need a NEW Tally request (⚠ owner approval; NOT designed as automatic)
- G5 HSN into a stock item/ledger in Tally
- G6 rate or taxable value (ledger lines/amounts)
- G1 tax-ledger lines (CGST+SGST ↔ IGST) in Tally (the live fix is FinCom-only)
- P7 making an Optional voucher regular
Already-approved kinds with no app caller (turning them on is the owner's call; shown as a disabled "Also change it in Tally" tick in the mockups): VOUCHERNUMBER (G12-G14), PARTYGSTIN + FinComFixLedger GSTIN (G3, G4, P1, P2), FinComFixLedger PAN (T1), PLACEOFSUPPLY (G1, G2).
