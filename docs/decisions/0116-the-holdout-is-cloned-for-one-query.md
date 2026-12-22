# 0116 — The holdout is cloned for one query, with the release before on the same cases

Status: accepted (2026-12-22), the owner's decision. Changes how ADR 0114's script reaches the holdout. Needed by ADR 0115's target.

## Context

ADR 0114 kept a clone of the sealed holdout beside the checkout, protected by a rule that nobody opens it. And ADR 0115 needs 0.6.2 and 0.7.0 on the same cases, after a quarter of them has been replaced, while the script could pair only the cases kept since the last query.

## Decision

- **No clone stays on the machine.** `bench/tamper-holdout.mjs` clones the private repo into the temp folder, runs, logs and pushes the query, prints the counts and deletes the clone, also when it refuses, fails or is stopped with Ctrl+C. `--repo` replaces `--holdout`. The owner's clone in `~/Projects/firescale-holdout` was deleted, once it was shown to be the same as origin.
- **The release before runs in the same query.** `--baseline <binary>` runs a second guard on every case and prints both rates, the cases that only one of them has, and McNemar's p, for any finding, for outright ones, and for outright ones without `not-checked`. Leaving it out needs `--no-baseline`, because a query cannot be repeated to add it. The baseline is not a query of its own: its counts come only beside a new candidate's, and the log names its version and hash.
- The comparison with the last query's kept answers is gone. After a rotation it would cover only part of the cases.
- **Two queries at once**: both may run, but origin takes only the first push. The second prints nothing. That replaces the lock file, which two clones would not share.
- The rest of ADR 0114 stands: counts only, one query per candidate and per binary, pushed before it prints, no word of a case in an error.

## Access

The owner's Claude Code settings (`~/.claude/settings.json`, on that machine, not in this repo) deny `Read` and `Edit` under `~/Projects/firescale-holdout`. Tried on a dummy file there: the Read tool was refused, and so were `cat` and `rm` in Bash.

It is a guard rail for that one path, not a lock:

- By [Claude Code's documentation](https://code.claude.com/docs/en/permissions), such a rule covers its file tools and the file commands it recognises in Bash. It does not cover a search that names only a parent folder (`grep -r x .`), nor a Python or Node script that opens the files itself. The documentation names the sandbox for that; it is not set up.
- It does not cover a clone made elsewhere, `gh` or the GitHub website. The owner's token can still read the repo.
- While a query runs, the clone is in the temp folder for a minute or so.

## Tests (failing first)

`packages/cli/src/tamper-holdout.test.ts`: the temp folder is empty after a query that was answered and after two kinds of refusal, a repo that cannot be cloned, a baseline that is missing or has the candidate's version, two queries at once (one answers, one line in the log), another query that lands while one runs, a push that fails after origin took it, a clone that cannot be checked out, SIGINT, SIGTERM and SIGHUP, a case folder that cannot be deleted, and the paired table against a stand-in for an old release (those with a stand-in program, a shell script, do not run on Windows).

Tests of what no longer exists are replaced: the lock file by two queries at once; a clone with changes, files that are not committed, or behind origin by the clone being new each time; the comparison with kept answers by the one with a baseline.

## From the fresh review

Three blocking points, each reproduced, then fixed with a failing test first:

- A push that fails after origin took it lost the query: spent, and nothing printed. The report is now made before the push, and a failed push asks origin whether it has the query. If that cannot be known, the message says where to look.
- The clone stayed when the folder of a case could not be deleted, and when the terminal was closed.
- An error of the checkout named a case file, and so its project.

Also: a version that was a baseline cannot be a candidate later, p has four decimals, so that 0.0498 and 0.0501 differ, a log that is not JSON is refused, and `--repo` takes a relative path.

Found by the test of two queries at once, after those fixes: both could answer. Queries of the same millisecond made the same commit, so git took the second push as already done. Each log line now has a random `id`. With a very fast stand-in guard, both had answered in 65 of 90 tries; with the id, in none of 90.

Found by CI after the merge, on Node 22: a query stopped by a signal could leave the folder of one case behind (the clone itself was gone), because a git that was still running wrote into it while it was deleted. The programs still running are now stopped first. On Node 22 it left a folder in 6 of 60 stopped runs before, and in none of 180 after.
