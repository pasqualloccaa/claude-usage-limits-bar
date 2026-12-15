import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'
import type { Window } from '../types'

const windows = atom({ plugin: 'usage-limits-bar', key: 'windows' } as const, [] as Window[])

const LABELS: Record<string, string> = { five_hour: '5h', seven_day: '7d' }

export function row(list: Window[]): string {
  return list
    .filter(w => LABELS[w.kind])
    .map(w => `${LABELS[w.kind]} ${Math.round(w.percentUsed)}%`)
    .join(' · ')
}

// The Claude config folder (~/.claude, or CLAUDE_CONFIG_DIR), taken from this plugin's data
// folder, which Claude Code keeps under <config>/plugins/data/. The VS Code extension reads
// usage-limits.json there.
export function limitsFile(pluginData: string | undefined): string | undefined {
  const at = pluginData?.replace(/\\/g, '/').lastIndexOf('/plugins/data/') ?? -1
  return at > 0 ? `${pluginData!.replace(/\\/g, '/').slice(0, at)}/usage-limits.json` : undefined
}

let file: string | undefined

async function save($: EngineInterface, list: Window[]) {
  await update($, windows, () => list)
  if (file && list.length) await $.fs.write(file, JSON.stringify(list)).catch(() => {})
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    file = limitsFile((await $.process.hookEnv().catch(() => ({} as Record<string, string>))).CLAUDE_PLUGIN_DATA)
    const usage = await $.session.usage().catch(() => undefined)
    if (usage) await save($, usage.rateLimits)
    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    await save($, e.rateLimits)
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const text = row(await read($, windows))
    if (e.props.hasSurvey || !text) return next(e)
    const { Text } = $.ui.resolve(e)
    return <Text dimColor>Claude limits · {text}</Text>
  })
}
