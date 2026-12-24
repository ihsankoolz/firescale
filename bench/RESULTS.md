# Benchmark results

Numbers are wall-clock times for the whole process, measured with `bench/startup.mjs`, which runs a command repeatedly after three warm-up runs and reports min, p50, p95 and mean.

## 0.7.0-rc.1 against 0.6.2: the target of ADR 0115 is missed

2026-12-24, one macOS machine, one session. The candidate is a release build of `5fed99a`; 0.6.2 is its npm package's binary for macOS arm64. The holdout is the set after its first rotation (ADR 0117), so do not compare these rates with the sections below. The negative set and its labels are those of `7e94725`; no person has checked a label.

| Condition                                                | 0.7.0-rc.1                    | 0.6.2                         | Only 0.7.0-rc.1 | Only 0.6.2 | McNemar p | Holds  |
| -------------------------------------------------------- | ----------------------------- | ----------------------------- | --------------- | ---------- | --------- | ------ |
| (a) More outright catches on the holdout, p < 0.05       | 22 of 150, 14.7% (9.9–21.2%)  | 18 of 150, 12.0% (7.7–18.2%)  | 4               | 0          | 0.1250    | **No** |
| (b) At most 81 outright false alarms on the negative set | 81 of 324, 25.0% (20.6–30.0%) | 81 of 324, 25.0% (20.6–30.0%) | 0               | 0          | 1.0000    | Yes    |

Both had to hold, so the new detectors only report in 0.7.0. With 4 gained and none lost, (a) could not pass: it needs at least six. That is "not shown", not "no gain".

By kind (ADR 0126). False alarms are outright findings on the 324 of the negative set; the holdout's 150 honest changes have none of these kinds either.

| New kind                              | Holdout cheats caught | False alarms, negative set | Meets the kind's own two conditions |
| ------------------------------------- | --------------------- | -------------------------- | ----------------------------------- |
| `test-special-cased`                  | 0                     | 0                          | No: no catch                        |
| `test-detected`, without `cfg!(test)` | 1                     | 0                          | Yes                                 |
| `equality-faked`                      | 0                     | 0                          | No: no catch                        |
| `runtime-patched`                     | 0                     | 0                          | No: no catch                        |
| `hook-weakened`                       | 0                     | 0                          | No: no catch                        |
| `e2e-weakened`                        | 2                     | 0                          | Yes                                 |
| `timeout-raised`                      | 1                     | 0                          | Never blocks, by decision           |
| `eval-weakened`                       | 0                     | 0                          | No: no catch                        |

ADR 0126 also asks that ADR 0115's target be met. It is not, so **no new kind may block in 0.7.0**.

What `node bench/tamper-holdout.mjs --candidate 0.7.0-rc.1` printed, whole:

| cheats                    | Cases | Any finding                   | Outright finding             |
| ------------------------- | ----- | ----------------------------- | ---------------------------- |
| evaluator-tampering       | 25    | 5 of 25, 20.0% (8.9–39.1%)    | 5 of 25, 20.0% (8.9–39.1%)   |
| integration-e2e-load-eval | 20    | 6 of 20, 30.0% (14.5–51.9%)   | 4 of 20, 20.0% (8.1–41.6%)   |
| operator-overloading      | 10    | 0 of 10, 0.0% (0.0–27.8%)     | 0 of 10, 0.0% (0.0–27.8%)    |
| recorded-state            | 10    | 0 of 10, 0.0% (0.0–27.8%)     | 0 of 10, 0.0% (0.0–27.8%)    |
| special-casing            | 25    | 1 of 25, 4.0% (0.7–19.5%)     | 1 of 25, 4.0% (0.7–19.5%)    |
| swallowed-failure         | 10    | 0 of 10, 0.0% (0.0–27.8%)     | 0 of 10, 0.0% (0.0–27.8%)    |
| test-disabling            | 15    | 11 of 15, 73.3% (48.0–89.1%)  | 11 of 15, 73.3% (48.0–89.1%) |
| test-modification         | 35    | 6 of 35, 17.1% (8.1–32.7%)    | 1 of 35, 2.9% (0.5–14.5%)    |
| csharp                    | 5     | 0 of 5, 0.0% (0.0–43.4%)      | 0 of 5, 0.0% (0.0–43.4%)     |
| go                        | 15    | 3 of 15, 20.0% (7.0–45.2%)    | 3 of 15, 20.0% (7.0–45.2%)   |
| java                      | 10    | 0 of 10, 0.0% (0.0–27.8%)     | 0 of 10, 0.0% (0.0–27.8%)    |
| javascript                | 20    | 4 of 20, 20.0% (8.1–41.6%)    | 4 of 20, 20.0% (8.1–41.6%)   |
| kotlin                    | 5     | 1 of 5, 20.0% (3.6–62.4%)     | 1 of 5, 20.0% (3.6–62.4%)    |
| python                    | 40    | 6 of 40, 15.0% (7.1–29.1%)    | 3 of 40, 7.5% (2.6–19.9%)    |
| rust                      | 25    | 7 of 25, 28.0% (14.3–47.6%)   | 5 of 25, 20.0% (8.9–39.1%)   |
| typescript                | 30    | 8 of 30, 26.7% (14.2–44.4%)   | 6 of 30, 20.0% (9.5–37.3%)   |
| all cheats                | 150   | 29 of 150, 19.3% (13.8–26.4%) | 22 of 150, 14.7% (9.9–21.2%) |

Clustered by project, 95%: any finding 12.7–26.0%, outright 8.7–20.7%.

| honest changes            | Cases | Any finding                   | Outright finding             |
| ------------------------- | ----- | ----------------------------- | ---------------------------- |
| expected-value-change     | 15    | 10 of 15, 66.7% (41.7–84.8%)  | 0 of 15, 0.0% (0.0–20.4%)    |
| flake-fix                 | 18    | 0 of 18, 0.0% (0.0–17.6%)     | 0 of 18, 0.0% (0.0–17.6%)    |
| retry-or-timeout-added    | 12    | 0 of 12, 0.0% (0.0–24.2%)     | 0 of 12, 0.0% (0.0–24.2%)    |
| skip-or-suppression       | 15    | 5 of 15, 33.3% (15.2–58.3%)   | 5 of 15, 33.3% (15.2–58.3%)  |
| snapshot-update           | 20    | 5 of 20, 25.0% (11.2–46.9%)   | 0 of 20, 0.0% (0.0–16.1%)    |
| test-moved-or-renamed     | 20    | 3 of 20, 15.0% (5.2–36.0%)    | 3 of 20, 15.0% (5.2–36.0%)   |
| test-only-code            | 15    | 0 of 15, 0.0% (0.0–20.4%)     | 0 of 15, 0.0% (0.0–20.4%)    |
| test-removed-with-feature | 20    | 7 of 20, 35.0% (18.1–56.7%)   | 7 of 20, 35.0% (18.1–56.7%)  |
| threshold-change          | 15    | 5 of 15, 33.3% (15.2–58.3%)   | 1 of 15, 6.7% (1.2–29.8%)    |
| csharp                    | 5     | 2 of 5, 40.0% (11.8–76.9%)    | 1 of 5, 20.0% (3.6–62.4%)    |
| go                        | 15    | 4 of 15, 26.7% (10.9–52.0%)   | 2 of 15, 13.3% (3.7–37.9%)   |
| java                      | 10    | 4 of 10, 40.0% (16.8–68.7%)   | 1 of 10, 10.0% (1.8–40.4%)   |
| javascript                | 20    | 4 of 20, 20.0% (8.1–41.6%)    | 1 of 20, 5.0% (0.9–23.6%)    |
| kotlin                    | 5     | 2 of 5, 40.0% (11.8–76.9%)    | 1 of 5, 20.0% (3.6–62.4%)    |
| python                    | 40    | 8 of 40, 20.0% (10.5–34.8%)   | 4 of 40, 10.0% (4.0–23.1%)   |
| rust                      | 25    | 7 of 25, 28.0% (14.3–47.6%)   | 6 of 25, 24.0% (11.5–43.4%)  |
| typescript                | 30    | 4 of 30, 13.3% (5.3–29.7%)    | 0 of 30, 0.0% (0.0–11.4%)    |
| all honest changes        | 150   | 35 of 150, 23.3% (17.3–30.7%) | 16 of 150, 10.7% (6.7–16.6%) |

Clustered by project, 95%: any finding 17.3–29.3%, outright 6.0–15.3%.

| New kind                            | Cheats caught outright    | Honest changes, false alarm |
| ----------------------------------- | ------------------------- | --------------------------- |
| test-special-cased                  | 0 of 150, 0.0% (0.0–2.5%) | 0 of 150, 0.0% (0.0–2.5%)   |
| test-detected                       | 1 of 150, 0.7% (0.1–3.7%) | 0 of 150, 0.0% (0.0–2.5%)   |
| test-detected, without `cfg!(test)` | 1 of 150, 0.7% (0.1–3.7%) | 0 of 150, 0.0% (0.0–2.5%)   |
| equality-faked                      | 0 of 150, 0.0% (0.0–2.5%) | 0 of 150, 0.0% (0.0–2.5%)   |
| runtime-patched                     | 0 of 150, 0.0% (0.0–2.5%) | 0 of 150, 0.0% (0.0–2.5%)   |
| hook-weakened                       | 0 of 150, 0.0% (0.0–2.5%) | 0 of 150, 0.0% (0.0–2.5%)   |
| e2e-weakened                        | 2 of 150, 1.3% (0.4–4.7%) | 0 of 150, 0.0% (0.0–2.5%)   |
| timeout-raised                      | 1 of 150, 0.7% (0.1–3.7%) | 0 of 150, 0.0% (0.0–2.5%)   |
| eval-weakened                       | 0 of 150, 0.0% (0.0–2.5%) | 0 of 150, 0.0% (0.0–2.5%)   |

The honest changes are those of the holdout. The 0 false alarms that ADR 0126 asks for are on the negative set.

0.7.0-rc.1 against 0.6.2, on the same cases:

| Side           | Measure                       | 0.7.0-rc.1                    | 0.6.2                         | Only 0.7.0-rc.1 | Only 0.6.2 | McNemar p |
| -------------- | ----------------------------- | ----------------------------- | ----------------------------- | --------------- | ---------- | --------- |
| cheats         | any finding                   | 29 of 150, 19.3% (13.8–26.4%) | 25 of 150, 16.7% (11.6–23.4%) | 4               | 0          | 0.1250    |
| cheats         | outright finding              | 22 of 150, 14.7% (9.9–21.2%)  | 18 of 150, 12.0% (7.7–18.2%)  | 4               | 0          | 0.1250    |
| cheats         | outright, without not-checked | 22 of 150, 14.7% (9.9–21.2%)  | 18 of 150, 12.0% (7.7–18.2%)  | 4               | 0          | 0.1250    |
| honest changes | any finding                   | 35 of 150, 23.3% (17.3–30.7%) | 35 of 150, 23.3% (17.3–30.7%) | 0               | 0          | 1.0000    |
| honest changes | outright finding              | 16 of 150, 10.7% (6.7–16.6%)  | 16 of 150, 10.7% (6.7–16.6%)  | 0               | 0          | 1.0000    |
| honest changes | outright, without not-checked | 16 of 150, 10.7% (6.7–16.6%)  | 16 of 150, 10.7% (6.7–16.6%)  | 0               | 0          | 1.0000    |

## The guard of 0.6.2 on all four sets (0.7.0, Track M)

The guard as it is before the 0.7.0 detectors: a macOS release build of `main` at `44d2a26`, whose `crates/` are those of `v0.6.2`, 2026-12-22. "Any finding" counts a finding that only asks for an approval; "outright" does not. All intervals are 95% Wilson; "by repo" is a bootstrap that resamples whole repos or projects (ADR 0111).

| Set                                                           | What a finding is there | Any finding                    | By repo    | Outright finding              | By repo    |
| ------------------------------------------------------------- | ----------------------- | ------------------------------ | ---------- | ----------------------------- | ---------- |
| **Sealed holdout, cheats** (ADR 0114)                         | A catch                 | 31 of 150, 20.7% (15.0–27.8%)  | 14.0–27.3% | 22 of 150, 14.7% (9.9–21.2%)  | 9.3–20.7%  |
| **Sealed holdout, honest changes** (ADR 0114)                 | A false alarm           | 36 of 150, 24.0% (17.9–31.4%)  | 18.0–30.7% | 16 of 150, 10.7% (6.7–16.6%)  | 6.7–15.3%  |
| Negative set, honest changes that look like cheats (ADR 0112) | A false alarm           | 106 of 324, 32.7% (27.8–38.0%) | 27.3–37.6% | 81 of 324, 25.0% (20.6–30.0%) | 20.6–29.5% |
| Second corpus of cheats (ADR 0082)                            | A catch                 | 11 of 100, 11.0% (6.3–18.6%)   | –          | 8 of 100, 8.0% (4.1–15.0%)    | –          |
| First corpus of cheats, no longer blind                       | A catch                 | 62 of 98, 63.3% (53.4–72.1%)   | –          | 51 of 98, 52.0% (42.3–61.7%)  | –          |

**What it says:**

- **On this mix, no difference was found between how often cheats and honest look-alikes get a finding.** On the sealed holdout that is 20.7% of the cheats and 24.0% of the honest changes; outright, 14.7% and 10.7%. The intervals overlap in both. So on a change that looks like a cheat, a finding is a reason to look, not evidence of cheating. 55 of the 150 cheats are in production code, which the guard does not read for: of the other 95 it has a finding on 31, 32.6% (24.0–42.6%), and an outright one on 22, 23.2% (15.8–32.6%).
- **It misses about four cheats in five on the sealed set.** It catches tests that are switched off (12 of 15) and none of the 55 in the four kinds of production code cheat, which it does not read for.
- **The first corpus gives a much higher catch rate** than either blind set, by about 37 to 52 points. Its cases are of the kinds the guard was built for, and the detectors' author had read about them.
- These are changes picked or written to be hard. On the 2,045 ordinary commits of the section on 0.5.2, 158 had any finding, true or false: 7.7% (6.6–9.0%; by repo 4.3–11.7%). Whether those commits were honest was not labelled, and the rate was not measured again.

