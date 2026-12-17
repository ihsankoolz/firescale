# 0107 — CI builds and tests on the declared Rust version

Status: accepted (2026-12-16). Asked for by the owner (DECISIONS.md, rc.4 run, "Needs your decision": an MSRV job). Amends ADR 0033 (the declared minimum) and ADR 0106 (Dependabot's holds).

## Context

`Cargo.toml` declares `rust-version = "1.85"`. Every CI job builds with `rust-toolchain.toml` (1.97.0). So nothing checked the declared minimum: ADR 0106 held `tree-sitter` and `tree-sitter-language` by hand, and a grouped Dependabot pull request that moved any other crate past 1.85 would pass.

**It was already broken.** Before writing the job, the workspace was built and tested with Rust 1.85.1 on `main` at 851fdce (`cargo +1.85 test --workspace --locked`): cargo refused, because `globset 0.4.21` and `ignore 0.4.34` declare Rust 1.88. Both have been pinned there since the first commit that used them (2026-11-11), so firescale has never built on its declared minimum.

## Decision

- **A job `msrv`** in `ci.yml` (shown as `rust msrv (declared rust-version)`). It reads the version from `Cargo.toml`'s `rust-version` (never written a second time), installs that toolchain (`--profile minimal`), then runs `cargo +"$MSRV" build --workspace --all-targets --locked` and `cargo +"$MSRV" test --workspace --locked`. `+toolchain` takes precedence over `rust-toolchain.toml`; `--locked` tests `Cargo.lock` as it is, which is what a dependency update changes. Node and pnpm are installed as in the Linux job, since some Rust tests start them. Its own `rust-cache` key.
- **When it runs:** with exactly the Linux job's condition: every push with code changes (a Dependabot branch included), the nightly run and a run by hand, not the weekly audit. **The required `tests` check needs it**, so a failure fails the pull request.
- **Keep 1.85, as the owner named it:** `globset` is pinned to `=0.4.19` (0.4.20 declares 1.88) and `ignore` to `=0.4.29`. `ignore 0.4.30` declares no `rust-version` but does not compile on 1.85 (`let` chains, error E0658), and 0.4.31 and later declare 1.88. Found by building each candidate on 1.85.1; 0.4.29 is the newest that compiles.
- **Dependabot holds them**: `globset >=0.4.20` and `ignore >=0.4.30`, as `tree-sitter` is held (ADR 0106), so the weekly grouped pull request does not fail on them every week. The job, not the hold, is what catches the next one.

## Tests

Written first and seen failing:

- `msrv.test.ts`: `builds and tests the workspace on the rust-version Cargo.toml declares, with the lockfile as it is` (the version read from `Cargo.toml`, never written in the job; `--locked`; nothing lets it pass on error) and `runs whenever the Linux tests run, and fails the required \`tests\` check`. Both failed: `job msrv` not found.
- `dependabot.test.ts`: `holds globset and ignore below the versions that need Rust 1.88, and pins them there (ADR 0107)`. Failed on the missing holds.

With the pins, `cargo +1.85 test --workspace --locked` on macOS (arm64): every crate built; one test failed once, `a_refused_connection_to_a_declared_service_that_is_down_is_seen_while_running`, and passed five times out of five alone (see Not done). The whole suite on the pinned 1.97.0 passes with the older crates (`pnpm --silent fscale verify`).

## Consequences

- `globset` and `ignore` go back two and five patch releases. What changed in the newer releases was not reviewed release by release; the full suite, which covers firescale's walker and its gitignore handling, passes with the older ones. `cargo deny check` passes.
- One more Linux job on every code push, about the length of the Linux build and Rust tests.
- To move either crate, or `tree-sitter`, raise `rust-version` first (the owner's call), then drop the hold.

## Not done

- **Raising `rust-version` to 1.88 instead** would keep the newer `globset` and `ignore` (still below `tree-sitter`'s 1.90). The owner named 1.85, so 1.85 is kept; this is the alternative if the older crates ever matter.
- **A flaky Rust test, pre-existing:** `a_refused_connection_to_a_declared_service_that_is_down_is_seen_while_running` picks a port that is closed when it looks, and another test running at the same time can open it before the check. Seen once in this run, on 1.85; it can fail any job that runs the Rust tests. Not changed here. **Fixed in 0.6.2** (the owner's decision): the four tests that only probe a closed port use port 1, which no system hands out to a listener on port 0, after checking that nothing listens there; `a_closed_port_is_one_no_system_hands_out` holds it (seen failing on the old helper).
- The scaffold's CI for a user's repo (`core/ci-exists`) has no such job.
- **Cargo's MSRV-aware resolver** (`resolver = "3"`, or `incompatible-rust-versions = "fallback"` in `.cargo/config.toml`) would prefer versions that build on `rust-version` when the lockfile is updated. Not turned on: it changes how every later update resolves, and whether Dependabot honours it was not checked. The job catches what it would have avoided.

## Addendum: `rust-version` is 1.88 (0.6.2, the owner's decision)

**Decision** (the owner, 2026-12-17): raise `rust-version` to 1.88 and drop the pins. 1.85 was the owner's number, not a need: users get a prebuilt binary, so the declared minimum matters only to a build from source, and holding `globset` and `ignore` back meant missing their fixes for no gain.

- `Cargo.toml`: `rust-version = "1.88"`, `globset = "=0.4.22"` and `ignore = "=0.4.35"`, the newest of each (both declare Rust 1.88). Only those two moved in `Cargo.lock`.
- `.github/dependabot.yml`: the `globset` and `ignore` holds are gone. The `tree-sitter` and `tree-sitter-language` holds stay: their next versions need Rust 1.90.
- The `msrv` job is unchanged: it reads the version from `Cargo.toml`, so it now builds and tests on 1.88.
- Checked: `cargo +1.88 build --workspace --all-targets --locked` and `cargo +1.88 test --workspace --locked` (rustc 1.88.0, macOS arm64): every test passed. `cargo deny check` passes.

**Changed tests** (the owner's decision reverses what they held; each is as strict as before and was seen failing on `main`):

- `dependabot.test.ts`, `holds the crates whose next versions need a newer Rust than rust-version (ADR 0033)`: asserted `rust-version = "1.85"`, now `"1.88"`; its two holds are unchanged.
- `dependabot.test.ts`, `holds globset and ignore below the versions that need Rust 1.88, and pins them there (ADR 0107)` is replaced by `holds neither globset nor ignore, and pins versions at least as new as those that need Rust 1.88 (ADR 0107, addendum)`: no hold for either, and pins at or above 0.4.22 and 0.4.35 (a lower bound, since Dependabot moves them up).
