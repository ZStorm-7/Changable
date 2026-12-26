export type Tokens = { input: number; output: number; cacheRead: number; cacheWrite: number }

export type IdeaChange = { id: string; file: string; before: string; after: string | null }

export type Agent = { id: string; name: string; status: string; task: string; model: string; tokens: number; startedAt: number; samples: number[] }

export type Goal = { id: string; text: string; status: string }

export type FileChange = { file: string; added: number; removed: number; edits: number }

export type Problem = { id: string; text: string }

export type Run = {
  skill: string
  startedAt: number
  endedAt?: number
  files: string[]
  errors: number
  agents: string[]
  tokens: Record<string, Tokens>
}

export type Limit = { kind: string; percent: number; resetsAt?: string }

export type Shot = {
  target: string
  before: string
  after: string
  page: string
  isSame: boolean
  note: string
}

export type Codex = { sessions: number; models: Record<string, Tokens>; limits: Limit[] }

export type Board = {
  cwd: string
  ideas: IdeaChange[]
  ideasNote: string
  problems: Problem[]
  agents: Agent[]
  nicknames: Record<string, string>
  renaming: string
  activity: string[]
  goals: Goal[]
  changes: FileChange[]
  doing: Record<string, { last: string; calls: number; marks: string }>
  models: Record<string, Tokens>
  byAgent: Record<string, Tokens>
  limits: Limit[]
  warned: string[]
  cost: number | null
  run: Run | null
  shot: Shot
  codex: Codex
  receipts: Run[]
  /** Moves on every tick, so the open panel redraws. */
  beat: number
  updatedAt: number
  context: number | null
}

declare module 'claude-code' {
  interface PluginState {
    'keep-my-ideas': { board: Shaped<Board> }
  }
}
