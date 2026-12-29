VERDICT: NOT WEAKENED

Review of 99ff4257b (on d95deb843), tests/run_hang_link_gstin.js, against c51cbadf5's version ("old": best of 3 fresh first reads <= 200 ms).

## Timings, unmutated (5 runs, this sandbox): all passed
- later read: 25, 27, 25, 20, 25 ms (limit 100)
- first read: 104, 110, 117, 94, 117 ms (limit 500)
- Headroom about 4x on both. Scaled to CI's ~2x (old first read 207-224 there), it would be about 50 / 240 ms: not flaky.

## Mutations (3 runs each, new test and old test; app reverted after each, `git status` clean)
| mutation | new: later / first (limits 100 / 500) | old (limit 200) |
|---|---|---|
| A: ctx and byG both rebuilt per company | FAIL 1401-1505 / 1615-1945 | FAIL 1515-1712 |
| A1: ctx alone rebuilt per company | FAIL 826-886 / 1085-1435 | FAIL 1066-1095 |
| A2: byG alone rebuilt per company | FAIL 436-560 / 552-699 | FAIL 644-808 |
| D: TN_KEPT off (`let k = undefined`) | FAIL 161-175 / 580-807 | FAIL 546-634 |

Every mutation fails in 3 of 3 runs, in both tests. Check 1 (same links, none asked again at later reads) still passed under all of them, as it should: they change speed, not results.

## Concerns
- D is the one with a thin margin. The later read is 1.6x over its limit and the first read 1.2-1.6x, while the old test was about 3x over. On a machine 1.6x faster than this sandbox, D could pass both checks. CI runners are slower than this sandbox, so D is caught there. A later-read limit of about 60 ms would widen the margin and still leave about 2x headroom on CI.
- All of these checks are wall-clock. None counts calls (for example, how often tallyLinkCtx runs or how many TN_KEPT entries exist), and a count would be independent of the machine. That would be an optional hardening.
