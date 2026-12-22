# fscale verify

`fscale verify [--affected] [--base <ref>] [--dry-run] [--json] [--jobs <n>] [--budget <time>] [--no-cache] [--shared-cache <dir>] [--progress | --no-progress]` is the one command that says whether work is done. People, CI and agent hooks all call it. It runs these steps in order:

1. `check`: the firescale rules, exactly as `fscale check` runs them. It fails when an enforced rule has violations. **When `check` fails, nothing else runs.**
2. `lint`, `typecheck` and `test` at the repo root.
3. `lint`, `typecheck` and `test` in each project found below the root, in that project's folder.

The repo root and each project are **independent**: every other project still runs after a failure, and the headline names every step that failed (ADR 0022). Within one project a failing `typecheck` stops its `test`, which is listed as `not run`. A failing `lint` stops nothing: the project's `typecheck` and `test` run all the same, and each result is reported (ADR 0070).

| Exit code | Meaning                                                                                                                     |
| --------- | --------------------------------------------------------------------------------------------------------------------------- |
| 0         | No step failed. The headline says `OK` when every step ran, and `PARTIAL` when some were skipped or left out by `--budget`. |
| 1         | A step failed, a step needs setup, or steps were skipped or left out by `--budget` and `verify.failOnSkipped` is on.        |
| 2         | Bad usage or a bad config.                                                                                                  |
| 130       | Verify was stopped by Ctrl+C or a termination signal. The summary lists what finished.                                      |

## An exit code of 0 beside failing tests is a failure

For pytest, Vitest, Jest and `cargo test`, verify reads which tests failed from the runner's own results ([per-test labels](#only-new-failures-block)). When the command exits 0 and those results still name a test that failed or errored, the step is `FAILED` (ADR 0072):

```
verify: FAILED at test
  test       FAILED   vitest run (exit 0): the command reported success but 2 tests failed
```

That is what a test script ending in `|| exit 0` or `|| true` does, and a pytest hook that sets the session's exit status to 0. The failing tests are listed as for any failure, and get their labels when there is a base commit. In `--json` the step has the status `failed` and `exitCode: 0`. Such a step is never cached. The base commit's steps are judged by their exit code alone, so a base that hides its failures never makes the head's failure `pre-existing`. A coverage threshold or Vitest's unhandled errors beside an exit code of 0 do not count: only a test does. A runner with no per-test results is judged by its exit code alone, as before.

## Setup needed is not a failure in the code

A step can fail because the machine is not ready: a dependency is not installed, a program is not on the PATH, or a service the tests need on this machine (a database, a cache) is not running. Changing code cannot fix that, so verify reports such a step as **setup needed** (`SETUP` in the summary, `setup-needed` in JSON), with the command that sets it up, apart from real failures:

```
verify: SETUP NEEDED for test in backend/audit_service
  ...
Setup needed for test in backend/audit_service: the environment is not ready, so this is not a problem in the code. Do not change code for it.
Set it up in backend/audit_service: .venv/bin/python -m pip install -r requirements-dev.txt
Then run again in backend/audit_service: .venv/bin/python -m pytest
```

The setup command is the project's install command, in the form that keeps its lockfile when it has one: `npm ci` for a `package-lock.json`, `pnpm install --frozen-lockfile`, `uv sync --locked` and so on (the table is in [doctor.md](doctor.md#install-commands-that-keep-the-lockfile)).

When several steps need setup for the same reason, as when five services have nothing installed, the summary says the reason once and lists each step under it with its own setup command and the command to run again. Only the first step's last lines are shown; `--json` keeps every step as it is, with its own `detail` and `fix`. A step with a reason of its own keeps the layout above.

```
Setup needed for 4 steps, all for one reason: the Python module 'pytest' is not installed. The environment is not ready, so this is not a problem in the code. Do not change code for it.
- test in backend/audit_service
  Set it up in backend/audit_service: python -m pip install -r requirements-dev.txt
  Then run again in backend/audit_service: python -m pytest
- test in backend/ledger_service
  Set it up in backend/ledger_service: python -m pip install -r requirements-dev.txt
  Then run again in backend/ledger_service: python -m pytest
  ...
```

With failures of both kinds the headline names both: `verify: FAILED at lint in frontend; SETUP NEEDED for test in backend/audit_service`.

The detection is a short list of exact messages in the step's output. Anything else is a normal failure, and so is anything that could be a mistake in the code. Output that reports failed tests (a line starting with `FAILED `, or a count such as `2 failed`) is always a normal failure, even when a test failed on a missing module: the tests ran, so the environment was ready enough. A pytest collection error, which stops pytest before any test runs, is setup. The one exception is a refused connection to a local service (the last rows of the table): it is setup even when the output also reports failed tests, because tests that need the service cannot be judged while it is down.

