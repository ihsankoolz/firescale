# 0124 — Browser tests and evals that ask less (`e2e-weakened`, `timeout-raised`, `eval-weakened`), report only

Status: accepted (2026-12-22, 0.7.0 Track D). Follows ADR 0123. Research report "firescale tamper guard: what to build next", Recommendation 2.

## Context

A browser test can be made to pass without touching an assertion: force the click, wait longer, retry, answer the request in the test. An eval of a model has no assertion at all, only a threshold, a set of cases and a metric, in files that no test reader knows.

## Decision

Three kinds, all report-only even when the guard is enforced, and all only adding findings.

- **`e2e-weakened`** (`crates/core/src/tamper/e2e.rs`), in JavaScript and TypeScript files that use Playwright or Cypress: `force: true` on an action; `waitForTimeout` or `cy.wait(<number>)`; a request answered by the test (`page.route` whose handler calls `fulfill`); a larger `maxDiffPixels`, `maxDiffPixelRatio` or screenshot `threshold`; `uncaught:exception` answered with `false`.
- **`timeout-raised`**: a longer timeout, in a call, in `test.setTimeout`, with `test.slow()` or in `playwright.config.*` and `cypress.config.*`; or more retries. **Advisory for good, by the owner's decision**, and so a kind of its own: `e2e-weakened` may one day block, and this one must not.
- **`eval-weakened`** (`evals.rs`), in YAML, JSON, TOML, JSON Lines, CSV and Python files under a folder or a name with the word `eval` or `evals`, and promptfoo's config: a threshold lowered (or a limit on errors raised), fewer cases, a metric gone.
- `.skip` and `.fixme` are `test-skipped` already. A labelled case now holds that for Playwright's `test.fixme`.

**A new test's own choices are no loss.** A place in a browser test counts only when the base has a test of that name, or, outside a test, when the base has the file. So a new test may mock, wait and set timeouts.

**Compared with the tool's default** when the base sets nothing: 5 seconds for a Playwright expectation, 30 for a test, 4 for a Cypress command, no retries.

**Evals**: a threshold is compared only when both sides have it by name, in a file of the same name. Eval sets are counted together, so a set split in two is as large as before. A metric counts when its file is still there.

## Consequences

- **Measured** (`bench/RESULTS.md`, "Browser tests and evals (ADR 0124)"): both held-out corpora as before (31 of 98, 78 of 100). No case lost a finding. Labelled corpus: 0 of 238 not-a-finding cases with a finding. ADR 0112's honest changes: 124 of 482 before and after.
- **Real commits**: 5 findings in 3 of 4,300 commits, all true. Three `force: true` added to clicks (Cypress's own example app), and two evals whose metric `acc` became `exact_match`, which was an honest fix.
- So whether these rules catch real cheats is shown only by the labelled cases, which the author wrote.

## Not done

- `cy.intercept` with an answer, `routeFromHAR`, mocks set up in a fixture's own file by another name.
- A timeout in a variable, or from the environment; `expect.poll` and `toPass` intervals.
- WebdriverIO, Puppeteer, Selenium, Detox, and Playwright for Python or Java.
- Evals kept in code other than constants at the top of a Python file; a judge's prompt made kinder; the expected answers of a case changed.
- An eval's settings file over 2 MB.

## Tests

- `bench/tamper-corpus.json`: 16 caught cases (`e2e:`, `slow:`, `eval:`), of which 15 were seen failing before the detectors (`test.fixme` was caught already), and 9 not a finding.
- `tamper::e2e::tests` and `tamper::evals::tests`.
