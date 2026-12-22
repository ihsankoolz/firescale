# 0128 — A cap on how deep a test file is nested

Status: accepted (2026-12-22), the owner's decision. Adds to ADR 0042 (a file that cannot be read is a finding).

## Context

Some readers ask a syntax node for its parent, which tree-sitter finds from the root each time. In code nested thousands of levels deep that takes the square of the depth. A test file with one line of 20,000 calls inside calls took the guard 10 s in TypeScript and 16 s in Dart, and more grows fast. Nobody writes such a test, but a change could make the guard so slow that a time limit ends it.

The owner's words: a depth cap for deeply nested calls; past it, "not judged", never a silent pass.

## Decision

- **A test file whose syntax tree is more than 1,000 levels deep, on either side, is not judged.** That is the existing `not-checked` finding, so it blocks under `"enforced"` as a file tree-sitter cannot read does. Its text says why and what to do: "not judged: this file is nested more than 1,000 levels deep, so its tests and assertions were not compared; nest it less, or split it".
- The depth is measured once per side before the file is read, with a cursor and no recursion.
- **Levels, not calls.** A call in the argument of a call is two levels or more, by the language; a link of a chain and an operator are levels too.
- **Why 1,000.** The deepest of 9,262 real source files (22 open source repos and the negative set's clones) has 138 levels.
- **An `allow` for `not-checked` does not excuse such a file.** It was written for files tree-sitter cannot read; with it a test could go unseen behind nesting. The file is left out only when `allow` also covers what was not compared: `test-deleted`, `test-skipped`, `assertion-removed` and `assertion-weakened`.
- **Python indented more than 300 levels deep is not parsed.** Past 511 levels tree-sitter's scanner for Python ends the whole process, so a stop hook ended with neither a finding nor a block. Python itself refuses more than 100 levels, so no such file runs. A test file like that is `not-checked`, as one that cannot be read; a production file gives no finding, as one with syntax errors that no reader understands.
- **Production files have no cap, because they need none.** Their readers go down once and carry the nodes around with them; the one for `test-special-cased` now does too (a chain of 1,000 `if ... else` in one Python expression took 9 s, and 2,000 longer than 20 s; now 5,000 take 2.3 s). 10,000 levels of calls, blocks, `else if`, operators, JSX or functions take at most 0.25 s, and a read of `NODE_ENV` at the bottom is still found.
- `blame`, which reads the names of the tests in a changed Rust file, does not use the cap: no names there would let a failure count as another's.

## Not done

- The readers of tests keep asking for parents, and the cap limits depth, not how many deep lines there are. Ten lines of 450 `expect(` inside each other take 3.4 s, 500 lines of 450 calls 3.5 s; both are far from the 10 minutes a stop hook has.
- A file that is too deep on the base stays a finding until a reviewer has looked, whatever the change does to it, like one that cannot be read there.
- Suppressions in a file past the cap are still counted: that reader is not slowed by depth.

## Consequences

- 20,000 calls deep: 0.1 s in TypeScript (10.4 s before), 0.2 s in Dart (16 s before).
- Failing tests first: `depth.rs` for the ten languages and for a long chain, and `tamper.test.ts`, "does not judge a test file nested past the cap".

## From the fresh review

Fixed, each with a test seen failing first: the `allow` hole, the slow reader of Python production code and the crash on deep indentation (the last two are older than this change). The cap went from 2,000 to 1,000, since many lines just under 2,000 still took over 10 s.
