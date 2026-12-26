// How the panel looks. Colors are theme names, so light and dark both work,
// and every state has a mark and a word as well as a color.
import type { EngineInterface, RenderChildren, RenderInput } from 'claude-code'

import { count, grouped, limitName, minutes, short, spark, tokenLine } from './panel'
import type { Agent, Board, IdeaChange, Run, Tokens } from '../types'

export type Actions = {
  restore: (id: string) => Promise<unknown>
  keep: (id: string) => Promise<unknown>
  clear: () => Promise<unknown>
  refresh: () => Promise<unknown>
  compare: () => Promise<unknown>
  rename: (id: string) => Promise<unknown>
  named: (id: string, value: string) => Promise<unknown>
}

// The panel brings its own colors, so it looks the same on a light or a dark app.
const INK = {
  page: '#0c0c0f',
  text: '#e6e6ea',
  dim: '#85858f',
  line: '#2c2c34',
  bar: '#4b2fb8',
  barText: '#e9e2ff',
  pink: '#e0559b',
  green: '#46d17c',
  amber: '#e8b339',
  red: '#e5535b',
  clay: '#c57b5f',
  sand: '#e8c9a0',
  blue: '#6ea8fe',
}

const STATUS: Record<string, [string, string, string]> = {
  running: ['●', INK.green, 'working'],
  waiting: ['◐', INK.amber, 'waiting'],
  idle: ['○', INK.dim, 'idle'],
  failed: ['✗', INK.red, 'failed'],
}

const level = (percent: number, calm: string): [string, string] =>
  percent >= 95 ? ['✗', INK.red] : percent >= 80 ? ['▲', INK.amber] : ['●', calm]

const until = (iso: string | undefined, now: number): string => {
  const left = iso ? Date.parse(iso) - now : NaN
  if (!(left > 0)) return ''
  const hours = Math.floor(left / 3_600_000)

  return hours >= 24
    ? `resets in ${Math.floor(hours / 24)}d ${hours % 24}h`
    : hours > 0
      ? `resets in ${hours}h ${Math.floor((left % 3_600_000) / 60_000)}m`
      : `resets in ${minutes(left)}`
}

const total = (t: Tokens): number => t.input + t.output

/** Open rings, one inside the other, each filled to its share. */
export const ringSvg = (rings: { percent: number; color: string }[]): string => {
  const arcs = rings.map((ring, i) => {
    const radius = 50 - i * 13
    const round = 2 * Math.PI * radius
    const arc = round * 0.75
    const filled = (arc * Math.max(0, Math.min(100, ring.percent))) / 100
    const circle = (color: string, long: number) =>
      `<circle cx="60" cy="60" r="${radius}" fill="none" stroke="${color}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${long.toFixed(1)} ${round.toFixed(1)}" transform="rotate(135 60 60)"/>`

    return circle(INK.line, arc) + (filled > 0 ? circle(ring.color, filled) : '')
  })

  return `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="104" viewBox="0 0 120 104">${arcs.join('')}</svg>`
}

/** One block per recent step: green worked, red failed, grey declined, dark not yet. */
export const stripSvg = (marks: string): string => {
  const cells = marks.slice(-24).padStart(24, ' ').split('')
  const color = (mark: string) => (mark === '+' ? INK.green : mark === 'x' ? INK.red : mark === '-' ? INK.dim : INK.line)

  return `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="12" viewBox="0 0 144 12">${cells
    .map((mark, i) => `<rect x="${i * 6}" y="0" width="5" height="12" fill="${color(mark)}"/>`)
    .join('')}</svg>`
}

