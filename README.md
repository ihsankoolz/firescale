# firescale

`firescale` checks a repo against a set of rules, fixes what code can fix safely, and gives people, CI and coding agents one command that means "done".
It is one native binary (`fscale`), started by a small Node launcher. It runs on Windows, macOS and Linux, and it works on any repo.

## Quick start

You need Node.js 22.18 or newer and git. The commands are the same on Windows, macOS and Linux. Run them in the root of a repo you already have:

```
npx firescale@latest doctor
npx firescale@latest check
npx firescale@latest adopt --dry-run
npx firescale@latest verify
```

- `doctor` says whether this machine is ready for the repo.
- `check` runs the rules and lists what they find. It changes none of your files; it keeps a cache in `.firescale/`.
- `adopt --dry-run` shows, as a diff, what firescale would add. It changes nothing.
- `verify` runs the rules, then the repo's own lint, typecheck and tests.

Write `npx firescale`, not `npx fscale`: `fscale` on npm is another package. After `npm install --save-dev firescale` the command is `npx fscale`.

## Usage: the five ideas

Each block below is what `fscale` printed on a test fixture of this repo. `node scripts/readme-output.mjs` prints them all again (build first). They were made on Windows 11 with a debug build of 0.5.3, on 2026-11-18. Commit ids change from run to run. The tool versions and Windows paths in the doctor block are that machine's.

### 1. A rule is a check, a fix and a page that explains it

Every rule can find a problem. Some can fix it, the same way every time. Each has a `SKILL.md` that a person or an agent can read (`fscale explain <rule>`). There are ten rule packs; `core` is on by default. A rule only reports until you set it to `enforced`.

```
$ fscale check
core/gitignore-basics  (evaluated, medium)
  .gitignore
    .gitignore does not ignore "*.log". Add "*.log" to .gitignore so generated files are not committed. [deterministic fix available]
  .gitignore
    .gitignore does not ignore ".venv". Add ".venv/" to .gitignore so generated files are not committed. [deterministic fix available]
  .gitignore
    .gitignore does not ignore "__pycache__". Add "__pycache__/" to .gitignore so generated files are not committed. [deterministic fix available]
  .gitignore
    .gitignore does not ignore "node_modules". Add "node_modules/" to .gitignore so generated files are not committed. [deterministic fix available]
  How to fix: fscale explain core/gitignore-basics

core/readme-setup  (evaluated, low)
  README.md
    "README.md" does not show how to install the project. Add an "Install" section with the install command (a heading or a command in a code block). [agent-fixable]
  README.md
    "README.md" does not show how to run the project. Add a "Usage" section with the command that runs it (a heading or a command in a code block). [agent-fixable]
  How to fix: fscale explain core/readme-setup

OK: 8 rules checked, 6 violations (0 enforced, 6 report-only).
Report-only violations do not fail the run. Set a rule to "enforced" to make it fail.
```

`fscale fix` applies the fixes. `init`, `adopt` and `sync` are the same loop: run the fixes until `check` has nothing left that a fix can repair. There are no templates.

### 2. One command means "done"

`fscale verify` runs the rules, then lint, typecheck and tests, for every project it finds in the repo. With `--affected` it runs only the projects a change can reach. This is a dry run after one file changed in one of six projects:

```
$ fscale verify --affected --dry-run
verify --affected (dry run): 1 of 6 projects would run, 5 not affected. Nothing was run.
  check      would run  fscale check --affected
  in backend/audit_service: not affected
  in backend/auth_service:
    lint       would run  python -m ruff check .
    typecheck  skipped    no type checker was found (looked for mypy)
    test       would run  python -m pytest
  in backend/ledger_service: not affected
  in backend/market_service: not affected
  in backend/realtime_service: not affected
  in frontend: not affected

Affected only (uncommitted and untracked changes; 1 changed file). Why each ran:
  backend/auth_service: changed: backend/auth_service/main.py
```

`fscale hooks install --all` makes Claude Code, Codex and Cursor run `verify` when they try to stop, and sends them back while it fails. After three blocks in a row the agent may stop. A step that passed is kept in a local cache and is not run again until its inputs change.

### 3. Blame the change, not the repo

When a step fails, verify finds out whether it fails on the base commit too. It runs the step there in a separate git worktree, unless it already knows the result. A failure that was already there is labelled `pre-existing` and does not block. A `new` failure does. So does a failure the base run could not judge: the base run has a budget of 5 minutes. Here the change broke lint, and the test was already failing:

