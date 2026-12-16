# 0100 — Which stop hook commands are firescale's own entry

Status: accepted (2026-12-15). Issue #127. The dist-tag lines below are superseded by the addendum (2026-12-16): `@next` and `@latest` are firescale's own. Amends ADR 0064 (the hook files in the step key and `--affected`) and ADR 0045 (the tamper guard's `no-verify` count).

## Context

Two places decide whether a stop hook command is "firescale's own entry":

- `written_by_firescale` (`crates/core/src/hooks.rs`) sets that entry aside from the hook file's part of every step's key and from `--affected` (ADR 0064). It took firescale's default commands and a pin `npx --yes firescale@<version>`. It did not take `npx --yes firescale`, which `hooks install --bin "npx --yes firescale"` writes, the natural `--bin` while a version is not on npm. A change between that and the default pin ran every project, "because .claude/settings.json changed outside the stop hook entry firescale writes", though the file held nothing else.
- The tamper guard (`tamper/noverify.rs`) counts each agent hook that runs fscale (`hooks run` or `verify`) and reports one that is gone. A word counted as fscale only when it was `fscale` or `firescale` (or such a path). The pinned form firescale writes by default, `firescale@0.6.0-rc.3`, did not count. So moving a hook from `npx --yes firescale` to a pin read as the stop hook removed (`hooks skipped: ... is gone`). Removing a pinned hook was never reported.

Reproduced on the playground (`verify.tamper: "enforced"`), with a build of `main` at 482b876: changing `.claude/settings.json` from `npx --yes firescale hooks run --agent claude` to `npx --yes firescale@0.6.0-rc.2 hooks run --agent claude` gave `3 of 3 projects would run` and `tamper: FAILED - 1 finding` (`... is gone`).

The owner asked for a hook written with `--bin` to be recognised as firescale's own entry, and for a change that touches only that entry to be recognised as firescale's, and for no other hook change to pass without approval: that would weaken the guard.

## Decision

- **Firescale's own forms** are its default commands (as before), `npx --yes firescale` (new), and a pin `npx --yes firescale@<version>` (as before), each followed exactly by ` hooks run --agent <name>`. `WRITTEN` gains `npx --yes firescale`.
- **A `--bin` of any other form is not firescale's own**, though `hooks install` writes it as given: `npx --yes firescale@next` and `@latest` (dist-tags), `"firescale@$FIRESCALE_VERSION"`, `$(cat .firescale-version)`, a GitHub spec, `true`. `--bin` accepts any text, and taking all of it as firescale's would let any command replace the stop hook with nothing reported. The dist-tags are left out until the owner decides (see DECISIONS.md, "Needs your decision"). *Superseded by the addendum: `@next` and `@latest` are now firescale's own.*
- **The tamper guard counts `firescale@<version>` as firescale** (`hooks::pinned_package`: digits first, then letters, digits, `.`, `-`, `+` only). Moving between firescale's forms is no finding. Removing a pinned hook is now a finding, as removing an unpinned one was.
- **A package spec is not cut to its last path part.** The guard took a word's last `/` part so that `node_modules/.bin/fscale` counts. That made `firescale@github:someone/firescale`, `github:someone/firescale` and `@evil/firescale` count as firescale. A word whose first part (before the first `/` or `\`) holds `@`, or a `:` that is neither a Windows drive's nor PowerShell's `$env:`, is now read whole. A path with `@` further on (the native binary `node_modules/@firescale/cli-<platform>/bin/fscale`, a pnpm store, a home folder named `@work`) still counts.
- **Tests, written first and seen failing:** `a_stop_command_written_with_bin_npx_yes_firescale_is_set_aside` (`hooks.rs`), `moving_the_stop_hook_between_firescale_s_own_forms_is_not_a_finding` (`tamper/noverify.rs`). The second also requires the other forms to stay findings, and paths (`./node_modules/.bin/fscale`, `C:\tools\fscale.exe`) to still count.

## Consequences

- A change of only `npx --yes firescale` to or from a pin runs nothing under `--affected` and keeps every step's cache. That narrows `--affected` and the key for this one form: it is the owner's request in #127, and the entry runs only verify (ADR 0064's reason for setting firescale's entries aside).
- With the fix, on the playground: the pin gives `0 of 3 projects would run` and `tamper: OK`; `"firescale@$FIRESCALE_VERSION"` and `firescale@next` still give `3 of 3` and a finding. *(For `@next`, superseded by the addendum.)*
- The playground's hook cannot move to `npx --yes firescale@next` without approval. It can move to a published pin. *(Superseded by the addendum: it can move to `@next`.)*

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

## Addendum (2026-12-16): `@next` and `@latest` are firescale's own (the owner's decision)

The owner decided the open point of this ADR (DECISIONS.md, rc.3 run, "Needs your decision"): `npx --yes firescale@next` and `npx --yes firescale@latest` count as firescale's own stop hook entry, like the bare `npx --yes firescale`. All other forms still need approval.

- **Step key and `--affected`:** `written_by_firescale` takes `npx --yes firescale@next` and `npx --yes firescale@latest`, each followed exactly by ` hooks run --agent <name>` (`hooks::own_dist_tag`). Nothing else changes: `npx firescale@next` (no `--yes`), `@beta`, `@canary`, `@Next`, a quoted spec, a prefix of env settings or more text after it stay changes of the repo's own.
- **The tamper guard** counts `firescale@next` and `firescale@latest` as firescale, as it counts a pin, so moving the stop hook between a pin, `@next` and `@latest` is no finding, and taking a hook on `@next` or `@latest` away is one. A scoped spec (`@evil/firescale@latest`) is read whole and does not count.
- **Doctor and `sync` are unchanged.** Doctor does not start a dist-tag hook (it would download), as it does not start the bare `npx --yes firescale`. `sync` moves only pins older than itself; a hook on a dist-tag is left as it is.

**Why the owner's way is safe enough:** `next` and `latest` name firescale's own releases on npm, which only the Release workflow publishes (ADR 0092); the hook still runs `hooks run`, which runs verify. What runs can change without a commit (a new release moves the tag); that is the same for the bare `npx --yes firescale`, which already counted.

**Tests, written first and seen failing:** `a_stop_command_npx_yes_firescale_at_next_or_latest_is_set_aside` (`hooks.rs`; `@next` was kept in the key) and `moving_the_stop_hook_to_firescale_at_next_or_latest_is_not_a_finding` (`tamper/noverify.rs`; `firescale@next` did not count). Both also require `@beta`, `@Next`, `@next@latest` and the other near forms to stay outside.

**Changed tests (the owner's decision, not a weakening):** the #127 tests `a_stop_command_written_with_bin_npx_yes_firescale_is_set_aside` and `moving_the_stop_hook_between_firescale_s_own_forms_is_not_a_finding` listed `firescale@next` among the forms that must stay outside. The decision reverses exactly that entry; it is replaced in both lists by `firescale@beta`, and the new tests assert the opposite for `@next` and `@latest`. Every other entry is unchanged.

**From the fresh review:** nothing newly broken. Logged, not changed: doctor's `not_started` message still calls a `@next` or `@latest` hook "not the command fscale writes here" (a warning; the same gap ADR 0100 logs for the bare `npx --yes firescale`); a path whose last part is `firescale@latest` (`./evil/firescale@latest`) counts in the guard, as a path ending in a pin already did (the loose matcher, pull request 3 of this run).

**Consequences:** a hook moved to or from `@next` or `@latest` runs nothing under `--affected`, keeps the step cache, and needs no approval under an enforced guard. That makes a pass easier to get for exactly those two forms; it is the owner's decision, not one taken on the owner's behalf.
