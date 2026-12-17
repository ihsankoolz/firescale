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

## Addendum (2026-12-16): a failed second run says so (#146)

**What was reported.** On 0.6.0-rc.4, playground scenario 3, local run (about 1 in 9): the head and the base both failed `tests/test_flaky.py::test_sometimes_fails` with different random values, and verify blocked with `... for a different reason: tests/test_flaky.py::test_sometimes_fails, so this failure blocks as it would without a base.` It read as the #128 path with no second run.

**What happens.** Reproduced with a build of `main` (0.6.0, the same verify code as rc.4) on `scenario/03-flaky` against `scenario/03-base`, `node scripts/scenario.mjs local --only 3` in a loop: blocked on loop 12. To see whether the second run happened, verify ran the same command in the scenario runner with `--progress`, and a pytest plugin from outside both repos (`PYTEST_PLUGINS`) logged every pytest session's folder, `FSCALE_BASE_RUN` and the flaky test's outcome. In the blocking run (loop 114 of that series) pytest ran three times: the head (failed), the base worktree (failed), then the head again (failed); the progress showed `a failure the base cannot excuse; running it once more before it blocks`. Of six runs on that path in the series, five were `flaky` and one blocked: a test that fails 1 run in 3 fails its second run 1 time in 3. The scenario loop stops at the first failing head run, so the block comes 1/3 (the base fails) × 1/3 (the second run fails) = 1 time in 9, as reported.

**Why the rc.3 fix seemed to miss it.** It did not miss the second run. It missed saying so: this ADR's Decision kept the output of a failed second run unchanged ("When it fails again, nothing changes: it blocks with no label and the base's note, as before"), so a step run twice read exactly like a step never run again. The second run's progress line goes to stderr only in a terminal, and the scenario runs with `--no-progress`. The guard test (`still blocks ... when it fails the second time too`) counted three runs of its script but checked only the old note. rc.3's own scenario check met the path on a run that passed its second time, so the failed case was not looked at. The `new` path has the same gap: `FAILED (new)` after two failures never said the step ran twice.

**Decision.** When the second run does not pass and nothing labels the step `flaky`, the report says it ran:

- For a step the base cannot excuse, the base's note ends `; it failed again when run once more, so this failure blocks as it would without a base` (`it did not pass when run once more` when the second run timed out or needed setup).
- For a `new` step, a note `<step>: it failed again when run once more, so it stays new` (or `it did not pass when run once more`).
- A second run stopped with verify (Ctrl+C) adds nothing. The same steps run again, and the same ones block; only the text changes.

The per-test rule for a `new` step (ADR 0039) moved into `new_tests_passed_again` unchanged.

**Tests, written first and seen failing** (`stop-hook-blame.test.ts`): `says a failure the base cannot excuse failed again when run once more, when it blocks (#146)` and `says a new failure failed again when run once more, when it blocks (#146)` (the second also checks the runs were head, base, head). Both failed on the missing sentence. With the fix, on the playground: `... for a different reason: tests/test_flaky.py::test_sometimes_fails; it failed again when run once more, so this failure blocks as it would without a base.`

**Changed tests (the new sentence, not a weakening).** Two older tests in `blame.test.ts` match the whole base note, and their steps are run once more and fail again, so the note now holds the new clause: `blocks a test that fails on the base too, but for a clearly different reason (ADR 0043)` (an anchored regular expression) and `a project's changed lockfile > leaves only that project without a base, with a note, and judges the others`. Each expected text gains `; it failed again when run once more` before `, so this failure blocks as it would without a base`; the regular expression stays anchored at both ends. Found by the fresh review.

**The changed expected values are approved by the owner** (2026-12-17, the 0.6.1 decisions). The tamper guard reported one `expected value changed` on #149, at `blame.test.ts:1213` (the lockfile test; report only, and #149 was merged on green with the approval pending); the anchored regular expression was not flagged. Both changed tests are approved. They come from the intended fix: each expected text only gains the new clause. This line is the record, as for #141 (ADR 0104); #149 is merged, so there is no review on GitHub for the guard to read.

**Consequences.** Nothing passes that blocked before. A flaky test that fails three times in a row still blocks; the note now says the step was run once more.
