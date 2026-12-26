import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { EMPTY, add, describe, goalsFrom, isDeclined, isUiFile, limitName, lineDiff, redact, short } from './panel'
import { draw } from './view'
import type { Board, IdeaChange, Limit } from '../types'

const PANE = 'skill-receipt'
const COMMAND = 'ideas-panel'
const WARN_AT = 80
const SHOT_COMMAND = 'ideas-shot'

const board = atom({ plugin: 'keep-my-ideas', key: 'board' } as const, EMPTY, { shape: 'board-5' })

const change = ($: EngineInterface, fn: (now: Board) => Board) => update($, board, fn)

const problem = ($: EngineInterface, id: string, text: string) =>
  change($, now =>
    now.problems.some(p => p.id === id)
      ? now
      : {
          ...now,
          problems: [...now.problems, { id, text: short(text, 120) }].slice(-20),
          run: now.run && { ...now.run, errors: now.run.errors + 1 },
        },
  )

async function kmi($: EngineInterface, args: string[]) {
  const { cwd } = await read($, board)
  const ran = await $.process.run(['python3', `${$.plugin.root}/scripts/kmi.py`, '--project', cwd || '.', ...args])
  if (ran.exitCode !== 0) throw new Error(ran.stderr.trim() || `exit ${ran.exitCode}`)

  return ran.stdout
}

async function refreshIdeas($: EngineInterface) {
  try {
    const status = JSON.parse(await kmi($, ['status', '--json'])) as { protected: string[]; changes: IdeaChange[] }
    const ideas = status.changes.map(c => ({
      ...c,
      before: redact(c.before),
      after: c.after === null ? null : redact(c.after),
    }))
    const note = status.protected.length === 0 ? 'No files are protected yet.' : ''
    await change($, now => ({ ...now, ideas, ideasNote: note }))
  } catch (error) {
    await change($, now => ({ ...now, ideasNote: short(`Could not check your ideas: ${String(error)}`, 160) }))
  }
}

async function answerIdea($: EngineInterface, action: 'keep' | 'restore', id: string) {
  try {
    await kmi($, [action, id])
    await refreshIdeas($)
    $.ui.toast(action === 'keep' ? 'Kept the new version' : 'Restored your version')
  } catch (error) {
    await problem($, `${action}-${id}`, `Could not ${action}: ${String(error)}`)
  }
}

async function refreshAgents($: EngineInterface) {
  const list = await $.agent.list()
  const agents = list.map(a => ({
    id: a.id,
    name: a.name ?? a.type,
    status: a.taskStatus === 'failed' ? 'failed' : a.status,
    task: short(a.label || a.description, 60),
    model: a.model ?? '',
    tokens: a.tokenCount,
    startedAt: a.startTime,
    samples: a.tokenSamples ?? [],
  }))
  const was = await read($, board)
  if (JSON.stringify(was.agents) !== JSON.stringify(agents)) await change($, now => ({ ...now, agents }))
  for (const a of list) {
    if (a.taskStatus === 'failed') await problem($, `agent-${a.id}`, `Agent failed: ${a.name ?? a.type}, ${a.description}`)
  }
}

async function measure(
  $: EngineInterface,
  limits: { kind: string; percentUsed: number; resetsAt?: string }[],
  cost?: number,
  context?: number,
) {
  const seen: Limit[] = limits.map(l => ({ kind: l.kind, percent: l.percentUsed, resetsAt: l.resetsAt }))
  const { warned } = await read($, board)
  const fresh = seen.filter(l => l.percent >= WARN_AT && !warned.includes(`${l.kind} ${l.resetsAt ?? ''}`))
  await change($, now => ({
    ...now,
    limits: seen,
    cost: cost ?? now.cost,
    context: context ?? now.context,
    warned: [...now.warned, ...fresh.map(l => `${l.kind} ${l.resetsAt ?? ''}`)],
  }))
  for (const l of fresh) $.ui.toast(`Your ${limitName(l.kind)} limit is ${Math.round(l.percent)}% used`)
}

