# FinCom design tokens — proposal (next-design-phone)

Status: **proposal for the owner's approval. Not released.** Prototype branch `next-design-phone`, file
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

## Not done in this prototype (next steps if approved)

- Button heights on **desktop** are left as they are (30/36 px); moving them to 32/36/40 goes through `parts/Button.jsx`.
- Page and card heading sizes are defined but not yet applied app-wide.
- A table can't yet choose its key column: the key amount is the first figure in the row (TDS: *Amount paid*, not
  *TDS*; 3B 6.1: *Total tax payable*, not *Tax paid in cash*). A `data-card-amt` per table would fix that.
- BOOKS-08 (Purchase review cards), TDS-08 (payroll name column), TALLY-14 were not prototyped; the same card rule
  covers them once their tables opt in.
- Bank first screen: with the "Which Tally ledger" question still open, the first line starts just below the fold;
  once the ledger is confirmed the first lines are visible.
