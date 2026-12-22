# 0130 — Each agent's Stop hook counts on its own

Status: accepted (2026-12-22), the owner's decision. Changes ADR 0129 (its first "Not done"). Uses ADR 0046 (findings that need a person's approval).

## Context

The guard counted the Stop hooks of all agents together. So a change could take out the Stop hook of the agent that is in use and add one for an agent that nobody runs, and nothing was found. A team that changes agents makes the same change, and the guard cannot tell the two apart.

The owner's words: count each agent's Stop hook on its own. An honest move between agents gets a finding for a person to approve.

## Decision

- **The Stop hooks of `.claude`, `.codex` and `.cursor` are compared apart.** Moving one between `.claude/settings.json` and `.claude/settings.local.json` is no finding, and neither is a hook for a second agent beside the first.
- **A Stop hook that is gone for one agent while another gets a new one is `hook-moved`**, a new kind that needs a person's approval, as `expected-changed` does: shown where the change runs, and under `"enforced"` it fails in CI until someone other than the author approves (ADR 0046). It names both hooks.
- **Only a real move.** It stays `no-verify`, which no approval clears, when the other agent had a Stop hook of fscale already (in any of its files, changed or not), when the first agent runs `npx fscale` now, or when a sure hook became an `npx fscale` one at the other agent. One new hook is where one lost hook went, not two, and it makes up for nothing else.
- **Hooks of other events count together over the agents, as before.** They hold no agent, and the owner's decision is about the Stop hook.

## Notes

- **`hook-moved` may fail CI in 0.7.0.** ADR 0126 says that no new kind blocks yet. That covers the eight detectors of Track D only, not this kind: the owner's reading, 2026-12-22.
- `bench/tamper-cases.mjs` counts it as outright, since ADR 0115 adds no new kind to the three that count as approvals.

## Not done

- `.claude/settings.local.json` is mostly not committed. A Stop hook moved there from `settings.json` holds only the one who moved it, and is still no finding.

## Consequences

- Failing tests first: `each_agents_stop_hook_counts_on_its_own` in `noverify.rs`, and four labelled cases. One older assertion changed with the decision: a Stop hook moved from Claude Code to Codex was no finding, and is one now.
- A property test over 40,000 generated changes: whatever the comparison of ADR 0129 found is still a `no-verify` finding, and no agent loses its Stop hook unseen.

## From the fresh review

Fixed, each with a test seen failing first: a sure hook could "move" to an `npx fscale` one, and with a third lost hook a change that blocked needed only an approval (blocking); an agent with a hook in a file that did not change counted as one that had none. `tamper-approvals.test.ts` now also covers the approval of a move.