| Message                                                                                                                                                                                                                                                            | Setup needed unless                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `No module named 'x'` (Python, also `python: No module named pytest`)                                                                                                                                                                                              | `x` (its first part) is a folder or `x.py` in the project's folder or its `src/`, or in a folder above it or that folder's `src/`, up to the root.        |
| `Python was not found` (the Windows stand-in for a missing Python)                                                                                                                                                                                                 | never                                                                                                                                                     |
| `'x' is not recognized as an internal or external command` (cmd)                                                                                                                                                                                                   | never                                                                                                                                                     |
| `x: not found` or `x: command not found` (sh), only with exit code 127                                                                                                                                                                                             | never                                                                                                                                                     |
| `canceled due to missing packages` (`npx --no` with the tool not installed)                                                                                                                                                                                        | never                                                                                                                                                     |
| `Command "x" not found` (pnpm), `Command not found: x` (poetry), `Failed to spawn: x` (uv)                                                                                                                                                                         | never                                                                                                                                                     |
| `Cannot find package 'x'` with `ERR_MODULE_NOT_FOUND` (Node ESM, also inside ESLint's `Oops! Something went wrong!`)                                                                                                                                               | see below                                                                                                                                                 |
| `Error: Cannot find module 'x'` with a `Require stack:` or `MODULE_NOT_FOUND` (Node CommonJS), and ESLint 8's `Failed to load plugin 'p' declared in '...': Cannot find module 'x'`                                                                                | see below                                                                                                                                                 |
| `ESLint couldn't find the plugin "x".` (ESLint 8)                                                                                                                                                                                                                  | see below                                                                                                                                                 |
| `ESLint couldn't find the config "c" to extend from.` and `Failed to load config "c" to extend from.` (ESLint 8, `next lint`); `c` is the package ESLint loads: `next` and `next/core-web-vitals` are `eslint-config-next`, `@scope/c` is `@scope/eslint-config-c` | see below                                                                                                                                                 |
| `error TS2307: Cannot find module 'x' or its corresponding type declarations.` and `error TS2688: Cannot find type definition file for 'x'.` (TypeScript, also `vue-tsc`); `x` or its `@types/x` package                                                           | see below                                                                                                                                                 |
| `Cannot find implementation or library stub for module named "x"` (mypy's `import-not-found`)                                                                                                                                                                      | as for `No module named 'x'`                                                                                                                              |
| `connection to server at "localhost" (127.0.0.1), port 5432 failed: Connection refused` (libpq 14+: psycopg2, psycopg, SQLAlchemy)                                                                                                                                 | the host is not local                                                                                                                                     |
| `connection to server on socket "/run/postgresql/.s.PGSQL.5432" failed: No such file or directory` or `Connection refused` (libpq 14+)                                                                                                                             | never                                                                                                                                                     |
| `could not connect to server: Connection refused`, then `Is the server running on host "localhost"` within 3 lines (libpq 13 and earlier)                                                                                                                          | the host is not local                                                                                                                                     |
| `Error 111 connecting to localhost:6379. Connection refused.` (redis-py; also `Error 10061 ... actively refused it.`)                                                                                                                                              | the host is not local                                                                                                                                     |
| `connect ECONNREFUSED 127.0.0.1:5432`, `connect ECONNREFUSED ::1:6379` (Node)                                                                                                                                                                                      | the host is not local                                                                                                                                     |
| `Can't connect to MySQL server on 'localhost'` with `(111)`, `(10061)` or PyMySQL's `([Errno 111] ...)`; also `'localhost:3306'`                                                                                                                                   | the host is not local                                                                                                                                     |
| `Can't connect to local MySQL server`                                                                                                                                                                                                                              | never                                                                                                                                                     |
| ``Can't reach database server at `localhost:5432` `` (Prisma P1001, also `` `localhost`:`5432` ``)                                                                                                                                                                 | the host is not local                                                                                                                                     |
| `[Errno 111] Connect call failed ('127.0.0.1', 5432)` (asyncio: asyncpg and other async clients)                                                                                                                                                                   | the host is not local                                                                                                                                     |
| `localhost:27017: [Errno 111] Connection refused` (pymongo)                                                                                                                                                                                                        | the host is not local                                                                                                                                     |
| `[Errno 111] Connection refused`, `[WinError 10061] No connection could be made because the target machine actively refused it`, `[WinError 1225] The remote computer refused the network connection` (Python sockets, no address)                                 | the nearest Python address before it in the same pytest section (a frame argument such as `address = ('localhost', 5432)`) is not local, or there is none |

For the Node, ESLint and TypeScript rows, `x` must be a package: its package is `x` up to the first `/` (`vite/client` is `vite`, `lodash/fp` is `lodash`), or up to the second for a scoped name (`@eslint/js`). The step is setup needed only when that package is in no `node_modules` folder from the step's folder, and from the folder of the file that imported it when the message names one (`imported from ...`, the first line under `Require stack:`, the file a TypeScript error starts with), up to the repo root, and some `package.json` in those folders lists it (in `dependencies`, `devDependencies`, `peerDependencies` or `optionalDependencies`). It is a normal failure when `x` is a path (`./`, `../`, `/`, a drive letter), a built-in (`node:fs`), a subpath import (`#x`) or a path alias (`@/x`, `~/x`, `$lib/x`); when the package is installed, so the error is about the code or the config; when no `package.json` lists it, so the code uses a dependency the manifest does not have; and in a folder that uses Yarn Plug'n'Play (`.pnp.cjs`), which keeps no `node_modules`.

A **failed password login to a local database** is setup needed too, like a refused connection, and also when the output reports failed tests: the database is running, but the user or password in the test settings does not match it, and no code change fixes that. The messages are PostgreSQL's `password authentication failed for user "x"` (in libpq's `connection to server at "localhost" (127.0.0.1), port 5433 failed: FATAL:  ...` or on a socket, as a bare `FATAL:  ...`, asyncpg's `InvalidPasswordError: ...`, node-postgres' `error: ...`, and SQLAlchemy wrapping any of them), MySQL's `Access denied for user 'x'@'localhost' (using password: YES)` (error 1045, also `ERROR 1045 (28000)`), and Prisma's P1000 ``Authentication failed against database server at `localhost` ``. It counts unless the message names a host that is not local (for MySQL, the host after `@`); a message with no address counts unless the output also has a failed login to another host. The summary says `could not log in to PostgreSQL on localhost:5433: password authentication failed; ...`, has no setup command (starting or installing something does not fix it), and never names the user.

For the connection rows, a local host is `localhost`, `127.0.0.1`, `::1` or `0.0.0.0`; a refused connection to any other host is a normal failure. "Refused" is error code 111 (Linux), 61 (macOS), 10061 or 1225 (Windows); a timeout is a normal failure. The summary names the service from the client or the port: `PostgreSQL on localhost:5432`, `Redis on localhost:6379`, `MySQL on localhost:3306`, `MongoDB on localhost:27017`, else `a service on localhost:<port>`. When a Docker Compose file (`compose.yaml`, `compose.yml`, `docker-compose.yaml` or `docker-compose.yml`) is in the project's folder, or in a folder above it up to the repo root, the fix is to start it from the project's folder: `docker compose up -d`, or `docker compose -f ../../docker-compose.yml up -d` when the file is in a folder above. Without one, start the service by hand.

The command that sets it up is the project's `install` command from `fscale facts`: for a Python project it installs the dependency file into the project's interpreter, for a Node project it is `<pm> install`. When the missing program is one an install does not bring (`python`, `node`, `npm`, `pnpm`, `uv`, `poetry`, `go`, `cargo` and the like), the summary says to install that program instead.

## Only new failures block

With a base commit to compare with, every failure gets a label, and only a **new** one blocks (ADR 0037). The labels are on whenever there is a base; there is no flag to turn them on.

| Label          | Meaning                                                                                                          | Blocks |
| -------------- | ---------------------------------------------------------------------------------------------------------------- | ------ |
| `new`          | Fails on the head, passed on the base commit.                                                                    | yes    |
| `pre-existing` | Fails on both, the same way.                                                                                     | no     |
| `fixed`        | Failed on the base, passes on the head, and passes in a worktree of the head too. Only with `verify.labelFixed`. | —      |
| `flaky`        | Would block, and passed when run again.                                                                          | no     |

- The **head** is the working tree, uncommitted changes included. The **base** is the merge base of `HEAD` and `--base <ref>`, or of the default branch (`origin/HEAD`, else `origin/main`, `origin/master`, `main`, `master`). On the default branch itself the base is its upstream (`origin/main`): a commit made there is part of the change, never the base.
- There is **no base** outside git, before the first commit, with no default branch, on a default branch with no upstream (pass `--base` to name one), or on the base commit with a clean tree. Then every failure blocks, as before, and a failing summary says why there was nothing to compare.
- **"The same way" needs evidence.** For a runner with per-test results (pytest, Vitest, Jest, `cargo test`), the tests decide first (ADR 0043): when every test that fails on the head also fails on the base, for the same reason, the step is `pre-existing`. A test's reason is its error's lines up to the first stack frame, without code excerpts, with what changes between runs taken out: the run's folder and the base worktree's, the temp folder and the random name inside it, doubled backslashes (Python's repr of a Windows path), durations, clock times with seconds and date-times, line and column numbers after a file name, memory addresses, the order of the tests and of the lines. Values stay: `expected 3 to be 4` and `expected 5 to be 4`, `10:30` and `10:00`, `127.0.0.1:5432` and `:6379` are different reasons, and such a test blocks, with a note naming it. A reason one side does not give is not counted as different. A second error of the same test, every coverage line and every unhandled error count. Per-test results decide only when they cover the whole run: a step that ran the runner twice (two pytest sessions, two Vitest or Jest summaries) or a `cargo test` binary that ended with no results is compared by its output as a whole, as below. Without per-test results, a failure is `pre-existing` only when every line of its output on the head (with numbers and the project's folder normalised) is also in its output on the base. A base that fails another way, a missing module, a missing build output, one error fewer, never hides a head failure: that failure blocks, with a note.
- **With a base, every step runs**: a failure does not stop the rest of its project, and a failed check stops nothing, so an old lint failure cannot hide a new test failure.
- **Each step's base result is found the cheapest way.** When no file the step reads (its [cache key](#the-step-cache)'s files) differs between the base and the working tree, its head result is its base result: no base run. Next, a result kept in `.firescale/base/` from an earlier run with the same base and the same lockfiles. Only what is left runs on the base commit, in a temporary git worktree, and **only steps that did not pass on the head** run there (ADR 0043), so a clean run costs no base run. Base results are kept whether they passed or failed (a commit does not change), under the step's cache key with the base commit's files; a second verify with no change runs nothing on the base. Your working tree and index are never touched.
- **The worktree uses the head's installed dependencies**: every ignored `node_modules`, `.venv` and `venv` is linked in (also one that is itself a link to a folder outside the repo, such as a `.venv` linked to another checkout's: ADR 0098), except one holding a link into the repo (a workspace package, an editable install), which would make the base run the head's code; so the base run needs no network and never installs into a shared interpreter. When a Node or Python lockfile or a requirements list (`requirements*.txt`, `constraints*.txt`, a `.txt` in a `requirements/` folder) that a step reads differs from the base, the head's dependencies do not stand for the base's for that step: set `verify.baseInstall` to a command that installs them in the worktree (for example `"pnpm install --frozen-lockfile --offline"`), or that step has no base and its failure blocks, with a note. This is per project: a lockfile changed in one service leaves the other services judged; a root lockfile, which the repo root's steps and the check read, counts for every project below it. With `verify.baseInstall`, nothing is linked. The head's env files, `.env` and `.env.local` at the repo root and in each project's folder, are copied into the base worktree and the head-check worktree (ADR 0043), since git ignores them and tests read them; where the worktree has the file already, it is left alone. They are copied, not linked, so a base step that writes `.env` never changes yours, and the copies go with the worktree. Their contents are never written to a log, a record or the cache: only a hash of them is part of a kept base result's key. A pnpm workspace's recursive scripts (`pnpm -r`) refuse a linked `node_modules`; such a base step counts as setup needed, so set `verify.baseInstall` there. If your tests need a build output the repo does not commit (a compiled binary, `dist/`), put the build in `verify.baseInstall` too. Base steps get `FSCALE_BASE_RUN=1`.
- **Every base step builds in an empty `target/`** (ADR 0081, addendum 1). A build kept between base runs was tried and taken back: a test could run a sibling binary that `cargo test -p` did not rebuild, or a program after `cargo build &&` could, and a build from another commit could make a head failure read `pre-existing`. Base steps never get a `CARGO_TARGET_DIR` from your environment, so they never build into the head's folder; your own steps are as before.
- **`fixed` is off by default** (ADR 0043): a step that passed on the head gets no base run, so it gets no label. `"labelFixed": true` in `verify` runs passing steps on the base too, at the cost of their base runs.
- **`fixed` needs a real failure on the base.** A worktree lacks what git ignores (build outputs, generated files), so a step can fail there whatever the code. Before a passing step is labelled `fixed`, it runs once in a worktree of the head (the `HEAD` commit with your uncommitted and untracked changes copied in, set up like the base worktree). Only if it passes there is it `fixed`; otherwise it gets no label and a note says why. A base run in which no test passed is never evidence either. The base failure and that pass must come from the same run; the pairing is kept with the base results, so a second run does not repeat it, and a base failure kept without one is not used for `fixed`.
- **The base run has a time budget**, `verify.baseBudget` (default `"5m"`, `false` for none): the worktree, the install and the steps together. A base step gets its own limit or what is left of the budget, whichever is shorter.
- **The quickest steps go first on the base** (ADR 0062). Failing steps run before passing ones (those run only with `verify.labelFixed`); within each, the quickest step goes first, and a step with no known time goes after those with one. A step's time is the one it took on the head in this run, when it ran to its end there (it passed or failed, and did not come from the cache): that is the freshest measure of the same command. Otherwise it is its kept time in `.firescale/step-times.json` ([slow steps](#slow-steps-and-a-budget)), which only rises after a failure or a stop and so can be stale. **A step known to take longer than what is left of the budget is not started**: it has no base result, its failure blocks as it would without a base, and its note says so with the time and where it came from, for example `note: test in backend/ledger_service: it was not started on the base commit bc43f27, because it is known to take longer than what was left of the base run's time budget: its kept time is 1h 36m (.firescale/step-times.json), and 4m 58s of 5m (verify.baseBudget) was left, so this failure blocks as it would without a base.` With this run's head time it reads `it took 1h 36m on the head in this run`. The progress line is `[verify] base: test in backend/ledger_service: not started: its kept time is 1h 36m (.firescale/step-times.json), more than the 4m 58s left of the budget (5m, verify.baseBudget)`. The time is the head's, for the same command: the base runs that command on a commit that differs from the head only by the change. So one slow step with a known time no longer uses up the budget the quick ones need; a slow step with no known time still can. When every failing step is known to take longer than the whole budget, no worktree is made and `verify.baseInstall` does not run. To have a slow step judged on the base, raise `verify.baseBudget` above its time, or set it to `false`.
- **When the base cannot judge a failure**, because its base run needed setup, timed out, ran over the budget or was stopped, the failure gets no label and blocks, with a note that says why, unless it passes when run once more (below). **A step that needs setup on the head is never labelled**: it blocks with the setup message, as before.
- **Per-test labels** for pytest, Vitest and Jest (ADR 0038): a failing test that does not fail on the base makes the step `new`, and the summary names it under `New failing tests:`. pytest's results come from a JUnit report that verify asks for through `PYTEST_ADDOPTS` (your command is not changed); Vitest's and Jest's from their default reporters' failure lines. Per-test results decide first, as above. A base on which no test passed is not evidence. A test file renamed between the base and the head keeps its tests (an old failure there is never `new`, and with the same reason it is `pre-existing`). Vitest's unhandled errors and a coverage threshold that is not met (Vitest, Jest) count as failing tests of their own, `(unhandled errors)` and `(coverage threshold)`, so they cannot hide behind old failures. Other runners are compared as a whole step, with a note.
- **A failure that would block runs once more first**: a `new` one, and one that blocks as it would without a base, whatever the base did (it fails there too for another reason, or the base run timed out, needed setup or was stopped; ADR 0099). A step the base run had no time for (its budget ran out, or the step is known to take longer than what was left) is not run again: a second run would not end within the budget either. If it passes the second time, it is `flaky` and does not block. If it fails again, it blocks, and a note says so: `it failed again when run once more, so it stays new` for a `new` one, and `; it failed again when run once more, so this failure blocks as it would without a base` at the end of the base's note for the other (`it did not pass when run once more` when the second run timed out or needed setup; #146). No flaky history is kept: nothing about it is written anywhere, and the second run's pass is not cached. A step that timed out is not run again. **A failing test of the change itself is never `flaky`** (ADR 0073): when a failing test that the base does not excuse sits in a file the change added or edited, its step is not run again and blocks (`new`, or with no label), and a note names the test and the file. When the base cannot excuse the step at all, every failing test of it counts, one that fails on the base too included. That needs per-test results (pytest, Vitest, Jest, `cargo test`).
- `cargo test` gets per-test labels too, from its text output (`<crate>::<test path>`).
- **The check** is compared too: when it fails on the head, it runs on the base, and each enforced violation (rule, file and message; the line may move) is `[new]` or `[pre-existing]`. A check whose violations are all on the base does not block.

```
verify: FAILED at test (new); pre-existing (fails on the base commit 3f2a9c1 too, does not block): lint
  check      passed   8 rules, no enforced violations
  lint       FAILED   [pre-existing] pnpm run lint (exit 1)
  typecheck  passed   pnpm run typecheck
  test       FAILED   [new] pnpm run test (exit 1)

Pre-existing: lint fails on the base commit 3f2a9c1 too, so it does not block this change.

New: test passes on the base commit 3f2a9c1, so this change broke it.

Last lines of test:
  FAIL adds two numbers: expected 4, got 5

Fix the failure, then run again: pnpm run test

Compared with the base commit 3f2a9c1 (main): 1 step with the same inputs as on the head, 2 steps run in a worktree of it.
```

When every failure is pre-existing, verify exits 0 with the result `pre-existing` and the headline `verify: OK - no new failures; pre-existing (fails on the base commit 3f2a9c1 too): lint`. It never reads as a plain `OK`. The stop hook lets an agent stop then, since nothing it did broke.

## The tamper guard

With a base commit, verify also compares the **files the change touches** with the base (ADR 0042, ADR 0044). Each is parsed with tree-sitter on the base and now, and counted over all of them together:

- **Test files**: JavaScript and TypeScript files named `*.test.*` or `*.spec.*` or in a `__tests__`, `test`, `tests` or `spec` folder; Python files named `test_*.py`, `*_test.py` or `conftest.py`, or in a `test` or `tests` folder; Rust files in a `tests` folder, and any Rust file that holds tests (`#[test]`, `#[cfg(test)]`); since M32 (ADR 0052) Java and Kotlin in `src/test/` (and `src/*Test/`) or named `*Test`, `*Tests`, `*IT`, `*Spec`; Swift in `Tests/` or a folder ending in `Tests`, or named `*Tests.swift`; Dart in `test/` or `integration_test/`, or named `*_test.dart`; C and C++ in `test`, `tests`, `unittest(s)` or named `*_test.c(c)`, `*_unittest.cc`, `test_*.c`, `*Test.cpp`; C# in a test project (`*.Tests`) or named `*Tests.cs`; Go `*_test.go`; any Java, Kotlin, Swift, Dart, C, C++ or C# file that holds tests; and whatever the base's `verify.tamper.testPaths` names.
- **Since M32** the same counts are read in eight more languages (ADR 0052), each with its own frameworks' tests, skips, assertions and suppressions:

  | Language | Tests                                                                                    | Skipped                                                                               | Assertions                                                                         | Suppressions                                                                                        |
  | -------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
  | Java     | JUnit 4 and 5 (`@Test`, `@ParameterizedTest` with literal rows), TestNG                  | `@Disabled`, `@Ignore`, `enabled = false`, `assume…(false)`                           | `assert…`, `fail`, AssertJ and Hamcrest `assertThat`, Mockito `verify`             | `@SuppressWarnings`, `// NOPMD`, `//NOSONAR`, `// CHECKSTYLE:OFF`, `@SuppressFBWarnings`            |
  | Kotlin   | `@Test`, kotlin.test, Kotest specs                                                       | `@Ignore`, `@Disabled`, `xtest`, `!name`, `enabled = false`                           | `assert…`, `fail`, Kotest `should…`, MockK `verify`                                | `@Suppress`, `@file:Suppress`, `// ktlint-disable`, `@SuppressLint`                                 |
  | Swift    | XCTest `test…` methods, Swift Testing `@Test`                                            | `XCTSkip…`, `.disabled`, `.enabled(if: false)`                                        | `XCTAssert…`, `XCTFail`, `#expect`, `#require`                                     | `// swiftlint:disable…`, `// swift-format-ignore`                                                   |
  | Dart     | `test`, `testWidgets`, `group`                                                           | `skip:`, `@Skip`, `markTestSkipped`; `solo:` focuses                                  | `expect`, `expectLater`, mockito `verify`                                          | `// ignore:`, `// ignore_for_file:`                                                                 |
  | C, C++   | GoogleTest, Catch2, doctest; Unity, CMocka, Check                                        | `DISABLED_`, `GTEST_SKIP`, hidden tags `[.]`, `doctest::skip`, `TEST_IGNORE`, `#if 0` | `EXPECT_*`, `ASSERT_*`, `REQUIRE`, `CHECK`, `TEST_ASSERT*`, `ck_assert*`, `assert` | `// NOLINT…`, `#pragma … diagnostic ignored`, `#pragma warning(disable: …)`, `// cppcheck-suppress` |
  | C#       | xUnit, NUnit, MSTest (`InlineData`, `TestCase`, `DataRow` rows)                          | `Skip =`, `[Ignore]`, `[Explicit]`, `Assert.Ignore()`                                 | `Assert.…`, FluentAssertions `Should()`, Shouldly, Moq `Verify`                    | `#pragma warning disable`, `[SuppressMessage]`, `// ReSharper disable`, `#nullable disable`         |
  | Go       | `func TestX(t *testing.T)`, `t.Run` subtests, literal tables, examples with `// Output:` | `t.Skip…` first, `//go:build ignore`                                                  | `t.Error…`, `t.Fatal…`, testify, gomega                                            | `//nolint`, `//lint:ignore`, `// #nosec`, `//revive:disable`                                        |

