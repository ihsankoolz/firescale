# 0109 — Promote: `latest` for a release whose run cannot finish

Status: accepted (2026-12-18). Builds on ADR 0092 (promotion), ADR 0102 (no re-run past publishing) and ADR 0108 (the release's sums).

## Context

The `v0.6.2` release run published all eight packages under `next`. Then GitHub gave one real-repos job no runner, and skipped every later job, production too. A run past publishing is never re-run (ADR 0102), so no workflow could move `latest`. The owner did it by hand, after checking `next` on their Mac (DECISIONS.md, "Releasing 0.6.2").

The owner asked for a separate `Promote` workflow, started by hand with a version. It checks npm's bytes for all eight against the sums the release recorded (ADR 0108), waits for approval in the `production` environment, moves `latest`, runs the production smoke, and rolls back on failure. The release run keeps its own promotion. The constraint: this must not make promotion easier. The same byte check, the same approval, the same smoke and rollback.

### What npm allows (read on 2026-12-18, docs.npmjs.com/trusted-publishers, last edited 2026-10-06)

- "Each package can have up to 10 trusted publishers configured at the same time." So `promote.yml` can be a second trusted publisher of each package, beside `release.yml`.
- "To allow a workflow to manage your package's distribution tags, select **Allow npm dist-tag** for its trusted publisher configuration ... This option is disabled by default." Also: "Dist-tag access is independent of direct publishing." So Promote's entry can move dist-tags and never publish.
- "dist-tags with OIDC Trusted publishing requires npm CLI version 11.21.0 (or later)": the same npm 11.21.3 as the release's jobs.
- "A newly created trusted publisher configuration must complete its first successful publish within 2 days". The page does not say whether an entry that only moves dist-tags expires the same way. `RELEASING.md` says to add the entries shortly before use.

## Decision

A workflow `.github/workflows/promote.yml`, named **Promote**, started by hand (`workflow_dispatch`) with the input `version`. It is in the Release workflow's concurrency group (`release`, never cancelled, queued in order), so a release and a promotion never move `latest` at the same time. Its jobs:

1. **`check`**, only on `main`, with no OIDC and no environment.
   - Steps:
     - The version must be plain `x.y.z`, the whole input (`[[ =~ ]]`); it reaches a shell only through `env`.
     - **The tag's Release run** (the latest, from `actions/workflows/release.yml/runs?event=push&branch=v<version>`) and its jobs. `promote-npm.mjs release-run` refuses unless all of these hold:
       - the run has finished without success;
       - its staging job published;
       - its own `production / move latest` and `rollback / move latest back` were skipped;
       - every other job passed, was skipped, or was never started by GitHub (`cancelled`, `runner_id` 0, no steps: ADR 0110).

       So a run where a real repo, a staging test or a smoke failed, or whose promotion ran or was rolled back, is never promoted this way.

     - It reads the release `v<version>` (`gh api .../releases/tags/v<version>`).
     - `promote-npm.mjs sums-asset` takes the `SHA256SUMS` only if the release is that tag, not a draft, and has exactly one such asset, uploaded by **`github-actions[bot]`**. That means any workflow's token in this repository, not only the Release run's `release sums` job; a person's upload is refused. A workflow written to replace the file needs write access to the repository, and npm's bytes would still have to differ from the build, which needs the trusted publisher (see "From the fresh review").
     - `promote-npm.mjs fetch` downloads the eight tarballs from the registry, refusing a tarball URL on another host. It checks each against npm's integrity (SHA-512) and the release's SHA-256, and lays them out as the build's artifacts. It writes nothing unless all eight match.
     - `release-sums.mjs check` on that layout.
     - `promote-npm.mjs record`, as the release's record job: it refuses a pre-release, a `latest` that is already the version, and a version lower than `latest`.
   - The sums and the record are kept as artifacts.
2. **`staging-test`**, on Linux, macOS and Windows: `verify-published.mjs <v> --tag next`, then `try-published.mjs <v> --expect <v>`. This is the release's staging test, before the approval, as in the release.
3. **`promote`**, environment `production` (the owner's approval), `id-token: write`. After the approval it runs `fetch` and `release-sums.mjs check` again, then the release run's own command, `promote-npm.mjs promote --version <v> --record ... --dir artifacts`. That command checks the registry's bytes once more, checks that each `latest` is still the recorded one, and moves the eight, `firescale` last, reading each back.
4. **`smoke-latest`**, **`rollback`** (environment `rollback`, no reviewer) and **`issue`**: the same conditions and commands as `release.yml`. The issue names the Promote workflow (`release-issue.mjs --workflow Promote`).

**Trusted publishers bound to environments.** npm checks the workflow's file name, not its branch. So the two entries for `promote.yml` on each package name an environment: `production` (moving `latest`) and `rollback` (moving it back). Both environments let only `main` and `v*` tags deploy, and `production` also needs the owner's approval. A changed copy of `promote.yml` on a branch then gets no token npm accepts. `release.yml`'s entries name no environment today; doing the same for them is for the owner (DECISIONS.md).

**The real npm in this workflow.** `assertRealNpmAllowed` allowed only a tag push. It now also allows `workflow_dispatch` whose `GITHUB_WORKFLOW_REF` is exactly `<repository>/.github/workflows/promote.yml@refs/heads/main`. A run of this file from another branch, and any other run started by hand, is still refused.

### Why it is no easier than the release's promotion

| Release run                                                    | Promote                                                                                                                          |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| The build's tarballs, checked against the build's sums         | npm's tarballs, checked against the build's sums (on the release, uploaded by the Release workflow) and against npm's integrity  |
| Staging test on three OSes, under `next`                       | `next` is the version, then `init`, `check`, `verify` and `doctor` with `firescale@<version>` on three OSes, before the approval |
| Real repos (15)                                                | **Not run again.** The Release run's jobs are checked: none may have failed; only jobs GitHub never started may be missing       |
| Record, approval in `production`, bytes again, move, read back | The same commands, the same environment                                                                                          |
| Production smoke, rollback, issue                              | The same                                                                                                                         |

The one gap is the real repos. Calling `real-repos.yml` from Promote would need macOS runners again: the very jobs GitHub could not start in 0.6.2. It is for the owner to decide (DECISIONS.md, "Needs your decision").

## Tests (failing first)

`packages/cli/src/release-promote.test.ts`, run once before the code: 14 of 15 failed. Five more came from the fresh review, below, each seen failing. The one that passed, `moves latest on all eight from the tarballs fetch laid out, after the same checks`, pins that the release's existing `promote` takes fetch's layout, so it passes before and after.

- `fetch`:
  - lays the eight out and `release-sums.mjs check` passes;
  - refuses other bytes, naming each, and writes nothing;
  - refuses a package not on npm, a download that does not match its integrity, and a tarball on another host;
  - refuses sums that are not exactly the eight, another version, and a pre-release.
- `sums-asset`: accepts `github-actions[bot]`'s upload; refuses a person's, none, two, a draft and another tag.
- The real npm: allowed for `promote.yml` on `main`; refused on another branch, for `release.yml` started by hand, and for another repository.
- `promote.yml`:
  - its trigger, `main` only, and the shared queue;
  - the version only through `env`, no secrets, no write permission;
  - the order of the check's steps, the staging test, and the approval with the bytes again;
  - the same promote, smoke, rollback condition and issue as `release.yml`;
  - real npm only, pinned actions, no cache.
- `RELEASING.md`: the section and the trusted publisher entry.

## From the fresh review

- **Blocking, fixed (tests first): Promote did not look at the Release run.** A version whose real repo or production smoke had failed, or that had been rolled back, could be promoted with only the approval to stop it. `check` now reads the tag's Release run and its jobs (`release-run`, above). Five tests, seen failing:
  - a run that only stopped is accepted;
  - refused: a failed real repo, staging test or production smoke;
  - refused: a promotion or rollback that ran, and a staging job that did not publish;
  - refused: a job cancelled while it ran or with the whole run, a run still going, one that succeeded, and one of another tag;
  - the issue names Promote.
- **Fixed:**
  - A changed copy of `promote.yml` on a branch could move tags. The trusted publishers are now bound to environments (above).
  - The version check took any line of a multi-line input. It now matches the whole input.
  - The check's artifacts are uploaded with `overwrite`, for a re-run.
  - The trust in the sums' uploader is stated as it is.
- **Logged:**
  - Checking npm's provenance attestation (the workflow `release.yml` at `refs/tags/v<version>`) would tie the bytes to the Release run without trusting the release's asset. Not done.
  - After the approval, `promote`'s registry check compares npm with the bytes just fetched from npm. It proves nothing new, and `fetch` has just checked them against the sums.

## What only a real run can show

- That npm accepts `npm dist-tag add` from `promote.yml` with its own trusted publisher entries, bound to `production` and `rollback` (the owner adds them; `RELEASING.md`).
- Whether such an entry expires when unused for 2 days.
- The first version with sums on its release is 0.6.3 (ADR 0108). Releases before it cannot be promoted this way.

## Consequences

- A release whose run published but could not finish can be promoted without anyone holding npm rights by hand, with the same checks.
- The owner adds sixteen trusted publisher entries before the first use, two for each package.
- The Release workflow is unchanged.
