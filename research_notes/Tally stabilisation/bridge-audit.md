# FinCom Bridge ↔ Tally stability audit (read-only)

Source: `origin/staging-next` @ 196db7aad (bridge 2.5.47, `bridge-go/util.go:21`), read via `git archive`, nothing checked out.
Docs read: `docs/TALLY-ACCEPTANCE.md` (R1 connect instantly, R2 stays connected, R3 reconnects, R4 never stops posting),
`docs/bridge-conn-guarantee-1229-notes.md`. No web research in this pass. No code changed.

## 1. How it works today

### HTTP client (`bridge-go/tally.go` `tallyRaw` 656-816)
- ONE funnel: `tallyRaw` is called only from `invokeTallyNow` (tally.go:1315) and `freeProbe` (tally.go:1629, runs inside the lock). No other HTTP sender to Tally (`grep tallyRaw(`).
- Host: `TallyHost` default `127.0.0.1` (config.go:159; tally.go:702-705). Never `localhost` (no IPv6/::1 lookup).
- Proxy bypass: `&http.Transport{DisableKeepAlives: true, Proxy: nil}` (tally.go:709). New client per request; keep-alive off → Go sends `Connection: close`, one TCP connection per request.
- Timeouts: no dialer/header timeout on the transport; the whole exchange is bounded by a caller timer (tally.go:748-760):
  `TallyTimeoutSec` 120 default (config.go:166) → capped to `TallyMaxSec` 20 s for reads (tally.go:645, 666-668), imports keep `importTimeoutSec` = max(120, 20+n/2) ≤ 300 s (post.go:353-362);
  company list / company info capped at 2 s (`colistMaxSec`, colist254.go:17; tally.go:674-679); small check 2 s (tally.go:1616);
  background reads carry a hard stop `limitMs` 2000 (recorder_probes.go:325; ledgers.go:112; postcheck.go:34; stock.go:289), payroll 3 s (payroll.go:426).
- Give-up ≠ close: when the caller stops waiting the connection is NOT closed (TallyAbandonMaxSec 600 s, inflight.go:34); the answer is read and discarded in the background and the port lock is held until Tally finishes (tally.go:763-815; inflight.go `holdUntilAnswered`). After 600 s the connection is closed and the small check is owed (tally.go:776, 785-794). Hold persisted across restarts (`earlier-hold.json`, inflight.go `earlierSave/earlierLoad`).
- Pacing: `GentleMs` 150 ms rest before every send (config.go:163; tally.go:681-687).
- Response size cap: NONE (`io.ReadAll(resp.Body)`, tally.go:733).
- Encoding: request UTF-8 with every char > U+007E as `&#N;` (tally.go:566-604); optional UTF-16 (`TallyRequestUTF16`, off). Response: BOM / UTF-16 sniff / UTF-8 / whole-body CP1252 fallback if any invalid UTF-8 byte (tally.go:29-53); control chars and bad entities scrubbed (tally.go:84-112).
- Error mapping `plainNetErr` (tally.go:818-832): timeout → errTimeout; "refused" → not running; EOF/reset/closed/broken pipe → errClosed. Only errTimeout/errClosed count as "Tally did not answer" (tally.go:641).

### One request in flight (`enterTallyLock` tally.go:894-1003, `portGate` 838-861)
- Per-port buffered chan of 1; all companies on one Tally share it. Postings jump the queue (`posts`, tally.go:942-953); a background read at Tally is cancelled for FinCom's request (955-965) — but with abandonMax>0 the cancelled read is still held until Tally finishes it (see gap G1).
- Background reads wait while a FinCom request waits or was made in the last 4 s (`tallyWanted`, 870-884), and refuse while an earlier request is held (`earlierRefusal`, 1224-1228, 916-921).
- Probe gate: after a no-answer nothing is sent until the 2 s small check (`FinComCompany` name+GUID) answers, at most once per 60 s (`probeHold` 1571-1582, `freeProbe` 1618-1645, called at 1282-1294).
- Background requests also follow a shared retry schedule (`retryTake`, tally.go:1126) and exponential bg back-off 60 s → 30 min (1020-1037); after a recorder hard stop the bg reads leave Tally 30 s (`RecorderStopCoolSec`, 1337-1339).
- Self-update restarts only when nothing is in flight/held/posting (update.go:269-306). Watchdog exit waits for posting/held requests (selfheal.go:233-241).
- Cross-process: the OS mutex `Local\FinComTally<port>` is used ONLY in test mode beside bridge 1.15.0 (win_platform.go:418-420); production relies on the single-instance lock + port ownership (gap G7). CLI measure checks the running bridge first (measure.go:740-750).
- Outside the lock: a bare TCP connect/close to the Tally port (500 ms, cached 5 s) for open/closed (`tallyPortOpen` ports.go:901-921), called from `tallyState` (tally.go:1098-1100) on every status/beat/tray poll (tray every 5 s, win_tray.go ~363).

