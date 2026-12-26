# FinCom design tokens (next-design-phone)

Status: **approved by the owner (26-Dec-2026), finished for release** on branch `next-design-phone`, file
`app/src/styles/phone.css` (tokens + phone pattern) and `src/js/53-phone.js` (names the card cells).
Built from what the app already uses (arc-tokens.css, app.css). No new brand, no new colours.

```css
:root {
  /* 1. One font family: Inter (already --sans / --font-body). Geist, used only for some headings and
        figures, is dropped: headings and figures use Inter with tabular digits. */
  --font-display: var(--sans);

  /* 2. Type scale: four sizes */
  --fs-caption: 12px;   /* labels, column names, meta, status pills */
  --fs-body:    14px;   /* text, table cells, buttons */
  --fs-title:   16px;   /* card and section titles (h3); the key amount on a phone card */
  --fs-page:    22px;   /* the page title (h2) */

  /* 3. Buttons: three sizes, one radius; touch screens never under 40 px */
  --btn-sm: 32px; --btn-md: 36px; --btn-lg: 40px;
  --btn-touch: 40px;                                  /* min-height on a phone, every button, select, tab, chip */
  --btn-radius: var(--radius-control, 8px);

  /* 4. One number style */
  --num-features: "tnum" 1, "lnum" 1;                 /* tabular, lining figures */
  /* td.n / th.n / [data-numeric]: right-aligned, heading right-aligned too; Indian grouping as today
     (₹1,23,45,678.00 via the app's existing money formatter); totals at a table foot never cut. */

  /* 5. One status pill (the existing .tag tints: ok / warn / bad / info) */
  --pill-h: 22px; --pill-pad: 0 8px; --pill-radius: 9999px; --pill-fs: 12px; --pill-fw: 600;
}
```

## The phone pattern (≤ 600 px)

| Part | Rule |
|---|---|
| Wide table | Each row is a **compact card, ~72–100 px**: checkbox (40×40 tap) · **key label** (left, bold, 2 lines max) · **key amount** (right, 16 px, its column name above it) · two short facts underneath. A chevron shows there is more; **a tap opens every other cell** as label/value lines. Rows with their own tap (a bank line opens its details drawer) keep it. |
| Which tables | Every table already shown as cards on a phone (Bank, Clients, Purchase, …) plus, newly, the TDS deductions (`.wd-table`) and the GST tables (`.tg-fit`, 3B), which used to scroll sideways with no hint. |
| Statements (P&L, BS) | Not cards: the four columns are fitted to 358 px (Particulars wraps, Note narrow, CY and PY both visible, 12 px tabular). |
| Tabs | One horizontally scrolling strip, 44 px tall, with a **fade at the edge while more tabs wait** (`data-more`). |
| Main action | A **bar above the bottom tabs** keeps the page's main button fully visible (Bank: *Create Tally file (n)*); the existing selection bar wraps instead of cutting buttons. |
| Tap targets | 40 px minimum on buttons, selects, inputs, tabs, chips; checkboxes 20 px in a 40 px cell. |

## What it fixes from the audit

SHELL-03 (tap targets), SHELL-04 (one font, one number style, numeric headings right-aligned, one pill, one radius),
BANK-06 (tabs off screen → fade strip), BANK-07 (line cards 406 px → ~100 px; Create Tally file always in reach),
BANK-08 (tap targets), BANK-09 (footer totals no longer clipped on desktop), GST-05 (3B amounts visible, no sideways
scroll), GST-06 (33 px tabs → 44 px), BOOKS-04 (statement numbers no longer cut, previous year visible), TDS-06/07
(deductions show name + amount + PAN/date; tap for TDS, rate, section), TALLY-18 (touch heights).

## Finished for release (26-Dec-2026, after the owner's approval)

- Every page, not only the five of the prototype: 40 px on every button, box, select, fold and tab on a phone (text links
  keep their line and get a 40 px tap area); Inter only (the Windows dialog pictures on the Tally page and code stay as
  they are); numeric headings right-aligned.
- Headings: the page's title 22 px (the header's and a page's own: GST's month, TDS, the return, settings), a card's or
  section's title 16 px; both 600.
- A table names its key amount: `data-card-amt="<column heading>"` on the `<table>` (TDS deductions: *TDS* or *TCS*;
  3B 6.1: *Tax paid in cash*). Without it, the first figure. The key label is the column that names the row (Particulars,
  Supplier, Employee, Name…); the two facts are the date and the status first.
- BOOKS-08: a supplier's name (two lines), its GSTIN and ledger stacked in the card; the bottom bar's buttons wrap two to
  a line. TDS-08: Payroll's employees are cards (the name first); its three figures in one row. TALLY-14: staging-next's own
  fix is kept (the choice on its own line under the row). TALLY-18: covered by the 40 px
  rule. SHELL-07: Overview's tile titles wrap beside their icon; on a phone the header's title has its own line (it was
  under the search button). SHELL-09: Help's guide grows with the page; "TDS: all years" / "TDS: this year". SHELL-10:
  Payroll, MIS, My MIS, Statements, Income tax return and Tally have their own icons.
- Review of 93c26be54: a card has one tick in the tick's place (the row's own; Book TDS, which lay over Select, opens
  with its label); a warning (chip, red figure, missing PAN) is a line of its own on the closed card; a bank card shows
  its ledger, "Suggested: <ledger>" when only suggested; a column under a group heading is named with it (3B 6.1: "Tax
  paid through ITC · Integrated Tax"). tests/run_phone_cards.py.
- Bank on a phone with "Which Tally ledger is this bank account?" open: the question compact, the statement's card
  shorter (More beside the bank's name; the client's name is in the header), so the first line shows on the first screen.
- Desktop button heights are left as they are (30/36 px): moving them to 32/36/40 goes through `parts/Button.jsx`.
