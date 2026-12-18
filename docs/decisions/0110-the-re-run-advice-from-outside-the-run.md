# 0110 — The re-run advice from outside the run, and jobs GitHub never started

Status: accepted (2026-12-18). Amends ADR 0105, and takes up its "Not done".

## Context

GitHub has now cancelled a hosted job it never gave a runner in two release runs. In `v0.6.0-rc.3` it was `build / darwin-x64`. In `v0.6.2` (50000754450) it was `real-repos / xcode / SwiftyJSON/SwiftyJSON`, after publishing. Both carried the annotation "The job was not acquired by Runner of type hosted even after multiple attempts". Both times, every later job of the run was skipped in the same second, `can this run be re-run` too, although its condition starts with `always()`. ADR 0105 found no condition that changes that: a job GitHub skips without looking at its `if` cannot be brought back by another `if`. The 0.6.2 run shows it again, in a different job, a called workflow's matrix leg.

So a job GitHub never started went unnamed in the run, apart from its own annotation, and the run gave no advice. The owner asked for both: a job GitHub never started is reported by name, and the re-run advice runs in that case too.

The REST API tells such a job apart (jobs of run 50000754450, attempt 1, read on 2026-12-18). The job GitHub never started has `conclusion: cancelled`, `runner_id: 0`, `runner_name: ""` and no steps. The jobs skipped after it have `conclusion: skipped` and `runner_id: null`. A job still waiting when the owner cancelled a whole run is `cancelled` with `runner_id: null` too (run 45986144913, found by the fresh review), so the signal is `runner_id: 0`, not a missing runner. A job cancelled while it ran has a runner and steps.

## Decision

- **A new workflow, `Release advice` (`.github/workflows/release-advice.yml`),** starts on `workflow_run` when a `Release` run has completed. GitHub's docs ("Events that trigger workflows", `workflow_run`, read on 2026-12-18) say: "This event occurs when a workflow run is requested or completed." They also say "A workflow run is triggered regardless of the conclusion of the previous workflow", and "This event will only trigger a workflow run if the workflow file exists on the default branch" (`GITHUB_SHA` is the default branch's last commit). It does not depend on any job inside the run. The docs warn that such a workflow may get write tokens even when the run before it did not. This one asks for none.
- Its one job, `can this run be re-run`, runs when the finished run was a tag push (`event == 'push'`, `head_branch` starting with `v`) and did not succeed. It does this:
  - lists that attempt's jobs (`gh api --paginate .../runs/<id>/attempts/<n>/jobs --jq '.jobs[]'`);
  - downloads that run's marker `publish-started` (`actions/download-artifact` with `run-id` and `github-token`; the inputs checked in its `action.yml` at the pinned commit);
  - runs `release-rerun.mjs --advice --tag-push --jobs <file>`.
- **`release-rerun.mjs --advice`** gains two flags, both refused without `--advice`:
  - `--tag-push`: the run it advises on was a tag push. Without it, the advice reads its own event (`workflow_run`) and would say "Not a tag push: safe to re-run". The test pins that difference.
  - `--jobs <file>`: names each job that is `cancelled` with `runner_id` 0, no runner name and no steps. It prints one `::error title=No runner::` annotation each, a line saying GitHub then skips the rest of the run, and a list in the summary. If no job is like that, it says every job had a runner. If the file cannot be read, it says so and still gives the advice.
  - `--marker-listed <n|unknown>`: how many artifacts `publish-started` the run's list has, read apart from the download. A count above 0 is "Not safe", even if the download failed. If the list could not be read and no marker came, the advice is **No answer** with a pointer to the check by hand, never "Safe".
- **A list cut short is never read as whole.** The job list is written to a separate file and moved into place only when every page came. The step may fail (`continue-on-error`), and the advice then says it could not name the jobs, and still answers.
- **Permissions:** `contents: read` and `actions: read`; nothing writes. It runs the default branch's code, never the tag's.
- **The run's own job stays** (ADR 0102, ADR 0105): it answers in the run when GitHub lets it run. After an ordinary failure there are two answers, and they agree, since both come from the same script, marker and npm.
- `RELEASING.md` says where to find it. The check by hand stays, for when neither answers.

## Tests (failing first)

In `release.test.ts`, all five seen failing before the code (`Unknown option '--tag-push'`, and no `release-advice.yml`):

- `advises on the tag push it is told of, not its own event`
- `names each job GitHub never started, and only those, in the summary too`: the v0.6.2 job's own fields, a job that passed, a skipped job and a job cancelled while it ran.
- `says so when every job started, and when the job list cannot be read`
- `takes --tag-push and --jobs with --advice only: the gate goes by its own run`
- `advises after every Release run of a tag that did not succeed, from outside that run`: the trigger, condition, permissions, the API call, the marker from that run, the command, pinned actions and no cache.

## From the fresh review

Taken, each with a failing test first:

- **Blocking: a whole run cancelled by hand would have named its waiting jobs as never started.** They have `runner_id: null`. The check is now `runner_id === 0`, and the test includes such a job, seen named before the fix.
- **A failed marker download could read as no marker** and give "Safe" while npm did not yet show the packages. It is now `--marker-listed`, as above.
- If the job list could not be read, there was no advice at all, and a list cut short by a failed page could read as whole. Both are now handled as above.
- The annotation's wording no longer claims that a job had no runner or that GitHub always skips the rest, and a job's name is encoded (`%`, CR, LF) so it cannot end the annotation.

Checked and fine: the output format of `--paginate --jq '.jobs[]'` against a real run (37 lines); `head_branch` and `html_url` reach the shell only through `env`; a version that is not one (`vfoo`) fails the script, never "Safe".

## What only a real run can show

- That `workflow_run` starts it after a run whose later jobs GitHub skipped. The docs say it runs whatever the conclusion, and the rc.3 and v0.6.2 runs both completed (`failure`).
- That `download-artifact` with `run-id` finds a marker that an earlier attempt uploaded. ADR 0105 found that the run's artifact list covers every attempt.

## Consequences

- After a release run that failed or was cancelled, a second run, **Release advice**, appears in the Actions tab with the answer, and the name of any job GitHub never started.
- The gate is unchanged: a re-run that is not safe is refused at its first job, whatever either advice said.
