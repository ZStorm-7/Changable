# Skill receipt panel: version 1 plan

A panel beside the Claude Code chat that answers: **what did this skill do, what did it cost, and did it work?**
It is the second feature of Keep My Ideas.

**Status (25 Dec 2026):** all four steps are built. Automated tests pass. The panel was checked in a real terminal session, including **Restore mine**. It has not been seen in the desktop app.

Version 0.3 opens the panel when a skill runs and adds goals, file changes and each agent's latest step. Version 0.4 adds before-and-after screenshots and Codex usage (built from Codex's published log format, not yet tried on a real install). Still not built: comparing runs, shareable receipts and AI tools other than Codex.

Differences from the plan: tokens per model are counted per finished turn under the model that answered last; a receipt's usage includes the whole turn, including work before the skill started.

## Decided
- Part of Keep My Ideas, not a separate project.
- Claude Code only. Other tools, including Codex, are later.
- "Showing UI updates" means a list of file changes first. Screenshots are later.
- Built as a Claude Code mod (a panel the plugin draws), with its own look and names.
- Targets the terminal and the desktop app.
- "Needs you" is built first.

The last two were chosen by the assistant and can be changed.

## What the panel shows
| Part | Contents | Source in the mod API |
|---|---|---|
| Needs you | Changed ideas, failed replies, failed tools and agents | `kmi.py status`, `turn.complete`, `tool.call`, `$.agent.list()` |
| Agents | Name, status, task, time, model; rename | `$.agent.list()`; nicknames in `$.store` |
| Activity | Files edited, commands and tests run | `tool.call` |
| Usage | Tokens per model and agent, estimated cost | `turn.complete`, `$.agent.list()`, `$.session.usage()` |
| Limits | 5-hour and weekly percent used, reset time; warn at 80% | `$.session.usage()`, `session.measure` |
| Receipt | Per skill run: agents, usage, files changed, errors | `skill.prompt` plus the above |

These come from reading the type definitions in Claude Code 2.1.358. They have not been run yet.

## Honest limits
- Skill usage is an estimate: what was used between the skill starting and the reply ending.
- Cost is Claude Code's estimate, not the bill. Plan limits appear only when Claude Code reports them.
- No true progress percentage. The panel shows status and steps done.
- It sees the current session only.

## Build order
1. **Needs you:** changed ideas (with keep and restore buttons) and errors.
2. **Agents and activity:** list, rename, live feed.
3. **Usage and limits:** per model and agent, 80% warning.
4. **Skill receipt:** a summary when a skill run ends.

Each step is tested before the next starts.

## Done when
- A changed protected idea appears in "Needs you" and can be restored from the panel.
- A failed command and a failed agent each appear there.
- A renamed agent keeps its name after the panel reloads.
- Totals per model match what the test events report.
- Keys and passwords are hidden in anything the panel shows.
- Keep My Ideas still works where the panel is not available.

## Later
Screenshots before and after, comparing two runs, shareable receipts, Codex.

## Competition
General dashboards are crowded: [token-monitor](https://github.com/Javis603/token-monitor), [Claude Code Agent Monitor](https://github.com/hoangsonww/Claude-Code-Agent-Monitor), [agentacct](https://github.com/mikehasa/agentacct), [conso-bar](https://github.com/PoPs9444/conso-bar).
The aim is the receipt tied to changed ideas, not better charts. No check yet shows that nobody else does this.
