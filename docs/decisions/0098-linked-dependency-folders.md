# 0098 — A dependency folder that is a link reaches the base worktree

Status: accepted (2026-12-07). Issue #125. Amends ADR 0037 (the base worktree uses the head's installed dependencies).

## Context

`fscale verify` against a base runs the base's steps in a worktree, into which every ignored `node_modules`, `.venv` and `venv` of the head is linked (ADR 0037). The folders come from `git ls-files --others --ignored --directory`, which ends a folder's path with `/`. A `.venv` that is itself a symbolic link (to another checkout's venv, a common setup with git worktrees) is listed as a file, without the `/`, so it was dropped. The base worktree had no `.venv`; the base's `.venv/bin/python -m pytest` failed for want of an interpreter, gave no per-test results, and its output differed from the head's. A pre-existing failure then blocked ("not in the same way"), and a flaky test could not be told apart.

Reproduced on the playground's `scenario/02-pre-existing` against `scenario/02-base` with both services' `.venv` linked to the scenario runner's: `FAILED`, "its runner gives no per-test results". With the fix: `OK`, `pre-existing`, "with the same output", as with a real `.venv`.

## Decision

- `dependency_folders` also takes a path git lists without `/` when it is a link to a folder (`linked_dependency_folder`): one outside the repo, or another ignored dependency folder inside it (by its name). A link to anything else in the repo (a tracked `src/` named `node_modules`) is never taken: the base would run the head's files through it. A link to nothing, or to a file, is not taken.
- The rest is as before: the check for a link into the repo inside the folder (a workspace package, an editable install) still applies, through the link; the folders still go into a kept base result's key, so a result kept without the link is never reused.
- **Test, written first and seen failing:** `a_dependency_folder_that_is_a_link_to_one_elsewhere_is_linked` in `crates/core/src/blame.rs`.

## Consequences

- The tamper guard's old-tests run (`oldtests.rs`) uses the same list, so it gets the linked folder too.
- A base result kept before this change for such a repo has another key, and the base runs again once.

## Not done

- When the base worktree lacks a dependency for another reason, a base step's missing interpreter or module still reads as a base failure, not as setup needed; the note then says the failure blocks, which errs toward blocking.
