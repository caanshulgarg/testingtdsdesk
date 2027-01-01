# Open-source GitHub repos for Indian tax, compliance and accounting (for FinCom)

Method note: the GitHub API was blocked in this session. Stars, last push date, licence and language come from the ecosyste.ms repository index (synced late Dec 2026), queried as `https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/<owner>%2F<repo>`. Feature details come from the repos' README pages. "Last push" is the last push to any branch, not necessarily a release.

## Snapshot table (ecosyste.ms data, ~27–31 Dec 2026)

| Repo | Stars | Last push | Licence | Lang | What it could add to FinCom | Adopt effort | Licence risk for closed SaaS |
|---|---|---|---|---|---|---|---|
| [dhananjay1405/tally-database-loader](https://github.com/dhananjay1405/tally-database-loader) | 170 | 2026-12-21 | MIT | TypeScript (Node) | Proven TDL/XML export definitions (masters, vouchers), Postgres loader, incremental sync; a reference for the Go Tally bridge | Low–medium | None (MIT, keep notice) |
| [razorpay/ifsc](https://github.com/razorpay/ifsc) | 399 | 2026-12-13 | MIT code; dataset public domain | data + Node/Go/Ruby/PHP libs | IFSC → bank/branch lookup and validation for bank-entry screens; Go lib for the bridge, Node lib / JSON for Deno | Low | None |
| [razorpay/ifsc-api](https://github.com/razorpay/ifsc-api) | 92 | 2026-12-09 | MIT | — | Standalone IFSC API to self-host | Low | None |
| [arthurdejong/python-stdnum](https://github.com/arthurdejong/python-stdnum) | 619 | 2026-12-30 | LGPL-2.1 | Python | GSTIN (and other Indian ID) check-digit validation in the ML server | Low | Low (LGPL, server-side import, unmodified) |
| [validatorjs/validator.js](https://github.com/validatorjs/validator.js) | 23,731 | 2026-09-11 | MIT | JS | Generic string validation in React/Deno (no GSTIN-specific check confirmed) | Low | None |
| [formancehq/ledger](https://github.com/formancehq/ledger) | 1,533 | 2026-12-27 | MIT | Go | Programmable double-entry core ledger; design reference for a Postgres ledger | High (it is a service, not India-specific) | None |
| [blnkfinance/blnk](https://github.com/blnkfinance/blnk) | 644 | 2026-12-29 | Apache-2.0 | Go | Ledger + reconciliation engine; reconciliation-matching ideas for bank entries | High | None |
| [tigerbeetle/tigerbeetle](https://github.com/tigerbeetle/tigerbeetle) | 17,697 | 2026-12-21 | Apache-2.0 | Zig | Financial transactions DB; overkill for a CA-firm SaaS | Very high | None |
| [beancount/fava](https://github.com/beancount/fava) | 2,659 | 2026-12-30 | MIT | Python | UI/report ideas (web UI for Beancount) | Learn-from | None (MIT), but depends on GPL Beancount |
| [beancount/beancount](https://github.com/beancount/beancount) | 6,435 | 2026-12-25 | GPL-2.0 | Python | Plain-text double-entry model, importer framework ideas | Learn-from | GPL: do not embed in distributed code |
| [ledger/ledger](https://github.com/ledger/ledger) | 6,095 | 2026-12-27 | "other" per ecosyste.ms (believed BSD, not verified) | C++ | Double-entry reporting reference | Learn-from | Verify LICENSE file |
| [simonmichael/hledger](https://github.com/simonmichael/hledger) | ~4.9k | hledger 2.0 released Dec 2026 | GPL-3.0+ | Haskell | CSV bank-import rules design (learn-from only) | Learn-from | GPL |
| [resilient-tech/india-compliance](https://github.com/resilient-tech/india-compliance) | 323 | 2027-01-01 | GPL-3.0 | Python (Frappe) | The richest open India GST logic: GSTR-1 prep, 2A/2B reconciliation, IMS, e-invoice, e-waybill, GSTIN checks | Learn-from only (Frappe-bound) | GPL-3.0: learn, do not copy code |
| [frappe/erpnext](https://github.com/frappe/erpnext) | 42,627 | 2026-12-30 | GPL-3.0 | Python | Chart-of-accounts / TDS (tax-withholding) doctypes as reference | Learn-from | GPL-3.0 |
| [frappe/hrms](https://github.com/frappe/hrms) | 9,343 | 2026-12-24 | GPL-3.0 | Python | India payroll / TDS-on-salary (24Q) reference | Learn-from | GPL-3.0 |
| [Mittal-Analytics/gst-e-invoicing](https://github.com/Mittal-Analytics/gst-e-invoicing) | 19 | 2025-08-06 | GPL-3.0 | Python | IRP auth + IRN generation client | Medium | GPL-3.0; small, stale |
| [cmendezs/mcp-einvoicing-in](https://github.com/cmendezs/mcp-einvoicing-in) | 1 | 2026-11-21 | Apache-2.0 | Python | INV-01 v1.1 JSON payload builder/validator | Low, but unproven | None; very new, 1 star |
| [aadil-sengupta/Tally.Py](https://github.com/aadil-sengupta/Tally.Py) | 11 | 2025-10-23 | MIT | Python | Tally XML API export/import helpers | Low, but tiny project | None |
| [frappe/books](https://github.com/frappe/books) (Electron/Vue) | 5,018 | 2026-10-02 (archived) | AGPL-3.0 | TypeScript | Nothing: archived | — | **AGPL: avoid** |
| [bigcapitalhq/bigcapital](https://github.com/bigcapitalhq/bigcapital) | 4,362 | 2026-12-31 | AGPL-3.0 | TypeScript | Full accounting app (QuickBooks-style) | — | **AGPL: avoid** |
| [akaunting/akaunting](https://github.com/akaunting/akaunting) | 10,411 | 2026-12-18 | BSL 1.1 (source-available) | PHP | Full accounting app | — | **Bans use as an "Accounting Service"** |

## Indian GST / e-invoice / e-way bill / GSTR JSON schemas, TDS/FVU, HSN/SAC, PAN/GSTIN, IFSC and bank-holiday data

### Takeaway
There is no maintained, permissively licensed, all-in-one Indian GST/TDS schema library. The useful permissive pieces are small: razorpay/ifsc (IFSC data), GSTIN check-digit validators, and a tiny HSN/SAC JSON repo. The serious GST logic sits in GPL-3.0 India Compliance. **No open-source 26Q/24Q FVU text-file generator was found.** TDS forms were renumbered (24Q→138, 26Q→140, 27Q→144, 27EQ→143) for transactions from 1 April 2026, so any older code is already out of date.

### Cited Findings
- **IFSC:** razorpay/ifsc ships the full IFSC list as a ~300 kB JSON file. Client libraries exist for Node.js, Go, Ruby and PHP (no Python). Data comes from RBI NEFT/RTGS spreadsheets and NPCI NACH/sub-member lists. Code is MIT and "the dataset itself is under public domain" — [razorpay/ifsc](https://github.com/razorpay/ifsc)
- razorpay/ifsc: 399 stars, last push 2026-12-13, MIT, 98 open issues — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/razorpay%2Fifsc)
- razorpay/ifsc-api (self-hostable IFSC API): 92 stars, last push 2026-12-09, MIT — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/razorpay%2Fifsc-api)
- **GSTIN validation:** the 15th character of a GSTIN is a Luhn mod-36 check digit. Several tiny npm/PyPI packages implement it: gstin-tools, gstin-utils, @prashanttiw/pramana, @ashwinbande/validators, sgf-gstin-validator, indiavalidate, indiaid and gstin-validator. Several have very low downloads (gstin-tools ~4, indiaid ~15 per week) — [Devil7 GSTIN-Validator](https://github.com/Devil7-Softwares/GSTIN-Validator), [pkgstats gstin-tools](https://www.pkgstats.com/pkg:gstin-tools), [pkgstats gstin-utils](https://www.pkgstats.com/pkg:gstin-utils), [sgf-gstin-validator](https://npmjs.com/package/sgf-gstin-validator), [indiavalidate](https://socket.dev/pypi/package/indiavalidate), [indiaid](https://socket.dev/pypi/package/indiaid)
- python-stdnum contains a GSTIN module (`stdnum/in_/gstin.py`) — [Debian sources](https://sources.debian.org/src/python-stdnum/2.2-1/stdnum/in_/gstin.py). Repo: 619 stars, last push 2026-12-30, LGPL-2.1 — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/arthurdejong%2Fpython-stdnum)
- Devil7-Softwares/GSTIN-Validator (C#) was last pushed 2018-09-27 with 3 stars, so it is effectively dead — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/Devil7-Softwares%2FGSTIN-Validator)
- **HSN/SAC master:** mhdstk/gst-master-data converts the government HSN/SAC Excel into `master_hsn_sac.json`, `hsn.json` and `sac.json` under MIT. The search snippet showed only ~5 commits — [gst-master-data (mirror)](https://gh.r-mj.com/mhdstk/gst-master-data). The official HSN directory can be downloaded from the GST portal — [search summary of GST portal guidance](https://www.mastersindia.co/gst/hsn-code-search/)
- Since the 2025 Phase-III change, GSTR-1/1A Table 12 requires HSN picked from a predefined dropdown list and splits B2B and B2C into separate tabs. An HSN master validated against the portal list is therefore needed — [VATupdate](https://www.vatupdate.com/2025/04/15/gstn-implements-phase-iii-changes-to-table-12-of-gstr-1-1a-from-april-2025)
- **E-invoice (IRP):** Mittal-Analytics/gst-e-invoicing is a Python library for generating IRNs on the IRP. It reuses the IRP auth token, which is valid for 6 hours. Latest PyPI release is 0.9.0 (2025-06-05) — [PyPI](https://pypi.org/project/gst-e-invoicing/), [piwheels](https://www.piwheels.org/project/gst-e-invoicing). Repo: 19 stars, last push 2025-08-06, **GPL-3.0** — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/Mittal-Analytics%2Fgst-e-invoicing)
- cmendezs/mcp-einvoicing-in builds and structurally validates INV-01 schema v1.1 JSON for invoices, credit notes and debit notes. It does not generate the IRN. Apache-2.0 — [Socket/PyPI](https://socket.dev/pypi/package/mcp-einvoicing-in). It has 1 star, last push 2026-11-21 — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/cmendezs%2Fmcp-einvoicing-in)
- GSTN put the e-invoice and e-way bill changes proposed for 1 Aug 2026 on hold (29 Jul 2026) — [Thomson Reuters](https://europe.thomsonreuters.com/news/e-invoicing-in-india/). A Frappe forum thread discusses e-invoicing for RCM domestic supplies and import of services from 1 Jan 2027 — [discuss.frappe.io](https://discuss.frappe.io/t/e-lnvoicing-for-rcm-domestic-supplies-and-import-of-services-w-e-f-1st-january-2027/165921)
- **TDS/FVU:** no open-source 26Q/24Q FVU text-file generator was found. The search returned only commercial tools (Gen TDS, ClearTDS, Tally) and a Frappe forum post asking whether anyone is building Form 26Q .txt export for ERPNext/India Compliance — [discuss.frappe.io](https://discuss.frappe.io/t/form-26q-txt-from-erpnext-anyone-working-on-this-i-can-help-build-it/163453)
- Forms 24Q, 26Q, 27Q and 27EQ are renumbered 138, 140, 144 and 143 under the Income-tax Act 2025, for transactions from 1 April 2026 (Q1 of Tax Year 2026-27) — [TaxGuru](https://taxguru.in/income-tax/tds-tcs-rpu-fvu-forms-138-140-143-144-income-tax-act-2025.html)
- The TDS statement file has one file header, one batch header, then each challan followed by its deductee records, with fields separated by "^" — [calcguru](https://calcguru.in/tds-return-file-to-excel/)
- Frappe HR has India payroll TDS-filing documentation — [Frappe docs](https://docs.frappe.io/hr/india-payroll/tds-filing.md)
- **Bank holidays:** no maintained, RBI-sourced JSON dataset was found on GitHub. Candidates are dilawar/holidays (hand-maintained public holiday list) — [awesome.ecosyste.ms](https://awesome.ecosyste.ms/projects/github.com%2Fdilawar%2Fholidays) — and the npm package indian-banking-holiday, which claims 2025–2027 national, state and regional RBI holidays — [pkgstats](https://www.pkgstats.com/pkg:indian-banking-holiday). The razorpay/ifsc wiki has a thin "Bank Transfer Holidays" page — [wiki](https://www.github.com/razorpay/ifsc/wiki/Bank-Transfer-Holidays). The authoritative source is the RBI holiday matrix (NI Act holidays), which has no JSON export — [RBI](https://rbi.org.in/Scripts/HolidayMatrixDisplay.aspx)

### Inferences
- The IFSC data is the clear quick win: Go lib in the bridge or JSON in Supabase, MIT/public domain, refreshed monthly by Razorpay.
- GSTIN (and PAN, which is chars 3–12 of a GSTIN) validation is ~20 lines of Luhn mod-36. Writing it in-house with a few test vectors is safer than relying on a 4-downloads-a-week npm package. Use python-stdnum on the ML server if a library is wanted.
- The HSN/SAC JSON should be loaded from the government Excel into Postgres by FinCom itself. The community JSON repo is a convenience at best and its currency is unverified.
- The TDS forms 138/140 under the new Act are an open gap in open source. A FinCom-built generator validated against Protean's FVU would be a real differentiator, and there is nothing to reuse.
- E-invoice: no permissive, proven library exists. The INV-01 v1.1 schema is public, so a JSON-Schema file derived from the NIC spec is the practical path. Treat GPL gst-e-invoicing as a reference only.

### Gaps
- No open-source GSTR-1/3B/2B JSON-schema validator repo was found (outside India Compliance). No e-way bill schema library and no TRACES library were found.
- Could not confirm gst-master-data's stars, last commit or currency (ecosyste.ms lookup failed).
- No authoritative GSTN/NIC notification was fetched to pin the current GSTR-1 / e-invoice schema versions for 2026.

## India Compliance, Frappe Books, Akaunting, beancount/hledger/ledger, Tally XML/TDL tools, double-entry engines: what to reuse or learn from

### Takeaway
The most directly reusable repo is **tally-database-loader** (MIT, actively released Dec 2026): Tally XML-server + TDL export definitions, incremental sync, and a Postgres target, which matches FinCom's Go bridge → Supabase flow. India Compliance is the best *reference* for GST business rules (2B/IMS reconciliation, e-invoice edge cases), but it is GPL-3.0 and tied to Frappe. Frappe Books (Electron/Vue) is archived, and Akaunting and Bigcapital are off-limits for a closed SaaS.

### Cited Findings
- **tally-database-loader:** a Windows CLI (optional browser GUI, Node.js). It sends Tally's XML server (default port 9000) an export request containing a TDL report specification. Targets are SQL Server, MySQL/MariaDB, **PostgreSQL**, BigQuery, JSON and CSV. It supports full and incremental sync (added/modified/deleted since last sync) and polling frequency. A beta collection-based extraction claims ~2× speed and 40% less RAM. MIT, "may be used for commercial" purposes. Version 1.0.45 updated 21-Dec-2026. It requires TallyPrime (Tally.ERP 9 support removed) — [GitHub](https://github.com/dhananjay1405/tally-database-loader). 170 stars, 2 open issues — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/dhananjay1405%2Ftally-database-loader)
- No Tally-specific open-source Go library was found. Python options are small: Tally.Py (MIT, 11 stars, last push 2025-10-23) and a Flask wrapper, alok-ahirrao/tally-odbc-integration-with-python (licence "other") — [search results](https://awesome.ecosyste.ms/projects/github.com%2Falok-ahirrao%2Ftally-odbc-integration-with-python), [ecosyste.ms Tally.Py](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/aadil-sengupta%2FTally.Py)
- **India Compliance:** features are GSTR-1 preparation with validation, IMS invoice actions for GSTR-3B, purchase reconciliation against GSTR-2B/2A, e-invoice and e-waybill via NIC/IRP, GSTIN verification against government APIs, and GSTR-1/2A/2B reports. Some automation needs a paid India Compliance account / GST API access. GPL-3.0. 6,136 commits on develop — [GitHub](https://github.com/resilient-tech/india-compliance). 323 stars, last push 2027-01-01, 190 open issues — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/resilient-tech%2Findia-compliance)
- India Compliance v16.8.0 release notes include e-invoice IRN fixes, e-Waybill transaction-type logic, mandatory ship-to GSTIN for e-invoices, and IMS "declare ITC reduction for credit notes on save" — [newreleases.io](https://newreleases.io/project/github/resilient-tech/india-compliance/release/v16.8.0)
- **Frappe Books (Electron/Vue)** was archived on 2 Oct 2026 as end-of-life, "superseded by Frappe Books". AGPL-3.0 — [GitHub](https://github.com/frappe/books). The new Books installs as a Frappe bench app (MariaDB/Postgres/SQLite) — [Frappe docs](https://docs.frappe.io/books/installation.md), [forum announcement](https://discuss.frappe.io/t/announcing-a-new-frappe-books/165047)
- **Akaunting** is under the Business Source License 1.1. Production use is limited to ≤2 users, 1 company or 1,000 invoices. It expressly forbids running it as a commercial "Accounting Service" for outside parties and forbids white-labelling. It converts to GPLv3 four years after each release — [LICENSE.txt](https://github.com/akaunting/akaunting/blob/master/LICENSE.txt)
- **Bigcapital:** AGPL-3.0, 4,362 stars, last push 2026-12-31 — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/bigcapitalhq%2Fbigcapital)
- **Plain-text accounting:** beancount is GPL-2.0 (6,435 stars, push 2026-12-25); fava is MIT (2,659, push 2026-12-30); ledger is "other" licence per ecosyste.ms (6,095, push 2026-12-27) — [ecosyste.ms beancount](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/beancount%2Fbeancount), [fava](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/beancount%2Ffava), [ledger](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/ledger%2Fledger). hledger is GPL-3.0+, ~4.9k stars, and hledger 2.0 was released Dec 2026 — [GitHub](https://github.com/simonmichael/hledger)
- **Double-entry engines:** formancehq/ledger is MIT Go, "programmable open source core ledger for fintech" (1,533 stars, push 2026-12-27). blnk is Apache-2.0 Go, "ledger & financial core" (644, push 2026-12-29). TigerBeetle is Apache-2.0 Zig (17,697, push 2026-12-21) — [formance](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/formancehq%2Fledger), [blnk](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/blnkfinance%2Fblnk), [tigerbeetle](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/tigerbeetle%2Ftigerbeetle)
- ERPNext: GPL-3.0, 42,627 stars, push 2026-12-30, 1,687 open issues — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/frappe%2Ferpnext)

### Inferences
- **tally-database-loader** is the top pick. Its TDL/XML report definitions, YAML table mapping and incremental-sync logic can be ported into FinCom's Go bridge (MIT: keep the copyright notice) or used to cross-check the bridge's field coverage. Effort: low to medium.
- **India Compliance** is best used as a specification: read its reconciliation match rules, e-invoice validations and test cases to learn the edge cases, then re-implement them in FinCom's own code. Do not copy code. Tax rules and government schemas are facts, but the code expressing them is copyrighted GPL.
- Tally already is the ledger for FinCom's clients, so a separate double-entry engine (Formance, Blnk, TigerBeetle) adds little. Blnk's reconciliation matching is the only part worth studying, for bank-entry matching.
- hledger/beancount CSV import-rules design is a good pattern for user-editable bank-statement mapping rules. Learn from it only (GPL).

### Gaps
- Test-coverage percentages were not measured for any repo.
- The new (post-Oct-2026) Frappe Books repo name, licence and status were not confirmed.
- The ledger/ledger licence was reported only as "other" (believed BSD-3-Clause, not verified).

## Licences: which would force publishing FinCom's code?

### Takeaway
**Avoid: AGPL-3.0** (Frappe Books, Bigcapital) and **BSL 1.1** (Akaunting, which bans hosted accounting services outright). **GPL-2.0/3.0** (India Compliance, ERPNext, Frappe HR, hledger, beancount, gst-e-invoicing) has no network clause, so server-only use does not trigger it. But FinCom *distributes* the Go Windows bridge, the Capacitor mobile app and browser JS, and GPL code in any of those would force releasing that component's source. The safe policy is to learn from GPL code and never copy it. **Safe to embed:** MIT (razorpay/ifsc, tally-database-loader, formance, validator.js, fava, Tally.Py) and Apache-2.0 (blnk, TigerBeetle, mcp-einvoicing-in). LGPL-2.1 python-stdnum is fine imported unmodified on the Mumbai ML server.

### Cited Findings
- Akaunting BSL 1.1 prohibits using the software for an "Accounting Service" offered to third parties, and prohibits white-labelling — [Akaunting LICENSE](https://github.com/akaunting/akaunting/blob/master/LICENSE.txt)
- Frappe Books and Bigcapital are AGPL-3.0 — [frappe/books](https://github.com/frappe/books), [ecosyste.ms bigcapital](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/bigcapitalhq%2Fbigcapital)
- India Compliance, ERPNext, Frappe HR and gst-e-invoicing are GPL-3.0; beancount is GPL-2.0; hledger is GPL-3.0+ — licence fields on [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/resilient-tech%2Findia-compliance) and the [hledger README](https://github.com/simonmichael/hledger)
- razorpay/ifsc code is MIT and its dataset is public domain — [razorpay/ifsc](https://github.com/razorpay/ifsc). tally-database-loader is MIT with commercial use allowed — [GitHub](https://github.com/dhananjay1405/tally-database-loader)

### Inferences
- AGPL: any FinCom service that incorporated AGPL code and served users over a network would have to offer its source. Never use it.
- GPL in Supabase edge functions or the ML server alone is not "distribution". But it is one refactor away from leaking into a distributed component (bridge, app, front-end bundle). Treat GPL as read-only reference.
- Add a licence check to CI (e.g. a dependency licence scanner) that blocks AGPL, GPL and BSL in the React, Go, Deno and Capacitor builds.

### Gaps
- This is not legal advice. The GPL "distribution" analysis for browser-delivered JS, and for Capacitor apps bundling server-side code, should be confirmed by counsel.

## Quality signals and government-schema currency (2025–2026)

### Takeaway
Actively maintained as of Dec 2026: India Compliance (pushed 1 Jan 2027, releases track IMS and e-invoice changes), tally-database-loader (v1.0.45, 21 Dec 2026), razorpay/ifsc (Dec 2026), python-stdnum, and the ledger engines. Stale or risky: gst-e-invoicing (last push Aug 2025), Tally.Py (Oct 2025), Devil7 GSTIN-Validator (2018), archived Frappe Books, and most tiny GSTIN npm packages. Only India Compliance shows evidence of tracking 2026 GST changes. No open-source project was found supporting the new TDS forms 138/140/143/144.

### Cited Findings
- India Compliance: last push 2027-01-01, 190 open issues. v16.8.0 covers IMS credit-note ITC reduction and e-invoice fixes — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/resilient-tech%2Findia-compliance), [v16.8.0 notes](https://newreleases.io/project/github/resilient-tech/india-compliance/release/v16.8.0)
- tally-database-loader v1.0.45 is dated 21-Dec-2026 and has 2 open issues — [GitHub](https://github.com/dhananjay1405/tally-database-loader)
- gst-e-invoicing: last release 0.9.0 on 2025-06-05, last push 2025-08-06 — [piwheels](https://www.piwheels.org/project/gst-e-invoicing), [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/Mittal-Analytics%2Fgst-e-invoicing)
- The GSTN regulatory churn in 2026 includes e-invoice/e-way bill changes put on hold (Jul 2026) and RCM/import-of-services e-invoicing discussed for 1 Jan 2027 — [Thomson Reuters](https://europe.thomsonreuters.com/news/e-invoicing-in-india/), [discuss.frappe.io](https://discuss.frappe.io/t/e-lnvoicing-for-rcm-domestic-supplies-and-import-of-services-w-e-f-1st-january-2027/165921)
- TDS forms renumbered from 1 Apr 2026 — [TaxGuru](https://taxguru.in/income-tax/tds-tcs-rpu-fvu-forms-138-140-143-144-income-tax-act-2025.html)

### Inferences
- Because the rules change several times a year, FinCom should own its schema and rule definitions as versioned data (JSON Schema plus effective-from dates) rather than depend on thinly maintained third-party libraries. India Compliance's changelog is a useful free early-warning feed for what changed.

### Gaps
- Test coverage and CI status were not checked for any repo (GitHub API blocked).
- The exact current schema versions (GSTR-1 offline JSON, e-invoice INV-01, e-way bill, FVU version for Forms 138/140) were not confirmed from GSTN/NIC/Protean primary sources.
