import { useEffect, useRef, useState } from 'react'
import type { TelemetrySample } from '../../hooks/useTelemetry'
import { previewHaptic, type HapticPreviewSide } from '../../utils/hapticPreview'

/** Audition the edited effect inside Studio, independently of the game's gyro activation binding. */
export function useRumblePreview(sample: TelemetrySample | null, active: boolean, locked: string | undefined,
  effect: string, strength: number, interval: number, side: HapticPreviewSide) {
  const device = sample?.devices?.[0]
  const handle = device?.handle
  const motion = device?.status?.motion?.input
  const raw = device?.status?.gyro
  // Mapped telemetry is screen-relative (right/down). Older mappers report
  // controller axes instead: positive yaw is left and positive pitch is up.
  const right = motion?.x ?? -(raw?.y ?? 0)
  const up = motion ? -motion.y : (raw?.x ?? 0)
  const hasInput = !!(motion ?? raw)
  const timestamp = device?.status?.motion?.timestampMs ?? sample?.ts
  const unavailable = locked || (!device?.status ? 'Connect a Steam Controller to test rumble.'
    : device.type !== 24 ? 'This controller does not support gyro haptics.'
    : strength <= 0 ? 'Choose a strength above zero to test rumble.'
    : effect === 'OFF' ? 'Choose an effect other than Silent to test rumble.' : undefined)
  const [testingHandle, setTestingHandle] = useState<number | null>(null)
  const testing = active && !unavailable && testingHandle !== null && testingHandle === handle
  const [degrees, setDegrees] = useState(0)
  const last = useRef<number | null>(null)
  const remainder = useRef(0)
  const turnAxis = useRef<'horizontal' | 'vertical' | null>(null)

  useEffect(() => {
    if (!testing) setTestingHandle(null)
    const stop = () => setTestingHandle(null)
    const onVisibility = () => { if (document.hidden) stop() }
    if (!testing) return
    window.addEventListener('blur', stop)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('blur', stop)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [testing])

  useEffect(() => {
    last.current = null
    remainder.current = 0
    turnAxis.current = null
    setDegrees(0)
  }, [active, handle, testing, interval])

  useEffect(() => {
    if (!active || !hasInput) { last.current = null; remainder.current = 0; turnAxis.current = null; return }
    const now = timestamp ?? performance.now()
    const previous = last.current
    last.current = now
    if (previous === null || previous === now) return
    const elapsed = (now - previous) / 1000
    // Discard gaps and their partial interval. Never replay a backlog of haptics.
    const distance = Math.hypot(right, up) * elapsed
    if (elapsed <= 0 || elapsed > 0.25 || !Number.isFinite(distance)) { remainder.current = 0; turnAxis.current = null; return }
    if (distance === 0) return
    // Use the larger component for the direction. A small margin keeps
    // diagonal movement from flipping sign as the two axes trade places.
    const horizontal = Math.abs(right), vertical = Math.abs(up)
    if (turnAxis.current === null) turnAxis.current = horizontal >= vertical ? 'horizontal' : 'vertical'
    else if (horizontal > vertical * 1.15) turnAxis.current = 'horizontal'
    else if (vertical > horizontal * 1.15) turnAxis.current = 'vertical'
    const signedTurn = distance * Math.sign(turnAxis.current === 'horizontal' ? right : up)
    setDegrees(value => value + signedTurn)
    if (!testing || !(interval > 0)) return
    remainder.current += distance
    if (remainder.current >= interval) {
      remainder.current %= interval
      previewHaptic(effect, strength, side, false, handle)
    }
  }, [active, hasInput, right, up, timestamp, testing, interval, effect, strength, side, handle, sample])

  return {
    degrees, testing, unavailable,
    toggle: () => { if (active && !unavailable && handle !== undefined) setTestingHandle(current => current === handle ? null : handle) },
    once: () => { if (active && !unavailable && handle !== undefined) previewHaptic(effect, strength, side, false, handle) },
  }
}
