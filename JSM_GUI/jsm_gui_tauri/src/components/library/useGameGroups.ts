import { useEffect, useMemo, useState } from 'react'
import type { AutoloadRule, SteamApp } from '../../platform/desktopBridge'
import type { ConfigFacts } from '../../utils/libraryGraph'
import { processStemOf } from '../../hooks/useAppIcon'
import { steamAppFor } from './gameArt'

export type GameGroup = {
  key: string
  name: string
  profiles: string[]
  steamAppId?: string
  exePath?: string
  processName?: string
}

export function useGameGroups(names: string[], configs: Record<string, ConfigFacts>, rules: AutoloadRule[]) {
  const [apps, setApps] = useState<Record<string, SteamApp | null>>({})
  const paths = useMemo(() => [...new Set([
    ...rules.map(rule => rule.exePath), ...names.map(name => configs[name]?.game?.exePath),
  ].filter((path): path is string => Boolean(path)))], [rules, names, configs])
  useEffect(() => {
    let live = true
    void Promise.all(paths.map(async path => [path, await steamAppFor(path)] as const))
      .then(entries => { if (live) setApps(Object.fromEntries(entries)) })
    return () => { live = false }
  }, [paths])
  return useMemo(() => {
    const groups = new Map<string, GameGroup>()
    const unlinked: string[] = []
    for (const name of names) {
      const meta = configs[name]?.game
      const links = rules.filter(rule => rule.kind === 'profile' && !rule.builtIn && rule.profileName === name)
      if (!links.length && !meta?.name && !meta?.steamAppId && !meta?.exePath) { unlinked.push(name); continue }
      for (const rule of links.length ? links : [null]) {
        const exePath = rule?.exePath || meta?.exePath
        const app = exePath ? apps[exePath] : null
        const steamAppId = app?.appId || meta?.steamAppId
        const process = rule?.processName || meta?.processName
        const key = steamAppId ? `steam:${steamAppId}` : exePath ? `exe:${exePath.replace(/\\/g, '/').toLowerCase()}`
          : process ? `process:${processStemOf(process).toLowerCase()}` : `name:${meta?.name?.toLowerCase()}`
        const group = groups.get(key)
        if (group) {
          if (!group.profiles.includes(name)) group.profiles.push(name)
          group.exePath ??= exePath
        } else {
          groups.set(key, { key, name: app?.name || meta?.name || processStemOf(exePath || process || name),
            steamAppId, exePath, processName: process, profiles: [name] })
        }
      }
    }
    return { groups: [...groups.values()], unlinked }
  }, [apps, names, configs, rules])
}
