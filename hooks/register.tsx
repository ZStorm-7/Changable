import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { EMPTY, add, limitName, redact, short } from './panel'
import { draw } from './view'
import type { Board, IdeaChange, Limit } from '../types'

const PANE = 'skill-receipt'
const COMMAND = 'ideas-panel'
const WARN_AT = 80

const board = atom({ plugin: 'keep-my-ideas', key: 'board' } as const, EMPTY, { shape: 'board-1' })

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
  }))
  const was = await read($, board)
  if (JSON.stringify(was.agents) !== JSON.stringify(agents)) await change($, now => ({ ...now, agents }))
  for (const a of list) {
    if (a.taskStatus === 'failed') await problem($, `agent-${a.id}`, `Agent failed: ${a.name ?? a.type}, ${a.description}`)
  }
}

async function measure($: EngineInterface, limits: { kind: string; percentUsed: number; resetsAt?: string }[], cost?: number) {
  const seen: Limit[] = limits.map(l => ({ kind: l.kind, percent: l.percentUsed, resetsAt: l.resetsAt }))
  const { warned } = await read($, board)
  const fresh = seen.filter(l => l.percent >= WARN_AT && !warned.includes(`${l.kind} ${l.resetsAt ?? ''}`))
  await change($, now => ({
    ...now,
    limits: seen,
    cost: cost ?? now.cost,
    warned: [...now.warned, ...fresh.map(l => `${l.kind} ${l.resetsAt ?? ''}`)],
  }))
  for (const l of fresh) $.ui.toast(`Your ${limitName(l.kind)} limit is ${Math.round(l.percent)}% used`)
}

async function open($: EngineInterface) {
  await $.ui.open({ id: PANE, title: 'Keep My Ideas' })
  await refreshIdeas($)
  await refreshAgents($)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: COMMAND, description: 'Show what needs you, agents, usage and skill receipts' })
    await change($, now => ({ ...now, cwd: now.cwd || e.cwd }))
    $.clock.every(3000, () => void refreshAgents($).catch(() => {}))

    return next(e)
  })

  on('command.run', { command: COMMAND }, async $ => {
    await open($)

    return { text: 'Keep My Ideas panel opened.' }
  })

  on('skill.prompt', async ($, e, next) => {
    const startedAt = await $.clock.now()
    await change($, now => ({
      ...now,
      // A second skill ends the first one's receipt.
      receipts: now.run ? [{ ...now.run, endedAt: startedAt }, ...now.receipts].slice(0, 10) : now.receipts,
      run: { skill: e.skill, startedAt, files: [], errors: 0, agents: [], tokens: {} },
    }))

    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const ran = await next(e)
    const input = e as unknown as Record<string, unknown>
    const path = String(input.file_path ?? input.notebook_path ?? '')
    const what = String(input.command ?? input.description ?? path)
    const failed = ran.deny !== undefined || ran.isError === true
    const edited = !failed && path !== '' && /^(Edit|Write|MultiEdit|NotebookEdit)$/.test(e.tool)
    const line = short(`${failed ? '✗' : '✓'} ${e.tool} ${what}`)
    await change($, now => ({
      ...now,
      activity: [...now.activity, line].slice(-30),
      run:
        now.run && edited && !now.run.files.includes(path)
          ? { ...now.run, files: [...now.run.files, path] }
          : now.run,
    }))
    if (failed) await problem($, e.tool_use_id, `${ran.deny !== undefined ? 'Blocked' : 'Failed'}: ${e.tool} ${what}`)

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
      const usage = await $.session.usage()
      await measure($, usage.rateLimits, usage.cost?.usd)
      const endedAt = await $.clock.now()
      const { run, ideas } = await read($, board)
      if (run) await change($, now => ({ ...now, run: null, receipts: [{ ...run, endedAt }, ...now.receipts].slice(0, 10) }))
      if (ideas.length > 0) $.ui.toast(`${ideas.length} idea change(s) need you: /${COMMAND}`)
    }

    return out
  })

  on('session.measure', async ($, e, next) => {
    await measure($, e.rateLimits, e.cost?.usd)

    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) =>
    draw($, e, await read($, board), await $.clock.now(), {
      restore: id => answerIdea($, 'restore', id),
      keep: id => answerIdea($, 'keep', id),
      clear: () => change($, now => ({ ...now, problems: [] })),
      refresh: () => refreshIdeas($),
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
