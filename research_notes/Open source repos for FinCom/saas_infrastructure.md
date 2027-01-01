# Open-source SaaS business-layer repos for FinCom (Supabase + Deno + React/Vite + Capacitor + Go agent + Sentry)

Method note: star counts, last-push dates and SPDX licence IDs come from the ecosyste.ms mirror of GitHub metadata, last synced 2027-01-01 (the GitHub API itself was blocked from this session). Example record: [ecosyste.ms getlago/lago](https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/getlago%2Flago). Pattern for the others: `https://repos.ecosyste.ms/api/v1/hosts/GitHub/repositories/<owner>%2F<repo>`. Where the SPDX field said "other", I read the repo's LICENSE file on raw.githubusercontent.com (cited inline).

## 1. Subscription billing, metering and GST invoicing (Razorpay compatibility)

### Takeaway
None of the OSS billing engines handles Indian GST or talks to Razorpay natively except Flexprice, which is AGPL-3.0 and has a documented Razorpay sync. For a small Indian B2B SaaS with simple seat/plan pricing, Razorpay Subscriptions plus GST invoices in FinCom's own Postgres is lower effort than any of them. Lago or Flexprice only pay off if usage-based metering becomes central (for example per-return or per-client pricing). Run either unmodified, as a separate service.

### Cited Findings
| Repo | Stars | Last push | Licence | Hosting needs |
|---|---|---|---|---|
| [getlago/lago](https://github.com/getlago/lago) | 11,048 | 2026-12-31 | AGPL-3.0 | Postgres + Redis (Sidekiq); ClickHouse optional |
| [flexprice/flexprice](https://github.com/flexprice/flexprice) | 6,864 | 2026-12-25 | AGPL-3.0 | see repo (not verified) |
| [killbill/killbill](https://github.com/killbill/killbill) | 5,917 | 2026-12-26 | Apache-2.0 | JVM + MySQL/Postgres (not verified this session) |
| [openmeterio/openmeter](https://github.com/openmeterio/openmeter) | 2,511 | 2026-12-29 | Apache-2.0 | metering only, not full invoicing |
| [juspay/hyperswitch](https://github.com/juspay/hyperswitch) | 47,117 | 2026-12-31 | Apache-2.0 | payments orchestrator (Bengaluru-origin), not billing |

- Self-hosted Lago needs Postgres (main DB) and Redis (Sidekiq queue and cache). ClickHouse is optional: it is an alternative event store for high-volume usage and is required for the activity, API and security logs — [Lago self-host docs](https://getlago.com/docs/guide/self-hosted/docker)
- Lago's listed payment integrations are GoCardless, Stripe and Adyen (official), plus Cashfree, Moneyhash and a custom integration (community). **Razorpay is not listed.** Its tax integrations are Anrok, Avalara and "Lago EU Taxes". No GST integration is listed — [Lago integrations](https://getlago.com/docs/integrations/introduction)
- Flexprice is self-hostable and describes itself as augmenting existing billing/payment providers rather than replacing them — [GitHub](https://www.github.com/flexprice/flexprice)
- Flexprice's Razorpay integration covers payment links through Razorpay Checkout and invoice payments via synced invoices. Invoices sync automatically when finalized, and customer sync runs one way, Flexprice → Razorpay — [Flexprice docs](https://docs.flexprice.io/integrations/razorpay/integration-workflow)
- Flexprice is reported to be a New Delhi-based startup founded in late 2024 — [businessconnectindia](https://businessconnectindia.in/?p=85383) (secondary source)
- Razorpay's "Billing API" lets an existing billing system (e.g. Stripe) decide when and how much to charge, while Razorpay executes Indian charges via UPI Autopay and card mandates, with pre-debit notifications — [Razorpay docs](https://razorpay.com/docs/payments/international-payments/billing-api)
- Razorpay Subscriptions is Razorpay's own recurring-payments product for India — [Razorpay](https://razorpay.com/subscriptions/)
- Hosted alternatives: Chargebee partnered with Razorpay to handle e-invoicing, GST, TDS and the RBI e-mandate — [FinTech Futures](https://www.fintechfutures.com/press-releases/chargebee-brings-market-leading-solution-to-saas-and-subscription-businesses-in-india-partners-with-razorpay). Zoho Billing has a documented Razorpay integration — [Zoho](https://zoho.com/in/billing/help/online-payments/razorpay.html)

### Inferences
- The GST invoice format (GSTIN, HSN/SAC 998314/997331, CGST+SGST vs IGST by place of supply, and e-invoice IRN once FinCom crosses the turnover threshold) would have to be built or customised in any OSS engine. Customising Lago or Flexprice triggers AGPL source disclosure of *those modifications only* if users reach the modified service over a network. Safer path: keep the engine unmodified and produce the GST invoice PDF in FinCom's own code from the engine's webhooks and API.
- Recommended order: (1) Razorpay Subscriptions with a GST invoice table in Supabase (smallest change). (2) Lago, unmodified, when metering is needed; Razorpay would need a custom payment integration, or use the Cashfree community connector. (3) Chargebee or Zoho Billing if the owner prefers to buy GST, e-invoicing and dunning as a service.
- Kill Bill (Apache-2.0) avoids AGPL entirely, but it is a JVM stack with heavy operations; not recommended for a small team.

### Gaps
- Flexprice's self-host stack (the docs suggest Kafka and ClickHouse) and its GST support were not verified.
- No data found on Lago Cloud or Flexprice Cloud regions. An India region is unconfirmed.
- Kill Bill's GST plugin status was not checked.

## 2. Notifications: email, WhatsApp, SMS, in-app and push

### Takeaway
Novu's community edition is MIT (outside its `enterprise/` folder) and covers in-app inbox, email, SMS, push and chat. Self-hosting it adds MongoDB and Redis to run, which is a real operations cost, so Novu Cloud or plain provider APIs called from edge functions are cheaper for a small team. ntfy (Apache-2.0) is a simple self-hosted push server, good for internal and agent alerts. For customer WhatsApp, use the official Cloud API (direct or via a BSP). Avoid unofficial WhatsApp Web libraries.

### Cited Findings
| Repo | Stars | Last push | Licence |
|---|---|---|---|
| [novuhq/novu](https://github.com/novuhq/novu) | 40,545 | 2026-12-24 | MIT + commercial `enterprise/` folder |
| [binwiederhier/ntfy](https://github.com/binwiederhier/ntfy) | 36,619 | 2027-01-01 | Apache-2.0 |
| [dittofeed/dittofeed](https://github.com/dittofeed/dittofeed) | 3,129 | 2026-10-12 | MIT (customer messaging/journeys) |
| [knadh/listmonk](https://github.com/knadh/listmonk) | 24,931 | 2027-01-01 | AGPL-3.0 (newsletters, Postgres-based) |
| [evolution-foundation/evolution-api](https://github.com/EvolutionAPI/evolution-api) | 10,448 | 2026-12-29 | Apache-2.0 + mandatory usage-notice clause |
| [WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys) | 12,178 | 2026-12-31 | MIT (unofficial WhatsApp Web protocol) |

- Self-hosted Novu requires MongoDB (Atlas M20+ suggested), Redis 6.2+ (two clusters, AOF on the queue cluster) and 10 GB+ object storage. Community edition limits: one member/role, no RBAC/SSO, no outbound webhooks, no email activity tracking, no translations or audit logs, and Novu branding stays. The community edition is MIT; `enterprise` is commercial — [Novu self-host docs](https://docs.novu.co/community/self-hosting-novu/overview)
- Novu's root LICENSE is the MIT Expat text — [LICENSE](https://raw.githubusercontent.com/novuhq/novu/main/LICENSE)
- Evolution API's licence is Apache-2.0 plus a "Usage Notification Requirement": closed-source users must show, visibly to administrators, that Evolution API is in use, or may need a commercial licence — [LICENSE](https://raw.githubusercontent.com/EvolutionAPI/evolution-api/main/LICENSE)
- Chatwoot (see section 4) connects WhatsApp via Meta Quick Setup (embedded signup), manual Cloud API setup, or Twilio. Templates are created in WhatsApp Manager and synced. Authentication/OTP, list, catalog, carousel and Flows templates are unsupported — [Chatwoot templates](https://www.chatwoot.com/hc/user-guide/articles/1754940076-whatsapp-templates), [manual Cloud API setup](https://www.chatwoot.com/hc/user-guide/articles/1756799850-how-to-setup-a-whats_app-channel-manual-flow), [self-host embedded signup](https://developers.chatwoot.com/self-hosted/configuration/features/integrations/whatsapp-embedded-signup)

### Inferences
- The smallest version: a `notifications` table, a Supabase Realtime in-app feed, and edge functions calling the email provider, the Meta WhatsApp Cloud API (templates for due-date reminders) and an Indian SMS provider with DLT registration. Capacitor push goes via FCM/APNs. Adopt Novu only when preference management, digests and multi-channel fallbacks get complex, and prefer Novu Cloud over self-hosting MongoDB.
- Baileys, and Evolution API in Baileys mode, drive WhatsApp Web unofficially. Running them risks number bans under WhatsApp's terms, so they are not suitable for client communications of a compliance product.
- listmonk is AGPL but runs as a separate, unmodified service, which is fine for marketing email.

### Gaps
- Novu Cloud's data region was not found, so India residency is unconfirmed.
- Whether Evolution API's official Cloud API mode avoids the Baileys risk was not verified.
- Indian SMS DLT-compliant OSS tooling: no reliable repo found.

## 3. Background jobs and workflows on Postgres

### Takeaway
The lowest-ops fit is already in the stack: Supabase Queues (pgmq) plus pg_cron, invoking Deno edge functions. Add graphile-worker or pg-boss (both MIT, Postgres-only) if a long-running Node worker is needed. Trigger.dev (Apache-2.0) is the best hosted or self-hosted step-up for durable, multi-step jobs. Inngest's server is SSPL and Temporal is heavy to operate.

### Cited Findings
| Repo | Stars | Last push | Licence | Notes |
|---|---|---|---|---|
| [pgmq/pgmq](https://github.com/pgmq/pgmq) | 5,467 | 2026-12-30 | PostgreSQL | basis of Supabase Queues |
| [citusdata/pg_cron](https://github.com/citusdata/pg_cron) | 3,940 | 2026-09-08 | PostgreSQL | |
| [graphile/worker](https://github.com/graphile/worker) | 2,476 | 2026-12-18 | MIT | Node, Postgres only |
| [timgit/pg-boss](https://github.com/timgit/pg-boss) | 4,256 | 2027-01-01 | MIT | Node, Postgres only |
| [triggerdotdev/trigger.dev](https://github.com/triggerdotdev/trigger.dev) | 17,047 | 2026-12-23 | Apache-2.0 | |
| [hatchet-dev/hatchet](https://github.com/hatchet-dev/hatchet) | 8,706 | 2026-12-31 | MIT | Postgres-based |
| [inngest/inngest](https://github.com/inngest/inngest) | 6,174 | 2027-01-01 | **SSPL-1.0** with Apache-2.0 future licence | |
| [temporalio/temporal](https://github.com/temporalio/temporal) | 25,369 | 2026-12-31 | MIT | |
| [windmill-labs/windmill](https://github.com/windmill-labs/windmill) | 19,319 | 2026-12-31 | AGPL-3.0 + Apache-2.0 + proprietary EE | |

- Supabase Queues launched in December 2024 on pgmq, with exactly-once delivery within a visibility window. It requires Postgres 15.6.1.143+ and is not exposed through the Data API by default — [Supabase blog](https://supabase.com/blog/supabase-queues), [docs](https://supabase.com/docs/guides/queues). Supabase's features page still labels it "Public Alpha" — [features](https://supabase.com/features/queues) (may be stale)
- Community observation: pgmq has no built-in dead-letter queue, retry limit or failure alerting — [DEV](https://dev.to/mwiginton/supabase-queues-in-production-dead-letter-queues-retries-and-poison-messages-with-pgmq-28dp) (opinion)
- Self-hosted Trigger.dev needs a webapp (Postgres, Redis, ClickHouse for logs and traces) plus workers. Warm starts, auto-scaling and checkpoints are not available self-hosted — [Trigger.dev docs](https://trigger.dev/docs/self-hosting/overview)
- Inngest's LICENSE is SSPL v1 with an "Apache 2.0 Future License" — [LICENSE](https://raw.githubusercontent.com/inngest/inngest/main/LICENSE.md)
- Windmill backend and frontend are AGPLv3, except enterprise-flagged code, which is proprietary — [LICENSE](https://raw.githubusercontent.com/windmill-labs/windmill/main/LICENSE)

### Inferences
- Pattern for FinCom: enqueue to pgmq from triggers or edge functions. pg_cron calls a "drain" edge function every minute, which reads with a visibility timeout, archives on success and moves to a `_dlq` queue after N reads. This needs zero new services and keeps data in Mumbai, assuming the Supabase project is in ap-south-1.
- SSPL §13 reaches further than AGPL. Using Inngest internally is commonly considered acceptable, but the owner should avoid it, or use Inngest Cloud, given the no-publish stance.

### Gaps
- Trigger.dev Cloud regions (India?) not verified. Current Supabase Queues GA status unconfirmed.

## 4. Analytics and session replay, feature flags, status/uptime, support chat, help centre, onboarding tours

### Takeaway
Licence-safe, low-ops picks: Umami (MIT) for web analytics; PostHog Cloud EU, or self-hosted PostHog (MIT outside `ee/`, officially unsupported), for product analytics and replay; Flagsmith (BSD-3) or GrowthBook (MIT core) for flags; Uptime Kuma (MIT) or Gatus (Apache-2.0) for status and uptime; Chatwoot (MIT core) for support and WhatsApp inbox; Starlight/Docusaurus (MIT) for docs; driver.js (MIT) for tours. **Avoid Shepherd.js**: it is AGPL and it ships inside FinCom's browser bundle.

### Cited Findings
| Area | Repo | Stars | Last push | Licence |
|---|---|---|---|---|
| Product analytics/replay | [PostHog/posthog](https://github.com/PostHog/posthog) | 41,867 | 2026-12-31 | MIT except `ee/` |
| Web analytics | [umami-software/umami](https://github.com/umami-software/umami) | 41,030 | 2026-12-24 | MIT |
| Web analytics | [plausible/analytics](https://github.com/plausible/analytics) | 30,282 | 2027-01-01 | AGPL-3.0 |
| Analytics | [Openpanel-dev/openpanel](https://github.com/Openpanel-dev/openpanel) | 7,445 | 2026-12-22 | AGPL-3.0 |
| Analytics | [rybbit-io/rybbit](https://github.com/rybbit-io/rybbit) | 13,529 | 2026-12-20 | AGPL-3.0 |
| Session replay | [openreplay/openreplay](https://github.com/openreplay/openreplay) | 13,359 | 2026-12-30 | AGPL-3.0 default, some dirs MIT, `ee/` commercial |
| Flags | [Flagsmith/flagsmith](https://github.com/Flagsmith/flagsmith) | 10,559 | 2026-12-26 | BSD-3-Clause |
| Flags/experiments | [growthbook/growthbook](https://github.com/growthbook/growthbook) | 8,789 | 2026-12-31 | MIT except enterprise dirs |
| Flags | [Unleash/unleash](https://github.com/Unleash/unleash) | 14,410 | 2026-12-24 | AGPL-3.0 (server) |
| Flags | [flipt-io/flipt](https://github.com/flipt-io/flipt) | 4,973 | 2026-12-31 | v2: fair-source (non-compete) |
| Uptime/status | [louislam/uptime-kuma](https://github.com/louislam/uptime-kuma) | 96,141 | 2027-01-01 | MIT |
| Uptime/status | [TwiN/gatus](https://github.com/TwiN/gatus) | 13,263 | 2026-12-28 | Apache-2.0 |
| Status page | [openstatusHQ/openstatus](https://github.com/openstatusHQ/openstatus) | 9,338 | 2026-12-31 | AGPL-3.0 |
| Status page | [cachethq/cachet](https://github.com/cachethq/cachet) | 15,276 | 2026-12-14 | custom Cachet licence |
| Support/chat | [chatwoot/chatwoot](https://github.com/chatwoot/chatwoot) | 41,916 | 2026-12-25 | MIT except `enterprise/` |
| Support/chat | [papercups-io/papercups](https://github.com/papercups-io/papercups) | 6,123 | **2024-02-15** | MIT (stale) |
| Helpdesk | [zammad/zammad](https://github.com/zammad/zammad) | 6,241 | 2026-12-30 | AGPL-3.0 |
| Helpdesk | [freescout-help-desk/freescout](https://github.com/freescout-help-desk/freescout) | 4,754 | 2027-01-01 | AGPL-3.0 |
| Docs site | [withastro/starlight](https://github.com/withastro/starlight) | 9,820 | 2026-12-31 | MIT |
| Docs site | [facebook/docusaurus](https://github.com/facebook/docusaurus) (now meta/docusaurus) | 67,035 | 2026-12-30 | MIT |
| Knowledge base | [BookStackApp/BookStack](https://github.com/BookStackApp/BookStack) | 19,191 | 2026-12-27 | MIT |
| Knowledge base | [docmost/docmost](https://github.com/docmost/docmost) | 22,775 | 2026-12-29 | AGPL-3.0 |
| Tours | [driver.js](https://github.com/kamranahmedse/driver.js) (now nilbuild/driver.js) | 27,420 | 2026-11-14 | MIT |
| Tours | [shipshapecode/shepherd](https://github.com/shipshapecode/shepherd) | 13,850 | 2026-12-14 | **AGPL-3.0 or commercial** |
| Feedback/surveys | [formbricks/formbricks](https://github.com/formbricks/formbricks) | 13,469 | 2026-12-30 | "other" (not checked) |

- PostHog: self-hosting is officially unsupported, with no paid support. It is suggested mainly above about 300k events, 1k recordings or 300k flag calls. It needs about 4 vCPU and 16 GB RAM. The Docker Compose deployment is MIT. PostHog Cloud regions are **US and EU only** — [PostHog self-host](https://posthog.com/docs/self-host)
- PostHog LICENSE: MIT outside `ee/` — [LICENSE](https://raw.githubusercontent.com/PostHog/posthog/master/LICENSE). GrowthBook: MIT outside the enterprise directories — [LICENSE](https://raw.githubusercontent.com/growthbook/growthbook/main/LICENSE). Chatwoot: MIT outside `enterprise/` — [LICENSE](https://raw.githubusercontent.com/chatwoot/chatwoot/develop/LICENSE)
- OpenReplay: AGPL v3 by default, some directories MIT, `ee/` commercial — [LICENSE](https://raw.githubusercontent.com/openreplay/openreplay/main/LICENSE)
- Shepherd.js is dual-licensed, AGPL-3.0 for open source/non-commercial use and commercial otherwise. It states commercial use requires the commercial licence — [LICENSE](https://raw.githubusercontent.com/shipshapecode/shepherd/main/LICENSE.md)
- Flipt v2 licence forbids "Competing Use" but permits internal use — [LICENSE](https://raw.githubusercontent.com/flipt-io/flipt/v2/LICENSE)
- Cachet's licence permits commercial use and modification. It forbids distributing the software standalone and requires compliance with its trademark policy. It is not an OSI licence — [LICENSE](https://raw.githubusercontent.com/cachethq/cachet/3.x/LICENSE.md)

### Inferences
- A browser library shipped in FinCom's JS bundle (Shepherd, or an AGPL replay tracker if it were one) is *distributed* to users together with FinCom's code. That is the case where copyleft can reach FinCom's frontend. Use driver.js instead. Confirm the OpenReplay tracker package's licence before use.
- The Sentry team already covers errors. Sentry also has session replay, so adding OpenReplay may be redundant.
- Cheapest status and uptime setup: Uptime Kuma on a small VPS outside Supabase, so it sees outages. It needs monitors for the Supabase REST endpoint, edge functions and Go-agent heartbeat URLs.
- India residency: PostHog Cloud has no India region. For Mumbai residency, self-host Umami (Postgres) or PostHog in AWS/GCP Mumbai, or mask PII before sending to PostHog EU.

### Gaps
- Chatwoot Cloud, Flagsmith Cloud and GrowthBook Cloud regions: not verified.
- The formbricks licence split and the Unleash SDK licences (believed MIT/Apache) were not verified.

## 5. Auth, sub-user permissions, audit, secrets, backups, multi-tenant

### Takeaway
For CA-firm sub-user rights, stay inside Postgres: a `memberships(firm_id, user_id, role)` table, a custom-access-token hook putting firm/role claims in the JWT, and RLS policies. point-source/supabase-tenant-rbac is a ready-made pattern (BSD-2). Add Cerbos or OpenFGA (Apache-2.0) only if per-client/per-document ACLs explode; Permify is AGPL. For backups on hosted Supabase, use its PITR add-on plus an off-site `pg_dump`. pgBackRest and WAL-G only matter if FinCom self-hosts Postgres. For secrets, Infisical (MIT core) or Supabase Vault.

### Cited Findings
| Repo | Stars | Last push | Licence |
|---|---|---|---|
| [point-source/supabase-tenant-rbac](https://github.com/point-source/supabase-tenant-rbac) | 474 | 2026-04-18 | BSD-2-Clause |
| [supabase-community/supabase-custom-claims](https://github.com/supabase-community/supabase-custom-claims) | 675 | 2026-05-12 | none declared |
| [supabase/supa_audit](https://github.com/supabase/supa_audit) | 669 | 2024-01-03 | Apache-2.0, **archived** |
| [pgaudit/pgaudit](https://github.com/pgaudit/pgaudit) | 1,747 | 2026-12-11 | PostgreSQL-style ("other") |
| [cerbos/cerbos](https://github.com/cerbos/cerbos) | 4,703 | 2026-12-31 | Apache-2.0 |
| [openfga/openfga](https://github.com/openfga/openfga) | 6,356 | 2026-12-30 | Apache-2.0 |
| [authzed/spicedb](https://github.com/authzed/spicedb) | 7,312 | 2026-12-31 | Apache-2.0 |
| [Permify/permify](https://github.com/Permify/permify) | 5,981 | 2026-12-26 | AGPL-3.0 |
| [apache/casbin](https://github.com/casbin/casbin) | 20,571 | 2027-01-01 | Apache-2.0 (Go library; fits Go agent) |
| [Infisical/infisical](https://github.com/Infisical/infisical) | 34,486 | 2026-12-24 | MIT except `ee/` |
| [pgbackrest/pgbackrest](https://github.com/pgbackrest/pgbackrest) | 4,575 | 2026-12-31 | MIT |
| [wal-g/wal-g](https://github.com/wal-g/wal-g) | 4,370 | 2026-12-30 | Apache-2.0 |
| [wasp-lang/open-saas](https://github.com/wasp-lang/open-saas) | 16,655 | 2026-12-26 | MIT (SaaS starter; reference only) |

- Infisical LICENSE: MIT outside `ee/` — [LICENSE](https://raw.githubusercontent.com/Infisical/infisical/main/LICENSE). pgBackRest: MIT text — [LICENSE](https://raw.githubusercontent.com/pgbackrest/pgbackrest/main/LICENSE). WAL-G: Apache-2.0 — [LICENSE](https://raw.githubusercontent.com/wal-g/wal-g/master/LICENSE.md)
- Sentry SaaS stores data only in the US (Iowa) or EU (Frankfurt); no India region — [Sentry docs](https://docs.sentry.io/organization/data-storage-location/). Self-hosted Sentry: [getsentry/self-hosted](https://github.com/getsentry/self-hosted), 9,671 stars, last push 2026-12-29, non-OSI licence ("other", FSL per Sentry, not verified this session)

### Inferences
- supa_audit is archived. An audit log is best done with a simple trigger writing `audit_log(firm_id, actor, table, op, old, new, at)`, or pgaudit for database-level logging. CA firms will value a visible per-firm activity log.
- Casbin (Go) can enforce the same role model inside the Windows agent if offline checks are needed.
- The Sentry residency gap matters for the owner's "Mumbai" constraint. Scrub PII in `beforeSend`, or self-host Sentry or GlitchTip in Mumbai (GlitchTip not checked this session).

### Gaps
- Supabase's PITR/backup behaviour and the Mumbai (ap-south-1) region were not re-verified this session.
- GlitchTip metadata and licence were not fetched.

## Licence summary (AGPL vs "publish FinCom's code")

### Takeaway
AGPL-3.0 §13 requires offering source **of the AGPL program itself, including your modifications**, to users who interact with a modified version over a network. It does not reach separate programs that only call it over HTTP/API. Running Lago, Flexprice, Unleash server, OpenStatus, Plausible, listmonk, Zammad, Permify or Docmost **unmodified, as separate containers**, therefore creates no obligation to publish FinCom's code. Three cases are risky: (a) modifying them and exposing the result to users (you must publish those modifications, not FinCom); (b) AGPL code bundled or linked into FinCom itself, such as Shepherd.js in the React bundle or a copied AGPL snippet; (c) SSPL (Inngest), whose service clause is broader.

### Cited Findings
- AGPL/dual repos found: Lago, Flexprice, Unleash, OpenStatus, Plausible, OpenPanel, Rybbit, OpenReplay (default), Permify, listmonk, Zammad, FreeScout, Docmost, Documenso, DocuSeal, Shepherd.js (AGPL or commercial) — see tables above and [Shepherd LICENSE](https://raw.githubusercontent.com/shipshapecode/shepherd/main/LICENSE.md)
- SSPL: Inngest — [LICENSE](https://raw.githubusercontent.com/inngest/inngest/main/LICENSE.md). Fair-source or non-OSI: Flipt v2, Cachet, Sentry self-hosted, Evolution API (attribution clause) — cited above
- Open-core with a commercial folder (core usable freely, do not enable EE code without a licence): PostHog, Chatwoot, GrowthBook, Novu, Infisical — cited above

### Inferences
- Rule for the owner: permissive (MIT/Apache/BSD/PostgreSQL) can be used anywhere. AGPL is allowed only as an unmodified, separately deployed service reached by API. Never put AGPL/SSPL code in FinCom's web, mobile or Go-agent binaries.

### Gaps
- This is not legal advice. The exact AGPL/SSPL boundary should be confirmed with counsel, especially for modified Lago or Flexprice.
