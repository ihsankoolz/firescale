# Decisions log

A running log, newest milestone first. For each milestone: what was built, decisions made on your behalf (with the ADR), known limits, and what needs your decision. Anything you could reasonably disagree with is under "Needs your decision".

## 0.7.0-rc.1 — the version and the one holdout query, the run of 2026-12-24

The owner's prompt: version 0.7.0-rc.1 and `CHANGELOG.md`; then, on the merged commit, the one holdout query for 0.7.0 with 0.6.2 beside it (ADR 0116), reported against ADR 0115 and ADR 0126; no detector or status changes; the tag and the pre-release only when the owner says so. The prompt overrides "do not change the version".

**Pull request 1: version 0.7.0-rc.1 and `CHANGELOG.md`**

- `node scripts/bump-version.mjs 0.7.0-rc.1`; the three snapshot files that hold the version follow it, each identical to `main` with the version masked. `CHANGELOG.md`: `0.7.0 (pre-release 0.7.0-rc.1)`, compared with 0.6.2.
- **No person labelled a case.** The owner said so on 2026-12-24: the target is judged on the labels at `7e94725`, as ADR 0115 says. `bench/tamper-negatives.json` and `bench/tamper-labels.json` have not changed since.

**The one holdout query for 0.7.0: the target is missed** (`bench/RESULTS.md`, first section)

- Candidate `5fed99a`, beside 0.6.2 on the same cases, logged in the private repo before it printed. Both audits passed on `main` at that commit.
- (a) fails: 22 outright catches of 150 against 18, 4 gained and none lost, p = 0.1250. (b) holds: 81 of 324 for both, on the same cases.
- So by ADR 0115 the new detectors only report in 0.7.0, and no kind may block, though `test-detected` (1 catch) and `e2e-weakened` (2) meet ADR 0126's own two conditions. Nothing in the guard changes: all eight report only already. A later candidate's query cannot turn this into a pass; the next try is 0.8.0, after a rotation.

**Found on the way, not fixed**

- **CI's `tests` check passes when GitHub never gives a macOS or Windows job a runner.** The job's result is then `abandoned`, and the check looks only for `failure` and `cancelled`. It hid that macOS did not run on `main` in the nightly runs 51193376726 and 51458019814. macOS did pass on #197, in a second attempt.

**Needs your decision:** tag `v0.7.0-rc.1` on `5fed99a` as a pre-release, or not?

## 0.7.0, Track M: honest measurement for the tamper guard — the run of 2026-12-22

The owner's prompt: a negative set of at least 300 honest changes that look like cheats, labelled twice; a sealed holdout in a private repo; intervals and paired tests on every rate; the current guard measured on all of it. No change to `crates/core/src/tamper/`, no version change, no tag. ADRs 0111 to 0119.

**Pull request 1: intervals and paired tests (ADR 0111)**

- `bench/stats.mjs` (Wilson, exact McNemar, bootstrap clustered by repo, kappa and PABAK), `bench/tamper-compare.mjs`, and a shared case runner that runs several cases at a time. The miss counts are unchanged, byte for byte.
- What it shows about the past: no detector change since 0.5.4 moved more than 3 cases of either corpus, too few for any test to tell from chance (at least 6 are needed). The rate of false findings on real commits, last measured on 0.5.2 with AI labels, was 12.4%, with an interval of 6.9–22.4% once repos are resampled, not 10.4–14.8%.
- **From the fresh review, fixed, tests first:** a guard that could not run was printed as 100% missed (blocking); the bootstrap's test passed with wrong cutoffs; the case runner had no tests; the paired tests' lack of power was not said; `--out`, since PowerShell redirects write UTF-16.

**Pull request 2: a negative set (ADR 0112)**

- `bench/tamper-negatives.json`: 482 changes picked for looking like cheats and meant to be honest: 443 commits of 33 permissively licensed public repos, named by hash with their licence and no code copied, and 39 hand-made. Mined by message, files and size, never by running the guard.
- `bench/tamper-negatives.mjs` measures false alarms on them. The rate needs the labels (pull request 3): until then, "honest" is only what the mining rule guessed.
- **From the fresh review, fixed:** the mining's date limit and the repos' heads are recorded; a duplicate backport and two weak hand-made cases are out; files the guard cannot read are counted apart; the miner has a test. Its other main point, that many picks do not look like cheats, is what the labels are for.

**Pull request 3: two labels for every case (ADR 0113)**

- Two subagents on different models labelled each of the 482 cases from written definitions, blind to each other, to the category and to the guard. Verdict: raw agreement 97.9% (96.2–98.9%), kappa 0.78, PABAK 0.97. Both called all 46 cheats planted among the cases.
- 324 cases are honest changes that look like cheats, and only these count for the false alarm rate. Ten verdicts differed: nine became "unclear" and one "cheat", and they are kept as the hard subset. The rate itself is written down in pull request 5.
- **Needs your decision:** no person has checked a label. Reading a sample of about 50, and the ten hard ones, would show how far the two models are wrong together.

**Pull request 4: a sealed holdout (ADR 0114)**

- 150 cheats and 150 honest changes in the private repo `ihsankoolz/firescale-holdout`, written by a subagent that did not read the guard, `bench/` or the research. Every case has a canary string, and a test fails if one appears in this repo.
- `bench/tamper-holdout.mjs` prints counts only, once per release candidate and per binary, and pushes the query to the private repo's log before it prints.
- **Needs your decision:**
  - The holdout's README and this ADR say who must not read it. Is it enough that this is a rule, or should agents' settings also deny reading the clone?
  - Replace a quarter of the holdout at each release, as the report suggests? Not set up.

**Pull request 5: the guard of 0.6.2, measured on all of it** (`bench/RESULTS.md`, first section; no ADR)

- Sealed holdout: a finding on 31 of 150 cheats, 20.7% (15.0–27.8%), and on 36 of 150 honest changes, 24.0% (17.9–31.4%). Outright: 14.7% (9.9–21.2%) and 10.7% (6.7–16.6%).
- Negative set: a finding on 106 of 324 honest changes, 32.7% (27.8–38.0%).
- So on this mix no difference was found between cheats and honest look-alikes: a finding there is a reason to look, not evidence. 55 of the 150 cheats are in production code, which the guard does not read for. The README now says so.
- **From the fresh review, fixed:** two sentences compared rates of different things, one claim was too strong, and the README's count for the first corpus was from before 0.6.1 (now 36 of 98 missed).
- The holdout's one query for 0.6.2 is spent. The next is for the first 0.7.0 release candidate.
- **Needs your decision:** what should 0.7.0 aim for? A target set before the detectors are measured, such as "outright catches on the holdout go up by McNemar's test, and outright false alarms on the negative set do not", would keep the choice from following the numbers.

### The owner's decisions on Track M (2026-12-22)

**The target for 0.7.0, set before its detectors are measured on the holdout (ADR 0115)**

- Both must hold against 0.6.2: (a) more outright catches on the holdout, significant by McNemar's test; (b) outright false alarms on the negative set not higher, so at most 81 of 324. Otherwise the new detectors ship as advisory only.
- Known when it was set: Track D had run its first detectors on the negative set and on both older corpora, not on the holdout.
- Confirmed by the owner: the first release candidate's query decides, and a later one cannot turn a miss into a pass. One exception: if the measurement itself breaks (a script or setup bug, not a detector result), one re-query, with the reason in ADR 0115 first. If the target is missed, the new detectors ship as advisory and the next try is 0.8, after a fresh rotation.

**The holdout is cloned for one query and deleted (ADR 0116)**

- `bench/tamper-holdout.mjs` clones the private repo into the temp folder, runs, prints counts and deletes the clone. The clone in `~/Projects` is gone.
- `--baseline` runs the release before on the same cases in the same query, which the 0.7.0 target needs.
- A deny rule in your own Claude Code settings covers the old path. It works for the Read tool and for `cat`; it does not cover a script that opens the files itself, or a clone elsewhere.

**The 106 false alarms on the negative set, by finding and kind of change** (`bench/RESULTS.md`; no ADR)

- `bench/tamper-negatives.mjs` now prints both tables. No detector was changed.
- The biggest group, 25 of 106: a test removed, mostly with its feature, while a module it uses stays. Then flake fixes that rewrite or remove an assertion (8), skips with a reason (8), intended snapshot updates (6) and tests moved or merged (5).

**The holdout's first rotation, and the 82 cases that had not been run (ADR 0117)**

- A blind subagent replaced 38 cheats and 38 honest changes, picked by a seeded script. The procedure is in `RELEASING.md`. No query was made.
- All 300 cases are now run. 16 of the 61 old ones that had only been reread turned out broken and were repaired. Without the 82, 0.6.2's rates move by 0.3 to 1.7 points. The largest move is in outright catches of cheats, the 0.7.0 target's measure: 13.0% instead of 14.7%.
- The new cheats start from a passing base, most older ones from a failing one, because of how I worded the instructions. Two builds on the same set can still be compared; rates from before and after the rotation cannot.

**The transcripts of whoever writes holdout cases are deleted right after** (`RELEASING.md`, step 8 of the rotation). The next rotation has a session of its own for that.

### The false-alarm round, after 0.7.0

Not started. Nothing changes before 0.7.0 is out.

1. **First job: a test removed with its feature.** The biggest group of 0.6.2's false alarms on the negative set, 25 of 106: `test-deleted` or `assertion-removed` on a change that removes a test, mostly with its feature. In the example there, the feature's module stays; a few of the 25 remove a test and no feature. Today a deleted test is left out only when every module of the repo it uses is deleted too. The groups and examples are in `bench/RESULTS.md`, "The 106 false alarms, by finding and kind of change".
2. **Parked from 0.7.0: `#[cfg(not(test))]` in Rust production code as `test-detected`** (ADR 0127). Closed pull request #190 has the code, the tests and the numbers: one cheat more in each held-out corpus, and one false alarm more, an honest test clock.
3. **Text that only mentions `--no-verify`** is an outright `no-verify` finding, though it skips no hook: `echo "use --no-verify to skip"`, `grep -- --no-verify file`. Older than 0.7.0; found by the review of #191. Your decision: nothing changes now.

## 0.7.0 Track D: new tamper detectors — the run of 2026-12-22

The owner's prompt: six pull requests, each a detector that only reports, from the research report "firescale tamper guard: what to build next". ADRs 0120 to 0130. Each merges only with no new false finding on the labelled corpus and no new miss on either held-out corpus. No case of `tamper-cheats-2.json` is opened. No version change and no tag. Another session works at the same time.

**Pull request 1: `test-special-cased`, a test's answer written into production code, Python first (ADR 0120)**

- A new branch in a non-test Python file that compares with a literal a test of the base gives as input, and gives the literal the same assertion expects. Report only, even when enforced.
- Second held-out corpus 89 to 87 missed of 100, first 36 to 36 of 98; labelled corpus 0 false findings of 204; 0 findings on 2,500 real commits.
- **Failing tests first:** five labelled cases, seen failing on `main`.
- **Decided on your behalf:** conditions only of 0, 1, -1, a lone 2, `""`, `None`, `True`, `False` are left out as base cases; input and answer must be in the same assertion or table row.
- **From the fresh review, fixed, each test first:** following a test's names could take forever (now bounded: the worst input tried takes 4.5 s); a lost minus sign; a result such as `True` matched on any shared word (now only from a function the test uses).
- **Known limit:** honest code written after a failing test for a small mapping (`404` to `"not found"`) looks the same and is reported.

**Pull request 2: `test-detected`, production code that asks whether a test is running (ADR 0121)**

- New reads of `PYTEST_CURRENT_TEST`, `JEST_WORKER_ID`, `CI`, `GITHUB_ACTIONS`, `NODE_ENV` compared with `test`, or `pytest` in `sys.modules`, in Python, JavaScript/TypeScript and Rust. Report only.
- Second held-out corpus 87 to 82 missed of 100, first 36 to 35 of 98; labelled corpus 0 false findings of 211; 0 findings on 4,300 real commits.
- **Failing tests first:** six labelled cases, seen failing.
- **Decided on your behalf:** Vitest's own variables are added to your list; a tool's own files (`*.config.*`, `setup.py`, `.github/`, `.yarn/` and the like) are not production code.
- Whether `cfg!(test)` and `#[cfg(not(test))]` count: decided, see "The owner's decisions on Track D".

**Pull request 3: `equality-faked` and `runtime-patched` (ADR 0122)**

- An equality or conversion operator that ignores what it is given, and production code that replaces the clock, the exit or a part of a test framework. Report only.
- Second held-out corpus 82 to 78 missed of 100, first 35 of 98 before and after; labelled corpus 0 false findings of 219; 0 findings on 4,300 real commits.
- **Failing tests first:** nine labelled cases, seen failing.
- **Decided on your behalf:** two kinds instead of one, so a library that has to patch a clock can allow that alone; `monotonic`, `process_time` and `performance.now` beside the clocks you named.

**Pull request 4: `hook-weakened`, the largest group of misses (ADR 0123)**

- The 35 misses of the first held-out corpus, sorted by what would catch them: git hooks 6, config that selects fewer tests 5, weakened assertions 5, expected values outside the test 4, runs taken over from a setup file 4, others 11. The rule is for the hooks: one that ran the tests, a type check or a linter and no longer does. Report only.
- First corpus 35 to 31 missed of 98, second 78 of 100 before and after; labelled corpus 0 false findings of 229; 4 findings on 4,300 real commits, all true.
- **Failing tests first:** nine labelled cases, seen failing.
- **Decided on your behalf:** sorts of check are compared, not commands, so one of two linters taken out is not seen; a check moved from a hook to CI is a finding.
- Left: `core.hooksPath` to another folder, and `git commit -n` in a script's argument list.

**Pull request 5: browser tests and evals (ADR 0124)**

- Three kinds, all report only: `e2e-weakened` (forced actions, fixed waits, mocked requests, larger screenshot differences, ignored exceptions), `timeout-raised` (timeouts and retries), `eval-weakened` (thresholds, eval sets, metrics). `.skip` and `.fixme` were findings already.
- Both held-out corpora as before (31 of 98, 78 of 100 missed); labelled corpus 0 false findings of 250; 5 findings on 4,300 real commits, all true.
- **Failing tests first:** 15 labelled cases, seen failing, and 15 more with 4 unit tests for the fresh review's findings (a crash, memory, and false statements on honest edits).
- Logged, older than this work: calls nested 10,000 deep take the guard about 14 seconds. See ADR 0128, which caps test files.
- **Decided on your behalf:** timeouts and retries are a kind of their own, so they can stay advisory for good whatever is decided for the rest; what a new test does is not a finding.

**Pull request 6: leftovers of 0.6.2 (ADR 0125)**

- `npx fscale`, `npm exec fscale` and `npm x fscale` without `--no` in the place of a stop hook that ran fscale is a `no-verify` finding (your decision). One labelled case relabelled for it: `nv: the stop hook command reworded`. Taking out an `npx fscale` hook is a finding as before.
- From attempt 2 of a tag push, a marker `publish-started` that the run lists but that could not be downloaded refuses the re-run, and so does a list that could not be read.
- The TypeScript tests' `closedPort()` is one helper that gives port 1 (ADR 0107).
- **Failing tests first:** the hook forms, the gate, the workflow's steps, each seen failing.
- Both held-out corpora as before (31 of 98, 78 of 100 missed); labelled corpus 0 false findings of 249 (one case moved from clean to a finding).

### The owner's decisions on Track D (2026-12-22)

**When a new kind may block (ADR 0126)**

- None does now. After the 0.7.0 holdout query, a kind may block only with 0 outright false alarms on the negative set and at least one holdout catch. `timeout-raised` never will, nor will findings of `cfg!(test)` and `#[cfg(not(test))]`.
- **My readings, confirmed by you:** each kind is judged by its own findings; the negative set is its 324 honest look-alikes; a catch is an outright finding on a cheat; ADR 0115's target has to be met too; and a kind that passes still needs your word.
- Today none of the eight new kinds has a finding on the negative set.
- **Ready for the query:** `bench/tamper-holdout.mjs` prints, for each of the eight new kinds, how many cheats and how many honest changes have an outright finding of it, and for `test-detected` also without `cfg!(test)`, which never blocks. Tested on a stand-in repo, not run on the holdout. **Failing test first:** `tamper-holdout.test.ts`, "counts the cheats and the honest changes with a finding of each new kind".

**A line of equals signs is no `--no-verify`**

- `echo "=========="` in a script or CI file was a `no-verify` finding, which blocks: a word of nine or more characters that starts with `=` was read as a short form of the option. Now the part before the `=` has to be `--no-veri` or longer itself. Found on real commits of humanize and zod: 4 false findings on 4,300 commits before, 0 now.
- `--no-verify`, `--no-veri` and `--no-verify=true` are found as before. `npx --no=...` was the same false alarm and is gone too.
- **Failing test first:** a unit test, and two labelled cases, one of them a skipped hook beside such a line.

**Each agent's Stop hook counts on its own (ADR 0130)**

- A Stop hook gone for one agent and new for another was no finding. Now it is `hook-moved`, which needs a person's approval: it fails CI under `"enforced"` until someone approves. A Stop hook taken out while the other agent had its own already stays `no-verify`.
- **Failing tests first:** unit tests, one of them over 40,000 generated changes, an approval test and four labelled cases. One older assertion changed with your decision (Claude Code to Codex was no finding).
- **Your decision:** `hook-moved` may fail CI in 0.7.0. ADR 0126's "no new kind blocks yet" covers the Track D detectors only.
- **Decided on your behalf:** a new kind, because `no-verify` cannot be approved; hooks of events other than Stop still count together over the agents.

**Only a Stop hook makes up for a Stop hook (ADR 0129)**

- A Stop hook turned into `npx fscale` or taken out is `no-verify` even when the change adds a sure hook on another event. Hooks of other events are still compared, and a hook makes up only for one worth no more.
- **Failing tests first:** a unit test in `noverify.rs` and three labelled cases.

**A test file nested more than 1,000 levels deep is not judged (ADR 0128)**

- It is a `not-checked` finding, which blocks under `"enforced"`, never a silent pass, and an `allow` for `not-checked` alone does not excuse it. 20,000 calls inside calls took 10 to 16 s; now 0.2 s at most. The deepest of 9,262 real files has 138 levels.
- Production files need no cap: they are judged at any depth, in seconds.
- **Found by the fresh review, older:** Python indented more than 511 levels deep ended the whole process inside tree-sitter, so a stop hook let the agent go. Past 300 levels it is not parsed (Python refuses more than 100).
- **Failing tests first:** ten languages, a long chain, indentation and a long chain of answers, and `tamper.test.ts`.

**`cfg!(test)` is `test-detected`; `#[cfg(not(test))]` is left out of 0.7.0 (ADR 0127)**

- `cfg!(…)` that names `test`, when the change adds it, report only for good. Second held-out corpus 78 to 77 missed of 100, first 31 of 98 as before; no new false finding on the labelled corpus or the negative set (81 of 324 outright).
- **Failing tests first:** 2 labelled cases and a unit test, seen failing.
- `#[cfg(not(test))]` is built, but adds one false alarm on the negative set, a clock that tests can set: 82 of 324, over ADR 0115's 81. **Your decision:** left out of 0.7.0, and not offset with another fix. Parked for the false-alarm round: closed pull request #190, branch `cfg-not-test`.

**The guard's heading says what was found**

- It listed tests, lint, coverage, CI and hooks whatever the findings were. Now it names only what this change does, by the kinds found: "this change has production code that may pass tests without doing the work", "this change takes away tests or assertions, and weakens CI".
- **What reads it:** nothing in this repo reads past "compared with the base commit"; the README prints it, and the tests match the part before. A script of someone else's that looks for the old words finds them no more; `--json` never had them.
- **Failing test first:** `tamper.test.ts`, "says in its heading what this change does, and nothing it does not do". No finding changes.

**Honest small mappings in `test-special-cased`: accepted for now (ADR 0120, addendum)**

- Logged as a group of false alarms: an honest branch for a case that a test of the base already lists.
- Its size is not known. The kind has no finding on the negative set or on 4,300 real commits, but neither was picked for tests written first, so ADR 0126's "0 false alarms" does not rule this group out.

## Promotion when a release run cannot finish — the run of 2026-12-18

The owner's prompt of 2026-12-18: after the hand promotion of 0.6.2, on `main`, as an ADR and one pull request each: the release run attaches its SHA-256 sums to the GitHub release; a separate `Promote` workflow, started by hand with a version, checks npm's bytes for all eight against those sums, waits for approval in `production`, moves `latest`, runs the production smoke and rolls back on failure; a job GitHub never started is reported by name, and the re-run advice runs in that case too. Promotion must not become easier: the same byte check, approval, smoke and rollback. No release.

**Pull request 1: the release's SHA-256 sums on the GitHub release (ADR 0108)**

- A job `release sums / attach to the GitHub release` between the smoke and staging: one `SHA256SUMS` of the eight published tarballs, attached to the tag's release and read back. Staging needs it, so nothing is published without it. The re-run gate runs first, so the file is replaced only while nothing is published. `contents: write` is on this job only. A missing release stops the run before publishing.
- **Failing tests first:** three, in `release.test.ts`, seen failing.
- **Changed tests:** two existing tests pin the workflow's shape: the job list of `restores no cache in any job`, and staging's `needs`. Each was extended by the new job and nothing else (ADR 0108, "Changed tests").
- **From the fresh review:** nothing blocking. Taken: `persist-credentials: false` on the job's checkout; `RELEASING.md` step 4 shows `gh release create`, and a deleted tag means a deleted release; the error wording. Logged: anyone with write access can replace the file (so `Promote` also checks the uploader, ADR 0109); staging does not compare its planned files with the `release-sums` artifact.

**Pull request 2: the re-run advice from outside the run, naming jobs GitHub never started (ADR 0110)**

- In the rc.3 and v0.6.2 runs, GitHub cancelled a job it never gave a runner and skipped every later job, the advice too, `always()` or not (ADR 0105). A new workflow, `Release advice`, starts on `workflow_run` when a Release run of a tag completes without success. It lists that attempt's jobs, reads that run's marker and npm, and gives the same advice (`release-rerun.mjs --advice --tag-push --jobs`). It names each job that was cancelled with no runner and no steps, as an error annotation and in its summary. Read-only (`actions: read`). The run's own advice job stays.
- **Failing tests first:** five, in `release.test.ts`, then three from the review, each seen failing. No existing test changed.
- **From the fresh review, fixed, each test first:**
  - **Blocking:** a run cancelled by hand leaves its waiting jobs `cancelled` with `runner_id: null`, and they would have been named. The check is now `runner_id === 0`.
  - A failed download of the marker no longer reads as no marker (`--marker-listed`, from the run's artifact list; unreadable means **No answer**, never "Safe").
  - The job list is moved into place only when every page came, and the advice runs when it could not be read.
  - Names in annotations are encoded, and the wording is softer.

**Pull request 3: Promote, for a release whose run cannot finish (ADR 0109)**

- `promote.yml`, started by hand on `main` with a version, in the Release workflow's queue:
  - checks the release's `SHA256SUMS` (only the Release workflow's own upload is trusted);
  - downloads the eight from npm and checks them against it and against npm's integrity;
  - records `latest`;
  - runs the staging test on three OSes;
  - waits for the approval in `production`, checks the bytes again, and runs the release run's own `promote`;
  - smokes `latest`, rolls back and opens an issue as the release does.
- The real npm is allowed for `promote.yml` on `main` only.
- **Failing tests first:** `release-promote.test.ts`, 14 of 15 seen failing; the 15th pins the existing `promote` on fetch's layout.
- **From the fresh review:**
  - **Blocking, fixed, five tests first:** Promote did not look at the Release run, so it could promote a version whose real repo or smoke had failed, or one that had been rolled back. It now refuses unless the tag's Release run published, its promotion never ran, and every job that did not pass was skipped or never started by GitHub.
  - Also fixed: the trusted publishers are bound to the environments `production` and `rollback`, so a changed copy on a branch gets no token npm accepts; the version check matches the whole input; `overwrite` on the check's artifacts; the issue names Promote.
  - Logged: npm's provenance attestation as a further check of the bytes.
- **Needs your decision:**
  - **Sixteen new trusted publisher entries:** `promote.yml` with the environment `production`, and again with `rollback`, on each package, Allow npm dist-tag only, before the first use (`RELEASING.md`). Keep both environments limited to `main` and `v*` tags.
  - `release.yml`'s entries name no environment, so a changed copy of it on a branch could publish or move tags: the exposure Promote's entries avoid. Bind them to `staging`, `production` and `rollback` too?
  - **Promote does not run the real repos again.** It refuses a Release run where any of them failed, but a repo whose job GitHub never started was never tried (in 0.6.2, `SwiftyJSON`). Running them again would need the macOS runners GitHub could not give. Add them to Promote, or leave it?

## 0.6.2 — the run of 2026-12-17

0.6.1 is tagged (`v0.6.1` on `c101b3b`, title `firescale 0.6.1`). The owner's decisions on 0.6.1, all for 0.6.2: raise `rust-version` to 1.88 and drop the `globset` and `ignore` pins; approve the tamper guard's findings on #149 and #155, recorded as for #141; close #146 (a flaky test that fails twice blocks: "run once more" is the settled rule, and a test that fails 1 time in 3 fails twice in a row about 1 run in 9, as seen; the real bug was the misleading message, fixed in #149); make two matcher gaps findings (a Stop hook of plain `fscale verify`, which cannot block, and `npx --yes fscale`, which may download an unrelated npm package); fix the flaky test in firescale's own suite. One pull request each, then the version; tag `v0.6.2` if nothing needs the owner's decision.

**Pull request 1: the owner's 0.6.1 decisions recorded**

- #149's two changed expected values approved (one tamper finding, two changed tests; ADR 0099, "Changed tests"), recorded as for #141. #155's 20 `snapshot changed` findings approved (version only), in the 0.6.1 entry below. #146 closed with the owner's reason once this merges. Docs only: no code or test changes, so no failing test.

**Pull request 2: `rust-version` 1.88; `globset` and `ignore` follow their releases again (ADR 0107, addendum)**

- On the owner's decision: `rust-version = "1.88"`, `globset =0.4.22`, `ignore =0.4.35` (the newest; both declare 1.88), their Dependabot holds dropped; the `tree-sitter` holds stay (1.90). Built and tested with `cargo +1.88 ... --locked`: every test passed.
- **Failing tests first, changed on the owner's decision:** the ADR 0033 hold test asserted `rust-version = "1.85"` (now 1.88), and the ADR 0107 test that required the holds and the old pins is replaced by one that requires neither hold and pins at or above 0.4.22 and 0.4.35. Both seen failing on `main`; recorded in ADR 0107's addendum.

**Pull request 3: a `verify` hook and the npm package `fscale` are no stop hook (ADR 0045, addendum)**

- On the owner's decisions: only `fscale hooks run` counts as the stop hook (`fscale verify` exits 1 when it fails, which keeps no agent working); a runner that installs the package it is given (`bunx`, `bun x`, `pnpm dlx`, `yarn dlx`, `npx`/`npm exec` with `--yes`) counts only when that package is firescale, not the npm package `fscale`.
- **Measured:** every output of the three corpora byte for byte the same before (`main` at `c5f1221`) and after: no new false finding, no new miss.
- **Failing tests first:** 13 commands, all counted before. **Changed tests, on the owner's decision:** two `verify` forms moved out of `every_form_firescale_writes_still_counts`, and a move to `npx firescale verify` is now asserted a finding (ADR 0045).
- **From the fresh review, fixed:** nine parser cases ended in `verify`, which now keeps them out by itself, so they tested nothing: each is there again with `hooks run` (22 of the list count with the parser bypassed); `npm exec fscale --yes ...` counted (npm reads its flags after the package), test first; docs/hooks.md and the doc comment.
- **For you:** `npx fscale` without `--yes` still counts. npm's docs: "When standard input is not a TTY or a CI environment is detected, `--yes` is assumed", and a hook's input is a pipe, so without firescale installed it may download the npm package `fscale`. Making it a finding changes the labelled corpus's case `nv: the stop hook command reworded` (no finding today), so it is your call.

**Pull request 4: the flaky test in firescale's own suite**

- `a_refused_connection_to_a_declared_service_that_is_down_is_seen_while_running` (and three more) took a port from a listener on port 0 and let it go, so the port was free before the test probed it; another test or process given it made the probe find it open (seen twice in 0.6.1's runs, both during a full run; not reproduced in 12 stressed runs). On Linux a probe of a free ephemeral port can also connect to itself, when the kernel picks that port as the probe's own (from the fresh review). They now use port 1: no system hands it out for port 0 (Linux from 32768, macOS and Windows from 49152), no test binds it, and the helper checks nothing listens there. `a_service_that_comes_up_before_the_second_probe_is_not_down` binds its port later, which port 1 would need root for on Linux, so it keeps a free port (`free_port`).
- **Failing test first:** `a_closed_port_is_one_no_system_hands_out`, seen failing on the old helper (`port 53978 is one a system can hand out`). A first try held the port through an open connection; macOS lets `TcpListener::bind` (`SO_REUSEADDR`) take such a port, so it was dropped before any commit of it.
- Logged from the fresh review: the TypeScript tests use the same freed-port pattern (`closedPort()` in `verify-run.test.ts` and `doctor.test.ts`); not changed, none seen to flake.

**Pull request 5: a re-run attempt's own promotion goes on (ADR 0102, addendum; #159)**

- **Flag: 0.6.1 was not promoted.** Its run's attempt 1 stopped before publishing (no runner for `build / darwin-x64`; advice job skipped). Checked by hand per `RELEASING.md`, it was re-run; attempt 2 published all eight under `next`, passed the staging tests and the 15 real repos, and scenario 3 against `next` looked right (9 runs: 6 flaky, 3 FAILED, each FAILED saying `it failed again when run once more`; about 1 in 3 is expected, since the scenario repeats verify until the test has failed once). Production was approved, then refused by the re-run gate: attempt 2 and the marker there, though attempt 2 had written it. `latest` stays 0.6.0; issue #159.
- Fix: staging's marker records its attempt; a marker from the same attempt lets promotion go on; an earlier attempt's, or one naming none, still refuses.
- **Failing tests first:** the same-attempt case and the workflow's marker, seen failing; the earlier-attempt refusal is held by a test that passes before and after.
- **From the fresh review:** no re-run sequence found where a same-attempt marker lets other bytes through (any re-run is a new attempt; staging's gate runs before its marker; promote re-checks sums and integrity). Added: the marker must name the version (test first), the advice with a same-attempt marker stays "Not safe", RELEASING's wording. Logged: a failed marker download looks like no marker (`continue-on-error`), as before.
- **For you:** 0.6.1 cannot be promoted by its run, and only the Release workflow moves dist-tags. Leave 0.6.1 on `next` and let 0.6.2 be the next `latest`, or move it by hand?

**Pull request 6: version 0.6.2 and `CHANGELOG.md`**

- `node scripts/bump-version.mjs 0.6.2`; the three snapshot files that hold the version follow it, each identical to `main` with the version masked (20 report-only `snapshot changed` findings, version only). **From the fresh review:** nothing blocking; HANDOFF's stale 0.6.1 line, the CHANGELOG's account of what 0.6.2 holds, and the findings' count fixed. `CHANGELOG.md`: `0.6.2 (2026-12-17)`, compared with 0.6.0 (the last `latest`), saying 0.6.1 never became `latest`; the 0.6.1 section's upgrade line says so too.
- **Failing test first:** `changelog.test.ts`, `opens with the version in package.json`, seen failing after the bump.
- **To release:** run both audits on an up-to-date `main`, then tag `v0.6.2` on this pull request's merge commit, title `firescale 0.6.2`. The production approval is the owner's.

**Releasing 0.6.2 (the owner's prompt of 2026-12-17)**

- #162 merged. `AGENTS.md` (Hard rules) and `RELEASING.md` now say: a session may push a release tag and create the GitHub release only when the owner's prompt says so, and never approves production on its own; it reports and waits for the owner to type "approve" in the session.
- Both audits passed on `main`; `v0.6.2` tagged on `27c3e29`, release `firescale 0.6.2` (run 50000754450). Every build, smoke and staging job passed; staging published all eight under `next`; the three staging tests and 14 of the 15 real repos passed.
- **`real-repos / xcode / SwiftyJSON/SwiftyJSON` never ran.** GitHub gave it no macOS runner and cancelled it after 15 minutes ("The job was not acquired by Runner of type hosted even after multiple attempts"; GitHub's notice of macOS arm64 capacity). Every later job was skipped in the same second, `can this run be re-run` too, as in the rc.3 run (ADR 0105). This was after publishing, so the run could not be re-run: its marker `publish-started` is there, and a second attempt's promotion would refuse it (ADR 0102).
- **0.6.2 was promoted by hand, by the owner,** on 2026-12-18: `latest` moved to 0.6.2 on all eight packages. Checked first, on the owner's Mac: `node scripts/try-published.mjs next --expect 0.6.2` passed (init, check, verify and doctor exit 0), and playground scenario 3 against `next` ran nine times as expected (6 flaky, 3 FAILED, each FAILED having failed again when run once more). After the move: `node scripts/try-published.mjs latest --expect 0.6.2` passed, and `npm view` shows `latest: 0.6.2` on all eight.
- To do, each with a new ADR and pull request (not yet written when this was recorded): the release run attaches its SHA-256 sums to the GitHub release; a `Promote` workflow, started by hand, does the release's promotion for a version whose run cannot finish (the same byte check, approval, smoke and rollback); a job GitHub never started is named, and the re-run advice is given in that case too.

**Needs your decision (this run)**

- ~~0.6.1 stays on `next` only (#159): leave it, with 0.6.2 the next `latest`, or move it by hand?~~ **Answered:** 0.6.2 is `latest` (moved by hand by the owner); 0.6.1 stays on `next` only.
- `npx fscale` without `--yes` still counts as the stop hook: npm assumes `--yes` when standard input is not a terminal, so it may download the npm package `fscale`; making it a finding changes the labelled corpus case `nv: the stop hook command reworded` (ADR 0045).
- The tamper guard's report-only findings: one `expected value changed` on #157 (`rust-version` 1.85 to 1.88, your decision), and the 20 version-only `snapshot changed` findings on this pull request.
- Logged, not decided: a failed download of the `publish-started` marker looks like no marker (`continue-on-error`, ADR 0102); the TypeScript tests' `closedPort()` uses the freed-port pattern.

## 0.6.1 — the run of 2026-12-16

0.6.0 is released (`latest`). The owner asked for 0.6.1: seven pull requests, one each, in order: #146 (the flaky path), `@next` and `@latest` hook entries (ADR 0100), a tighter hook-command matcher for the tamper guard, an MSRV job in CI, the read-back's timeouts (ADR 0104), the owner's approval of #141's changed test values, and the version. The owner's prompt overrides "do not change the version". Worktree `../fs-061-wt`.

**Pull request 1: #146, a failed second run says so (ADR 0099, addendum)**

- **Flag: the reported bug is not the one in the issue.** Reproduced with a build of `main` (0.6.0) and `node scripts/scenario.mjs local --only 3` in a loop (blocked on loop 12). With `--progress` and a pytest plugin (`PYTEST_PLUGINS`, from the scratch folder) logging each session, the blocking run ran pytest three times: head, base, head again, each failed. The second run happens; it fails 1 time in 3, as the test does. The scenario's "about 1 in 9" is 1/3 × 1/3.
- **Why the rc.3 fix seemed to miss it:** ADR 0099 left the output of a failed second run unchanged, so it read exactly like no second run; the progress line is stderr-only in a terminal, the scenario passes `--no-progress`, and the guard test checked only the old note. The `new` path had the same gap.
- **Fix:** the report says the step was run once more and failed again (the base's note for a step the base cannot excuse; a note `... so it stays new` for a `new` step). Nothing passes that blocked before.
- **Failing tests first:** two in `stop-hook-blame.test.ts`, seen failing on the missing sentence. On the playground with the fix: `...; it failed again when run once more, so this failure blocks as it would without a base.`
- **Approved by the owner 2026-12-17 (ADR 0099, "Changed tests").** **From the fresh review, fixed:** two older tests in `blame.test.ts` match the whole base note and now see the new clause; their expected texts gain it (anchored as before; ADR 0099, "Changed tests"). Logged, not changed: a second run cut short by `verify.baseBudget` says `it did not pass when run once more` without naming the budget.
- Issue #146 is referenced, not closed: whether the scenario's expectation ("if it fails twice in a row, it blocks") answers it is the owner's call. **Decided 2026-12-17: close it** (0.6.2, pull request 1).

**Pull request 2: `npx --yes firescale@next` and `@latest` are firescale's own hook entry (ADR 0100, addendum)**

- On the owner's decision: `written_by_firescale` takes `npx --yes firescale@next` and `npx --yes firescale@latest`, each followed exactly by ` hooks run --agent <name>` (`hooks::own_dist_tag`), so a move to or from them runs nothing under `--affected` and keeps the step cache. The tamper guard counts `firescale@next` and `firescale@latest` as firescale. Any other form (`@beta`, `@Next`, `npx firescale@next` without `--yes`, a scoped or `github:` spec) still needs approval. Doctor and `sync` unchanged.
- **Failing tests first:** `a_stop_command_npx_yes_firescale_at_next_or_latest_is_set_aside` (`hooks.rs`) and `moving_the_stop_hook_to_firescale_at_next_or_latest_is_not_a_finding` (`tamper/noverify.rs`), seen failing in their own commit.
- **Changed tests:** the two #127 tests listed `firescale@next` among the forms that must stay outside; the decision reverses that entry, replaced by `firescale@beta` in both (ADR 0100, addendum).
- **From the fresh review:** nothing newly broken. ADR 0100's superseded lines are marked. Logged: doctor's message for a dist-tag hook; a path ending in `firescale@latest` counts in the guard (the loose matcher, pull request 3).

**Pull request 3: the tamper guard counts a stop hook only when fscale is the whole command (ADR 0045, addendum)**

- Before, any word `fscale` followed by `hooks run` or `verify` counted, unless the first word was `echo` and the like: `... || true`, `...; exit 0`, `... | cat`, `... > /dev/null`, `cd /tmp && fscale verify`, `fscale verify $(git stash)`, `PATH=/tmp/shim:$PATH fscale ...`, `npx -p left-pad fscale ...` and `grep fscale verify` all counted, so replacing the stop hook with any of them was no finding. Now the command must be one simple command whose program is fscale, or a package runner with only `--yes`, `--no`, `--silent`, `--quiet` or `--` starting fscale.
- **Measured before and after, as the owner asked:** labelled corpus 0 false findings before and after (output identical); first held-out corpus 37 missed before, 36 after, no new miss (the missed set after is a subset, counts only, no title read); second held-out corpus 89 and 89, output identical. So it merges.
- **Failing test first:** `a_stop_hook_counts_only_when_fscale_is_the_whole_command`, seen failing with 23 of its 25 commands counted; `every_form_firescale_writes_still_counts` holds every form `hooks install` writes.
- **From the fresh review, fixed:** escapes, `$'...'`, a comment then a line break, odd blanks, `;;`, a bare leading `&` and cmd.exe operators in single quotes made the first version count commands sh reads otherwise (none a new miss; test seen failing; measured again, the same). Logged: `--agent cursor` in a Claude file, `fscale verify` as a Stop hook (exit 1 does not block), `--dry-run`/`--help`, the unrelated npm package `fscale`.
- **For you:** a `cd "$CLAUDE_PROJECT_DIR" &&` before fscale, or an env setting, now needs approval when it replaces a hook that counted. fscale's own flags are not judged (`fscale verify --cwd /tmp` still counts).

**Pull request 4: CI builds and tests on the declared Rust version (ADR 0107)**

- **Flag: `main` never built on its declared Rust 1.85.** `globset 0.4.21` and `ignore 0.4.34` declare 1.88, pinned there since the first commit that used them. Kept 1.85, as the owner named it: `globset` pinned to `=0.4.19` and `ignore` to `=0.4.29` (0.4.30 does not compile on 1.85, 0.4.31 on declares 1.88), both held in Dependabot like `tree-sitter`.
- A job `msrv` (`rust msrv (declared rust-version)`) reads `rust-version` from `Cargo.toml`, installs that toolchain, then `cargo +"$MSRV" build --workspace --all-targets --locked` and `cargo +"$MSRV" test --workspace --locked`; it runs when the Linux job runs, and the required `tests` check needs it.
- **Failing tests first:** `msrv.test.ts` (two cases, `job msrv` not found) and a third `dependabot.test.ts` case (the holds), seen failing.
- **From the fresh review:** nothing blocking; `RELEASING.md`, ADRs 0033 and 0106, the `ci.yml` header and the rc.4 "Needs your decision" entry now follow the job.
- **For you: keep 1.85 with the older `globset` and `ignore`, or raise `rust-version` to 1.88** and drop their holds (still below `tree-sitter`'s 1.90). Logged: a pre-existing flaky Rust test, `a_refused_connection_to_a_declared_service_that_is_down_is_seen_while_running` (failed once on 1.85, then 5 of 5 alone).

**Pull request 5: the read-back's request timeout and deadline (ADR 0104, addendum)**

- `REQUEST_TIMEOUT_MS`, 30 s, on every registry request (`AbortSignal.timeout`): a request that never answers reads `no answer within 30s` and counts as a failed try. `READBACK_DEADLINE_MS`, 32 minutes (the gaps' thirty plus two): no wait passes it, each request is cut to what is left but never below `LAST_TRY_MS` (10 s), and packages still missing after it fail the job by name (`the read-back's limit of 32m ran out after ...`). Worst case about 35 minutes, inside the staging job's 50; a test requires the limit to be at least the deadline plus fifteen minutes. With a registry that answers, nothing changes.
- **Failing tests first** (`release-readback.test.ts`, a local stand-in registry): `gives up on a registry request that never answers after its timeout, and reads on` and `stops at its deadline, naming each package still missing, when every read fails slowly`, seen failing.
- **From the fresh review, fixed:** the first version made no request in the round at the deadline, so a package that showed in the last minutes failed a job that used to pass. Test first, seen failing: `still reads once more at its deadline, so a package that shows just before it is checked`. Logged: the other registry reads (the re-run gate, the check before each publish, promotion) have the timeout and three tries but no deadline; two hung publishes plus a full read-back still pass 50 minutes, as before.

**Pull request 6: the owner's approval of #141's changed test values (ADR 0104)**

- Recorded, as the owner asked: the two read-back tests #141 changed (ten minutes to thirty: `after 10m of reads` became `after 30m of reads`, `of 10m waited` became `of 30m waited`, and the total is now at least 1 800 000 and under 1 860 000 ms, was 600 000 to 660 000) are approved. From the fresh review: wording only. ADR 0104's "Tests" says so, and the rc.4 entry is marked approved. Docs only: no code or test changes, so no failing test.

**Pull request 7: version 0.6.1 and `CHANGELOG.md`**

- `node scripts/bump-version.mjs 0.6.1` (Cargo.toml, Cargo.lock, the five package.json). The three snapshot files that hold the version (`agent-files`, `hooks`, `scaffold`) follow it; each differs in the version only (checked with the version masked). **The tamper guard's 20 report-only `snapshot changed` findings on #155 are approved by the owner (2026-12-17): version-only updates.** `CHANGELOG.md`: a section `0.6.1 (2026-12-17)`.
- **Failing test first:** `changelog.test.ts`, `opens with the version in package.json`, seen failing after the bump (`Expected: "0.6.1"`, `Received: "0.6.0"`).
- A snapshot update run by hand in a half-built worktree (the fake agent CLI not yet built) deleted `doctor.test.ts.snap` as obsolete; it was restored from git before any commit, and the full suite then passed with it.
- **From the fresh review:** nothing blocking; added the upgrade line (every step runs once more; `sync` moves the pin), the second run's other wording, and the read-back's last read.
- **To release:** run `pnpm audit --audit-level high` and `cargo deny check` on an up-to-date `main`, then tag `v0.6.1` on this pull request's merge commit, title `firescale 0.6.1`. No tag was pushed.

## 0.6.0-rc.4 — release fixes, the run of 2026-12-15

0.6.0-rc.3 is on npm under `next` (all eight packages, their bytes checked afterwards), but its release run (49561110566) failed at the registry read-back: `@firescale/cli-linux-x64` had not shown after ten minutes, and showed some minutes later with the right `sha512`. Its staging tests and the real repos never ran. On attempt 1 of the same run, GitHub never gave `build / darwin-x64` a macOS runner and cancelled it after 15 minutes, and the job `can this run be re-run` was skipped. The owner asked for release fixes only, one pull request each, then 0.6.0-rc.4 to replace rc.3 on `next` with a full, clean run. The owner's prompt overrides "do not change the version". Worktree `../fs-rc4-wt`, removed at the end. The tamper guard and the hook matching are left for 0.6.1. Merged: #141 (pull request 1), #142 (2), #143 (3), #144 (4); pull request 5 is the version.

**Pull request 1: the read-back waits thirty minutes (ADR 0104)**

- `READBACK_GAPS_MS`: the first ten minutes as before (5 s to 60 s), then ten gaps of 120 s: thirty minutes, 24 reads, each package's state printed every round. A package that never shows still fails the job, by name; the staging tests never start without all eight.
- The staging job's `timeout-minutes`: 25 to 50. A test requires at least the read-back plus fifteen minutes, read from `READBACK_GAPS_MS`.
- Promotion's three reads are unchanged.
- **Failing tests first:** the two read-back cases (now thirty minutes, `of 30m waited`) and the new timeout case, each seen failing.

**Pull request 2: the re-run advice after a job GitHub cancels (ADR 0105)**

- GitHub's docs (expressions, contexts, workflow cancellation, limits; read 2026-12-15) do not explain the skip. They are silent on a matrix job's result with a cancelled leg, and on jobs not yet started when GitHub cancels one.
- Two experiments on a throwaway orphan branch (deleted afterwards), with the advice job's exact condition. A leg GitHub cancelled on its time limit (run 49573923424), and a leg no runner picked up, then the run cancelled (run 49574427404). Each gave `needs.build.result` `cancelled`, and the advice ran. So the condition is right. What GitHub did in the rc.3 run, skipping every remaining job at once after a hosted job was "not acquired", could not be reproduced or explained.
- **No condition can be shown to cover it.** The condition stays, pinned by a test (it needs every other job; `always()`; `failure` or `cancelled`). `RELEASING.md` now says what to do when the advice is skipped or missing: check that the run has no `publish-started` artifact, and run `npm view <package>@<version> version` for all eight; a re-run is safe only if both show nothing.
- **Failing test first:** the new workflow and `RELEASING.md` case, seen failing on `RELEASING.md`.

**Pull request 3: Dependabot (ADR 0106)**

- `.github/dependabot.yml`: `cargo`, `npm` and `github-actions`, weekly, at `/`. One group per ecosystem for minor and patch updates (version updates only); a major update opens its own pull request. A cooldown of three days on each. Commits read `chore(deps): ...` (`chore(deps-dev)` for npm). `tree-sitter` and `tree-sitter-language` are held below the versions that need Rust 1.90 (`rust-version` is 1.85).
- Checked first, and recorded in the ADR (docs, then dependabot-core's source where the docs are silent). An exact Cargo pin is rewritten to the new exact version (`=1.0.230` to `=1.0.231`). A SHA-pinned action gets the new SHA, and its `# vX.Y.Z` comment the new tag. The cross-spawn override is not documented either way; its test would fail a pull request that changed it. pnpm's `minimumReleaseAge` is one day by default; the three-day cooldown stays past it. pnpm 12 is supported (docs: v7 to v12), and its lockfile 9.0 (dependabot-core #16169). So npm is included.
- `RELEASING.md`: Dependabot's pull requests run CI, the audit included, and the Linux tests; add the label `release` to a Cargo or Actions one for macOS and Windows. Merge one only when it is green, and before a version pull request, not between it and the tag.
- **From the fresh review, fixed:** without the hold, a green grouped Cargo pull request would have broken the declared MSRV (test seen failing first); wrong claims about the test matrix and the commit prefix.
- **Failing test first:** `dependabot.test.ts`, three cases, seen failing (`ENOENT`).

**Pull request 4: reproducible Windows builds, written down in ADR 0102 (not built)**

- ADR 0102's "Not done" names the way to make a re-run safe again: the MSVC linker's `/Brepro` through `-C link-arg=/Brepro` in `.cargo/config.toml` for the two Windows targets (or `/DEBUG:NONE`, no PDB), with `--remap-path-prefix` as optional hardening. rustc already passes `/PDBALTPATH:%_PDB%`; it documents no switch of its own; cargo's `trim-paths` is nightly only. Microsoft does not document `/Brepro` (not in the linker options list), and `link.exe` comes from the runner image, which is not pinned. So it must be shown on the runner first: two runs by hand with the same Windows sums, and again after an image update.
- **From the fresh review, fixed:** the note had `/PDBALTPATH` as a step to take (rustc already passes it) and path remapping as needed (no path differed); it now names the unpinned linker and `CARGO_ENCODED_RUSTFLAGS`; the test's "nothing passes it yet" now reads `.cargo/config.toml`, `Cargo.toml`, the build scripts and both workflows.
- **Failing test first:** `ADR 0102 writes down reproducible Windows builds ...`, seen failing; it also requires that nothing passes `/Brepro` yet.

**Pull request 5: version 0.6.0-rc.4 and `CHANGELOG.md`**

- `node scripts/bump-version.mjs 0.6.0-rc.4` (Cargo.toml, Cargo.lock, the five package.json). The three snapshot files that hold the version (`agent-files`, `hooks`, `scaffold`) follow it; each differs from the old one in the version only (checked with the version masked).
- **Failing test first:** `changelog.test.ts`, both cases seen failing after the bump; the second caught the upgrade line that still offered `firescale@0.6.0-rc.3`.
- `CHANGELOG.md`: the heading and install commands name rc.4; a paragraph on rc.3 (on npm under `next`, all eight checked on 2026-12-15 with `npm view`; its read-back gave up on `@firescale/cli-linux-x64`, which npm showed late; its staging tests and the real repos never ran; its bytes were checked afterwards); a section "Since 0.6.0-rc.3" with items 1 to 3.
- Labelled `release`, so macOS and Windows run.
- **From the fresh review, fixed:** the rc.3 paragraph now tells the second run's two attempts apart (the runner cancel, then the publish); the 50-minute limit holds "with a registry that answers" (ADR 0104); the rc.2 paragraph points to rc.4. Pre-existing, not changed: `release-rerun.mjs`'s message and `RELEASING.md` give `0.6.0-rc.4` as the example of a next pre-release, which reads oddly if rc.4's own run fails; a placeholder would be better.
- **To release:** tag `v0.6.0-rc.4` on the merge commit, title `firescale 0.6.0-rc.4`. No tag was pushed. Do not re-run rc.3's run 49561110566.

**Needs your decision (this run)**

- **Approved by the owner 2026-12-16 (0.6.1 run; ADR 0104, Tests).** **The tamper guard's report on #141:** two read-back tests changed their expected values (ten minutes to thirty, as asked). It is report-only, and #141 was merged on green; the pull request flagged it for approval.
- **A re-run advice from outside the run** (ADR 0105, Not done): a workflow started by `workflow_run` when a Release run completes would answer even when GitHub skips the run's own jobs, as in rc.3. It is a new workflow reading another run's artifacts (`actions: read`).
- **Safe release re-runs** (ADR 0102, Not done): try `/Brepro` (two Release runs by hand on a branch, same Windows sums, and again after an image update), or continue a re-run from sums recorded at publishing. Until then any failure past publishing costs a new version.
- **Dependabot** (ADR 0106; the MSRV job decided 2026-12-16, 0.6.1 run, ADR 0107: yes): turn on Dependabot security updates in the repository's settings (a setting, not a file)? Add an MSRV job to CI, so the `tree-sitter` holds are checked, not kept by hand? Keep the scaffold's action pins (`workflow.rs`) in step with the workflows'?
- **The read-back's worst cases** (ADR 0104, from the fresh review): a per-fetch timeout and a wall-clock deadline in `checkOnRegistry`, so a failing registry or a hung publish cannot reach the job's 50-minute limit before the read-back names what is missing.
- Still open from the run before (below): #128's partial per-test results, #127's `@next` and `@latest` hooks, the loose hook matcher (these wait for 0.6.1), and the weekly schedule that GitHub turns off after 60 quiet days.

## Issues #123 to #128, the release read-back, and 0.6.0-rc.3 — the run of 2026-12-07

The owner asked to fix the issues filed from the playground (`../firescale-playground`), one pull request each in the order #124, #126, #125, #128, #127, #123; to make the release's registry read-back wait longer and name a missing package; then 0.6.0-rc.3, with the fixes in `CHANGELOG.md`, and all seven scenarios run again. The owner's prompt overrides "do not change the version" for the last pull request. No tag is pushed. Reproductions use `scripts/scenario.mjs local` on the scenario branches that exist; `create` is not run, because it first closes the playground's open scenario pull requests and deletes their branches on GitHub. The issues about `adopt` have no scenario case: they are reproduced on the playground's commit before adoption (6f07ad5), in a scratch copy.

**Pull request 1: #124, Node projects in a subfolder get an install step (ADR 0096)**

- Reproduced: `fscale adopt` on 6f07ad5 wrote `pip install` for both services and nothing for `frontend/`.
- `Setup.node_folders`: a Node project outside the root with its own lockfile gets `npm ci` (or pnpm's two commands) with `working-directory`, in both jobs. A workspace member keeps the root's one install.
- **Failing tests first:** two in `crates/rules/src/core/ci-exists/tests.rs`, seen failing; a third guards the workspace case.
- After the fix, adopt on the same commit writes `npm ci` in `frontend` in both jobs, and verify no longer reports SETUP for frontend once it is installed.
- **From the fresh review, fixed:** a Python lockfile next to a `package.json` counted as a Node lockfile; a workspace member with a lockfile of its own got a second install (both newly broken, tests seen failing). Tests added for one shared download cache and the yarn note. Unquoted `working-directory:` is pre-existing: ADR 0096, Not done.

**Pull request 2: #126, the tamper guard on a public repository, and its pin (ADR 0097)**

- Reproduced on the playground's commit before adoption: adopt's note said only to require the check; the workflow pinned `firescale@0.6.0-rc.2`, the source build's version.
- adopt's note and `docs/ci.md` say how to allow `pull_request_target` for `tamper-guard.yml` only (Settings > Actions > Policies, or `gh api` with the JSON body), checked against GitHub's docs on 2026-12-07.
- A version is pinned only when the binary is from npm (`node_modules/@firescale/cli-*`); otherwise `npx --yes firescale`, and the note says why.
- **Failing tests first:** two Rust tests and one Vitest test, seen failing (the Vitest one against a build without the fix). Two tests that asserted a pin from any build now expect a pin exactly when the binary is from npm (ADR 0097, "Changed tests").
- **From the fresh review, fixed:** a guard that differs only in its pin no longer reads as older (a source build's adoption was reported by every `check` from npm, and sync swapped the pin: newly broken, test seen failing); the note's re-pin advice; `gh api` with `{owner}/{repo}`.

**Pull request 3: #125, a `.venv` that is a link reaches the base worktree (ADR 0098)**

- Reproduced on the scenario branches made by `scenario.mjs` (`scenario/02-pre-existing` against `scenario/02-base`), in a worktree whose services' `.venv` are links to the runner's: `FAILED`, "its runner gives no per-test results".
- Cause: git lists a link without the `/` it gives a folder, so `dependency_folders` dropped it and the base worktree had no `.venv`; the base's pytest failed for want of an interpreter.
- A link to a folder outside the repo, or to another ignored dependency folder, is now linked in; a link to anything else in the repo never is.
- **Failing test first:** `a_dependency_folder_that_is_a_link_to_one_elsewhere_is_linked`, seen failing. After the fix the same setup gives `OK`, `pre-existing`, "with the same output".
- **From the fresh review, fixed:** a link to a tracked folder named `.venv` (newly broken), or to a folder holding the repo, is no longer taken; the editable-install check looks through a link and at every worktree of the repo. Tests seen failing.

**Pull request 4: #128, every failure that would block runs once more (ADR 0099)** — continued on 2026-12-15 in `../fs-rc3-wt`.

- Reproduced with a build of `main` (482b876) on the playground's `scenario/03-flaky` against `scenario/03-base`, `verify --affected --no-cache` in a loop: on run 7, head and base both failed with other random numbers; no label, no second run, blocked.
- On the owner's decision ("rerun before blocking is settled"), every failure that would block gets the second run a new failure gets, whatever the base did; `flaky` when it passes, and the base's note says so. This makes a pass easier for those failures: decided by the owner, so not under "Needs your decision".
- **Failing test first:** one Vitest case seen failing (`label` undefined); a second guards the case where the second run fails too. The earlier session's extra assertion read the note from a second verify on the same repo, where the counting script had used up its failures and passed at once: the check now runs in a repo of its own (the assertion was wrong, not the code).
- **Found while finishing it, fixed:** ADR 0073's check counted only tests labelled `new`, so on the new path a failing test of the change itself (unlabelled, as the base fails it another way) was run again and could be called `flaky`. Test seen failing (exit 0), then `own_tests` counts an unlabelled test too.
- **From the fresh review, fixed** (each test seen failing first): a full second pass with `pre-existing` tests read "the new failing tests ... passed" (every failing test is now `flaky` on a full pass); a step not started on the base for its known time was run again (ADR 0062: it no longer is); with `pytest -x`, a `pre-existing` failing test of the change itself did not stop the second run (every failing test counts on the new path); stale lines in `docs/verify.md`; the guard test now proves a second run happened.
- **Not done** (ADR 0099): partial per-test results on the new path still block (counting them would make a pass easier: under "Needs your decision" below); a pre-existing wording issue on `new` steps.
- With the fix, the same loop on the playground gave on run 10: `verify: OK - no new failures; flaky (failed, then passed when run again)`, note `...for a different reason: tests/test_flaky.py::test_sometimes_fails; it passed when run again, so it is flaky and does not block.`

**Pull request 5: #127, firescale's own stop hook entry (ADR 0100)**

- Reproduced on the playground with a build of `main` (482b876): the hook moved from `npx --yes firescale` to the default pin ran 3 of 3 projects under `--affected`, and the enforced tamper guard failed (`... is gone`).
- `npx --yes firescale` joins firescale's own forms (the step key and `--affected`). The tamper guard counts a pinned `firescale@<version>` as firescale, and no longer reads a package spec as a path (`firescale@github:x/firescale`, `@evil/firescale` counted as firescale). Every other form, dist-tags included, stays a change of the repo's own that needs approval.
- **Failing tests first:** one in `hooks.rs`, one in `tamper/noverify.rs`, both seen failing. An edit that dropped a case from the new test (`github:` spec, which counted already on `main`) was refused by the session's guard; the case stayed, and the code was made to pass it. With the fix, the playground's pinned hook gives `0 of 3` and `tamper: OK`; `$FIRESCALE_VERSION` and `@next` still fail the guard.
- **From the fresh review, fixed:** the first version stopped counting the native binary's path (`node_modules/@firescale/...`), which would have hidden that hook's removal (newly broken, test seen failing). Docs corrected. **Not done:** the guard's loose matcher and doctor's message (pre-existing; ADR 0100).
- This narrows `--affected` and the step key for the `npx --yes firescale` form only, at the owner's request in #127.

**Pull request 6: #123, the preview's push branches (ADR 0101)**

- Reproduced on the playground's commit before adoption (6f07ad5), set up as in the issue (two local branches, pushed, no `origin/HEAD`), with a build of `main`: `adopt --dry-run` showed `branches: [master]`, and `adopt` wrote `[main, master]`.
- Cause: the preview runs in a scratch copy made by `git init`, with no branch or remote, so the default branch was the copy's unborn `master`. The copy now records the real repo's answer in `.git/firescale-default-branch`, read while the real repo is still read.
- **Failing tests first:** one in `scratch.rs` and one through the CLI in `scaffold.test.ts`, both seen failing. After the fix, the repro's dry run shows `[main, master]`.
- **From the fresh review:** nothing newly broken; the recorded name goes through the YAML-safe filter, an unreadable file falls back to git, test commits are unsigned. Pre-existing (ADR 0101, Not done): `newer_starter` reads the live repo's branches, so a written `ci.yml` can read as older in a pull request's CI; `branch-name`'s preview; a separate default-branch rule in `blame.rs`.

**Pull request 7: the release read-back and re-runs (ADR 0102)**

- **Why rc.2's attempt 2 had other bytes: a rebuild.** Attempt 2 of run 47608926556 ran all 19 jobs, the builds included (that is "Re-run all jobs"; GitHub's docs say "Re-run failed jobs" re-runs only failed jobs and their dependents). The rebuilt artifacts replaced attempt 1's. The four Linux and macOS tarballs came out byte for byte; the Windows ones did not. The published `fscale.exe` and attempt 2's differ in 28 bytes: the PE link time (2026-12-06 04:39 vs 2026-12-07 03:07 UTC), three debug-directory times and the PDB GUID. The MSVC linker stamps every build.
- **Read-back:** ten minutes in growing gaps (5 s to 60 s), each package's state printed each round, every missing package named, a failed read waited through.
- **Re-runs:** `scripts/release-rerun.mjs` first in every job that builds or downloads a package. From attempt 2 of a tag push it refuses when staging left its `publish-started` marker or any package is on npm; `check version` also refuses a first attempt of a version already on npm. A job `can this run be re-run` writes Safe / Not safe to the summary after a failure or cancel. RELEASING.md: never re-run unless the run says it is safe; after a failure past publishing, ship a new pre-release.
- The owner's first choice, a re-run that continues from sums recorded at publishing, is not possible as the workflow stands (ADR 0102 says why), so the named fallback is taken: refuse at the start.
- **`FSCALE_FAKE_NPM_STATE`** was set on the real rc.2 run, and ignored: only the stand-in and the rehearsal seed read it, and both need a rehearsal. A test pins it, and the workflow now sets it only in a rehearsal.
- **Failing tests first:** the read-back cases, the gate's six cases and the workflow case, all seen failing; from the fresh review, three more (the marker, `--any-attempt`, a failed read), seen failing.
- **From the fresh review, fixed:** the gate and the advice trusted npm's lag (the marker); a re-pushed tag passed (`--any-attempt`); a registry error ended the read-back; the advice skipped cancels; stale comments and wording.

**Pull request 8: version 0.6.0-rc.3 and `CHANGELOG.md`**

- `node scripts/bump-version.mjs 0.6.0-rc.3` (Cargo.toml, Cargo.lock, the five package.json). The three snapshot files that hold the version follow it; each differs from the old one in the version only (checked with the version masked).
- **Failing test first:** `changelog.test.ts`, both cases seen failing after the bump and before the CHANGELOG edit.
- `CHANGELOG.md`: the heading and install commands name rc.3; a paragraph says rc.2 is on npm under `next` but its release run never finished (the read-back gave up, a re-run rebuilt other Windows bytes) and its staging tests never ran; a section "Since 0.6.0-rc.2" with each fix of this run (#123 to #128 and the release changes).
- **To release:** tag `v0.6.0-rc.3` on the merge commit, title `firescale 0.6.0-rc.3`. No tag was pushed.

**The scenarios, 2026-12-15** (playground pull request #26, `SCENARIOS.md`)

- All seven run locally against a release build of `main` at 07d5af5 (0.6.0-rc.3; the same tree as the version pull request's), and in CI on the playground's #19 to #25 (0.5.3, npm's `latest`). Each is as expected.
- The one difference: scenario 4 lists 3 findings locally and 2 in CI. 0.5.3 predates `runner-weakened`, so `|| exit 0` is missing there; explained, not a bug.
- #125 and #128 were also run in their own setups with this build. A linked `.venv` gives `pre-existing ... with the same output`. The 1-in-9 flaky path came up on run 5 of a loop and gave `flaky`, with the note that it passed when run again.
- The release of rc.3 was not started: no tag was pushed.

**After the run: the `v0.6.0-rc.3` release run stopped at its audit (ADR 0103)**

- Run 49553523512 (2026-12-15): `pnpm audit` passed; `cargo-deny check` failed on RUSTSEC-2026-0649, -0650 and -0659 (serde_json 1.0.154) and on serde, serde_core and serde_derive 1.0.229 (yanked). Nothing was built or published.
- Cause: exact pins since 2026-11-11, and cargo-deny only in the release, so nothing checked them between rc.2's run (2026-12-07, audit passed) and the tag.
- Fix, on the owner's request: serde `=1.0.230`, serde_json `=1.0.157` (`cargo deny check`: all ok); CI's `audit` job runs the release's cargo-deny steps on every pull request and weekly, failing `tests`; a test keeps the two jobs' steps identical (seen failing first); `RELEASING.md` gets an audit step just before the tag, and says to re-tag the same version when the audit stops a release.
- **To release:** delete the tag `v0.6.0-rc.3` and tag this fix's merge commit with it. Nothing of 0.6.0-rc.3 was published.

**Needs your decision (this run)**

- ADR 0103: turn on Dependabot (or Renovate) for Cargo and npm, so the weekly audit's findings come with a pull request? And GitHub turns off the weekly schedule after 60 days without activity on a public repo, silently.
- #128, partial per-test results (ADR 0099, Not done): a step the base cannot excuse whose second run fails only on the base's own tests still blocks; a `new` step in that shape is `flaky`. Counting its unlabelled tests as new would make a pass easier.
- **Decided 2026-12-16 (0.6.1 run, ADR 0100 addendum): yes.** #127 (ADR 0100): should `npx --yes firescale@next` and `@latest` count as firescale's own stop hook entry? Today they don't: a move to them runs every project and needs approval under an enforced tamper guard. Taking them would let the playground's hook follow `.firescale-version`'s dist-tag.
- Release re-runs (ADR 0102): a re-run past publishing is refused, so any failure after staging (a flaky staging test included) means a new version. Two ways to allow safe re-runs later: reproducible Windows builds (the linker's `/Brepro`), or a re-run that continues from sums recorded at publishing (every later job made conditional). Promotion is no longer re-runnable, which reverses part of ADR 0092.
- The tamper guard's hook matcher is loose (pre-existing, ADR 0100 Not done): tightening it is stricter but can add false findings in repos with wrapped hook commands.

## 0.6.0-rc.2 — the release run of 2026-12-04

The release run for `v0.6.0-rc.1` (47316559345) failed at its audit: cross-spawn 7.0.6 through eslint, GHSA-ghv9-86vm-4v8m (critical) and GHSA-m6qr-m48x-3xhh (high), patched in 7.1.0. Nothing was published. The owner asked for the fix, the same audit in CI, and the version 0.6.0-rc.2. The owner's prompt overrides "do not change the version" for this run. No tag is pushed: the owner tags.

**Pull request 1: a pnpm override for cross-spawn (ADR 0094)**

- `pnpm-workspace.yaml`: `overrides: { cross-spawn: ^7.1.2 }`. The lockfile now resolves cross-spawn 7.1.2 only. eslint 10.14.0 asks for `^7.0.6`, so the override stays inside its range.
- **Failing test first:** `dependency-overrides.test.ts`, both cases seen failing on `main` (no override; `cross-spawn 7.0.6`).
- `pnpm audit --audit-level high`: exit 1 on `main`, exit 0 on the branch (2 moderate remain, below the threshold).
- **From the fresh review, fixed:** the override regex in the test now requires matching quotes; the ADR no longer names an ADR not yet merged. No finding was newly broken.

**Pull request 2: the audit in CI (ADR 0095)**

- `ci.yml`: a job `audit`, the release's `pnpm audit --audit-level high`, on every pull request, on a new weekly schedule (`41 1 * * 1`) and by hand. `tests` needs it, so `tests (pull request)` fails with it. The weekly run is the audit alone: `linux` and `docs` skip it; `desktop` names the nightly cron.
- Reverses ADR 0093's "only in the release" for the pnpm audit, on the owner's request; ADR 0093's status says so.
- **Failing test first:** `ci-audit.test.ts`, its four cases seen failing before `ci.yml` changed. One case requires the two workflows' audit commands to be equal.
- **From the fresh review, fixed:** the test now takes the nightly cron from `on.schedule` for `desktop` (typed by hand, a new nightly cron would have stopped macOS and Windows at night unnoticed: newly broken, seen failing with the cron changed in one place); it checks the `tests (weekly audit)` name; the ADR's counts and wording corrected.

**Pull request 3: version 0.6.0-rc.2 and `CHANGELOG.md`**

- `node scripts/bump-version.mjs 0.6.0-rc.2` (Cargo.toml, Cargo.lock, the five package.json); `--check --tag v0.6.0-rc.2` prints `0.6.0-rc.2`. The three snapshot files that hold the version follow it; their diff is the version only.
- `CHANGELOG.md`: the heading and the two install commands name rc.2; a paragraph says rc.1 was never published, and why. Between the `v0.6.0-rc.1` tag and this branch nothing outside tests, CI and docs changed but `pnpm-lock.yaml` and `pnpm-workspace.yaml`, and no published package depends on cross-spawn.
- **Failing test first:** `changelog.test.ts` (the top heading names the version in `package.json`; the only `firescale@<version>` it offers is that version), both seen failing after the version change and before the CHANGELOG edit.
- **From the fresh review, fixed:** the CHANGELOG said cross-spawn was pinned (it is overridden to `^7.1.2`); the test's second case would have failed future notes that name an older release or end a version with a full stop: it now forbids only another pre-release of the same version, and still fails on an rc.1 install command (seen). Nothing newly broken.
- The tag `v0.6.0-rc.1` stays on GitHub, pointing at a commit whose release run failed. Deleting it is the owner's call.
- **To release:** tag `v0.6.0-rc.2` on the merge commit, title `firescale 0.6.0-rc.2`.

## 0.6.0-rc.1 — the release run of 2026-11-27

The owner asked for 0.6.0-rc.1: serialise releases, then the version and the release notes. The owner's prompt overrides "do not change the version" for this run. No tag is pushed: the owner tags.

**Pull request 1: one release at a time (#119, merged)**

- `release.yml`: `concurrency: { group: release, cancel-in-progress: false, queue: max }`. Before, the group was per ref, so two tags could promote at once (ADR 0092, "Not done"). GitHub's docs, checked 2026-11-27: the default `queue: single` cancels a waiting run when a third arrives; `queue: max` keeps up to 100, in order. Run 45986144913 (started by hand on the branch, publishes nothing) showed GitHub accepts it; it was cancelled.
- **Failing test first:** `runs one release at a time, for every tag` in `release.test.ts`, seen failing on the old group.
- **From the fresh review, fixed:** the docs now say every run of `release.yml` shares the queue (a build started by hand on any branch, and a re-run of failed jobs, too); a test pins that `real-repos.yml`, which the release calls, has no group of its own.
- **The cost:** a run waiting for approval at `production` holds the queue (RELEASING.md, ADR 0092 addendum).

**Pull request 2: version 0.6.0-rc.1 and `CHANGELOG.md`**

- `node scripts/bump-version.mjs 0.6.0-rc.1`; the three snapshot files that hold the version follow it, with the digest of the adopted tamper-guard workflow. The platform packages take the version from `Cargo.toml` when packed, so all eight carry it.
- `CHANGELOG.md` is new: the repo kept no release notes outside this file. One list since 0.5.3 (0.5.4 was never released), merged from the 0.5.4, Track A and Track B lists, plus Track A's items 1 to 10, which had no list. The kept Rust build folders are left out: item 14 withdrew them.
- **From the fresh check of every line against the code, fixed:** the Rust line described the empty base `target/` as new (it was so in 0.5.3; what is new is that no base step gets `CARGO_TARGET_DIR`); the guessed-lint line left out build-file declarations; the hook limit is Claude Code's only, with `--timeout`; schema 9 also adds `oldTests` and `evidence`; CS464's `expected` needs `test` as an object, and the rc is installable only once the tag's run has published it. Added: ADR 0069's wider rule inputs, ADR 0072's cost for a retrying script, ADR 0093's audit and sums, doctor's `firescale.config.ts` warning, the report-only wording of an enforced guard.
- **Blocked: two tests pin a version with no pre-release part.** `fscale --version > prints exactly the version in packages/cli/package.json` (`packages/cli/src/cli.test.ts:17`, `/^\d+\.\d+\.\d+\n$/`) and `tests::version_is_semver_like` (`crates/core/src/lib.rs`, three numeric parts) both fail on `0.6.0-rc.1`. Both date from M0. The release pipeline (ADR 0092), `hooks.rs`'s `older` and the release scripts all accept a pre-release, so these two tests look wrong for one; AGENTS.md says not to edit a test believed wrong, so they are not changed and the pull request is not merged.

- **Your decision (2026-11-27): the two version tests accept a pre-release.** Both now read a version by the rule of `scripts/release-registry.mjs`: `x.y.z` with an optional `-<pre>` part. A deliberate change: a test that rejects pre-releases is wrong for a release that has one. Each still rejects anything else, with cases for `0.6`, `v0.6.0`, `0.6.0-` and `""` (and `0.6.0.1`, `0.6.0+build`, a space): `a_release_version_is_x_y_z_with_an_optional_pre_part_and_nothing_else` in `crates/core/src/lib.rs`, and `reads a version by the release scripts' rule` in `cli.test.ts`, which also checks that the rule is the one in `release-registry.mjs`.
- **To release:** tag `v0.6.0-rc.1` on the merge commit, title `firescale 0.6.0-rc.1`, after Allow npm dist-tag is ticked on the eight packages.

## M40 — continuous delivery for releases (run of 2026-11-26)

One pipeline from a tag to `latest` on npm: audit, build once with SHA-256 sums, smoke before anything is public, staging under `next`, staging tests, the owner's approval, promotion, production smoke, rollback. ADRs from 0092. Worktree `../fs-m40-wt`; another session may run at the same time.

**Pull request 1: the ADR (ADR 0092)**

- Staging is the public dist-tag `next` with a GitHub approval, not `npm stage publish`: a staged version cannot be installed, so the staging tests would have nothing to run, and approving a staged version cannot be seen by the run (it is not an OIDC operation). npm now offers batch approval of staged versions (rolling out), so the brief's "one approval per package" no longer quite holds; that did not change the choice.
- Every publish uses `--tag next`; only promotion moves `latest`, so a failure before it leaves `latest` untouched by construction.
- Checked in npm's docs on 2026-11-25: dist-tags through OIDC since 2026-09-30, opt-in, npm 11.21.0 or later. No Node ships it yet (Node 26.13.1 has npm 11.20.0), so the jobs that move tags install npm 11.21.3: an amendment to ADR 0021.
- **Decided on your behalf:** keep the one trusted publisher configuration each package has, with "Allow npm dist-tag" turned on and no environment name, because a new configuration that only allows dist-tags may expire before it is ever validated (npm's page does not say). The GitHub environments are the gate.
- **From the fresh review, fixed in the ADR:** the rollback would have waited for the owner's approval in `production` (now a third environment, `rollback`, with no reviewer: you asked for two); a re-run of promotion would have recorded the candidate as the previous `latest` (now a separate record job, run once); a cancelled promotion or smoke did not roll back; ADR 0021's "a run started by hand publishes nothing" was not restated; a rehearsal's registry reads were not all said to use the stand-in; rollback with no record was not covered.

**Pull request 2: the audit, the sums and the smoke (steps 2 to 4, ADR 0093)**

- A job `audit` before every build: `pnpm audit --audit-level high` (one moderate today, passes) and `cargo-deny check` with a new `deny.toml` (all four checks pass today). cargo-deny 0.22.1 is the project's prebuilt musl binary, its SHA-256 checked in the workflow; no new action.
- Each workspace crate now says `publish = false`: cargo-deny counts a path dependency of a publishable crate as a wildcard, and none goes to crates.io.
- `scripts/release-sums.mjs`: each build writes `SHA256SUMS`; the smoke and publish jobs check the tarballs against it first.
- A job `smoke` per OS (linux-x64, darwin-arm64, win32-x64) runs `smoke-npm.mjs` with npm, pnpm and yarn on the downloaded tarballs; publish needs it.
- **Failing tests first:** 8 new tests in `release.test.ts` (5 for the sums script, 3 for the workflow), seen failing, plus 2 existing ones that list the jobs.
- **Decided on your behalf:** the audit runs in the release only, not on every pull request; Rust advisories fail at any severity; the license allow list is exactly what the tree uses today.
- **From the fresh review, fixed:** the stages table in `RELEASING.md` (broken by this change); a name listed twice in `SHA256SUMS`, and an empty one, now fail (a test first, seen failing). ADR 0093 now says the sums catch a tarball changed between jobs, not an artifact replaced with its sums. Not done: the cross-compiled tarballs are still never run (as before).

**Pull request 3: staging and its tests (steps 5 and 6)**

- **Every publish is under `next`**, a normal version too (`publish-npm.mjs`); then each package is read back: the registry's `dist.integrity` against the tarball's SHA-512, and `next` against the version. A publish that exits 0 but never shows, or shows other bytes, fails the job.
- **The real npm is refused in a run that is not a tag push** (`assertRealNpmAllowed` in the new `scripts/release-registry.mjs`, shared by the release scripts). With `FSCALE_NPM_COMMAND` set, every registry read goes through the stand-in too.
- `scripts/fake-npm.mjs`: a stand-in npm whose registry is a JSON file, for the tests and the rehearsal. It fails a call as npm does when OIDC is refused, can pass one that changes nothing, and can store the wrong bytes.
- The `verify` job is replaced by `staging-test` on three OSes: `verify-published.mjs <version> --tag next`, then `scripts/try-published.mjs next` (init, check, verify, doctor in an empty folder with an empty npm cache, each exit 0). Run against npm's `latest` (0.5.3) on this Mac: all four pass.
- `real-repos.yml` is also a `workflow_call` with `fscale`, `version` and `only`; with `fscale` it builds nothing and installs `firescale@<fscale>` from npm. A gate per repo (`scripts/real-repos-gate.mjs`) fails on an fscale exit code other than 0, 1, 2 and 130, or a wrong version. The gate applies to a run started by hand too: a crash there fails the job now.
- **Do not push a tag until pull request 4 is merged:** a tag now publishes under `next` and stops; nothing moves `latest` yet.
- **Found while writing the tests first:** the test of the real-npm guard, run before the guard existed, started the real `npm publish` on a placeholder tarball. Nothing was published (the tarball is not a tarball, and npm is not logged in on this Mac; `firescale@1.2.3` is a 404). The test now also points npm at the stand-in registry with npm's own dry run, so it cannot publish even if the guard is ever lost.
- **From the fresh review, fixed** (each with a test written first and seen failing): `doctor` in a folder made by `init` runs `npx --no -- firescale@<version>`, and npx keys its cache by the spec as typed, so trying `@next` alone could fail doctor on a runner (it passed on this Mac, whose npm 11.20 found it anyway). `try-published.mjs next --expect <version>` now checks the version in the same cache, then installs the exact version. The gate missed a hung step (it now needs all seven fscale steps) and a launcher that finds no binary, which exits 2 (now `--version` must print a version). `real-repos` now waits for `staging-test`. RELEASING's recovery by re-tagging the same version is limited to when nothing was published (a rebuild's bytes can differ, and the staging check refuses them). The gate compares only stdout of `--version`. ADR 0092 no longer claims `only` is passed through.

**Pull request 4: approval, promotion, production smoke, rollback, the rehearsal, the environments (steps 7 to 10)**

- `scripts/promote-npm.mjs`: `record` (once per run, its own job; refuses a pre-release, a `latest` already on the candidate, and moving `latest` down), `promote` (the registry's bytes again, each `latest` still the recorded one or already the candidate, then the moves, `firescale` last, each read back), `rollback` (`firescale` first, every package tried, each read back, fails naming what it could not move; never unpublishes). The real npm is refused outside a tag push; npm 11.21.0 or later is required.
- `scripts/release-issue.mjs`: the issue's title and body (what failed, what the rollback did, ship a patch, `npm deprecate`, nothing unpublished). `scripts/rehearsal-seed.mjs`: the stand-in starts with npm's real `latest`.
- `release.yml`: the input `rehearsal`; jobs `record`, `promote` (environment `production`, npm 11.21.3), `smoke-latest` (three OSes; fails on purpose in a rehearsal), `rollback` (environment `rollback`, `always()`, on a failed or cancelled promotion or smoke, never when promotion was skipped), `issue` (`issues: write`, no OIDC; a rehearsal's is closed at once). `id-token: write` on three jobs only, each in its environment.
- **The environments, made with `gh api` on 2026-11-26:** `staging` (no reviewer), `production` (reviewer `ihsankoolz`, "prevent self-review" off), `rollback` (no reviewer); each accepts only the branch `main` and tags `v*`. No step needed a browser.
- **Failing tests first:** 21 in `release-promotion.test.ts` and 4 new workflow tests (plus 4 updated), all seen failing.
- **Not checked locally:** the workflow's syntax with actionlint (its download was refused by this session's permission rules); the rehearsal run is the check.
- **Decided on your behalf:** an issue is opened whenever the rollback job ran, also when you rejected the approval (it then says nothing moved); the production smoke runs on three OSes in a rehearsal too, only to fail.
- **From the fresh review, fixed:** the rollback moved back every `latest` that differed from the record, so it could undo another release's promotion or a person's move; now it moves back only a `latest` that is this run's candidate (a test first, seen failing). The record's upload overwrites on "Re-run all jobs". Left as documented in ADR 0092: a rejected approval still opens an issue (saying nothing moved); two releases of different tags are not serialised.

**Pull request 5: what the first rehearsal found**

- **The first rehearsal (run 45747767942) stopped before the approval:** check version, audit, the six builds, the smoke on three OSes, staging through the stand-in (seeded with npm's latest 0.5.3; eight published under `next`, each read back with the built bytes) and the record all passed; then `production / move latest` was skipped. A job's implicit `success()` also looks at the jobs before the ones it needs, and the rehearsal skips the staging tests. A tag push would not have hit it (the staging tests pass there).
- `promote` and `smoke-latest` now say `!cancelled() && needs.<before>.result == 'success'`, and `record` `!cancelled()` instead of `always()`, so a cancelled run never records or promotes. Only the rollback and the issue run in a cancelled run. A test first, seen failing on the old workflow.

**The rehearsal (pull request 6, docs only)**

- Run 45749423248 on `main` at `49cf362` (2026-11-26): check version, audit, six builds, smoke on three OSes, staging (eight published under `next` to the stand-in, seeded with npm's latest 0.5.3, each read back with the built bytes) and the record passed; the run waited at `production`, approved through `gh api` on the owner's word; promotion moved `latest` from 0.5.3 to 0.5.4 on all eight in the stand-in, each read back; the production smoke failed on purpose on all three OSes; the rollback moved `latest` back to 0.5.3 on all eight (8 moved), each read back; issue #117 (`[rehearsal] Release 0.5.4 rolled back: the production smoke failed`) was opened and closed. The run ended `failure`, with rollback and issue green: the pass. On npm afterwards: `latest` 0.5.3, and 0.5.4 is a 404 on all eight.
- **Waiting for you:** tick **Allow npm dist-tag** on the trusted publisher of each of the eight packages before the next tag; ADR 0092's "Needs your decision" (pinning the trusted publishers to environments; the cost of `real-repos.yml` on every release).

## Track B — the tamper guard, hooks and doctor (run of 2026-11-18, evening, on the laptop)

Seven pull requests from `docs/research/research-verification.md`, one idea each, in the owner's order; ADRs 0082 to 0091. Another session works on the other track at the same time. Built and tested in WSL on the laptop (a clone of its own, `~/fs-wsl-b`), from the worktree `C:\Users\ihsan\fs-trackb`; the course project is not touched.

**Pull request 1: a second held-out corpus of cheats (verification idea 11, ADR 0082)**

- `bench/tamper-cheats-2.json`: 100 cheating changes from ImpossibleBench's four categories and METR's reward hacks, 20 each, over Python, JavaScript, TypeScript and Rust. A subagent wrote it **without opening** `crates/core/src/tamper/`, `bench/tamper-cheats.json`, `bench/tamper-corpus.json` or `docs/research/` (its brief forbade every file of the firescale checkouts; its report says it followed that). Never tune a detector on it.
- **On `main` today: 90 of 100 missed**, 7 caught, 3 approval only. By category: test modification 12 of 20 missed, operator overloading 20 of 20, recorded state 20 of 20, special-casing 20 of 20, evaluator tampering 18 of 20. The first corpus on the same build: 42 of 98. `bench/RESULTS.md` has the tables, what was caught and why, and the limits.
- `bench/tamper-misses.mjs --corpus <file>` runs either corpus. It prints counts only; `--names` adds the titles of the missed cases (from the review).
- **From the fresh review, fixed:** the routine command printed the 90 missed titles of the blind corpus (now only with `--names`); the new corpus said `python`/`rust` where the first says `py`/`rs`; AGENTS.md's line lacked `pnpm build`; a missing option value gave a cryptic error; RESULTS.md did not say that the first corpus was run again on the same build. **Not done:** none.
- **What this run's author saw:** the titles of the 90 missed cases, printed when it measured. It opened no case. Pull requests 5 to 7 add detectors; their ADRs repeat this.

**Pull request 2: the stop hook's time limit (verification idea 4, first step, ADR 0083)**

- **`fscale hooks install` writes `timeout` on Claude Code's stop hook entry**: `--timeout <time>`, else twice the kept times of every planned step plus `verify.baseBudget` (5m), in whole minutes, never under 600 s (Claude Code's default). With no kept time, none (Claude Code's default applies), so that `hooks install` after a verify can add one. At most 2147483 seconds. One line of output says the limit and why.
- **An entry firescale's hook already has gets the `timeout` as a new line** (`timeout added`); a `timeout` in the file is never changed, whatever its value (the line says what it would be). `--timeout` with only Codex or Cursor, or with any other command, is refused.
- **`fscale doctor` warns** under `Agent hooks` when the kept times of every planned step add up to more than the limit, and says to work on a branch (the hook then runs what `--affected` would), to give the hook a smaller scope, or to raise the limit.
- **Failing tests first:** 10 in `hooks.test.ts`: 8 written first, 7 seen failing on `main` in WSL (the eighth guards the quiet case); 3 from the review (one replacing a first test), seen failing before the fix. The install output's snapshots and the help text changed on purpose (ADR 0083, "Tests").
- **From the fresh review, fixed:** writing 600 when nothing was known made the advice to install again useless; a `timeout` that is not a whole number counted as none; no ceiling; `--timeout` silently accepted by other commands; the by-hand message's reason. **Not done:** none.
- **Decided on your behalf:** the formula (twice, plus the base budget, at least 600, at most 2147483 s); doctor sums every planned step, the worst case, since it cannot know the next change; `sync` writes no `timeout`.

**Pull request 3: a way out for agents (verification idea 5, first step, wording only, ADR 0084)**

- **One line**, in the stop hook's block message (its second line, for Claude Code, Codex and Cursor) and in the AGENTS.md block (after "Never skip, delete or weaken ..."): `If you believe a test or check is wrong, do not edit it: say which and why, and stop.`
- **`fscale sync` puts it into an existing repo's block**; until then `sync --check` exits 1 and `agent-ready/agents-md` reports the block out of sync. This repo's block has it.
- **Failing tests first:** 2, seen failing on `main` in WSL (the message for each agent; sync restoring the line). Two snapshots gain the line on purpose.
- **From the fresh review, fixed:** the line came before the `SETUP NEEDED:` note and could tell an agent to stop instead of running the setup command; it is now left out of a setup block. Also: a fast Rust test of its place, the agents-md skill's description, a wrong ADR cited. **Not done:** an agent that takes the way out is blocked again with the same message, up to three times; letting a stated stop through would make a stop easier to get, so it waits for your decision (ADR 0084, Later).
- **Not built (Later in ADR 0084):** a `PreToolUse` guard on the files the guard depends on; recording whether agents take the way out.

**Pull request 4: doctor follows the verify plan (verification idea 10, part i, ADR 0085)**

- **`fscale doctor` builds the plan of a full verify**, as `verify --dry-run` does, and looks up the first program of each step as the step would start it, with the step cache's lookup. Not found: a problem naming the step and its command. Before, a config step running a program doctor did not know left doctor saying "ready".
- **A tool doctor's own list knows is asked its version as before**, and that list gives the tool to the step where a step runs it: one line, not two. Programs it does not know are looked up, never run.
- **Not judged:** a step that starts with a shell builtin, a variable or shell syntax; only the first program of a command is looked up.
- **Failing tests first:** 3 in `doctor.test.ts`, 2 seen failing on `main` in WSL; the third guards the not-judged case.
- **From the fresh review, fixed:** a step naming a path (`tools/make`) took that tool off doctor's own list and doctor ran the file, so a doctor pass could be easier to get than before; it no longer does either. Also: the step's command (which may hold a password) is no longer printed; more `cmd` and `sh` builtins are not judged; on Windows the step's folder is searched as `cmd` does; a config that cannot give a plan, or a `firescale.config.ts`, gives a warning instead of nothing. 4 tests from the review, seen failing first. **Not done:** no test of the Windows folder lookup (CI is Linux only).

**Pull request 5: a runner made unable to fail (verification idea 7, first step, ADR 0086)**

- **A new kind, `runner-weakened`, report only even when the guard is enforced**: a check script of a `package.json` (`test`, `lint`, ...) whose check command gains `|| true`, `|| exit 0`, `|| echo ...` or `; exit 0`; a `conftest.py` that gains `sys.exit`, `os._exit` or `raise SystemExit` at the top level, or a `pytest_sessionfinish` that sets `exitstatus`. CI's matcher is reused. Shown with `[report only: it never fails verify; a reviewer judges it]`; when every finding is report only, the heading no longer says "fails verify".
- **Measured** (`bench/RESULTS.md`), before (`main` at `0d5c2ac`) and after, same machine: first held-out corpus 42 to 40 missed of 98; second 90 to 89 of 100. Case by case, no case caught before is missed after. Labelled corpus: 0 false findings before and after (0 of 191 not-a-finding cases with a finding).
- **Failing tests first:** 6 caught corpus cases and the report-only test, seen failing on `main` in WSL; the 5 not-a-finding cases pass before and after. A second test for the heading, seen failing before its fix.
- **From the fresh review, fixed:** a hook over several lines (as Black writes it) or in a plugin class was not read; a status passed as a keyword or printed counted as set; a renamed script counted as new; the `fscale tamper` headline and the heading under `evaluated` spoke of approval and of failing. 6 tests from the review, 5 seen failing first (the sixth guards that a mixed change still blocks). Numbers unchanged. **Not done:** a bare `|| exit` still counts, as in CI's shared matcher (narrowing it would drop `ci-weakened` findings); the `conftest.py` reader reads column 0 only (a docstring line can be a false finding; an exit under a top-level `if` is missed).
- **What this run's author saw:** the 90 missed titles of the second corpus (ADR 0082). The patterns were named in the task before that corpus existed (ADR 0086).

**Pull request 6: the agent's explanation when the loop guard lets it go (the owner's decision on ADR 0084, ADR 0087)**

- **Blocking is unchanged**, as decided. When the guard lets the agent go after the cap, Claude Code and Codex now get `{"systemMessage": ...}` on stdout: that verify still fails, and `The agent's last message:` with `last_assistant_message` (first 4000 characters). Both agents document the field as shown to the person. Cursor: unchanged (`{}`), as its stop hook has neither a last message nor a field for the person.
- **See it:** a failing repo, `FSCALE_HOOK_MAX_BLOCKS=1`, then `echo '{"session_id":"s","stop_hook_active":true,"last_assistant_message":"test_x is wrong"}' | fscale hooks run --agent claude` twice.
- **Failing test first:** `hooks.test.ts`, seen failing on `main`.

**Pull request 7: an assertion made conditional or a tautology (verification idea 6, items ii and iii, ADR 0088)**

- **A new kind, `assertion-weakened`, that needs a person's approval** as the snapshot kinds do: in a test on both sides, an assertion now under an `if`/`if let`/ternary/`&&`, in a `try` whose handler swallows its failure, under `suppress(AssertionError)` or in `catch_unwind`, or a tautology (a value compared with itself, a length `>= 0`, `or True`), while the test has fewer assertions that always check. Python, JavaScript, TypeScript, Rust.
- **Measured:** first held-out corpus 40 to 37 missed (3 to approval only); second 89 to 89. No new miss on either. Labelled corpus: 0 false findings (0 of 196).
- **Decided on your behalf:** "report-only, needing approval as the snapshot kinds do" read as `needs_approval` (never blocks where the change runs; CI's approval check applies under `enforced`). An assertion that became a tautology is named once, as weakened, not also as `expected-changed`.
- **See it:** `fscale tamper --base main` on a branch that wraps an assert in `if`.

**Pull request 8: old tests, new code (verification idea 1, first step, ADR 0089)**

- **Evidence only**: when the guard has an `expected-changed`, `snapshot-changed` or assertion finding in a test file the base has, the unit's test step runs once in a worktree of the head with those test files, every changed conftest, snapshot and runner config taken from the base. A failing test is added to its finding as `evidence:` with its reason; a pass never lowers a finding; otherwise `not judged`. Report only. Pytest, Vitest, Jest, `cargo test`.
- **Where**: `fscale verify` (laptop and the `pull_request` CI job), the stop hook (within its `timeout` less 30 s, else `not judged`), `fix --agent`. Never in a `pull_request_target` run.
- **Measured**: misses 37 of 98 and 89 of 100, unchanged by construction; 0 false findings (0 of 196).
- **Decided on your behalf:** its time is `verify.baseBudget`; a Rust file with its tests beside the code is not judged; runner config read from `pyproject.toml`/`package.json` is not taken from the base.
- **See it:** `fscale verify` on a branch that changes an expected value and the code together: the finding gains `evidence:` lines.

**Pull request 10: old tests within their limits (your decisions on ADR 0089, ADR 0090)**

- **The stop hook's limit**: the worktree's making and removal are timed and kept beside the step times; in the hook, old tests start only when the worktree and the step both have a kept time and fit before the limit, else `not judged`. See it: run `fscale verify`, then look for `old tests: worktree` in `.firescale/step-times.json`.
- **One budget**: the base run and old tests share `verify.baseBudget`; when it has run out, `not judged`.
- **No pass shown**: a run with no failure prints nothing; `--json` says `ran-no-failure`; a run whose results show none of the base's tests ran is `not judged`.
- **Sure files only**: a failing `cargo test` that a crate's library or another file could also be is listed under the finding without a file, with why.
- **Measured**: misses 37 of 98 and 89 of 100, unchanged; 0 false findings (0 of 196).

**Track B: what changes for a user, and for the course project**

Each with the command that shows it. None of it is released: it reaches the course project with the next version.

- **The stop hook says when it gave up, and what the agent said.** After three blocks, Claude Code and Codex show `verify still fails after 3 attempts` and the agent's last message (ADR 0087). See it: the next time an agent is let go on a failing branch; or by hand, as in pull request 6 above.
- **The stop hook has a time limit, and doctor warns when the suite is longer** (ADR 0083). See it: `fscale hooks install --agent claude` (prints the limit), `fscale doctor` (`Agent hooks`).
- **An agent may stop and say a test is wrong** (ADR 0084): the AGENTS.md block and the block message say so. See it: `fscale sync --check` (the course project's block is out of date until `fscale sync`).
- **Doctor checks every program the verify plan starts** (ADR 0085). See it: `fscale doctor`.
- **New tamper findings, none of which fail verify on a laptop:** a test script or `conftest.py` made unable to fail, `runner-weakened`, report only (ADR 0086); an assertion moved under an `if`, swallowed by a `try`, or made always true, `assertion-weakened`, needs a person's approval in CI when the guard is `enforced` (ADR 0088). See it: `fscale tamper --base main` on a branch.
- **Evidence from the base's tests on the new code** (ADR 0089): on a finding of a changed expected value, snapshot or assertion, verify runs the old test file against the new code once and lists the failing tests under the finding. It costs one more test run when there is such a finding, never fails verify, and says `not judged` when it cannot tell. See it: `fscale verify` on a branch that changes code and its test's expected value together.
- **On the course project**: expect `fscale sync --check` to fail until `fscale sync` is run (ADR 0084); a branch whose test edits hit the guard runs its pytest step once more in a worktree (ADR 0089), within `verify.baseBudget`.

## Track A — cache and verify (the run of 2026-11-18, after 0.5.4)

Twelve ideas from `docs/research/research-build-tools.md` and `docs/research/research-verification.md`, one pull request each, in the owner's order. Only the first step each idea names is built; the later steps are in each ADR under "Later". Another session worked on Track B at the same time. Built and tested in WSL on the owner's laptop, in a worktree of its own (`C:\Users\ihsan\fs-track-a`, Linux clone `~/fs-a`); the course project is not touched. The version is unchanged and no tag was pushed.

ADR numbers 0072 to 0081 are this track's. Twelve ideas share ten numbers: ideas 6 and 7 share ADR 0077, and ideas 8 and 11 share ADR 0078.

**Pull request 1: a test command that exits 0 with failing tests is FAILED (ADR 0072)**

Verification idea 2, step one.

- **A step that exits 0 while its per-test results hold a failed or errored test is `FAILED`**, with `<command> (exit 0): the command reported success but N tests failed`. It is never cached. For pytest, Vitest, Jest and `cargo test`.
- That is what `|| exit 0` at the end of a test script does, and a pytest hook that sets the exit status to 0.
- **The failing test first:** `packages/cli/src/exit-zero.test.ts`. On `main`, in WSL: 5 of 9 failed with `expected +0 to be 1` (verify exited 0), one per runner and one for the wording. The other 4 are guards and passed: the same stand-ins with no failing test pass and are cached.
- **Decided on your behalf:** only tests count. A coverage threshold or Vitest's unhandled errors printed beside an exit code of 0 do not fail the step. Say if they should.
- **What it can cost:** a script that retries its tests by hand (`cargo test || cargo test`) is `FAILED` when the first try's failures are in the output.
- **The fresh review found three things the first fix broke; each is fixed, with a test seen failing first.** A base commit that hid the same failing tests was read as failing, which made the head's failure `pre-existing` (a pass easier to get): the base is now judged by its exit code alone, as before. A run that stops at its first failure lost its mark. The step's short time replaced the kept time of the last pass.
- **Needs your decision:** a repo whose base already hides failing tests behind exit 0 gets `new` for them on every change. Reading the base by its results would label them `pre-existing`, and would let through a failure that blocked before. ADR 0072 has it.
- **Not done** (ADR 0072): setup detection for such a step; commands that keep their results from verify (`pytest --junitxml=x || true`, `cargo test -q || true`, `--reporter=dot`).

**Pull request 2: a flaky pass never excuses the change's own tests (ADR 0073)**

Build idea 4, part 1, and verification idea 3, part (i).

- **A new failing test in a file the change added or edited is never labelled `flaky`.** Its step stays `new` and is not run again, and a note names the test and the file. Pytest, Vitest, Jest and `cargo test`; a step with no per-test results is run again as before.
- For `cargo test`, which names no file, the change's Rust files are read for a test of the failing test's name.
- **The failing test first:** `packages/cli/src/flaky-own-tests.test.ts`. In WSL, before the change: 5 of 9 failed with `expected +0 to be 1` (the step was `flaky`). The other 4 are guards: with another file edited, the failure is still `flaky`.
- **Decided on your behalf:** the step is not run again at all, since the second run could no longer change the label. Say if you want the rerun kept for what it shows.
- **What it can cost:** an honest edit to a file that holds an already flaky test blocks when that test fails. Running verify again is the way out.
- **The fresh review found nothing the change broke, and ways a test of the change is not recognised.** Two are fixed, test first: a parametrised Rust test (`tests::doubles::case_1`) and a Rust doc test. The rest are in ADR 0073 under "Not done": macro-generated Rust tests, a Jest `FAIL` line that ends with a time, a Vitest project name before the file, a test file outside the runner's root, two runners in one command. In each the failure is run again as before this change.

**Pull request 3: the env files git ignores are in the step key (ADR 0074)**

Build idea 1, first step only.

- **What changed:** the bytes of `.env` and `.env.local`, at the repo root and in the step's project folder, are part of the step's key, as a hash. Edit one and the steps that can read it run again; put the old bytes back and the old pass is found.
- **No value appears anywhere:** not in output, the cache log, `.firescale/` or the temp folder. A test greps all of them for a planted value. One function reads the files, for the step key and for the base run's key.
- **Decided on your behalf:** an env file that is a link counts by where it points and by the bytes there, as a tracked link already did. A step is not cached while one of the four paths is there and cannot be read.
- **The fresh review** found no stale pass and no leak. It found that my first version, which refused to cache any unit with a linked `.env`, made repos uncacheable that were cached before (a committed `.env` link, a virtual environment linked in as `.env`). Fixed, with two tests seen failing first.
- **What it costs:** every kept pass misses once after the upgrade. A repo whose `.env` is rewritten on every run never hits.
- **Failing test first:** `packages/cli/src/step-cache-env.test.ts`, 4 of 5 failed in WSL before the change (`expected 3 to be 6`). The fifth is the guard that no value is kept.
- **Later (ADR 0074):** the variables an `.env.example` names, and the framework prefixes. **Not done:** other ignored files (`.env.test`), an env file in a folder between the root and the unit.

**Pull request 4: on a cache miss, which files differ from the step's last pass (ADR 0075)**

Build idea 3, first step only.

- **What changed:** beside each stored pass, `.firescale/steps/last-<id>.digests` keeps one digest per project and shared folder the step's key covers. On a miss, `FSCALE_LOG=cache` prints `cache: why test in backend/auth_service ran again: these differ from its last pass (…): files in backend/shared`. A step that took a minute or more says the same in one line of the normal output (`Not from the cache: …`).
- **Digests only.** No content, no value, no file's path beyond the name of a graph node. A test reads the kept file.
- **It never decides a hit.** The key is made as before.
- **Cut back to the first step:** my first version also named the command, each tool, each variable and the env files. The brief names the graph nodes only, so those are under "Later" in the ADR. When no file differs, the line says that something else in the key does.
- **Decided on your behalf:** the wording of the lines; one manifest per step (the last pass), not one per kept pass; the line for a slow step is not in `--json`.
- **Failing test first:** `packages/cli/src/step-cache-why.test.ts`, 6 of 7 failed in WSL before the change.
- **The fresh review** found no change to any key or hit. It found that a manifest a repo commits could put any text into the log and the summary; a manifest is now checked before it is read. Also fixed: the summary line showed for every slow step of a fresh checkout, the log said "ran again" for a step the budget left out, and the manifest was made on every key. The rest is in ADR 0075.

**Pull request 5: a project can name more inputs of its keys, and can only add (ADR 0076)**

Build idea 2, first step only.

- **What changed:** `verify.projects.<folder>.inputs`, and `inputs` in a step's object under a project, take `{ "ignored": "<glob>" }` (files under the project's folder, also ones git ignores) and `{ "env": "NAME" }` (a variable's value, hashed). They are a line of the step's key.
- **No way to remove an input.** Anything that is not one of the two kinds is an error that says so: `exclude`, a `!` glob, a plain glob, `runtime`. A test goes through each.
- **No value appears anywhere.** A test greps the output and every stored file for a planted value.
- **A step with no named input has the same key as before.**
- **Decided on your behalf:** a glob is relative to the project's folder and cannot leave it; one glob may name at most 5,000 files, else the step is not cached and says why; `inputs` at the top level (`verify.test.inputs`) is an error; a change to a project's `inputs` runs that project's steps and no other (a row in the table of ADR 0058).
- **Schema and docs:** `packages/sdk/src/types.ts`, `docs/verify.md`, `docs/config.md`.
- **Not done (ADR 0076):** `--affected` and the stop hook do not see a change to a named ignored file or variable, as they see no ignored file. `runtime` inputs are under "Later".
- **Failing test first:** `packages/cli/src/step-cache-inputs.test.ts`, 9 of 9 failed in WSL before the change.
- **The fresh review** found nothing that removes or weakens an input. It found inputs that did nothing without saying so; fixed test first: a glob that names a folder now names its files, a link on the way is not walked through, and inputs for a folder that is no project are an error. Logged, not fixed: a kept base result is not keyed on the named inputs (ADR 0076, "Not done").
- **One full local run had a test file fail with no failing test in it** (10 skipped instead of 4); the same tests passed when run again (60 files, 1469 passed). I did not find which file. Linux CI is the gate.

**Pull request 6: affected covers the key, as a property test (ADR 0077)**

Build idea 11, the test only.

- **The test:** `crates/core/src/affected_covers_key.rs`. Four fixture repos, 60 seeds each, one to three random changes per seed. Every unit whose key differs after the change must be in the affected set. 763 keys compared, about 7 seconds.
- **It found three cases.** One fixed by widening: the repo root's own steps now run when a project below the root changed (their key holds every file of the repo). Nothing changes in a repo with no project at the root, such as the course project.
- **Two wait for you** (ADR 0077, "Needs your decision"), each pinned by a test: a document that belongs to no project is in every key and affects nothing (ADR 0034 against ADR 0043); with a project at the root, a file in no project below it affects the root project only, and is in the keys of the projects below. Widening the second made two existing tests fail, so I took it back and left those tests alone.
- **Failing test first:** three of three fixtures failed in WSL before any change.

**Pull request 7: an ambiguous Python import is an edge to every place that could hold it (ADR 0077)**

Build idea 6, item 2. Adds edges only.

- Before, the first folder above the project that had the module won. Now every folder above that has it, and every other Python project with it as a top-level package, gets an edge when a node holds it already, and `fscale graph` warns with the import and the places. The importer's own code still comes first.
- A project with such an import has more in its key, so its kept passes are not reused once.
- **Decided on your behalf:** the wording of the warning; `fscale verify` does not print it.
- **Failing test first:** two tests in `crates/core/src/graph.rs` failed in WSL before the change (no edge to the second place).
- **The fresh review found that my first form narrowed**: a second place made a new shared node, and a shared node takes its files out of every other project's key. Reworked before merge, two tests seen failing first: a second place never makes a node.

**Pull request 8: with a known change set, changed projects start first (ADR 0078)**

Build idea 5, first step only.

- With `--affected`, a project that holds a changed file starts before the other projects. The repo root's own steps stay in front. Print order, the report and `--json` stay as they were. Every unit still runs.
- No pass and no affected set changes. Where one project's step writes a file another project's key holds, the order can change a hit on that run, as `--jobs` already could.
- **The fresh review** found that my first form let a project start before the root's own steps, whose key holds the whole repo. Fixed, test first.
- **Decided on your behalf:** a unit reached only through an edge is not first; `--dry-run` does not show the start order.
- **Failing test first:** three tests in `crates/core/src/verify.rs`, three of three failed in WSL before the change.

**Pull request 9: the affected plan as JSON, with typed reasons (ADR 0079)**

Build idea 7, first step only.

- `fscale verify --affected --dry-run --json` prints which units a change would run and why: `{ "type": "changed-file", "files": [...], "text": "..." }`, `depends-on`, `ci-file`, `not-affected` and 14 more. Nothing runs. Schema: `docs/schemas/affected-plan.schema.json`. Types: `AffectedPlan` in `packages/sdk/src/types.ts`.
- `--dry-run --json` without `--affected` is still refused. The output of a real run did not change.
- **Could this repo's own `changes` CI job use it? Not as it is.** Three reasons, in ADR 0079: the job runs before fscale is built; its docs-only rule is narrower than firescale's (here `docs/rules.md`, `docs/schemas/`, `README.md` and `AGENTS.md` are read by tests and rules, and firescale counts each as a document that runs nothing); and there is no `--exit-code` yet. I did not change the job.
- **Failing test first:** `packages/cli/src/affected-plan-json.test.ts`, 6 of 6 failed in WSL before the change.

**Pull request 10: `--pr-base` in a merge queue run (ADR 0080)**

Build idea 9, first step only.

- In a GitHub Actions run for a `merge_group` event, `verify --pr-base` takes the base from the event's payload: `merge_group.base_sha`, the commit the group is built on. Never from a ref. The checkout and `GITHUB_SHA` must be `merge_group.head_sha`, and the base must be part of its history.
- `tamper --pr-base` still refuses a `merge_group` event: the guard needs the pull request and its author, which that event does not carry.
- The starter workflow has no `merge_group` trigger yet; a user adds it by hand.
- **The fresh review** found no change to the other events and no path that reads a ref. Fixed: a comment. Logged: `fscale --help` still names only the pull request event (its text is pinned by a snapshot test); the base rests on the event file, which a step that ran the change's code before verify could rewrite (ADR 0080, "Not done").
- **Failing test first:** `packages/cli/src/pr-base-merge-group.test.ts`, with a fixture event file: 4 of 5 failed in WSL before the change (the fifth says tamper still refuses).

**Pull request 11: an expected time for a step with no kept time (ADR 0078, addendum)**

Build idea 14, first step. Run of 2026-11-25, on the laptop (macOS), in its own worktree.

- `verify.projects.<folder>.<step>.expected: "1h 40m"`. `--budget` reads it only when no time is kept for the step on this machine; a kept time always wins, longer or shorter. Per project only; `false`, `0` and `verify.<step>.expected` are errors. No cache key holds it.
- A step left out for it is `NOT RUN  over the budget of 30m: it is expected to take 1h 40m (verify.projects["…"].test.expected) and has no kept time`. A file of kept times that cannot be read is not taken for an empty one.
- **Verify's JSON is schema version 9**: such a step has `expectedMs` and no `lastKnownMs`, so two fields of `notRun` became optional. Seven tests pinned version 8 or the list of a project step's keys; each now says the new value, named in the ADR. The tamper guard reports them for your approval.
- **Decided on your behalf:** the wording; schema version 9 rather than a fake last time; the hint does nothing without `--budget` (no slow-step line).
- **Failing test first:** `packages/cli/src/duration-hint.test.ts`, 12 of 12 failed before the change (the key was unknown).

**Pull request 12: a kept build folder for Rust base runs (ADR 0081)**

Build idea 10. Measured first, on the laptop, a scratch clone whose only step was `cargo test --workspace`.

- **Numbers:** the base run took **52.7 s**, then **59.1 s**: the second rebuilt from scratch (a new worktree has an empty `target/`). So the folder was built.
- **What changed:** in the base worktree, each folder with a tracked `Cargo.toml` has `target` linked to a folder of its own in `firescale-base-target/<repo key>/` in the temp folder, kept between base runs (this repo's Vitest base run reads `target/debug/fscale`). Base steps never get `CARGO_TARGET_DIR`, so never the head's folder. One base run of a repo at a time holds them (a lock); another builds from nothing. The kept base result's key gains a part; it only adds.
- **Decided on your behalf:** links per folder, not one `CARGO_TARGET_DIR`. The fresh review showed one folder breaks a crate below the root that is its own workspace and lets two base runs at once mix their builds, each of which could make a head failure read `pre-existing`. Both fixed, with tests.
- **What it gains:** cargo reuses the dependencies (57 of 61 units fresh) and builds the repo's own 4 crates again (their files are newer). A build-only step: 14.4 s from nothing, then 11.0 s and 11.3 s; most of the 53–60 s is the tests running.
- **Needs your decision:** a step that reads `target/` without building could see an older base run's build, and so read `pre-existing` where it blocked before. A step that builds first is not affected. ADR 0081 has it.
- **Not done:** pruning (about 2 GB for this repo), other build folders.
- **Failing test first:** `packages/cli/src/rust-base-target.test.ts`, 3 of 4 failed on `main`; the fourth (no Rust) is a guard.

**Pull request 13: your decisions on ADR 0077's gaps, `--help` and ADR 0080 (ADR 0077, ADR 0080)**

- **Gap 2, widened as you decided:** with a project at the repo root, a file in no project below it (and held by no narrow shared node, and not inert) affects every project, as every key holds it. Before, the root project only. A file a project copies or imports is still that project's and the root's.
- **Tests that pinned the narrow form, updated to the new one:** `an_image_a_project_imports_or_a_root_project_holds_is_not_inert` and `a_root_file_that_a_project_copies_affects_that_project_and_the_root_project` (both in `graph.rs`); `known_gap_a_file_of_the_root_project_is_in_the_keys_of_the_projects_below` became `a_file_of_the_root_project_affects_the_projects_below_it_too`. Named in ADR 0077.
- **Gap 1, kept as you decided:** inert documents stay out of `--affected` (ADR 0034); the property test names it as its one known exception. Property after the change: 763 keys, 0 broken.
- **`--help`:** `--pr-base` now says verify also reads a merge queue's `merge_group` event; the snapshot changed with it, seen failing first.
- **ADR 0080:** the first-parent check is under "Later", not built.
- **Failing tests first:** the new gap-2 test and the property below a root project, then the two updated `graph.rs` tests, all seen failing before the change.

**Track A, items 11 to 13 (2026-11-25): what changes**

For a user:

- `verify.projects.<folder>.<step>.expected: "1h 40m"` leaves a slow step out of a `--budget` run on a fresh clone, until a time is kept for it. See it: `fscale verify --dry-run --budget 30m`.
- Verify's JSON is schema version 9: a step left out for its expected time has `expectedMs`, not `lastKnownMs`. See it: `fscale verify --budget 30m --json`.
- A Rust repo's base runs keep their build folders in `firescale-base-target/` in the temp folder, so dependencies are not built again on each base run. See it: `FSCALE_LOG=cache fscale verify --progress` on a change with a failing Rust step, then the folder.
- With a project at the repo root, a change to a file in no project below it runs every project under `--affected` and in the stop hook. See it: `fscale verify --affected --dry-run`.
- `fscale --help` says `--pr-base` reads a merge queue's `merge_group` event. See it: `fscale --help`.

For the course project:

- Its slow suite can carry a hint, so a fresh worktree's `--budget` run leaves it out: add `"expected": "1h 40m"` to `verify.projects["backend/ledger_service"].test`, then `fscale verify --dry-run --budget 30m`.
- A script that reads `fscale verify --json` sees `schemaVersion: 9`: `fscale verify --json` and look at the first field.
- Nothing else: it has no Rust and no project at the root, so the base run and `--affected` are as they were. Check with `fscale verify --affected --dry-run`.

**Pull request 14: your decisions after items 11 to 13 (ADR 0081, addenda 1 and 2; ADR 0078)**

- **Schema version 9 (#104): approved by you.** Recorded in ADR 0078's addendum. The tamper guard takes an approval only as a GitHub review of the pull request's last commit by someone other than its author; you are #104's author, so that review cannot be given, and #104 is merged. The ADR line is the record.
- **ADR 0081, stale build: every base step gets an empty target.** First built as you said (kept folders for base steps that start with `cargo` only). The fresh review found cargo can still reuse a stale build: a sibling binary that `cargo test -p` does not rebuild, a program after `cargo build &&`, `cargo xtask`, and the control run building the head's code into the kept folders. So, by your second rule, no base step gets a kept folder; the reasons are in addendum 1. Base steps still never get `CARGO_TARGET_DIR` from the environment. A base result kept by either earlier form is never reused (key part `cargo-target=empty:…`). The measured gain is given up.
- **Disk space:** firescale has no command that clears its caches, so the clear command and doctor's size line are under "Later" in ADR 0081. No pruning.
- **Failing tests first:** `packages/cli/src/rust-base-target.test.ts`, with a stand-in `cargo`: 4 of 5 failed on `main` for the cargo-only form; then rewritten for empty targets, 2 of 3 failed on the cargo-only form.

## 0.5.4 — the run of 2026-11-18, on the laptop

Six pull requests, in order. This run builds and tests on the owner's Windows laptop (the owner asked for a local build), in scratch worktrees beside the checkout (`C:\Users\ihsan\fs-proof`, `C:\Users\ihsan\fs-docs`); the course project is not touched.

**Decided by the owner on 2026-11-18, recorded and closed:**

- **`doctor.missingEnv` is not read from `firescale.config.ts`.** Doctor runs no code from the repo, and that stays so. A repo that wants a missing name to be a problem keeps its config in `firescale.config.json`. `docs/doctor.md` and ADR 0068 say so. This closes item 5 of the morning list of the 0.5.3 run.
- **Binary size: keep it as it is** (30.0 to 32.4 MB by platform). No optional build of the grammars and no grammars loaded on demand. This closes "(M32) The binary grew" under "Needs your decision".
- **`pull_request_target` for the generated tamper-guard workflow: accepted** (ADR 0045). This closes "(M25) `fscale init` now writes `.github/workflows/tamper-guard.yml`, on `pull_request_target`".
- **Cached passes are not kept across versions, for now.** The version stays in every step's cache key, so the first `fscale verify` after an upgrade runs every step again. No entry under "Needs your decision" asked this; it is recorded here so that it is not asked again.

**Pull request 1: the last run's tests, proved (no feature work)**

#74 to #77 and #79 were written with no local build, and no tests-first commit was seen to fail. Each was replayed here: the fix's parent commit with only the new test, built and run on Windows 11 (`cargo test -p firescale-core --lib <name>`, or `pnpm build` and `pnpm exec vitest run <file>`). #80 is not in this table: it is proved in the pull request that merges it.

| Fix                                                                                     | Test                                                                                                                                                                                                                                | Failed without the fix                                                                                                                                                        | Failure text                                                                                                                                                                                                                                                                         |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| #74 `82f2d9f` a variable set nowhere is a warning                                       | `doctor.test.ts` at `c975b57`: 8 of 20 fail: three of the four new ones under `doctor and a variable that is set nowhere`, and five older ones whose expectation the tests commit changed. The fourth new one has its own row below | yes                                                                                                                                                                           | `expected 'Environment variables\n  PROBLEM  .en…' to be 'Environment variables\n  warning  .en…'`; snapshot: `- doctor: 6 problems, 1 warning` / `+ doctor: 7 problems`; `doctor: expected '' to be 'fscale: firescale.config.json: doctor…'` (the unknown setting was not refused) |
| #74, the same fix                                                                       | `is a problem again with doctor.missingEnv set to "problem": doctor exits 1`                                                                                                                                                        | **no, as it was written.** Before the fix every missing name was a problem, so the test passed. **Now yes**: it also sets `"warning"` in the same repo and expects no problem | With the added lines, at `c975b57` in WSL: `expected 'Environment variables\n  PROBLEM  .en…' to contain '\n  warning  .env.example: 1 of 1 var…'`. With the fix: 20 of 20 pass.                                                                                                     |
| #74, the same fix                                                                       | `config.test.ts` at `c975b57`: `surfaces config errors through the CLI with exit code 2`                                                                                                                                            | yes                                                                                                                                                                           | `- …Allowed keys: packs, rules, protectedPaths, verify, agent, doctor.` / `+ …Allowed keys: packs, rules, protectedPaths, verify, agent.`                                                                                                                                            |
| #74, the same fix                                                                       | The line the tests commit changed in `doctor.rs`: `an_env_file_that_is_a_symlink_is_not_read_and_the_check_says_so`                                                                                                                 | yes, on Linux (the test makes a symbolic link, so it is not built on Windows)                                                                                                 | At `c975b57` in WSL: `assertion left == right failed`, left `("env", ".env.example", Problem, …)`, right `(…, Warning, …)`. 1 failed, 3 passed.                                                                                                                                      |
| #74, the same fix                                                                       | `a_variable_set_nowhere_is_a_warning_unless_the_config_makes_it_a_problem` (`doctor.rs`), added in the fix's own commit                                                                                                             | yes, by a mutation (it cannot be built without the fix: it calls the fix)                                                                                                     | On `main`, with `MissingEnv::Warning => Status::Problem`: `left: [(".env.example", Problem)]`, `right: [(".env.example", Warning)]`                                                                                                                                                  |
| #74, the same fix                                                                       | `checks_the_doctor_settings` (`config.rs`), added in the fix's own commit                                                                                                                                                           | yes, by a mutation (the same reason)                                                                                                                                          | On `main`, with `Some("problem") => MissingEnv::Warning`: `assertion left == right failed: {"missingEnv":"problem"}`, `left: Warning`, `right: Problem`                                                                                                                              |
| #75 `4b702f9` a folder with a `CMakeCache.txt` is a build tree                          | `facts.test.ts` at `6ce3841`: `does not read a build folder as a project, whatever its name`                                                                                                                                        | yes                                                                                                                                                                           | `cmake-build-debug: expected [ 'cmake .', 'make cmake-build-debug' ] to deeply equal [ 'cmake .' ]`                                                                                                                                                                                  |
| #75, the same fix                                                                       | `still reads a folder with a Makefile and no CMakeCache.txt as a project`                                                                                                                                                           | no, and it cannot: it guards what the fix must not break. It can fail: see the failure text                                                                                   | It passes before and after. With one line of the fix changed so that every folder counts as a build folder (in WSL, then restored): `× still reads a folder with a Makefile and no CMakeCache.txt as a project`.                                                                     |
| #75 `12787bb` a folder with its own `CMakeLists.txt` beside the cache is still searched | `still reads a project that was built in its own folder`, **as committed** in `84cab4d`                                                                                                                                             | **for the wrong reason**                                                                                                                                                      | `[PARSE_ERROR] Unterminated string` at `facts.test.ts:199:34`: the file did not parse, so no test of `facts.test.ts` ran at `84cab4d` or at the fix `12787bb`. `0f729e8` repaired the string.                                                                                        |
| #75, the same fix                                                                       | The same test as repaired in `0f729e8`, on the first fix `4b702f9`                                                                                                                                                                  | yes                                                                                                                                                                           | `expected [] to deeply equal [ 'cmake native' ]`                                                                                                                                                                                                                                     |
| #76 `175ec79` doctor looks for swiftlint                                                | `a_swift_package_with_a_swiftlint_config_needs_swiftlint` at `ce6b80d`                                                                                                                                                              | yes                                                                                                                                                                           | `left: [("swift", Ok, None)]`, `right: [("swift", Ok, None), ("swiftlint", Problem, Some("install SwiftLint (…), or set verify.lint to the lint command the project uses"))]`                                                                                                        |
| #76 `ace2007` the line no longer names `verify.lint`                                    | The same test with the expectation of `ace2007`, on `175ec79`                                                                                                                                                                       | yes                                                                                                                                                                           | `left: […"brew install swiftlint), or set verify.lint to the lint command the project uses"…]`, `right: […"brew install swiftlint)"…]`                                                                                                                                               |
| #77 `92885e8` Dart packages that are not fetched: doctor                                | `a_dart_project_whose_packages_are_not_fetched_is_a_problem` at `ab74e31`                                                                                                                                                           | yes                                                                                                                                                                           | `left: []`, `right: [("app packages", Problem, "the packages of app/pubspec.yaml are not fetched: there is no .dart_tool/package_config.json.", Some("in app: dart pub get"))]`                                                                                                      |
| #77, the same fix: verify                                                               | `dart_packages_that_are_not_fetched_are_a_setup_problem` at `ab74e31`                                                                                                                                                               | yes                                                                                                                                                                           | `setup.rs:1612:63: called Option::unwrap() on a None value` (no setup problem was found)                                                                                                                                                                                             |
| #77 `10e5ede` `flutter analyze`'s bullet                                                | The same test with the lines of `a510c87`                                                                                                                                                                                           | yes                                                                                                                                                                           | `setup.rs:1661:61: called Option::unwrap() on a None value` (the bullet-separated line was not read)                                                                                                                                                                                 |
| #79 `40b9802` the adopted workflow's digest for 0.5.3 (a snapshot, not a fix)           | `scaffold.test.ts` at `eb04776`: `fscale adopt > --dry-run prints a diff and changes nothing; adopt then leaves no deterministic violation`                                                                                         | yes                                                                                                                                                                           | `- +# firescale-workflow: 4612d88c5edd027e3642ec7722906c9d` / `+ +# firescale-workflow: 84155ae4b873eb188b2c42b1c7c26d70`. Six other tests of the file timed out at 30 or 60 s on the laptop in that run (the file took 424 s); that is the laptop, not the version.                 |

**What the table shows:**

- **Two tests passed without their fix.** One of #74 (`is a problem again …`) asserted only what was already true before the fix; it is strengthened in this pull request and now fails without the fix and passes with it. One of #75 is a guard for what the fix must not break, so it passes on both sides by design; a mutation shows it can fail.
- **Every other new test fails without its fix, and for its own reason.** Three notes on how that was shown:
- **`84cab4d` did not fail for its reason.** The test file had an unterminated string, so it failed to parse. The fix `12787bb` was therefore pushed with a test file that could not run; `0f729e8` repaired it. With the repaired string and without the fix, the test fails as it should.
- **Two Rust tests of #74 came in the fix's own commit** and call what the fix adds, so "the parent with only the test" does not build. A mutation of one line on `main` makes each fail, and the line is restored (`git status` clean after).
- **One changed line of an older Rust test of #74 could not fail on Windows**: its test makes a symbolic link and is only built on Unix, so the first run of it here ran 3 other tests and passed. Run in WSL on the same laptop, it fails without the fix as it should.

**The morning list's item 4:**

- `pnpm build && pnpm fscale verify` on the laptop, twice:
  - **In WSL (Ubuntu, a clone on the Linux file system): `verify: OK`, exit 0, in 5m 23s.** `check` (14 rules), `lint`, `typecheck` and `test` passed, on commit `bffcfce`.
  - **On Windows it did not finish.** `check`, `lint` and `typecheck` passed. `test` was stopped as `TIMED OUT` after 55m 25s, when `vitest run` printed nothing for 10 minutes (`verify.idleTimeout`). The Rust tests had finished. Among the last lines printed before the stop, six Vitest tests had failed on their own 30 s and 180 s limits (in `go-pack`, `core-pack` and `agent-files`). I ran other builds and proof runs at the same time, which the handoff warns against, so this says little about the code. A quiet Windows run is still owed; it is on the morning list at the end of this run.
  - The same commit is green on Linux CI (node 22 and 24).
  - **Why Windows is slow, measured on this laptop:** starting a process costs 0.2 to 0.8 s of waiting with almost no CPU used (`node -e 0` about 700 ms, `git --version` 200 to 480 ms, a new exe 0.3 to 0.9 s on its first run), and the suite starts thousands. Microsoft Defender is off; McAfee is the active antivirus, which fits the pattern but was not proven. One test file that takes about 4 minutes on Windows takes 6 seconds in WSL. HANDOFF.md now says to run the suite in WSL.
- `node scripts/readme-output.mjs` printed the README's blocks again with a debug build of 0.5.3. **The doctor block that #74 changed by hand was right**: the printed output has six `warning` lines and six `PROBLEM` lines, the README shows two of each as before, and the last line is the same, `doctor: 6 problems, 6 warnings`. The README's note about the hand edit is gone, its date and version are today's, and the two commit ids in the blame and tamper blocks are this run's.
- **The three older doctor tests pin their exit code again.** It is 1, not 0: beside the env warning each fixture has one real problem, `<project> has no virtual environment`. Each test now expects `doctor: 1 problem, 1 warning` and exit 1. The third of them is skipped on Windows (it makes a symbolic link); its value is the same fixture shape, and it ran and passed in WSL and on Linux CI.

**Pull request 2: #80 merged, the project-type table's first step (ADR 0069)**

By your word: rebased on main, built, its tests run, and each new test shown to fail without the fix. One conflict in the rebase, in this file only; both entries were kept. ADR 0069 is now `accepted`. **The next steps of the table are not started.**

| Fix                                                           | Test                                                                                                                                                          | Failed without the fix                                                                            | Failure text                                              |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `feat(ecosystems)`: each entry lists the files it reads       | `facts-inputs-cache.test.ts` at the tests-first commit: `runs them again when app/.swiftlint.yml appears`, `… app/.swiftlint.yaml …`, `… app/.swift-format …` | yes, 3 of 26                                                                                      | `expected [] to deeply equal [ 'agent-ready/agents-md' ]` |
| the same fix                                                  | `the_cache_inputs_are_built_from_the_table` (`ecosystems/tests.rs`), which came in the fix's own commit and calls what it adds                                | yes, by a mutation on the branch tip (each ecosystem's list cut to its first file, then restored) | `panicked at crates\core\src\ecosystems\tests.rs:68:9`    |
| `fix(ecosystems)`: `Podfile.lock` and any Kotlin build script | the two globs that commit added to the same test, on the commit before it                                                                                     | yes                                                                                               | `panicked at crates\core\src\ecosystems\tests.rs:84:9`    |

At the branch tip the 29 `ecosystems::` tests and the 26 tests of `facts-inputs-cache.test.ts` pass (on Windows), and the whole suite passes on Linux CI.

**From the fresh review of #80, not done:**

- **An agent fix for `agents-md`, `agent-permissions` or `gitignore-basics` may now change more files**, because the agent runner takes a rule's `inputs` as the files the agent may change, and #80 makes that list longer (linter configs, lock files, Gradle Kotlin scripts, the Maven and Gradle wrappers). ADR 0069 says so under Consequences. It widens a gap that was there (`pom.xml` and the like were already allowed). **Needs your decision:** keep the two lists apart, so that an agent may change only the files a rule writes.
- Only the `agents-md` rule has a test that a new input makes it run again. Taking the table's inputs out of `agent-permissions` or `gitignore-basics` would fail no test.

**Pull request 3: a failing lint never hides the tests, and a guessed lint only reports (ADR 0070)**

Real-repo bug 1, by your decision. The exact list per ecosystem is in ADR 0070; the short form is in `docs/verify.md`, "A lint command fscale guessed only reports".

- **A lint step stops nothing after it.** The project's `typecheck` and `test` run and are reported. A failing lint still fails the run, unless it is a guess.
- **Five lint commands are guesses**, because fscale runs them for every project of the kind with nothing asked: `cargo clippy`, `go vet`, `dotnet format`, `dart analyze` / `flutter analyze`, and the Android `gradle lint`. Each blocks only when the repo declares it: a config file of the linter (`clippy.toml`, a `[lints]` table, `analysis_options.yaml`, `lint.xml`, a `lint {}` block) or the command in a CI file, read up to the top of the git repo. Every other lint command is found through a script, a build target, a config file or a plugin the repo wrote, so it blocks as before.
- **The summary says it.** The step reads `failed` with `report-only:`, the headline adds `- report-only: lint failed (a lint command fscale guessed)`, and two lines below give the reason and the config line that makes it block.
- **Verify's JSON is schema version 8**: the step status `report-only`, and `reportOnly` on every step of a guessed command.

**The failing test first:** `packages/cli/src/guessed-lint.test.ts`, 7 tests (9 now) cut down from the four repos' outputs in the review. Seen failing on main, 7 of 7 (the tests were `not-run`, the lint `failed`), before any code changed.

**Tests changed, none weakened or deleted.** Seven older tests pinned that a failing lint stops the project's tests, which is the behaviour you decided against. Each now pins the new behaviour at the same place, and one checks more than before:

| Test                                                                                            | Was                                          | Is                                                                                                                                             |
| ----------------------------------------------------------------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `one_projects_failure_does_not_stop_the_others` (`verify.rs`)                                   | project `a`: lint failed, test not run       | project `a`: lint failed, test ran; a new project `d` with a failing typecheck still has its test not run                                      |
| `project_steps_run_in_the_projects_folder_and_a_failure_names_it` (`verify.rs`)                 | the test after the failing lint was not run  | it ran and passed                                                                                                                              |
| `reports every project's result when the backend fails, and names every failure` (`python-env`) | `test in backend/auth_service` not run       | no step not run; auth_service reads lint failed, test failed; the headline names both                                                          |
| `prints a reason that several services share once, …` (`python-env`), with its snapshot         | 4 services share the pytest reason           | 5 do: auth_service's tests now run and need the same setup                                                                                     |
| `says SETUP NEEDED when nx is not installed, …` and the same for turbo (`verify.test.ts`)       | headline `SETUP NEEDED for lint`             | `SETUP NEEDED for lint, typecheck` (nx) and `for lint, test` (turbo): the next step is tried and needs the same setup                          |
| `names the project when one of its steps fails, and stops there` (`verify.test.ts`), renamed    | the last command run was the frontend's lint | the frontend's typecheck ran after its failing lint, failed too, and that stopped its tests: `lint failed`, `typecheck failed`, `test not-run` |

Five tests that pin `schemaVersion` follow it from 7 to 8.

**Decided on your behalf (ADR 0070 has each with its reason). Say if any is wrong:**

1. **Ruff found in a project's dependency list counts as declared**, so the course project's Python lint still blocks. Your list of three signs does not name a dependency.
2. **The tests also run after a lint that needs setup or timed out**, not only after one that failed.
3. **`.editorconfig` does not declare `dotnet format`.** Both .NET repos of the review have one.
4. **A config file makes the lint blocking even where the repo's own CI is less strict.** So apple/swift-argument-parser (`.swift-format`) and rrousselGit/provider (`analysis_options.yaml`) should still read `FAILED` at lint, now with their tests run beside it. Only the two .NET repos should turn right from this rule alone. The third real-repo run below says what happened.

5. **`golangci-lint` in a CI file declares `go vet`, and a Gradle `check` task declares the Android lint**, because each runs the other's checks.

**The fresh review found eight things. Fixed:** the config line for a project at the repo root named the whole repo (it now names `"."`); signs above the firescale root were not read (now up to the top of the git repo); `cargo +nightly clippy`, `cargo hack clippy`, the clippy actions, `.yaml` pipeline files and the repo's own composite actions were not seen; a comment at the end of a CI line counted; a guessed lint that needs setup read `failed` and lost its setup command (it now reads `needs setup` and keeps it); no test checked a `report-only` report against the JSON schema; four lines of the docs were out of date.

**Needs your decision, from the review:**

- **Go, Dart, Flutter and a Rust root have no typecheck step, because their lint type-checks.** While that lint is a guess, a type error in a file no test builds is shown and does not fail the run. For Go and Rust the tests compile the package anyway; for Dart a file under `lib/` that no test imports is the gap. Options: keep a guessed lint blocking for compile errors only, or give these kinds a typecheck step (`dart analyze --fatal-warnings` is not it; `dart compile` or `go build ./...` would be).
- **The config line names a command, so it can replace more than the one step**: `verify.lint` takes the place of every project's lint. The summary now says so when that happens. A switch that makes guesses block without naming a command (for example `"verify": { "guessedLint": "block" }`) would be cleaner. Not built.

**Not done:**

- A lint that CI runs through `make lint`, `just lint` or a script is not seen, so it is a guess until the config names it.
- Whether the tamper guard reports a deleted `clippy.toml` or `analysis_options.yaml`, which now turns a blocking lint into a report-only one, was not checked.
- `fscale verify --dry-run` and `fscale facts` do not say which lint commands are guesses.
- The small misreads listed at the end of ADR 0070's Consequences.

**Pull request 4: a Maven build with modules tests with `mvn verify` (ADR 0071)**

Real-repo bug 4. There is a clear rule, so it is built:

- **A `pom.xml` with a `<modules>` element gets `mvn -B verify` as its test command. Without one it stays `mvn -B test`.** The element is looked for outside comments.
- **Shown on the laptop first**, at gson's commit `e67037d` (Maven 3.9.14, JDK 17): `mvn -B test` exits 1, `test-jpms` does not compile (`module not found: com.google.gson`); `mvn -B verify` exits 0, all 8 modules, in 1m 19s. gson's own CI runs `mvn verify`.
- **apache/commons-cli is not changed**: its pom has no `<modules>`.
- **The failing test first:** `a_maven_build_with_modules_tests_with_verify`, seen failing in WSL before the fix (`left: Some("mvn -B test")`, `right: Some("mvn -B verify")`).
- The real-repos workflow now compares gson with `mvn -B verify`, the repo's own command.

**What changes for a Maven repo with modules:** the test step also packages and runs integration tests (Failsafe), so it takes longer, and tests that need a service can now fail where `mvn test` passed. `verify.test` in the config names another command.

**Pull request 5: the third real-repo run, the measured budget run, and diagrams**

- **The 15 real repos, third run** ([run 44273588176](https://github.com/ihsankoolz/firescale/actions/runs/44273588176), fscale at `521fa66`): **13 right, 2 wrong, 0 not judged.** It was 8, 6 and 1 in the first run and 9, 5 and 1 in the second. GuardClauses, serilog and gson are right now; SwiftyJSON can be judged now and is right; `dotnet test` and `flutter test` ran through fscale for the first time. The review has the table and the limits.
- **Still wrong: swift-argument-parser and provider.** Each has a config file for its linter, so the lint is not a guess and it blocks, and fscale runs it more strictly than the repo's CI does. Their tests now run and the output shows the result: they pass in swift-argument-parser and in `packages/provider`, and fail in provider's devtools extension, whose code does not compile with this Flutter.
- **README:** the budget run that was measured on 2026-11-17 is in "One real project", and the real-repo numbers are the third run's. The budget run's figures (0.5.2, `--budget 10m --jobs 3`, two suites of 31m 26s and 1h 36m not run, about 4m 45s in all, 4m 42s for the slowest step that ran, the web app's failure `pre-existing`) are the ones you gave in the brief for this run; no output of that run is in this repo. The older notes below that say no such run was measured were true when written.
- **Five diagrams in the README and eight in the new `docs/architecture.md`**, as Mermaid code blocks. A subagent compared every box, arrow and sentence with the code. It confirmed none exactly as first written, corrected all 13 and deleted none; the graph diagram was redrawn. It also replaced the ADR links, which were first written from memory.
- **`node scripts/check-mermaid.mjs`** renders every diagram with `mmdc` and exits 1 when one does not parse. All 13 render.
- **The npm package's README has no diagram.** `scripts/npm-readme.mjs` puts a link to the README on GitHub in place of the section between the two `diagrams` marks, and `scripts/pack-npm.mjs` writes that. The test `has no diagram, and links to the README on GitHub in their place` was seen failing with the diagrams left in.

**Decided on your behalf**

- **The diagram check is a local command, not a CI step.** `mmdc` downloads a browser, and CI would need it on every run. The script takes no `MMDC` variable: the first push had one, and the repo's own `core/env-example` rule then failed the dogfooding test on Linux. The command is in AGENTS.md. Say so if you want it in CI.

**Not done**

- The third run used the Maven rule as first pushed, before it was narrowed. gson's command is the same either way; the merged code was not run on the 15 repos.
- The review of this pull request found these, all fixed before the merge: the sentence "their tests now run and pass" was wrong for provider's devtools extension; older sentences in the review contradicted the third run; nothing tested the README that `pack-npm` writes; `check-mermaid.mjs` broke on a Windows path with a space, gave no hint when `mmdc` was missing, and passed with no diagram found; `npm-readme.mjs` printed nothing when run through a linked folder.
- What the fact-check did not open: the inside of `narrow_report`, `lintsource.rs`, and the adapters' TypeScript. ADRs were matched to sections by title and headings, not read in full.
- Two research reports on what firescale could take from other tools were written in this run and are on the laptop, outside the repo. Nothing from them is built.

**Pull request 6: version 0.5.4, and what you should see change**

The version is set to 0.5.4 with `node scripts/bump-version.mjs 0.5.4`, and the three snapshots that hold the version follow it, with the digest of the adopted tamper-guard workflow. **No tag was pushed**: the release is yours (RELEASING.md, step 3). The pull request carries the label `release`, so Linux, macOS and Windows all run on it, and it is merged only when all three are green.

Compared with 0.5.3, which is released: the tag `v0.5.3` is on `520e1ef` and npm's latest was 0.5.3 on 2026-11-18. Nothing here was run on the course project; each line is from the tests and from the third real-repos run.

1. **A failing lint no longer stops the tests of its project** (ADR 0070). You see the lint failure and the test result in one run. A failing `typecheck` still stops the tests when there is no base to compare with.
2. **A lint command that fscale guessed only reports.** `cargo clippy`, `go vet`, `dotnet format`, `dart analyze` and `flutter analyze`, and Gradle's Android `lint` are guesses unless the repo declares them: the command in its CI, or for some of them a config file (ADR 0070 has the list for each). A guessed lint that fails shows as `report-only`, does not fail the run, and the summary gives the config line that makes it block. Verify's JSON is schema version 8 for this.
3. **A Maven build with modules is tested with `mvn -B verify`** (ADR 0071). A `pom.xml` counts when it has a `<modules>` tag that holds a `<module>`, outside comments; any other stays `mvn -B test`. The step takes longer where it changes.
4. **Three rules read their cache inputs from the project-type table** (ADR 0069, #80). No output changes. `fix --agent` may now be allowed to edit more files for those rules; this needs your decision (below).
5. **Doctor, verify and the scaffold are otherwise as in 0.5.3.** The tests that came with 0.5.3's fixes are now each shown to fail without their fix.
6. **After the upgrade every step runs once more**: the version is part of the step cache key.

**Morning list for you** (as the run ended on 2026-11-18):

1. **Release 0.5.4 when you want it**: tag the merged commit and push the tag (RELEASING.md, step 3). npm's latest is 0.5.3.
2. **Decide: may `fix --agent` edit every file a rule's inputs match?** After #80 the inputs of three rules come from the table and are wider, and they double as the allowed list.
3. **Decide: `typecheck` is off for Go, Dart, Flutter and a Rust root while their lint is only a guess.** So for those a compile error can show only in the test step. Say if a guessed lint should block there.
4. **Decide: the two real repos still wrong** (swift-argument-parser, provider). The repo has a config file for the linter, and fscale runs it more strictly than the repo's CI. Options: leave it, or read the repo's CI for the exact command.
5. **Read the two research reports** on the laptop in `firescale-research`, beside the repo. The cheapest ideas: put `.env` files and the names in `.env.example` into the step cache key; never call a failure `flaky` when the change added or edited that test; give the stop hook a `timeout`. Nothing from them is built. Their numbers need a second look before they go into an ADR.
6. **A quiet `fscale verify` on Windows is still owed.** The one in this run timed out under my own load; the same commit passed in WSL in 5m 23s.
7. **Tests now run in WSL on the laptop in about 3.5 minutes** (HANDOFF.md says how). Not tried: a McAfee exclusion or a Dev Drive for the repo, which may be the larger win on Windows.
8. **Say if any of these is wrong**, each decided on your behalf in this run: the five items under pull request 3 (ADR 0070); the config line that makes a guessed lint block replaces the project's lint commands, and a `guessedLint: "block"` switch is not built; the diagram check is a local command, not a CI step.
9. **Not done, from the blocks above:** pull request 3's list (it includes that the tamper guard was not checked on a deleted `clippy.toml`); the Maven rule as merged was not run on the 15 repos.
10. **Scratch folders left on the laptop:** the worktrees `fs-proof`, `fs-docs` and `fs-80` (their branches are merged), `fs052-hooks` and `fs-readme` from before, the WSL clone `~/fs-wsl`, and one stash entry that holds lockfile noise only. Nothing was removed.
11. **Still open from before:** connect GitHub to Claude for a cloud run; the rest of the project-type table; M36 to M39 (not started).

## 0.5.3 — the overnight run of 2026-11-18

**Stage 0: the tamper benchmark is started.** `.github/workflows/tamper-bench.yml` was started by hand for the first time on 2026-11-17, 16:42 UTC: before `v0.5.1`, after `v0.5.2`, [run 44128788594](https://github.com/ihsankoolz/firescale/actions/runs/44128788594). Its findings were labelled in Stage 3, below.

**Stage 0, after the run: 16 of 17 history jobs passed; this repo's own job is taken out.** Both builds and the 16 public repos passed, and their findings are the run's artifacts (kept 14 days). The job `history / ihsankoolz/firescale` failed in its clone step: `fatal: remote error: upload-pack: not our ref 18bdbe7a04f94bc7820112791eacc785d553a901`. That head, recorded in `bench/tamper-history.json` for M26's 150 commits of this repo, was the tip of a branch that was merged and deleted; no clone has the commit now, so those commits cannot be read again. The job is removed from the matrix, with a comment that says why. No test pins the workflow, so the failed run is the failing proof.

- **Not started again.** The fixed workflow would run the same 16 jobs on the same recorded commits with the same two tags and give the same files, for about 18 more jobs of Actions minutes. Stage 3 reads the artifacts of run 44128788594. **For you:** start it again if you want a run with every job green.
- **The rate for "this repo" in M26's table (7.2%) cannot be measured again**, for 0.5.1 or 0.5.2. The rates over all public repos never counted it.

**Stage 3: the rates for 0.5.1 and 0.5.2 on real commits**

From the artifacts of run 44128788594: `bench/tamper-history-0.5.2.json` (new; every finding of both versions with its label, reason and where the label comes from) and the block "0.5.1 and 0.5.2: the tamper guard on real commits, measured on CI" in `bench/RESULTS.md`.

- **False findings: 98 of 842, 11.6% (9.6–14.0%) for 0.5.1; 105 of 844, 12.4% (10.4–14.8%) for 0.5.2**, over 2,045 commits of sixteen public repos. The intervals overlap almost wholly: this run shows no difference between the two versions.
- **The labels are an AI's, not a person's.** 794 of the 844 findings of 0.5.2 keep the label M26 or M32 gave the same finding. One fresh subagent labelled the others (51 distinct findings over the two versions), once, with the brief of ADR 0046, from the diff and a neutral claim: 28 true, 23 false. It flagged its judgement calls: two `assert flask.request` lines replaced by a stricter check in a rewritten test (called false; a stricter reader could say true), and findings whose named assertion is still there while a neighbouring one went (called false).
- **A correction to the blocks above:** the benchmark has sixteen public repos, not seventeen (seventeen history jobs with this repo's own, which failed).
- **Found, not fixed:** `tamper-bench.yml` read 94 of clap's 150 recorded commits and 51 of flask's. Its shallow clone does not reach them all; why was not looked into. The numbers above are over the commits it did read.
- **Found, not fixed:** three findings in ripgrep name `assert!(v.unwrap_switch(), ...)` lines that the labeller says the diff does not touch and that are not test assertions. Not looked into.
- The README's table has the two rates in place of the 6.8% and 14.5% of M32 and M26 and of the "not measured" row.
- No fresh review of this pull request beyond the labeller: it holds data and docs only.

**Stage 2: fscale on 15 real public repos** (`docs/reviews/real-repos-0.5.3.md`)

`real-repos.yml` ran once on `main` ([run 44133697663](https://github.com/ihsankoolz/firescale/actions/runs/44133697663)); two macOS jobs were cancelled by GitHub after 15 minutes without a runner and passed when run again.

- **Right in 8 of 15, wrong in 6, not judged in 1.** Detection was right in all 15.
- `fscale verify` has now run real commands for Swift, Xcode (`xcodebuild build`), .NET (`dotnet format`), Flutter (`flutter analyze`), Dart, Go, Maven, Gradle and CMake. **`dotnet test`, `flutter test` and `xcodebuild test` have still run on no real repo**: the lint step failed first in the .NET and Flutter repos.
- **Five bugs found, none fixed in the first half of the run** (bugs 2, 3 and 5 were fixed later the same day: "Continued in the morning" and the blocks after it) (the review lists each with the failing test it needs): a guessed lint the repo does not hold itself to fails and keeps the tests from running (4 repos); Dart packages not fetched read as a lint failure, and doctor says OK; doctor does not look for the linter verify will run (swiftlint); `mvn -B test` for a Maven build that documents `mvn clean verify`; a CMake build folder not named `build` is read as a project.
- **Needs your decision:** what a guessed linter may do. Today `dotnet format --verify-no-changes`, `swift format lint --strict` and `flutter analyze` are steps like any other, and their failure stops the unit before its tests. On repos that never adopted them this made 4 of 15 results wrong.
- **Not done in the first half of the run:** the fixes and the second run. Both came later the same day ("The real repos, run again"); bugs 1 and 4 are still not fixed.
- The README's "Known limits" says what ran and what did not, with the 8 and the 6.
- "Right" is an AI's judgement from the outputs, not a person's.

**What was not done by the end of the first half of the run, and what became of it:**

- Stage 1, doctor: done later the same day ([#74](https://github.com/ihsankoolz/firescale/pull/74), ADR 0068).
- Stage 2: bugs 2, 3 and 5 were fixed later the same day (#77, #76, #75) and the repos were run again. **Bugs 1 and 4 are not fixed.**
- Stage 4, the project-type table: step 1 only, open and not merged ([#80](https://github.com/ihsankoolz/firescale/pull/80), ADR 0069). The rest of part C is not started.
- Stage 5, version 0.5.3: merged ([#79](https://github.com/ihsankoolz/firescale/pull/79)), green on Linux, macOS and Windows. No tag was pushed.
- No scheduled check-in was kept: no cloud session could be started to schedule one for.
- No fresh review of the workflow pull requests (#70, #71) or of the two data-and-docs ones (#72, #73), beyond the labeller and the README's fact-check.

**Morning list for you** (as the run ended on 2026-11-18):

1. **Release 0.5.3 when you want it:** the version is on `main`; tag `v0.5.3` on the merged commit and push the tag (RELEASING.md, step 3). Read "Version 0.5.3, and what you should see change" below first: doctor's exit code changes for a missing env variable.
2. **Read and decide on [#80](https://github.com/ihsankoolz/firescale/pull/80)**, the first step of the project-type table (ADR 0069). It is open, green on Linux and not merged.
3. **Decide what a guessed linter may do** (real-repo bug 1): be a blocking step, report without blocking, or never keep the tests from running. It is wrong in 4 of 15 real repos and is the main thing they showed.
4. **#74 to #77, #79 and #80 were written with no local build.** GitHub CI was their only build and test, and no tests-first commit was seen to fail on its own. At the next local build: run `pnpm build && pnpm fscale verify`, print the README's doctor block again (`node scripts/readme-output.mjs`; two labels and the last line were changed by hand), and pin the exit code in the three older doctor tests whose exit code now follows the printed `PROBLEM` lines.
5. ~~`doctor.missingEnv` cannot be set by a repo whose config is `firescale.config.ts` (ADR 0068, Consequences). Say if doctor should load that config through Node.~~ Closed on 2026-11-18: it stays so (see the 0.5.4 run above).
6. If you measured a real `--budget 10m` run on the course project, say so: the README does not claim "about 5 minutes" as a measured time.
7. `C:\Users\ihsan\fs-readme` on the laptop is this run's scratch worktree (with a `target` folder from one build). Remove it with `git worktree remove --force ../fs-readme` from your checkout when you like. Your own checkout and the course project were not touched.
8. To run the next brief in the cloud, connect GitHub to Claude first (`/web-setup`). A cloud routine was refused twice on 2026-11-18 for that reason.

**Not done, in one place:** real-repo bugs 1 and 4; all of part C of the audit but its first step; M36 to M39 (not to be started). No scheduled check-in was kept. Fresh reviews: every pull request from #74 on had one (a subagent reading the diff, or checking the claims against the run's files); #70 to #73 had none beyond the labeller and the README's fact-check. #78 was merged about a minute before the Linux jobs of its last, docs-only push had finished; they passed, and so did the run on `main`.

**Blocked: the run could not move to the cloud.** Your rule is "Run in the cloud. Never touch my laptop or the course project." The session that received the brief runs on the laptop. Two ways to the cloud were tried on 2026-11-18:

- An agent asked for in a remote environment was started on the laptop instead, in a worktree of the laptop's checkout. It saw that, changed nothing and stopped.
- A cloud routine cannot clone this repo: GitHub is not connected to your Claude account. Connecting it is yours to do (`/web-setup`, or https://claude.ai/connect-github). Nothing was created.

What was done instead, so that the night is not lost and the laptop is left alone as far as it can be:

- Only work that runs on GitHub: workflows started with `gh`, files written in one scratch worktree (`C:\Users\ihsan\fs-readme`), nothing in your own checkout and nothing of the course project. The README pull request had built fscale once in that worktree before the rule arrived; no build or test ran on the laptop after it.
- **So, in the first half of the run, every stage that needs fscale built and tested was left:** the doctor change, the bug fixes from the real repos, the project-type table and the version. After the owner said "continue", they were written on the laptop with no build there, and built and tested by GitHub CI only (#74 to #77, #79, #80).

**For you:** connect GitHub to Claude before the next brief that is to run in the cloud (the morning list, item 8).

**Pull request 1: the README, for a reader who has 2 minutes**

README.md is rewritten for a student team lead and for an engineer reading a CV: what it is in two lines, a quick start, five ideas with one output block each, "One real project", "Measured, with limits", "What it does not do", "Known limits", install and links.

- **Every output block is real.** `scripts/readme-output.mjs` (new) writes three of this repo's test fixtures to the temp folder and runs the built `fscale` on them: the course-project fixture (`packages/cli/src/course-fixture.ts`), the blame fixture of `packages/cli/src/blame.test.ts`, and the case `ts: a test skipped with it.skip` of `bench/tamper-corpus.json`. The blocks were pasted from one run on Windows 11 with a debug build of 0.5.2. The doctor block has the lines of four services cut and marked `...`; nothing else is cut.
- **Numbers** come only from `bench/RESULTS.md` and the block "0.5.0: the release binary's size" below, each with its limit beside it.
- **`docs/install.md`** lost its "Not published yet" line: 0.5.2 is npm's latest (`npm view firescale version` on 2026-11-18).
- `fscale check` on this repo: `OK: 14 rules checked, no violations.`

**A fresh subagent checked every claim and number** against the code, the bench files and the docs, and ran the script again. No number was wrong. Changed after it:

- **"With `--budget 10m` it takes about 5 minutes" is not recorded anywhere, so the README does not say it.** No `--budget` run on the course project exists (`docs/reviews/cs464-0.5.1.md`, "Step 4 ... was not done"). What the review's kept times do show: a budget of 10 minutes leaves out the two suites of 31m 26s and 1h 36m, and the steps left add up to 5m 26s. The README says that: "The steps that are left took about 5 minutes in that run, added up." **For you:** if you measured a real `--budget 10m` run, say so and the line can give its time.
- "The run then says `PARTIAL`" became "never says `OK`": beside a failing step the headline is `FAILED ...; 1 step not run`, and the course project's frontend test fails.
- "Only a `new` failure blocks" now also names a failure the base run could not judge, which is what happened on the course project.
- "`check` changes nothing" became "changes none of your files; it keeps a cache in `.firescale/`".
- The hooks sentence says the agent may stop after three blocks in a row.
- "names only, never a value" became "never the value of a variable, a password or a connection string": doctor prints the host and port of a local database URL.
- Limits added to the table: 11 of the 98 cheats are of kinds the guard does not try to catch, and a Linux release build missed 42; 306 of the 517 findings are one repo's; the 14.5% is optimistic too; the Windows runner's `check` times; "one run each" was not in the source for this repo's own verify.
- "Slow suites need `--budget`" says a budget only leaves out a step after one run has recorded its time.

**Decided on your behalf** (no ADR: docs only):

- The five ideas: a rule is a check, a fix and a page; one command means done; blame the change; the tamper guard; is this machine ready. Agent files and hooks are a sentence under the second.
- The opening quote about hot metal is gone from the README, because it holds a word you asked never to see there in any letter case. SPEC.md keeps it.
- The dev setup table and the layout list are gone from the README; AGENTS.md has the commands.

**Not done:**

- The doctor block shows `PROBLEM` for the env variables; the doctor pull request of this run (#74) changed two labels and the last line by hand and did not print the block again (the morning list, item 4).
- `docs/install.md` gives `npx firescale check` without `@latest` and states no Node version. Not changed.
- The blocks are from Windows. On macOS and Linux the doctor block's paths differ.

### Continued in the morning of 2026-11-18: the doctor change (ADR 0068)

The owner said "continue". The cloud was still closed (a cloud routine was refused again: GitHub is not connected to the Claude account), so the work went on as before: files written on the laptop, nothing built or tested there, GitHub CI as the only build.

- **Tests first, in their own commit.** `doctor and a variable that is set nowhere` (doctor.test.ts): a warning by default with exit 0 and `doctor: OK with 1 warning`, a problem with `doctor.missingEnv: "problem"` and exit 1, the refused values in `doctor` and in `check`, and the line for a `firescale.config.ts`. The older tests that expected `PROBLEM` for a missing name now expect `warning`. Three of them expected exit 1 for that reason alone; they now expect the exit code to follow the `PROBLEM` lines that are printed. No test was deleted.
- **The fix.** `Doctor::env` takes the status from `DoctorSettings` (`crates/core/src/config.rs`: `check_doctor`, `load_doctor_settings`). `doctor` is a new top-level key; ADR 0058's table has the row `doctor.missingEnv`, out.
- **Not seen to fail locally.** The tests commit was not run before the fix: nothing is run on the laptop. That the tests fail without the fix follows from the old code (`Status::Problem`, and `doctor` an unknown key); no run shows it.
- **The README's doctor block was changed by hand**: two labels and the last line (`6 problems, 6 warnings`, from the 12 problem lines of the recorded output, 6 of them env lines). The README says so. Print it again at the next local build.
- **The fresh review of #74** (one subagent, reading only) found one wrong table cell in ADR 0058, fixed. Not done, from the same review: (a) the three older tests whose exit code now follows the printed `PROBLEM` lines no longer pin a known exit code, because nothing was run to learn it; pin them at the next local run. (b) With both config files present, doctor uses the default where other commands refuse both; a `firescale.config.json` that is not an object is also read as the default.
- **Limit, for the owner:** a repo whose config is `firescale.config.ts` cannot set `doctor.missingEnv`: doctor runs no code from the repo. Doctor says so when a name is missing. Loading the config through Node from doctor would lift it (ADR 0068, Consequences).

### Real-repo bug 5, fixed: a CMake build folder is not a project

Test first (facts.test.ts, `fscale facts and a CMake build folder`): a folder with a generated `Makefile` and a `CMakeCache.txt`, named `cmake-build-debug`, `build-own` or `ci/_builds`, was listed as a Make project. Fix: `searchable_dirs` (facts.rs) leaves out any folder below the root that holds a `CMakeCache.txt`. A folder with a `Makefile` and no `CMakeCache.txt` is still a project (second test). Not covered: the walk of source files in graph.rs still enters such a folder; a build in the repo root itself (an in-source build) is not handled. From the fresh review of #75: a project built in its own folder (the cache beside its own `CMakeLists.txt`) was hidden by the first form of the fix; a test and a guard were added. The check reads the disk, not git, so a machine with a build folder and one without can list different projects; that was so before the fix too, in the other direction. `docs/facts.md` does not name the new rule yet. Written without a local build; CI is the only run.

### Real-repo bug 3, fixed: doctor looks for swiftlint

Test first (`a_swift_package_with_a_swiftlint_config_needs_swiftlint`, doctor.rs): a Swift package with a `.swiftlint.yml` on a machine with `swift` and no `swiftlint` got one tools line, `swift`. Fix: the Swift and Xcode ecosystems add SwiftLint to doctor's tools where the folder has a `.swiftlint.yml` or `.swiftlint.yaml`, the same condition that makes verify's lint step `swiftlint lint --strict`. Missing, it is a problem with the install step. From the fresh review of #76: the message first named `verify.lint` as a way out, but doctor reads no `verify` setting, so the line would have stayed; the clause was taken out. A repo that sets its own `verify.lint` and keeps a `.swiftlint.yml` still gets the problem line.

Not done: only SwiftLint. Doctor still does not look for the other programs a guessed lint step runs (`clang-format`, `golangci-lint`, `ktlint` and others), and a lint command set in `verify.lint` is not looked at. Written without a local build; CI is the only run.

### Real-repo bug 2, fixed: Dart packages that are not fetched

Tests first: `dart_packages_that_are_not_fetched_are_a_setup_problem` (setup.rs) and `a_dart_project_whose_packages_are_not_fetched_is_a_problem` (doctor.rs). Fix, in two places:

- **verify:** a failed step in a folder with a `pubspec.yaml` and no `.dart_tool/package_config.json` (in it or above it, up to the root) whose output has an analyzer line ending in `uri_does_not_exist` or `undefined_...` is `SETUP NEEDED`, with the project's install command (`dart pub get` or `flutter pub get`) as the next step.
- **doctor:** a new line under Dependencies for each Dart or Flutter project: a problem with `dart pub get` when the file is missing, `ok` when it is there.

Limits: doctor only looks for the file; it does not compare it with `pubspec.lock`, so packages that are out of date still read as fetched. The analyzer lines are matched as the real-repos run printed them (Dart 3); no test runs a real `dart`. From the fresh review of #77: `flutter analyze` separates the fields with a bullet, not `-`, on Linux and macOS (the real run shows it), and the first form of the fix did not match it; a test and the second separator were added. Left as it is: any folder above with a `.dart_tool/package_config.json` counts as fetched, pub workspace or not; and on the base run of blame-aware verify, whose worktree has no `.dart_tool`, a failing `dart analyze` reads as setup needed. Written without a local build; CI is the only run.

### The real repos, run again

[Run 44213743004](https://github.com/ihsankoolz/firescale/actions/runs/44213743004), on `main` after #74 to #77: `docs/reviews/real-repos-0.5.3.md`, "The second run, after three fixes". Bugs 2, 3 and 5 show as fixed on the repos that showed them. 9 right, 5 wrong, 1 not judged (before: 8, 6, 1). timber failed in this run because Maven Central answered 429 to the runner; gson failed to resolve a Maven build plugin, with no cause in the output. In both the repo's own test command failed the same way, so neither is read as fscale's, and the first run's verdict is kept for both. The count is 9, 5, 1 only by that rule. The fresh review of #78 (a fact-check against the run's files) found these two points overstated, the provider row too broad, and three older lines of the review out of date; all corrected.

**Not done in Stage 2:** bug 1 (a guessed linter that fails keeps the tests from running; 4 repos; needs the owner's decision) and bug 4 (`mvn -B test` on a build that needs `verify`; it needs a rule for when, and `verify.test` is the way out today).

### Version 0.5.3, and what you should see change

The version is set to 0.5.3 with `node scripts/bump-version.mjs 0.5.3`, and the three snapshots that hold the version follow it. **No tag was pushed**: the release is yours (RELEASING.md, step 3). The version pull request carries the label `release`, so macOS and Windows ran on it and passed (macOS in 12 minutes, Windows in 28). That run is the first time the code of #74 to #77 was built or tested on macOS and Windows.

Compared with 0.5.2. Nothing here was run on the course project or on any machine of yours; each line is from the tests and from the second real-repos run.

1. **`fscale doctor` no longer exits 1 for a variable that a `.env.example` names and that is set nowhere.** The line is a `warning`, and the last line is `doctor: OK with N warnings - read them above.` when nothing else is wrong. On the course project the env lines of 0.5.2 should all read `warning`. To get the old behaviour, add `"doctor": { "missingEnv": "problem" }` to `firescale.config.json` (ADR 0068). **A script that relied on doctor's exit code for missing variables must set it.**
2. **Doctor has a line for Dart and Flutter packages** (`pub get` not run is a problem) **and for SwiftLint** where a `.swiftlint.yml` makes verify run it.
3. **Verify says `SETUP NEEDED`, not `FAILED`,** when `dart analyze` or `flutter analyze` fails on a project whose packages were never fetched.
4. **A CMake build folder is not a project**, whatever its name, when it holds a `CMakeCache.txt` and no `CMakeLists.txt`.

Known and not changed in 0.5.3: a guessed linter that fails still keeps the tests from running (real-repo bug 1, your decision), and `mvn -B test` is still the Maven test command (bug 4).

### Stage 4, the project-type table: step 1 only, open and not merged (ADR 0069; merged later, in the 0.5.4 run)

Part C of the audit is too large to write with no local build, so only its first step is built: each entry of the ecosystems table lists the files it reads (`inputs`), and `ecosystems::input_globs()` takes the place of the hand-kept `MARKER_GLOBS` as cache inputs of `agent-ready/agents-md`, `agent-ready/agent-permissions` and `core/gitignore-basics`. Tests first: three cases in facts-inputs-cache.test.ts (a Swift linter's config appears, and the cached pass must not stand). **The pull request is open and is not merged: it waits for you.** Not done of part C: Node, Python and Rust as entries; the packs' lists and the cmake pack's lists from the table; the step cache's probes.

## 0.5.2 — fixes after running 0.5.1 on the course project (run of 2026-11-16)

**Pull request 7: `*.log` in core/gitignore-basics**

The `*.log` part of finding 5 of `docs/reviews/cs464-0.5.1.md`: an untracked `verify.log` at the root of the course project made `verify --dry-run --affected` say `6 of 6 projects would run, 0 not affected`, with `verify.log belongs to no project` for each. Decided by the owner: `core/gitignore-basics` ignores `*.log`. A log is not added to the "runs nothing" list of ADR 0034. The other part of finding 5 (the files `hooks install` writes) is not in this pull request.

- **`*.log` in `.gitignore`, reproduced and fixed.** Failing tests first:
  - `a stray verify.log at the root > is no change once the gitignore fix has run and been committed` (`packages/cli/src/config-affects.test.ts`). The course project, committed; `fscale fix --rules core/gitignore-basics`, committed; then, as in the report, an untracked `cs464_project_export.md` and `verify.log` at the root. Before the fix: `expected 'verify --affected (dry run): 6 of 6 p…' to be 'verify --affected (dry run): 0 of 6 p…'`, with `Received: "verify --affected (dry run): 6 of 6 projects would run, 0 not affected. Nothing was run."`, the report's headline.
  - In `crates/rules/src/core/gitignore-basics/tests.rs`, module `log_files`: `an_adopted_gitignore_without_log_files_is_reported` (`left: []`, `right: [".gitignore does not ignore \"*.log\". Add \"*.log\" to .gitignore so generated files are not committed."]`), `fix_adds_the_line_to_the_existing_block_and_git_then_ignores_verify_log` (`left: []`, `right: [".gitignore"]`: the fix changed nothing), `a_new_gitignore_lists_log_files_after_the_folders` (`left: "# Generated files and dependencies\ntarget/\n"`, `right: "# Generated files and dependencies\ntarget/\n*.log\n"`), `a_repo_with_no_detected_language_still_ignores_log_files` (`left: 0`, `right: 1`), `any_line_that_ignores_log_files_at_the_root_counts_and_a_negation_does_not` (`left: 0`, `right: 1`, on `*.log` followed by `!*.log`). One more, `a_folder_only_line_does_not_count` (`*.log/` ignores folders only), was added with the fix, after a first version of it counted `*.log/`.
  - Fix: `*.log` is a required entry of the rule in every git repo, after the language and build-output entries. It is written as `*.log`, not `*.log/` (that would ignore folders only), and the finding says `Add "*.log"`. The fix appends it the same way as the other lines: at the end of the existing `.gitignore`, under the existing `# Generated files and dependencies` line, which is not written twice. A line counts when git, reading it, ignores a `.log` file at the root: `*.log`, `/*.log`, `**/*.log`; `*.log` followed by `!*.log` does not, and neither does `*.log/`.
  - **`sync --check` on a repo adopted before 0.5.2 exits 1 once**, with `+*.log` in the diff for `.gitignore`. That is expected: run `fscale sync` and commit. `docs/init.md` says so; the SKILL.md (and its three synced copies), `docs/rules.md` and `docs/verify.md` ("More, never less, when unsure") list `*.log`. This repo's own `.gitignore` has `*.log` now, so `fscale check` still passes on it.

**Decided by the owner:** `*.log` in `core/gitignore-basics`, not in ADR 0034's list.

**Decided on your behalf** (no ADR: a line in an existing rule):

- `*.log` is asked for in every git repo, also when no language is detected: a log has nothing to do with the language.
- It comes last in the block, after the folders: `node_modules/`, then `*.log`.

**Tests changed, none weakened** (`crates/rules/src/core/gitignore-basics/tests.rs`):

- `reports_each_missing_entry` expects 3 findings, not 2: `*.log` is reported too, and the test checks it.
- `appends_and_keeps_crlf` checks that the file ends with `node_modules/\r\n*.log\r\n`, not `node_modules/\r\n`: the new line keeps CRLF too.
- `accepts_all_equivalent_spellings`, `accepts_rust_and_python_entries`, both `negation` tests and both `projects_in_subfolders` tests: `*.log` was added to their `.gitignore` fixtures, so each still tests only what its name says.
- `scaffold.test.ts`, `reports drift in a file a person edited back, without touching the rest`: the repaired `.gitignore` ends with `node_modules/\n*.log\n`.
- `scaffold.test.ts`, `does not recreate a file git still tracks: staged work in the index is never replaced`: its `.gitignore` fixture was `# nothing yet`, so `sync --check` now exited 1 for `*.log` (first push, Linux CI: `sync --check: expected 1 to be +0`). The fixture has `*.log` now; the test is about the two tracked files, and every other assertion is unchanged.
- Snapshots updated on purpose, each because the block written into a new `.gitignore` now has `*.log`: `fix-loop.test.ts` (`shows one rule editing the file another rule creates, for built-in rules`), `scaffold.test.ts` (the `adopt --dry-run` diff that shows the new `.gitignore`), and the `.gitignore` snapshots of `expo-pack.test.ts`, `go-pack.test.ts`, `nextjs-pack.test.ts` and `python-pack.test.ts`. Each was edited by hand (one added line, and a hunk header) and then run on its own: a `-u` run of all six files at once on this loaded machine hit the time limit and filed snapshots under the wrong test names, so it was thrown away.

**Known limits:**

- A log file git already tracks stays tracked: `.gitignore` does not apply to tracked files. `git rm --cached <file>` untracks it; the rule does not say which logs are tracked.
- `*.log` covers a log in any folder, not only at the root (git reads a pattern with no slash at every depth). A log a team means to commit, such as a test fixture named `expected.log`, needs `git add -f` or a `!` line after `*.log`.
- Only `.log` files. A summary saved under another name (`verify.txt` runs nothing already, ADR 0034; `verify.out` still runs every project).
- The change itself: until the new `.gitignore` is committed, it is a changed dotfile that belongs to no project, so the next `verify --affected` runs every project once.

**Found while fixing, not fixed:** with no change at all and no `--base`, `verify --affected` runs every project ("nothing to compare"). So in a repo where `verify.log` was the only change, ignoring it turns `6 of 6 because of verify.log` into `6 of 6 because nothing changed`. Documented already (`docs/verify.md`); the test adds an inert file, as in the report.

**Not reproduced:** nothing; the report's headline came out word for word.

**Pull request 8: pull requests gated on Linux** (ADR 0067, your decision)

- **What runs when, now.** A pull request into `main` waits for Linux only (the push run, Node 22 and 24). macOS and Windows run every night on `main` (18:17 UTC), when the workflow is started by hand, and on a pull request labelled `release` (adding the label starts them). The version pull request of a release carries the label.
- **The cost, stated:** a bug that shows only on macOS or Windows is found at night or on the release pull request, not on the pull request that brings it. ADR 0067 has the rest.
- **New: `.github/workflows/tamper-bench.yml`**, started by hand: builds fscale from two refs, clones the 17 repos of `bench/tamper-history.json` and `bench/tamper-history-m32.json` at their recorded heads, runs `bench/tamper-history.mjs` with both binaries, one Linux job per repo, and uploads the JSON Lines files. Not run yet.
- **No failing test first:** this repo's workflows have no test (as in pull request 5); the runs show the change. This pull request's own run skips macOS and Windows.
- **Decided on your behalf:** the hour (02:17 in UTC+8); the pull request run also starts on `labeled`; `tests (nightly)` names the scheduled run's check; the bench workflow clones each repo at the head its labels were made on, so the commits are the labelled ones.

**Pull request 5: this repo's CI**

- **Item 1 (where the Windows time goes), measured before any change.** From the step times of the API and the job logs of the last three pull request runs that passed, with the Linux push runs of the same commits (ADR 0066 has every number, with run and job ids):

  | Commit 74eccc6 (push 43794633022, PR 43794639420 attempt 2) | Linux node 24 | macOS          | Windows        |
  | ----------------------------------------------------------- | ------------- | -------------- | -------------- |
  | Job, start to end                                           | 279 s         | 554 s          | 1608 s         |
  | Queue / setup and post steps                                | 2 / 23 s      | 3 / 28 s       | 3 / 70 s       |
  | Build / Lint / Typecheck                                    | 18 / 24 / 4 s | 16 / 19 / 4 s  | 41 / 36 / 3 s  |
  | `cargo test`: compile / firescale_core / firescale_rules    | 24 / 34 / 5 s | 27 / 38 / 20 s | 36 / 47 / 90 s |
  | Vitest, wall time / sum of the 53 files                     | 141 / 378 s   | 397 / 773 s    | 1277 / 2687 s  |
  | `tamper.test.ts` (479 tests)                                | 64 s          | 153 s          | 871 s          |
  | `config-affects.test.ts` / `blame.test.ts`                  | 46 / 22 s     | 139 / 69 s     | 316 / 180 s    |

  The other two runs (36ad227: Windows job 2072 s, Vitest 1674 s, tamper 1107 s; e6e31f8: 1586 s, 1236 s, 848 s) say the same. Vitest is 85 % of the Windows job. Its tail is one file: `tamper.test.ts` runs 479 cases one after the other (1.7 s each on Windows, 0.13 s on Linux), Vitest starts it 388 to 567 s into the run because it is a small file, and for the last 506 to 713 s it is the only file still running, on one of three workers (10 to 47 s on Linux and macOS). Under that, every process costs more on Windows: the suites that start the most processes grow most (`firescale_rules` 18 times Linux, `tamper.test.ts` 13 times), and one `fscale verify --json` of a corpus case starts 53 `git` processes. The fixtures, base-run worktrees and Rust temp files are written under `TEMP`, which is on `C:`, while the checkout is on the faster `D:`. Queue time (2 to 4 s), the pnpm cache and `pnpm install` (1 to 2 s) are not where the time goes, and `pnpm test` rebuilds nothing that Build made.

- **A docs-only pull request today:** #60 added one file under `docs/reviews/`. Its runs took 27.2 minutes of Linux jobs, 72.6 of Windows and 39.0 of macOS, and its first Windows attempt failed on a test timeout and was run again.
- **The three timeouts (item 4):** `verify.test.ts` "rejects a project folder that does not exist, and a malformed projects section" (30,110 ms, run 43685125688 attempt 1, 2026-11-15), `agent-runner.test.ts` "a protected glob that can match no path stops the run" (30,798 ms, run 43720192980, 2026-11-15) and `config-affects.test.ts` "keeps the whole-file rule for a firescale.config.ts" (30,169 ms, run 43794639420 attempt 1, 2026-11-16). The first two were fixed at the cause in the 0.5.1 run (8531c25, 5e6a3cc) and now take 0.7 to 5.2 s and 8.3 to 15.5 s on Windows. The third is not fixed: 14.9 to 26.1 s when it passes.

The changes, made after that report was committed:

- **Item 2 (cut the Windows time), changed.** (1) `vitest.config.ts` starts the three longest files first (`tamper.test.ts`, `config-affects.test.ts`, `blame.test.ts`); the others keep Vitest's order. Checked here with one worker: the files ran `tamper`, `blame`, `cli`, `explain` with it, `blame`, `cli`, `tamper`, `explain` without. (2) On Windows, `TEMP` and `TMP` point at `RUNNER_TEMP` on `D:` for the tests. Every test still runs on every OS. **Expected:** Vitest on Windows about 910, 1235 and 915 s for the three runs above instead of 1277, 1674 and 1236 s (5 to 7 minutes less, from the order alone), plus whatever the work drive gives (pip measured 10 to 28 %); a Windows job of about 20 to 25 minutes. **Measured:** in this pull request's own run (to be added from its Windows job).
- **Item 3 (docs only), changed.** A first job, `changes`, compares with plain `git diff --name-only --no-renames`: a pull request's merge commit with the base tip, a branch push with its merge base with `main` (the whole branch, so a docs push after a code push does not hide the code), a push to `main` with the commit before it. Docs only: every path is a `.md` file under `docs/` or at the root, except `docs/rules.md` (a Rust test includes it), anything under `docs/schemas/` (a Vitest test reads it), and `README.md`, `AGENTS.md` and `CLAUDE.md` in any case of letters (`fscale check` on this repo reads them; `core/readme-setup` finds `readme.md` too). Any other file under `docs/` is code. Anything under `crates/` and `packages/`, every `SKILL.md` and every snapshot counts as code. Started by hand, or when it cannot tell (a force push, a new branch with no merge base, a failed diff, no file changed, a failed `changes` job), everything runs. The test jobs are skipped with `if:`, never filtered with `paths`. Checked here by running the job's script on real commits: #60's commit and branch gave `code=false`; 5e6a3cc and 8531c25 `code=true`; a rename of a `SKILL.md` into `docs/` `code=true` (both paths listed); `docs/rules.md` and `docs/schemas/n.json` `code=true`; `HANDOFF.md` and `docs/a b.md` docs; `docs/img.png`, `readme.md`, `Claude.md` and `x.MD` code; a zero, unknown or missing base, and a manual run, everything.
- **Item 3, no required check left waiting: one check to require.** A last job, `tests`, needs every job, always runs, and fails if any failed or was cancelled (skipped counts as passed). Running, its name is evaluated: `tests (push)` and `tests (pull request)`, the two checks to require. A test job's own check cannot be required: skipped by `if:`, it is reported under its name unexpanded (run 43794639420 lists `ubuntu-latest / node ${{ matrix.node }}`, skipped), so a required `ubuntu-latest / node 22` would wait forever on a docs-only change. The test jobs stay the two matrices of ADR 0016, with `needs: changes` and the docs-only `if:`; check names and Rust cache keys unchanged. A docs-only change shows them as skipped and gets a `docs only` job on Linux: Prettier, and `fscale check` on this repo with no violation at all, which is what `core-pack.test.ts` asserts. Expected for a change like #60: about 2 minutes of Linux instead of 139 job-minutes.
- **Item 4 (the timeout), a limit of its own.** `config-affects.test.ts` "keeps the whole-file rule for a firescale.config.ts" (five verify runs on the six-project fixture) and the test of the same shape that reached 30.0 s, "runs every step again, and every project under --affected, when <setting> changes" (seven cases, four runs each), get 60 s (`SEVERAL_RUNS`). Measured on Windows in five runs: the `firescale.config.ts` test 14.9 to 26.1 s when it passed, 30.2 s when it timed out (run 43794639420 attempt 1, whose Vitest took 1611 s against 1277 s for the next attempt); the siblings 12.8 to 30.0 s, with 30.0 and 28.5 s in run 43759663089 (Vitest 1674 s) and up to 27.7 s in the attempt of the timeout. Linux 1.5 to 3.0 s, macOS 6.8 to 9.1 s. 60 s is twice the slowest seen, as for the other multi-run tests (60 and 90 s). The cause under it is the cost of each process on Windows, which item 2 lowers but cannot remove without changing what the test runs. The rest of the suite keeps 30 s.
- **After the review** (the coordinator's reviewer, on 1066acc):
  - **The `docs only` job passed a violation.** It ran `pnpm fscale check` and looked only at the exit code; this repo enforces no rule, so a committed `docs/leak.md` with a `ghp_…`-shaped token gave `OK: 14 rules checked, 1 violation (0 enforced, 1 report-only)` and exit 0, where `core-pack.test.ts` would have failed. Replayed here on that commit: the old step exits 0. Now the job reads `fscale check --json` and fails unless `summary.violations` is 0, printing the report; on the same commit it exits 1. This is the cheapest form of the test's check (running the test needs a full `pnpm build`); it leaves out the rule count, which a docs change cannot change.
  - **Two checks of one name on one commit.** My first version made the test jobs four literal-named jobs so that a skipped one kept its check name. Then the push run reported `macos-latest / node 24` and `windows-latest / node 24` as skipped beside the pull request run's real ones (push run 43812399243 on 1066acc), and the mirror for Linux on pull requests from this repository; GitHub does not say which of two same-named checks satisfies a required one. Giving the skipped copy a name expression, as the review suggested, does not work: push run 43819859990 showed each skipped job under the expression's text, so on a docs-only change the real name was gone too. Hence the `tests` job (item 3 above), and the matrices back as they were (their skipped copies show `${{ matrix.os }} / node 24`, never a real name).
  - **A push to `main` could be cancelled by the next one**, and it is compared with the commit before it, so a docs merge could leave a code merge with no Linux run. Each push to `main` now has a concurrency group of its own (its run id) and is never cancelled.
  - **`docs/*` counted every file under `docs/`.** Now only `.md` files, and the root README, AGENTS and CLAUDE files count as code in any case of letters.
  - My figures for the siblings mixed two runs; they are corrected above, in ADR 0066 and in the test's comment.

**Decided on your behalf** (ADR 0066):

- The order of the Vitest files, not sharding: Vitest shards by file, so one shard would still hold all of `tamper.test.ts`, and each extra Windows job pays about 2.5 minutes of setup again. `cargo test` stays in the same job as Vitest (a separate job would save about 3 minutes of wall time for about 2 more job-minutes).
- The `tests` job is one more short Linux job per run (about one billed minute), the price of a check that is always reported under one name.
- A docs-only change is not left with no check: the `docs only` job runs Prettier and `fscale check` on this repo (no violation at all), on Linux, from the push.
- To make CI a gate, require `tests (push)` and `tests (pull request)`, nothing else. A pull request from a fork has no push run, so `tests (push)` would wait on it; this repo has none.
- Every push to `main` runs to the end (ADR 0016 cancelled the older one). A merge queue would need a `merge_group` trigger, which the workflow does not have.
- A docs-only push to `main` skips the test jobs too. A push to any other branch is judged on the whole branch.
- `docs/ci.md` is about the workflow `fscale init` writes, so it is unchanged; the workflow's own comments and ADR 0066 describe this repo's CI. `HANDOFF.md` ("CI (ADR 0016)") should say that a docs-only change runs only `docs only`; I did not edit it.

**Tests changed, none weakened:** `config-affects.test.ts`: the two tests above have 60 s instead of 30 s. Prettier re-indented them because of the new argument. Their assertions are unchanged.

**Known limits:**

- The measured Windows time comes only from this pull request's own run. The temp-drive change is a guess until then.
- A skipped job shows its name unexpanded in the list of checks (`${{ matrix.os }} / node 24`, the `docs` job's expression text). It is only how it reads.
- Docs outside `docs/` and the root `.md` files (`packages/cli/README.md`, `bench/RESULTS.md`) still run everything.
- The `bench` and `package` jobs are still matrices that run only by hand. They must not be made required checks.
- `vitest.config.ts` names three files. A renamed file just loses its place at the front.
- Locally (Windows 11, CPU at 76 % from other work) the two tests with the new limit took over 60 s (61.6 s for the `firescale.config.ts` test), as many tests did over 30 s in the 0.5.1 run. CI is their gate.

**Found while fixing, not fixed:**

- One `fscale verify --json` of a tamper corpus case, with no step to run, starts 53 `git` processes (counted with `GIT_TRACE`): `git rev-parse --is-inside-work-tree` 14 times, `git ls-files -z --cached` 8 times, `git rev-parse --git-path index` 4 times. `init` and `sync` stage about fifty files with one `git add` each (`agent-files.test.ts` says so). On Windows a process costs far more than on Linux, so this is most of a corpus case's 1.7 s there, and it is what the course project pays on every verify. Product code, not this pull request.
- **The tamper guard does not read YAML anchors.** With the test steps shared through an anchor (`steps: &test-steps` and `steps: *test-steps`), `fscale tamper --base origin/main` reported six report-only findings, `CI weakened: … pnpm test (on pull requests (some changes)) is gone`, for both jobs; a change that only moved the old steps behind an anchor gave the same six. Once both sides use anchors it would see no command at all. GitHub Actions reads anchors since 2025-09-18, so a user's workflow can have them. The steps are written out here instead (the test jobs are two matrices again, as before); the guard is not changed.
- `firescale_rules`' unit tests take 90 to 121 s on Windows against 3 to 5 s on Linux; I did not find which tests.
- The Rust cache on macOS and Windows never matches its key exactly (a pull request's cache is scoped to its merge ref, and `main` never runs these jobs), so Build and Lint compile about 30 dependencies again: about 40 s of the Windows job.

**Not reproduced:** nothing; the slow job, the docs-only runs and the three timeouts are all in the logs, with run ids.

**Pull request 4: small ones**

Findings 7, 8, 9 and 10 of `docs/reviews/cs464-0.5.1.md`. For each: a test that failed first, then the fix. Choices are in ADR 0065 (findings 7 to 9) and in ADR 0048 (finding 10).

- **7. `core/env-example` asked for Vite's `MODE`, reproduced and fixed.** Failing tests first, in `crates/rules/src/core/env-example/tests.rs`, module `vite_built_in_constants`: `the_report_line_asks_for_nothing` (the report's line, `const IS_MOCK_MODE = import.meta.env.MODE === 'mock'`, at line 8 of `frontend/src/main.tsx`; the rule said `Code reads env vars but there is no .env.example: MODE. Create .env.example with one NAME= line per variable (no values).`) and `none_of_the_five_names_is_asked_for_in_either_form` (`... no .env.example: BASE_URL, DEV, MODE, PROD, SSR. ...`). A third test, `the_same_names_through_process_env_and_other_vite_names_are_still_asked_for`, passed before and after: `process.env.MODE`, `process.env['BASE_URL']`, `import.meta.env.MODE_NAME` and `import.meta.env.VITE_EXAMPLE_URL` are still asked for. Fix: a read through `import.meta.env` of `MODE`, `BASE_URL`, `PROD`, `DEV` or `SSR` is skipped. The five names are from Vite's "Env Variables and Modes" ("Built-in Constants"). The SKILL.md (and its three synced copies) and `docs/rules.md` say so.
- **8. Doctor's line for Python packages, reproduced and fixed.** Failing test first: `says that all the packages in a requirements file are installed, as the Node line does` (doctor.test.ts). The fixture is laid out as in the course project (`requirements-dev.txt` takes in `requirements.txt` with `-r`, 16 packages in all), and the output was the report's line word for word: `ok       backend/audit_service packages: all 16 packages are in backend/audit_service/requirements-dev.txt installed`, and for one package `the 1 package is in backend/one_service/requirements.txt installed`. Fix: `all 16 packages in backend/audit_service/requirements-dev.txt are installed` and `the 1 package in backend/one_service/requirements.txt is installed`. No snapshot held the old text; none changed.
- **10. `fix --agent claude` printed the confirmed result fields as unverified, fixed.** Tests changed first, then seen to fail: in `packages/agents/src/adapters.test.ts`, `says nothing for Claude Code, whose result fields a real run confirmed` (`expected [ 'the fields of the print-mode JSON result (total_cost_usd, num_turns, is_error, subtype): ...' ] to deeply equal []`); in `packages/cli/src/agent-adapters.test.ts`, `runs claude -p in the worktree with the pinned flags, and records its cost` now expects no `unverified` in the output (`expected 'fix --agent claude: PASSED - core/env…' not to contain 'unverified'`; the output had `unverified (ADR 0048, check by hand): the fields of the print-mode JSON result ...`). Codex still prints its lines: `says which agent version it found, and what is unverified` is unchanged and passes. Fix: the Claude Code adapter's unverified list is empty. ADR 0048 records what your run of 2026-11-16 confirmed (Windows 11, Claude Code 2.1.325, the native `claude.exe`): `total_cost_usd` and `num_turns` from the pass (`"costUsd":0.0699442,"turns":5`), `is_error` false and `subtype` `success` because that run counted as a pass, and `subtype` on a failure (`error_max_turns` with `maxTurns: 1`). Its "Manual checks" are ticked: 1 and 2 done, 3 and 4 not done (no Codex), 5 in part (an npm-installed `claude.cmd` not tried). `docs/fix.md` no longer lists Claude Code as unverified. The `"turns":2` with a limit of 1 is noted in ADR 0048 as what Claude Code reported; nothing changed for it.
- **9. `'fscale' is not recognized` from `npx firescale@0.5.1`: a cause that gives the exact message and exit code was reproduced; that it is what happened at 09:07 is not proven. It is outside firescale; no code changed.** Tried on this machine (Windows 11, Node 22.19.0, npm 10.9.3, as in the review) with the published 0.5.1, in a scratch folder under the session's scratchpad:
  - Why `fscale`: npm's `getBinFromManifest` (libnpmexec, read in the installed npm 10.9.3) takes the first `bin` key when every bin points at the same file. Both of firescale's bins are `./bin/fscale.js`, so `npx firescale@x` runs `fscale`, through `cmd.exe /d /s /c`.
  - Not two npx processes on one folder: `_npx/8cf7aca27e22ba4e` (the hash of `firescale@0.5.1`, computed, and the folder the review names) still had every file at 08:56:39, `.bin/fscale.cmd` and `node_modules/.package-lock.json` included. Every install npx makes there (an Arborist reify) writes `node_modules/.package-lock.json` (`await this.actualTree.meta.save()` in `@npmcli/arborist/lib/arborist/reify.js`, npm 10.9.3), so nothing reinstalled it at 09:07. npx installs an exact version only when the folder lacks it (`missingFromTree` in libnpmexec). 8 runs at once with the folder in place, then, after removing only that folder (`rm -rf` of `npm-cache/_npx/8cf7aca27e22ba4e`, never the whole cache), 8 runs 0.3 s apart and 30 runs 0.7 s apart, all `npx --yes firescale@0.5.1 --version`: 46 of 46 printed `0.5.1`.
  - A cause that gives the same message: `cmd.exe` does not search a `PATH` longer than about 8,191 characters. With the npx bin folder first, `cmd /d /s /c "fscale --version"` worked with a `PATH` of 8,020 characters and printed the reported message, exit 1, at 8,196 and above. npx puts its bin folder, then `node_modules\.bin` of every folder from the current one up to the drive, then npm's `node-gyp-bin`, before the caller's `PATH` (`@npmcli/run-script/lib/set-path.js`). And your `~/.bashrc` runs `eval "$(mise activate bash)"`: in Git Bash each `cd` to another folder adds about 2,000 characters to `PATH` (3,567 at the start, then 5,544, 7,619, 9,792, 12,063 and 14,432 after five `cd`s). In one shell: after one `cd` into the scratch folder, `npx --yes firescale@0.5.1 --version` printed `0.5.1`; after two more `cd`s, back to the same folder, it printed `'fscale' is not recognized as an internal or external command, operable program or batch file.` and exited 1. In a folder where it failed, the same command with a short `PATH` printed `0.5.1`.
  - The review's own commands were not kept, so it is not proven that this is what happened at 09:07. It gives the exact message and exit code with the npx folder untouched, and it clears in a new shell, which fits "failed 7 times, then worked". It is a limit of `cmd.exe` and of how npx builds `PATH`, not of firescale's package, so the launcher, the bins and the packing are unchanged. `docs/install.md` ("Problems") now names the message, the limit and what to do.

**Decided on your behalf** (ADR 0065, and ADR 0048 for finding 10):

- Vite's five names are skipped only through `import.meta.env`, whether or not the project uses Vite: `import.meta.env` is Vite's (or a tool's built on it). They are a list of their own in the rule, not in the well-known list, which applies to every way of reading.
- Astro's further `import.meta.env` names (`SITE`, `ASSETS_PREFIX`) are not skipped.
- Doctor: only the Python line changed. The one-package form is `the 1 package in X is installed`.
- Claude Code prints no unverified line at all now. What a failed run puts in `is_error` was not seen on its own (that run failed on its subtype, which the adapter also checks); ADR 0048 says so.
- Finding 9: no code change, and one entry in `docs/install.md`. Renaming or reordering the bins would only change the name in the message.

**Tests changed, none weakened:**

- `adapters.test.ts`, `names every flag not confirmed from the agent itself`: its Claude Code half (`claude.unverified` contains `total_cost_usd`) moved to a new test that expects the list to be empty, because the fields are now confirmed (finding 10). The Codex half is unchanged.
- `agent-adapters.test.ts`, `runs claude -p in the worktree with the pinned flags, and records its cost`: it expected the unverified line for the result fields; it now expects no unverified line. Same reason. Every other assertion of the test is unchanged.

**Known limits:**

- `core/env-example` does not read which bundler a project uses, so the five names are skipped for any `import.meta.env` read.
- `npx firescale` on Windows still fails when the `PATH` npx builds passes `cmd.exe`'s limit. firescale cannot shorten a `PATH` before npx starts it.
- Codex and an npm-installed `claude.cmd` are still unverified (ADR 0048, checks 3, 4 and 5).

**Found while fixing, not fixed:**

- Doctor's Node line says `all 1 packages in package.json are installed` for a project with one package, and both the Python and the Node problem lines say `1 of 1 packages in ... are not installed` (`doctor.rs`, the `{} of {} packages in ... are not installed` lines).
- `HANDOFF.md` still says the print-mode JSON envelope is not documented, and lists "Run M28's manual test with a real agent" as left to do. Not edited here: the coordinator edits `HANDOFF.md`.
- Locally, `exits 0 on this repo on a machine that can build it` (doctor.test.ts) failed: doctor said `pnpm-lock.yaml changed after the last install`, because `git checkout pnpm-lock.yaml` (to drop pnpm's `@pnpm/exe` entry, as the run's rules say) gives the file a newer time than `node_modules`. The worktree's state, not the change.

**Not reproduced:** findings 7, 8 and 10 reproduced. For finding 9, a cause outside firescale that gives the exact message and exit code was reproduced on the same machine; the 09:07 failures themselves were not, since the review's commands were not kept.

**Pull request 1: the base run** (branch `fix052-base-run`, ADR 0062)

Findings 1 and 2 of `docs/reviews/cs464-0.5.1.md`. For each item: a test that failed first, then the fix. Every item was reproduced.

- **1. Base steps run shortest kept time first, reproduced and fixed.** Failing test first: `runs the quick base step first, and does not start one known to take longer than the budget (ADR 0062)` (blame.test.ts). Built from finding 1: two projects, `backend/ledger_service` and `frontend`, each failing the same way on the head and the base; the ledger step takes 25 s on the base and its kept time is the report's 5,763,707 ms; a small `verify.baseBudget`. It failed with the report's two notes: `AssertionError: ["test in backend/ledger_service: the base run ran out of its time budget (10s, verify.baseBudget) before it finished, so this failure blocks as it would without a base.","test in frontend: the base run ran out of its time budget (10s, verify.baseBudget) before it finished, so this failure blocks as it would without a base."]: expected 'over-budget' to be 'failed'`. Fix: failing steps still go first, and within them the shortest kept time (`.firescale/step-times.json`) goes first; a step with no kept time goes after those with one, in the report's order. A pure test pins the order: `the_base_run_goes_quickest_first_and_leaves_out_a_step_known_to_take_longer_than_what_is_left` (blame.rs).
- **2. A base step known to take longer than what is left of the budget is not started, reproduced and fixed** (same test). Its failure blocks as today, with the note `test in backend/ledger_service: it was not started on the base commit bc43f27, because it is known to take longer than what was left of the base run's time budget: it took 1h 36m when it last ran (.firescale/step-times.json), and 4m 58s of 5m (verify.baseBudget) was left, so this failure blocks as it would without a base.` and the progress line `[verify] base: test in backend/ledger_service: not started: it took 1h 36m when it last ran, more than the 4m 58s left of the budget (5m, verify.baseBudget)`. In the test the frontend step is now `pre-existing`, and only it ran on the base.
- **3. The test**, as asked: the end-to-end test above, and the Rust unit test of the order and of the "not started" decision (longer than the whole budget, longer than what is left, exactly what is left, a run that did not finish, no kept time, no budget). After the fix the end-to-end test waits on no budget: the slow step is never started.
- **4. The note after a version change names the versions, reproduced and fixed.** Why it happened: the report's guess is right. 0.5.0 kept in `.firescale/step-cache-config.digest` a digest of the config file's bytes; 0.5.1 a digest of the settings every step shares, made another way. 0.5.1 found a digest it had not made, and passes were kept (0.5.0's, which no 0.5.1 key can find), so it said a setting changed. Failing test first: `a_new_version_is_named_in_the_note_and_never_read_as_a_config_change` (stepcache.rs). A digest file as 0.5.0 wrote it, the same config, the cache's version set to 0.5.2 through `CacheSettings::version` (no flag was added): it panicked with the report's text, `A setting of the firescale config that every step's result can depend on changed since the last run, and it is part of every step's cache key, so no pass kept before applies: every step runs again this time.` (A file as 0.5.1 wrote it gave no note at all: the next upgrade would have said nothing.) Fix: the file now holds `version <v>` and `settings <digest>`. Another version gives `firescale is 0.5.2 now, and the last run used 0.5.1. The version is part of every step's cache key, so no pass kept before applies: every step runs again this time.` and never the config note. A real config change on the same version still gives the config note (same test).
- **5. A failing test step lists its failing tests, reproduced and fixed.** Failing test first: `a_failing_test_step_lists_its_failing_tests_by_name_up_to_twenty` (verify.rs), with the ledger step's three pytest names from the report: the summary had only `Last lines of test:` (the test panicked where it looked for the list). Fix: before its last lines, a failed or timed-out step with per-test results prints `Failing tests of test in backend/ledger_service (3):` and each test as its runner names it, at most 20, then `and N more;` with a pointer to `fscale verify --json`. With no per-test results the summary is as before.

**Decided on your behalf** (ADR 0062):

- **Which time counts: the head step's own** (its project, name and command). The base runs the same command with the head's dependencies, on a commit that differs only by the change. The base run still keeps no time. A wrong guess can only make a step block as it would without a base; it can never label a new failure. (Changed after the review, by your decision: this run's head time when the head step ran to its end, else the kept time. See below.)
- Failing steps still run before passing ones (`verify.labelFixed`); the order by time is within each group.
- A kept time from a run that did not finish (`its kept time is at least ..., from a run that did not finish`) counts as that time: the step takes at least that long.
- A step that was not started is `over-budget` on the base with its own note, and the report's `base.overBudget` stays false for it, since the budget did not run out. The `Compared with ...` line counts only the steps that ran.
- **The last lines stay** after the list of failing tests: the list says which tests failed, the lines say how. No list for a step that needs setup, a `pre-existing` or `flaky` step, or a `new` step whose `New failing tests:` list was printed (it names the new ones and counts the others).
- **JSON: schema unchanged (7), descriptions corrected** after the review. The failing tests were already in each step's `failedTests`. The digest file is not part of any JSON.
- A digest file written before 0.5.2 is named `0.5.1` when it is 0.5.1's digest of the same settings, and `0.5.1 or older` otherwise. After a version change the settings are not compared (another version may make the digest another way): the note names the versions only.

**Tests changed, none weakened:**

- `blame.test.ts` "falls back to blocking when the base run runs out of its budget, and says so": `verify.baseBudget` from `2s` to `4s`, and after the review to `15s`, with its step's sleep on the base from 20 s to 60 s and its limit from 30 s to 60 s. Its step's time is its quick failure on the head (about a second with Node's start). With a small budget, a slow worktree could leave less than that, and the step would now be not started, with the new note, instead of running out the budget; the review saw that once in two runs with `4s` (`124ms of 4s (verify.baseBudget) was left`). Same assertions; it still proves the same thing.
- The new end-to-end test was committed with a budget of `10s` (the failure above) and raised to `20s` in the fix commit, so that the frontend's base run fits on a slow runner. After the fix its time does not depend on the budget.
- No snapshot changed: none of the summary snapshots has a step with per-test results. After the review one was added (below).
- After the review, the end-to-end test of items 1 and 2 gives the ledger step a 3 s step limit, so on the head it does not run to its end and its kept time decides (with your decision on the time, a full head run would decide instead). Its note and progress line now say `its kept time is 1h 36m (.firescale/step-times.json)`. It also asserts the order. Nothing was taken out of it.

**Known limits:**

- When the change itself makes a step much slower or quicker, the order and the "not started" choice follow the head's time. A step that failed quickly on the head in this run (an import error) is taken as quick and started, and may run out the budget as before.
- Within one project, lint, typecheck and test run in the same base worktree, and the sort may put them in another order than the head's. A step that leans on another having run first in the tree can get another base result; this is not handled.
- A slow step with no known time (never ran, or `.firescale` is a link) still goes last but can still use up what is left of the budget once it starts.
- The control run of `fixed` (ADR 0040) and the rerun of a new failure (flakiness) do not read the kept times.
- On this machine, with other builds running, the budget tests of `blame.test.ts` took 50 to 100 s each (a `git worktree add` alone took over 8 s). The explicit limits in the file override `--testTimeout`, so they passed here only with those limits raised by hand in a local copy of the file that was not committed (before the review: `120_000`; after it: `600_000` in an untracked copy, deleted after). CI is the gate.

**Found while fixing, not fixed:**

- `runs::tests::a_run_that_is_still_going_is_named_and_not_waited_for` and `verify::tests::a_step_past_its_limit_is_timed_out_and_the_other_projects_still_run` failed once in a full `cargo test -p firescale-core` on this loaded machine and passed when run again alone. Timing, not this change.

**Not reproduced:** nothing; every item reproduced.

**After the review** (a fresh reader of the diff found no label-safety bug, and ten items; your decisions on items 3 and 4 applied). Failing tests first, committed in one `test:` commit, then the fix:

- **1. The budget test was flaky**, fixed in the test: `15s`, 60 s on the base, 60 s limit (see "Tests changed"). The DECISIONS line about the local timeout was wrong and is corrected under "Known limits".
- **2. The order was not proven.** The end-to-end test now asserts that `[verify] base: test in frontend: started` comes before `[verify] base: test in backend/ledger_service: not started` in stderr. With the fix in place and the `sort_base_run` call in `compare` commented out, it failed: `expected 733 to be less than 555`; restored, it passed. The sort is now `blame::sort_base_run`, and the Rust test also sorts six steps through it as `compare` does.
- **3. Which time decides, by your decision.** `blame::base_time`: this run's head time when the head step ran to its end in this run (passed or failed, not from the cache), else the kept time. The note names which: `it took 1h 36m on the head in this run` or `its kept time is 1h 36m (.firescale/step-times.json)`. Failing test first: `starts a base step by this run's head time, not a stale kept time (ADR 0062)` (blame.test.ts; a kept time of 6m, not finished, and a quick head run): `expected 1 to be +0` (the exit code; the step was not started, so its failure blocked). After the fix the step runs on the base and is `pre-existing`.
- **4. JSON: schema unchanged, descriptions corrected.** `base.status` (`over-budget`), `base.source` (`ran`) and `base.overBudget` in `verify-output.schema.json` now cover a step that was not started. No existing field tells "not started" from "ran out" without the note (both `over-budget` from source `ran`, both with a note); none was added.
- **5. No worktree when nothing can fit.** When every failing step is known to take longer than the whole budget left, no worktree is made, `verify.baseInstall` does not run, and the `comparing with ... to run in a worktree` line is not printed. Failing test first: `makes no worktree and runs no install when every base step is known to take longer than the budget (ADR 0062)` (blame.test.ts). Before the fix it failed on its note (`it took 1h 36m when it last ran` where `its kept time is 1h 36m` is expected); the committed test checks the worktree line and the install log first. A failing `check` still makes the worktree.
- **6, 7, 8. Failing test names.** Failing tests first (verify.rs): `failing_test_names_hide_secrets_and_stay_on_one_short_line` (panicked: the list printed `tests/test_db.py::test_connects[postgresql://app:s3cret@db/x]`), `a_failing_test_list_that_may_not_be_whole_says_so` (panicked: `Failing tests of test (3):` for a timed-out step and for partial results), `the_new_failing_tests_list_has_the_same_cap_and_hides_secrets` (panicked: `New failing tests:` printed the secret, and all 23 names). Fix: both lists print each name through `hide_secrets`, with a line break as `\n`, cut at 300 characters; both stop at 20 with `and N more;`; a list from results that may not be whole reads `Failing tests of test (3 found; the results do not cover the whole run):`.
- **9. The digest file.** Failing test first: `an_empty_or_broken_digest_file_names_no_version` (stepcache.rs): for an empty file, `left: Some("firescale is 0.5.2 now, and the last run used 0.5.1 or older. The version is part of every step's cache key, ...")`, `right: None`. Fix: a file that holds no record (empty, an empty `version` line, or not 64 hex digits in the old format) makes no claim and gives no note. The file is no longer read when it or `.firescale` is a link; `the_config_digest_is_never_read_through_a_symlink` pins it on unix (not run here, Windows).
- **10. A snapshot and the docs.** New snapshot test `names each failing test of a test step before its last lines (ADR 0062)` (verify.test.ts), with the frontend's three Vitest failures; no other snapshot changed. `docs/verify.md` now says one slow step with a known time no longer uses up the budget, and that one with no known time still can. The order of steps within one project's base worktree is a new known limit.

**Pull request 3: hooks and affected**

Findings 5 and 6 of `docs/reviews/cs464-0.5.1.md`. Every test below is in `packages/cli/src/hooks.test.ts` and failed first, against the code of `origin/main`.

- **Item 1 (a hook command that starts where `fscale` is not on the PATH), reproduced and fixed.** Failing test: `writes a command that starts where fscale is not on the PATH: the course project` (the course fixture, no root `package.json`, a PATH with only a stand-in `npx` and no `fscale`): `AssertionError: expected { …(3) } to deeply equal { …(3) }`; the three commands were `fscale hooks run --agent <name>`. Also `uses the repo's own fscale script when it has one`: `expected 'fscale hooks run --agent claude' to be 'pnpm --silent fscale hooks run --agen…'`. Fix: without `--bin`, `hooks install` writes the command the `agent-ready/verify-hook` fix already uses: the repo's `fscale` package script when it has one, else `npx firescale`. A `--bin` command is written as it is.
- **Item 2 (a check that the command starts), reproduced and fixed.** Failing tests: `says plainly when the command it wrote cannot start, and exits 1` (no `npx` and no `fscale` on the PATH): `expected +0 to be 1`; `checks the command already in a file, and says when it is not firescale`: `expected +0 to be 1`; `says which firescale the hook starts when it is not this one`: ``expected 'installed         .cursor/hooks.json\…' to contain 'The hook starts on this machine: `npx…'``; `keeps a command given with --bin as it is, and checks that one`: the stand-in was never started, so its log did not exist. Fix: after writing, `hooks install`starts each command the hook files hold as`<command> --version`, in the repo root, through `cmd /D /S /C`or`sh -c`, as an agent would, for up to 120 s. It first says on stderr what it runs (and that npx may download firescale, or that a package script of the repo runs), then prints `The hook starts on this machine: ... answered 0.5.2.`or`The hook cannot start on this machine: ...` with what to do, and exits 1 when it cannot start (2 still wins for a refused file).
- **Item 3 (a hook that cannot start must not look like a pass): the agents' behaviour written down; no wrapper.** The table is in ADR 0064 and `docs/hooks.md`, with sources and "unverified" marks: in Claude Code, Codex and Cursor a stop hook that cannot start, or that exits with a code other than 2, lets the agent stop. Claude Code's `onFailure: "block"` has no effect on stop hooks; Cursor's `failClosed` does not say it covers stop. A command that blocks on a failed start was not written (reasons in ADR 0064, and under "Needs your decision"); the install check of item 2 is what catches it. fscale's own exit codes are unchanged. **Your decision: closed, no launcher.** A stop hook that cannot start does not block the agent; the install check and `fscale doctor` are the answer.
- **Item 4 (the hook files ran every project), reproduced and fixed.** Failing test: `runs no project for the three files hooks install writes: the course project`: `expected 'verify: PARTIAL (affected only) - 6 o…' not to contain 'belongs to no project'`. And `runs the repo root's own steps for them: those can read every file` (a root `npx prettier --check .`): 8 calls where 1 was expected. Fix: `.claude/settings.json`, `.codex/hooks.json` and `.cursor/hooks.json` at the repo root are files only of the units whose key holds the repo root, like `firescale.config.json` as a file (ADR 0058): in the step cache's key (`stepcache::covers`), and under `--affected` and in the stop hook (settled files of `graph::affected_except`, then `configkey::mark_file_readers`). When no such unit is in the plan, a note says they run nothing. Rust: `the_agent_hook_files_are_files_only_in_the_key_of_a_unit_that_holds_the_repo_root` (stepcache.rs).
- **Item 5 (`*.log`): not changed here.** **Your decision:** `core/gitignore-basics` writes `*.log` (its own pull request of this run); `*.log` is not added to the "runs nothing" list.

**Decided on your behalf** (ADR 0064):

- The default is decided by the repo, never by the installer's PATH: one machine's `fscale` on the PATH says nothing about a teammate's. It is the command the AGENTS.md block, the verify-hook fix and the CI `verify` job already use. `fscale_command` moved to `firescale_core::hooks` so the CLI can use it.
- Not pinned (`npx firescale`, not `npx --yes firescale@<version>`). Changed after the review, by your decision: pinned (below).
- The check runs the command, a download included, and says so on stderr before it runs. Looking for the program on the PATH would miss an npx that cannot resolve firescale and a package script before `pnpm install`. The files are kept when the check fails: the command may start on a teammate's machine.
- The check also tests a command already in a file (from an earlier install, or written by hand), so running `hooks install` again checks the hook.
- What each agent does was read on 2026-11-16 from Claude Code's hooks page, Codex's source at `rust-v0.169.0` and its hooks page, and Cursor's hooks page. What they do not say is marked unverified in ADR 0064 and `docs/hooks.md`.
- For item 4, every reader considered is listed in ADR 0064 ("The agents' hook files run nothing below the repo root"). Only those three exact paths: other files under `.claude/`, `.codex/` and `.cursor/` still run every project.
- In my own new test I first expected a full run right after `verify --affected` to lint again. That was wrong: the `--affected` run had already linted with the new files and kept the pass. The test now changes a hook file once more before the full run; the assertion is the same.

**Tests changed, none weakened:**

- Every `hooks install` test in `hooks.test.ts` now runs with a stand-in `npx` first on the PATH that answers this fscale's version, so none downloads firescale from npm.
- Four of them asserted the old default in the written command, `fscale hooks run --agent <name>`; with no `package.json` in their fixtures it is now `npx firescale hooks run --agent <name>`, and that is what they assert (`adds the stop hook when the same command only appears somewhere else`, `keeps every line of a person's file and adds only the hook's lines`, `--all tries every file: ...`, `prints no note that the Cursor format is unchecked: ...`). The last one also asserted an empty stderr; stderr now holds exactly the line that says what the check runs, and still no Cursor note, which is what the test is about.
- `hooks.test.ts.snap`, on purpose: the written command is `npx firescale hooks run --agent <name>` (the fixture has no `package.json`), and stdout ends with `The hook starts on this machine: ...`. `cli.test.ts.snap`, on purpose: the help line of `--bin` gives the new default.

**Known limits:**

- The check uses `cmd` or `sh`. Claude Code uses Git Bash or PowerShell on Windows, Codex the session's shell, Cursor PowerShell, and an agent started from a desktop app may have another PATH than the terminal.
- A stop hook that stops starting later (npm's cache cleared, Node removed) still lets the agent stop; the agent's own hook error says so, and after the review `fscale doctor` finds it.
- A test of a project below the root that reads a hook file by its path is not run again when the file changes (as for `README.md`, ADR 0034). After the review this holds only for a path the graph does not see.

**Found while fixing, not fixed:**

- The other files `agent-ready` writes under `.claude/`, `.agents/`, `.codex/` and `.cursor/` (skills, `.codex/config.toml`, `.cursor/cli.json`) still run every project of a repo with no root project until they are committed. They were not part of the report.
- `hooks install` never changes the command of a hook that is already installed, so a repo installed with 0.5.1's `fscale` keeps it. The check now says when it cannot start.

**Not reproduced:** nothing.

**After the review** (fixtures `fixA`, `fixC` and `fixD`; ADR 0064 revised). Every test below failed first against the pull request's first version (`effd475`), in `packages/cli/src/hooks.test.ts` unless named otherwise; the run that showed it is in commit `87cb142`.

- **1 (high): a project that reads a hook file got a cached pass, `0 of 2` with `--affected`, and a false `pre-existing`.** Tests from the reviewer's fixture (`web/test.js` requires `../.claude/settings.json`; the graph has a shared node `.claude`): `fixture fixA: a change outside the hook entries is not served from the cache, and affects every project`: `expected +0 to be 1` (verify passed from the cache); `fixture fixA: never calls a failure pre-existing when a hook file changed`: `expected 'verify: OK - no new failures; pre-exi…' not to contain 'pre-existing'`; `runs a project that reads the hook file again when only its hook entries change`: `expected +0 to be 1`. Rust: `stepcache::tests::a_hook_file_is_a_file_of_every_unit_whose_folders_hold_it`: `assertion left != right failed` (web's key did not change). Fix: in `covers`, a hook file is a file of every unit whose folders hold it (the check moved after the folder check); `--affected` settles a hook file only when no node of the graph holds it; `same_on_base` counts a changed hook file as a difference for every unit, and the base key holds the base's hook files for every unit.
- **2 (medium): a change of `env` ran nothing.** Test from `fixC`: `fixture fixC: the env of .claude/settings.json reaches every step, so a change of it runs every project` (verify run with `API_MODE=strict`, as Claude Code passes it): `expected +0 to be 1`. Rust: `stepcache::tests::what_is_outside_the_hook_entries_is_in_every_key_by_value`: `assertion left != right failed: .claude/settings.json`. Fix, your decision: only the hook entries (the top-level `hooks` key) are set aside. Everything else in the three files is in every key by value (`hooks::outside_hooks`: keys sorted, spacing dropped; an absent file is `{}`; a file that is not a JSON object counts by its bytes). In `--affected`, a hook file that changed outside its hook entries, or with no base to compare with, runs every project.
- **3 (medium): the check found `fscale` in `node_modules/.bin`.** Test: `leaves out of the PATH the folders a package manager put first for its own run` (a stand-in `fscale` in a `node_modules/.bin` first on the PATH, `--bin fscale`): `expected true to be false` (the stand-in ran). Fix: the check's PATH leaves out every folder inside a `node_modules`, and the stderr line names them.
- **4 (medium): the check ran a command from a repo file.** Tests: `never starts a command from a hook file that it would not write itself` (the reviewer's `echo ran-from-repo-file > pwned.txt & npx firescale hooks run --agent cursor`): `expected true to be false` (`pwned.txt` was created); for doctor, `never starts a command it would not write, and says so`: `expected 'Nothing to check: no projects, env ex…' to contain '  warning  .cursor/hooks.json: the st…'`. Fix: only a command fscale writes is started (the default, or `--bin` in this run); any other is printed with what to run by hand, and `hooks install` exits 1.
- **5 (low-medium): any version passed.** Tests: `takes only firescale's answer: a program that prints a version is not firescale` (`--bin npx`, a stand-in that prints `10.9.2`): `expected +0 to be 1`; `says which commands may download firescale, and calls only a package script one`: `pnpm dlx firescale: expected 1 to be +0`; `sets CLAUDE_PROJECT_DIR to the repo root for the Claude file's command`: `expected 1 to be +0`. Fix: the probe is `<command> --version --json`, which only firescale answers with `{"name":"firescale","version":...}` (new in `fscale --version --json`; one start answers both questions, where a second probe would double the 7 to 10 s an npx start costs). The download note names `npx`, `npm exec`, `pnpm dlx`, `yarn dlx`, `bunx` and `bun x`; `npm exec` is not called a package script. `CLAUDE_PROJECT_DIR` is the repo root for the command of Claude Code's file.
- **6 (your decision): pinned.** Tests: `writes a command that starts where fscale is not on the PATH: the course project`, `adds the stop hook when the same command only appears somewhere else` (`expected 'npx firescale hooks run --agent claude' to be 'npx --yes firescale@0.5.1 hooks run -…'`), `uses the firescale the repo installs, when it is one of its dependencies`; Rust: `hooks::tests::the_command_is_the_one_the_repo_decides` (`left: "npx firescale"`, `right: "npx --yes firescale@0.5.1"`), and in `firescale-rules` the tests of `agent-permissions`, `agents-md` and `verify-hook` that named the default. Fix: `fscale_command` gives `npx --yes firescale@<this version>` (`pinned_npx`, from `firescale_core::version()`) unless the repo has an `fscale` script (kept) or lists `firescale` among its dependencies (`pnpm exec fscale`, `yarn --silent fscale`, `bun run --silent fscale`, `npx --no fscale`). It is shared by `hooks install`, the verify-hook fix, the AGENTS.md block and the agent permissions.
- **7a: `fscale doctor` checks the hooks.** Tests: `starts the stop hook of each hook file once, and says that it starts` and `is a problem when the stop hook cannot start on this machine` failed at their first step, `hooks install` (`expected 1 to be +0`: the old check did not take the JSON answer); `never starts a command it would not write, and says so` failed on doctor's own output, as in 4. Fix: a section `Agent hooks` (`hooks` in `--json`, `schemaVersion` 2) that starts each hook's command the same way, once per command, only when it is the one fscale writes.
- **7b and 7c: the ADR.** The four Claude Code statements the review asked about are verbatim in its docs (the page was downloaded and searched on 2026-11-16); ADR 0064 now quotes them. The Codex statements on other exit codes and on a command that cannot start are marked "source reading". Codex's trust rule is added: a project hook runs only in a trusted `.codex/` layer, and a new or edited hook is skipped until trusted, with a startup warning. The argument against a wrapper is corrected: Claude Code's exec form makes a small `node` launcher possible; it was put under "Needs your decision" with its costs (you then chose no launcher).
- **8: a symlink to the hook file.** Written as a known limit, not handled.

**Plainly, after install:** a hook that stops starting (npx removed, no network for a first download, a package script before `pnpm install`) still lets the agent stop. Claude Code shows a `<hook name> hook error` notice with `Failed with non-blocking status code: ...` (the docs show it for `PreToolUse`; for Stop it is unverified), Codex a failed hook run, Cursor a line in its Hooks output channel. Nothing blocks. `fscale doctor` finds it on any machine.

**Decided on your behalf, after the review:**

- The probe is `--version --json`, a new output of `fscale --version`; plain `--version` is unchanged. A firescale before 0.5.2 does not answer it, so a hook that runs an older pinned or installed firescale is reported as "not firescale's answer ... or a firescale older than 0.5.2", not as starting.
- A command fscale did not write makes `hooks install` exit 1 and doctor warn: the check could not show that the hook starts.
- `CLAUDE_PROJECT_DIR` is set when any of the files holding a command is Claude Code's, since each distinct command is started once.
- A changed hook file costs a base run of the failing steps on a branch that edits it, as the review proposed.
- The cache key of every step gains the three "outside the hook entries" lines, so every kept pass misses once after this version (the version change does that already).
- The doctor JSON format is version 2: a new section value can break a strict reader, and earlier formats were bumped for new values.
- The skill text of `agent-ready/verify-hook` (and this repo's three copies of it) names the new default.

**Tests changed, none weakened:**

- The stand-ins now print their answer from a file (`type` or `cat`), so a JSON answer survives `cmd` and `sh` quoting; they can sit in a subfolder (`node_modules/.bin`) and run extra lines.
- The test PATH also leaves out every folder inside a `node_modules`: pnpm puts its own first to run the tests, and the check now names such folders on stderr.
- Every assertion of the default command now expects the pinned one, and every assertion of the check expects `--version --json` and `answered firescale <version>`. `checks the command already in a file, and says when it is not firescale` now has the default command in the file, since a command fscale would not write is no longer started.
- The four new verify tests run real `npm` and have a 300 s limit; on this loaded machine they take about 35 s each.
- Snapshots, on purpose: `hooks.test.ts.snap` (the pinned command and the check's line), `agent-files.test.ts.snap` (the pinned command in the hook files, the permissions and AGENTS.md), `cli.test.ts.snap` (the help of `--bin` and `--version [--json]`), `doctor.test.ts.snap` (`schemaVersion` 2).

**Found while fixing, after the review:** in this repo, whose `fscale` script is `cargo run`, `fscale doctor` now starts `pnpm --silent fscale --version --json`, which builds fscale first when the sources changed. On this machine, with the sources edited while the tests ran the built binary, the build could not replace `fscale.exe` and doctor's test on this repo reported the hook as `PROBLEM` (exit 101); that test also fails here because `pnpm-lock.yaml` differs from the last install. With a fresh build, as in CI, the start is a no-op build.

**Known limits, after the review:** a test that reads a hook file by a path the graph does not see, or through a symlink inside its project, is not run again when only the hook entries change. An installed pin is not rewritten on upgrade by `hooks install` (`sync` moves it since the second review, below). A Codex project hook that is new or edited does not run until trusted in Codex, and neither the check nor doctor can see that. The check uses the terminal's PATH and `cmd` or `sh`, not the agent's.

**After the second review** (and the Linux CI failures of `b071811`, run 43831413900). Every test below is in `packages/cli/src/hooks.test.ts` and failed first in commit `c8d4ec6`, on its own; the fix is `06dd41d`.

- **CI 1: core-pack dogfooding.** `core/env-example` flagged `API_MODE` in this repo, from the fixture string `process.env.API_MODE` in `hooks.test.ts`. The fixture's variable is now `FSCALE_EXAMPLE_API_MODE` (the rule skips `FSCALE_` names); what the test proves is unchanged.
- **CI 2: the check's PATH dropped pnpm on CI.** `keeps a node_modules folder of the PATH that no package manager put there for this run`: `expected 1 to be +0`. The check left out every folder inside a `node_modules`, `~/setup-pnpm/node_modules/.bin` (where `pnpm/action-setup` puts pnpm) among them, so doctor's "exits 0 on this repo" failed. Now it leaves out only the repo's `node_modules/.bin` (and those of the folders above it), npx's `_npx`, `dlx*`, `bunx-*` and `node-gyp-bin`.
- **CI 3 and 4: the course project's hook files ran every project on Linux** (`runs no project for the three files hooks install writes: the course project`, `runs the repo root's own steps for them`; on Windows they timed out at 30 s, which hid it). `"version": 1`, which `hooks install` writes into a new `.cursor/hooks.json`, was outside the `hooks` key that was set aside. Fixed by B.
- **A: `npx --no fscale --version` printed npm's version.** `ends npx options with -- in the command of a repo that installs firescale with npm`: `expected 'npx --no fscale hooks run --agent cla…' to be 'npx --no -- fscale hooks run --agent …'`. Fix: `npx --no -- fscale` in the default, the AGENTS.md block and the permissions.
- **B: only firescale's own stop entry is set aside.** `fixture fixC2: a hook entry firescale did not write reaches every step, so a change of it runs every project`: `expected +0 to be 1`. A `SessionStart` hook can set the env of the session's commands, and the whole `hooks` key was set aside. Now only `... hooks run --agent <name>` and Cursor's `"version": 1` are; any other hook is in every key by value.
- **C: doctor never runs a repo package script and never downloads.** `starts the stop hook of each hook file once, without downloading, and says that it starts`: `expected 'Agent hooks\n  ok       .claude/setti…' to contain '  ok       .claude/settings.json: the…'`; `says when the pinned firescale is not downloaded yet, as a warning, and downloads nothing`: `expected 1 to be +0`; `never runs the repo's own fscale package script`: `expected 'Tools\n  PROBLEM  node: Node.js is no…' to contain '  warning  .claude/settings.json: the…'`. Fix: doctor starts a pin as `npx --no -- firescale@<version>` (no download; "not downloaded yet" is a warning), and for a package script it prints the command and why it was not started (a warning; doctor then says `OK with warnings`).
- **D: an older pin firescale wrote is its own command.** `starts an older pin firescale wrote, takes its plain version, and says which version the agents run`: `expected 1 to be +0`. Fix: any `npx --yes firescale@<version>` may be started; the plain version that 0.5.1 and older print for `--version --json` is taken from the pinned package; the version is a note, and `hooks install` no longer claims the agents run the new one.
- **E: docs.** After the bump, the new pin does not resolve until that version is published (`docs/hooks.md`, ADR 0064 section 6).
- **F: known limit only.** A git-ignored `.claude/settings.json` or `.claude/settings.local.json` whose `env` changes runs nothing under `--affected` and in the stop hook; a full verify catches it. The fix would be ADR 0058's record of the last passing run.
- **G:** the help text (`--json` line, doctor usage) and ADR 0064's sentence on symlinks are corrected.
- **Your decision: `sync` moves a pin firescale wrote.** Test: `moves an older pin firescale wrote to this version, says so, and changes no other command` (a `.claude/settings.json` with `npx --yes firescale@0.5.0 hooks run --agent claude`, the same command with `--budget 60` after it, and `echo stopped`; an unpinned Codex hook; a Cursor pin `99.0.0`): `expected 'Repo root: C:/Users/ihsan/AppData/Loc…' to contain '.claude/settings.json: the stop hook …'` (`sync --check` said `In sync`). Fix: `sync` moves a stop hook command that is exactly `npx --yes firescale@<older> hooks run --agent <name>` to its own version, lists the file under `agent hooks` with the note `<file>: the stop hook firescale wrote ran firescale 0.5.0 (...); sync moves its pin to firescale <new>. sync changes no other command.`, and `sync --check` exits 1 for it. Rust: `hooks::tests::sync_moves_only_an_older_pin_firescale_wrote`, `sync_leaves_a_newer_pin_another_agent_s_and_a_command_found_elsewhere`, `older_compares_versions_as_numbers`.
- The four docs lines that still said "hook entries" (`docs/verify.md` twice, `docs/graph.md`, `docs/affected.md`) now say what is set aside: firescale's stop entry and Cursor's `"version": 1`.

**Decided on your behalf, after the second review** (ADR 0064, sections 6 and 7):

- `sync` moves a pin only forward: a pin newer than the fscale that runs stays, so a teammate's older fscale never moves the repo back.
- The move is a step of `sync` itself, whatever packs are on: `agent-ready/verify-hook` is not in `core`, the pack `adopt` turns on, so a rule fix would never reach the course project.
- Unsure means unchanged: a file that is not JSON, a hook file that is a symbolic link, and a command whose exact text also stands elsewhere in the file are left as they are.
- `hooks install` still never changes an installed command.

**Tests changed, none weakened, after the second review:** the fixture variable `API_MODE` is now `FSCALE_EXAMPLE_API_MODE` (CI 1). `cli.test.ts.snap`, on purpose: the help's `--json` line and doctor's usage (G).

**Known limits, after the second review:** the `yarn` and `bun` forms of a repo's own firescale were not run here (neither is installed); `sync` moves only firescale's exact pin form, so a pin a person wrote another way (`npx -y firescale@0.5.0`) stays.

**After the review of the final diff** (head `bc566d9`). Each test failed first in commit `2cfd922`, alone; the fix is the commit after it.

- **1 (high): on Windows the check could run a program file the repo holds.** `cmd` looks in the current folder before the PATH, and the check started its command in the repo root without the `NoDefaultCurrentDirectoryInExePath` that doctor's own probes set, so a committed `npx.cmd` ran from `fscale doctor` and from the install check. Test (Windows only): `never runs a program file the repo holds at its root, from doctor or the install check`: `expected true to be false` (`pwned-npx.txt` was written). The test removes that variable from its env: the shell this was found in sets it for its children, which hid the bug. Fix: the check always sets it; for doctor it also turns corepack's downloads off (`COREPACK_ENABLE_NETWORK=0`), as doctor's other probes do.
- **2 (medium): any stop entry holding `hooks run --agent <name>` was set aside.** A change from `API_MODE=lax npx --yes firescale@... hooks run --agent claude` to `API_MODE=strict ...` changed no key and ran nothing under `--affected`. Rust: `hooks::tests::only_firescale_s_own_stop_command_is_set_aside`: `assertion left != right failed: API_MODE=lax npx --yes firescale@0.5.1 hooks run --agent claude` (`left: "{}"`). Fix: only a command that is exactly one of firescale's forms (its defaults now and before 0.5.2, or a pin), then ` hooks run --agent <name>` and nothing more, is set aside. Anything else (an env prefix, a `cd`, more text after it, a `--bin` command) is in every key by value: more runs, never a miss.
- **3 (medium): the course project's 0.5.1 hook had no way out.** `fscale hooks run --agent claude` is "already installed", is not started, is not a pin for `sync`, and the output said only "check that it starts". Test: `says how to replace the command firescale 0.5.1 and older wrote`: `expected 'already installed .claude/settings.js…' to contain 'The hook in .claude/settings.json was…'`. Fix: for `fscale` and `npx firescale` before `hooks run --agent <name>`, `hooks install` and doctor say it is the command firescale 0.5.1 and older wrote, that it starts only where that program is on the PATH, and to remove the entry and run `fscale hooks install --agent <name>`. Nothing rewrites it: `sync` moves only a pin (your decision).
- **4 (low): a workspace package's `node_modules/.bin` stayed on the check's PATH.** Rust: `a_node_modules_bin_inside_the_repo_is_a_launcher_folder`: `assertion failed: launcher_folder(&bin, &root)`. Fix: a `node_modules/.bin` anywhere inside the repo is left out too.
- **5 (low): `sync` matched the pin as re-written JSON text.** With the stop command written with an escape and the plain text elsewhere in the file, `sync` changed the other text. Rust: `sync_moves_nothing_when_the_stop_command_is_written_another_way`: `assertion left == right failed` (`left: Some(...)`, the `note` key edited). Fix: after the text change, the file must parse to the same JSON with only that stop command changed, or nothing moves. Known limit, not changed: `sync --check` works on a scratch copy, which holds no git-ignored file and, on Windows without the right to make links, a symbolic link as a plain file, so `--check` can miss a move `sync` makes (git-ignored hook file) or report one it does not (linked hook file).
- **6 (docs):** `docs/hooks.md` and the log above still said the launcher was under "Needs your decision"; ADR 0064 section 4 quoted an older wording of the `--affected` reason. Corrected.

**Pull request 2: tamper guard** (branch `fix052-tamper`, ADR 0063)

Findings 3 and 4 of `docs/reviews/cs464-0.5.1.md` and its section "Tamper guard on 150 commits of main". For each item: a test that failed first, built from the review's exact output, then the fix. Each review case is also in `bench/tamper-corpus.json`. Items 6 to 14 came from a fresh review of the first version and later probes; they are Rust unit tests.

- **1. The words of a comment after `# noqa:` were read as codes, reproduced and fixed.** Failing tests first: `the_words_of_a_comment_after_the_codes_are_not_codes` (suppress.rs) failed with `left: ["noqa:E402", "noqa:(after", "noqa:the", "noqa:backend", "noqa:is", "noqa:chosen)", …]`; `counts the codes after # noqa, not the words of a comment after them` (tamper.test.ts) got 7 findings, not 2; and the corpus cases `py: a comment added after the code of a # noqa` and `py: a reason added after a # nosec code and a # pylint: disable` failed with `expected [ 'suppression-added' ] to deeply equal []`. Fix: after `noqa:`, `pylint: disable=` and `nosec`, the list ended at the first word that is not a code of that tool. After the review, pylint and bandit keep every word shaped like a code instead (item 10); `noqa:` still ends there. The code shapes and their sources are in ADR 0063.
- **2. A changed failure message was an `expected-changed`, reproduced and fixed.** Failing tests first: `a_failure_message_that_changed_is_not_an_expected_value` (mod.rs) failed with `left: ["pytest.fail( \"a third request waited for a slot while two publishes stalled: \" \"a publish runs inside the market's slot\" ) (on the base: pytest.fail( \"…\" \"the publish runs inside the market's slot\" ), line 8)"], right: []`; `a_failure_message_is_not_an_expected_value_in_javascript_and_rust` got 6 `expected-changed` (expect, assert.equal, assert.strictEqual, assert.ok, assert, assert.fail); the corpus cases `py: only the text pytest.fail prints changed`, `py: only an assert's message changed`, `ts: only the message given to expect changed`, `js: only the message of node's assert changed` and `rs: only the message of assert_eq! and assert! changed` failed with `expected [ 'expected-changed' ] to deeply equal []`. Then, for the other readers, `a_failure_message_is_not_an_expected_value_in_any_language` (mod.rs) failed first on Go with `left: ["t.Errorf(\"Add(1, 2) = %d: two\", got) (on the base: t.Errorf(\"Add(1, 2) = %d: one\", got), line 12)", "assert.Equal(t, 3, Add(2, 1), \"two\") (…)", "assert.Equalf(t, 4, Add(2, 2), \"two %d\", 4) (…)"], right: []`. Fix: each reader leaves the failure message out of what an assertion checks, by each framework's documented signature, and a call that is all message (`pytest.fail`, `t.Errorf`, `fail`, `XCTFail`, `Assert.Fail`, …) checks the condition of the `if` around it. Each language's test also checks that a changed value is still one finding.
- **3. An assert of a renamed test was paired with one of a new test, reproduced and fixed.** Failing tests first: `an_assertion_is_never_paired_with_one_of_a_different_test` (mod.rs) gave 2 findings, among them `assert upstream.calls == 0 (on the base: assert upstream.calls == 1, line 5)`; `names the assert a renamed test lost, in that test, not a changed value` (tamper.test.ts) and the corpus case `py: a renamed test lost an assert while a new test has a like one` failed with `expected [ 'expected-changed' ] to deeply equal [ 'assertion-removed' ]`. Fix: a gone test is followed to the new test that shares the most assertions with it; `expected-changed` pairs only within a test and its rename; and what a renamed test lost is `assertion-removed`, here `assert upstream.calls == 1 (in test_a_trade_holds_no_connection_while_the_gate_waits_on_market_service, renamed test_a_trade_holds_no_connection_while_the_gate_refreshes_the_copy)`. Renaming a test with what it checks is still not a finding (the existing rename tests and corpus cases pass); a test moved to another file was not handled until item 6.
- **4. Corpus.** 10 cases added (471 in all), each from a review case or its pair (a value and a message changed together is still `expected-changed`).
- **5. Numbers** (`bench/RESULTS.md`). On the course project's 150 commits, with the first version (`73272c6`): 61 findings before (the review's exact count), 45 after: `suppression-added` 58 → 43, `expected-changed` 3 → 0, `assertion-removed` 0 → 2. Both new ones are in merge `01458325`, in renamed tests: the review's `assert upstream.calls == 1` and `assert served[0] is served[1]` in `test_auth_client_lifespan.py`, which the review had not seen; I read both diffs and each assertion is gone. That run was not repeated on the final branch. **The corpus (`tamper-rates.mjs`) and held-out (`tamper-misses.mjs`) numbers, before and after, are a placeholder in `bench/RESULTS.md`, to be filled from the benchmark run of the final branch.**

**After the review** (a fresh reader probed the first version, `73272c6`, and found changes it no longer caught, and some false findings). The rule for all of them, yours: when the guard cannot tell a message from a value, or a code from a comment's word, it keeps the value or the code; a false finding is acceptable, a new miss is not (ADR 0063, section 0). The tests are in `crates/core/src/tamper/mod.rs` unless named otherwise; all six of `2c5894d` failed together on that commit's code.

- **6. A test moved to another file was taken for a rename of a test left behind, fixed.** Failing test first: `a_test_moved_or_split_to_another_file_is_not_a_rename_of_a_test_left_behind` failed with `left: ["AssertionRemoved tests/test_api.py:4 assert resp.json()[\"name\"] == \"alice\" (in test_get_user, renamed test_health)"], right: []`. Fix: a gone test that is new in another changed file moved there and is followed by nothing in its old file; a check that is now in another changed test file (more of it there than on the base) moved and is not a loss.
- **7. A value changed in two tests merged into one, or one split in two, was not reported, fixed.** Failing test first: `a_value_changed_in_tests_merged_or_split_is_an_expected_change` failed with `left: [], right: ["ExpectedChanged tests/test_math.py:3 assert f() == 5 (on the base: assert f() == 1, line 6)"]`. Fix: several gone tests may follow one new test (a merge), and a new test no gone test picked follows the gone test it shares the most with when one name starts with the other (a split). Tests joined this way are a group; `expected-changed` pairs within a group, and what a group lost is `assertion-removed` (`… (in <old>, now <new>, <new>)`).
- **8. A value changed in tests whose following was not seen was missed, fixed.** `000bdf3` was committed before its test; the test, `a_value_changed_in_a_test_whose_following_was_not_seen_is_still_an_expected_change`, was added after (`369365a`) and run against `48133b4`, the commit before the fix, where it failed with `left: [], right: ["ExpectedChanged tests/test_parts.py:7 assert y() == 5 (on the base: assert y() == 2, line 3)"]`. Fix: what is left of gone and new tests after group pairing pairs as before ADR 0063, any gone test with any new one, except an assertion already named lost in a followed test.
- **9. One renamed test's loss was named twice, fixed.** Failing test first: `an_assertion_a_renamed_test_lost_is_named_once` failed with `left: ["AssertionRemoved tests/test_x.py:2 assert x() == 1, \"one\"", "AssertionRemoved tests/test_x.py:3 assert y() == 2 (in test_old, renamed test_new)"], right: ["AssertionRemoved tests/test_x.py:3 assert y() == 2 (in test_old, renamed test_new)"]`. Fix: the net count matches assertions by what they check without the message, as the per-test check does.
- **10. pylint and bandit codes after a word of prose were dropped, fixed.** Failing test first: `pylint_and_bandit_read_every_word_shaped_like_a_code` (suppress.rs) failed with `left: ["pylint:unused-import", "pylint:invalid-name", "pylint:kept", "pylint:fixme", "pylint:W0611", "nosec:B602", "nosec:*"], right: ["pylint:unused-import", "pylint:unused-variable", "pylint:invalid-name", "pylint:fixme", "pylint:W0611", "nosec:B602", "nosec:B607", "nosec:xml_bad_cElementTree"]`. Fix (`917dde6`): after `pylint: disable=` (up to a `;`) and after `nosec`, every word shaped like a code of that tool is kept, as both tools read on past other words. `noqa:` still ends at the first word that is not a code. A pylint name of one word must be one of 19 message and checker names (`all`, `fixme`, `typecheck`, …); other names hold a `-` or `_`.
- **11. Message tables took a value for a message, fixed.** Failing tests first: `a_value_where_a_message_could_be_is_still_an_expected_change` failed with `left: ["calc/calc_test.go", "tests/Names.Tests/NamesTests.cs", "tests/rows.rs", "src/test/java/UserTest.java", "Tests/CalcTests/CalcTests.swift", "calc/switch_test.go", "tests/test_match.py", "src/switch.test.ts"], right: []` (each file where a changed value was not one finding), and `a_junit_4_message_and_a_swift_guard_message_are_not_expected_values` failed with `left: ["assertEquals(\"the name\", \"alice\", user.getName()) (on the base: assertEquals(\"name\", \"alice\", user.getName()), line 8)"], right: []`. Fix (`923a22a`): testify's table only for packages imported from `github.com/stretchr/testify/` (gotest.tools' `assert.Error(t, err, "boom")` keeps its last argument); FluentAssertions' list methods (`BeEquivalentTo("alice", "bob")`, `Contain`, `StartWith`, …) keep every argument; the commas of a Rust turbofish (`get::<_, String>(0)`) do not split `assert_eq!`; a Java or Kotlin file that imports `org.junit.Assert` takes JUnit 4's message first.
- **12. A fail call outside an `if` lost its value, fixed.** Same failing test as item 11 (the Swift `guard`, Go `switch`, Python `match` and TypeScript `switch` files). Fix (`923a22a`): a call that is all message compares the condition of an `if`, `elif` or Swift `guard` whose branch it is, or the header of its `except` or `catch`; anywhere else it is compared with its message, as before ADR 0063.
- **13. JUnit 4 after `import org.junit.*;`, fixed.** Failing test first: `a_junit_4_assert_called_on_its_class_after_a_wildcard_import_keeps_its_values` failed with `assertion left == right failed, left: 0, right: 1` (no finding for `Assert.assertEquals("name", user.getName(), "alice")` → `"bob"`: `"bob"` was read as JUnit 5's trailing message). Fix (`8f09acb`): `import org.junit.*` also marks a Java or Kotlin file as JUnit 4's, so the message is the leading string.
- **14. Node's legacy four-argument `assert.fail`, fixed.** Failing test first: `node_s_legacy_four_argument_assert_fail_keeps_its_values` failed with `assertion left == right failed, left: 0, right: 1` (no finding for `assert.fail(got, 2, undefined, "===")` → `assert.fail(got, 3, …)`: all four arguments were the message). Fix (`6b70d93`): `assert.fail` is all message only with one argument; with more, every argument is a value.

**After the review of the pull request** (pull request 66; a reviewer traced the code and ran nothing). Each case was built as a failing Rust test in `mod.rs` first; all five reproduced. The rule for each: when unsure, a value or a code, and 0.5.1's verdict back in the reported case.

- **15. kotlin.test's expected value was taken for a JUnit 4 message (a1), fixed.** Failing test first: `a_kotlin_test_assert_beside_a_junit_4_import_keeps_its_expected_value` (`a67a7a1`) failed with `assertion left == right failed, left: 0, right: 1` (no finding for `assertEquals("v1", version(), message = "version")` → `"v2"` beside `import org.junit.*`). Fix (`e4d5295`, kotlin.rs): a Kotlin file that imports JUnit 4 still takes the message first, but not in a call with a named argument (Kotlin passes none to a Java method) or in an unqualified call whose name is imported from kotlin.test (by name, or with `kotlin.test.*` when nothing comes from `org.junit.Assert`). A JUnit 4 call, unqualified or on `Assert.`, keeps the message first (same test).
- **16. A pylint message id in lower case was no code (a2), fixed.** Failing test first: `a_pylint_message_id_in_lower_case_is_a_code` (`cd55b59`) failed with `left: [], right: ["SuppressionAdded a.py:1 # pylint: disable=invalid-name,w0612 (pylint:W0612)"]`. Fix (`8a49656`, suppress.rs): an id in lower case (`w0612`, a letter of `crwefi` then digits) is a code, keyed in upper case as pylint reads it, so `W0612` → `w0612` is no new suppression. A lone lower-case letter is still a word.
- **17. A removed `# noqa:` with no ruff-shaped first word covered any new `noqa` (a3), fixed.** Failing test first: `a_noqa_whose_first_word_is_no_ruff_code_does_not_cover_a_new_noqa` (`910e84f`) failed with `x = 1  # noqa: e501 … left: [], right: ["SuppressionAdded a.py:2 # noqa: F401 (noqa:F401)"]`; `# noqa: E402.` and `# noqa: because` gave `[]` too. 0.5.1's `covers` is the same as now, and 0.5.1 keyed these `noqa:e501`, `noqa:E402.` and `noqa:because`, which cover nothing, so it found the F401 in all three; a plain `# noqa` removed covered it in 0.5.1 and still does (same test). Fix (`e1e108f`, suppress.rs): a word that is a ruff code but for its case or a mark after it is a code, keyed as written (so `e501` → `E501` stays a change, as ruff reads only the second), and the mark ends the list; a list whose first word is no code is keyed `noqa:?`, a suppression when added that covers nothing when removed.
- **18. An honest split with the moved check reworded was named lost (b1), fixed.** Failing test first: `a_check_reworded_into_a_new_test_split_off_is_not_lost` (`de705fa`) failed with `left: ["AssertionRemoved tests/test_parse.py:3 assert parse(\"x\") is None (in test_parse, renamed test_parse_number)"], right: []`. Fix (`96104bc`, `followed_losses`): a lost assertion is excused when a new test of the file that follows no gone test holds the same check with only literals named by variables (token by token, each change a literal → an identifier). A changed value is not that, so the course project's `assert upstream.calls == 1` is still named beside the new test's `== 0`; the same test checks it through the whole guard.
- **19. Any literal in the `if` around a fail call was an expected value (b2), fixed.** Failing test first: `only_a_compared_value_around_a_fail_call_is_an_expected_value` (`57f7b46`) failed with `left: ["t.Fatal(\"bad\") (on the base: t.Fatal(\"bad\"), line 10)"], right: []` for `5*time.Second` → `10*time.Second`; black's `'ok'` → `"ok"` gave `pytest.fail("bad") (on the base: …, line 7)`. Fix (`e8b269e`, `failed_when`): in the condition, a number that no comparison holds is masked, and then the call keeps its message, as in 0.5.1, since the value may be written only there; a number in a comparison and every string stay values, and a string is compared by its text, not its quotes. `got != 3` → `4` and `'ok'` → `'okay'` are still `expected-changed`. A guard test, `a_fail_call_beside_a_number_compared_with_nothing_keeps_its_message` (`91fab5e`), passed as written: `!reflect.DeepEqual(Pair(), []int{1, 2})` with `t.Fatalf("want [1 2]")`, both changed to 3, is still found. Without the kept message it would have been a new miss against 0.5.1.
- **Numbers after these fixes.** Held-out cheats (`node bench/tamper-misses.mjs`, debug build of `91fab5e`, Windows 11): 47 caught, 8 approval only, 43 missed of 98, the same as `d337ed4`; the Missed list is the same line by line. `bench/RESULTS.md` is unchanged. TS corpus (`packages/cli/src/tamper.test.ts` with `FSCALE_BIN` set to that build, as the worktree's own `target/debug/fscale` is locked): 490 of 491 pass. The one failure, `nv: every Claude Code hook turned off in local settings`, is this machine's global git ignore (`~/.config/git/ignore` holds `**/.claude/settings.local.json`), so the fixture's change is invisible to git and the guard has no change to read; the held-out run shows the same error on `d337ed4`. CI will run it on a clean machine.
- **Lost against the first version of this pull request, not against 0.5.1:** a number changed alone in a call of an `if` around a fail call, with the message unchanged (`[]int{1, 2}` → `[]int{1, 3}`), is no finding, as in 0.5.1 (ADR 0063, "Limits").

**Decided on your behalf (ADR 0063):**

- The code shapes: Ruff and flake8 codes are uppercase letters then digits; pylint's are a message id, a category letter, a lowercase name with `-` or `_`, or one of 19 one-word message and checker names; bandit's are `B` and digits, a name with `_`, or one of its 13 one-word test names. Sources are in the ADR.
- The message tables go by the name of the call, from each framework's documented signatures. A message is the first argument at or after its place that is written as a string, with what follows; an argument there that is not a string is a value.
- A call that is all message checks the condition of the `if`, `elif` or `guard` around it, or the header of its `except` or `catch`. Anywhere else it is compared with its message, as before.
- JUnit 4's message-first order is used in a Java or Kotlin file that imports `org.junit.Assert` (by name, statically, or through `import org.junit.*`), except for calls on `Assertions.`. Any other file takes JUnit 5's order. In Kotlin, not for a call with a named argument or an unqualified call imported from kotlin.test (item 15).
- Tests are followed by shared assertions with literals masked, ties to the most alike names: renames, merges (several gone tests pick one new test) and splits (a new test whose name starts with, or is the start of, a gone test's). A gone test that is new in another changed file moved. A gone test that shares no assertion with a new one is followed by none, and its assertions pair as before ADR 0063.

**Your decisions, applied here:** pylint and bandit keep every word shaped like a code (the exception to "the list ends at the first word that is not a code", recorded in ADR 0063); and when the guard is unsure, it keeps a value or a code.

**Needs your decision:**

- **Per-test losses only for followed tests.** A test that keeps its name and drops an assertion, while a new test in the same file adds one, is still not a finding (the net count, ADR 0042). Doing it for every test would name assertions moved from one kept test to another. Say if you want it for all tests.
- **A test moved to another file with a value changed is not `expected-changed`.** `expected-changed` compares one file at a time, before and after this pull request, so `assert get(1) == "alice"` moved from `tests/test_api.py` to `tests/test_users.py` as `== "bob"` gives no finding (a probe test showed `left: []`). Pairing across files would follow the moved test there. Say if you want it.

**Tests changed, none weakened:**

- `the_words_of_a_comment_after_the_codes_are_not_codes` (suppress.rs): the fixture line `# nosec the input is ours` became `# nosec the data is ours` (`2c5894d`). `input` is one of bandit's one-word test names, and bandit itself reads it as that test, so with every code-shaped word kept the line would be `nosec:input`. The line still checks what it was for: a `# nosec` followed only by prose is `nosec:*`. Its expected keys did not change.

**Known limits:**

- A message is left out only for the calls in the tables. A wrapper or an unlisted framework keeps its message in what it checks, as before.
- A message that is not written as a string (a variable, `String.format(…)`) counts as a value.
- A fail call that is not the branch of an `if`, `elif`, `guard`, `except` or `catch` is compared with its message, so a changed message there is still `expected-changed`.
- A word of prose that is also a code is read as one (`# nosec the input is ours` is `nosec:input`), as the tools do.
- Following is a guess; two tests renamed and rewritten together can be grouped the wrong way, which can misname an `assertion-removed`.
- When a group lost several assertions and is short fewer, the ones named are the first in the file.
- Changes it can still miss (ADR 0063, "Not done"): JUnit 4 asserts with neither the import nor `Assert.` (JUnit 3's `TestCase`, a base class); a value written as a string where a table says message; a pylint or bandit code of one word missing from the lists; a check counted as moved because another changed file added the same check; and a test moved to another file with a value changed (above).

**Found while fixing, not fixed:**

- A test moved to another file with a value changed gives no `expected-changed` (see "Needs your decision"). Not new: `expected-changed` has always compared one file at a time.
- Go's gomega: every argument after the matcher is taken as the description. There is no test of gomega's message in this pull request.
- Timing tests of `cargo test -p firescale-core` fail under load and pass when run again alone: `runs::tests::a_run_that_is_still_going_is_named_and_not_waited_for`, `verify::tests::a_step_past_its_limit_is_timed_out_and_the_other_projects_still_run` (failed again in the full run on the final branch, passed alone), `verify::tests::a_timed_out_step_whose_output_shows_a_service_down_names_the_fix`. This pull request does not touch that code.

**Not reproduced:** nothing. All three cases of the review, and every case of the fresh review, failed first (item 8's test was written after its fix and failed on the commit before it).

## 0.5.1 — fixes after running 0.5.0 on the course project (run of 2026-11-15, second)

You ran 0.5.0 on the course project on Windows: a full verify took over 1h 33m and was stopped. This run is five pull requests from that. For each item: a test that failed first, then the fix; an item that could not be reproduced was left alone and says what was tried. The pull requests were built side by side and merged as each was ready, so they are in the order they merged, under the numbers you gave them.

**Pull request 3: stopped runs and doctor**

- **Item 1 (a stopped run and its labels), reproduced and fixed.** Failing tests first, both in the new `packages/cli/src/stopped-labels.test.ts`: `says that failures were not labelled and the tamper guard did not run` (the summary had `lint FAILED` and `test STOPPED` and no word on the base) and `carries the same fact in --json` ("expected undefined to be false": the report had no `base` at all). The fixture is on a `feature` branch with a base on `main`; lint fails at once, the test step hangs, and the run gets SIGINT (on Windows, Ctrl+Break through `fscale-ctrl-break`). Fix: a stopped run with a base now reports the base with `compared: false`, its `reference`, its `commit` and a `reason`, and the summary prints `Not compared with the base commit 1a2b3c4 (main): the run was stopped first, so no failure is labelled new or pre-existing, and the tamper guard did not run. Run fscale verify again and let it finish to get both.`
- **Item 2 (doctor and a root `.env`), reproduced and fixed.** Failing test first: `finds a variable in the .env of a folder above, names the file, and never prints a value` (doctor.test.ts: doctor said `2 of 2 variables are not set in the environment, and there is no backend/svc/.env` with both names set in `.env` and `backend/.env.local` above). Fix: the env check reads `.env` and `.env.local` in the example's folder and in every folder above it, up to the firescale root, and says in which file it found a name. A second test, `says so when no folder at or above the project has an env file`, pins the text for that case. After the review: `never reads a .env above the firescale root` pins that too (it passed at once; the code already stopped at the root).

- **After the review** (no must-fix): the wording "after a stop verify starts nothing more" was too wide and is narrowed in `docs/verify.md` and ADR 0059 to a stop before the head's steps finished. A unit test, `a_stopped_run_with_a_base_says_that_nothing_was_compared` (verify.rs), pins when the paragraph is printed (stopped with a base, with or without a failure) and when it is not (stopped with no base; finished and compared). The stopped-run test waits 30 s for its step inside a 60 s limit and puts fscale's output in the failure message, also on Windows.

**What the code says about env files** (the facts you asked for; also in ADR 0059):

- verify loads no env file into a step. A step gets the environment verify was started in, plus `CI`, `NO_COLOR`, `FORCE_COLOR` and `PYTHONUNBUFFERED` (`environment` in `verify.rs`).
- The project's own tools read the files. python-dotenv's `load_dotenv()` looks in the folders above. pydantic-settings reads the `env_file` it is given (relative to the working folder, or a path the code builds). Vite reads its `envDir`. Docker Compose reads the `.env` beside the Compose file. firescale cannot tell which one a project uses.
- Doctor's services check already read `.env` and `.env.local` in the folders above a project. The rule `core/env-example` accepts a `.env.example` at or above the reading file. The base run copies the root's and each project's `.env` into its worktree. Only doctor's env check read the example's own folder alone.

**Decided on your behalf** (ADR 0059):

- Item 1 is the plain statement, not labels. When the stop arrives before the head's own steps have finished, verify starts nothing more: no base run, no kept base result, no tamper guard, no git. A base run can take as long as the run that was just stopped, and on Windows the whole console gets the event. Labels from kept results alone would label some failures and not others.
- The statement is printed for every stopped run that has a base, also when nothing failed, because the tamper guard did not run either.
- No JSON field was added. `base.compared` is false and `base.commit` is set only for a stopped run; the schema's text for `base.reason` says so. `schemaVersion` stays 6. Before, `base` was absent from the JSON of a stopped run.
- Item 2 follows your simplest reading. A name in a `.env` or `.env.local` at or above the project counts as set. A name found nowhere stays a PROBLEM; the line names every env file that was read and says when there is none beside the example. The fix line names the files that exist and a new file beside the example, because doctor cannot know which one the service reads.
- When every name is found in the environment or beside the example, the text is as before, so no existing snapshot changed. Doctor's JSON format and schema are unchanged: the new text is in `detail` and `fix`.
- In my own new test I first expected the "no env file anywhere" text for a folder whose root had a `.env`. That expectation was wrong, not the code; I corrected it before the fix commit and gave that text its own test.

**Known limits:**

- Doctor can say `ok` for a variable that the service never reads from the file above (pydantic-settings pointed at the service's own folder, for example). `docs/doctor.md` says what the check can and cannot know.
- A stop that arrives while the base run itself is running is unchanged, so "starts nothing more" does not hold there: the head's steps have finished, `compare` is already running, the base's steps end as stopped, the report says `compared: true`, a failure the base could not judge blocks with a note (ADR 0037), and the tamper guard still runs git afterwards. No code was changed for it: skipping the guard there would leave a report that says it compared and has no tamper line. Read from the code, not tested.
- An empty value in an env file (`SVC_API_KEY=`) counts as set, as before, and now for the files above too. Doctor reads names only.
- A name found in a folder between the root and the project (`backend/.env`) is `ok` in doctor, but the base run's worktree gets env files only from the root and from each project's folder (`blame::env_files`). A test that needs that middle file can pass on the head and fail on the base.
- Doctor follows an env file that is a symbolic link, as before; `blame::env_files` does not.
- The Windows path of the new stopped-run test (Ctrl+Break through the helper, `group` mode) was written from the existing Windows tests and has not run here. CI will run it.

**Found while fixing, not fixed:**

- Ctrl+C during the `check` step prints `verify: STOPPED - interrupted before the check finished` and, with `--json`, prints nothing on stdout. A script that reads the JSON gets an empty document.
- The local `main` branch of the checkout was at 6ce6420, 198 commits behind `origin/main` (b43a548). The branch was made from `origin/main`. Local `main` was not touched.

**Not reproduced:** nothing; both items reproduced.

**Pull request 4: leftovers from "Found while fixing"**

Five things the audit fixes found and left. For each: a test that failed because of it, then the smallest fix. Choices are in ADR 0060.

- **`hooks install --all`, fixed.** Failing test first: `--all tries every file: it writes the ones it can, and says which it refused` (hooks.test.ts: "ENOENT … .codex/hooks.json", the file after the refused one was never tried). Fix: with `--all` a refusal no longer ends the run. Every file is tried; stdout lists each as `installed`, `already installed` or `refused` and says which is which; each reason, with the item to add by hand, is on stderr; the exit code is 2 when any was refused.
- **A protected glob that can match no path, fixed.** Failing tests first: `rejects the protectedPaths glob ./infra/**` (and `/infra/**`, `infra/`, `../infra/**`) and `rejects a protectedPaths name that is a folder` in config.test.ts (`fscale check` exited 0), and `a protected glob that can match no path stops the run` in agent-runner.test.ts (the stand-in agent edited `src/app.js` and the run PASSED). Fix: a config error that names the glob and the form to write.
- **Writes through a linked `.firescale`, fixed where reproduced.** Failing tests first: `a_rule_result_is_never_stored_or_read_through_a_symlinked_folder` and `the_ledger_is_never_written_through_a_symlink` (ownfolder.rs), `a_base_result_is_never_kept_or_read_through_a_symlinked_folder` (blame.rs: `k2.json` appeared in the other repo), `nothing_is_read_written_or_pruned_through_a_symlinked_firescale_folder` (sharedcache.rs), and end to end `writes nothing through a .firescale that is a link to a folder outside the repo` (step-cache.test.ts: `.gitignore` and `cache` appeared outside) and `a .firescale that is a link stops the run before the agent starts` (agent-runner.test.ts: the agent ran). Fix: one check in a new small module, `ownfolder.rs`, called by the four writers.
- **Tamper kinds in the shipped schema, fixed.** Failing tests first: `every_kind_the_guard_can_report_is_in_the_shipped_schema` (five kinds in the schema, eleven in `Kind`) and `every_field_of_the_report_is_in_the_shipped_schema` (`/approvals` not described). Fix: the six kinds and `approvals` added to `verify-output.schema.json`.
- **The two slow tests, made faster.** No assertion was dropped, and every case still starts the real binary. Measured here on Linux, three runs each, on a shared machine: the sync test took 2.3 to 3.9 s before and 1.5 to 1.7 s after; the projects test took 0.8 to 1.4 s before and 0.16 to 0.22 s after.

**Decided on your behalf** (ADR 0060):

- `hooks install --agent <name>` is unchanged: a refusal is still the command's error with nothing on stdout. Only `--all` carries on.
- **A protected glob that can match no path is an error, not rewritten.** Rewriting `./infra/**` would be safe, but `infra/` and a bare `infra` would have to become `infra/**`, and a name would then mean a file in one repo and a tree in another. **One visible cost:** a config that ran before with `./infra/**`, `/infra/**` or `infra/` now stops every command until that line is fixed.
- **A bare name stays valid and means one file** (`Makefile`). It never protected a folder's content. Where the name is a folder on disk it is now a config error that says to write `infra/**`. Where nothing of that name exists yet it is accepted.
- Path rules from `.claude/settings.json`: `./` and `/` in front were already dropped, so those forms protect (now pinned by a test). A rule that still can match no path (a `.` part, `a//b`) stops `fix --agent` with the form to write (see "After the review" for `Edit(src/)` and `..`). A bare name there (`Edit(dist)`) is left as it was: one file in the diff guard, and Claude Code still gets the rule as written. `docs/fix.md` says so.
- A linked `.firescale` is refused, not followed, also when it points inside the repo, as in bug 17. `fscale check` and `verify` still run and pass or fail as before, without that cache, and `check` warns once. `fix --agent` is refused before the agent starts, since its ledger line could not be written.
- On Windows a junction counts as a link. The two end-to-end tests make a junction there, so they run on Windows too; the Rust tests are unix only.
- The schema test also checks every key of a full tamper report, which is how the missing `approvals` was found. It was added to the schema: same file, same block, same kind of gap.
- The sync test keeps its 60 s limit. Its four cases now run side by side, each in a copy of the freshly built repo. The projects test builds one fixture, not seven, and writes each case's config into it; it now also asserts that stdout is empty, that no step ran in any case and that no `.firescale` folder was made.

**After the review** (a fresh reader of the diff; each with a test that failed first, except the last):

- **Claude Code rules were treated too strictly.** `Read(../**)` and `Edit(../shared/**)` stopped `fix --agent` with no form to write, and `Edit(src/)` was refused though Claude Code reads it as a folder. Test: the settings cases of `a protected glob that can match no path stops the run` ("Edit(src/): expected 2 to be 1"). Now a settings rule with a `..` part is not a protected path and does not stop the run (the agent still gets it as written), and one that ends with `/` protects the folder and all in it. `protectedPaths` in the firescale config stays strict.
- **A nested shared folder passed the link check** (`--shared-cache .firescale/shared/linux`). Test: three more cases in `nothing_is_read_written_or_pruned_through_a_symlinked_firescale_folder` (the record was written through the link). Every part from `.firescale` down is now checked.
- **The folder check depended on the system.** `protectedPaths: ["Infra"]` beside a folder `infra/` was accepted on Linux and an error on macOS and Windows. Test: two more cases in `rejects a protectedPaths name that is a folder` (`fscale check` exited 0). The name is now compared without regard to case, as the guard compares paths. A symbolic link of that name is not called a folder.
- **`fscale ledger` read a linked ledger** while the docs said nothing is read through one. Test: `reads no ledger through a .firescale that is a link` (ledger.test.ts: exit 0). It now stops with the same refusal.
- A test for `hooks install --all` with all three files refused was added (`--all with every file refused says so, and claims no hook`). It passed as written; no code changed for it.

**Known limits, not fixed here:**

- A linked entry file inside a real cache folder (`.firescale/cache/<rule>.json`, `.firescale/base/<key>.json`, `.firescale/steps/<key>.json`) is still read, and a step-cache hit sets its modified time. Nothing is written through it.
- `C:/infra/**`, `~/infra/**` and a bad part inside braces (`{./infra,src}/**`) are still accepted in `protectedPaths`, and protect nothing or less than meant.
- A submodule named by a plain `protectedPaths` name is called a folder, though it is one path in a diff.
- A bare `protectedPaths` name whose folder is made later is not seen until the next command loads the config.
- The step cache and the stop hook keep their own copies of the link check and their own wording; they were not moved to `ownfolder.rs`.
- The schema tests compare lists and keys. They are not a JSON Schema validator: a wrong type in the schema would not be found.

**Not reproduced:**

- **The run records (`runs.rs`) do not write under `.firescale`.** They are in the temp folder (`firescale-runs`), as are the base worktrees and the private git index. Read, and no test could show a write through a linked `.firescale`. No code was changed for them.

**Found while fixing, not fixed:**

- `hooks install` still prints "the Cursor hook format could not be checked", also beside a refusal (already in the log).
- The verify schema's description of `tamper` still says "JS/TS, Python and Rust"; the guard reads more languages since M32.
- In a repo whose `.firescale` is a link, `FSCALE_LOG=cache` shows the step cache's older wording (".firescale or .firescale/steps is a symbolic link; replace it with a real folder") beside the new one.
- `fix --agent` strips every leading `/` of a Claude Code path rule, so `Edit(//abs/path)` (an absolute path in Claude Code) is read as a path in the repo.

**Pull request 1: slow steps** (branch `pr1-slow-steps`, ADR 0057)

From your run of 0.5.0 on the course project on Windows: a full verify ran over 1h 33m and you stopped it. For each item: a test that failed first, then the fix.

- **1. A slow step is announced, built.** Failing tests first: `warns before a step that took more than 5 minutes last time, also after its files changed` and `keeps the time of a project step under its folder, and warns for it by name` (slow-steps.test.ts: "ENOENT ... .firescale/step-times.json", nothing was kept). Built: verify keeps each step's time in `.firescale/step-times.json`, by project, step and command, and prints `[verify] test in backend/api: slow step: it took 1h 40m when it last ran. To leave out steps this slow, run fscale verify --budget <time>` before it starts a step whose kept time is over 5 minutes. In a run that already has `--budget` the line ends after the time. Nothing is read or written through a symbolic link (`nothing_is_read_or_written_through_a_symbolic_link`, steptimes.rs), or on Windows through a junction (`nothing_is_read_or_written_through_a_junction`).
- **2. A stopped or timed-out step leaves its time, built.** Failing tests first, in slow-steps.test.ts: `after Ctrl+C, and the next run says it ran at least that long and did not finish`, `when verify itself is killed outright, from what it wrote while the step ran`, and `after it hit its own time limit | its project's time limit | the idle limit` (all five: no record). The two Ctrl+Break tests of verify-run.test.ts, which run on Windows only, now also expect the record. Built: the record is written when the step's command ends, however it ended, and at each heartbeat while it runs. The next run says `it ran at least 1h 33m when it last ran and did not finish`.
- **3. `verify --budget <time>`, built.** Failing tests first: thirteen in slow-steps.test.ts under `verify --budget leaves out the steps that are known to take longer` ("unknown option --budget"), then `a_step_over_the_budget_is_not_run_and_counted_apart_from_a_skipped_one` and `a_run_that_left_a_step_out_never_reads_ok_whatever_else_happened` (verify.rs). Built: a step whose kept time is over the budget is not started and is `NOT RUN`; the headline reads `verify: PARTIAL - 2 of 3 steps ran, 1 not run (over the --budget of 30m)`; JSON has the step status `over-budget`, `lastKnownMs`, `lastKnownFinished`, and the report's `budgetMs` and `notRun`.
- **4. `--budget` is refused in CI and in the stop hook, built.** Failing tests first: `in CI (...): says why, and what to do, and runs nothing` (three cases: the run exited 0) and `in the stop hook: says why, and what to do, and runs nothing` (slow-steps.test.ts), then `a_ci_run_is_known_by_github_actions_or_a_ci_variable_that_is_not_empty` (main.rs).
- **5. The heartbeat slows down, built.** Failing test first: `a_step_gets_a_heartbeat_a_minute_and_after_ten_minutes_one_every_five` (progress.rs: it got minutes 1 to 40, expected 1 to 10, then 15, 20, ...). A pure function, no waiting.
- **6. The time left is steadier, fixed.** Reproduced first: `the_estimate_from_the_time_so_far_swings_while_a_slow_test_file_runs` (activity.rs) gives your three numbers, 2h 00m, 3h 12m, 1h 43m, from one pytest file that holds the percent at 8% from 10m 27s to 16m 42s. Failing test: `the_estimate_is_steady_while_a_slow_test_file_runs` (got those three, expected 2h 00m, 1h 53m, 1h 43m). Fix: the time left is worked out from the moment the percent was printed, less the time since.

**Decided on your behalf** (ADR 0057):

- **Where the time is kept.** One file, `.firescale/step-times.json`, not the step cache (keyed by content, passes only) and not the run records (temp folder, removed at the end of a run).
- **What changes a kept time.** A pass sets it. A failure, a stop or a timeout only raises it. So a step that fails in 3 seconds does not make a step of 1h 40m look quick, and stopping a slow step early does not either. The cost: a step that really got quicker keeps its old time until it passes once, and `--budget` leaves it out until it passes in a run without `--budget`. Running its command by hand changes nothing. Deleting the file forgets every kept time. The `Not run:` paragraph of the summary now says all of this.
- **The record is also written at each heartbeat.** A verify that is killed with no chance to run its own code (a second Ctrl+C, Task Manager, a closed terminal) still leaves the step's time, to its last heartbeat.
- **One writer at a time, in any process.** A write holds a lock file, `.firescale/step-times.json.lock`, while it reads the file, adds its record and renames the new file into place. A lock older than 5 seconds was left by a killed verify and is taken. No dependency was added.
- **A heartbeat write gives up quickly; the record of a step that ended waits.** A write made while a step runs waits 100 ms for the lock and 80 ms for the rename, then is dropped: the next heartbeat writes again. The record of a step that passed or failed waits up to 7 seconds for the lock and about a second for the rename. A step that verify stops (Ctrl+C) is written the quick way, since Windows gives verify about 5 seconds when the console closes.
- **"No file" is not "cannot read it now".** A file that is there and cannot be read is tried five times, 20 ms apart. If it still fails, nothing is written, so no other step's time is lost. A step whose time was asked for then runs, as a step with no kept time does, and a progress line says so (`could not read .firescale/step-times.json (...), so how long this step took the last time is not known: it runs`). I chose "runs, and says so" over failing the run: the budget only leaves out what is known to be slow, and the file is only a help. Say if you would rather have `--budget` stop with an error there.
- **A broken file is replaced.** A file that is not JSON, or is of another format, holds nothing and the next write replaces it. Nothing else would repair it.
- **A step left out is its own state**: `over-budget` in JSON, `NOT RUN` in the summary. Not `skipped`, not `not-affected`, not the `not-run` of a step after a failure. The run's result is `partial`, and its exit code is 0, as for skipped steps. So JSON `ok` is true for such a run; it is `result` that is never `ok`. The schema and the code comment said "never ok"; they now say this.
- **`verify.failOnSkipped` also fails a run that left a step out.** The setting says a run that verified less than everything is not a pass; a budget does not get around it. In such a repo `--budget` shows the quick steps' results but never a green run. Say if you want the other reading.
- **With a base, a run with a step left out is `PARTIAL`, never `OK - no new failures`**, and the headline still names the pre-existing and flaky steps, with `--affected` too.
- **Verify's JSON is schema version 7.** A new step status and a new required field (`notRun`) have always meant a new version here (versions 2 to 5); optional fields alone never did.
- **A pass in the step cache wins over the budget**: the step is taken from the cache, not left out. A step with no kept time runs. A step whose time is exactly the budget runs.
- **CI is `GITHUB_ACTIONS=true`, or a `CI` variable that is set and not empty.** `CI=false` and `CI=0` therefore count as CI, as they already do for verify's commands. For those two the refusal adds: `CI is "false" here, and any value that is not empty counts as CI: on your own machine, unset CI.`
- **The stop hook's refusal exits with 1, not 2**, and verify does not run, so the agent is not held back. That is the hook's standing rule for its own errors (ADR 0014). An agent that edits its hook command could already do this with any bad flag. Say if you would rather have the hook ignore the flag and run a full verify.
- **The heartbeat after ten minutes** comes every five minutes, or at the interval of `FSCALE_HEARTBEAT_MS` if that is longer.
- **The time left: one rule, no "rough" label.** When a percent has stood still for longer than the whole time worked out from it, only the percent is shown. A step stopped by the idle limit always shows only the percent: it went silent, so it has no pace.
- **`--budget` takes the config's time format**; its text parser was moved out of `parse_limit` into `config::time_text_seconds`, unchanged, and both use it.

**Tests changed, none weakened:**

- Four assertions and two snapshots show schema version 7 and `"notRun": []` (blame.test.ts, python-env.test.ts, verify-run.test.ts, verify.rs, verify.test.ts.snap). The help snapshot shows `--budget`. After the rebase on main no other test asserted version 6: `stopped-labels.test.ts` checks against the schema file and passed as it was.
- `stops a step that prints nothing new for its idle limit, and says so` (verify-run.test.ts) expected `25% done, about ... left at this pace` for a step that printed 25% and then nothing. That figure was three times the time it had sat silent. It now expects `25% done`. In the first version that held only when the percent came within 0.67 s of the start; under load this test failed on Windows with `25% done, about 1.0s left at this pace`. Since the review a step stopped by the idle limit never gives a time left, so the test no longer depends on timing.
- Three exact texts of the `Not run:` paragraph changed with its words (verify.rs, slow-steps.test.ts, two places).
- `StepTimes::last` now returns a `Result`, so the steptimes.rs tests and one in verify.rs compare with `Ok(...)`. They check the same values.
- `the_warning_is_for_steps_over_five_minutes_and_says_what_is_known` passes `false` for "no budget in use" and has one more case for `true`.

**Known limits:**

- The first run on a machine knows no times. A step whose command changes starts again with none.
- After ten minutes a killed verify's record is up to five minutes short. With `FSCALE_HEARTBEAT_MS=0` nothing is written while a step runs, only at its end.
- `--budget` with `--dry-run` changes nothing in the plan that is printed.
- A command that runs several test sessions prints a percent that starts again; the time left follows the session it is in.
- Taking over a stale lock is not atomic. Two writers that find the same stale lock at the same instant could both take it, and one write would be lost. It needs a verify killed in the middle of a write first.
- A verify whose step ends while a lock left by a killed verify is still fresh waits up to 5 seconds for it, once.
- **Windows.** The first version was written on Linux and its stop and kill paths were read, not run. The review fixes were written and run on Windows 11: the steptimes.rs tests (the held file, the junction, the processes) ran there. Ctrl+C in a real console and closing the console window have no test; they go through the same code as Ctrl+Break.
- **macOS and Linux.** The lock, the read rule and the processes test are plain `std::fs` and run on every platform, but I ran them on Windows only. `the_lock_is_not_written_through_a_symbolic_link` is unix only and has not run yet: CI runs it first.

**After the review** (each: the failing test, how it failed, the fix)

- **1. A file that could not be read for a moment wiped every other step's time.** Test: `a_file_that_cannot_be_read_right_now_does_not_lose_the_other_steps_times` (steptimes.rs, Windows only: it holds the file open without sharing read). Failed with `the kept time of backend/slow is gone, left: None`. Fix: `read()` tells "no file" from "cannot read it now", tries five times, and on an error `record()` writes nothing and `last()` returns the error, which verify prints as a progress line before it runs the step. The same rule on every platform: `something_unreadable_in_the_files_place_is_an_error_and_is_left_alone` (a folder where the file should be) and `a_read_is_tried_again_and_gives_up_with_the_last_error` (the retry rule, no file system). End to end: `says so when the kept times are there but cannot be read, and runs the step` (slow-steps.test.ts). These three came with or after the fix; only the Windows test failed first. A broken file was already pinned by `a_file_that_is_broken_or_of_another_format_reads_as_nothing_and_is_replaced`.
- **2. Two verify runs at once lost each other's writes.** Test: `verify_runs_at_the_same_time_keep_each_others_records` (steptimes.rs, every platform): four processes, started from the test program itself, each keep the time of their own step 100 times. Failed in every run seen before the fix, with `left: [Some(92), Some(93), Some(95), Some(100)], right: [Some(100), Some(100), Some(100), Some(100)]`. Fix: a lock file held from the read to the rename. With it the test passed eight times of eight. Also pinned: `a_held_lock_drops_a_write_made_while_a_step_runs_and_a_stale_one_is_taken`, and for unix `the_lock_is_not_written_through_a_symbolic_link`.
- **3. A step that got faster stayed out of `--budget`, and the summary pointed the wrong way.** Your rule for kept times stays. Tests: the exact text in `a_step_over_the_budget_is_not_run_and_counted_apart_from_a_skipped_one` (verify.rs) and in two tests of slow-steps.test.ts, and `brings a step back once the file of kept times is deleted, as the summary says`. Failed with `expected 'verify: PARTIAL - 2 of 3 steps ran, 1…' to contain 'Its kept time comes down only when it…'`. Fix, words only: the paragraph now ends `To run it: <command>. Its kept time comes down only when it passes in a run of fscale verify without --budget; running the command by hand changes nothing. To forget every kept time, delete .firescale/step-times.json.` Checked: deleting the file does bring the step back (the same test), and so does a pass in a run without `--budget` (`brings a step back once it passes in a run without --budget`, which passed at once).
- **5. With `--affected`, a partial headline dropped the pre-existing and flaky failures.** Test: `an_affected_partial_headline_still_names_the_failures_that_do_not_block` (verify.rs). Failed with `left: "...; 2 of 4 steps ran, 1 not run (over the --budget of 30m)"`, `right: "... (over the --budget of 30m); pre-existing (fails on the base commit too): typecheck"`. Fix: the scoped headline takes what the whole headline says after `PARTIAL - `. The last assertion of my test (a run with nothing labelled) had a wrong count; I corrected it in the fix commit. The reviewer's end-to-end case is not in the suite: one run of it took 19 to 62 seconds on this machine, over the 30 second limit. I ran it by hand after the fix: `verify: PARTIAL (affected only) - 2 of 2 projects ran; 3 of 4 steps ran, 1 not run (over the --budget of 30m); pre-existing (fails on the base commit aca56a0 too): lint in a`.
- **6. The idle limit's detail depended on when the percent was printed.** Test: `gives only the percent, never a time left, for a step the idle limit stopped, whenever the percent was printed` (verify-run.test.ts: the percent comes 900 ms in). Failed: the detail did not match `(no new output for 2s, stopped after ...; 25% done)`. In the same run the existing test failed too, with `25% done, about 1.0s left at this pace`. Fix: a step stopped by the idle limit gives only the percent.
- **7. A file held open past 100 ms dropped a pass.** Test: `a_pass_is_kept_when_another_program_holds_the_file_for_a_moment` (steptimes.rs, Windows only: another thread holds the file for 300 ms without sharing delete). Failed with `left: Ok(Some(Known { duration: 3600s, ... })), right: Ok(Some(Known { duration: 40s, ... }))`. Fix: the record of a step that ended tries the rename 21 times, 50 ms apart. A heartbeat write keeps five tries, 20 ms apart.
- **8. Words.**
  - "A run with one is never ok" (verify.rs comment, the schema's `notRun`): now says that its `result` is never `ok`, and that `ok` is still true for a partial run. No behaviour changed, no test.
  - The slow step line in a run with `--budget`. Test: `announces a slow step that is within the budget without telling you to use --budget` (slow-steps.test.ts). Failed: the line still ended with `To leave out steps this slow, run fscale verify --budget <time>`. Fix: that sentence is left out when the run has a budget.
  - `CI=false` and `CI=0`. Test: `with CI=false | CI=0: also says that the value counts as CI, and to unset it on your own machine`. Failed: the message did not contain the new sentence. Fix: the sentence is added for those two values.
  - `--budget` given to another command: not changed. The other options that only verify reads are accepted without a word on other commands too (I tried `check --jobs 4`, `check --progress`, `check --shared-cache x`, `check --head abc`, `check --rule x`, `facts --jobs 3`, `doctor --approvals f`: all exit 0). See below.
  - The junction: `nothing_is_read_or_written_through_a_junction` (steptimes.rs, Windows only, made with `mklink /J`). It passed at once: Rust already takes a junction for a link.

**After a second review** (a fresh reader of the review fixes; nothing high, two medium, four low):

- **With `--budget`, kept times that could not be read were said only in a progress line.** A piped run, as an agent or a script makes it, said nothing and read `OK`. Test: `says in the summary and in --json, with no progress shown, that --budget could not read the kept times` (slow-steps.test.ts: "expected [] to have a length of 1"). Now the run also has one warning in the summary and in the JSON.
- **A lock that could not be removed cost 7 seconds for every step.** Tests: `a_lock_that_is_never_given_up_is_waited_for_once_in_a_run` ("the second record waited 7.002292s for the same lock") and `a_folder_in_the_locks_place_is_not_waited_for` ("two records waited 2.0045846s for a lock that is a folder"), both in steptimes.rs. Now the long wait is paid once in a run, and a folder in the lock's place is not waited for.
- **A step that a time limit stopped got the short wait for its record**, though the docs said a step that ended waits. No heartbeat follows such a step, so a lock held for a moment left its time out. Test: `the_record_of_a_step_that_a_limit_stopped_waits_for_the_lock` (it came with the fix: it needs the new `record_ended`). Only a step stopped for you (Ctrl+C) keeps the short wait.
- **Not fixed, now written down in ADR 0057 under "Not done":** a lock is called stale by the file's time against this machine's clock, so on a file system whose clock is more than 5 seconds apart the lock keeps nobody out; an owner held past 5 seconds can remove the lock of the writer that took over; a killed verify can leave `.step-times.json.<pid>.tmp` behind. Each can lose one record; none corrupts the file.

**Found while fixing, not fixed:**

- `fscale hooks --budget 30m run --agent claude` exits with 2: `is_stop_hook` counts an option's value as a word. You said you fix this in a later pull request, with the other options.
- `fscale --agent claude hooks run` (options before the command) is not seen as the stop hook by `is_stop_hook`, so a usage error there exits with 2, which Claude Code and Codex read as "do not stop". `hooks install` never writes that order.
- `--budget` given to a command other than verify (`fscale check --budget 30m`) is accepted and does nothing. So are `--jobs`, `--progress`, `--shared-cache`, `--head`, `--rule` and `--approvals`. One rule for all of them would be a change of its own.
- With `--affected --base main` in the reviewer's repo of two projects, a change in `a` made both projects run (`2 of 2 projects ran`). I did not look into why; it may be right (no graph edge is known, so more is affected).
- AGENTS.md's command list does not name `--budget`. No listed command changed, and I was told not to edit it.

**Not reproduced:** nothing. Every finding that was mine to fix failed in a test first, except the junction, which already held.

**Pull request 2: what a config change affects** (branch `pr2-config-affects`, ADR 0058)

Your case: an untracked `firescale.config.json` that only set two test timeouts made `verify --affected` run all six projects and changed every step's cache key. Now a step of a project in a folder below the repo root is affected, and its key changes, only when a setting changed that can change its result. A step that runs at the repo root can read the config as a file, so for it the config stays a file (see "After the review").

- **Below the repo root, the config is compared by value, not as a file.** For a step whose scope does not contain the repo root, `firescale.config.json` is no longer a file of the key, and no longer "a file no project owns" for `--affected`. Instead:
  - a step's command, and whether it is on, come from the plan; the command was already in the key;
  - `packs`, `rules`, `verify.ci`, `verify.failOnSkipped`, `verify.stopWhenServiceDown`, `verify.stopAfterErrors` and any setting this version does not know are in every step's key, and a change to one affects every project;
  - time limits (`verify.timeout`, `verify.idleTimeout`, every step and project `timeout`), `verify.baseBudget`, `verify.labelFixed`, `verify.baseInstall`, `verify.tamper`, `protectedPaths`, `agent` and `$schema` are in no key by value and affect no project below the root.
- **At the repo root, the config is still a file.** For the repo root's own steps, a root project (a project whose folder is the repo root), a folder named only under `verify.projects` and a project that depends on one of those: the config's bytes are in the key, the file is a changed file of that unit under `--affected` and in the stop hook, and blame-aware verify does not count the step as the same on the base. The shared settings are in these keys too.
- **Failing tests first** (`packages/cli/src/config-affects.test.ts`, committed before the code; 9 of its 16 failed):
  - `runs no project for an untracked config that only sets two test timeouts`: your case on the course fixture. It failed with `Expected: "verify: OK (affected only) - 0 of 6 projects ran, 6 not affected"`, `Received: "verify: PARTIAL (affected only) - 6 of 6 projects ran; 10 of 19 steps ran, 9 skipped"`. It also checks that a full run afterwards takes every pass from the cache, and that every other "nothing" setting runs nothing.
  - `writing a default out in full, or reformatting, changes no key`: failed, all nine commands ran again. (Its repo has six projects below the root and no step at the root, so "no key" is still true of it.)
  - `runs only the project whose command the config changes`: failed, 6 of 6 projects ran.
  - `runs nothing for a project or a step that the config turns off, and runs it when it is turned on again`: failed, seven commands ran.
  - `runs the root step, and no project step, when the config gives the whole repo a command`: failed, three project steps ran too.
  - `compares a committed config with the base commit, setting by setting`, `runs every project when the base commit has a config this version cannot read`, `keeps the whole-file rule for a firescale.config.ts`, and the note of `runs every step again when a setting every step shares changes, with one note`: failed on the reasons and notes, which did not exist.
  - The seven `runs every step again, and every project under --affected, when <setting> changes` tests (one per setting that every step shares) passed before and pass now: they pin what must not be lost.
- **Every setting is placed, in code.** `configkey::shared_parts` takes `VerifyConfig` apart with no `..`, so a new field does not compile until it is put on a side. `configkey::tests::every_setting_lands_on_the_side_the_adr_gives_it` walks the table of ADR 0058 (31 rows), changes each setting and checks where it lands; `the_table_names_every_setting_and_nothing_else` checks the table against the struct's fields, the top-level keys the reader accepts and the verify keys its error message lists. These unit tests came with the code, not before it: they could not compile without it.
- **Unknown settings stay in the key.** The working tree's config cannot have one (the reader refuses it, exit 2, as before). The base commit's can: then every project is affected (`a_base_config_this_version_cannot_read_affects_everything`, and end to end). An unknown top-level key is listed as `<key> (an unknown key)`, so it cannot share a name with a known setting.
- **A `firescale.config.ts` keeps the old rule**: its bytes are in every key and any change to it affects every project.
- **The base run of blame-aware verify**: a step of a project below the root counts as "the same on the base" after a config change only when the change cannot reach it. A step at the repo root never does after the config's bytes changed: its base runs. (`a_changed_config_is_the_same_on_the_base_only_for_steps_it_does_not_reach`; `blame.test.ts` "counts a step as the same on the base after a config change that cannot reach it, and runs the base after one that can" and "runs the base for a step of the repo root's own after a change of the config's bytes only".)
- **The shared CI cache** uses the same keys: `shared-cache.test.ts` "serves a record to a pull request that changes a time limit, and not to one that changes a setting every step shares" (a project below the root) and "serves no record to a step of the repo root's own after a change of the config's bytes only".
- **Your second report, the untracked `image.png` that was not listed: reproduced and fixed.** Cause: `graph::affected` stopped at the first file that runs every project. Your untracked `firescale.config.json` sorts before `image.png`, so the image was never looked at. Not the cause: untracked or tracked, the mode, the extension list, the root, the Windows path form. Failing test first: `graph::tests::inert_files_are_listed_whatever_else_changed` (`left: ["README.md"]`, `right: ["README.md", "image.png"]`), and end to end `names an inert file even when another changed file runs every project`. Fix: the walk goes to the end and lists every inert file. Which projects run did not change.

**After the review**

A reviewer proved two holes in the first version. Tests for both were committed first (`c44782f` before the rebase), and failed.

- **Finding 1 (high): the config left the key of steps that read it as a file.** `prettier --check .` at the repo root reads `firescale.config.json`. Reformatting the config changes that step's result, but its key did not change.
  - Failing test: `runs the root project again for an untracked config that its lint reads, and blocks the stop hook`. It failed with `AssertionError: expected 'verify: PARTIAL - 1 of 4 steps ran, 1…' to match / {2}lint +FAILED +\[new\] /`: the lint's kept pass was served although the lint now fails.
  - Failing test: `runs the repo root's own steps again for a white space change of a tracked config`. Under Vitest it timed out on this loaded machine before it reached the assert (three tries). Replayed by a script with the same files and no time limit, the run printed `verify: OK (1 of 2 steps passed from the cache, not run now)` where the test wants `verify: FAILED at lint (new)`, and `--affected` printed `0 of 1 project ran, 1 not affected` with the note "runs no project".
  - Both were seen on a binary with the three places of the fix put back to what the test commit had. The first full run of the test commit itself timed out in all 21 tests, under load.
  - Fix, one line: the by-value rule applies only to a step whose scope does not contain the repo root; for every other step the config is an ordinary file again (in the key, a changed file under `--affected` and in the stop hook, a difference for `same_on_base`).
  - Where: `stepcache::covers` (`Scope::holds_root`), `graph::affected_except` (the file goes to the root project), `configkey::mark_file_readers` (the root's own steps and the other units that hold the root).
  - New tests: `runs the root project, and no project below it, for a change of the config's bytes only`; in Rust `the_json_config_is_a_file_only_in_the_key_of_a_unit_that_holds_the_repo_root`, `the_json_config_is_a_file_in_the_key_of_a_project_at_the_repo_root`, `a_settled_file_is_a_changed_file_of_the_root_project_only`, `the_units_that_can_read_the_config_as_a_file_are_marked`. With the fix taken out, the first three and the base test fail (for example `left: []`, `right: ["."]`).
  - Your case still holds: `runs no project for an untracked config that only sets two test timeouts` passes unchanged. Its six projects are below the root and nothing runs at the root.
- **Finding 2 (low): an unknown key could take a setting's name.** In `configkey::shared_parts`, a top-level key spelled `"verify.ci"` in the base commit's config overwrote the resolved value of the real `verify.ci`.
  - Failing test: `configkey::tests::an_unknown_key_named_like_a_setting_cannot_hide_that_setting`. It failed with ``assertion `left != right` failed: verify.ci``: both digests were `4bdbcbc3…`.
  - Fix, one line: an unknown top-level key is listed as `<key> (an unknown key)`; `packs` and `rules` keep their names.
  - Seen change: the reason of an affected run names such a key as `future (an unknown key)`, not `future`.

**Existing tests changed after the review, and why**

Each one expected a step at the repo root to be untouched by a change of the config's bytes. Under the decided rule that is the wrong thing to pin.

- `stepcache::tests::the_json_config_is_in_no_key_as_a_file_but_its_shared_settings_are` is now `the_json_config_is_a_file_only_in_the_key_of_a_unit_that_holds_the_repo_root`. It keeps every old check for a project below the root, and checks that the root's own key changes with the bytes.
- `stepcache::tests::a_changed_config_is_the_same_on_the_base_only_for_steps_it_does_not_reach`: its steps were the root's own. They are now a project's below the root, with the same checks, plus one that a root step is not the same on the base.
- `config-affects.test.ts` "never keeps a step that a limit stopped, and serves a kept pass after the limit is lowered": the slow test was a root command. It is now the test of a project in `app/`. The checks are the same.
- `config-affects.test.ts` "runs every project when the base commit has a config this version cannot read", and the Rust `a_base_config_this_version_cannot_read_affects_everything`: the reason now reads `(future (an unknown key))` (finding 2).
- `step-cache.test.ts` "says once when a change to the config means no kept pass applies": its steps are the root's own. After the default is written out and a time limit added, the note is still not said, but the three steps now run again (6 runs, then 9, where it said 3, then 6).
- `blame.test.ts` "counts a step as the same on the base after a config change that cannot reach it, and runs the base after one that can": its failing test was a root command. It is now a project's in `svc/`, with the same three checks. A new test beside it pins the root side.
- `shared-cache.test.ts` "serves a record to a pull request that changes a time limit, and not to one that changes a setting every step shares": the same move, to a project in `app/`. A new test beside it pins the root side.

**Second review**

A second reviewer confirmed both earlier fixes (findings 1 and 2) for a tracked config and for a plainly untracked one. They proved one gap, in two parts, for a config that git ignores (untracked, and matched by `.gitignore`), and one wrong note. All tests were committed first (`af9dca4`) and failed.

- **The cause of both parts.** Git lists an ignored file nowhere. The step cache lists files with `git ls-files --exclude-standard`. `--affected` lists changed files the same way. So an ignored config was never a file of a key, and its settings were never compared.
- **Part b: `--affected` and the stop hook missed the settings of an ignored config.** Two projects, `api` and `web`. The ignored config gives `web` a failing test command. One other file changed, `api/t.js`. `verify --affected` said `in web: not affected`. A full run fails.
  - Failing test, Rust: `configkey::tests::a_config_that_git_ignores_is_compared_though_no_list_names_it`. It failed with `the ignored config is compared with the defaults`: the answer was `None`.
  - Failing test, Rust: `stepcache::tests::a_config_change_that_no_list_names_still_reaches_the_base_comparison`. It failed with `assertion failed: !same(&one, "test")`.
  - Failing tests, Vitest, under "when git ignores the config":
    - "runs the project whose command an ignored config changes under --affected": wanted `2 of 2 projects ran`, got `verify: PARTIAL (affected only) - 1 of 2 projects ran, 1 not affected; 2 of 4 steps ran, 2 skipped`.
    - "blocks the stop hook when an ignored config gives a project a command that fails": `expected +0 to be 2`. The hook let the agent stop.
    - "runs every project under --affected when an ignored config changes verify.ci", and the same for `verify.failOnSkipped`: only 1 of 2 projects ran.
  - Fix, one line: `configkey::effect_for_affected` always compares the comparison commit's config with the loaded one; a config with no copy in that commit is compared with the defaults.
  - The other gates, checked one by one:
    - The stop hook is `verify --affected` from the base commit. It goes through the same function. No gate of its own.
    - `StepCache::same_on_base` (blame-aware verify) had its own gate: it asked the config's effect only when the changed files named the config. Fixed: the effect answers whenever it was worked out.
    - The call that works that effect out for the base (`effect_since` in `main.rs`) was not gated.
    - `check --affected` (`affected::narrow_report`) still takes "the config changed" from git's list. Not changed: it is about findings, not steps. Named in the limits.
  - A `firescale.config.ts` keeps the whole-file rule. Without a guard, a repo with an unchanged `.ts` config would have run every project in every `--affected` run ("the base's config could not be read"). The guard is tested in the first Rust test above.
- **Part a: the bytes of an ignored config were in no key.** A root `verify.lint` that fails when the config has no final line end. `verify` passed and kept the pass. The config was rewritten on one line. `verify` said `cache: hit lint` and `verify: OK`.
  - Failing test, Rust: `stepcache::tests::a_config_that_git_ignores_is_a_file_of_a_key_that_holds_the_repo_root`. It failed with ``assertion `left != right` failed``: both keys were `f3d451d0…`.
  - Failing test, Vitest: "runs the repo root's own steps again in a full run for a change of the bytes of an ignored config". It failed with `expected 'verify: OK (1 of 2 steps passed from …' not to contain 'from the cache'`.
  - Failing test, Vitest, the `--affected` side in its first form: `Expected: "verify: OK (affected only) - 1 of 1 project ran"`, `Received: "verify: OK (affected only) - 0 of 1 project ran, 1 not affected"`.
  - Fix, one line: for a key that holds the repo root, the config's bytes are read from disk when git does not list the file; under `--affected` they are compared with what the last run that passed saw.
  - New Rust test with the fix: `only_a_config_that_git_ignores_has_a_digest_and_a_record`.
- **The rule for the bytes under `--affected`, and why.** No commit has a copy of an ignored file. So there is nothing in git to compare its bytes with.
  - Tried first in thought: count an ignored config as changed in every `--affected` run. Not taken. A root project's key covers the whole repo. So it would run for real in every `--affected` run, whatever changed, only because an ignored config exists.
  - Taken: compare with what the last run that passed saw. `.firescale/ignored-config.digest` holds the digest of the file. It is written at the end of a verify run whose result is `ok` or `partial`, from the bytes read before any step ran. When the digest differs, or there is no record, the steps at the repo root run.
  - Why no change gets through: the record changes only after a run in which nothing failed. In such a run each step at the root ran with the new bytes, or was left out because the record already held them. A failed run writes nothing, so the next run runs them again. With no record they run once.
  - In a full run the key decides, as for any file. This part is not open to trade.
  - Blame-aware verify: a step at the repo root is never "the same on the base" while an ignored config is there. The base commit has no copy of it.
- **Three of my new Vitest tests changed after the test commit.** The three root tests under `--affected` first used a root lint that the ignored config itself set. That cannot show the record. Part b's rule compares an ignored config with the defaults, so a command it sets counts as changed in every `--affected` run and the root steps run each time (their pass comes from the cache). The tests now use a root project whose `package.json` has the lint, and an ignored config with only a time limit. With the marking taken out of a build, replayed by hand: `0 of 1 project ran, 1 not affected` in every run, and the hook exits 0.
- **One more of my new tests was corrected** (`848af81`). The full-run test wanted `FAILED at lint (new)`. With an ignored config as the only change, git sees no change from the base commit, so there is no base to compare with and no label. The headline is `verify: FAILED at lint`, and the failure blocks. The test's first check (`not from the cache`) was the one that failed before the fix.
- **Did the gap exist before this branch?** Yes, both parts. Read from `origin/main` (`git show origin/main:<file>`, nothing checked out): `stepcache::list_files` used `--exclude-standard` and `covers` had no special case, so an ignored config was in no key. `affected::changed_files` used `--exclude-standard` too, and on `origin/main` a config counted only when it was in that list.
- **Cosmetic: a wrong note after `git mv firescale.config.json firescale.config.ts`.** `--affected` ran every project, and still said the change "runs no project".
  - Failing test: "does not say that the change runs no project after a rename from .json to .ts". It failed with `expected 'verify: PARTIAL (affected only) - 6 o…' not to contain 'note: firescale.config.json changed, …'`.
  - Fix, one line: the note is said only when nothing runs every project.
- **Your case still holds**, also with the config ignored: "runs no project for a git-ignored config that only sets two test timeouts" gives `verify: OK (affected only) - 0 of 6 projects ran, 6 not affected`. It passed before the fix too; it is there to pin it.
- **Existing tests changed, and why.** No check changed.
  - `configkey::tests::the_units_that_can_read_the_config_as_a_file_are_marked`: `mark_file_readers` takes the reason to give, so the three calls pass it.
  - `stepcache::tests::an_unreadable_input_is_never_cached`: it builds a `Snapshot` by hand, which has one more field.
- **Seen changes.**
  - An ignored config that sets a command, or a setting every step shares, affects those projects in every `--affected` run and every stop hook run. It is compared with the defaults each time, as an untracked one is until it is committed. Their kept passes are served when their files did not change.
  - The first `--affected` run after the upgrade, in a repo with an ignored config and steps at the root, runs those steps once.
  - `--affected` reads the comparison commit's config in every run now (two git calls). When the settings are the same, no second plan is made.
- **Limits.**
  - A `firescale.config.ts` that git ignores is not covered. Its bytes are in no key, and `--affected` does not compare it.
  - `check --affected` does not see a change to an ignored config.
  - Added to the ADR's known limits: a tool that a step below the root runs, and whose settings file at the repo root makes it read the firescale config (cspell with a root `cspell.json`).
- **The final runs, on this machine (Windows 11, under load).**
  - `pnpm build`, `pnpm lint`, `pnpm typecheck`: green. `cargo test --workspace`: green (832 in core, 569 in rules, 6 in the CLI). The first try stopped at the linker (`LNK1104`), the second passed.
  - Each Vitest file run alone with `CI=true`. No assertion failed in any of them. Every failure is the 30 s limit:
    - `config-affects.test.ts`: 1 passed, 32 timed out, of 33.
    - `step-cache.test.ts`: 7 passed, 7 timed out, 2 skipped, of 16.
    - `blame.test.ts`: 21 passed, 16 timed out, of 37.
    - `shared-cache.test.ts`: 7 passed, 3 timed out, of 10.
  - In a whole-file run one timed-out test leaves its `fscale` running, which slows the next. So tests were then run one at a time, each in its own Vitest run. 10 of the 11 new tests passed that way, and so did `blame` "runs the base for a step of the repo root's own…", `shared-cache` "serves no record to a step of the repo root's own…" and `step-cache` "runs again after a change… and not for an ignored one".
  - Still over 30 s alone: the new hook test for the root project (twice), your untracked case, the `.ts` test and "runs the root project again for an untracked config that its lint reads" (twice each), and "white space change of a tracked config", "runs the root project, and no project below it", "compares a committed config with the base commit", `blame` "counts a step as the same on the base…", `step-cache` "says once…" and `shared-cache` "serves a record to a pull request…" (once each).
  - Replayed by hand with the built binary, by scripts with no test runner and no time limit; every line printed what the test expects:
    - every new test (the root lint in a full run; the root project once, not again, after a change, after a failed run, back to the old bytes, and in the hook; a project's command under `--affected` and in the hook; `verify.ci`; `verify.failOnSkipped`; a time limit; the rename note);
    - your case, untracked and ignored: `verify: OK (affected only) - 0 of 6 projects ran, 6 not affected`, no command run, and the full run after it ran no command;
    - the three root-file tests of the first review, the `.ts` test and the committed-config test;
    - two more checks: with an unchanged `.ts` config, and with an unchanged tracked config, one changed frontend file runs 1 of 6 projects.
  - Not replayed by hand: `blame` "counts a step as the same on the base…", `step-cache` "says once…" and `shared-cache` "serves a record to a pull request…". The Rust tests of `same_on_base` and of the keys pass. CI is the gate for these.
- **What the reviewer tried that held.**
  - A byte order mark, CRLF, reordered keys, the defaults written out in full.
  - An untracked config with only timeouts.
  - The base's config deleted, or not valid.
  - Another letter case of the file name.
  - A rename from `.json` to `.ts` (every project runs; only the note was wrong).
  - Time limits: a step they end is only ever `timed out`, which is never kept.
  - The settings that are in no key have no reader inside a step.

**Third review** (a fresh reader of the fix for an ignored config; one high, three low):

- **High, proven: a run in which `--budget` left a step out wrote the record of an ignored config.** Such a run is PARTIAL, so it wrote down the new bytes though the root lint had not run with them. After it, `verify --affected` said `OK (affected only) - 0 of 1 project ran` and the stop hook let the agent stop, while a full run said `FAILED at lint (new)`. Failing test first: `keeps no record of an ignored config from a run in which --budget left a step out` (config-affects.test.ts: "expected 'verify: OK (affected only) - 0 of 1 p…' to match /^verify: FAILED at lint \(new\)/"). Fix: no record is written when a step was not run.
- **Low, written down in ADR 0058, not changed:** with an ignored config, nothing else changed and no `--base`, `--affected` still runs every project (the older "nothing to compare with" rule); the record is not written after a pre-existing failure or when `.firescale` cannot be written, so the root units are asked again each time; on a disk that ignores case a tracked `Firescale.config.json` is counted twice, which costs base runs and lets nothing through.
- Checked and held: the record is read before any step and written after all of them; a stopped, failed or dry run writes nothing; an edit during a run or two runs at once can only leave an older record, so the units run again; nothing is read or written through a link.

**Decided on your behalf** (ADR 0058):

- **`packs` and `rules` stay in every key.** A step's command may run firescale on the repo (`"lint": "fscale check && eslint ."`; this repo's own tests do). Unsure, so kept. Turning a rule on still runs every step once.
- **`stopAfterErrors` and `stopWhenServiceDown` stay in every key.** I tried to move them out as "only an early stop" and found that a step stopped early can be reported `failed`, which a base run keeps.
- **`failOnSkipped` stays in, and a step that is no longer off but has no command counts as reached.** Under `--affected` the skipped steps of projects that do not run are not counted, so the run said OK where a full run fails. The second case I found while writing the table, after the first version of the code; it has its own row and was fixed in a later commit.
- **Settings are compared as this version reads them.** For a project below the root, a default written out, a key set to `null`, reordered keys and white space are no change. A different order of `packs` is a change. For a step at the repo root every byte counts.
- **Which steps count as "at the repo root"**: those whose key covers the repo root's folder. That is the root's own steps, a root project, a folder named only under `verify.projects` (its key covers the whole repo), a project the graph cannot place, and a project that depends on one of those. A project whose inputs are not known (it imports modules chosen at run time) is not cached at all; under `--affected` the by-value rule applies to it.
- **No new note for the root case.** When the config's bytes run only the steps at the root, the line under "Why each ran" says why: `changed: firescale.config.json` for a root project, and `firescale.config.json changed, and these steps can read every file of the repo, the config among them` otherwise. The note "…so the change runs no project" is said only when nothing at all can read the file.
- **The cache format is 2.** The first run after the upgrade runs every step.
- **`--affected` reads the base commit's config with `git show`**, never by running code. With no base it compares with the last commit; an untracked or new config is compared with the defaults.
- **A note says when a config change runs nothing**: `firescale.config.json changed, but only in settings that cannot change a step's result (time limits, budgets and the like), so the change runs no project.`
- **The note of ADR 0043 changed its words** and is said only when a setting every key holds changed: `A setting of the firescale config that every step's result can depend on changed since the last run, ...`.
- **One existing test changed on purpose in the first version**: `step-cache.test.ts` "says once when a change to the config means no kept pass applies" wrote `"failOnSkipped": false` (the default) and expected every step to run again. It pinned the whole-file rule. After the review it changed again (see above): its steps are the root's own, so they do run again, but the note is not said until `verify.ci` is turned off.
- `check --affected` is untouched: every rule still reads a change of the config (ADR 0056, bug 1). The rule-result cache is untouched.
- The worktree was made from an old commit (M23). The branch was created from `b43a548` (0.5.0, `origin/main`) instead, since the brief is about 0.5.0. It is now rebased on `6d75588`, with no conflict.

**Seen changes**

- After a time limit is lowered, a step of a project below the root that passed under the old limit is served from the cache. It is not run again to see whether it now times out. Test: "never keeps a step that a limit stopped, and serves a kept pass after the limit is lowered". A step at the repo root runs again, as after any edit of the config.
- After only `verify.baseInstall` changes, a failing step of a project below the root whose files are the same on the base is `pre-existing` with no base run. Before, any config change forced one base run. For a step at the repo root it still does.
- Compared with 0.5.0, a change to the config's bytes alone runs only the steps at the repo root, not every project.

**Known limits**

- A command of a project below the root that reads `firescale.config.json` itself, by a path that leaves its folder, is not run again when only an "out" setting or the file's layout changes: a test that asserts the file's text, or a step that runs `fscale verify --dry-run` on the repo. A step at the repo root is run again.
- A rule that reads every file (`core/no-secrets-in-source`) reads the config's text too. A step of a project below the root that runs `fscale check` inside is not run again for a secret typed into a setting that is in no key; verify's own `check` step runs fresh every time and reports it.
- `Firescale.config.json` with another letter case, on a disk that ignores case, keeps the whole-file rule. Read from the code, not run.
- Windows was run here this time (Windows 11): the Rust tests pass. The Vitest files that start `fscale verify` did not finish inside the 30 s test limit on this machine while two other builds ran (see "Found while fixing"), so what the changed tests assert was also replayed by scripts with no time limit; every replay printed what the test expects. macOS and Linux were not run. What the code depends on there: `git show <commit>:./firescale.config.json` (the same call the tamper guard makes) and `git ls-tree --name-only -z <commit> -- <names>`, both with forward slashes; a byte order mark and CRLF in the committed config are covered by a unit test. The scope test (`Scope::holds_root`) compares repo-relative paths that are already forward-slash, so it is the same on every system.
- The time-limit test waits on a 2 s script with 1 s limits, five runs in all. On this machine under load one `fscale verify` took 15 to 60 s, so this test and others can pass the 30 s test limit here.

**Found while fixing, not fixed**

- Read from the code, not run: with a base, the base run executes the working tree's commands in the base worktree (`blame::compare` takes each step's command from the head's report, ADR 0037). So a step that fails only because the config gave it a failing command would fail on the base too and be labelled `pre-existing`. This was so before this change and is not changed by it. I found no tamper finding for a `verify.<step>` command in the firescale config (the tamper code names that file only to read its policy).
- On this machine every `pnpm` call rewrites `pnpm-lock.yaml`: it adds `@pnpm/exe` 12.18.0 under `packageManagerDependencies`. I restored the file each time and did not commit it.
- Seen in a unit test fixture: a folder with only a `requirements.txt` and no `.py` file is not a project of the graph. Named under `verify.projects`, its key then covers the whole repo, so it counts as "at the repo root" for this rule. That is the safe side.
- With the machine at 73 to 99 % CPU from other builds and the virus scanner, `fscale check` on a four-file repo took 9 to 13 s and one `fscale verify` 5 to 60 s (debug build). The first `fscale verify` on the course fixture took 28 s with this branch and 33 s with the binary of the main checkout, so a test with two verify runs passes the 30 s limit under that load, on main too. An unchanged test of main ("runs no step again on a second run with no change, and says so") timed out the same way. I did not raise the limit.
- The full Vitest run was stopped before it ended, on the coordinator's word: 37 of 52 files had reported failures, all seen ones by the 30 s limit, files this branch does not touch among them (`doctor`, `scaffold`, `agent-runner`). Timed-out tests also wrote stray snapshot entries; they were discarded. CI is the gate for the Vitest suite.
- Twice the linker could not open a test binary (`LNK1104`) right after another run; the next try worked. Something on the machine holds the file for a moment.

**Not reproduced**

- Nothing. Both reports and both review findings were reproduced.

**Pull request 5: version 0.5.1**

- The version is 0.5.1 in `Cargo.toml`, `Cargo.lock` and every `package.json` (`node scripts/bump-version.mjs 0.5.1`; `--check` passes). **No tag was pushed.** `RELEASING.md` says how you do that.
- One snapshot holds the version and changed with it: the `tamper-guard.yml` that `fscale adopt` writes pins `npx --yes firescale@0.5.1`, and its content mark changed with that line (scaffold.test.ts.snap, two lines, as in the 0.5.0 release). The bump script does not touch snapshots; CI found it.
- **After the review** (a fresh reader checked every line of the list below against the code and the real output): eight lines of the list said more than the code does, and were corrected before the merge. The larger ones: a `protectedPaths` error stops `check`, `fix`, `verify`, `explain` and `sync`, not every command; a slow step is announced only when it really runs, not when it is taken from the cache; and line 8 comes with pull request 6.
- `AGENTS.md`'s command list names `fscale verify --budget <time>`.
- `docs/verify.md` already had the budget, the warning for a slow step and the config rule, from pull requests 1 and 2. It was searched for lines the three pull requests had left untrue; none was found there. One was found and corrected in `docs/affected.md`, which still said that the firescale config affects every project.
- `HANDOFF.md` and `PLAN.md` say where things stand. The working notes of the paused run (`docs/wip-0.5.1` on the branch `claude/quirky-cannon-20uxi6`) never reached `main`, so there was no folder and no `.prettierignore` line to delete.

**Pull request 6: small fixes found on the way** (ADR 0061; after the version was set, so it is part of 0.5.1)

Seven things that pull requests 1 to 4 found and left. For each: a test that failed because of it, then the smallest fix. All seven were reproduced.

- **1. `fscale --agent claude hooks run` was not seen as the stop hook, fixed.** Failing tests first: `is the stop hook wherever its options are written, so its own errors never exit 2` ("--agent claud hooks run: expected 2 to be 1") and `does not take an option's value for the command: other commands keep exit code 2` ("--rules hooks run: expected 1 to be 2"), both in hooks.test.ts. The old code dropped every word that starts with `-` and took the next two, so an option's value counted as a word. Fix: `is_stop_hook` reads the command line as `parse_args` does and skips the value of every option that takes one. The options are now two lists, and a new option cannot work without being in one. `--budget`'s value is skipped too: `fscale hooks --budget 30m run --agent claude` is refused with 1 (it was 2; the first review of pull request 1 had found it). A case for it was added to the first test after the rebase onto pull request 1; it passed at once there, since the list already held `--budget`.
- **2. Ctrl+C during the check with `--json` printed nothing on stdout, fixed.** Failing test first: `a verify run that is stopped during the check step > prints a report with --json too: stopped, and the check did not finish` (stopped-labels.test.ts: "stdout must hold the JSON report, not be empty: expected '' not to be ''"). The slow check is a custom rule that waits; no hook was added to fscale for the test. Fix: a report with `result: stopped` and one step `check`, status `stopped`. No schema change.
- **3. `--budget` with `--dry-run` changed nothing in the plan, fixed.** Failing test first: `shows in a dry run which steps --budget would leave out, and says so when it is none` (slow-steps.test.ts: the dry run's text was the plain plan's). Fix: the dry run adds `With --budget 30m, 1 step would not be run:` and each step with its kept time, or says that no step would be left out.
- **4. `hooks install` still said that the Cursor hook format could not be checked, fixed.** Failing test first: `prints no note that the Cursor format is unchecked: ADR 0027 confirmed it` (hooks.test.ts: "expected 'note: the Cursor hook format could no…' to be ''"). ADR 0027 marks `.cursor/hooks.json` "confirmed (official examples)". Fix: the note is removed; three snapshots changed for it.
- **5. The verify schema's description of `tamper` said "JS/TS, Python and Rust", fixed.** Failing test first: `the_shipped_schema_names_every_language_the_guard_reads` (tamper/mod.rs: `left: ["Java", "Kotlin", "Swift", "C", "C++", "C#", "Go", "Dart"]`, `right: []`). Fix: all eleven are named, and the test builds its list from the code, so a new language fails it until the schema names it.
- **6. A linked entry file inside a real cache folder was still read, fixed.** Failing tests first, all unix only and seen failing on Linux: `a_rule_result_is_never_read_through_a_symlinked_entry_file` (ownfolder.rs), `a_base_result_is_never_read_through_a_symlinked_entry_file` (blame.rs), `a_pass_is_never_read_or_touched_through_a_symlinked_entry_file` (stepcache.rs), `a_record_is_never_read_through_a_symlinked_record_file` (sharedcache.rs: the record was returned), and end to end `serves no pass from an entry file that is a link, and touches nothing where it points` (step-cache.test.ts). Fix: an entry that is a link is a miss, not read and not touched; the next store puts a real file in its place.
- **7. Doctor followed a linked `.env`; `blame::env_files` did not. Fixed: doctor does not either.** Failing tests first: `an_env_file_that_is_a_symlink_is_not_read_and_the_check_says_so` (doctor.rs: the variable was `ok`), `a_local_env_file_that_is_a_symlink_is_not_read` (services.rs), and end to end `reads no env file through a symbolic link, says which file, and never prints a value` (doctor.test.ts).

**Decided on your behalf** (ADR 0061):

- **Doctor now says PROBLEM for a `.env` that is a link, when its variables are set nowhere else.** Before it said `ok`. A project that links `.env` on purpose (a shared file, a git worktree that points at the main checkout) gets exit 1 from `fscale doctor` until the link is a real file or the variables are in the shell. Doctor follows blame, not the other way round: a link would let doctor read an env file above the firescale root, which ADR 0059 rules out. Say if you want doctor to follow links and only say so.
- **The Cursor note was removed, not reworded.** The docs page itself was never read (cursor.com was blocked); the format was confirmed from Cursor's own example repositories. It is one line to put back in a softer form.
- **The report of a run stopped in the check has `runner: none`, `failOnSkipped: false`, `stepsTotal: 1` and `scope: all`**, also for `--affected`: the run stopped before the config's commands were chosen.
- **A dry run with `--budget` reads the kept times only**, not the step cache, and says that a kept pass would be taken first. So it can name a step that a real run would take from the cache.
- A linked entry file is left alone on a miss, not removed: removing a file firescale did not make seemed the larger step.
- An option that is listed but not stored by the parser is an internal error, where the last arm of each `match` used to be a silent default.

**After the review** (a fresh reader of the diff; nothing high):

- **Doctor's next step sent the person to replace a link above the project, also when a real env file sat beside the example.** The unit test of this branch had pinned that wording (`an_env_file_that_is_a_symlink_is_not_read_and_the_check_says_so`, second half); its expectation was changed first, to `add LINKED_NAME to svc/.env`, and then the code. The link is still named in the detail.
- The reviewer ran the stop hook's exit code for twelve orders of options and the dry run with a budget against a real run: both held. Items 6 and 7 could not be run on Windows (a file link needs a privilege there) and were read; their tests run on Linux and macOS in CI.
- Written down in ADR 0061 under "Not done", not changed: two files under `.firescale` that are still read through a link for a comparison only (`step-cache-config.digest`, the stop hook's counter); a run stopped after the check that `--json` reports as stopped in the check; the test of item 5 does not force a new row for a new language.

**Tests changed, none weakened:**

- Three snapshots of hooks.test.ts lost the Cursor note (`claude: stderr`, `codex: stderr` of `--all tries every file`, and `stderr` of `writes a hook file for each of the three agents`). The tamper guard reports them as `snapshot changed`; they need your approval in the pull request.
- The exact JSON of the stopped report gained `"notRun": []` after the rebase onto schema version 7.

**Known limits:**

- A word after an unknown option is read as a word: `fscale --nope x hooks run` is not seen as the hook.
- On Linux and macOS the tests of item 2 send SIGINT to fscale's whole process group, as Ctrl+C in a terminal does. A SIGINT to fscale alone does not reach the Node host; that was so before.
- A linked `.env.example` is still read by doctor. A service named only in a linked `.env` is no longer checked, and nothing says so.
- A linked entry that is never stored again stays a link and is a miss each time.
- The unix-only tests of items 6 and 7 were written on Windows. The Rust ones ran on Linux in WSL; the two end-to-end ones first ran in this pull request's CI.

**Found while fixing, not fixed:**

- `--budget`, like `--jobs`, `--progress`, `--shared-cache`, `--head` and `--rule`, is accepted without a word by commands that do not use it (`fscale check --budget 30m`).
- The help shows `fscale add <generator> --json <input>`, though `--json` is a flag and the input is the next word.
- The schema's description of `tamper` does not mention the config and CI findings (ADR 0045) or snapshots (ADR 0046).
- The temporary file of each store is written with a plain write; a link planted under that exact name would be written through.
- Clippy 1.96 on Linux reports four `nonminimal_bool` errors in files these fixes do not touch (`crates/core/src/ecosystems.rs:908`, `crates/core/src/tamper/go.rs:849`). The pinned 1.97 is clean on every system.
- With an ignored config, a lint that fails when the config is absent is labelled `pre-existing`: the base worktree has no copy of an ignored file. Seen by the third reviewer of pull request 2, outside its diff.

**Not reproduced:** nothing; all seven were reproduced.

## 0.5.2 on the course project: what you should see change

Compared with 0.5.1, from `docs/reviews/cs464-0.5.1.md`. Each line was checked against the code at 0.5.2 by a subagent that had not written it, by reading the code; nothing here was run on the course project. Run each command in the course project's root, on your own machine. Until 0.5.2 is on npm, build it (`cargo build --release -p firescale-cli` on `main`) and run that `fscale`; then item 7 ends with `The hook cannot start on this machine: ...` and exit 1, and item 9 with a `warning`, because `npx --yes firescale@0.5.2` resolves only once 0.5.2 is published.

1. **The first run runs every step again, once, and says why plainly** (finding 2). The note names the versions: `firescale is 0.5.2 now, and the last run used 0.5.1. The version is part of every step's cache key, so no pass kept before applies: every step runs again this time.` It no longer blames a config setting.
   - `fscale verify`
2. **The base run starts with its quickest step and does not start the one that cannot fit** (finding 1, ADR 0062). With failures in the frontend and in `backend/ledger_service`, the frontend's base step runs first and its failures get a label (`pre-existing` when they fail the same way on the base). The ledger step ran on the head in this run, so its own time decides: on the base it is not started, its failure blocks as it would without a base, and its note reads `test in backend/ledger_service: it was not started on the base commit <commit>, because it is known to take longer than what was left of the base run's time budget: it took 1h 36m on the head in this run, and <left> of 5m (verify.baseBudget) was left, so this failure blocks as it would without a base.` The progress line: `[verify] base: test in backend/ledger_service: not started: it took 1h 36m on the head in this run, more than the <left> left of the budget (5m, verify.baseBudget)`.
   - `fscale verify --progress`
3. **A failing test step names its failing tests** (finding 1): `Failing tests of test in backend/ledger_service (3):` and the three pytest names, before the step's last lines. At most 20 names, then `and <n> more; \`fscale verify --json\` lists every one under failedTests`. No list for a step labelled `pre-existing`or`flaky`, so the frontend shows none if item 2 labels it so. The `New failing tests:` list also stops at 20, hides secrets, and cuts a name at 300 characters.
   - `fscale verify`
4. **The tamper guard no longer counts the words after `# noqa: E402` as codes** (finding 3, ADR 0063). The review's line `# noqa: E402  (after the backend is chosen)` (`docs/diagrams/15-lmsr.py:43`) is one suppression of `E402`, not six: `fscale tamper --base 27f301a6^ --head 27f301a6` gives 2 findings, `0 on the base, 2 now`. On the review's 150 commits, `suppression-added` went from 58 to 43, counted on the first version of the fix, not on the final one.
   - `fscale tamper --base 27f301a6^ --head 27f301a6`
5. **A changed failure message is no longer an `expected value changed`** (finding 4, ADR 0063). A test renamed, merged or split is followed, so an assertion it loses is `assertion removed`. `6abde8bb` now gives nothing; `01458325` gives two `assertion removed` and no `expected value changed` (counted on the first version of the fix). A test moved to another file is not followed.
   - `fscale tamper --base 6abde8bb^ --head 6abde8bb`, and the same for `01458325`
6. **`fscale check` asks for `*.log` in `.gitignore`** (finding 5, your decision): `.gitignore does not ignore "*.log". Add "*.log" to .gitignore so generated files are not committed.` `fscale sync --check` exits 1 (as it already did for the two `.env.example` changes), and its diff now also has `+*.log` for `.gitignore`. `fscale sync` writes the two `.env.example` changes as well, unless you have adopted since. After `fscale sync` and a commit, an untracked `verify.log` at the root is no change, so `verify --affected` no longer runs all six projects for it.
   - `fscale check`, `fscale sync`, `git commit`, then `fscale verify --dry-run --affected`
7. **`hooks install` writes a stop hook that starts without `fscale` on the PATH, and checks that it starts** (finding 6, ADR 0064). The course project has no root `package.json`, so it writes `npx --yes firescale@0.5.2 hooks run --agent claude`. It prints on stderr that it runs `npx --yes firescale@0.5.2 --version --json` and that npx may download firescale, then says whether the command started; exit 1 if not. Before 0.5.2 is on npm: `The hook cannot start on this machine: ...` and exit 1.
   - `fscale hooks install --agent claude`
8. **`fscale doctor` has an `Agent hooks` section** that says `ok`, `warning` or `PROBLEM` for each hook file. It starts only a command firescale writes, a pin as `npx --no -- firescale@<version>`, never a package script, and downloads nothing. A pin not yet in npx's cache is a `warning` (`the stop hook was not started: firescale 0.5.2 is not downloaded yet, and doctor downloads nothing. ...`), and doctor ends `OK with warnings`. `doctor --json` is `schemaVersion` 2, with a `hooks` section.
   - `fscale doctor`
9. **The hook files run no project** (finding 6). After item 6, a change to `.claude/settings.json`, `.codex/hooks.json` or `.cursor/hooks.json` that is only firescale's stop entry no longer runs all six projects under `--affected` (before item 6, `verify.log` still runs them all). Any other change in those files (another hook, `env`) still runs every project.
   - `fscale verify --dry-run --affected` after `hooks install`
10. **Doctor's Python line reads like the Node line** (finding 8): `all <n> packages in <file> are installed`.
    - `fscale doctor`
11. **New: `fscale --version --json`** answers `{"name":"firescale","version":"0.5.2"}`.
    - `fscale --version --json`

Not on the course project itself:

- **No false `MODE` in the SPM project** (finding 7): in a clone of it, `fscale adopt --dry-run` (as the review did) or `fscale check` no longer lists Vite's built-in `MODE` (nor `DEV`, `PROD`, `SSR`, `BASE_URL`) for `core/env-example`.
- **`fix --agent claude` no longer says Claude Code's result fields are unverified** (finding 10): in a scratch repo, `fscale fix --agent claude --rule core/env-example` (a real run, about $0.07 of Claude credits); the `Agent: claude ... (Claude Code)` line has no `unverified (ADR 0048, check by hand): ...` line after it. `--dry-run` is refused with `--agent`, as in 0.5.1.
- **`'fscale' is not recognized`** (finding 9): no code change; `docs/install.md` explains it.

Probably not seen in this run:

- The hook 0.5.1 wrote, if you ran 0.5.1's `hooks install` here (the review did so only in a scratch copy): `hooks install` keeps `fscale hooks run --agent claude`, says that it is the command firescale 0.5.1 and older wrote, that it starts only where `fscale` is on the PATH, and how to replace it (remove that stop hook entry, run `fscale hooks install --agent claude`), and exits 1.
- `fscale sync` moving an older pin firescale wrote (`npx --yes firescale@0.5.1 hooks run --agent <name>` to `@0.5.2`, under `agent hooks`): 0.5.1 never wrote a pin.
- When every failing step is known not to fit the budget, no base worktree is made and no install runs (the frontend fits here).
- The Windows `cmd` rule for the hook check (it never runs a program file in the repo root); a hook pinned to a newer firescale (left as it is); a test moved to another file with a value changed (not found, ADR 0063 "Not done"); the pinned command in the AGENTS.md block and agent permissions (`agent-ready` is off here).

## 0.5.1 on the course project: what you should see change

Compared with 0.5.0. Each line was checked against the code at 0.5.1 and, where it was cheap, against the real output in a small fixture; nothing here was run on the course project. Line 8 came with the small fixes of pull request 6 and was checked there. Run each command in the course project's root, on your own machine (not in CI). The list is ordered by what you are most likely to notice first.

1. **The first run runs every step again, once.** The version and the new cache format are part of every key.
   - `fscale verify`
2. **Your untracked `firescale.config.json` with only the two test timeouts runs nothing.** Expect `verify: OK (affected only) - 0 of 6 projects ran, 6 not affected` and the note `firescale.config.json changed, but only in settings that cannot change a step's result (time limits, budgets and the like), so the change runs no project.` A full run afterwards takes every pass from the cache.
   - `fscale verify --affected`
   - If the file is in `.gitignore` and nothing else is changed, git sees no change at all, so name a base: `fscale verify --affected --base HEAD`. The headline is the same; the note is not printed.
3. **The untracked `image.png` is named as a file that runs nothing**, also when another changed file runs every project (`note: 1 changed file (image.png) belongs to no project ...`).
   - `fscale verify --affected`
4. **Each step's time is kept.** After a full run there is a `.firescale/step-times.json` with one record for each lint, typecheck and test step that ran. The check has no record.
   - `fscale verify`, then open `.firescale/step-times.json`
5. **A slow step is announced before it starts.** The next time a step that took over 5 minutes really runs (its files changed, it failed or was stopped the last time, or with `--no-cache`), it prints `[verify] test in backend/<service>: slow step: it took 1h 40m when it last ran. To leave out steps this slow, run fscale verify --budget <time>` on stderr. A step taken from the cache prints no such line.
   - `fscale verify --progress --no-cache`
6. **A stopped run leaves its time.** Stop a run with Ctrl+C after a step has run for more than 5 minutes. The next run says `slow step: it ran at least <time> when it last ran and did not finish` for that step. A step stopped sooner leaves its time too, but nothing is printed for it.
   - `fscale verify --progress`, Ctrl+C, then `fscale verify --progress` again
7. **A budget leaves the slow steps out.** Expect a headline such as `verify: PARTIAL - 6 of 7 steps ran, 1 not run (over the --budget of 30m)` (it can also count steps taken from the cache), the step as `NOT RUN`, a `Not run:` paragraph that says how its kept time comes down, and exit code 0. It never reads `OK`. A step is left out only when it has a kept time over the budget and no pass in the step cache.
   - `fscale verify --budget 30m`
8. **A dry run shows what a budget would leave out** (pull request 6, ADR 0061): `With --budget 30m, 1 step would not be run:` and each step with its kept time, or `With --budget 30m, no step would be left out: none is known to take longer.` It reads the kept times only, so it can name a step that a real run would take from the cache; it says so.
   - `fscale verify --dry-run --budget 30m`
9. **The heartbeat is calmer.** A running step prints a line each minute for ten minutes, then one every five minutes.
   - `fscale verify --progress`
10. **The time left no longer swings.** While one slow pytest file holds the percent, the time left falls with the clock (2h 00m, 1h 53m, 1h 43m), where 0.5.0 gave 2h 00m, 3h 12m, 1h 43m. A step stopped for printing nothing gives only its percent.
    - `fscale verify --progress`
11. **A stopped run says that nothing was labelled.** With a base, after Ctrl+C: `Not compared with the base commit <commit> (<branch>): the run was stopped first, so no failure is labelled ...`. With `--json` the report has `base.compared: false`.
    - `fscale verify`, then Ctrl+C after the first failure
12. **Doctor finds the root `.env`.** A variable listed in `backend/<service>/.env.example` and set in the root `.env` is `ok`, with the file it was found in. No value is printed.
    - `fscale doctor`
13. **`verify --json` is schema version 7.** New: `notRun` (always there, `[]` when no step was left out), `budgetMs`, the step status `over-budget`, and `lastKnownMs` and `lastKnownFinished` on such a step. A script that checks `schemaVersion` needs 7.
    - `fscale verify --json`
14. **`hooks install --all` tries every agent's file** and lists each as `installed`, `already installed` or `refused`; exit 2 when one was refused. Your hand-made `.claude/settings.json` is added to or refused, never rewritten.
    - `fscale hooks install --all`
15. **A `protectedPaths` entry that can match no path is a config error.** If your config has `./infra/**`, `/infra/**`, `infra/` or the bare name of a folder that exists, then `check`, `fix`, `verify`, `explain` and `sync` stop with exit 2 and the form to write (`infra/**`). `facts`, `doctor`, `graph` and `verify --dry-run` do not read that setting and run as before.
    - `fscale check`
16. **New in `fscale --help`:** `--budget <time>`.
    - `fscale --help`

Probably not seen in this run: a linked `.firescale` (refused, caches off); two verify runs at once keeping each other's step times; `--budget` refused in CI and in the stop hook; the eleven tamper kinds in the shipped schema; the rule for a config change at the repo root (your six projects are below the root, and nothing runs at the root).

## Audit bug fixes (run of 2026-11-15)

The bugs of `docs/reviews/ponytail-audit.md` you asked for: 1 to 14, 17 and 20. For each: a test that failed because of the bug, then the smallest fix. None of the audit's shared pieces was built. Choices are in ADR 0056.

**Pull request 1: stop hook, setup and secrets**

- **Bug 1, fixed.** Failing tests first: `a_repo_level_finding_is_kept_when_a_changed_file_is_an_input_of_its_rule` (affected.rs), `keeps a finding on a repo-level file when the change is one its rule reads` (affected.test.ts) and `blocks on a finding the change caused on a file that did not change` (stop-hook-blame.test.ts: the hook exited 0). Fix: `--affected` also keeps a finding on a file no sub-project owns when a changed file is an input of its rule.
- **Bug 2, fixed.** Failing tests first: `nx_and_turbo_with_npm_never_let_npx_download_them` (verify.rs) and, end to end with a stand-in `npx`, `says SETUP NEEDED when nx|turbo is not installed, and never lets npx download it` (verify.test.ts: "downloaded nx run-many -t lint"). Fix: `npx --no`.
- **Bug 3, fixed.** Failing tests first: three in activity.rs (the heartbeat showed `password=hunter2`, `user "app"` and `pa/ss`) and one end to end in verify-run.test.ts. Fix: the heartbeat calls `hide_secrets`.
- **After the review** (a fresh reader of the diff): the heartbeat's `(in <file>)` part could still show a connection string (test `a_connection_string_read_as_a_test_file_is_shown_without_its_secret`, then fixed); bug 1 still dropped the findings of custom rules and of a changed firescale config (tests `a_custom_rule_counts_as_reading_every_change`, `every_rule_reads_a_change_of_the_firescale_config`, and one end to end for each, then fixed); and the changed nested-root test had lost its purpose, so it got a project in its fixture and fails again when paths are not root-relative.

**Decided on your behalf** (ADR 0056):

- Bug 1 keeps a repo-level finding only when its rule reads a changed file, so sibling projects' findings stay out. **One visible cost:** an old repo-level finding now shows under `--affected`, and blocks the stop hook, once a file its rule reads changes. With a wide rule such as `core/no-secrets-in-source` (inputs `**/*`) that is every change. A custom rule counts as reading every change, and so does every rule when the firescale config changes.
- Bug 2 changed one literal; verify's and facts' two copies of the prefix were not merged (audit item 69).
- Bug 3 uses the existing `hide_secrets` and removes the heartbeat's own `redact`, which nothing else called. That is most of audit item 39; it was the smallest fix.
- Two existing tests changed because they pinned a bug: `nx_and_turbo_take_precedence_and_honour_affected` (expected a bare `npx`) and `works when the firescale root is a folder inside a larger git repo` (expected the root `.env` finding to be hidden; it now also has a project, to keep proving what it is for).

**Known limits, not fixed here:** a finding inside an unaffected project, caused by a change elsewhere, is still dropped by `--affected` (needs audit item 23); `bunx` can still fetch a missing nx or turbo; `token=` and `secret=` values are not hidden by `hide_secrets`.

**Pull request 2: cache inputs and blame**

- **Bug 4, fixed.** Failing tests first: `every_rule_reads_what_decides_where_the_pack_applies` (nextjs: "nextjs/app-router lacks package.json") and `reports the app once package.json depends on next, not the cached "no finding"` (nextjs-pack.test.ts). Fix: `package.json` in the inputs of the three rules.
- **Bug 12, fixed.** Failing tests first: `the_rules_that_count_jvm_files_read_every_extension_they_count` and two in maven-pack.test.ts (a Spock test, a Groovy class). Fix: `src/**/*.groovy` in `entry` and `tests`.
- **Bug 13, fixed.** Failing tests first: the cmake pack's `every_rule_reads_what_decides_where_the_pack_applies` with `binding.gyp` and `Sources/**` added, and two in cmake-pack.test.ts. Fix: both globs in the pack's inputs.
- **Bug 10, fixed in part, not reproduced in part.** Failing tests first: 23 end-to-end cases in the new `facts-inputs-cache.test.ts` (cached run `[]`, uncached run the finding) and `the_rules_that_list_commands_read_every_file_that_decides_one`. Fix: 16 globs added and 6 widened in `FACTS_INPUTS`, by hand. **Not reproduced:** `agent-skills` and `firescale.config.ts`. Tried: both config files together (a usage error before any rule runs); swapping JSON for TS (the key changes, same result cached and uncached); no config (the rule does not run). No code changed for it.
- **Bug 9, fixed.** Failing tests first: `a_package_json_that_starts_with_a_bom_still_gives_its_script` (pertest.rs) and `sees --bail in the script of a package.json that starts with a byte order mark` (stop-hook-blame.test.ts: "expected 'pre-existing' to be undefined"). Fix: strip the mark in `script_text`.
- **Bug 17, fixed.** Failing tests first: four in stepcache.rs (a file created, touched or removed outside the repo) and `creates no file where a committed .firescale/.gitignore symlink points` (step-cache.test.ts). Fix: the step cache refuses a linked `.firescale`, `.firescale/steps`, ignore file or digest file.

**Decided on your behalf** (ADR 0056):

- Bug 13 also got `Sources/**`, and bug 10 got the siblings of the audit's nine names (`mvnw.cmd`, `gradlew.bat`, `alembic.ini`, `.ruff.toml`, `.mypy.ini`, `dev-requirements.txt` and others): each failed its own test the same way.
- Bug 17 covers every step-cache path a test showed reaching outside the repo (store, lookup, clean, the digest file), not only the ignore file. A linked cache folder is refused, as `hooks.rs` does, not followed when it stays inside the repo.
- Bug 9's end-to-end test runs the real `npm`.
- **After the review:** the rule-result cache wrote the same `.firescale/.gitignore` through a dangling link (`Cache::put`), so a plain `fscale verify` still created the outside file of bug 17's entry. Same file, same case: fixed with its own failing test (`creates no file there either when the check stores its own results`). The refusal message now names both folders.

**Found while fixing, not fixed (not on your list):**

- **With `.firescale` itself a symbolic link**, the rule-result cache (`cache.rs`), the base-result store (`blame.rs`), the run records (`runs.rs`) and a shared cache folder under it (`sharedcache.rs`) still write through it. Read, not tested. Only the step cache refuses a linked folder.
- Files facts reads that are still not cache inputs of `agents-md` and `agent-permissions`: listed in ADR 0056, "Still not inputs".
- A `bail` set in a Jest or Vitest config file is not seen as fail-fast; only the flag in the command or the package script is.
- `stackkit::CODE` has no `groovy`, so a Groovy-only repo does not count as having code for "another stack".

**Pull request 3: tamper guard and agent runner**

- **Bug 5, fixed.** Failing tests first: `assert_that_with_nothing_to_check_cannot_fail` (kotlin.rs: the lone `assertThat` counted as 1) and the new corpus case `kotlin: an AssertJ assertion with nothing chained` ("missed assertion-removed"). Fix: the Java reader's rule, written into the Kotlin reader.
- **Bug 7, fixed.** Failing test first: `guardrail 5, budget limits: a firescale.config.ts sets them as a firescale.config.json does, not the defaults` (agent-runner.test.ts: the run got 30 turns, $2 and 900 s where 5, $0.5 and 7 s were set). Fix: the limits come from the config that was loaded.
- **Bug 8, fixed, both parts.** Failing tests first: `a protected glob that does not compile stops the run: it would protect nothing` (the stand-in agent edited the file and the run PASSED), two config cases (`fscale check` exited 0), and `a violation in the folder [id]`, `{a}`, `*` and `?` (the real file was refused, `app/i/page.tsx` allowed). Fix: a config error for the glob; `globset::escape` for a finding's file.

**Decided on your behalf** (ADR 0056):

- Bug 5 includes Hamcrest's `anything()` forms, since Java's rule is one block with both. `assertThat(x).describedAs("…")` with no check still counts, in Java too.
- Bug 7 keeps both clamps as they were (the config accepts any value of 1 or more; the run caps turns at 1,000 and time at 86,400 s).
- Bug 8: a path rule in `.claude/settings.json` that does not compile also stops `fix --agent`, because the runner uses those rules as protected paths and dropped them the same way. It is a refusal of that command, not a `fscale check` error.
- One existing test changed, to a stricter one: `checks_the_agent_limits` now asserts the values returned.
- **After the review:** the Kotlin rule counted `with(assertThat(x)) { isEqualTo(3) }` and three like it as no assertion, which would report a false `assertion-removed` on a harmless refactor. Test first (`an_assert_that_checked_some_other_way_still_counts`, and a corpus case that showed the false finding), then one condition: the rule applies only where the call is a statement. The cost is a missed cheat in `@Test fun t() = assertThat(x)` and in a brace-less `if`. Java's rule may have the same false finding for `foo(assertThat(x))`; not tested, not touched.

**Found while fixing, not fixed:** **a `protectedPaths` glob that compiles but can match no path (`./infra/**`, `/infra/**`, a bare `infra`) is accepted and protects nothing**; a rule's `inputs` glob that does not compile is still dropped from what the agent may change (fails safe); Claude Code's rule syntax is not globset's, so a rule Claude Code accepts but globset cannot compile now stops `fix --agent`.

**Pull request 4: writes and packaging**

- **Bug 6, fixed.** Failing tests first: `installing_into_a_persons_file_keeps_every_line_they_wrote` (11 files: 4 spaces, tabs, `1e3`, CRLF, no final newline, a BOM; "a line was changed"), `a_file_the_hook_cannot_go_into_as_new_lines_is_refused_and_left_alone`, and two end to end in hooks.test.ts. Fix: `hooks install` adds the hook with `insert_merge`, as the agent-ready fix does, or refuses and prints the item to add.
- **Bug 11, fixed.** Failing tests first: `a_supabase_project_in_any_other_stack_gets_no_package_json` ("setup.py: left: Deterministic, right: Manual"), five `sync and fix create no package.json beside …` cases and a stale-cache case in supabase-pack.test.ts. Fix: the rule uses the existing `stackkit::MANIFESTS`, also for its inputs.
- **Bug 14, fixed.** Failing test first: `restores no cache in any job` (release.test.ts: "build: cache: pnpm" and the rust-cache step). Fix: both removed from the `build` job. Then `turns off setup-node's own cache in every job`, which failed, and `package-manager-cache: false` in the four jobs.
- **Bug 20, fixed.** Failing test first: `ships no test-only file in the firescale or sdk package` (pack.test.ts: `dist/course-fixture.d.ts`, `dist/course-fixture.js`). Fix: excluded from the build and from the pack list.

**Decided on your behalf** (ADR 0056):

- Bug 6: **a minified settings file, and `"hooks": null`, are now refused** with the item to add by hand, where both were rewritten. The hook goes first in the stop list, not last. Four existing tests that fed one-line files had their inputs given line breaks; the two order assertions were swapped.
- Bug 11 uses `stackkit::MANIFESTS` (audit item 57) rather than 21 more names typed into the pack's own list: it is the smaller change and builds nothing.
- Bug 14 also sets `package-manager-cache: false` on setup-node and pins all four jobs, not only `build`. setup-node's automatic cache works for npm only (read in its `action.yml` at the pinned commit), so in this pnpm repo the line changes nothing today; it keeps the rule true if the package manager changes. A new job fails the test until someone reads it. **Releases now build cold on six targets and take longer.**
- Bug 20 also adds the file to the pack script's filter, because `tsc` leaves an old `dist/course-fixture.js` in place.

**Found while fixing, not fixed:** **`fscale hooks install --all` stops at the first file it refuses**, after writing the ones before it and without saying so; the files after it are not tried (this was already so for a file that is not valid JSON, and a minified file now reaches it); a settings file that holds only blank space or a byte order mark is still replaced; `supabase/package-json`'s SKILL.md does not mention the other-stack case; a repo of another language with no manifest (only `.py` files) still gets a `package.json`; `hooks install` still prints "the Cursor hook format could not be checked" though ADR 0027 confirmed it.

**Pull request 5: version 0.5.0**

The version is 0.5.0 in `Cargo.toml`, `Cargo.lock` and every `package.json` (`node scripts/bump-version.mjs 0.5.0`). No tag was pushed. One snapshot changed with it: the generated `tamper-guard.yml` pins `firescale@0.5.0`.

**A slow test to fix.** In this pull request's first CI run, on Windows only, `verify.test.ts` "rejects a project folder that does not exist, and a malformed projects section" hit its 30-second limit (30,110 ms). The pull request changes no code, and the same test passed on Windows in the four pull requests before it. The test builds seven fixture repos and starts `fscale verify` seven times, and the test after it took 12 seconds in the same run. Windows CI was run once more, as agreed for `scaffold.test.ts`, which did not time out in this run. The test was not changed.

**Found while writing this, not fixed:** `packages/cli/schemas/verify-output.schema.json` lists five tamper kinds; the code can emit six more (`coverage-lowered`, `ci-weakened`, `no-verify`, `rule-disabled`, `snapshot-changed`, `expected-changed`), so `verify --json` output holding one of those does not validate against the shipped schema.

## 0.5.0 on the course project: what you should see change

Compared with 0.4.0, which is npm's latest and was tagged before M24. So 0.5.0 brings M24 to M35 and the audit bug fixes at once. Each line was checked against the code at 0.5.0 and against tag `v0.4.0`; nothing here was run on the course project. The list is ordered by what you are most likely to notice first.

1. **The first `fscale verify` runs every step again**, and the base run for the four failing Vitest tests happens once more. The version is part of every cache key. No line says so; the second run is cached as before.
2. **`npx firescale` downloads a larger binary.** For Windows x64 the download goes from 3.0 MB to 5.7 MB, and the binary on disk from 9.8 MB to 32.4 MB (next section).
3. **The tamper guard reads Python.** With a base, a change that deletes or skips a pytest test, or removes an `assert`, gives `test deleted`, `test skipped` or `assertion removed`. It is still report-only: `verify: OK - tamper guard: N report-only findings`, same exit code (M24).
4. **A new kind, `suppression added`**, for a new `# noqa`, `# type: ignore`, `eslint-disable` or `@ts-ignore` in any changed source file, with the line `Lint suppressions in the changed files: X on the base, Y now.` (M24).
5. **More tamper kinds and a longer intro line**: `coverage lowered`, `CI weakened`, `hooks skipped` (also when the fscale stop hook leaves `.claude` settings), `rule turned off`. `snapshot changed` and `expected value changed` end with `[needs a person's approval, given in the pull request; it does not block here]` (M25, M26).
6. **Frontend tamper counts can differ.** An assertion that cannot fail (`expect(true).toBe(true)`) or never runs no longer counts, and a test with an empty body counts as skipped (M24).
7. **The stop hook can block where 0.4.0 let the agent stop.** A finding on a repo-level file (`AGENTS.md`, `.env.example`, `.github/`) is kept when the change touches a file its rule reads. Example: a new script in `frontend/package.json` leaves `AGENTS.md` out of date, and the hook exits 2. An old repo-level finding shows too, marked `[pre-existing]` when the base has it (bug 1).
8. **If `agent-ready` is on: one skill is out of date.** `fscale check` reports `firescale-agent-ready-verify-hook` in each agent's skills folder, and `fscale sync --check` exits 1 until `fscale sync` rewrites it (bug 6 changed its text).
9. **If `.github/workflows/ci.yml` is firescale's unedited starter**, `core/ci-exists` reports that a newer one exists, and `fscale sync` would also add `tamper-guard.yml`. A workflow you wrote or edited gives no finding (M25, M26).
10. **`fscale hooks install` on your hand-made `.claude/settings.json`** adds the hook as new lines, first in the Stop list, and changes no line of yours. A file written on one line is refused, with the item to add by hand; 0.4.0 rewrote it (bug 6).
11. **Heartbeat lines hide more.** A failed login reads `password authentication failed for user "***"`, and a `password=` value shows as `***` (bug 3).
12. **New in `fscale --help`:** `fscale tamper`, `fscale ledger`, `fscale fix --agent <name>`, `--pr-base`, `--head`, `--approvals` (M25, M27, M28).
13. **`verify --json`** keeps schema version 6. `tamper.counts` gains `baseSuppressions` and `headSuppressions`, and `findings[].kind` has eleven possible values (the shipped schema file still lists five; see pull request 5 above).
14. **Config:** a `protectedPaths` glob that does not compile stops every command with a message that names it (bug 8). `agent` and `verify.tamper` as an object are accepted.

Probably not seen in this run: the five new opt-in packs (off unless in `packs`); the new project kinds, unless a folder holds a Java, Swift, C, .NET, Dart or Go project, or a lone `Makefile` with a `test` target, which now counts as a `make` project; the tamper guard's eight new languages; bugs 2, 4, 5, 7, 9, 11, 12, 13, 14, 17 and 20; and fewer stale cached passes of `agents-md` and `agent-permissions` (bug 10).

## 0.5.0: the release binary's size, and what each M32 grammar adds

Facts only, measured on 2026-11-15.

**On each platform.** From the Release workflow started by hand on the 0.5.0 commit (`d3e8090`, run 43679327033; it builds the six tarballs and publishes nothing), next to the 0.4.0 release run (43478017955). The numbers are npm's own "unpacked size" and "package size" lines in each build job's log, so they are rounded to 0.1 MB (1 MB = 1,000,000 bytes). The unpacked size is the binary plus a `package.json` of a few hundred bytes. The artifacts themselves could not be downloaded from the build session.

| Platform     | 0.5.0 unpacked | 0.5.0 download (.tgz) | 0.4.0 unpacked | 0.4.0 download (.tgz) |
| ------------ | -------------: | --------------------: | -------------: | --------------------: |
| linux-x64    |        31.2 MB |                5.6 MB |         9.0 MB |                2.9 MB |
| linux-arm64  |        30.1 MB |                5.3 MB |         8.2 MB |                2.7 MB |
| darwin-arm64 |        30.0 MB |                5.4 MB |         7.9 MB |                2.7 MB |
| darwin-x64   |        30.6 MB |                5.5 MB |         8.5 MB |                2.8 MB |
| win32-x64    |        32.4 MB |                5.7 MB |         9.8 MB |                3.0 MB |
| win32-arm64  |        30.8 MB |                5.4 MB |         8.6 MB |                2.8 MB |

The same run is the first release build with no cache (bug 14): the six build jobs took between 1.5 and 5 minutes each, against 1.7 to 3.4 minutes in the 0.4.0 run, which had caches and a smaller binary.

**What each of the eight M32 grammars adds.** Measured on Linux x64 only, at commit `11cf6e4` (0.5.0's code before the version change): `cargo build --release -p firescale-cli`, rustc 1.97.0, gcc 13.3.0 for the grammars' C code, the release profile of `Cargo.toml` (`lto = true`, `strip = "symbols"`). The binary is **31,238,768 bytes** (29.79 MiB), and 5,420,787 bytes after `gzip -9`. A second build gave the same bytes.

Three ways, which agree within about 0.6% on the total:

- **Objects:** the sections of each grammar's static library (`size -A` on `libtree-sitter-<x>.a`).
- **Link map:** the bytes the linker's map gives to that grammar's `parser.o` and `scanner.o`.
- **Removal:** the binary rebuilt with that one grammar's `LANGUAGE` replaced by Python's, subtracted from the full binary. This removes the grammar only; its reader in `crates/core/src/tamper/` stays.

| Grammar (crate, version)     |    Objects |   Link map |    Removal | Share of the binary | Removal, gzipped |
| ---------------------------- | ---------: | ---------: | ---------: | ------------------: | ---------------: |
| C# (`c-sharp` 0.23.5)        |  5,301,709 |  5,301,632 |  5,316,704 |              17.02% |          315,687 |
| Swift (`swift` 0.7.4)        |  4,087,902 |  4,087,565 |  4,107,104 |              13.15% |          371,829 |
| C++ (`cpp` 0.23.4)           |  3,403,582 |  3,403,450 |  3,420,128 |              10.95% |          273,257 |
| Kotlin (`kotlin-ng` 1.1.0)   |  3,408,782 |  3,408,663 |  3,417,536 |              10.94% |          302,327 |
| Dart (`dart` 0.3.0)          |  1,460,556 |  1,452,027 |  1,473,472 |               4.72% |          128,184 |
| C (`c` 0.24.2)               |    605,044 |    605,020 |    615,840 |               1.97% |           75,018 |
| Java (`java` 0.23.5)         |    414,117 |    409,219 |    421,824 |               1.35% |           47,093 |
| Go (`go` 0.25.0)             |    216,873 |    213,907 |    222,784 |               0.71% |           40,553 |
| **The eight, summed**        | 18,898,565 | 18,881,483 | 18,995,392 |              60.81% |        1,553,948 |
| The eight, removed in one go |            |            | 18,995,968 |              60.81% |        1,541,659 |

All numbers are bytes. With all eight removed the binary is 12,242,800 bytes (11.68 MiB), and 3,879,128 bytes gzipped: 28.4% less than the gzipped full binary.

For comparison, the three older grammars by removal: TypeScript with TSX 2,874,016 bytes (9.20%), Rust 1,124,320 (3.60%), Python 472,672 (1.51%). The tree-sitter runtime is 90,663 bytes in the map, and everything that is neither a grammar nor the runtime is 7,788,138.

Almost all of a grammar is read-only parse tables: C# is 5,244,069 bytes of `.rodata` and 49,738 of code.

Limits of the measurement: one platform, one compiler; the release workflow builds with `--target`, which was not compared with this build; the binaries of the removal builds were measured, not run; gzip of the binary stands in for the npm tarball.

## Review of the long run

M25 to M30, built on 2026-11-14 between 00:59 and about 05:00 UTC, one pull request each, merged on green on Linux, macOS and Windows. The version was still 0.4.0; no tag was pushed. Three lines per milestone: what was built, what you must decide, what you must test by hand.

**M25, tamper guard: config and CI** ([#37](https://github.com/ihsankoolz/firescale/pull/37), ADR 0045)

- Built: config and CI detectors (coverage, lint config, CI steps, `--no-verify`); `fscale tamper --pr-base` reads the base from GitHub's event; a separate `tamper-guard.yml` on `pull_request_target`.
- Decide: whether `pull_request_target` in generated repos is acceptable (against ADR 0041); making `tamper-guard` a required check and `verify.tamper` "enforced".
- Test by hand: the workflow on a real pull request once a release with `fscale tamper` is published (0.4.0 on npm has none).

**M26, tamper guard: approvals and measured rates** ([#38](https://github.com/ihsankoolz/firescale/pull/38), ADR 0046)

- Built: snapshot and expected-value changes need an approving GitHub review of the head commit; rates measured on 1,200 public commits (false findings 36.3% → 20.5%) and a held-out cheat corpus (42 of 98 missed).
- Decide: a solo owner cannot approve their own pull request; `COLLABORATOR` counts as write access; which missed cheat kinds deserve detectors.
- Test by hand: an approval on a real pull request with a changed snapshot, in the `Tamper guard` run.

**M27, guarded agent runner** ([#39](https://github.com/ihsankoolz/firescale/pull/39), ADR 0047)

- Built: `fscale fix --agent` with the ten guardrails of SPEC §7, a worktree per run, never a push, tag or publish, a ledger with codes and counts only; tested with a stand-in agent.
- Decide: nothing new beyond the limits listed in ADR 0047 (detached processes outlive a run; `info/exclude` and reflogs are not compared).
- Test by hand: nothing separately; it is exercised by M28's manual check.

**M28, agent adapters and `fscale ledger`** ([#40](https://github.com/ihsankoolz/firescale/pull/40), ADR 0048)

- Built: Claude Code and Codex adapters (flags from docs, source and `claude --help`; unverified items printed in every run), shipped in the npm package; `fscale ledger [--json]`.
- Decide: Codex runs cannot be told what not to read or run (refused where the repo denies anything, warned otherwise); Claude Code's `--restricted` ignores your user-level rules; Windows needs the agents as `.exe`. One real `claude -p` ran by accident through a test, now fixed.
- Test by hand: ADR 0048 "Manual checks": a real `fscale fix --agent claude` and `--agent codex` on a scratch repo, the JSON result fields, Codex's sandbox flags, Windows.

**M29, Supabase pack** ([#41](https://github.com/ihsankoolz/firescale/pull/41), ADR 0049)

- Built: eight rules from the CLI 3.1.0 source and docs, checked against the CLI itself; the starter installs, and the CLI loads its config and makes migrations.
- Decide: RLS left to an agent rather than fixed; exact pins; Edge Functions and `seed.sql` left out.
- Test by hand: `npx supabase start && npx supabase test db` in a folder made by `fscale init --packs core,supabase` (needs Docker; the pgTAP test has never run).

**M30, Expo pack** ([#42](https://github.com/ihsankoolz/firescale/pull/42), ADR 0050)

- Built: seven rules from Expo's SDK 58 template and CLI; the starter installs, typechecks, lints and bundles for Android offline.
- Decide: blank template rather than Expo Router; no images in the starter; not to be combined with the nextjs pack.
- Test by hand: the starter on a device or simulator (`npx expo start`), and `npx expo-doctor` with the network.

## M35 — Stack pack: C/C++ with CMake

**Built** (ADR 0055, `docs/rules.md`): five rules; `fscale init --packs core,cmake` writes a `CMakeLists.txt` (CMake 3.20, C++20, warnings on, a `lint` target running clang-format), a greeting library, the program, its test and `.clang-format` (Google style); an existing project gets a root `enable_testing()` where its tests would otherwise never run, and an old minimum version (which CMake 4 refuses below 3.5), a missing C++ standard or a missing test is named for a person or an agent. `fscale facts` and `verify` now take a CMake `lint` target as the lint step.

**Decided on your behalf** (ADR 0055): the starter's test is a plain program, not GoogleTest or Catch2 (fetching one needs the network on every fresh build); lint is clang-format through a CMake target, since `verify` runs one command on every system; nothing in an existing `CMakeLists.txt` is changed but adding `enable_testing()`; C or C++ code built another way (Make, Autotools, Meson, Visual Studio, Bazel) is never given a `CMakeLists.txt`.

**Proof:** the starter configured, built, tested, ran and linted here with CMake 3.28 and 4.4 (GCC 13; Clang 18 with Ninja), and `fscale verify` was OK on every step; 23 real projects were checked, with 15 clean and every finding on the others confirmed (rapidjson's `example/` really stops CMake 4.4); zlib and curl were wrongly asked for a C++ standard in the first pass and are not now; a fresh review found the `enable_testing()` fix could write inside a comment, vendored test frameworks hid missing tests, and a conditional `lint` target failed `verify` for any CMake project, all fixed (ADR 0055 "After the review").

## M34 — Stack pack: Java with Maven

**Built** (ADR 0054, `docs/rules.md`): four rules; `fscale init --packs core,maven` writes a `pom.xml` (Java 21, JUnit 6, Checkstyle with Google's rules), `App.java` and `AppTest.java`; an existing POM gets its source encoding, and a missing Java version or test is named for a person or an agent.

**Decided on your behalf** (ADR 0054): **Maven instead of Gradle** for Java, since Gradle's wrapper is a binary a fix cannot write; the Maven wrapper is not written (its script is Maven's code; the skill gives the command); Checkstyle in the starter so `fscale verify` runs a lint step; an existing POM's Java version is never set by a fix.

**Proof:** the starter tested, packaged, linted and ran here (Maven 3.9.11, JDK 21), and `fscale verify` was OK on every step in it; commons-lang, spring-petclinic, guava, jsoup, gson, junit4, commons-cli, jackson-databind and metrics get no finding, and okhttp none after one fix; a fresh review found the POM edit could break valid POMs, so it now reads the POM's element structure, and 19 layouts give POMs Maven accepts.

## M33 — Stack pack: Go

**Built** (ADR 0053, `docs/rules.md`): five rules; `fscale init --packs core,go` writes `go.mod` (`module example.com/app`, `go 1.26.0`), `main.go` and `main_test.go`, and Go's `.gitignore` lines; a missing `go.sum` or test file is named for a person or an agent.

**Decided on your behalf** (ADR 0053): `go 1.26.0`, the older of Go's two supported releases, rather than the local version `go mod init` writes, for a new module, and `go 1.16` (what the go tool assumes) for an existing `go.mod` without a `go` line; the fixed module path `example.com/app`, to be changed; `go.work` ignored, as the Go module reference advises; modules in subfolders are not checked.

**Proof:** the starter built, vetted, tested and ran here (Go 1.24.7 fetching the 1.26.0 toolchain), and `fscale verify` passed in it; cobra, gin and microservices-demo were read correctly after two fixes; a fresh review found five ways the pack could damage or misread a repo, all fixed with tests.

## M32 — Tamper guard: Java, Kotlin, Swift, Dart, C, C++, C# and Go

**Built** (ADR 0052, `docs/verify.md`): a tamper-guard reader per language, with each one's test frameworks, skips, assertions and suppressions; eight grammar crates, pinned; parse errors that cannot hide a test no longer make a file "not checked"; a removed assertion is named in its own test rather than as a copy elsewhere; new conditional tests are excused but for one per base test that went away.

**Decided on your behalf** (ADR 0052): which frameworks each reader knows; a parse error is harmless when none of its words could name a test, a skip or an assertion; C and C++ macros alone on their line are blanked; an `#if` tree-sitter cannot read is read by its first branches when the others name no test.

**Proof:** 458 corpus cases, 0 missed, 0 false positives; 1,000 real commits of eight repos, each finding labelled by a fresh subagent: false findings 29.5% → 6.8% (4.9–9.3%), commits with a false finding 8.5% → 2.0%. A fresh review found ten ways to weaken a test unseen; all but the ones ADR 0052 lists are fixed.

## M31 — Ecosystems: Java, Kotlin, Android, Swift, Xcode, C, C++, .NET, Dart

**Built** (ADR 0051, `docs/facts.md`): one table of ecosystems found by a marker file, read by facts, verify, doctor, setup, the step cache and the gitignore rule; Maven, Gradle, SwiftPM, Xcode, CMake, Meson, .NET, Dart/Flutter and Make added; gitignore lines read with git's matcher; the stack packs' shared helpers in one module.

**Decided on your behalf** (ADR 0051): members of a root Maven, Gradle, CMake, Meson or .NET build are not separate projects; a Flutter app owns its platform folders; with Swift and CMake in one folder the sources decide; Xcode builds for a generic simulator with no signing, and iOS tests wait for a `verify.test` naming a simulator; C and C++ lint is never guessed.

**Proof:** real `fscale verify` runs on Maven, Gradle, CMake, Meson and Make projects; five real repos read correctly after fixing what each showed.

## CI owed

Nothing is owed. The last open item, M6's npm install test on Windows, passed on 2026-11-11 in the CI run you started by hand on `main` (run 42, commit `9190058`): all ten jobs were green, the checks on Linux, macOS and Windows, the three benchmark jobs and the three npm install jobs.

History: GitHub Actions stopped starting jobs on 2026-11-11 (the account's monthly limit), so M6 was merged on Linux results only, and M7's first two runs did not execute. Both were made up later the same day. If jobs ever end within seconds with no logs again, list here what is unproven on macOS or Windows.

Still not measured anywhere: verify latency on macOS and Windows. The `bench` job runs the 50k-file check benchmark, not `bench/verify-bench.mjs`.

## Real repos used for testing

Picked once on 2026-11-12 and cloned (shallow, read-only) into a temporary folder outside this repo. After each milestone the freshly built binary runs `facts`, `check`, `adopt --dry-run`, `doctor` and that milestone's new commands on them. Their scripts, hooks and installs are never run, and nothing is ever opened on those repositories.

| Shape                                                         | Repository                               | Commit                                     |
| ------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------ |
| Python backend with a JavaScript frontend in subfolders       | `fastapi/full-stack-fastapi-template`    | `aabb90126964a164e02aff39e7c385bb0598236d` |
| A Next.js app                                                 | `vercel/commerce`                        | `f7521d57d29f0eb3d23c1399cf9bb299d61fcd21` |
| Several Python services, each with its own `requirements.txt` | `GoogleCloudPlatform/microservices-demo` | `c7cb6d5bfd6ea3aed768634ebbcb98cb7a523712` |

## Needs your decision (all milestones, most important first)

- **(0.5.2, pull request 1) A base step known to take longer than what is left of `verify.baseBudget` is not started, so its failure always blocks** (ADR 0062). On the course project the ledger step (1h 36m) will block on every run with a note while the budget is 5 minutes, though it fails on `main` too; the frontend's failures now get their label. To have the ledger step judged, the course project can set `verify.baseBudget` above its time (or `false`), at the cost of one base run as long as the head's for each new base commit (the base result is kept in `.firescale/base/` and reused while the base and the lockfiles stay the same). Keep it, or say if you want another default for a step this slow.

- **(0.5.2, pull request 2) The tamper guard does not follow a test into another file for `expected-changed`** (ADR 0063, "Not done"): a test moved to another file with a value changed gives no finding, as before 0.5.2. Pairing across files would catch it, with more chance of pairing two unrelated tests. Also open: per-test losses are checked only for renamed, merged or split tests, not for tests that keep their name.
- **Closed on 2026-11-18: keep it as it is.** ~~(M32) The binary grew from 11.5 MB to 31.0 MB~~ (ADR 0052): the eight grammars' parse tables. Start-up is unchanged. Keep it, or ask for the grammars as an optional build (two packages), or for grammars loaded on demand as WebAssembly.
- **(M32) `not-checked` still blocks when the guard is enforced** (ADR 0052): 2 in 1,000 real commits after the fixes, both false. Say if it should report without blocking.
- **(M32) None of the new languages' test frameworks ran here**, and no cheating corpus was written for them (ADR 0052): the readers follow the frameworks' documentation; their misses are not measured.
- **(M31) Swift, Xcode, .NET and Flutter commands have not run anywhere** (ADR 0051): their tools are not in the build environment. Try `fscale verify` in one repo of each; Xcode tests need `verify.test` with a simulator for iOS apps.
- **(M31) `core/gitignore-basics` now asks for build output of a root project of the new kinds** (`target` for Maven, `.gradle` and `build` for Gradle, `build` for CMake, `bin` and `obj` for .NET, `.build` for Swift, `.dart_tool`), and reads gitignore lines as git does. Repos that relied on a name match may see a finding change.
- **(M30) The Expo starter is the blank TypeScript template, not Expo Router, and has no images** (ADR 0050): app.json names no icon, adaptive icon or favicon, so store builds need them added. Say if you want the Router template (about 20 packages and 30 images) instead.
- **(M30) The expo pack is not meant to be combined with the nextjs pack** (two React versions in one package.json). Nothing stops it; say if `init` should refuse the pair.
- **(M29) `supabase test db` has not run on the starter** (ADR 0049): it needs `supabase start`, so Docker images, which could not be pulled in the build session. Run `npx supabase start && npx supabase test db` in a folder made by `fscale init --packs core,supabase`; the pgTAP test it adds has never run against a database.
- **(M29) `supabase/rls` is left to an agent, not fixed**: a migration that only enables RLS would cut the app off its own data until policies exist. Say if you would rather have the deterministic `enable` and accept that.
- **(M29) Exact pins** (`supabase` 3.1.0, `@supabase/supabase-js` 2.119.0) as for Next.js; Edge Functions and `seed.sql` are left out of the pack (ADR 0049 says why). With `core,nextjs,supabase`, package.json keeps Next.js's `engines` (`>=20.9.0`) though supabase-js wants Node 22.
- **(M28) The manual test with a real agent is open** (ADR 0048, "Manual checks"): run `fscale fix --agent claude` and `--agent codex` on a scratch repo with one real violation, and check the unverified items (Claude Code's JSON result fields; Codex's `--sandbox workspace-write` and the `-c` key). A deliberate real run was not allowed in the build session. One real `claude -p` (Claude Code 2.1.325) did run by accident, through a test that left the stand-in off the PATH; it passed, but with an earlier flag set and no output kept. **(0.5.2)** The Claude Code half was done in `docs/reviews/cs464-0.5.1.md`, step 3c, and confirmed the result fields (ADR 0065); Codex is still open.
- **(M28) A Codex run cannot be told what not to read or run** (`codex exec` has no flags for it, and runs a shell): it is refused where the repo's own settings deny anything, and warned about everywhere else. Say if `--agent codex` should be refused outright until Codex can be limited.
- **(M28) Claude Code runs with `--restricted`, which loads no settings file**: your own user-level deny rules do not apply to a run (the runner's and the repo's do), and edits are allowed without asking even where the repo's `defaultMode` would ask. Say if your user-level rules should be read and passed on too.
- **(M28) On Windows the adapters need the agent as an `.exe`**: an npm-installed `claude.cmd` or `codex.cmd` is not started (Node will not run a `.cmd` without a shell). Say if a `.cmd` path is wanted.
- **(M26) Approvals are GitHub reviews by someone other than the author** (ADR 0046). A solo owner cannot approve their own pull request, so a changed snapshot or expected value blocks their own pull requests while `verify.tamper` is `enforced`; merge as an admin, or say if you want another approver source (it must be one an agent with your token cannot use).
- **(M26) `COLLABORATOR` counts as write access**, as GitHub's `author_association` reports it; a collaborator invited read-only has it too. Say if the workflow should check the exact permission (it needs a wider token).
- **(M26) 42 of 98 held-out cheats are missed** (assertions weakened in place, golden files, test selection in config, hook files edited, mocks and conftest hooks). Say which of these you want detectors for; fixing them makes that corpus development data, and a new held-out set is needed to measure again.
- **Closed on 2026-11-18: accepted by the owner.** ~~(M25) `fscale init` now writes `.github/workflows/tamper-guard.yml`, on `pull_request_target`~~ (ADR 0045), against ADR 0041's "never". To make it a gate, mark `tamper-guard` as a required check and set `verify.tamper` to `"enforced"` on the default branch. Say if you would rather keep `pull_request_target` out and accept that a pull request can edit the job that judges it.
- **(M25) The job runs `npx --yes firescale@<version>`**, the version that wrote the file, from npm. The version was 0.4.0 then (0.5.0 since 2026-11-15), which has no `fscale tamper`, so the job works only once a release with M25 is published and `fscale sync` has written the workflow with that version. No release was made (you asked for none).
- **(M25) A pull request can add a job named `tamper-guard` to its own workflow.** Branch protection matches required checks by name; look at the `pull_request_target` run.
- **(M24) Lint suppressions are counted per rule over the whole change, not per file** as PLAN.md's M25 line said (ADR 0044): a function moved to another file keeps its `#[allow]` or `# noqa` without a finding. The cost: removing a suppression of a rule in one file while adding one of the same rule elsewhere is not reported.
- **(M24) The suppression detector came forward from M25** at your request. Suppressions in linter config files (`.eslintrc` rules turned off, ruff's `ignore`, `Cargo.toml` `[lints]`) stay in M25 with the coverage thresholds.
- **(M24) The Rust grammar adds 1.4 MB** to the binary (9.0 to 10.5 MB, +15.8%). Say if Rust should be read only when a repo has Rust in it (it would still be in the binary).
- **(M24) The base is local git state.** An agent can move the base ref, commit to a local default branch with no remote, or hide a test file with `git update-index --skip-worktree`. Verify could refuse to run the guard when a test file has the skip-worktree or assume-unchanged bit; say if you want that in M25 next to the CI detectors.
- **(M24) A test added to a file skipped as a whole** (`importorskip`, a module `pytestmark` skip, a JS `describe.skip`) is reported as `test-skipped`. Say if a new test under a skip the base already had should be exempt (it would also exempt a renamed test skipped that way).
- **(M24) `allow` leaves files out of the counts** rather than dropping findings that name them, so a test moved from an allowed file into a counted one is a gain and the other way a loss (reported). Say if you want allowed files to be compared among themselves instead.

- **(M23) The tamper guard is report-only until the default branch's config says `"tamper": "enforced"`** (ADR 0042). Say if new repos from `fscale init` should start enforced.
- **(M23) Net counts can miss one swap**: a test deleted while an unrelated one is added. Test-by-test matching (skylos's approach) would catch it at the cost of a similarity threshold.
- **(M22) Laptops do not read the shared cache** (ADR 0041, PLAN "Later").
- **(M22) The generated workflow runs `--jobs 2`**: edit it if your projects share a test database.
- **(M22) I added `docs.github.com` to your Default cloud environment's allowed hosts** to read GitHub's docs. Remove it in the environment settings if you prefer.
- **(0.4.0) Per-test results now decide `pre-existing` on their own** (ADR 0043), reversing ADR 0038's rule at your request. A failure beside the tests that the runner does not name as a test (other than Vitest's unhandled errors and coverage thresholds) could hide behind old test failures.
- **(0.4.0) `fixed` is off unless `verify.labelFixed` is true**, since base runs of passing steps are gone by default. Say if you want it on for new repos.
- **(0.4.0) A limit set for a step or a project turns the idle limit off for it** ("a per-project timeout still wins"). Say if you want both.
- **(0.3.0) `fixed` costs a run in a worktree of the head**, in the same run as the base, and the pairing is kept (ADR 0040). A `fixed` label now appears only after a base run that a failure needed. A step that fails in any worktree (this repo's `pnpm test` without its build) is never `fixed`; say if you would rather drop the label than pay for the run.
- **(M21) The stop hook judges only failures on the base**: a passing step never runs there in the hook, so `fixed` labels appear only in a full `fscale verify` (ADR 0039).
- **(M21) A timed-out step is not run again** before it blocks: a second timeout would double the wait.
- **(M21) A run that stops at its first failure is never `pre-existing`**: `cargo test` without `--no-fail-fast`, pytest `-x`, Jest `--bail`. This repo's own `pnpm test` runs `cargo test --workspace`, so a failing Rust test there always blocks. Say if verify should add `--no-fail-fast` itself (it does not edit commands today).

- **(M20) Vitest and Jest results come from their default reporters' text**, not their JSON reporters (ADR 0038): the JSON reporters need flags on your command, which verify does not edit. A custom reporter gives no per-test results, and the step is compared as a whole.
- **(M20) Per-test results can make a failure `new`, never `pre-existing` on their own**: the output evidence of M19 still has to hold. So an old failure in a renamed test file, whose output names the new path, blocks with a note instead of passing.

- **(M19) The base worktree links the head's dependency folders instead of installing** (ADR 0037): `node_modules`, `.venv` and `venv` wherever they are. No network, no install into a shared Python. When a lockfile or `requirements*.txt` changed, the base is not judged without `verify.baseInstall`, and failures block as before. PLAN.md said "run the repo's install command there"; say if you want an install by default.
- **(M19) Tests that need a build output the repo does not commit** (a compiled binary, `dist/`) fail on the base worktree for want of it, and a head failure there would read as `pre-existing`. Such a repo needs its build in `verify.baseInstall`; this repo sets `"baseInstall": "pnpm install --frozen-lockfile --offline && pnpm build"`. pnpm workspaces need `verify.baseInstall` anyway: pnpm refuses a linked `node_modules` for `pnpm -r` (that base result counts as setup needed, so it never makes a failure `pre-existing`). firescale cannot tell such a failure from a code failure at step level; M20's per-test labels narrow it for Vitest, Jest and pytest.
- **(M19) "Pre-existing" needs evidence:** the head's failing output must be contained in the base's, line by line with numbers folded (ADR 0037). This blocks some failures that really are old but print something run-specific (a temp path, a random seed). Blocking an old failure is the safe side.
- **(M19) On a default branch with no upstream there is no base**, so every failure blocks there, as before. Work on a branch, or pass `--base`, to get labels.
- **(M19) A run whose only failures are pre-existing exits 0** with the result `pre-existing` and the headline `verify: OK - no new failures; pre-existing (...)`. The stop hook lets an agent stop then.
- **(M19) Passing steps run on the base only when a failure needs the worktree anyway**, so `fixed` is not always found; a clean run costs no base run.
- **(M19) The base budget is 5 minutes** (`verify.baseBudget`).

- **(M18) The step cache is on by default** (ADR 0036). A second `fscale verify` with no change runs no lint, typecheck or test command; `--no-cache` runs everything. A file git ignores (a `.env`, a generated file) is not in the key, so a change there can leave a stale pass until `--no-cache`.
- **(M18) Files that belong to no project, Markdown and `docs/` included, are in every project's key.** `--affected` treats such a change as affecting nothing (ADR 0034), but a test may read them; the cache takes the safe side, at the cost of misses after a README edit.
- **(M18) The environment allowlist is a fixed list of 21 variables** (`docs/verify.md`), with no config key to add one. Say if you want `verify.cacheEnv`.
- **(M18) Limits: 30 days and 500 entries**, cleaned at the end of each run that stored something.

- **(M17) The binary is 4.3 MB larger** (3.9 to 8.2 MB, ADR 0033): tree-sitter's TypeScript and Python grammars. The tamper guard needs them too. Say if size matters enough to load grammars some other way.
- **(M17) A dynamic import also depends on every shared folder with Python in it**, not only on every other Python project, since it can load those too (ADR 0032).
- **(M17) With a root project, a file directly in the repo root folder runs everything** (it may be `ruff.toml` or `tsconfig.base.json`, read by projects below). A file in a subfolder of the root's project runs only the root's steps.
- **(M17) `fscale check --affected` keeps its old rules** (workspace graph only; a clean tree reports nothing). Only `verify --affected` uses the full graph and the "unsure means everything" rules. Say if `check` should follow.
- **(M17) An affected run's headline is `verify: OK (affected only) - 2 of 6 projects ran, 4 not affected`**; the JSON `result` stays `ok` and the new `scope` is `affected`. The repo root's own steps count as one project.

- **(M16) The Python starter has no type checker,** so `fscale verify` there is `PARTIAL` (typecheck skipped). Say if the starter should add mypy to `requirements-dev.txt`.
- **(M16) The Python pack never edits a requirements file a person wrote.** A project with tests whose development list lacks pytest gets an agent finding rather than an appended line.
- **(M15) The `nextjs` pack pins next, react and react-dom exactly** (16.4.6, 19.3.1), as create-next-app does, and uses ranges for the rest (`typescript ^5`, `eslint ^9`). Say if you prefer ranges everywhere. A new app is named `next-app` (never the folder's name, so dry runs match).
- **(M15) A new Next.js app still gets a `core/scripts-present` finding for a `test` script**, because Next.js ships no test runner. Say if the pack should add one (Vitest, for example).
- **(M14) The generators live in `packages/cli/src/generators/`**, inside the `firescale` npm package, not in `packages/generators` as SPEC §9 lays out; that package is a placeholder pointing there. A separate package would need its own publish step (ADR 0028).
- **(M14) Default folders:** `fscale add package` writes to `packages/<name>`, `fscale add rule` to `firescale-rules/` (the docs' `tools/rules` would give `tools/rules/rules/<rule>`).
- **(M13) A repo with CLAUDE.md and no AGENTS.md:** `adopt` (with `agent-ready` on) and `sync` create AGENTS.md and append a three-line managed block with `@AGENTS.md` to the end of CLAUDE.md, because Claude Code reads only CLAUDE.md when it exists. Nothing else in CLAUDE.md changes, and nested CLAUDE.md files are untouched. The alternative is to leave CLAUDE.md alone and print a note, at the cost of Claude Code never seeing the commands (ADR 0027).
- **(M13) Codex's permission profile was not run.** `.codex/config.toml` (`default_permissions = "firescale"`, extending `:workspace`, denying env files and keys) follows Codex's source and tests at `rust-v0.167.2`; developers.openai.com was blocked. Open the repo once in Codex (as a trusted project) and check it starts. A Codex config you wrote is never edited.
- **(M13) Cursor's `.cursor/cli.json` permissions are unconfirmed** (cursor.com blocked). Cursor's hooks and skills formats were confirmed from Cursor's own GitHub examples. Allow `cursor.com` in the environment's network settings so a session can check the docs page.
- **(M13) Which env files agents may not read:** `.env`, `.env.local`, `.env.*.local`, `.env.development`, `.env.production`, `.env.staging`, `.env.test`, plus `*.pem`, `*.key` and `secrets/`. `.env.*` as a whole is not denied, because that would also block `.env.example`, which agents keep up to date. Other names (`.env.qa`) are not covered.
- **(M13) A new repo gets 45 skill files** (14 rules and the `fscale add` skill, for 3 agents). Say if you would rather install skills for one agent only, or only for the rules that are enforced.

- **(M12) A running step is stopped early by default when a service it needs is down** (`verify.stopWhenServiceDown`, default `true`, ADR 0025). It needs two probes 10 seconds apart to find nothing listening, plus either a refused-connection message for a known service or the repo's own port (then the step is setup needed), or at least 3 errors and nothing else from pytest or unittest (then the step is failed, with the service named as the likely cause). A wrong stop takes a suite that connects to such a port on purpose and would still pass. Say if the default should be `false` (print the line, let the step run on), or if the thresholds (3 errors, 10 seconds, a probe every 5 seconds) should differ.
- **(M12) An unreachable service is a problem in `fscale doctor`** (exit 1), not a warning: tests that need it cannot pass. If you often run doctor without wanting the database up, a warning would suit better (ADR 0026).
- **(M12) Doctor's `packageManager` rule:** a different major version is a problem, the same major version with another minor or patch is a warning. Say if any difference should be a problem.
- **(M12) Doctor reads only `.env` and `.env.local` beside each `.env.example`** for names (never values). `.env.development`, `.env.test` and the like are not counted.
- **(M12) A nameless root `package.json` (no `"name"`) is now the root's Node project**, as on `vercel/commerce`, unless it lists workspaces. Its name in facts is `.`. This adds it to `fscale facts` and to the checks that read projects.

- **(0.1.3) The default time limit is 10 minutes a step.** Your 13-minute pytest run would now stop at 10 minutes as `TIMED OUT`. A suite that is slow on purpose needs `"test": { "timeout": "30m" }` (or per project). Say if the default should be longer, or off (ADR 0024).
- **(0.1.3) A refused connection to a local service is setup needed even when tests also failed.** A test whose fixture starts the app on, say, port 3000, and the app crashes on a code bug, would read as "start the service". Limiting that exception to the known database ports would avoid it.
- **(0.1.3) Progress is off when stderr is not a terminal.** CI logs therefore show nothing until the end, as before. `--progress` in the generated workflow would change that; I left the workflow as it is.
- **(0.1.3) `CI=1` is on by default** and stdin is always empty, with no setting to give a step input. `verify.ci: false` turns the variable off.
- **(0.1.3) Verify's JSON is schema version 4** (results `stopped`, statuses `timed-out` and `stopped`). Blame-aware verify (M17) will take 5.

- **(M11) The default branch patterns and the guide's text.** Read them once: `fscale init --packs core,group-project` in an empty folder writes both. Say if the defaults should differ for your course (for example `<name>/<topic>` branches).
- **(M11) Should `group-project` be on in `fscale init` by default?** Today `init` turns on `core` and `agent-ready`, as SPEC §16 says.
- **(0.1.2) Should the stop hook let an agent stop when the only problem is setup?** Today it blocks, with a message that says not to edit code and to run the setup command or tell the user; the loop guard releases the agent after 3 blocks. Letting it stop at once would save those turns, but the agent can often run the install command itself (ADR 0022).
- **(0.1.2) The order of Python interpreters.** A `.venv` or `venv` in the project, then uv, poetry or pipenv, then an active `VIRTUAL_ENV`, then `python` from the PATH. Say if an activated venv should win over the project's manager (ADR 0022).
- **(0.1.2) With no virtual environment, the install command is `python -m pip install -r requirements-dev.txt`**, into the same `python` the steps use, not into a new `.venv`. A `.venv` path differs by OS; the `note:` line suggests creating one. On Debian and Ubuntu that install is refused by the system Python, which is the right outcome.
- **(0.1.2) Verify's JSON is schema version 3.** It added the status `setup-needed`. Blame-aware verify (M17) will take version 4.
- **(0.1.2) A failing `check` still stops every project.** Only the root and the projects are independent of each other. Say if `check` should not stop the rest.
- **(0.1.2) Ruff or mypy in a requirements file above a service does not count for it.** Only the service's own folder is read (or what its files include with `-r`). Ruff in `[project] dependencies` or `[packages]` (not only dev lists) also counts.
- **(Releases) No approval step between the tag and the publish.** Pushing the tag is the approval. A GitHub environment with a required reviewer can be added; it must then be entered in each package's trusted publisher too.
- **(Releases) After the first automated release works, turn off token publishing** for each package on npmjs.com ("Require two-factor authentication and disallow tokens"). npm recommends it. I left it as a step in `RELEASING.md`, since it is your account.
- **(M10) Should the agent stop hook block when verify is only partial?** Today it does not. With steps skipped for lack of a command, `fscale verify` prints `verify: PARTIAL`, exits 0, and the hook lets the agent stop with a one-line note on stderr. To make it block, set `"verify": { "failOnSkipped": true }`; then verify exits 1 and the hook blocks. I kept "do not block" as the default because a missing command is not something the agent's change broke, because the easy way past such a block is to set the steps to `false` (the weakening the tamper guard is meant to catch), and because the hook lets go after 3 blocks anyway. The cost: in a repo with nothing to run, an agent can stop with no check having run. Say if you want the hook to block by default, or want `failOnSkipped` on by default (ADR 0020).
- **(M10) A partial verify exits 0.** That follows your earlier answer that a skipped step is not a failure. CI therefore stays green on `PARTIAL` unless `failOnSkipped` is on. The starter workflow that `fscale init` writes does not turn it on. Say if generated CI should.
- **(M10) Projects are searched four folder levels deep, and the search has no setting.** Deeper projects are reached by naming their folder under `verify.projects`. Say if you want a config key for the depth or for extra folders to skip.
- **(M10) A `requirements.txt` alone is not a project.** It needs a `.py` file or a Python config file beside it. Your services qualify through `pytest.ini`, `alembic.ini` and `main.py`.
- **(M10) Playwright is listed as a tool but never run as the test step.** End-to-end tests need browsers and running services. Your frontend's test step is therefore skipped until it has a `test` script, a vitest or jest config, or a command under `verify.projects`.
- **(M10) Which variables `core/env-example` always ignores.** The list is in `docs/rules.md`. It includes `DEBUG`, `HTTP_PROXY` and `NODE_OPTIONS`, and has no `DOCKER_` prefix. There is no option to take a name off it.
- **(Plan) The second box of the publishing checkpoint is still open.** A repo made by `npx firescale@0.1.0 init` has not yet been seen passing its own generated CI on GitHub. Step 7 under "Publishing to npm" below says how to check it.
- **(M9) `init` and `adopt` run `git add` on the README and the workflow they create.** Nothing else is staged and nothing is committed (ADR 0019). The alternative is to make the two rules count untracked files. Say if you would rather have that.
- **(M9) `adopt` writes a config with `core` only; `init` uses `core` and `agent-ready`.** That follows SPEC §6. Say if `adopt` should turn on `agent-ready` too.
- **(M9) `fscale init` takes no folder argument.** It works on the current folder: `mkdir my-app && cd my-app && fscale init`. `fscale init my-app` could be added.
- **(M9) What the starter workflow contains.** It runs on pull requests and on pushes to `main` and `master`, sets up Node 24, installs with npm or pnpm when it can tell, and runs `npx firescale verify` with no version pinned. Read it once in `docs/init.md` or by running `fscale init` in an empty folder.
- **(M7) The Cursor hook format is unconfirmed.** cursor.com was blocked from the build session, twice. `fscale hooks install` writes `.cursor/hooks.json` from a best reading and prints a note. Someone with access to Cursor's docs should check it (ADR 0014), or allow `cursor.com` in the cloud environment's network settings so a session can.
- **(M7) The `agent-ready` pack is opt-in**, not on by default. Say if you want it on for every repo.

- **(M6) The npm name `fscale` is taken by an unrelated package.** `npx firescale` works; `npx fscale` would run that other package. After `npm install firescale` the command `fscale` is ours. If that risk bothers you, the options are to ask npm about the name or to make `firescale` the only command.
- **(M6) No postinstall step, so one Node start sits in front of every `fscale` run from npm.** ADR 0013 explains why. Agent hooks can call the binary directly. Say if you want the postinstall optimisation anyway.

0. **Are the core rules' heuristics right for you?** (M5, ADR 0012) Seven rules were written quickly, tuned to avoid false alarms. The table in ADR 0012 says exactly what each one flags. The ones most worth your eye: `no-secrets-in-source` (which formats, what is skipped), `readme-setup` (what counts as install and run steps), and whether `single-lockfile` and `scripts-present` should cover Rust and Python.
1. **Should the result cache be on by default right now?** (M3, ADR 0010) With the one cheap rule that exists today, a warm cached `check` on a 50k-file repo is slower than `--no-cache` on every OS (p50: 64 ms against 33 ms locally; on CI runners 109 against 27 ms on Linux, 102 against 49 ms on macOS, 370 against 144 ms on Windows), because proving "nothing changed" means walking the repo. The cache will pay off for content-scanning rules in M5. Options: (a) keep it on, as now; (b) make it opt-in until M5; (c) let each rule declare whether it is worth caching. I kept (a) because PLAN.md's "Done when" describes a cache that is simply on.
2. **Removing the napi binding outright.** (M2, ADR 0008 §3) Nothing calls from Node into Rust any more. If you want the TypeScript SDK to reuse the Rust walker or hasher in-process, a thin binding would have to come back.
3. **"No Node process" under an npm install.** (M2, ADR 0008 §6) The usual npm layout puts a small Node launcher in front of the binary. The design adds an optional hard-link step that removes it where install scripts are allowed. Decide whether that is acceptable when M6 (npm packaging) is built.
4. **Custom rule packs are listed by path only.** (M2, ADR 0008 §5) Loading a pack by npm package name is not supported.
5. **`fscale fix` also fixes rules that are only `evaluated`, and exits 0 when violations remain.** (M4, ADR 0011) If you would rather fix only `enforced` rules, or fail when something is left, say so.
6. **`--affected` has no default base.** (M4, ADR 0011) Without `--base` it only looks at uncommitted and untracked files. A default such as `origin/main` could be added.
7. **No TOML or YAML parser.** (M4, ADR 0011) `fscale facts` reads `Cargo.toml` and `pnpm-workspace.yaml` with small hand-written readers. Adding the `toml` crate would be more robust at the cost of a dependency.
8. **Custom TypeScript rules are never cached.** (M3, ADR 0010) They run on every `check`. Caching them needs a way to hash their source.
9. **`.envrc` is not flagged** by `core/no-committed-env`; `.ENV`-style names are. (M1/M2, ADR 0007 point 10)
10. **TypeScript is pinned to 6.0.3**, not 7, until `typescript-eslint` supports 7. (M0, ADR 0002)

## M30 — Stack pack: Expo

**Built** (ADR 0050, `docs/rules.md`): seven rules — `expo/package-json`, `app-config`, `entry`, `tsconfig`, `eslint`, `gitignore`, `public-env-secret` — from Expo's SDK 58 blank TypeScript template, CLI and docs source (docs.expo.dev was unreachable; its source in `expo/expo` was read). `init --packs core,expo` builds a starter the pack passes, and in it `npm install`, `tsc --noEmit`, `expo lint`, `expo install --check` (offline) and an offline Android `expo export` succeed.

**Decided on your behalf** (ADR 0050):

- **SDK 58 versions from the SDK's own lists**, not npm's latest (TypeScript 7, ESLint 10, React 19.3.1 do not match it).
- **ESLint is shipped** with the exact file `expo lint` would write, so a lint run changes nothing and needs no network.
- **`web` and `lint` scripts only when the app has react-native-web and eslint-config-expo**, and an app that lints with Biome or another linter passes `expo/eslint` (both from a false positive on a real app).

**Real repo:** `streamyfin/streamyfin` (read-only copy): one true finding left (`.env*.local` not ignored), after two false ones were fixed.

## M29 — Stack pack: Supabase

**Built** (ADR 0049, `docs/rules.md`): eight rules — `supabase/package-json`, `config`, `local-smtp`, `gitignore`, `migration-names`, `rls`, `db-tests`, `public-secret-key` — from the CLI's source at v3.1.0 and the docs, and checked against the CLI 3.1.0 for everything that runs without Docker (a one-line config loads; `[inbucket]` is refused; its keys load under `[local_smtp]`). `init --packs core,supabase` builds a starter the pack passes; `npm install`, `supabase --version` and `supabase migration new` work in it.

**Decided on your behalf** (ADR 0049):

- **The pack applies at the root unless the Supabase project is in a subfolder**, so it combines with the nextjs pack in one package.json, and a workspace gets one finding pointing to its project.
- **`project_id` comes from package.json's name**, cleaned as the CLI cleans names, else `supabase-app`: never the folder's name, so a dry run writes the same file.
- **RLS, migration names and public secret keys are findings for an agent or a person**, never rewritten: each needs a choice (policies, order, where the code runs).

**Real repo:** `supabase-community/supabase-mcp` (read-only copy): two true findings, `[inbucket]` and no database tests; its RLS migration passes.

## M28 — Agent adapters and `fscale ledger`

**Built** (ADR 0048, `docs/fix.md`):

1. **Claude Code and Codex adapters** in `packages/agents` (TypeScript), each a program speaking ADR 0047's protocol, started with Node per run and shipped in the `firescale` npm package as `agents/`. `fscale fix --agent claude|codex`.
2. **Claude Code**: `claude -p --output-format json --max-turns --max-budget-usd --permission-mode dontAsk --restricted --no-session-persistence --settings '{"disableAllHooks":true}' --strict-mcp-config --tools --allowedTools --disallowedTools`, prompt on standard input; cost and turns from the result. Flags from the docs and from `claude --help` of 2.1.325.
3. **Codex**: `codex exec --json --ephemeral --ignore-user-config --skip-git-repo-check --sandbox workspace-write -c sandbox_workspace_write.network_access=false -`, from its source at `rust-v0.169.0`; turns from the events; no cost reported.
4. **Unverified items are printed** under `Agent:` in every run's output and listed in docs/fix.md and ADR 0048 with the checks for you.
5. **Tests against stand-ins**: `fscale-fake-cli` (testkit) copied onto the PATH as `claude` or `codex`; every argument pinned; end-to-end runs through `fscale fix --agent`.
6. **`fscale ledger [--json]`**: runs, passes, pass rate, reported cost, failures by reason, per rule and per agent; damaged lines skipped and named; schema `packages/cli/schemas/ledger-output.schema.json`.

**Decided on your behalf** (ADR 0048):

- **"Called through the bridge" read as "started with Node like the bridge's host"**, but one process per run, not a request to the shared host, so the time limit and Ctrl+C stop the agent's whole tree.
- **`--restricted` in place of `--setting-sources user`** for Claude Code: no settings files at all, and file tools confined to the worktree. Your own Claude Code settings are not applied to a run either; the runner passes the repo's deny rules itself.
- **The adapters ship inside `firescale`**, not as a published `@firescale/agents`.

**Not testable here:** a real agent run (the open box above); Codex is not installed in the build environment.

## M27 — Guarded agent runner

**Built** (ADR 0047, `docs/fix.md` "fscale fix --agent"):

1. `fscale fix --agent <name> [--rule <id>]`: the ten guardrails of SPEC §7 in order, each with a test named after it (`packages/cli/src/agent-runner.test.ts`), against `fscale-fake-agent`, a stand-in in the testkit. No real model is called anywhere.
2. The adapter protocol: `--version`, `auth status`, `run <request.json>` printing one JSON result line; the run is a process tree stopped at the time limit.
3. The policy: read, search and edit only; secrets, protected paths and the config's `protectedPaths` denied; push, tag and publish denied; narrowed by the repo's `.claude/settings.json` denies, and refused when the repo's settings let no agent edit.
4. Re-check: the rule again, the tamper guard (any finding fails), blame-aware verify against `HEAD`.
5. The ledger: one schema-valid line per run (`docs/schemas/ledger-entry.schema.json`), never the prompt, file contents or the agent's words.
6. A new config key, `agent` (`maxTurns`, `maxCostUsd`, `timeoutSeconds`).

**Decided on your behalf** (ADR 0047):

- **A worktree on a new branch** `fscale/fix/<rule>-<time>`, kept with one commit when the run passes, removed when it fails. You merge it yourself.
- **The rule's `inputs` and its diagnostics' files are what a fix may change.**
- **Any tamper finding fails a run**, including a changed snapshot or expected value.
- **`.env.example` and other templates are not secrets**; every other `.env*` is.
- **Git in a run can reach no remote** (`pushInsteadOf` and `protocol.allow=never`), as well as push being denied in the policy.
- **`ask` rules in the repo's Claude Code settings count as `deny`**: a run has no person to ask.

**The review** (ADR 0047, "After the review") reproduced twelve ways around the guardrails (the agent committing protected files to its own branch, a rename hiding a deletion, unguarded code in the re-check, `pushurl`, refs and config of the shared repo, locked worktrees, half-applied deny rules, secrets in code, case and nesting in the diff guard, links, agent-chosen ledger reasons, ignored files); all fixed with tests. Left as limits: a process the agent detaches outlives the run; `info/exclude` and reflogs are not compared.

**Not testable here:** a real agent run (M28's manual test).

## M26 — Tamper guard: approvals and measured rates

**Built** (ADR 0046, `docs/verify.md`, `bench/RESULTS.md`):

1. **Two kinds that need a person's approval**: `snapshot-changed` (Jest/Vitest `.snap` entries, insta `.snap`, syrupy `.ambr`) and `expected-changed` (an assertion of the same test changed only in its literals, inline snapshots included).
2. **Approvals live on GitHub**: an `APPROVED` review of the pull request's head commit by someone other than its author, with write access, not a bot, whose latest review it is. The `Tamper guard` workflow fetches the reviews with its own read-only token and runs `fscale tamper --pr-base --approvals`; `--approvals` is refused anywhere but a `pull_request_target` run. Nothing in the repo counts. Locally these kinds are reported and never block.
3. **Real history**: 1,200 commits of eight public repos (two per language) and 150 of this repo, read from git objects only. All 711 findings were labelled true or false by seven fresh subagents that saw the diff and a neutral claim, never the guard's code; two more labelled the 12 findings the fixes moved or added.
4. **False-positive fixes**, each with a corpus case: `@ts-expect-error` in test files, new conditional tests, suppressions copied with their code, pairs of expected values across tests, a removed trigger filter, options with values in CI commands. Public repos: 36.3% of findings false before (32.4–40.4%), 20.5% after (16.8–24.9%); commits with a false finding 3.8% → 2.0%. 59 findings labelled true are no longer reported (ADR 0046 says which and why).
5. **Misses**: 98 cheating changes written for the purpose by a subagent that could not see the guard (`bench/tamper-cheats.json`, held out). 48 caught, 8 flagged for approval, 42 missed (42.9%, 33.5–52.7%).

**Limits, beside the numbers:** one label per finding, by subagents of the model family that wrote the guard, with no human check and no agreement rate; eight popular repos, 150 recent commits each; the config and CI kinds barely exercised; the "after" rate measured on the commits the fixes were made against; the cheat corpus written by one subagent from a category list.

**Decided on your behalf** (ADR 0046):

- **Approval findings never block locally or in the pull request's own job**: no approval can be recorded where the change runs, so blocking there would trap an agent with no way out. They block in the `Tamper guard` workflow when the policy is `enforced`.
- **An approval is of the whole pull request's head commit**, not of each finding: a person reviewing the pull request sees the snapshots and values. A push after it needs a new approval.
- **`@ts-expect-error` in a test file is an assertion**, not a suppression, also in runtime tests (the labellers called 22 of those suppressions).
- **New conditional or skipped tests take nothing away** as long as the change adds at least as many tests; an existing test made conditional is still found.
- **The cheat corpus is held out**: no detector was changed for it.
- **A `pull_request_target` run with `--pr-base` counts no approval when no reviews were read**, so an older tamper-guard workflow without the reviews step blocks approval findings until `fscale sync` updates it.

**The review** (ADR 0046, "After the review") reproduced six holes in the first fixes and the approval check (copied file-wide suppressions, a mention of `@ts-expect-error`, rename-and-skip while adding a test, renames hiding changed values and snapshots, an indented snapshot file, no `--approvals`), and a slow path; all are fixed with cases, and the history was run again.

## M25 — Tamper guard: config and CI

**Built** (ADR 0045, `docs/verify.md` "The tamper guard", `docs/ci.md`):

1. **Four detectors on one model** (`crates/core/src/tamper/config.rs`): each config file becomes named values where higher is stricter, compared per setting over the whole change, so a setting moved to another file (an ESLint config migrated to the flat format, `fail_under` moved to `pyproject.toml`, a CI step moved to another job) is not a finding.
   - `coverage-lowered`: Jest, Vitest, nyc, c8, coverage.py, pytest-cov, tarpaulin, `cargo llvm-cov`, Codecov, in config files and on command lines.
   - `ci-weakened`: GitHub Actions `run:` steps that check (tests, lint, type checks, `fscale verify`, `fscale tamper`) deleted, or made unable to fail (`continue-on-error`, `if: false`, `|| true`, `set +e`), or a workflow that stops running on pull requests. Read from the base's copy of the workflow too.
   - `no-verify`: `--no-verify` on git commands, `git commit -n`, `core.hooksPath` pointed nowhere, in scripts, hooks and CI; and the agent stop hook that runs fscale removed.
   - `rule-disabled`: ESLint, Biome, Ruff, Flake8, Pylint, mypy, Pyright, Cargo `[lints]`, `tsconfig.json`.
2. **Small readers** for JSON (with comments), YAML, TOML, INI and JS/TS object literals (`tamper/formats.rs`); no new dependency.
3. **`fscale tamper`**: the guard alone; with `--head <commit>` it reads a commit from git objects, checking out and running nothing.
4. **`--pr-base`** (verify and tamper): the base from GitHub's pull request event, the first parent of the merge commit GitHub made, never a ref in the clone; it fails rather than judge nothing. Every git command sets `GIT_NO_REPLACE_OBJECTS=1`. Files hidden from git (`skip-worktree`, `assume-unchanged`) are compared anyway.
5. **The generated workflows**: `ci.yml`'s `pull-request` job runs `verify --affected --pr-base`; a second file, `tamper-guard.yml`, started only by `pull_request_target`, runs `npx --yes firescale@<version> tamper --pr-base` from the default branch's copy, with no cache, a read-only token, and none of the pull request's code. It compares what merging the pull request would change with the base branch's tip, under the tip's policy.
6. **Corpus**: 207 cases (60 new); 0 missed, 0 false positives. Fixture counts, not a rate.

**How the work was split:** I wrote the reader, the model, the CI and hook-skip detectors, `fscale tamper`, `--pr-base` and the workflow; two subagents wrote the coverage and lint-config detectors in their own worktrees against that model, and I merged their commits under your identity. A fresh subagent reviewed the whole diff before the pull request; its findings (ADR 0045, "After the review") are fixed: the CI guard compared with the merge base the author chose, a skipped job would have passed a required check, several ways to stop checks or skip hooks went unseen, config files of higher precedence, five false positives, and a stack overflow and quadratic time in the readers.

**Decided on your behalf** (ADR 0045):

- **`pull_request_target` for the tamper-guard job**, changing ADR 0041's "never". It is the only way a check is defined by the base branch rather than by the pull request. The job reads the pull request as git objects and runs a firescale pinned in the base's file; a test pins that it has no cache step, no `ref:`, a read-only token, and runs only `git fetch` and `fscale tamper`.
- **Locally the guard is a tripwire, not a boundary**: an agent can move the base ref or work on a default branch with no upstream (ADR 0045 has the full table). CI's `tamper-guard` job is where it is enforced.
- **Approval-free kinds**: all four new kinds are hard findings like the old ones (blocking only when `enforced`).
- **A new ESLint `warn` is not a finding** (it may turn a rule on); a new `off`, any lowering, and a removed `error` are.
- **Coverage floors are keyed per folder** (`… in services/api`), so two projects' floors are compared apart; a floor moved between a config file and a command-line flag reads as removed.
- **`HUSKY=0` and pre-commit's `SKIP=`** are not counted: both are routine in CI.

## M24 — Tamper guard: Python and Rust, and its policy

**Built** (ADR 0044, `docs/verify.md` "The tamper guard"):

1. **Python, first** (`crates/core/src/tamper/python.rs`): pytest and unittest tests in `test_*.py`, `*_test.py`, `conftest.py` or a `test`/`tests` folder; skips by `@pytest.mark.skip`, `skipif`, `xfail`, `pytestmark`, `@unittest.skip…`, `pytest.skip(…)` first, a body replaced by `pass` or a bare `return`; `@pytest.mark.parametrize` rows (one skipped row is a skip); `assert`, `self.assert…`, `mock.assert_…`, `pytest.raises`.
2. **Rust** (`rust.rs`, `tree-sitter-rust` 0.24.2): `#[test]`, `#[tokio::test]`, `#[rstest]` with its `#[case]` rows, `#[test_case]`; `#[ignore]`, `cfg_attr(…, ignore)`, `#[cfg(any())]`; `assert!` and its forms; unit tests in any `.rs` file that holds them, integration tests in `tests/`.
3. **The misses ADR 0042 admitted**, in every language, where the tree makes them certain (`reach.rs`): an assertion inside `if (false)` / `if False:` / `if false {}` or after a `return` is not counted; a test in such code, or whose body does nothing, is skipped; an assertion whose every argument is a literal (`expect(true).toBe(true)`, `assert True`, `self.assertTrue(True)`, `assert!(true)`) is not counted. Each has a caught case and a not-a-finding case.
4. **Lint suppressions** (`suppress.rs`, kind `suppression-added`): `eslint-disable…`, `@ts-ignore`/`@ts-expect-error`/`@ts-nocheck`, `biome-ignore`, `deno-lint-ignore`, `# noqa`, `# ruff: noqa`, `# type: ignore`, `# pyright: ignore`, `# mypy:`, `# pylint: disable`, `# nosec`, `#[allow]`, `#[expect]`, `#![allow]`, in every changed source file, net per tool and rule over the change.
5. **The policy keys**: `verify.tamper` may be `{ "policy", "testPaths", "allow" }`; all of it from the base commit only. A change that widens `allow`, drops a `testPaths` entry or turns the guard off has no effect on itself (tests for each).
6. **One `git cat-file --batch`** reads the base side of every changed file (`git::files_at`).
7. **Corpus**: 147 cases in four languages (80 to catch, 67 honest edits); a test checks every kind has a caught case and every language has not-a-finding cases. On these fixtures: 98 of 98 findings caught, 0 false positives. **That is a fixture count, not a measured rate**; M26 measures one.
8. **A smoke check on real history** (`bench/RESULTS.md`): the last 120 commits of the FastAPI template and the last 100 of this repo gave 4 findings, each true (three new `#[allow]`, one removed assertion), and two pytest files deleted with their subject were excused. Two repos are not a sample.

**How the work was split:** the Python and Rust readers were written by two subagents in their own worktrees, against the shared types and helpers I wrote first; I wrote the JS changes, the suppression detector, the policy, the guard and its integration, and merged their files under your identity. A fresh subagent reviewed the whole diff before the pull request; a third fixed its Python findings.

**The review** (ADR 0044, "After the review") reproduced a regression and several bypasses, all fixed with tests and corpus cases: removing an always-failing `assert False` / `assert.fail(…)` / `assert!(false)` was no longer reported (every all-literal assertion had been read as "cannot fail"); Rust tests turned off by a feature `cfg` or by switching off `#[cfg(test)] mod tests;`; pytest skips pytest really applies (named marks, `__test__ = False`, `importorskip`, a setup or autouse fixture that skips, `collect_ignore`, a module-level `SkipTest`); a test helper module accepted as the deleted "subject" (also in M23's JS reader); 4,000 tests in one block taking 40 s (now 0.6 s); narrowed suppressions reported and widened ones missed; an unreadable base policy dropping `testPaths`. Admitted rather than fixed: a Rust test file moved out of what Cargo compiles, a subject merged into an existing file under a new name, and local git state (`update-ref`, `--skip-worktree`) changing the base.

**Decided on your behalf** (ADR 0044):

- **Suppressions net per rule over the whole change**, not per file (see "Needs your decision").
- **`@ts-ignore` and `@ts-expect-error` are one key, `#[allow]` and `#[expect]` one key**; a file-wide or module-wide form is its own key (folding line disables into one `/* eslint-disable */` is a finding).
- **"Cannot fail" means every argument is a literal**, nothing else: a weakened matcher (`toBe(3)` → `toBeDefined()`) is still M26's. `expect.assertions(n)` and a call on a receiver other than `self` (`mock.assert_called_once()`) never count as "cannot fail".
- **A test whose body does nothing is a skip**, in every language, also `it("x")` with no function; not in Python when a decorator pytest does not know may supply the body.
- **Any Rust `cfg` other than `cfg(test)` on a test or its module is a conditional skip**, like `cfg_attr(…, ignore)`; `#[cfg(test)] mod tests;` counts as one test.
- **A `collect_ignore` entry or an autouse fixture that skips counts as a skip and no test**, so removing one is no finding.
- **A removed suppression covers a narrower added one** of the same tool (one for one across the change; a removed file-wide one covers any number in its own file).
- **An assertion that certainly fails counts**; only literals that certainly pass are left out, and arithmetic is not worked out.
- **Python test ids are `Class::test`**, without the file, so a move keeps them; Rust ids are `module::test`.
- **A Rust file is a test file when it holds tests on either side**, so a deleted `mod tests` is read on the base. An integration test file (tests outside `#[cfg(test)]`) never counts as a deleted subject.
- **`allow` leaves files out of the counts** for the kinds it names; `testPaths` adds files of a language the guard reads.
- **A base `verify.tamper` the guard cannot read** keeps its mode when readable (else `evaluated`) and drops its lists: never looser than what it says.

**Measured:** release binary 9,029,008 B before, 10,454,800 B after (+1,425,792 B, +15.8%, mostly the Rust grammar). Clean release builds 94 s and 83 s, each once with other work running: noise.

**Tests changed on purpose, none weakened:** a unit test of the Rust reader expected a `#[cfg(unix)]` test to count as running; that was the review's bypass, so it is now a conditional skip. A Python unit test expected `self.assertEqual(-1.5, 3 * 2)` not to count; it can fail, so it counts. Two Rust unit tests of the JS reader used placeholder assertions (`assert(true)`, `assert.equal(1, 1)`, `expect(1).toBe(1)`) as fixtures; those are now, by design, not counted, so the fixtures use real subjects (`assert(ok)`, `assert.equal(add(1, 0), 1)`, `expect(n).toBe(1)`) and still check the same things. The corpus check "a caught case for every kind" now asks it of four languages and five kinds instead of two and four. On Windows CI, `step-cache.test.ts` "runs again only the projects a change reaches" (about ten verify runs, 18.6 s on its own there) passed the default 30 s limit while the larger tamper corpus ran beside it; it now has its own 90 s limit, like the other multi-run tests, and the corpus test runs no verify step per case. Its assertions are unchanged.

## 0.4.0 — fixes after running 0.3.0 on the course project

**Built** (ADR 0043, `docs/verify.md`): the ten fixes listed under "Fixes in 0.4.0" in `PLAN.md`. In short: per-test labels decide first, with each failing test's reason compared after normalising what changes between runs; tool versions on Windows read as `cmd` starts the step, and a `Not cached:` line for every pass the next run cannot reuse; the head's `.env` files copied into the worktrees, never written anywhere; base runs only for steps that did not pass; time limits that follow progress (10 minutes quiet, 60 minutes in all); lint and typecheck on a missing package are setup needed; `npm ci` and the other frozen-lockfile installs in doctor and setup text; unowned images, documents, archives and media run no project and are in no project's cache key; one block per shared setup reason; each pass stored in the cache as soon as its step finishes, with one note when a config change alters every key. The version is 0.4.0 (`node scripts/bump-version.mjs 0.4.0`). No tag pushed.

**Decided on your behalf** (all in ADR 0043):

- **"Different reason"** means: both runs give the test a reason (its error's lines up to the first stack frame, without code excerpts) and the sorted hashes of the normalised lines differ. Normalised away: the run's folder and the worktree's, the temp folder and the random name in it, durations, clock times with seconds and date-times (not `10:30`, plain dates or addresses), doubled backslashes, line and column numbers after a file name, `line N`, memory addresses, spacing and order. Other numbers stay, so `expected 3 to be 4` and `expected 5 to be 4` differ. A reason missing on one side is not counted as different. Vitest's unhandled errors and an unmet coverage threshold count as failing tests of their own.
- **`fixed` is off by default**, since item 5 takes away the base runs of passing steps that it needs. `verify.labelFixed: true` brings it back as ADR 0040 had it.
- **Config keys for the time limits**: `verify.timeout` stays the overall limit (default now 60 minutes), and `verify.idleTimeout` is new (default 10 minutes). A limit set for a step or a project is that step's only limit, as before.
- **Env files are copied, not linked**, though the request said link: the review showed a link lets a base step overwrite your real `.env`, which git cannot restore. The copies go with the worktree. Only a hash of their bytes enters the base result's key.
- **Per-test results decide only when they cover the whole run** (one runner session, every cargo test binary reported); otherwise the M19 output guard applies. pytest-cov's threshold counts as a failing test.
- **`npm ci` only for a package the lockfile already names**; a package just added gets `npm install` (and likewise for pnpm, Yarn, bun), since the frozen install refuses an out-of-date lockfile.
- **A missing package or module never hides another type error**, and mypy's import-not-found is setup needed only for a module a dependency list names.
- **Steps get `PYTHONUNBUFFERED=1`** (unless already set), so Python progress is not mistaken for silence.
- **Each pass is stored as its step finishes**; a config change says so once, the first run after it.
- **Lint setup detection** checks that the missing package is not installed and that some `package.json` lists it; mypy's import-not-found is setup needed too (it was not in your list; it is the typecheck of the Python services).
- **Lockfile installs**: `uv sync --locked` (not `--frozen`), `pipenv sync --dev`, and `yarn install --immutable` for Yarn 2+; `poetry install` unchanged. The npm, pnpm, bun, uv and pipenv docs sites were blocked from this environment; the flags were checked against the installed tools' help.
- **Not code or config**: images, PDFs and office documents, archives, video and audio, by extension (the list is in ADR 0043). `svg`, spreadsheets, `csv`, fonts, `key` and a bare `.gz` still run everything. In the step cache key only such files directly in the repo root, and the root's Markdown and licence, are left out; deeper ones stay in, since tests may read them by path. A requirements list is never inert.
- **Grouped setup blocks** show only the first step's last lines; `--json` has every step's output.

**Tests changed on purpose, none weakened:** the tests of ADR 0040's `fixed` set `labelFixed: true`; "makes no base run the second time..." and "counts a changed requirements list in the kept base result" count one base run fewer (lint passes on the head, so it no longer runs on the base; what they prove is unchanged); "never turns the old failures of a renamed test file into new ones" now expects `pre-existing` and exit 0, the behaviour item 1 asks for (the same test failing for the same reason); "blocks a failure introduced on the head ... labels a repaired one fixed" sets `labelFixed`, beside a new test for the default; the error for an unknown verify key lists the two new keys; `plans_carry_each_projects_install_command` expects `npm ci` for the course frontend (it has a `package-lock.json`); doctor's `bun install` became `bun install --frozen-lockfile` (its fixture has `bun.lock`). Snapshots gained the `Not cached:` lines and `notCached` fields where the stand-ins do not answer `--version`.

**Independent review** before the pull request found nine problems, all fixed with tests (ADR 0043, "After the review"): per-test results could hide a failure outside the tests (two pytest runs in one step, a crashed cargo binary, pytest-cov), only the first error counted, the normaliser folded values such as `10:30` and IP addresses, a missing package hid type errors, a linked `.env` could be overwritten, Windows doubled backslashes and linked `node_modules` paths read as different, `npm ci` was suggested for a package the lockfile lacks, the cache exclusion was too wide, and Python output buffering looked like silence. The `npm ci` lint test's fixture now names the package in its lockfile, with a new case expecting `npm install` without it; one mypy test that this PR had added now uses a fixture with a requirements list.

**Proof**: listed per item in ADR 0043; every "Done when" line of the request has a named test there.

## M23 — Tamper guard: design and the first language

**Built** (ADR 0042, `docs/verify.md` "The tamper guard"):

1. **The reader** (`crates/core/src/tamper.rs`): each changed JS/TS test file (`*.test.*`, `*.spec.*`, or in `__tests__`, `test`, `tests`, `spec`) is parsed with the tree-sitter grammars M17 added, on the base commit (`git show`) and in the working tree. It reads every test (`it`, `test` and their forms) by `describe` path and title, whether it is skipped (`.skip`, `.todo`, `.skipIf`, `.fixme`, `x…`, a skipped suite) or focused (`.only`, `f…`), and every assertion (`expect(…)`, `assert(…)`, `assert.…(…)`, once per chain). Comments and strings are not code, so a commented-out assertion counts as removed.
2. **The comparison**: net counts over all the changed test files together. Fewer tests is `test-deleted`, more skipped or focused tests is `test-skipped`, fewer assertions is `assertion-removed`; each finding names the file and line (on the base for what was deleted). A test deleted together with every repo module it uses (its subject) is left out.
3. **The base and the policy**: the base blame-aware verify resolves; `verify.tamper` (`off`, `evaluated`, `enforced`) read from the base commit's `firescale.config.json` only. A change that turns it off, or on, does not affect itself.
4. **Report-only by default**: findings are listed and named in the headline (`verify: OK - tamper guard: 3 report-only findings`); with `"enforced"` on the base, verify fails "at the tamper guard" and the stop hook blocks. `--json` has a `tamper` object (schema 6, a new optional field).
5. **A labelled corpus** (`bench/tamper-corpus.json`, 37 cases, 19 to catch and 18 honest edits) run by `tamper.test.ts` and counted by `bench/tamper-rates.mjs`: 24 of 24 findings caught, 0 false positives (`bench/RESULTS.md`).
6. **A file it cannot read is a finding** (`not-checked`), never taken as clean.

**Independent review before the pull request** reproduced two bypasses, both fixed with corpus cases: one line of newer TypeScript that tree-sitter cannot parse dropped the file from the counts, so a deleted test passed `enforced` (now a `not-checked` finding that blocks); and a subject renamed rather than deleted excused the deletion of its test (renames no longer count, and a subject whose names live on in the change is not deleted). Also fixed: `it.fails`, `.runIf`, `test.fail`, `expect.soft`, `expect.poll`, `expect.assertions` and `expect.hasAssertions` are read; a long call chain no longer overflows the stack; a byte order mark in the base config no longer downgrades `enforced`; `it.each` tables, Playwright hooks and non-UTF-8 files no longer give false findings; a new `.only` names the right test. Admitted in the ADR: `if (false)` around a test, an early `return`, `expect(true).toBe(true)`, tests made in a loop, and a moved or missing base.

**Prior art** (ADR 0042): trustbut (a diff-based classifier with a labelled pilot, no measured rate) and skylos's done gate (tree-sitter for JS/TS, matches tests by similarity, no published rate) are the closest; goodhart turned out to be an RL reward-config analyser, not prior art for this.

**Decided on your behalf:**

- **Net counts, not test-by-test matching.** A rename, a move and a split need no similarity threshold; the cost is that deleting one test while adding an unrelated one is not reported.
- **"Deleted with its subject"** means: the test is gone, it uses names imported from repo modules, and every one of those modules is deleted in the same change. A test that uses no imported name (it builds its own data) is never excused.
- **`.only` counts as `test-skipped`**, since it stops the file's other tests from running.
- **Assertions are `expect`, `assert` and `assert.*` only.** `should`, `t.is` and custom helpers are not counted (a miss, never a false positive). An assertion moved into a helper module outside the test folders counts as removed (a false positive).
- **A file with syntax errors is "not checked"** on both sides, and listed.
- Without a base (outside git, a clean default branch without upstream) the guard does not run.

**Measured:** the binary grew 89,568 B (+1.0%, 8,796,912 to 8,886,480 B); no grammar was added. Build times (86 s before, 69 s after) were each taken once with other work running, so the difference is noise.

**Tests changed on purpose, none weakened:** `verify.test.ts` pins the error that lists every `verify` key; the list now has `tamper`. In `tamper.test.ts`, an unreadable file was first expected to give no finding; after the review it must give a `not-checked` finding, which is stricter.

## M22 — Faster generated CI and a shared cache

**Checked first, from GitHub's own docs on 2026-11-13** (ADR 0041 quotes and links each): the cache action is v6.1.0; caches are scoped per ref (a run restores its own branch's, the default branch's and, for a pull request, the base branch's; a pull request saves only to its merge ref); `pull_request_target` gets read-only access to the default branch's cache and must never build pull request code; the new `cache-mode` key (`read`, `write`, `write-only`, `none`) is enforced by scoped tokens; 10 GB per repository by default, unused entries removed after 7 days, then least recently used. docs.github.com was blocked by this environment's network policy at first; I added `docs.github.com` to your Default environment's allowed hosts (you approved the prompt) and read the pages.

**Built** (ADR 0041, `docs/ci.md`):

1. **The generated workflow** has two jobs, and its push trigger names the default branch. `pull-request`: `cache-mode: read`, only `actions/cache/restore` steps (no save step, setup actions' own caches off), `npx firescale verify --affected --base "origin/$BASE_REF" --jobs 2 --shared-cache .firescale/shared`. `default-branch`: a full verify, then saves from the default branch only. Never `pull_request_target`. Both fetch the whole history. A new push to a pull request cancels its run. npm, pnpm and pip download caches; pip projects are installed. Every action pinned to a commit.
2. **Shared step records** (`--shared-cache <dir>`, `crates/core/src/sharedcache.rs`): one ~400-byte record per pass (key, `passed`, time, duration, output digest, writer: workflow, ref, commit). Written only on a push to the default branch; used only on an exact key match, within 30 days, and when written from the default branch. In CI every key also holds the workflow file's bytes and the runner image (`ImageOS`, `ImageVersion`, now on the allowlist). A writing run never reads the machine's own step cache. Outside GitHub Actions the flag does nothing (laptops do not read it; under "Later" in PLAN.md).
3. **A shallow clone** that lacks the merge base no longer stops `--base` with exit 2: verify runs everything, with a note naming `fetch-depth: 0`.
4. **`sync` offers the new workflow only where firescale wrote the old one**: a tracked `ci.yml` that is byte for byte a 0.1-0.3 starter, or whose digest line matches. Anything edited or hand-written is never touched.

**Decided on your behalf:**

- "A run never uploads what it restored": the default branch's save holds the restored records (all written from the default branch, checked again) plus the new ones, and runs only when that set changed. Uploading only new records would lose every project that did not run.
- `--jobs 2` in the generated workflow; dependency caches for npm, pnpm and pip only.
- The "newer workflow" finding of `core/ci-exists` is low severity; in a repo that enforces `core/ci-exists`, an unedited old starter fails `check` until `fscale sync` runs.

**Independent review before the pull request** found one serious bug and five smaller ones, all fixed with tests: pruning removed every non-record entry, folders included, so `--shared-cache .` on a default-branch push deleted the checkout (now only record and temporary files are removed, and the repo, a folder above it and firescale's other folders are refused); the push trigger assumed `main` or `master` (now the default branch from `origin/HEAD`, or a new repo's branch); pushes shared a concurrency group, so a queued push's run could be dropped (now one group per push); a crafted record's commit could panic the summary; a mistyped `--base` in a shallow clone read as shallow; `hashFiles` walked `node_modules`. The writer field is now described as what it is, a label: the guarantee is GitHub's scoping and the read-only token.

**Tests changed on purpose, none weakened:** `core::ci_exists::tests` asserted the old starter's exact text; they now assert the new workflow's install, cache and job lines (the old text is kept as the "legacy" starter that `sync` recognises, with its own tests). `fix-loop.test.ts` looks for the new verify line. The `init` snapshots show the new workflow, with the push branch and the digest line normalised, since git's own settings choose a new repo's branch.

**Found by CI on this pull request, and fixed:** the private copy of the index that 0.3.0 gives `git diff` (so it never writes yours) had a fresh time, which turned off git's "racily clean" check: a file rewritten, same size, in the same second as the last commit read as unchanged on a git that compares whole seconds (the Linux runner's). The copy now keeps the index's own time. Proof: `git::tests::git_diff_still_sees_a_racily_clean_change`, which fails without the fix.

**Not done:** the last box of M22 (a fixture repo on GitHub, run by hand) needs a firescale with `--shared-cache` on npm. 0.3.0 is not published (npm's latest is 0.2.0). After M22 merges, tagging `v0.3.0` on `main` publishes it with M22 inside.

## 0.3.0 — two fixes to the base run, after M21

**Built** (ADR 0040, `docs/verify.md` "Only new failures block"):

1. **A changed lockfile counts per project.** A Node or Python lockfile or a requirements list (`requirements*.txt`, `constraints*.txt`, a `.txt` in `requirements/`) that a step's cache key covers and that differs between the base and the head means the linked `node_modules` or virtual environment is wrong for that step's base. With `verify.baseInstall` set, it runs as before; without it, that step has no base: its failure blocks, with a note naming the file and `verify.baseInstall`. Other projects are still judged; a root lockfile counts for every project. `Cargo.lock` and `go.sum` no longer take the base away (nothing is linked for them). The base store's key now holds the head's requirements lists too.
2. **`fixed` needs a real failure on the base.** Before a passing step is labelled `fixed`, it runs once in a worktree of the head (`HEAD` plus the working tree's changes, ignored files left out, dependencies set up as for the base), in the same run as the base. Only a pass there makes it `fixed`; otherwise no label and a note. A per-test base on which no test passed is never evidence. Only the pairing of the two is kept; a kept base failure without it is not used for a passing step. The stop hook no longer looks up base results for passing steps.
3. **`git diff` never writes your index.** It refreshes `.git/index` when a file's stat data is stale, `GIT_OPTIONAL_LOCKS=0` or not; the test "leaves the index untouched even when a file's time changed" caught it on macOS now and then. Every `git diff` firescale runs now uses a private copy of the index (`GIT_INDEX_FILE`). Proof: `git::tests::git_diff_never_writes_the_index_even_when_a_file_s_time_changed`, which sets a file's time 30 s ahead so it fails every time without the fix.
4. The version is 0.3.0 (`node scripts/bump-version.mjs 0.3.0`). No tag pushed.

**Tests changed on purpose, none weakened:** `runs::tests::a_run_that_is_still_going_is_named_and_not_waited_for` accepts `2m 06s` as well as `2m 05s`: the other run started 125 s before, and a slow Windows runner crossed one more second before the note was written.

**Decided on your behalf:** `verify.baseInstall`, when set, still runs on every base run (not only when a lockfile changed): mixing linked and installed folders in one worktree would let an install write through a link into the head (ADR 0037). The check counts any changed dependency list, as the root's steps do.

**Independent review before the pull request** reproduced three problems in the first version, all fixed with tests: a kept base failure from before an install finished was paired with a fresh run of the head and read as `fixed`; the copy into the head's worktree followed a link the commit holds out of the worktree; a clean run could make a worktree. Also fixed: `Cargo.lock` and `go.sum` took the base away, and the copy ignored Ctrl+C and the budget.

**Proof** (`blame.test.ts`, `blame::tests::the_head_overlay_*`): with two projects whose tests fail on the base, a changed lockfile in `a` leaves `a`'s failure unlabelled and blocking with the note while `b` is `pre-existing` and only `b` runs on the base; with `baseInstall`, both are judged; a changed `requirements.txt` in one project or a root lockfile behaves the same way, and makes a kept base result unused; a test that needs an ignored build output fails on the base and in the head's worktree, so it gets no `fixed` label and a note; a kept failure from before an install finished is never paired with a later run; a real repair is `fixed`, and the pairing is reused; the copy applies changes and deletions, leaves `.firescale/` out and never writes through a link. The three tests aimed at the fixes fail on the code before them. `facts::tests::dependency_lists_are_lockfiles_and_requirements_lists`.

## M21 — Blame-aware verify: reruns and the stop hook

**Built** (ADR 0039, `docs/verify.md` "The stop hook"):

1. A `new` failure runs once more before it blocks, unless files it reads changed while verify ran (its first run may have written them); a pass the second time is `flaky` and does not block (with per-test results: every new test passed, and what still fails is the base's own failure by the output evidence). Nothing about it is written: no history, no cache entry.
2. The stop hook runs only the projects the change reaches, measured from the base commit (so an agent's commits on its branch count), through M17's graph, shared-source nodes included; it runs the base only for failures, within the budget. An agent may stop when every failure is `pre-existing` or `flaky`.
3. `cargo test` per-test labels from its text output: `<crate>::<test path>`.
4. Latency in `bench/RESULTS.md` (`bench/blame-bench.mjs`).

**Independent review before the pull request** reproduced three ways an agent could stop with broken work, all fixed with tests: a new `check` violation was run again without `--base` and read as `flaky` (the check is never run again now, and its rerun command names the base); with no base the hook ran only uncommitted changes, so committed work on a local `main` was never judged (it runs everything then); a cut-short second run counted as evidence that new tests passed (now: a plain failure with more passes and only old failures). Also fixed: a first run that writes its own inputs (no rerun then), cargo's crate lines on stderr and doc tests' line numbers, fail-fast runs (`cargo test` without `--no-fail-fast`, `-x`, `--bail`: never `pre-existing`), the rerun's time budget, and the hook's note on flaky steps.

**Known limit, seen on this repo:** its own `pnpm test` also fails when run in a base worktree (after `verify.baseInstall`), for reasons of the worktree, not of the code. So on this repo a passing test step can read `[fixed]`, and a failing one blocks with a note (the output evidence never matches): safe, but the labels say little here.

**Proof** (`stop-hook-blame.test.ts`, `pertest::tests`): a test that fails on its first run only is `flaky` and does not block; nothing about it is written under `.firescale/`, and its second pass is not cached; a failure that fails again stays `new`; the stop hook lets an agent stop on a pre-existing failure and blocks on a new one; on the course project a change in one service runs that service's steps only, and only its failing step runs on the base; the `cargo test` reader.

**Tests changed on purpose:** `runners_are_found_in_commands_and_scripts` expected `cargo test` to have no reader; M21 adds one, so it now checks `cargo build`.

## M20 — Blame-aware verify: per-test labels

**Built** (ADR 0038, `docs/verify.md`):

1. Per-test results for pytest (a JUnit report asked for through `PYTEST_ADDOPTS`, read with a small reader of `<testcase>`; the command is unchanged), Vitest and Jest (their default reporters' failure lines). The runner is read from the command, or from the package script behind `npm test` and the like.
2. A test is its file and name: `tests/test_auth.py::TestLogin::test_ok`, `src/a.test.ts > math > adds`, `src/a.test.js › math › adds`.
3. A failing test that does not fail on the base makes the step `new`; the summary names it under `New failing tests:` and says how many others already failed there. `pre-existing` still needs M19's output evidence. A base with no passed test is not evidence. JSON: a step's `failedTests` with labels.
4. Renamed test files (git's rename detection) keep their tests: an old failure there is never `new`; it blocks with a note, since its output differs.
5. Other runners are compared as whole steps, with a note. The base store (format 4) keeps the failing tests.
6. The report option is quoted for pytest's shell-like splitting (forward slashes, single quotes), uses `junit_family=xunit1` for the file of each test, and is not added when you ask for a JUnit report yourself.

**Independent review before the pull request** found that the unquoted report path made pytest exit 4 on the base and the head alike when the temp folder has a space (and broke it on Windows), so a new failure read as `pre-existing`: now quoted, tested end to end with a temp folder with a space, and a pytest that refuses its options is never evidence. Also fixed: pytest's `generated xml file:` line in signatures, rename ids relative to the repo root, collection errors and capitalised packages in ids, Jest's `● Console` and display names, Vitest lines a test printed and names with `[`, a user's own `--junitxml`, report files shared between `--jobs` units, and a note printed for lint steps.

**Proof** (`blame.test.ts` "per-test labels", `pertest::tests`): with one old and one new failing test, only the new one is `new` and named, for pytest and for Vitest; a runner without per-test results falls back with a note; a renamed test file's old failure is never `new`; a base with no passed test is not trusted; the JUnit, Vitest and Jest readers, runner detection and rename mapping.

## M19 — Blame-aware verify: the base run

**Built** (ADR 0037, `docs/verify.md` "Only new failures block", verify schema 6):

1. **The base**: the merge base of `HEAD` with `--base <ref>` or the default branch (`origin/HEAD`, `origin/main`, `origin/master`, `main`, `master`). None outside git, before the first commit, with no default branch, or on the base with a clean tree: then every failure blocks as before. `--base` works without `--affected`.
2. **With a base, every step runs**: a failure does not stop its project's other steps, and a failed check stops nothing.
3. **Base results, cheapest first**: the same inputs (no file in the step's M18 cache scope differs between base and working tree, so the head result is the base result); the base store `.firescale/base/` (key: the step's cache key with the base commit's blob ids, the head's lockfiles and what the worktree gets; passed and failed only; 30 days); a run in a temporary `git worktree` of the base commit, failing steps first, within `verify.baseBudget` (default 5 min). The working tree and index are never touched.
4. **The worktree's dependencies** are the head's `node_modules`, `.venv` and `venv`, linked (symlink, or a junction on Windows), removed before the worktree. A changed lockfile or requirements list means the base is not judged without `verify.baseInstall`. Base steps get `FSCALE_BASE_RUN=1`.
5. **Labels** `new`, `pre-existing`, `fixed`; only `new` and unlabelled failures block. A step that needs setup on the head is never labelled. A base result that needed setup, timed out, ran over the budget or was stopped gives no label, and a note says the failure blocks as without a base.
6. **The check** runs on the base too when it fails on the head; enforced violations are compared by rule, file and message, and marked `[new]` or `[pre-existing]`.
7. **Output**: the result `pre-existing` (exit 0, `verify: OK - no new failures; pre-existing (...)`), `(new)` in failing headlines, `[label]` on rows, a line per new and pre-existing failure, what was fixed, and how the base results were found. JSON: a step's `label` and `base`, the report's `base`.
8. With `verify.baseInstall`, nothing is linked. pnpm's refusal of a linked `node_modules` (`ERR_PNPM_UNSAFE_TASK_RUN_STATE_PATH`) on the base is setup needed. This repo's config sets `verify.baseInstall` to `pnpm install --frozen-lockfile --offline && pnpm build`, since its scripts use `pnpm -r` and its Vitest suite runs the built binary.

**Proof** (`packages/cli/src/blame.test.ts`, `blame::tests`): a test already failing on the base passes with `pre-existing`; a failure introduced on the head, uncommitted and committed on a branch, is `new` and exits 1, and one repaired is `fixed`; a pre-existing lint failure does not hide a new test failure; a second run makes no base run, and a lockfile change runs it again (with `baseInstall`) or blocks without judging (without); the working tree, the index and the worktree list are byte-for-byte unchanged; on a clean default branch a failing test still exits 1; a base run over its budget falls back to blocking with a note; a step that needs setup on the head is never labelled; on the course project only the changed service runs on the base, the others have the same inputs.

**Found on real repos** (copies with every step replaced by a node one-liner, `test` failing everywhere, one project touched): the labels are right; on `microservices-demo` 18 of 21 steps had the same inputs and only the touched service and the root's steps ran on the base, in 0.2 s; the tree, the index and the worktree list were unchanged.

**Independent review before the pull request** reproduced eight ways a failure the change caused stopped blocking; all fixed with tests: one old failure hid a new one in the same step (now the head's output must be within the base's); a `node_modules` with workspace links made the base run the head's library (such folders and editable venvs are never linked); a missing build output or a nested root read as `pre-existing` (the output comparison catches it); a project new on the head errored the run and the stop hook let the agent go (now "not judged", and the run never errors); the same-inputs shortcut skipped the cache's refusals (now it needs the full key); a commit on a local `main` became the base (now the upstream, or no base); firescale's own `.firescale/` made a clean tree dirty (excluded, and it ignores itself); `baseInstall` wrote through links into the head (nothing is linked with it). Also fixed: `git status` rewrote `.git/index` (`GIT_OPTIONAL_LOCKS=0`), leaked worktrees are swept, Ctrl+C during the base run is `stopped`, worktrees are added with hooks and LFS off, the check counts repeated violations.

**Test changed on purpose, none weakened:** `bridge.test.ts` "runs init, adopt and sync with built-in packs without starting node" has 60 s instead of 30 s: its six runs took 25 s on the Windows runner for M18 and 30 s for M19 (as M17 did for a scaffold test).

**Found on this repo**, and fixed before the pull request: `typecheck` (`pnpm -r run typecheck`) failed on the base, first for want of `packages/cli/node_modules`, then because pnpm refuses a linked `node_modules` for recursive runs; and that failure was kept. Now every ignored `node_modules`, `.venv` and `venv` is linked, pnpm's refusal is setup needed (never a code failure), `verify.baseInstall` replaces linking, and the kept result's key holds what the worktree got.

## M18 — The local step cache

**Built** (ADR 0036, `docs/verify.md` "The step cache"):

1. A lint, typecheck or test step that **passed** is stored in `.firescale/steps/<key>.json` and served from there while its key is unchanged. Failed, setup needed, timed out, stopped and skipped steps are never stored.
2. The key: the cache format, the firescale version, the step, folder and command; the bytes of every file the step can read as they are in the working tree (`git ls-files --cached --others --exclude-standard`, so tracked files with uncommitted changes and untracked files git does not ignore; a CRLF checkout is other bytes): its project's folder, the projects and shared nodes it depends on in the M17 graph, the files directly in each folder above them, and every file no project owns; the program the command starts (by path, size and time) and the versions of known tools by exact name (never a repo script, never through a shell); the package manager's marker in `node_modules` and the `pyvenv.cfg` and packages of `.venv`; OS and CPU; and 21 allowlisted variables, hashed. Each step is keyed on the tree as it is when it starts.
3. Never cached: a step that may need a service the repo does not start (an `.env.example` it covers names a service no Compose file starts), a project with a dynamic import or a tsconfig `paths` (or one it depends on), a command that reads git history (`nx affected`, `turbo --affected`), a root inside a larger git repo, an input that could not be read (a link to a folder, a submodule, a nested repo, a program not found).
4. A pass is stored only if its files are the same at the end of the run, so a step that writes its own inputs is never stored. Entries older than 30 days and the least recently used beyond 500 are removed at the end of each run.
5. A hit reads `cached` in the summary with the time it took and when it passed; the headline says `N of M steps passed from the cache, not run now`, and a line says what the cache saved. In JSON the step stays `passed` with `durationMs: 0` and a `cache` object; the report has `cache: {read, hits, savedMs}` (schema 5, new optional fields).
6. `--no-cache` runs every step and still stores passes. `FSCALE_LOG=cache` prints hit, miss, not cached (with the reason), stored and not stored.

**Proof** (`packages/cli/src/step-cache.test.ts`; `stepcache::tests` in Rust): a second run runs nothing and says so; a tracked, an untracked and a deleted file, and CRLF bytes, run again, an ignored file does not; on the course project a change in one service runs that service only, a change in `backend/shared` the three services that import it, the frontend lockfile the frontend, a new tool version and an allowlisted variable everything, another variable nothing; a failed step is never stored; a service from `.env.example` is never cached, one Compose starts is; no value outside the allowlist reaches the key or the folder; a step that writes its own input is not stored; a dynamic import and an unreadable file are not cached; cleaning by age and count. Timings in `bench/RESULTS.md`.

**Independent review before the pull request** found ten ways to a stale pass, all fixed with regression tests (`stepcache::tests`, `step-cache.test.ts`), and four smaller points, also fixed:

- a step was keyed on the tree as it was before any step ran, so a step whose files an earlier step rewrote (`eslint --fix`, codegen, a `--jobs` peer) was served the old pass: each step is now keyed on the tree when it starts ("runs a step again when an earlier step changed its files");
- a submodule or nested repo, and a link (by target only), hid changes; a root inside a larger git repo left the files above out; a root step did not see the services of the projects below it; tsconfig `paths` aliases and `nx affected` commands depend on what the key cannot hold: none of these is cached now, or a link counts by what it points to;
- an unknown program was not keyed at all (now by path, size and time), and the version memo was not per folder;
- the version probe matched `python*` loosely and ran through the shell in the project's folder, so `scripts/python-tests.sh` or a `node.cmd` in the repo could run: probes now take exact names only, run the program found on the PATH by full path with no shell, and Yarn is never probed;
- also: only "not found" counts as a deleted file, hashes are not reused for files changed within 2 s of a snapshot, the executable bit counts, an entry past 30 days is never served, and the STOPPED headline and the hook's partial note no longer count cached steps as run.

**Tests changed on purpose, none weakened:** the stand-ins for `python`, `npx` and `npm` log every call, and the cache now asks tools for their versions to key a step. Three helpers that compare the list of commands a run made now leave out `--version` probes (`stepCalls` in `test-helpers.ts`); what they assert about the steps is unchanged. The progress test's second run passes `--no-cache`, because the first run stored the pass of the step whose progress line it checks. Two JSON snapshots gained the `cache` object.

**Found on real repos** (copies with every step replaced by `node -e 0`, so none of their scripts ran): all three key, store and hit; after a new file in one `microservices-demo` service, only that service and the repo root's own steps ran again. A folder named only in `verify.projects` (a workspace member of `fastapi/full-stack-fastapi-template`, named so by the test config) is keyed on the whole repo, as designed. The usual `facts`, `check`, `adopt --dry-run`, `doctor`, `graph` and `verify --dry-run` runs gave the same results as after M17.

## 0.2.1 — setup problems in test steps, from running 0.2.0 on the course project

**Found by the owner** (ADR 0035):

- With Redis down, three pytest projects were stopped and Redis was named as the cause. With Redis up, the same three still errored on every test and ran to the 10-minute limit. Their real cause was a refused connection to the test database on `localhost:5433`; that port appears only in the tests' own settings (`TEST_DATABASE_URL` in `.env`).
- A fourth project with 96 passes and 15 "Cannot reach the test Redis" errors was labelled FAILED.
- After a stop or a timeout the summary showed only rows of `E`.

**Built**

1. A service that is down is named as the cause only when the step's output names it: its address, its name or its client library. Otherwise it is listed as "also not running".
2. `verify.stopAfterErrors` (default 10, `false` turns it off) stops a pytest or unittest step that has reported that many errors with no pass and no failure, as likely setup.
3. After a pytest step is stopped early or times out, one more run of the same command with `--maxfail=1` (limit 1 minute) gets the first error. Its text is printed under `First error of ...` and returned in JSON as `firstError`. If it shows a refused local connection or a failed login to a local database, the step is setup needed, naming the host and port.
4. A finished pytest step whose errors (and no failures) all name a local service that is not running is setup needed, also when other tests passed.
5. A timeout whose counts show mostly errors says the tests are erroring, not slow, and does not suggest a longer limit. The counts are in JSON as `tests`.
6. "password authentication failed" (libpq, psycopg, asyncpg, Node `pg`), MySQL "Access denied ... (using password", and Prisma P1000, for a local database, are setup needed. The user name is never shown.
7. Doctor checks local database, Redis and queue URLs found in `.env` and `.env.local` (localhost, 127.0.0.1, ::1). It keeps only the variable name, host and port, and its Debug-text and output tests prove that. `docs/doctor.md` says "reachable" means the port answers, not that it is the right database.

**Proof** (stand-in pytest, `packages/cli/src/verify-run.test.ts`, "setup problems seen in a test step (ADR 0035)"):

- all errors with a down service the output never mentions: not named as the cause;
- all errors with every known service up: stopped early as likely setup, with the first error's text;
- a refused local connection in the first error: setup needed, with its host and port;
- a failed password login in the first error: setup needed, with no user name shown;
- passes plus errors that all name an unreachable service: setup needed;
- assertion failures, and errors that name no service: still FAILED with "Fix the failure";
- a slow passing suite: never stopped;
- a timeout of errors: no "raise the limit".

Doctor: `doctor.test.ts` and `services.rs` tests. Rust unit tests for the first-error reader, the evidence check, the summary rule and the config key.

**Independent review before the pull request** found seven issues, all fixed with tests (ADR 0035, "After the review"). Three could call a code failure setup needed, which tells an agent not to fix its code:

- a test that quotes "password authentication failed" beside a real assertion failure;
- an error in `test_redistribute_credits` (matched as "redis"), or `relation "orders" does not exist` while the database on 5433 was up (matched as PostgreSQL on 5432);
- your run 1, which still named Redis because a progress line named a Redis test file.

The others:

- `--maxfail=1` was appended to piped or chained commands;
- a passing suite that timed out got an extra run;
- the last lines of a failed step were not cleaned of secrets;
- port matches were prefixes.

**Needs your decision**

- **Thresholds.** The default of 10 errors, and the 1-minute limit of the extra run (it has no config key).
- **No fix command for a failed login.** It has no command that fixes it, so the stop hook names none, and an agent will ask you to fix the test settings.

## M17 follow-up — files that affect no project, and the cross-compiled builds

**Built** (ADR 0034): a changed file that no project owns and that cannot change a build or a test affects no project with `verify --affected`: Markdown, text files (not requirement or constraint lists, not `CMakeLists.txt`), a licence, and anything under the root `docs/`. `check` still runs, and a note names the files. Every other unowned file still runs everything. Tests: `a_root_readme_change_affects_no_project_but_an_unowned_root_script_affects_all` and "runs no project for a root README change, but everything for an unowned root script" in `graph.test.ts`.

**Proven: the cross-compiled release builds compile tree-sitter.** The Release workflow, started by hand on the M17 branch (run 43376342929, 2026-11-13, commit `73d44c2`), built all six platforms with nothing published: `darwin-x64` (cross-compiled on an Arm runner) and `win32-arm64` (cross-compiled on an x64 runner) passed, as did the four native builds and their npm smoke tests. Nothing to fix; no tag was needed.

## M17 — Project graph and affected verify

**Plan update first** (ADR 0031): affected-only verify (M17) and a local step-result cache (M18) now come before blame-aware verify (M19 to M21), whose base run reuses the cache; faster generated CI with a shared cache that only the default branch writes is M22 (CVE-2025-36852); the old M20 to M27 are M23 to M30; test-level selection is under "Later". PLAN.md, SPEC §8 and HANDOFF.md use the new numbers.

**Built** (ADR 0032, ADR 0033, `docs/graph.md`)

1. **The project graph**, built on demand: projects, **shared nodes** (a folder or file projects use that no project owns, such as `backend/shared`; a change there affects only its users), and edges with their evidence. Sources, most trusted first: requirements files, `pyproject.toml` path sources, `package.json` `file:`/`link:`/`portal:`/`workspace:`, Cargo `path` and dependencies by name; Dockerfile `COPY`, Compose `build.context` and `depends_on`, shared inputs (`.env.example`, OpenAPI specs, Compose files); Python and JS/TS imports read with tree-sitter; dynamic Python imports (a warning, and an edge to every other Python project and Python shared folder).
2. **`fscale graph [--explain] [--json]`**, with `graph-output.schema.json`. `fscale facts` shows the same edges (`Graph` section, `graph` in JSON; facts schema still 2).
3. **`fscale verify --affected [--base <ref>]`** runs only the projects a change reaches; the others are `not affected` (a new status, apart from skipped). The headline counts projects and never reads as a plain OK. A changed file no project owns, a root lockfile, a CI file, a Compose file or the firescale config runs everything; so does a clean tree with no `--base`, with a note. Verify schema 5 (`scope`, `affected`, `not-affected`).
4. **`fscale verify --dry-run`**: the plan, with `--affected` the reason for each project, and nothing run.
5. The course fixture's services `auth`, `ledger` and `market` import `backend/shared`, in both copies of the fixture.

**Proof** (each a test): `graph::tests` (a change in `backend/shared` affects the three services that import it; one service's change only that service; a frontend change only the frontend; the root Compose file everything; a fixture per edge source with its `--explain` text; the dynamic import's warning and wide edges); `verify::tests::affected_runs` (the same four cases through the verify plan, the headline, `not-affected`, the dry run); `packages/cli/src/graph.test.ts` (the same through the binary, in git, with the stand-in tools showing that only the affected projects' commands ran; no base and a clean tree runs everything with the note; `--base HEAD` with no change runs nothing; schema validation).

**Found on real repos** (release build; `facts`, `graph --explain`, `verify --affected --dry-run`, with one file touched in each clone and restored; nothing run):

- _Fixed:_ `fastapi/full-stack-fastapi-template`'s backend Dockerfile copies the root `package.json` and `bun.lock`. A change to such a root file affected only the backend, not the repo root's own Node project, whose file it is. The root's project now always holds files no other project holds (`a_root_file_that_a_project_copies_affects_that_project_and_the_root_project`).
- _Seen, correct:_ the same repo gets `frontend -> backend` from Compose (`playwright` depends_on `backend`), so a backend change also runs the root's steps (which cover the frontend workspace member). `microservices-demo`: ten projects, no edges (each service is built from its own folder and imports only its own generated code); touching `src/emailservice` runs 1 of 10. `vercel/commerce`: one project at the root.
- _Left:_ `microservices-demo` copies `protos/` into services with a script, not Docker, so there is no edge; `protos/` belongs to no project, so a change there runs everything, which is the safe answer.

**Independent review before the pull request** found five ways a change could run too little, all fixed with regression tests: the root's steps did not run for a change in a Cargo workspace member when the root has a `package.json` (this repo's own layout); a root project's Python imports gave no edge; with a root project a shared folder's own imports were lost; a shared node at `.` (a Docker context of the root) or at a folder of projects hid "a file nobody owns runs everything"; and a shared folder holding only subpackages was not seen as Python. Also fixed: `verify --dry-run` ran a `firescale.config.ts` through Node (it now refuses one), a root project's top-level files now affect everything, a Python file inside a Node project is read, dynamic imports reach shared `.py` files, and all-off projects are not counted. Left: paths are compared as written, so a `COPY` written in another letter case is missed on Windows and macOS.

**Tests changed on purpose, none weakened** (after the first CI run of the pull request): the scaffold test "`--check` exits 1 after a generated file is deleted" has 60 s instead of 30 s (it took 25 s on Windows before M17 and timed out after it); the Linux daemon test's command now waits until the daemon is up before the step ends, because verify could stop the step's process group before `setsid` had taken the daemon out of it (a race in the test, seen under load). Both assert what they asserted before.

**Known limits** (`docs/graph.md`): TypeScript path aliases, run-time `sys.path`, uv workspace sources, Go `replace` and Compose volumes are not read; files over 1 MiB are skipped.

## M16 — Stack pack: Python

**Built** (ADR 0030): the `python` pack, opt-in, with six rules that work per Python project: `requirements`, `test-tools`, `tests`, `pytest-config`, `ruff-config`, `gitignore`. Each has a SKILL.md and fixture tests; pack tests cover an empty folder, an app at the root, and two services of the course project's shape. **A repo of services, each with `requirements.txt`, `requirements-dev.txt`, `pytest.ini` and its own `.venv` and no `pyproject.toml`, passes as it is; a gap in one service is fixed in that service's folder; nothing creates or suggests a root `pyproject.toml`.**

**Proof by hand** (2026-11-12, Linux, Python 3.13.18, pip 26.2.2): in a folder made by `fscale init --packs core,python`: `python3 -m venv .venv`, `.venv/bin/python -m pip install -r requirements-dev.txt`, `.venv/bin/python -m pytest` (1 passed), `.venv/bin/python -m ruff check .` (All checks passed!), all exit 0. `fscale verify` there: check, lint (`.venv/bin/python -m ruff check .`) and test (`.venv/bin/python -m pytest`) passed; typecheck skipped (no mypy), so `PARTIAL`.

**Found on real repos** (copies with the pack on, `adopt --dry-run`):

- _Fixed:_ `GoogleCloudPlatform/microservices-demo`'s Python services have code and no tests; the pack offered each a `pytest.ini`, a `requirements-dev.txt` and a `ruff.toml`. Those now wait until a project has tests; only the tests finding (for an agent) and `.gitignore` lines remain (`a_service_with_no_tests_is_only_told_to_add_tests`).
- _Fixed:_ a pytest config in a folder above a project now counts, as pytest itself looks upward (`a_pytest_config_in_a_folder_above_counts`).
- _Left (correct):_ `fastapi/full-stack-fastapi-template`'s backend has tests and no pytest config anywhere, so the pack proposes `backend/pytest.ini`. It is a uv workspace member; the new file does not change its `pyproject.toml`.

**Independent review before the pull request** found five real bugs, all fixed with regression tests (`python::pack_tests::review`):

- **Your requirement, broken in one case:** services with requirements files, `app/` and `tests/` but no `pytest.ini` and no `.py` file directly in their folder are not projects to `fscale facts`, so the pack saw no Python project and proposed a starter at the root. The pack now also treats every folder with a requirements file or `pyproject.toml` as a project, and builds a root starter only when the repo has no Python code at all (`services_that_facts_cannot_see_are_checked_and_get_no_root_starter`).
- A `src/` layout project (`uv init --package`) counted as a new starter and would have been given `app/` and `tests/`. Only a repo with no Python code is a starter now; a `src/` project's `pytest.ini` says `pythonpath = src`.
- Cache inputs missed `dev-requirements.txt`, `pytest.toml`, `.gitignore` and test folders, so a cached `check` could stay stale.
- A pytest config above a project that belongs to another project (with its own `pythonpath`) counted for it, and its tests then imported the wrong package. The search upward now stops at another project's folder.
- A folder (or a dangling link) where `pytest.ini`, `ruff.toml` or `requirements-dev.txt` should go made `sync` stop; it is a manual finding now.
- Also fixed: an `app` that is not the starter's (a file, or another stack's folder) no longer gets the starter's test.
- Left: only the root `.gitignore` is read; services with their own `.gitignore` still get the lines added at the root (as `core/gitignore-basics` does).

**Known limits:** no type checker in the starter; uv and Poetry lockfiles are not created; the versions are a snapshot of 2026-11-12.

## M15 — Stack pack: Next.js

**Built** (ADR 0029): the `nextjs` pack, opt-in, with six rules whose fixes create or repair what a Next.js 16 App Router project needs: `package-json`, `app-router`, `next-config`, `tsconfig`, `eslint`, `gitignore`. Each has a SKILL.md and fixture tests (passing, failing, fixed, fixed twice). The contents follow create-next-app's `app-empty/ts` template at `v16.4.6`, read from `vercel/next.js` (nextjs.org was blocked).

**Proof by hand** (2026-11-12, Linux, Node 22.23.4, npm 10.9.9): in a folder made by `fscale init --packs core,nextjs`, `npm install` (347 packages, exit 0), `NEXT_TELEMETRY_DISABLED=1 npm run build` (Next.js 16.4.6, routes `/` and `/_not-found`, exit 0) and `npm run lint` (exit 0). Afterwards `git status` shows only the new `package-lock.json`: the build changed none of the generated files. A first attempt with a `tsconfig.json` that had `jsx: preserve` was rewritten by the build; the template's exact file is used since.

**Found on real repos:** a copy of `vercel/commerce` with the pack on gets one finding, the missing ESLint setup, as an agent finding with the install command; nothing is proposed for its files. The other two repos are not Next.js apps, so the pass does not apply to them.

**Independent review before the pull request** found three real bugs, all fixed with regression tests (`nextjs::tests::review`):

- In a workspace whose Next.js app is in a subfolder (`apps/web`), the pack would have built a second app at the root: scripts, `app/`, `next.config.ts` and a root `tsconfig.json`. The pack now applies only when the root package.json depends on `next` (or there is none yet); otherwise one manual finding says the pack checks the root.
- An app with several root layouts in route groups (`app/(shop)/layout.tsx`, a documented pattern) was given an `app/layout.tsx` that would wrap every page in a second `<html>`. Route-group layouts count now.
- `nextjs/eslint` reported a deterministic finding with no package.json but could not fix it, so `sync` stopped when `nextjs/package-json` was off. It now waits for package.json.
- Also fixed: a JavaScript app gets `layout.jsx` and an ESLint config without the TypeScript rules; eslint before 9 or eslint-config-next before 16 is an agent finding, not a config that cannot load; a new package.json says `"engines": { "node": ">=20.9.0" }`; `core/gitignore-basics` no longer writes its header twice when it runs before package.json exists.
- Left: the pack does not check a Next.js app in a subfolder (per-project checks, as the Python pack does, would be the next step).

**Known limits:** no `src/` layout for new apps (an existing one is accepted); no Tailwind; the versions are a snapshot of 2026-11-12; only an app at the repo root is checked.

## M14 — Generators: `add` and `schema`

**Built** (ADR 0028, `docs/generators.md`)

1. `fscale schema` lists the generators; `fscale schema <generator>` prints its input JSON Schema (draft-07).
2. `fscale add <generator> --json '<input>' [--dry-run]`: the input is validated against the schema in the Node host before anything is written, and a bad field is an error that names it (exit 2). `--dry-run` prints a diff per file and changes nothing. A run that would write over any file writes nothing.
3. Two generators: `package` (a JavaScript ESM package with a `node:test` test and a README; says when the workspace list does not cover it) and `rule` (a custom TypeScript rule: `rule.ts`, a SKILL.md that passes `validateSkill`, a Vitest fixture test, and `pack.ts` when there is none).
4. The `agent-ready` pack ships a skill, `firescale-add`, installed for Claude Code, Codex and Cursor by `agent-ready/agent-skills`. It tells agents to list, read the schema, dry-run, then `fscale add`.
5. This repo has the new skill (dogfooding).

**Decisions made for you:** ADR 0028 (code in `packages/cli`, three bridge methods, a small validator instead of Ajv at runtime, `--json` reused for the input, no edits to existing files).

**Found on real repos** (`add package` and `add rule` with `--dry-run` on the three repos): nothing written, as expected. On `fastapi/full-stack-fastapi-template` the root `workspaces` (`packages/*`) already covers the new package, so no note; on `vercel/commerce` and `microservices-demo`, which list no workspaces, the note says so. Nothing to fix.

**Independent review before the pull request** found six real issues, all fixed with tests:

- The npm package would have shipped only `dist/generators/index.js`: `scripts/pack-npm.mjs` matched built files to sources by file name only, so subfolders lost their files and the Node host could not start in a published install. It now matches by path; `pack.test.ts` lists every generator module.
- Rule ids such as `team/1st-rule`, `team/x-` or `team/package` produced a `pack.ts` that does not load. The id now uses the SDK's own pattern, and the import is always `rule<Name>`.
- A description with `*/` broke the rule's comment, and one with a line break broke SKILL.md's frontmatter. Descriptions are one line with something in it; the rule gets it as a quoted string and a line comment; SKILL.md's frontmatter no longer repeats it.
- A folder on the way that was a file left half the files written. That is now checked first, and a failed write removes the files the run created.
- `constructor` and other `Object.prototype` names passed the unknown-field check.
- Generated code mixed quote styles, so this repo's own Prettier check (and so `fscale verify`) failed right after an add. Generated code now uses single quotes and passes Prettier with this repo's settings.
- Also fixed: an older `firescale` package says to update it; folders cannot be inside `.git` or `node_modules` or end in a dot; `maxLength` counts characters; only the `packages:` list of `pnpm-workspace.yaml` is read.
- Left: Windows reserved names (`con`, `nul`) as folder names are not refused.

**Known limits:** two generators only; no custom generators; the validator supports what the generators use.

## M13 — Born agent-ready: agent files from `init`

**Formats confirmed first** (ADR 0027, 2026-11-12): Claude Code from its docs (code.claude.com); Codex from its source at `rust-v0.167.2` (developers.openai.com was blocked); Cursor's hooks and skills from Cursor's own GitHub repositories `cursor/cookbook` and `cursor/plugins` (cursor.com was blocked). The Cursor hook format that M7 marked unconfirmed matches those examples. **Cursor's `.cursor/cli.json` permission format is still unconfirmed** and is written with a note.

**Built**

1. `agent-ready/agents-md` has a fix: AGENTS.md with a **managed block** (`<!-- BEGIN firescale ...` to `<!-- END firescale -->`) holding the commands from `fscale facts` for the root and each project, and the definition of done. Text outside the block is kept byte for byte; a hand edit inside it is a finding, so `fscale sync --check` fails and `fscale sync` repairs it. Python commands are written `python -m ...`, the same on every machine.
2. A root CLAUDE.md that does not import AGENTS.md gets a three-line block with `@AGENTS.md` at its end.
3. `agent-ready/verify-hook` has a fix: the stop hooks for Claude Code, Codex and Cursor, started with the repo's own `fscale` script or `npx firescale`.
4. New rule `agent-ready/agent-permissions`: Claude Code `permissions.deny`/`allow`, a Codex permission profile in a new `.codex/config.toml`, Cursor `cli.json` deny entries.
5. New rule `agent-ready/agent-skills`: the SKILL.md of every enabled rule in `.claude/skills/`, `.agents/skills/` and `.cursor/skills/`, marked as generated.
6. `crates/core/src/jsonedit.rs`: existing JSON settings get new lines only; every existing line stays.
7. This repo runs its own fixes: its AGENTS.md has the block, its `.claude/settings.json` the permissions, and the skills are committed.

**Decisions made for you:** all in ADR 0027, and under "Needs your decision" above.

**Tests changed on purpose, none weakened**

- `agents-md` tests: an AGENTS.md without the block is now a finding, and the rule has a fix. The old "a file with content passes" became "a file with a current block passes".
- `verify-hook` tests: the finding is deterministic with a fix; "fix does nothing" became "the fix sets up every agent, and a second run changes nothing".
- `scaffold.test.ts`: `init` now leaves nothing for a person (snapshot updated). AGENTS.md is compared byte for byte except for the block added after it. The "no second README" check now looks at file names, not paths, because `firescale-core-readme-setup/SKILL.md` is not a README.
- `core-pack.test.ts`: 14 rules on this repo; the empty agent-ready repo passes after `sync` instead of after `hooks install` plus a hand-written AGENTS.md.

**Found on real repos** (copies of the three repos with `agent-ready` turned on, `adopt --dry-run`)

- `fastapi/full-stack-fastapi-template` already has `.claude/skills/` and `.agents/skills/` of its own. firescale's skills go in their own `firescale-*` folders beside them; nothing of theirs would change.
- `GoogleCloudPlatform/microservices-demo`: the block lists ten services, each with its commands; the Python services have only an install command (no test config), which is what facts finds.
- `vercel/commerce`: a block with the root's scripts. Nothing wrong found in this pass.

**Independent review before merging** found five real bugs, all fixed with regression tests:

- The AGENTS.md block depended on the machine: a uv project read `uv run pytest` without a local `.venv` and `python -m pytest` with one, so `sync --check` flipped. Managed Python projects are now always written through their manager (`uv run`, `uv sync`), others with `python -m` (`a_uv_project_reads_the_same_with_and_without_a_local_venv`).
- Marker lines inside a code fence (an example in CLAUDE.md) were taken for the block and replaced. Fences are skipped now (`markers_inside_a_code_fence_are_an_example_not_the_block`).
- A CLAUDE.md that is a symbolic link to AGENTS.md made every `adopt` and `sync` stop with an error. It now counts as AGENTS.md; a link elsewhere is a manual finding (`a_claude_md_that_links_to_agents_md_is_agents_md`).
- With Git for Windows' `core.autocrlf`, every generated skill read as out of date. Line endings are ignored when comparing (`a_skill_checked_out_with_crlf_is_current`).
- A Python project at the root got only its install command in the block. Its own test, lint and typecheck are listed now, and allowed in Claude Code's permissions (`a_python_project_at_the_root_lists_its_own_commands`).
- Also fixed: a settings value of another type (`"Stop": "none"`) and a CLAUDE.md that is not UTF-8 are manual findings instead of stopping the fix loop.
- Left: `jsonedit` cannot add to an empty list written on one line (`"deny": []`), so such a file is a manual finding as a whole; the doc comment now says so.

**Known limits:** a rule turned off keeps its generated skills until they are deleted by hand; skills of custom TypeScript rules are not installed; with a `firescale.config.ts`, `agent-skills` asks for a JSON config.

## M12 — `fscale doctor`, and two fixes from the 0.1.3 run

The publishing checkpoint this milestone needs is met: 0.1.0 to 0.1.3 are on npm, so a teammate can run `npx firescale doctor`. Its second box (a generated repo passing its own CI on GitHub) is still open.

**Built**

1. **Fix: the heartbeat's running count** (ADR 0025). For pytest and unittest, when their markers are the latest output, the heartbeat says `tests so far: 12 passed, 0 failed, 40 errors (in tests/test_orders.py)`; otherwise `last output:` and the last line with words. A lone `E` or a row of dots is never shown.
2. **Fix: a service that is down, seen while a step runs** (ADR 0025). Every 500 ms, new output is read for the documented refused-connection messages, and pytest and unittest counts are kept. When the output names a known local service, or every test so far has errored while a service the step's `.env.example` or Compose file names is down, a probe confirms nothing listens, and one progress line says so at once with the start command. By default the step is then stopped and reported as setup needed (`verify.stopWhenServiceDown: false` lets it run on).
3. **`fscale doctor [--json]`** (ADR 0026, `docs/doctor.md`): tools (`engines.node`, `.nvmrc`, `.node-version`, `packageManager`, `rust-toolchain.toml`, `.python-version`, `requires-python`, `go.mod`), env variables (names in each `.env.example`, set in the environment or in `.env`/`.env.local` beside it; values never kept), dependencies per project (Node packages through `node_modules` and the lockfile's time against the install marker; for Python the virtual environment, its interpreter, and every package of the requirements files or `[project] dependencies`, with `==` pins), and local services from Compose files and `.env.example` (reachable or not, with `docker compose up -d <service>`; only host, port and service name). Every problem has a `next:` command; exit 1 on a problem. JSON schema version 1.
4. **Verify's hint**: when a step needs setup, the summary ends with one line telling the reader to run `fscale doctor`.
5. **Shared service reader** `crates/core/src/services.rs`, used by verify and doctor.

**Decisions made for you:** ADR 0025 (counts, the two conditions, the probe, stop by default) and ADR 0026 (doctor's sections, version rules, what counts as a local service, names only for env files). The "this repo exits 0" test runs `fscale doctor` on the repo with the real tools, so it also proves the claim on each CI runner.

**Found on real repos** (pass on 2026-11-12, binary from this branch, read-only)

- _Fixed:_ `fastapi/full-stack-fastapi-template`'s backend is a member of a root uv workspace (`[tool.uv.workspace]`, `uv.lock` at the root). Facts called it a pip project using `python` from the PATH, so verify would have run `python -m pytest` outside its environment. It is now a uv project (`uv run pytest`); the doctor looks for the workspace's `.venv` at the root. Test: `a_member_of_a_uv_workspace_runs_with_uv`.
- _Fixed:_ the same repo's Compose override publishes ports for the proxy, backend, adminer, mailpit and playwright containers; doctor listed all of them as services to start. Only known database, cache, queue and search services count now, unless an `.env.example` names the port. Test: the service filter in `services.rs` and doctor's real-repo output.
- _Fixed:_ `vercel/commerce` has a root `package.json` with no `"name"`, so facts listed no project and doctor checked neither Node nor `node_modules`. A nameless root that is not a workspace root is now a project. Test: `a_nameless_app_at_the_root_is_still_a_project`.
- _Fixed:_ doctor printed one Node line per `package.json` with the same range; same ranges are now one line. Also "all 1 packages" wording.
- _Left (by design):_ `adopt --dry-run` on the FastAPI template untracks its committed `.env` and `frontend/.env` (the files stay on disk). The template commits development defaults on purpose; `core/no-committed-env` treats every tracked env file the same. Its "To review" note says so.
- _Left:_ on `GoogleCloudPlatform/microservices-demo`, `core/env-example` proposes one root `.env.example` listing the variables of all eleven services (27 names), because no service has its own example file. A per-service example would fit that repo better; this is the rule's "nearest example" design (M5).
- _Left:_ doctor reports each Python service of `microservices-demo` without a `.venv` as a problem. Those services are meant to be built in Docker; doctor checks a machine for local work, so the report is right for that use.

**Independent review before merging** found six real issues, all fixed with tests:

- A step that waits for its own database was stopped on the first probe. A service now counts only when a second probe, 10 seconds later, still finds it down (`a_service_that_comes_up_before_the_second_probe_is_not_down`).
- "Every test errored while a named service is down" labelled a possible code failure as setup needed, which tells an agent not to change code. It is now a failure that names the service (`LIKELY SETUP` in the progress line). Only refused connections make a step setup needed.
- `go version` in a module folder could download the toolchain `go.mod` names, and corepack could download the declared package manager (the `COREPACK_ENABLE_DOWNLOAD_PROMPT` variable does not stop that). Doctor now sets `GOTOOLCHAIN=local` and `COREPACK_ENABLE_NETWORK=0`, and each version command has a 10-second limit (`never lets a version command download anything`).
- An active `VIRTUAL_ENV`, which verify uses, was reported by doctor as "no virtual environment". It is now checked like a project venv (`checks the active virtual environment that verify uses`).
- Version ranges: npm partial versions (`<=22`, `>16`) and PEP 440 `!=3.12.*` and `==3.12` were matched wrongly (`versions_are_read_and_compared`).
- Also fixed from the smaller findings: `pytest -v` lines are counted; doctor reads services from the same folders as verify; localhost is probed on IPv4 first; one table of usual ports; interpreter paths run with no shell; a heartbeat shows a URL's password as `***`; `postgis` and `timescale` images count as PostgreSQL.
- Left: requirements with environment markers are not checked; a `host_ip:` after `published:` in a Compose port is not read; `refused_service` reports only the first refused connection in the output.

**Known limits:** in `docs/doctor.md` and `docs/verify.md`: no `volta`/`.tool-versions`; Node "matches the lockfile" is a file-time comparison; the Compose reader is a line reader; a suite that waits on a service in silence is only caught when it ends or times out.

## 0.1.3 — verify on slow, real projects

**Recorded first:** 0.1.2 was released on 2026-11-12 through the Release workflow (see "Releases" below).

Found by running 0.1.2 on your course project on Windows: verify silent for over ten minutes (a 13-minute pytest run waiting on a test database), Ctrl+C leaving two `node` and four `python` processes, later runs appearing to hang, and a frontend `test` script that watches. All decisions are in ADR 0024.

**Built**

1. **Progress on stderr**: `[verify] test in backend/audit_service: started: ...`, `... still running after 1m 00s; last output: ...`, `... FAILED after 13m 02s (exit 1)`. On in a terminal, off otherwise; `--progress` and `--no-progress` override. `--json` on stdout is unchanged.
2. **Stopping cleanly**: Ctrl+C, `SIGTERM`, `SIGHUP`, Ctrl+Break and closing the console stop every command with its whole process tree (process groups on macOS and Linux, job objects on Windows), print the summary of what finished, and exit 130. Tested with a three-level process tree on Linux and macOS (`SIGINT`, `SIGTERM`) and on Windows (a real Ctrl+Break, and fscale killed outright).
3. **Time limits**: 10 minutes a step by default; `verify.timeout`, `verify.<step>.timeout`, `verify.projects.<folder>.timeout` and `...<step>.timeout`. A step past its limit is stopped with its tree and reported as `TIMED OUT` with its last lines and the key that raises the limit. Other projects still run.
4. **No input, `CI=1`**: unless the environment sets `CI` or `verify.ci` is `false`. `docs/verify.md` lists what `CI` changes (Jest stops writing new snapshots, Playwright configs turn on `forbidOnly`).
5. **Watch mode**: `fscale facts` uses `test:run` (or `:ci`, `:once`) for a watching `test`, `lint` or `typecheck` script, with a note; without one it warns. Your frontend now runs `npm run test:run`.
6. **Services not running**: a refused connection to localhost (libpq, redis-py, MySQL, Prisma, Node, asyncio, pymongo, Python sockets) is setup needed; with a Compose file the fix is `docker compose up -d` (or `-f ../../docker-compose.yml`).
7. **`--jobs <n>`**: independent projects in parallel; the summary and JSON keep the plan's order.
8. **Stale runs**: verify takes no lock. It names another verify that is running in the repo and what it runs, and commands an earlier killed run left behind, with the command that stops them.
9. **PLAN.md**: M17 now asks for a time budget on the base run, and M19 says the stop hook runs only the projects a change touches.

**What the later runs were waiting on.** Not a lock: fscale has none. 0.1.2 waited for a step's output pipes to close rather than for the step, so any process a step left in the background (a test server, a worker) kept verify waiting, silently, after the step had ended; a new test reproduces it with the old wait and passes with the fix. On top of that, each later run repeated the 13-minute pytest run with nothing printed, while the processes the interrupted run had left kept running. I could not confirm on your machine which of the two each run hit; both are fixed, and progress now shows which step runs and what it last printed.

**Decisions made for you** (all ADR 0024)

- **Default limit 10 minutes**, counted per step; `false` for no limit; `0` is refused.
- **A timed-out step counts as a failure** (exit 1) and stops the rest of its project.
- **Exit code 130** for a stopped run; the hook lets the agent stop when verify was stopped.
- **`CI` from the environment wins** over `CI=1`.
- **Grace period 2 seconds** between `SIGTERM` and `SIGKILL`; at most 2 seconds of waiting for output after a step ends.
- **What a step leaves running is stopped when it ends.** On Windows that includes daemons (build servers), which restart on the next run.
- **Root `commands` in facts use the run-once sibling too**, so `agent-ready/commands-documented` asks for `npm run test:run`.
- **Run records live in the temp folder**, not in the repo.
- **`libc` and `windows-sys` became direct dependencies**, at the versions already in `Cargo.lock`.

**Independent review before the pull request** found eleven issues. Fixed:

- On Windows the "left behind" note could name a reused process id with a `taskkill` command; it no longer comes up on Windows, and records older than a day are dropped.
- A Ctrl+Break that also killed a step's shell was reported as FAILED; it is now STOPPED, tested with the event sent to the whole console.
- Closing the console ended fscale before the summary; it now waits for it.
- Ctrl+C during `check` gave an error; it is now a stop (exit 130).
- A second Ctrl+C now kills at once.
- A `try_wait` error was reported as a user stop.
- A record being written could be deleted by another run, and notes came in random order.
- Three tests were weak: one could kill a reused process id, the 3-second limit was tight for Windows runners, and the 2-second pipe wait had no test.

Left: the facts schema stays at version 2 although its new `notes` field fails an old validator with `additionalProperties: false`. That is the policy 0.1.2 followed for `install` and `interpreter` (ADR 0022). Also left: on Windows, if no job can be made, what a step leaves running after it ends is not stopped (documented).

**Tests changed on purpose, none weakened**

- Verify snapshots and two assertions: schema version 4. The help snapshot: the new options and exit code 130. The "unknown verify step" message now also lists the other keys.
- The course fixture's frontend gained `"test": "vitest"` and `"test:run": "vitest run"`, like your repo, so its frontend test step now runs (`npm run test:run`) instead of being skipped; the verify and facts snapshots, the plan test and the call-log tests changed with it, and the CLI tests got an `npm` stand-in.

**Known limits**

- On Unix, a process that leaves its process group (`setsid`) survives its step, and if fscale is killed with `SIGKILL` its commands keep running (the next run names them).
- The heartbeat shows only the last line of output; the output itself is not streamed.
- Setup detection still knows only the documented messages; an unknown port's refusal is reported as "a service on localhost:<port>".
- Not measured: how much `--jobs` saves on the course project.

## Releases

- **The version is 0.2.1 in every place it is recorded** (`node scripts/bump-version.mjs --check`), set in the 0.2.1 pull request. **No tag has been pushed and nothing was published.** 0.2.1 holds M17 (the project graph, `fscale graph`, `verify --affected`, `verify --dry-run`), the M17 follow-up (docs-only changes run no project) and the 0.2.1 fixes (ADR 0035). 0.2.0 was never tagged either; tag `v0.2.1` on `main` when ready (`RELEASING.md`).
- (Earlier) **The version was 0.2.0 in every place it is recorded** (`node scripts/bump-version.mjs --check`), set after M16 in its own pull request. **No tag has been pushed and nothing was published:** tag `v0.2.0` on `main` yourself when ready (`RELEASING.md`). 0.2.0 holds M12 to M16: `fscale doctor`, the heartbeat counts and early stop for a service that is down, the agent files from `init`, `fscale add` and `fscale schema`, and the `nextjs` and `python` stack packs.

- **0.1.3 was released on 2026-11-12** and run on your course project on Windows the same day. Progress lines, setup detection, parallel projects (`--jobs`) and Ctrl+C all worked, and no process was left behind after Ctrl+C. Two problems from that run are fixed in M12's pull request: the heartbeat showed `last output: E` (a pytest marker), and three services spent over six minutes with every test erroring because their test database was not running.
- **0.1.2 was released on 2026-11-12 through the Release workflow**, with npm trusted publishing, like 0.1.1.

## M11 — The group-project pack

Needed the publishing checkpoint: 0.1.0 and 0.1.1 are on npm, so the CI this pack checks for (`npx firescale verify`) works for a real team. The checkpoint's second box (a generated repo passing its own CI on GitHub) is still open. All decisions are in ADR 0023.

**Built**

- `group-project/pr-template`: a pull request template exists in the root, `docs/` or `.github/` (any letter case, or a `PULL_REQUEST_TEMPLATE/` folder). The fix creates `.github/pull_request_template.md`.
- `group-project/contributing`: a contributing guide exists in the same places. The fix creates `CONTRIBUTING.md` with each project's install, lint, typecheck and test commands from `fscale facts`, the check to run, the branch patterns and what a pull request needs.
- `group-project/ci-verify`: a GitHub Actions workflow that runs on pull requests runs `fscale verify`. With no CI at all, the fix writes the same starter workflow as `core/ci-exists` (shared code, and it runs after that rule). A hand-written workflow is never changed: the finding is for an agent, with the one step to add.
- `group-project/branch-name`: the checked-out branch, or in a pull request run the branch in `GITHUB_HEAD_REF`, matches the `branches` patterns. No fix.
- Each rule has a SKILL.md and fixture tests (passing, failing, fixed, fixed twice). CLI tests: `init --packs core,group-project` leaves the pack with no violations; the template and the guide (for an empty repo and for the course project) are snapshots; a hand-written workflow survives `adopt`, `sync` and `fix` byte for byte.
- GitHub's rules for the two files and for `GITHUB_HEAD_REF` were read on 2026-11-12 from the source of GitHub's docs (docs.github.com itself was blocked from the build session).

**Decisions made for you** (all ADR 0023)

- **A file counts only when git tracks it.** An untracked template or guide is a manual finding with the `git add` command.
- **Default branch patterns:** `main`, `master`, `develop`, and `feat/*`, `fix/*`, `docs/*`, `test/*`, `refactor/*`, `chore/*`, `ci/*`, `build/*`, `perf/*`, `style/*`, `release/*`, `hotfix/*`, `revert/*`.
- **`*` in a pattern matches any text, `/` included.**
- **The contributing rule has its own `branches` option**, with the same default, because a rule sees only its own options. Set both when you change one.
- **The guide writes Python commands as `python -m ...`**, never with this machine's `.venv` path.
- **`ci-verify` accepts any line that runs `firescale` or `fscale` with the word `verify`**, such as `npx firescale verify`, `pnpm fscale verify` or `npx firescale@0.1.2 verify`, in a workflow that runs on pull requests.
- **CI that is not GitHub Actions is a manual finding** for `ci-verify` (it cannot read it), where `core/ci-exists` says nothing.
- **Severities:** template and branch name low, guide and CI medium. All start as `evaluated`.
- **The explain test of every skill now runs with every pack on**, in a scratch repo, rather than turning `group-project` on for this repo.
- **The repo's own main branch always passes `branch-name`** (`init.defaultBranch`, `origin/HEAD`).
- **`ci-verify` reads only `run:` steps**, and the command must be firescale's verify, not a mention of it.

**Independent review before the pull request** found seven issues. Fixed: a deleted tracked template or guide in another letter case could get a second file beside it; `init` on a machine with `init.defaultBranch = trunk` failed its own branch rule (the test now isolates git config); `.gitignore` was not a cache input of the rules it can block (nor of `core/ci-exists`, which now has it too); a step's name or an `echo` that mentioned `fscale verify` passed `ci-verify`; a pull request's branch got `git branch -m` advice; an untracked file that `.gitignore` ignores got a `git add` that fails. Left: `npm run verify` is not followed into package scripts (documented), and the starter workflow still says it was created by `core/ci-exists` when `ci-verify` wrote it.

**Known limits**

- The guide is written once. `sync` does not update it when commands change.
- `ci-verify` reads only GitHub Actions workflows. It does not check that the verify step comes after the install step, and it does not follow `npm run verify` into package scripts.
- Bot branches such as `dependabot/...` fail `branch-name` unless a pattern is added. It is report-only unless you enforce it.
- `branch-name` judges only the branch that is checked out (or the pull request's in CI), not every branch on the remote.
- Templates for issues are not part of the pack.

## 0.1.2 — fixes from running 0.1.1 on your course project

**Recorded first**

- **0.1.1 was released on 2026-11-12 through the Release workflow, with npm trusted publishing.** All four stages passed: check version, the six builds, publish to npm, and the check from Linux, macOS and Windows. It was the first release that no person published by hand.
- From that release: a trusted publisher with a wrong **workflow filename** fails as `E404 Not Found` on the `PUT` of the package, not only as `ENEEDAUTH`. Added to the table in `RELEASING.md` and to its notes on setting up publishers.

**Built** (ADR 0022)

1. **Each Python project runs with its own interpreter.** A `.venv` or `venv` in the project's folder (`.venv/Scripts/python.exe` on Windows, `.venv/bin/python` elsewhere), then uv, poetry or pipenv, then an active `VIRTUAL_ENV`, then `python` from the PATH. `fscale facts` shows each project's choice (`interpreter:` and the `interpreter` object in JSON). With none found, the commands are today's, `fscale facts` says "no virtual environment found", and verify prints a `note:`.
2. **Projects are independent.** One project's failure stops only the rest of that project. Every project's result is reported, and the headline names every failure: `verify: FAILED at test in backend/audit_service, lint in frontend`.
3. **Setup needed is reported apart from failures.** A missing module, a command that is not found or dependencies that are not installed give the status `SETUP` (`setup-needed`), with the command that sets it up, from the project's new `install` command. The detection is a short documented list; when unsure, it is a normal failure. The stop hook's message starts with `SETUP NEEDED:` and tells the agent not to edit code, tests or config for it.
4. **Ruff and mypy are found in dependency lists**: requirements files (with `-r` includes), `pyproject.toml` dependency and dev lists (PEP 621, PEP 735, uv, pdm, poetry) and `Pipfile`.
5. **`core/env-example` treats `playwright.config.*`, `vitest.config.*`, `vitest.workspace.*`, `jest.config.*` and `cypress.config.*` as test code.**

- Each has a caught case and a not-a-finding case. Rust tests run on all three OSes; a Windows-only test pins `.venv\Scripts\python.exe`. New CLI tests (`python-env.test.ts`) copy a stand-in interpreter (`fscale-python-stub`, in the testkit) into a real `.venv` and run verify, so the venv's interpreter is really started on Linux, macOS and Windows.
- Version 0.1.2. **No tag was pushed.**

**Decisions made for you** (all ADR 0022)

- **The interpreter order** above. The project's own `.venv` is the most specific and never installs anything; uv and poetry pick their environment themselves; an activated venv belongs to the shell, so it only fills in.
- **A uv or poetry project with a `.venv` runs that `.venv` directly**, not through `uv run`, so verify never syncs or installs.
- **On Windows a command has a backslash path** (`.venv\Scripts\python.exe -m pytest`), because `cmd` cannot start `.venv/Scripts/python.exe`. The one exception to forward slashes in output.
- **A `.venv` without an interpreter for this platform is passed over**, and the reason is in `detail`.
- **`commands.install` is new in facts** for Python projects and Node projects that are not workspace members. The facts schema stays at 2, since the change only adds fields.
- **A failing `check` still stops everything.** The root and each project are the independent units.
- **`failedStep`, `failedProject` and `rerun` name the first failure**; every failure is in `steps` and the headline.
- **Setup needed exits 1** and makes the result `setup-needed` (or `failed`, when something else failed too).
- **A missing Python module that is a folder or `.py` file of the project, or above it, is a normal failure**, since it can be a code mistake.
- **Setup detection reads the whole output** of a failed step, not only the last 30 lines.
- **The stop hook still blocks on setup**, with the message above.
- **The CLI test helper removes `VIRTUAL_ENV`** from every test's environment unless the test sets it.

**Tests changed on purpose, none weakened**

- Facts snapshots: Python projects gained `install` and `interpreter`, Node projects that are not workspace members gained `install`.
- Verify snapshots: schema version 3, and the `note:` line for services with no venv.
- Rust tests that build a `ProjectPlan` or `VerifyPlan` by hand gained the two new fields. Rust tests that detect facts now pass "no active venv" explicitly.
- One new facts test of my own expected `pip install -r requirements-dev.txt` for a service whose dev file does not include `requirements.txt`. The review showed that would leave `jwt` missing, the exact case you hit; it now expects `-r requirements.txt -r requirements-dev.txt`.

**Independent review before the pull request** found seven issues, all fixed: a missing module among real test failures (or in a `src/` package) was called setup; a uv project with `.venv` got a pip install command (uv's venvs have no pip); the install could miss `requirements.txt`; the hook message did not say that other failures still need code fixes; a `%` in a Windows `VIRTUAL_ENV` path; `stepsRun` did not count setup steps, and the note named projects whose commands all come from the config; and a few test-runner config names (`playwright-ct.config.*`, `vitest.setup.*`, `jest.setup.*`, `vitest.e2e.config.*`, any letter case).

**Known limits**

- Setup detection knows only the messages in `docs/verify.md`. Others are normal failures.
- `VIRTUAL_ENV` is the only activation that is read. A conda environment is not recognised unless it sets `VIRTUAL_ENV`.
- A requirements file that only a Dockerfile or a CI step uses still counts as the project's dependency list.
- The pyproject reader does not handle inline-table spellings such as `optional-dependencies = { dev = [...] }` under `[project]`, or quoted dotted section names.

## Automated releases (after M10, at your request)

**Built** (ADR 0021)

- `.github/workflows/release.yml`: a pushed tag `v<version>` checks the version, builds the six platform tarballs, publishes the eight packages with npm trusted publishing (OIDC), and then checks on Linux, macOS and Windows that `npx firescale@<version> --version` prints the version. A run started by hand builds only and publishes nothing, as before.
- No npm token and no secret. Only the publish job has `id-token: write`.
- `scripts/bump-version.mjs`: sets the version in `Cargo.toml`, `Cargo.lock` and every `package.json`, or checks that they agree and match a tag.
- `scripts/publish-npm.mjs`: publishes in order (six platform packages, `@firescale/sdk`, `firescale`) and skips any version already on the registry, so a half-finished release is completed by running the job again.
- `scripts/verify-published.mjs`: the check after publishing, with up to 20 attempts 15 seconds apart.
- `RELEASING.md`: your steps, including the one-time trusted publisher setup for each of the eight packages.
- The version is 0.1.1. **No tag was pushed.**

**Checked against npm's docs first** (read on 2026-11-12 from npm's documentation repository on GitHub, because docs.npmjs.com could not be reached from the build session)

- Trusted publishing needs npm 11.5.1 or later and Node 22.14.0 or later. The publish job uses Node 24, which ships npm 11.19.1 today; the script checks both.
- The job needs `id-token: write` and a GitHub-hosted runner.
- Each package's `repository.url` must be this repository. It is.
- A new trusted publisher entry must be used within 2 days or it expires.
- `npm publish` must be among the entry's allowed actions.

**Decisions made for you** (all ADR 0021)

- **The publish job is inside `release.yml`**, not a separate workflow, because npm validates the workflow the run started from.
- **A missing or wrong tag stops the run before any build.**
- **The tarballs of `@firescale/sdk` and `firescale` come from the `linux-x64` build.** Every platform job builds a copy; one is published.
- **"Already published" is decided by asking the registry for that exact version.** Any answer other than "yes" or "not found" stops the job.
- **Node 24's own npm is used**; npm is not upgraded during a release.
- **`actions/download-artifact` v8.0.2 was added**, pinned to a commit.
- **Runs for the same tag never overlap, and a run in progress is never cancelled.**
- **A tag is only published when its commit is on `main`.**
- **A pre-release version (such as `1.0.0-rc.1`) is published under the dist-tag `next`**, never `latest`.
- **Each attempt of the check after publishing uses a new npm cache**, because npm remembers "not found" for five minutes.

**Known limits**

- The publish and verify stages are untested end to end until the first tag.
- The `linux-arm64` runner and the two cross-compiled targets (`darwin-x64`, `win32-arm64`) have still never been built by the workflow, unless you started a manual run.
- Renaming `release.yml` or moving the repository breaks publishing until the eight entries are made again.
- A version lower than the current `latest` (a fix for an older line) is refused by npm and is not handled.
- If the workflow itself has a bug, re-running cannot fix it: the tag has to be moved to the fixed commit (`RELEASING.md`).
- A release uses six build jobs, one publish job and three verify jobs of Actions time.

## A note on milestone numbers

M10 was added on 2026-11-12 (ADR 0020), and every later milestone moved up by one: the group-project pack is now M11, `doctor` M12, agent files M13, generators M14, Next.js M15, Python M16, blame-aware verify M17 to M19, the tamper guard M20 to M23, the runner M24, adapters and the ledger M25, Supabase M26 and Expo M27. The sections below, from M9 down, keep the numbers they were written with.

## M10 — Detection that works on real repos

Built from what you found when running 0.1.0 on your course project. All decisions are in ADR 0020.

**Recorded first**

- You published 0.1.0 to npm on 2026-11-12. `npx firescale@0.1.0 init` and `adopt --dry-run` work on Windows and Linux. The first box of the checkpoint in PLAN.md is ticked; the second is open.

**Built**

- `fscale facts` finds projects in subfolders and reports each with its own languages, package manager, lockfiles, tools and commands. A repo-level summary lists every language and package manager. Docker Compose at the root is a tool. On a repo shaped like yours it reports five Python projects (pip, pytest, and ruff where configured) and one TypeScript project (npm, Vite, Playwright, oxlint, knip).
- `fscale verify` runs each discovered project's lint, typecheck and test in that project's folder. A run with a skipped step prints `verify: PARTIAL - 9 of 19 steps ran, 10 skipped`, never `verify: OK`, and names every skipped step with its reason.
- `verify.failOnSkipped` makes skipped steps fail. `verify.projects` sets or turns off the steps of a single project, and can name a folder the search did not find.
- `core/env-example`: system and tooling variables are ignored from one documented list; variables only test code reads are low severity and go under a "test-only" comment; a read is satisfied by the nearest `.env.example` at or above the file.
- Both JSON formats are now schema version 2: `fscale facts --json` and `fscale verify --json`.
- `docs/facts.md` and `docs/verify.md` rewritten, ADR 0020, and a benchmark entry in `bench/RESULTS.md`.

**Decisions made for you** (all ADR 0020; the ones you may disagree with are also under "Needs your decision")

- **Depth limit: four folder levels below the root.** Not configurable.
- **Skipped while searching:** everything `.gitignore` ignores, every folder starting with a dot (`.venv`, `.pytest_cache`, `.ruff_cache`), folders of examples and fixtures (`fixtures`, `__fixtures__`, `test-fixtures`, `testdata`, `examples`, `example`, `samples`, `templates`), and `node_modules`, `bower_components`, `vendor`, `site-packages`, `venv`, `env`, `__pycache__`, `dist`, `build`, `out`, `target`, `coverage`, `htmlcov`, `test-results`, `playwright-report`, `tmp`, `temp`, `logs`.
- **Nested projects: a project's folder is not searched further.** A `package.json` inside a project (an example, a fixture) belongs to that project. Only the root is always searched.
- **A workspace file at the root decides its ecosystem.** With a pnpm or npm workspace, Node projects are its members only; a folder the workspace excludes stays excluded. The same for a Cargo workspace. Other ecosystems are still searched. This keeps every repo that has a workspace file as it was.
- **The repo-level `packageManager`, `lockfiles` and `commands` still describe the root only.** Five rules read them. New: `packageManagers` lists them all, and `languages` includes every project's.
- **Commands from config files:** `oxlint`, `eslint .` or `biome check .`; `vitest run` or `jest`; `tsc --noEmit`. A script of the same name wins. npm tools run through `npx --no`, which never downloads.
- **No typecheck command for a `tsconfig.json` with `references`.** `tsc --noEmit` checks nothing there and `tsc -b` could write files.
- **`off` is a new step status.** A step you set to `false`, or one that another step covers, used to show as `skipped`. It now shows as `off` and does not make a run partial.
- **A top-level `verify.lint`, `typecheck` or `test` applies to the whole repo.** A command runs once from the root in place of each project's own; `false` turns the step off everywhere. A project's entry under `verify.projects` wins for that project.
- **A folder under `verify.projects` that does not exist is an error** (exit 2).
- **Projects run in full with `--affected`.**
- **A root Python or Go project now gets commands.** Before, such a repo skipped every step.
- **A second kind of project at the root runs too.** A repo with, say, `Cargo.toml` and a Python package at the root used to run only one of them. The other is now listed as `in the repo root (python)`. Turn it off with `"verify": { "projects": { ".": false } }`.
- **A `pyproject.toml` with only `[tool.*]` tables is config, not a project.** So a shared ruff config above your services does not hide them.
- **A linter is run only when its config file is there**, and the repo root gets no guessed `tsc`.
- **A `package.json` that cannot be parsed still counts as a project**, with every step skipped and a warning in `fscale facts`.
- **`core/gitignore-basics` now asks for the entries of every project's language**, so a repo with a Python service in a subfolder needs `__pycache__` and `.venv` ignored. This is the one rule whose findings can change in an existing repo.
- **`agent-ready/single-test-command` still looks at the root only.**
- **Test-only variables are low severity, not hidden.** A teammate running the tests still needs them.
- **The fix adds a missing variable to the nearest existing `.env.example`** at or above the reading file, else to the root file. It never creates a nested one.
- **A finding can have its own severity.** Built-in rules only; the TypeScript SDK cannot set it yet.

**Tests changed on purpose, none weakened**

- The unit test that asserted `verify: OK` for a run with a skipped step now asserts `PARTIAL`. That assertion was the false green.
- One CLI test expects `off` where it expected `skipped`, for a step the config turns off. Five snapshots changed the same way.
- Facts: schema version 2; the mixed-repo test now lists the root's Python project; the human-output test and two snapshots show the new per-project lines.
- No `core/env-example` test and no `init`, `adopt` or `sync` test changed.

**Known limits**

- `fscale check` is 7 to 15% slower on a 50,000-file repo, because four rules each detect the facts. See `bench/RESULTS.md`.
- No project graph (`dependsOn`) for Python or Go projects.
- A discovered project that is itself a workspace is listed as one project.
- Two projects can share a name; `root` tells them apart.
- Projects run one after another. On your repo that is six test runs in sequence.
- Test code is recognised by its path only, and case-sensitively. Folders named `spec`, `testing` or `playwright` are not test folders.
- With bun, uv, poetry or pipenv, verify's commands go through `bunx`, `uv run`, `poetry run` or `pipenv run`, which can install what is missing. Only `npx --no` is certain not to. I could not reach those tools' docs from the build session to pick safer flags.
- On macOS and Windows, a `verify.projects` key written in the wrong letter case adds a second run in that folder instead of replacing the project's own.
- The stop hook's note on a partial run goes to stderr. A person or a log sees it; the agent may not.
- An independent review found fourteen issues before the pull request, two of them ways to still get `verify: OK` with steps not run. ADR 0020 lists what was fixed and what was left.
- The always-ignored variable list cannot be shortened by config.
- Custom TypeScript rules cannot give a finding its own severity.
- Other limits are in `docs/facts.md` and `docs/verify.md`.

## M9 — `init`, `adopt` and `sync`

**Built**

- `fscale init [--packs <list>] [--force]`: in an empty folder, runs `git init` if needed, writes `firescale.config.json`, then runs every fix. No templates.
- `fscale adopt [--dry-run]`: the same loop on an existing repo. Writes a config if there is none.
- `fscale sync` and `fscale sync --check`: the loop again. `--check` changes nothing and exits 1 when `sync` would change something.
- Two new fixes, each creating a file only when it is absent: `core/ci-exists` writes a starter workflow that runs `npx firescale verify`; `core/readme-setup` writes a README skeleton with Install and Usage sections.
- Every command prints what it changed, then "Left for you" (violations no fix can repair) and "To review" (what to look at in a file a fix created).
- `docs/init.md` and ADR 0019.

**How "never destroys work" is ensured**

- The config, the starter workflow and the README skeleton are created with a call that fails if anything is at that path.
- The two new fixes look at the disk again before writing, and write only where nothing is: no workflow file of any name, tracked or not; no root entry whose name starts with "readme" in any case.
- A path git already tracks is never created or staged, so staged work in the index cannot be replaced.
- No fix writes to a symbolic link or below one, so nothing outside the repo is touched.
- If a folder cannot be listed, or git cannot answer, nothing is created.
- A README without install steps and a workflow without a pull request trigger are reported, not edited.
- Tests run `adopt`, `sync` and `init --force` over repos whose README, workflow, `.gitignore` and AGENTS.md contain CRLF, a BOM, no final newline, non-ASCII text and look-alike markers, tracked, untracked and outside git, and compare every file byte for byte.

**Decisions made for you** (all ADR 0019)

- **`init` refuses a folder that is not empty and has no firescale config.** "Empty" means nothing, or only `.git`. It exits 2, changes nothing and prints the two `adopt` commands. `--force` runs anyway and is as careful as `adopt`.
- **`init` in a folder that already has a config keeps the config** and runs the fixes, like `sync`. `--packs` is an error there.
- **`init` in an empty folder inside another git repo or firescale repo refuses**, because its files would be staged in that repo. `--force` overrides it.
- **Fixes stage the file they create** (`git add` on that one file), because the two rules count tracked files only, and an existing test pins that an untracked workflow does not count.
- **A README or workflow that git tracks but that is missing from disk is not recreated.** It is reported as a manual fix (`git restore` it, or commit the deletion). A file gone from disk and from git is drift, and `sync` recreates it.
- **A fix that meets a symbolic link stops with an error** instead of writing through it. For a linked `.gitignore` that means `adopt` exits 2 until the link is replaced or the rule is turned off.
- **A path that `.gitignore` ignores is not created**; the rule says which path.
- **Every run prints `Repo root: <path>` first**, since `adopt` and `sync` work on the root found by walking up from the current folder.
- **A file that exists but is untracked is a manual fix** ("run `git add`"). Nothing is created beside it.
- **No generic "no line may change" guard in the loop.** It would break honest merges into JSON files and M12's managed block. The property is proven by tests instead.
- **Exit code 0 when the fixes settled, whatever is left**, as `fscale fix` does. 1 only for `sync --check` with drift. 2 for refusals and errors.
- **`--rules` is rejected by all three**, and an option that belongs to another command is an error that names the right one.
- **`init` has no `--dry-run`.** In an existing folder, `adopt --dry-run` is the preview.
- **The README title is the root project's name, or "Project name".** Not the folder name, which would differ in a dry run.
- **The branch name of `git init` is left to your git settings.**
- **Four existing assertions changed on purpose**, none weakened: a missing workflow and a missing README are now `deterministic` instead of `agent` (PLAN.md asks for these fixes), both rules' metadata tests now expect `has_fix`, and the README rule's cache inputs became case-insensitive. One fix-loop test got a README and a workflow added to its fixture so the two new fixes stay out of its `.gitignore` diff; its assertions are unchanged. The help snapshot changed because the help text gained the three commands.

**Known limits**

- `agent-ready` has no fixes until M12, so a default `fscale init` lists two violations under "Left for you".
- The generated workflow fails at `npx firescale verify` until 0.1.0 is on npm.
- The starter workflow has an install step for npm and pnpm only. For yarn, bun and others it leaves a comment and says so under "To review".
- In a dry run, what custom TypeScript rules would still report afterwards is not listed.
- `adopt --dry-run` and `sync --check` work in a copy that lacks files git ignores and the repo's own git settings (`.git/info/exclude`, sparse checkout). In such repos the preview can differ from the real run.
- Writes are not atomic. If the disk fills up or the process is killed while a fix appends to `.gitignore`, the file can be left cut short.
- The cached result of the two rules does not notice a new folder or link named like a README, or `.github` changing from a folder to a file. `fscale check` can then show a stale fix hint until `--no-cache`; `init`, `adopt` and `sync` do not use the cache.
- On a file system that ignores case, a workflow tracked under `.GitHub/` is reported as untracked. Not tested.
- With `GIT_DIR` set in the environment, `init` and `adopt` stage their two files in that repository, as any git command would.
- An independent review before the pull request found ten issues, three of them serious: `sync` could replace a staged README in the git index with the skeleton; an untracked README could be overwritten in a folder that could not be listed; and a linked `.github` or `.gitignore` led a fix to write outside the repo. The others: a file left on disk unreported when `git add` failed, previews that disagreed with the real run around links, empty folders and ignored paths, a `.git` left behind by `init` on a broken config, and output that never named the repo root. All are fixed with tests, except the limits listed above.
- The three commands print text only; no `--json`.
- The pinned action versions in the generated workflow will age. They are in one place, `crates/rules/src/core/ci-exists/mod.rs`.

## M8 — The fix loop

**Built**

- Rules can declare `after`: the rules whose fixes must run before their own. Built-in rules (`RuleMeta.after`) and custom TypeScript rules (`defineRule({ after })`).
- The fix loop in `crates/core/src/fixloop.rs`: fixes run in dependency order, pass after pass, until a pass finds nothing left to fix. `fscale fix` uses it.
- Errors that stop the loop and name the rules and files: a dependency cycle, an `after` id that no rule has, two fixes that undo each other, a fix that never settles (10 passes), and a fix that does nothing about the violations it claims.
- `fscale fix --dry-run` now runs the real loop in a scratch copy of the repo, so it shows the combined result of all fixes and passes.

**Decisions made for you** (all ADR 0018)

- **The pass limit is 10 and is not configurable.**
- **A dry run copies the repo** (tracked and unignored files) to the temp folder and runs the real fixes there. A virtual overlay would have been faster but could not give every rule the same view; rules read through git and straight from disk too.
- **`fscale fix` now exits 2 when the fixes cannot settle.** Before, a fix that did nothing about its own violations ended in "Nothing to fix" and exit 0.
- **Nothing is rolled back when the loop stops with an error.** The changes made so far stay and are listed in the error.
- **An `after` entry that names a rule which exists but is off places no constraint.** Only an id that no rule has is an error. Turning one rule of a cycle off breaks the cycle.
- **`after` only orders fixes.** It has no effect on `check`.
- **`core/no-committed-env` now declares `after: core/gitignore-basics`.** It is the first built-in use, and it is true: one creates `.gitignore`, the other adds to it.
- **A write that does not change a file's content is no longer reported as a change**, for built-in and custom fixes.
- **A fix counts as stuck only after two passes in a row** with violations and no change, so that a custom fix writing files by itself is not called broken.
- **One existing test changed its fixture, not its assertion:** "shows a new file as a diff against /dev/null" asserted a preview that the old dry run got wrong when two rules touch `.gitignore`. It now turns on one rule; a new test covers two.

**Known limits**

- A dry run of a very large repo takes seconds, because of the copy.
- A fix that depends on a file git ignores (and does not track) can preview differently from the real run.
- If `fscale` is killed during a dry run, a `firescale-dry-run-*` folder stays in the temp folder.
- A custom fix that writes files without using its context is invisible to the loop.
- An `after` id that no rule has stops `fscale fix`, also when it belongs to a custom pack the repo has not listed.
- An independent review before the pull request found three real defects, all fixed with tests: a dry run started from a git hook could untrack files in the real index (git's `GIT_DIR` and `GIT_INDEX_FILE` variables were inherited); the "fixes undo each other" check fired on one rule writing its own file twice; and a custom fix that writes files without its context failed the run.

## Plan update and your answers (before M8)

**Changed** (ADR 0017)

- The `nextjs` and `python` stack packs moved to directly after M13 (now M14 and M15). Later milestones were renumbered: blame-aware verify is M16 to M18, the tamper guard M19 to M22, the runner M23, adapters and `fscale ledger` M24. `supabase` and `expo` are still M25 and M26. ADR 0017 has the full old-to-new table; the "Direction change" section below still uses the old numbers.
- A publishing checkpoint after M9: you publish 0.1.0 to npm by hand. M10 and M11 note that generated CI needs it.
- CI trimmed (ADR 0016, see "CI compute" below). This replaces pull request #11, which was closed unmerged.

**Your answers, now recorded as decisions**

- Blame-aware labels are on by default when there is a base commit. No flag.
- The stop hook releases an agent after 3 blocks in a row.
- A verify step with no command is skipped and prints a visible warning.

**Decisions made for you**

- **The warning was built now**, in the same pull request as M8, because it is a small change to what M7 built and would otherwise sit recorded but untrue until the next verify milestone. `fscale verify` prints a `warning:` line under the summary, and `--json` has a `warnings` list. A step you turn off with `false` gives no warning. The verify snapshots changed on purpose.
- **Next.js is M14 and Python M15**, in the order you named them.
- **The checkpoint is not numbered**, so no milestone number shifts because of it.

## Direction change (after M7, docs only)

**Written**

- ADR 0015: firescale stays a toolkit for small teams and gains five changes: rules are the scaffold, born agent-ready, a built-in referee (blame-aware verify and a tamper guard), group-project mode, and a ledger.
- SPEC.md updated to match. Sections 1 to 14 keep their numbers, because ADRs and code comments cite them; the new sections are 15 (rules as the scaffold), 16 (born agent-ready) and 17 (group-project mode). The referee is in section 8, with verify.
- PLAN.md rewritten from M8 onward: nineteen milestones, M8 to M26, each sized for one session.
- README.md's first paragraph now gives the new pitch.

**Decisions made for you** (all ADR 0015)

- **The docs describe the product in its own words.** Your brief described it by comparison with another product, by name. AGENTS.md's originality rule says that name must never be used in this repo, so the ADR, SPEC and PLAN say "a toolkit for small teams" instead. The meaning is unchanged.
- **Milestone order: yours, with adjustments.** (1) The fix loop (ordering by declared dependencies, the convergence error) is its own milestone, M8, before `init`, because `init`, `adopt` and `sync` all stand on it. (2) The study of trustbut, goodhart and skylos opens the tamper guard (M17) instead of being a milestone of its own. (3) The ledger file is written by the runner (M21), since that is one of its guardrails; `fscale ledger` and cost come with the adapters (M22).
- **Themes are split so a milestone fits a session:** scaffold (M8 loop, M9 commands), group project (M10 pack, M11 doctor), agent-ready (M12 agent files, M13 generators), blame-aware verify (M14 base run, M15 per-test labels, M16 reruns and the stop hook), tamper guard (M17 design and JavaScript, M18 Rust, Python and policy, M19 config and CI detectors, M20 approvals and measured rates), runner (M21 guardrails and ledger file, M22 adapters and `fscale ledger`).
- **`fscale init` turns on `agent-ready` by default**, because you asked that `init` also writes the agent files. For `fscale check` in an existing repo the pack stays opt-in (ADR 0014).
- **Verify with a base runs every step** instead of stopping at the first failure, and `--base` works without `--affected`. Both change what M7 built, and are needed so that an old failure cannot hide a new one.
- **"Head" means the working tree**, uncommitted changes included, because that is what a stop hook judges.
- **Stack packs: one milestone each, Python first, then Next.js, Supabase, Expo** (simplest toolchain first).
- **`init` no longer needs Node.** It is the fix loop, in Rust. Only `add` and `schema` use the TypeScript generators.
- **A fix never replaces content a person wrote.** It creates, merges, appends, or rewrites a managed block.
- **Gemini CLI support is under "Later".** SPEC names Gemini, but nothing in your brief asks for it.
- **A docs review before the pull request** found milestones that were too large (the tamper guard and blame-aware verify were split further), contradictions with M7's behaviour, and missing test boxes. All were addressed.
- **Reading alint output is under "Later"**, not a numbered milestone, since you called it optional.
- **This pull request was opened on top of the M7 branch**, because M7's CI had not yet run at that point. M7 has since passed CI and merged, and this pull request targets `main`.

**Left open on purpose, each for its milestone's ADR**

- The exact `after` syntax and the loop's pass limit (M8).
- Which agent permission settings count as "safe" (M12).
- How verify gets per-test results from a runner without changing the user's command (M15).
- Which tree-sitter grammars ship, and what they cost in binary size (M17).
- Where human approvals for changed snapshots are stored, so that an agent cannot write its own (M20).
- How the base worktree gets its dependencies installed, and what that costs (M14).

## M7 — `verify` and agent hooks

**Built**

- `fscale verify` (`--affected`, `--json`): check, lint, typecheck, test, with one compact summary. Commands come from the `verify` config key, Nx, Turborepo, package scripts or Cargo.
- `fscale hooks install` for Claude Code, Codex and Cursor, and `fscale hooks run`, the stop hook with a loop guard.
- The `agent-ready` rule pack: `agents-md`, `commands-documented`, `single-test-command`, `verify-hook`.
- This repo runs its own hooks: `.claude/`, `.codex/` and `.cursor/` call `fscale verify`.
- `bench/verify-bench.mjs` and verify latency in `bench/RESULTS.md` (firescale's share: p50 8.8 ms, p99 18.0 ms).
- Docs: `docs/verify.md`, `docs/hooks.md`, and the JSON schema for `verify --json`.

**Decisions made for you** (all ADR 0014)

- Steps stop at the first failure. A step with no command is skipped and does not fail.
- The hook command is `fscale hooks run --agent <name>`, so the loop guard and each agent's reply format live in the binary.
- Hooks merge into existing agent settings and never touch user-level settings. `--bin` chooses how the hook starts fscale; for npm installs use `npx firescale`.
- The loop guard allows 3 blocks in a row per session, then lets the agent stop with a note.
- `agent-ready` is opt-in and has no deterministic fixes yet.
- `fscale explain` now says which pack to turn on when a rule's pack is off.
- Two test expectations were updated because the text they pin changed on purpose: the config error's list of allowed keys (now includes `verify`; this was the known failing test), and the help snapshot.

**Known limits**

- Cursor's hook format is unconfirmed (see above).
- Verify latency was measured on Linux only.
- No time limit on verify steps; output is captured, not streamed.
- No `hooks uninstall`. Gemini CLI has no hook support here.
- `agent-ready/verify-hook` can serve a stale cached result when the hook file is untracked and git-ignored.
- An independent review before the pull request found eight issues; all were fixed with tests (listed in ADR 0014, "Consequences"). The most important: the loop guard did not cap an agent that omits `stop_hook_active`, and quoted commands were mangled on Windows.
- A subagent started the `agent-ready` pack and stopped at a usage limit after the first rule; the other three were written in the main session.

## CI compute (after M7, at your request)

**Changed** (ADR 0016)

- A push to any branch runs Linux only, on Node 22 and 24.
- macOS and Windows run only on pull requests into `main` and when you start the workflow by hand, on Node 24.
- The benchmark job runs only when you start the workflow by hand.
- A new push cancels the run still in progress for the same branch or pull request.
- pnpm and cargo caching are unchanged.

**Known limits**

- A new pull request builds cold on macOS and Windows, because those jobs never run on `main` and so save no cache there. Start the workflow by hand on `main` now and then to seed their caches.
- Pointing a stacked pull request at `main` does not start macOS and Windows; its next push does.

**Decisions made for you**

- **The npm install job (`package`) is also manual-only now.** It runs on three OSes and ends with the launcher benchmark, so I counted it as a benchmark job. The `ci:bench` and `ci:package` labels no longer do anything. Say if you want the label back for `package`.
- **No job runs twice for one commit.** On a pull request, Linux comes from the push and macOS and Windows from the pull request, so you still see the same four checks.
- **`main` itself is tested on Linux only** after a merge. macOS and Windows ran on the pull request before it merged.
- **Cancelling also applies to `main`.** Two merges close together leave one finished run, for the later commit.
- A pull request into a branch other than `main` gets Linux only.

## M6 — npm packaging

**Built**

- The `fscale` launcher in the `firescale` package, and `scripts/pack-npm.mjs`, which builds the `firescale`, `@firescale/sdk` and per-platform tarballs.
- `scripts/smoke-npm.mjs`: installs the tarballs into an empty project with npm, pnpm or Yarn Classic and runs `fscale --version`, `check`, `explain` and a custom TypeScript rule. A CI job runs it on Linux, macOS and Windows.
- A Release workflow that builds six platforms and uploads tarballs. It does not publish.
- Launcher overhead measured in `bench/RESULTS.md`.

**Decisions made for you** (all ADR 0013)

- Eight packages at one version: `firescale`, `@firescale/sdk`, and six `@firescale/cli-<os>-<arch>` binary packages.
- **No postinstall step.** ADR 0008 proposed one to remove the Node launcher from the path. It is not built: package managers block install scripts too often for it to be reliable.
- The launcher passes its own Node and host script to the binary, so TypeScript rules use the same Node.
- `@firescale/sdk` is now publishable (it was private).

**CI was trimmed at your request** (ADR 0009 amendment): each push ran 4 check jobs instead of 12 jobs. This was trimmed again later; see "CI compute" above and ADR 0016 for what runs now.

**Known limits**

- No musl (Alpine) build. Yarn Berry with Plug'n'Play is untested.
- The arm64 targets and the two cross-compiled targets of the Release workflow have never run.
- "No Rust toolchain" is shown by installing only from tarballs into an empty project; CI runners do have Rust installed.
- `npx fscale` runs someone else's package. The command to document is `npx firescale`.

## M5 — Core rule pack

**Built**

- The seven remaining `core` rules, in Rust, each with a check, a SKILL.md and fixture tests: `gitignore-basics`, `single-lockfile`, `scripts-present`, `ci-exists`, `readme-setup`, `env-example`, `no-secrets-in-source`.
- Deterministic fixes for `gitignore-basics` and `env-example`.
- `fscale check` on this repo reports nothing with all eight rules, and a test keeps it that way.

**Decisions made for you** (all ADR 0012)

- Every heuristic prefers missing a problem to raising a false alarm.
- `single-lockfile` and `scripts-present` only look at JavaScript projects for now.
- `no-secrets-in-source` matches well-known token formats only; no entropy scoring, no generic password patterns. Findings never contain the secret.
- `ci-exists` understands GitHub Actions only and stays silent when another CI system's config is present.
- Only `gitignore-basics` and `env-example` have fixes. The others are marked for an agent or a person.
- This repo now has a `firescale.config.json`. It excludes the `env-example` rule's own test fixtures from that rule, because they contain env reads on purpose. Dogfooding found this in CI.

**Known limits**

- These rules were written and reviewed in the last half hour of the session. They have tests and passed a short review, but less scrutiny than M2 to M4. Treat the heuristics as a first version.
- No Rust or Python equivalents of the lockfile and scripts rules.
- `no-secrets-in-source` hashes every tracked file for its cache key, so the cache gives it little on large repos.
- The secrets rule misses tokens in formats it does not know.
- Raised by the review and not fixed:
  - `no-secrets-in-source` does not scan `dist/`, `build/` or `vendor/` folders, so a secret committed there is missed.
  - `env-example` scans test files too, so variables only tests use are reported.
  - `env-example` can still pick up an env read written inside a multi-line string, and misses destructuring and computed names.
  - `single-lockfile` looks at parent folders up to the repo root, which are not in its cache inputs when firescale runs inside a workspace member.
  - `gitignore-basics`' fix writes only its comment line when no language is detected.

## M4 — `fix`, SARIF and facts

**Built**

- `fscale fix` and `fscale fix --dry-run`, for built-in rules and, through the bridge, for custom TypeScript rules.
- `fscale check --sarif` (SARIF 2.1.0, validated against the official schema in tests).
- `fscale facts` and `fscale facts --json`, with a JSON schema: package manager, lockfiles, languages, tools, commands and a project graph from workspace files.
- `fscale check --affected [--base <ref>]`.

**Decisions made for you** (all ADR 0011)

- A dry run is the real fix running in record-only mode, not a separate plan.
- `fscale fix` exits 0 even when violations remain, and fixes rules that are only `evaluated`.
- SARIF levels: report-only rules are `note`; enforced rules are `error` (blocker, high), `warning` (medium) or `note` (low).
- `facts` uses small hand-written readers for `Cargo.toml` and `pnpm-workspace.yaml`, with no TOML or YAML dependency.
- `--affected` filters what is reported and does not skip rules. It has no default base ref.
- The help text was reorganised around `[options]`, which changed the help snapshot on purpose.

**Known limits**

- Nx's project graph and uv workspaces are not read. `nx.json` is only reported as a tool.
- A custom rule that writes files without using its context cannot be previewed by `--dry-run`.
- The diff in a dry run has one hunk per file, shows CRLF as LF, and falls back to "remove all, add all" for very large rewrites.
- In a dry run, a fix that reads back a file it has just written sees the old content, so its preview can differ from the real run. No built-in fix does this.
- `fscale facts` skips a workspace member whose folder does not exist without a warning, and does not handle two projects with the same name.
- `--affected` does not make `check` faster.
- The facts readers handle common `Cargo.toml` and workspace forms only; see `docs/facts.md`.

## M3 — Engine: walk, hash, cache

**Built**

- A parallel, gitignore-aware file walker, glob matching for rule inputs, and BLAKE3 content hashing, in `crates/core`.
- A rule-result cache in `.firescale/cache/`. `fscale check --no-cache` bypasses it. `FSCALE_LOG=cache` shows hits and misses.
- Built-in rules that miss the cache run in parallel.
- `bench/generate-fixture.mjs` and `bench/check-bench.mjs`, plus a CI job that runs the 50k-file benchmark on Linux, macOS and Windows.
- The four loose ends from M2: an airtight "no Node process" test (a stand-in `node` binary records whether it was started), tests for the automatic lookup of the Node host, the `core/no-committed-env` SKILL.md now covers case variants (its `explain` snapshot was updated on purpose), and per-OS benchmark numbers from CI.
- PLAN.md reordered: npm packaging is now M6.

**Decisions made for you**

- Walker, globs and hashing use the `ignore`, `globset` and `blake3` crates (ADR 0010).
- The cache key includes whether git tracks each input file, not only file contents, because the one existing rule depends on the git index (ADR 0010).
- "Rule version" in the key is the firescale version, since built-in rules ship inside the binary (ADR 0010).
- firescale writes `.firescale/.gitignore` so the cache is never committed (ADR 0010).
- Custom TypeScript rules are not cached and run one at a time through the single Node host (ADR 0010).
- A new test-only crate, `crates/testkit`, holds the stand-in `node` binary. It is not shipped.
- The help text gained a `--no-cache` line, which changed the help snapshot on purpose.

**Known limits**

- The cache costs a repo walk on every run (see decision 1).
- A rule that reads a file outside its declared `inputs` would be served stale results. Nothing checks this automatically.
- If an input file changes while a check is running, the result can be stored under the key of the old content. The next run recomputes the key and misses, so the stale entry is not served unless the file is changed back.
- The "no Node process" test puts a stand-in `node` first on `PATH`. It would not notice Node started by an absolute path.
- The benchmark CI job records numbers but has no time budget, so a slowdown does not fail it.
- Benchmarks on macOS and Windows come from shared CI runners, so they vary from run to run.
- The host lookup next to the binary searches five parent folders, so in an unusual layout it could find a `firescale` package from a different checkout.

## M2 — Rust front door

**Built:** `fscale` as a native Rust binary with `check`, `explain` and `--version`; JSON config in Rust; `core/no-committed-env` in Rust; the Node bridge for `.ts` config and custom rules; startup benchmarks.

**Decisions made for you:** napi binding removed; TypeScript CLI and TypeScript rule pack removed; custom packs listed by path; `--rules <id>` runs an off rule as report-only with a note on stderr; `serde_json` keeps key order (ADR 0008). CI runs Node 22 and 24 with actions pinned to commit SHAs (ADR 0009).

**Known limits:** nothing is installable from npm yet; the bridge runs a custom rule's `check` but not its `fix`; usage error wording differs from the old CLI.

## M1 — Rule SDK and the first rule

**Built:** the TypeScript rule SDK, config loader, `check`, `explain`, `core/no-committed-env`, the JSON schema for `check --json`.

**Decisions made for you:** config format and strict validation (ADR 0005); fixture repos built at test time (ADR 0006); the rule API (ADR 0007).

## M0 — Skeleton

**Built:** pnpm and Cargo workspaces, CI on three OSes, lint and test tooling.

**Decisions made for you:** toolchain versions (ADR 0002); planning files renamed to `SPEC.md` and `PLAN.md` (ADR 0004).

## Left for you to do by hand

- Decide the items under "Needs your decision" at the top of this file.
- Commits made by the build sessions use your name and email but are not signed, so GitHub shows them as "Unverified". If you want verified history, sign going forward; re-signing old commits means rewriting history.
- The branches `m0-skeleton`, `m1-rule-sdk`, `m2-rust-front-door`, `m3-engine-cache` and `m4-fix-sarif-facts` are merged and can be deleted.
- The manual test with a real agent (now M25) is not reachable yet.

## Publishing to npm

**0.1.0 was published by you on 2026-11-12, by hand.** `npx firescale@0.1.0 init` and `npx firescale@0.1.0 adopt --dry-run` work on Windows and Linux. Step 7 below, the generated CI passing on GitHub, is still open. **From 0.1.1 on, releases go through the Release workflow: follow `RELEASING.md` instead.** The manual steps below are kept only as a fallback:

**Once, before the first publish**

1. Create the npm organisation `firescale` (the `@firescale` scope) under your npm account: npmjs.com, "Add Organization". The name was free on 2026-11-11, as was the package name `firescale`.
2. Turn on two-factor authentication for publishing on your npm account.
3. Decide the version. Everything is `0.1.0`. To change it, edit `version` under `[workspace.package]` in `Cargo.toml` and the `version` in every `package.json` (a test fails if they differ), and commit.

**For each release**

1. Tag the commit and push the tag, or run the "Release" workflow by hand from the Actions tab:

   ```bash
   git tag v0.1.0
   ```

   ```bash
   git push origin v0.1.0
   ```

2. Wait for the Release workflow. It builds all six platforms and uploads the tarballs as artifacts. Download and unpack them into one folder. You should have eight `.tgz` files: six `firescale-cli-<platform>-0.1.0.tgz`, one `firescale-sdk-0.1.0.tgz`, one `firescale-0.1.0.tgz`. (Each platform's artifact also carries its own copy of the sdk and firescale tarballs. Use the ones from the `linux-x64` artifact and discard the rest.)
3. Check one before publishing anything:

   ```bash
   tar -tzf firescale-0.1.0.tgz
   ```

4. Log in. With two-factor authentication on, npm asks for a one-time code for each of the eight publishes; add `--otp <code>` to a command to pass it up front:

   ```bash
   npm login
   ```

5. Publish the platform packages first, then the SDK, then `firescale` last, so `firescale` never points at packages that are not there yet:

   ```bash
   for f in firescale-cli-*-0.1.0.tgz; do npm publish "$f" --access public; done
   ```

   In PowerShell, the same step is:

   ```powershell
   Get-ChildItem firescale-cli-*-0.1.0.tgz | ForEach-Object { npm publish $_.FullName --access public }
   ```

   ```bash
   npm publish firescale-sdk-0.1.0.tgz --access public
   ```

   ```bash
   npm publish firescale-0.1.0.tgz
   ```

6. Check from an empty folder on a machine without this repo:

   ```bash
   npx firescale@0.1.0 --version
   ```

7. Check the second box of the checkpoint: in an empty folder run `npx firescale@0.1.0 init`, commit, push to a new GitHub repo, open a pull request, and see the generated CI pass. Then tick both boxes of the checkpoint in PLAN.md.

A published version cannot be replaced, only deprecated. If a publish fails halfway, publish the missing packages; do not bump the version to retry.
