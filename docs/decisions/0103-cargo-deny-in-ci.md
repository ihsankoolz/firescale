# 0103 — cargo-deny in CI, and serde and serde_json updated

Status: accepted (2026-12-15). Amends ADR 0093 ("only in the release") and ADR 0095 (which moved only `pnpm audit` into CI).

## Context

The `v0.6.0-rc.3` release run (49553523512, 2026-12-15) stopped at its `audit` job, before any build. Nothing was published. `pnpm audit` passed (2 moderate). `cargo-deny check` failed with `advisories FAILED, bans ok, licenses ok, sources ok`:

- Three RustSec vulnerabilities in `serde_json` 1.0.154, all fixed in 1.0.157 (published 2026-12-07): RUSTSEC-2026-0649 (`RawValue` deserialized from a `Map` skips JSON validation), RUSTSEC-2026-0650 (a crafted `RawValue` input gets past the nesting limit and can overflow the stack), RUSTSEC-2026-0659 (deserializing into a map with `bool` keys, on a non-ASCII key).
- Three yanked crates: `serde`, `serde_core` and `serde_derive` 1.0.229. serde 1.0.230 was published on 2026-12-08.

firescale's exposure is low. It does not enable `serde_json`'s `raw_value` feature, which the first two need, and it deserializes no map with `bool` keys. But `deny.toml` fails every RustSec vulnerability and every yanked crate, whatever their reach (ADR 0093), and that holds.

Why it surfaced at the tag: the workspace pins both crates exactly (`=1.0.229`, `=1.0.154`, since 2026-11-11), so nothing moved them past the fixes. cargo-deny ran only in the release (ADR 0093). ADR 0095 brought only `pnpm audit` into CI. The rc.2 run's audit passed on 2026-12-07, so all six findings appeared between then and this tag, and no pull request checked for them.

The owner asked for the fix, and for this not to happen again.

## Decision

- **`serde = "=1.0.230"`, `serde_json = "=1.0.157"`** in the workspace `Cargo.toml`. `cargo update -p serde -p serde_json` moves `serde_core` and `serde_derive` to 1.0.230 with them. Nothing else in the lockfile changes. `cargo deny check` gives `advisories ok, bans ok, licenses ok, sources ok`. crates.io lists none of the four new versions as yanked.
- **CI's `audit` job runs cargo-deny too**: the release's own steps (`Install Rust`, `Install cargo-deny 0.22.1` with its SHA-256 checked, `cargo-deny check`), after `pnpm audit`. That job already runs on every pull request, on the weekly schedule (Monday 01:41 UTC) and by hand, and fails the required `tests` check. So a new RustSec advisory or a yanked crate now fails the next pull request, or the weekly run, not the tag.
- **Both audits always run.** The cargo-deny steps carry `if: ${{ !cancelled() }}`, in both workflows, so a failing `pnpm audit` no longer hides a RustSec finding until the next run. The job still fails when either fails.
- **One set of steps.** `ci-audit.test.ts` requires the cargo-deny steps of the two `audit` jobs to be the same text, so the version, the SHA-256 and the command cannot drift apart. Seen failing before `ci.yml` changed.
- **Before a tag, the audit runs once more.** `RELEASING.md` gets a new step 3: just before tagging, on an up-to-date `main`, run `pnpm audit --audit-level high && cargo deny check` with cargo-deny 0.22.1. An advisory published between the version pull request and the tag would otherwise still stop the release. That stop is harmless (nothing is built), but it costs a re-tag.
- **What to do when the audit stops a release**: `RELEASING.md` now says to fix the dependency in a pull request and tag the same version again. Nothing was built or published, and a re-run would check the same commit.

## Consequences

- A pull request can fail for a RustSec advisory or a yank published that day, against code it did not touch, as ADR 0095 already accepted for npm advisories. The fix is a dependency update in its own pull request, or an `ignore` in `deny.toml` with its reason.
- The CI audit job takes longer: `rustup toolchain install` and cargo-deny's fetch of the RustSec database and the crates.io index, about a minute.
- The exact pins stay. They are the reason a fix needs a pull request, and the weekly run is what finds the need.

## To release 0.6.0-rc.3

Nothing of it was published, so the same version is tagged again on this fix's merge commit: delete the tag (`git push origin :refs/tags/v0.6.0-rc.3`, `git tag -d v0.6.0-rc.3`), then tag the merge commit `v0.6.0-rc.3`. The release's `check version` job checks the tagged commit is on `main`.

## From the fresh review

Nothing newly broken. Taken: step 3 pulls `main` before auditing it and names cargo-deny 0.22.1; cargo-deny runs even when `pnpm audit` failed.

Not done:

- Nothing opens the fix: with exact pins, a person updates the dependency after the weekly run or a pull request fails. Dependabot (or Renovate) for Cargo and npm would open those pull requests. It is a new tool acting on the repo, so it waits for the owner (DECISIONS.md).
- GitHub turns off a scheduled workflow on a public repository after 60 days with no activity, and notifies only whoever last changed the cron line. A quiet repo can lose its weekly audit without notice. Pre-existing (ADR 0095).
- An advisory published between step 3 and the tag still stops the release. That stop is cheap (nothing is built), and the fix is a re-tag.
- The test compares the cargo-deny steps, not job-level settings (checkout options, `env:`). Low risk.
