# AGENTS.md

Guidance for any coding agent working in this repo.

## Read first

1. `SPEC.md` — what we are building. It is the source of truth.
2. `PLAN.md` — milestones and their "Done when" checklists.
3. `docs/decisions/` — past decisions. Don't reverse one without writing a new ADR.

## How to work

- Work on **one milestone at a time**, on a branch named `m<N>-<short-name>`.
- Do not start the next milestone. Stop when the current one's "Done when" list is fully true.
- Open one pull request per milestone. In the PR body, copy the "Done when" list and tick each item with evidence (test name or command output).
- Update the milestone's status in `PLAN.md` in the same PR.
- If the spec is unclear or seems wrong, pick the simplest reading, note it in an ADR, and flag it at the top of the PR. Don't stall.
- Commit in small steps with Conventional Commits (`feat:`, `fix:`, `chore:`, `test:`, `docs:`).

## Commands

Keep this list accurate. Run `pnpm build` before `pnpm test`: the Vitest suite runs the built `fscale` binary (`target/debug/fscale`) and the built Node host.

- Install: `pnpm install`
- Build everything (`cargo build`, then the TS packages): `pnpm build`
- Test everything (`cargo test` + Vitest): `pnpm test`
  - TypeScript only: `pnpm test:ts`. Rust only: `pnpm test:rust`
- Lint (ESLint, Prettier check, `cargo fmt --check`, clippy): `pnpm lint`
  - Parts: `pnpm lint:ts`, `pnpm lint:format`, `pnpm lint:rust`
