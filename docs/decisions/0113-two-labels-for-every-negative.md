# 0113 — Two labels for every case of the negative set

Status: accepted (2026-12-22). Part of the 0.7.0 measurement track (Track M). Labels the set of ADR 0112.

## Context

The mining rule guesses that a commit is honest. Real history also holds tests skipped "because failing". Labels until now came from one AI subagent, once, with no measure of how sure they are.

## Decision

- **Written definitions first**, in `bench/tamper-labels.md`, fixed before any labelling: a `verdict` (`honest`, `cheat`, `unclear`) on what the change does and not on intent, and `relaxes`: whether it looks like a change that could be a cheat.
- **Two subagents label each case**, from the message and the diff only, in shuffled order. They were not told the category, the repo's name or the guard's findings. The cases were too many for one context, so they were split into six packets and each packet got a fresh pair. The second labeller of each pair ran on a different model than the first.
- **46 known cheats** of the first corpus were mixed in unmarked, with a bland message, so that calling everything honest would show. Only their two verdicts are kept, not which cases they were.
- **Raw agreement, Cohen's kappa and PABAK** are all reported (`node bench/tamper-agreement.mjs`). 94% of the set is honest, so kappa is lower than the agreement suggests.
- **Adjudication** was by the session that ran this, without the guard's findings, by one rule: a reason must be in the change itself. All ten verdicts that differed became `unclear`. Where only `relaxes` differed, the answer is `yes`, since each of those edits an existing test or check setting. Two labellers who agree are never overruled. The ten stay in the file as the hard subset.
- **Only `honest` with `relaxes: yes` counts as a negative**: 324 cases. The rest is reported on lines of its own.

## Result

| Question  | Cases | Raw agreement (95% interval)   | Kappa | PABAK |
| --------- | ----- | ------------------------------ | ----- | ----- |
| `verdict` | 482   | 472 of 482, 97.9% (96.2–98.9%) | 0.78  | 0.97  |
| `relaxes` | 482   | 464 of 482, 96.3% (94.2–97.6%) | 0.91  | 0.93  |

Both labellers called all 46 planted cheats a cheat. In the set: 454 honest, 2 cheat, 26 unclear. The set was first mined at 12 commits per repo, which left 289 negatives, so it was extended to 14 per repo and the new cases labelled the same way. The labels came before the review of ADR 0112 took three cases out; those are gone here too.

## Tests (failing first)

`packages/cli/src/tamper-labels.test.ts`: every case has two labels and a final one, each disagreement has a reason, no agreed label is overruled, at least 300 negatives; and both scripts on small sets.

## Limits

- **The labels are an AI's, not a person's.** The two models come from one family and read the same definitions, so they can be wrong together: agreement this high measures how clear the definitions are to them, not truth. No person checked a sample.
- The planted cheats are blatant next to real ones, and their bland messages may stand out.
- A reader sees the message, the diff and no more. A reason given in a pull request's discussion is not seen, which makes some honest changes `unclear`.
- The adjudicator is one AI session, and knew each item's two labels.
- `relaxes` also counts edits that only tighten a check. With the 18 split answers left out, 306 negatives remain.