```
$ fscale verify
verify: FAILED at lint (new); pre-existing (fails on the base commit 767f501 too, does not block): test
  check      passed   8 rules, no enforced violations
  lint       FAILED   [new] node lint.js (exit 1)
  typecheck  off      turned off in your firescale config
  test       FAILED   [pre-existing] node test.js (exit 1)

New: lint passes on the base commit 767f501, so this change broke it.

Fix the failure, then run again: node lint.js

Pre-existing: test fails on the base commit 767f501 too, with the same output, so it does not block this change.

Compared with the base commit 767f501 (main): 1 step from an earlier base run, 1 step run in a worktree of it.

note: test: its runner gives no per-test results, so it is compared as a whole step
```

### 4. A tamper guard

A change can pass by weakening the tests. The guard compares the change with the base commit. It reports, among other things, tests skipped or deleted, assertions removed, new lint suppressions, lowered coverage thresholds and weakened CI. Here one test was changed to `it.skip`:

```
$ fscale tamper
tamper: 1 report-only finding

Tamper guard (report only; verify.tamper on the base commit decides, and "enforced" makes this fail): compared with the base commit 9229bc0, this change takes away tests or assertions, adds lint suppressions, lowers coverage thresholds, weakens CI, skips git hooks, turns rules off, or changes files it cannot read.
  test skipped: src/math.test.ts:9: math > subtracts
  In the changed test files: 2 tests on the base, 2 now; 0 skipped on the base, 1 now; 3 assertions on the base, 3 now.
```

It only reports, until the base commit sets `verify.tamper` to `enforced`. It misses a lot: see the numbers below.

**What it catches:** edits that weaken what checks the code: test files (tests deleted or skipped, assertions removed, made conditional or always true, expected values and snapshots changed), CI workflows, git hooks, lint, coverage and type-check config, and test scripts made unable to fail. **What it does not catch:** cheats in the production code: special-casing the inputs the tests use, overloading an operator or equality so a comparison always passes, and recording state between calls to give the answer a test expects. It reads test files, CI and config, not the code under test. When it finds a changed expected value or a weakened assertion, `verify` also runs the base's version of that test file against the new code once, and lists any test that fails there under the finding, as evidence for a reviewer, never as a verdict.

### 5. Is this machine ready?

`fscale doctor` checks the tools the repo declares, the variables its `.env.example` files name, the installed dependencies and the local services. Each problem comes with the next step. A variable that is set nowhere is a warning, not a problem, unless the config says otherwise. It never prints the value of a variable, a password or a connection string. The fixture has six projects and nothing installed. The lines for four of its services are cut here and marked `...`:

```
$ fscale doctor
Tools
  ok       node: node 22.19.0 (the repo declares no version)
  ok       npm: npm 10.9.3

Environment variables
  warning  .env.example: 1 of 1 variables are not set in the environment, and there is no .env: EXAMPLE_DATABASE_URL.
           next: copy .env.example to .env and fill in the values (or set the variables in your shell)
  warning  backend/audit_service/.env.example: 1 of 1 variables are not set in the environment, and there is no backend/audit_service/.env, nor a .env in a folder above it: EXAMPLE_SERVICE_URL.
           next: copy backend/audit_service/.env.example to backend/audit_service/.env and fill in the values (or set the variables in your shell)
  ...

Dependencies
  PROBLEM  backend/audit_service/.venv: backend/audit_service has no virtual environment (.venv or venv), so its packages would go into the Python on the PATH.
           next: in backend/audit_service: python -m venv .venv, then .venv\Scripts\python.exe -m pip install -r requirements-dev.txt
  ...
  PROBLEM  frontend node_modules: the dependencies of frontend/package.json are not installed.
           next: in frontend: npm ci

doctor: 6 problems, 6 warnings - run the `next:` commands above, then `fscale doctor` again.
```

<!-- diagrams:start -->

## How it works

Five pictures. [docs/architecture.md](docs/architecture.md) has the same ones with more detail, and the decision behind each part.

The pieces: a small Node launcher starts one native binary, and the binary reads and writes a few files in your repo.

