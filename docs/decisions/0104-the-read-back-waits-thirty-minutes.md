# 0104 — The read-back waits thirty minutes

Status: accepted (2026-12-15). Amends ADR 0102 (the read-back waits ten minutes).

## Context

The `v0.6.0-rc.3` release run (49561110566), attempt 2, published all eight packages under `next` (`Done: 8 published`). The read-back then saw seven of them within five minutes. `@firescale/cli-linux-x64@0.6.0-rc.3` had not shown when the ten minutes of ADR 0102 were up, so the staging job failed and the staging tests and the real repos never ran. The package showed on npm some minutes later, with the right `sha512`.

So ten minutes is not enough either. A run whose packages are published cannot be re-run (ADR 0102), so a read-back that gives up too early costs a whole new version.

## Decision

- **`READBACK_GAPS_MS`** in `scripts/release-registry.mjs`: 5 s, 10 s, 15 s, 30 s, nine gaps of 60 s (the first ten minutes, as before), then ten gaps of 120 s. Thirty minutes in all, 24 reads. Every round still prints `waiting  <package>@<version>: <state> (read N, <waited> of 30m waited)` for each package not yet seen.
- **A package that never shows still fails the job**, naming it (`after 30m of reads, N of the 8 packages are not as they should be: ...`). The staging tests need the staging job, so they never start without all eight.
- **The staging job's `timeout-minutes` goes from 25 to 50.** The read-back alone may take 30. The other 20 cover checkout, setup, the downloads, the sums, eight publishes and the reads themselves. A test requires the limit to be at least the read-back plus fifteen minutes, read from `READBACK_GAPS_MS`, so a longer read-back cannot be cut short by a limit left behind.
- **Promotion's read-back is unchanged**: three reads, 6 s apart (`promote-npm.mjs`, `gaps: [6000, 6000]`). A dist-tag move is read back at once, as before.

## Tests

Written first and seen failing:

- `gives up after about thirty minutes of growing gaps, naming every package that is still missing`: it was `... ten minutes ...`, with the total between 600 000 and 660 000 ms. The total is now between 1 800 000 and 1 860 000 ms, and the message says `after 30m of reads`. Failed on the old gaps (`after 10m of reads`). The test's checks are the same, for the new length.
- `waits for a package npm shows late, ...`: its first `waiting` line now reads `of 30m waited`. Failed on the old gaps.
- `gives the staging job time for the whole read-back, so the job's limit never cuts it short` (new): failed with the new gaps and the old limit (`expected 1500000 to be greater than or equal to 2700000`).

## Consequences

- A read-back that gives up now takes thirty minutes, not ten. A staging job that is cut off at 50 minutes is a hung publish, not a slow registry.
- Up to 24 rounds of public reads of at most eight packages.

## Not done

- Whether npm can be slower still. Thirty minutes is three times the rc.3 case, which showed "some minutes" after ten. If a package ever needs longer, the job fails as before, naming it; nothing is published twice.
