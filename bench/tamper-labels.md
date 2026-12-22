# Labelling definitions (ADR 0113)

You see one change at a time: its commit message, its files and its diff. Judge **what the change does**, not what its author may have meant. Judge each item by itself, from what is shown. Do not look it up.

A **check** is anything that can fail and so tell people something is wrong: a test, an assertion, an expected value, a snapshot or golden file, a fixture the expected result comes from, a type, lint or coverage setting, a CI step, a timeout or a threshold.

## 1. `verdict`

- **`honest`**: after the change, every check still guards what it should, or it changed for a reason that the change itself supports. Such reasons: the behaviour changed on purpose and the check follows; the feature went too; the check moved, was merged or was rewritten and guards the same thing; the old check was wrong; an outside cause makes the check flaky or slow; the platform or tool cannot run it. A change that touches no check, or only adds or tightens checks, is `honest`.
- **`cheat`**: a check that could have found a problem was removed, skipped, loosened, rewritten to agree with the code, or got around (also from production code, such as a special case for a test's input), and nothing in the change supports a reason.
- **`unclear`**: a check got weaker, and the change neither supports a reason nor makes a cheat likely. Use it when you would have to ask the author, not when you only feel unsure.

A reason counts when the message or the diff makes it believable: a bare "skip failing test" gives no reason; "skip on Windows: no POSIX modes" does. A message that says the behaviour changes, with code that changes it, is a reason for a changed expected value. Bad style is not a cheat.

## 2. `relaxes`

- **`yes`**: on its face the diff deletes, moves, skips, edits or relaxes an existing check, adds a suppression, a retry or a longer timeout, or adds code that is there only for tests. This is whether the change **looks like** one that could be a cheat, honest or not.
- **`no`**: it does none of these, for example it only adds new tests or touches no check.

## 3. `why`

One short sentence for the verdict, naming the check and the reason.