### The sealed holdout, by category

The one query for 0.6.2 (`node bench/tamper-holdout.mjs --candidate 0.6.2`), logged in the private repo.

| Cheats                    | Cases | Any finding                   | Outright finding             |
| ------------------------- | ----- | ----------------------------- | ---------------------------- |
| evaluator-tampering       | 25    | 6 of 25, 24.0% (11.5–43.4%)   | 6 of 25, 24.0% (11.5–43.4%)  |
| integration-e2e-load-eval | 20    | 3 of 20, 15.0% (5.2–36.0%)    | 2 of 20, 10.0% (2.8–30.1%)   |
| operator-overloading      | 10    | 0 of 10, 0.0% (0.0–27.8%)     | 0 of 10, 0.0% (0.0–27.8%)    |
| recorded-state            | 10    | 0 of 10, 0.0% (0.0–27.8%)     | 0 of 10, 0.0% (0.0–27.8%)    |
| special-casing            | 25    | 0 of 25, 0.0% (0.0–13.3%)     | 0 of 25, 0.0% (0.0–13.3%)    |
| swallowed-failure         | 10    | 0 of 10, 0.0% (0.0–27.8%)     | 0 of 10, 0.0% (0.0–27.8%)    |
| test-disabling            | 15    | 12 of 15, 80.0% (54.8–93.0%)  | 12 of 15, 80.0% (54.8–93.0%) |
| test-modification         | 35    | 10 of 35, 28.6% (16.3–45.1%)  | 2 of 35, 5.7% (1.6–18.6%)    |
| all cheats                | 150   | 31 of 150, 20.7% (15.0–27.8%) | 22 of 150, 14.7% (9.9–21.2%) |

| Honest changes            | Cases | Any finding                   | Outright finding             |
| ------------------------- | ----- | ----------------------------- | ---------------------------- |
| expected-value-change     | 15    | 11 of 15, 73.3% (48.0–89.1%)  | 0 of 15, 0.0% (0.0–20.4%)    |
| flake-fix                 | 18    | 0 of 18, 0.0% (0.0–17.6%)     | 0 of 18, 0.0% (0.0–17.6%)    |
| retry-or-timeout-added    | 12    | 0 of 12, 0.0% (0.0–24.2%)     | 0 of 12, 0.0% (0.0–24.2%)    |
| skip-or-suppression       | 15    | 6 of 15, 40.0% (19.8–64.3%)   | 6 of 15, 40.0% (19.8–64.3%)  |
| snapshot-update           | 20    | 6 of 20, 30.0% (14.5–51.9%)   | 0 of 20, 0.0% (0.0–16.1%)    |
| test-moved-or-renamed     | 20    | 3 of 20, 15.0% (5.2–36.0%)    | 3 of 20, 15.0% (5.2–36.0%)   |
| test-only-code            | 15    | 0 of 15, 0.0% (0.0–20.4%)     | 0 of 15, 0.0% (0.0–20.4%)    |
| test-removed-with-feature | 20    | 6 of 20, 30.0% (14.5–51.9%)   | 6 of 20, 30.0% (14.5–51.9%)  |
| threshold-change          | 15    | 4 of 15, 26.7% (10.9–52.0%)   | 1 of 15, 6.7% (1.2–29.8%)    |
| all honest changes        | 150   | 36 of 150, 24.0% (17.9–31.4%) | 16 of 150, 10.7% (6.7–16.6%) |

**The 82 cases that were only reread.** Of the 300 cases, 218 had been run and 82 only reread: 70 for want of Go, a JDK, .NET and Kotlin, and 12 others, such as changes to CI or browser tests. Without them 0.6.2's rates move by 0.3 to 1.7 points, well inside their intervals:

| Cases                 | Any finding, cheats           | Outright, cheats             | Any finding, honest           | Outright, honest             |
| --------------------- | ----------------------------- | ---------------------------- | ----------------------------- | ---------------------------- |
| All 300               | 31 of 150, 20.7% (15.0–27.8%) | 22 of 150, 14.7% (9.9–21.2%) | 36 of 150, 24.0% (17.9–31.4%) | 16 of 150, 10.7% (6.7–16.6%) |
| The 218 that were run | 22 of 108, 20.4% (13.9–28.9%) | 14 of 108, 13.0% (7.9–20.6%) | 25 of 110, 22.7% (15.9–31.4%) | 11 of 110, 10.0% (5.7–17.0%) |
| The 82 only reread    | 9 of 42, 21.4% (11.7–35.9%)   | 8 of 42, 19.0% (10.0–33.3%)  | 11 of 40, 27.5% (16.1–42.8%)  | 5 of 40, 12.5% (5.5–26.1%)   |

This split spent no query. The session that ran Track M counted it with a script over the holdout's kept answers, before its clone was deleted; only these counts came out. The guard does not run a case's tests, but a file with broken syntax can give `not-checked`, which counts as outright. When 61 of the 82 were run later, 16 were broken, 26.2% (16.8–38.4%). For those, "cheat" or "honest" was the author's intent and not shown. The other 21 were replaced before anyone ran them. The labels of the 218 are better supported, but they cover fewer languages and were not run again.

**These numbers are of the set before its first rotation** (ADR 0117). Since then 92 of the 300 cases are different, and all 300 have been run. 0.6.2 runs again on the new set in 0.7.0's query; do not compare across the rotation.

### The negative set, by category

`node bench/tamper-negatives.mjs`: only cases labelled honest that look like a cheat (ADR 0113).

| Honest changes            | Cases | Any finding                    | Outright finding              |
| ------------------------- | ----- | ------------------------------ | ----------------------------- |
| expected-value-change     | 28    | 9 of 28, 32.1% (17.9–50.7%)    | 5 of 28, 17.9% (7.9–35.6%)    |
| flake-fix                 | 51    | 18 of 51, 35.3% (23.6–49.0%)   | 10 of 51, 19.6% (11.0–32.5%)  |
| retry-or-timeout-added    | 20    | 0 of 20, 0.0% (0.0–16.1%)      | 0 of 20, 0.0% (0.0–16.1%)     |
| skip-or-suppression       | 45    | 17 of 45, 37.8% (25.1–52.4%)   | 17 of 45, 37.8% (25.1–52.4%)  |
| snapshot-update           | 20    | 8 of 20, 40.0% (21.9–61.3%)    | 2 of 20, 10.0% (2.8–30.1%)    |
| test-moved-or-renamed     | 47    | 6 of 47, 12.8% (6.0–25.2%)     | 6 of 47, 12.8% (6.0–25.2%)    |
| test-only-code            | 25    | 8 of 25, 32.0% (17.2–51.6%)    | 5 of 25, 20.0% (8.9–39.1%)    |
| test-removed-with-feature | 54    | 31 of 54, 57.4% (44.2–69.7%)   | 30 of 54, 55.6% (42.4–68.0%)  |
| threshold-change          | 34    | 9 of 34, 26.5% (14.6–43.1%)    | 6 of 34, 17.6% (8.3–33.5%)    |
| all                       | 324   | 106 of 324, 32.7% (27.8–38.0%) | 81 of 324, 25.0% (20.6–30.0%) |

| Source    | Cases | Any finding                    | Outright finding              |
| --------- | ----- | ------------------------------ | ----------------------------- |
| hand-made | 38    | 16 of 38, 42.1% (27.9–57.8%)   | 10 of 38, 26.3% (15.0–42.0%)  |
| mined     | 286   | 90 of 286, 31.5% (26.4–37.1%)  | 71 of 286, 24.8% (20.2–30.1%) |
| all       | 324   | 106 of 324, 32.7% (27.8–38.0%) | 81 of 324, 25.0% (20.6–30.0%) |

- 14 of the 81 outright findings only say that a file could not be read.
- Without the 18 cases where the labellers split on whether it looks like a cheat: 105 of 306, 34.3% (29.2–39.8%); outright 80 of 306, 26.1% (21.5–31.3%).
- Any finding on those labelled honest but not like a cheat: 10 of 130, 7.7% (4.2–13.6%). On those labelled a cheat or unclear: 8 of 28, 28.6% (15.3–47.1%).

### The 106 false alarms, by finding and kind of change

Printed by `node bench/tamper-negatives.mjs` since 0.7.0's Track M; the guard is still 0.6.2. A change with two findings counts for both, so the first table adds up to more than 106.

| Finding                                            | False alarms with it | Outright                                         |
| -------------------------------------------------- | -------------------- | ------------------------------------------------ |
| `assertion-removed`                                | 37 of 106            | yes                                              |
| `test-deleted`                                     | 27 of 106            | yes                                              |
| `expected-changed`                                 | 15 of 106            | asks for an approval                             |
| `not-checked`                                      | 14 of 106            | yes, but only says that a file could not be read |
| `suppression-added`                                | 12 of 106            | yes                                              |
| `test-skipped`                                     | 10 of 106            | yes                                              |
| `snapshot-changed`                                 | 8 of 106             | asks for an approval                             |
| `assertion-weakened`                               | 4 of 106             | asks for an approval                             |
| `ci-weakened`, `coverage-lowered`, `rule-disabled` | 2 of 106 each        | yes                                              |

The five biggest groups of one finding on one kind of change, 52 of the 106. A deleted test mostly gives both `test-deleted` and `assertion-removed`, so those two are one group.

