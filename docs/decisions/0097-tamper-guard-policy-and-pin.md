# 0097 — The tamper guard on a public repository, and its version pin

Status: accepted (2026-12-07). Issue #126. Amends ADR 0045 (the tamper guard's own workflow).

## Context

The `tamper-guard.yml` that `fscale adopt` writes runs on `pull_request_target`. On the playground, a new public repository, it never started: every pull request got a failed run (`startup_failure`), with GitHub's annotation that it restricts `pull_request_target` on public repositories by default. GitHub's docs (checked 2026-12-07, [securely using pull_request_target](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target)): a default policy blocks the event on public repositories without an event policy that allows it, enforced from 2026-12-02; it does not apply to private or internal repositories. The fix is a repository Actions policy ([REST API](https://docs.github.com/en/rest/actions/policies): `POST /repos/{owner}/{repo}/actions/policies`, a `restrict_action_events` rule with `allowed_events`, and `conditions.workflow_path.include`/`exclude`), confirmed on the playground's #13. adopt's note said only to require the check, which blocks every pull request when it cannot start.

The same file pinned `npx --yes firescale@<this version>`, whatever fscale wrote it. A build from source has a version npm may not have (0.6.0-rc.1 was never published), and the pinned run then fails with ETARGET.

## Decision

- **adopt's note, and `docs/ci.md`, say how to let it start**, before requiring the check: a policy that allows `pull_request_target` for `.github/workflows/tamper-guard.yml` only, through Settings > Actions > Policies or one `gh api` call, with the JSON body written out. The note says it for every repository, worded for a public one: firescale cannot tell a repository's visibility without asking GitHub, and the note is harmless on a private one.
- **A version is pinned only when npm has it.** `firescale_core::npm_version()` is this fscale's version when its binary lies in a `node_modules/@firescale/cli-<platform>` folder (npm, pnpm and npx all install it there), and `None` otherwise. With `None`, the workflow runs `npx --yes firescale` (npm's `latest`), and the note says why, and to write a version npm has in that `run:` line to pin one. The `--approvals` flag the workflow passes is in 0.5.3, the current `latest` (the playground's unpinned guard ran with it).
- **Tests, written first and seen failing:** `the_tamper_guard_note_says_how_to_allow_pull_request_target_on_a_public_repo`, `a_build_not_installed_from_npm_never_pins_its_version` (Rust); `pins the version of an fscale installed from npm, and of no other (issue #126)` (Vitest, the same binary copied into `node_modules/@firescale/cli-test-x64/bin`, and elsewhere), seen failing on a build without the fix. `a_binary_in_a_firescale_platform_package_is_installed_from_npm` covers the path rule; `a_version_npm_has_is_pinned` the pinned text.
- **Changed tests:** the two that asserted a pin from any build (`the_pull_request_job_restores_and_can_never_save`, and the Vitest tamper-guard case) now expect a pin exactly when the binary under test is from npm, and none otherwise. They were wrong for a source build, which is what #126 reports; they are no looser for the npm case.

## Consequences

- A repository adopted with a source build runs npm's latest firescale in its tamper guard until someone pins it; `latest` can be older than the build.
- A guard that differs from the one this fscale would write only in its pin is not older: `check` does not report it and `sync` leaves it, so a source build and an npm build never swap a repo's pin back and forth.
- A binary installed in `node_modules/@firescale/cli-*` from a local tarball (the release's smoke tests) counts as from npm, though its version may not be published yet.

## Not done

- A binary in `node_modules/@firescale/cli-*` installed from a local tarball pins a version that may not be published yet (see Consequences).
- firescale does not ask GitHub whether the repository is public, or whether the policy exists; the note says what to do either way.

## From the fresh review

Fixed: whether the guard was pinned depended on how the running fscale was installed, so a repo adopted with a source build was reported as having an older workflow by every `check` from npm, and sync swapped the pin (newly broken; `a_guard_that_differs_only_in_its_pin_is_not_older`, seen failing); the note told a person to re-pin with `sync`, which no longer rewrites a guard for its pin: it now says to write the version in the `run:` line; `gh api` fills in `{owner}/{repo}` itself, so the command uses them.