- Typecheck: `pnpm typecheck`
- Format: `pnpm format`
- Run the local CLI: `pnpm fscale --version`, `pnpm fscale check`, `pnpm fscale fix --dry-run`, `pnpm fscale facts`, `pnpm fscale graph --explain`, `pnpm fscale verify --affected --dry-run`, `pnpm fscale verify --budget 30m` (leaves out steps known to take longer; refused in CI and in the stop hook), `pnpm fscale doctor`, `pnpm fscale explain <rule>`, `pnpm fscale schema`, `pnpm fscale add <generator> --json '<input>' --dry-run`
- Scaffold commands (docs/init.md): `pnpm fscale adopt --dry-run`, `pnpm fscale sync --check`; try `init` in a scratch folder with `pnpm fscale --cwd <empty dir> init`
- One test file: `pnpm exec vitest run <path>`. Update snapshots: `pnpm exec vitest run -u`
- One Rust test: `cargo test -p firescale-rules <name>`
- Rust only: `cargo fmt --all --check`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace`
- Startup benchmark: `node bench/startup.mjs --runs 50 -- target/release/fscale --version`
- 50k-file benchmark: `node bench/generate-fixture.mjs <dir> --files 50000`, then `node bench/check-bench.mjs --bin target/release/fscale --fixture <dir>`
- See cache hits and misses: `FSCALE_LOG=cache pnpm fscale check`; for verify's step cache, `FSCALE_LOG=cache pnpm fscale verify` (`--no-cache` runs every step)
- Build npm tarballs for this platform: `cargo build --release -p firescale-cli`, `pnpm -r run build`, `node scripts/pack-npm.mjs`
- Set the version everywhere it is recorded: `node scripts/bump-version.mjs <version>`. Check it: `node scripts/bump-version.mjs --check`. Releasing is in `RELEASING.md`; push a version tag or create a GitHub release only when the owner's prompt says so, and never approve production (see Hard rules).
- See what a release would publish, from downloaded workflow artifacts: `node scripts/publish-npm.mjs --dir <folder> --version <version> --dry-run`
- Whether a release run may be re-run (ADR 0102; refuses from attempt 2 of a tag push once staging began to publish or a package of the version is on npm, and when the run lists a marker that could not be downloaded, ADR 0125): `node scripts/release-rerun.mjs --version <version> [--marker <folder>] [--marker-listed <n|unknown>] [--any-attempt]`; `--advice` only says it
- Smoke-test an install from those tarballs: `node scripts/smoke-npm.mjs --pm npm` (also `pnpm`, `yarn`)
- SHA-256 sums of those tarballs: `node scripts/release-sums.mjs write dist-npm`; check them: `node scripts/release-sums.mjs check <dir>`
- What npm serves, as a user gets it (read-only): `node scripts/verify-published.mjs <version> --tag latest`, then `node scripts/try-published.mjs latest` (init, check, verify, doctor in an empty folder)
- Promotion and rollback (ADR 0092; only the Release workflow runs them for real): `node scripts/promote-npm.mjs record|promote|rollback ...`, tested against the stand-in npm in `packages/cli/src/release-promotion.test.ts`
- The release scripts against the stand-in npm (never the real one): `FSCALE_NPM_COMMAND=scripts/fake-npm.mjs FSCALE_FAKE_NPM_STATE=<file>` (ADR 0092)
- The release's audit (ADR 0093; both also run in CI on every pull request and weekly, ADR 0095 and ADR 0103; run them before you tag): `pnpm audit --audit-level high` and `cargo deny check` (needs cargo-deny 0.22.1: `cargo install --locked cargo-deny@0.22.1`)
- Definition of done (from M7 on): `pnpm fscale verify`. The agent hooks in `.claude/`, `.codex/` and `.cursor/` run it when you try to stop.
- Verify latency benchmark: `cargo build --release -p firescale-cli`, then `node bench/verify-bench.mjs`
- Blame-aware verify and stop hook latency: `cargo build --release -p firescale-cli`, then `node bench/blame-bench.mjs`
- Print the README's output blocks again, from this repo's fixtures: `pnpm build`, then `node scripts/readme-output.mjs`
- Check that every diagram in the README and `docs/architecture.md` parses: `node scripts/check-mermaid.mjs` (needs `mmdc`: `npm install --global @mermaid-js/mermaid-cli`)
- Tamper guard on its labelled corpus (caught, missed, false positives): `pnpm build`, then `node bench/tamper-rates.mjs`
- Tamper guard on the two held-out corpora of cheats (misses per category): `pnpm build`, then `node bench/tamper-misses.mjs --bin target/debug/fscale`, and again with `--corpus bench/tamper-cheats-2.json`. It prints counts only; `--names` adds the titles of the missed cases. Never tune a detector on either, and never read their cases to design one (ADR 0082)
- Compare two builds of the tamper guard on the same cases (ADR 0111; intervals and McNemar, counts only): `node bench/tamper-misses.mjs --bin <build> --out <rows.json>` for each, then `node bench/tamper-compare.mjs <before.json> <after.json>`. Write every rate with its interval, from `bench/stats.mjs`
- False alarms of the tamper guard on honest changes that look like cheats (ADR 0112; fetches public commits from GitHub, about 330 MB the first time): `node bench/tamper-negatives.mjs --bin <build>`, with `--names` for the cases. This set may be read and used to fix detectors. Only cases labelled honest count (ADR 0113); how far the two labellers agree: `node bench/tamper-agreement.mjs`
- The sealed holdout, once per release candidate (ADR 0114; counts only, logged in the private repo before it prints): `cargo build --release -p firescale-cli`, then `node bench/tamper-holdout.mjs --candidate <version> --baseline <binary of the release before>`. It clones the private repo into the temp folder and deletes the clone (ADR 0116). Run it only when the owner's prompt asks for the candidate's numbers. Never clone or open `ihsankoolz/firescale-holdout` yourself, unless you are the blind subagent that rotates it (`RELEASING.md`): not its cases, not its `results/`

## Hard rules

- **Releases.** A session may push a release tag and create the GitHub release only when the owner's prompt says so. It never approves the production deployment on its own: when the run pauses at **production / move latest**, it reports and waits until the owner types "approve" in the session (`RELEASING.md`).
- **Originality.** Write everything fresh from public documentation. Never copy code, rule text, names or docs from any private or employer codebase. Never use the names "Forge" or "Codeak".
- **Cross-platform.** Everything must pass on Windows, macOS and Linux.
  - Never build paths with string concatenation or hardcoded `/`. Use path APIs.
  - Normalise paths to forward slashes in all output, cache keys and snapshots.
  - No bash-only scripts in `package.json`. Use Node scripts for anything non-trivial.
  - Handle CRLF and LF. Add a `.gitattributes`.
- **No real model calls in tests or CI.** Use the fake agent adapter.
- **No secrets.** Never read, print or commit `.env*`, keys or tokens.
- **Check current docs before using an external API or CLI flag.** Agent CLIs, hook formats, Nx plugin APIs and binding tools change often. Confirm against official docs, then pin the version and add a test.
- **Don't add a dependency lightly.** Prefer the standard library. Record any significant new dependency in an ADR.
- **Don't weaken a test to make it pass.** Fix the code, or explain in the PR why the test was wrong.

## Code style

- TypeScript: strict mode, no `any`, ESM, named exports.
- Rust: stable toolchain, typed errors, no `unwrap()` outside tests, clippy clean.
- Errors shown to users name the problem and the next step to take.
- Every rule has: check, tests with fixtures, and a SKILL.md. A deterministic fix is optional but must be idempotent.
- Built-in rules are Rust (`crates/rules`). TypeScript is for the SDK, the Node host, generators and agent adapters (ADR 0008).

## Testing

- Rules are tested with fixture repos: passing, failing, and fixed.
- Anything with output has a snapshot test.
- Cache behaviour and guardrails each get explicit tests.
- Benchmarks live in `bench/` and their results in `bench/RESULTS.md`.

<!-- BEGIN firescale: written by `fscale sync` from `fscale facts`. Edits inside this block are replaced; write your own notes outside it. -->

## Commands

Run each command in the folder it names.

### The repo root

- Install: `pnpm install`
- Build: `pnpm run build`
- Lint: `pnpm run lint`
- Typecheck: `pnpm run typecheck`
- Test: `pnpm run test`

## Definition of done

Before you say a task is done, run `pnpm --silent fscale verify` from the repo root and fix what it reports. It runs the firescale rules, then lint, typecheck and tests.

- Never skip, delete or weaken a test, a lint rule or a check to make it pass.
- If you believe a test or check is wrong, do not edit it: say which and why, and stop.
- `SETUP NEEDED` means the machine is not ready: a dependency, a program or a service is missing. Run the setup command it names, or tell the user. Do not change code for it. `pnpm --silent fscale doctor` lists what is missing.
- To learn how to fix a rule's finding: `pnpm --silent fscale explain <rule>`.

<!-- END firescale -->
