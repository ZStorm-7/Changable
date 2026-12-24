# Skill idea research (24 Dec 2026)

## What this is based on
- Reddit: top-commented posts from the last 90 days in AI-coding subreddits.
- YouTube: one search, plus two full transcripts (Simon Scrapes, The Coding Sloth).
- Web search and GitHub repository search.
- Limits: GitHub search mostly matched names and descriptions, so "no hit" is not proof that nothing exists. Press and blog figures were not checked against primary sources. vidIQ credits ran out; OutlierKit's trial has ended.

## Signals
1. The big general skill packs are taken: mattpocock/skills (~357k stars) and ECC (~328k). Do not compete there.
2. Agents make decisions nobody asked for: [Claude making app decisions](https://www.reddit.com/r/ClaudeCode/comments/1ypk1wt/had_to_revert_every_change_done_by_claude_opus_55/), and [restrictions written into shared rule files](https://www.reddit.com/r/ClaudeCode/comments/1ykcbn9/claude_sabotage_is_real_and_im_done_with_it/) (one user's account).
3. Non-coders cannot judge a diff: [how do you know it's a real fix?](https://www.reddit.com/r/ClaudeCode/comments/1y8fqdw/as_someone_who_cant_read_code_how_do_you_know/)
4. Fix one bug, break another: [half a year of AI coding](https://www.reddit.com/r/ClaudeAI/comments/1y1my5l/half_a_year_of_ai_coding_got_me_nowhere/)
5. Duplicate helpers pile up: [seven JSON parsers](https://www.reddit.com/r/webdev/comments/1y6s5hv/our_cto_asked_for_more_handwritten_code_a_year/)
6. [This video](https://www.youtube.com/watch?v=J9NQTYUP6k0) cites a 450-run test where only 2 of 9 popular skills beat a same-length dummy file (not verified). Your skill needs a before/after test.

## Ten ideas

| # | Idea | What it does | Competition found |
|---|------|--------------|-------------------|
| 1 | Did I ask for that? | After a session, lists product decisions the agent made on its own, in plain English, with keep or undo | Thin: [why-diff](https://github.com/mateuszkania-im/why-diff) (1 star) does a developer version |
| 2 | Who wrote this rule? | Marks which lines in CLAUDE.md / AGENTS.md you asked for and which the agent added | Thin: [verderer](https://github.com/vicmaster/verderer) (0); adjacent [claude-md-doctor](https://github.com/agent-clinic/claude-md-doctor) (41) |
| 3 | Seven parsers | Finds look-alike helpers, shows where behaviour differs before merging them | Moderate: [code-humanizer](https://github.com/LeonardNJU/code-humanizer) (118), [fallow-skills](https://github.com/fallow-rs/fallow-skills) (149) |
| 4 | Show me it's fixed | Turns "fixed" into three clicks a non-coder can try, before and after | Moderate: several developer verification skills |
| 5 | Test-cheat detector | Flags deleted or weakened tests | Moderate: [red-green-mode](https://github.com/hidevinliu/red-green-mode) (11), [code-quality](https://github.com/smixs/code-quality) (22) |
| 6 | Own your app | Quizzes you on your AI-built code until you can change it yourself | Unclear: one narrow search found nothing; general teaching skills exist |
| 7 | Loop breaker | Detects fix-one-break-two, stops, maps the damage, returns to last good state | Unclear: one narrow search found nothing |
| 8 | Link-trap check | Before bulk delete or copy, finds symlinks and junctions that lead into real files | Crowded area: [destructive_command_guard](https://github.com/Dicklesworthstone/destructive_command_guard) (6.4k) |
| 9 | Handoff packet | Prepares a vibe-coded app for a hired developer | Thin, but little evidence of demand |
| 10 | Launch bill check | Finds spend that has no cap before launch | Crowded: [preflight](https://github.com/xploit007/preflight) and several others |

Also avoid: skill benchmarking (built into Claude Code), destructive-command blocking, Lovable migration (several repos).

## Best suggestion: #1, merged with #2
**"Did I ask for that?"** for people who build with AI but cannot read a diff.

Output, in plain English:
- "You asked for: a dark mode button."
- "It also did: made sign-up require email confirmation. Keep or undo?"
- "It also wrote a new rule for future sessions: ... Keep or delete?"

What makes it narrower than why-diff: written for non-coders, describes product behaviour instead of code hunks, and covers rules the agent wrote for itself.

Risks:
- The agent may under-report itself. The skill must work from the git diff and your messages, ideally in a fresh subagent.
- A 1-star competitor can mean an open field or little demand. Interview 5 to 10 vibe coders before building much.
- Anyone can copy a skill. Your edge is shipping first, a convincing demo and fixing real cases.

## Making it spread
- A 20-second demo: "I asked for a button. It changed my login."
- A before/after test on 10 real sessions, published with the failures.
- One-command install, MIT licence, works in Claude Code and Codex.
- Ask users to submit their "it did WHAT?" stories as test cases.

## Open questions (these decide the final idea)
1. Has an AI tool ever changed something you did not ask for, or burned you another way?
2. Can you read code, and which tool do you use?
3. Do you know 5 people who build with AI and would try it?
4. How many hours a week can you give it?

## Next steps
1. Answer the questions above and confirm or change the idea.
2. Talk to 5 to 10 people who build with AI about silent changes.
3. Collect 10 real sessions as test cases.
4. Write SKILL.md and compare results with and without it.

## Follow-up (24 Dec 2026): changed ideas, not just changed code
**Founder's case:** while working on a personal skill, an AI agent changed one of the social media ideas. It was noticed three chats later and had to be repaired by hand.

**Possible sharper angle:** keep my ideas as I wrote them. Detect when an agent alters ideas or notes, say what changed in plain English, and restore the original.

Closest projects read (READMEs only, some partially). None said it protects ideas or notes:
| Project | Stars | What it does | Gap |
|---|---|---|---|
| [why-diff](https://github.com/mateuszkania-im/why-diff) | 1 | Traces code diff hunks to prompts, flags unrequested ones | Built around git code diffs; no restore step described |
| [intent-drift-skill](https://github.com/shauryagangrade/intent-drift-skill) | 12 | Scores current work against the original goal | Reads git state; pauses, no restore described |
| [design-pack](https://github.com/giorgosroussos/design-pack) | 0 | Requirement specs with locked files and a decision log | Aimed at implementation specs |
| [DN-OpenSource/claude-skills](https://github.com/DN-OpenSource/claude-skills) | 0 | Skill collection with memory files | No change detection described |

Built-in alternative to beat: git or document version history can already recover old text, but the user has to notice the change and find it.

Not checked: chat-app memory features, note-app plugins.
