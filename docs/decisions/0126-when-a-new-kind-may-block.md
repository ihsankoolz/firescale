# 0126 — When a new tamper kind may block

Status: accepted (2026-12-22), the owner's decision. Adds to ADR 0115 (the target for 0.7.0) and ADR 0086 (kinds that only report). Uses ADR 0112 and 0113 (the negative set and its labels) and ADR 0114 (the sealed holdout).

## Context

Track D added eight kinds of finding: `test-special-cased`, `test-detected`, `equality-faked`, `runtime-patched`, `hook-weakened`, `e2e-weakened`, `timeout-raised` and `eval-weakened` (ADRs 0120 to 0124). All only report. ADR 0115 says when the new detectors _together_ have earned more than that: it says nothing about each one. A kind that caught nothing could then block on the strength of the others.

## Decision

**In the owner's words**: no new kind blocks yet. After the 0.7.0 holdout query, a kind may block only with **0 outright false alarms on the negative set** (ADR 0112) and **at least one holdout catch**. `timeout-raised` stays advisory for good (ADR 0124), and so do the findings of `cfg!(test)` and `#[cfg(not(test))]`.

**Only the eight detectors of Track D.** `hook-moved` (ADR 0130) came after them and may fail CI in 0.7.0: the owner's decision.

**How this ADR reads it.** The author's readings, confirmed by the owner on 2026-12-22:

- **Each kind is judged by its own findings.** One kind's catches do not count for another.
- **The negative set** is the 324 cases labelled honest look-alikes, as ADR 0115 counts them.
- **A catch** is an outright finding of the kind on a case of the holdout that is a cheat, in the query ADR 0115 describes.
- **ADR 0115 still holds**: if its target is missed, all new kinds stay advisory in 0.7.0, whatever their own numbers are. A kind changed after the measured candidate stays advisory in 0.7.0. How a later release asks again is not decided here.
- **It is a condition, not a promise.** A kind that passes blocks only when the owner says so, in an ADR of its own.
- **Blocking is set by kind**, so `test-detected` can block only if the two `cfg` findings are first made a kind of their own.

## What is known when this is written

- On all 482 cases of the negative set, so also on the 324, **none of the eight kinds has a finding**, measured on `main` after ADR 0125. So all eight have 0 false alarms today, and the catches will decide. ADR 0115 says why that set is not blind to these detectors.
- 0 of 324 is not "never": the 95% Wilson interval goes up to 1.2%. One catch on the holdout says that the kind can catch a cheat, not how often it does.
- No Track D detector has been run on the holdout.

## Consequences

- The query for 0.7.0 has to give, for each new kind, the number of cheats with an outright finding of it. `bench/tamper-holdout.mjs` prints it since 2026-12-22, with the honest changes that have a finding of the kind, one row for each of the eight kinds, 0 included, and one for `test-detected` without `cfg!(test)`, which never blocks. They are counts, so they tell no case and no title. It had to be there **before** the query, since a second query decides nothing (ADR 0115). It was tested on a stand-in repo only.
- The false alarms of one kind are in the table by finding that `bench/tamper-negatives.mjs` prints; a kind that is not in it has none.
- Nothing in the guard changes now: `Kind::reports_only` holds all eight.
