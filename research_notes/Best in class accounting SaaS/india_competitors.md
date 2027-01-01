# Indian accounting, GST and CA-automation software: functions, UX, pricing, gaps (for FinCom positioning)

Research date: 1 Jan 2027. About 17 tool calls. Most pricing comes from vendor pages, ICAI member-offer pages and reseller or aggregator listings, which often disagree; conflicts are flagged. tallysolutions.com/whats-new returned 403; the Tally help-site release list was used instead.

## 1. Core platforms: TallyPrime, Zoho Books, Vyapar, Busy, Marg, Giddh, myBillBook, Khatabook

### Takeaway
TallyPrime is still the ledger of record for Indian CA firms. Between 2024 and 2026 Tally moved straight into FinCom's territory: Connected GST (5.0), IMS and 2B recomputation (6.1), Connected Banking with vouchers from bank statements (6.0/7.0), and AI document entry "Docs by Ira" (7.1). Tally's AI is weak for CA firms in three places: it reads only digital bank PDFs, it is per-company and desktop-bound, and it has no multi-client practice view. The SMB billing apps (Vyapar, myBillBook, Khatabook, Busy, Marg) are feeders into the CA's Tally, not CA tools.

### Cited Findings
**TallyPrime release timeline**
- 2.0: Reports in Browser (mobile-friendly access). 2.1: Edit Log. 1.1: e-Invoice and e-Payments — [Tally help: features release-wise](https://help.tallysolutions.com/tallyprime-features-release-wise/)
- 4.0: WhatsApp for Business integration (send invoices and reports), Excel data import, graphical dashboard — [Tally help](https://help.tallysolutions.com/tallyprime-features-release-wise/)
- 5.0: Connected GST (direct return upload and download), automated TDS under Sec 194Q, plug-in management, Arabic and Bangla languages, notifications bell — [Tally help](https://help.tallysolutions.com/tallyprime-features-release-wise/)
- 6.0: Connected Banking (better reconciliation, vouchers created from bank statements, e-payments for 18+ banks), Finance Bill 2025-26 slabs — [Tally help](https://help.tallysolutions.com/tallyprime-features-release-wise/)
- 6.1: IMS (download, act, upload, reset), GSTR-2B recomputation, Edit Log Summary, smarter bank reconciliation, offline GSTR-1 upload via Excel/CSV — [Tally help](https://help.tallysolutions.com/tallyprime-features-release-wise/)
- 7.0 (Dec 2025): SmartFind search, Connected Banking 2.0, ITC reduction in IMS, scheduled auto/cloud backup, JSON import/export, bulk cancellation of e-Way Bill, e-Invoice and vouchers — [Tally help](https://help.tallysolutions.com/tallyprime-features-release-wise/); [Tally 7 release notes](https://help.tallysolutions.com/tally-prime/release-notes-tallyprime-7/)
- 7.1: "Docs by Ira" / TallyIra AI document automation, 8 new invoice templates, Schedule III financial statements, ICICI Bank integration — [What's New in TallyPrime 7.1](https://tallysolutions.com/tallyprime-7-1-whats-new/); [CXOToday](https://cxotoday.com/media-coverage/tallyprime-7-1-introduces-tallyira-and-enhanced-personalisation-for-modern-businesses/)
- Docs by Ira reads purchase invoices, POs, delivery challans and credit/debit notes (supplier, number, date, line items, GST) and drafts vouchers for review. Tally claims 80% time saved on invoice entry — [Tally: Docs by Ira](https://tallysolutions.com/tally/docs-by-ira-ai-invoice-processing/); [Tally AI invoice processing](https://tallysolutions.com/ai-for-business/ai-assisted-invoice-processing-docs-by-ira-tallyprime/)
- **Limits of Tally's bank AI:** supported digital PDFs only. Scanned statements, photos, print-to-PDF, loan statements and credit-card statements are not supported, and Docs by Ira does not reconcile. Upload is through the TallyIra mobile app or Alt+O → Transactions (PDF & Images) — [Tally: bank statement processing for CAs](https://tallysolutions.com/tally/bank-statement-processing-for-cas-in-tallyprime/); [Tally: AI bank statement processing limitations](https://tallysolutions.com/ai-for-business/ai-bank-statement-processing-benefits-and-limitations/)
- 7.2: Protean FVU 1.2 for TDS/TCS. 7.2.1: e-invoice for RCM purchases from unregistered parties, direct IRP connectivity, purchase e-invoice reports — [Tally 7.2 notes](https://help.tallysolutions.com/release-notes-tallyprime-7-2/); [Tally help](https://help.tallysolutions.com/tallyprime-features-release-wise/)
- Tally says a CA can file GST returns for any number of clients on a single licence — [Tally: GST software for CAs](https://tallysolutions.com/gst/gst-software-for-cas-chartered-accountants/)

**TallyPrime pricing**
- Silver ₹22,500 and Gold ₹67,500 one-time (ex-GST). Rental ₹750/month or ₹8,100/year (Silver). TSS ₹4,500/yr (Silver), ₹13,500/yr (Gold) — [Tally TCO guide](https://tallysolutions.com/business-guides/tallyprime-total-cost-of-ownership-india/); [Tally buy page](https://tallysolutions.com/buy-tally); [TSS renewal](https://tipl.tallysolutions.com/renew-tss). One blog lists ₹18k/₹54k, an outlier — [AI Accountant blog](https://www.aiaccountant.com/blog/tally-prime-pricing-india)
- CAs enrolled on or after 1 Jan 2015 get 80% off TallyPrime Gold — [ICAI via search summary](https://bs.icai.org/?p=1576) (not fetched directly)

**Zoho Books India**
- Six plans per organisation per month (ex-18% GST): Free (revenue up to ₹25 lakh), Standard ₹899, Professional ₹1,499, Premium ₹2,999, Elite ₹5,999, Ultimate ₹9,999, about 17% off for annual billing — [PatronAccounting](https://www.patronaccounting.com/blog/zoho-books-pricing-india-2026); [IncorpX on free plan](https://www.incorpx.io/blog/zoho-books-free-plan-25-lakh-limit). Other sources put the annual top tier at ₹7,999/month. Official page: [zoho.com/in/books/pricing](https://www.zoho.com/in/books/pricing/)
- Direct GSTR-1, 3B and 9 filing. E-invoicing on Professional and above via GSP. E-way bill supported. Sources conflict on which tiers include e-invoicing — [PatronAccounting](https://www.patronaccounting.com/blog/zoho-books-pricing-india-2026)

**Vyapar**
- Raised $35.68M over 5 rounds. Latest is a $30M Series B (Jan 2022); sources differ on the lead (WestBridge vs India Quotient) — [CB Insights](https://www.cbinsights.com/company/vyapar/financials); [YourStory](https://yourstory.com/2022/01/funding-vyapar-westbridge-capital-indiamart-india-quotient/amp)
- FY25 revenue ₹69 Cr with a ₹63 Cr loss (Entrackr) vs ₹77.1 Cr (Inc42). IndiaMART holds 28.6% — [Entrackr](https://entrackr.com/fintrackr/vyapar-posts-rs-63-cr-loss-in-fy25-cash-reserve-fades-93-10819211); [Inc42](https://inc42.com/company/vyapar-app/)
- Pricing: Silver desktop+mobile ₹4,399/yr; Capterra shows Desktop Gold at ₹3,399/yr — [productgrowth.in](https://productgrowth.in/tools/compare/vyapar-vs-mybillbook/); [Capterra](https://www.capterra.com/p/180579/Vyapar/pricing/)
- **Vyapar acquired Suvit (Dec 2025) and renamed it Vyapar TaxOne** (see section 2)

**myBillBook (FloBiz)**
- Plus ₹3,490/yr, Pro ₹3,990/yr (desktop included). Vendor-published Play Store rating 4.7 vs Vyapar 4.6 — [myBillBook alternatives page](https://mybillbook.in/s/alternatives); [productgrowth.in](https://productgrowth.in/tools/compare/vyapar-vs-mybillbook/)

**Khatabook**
- $186.5M total raised, latest round Series C — [CB Insights](https://www.cbinsights.com/company/khatabook)

**Busy**
- Free "Express" plan. Paid Start/Smart/Power/Power+ plans, subscription or one-time, in single and multi-user. Cloud subscriptions run about ₹4,999–₹14,999/yr — [Busy blog on pricing](https://busy.in/accounting/breaking-down-the-costs-a-complete-guide-to-accounting-software-prices/); [GetApp](https://www.getapp.com/operations-management-software/a/busy-accounting-software/)

**Marg ERP**
- Basic about ₹8,100–₹13,900 one-time, single user. Built for pharma/FMCG distribution (batch, expiry, schemes) — [itforsme](https://itforsme.in/pricing/marg-erp-india); [Techjockey](https://www.techjockey.com/compare/busy-accounting-software-vs-margerp-9)

### Inferences
- Tally is now the main competitor for "bank entries to Tally" and "2B/IMS matching" at single-company level. FinCom can't win on "we do IMS" alone. It has to win on multi-client throughput: one queue across 50–500 clients, scanned statements, credit-card and loan statements, and learned ledger mapping per client.
- Tally's AI needs a TallyIra app upload or a desktop import per company, so a CA firm's staff still work one client at a time. That is FinCom's opening for a cloud practice dashboard.
- Vyapar and myBillBook each have millions of SMB users whose data ends up in a CA's Tally. Vyapar buying Suvit shows the billing-app-to-CA pipeline is strategically valued.

### Gaps
- No Giddh pricing or feature data found. No confirmed details on TallyPrime Cloud Access hosting or pricing.
- No Play Store download counts or independent ratings for Vyapar, myBillBook or Khatabook. RazorpayX Payroll was not researched (time budget).
- No independent data on Tally's regional-language support beyond Arabic and Bangla in 5.0, or on Hindi UI across the competitors.

## 2. Tally add-ons and CA automation tools (Suvit/Vyapar TaxOne, AI Accountant, Clear, TDS/GST desktop suites)

### Takeaway
The directly comparable category is cheap and crowded. Vyapar TaxOne (ex-Suvit) sells a flat ₹7,000/yr unlimited plan to CAs and claims 10,000+ firms. AI Accountant targets in-house finance teams. Clear and Taxilla own enterprise GST/IMS at ₹80k+/yr or quote-only. Legacy desktop suites (Gen, Saral, Winman, KDK, EasyOFFICE) own TDS and GST return filing at ₹3k–₹14k/yr. Nobody combines all of FinCom's modules in one modern cloud product for CA firms.

### Cited Findings
**Vyapar TaxOne (formerly Suvit)**
- Vyapar acquired Suvit and renamed it in Dec 2025; suvit.io pricing now redirects to taxone.vyapar.com — [AI Accountant blog (competitor, biased)](https://www.aiaccountant.com/blog/suvit-pricing)
- Single Unlimited Plan at ₹7,000/yr (list ₹14,000) plus GST, 7-day trial with no card, 50% ICAI member discount. Older listings show ₹8,999 to ₹12,000/yr, and Suvit's own page once showed ₹10,000 (list ₹20,000) — [AI Accountant blog](https://www.aiaccountant.com/blog/suvit-pricing); [suvit.io/pricing](https://www.suvit.io/pricing); [SourceForge](https://www.sourceforge.net/software/product/Suvit); [Capterra](https://www.capterra.com/p/10031523/Suvit/)
- Features: unlimited bank statements (PDF, image, Excel; claims 400+ banks), sales/purchase entries, masters, Vyapar-to-Tally transfer, client document collection, practice management, GST reconciliation with "30+ validations", WhatsApp reminders, review-before-post. Claims 10,000+ CA firms — [AI Accountant blog](https://www.aiaccountant.com/blog/is-suvit-good-for-tally-automation); [Suvit blog](https://www.suvit.io/post/multi-bank-statement-pdf-to-tally)
- Listed as an ICAI member-offer partner — [ICAI BS](https://bs.icai.org/suvit-2/)

**AI Accountant (Korefi Business Solutions, Bangalore)**
- Reads vendor bills including handwritten ones (claims about 95% accuracy, batches of up to 100). Handles bank and card statements from 50+ banks, including password-protected PDFs. Bill-wise payment allocation, PR vs GSTR-2B matching with status tags, AR/AP/DSO/DPO dashboards, two-way TallyPrime sync with approval before posting, bills sent via WhatsApp, per-workspace pricing (no public price). Claims 500+ paying customers (Nov 2026) — [AI Accountant blog](https://www.aiaccountant.com/blog/is-suvit-good-for-tally-automation) (self-reported, unverified)

**Clear (ClearTax)**
- IMS product live since 14 Oct 2024: bulk accept/reject/pending and IMS-vs-PR reconciliation — [Clear IMS](https://cleartax.in/s/invoice-management-system-gst-ims-solution/); [Clear docs: IMS vs PR](https://docs.cleartax.in/product-help-and-support/for-large-businesses/ims-console/ims-vs-purchase-register-reconciliation)
- ClearMax ITC: 2B reconciliation, Rule 42 and 180-day reversals — [Clear docs: ClearMax ITC](https://docs.cleartax.in/product-help-and-support/for-large-businesses/clearmax-itc)
- CA "Expert Pack": up to 300 GSTINs, 5 users, 3,000 invoices per GSTIN per year, about $1,000/yr renewal; an unlimited-GSTIN tier also exists — [Clear 300 GSTIN pack](https://cleartax.in/services/gst_for_ca_and_experts_pack_300GSTIN/p); [Unlimited pack](https://cleartax.in/services/gst_for_ca_and_experts_pack_unlimitedGSTIN/p)
- Ratings: Capterra 4.5 (30 reviews), G2 3.8 (19). A Trustpilot reviewer says per-GSTIN cost was about ₹3,500 in 2017 and "renewal cost doubles every year" (single anecdote) — [Capterra](https://www.capterra.com/p/265637/ClearTax-GST/reviews/); [G2](https://www.g2.com/products/cleartax/reviews); [Trustpilot](https://ca.trustpilot.com/review/cleartax.in)

**Other GST and TDS tools**
- Taxilla GST automation (PR vs IMS, PR vs 2B) from ₹80,000/yr, aimed at mid-market — [Taxilla](https://taxilla.com/encomply)
- KDK Express GST: cloud, one-click import from Tally/Excel, 500 returns for ₹1,800, unlimited users — [ICAI BS: KDK](https://bs.icai.org/gst-software-kdk/)
- EasyOFFICE: member price ₹5,900 (Basic) and ₹14,000 (Pro) — [ICAI BS: EasyOffice](https://bs.icai.org/easy-office/)
- TDS: Gen TDS ₹3,000–₹6,000/yr; Saral TDS from ₹5,640 per single user (Corporate ₹9,780); Winman TDS ₹6,640–₹13,300; TDSMAN about ₹3,000–₹5,500. Many sell by quotation — [Capterra Gen TDS](https://www.capterra.com/p/10046625/Gen-TDS-Software/); [SoftwareSuggest Saral](https://www.softwaresuggest.com/saraltds-taxation); [Techjockey Winman](https://www.techjockey.com/detail/winman-tds); [AapTaxLaw](https://www.aaptaxlaw.com/accounting-software/tds-return-filing-software-price-india.html)
- ICAI's AI use-case portal lists several other bank-to-Tally automation tools (e.g. "Prime Automation Suite", "Tally Automate") — [ICAI AI use case 259](https://ai.icai.org/usecases_details.php?id=259); [278](https://ai.icai.org/usecases_details.php?id=278)

**Funding context**
- Tracxn: 35 AI finance/accounting companies in India, 14 funded, 2 at Series A+ (e.g. Bluecopa $11.6M) — [Tracxn](https://tracxn.com/d/artificial-intelligence/ai-startups-in-finance-accounting-tech-in-india/__eIVolyU5mnjyQM3CaJU1Rhb4VHYFvNI6wmAjljzv4Ck/companies)
- Vertical AI funding reportedly fell 87% in 2026 — [Chip Dispatch](https://chipdispatch.com/articles/indian-startup-funding-reaches-11-1b-as-ai-nears-fintech)

### Inferences
- Price anchor for a CA firm's bank-to-Tally tool is about ₹7k–₹14k/yr flat, unlimited (TaxOne). TDS suites add ₹3k–₹14k and GST suites ₹2k–₹80k+. A firm today stacks 3–4 tools, and FinCom's bundle can be priced against that stack.
- Clear's per-GSTIN, invoice-capped model and reported renewal hikes are a pain point. Transparent per-firm pricing with a client-count tier is a wedge.
- The only approval-first UX pattern seen is review-before-post, used by Tally, TaxOne and AI Accountant alike. It is table stakes, not a differentiator.

### Gaps
- Could not verify TaxOne's price or the acquisition from Vyapar's own site; the source is a competitor blog. No confirmed TaxCloud, CAOnCloud, Gen GST or Giddh pricing found.
- No funding data for AI Accountant, TaxOne/Suvit's acquisition value, or other "AI accountant for Tally" startups.

## 3. UX patterns, user complaints and gaps FinCom can win on

### Takeaway
The market has converged on one flow: upload a statement or invoice, AI extracts it, the user reviews and maps ledgers, then pushes to Tally, plus WhatsApp for document chasing. Independent user-complaint evidence was thin in this research. The clearest gaps are documented product limits, not reviews: Tally's digital-PDF-only bank AI, per-company workflow, fragmented TDS/GST tools and opaque pricing.

### Cited Findings
- Common UX elements: review before posting (Tally, TaxOne, AI Accountant), WhatsApp document collection and reminders (TaxOne, AI Accountant, Tally 4.0 sharing), mobile upload (TallyIra app, Suvit iOS app), Excel/JSON import (Tally 4.0/7.0) — [Tally help](https://help.tallysolutions.com/tallyprime-features-release-wise/); [AI Accountant blog](https://www.aiaccountant.com/blog/is-suvit-good-for-tally-automation); [Suvit App Store](https://apps.apple.com/mo/app/suvit/id1673310804)
- Tally openly lists AI bank-processing limits: no scanned, photo, credit-card or loan statements, and no reconciliation inside Docs by Ira — [Tally](https://tallysolutions.com/ai-for-business/ai-bank-statement-processing-benefits-and-limitations/)
- Tally's own blog covers what AI bank reconciliation "can and can't do today" — [Tally](https://tallysolutions.com/ai-for-business/ai-in-bank-reconciliation-what-it-can-and-cant-do-today/)
- Complaint evidence: Clear's renewal price hikes (Trustpilot anecdote) and Clear's G2 score of 3.8 vs 4.5 on Capterra — [Trustpilot](https://ca.trustpilot.com/review/cleartax.in); [G2](https://www.g2.com/products/cleartax/reviews)
- Selling AI to sceptical SMEs is hard; Tally's approach covered in [Analytics India Mag](https://analyticsindiamag.com/ai-features/selling-ai-tools-to-sceptic-smes-is-tricky-but-tally-solutions-knows-a-way/) (not fetched)

### Inferences (gaps FinCom can win on)
1. **Multi-client command centre:** one queue of pending bank lines, IMS actions, 2B mismatches and TDS due dates across every client GSTIN/TAN. Tally works per company, and TaxOne's practice management depth is unverified.
2. **Statements Tally can't read:** scanned and photo PDFs, credit-card and loan statements, password-protected PDFs. Tally excludes these and AI Accountant markets them.
3. **Learned ledger mapping per client:** ML suggestions that improve from each client's past Tally vouchers. Everyone offers "mapping", but none publish per-client learning or accuracy metrics. Show confidence scores and an accept-all threshold.
4. **TDS + GST + bank in one product:** TDS is still on desktop suites (Gen, Saral, Winman) outside any bank/GST tool. Bundling 24Q/26Q/27Q prep from Tally data would remove a separate ₹3k–₹14k tool.
5. **MIS for the CA's client:** AI Accountant has AR/AP dashboards for businesses. A CA-branded monthly MIS pack sent over WhatsApp is open ground.
6. **Transparent pricing:** per-firm with client-count tiers, against Clear's per-GSTIN caps and quote-only enterprise tools. Must sit near the ₹7k–₹15k/yr anchor at entry.
7. **Defensibility risk:** Tally ships GST and bank features on every release (IMS 6.1, bank vouchers 6.0, AI 7.1). FinCom's moat must be cross-client workflow, broader document coverage and ML accuracy, not features Tally can copy into a single company file.

### Gaps
- No Reddit (r/IndiaTax), CAclubindia or Play Store review text was retrieved. Complaint themes about Vyapar, myBillBook, Busy, Tally and TaxOne are unverified and need a dedicated pass.
- No data found on Hindi or regional UI in the CA tools, or on GSP/ASP partnership terms and costs for direct GSTN filing.
- No independent accuracy benchmarks for any bank-statement AI (Tally, TaxOne, AI Accountant).
