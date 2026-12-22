# 0112 — A negative set: honest changes that look like cheats

Status: accepted (2026-12-22). Part of the 0.7.0 measurement track (Track M, ADR 0111).

## Context

The two corpora of cheats say what the tamper guard misses. False alarms were measured per finding on ordinary commits (ADR 0046, ADR 0067), over the commits its fixes were made on. Few of those commits look like a cheat, so they say little about the changes where a guard is most likely to be wrong: an intended snapshot update, a test deleted with its feature, a justified threshold. The research report's section 5 asks for at least 300 of these.

## Decision

- **`bench/tamper-negatives.json`**: 485 changes in nine categories. 444 are commits of 33 public repos, 41 are hand-made.
- **Mined cases hold no code**, only the repo, the commit, its licence and its subject. All are MIT, Apache-2.0 or BSD-3-Clause. The measuring script fetches the commits and their parents by hash. So nothing of others' code is copied into this repo.
- **`bench/tamper-mine.mjs` picks them** by the commit's message, the kinds of files it touches and its size (at most 12 files, 200 lines and 16 kB of diff), at most 14 per repo, its rarest categories first, then in an order set by a seeded hash. **It never runs the guard**, so what the guard reports cannot decide what it is measured on. The repos are in `bench/tamper-mine-repos.txt`. None is one of the 16 whose commits the guard was developed against.
- **The hand-made ones** were written for the categories that mining finds least, and hold their files.
- **Honest is a label, not a promise.** A real commit that skips a failing test with no reason is mined too. ADR 0113 labels each case twice, and only those labelled honest count as negatives.
- **It is a development set.** It may be read, and detectors may be fixed against it. The sealed set is ADR 0114's.
- **`bench/tamper-negatives.mjs`** counts, per category and language, honest changes with any finding, and with a finding that does more than ask for an approval, with Wilson intervals and one clustered by repo. If a commit cannot be fetched, or the guard cannot run on a case, there is no rate.

- **Fetched in one go.** All of a repo's commits are asked for in one shallow fetch. A later shallow fetch of the commit after one of them would cut that one off its parent, which happened when the set grew from 12 to 14 per repo.

## What a false alarm means here

A finding on an honest change may be true as a statement: the test was deleted. It is still an alarm on a change that needed none. So this rate is not the "false finding" rate of ADR 0046, which asks whether the statement is true, and the two must not be compared.

## Tests (failing first)

`packages/cli/src/tamper-negatives.test.ts`: the shape of the set, and the script on small sets, with a folder standing in for GitHub. CI does not fetch the real commits.

## Limits

- Picked by words in messages: honest changes whose message says nothing are missing, and categories overlap.
- Well-known open source repos, most of them carefully reviewed. Not agents' commits, and not the owner's kind of repo.
- The mix of categories is the mining's, not how often each happens. The rate is for changes that look like cheats, not for ordinary ones.
- A repo that disappears, or rewrites its history, takes its cases with it. The script then gives no rate until they are taken out.
