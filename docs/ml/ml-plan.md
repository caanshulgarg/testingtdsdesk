# FinCom learning plan: how FinCom gets better every day

Date: 18 Dec 2026. Based on an offline backtest on staging (SELECT-only; nothing in the product, the DB or the repo was changed).
The draft table design is in `ml-migration-learning-loop.sql`, next to this file. It has not been applied.

## 1. What the backtest showed

**Data.** There were 5,433 bank lines that a person had confirmed (`userSet = true`, with a ledger, state ready, sent or in Tally) across 21 clients.
There were also 22,885 Payment and Receipt vouchers that people entered directly in Tally (not posted by FinCom), across 15 clients.

**Method.** For each client, the most recent month was held out, and the models were trained on everything before it.

**FinCom's current logic.** We re-implemented it in Python, in this order:
1. Saved party rule.
2. Party history.
3. Similar narration.
4. Standard-ledger pattern.
5. Tally ledger-name match.
6. UPI match.

Three things were left out: bill and sales matching, the cross-client book, and written text rules.

| Holdout lines | FinCom rules top-1 | ML top-1 | Hybrid top-1 | Hybrid top-3 | ML ≥0.90: accuracy / lines covered | Rules "auto": accuracy / lines covered |
|---|---|---|---|---|---|---|
| Lines confirmed in FinCom (1,015, 11 clients) | 46% | 72% | **76%** | 88% | 82% / 73% | 75% / 37% |
| Same, leaving out lines whose answer was Suspense (521) | 63% | 57% | **71%** | 77% | 73% / 68% | 64% / 50% |
| Lines people entered directly in Tally (2,097, 13 clients) | 55% | 64% | **66%** | 78% | 87% / 48% | 89% / 25% |

**Accuracy varies widely by client.** For some clients the hybrid gets 95–100% (six clients). For two it gets 13–35% (clients A and B). In both of those, the holdout month changed accounting practice: new per-bank-account or per-kiosk ledgers were created, and lines that used to be parked in Suspense were booked properly. No model can predict a policy change. Drift detection is what catches it.

**A single, firm-wide confidence threshold is not safe.** At ≥0.95 confidence, the hybrid is 81% right on FinCom lines and 90% right on Tally lines.

**A threshold measured for each client is safe.** We set each client's threshold on the month before the holdout, requiring at least 98% precision on at least 20 lines, and then applied it unchanged to the holdout month:
- On FinCom lines, 2 of 11 clients qualified. 9% of lines were auto-confirmed, and 98.9% of those were right.
- On Tally lines, 2 of 13 clients qualified. 6% of lines were auto-confirmed, and 98.4% of those were right.

So auto-confirm can be safe, but today it covers little. It should grow as clean history builds up.

**Cold start** (training on only the most recent N lines):
- With no history, only the Tally ledger-name match works. It gets 1–82% right, about 25% typically.
- With 25–50 confirmed lines, the model reaches 50–90% on clients whose transactions repeat.
- Its confidence is unreliable below about 200 lines.
- Rule: no auto-confirm until a client has at least 200 confirmed lines and one clean month in shadow mode.

**The firm-wide generic-pattern model adds almost nothing.** It covers bank charges, interest, GST, TDS, PF/ESI, income tax and cash. These are only 1–2% of lines, and FinCom's standard-ledger patterns already catch them. When the model is confident (≥0.90) it is 89% right, but it covers about 1% of lines. Do not build it in phase 1.

**Cost.**
- Training takes 0.04–18 s per client on one CPU.
- Scoring takes under 1 ms per line.
- A full model is 1–220 MB.
- A compact model keeps 3% of the weights as float16. It is 35–300 KB for a typical client (largest 5.5 MB) and loses about one point of accuracy. That is small enough to ship to the browser or to precompute.

**Naive Bayes** (count-based, which can be done in plain SQL) scored 60–70% top-1. That is 2–5 points behind the linear model and still well ahead of the current rules.

### Findings to act on now, whatever happens with ML

1. **The "270 rules" are mostly Suspense.** Every time a person sets a ledger, a silent party rule (`auto: true`) is saved. For one client, 240 of its 270 saved rules point to Suspense. Across the 8 clients with the most rules, 1,189 of 1,552 do. Each of these sends that party's future lines straight to Ready → Suspense.

   Fixes:
   - Never save a rule (or a learnt history entry) when the ledger is Suspense.
   - Show the rules with a delete option.
   - Let a person bulk-delete all Suspense rules.