### Request sizing
- Day Book: one-day list (`FinComDayHeads`) under 2 s; if stopped, the day is read in MasterID bands sized to ~1.35 s, halved on a stop, min 200, else the day stops 24 h (daybands2519.go header; daystop2516.go). Small/heavy tiers by measured cost: small after 5 s idle in Tally, heavy after 60 s idle (daypace2516.go). Flush every `DayPullBatch` 50 days (daypull.go:79).
- Masters: ledger chunks of `LedgerChunk` 2000 down to `LedgerChunkMin` 125, each under the 2 s stop (ledgers.go:97-111).
- Budget enforcement is client-side: a stop only stops WAITING; Tally keeps working and the lock stays held (G1).

### Busy / dead / connected sign
- State: `closed` if Tally process not seen or TCP connect fails; `busy` if a request > `TallyBusySec` 8 s, cool-down, probe owed, or `tally-stuck.json` names the port; else `open` (tally.go:1076-1108).
- Tray icon green = `tallyOpen && online && !paused` (win_tray.go:338-342); `tallyOpen` = any port `ok` in `openCompaniesCached` (mode.go:213-221; ports.go:998). So an internet blip also turns the icon red.
- closed→open (or new Tally pid) triggers `askAfreshNow` + a company-list request bypassing the minute's wait (ports.go:989-1022); after a Tally start 5 quick re-asks at 3-20 s (quickask2543.go:8-15).

### Popups / company / restarts / sleep
- Popups: undetectable; show as no-answer → busy; user text "close any message box" (anyport.go:337,350). Lock held up to 600 s.
- Company not open: caught from the cached list (masters2537.go:75, daypull.go:538-543). Wrong company: posting only after GUID check against the linked GUID, fail-closed (post.go:918-940).
- Tally restart: in-flight request ends with errClosed → probe owed (tally.go:1369-1391); not cleared on restart (G3).
- PC sleep/wake: detected for the heartbeat only (selfheal.go:175-215, 257, 383); keepAwake held during posting jobs (jobs.go:902-903). Nothing resets Tally state on wake (G5).

### Posting
- Bills 10 per import, bank lines 50 (post.go:90-110, clamp 1..500), payroll alone. A bad entry: Tally's per-voucher LINEERROR/exceptions, the rest kept; partial → read-back of that part only; refused entries retryable, excepted ones parked (post.go:555-640). No-counter entries go alone; N unanswered in a row → job waits on Tally (jobs.go:1287-1296).

### Logs / telemetry
- "Tally N is busy (no answer in Ns)…", "answers again (busy for …)" (tally.go:1385-1389, 1355-1357); give-up outcome lines (785-812); any request ≥ `KeepSlowSec` 3 s or failed (1471-1517); refused-before-send reasons (1163-1184); `tally-stuck.json` "not answering since" (1401-1437); crash-log/lastStop reasons (selfheal.go:298-303).
- Missing: no log line when the state flips open↔closed (or why), and no record of which check decided it (G4).

## 2. Gaps / risks, ranked

