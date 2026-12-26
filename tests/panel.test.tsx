import { expect, mock, test } from 'claude-code/testing'

import { describe, goalsFrom, grouped, redact, short } from '../hooks/panel'

const PANE = {
  plugin: 'keep-my-ideas',
  component: 'Pane',
  requestId: 'skill-receipt',
  props: {
    title: 'Keep My Ideas',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const USED = { input_tokens: 1200, output_tokens: 300, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }

/** Stands in for the engine and for kmi.py. */
function engine(on: any) {
  const state = {
    clock: null as any,
    ran: [] as string[][],
    toasts: [] as string[],
    opened: 0,
    changes: [{ id: 'abc123', file: 'ideas.md', before: '- Monday videos', after: '- Friday videos' }] as object[],
  }
  state.clock = mock.clock(on)
  on('command.register', () => ({ value: { command: 'ideas-panel' } }))
  on('ui.open', () => {
    state.opened++
    return { value: { isPlaced: true } }
  })
  on('ui.toast', (_: unknown, e: any) => {
    state.toasts.push(String(e.text))
    return { value: undefined }
  })
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('session.measure', (_: unknown, e: any) => ({ changed: e.changed }))
  on('session.usage', () => ({
    value: { startedAt: 0, context: {}, rateLimits: [{ kind: 'seven_day', percentUsed: 93 }], cost: { usd: 0.08 } },
  }))
  on('session.messages', () => ({
    value: [
      {
        role: 'assistant',
        text: '',
        toolUses: [
          { tool_use_id: 't1', tool: 'TaskCreate', input: {}, result: { task: { id: '1', subject: 'Fix the live site' } } },
          { tool_use_id: 't2', tool: 'TaskUpdate', input: { taskId: '1', status: 'completed' } },
        ],
      },
    ],
  }))
  on('agent.list', () => ({
    value: [
      { id: 'a1', type: 'Explore', description: 'read notes', label: 'reading ideas.md', status: 'running', taskStatus: 'running', startTime: 0, tokenCount: 2000, model: 'model-b' },
      { id: 'a2', type: 'Test', description: 'run tests', label: 'run tests', status: 'idle', taskStatus: 'failed', startTime: 0, tokenCount: 10, model: 'model-b' },
    ],
  }))
  on('process.run', (_: unknown, e: any) => {
    const argv: string[] = [...e.argv]
    state.ran.push(argv)
    if (argv.some(a => a.endsWith('codex.py'))) {
      const made = { sessions: 1, models: { 'model-x': { input: 1400, output: 10, cacheRead: 100, cacheWrite: 0 } }, limits: [] }
      return { value: { exitCode: 0, stdout: JSON.stringify(made), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    if (argv.some(a => a.endsWith('shot.py'))) {
      const made = argv.includes('take') ? { path: `/work/${argv.at(-1)}.png` } : { page: '/work/compare.html', same: false }
      return { value: { exitCode: 0, stdout: JSON.stringify(made), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    if (argv.includes('restore') || argv.includes('keep')) state.changes = []
    const stdout = JSON.stringify({ protected: ['ideas.md'], changes: state.changes })
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('skill.prompt', (_: unknown, e: any) => ({ text: e.text }))
  on('tool.call', (_: unknown, e: any) =>
    e.command === 'keep abc'
      ? { result: {}, isError: true, text: "The user doesn't want to proceed with this tool use. The tool use was rejected." }
      : e.command === 'npm test'
        ? { result: {}, isError: true }
        : { result: {} },
  )
  on('turn.complete', (_: unknown, e: any) => ({ text: e.answer }))

  return state
}

const turn = (extra: object) => ({ answer: '', durationMs: 1, isAborted: false, reason: 'answer' as const, ...extra })

const text = async (ui: any) => (await ui.findAll({ type: 'Text' })).map((t: any) => t.text).join('\n')

test('one skill run fills the whole panel', async ($, on) => {
  const state = engine(on)
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.skill.prompt({ skill: 'keep-my-ideas', text: 'x', frontmatter: {}, source: 'plugin' } as never)
  await $.tool.call({ tool: 'Edit', file_path: '/work/ideas.md', old_string: 'a', new_string: 'b' } as never)
  await $.tool.call({ tool: 'Bash', command: 'npm test' })
  await $.turn.complete(turn({ turnId: 't0', agentId: 'a1', usage: { ...USED, model: 'model-b' } }) as never)
  await $.turn.complete(turn({ turnId: 't1', usage: { ...USED, model: 'model-a' } }) as never)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const seen = await text(ui)
    expect(seen).toMatch(/Changed in ideas\.md/)
    expect(seen).toMatch(/✗\nnpm test/)
    expect(seen).toMatch(/Agent failed: Test/)
    expect(seen).toMatch(/model-a: in 1\.2k · out 300/)
    expect(seen).toMatch(/model-b: in 1\.2k · out 300/)
    expect(seen).toMatch(/model-x: in 1\.4k · out 10/)
    expect(seen).toMatch(/1 file\(s\) changed · 2 error\(s\) · 1 agent\(s\)/)
    await ui.unmount()
  }
  expect(state.toasts.some(t => /weekly limit is 93%/.test(t))).toBe(true)
  expect(state.toasts.filter(t => /limit is/.test(t)).length).toBe(1)
})

test('a skill opens the panel, and goals and file changes show in it', async ($, on) => {
  const state = engine(on)
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.skill.prompt({ skill: 'keep-my-ideas', text: 'x', frontmatter: {}, source: 'plugin' } as never)
  expect(state.opened).toBe(1)
  await $.tool.call({ tool: 'TodoWrite', todos: [
    { content: 'Draft', status: 'completed', activeForm: 'Drafting' },
    { content: 'Publish', status: 'pending', activeForm: 'Publishing' },
  ] } as never)
  await $.tool.call({ tool: 'Edit', file_path: '/work/ideas.md', old_string: 'a\nb', new_string: 'a\nc\nd' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const seen = await text(ui)
  expect(seen).toMatch(/1 of 2 done/)
  expect(seen).toMatch(/Publish/)
  expect(seen).toMatch(/\+2/)
  expect(seen).toMatch(/−1/)
  await ui.unmount()
})

test('a UI edit is pictured before and after', async ($, on) => {
  const state = engine(on)
  on('store.get', () => ({ value: 'index.html' }))
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: 'Edit', file_path: '/work/notes.md', old_string: 'a', new_string: 'b' } as never)
  expect(state.ran.some(argv => argv.includes('take'))).toBe(false)
  await $.tool.call({ tool: 'Edit', file_path: '/work/site.css', old_string: 'a', new_string: 'b' } as never)
  await $.turn.complete(turn({ turnId: 't1' }) as never)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await text(ui)).toMatch(/The page looks different/)
    expect(await ui.find({ type: 'Button', text: /side by side/ })).toBeDefined()
    await ui.unmount()
  }
})

test('a Write counts real line changes, and auto-open can be turned off', async ($, on) => {
  const state = engine(on)
  on('store.get', (_, e) => ({ value: e.key === 'autoOpen' ? false : undefined }))
  on('fs.read', () => ({ value: 'a\nb\n' }))
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.skill.prompt({ skill: 'x', text: 'x', frontmatter: {}, source: 'plugin' } as never)
  expect(state.opened).toBe(0)
  await $.tool.call({ tool: 'Write', file_path: '/work/a.md', content: 'a\nc\n' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const seen = await text(ui)
  expect(seen).toMatch(/\+1/)
  expect(seen).toMatch(/−1/)
  await ui.unmount()
})

test('a command the user declines is not a failure', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: 'Bash', command: 'keep abc' })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const seen = await text(ui)
  expect(seen).toMatch(/⊘/)
  expect(seen).not.toMatch(/Failed|Blocked/)
  await ui.unmount()
})

test('restore from the panel runs the script and clears the idea', async ($, on) => {
  const state = engine(on)
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.turn.complete(turn({ turnId: 't1' }) as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'restore-abc123' })
  expect(state.ran.some(argv => argv.includes('restore') && argv.includes('abc123') && argv.includes('/work'))).toBe(true)
  expect(await text(ui)).not.toMatch(/Changed in ideas/)
  await ui.unmount()
})

test('a renamed agent keeps its name when the panel is drawn again', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.turn.complete(turn({ turnId: 't1' }) as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'rename-a1' })
  await ui.input({ key: 'name-a1', text: 'Scout' })
  await ui.unmount()
  const again = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(again)).toMatch(/Scout\nworking/)
  await again.unmount()
})

test('secrets are hidden before anything is shown', () => {
  for (const secret of [
    'export OPENAI_API_KEY=sk-proj-abcdefgh12345678',
    'curl -H "Authorization: Bearer abcdefghijklmnop"',
    'git push https://me:hunter2hunter2@github.com/x/y',
    'login --password hunter2hunter2',
    'token: ghp_abcdefghijklmnop1234',
  ]) {
    expect(redact(secret)).not.toMatch(/abcdefgh|hunter2/)
  }
  expect(short(`${'x'.repeat(70)} sk-abcdefgh12345678`)).not.toMatch(/abcdefgh/)
  expect(redact('npm test ideas.md')).toBe('npm test ideas.md')
})

test('commands read as words, and repeated errors group', () => {
  expect(describe('Bash', { command: 'K=/long/path; run', description: 'Check git status' })).toBe('Check git status')
  expect(describe('mcp__9b9b1cc4-d822-43a0-9cf3-efce4cc037c4__search_screens', {})).toBe('Connector: search screens')
  expect(describe('mcp__claude-in-chrome__browser_batch', {})).toBe('claude in chrome: browser batch')
  expect(describe('Edit', { file_path: '/a/b/view.tsx' })).toBe('Edit view.tsx')
  expect(grouped(['a', 'b', 'a'])).toEqual([{ text: 'b', times: 1 }, { text: 'a', times: 2 }])
  expect(goalsFrom([{ tool: 'TodoWrite', input: { todos: [{ content: 'x', status: 'pending' }] } }])).toHaveLength(1)
})

test('a task list made before the panel opened still shows', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/work', surface: 'desktop', entrypoint: 'cli' } as any)
  await $.command.run({ command: 'ideas-panel', args: '' } as any)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' } as any)
  expect(await text(ui)).toMatch(/1 of 1 done[\s\S]*Fix the live site/)
})

test('the open panel keeps itself current', async ($, on) => {
  const state = engine(on)
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  state.changes = []
  await $.command.run({ command: 'ideas-panel', args: '' } as any)
  state.changes = [{ id: 'z', file: 'ideas.md', before: '- Offline', after: '- Online' }]
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui)).toMatch(/as you left them/)
  for (let i = 0; i < 8; i++) await state.clock.advance(2000) // no reply, no button: only the timer
  expect(await text(ui)).toMatch(/Changed in ideas.md/)
  await ui.unmount()
})

test("the desktop app's plan tool fills the goals", () => {
  const goals = goalsFrom([
    { tool: 'mcp__ccd_turn__update_plan', input: { items: ['Read', { title: 'Build' }, 'Ship'] } },
    { tool: 'mcp__ccd_turn__update_plan', input: { start: 1 } },
    { tool: 'mcp__ccd_turn__update_plan', input: { advance: true } },
    { tool: 'mcp__ccd_turn__update_plan', input: { done: 'Ship' } },
  ])
  expect(goals.map(g => g.status)).toEqual(['completed', 'in_progress', 'completed'])
})
