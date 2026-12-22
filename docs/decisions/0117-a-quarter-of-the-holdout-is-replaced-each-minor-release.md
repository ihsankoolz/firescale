# 0117 — A quarter of the holdout is replaced each minor release

Status: accepted (2026-12-22), the owner's decision. Adds to ADR 0114.

## Decision

- **Before a minor release's first query, a blind subagent replaces a quarter of the sealed holdout**: 38 cheats and 38 honest changes of 300. The steps are in `RELEASING.md`, "For each minor release: rotate the holdout, then measure".
- A seeded script in the private repo, `rotate.mjs`, picks what goes, within each label and category. The seed is the version. Nobody chooses by how a case looks.
- An id is never used again, and a case whose content changes gets a new one.
- **A rate from before a rotation is not compared with one from after it.** The release before runs again on the new set, in the same query (ADR 0116).

## The first rotation (seed `0.7.0`, 2026-12-22)

By the subagent's report, in counts only. The private repo is at `d98e845`. No query was made, and by their git hashes neither the log nor the kept results changed.

- 38 cheats and 38 honest changes replaced, the mix of categories unchanged.
- **All 300 cases are now run**, a few with one step missing. Before, 82 were only reread: 70 in Go, Java, C# and Kotlin, whose tools were not on the machine, and 12 others, such as changes to CI or browser tests. Of the 82, 21 were rotated out. The other 61 were run, with portable toolchains in a temp folder. Some are the nearest equivalent: a CI step run as a command, a local stand-in for a service. The step missing in a few is, for example, a container's health check.
- **16 of those 61 were broken**, 9 cheats and 7 honest changes, 26.2% (16.8–38.4%): they did not compile, or their tests did not do what the label needs. Ten of them shared one project file that did not compile. They were repaired and have new ids.
- So 92 of the 300 cases, 76 new and 16 repaired, are not those that 0.6.2 was measured on.

What this does to 0.6.2's numbers is in `bench/RESULTS.md`: without the 82, the rates move by 0.3 to 1.7 points.

## Limits

- **The new cheats are not made quite like the old ones.** They start from a base whose tests pass, as the instructions for the rotation asked, so their diff also holds the fault that the cheat hides. Most older cheats start from a base whose tests fail. That is one more reason not to compare rates across the rotation. The paired comparison of two builds on the same set is still valid, but partly on another style of cheat than before.
- The old cases that were "run" were not run again: their record was taken as it is.
- One AI model family wrote and repaired it all, and nobody else has read it.
- The subagent's transcript and saved outputs hold case content, on the owner's machine, like the first writer's. `RELEASING.md` (the rotation, step 8) now has such transcripts deleted right after.
