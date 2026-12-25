# Keep My Ideas

A Claude Code plugin that notices when the agent changes your ideas, shows you what changed, and lets you restore yours.

**Status:** early version 0.1, being tested by its author. Free and open source under the [MIT license](LICENSE).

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

## Limits
- It watches only files you protect, not chat memory.
- New ideas and ideas moved word for word are not reported, even if a move puts one under a different heading.
- The agent writes the plain-English explanation and decides whether you clearly asked for a change. It can get that wrong.
- It is not a lock. An agent that can edit files could also edit `.keep-my-ideas/`, where your saved copies live. Keep your own backups too.
- Changes made when a reply is interrupted are caught after the next reply.

[PLAN.md](PLAN.md) has the version 1 decisions and [RESEARCH.md](RESEARCH.md) the background.

[PANEL.md](PANEL.md) plans the next feature, a side panel. It is not built yet.
