# 0102 — A release run is never re-run past publishing; the read-back waits ten minutes

Status: accepted (2026-12-15). Amends ADR 0092 (staging and production through dist-tags): its "built to be run again" no longer holds once a package is on npm, and a re-run of promotion is refused.

## Context

The `v0.6.0-rc.2` release run (47608926556) failed twice.

**Attempt 1, 2026-12-06.** The staging job published all eight packages under `next` (`Done: 8 published, 0 already on the registry.`), then read them back, as `checkOnRegistry` in `scripts/release-registry.mjs` does: up to 10 reads, 6 s apart, one package after another. After about a minute it gave up: `@firescale/cli-darwin-arm64@0.6.0-rc.2 is not on the registry after 10 reads. Check the package on npmjs.com; then run the job again.` npm had printed `Your package is being processed and may take a few minutes to become available.`

**Attempt 2, 2026-12-07, after "Re-run failed jobs".** The staging job skipped all eight (`already on the registry`), then failed at the read-back: `@firescale/cli-win32-arm64@0.6.0-rc.2 on the registry is not the bytes of firescale-cli-win32-arm64-0.6.0-rc.2.tgz (registry sha512-vgAHyF0…, tarball sha512-IxCPvu…)`. The check was right to stop.

**Why the bytes differed: a rebuild.** The run's attempt history (`/actions/runs/47608926556/attempts/2/jobs`) shows that attempt 2 ran all 19 jobs again, the six `build` jobs included: they started at 03:03 on 2026-12-07, attempt 1's at 04:35 on 2026-12-06. Each build uploaded its `npm-<platform>` artifact under the same name. Attempt 2's staging job downloaded those, artifact IDs 16024988664 to 16026105851, where attempt 1's had 15969719508 to 15970846829. Only attempt 2's are listed on the run now. So attempt 2 compared rebuilt tarballs with the ones attempt 1 had published.

- The four Linux and macOS tarballs were rebuilt byte for byte: their read-back passed (`checked … the registry has the bytes of …`). Their artifact sizes are equal in both attempts.
- The Windows ones were not. win32-arm64's artifact is 5717379 bytes in attempt 1 and 5717377 in attempt 2; win32-x64's is 6031657 and 6031640. The read-back stopped at the first, win32-arm64.
- Compared on 2026-12-15: the `@firescale/cli-win32-arm64@0.6.0-rc.2` tarball on npm against attempt 2's artifact. `package.json`, `README.md` and `LICENSE` are equal, and `bin/fscale.exe` is the same length (31699968 bytes). It differs in 28 bytes: the PE header's `TimeDateStamp` (attempt 1: 1796531942, 2026-12-06 04:39 UTC; attempt 2: 1796612860, 2026-12-07 03:07 UTC), the same time in three debug-directory entries, and the 16-byte PDB GUID of its CodeView record. The MSVC linker stamps each build with its time and a new PDB identity, so a Windows rebuild never has the bytes of the build before it.

Whichever re-run button was used, the attempt record shows every job ran again. A re-run of only the staging job would not have rebuilt. It would have downloaded the run's artifacts again, and those are the newest attempt's.

**`FSCALE_FAKE_NPM_STATE` on the real run.** Both attempts' staging logs show `FSCALE_NPM_COMMAND:` (empty) and `FSCALE_FAKE_NPM_STATE: rehearsal/registry.json`. Only the stand-in reads that variable (`scripts/fake-npm.mjs`, started only when `FSCALE_NPM_COMMAND` is set), and so does `scripts/rehearsal-seed.mjs`, a step that runs only in a rehearsal. With the command empty, npm is the real one and the registry is `https://registry.npmjs.org`. The variable was ignored. A test now pins that, and the workflow sets it only in a rehearsal.

## Decision

- **The read-back waits ten minutes** (`READBACK_GAPS_MS`: 5 s, 10 s, 15 s, 30 s, then 60 s gaps, 600 s in all), for all eight packages together. Each round reads only the packages not yet seen and prints `waiting  <package>@<version>: not on the registry yet (read 3, 30s of 10m waited)`, or the dist-tag it still finds. When the time is up it names every package still missing. Bytes that differ still fail at once. Promotion's read-back keeps its three reads, 6 s apart.
- **A re-run is refused past publishing.** `scripts/release-rerun.mjs --version <v>` runs first in every job that builds or downloads a package tarball: `check version` (before any build), `build`, `smoke`, `staging` and `promote`. On a tag push from attempt 2 on, it reads npm for the eight packages. If any is there, it fails: it names each, says a re-run would build or download them again with other bytes, and says to ship a new version. Attempt 1, a run that is not a tag push (a rehearsal), and a re-run with nothing on npm go on. `rollback` downloads only the promotion record, never a package, so it can still be re-run.
- **The run says whether a re-run is safe.** A job `can this run be re-run` (`rerun-advice`) runs when any job failed. It writes **Safe to re-run** or **Not safe to re-run** to the summary, with the packages on npm.
- **Messages follow the rule.** The registry checks, the read-back and `publish-npm.mjs` no longer tell you to run the job again once a package is on npm. `RELEASING.md` says never to re-run a release unless the run says it is safe, and to ship a new pre-release after a failure past publishing.
- **Why not continue a re-run from the sums recorded at publishing?** The owner preferred a re-run that never rebuilds or re-downloads a published package, and instead checks npm against the sums recorded when it was published. That is not possible with this workflow as it stands. A re-run runs the build jobs again (attempt 2 ran all 19), and their uploads replace the run's artifacts under the same names, the `SHA256SUMS` of attempt 1 with them. Every job after staging (promotion's byte check) reads those artifacts. Keeping the record would need the builds and every later job to skip themselves on npm's state, plus a record of published sums kept apart from the artifacts, and a rehearsal cannot exercise that against the real registry. So the fallback the owner named is taken: refuse at the start, and say to ship a new version.
- **Tests, written first and seen failing:** in `release.test.ts`, `waits for a package npm shows late, and prints the state of each package while it waits` (with a new `FSCALE_FAKE_NPM_LATE` in the stand-in) and `gives up after about ten minutes of growing gaps, naming every package that is still missing`. Six cases for `scripts/release-rerun.mjs` (attempt 1; a later attempt with packages on npm, refused and named; with none; not a tag push; the stand-in's file ignored; `--advice`). One workflow case: the gate comes before every download and build in the five jobs, the advice job, and the stand-in's file named only in a rehearsal. `reads the real registry, never the stand-in's file, when FSCALE_NPM_COMMAND is empty` passed before the change too: it pins what was already true.

## Consequences

- A release that fails after any package is published can only be finished by a new version. For a pre-release that is cheap (`rc.N+1`). For a final release it is a new patch, even when only promotion failed. ADR 0092 had promotion re-runnable; that is withdrawn.
- A read-back that gives up now takes ten minutes, not one.
- Every gated job reads npm once more on a re-run: eight public reads.

## Not done

- **Reproducible Windows builds.** With the linker's `/Brepro` (and a fixed PDB path), a Windows rebuild might give the same bytes, and a re-run could check its rebuilt tarballs against npm. Not tried: it needs the release's Windows builds checked twice. That and continuing a re-run from recorded sums are under "Needs your decision" in DECISIONS.md.
- A re-run of only `staging-test`, `real-repos` or `smoke-latest` downloads no package and is not refused. Those jobs install from npm, which is safe.

## From the fresh review

(See the pull request.)
