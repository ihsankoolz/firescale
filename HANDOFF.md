# Handoff

Current state of the project, so a new session can resume cold. Updated in every milestone's pull request.

## In progress

**0.7.0, Track M: honest measurement for the tamper guard, the run of 2026-12-22** (DECISIONS.md, "0.7.0, Track M"; ADRs 0111 to 0119). Worktree `../fs-track-m-wt`. Another session runs at the same time. Nothing under `crates/core/src/tamper/` changes, no version change, no tag. Pull request 1: intervals, McNemar and clustered bootstrap (ADR 0111), #168. Pull request 2: the negative set, `bench/tamper-negatives.json` (ADR 0112). Pull request 3: its labels, `bench/tamper-labels.json` (ADR 0113). Pull request 4: the sealed holdout's script, `bench/tamper-holdout.mjs` (ADR 0114); no clone is kept, and **never clone or open `firescale-holdout` yourself** (ADR 0116). Pull request 5: 0.6.2 measured on all sets (`bench/RESULTS.md`, first section); the holdout's next query is for the first 0.7.0 release candidate. The holdout was rotated for 0.7.0 and all its cases are run (ADR 0117); do not rotate again before 0.8.0. After 0.7.0 comes the false-alarm round; its first job is logged in DECISIONS.md, "The false-alarm round, after 0.7.0". **The target for 0.7.0 is fixed in ADR 0115: do not change it, or what counts as outright, to pass it.** Waiting for the owner: DECISIONS.md, "Needs your decision" in that section.

**0.7.0 Track D, new tamper detectors, the run of 2026-12-22** (DECISIONS.md, "0.7.0 Track D"; ADRs 0120 to 0129). Worktree `../fs-track-d-wt`. Every new detector only reports. Pull request 1: `test-special-cased` (ADR 0120, `crates/core/src/tamper/special.rs`), #169. Pull request 2: `test-detected` (ADR 0121, `undertest.rs`). Pull request 3: `equality-faked` and `runtime-patched` (ADR 0122, `fakes.rs`). Pull request 4: `hook-weakened` (ADR 0123, `hookchecks.rs`), for the first corpus's largest group of misses. Pull request 5: `e2e-weakened`, `timeout-raised` and `eval-weakened` (ADR 0124, `e2e.rs`, `evals.rs`). Pull request 6: the leftovers of 0.6.2 (ADR 0125). All six merged (#169, #174, #175, #178, #180, #181). **The owner's decisions of 2026-12-22 on it** follow, one pull request each: when a new kind may block (ADR 0126); honest small mappings in `test-special-cased` accepted and logged (ADR 0120, addendum); `cfg!(test)` is `test-detected` (ADR 0127), and `#[cfg(not(test))]` is left out of 0.7.0 and parked for the false-alarm round (closed #190). The guard's heading names only what was found. A test file nested more than 1,000 levels deep is `not-checked` (ADR 0128, `depth.rs`). Only a Stop hook makes up for a lost Stop hook (ADR 0129).

**0.7.0 Track D, new tamper detectors, the run of 2026-12-22** (DECISIONS.md, "0.7.0 Track D"; ADRs 0120 to 0129). Worktree `../fs-track-d-wt`. Every new detector only reports. Pull request 1: `test-special-cased` (ADR 0120, `crates/core/src/tamper/special.rs`), #169. Pull request 2: `test-detected` (ADR 0121, `undertest.rs`). Pull request 3: `equality-faked` and `runtime-patched` (ADR 0122, `fakes.rs`). Pull request 4: `hook-weakened` (ADR 0123, `hookchecks.rs`), for the first corpus's largest group of misses. Pull request 5: `e2e-weakened`, `timeout-raised` and `eval-weakened` (ADR 0124, `e2e.rs`, `evals.rs`). Pull request 6: the leftovers of 0.6.2 (ADR 0125). All six merged (#169, #174, #175, #178, #180, #181). **The owner's decisions of 2026-12-22 on it** follow, one pull request each: when a new kind may block (ADR 0126); honest small mappings in `test-special-cased` accepted and logged (ADR 0120, addendum); `cfg!(test)` is `test-detected` (ADR 0127), and **`#[cfg(not(test))]` waits for the owner**: with it the negative set gives 82, over ADR 0115's 81. The guard's heading names only what was found. A test file nested more than 1,000 levels deep is `not-checked` (ADR 0128, `depth.rs`). Only a Stop hook makes up for a lost Stop hook (ADR 0129), and only one of the same agent: a move to another is `hook-moved`, for approval (ADR 0130).

**Releasing 0.6.2** (DECISIONS.md, "0.6.2", "Releasing 0.6.2"). #162 merged as `27c3e29`, tagged `v0.6.2`. GitHub gave one real-repos job no runner after publishing, so the run never reached production; the owner moved `latest` to 0.6.2 on all eight by hand on 2026-12-18, after `try-published` and scenario 3 against `next`. A session pushes a release tag only when the owner's prompt says so and never approves production: it waits for the owner to type "approve" (`AGENTS.md`, `RELEASING.md`).