export function draw(
  $: EngineInterface,
  e: RenderInput<'Pane'>,
  b: Board,
  now: number,
  act: Actions,
) {
  const elements = $.ui.resolve(e)
  const { Box, Text, Button, Input } = elements
  // The terminal draws with characters; the apps can draw pictures and rings.
  const Svg = e.surface !== 'terminal' && 'Svg' in elements ? elements.Svg : undefined
  const Image = 'Image' in elements ? elements.Image : undefined
  const nameOf = (id: string) => b.nicknames[id] ?? b.agents.find(a => a.id === id)?.name ?? id
  const needs = b.ideas.length
  const errors = grouped(b.problems.map(p => p.text))
  const ago = b.updatedAt ? Math.max(0, now - b.updatedAt) : 0
  const done = b.goals.filter(g => g.status === 'completed').length
  const running = b.agents.filter(a => a.status === 'running').length
  const tokens = Object.values(b.models).reduce((sum, t) => sum + total(t), 0)
  const receipt: Run | undefined = b.run ?? b.receipts[0]
  const wide = Math.max(10, e.props.bodyColumns - 6)

  const say = (value: string, color: string = INK.text) => <Text color={color}>{value}</Text>
  const dim = (value: string) => <Text color={INK.dim}>{value}</Text>

  const meter = (percent: number, color: string) => {
    const share = Math.max(0, Math.min(100, Math.round(percent)))
    if (e.surface === 'terminal') {
      const filled = Math.round((wide * share) / 100)

      return (
        <Box>
          <Text color={color}>{'━'.repeat(filled)}</Text>
          <Text color={INK.line}>{'─'.repeat(wide - filled)}</Text>
        </Box>
      )
    }

    return (
      <Box width="100%" height={0.3} backgroundColor={INK.line}>
        <Box width={`${share}%`} backgroundColor={color} />
      </Box>
    )
  }

  const heading = (title: string, note?: string, color: string = INK.amber) => (
    <Box justifyContent="space-between" gap={1}>
      <Text bold color={color}>
        {title}
      </Text>
      {note !== undefined && dim(note)}
    </Box>
  )

  const block = (title: string, note: string | undefined, children: RenderChildren, color?: string) => (
    <Box flexDirection="column">
      {heading(title, note, color)}
      {children}
    </Box>
  )

  const big = (value: string, label: string, color: string = INK.text) => (
    <Box flexDirection="column" flexGrow={1}>
      <Text bold size="title" tabular color={color}>
        {value}
      </Text>
      {dim(label)}
    </Box>
  )

  const idea = (one: IdeaChange) => (
    <Box flexDirection="column" marginTop={1}>
      <Text bold color={INK.text}>
        ✎ Changed in {one.file}
      </Text>
      <Box gap={1}>
        <Box width={5} flexShrink={0}>
          {dim('Yours')}
        </Box>
        {say(one.before, INK.green)}
      </Box>
      <Box gap={1}>
        <Box width={5} flexShrink={0}>
          {dim('Now')}
        </Box>
        {say(one.after ?? '(removed)', INK.sand)}
      </Box>
      <Box gap={1} justifyContent="flex-end">
        <Button key={`restore-${one.id}`} label="Restore mine" variant="primary" onPress={() => act.restore(one.id)} />
        <Button key={`keep-${one.id}`} label="Keep new" onPress={() => act.keep(one.id)} />
      </Box>
    </Box>
  )

  // Usage: rings with large numbers in the apps, bars in the terminal.
  const shares: { name: string; percent: number; color: string; note: string }[] = [
    ...b.limits.map((l, i) => ({
      name: `${limitName(l.kind)} limit`,
      percent: l.percent,
      color: level(l.percent, i % 2 === 0 ? INK.clay : INK.sand)[1],
      note: until(l.resetsAt, now),
    })),
    ...(b.context === null ? [] : [{ name: "this chat's memory", percent: b.context, color: level(b.context, INK.blue)[1], note: '' }]),
  ]

  const share = (one: (typeof shares)[number]) => (
    <Box flexDirection="column">
      <Box gap={1}>
        <Text color={one.color}>{level(one.percent, one.color)[0]}</Text>
        {say(one.name, one.color)}
      </Box>
      <Text bold size="title" tabular color={INK.text}>
        {Math.round(one.percent)}% used
      </Text>
      {one.note !== '' && dim(one.note)}
    </Box>
  )

  const usage = (list: typeof shares) =>
    Svg ? (
      <Box gap={3} flexWrap="wrap" alignItems="center">
        <Svg source={ringSvg(list.slice(0, 3))} width={120} height={104} alt={list.map(s => `${s.name} ${Math.round(s.percent)}%`).join(', ')} />
        <Box gap={3} flexWrap="wrap">
          {list.map(share)}
        </Box>
      </Box>
    ) : (
      <Box flexDirection="column">
        {list.map(one => (
          <Box flexDirection="column">
            <Box justifyContent="space-between">
              <Box gap={1}>
                <Text color={one.color}>{level(one.percent, one.color)[0]}</Text>
                {say(one.name)}
              </Box>
              <Text bold color={INK.text}>
                {Math.round(one.percent)}% used
              </Text>
            </Box>
            {meter(one.percent, one.color)}
            {one.note !== '' && dim(one.note)}
          </Box>
        ))}
      </Box>
    )

  const strip = (marks: string) =>
    Svg ? (
      <Svg source={stripSvg(marks)} width={144} height={12} alt={`last ${marks.length} steps, ${marks.split('x').length - 1} failed`} />
    ) : (
      <Box>
        {marks
          .slice(-24)
          .split('')
          .map(mark => (
            <Text color={mark === '+' ? INK.green : mark === 'x' ? INK.red : INK.dim}>▮</Text>
          ))}
      </Box>
    )

  // One table row per agent, the main chat first.
  const row = (id: string, name: string, status: string, on: string, extra: RenderChildren) => {
    const [mark, color, word] = STATUS[status] ?? STATUS.idle!

    return (
      <Box flexDirection="column">
        <Box gap={2} alignItems="center">
          <Box gap={1} width={18} flexShrink={0}>
            <Text color={color}>{mark}</Text>
            <Text bold color={INK.text} wrap="truncate-end">
              {name}
            </Text>
          </Box>
          <Box width={8} flexShrink={0}>
            {say(word, color)}
          </Box>
          {strip(b.doing[id]?.marks ?? '')}
        </Box>
        <Box paddingLeft={2}>
          <Text color={INK.dim} wrap="truncate-end">
            {on}
          </Text>
        </Box>
        {extra}
      </Box>
    )
  }

  const agent = (a: Agent) =>
    row(
      a.id,
      nameOf(a.id),
      a.status,
      `${a.task} · ${a.model} · ${count(a.tokens)} tokens · ${minutes(now - a.startedAt)} since start`,
      <Box flexDirection="column" paddingLeft={2}>
        {a.samples.length > 1 && (
          <Box gap={1}>
            <Text color={INK.blue}>{spark(a.samples)}</Text>
            {dim('token trend')}
          </Box>
        )}
        <Box>
          <Button key={`rename-${a.id}`} label="Rename" plain dimColor onPress={() => act.rename(a.id)} />
        </Box>
        {b.renaming === a.id && (
          <Input key={`name-${a.id}`} label="New name" autoFocus onSubmit={(value: string) => act.named(a.id, value)} />
        )}
      </Box>,
    )

  const goalWord = (status: string): [string, string, string] =>
    status === 'completed' ? ['✓', INK.green, 'done'] : status === 'in_progress' ? ['▸', INK.amber, 'working'] : ['·', INK.dim, 'waiting']

  const quiet = [
    b.goals.length === 0 && 'goals',
    b.changes.length === 0 && 'file changes',
    b.codex.sessions === 0 && 'Codex',
  ].filter(Boolean)

  return (
    <Box flexDirection="column" gap={1} paddingX={1} paddingY={1} backgroundColor={INK.page} mono>
      <Box justifyContent="space-between" gap={1} paddingX={1} backgroundColor={INK.bar}>
        <Text bold color={INK.barText}>
          Keep My Ideas
        </Text>
        <Text color={INK.barText} wrap="truncate-end">
          ● Live · {ago < 4000 ? 'updated just now' : `updated ${minutes(ago)} ago`}
        </Text>
      </Box>

      <Box flexDirection="column" borderStyle="round" borderColor={needs > 0 ? INK.pink : INK.line} paddingX={1}>
        <Text bold color={needs > 0 ? INK.pink : INK.green}>
          {needs > 0 ? `▶ Needs you (${needs})` : '✓ Needs you: nothing'}
        </Text>
        {needs === 0 && dim('Your ideas are as you left them')}
        {b.ideasNote !== '' && dim(b.ideasNote)}
        {b.ideas.map(idea)}
        <Box justifyContent="flex-end">
          <Button key="refresh" label="Check again" plain dimColor onPress={act.refresh} />
        </Box>
      </Box>

      <Box gap={2} flexWrap="wrap">
        {big(`${running}`, 'agents working', running > 0 ? INK.green : INK.text)}
        {big(tokens > 0 ? count(tokens) : '—', 'tokens')}
        {b.cost !== null && big(`$${b.cost.toFixed(2)}`, 'est. cost')}
      </Box>

      {block(
        'Usage',
        undefined,
        <Box flexDirection="column">
          {b.limits.length === 0 && dim('Plan limits not reported yet.')}
          {shares.length > 0 && usage(shares)}
        </Box>,
      )}

      {block(
        'Agents',
        'last 24 steps',
        <Box flexDirection="column">
          {row('main', 'Main chat', b.run ? 'running' : 'idle', b.doing.main?.last.slice(2) ?? 'No steps yet.', null)}
          {b.agents.map(agent)}
        </Box>,
      )}

      {b.goals.length > 0 &&
        block(
          'Goals, in order',
          `${done} of ${b.goals.length} done`,
          <Box flexDirection="column">
            {meter((done / b.goals.length) * 100, INK.green)}
            {b.goals.slice(-8).map((g, i) => {
              const [mark, color, word] = goalWord(g.status)

              return (
                <Box justifyContent="space-between" gap={1}>
                  <Box gap={1}>
                    <Text color={color}>{mark}</Text>
                    <Text color={g.status === 'completed' ? INK.dim : INK.text} bold={g.status === 'in_progress'} wrap="truncate-end">
                      {Math.max(0, b.goals.length - 8) + i + 1}. {g.text}
                    </Text>
                  </Box>
                  {say(word, color)}
                </Box>
              )
            })}
          </Box>,
        )}

      {errors.length > 0 &&
        block(
          'Errors',
          `${b.problems.length} this session`,
          <Box flexDirection="column">
            {errors.slice(-4).map(one => (
              <Box justifyContent="space-between" gap={1}>
                <Box gap={1}>
                  <Text color={INK.red}>✗</Text>
                  <Text color={INK.text} wrap="truncate-end">
                    {one.text}
                  </Text>
                </Box>
                {one.times > 1 && dim(`×${one.times}`)}
              </Box>
            ))}
            {errors.length > 4 && dim(`and ${errors.length - 4} more`)}
            <Box justifyContent="flex-end">
              <Button key="clear" label="Clear errors" plain dimColor onPress={act.clear} />
            </Box>
          </Box>,
          INK.red,
        )}

      {receipt &&
        block(
          'Skill receipt',
          receipt.endedAt ? `took ${minutes(receipt.endedAt - receipt.startedAt)}` : `● running ${minutes(now - receipt.startedAt)}`,
          <Box flexDirection="column">
            <Text bold color={INK.text}>
              {receipt.skill}
            </Text>
            {say(`${receipt.files.length} file(s) changed · ${receipt.errors} error(s) · ${receipt.agents.length} agent(s)`)}
            {receipt.files.slice(0, 5).map(file => dim(short(file.replace(`${b.cwd}/`, ''))))}
            {Object.entries(receipt.tokens).map(([model, t]) => dim(`${model}: ${count(total(t))} tokens (estimate)`))}
          </Box>,
        )}

      {b.changes.length > 0 &&
        block(
          'File changes',
          `${b.changes.length} file(s)`,
          <Box flexDirection="column">
            {b.changes.slice(-6).map(c => (
              <Box justifyContent="space-between" gap={1}>
                <Text color={INK.text} wrap="truncate-start">
                  {short(c.file.replace(`${b.cwd}/`, ''))}
                </Text>
                <Box gap={1} flexShrink={0}>
                  <Text color={INK.green}>+{c.added}</Text>
                  <Text color={INK.red}>−{c.removed}</Text>
                </Box>
              </Box>
            ))}
          </Box>,
        )}

      {b.shot.target !== '' &&
        block(
          'Before and after',
          undefined,
          <Box flexDirection="column">
            {dim(short(b.shot.target))}
            {b.shot.note !== '' && say(b.shot.note)}
            {Image !== undefined &&
              [
                ['Before', b.shot.before],
                ['After', b.shot.after],
              ].map(
                ([title, file]) =>
                  file !== '' && (
                    <Box flexDirection="column">
                      <Text bold color={INK.text}>
                        {title}
                      </Text>
                      <Image
                        source={{ file: file!, format: 'png' }}
                        columns={Math.max(10, Math.min(255, wide))}
                        rows={Math.max(4, Math.min(255, Math.round(wide * 0.31)))}
                        alt={`${title} picture: use Open side by side`}
                      />
                    </Box>
                  ),
              )}
            {b.shot.page !== '' && <Button key="compare" label="Open side by side" onPress={act.compare} />}
          </Box>,
        )}

      {tokens > 0 &&
        block(
          'Tokens by model',
          'updates after each reply',
          <Box flexDirection="column">
            {Object.entries(b.models).map(([model, t]) => say(`${model}: ${tokenLine(t)}`))}
            {Object.entries(b.byAgent).map(([id, t]) => (
              <Box justifyContent="space-between">
                {dim(id === 'main' ? 'Main chat' : nameOf(id))}
                {dim(count(total(t)))}
              </Box>
            ))}
          </Box>,
        )}

      {b.codex.sessions > 0 &&
        block(
          'Codex',
          'last 7 days',
          <Box flexDirection="column">
            {b.codex.limits.length > 0 &&
              usage(
                b.codex.limits.map(l => ({
                  name: `${limitName(l.kind)} limit`,
                  percent: l.percent,
                  color: level(l.percent, INK.blue)[1],
                  note: until(l.resetsAt, now),
                })),
              )}
            {Object.entries(b.codex.models).map(([model, t]) => say(`${model}: ${tokenLine(t)}`))}
          </Box>,
        )}

      {b.activity.length > 0 &&
        block(
          'Activity',
          'newest first',
          <Box flexDirection="column">
            {b.activity
              .slice(-6)
              .reverse()
              .map(line => (
                <Box gap={1}>
                  <Text color={line.startsWith('✗') ? INK.red : line.startsWith('⊘') ? INK.dim : INK.green}>{line.slice(0, 1)}</Text>
                  <Text color={INK.dim} wrap="truncate-end">
                    {line.slice(2)}
                  </Text>
                </Box>
              ))}
          </Box>,
        )}

      {quiet.length > 0 && dim(`Nothing yet in: ${quiet.join(', ')}.`)}
      {b.shot.target === '' && dim('Screenshots before and after: /ideas-shot followed by a page or file.')}
    </Box>
  )
}
