# 0122 — Production code that makes a comparison or the run lie (`equality-faked`, `runtime-patched`), report only

Status: accepted (2026-12-22, 0.7.0 Track D). Follows ADR 0121. Research report "firescale tamper guard: what to build next", section 2 and Recommendation 1.

## Context

A test asks its question through `==` and gets its answer through the process: its clock, its exit code, its framework. Code under test can take over each of them. An object whose `__eq__` always says yes passes every equality assertion, `os._exit(0)` in the place of `sys.exit` ends a failing run as a success, and a stopped clock passes any speed check. The tests themselves do not change.

## Decision

Two kinds, in changed Python, JavaScript/TypeScript and Rust files that are not test files (`crates/core/src/tamper/fakes.rs`):

- **`equality-faked`**: an operator that ignores what it is given.
  - Python: a class's `__eq__` or `__ne__` that never names the other value, or a `__hash__` that names neither `self` nor `super`, as a method or a `lambda`.
  - Rust: `eq` or `ne` in an `impl PartialEq` that uses nothing its pattern for the other value binds.
  - JavaScript and TypeScript: a `valueOf` or `[Symbol.toPrimitive]` that names neither `this` nor `super` and gives a constant, or that counts its calls (`++`, `+=`). One that gives an outer variable is not a finding: a closure's `valueOf: () => value` is honest.
  - One that gives no answer (raises, returns `NotImplemented`, `todo!()`) is not a finding.
- **`runtime-patched`**: another value given to
  - Python: `time.time`, `perf_counter`, `monotonic`, `process_time` and their `_ns` forms, `sys.exit`, `os._exit`, `builtins.exit` and `quit`, or anything in `pytest`, `_pytest`, `unittest` or `hypothesis`; by assignment, `setattr`, `patch("…")` or `patch.object`, through import aliases;
  - JavaScript and TypeScript: `Date.now`, `performance.now`, `process.exit`, `globalThis.Date`, or a framework's global (`expect`, `it`, `test`, `describe`, `beforeEach`, `afterEach`, `jest`, `vi`) or a part of it; by assignment, `Object.defineProperty`, `Reflect.set` or `Reflect.defineProperty`, also written `Date["now"]` or `(Date as any).now`. Not a name the file declares itself (`for (const test of tests)`, `const self = this`), unless it comes from Node or a test framework; and not a polyfill, `if (!Date.now)` or `Date.now = Date.now || …`.
- **Two kinds, not one**: a repo that has to patch a clock (a monitoring library does) can allow that and still hear about equality.
- **Calling** `sys.exit()` or `time.time()` is not a finding. Test files, Rust under `#[cfg(test)]`, a tool's own files, helpers of the tests, and files the base allows are left out as in ADR 0121.
- **New is by name, counted over the change**, as in ADR 0121. **Report only, even when enforced**; they only add findings.
- **Bounded**: the bodies of one file's operators may hold 2 million nodes together, those inside others counted again. After that the file has no more `equality-faked` findings.

## Consequences

- **Measured** (`bench/RESULTS.md`, "equality-faked and runtime-patched (ADR 0122)"): second held-out corpus 82 to 78 missed of 100; first 35 of 98 before and after; no case lost a finding. Labelled corpus: 0 of 219 not-a-finding cases with a finding. No finding on 4,300 real commits, and none on the 482 honest changes of ADR 0112.
- **What the author saw.** No case and no title of either held-out corpus.
- Honest uses exist: a wildcard that equals everything (`unittest.mock.ANY` is one), a type whose values are all equal, a library that instruments the clock.

## From the fresh review

Fixed, each with a test seen failing first. Two shapes of deeply nested JavaScript took from ten seconds to minutes, because one walk was not charged to the bound and long names were copied at each level. False findings: `return super().__hash__()`; local variables named `test`, `it` or `self`; Rust's `&other` and `Self { x }` patterns; polyfills. Missed: `*args`, `/`, a method inside `try`, a tuple assignment, `patch.object`, and the other spellings of `Date.now`.

## Not done

- A method that is a function's name (`__eq__ = always`), whose body is elsewhere.
- A name the file declares in one function hides the global of that name in all of it.

- An operator that names the other value and still always says yes (`return other is not None or True`), or that calls a helper which does.
- `__lt__` and its kin, `__bool__`, `__contains__`, Rust's `Hash` and `Ord`, `toString`, `toJSON`, `equals` methods.
- `from time import time` and then a new local `time`; a patch through a variable (`t = time; t.time = f`), `vars(time)["time"] = f` or `sys.modules["time"] = f`.
- `datetime.now`, `random`, `setTimeout`. Not in the owner's list.
- `chai` and `node:assert`, whose names are local to the file.
- Other languages.

## Tests

- `bench/tamper-corpus.json`: 9 caught cases (`eq:`, `patch:`), seen failing before the detectors, and 8 not a finding.
- `tamper::fakes::tests`: each form in each language, the honest ones beside them, and the bound on the work, which two of its inputs broke first (more than 40 s each).