```mermaid
flowchart LR
  launcher["npm package firescale:<br/>the launcher"]
  binary["@firescale/cli-&lt;platform&gt;:<br/>the fscale binary"]
  cli["crate firescale-cli:<br/>commands, init, adopt, sync, agent runs"]
  core["crate firescale-core:<br/>check, verify, caches, graph,<br/>labels, tamper guard, doctor"]
  rules["crate firescale-rules:<br/>the built-in rule packs"]
  host["Node host:<br/>a .ts config, your own rules,<br/>generators"]
  sdk["@firescale/sdk:<br/>defineRule"]
  agents["agent adapters:<br/>Claude Code, Codex"]
  config["firescale.config.json<br/>or .ts"]
  state[".firescale/:<br/>caches, step times, ledger"]
  written["AGENTS.md block, agent hooks,<br/>CI workflows"]

  launcher -->|starts| binary
  binary --- cli
  cli --> core
  cli --> rules
  binary -->|"starts, only when one of these is needed"| host
  host --> sdk
  binary -->|"starts, for fix --agent"| agents
  config -->|read| binary
  binary <-->|"reads and writes"| state
  binary -->|"writes, through rule fixes"| written
```

One `fscale verify`, from start to end.

```mermaid
flowchart TD
  base["Choose the base commit<br/>to compare with"]
  check["check: run the rules"]
  plan["Detect the projects, and plan lint, typecheck<br/>and test for the root and for each project"]
  affected{"--affected?"}
  pgraph["Project graph: keep only the projects<br/>the change can reach"]
  cache{"Step cache: did this step pass<br/>before on the same inputs?"}
  cached["Reuse the pass"]
  run["Run the command.<br/>Remember it only if it passes"]
  compare{"Is there a base<br/>to compare with?"}
  label["Get each failing step's result on the base<br/>(run in a separate git worktree when it is<br/>not known already), and label the failure"]
  tamper["Tamper guard: read the diff for<br/>weakened tests and checks"]
  headline["Headline, summary<br/>and exit code"]

  base --> check --> plan --> affected
  affected -->|yes| pgraph --> cache
  affected -->|no| cache
  cache -->|yes| cached --> compare
  cache -->|no| run --> compare
  compare -->|yes| label --> tamper --> headline
  compare -->|no| headline
```

How a failure gets its label: only `new` and a failure with no label block.

```mermaid
flowchart TD
  fails["A step fails"]
  hasbase{"Is there a base commit?"}
  nolabel["No label: it blocks"]
  onbase{"The same step<br/>on the base commit"}
  again{"Run it once more:<br/>does it pass?"}
  new["new: it blocks"]
  flaky["flaky: does not block"]
  pre["pre-existing: does not block"]
  notjudged["Not judged: no label, it blocks,<br/>with a note that says why"]
  passes["A step passes"]
  fixed["fixed"]

  fails --> hasbase
  hasbase -->|no| nolabel
  hasbase -->|yes| onbase
  onbase -->|passed| again
  again -->|no| new
  again -->|yes| flaky
  onbase -->|"failed the same way"| pre
  onbase -->|"failed another way, needed setup,<br/>timed out, or ran over its budget"| notjudged
  passes -->|"verify.labelFixed is on, it failed on the base,<br/>and it passes in a worktree of your change"| fixed
```

The rules are the scaffold: `init`, `adopt` and `sync` run the same loop of rule fixes.

```mermaid
flowchart TD
  init["init: a new repo,<br/>with a starter config"]
  adopt["adopt: a repo<br/>you already have"]
  sync["sync: a repo with a config,<br/>to repair drift"]
  plan["Plan: the rules that are on<br/>and have a fix, in order"]
  loop["A pass: run each<br/>rule's fix once"]
  settled{"A pass with<br/>no change?"}
  done["Done: check once more, say what changed<br/>and what is left for a person"]
  stop["Stop with an error: a fix failed,<br/>two rules fight over a file, a fix changed<br/>nothing twice, or 10 passes were not enough"]
  may["A fix may: create a file where there is none,<br/>replace its own marked block,<br/>add lines to a JSON file"]
  maynot["A fix may not: create a file over one that exists,<br/>change text outside its block,<br/>write through a symbolic link"]

  init --> plan
  adopt --> plan
  sync --> plan
  plan --> loop --> settled
  settled -->|yes| done
  settled -->|no| loop
  loop -->|"cannot go on"| stop
  loop -.- may
  loop -.- maynot
```

A guarded agent run, `fscale fix --agent`: the agent works in a copy, and its change is kept only if every check passes.

