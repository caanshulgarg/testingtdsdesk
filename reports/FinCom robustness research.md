# What would make FinCom sturdier, checked against what it already has

*1 January 2027. This report comes from a web search in which three separate reviewers checked each claim. Only checked claims are used. It was then compared with FinCom's own code on staging-next and the staging database.*

## The short answer

FinCom already has more of the "world-class" basics than expected. The Tally bridge restarts itself when it crashes, and its updates are signed. The real gap is **backups**. Staging keeps one backup a day. Point-in-time recovery (restoring to any moment, described below) is off. No copy of uploaded files (bank statements, bills) is kept anywhere except Supabase. One bad update could lose up to a day of CA work, and a deleted file could be gone for good.

## Do next, in order

| # | What | What FinCom has today | What it improves | Cost | Effort |
|---|---|---|---|---|---|
| 1 | **Point-in-time recovery (PITR)** on the live database | Staging: a daily backup only, PITR off (checked). The live site was not checked. | Worst case you lose about **2 minutes** of work instead of up to 24 hours, and you can restore to the exact second before a bad change. | About ₹9k/month (7 days) to ₹36k/month (28 days), plus GST | A switch in the Supabase dashboard; your decision, because it adds to the bill |
| 2 | **Our own copy of the database**, kept in India (scheduled dump to an Indian store such as AWS Mumbai) | None found | A copy outside Supabase. With PITR on, Supabase stops offering the downloadable backup, so we would need our own. | A few hundred to a few thousand ₹/month | 1–2 days, plus a restore test every quarter |
| 3 | **Backup of uploaded files** (statements, bills, attachments) | None found. Supabase database backups **never** include stored files. | A deleted or damaged file can be brought back | Low (storage only) | 1 day |
| 4 | **Test the database rules on every change** (pgTAP tests for the access rules and GST/TDS functions, in GitHub before merge; Supabase preview branches) | Many tests run against throwaway databases, but no test suite runs inside the database itself | Catches a broken access rule or tax function before it reaches staging | Free (CI minutes) | 2–5 days |
| 5 | **Find slow queries** (Supabase index_advisor; `supabase inspect db index-stats`) | Not turned on | Faster screens on big clients; shows which indexes are missing or unused | Free | A few hours |
| 6 | **A read-only copy of the database** for reports, dashboards and ML (needs PITR first) | One database does everything | Heavy reports no longer slow down posting | About the cost of the current server size (not verified) | Low, once PITR is on |
| 7 | **Contract tests** between the app, the cloud and the bridge (Pact, MIT licence) | Each piece is tested on its own | Catches "the app expects X, the bridge sends Y" before release. Tests on real Tally are still needed. | Free | 1–2 weeks |
| 8 | **Cloudflare in front of the web app** (it has servers in Mumbai, Delhi, Chennai, Bengaluru and other Indian cities) | Not checked in this research | Faster page loads across India, plus a firewall layer. Never cache client data at the edge. | Free to about ₹2k/month (not verified) | 1 day |

## Already done in FinCom (the research recommended these, and we have them)

- **The bridge restarts itself when it crashes or stops with an error** (Windows service recovery: restarts after 5, 10 and 30 seconds; `bridge-go/win_service.go:749-750`).
- **Bridge updates are signed.** An update list without a valid signature is refused, and the new program must match its checksum (`bridge-go/update.go`). Windows code signing is ready to switch on once we have a certificate. The research rated the simple Go updater library as unsafe, because it has no signature check. We don't use it.
- **GST filing through a licensed GSP.** FinCom already files through a GST API (see the "best in class" report). ClearTax's GSP API is one licensed route. Prices are not public.

## Not covered (researched, but no claim passed the three-reviewer check)

- DPDP Act rules and CERT-In's 6-hour incident reporting
- The cost of ISO 27001 or SOC 2 in India
- Penetration testing
- Status pages and uptime monitoring (a status page design is already with you)
- Feature switches and gradual rollouts
- WhatsApp Business providers and Account Aggregator
- Code-signing certificate prices for Indian companies

Treat these as **not yet researched**, not as "all fine". The DPDP and CERT-In items matter legally, and I'd suggest a short, focused follow-up.

## Open questions

- Do Supabase's PITR files and backups for a Mumbai project stay physically in India? Supabase's pages don't say. We need this for DPDP.
- Is the **live** database on PITR already? Only staging was checked.

## Sources

- Supabase backups and PITR: https://supabase.com/docs/guides/platform/backups
- Logical backups stop with PITR: https://supabase.com/docs/guides/troubleshooting/download-logical-backups
- Read replicas: https://supabase.com/docs/guides/database/replication/read-replicas/getting-started
- Branching: https://supabase.com/docs/guides/deployment/branching/overview
- Testing in CI: https://supabase.com/docs/guides/deployment/ci/testing
- index_advisor: https://supabase.com/docs/guides/database/extensions/index_advisor
- Pact FAQ: https://docs.pact.io/faq
- Go Windows service recovery: https://go.googlesource.com/sys/+/master/windows/svc/mgr/recovery.go
- go-autoupdater: https://pkg.go.dev/github.com/blitzh/go-autoupdater
- ClearTax GSP API: https://docs.cleartax.in/cleartax-docs/gst-gsp-api/introduction-to-gst-gsp-api
- Cloudflare in India: https://blog.cloudflare.com/cloudflare-launches-in-india-with-data-centers-in-mumbai-chennai-and-new-delhi/
