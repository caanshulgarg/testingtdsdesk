# Open-source repos for FinCom: reporting, spreadsheets, documents, portal/e-sign, Indian fintech

Method note: the GitHub API was blocked in this session. Stars, last push date, licence SPDX and language were taken from the ecosyste.ms repository index (synced 2027-01-01), e.g. `https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/<owner>%2F<repo>`. Where the index says "other", the LICENSE file was checked directly. "Last push" means the last push to any branch, which is a proxy for activity, not a release date. Adoption effort is the researcher's estimate (S = days, M = 1–3 weeks, L = a month or more).

## 1. Data grids, in-browser spreadsheets, Excel generation with live formulas, PDF generation, charts

### Takeaway
A safe permissive stack covers all of it: TanStack Table or AG Grid Community for grids, ExcelJS (or SheetJS CE from its CDN) for formula-bearing .xlsx, pdfmake or react-pdf for PDFs, with Typst or Gotenberg for print-quality statements, and ECharts or Recharts for charts. Avoid Handsontable, HyperFormula, AG Grid Enterprise and Univer Pro (all commercial), plus ApexCharts once revenue passes USD 2M. Luckysheet is archived.

### Cited Findings
**Grids / spreadsheets** (stars · last push · licence · language)
- TanStack/table: 28,927 · 2026-12-28 · MIT · TS. Headless table logic; you build the UI in React. Effort M. — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/TanStack%2Ftable)
- ag-grid/ag-grid: 15,730 · 2027-01-01. The repo holds two licences. `ag-grid-community` and `ag-grid-react` are MIT; `ag-grid-enterprise` is commercial (pivoting, row grouping, Excel export with styles, etc.). Effort S–M. — [AG Grid LICENSE.txt](https://raw.githubusercontent.com/ag-grid/ag-grid/latest/LICENSE.txt)
- glideapps/glide-data-grid: 5,470 · 2026-12-26 · MIT · TS. A canvas grid built for millions of rows (ledgers, trial balances). — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/glideapps%2Fglide-data-grid)
- handsontable/handsontable: 22,091 · 2027-01-01 · proprietary. It has no free commercial licence; the free key is only for non-commercial use through a sponsorship programme and requires a "Powered by Handsontable" bar. The old `non-commercial-and-evaluation` key stopped working in v19. **Not usable in FinCom without paying.** — [Handsontable licence-key docs](https://handsontable.com/docs/javascript-data-grid/license-key/)
- handsontable/hyperformula (an Excel-compatible formula engine): 2,849 · 2026-12-18. Its LICENSE now says "licensed, not sold", with use only under an agreement with Handsoncode. **Commercial; avoid.** (Older versions were dual GPLv3/commercial, which is also unacceptable.) — [HyperFormula LICENSE](https://raw.githubusercontent.com/handsontable/hyperformula/master/LICENSE.txt)
- dream-num/univer: 32,815 · 2026-12-31 · Apache-2.0 · TS. A full spreadsheet and doc editor. **However, XLSX import/export, charts, pivots, printing and collaboration belong to Univer Pro.** Without a Pro licence, evaluation mode adds a watermark and caps imports at 1 MB and exports at 10k cells. — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/dream-num%2Funiver); [Univer import/export docs](https://docs.univer.ai/guides/sheets/features/import-export); [Univer Pro intro](https://docs.univer.ai/guides/sheets/pro-features/introduction)
- dream-num/Luckysheet: 16,610 · MIT · **archived** (last push 2025-08-19). — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/dream-num%2FLuckysheet)
- ruilisi/fortune-sheet: 3,766 · 2025-12-15 · MIT · TS. A React successor to Luckysheet; a slower commit cadence than the others. — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/ruilisi%2Ffortune-sheet)
- formulajs/formulajs: 826 · 2026-11-17 · MIT (LICENSE checked). Excel formula functions in JS, a permissive substitute for part of HyperFormula. — [formulajs LICENSE](https://raw.githubusercontent.com/formulajs/formulajs/master/LICENSE)

**Excel generation**
- exceljs/exceljs: 15,539 · **last push 2025-01-21** · MIT · JS. Writes styles, number formats, formulas (with cached results), merged cells and data validation. This is the best fit for MIS/CMA workbooks that keep live formulas. It is mature but slow-moving (839+ open issues). — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/exceljs%2Fexceljs); [deps.dev](https://api.deps.dev/v3/projects/github.com%2Fexceljs%2Fexceljs)
- SheetJS/sheetjs: 36,336 · Apache-2.0. The GitHub mirror was last pushed 2024-04-18 and development moved to git.sheetjs.com. **The npm registry copy is stuck at 0.18.5.** Install CE 0.20.3 from the `cdn.sheetjs.com` tarball. Styling is a SheetJS Pro feature (commercial). — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/SheetJS%2Fsheetjs); [SheetJS install docs](https://docs.sheetjs.com/docs/getting-started/installation/nodejs)
- gitbrent/xlsx-js-style: 512 · 2025-11-28 · Apache-2.0. A SheetJS fork that adds cell styles. — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/gitbrent%2Fxlsx-js-style)
- dtjohnson/xlsx-populate: 998 · last push 2024-03-12 · MIT. Fills existing .xlsx templates and keeps their formulas and formatting. Stale. — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/dtjohnson%2Fxlsx-populate)

