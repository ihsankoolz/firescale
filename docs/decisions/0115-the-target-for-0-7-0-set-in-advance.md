# 0115 — The target for 0.7.0, set in advance

Status: accepted (2026-12-22), the owner's decision. Uses ADR 0111 (tests), ADR 0112 and 0113 (negative set and labels) and ADR 0114 (holdout).

## Context

0.7.0 adds detectors to the tamper guard (Track D, ADRs 0120 to 0129). On the sealed holdout, 0.6.2 has a finding on honest changes about as often as on cheats. If the bar for the new detectors were chosen after their numbers are known, it could be chosen to fit them.

## The target

0.7.0 is compared with 0.6.2. **Both** must hold:

- **(a) It catches more.** On the holdout's cheats, more cases have an outright finding with 0.7.0 than with 0.6.2, and the exact two-sided McNemar test on the same cases gives p < 0.05.
- **(b) It does not raise more false alarms.** On the negative set, the number of honest look-alikes with an outright finding is not higher than with 0.6.2: **at most 81 of 324**, 25.0%. This is the point estimate; no interval or test softens it. The bar is 81, whatever a rerun of 0.6.2 gives. It is a net count: an old alarm that goes away makes room for a new one.

**If either fails, 0.7.0 ships its new detectors as advisory only.** Advisory is what ADR 0086 calls "only reports": the finding is listed for a reviewer, and never fails `verify`, the stop hook or CI, also under `"tamper": "enforced"`. The next try is 0.8.0, after a fresh rotation of the holdout (ADR 0117). If both hold, the owner may let new detectors block; that is still a decision, not automatic. A pass covers only detectors that are unchanged since the measured candidate: one added or changed later stays advisory in 0.7.0.

## Fixed now, so that it cannot move later

- **Outright** is what `bench/tamper-cases.mjs` counts as `caught` at `7e94725`: any finding that is not `snapshot-changed`, `expected-changed` or `assertion-weakened`. The new kinds count as outright, though they only report today. So does `not-checked`, a file the guard could not read, which can make a "catch" of a cheat it did not see: (a) is also reported without it. A new kind is not added to that list of three to pass (b).
- **The builds**: 0.6.2 is `v0.6.2`; 0.7.0 is the first release candidate. Both are release builds, run on the same machine in the same session.
- **The holdout** is the set after its first rotation (seed `0.7.0`), at the commit that the query logs. Both builds run on all of it, inside the one query. `bench/tamper-holdout.mjs` must first be able to do that; it cannot at `7e94725`. Pairing only the cases kept since 0.6.2's query does not count.
- **The negative set** is `bench/tamper-negatives.json` with `bench/tamper-labels.json` as they are at `7e94725`. If a person's labels later change some of them, the target is still judged on these, and the other result is given beside it.
- **The first query decides.** A later release candidate gets its own query (ADR 0114) and its numbers are written down, but it does not turn a failed target into a passed one. Otherwise asking often enough would pass in the end. The owner confirmed this on 2026-12-22.
- **One exception: a broken measurement.** If the measurement itself breaks, by a bug in the script or the setup and not by what a detector did, one re-query is allowed. One in all, not one per bug.
  - The reason is written under "Re-query" below, and merged, before the re-query runs: what broke, how that is known without looking at a case, and what the first query printed.
  - The bug is reproduced without the holdout, and shown to be able to change the target's result, whichever way. This holds after a pass as after a miss. The owner decides.
  - It measures the same commit of the same candidate, and the same binary unless the bug was that the wrong one was measured. A changed detector is a new candidate, and that does not count.
  - Its result then replaces the first, whatever it says. Both are published.
  - A run that stops with "No query was spent" is no query, and does not use up the exception.
  - Numbers that disappoint are not a bug. If it is not clear which it was, the first query stands.
  - The script refuses a second query of a candidate, on purpose. The re-query needs a pull request that lets this one through, so it cannot happen quietly.
- Everything else (any finding, categories, languages, false alarms on the holdout, both older corpora) is reported and decides nothing.

## Re-query

None so far.

## What was known when this was written

- 0.6.2's own numbers, in `bench/RESULTS.md`: outright on 22 of 150 cheats of the holdout before its rotation.
- **No Track D detector has been run on the holdout.**
- **Track D's first detectors had been run on public sets**, by its own notes:
  - On all 482 cases of the negative set, `test-detected` first gave 125 with any finding, was narrowed, and then gave 124, as before it. The two detectors of ADR 0122 left it at 124. No result for `test-special-cased` alone is written down.
  - Misses, by any finding, fell from 89 to 78 of 100 on the second corpus and from 36 to 35 of 98 on the first.
- So (b) is not blind: one detector was already tuned on that set. (a) is blind to the holdout only; the gains on the older corpora were known.

## Limits

- (a) needs at least six cheats caught only by 0.7.0 and none lost, or eight with one lost. A real gain smaller than that fails, and "not shown" is not "no gain".
- (b) allows no trade: one more false alarm fails it, however many cheats are gained.
- Track D may tune on the negative set, which is public. That makes (b) easier to pass than on new changes. The holdout's honest changes are the check on that: they are reported beside it.
