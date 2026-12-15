# 0101 — The preview copy gives the repo's default branch

Status: accepted (2026-12-15). Issue #123. Amends ADR 0041 (the CI that `core/ci-exists` writes, and its push branches).

## Context

`fscale adopt --dry-run` and `fscale sync --check` run the fixes in a scratch copy of the repo (`Scratch::copy_of`). The copy is a new `git init` with the same files tracked, but it has no commit, no branch and no remote. `core/ci-exists` names the push branches of the `ci.yml` it writes from the repo's default branch: `origin/HEAD`, else the branch of a repo that has only one, else none (`[main, master]`).

In the copy the answer was always the copy's unborn branch, git's default name (`master`). A repo pushed but not cloned (no `origin/HEAD`) with two local branches got a preview of `branches: [master]`, while `adopt` wrote `branches: [main, master]`. Reproduced on the playground's commit before adoption (6f07ad5) set up as the issue says (`git init -b main`, pushed to a bare `origin`, then `git switch -c adopt-firescale`), with a build of `main` at d79e78f: the dry run showed `+    branches: [master]`, and adopt wrote `[main, master]`. A repo with one branch not named `master` (`trunk`) differed too.

## Decision

- **The copy records the real repo's answer.** `Scratch::copy_of` asks the real repo for its default branch while it still reads the real repo (before `ignore_inherited_repo`). It writes the answer to `.git/firescale-default-branch` in the copy, empty for none. `Git::default_branch` takes a recorded answer when the file is there, and otherwise asks git as before.
- **`default_branch` moved to `firescale_core::git::Git`**, unchanged, from `crates/rules/src/core/ci-exists/mod.rs`, so that the copy can call it.
- The file is under `.git`, which a clone never brings, so a repo's own content cannot set it.
- **Tests, written first and seen failing:** `the_copy_gives_the_default_branch_the_repo_gives` (`scratch.rs`: the copy said `master` for a repo on `trunk`), and `--dry-run previews the push branches adopt writes, in a repo of two branches pushed but not cloned (#123)` (`scaffold.test.ts`, through the CLI: the preview lacked `+    branches: [main, master]`).

## Consequences

- With the fix, the playground repro's dry run shows `+    branches: [main, master]`, as adopt writes.
- `sync --check` compares a starter workflow firescale wrote with the one it would write now in the same copy, so it now also uses the repo's real default branch.

## Not done

- Other git facts of the copy still differ from the repo's: the current branch (the `group-project/branch-name` rule reads it) and the commit history. Pre-existing; not reported.

## From the fresh review

(See the pull request.)
