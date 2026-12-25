// How the panel looks. Colors are theme names, so light and dark both work,
// and every state has a mark and a word as well as a color.
import type { EngineInterface, ThemeKey, RenderInput } from 'claude-code'

import { count, limitName, minutes, short, spark, tokenLine } from './panel'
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
  const needs = b.ideas.length + b.problems.length
  const done = b.goals.filter(g => g.status === 'completed').length
  const running = b.agents.filter(a => a.status === 'running').length
  const tokens = Object.values(b.models).reduce((sum, t) => sum + total(t), 0)
  const most = Math.max(1, ...Object.values(b.models).map(total))
  const receipt: Run | undefined = b.run ?? b.receipts[0]
  // A thin line of characters in the terminal, a slim bar in the apps.
  const meter = (percent: number, color: ThemeKey) => {
    const share = Math.max(0, Math.min(100, Math.round(percent)))
    if (e.surface === 'terminal') {
      const wide = Math.max(10, e.props.bodyColumns - 2)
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

  return (
    <Box flexDirection="column" gap={1} overflowY="scroll">
      <Box gap={1} flexWrap="wrap">
        {tile(`${needs}`, 'need you', needs > 0 ? 'warning' : 'success')}
        {tile(`${running}`, 'running')}
        {tile(count(tokens), 'tokens in+out')}
        {b.cost !== null && tile(`$${b.cost.toFixed(2)}`, 'est. cost')}
      </Box>

      <Box flexDirection="column">
        {section('Needs you')}
        {needs === 0 && <Text color="success">✓ All clear</Text>}
        {b.ideasNote !== '' && <Text dimColor>{b.ideasNote}</Text>}
        {b.ideas.map(idea)}
        {b.problems.map(p => (
          <Box gap={1}>
            <Text color="error">✗</Text>
            <Text>{p.text}</Text>
          </Box>
        ))}
        <Box gap={3} justifyContent="flex-end">
          {b.problems.length > 0 && <Button key="clear" label="Clear errors" plain dimColor onPress={act.clear} />}
          <Button key="refresh" label="Check again" plain dimColor onPress={act.refresh} />
        </Box>
      </Box>

      <Box flexDirection="column">
        {section('Skill receipt')}
        {!receipt && <Text dimColor>No skill has run yet.</Text>}
        {receipt && (
          <Box flexDirection="column" borderStyle="round" borderColor="promptBorder" paddingX={1}>
            <Box justifyContent="space-between" gap={1}>
              <Text bold>{receipt.skill}</Text>
              <Text dimColor>{receipt.endedAt ? `took ${minutes(receipt.endedAt - receipt.startedAt)}` : '● running'}</Text>
            </Box>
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
          </Box>
        )}
      </Box>

      <Box flexDirection="column">
        {section('Goals', b.goals.length > 0 ? `${done} of ${b.goals.length} done` : undefined)}
        {b.goals.length === 0 && <Text dimColor>Appears when Claude makes a task list.</Text>}
        {b.goals.length > 0 && meter((done / b.goals.length) * 100, 'success')}
        {b.goals.slice(-8).map(g => (
          <Box gap={1}>
            <Text color={g.status === 'completed' ? 'success' : g.status === 'in_progress' ? 'warning' : 'subtle'}>
              {g.status === 'completed' ? '✓' : g.status === 'in_progress' ? '◐' : '○'}
            </Text>
            <Text dimColor={g.status === 'completed'} wrap="truncate-end">
              {g.text}
            </Text>
          </Box>
        ))}
      </Box>

      <Box flexDirection="column" gap={1}>
        {section('Plan limits')}
        {b.limits.length === 0 && <Text dimColor>Not reported yet.</Text>}
        {b.limits.map(limit)}
      </Box>

      <Box flexDirection="column">
        {section('Agents', b.agents.length > 0 ? `${running} of ${b.agents.length} running` : undefined)}
        {b.agents.length === 0 && <Text dimColor>No other agents yet.</Text>}
        {b.agents.map(agent)}
      </Box>

      <Box flexDirection="column">
        {section('File changes', b.changes.length > 0 ? `${b.changes.length} file(s)` : undefined)}
        {b.changes.length === 0 && <Text dimColor>No files changed yet.</Text>}
        {b.changes.slice(-6).map(c => (
          <Box justifyContent="space-between" gap={1}>
            <Text wrap="truncate-start">{short(c.file.replace(`${b.cwd}/`, ''))}</Text>
            <Box gap={1} flexShrink={0}>
              <Text color="success">+{c.added}</Text>
              <Text color="error">−{c.removed}</Text>
            </Box>
          </Box>
        ))}
      </Box>

      <Box flexDirection="column">
        {section('Before and after')}
        {b.shot.target === '' && <Text dimColor>Turn on with /ideas-shot followed by your page or file.</Text>}
        {b.shot.target !== '' && (
          <Text dimColor wrap="truncate-middle">
            {short(b.shot.target)}
          </Text>
        )}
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
                    columns={Math.max(10, Math.min(255, e.props.bodyColumns - 2))}
                    rows={Math.max(4, Math.min(255, Math.round((e.props.bodyColumns - 2) * 0.31)))}
                    alt={`${title} picture: use Open side by side`}
                  />
                </Box>
              ),
          )}
        {b.shot.page !== '' && <Button key="compare" label="Open side by side" onPress={act.compare} />}
      </Box>

      <Box flexDirection="column">
        {section('Tokens by model', 'this session')}
        {tokens === 0 && <Text dimColor>No finished turns yet.</Text>}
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
      </Box>

      <Box flexDirection="column" gap={1}>
        {section('Codex', 'last 7 days')}
        {b.codex.sessions === 0 && <Text dimColor>No Codex sessions found on this computer.</Text>}
        {b.codex.limits.map(limit)}
        {Object.entries(b.codex.models).map(([model, t]) => (
          <Text>
            {model}: {tokenLine(t)}
          </Text>
        ))}
      </Box>

      <Box flexDirection="column">
        {section('Activity')}
        {b.activity.length === 0 && <Text dimColor>No tool calls yet.</Text>}
        {b.activity.slice(-6).map(line => (
          <Box gap={1}>
            <Text color={line.startsWith('✗') ? 'error' : line.startsWith('⊘') ? 'subtle' : 'success'}>{line.slice(0, 1)}</Text>
            <Text dimColor wrap="truncate-end">
              {line.slice(2)}
            </Text>
          </Box>
        ))}
      </Box>
    </Box>
  )
}
