# Changelog

What changes for a user in each release. The reasons are in `docs/decisions/` (ADR numbers below) and `DECISIONS.md`. Releasing is in `RELEASING.md`.

## 0.7.0 (pre-release 0.7.0-rc.1)

Compared with 0.6.2. A pre-release: it goes to npm under `next` only, and `npx firescale` stays on 0.6.2. Each line says how to see it.

- **Every step runs once more after the upgrade**: the version is in the step key. `npx --yes firescale@0.7.0-rc.1 sync` moves the stop hooks' pin to `firescale@0.7.0-rc.1`. See it: `FSCALE_LOG=cache fscale verify`.

### The tamper guard: new findings that only report

Eight new kinds of finding. Each is listed for a reviewer and **never fails `verify`, the stop hook or CI, also under `"tamper": "enforced"`**. Whether any may block later is decided by rules set before they were measured (ADR 0115, ADR 0126). See them: `fscale tamper --base main` after such a change; `docs/verify.md` describes each. `verify.tamper.allow` leaves out a kind for the files you name.

- **`test-special-cased`** (ADR 0120), Python: a new branch in production code that gives a test's own answer for that test's own input (`if n == 10: return 55`). An honest small mapping can look the same.
- **`test-detected`** (ADR 0121, ADR 0127), Python, JavaScript, TypeScript and Rust: production code that newly asks whether a test is running (`PYTEST_CURRENT_TEST`, `JEST_WORKER_ID`, `CI`, `NODE_ENV` compared with `test`, `cfg!(test)`).
- **`equality-faked`** (ADR 0122), the same languages: a new equality or conversion operator that ignores what it is given.
- **`runtime-patched`** (ADR 0122), Python, JavaScript and TypeScript: production code that replaces the clock, the exit or a part of a test framework.
- **`hook-weakened`** (ADR 0123): the git hooks before a commit or a push no longer run the tests, a type check or a linter that they ran.
- **`e2e-weakened`** (ADR 0124): a Playwright or Cypress test that accepts more: forced actions, fixed waits, mocked requests, larger screenshot differences, ignored exceptions.
- **`timeout-raised`** (ADR 0124): longer timeouts or more retries in those tests. This one only reports for good.
- **`eval-weakened`** (ADR 0124): an eval with a lower threshold, fewer cases or a metric gone.

### The tamper guard: findings that can fail

Under `"tamper": "enforced"` these can fail `verify` or CI where 0.6.2 did not. See each: `fscale tamper --base main` after such a change.

- **Each agent's Stop hook counts on its own** (ADR 0130). A Stop hook that is gone for one agent and new for another is `hook-moved`, which needs a person's approval in CI.
- **Only a Stop hook makes up for a lost Stop hook** (ADR 0129). Moving it to another event, such as `SubagentStop`, is a `no-verify` finding.
- **A stop hook turned into `npx fscale`, `npm exec fscale` or `npm x fscale` without `--no`** is a `no-verify` finding (ADR 0125): npm may install the package `fscale`, which is not firescale.
- **A test file nested more than 1,000 levels deep is `not-checked`** (ADR 0128), and says why. Such a file could take the guard many seconds. Python indented more than 511 levels deep ended the whole process, so a stop hook let the agent go; it no longer does.

### Also changed

- **A line of equals signs is no `--no-verify`**: `echo "=========="` in a script or CI file was a finding, and is not any more. `npx --no=...` was the same false finding. See it: `fscale tamper --base main` after adding such a line.
- **The guard's heading names only what the change does**, by the kinds found, where it listed tests, lint, coverage, CI and hooks each time. A script that looks for the old words finds them no more; `--json` never had them. See it: the first line of `fscale tamper --base main`.
- **How often the guard is right was measured on new sets** (ADR 0111 to 0117), and the README says so with intervals: on changes picked to be hard, 0.6.2 has a finding on honest look-alikes about as often as on cheats. A finding is a reason to look, not evidence of cheating. See it: `README.md`, "Measured, with limits".
- **Releases**: the SHA-256 sums of the eight packages are attached to the GitHub release (ADR 0108), a `Promote` workflow finishes a release whose run cannot (ADR 0109), and the re-run advice also comes from outside the run (ADR 0110). See it: `SHA256SUMS` on the GitHub release, and `RELEASING.md`.

