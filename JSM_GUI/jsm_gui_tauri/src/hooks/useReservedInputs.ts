import { useState, useEffect } from 'react'
import { desktopBridge } from '../platform/desktopBridge'

export function useReservedInputs() {
  const [reservedNames, setReservedNames] = useState<Record<string, string[]>>({})
  useEffect(() => {
    let live = true
    desktopBridge.listGlobalChords().then(chords => {
      if (!live) return
      const names: Record<string, string[]> = {}
      for (const chord of chords) {
        const name = chord.profilePath.split(/[\\/]/).pop()?.replace(/\.txt$/i, '') || 'a configuration'
        for (const button of chord.triggerGroups?.flat() ?? chord.buttons) {
          const key = button.toUpperCase()
          names[key] = [...new Set([...(names[key] ?? []), name])]
        }
      }
      setReservedNames(names)
    }).catch(() => {})
    return () => { live = false }
  }, [])

  return reservedNames
}
