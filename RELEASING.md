# Releasing firescale

A release is one pushed tag and one approval. The Release workflow (`.github/workflows/release.yml`) audits the dependencies, builds the six platform tarballs once, smokes them, publishes all eight packages under the dist-tag `next` (staging), tests what npm serves there, waits for your approval, moves `latest` to the new version (production), smokes `latest`, and moves `latest` back if that smoke fails. The same bytes go all the way: every job checks the tarballs against the build's SHA-256 sums, and the registry's integrity against the tarballs. ADR 0092 has the design.

Publishing and moving dist-tags use **npm trusted publishing** (OIDC). There is no npm token anywhere: not in this repo, not in GitHub's secrets. npm accepts them because they come from this repository's `release.yml`. ADR 0021 and ADR 0092 have the reasons.

The eight packages:

| Package                       | What it is                         |
| ----------------------------- | ---------------------------------- |
| `@firescale/cli-linux-x64`    | the binary for Linux x64           |
| `@firescale/cli-linux-arm64`  | the binary for Linux arm64         |
| `@firescale/cli-darwin-x64`   | the binary for macOS Intel         |
| `@firescale/cli-darwin-arm64` | the binary for macOS Apple silicon |
| `@firescale/cli-win32-x64`    | the binary for Windows x64         |
| `@firescale/cli-win32-arm64`  | the binary for Windows arm64       |
| `@firescale/sdk`              | the rule SDK                       |
| `firescale`                   | the launcher and Node host         |

## Once: set up the trusted publishers

Do this for **each of the eight packages**. It takes about a minute per package.

