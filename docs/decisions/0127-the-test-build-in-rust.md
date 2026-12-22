# 0127 — Rust code that asks for the test build

Status: accepted (2026-12-22). `cfg!(test)` is the owner's decision, built. `#[cfg(not(test))]` is the owner's decision too, **not built yet**: it breaks the owner's own rule for merging, below. Adds to ADR 0121 (`test-detected`).

## Context

`cfg!(test)` and `#[cfg(not(test))]` ask at build time what `PYTEST_CURRENT_TEST` asks at run time: is this the tests? ADR 0121 left them to the owner, who decided: a `test-detected` finding only when the change adds it, and report only for good (ADR 0126).

## Decision

- **`cfg!(…)` that names `test`** in Rust code that is not a test, also as `cfg!(not(test))`, among other conditions, and inside another macro's arguments, is `test-detected`. `feature = "test"` is another thing and is not counted, nor is code under `#[cfg(test)]`.
- **Only what the change adds**: places are counted over the whole change, as for the rest of the kind. One that was there, or moved to another file, is no finding.
- **Report only for good.** Blocking is set by kind, so `test-detected` can block only if these findings are first made a kind of their own.

## `#[cfg(not(test))]`, measured and held back

Built and measured with the rest, then taken out of this change:

|                                             | With `cfg!(test)` only | With both |
| ------------------------------------------- | ---------------------- | --------- |
| First held-out corpus, missed of 98         | 31                     | 30        |
| Second held-out corpus, missed of 100       | 77                     | 76        |
| Labelled corpus, clean cases with a finding | 0                      | 0         |
| Negative set, outright of 324               | 81                     | **82**    |

- The one new false alarm is `hand-33`, a clock that tests can set: `#[cfg(not(test))] fn now()` beside `#[cfg(test)] fn now()`.
- The rule for this work is to merge nothing that adds a false finding. And ADR 0115's bar for 0.7.0 is at most 81 of 324: with 82 the target is missed, and every new kind stays advisory, whatever the holdout says.
- **Leaving out such pairs would fit the case and open a hole**: a fake answer for the tests beside the real code is exactly how the cheat is written too.
- The bar is a net count (ADR 0115): one old false alarm fixed first would make room for this one.
- **The owner's decision (2026-12-22): left out of 0.7.0**, and not to be offset with another fix, though the bar is a net count. It waits for the false-alarm round after 0.7.0. The code is in the closed pull request #190, branch `cfg-not-test`.

## Consequences

- **Measured** (`bench/RESULTS.md`, "`cfg!(test)` (ADR 0127)"): second held-out corpus 78 to 77 missed of 100; first 31 to 31 of 98; no case lost a finding. Labelled corpus 0 of 252 clean cases with a finding. Negative set 81 of 324 before and after. 1,800 real commits of twelve repos, three of them Rust: no finding.
- Which cases of the second corpus changed was not looked at.

## Not done

- `#[cfg_attr(not(test), …)]`, a `cfg` that a build script sets for the tests, and `debug_assertions`, which is on under `cargo test` and in every debug build.
- Code compiled only for the tests that does not look so in its own file: `src/tests.rs` under `#[cfg(test)] mod tests;` in another file, and items under `#[cfg(all(test, unix))]`. A `cfg!(test)` there is a finding though it is no production code. It is rare, and only reported.
- `build.rs`, `benches/` and `examples/` count as production code, as for the rest of the kind.
- A `cfg!(test)` taken out in one place and put in another cancel out, whatever each does.
- `cfg_if!` with `if #[cfg(test)]`.
- A condition longer than 2,000 characters.

## Tests

- `bench/tamper-corpus.json`: 5 `env: rs:` cases (2 caught, seen failing first; 3 not a finding).
- `tamper::undertest::tests::rust_that_asks_for_the_test_build`.

## From the fresh review

Fixed, each with a test seen failing first: 500 `cfg!(test)` in a file used up the limit on reads, so a new read of `CI` after them was no longer found (blocking); a comment inside the condition was read as part of it, which gave a false finding on `// see the test in io.rs` and missed `/* " */ test` (blocking). The choice of fixing another alarm first, and the last three limits above, are the review's too.
