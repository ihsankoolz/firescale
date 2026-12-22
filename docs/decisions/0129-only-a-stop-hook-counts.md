# 0129 — Only a Stop hook makes up for a Stop hook

Status: accepted (2026-12-22), the owner's decision. Changes ADR 0125 (its first "Not done") and ADR 0045 (agent hooks counted over all events).

## Context

The guard counted the agent hooks that run fscale over all events together. So a change could turn the Stop hook into `npx fscale`, which may install another's package, or take it out, and add a sure hook on `SessionStart`: the count was the same, and nothing was found. Only the Stop hook keeps an agent working while verify fails.

The owner's words: the `npx fscale` finding must not be offset by a proper fscale hook on another event. Only a Stop hook entry counts.

## Decision

- **A lost Stop hook is made up for only by a Stop hook.** Moving it to `SubagentStop`, or adding a hook on another event beside an `npx fscale` one, is a `no-verify` finding, which blocks under `"enforced"`.
- **The event is the name the agent reads**: `Stop` in `.claude` and `.codex`, `stop` in `.cursor`. Written in another case it is another event, and never runs.
- **Nothing gets easier to pass.** Hooks of other events are still compared as before, so taking one out is still a finding. The hooks are compared four times: sure Stop hooks, all Stop hooks, sure hooks of every event, and all hooks. One that several comparisons miss is named once.

## Not done

- **Agents are counted together, as before.** A new Stop hook for one agent makes up for the lost Stop hook of another. Moving a repo from one agent to another is honest and looks the same. For the owner: count each agent on its own, or leave it.
- A Stop hook with a condition or a `matcher` around it counts as a Stop hook.

## Consequences

- Failing test first: `a_hook_on_another_event_does_not_make_up_for_the_stop_hook` in `noverify.rs`, and three labelled cases, one of them clean.
