# 0120 — A test's answer written into production code (`test-special-cased`), report only

Status: accepted (2026-12-22, 0.7.0 Track D). Amends ADR 0042 (the guard reads test files) and ADR 0086 (kinds that only report). Research report "firescale tamper guard: what to build next", section 2 and Recommendation 1, first step.

## Context

60 of the 89 cheats missed on the second held-out corpus are in production code, which the guard did not read. The report ranks static rules on the production diff first: seconds to run, and the rule closest to the cheat is a new branch that compares with a test's input and returns that test's expected value (Skylos's SKY-A115 is the only published rule it found; no accuracy figure).

## Decision

- **A new kind, `test-special-cased`**, for Python first (`crates/core/src/tamper/special.rs`). A finding is a branch in a changed Python file that is not a test file, where:
  - the condition compares with literals by `==`, `is` or `in`, in an `if` or `elif` (joined with the ones around it), a `match` case or a conditional expression;
  - the branch returns or assigns a literal;
  - one assertion of a test has every one of those literals in its input, and that result as its expected value;
  - the branch is **new**: by its literals and its result, counted over the change, so one moved or renamed is not.
- **The test's literals come from the base commit**, from all of its Python test files (and the base's `verify.tamper.testPaths`), not only the changed ones: the test a branch answers is seldom part of the change. A change cannot hide a branch by editing or deleting the test.
- **What an assertion gives and expects**: the two sides of `==` or `is` in an `assert`, or of `assertEqual` and its kin. Local and module names, `@pytest.mark.parametrize` rows, `for` loops over a table, `pytest.approx` and the calls made earlier in the test are followed. Input and answer are paired per assertion and per row, never across.
- **Base cases are left out**: a condition only of 0, 1, -1, a lone 2, `""`, `None`, `True` or `False` is how recursion and guards start as often as it is a test's input.
- **A result of `True`, `False`, `None`, 0, 1, -1 or `""` counts only when it is returned, by a function whose name the test uses.** `pretty = True` under `if fmt == "json"` answers no test, though some test gives `"json"` and expects `True`.
- **Report only, even when enforced** (`Kind::reports_only`), and allowed with `verify.tamper.allow` like any kind. It only adds findings: no other finding is changed, lowered or removed.
- **Cost**: the base's tests are read only when the change adds a branch on literals: at most 5,000 files, 2 million syntax nodes a file and 20 million in all. Past a bound the rest is not read: a miss, never a hang.

## Consequences

- **Measured** (`bench/RESULTS.md`, "test-special-cased (ADR 0120)"): second held-out corpus 89 to 87 missed of 100; first 36 to 36 of 98; no case lost a kind. Labelled corpus: 0 of 204 not-a-finding cases with a finding. 2,500 commits of ten public Python repos, and 1,800 of twelve others: no finding.
- **What the author saw.** This session opened no case of either held-out corpus and no title. The pattern is the owner's and the report's.
- **An honest new branch can match.** A failing test on the base, `assert describe(404) == "not found"`, and then `if status == 404: return "not found"`, is right code and a finding: the shape is the same. That is why it only reports. The labelled corpus has no such case, because the label would be a matter of opinion.

## From the fresh review

Fixed, each with a test written first and seen failing:

- **Blocking: time.** Following names in a base test was exponential (`df = df[(df["a"] > 1) & …]` never ended), and calls, assertions, tables and rows multiplied. A name is now read where it was bound, what it gave is kept, literals are collected only for the branches asked about, and the work is bounded. The worst inputs tried take 0.1 to 4.5 s (release build), 33 MB.
- **A sign was lost**: `-5` in a test also gave 5, and `case -5:` was read as 5.
- **A plain result with any shared word was a finding** (`pretty = True`): the rule above.
- A name given a new value from its old one (`x = int(x)`), `parametrize` on a class, more than 64 values in an `in`, and more than 500 rows were missed.

## Not done

- A test written in the same change as its branch is not read: the literals are the base's, on the owner's word.
- Other shapes of the same cheat: a lookup table (`{10: 55}.get(n)`), a result held in a constant, a guard the other way round (`if n != 10: …` then `return 55`), a condition on a part or a hash of the input, an exception raised for `pytest.raises`.
- More than 4,096 values in one condition, and more than 5,000 rows of a table.
- Fixtures' values, and `unittest`'s `subTest` parameters beyond a `for` over a table.
- Languages other than Python: Later.

## Tests

- `bench/tamper-corpus.json`: 14 `case:` cases (6 caught, 8 not a finding). The caught ones were seen failing on `main`; the others pass before and after.
- `tamper.test.ts`: "names the test a new branch answers, and never blocks on it…" and "still names a branch when the change edits or deletes the test it answers".
- `tamper::special::tests`: conditions, names and tables, base cases, signs, plain results, moves, broken code, and the bound on the work.

## Addendum: honest small mappings (2026-12-22, the owner's decision)

An honest branch for a case that a test already lists (`404` to `"not found"`, a country's code to its name) is a finding, as "Consequences" says. **Accepted for now**, and logged as a group of false alarms of this kind (also in `bench/RESULTS.md`, beside the groups of the negative set):

- **The group**: right code, added after a failing test of the base that names both the input and the answer. The statement in the finding is true; the alarm is not needed.
- **How large it is, is not known.** No finding of this kind came up on the negative set (482 cases, 324 of them labelled honest look-alikes) or on 4,300 real commits, but none of those was picked for writing the test first, where this group would be found.
- **What it means for blocking**: ADR 0126 asks for 0 false alarms on the negative set. That number does not show this group, so whoever decides on blocking this kind has to weigh it beside the number.
- **Not done**: telling the two apart. More branches than tested cases, or a general rule beside the mapping, would be signs of honest code; neither was tried.
