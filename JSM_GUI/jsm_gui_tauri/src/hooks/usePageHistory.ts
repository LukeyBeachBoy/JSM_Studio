import { useCallback, useEffect, useRef } from 'react'
import type { PrimaryTab } from '../shell/pages'
import { activeOverlay } from '../nav/activeOverlay'

// Use the webview's history as well as its mouse events. A mouse driver can
// deliver a native browser Back/Forward command instead of a DOM button.
export function usePageHistory(restore: (tab: PrimaryTab) => void) {
  const entries = useRef<PrimaryTab[]>(['home'])
  const index = useRef(0)
  const session = useRef(Date.now())
  useEffect(() => {
    const state = (page: number) => ({ jsmSession: session.current, page })
    window.history.replaceState(state(index.current), '')
    const pop = (event: PopStateEvent) => {
      const page = event.state?.page
      if (event.state?.jsmSession !== session.current || !Number.isInteger(page) || !entries.current[page]) return
      index.current = page
      restore(entries.current[page])
    }
    const surface = () => document.querySelector('[data-radix-popper-content-wrapper]') ?? activeOverlay()
    const sideButton = (event: MouseEvent) => event.button === 3 || event.button === 4
    let pressed: { button: number; surface: Element | null } | null = null
    const capturing = () => document.body.dataset.bindingCapture === 'true' || document.body.dataset.padListening === 'true'
    // Outside-press handlers run before mouseup. Give navigation sole ownership
    // of its buttons, while leaving input recorders their full press/release pair.
    const pointer = (event: PointerEvent) => {
      if (sideButton(event) && !capturing()) event.stopPropagation()
    }
    const auxiliary = (event: MouseEvent) => {
      if (sideButton(event)) { event.preventDefault(); event.stopPropagation() }
    }
    const down = (event: MouseEvent) => {
      if (!sideButton(event)) return
      pressed = capturing() || event.defaultPrevented ? null : { button: event.button, surface: surface() }
      if (pressed) { event.preventDefault(); event.stopPropagation() }
    }
    const up = (event: MouseEvent) => {
      if (!sideButton(event)) return
      const start = pressed
      pressed = null
      if (capturing()) { event.preventDefault(); return }
      const navigate = start?.button === event.button && !event.defaultPrevented
      event.preventDefault()
      event.stopPropagation()
      if (!navigate || start.surface !== surface()) return
      if (start.surface) {
        if (event.button === 3) (document.activeElement ?? document.body).dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))
        return
      }
      const delta = event.button === 3 ? -1 : 1
      if (entries.current[index.current + delta]) window.history.go(delta)
    }
    window.addEventListener('popstate', pop)
    window.addEventListener('pointerdown', pointer, true)
    window.addEventListener('pointerup', pointer, true)
    window.addEventListener('auxclick', auxiliary, true)
    window.addEventListener('mousedown', down, true)
    window.addEventListener('mouseup', up, true)
    return () => {
      window.removeEventListener('popstate', pop)
      window.removeEventListener('pointerdown', pointer, true)
      window.removeEventListener('pointerup', pointer, true)
      window.removeEventListener('auxclick', auxiliary, true)
      window.removeEventListener('mousedown', down, true)
      window.removeEventListener('mouseup', up, true)
    }
  }, [restore])

  return useCallback((tab: PrimaryTab) => {
    entries.current.splice(index.current + 1, Infinity, tab)
    index.current++
    window.history.pushState({ jsmSession: session.current, page: index.current }, '')
  }, [])
}
