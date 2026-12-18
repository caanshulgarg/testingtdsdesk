# OCR and document AI for Indian financial documents (bank statements, credit card statements, GST invoices, payroll)

Research date: 2026-12-18. Where INR figures are given they are converted at an assumed ~₹88 per USD (assumption, not sourced; check the live rate). These are list prices before GST.

## Q1. Cloud OCR, document AI and LLM vision: tables, Indian formats, residency, retention, cost per 1,000 pages

### Takeaway
On list price and India residency, the cheapest credible options are AWS Textract Tables in ap-south-1 (about $15 per 1,000 pages, about ₹1,320) and Google Document AI Form Parser in asia-south1 (about $30 per 1,000 pages). Mistral OCR is about 4–8x cheaper ($2–$4 per 1,000 pages) but has no India region, so using it is a cross-border transfer. Open-source VLM parsers such as PaddleOCR-VL now lead the public table benchmarks and can be self-hosted in India at the cost of compute alone. No vendor publishes accuracy figures for Indian bank-statement layouts, rupee formatting or Hindi/mixed text, so a small in-house test set is required before choosing.

### Cited findings

**Google Document AI**
- Form Parser costs $30 per 1,000 pages for the first tier and $20 per 1,000 above it. Layout Parser is $10 per 1,000 pages. The pretrained Invoice parser is billed at $0.10 per 10 pages. Cached copies of the page disagree on whether the tier breakpoint is 1M or 5M pages per month. — [Google Document AI pricing](https://cloud.google.com/document-ai/pricing)
- `asia-south1` (Mumbai) is a single-region location with only limited support. There it supports Form Parser v1.0/v2.0/v2.1, OCR v2.1.1 (Preview only), Custom Extractor (custom/template) and Custom Extractor with GenAI v1.5 (no fine-tuning). It does not support Layout Parser, custom classifier or custom splitter. "You must specify either a regional or multi-regional location for data storage and document processing." — [Document AI locations](https://docs.cloud.google.com/document-ai/docs/regions)

**AWS Textract**
- Prices for the first 1M pages per month (published for US West (Oregon)):
  - DetectDocumentText: $1.50 per 1,000 pages
  - AnalyzeDocument Tables: $15 per 1,000
  - Forms: $50 per 1,000
  - Queries: $15 per 1,000
  - Layout: free when used with Tables
  - AnalyzeExpense (invoices/receipts): $10 per 1,000
  - AnalyzeLending: $70 per 1,000
  - Custom Queries: $25 per 1,000
  - Free tier for new customers for 3 months: 1,000 pages per month of DetectDocumentText and 100 pages per month of Tables/Forms/Layout.
  
  The pricing page makes no statement about training or data use. — [AWS Textract pricing](https://aws.amazon.com/textract/pricing/)
- Since 1 September 2021, Asia Pacific (Mumbai) has been billed at US East rates. At that time Mumbai DetectDocumentText dropped to $1.50 and Forms+Tables to $65. — [AWS price-reduction announcement (2021)](https://aws.amazon.com/blogs/aws/amazon-textract-updates-up-to-32-price-reduction-in-8-aws-regions-and-up-to-50-reduction-in-asynchronous-job-processing-times)

**Azure AI Document Intelligence**
- Billing is per page analysed, and every page is analysed unless a page range is passed. There is a free tier of 0–500 pages per month, and commitment tiers exist for Read, Prebuilt and Custom. The official page showed "$-" placeholders, so no confirmed USD rates could be retrieved. A Microsoft Q&A community answer, not verified, claims about $1.50 per 1,000 pages for Read and about $10 per 1,000 for prebuilt/layout. — [Azure Document Intelligence pricing](https://azure.microsoft.com/en-us/pricing/details/ai-document-intelligence/); [search summary of Azure pricing pages and Q&A](https://learn.microsoft.com/en-us/answers/a/12439288)
- The prebuilt bank statement model is US-only (`prebuilt-bankStatement.us`, v4.0 preview), so it does not cover Indian bank layouts. — [Azure bank statement model](https://learn.microsoft.com/en-gb/azure/ai-services/document-intelligence/concept-bank-statement)
- A Microsoft Q&A answer says Microsoft does not use customer data for other purposes. A community answer says data is not replicated across datacenters by default. Neither is an official retention commitment. — [Microsoft Q&A, availability/replication](https://learn.microsoft.com/en-us/answers/a/1912475); [Microsoft Q&A, compliance](https://learn.microsoft.com/en-us/answers/questions/2148511/verification-of-compliance-for-azure-document-inte)

**Mistral OCR**
- Mistral OCR 3 (Dec 2025) costs $2 per 1,000 pages, or $1 via the Batch API, and annotated pages cost $3 per 1,000. Mistral reports a 74% win rate over OCR 2 on internal benchmarks covering forms, scans, complex tables and handwriting. That figure is vendor-run. — [Mistral OCR 3 announcement](https://mistral.ai/news/mistral-ocr-3); [VentureBeat](https://venturebeat.com/ai/mistral-launches-ocr-3-to-digitize-enterprise-documents-touts-74-win-rate)
- The current pricing page lists OCR 4.1 at $4 per 1,000 pages and "Document AI" at $5 per 1,000. The OCR 3 docs point to 4.1 as its replacement. — [Mistral API pricing](https://mistral.ai/pricing/api/); [OCR 3 model doc](https://docs.mistral.ai/models/ocr-3-25-12)
- Mistral's Help Center says Mistral OCR has Zero Data Retention by default. ZDR does not cover Labs/Preview models. Regional inference (EU endpoint `api.eu.mistral.ai`) is a separate control from ZDR. Third-party gateway listings conflict on ZDR for OCR 4.1. — [Mistral Help: ZDR](https://help.mistral.ai/en/articles/347612-can-i-activate-zero-data-retention-zdr); [Mistral ZDR docs](https://docs.mistral.ai/admin/monitor-comply/zero-data-retention); [Mistral regional inference](https://docs.mistral.ai/studio/regional-inference); [Opper OCR 4.1 listing](https://opper.ai/mistral/mistral-ocr-4-1)

**LLM vision models (Gemini, Claude, GPT)**
- On Vertex AI, ML processing happens in the region where the request is made. Requests sent to the global endpoint "may be processed in any Google Cloud location" and carry no residency guarantee. Gemini Flash-family models appear in the India (asia-south1) tables. Claude on Vertex appears only in the Singapore/Taiwan rows for APAC, not Mumbai. — [Vertex AI data residency](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/learn/data-residency)

**Benchmarks (open source and LLM)**
- OmniDocBench is the main public document-parsing benchmark. It moved from v1.6 to v1.7 on 2026-04-30. — [OmniDocBench README](https://raw.githubusercontent.com/opendatalab/OmniDocBench/main/README.md)
- PaddleOCR-VL-1.8 reports Overall 97.44 and Table TEDS 96.56 on OmniDocBench v1.6. This is a self-reported paper. — [PaddleOCR-VL-1.8 (arXiv 2612.04209)](https://arxiv.org/pdf/2612.04209)
- In one third-party evaluation table, Table TEDS scores were:
  - Marker 1.8.2: 57.88
  - MinerU pipeline: 70.90
  - Gemini 2.5 Pro: 85.71
  - PaddleOCR-VL: 90.89
  - PaddleOCR-VL-1.5: 92.76
  
  Evaluation settings differ between papers, so these scores are not directly comparable across sources. — [LingDT-VL-OCR (arXiv 2603.11044)](https://arxiv.org/pdf/2603.11044)
- In other papers, Gemini 3.x models score about 77–82 Table TEDS. — [PureDocBench (arXiv 2605.07492)](https://arxiv.org/pdf/2605.07492)

### Inferences
- **Cost per 1,000 pages, approximate INR at ₹88/$, list price:**

  | Option | Cost per 1,000 pages | India processing |
  |---|---|---|
  | Textract DetectDocumentText | ₹132 | ap-south-1 |
  | Textract Tables | ₹1,320 | ap-south-1 |
  | Textract AnalyzeExpense | ₹880 | ap-south-1 |
  | Document AI Form Parser | ₹2,640 | asia-south1 |
  | Document AI Layout Parser | ₹880 | not in asia-south1, so a cross-border transfer |
  | Mistral OCR 3 / 4.1 | ₹88–₹352 | EU or global only, so a cross-border transfer |
  | Self-hosted PaddleOCR-VL / Docling | compute only | India hosting is possible |

- **Hindi and mixed text.** None of the vendor pages retrieved document Devanagari accuracy on financial tables. Treat Hindi support as unproven until it is tested on real client documents.
- **Recommended pattern for a small team.** In a Deno/TypeScript backend, digital (text-layer) PDFs, which are most net-banking downloads, should be parsed without OCR, for example with pdf.js text extraction plus bank-specific regex/templates. Paid OCR is only needed for scanned or photographed pages. That cuts paid volume sharply.
- **Integration effort.**
  - AWS and Google have REST APIs callable from Deno with SigV4 or OAuth signing. The npm SDKs (`@aws-sdk/client-textract`, `@google-cloud/documentai`) generally work in Deno through `npm:` specifiers. I could not verify Deno compatibility for these from sources.
  - Mistral is a simple REST call with a bearer key.
  - Self-hosted PaddleOCR or Docling is Python and needs a sidecar service.
- **DPDP flags.**
  - Mistral OCR (EU), Vertex global endpoints, Claude via Anthropic's first-party API, and Document AI Layout Parser (us/eu only) all involve transferring personal data out of India.
  - The DPDP Act broadly permits cross-border transfer except to countries the government blacklists, but the client contracts and RBI expectations of banks' customers may be stricter. See the DPDP note under Q4.

### Gaps
- Azure Document Intelligence USD prices for Read, Layout and Prebuilt could not be retrieved, because the official page rendered placeholders. Use the Azure pricing calculator for Central India.
- I did not confirm Azure Central India availability for Layout or Prebuilt models from an official region matrix.
- I found no source on whether Claude is available with in-India processing on AWS Bedrock ap-south-1. Anthropic and OpenAI first-party API retention and training terms were not retrieved in this pass.
- Google Document AI data-use and training terms were not retrieved. Google Cloud's general terms say customer data is not used for training, but that is not verified here.
- Textract's region-specific pages for 2026 Mumbai rates were not retrieved. The 2021 parity statement is the latest source found.
- I found no independent benchmark on Indian bank statements, rupee lakh/crore formatting (for example 1,23,456.78), or Hindi tables.

## Q2. Indian bank-statement parsing and analysis vendors (Perfios, FinBox, Karza/Signzy, Digitap, Setu, others)

### Takeaway
None of these vendors publishes list prices. Indicative third-party estimates are about ₹15–₹50 per 12-month PDF statement and ₹10–₹30 per statement analysed from Account Aggregator data. All of them sell into lending and underwriting with enterprise contracts. For a small accounting SaaS, the realistic options are a negotiated per-statement deal or a self-built parser.

### Cited findings
- **Indicative pricing (not vendor quotes):**
  - PDF parse of a 12-month statement: ₹15–₹50
  - AA-fed bank statement analysis: ₹10–₹30
  - Net-banking fetch plus parse: ₹20–₹60
  
  Vendor API integration takes an estimated 1–3 weeks. Vendors named are Perfios ("most mature in India"), FinBox BankConnect, Precisa (strong in document forensics), ScoreMe and Karza. — [B2B lending India guide: BSA](https://javajack.github.io/b2b-lending-india/04-integrations/bank-statement-analysis/)
- **Vendor-specific notes:**
  - FinBox: an estimate of ₹15–₹50 per statement at moderate volume, with no published list prices. The source is vendor-affiliated research. — [FinBox Research](https://research.finbox.in/blog/bank-statement-analysis-api-loan-underwriting-india/)
  - Perfios: pricing is not public and runs through an enterprise MSA. — [digiqt Perfios listing](https://digiqt.com/api-details/india/fintech/bank-statement-analysis-perfios)
  - Signzy: usage-based pricing, "contact us" for a quote. — [digiqt Signzy listing](https://digiqt.com/api-details/India/Lending/bank-statement-analysis/signzy-bank-statement-analysis)
- **Features these vendors expose:**
  - tampering flags based on text-layer inconsistencies, font mismatches and totals that don't reconcile
  - a manual review queue for flagged statements
  - de-duplication of multi-page overlaps by transaction hash
  - OCR fallback for scanned PDFs, with variable quality
  
  — [B2B lending India guide: BSA](https://javajack.github.io/b2b-lending-india/04-integrations/bank-statement-analysis/)

### Inferences
- These products are built for credit underwriting: income estimation, bounce detection and fraud. An accounting/TDS product mainly needs accurate transaction rows and running balances, so it pays for analytics it doesn't use.
- At the ₹15–₹50 per statement estimates, a 12-month statement of roughly 20–40 pages costs about the same as Textract Tables. The vendor route buys pre-built templates for Indian banks and tamper detection.

### Gaps
- No verified pricing, API documentation or accuracy figures were found for Perfios, Karza/Signzy, Digitap, Setu or Cygnet.
- I did not establish whether Setu or Digitap offer a standalone PDF statement parser or only AA/data-fetch products.
- I did not check whether these vendors process data only in India or use customer data for model training. Ask for this in the DPA.

## Q3. Account Aggregator route: can a CA firm's software fetch statements with consent?

### Takeaway
Not directly. Only entities regulated by a financial-sector regulator can be an FIU and receive decrypted AA data. Sahamati's FAQ explicitly says unregulated startups cannot be FIUs, and it does not list CAs or tax software. An unregulated SaaS can only take part as a Technology Service Provider for a regulated FIU, or by partnering with a regulated entity. The AA route is therefore not available to the product on its own.

### Cited findings
- **Who can be an FIU.** FIUs are "licensed, regulated entities (REs) under the financial sector regulators (FSRs)": RBI, SEBI, IRDAI, PFRDA and the Department of Revenue. The FAQ says: "No, you cannot be an FIU or FIP if you are not a regulated entity." TSPs are "the sole unregulated entity in the AA-enabled data sharing process", and "only regulated FIUs can receive consented encrypted information from the AA." — [Sahamati FAQ](https://sahamati.org.in/faq/)
- **Onboarding steps:**
  1. Implement the AA technical standards, in-house or through a TSP.
  2. Test in Sahamati UAT (by emailing services@sahamati.org.in).
  3. Complete certification.
  4. Sign the participation terms (URCA accession deed).
  5. Obtain production credentials and set up bilateral commercial terms with each AA.
  
  The FAQ gives no standard timeline. — [Sahamati FAQ](https://sahamati.org.in/faq/)
- **Fees.**
  - Three fees apply per successful data fetch per account, per data packet unit: the FIP Fee, the AA DPI Utility Fee and the Ecosystem Management Fee. The FIU pays all three through its AA. Retries are not billed, and volume discounts apply only to the AA fee.
  - FIUs should not charge customers for sharing data through an AA.
  - There is also a separate annual Sahamati membership fee, amount not stated.
  - The FAQ says this economic model took effect on 1 December 2026.
  
  — [Sahamati FAQ](https://sahamati.org.in/faq/); see also [Hans India on new AA fee-sharing rules](https://www.thehansindia.com/business/new-fee-sharing-reconciliation-rules-kick-in-for-indias-account-aggregator-network-1147495)
- **Indicative costs and paperwork.** A third-party estimate puts TSP charges at ₹5–₹15 per consent plus ₹5–₹15 per fetch, about ₹15–₹50 per fully fetched application. A vendor onboarding guide lists agreements on ₹500 stamp paper with each AA, a TSP agreement and the Sahamati participation terms. — [B2B lending India: AA](https://javajack.github.io/b2b-lending-india/04-integrations/account-aggregator/); [FinBox AA onboarding](https://docs.finbox.in/session-flow/aa-onboarding.html)

### Inferences
- A CA practice or accounting SaaS could only use AA data through a partnership: a regulated FIU, such as an NBFC or another RE partner, fetches the data and shares the derived output. Whether that onward sharing is permitted under the consent's stated purpose would need legal review. For now, the practical path is still the client uploading net-banking PDFs plus parsing.
- The fee model introduced on 1 December 2026 is very recent. Any third-party per-fetch estimates written before it are likely stale.

### Gaps
- No official rupee amounts for the FIP, AA or ecosystem fees, or for Sahamati membership, were found.
- I found no authoritative statement on whether ICAI-regulated CAs, or the "Department of Revenue" category (for example GSTN/tax practitioners), could qualify as FIUs.
- Typical FIU onboarding duration is unknown. No primary source gives one.

## Q4. Best-practice validation so extraction errors never reach the books (plus the DPDP context)

### Takeaway
Rely on deterministic accounting checks, not OCR confidence. Every statement should pass all of these before posting:
- the running balance recomputes row by row
- opening plus credits minus debits equals closing
- the opening balance continues from the previous statement
- transactions are de-duplicated across overlapping pages and files

Anything that fails, or that has low-confidence numeric fields, goes to a human review queue. Nothing posts automatically.

### Cited findings
- Bank-statement analysis vendors flag "totals that don't reconcile" as a tampering signal, route flagged statements to a manual review queue, and de-duplicate multi-page overlaps by transaction hash. — [B2B lending India guide: BSA](https://javajack.github.io/b2b-lending-india/04-integrations/bank-statement-analysis/)
- AWS AnalyzeLending and Textract (Queries, Tables) return per-block confidence. Azure analyses every page unless a page range is passed, which matters for avoiding billing on cover pages. — [AWS Textract pricing](https://aws.amazon.com/textract/pricing/); [Azure DI pricing](https://azure.microsoft.com/en-us/pricing/details/ai-document-intelligence/)
- **DPDP context.**
  - The DPDP Rules 2025 were notified on 13 November 2025, with phased rollout to about 13 May 2027.
  - The Act allows cross-border transfer except to countries the government notifies as restricted. The Rules add that the government may impose requirements where data is made available to a foreign State.
  - Sources conflict on whether the cross-border provision applied immediately or from 13 May 2027.
  
  — [Hogan Lovells](https://www.hoganlovells.com/en/publications/indias-digital-personal-data-protection-act-2023-brought-into-force-); [AZB & Partners](https://www.azbpartners.com/bank/update-indias-digital-personal-data-protection-framework-comes-into-effect/); [Mondaq / Legal500](https://www.mondaq.com/india/data-protection/1706890/a-closer-look-at-the-dpdp-rules-2025)

### Inferences
These are recommended controls, drawn from accounting practice and the vendor features above. They are not taken from a single source.

1. **Running balance.** For each row, check `prev_balance + credit − debit == balance`, with a tolerance of ₹0.00, using integer paise and never floats. A single failing row pinpoints the OCR error, usually a dropped digit or a swapped debit/credit column.
2. **Opening/closing reconciliation.** Check that opening plus the sum of credits minus the sum of debits equals closing. Where they are printed, also match the statement-level totals (count of debits/credits, total debits/credits). Check the opening balance against the previous period's closing balance for the same account.
3. **Format normalisation.** Parse Indian digit grouping (1,23,45,678.90) and the "Cr"/"Dr" suffixes. Recognise the DD/MM/YYYY versus MM/DD ambiguity, and validate dates as monotonic within the statement period. Validate IFSC, account-number masks and GSTIN checksums on invoices. For GST invoices, check that taxable value plus CGST/SGST or IGST equals the total, that rate × base equals tax within ₹1, and that the place of supply matches the IGST-versus-CGST/SGST split.
4. **Confidence gating.** Even if the balance maths passes, route the row to review if any numeric field's confidence is below a threshold, or if OCR and a second extractor disagree.
5. **Dual-extraction cross-check (optional).** For scanned pages, run cheap OCR and an LLM or second engine, and auto-accept only where the amounts agree.
6. **Human review queue.** Show the page image side by side with the highlighted row, require approval before posting, and log the reviewer and the change. Feed corrections back as per-bank templates or few-shot examples. This is the "gets better day by day" loop without training on client data at a vendor.
7. **De-duplication.** Hash each transaction on (account, date, amount, normalised narration, running balance). Including the balance disambiguates identical same-day transactions. Also hash whole files (SHA-256) to block re-uploads, and detect overlapping date ranges between statements.
8. **Tamper signals.** Check PDF metadata and producer, font inconsistencies, and text-layer versus image mismatch.
9. **DPDP.** Prefer India-region endpoints (Textract ap-south-1, Document AI asia-south1 Form Parser, Azure Central India) or self-hosting. Sign a DPA with no-training and short-retention terms. Disclose any EU/US processor, such as Mistral or LLM APIs, in client contracts and privacy notices.

### Gaps
- I found no single authoritative published standard, such as from ICAI or an audit body, specifically for validating OCR-extracted bank statements. The controls above are synthesised.
- Optimal confidence thresholds per vendor were not found. They need calibrating on in-house labelled samples.
