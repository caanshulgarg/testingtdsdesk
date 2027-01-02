# Tally stabilisation: what open-source projects do (GitHub research, 2 Jan 2027)

We take IDEAS only and copy no code. Licences are listed per project. The "New req?" column says whether a technique
needs a new kind of request sent to Tally, which needs the owner's OK.

## Projects reviewed

| Repo | Licence | Stars / last commit | Value |
|---|---|---|---|
| [ComplyEaze/bridge](https://github.com/ComplyEaze/bridge) (Rust/Tauri) | Apache-2.0 | 40 / 2027-01-01 | **Highest.** Measured live-Tally lab notes and a hardened transport |
| [madrecha/open-tally-mcp](https://github.com/madrecha/open-tally-mcp) (TS) | **AGPL-3.0**: ideas only | 6 / 2027-01-01 | Measured cost/freeze notes, busy-probe transport |
| [jshubham1/opentally-bridge](https://github.com/jshubham1/opentally-bridge) (Go) | MIT | 0 / 2026-12-31 | Go connector; same gate ideas as ComplyEaze, plus boot grace and tcp4 |
| [dhananjay1405/tally-database-loader](https://github.com/dhananjay1405/tally-database-loader) (TS) | MIT | 170 / 2026-12-21 | Most-used loader; batchsize, AlterID incremental, stream-to-file |
| [Accounting-Companion/TallyConnector](https://github.com/Accounting-Companion/TallyConnector) (.NET) | **no licence file** (all rights reserved): ideas only | 97 / 2026-08-26 | UTF-16, &#4; cleaning, pagination, LastAlterIds |
| [khataos/khataos](https://github.com/khataos/khataos) (Rust) | **AGPL-3.0** | 15 / 2026-12-21 | UTF-16 BOM/no-BOM decode, &#4; sanitise only |
| [OneBook-ERP/tallybridge-connector](https://github.com/OneBook-ERP/tallybridge-connector) (Go) | no licence | 0 / 2026-12-11 | Plain timeouts (120 s), retryable flag on jobs; little new |
| [taxor-ai/tally-mcp](https://github.com/taxor-ai/tally-mcp) (Go) | no licence | 6 / 2026-04 | 30 s http.Client timeout only |
| ODBC repos (ramajayam-CA/Tally-Connector, Zombiesen/PyTallyODBCtoSQL **GPL-2.0**, etc.) | mixed | small | Nothing about stability; ODBC not pursued |

Web search (help.tallysolutions.com) gave only setup basics: enable the HTTP server (port 9000), a company must be
loaded, and a port clash means picking another port. It gave nothing on hangs.

## Core facts several projects measured independently

1. **Tally serves one request at a time.** A long request blocks every other caller, `GET /status` included.
   ([ComplyEaze protocol ref §1](https://github.com/ComplyEaze/bridge/blob/HEAD/docs/tally/TALLY_PROTOCOL_REFERENCE_ENVIRONMENT_AND_REQUESTS.md))
2. **A client timeout does NOT cancel Tally's work.** An abandoned 600 s read kept the gateway blocked for another 523 s.
   A 1 s give-up on a 4 s request: Tally computed to the end. ([ComplyEaze guide §5.2](https://github.com/ComplyEaze/bridge/blob/HEAD/docs/tally/IMPLEMENTATION_GUIDE.md), [open-tally-mcp tally-notes](https://github.com/madrecha/open-tally-mcp/blob/HEAD/docs/tally-notes.md))
3. **The gateway goes unresponsive for two different reasons**, which look the same from the network:
   (a) a long request still running, which recovers by itself; (b) **a modal dialog on the Tally screen**, which never
   recovers until a human clicks OK. Known dialog triggers:
   - a bad TDL formula ("Cannot understand. Bad formula!", e.g. an unescaped `"` in a filter string);
   - an unknown object/collection type name;
   - some company-level imports;
   - `$$` functions with spaced identifiers or self-reference, which can kill the process;
   - `<TYPE>Object</TYPE>` voucher export, and an empty `ACTION="Delete"` ledger, which stopped Tally.
4. **Cost is bounded by the period (SVFROMDATE/SVTODATE), not by filters.** Tally computes fetched fields for
   everything in the loaded period, then filters. Measurements:
   - one month by filter inside all years: 12 s; the same month as the period: 0.1 s;
   - a non-date filter on a 101K-voucher book: ~22 s even with 0 matches.
5. **Tally memory grows to ~4× the largest reply and is kept.** Big replies (a 24-month read gave 75 MB; Tally streamed
   282 MB without complaint) are what freeze it. The loader README says to keep batches ≤5000 vouchers and never above
   10000, "export might get stuck indefinitely". ([loader README](https://github.com/dhananjay1405/tally-database-loader/blob/HEAD/README.md), [release-history](https://github.com/dhananjay1405/tally-database-loader/blob/HEAD/docs/release-history.md))
6. **Tally degrades over long uptime.** The same request was fast and then exceeded the deadline later in one run.
   The loader documents Tally returning stale data after days of running, so it needs a restart by a HUMAN.
7. **Encoding.** The request charset controls the response charset. A UTF-8/ASCII request gets `?` in place of
   Devanagari etc.; a UTF-16LE (BOM) body with `Content-Type: text/xml; charset=utf-16` gets exact text back at 2× the
   bytes. A UTF-16 body without the charset header gives "Unknown Request". Responses contain `&#4;`, which is illegal
   XML, so strict parsers fail. ([ComplyEaze protocol ref §1.1–1.2](https://github.com/ComplyEaze/bridge/blob/HEAD/docs/tally/TALLY_PROTOCOL_REFERENCE_ENVIRONMENT_AND_REQUESTS.md))
8. **STATUS=1 comes at the START of the reply.** A truncated read looks successful: 78,320 of 101,287 rows came back
   with no error.
9. **The company-level ALTVCHID/ALTMSTID probe is cheap (ms); filtered scans are not.** Always gate on it. The probe
   misses deletions.

## Techniques, ranked by value for bridge-go

Our bridge today (checked in `bridge-go/tally.go`):
- already has: one request in flight per port, `DisableKeepAlives`, `Proxy: nil`, `127.0.0.1`, exponential cooldown
  after a timeout (10→120 s), a busy state, and GentleMs;
- sends **`charset=utf-8`**;
- reads the body with **unbounded `io.ReadAll`**;
- has a default timeout of **120 s**.

| # | Technique | Source | New req? | Our status |
|---|---|---|---|---|
| 1 | **Drain probe after a timeout.** Once a request is cut, do not send the next real request when the cooldown ends. First send a tiny probe; post only after it answers quickly (ComplyEaze: `GET /status` with a 5 s deadline, 3 quick answers in a row, 2 s apart; debt auto-clears after 600 s; recorded across processes). open-tally-mcp: after a timeout, nothing but a tiny `Company NAME` collection read until it answers, then a 10 s cooldown if it fails. | [drain.rs](https://github.com/ComplyEaze/bridge/blob/HEAD/src-tauri/crates/bridge-tally-transport/src/drain.rs), [wire_gate.rs](https://github.com/ComplyEaze/bridge/blob/HEAD/src-tauri/crates/bridge-tally-transport/src/wire_gate.rs), [transport.ts (AGPL)](https://github.com/madrecha/open-tally-mcp/blob/HEAD/packages/tally/src/transport.ts) | `GET /status` is a new request (no XML), so it needs owner OK. Reusing our existing smallest request (company list / ALTVCHID probe) as the probe is NOT new. | Gap: our cooldown expiry sends the real request straight away |
| 2 | **Never auto-retry a timed-out request, or one whose response head had arrived.** Retry only on connection refused or 5xx for small reads (3 tries, 250 ms→2 s, 20 % jitter). Heavy reads and writes get a single attempt. | [runtime_control.rs](https://github.com/ComplyEaze/bridge/blob/HEAD/src-tauri/src/tally/runtime_control.rs) (`retryable()` excludes RequestTimeout and ResponseBodyFailed), [opentally client.go](https://github.com/jshubham1/opentally-bridge/blob/HEAD/internal/tally/client.go) | No | Check the callers: no retry loop around timeouts |
| 3 | **Size every request by time, from the period.** Bound by SVFROMDATE/SVTODATE, not filters. Start with one month, then size the next piece from the last piece's elapsed time to aim at ~2 s (max 12 months, 200 ms gap). Stop with a "partial, covers X..Y" result at the deadline. | [open-tally-mcp tally-notes "How the package keeps requests small"](https://github.com/madrecha/open-tally-mcp/blob/HEAD/docs/tally-notes.md), [ComplyEaze guide §2.5](https://github.com/ComplyEaze/bridge/blob/HEAD/docs/tally/IMPLEMENTATION_GUIDE.md) | No, if our existing requests already take the date variables; only the date values change | Matches our ≤2 s target; adaptive sizing likely new |
| 4 | **Send UTF-16LE + BOM with `charset=utf-16`.** Decode UTF-16LE with or without BOM, UTF-16BE and UTF-8. Fixes `?` in Indian-language names. 2× bytes. | ComplyEaze I13, [loader tally.mts](https://github.com/dhananjay1405/tally-database-loader/blob/HEAD/src/tally.mts), TallyConnector BaseTallyService.cs | Same requests, different encoding; test on a live Tally before shipping | Gap: we send utf-8 (decode side already handles UTF-16) |
| 5 | **Cap response bytes** (ComplyEaze 32 MiB, status 1 MiB). Reject non-identity Content-Encoding and redirects. Stream to disk or parse incrementally for big reads (the loader pipes the response to a file). | [transport lib.rs](https://github.com/ComplyEaze/bridge/blob/HEAD/src-tauri/crates/bridge-tally-transport/src/lib.rs), loader `saveTallyXMLResponse` | No | Gap: `io.ReadAll` unbounded |
| 6 | **Tolerant `&#4;` / control-char repair** before XML parse (strip `&#4;` and references to chars 0x00–0x1F other than tab/CR/LF). | ComplyEaze guide §6.1, TallyConnector `CleanResponseXML`, khataos text.rs | No | Check: our decoder ignores the charset; verify &#4; handling |
| 7 | **Detect a blocked gateway and escalate to a human.** Show a distinct state: "Tally not responding — check for a message box on the Tally window". Do NOT UI-automate dismissing dialogs and do NOT kill tally.exe (unsaved work). After N slow segments in a row, stop with Partial and show "Tally may need a restart". | ComplyEaze guide §5.1, §5.4, §2.5a; open-tally-mcp timeout message | No | Partly there (busy state); add the wording and trend-based stop |
| 8 | **Request-shape hazard guard.** Refuse known crash shapes before sending: `<TYPE>Object</TYPE>`, empty `ACTION="Delete"`, `$$` with spaced identifiers, self-referencing collections, per-row `<COMPUTE>` constants. Build every formula string with escaping (`$$StrByCharCode:34` for quotes). Object/collection names come from a fixed set, never from input. | [open-tally-mcp `crashesTally()` (AGPL)](https://github.com/madrecha/open-tally-mcp/blob/HEAD/packages/tally/src/transport.ts), ComplyEaze `scripts/check-tally-request-builder-hazards.mjs` + guide §5.3 | No (it is a filter on what we send) | Cheap insurance; a lint/test over our fixed XML templates |
| 9 | **Cheap change probe, then narrow reads.** Company ALTVCHID/ALTMSTID → skip when unchanged. Never issue an `$AlterID > n` filter without a narrow date window (31.5 s → 0.7 s). Paired extent: read ALTVCHID before and after a multi-piece read; if it changed, discard and retry later. | ComplyEaze guide §2.4b, §4.1; [opentally syncer.go](https://github.com/jshubham1/opentally-bridge/blob/HEAD/internal/syncer/syncer.go) `ErrExtentChanged`; loader `updateLastAlterId` | No (reuses the probe) | We have counters; paired extent and date-narrowed AlterID are ideas |
| 10 | **Inter-request spacing ~500 ms** (the accountant's UI gets a breather) plus a circuit breaker: 3 transport failures → open 10 s → half-open with a single tiny probe. | [runtime_control.rs](https://github.com/ComplyEaze/bridge/blob/HEAD/src-tauri/src/tally/runtime_control.rs), [opentally gate.go](https://github.com/jshubham1/opentally-bridge/blob/HEAD/internal/tally/gate.go) | No | We have GentleMs + cooldown; the half-open single probe is the gap (see #1) |
| 11 | **Boot grace.** When Tally goes from offline to online, wait ~15 s before the first XML request so Tally finishes starting and loading companies. | [opentally main.go `probeOrCacheInstance`](https://github.com/jshubham1/opentally-bridge/blob/HEAD/cmd/opentally-bridge/main.go), config `BootGraceSeconds=15` | No | Probably a gap; cheap to add |
| 12 | **Company checks.** An empty reply to the ALTVCHID probe means the target company is closed, so stop. Verify the company from the GUID in the response, not the name in the request (a mistyped name reads as an empty company). Backup/restore copies share a GUID across ports, so the instance key = host:port + GUID. | loader `updateLastAlterId`, ComplyEaze I2/I3 + trap index | No if GUID is already fetched, else a new field | Check |
| 13 | **Transport hygiene.** No proxy, no keep-alive, dial tcp4/127.0.0.1 (avoids the ~2 s Windows ::1 fallback, which matters for a ≤2 s budget), no redirects, separate short timeouts per class (ping 3 s / light 15 s / heavy 180 s in opentally; ComplyEaze 20 s hard for everything). | opentally client.go, ComplyEaze lib.rs | No | Mostly done; our 120 s default is long (I7: "never issue a request you cannot afford to wait out") |
| 14 | **Port-collision check.** Something answered on 9000 but the reply does not start with `<` or is not Tally XML → say "wrong port", not "Tally busy". | open-tally-mcp `wrong_port`, opentally diagnostics.go | No | Small |
| 15 | **Power resume.** On `WM_POWERBROADCAST` resume, re-probe quietly instead of treating the gap as a failure. | opentally tray (README) | No | Idea only |

## Things NOT to copy / conflicts with our constraints
- opentally-bridge reads `tally.ini` for the data path (backups) — fine for reading, but we never edit it; not needed.
- UI automation to close Tally dialogs, or killing/restarting tally.exe — all sources that considered it rejected it.
- TallyPrime `/NOGUI` etc. command-line flags — untested, and it changes how the customer runs Tally; out of scope.
- ComplyEaze's date-boundary rule (Education mode accepts only day 1/2/31 in SVFROMDATE/SVTODATE, silently widens/collapses
  otherwise) — not a stability item but a correctness trap worth a test if we ever run against Education mode.

## Measurement numbers worth keeping
- /status at rest 3–5 ms median (46 ms max); while Tally is busy it waits behind the work (9–11 s measured).
- Curated FETCH ~3.6 KB/voucher vs wildcard ~21.5 KB/voucher (6×). A collection export is up to 7× bigger than a custom report for the same fields.
- Period 1/3/6/12/24 months: 0.1/1/1.6/4/11 s (one PC, one book).