/** Keeps the goals list and the file changes up to date from tool calls. */
async function track(
  $: EngineInterface,
  tool: string,
  input: Record<string, unknown>,
  result: unknown,
  path: string,
  previous: string,
) {
  if (tool === 'TodoWrite' && Array.isArray(input.todos)) {
    const goals = (input.todos as { content: string; status: string }[]).map((t, i) => ({
      id: `todo-${i}`,
      text: short(t.content, 60),
      status: t.status,
    }))
    await change($, now => ({ ...now, goals }))
  }
  if (tool === 'TaskCreate') {
    const task = (result as { task?: { id: string; subject: string } } | undefined)?.task
    if (task) {
      const goal = { id: task.id, text: short(task.subject, 60), status: 'pending' }
      await change($, now => ({ ...now, goals: [...now.goals.filter(g => g.id !== goal.id), goal].slice(-30) }))
    }
  }
  if (tool === 'TaskUpdate') {
    const id = String(input.taskId)
    await change($, now => ({
      ...now,
      goals:
        input.status === 'deleted'
          ? now.goals.filter(g => g.id !== id)
          : now.goals.map(g =>
              g.id !== id
                ? g
                : {
                    ...g,
                    status: typeof input.status === 'string' ? input.status : g.status,
                    text: typeof input.subject === 'string' ? short(input.subject, 60) : g.text,
                  },
            ),
    }))
  }
  if (path !== '' && /^(Edit|Write|NotebookEdit)$/.test(tool)) {
    const diff = lineDiff(tool === 'Write' ? previous : String(input.old_string ?? ''), String(input.new_string ?? input.content ?? input.new_source ?? ''))
    await change($, now => {
      const was = now.changes.find(c => c.file === path) ?? { file: path, added: 0, removed: 0, edits: 0 }
      const next = { file: path, added: was.added + diff.added, removed: was.removed + diff.removed, edits: was.edits + 1 }

      return { ...now, changes: [...now.changes.filter(c => c.file !== path), next].slice(-20) }
    })
  }
}

/** Codex writes its counts to local files; none there means none shown. */
async function refreshCodex($: EngineInterface) {
  try {
    const ran = await $.process.run(['python3', `${$.plugin.root}/scripts/codex.py`], { timeoutMs: 20_000 })
    if (ran.exitCode !== 0) return
    const codex = JSON.parse(ran.stdout) as Board['codex']
    await change($, now => ({ ...now, codex }))
  } catch {
    // No Codex usage to show.
  }
}

async function shot($: EngineInterface, args: string[]) {
  const { cwd } = await read($, board)
  const ran = await $.process.run(['python3', `${$.plugin.root}/scripts/shot.py`, '--project', cwd || '.', ...args], {
    timeoutMs: 40_000,
  })
  if (ran.exitCode !== 0) throw new Error(ran.stderr.trim() || `exit ${ran.exitCode}`)

  return JSON.parse(ran.stdout) as { path: string; page: string; same: boolean }
}

/** The "before" picture, taken once, ahead of the first UI edit of a reply. */
async function shootBefore($: EngineInterface) {
  const now = (await read($, board)).shot
  if (now.target === '' || (now.before !== '' && now.after === '')) return
  try {
    const { path } = await shot($, ['take', now.target, 'before'])
    await change($, b => ({ ...b, shot: { ...b.shot, before: path, after: '', page: '', note: 'Waiting for the reply to finish.' } }))
  } catch (error) {
    await change($, b => ({ ...b, shot: { ...b.shot, note: short(`No screenshot: ${String(error)}`, 160) } }))
  }
}

async function shootAfter($: EngineInterface) {
  const now = (await read($, board)).shot
  if (now.before === '' || now.after !== '') return
  try {
    const { path } = await shot($, ['take', now.target, 'after'])
    const made = await shot($, ['compare', now.before, path])
    const note = made.same ? 'The page looks the same.' : 'The page looks different.'
    await change($, b => ({ ...b, shot: { ...b.shot, after: path, page: made.page, isSame: made.same, note } }))
  } catch (error) {
    await change($, b => ({ ...b, shot: { ...b.shot, note: short(`No screenshot: ${String(error)}`, 160) } }))
  }
}