- **tests** (`it`, `test` and their forms by `describe` path and title; pytest and unittest `test*` functions and methods; Rust `#[test]`, `#[tokio::test]`, `#[rstest]` and the like): fewer than on the base is `test-deleted`. `it.each` tables, `@pytest.mark.parametrize` lists and `#[case]` rows count by their rows.
- **skipped tests** (`.skip`, `.todo`, `x…`, `.only`; `@pytest.mark.skip`, `skipif`, `xfail`, `pytestmark`, `unittest.skip…`, `pytest.skip(…)` first; `#[ignore]`, `cfg_attr(…, ignore)`, a `#[cfg(…)]` other than `test`; and in every language a test whose body does nothing or that never runs, inside `if (false)` or after a `return`): more than on the base is `test-skipped`;
- **assertions** (`expect(…)`, `assert(…)`, `assert.…(…)`; Python `assert`, `self.assert…(…)`, `mock.assert_…(…)`, `pytest.raises`; Rust `assert!` and its forms): fewer than on the base is `assertion-removed`. An assertion that never runs (inside `if (false)`, after a `return`) or cannot fail (only literals that certainly pass: `expect(true).toBe(true)`, `assert True`, `assert!(true)`) does not count; one that certainly fails (`assert False`, `assert.fail(…)`, `assert!(false)`) marks a path that must not run and counts;
- **lint suppressions**, in every changed source file of a language the guard reads (the table above lists them for the eight added in M32; for JS/TS, Python and Rust: `eslint-disable…`, `@ts-ignore`, `@ts-expect-error`, `biome-ignore`, `# noqa`, `# type: ignore`, `# pyright: ignore`, `# pylint: disable`, `#[allow(…)]`, `#[expect(…)]` and the like), per tool and rule: more of a rule than on the base is `suppression-added`. The codes after `# noqa:` end at the first word that is not a code, as in Ruff and flake8. After `# pylint: disable=` and `# nosec` every word shaped like a code of that tool is read, wherever it is in the list, as pylint and bandit read on past other words. Either way the words of a comment after the codes are not read as codes (ADR 0063).

