# India Legal & Compliance Requirements for an AI/ML Accounting SaaS Selling to CA Firms (as of Dec 2026)

Note on method: 16 search/fetch calls. Most sources are law-firm, consultancy or vendor summaries; the official Gazette text of the DPDP Rules (G.S.R. notification, MeitY) was not fetched directly. Every claim marked with a source; anything unsourced is in Inferences or Gaps.

## 1. DPDP Act 2023 + DPDP Rules 2025: obligations, penalties, timeline

### Takeaway
The DPDP Rules were notified on ~13/14 Nov 2025 and phase in over 18 months: core obligations (notice, consent, security safeguards, 72-hour breach reporting, retention/erasure) become enforceable around 13 May 2027. MeitY proposed in Jan 2026 to compress this to 12 months (to 13 Nov 2026), but as of late Oct 2026 no Gazette notification of that change had been found. **Status is PENDING/UNCLEAR: verify on the MeitY site / e-Gazette before relying on either date.** In the CA-firm model, the CA firm is usually the Data Fiduciary for its clients' data and the SaaS is a Data Processor, contractually bound to deliver Rule 6 safeguards; the SaaS is a Data Fiduciary for its own users' (CA staff) data.

### Cited Findings
**Timeline**
- Rules notified 14 Nov 2025 (some sources say 13 Nov) — [Wikipedia](https://en.wikipedia.org/wiki/Digital_Personal_Data_Protection_Rules,_2025); [India Briefing](https://www.india-briefing.com/news/dpdp-rules-2025-india-data-protection-law-compliance-40769.html/)
- Phases: Data Protection Board provisions immediate; consent manager registration at 12 months (Nov 2026); core obligations (notices, purpose limitation, children's data, retention/erasure, security safeguards) at 18 months — [India Briefing](https://www.india-briefing.com/news/dpdp-rules-2025-india-data-protection-law-compliance-40769.html/); Mondaq says core fiduciary obligations become enforceable in May 2027 — [Mondaq](https://www.mondaq.com/india/data-protection/1708434/operationalising-indias-data-protection-regime-analysing-the-newly-notified-dpdp-rules-2025)
- 23 Jan 2026: MeitY held stakeholder discussions proposing to (a) cut the compliance window from 18 to 12 months (final date would move from 13 May 2027 to 13 Nov 2026), (b) bring Rules 13(4) and 15 (transfers outside India) into force immediately, (c) operationalise Rule 8(3) (minimum 1-year retention of data/logs) within 90 days; comments were due 4 Feb 2026. These are proposals — [S.S. Rana & Co. via Legal500, 15 Apr 2026, updated 27 Oct 2026](https://www.legal500.com/intelligence/india/privacy/meity-plans-to-cut-short-dpdp-compliance-timeline-and-notify-cross-border-restrictions-for-sdfs); [Storyboard18](https://www.storyboard18.com/digital/meity-seeks-industry-views-on-fast-tracking-dpdp-act-rollout-proposes-12-month-compliance-timeline-88332.htm)
- Status of the proposal: one tracker says no gazette notification making the change has been found and 13 May 2027 remains the legal deadline; another says no notification confirmed it as of late Oct 2026 — [dpdprules.org](https://dpdprules.org/blog/dpdp-18-months-to-12-months-proposal); [auditdpdp.com](https://www.auditdpdp.com/blog/dpdp-rules-2025-timeline/). Reports also conflict on whether the 12-month cut applies to all fiduciaries or only SDFs — [GoTrust](https://www.gotrust.tech/newsletter/meity-may-cut-dpdp-compliance-timeline-from-18-to-12-months); [CADP](https://cadp.in/news/meity-cut-dpdp-compliance-window-12-months-sdf/)

**Notice and consent**
- Clear, plain-language notice of the data collected and why, prominently displayed purposes, a dedicated withdrawal-of-consent link, and contact details of an authorised person — [India Briefing](https://www.india-briefing.com/news/dpdp-rules-2025-india-data-protection-law-compliance-40769.html/)
- Consent must be informed, unambiguous and freely given; notices must list purposes, data categories, retention, and how to withdraw — [Wikipedia (citing LiveLaw)](https://en.wikipedia.org/wiki/Digital_Personal_Data_Protection_Rules,_2025)
- Consent Managers must be Indian-incorporated, with net worth of at least INR 2 crore (20 million), and must keep consent records for at least 7 years — [India Briefing](https://www.india-briefing.com/news/dpdp-rules-2025-india-data-protection-law-compliance-40769.html/)

**Processor / security safeguards (Rule 6)**
- Under s.8(2) of the Act, a fiduciary can engage a processor only under a valid contract; Rule 6(1)(f) requires that contract to include reasonable security safeguards — [Grant Thornton/EY summaries via search](https://www.ey.com/en_in/insights/technology/how-data-fiduciaries-should-engage-processors-for-effective-compliance)
- Rule 6 safeguards: encryption, masking, obfuscation or tokenisation; access controls; logging and monitoring; one-year log retention; verified backups and continuity; security clauses in processor contracts — [India Briefing](https://www.india-briefing.com/news/dpdp-rules-2025-india-data-protection-law-compliance-40769.html/)
- A contract can allocate cost but not shift accountability, which stays with the fiduciary; a processor addendum should cover documented instructions, Rule 6 safeguards, 1-year log retention, and breach notice fast enough for the fiduciary's 72-hour report — [Safe Security](https://safe.security/?p=26091)

**Breach notification (Rule 7)**
- Initial intimation to the Data Protection Board without delay, then a detailed report within 72 hours of becoming aware (extendable on written request); each affected Data Principal must be told without delay in plain language (nature, consequences, mitigation, steps they can take, contact) — [KS&K](https://ksandk.com/data-protection-and-data-privacy/dpdp-data-breach-notification-timeline/); [India Briefing](https://www.india-briefing.com/news/dpdp-rules-2025-india-data-protection-law-compliance-40769.html/)
- No materiality threshold: every personal data breach is in scope — [complydp](https://www.complydp.com/articles/dpdp-breach-notification-rules-72-hours-202610) (per search summary; not fetched)

**Retention and erasure (Rule 8)**
- Rule 8(3): personal data plus related traffic data and processing logs must be kept for at least one year from processing (Seventh Schedule purposes), then erased unless other law requires longer — [search summary of DSCI/SCC Online](https://www.scconline.com/blog/post/2025/12/26/digital-personal-data-protection-rules-2025-key-highlights/)
- 3-year inactivity erasure applies to specified classes (e-commerce, online gaming, social media intermediaries above thresholds), with 48-hour advance notice to users before erasure — [Legal500/S.S. Rana](https://www.legal500.com/intelligence/india/privacy/meity-plans-to-cut-short-dpdp-compliance-timeline-and-notify-cross-border-restrictions-for-sdfs); India Briefing describes it differently ("one year of user inactivity") — [India Briefing](https://www.india-briefing.com/news/dpdp-rules-2025-india-data-protection-law-compliance-40769.html/). **Sources conflict; check the Third Schedule text.**

**Significant Data Fiduciaries (Rule 13)**
- SDFs are notified by the Central Government based on volume and sensitivity of data and risk to Data Principals; no fixed numeric threshold — [KS&K](https://ksandk.com/data-protection-and-data-privacy/dpdp-data-breach-notification-timeline/); [Wikipedia](https://en.wikipedia.org/wiki/Digital_Personal_Data_Protection_Rules,_2025)
- SDF duties: annual DPIA and independent audit with report to the Board; algorithmic due diligence; localisation of specified data categories (to be identified on committee recommendation) — [India Briefing](https://www.india-briefing.com/news/dpdp-rules-2025-india-data-protection-law-compliance-40769.html/)

**Penalties**
- Up to INR 250 crore (INR 2.5 bn) per breach, depending on severity — [India Briefing](https://www.india-briefing.com/news/dpdp-rules-2025-india-data-protection-law-compliance-40769.html/)
- Breach of SDF obligations (incl. transfer restrictions): up to INR 150 crore — [Legal500/S.S. Rana](https://www.legal500.com/intelligence/india/privacy/meity-plans-to-cut-short-dpdp-compliance-timeline-and-notify-cross-border-restrictions-for-sdfs)

### Inferences
- **Role mapping:** for a CA firm's clients' ledgers, the CA firm decides purpose and means, so it is the fiduciary and the SaaS is the processor. The SaaS still has to ship Rule 6 safeguards by contract, notify the CA firm fast (target 24 hours or less so the firm can meet 72 hours), keep logs for 1 year, and support deletion and export. The SaaS is a fiduciary in its own right for CA staff accounts and for any purpose it sets itself, such as training a cross-tenant model (see section 4).
- A small SaaS is very unlikely to be notified as an SDF, but its large CA-firm or enterprise customers may be, and they will flow SDF-grade audit and localisation demands down by contract.
- Penalties fall mostly on the fiduciary (the CA firm), but processors face contractual indemnity and lose deals without demonstrable controls.
- Plan to be compliant well before the earlier possible date, 13 Nov 2026 (already passed if the cut was notified), so the uncertainty doesn't matter.
- Penalty schedule from my prior knowledge, *not verified in this session*: about INR 250 cr for failing reasonable security safeguards, 200 cr for failing breach notification, 200 cr for children's-data violations, 150 cr for SDF duties, 10,000 for Data Principal duties, and 50 cr residual. Verify against the Act's Schedule.

### Gaps
- The official Gazette text of the DPDP Rules and the exact rule numbering (Rules 3, 4, 6, 7, 8, 13, 15) was not fetched. The secondary sources sometimes do not number the rules.
- Whether the 12-month compression was notified after Oct 2026 could not be confirmed. No source dated Nov–Dec 2026 was found.
- Exact Seventh/Third Schedule thresholds for the 3-year erasure class were not verified.

## 2. Cross-border transfer: US AI APIs, RBI localisation, contractual safeguards

### Takeaway
DPDP s.16 takes a "negative list" approach: transfers abroad are allowed unless the government restricts a country. No country appears to have been blacklisted, so sending data to US AI APIs is not prohibited under DPDP today, subject to Rule 15 conditions and any sectoral law. SDFs may face localisation of specified data, and MeitY proposed enforcing Rules 13(4)/15 immediately. RBI payment-data localisation binds payment system operators, not an accounting SaaS that reads bank statements, but bank and RE customers will flow it down. India-region inference is now available: OpenAI's India API residency requires Zero Data Retention, and AWS Bedrock offers India-geo inference. That removes most of the risk cheaply.

### Cited Findings
- Transfers outside India are permitted subject to government-prescribed conditions — [India Briefing](https://www.india-briefing.com/news/dpdp-rules-2025-india-data-protection-law-compliance-40769.html/); cross-border transfers are described as "generally permitted, subject to restrictions the government may notify" (negative-list approach) — [Legal500 (sidebar)](https://www.legal500.com/intelligence/india/privacy/meity-plans-to-cut-short-dpdp-compliance-timeline-and-notify-cross-border-restrictions-for-sdfs)
- The Central Government can specify permitted countries or transfer mechanisms — [Wikipedia (citing SCC Online)](https://en.wikipedia.org/wiki/Digital_Personal_Data_Protection_Rules,_2025)
- SDFs must comply with transfer restrictions notified on recommendation-committee advice, and MeitY proposed enforcing these immediately — [Legal500/S.S. Rana](https://www.legal500.com/intelligence/india/privacy/meity-plans-to-cut-short-dpdp-compliance-timeline-and-notify-cross-border-restrictions-for-sdfs)
- **RBI:** the "Storage of Payment System Data" directive of 6 Apr 2018 requires payment system *operators* to store all payment data (customer data, payment-sensitive data, credentials, transaction data) only in India by 15 Oct 2018. Processing abroad is allowed if the data is brought back within 24 hours. RBI restricted Amex and Diners in 2021 for non-compliance — [RBI notification](https://www.rbi.org.in/scripts/FS_Notification.aspx?Id=11244); [RBI FAQ](https://rbi.org.in/scripts/FS_FAQs.aspx?Id=130); [Scroll](https://scroll.in/latest/928534/scroll_in); [Payments Journal](https://www.paymentsjournal.com/rbis-2021-ban-on-amex-and-diners-club-the-latest-chapter-in-the-fight-over-payment-data-localization/amp/)
- **OpenAI India residency:** OpenAI offers API inference residency in India. It initially covers the model the report calls "GPT-6 Luna" via the Responses and Chat Completions APIs, and is "currently available only to organisations with active Zero Data Retention (ZDR)". You set it up by creating a project with India selected for storage and processing and calling the India regional endpoint — [CRN Asia](https://www.crnasia.com/india/news/2026/openai-brings-api-inference-residency-to-india-addresses-enterprise-data-localisation-needs); [Analytics India Mag](https://analyticsindiamag.com/ai-news/openai-launches-api-inference-residency-in-india); [OpenAI – Data residency in Asia](https://openai.com/index/introducing-data-residency-in-asia/)
- **AWS Bedrock India:** India Geo cross-Region inference routes requests only within India (Mumbai and Hyderabad regions). The 18 Aug 2026 post covers OpenAI models on Bedrock — [AWS What's New](https://aws.amazon.com/about-aws/whats-new/2026/08/amazon-bedrock-openai-india-v1/)
- **Anthropic:** reported plans and capability for in-country Claude inference in India via Amazon Bedrock — [Inc42](https://inc42.com/?p=580012). An older Computerworld piece said Anthropic then offered only US data-at-rest residency — [Computerworld](https://www.computerworld.com/article/4096675/openai-expands-data-residency-for-enterprise-customers.html). **These conflict; check AWS/Anthropic model availability pages for which Claude models have India inference.**

### Inferences
- Practical path: route LLM calls through an India-region endpoint (AWS Bedrock India Geo for Claude and others, or OpenAI's India endpoint with ZDR), sign the provider DPA, and enable zero or limited retention with no training on API data. That satisfies a conservative reading of DPDP, ICAI confidentiality, and bank/RE client questionnaires.
- Minimise what you send: strip PAN, Aadhaar, account numbers and names (tokenise) before LLM calls where the task allows it, e.g. ledger narration classification.
- Model names in the 2026 reports (e.g. "GPT-6 Luna", "GPT-5.6 Terra/Luna") come from secondary press and were not verified on vendor docs.
- Standard contract stack with AI vendors: a DPA, a sub-processor list, a no-training-on-inputs commitment (the default for enterprise APIs), ZDR or short retention, SOC 2 and ISO reports from the vendor, and a breach-notice clause. The SaaS should mirror this downstream in its own DPA with CA firms and list the AI vendors as sub-processors.

### Gaps
- The text of DPDP Rule 15 and any country restrictions notified under s.16 were not confirmed from primary sources. I found no evidence of any blacklisted country, but this is not verified.
- Google Vertex AI India-region (asia-south1) residency and ZDR terms were not researched.
- Anthropic's direct-API ZDR terms and Google's DPA terms were not fetched.
- Whether RBI's 2018 directive (or the IT outsourcing directions for REs) would bind a SaaS vendor serving bank or NBFC clients was not researched beyond the directive's scope.

## 3. ICAI: confidentiality, Code of Ethics, AI guidance

### Takeaway
A CA's confidentiality duty comes from the Chartered Accountants Act (Second Schedule, Part I: disclosing client information without consent or legal requirement is professional misconduct) and from the ICAI Code of Ethics' fundamental principle of Confidentiality. ICAI has published a guidance note on the ethical use of AI and runs an AI initiative (ai.icai.org, AIS 2025 summit). I found no ICAI rule that bans cloud or AI tools. The duty is to make sure confidentiality is preserved, which CA firms will put into vendor due diligence.

### Cited Findings
- Disclosing information acquired in a professional engagement to anyone other than the client, without the client's consent or other than as required by law, is misconduct under Clause (1), Part I, Second Schedule — [TaxClue](https://www.taxclue.in/blog/clause-1-second-schedule-client-confidentiality/). A TaxGuru summary maps confidentiality to a different clause — [TaxGuru](https://taxguru.in/?p=965181). **Sources conflict; check the CA Act text.** (My prior knowledge supports Clause (1), but I did not verify it here.)
- Confidentiality is a fundamental principle of the ICAI Code of Ethics — [ICAI Code of Ethics 2020 Vol II](https://www.icai.org/resource/60018code-of-ethics-2020vol2.pdf); [ICAI Know Your Ethics](https://cajournal.icai.org/upload/issue/1785550517_6a6d56b56b7d8_308_Know_Your_Ethics.pdf)
- ICAI has published a guidance note on ethical use of AI covering bias, data privacy, transparency, accountability and professional integrity — [ICAI AI portal article](https://ai.icai.org/articles_details.php?id=269)
- ICAI held the AIS 2025 AI summit in July 2025 and plans AI curriculum integration from 2027 — [ICAI PR](https://icai.org/post/icai-ai-ais2025-innovation-summit); [ICAI PR](https://icai.org/post/prc210725c)
- Comparative: ICAEW (UK) says confidentiality duties apply fully to AI use and warns that entering client data into public AI tools risks unauthorised disclosure — [ICAEW](https://www.icaew.com/regulation/regulatory-news/regulatory-news-2026-11/ai-and-client-data-complying-with-the-principle-of-confidentiality)
- CAs must also comply with DPDP for client data — [Vyapar TaxOne (secondary)](https://taxone.vyapar.com/post/ethical-considerations-for-ai-tools-india)

### Inferences
- Product requirements for selling to CAs: per-firm data isolation, no use of client data for other firms' benefit without consent, India-region hosting, AI providers with no-training/ZDR terms, audit logs of who accessed which client's data, and a downloadable "security and confidentiality pack" (DPA, sub-processor list, ISO/SOC reports) that CA firms can file as evidence of due care.
- Because the CA Act requires client *consent* for disclosure, the CA firm's engagement letter should mention cloud and AI processors. The SaaS can supply template engagement-letter wording.

### Gaps
- Full text of ICAI's AI guidance note (title, date, specific confidentiality clauses) was not retrieved.
- I found no ICAI-specific guidance on cloud storage of working papers in this session. SQC 1 and SA 230 documentation-custody obligations may apply but were not researched.

## 4. Training ML models on client data: consent and best practice

### Takeaway
Under DPDP, personal data may be processed only for the consented (or legitimate-use) purpose. Training a cross-customer model on one CA firm's clients' personal data is a new purpose that the CA firm (as fiduciary) must authorise and that would need to be in its notice and consent. Non-personal or properly anonymised data falls outside DPDP. Safest design: per-tenant models or features by default, opt-in pooled learning only on anonymised or aggregated data, and contractual permission in the DPA.

### Cited Findings
- Core DPDP obligations include purpose limitation; notices must state purposes; consent must be informed and specific — [India Briefing](https://www.india-briefing.com/news/dpdp-rules-2025-india-data-protection-law-compliance-40769.html/); [Wikipedia](https://en.wikipedia.org/wiki/Digital_Personal_Data_Protection_Rules,_2025)
- Processors act on fiduciary's documented instructions — [Safe Security](https://safe.security/?p=26091)
- Rule 6 names masking, obfuscation and tokenisation as safeguards — [India Briefing](https://www.india-briefing.com/news/dpdp-rules-2025-india-data-protection-law-compliance-40769.html/)
- SDFs must run algorithmic due diligence on deployed systems — [India Briefing](https://www.india-briefing.com/news/dpdp-rules-2025-india-data-protection-law-compliance-40769.html/)

### Inferences
- Much ledger data concerns businesses rather than individuals, so it is not personal data. However, sole proprietors, individual taxpayers, employee salary/TDS records, and narrations naming individuals *are* personal data. Treat the whole dataset as in scope.
- Best-practice pattern for a small SaaS:
  1. Use per-tenant learning (rules and suggestions learned from each CA firm's own corrections) as the default. This stays within the firm's purpose.
  2. Pool only global models that use de-identified features (amount buckets, GST rate, HSN or ledger category, tokenised narration), with names, PAN, GSTIN, account numbers and phone numbers stripped. Pooling must be opt-in through a DPA clause.
  3. Keep a training-data register, support deletion and unlearning on tenant exit (retrain or exclude), record model versions, and keep a human in the loop for postings.
  4. Never send raw client data to third-party APIs that may train on it.
- These are design inferences, not legal advice. No Indian authority has issued specific guidance on ML training under DPDP that I found.

### Gaps
- I found no Indian regulator or law-firm guidance specifically on whether anonymised financial data used for training escapes DPDP. The Act's anonymisation standard is undefined.

## 5. Certifications and compliance-automation tools: cost and timelines

### Takeaway
For a small Indian SaaS, ISO 27001 is the cheaper and more India-recognised option, at roughly INR 3–8 lakh for the first cycle plus INR 0.75–1.5 lakh/year surveillance. SOC 2 Type II costs about INR 10–25 lakh in year one, and the observation window takes 3–12 months. Sprinto, Vanta and Drata don't publish prices. Third-party estimates put Sprinto at about USD 4.5k–15k/yr (~INR 4–13 lakh), and audit fees are separate.

### Cited Findings
- ISO 27001 for SMEs: INR 1.5–5 lakh — [Medium/ISO certifier](https://medium.com/@isocertifierindia_67121/understanding-iso-27001-certification-cost-in-india-what-to-expect-5aa96b186369); INR 4–12 lakh including implementation — [Qualysec](https://qualysec.com/iso-27001-certification-cost-in-india/); INR 4–8 lakh for small firms — [TCSA](https://www.tcsa.in/resources/iso-27001-cost-india-2026); tooling INR 1–4 lakh/yr; annual surveillance audit about INR 75,000–1.5 lakh — [CyberSigma](https://www.cybersigmacs.com/blog/iso-27001-cost-india/)
- SOC 2 Type II auditor fees: INR 8–30 lakh, with boutique firms at 8–15 lakh — [TCSA SOC 2 cost guide](https://www.tcsa.in/frameworks/soc-2/cost-guide); [CyberSigma](https://www.cybersigmacs.com/blog/soc-2-cost-india/). All-in year 1: INR 6–12 lakh for a small SaaS — [Qualysec](https://qualysec.com/soc-2-certification-cost-in-india/); INR 10–25 lakh — [Cybersecify](https://cybersecify.com/blog/soc2-readiness-indian-startups/). Type 1 plus Type 2 over 18–24 months totals INR 15–50 lakh — [codesecure](https://codesecure.pages.dev/blogs/soc-2-type-2-compliance-cost-india). One vendor case study: a 40-person company expected about INR 3.5 lakh and spent about INR 30 lakh — [Cybersecify](https://cybersecify.com/blog/soc2-type1-vs-type2-indian-startups/). All are vendor-sourced figures.
- Sprinto does not publish prices; quotes go through sales and depend on company size and frameworks — [Sprinto pricing](https://sprinto.com/pricing); [ComplyJet](https://complyjet.com/blog/sprinto-pricing). Estimates: about USD 6–8k for a single framework (early stage), 8–10k/yr for SOC 2, 9–15k/yr for multiple frameworks — [Spendflo](https://www.spendflo.com/blog/the-ultimate-sprinto-pricing-breakdown-a-buyers-guide); [UnderDefense](https://underdefense.com/blog/sprinto-pricing). AWS Marketplace listings showed USD 4,500 and 8,500 tiers for SOC 2 *or* ISO 27001; currency of the listing not verified — [AWS Marketplace](https://aws.amazon.com/marketplace/pp/prodview-upzeowcpyofas). Sprinto runs a startup programme, "Ignite", for net-new accounts — [Sprinto Ignite](https://sprinto.com/ignite/)
- Audit fees are separate from automation-platform fees — [SmartSuite](https://smartsuite.com/blog/sprinto-pricing)

### Inferences
- Recommended sequence for a small company:
  1. Year 0–1: get DPDP-ready (DPA, privacy notice, breach runbook, 1-year logs) and ISO 27001 via Sprinto or a local consultant. This is what Indian CA firms and Indian enterprises most often ask for.
  2. Add SOC 2 Type I, then Type II, only when US or MNC customers demand it.
- Indian alternatives worth quoting: Scrut (Indian origin) alongside Sprinto. Vanta and Drata are generally priced higher, in USD.
- At about INR 85–90/USD (assumed rate, not sourced), USD 6–15k is roughly INR 5–13 lakh/yr.

### Gaps
- Vanta and Drata pricing pages were not fetched. No sourced figures are available for them.
- The ISO 27001 timeline (typically 3–6 months) and the SOC 2 Type II observation window (3–12 months) are commonly cited but were not separately sourced here.
- No official INR price list from any certification body (BSI, TÜV, Intertek) was found.

## 6. Account Aggregator (Sahamati) and GST/IT portal APIs (GSP/ASP)

### Takeaway
An accounting SaaS cannot be an AA Financial Information User (FIU) by itself, because FIUs must be entities regulated by RBI, SEBI, IRDAI, PFRDA or DoR (GSTN), and RBI REs must also join as FIPs (reciprocity). The SaaS could be a Technology Service Provider (TSP) to regulated entities, or partner with a regulated FIU. For GSTR-2B, the practical route is to partner with a GSTN-licensed GSP (Masters India, Cygnet, Vayana, Quicko, TaxGenie, Webtel, etc.). The taxpayer authorises access via a GST-portal OTP, and pricing runs from per-call (about INR 5/call) to per-GSTIN or volume plans. Becoming a GSP yourself is not practical for a small company.

### Cited Findings
- Any registered and regulated entity under RBI, PFRDA, SEBI, IRDAI or DoR (GSTN) can join the AA ecosystem; under reciprocity, RBI-regulated entities joining as FIUs must also join as FIPs — [Sahamati onboarding](https://sahamati.org.in/onboarding-for-participants); [Sahamati FAQ](https://sahamati.org.in/faq/)
- A TSP needs no NBFC-AA licence. To be listed it must have built FIP and FIU modules tested against AA sandboxes. Sahamati does not endorse TSPs — [Sahamati TSP](https://sahamati.org.in/tsp); [Sahamati FIP/FIU TSP](https://sahamati.org.in/tsp/fip-fiu-tsp)
- Revised onboarding requires 5 designated SPOCs; notices dated April 2025 and April 2026 — [Sahamati notice](https://sahamati.org.in/wp-content/uploads/2026/06/Important-Update-_-Revised-CR-Onboarding-Process-—-Effective-20th-April-2026.pdf)
- GSPs are GSTN-authorised intermediaries, and the "GSP licence is regulated". Consent for pulls is given via GSTN OTP; some GSPs allow pre-authorised pulls. Proxy prices: INR 20–80 per profile pull and INR 50–250 for detailed invoice-level pulls — [B2B lending India guide (non-authoritative)](https://javajack.github.io/b2b-lending-india/04-integrations/gst-data-and-gsps/)
- GSTZen: INR 5 per API call, with OTP requests and return downloads each counted — [GSTZen pricing](https://gstzen.in/pricing-tax-practitioner). Sahi GST estimates under INR 60 + tax per GSTIN-month for GSTR-1/2/3 with up to 2,000 B2B transactions — [Sahi GST](https://sahigst.freshdesk.com/support/solutions/articles/31000131736-understanding-gsp-charges)
- Quicko GSP exposes a GSTR-2B API ("retrieve auto-drafted ITC statements") for platforms — [Quicko](https://help.quicko.com/portal/en/kb/articles/gst-apis-available-via-quicko-gsp)
- Masters India is a GSTN-appointed GSP offering APIs (rates not published) — [Masters India](https://www.mastersindia.co/blog/gst-suvidha-provider-overview/); list of GSPs — [Tally](https://tallysolutions.com/gst/gsp-gst-suvidha-provider-list)

### Inferences
- For GSTR-2B reconciliation, integrate one GSP's API. Budget roughly INR 5/call, or INR 50–250 per GSTIN per month depending on volume, and get quotes from 2–3 GSPs (Masters India, Quicko, Cygnet, Vayana). Your role is ASP (application service provider). The DPA with the GSP is another sub-processor entry.
- For bank data, the cheapest compliant route is client-uploaded statements or bank-feed partners. AA access needs a regulated FIU partner.
- No public Income Tax e-filing (ERI) or TRACES details were found. ERI registration (Type 1/2/3) is the route for ITR filing software, but it was not researched here.

### Gaps
- GSP onboarding requirements and minimum fees for ASPs, and current GSTN rules on GSP licensing (new GSPs empanelled after 2022?), were not found.
- GSTR-2B API session/OTP validity period was not found.
- Sahamati membership fees and TSP listing costs were not found.
- Income Tax ERI and TRACES API rules for third-party software were not researched.
