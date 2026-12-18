# 0108 — The release's SHA-256 sums on the GitHub release

Status: accepted (2026-12-18). Extends ADR 0092 (the same bytes all the way).

## Context

In the `v0.6.2` release run (50000754450), staging published all eight packages under `next`, and then GitHub gave one real-repos job no runner. Every later job was skipped, production too, and the run could not be re-run past publishing (ADR 0102). The owner moved `latest` by hand (DECISIONS.md, "Releasing 0.6.2").

The owner asked for a `Promote` workflow that can finish such a release (ADR 0109): it must check npm's bytes before anything moves, as the release's own promotion does. That promotion checks the registry against the run's tarballs, which are workflow artifacts of that run. A different workflow has no use for them: they belong to another run, they expire, and a tarball handed from run to run is no record of what was built. What should be on npm has to be written down somewhere that lasts, by the run that built it. The owner chose the GitHub release.

## Decision

- **A job, `release sums / attach to the GitHub release` (`sums`),** runs after the build and the smoke, and **before staging**: staging needs it. So no package of a version goes out unless its sums are on the release.
- It downloads the build artifacts, checks them against each build's `SHA256SUMS` (`release-sums.mjs check`), and then writes **one `SHA256SUMS` of the eight tarballs that are published** (`release-sums.mjs release <dir> --version <v> --out <file>`). Those are each platform's own tarball, plus the sdk and firescale from `linux-x64`, the copies that `publish-npm.mjs` publishes (`plan()`). The format is the one `sha256sum -c` reads, sorted by file name.
- It uploads the file as the artifact `release-sums`, then attaches it to the release of the tag (`gh release upload --clobber`), downloads it again and compares it byte for byte.
- **The release is the owner's.** The job never creates one. If there is none, it fails before anything is published and says to create it, then re-run the failed jobs. That is safe, since nothing is out yet.
- **Replacing the file is safe only while nothing is published.** The re-run gate (ADR 0102) runs first in the job, as in every job that downloads a tarball. So `--clobber` replaces the sums only on a first attempt, or on a re-run that the gate lets through because nothing of the version is on npm.
- **Permissions:** `contents: write` on this job only, and no `id-token`. The job that publishes does not also write to the repository.
- A rehearsal runs the job, without the upload to a release (it has none), so staging's `needs` holds there too.

## Changed tests

Two existing tests pin the shape of the workflow, and a new job changes them. Each was extended by the new job and nothing else:

- `restores no cache in any job` lists every job, so that a new one is looked at for a cache. `sums` was added to the list, and it is checked like the rest.
- `smokes the tarballs on three OSes ...` asserts staging's `needs`. That is now `[version, build, smoke, sums]`, which is the point of this ADR.

## Tests (failing first)

In `release.test.ts`, seen failing before the code (`unknown command "release"`, then no job `sums`):

- `writes one SHA256SUMS of the eight published tarballs for the GitHub release (ADR 0108)`
- `writes no release sums when a tarball does not match its build, or one of the eight is missing (ADR 0108)`
- `attaches the sums of the eight published tarballs to the GitHub release before anything is published (ADR 0108)`: the job's needs and condition, staging needing it, the only `contents: write` in the workflow, and the order of its steps: gate, download, check, write, artifact, the release looked up, upload, read back. The upload is skipped in a rehearsal, and `RELEASING.md` has the stage and its failure.

## What only a real run can show

- That `gh release upload` with the job's token attaches to a release the owner made. GitHub's docs give `contents: write` for release assets; a rehearsal has no release.
- Whether `gh release view` finds a draft release by its tag with the job's token (the route `RELEASING.md` gives for immutable releases).
- The first tag pushed after this merges is the test.

## From the fresh review

Nothing blocking. Taken: the checkout of this job keeps the token that may write out of `.git/config` (`persist-credentials: false`); `RELEASING.md` step 4 shows `gh release create`, and says to delete and make again the release with a tag; the error says the release may only be unreadable.

Logged:

- **Anyone with write access can replace `SHA256SUMS` on a release.** The run's own promotion trusts the tarballs it built; a file on a release is weaker. A changed file helps only if bad bytes are already on npm. `Promote` (ADR 0109) therefore also requires the asset's uploader to be `github-actions[bot]`.
- Staging does not check the planned files against the `release-sums` artifact. Both come from the same artifacts through `plan()`.

## Consequences

- Each release from now on carries `SHA256SUMS` of what was published, even after the run's artifacts expire.
- A tag pushed with no release stops before staging, nothing published. `RELEASING.md` step 4 says to create the release, as the owner does already.
- With GitHub's immutable releases on (they are off today), a published release's assets cannot change. `RELEASING.md` says what to do then.
- Releases before 0.6.3 have no sums on their release, so `Promote` (ADR 0109) cannot be used for them.