2. **FinCom learns from its own guesses.** `learnRows(posted, "sent")` stores every posted line as history, including lines FinCom auto-readied that no person touched. That is 2,500+ lines in staging. This feedback loop reinforces its own mistakes.

   Fix: learn only from lines where `userSet` is true, or that were found in Tally, or that came from the Tally history.

3. **35% of confirmed lines are Suspense.** Suspense is parking, not a label. Training without Suspense lines raises accuracy on real ledgers from 57% to 61%. It also lets the model say "unsure" on lines that would have been parked.

4. **FinCom does not learn from the Tally history it already holds.** People entered 22,885 bank vouchers directly in Tally, and FinCom ignores them unless a statement line reconciles to one. Training on them as well helps the rules a lot for long-running clients (one client's rules went from 48% to 71%). The ML gained little from it because older practice differs from current practice. Use the Tally history, but weight recent months more.

5. **Typical errors.** Names below are anonymised.
   - **Aggregator settlements.** A line like "NEFT/…/PAYTM PAYMENTS SERVICES LIMITED PA/…" can belong to any of 8 kiosk ledgers. The narration cannot tell them apart; only matching against settlement reports by amount and date can. The model's confidence is correctly low here (0.1–0.3).
   - **Parked versus booked.** Inter-company transfers and IMPS charges were booked to Suspense by the person. The model predicted the "real" ledger (the sister company, or Bank Charges) at 0.99.
   - **One person, several ledgers.** An employee has both a salary ledger and an imprest ledger, and the amount or date pattern decides which. The model mixes them up.
   - **Ledger renamed or duplicated.** "PHONEPE LIMITED" versus "PHONEPE PRIVATE LIMITED", or "RazorPay" versus "RAZORPAY SOFTWARE LIMITED". Rename-following (`label_key`) and merging duplicate ledgers fix most of these.
   - **Truncated card narrations.** "POS …RAZ*SHOPIF" was predicted as a different merchant at 1.00 because the character n-grams were shared. The Tally name match was right. This is why the hybrid trusts a name match when the party is new.

## 2. Where ML helps, ranked by value

| # | Area | Value | Approach | Data we already have |
|---|---|---|---|---|
| 1 | Bank and card ledger suggestions | Highest: every client, every month | Per-client TF-IDF + linear model, with rules and name match first (the backtested hybrid) | Confirmed lines, Tally history |
| 2 | Anomaly checks before posting | High: catches costly mistakes | Statistics, not deep ML: party amount z-score or IQR, GST rate versus the party's or the HSN's usual rate, duplicate detection (same party, amount within ±1, within 7 days), missing monthly entries (rent, salary, EMI absent this month) | Tally vouchers and lines |
| 3 | GSTR-2B to bill matching | High at filing time | Learned similarity (GSTIN exact, invoice-number normalisation, amount and date distance) with a gradient-boosted ranker trained on accepted and rejected matches | gst_itc_doc, gst_itc_bill, 2B decisions |
| 4 | Reading statement and invoice layouts, including scanned PDFs and photos | High for onboarding | Learn column maps per bank and format (already partly done with sheetFormats). For scans, an OCR service (see section 6) and then the same learned layout map | sheetFormats, payrollFormats |
| 5 | TDS section and GST rate suggestions | Medium | Per-party history plus a firm-wide model of the expense-head words → section (194C, 194J, …) and HSN → rate. These are generic patterns, so a shared model is fine here | tally_tds_lines, tds natures, item lines |
| 6 | Sales and purchase ledger choice | Medium | Same model as bank lines, keyed by party, item or HSN | Sales and entries |
| 7 | Payroll head mapping | Low to medium (one-time per format) | Column-name to head classifier, firm-wide (column names are not personal data) | payrollFormats |

## 3. The feedback loop

1. **Capture.** Every confirm, correction, undo, ignore, "found in Tally" and imported Tally voucher becomes one row in `ml_examples`. The row records:
   - what was shown (`suggested_by`, `suggested_p`);
   - what the person chose;
   - the inputs at that moment;
   - `is_human`.

   An undo marks the earlier example `superseded_by`. Auto-posted lines are stored with `is_human = false` and are never trained on. Suspense is stored but excluded from training.

2. **Retrain nightly.**
   - pg_cron puts a job on the pgmq queue at 03:00 IST, and the Python worker picks it up.
   - The worker retrains only clients that have new examples, plus anything older than 7 days.
   - It weights recent months more, since accounting practice changes.

3. **Register each model.** `ml_models` records the version, training window, holdout metrics, compact artifact (Storage path plus SHA), size and status. Status moves through shadow → live → retired or rolled back.

4. **Shadow mode first.**
   - The new model's top 3 are written to `ml_scores` and shown only as "ML would say …" (or not shown at all).
   - `ml_accuracy` counts how often the model would have been right.
   - Nothing changes for the user until a client earns live status.

5. **Auto-confirm a client only once it earns it.** The model may mark lines Ready, but only when all of these hold:
   - the client has at least 200 confirmed lines;
   - its last shadow month had at least 98% precision on at least 20 lines at threshold t;
   - the line scores at or above t;
   - no anomaly flag is raised on the line.

   Everything else stays "suggested". Rules and history keep working exactly as today. ML fills the gaps and ranks the dropdown.

6. **Accuracy dashboard.** For each client and month, show:
   - accepted / corrected / auto_ok / auto_bad, split by source (rule, history, ML, hybrid);
   - unseen parties %;
   - new ledgers created.

   This is the visible "it gets better every day" chart.

7. **Roll back.** Revert to the previous version (or to rules-only) if either of these happens:
   - a new model's holdout top-1 drops more than 3 points below the live model's;
   - live auto_bad goes above 2% in a week.

   Every promotion and rollback is logged in `ml_runs`.

8. **Detect drift.** Each night, compute for each client:
   - the share of lines from unseen parties;
   - the share of ledgers created this month;
   - the share of corrections against high-confidence predictions.

   A spike pauses auto-confirm for that client and shows "practice changed?" to the reviewer. That is what happened with client A (per-bank-account ledgers) and client B (moving from Suspense to real ledgers).

## 4. Where it runs

- **The bridge stays plain.** No AI, no model and no scoring in the bridge. It only reads and posts, as today.
- **Training.** A small Python worker (scikit-learn, under 300 lines) reads `ml_training_rows` with a service key and writes models to Supabase Storage and to `ml_models`. A small machine is enough.
- **Serving, option A (recommended).** The worker precomputes `ml_scores` for every open bank line after each upload (a pgmq job) and nightly. The app reads scores with the rows, so there is zero added latency.
- **Serving, option B.** Download the compact model (35–300 KB) once per client and score in the browser in JavaScript. This is a TF-IDF lookup plus a sparse dot product, under 1 ms per line. Use it as a fallback when scores are stale, for example right after an upload.
- **Posting never waits on ML.** If scores are missing, the screen shows today's rules and history suggestions.
- **pgvector** is available on this Supabase project but not installed. It is not needed for phase 1. TF-IDF beat what an embedding nearest-neighbour would add for bank narrations. Consider it later for invoice-line or item matching and for "find similar documents".
- **Supabase Edge Functions** (Deno) cannot run scikit-learn, and their CPU limits are too tight for training. Use them only to enqueue work.

## 5. Privacy and the DPDP Act

- **Per-client models.** Each client's data trains only that client's model, which is stored under that client's firm and client ID.
- **The shared model sees only generic patterns.** It learns only words seen in at least 3 different clients' narrations, plus direction, mode and amount bucket. That excludes party names, people's names, UPI IDs and account numbers. It predicts a head (bank charges, TDS, …), never a party ledger.
- **Narrations are personal data under DPDP 2023.** They contain names, UPI handles and account fragments.
  - The firm is a Data Processor for its clients, who are the Data Fiduciaries.
  - Using their data to improve suggestions for that same client is within purpose. This should be stated in the engagement letter and terms.
  - Training a cross-client model on party data would not be within purpose. The design avoids it.
- **Security and retention.**
  - Keep reasonable security safeguards: RLS on every ML table, service key only on the worker, encrypted storage.
  - Delete a client's examples, models and scores when the client leaves (retention ends with the purpose).
  - Log every model build in `ml_runs`.
- **Cross-border transfer.** DPDP allows transfer abroad except to notified countries. Keeping training and storage in India (Supabase and the worker in Mumbai) avoids the question and suits CA clients' expectations.
- **The existing "Ask Claude" button already sends data abroad.** It sends narrations, the client name and the ledger list to an LLM API outside India. With in-house ML, routine ledger suggestions no longer need it. Keep it opt-in, per firm, and say clearly what leaves.

## 6. Services to buy (rough monthly cost, INR)

| Need | Options | Data leaves India? | Rough cost per month | Needed? |
|---|---|---|---|---|
| Python worker (nightly training plus scoring) | Small VM in Mumbai: AWS Lightsail ap-south-1, DigitalOcean Bangalore, or E2E Networks (Indian provider); Fly.io (has a Mumbai region); Railway or Render (Singapore or US) | No for the Mumbai VMs and Fly.io bom; yes for Railway and Render | ₹500–1,200 (1–2 GB VM); Fly.io ₹400–1,000 | **Yes, the only new service for phase 1** |
| Storage for models | Supabase Storage (already in the plan) | Same region as the project | ₹0–200 | Already have |
| Scheduler / queue | pg_cron and pgmq (both already installed) | No | ₹0 | Already have |
| pgvector | Supabase extension `vector` 0.8.2 (available, not installed) | No | ₹0 | Not for phase 1 |
| Embeddings / LLM API | Not needed for ledgers. If wanted later: OpenAI, Anthropic or Google embeddings (data goes to US or global endpoints); Azure OpenAI or Google Vertex in Indian regions (keeps data in India); or a self-hosted small embedding model on the worker (free, CPU) | Depends; avoidable | ₹0 (avoid), or ₹500–3,000 at FinCom's volume | **No.** Avoid it |
| OCR for scanned statements and photos | Google Document AI (asia-south1), AWS Textract (ap-south-1), Azure Document Intelligence (Central India): about USD 1.5 per 1,000 pages for text, more for tables and forms. Self-hosted Tesseract or PaddleOCR on the worker is free but weaker on dense statements | No, with the Indian regions | about ₹130–1,500 per 1,000 pages; maybe ₹500–3,000 a month at current volume | Phase 3 only |

**Minimum: one small Mumbai VM (about ₹600–1,200 a month).** Everything else is already in Supabase.

**With no new service at all, you can still:**
- Do findings 1–4 above. They are pure app changes, and the Suspense rules and self-learning fixes alone remove a large share of today's wrong auto-readies.
- Build a count-based (Naive Bayes-style) model in plain SQL, scheduled nightly with pg_cron. It backtested at 60–70% top-1 against 46–55% for today's rules.
- Run the anomaly checks as SQL views.

## 7. Phased plan

**Phase 0 (week 1, no new service; app fixes).**
- Stop saving party rules and history for Suspense.
- Stop learning from auto-posted lines that no person touched.
- Show and delete saved party rules, including "delete all Suspense rules".
- Start writing `ml_examples` (apply the migration on staging first).

**Phase 1 (weeks 2–4): bank ledger ML in shadow mode.** The backtest supports it: hybrid top-1 is +30 points over the rules on FinCom lines and +11 points on Tally lines, and top-3 is 78–88%.
- Deploy the worker on a Mumbai VM.
- Run the nightly per-client model, trained on confirmed lines plus Tally history, with no Suspense and recent months weighted more.
- Precompute `ml_scores`.
- In the bank screen, rank the ledger dropdown by the hybrid, and show "ML suggests X (92%)" only where rules have no answer.
- Add the accuracy dashboard per client per month.
- Auto-confirm stays off.
- Built (migration 249, `server/ml-nightly/`): the nightly job writes `ml_predictions` in shadow mode; the daily morning learning report reads `ml_runs`, `ml_client_metrics` and `ml_learned`.

**Phase 2 (months 2–3).**
- Turn on per-client auto-confirm for clients that meet the gate. Expect 5–10% of lines at first, growing as clean history builds up.
- Add drift detection, auto-rollback and anomaly checks before posting (duplicates, unusual amount for a party, missing monthly entries, GST rate mismatch).

**Phase 3 (months 3–6).**
- GSTR-2B ↔ bill matching ranker.
- TDS section and GST rate suggestions (a firm-wide generic model is acceptable here).
- Sales and purchase ledger choice using the same pipeline.
- OCR for scanned statements (Document AI or Textract in a Mumbai region).
- Learned layouts per bank.

**Phase 4.**
- Payroll head mapping.
- pgvector for document similarity, only if a measured need appears.
