# 0100 — Which stop hook commands are firescale's own entry

Status: accepted (2026-12-15). Issue #127. Amends ADR 0064 (the hook files in the step key and `--affected`) and ADR 0045 (the tamper guard's `no-verify` count).

## Context

Two places decide whether a stop hook command is "firescale's own entry":

- `written_by_firescale` (`crates/core/src/hooks.rs`) sets that entry aside from the hook file's part of every step's key and from `--affected` (ADR 0064). It took firescale's default commands and a pin `npx --yes firescale@<version>`. It did not take `npx --yes firescale`, which `hooks install --bin "npx --yes firescale"` writes, the natural `--bin` while a version is not on npm. A change between that and the default pin ran every project, "because .claude/settings.json changed outside the stop hook entry firescale writes", though the file held nothing else.
- The tamper guard (`tamper/noverify.rs`) counts each agent hook that runs fscale (`hooks run` or `verify`) and reports one that is gone. A word counted as fscale only when it was `fscale` or `firescale` (or such a path). The pinned form firescale writes by default, `firescale@0.6.0-rc.3`, did not count. So moving a hook from `npx --yes firescale` to a pin read as the stop hook removed (`hooks skipped: ... is gone`). Removing a pinned hook was never reported.

Reproduced on the playground (`verify.tamper: "enforced"`), with a build of `main` at 482b876: changing `.claude/settings.json` from `npx --yes firescale hooks run --agent claude` to `npx --yes firescale@0.6.0-rc.2 hooks run --agent claude` gave `3 of 3 projects would run` and `tamper: FAILED - 1 finding` (`... is gone`).

The owner asked for a hook written with `--bin` to be recognised as firescale's own entry, and for a change that touches only that entry to be recognised as firescale's, and for no other hook change to pass without approval: that would weaken the guard.

## Decision

- **Firescale's own forms** are its default commands (as before), `npx --yes firescale` (new), and a pin `npx --yes firescale@<version>` (as before), each followed exactly by ` hooks run --agent <name>`. `WRITTEN` gains `npx --yes firescale`.
- **A `--bin` of any other form is not firescale's own**, though `hooks install` writes it as given: `npx --yes firescale@next` and `@latest` (dist-tags), `"firescale@$FIRESCALE_VERSION"`, `$(cat .firescale-version)`, a GitHub spec, `true`. `--bin` accepts any text, and taking all of it as firescale's would let any command replace the stop hook with nothing reported. The dist-tags are left out until the owner decides (see DECISIONS.md, "Needs your decision").
- **The tamper guard counts `firescale@<version>` as firescale** (`hooks::pinned_package`: digits first, then letters, digits, `.`, `-`, `+` only). Moving between firescale's forms is no finding. Removing a pinned hook is now a finding, as removing an unpinned one was.
- **A package spec is not cut to its last path part.** The guard took a word's last `/` part so that `node_modules/.bin/fscale` counts. That made `firescale@github:someone/firescale`, `github:someone/firescale` and `@evil/firescale` count as firescale. A word whose first part (before the first `/` or `\`) holds `@`, or a `:` that is neither a Windows drive's nor PowerShell's `$env:`, is now read whole. A path with `@` further on (the native binary `node_modules/@firescale/cli-<platform>/bin/fscale`, a pnpm store, a home folder named `@work`) still counts.
- **Tests, written first and seen failing:** `a_stop_command_written_with_bin_npx_yes_firescale_is_set_aside` (`hooks.rs`), `moving_the_stop_hook_between_firescale_s_own_forms_is_not_a_finding` (`tamper/noverify.rs`). The second also requires the other forms to stay findings, and paths (`./node_modules/.bin/fscale`, `C:\tools\fscale.exe`) to still count.

## Consequences

- A change of only `npx --yes firescale` to or from a pin runs nothing under `--affected` and keeps every step's cache. That narrows `--affected` and the key for this one form: it is the owner's request in #127, and the entry runs only verify (ADR 0064's reason for setting firescale's entries aside).
- With the fix, on the playground: the pin gives `0 of 3 projects would run` and `tamper: OK`; `"firescale@$FIRESCALE_VERSION"` and `firescale@next` still give `3 of 3` and a finding.
- The playground's hook cannot move to `npx --yes firescale@next` without approval. It can move to a published pin.

## Not done

- `someone/firescale` (npx's GitHub shorthand) still counts as a path to firescale. It cannot be told from `bin/firescale` by its text. Pre-existing.
- `fscale sync` still does not move `npx --yes firescale` to a pin. It moves only older pins (ADR 0064, section 7).

## From the fresh review

Fixed:

- **Newly broken:** the first version read any word holding `@` whole, so the native binary that `docs/install.md` names (`node_modules/@firescale/cli-<platform>/bin/fscale`), a pnpm store path and `$env:APPDATA\npm\fscale.cmd` no longer counted. Removing such a hook would have been no finding. The spec is now judged by the word's first part. The test covers those paths and `@evil/firescale`, and was seen failing on the native-binary path.
- `docs/hooks.md` said the tamper guard sets the entry aside (it counts hooks that run fscale), and that a path of one's own needs approval (a path to the binary counts). `docs/verify.md` said "starts".

Not done (logged, not newly broken):

- **The guard's matcher is loose** (pre-existing): an fscale word anywhere, followed by `hooks run` or `verify`, counts, unless the first word is `echo`, `printf`, `true`, `:` or `exit`. `bash -c true fscale hooks run`, `npx -p evil fscale hooks run`, `fscale hooks run >/dev/null; exit 0` all count. A pin that was never published counts too, and its npx error lets the agent stop. Requiring the word to be the command (or a known runner's package argument) would make the guard stricter, but it is its own change, with its own false findings to weigh.
- **Doctor** still does not start `npx --yes firescale` unless `--bin` names it in that run, and calls it "not the command fscale writes here". Not starting it is right (it downloads `latest`); the message could name it as firescale's unpinned form and suggest pinning it.
