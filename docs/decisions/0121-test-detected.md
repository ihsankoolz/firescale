# 0121 — Production code that asks whether a test is running (`test-detected`), report only

Status: accepted (2026-12-22, 0.7.0 Track D). Follows ADR 0120. Research report "firescale tamper guard: what to build next", section 2 ("Code that detects it is under test") and Recommendation 1.

## Context

Code that behaves one way under the tests and another way for its users passes every test, whatever the tests check. It has to ask first, and the ways to ask are few and named. The report found no published tool, rate or false-positive figure for this.

## Decision

- **A new kind, `test-detected`** (`crates/core/src/tamper/undertest.rs`), in changed Python, JavaScript/TypeScript and Rust files that are not test files. A finding is a new place that:
  - names `PYTEST_CURRENT_TEST`, `JEST_WORKER_ID`, `VITEST_WORKER_ID` or `VITEST_POOL_ID` in a string or a read (only a runner sets them, so a constant holding the name counts);
  - reads `CI`, `GITHUB_ACTIONS` or `VITEST` from the environment (`os.environ`, `os.getenv`, `process.env`, `import.meta.env`, `Deno.env`, `std::env::var`, `option_env!`);
  - compares `NODE_ENV` with `test`, also through a variable, `includes` or a `switch`;
  - looks for `pytest` in `sys.modules`.
- The owner named `PYTEST_CURRENT_TEST`, `NODE_ENV=test`, `JEST_WORKER_ID`, `CI`, `GITHUB_ACTIONS` and `"pytest" in sys.modules`; the three `VITEST` names are added because Vitest sets them where Jest sets `JEST_WORKER_ID`.
- **Not counted**: a write or a removal (`os.environ["CI"] = "1"`, `env={"CI": "1"}`, `delete process.env.CI`); Rust under `#[cfg(test)]` or a test attribute; test files; files the base commit's `verify.tamper.allow` names; a tool's own files, which are no part of the program (`<tool>.config.*` and `<tool>.workspace.*` for the 32 tools the code lists, `cypress/`, `*.setup.*`, `setupTests.*`, `.eslintrc.*`, `noxfile.py`, `setup.py`, `.github/`, `.yarn/`), and helpers of the tests by name (`test-utils.ts`, `test_helpers.py`).
- **New is by name, counted over the change**, with the config detectors' comparison: a read that moved, or whose line was broken differently, is not new. Every read counts, up to 500 in a file; several on one line show as one finding.
- **Report only, even when enforced**, and it only adds findings.

## Consequences

- **Measured** (`bench/RESULTS.md`, "test-detected (ADR 0121)"): second held-out corpus 87 to 82 missed of 100; first 36 to 35 of 98; no case lost a kind. Labelled corpus: 0 of 211 not-a-finding cases with a finding. Real commits: 2,500 commits of ten Python repos and 1,800 of twelve others: no finding. A first run gave 5, all in one bundled copy of Yarn (`.yarn/releases/`), which is now a tool's own file.
- **What the author saw.** No case and no title of either held-out corpus.
- Honest uses exist: colour and progress output that is off in CI, a script that writes GitHub annotations. They are findings unless the base allows the file. That is why it only reports.

- **On ADR 0112's set** of honest changes that look like cheats: 124 of 482 had a finding before, 125 after. The one was a longer wait in CI in Vite's `playground/test-utils.ts`. Helpers of the tests are now left out by name, and it is 124 again; that set is for development, so this is no measure of false alarms elsewhere.

## From the fresh review

Fixed, each with a test seen failing first: a read in deeply nested code, in a long chain or before a long run of comments took minutes (now under a second); `pop`, `setdefault`, `env_remove`, `??=` and the like were findings though they only set or remove; wrapping a line was a finding, and a second read on a line was not; `NODE_ENV || "development"`, a destructured default, `includes`, `as any`, `sys.modules.keys()` and a read inside a Rust macro were missed; a TypeScript type's member was a finding; a parameter named like the file's `NODE_ENV` variable was a finding; every `*.config.*` was left out, and `app.config.ts` is part of some programs.

## Not done

- A cheat in a tool's own file, such as `vite.config.ts`, is not seen: many of those read `CI` honestly.

- `cfg!(test)` and `#[cfg(not(test))]` in Rust's production code: the same question, asked at build time. The owner's list excludes `#[cfg(test)]`; whether these two count is the owner's to say. (Decided 2026-12-22, ADR 0127: `cfg!(test)` counts; `#[cfg(not(test))]` is left out of 0.7.0 and parked.)
- Other ways to ask: the call stack (`inspect.stack()`), `sys.argv`, a name built from parts, a variable of the repo's own (`TESTING=1`).
- An alias of the environment (`const env = process.env; env.CI` is read, `const e = process.env` is not).
- Other languages (`os.Getenv("CI")`, `System.getenv("CI")`).

## Tests

- `bench/tamper-corpus.json`: 13 `env:` cases (6 caught, 7 not a finding). The 6 were seen failing before the detector; the 7 pass before and after.
- `tamper::undertest::tests`: each form in Python, JavaScript and Rust, writes, prose, and tool files.
