// Plain functions the panel uses. Nothing here touches the engine.
import type { Board, Tokens } from '../types'

export const EMPTY: Board = {
  cwd: '',
  ideas: [],
  ideasNote: '',
  problems: [],
  agents: [],
  nicknames: {},
  renaming: '',
  activity: [],
  goals: [],
  changes: [],
  doing: {},
  models: {},
  byAgent: {},
  limits: [],
  warned: [],
  cost: null,
  run: null,
  codex: { sessions: 0, models: {}, limits: [] },
  shot: { target: '', before: '', after: '', page: '', isSame: false, note: '' },
  receipts: [],
  beat: 0,
  updatedAt: 0,
  context: null,
}

const SECRETS: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g, '[hidden key]'],
  [/\b(sk|pk|rk)[-_][A-Za-z0-9_-]{8,}/g, '[hidden]'],
  [/\b(ghp|gho|ghs|ghu|github_pat|xox[abprs])[-_][A-Za-z0-9_-]{8,}/g, '[hidden]'],
  [/\bAKIA[0-9A-Z]{16}\b/g, '[hidden]'],
  [/\bAIza[0-9A-Za-z_-]{20,}/g, '[hidden]'],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[hidden]'],
  [/(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1[hidden]'],
  [/(:\/\/[^\s/:@]+:)[^\s/@]+@/g, '$1[hidden]@'],
  [/([A-Za-z0-9_]*(?:key|token|secret|password|passwd|pwd)[A-Za-z0-9_]*["']?\s*[=:]\s*|--(?:password|token|api-key)\s+)("[^"]*"|'[^']*'|[^\s"']+)/gi, '$1[hidden]'],
]

export const redact = (text: string): string =>
  SECRETS.reduce((out, [pattern, swap]) => out.replace(pattern, swap), text)

/** Hide secrets first, then shorten, so a cut never leaves half a key showing. */
export const short = (text: string, max = 80): string => {
  const line = redact(text).replace(/\s+/g, ' ').trim()

  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}

export type Used = {
  input_tokens: number
  output_tokens: number
  cache_read_input_tokens: number
  cache_creation_input_tokens: number
}

export const add = (to: Record<string, Tokens>, key: string, used: Used): Record<string, Tokens> => {
  const was = to[key] ?? { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }

  return {
    ...to,
    [key]: {
      input: was.input + used.input_tokens,
      output: was.output + used.output_tokens,
      cacheRead: was.cacheRead + used.cache_read_input_tokens,
      cacheWrite: was.cacheWrite + used.cache_creation_input_tokens,
    },
  }
}

export const count = (n: number): string =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${n}`

export const tokenLine = (t: Tokens): string =>
  `in ${count(t.input)} · out ${count(t.output)} · cached ${count(t.cacheRead)}`

export const minutes = (ms: number): string =>
  ms < 60_000 ? `${Math.max(0, Math.round(ms / 1000))}s` : `${Math.round(ms / 60_000)}m`

export const limitName = (kind: string): string =>
  kind === 'five_hour' ? '5-hour' : kind === 'seven_day' ? 'weekly' : kind.replace(/_/g, ' ')

const words = (name: string): string => name.replace(/[_-]+/g, ' ').trim()

/** A tool call in words a person can read, not the raw command. */
export const describe = (tool: string, input: Record<string, unknown>): string => {
  const mcp = /^mcp__(.+?)__(.+)$/.exec(tool)
  if (mcp) {
    // Some connectors are named only by a long id, which tells the reader nothing.
    const server = /^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(mcp[1]!) ? 'Connector' : words(mcp[1]!)

    return `${server}: ${words(mcp[2]!)}`
  }
  const path = String(input.file_path ?? input.notebook_path ?? '')
  if (path !== '') return `${tool} ${path.split(/[\\/]/).pop()}`
  const said = String(input.description ?? input.command ?? '')

  return said === '' ? tool : tool === 'Bash' ? said : `${tool}: ${said}`
}

export type Step = { tool: string; input: Record<string, unknown>; result?: unknown }

/** Rebuilds the task list from the conversation, for lists made before the panel was watching. */
export const goalsFrom = (steps: Step[]): { id: string; text: string; status: string }[] => {
  let goals: { id: string; text: string; status: string }[] = []
  for (const { tool, input, result } of steps) {
    if (tool === 'TodoWrite' && Array.isArray(input.todos)) {
      goals = (input.todos as { content: string; status: string }[]).map((t, i) => ({ id: `todo-${i}`, text: short(t.content, 60), status: t.status }))
    }
    const made = tool === 'TaskCreate' ? (result as { task?: { id: string; subject: string } } | undefined)?.task : undefined
    if (made) goals = [...goals.filter(g => g.id !== made.id), { id: made.id, text: short(made.subject, 60), status: 'pending' }]
    if (tool === 'TaskUpdate') {
      const id = String(input.taskId)
      goals =
        input.status === 'deleted'
          ? goals.filter(g => g.id !== id)
          : goals.map(g => (g.id === id && typeof input.status === 'string' ? { ...g, status: input.status } : g))
    }
  }

  return goals.slice(-30)
}

/** Repeated errors become one line with a count. Newest last. */
export const grouped = (texts: string[]): { text: string; times: number }[] => {
  const seen = new Map<string, number>()
  for (const text of texts) {
    const times = (seen.get(text) ?? 0) + 1
    seen.delete(text)
    seen.set(text, times)
  }

  return [...seen].map(([text, times]) => ({ text, times }))
}

/** What Claude Code reports when the person says no, or stops the call: their choice, not a failure. */
export const isDeclined = (text: unknown): boolean =>
  typeof text === 'string' && /^(The user doesn't want to proceed with this tool use|\[Request interrupted by user)/.test(text)

/** Lines that are only in the new text, and only in the old one. */
export const lineDiff = (before: string, after: string): { added: number; removed: number } => {
  const left = new Map<string, number>()
  const lines = (text: string) => (text === '' ? [] : text.replace(/\n$/, '').split('\n'))
  for (const line of lines(before)) left.set(line, (left.get(line) ?? 0) + 1)
  let added = 0
  for (const line of lines(after)) {
    const n = left.get(line) ?? 0
    if (n > 0) left.set(line, n - 1)
    else added++
  }

  return { added, removed: [...left.values()].reduce((sum, n) => sum + n, 0) }
}

const BARS = '▁▂▃▄▅▆▇█'

export const spark = (samples: number[]): string => {
  const top = Math.max(...samples, 1)

  return samples.map(n => BARS[Math.round((n / top) * (BARS.length - 1))]).join('')
}

/** Files whose edit can change what a page looks like. */
export const isUiFile = (path: string): boolean => /\.(html?|css|scss|sass|less|jsx|tsx|vue|svelte|astro|svg)$/i.test(path)
