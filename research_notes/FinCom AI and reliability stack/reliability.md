# Reliability stack for a 1–3 person fintech/accounting SaaS (React on Cloudflare, Supabase, Go Windows agent, Sentry), current as of Dec 2026

Scope note: there were 15 tool calls. Prices come from official pages where noted. Where a price comes from a reseller or a competitor's blog, that is flagged. Items labelled "(general knowledge, not verified this session)" are well-established practice, but this session found no source for them, so the report writer should treat them as such.

## Q1. Top-10 prioritised practices (highest error-reduction per rupee)

### Takeaway
Most of the defect reduction for this stack costs almost nothing in cash. The three most important practices are DB-level ledger invariants with idempotency keys and reconciliation, CI-gated Playwright E2E tests and migration tests, and gradual rollout with instant rollback on Cloudflare. The main paid items are Supabase PITR (~US$100/mo for 7 days), Sentry Team (US$26–29/mo), an EV/OV code-signing certificate (~US$150–300/yr via resellers) and, optionally, an AI reviewer (~US$24/seat/mo).

### Cited Findings
- The 2025 DORA report (≈5,000 respondents) found that ~90% use AI at work. AI adoption now correlates with higher throughput, but "still impacts stability". AI acts as an amplifier that strengthens strong teams and exposes weak ones. Teams with loosely coupled architecture and fast feedback loops benefit most — [Google blog](https://blog.google/technology/developers/dora-report-2025/); [DORA report](https://dora.dev/dora-report-2025/); [TechTarget](https://www.techtarget.com/it-infrastructure/news/366631712/Google-DORA-Software-delivery-caught-up-to-AI-coding-tools)
- 30% of DORA 2025 respondents report little or no trust in AI-generated code — [Google blog](https://blog.google/technology/developers/dora-report-2025/)

### Inferences (ranked list for the report writer)
1. **Enforce ledger invariants inside Postgres, plus idempotency keys on every posting endpoint.** Use a sum(debits)=sum(credits) check per journal, append-only entries, reversal-only corrections and a unique idempotency_key constraint. Cost: ₹0. This gives the biggest protection against "silent wrong numbers" (see Q4).
2. **Run a nightly reconciliation job with a Sentry cron monitor.** The job recomputes trial balance and account balances from entries and compares them with cached balances or external statements, then alerts on drift. Cost: ₹0 plus 1 cron monitor (included in Sentry).
3. **Turn on Supabase PITR (7-day) and run a quarterly restore drill.** This costs ~US$100/mo and is the single most important paid item for an accounting product.
4. **Make Playwright E2E tests on GitHub Actions a required check.** Cover the 10–20 critical money flows (post voucher, reconcile, GST/TDS filing exports) on Chromium plus WebKit. Cost: ₹0 within free Actions minutes for small repos.
5. **Test migrations: pgTAP tests plus Supabase preview branches per PR.** A preview branch costs ~US$0.32/day while open.
6. **Use gradual deploys with instant rollback.** For Cloudflare Workers this is a per-version % split with rollback to any of the last 100 versions. Put risky features behind PostHog flags (1M requests/mo free).
7. **Use the full Sentry feature set** (release health, replay on errors, tracing, crons, uptime, logs) and alert on new issues per release. Add a free UptimeRobot or Better Stack check on the login and API endpoints as an independent signal.
8. **Turn on static analysis and dependency hygiene.** Use TS `strict`, ESLint (typescript-eslint type-checked rules), `go vet` + `staticcheck` + `govulncheck`, the free Semgrep CE ruleset, GitHub secret scanning with push protection, and Dependabot or Renovate. Cost: ₹0 on GitHub (general knowledge, not verified this session).
9. **Use property-based and fuzz tests for parsers.** Targets are bank statements, Form 26AS/AIS, Tally XML and CSV imports. Tools are Go native `go test -fuzz` and fast-check for TS. Cost: ₹0 (general knowledge, not verified this session).
10. **Sign and auto-update the Windows agent safely.** Sign with an OV or EV certificate, use staged auto-update with rollback, and send Go panics to Sentry. Also adopt lightweight SRE process: one SLO per critical journey, an error-budget rule ("budget exhausted → freeze features, fix reliability"), runbooks and blameless postmortems. Cost: ₹0 apart from the certificate.

### Gaps
- No single source ranks these practices by "error reduction per rupee". The ranking is a judgment based on the cited costs and failure modes.

## Q2. Testing (E2E, cloud browsers, visual regression, contract, property/fuzz, migration, load)

### Takeaway
Playwright on GitHub Actions with the bundled WebKit engine covers most needs for free. Real-Safari clouds (BrowserStack/LambdaTest) are optional. For visual regression, Argos and Chromatic both give 5,000 free screenshots/month. Supabase preview branches give real migration testing at ~US$10/mo per always-on branch.

### Cited Findings
- **Argos:** free Hobby plan with 5,000 screenshots/mo; paid plan US$100/mo flat for 35,000 screenshots (Argos is the publisher, so possible bias) — [Argos pricing comparison](https://argos-ci.com/blog/visual-testing-pricing)
- **Chromatic:** free plan of 5,000 snapshots/mo, Chrome only. Starter is US$179/mo for 35,000 snapshots and adds Safari/Firefox/Edge; overage is US$0.008/snapshot (per Argos). Vendr lists Starter at US$149/mo, which conflicts — [Argos](https://argos-ci.com/blog/visual-testing-pricing); [Vendr](https://www.vendr.com/marketplace/chromatic)
- **Percy (BrowserStack):** 5,000 free screenshots/mo. The paid entry price is disputed: Argos cites US$199/mo in one article and US$599/mo in another — [Argos Percy alternatives](https://argos-ci.com/blog/percy-alternatives); [Argos compare](https://argos-ci.com/blog/percy-vs-chromatic-vs-argos)
- **Supabase branching:** each branch is a separate instance cloned from the base project. With GitHub integration, a branch is created per PR and the schema is built from repo migrations. Preview branches are deleted when the PR merges or closes; persistent branches suit staging. Branches are "data-less by default" (seed via seed file), and seeding is skipped if migrations fail — [Supabase branching docs](https://supabase.com/docs/guides/deployment/branching)
- **Branching cost:** US$0.01344 per branch-hour (≈US$0.32/day, ≈US$10/mo for Micro). Compute credits do not apply to branching — [Supabase branching billing](https://supabase.com/docs/guides/platform/manage-your-usage/branching); [Supabase pricing](https://supabase.com/pricing)

### Inferences
- Use Playwright's `webkit` project in CI for Safari-engine coverage at ₹0. Real iOS Safari via BrowserStack/LambdaTest is only worth buying if many customers use iPads (general knowledge; their prices were not verified this session).
- Playwright's built-in `toHaveScreenshot()` gives free visual diffs for a few key screens. Add Argos only once screenshot review becomes painful.
- **Contract tests:** generate TS types from the DB (`supabase gen types`) and validate edge-function I/O with Zod or JSON Schema shared by the React app and the Go agent. This catches agent/backend drift without Pact (general knowledge).
- **Load tests:** run k6 OSS locally or in CI against a staging branch before tax-season peaks (general knowledge; Grafana Cloud k6 pricing not verified).

### Gaps
- pgTAP plus `supabase test db` documentation was not fetched this session, though it is a standard Supabase CLI workflow.
- BrowserStack/LambdaTest 2026 prices and GitHub Actions free-minute quotas were not verified.

## Q3. Release safety (feature flags, canary, rollback, staging parity, preview envs, CI) with costs

### Takeaway
Cloudflare Workers natively support percentage-based gradual deployments and one-command rollback to any of the last 100 versions, at no extra cost. PostHog gives 1M free flag requests/mo with unlimited seats. Supabase preview and persistent branches provide preview and staging environments.

### Cited Findings
- **Cloudflare gradual deployments:** a deployment can split traffic between two versions by percentage. The split is per-request by default, and "version affinity" pins a user to one version. Rollback replaces both versions with the selected one at 100%. Version overrides let you route specific requests (e.g. internal testers) to a specific version — [Cloudflare docs](https://developers.cloudflare.com/workers/versions-and-deployments/gradual-deployments/); [version affinity](https://developers.cloudflare.com/workers/versions-and-deployments/gradual-deployments/version-affinity/)
- **Cloudflare rollback limit:** raised from 10 to 100 recent versions (Sept 2025) — [Cloudflare changelog](https://developers.cloudflare.com/changelog/2025-09-11-increased-version-rollback-limit)
- **PostHog flags:** 1M flag requests/mo free (experiments share this quota). Above that, US$0.0001/request at 1–2M, falling to as low as US$0.00001. No per-seat charges. Server-side local evaluation is free — [PostHog flag pricing](https://posthog.com/feature-flags/pricing); [what you pay for](https://posthog.com/docs/billing/what-you-pay-for-per-feature-flag)
- Supabase persistent branches are intended for staging/QA, and preview branches are per-PR — [Supabase branching docs](https://supabase.com/docs/guides/deployment/branching)

### Inferences
- **Recommended flow:**
  1. PR → Cloudflare preview URL plus Supabase preview branch → Playwright against the preview.
  2. Merge → deploy the new Worker version at 5–10%.
  3. Watch the Sentry release-health and new-issue alert for 30–60 min, then go to 100%.
  4. `wrangler rollback` if anything goes wrong.
- DB migrations cannot be rolled back as easily as code. Use expand/contract (additive) migrations so the old and new app versions both work during a gradual rollout (general knowledge).
- **Flag vendors:** LaunchDarkly is overkill and costly for 1–3 people. GrowthBook and Unleash can be self-hosted for free, and ConfigCat has a free tier. Their 2026 prices were not verified; PostHog is sufficient.

### Gaps
- No verified 2026 prices for LaunchDarkly, GrowthBook Cloud, Unleash or ConfigCat. No GitHub Actions minute pricing.
- It was not verified whether Cloudflare Pages (as opposed to Workers static assets) supports % rollout. If the React app is on Pages, moving it to Workers static assets would be needed for gradual rollouts.

## Q4. Observability (Sentry features, uptime, logs, Supabase, RUM)

### Takeaway
Sentry Team (US$26/mo annual, US$29 monthly) already bundles errors, tracing, logs, 1 cron monitor, 1 uptime monitor and 50 replays. Extra monitors cost about US$1 each. A free external uptime checker adds independence.

### Cited Findings
- **Sentry plan prices:** Developer is free (1 user). Team is US$29/mo monthly or US$26/mo annual. Business is US$89 monthly or US$80 annual — [Sentry pricing](https://sentry.io/pricing/)
- **Sentry included quotas (Dev/Team/Business):**
  - errors: 5k / 50k / 50k
  - replays: 50 each; extra US$0.00375/replay
  - spans: 5M each
  - cron monitors: 1 each; extra from US$0.78/monitor
  - uptime monitors: 1 each; extra from US$1.00/monitor
  - logs: 5 GB each; extra US$0.50/GB

  Seer AI debugging: US$5 of credit/month on Team and Business; not available on Developer — [Sentry pricing](https://sentry.io/pricing/)
- **UptimeRobot:** free plan with 50 monitors at 5-min intervals. Sources conflict on whether commercial use is allowed — [dev.to comparison](https://dev.to/devtoolpicks/best-uptime-monitoring-tools-for-indie-hackers-in-2026-uptimerobot-vs-better-stack-vs-uptime-kuma-5hal); [UptimeRobot](https://uptimerobot.com/alternative-to-betterstack/)
- **Better Stack:** free plan with 10 monitors, 10 heartbeats and a status page at 3-min checks. Starter is ~US$29/mo (20 monitors, 1-min checks, on-call) — [Better Stack comparison](https://betterstack.com/community/comparisons/better-stack-vs-uptimerobot/)
- **Checkly:** free Hobby plan with 10 uptime monitors, 10k API check runs/mo and 1,500 browser check runs/mo. Team plan ~US$64/mo (third-party figure) — [dev.to](https://dev.to/devhelm/best-website-monitoring-tools-in-2026-what-engineering-teams-actually-use-5fkn)

### Inferences
- Configure Sentry replays as "on error only" so the 50 included replays go to failing sessions.
- Tag releases (`release` = git SHA) across React, Edge Functions (Deno SDK) and the Go agent, so release-health compares crash-free sessions per deploy. This pairs directly with the Cloudflare gradual rollout.
- Real-user monitoring is covered by Sentry tracing/Web Vitals. A separate RUM product is unnecessary at this size.
- Supabase observability: use the dashboard's logs explorer and the Supabase advisors (security/performance lints) as a weekly check. Supabase log retention by plan was not verified.
- Checkly's free browser checks can run a Playwright "synthetic login + post voucher" against production every 10–30 min. This catches outages that a plain ping misses.

### Gaps
- Supabase log retention and metrics-endpoint (Prometheus) details were not fetched.

## Q5. Data integrity for accounting (double-entry, idempotency, exactly-once, audit, reconciliation, backups/PITR, DR)

### Takeaway
Follow the Modern Treasury and Stripe model:
- immutable, append-only double-entry entries, with corrections only by reversal;
- a DB-enforced zero-sum per transaction;
- client-generated idempotency keys with cached responses, plus exponential backoff with jitter;
- PITR plus tested restores.

"Exactly-once" in practice means at-least-once delivery plus idempotent processing.

### Cited Findings
- Modern Treasury says its ledger never violates three principles: double-entry, auditability and immutability — [Modern Treasury: How to Scale a Ledger I](https://moderntreasury.com/journal/how-to-scale-a-ledger-part-i)
- Entries are append-only. Errors are corrected with a subsequent entry (contra entry), not by editing, which eases audit — [Modern Treasury: history of ledgers](https://www.moderntreasury.com/journal/history-of-ledgers); [Enforcing immutability](https://www.moderntreasury.com/journal/enforcing-immutability-in-your-double-entry-ledger)
- Core fields (amount, direction) are immutable. The only mutable field is `discarded_at`, used for pending reversals — [How to Scale a Ledger II](https://moderntreasury.com/journal/how-to-scale-a-ledger-part-ii)
- The ledger must prevent money being created or destroyed. Concurrency controls and balance locks prevent races and double-spend — [How to Scale a Ledger V](https://moderntreasury.com/journal/how-to-scale-a-ledger-part-v)
- Conservation invariant: the sum of entries per transaction = 0 (third-party) — [dev.to ledger invariants](https://dev.to/doomhammerhell/transactional-integrity-in-distributed-financial-ledger-systems-architecture-invariants-and-4b22)
- **Stripe idempotency:**
  - The client sends a unique `Idempotency-Key` per operation and reuses it on every retry.
  - The server caches the result of a successful operation and returns it on duplicates.
  - If the server fails mid-operation, ACID rollback makes a retry safe.
  - Clients retry with exponential backoff plus jitter to avoid thundering herds.

  [Stripe blog](https://stripe.com/blog/idempotency)
- **Supabase PITR:**
  - 7 days ≈ US$100/mo (US$0.137/h); 14 days ≈ US$200/mo; 28 days ≈ US$400/mo.
  - Billed hourly and not covered by the Spend Cap.
  - Enabling PITR stops daily backups.

  [Supabase PITR usage](https://supabase.com/docs/guides/platform/manage-your-usage/point-in-time-recovery); [Supabase backups](https://supabase.com/docs/guides/platform/backups)
- **Supabase daily-backup retention:** Pro 7 days, Team 14 days, Enterprise up to 30 days. Retention is fixed by plan — [Supabase backups docs](https://supabase.com/docs/guides/platform/backups)

### Inferences
- **Concrete Postgres patterns:**
  - `journal_entries` / `journal_lines` tables.
  - A deferred constraint trigger asserting `SUM(debit)-SUM(credit)=0` per entry at COMMIT.
  - `REVOKE UPDATE, DELETE` on lines from app roles (RLS plus grants), so corrections are reversal entries only.
  - A `UNIQUE (tenant_id, idempotency_key)` table storing request hash plus response.
  - `SELECT … FOR UPDATE` or serializable isolation for balance-dependent postings.
  - An audit log via trigger (or the `supa_audit`/pgaudit extensions — not verified this session).
- The Go desktop agent should generate the idempotency key once per voucher or upload (e.g. a UUIDv7 stored locally) and reuse it across retries and offline queue replays. This prevents duplicate vouchers after network drops.
- **Disaster recovery:** keep an independent nightly `pg_dump` to Cloudflare R2 (off-Supabase copy; R2 has no egress fees — not verified). Run a quarterly restore drill into a branch and measure RTO/RPO. Third-party services such as SimpleBackups exist for this ([SimpleBackups](https://simplebackups.com/blog/what-supabase-native-backup-doesnt-cover)).

### Gaps
- The Square ledger-integrity blog was not reviewed.
- Supabase docs on whether PITR requires a compute add-on were not confirmed; the PITR page does not say.

## Q6. Process: SRE basics, code review/AI review, static analysis, security

### Takeaway
Adopt lightweight SRE: 2–3 SLOs, an error-budget policy, runbooks and blameless postmortems. Add one AI reviewer (CodeRabbit ~US$24/dev/mo annual, or Greptile US$30/seat) as a second pair of eyes. DORA 2025 data says AI speeds delivery but harms stability unless fast feedback loops (tests/CI) exist.

### Cited Findings
- **CodeRabbit:** Pro was renamed Essentials on 1 Sep 2026 and stays US$24/dev/mo annual (monthly is 25% more). Team is US$48 and Advanced US$72. Only developers who open PRs are billed (third-party summaries) — [activepieces](https://www.activepieces.com/blog/coderabbit-pricing-2026-plans-costs-and-limits.md); [dev.to](https://dev.to/rahulxsingh/coderabbit-pricing-in-2026-free-tier-pro-plans-and-enterprise-costs-1pc4)
- **Greptile Pro:** US$30/seat/mo with 50 review credits. Extra credits are US$1. A review costs 1, 3 or 10 credits depending on depth. 14-day trial — [costbench](https://costbench.com/compare/coderabbit-vs-greptile/)
- Sentry Seer (AI root-cause and autofix) comes with US$5/mo of credit on Team — [Sentry pricing](https://sentry.io/pricing/)
- **DORA 2025:** loosely coupled architecture plus fast feedback loops are needed for AI gains. AI "still impacts stability" — [TechTarget](https://www.techtarget.com/it-infrastructure/news/366631712/Google-DORA-Software-delivery-caught-up-to-AI-coding-tools); [DORA](https://dora.dev/dora-report-2025/)

### Inferences
- **SRE for 1–3 people** (Google SRE Workbook concepts; general knowledge, not fetched):
  - SLOs: 99.9% monthly success for "post voucher" and "login"; p95 latency under 1s.
  - Error-budget policy: if the budget is spent, the next sprint is reliability-only.
  - Runbooks: one-page each for "Supabase down", "bad deploy", "ledger mismatch alert", "agent update broke clients".
  - Blameless postmortem template for any customer-visible incident.
- **Static analysis and security (free):**
  - `strict: true` plus `noUncheckedIndexedAccess` in tsconfig.
  - typescript-eslint `recommendedTypeChecked`.
  - `go vet`, staticcheck, govulncheck, and Semgrep CE in CI.
  - GitHub secret scanning and push protection (free on public repos; private repos may need GitHub Advanced Security — not verified).
  - Dependabot or Renovate with auto-merge for patch updates that pass CI.
  - The OWASP ASVS / Top 10 checklist.
  - The Supabase security advisor for RLS gaps.
- Because the team leans on AI coding, the DORA finding argues for mandatory CI gates (tests plus type check plus lint) before merging AI-generated changes.

### Gaps
- GitHub Advanced Security (Secret Protection/Code Security) pricing for private repos was not verified.
- The SRE book/workbook pages were not fetched this session.

## Q7. Windows desktop agent (code signing in India, auto-update, crash reporting)

### Takeaway
Reseller EV certificates cost roughly US$150–300/yr (Sectigo), against US$600–1,000/yr for DigiCert. Since 2026, certificate validity is capped at ~458–460 days and keys must sit on hardware or cloud HSMs. Velopack has no official Go library (Go is "planned"), so Go agents typically use a self-update library or Velopack's CLI.

### Cited Findings
- **Sectigo/Comodo EV:** ~US$279–298/yr at resellers (SSL Dragon US$287; CheapSSLSecurity US$279.47; Cheapsslshop US$298). India reseller Cheapsslshop lists Comodo EV at ₹25,985.60 (GST inclusion unclear) — [SSL Dragon](https://www.ssldragon.com/ssl-certificates/code-signing/extended-validation/); [Cheapsslshop India](https://www.cheapsslshop.com/in/comodo-ev-code-signing-certificates)
- **DigiCert EV:** US$598–685/yr at resellers. DigiCert's own price for EV plus KeyLocker cloud signing is US$996 for 12 months — [DigiCert buy](https://www.digicert.com/buy); [SSL Dragon](https://www.ssldragon.com/ssl-certificates/code-signing/)
- **SignMyCode (India):** EV US$149.99/yr; OV from US$39.99/yr (press release) — [ThePrint/ANI](https://theprint.in/ani-press-releases/signmycode-in-offers-most-affordable-code-signing-certificates-starting-at-usd-39-99-per-year/1343270)
- **Validity cap:** from March 2026 the CA/Browser Forum caps code-signing certificate validity at 458 days (SSL Dragon says 460) — [SSL Dragon](https://www.ssldragon.com/ssl-certificates/code-signing/)
- **SSL.com eSigner:** a cloud signing option with its own pricing — [SSL.com eSigner pricing](https://www.ssl.com/guide/esigner-pricing-for-code-signing/amp/)
- **Microsoft Artifact Signing** (formerly Trusted Signing): Basic tier with 5,000 signatures/mo, Premium with 100,000. Billing starts when the account is created and is not pro-rated. The en-in page says to contact sales for pricing. The dollar price did not render in the results — [Azure Artifact Signing pricing](https://azure.microsoft.com/en-in/pricing/details/artifact-signing/)
- **Velopack:** client libraries are ready for JS, C++ and Python; Go is listed as planned. Other languages can use the Fusion CLI to download and stage updates. On Windows it installs to LocalAppData with Update.exe — [Velopack docs](https://docs.velopack.io/); [Velopack Fusion](https://github.com/velopack/velopack.fusion/blob/master/README.md)

### Inferences
- **EV vs OV:** EV no longer gives instant SmartScreen reputation; Microsoft changed this in 2024 (general knowledge, not verified this session). For a budget team, OV (~US$40–150/yr) or Microsoft Artifact Signing is usually enough. Artifact Signing eligibility for Indian organisations needs checking, because it has historically required a business with 3+ years of history in certain countries.
- **Auto-update for the Go agent:** use a staged-rollout channel (manifest JSON on R2 with a `rollout_percent` field), verify signatures and hashes before swapping binaries, keep the previous binary for automatic rollback if the new one fails a health check, and run as a Windows service with recovery actions. Libraries such as minio/selfupdate or creativeprojects/go-selfupdate exist (general knowledge).
- **Crash reporting:** use sentry-go with `defer sentry.Recover()` in every goroutine, plus release tags and a heartbeat (Sentry cron monitor) for the agent's sync loop.

### Gaps
- eMudhra and GlobalSign India INR prices were not found; ask for quotes.
- Microsoft Artifact Signing's 2026 dollar price and India eligibility were not confirmed. It was commonly reported as US$9.99/mo for Basic, but the official page did not render the figure.
