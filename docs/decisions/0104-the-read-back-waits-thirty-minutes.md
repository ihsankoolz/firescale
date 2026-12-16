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

**The changed expected values are approved by the owner** (2026-12-16, in the 0.6.1 run's instructions). The first two tests above changed what they expect, ten minutes to thirty (`after 10m of reads` to `after 30m of reads`, the total from 600 000–660 000 ms to 1 800 000–1 860 000 ms, `of 10m waited` to `of 30m waited`). The tamper guard reported them as `expected value changed` on #141 (report only; #141 was merged on green with the approval pending). That approval is given: the new values follow the decision above, and each test checks the same things as before, for the new length. This line is the record (as for #104 in DECISIONS.md); #141 is merged, so there is no review on GitHub for the guard to read.

## Consequences

- A read-back that gives up now takes thirty minutes, not ten. With a registry that answers, the job ends well inside 50 minutes; a cut-off at 50 minutes is a registry that keeps failing or a hung publish (Not done).
- Up to 24 rounds of public reads of at most eight packages.

## Not done

- Whether npm can be slower still. Thirty minutes is three times the rc.3 case, which showed "some minutes" after ten. If a package ever needs longer, the job fails as before, naming it; nothing is published twice.

## From the fresh review

Nothing newly broken. Two pre-existing cases, logged and not fixed (each ends in a failed staging job and "ship a new version", as before; the ratio of limit to worst case is about the old one):

- **A registry that keeps failing.** A read that fails is tried three times, 2 s and 4 s apart, with no timeout of its own on the fetch. With all eight failing for the whole read-back, each round costs about 48 s more than its gap, about 19 minutes over 24 rounds, and the job's 50-minute limit can end it before the read-back names the missing packages. A per-fetch timeout (`AbortSignal.timeout`) and a wall-clock deadline in `checkOnRegistry` would fix it.
- **A hung publish.** Each `npm publish` may take ten minutes before it is stopped (`publish-npm.mjs`). One hang still fits (about 47 minutes); two, plus a full read-back, do not. That was so with the old limit too.

## Addendum (2026-12-16): a timeout per request and a deadline (the owner's request)

The fresh review above logged two ways the read-back could reach the staging job's 50-minute limit before naming what is missing: a registry that keeps failing, and a request that never answers (each `fetch` had no timeout, so one hung request held the read-back until GitHub stopped the job). The owner asked for both to be closed for 0.6.1.

- **`REQUEST_TIMEOUT_MS`, 30 s**, on every registry request (`AbortSignal.timeout` on the `fetch` in `getJson`). A request given up reads `no answer within 30s`, and counts as a failed try: it is tried three times, as an HTTP error is, then the package's state is `could not be read` and the next round reads it again.
- **`READBACK_DEADLINE_MS`**: the gaps' thirty minutes plus two minutes for the reads, 32 minutes from the first read. No wait between tries or gap goes past it, and each request is cut to what is left, but never below `LAST_TRY_MS` (10 s): so the round at the deadline still reads each missing package once, with no retry. When packages are still missing after it, the job fails, naming each: `the read-back's limit of 32m ran out after <time> of reads: N of the 8 packages are not as they should be: ...`, with the same advice as before (do not re-run; ship a new version).
- With a registry that answers within the deadline, nothing changes: the same gaps and reads, the same messages. If the reads themselves take more than the two-minute margin, the last gap is cut short; the round at the deadline still reads every package.
- **Worst case:** 32 minutes, then one read of each package still missing, two for staging (its version, then `next`), at most 10 s each: 8 × 2 × 10 s, under three minutes. So about 35 minutes, inside 50 with fifteen to spare.
- The staging job's limit stays 50 minutes. A test now requires it to be at least the deadline plus fifteen minutes (47).
- Every other registry read goes through the same `getJson`, so each gets the 30-second timeout: promotion's read-back (`checkOnRegistry` with its own two 6-second gaps, which never reach the deadline) and its dist-tag reads in `promote-npm.mjs`, `publish-npm.mjs`'s check before each publish, and `release-rerun.mjs`'s check. Only the read-back has a deadline.

**Tests, written first and seen failing** (`release-readback.test.ts`, against a local HTTP server): `gives up on a registry request that never answers after its timeout, and reads on` (timed out at 20 s before the fix: the request never ended) and `stops at its deadline, naming each package still missing, when every read fails slowly` (timed out at 20 s); `has a request timeout, and a deadline past the gaps that fits the staging job with time to spare` failed on the missing constants. Its last check, the staging limit against the deadline, was added with the fix and holds already (50 ≥ 32 + 15), so it was not seen failing.

**From the fresh review, fixed:** the first version cut the last gap to the deadline and then made no request at all in the round at it (`the read-back's limit ran out before it could ask`), so a package that showed in the last minutes failed a job that used to pass, and the message hid its real state. Test first, seen failing on that message: `still reads once more at its deadline, so a package that shows just before it is checked`. The staging job's comment in `release.yml` no longer says a failing registry can reach the limit. Logged, not changed: the other registry reads (the re-run gate, the check before each publish, promotion's dist-tag reads) have the 30-second timeout and three tries but no deadline, about 96 s at most each; a run where every one of them times out twice could still pass 50 minutes, as could one hung publish. The final message's `..` (a full stop left from the trimmed `Nothing more was done.`) is pre-existing.

**What still can reach the job's limit:** hung publishes. Each `npm publish` may take ten minutes before it is stopped (`publish-npm.mjs`); two hangs plus a full read-back still do not fit in 50 minutes, as before. That is unchanged.