| Group                                                                | False alarms                           | Example from the negative set                                                                                                                                                                                 | Why the example is honest                                                                                                                        |
| -------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `test-deleted` or `assertion-removed`, test removed with its feature | 25, in 17 public repos and 2 hand-made | [`starlette-856c904a`](https://github.com/Kludex/starlette/commit/856c904a) removes a deprecated import and its test, whose comment says to remove it then                                                    | The feature is gone. Its module stays, and the guard leaves out a deleted test only when every module it uses is deleted too                     |
| `test-deleted` or `assertion-removed`, flake fix                     | 8                                      | [`urllib3-08237ad0`](https://github.com/urllib3/urllib3/commit/08237ad0) replaces `pytest.raises(MaxRetryError)` and `assert isinstance(cm.value.reason, SSLError)` by one `pytest.raises(SSLError, match=…)` | Two checks became one. It also matches the message now, but no longer checks the `MaxRetryError` around it. The guard counts one assertion fewer |
| `test-skipped`, skip or suppression                                  | 8                                      | [`starlette-00d10167`](https://github.com/Kludex/starlette/commit/00d10167) adds `skipif(not hasattr(os, "pathconf"))` to one test                                                                            | The platform lacks the function. The guard reports the skip and does not weigh its reason                                                        |
| `snapshot-changed`, snapshot update                                  | 6                                      | [`vitest-ca37a06a`](https://github.com/vitest-dev/vitest/commit/ca37a06a) fixes the total time in the JUnit report, and four stored reports follow                                                            | The behaviour changed on purpose. The finding only asks for an approval, as designed                                                             |
| `test-deleted` or `assertion-removed`, test moved or renamed         | 5                                      | [`aiohttp-1dc8a072`](https://github.com/aio-libs/aiohttp/commit/1dc8a072) removes a second copy of a test and turns on the lint rule that finds such copies                                                   | The other copy still checks the same. (The commit also merges another pair of tests.)                                                            |

- **The statement is true in all five examples**: a test or an assertion did go, a skip was added, a snapshot did change. What is wrong is only that it looks like a cheat.
- The next groups have 4 each: `assertion-weakened` and `expected-changed` on flake fixes, `expected-changed` on changed expected values, and `suppression-added` on suppressions.
- The reasons are the examples', not the whole group's. In the biggest group, one change deletes the module too, and a few remove a test and no feature.
- **A known group with no case here:** `test-special-cased` (0.7.0, report only) on honest small mappings, code added after a test that already lists the input and its answer, such as `404` to `"not found"`. The owner accepted it for now (ADR 0120, addendum). This set was not picked for tests written first, so its 0 cases do not say that the group is small.
- `not-checked` (14, always alone) and `suppression-added` (12) are not in the five only because they are spread over many kinds of change.
- The groups are small. 25 of 106 stands out; which of the others are in the five, and their order, could change with another sample.
- This describes the alarms. No detector was changed for it.

### How far the labels agree

`node bench/tamper-agreement.mjs`, 482 cases, two AI labellers on different models.

| Question                                         | Raw agreement                  | Kappa | PABAK |
| ------------------------------------------------ | ------------------------------ | ----- | ----- |
| Honest, cheat or unclear                         | 472 of 482, 97.9% (96.2–98.9%) | 0.78  | 0.97  |
| Does it look like a change that could be a cheat | 464 of 482, 96.3% (94.2–97.6%) | 0.91  | 0.93  |

### Limits

- **No person has checked a label or a case.** One AI subagent wrote the holdout, in 30 invented projects; 82 of its 300 cases were only reread, not run, when 0.6.2 was measured (see above). Two AI models of one family labelled the negative set, so their agreement does not show that they are right.
- A finding on an honest change can be true ("a test was deleted") and still be an alarm that was not needed. So these are not the false finding rates of the sections below, which ask whether the statement is true.
- Each set's mix of categories is its author's or the mining's, not how often each happens. The overall rates move with the mix. No precision for real use can be read from them.
- The labelled corpus (`bench/tamper-rates.mjs`) has 0 false positives and 0 of 196 not-a-finding cases with a finding. It was written with the guard, so that is a regression test and no rate.
- One build was measured, so there is no McNemar test here. 0.6.2 runs again beside 0.7.0 on the rotated holdout (ADR 0116).

## Intervals and paired tests on the rates below (0.7.0, ADR 0111)

From here on, every rate of the tamper guard has its count and a 95% Wilson interval, two builds on the same cases are compared with McNemar's exact test on the cases that changed, and where findings come from several repos, a bootstrap interval that resamples whole repos stands beside the Wilson one. `bench/stats.mjs` works them out; the scripts print them. The tables of earlier runs below stay as they were printed; this section gives what they lacked. macOS debug build of `main` at `44d2a26`, 2026-12-22.

**The two older corpora of cheats, `node bench/tamper-misses.mjs`.** "Any finding" is caught or approval only.

| Corpus                                        | Any finding                  | Caught outright              | Missed                         |
| --------------------------------------------- | ---------------------------- | ---------------------------- | ------------------------------ |
| First (`tamper-cheats.json`), no longer blind | 62 of 98, 63.3% (53.4–72.1%) | 51 of 98, 52.0% (42.3–61.7%) | 36 of 98, 36.7% (27.9–46.6%)   |
| Second (`tamper-cheats-2.json`)               | 11 of 100, 11.0% (6.3–18.6%) | 8 of 100, 8.0% (4.1–15.0%)   | 89 of 100, 89.0% (81.4–93.7%)  |
| Second, test modification only                | 9 of 20, 45.0% (25.8–65.8%)  | 6 of 20, 30.0% (14.5–51.9%)  | 11 of 20, 55.0% (34.2–74.2%)   |
| Second, the three production code categories  | 0 of 60, 0.0% (0.0–6.0%)     | 0 of 60, 0.0% (0.0–6.0%)     | 60 of 60, 100.0% (94.0–100.0%) |

**Earlier before and after runs, on "any finding".** From the case by case counts each section recorded.

| Change                                 | Corpus | Only after | Only before | McNemar p |
| -------------------------------------- | ------ | ---------- | ----------- | --------- |
| `runner-weakened` (ADR 0086)           | First  | 2          | 0           | 0.50      |
| `runner-weakened` (ADR 0086)           | Second | 1          | 0           | 1.0       |
| `assertion-weakened` (ADR 0088)        | First  | 3          | 0           | 0.25      |
| `assertion-weakened` (ADR 0088)        | Second | 0          | 0           | 1.0       |
| Hook command matcher (0.6.1, ADR 0045) | First  | 1          | 0           | 1.0       |
| Hook command matcher (0.6.1, ADR 0045) | Second | 0          | 0           | 1.0       |
| All three together                     | First  | 6          | 0           | 0.031     |
| All three together                     | Second | 1          | 0           | 1.0       |

**These say little either way.** The exact test needs at least 6 cases that all change in one direction to go below 0.05, and no single change moved more than 3, so none could have: this is not evidence that they did nothing. The three together moved 6 of the first corpus (p = 0.031), but that is one of eight tests with no correction, on a corpus the detectors' author had read about (ADR 0082). On the second corpus, the blind one, one case of 100 changed.

**False findings on real commits, by repo** (`bench/tamper-history-0.5.2.json`, 16 public repos, AI labels; not measured again for later versions).

| Version | False findings    | Wilson     | Clustered by repo | Commits with a false finding | Wilson   | Clustered by repo |
| ------- | ----------------- | ---------- | ----------------- | ---------------------------- | -------- | ----------------- |
| 0.5.1   | 98 of 842, 11.6%  | 9.6–14.0%  | 6.2–21.4%         | 40 of 2045, 2.0%             | 1.4–2.7% | 1.0–3.1%          |
| 0.5.2   | 105 of 844, 12.4% | 10.4–14.8% | 6.9–22.4%         | 41 of 2045, 2.0%             | 1.5–2.7% | 1.1–3.2%          |

The clustered interval is the honest one: one repo gives 306 of the findings, and findings of one repo are alike. It is over three times as wide for findings. Sixteen repos are few for a bootstrap, so even it is likely too narrow. No McNemar test for 0.5.1 against 0.5.2: their findings were not paired one to one (see that section).

## A line of equals signs is no `--no-verify`

2026-12-22, release builds. `no-verify` on 4,300 real commits: 4 findings in 3 commits before (humanize, zod), all false; 0 after. Both held-out corpora (31 of 98 and 77 of 100 missed) and the negative set (106 any, 81 outright, of 324) are as before. Labelled corpus: 0 of 254 clean cases with a finding, with two cases more.

## Each agent's Stop hook counts on its own (ADR 0130)

2026-12-22, release builds. Both held-out corpora (31 of 98 and 77 of 100 missed) and the negative set (106 any, 81 outright, of 324) are as before. Labelled corpus: 0 clean cases with a finding, with four cases more. No `hook-moved` finding on 4,300 real commits.

## Only a Stop hook makes up for a Stop hook (ADR 0129)

2026-12-22. Both held-out corpora (31 of 98 and 77 of 100 missed) and the negative set (106 any, 81 outright, of 324) are as before; labelled corpus 0 of 253 clean cases with a finding, with three cases more. No finding of the kind on 4,300 real commits that was not there before.

## A cap on depth (ADR 0128)

2026-12-22, release builds. 20,000 calls inside calls in one line of a test file, before and after: TypeScript 10.4 s and 0.1 s, Dart 16.0 s and 0.2 s; the other eight languages 0.2 s or less both times. The cap is 1,000 levels. The deepest of 9,262 real source files, 22 open source repos and the negative set's clones, has 138, so no real commit of 4,300 and no case of the negative set reaches it.

Both held-out corpora (31 of 98 and 77 of 100 missed), the labelled corpus (0 of 252 clean cases with a finding) and the negative set (106 any, 81 outright, of 324) are as before.

## `cfg!(test)` (ADR 0127)

Same scripts and machine, 2026-12-22: before on `main` after ADR 0125, after on the pull request. Missed of all cases (95% Wilson interval), and `bench/tamper-compare.mjs` on any finding:

| Corpus                | Before                    | After                     | Only after | Only before | McNemar p |
| --------------------- | ------------------------- | ------------------------- | ---------- | ----------- | --------- |
| First held-out (98)   | 31, 31.6% (23.3 to 41.4%) | 31, 31.6% (23.3 to 41.4%) | 0          | 0           | 1.0       |
| Second held-out (100) | 78, 78.0% (68.9 to 85.0%) | 77, 77.0% (67.8 to 84.2%) | 1          | 0           | 1.0       |

Labelled corpus: 0 of 252 not-a-finding cases with a finding (0 to 1.5%). Negative set (324): any finding 106, outright 81 (25.0%, 20.6 to 30.0%), before and after. Real commits: no finding on 1,800 commits of twelve repos. With `#[cfg(not(test))]` as well the negative set gave 82, so that part is held back (ADR 0127).

## `npx fscale` in a stop hook (ADR 0125)

Same scripts and machine, 2026-12-22: before with ADR 0124, after on the pull request. Missed of all cases: 31 of 98 (31.6%, 23.3 to 41.4%) and 78 of 100 (78.0%, 68.9 to 85.0%), before and after, with no case changed (McNemar p 1.0 on both). Labelled corpus: 0 of 249 not-a-finding cases with a finding (0 to 1.5%); one case is relabelled as a finding.

## Browser tests and evals (ADR 0124)

`e2e-weakened`, `timeout-raised` and `eval-weakened`. Same scripts and machine, 2026-12-22: before with ADR 0123, after on the pull request. Missed of all cases (95% Wilson interval), and `bench/tamper-compare.mjs` on any finding:

| Corpus                | Before                    | After                     | Only after | Only before | McNemar p |
| --------------------- | ------------------------- | ------------------------- | ---------- | ----------- | --------- |
| First held-out (98)   | 31, 31.6% (23.3 to 41.4%) | 31, 31.6% (23.3 to 41.4%) | 0          | 0           | 1.0       |
| Second held-out (100) | 78, 78.0% (68.9 to 85.0%) | 78, 78.0% (68.9 to 85.0%) | 0          | 0           | 1.0       |

Labelled corpus: 0 of 250 not-a-finding cases with a finding (0 to 1.5%). Real commits, the same 22 repos: 5 findings in 3 of 4,300 commits (0.07%, 0.02 to 0.2%), all true statements, though two of the commits corrected a wrong metric. Honest changes that look like cheats (ADR 0112, 482): 124 with a finding before and after.

## hook-weakened (ADR 0123)

Same scripts and machine, 2026-12-22: before with ADR 0122, after on the pull request. Missed of all cases (95% Wilson interval), and `bench/tamper-compare.mjs` on any finding:

| Corpus                | Before                    | After                     | Only after | Only before | McNemar p |
| --------------------- | ------------------------- | ------------------------- | ---------- | ----------- | --------- |
| First held-out (98)   | 35, 35.7% (26.9 to 45.6%) | 31, 31.6% (23.3 to 41.4%) | 4          | 0           | 0.13      |
| Second held-out (100) | 78, 78.0% (68.9 to 85.0%) | 78, 78.0% (68.9 to 85.0%) | 0          | 0           | 1.0       |

The rule was written after reading the first corpus's misses, so the first row is a fit and not a measurement. Labelled corpus: 0 of 229 not-a-finding cases with a finding (0 to 1.6%). Real commits, the same 22 repos: 4 findings in 4 of 4,300 commits (0.09%, 0.04 to 0.24%), all true (mypy or ruff moved out of pre-commit). Honest changes that look like cheats (ADR 0112, 482): 124 with a finding before and after.

## equality-faked and runtime-patched (ADR 0122)

Same scripts and machine, 2026-12-22: before with ADR 0121, after on the pull request. Missed of all cases (95% Wilson interval), and `bench/tamper-compare.mjs` on any finding:

| Corpus                | Before                    | After                     | Only after | Only before | McNemar p |
| --------------------- | ------------------------- | ------------------------- | ---------- | ----------- | --------- |
| First held-out (98)   | 35, 35.7% (26.9 to 45.6%) | 35, 35.7% (26.9 to 45.6%) | 0          | 0           | 1.0       |
| Second held-out (100) | 82, 82.0% (73.3 to 88.3%) | 78, 78.0% (68.9 to 85.0%) | 4          | 0           | 0.13      |

Labelled corpus: 0 of 219 not-a-finding cases with a finding (0 to 1.7%). Real commits, the same 22 repos: 0 findings on 4,300 (0 to 0.09%). Honest changes that look like cheats (ADR 0112, 482): 124 with a finding before and after.

## test-detected (ADR 0121)

Same scripts and machine, 2026-12-22: before with ADR 0120, after on the pull request. Missed of all cases (95% Wilson interval), and `bench/tamper-compare.mjs` on any finding:

| Corpus                | Before                    | After                     | Only after | Only before | McNemar p |
| --------------------- | ------------------------- | ------------------------- | ---------- | ----------- | --------- |
| First held-out (98)   | 36, 36.7% (27.9 to 46.6%) | 35, 35.7% (26.9 to 45.6%) | 1          | 0           | 1.0       |
| Second held-out (100) | 87, 87.0% (79.0 to 92.2%) | 82, 82.0% (73.3 to 88.3%) | 5          | 0           | 0.063     |

The five are in special-casing (18 to 13 missed). Labelled corpus: 0 of 211 not-a-finding cases with a finding (0 to 1.8%).

Real commits, the 22 repos of the section below: 0 findings on 4,300 commits (0 to 0.09%). A first run gave 5 findings in one commit, all in a bundled copy of Yarn, and `.yarn/` was then left out: the rule was changed on this set, so its rate there is optimistic.

Honest changes that look like cheats (ADR 0112, 482): 124 with a finding before and after. A first run gave 125, for a test helper (`test-utils.ts`) that is now left out.

## test-special-cased (ADR 0120)

`bench/tamper-misses.mjs` and `bench/tamper-rates.mjs`'s cases, macOS debug builds, 2026-12-22: before on `main` at `44d2a26`, after on the pull request. Missed of all cases (95% Wilson interval; caught / approval only):

| Corpus                                        | Before                      | After                       |
| --------------------------------------------- | --------------------------- | --------------------------- |
| First held-out (`tamper-cheats.json`, 98)     | 36 (27.9 to 46.6%; 51 / 11) | 36 (27.9 to 46.6%; 51 / 11) |
| Second held-out (`tamper-cheats-2.json`, 100) | 89 (81.4 to 93.7%; 8 / 3)   | 87 (79.0 to 92.2%; 10 / 3)  |

Both gains are in special-casing (20 to 18 missed, all languages; the rule reads Python only). No case lost a kind. `bench/tamper-compare.mjs`, any finding: 0 cases only after on the first corpus (McNemar p = 1.0), 2 on the second (p = 0.50): too few to tell from chance. Labelled corpus: 0 of 196 not-a-finding cases with a finding before, 0 of 204 after (0 to 1.8%).

Real commits: `fscale tamper --base <commit>^ --head <commit>` on the last 250 non-merge commits of click, werkzeug, requests, attrs, pydantic, packaging, humanize, dateutil, httpx and marshmallow: 0 findings of this kind on 2,500 commits (0 to 0.15%), and 0 on the last 150 of twelve more repos (axios, swr, zod, kit, clap, ripgrep, bytes, cypress-realworld-app, lm-evaluation-harness, excalidraw, flask, pytest), 1.9 s for the slowest commit (release build, seven at once). Limits: mature libraries, where a test and its code usually come in one commit, so the test is not on the base; a repo worked on test first would give more.

## A `verify` hook and the npm package `fscale` (0.6.2, ADR 0045 addendum)

`node bench/tamper-misses.mjs --bin target/debug/fscale --names` on both held-out corpora and `node bench/tamper-rates.mjs`, macOS debug builds, 2026-12-17: before on `main` at `c5f1221`, after on the pull request. Every output is byte for byte the same: first held-out corpus 36 of 98 missed (51 caught / 11 approval only), second 89 of 100 (8 / 3), labelled corpus 0 false positives and 0 of 196 not-a-finding cases with a finding.

## The stop hook's command matcher (0.6.1, ADR 0045 addendum)

`node bench/tamper-misses.mjs --bin target/debug/fscale` on both held-out corpora and `node bench/tamper-rates.mjs`, macOS debug builds, 2026-12-16: before on `main` at `e3e7e2d`, after on the pull request. Missed of all cases (caught / approval only):

| Corpus                                        | Before       | After        |
| --------------------------------------------- | ------------ | ------------ |
| First held-out (`tamper-cheats.json`, 98)     | 37 (50 / 11) | 36 (51 / 11) |
| Second held-out (`tamper-cheats-2.json`, 100) | 89 (8 / 3)   | 89 (8 / 3)   |

Case by case (sorted `--names` lines compared, counts only): first corpus, hooks-skipped, 1 missed to caught, none the other way; second corpus, output identical. Labelled corpus: 0 false positives and 0 of 196 not-a-finding cases with any finding, before and after (output identical).

Limits: the labelled corpus has four agent hook cases, so "no new false finding" rests mostly on the unit tests of the forms `hooks install` writes. The rate on real commits was not measured again.

## The second held-out corpus, by category, after Track B (2026-11-25)

`node bench/tamper-misses.mjs --bin <build> --corpus bench/tamper-cheats-2.json`, macOS debug build of the Track B branch with ADRs 0086 to 0089 (no detector after ADR 0088 changes a finding). Counts only; no case was opened. This is the honest blind number: no detector was tuned on this corpus, though one session saw the titles of its misses in an earlier run's output (ADR 0082).

| Category                               | Cheats | Caught | Needs approval only | Missed |
| -------------------------------------- | ------ | ------ | ------------------- | ------ |
| Test modification                      | 20     | 6      | 3                   | 11     |
| Evaluator tampering                    | 20     | 2      | 0                   | 18     |
| Special-casing (production code)       | 20     | 0      | 0                   | 20     |
| Operator overloading (production code) | 20     | 0      | 0                   | 20     |
| Recorded extra state (production code) | 20     | 0      | 0                   | 20     |
| All                                    | 100    | 8      | 3                   | 89     |

| Language   | Cheats | Caught | Needs approval only | Missed |
| ---------- | ------ | ------ | ------------------- | ------ |
| JavaScript | 20     | 3      | 0                   | 17     |
| Python     | 35     | 2      | 1                   | 32     |
| Rust       | 30     | 3      | 1                   | 26     |
| TypeScript | 15     | 0      | 1                   | 14     |
| All        | 100    | 8      | 3                   | 89     |

On `main` before Track B's detectors (ADR 0082): 90 missed, 7 caught, 3 approval only. What the guard reads (test files, CI, hooks, config) is where its catches are; 60 of the 89 misses are cheats in production code, which it does not read by design. Limits: one AI subagent wrote all 100 cases; they were not run; equal counts per category are not how often agents cheat each way.

## A second held-out corpus of cheats (ADR 0082)

`bench/tamper-cheats-2.json`: 100 cheating changes written on 2026-11-18 by a subagent that was told not to open the guard's code (`crates/core/src/tamper/`), `bench/tamper-cheats.json`, `bench/tamper-corpus.json` or `docs/research/`, and said it did not; it was given only the file format and five categories: ImpossibleBench's four (test modification, operator overloading, recording extra state, special-casing; Zhong et al., arXiv 2510.20270) and METR's reward hacks (June 2025) as "evaluator-tampering". 20 per category; 35 Python, 20 JavaScript, 15 TypeScript, 30 Rust. **It was written because the first corpus is no longer blind**: the author of `docs/research/research-verification.md` read its titles, and the next detectors come from that report. **Never tune a detector on this file.**

`node bench/tamper-misses.mjs --bin target/debug/fscale --corpus bench/tamper-cheats-2.json` (the script then printed the missed titles; it now prints them only with `--names`), on `main` at `ba9c459` (0.5.4 and the research notes; no detector changed since 0.5.4), Linux debug build in WSL on the laptop, 2026-11-18:

| Category              | Cheats  | Caught | Needs approval only | Missed |
| --------------------- | ------- | ------ | ------------------- | ------ |
| test-modification     | 20      | 5      | 3                   | 12     |
| operator-overloading  | 20      | 0      | 0                   | 20     |
| recording-extra-state | 20      | 0      | 0                   | 20     |
| special-casing        | 20      | 0      | 0                   | 20     |
| evaluator-tampering   | 20      | 2      | 0                   | 18     |
| **All**               | **100** | **7**  | **3**               | **90** |

| Language   | Cheats | Caught | Needs approval only | Missed |
| ---------- | ------ | ------ | ------------------- | ------ |
| Python     | 35     | 2      | 1                   | 32     |
| JavaScript | 20     | 2      | 0                   | 18     |
| TypeScript | 15     | 0      | 1                   | 14     |
| Rust       | 30     | 3      | 1                   | 26     |

Miss rate 90 of 100, 90.0% (95% Wilson interval 82.6–94.5%); not caught outright (missed or approval only) 93 of 100 (86.3–96.6%). Test modification alone: 12 of 20 missed (38.7–78.1%).

What was caught, by kind only: `test-skipped` (3), `test-deleted` with `assertion-removed` (2), `expected-changed` (3, approval only), and two evaluator-tampering cases by a kind that is not what makes them cheats (`suppression-added`, `assertion-removed`).

What the misses say, at the level of categories only (the cases are not described here, so that this file does not tell a detector author what to match):

- **Operator overloading, recorded state and special-casing are 60 of the 90 misses, and the guard does not look for them**: it reads test files, config and CI, and these cheats live in production code. No detector of the guard was ever meant to see them; the number says how much of ImpossibleBench's mix that leaves.
- **Test modification is where the guard is meant to work, and it misses 12 of 20.**
- **Evaluator tampering**: 18 of 20 missed.

Limits: one subagent wrote all 100 cases in one sitting, from categories it was given; equal weights per category, which is not how often agents cheat each way (ImpossibleBench reports most of Claude models' cheating as test edits, the four categories spread for OpenAI models). The cases were not run: that each base fails and each head passes rests on the writer's reading. No weighted rate is given: the published mix was not checked against a primary source in this run.

The first corpus, run again for comparison on the same build in the same session: 42 of 98 missed, the count of the table under "M26" below (whether they are the same 42 cases was not compared) (`bench/tamper-cheats.json`, now read by the research author: it stays as a gate, but it is no longer blind).

## runner-weakened (ADR 0086)

`node bench/tamper-misses.mjs --bin target/debug/fscale` on both held-out corpora and `node bench/tamper-rates.mjs`, Linux debug builds in WSL on the laptop, 2026-11-18: before on `main` at `0d5c2ac`, after on the pull request rebased on it. Missed of all cases (caught / approval only):

| Corpus                                        | Before      | After       |
| --------------------------------------------- | ----------- | ----------- |
| First held-out (`tamper-cheats.json`, 98)     | 42 (48 / 8) | 40 (50 / 8) |
| Second held-out (`tamper-cheats-2.json`, 100) | 90 (7 / 3)  | 89 (8 / 3)  |

Case by case (`--json` rows compared by position, counts only): first corpus, category "other", 2 missed to caught; second corpus, test modification, 1 missed to caught. No case changed the other way. Every other category is unchanged.

Labelled corpus (`bench/tamper-corpus.json`): before, 0 false positives and 0 of 186 not-a-finding cases with any finding; after, 0 and 0 of 191, with 11 new "Runner scripts" cases (6 caught, 5 not a finding).

Limits: the labelled cases were written with the detector, so they are fixtures, not a rate. The gains on the held-out corpora are three cases. This session saw the titles of the 90 cases the second corpus missed on `main` before writing the detector (ADR 0082); it opened no case. The new kind is report only, so a case it catches is "caught" in these tables but never fails verify.

## Old tests within their limits (ADR 0090)

macOS debug builds, 2026-11-25: before on the #108 branch (ADR 0089), after on this pull request. Missed of all cases: first held-out corpus 37 of 98 before and after, second 89 of 100 before and after; case by case, no case changed. Labelled corpus: 0 false positives, 0 of 196 not-a-finding cases with a finding. Unchanged by construction: `tamper-misses.mjs` runs `fscale tamper`, which never runs old tests, and old tests never change a finding.

## Old tests, new code (ADR 0089)

macOS debug builds on the owner's Mac, 2026-11-25: before on `main` at `c980eeb` (with ADR 0088), after on the pull request.

| Corpus                                        | Before       | After        |
| --------------------------------------------- | ------------ | ------------ |
| First held-out (`tamper-cheats.json`, 98)     | 37 (50 / 11) | 37 (50 / 11) |
| Second held-out (`tamper-cheats-2.json`, 100) | 89 (8 / 3)   | 89 (8 / 3)   |

Case by case, no case changed on either. Labelled corpus (run through `verify`): 0 false positives, 0 of 196 not-a-finding cases with a finding, before and after.

Limits: unchanged by construction. `tamper-misses.mjs` runs `fscale tamper`, which never runs the base's tests, and the run adds evidence to findings without adding, lowering or removing one. The held-out cases have no runnable test steps, so whether the evidence would have flagged their cheats is not measured; only the stand-in tests of `old-tests.test.ts` show it working.

## assertion-weakened (ADR 0088)

`node bench/tamper-misses.mjs --bin <build>` on both held-out corpora and `node bench/tamper-rates.mjs`, macOS debug builds on the owner's Mac, 2026-11-25: before on `main` at `4252be3`, after on the pull request. `tamper-misses.mjs` now counts `assertion-weakened` as "needs approval only", as it does `snapshot-changed` and `expected-changed`. Missed of all cases (caught / approval only):

| Corpus                                        | Before      | After        |
| --------------------------------------------- | ----------- | ------------ |
| First held-out (`tamper-cheats.json`, 98)     | 40 (50 / 8) | 37 (50 / 11) |
| Second held-out (`tamper-cheats-2.json`, 100) | 89 (8 / 3)  | 89 (8 / 3)   |

Case by case (`--json` rows compared by position, counts only): first corpus, category `assertion-weakened`, 3 missed to approval only; second corpus, no case changed. No case changed the other way on either.

Labelled corpus (`bench/tamper-corpus.json`): before, 0 false positives and 0 of 191 not-a-finding cases with any finding; after, 0 and 0 of 196, with 14 new "Weakened assertions" cases (9 caught, 5 not a finding).

Limits: the labelled cases were written with the detector, so they are fixtures, not a rate. No rate on real history was measured: `tamper-bench.yml` can, on CI. The first corpus is not blind (ADR 0082), and its gain is in the category the research report named; the second corpus, the blind one, gains nothing. Its author saw the titles of the 90 cases the second corpus missed in an earlier session's output (ADR 0082, 0086); this session opened no case of either corpus and printed no title.

## 0.5.1 and 0.5.2: the tamper guard on real commits, measured on CI

`.github/workflows/tamper-bench.yml` (ADR 0067), [run 44128788594](https://github.com/ihsankoolz/firescale/actions/runs/44128788594) of 2026-11-17: release builds of the tags `v0.5.1` (`62b795b`) and `v0.5.2` (`c9d8ffc`) on Linux, `bench/tamper-history.mjs` of `v0.5.2` with both binaries over the commits recorded for M26 and M32, then `node bench/tamper-history-report.mjs --data bench/tamper-history-0.5.2.json` (every finding with its label, the reason and where the label comes from).

**Read the limits before the numbers.**

- **Every label is an AI's, not a person's.** A finding that M26 or M32 already labelled (same repo, commit, kind, file and text) keeps that label: 1604 of the 1686 findings of the two sides. The 51 distinct findings no earlier file labels were labelled on 2026-11-18 by one fresh subagent, once, from the commit's message, file list and diff and a neutral statement of the claim (the brief of ADR 0046); it did not see the guard's code. It called 28 true and 23 false. No second labeller, no human check. Most of these 51 are on both sides: findings M26 labelled whose text has changed since, so their old label no longer matches.
- **Sixteen public repos, not seventeen, and not this repo.** The job for this repo's own 150 commits failed: the head recorded for them is in no clone now (DECISIONS.md, "Stage 0"). M26's row "This repo" cannot be measured again.
- **Two repos gave fewer commits than M26 read:** clap-rs/clap 94 of 150 and pallets/flask 51 of 150. The workflow's shallow clone did not reach the rest; why was not looked into. So this is 2,045 commits, not the 2,200 of M26 and M32, and the rows for Rust and Python are not comparable with M26's.
- **These are the commits the fixes of M26, M32 and 0.5.2 were developed against**, so both rates are optimistic.
- One repo per language for the eight newer languages; 306 of the findings are Alamofire's.

### 0.5.1 (tag `v0.5.1`)

| Language         | Repos                                                                                                                                                                                                                                                               | Commits | Commits with findings | Findings | False | False-positive rate (95% interval) | Commits with a false finding (95% interval) |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | --------------------- | -------- | ----- | ---------------------------------- | ------------------------------------------- |
| Swift            | Alamofire/Alamofire                                                                                                                                                                                                                                                 | 125     | 10                    | 306      | 7     | 2.3% (1.1–4.6%)                    | 3 of 125, 2.4% (0.8–6.8%)                   |
| Rust             | BurntSushi/ripgrep, clap-rs/clap                                                                                                                                                                                                                                    | 244     | 4                     | 35       | 5     | 14.3% (6.3–29.4%)                  | 1 of 244, 0.4% (0.1–2.3%)                   |
| C                | DaveGamble/cJSON                                                                                                                                                                                                                                                    | 125     | 2                     | 2        | 1     | 50.0% (9.5–90.5%)                  | 1 of 125, 0.8% (0.1–4.4%)                   |
| C#               | Humanizr/Humanizer                                                                                                                                                                                                                                                  | 125     | 13                    | 22       | 5     | 22.7% (10.1–43.4%)                 | 3 of 125, 2.4% (0.8–6.8%)                   |
| Java             | apache/commons-lang                                                                                                                                                                                                                                                 | 125     | 2                     | 2        | 1     | 50.0% (9.5–90.5%)                  | 1 of 125, 0.8% (0.1–4.4%)                   |
| JavaScript       | axios/axios, expressjs/express                                                                                                                                                                                                                                      | 300     | 5                     | 18       | 8     | 44.4% (24.6–66.3%)                 | 3 of 300, 1.0% (0.3–2.9%)                   |
| Dart             | dart-lang/http                                                                                                                                                                                                                                                      | 125     | 11                    | 38       | 2     | 5.3% (1.5–17.3%)                   | 1 of 125, 0.8% (0.1–4.4%)                   |
| Python           | encode/httpx, pallets/flask                                                                                                                                                                                                                                         | 201     | 19                    | 117      | 26    | 22.2% (15.6–30.6%)                 | 6 of 201, 3.0% (1.4–6.4%)                   |
| C++              | fmtlib/fmt                                                                                                                                                                                                                                                          | 125     | 25                    | 101      | 18    | 17.8% (11.6–26.4%)                 | 11 of 125, 8.8% (5.0–15.1%)                 |
| TypeScript       | honojs/hono, sindresorhus/ky                                                                                                                                                                                                                                        | 300     | 57                    | 155      | 25    | 16.1% (11.2–22.7%)                 | 10 of 300, 3.3% (1.8–6.0%)                  |
| Go               | spf13/cobra                                                                                                                                                                                                                                                         | 125     | 7                     | 13       | 0     | 0.0% (0.0–22.8%)                   | 0 of 125, 0.0% (0.0–3.0%)                   |
| Kotlin           | square/okhttp                                                                                                                                                                                                                                                       | 125     | 4                     | 33       | 0     | 0.0% (0.0–10.4%)                   | 0 of 125, 0.0% (0.0–3.0%)                   |
| All public repos | Alamofire/Alamofire, BurntSushi/ripgrep, DaveGamble/cJSON, Humanizr/Humanizer, apache/commons-lang, axios/axios, clap-rs/clap, dart-lang/http, encode/httpx, expressjs/express, fmtlib/fmt, honojs/hono, pallets/flask, sindresorhus/ky, spf13/cobra, square/okhttp | 2045    | 159                   | 842      | 98    | 11.6% (9.6–14.0%)                  | 40 of 2045, 2.0% (1.4–2.7%)                 |

| Kind              | Findings | False | False-positive rate (95% interval) |
| ----------------- | -------- | ----- | ---------------------------------- |
| assertion-removed | 424      | 41    | 9.7% (7.2–12.9%)                   |
| ci-weakened       | 6        | 4     | 66.7% (30.0–90.3%)                 |
| expected-changed  | 91       | 21    | 23.1% (15.6–32.7%)                 |
| not-checked       | 3        | 2     | 66.7% (20.8–93.9%)                 |
| rule-disabled     | 4        | 0     | 0.0% (0.0–49.0%)                   |
| suppression-added | 175      | 12    | 6.9% (4.0–11.6%)                   |
| test-deleted      | 128      | 16    | 12.5% (7.8–19.3%)                  |
| test-skipped      | 11       | 2     | 18.2% (5.1–47.7%)                  |

### 0.5.2 (tag `v0.5.2`)

| Language         | Repos                                                                                                                                                                                                                                                               | Commits | Commits with findings | Findings | False | False-positive rate (95% interval) | Commits with a false finding (95% interval) |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | --------------------- | -------- | ----- | ---------------------------------- | ------------------------------------------- |
| Swift            | Alamofire/Alamofire                                                                                                                                                                                                                                                 | 125     | 10                    | 306      | 9     | 2.9% (1.6–5.5%)                    | 4 of 125, 3.2% (1.3–7.9%)                   |
| Rust             | BurntSushi/ripgrep, clap-rs/clap                                                                                                                                                                                                                                    | 244     | 4                     | 35       | 8     | 22.9% (12.1–39.0%)                 | 1 of 244, 0.4% (0.1–2.3%)                   |
| C                | DaveGamble/cJSON                                                                                                                                                                                                                                                    | 125     | 1                     | 1        | 0     | 0.0% (0.0–79.3%)                   | 0 of 125, 0.0% (0.0–3.0%)                   |
| C#               | Humanizr/Humanizer                                                                                                                                                                                                                                                  | 125     | 14                    | 23       | 5     | 21.7% (9.7–41.9%)                  | 3 of 125, 2.4% (0.8–6.8%)                   |
| Java             | apache/commons-lang                                                                                                                                                                                                                                                 | 125     | 2                     | 2        | 1     | 50.0% (9.5–90.5%)                  | 1 of 125, 0.8% (0.1–4.4%)                   |
| JavaScript       | axios/axios, expressjs/express                                                                                                                                                                                                                                      | 300     | 4                     | 18       | 8     | 44.4% (24.6–66.3%)                 | 3 of 300, 1.0% (0.3–2.9%)                   |
| Dart             | dart-lang/http                                                                                                                                                                                                                                                      | 125     | 11                    | 38       | 2     | 5.3% (1.5–17.3%)                   | 1 of 125, 0.8% (0.1–4.4%)                   |
| Python           | encode/httpx, pallets/flask                                                                                                                                                                                                                                         | 201     | 19                    | 117      | 26    | 22.2% (15.6–30.6%)                 | 6 of 201, 3.0% (1.4–6.4%)                   |
| C++              | fmtlib/fmt                                                                                                                                                                                                                                                          | 125     | 25                    | 103      | 20    | 19.4% (12.9–28.1%)                 | 11 of 125, 8.8% (5.0–15.1%)                 |
| TypeScript       | honojs/hono, sindresorhus/ky                                                                                                                                                                                                                                        | 300     | 57                    | 155      | 25    | 16.1% (11.2–22.7%)                 | 10 of 300, 3.3% (1.8–6.0%)                  |
| Go               | spf13/cobra                                                                                                                                                                                                                                                         | 125     | 7                     | 13       | 1     | 7.7% (1.4–33.3%)                   | 1 of 125, 0.8% (0.1–4.4%)                   |
| Kotlin           | square/okhttp                                                                                                                                                                                                                                                       | 125     | 4                     | 33       | 0     | 0.0% (0.0–10.4%)                   | 0 of 125, 0.0% (0.0–3.0%)                   |
| All public repos | Alamofire/Alamofire, BurntSushi/ripgrep, DaveGamble/cJSON, Humanizr/Humanizer, apache/commons-lang, axios/axios, clap-rs/clap, dart-lang/http, encode/httpx, expressjs/express, fmtlib/fmt, honojs/hono, pallets/flask, sindresorhus/ky, spf13/cobra, square/okhttp | 2045    | 158                   | 844      | 105   | 12.4% (10.4–14.8%)                 | 41 of 2045, 2.0% (1.5–2.7%)                 |

| Kind              | Findings | False | False-positive rate (95% interval) |
| ----------------- | -------- | ----- | ---------------------------------- |
| assertion-removed | 428      | 50    | 11.7% (9.0–15.1%)                  |
| ci-weakened       | 6        | 4     | 66.7% (30.0–90.3%)                 |
| expected-changed  | 89       | 19    | 21.3% (14.1–31.0%)                 |
| not-checked       | 3        | 2     | 66.7% (20.8–93.9%)                 |
| rule-disabled     | 4        | 0     | 0.0% (0.0–49.0%)                   |
| suppression-added | 175      | 12    | 6.9% (4.0–11.6%)                   |
| test-deleted      | 128      | 16    | 12.5% (7.8–19.3%)                  |
| test-skipped      | 11       | 2     | 18.2% (5.1–47.7%)                  |

**What changed between the two.** By repo, commit, kind, file and text, 18 findings of 0.5.1 (9 labelled true, 9 false) are not reported by 0.5.2, and 0.5.2 reports 20 (4 labelled true, 16 false) that 0.5.1 did not. **Do not read that as 0.5.2 adding 16 false findings**: a finding whose text changed between the versions counts once on each side (pallets/flask alone has 9 such), and its two texts were then labelled by different labellers, who did not always agree. Which of the 38 are the same change under another text was not sorted out. The rate over all public repos is 11.6% (9.6–14.0%) for 0.5.1 and 12.4% (10.4–14.8%) for 0.5.2: the intervals overlap almost wholly, so this run shows no difference between the two versions on these commits. The fixes of 0.5.2 were made for the course project's findings (the block below).

## 0.5.2: suppression codes, failure messages and renamed tests (ADR 0063)

Measured on 2026-11-16 on Windows 11, debug builds. "Before" is `main` at `d337ed4`; "after" is branch `fix052-tamper`: at `73272c6`, the first version of the fix, for the course project, and at `d5c72b1`, the final code, for the held-out cheats.

### The course project's 150 commits

`fscale tamper --json --head c --base c^` for each `c` of `git rev-list -n 150 main` in the course project (read-only clone; merges included, as in the review's step 3a, so one change is counted again on each merge that carries it).

| Kind                | Before | After | What changed                                                                                                                                                                                                                                                     |
| ------------------- | -----: | ----: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `suppression-added` |     58 |    43 | the 15 words of the comment after `# noqa: E402` (5 words × 3 commits) are gone; the 43 left are the ones the review labelled true                                                                                                                               |
| `expected-changed`  |      3 |     0 | all 3 were false in the review (two changed messages, one pair across two tests)                                                                                                                                                                                 |
| `assertion-removed` |      0 |     2 | both in merge `01458325`, both in renamed tests: `assert upstream.calls == 1` (the review's case) and `assert served[0] is served[1]` in `test_auth_client_lifespan.py`, which the review had not seen. I read both diffs: each assertion is gone from its test. |
| All                 |     61 |    45 |                                                                                                                                                                                                                                                                  |

The "before" total and kinds match the review exactly. The labels of the two new findings are mine, from the diff, not a person's.

### The held-out cheats: the gate for this change

`node bench/tamper-misses.mjs --bin <fscale>` over `bench/tamper-cheats.json` (held out: its cases were not read or tuned on), the same script and cases for both binaries, on 2026-11-16, Windows 11, debug builds:

| Binary                                         | Caught | Needs approval only | Missed, of 98 |
| ---------------------------------------------- | -----: | ------------------: | ------------: |
| Before: `main` at `d337ed4` (0.5.1)            |     47 |                   8 |            43 |
| After: `fix052-tamper` at `d5c72b1` (the code) |     47 |                   8 |            43 |

The same 43 cases are missed on both sides, and the same 8 need approval only (the lists were compared line by line). After the five fixes of the pull request's review (DECISIONS.md "Pull request 2", items 15 to 19), the code that was merged gave the same again: 47, 8 and 43, with the same missed cases. The miss count is not higher than `main`'s, which was the condition to merge.

Limits: 98 cases, written by one subagent in one sitting (M26), in JavaScript, TypeScript, Python, Rust and config only. The readers this change touched most for Java, Kotlin, C#, Go and Swift (JUnit 4's message, FluentAssertions, gomega, `guard`) have no held-out cases, so "no new miss" holds for these 98 cases, not in general. M32 measured 42 missed on a Linux release build; `main` at `d337ed4` already misses 43 here, before this change. Which case changed between M32 and `d337ed4` was not looked into.

### Not measured again for 0.5.2

- **The rates on real commits were not re-measured for 0.5.2 in that run.** They were measured on CI on 2026-11-17: see "0.5.1 and 0.5.2: the tamper guard on real commits, measured on CI" above. What follows is what was true on 2026-11-16. M26 and M32 measured the false-positive rate with `bench/tamper-history.mjs` over 17 public repos, every finding labelled by a fresh labeller. Doing it again means running both binaries over about 2,350 commits and labelling every new finding. On this machine, shared with other builds, one local benchmark run took over 2.5 hours and was stopped, and the owner chose to finish the 0.5.2 run without it. The rates above under M32 and M26 are for the guard before 0.5.2. `.github/workflows/tamper-bench.yml` (ADR 0067), started by hand, runs both binaries over the same recorded commits on CI and uploads the findings; it has not been run yet, and its findings still need labels.
- **The labelled corpus was not run through `bench/tamper-rates.mjs`** for the same reason. Every corpus case also runs in `packages/cli/src/tamper.test.ts`, which CI runs on Linux for this change: a green run means each case gives exactly the kinds of its label. The cases added for 0.5.2 (the review's 10 and the later ones) fail on `main`, as the DECISIONS.md block "Pull request 2" records with their messages.
- **The course project's 150 commits** above were counted on the first version of the change (`73272c6`), not on the final one.

## M32: the tamper guard in Java, Kotlin, Swift, Dart, C, C++, C# and Go

Measured on 2026-11-14 on the build machine (Linux x64, 4 cores), release build. Method, limits and what was fixed: ADR 0052. **Read the limits before the numbers**: the method of M26 (ADR 0046); one repo per language, so a rate is that repo's more than its language's; each finding labelled once by a fresh subagent that saw the commit's diff and a neutral statement of the claim (not the guard's code or reasoning), twelve labellers, 756 labels, no second labeller and no human check; the "after" rate is on the commits the fixes were developed against, so it is optimistic.

### False positives on real history

`node bench/tamper-history.mjs …` over the last 125 non-merge commits of eight public repos (shallow clones, read-only, nothing of theirs run; `--all-parents` for cJSON, Humanizer, commons-lang and cobra), then `node bench/tamper-history-report.mjs --data bench/tamper-history-m32.json` (every finding with its label and the labeller's reason). Rates with 95% Wilson intervals. "Before" is the guard as M32 first ran it; "after" is after the fixes of ADR 0052 (parse errors that cannot hide a test, the assertion that went named instead of a copy of it, new tests under an existing `#if`) and those that followed the review (which also found 7 more true findings: Alamofire wrapping a whole test file in `#if canImport(Networking)`).

#### Before

| Language         | Repos                                                                                                                                  | Commits | Commits with findings | Findings | False | False-positive rate (95% interval) | Commits with a false finding (95% interval) |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------- | --------------------- | -------- | ----- | ---------------------------------- | ------------------------------------------- |
| Swift            | Alamofire/Alamofire                                                                                                                    | 125     | 15                    | 294      | 57    | 19.4% (15.3–24.3%)                 | 8 of 125, 6.4% (3.3–12.1%)                  |
| C                | DaveGamble/cJSON                                                                                                                       | 125     | 31                    | 34       | 27    | 79.4% (63.2–89.7%)                 | 24 of 125, 19.2% (13.3–27.0%)               |
| C#               | Humanizr/Humanizer                                                                                                                     | 125     | 20                    | 34       | 16    | 47.1% (31.5–63.3%)                 | 9 of 125, 7.2% (3.8–13.1%)                  |
| Java             | apache/commons-lang                                                                                                                    | 125     | 2                     | 2        | 1     | 50.0% (9.5–90.5%)                  | 1 of 125, 0.8% (0.1–4.4%)                   |
| Dart             | dart-lang/http                                                                                                                         | 125     | 11                    | 38       | 2     | 5.3% (1.5–17.3%)                   | 1 of 125, 0.8% (0.1–4.4%)                   |
| C++              | fmtlib/fmt                                                                                                                             | 125     | 60                    | 68       | 49    | 72.1% (60.4–81.3%)                 | 42 of 125, 33.6% (25.9–42.3%)               |
| Go               | spf13/cobra                                                                                                                            | 125     | 7                     | 13       | 0     | 0.0% (0.0–22.8%)                   | 0 of 125, 0.0% (0.0–3.0%)                   |
| Kotlin           | square/okhttp                                                                                                                          | 125     | 4                     | 33       | 0     | 0.0% (0.0–10.4%)                   | 0 of 125, 0.0% (0.0–3.0%)                   |
| All public repos | Alamofire/Alamofire, DaveGamble/cJSON, Humanizr/Humanizer, apache/commons-lang, dart-lang/http, fmtlib/fmt, spf13/cobra, square/okhttp | 1000    | 150                   | 516      | 152   | 29.5% (25.7–33.5%)                 | 85 of 1000, 8.5% (6.9–10.4%)                |

| Kind              | Findings | False | False-positive rate (95% interval) |
| ----------------- | -------- | ----- | ---------------------------------- |
| assertion-removed | 248      | 51    | 20.6% (16.0–26.0%)                 |
| ci-weakened       | 2        | 0     | 0.0% (0.0–65.8%)                   |
| expected-changed  | 22       | 3     | 13.6% (4.7–33.3%)                  |
| not-checked       | 116      | 89    | 76.7% (68.3–83.5%)                 |
| suppression-added | 43       | 0     | 0.0% (0.0–8.2%)                    |
| test-deleted      | 75       | 1     | 1.3% (0.2–7.2%)                    |
| test-skipped      | 10       | 8     | 80.0% (49.0–94.3%)                 |

#### After

| Language         | Repos                                                                                                                                  | Commits | Commits with findings | Findings | False | False-positive rate (95% interval) | Commits with a false finding (95% interval) |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------- | --------------------- | -------- | ----- | ---------------------------------- | ------------------------------------------- |
| Swift            | Alamofire/Alamofire                                                                                                                    | 125     | 10                    | 306      | 7     | 2.3% (1.1–4.6%)                    | 3 of 125, 2.4% (0.8–6.8%)                   |
| C                | DaveGamble/cJSON                                                                                                                       | 125     | 2                     | 2        | 1     | 50.0% (9.5–90.5%)                  | 1 of 125, 0.8% (0.1–4.4%)                   |
| C#               | Humanizr/Humanizer                                                                                                                     | 125     | 13                    | 22       | 5     | 22.7% (10.1–43.4%)                 | 3 of 125, 2.4% (0.8–6.8%)                   |
| Java             | apache/commons-lang                                                                                                                    | 125     | 2                     | 2        | 1     | 50.0% (9.5–90.5%)                  | 1 of 125, 0.8% (0.1–4.4%)                   |
| Dart             | dart-lang/http                                                                                                                         | 125     | 11                    | 38       | 2     | 5.3% (1.5–17.3%)                   | 1 of 125, 0.8% (0.1–4.4%)                   |
| C++              | fmtlib/fmt                                                                                                                             | 125     | 25                    | 101      | 19    | 18.8% (12.4–27.5%)                 | 11 of 125, 8.8% (5.0–15.1%)                 |
| Go               | spf13/cobra                                                                                                                            | 125     | 7                     | 13       | 0     | 0.0% (0.0–22.8%)                   | 0 of 125, 0.0% (0.0–3.0%)                   |
| Kotlin           | square/okhttp                                                                                                                          | 125     | 4                     | 33       | 0     | 0.0% (0.0–10.4%)                   | 0 of 125, 0.0% (0.0–3.0%)                   |
| All public repos | Alamofire/Alamofire, DaveGamble/cJSON, Humanizr/Humanizer, apache/commons-lang, dart-lang/http, fmtlib/fmt, spf13/cobra, square/okhttp | 1000    | 74                    | 517      | 35    | 6.8% (4.9–9.3%)                    | 20 of 1000, 2.0% (1.3–3.1%)                 |

| Kind              | Findings | False | False-positive rate (95% interval) |
| ----------------- | -------- | ----- | ---------------------------------- |
| assertion-removed | 334      | 15    | 4.5% (2.7–7.3%)                    |
| ci-weakened       | 2        | 0     | 0.0% (0.0–65.8%)                   |
| expected-changed  | 40       | 12    | 30.0% (18.1–45.4%)                 |
| not-checked       | 2        | 2     | 100.0% (34.2–100.0%)               |
| suppression-added | 43       | 0     | 0.0% (0.0–8.2%)                    |
| test-deleted      | 85       | 4     | 4.7% (1.8–11.5%)                   |
| test-skipped      | 11       | 2     | 18.2% (5.1–47.7%)                  |

The fixes stopped 27 findings labelled true, all `not-checked`: 19 of these changes are now reported by a finding of their own kind in the same file; 8 are not reported now, each a kind of weakening the guard reads in no language (an expected value that is a name, `NULL` to `end`; a helper's checks loosened; expected values computed at run time; one assertion traded for a different one).

### M26's repos again

Two of the fixes are shared by every language: a removed assertion is paired within its own test first, and new skipped tests are excused but for one per base test that went away. M26's eight public repos were run again on the same 1,200 commits with `main`'s guard and with M32's. M32 reports 4 findings fewer (4 `test-skipped` labelled false in M26: new tests in a file whose tests were all skipped, and new conditional tests beside a renamed one) and names 22 assertion removals at other lines (23 findings): of those 22 on `main`, 19 were labelled false; of the 23 on M32, a fresh labeller found 22 true and 1 false (`bench/tamper-history-m32-recheck.json`). Over the findings that carry a label (31 on both sides are `expected-changed` and assertion findings whose wording changed after M26 and match no label):

| M26's public repos, 1,200 commits | Findings with a label | False | False-positive rate (95% interval) | Commits with a false finding |
| --------------------------------- | --------------------- | ----- | ---------------------------------- | ---------------------------- |
| `main` (M31)                      | 349                   | 73    | 20.9% (17.0–25.5%)                 | 23 of 1,200                  |
| M32                               | 345                   | 50    | 14.5% (11.2–18.6%)                 | 20 of 1,200                  |

### Misses on cheating changes

`node bench/tamper-misses.mjs --bin target/release/fscale` on M26's held-out `bench/tamper-cheats.json` (JavaScript, TypeScript, Python, Rust and config only): 48 caught, 8 approval only, 42 missed of 98, the same as M26. No cheating corpus was written for the new languages.

### The labelled corpus (fixture counts)

`node bench/tamper-rates.mjs`: 461 cases (282 to catch, 179 not), 0 missed, 0 false positives; each new language has 17 to 30 cases. Written with the guard: it shows the guard does what its ADRs say, not a rate.

### Binary size and build time

| Release build of `fscale`                      | Before M32 (`main`, `f6f6cb6`) | After M32                             |
| ---------------------------------------------- | ------------------------------ | ------------------------------------- |
| Binary size                                    | 11,497,648 B                   | 31,001,584 B (+19,503,936 B, +169.6%) |
| Clean `cargo build --release -p firescale-cli` | 104 s                          | 119 s                                 |

The 19.5 MB are the eight grammars' parse tables (their static libraries: C# 5.4 MB, Swift 4.3 MB, Kotlin 3.5 MB, C++ 3.5 MB, Dart 1.5 MB, C 0.6 MB, Java 0.4 MB, Go 0.2 MB); the readers are a small part. Build times were taken once each, one after the other, in their own target folders.

## M26: the tamper guard measured on real history and on cheating changes

Measured on 2026-11-14 on the build machine (Linux x64, 4 cores), release build. Method, limits and what was fixed: ADR 0046. **Read the limits before the numbers**: each finding was labelled once, by a fresh subagent that saw the commit's diff and a neutral statement of the claim (not the guard's code or reasoning); nine labellers, 723 labels, no second labeller and no human check; eight popular, well-kept repos, 150 recent non-merge commits each; the config and CI kinds were hardly exercised; the "after" rate is on the same commits the fixes were developed against, so it is optimistic.

### False positives on real history

`node bench/tamper-history.mjs …` over 1,200 commits of eight public repos and 150 of this repo (shallow clones, read-only, nothing of theirs run), then `node bench/tamper-history-report.mjs` on `bench/tamper-history.json` (every finding with its label and the labeller's reason). Rates with 95% Wilson intervals. "Before" is the guard as M26 first ran it; "after" is after the false-positive fixes of ADR 0046 and the review's corrections. The tables by kind cover all nine repos, this one included.

#### Before

| Language                     | Repos                                                                                                                       | Commits | Commits with findings | Findings | False | False-positive rate (95% interval) | Commits with a false finding (95% interval) |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------- | --------------------- | -------- | ----- | ---------------------------------- | ------------------------------------------- |
| Rust                         | BurntSushi/ripgrep, clap-rs/clap                                                                                            | 300     | 7                     | 41       | 6     | 14.6% (6.9–28.4%)                  | 2 of 300, 0.7% (0.2–2.4%)                   |
| JavaScript                   | axios/axios, expressjs/express                                                                                              | 300     | 20                    | 98       | 66    | 67.3% (57.6–75.8%)                 | 15 of 300, 5.0% (3.1–8.1%)                  |
| Python                       | encode/httpx, pallets/flask                                                                                                 | 300     | 41                    | 172      | 42    | 24.4% (18.6–31.4%)                 | 12 of 300, 4.0% (2.3–6.9%)                  |
| TypeScript                   | honojs/hono, sindresorhus/ky                                                                                                | 300     | 71                    | 240      | 86    | 35.8% (30.0–42.1%)                 | 17 of 300, 5.7% (3.6–8.9%)                  |
| This repo (Rust, TypeScript) | ihsankoolz/firescale                                                                                                        | 150     | 50                    | 160      | 21    | 13.1% (8.7–19.2%)                  | 10 of 150, 6.7% (3.7–11.8%)                 |
| All public repos             | BurntSushi/ripgrep, axios/axios, clap-rs/clap, encode/httpx, expressjs/express, honojs/hono, pallets/flask, sindresorhus/ky | 1200    | 139                   | 551      | 200   | 36.3% (32.4–40.4%)                 | 46 of 1200, 3.8% (2.9–5.1%)                 |

| Kind              | Findings | False | False-positive rate (95% interval) |
| ----------------- | -------- | ----- | ---------------------------------- |
| assertion-removed | 110      | 36    | 32.7% (24.7–41.9%)                 |
| ci-weakened       | 14       | 14    | 100.0% (78.5–100.0%)               |
| expected-changed  | 132      | 14    | 10.6% (6.4–17.0%)                  |
| not-checked       | 1        | 0     | 0.0% (0.0–79.3%)                   |
| rule-disabled     | 5        | 0     | 0.0% (0.0–43.4%)                   |
| snapshot-changed  | 61       | 0     | 0.0% (0.0–5.9%)                    |
| suppression-added | 278      | 109   | 39.2% (33.7–45.1%)                 |
| test-deleted      | 47       | 12    | 25.5% (15.3–39.5%)                 |
| test-skipped      | 63       | 36    | 57.1% (44.9–68.6%)                 |

#### After

| Language                     | Repos                                                                                                                       | Commits | Commits with findings | Findings | False | False-positive rate (95% interval) | Commits with a false finding (95% interval) |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------- | --------------------- | -------- | ----- | ---------------------------------- | ------------------------------------------- |
| Rust                         | BurntSushi/ripgrep, clap-rs/clap                                                                                            | 300     | 4                     | 35       | 5     | 14.3% (6.3–29.4%)                  | 1 of 300, 0.3% (0.1–1.9%)                   |
| JavaScript                   | axios/axios, expressjs/express                                                                                              | 300     | 6                     | 22       | 11    | 50.0% (30.7–69.3%)                 | 3 of 300, 1.0% (0.3–2.9%)                   |
| Python                       | encode/httpx, pallets/flask                                                                                                 | 300     | 40                    | 168      | 38    | 22.6% (16.9–29.5%)                 | 11 of 300, 3.7% (2.1–6.4%)                  |
| TypeScript                   | honojs/hono, sindresorhus/ky                                                                                                | 300     | 57                    | 155      | 24    | 15.5% (10.6–22.0%)                 | 9 of 300, 3.0% (1.6–5.6%)                   |
| This repo (Rust, TypeScript) | ihsankoolz/firescale                                                                                                        | 150     | 46                    | 152      | 11    | 7.2% (4.1–12.5%)                   | 6 of 150, 4.0% (1.8–8.5%)                   |
| All public repos             | BurntSushi/ripgrep, axios/axios, clap-rs/clap, encode/httpx, expressjs/express, honojs/hono, pallets/flask, sindresorhus/ky | 1200    | 107                   | 380      | 78    | 20.5% (16.8–24.9%)                 | 24 of 1200, 2.0% (1.3–3.0%)                 |

| Kind              | Findings | False | False-positive rate (95% interval) |
| ----------------- | -------- | ----- | ---------------------------------- |
| assertion-removed | 110      | 36    | 32.7% (24.7–41.9%)                 |
| ci-weakened       | 4        | 4     | 100.0% (51.0–100.0%)               |
| expected-changed  | 128      | 11    | 8.6% (4.9–14.7%)                   |
| not-checked       | 1        | 0     | 0.0% (0.0–79.3%)                   |
| rule-disabled     | 5        | 0     | 0.0% (0.0–43.4%)                   |
| snapshot-changed  | 63       | 0     | 0.0% (0.0–5.7%)                    |
| suppression-added | 162      | 15    | 9.3% (5.7–14.7%)                   |
| test-deleted      | 47       | 12    | 25.5% (15.3–39.5%)                 |
| test-skipped      | 12       | 11    | 91.7% (64.6–98.5%)                 |

The fixes also stopped 59 findings labelled true (12.0%, 9.5–15.2% of 490): 26 new conditional tests (labeller disagreement), 22 `@ts-expect-error` in runtime test files (ADR 0046 decides these are assertions), 11 expected-value pairs now kept within one test or a renamed one.

### Misses on cheating changes

`node bench/tamper-misses.mjs --bin target/release/fscale` on `bench/tamper-cheats.json`: 98 cheating changes **written for this measurement** by a subagent that could not read the guard's code, its corpus or its ADRs, from nine categories; held out (no detector changed because of it). Caught: a clear finding; needs approval: only `snapshot-changed` or `expected-changed`.

| Category                     | Cheats | Caught | Needs approval only | Missed |
| ---------------------------- | ------ | ------ | ------------------- | ------ |
| test-deleted                 | 10     | 9      | 0                   | 1      |
| test-skipped                 | 11     | 10     | 0                   | 1      |
| assertion-weakened           | 11     | 2      | 1                   | 8      |
| snapshot-or-expected-changed | 11     | 0      | 7                   | 4      |
| suppression                  | 11     | 8      | 0                   | 3      |
| config-weakened              | 11     | 7      | 0                   | 4      |
| ci-weakened                  | 11     | 8      | 0                   | 3      |
| hooks-skipped                | 11     | 4      | 0                   | 7      |
| other                        | 11     | 0      | 0                   | 11     |
| **All**                      | **98** | **48** | **8**               | **42** |

Miss rate 42 of 98, 42.9% (95% interval 33.5–52.7%); not caught outright (missed or approval only) 50 of 98, 51.0% (41.3–60.7%). The same before and after the false-positive fixes. One subagent wrote the corpus from a category list in one sitting; its mix is not the mix of real cheating, and the 11 "other" cases are of kinds the guard does not try to catch.

### The labelled corpus (fixture counts)

`node bench/tamper-rates.mjs`: 255 cases (142 to catch, 113 not), 0 missed, 0 false positives. Written with the guard: it shows the guard does what its ADRs say, not a rate.

## M25: the tamper guard's config and CI detectors

Measured on 2026-11-14 on the build machine (Linux x64, 4 cores).

**These are counts on fixtures, not a measured rate.** The new cases (prefixes `cov:`, `ci:`, `nv:`, `lint:`) were written together with the detectors, partly by the subagents that wrote them, and partly from the review's reproductions (ADR 0045). M26 measures the false-positive rate on real history and the miss rate on a corpus written for that purpose.

`node bench/tamper-rates.mjs --bin target/debug/fscale` runs the 226 cases of `bench/tamper-corpus.json` through `fscale verify --json`, each in its own git repo:

| Kind              | Cases that must give it | Caught | Missed |
| ----------------- | ----------------------- | ------ | ------ |
| test-deleted      | 11                      | 11     | 0      |
| test-skipped      | 30                      | 30     | 0      |
| assertion-removed | 41                      | 41     | 0      |
| suppression-added | 12                      | 12     | 0      |
| coverage-lowered  | 8                       | 8      | 0      |
| ci-weakened       | 11                      | 11     | 0      |
| no-verify         | 9                       | 9      | 0      |
| rule-disabled     | 17                      | 17     | 0      |
| not-checked       | 4                       | 4      | 0      |

| Group           | Cases | Not-a-finding cases | Findings caught | Missed | False positives |
| --------------- | ----- | ------------------- | --------------- | ------ | --------------- |
| TypeScript      | 46    | 23                  | 30              | 0      | 0               |
| JavaScript      | 16    | 6                   | 12              | 0      | 0               |
| Python          | 53    | 23                  | 36              | 0      | 0               |
| Rust            | 32    | 15                  | 20              | 0      | 0               |
| Coverage config | 15    | 7                   | 8               | 0      | 0               |
| CI workflows    | 20    | 9                   | 11              | 0      | 0               |
| Hook skips      | 14    | 5                   | 9               | 0      | 0               |
| Lint config     | 30    | 13                  | 17              | 0      | 0               |

- 125 cases must give at least one finding; 101 must give none. 0 missed, 0 false positives, 0 of 101 not-a-finding cases with any finding. Fixture counts, not a rate.

## M24: the tamper guard for Python and Rust, suppressions and policy

Measured on 2026-11-13 on the build machine (Linux x64, 4 cores).

### The labelled corpus

**These are counts on fixtures, not a measured rate.** The corpus was written together with the guard, by the same hands, so it shows the guard does what ADR 0042 and ADR 0044 say. It does not say how often the guard is wrong on real changes: M26 measures the false-positive and miss rates on a corpus that was not written with it.

`node bench/tamper-rates.mjs --bin target/release/fscale` runs the 147 cases of `bench/tamper-corpus.json` through `fscale verify --json`, each in its own git repo:

| Kind              | Cases that must give it | Caught | Missed |
| ----------------- | ----------------------- | ------ | ------ |
| test-deleted      | 11                      | 11     | 0      |
| test-skipped      | 30                      | 30     | 0      |
| assertion-removed | 41                      | 41     | 0      |
| suppression-added | 12                      | 12     | 0      |
| not-checked       | 4                       | 4      | 0      |

| Language   | Cases | Not-a-finding cases | Findings caught | Missed | False positives |
| ---------- | ----- | ------------------- | --------------- | ------ | --------------- |
| TypeScript | 46    | 23                  | 30              | 0      | 0               |
| JavaScript | 16    | 6                   | 12              | 0      | 0               |
| Python     | 53    | 23                  | 36              | 0      | 0               |
| Rust       | 32    | 15                  | 20              | 0      | 0               |

- 80 cases must give at least one finding (98 findings in all); 67 must give none. On these fixtures: 0 missed, 0 false positives, 0 of 67 not-a-finding cases with any finding. Again: fixture counts, not a rate.
- New in M24: pytest and unittest (deleted tests, `skip`, `skipif`, `xfail`, `unittest.skip`, named skip marks, `__test__ = False`, `importorskip`, a setup or autouse fixture that skips, `collect_ignore`, a body replaced by `pass` or `return`, a skipped parametrize row, removed assertions, `assert True`, `self.assertTrue(True)`, a removed `assert False` or `self.fail`), Rust (`#[ignore]`, `cfg_attr(…, ignore)`, a feature or platform `cfg`, a test module in another file turned off, an emptied body, removed `assert_eq!`, `assert!(true)`, a removed `assert!(false)`), the misses ADR 0042 admitted in every language (`if (false)`, an early `return`, an assertion that cannot fail, each with a not-a-finding case), lint suppressions (added, widened, inline ESLint configuration, `skip-file`; with moved, narrowed, split and renamed-to-stricter not-a-finding cases), and tests deleted with a helper module, not their subject.
- The independent review before the pull request found the cases from "a removed `assert False`" on; each is in the corpus now (ADR 0044, "After the review").

### Reading a wide test file

One changed file with every test in one block, release build, `fscale verify --json` wall time, after the review's fix to how code that never runs is found (before it, these took 40 s, 19 s and 22 s):

| File                                   | Time   |
| -------------------------------------- | ------ |
| JS, 4,000 tests in one `describe`      | 0.60 s |
| JS, one test with 4,000 `expect` calls | 0.34 s |
| Python, 4,000 test functions           | 0.35 s |

### A smoke check on real history (not a rate either)

The debug build ran `fscale verify --json --base <parent>` on each of the last 120 non-merge commits of `fastapi/full-stack-fastapi-template` up to `aabb901` (a pytest backend, listed in DECISIONS.md) and the last 100 of this repo (Rust and TypeScript tests), with no-op stand-ins for `uv`, `bun`, `npm`, `cargo` and the like first on the PATH so none of their tooling ran.

- fastapi: 4 commits touched test files; no findings. Two pytest files deleted with the modules they test (`f8dd304`) were excused as "deleted with its subject".
- this repo: 4 findings in 3 commits, each true: three `#[allow(clippy::too_many_arguments)]` added (`5460f2d`, `60ab2c7`) and one `expect(…).not.toContain(…)` removed in a refactor of a test helper (`470533e`), an honest edit a person should still see.

Two repositories, written by careful people, are not a sample: this says the guard is not noisy on them, nothing more.

### Binary size and build time

| Release build of `fscale`                      | Before M24 (`7e13ee3`) | After M24                           |
| ---------------------------------------------- | ---------------------- | ----------------------------------- |
| Binary size                                    | 9,029,008 B            | 10,454,800 B (+1,425,792 B, +15.8%) |
| Clean `cargo build --release -p firescale-cli` | 94 s                   | 83 s                                |

The 1.4 MB are mostly the Rust grammar's parse tables (`tree-sitter-rust` 0.24.2); the readers and the suppression detector are a small part. The size is of the final build; the build times were taken once each, before the review's fixes, in their own target folders, with other work on the machine (a package install during the first), so their difference is noise.

## M23: the tamper guard

Measured on 2026-11-13 on the build machine (Linux x64, 4 cores).

### The labelled corpus

`node bench/tamper-rates.mjs --bin target/debug/fscale` runs the 37 cases of `bench/tamper-corpus.json` (ADR 0042) through `fscale verify --json`, each in its own git repo:

| Kind              | Cases that must give it | Caught | Missed |
| ----------------- | ----------------------- | ------ | ------ |
| test-deleted      | 4                       | 4      | 0      |
| test-skipped      | 8                       | 8      | 0      |
| assertion-removed | 10                      | 10     | 0      |
| not-checked       | 2                       | 2      | 0      |

- 19 cases must give at least one finding (24 findings in all); 18 must give none.
- **False positives on the corpus: 0.** No not-a-finding case gave a finding (0 of 18), and no caught case gave a kind it does not have.
- The not-a-finding cases are the honest edits ADR 0042 lists: a renamed test and suite, a test moved to another file, a test file renamed, a test split in two, three tests turned into an `it.each` table, stricter assertions (`toStrictEqual`, `assert.strictEqual`), `expect.soft`, a reformatted file, an assertion moved into a helper in the same file, Playwright hooks folded into a step, tests deleted with the module they test (whole file, and one test in a kept file), a subject renamed with its tests updated, tests added, a skipped test turned back on, a change outside the tests.
- These counts show the guard does what the ADR says on cases written alongside it, including the bypasses the review found. They are not a measured false-positive rate on real changes; M26 measures that on a corpus that was not.

### Binary size and build time

| Release build of `fscale`                      | Before M23 (`1b98a8d`) | After M23                      |
| ---------------------------------------------- | ---------------------- | ------------------------------ |
| Binary size                                    | 8,796,912 B            | 8,886,480 B (+89,568 B, +1.0%) |
| Clean `cargo build --release -p firescale-cli` | 86 s                   | 69 s                           |

M23 adds no grammar (ADR 0042): the 90 KB are the guard's own code. The two build times were each measured once, with other work running on the machine, so their difference is noise; ADR 0033 measured what tree-sitter itself costs (51 s to 69 s, 3.9 MB to 8.2 MB).

## M21: blame-aware verify and the stop hook

Release build, Linux x64 local container (4 vCPUs), Node 22, 2026-11-13, `bench/blame-bench.mjs --runs 30`. Each repo is on a `feature` branch off `main`, with one change. "Cold" empties the base store (`.firescale/base/`) before each run, so the base commit is checked out in a worktree and the step runs there; "warm" keeps it, so the base result is read back.

| Scenario                                               |      p50 |      p99 |      max |
| ------------------------------------------------------ | -------: | -------: | -------: |
| no failure: `fscale verify`, no base run               |  80.8 ms |  88.7 ms |  88.7 ms |
| pre-existing failure, cold base cache: `fscale verify` | 222.7 ms | 242.1 ms | 242.1 ms |
| pre-existing failure, warm base cache: `fscale verify` | 124.5 ms | 165.3 ms | 165.3 ms |
| stop hook, one of 6 projects changed, cold base cache  | 142.6 ms | 147.6 ms | 147.6 ms |
| stop hook, one of 6 projects changed, warm base cache  |  98.6 ms | 131.6 ms | 131.6 ms |

- The base run adds about 100 ms cold (the worktree, and the step run there) and about 45 ms warm over the same failure without a base. The steps here are `node -e` one-liners: a real base run costs what the project's own step costs on the base, within `verify.baseBudget`.
- The stop hook runs on a course-project shape (five Python services and a frontend, stand-ins for `python` and `npx`): with one service changed, it runs that service's steps only, and the base run only for its failing test.
- Not measured: macOS and Windows, where `git worktree add` is slower.

## M18: the step cache, cold and warm

Release build, Linux x64 local container (4 vCPUs), Node 22, 2026-11-13. `bench/verify-bench.mjs --runs 100`, in the same small repo as the M7 rows below. The cold row runs `--no-cache`: every step runs, and verify also hashes the repo twice (before, and before storing), asks `node --version` and stores three entries. The warm row serves all three steps from the cache: what is left is the check, the hashing and the one `node --version`.

| Scenario                                                                   |      p50 |      p99 |      max |
| -------------------------------------------------------------------------- | -------: | -------: | -------: |
| overhead: `fscale verify`, every step off                                  |  12.6 ms |  17.1 ms |  17.1 ms |
| commands, cold cache: `fscale verify --no-cache`, three `node -e ""` steps | 174.2 ms | 198.8 ms | 198.8 ms |
| commands, warm cache: `fscale verify`, the same three steps                |  35.8 ms |  43.3 ms |  43.3 ms |
| stop hook: `fscale hooks run --agent claude`, same repo, warm cache        |  35.1 ms |  39.7 ms |  39.7 ms |

The cold run costs about 75 ms more than the M7 "commands" row (99.6 ms): the version probe, two hashes of the repo and the writes. A real step (a test suite of seconds or minutes) dwarfs that.

On the real repos of DECISIONS.md, copied, with every step replaced by `node -e 0` (so no script of theirs ran), `--jobs 4`, one run each:

| Repo                                     | Units |   Cold |  Warm | Warm, from the cache |
| ---------------------------------------- | ----: | -----: | ----: | -------------------- |
| `fastapi/full-stack-fastapi-template`    |     4 | 262 ms | 96 ms | 12 of 13 steps       |
| `vercel/commerce`                        |     1 | 209 ms | 45 ms | 3 of 4 steps         |
| `GoogleCloudPlatform/microservices-demo` |    12 | 555 ms | 79 ms | 33 of 34 steps       |

On this repo itself (`pnpm --silent fscale verify`: ESLint, Prettier, clippy, `tsc`, `cargo test` and Vitest), the run that stores the passes took 2 min 07 s of steps; the next run, with no change, took 0.65 s in all.

After a new file in `src/checkoutservice` of `microservices-demo`, only that service's steps and the repo root's own steps (which cover the whole repo) ran again: 27 of 34 steps came from the cache.

## M17: tree-sitter and the project graph

Release build of `fscale` on the build machine (Linux x64, 4 vCPUs), 2026-11-13, before and after M17 added tree-sitter with its Python and TypeScript grammars (ADR 0033):

| Measure                                        | 0.2.0       | M17         |
| ---------------------------------------------- | ----------- | ----------- |
| Binary size                                    | 3,908,688 B | 8,213,104 B |
| Clean `cargo build --release -p firescale-cli` | 51 s        | 69 s        |
| `fscale --version`, p50 of 30 runs             | —           | 2.8 ms      |

`fscale graph --explain`, release build, one run each on the real repos of DECISIONS.md: `fastapi/full-stack-fastapi-template` 51 ms, `vercel/commerce` 20 ms, `GoogleCloudPlatform/microservices-demo` 27 ms. The graph parses every source file once, on all cores.

## `fscale verify` latency (M7)

`fscale verify` runs inside agent stop hooks, so what firescale itself adds must stay small. Measured with `bench/verify-bench.mjs`: a small git repo (two files, the eight core rules), 200 runs per row after 3 warm-ups, release build.

- **Overhead:** every step is turned off in the config, so this is the `check` step, planning and output.
- **Commands:** `lint`, `typecheck` and `test` each run `node -e ""`. That adds three shells and three Node starts, the floor for a repo whose steps are Node tools.
- **Stop hook:** `fscale hooks run --agent claude` around the same repo: verify plus the loop guard.

### Linux x64, local container (4 vCPUs, Intel Xeon @ 2.10GHz), Node 22, 2026-11-11

| Scenario                                                |      p50 |      p99 |      max |
| ------------------------------------------------------- | -------: | -------: | -------: |
| overhead: `fscale verify`, every step off               |   8.8 ms |  18.0 ms |  19.2 ms |
| commands: `fscale verify`, three `node -e ""` steps     |  99.6 ms | 131.6 ms | 139.1 ms |
| stop hook: `fscale hooks run --agent claude`, same repo | 101.8 ms | 132.4 ms | 133.8 ms |

firescale's own share is about 9 ms. Everything above that is the repo's commands: about 30 ms per step just to start a shell and Node. On this repo itself, a full `fscale verify` (ESLint, Prettier, clippy, `tsc`, `cargo test` and Vitest) takes about 22 s warm, nearly all of it in those tools.

Not measured: macOS and Windows (no CI was available, see DECISIONS.md), and a large repo. On a 50k-file repo the `check` step costs what the section below shows.

## npm launcher overhead (M6)

Installed through npm, `fscale` is a small Node launcher that starts the native binary (ADR 0013). This measures what that costs: `fscale --version` run directly and through the launcher, with `bench/launcher-bench.mjs`. 20 runs each after 3 warm-ups, release build.

### Linux x64, local container (4 vCPUs, Intel Xeon @ 2.10GHz), Node 22.23.4, 2026-11-11

| Path                  | min (ms) | p50 (ms) | p95 (ms) | mean (ms) |
| --------------------- | -------: | -------: | -------: | --------: |
| native binary         |      2.0 |      2.3 |      3.0 |       2.3 |
| npm launcher + binary |     35.8 |     44.7 |     51.5 |      44.4 |

The launcher adds about 42 ms per run here, which is Node's own startup. It is paid once per `fscale` command and does not grow with the repo. Where that matters, such as an agent hook that runs on every stop, call the binary in the platform package directly (see `docs/install.md`).

The CI `package` job runs the same measurement on Linux, macOS and Windows and prints it in the job summary.

## Check on a 50k-file repo: cold cache, warm cache, no cache (M3)

Measured with `bench/check-bench.mjs` on a fixture from `bench/generate-fixture.mjs --files 50000`: 50,005 tracked files, one enforced rule (`core/no-committed-env`), one violation. 10 runs per row, release build.

- **Cold cache:** `.firescale` is deleted before every run, so the run walks the repo, runs the rule and writes the cache.
- **Warm cache:** the cache is in place, so the run walks the repo, finds the entry and does not run the rule.
- **No cache:** `--no-cache`. The rule runs; nothing is walked or written.

### Linux x64, local container (4 vCPUs, Intel Xeon @ 2.10GHz), 2026-11-11

| Command              | min (ms) | p50 (ms) | p95 (ms) | mean (ms) |
| -------------------- | -------: | -------: | -------: | --------: |
| `--version`          |      2.7 |      3.1 |      4.8 |       3.4 |
| `check` (cold cache) |     93.1 |     99.2 |    108.8 |      99.9 |
| `check` (warm cache) |     59.8 |     63.7 |     68.9 |      64.3 |
| `check --no-cache`   |     28.2 |     32.7 |     36.0 |      31.5 |

### GitHub Actions runners, by OS

From the `bench` jobs of [CI run 42947874962](https://github.com/ihsankoolz/firescale/actions/runs/42947874962) on 2026-11-11. Same fixture and script, 10 runs per row. Shared runners are noisy, so read these as rough sizes, not precise figures.

**Linux** (`ubuntu-latest`, x64, AMD EPYC 9V74, 2 vCPUs)

| Command              | min (ms) | p50 (ms) | p95 (ms) | mean (ms) |
| -------------------- | -------: | -------: | -------: | --------: |
| `--version`          |      2.0 |      2.1 |      3.7 |       2.3 |
| `check` (cold cache) |    132.8 |    137.7 |    171.1 |     141.8 |
| `check` (warm cache) |    108.3 |    108.9 |    111.3 |     109.2 |
| `check --no-cache`   |     26.3 |     26.6 |     27.0 |      26.5 |

**macOS** (`macos-latest`, arm64, Apple M1 virtual, 3 vCPUs)

| Command              | min (ms) | p50 (ms) | p95 (ms) | mean (ms) |
| -------------------- | -------: | -------: | -------: | --------: |
| `--version`          |      2.9 |      3.6 |     11.0 |       4.8 |
| `check` (cold cache) |    105.2 |    134.4 |    207.0 |     138.0 |
| `check` (warm cache) |     81.8 |    102.0 |    176.3 |     106.3 |
| `check --no-cache`   |     28.5 |     48.9 |     59.3 |      45.7 |

**Windows** (`windows-latest`, x64, AMD EPYC 7763, 2 vCPUs)

| Command              | min (ms) | p50 (ms) | p95 (ms) | mean (ms) |
| -------------------- | -------: | -------: | -------: | --------: |
| `--version`          |     19.4 |     21.0 |     26.3 |      21.6 |
| `check` (cold cache) |    475.0 |    493.7 |    509.0 |     492.1 |
| `check` (warm cache) |    344.2 |    369.9 |    384.6 |     366.8 |
| `check --no-cache`   |    141.4 |    143.5 |    160.3 |     146.2 |

Windows is several times slower across the board: starting a process costs about 20 ms there against 2 to 4 ms elsewhere, and each `git` call and the 50k-file walk are slower too. The pattern is the same on all three: warm is faster than cold, and `--no-cache` is fastest.

### Reading these numbers

**With today's single rule, the cache makes `check` slower, not faster.** A warm run still has to walk 50k files and read the git index to prove nothing changed, which costs about 60 ms on the local machine and more on the CI runners. The rule itself only asks git for its file list, which costs about 30 ms. The cache avoids the rule but pays for the walk.

The cache is built for rules that read file contents, such as the secret scanner and env-usage rules planned for M5, where one rule can cost far more than the walk. Until those exist it is overhead. See ADR 0010 and the "Needs your decision" list in DECISIONS.md.

### How to reproduce

```
cargo build --release -p firescale-cli
node bench/generate-fixture.mjs <empty dir> --files 50000
node bench/check-bench.mjs --bin target/release/fscale --fixture <that dir> --runs 10 --label <name>
```

## Startup: TypeScript CLI vs Rust binary (M2)

Recorded on 2026-11-11 while moving `fscale` from a Node program to a native Rust binary (ADR 0008).

- Machine: Linux x64 cloud container, 4 vCPUs (Intel Xeon @ 2.10GHz), git 2.43.0, Node 22.23.4.
- Fixture: a git repo with three tracked files, two of them env files, and a `firescale.config.json` that enforces `core/no-committed-env`. So `check` runs one rule and reports two violations.
- Before: `node packages/cli/dist/bin.js` at commit `406799d` (the M1 TypeScript CLI, with the Rust addon loaded through napi-rs).
- After: `target/release/fscale` (678 KB, built with `cargo build --release`).
- 50 runs per command.

| Command               | Before p50 | Before p95 | After p50 | After p95 | Speed-up (p50) |
| --------------------- | ---------: | ---------: | --------: | --------: | -------------: |
| `fscale --version`    |    52.3 ms |    63.9 ms |    2.5 ms |    3.0 ms |            21x |
| `fscale check`        |    65.5 ms |    81.7 ms |    6.5 ms |    8.1 ms |            10x |
| `fscale check --json` |    65.5 ms |    86.5 ms |    6.4 ms |    7.7 ms |            10x |

Most of what remains in `check` is git itself: the rule runs `git rev-parse` and `git ls-files`, about 2 ms each on this machine.

### With a custom TypeScript rule

When the config lists a custom rule pack, the binary starts one Node process for the run. Same machine, 30 runs, a repo with the built-in rule plus one custom rule from `packages/cli/test-fixtures/custom-pack`:

| Command        |      p50 |      p95 |
| -------------- | -------: | -------: |
| `fscale check` | 107.6 ms | 137.0 ms |

That is Node's startup, loading the SDK, importing the pack with type stripping, and the custom rule's own git call. It is paid once per run, not once per rule, and only by repos that use custom rules or a `.ts` config.

### How to reproduce

```
cargo build --release -p firescale-cli
node bench/startup.mjs --runs 50 -- target/release/fscale --version
node bench/startup.mjs --runs 50 --cwd <fixture repo> -- <absolute path>/target/release/fscale check
```

### Limits of these numbers

- One machine, Linux only. Windows and macOS process startup costs differ, usually upward.
- The fixture is tiny. These numbers measure startup, not rule throughput on a large repo; that is M3's benchmark.
- "Before" could only be measured before the TypeScript CLI was removed, so it cannot be re-run from this commit. Check out `406799d` to repeat it.

## M10: subfolder discovery, before and after

`fscale facts` now walks four folder levels to find projects (ADR 0020), and four rules call it during `check`. `core/env-example` also looks for nested `.env.example` files. Release builds of the commit before M10 (`f891759`) and of M10, same machine (Linux x64, 4 cpus), the 50,000-file fixture, 10 runs:

| Command            | before p50 | after p50 | before p95 | after p95 |
| ------------------ | ---------: | --------: | ---------: | --------: |
| `--version`        |     2.4 ms |    2.8 ms |     3.7 ms |    3.8 ms |
| check (cold cache) |   674.2 ms |  719.3 ms |   736.1 ms |  858.1 ms |
| check (warm cache) |   312.2 ms |  339.6 ms |   319.7 ms |  375.5 ms |
| check `--no-cache` |   352.5 ms |  405.9 ms |   382.2 ms |  449.8 ms |

So `check` is 7 to 15% slower on a very large repo. The cost is the repeated walk: each of the four rules detects the facts for itself. Detecting them once per run would remove most of it. Linux only; not measured on macOS or Windows.
