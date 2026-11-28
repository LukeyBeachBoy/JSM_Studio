import { useEffect, useRef, useState } from 'react'

const key = 'jsm.profileLastUsed'

export function useProfileActivity(name: string | null, slot: number | null) {
  const previousName = useRef<string | null>(null)
  const [lastUsed, setLastUsed] = useState<Record<string, number>>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(key) ?? '{}')
      return Object.fromEntries(Object.entries(stored).filter(([, time]) => Number.isFinite(time))) as Record<string, number>
    } catch { return {} }
  })
  useEffect(() => {
    const outgoing = previousName.current
    previousName.current = name
    if (!name && !outgoing) return
    const now = Date.now()
    setLastUsed(previous => {
      const next = { ...previous }
      if (outgoing) next[outgoing] = now
      if (name) next[name] = now
      return next
    })
  }, [name, slot])
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(lastUsed)) } catch { /* Session ordering still works. */ }
  }, [lastUsed])
  return lastUsed
}