**PDF generation**
- bpampuch/pdfmake: 12,379 · 2026-12-29 · MIT (LICENSE checked). Declarative JSON documents with tables; runs in browser and Node. — [pdfmake LICENSE](https://raw.githubusercontent.com/bpampuch/pdfmake/master/LICENSE)
- diegomura/react-pdf: 16,878 · 2026-12-28 · MIT · TS. Build PDFs with React components, which reuses FinCom's React skills. — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/diegomura%2Freact-pdf)
- typst/typst: 58,204 · 2026-12-31 · Apache-2.0 · Rust. Typesetting quality on par with LaTeX. Myriad-Dreamin/typst.ts (1,277 · 2026-11-09 · Apache-2.0) compiles it to WASM for JS. — [typst](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/typst%2Ftypst); [typst.ts](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/Myriad-Dreamin%2Ftypst.ts)
- gotenberg/gotenberg: 13,851 · 2026-12-26 · MIT · Go. A Docker API that converts HTML, Office files and Markdown to PDF using Chromium and LibreOffice; it can also convert .xlsx to PDF. — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/gotenberg%2Fgotenberg)
- puppeteer/puppeteer (96,023, Apache-2.0) and microsoft/playwright (104,075, Apache-2.0) render HTML to PDF. — [puppeteer](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/puppeteer%2Fpuppeteer); [playwright](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/microsoft%2Fplaywright)
- Hopding/pdf-lib: 8,733 · MIT, but last push 2024-07-17 (stale). It modifies and merges existing PDFs. foliojs/pdfkit (10,751 · 2026-12-27 · MIT) is the low-level library under pdfmake. pdfme/pdfme (5,220 · 2026-12-16 · MIT) is a template designer with a generator. — [pdf-lib](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/Hopding%2Fpdf-lib); [pdfkit](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/foliojs%2Fpdfkit); [pdfme](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/pdfme%2Fpdfme)
- jsreport/jsreport: 1,328 · LGPL-3.0. — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/jsreport%2Fjsreport)
- Word output: dolanmiu/docx (6,044 · 2027-01-01 · MIT) generates .docx; mwilliamson/mammoth.js (6,372 · BSD-2) converts .docx to HTML. — [docx](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/dolanmiu%2Fdocx); [mammoth](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/mwilliamson%2Fmammoth.js)