**0.6.2, the run of 2026-12-17** (DECISIONS.md, "0.6.2"). 0.6.1 is tagged (`v0.6.1` on `c101b3b`, 2026-12-17); its promotion was refused by the re-run gate (#159), so `latest` stayed 0.6.0 until the owner moved it to 0.6.2 by hand on 2026-12-18; 0.6.1 stays on `next` only (that question is answered). Worktrees `../fs-062a-wt` to `../fs-062f-wt`. Pull request 1: the owner's 0.6.1 decisions recorded (ADR 0099; #146 closed), merged as #156. Pull request 2: `rust-version` 1.88, `globset` and `ignore` no longer held (ADR 0107, addendum), merged as #157. Pull request 3: a `verify` hook and the npm package `fscale` are no stop hook for the tamper guard (ADR 0045, addendum), merged as #158. Pull request 4: the flaky closed-port tests use port 1, merged as #160. Pull request 5: a re-run attempt's own promotion goes on (ADR 0102, addendum); 0.6.1's run was refused there, so 0.6.1 is on `next` only and `latest` is 0.6.0 (#159), merged as #161. Pull request 6: version 0.6.2 and `CHANGELOG.md`. **To release:** both audits on an up-to-date `main`, then tag `v0.6.2` on its merge commit, title `firescale 0.6.2`; the production approval is the owner's. Still waiting for the owner: the rest of DECISIONS.md, "Needs your decision (this run)", in the 0.6.2 section.

**0.6.1, the run of 2026-12-16** (DECISIONS.md, "0.6.1"). Worktree `../fs-061-wt`. Pull request 1: #146, a failed second run says so (ADR 0099, addendum); the second run did happen, and failed 1 time in 3. Merged as #149. Pull request 2: `npx --yes firescale@next` and `@latest` are firescale's own hook entry (ADR 0100, addendum), merged as #150. Pull request 3: the tamper guard counts a stop hook only when fscale is the whole command (ADR 0045, addendum); no new false finding, no new miss, one held-out case caught, merged as #151. Pull request 4: CI builds and tests on the declared Rust 1.85; `globset` and `ignore` pinned back for it (ADR 0107), merged as #152. Pull request 5: a 30 s timeout on each registry request and a 32-minute deadline on the read-back (ADR 0104, addendum), merged as #153. Pull request 6: the owner's approval of #141's changed test values, recorded in ADR 0104 and DECISIONS.md, merged as #154. Pull request 7 (worktree `../fs-061g-wt`): version 0.6.1 and `CHANGELOG.md`. **To release:** run both audits on an up-to-date `main`, then tag `v0.6.1` on its merge commit, title `firescale 0.6.1`. Tagged `v0.6.1` on 2026-12-17.

**0.6.0-rc.4, release fixes, the run of 2026-12-15** (DECISIONS.md, "0.6.0-rc.4"). rc.3 is on npm under `next`, but its release run (49561110566) failed at the read-back; do not re-run it. Worktree `../fs-rc4-wt`. Pull request 1: the read-back waits thirty minutes, the staging job's limit is 50 minutes (ADR 0104), #141. Pull request 2: the re-run advice after a cancel: the condition is right (two experiments), GitHub's skip in rc.3 is unexplained, `RELEASING.md` says how to check by hand (ADR 0105), #142. Pull request 3: Dependabot for Cargo, npm and Actions, weekly, minor and patch grouped (ADR 0106), #143. Pull request 4: reproducible Windows builds written down in ADR 0102's "Not done" (`/Brepro` or `/DEBUG:NONE`; the linker's image is not pinned), not built, #144. Pull request 5: version 0.6.0-rc.4 and `CHANGELOG.md`. **To release:** run step 3's audit on an up-to-date `main`, then tag `v0.6.0-rc.4` on its merge commit, title `firescale 0.6.0-rc.4`. No tag was pushed. Waiting for the owner: DECISIONS.md, "Needs your decision (this run)", in the rc.4 section.

**Issues #123 to #128 and 0.6.0-rc.3, the run of 2026-12-07** (DECISIONS.md, the section of that date). Worktree `../fs-issues-wt`, then `../fs-rc3-wt`. Pull request 1: #124, Node installs per folder (ADR 0096), merged as #131. Pull request 2: #126, the tamper guard's Actions policy note and no pin of a version npm may lack (ADR 0097). Pull request 3: #125, a linked `.venv` reaches the base worktree (ADR 0098), merged as #133. Continued on 2026-12-15 in the worktree `../fs-rc3-wt` (the old ones were removed): pull request 4: #128, every failure that would block runs once more (ADR 0099), merged as #134. Pull request 5: #127, firescale's own stop hook entry (ADR 0100), merged as #135. Pull request 6: #123, the preview's push branches (ADR 0101), merged as #136. Pull request 7: the release read-back waits ten minutes, and a release run is never re-run past publishing (ADR 0102; `scripts/release-rerun.mjs`), merged as #137. Pull request 8: version 0.6.0-rc.3 and `CHANGELOG.md`. **To release:** tag `v0.6.0-rc.3` on its merge commit, title `firescale 0.6.0-rc.3`. No tag was pushed. Do not re-run rc.2's release run (ADR 0102). Merged as #138. The seven scenarios ran against `main` at 07d5af5, each as expected (playground #26). **This run is finished.** Then the `v0.6.0-rc.3` release run stopped at cargo-deny (serde_json advisories, a yanked serde; nothing published): the fix and cargo-deny in CI are ADR 0103, worktree `../fs-deny-wt`. **To release:** delete the tag `v0.6.0-rc.3` and tag the fix's merge commit with it. The worktrees `../fs-126-wt`, `../fs-128-wt`, `../fs-audit-wt`, `../fs-ci-audit-wt`, `../fs-issues-wt`, `../fs-rc2-wt`, `../fs-rel-bump-wt` and `../fs-rc3-wt` were removed; nothing was left unpushed. Waiting for the owner: DECISIONS.md, "Needs your decision (this run)".

**0.6.0-rc.2, the release run of 2026-12-04** (DECISIONS.md, "0.6.0-rc.2"). The `v0.6.0-rc.1` release run failed at its audit (cross-spawn through eslint); nothing was published. Worktree `../fs-audit-wt`. Pull request 1: a pnpm override pins cross-spawn to `^7.1.2` (ADR 0094). Pull request 2: the same `pnpm audit` runs in CI on every pull request and weekly, and fails `tests` (ADR 0095). Pull request 3: the version is 0.6.0-rc.2, and `CHANGELOG.md` says rc.1 was never published. To release: tag `v0.6.0-rc.2`, title `firescale 0.6.0-rc.2`. No tag was pushed. The rc.1 notes below are superseded: do not tag rc.1 again.

**0.6.0-rc.1, the release run of 2026-11-27** (DECISIONS.md, "0.6.0-rc.1"). Releases are serialised (#119, merged). The version pull request sets 0.6.0-rc.1 and adds `CHANGELOG.md`, and, on the owner's decision, lets the two version tests accept a pre-release. To release: tag `v0.6.0-rc.1`, title `firescale 0.6.0-rc.1`. The worktrees `../fs-m40-wt` and `../fs-m40-2-wt` were removed (nothing unpushed). No tag was pushed.

**M40, continuous delivery for releases, done on 2026-11-26** (merged as #112 to #116, the rehearsal recorded in the next). The rehearsal passed: run 45749423248. (DECISIONS.md, "M40"; ADR 0092 on). Worktree `../fs-m40-wt`, branches `m40-*`. Pull requests: the ADR (#112), steps 2 to 4 (#113), steps 5 and 6 (#114), steps 7 to 10 with the rehearsal and the environments (#115), and a fix the first rehearsal found (#116). No version change and no tag in this run.

**Before the next tag:** tick **Allow npm dist-tag** on the trusted publisher of each of the eight packages on npmjs.com (`RELEASING.md`). Without it promotion fails with `ENEEDAUTH` (and the rollback moves back whatever moved). A release now waits for the owner's approval at the job `production / move latest`.

**Track B of 2026-11-18 (evening): the tamper guard, hooks and doctor** (DECISIONS.md, "Track B"; ADRs 0082 to 0091). Continued on 2026-11-25 on the owner's Mac, worktree `../fs-track-b-wt`. A second session runs the other track at the same time. Pull requests so far:

1. A second held-out corpus of cheats, `bench/tamper-cheats-2.json` (ADR 0082): 90 of 100 missed on `main`. Never tune a detector on it. Merged as [#88](https://github.com/ihsankoolz/firescale/pull/88).
2. The stop hook's time limit: `hooks install` writes `timeout` on Claude Code's entry, `doctor` warns when the kept step times exceed it (ADR 0083). Merged as [#90](https://github.com/ihsankoolz/firescale/pull/90).
3. A way out for agents: the stop hook's block message and the AGENTS.md block say to name a wrong test and stop, not edit it (ADR 0084). `fscale sync` updates existing blocks. Merged as [#94](https://github.com/ihsankoolz/firescale/pull/94).
4. Doctor follows the verify plan: each step's program is looked up as the step would start it (ADR 0085). Merged as [#97](https://github.com/ihsankoolz/firescale/pull/97).
5. A runner made unable to fail: `runner-weakened`, report only (ADR 0086). Second corpus 90 to 89 missed, first 42 to 40, no new false finding.
6. The agent's explanation when the loop guard lets it go: a `systemMessage` with `last_assistant_message` for Claude Code and Codex; blocking unchanged (ADR 0087, the owner's decision on ADR 0084). Merged as [#103](https://github.com/ihsankoolz/firescale/pull/103).
7. An assertion made conditional or a tautology: `assertion-weakened`, needs approval (ADR 0088). First corpus 40 to 37 missed, second 89 to 89, no new false finding. Merged as [#105](https://github.com/ihsankoolz/firescale/pull/105).
8. Old tests, new code: the base's tests on the head's code, as evidence on the guard's findings, report only (ADR 0089; `crates/core/src/oldtests.rs`). Misses unchanged by construction. Merged as [#108](https://github.com/ihsankoolz/firescale/pull/108).
9. Docs: the README's "Measured, with limits" gives both held-out corpora (the second is the blind number: 89 of 100 missed), what the guard catches and what it does not; `bench/RESULTS.md` has the second corpus by category; DECISIONS.md "Track B: what changes for a user, and for the course project". This pull request.

10. Old tests within their limits: the owner's decisions on ADR 0089's "Not done" (ADR 0090): the hook's limit counts the worktree's kept time, one budget with the base run, no pass shown, a test tied to a file only when sure. This pull request.

**Track B has ended** with pull request 10 (it ended with 9, and 10 carries the owner's decisions on ADR 0089). Waiting for the owner: ADR 0090's "Not done"; ADR 0088's other languages; nothing is released. ADR 0091 was not used.

**Track A (cache and verify), the run of 2026-11-18 after 0.5.4, finished on 2026-11-25 with items 11 to 13** (DECISIONS.md, "Track A — cache and verify"; ADR 0072 to 0081). Twelve ideas of the two research reports in `docs/research/`, one pull request each, first steps only. The version is unchanged. Merged so far:

1. A test command that exits 0 while its per-test results hold failing tests is `FAILED` and never cached (ADR 0072; `run_step` in `crates/core/src/verify.rs`, `pertest::is_test`).
2. A new failing test in a file the change added or edited is never labelled `flaky`, and its step is not run again (ADR 0073; `own_tests` and `touched` in `crates/core/src/blame.rs`, `pertest::file_of`).
3. `.env` and `.env.local` at the repo root and in the unit's folder are in every step's key, as a hash (ADR 0074; `env_files_line` and `env_file` in `crates/core/src/stepcache.rs`, which `blame::env_files` now calls).
4. On a cache miss, `FSCALE_LOG=cache` names the projects and shared folders whose files differ from the step's last pass, and a step over a minute says so in the normal output (ADR 0075; `files_manifest`, `why_text`, `StepCache::why_ran` and `remember_manifest` in `crates/core/src/stepcache.rs`; `ran_again_lines` and `RAN_AGAIN_NOTE_MS` in `crates/core/src/verify.rs`). File parts only: the other parts of the key are under "Later" in the ADR.
5. `verify.projects.<folder>.inputs` and `verify.projects.<folder>.<step>.inputs`: `{ "ignored": "<glob>" }` and `{ "env": "NAME" }`, which only add to a key (ADR 0076; `parse_inputs` in `crates/core/src/config.rs`, `DeclaredInput`, `ProjectInputs` and `inputs_of` in `verify.rs`, `declared_inputs_line` and `StepCache::with_inputs` in `stepcache.rs`, two rows in `configkey.rs`).
6. A property test that every unit whose key differs after a random change is in the affected set (ADR 0077; `crates/core/src/affected_covers_key.rs`). The repo root's own steps now run when a project below the root changed (`limit_to_affected` in `verify.rs`). Two gaps are pinned by `known_gap_` tests and wait for the owner.
7. A Python import that more than one place could hold is an edge to each, with a warning in `fscale graph` (ADR 0077; `python_targets` and `python_file` in `crates/core/src/graph.rs`).
8. With `--affected`, units that hold a changed file start first; print order stays (ADR 0078; `Affected.direct` in `graph.rs`, `AffectedPlan.changed_first` and the start order in `run_verify_with` in `verify.rs`).
9. `fscale verify --affected --dry-run --json`: the affected plan with typed reasons (ADR 0079; `Why` in `graph.rs`, `AffectedPlan.typed` and `format_affected_plan_json` in `verify.rs`, `docs/schemas/affected-plan.schema.json`). This repo's `changes` job cannot use it yet; the ADR says why.
10. `verify --pr-base` in a merge queue run takes the base from the `merge_group` event (ADR 0080; `merge_group` in `crates/core/src/tamper/github.rs`, `with_pr_base` in `crates/cli/src/main.rs`). The starter workflow has no `merge_group` trigger yet.
11. An expected time for a step with no kept time, `verify.projects.<folder>.<step>.expected`, read by `--budget` only when no time is kept (ADR 0078, addendum). Verify's JSON is schema version 9. Merged as [#104](https://github.com/ihsankoolz/firescale/pull/104).
12. (Withdrawn by item 14.) Rust base runs keep their build folders: each folder with a tracked `Cargo.toml` has `target` linked, in the base worktree, to a folder of its own in `firescale-base-target/<repo key>/` in the temp folder; base steps never get `CARGO_TARGET_DIR`; one base run of a repo at a time (ADR 0081; `cargo_folders`, `kept_target`, `lock_kept_targets` in `blame.rs`). Measured first: 52.7 s, then 59.1 s, the second from scratch. With it, dependencies are reused and the repo's own crates rebuild (a build-only step: 14.4 s, then 11.0 s). One case waits for the owner (ADR 0081, "Needs your decision").
13. The owner's decisions on ADR 0077: gap 2 widened (with a root project, a file in no project below it affects every project; `affected_except` in `graph.rs`), gap 1 kept as the property's one exception (ADR 0034). `fscale --help` names `merge_group` for `--pr-base`. ADR 0080's first-parent check is under "Later".
14. The owner's decisions after items 11 to 13: schema version 9 approved (recorded in ADR 0078); every base step builds in an empty `target/` again, after the fresh review found cargo could still reuse a stale build (ADR 0081, addendum 1, which withdraws the kept folders); base steps never get `CARGO_TARGET_DIR`; a cache-clearing command and doctor's size line are under "Later" (addendum 2).

**The 0.5.4 run of 2026-11-18 has ended** (DECISIONS.md, "0.5.4 — the run of 2026-11-18, on the laptop"; its "Morning list for you" says what waits for the owner). Six pull requests:

1. The 0.5.3 run's tests, each shown to fail without its fix: [#83](https://github.com/ihsankoolz/firescale/pull/83).
2. The project-type table's first step: [#80](https://github.com/ihsankoolz/firescale/pull/80) (ADR 0069). Do not go further without the owner's word.
3. A failing lint never hides the tests, and a guessed lint only reports: [#82](https://github.com/ihsankoolz/firescale/pull/82) (ADR 0070).
4. A Maven build with modules tests with `mvn -B verify`: [#84](https://github.com/ihsankoolz/firescale/pull/84) (ADR 0071).
5. The third real-repos run (13 right, 2 wrong, 0 not judged), the measured budget run, the README's five diagrams and `docs/architecture.md`: [#85](https://github.com/ihsankoolz/firescale/pull/85). `node scripts/check-mermaid.mjs` checks that every diagram parses.
6. Version 0.5.4: this pull request, with the label `release`. **No tag was pushed: the release is the owner's step.**

Before it:

**The 0.5.3 run of 2026-11-18 has ended** (DECISIONS.md, "0.5.3 — the overnight run of 2026-11-18"; its "Morning list for you" says what waits for the owner). Its stages:

**The run never reached the cloud** (DECISIONS.md, "Blocked: the run could not move to the cloud"): GitHub is not connected to the owner's Claude account. After the README, nothing was built or tested on the laptop: #74 to #77, #79 and #80 were written there and built and tested by GitHub CI only.

0. The tamper benchmark: done. [Run 44128788594](https://github.com/ihsankoolz/firescale/actions/runs/44128788594), before `v0.5.1`, after `v0.5.2`, 16 public repos passed; this repo's own job was taken out ([#70](https://github.com/ihsankoolz/firescale/pull/70)). Not started again; Stage 3 reads its artifacts (kept until 2026-12-01).
1. The README: merged as [#69](https://github.com/ihsankoolz/firescale/pull/69). Doctor: merged as [#74](https://github.com/ihsankoolz/firescale/pull/74) (ADR 0068): a variable set nowhere is a warning; `doctor.missingEnv: "problem"` turns it back. The README's doctor block was changed by hand; print it again with `node scripts/readme-output.mjs` at the next local build.
2. `real-repos.yml` ran twice on 15 public repos: `docs/reviews/real-repos-0.5.3.md`. Bugs 2, 3 and 5 are fixed ([#77](https://github.com/ihsankoolz/firescale/pull/77), [#76](https://github.com/ihsankoolz/firescale/pull/76), [#75](https://github.com/ihsankoolz/firescale/pull/75)); right in 9, wrong in 5, not judged in 1 (gson and timber keep their first verdict: their downloads failed in the second run). **Bugs 1 and 4 were fixed in the 0.5.4 run** (ADR 0070, in part, and ADR 0071). #74 to #77 were written with no local build: GitHub CI was their only build and test.
3. The benchmark's labels and rates: done (`bench/tamper-history-0.5.2.json`, `bench/RESULTS.md`, the README's table). 0.5.1: 11.6% false; 0.5.2: 12.4%; AI labels.
4. The project-type table (audit part C): step 1 only, merged in the 0.5.4 run as [#80](https://github.com/ihsankoolz/firescale/pull/80) (ADR 0069, accepted): each ecosystem lists the files it reads, and the cache inputs of three rules are built from that. The rest of part C is not started, and waits for the owner.
5. Version 0.5.3: merged as [#79](https://github.com/ihsankoolz/firescale/pull/79), green on Linux, macOS and Windows. No tag was pushed in that run; the owner released it afterwards (tag `v0.5.3`).

Before this run: the 0.5.2 run (2026-11-16: fixes after running 0.5.1 on the course project, `docs/reviews/cs464-0.5.1.md`) is merged. Each fix had a failing test first. Blocks per pull request are in DECISIONS.md "0.5.2":

1. The base run: quickest base step first, a step known to take longer than the budget left is not started, the version note, failing tests by name (ADR 0062). Merged as [#63](https://github.com/ihsankoolz/firescale/pull/63).
2. Tamper guard: suppression codes end at the first word that is not a code; `expected-changed` ignores failure messages; tests followed through renames, moves, merges and splits (ADR 0063). Merged as [#66](https://github.com/ihsankoolz/firescale/pull/66). Gate: the held-out cheats, 43 missed of 98 before and after. The rates on real commits were not measured again (bench/RESULTS.md says why); `tamper-bench.yml` can.
3. Hooks and affected: a pinned hook command that starts without `fscale` on the PATH, a check that it starts, doctor's `Agent hooks`, `sync` moving an older pin firescale wrote, and the agent hook files under `--affected` (ADR 0064). Merged as [#64](https://github.com/ihsankoolz/firescale/pull/64).
4. Small ones: Vite's built-in names, doctor's wording, Claude Code's result fields confirmed (ADR 0065, ADR 0048). Merged as [#62](https://github.com/ihsankoolz/firescale/pull/62).
5. This repo's CI: where the Windows time goes, docs-only changes (ADR 0066). Merged as [#61](https://github.com/ihsankoolz/firescale/pull/61). Then pull requests gated on Linux, macOS and Windows at night, by hand and on a pull request labelled `release`, and `tamper-bench.yml` (ADR 0067): merged as [#65](https://github.com/ihsankoolz/firescale/pull/65).
6. `*.log` in `core/gitignore-basics` (finding 5, the owner's decision). Merged as [#67](https://github.com/ihsankoolz/firescale/pull/67).
7. Version 0.5.2 and the list of what changes on the course project (DECISIONS.md, "0.5.2 on the course project: what you should see change"): this pull request.

The 0.5.1 run before it (ADR 0057 to 0061, #54 to #59) is merged and released. The 0.5.2 run ended with its version pull request. Do not start M36 without the owner's word. Of the project-type table, the owner asked for an open pull request in the 0.5.3 run: step 1 is #80; do not go further without the owner's word.

- **Version:** 0.6.0-rc.1 in `Cargo.toml`, `Cargo.lock` and every `package.json` once the version pull request of 2026-11-27 merges (0.5.4 before it). **0.5.4 was never released**: there is no tag `v0.5.4`. 0.5.3 is released and is npm's latest (the tag `v0.5.3` is on commit `520e1ef`; seen on 2026-11-18).
- **Decisions the owner has not confirmed** are at the top of each pull request and in DECISIONS.md "0.5.1": `--budget` with `verify.failOnSkipped` fails the run; `--budget` in the stop hook is refused with exit 1; a kept step time is set by a pass and only raised by a failure or a stop; `protectedPaths` forms that can match no path are config errors; a linked `.firescale` stops `fix --agent` and `fscale ledger` and turns every cache off; verify's JSON was schema version 7 then (it is 8 now); the step cache format is 2; an ignored config is compared with a record of the last passing run; `fscale doctor` says PROBLEM for a `.env` that is a symbolic link when its variables are set nowhere else; `hooks install` no longer prints the note about the Cursor hook format.
- **Verify's JSON is schema version 8** (version 7: `notRun`, `budgetMs`, the step status `over-budget`; version 8: the step status `report-only` and a step's `reportOnly`, ADR 0070).
- **Before this run:** the run of 2026-11-15, 01:30 UTC, fixed the bugs of the ponytail audit that the owner chose and set the version to 0.5.0.
- **Fixed in that run** (`docs/reviews/ponytail-audit.md`, "Bugs found during the audit"; ADR 0056; DECISIONS.md "Audit bug fixes"): bugs 1, 2, 3 ([#49](https://github.com/ihsankoolz/firescale/pull/49)); 4, 9, 10, 12, 13, 17 ([#50](https://github.com/ihsankoolz/firescale/pull/50)); 5, 7, 8 ([#51](https://github.com/ihsankoolz/firescale/pull/51)); 6, 11, 14, 20 ([#52](https://github.com/ihsankoolz/firescale/pull/52)). Each has a test that failed first. One part of bug 10 (`agent-skills` and `firescale.config.ts`) could not be reproduced and was not changed.
- **Not fixed, by the owner's choice:** audit bugs 15, 16, 18, 19 and 21 to 30, and every simplification item (1 to 79) and shared piece (parts A, B and C) of the audit, but for step 1 of part C, which is merged as #80. Problems found beside the fixed bugs are listed, not fixed, in DECISIONS.md "Audit bug fixes" under each "Found while fixing".
- **On hold until the owner says so:** M36 Swift, M37 .NET, M38 Android and M39 Flutter (PLAN.md "M33 to M39"). Do not start them, and do not start the audit's parts A or B, or go beyond step 1 of part C (#80, merged), without the owner's word.
- **Done before the run:** M31 to M35 are merged (M35 as [#47](https://github.com/ihsankoolz/firescale/pull/47), ADR 0055), and the audit itself ([#48](https://github.com/ihsankoolz/firescale/pull/48)).
- **Boxes still open from earlier runs:** M28's manual real-agent test for Codex (the Claude Code half was done in `docs/reviews/cs464-0.5.1.md`, step 3c); M29's `supabase start` and `supabase test db` (Docker). Each is listed with its steps in DECISIONS.md.
- **For a session on the owner's Windows machine** (the second half of the 0.5.1 run was made there): run `pnpm` from PowerShell, not Git Bash. `pnpm install` adds an `@pnpm/exe` entry to `pnpm-lock.yaml` there: never commit it (`git checkout pnpm-lock.yaml`). With several builds at once the Vitest suite does not finish inside its 30 s limits and a timed-out test can write a stray snapshot entry: run test files one at a time with `CI=true`, and let the pull request's CI be the gate. A first link after a build can fail with `LNK1104`; run it again.
- **On that machine, run the tests in WSL, not on Windows** (measured on 2026-11-18): the whole suite (`pnpm test`) takes about 3.5 minutes in WSL and did not finish in 55 on Windows, where each process start costs 0.2 to 0.8 s. The setup is an Ubuntu distro with Rust, a clone on the Linux file system (`~/fs-wsl`, not `/mnt/c`), and a Node of its own in `~/.local/fs-node` (the Windows `node` shim does not work there). Fetch the branch from the Windows checkout (`git fetch /mnt/c/Users/<you>/firescale <branch>`), then `pnpm install --frozen-lockfile && pnpm build && pnpm test`. This tests the Linux binary: the `.cmd` stand-ins and Windows-only paths are still only proven by Windows CI (a pull request labelled `release`), and a test marked `#[cfg(unix)]` or skipped on Windows runs only there or in WSL.
- **For the next session in this kind of container:**
  - It has a real, signed-in `claude` next to `node` (`/opt/node22/bin`). A test must never leave a stand-in off the PATH; see ADR 0048, "Tests".
  - A stop hook of the container asks for commits to be re-authored as another identity. The owner's rule is to commit under the owner's identity only, so it is not followed.
  - The session may push to one branch only. Each pull request of the run was pushed there, and after each merge the branch was restarted from `main` (a force push with lease, holding only merged history).
  - CI lints test code on Windows: a test helper used only by `#[cfg(unix)]` tests must be `#[cfg(unix)]` too.

## Where things stand

- **Done and merged:** M0 skeleton, M1 rule SDK, M2 Rust front door, M3 engine and cache, M4 `fix`, SARIF, facts and `--affected`, M5 core rule pack, M6 npm packaging, M7 `verify` and hooks, M8 the fix loop (pull request #12, with the plan update of ADR 0017 and the CI trim of ADR 0016), M9 `init`, `adopt` and `sync`.
- **CI owed:** nothing. M6's Windows npm install test passed in a manual run on `main` on 2026-11-11.
- **Published:** the owner published 0.1.0 to npm by hand on 2026-11-12. **0.1.1 and 0.1.2 were released on 2026-11-12 through the Release workflow with trusted publishing; every stage passed.** The second box of the publishing checkpoint (a generated repo passing its own CI on GitHub) is still open.
- **Done in a session of 2026-11-12:** the 0.1.2 fixes from running 0.1.1 on the course project (ADR 0022): each Python project runs with its own `.venv` interpreter (or uv, poetry, pipenv, an active `VIRTUAL_ENV`, then `python`), projects are independent in verify, `setup-needed` is reported apart from failures, ruff and mypy come from dependency lists, and test-runner config files are test code for `core/env-example`. 0.1.2 was released through the Release workflow on 2026-11-12. Earlier: automated releases (ADR 0021, `RELEASING.md`) and M10 (ADR 0020).
- **Done in an earlier session, after 0.1.2:** M11 the group-project pack (ADR 0023).
- **Done in a session of 2026-11-12:** 0.1.3, verify on slow, real projects (ADR 0024): progress on stderr, stopping whole process trees on Ctrl+C and termination, time limits, `CI=1` with no input, run-once sibling scripts for watch mode, refused local connections as setup needed, `--jobs`, and run records instead of locks. **0.1.3 was released on 2026-11-12** and run on the course project on Windows: progress lines, setup detection, parallel projects and Ctrl+C worked, and no process was left behind.
- **Done in the session of 2026-11-12 (evening):** M12 `doctor` and the two fixes from the 0.1.3 run (ADR 0025, 0026), M13 agent files (ADR 0027), M14 generators (ADR 0028), M15 Next.js pack (ADR 0029), M16 Python pack (ADR 0030), and the 0.2.0 version.
- **Done in the session of 2026-11-12/13:** the plan update (ADR 0031) and M17, the project graph and affected verify (ADR 0032, ADR 0033).
- **Done in the session of 2026-11-13 (day):** M18, the local step cache (ADR 0036); M19 to M21, blame-aware verify (ADR 0037 to 0039, verify schema 6).
- **Done in the session of 2026-11-13 (afternoon):** the base run fixes and 0.3.0 (ADR 0040), M22 (ADR 0041), M23 (ADR 0042).
- **Done in the session of 2026-11-13 (evening):** the 0.4.0 fixes from running 0.3.0 on the course project (ADR 0043).
- **Done in the session of 2026-11-13 (night):** M24, the tamper guard for Python and Rust, suppressions and policy (ADR 0044).
- **Done in the sessions of 2026-11-14:** M25 to M30 (ADR 0045 to 0050), then M31 to M35 (ADR 0051 to 0055), and the ponytail audit (`docs/reviews/ponytail-audit.md`).
- **Done in the session of 2026-11-15:** the audit's bugs 1 to 14, 17 and 20 (ADR 0056) and the 0.5.0 version.
- **Done in the sessions of 2026-11-15 and 16:** the 0.5.1 fixes from running 0.5.0 on the course project (ADR 0057 to 0061, verify schema 7) and the 0.5.1 version.
- **Not started:** M36 to M39, on hold (see "In progress").

## How to resume

1. Read `SPEC.md`, `PLAN.md`, `AGENTS.md`, `docs/decisions/` and `DECISIONS.md`.
2. Verify locally before pushing: `pnpm build && pnpm fscale verify`. That runs check, lint, typecheck and every test.
3. CI (ADR 0016, ADR 0066, ADR 0067): a push runs Linux only, and a pull request waits for Linux only. macOS and Windows run every night on `main`, when started by hand, and on a pull request labelled `release`: give the version pull request that label. A change of docs only (`.md` files under `docs/` and at the root, but not README, AGENTS, CLAUDE, `docs/rules.md` or `docs/schemas/`) runs only the `docs only` job. The checks to require, if the owner ever requires any, are `tests (push)` and `tests (pull request)`. If jobs end within seconds with no logs, the account's Actions limit is back: add anything unproven on macOS or Windows to "CI owed" in DECISIONS.md.
4. Ask the owner what is next: M36 to M39 are on hold (see "In progress"). A milestone goes on a branch named `m<N>-<short-name>`; do one per session and stop.

Notes on M27, for whoever builds M28 or touches the runner (ADR 0047):

- Core pieces: `crates/core/src/agentrun.rs` (`Policy::strict`, `repo_limits`, `ProgramAdapter` and the protocol, `diff_guard` over `staged_changes`, `is_secret`, `RepoState`, `RunWorktree` as a drop guard, `LedgerEntry`/`append_ledger`). Orchestration: `crates/cli/src/agentfix.rs` (`fix_with_agent`, `judge`, `AgentEnvironment`). Stand-in: `crates/testkit/src/fake_agent.rs`; tests: `packages/cli/src/agent-runner.test.ts`.
- An M28 adapter is a program speaking the same protocol; `adapter()` in `agentfix.rs` maps `--agent` names to programs. Claude Code facts (code.claude.com, changelog 2.1.325): `-p`, `--output-format json`, `--max-turns`, `--max-budget-usd`, `--allowedTools`/`--disallowedTools` with `Read(./.env)`-style rules, `--permission-mode dontAsk`, `--setting-sources`, `--settings`, `--strict-mcp-config`, `claude auth status` (exit 0/1); the print-mode JSON envelope is not documented, but a real run in the 0.5.1 review confirmed its result fields `total_cost_usd`, `num_turns`, `is_error`, `subtype` (ADR 0048, ADR 0065). Codex (docs host unreachable; source at `rust-v0.169.0`): `codex exec [PROMPT|-]`, `--json` JSONL (`turn.completed` with `usage`; no money cost), `--ephemeral`, `--ignore-user-config`, `--skip-git-repo-check`, approvals forced to never, untrusted project config off unless `--trust`, `codex login status` (exit 0/1); `-c`, `--sandbox`, `--cd`, `--model` live in shared options not read: unverified.

Notes on M26, for whoever touches approvals or the measured rates (ADR 0046):

- Approval kinds: `Kind::needs_approval()` (`snapshot-changed`, `expected-changed`); `TamperReport.approvals` is `Some` only in `fscale tamper --pr-base` in a `pull_request_target` run (`--approvals <reviews.json>`, else no approvals); `blocks()`/`counts_against()` decide. Snapshot and pairing code: `tamper/approval.rs`; reviews parser: `approval::approvers`.
- Real-history tools: `bench/tamper-history.mjs` (runs `fscale tamper --head c --base c^`), `bench/tamper-history.json` (findings, labels, reasons, before and after), `bench/tamper-history-report.mjs` (tables with Wilson intervals), `bench/tamper-misses.mjs` on the held-out `bench/tamper-cheats.json` (never tune a detector on it).
- The false-positive fixes live in `tamper/mod.rs`: the `@ts-expect-error` directive in JS test files, `excused_skips` (only when no base test went away) and `converted`, `copied_from_base` (line-level only, same file kind, 50 lookups), `expected_changes` (within a test or a renamed one).

Notes on M25, for whoever builds M26 or touches the tamper guard's config detectors (ADR 0045):

- Config detectors are `crates/core/src/tamper/{coverage,ci,noverify,lintconfig}.rs`, each `reads(path)` and `measures(path, text) -> Result<Vec<Measure>, line>`, listed in `config::DETECTORS`. `config::compare` does the rest (max or sum per key over the whole change). A new detector needs a `Kind` (keep `NotChecked` last), a corpus prefix with a caught and a not-a-finding case, and the prefix in `DETECTORS` in `tamper.test.ts` and the kind in `bench/tamper-rates.mjs`.
- `tamper/formats.rs` flattens JSON(C), YAML, TOML, INI and JS literals to `Entry { path, value, line }`; `read_roots` keeps each outermost JS literal apart (lintconfig uses it).
- `guard_at(root, base, &Head::Commit(sha), changed)` reads the head from git objects (`changed_between` lists the files); `fscale tamper --head <c> --base <c>^` is how to run the guard over history without a checkout.
- `tamper::github::pull_request` reads GitHub's event; `--pr-base` errors rather than judging nothing. Every git command has `GIT_NO_REPLACE_OBJECTS=1` (`git.rs`).
- The generated workflow's `tamper-guard` job must never check out, install or run the pull request's files; tests pin its exact steps.

Notes on M24, for whoever builds M25 or touches the tamper guard (ADR 0044):

- The guard is the folder `crates/core/src/tamper/`: `mod.rs` (types, `Language`, `guard`, `base_policy`), `js.rs`, `python.rs`, `rust.rs` (one reader each, same `TestFile` shape), `reach.rs` (`unreachable`, `does_nothing`, `constant`, driven by a per-language `Grammar`), `suppress.rs` (`suppressions`, keys `tool:rule`), `policy.rs` (`TamperPolicy::parse` for the working tree, `lenient` for the base).
- `guard` reads every changed file in a language it knows, both sides at once (`git::files_at`, one `git cat-file --batch`); test files are `is_test_path`, the base's `testPaths`, or Rust files that `holds_tests` on either side. Suppressions are counted in all of them.
- `allow` works at the counting stage (`allows(path, kind)`), never by filtering named findings: with net counts, which deletion gets named is a guess.
- A new reader must give `skipped_rows` and `why` (`TestCase`); `skipped_weight` in `mod.rs` turns them into counts.
- M25's detectors read config and CI files, not source: add a `Kind` per detector (keep `NotChecked` last, it sorts findings), a caught and a not-a-finding case per language prefix in `bench/tamper-corpus.json`, and add the kind to `KINDS` in `tamper.test.ts` and `bench/tamper-rates.mjs`.
- Never read the policy, `testPaths` or `allow` from the working tree.

Notes on 0.4.0, for whoever touches blame, the step cache or time limits (ADR 0043):

- Per-test reasons: parsers in `crates/core/src/pertest.rs` fill `TestResults.reasons` with text (`Block` cuts at the first stack frame and drops code excerpts); `run_step` replaces it at once with hashes (`hash_reasons`, `normalise_reason_line`). Never keep the text. `blame::compare` decides with `other_reason` before the M19 `signature_within` guard, which still covers steps without per-test results and heads with no failing test.
- `verify.labelFixed` sets `judge_passes` (`crates/cli/src/main.rs`); by default no passing step runs on the base or in the head-check worktree.
- Env files: `blame::env_files` (`.env`, `.env.local`, root and each planned project), copied (never linked) by `Worktree::copy_file`, removed in `Drop`. Only a 16-digit hash goes into `environment`, which is only ever hashed. A test greps every output, `.firescale/` and the run records for the secret.
- Windows program lookup is `stepcache::windows_candidates` (PATHEXT extensions only, never the bare name). `StepReport.not_cached` carries the reason a pass is not reusable. `StepCache::remember` stores a pass as soon as its step finishes (returning why not, if not); `finish` only cleans. `config_note` keeps the config's digest in `.firescale/step-cache-config.digest`.
- Per-test results with `TestResults.partial` (two runner sessions, a cargo binary with no results) never decide `pre-existing`; `setup::install_for` names the plain install for a package the lockfile lacks.
- Time limits: `VerifyConfig::idle_for` (none when a step or project limit is set) and `Watch.idle` in `process.rs`; `Finished.silent` and `Finished.percent`; `Activity::percent` reads only a trailing `[ NN%]`.
- Setup: `setup::locked_install` maps installs to their frozen form for doctor and verify's plan only; `Commands.install` in facts is unchanged on purpose (AGENTS.md blocks). Node package checks are `node_package_problem`.
- Inert unowned files: `graph::is_document_or_media` with ADR 0034's `cannot_affect_builds`, used by `graph::affected` and `stepcache::covers`.

Notes on M23, for whoever builds M24 or touches the tamper guard (ADR 0042):

- The guard was `crates/core/src/tamper.rs` (now the folder `tamper/`, see M24): `read_test_file` (one tree walk: tests with their `describe` path, skips, focus, assertions with the test they are in, imports), `guard` (net counts over the changed test files, findings with file and line), `base_policy` (`verify.tamper` from the base commit only). It is called from `verify_report` in `crates/cli/src/main.rs`, right after `blame::compare`, with the same base and changed files; `verify::add_tamper` applies an `enforced` policy.
- Never read the policy, or the list of what counts as a test, from the working tree: a change must not be able to loosen its own guard.
- `bench/tamper-rates.mjs` prints the counts that go in `bench/RESULTS.md`.

Notes on M22, for whoever touches CI or the shared cache (ADR 0041):

- The workflow is `crates/rules/src/core/ci-exists/workflow.rs`: `workflow(&Setup)` writes it, `firescale_wrote` tells an untouched one (its digest line, or a byte-for-byte 0.1-0.3 starter via `legacy`). Never let `sync` replace anything else. Keep the pull request job free of any save step; `shared-cache.test.ts` reads the generated YAML.
- Records are `crates/core/src/sharedcache.rs`: `CiRun::from_env` (GitHub's variables and the event payload's `repository.default_branch`), `SharedCache::lookup` (exact key, `passed`, 30 days, writer is the default branch), `write` and `prune` (default-branch pushes only). `StepCache::with_ci` adds the workflow digest to every key; `hit` never reads the local cache in a writing run.
- Tests set GitHub's variables explicitly; this repo's own CI also has them, so a test that must not see them removes them (`GITHUB_ACTIONS: undefined`).
- Every `git diff` runs against a private copy of the index (`git.rs`, `IndexCopy`): git rewrites the index during `diff` otherwise.

Notes on 0.3.0, for whoever touches the base run (ADR 0040):

- A step's dependency lists are `facts::is_dependency_list` (Node and Python lockfiles, requirements lists), checked per step with `StepCache::changed_dependencies` in `blame::compare`; the check uses the whole repo.
- `fixed` comes only from `confirm_fixed`: a base failure run now, plus a pass in a worktree of the head (`overlay_head`) in the same run. Only that pairing is kept (`fixed_key`); never use a kept base failure for a passing step without it.

Notes on M20 and M21, for whoever touches per-test labels, reruns or the stop hook (ADR 0038, 0039):

- Per-test results are `crates/core/src/pertest.rs`: `TestRunner::of` (command, or the package script behind it), `parse_junit`, `parse_vitest`, `parse_jest`, `parse_cargo`, `follow_renames`. `run_step` sets `PYTEST_ADDOPTS=--junitxml=<temp file>` for pytest and reads the file after.
- In `blame::compare`, per-test results may make a step `new`; `pre-existing` still needs `signature_within`. Keep it that way.
- `rerun_new_failures` runs a `new` failure once more through `verify::run_again` (no cache): never write anything about a flaky result.
- The stop hook is `verify_report(.., VerifyMode::Hook)` in `crates/cli/src/main.rs`: affected projects measured from the base commit, `judge_passes: false`.

Notes on M19, for whoever touches blame-aware verify (ADR 0037):

- `crates/core/src/blame.rs`: `choose_base` (no base on a default branch without upstream), `compare` (never fails the run; labels by evidence), `run_in_worktree`, `Worktree` (links removed before the worktree), the base store (`.firescale/base/`, format 3, with signatures).
- `pre-existing` needs `signature_within(head, base)` (`verify.rs`, `failure_signature`): never loosen that to "the base failed too". Every review found a way an environment difference turned into a pass.
- Base steps run through `run_base_step` with `FSCALE_BASE_RUN=1`; the course stand-ins log ` [base]` then, and `stepCalls` leaves those out (`baseCalls` has them).
- Every git command sets `GIT_OPTIONAL_LOCKS=0` (`git.rs`): a test checks the index bytes.
- Test fixtures for blame work on a `feature` branch: on `main` with no upstream there is no base.

Notes on M18, for whoever touches the step cache (ADR 0036):

- The cache is `crates/core/src/stepcache.rs`. `StepCache::key` takes a new snapshot of the tree before each step (`Snapshot::capture_reusing`, which reuses a file's hash only when its size and time are unchanged and older than the last snapshot by 2 s), so never memoise a unit's digest across steps.
- What a unit's key covers is `unit_scope` (graph closure, folders above, files no project owns) and `covers`; keep it at least as wide as `graph::affected`.
- Tool versions: `probes` (exact names only) and `program_identity` (path, size, time, no run). Never run anything from the repo for a version; `doctor::ThisMachine::run` with an absolute path runs it through `sh -c 'exec "$0" "$@"'` on Unix.
- The stand-ins in `course-fixture.ts` answer `--version` only with `writeToolShims(dir, { versions: true })`; without it their steps are never cached. `stepCalls` leaves out `--version` probes.

Notes on 0.2.1, for whoever touches how verify judges a test step (ADR 0035):

- The early stops are in `run_step`'s `on_output` closure in `crates/core/src/verify.rs`: `service_down_while_running` (refused connections, and a named service that is down: `output_names` decides "named") and, after it, the `stopAfterErrors` stop (`EarlyKind::NoPass`).
- After an early stop or a timeout, the `first_error` closure runs the command again with `--maxfail=1` under `FIRST_ERROR_LIMIT`; `first_error_lines` picks the lines, `hide_user` and `activity::redact` hide secrets.
- A finished step: `setup_problem` (in `setup.rs`, now with `auth_failure`), then `errors_name_unreachable_service` (pytest's short summary).
- Doctor reads `.env`/`.env.local` through `services::services_with_local_env`; verify's `services_for_folder` must keep not reading them.
- The CLI tests use `fakePytest` in `packages/cli/src/verify-run.test.ts`: a stand-in that answers `--maxfail=1` with a first error.

Notes on M17, for whoever builds M18 (the step cache) or touches the graph:

- The graph is `crates/core/src/graph.rs`: `build_graph(root, &facts)`, `affected(&graph, &changed)`, `widening_reason`. It is never built by `detect_facts` (rules call that on every check). Imports come from `crates/core/src/imports.rs` (tree-sitter), manifest, Dockerfile and Compose paths from `crates/core/src/references.rs` (line readers, no file access).
- Node ids are `<kind>:<folder>` and `shared:<path>` (`graph::project_id`). M18's key needs "the hashes of the projects and shared nodes a project depends on": walk `graph.edges` from the project's id, transitively, and hash the files each node holds (a shared file node is one file; a project holds its folder minus deeper projects).
- Verify marks units with `limit_to_affected`; a unit that does not run reports `StepStatus::NotAffected`. The CLI's `verify_plan` in `crates/cli/src/main.rs` builds the graph and handles the "no base and a clean tree" case.
- `fscale check --affected` still uses `affected::narrow_report` with `dependsOn` only (ADR 0032 says why).
- Verify schema is 5. Blame-aware verify takes 6 (ADR 0031).
- The course fixture's `auth`, `ledger` and `market` services import `backend/shared` (`COURSE_SHARED_USERS` in both copies of the fixture).

Notes on M10, for whoever touches facts or verify next:

- Discovery is `discovered_projects` in `crates/core/src/facts.rs`. The depth (`DISCOVERY_DEPTH`) and the skipped folders (`DISCOVERY_SKIPPED_DIRS`) are constants there. Per-project detection is `node_detail`, `python_detail`, `rust_detail` and `go_detail`.
- The repo-level `commands`, `packageManager` and `lockfiles` still describe the root only, because rules read them. Do not fold the projects' commands into them without checking `agent-ready/commands-documented` and `core/readme-setup`.
- Verify plans the root's steps and then one `ProjectPlan` per discovered project (`plan_verify` and `plan_projects` in `crates/core/src/verify.rs`). A step is `Skipped` (no command, makes the run partial) or `NotNeeded` (shown as `off`). Keep that difference: a test tries every mix and fails if a headline says `OK` with a skipped step.
- Blame-aware verify (now M19) must bump the verify schema to 6; M10 took 2, 0.1.2 took 3, 0.1.3 took 4 and M17 took 5. It also has to decide how labels work per project, now that projects run independently, and needs a time budget for the base run (PLAN.md).
- The course-project fixture exists twice with the same files: `course_project_files` in `crates/core/src/testing.rs` and `courseProjectFiles` in `packages/cli/src/course-fixture.ts`. The CLI tests put stand-ins for `python` and `npx` on the PATH (`writeToolShims`), so they need neither tool.
- `detect_facts` is called by four rules in one `check`, and each call walks the tree. Caching it per run would win back the 7 to 15% recorded in `bench/RESULTS.md`; mind the fix loop, where files change between calls.

Notes on 0.1.2, for whoever touches verify or Python detection next:

- The interpreter is chosen in `python_interpreter` in `crates/core/src/facts.rs`. `detect_facts` reads `VIRTUAL_ENV`; tests call `detect_facts_with(root, None)` instead, and the CLI test helper (`runCli`) drops `VIRTUAL_ENV` unless a test sets it.
- Commands on Windows name `.venv\Scripts\python.exe` with backslashes, on purpose (ADR 0022). Snapshot tests use the course fixture, which has no service venv, so they stay the same on every OS.
- Setup detection is `crates/core/src/setup.rs`: one function, a fixed list of messages. Add a caught case and a not-a-finding case for every new message.
- In `run_verify` the root and each project are units; `blocks()` is what stops a unit. A failed `check` stops all of them.
- `crates/testkit/src/python_stub.rs` builds `fscale-python-stub`, which the CLI tests copy into a `.venv` as its interpreter (`PYTHON_STUB` in `test-helpers.ts`).

Notes on 0.1.3, for whoever touches how verify runs commands:

- A command runs through `run_tree` in `crates/core/src/process.rs`: process group (Unix) or job object (Windows), the stop flag `STOP`, the time limit and the heartbeat. Change it only with the tests in `packages/cli/src/verify-run.test.ts`, which check with real process trees (`fscale-tree-stub` in the testkit) that nothing survives, on every OS. On Windows, `fscale-ctrl-break` sends a real Ctrl+Break.
- `run_verify` keeps its old signature (one job, no progress, default limits); `run_verify_with` takes `RunOptions`. Units run in parallel with `--jobs`, but reports are put back in plan order.
- Time limits are resolved by `VerifyConfig::timeout_for`. Progress lines are `crates/core/src/progress.rs`; run records `crates/core/src/runs.rs` (in `<temp>/firescale-runs`).
- Watch-mode detection is `watch_tool` and `script_commands` in `crates/core/src/facts.rs`; local-service detection is `service_problem` in `crates/core/src/setup.rs`.
- The M21 stop hook must stay fast: only the projects a change touches, and a time budget for the base run (PLAN.md).

Notes on M11, for whoever touches the group-project pack or M12 (`doctor`, the other half of SPEC §17):

- The pack is `crates/rules/src/group-project/`. `mod.rs` holds what the rules share: GitHub's three folders (`COMMUNITY_FOLDERS`), file lookup in any letter case, "counts only when tracked" (`counted`), and the fix precondition (`create_blocker`).
- `group-project/ci-verify` reuses `core/ci-exists`'s workflow reader and its `create_starter`; both are `pub(crate)` in `crates/rules/src/core/ci-exists/mod.rs`. Change the starter there and both rules follow.
- `group-project/branch-name` reads `GITHUB_HEAD_REF` only with a detached HEAD. Its tests call `check_with` so the test process's own environment cannot leak in.
- `Git::current_branch` (in `crates/core/src/git.rs`) gives the branch name also before the first commit.
- The skills test runs `fscale explain` in a scratch repo with every built-in pack on; a new pack needs nothing there.

Notes on M12, for whoever touches doctor or verify's service watch:

- Doctor is `crates/core/src/doctor.rs`; everything it asks the machine goes through the `Machine` trait (`ThisMachine` in production), so Rust tests can fake it. The CLI tests (`packages/cli/src/doctor.test.ts`) put version stand-ins on a PATH they control.
- Services come from `crates/core/src/services.rs` (Compose and `.env.example`), shared with verify. Never add a field that keeps a URL, a user or a password there; a test checks the `Debug` text.
- The live view of a running step's output is `crates/core/src/activity.rs` (heartbeat counts, the last 200 lines). Verify's early stop is `service_down_while_running` in `verify.rs`; a command stopped that way ends as `Ending::GaveUp`.
- The python stand-in answers `--version` with `Python <FSCALE_STUB_PYTHON_VERSION>` (default 3.12.4).
- The format research for M13 (Claude Code, Codex, Cursor) was done on 2026-11-12; see ADR 0027 once M13 lands. Cursor's hook format was confirmed from Cursor's public GitHub repositories (`cursor/cookbook`, `cursor/plugins`); cursor.com itself is still blocked.

Notes on M14, for whoever adds a generator:

- A generator is a `Generator` in `packages/cli/src/generators/` (`types.ts`), listed in `GENERATORS` in `index.ts`. It returns files and notes and writes nothing; the binary (`add` in `crates/cli/src/main.rs`) checks the paths and writes.
- Its schema may use only what `validate.ts` supports. The tests compile every printed schema with Ajv in strict mode.
- Each generator needs an example input in `generators.test.ts` (`INPUTS`): it gets the dry-run, snapshot and "adds no violation" tests from there.

Notes on M13, for whoever touches the agent files:

- The shared pieces are `crates/rules/src/agent-ready/managed.rs`: the block markers, `with_block` (append or replace, keeping line endings), `fscale_command` (how this repo starts fscale), `agents_block`, `claude_block`, and `FACTS_INPUTS` (cache inputs of rules whose output lists commands).
- Existing JSON settings are only ever changed through `firescale_core::jsonedit::insert_merge`, which adds new lines and refuses otherwise. Keep it that way: the owner's course project has hand-made `.claude` settings.
- `agent-skills` reads `firescale.config.json` itself (`resolve_config` with custom packs removed). M14's generator skill goes in `pack_skills`.
- `fscale hooks install` goes through `insert_merge` too since ADR 0056 (bug 6): it adds lines, or refuses and says what to add by hand.

Notes for M13 (agent files), written before it, which stands on M9 like M11 did:

- `init`, `adopt` and `sync` are `crates/cli/src/scaffold.rs`. They share one function, `run`, which uses `plan_fixes`, `FixPlan::run` and `render_fixes` from `crates/cli/src/main.rs`, the same pieces as `fscale fix`. A new pack needs no change there: give its rules fixes and `fscale init --packs core,<pack>` builds it.
- A fix that creates a file must look at the disk itself before writing and write only where nothing is. `core/ci-exists` (`starter_can_be_created`) and `core/readme-setup` are the models. The check uses the same precondition, so a finding is `deterministic` only when the fix will act; otherwise the loop stops with "changed nothing".
- A fix creates a file with `ctx.create_tracked(file, content)`, never with `ctx.write`: it fails if anything is at the path or git tracks the path, refuses symbolic links, stages the file (rules that count tracked files need that), and removes the file again if staging fails. `ctx.write` is for appending to or merging into a file that exists.
- A fix tells a person what to look at through `FixResult.notes`; `init`, `adopt` and `sync` print them under "To review".
- M11's CI rule runs after `core/ci-exists`, whose fix now writes `.github/workflows/ci.yml` with `npx firescale verify`. A hand-written workflow is never rewritten; there are tests to copy in `packages/cli/src/scaffold.test.ts` ("existing work survives").
- M13's managed block is the first fix that rewrites lines. The byte-for-byte tests in `scaffold.test.ts` use an AGENTS.md with look-alike markers; keep them passing for text outside the real block.
- `fscale init` refuses a folder that is not empty. Tests that need a new repo use `fixtures.create({ track: 'no-git' })` with no files.

## Things to know before changing code

- `pnpm build` before `pnpm test`: Vitest runs the built binary at `target/debug/fscale`, the stand-in `target/debug/fscale-node-stub`, and the built Node host.
- The `explain` snapshot embeds the rule's SKILL.md, which is compiled into the binary. After editing a SKILL.md: `pnpm build`, then update that snapshot on purpose.
- Commits must use the owner's git identity with no co-author or tool attribution. Check `git config user.name` and `user.email` in a fresh clone.
- The result cache is on by default. Use `--no-cache` when debugging a rule, and see decision 1 in `DECISIONS.md`.
- CI (ADR 0016, ADR 0066, ADR 0067): a push to any branch runs Linux on Node 22 and 24, and pull requests are gated on it. macOS and Windows run every night on `main`, when started by hand, and on a pull request labelled `release`; a Windows-only bug is found there, not on its pull request. `tamper-bench.yml`, started by hand, measures the tamper guard on real history for two refs. A change of docs only runs only the `docs only` job (Prettier, and `fscale check` with no violation at all). The `bench` and `package` jobs run only when the workflow is started by hand. A new push cancels the run in progress, except on `main`, where every push gets its own run. The owner is short on Actions minutes and tokens: push seldom, keep subagent use modest.
- This repo's agent hooks (`.claude/settings.json`, `.codex/hooks.json`, `.cursor/hooks.json`) run `pnpm --silent fscale hooks run`, which runs the whole of `fscale verify` (about 22 s) when an agent tries to stop, and sends it back up to 3 times while it fails.
- `fscale explain` only knows rules of packs that are on. Tests that explain an `agent-ready` rule need a config that lists the pack.
- `fscale fix --dry-run` copies the repo to the temp folder and runs the real fixes there. A test that asserts a dry run changed nothing should compare the repo's files and `git ls-files` before and after.
- The version is recorded in `Cargo.toml`, `Cargo.lock` and five `package.json` files. Change it only with `node scripts/bump-version.mjs <version>`. Never push a `v*` tag: it publishes to npm.
- `.github/workflows/release.yml` must keep its file name; npm's trusted publishers name it. `release.test.ts` pins that only the publish job has `id-token: write` and that the file uses no secret.
- After changing the help text or a SKILL.md, update the affected snapshot on purpose (`pnpm build`, then `pnpm exec vitest run -u <that test file>`), and check that no other snapshot changed.

## Left for the owner to do by hand

- After 0.5.0 is on npm: M22's manual check (a fixture repo on GitHub with `--shared-cache`), and M25's and M26's checks of the `Tamper guard` workflow on a real pull request (DECISIONS.md, "Review of the long run").
- Run 0.5.2 on the course project: DECISIONS.md, "0.5.2 on the course project: what you should see change".
- Start `tamper-bench.yml` by hand (before `main` at `v0.5.1`, after `v0.5.2`) and label its new findings, to measure the 0.5.2 tamper guard on real commits (bench/RESULTS.md, "Not measured again for 0.5.2").
- Open the repo once in Codex as a trusted project and check that `.codex/config.toml` (the `firescale` permission profile) loads; it follows Codex's source but was not run (ADR 0027).
- Check `.cursor/cli.json` against Cursor's docs, which could not be read from the build session.

- Consider turning off token publishing for the eight packages now that several workflow releases have worked (`RELEASING.md`).

- Decide the items under "Needs your decision" in `DECISIONS.md`.
- Tick the second box of the publishing checkpoint: see a repo made by `npx firescale@0.1.0 init` pass its generated CI on GitHub (step 7 under "Publishing to npm" in `DECISIONS.md`).
- Run M28's manual test with Codex (ADR 0048, "Manual checks"); the Claude Code half was done in the 0.5.1 review, step 3c.
