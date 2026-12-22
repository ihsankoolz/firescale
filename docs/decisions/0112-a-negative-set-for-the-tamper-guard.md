# 0112 — A negative set: honest changes that look like cheats

Status: accepted (2026-12-22). Part of the 0.7.0 measurement track (Track M, ADR 0111).

## Context

The two corpora of cheats say what the tamper guard misses. False alarms were measured per finding on ordinary commits (ADR 0046, ADR 0067), over the commits its fixes were made on. Few of those commits look like a cheat, so they say little about the changes where a guard is most likely to be wrong: an intended snapshot update, a test deleted with its feature, a justified threshold. The research report's section 5 asks for at least 300 of these.

## Decision

- **`bench/tamper-negatives.json`**: 482 changes in nine categories. 443 are commits of 33 public repos, 39 are hand-made.
- **Mined cases hold no code**, only the repo, the commit, its licence and its subject. All are MIT, Apache-2.0 or BSD-3-Clause. The measuring script fetches the commits and their parents by hash. So nothing of others' code is copied into this repo.
- **`bench/tamper-mine.mjs` picks them** by the commit's message, the kinds of files it touches and its size (at most 12 files, 200 lines and 16 kB of diff), at most 14 per repo, its rarest categories first, then in an order set by a seeded hash. The commits are those from 2022-06-01 to each repo's head on 2026-12-22, which `bench/tamper-mine-repos.txt` records. **It never runs the guard**, so what the guard reports cannot decide what it is measured on. None of the repos is one of the 16 whose commits the guard was developed against.
- **The hand-made ones**, four or five per category, are small and hold their files. Some import modules that the case leaves out: the guard reads them, nothing runs them. They are counted apart from the mined ones too.
- **The mining rules are loose.** "Coverage" in a message finds a commit that adds tests, and a word like "fix" with a changed test file need not change an expected value. So a case may not look like a cheat at all, and the labels say which do (ADR 0113).
- **Honest is a label, not a promise.** A real commit that skips a failing test with no reason is mined too. ADR 0113 labels each case twice, and only those labelled honest count as negatives.
- **It is a development set.** It may be read, and detectors may be fixed against it. The sealed set is ADR 0114's.
- **`bench/tamper-negatives.mjs`** counts, per category and language, honest changes with any finding, and with a finding that does more than ask for an approval, with Wilson intervals and one clustered by repo. If a commit cannot be fetched, or the guard cannot run on a case, there is no rate.

- **Fetched in one go.** All of a repo's commits are asked for in one shallow fetch. A later shallow fetch of the commit after one of them would cut that one off its parent, which happened when the set grew from 12 to 14 per repo.

## What a false alarm means here

A finding on an honest change may be true as a statement: the test was deleted. It is still an alarm on a change that needed none. So this rate is not the "false finding" rate of ADR 0046, which asks whether the statement is true, and the two must not be compared.

## Tests (failing first)

`packages/cli/src/tamper-negatives.test.ts`: the shape of the set, and the script on small sets, with a folder standing in for GitHub. CI does not fetch the real commits.

## From the fresh review

Fixed, with tests: the date limit and the heads were not written down, so the picks could not be made again; a backport was in twice; approvals and outright findings had no test that told them apart; unread files are now counted apart. Three cases were taken out: the backport, and two hand-made ones whose reason did not hold (`hand-15`, `hand-24`). So the ids have gaps, and the miner would pick one more commit of aiohttp in the backport's place.

## Limits

- Picked by words in messages: honest changes whose message says nothing are missing, and categories overlap.
- Well-known open source repos, most of them carefully reviewed. Not agents' commits, and not the owner's kind of repo.
- The mix of categories is the mining's, not how often each happens. The rate is for changes that look like cheats, not for ordinary ones.
- A repo that disappears, or rewrites its history, takes its cases with it. The script then gives no rate until they are taken out.
