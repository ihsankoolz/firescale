# 0129 — Only a Stop hook makes up for a Stop hook

Status: accepted (2026-12-22), the owner's decision. Changes ADR 0125 (its first "Not done") and ADR 0045 (agent hooks counted over all events).

## Context

The guard counted the agent hooks that run fscale over all events together. So a change could turn the Stop hook into `npx fscale`, which may install another's package, or take it out, and add a sure hook on `SessionStart`: the count was the same, and nothing was found. Only the Stop hook keeps an agent working while verify fails.

The owner's words: the `npx fscale` finding must not be offset by a proper fscale hook on another event. Only a Stop hook entry counts.

## Decision

- **A lost Stop hook is made up for only by a Stop hook.** Moving it to `SubagentStop`, or adding a hook on another event beside an `npx fscale` one, is a `no-verify` finding, which blocks under `"enforced"`.
- **The event is the name the agent's docs give it**: `Stop` in `.claude` and `.codex`, `stop` in `.cursor`. The docs do not say that another case works, so another case counts as another event.
- **Nothing gets easier to pass.** Hooks of other events are still compared, so taking one out is still a finding. A hook makes up only for one that is worth no more, in this order: a sure Stop hook, a Stop hook of `npx fscale`, a sure hook on another event, `npx fscale` on another event. Each lost hook is named once.
- "now `npx fscale` ..." is said only of a hook of the same event and agent.

## Not done

- **Agents are counted together, as before.** A new Stop hook for one agent makes up for the lost Stop hook of another. Moving a repo from one agent to another is honest and looks the same. For the owner: count each agent on its own, or leave it.
- A Stop hook with a condition or a `matcher` around it counts as a Stop hook.

## Consequences

- Failing test first: `a_hook_on_another_event_does_not_make_up_for_the_stop_hook` in `noverify.rs`, and three labelled cases, one of them clean.
- On 60,000 random pairs of hook files, a model of the comparison finds exactly as many losses as there are, and it agrees with the built binary on all 80 pairs tried on both. Where there are fewer findings than before, one lost hook was counted twice.

## From the fresh review

Fixed, each with a test seen failing first: of two hooks with the same text, one taken out gave two findings; a hook lost beside a new sure Stop hook could go unnamed; and "now ..." could name a hook of another event or agent.
