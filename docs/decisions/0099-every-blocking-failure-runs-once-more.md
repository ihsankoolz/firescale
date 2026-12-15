# 0099 — Every failure that would block runs once more

Status: accepted (2026-12-15). Issue #128. Amends ADR 0039 (blame-aware verify: a `new` failure runs once more before it blocks). ADR 0073 still applies.

## Context

ADR 0039 runs a `new` failure once more before it blocks, and labels it `flaky` when the second run passes. A failure the base cannot excuse but that is not `new` was never run again: the base fails it too but "for a different reason" (other output, or per-test reasons that differ), or the base run timed out, needed setup, or was not reached. Such a failure "blocks as it would without a base", with no label.

A flaky test hits that case whenever the head and the base both draw a failure. On the playground, `scenario/03-flaky` against `scenario/03-base` (a test on the base that fails 1 run in 3), with a build of `main` at 482b876: run 7 of a `verify --affected --no-cache` loop blocked with `this test fails on the base commit 84fcf7e too, but for a different reason: tests/test_flaky.py::test_sometimes_fails, so this failure blocks as it would without a base.` No second run, no label. The base failing too is evidence of flakiness, not against it.

The owner settled "rerun before blocking" for this run: a flaky test always gets the second run that a new failure gets, whatever the base did.

## Decision

- **`rerun_new_failures` runs once more every failed step that would block**: a `new` one, as before, and one with no label that has a base result (`label` none, `base` some), unless that result is `over-budget`. It is the same second run, with the same limits: not the check, not past the base budget, not a step whose files changed while verify ran, not a timed-out step, and not when verify was stopped. A step the base run had no time for (ADR 0062) is not run again: a second run of it could not end within the budget either.
- **When it passes**, the step and all its failing tests are `flaky` (a test that fails on the base too passed the second run as well, and the summary says `failed, then passed when run again`), and the base's note ends `; it passed when run again, so it is flaky and does not block` instead of `, so this failure blocks as it would without a base`. The progress line says `a failure the base cannot excuse; running it once more before it blocks`.
- **When it fails again**, nothing changes: it blocks with no label and the base's note, as before.
- **ADR 0073 holds on the new path.** `own_tests` now counts a failing test with no label as it counts a `new` one; and for a step the base cannot excuse, every failing test counts, one labelled `pre-existing` included (a fail-fast run, `pytest -x`, is never excused by the base even when it fails the same way there). So a failing test in a file the change added or edited is never run again and never `flaky`, whatever the base did. Its note says `not run again, and it still blocks` (`it stays new` for a `new` step).
- **Tests, written first and seen failing** on a build without the fix: `runs a failure that also fails on the base, another way, once more, and labels it flaky when it passes (#128)` (`stop-hook-blame.test.ts`; `label` was undefined). `still blocks a failure that also fails on the base, another way, when it fails the second time too (#128)` guards the other half. `is never run again when the change edited its file and the base fails it another way (#128)` (`flaky-own-tests.test.ts`) was written after the fix and seen failing on it (exit 0: the change's own test was excused), then fixed.

## Consequences

- **A pass is easier to get** for these failures: one that passes its second run no longer blocks. That is the owner's decision ("rerun before blocking is settled"), not one taken on the owner's behalf.
- A step the base cannot excuse costs one more run before it blocks, within `verify.baseBudget`, as a new one does.
- Nothing about a flaky result is written to disk, as before; the second run's pass is not cached.

## Testing note

A test that runs verify twice on one repo with a script that fails a fixed number of times sees the script pass on the second verify, so a note it expects there never appears. The text-output check of the first #128 test uses a repo of its own for that reason.

## From the fresh review

Fixed, each with a test seen failing before its fix:

- A step whose whole second run passed while some of its failing tests were labelled `pre-existing` read `the new failing tests of … passed when run again, and what still fails also fails on the base` (there were no new tests, and nothing still failed). Every failing test is now `flaky` on a full pass (`says a step the base cannot excuse failed, then passed, when its whole second run passes`).
- A step not started on the base for its known time (`over-budget`) was run again on the head, against ADR 0062: up to the rest of the budget spent on a run that cannot be judged, and a second note that the budget ran out (`does not run again a failure whose base step was not started for its time`).
- On the new path, a failing test labelled `pre-existing` in a file the change edited did not stop the second run: with `pytest -x` the change's own test could be called `flaky` (`is never run again when the change edited its file and the base cannot excuse a pre-existing test`).
- `docs/verify.md` still said a failure the base cannot judge always blocks, and named only new tests for ADR 0073.
- `still blocks … when it fails the second time too` would also have passed with no second run: it now checks the script ran three times.

## Not done

- **Partial per-test results on the new path.** When the second run fails, a `new` step whose new tests all passed and whose remaining failures are the base's own is `flaky` (ADR 0039's per-test rule). A step the base cannot excuse is never judged that way: its unlabelled tests are not counted as new there, so it still blocks. Counting them would make a pass easier beyond what the owner settled (a second run, `flaky` when it passes); it errs toward blocking. Needs the owner's decision.
- Pre-existing: a `new` step whose whole second run passes keeps its unlabelled (other-reason) and `pre-existing` tests' labels, so its summary can still say `the new failing tests of …` when some of them fail on the base too.
- Neither #128 test drives the stop hook itself (`hooks run`); the hook calls the same verify.