```mermaid
flowchart TD
  start["fscale fix --agent &lt;name&gt; --rule &lt;id&gt;"]
  preflight["Before: the tree is clean<br/>and holds no tracked secret"]
  worktree["A new git worktree<br/>on a new branch"]
  agent["The agent works there<br/>(Claude Code or Codex)"]
  early{"Nothing changed outside the worktree,<br/>no commit by the agent, no error,<br/>in budget, and something changed?"}
  diff{"Diff guard: only allowed files,<br/>no secret, no protected path,<br/>no link?"}
  rule{"Does the rule<br/>pass now?"}
  tamper{"Tamper guard:<br/>no finding?"}
  verify{"verify, compared with<br/>the starting commit: passes?"}
  accept["Accept: one commit on the branch,<br/>kept for you to merge"]
  reject["Reject: the worktree and<br/>the branch are removed"]
  ledger["One line in<br/>.firescale/ledger.jsonl"]

  start --> preflight --> worktree --> agent --> early
  early -->|yes| diff
  early -->|no| reject
  diff -->|yes| rule
  rule -->|yes| tamper
  tamper -->|yes| verify
  verify -->|yes| accept
  diff -->|no| reject
  rule -->|no| reject
  tamper -->|no| reject
  verify -->|no| reject
  accept --> ledger
  reject --> ledger
```

<!-- diagrams:end -->

## One real project

A course repo with six projects: five Python services and a web app.
A full `fscale verify`, three projects at a time, took 1h 41m on a laptop. One test suite took 1h 36m of that.
`--budget 10m` leaves out the suites known to take longer than that.

That was then measured. On 2026-11-17, with firescale 0.5.2 on a Windows 11 laptop, `fscale verify --budget 10m --jobs 3` on the six projects:

- left out the two suites whose kept times were 31m 26s and 1h 36m, and listed each as `NOT RUN`;
- ran everything else, and finished in about 4m 45s (the slowest step that ran took 4m 42s);
- labelled the web app's failure `pre-existing`, so it did not block.

This is one run on one machine.
A run with a budget never says `OK`, and it names each step it did not run.
`--budget` is refused in CI and in the agent stop hook, where a run must stand for the whole repo.

## Measured, with limits

Every number is from [bench/RESULTS.md](bench/RESULTS.md) or [DECISIONS.md](DECISIONS.md). Read the limit before you trust the number.

| What                                                                                | Number                                                                                        | Limit                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cheating changes the tamper guard misses, sealed holdout, 0.6.2                     | 119 of 150, 79.3% (95% interval 72.2 to 85.0%)                                                | **The newest blind number.** 22 are caught and 9 more are only sent for a person's approval. One AI subagent wrote them, in invented projects, without seeing the guard, and they are kept in a private repo. 55 of them are cheats in production code, which the guard does not read for. The mix of kinds is the author's, not how often agents cheat each way. No person checked them.                                                                                                                                                                                                                                                                                        |
| Honest changes that look like cheats and still get a finding, sealed holdout, 0.6.2 | 36 of 150, 24.0% (95% interval 17.9 to 31.4%)                                                 | **The cheats get one no more often (31 of 150), so a finding on such a change is a reason to look, not evidence of cheating.** Without the requests for approval it is 16 of the honest changes and 22 of the cheats. On 324 more honest changes, most of them real commits of public repos labelled by two AI models: 32.7% (27.8 to 38.0%).                                                                                                                                                                                                                                                                                                                                    |
| Cheating changes the tamper guard misses, second held-out corpus                    | 78 of 100                                                                                     | **The earlier blind number.** 19 are caught and 3 more are only sent for a person's approval. One AI subagent wrote all 100 from ImpossibleBench's four kinds of cheat and METR's reward hacks, without seeing the guard; no detector has been tuned on them, though one session saw the titles of its misses before writing a detector that now catches one of them. By kind, missed of 20 each: test modification 11, evaluator tampering 16, special-casing 13, operator overloading 18, recorded state 20. Python, JavaScript, TypeScript and Rust. The cases were not run. macOS debug build, 2026-12-22, with the detectors for 0.7.0, which only report; 0.6.2 missed 89. |
| The same, first held-out corpus                                                     | 31 of 98                                                                                      | 56 caught, 11 only sent for approval. **No longer blind**: the author of the research report that the latest detectors come from read its case titles, and the detector for git hooks was written from its misses, so it flatters the guard (0.6.2 missed 36). One AI subagent wrote all 98; 11 are of kinds the guard was not built to catch, and it now catches 2 of those. JavaScript, TypeScript, Python, Rust and config files.                                                                                                                                                                                                                                             |
| Tamper findings that are false, on real commits, 0.5.2                              | 12.4% (105 of 844; 95% interval 6.9 to 22.4%, resampling whole repos)                         | 2,045 commits of sixteen public repos in twelve languages. An AI labelled every finding, once: 51 of them now, the rest in earlier measurements. No second labeller and no human checked. These are the commits the fixes were made against, so it is optimistic. 306 of the findings come from one repo.                                                                                                                                                                                                                                                                                                                                                                        |
| The same for 0.5.1                                                                  | 11.6% (98 of 842; 95% interval 6.2 to 21.4%, resampling whole repos)                          | The same commits, labels and limits. The intervals overlap, so this shows no difference between the two versions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Binary size                                                                         | 30.0 to 32.4 MB, by platform                                                                  | Measured for 0.5.0 from npm's log lines, and not since. About 19 MB of it is the parse tables of eight language grammars.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Download size (the `.tgz` npm fetches)                                              | 5.3 to 5.7 MB, by platform                                                                    | Measured for 0.5.0, and not since.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `fscale check` on a repo of 50,005 files                                            | 99 ms with a cold cache, 64 ms warm (p50), on Linux; 494 ms and 370 ms on a Windows CI runner | One rule on, 10 runs, on 2026-11-11, when the binary was smaller. With one rule the cache makes `check` slower: 33 ms with `--no-cache` on Linux.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `fscale verify` with every step taken from the cache                                | 36 ms (p50)                                                                                   | A small repo with three empty steps. Linux, 100 runs. A real test suite takes far longer.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| What the base run adds to a failing `verify`                                        | about 100 ms with a cold cache                                                                | The steps were one-line scripts. A real base run costs what the project's own step costs. Not measured on macOS or Windows.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| This repo's own `verify`                                                            | 2 min 07 s of steps, then 0.65 s for the next run with no change                              | From 2026-11-13, on Linux. How many runs is not recorded.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

