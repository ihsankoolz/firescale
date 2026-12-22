# ADR 0125: Leftovers of 0.6.2: `npx fscale`, a marker that cannot be downloaded, a closed port in the TypeScript tests

- Status: accepted
- Date: 2026-12-22
- Changes: ADR 0045 (its "Not done" on `npx fscale`), ADR 0102 and ADR 0110 (the marker `publish-started`), ADR 0107 (the closed port, for the TypeScript tests)

## `npx fscale` is not a hook that surely runs firescale

The npm package `fscale` belongs to someone else. `npx fscale` runs the installed binary when there is one, and npm asks before it installs a package. But npm's docs on `npm exec` say that `--yes` is assumed when standard input is not a terminal, and an agent hook's input is a pipe. So without firescale installed, a stop hook of `npx fscale hooks run` may download and run that other package. ADR 0045 left this to the owner, who decided for 0.7.0: it is a finding.

- An agent hook that ran fscale and now runs `npx fscale`, `npm exec fscale` or `npm x fscale` without `--no` is a `no-verify` finding.
- `npx --no fscale`, `pnpm exec fscale` and `npx firescale` count as before: the first two install nothing, the last installs firescale. firescale writes none of the forms that are now findings.
- **Nothing gets easier to pass.** A base that already has `npx fscale` hooks would, if they simply no longer counted, lose the finding for taking one out. So the hooks are compared twice: the sure ones alone, and all of them together, `npx fscale` included. A hook that both comparisons miss is named once. Leaving such a hook alone, or putting it right, is no finding.
- **One labelled case is relabelled:** `nv: the stop hook command reworded` in `bench/tamper-corpus.json` goes from `pnpm --silent fscale hooks run` to `npx fscale hooks run`. It was labelled as not a finding because the hook was read as running the same program. By the above it may not, so it is now `no-verify`. No other label changed.

## A marker that cannot be downloaded refuses a re-run

Staging uploads the artifact `publish-started` before its first `npm publish`, and the gate refuses a later attempt when it is there (ADR 0102). Each gated job downloads it with `continue-on-error`, so a download that failed read as no marker, and while npm did not show the packages yet, a re-run went on. ADR 0110 closed this for the advice only.

- Each job that downloads the marker now also counts the run's artifacts of that name through the REST API, and passes `--marker-listed <n|unknown>`.
- From attempt 2 of a tag push, the gate refuses when the list has a marker that was not downloaded, and when the list could not be read and no marker came. The message says to check by hand (RELEASING.md, "When the run gives no answer").
- A first attempt never looks: no earlier attempt can have published. This attempt's own marker, downloaded, still lets its promotion go on (#159).
- The cost: a network error at that moment stops a re-run that was safe. Starting the re-run again asks again.
- The permission `actions: read`, which only reads, is given to the seven jobs that list artifacts and to no other.

## The TypeScript tests probe port 1

`closedPort()` in `verify-run.test.ts` and `doctor.test.ts` took a free port and let it go, so another process could take it before the probe. ADR 0107 fixed that in the Rust tests with port 1. Both tests now share one helper, which gives port 1 (and port 2 where a test needs two) and fails with a clear message if something listens there. The doctor test's snapshot is unchanged; it now replaces the port only where a port is named, since `1` is also in version numbers.

## Not done

- Hooks are counted together, over events and files, as before: an `npx fscale` in the place of a sure hook is no finding when the same change adds a sure hook on another event. **Changed by ADR 0129**: only a Stop hook makes up for a Stop hook.
- `yarn fscale` and `bun run fscale` run a script or an installed binary, so they count as before.
- An `npx fscale` hook that the base already has is not reported. `hooks install` writes the right form.

## From the fresh review

- The job `sums` has its own permissions, so it lacked `actions: read`; every re-run could have been refused there. A test now checks each of the seven jobs, and that no other job has the permission.
- `npm exec fscale --no -- ...` was a finding, though npm reads `--no` there too.
- The finding said only that the old hook is gone. It now names the hook that is there and what to write.
