# 0106 — Dependabot for Cargo, npm and GitHub Actions

Status: accepted (2026-12-15, on the owner's request). Amended by ADR 0107 (an MSRV job in CI; `globset` and `ignore` held too, then released again when `rust-version` became 1.88). Answers ADR 0103's "Not done" (nothing opens the fix) and ADR 0009's "Nothing updates them automatically yet".

## Context

The workspace pins its crates exactly (`=1.0.230`), the actions to commit SHAs (ADR 0009), and the npm packages through `pnpm-lock.yaml`. Nothing moves them. The weekly audit (ADR 0095, ADR 0103) finds an advisory or a yanked crate, and then a person has to write the update. In the `v0.6.0-rc.3` run, that cost a stopped release. The owner asked for Dependabot: Cargo, npm (the pnpm lockfile) and GitHub Actions, weekly; minor and patch updates grouped into one pull request per ecosystem, majors as their own. It is a new tool acting on the repo, so this ADR records what was checked first.

## What was checked (2026-12-15)

Sources: GitHub's [Dependabot options reference](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference), [Optimizing the creation of pull requests for version updates](https://docs.github.com/en/code-security/tutorials/secure-your-dependencies/optimizing-pr-creation-version-updates), [Keeping your actions up to date](https://docs.github.com/en/code-security/dependabot/working-with-dependabot/keeping-your-actions-up-to-date-with-dependabot), pnpm's [settings](https://pnpm.io/settings/dependency-resolution), and, where the docs are silent, the source of `dependabot/dependabot-core` on `main` and its pull requests. Each answer says which.

1. **Exact pins in `Cargo.toml` (`=1.0.230`).** The docs do not mention `=` requirements. `versioning-strategy` is supported for `cargo` (`auto`, the default; `increase`; `increase-if-necessary`; `lockfile-only`; `widen`). From the source (`cargo/lib/dependabot/cargo/update_checker.rb`, `.../update_checker/requirements_updater.rb`): Cargo's default strategy is "bump versions if necessary". A requirement the new version does not satisfy is rewritten. An exact one is handled first ("If there's an exact version, just return that"): the digits are replaced, so `=1.0.230` becomes `=1.0.231`, and `Cargo.lock` follows. **So the pins stay exact, and move in the pull request.** That is what ADR 0103 wants. `versioning-strategy` is left at its default.
2. **Actions pinned to a SHA, with `# vX.Y.Z`.** The docs page says only that references in workflow files are kept up to date. From the source (`github_actions/.../file_updater/workflow_updater.rb` and `version_commenter.rb`): everything after `@` is replaced with the new SHA, and the trailing comment's old version is replaced with the most specific tag of the new SHA. If the old tag in the comment is not recognised, the comment is left as it was, and only the SHA changes. ADR 0009's form, `@<40 hex> # v7.0.1`, keeps its shape. `release.test.ts` ("pins every action to a commit") fails a pull request that breaks it in `release.yml`; no test checks the other workflows' pins.
3. **The pnpm override for cross-spawn (ADR 0094).** pnpm reads `overrides:` from `pnpm-workspace.yaml` at the root. The docs do not say whether Dependabot rewrites an override, and no source was found that does. Dependabot runs pnpm to update the lockfile, so the override (`^7.1.2`) applies to whatever it resolves. `dependency-overrides.test.ts` pins the override text and requires every cross-spawn in the lockfile to be 7.1.2 or later. A Dependabot pull request that changed either would fail CI.
4. **pnpm's `minimumReleaseAge`.** pnpm delays "the installation of newly published versions" by `minimumReleaseAge` minutes, default 1440 (one day), for all dependencies, transitive ones included. `pnpm-workspace.yaml` sets only `minimumReleaseAgeExclude` (eleven `typescript-eslint` packages at 8.72.2), so the default of one day applies, and `minimumReleaseAgeStrict` is off (pnpm: true only when `minimumReleaseAge` is set explicitly). The docs do not say what Dependabot does with it. dependabot-core's pull requests show it respects pnpm's gates: #15485 "Apply cooldown to transitive npm/pnpm/yarn deps via native release-age gates", #16757 "don't let a pnpm update add versions inside the repo's minimumReleaseAge window". Its issues show failures when the setting is explicit and strict on pnpm 12.3+ (#16375, closed). Some security-update edge cases are still open (#16915, #17110). **So every ecosystem gets a `cooldown` of 3 days** (`default-days: 3`, documented for Cargo and for npm). That is longer than pnpm's one day, so Dependabot never proposes a version pnpm would refuse. GitHub: the cooldown "does not apply to security updates". A test requires the npm cooldown to be at least `minimumReleaseAge`.
5. **This repo's pnpm and its lockfile.** `packageManager` is `pnpm@12.18.0`, and `pnpm-lock.yaml` is `lockfileVersion: '9.0'`. The options reference's table lists pnpm under the ecosystem `npm` with "v7, v8, v9, v10, v11, v12". The lockfile version is not in the docs. dependabot-core #16169 ("add pnpm 12 support", merged 2026-09-15) says "pnpm 12 keeps `lockfileVersion: '9.0'`". **So the npm ecosystem is included.** Open in that area: #17054 and #17055 (which pnpm Dependabot runs when `engines.pnpm` allows several). This repo names one exact version in `packageManager`.

## Decision

- **`.github/dependabot.yml`**, version 2, three entries: `cargo`, `npm` and `github-actions`, each at `directory: /`, `schedule.interval: weekly` (Monday, GitHub's default for weekly).
- **One group per ecosystem**: `<ecosystem>-minor-and-patch`, `applies-to: version-updates`, `patterns: ['*']`, `update-types: ['minor', 'patch']`. A major update matches no group, so Dependabot opens it as its own pull request ("Any outdated dependencies that do not match a rule are updated in individual pull requests"). Security updates are not grouped (`applies-to` covers version updates only).
- **`cooldown: { default-days: 3 }`** on each (item 4).
- **Held for the MSRV** (from the fresh review): the cargo entry ignores `tree-sitter` `>=0.27` and `tree-sitter-language` `>=0.1.8`, which need Rust 1.90 while the workspace declares `rust-version = "1.85"` (ADR 0033). Dependabot does not read `rust-version` (dependabot-core #5423, open), and CI builds with `rust-toolchain.toml`'s newer Rust, so without the hold a green grouped pull request would quietly break the declared MSRV. A test pins both. Raise `rust-version` first, then drop the hold.
- **`commit-message: { prefix: chore, include: scope }`**: Dependabot's commits read `chore(deps): ...` (`chore(deps-dev): ...` for npm, whose root dependencies are all development ones), like this repo's Conventional Commits.
- Everything else at GitHub's defaults (at most five open version-update pull requests per ecosystem; `versioning-strategy: auto`).
- **`RELEASING.md`**: a section "Dependency updates from Dependabot". CI's audit job runs on each of its pull requests, and the tests run on Linux (the branch's push run). macOS and Windows need the label `release`, which Dependabot does not add: the owner adds it to a Cargo or Actions pull request before merging. One is merged only when it is green. Merge them before a version pull request, not between it and the tag.

## Tests

`packages/cli/src/dependabot.test.ts`, written first and seen failing (`ENOENT` on `.github/dependabot.yml`):

- `updates cargo, npm and github-actions weekly from the repo root`: exactly these three ecosystems, each at `/`, weekly.
- `groups minor and patch updates into one pull request per ecosystem, and leaves majors on their own`: one group per ecosystem, version updates only, every dependency, `minor` and `patch`, never `major`.
- `waits at least as long as pnpm's minimumReleaseAge before it proposes a new npm version`.

What a test cannot show: what Dependabot does on GitHub. The first Monday after the merge shows it. The repository's Insights, Dependency graph, Dependabot page lists each run and its errors.

## Consequences

- Up to one grouped pull request per ecosystem a week, plus one per major update. The push of Dependabot's branch starts CI's `push` run (`branches: ['**']`), which runs the Linux tests; the pull request run adds the audit. Dependabot adds its labels after opening the pull request, and each `labeled` event starts a pull request run that cancels the one before: an extra audit run or two.
- Dependabot uses its own identity and token. Its pull requests get a read-only token and no secrets, which CI does not need.
- A pull request still needs a person to merge it. Nothing merges on its own.

## Not done

- Dependabot's own security updates (a separate setting under the repository's Settings, Code security) are not turned on here: a repository setting, not a file. With them on, an advisory gets its pull request without waiting for Monday. That waits for the owner.
- The rust toolchain (`rust-toolchain.toml`) and cargo-deny's pinned release in the workflows (a downloaded binary with its SHA-256) are not things Dependabot updates.
- `minimumReleaseAgeExclude` names `typescript-eslint` at 8.72.2. Once Dependabot moves it past that, the entries are stale but harmless.
- **The scaffold's own pins.** `core/ci-exists` writes workflows with the same action SHAs, hard-coded in `crates/rules/src/core/ci-exists/workflow.rs` and its snapshots. Dependabot updates only `.github/workflows/`, so the two sets can drift apart; no test compares them. Nothing breaks.
- No MSRV job in CI: the hold above is kept by hand. (Superseded by ADR 0107: CI builds and tests on the declared Rust.)

## From the fresh review

Fixed (newly broken): the grouped Cargo pull request would have moved `tree-sitter-language` past the declared MSRV, green (the hold above, test seen failing first). Corrected: `RELEASING.md` and this ADR said Dependabot's pull requests ran the whole test matrix (Linux only, unless labelled `release`); "tested twice" (the pull request run skips the Linux tests of a branch in this repo); the pin test covers `release.yml` only; npm's commits read `chore(deps-dev)`; "a security update does not wait" holds only if they are turned on; a reference to a "Needs your decision" entry that did not exist. The test now also fails on a duplicated ecosystem. Logged above: the scaffold's pins can drift, no MSRV job.
