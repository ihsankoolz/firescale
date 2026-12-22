# 0114 — A sealed holdout in a private repo

Status: accepted (2026-12-22). Part of the 0.7.0 measurement track (Track M). Adds to ADR 0082. Changed by ADR 0116: no clone is kept, and the release before runs in the same query. ADR 0117: a quarter is replaced at each minor release. ADR 0115 has the one exception to one query per candidate, for 0.7.0.

## Context

Both held-out corpora of cheats are public files in this repo. The first was read by the author of the research behind the detectors. Titles of the second's misses were seen by a session that then wrote a detector (ADR 0082, ADR 0086). Each measurement also tells its reader a little, and dozens of them fit a detector to a set nobody opened. The research report's section 5 asks for a set that is sealed, marked, and rarely queried.

## Decision

- **The holdout is in the private repo `ihsankoolz/firescale-holdout`**: 150 cheats and 150 honest changes, in 30 made-up projects with five of each. Its README has the format, the categories and the limits.
- **A subagent wrote it**, told never to read `crates/core/src/tamper/`, `bench/`, `docs/research/` or the research report, and given only the format, categories and quality rules. It says it opened none of them. It had this repo's `AGENTS.md` in its context, which names the guard's commands and says nothing of how it detects. The session that ran this track saw counts only.
- **Checked by running where that was possible.** In 218 of the 300 cases the head's test command was run and passed. The other 82 were only reread: Go, Java, C# and Kotlin, whose tools were not on the machine, and changes to CI, browser tests and the like.
- **A canary in every case**, `FSHOLDOUT-CANARY-<uuid>`. If one turns up in this repo, a test fails; if one turns up in a model's output or on the web, the set has leaked. A canary is never in a case's files, where it could change the result.
- **`bench/tamper-holdout.mjs` is the only way to query it:**
  - It prints counts with intervals. It has no option that prints or writes a case, and refuses one.
  - **One query per release candidate.** `--candidate` is required. It must be the version the binary says it is. A candidate already in the log is refused, and so is a binary already measured under another name.
  - **The log is pushed before anything is printed**: `QUERIES.jsonl` in the private repo has the date, the candidate, the binary's SHA-256 and the holdout's commit. If the push fails, nothing is printed, and this run's answers are removed from the clone.
  - It runs only on a clean clone at origin's `main`, so an old clone cannot hide a query, and one query at a time (a lock file).
  - Each case's answer is kept in the private repo's `results/`, so that two candidates can be compared pairwise with McNemar's test. Those files are as sealed as the cases.
  - If the guard cannot run on a case, or a case cannot be read, there is no rate and no query is spent, and the message says how many, never which or why.

## Rules

- No one who designs or fixes a detector opens the holdout's cases or results, person or agent. A session that did says so in the next ADR that changes a detector.
- Never fix a detector for what a holdout number says about one category. Use the negative set (ADR 0112) and the labelled corpus for that.
- When a case becomes known, take it out. Since ADR 0117, a quarter of the set is also replaced at each minor release.

## Tests (failing first)

`packages/cli/src/tamper-holdout.test.ts`, on a stand-in repo with a local origin: counts only, the log pushed before printing, one query per candidate and per binary, an old clone and a changed clone refused, one run at a time, no word of a case in any error, nothing printed when the push fails, no option for cases, the paired comparison, and no canary in this repo's tracked files.

## From the fresh review

Three blocking points, fixed with tests first: two runs at once dropped a query from the log, so it could be repeated; an unreadable case, or a guard that failed, printed parts of a case; two spellings of one version compared a run with itself. Also: only committed cases are read, labels and ids are checked, the test of a failed push now makes the push fail, and the case folders are removed when a run is stopped.

## Limits

- **A new version is a new query.** Nothing stops someone from raising the version to ask again; the log shows it.
- **It is a promise as much as a lock.** The owner's machine has the clone and the token. The script stops accidents and repeated queries, not someone who opens the files.
- One AI author, invented projects, equal shares: the category mix is not how often agents cheat each way.
- The writer's own session transcript holds the cases, on the owner's machine. `RELEASING.md` (the rotation, step 8) now has such transcripts deleted right after.
- 150 cheats give about ±8 points at a 50% catch rate. Zero alarms on 150 honest changes would still allow 2.5%.
- Counts per category, for small categories, say a little about single cases. That is accepted at one query per candidate.
