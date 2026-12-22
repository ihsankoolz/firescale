# 0128 — A cap on how deep a test file is nested

Status: accepted (2026-12-22), the owner's decision. Adds to ADR 0042 (a file that cannot be read is a finding).

## Context

Some readers ask a syntax node for its parent, which tree-sitter finds from the root each time. In code nested thousands of levels deep that takes the square of the depth. A test file with one line of 20,000 calls inside calls took the guard 10 s in TypeScript and 16 s in Dart, and more grows fast. Nobody writes such a test, but a change could make the guard so slow that a time limit ends it.

The owner's words: a depth cap for deeply nested calls; past it, "not judged", never a silent pass.

## Decision

- **A test file whose syntax tree is more than 2,000 levels deep, on either side, is not judged.** That is the existing `not-checked` finding, so it blocks under `"enforced"` as a file tree-sitter cannot read does. Its text says why and what to do: "not judged: this file is nested more than 2,000 levels deep, so its tests and assertions were not compared; nest it less, or split it".
- The depth is measured once per side before the file is read, with a cursor and no recursion.
- **Levels, not calls.** A call in the argument of a call is two levels or more, by the language; a link of a chain and an operator are levels too.
- **Why 2,000.** The deepest of 9,262 real source files (22 open source repos and the negative set's clones) has 138 levels.
- **Production files have no cap, because they need none.** Their readers go down once and carry the nodes around with them. 10,000 levels of calls, blocks, `else if`, operators, JSX or functions take at most 0.25 s, and a read of `NODE_ENV` at the bottom is still found. So nothing there is left unjudged.
- `blame`, which reads the names of the tests in a changed Rust file, does not use the cap: no names there would let a failure count as another's.

## Not done

- The readers keep asking for parents. Within the cap that costs under a second.
- Suppressions in a file past the cap are still counted: that reader is not slowed by depth.

## Consequences

- 20,000 calls deep: 0.9 s in TypeScript (10.4 s before), 0.2 s in Dart (16 s before).
- Failing tests first: `depth.rs` for the ten languages and for a long chain, and `tamper.test.ts`, "does not judge a test file nested past the cap".