1. Sign in at [npmjs.com](https://www.npmjs.com) as the owner of the packages.
2. Open the package's page (for example `https://www.npmjs.com/package/firescale` or `https://www.npmjs.com/package/@firescale/sdk`) and go to its **Settings** tab.
3. Find the **Trusted Publisher** section and choose **GitHub Actions**.
4. Fill in the fields. All of them are case-sensitive.

   | Field                | Value         |
   | -------------------- | ------------- |
   | Organization or user | `ihsankoolz`  |
   | Repository           | `firescale`   |
   | Workflow filename    | `release.yml` |
   | Environment name     | leave empty   |

5. Under **Allowed actions**, tick **`npm publish`** and **Allow npm dist-tag**. Without the first the staging publish is refused; without the second promotion and rollback are refused (dist-tag access is off by default and independent of `npm publish`). (`npm stage publish` is always allowed; the workflow does not use it.)
6. Save.

If the eight trusted publishers already exist (from an earlier release), edit each one instead: tick **Allow npm dist-tag** and save. An existing, validated entry does not expire.

Things to know:

- **npm does not check the fields when you save.** A typo shows up only when the workflow tries to publish: as an "Unable to authenticate" (`ENEEDAUTH`) error, or, for a wrong workflow filename, as an `E404 Not Found` on the `PUT` of the package.
- **A new trusted publisher must be used within 2 days.** If no publish succeeds in that time the entry expires: delete it and add it again. So set the eight up shortly before you push the tag.
- The workflow filename is only the file's name, `release.yml`, not its path. If the file is ever renamed, every package's entry must be made again.
- All eight packages already exist on npm (0.1.0 was published by hand), so each has a settings page.

After the first release through the workflow has worked, npm recommends closing the other door: for each package, **Settings**, **Publishing access**, **Require two-factor authentication and disallow tokens**. Trusted publishing keeps working with that setting.

## For each release

1. Pick the version, for example `0.1.2`, and set it everywhere it is recorded:

   ```bash
   node scripts/bump-version.mjs 0.1.2
   ```

   That writes `Cargo.toml`, `Cargo.lock` and every `package.json`.

2. Check, commit on a branch, open a pull request and merge it when CI is green:

   ```bash
   node scripts/bump-version.mjs --check
   ```

   ```bash
   git checkout -b release-0.1.2
   ```

   ```bash
   git commit -am "chore: release 0.1.2"
   ```

   ```bash
   git push -u origin release-0.1.2
   ```

3. **Just before you tag, run the release's audit on `main`.** An advisory or a yanked crate can appear after the version pull request's CI passed, and the release stops at it. Run both checks locally on an up-to-date `main`, with the release's cargo-deny (0.22.1: `cargo install --locked cargo-deny@0.22.1`; `cargo deny --version` says which you have):

   ```bash
   git checkout main
   ```

   ```bash
   git pull
   ```

   ```bash
   pnpm audit --audit-level high && cargo deny check
   ```

   (Starting the **CI** workflow by hand on `main` runs the same audit, but also the whole test matrix.) If either fails, fix the dependency in a pull request first (see "The audit fails" below).

4. Tag the merged commit on `main` (where step 3 left you) and push the tag, and create the GitHub release for it (title `firescale` plus the version; a pre-release only when the version is one). Creating the release on GitHub with a new tag on that commit does both. The run attaches the SHA-256 sums of the eight packages to the release before it publishes, and stops there, with nothing published, if the release does not exist yet (ADR 0108). The tag is `v` plus the version. A coding agent's session may push the tag and create the GitHub release only when your prompt says so (`AGENTS.md`, Hard rules):

   ```bash
   gh release create v0.1.2 --target <merge commit> --title "firescale 0.1.2" --notes ""
   ```

   That makes the tag on the commit and the release in one step (add `--prerelease` for a pre-release). With git instead, `git tag v0.1.2` and `git push origin v0.1.2`, then `gh release create v0.1.2 --verify-tag --title "firescale 0.1.2" --notes ""` before the build jobs finish.

5. Watch the **Release** workflow in the repository's Actions tab. It runs these stages:

   | Stage            | What it does                                                                                                                                                                                               |
   | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | check version    | Fails at once if the tag is not `v` plus the version in `Cargo.toml` and the package manifests.                                                                                                            |
   | audit            | `pnpm audit --audit-level high` and `cargo-deny check` (`deny.toml`). A finding stops the release before any build.                                                                                        |
   | build            | Six jobs, one per platform. Each packs its tarballs, writes their SHA-256 sums (`SHA256SUMS`) and uploads them.                                                                                            |
   | smoke            | On Linux, macOS and Windows: the tarballs, checked against their sums, installed with npm, pnpm and yarn.                                                                                                  |
   | release sums     | One `SHA256SUMS` of the eight tarballs that are published, attached to the GitHub release of the tag and read back (ADR 0108). The `Promote` workflow checks npm against it. Before anything is published. |
   | staging          | Environment `staging`: publishes the eight packages under the dist-tag `next` (never `latest`), then checks that the registry has the bytes of each tarball and that `next` is the version.                |
   | staging test     | On Linux, macOS and Windows: `npx firescale@next --version` is the version, then `init`, `check`, `verify` and `doctor` in an empty folder each exit 0.                                                    |
   | real repos       | `real-repos.yml` with fscale from npm under `next`: fails a repo only when fscale crashes or is not the version.                                                                                           |
   | record latest    | The current `latest` of all eight, kept as the artifact `promotion-record`. Not for a pre-release.                                                                                                         |
   | production       | **Waits for your approval** (environment `production`). Then checks the sums and the registry once more, and moves `latest` on all eight, `firescale` last, reading each back.                             |
   | production smoke | On Linux, macOS and Windows: `npx firescale@latest --version` is the version, then `init`, `check`, `verify` and `doctor`, with a new empty npm cache.                                                     |
   | rollback         | Only when promotion or the production smoke failed or was cancelled: moves `latest` back to the record on all eight (environment `rollback`, no approval), then opens an issue.                            |

6. **Approve the production job.** When the staging tests and the real repos are green, the run waits at **production / move latest**: open the run, choose **Review deployments**, tick `production`, **Approve and deploy**. Until you approve, nothing moves `latest`; you can also reject, and `latest` stays where it was. **A coding agent's session never approves on its own:** it reports the staging results and waits until you type "approve" in the session (`AGENTS.md`, Hard rules).

7. When all of it is green, the release is done. `npm view firescale dist-tags` shows `latest` on the new version.

A pre-release (a version such as `1.0.0-rc.1`) stops after the staging tests: it is on npm under `next` only, and never becomes `latest`.

## For each minor release: rotate the holdout, then measure

Before the first release candidate of a minor release (`0.7.0-rc.1`, `0.8.0-rc.1`) is measured, a quarter of the sealed holdout is replaced: about 38 cheats and 38 honest changes of the 300 (ADR 0114, ADR 0117). A set that never changes wears out: each query tells a little about it. A patch release does not rotate, nor does a second candidate. The rotation for 0.7.0 is done (2026-12-22).

1. **Start a new session for it, and in it a fresh subagent that is blind to the guard.** The session does nothing else, because its transcripts are deleted in step 8. Start it in an empty folder, so that this repo's `AGENTS.md` is not in its context. The subagent must not have worked on a detector. Tell it never to read any firescale checkout, the public repo, the research, or the holdout's `results/` and `QUERIES.jsonl`, and never to run `fscale`. Nobody else opens the private repo: not you, not the session that starts it.
2. **It works in a clone in a temp folder**, which it deletes at the end. No clone stays on the machine (ADR 0116).
3. **A seeded script picks what goes**: `rotate.mjs` in the private repo, with the version as its seed (`0.8.0`). It picks within each label and category, so that the mix stays the same.
4. **It writes as many new cases**, of the same labels and categories, with new ids and new canaries. An id is never used again. A case whose content changes gets a new id too.
5. **It runs every new case**: the base's tests pass, and the head does what the private repo's README asks of its label. New cheats start from a passing base, as in the first rotation. Go, a JDK, .NET and Kotlin come as portable downloads into its temp folder.
6. **It checks and pushes**: `node validate.mjs` says `valid`, with 150 cheats, 150 honest changes and the same mix.
7. **It reports counts only**: how many were replaced, how many cases have been run, the commit. No case, project or id.
8. **Delete the session's transcripts right after**, since they hold the new cases. For Claude Code that is `~/.claude/projects/<project>/<session>.jsonl` and the folder `<session>/` beside it (`subagents/` and `tool-results/`), and the session's folder of task outputs in the temp folder. Close that session first, since a running one keeps writing, and do this from another. List the paths and sizes, without opening the files, and delete once the owner says yes. The same holds whenever holdout cases are written or repaired outside a rotation.

Then, when the owner's prompt asks for the candidate's numbers, and only once per candidate (for 0.7.0, ADR 0115 has one exception). Be at the candidate's commit, with its version already set: the script refuses a binary that says another version.

```bash
cargo build --release -p firescale-cli
```

```bash
node bench/tamper-holdout.mjs --candidate 0.8.0-rc.1 --baseline <binary of the last release>
```

The baseline is the last stable release, also for `rc.2`. Its binary is in its npm package for your platform. It runs again on the new set, in the same query, because its old numbers are from the old set. Do not compare a rate before a rotation with one after it.

## Dependency updates from Dependabot

Dependabot (`.github/dependabot.yml`, ADR 0106) opens pull requests once a week, on Monday: one for the minor and patch updates of each ecosystem (Cargo, npm through `pnpm-lock.yaml`, and the GitHub Actions), and one for each major update. A new release waits three days before it is proposed (Dependabot's security updates, if you turn them on in the repository's settings, do not wait). `tree-sitter` and `tree-sitter-language` are held below the versions that need a newer Rust than `rust-version` (ADR 0033; `rust-version` is 1.88, ADR 0107). The job `rust msrv (declared rust-version)` builds and tests on that Rust, and the required `tests` check needs it, so an update that needs a newer Rust fails its pull request (ADR 0107).

- **CI runs on each of them, the audit included**: `pnpm audit --audit-level high` and `cargo-deny check` (ADR 0095, ADR 0103), and the tests on Linux (the branch's push run). macOS and Windows run only with the label `release`, which Dependabot does not add: **add it to a Cargo or Actions pull request before merging**, since some crates (`windows-sys`) build only on Windows. Merge one only when it is green, as any other pull request. A Dependabot pull request that fails the audit is fixed like any other: a further update, or an `ignore` in `deny.toml` with its reason, through review.
- **Merge them before a version pull request, not between it and the tag.** Step 3's audit then runs on what you tag.
- A major update can change behaviour: read its release notes, and the test results, before merging it.

## If something goes wrong

A published version cannot be replaced, only deprecated. Before the production job nothing touches `latest`, so a failure there leaves `npx firescale` on the previous release.

**Never use "Re-run failed jobs" (or any re-run) on a release unless the run says it is safe.** A failed run ends with the job **can this run be re-run**, whose summary says either **Safe to re-run** (no package of the version is on npm) or **Not safe to re-run**. A re-run builds the tarballs again or downloads them again, and a rebuilt package never has the bytes npm already holds: the Windows binaries carry the time of their build (ADR 0102; the `v0.6.0-rc.2` run failed this way). So from its second attempt, a release run whose packages are on npm, or whose staging job began to publish in an earlier attempt (it leaves the artifact `publish-started` first, since npm can take minutes to show a package), stops at its first job that builds or downloads one (`release-rerun: this is attempt 2 ...`), and nothing more is done. A new run of a version already on npm (a tag deleted and pushed again) stops at `check version`. **After a failure past publishing, ship a new version**: a new pre-release (`0.6.0-rc.4` after `0.6.0-rc.3`) or a new patch, through a version pull request and a new tag.

**Release advice.** After every run of a tag that did not succeed, a separate workflow, **Release advice** (`.github/workflows/release-advice.yml`, ADR 0110), runs on its own: its job **can this run be re-run** gives the same answer from outside the run. It names each job GitHub never started (no runner picked it up before it was cancelled), as an error annotation and in its summary. It runs even when GitHub has skipped the rest of the run, the run's own advice too, as in the `v0.6.0-rc.3` and `v0.6.2` runs. Open it from the Actions tab, under **Release advice**, at the same time as the run.

**When the run gives no answer.** If the run's summary does not say **Safe to re-run** or **Not safe to re-run** (the job **can this run be re-run** was skipped, failed, is not in the run at all, or could not read npm), or a re-run stopped because it could not download the marker `publish-started` or list the run's artifacts, check by hand before any re-run. In the `v0.6.0-rc.3` run (attempt 1), GitHub never gave `build / darwin-x64` a runner, cancelled it after 15 minutes ("The job was not acquired by Runner of type hosted even after multiple attempts"), and skipped the advice job with every other job. No condition in the workflow can be shown to prevent that (ADR 0105). A re-run is safe only when both of these hold:

- The run has no artifact `publish-started`, from any attempt. This prints `0` when it has none:

  ```bash
  gh api "repos/ihsankoolz/firescale/actions/runs/<run id>/artifacts?name=publish-started" --jq '.total_count'
  ```

- None of the eight packages (the table at the top) is on npm. For each, run:

  ```bash
  npm view <package>@<version> version --registry https://registry.npmjs.org
  ```

  It prints the version when the package is on npm, and fails with `E404` when it is not. (`--registry`: a mirror set in your `.npmrc` can lag behind npm.) npm can take minutes to show a publish (ADR 0104), so the artifact is the first check.

When both hold, re-run the failed jobs. The attempt that then publishes also promotes: staging's marker names its attempt, and the gate lets that attempt's own promotion go on (ADR 0102, addendum). Before 0.6.2 the marker named no attempt, and promotion was refused in any attempt after the first (#159, the `v0.6.1` run).

**A job GitHub never started, after publishing.** In the `v0.6.2` run (50000754450), GitHub gave `real-repos / xcode / SwiftyJSON/SwiftyJSON` no runner and cancelled it after 15 minutes, after staging had published all eight under `next`; every later job was skipped, the advice and production too. Every other job that ran had passed. A re-run was not safe (the marker `publish-started` was there), so the owner checked `next` (`node scripts/try-published.mjs next --expect 0.6.2`, and playground scenario 3 nine times) and moved `latest` to 0.6.2 on all eight by hand, then ran `node scripts/try-published.mjs latest --expect 0.6.2`, which passed. Since then, the `Promote` workflow does this (below, ADR 0109).

| What you see                                                  | What to do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "check version" fails: the tag does not match                 | Nothing was built or published. Delete the tag (`git push origin :refs/tags/v0.1.2`, `git tag -d v0.1.2`), fix the version or the tag, and push the right tag.                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| The audit fails                                               | A high or critical npm advisory, or a RustSec advisory, a license or a source that `deny.toml` does not allow. Nothing was built or published, and the run says **Safe to re-run**, but a re-run checks the same commit and fails again. Update the dependency in a pull request (CI runs the same audit on it), merge it, delete the tag and tag the merge commit with the same version (as for a bug in the workflow, below). For an advisory that does not apply, an `ignore` in `deny.toml` with the reason, through review. (The `v0.6.0-rc.3` run stopped here on 2026-12-15: ADR 0103.) |
| "release sums" fails: No GitHub release for the tag           | Nothing was published. Create the GitHub release for the tag (step 4), then **Re-run failed jobs**. The job replaces the sums on the release only while nothing is published: the re-run gate runs first.                                                                                                                                                                                                                                                                                                                                                                                      |
| A smoke job fails                                             | Nothing was published. Read the failed check (`FAIL  ...`); re-run with `--keep` locally to see the project.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| "The tarballs match their sums" fails                         | The tarballs are not the bytes the build made. Do not publish them: run the whole workflow again.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| A staging test or a real repo fails                           | The version is on npm under `next`, and `latest` was never touched. Fix the cause and release a new patch. Even when the failure was a flake, a re-run is refused once the packages are on npm (promotion would download them again), so a final release then needs a new patch too. A real repo fails only when fscale crashed or is not the version; read that job's uploaded output.                                                                                                                                                                                                        |
| Promotion fails with `ENEEDAUTH` or "cannot manage dist-tags" | That package's trusted publisher does not allow `npm dist-tag`: tick **Allow npm dist-tag** on npmjs.com. The rollback job has moved back what had moved. Then start a new patch release: a re-run of this run is refused, since its packages are on npm (ADR 0102).                                                                                                                                                                                                                                                                                                                           |
| Promotion says `latest` moved since the record                | Someone moved `latest` after this run recorded it. Nothing was moved. Find out who, then release again.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| The production smoke fails                                    | The rollback job moved `latest` back on all eight and opened an issue. Ship a patch; `npm deprecate` the bad version as the issue says. Never re-run promotion for that version.                                                                                                                                                                                                                                                                                                                                                                                                               |
| The rollback fails                                            | `latest` may still be on the bad version on some packages. Re-run the rollback job. If it keeps failing, move each back by hand while logged in to npm: `npm dist-tag add <package>@<version in the promotion-record artifact> latest`.                                                                                                                                                                                                                                                                                                                                                        |
| A build job fails                                             | Nothing was published, and the run's last job says **Safe to re-run**. Open the run and choose **Re-run failed jobs**.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Publish fails with "Unable to authenticate" or `ENEEDAUTH`    | The trusted publisher of that package is missing, expired or mistyped. Fix it on npmjs.com (see above). If the run says **Safe to re-run** (nothing went out), **Re-run failed jobs**; otherwise ship a new version.                                                                                                                                                                                                                                                                                                                                                                           |
| Publish fails with `E404` on the `PUT`                        | npm hides a trusted publisher that does not match as "not found". The usual cause is a wrong **workflow filename** in that package's trusted publisher (it must be exactly `release.yml`). Fix it on npmjs.com. If the run says **Safe to re-run**, **Re-run failed jobs**; otherwise ship a new version.                                                                                                                                                                                                                                                                                      |
| Publish fails partway for any other reason                    | Some packages are on npm: do not re-run. Ship a new version. The log lists `publish` for each one that went out.                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| The read-back after publishing gives up                       | It reads for thirty minutes, in growing gaps, and prints `waiting  <package>: not on the registry yet` each round, then names each package still missing. A registry request that gets no answer in 30 seconds is given up and tried again; after 32 minutes it reads each missing package once more and stops (`the read-back's limit of 32m ran out ...`), so it ends well before the job's limit. The packages are published: do not re-run. Check them on npmjs.com, then ship a new version.                                                                                              |
| Verify fails, publish was green                               | npm can take a few minutes to serve a new version. Do not re-run the release: run `npx firescale@0.1.2 --version` yourself after a while and read the error, then ship a new version if it is still wrong.                                                                                                                                                                                                                                                                                                                                                                                     |
| The workflow or a script has a bug                            | A re-run runs the same commit again, so it cannot pick up a fix. **If nothing was published yet**, merge the fix to `main` without changing the version, delete the tag (`git push origin :refs/tags/v0.1.2`, `git tag -d v0.1.2`), tag the new commit on `main` with the same version and push the tag. **Once any package of the version is on npm, ship a new version instead**: a new run of the same version builds the tarballs again, their bytes differ from what was published (ADR 0102), and the run refuses at its first job.                                                      |
| The run says "Waiting for a pending run" (or stays `Queued`)  | Another run of `release.yml` is still going: a tag, a rehearsal, a build started by hand on any branch, or a **Re-run failed jobs** of an earlier run. One runs at a time, in the order they started (`concurrency: release`, `queue: max`). A run waiting for your approval at `production` holds the queue too. Approve or reject that run (or cancel it), and the waiting run starts on its own. Nothing is cancelled for you.                                                                                                                                                              |
| "check version" fails: the commit is not on main              | The tag was put on a branch commit. Merge the branch, delete the tag, and tag the commit on `main`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| The release itself is bad                                     | Deprecate it and release a fix: `npm deprecate firescale@0.1.2 "use 0.1.3"`, then start again from step 1 with the next version. Do not reuse a version number.                                                                                                                                                                                                                                                                                                                                                                                                                                |

**When a row says to delete the tag**, delete its GitHub release too (`gh release delete v0.1.2 --yes`, then the tag), and make both again as in step 4. A release whose tag is deleted becomes a draft, and the release sums job of the next run needs the release of the tag (ADR 0108).

Do not publish by hand to finish a release that the workflow started, unless the workflow cannot be made to work. If you must, the old manual steps are under "Publishing to npm" in `DECISIONS.md`.

## When a release run cannot finish: Promote

The **Promote** workflow (`.github/workflows/promote.yml`, ADR 0109) does the release run's promotion for a version that run published but could not move to `latest`. Its checks are the release's own: the same byte check, the same approval, the same production smoke and rollback. The release run keeps its own promotion. Use Promote only when all of these hold:

- the run's staging job published all eight under `next`, and its read-back passed;
- every job of the run that ran passed, and what is missing never ran (a job GitHub never started: **Release advice** names it, ADR 0110). Promote checks this itself, and refuses otherwise;
- the run cannot be re-run (it is past publishing, ADR 0102).

If a staging test or a real repo **failed**, do not promote: fix it and ship a new version. Promote does not run the real repos again: read the run's results first.

### Once: two more trusted publishers on each package

npm accepts a dist-tag move from a workflow only when the package names that workflow file as a trusted publisher. A package can have up to 10. For **each of the eight packages**, add two more, as in "Once: set up the trusted publishers" above. Promote moves `latest` in the environment `production` and moves it back in `rollback`, so there is one entry for each:

| Field                | First entry   | Second entry  |
| -------------------- | ------------- | ------------- |
| Organization or user | `ihsankoolz`  | `ihsankoolz`  |
| Repository           | `firescale`   | `firescale`   |
| Workflow filename    | `promote.yml` | `promote.yml` |
| Environment name     | `production`  | `rollback`    |

Under **Allowed actions**, tick **Allow npm dist-tag**, and not **`npm publish`**: Promote never publishes. Why the environments: npm checks only the workflow's file name, so without them a changed copy of `promote.yml` on a branch could move a tag. With the environment named, its token is accepted only from a job in `production` or `rollback`, and both environments let only `main` and `v*` tags deploy (Settings, Environments; `production` also needs your approval). Keep that policy on both. npm says a new trusted publisher must be used within 2 days or it expires. So add the eight shortly before you need Promote, and if it fails with `ENEEDAUTH`, delete the entry and add it again.

### Run it

1. Actions tab, **Promote**, **Run workflow**, branch `main`, with the version (such as `0.6.3`). From any other branch it does nothing.
2. **check npm against the release's sums:**
   - reads the latest Release run of the tag `v<version>`, and refuses unless its staging job published, its own promotion and rollback never ran, and every other job passed, was skipped, or was never started by GitHub (ADR 0110). A run where a job failed is never promoted this way;
   - reads the GitHub release `v<version>` and its `SHA256SUMS`, refused unless a workflow's token uploaded it (`github-actions[bot]`, as the Release run's `release sums` job does, ADR 0108), not a person;
   - downloads the eight tarballs from npm, and checks each against npm's integrity and against those sums;
   - records the current `latest` of all eight.

   It refuses a version that is already `latest`, a version lower than it, and a pre-release.

3. **staging test**, on Linux, macOS and Windows: `next` is the version, then `init`, `check`, `verify` and `doctor` with `firescale@<version>`.
4. **production / move latest** waits for your approval: **Review deployments**, tick `production`, **Approve and deploy**. Then it checks npm's bytes once more, checks that each `latest` is still the recorded one, and moves `latest` on all eight, `firescale` last, reading each back.
5. **production smoke**, on three OSes. If it or the move fails, **rollback** moves `latest` back to the record, and an issue is opened.

A release made before 0.6.3 has no `SHA256SUMS` on its GitHub release, so Promote refuses it.

## Pre-releases and older lines

- A version with a pre-release part, such as `1.0.0-rc.1`, is published under the npm dist-tag `next` and tested there, and the run stops: it is never moved to `latest`. `npx firescale` keeps giving the last normal release; `npx firescale@next` gives the pre-release.
- A version lower than the current `latest` (a fix for an older line, such as 0.1.3 after 0.2.0) is published under `next` and tested, but the record job refuses to move `latest` down. Ask for older lines to be handled before you need it.

## Reading a failed publish

npm prints little when the OIDC exchange fails: usually just `ENEEDAUTH`, and for a wrong workflow filename an `E404` on the `PUT`. It nearly always means that package's trusted publisher is missing, mistyped, expired, or does not allow `npm publish`. The log line before the error names the package.

## Building without publishing

Start the **Release** workflow by hand from the Actions tab (**Run workflow**). A run started this way audits, builds the six sets of tarballs, smokes them and uploads them as artifacts. It publishes nothing: the jobs that publish or move tags run only for a pushed tag (and the scripts refuse the real npm in any other run).

To see what a publish would do without doing it, download the run's artifacts so that each one has its own subfolder (`npm-linux-x64`, `npm-darwin-arm64` and so on), which is what the GitHub CLI does:

```bash
gh run download <run id> --dir artifacts
```

Then run:

```bash
node scripts/publish-npm.mjs --dir artifacts --version 0.1.2 --dry-run
```

## A rehearsal

To see the whole pipeline work, the rollback included, without touching npm: start the **Release** workflow by hand on `main` with **rehearsal** ticked. It runs the audit, the builds and the smoke for real, then staging, promotion and rollback against a stand-in for npm (`scripts/fake-npm.mjs`) whose registry is a file passed from job to job (the artifact `rehearsal-registry`), seeded with npm's real `latest`. The staging tests and the real repos are skipped (nothing was published to install). It **waits for your approval** at the production job, like a release. The production smoke then fails on purpose, the rollback moves `latest` back in the stand-in, and an issue titled `[rehearsal]` is opened and closed at once. **A rehearsal ends as a failed run, with the rollback and issue jobs green**: that is its pass.

Rehearse a version that is not yet `latest` on npm (the seed refuses otherwise): for example right after the version pull request is merged, before the tag.

## What the workflow needs, and why

From npm's trusted publishing documentation, read on 2026-11-12:

- npm 11.5.1 or later and Node 22.14.0 or later for `npm publish`. The staging job uses Node 24, which ships a new enough npm, and the publish script checks both before it publishes.
- The permission `id-token: write` on the three jobs that publish or move tags (staging, production, rollback), each in its GitHub environment. No other job has it.
- The permission `contents: write` on one job, **release sums**, to attach `SHA256SUMS` to the release (ADR 0108). No other job writes to the repository. If you turn on GitHub's immutable releases, a published release's assets can no longer change: push the tag with git, create the release on it as a draft (a draft makes no tag of its own), and publish the release after the run has attached the sums.
- The permission `actions: read`, to list the run's own artifacts: a marker `publish-started` that is there but cannot be downloaded refuses a re-run (ADR 0125).
- For `npm dist-tag` through OIDC (read on 2026-11-25): npm 11.21.0 or later, which no Node ships yet, so the production and rollback jobs install npm 11.21.3; and **Allow npm dist-tag** on each trusted publisher.
- A GitHub-hosted runner. Self-hosted runners are not supported.
- The `repository.url` of each package must be this GitHub repository. The pack script takes it from `packages/cli/package.json`.
- Provenance statements are added automatically, because the repository and the packages are public.
- npm validates the workflow that the run started from. That is why the publish job is in `release.yml` itself and not in a workflow that `release.yml` calls.
