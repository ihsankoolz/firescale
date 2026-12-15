# 0105 — The re-run advice after a job GitHub cancels

Status: accepted (2026-12-15). Amends ADR 0102 (the job `can this run be re-run`).

## Context

On attempt 1 of the `v0.6.0-rc.3` release run (49561110566), GitHub never gave `build / darwin-x64` a macOS runner. After 15 minutes it cancelled the job, with the annotation "The job was not acquired by Runner of type hosted even after multiple attempts". The job has no steps and no runner name, and the run's conclusion is `failure`. Every later job was skipped in the same second (14:33:54 to 14:33:55 UTC), `can this run be re-run` (`rerun-advice`) too, although its condition is:

```yaml
if: >-
  always() && needs.version.outputs.version != ''
  && (contains(needs.*.result, 'failure') || contains(needs.*.result, 'cancelled'))
```

The same job did run, and answered correctly, when the audit failed (run 49553523512) and after the read-back failed (attempt 2 of 49561110566).

The owner asked why it was skipped, from GitHub's docs, and for the condition to be fixed. Or, if no condition can be made reliable, for `RELEASING.md` to say how to check npm by hand.

### What GitHub's docs say (read on 2026-12-15)

- [Expressions](https://docs.github.com/en/actions/reference/workflows-and-actions/expressions): `always()` "Causes the step to always execute, and returns `true`, even when canceled." `cancelled()` "Returns `true` if the workflow was canceled." `failure()`: "If you have a chain of dependent jobs, `failure()` returns `true` if any ancestor job fails." The `*` filter may be used "on an object", so `needs.*.result` is the list of the needed jobs' results, and `contains` on a list tests membership.
- [Contexts](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts): `needs.<job_id>.result` is one of `success`, `failure`, `cancelled` or `skipped`. The page does not say how a matrix job's legs make one result.
- [Workflow cancellation](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-cancellation): "To cancel the workflow run, the server re-evaluates `if` conditions for all currently running jobs. If the condition evaluates to `true`, the job will not get canceled. For example, the condition `if: always()` would evaluate to true and the job continues to run." It covers running jobs only, and says nothing about jobs not yet started.
- [Limits](https://docs.github.com/en/actions/reference/limits): "Unless otherwise stated, the expected behavior when a limit is reached is that the workflow/job will get cancelled." A queue limit is given for self-hosted runners only (24 hours).
- Nothing on a GitHub-hosted job that no runner acquires, and nothing on how GitHub treats the rest of the run then.

So the docs do not explain the skip. They are silent on the two things that matter: a matrix job's result when one leg is cancelled, and jobs that have not started when GitHub cancels one.

### What two experiments showed

To fill those gaps, a workflow with the same shape (a `version` job with an output, a two-leg matrix `build`, a `smoke` that needs it, and an `advice` job with this exact condition, plus a `probe` that printed `toJSON(needs)`) ran on a throwaway orphan branch, `exp-advice-cancel`. The branch held no other workflow, so nothing else ran, and it was deleted afterwards.

- **Run 49573923424: GitHub cancels a running leg.** One leg had `timeout-minutes: 1` and slept 150 s ("The job has exceeded the maximum execution time of 1m0s", conclusion `cancelled`). `needs.build.result` was `cancelled`, `smoke` was skipped, and **`advice` ran**.
- **Run 49574427404: a leg no runner ever picks up, then the run cancelled.** One leg had `runs-on` a label no runner has, so it stayed queued. The run was then cancelled. That leg ended `cancelled` with no runner, `needs.build.result` was `cancelled`, `smoke` was `cancelled`, and **`advice` ran**.

So a matrix job with a cancelled leg gives `cancelled`, and the condition is true after both kinds of cancel that could be reproduced. Neither is quite the rc.3 case. In experiment 2 the run was cancelled by hand, not one job by GitHub, and experiment 1's run ended `cancelled` where rc.3's ended `failure`. GitHub cancelling, on its own, a hosted job that was "not acquired ... even after multiple attempts" could not be induced. In the rc.3 run, `needs.build.result` in that case is unknown, and of the jobs with `always()`, only `rerun-advice` shows a skip its own condition does not explain (`rollback` and `issue` were skipped by theirs). Nothing on GitHub's side was found that says why.

## Decision

- **The condition stays.** It is right for every cancel that could be reproduced, and no other condition would help: a job that GitHub skips without evaluating its `if` cannot be brought back by a different `if`.
- **A test pins it:** `rerun-advice` needs every other job of the workflow (a job added later without it would be invisible to the advice), and its condition is `always()`, the version check, and `failure` or `cancelled` among the needed results.
- **`RELEASING.md`: when the run gives no answer.** If the summary does not say **Safe to re-run** or **Not safe to re-run** (the advice was skipped, failed, is missing, or could not read npm), check by hand before any re-run: the run has no artifact `publish-started` from any attempt (`gh api "repos/ihsankoolz/firescale/actions/runs/<run id>/artifacts?name=publish-started" --jq '.total_count'` prints `0`; the run's artifact list covers every attempt), and `npm view <package>@<version> version --registry https://registry.npmjs.org` fails with `E404` for each of the eight. Only then is a re-run safe. The marker comes first because npm can take minutes to show a publish.
- A comment on the job in `release.yml` says the same and points here.

## Tests

`says whether a re-run is safe after any failed or cancelled job, and RELEASING.md says what to do when it does not run (ADR 0105)`, in `release.test.ts`. Seen failing on `RELEASING.md` before the paragraph was written (`expected '# Releasing firescale ...' to contain '**can this run be re-run** was skipped'`). The structural part passed already, as it should: it pins what the experiments showed to be right. A first draft of the test failed for a reason of its own (the multi-line `needs:` list ends with a comma, and the parse kept an empty name); that was the test's bug, fixed before the run above.

## From the fresh review

Nothing newly broken. Taken, in this pull request: the check by hand also covers an advice job that failed or could not read npm; the artifact is asked for by name (the list is paged, 30 to a page, and a full run has about 23); `npm view` names npm's registry, since a mirror can lag; the workflow comment and this ADR no longer claim more than the two experiments show; the test accepts job names with digits and pins the new lines of `RELEASING.md` instead of a word that was there already.

Not done: the test's `if:` pattern is not tied to the job's indentation (a step with the same text would match; unlikely). The table row "A build job fails" says the last job will say **Safe to re-run**; the new paragraph covers the case where it does not (pre-existing).

## What only a real run can show

- What GitHub does to the rest of a run when a hosted job is not acquired. If it ever runs the advice in that case, the job answers as usual. If it skips it again, `RELEASING.md`'s check by hand is the answer.
- Whether a job GitHub cancels for other reasons (an outage, a runner lost mid-job) behaves like the experiments or like the rc.3 run.

## Consequences

- After a run whose advice job did not run, the owner runs two checks by hand before any re-run. Without them, `RELEASING.md`'s rule holds: never re-run unless the run says it is safe.
- The re-run gate (`scripts/release-rerun.mjs`) is unchanged. A re-run that is not safe is still refused at its first job that builds or downloads a package, whether or not the advice ran.

## Not done

- **An advice that does not depend on the run itself.** A separate workflow started by `workflow_run` (`types: [completed]`) when a `Release` run ends could give the same advice from outside the run. It would download `publish-started` from the finished run and read npm. It would then run even when GitHub skips the run's own jobs. It is a new workflow with `actions: read` on another run's artifacts, and it waits for the owner (DECISIONS.md, "Needs your decision").