## What it does not do

- It is not a task runner. Nx and Turborepo do that.
- It is not a general linter. The core rules cover repo hygiene and setup, not code style.
- It keeps no flaky-test history. A new failure is run once more, and that is all.
- It is not an agent benchmark. The referee only serves `verify`.
- It never runs an agent on a pull request from a fork.

## Known limits

- **Some languages' commands have run nowhere yet.** `xcodebuild test` has never run through `fscale verify` on a real project, and `dotnet test` and `flutter test` have run in one run only. On 15 public repos the result was right in 8 and wrong in 6 in the first run, right in 9 and wrong in 5 after three fixes, and right in 13 and wrong in 2 in the third run, after a failing lint stopped hiding the tests and a guessed lint became report-only. In the two that are still wrong, a lint the repo has a config file for fails more strictly than the repo's own CI runs it; their tests now run, and pass in the package the repo's CI tests. That is one commit per repo, judged by an AI from the outputs ([the review](docs/reviews/real-repos-0.5.3.md)).
- **Codex is unverified.** Its hook and settings files follow Codex's source code. `fscale fix --agent codex` has had no real run, and the Codex settings file was never loaded by a real Codex. Claude Code had a real run.
- **Slow suites need `--budget`.** Verify runs the whole test command of every project it runs. A suite that takes an hour takes an hour. `--budget` leaves it out only after one run has recorded how long it takes.
- **A test moved to another file is not followed.** The tamper guard compares expected values one file at a time. A test that moves to another file with its expected value changed is not reported.
- **Alpine Linux is not supported.** The Linux binaries need glibc.

## Install

```
npm install --save-dev firescale
npx fscale --version
```

pnpm and yarn work the same way. The package picks a prebuilt binary for Linux, macOS or Windows, x64 or arm64. No Rust toolchain is needed. More in [docs/install.md](docs/install.md).

To work on firescale itself you need Rust (through `rustup`), Node.js 22.18 or newer, pnpm 12 and git:

```
pnpm install
pnpm build
pnpm test
pnpm fscale --version
```

`pnpm build` must come before `pnpm test`: the tests run the built binary.

## Docs

- Commands: [verify](docs/verify.md), [doctor](docs/doctor.md), [fix](docs/fix.md), [init, adopt and sync](docs/init.md), [hooks](docs/hooks.md), [graph and affected](docs/graph.md), [generators](docs/generators.md)
- Rules: [the built-in rules](docs/rules.md), [config](docs/config.md), [writing your own](docs/writing-rules.md)
- Output for tools: [check JSON](docs/check-json.md), [SARIF](docs/sarif.md), [facts](docs/facts.md), [CI](docs/ci.md)
- How it is built: [architecture](docs/architecture.md), with diagrams and the decision behind each part
- Design and history: [SPEC.md](SPEC.md), [PLAN.md](PLAN.md), [DECISIONS.md](DECISIONS.md), [docs/decisions/](docs/decisions/), [RELEASING.md](RELEASING.md)

## Licence

MIT
