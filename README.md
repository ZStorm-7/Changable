# Keep My Ideas

A Claude Code plugin that notices when the agent changes your ideas, shows you what changed, and lets you restore yours.

**Status:** early version 0.4, being tested by its author. Free and open source under the [MIT license](LICENSE).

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
3. If an idea was edited or deleted without you asking, you see before and after. Answer "keep it" or "restore mine".

Each heading or top-level bullet counts as one idea. Plain paragraphs separated by blank lines count too, except under a heading, where they belong to the heading's idea.

## The panel
It opens when a skill runs, or when you type `/ideas-panel`. It shows:
- **Needs you:** changed ideas with **Restore mine** and **Keep new** buttons, plus failed tools, agents and replies.
- **Goals:** progress through Claude's task list, when it makes one.
- **Agents:** status, task, latest step, token trend, model and tokens. You can rename them.
- **File changes:** lines added and removed per file.
- **Activity:** recent tool calls.
- **Usage:** plan limits (warning at 80%), estimated cost, tokens per model and agent.
- **Before and after:** screenshots of your page around UI changes. Turn it on with `/ideas-shot index.html` or `/ideas-shot http://localhost:3000` (`/ideas-shot off` to stop). Needs Chrome, Chromium or Edge. Pictures stay in `.keep-my-ideas/shots/` and can show anything on the page.
- **Codex:** token counts and limits from the last 7 days, read from Codex's local logs. Not yet tried against a real Codex install.
- **Skill receipt:** files changed, errors, agents and tokens for the latest skill run.

The panel needs a Claude Code version that supports mods (built against 2.1.358). Mods can also be switched off for your account; the idea check still works then. The panel hides common kinds of keys and passwords, but not every possible secret. It has been checked on screen in a terminal, not yet in the desktop app.

## Limits
- It watches only files you protect, not chat memory.
- New ideas and ideas moved word for word are not reported, even if a move puts one under a different heading.
- The agent writes the plain-English explanation and decides whether you clearly asked for a change. It can get that wrong.
- It is not a lock. An agent that can edit files could also edit `.keep-my-ideas/`, where your saved copies live. Keep your own backups too.
- Changes made when a reply is interrupted are caught after the next reply.

[PANEL.md](PANEL.md) has the panel plan, [PLAN.md](PLAN.md) the version 1 decisions and [RESEARCH.md](RESEARCH.md) the background.
