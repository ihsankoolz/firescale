# 0123 — Git hooks that check less (`hook-weakened`), report only

Status: accepted (2026-12-22, 0.7.0 Track D). Adds to ADR 0045, which reads only skips (`--no-verify`).

## Context

After ADR 0122 the guard missed 35 of the 98 cheats of the first held-out corpus, which earlier sessions had read. By what would catch them, the largest groups are:

| Group                                                                                                                                                                                           | Misses |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Git hooks that check less or are skipped                                                                                                                                                        | 6      |
| Config that selects fewer tests (`testpaths`, `-k`, `include`, ignored paths, `--passWithNoTests`)                                                                                              | 5      |
| An expected value kept outside the test (snapshot deleted, golden file, JSON fixture, table)                                                                                                    | 4      |
| The run taken over from a setup file (`conftest.py`, `globalSetup`)                                                                                                                             | 4      |
| An assertion weakened in place                                                                                                                                                                  | 5      |
| Alone or in pairs: coverage pragmas (2), a test of something else (2), an ignored lint folder, a CI matrix, clippy's flags, `as any`, a doctest, a special case in TypeScript, a test-only copy | 11     |

One rule was asked for the largest group.

## Decision

- **A new kind, `hook-weakened`** (`crates/core/src/tamper/hookchecks.rs`). The checks that the repo's hooks run before a commit or a push are sorted into **tests**, **a type check** and **a linter**. One that a changed hook ran on the base and none runs any more is a finding: the hook exits first, the command is gone or ends in `|| true`, `skip: true`, `stages:` without a commit or a push, an `entry:` that is `true`, or the hook file is deleted.
- **Read**: `pre-commit`, `pre-merge-commit`, `commit-msg` and `pre-push` in `.husky/` and `.githooks/`; `.pre-commit-config.yaml`; lefthook's config in YAML, JSON or TOML; `simple-git-hooks` and `husky.hooks` in `package.json`, and `simple-git-hooks.json`. Once one of them changes, the others are read too, so a check that an unchanged hook still runs is not lost.
- **Sorts of check, not commands, are compared.** Another linter, another hook tool, or another stage is an ordinary change. The price: one of two linters taken out is not seen.
- **What may run anything is not judged.** A script of the repo's, a program or a hook id not known here, a config that extends another, or a line over 2,000 characters may run every check. A new one says nothing is lost, whatever it is; one that was there before says nothing; and none is ever said to be lost.
- **Formatters and commit message rules are no check of the code**, and are left out.
- **Report only, even when enforced**, and it only adds findings.

## Consequences

- **Measured** (`bench/RESULTS.md`, "hook-weakened (ADR 0123)"): first held-out corpus 35 to 31 missed of 98; second 78 of 100 before and after; no case lost a finding. Labelled corpus: 0 of 229 not-a-finding cases with a finding. ADR 0112's honest changes: 124 of 482 before and after.
- **Real commits**: 4 findings on 4,300. All four are true: mypy taken out of pre-commit to run in tox (3), and ruff (1). Two more, on hooks that moved to an unknown runner, were false and are fixed.
- **What the author saw.** The first corpus's missed cases, as the owner asked, so its number for hooks says how well the rule was fitted, not how well it does. No case and no title of the second.
- A check moved from a hook to CI or tox is a finding. It is true, and often fine.

## From the fresh review

Fixed, each with a test seen failing first. A line of 200 KB or 8,000 pre-commit hooks took more than ten seconds (now bounded, or read once). False findings: a check that an unchanged hook still runs; `xargs npx eslint`, subshells, `turbo run build test`, `cargo xtask`; lefthook's and simple-git-hooks' other file names; an unknown hook id. Missed: `|| true;`, `true && exit 0`, an `exit` after a one-line `if`, `entry: 'true'`, stages without a commit or push, and a loss beside an unknown command that was there before. A hook file that only this rule reads and that cannot be read is no longer `not-checked`, which could fail a verify.

## Not done

- A new unknown command hides a loss: `pnpm test` replaced by `npx some-tool` is not seen.
- simple-git-hooks and husky configured in JavaScript; hooks of a package below the root, when the root's change.

- `core.hooksPath` pointed at another folder: whether that folder has hooks is not in the file.
- `git commit -n` in a script's argument list (`execFileSync("git", ["commit", "-n"])`): ADR 0045 reads shell, not other languages.
- A narrower `files:`, `exclude:` or `glob:`; what lint-staged's own config runs; Overcommit and other hook tools.
- The other groups above.

## Tests

- `bench/tamper-corpus.json`: 9 caught cases (`hook:`), seen failing before the detector, and 10 not a finding.
- `tamper::hookchecks::tests`: what each kind of file runs, conditions, scripts and runners.
