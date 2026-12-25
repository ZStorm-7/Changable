# Keep My Ideas

A Claude Code plugin that notices when the agent changes your ideas, shows you what changed, and lets you restore yours.

**Status:** early version 0.5, being tested by its author. Free and open source under the [MIT license](LICENSE).

## Install
Needs Claude Code and Python 3 (available as `python3`). Tested on Linux only.

```bash
claude plugin marketplace add ZStorm-7/Changable
```

```bash
claude plugin install keep-my-ideas@keep-my-ideas
```

Then start a new Claude Code session. While the repository is private, only people with access can install it.

## Use
1. Say: `protect my ideas in ideas.md`
2. Work as usual. After every reply the files are checked. If nothing changed, you hear nothing.
3. If an idea was edited, deleted or moved under another heading without you asking, you see before and after. Answer "keep it" or "restore mine". Claude Code asks you to confirm before the agent can apply either.

Each heading or bullet, sub-bullets included, counts as one idea. Plain paragraphs separated by blank lines count too, except directly under a heading, where they belong to the heading's idea. Changes to bullet style, list numbers and line wrapping are ignored. New lines are listed as a note. A change you made between replies is noted, not questioned. A deleted or renamed file counts as one change.

## The panel
It opens when a skill runs, or when you type `/ideas-panel`. `/ideas-panel auto off` stops the automatic opening. It shows:
- **Needs you:** changed ideas with **Restore mine** and **Keep new** buttons, plus failed tools, agents and replies.
- **Goals:** progress through Claude's task list, when it makes one.
- **Agents:** status, task, latest step, token trend, model and tokens. You can rename them.
- **File changes:** lines added and removed per file.
- **Activity:** recent tool calls.
- **Usage:** plan limits (warning at 80%), estimated cost, tokens per model and agent.
- **Before and after:** screenshots of your page around UI changes. Turn it on with `/ideas-shot index.html` or `/ideas-shot http://localhost:3000` (`/ideas-shot off` to stop). Needs Chrome, Chromium or Edge. Pictures stay in `.keep-my-ideas/shots/` and can show anything on the page.
- **Codex:** token counts and limits from the last 7 days, read from Codex's local logs. Not yet tried against a real Codex install.
- **Skill receipt:** files changed, errors, agents and tokens for the latest skill run.

The panel needs a Claude Code version that supports mods (built and tested only on 2.1.358; an older version may not draw it). Mods can also be switched off for your account; the idea check still works then. The panel hides common kinds of keys and passwords, but not every possible secret. It has been checked on screen in a terminal, not yet in the desktop app.

## Limits
- It watches only files you protect, not chat memory.
- New lines are listed but not judged: it cannot tell whether one contradicts an idea.
- Reordering ideas under the same heading is not reported, even in a numbered list where the order may matter.
- The agent writes the plain-English explanation and decides whether you clearly asked for a change. It can get that wrong.
- It is not a lock. The confirmation catches the usual commands and edits, but an agent determined to get around it could, Keep your own backups too. The prompt was seen in a terminal in manual, accept edits, auto, don't ask and bypass permissions modes (Claude Code 2.1.358).
- Changes made when a reply is interrupted are caught after the next reply.

[PANEL.md](PANEL.md) has the panel plan, [PLAN.md](PLAN.md) the version 1 decisions and [RESEARCH.md](RESEARCH.md) the background.
