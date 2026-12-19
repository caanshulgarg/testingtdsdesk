# India Account Aggregator (AA) framework as a bank-feed source for an accounting SaaS (FinCom)

Research date: 19 Dec 2026. Many figures come from vendor blogs, and some vendors (CASParser) sell AA alternatives. The provenance of each figure is noted. Business Standard articles returned 403, so their figures come from search snippets only.

## 1. Which AAs are live, and who leads?

### Takeaway
About 16–17 RBI-licensed NBFC-AAs operate, of which roughly 13 have live bank (FIP) integrations. Anumati (Perfios), CAMS Finserv, OneMoney, Finvu and NADL have the widest FIP coverage. I found no public source giving a per-AA consent or volume market share. The ecosystem passed 300M cumulative consents by Sept 2025, and RBI recognised Sahamati as the AA SRO on 5 June 2026.

### Cited Findings
- 17 AAs operate and 13 have live FIP integrations (data as of March 2026). Approximate live FIPs per AA: Anumati 80+, CAMS AA 70+, OneMoney 65+, Finvu 60+, NADL 60+. Upmint, Cygnet, PB Financial and Scoreme have zero live FIPs. — [CASParser, State of AA 2026](https://casparser.in/blog/state-of-account-aggregator-2026/) (vendor blog)
- Licensed AAs named in a policy summary: Finvu, OneMoney, CAMS Finserv, Anumati, PhonePe AA. — [IMPRI policy update](https://www.impriindia.com/?p=74028) (seen via search snippet)
- AAs named in a lending-integration guide: Finvu, OneMoney, Saafe, CAMS Finserv, Anumati, NeSL (NADL). The guide recommends integrating 3–4 AAs at once. — [B2B lending India guide](https://javajack.github.io/b2b-lending-india/02-regulatory/account-aggregator-rules/)
- Network size in 2026: 1,120 live regulated entities, 176 FIPs, 1,020 FIUs, 17 operational AAs; more than 450M consent requests fulfilled; 294M linked accounts. — [eCorpIT builder's guide 2026](https://ecorpit.com/account-aggregator-integration-fintech-builders-2026/)
- An earlier count gave 179 FIPs, 748 FIUs and 16 AAs. — [Business Standard, Oct 2025](https://www.business-standard.com/finance/news/nbfcs-lead-account-aggregator-consents-in-fy25-with-60-share-125100600872_1.html) (snippet only)
- 300M cumulative consents by Sept 2025. — [Sahamati Credit Reimagined H1 FY26](https://sahamati.org.in/wp-content/uploads/2026/01/Credit-Reimagined-H1-FY26-Abridged-1.pdf) / Sahamati newsletter (snippet)
- Consents by FIU type in FY25: NBFCs (276 FIUs) held 60.08% of consents and capital-markets entities about 35%. Lending FIUs accounted for about 65% of successful consents. — [Business Standard](https://www.business-standard.com/finance/news/nbfcs-lead-account-aggregator-consents-in-fy25-with-60-share-125100600872_1.html); [Sahamati/MicroSave Sept 2025 deck](https://www.microsave.net/wp-content/uploads/2025/09/Microsave-and-Sahamati-workshop-__-AA-Ecosystem-Overview-Sahamati-.pptx.pdf)
- RBI recognised Sahamati as the SRO for the AA ecosystem on 5 June 2026, after a call for applications on 12 March 2025. — [eCorpIT](https://ecorpit.com/account-aggregator-integration-fintech-builders-2026/)
- Sahamati's CEO said 40–50% of institutions work with only 2–3 AAs. RBI is pushing interoperability, so any AA should reach any FIP. A cutoff for interoperability was set at 1 Dec 2026. — [Elets BFSI, Oct 2026](https://bfsi.eletsonline.com/sahamati-defers-account-aggregator-pricing-model-december-1-fiu-fip-fees/); [Business Standard, Nov 2026](https://www.business-standard.com/amp/finance/news/cutoff-for-interoperability-in-account-aggregator-network-now-december-1-126112700907_1.html) (headline)
- New RBI "NBFC – Account Aggregator Directions, 2025" dated 28 Nov 2025 replace the 2016 Master Direction. — [RBI draft/directions page](https://rbi.org.in/Scripts/BS_ViewREwiseDraftDirections.aspx?id=233) (via search snippet)

### Inferences
- Once interoperability is enforced (from Dec 2026), the choice of AA matters less for coverage and more for uptime, SDK quality and support. Integrating 2 AAs, or one TSP that routes to several, is still prudent.
- Anumati (Perfios) and Finvu are commonly cited as the leaders, but I could not verify this with consent-share data.

### Gaps
- No per-AA consent or fetch market share is public in what I found. Sahamati dashboards may have it but were not retrievable.
- Setu's own AA licence status and Protean/Yodlee AA live status were not verified.

## 2. Who can be an FIU, and is there a TSP route?

### Takeaway
An FIU must be an entity regulated by RBI, SEBI, IRDAI or PFRDA. Sahamati also lists the Department of Revenue, which covers GSTN on the FIP side. An unregulated accounting SaaS like FinCom cannot be an FIU directly. TSPs are "the sole unregulated entity" in the AA flow, but a TSP builds and operates the FIU module on behalf of a regulated FIU and cannot itself be the licensed user. FinCom's realistic routes are: (a) partner with a regulated FIU (an NBFC, a bank, or a SEBI-registered entity) that requests data for a permitted purpose; (b) obtain a licence; or (c) bypass AA altogether. I found no 2024–2026 change that admits accounting or GST-compliance firms or CA firms as FIUs.

### Cited Findings
- Sahamati FAQ: "No, you cannot be an FIU or FIP if you are not a regulated entity." Membership is limited to entities regulated by RBI, SEBI, IRDAI, PFRDA or the Department of Revenue. — [Sahamati FAQ](https://sahamati.org.in/faq/)
- Sahamati FAQ: a TSP is "the sole unregulated entity in the AA-enabled data sharing process". TSPs implement the API standards, analytics and UI. — [Sahamati FAQ](https://sahamati.org.in/faq/)
- RBI directions define an FIU as an entity registered with and regulated by any financial sector regulator. — [RBI Master Direction](https://rbi.org.in/scripts/BS_ViewMasDirections.aspx?id=10598)
- A fintech without an NBFC, lending or investment-advisory registration "cannot directly become" an FIU. The two routes are to obtain a licence or to partner with a regulated entity that acts as FIU. A TSP "cannot itself be the licensed participant". A TSP is recommended for teams under 20 engineers. — [eCorpIT](https://ecorpit.com/account-aggregator-integration-fintech-builders-2026/); [CASParser](https://casparser.in/blog/state-of-account-aggregator-2026/)
- RBI change of Oct/Nov 2023 (sources differ on the month): a regulated entity that joins as an FIU must also join as an FIP if it holds financial information. This roughly doubles integration scope. — [CASParser](https://casparser.in/blog/state-of-account-aggregator-2026/) (Oct 2023); [eCorpIT](https://ecorpit.com/account-aggregator-integration-fintech-builders-2026/) (Nov 2023)
- TSPs named: Setu, FinBox, OneMoney's FIU SDK. — [B2B lending guide](https://javajack.github.io/b2b-lending-india/02-regulatory/account-aggregator-rules/). Setu sells an "Account Aggregator gateway" for FIUs. — [Setu](https://setu.co/data/account-aggregator)
- GSTN is an FIP. GSTR-1 and GSTR-3B are shareable, and consent comes from the Primary Authorised Signatory whose mobile number is seeded in GSTN. GSTR-1/3B is live via GSTN on 13 AAs (March 2026). — [Sahamati](https://sahamati.org.in/?p=1258834) (snippet); [eCorpIT](https://ecorpit.com/account-aggregator-integration-fintech-builders-2026/)
- Under the Dec 2026 economic model, "tech middlemen" (TSPs) get no share of the standard fee. CASParser expects TSPs to raise their own platform fees. — [Business Standard headline, Oct 2026](https://www.business-standard.com/industry/banking/account-aggregator-network-gets-a-rate-card-tech-middlemen-cut-out-126101201021_1.html); [CASParser pricing](https://casparser.in/blog/account-aggregator-pricing-2026/)

### Inferences
- The most plausible legal structure is a partnership with a regulated FIU. For example, an NBFC or bank offering working-capital or credit products to FinCom's SME clients could raise the consent with a purpose code that covers account monitoring or aggregation, with FinCom as a TSP or front-end. The purpose code, data-use and onward-sharing limits must be checked with the partner's compliance team. Data passing from the FIU to FinCom for bookkeeping may not fit the consented purpose.
- Other TSP names in the brief (Finarkein, Perfios, Digitap, Moneyone) were not verified as TSPs in this pass. Perfios owns Anumati AA.

### Gaps
- I did not find the exact list of AA purpose codes, or whether any purpose code covers "accounting/bookkeeping by a third party".
- I found no evidence of a new FIU category for CA firms, accounting software or GST Suvidha Providers.

## 3. Certification: Sahamati membership, ReBIT specs, time and cost

### Takeaway
Certification uses a Sahamati-empanelled auditor and is tied to a ReBIT spec version. Ongoing duties are quarterly self-tests and a CISA IS audit every 2 years. Expect 5–10 months and ₹5–25 lakh+ in year one (vendor estimate). Sahamati membership fees are annual but not public.

### Cited Findings
- The empanelled auditor certifies security, API schema, FI schema and Central Registry integration. A ReBIT spec revision triggers re-certification. Quarterly self-tests and an IS audit every 2 years by a CISA auditor follow go-live. — [eCorpIT](https://ecorpit.com/account-aggregator-integration-fintech-builders-2026/)
- Timeline 5–10 months; first-year cost ₹5–25 lakh+ (CASParser estimate, "order of magnitude"). — [CASParser](https://casparser.in/blog/state-of-account-aggregator-2026/); [eCorpIT](https://ecorpit.com/account-aggregator-integration-fintech-builders-2026/)
- Sahamati: "We strongly recommend FIP/AA/FIU to get their implementation certified"; all members must follow the Certification Guidelines. Fees are annual by bank transfer and vary by licence type and category, with no amounts on the FAQ. — [Sahamati FAQ](https://sahamati.org.in/faq/)

### Inferences
- Through a TSP partner (as a non-FIU), FinCom would likely not certify itself. The regulated FIU and its TSP carry certification.

### Gaps
- Sahamati membership fee amounts were not found publicly.

## 4. Business accounts: current accounts, companies, partnerships, LLPs

### Takeaway
This is the key blocker. As of late 2025 and early 2026, AA supports single-holder savings accounts at all live banks and sole-proprietor current accounts (including CC/OD) at most banks. Current accounts of companies, partnerships, LLPs and trusts are excluded, and joint accounts are not supported. The ReBIT schema already has a CURRENT account type and a JOINT holder type, so the gap is bank and consent implementation, not the spec. Most of FinCom's corporate and LLP clients cannot be served via AA today, while proprietorship clients can.

### Cited Findings
- "All the Banks that have gone live as FIPs are allowing consent requests to be raised for Savings Accounts held by a single person and some of the Banks are also live on Sole Proprietor Current Accounts." This includes CC/OD per the ReBIT Deposit Schema. NRE/NRO accounts are not discoverable. The page is updated daily; status was given as of 14 Nov 2025. — [Sahamati, account types activated](https://sahamati.org.in/account-types-activated-on-aas/)
- Sole-proprietor current accounts are supported at about 65 of 72 banks. Non-sole-proprietor current accounts (partnerships, companies, trusts) are excluded, and joint accounts are "not supported by any bank" (March 2026). — [CASParser](https://casparser.in/blog/state-of-account-aggregator-2026/); [eCorpIT](https://ecorpit.com/account-aggregator-integration-fintech-builders-2026/)
- ICICI Bank: savings and current account statements can be shared "for individuals"; "currently statements of only single / individual accounts can be shared"; for business entities, GST data can be shared. — [ICICI Bank AA page](https://www.icici.bank.in/account-aggregator)
- Sahamati FAQ: "AA is for both individuals and enterprises" (in principle). — [Sahamati FAQ](https://sahamati.org.in/faq/)
- FIP coverage as of Sept 2025: 12/12 public sector banks and 14/21 private banks live. — [Sahamati Pragati session, Sept 2025](https://sahamati.org.in/wp-content/uploads/2025/10/Pragati-Session-__-Strategies-to-boost-AA-success-rates-__-10th-Sept-2025-__-Website-Update-1.pdf) (via snippet)
- The ReBIT deposit schema has AccountType values SAVINGS and CURRENT, and Holders type values SINGLE and JOINT. — [ReBIT deposit schema](https://specifications.rebit.org.in/api_schema/account_aggregator/documentation/deposit.html)

### Inferences
- Consent for a company account would need an authorised-signatory and mandate model, possibly linked to corporate net banking. Nothing live covers this. The GSTN precedent (consent by the primary authorised signatory whose mobile is seeded in GSTN) shows how it could be designed.

### Gaps
- No bank-by-bank list was retrievable; the Sahamati table did not render. No announced timeline for non-individual or company current accounts was found.

## 5. Data freshness, fields and reliability

### Takeaway
Transaction data includes narration, reference (cheque or ref no., with no separate UTR field), running balance, value date and txnId, which is enough for bank reconciliation. Recurring consents (e.g. DAILY or MONTHLY frequency) allow repeated fetches within the consented range. Bank statements typically go back 12–36 months. Exact frequency caps and uptime figures were not found.

### Cited Findings
- Transaction attributes: type (debit/credit), mode, amount, currentBalance, transactionTimestamp, valueDate, txnId, narration, reference. Summary has currentBalance, currentODLimit and drawingLimit. — [ReBIT deposit schema](https://specifications.rebit.org.in/api_schema/account_aggregator/documentation/deposit.html)
- "For recurring consents, multiple fetches are allowed over time, each respecting the maximum data range limit." — [Sahamati FAQ](https://sahamati.org.in/faq/)
- Consent frequency options are ONETIME, MONTHLY, DAILY, etc. Bank statements typically cover the last 12–36 months. Schemas vary slightly by bank, so normalisation is needed. — [B2B lending guide](https://javajack.github.io/b2b-lending-india/02-regulatory/account-aggregator-rules/)
- Depository and MF data return 2 years per fetch. — [CASParser pricing](https://casparser.in/blog/account-aggregator-pricing-2026/)
- Customers can revoke consent at any time, so consent can lapse between scheduled fetches. Account discovery and linking must happen before consent. Not every FIP connects to every AA. — [eCorpIT](https://ecorpit.com/account-aggregator-integration-fintech-builders-2026/)
- Sahamati ran a Sept 2025 session titled "Strategies to boost AA success rates", which shows that success rates are a recognised problem. — [Sahamati](https://sahamati.org.in/wp-content/uploads/2025/10/Pragati-Session-__-Strategies-to-boost-AA-success-rates-__-10th-Sept-2025-__-Website-Update-1.pdf)

### Inferences
- Daily feeds look feasible under a DAILY recurring consent. Since pricing is per successful fetch per account, daily pulls cost about 30x monthly pulls (see §6).

### Gaps
- Regulatory or Sahamati caps on fetches per day or per consent period, and on maximum consent duration, were not found. Per-bank success-rate and uptime numbers were not found.

## 6. Pricing (INR)

### Takeaway
From 1 Dec 2026 (deferred from 1 Nov), Sahamati's economic model imposes a standard fee per successful fetch per account (per DPU). It is billed by the AA and split between the AA (DPI fee), the FIP/bank, and Sahamati (ecosystem fee). The fee excludes GST and the TSP's own platform fees. Exact per-fetch rates for bank-statement data were not obtained from a primary source. Reported pieces: about ₹2.80 to the bank and ₹0.40 to Sahamati per unit, and a ceiling of ₹96 per account for 20 years of investment history (about ₹9.60 per 2-year fetch). Pre-2026 vendor estimates range from ₹2.5 to ₹30 per fetch.

### Cited Findings
- Fees are payable "per successful data fetch for each account, for every data packet unit (DPU) delivered". The FIP fee applies only where a pricing matrix is published. Fees exclude taxes. — [Sahamati FAQ](https://sahamati.org.in/faq/)
- Three-part fee (AA DPI utility fee + FIP fee + Sahamati ecosystem fee), one bill raised by the AA, replacing bilateral deals. Circular dated 26 Oct 2026; rollout moved from 1 Nov to 1 Dec 2026. — [Elets BFSI](https://bfsi.eletsonline.com/sahamati-defers-account-aggregator-pricing-model-december-1-fiu-fip-fees/)
- Business Standard reported ₹2.80 to the bank and ₹0.40 to Sahamati, with the remainder to the AA. It is unclear which data type this covers. — [Business Standard, Oct 2026](https://www.business-standard.com/industry/banking/account-aggregator-network-gets-a-rate-card-tech-middlemen-cut-out-126101201021_1.html) (snippet only; unverified)
- Rate card for 20 years of investment history: max ₹96 per account (₹192 for 2 accounts, ₹480 for 5), before volume discounts and GST. The Sahamati CEO said the card will be reviewed 6 months after launch. — [CASParser pricing](https://casparser.in/blog/account-aggregator-pricing-2026/); [Elets BFSI](https://bfsi.eletsonline.com/sahamati-account-aggregator-fees/) (snippet)
- Pre-2026 vendor estimates conflict:
  - Finvu: about ₹2.50 per fetch plus ₹3–6 per active account, with no public rate card. — [productgrowth.in Finvu](https://productgrowth.in/tools/banking-api/finvu/)
  - Finvu: ₹20–30 per fetch. — [digiqt](https://digiqt.com/api-details/india/fintech/account-aggregator-api-finvu)
  - Setu: about ₹10–25 per successful fetch, with no public price list. — [productgrowth.in Setu](https://productgrowth.in/tools/banking-api/setu/)
  - Generic TSP: ₹5–15 per consent plus ₹5–15 per fetch. — [B2B lending guide](https://javajack.github.io/b2b-lending-india/04-integrations/account-aggregator/)

### Inferences
- These are illustrative calculations only, not quotes. Assuming about ₹4–10 all-in AA fee per fetch per account plus TSP markup:
  - Monthly fetch: about ₹5–40 per account per month.
  - Daily fetch: about ₹150–900 per account per month. This makes daily AA feeds expensive compared with one consolidated monthly or weekly pull.
- The per-account cost is small relative to CA-firm fees, but the TSP platform minimums (not public) may dominate at low volume.

### Gaps
- The official Sahamati circular with deposit/bank-statement rates per DPU was not retrieved. TSP platform fees and minimums (Setu, FinBox, etc.) are not public.

## 7. Integration effort, limitations and pitfalls

### Takeaway
The main issues are regulatory dependency (no direct FIU route), exclusion of non-proprietor business accounts, consent drop-off and revocation, FIP–AA coverage fragmentation, schema variation and DPDP obligations. A PDF or other fallback is mandatory.

### Cited Findings
- Recommended practices:
  - Support PDF-upload fallback.
  - Normalise bank-specific schemas.
  - Automate consent expiry, revocation and re-consent.
  - Delete data at consent end and keep evidence of deletion.
  - Treat the data as personal data under DPDP: purpose limitation and withdrawal.
  - Source: [B2B lending guide](https://javajack.github.io/b2b-lending-india/02-regulatory/account-aggregator-rules/)
- Seven consent endpoints. Skipping /Consent/fetch after notification causes FIP rejections. Store consent artefacts and logs in your own schema. — [eCorpIT](https://ecorpit.com/account-aggregator-integration-fintech-builders-2026/)
- DPDP: consent-manager registration takes effect around Nov 2026, with full compliance around May 2027. Whether AAs count as consent managers is an industry view, not settled. — [eCorpIT](https://ecorpit.com/account-aggregator-integration-fintech-builders-2026/)
- Small-ticket lenders complain that per-fetch fees squeeze margins. — [search snippet, Elets/Business Standard](https://bfsi.eletsonline.com/sahamati-account-aggregator-fees/)

### Inferences
- For a CA-firm tool, the client (the account holder) must personally approve consent on the AA app via OTP. CA staff cannot complete it on the client's behalf, so expect drop-off with less tech-savvy SME owners.

### Gaps
- No quantified consent drop-off or conversion rates were found.

## 8. Alternatives used by Indian accounting tools

### Takeaway
Indian accounting products rely mainly on bank-partnered "connected banking" for current accounts. Zoho Books with ICICI and Axis gives daily feeds; ICICI's integration requires a current account and corporate net banking. Neobank SFTP or CSV statements (RazorpayX) and PDF/Excel statement parsing are also used. Bank charges are generally per the bank's schedule and not published for statement feeds.

### Cited Findings
- Zoho Books × Axis Bank: India edition only, with bank feeds fetched "once every 24 hours" plus vendor payments. Possibly available on request. — [Zoho help, Axis](https://www.zoho.com/in/books/help/online-payments/axis.html); [Zoho blog](https://www.zoho.com/blog/index.php/payments/axis-bank.html)
- Zoho Books × ICICI: direct feeds for reconciliation, vendor and GST payments. Requires an ICICI current account. Bank charges follow ICICI's schedule, and Zoho charges no extra fee. Partnership dates from 2018. — [Zoho ICICI KB](https://www.zoho.com/books/kb/icici/icici-bank-integration.html); [ICICI press 2018](https://www.icicibank.com/about-us/article/news-zoho-partners-with-icici-bank-20181202162809683)
- ICICI Connected Banking: statements and real-time balance inside the ERP. Requires an ICICI current account, a Connected Banking partner platform and active Corporate Internet Banking credentials. No fees listed. — [ICICI Connected Banking](https://www.icici.bank.in/business-banking/cms/connected-banking)
- RazorpayX: daily CSV statement via SFTP around 9 AM for the previous day; ICICI is listed among supported banks. Plans are monthly subscriptions plus per-payout charges, and no statement-fetch fee is published. — [RazorpayX SFTP docs](https://razorpay.com/docs/x/account-statement/sftp.md); [RazorpayX business banking](https://razorpay.com/x/business-banking/)
- CAS/statement-parsing vendors (e.g. CASParser) start at ₹999 per month. — [CASParser](https://casparser.in/blog/state-of-account-aggregator-2026/)

### Inferences
- For company, LLP and partnership clients, the practical near-term stack is:
  1. Statement PDF/Excel upload with parsing.
  2. Email-forwarded statements.
  3. Bank connected-banking partnerships (ICICI, Axis, and others, each a separate BD effort that becomes a partner platform listing).
  4. AA via a regulated-FIU partner, only for proprietorship and individual accounts.

### Gaps
- HDFC and Axis corporate API pricing, Tally's bank-feed approach and Open's connected-banking pricing were not found in this pass.
