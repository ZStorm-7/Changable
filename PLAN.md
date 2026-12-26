# Keep My Ideas: version 1 plan

A free, open-source Claude Code skill that notices when the agent changes your ideas.

## Decided
- Tool: Claude Code.
- Scope: ideas saved in files.
- Protection: you choose the files. Each heading or bullet counts as one idea.
- Timing: automatic check after every reply, through a hook. Silent when nothing changed.
- On a change: show before and after in plain English, then ask to keep it or restore yours.
- If you clearly asked to change that idea, stay quiet. If unsure, ask.
- Testing: the founder alone first.
- Name: Keep My Ideas (`keep-my-ideas`).

## Done when
(Proposed, not yet confirmed.)
- An edited, deleted or reworded idea in a protected file is reported after that reply.
- Restoring brings back the exact original text of that idea and leaves the others alone.
- A reply that changes no protected idea produces no message.
- One week of real use, with every miss and false alarm noted.

## Open
- When to make the repo public. (License: MIT, decided.)
- The repository was renamed from `Changable` to `keep-my-ideas`.
- Testers after the first week.
- Later: chat memory, other tools.
