# 0094 — A pnpm override for cross-spawn

Status: accepted (2026-12-04). Follows ADR 0093 (the release audit).

## Context

The release run for `v0.6.0-rc.1` (run 47316559345) failed at its audit job: `pnpm audit --audit-level high` found cross-spawn 7.0.6 with GHSA-ghv9-86vm-4v8m (critical, command injection on Windows when spawning batch files) and GHSA-m6qr-m48x-3xhh (high, argument injection on Windows via backslashes before a double quote), both patched in 7.1.0. It comes in only through eslint (`eslint`, `@eslint/js`, `eslint-config-prettier`, `typescript-eslint`: 14 paths), a dev dependency. Nothing was built or published.

eslint 10.14.0 asks for `cross-spawn ^7.0.6`, so a newer eslint is not needed: an override inside its own range is enough.

## Decision

- `pnpm-workspace.yaml` gets `overrides: { cross-spawn: ^7.1.2 }`, next to the workspace's other pnpm settings (`minimumReleaseAgeExclude`). pnpm writes the override into `pnpm-lock.yaml`, so a frozen install in CI uses it.
- The lockfile now resolves one cross-spawn, 7.1.2, everywhere.
- **Test, written first and seen failing:** `dependency-overrides.test.ts` checks the override in `pnpm-workspace.yaml` and in the lockfile, and that every cross-spawn the lockfile resolves is 7.1.2 or later.

## Consequences

- `pnpm audit --audit-level high` passes on this branch (exit 0). Two moderate advisories remain; the audit's threshold is high, as ADR 0093 set.
- The override outlives the need for it. Once eslint asks for `^7.1.0` or later itself, the override can go, and the test with it, in one pull request.

## Not done

- Nothing yet runs the audit before a release; a follow-up pull request adds it to CI.
