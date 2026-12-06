# 0095 — The dependency audit in CI

Status: accepted (2026-12-04). Amends ADR 0093: its "only in the release" no longer holds for `pnpm audit`.

## Context

ADR 0093 ran `pnpm audit --audit-level high` only in the release, so that a new advisory against an old dependency would stop a release, not every unrelated pull request. The `v0.6.0-rc.1` release run (47316559345) then failed at that audit on cross-spawn through eslint (ADR 0094): the advisory was found at the tag, after the version pull request had merged. The owner asked for the same audit on every pull request and weekly, failing the job as the release's does, with the same command so the two cannot drift.

## Decision

- **A job `audit` in `ci.yml`**, with the release's steps for it: checkout, pnpm, Node 24, then `pnpm audit --audit-level high`. It reads `pnpm-lock.yaml`; nothing is installed or built. 15-minute limit.
- **When:** every pull request event (docs only or not; it is not gated on the `changes` job, since an advisory needs no change in this repo), a new weekly schedule (`41 1 * * 1`, Monday 01:41 UTC), and when started by hand. Not on pushes: the pull request run already covers the branch's head.
- **It fails the required check.** `tests` needs `audit`, so `tests (pull request)` fails when the audit does. A new high or critical advisory now blocks every pull request until a pull request fixes it. That is the owner's choice of "catch it earlier" over ADR 0093's reason.
- **The weekly run is the audit, with no test job.** `linux` and `docs` skip that schedule, and `desktop` now names the nightly cron instead of any schedule, so the weekly run spends no test minutes; only the small `changes` job also runs. Its `tests` check is named `tests (weekly audit)`.
- **One command.** `ci-audit.test.ts` reads the `pnpm audit` line of the `audit` job in both workflows and requires them to be equal, and the release's to be `pnpm audit --audit-level high`.
- cargo-deny stays in the release only: the owner asked for the pnpm audit.

## Consequences

- A pull request can fail for an advisory published that day, against code it did not touch. The fix is the same as at a release: a dependency update or override in its own pull request.
- The weekly cron string appears in three `if:` expressions (`linux`, `docs`, `audit`) and the `tests` name, and the nightly one in `desktop`'s `if:`. A test reads both crons from `on.schedule` and checks each place against them, so changing a cron in one place only fails it.

## From the fresh review

Fixed: `desktop`'s nightly cron was typed by hand in the test, so a new nightly cron in `on.schedule` alone would have stopped macOS and Windows at night with the test passing (newly broken by this change; the test now takes it from `on.schedule`); the count of places holding the weekly cron was wrong, and the `tests` name was not checked; the weekly run also runs `changes`.

- The weekly run and the nightly run each have their own concurrency group (a run on `main` is grouped by run id), so neither cancels the other.
