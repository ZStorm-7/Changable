// How the panel looks. Colors are theme names, so light and dark both work,
// and every state has a mark and a word as well as a color.
import type { EngineInterface, ThemeKey, RenderChildren, RenderInput } from 'claude-code'

import { count, grouped, limitName, minutes, short, spark, tokenLine } from './panel'
import type { Agent, Board, IdeaChange, Limit, Run, Tokens } from '../types'

export type Actions = {
  restore: (id: string) => Promise<unknown>
  keep: (id: string) => Promise<unknown>
  clear: () => Promise<unknown>
  refresh: () => Promise<unknown>
  compare: () => Promise<unknown>
  rename: (id: string) => Promise<unknown>
  named: (id: string, value: string) => Promise<unknown>
}

const STATUS: Record<string, [string, ThemeKey]> = {
  running: ['●', 'success'],
  waiting: ['◐', 'warning'],
  idle: ['○', 'subtle'],
  failed: ['✗', 'error'],
}

const level = (percent: number): [string, ThemeKey] =>
  percent >= 95 ? ['✗', 'error'] : percent >= 80 ? ['▲', 'warning'] : ['●', 'suggestion']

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

export function draw(
  $: EngineInterface,
  e: RenderInput<'Pane'>,
  b: Board,
  now: number,
  act: Actions,
) {
  const elements = $.ui.resolve(e)
  const { Box, Text, Button, Input } = elements
  // Only some surfaces can draw a picture; elsewhere the comparison page does.
  const Image = 'Image' in elements ? elements.Image : undefined
  const nameOf = (id: string) => b.nicknames[id] ?? b.agents.find(a => a.id === id)?.name ?? id
  const needs = b.ideas.length
  const errors = grouped(b.problems.map(p => p.text))
  const ago = b.updatedAt ? Math.max(0, now - b.updatedAt) : 0
  const done = b.goals.filter(g => g.status === 'completed').length
  const running = b.agents.filter(a => a.status === 'running').length
  const tokens = Object.values(b.models).reduce((sum, t) => sum + total(t), 0)
  const most = Math.max(1, ...Object.values(b.models).map(total))
  const receipt: Run | undefined = b.run ?? b.receipts[0]
  // A thin line of characters in the terminal, a slim bar in the apps.
  const meter = (percent: number, color: ThemeKey) => {
    const share = Math.max(0, Math.min(100, Math.round(percent)))
    if (e.surface === 'terminal') {
      const wide = Math.max(10, e.props.bodyColumns - 6)
      const filled = Math.round((wide * share) / 100)

      return (
        <Box>
          <Text color={color}>{'━'.repeat(filled)}</Text>
          <Text color="subtle">{'─'.repeat(wide - filled)}</Text>
        </Box>
      )
    }

    return (
      <Box width="100%" height={0.3} backgroundColor="promptBorder">
        <Box width={`${share}%`} backgroundColor={color} />
      </Box>
    )
  }

  const tile = (value: string, label: string, color?: ThemeKey) => (
    <Box flexDirection="column" flexGrow={1} borderStyle="round" borderColor="promptBorder" paddingX={1}>
      <Text bold color={color}>
        {value}
      </Text>
      <Text dimColor>{label}</Text>
    </Box>
  )

  const section = (title: string, note?: string) => (
    <Box justifyContent="space-between">
      <Text bold>{title.toUpperCase()}</Text>
      {note !== undefined && <Text dimColor>{note}</Text>}
    </Box>
  )

  const idea = (one: IdeaChange) => (
    <Box flexDirection="column" borderStyle="round" borderColor="warning" paddingX={1}>
      <Text bold color="warning">
        ✎ Changed in {one.file}
      </Text>
      <Box gap={1}>
        <Box width={5} flexShrink={0}>
          <Text dimColor>Yours</Text>
        </Box>
        <Text color="success">{one.before}</Text>
      </Box>
      <Box gap={1}>
        <Box width={5} flexShrink={0}>
          <Text dimColor>Now</Text>
        </Box>
        <Text>{one.after ?? '(removed)'}</Text>
      </Box>
      <Box gap={1} justifyContent="flex-end">
        <Button key={`restore-${one.id}`} label="Restore mine" variant="primary" onPress={() => act.restore(one.id)} />
        <Button key={`keep-${one.id}`} label="Keep new" onPress={() => act.keep(one.id)} />
      </Box>
    </Box>
  )

  const limit = (l: Limit) => {
    const [mark, color] = level(l.percent)

    return (
      <Box flexDirection="column">
        <Box justifyContent="space-between">
          <Box gap={1}>
            <Text color={color}>{mark}</Text>
            <Text>{limitName(l.kind)} limit</Text>
          </Box>
          <Text bold>{Math.round(l.percent)}% used</Text>
        </Box>
        {meter(l.percent, color)}
        {until(l.resetsAt, now) !== '' && <Text dimColor>{until(l.resetsAt, now)}</Text>}
      </Box>
    )
  }

  const agent = (a: Agent) => {
    const [mark, color] = STATUS[a.status] ?? STATUS.idle!

    return (
      <Box flexDirection="column">
        <Box justifyContent="space-between" gap={1}>
          <Box gap={1}>
            <Text color={color}>{mark}</Text>
            <Text bold>
              {nameOf(a.id)} · {a.status}
            </Text>
          </Box>
          <Button key={`rename-${a.id}`} label="Rename" plain dimColor onPress={() => act.rename(a.id)} />
        </Box>
        <Text dimColor wrap="truncate-end">
          {'  '}
          {a.task}
        </Text>
        <Text dimColor wrap="truncate-end">
          {'  '}
          {a.model} · {count(a.tokens)} tokens · {minutes(now - a.startedAt)} since start
        </Text>
        {b.doing[a.id] && (
          <Text dimColor wrap="truncate-end">
            {'  '}
            {b.doing[a.id]!.calls} step(s), latest: {b.doing[a.id]!.last}
          </Text>
        )}
        {a.samples.length > 1 && (
          <Box gap={1}>
            <Text color="suggestion">
              {'  '}
              {spark(a.samples)}
            </Text>
            <Text dimColor>token trend</Text>
          </Box>
        )}
        {b.renaming === a.id && (
          <Input key={`name-${a.id}`} label="New name" autoFocus onSubmit={(value: string) => act.named(a.id, value)} />
        )}
      </Box>
    )
  }

  const card = (title: string, note: string | undefined, children: RenderChildren, color?: ThemeKey) => (
    <Box flexDirection="column" borderStyle="round" borderColor={color ?? 'promptBorder'} paddingX={1}>
      {section(title, note)}
      {children}
    </Box>
  )

  // Sections with nothing in them share one line instead of taking a card each.
  const quiet = [
    b.goals.length === 0 && 'goals',
    b.agents.length === 0 && 'agents',
    b.changes.length === 0 && 'file changes',
    b.codex.sessions === 0 && 'Codex',
  ].filter(Boolean)

  return (
    <Box flexDirection="column" gap={1}>
      <Box justifyContent="space-between" gap={1}>
        <Box gap={1}>
          <Text color="success">●</Text>
          <Text bold>Live</Text>
          <Text dimColor>{ago < 4000 ? 'updated just now' : `updated ${minutes(ago)} ago`}</Text>
        </Box>
        {b.run && (
          <Text color="suggestion" wrap="truncate-end">
            {b.run.skill} · {minutes(now - b.run.startedAt)}
          </Text>
        )}
      </Box>

      <Box gap={1} flexWrap="wrap">
        {tile(`${needs}`, 'need you', needs > 0 ? 'warning' : 'success')}
        {tile(`${running}`, 'running')}
        {tile(count(tokens), 'tokens')}
        {b.cost !== null && tile(`$${b.cost.toFixed(2)}`, 'est. cost')}
      </Box>

      {card(
        'Needs you',
        undefined,
        <Box flexDirection="column">
          {needs === 0 && <Text color="success">✓ Your ideas are as you left them</Text>}
          {b.ideasNote !== '' && <Text dimColor>{b.ideasNote}</Text>}
          {b.ideas.map(idea)}
          <Box justifyContent="flex-end">
            <Button key="refresh" label="Check again" plain dimColor onPress={act.refresh} />
          </Box>
        </Box>,
        needs > 0 ? 'warning' : undefined,
      )}

      {errors.length > 0 &&
        card(
          'Errors',
          `${b.problems.length} this session`,
          <Box flexDirection="column">
            {errors.slice(-4).map(one => (
              <Box justifyContent="space-between" gap={1}>
                <Box gap={1}>
                  <Text color="error">✗</Text>
                  <Text wrap="truncate-end">{one.text}</Text>
                </Box>
                {one.times > 1 && <Text dimColor>×{one.times}</Text>}
              </Box>
            ))}
            {errors.length > 4 && <Text dimColor>and {errors.length - 4} more</Text>}
            <Box justifyContent="flex-end">
              <Button key="clear" label="Clear errors" plain dimColor onPress={act.clear} />
            </Box>
          </Box>,
        )}

      {b.goals.length > 0 &&
        card(
          'Goals',
          `${done} of ${b.goals.length} done`,
          <Box flexDirection="column">
            {meter((done / b.goals.length) * 100, 'success')}
            {b.goals.slice(-8).map(g => (
              <Box gap={1}>
                <Text color={g.status === 'completed' ? 'success' : g.status === 'in_progress' ? 'warning' : 'subtle'}>
                  {g.status === 'completed' ? '✓' : g.status === 'in_progress' ? '◐' : '○'}
                </Text>
                <Text bold={g.status === 'in_progress'} dimColor={g.status === 'completed'} wrap="truncate-end">
                  {g.text}
                </Text>
              </Box>
            ))}
          </Box>,
        )}

      {card(
        'Usage',
        undefined,
        <Box flexDirection="column" gap={1}>
          {b.context !== null && (
            <Box flexDirection="column">
              <Box justifyContent="space-between">
                <Box gap={1}>
                  <Text color={level(b.context)[1]}>{level(b.context)[0]}</Text>
                  <Text>this chat's memory</Text>
                </Box>
                <Text bold>{Math.round(b.context)}% full</Text>
              </Box>
              {meter(b.context, level(b.context)[1])}
            </Box>
          )}
          {b.limits.length === 0 && <Text dimColor>Plan limits not reported yet.</Text>}
          {b.limits.map(limit)}
        </Box>,
      )}

      {receipt &&
        card(
          'Skill receipt',
          receipt.endedAt ? `took ${minutes(receipt.endedAt - receipt.startedAt)}` : '● running',
          <Box flexDirection="column">
            <Text bold>{receipt.skill}</Text>
            <Text>
              {receipt.files.length} file(s) changed · {receipt.errors} error(s) · {receipt.agents.length} agent(s)
            </Text>
            {receipt.files.slice(0, 5).map(file => (
              <Text dimColor wrap="truncate-start">
                {short(file.replace(`${b.cwd}/`, ''))}
              </Text>
            ))}
            {Object.entries(receipt.tokens).map(([model, t]) => (
              <Text dimColor>
                {model}: {count(total(t))} tokens (estimate)
              </Text>
            ))}
          </Box>,
        )}

      {b.agents.length > 0 &&
        card('Agents', `${running} of ${b.agents.length} running`, <Box flexDirection="column">{b.agents.map(agent)}</Box>)}

      {b.changes.length > 0 &&
        card(
          'File changes',
          `${b.changes.length} file(s)`,
          <Box flexDirection="column">
            {b.changes.slice(-6).map(c => (
              <Box justifyContent="space-between" gap={1}>
                <Text wrap="truncate-start">{short(c.file.replace(`${b.cwd}/`, ''))}</Text>
                <Box gap={1} flexShrink={0}>
                  <Text color="success">+{c.added}</Text>
                  <Text color="error">−{c.removed}</Text>
                </Box>
              </Box>
            ))}
          </Box>,
        )}

      {b.shot.target !== '' &&
        card(
          'Before and after',
          undefined,
          <Box flexDirection="column">
            <Text dimColor wrap="truncate-middle">
              {short(b.shot.target)}
            </Text>
            {b.shot.note !== '' && <Text>{b.shot.note}</Text>}
            {Image !== undefined &&
              [
                ['Before', b.shot.before],
                ['After', b.shot.after],
              ].map(
                ([title, file]) =>
                  file !== '' && (
                    <Box flexDirection="column">
                      <Text bold>{title}</Text>
                      <Image
                        source={{ file: file!, format: 'png' }}
                        columns={Math.max(10, Math.min(255, e.props.bodyColumns - 6))}
                        rows={Math.max(4, Math.min(255, Math.round((e.props.bodyColumns - 6) * 0.31)))}
                        alt={`${title} picture: use Open side by side`}
                      />
                    </Box>
                  ),
              )}
            {b.shot.page !== '' && <Button key="compare" label="Open side by side" onPress={act.compare} />}
          </Box>,
        )}

      {tokens > 0 &&
        card(
          'Tokens by model',
          'updates after each reply',
          <Box flexDirection="column">
            {Object.entries(b.models).map(([model, t]) => (
              <Box flexDirection="column">
                <Text>
                  {model}: {tokenLine(t)}
                </Text>
                {Object.keys(b.models).length > 1 && meter((total(t) / most) * 100, 'suggestion')}
              </Box>
            ))}
            {Object.entries(b.byAgent).map(([id, t]) => (
              <Box justifyContent="space-between">
                <Text dimColor>{id === 'main' ? 'Main chat' : nameOf(id)}</Text>
                <Text dimColor>{count(total(t))}</Text>
              </Box>
            ))}
          </Box>,
        )}

      {b.codex.sessions > 0 &&
        card(
          'Codex',
          'last 7 days',
          <Box flexDirection="column">
            {b.codex.limits.map(limit)}
            {Object.entries(b.codex.models).map(([model, t]) => (
              <Text>
                {model}: {tokenLine(t)}
              </Text>
            ))}
          </Box>,
        )}

      {b.activity.length > 0 &&
        card(
          'Activity',
          'newest first',
          <Box flexDirection="column">
            {b.activity
              .slice(-6)
              .reverse()
              .map(line => (
                <Box gap={1}>
                  <Text color={line.startsWith('✗') ? 'error' : line.startsWith('⊘') ? 'subtle' : 'success'}>{line.slice(0, 1)}</Text>
                  <Text dimColor wrap="truncate-end">
                    {line.slice(2)}
                  </Text>
                </Box>
              ))}
          </Box>,
        )}

      {quiet.length > 0 && <Text dimColor>Nothing yet in: {quiet.join(', ')}.</Text>}
      {b.shot.target === '' && <Text dimColor>Screenshots before and after: /ideas-shot followed by a page or file.</Text>}
    </Box>
  )
}
