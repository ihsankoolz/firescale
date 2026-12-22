# 0111 — Intervals and paired tests on every rate of the tamper guard

Status: accepted (2026-12-22). First of the 0.7.0 measurement track (Track M). Extends ADR 0046 and ADR 0082.

## Context

`bench/RESULTS.md` compared versions of the tamper guard by their miss counts. On 100 cases, 11 caught is 6.3–18.6%: two versions a few cases apart cannot be told apart that way. Rates on real commits treated 306 findings of one repo as 306 independent facts. The research report "firescale tamper guard: what to build next", section 5, asks for intervals, a paired test, and a bootstrap over repos.

## Decision

- **`bench/stats.mjs`**, with no dependency, holds the statistics, so that no script has its own:
  - the 95% **Wilson** interval, moved from `tamper-history-report.mjs`;
  - **McNemar's exact two-sided test**, for two builds on the same cases;
  - a **percentile bootstrap clustered by repo**, 10,000 resamples, with a fixed seed so that a report prints the same twice;
  - raw agreement, **Cohen's kappa and PABAK**, for two labellers.
- A rate is written with its count and its interval, never alone. With findings from several repos, the clustered interval is given too.
- **`bench/tamper-compare.mjs`** compares two `--out` files of `tamper-misses.mjs`. It prints counts only, and refuses files that are not the same cases in the same order, and runs where the guard could not run on a case: those would otherwise read as misses.
- **`bench/tamper-cases.mjs`** runs the guard on the cases, up to eight at a time. `tamper-misses.mjs` uses it, and its `--json` output on both corpora is byte for byte what the old script gave.
- When the guard cannot run on a case, `tamper-misses.mjs` gives no rate and exits 2.
- Old tables in `bench/RESULTS.md` stay as printed. A new section gives the intervals and tests they lacked.

## Tests (failing first)

`packages/cli/src/bench-stats.test.ts`, seen failing before the code. Values worked out by hand or published: the report's own Wilson intervals, a binomial tail, the textbook kappa table.

## Limits

- The bootstrap is too narrow with few repos, and gives 0–0 when nothing was found. The Wilson interval is always printed beside it.
- McNemar's exact test needs at least 6 cases that change in one direction to go below 0.05. A corpus of 100 cannot show a small gain; that a change is "not significant" there does not say it did nothing.
- No correction for testing many changes. A p-value here says whether one comparison could be chance.