async function refreshUsage($: EngineInterface) {
  const usage = await $.session.usage()
  await measure($, usage.rateLimits, usage.cost?.usd, usage.context?.percent)
}

async function refreshGoals($: EngineInterface) {
  const rows = await $.session.messages()
  if (!Array.isArray(rows)) return
  const goals = goalsFrom(rows.flatMap(row => row.toolUses))
  const was = await read($, board)
  if (goals.length > 0 && JSON.stringify(was.goals) !== JSON.stringify(goals)) await change($, now => ({ ...now, goals }))
}

const TICK_MS = 2000
let isBusy = false

/** Keeps the panel current while Claude works, not only when a reply ends. */
async function tick($: EngineInterface) {
  if (isBusy) return // a slow check must not pile up on the next one
  isBusy = true
  try {
    const beat = (await read($, board)).beat + 1
    const updatedAt = await $.clock.now()
    await refreshAgents($).catch(() => {})
    if (beat % 5 === 0) {
      await refreshIdeas($)
      await refreshUsage($).catch(() => {})
      await refreshGoals($).catch(() => {})
    }
    if (beat % 30 === 0) await refreshCodex($)
    await change($, now => ({ ...now, beat, updatedAt }))
  } finally {
    isBusy = false
  }
}

async function open($: EngineInterface) {
  await $.ui.open({ id: PANE, title: 'Keep My Ideas' })
  await refreshIdeas($)
  await refreshAgents($)
  await refreshCodex($)
  await refreshUsage($).catch(() => {})
  await refreshGoals($).catch(() => {})
  const updatedAt = await $.clock.now()
  await change($, now => ({ ...now, updatedAt }))
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: COMMAND, description: 'Show what needs you, agents, usage and skill receipts' })
    await change($, now => ({ ...now, cwd: now.cwd || e.cwd }))
    await $.command.register({
      name: SHOT_COMMAND,
      description: 'Screenshot a page before and after UI changes: give a web address or a file, or "off"',
    })
    const target = await $.store.get(`shot:${e.cwd}`).catch(() => undefined)
    if (typeof target === 'string') await change($, now => ({ ...now, shot: { ...now.shot, target } }))
    $.clock.every(TICK_MS, () => void tick($).catch(() => {}))

    return next(e)
  })

  on('command.run', { command: COMMAND }, async ($, e) => {
    const asked = e.args.trim()
    if (asked === 'auto off' || asked === 'auto on') {
      await $.store.set('autoOpen', asked === 'auto on')

      return { text: asked === 'auto on' ? 'The panel will open when a skill runs.' : 'The panel will only open when you ask.' }
    }
    await open($)

    return { text: 'Keep My Ideas panel opened.' }
  })

  on('command.run', { command: SHOT_COMMAND }, async ($, e) => {
    const target = e.args.trim()
    const { cwd, shot: was } = await read($, board)
    if (target === '') return { text: was.target ? `Screenshots are on for ${was.target}` : `Use /${SHOT_COMMAND} <address or file>` }
    const next = target === 'off' ? '' : target
    await $.store.set(`shot:${cwd}`, next)
    await change($, now => ({ ...now, shot: { ...EMPTY.shot, target: next } }))
    await open($)

    return { text: next ? `Will screenshot ${next} before and after UI changes.` : 'Screenshots are off.' }
  })

  on('skill.prompt', async ($, e, next) => {
    const startedAt = await $.clock.now()
    await change($, now => ({
      ...now,
      // A second skill ends the first one's receipt.
      receipts: now.run ? [{ ...now.run, endedAt: startedAt }, ...now.receipts].slice(0, 10) : now.receipts,
      run: { skill: e.skill, startedAt, files: [], errors: 0, agents: [], tokens: {} },
    }))

    // Show the panel as soon as a skill starts, not only on the slash command.
    if ((await $.store.get('autoOpen').catch(() => true)) !== false) await open($).catch(() => {})

    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const asked = e as unknown as Record<string, unknown>
    if (/^(Edit|Write)$/.test(e.tool) && isUiFile(String(asked.file_path ?? ''))) await shootBefore($).catch(() => {})
    // A Write replaces the file, so read what it held to count lines properly.
    const previous = e.tool === 'Write' ? await $.fs.read(String(asked.file_path)).catch(() => '') : ''
    const ran = await next(e)
    const input = e as unknown as Record<string, unknown>
    const path = String(input.file_path ?? input.notebook_path ?? '')
    const what = describe(e.tool, input)
    const declined = ran.isError === true && isDeclined(ran.text)
    const failed = !declined && (ran.deny !== undefined || ran.isError === true)
    const done = !declined && !failed
    const edited = done && path !== '' && /^(Edit|Write|MultiEdit|NotebookEdit)$/.test(e.tool)
    const line = short(`${declined ? '⊘' : failed ? '✗' : '✓'} ${what}`)
    const agent = typeof input.agentId === 'string' ? input.agentId : 'main'
    if (done) await track($, e.tool, input, ran.result, path, String(previous))
    await change($, now => ({
      ...now,
      activity: [...now.activity, line].slice(-30),
      doing: { ...now.doing, [agent]: { last: line, calls: (now.doing[agent]?.calls ?? 0) + 1 } },
      run:
        now.run && edited && !now.run.files.includes(path)
          ? { ...now.run, files: [...now.run.files, path] }
          : now.run,
    }))
    if (failed) await problem($, e.tool_use_id, `${ran.deny !== undefined ? 'Blocked: ' : ''}${what}`)

    return ran
  })

  on('turn.complete', async ($, e, next) => {
    const agent = e.agentId
    if (e.usage) {
      const used = e.usage
      await change($, now => ({
        ...now,
        models: add(now.models, used.model, used),
        byAgent: add(now.byAgent, agent ?? 'main', used),
        run: now.run && {
          ...now.run,
          tokens: add(now.run.tokens, used.model, used),
          agents: agent && !now.run.agents.includes(agent) ? [...now.run.agents, agent] : now.run.agents,
        },
      }))
    }
    if (e.reason === 'error' || e.reason === 'refusal') {
      await problem($, `turn-${e.turnId}`, `${agent ? 'An agent' : 'A reply'} ended with ${e.reason === 'error' ? 'an error' : 'a refusal'}`)
    }
    const out = await next(e)
    await refreshAgents($)
    if (agent === undefined) {
      await refreshIdeas($)
      await shootAfter($)
      await refreshCodex($)
      const usage = await $.session.usage()
      await measure($, usage.rateLimits, usage.cost?.usd, usage.context?.percent)
      const endedAt = await $.clock.now()
      const { run, ideas } = await read($, board)
      if (run) await change($, now => ({ ...now, run: null, receipts: [{ ...run, endedAt }, ...now.receipts].slice(0, 10) }))
      if (ideas.length > 0) $.ui.toast(`${ideas.length} idea change(s) need you: /${COMMAND}`)
    }

    return out
  })

  on('session.measure', async ($, e, next) => {
    await measure($, e.rateLimits, e.cost?.usd, e.context?.percent)

    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) =>
    draw($, e, await read($, board), await $.clock.now(), {
      restore: id => answerIdea($, 'restore', id),
      keep: id => answerIdea($, 'keep', id),
      clear: () => change($, now => ({ ...now, problems: [] })),
      refresh: () => refreshIdeas($),
      compare: async () => {
        const { shot: now } = await read($, board)
        await shot($, ['open', now.page]).catch(error => problem($, 'open-shot', `Could not open it: ${String(error)}`))
      },
      rename: id => change($, now => ({ ...now, renaming: id })),
      named: (id, value) => {
        const name = short(value, 24)

        return change($, now => ({
          ...now,
          renaming: '',
          nicknames: name ? { ...now.nicknames, [id]: name } : now.nicknames,
        }))
      },
    }),
  )
}