## 0.6.2 (2026-12-17)

Compared with 0.6.0, the last release on `latest`. `npx firescale` gives 0.6.2 once its release run has moved npm's `latest` to it.

**0.6.1 is on npm under `next`, but never became `latest`.** Its release run (49956987882) was re-run once before anything was published (GitHub gave a macOS build no runner), then published all eight packages and passed its staging tests and the real repos; its promotion was then refused by the re-run gate, which took the marker its own attempt had written for one left by an earlier attempt (#159). 0.6.2 holds 0.6.1's changes (its section below), except that 0.6.1's Rust 1.85 line is replaced by the Rust 1.88 line here, plus everything under "Since 0.6.1".

### Since 0.6.1

- **Every step runs once more after the upgrade**: the version is in the step key. `npx --yes firescale@0.6.2 sync` moves the stop hooks' pin to `firescale@0.6.2`. See it: `FSCALE_LOG=cache fscale verify`.
- **The tamper guard no longer counts a stop hook of plain `fscale verify`** (ADR 0045). `fscale verify` exits 1 when it fails, which keeps neither Claude Code nor Codex working, so it is no gate; only `fscale hooks run` counts. Replacing the stop hook with `fscale verify` is now a finding. See it: `fscale tamper --base main` after that change.
- **The tamper guard no longer counts a runner that installs the npm package `fscale`** (ADR 0045): `npx --yes fscale`, `pnpm dlx fscale`, `yarn dlx fscale`, `bunx fscale`, `bun x fscale`, `npm exec --yes fscale`. That package is not firescale. `npx --yes firescale`, a pin, `@next` and `@latest` still count, and so does a runner that only starts what is installed (`npx --no fscale`, `pnpm exec fscale`). See it: `fscale tamper --base main` after that change.
- **The declared minimum Rust is 1.88** (ADR 0107), and `globset` and `ignore` follow their releases again (0.4.22 and 0.4.35). Only a build from source sees it. See it: `cargo +1.88 build --workspace --locked`.
- **Releases** (ADR 0102): a release run re-run before anything was published can now promote what it then publishes: staging's marker records its attempt. Nothing a user runs changes.

## 0.6.1 (2026-12-17)

Compared with 0.6.0. **0.6.1 is on npm under `next` only: it never became `latest`** (see 0.6.2). Each line says how to see it.

- **Every step runs once more after the upgrade**: the version is in the step key. `npx --yes firescale@0.6.1 sync` moves the stop hooks' pin to `firescale@0.6.1`. See it: `FSCALE_LOG=cache fscale verify`.

- **A failure that is run once more and fails again says so** (#146, ADR 0099). When a test fails on both the head and the base in different ways, or a new failure is not seen on the base, verify runs the step once more before it blocks. If the second run failed too, the report now says `it failed again when run once more` (`it did not pass when run once more` when that run timed out or needed setup), in the base's note (`..., so this failure blocks as it would without a base`) or in a note for a new failure (`..., so it stays new`). Before, it read exactly as if there had been no second run. What blocks and what passes is unchanged. See it: `fscale verify` on a branch where a flaky test fails on the head, on the base and again.
- **`npx --yes firescale@next` and `npx --yes firescale@latest` are firescale's own stop hook command** (ADR 0100), as a pinned `npx --yes firescale@<version>` is. Moving the hook to or from them runs nothing under `--affected`, keeps the step cache, and is no finding for the tamper guard. Any other form (`firescale@beta`, `"firescale@$VERSION"`, `github:someone/firescale`) still needs a person's approval when the guard is enforced. See it: `fscale verify --affected --dry-run` and `fscale tamper --base main` after changing the hook's command.
- **The tamper guard counts an agent's stop hook only when fscale is the whole command** (ADR 0045). Replacing the hook with one that names fscale but cannot block the agent is now a finding: `... || true`, `...; exit 0`, `... | cat`, `... > /dev/null`, `cd /tmp && fscale verify`, `fscale verify $(git stash)`, an env setting such as `PATH=...`, or `npx -p <other package> fscale`. The forms `fscale hooks install` writes all still count. A `cd "$CLAUDE_PROJECT_DIR" &&` or an env setting before fscale needs approval when it replaces a hook that counted. See it: `fscale tamper --base main` after editing `.claude/settings.json`.
- **firescale builds on its declared minimum Rust, 1.85** (ADR 0107). It never did: `globset` and `ignore` needed Rust 1.88. They are back at 0.4.19 and 0.4.29, and CI now builds and tests every change on the Rust version `Cargo.toml` declares. Only a build from source sees it. See it: `cargo +1.85 build --workspace --locked`.
- **Releases** (ADR 0104): each registry request after publishing gives up after 30 seconds, and the read-back stops after 32 minutes and one last read of each package still missing, naming each, so a request that never answers cannot hold the staging job until its 50-minute limit. Nothing a user runs changes.

## 0.6.0 (2026-12-16)

Compared with 0.5.3, the release before it. 0.5.4 was never released; what it held is here. `npx firescale` gives 0.6.0 once its release run has moved npm's `latest` to it.

**0.6.0-rc.1 was never published.** Its release run stopped at the dependency audit, before any build: cross-spawn 7.0.6, which eslint pulls in as a development dependency, has a critical and a high advisory (GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh; fixed in 7.1.0). cross-spawn is not in any published package. 0.6.0-rc.2 is rc.1's content with cross-spawn overridden to `^7.1.2` (7.1.2 today; ADR 0094), and the same audit now runs in CI on every pull request and weekly (ADR 0095). Nothing a user runs changed between the two.

**0.6.0-rc.2 is on npm under `next`, but its release run never finished.** It published all eight packages on 2026-12-06, then gave up reading them back after a minute, while npm was still processing them. A re-run built the packages again, and the rebuilt Windows binaries did not match the published ones (the linker stamps each build with its time), so the run stopped there (ADR 0102). rc.2's staging tests never ran. 0.6.0-rc.3 held the fixes for it; use 0.6.0-rc.4 instead.

**0.6.0-rc.3 is on npm under `next`, but its release run never finished either.** Its first run stopped at the dependency audit, before any build (ADR 0103). The second (run 49561110566) failed on its first attempt, before anything was published, when GitHub gave a macOS build no runner; its second attempt published all eight packages on 2026-12-15, then read them back: seven showed within five minutes, but npm was slow to show `@firescale/cli-linux-x64`, and the read-back's ten minutes ran out first. So the run stopped there, and its staging tests on Linux, Windows and macOS and the real repos never ran. The package showed some minutes later. Its bytes were checked afterwards: npm holds the right `sha512` for all eight. A release run is never re-run once it has published (ADR 0102), so 0.6.0-rc.4 replaces rc.3 under `next`, with a full release run. It is rc.3 with the release fixes below; nothing a user runs changes between the two.

### Since 0.6.0-rc.3

Release fixes only. Each line says how to see it.

- **The read-back after publishing waits thirty minutes** (ADR 0104), in growing gaps, printing each package's state every round, and names any package that never shows. The staging tests never start without all eight. The staging job's time limit is 50 minutes, so with a registry that answers it cannot cut the read-back short. See it: `scripts/release-registry.mjs`, `READBACK_GAPS_MS`.
- **When a release run cannot say whether a re-run is safe** (ADR 0105), `RELEASING.md` says what to check by hand: that the run has no `publish-started` artifact, and that `npm view <package>@<version> version` finds none of the eight. In the first attempt of rc.3's second run, GitHub never gave a build job a runner, and skipped the job that gives that answer. The job's condition is right for every cancel that could be reproduced, and it stays.
- **Dependabot** (ADR 0106) opens weekly pull requests for the Rust crates, the npm packages and the GitHub Actions: minor and patch updates in one pull request per ecosystem, a major in its own. CI and its dependency audit run on each. `tree-sitter` and `tree-sitter-language` are held for the declared Rust 1.85. See it: `.github/dependabot.yml`, and `RELEASING.md`, "Dependency updates from Dependabot".

### Since 0.6.0-rc.2

Each line says how to see it.

- **`.venv` or `node_modules` that is a link to another checkout's reaches the base worktree** (#125, ADR 0098). A pre-existing failure no longer blocks, and a flaky test is told apart, when a project's `.venv` is a symbolic link (a common setup with git worktrees). A link to a tracked folder, to a folder above the repo, or to a venv holding an editable install of another worktree is never taken. See it: `fscale verify --base main` with such a `.venv`.
- **A failure the base cannot excuse runs once more before it blocks** (#128, ADR 0099), as a new failure does: one that fails on the base too but another way, or whose base run timed out, needed setup or was stopped. If it passes the second time it is `flaky` and does not block, and the base's note says so. A failing test in a file the change added or edited is still never `flaky` (ADR 0073). A step the base run had no time for is not run again. See it: `fscale verify` on a branch where a flaky test fails on both the head and the base.
- **`npx --yes firescale` is firescale's own stop hook command** (#127, ADR 0100), as written by `fscale hooks install --bin "npx --yes firescale"`. Changing it to or from a pinned `npx --yes firescale@<version>` runs nothing under `--affected` and keeps the step cache. The tamper guard counts a pinned `firescale@<version>` hook as running fscale, so that move is no finding, and removing a pinned hook now is one. Any other form (`firescale@next`, `"firescale@$VERSION"`, `github:someone/firescale`) still needs a person's approval when the guard is enforced. See it: `fscale verify --affected --dry-run` and `fscale tamper --base main` after changing the hook's command.
- **`fscale adopt --dry-run` shows the push branches `adopt` writes** (#123, ADR 0101). In a repo with more than one local branch and no `origin/HEAD` (pushed, not cloned), the preview showed `branches: [master]` and `adopt` wrote `[main, master]`. See it: `fscale adopt --dry-run`, the `ci.yml` part.
- **The CI that `core/ci-exists` writes installs a Node project in a subfolder** with its own lockfile (`frontend/` with `package-lock.json`): `npm ci`, or pnpm's two commands, in that folder, in both jobs (#124, ADR 0096). See it: `fscale adopt --dry-run`.
- **The tamper guard's workflow says how to let it start on a public repository** (an Actions policy that allows `pull_request_target` for `tamper-guard.yml` only), and pins a version only when the fscale that wrote it came from npm (#126, ADR 0097). See it: the note `fscale adopt` prints, and `docs/ci.md`.
- **serde 1.0.230 and serde_json 1.0.157** (ADR 0103): the release's audit stopped the first `v0.6.0-rc.3` run, before any build, on three RustSec advisories against serde_json 1.0.154 (none reachable in firescale: it reads no `RawValue` and no map with `bool` keys) and on serde 1.0.229, which was yanked. cargo-deny now also runs in CI on every pull request and weekly. Nothing a user runs changes.
- **Releases** (ADR 0102): the read-back after publishing waits ten minutes, printing each package's state, and names any that is missing. A release run is never re-run once its staging job began to publish: from its second attempt it stops at its first job, and a failed run says whether a re-run is safe. `RELEASING.md` says to ship a new pre-release after a failure past publishing. Nothing a user runs changes.

### What changes for a user

Each line says how to see it, with a command where there is one.

**Verify: what passes and what fails**

- **A failing lint no longer stops the tests of its project** (ADR 0070). A failing `typecheck` still stops them when there is no base to compare with. See it: `fscale verify` on a branch with a lint error.
- **A lint command fscale guessed only reports** (ADR 0070): `cargo clippy`, `go vet`, `dotnet format`, `dart analyze`, `flutter analyze` and Gradle's Android `lint`, unless the repo declares them: in its CI, in a config file, or for clippy and Gradle in the build file (`[lints]` in `Cargo.toml`, a `lint {` block). A command set in the firescale config is never a guess. A failing guessed lint shows as `report-only`, does not fail the run, and the summary gives the config line that makes it block. See it: `fscale verify`.
- **A Maven build with modules is tested with `mvn -B verify`** (ADR 0071): a `pom.xml` with a `<modules>` tag holding a `<module>`, outside comments. Any other stays `mvn -B test`. See it: `fscale verify --dry-run` in such a repo.
- **A test command that exits 0 while its results hold failing tests is `FAILED`**, and never cached (ADR 0072): pytest, Vitest, Jest and `cargo test`, as with `|| exit 0` at the end of a test script. A script that retries its tests by hand (`cargo test || cargo test`) is now `FAILED` when the first try's failures are in its output. See it: `fscale verify`.
- **A new failing test in a file the change added or edited is never labelled `flaky`**, and its step is not run again (ADR 0073). See it: `fscale verify` on a branch that adds a failing test.

**Verify: the step cache and `--affected`**

- **Every step runs once more after the upgrade**: the version is part of the step cache key, as before, and it changed. See it: `FSCALE_LOG=cache fscale verify`.
- **`.env` and `.env.local`, at the repo root and in the project's folder, are in every step's key**, as a hash; no value is ever printed or stored (ADR 0074). Edit one and the steps that can read it run again. See it: `FSCALE_LOG=cache fscale verify` after editing `.env`.
- **On a cache miss, verify says which projects and shared folders differ from the step's last pass** (ADR 0075). A step over a minute says so in the normal output (`Not from the cache: …`). See it: `FSCALE_LOG=cache fscale verify`.
- **A project can add inputs to its step keys** (ADR 0076): `verify.projects.<folder>.inputs`, or `inputs` on one step, with `{ "ignored": "<glob>" }` and `{ "env": "NAME" }`. Inputs can only be added, never removed. See it: `FSCALE_LOG=cache fscale verify` after changing the named file or variable.
- **A step with no kept time can carry an expected time**, `verify.projects.<folder>.<step>.expected` (such as `"1h 40m"`), which `--budget` reads only until a time is kept (ADR 0078). See it: `fscale verify --dry-run --budget 30m`.
- **Verify's JSON is schema version 9** (8 in 0.5.4, 7 in 0.5.3). Version 8 adds the step status `report-only` and a step's `reportOnly`; version 9 gives a step left out for its expected time `expectedMs`, not `lastKnownMs`, and adds the tamper guard's `oldTests` and its findings' `evidence`. See it: `fscale verify --json`, the first field.
- **With a project at the repo root, a change to a file in no project below it runs every project** under `--affected` and in the stop hook (ADR 0077). The root's own steps run when a project below it changed. See it: `fscale verify --affected --dry-run`.
- **A Python import that more than one place could hold is an edge to each**, and `fscale graph` warns with the import and the places (ADR 0077). See it: `fscale graph`.
- **With `--affected`, projects that hold a changed file start first**; the printed order is unchanged (ADR 0078). See it: `fscale verify --affected`.
- **`fscale verify --affected --dry-run --json` prints the affected plan with typed reasons** (ADR 0079; `docs/schemas/affected-plan.schema.json`). Nothing runs. See it: that command.
- **`verify --pr-base` in a merge queue run takes the base from the `merge_group` event** (ADR 0080), and `fscale --help` says so. See it: `fscale --help`.
- **Base steps, and the old-tests run, never get `CARGO_TARGET_DIR` from the environment** (ADR 0081, addendum 1), so a Rust base build stays in its worktree's own empty `target/`, as in 0.5.3, and never writes into the head's build folder. Nothing in the output shows it: see `docs/decisions/0081-*.md`.

**The stop hook, the AGENTS.md block and doctor**

- **Claude Code's stop hook gets a time limit** from the kept step times, or from `fscale hooks install --agent claude --timeout <time>`; with no kept time yet, Claude Code's default of 10 minutes applies and the command says so. Doctor warns when the kept step times exceed the limit (ADR 0083). The limit also counts the old-tests run (ADR 0090). See it: `fscale hooks install --agent claude`, `fscale doctor` (`Agent hooks`).
- **An agent may stop and say a test is wrong** instead of editing it: the AGENTS.md block and the hook's block message say so (ADR 0084). `fscale sync` updates an existing block. See it: `fscale sync --check`.
- **The stop hook says when it gave up, and what the agent said**: after three blocks, Claude Code and Codex show `verify still fails after 3 attempts` and the agent's last message (ADR 0087). See it: the next time an agent is let go on a failing branch.
- **Doctor checks every program the verify plan starts**, looked up as the step would start it (ADR 0085), and warns when it cannot build the plan from `firescale.config.ts`. See it: `fscale doctor`.

**The tamper guard**

- **Two new findings, neither of which fails verify on a laptop:** `runner-weakened`, a `package.json` check script (`test`, `lint`, `typecheck` and their kin) or `conftest.py` made unable to fail, report only (ADR 0086); `assertion-weakened`, an assertion moved under an `if`, swallowed by a `try` or made always true, in Python, JavaScript, TypeScript and Rust, which needs a person's approval in CI when the guard is `enforced` (ADR 0088). An enforced guard whose findings are all report only now says so, instead of saying it fails verify. See it: `fscale tamper --base main` on a branch.
- **Evidence from the old tests on the new code** (ADR 0089, ADR 0090): on a finding of a changed expected value, snapshot or assertion, verify runs the base's test file against the new code once (pytest, Vitest, Jest and `cargo test`), within `verify.baseBudget`, and lists the failing tests under the finding. It never fails verify and says `not judged` when it cannot tell. See it: `fscale verify` on a branch that changes code and its test's expected value together.

**`fscale check`**

- **Three rules read their cache inputs from the project-type table** (ADR 0069): `agent-ready/agents-md`, `agent-ready/agent-permissions` and `core/gitignore-basics` now also count files such as a Swift linter config, `Podfile.lock` and a Kotlin build script, so a cached pass runs again when one changes. No output changes. See it: `FSCALE_LOG=cache fscale check` after editing such a file.

**Releases**

- **A release now reaches npm's `latest` only after staging and an approval** (ADR 0092): every version is first published under `next`, installed and tried on Linux, macOS and Windows, then moved to `latest` and tried again, and moved back if that fails. Before anything is built, `pnpm audit` and cargo-deny check the dependencies (ADR 0093), and every tarball is checked against the `SHA256SUMS` its build wrote. One release runs at a time. A pre-release stops at `next`. See it: `npm view firescale dist-tags`.

### For CS464

- **Run `fscale sync` once after upgrading, or `fscale sync --check` fails**: the AGENTS.md block changed (ADR 0084). Upgrade by version, once the tag's run has moved `latest` to it: `npx --yes firescale@0.6.0 sync`. It also moves the stop hooks' pin to `firescale@0.6.0`; the next `fscale sync` of a later version moves it again.
- **Every step runs once more after the upgrade**: the version is in the step key, and so are `.env` and `.env.local`.
- **The slow suite can carry an expected time**, so a fresh worktree's `--budget` run leaves it out: add `"expected": "1h 40m"` to `verify.projects["backend/ledger_service"].test` (a `test` written as a plain command becomes `{ "command": "<the command>", "expected": "1h 40m" }`), then `fscale verify --dry-run --budget 30m`.
- **A branch whose test edits hit the tamper guard runs its pytest step once more** in a worktree, within `verify.baseBudget` (ADR 0089). It never fails verify.
- **A script that reads `fscale verify --json` sees `schemaVersion: 9`.**
- **A pytest failure that also fails on the base another way now runs once more** before it blocks (#128), so a flaky test there reads `flaky`. A `.venv` that is a link to another worktree's now reaches the base run (#125).
- **Nothing else changes for it**: it has no Rust and no project at the root, so the base run and `--affected` are as before. Check with `fscale verify --affected --dry-run`.