**Charts**
- apache/echarts: 68,183 · Apache-2.0 (waterfall, combo and other finance charts; can render server-side to SVG). hustcc/echarts-for-react: 5,011 · MIT. — [echarts](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/apache%2Fecharts)
- recharts/recharts: 28,001 · MIT. chartjs/Chart.js: 67,911 · MIT. plouc/nivo: 14,153 · MIT (last push 2026-07-21). tremorlabs/tremor: 3,799 · Apache-2.0 (last push 2025-10-10). — [recharts](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/recharts%2Frecharts); [Chart.js](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/chartjs%2FChart.js)
- apexcharts/apexcharts.js: 15,214 · **no longer MIT.** Under the Community licence it is free only below USD 2M in revenue, funding or budget (measured with affiliates). Above that, a commercial licence costs USD 199 per developer per year, and embedding it in a product for others needs an OEM licence. — [ApexCharts licence](https://apexcharts.com/license/); [New licensing model](https://apexcharts.com/blog/new-licencing-model/)

### Inferences
- Recommended core: ExcelJS for MIS/CMA workbooks with live formulas; pdfmake or react-pdf for statements in the browser or Node; Gotenberg as a sidecar when a PDF must match the Excel layout exactly. Gotenberg is a Chromium/LibreOffice container, so it cannot run inside Supabase edge functions and needs a small VM or Cloud Run-style host.
- For an in-app "Excel-like" editor, AG Grid Community plus formulajs avoids every commercial licence. Univer is attractive, but the features that matter for FinCom (xlsx import/export) are paid.
- ExcelJS's 2-year commit gap is a maintenance risk. Pin the version and keep a SheetJS CE fallback.

### Gaps
- I did not test whether ExcelJS, pdfmake or typst.ts run inside the Deno edge runtime (through `npm:` specifiers). Verify this before committing to server-side generation there.
- I did not check the exact Univer Pro and AG Grid Enterprise prices for 2026.

## 2. Embedded BI / dashboards: licences for embedding in a paid SaaS

### Takeaway
Apache Superset (Apache-2.0, with an embedded SDK), Cube (Apache/MIT core) and Evidence (MIT) can be embedded in a closed SaaS without licence obligations. Lightdash's core is MIT with an `ee` directory. Metabase OSS is AGPL: its only AGPL-free pieces are the guest/static embeds, and SSO and interactive embedding need Pro/Enterprise.

### Cited Findings
- apache/superset: 76,161 · 2027-01-01 · Apache-2.0 · Python. — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/apache%2Fsuperset)
- Both Sahamati and Setu keep forks of Superset (Sahamati/superset, SetuHQ/superset), which suggests India AA players use it internally. — [Sahamati repos](https://repos.ecosyste.ms/api/v1/hosts/GitHub/owners/Sahamati/repositories); [SetuHQ repos](https://repos.ecosyste.ms/api/v1/hosts/GitHub/owners/SetuHQ/repositories)
- metabase/metabase: 51,184 · 2026-12-30 · Clojure. Code outside `enterprise/` is AGPL; code inside it is under the Metabase Commercial License. — [Metabase LICENSE.txt](https://raw.githubusercontent.com/metabase/metabase/master/LICENSE.txt)
- Metabase embedding: guest authentication for modular embeds "works on all Metabase plans, including OSS and Starter". SSO embedding, query builder, drill-through, AI chat, advanced theming and embed usage tracking are Pro/Enterprise. Static (signed) embedding is deprecated in favour of guest embeds. — [Metabase embedding intro](https://www.metabase.com/docs/latest/embedding/introduction)
- Metabase grants a separate licence for `app-embed.js` that is "free and clear of any Affero GPL License requirements". It forbids modifying the iframe or removing Metabase's name or logo. — [Metabase embedding licence](https://www.metabase.com/license/embedding)
- cube-js/cube: 21,848 · 2027-01-01. Apache-2.0 by default, with some MIT parts. A semantic layer and API for custom React dashboards. — [Cube LICENSE](https://raw.githubusercontent.com/cube-js/cube/master/LICENSE)
- evidence-dev/evidence: 7,225 · 2026-12-24 · MIT · TS. BI-as-code that produces static report sites. — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/evidence-dev%2Fevidence)
- lightdash/lightdash: 6,311 · 2026-12-30. MIT except `packages/backend/src/ee` (separate licence). — [Lightdash LICENSE](https://raw.githubusercontent.com/lightdash/lightdash/main/LICENSE)
- grafana/grafana: 78,703 · AGPL-3.0. — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/grafana%2Fgrafana)

### Inferences
- FinCom's MIS views are fixed packs per client, so building them in-app (ECharts plus Postgres views or RPCs under RLS) is the lowest-effort and lowest-risk route. Add Cube only if ad-hoc slicing is needed. Superset embedding (effort L: a separate Python service, guest tokens and RLS mapping) is the permissive choice for self-serve BI.
- Running Metabase OSS as an unmodified separate server and embedding it through guest embeds is commonly considered not to trigger AGPL for FinCom's own code. The branding cannot be removed, though, and any modification of Metabase would have to be published. Get legal confirmation.

### Gaps
- I did not confirm whether Metabase OSS guest embeds carry a mandatory "Powered by Metabase" badge in the 2026 version.
- I did not fetch the terms of Lightdash's `ee` licence.

## 3. Client portal, document management and e-signature, including Aadhaar eSign and DSC

### Takeaway
All the popular open-source e-sign apps are copyleft: Documenso, DocuSeal and OpenSign are AGPL-3.0, and Paperless-ngx is GPL-3.0. Use them only as separate, unmodified services, or buy their commercial licences. For Indian legal validity, Aadhaar eSign needs a licensed ESP (no credible open-source SDK exists). DSC/PAdES signing can be built on MIT libraries (node-signpdf, pyHanko).

### Cited Findings
- documenso/documenso: 16,236 · 2026-12-24 · AGPL-3.0 · TS. — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/documenso%2Fdocumenso)
- docusealco/docuseal: 19,438 · 2026-12-28 · AGPL-3.0 · Ruby. — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/docusealco%2Fdocuseal)
- OpenSignLabs/OpenSign: 7,476 · 2026-12-21 · JS. AGPL-3.0, except `apps/OpenSignServer/cloud/customRoute` and third-party code. — [OpenSign LICENSE](https://raw.githubusercontent.com/OpenSignLabs/OpenSign/main/LICENSE)
- paperless-ngx/paperless-ngx: 50,094 · 2026-12-30 · GPL-3.0 · Python (OCR and document archive). — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/paperless-ngx%2Fpaperless-ngx)
- vbuch/node-signpdf: 945 · 2026-12-24 · MIT · JS. Signs PDFs with a P12/PFX certificate (usable for PAdES-style DSC signing). — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/vbuch%2Fnode-signpdf)
- MatthiasValvekens/pyHanko: 826 · 2026-12-24 · MIT · Python. PAdES signing with timestamps, LTV and PKCS#11 hardware tokens. — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/MatthiasValvekens%2FpyHanko)
- Aadhaar eSign is specified by CCA (eSign API versions 1.0 to 3.3, plus a Remote API). Integration goes through licensed ESPs. — [CCA eSign API specs](https://cca.gov.in/eSignAPI.html)
- Commercial ESP APIs include Cashfree Aadhaar eSign and Meon; Zoop has an Android SDK. None is open source. — [Cashfree](https://cashfree.com/aadhaar-esign); [Meon](https://meon.co.in/aadhaar-esign-api); [Zoop SDK](https://github.com/zoop/zoop-gateway-android-sdk/blob/develop/README.md)
- kbhokray/aadhaar (18 stars · 2023 · no licence) covers the Aadhaar Auth API, not eSign. Its README warns that the endpoints change often. — [kbhokray/aadhaar](https://github.com/kbhokray/aadhaar)
- WhatsApp-style sharing: WhiskeySockets/Baileys (12,178 · MIT) is an *unofficial* WhatsApp Web client. — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/WhiskeySockets%2FBaileys)

### Inferences
- A portal (upload, share, signed links) is better built natively with Supabase Storage, signed URLs and RLS than by adopting a GPL or AGPL DMS. For signatures: (a) client "approve/accept" on an MIS pack, use a simple click-wrap with an audit trail; (b) legally valid signing, use an ESP API (Aadhaar eSign) or node-signpdf/pyHanko with the CA's DSC. Note that pyHanko and PKCS#11 need a non-edge server or a desktop or Capacitor helper for USB tokens.
- Baileys breaks WhatsApp's terms and risks getting numbers banned. Use the official WhatsApp Cloud API for production sharing.

### Gaps
- I found no maintained open-source Aadhaar eSign ESP client library. I did not compare ESP pricing.
- I did not check whether Documenso, DocuSeal or OpenSign sell commercial (non-AGPL) licences, or at what price.

## 4. Indian fintech SDKs and specs: AA, UPI/Razorpay, DigiLocker, MCA, OCEN, India Stack

### Takeaway
The open-source footprint is thin. Sahamati publishes the AA specs and a crypto helper (rahasya). AA gateways (Setu, Finvu) mostly offer docs, Postman collections and sample apps rather than maintained SDKs, and the one open-source FIU implementation (finarkein/fiul) is archived. Razorpay's MIT SDKs and Juspay's Hyperswitch are the well-maintained payment options. DigiLocker is available through API Setu or Setu's gateway. I found no open or official MCA data API.

### Cited Findings
- Sahamati/account-aggregator-standards: 32 · last push 2022-12-01 · no licence listed. AA API specs and FI schemas. — [Sahamati repos](https://repos.ecosyste.ms/api/v1/hosts/GitHub/owners/Sahamati/repositories)
- Sahamati/rahasya: 15 · 2026-12-08 · Apache-2.0 · Java. Handles the ECDH curve25519 encryption in AA data flows. — same source
- Sahamati/certification-framework (Apache-2.0, 2025-05-27), aa-redirection-guidelines, security-standards and aa-sdk-security-guidelines are guideline and spec repos. — same source
- finvu/sample-fiu-angular-app (2023) and finvu/finvu-rebit-aa-jws (Java, 2023). Finvu also runs a sandbox at finvu.github.io/sandbox. — [Finvu repos](https://repos.ecosyste.ms/api/v1/hosts/GitHub/owners/finvu/repositories); [Finvu sandbox](https://finvu.github.io/sandbox)
- finarkein/fiul: an open-source Java FIU module. 10 stars · **archived**, last push 2023-04-02. — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/finarkein%2Ffiul); [GitHub](https://github.com/finarkein/fiul)
- Setu's AA gateway: the docs recommend starting with the Postman collection and a sandbox sample app. Going live requires FIU approval through Sahamati, after which Setu hosts the FIU service. — [Setu AA quickstart](https://docs.setu.co/data/account-aggregator/quickstart); [Setu go-live](https://docs.setu.co/data/account-aggregator/licenses-and-go-live/go-live)
- SetuHQ GitHub: only small, mostly stale samples (upi-deeplinks-node-sdk, MIT, 2023). — [SetuHQ repos](https://repos.ecosyste.ms/api/v1/hosts/GitHub/owners/SetuHQ/repositories)
- Razorpay SDKs (MIT, all pushed in late Dec 2026): razorpay-node (245), razorpay-python (177), razorpay-flutter (117). — [razorpay-node](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/razorpay%2Frazorpay-node)
- cashfree/cashfree-pg-sdk-nodejs: 27 · 2026-11-23 · Apache-2.0. — [ecosyste.ms](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/cashfree%2Fcashfree-pg-sdk-nodejs)
- juspay/hyperswitch: 47,117 · 2026-12-31 · Apache-2.0 · Rust. A payments orchestrator (multiple processors); hyperswitch-web is a React SDK. — [Juspay repos](https://repos.ecosyste.ms/api/v1/hosts/GitHub/owners/Juspay/repositories)
- NPCI's GitHub has no UPI SDKs; it holds blockchain and AI projects. — [npci repos](https://repos.ecosyste.ms/api/v1/hosts/GitHub/owners/npci/repositories)
- OCEN: iSPIRT/OCEN-Documentation (15 stars, updated 2026-07-02) and iSPIRT/DEPA. There is no reference SDK. — [iSPIRT repos](https://repos.ecosyste.ms/api/v1/hosts/GitHub/owners/iSPIRT/repositories)
- DigiLocker: API Setu publishes the Issuer and Requester API specs (Requester v1.12) and an onboarding flow (apply, then API key, then integrate, then audit, then go live). Partners must be registered entities. Setu also offers a DigiLocker data gateway. — [API Setu DigiLocker](https://apisetu.gov.in/digilocker); [Requester spec v1.12](https://cf-media.api-setu.in/resources/Requester-APISpecification-V1_12.pdf); [Setu DigiLocker](https://docs.setu.co/data/digilocker/quickstart)
- Entity Locker has a Requester API spec for business documents (Nov 2024). — [Entity Locker spec](https://entity.digilocker.gov.in/assets/img/Requester%20-%20Entity%20Locker%20API%20Specification_28_11_24.pdf)

### Inferences
- The most useful integration for a CA firm is AA bank-statement fetch through a gateway (Setu or Finvu REST from a Supabase edge function), which replaces PDF bank-statement parsing. FinCom itself would need FIU status, or would have to work through a licensed FIU partner, which is a regulatory step. Effort L.
- Entity Locker or DigiLocker could pull client GST, PAN and incorporation documents into the portal. MCA master data will need a commercial data vendor or manual MCA21 lookups.
- Razorpay (subscriptions for FinCom's own billing, plus payment links for client fee collection) is effort S.

### Gaps
- I did not reach the ReBIT spec site (api.rebit.org.in) or confirm the current AA spec version (2.x).
- I found no open-source, maintained FIU reference implementation after fiul was archived.
- I found no official MCA company-data API in the sources searched.

## 5. Licence red flags (owner never wants to publish FinCom code)

### Takeaway
Safe (MIT, Apache, BSD): TanStack, AG Grid Community, Glide, Univer OSS core, ExcelJS, SheetJS CE, pdfmake, react-pdf, Typst, Gotenberg, ECharts, Recharts, Chart.js, Superset, Cube, Evidence, Lightdash core, node-signpdf, pyHanko, Razorpay, Hyperswitch. Commercial or paid: Handsontable, HyperFormula, AG Grid Enterprise, SheetJS Pro, Univer Pro, ApexCharts at USD 2M+. Copyleft (AGPL/GPL): Metabase OSS, Grafana, Documenso, DocuSeal, OpenSign, ToolJet, Paperless-ngx (GPL), jsreport (LGPL).

### Cited Findings
- Each licence is cited in sections 1–4 above. Additional entries: ToolJet/ToolJet is AGPL-3.0 and nocodb/nocodb uses an "other" (non-OSI) licence. — [ToolJet](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/ToolJet%2FToolJet); [nocodb](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/nocodb%2Fnocodb)

### Inferences
- AGPL tools are tolerable only as unmodified, network-separated services with no code linking. Even then, a lawyer should confirm the position. Never import AGPL or GPL packages into the React, edge-function or Capacitor bundles.

### Gaps
- This is not legal advice. The AGPL "separate service" interpretation has not been tested for FinCom's architecture.