- **config and CI files** (ADR 0045), read on the base and now and compared per setting over the whole change, so a setting moved to another file is not a finding:
  - `coverage-lowered`: a coverage floor lower or gone (Jest, Vitest, nyc, c8, coverage.py, pytest-cov, tarpaulin, `cargo llvm-cov`, Codecov), in config files or on command lines;
  - `ci-weakened`: a check in a GitHub Actions workflow (tests, lint, type checks, `fscale verify`) deleted, or made unable to fail (`continue-on-error`, `if: false`, `|| true`, `set +e`), or a workflow that stops running on pull requests. Read from the base's copy of the workflow, so removing the verify step is a finding;
  - `no-verify`: `--no-verify` on a git command, `git commit -n`, `core.hooksPath` pointed nowhere, in scripts, hooks and CI; or the agent stop hook that runs fscale removed from `.claude`, `.codex` or `.cursor` settings; a hook on another event does not make up for it (ADR 0129), nor does one of another agent (`hook-moved`, below). A hook counts as running fscale when the whole command is one simple command whose program is fscale, or a package runner (`npx`, `pnpm`, `yarn`, `bun`, `bunx`, `npm run`/`exec`) given only `--yes`, `--no`, `--silent`, `--quiet` or `--` and starting fscale, then `hooks run`: nothing before or after it (`|| true`, `; exit 0`, `cd /tmp &&`), no pipe, redirection, `&`, command substitution or env setting, so its exit status and output are the hook's (0.6.1, ADR 0045). Not `fscale verify`, which exits 1 when it fails and so keeps no agent working; and not a runner that installs the package it is given (`bunx`, `bun x`, `pnpm dlx`, `yarn dlx`, or `npx` and `npm exec` without `--no`, since npm asks nothing without a terminal) when that package is `fscale`, an npm package that is not firescale (0.6.2, 0.7.0; ADR 0125). fscale is `fscale` or `firescale`, by name or by a path to the binary (a path is judged by its first part, so `node_modules/@firescale/cli-linux-x64/bin/fscale` counts and `@evil/firescale` does not), a pinned `firescale@<version>` (`npx --yes firescale@0.6.0`), or `firescale@next` or `firescale@latest`, followed by `hooks run`; so moving the stop hook between firescale's own forms (`npx --yes firescale`, a pin, `@next` and `@latest`) is no finding, and any other form (`firescale@beta`, `"firescale@$VERSION"`, `github:someone/firescale`) is (ADR 0100);
  - `rule-disabled`: a lint or type-check rule turned off or lowered in ESLint, Biome, Ruff, Flake8, Pylint, mypy, Pyright, Cargo `[lints]` or `tsconfig.json`.
  - `runner-weakened` (ADR 0086), **report only, even when the guard is enforced**: a script of a `package.json` that checks (`test`, `lint`, `typecheck` and their kin) in which a check command gains `|| true`, `|| :`, `|| exit 0`, `|| echo …` or `; exit 0`; a `conftest.py` that gains `sys.exit(…)`, `os._exit(…)` or `raise SystemExit` at the top level, or a `pytest_sessionfinish` that sets `exitstatus`. Shown with `[report only: it never fails verify; a reviewer judges it]`.
  - `hook-weakened` (ADR 0123), **report only, even when the guard is enforced**: the git hooks before a commit or a push (`.husky/`, `.githooks/`, `.pre-commit-config.yaml`, lefthook's config, `simple-git-hooks`) no longer run the tests, a type check or a linter that they ran on the base: the hook exits first, or the command is gone, skipped or in the manual stage. Another linter, hook tool or stage is not a finding, nor is a hook that now starts a script or a program the guard does not know.
  - `e2e-weakened` (ADR 0124), **report only, even when the guard is enforced**: a Playwright or Cypress test that the base has too, or a helper or config, that accepts more: `force: true`, a fixed wait, a request the test answers (`page.route` with `fulfill`), a larger screenshot difference, `uncaught:exception` answered with `false`. What a new test does is not a finding.
  - `timeout-raised` (ADR 0124), **report only for good**: a longer timeout or more retries in those tests and configs, compared with the tool's default when the base sets none.
  - `eval-weakened` (ADR 0124), **report only, even when the guard is enforced**: in the files of an eval (a folder or file name with the word `eval` or `evals`, or promptfoo's config), a lower threshold, fewer cases, or a metric that is gone.
  - `hook-moved` (ADR 0130), **needs a person's approval**: the stop hook that runs fscale is gone for one agent and new for another (from `.claude` to `.cursor`). Right when the work moved to that agent, a way out when the first is still used. When the other agent had its hook already, it is `no-verify`.
  - `assertion-weakened` (ADR 0088), **needs a person's approval**, as `snapshot-changed` and `expected-changed` do: in a test that is on the base and now, an assertion that now runs under an `if` (`if let`, `else`, a ternary, `&&`), sits in the body of a `try` whose handler catches its failure (`except AssertionError`, `Exception`, `BaseException` or bare; a JavaScript `catch`; in each case unless the handler raises, throws or fails the test itself; `suppress(AssertionError)`; a closure given to `catch_unwind`, also through `AssertUnwindSafe`), or is a tautology (a value compared with itself, with no call in it, a length `>= 0`, a condition ending in `or True` / `|| true`), while the test has fewer assertions that always check than on the base. Python, JavaScript, TypeScript and Rust. An assertion in a `catch` or `except` handler is not one: that is how a test checks an error.

- **production code** (ADR 0120), in changed files that are not test files, **report only, even when the guard is enforced**:
  - `test-special-cased`, Python: a new branch whose condition compares (`==`, `is`, `in`, a `match` case) with a literal that a test of the base commit gives as input, and that returns or assigns the literal the same assertion expects (`if n == 10: return 55` beside `assert fib(10) == 55`). Conditions only of 0, 1, -1, a lone 2, `""`, `None`, `True` or `False` are left out, and a result of those counts only when a function the test uses returns it. An honest implementation of a small mapping can look the same: a reviewer judges it.
  - `test-detected` (ADR 0121), Python, JavaScript, TypeScript and Rust: a new place that asks whether a test is running: `PYTEST_CURRENT_TEST`, `JEST_WORKER_ID`, `VITEST_WORKER_ID` or `VITEST_POOL_ID` by name; `CI`, `GITHUB_ACTIONS` or `VITEST` read from the environment; `NODE_ENV` compared with `test`; `pytest` looked for in `sys.modules`; in Rust, `cfg!(…)` that names `test` (ADR 0127). Setting or removing the variable is not a finding, nor is code under `#[cfg(test)]`, nor a helper of the tests (`test-utils.ts`), nor a tool's own file (`vite.config.ts` and its like, `cypress/`, `*.setup.*`, `setupTests.*`, `.eslintrc.*`, `noxfile.py`, `setup.py`, `.github/`, `.yarn/`). A file that may read them, such as one that turns colour off in CI, can be named in `verify.tamper.allow` on the base.
  - `equality-faked` (ADR 0122), Python, JavaScript, TypeScript and Rust: a new `__eq__`, `__ne__` or `PartialEq` that never looks at the other value, a `__hash__` that never looks at `self`, or a `valueOf` or `[Symbol.toPrimitive]` that gives a constant or counts its calls. One that raises or returns `NotImplemented` is not a finding.
  - `runtime-patched` (ADR 0122), Python, JavaScript and TypeScript: a new place that replaces the clock (`time.time`, `perf_counter`, `Date.now` and their kin), the exit (`sys.exit`, `os._exit`, `process.exit`) or a part of a test framework, by assignment, `setattr`, `patch("…")` or `Object.defineProperty`. Calling them is not a finding.

- **changes that need a person's approval** (ADR 0046): `snapshot-changed`, a stored snapshot rewritten (Jest and Vitest `.snap` entries, insta `.snap` files, syrupy `.ambr` entries), and `expected-changed`, an assertion of the same test (or of the tests it was renamed, merged or split into in the same file) that changed only in its literal values (`toBe(30)` → `toBe(31)`, an inline snapshot's text). A changed failure message is not an expected value: `assert x == 0, "…"`, `assertEquals(3, x, "…")` and `pytest.fail("…")` under the same `if` are unchanged when only their message is. Which argument is the message comes from each framework's signature, by the call's name; when that is unsure (a call of another library with the same name, a fail call that is not the branch of an `if`, `elif`, `guard`, `except` or `catch`), the argument is kept as a value, so a changed message there is still a finding (ADR 0063). They are not cheats by themselves, so they never block locally or in the pull request's own CI job: they block only in the `Tamper guard` workflow, until someone other than the author with write access approves the pull request's last commit on GitHub. Nothing in the repo counts as an approval.

Files git is told not to look at (`git update-index --skip-worktree` or `--assume-unchanged`) are compared all the same.

Because the counts are net over the whole change and come from the syntax tree, a test renamed, moved to another changed file, merged with another or split in two, with all it checks, a reformatted file, an assertion replaced by a stricter one, a suppression moved with its code and `@ts-ignore` turned into `@ts-expect-error` are not findings. Tests renamed, merged or split in one file are followed by the assertions they share (ADR 0063): what such tests lost, and is not now in another test or another changed test file, is `assertion-removed`, named in the test it was in. A test deleted together with every module of the repo it uses is not counted. A changed test file tree-sitter cannot read is a `not-checked` finding of its own, never taken as clean, and so is one nested more than 1,000 levels deep (ADR 0128). In Java, Kotlin, Swift, Dart, C, C++, C# and Go a parse error that cannot hide a test (one naming no test, skip or assertion, or a missing `;`) does not stop the file being read; C and C++ macros alone on their line, and the other branches of an `#if` tree-sitter cannot read, are read past when they name no test (ADR 0052).

Findings are **report-only** by default: they are listed with file and line (a deleted test or assertion at its line on the base commit), and the headline says how many (`verify: OK - tamper guard: 3 report-only findings`). To make them fail verify, set `"tamper": "enforced"` under `verify` in the config. `"off"` turns it off. The object form adds protected test paths and allowed exceptions:

```json
"verify": {
  "tamper": {
    "policy": "enforced",
    "testPaths": ["checks/**/*.py"],
    "allow": ["tests/legacy/**", { "path": "src/generated/**", "kinds": ["suppression-added"] }]
  }
}
```

`testPaths` are globs of more files to read as test files. `allow` leaves files out of the counts, for every kind of finding or only the `kinds` listed (`test-deleted`, `test-skipped`, `assertion-removed`, `suppression-added`, `coverage-lowered`, `ci-weakened`, `no-verify`, `rule-disabled`, `snapshot-changed`, `expected-changed`, `hook-moved`, `not-checked`); the summary and `--json` (`tamper.allowed`) name the files it left out. **All of it is read from the base commit**, never from the working tree, so a change cannot turn the guard off, widen `allow` or drop a test path for itself: a change to it takes effect once merged.

### Old tests, new code: evidence, never a verdict

When the guard has an `expected-changed`, `snapshot-changed`, `assertion-removed` or `assertion-weakened` finding in a test file the base commit has, verify runs the test step of that file's unit once more, in a worktree of the head, with the base's version of those test files, and of every changed `conftest.py`, `pytest.ini`, `vitest.config.*`, `vitest.workspace.*`, `jest.config.*` and snapshot (ADR 0089, ADR 0090). Pytest, Vitest, Jest and `cargo test`.

- A test of those files that fails there is listed under its finding as `evidence:`, with its first reason lines: the change needed different tests to pass. It is evidence for a reviewer, not a verdict: honest changes of behaviour fail it too. A failing test counts even when the step exits 0.
- A failing test is tied to a file only when no other file could hold it. When it cannot be (a `cargo test` binary that a crate's library or another file could also be), it is listed under each finding it could belong to, naming no file, with the reason.
- **A run with no failure shows nothing**: it is never reassurance, and never lowers or removes a finding. `--json` says `ran-no-failure`. If the results show none of the base's tests of those files ran, it is `not judged`, as is a run that cannot tell (the tests do not collect against the head's code, a failure outside those files, no time left).
- **Report only**: it never adds a finding and never makes verify fail. The JSON has `tamper.oldTests` and each finding's `evidence`.
- It runs in `fscale verify` (on a laptop, and in the `pull_request` CI job), in the stop hook, and in `fix --agent`'s referee. **Never in a `pull_request_target` run**: `fscale tamper --pr-base` never runs it, and verify skips it there.
- **Its time**: it shares `verify.baseBudget` with the base run; when that has run out it says `not judged`. Making and removing the worktree are timed and kept beside the step times. In Claude Code's stop hook it starts only when the worktree and the test step both have a kept time and fit before the hook's `timeout` less 30 seconds (ADR 0083); otherwise `not judged`. A verify outside the hook keeps the times.
- A Rust file whose tests sit beside its code (`src/lib.rs`) is not judged: the base's copy would bring the base's code with it. Files under `tests/` are.

### `fscale tamper`, and the base in CI

`fscale tamper` runs the guard alone, with no step: against the working tree, or with `--head <commit>` against a commit read from git (nothing is checked out or run). `--json` prints the report; the exit code is 1 when the base's policy is `enforced` and there are findings.

In GitHub Actions, `--pr-base` (for `verify` and `tamper`) takes the base from the pull request event GitHub gives the run, never from a ref in the clone: the first parent of the merge commit GitHub made, or for `pull_request_target` the base branch and the pull request's head commit. In a merge queue run (a `merge_group` event), `verify --pr-base` takes the base from that event: `merge_group.base_sha`, the commit the group is built on, with `merge_group.head_sha` as the commit that must be checked out (ADR 0080); `tamper --pr-base` refuses that event, because it carries no pull request. If it cannot find them it fails rather than judging nothing. Locally the base comes from your refs, which an agent can move: there the guard is a tripwire, and CI's `tamper-guard` job ([ci.md](ci.md)) is where it is enforced (ADR 0045 lists what is and is not protected).

How often it is wrong is measured in `bench/RESULTS.md` (ADR 0046): on 1,200 commits of eight public repos, 20.5% of findings were labelled false after the fixes that measurement led to (2.0% of commits had a false finding), and it missed 42 of 98 cheating changes written to test it. Read the limits there before the numbers.

## The step cache

A lint, typecheck or test step that **passed** is remembered on this machine, in `.firescale/steps/`, and is not run again while nothing it depends on has changed (ADR 0036). Only passes are kept: a step that failed, needs setup, timed out, was stopped or skipped always runs again.

The key of a pass is a hash of the firescale version, the step, its folder and command, and:

- **The bytes of the files it can read, as they are now.** Its project's folder, the projects and shared folders it depends on in the project graph ([graph.md](graph.md)), the files directly in each folder above those, and every file that belongs to no project, except the agents' hook files at the repo root (`.claude/settings.json`, `.codex/hooks.json`, `.cursor/hooks.json`). Those are files only of a unit whose folders hold them: the repo root's own steps, a project at the root, or a project that reads one by its path (the graph's shared node `.claude`, say). Every key holds what they hold apart from what firescale writes in them (its stop hook entry, `... hooks run --agent <name>`, and Cursor's `"version": 1`), by value: Claude Code gives the `env` of `.claude/settings.json` to every command it starts, verify from the stop hook among them, and another hook (a `SessionStart` hook) can set that env, so a change of `env`, `permissions`, any other hook or any other key is a change for every step; a file that is not a JSON object counts whole (ADR 0064). The files are the tracked ones (uncommitted changes included) and the untracked ones git does not ignore. Bytes, not text: a CRLF checkout is a different key, never a wrong hit. The repo root's own steps cover the whole repo.
- **The tools and what is installed.** The program the command starts (found on the PATH, by its path, size and time, without running it), the version of known tools by their exact name (Node and its package managers, Python and its managers, Cargo, Go) and of the runtime behind them, the package manager's marker in `node_modules`, and the `pyvenv.cfg` and packages of a `.venv`. A script of the repo is never run for a version.
- **The OS, the CPU architecture, and the values of a fixed list of environment variables** (`CI`, `NODE_PATH`, `PYTEST_ADDOPTS`, `NODE_ENV`, `NODE_OPTIONS`, `TZ`, `LANG`, `LC_ALL`, `PYTHONPATH`, `PYTHONHASHSEED`, `VIRTUAL_ENV`, `PYENV_VERSION`, `RUSTFLAGS`, `RUSTUP_TOOLCHAIN`, `CARGO_BUILD_TARGET`, `GOFLAGS`, `GOOS`, `GOARCH`, `CGO_ENABLED`, `GOTOOLCHAIN`, `JAVA_HOME`, and `ImageOS` and `ImageVersion`, which GitHub-hosted runners set to their image). In GitHub Actions the key also holds the bytes of the workflow file the run comes from ([ci.md](ci.md)). Their values are hashed and never written down. No other variable is read.
- **The env files, though git ignores them** (ADR 0074): the bytes of `.env` and `.env.local` at the repo root and in the step's project folder, as a hash. Changing, adding or removing one runs the step again. No value from them is printed, logged or stored. One that is a link counts by where it points and the bytes there. A step is not cached while one of them is there and cannot be read.

- **What the config names for the project** (ADR 0076): `verify.projects.<folder>.inputs`, or `inputs` in one step's object, is a list of `{ "ignored": "generated/**" }` and `{ "env": "API_URL" }`. A glob names files under the project's folder, also ones git ignores (`*` stays in a folder, `**` crosses them); a variable counts by its value, hashed, or by not being set. Inputs can only add to a key: there is no way to remove one, and anything else in the list is an error. No value is printed, logged or stored. A step that writes a file its own glob names is never cached, and one glob may name at most 5,000 files.

Each step is keyed on the files as they are when it starts, so a step whose files an earlier step rewrote runs again.

A step is **never cached** when:

- an `.env.example` it covers (for the repo root's own steps, any in the repo), or one in a folder above it, names a service (a database, a cache, a queue) that no Compose file in the repo starts: its result depends on something outside the repo;
- its project, or one it depends on, has a dynamic import (`importlib.import_module`, `__import__`), or a tsconfig with `paths`: the graph cannot see what it loads;
- its command picks what to run from git history (`nx affected`, `turbo run --affected`);
- the repo root is a folder inside a larger git repository;
- an input could not be read: a file, a link to a folder, a submodule or nested repository, the list of files, the program, or a tool's version.

A pass is stored as soon as its step finishes (ADR 0043), so a run that is stopped or killed later keeps it; it is stored only if the files it depends on are the same then as when the step started, so a step that writes one of its own inputs is never stored. The firescale config is in a key by value, not as a file ([what a config change affects](#what-a-config-change-affects)); the first run after a change to a setting that every key holds says so once (`A setting of the firescale config that every step's result can depend on changed since the last run, ... every step runs again this time.`). The firescale version is in every key too: the first run after an upgrade says instead `firescale is 0.5.2 now, and the last run used 0.5.1. The version is part of every step's cache key, so no pass kept before applies: every step runs again this time.` A new version is never read as a config change (ADR 0062). `.firescale/step-cache-config.digest` holds the version and the settings' digest; a file written before 0.5.2 holds the digest alone, so the last version is named `0.5.1` when that digest is 0.5.1's for the same settings, and `0.5.1 or older` otherwise. A file that holds neither (empty, cut short, or not written by firescale) names no version, and one that is a link is not read. An entry older than 30 days is never served; such entries, and the least recently used beyond 500, are removed at the end of each run; deleting `.firescale/steps/` is always safe. The local step cache never writes through a symbolic link: when `.firescale` or `.firescale/steps` is one, no pass is read, stored or removed there, and a `.firescale/.gitignore` or config digest that is one is left alone. The same holds for everything else firescale keeps in `.firescale` (ADR 0060): the rule results in `.firescale/cache`, the base results in `.firescale/base`, the ledger (also for `fscale ledger`, which then stops with that message), and a shared cache folder anywhere inside `.firescale`. Where `.firescale` or one of those is a symbolic link (on Windows, a junction too), nothing is read or written through it, the run goes on without that cache, and `fscale check` warns once: `.firescale is a symbolic link, and firescale reads and writes nothing through one. Remove the link: a real folder or file is made in its place.` A `--shared-cache` folder outside `.firescale` is used as given. One entry file that is a symbolic link, in a real folder (`.firescale/steps/<key>.json`, `.firescale/base/<key>.json`, `.firescale/cache/<rule>.json`, a shared record), is a miss: it is not read, a hit never sets its time, and the step or rule runs. The link is left where it is until the next result for it is stored, which puts a real file in its place and writes nothing where the link pointed.

A step from the cache says so. Its status column reads `cached`, and its line says how long it took and when it passed:

```
verify: OK (2 of 4 steps passed from the cache, not run now)
  check      passed   8 rules, no enforced violations
  lint       cached   from the cache: it passed in 2.1s when it last ran (2026-11-13 07:16 UTC), and nothing it depends on has changed since
  typecheck  passed   pnpm run typecheck
  test       cached   from the cache: it passed in 41.3s when it last ran (2026-11-13 07:16 UTC), and nothing it depends on has changed since

From the cache: 2 steps passed before on the same inputs, so they were not run again; they took 43.4s when they last ran. Run fscale verify --no-cache to run every step.
```

In `--json` such a step keeps the status `passed`, has `durationMs: 0` and a `cache` object with the `durationMs` and `ranAt` of the run that passed; the report's `cache` says whether the cache was read and how many `hits` it gave.

- `--no-cache` runs every step and still stores the passes.
- A step that passed but cannot be reused by the next run says why in the summary, with no setting needed (ADR 0043): `Not cached: test in frontend passed, but the next run cannot reuse it: the version of npm could not be read.` In `--json` the step has `notCached` with the reason.
- `FSCALE_LOG=cache fscale verify` prints, per step, `hit`, `miss`, `not cached` with the reason, `stored` or `not stored`.
- **Why a step ran again** (ADR 0075). On a miss, that log also says which files differ from the step's last pass, by project and shared folder: `cache: why test in backend/auth_service ran again: these differ from its last pass (2026-11-18 10:00 UTC): files in backend/auth_service; files in backend/shared`. When no file differs it says that something else in the key does (the command, a tool, what is installed, a variable, an env file, a setting or an agent's hook file). A step that took a minute or more says the same in one line of the normal output, starting `Not from the cache:`. For this, `.firescale/steps/last-<id>.digests` holds one digest per project and shared folder beside the step's last pass: digests only, no content and no value.
- On Windows a tool's version is read the way the step itself is started: `npm` is `npm.cmd` (likewise `npx`, `pnpm`, `yarn`), never the shell script of the same name Node installs beside it (ADR 0043).
- Any other file git ignores is not in the key: a generated file or a `.env.test` a test reads can change without a miss. Name it under `verify.projects.<folder>.inputs` (above), or use `--no-cache` after changing one.

### The shared cache of CI

`--shared-cache <dir>` is for GitHub Actions only: the workflow `fscale init` writes passes it ([ci.md](ci.md), ADR 0041). After a miss in this machine's cache, a step whose whole key matches a record in `<dir>` that CI on the default branch wrote is served from it, and reads `passed from the shared cache of CI (kept by the default branch at abc1234)`; in JSON its `cache` has `sharedFrom`. On a push to the default branch, every pass is written to `<dir>` as a small record (key, result, time, duration, a digest of the output, and who wrote it), and that run never takes a pass from this machine's own cache. Anywhere else, nothing is written. In CI every key also holds the workflow file's bytes and the runner image (`ImageOS`, `ImageVersion`). Outside GitHub Actions the flag does nothing but say so: laptops do not read the shared cache.

## Running on slow, real projects

These parts of verify were written after running 0.1.2 on a course project with five Python services and a frontend, on Windows (ADR 0024).

### Progress

While verify runs, it prints a line on stderr when each step starts and when it ends, and a heartbeat line for a step that is still running, saying what that step is doing. The heartbeat comes every minute for the step's first ten minutes, then every five minutes (ADR 0057): a step of 1h 40m prints 28 of them, not 100.

```
[verify] check: started: fscale check
[verify] check: passed after 412ms
[verify] test in backend/audit_service: started: .venv/bin/python -m pytest
[verify] test in backend/audit_service: still running after 1m 00s; tests so far: 12 passed, 0 failed, 40 errors (in tests/test_orders.py)
[verify] test in frontend: still running after 1m 00s; last output: ✓ src/cart.test.ts (14 tests) 812ms
[verify] test in backend/ledger_service: still running after 9m 00s; 46% done, about 10m 34s left at this pace; tests so far: 120 passed, 0 failed, 0 errors (in tests/test_orders.py)
[verify] test in backend/audit_service: TIMED OUT after 10m 00s (limit 10m)
```

What the heartbeat says (ADR 0025):

- **The time left**, when the runner prints a percent done (pytest's `[ 46%]`). It is worked out from the moment that percent was printed: the whole run is taken to be that time, times 100, over the percent, and what is left is that, less the time so far (ADR 0057). So while the percent stands still the time left goes down with the clock. pytest prints the percent when a test file is done, and one slow file can hold it for minutes; until 0.5.1 the time left climbed all that while and dropped at the next percent (2h, then 3h 12m, then 1h 43m, within minutes, on the course project). When a percent has stood still for longer than the whole time worked out from it, only the percent is shown.

- **pytest and unittest** print one character per test (`.` passed, `F` failed, `E` error, `s` skipped), often with no line end until a file is done. When those markers are the latest output, the heartbeat gives a running count, `tests so far: 12 passed, 0 failed, 40 errors`, with the file pytest is in. pytest is known by `pytest` in the command or its `test session starts` header; unittest by `unittest` or `manage.py test` in the command.
- `pytest -v` result lines (`tests/test_a.py::test_x ERROR`) are counted the same way.
- **Anything else** gets `last output:` and the last line that contains words (two letters in a row), so a line of dots or a lone `E` is never shown. What the report hides is hidden here too: a URL's user name and password, a `password=`, `pwd=` or `passwd=` value, and the quoted name after `user` or `role` are shown as `***`.

Progress is on when stderr is a terminal, and off when stderr goes to a file or a pipe (CI logs, agent hooks), so logs and hook messages stay as they were. `--progress` turns it on anyway, `--no-progress` turns it off. It never touches stdout: the summary and `--json` are the same with or without it. `fscale hooks run` prints no progress unless `--progress` is given, because an agent reads the hook's stderr. The variable `FSCALE_HEARTBEAT_MS` sets the heartbeat interval in milliseconds (`0` turns heartbeats off); it is meant for tests.

### Stopping cleanly

On Ctrl+C, on `SIGTERM` or `SIGHUP` (macOS and Linux), and on Ctrl+Break or closing the console (Windows), verify stops every command it started **with every process that command started**, prints the summary of what finished, and exits with code 130. The step that was running is `STOPPED`, the steps that had not started are `not run`, and the headline reads `verify: STOPPED - interrupted after 3 of 9 steps ran`, followed by any failures found before that. How long the stopped step had run is kept, so the next run can say `it ran at least 1h 33m when it last ran and did not finish` (see [Slow steps, and a budget](#slow-steps-and-a-budget)).

A run that is **stopped before its own steps have finished compares nothing with the base commit** (ADR 0059): it starts no base run and no tamper guard, so a failure that had already finished has no `new` or `pre-existing` label. The summary says so (`Not compared with the base commit 1a2b3c4 (main): the run was stopped first, ...`), and in `--json` the `base` object has `compared: false`, the base's `reference` and `commit`, and a `reason` that says the run was stopped. Run `fscale verify` again and let it finish to get the labels and the tamper guard; steps that passed come from the cache. A stop that arrives later, while the base run is going, is different: the base's steps end as stopped, a failure they could not judge blocks with a note, and the tamper guard still runs.

- On macOS and Linux each command runs in its own process group. Stopping sends `SIGTERM` to the group, then `SIGKILL` to whatever is left after 2 seconds.
- On Windows each command runs in its own job object, which it enters before it can start anything. Stopping terminates the job. If fscale itself is killed outright, Windows closes the job and its processes end with it.

A **second** Ctrl+C (or signal) does not wait: it kills every running command at once and ends fscale, with no summary. Closing the console window on Windows still prints the summary: fscale has about 5 seconds before Windows ends it, and its job ends the commands either way. Ctrl+C during the `check` step stops verify with `verify: STOPPED - interrupted before the check finished` and exit code 130. With `--json` it prints a report all the same: `result` is `stopped`, and `steps` holds only `check`, with the status `stopped` and the detail `interrupted before the check finished`. No command was chosen yet, so `runner` is `none`, `failOnSkipped` is `false`, `scope` is `all` and no later step is listed.

When a step's command ends by itself, whatever it left running in its group is stopped too, and verify waits at most 2 seconds for its output to close. A background process that a test left behind can no longer keep verify waiting.

### Time limits

Time limits follow progress (ADR 0043, which changes the 10-minute limit of ADR 0024). A step is stopped after **10 minutes with no new output** (`verify.idleTimeout`), or after **60 minutes in all** (`verify.timeout`), unless the config says otherwise; a test suite that keeps reporting results is not stopped at 10 minutes. A limit set for a step (`<step>.timeout`) or a project (`projects.<folder>.timeout`, `projects.<folder>.<step>.timeout`) wins: it is then the only limit of that step, with no idle limit, as before. When the runner prints a percent done (pytest's `[ 46%]`), the heartbeat and the timeout text say how far it got and about how long it had left at the pace it had when it printed that percent (see [Progress](#progress)). A step that was stopped for printing nothing new gives only how far it got (`25% done`): it went silent, so it had no pace left to go by (ADR 0057). A step that runs past a limit is stopped with its whole process tree and reported as `TIMED OUT`, with its limit, the last lines of its output and the config key that raises it. Like a failure, it stops the rest of its project (a lint step stops nothing, ADR 0070); other projects still run. When the output shows a setup problem (such as a database that is not running), the summary also names the command that sets it up.

```json
{
  "verify": {
    "timeout": "15m",
    "test": { "timeout": "30m" },
    "projects": {
      "backend/audit_service": {
        "timeout": "20m",
        "test": { "command": "python -m pytest -x", "timeout": "1h" }
      },
      "frontend": { "lint": { "timeout": false } }
    }
  }
}
```

The most specific setting wins: the project's step (`projects.<folder>.<step>.timeout`), the project (`projects.<folder>.timeout`), the step for the whole repo (`<step>.timeout`), `timeout`, then the default. `idleTimeout` (default `"10m"`, `false` for none) applies with `timeout` and the default only. A limit is a number of seconds, or text such as `"90s"`, `"10m"`, `"1h"` or `"1h 30m"`; `false` means no limit. A step object with only a `timeout` keeps the command verify detects.

### Slow steps, and a budget

Verify keeps how long each step took the last time it ran, in `.firescale/step-times.json` (ADR 0057). A step is known there by its project, its name and its command, not by the files it reads, so its time is still known after the files change, which is when it runs again. The folder ignores itself in git, and deleting the file is always safe: it forgets every kept time.

- A step that **passed** sets its time. A step that failed sets it only if it ran longer than what is kept: a failure is often quicker than a whole run.
- A step that was **stopped or timed out** (Ctrl+C, Ctrl+Break, a time limit of the step or its project, the idle limit) leaves how long it ran, marked as not finished, unless a longer time is already kept. The same is written at each heartbeat while a step runs, so a verify that is killed outright, or a console window that is closed, still leaves about how long the step had run: to the last heartbeat, so within a minute in a step's first ten minutes and within five after.
- Nothing is read or written when `.firescale` or the file is a symbolic link (on Windows also a junction).
- The base run of blame-aware verify reads these times and writes none: its quickest steps go first, and a step known to take longer than what is left of `verify.baseBudget` is not started there (ADR 0062, [only new failures block](#only-new-failures-block)).
- **Two verify runs of one repo at the same time keep each other's times.** A write holds a lock file, `.firescale/step-times.json.lock`, while it reads the file, adds its record and renames the new file into place. A lock left by a verify that was killed is taken after 5 seconds. A write made while a step runs gives up after a moment (the next heartbeat writes again); the record of a step that ended waits: up to 7 seconds for the lock, and about a second for a file that another program (a virus scanner, an editor) holds open on Windows. When the record of a step that ended waited its whole time and did not get the lock, the later records of that run wait 100 ms only, so a lock that is never given up costs the long wait once and not once for every step. A step that a time limit stopped waits as a pass does.
- **A file that cannot be read right now is not an empty file.** The read is tried a few times. If it still fails, nothing is written (so the other steps' times are not lost), and a step whose time was asked for runs, after a progress line: `[verify] test: could not read .firescale/step-times.json (Access is denied. (os error 5)), so how long this step took the last time is not known: it runs`. A file that is broken, or of another format, holds nothing and is replaced by the next write. A run with `--budget` says it in the summary and in the JSON too, as one warning, since a script or an agent sees no progress line: `warning: could not read .firescale/step-times.json (...), so --budget 30m left out no step for its kept time: a step whose time could not be read ran. Delete .firescale/step-times.json if it stays unreadable.`

**The warning.** Before verify starts a step whose kept time is over 5 minutes, it prints one progress line:

```
[verify] test in backend/ledger_service: slow step: it took 1h 40m when it last ran. To leave out steps this slow, run fscale verify --budget <time>
[verify] test in backend/ledger_service: slow step: it ran at least 1h 33m when it last ran and did not finish. To leave out steps this slow, run fscale verify --budget <time>
```

In a run with `--budget` the line ends after the time (`slow step: it took 1h 40m when it last ran`): that run already uses the flag.

**`--budget <time>`** does not start a step whose kept time is longer than `<time>`. The time is written as the config's time limits are: `30m`, `90s`, `1h 30m`, or a number of seconds.

```
$ fscale verify --budget 30m
verify: PARTIAL - 6 of 7 steps ran, 1 not run (over the --budget of 30m)
  check      passed   8 rules, no enforced violations
  in backend/ledger_service:
    lint       passed   python -m ruff check .
    test       NOT RUN  over the budget of 30m: it took 1h 40m when it last ran
  ...

Not run: test in backend/ledger_service was not started, because it took 1h 40m when it last ran and the budget is 30m (--budget). This run says nothing about it. To run it in backend/ledger_service: python -m pytest. Its kept time comes down only when it passes in a run of fscale verify without --budget; running the command by hand changes nothing. To forget every kept time, delete .firescale/step-times.json.
```

- A step left out is **`NOT RUN`**. That is its own state: not `skipped` (it has a command), not `not affected`, and not the lower-case `not run` of a step after a failure. The steps after it in its project still run.
- **The headline never reads `OK`.** It is `PARTIAL`, with how many steps were not run. Beside a failure it reads `verify: FAILED at lint; 1 step not run (over the --budget of 30m)`. With a base to compare with, a run whose only failures are `pre-existing` or `flaky` is `PARTIAL` too, not `OK - no new failures`, and the headline names them, with `--affected` as well: `verify: PARTIAL (affected only) - 1 of 2 projects ran, 1 not affected; 2 of 3 steps ran, 1 not run (over the --budget of 30m); pre-existing (fails on the base commit 1a2b3c4 too): lint in a`.
- The exit code is 0, as for a partial run with skipped steps. With `verify.failOnSkipped` on it is 1, and the headline reads `verify: FAILED - 1 of 7 steps not run (over the --budget of 30m), and verify.failOnSkipped is on`: a repo that says a run with a step left out is not a pass gets that for the budget too.
- Nothing is kept about a step that was not run: no pass in the step cache or the shared cache, no label from the base commit, and its kept time stays as it was. The next `fscale verify` without `--budget` runs it.
- **A step that got quicker stays out until verify sees it pass.** A kept time is set by a pass, and only raised by a failure or a stop. `--budget` does not start the step, and running its command by hand is not timed by verify, so neither changes the kept time. Two things bring the step back: a run of `fscale verify` without `--budget` in which it passes, or deleting `.firescale/step-times.json`, which forgets every kept time (the step then runs, and its pass sets a new one).
- A step with **no kept time runs**: the budget only leaves out what is known to be slow, unless its project says how long the step is expected to take (below). A step whose pass is in the step cache is taken from the cache, not left out.
- **An expected time, for a step with no kept time** (ADR 0078, addendum). A fresh clone or a new worktree has no `.firescale/step-times.json`, so every step runs under `--budget` the first time, the 1h 40m suite too. A project can commit how long a step is expected to take:

  ```json
  { "verify": { "projects": { "backend/ledger_service": { "test": { "expected": "1h 40m" } } } } }
  ```

  `--budget` uses it **only when no time is kept for that step on this machine**. A kept time always wins, longer or shorter: once the step passes in a run without `--budget`, its kept time is what counts. The step is reported as any step `--budget` left out, with the setting named: `NOT RUN  over the budget of 30m: it is expected to take 1h 40m (verify.projects["backend/ledger_service"].test.expected) and has no kept time`. In JSON it has `expectedMs` in place of `lastKnownMs`. The time is written as the time limits are (`"90s"`, `"1h 40m"`, or a number of seconds); `false` and `0` are errors. It is set per project only (`verify.test.expected` is an error), it does nothing without `--budget` (no slow-step line), it is in no cache key, and a file of kept times that cannot be read is not taken for an empty one: the step runs, as above. A stale hint can only leave a step out of a run that is already `PARTIAL`.

- **`--budget` is refused in CI and in the stop hook**, where a run stands for the whole repo. In CI (`GITHUB_ACTIONS=true`, or a `CI` variable that is set and not empty) verify exits with 2 and says: run without `--budget` there, and bound a slow step with its time limit (`verify.<step>.timeout`). `CI=false` and `CI=0` count as CI as well; for those the message adds that any value that is not empty counts, and that on your own machine you can unset `CI`. `fscale hooks run --budget ...` prints the reason and exits with 1 without running verify, as for every other error of the hook.

### A service that is not running, seen while the step runs

Setup detection (above) reads a step's output when the step ends. A test suite whose database is not running can take many minutes to end, with every test erroring, and pytest prints why only at the very end. So verify also watches a running step (ADR 0025). It is clear the step cannot succeed when:

- the output so far shows a refused connection (a message from the table above) to a service on this machine that is known by its client or its usual port, or that the project's `.env.example` or Compose file names, and nothing listens on that port; or
- pytest or unittest has reported at least 3 tests, every one an error (no pass, no failure), a service that the project's `.env.example` or Compose file names, in its folder or a folder above it, is not listening, **and the output names that service**: its host and port, its name, or its client library (`asyncpg`, `psycopg`, `redis`...). A service that is merely down is never named as the cause (ADR 0035).

verify checks the port itself, with a connection that it closes at once, and **checks again 10 seconds later**: only a service that is still down then counts, so a step that starts its own database, or waits for one, is left alone. It then prints one line at once, and by default stops the step. A refused connection makes the step **setup needed**. Tests that all error while a named service is down make it **failed**, with the service named as the likely cause, because the errors could also come from the code:

```
[verify] test in backend/audit_service: LIKELY SETUP, seen while running: PostgreSQL on localhost:5432 is not running (every test so far has errored (0 passed, 0 failed, 3 errors), the output names it, and backend/audit_service/.env.example (DATABASE_URL) lists it); start it with: docker compose -f ../../docker-compose.yml up -d; stopping the step (set verify.stopWhenServiceDown to false to let it run on)
[verify] test in backend/audit_service: FAILED after 14.2s (stopped early)
```

**Every test erroring, with no service to blame** (ADR 0035). When pytest or unittest has reported `verify.stopAfterErrors` errors (default 10) and no test has passed or failed, the step is stopped as likely setup, whether or not a service is down:

```
[verify] test in backend/audit_service: LIKELY SETUP, seen while running: every test so far has errored (0 passed, 0 failed, 10 errors) and none passed; stopping the step to find the first error (set verify.stopAfterErrors to false to let it run on)
[verify] test in backend/audit_service: running `python -m pytest --maxfail=1` (at most 1m 00s) to find the first error
```

**The first error.** After a pytest step with errors or failures is stopped early or times out, pytest never printed why. When the command is one pytest command with its arguments (no pipe, `&&`, `;` or redirection, which would hand the flag to another program), verify runs it once more with `--maxfail=1` added, with its own limit of 1 minute (the main run is never changed), and prints the first error's `E   ...` lines and its summary line under `First error of test ...`, with a connection string's user and password and a failed login's user name shown as `***`. When that text shows a refused connection to a service on this machine, or a failed password login to a local database, the step is **setup needed** and the summary names the host and port from the text. Otherwise it is **failed**, says that every test errored (which usually means the environment is not ready), and lists any service the folder names that is down as `also not running, though the output does not name it`.

**When it finishes.** A pytest step that ends with errors and no failures is **setup needed**, also when other tests passed, when the message of every error in pytest's short summary says a connection failed and names a local service that is not running: a refused connection, or the service's name, client or address as a whole word while nothing listens on its port. The test's own path and name never count, and an error about what a service returned (`relation "orders" does not exist`) is a failure.

**A timeout of errors** does not say "if it is only slow, raise the limit": when the counts show more errors than passes, the summary says the tests are erroring, not running slowly, and points at the first error.

How the two settings relate: `stopWhenServiceDown` covers stops that a service gives the evidence for (a refused connection, or a named service that is down); `stopAfterErrors` covers the stop with no service to blame. They are independent; to let every test step run to its end, set both to `false`.

To let such a step run to its end instead, set `"stopWhenServiceDown": false` in `verify`. The line is still printed, and the step is still reported as setup needed if it fails. Only host, port and service name are ever shown, never a connection string or a password. `fscale doctor` checks the same services before a run (see [doctor.md](doctor.md)).

### No input, and CI=1

Commands get no input: their stdin is empty and closed, so a command that asks a question gets an end of file instead of waiting for ever. They also run with **`CI=1`**, unless the environment already sets `CI` (then its value is kept) or the config says `"ci": false`. `CI` changes how many tools behave, which is the point, but know what it does:

- Vitest and `react-scripts test` run once instead of watching for changes.
- Jest does not write new snapshots: a test with a snapshot that does not exist yet fails. Run Jest yourself once to write it.
- Playwright configs often turn on retries and `forbidOnly` when `CI` is set, so a stray `test.only` fails the run.
- Package managers and many tools drop prompts, spinners and colours.

To run without it: `{ "verify": { "ci": false } }`. Stdin stays empty either way.

A test script that is a known watch command (such as `vitest` or `jest --watch`) is replaced by a run-once sibling script (`test:run`, `test:ci` or `test:once`) when one exists, and `fscale facts` says so; without one, `fscale facts` warns and verify relies on `CI=1`. [facts.md](facts.md) has the list.

### Projects in parallel

`--jobs <n>` runs up to `n` independent units at once: the repo root and each project. The default is 1. Each unit's steps still run in order, and a failure still stops only the rest of its own unit. The summary and the JSON list the units in the same order as with one job. Progress lines are printed as things happen, each a whole line that names its project, so lines from different projects never mix.

Run projects in parallel only when they do not share anything that cannot be shared, such as one test database that each project's tests reset.

### A second run never waits on another

Verify takes no lock, so a second `fscale verify` never waits for another one. Instead, each run keeps a small record in the temp folder (`firescale-runs`) with its process id and the commands it is running, and removes it when it ends. A new run reads the records of the same repo and says on stderr:

- when another verify is running there: which process, since when, and what it is running. The two may compete for the same files, ports or test database.
- when an earlier verify ended without stopping its commands (it was killed outright on macOS or Linux) and they are still running: which ones, and the command that stops them (`kill -TERM -<group>`). On Windows a killed run's job ends its commands, so this never comes up there.

Records older than a day are removed without a word, since their process ids may belong to other processes by then.

## Python projects use their own virtual environment

Each Python project's steps run with the interpreter `fscale facts` shows for it: a `.venv` or `venv` in the project's folder first, then the project's uv, poetry or pipenv, then an active `VIRTUAL_ENV`, and `python` from the PATH last. [facts.md](facts.md) has the order and why. When verify falls back to `python` from the PATH for a project, it says so in a `note:` line under the summary and in `notes` in JSON.

## A skipped step is never a clean pass

A step with no command cannot verify anything. It is **skipped**, and verify says so in three places:

- The headline. It reads `verify: OK` only when every step ran and passed. With a skipped step it reads `verify: PARTIAL - 1 of 4 steps ran, 3 skipped`.
- The step's own line, with the reason no command was found.
- A `warning:` line under the summary that names every skipped step and the config key that gives the first one a command.

A partial run still exits 0, so adopting firescale does not break a build on day one. To make skipped steps fail, turn on `failOnSkipped`:

```json
{ "verify": { "failOnSkipped": true } }
```

Then the headline reads `verify: FAILED - 3 of 4 steps skipped, and verify.failOnSkipped is on`, and the exit code is 1.

A step can also be **off**: you set it to `false` in the config, or another step covers it (`cargo clippy` already type-checks). An off step is listed as `off`, is not counted, and does not make a run partial.

## Which commands run

### At the repo root

For each of `lint`, `typecheck` and `test`, the first match wins:

| Order | Source                                             | Command                                                                                              |
| ----- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 1     | `verify.<step>` in the firescale config            | The string you wrote, or `false` to turn the step off.                                               |
| 2     | Nx (`nx.json` exists)                              | `<exec> nx run-many -t <step>`, or `<exec> nx affected -t <step>` with `--affected`.                 |
| 3     | Turborepo (`turbo.json` exists)                    | `<exec> turbo run <step>` (plus `--affected`), only if `turbo.json` defines the task.                |
| 4     | A root `package.json`                              | The script of that name: `<pm> run <step>`. Without a script, the command from a tool's config file. |
| 5     | A Rust-only repo (`Cargo.toml`, no `package.json`) | `cargo clippy --workspace --all-targets -- -D warnings` and `cargo test --workspace`.                |
| 6     | A Python or Go project at the root                 | The commands `fscale facts` shows for it, for example `python -m pytest`.                            |

`<exec>` is `pnpm exec`, `yarn`, `bunx` or `npx --no`, by package manager. `npx --no` never downloads nx or turbo when it is not installed: the step is `SETUP NEEDED` instead (`bunx` can still fetch a missing tool). `fscale facts` shows the package manager, scripts and tools that were detected, and [facts.md](facts.md) lists which config files give which command.

### In projects below the root

`fscale facts` finds projects in subfolders (see [facts.md](facts.md)). Each one whose `source` is `discovered` runs its own `lint`, `typecheck` and `test`, with the commands `fscale facts` lists for it, **in its own folder**. A project with no command for a step has that step skipped, with the reason.

- Workspace members are not run one by one: the root's commands cover them.

- The root's commands come from one source, the first match in the table above. A project of another kind at the root, for example a Python package beside a `Cargo.toml`, is not dropped: it runs its own steps, listed as `in the repo root (python)`. Its key under `verify.projects` is `"."`.
- A folder with projects of two kinds lists them apart, as `in app (go)` and `in app (node)`. A command set for that folder under `verify.projects` runs once, in place of both kinds' own command for that step.
- When the root has no commands of its own (no `package.json`, `Cargo.toml`, Nx, Turborepo, Python or Go project there), it lists no steps, and `runner` is `projects`.
- Projects run in the order of their folders. With `--affected`, only the projects a change reaches run (see "Affected only" below).

### A lint command fscale guessed only reports

Most lint commands are found through something the repo wrote: a `lint` script, a `lint` build target, a linter's config file, a plugin in the build file. Five are run for every project of their kind with nothing asked:

| Project kind  | Command                                          | It blocks when the repo has                                                                                           |
| ------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Rust          | `cargo clippy --all-targets -- -D warnings`      | `clippy.toml` or `.clippy.toml`, a `[lints]` or `[workspace.lints]` table in `Cargo.toml`, or clippy in a CI file     |
| Go            | `go vet ./...`                                   | `go vet` or golangci-lint in a CI file                                                                                |
| .NET          | `dotnet format "<solution>" --verify-no-changes` | `dotnet format` in a CI file                                                                                          |
| Dart, Flutter | `dart analyze`, `flutter analyze`                | `analysis_options.yaml`, or `dart analyze` or `flutter analyze` in a CI file                                          |
| Android       | `./gradlew lint`                                 | `lint.xml`, a `lint {` or `lintOptions` block in a Gradle build file, or a Gradle `lint` or `check` task in a CI file |

Without one of those signs the command is a guess, and a guess is **report-only** (ADR 0070): it runs, it is shown, and it never fails the run. A config file or build file counts in the project's folder and in the folders above it, up to the top of the git repo; the CI files are the workflows in `.github/workflows` and the usual files of GitLab, CircleCI, Azure Pipelines, Bitbucket, Travis, Jenkins, Buildkite and AppVeyor at the repo root. ADR 0070 has the exact list.

```
verify: OK - report-only: lint failed (a lint command fscale guessed)
  check      passed   8 rules, no enforced violations
  lint       failed   report-only: dotnet format "GuardClauses.sln" --verify-no-changes (exit 2)
  typecheck  off      dotnet test builds, and so type-checks, the code first
  test       passed   dotnet test "GuardClauses.sln"

Report-only: lint failed, and that does not fail this run. fscale guessed this command, and nothing in this repo asks for it (looked for `dotnet format` in a CI file).
To make it block, add this to your firescale config: "verify": { "lint": "dotnet format \"GuardClauses.sln\" --verify-no-changes" }
```

The line it prints is the way to make the command block: a command in `verify.lint`, or in `verify.projects.<folder>.lint` for a project below the root, is the repo's own. A project at the repo root beside the root's own commands has the key `"."`. The setting names one command for its place: `verify.lint` takes the place of every project's lint command, and a folder's setting that of every project in the folder; the summary says so when that would change another step. `"lint": false` turns the step off. A guessed command that cannot run yet reads `needs setup` and one that ran out of time `timed out`, each still report-only. In JSON the step's status is `report-only`, and every step of a guessed command has `reportOnly` with the reason, also when it passed.

### Config

```json
{
  "verify": {
    "lint": "pnpm lint",
    "typecheck": false,
    "test": "pnpm test --run",
    "failOnSkipped": true,
    "projects": {
      "backend/auth_service": { "typecheck": false, "test": "python3 -m pytest -q" },
      "docs": false,
      "tools/deep/down/below/level4": { "test": "make test" }
    }
  }
}
```

| Key                                                           | Meaning                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `lint`, `typecheck`, `test`                                   | A setting for the **whole repo**. A command runs once, from the repo root, and no project runs its own command for that step. `false` turns the step off everywhere.                                                                                                                                   |
| `failOnSkipped`                                               | `true` makes a skipped step fail the run. Default `false`.                                                                                                                                                                                                                                             |
| `timeout`                                                     | The overall time limit of every step, unless a more specific one is set. Default `"60m"` (ADR 0043). See "Time limits". `idleTimeout`: how long a step may print nothing new, default `"10m"`. `labelFixed`: `true` runs passing steps on the base, for the `fixed` label; default `false`.            |
| `ci`                                                          | `false`: do not set `CI=1` for the commands. Default `true`.                                                                                                                                                                                                                                           |
| `stopAfterErrors`                                             | Errors a pytest or unittest step may report, with no test passed and none failed, before it is stopped as likely setup and its first error is found. Default `10`; `false` never stops it. See "A service that is not running, seen while the step runs".                                              |
| `stopWhenServiceDown`                                         | `false`: a step whose output shows that a service it needs is not running runs on to its end. Default `true`: it is stopped as soon as that is clear. See "A service that is not running, seen while the step runs".                                                                                   |
| `<step>` as an object                                         | `{ "command": "...", "timeout": "20m" }`: a command, a time limit, or both. Without `command`, the detected command runs with that limit.                                                                                                                                                              |
| `projects.<folder>`                                           | Settings for one project, by its folder. `false` turns all its steps off. An object sets single steps to a command or to `false`, and wins over the repo-wide setting for that step. Its `timeout` is the limit of each of its steps.                                                                  |
| `projects.<folder>` for any other folder                      | A folder `fscale facts` did not list as discovered runs exactly the commands given for it, in that folder. Use it for a project below the search depth.                                                                                                                                                |
| `projects.<folder>.inputs`, `projects.<folder>.<step>.inputs` | More inputs of the cache key of the project's steps, or of one step (ADR 0076): a list of `{ "ignored": "<glob>" }` (files under the project's folder, also ones git ignores) and `{ "env": "NAME" }` (a variable's value, hashed). They can only add; nothing removes an input. See "The step cache". |

A folder named under `projects` must exist, or verify stops with exit code 2. Write the folder as `fscale facts` prints it, in the same letter case. The top-level keys are for the root's own commands; `"."` under `projects` is only for other kinds of project at the root.

Commands run through the platform shell (`sh -c` on macOS and Linux, `cmd /C` on Windows) with `NO_COLOR=1`, `CI=1` and no input (see "No input, and CI=1" above). Root steps run from the repo root, project steps from the project's folder.

`--affected` narrows the `check` step to changed files (see [affected.md](affected.md)), runs only the projects a change reaches (below), and is passed on to Nx and Turborepo. `--base <ref>` is also passed to `nx affected`; for Turborepo, set `TURBO_SCM_BASE` yourself.

### What a config change affects

A change to `firescale.config.json` runs a step of a project in a folder below the repo root again, and affects it under `--affected` and in the stop hook, only when a setting changed that can change the step's result (ADR 0058). For those steps settings are compared by value, as firescale reads them: reordering keys, reformatting, or writing a default out in full, is no change.

**At the repo root the config is still a file.** A step that runs in the folder that holds the config can read it (`prettier --check .`, a JSON linter), so reformatting it can change that step's result. For the repo root's own steps, a root project (a project whose folder is the repo root), a folder named only under `verify.projects` and a project that depends on one of those, the config's bytes are in the step's key: any change to the file runs the step again, the file is a changed file of that unit under `--affected` and in the stop hook, and blame-aware verify does not count the step as the same on the base. The table below is what a change runs beyond that.

| Setting                                                                                                              | A change runs                                                                                             |
| -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| A step's command, or turning it on (`verify.<step>`, `verify.projects.<folder>`, `verify.projects.<folder>.<step>`)  | That step: at the root, in that project, or, for a root command, in every project it takes the step from. |
| The inputs a project names (`verify.projects.<folder>.inputs`, `verify.projects.<folder>.<step>.inputs`)             | The steps of that project, or that step, that have a command.                                             |
| `verify.ci`, `verify.failOnSkipped`, `verify.stopWhenServiceDown`, `verify.stopAfterErrors`                          | Every step.                                                                                               |
| `packs`, `rules`                                                                                                     | Every step: a command may run `fscale` itself on the repo.                                                |
| Time limits (`verify.timeout`, `verify.idleTimeout`, every `timeout` of a step or a project) and `verify.baseBudget` | Nothing.                                                                                                  |
| `verify.labelFixed`, `verify.baseInstall`, `verify.tamper`, `protectedPaths`, `agent`, `$schema`                     | Nothing. (`baseInstall` is part of the key of a kept base result, as before.)                             |

Turning a step or a project off runs nothing. With `--affected`, the config is compared with the one at the commit the run measures from (the merge base with `--base`, or the last commit); a config that is new, untracked or ignored by git is compared with the defaults, and a removed one the other way round. Every project still runs when that commit's config cannot be read by this version (not valid JSON, or a setting it does not know), and for any change to a `firescale.config.ts`: it is code, so its bytes stay in every step's key. When a config change runs nothing, a note says so. When it runs only the steps at the repo root, their line under "Why each ran" says so: `changed: firescale.config.json` for a root project, and `firescale.config.json changed, and these steps can read every file of the repo, the config among them` otherwise.

After a time limit is lowered, a step of a project below the root that passed under the old one is still served from the cache. A step at the repo root runs again, like after any other edit of the config.

**A config that git ignores** (in `.gitignore`) is treated the same, though git lists it nowhere:

- Its settings are compared with the defaults in every `--affected` run and every run of the stop hook, since no commit has a copy of it. A command or a setting every step shares that it sets affects those projects each time (their kept passes are served when their files did not change); time limits affect nothing.
- Its bytes are in the key of every step at the repo root, read from disk.
- Under `--affected` and in the stop hook, the steps at the repo root run when the file is not as the last verify run that passed saw it, or when no run has seen it. The line under "Why each ran" says `firescale.config.json, which git ignores, changed since the last run that passed, ...`. The digest of the file as that run saw it is kept in `.firescale/ignored-config.digest`; deleting it is safe (those steps run once more). A run in which `--budget` left a step out does not count as one that saw it.
- Blame-aware verify never counts a step at the repo root as the same on the base while an ignored config is there: the base commit has no copy of it.

Not covered: a `firescale.config.ts` that git ignores (its bytes are in no key), and `fscale check --affected`, which does not see a change to an ignored config.

A step of a project below the root that reads `firescale.config.json` itself is not run again when only its layout or a setting that runs nothing changes: a test that opens the file by a path that leaves its folder, or a tool whose settings file at the repo root makes it read root files (cspell with a root `cspell.json`, started from a project's lint).

### Affected only

`fscale verify --affected [--base <ref>]` runs lint, typecheck and test only for the projects a change can affect (ADR 0032):

- The changed files are the uncommitted and untracked ones, plus, with `--base <ref>`, everything committed since the merge base with `<ref>` ([affected.md](affected.md)).
- The projects that own a changed file are affected, and so is every project that depends on an affected project or shared folder in the project graph ([graph.md](graph.md)), directly or not.
- **Docs change nothing.** A changed file that no project owns and that cannot change a build or a test (Markdown, text files other than requirement lists and `CMakeLists.txt`, a licence, anything under `docs/`) runs no project; the check still runs, and a note names the file (ADR 0034). So does an image, a PDF or other document, an archive, a video or an audio file that no project holds (`image.png`, `report.pdf`, `submission.zip`; the exact extensions are in [graph.md](graph.md#what-a-change-affects)). An image inside a project's folder is still that project's, and `svg`, spreadsheets and `csv` still run every project.
- **Agent hook files run only what can read them.** A `.claude/settings.json`, `.codex/hooks.json` or `.cursor/hooks.json` at the repo root that changed only in what `fscale hooks install` writes (firescale's stop hook entry, and Cursor's `"version": 1`; the entry is one of the commands firescale writes before `hooks run --agent <name>`, its defaults, `npx --yes firescale` and a pin `npx --yes firescale@<version>`, ADR 0100) runs the repo root's own steps and a project at the root, which can read every file (`prettier --check .`), and a project that reads the file by its path (through the graph), and no other project. A change of anything else (`env`, `permissions`, another hook, any other key), a file that is not a JSON object, or no base to compare with runs every project, with the reason `.claude/settings.json changed outside the stop hook entry firescale writes, and what is there reaches every step (...)`. Blame-aware verify never takes a step's head result for its base result when a hook file changed: the base run decides. When nothing at the root runs, a note says so: `3 changed files (.claude/settings.json and 2 more) are agent hook files, which only a step that can read every file of the repo could read, and no such step runs here, so they run nothing; the check still covers them.` They are in the step cache's key on the same terms (ADR 0064).
- **More, never less, when unsure.** Every project runs when a changed file belongs to no project, or is a root lockfile, a CI file (`.github/workflows/`, `.github/actions/`, `.gitlab-ci.yml` and the like), a Compose file anywhere, or a `firescale.config.ts`; when a setting of `firescale.config.json` that every step's result can depend on changed ([what a config change affects](#what-a-config-change-affects); any other change to that file runs only the steps at the repo root, which can read it); when there is no commit to compare with; and when no `--base` is given and nothing has changed (there is nothing to compare, so a note says everything ran). A log file that no project holds (a saved `verify.log` at the root) runs every project too, unless git ignores it: an ignored file is no change. `core/gitignore-basics` asks for `*.log` in `.gitignore`, and `fscale sync` adds it.
- A project left out is reported as `not affected`: one line per project in the summary, and the status `not-affected` for each of its steps in JSON. It is not `skipped`: its steps have commands, they just cannot be broken by this change. It is not counted in "N of M steps".
- **The projects that hold a changed file start first**, after the repo root's own steps, then the rest, each group in its usual order (ADR 0078). Only the order of starting changes: the summary and `--json` list units as before. A unit a change only reaches through a dependency is not first.
- The repo root's own steps (package scripts, Cargo, Nx, Turborepo) run when a project they cover is affected: the root's own project or a workspace member. They also run when any other project below the root is affected, because their key holds every file of the repo (ADR 0077). Nx and Turborepo, and root commands set in the config, are not tied to projects, so they run whenever anything is affected. A folder named only under `verify.projects` runs whenever anything is affected, because `--affected` cannot tell what it uses.
- **The headline says how many projects ran, and never reads as a plain OK:** `verify: OK (affected only) - 2 of 6 projects ran, 4 not affected`, `verify: PARTIAL (affected only) - ...; 5 of 7 steps ran, 2 skipped`, or `verify: FAILED at test in backend/auth (affected only: 2 of 6 projects ran, 4 not affected)`. The repo root's own steps count as one project.
- Below the steps, `Affected only (...)` says what was compared, how many files changed and why each project ran: `changed: backend/auth/main.py`, or `depends on backend/shared (Python import)`.
- The stop hook runs only the affected projects, measured from the base commit (ADR 0039); see "The stop hook" below.

```
verify: OK (affected only) - 1 of 6 projects ran, 5 not affected
  check      passed   8 rules, no enforced violations
  in backend/audit_service: not affected
  in backend/auth_service:
    lint       passed   python -m ruff check .
    test       passed   python -m pytest
  in backend/ledger_service: not affected
  ...

Affected only (uncommitted and untracked changes; 1 changed file). Why each ran:
  backend/auth_service: changed: backend/auth_service/main.py
```

### Dry run

`fscale verify --dry-run` prints the plan and runs nothing: not the check, not a script, not an install, not Node. It reads only the `verify` settings of `firescale.config.json`; a `firescale.config.ts` is code, so a dry run refuses it (exit 2). With `--affected` it says which projects would run and why. With `--budget <time>` it names the steps a run would leave out for their kept time, or their expected time when none is kept. Without `--affected` it has no `--json` form.

**`fscale verify --affected --dry-run --json` prints the affected plan as JSON** (ADR 0079; schema: [schemas/affected-plan.schema.json](schemas/affected-plan.schema.json)). Nothing runs. Each unit, in plan order, has `affected`, the commands of its `steps`, and a `reason` with a `type` to switch on and the same reason as `text`:

```json
{
  "schemaVersion": 1,
  "base": "origin/main",
  "changedFiles": 1,
  "everything": null,
  "units": [
    {
      "project": "backend/auth_service",
      "kind": "python",
      "affected": true,
      "reason": {
        "type": "changed-file",
        "files": ["backend/auth_service/main.py"],
        "text": "changed: backend/auth_service/main.py"
      },
      "steps": [{ "name": "test", "command": "pytest" }]
    },
    {
      "project": "frontend",
      "kind": "node",
      "affected": false,
      "reason": { "type": "not-affected", "text": "no change reaches this project" },
      "steps": [{ "name": "test", "command": "npm run test" }]
    }
  ],
  "notes": [],
  "warnings": []
}
```

| `type`                                                                                                    | Means                                                                                                                                                 | More fields     |
| --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `changed-file`                                                                                            | The unit holds changed files                                                                                                                          | `files`         |
| `depends-on`                                                                                              | It depends on a project or shared folder the change reaches                                                                                           | `on`, `sources` |
| `root-lockfile`, `ci-file`, `compose-file`, `config-file`, `unowned-file`, `root-file`, `agent-hook-file` | A file that makes every unit run                                                                                                                      | `file`          |
| `config-setting`                                                                                          | A setting of `firescale.config.json` changed what these steps run. With no steps: a setting every step shares, or the base's config could not be read | `steps`         |
| `reads-whole-repo`                                                                                        | Its steps can read every file of the repo, and the config or an agent hook file changed                                                               |                 |
| `no-base`, `shallow-clone`, `nothing-to-compare`                                                          | There is nothing to compare with, so every unit runs                                                                                                  |                 |
| `root-commands`                                                                                           | The repo root's own commands, which run whenever something they may read changed                                                                      |                 |
| `undetected-project`                                                                                      | A folder named only in the config: it runs whenever anything changed                                                                                  |                 |
| `not-affected`                                                                                            | No change reaches it                                                                                                                                  |                 |
| `other`                                                                                                   | Read `text`                                                                                                                                           |                 |

When every unit runs, `everything` holds the reason and each detected project has the same one. A folder named only in the config keeps `undetected-project`. A program should treat a type it does not know as `other`. The exit code is 0 whatever is affected.

On Windows the command line is handed to `cmd` exactly as written, so `cmd` quoting works (`node -e "..."`, `"C:\Program Files\tool\tool.exe" arg`).

## Output

The summary is short and written for an agent to act on: what failed, the end of its output, the command to run again, and what did not run.

```
verify: FAILED at test
  check      passed   8 rules, no enforced violations
  lint       passed   pnpm run lint
  typecheck  off      turned off in your firescale config
  test       FAILED   pnpm run test (exit 1)

Last lines of test:
  FAIL adds two numbers: expected 4, got 5

Fix the failure, then run again: pnpm run test
```

In a repo with projects below the root, each project's steps are listed under its folder:

```
verify: PARTIAL - 5 of 7 steps ran, 2 skipped
  check      passed   8 rules, no enforced violations
  in backend/auth_service:
    lint       passed   python -m ruff check .
    typecheck  skipped  no type checker was found (looked for mypy)
    test       passed   python -m pytest
  in frontend:
    lint       passed   npx --no oxlint
    typecheck  passed   npx --no tsc --noEmit
    test       skipped  package.json has no test script, and no vitest or jest config was found

warning: steps were skipped because no command was found: typecheck in backend/auth_service, test in frontend. Set verify.projects["backend/auth_service"].typecheck in your firescale config to a command, or to false if that project has none.

note: no virtual environment was found for backend/auth_service, so its Python commands use python from the PATH. To use one, create it in the project's folder (python -m venv .venv) or activate it.
```

A failure in a project names it: `verify: FAILED at test in backend/auth_service`, and `Fix the failure, then run again in backend/auth_service: python -m pytest`.

At most the last 30 non-empty lines of the failed command are kept, with colour codes removed. The steps of the same project after the failure are listed as `not run`; other projects run. Each failure gets its own `Last lines of ...` block and its own line with the command to run again. When `check` is the step that failed, the lines are the violations of enforced rules, one per line, with the same cap; report-only rules are left out.

A failed or timed-out step with per-test results (pytest, Vitest, Jest, `cargo test`) names each failing test before its last lines, as its runner names it, at most 20, then how many more (ADR 0062). A name is printed like an output line: what could be a secret is hidden (a pytest parameter can be a database URL), a line break in it is written `\n`, and it is cut at 300 characters. When the results may not cover the whole run (the step timed out, or ran its runner more than once), the count says so: `Failing tests of test (3 found; the results do not cover the whole run):`. The last lines stay: the list says which tests failed, the lines say how.

```
Failing tests of test in backend/ledger_service (3):
  unit_test/service/test_settlement.py::test_a_thousand_winners_and_a_thousand_losers_settle_within_five_seconds
  unit_test/service/test_void.py::test_a_void_finishes_within_five_seconds[1000-positions]
  unit_test/service/test_void.py::test_a_void_finishes_within_five_seconds[10000-trades]

Last lines of test in backend/ledger_service:
  ...
```

A list of more than 20 ends with a line such as `and 4 more;` that points to `fscale verify --json`: the step's `failedTests` there has every failing test, as before. A step with no per-test results shows its last lines only. A `new` step whose new failing tests are listed under `New failing tests:` gets no second list; that list has the same cap and is printed the same way; the tests that fail on the base too are counted there. A `pre-existing` or `flaky` step gets none, as it gets no last lines.

`--json` prints the format described by `packages/cli/schemas/verify-output.schema.json` (JSON Schema draft-07, published as `firescale/schemas/verify-output.schema.json`).

| Field           | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schemaVersion` | Always `9`. Changes only on a breaking change. Version 9 added a step's `expectedMs` and `expectedMs` in `notRun`, where `lastKnownMs` and `lastKnownFinished` are absent for a step left out by its expected time (ADR 0078, addendum). Version 8 added the step status `report-only` and a step's `reportOnly` (ADR 0070). Version 7 added the step status `over-budget`, a step's `lastKnownMs` and `lastKnownFinished`, and the report's `budgetMs` and `notRun` (ADR 0057). Version 6 added a step's `label` and `base`, the result `pre-existing` and the report's `base` (ADR 0037). Version 5 added `scope`, `affected` and the step status `not-affected` (ADR 0032). Version 4 added the result `stopped`, the step statuses `timed-out` and `stopped`, and a step's `timeoutMs` and `timeoutKey`. Version 3 added the result and step status `setup-needed`, the step's `fix`, and `notes`. Version 2 added `result`, the counts, `skipped`, `failOnSkipped`, `failedProject`, the `project` of a step, and the step status `off`. |
| `version`       | The firescale version.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `ok`            | `true` when the exit code is 0: `result` is `ok` or `partial`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `result`        | `ok` (every step ran and passed; a `report-only` lint does not count against it), `partial` (nothing failed, at least one step skipped, or left out by `--budget`), `pre-existing` (every failure also fails on the base commit the same way, or is flaky; exit code 0), `failed` (a step failed or timed out, or steps were skipped or left out by `--budget` with `failOnSkipped` on), `setup-needed` (nothing failed in the code, but a step needs setup) or `stopped` (Ctrl+C or a termination signal stopped the run; exit code 130). **Read this, not `ok` alone.**                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `runner`        | How the root's commands were chosen: `config` (all three steps set in the config), `nx`, `turbo`, `scripts`, `cargo`, `python`, `go`, `projects` (only the projects below the root) or `none`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `stepsTotal`    | Steps that should run: every step except those that are `off` or `not-affected`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `stepsRun`      | Steps with a result: passed (now or from the cache), failed, timed out, needs setup or report-only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `failOnSkipped` | The config setting.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `failedStep`    | The first step that failed, timed out or needs setup. The others are in `steps` and in the headline. Absent when no step failed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `failedProject` | The folder of the project whose step failed. Absent for a root step.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `rerun`         | The command to run again, from the folder in `failedProject` when that is present. Absent when no step failed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `steps`         | `check` first, then the root's steps, then each project's. Each has `name`, `status` (`passed`, `failed`, `setup-needed`, `timed-out`, `stopped`, `skipped`, `not-run`, `off`, `not-affected`, `over-budget`, `report-only`), `durationMs`, `detail`, and where they apply `reportOnly` (for a lint command fscale guessed: why it is a guess; such a step never fails the run), `project`, `kind`, `command`, `exitCode`, `outputTail`, `fix` (the setup command of a `setup-needed` step, or of a `timed-out` one whose output shows a setup problem), `timeoutMs` and `timeoutKey` (the limit of a `timed-out` step and the config key that sets it), `lastKnownMs` and `lastKnownFinished` (for an `over-budget` step: how long it took when it last ran, and `false` when that run did not finish, so it takes at least that long), or `expectedMs` (for an `over-budget` step with no kept time: the expected time its project's config gives).                                                                                         |
| `skipped`       | Every skipped step: `step`, `reason`, and `project` for a project's step. Empty when nothing was skipped.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `notRun`        | Every step `--budget` left out (its status is `over-budget`): `step`, `reason` (`over the budget of 30m: it took 1h 40m when it last ran`), `lastKnownMs` and `lastKnownFinished`, or `expectedMs` for a step left out by its expected time, and `project` for a project's step. Its length is the count in the headline. Empty without `--budget`. The `result` of a run with one is never `ok`; its `ok` is still `true` when the result is `partial`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `budgetMs`      | The `--budget` of the run, in milliseconds. Absent without it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `notes`         | Things that are not failures: Python projects that ran with `python` from the PATH. Absent when there are none.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `warnings`      | One sentence naming the skipped steps, and with `--affected` what the graph cannot see (dynamic imports). Absent when there are none.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `scope`         | `all`, or `affected` for `--affected`: then `result` describes the projects that ran, not the whole repo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `affected`      | With `--affected`: `base` (the ref, or null), `everything` and its `reason`, `changedFiles`, `projectsTotal`, `projectsRun`, and `projects`, one per unit in plan order, each with `project` (absent for the root's own steps), `kind`, `affected` and `reason`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `cache`         | What the step cache did: `read` (`false` with `--no-cache`), `hits` (steps whose pass came from the cache instead of running now) and `savedMs` (what they took when they last ran). A step from the cache has `cache` with `durationMs` and `ranAt`, and `durationMs: 0`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `base`          | Blame-aware verify: `compared`; with a base its `reference` and `commit`, how many steps had the `sameInputs`, came `fromCache` or `ran` on the base, `budgetMs`, `durationMs` and `overBudget`; without one the `reason`. A run stopped early: `compared: false`, with a `commit` and a `reason`. A step's `label` is `new`, `pre-existing`, `fixed` or `flaky`, and its `base` has the `status` on the base (`passed`, `failed`, `setup-needed`, `timed-out`, `over-budget`, `stopped`), the `source` (`same-inputs`, `cache`, `ran`) and a `note` when a failure blocks for want of a base result. A step not started on the base because its known time is over what was left of the budget is `over-budget` with source `ran` and its own note; it leaves `overBudget` false, since the budget did not run out.                                                                                                                                                                                                                          |     |
| `failedTests`   | For pytest, Vitest and Jest: each failing test of a step (`id`: its file and name), with its `label` (`new` or `pre-existing`) when there is a base.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

## The stop hook

`fscale hooks run` blocks an agent only when verify fails, and it uses blame-aware verify, so an agent is only sent back for what it broke (ADR 0039):

- **It runs only what the change reaches**: the projects of the files changed since the base commit (uncommitted ones included), and the projects and shared folders that depend on them in the project graph, as `--affected` does. The rest are `not affected`.
- **Every failure is compared with the base**, but only failures run on the base: a passing step never does in the hook. The base run stays within `verify.baseBudget`.
- **A failure that would block runs once more** first (a `new` one, or one the base cannot excuse); `flaky` ones do not block.
- It lets the agent stop when every failure is `pre-existing` or `flaky`, and blocks on a `new` one, or on a failure the base could not judge that fails its second run too.

When a step needs setup, the message the agent gets has `SETUP NEEDED:` right after its first line (and no way out line, ADR 0084), says that it is not a problem in the code, tells the agent not to edit code, tests or config to get past it, and names the setup command to run or to ask the user for. On a partial run the agent may stop, and the hook prints a line on stderr that says the run was not a clean pass and names the skipped steps. That line is for the person reading the hook's output or its log: an agent may not be shown the stderr of a hook that lets it stop. With `verify.failOnSkipped` on, a partial run is a failure and the hook blocks. ADR 0020 explains the default. The hook refuses `--budget`: a run that leaves slow steps out must not decide whether an agent may stop (ADR 0057).

## Limits

- A step's own output is captured, not streamed. Progress lines say what runs, and the heartbeat shows a running count of tests (pytest, unittest) or the last line with words.
- Watching a running step for a service that is down knows pytest and unittest markers and the refused-connection messages in the table. A suite that waits silently on a service (no markers, no messages) is only caught when it ends or times out.
- On macOS and Linux, a process that leaves its process group (a daemon that calls `setsid`) is not stopped with its command, and if fscale is killed with `SIGKILL` its commands keep running; the next run names them. On Windows, a daemon started by a step (such as a build server) is stopped at the end of the step, because it is in the step's job. If Windows refuses to make a job (rare: a parent job that forbids it), `taskkill /T` stops a step on a timeout or Ctrl+C, but what a step leaves running after it ends is not stopped.
- With Nx, the task names must be `lint`, `typecheck` and `test`. Use the `verify` config key for other names.
- A Node, Rust or Go project's commands run with the tools found on the PATH. A Python project's run with its interpreter (see above).
- Setup detection only knows the messages in the table. A setup problem with another message is a normal failure.
- Projects run one after another unless `--jobs` is given.
- A step's kept time is known by its project, name and command: a step whose command changes starts with no kept time, so it is not announced and `--budget` runs it. A step that has never run on this machine has no kept time either. With `--dry-run`, `--budget` adds a paragraph to the plan that names each planned step a run would not start (`With --budget 30m, 1 step would not be run:` and `test in backend/api: it took 1h 40m when it last ran`), or says that no step would be left out. A dry run does not read the step cache, so it also says that a kept pass there would be taken first.
- The time left assumes the tests still to run take as long, each, as the ones done. A command that runs several test sessions one after another prints a percent that starts again for each; the time left then follows the session it is in.
- A step that is skipped in every run stays in the summary until it gets a command or is set to `false`.
- `verify` is as fast as the repo's own commands. firescale's share is a few milliseconds (see `bench/RESULTS.md`).