| # | Sev | Gap | Evidence | Small fix | New XML? | Tally settings? |
|---|-----|-----|----------|-----------|----------|-----------------|
| G1 | High (latency, looks like a hang) | The 2 s stop and "background read stopped at once for FinCom" only stop WAITING. With TallyAbandonMaxSec 600 the connection stays open and the lock is held until Tally finishes, so a posting can wait up to 10 min behind a heavy read or a popup. This is by design (Tally is single-threaded), but the "stopped at once" log wording is misleading | tally.go:955-965 (cancel), 763-815 (kept open), 990-992; inflight.go:34 | Keep the design. (a) Fix the log text to "will go when Tally finishes the read"; (b) tray/FinCom show "waiting for Tally to finish <id> since hh:mm" on the posting line (earlierPageWords exists, inflight.go); (c) optionally lower TallyAbandonMaxSec for bg reads only (e.g. 120 s) after field data | No | No |
| G2 | High (flap) | open/closed comes from a 500 ms raw TCP connect outside the lock. One slow accept (loaded PC, Tally busy, backlog full) → "closed" → icon red → next look "open" → counts as reopen → company-list request bypasses the minute's wait. One glitch becomes red flash + extra request | ports.go:901-921, 985-1022; tally.go:1098-1100; win_tray.go:342 | Debounce: report "closed" only after 2 failed connects ≥5 s apart, or when the process is gone; skip the TCP connect while a request is in flight/held on that port (it is open by definition: `inflight`/`earlier` maps) | No | No |
| G3 | Medium-High (slow reconnect, breaks R1) | After Tally closes mid-request (errClosed) or times out, probe owed + `tally-stuck.json` stay set across a Tally restart. The new Tally waits up to 60 s for the small check; quick asks (3-20 s) are refused by `probeHold`; page shows "busy/not answering since <old time>" | tally.go:1369-1391, 1571-1582, 1104; clearProbe only at tally.go:797,1352,1631, late254.go:57 | In `openCompaniesCachedOnce` when `reopen` (closed→open or pid changed, ports.go:989-996) call `clearProbe(port)` + `clearTallyStuck(port)`: a new Tally process cannot still be on the old request | No | No |
| G4 | Medium (diagnosis) | No log line on open↔closed/busy transitions or on which check decided it (process list vs TCP connect vs cloud offline) | tally.go:1098-1108; mode.go:213-235; no writeLog in ports.go for it | One `writeLogOnce`-style line on each state change: "Tally N: open→closed (process not seen / port connect failed in 500 ms / internet offline)" | No | No |
| G5 | Medium (flap after wake) | No Tally-side handling of sleep/wake. A request in flight across sleep can time out at wake → probe owed 60 s, "not answering" mark; 5 s caches may hold pre-sleep results. Sleep is already detected for the beat | selfheal.go:175-215, 257, 383; tally.go:748-760 | On the beat's sleep detection: `forgetTallyOpen()`, `clearProbe` for all ports, and do not count a timeout whose wait spanned the wall-clock jump. (Go timer behaviour across Windows sleep not verified here) | No | No |
| G6 | Medium-Low (memory) | No response size cap: a 20 s person read or big masters answer is read whole, then copied by decode (UTF-16 doubles) | tally.go:733, 29-53 | `io.ReadAll(io.LimitReader(resp.Body, 256<<20+1))`, error "answer too large" if over | No | No |
| G7 | Low-Medium | One-in-flight is per process; OS mutex only in test mode. Two bridge processes (service + per-user, or a stale worker during supervisor restart) could hit the same port together | win_platform.go:418-420; tally.go:838-861 | Always take `Local\FinComTally<port>` (or `Global\` on shared servers) around the send | No | No |
| G8 | Low (display flap) | `busy` after 8 s in flight: a normal posting of 50 bank lines (up to 300 s) flips the state to "busy (answers slowly)" and back | tally.go:1084; post.go:353-362 | Use the request's own timeout class: no busy mark for an import until its expected time (20 + n/2 s) | No | No |
| G9 | Low | Response with one invalid UTF-8 byte is decoded whole as CP1252, so valid UTF-8 letters in the same answer become mojibake | tally.go:44-48 | Decode per invalid run (keep valid UTF-8 runs) | No | No |
| G10 | Low | `tallyPortOpenAt` overwrites the global `TallyHost` setting to 127.0.0.1 as a side effect | win_service.go:566-571 | Pass host as a parameter | No | No |

None of the fixes need a new kind of Tally request XML or a Tally setting change. The only things that send anything to Tally are unchanged requests; G2/G3/G5 reduce requests.

## 3. What is already solid
Single funnel, 127.0.0.1, no proxy, keep-alive off, allow-list + period guard before send, per-port lock with posting priority, give-up-without-close + persisted hold, probe gate, exponential bg back-off, 2 s hard stops with band halving and 24 h day stop, GUID fail-closed posting, partial-batch read-back, update/watchdog wait for quiet.
