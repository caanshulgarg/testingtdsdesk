VERDICT: WEAKENED

Review of d95deb843 (tests/run_hang_link_gstin.js only), run on that tree.

## Timings: unmodified app, new test (5 runs)
- Later read (timed): 24, 33, 27, 26, 27 ms. Limit 200 ms.
- First read (not timed): 114-184 ms.
- Code before: 947-2079 ms on a later read, 1267-1654 ms on the first.
- Check 1 (links match, none asked again): ok every run.

## Mutations (each reverted; app tree clean after)
| Mutation | New test | Old test |
|---|---|---|
| A. rebuild ctx and byG for every company | FAIL, 1640 ms | fails |
| B. rebuild ctx for every company | FAIL, 933 ms | fails |
| C. rebuild byG for every company | FAIL, 491 ms | fails |
| E. gstinMatch(c) without byG (filter path) | FAIL, 406 ms | fails |
| D. no TN_KEPT cache (`tnKept` always recomputes) | **ok, 130-164 ms (5 runs)** | **FAIL, 626-689 ms (3 runs)** |

## The concern
The per-company rebuild that d9bce366d fixed is still caught, with lots of headroom (about 25 ms against 200).

TN_KEPT is part of the same next-fix-hang fix, according to its comment in server/_shared/tallyname.js. The new check no longer catches its removal locally. The only signal left is a later read about 6x slower (25 ms to 160 ms), which still sits under the 200 ms limit. On a slower CI runner it might fail, but that is luck, not a guarantee.

Two causes:
1. The 200 ms limit stayed the same while the timed read got about 5x cheaper.
2. The cold first read, where a missing cache hurts most, is no longer bounded.

## Suggested fix (not applied)
Either of these restores coverage without the CI flake:
- Tighten the later-read limit to about 80-100 ms (3-4x the 25 ms baseline).
- Keep a loose bound on the first read, for example 500 ms (CI saw 207-224 ms; mutation D gives about 630 ms).
