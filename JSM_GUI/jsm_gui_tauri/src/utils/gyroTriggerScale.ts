import { readVirtualSetting, writeVirtualSetting } from './virtualStickSettings'
import { accelSensitivityAt, type AccelCurveParams } from './accelCurve'
import type { TelemetrySample } from '../hooks/useTelemetry'

// Trigger-scaled gyro (mapper: include/GyroTriggerScale.h). How far a trigger
// is pulled picks a multiplier for gyro output, read off stops "pull:speed" in
// percent. This file is the editor's copy of that math, kept identical so the
// preview shows what the mapper will do; tests/gyro_trigger_scale_regression.cjs
// checks the two against the same cases.
//
// A released trigger (below TOUCH) always leaves gyro alone. Past it there is
// an implied stop at 0% pull, 100% speed, unless a stop is placed at 0, which
// then applies from the lightest touch. Smooth blends linearly between stops;
// Step holds each stop's speed until the next one.
//
// GYRO_TRIGGER_CURVE says what the acceleration curve does meanwhile: KEEP
// scales its output; STEADY also lowers its top (MAX_GYRO_SENS) to its bottom
// (MIN_GYRO_SENS), complete from the first stop on.

export type TriggerStop = { pull: number; speed: number; silent?: boolean }
export type TriggerSource = 'OFF' | 'LEFT' | 'RIGHT'
export type TriggerBlend = 'SMOOTH' | 'STEP'
export type TriggerCurve = 'KEEP' | 'STEADY'

export const TRIGGER_SCALE_KEYS = [
  'GYRO_TRIGGER_SCALE', 'GYRO_TRIGGER_STOPS', 'GYRO_TRIGGER_BLEND',
  'GYRO_TRIGGER_HAPTIC_INTENSITY', 'GYRO_TRIGGER_HAPTIC_EFFECT', 'GYRO_TRIGGER_HAPTIC_SIDE', 'GYRO_TRIGGER_HAPTIC_RELEASE', 'GYRO_TRIGGER_CURVE',
  'GYRO_TRIGGER_QUICK_PULL', 'GYRO_TRIGGER_QUICK_RELEASE', 'GYRO_TRIGGER_EASE_OFF', 'GYRO_TRIGGER_ENGAGE_TIME',
] as const

export const MAX_SPEED = 200
/** The mapper's hysteresis: how far a pull must fall back before a stop is un-crossed. */
export const HYSTERESIS = 2
/** Stops closer than this are the same stop. */
export const MIN_GAP = 1
/** Below this pull (percent) the trigger counts as released: gyro at full speed, curve untouched. */
export const TOUCH = 1
export const MAX_STOPS = 8
export const DEFAULT_HAPTIC_STRENGTH = 50
export const DEFAULT_STOPS: TriggerStop[] =[{ pull: 0, speed: 50 }, { pull: 100, speed: 100 }]

const round2 = (value: number) => Math.round(value * 100) / 100
const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value))
const isRest = (stop: TriggerStop) => stop.pull <= 0.01

/** Sorted by pull, out-of-range stops dropped, one stop per position (the later wins). */
export function normaliseStops(stops: TriggerStop[]): TriggerStop[] {
  const valid = stops.filter(stop => Number.isFinite(stop.pull) && Number.isFinite(stop.speed) && stop.pull >= 0 && stop.pull <= 100 && stop.speed >= 0 && stop.speed <= MAX_SPEED)
  const sorted = valid.map((stop, index) => ({ stop, index })).sort((a, b) => a.stop.pull - b.stop.pull || a.index - b.index).map(entry => entry.stop)
  const out: TriggerStop[] = []
  for (const stop of sorted) {
    const tidy = { pull: round2(stop.pull), speed: round2(stop.speed), ...(stop.silent ? { silent: true } : {}) }
    if (out.length && Math.abs(out[out.length - 1].pull - tidy.pull) < 0.01) out[out.length - 1] = tidy
    else out.push(tidy)
  }
  return out
}

/** "0:40 60:100 90:25:silent" → stops; null when the text is not a valid list. */
export function parseStops(text: string | undefined): TriggerStop[] | null {
  if (text === undefined) return null
  const tokens = text.trim().split(/\s+/).filter(Boolean)
  if (!tokens.length) return null
  if (tokens.length === 1 && tokens[0].toUpperCase() === 'NONE') return []
  const stops: TriggerStop[] = []
  for (const token of tokens) {
    const parts = token.split(':')
    if (parts.length < 2 || parts.length > 3 || (parts.length === 3 && parts[2].toLowerCase() !== 'silent')) return null
    const pull = Number(parts[0]), speed = Number(parts[1])
    if (parts[0] === '' || parts[1] === '' || !Number.isFinite(pull) || !Number.isFinite(speed) || pull < 0 || pull > 100 || speed < 0 || speed > MAX_SPEED) return null
    stops.push({ pull, speed, ...(parts.length === 3 ? { silent: true } : {}) })
  }
  return normaliseStops(stops)
}

export function formatStops(stops: TriggerStop[]): string {
  const tidy = normaliseStops(stops)
  if (!tidy.length) return 'NONE'
  return tidy.map(stop => `${stop.pull}:${stop.speed}${stop.silent ? ':silent' : ''}`).join(' ')
}

/** Speed (percent) a Smooth blend gives at a pull (percent). */
export function smoothSpeed(stops: TriggerStop[], pull: number): number {
  if (!stops.length || !Number.isFinite(pull) || pull < TOUCH) return 100
  pull = clamp(pull, 0, 100)
  let fromPull = 0, fromSpeed = 100, index = 0
  if (isRest(stops[0])) { fromPull = stops[0].pull; fromSpeed = stops[0].speed; index = 1 }
  for (; index < stops.length; index++) {
    const to = stops[index]
    if (pull <= to.pull) {
      const span = to.pull - fromPull
      const t = span > 1e-4 ? (pull - fromPull) / span : 1
      return fromSpeed + clamp(t, 0, 1) * (to.speed - fromSpeed)
    }
    fromPull = to.pull; fromSpeed = to.speed
  }
  return fromSpeed
}

/** Stops passed (with the mapper's hysteresis on the way back); `level` is the previous result. */
export function advanceLevel(stops: TriggerStop[], pull: number, level: number): number {
  let base = 0
  while (base < stops.length && isRest(stops[base])) base++
  level = clamp(level, base, stops.length)
  while (level < stops.length && pull >= stops[level].pull) level++
  while (level > base && pull < stops[level - 1].pull - HYSTERESIS) level--
  return level
}

export const stepSpeed = (stops: TriggerStop[], level: number) => (!stops.length || level <= 0 ? 100 : stops[Math.min(level, stops.length) - 1].speed)

/** Speed at a pull with no history: what the graph draws for Step. */
export function speedAt(stops: TriggerStop[], pull: number, blend: TriggerBlend): number {
  if (pull < TOUCH) return 100
  return blend === 'STEP' ? stepSpeed(stops, advanceLevel(stops, pull, 0)) : smoothSpeed(stops, pull)
}

/**
 * How far Steady has taken the acceleration out, 0..1 (mapper: steadyWeight).
 * Complete from the first stop on: Step switches it on there, Smooth fades it
 * in over the pull before it, and a stop at 0 has it from the lightest touch.
 * `level` is advanceLevel's result for Step.
 */
export function steadyWeight(stops: TriggerStop[], pull: number, level: number, blend: TriggerBlend): number {
  if (!stops.length || !Number.isFinite(pull) || pull < TOUCH) return 0
  if (blend === 'STEP') return level > 0 ? 1 : 0
  if (isRest(stops[0])) return 1
  return clamp(pull / stops[0].pull, 0, 1)
}

/** The response at a pull with no history: speed (percent) and Steady's weight. */
export function responseAt(stops: TriggerStop[], pull: number, blend: TriggerBlend, curve: TriggerCurve) {
  const level = advanceLevel(stops, pull, 0)
  return { speed: speedAt(stops, pull, blend), steady: curve === 'STEADY' ? steadyWeight(stops, pull, level, blend) : 0 }
}

/**
 * The curve as it is while the trigger is held: its top lowered towards its
 * bottom by `steady` (every curve is min + (max - min) * shape, so this is the
 * mapper's blend to MIN_GYRO_SENS), and the whole of it scaled by `speed`.
 */
export function aimingParams(params: AccelCurveParams, steady: number): AccelCurveParams {
  if (!(steady > 0)) return params
  return { ...params, maxSens: params.maxSens + (params.minSens - params.maxSens) * clamp(steady, 0, 1) }
}

export const aimingSensitivityAt = (speedDegrees: number, params: AccelCurveParams, response: { speed: number; steady: number }) =>
  accelSensitivityAt(speedDegrees, aimingParams(params, response.steady)) * response.speed / 100

/** The pull the curve graph draws "while aiming" at when the trigger is not held: where the setup has fully taken hold. */
export function referencePull(stops: TriggerStop[]): number {
  const first = stops.find(stop => !isRest(stop))
  return first ? first.pull : 100
}

// ---- Quick pulls and releases (mapper: GyroTriggerScale.h Quick / Tracker).
// A pull that reaches the end of the stops within the quick-pull window skips
// them until the trigger eases back; a release faster than the quick-release
// time drops straight to normal speed; the stops blend back in afterwards.
// Kept identical to the mapper's tracker; percent here, fractions there.

export type QuickSettings = {
  /** ms; 0 = off. */
  pullMs: number
  /** ms; 0 = off. */
  releaseMs: number
  /** Percent of travel to ease back from a quick pull's furthest point. */
  easeOff: number
  /** ms the stops take to blend in after a skip or quick release. */
  engageMs: number
}
export const QUICK_OFF: QuickSettings = { pullMs: 0, releaseMs: 0, easeOff: 5, engageMs: 100 }
/** What turning each part on writes. */
export const DEFAULT_QUICK_PULL_MS = 150
export const DEFAULT_QUICK_RELEASE_MS = 150
const VELOCITY_SECONDS = 0.015
const SETTLE_SECONDS = 0.06
const QUICK_PULL_END = 95

export function quickPullEnd(stops: TriggerStop[]): number {
  const last = stops.reduce((max, stop) => Math.max(max, stop.pull), 0)
  return last > 0.01 ? Math.min(last, QUICK_PULL_END) : QUICK_PULL_END
}

export type TriggerPhase = 'released' | 'deciding' | 'skipping' | 'engaged' | 'releasing'

export type TrackerResult = {
  /** Speed in percent, with the quick-pull weight applied. */
  speed: number
  /** Steady's weight, with the quick-pull weight applied. */
  steady: number
  /** The stop to buzz for this update, or -1; `pressed` is the direction. */
  crossed: number
  pressed: boolean
  /** How much of the stops' effect applies (0 = normal speed). */
  weight: number
  phase: TriggerPhase
}

/** The mapper's per-controller tracker, fed telemetry pulls and their times. */
export class TriggerTracker {
  level = 0
  primed = false
  phase: TriggerPhase = 'released'
  elapsed = 0
  peak = 0
  engage = 1
  /** Percent per second, smoothed. */
  velocity = 0
  prevPull = 0
  settled = 0
  levelAtTouch = 0

  reset() { Object.assign(this, new TriggerTracker()) }

  /** `pull` in percent, `dt` in seconds since the last update. */
  update(stops: TriggerStop[], pull: number, blend: TriggerBlend, curve: TriggerCurve, dt = 0, quick: QuickSettings = QUICK_OFF): TrackerResult {
    if (!Number.isFinite(pull)) pull = 0
    pull = clamp(pull, 0, 100)
    if (!Number.isFinite(dt) || dt < 0) dt = 0
    const before = this.phase
    const next = advanceLevel(stops, pull, this.level)
    let crossed = -1, pressed = true
    if (this.primed && next !== this.level) { pressed = next > this.level; crossed = pressed ? next - 1 : next }
    this.level = next

    if (this.primed && dt > 0) {
      const raw = (pull - this.prevPull) / dt
      this.velocity += (raw - this.velocity) * (1 - Math.exp(-dt / VELOCITY_SECONDS))
    } else this.velocity = 0
    this.prevPull = pull

    const releaseSeconds = quick.releaseMs / 1000, pullSeconds = quick.pullMs / 1000, engageSeconds = quick.engageMs / 1000
    const releasing = releaseSeconds > 0 && this.velocity <= -100 / releaseSeconds
    let engagedNow = false
    if (pull < TOUCH) { this.phase = 'released'; this.engage = 1 }
    else if (!this.primed) { this.phase = 'engaged'; this.engage = 1 }
    else {
      if (this.phase === 'released') {
        if (pullSeconds > 0) { this.phase = 'deciding'; this.elapsed = 0; this.levelAtTouch = advanceLevel(stops, 0, 0) }
        else { this.phase = 'engaged'; this.engage = 1 }
      }
      if (this.phase === 'deciding') {
        this.elapsed += dt
        if (pull >= quickPullEnd(stops)) { this.phase = 'skipping'; this.peak = pull }
        else if (this.elapsed >= pullSeconds) { this.phase = 'engaged'; this.engage = 0; engagedNow = true }
      } else if (this.phase === 'skipping') {
        this.peak = Math.max(this.peak, pull)
        if (releasing) { this.phase = 'releasing'; this.settled = 0 }
        else if (pull < this.peak - quick.easeOff) { this.phase = 'engaged'; this.engage = 0 }
      } else if (this.phase === 'engaged') {
        if (releasing) { this.phase = 'releasing'; this.settled = 0 }
      } else if (this.phase === 'releasing') {
        const stillRate = releaseSeconds > 0 ? 25 / releaseSeconds : 0
        this.settled = this.velocity > -stillRate ? this.settled + dt : 0
        if (this.settled >= SETTLE_SECONDS) { this.phase = 'engaged'; this.engage = 0 }
      }
    }
    if (this.phase === 'engaged' && this.engage < 1) this.engage = engageSeconds > 0 ? Math.min(1, this.engage + dt / engageSeconds) : 1

    const weight = this.phase === 'engaged' ? this.engage : this.phase === 'released' ? 1 : 0
    let outCrossed = -1, outPressed = true
    if (engagedNow) {
      if (this.level > this.levelAtTouch) { outCrossed = this.level - 1; outPressed = true }
    } else if ((this.phase === 'engaged' || this.phase === 'released') && before !== 'deciding' && before !== 'skipping' && before !== 'releasing') {
      outCrossed = crossed; outPressed = pressed
    }
    this.primed = true
    const raw = pull < TOUCH ? 100 : blend === 'STEP' ? stepSpeed(stops, this.level) : smoothSpeed(stops, pull)
    const steady = curve === 'STEADY' ? steadyWeight(stops, pull, this.level, blend) : 0
    return { speed: 100 + (raw - 100) * weight, steady: steady * weight, crossed: outCrossed, pressed: outPressed, weight, phase: this.phase }
  }
}

/** The trigger's pull now, 0-100, or null without telemetry or a trigger. */
export function livePull(sample: TelemetrySample | null, source: TriggerSource): number | null {
  const triggers = sample?.devices?.[0]?.status?.triggers
  if (!triggers || source === 'OFF') return null
  const value = source === 'RIGHT' ? triggers.right : triggers.left
  return typeof value === 'number' && Number.isFinite(value) ? clamp(value * 100, 0, 100) : null
}

// ---- Reading and writing a configuration.

export type TriggerScaleSettings = {
  source: TriggerSource
  stops: TriggerStop[]
  /** True when the stored list was missing or unreadable, so the defaults are shown. */
  stopsDefaulted: boolean
  blend: TriggerBlend
  hapticIntensity: number
  hapticEffect: string
  hapticSide: number
  hapticRelease: boolean
  curve: TriggerCurve
  quick: QuickSettings
}

export function readTriggerScale(text: string): TriggerScaleSettings {
  const get = (key: string) => readVirtualSetting(text, key)?.trim()
  const source = (get('GYRO_TRIGGER_SCALE') ?? 'OFF').toUpperCase()
  const parsed = parseStops(get('GYRO_TRIGGER_STOPS'))
  const intensity = Number(get('GYRO_TRIGGER_HAPTIC_INTENSITY') ?? 0)
  const side = Number(get('GYRO_TRIGGER_HAPTIC_SIDE') ?? 0)
  const num = (key: string, fallback: number, lo: number, hi: number) => { const value = Number(get(key) ?? fallback); return Number.isFinite(value) ? clamp(value, lo, hi) : fallback }
  return {
    source: source === 'LEFT' || source === 'RIGHT' ? source : 'OFF',
    stops: parsed ?? DEFAULT_STOPS,
    stopsDefaulted: parsed === null,
    blend: (get('GYRO_TRIGGER_BLEND') ?? '').toUpperCase() === 'STEP' ? 'STEP' : 'SMOOTH',
    hapticIntensity: Number.isFinite(intensity) ? clamp(intensity, 0, 100) : 0,
    hapticEffect: (get('GYRO_TRIGGER_HAPTIC_EFFECT') ?? 'CLICK').toUpperCase(),
    hapticSide: Number.isInteger(side) && side >= 0 && side <= 3 ? side : 0,
    hapticRelease: (get('GYRO_TRIGGER_HAPTIC_RELEASE') ?? 'OFF').toUpperCase() === 'ON',
    curve: (get('GYRO_TRIGGER_CURVE') ?? '').toUpperCase() === 'STEADY' ? 'STEADY' : 'KEEP',
    quick: {
      pullMs: num('GYRO_TRIGGER_QUICK_PULL', QUICK_OFF.pullMs, 0, 1000),
      releaseMs: num('GYRO_TRIGGER_QUICK_RELEASE', QUICK_OFF.releaseMs, 0, 1000),
      easeOff: num('GYRO_TRIGGER_EASE_OFF', QUICK_OFF.easeOff, 0, 50),
      engageMs: num('GYRO_TRIGGER_ENGAGE_TIME', QUICK_OFF.engageMs, 0, 1000),
    },
  }
}

export const writeStops = (text: string, stops: TriggerStop[]) => writeVirtualSetting(text, 'GYRO_TRIGGER_STOPS', formatStops(stops))

/** Turning it on writes the stops too, so the file says what the mapper is doing. */
export function writeSource(text: string, source: TriggerSource, current: TriggerScaleSettings): string {
  let next = writeVirtualSetting(text, 'GYRO_TRIGGER_SCALE', source)
  if (source !== 'OFF' && readVirtualSetting(next, 'GYRO_TRIGGER_STOPS') === undefined) next = writeStops(next, current.stops)
  // Stops are felt as well as seen: first use starts with a moderate pulse.
  if (source !== 'OFF' && readVirtualSetting(next, 'GYRO_TRIGGER_HAPTIC_INTENSITY') === undefined) next = writeVirtualSetting(next, 'GYRO_TRIGGER_HAPTIC_INTENSITY', DEFAULT_HAPTIC_STRENGTH)
  return next
}

/** Every trigger-scale line removed: the configuration as if it had never been set up. */
export const clearTriggerScale = (text: string) => TRIGGER_SCALE_KEYS.reduce((next, key) => writeVirtualSetting(next, key, ''), text)

/** Copy another configuration's trigger-scale lines (a layer adopting Default's). */
export function copyTriggerScale(text: string, from: string): string {
  return TRIGGER_SCALE_KEYS.reduce((next, key) => {
    const value = readVirtualSetting(from, key)
    return value === undefined ? next : writeVirtualSetting(next, key, value.trim())
  }, text)
}

// ---- Editing stops.

/** A new stop at `pull`, its speed taken from the curve there so nothing jumps until it is edited. */
export function addStop(stops: TriggerStop[], pull: number, blend: TriggerBlend): { stops: TriggerStop[]; index: number } | null {
  const at = round2(clamp(pull, 0, 100))
  if (stops.length >= MAX_STOPS) return null
  if (stops.some(stop => Math.abs(stop.pull - at) < MIN_GAP)) return null
  const speed = Math.round(speedAt(stops, at, blend))
  const next = normaliseStops([...stops, { pull: at, speed }])
  return { stops: next, index: next.findIndex(stop => Math.abs(stop.pull - at) < 0.01) }
}

/** Move a stop's pull, kept between its neighbours so the order (and the selection) holds. */
export function movePull(stops: TriggerStop[], index: number, pull: number): TriggerStop[] {
  const lo = index > 0 ? stops[index - 1].pull + MIN_GAP : 0
  const hi = index < stops.length - 1 ? stops[index + 1].pull - MIN_GAP : 100
  return stops.map((stop, i) => (i === index ? { ...stop, pull: round2(clamp(pull, lo, hi)) } : stop))
}

export const setSpeed = (stops: TriggerStop[], index: number, speed: number) =>
  stops.map((stop, i) => (i === index ? { ...stop, speed: round2(clamp(speed, 0, MAX_SPEED)) } : stop))

export const setSilent = (stops: TriggerStop[], index: number, silent: boolean) =>
  stops.map((stop, i) => (i === index ? (silent ? { ...stop, silent: true } : { pull: stop.pull, speed: stop.speed }) : stop))

export const removeStop = (stops: TriggerStop[], index: number) => stops.filter((_, i) => i !== index)

/** Pull bounds a stop can move within. */
export function pullBounds(stops: TriggerStop[], index: number): [number, number] {
  return [index > 0 ? stops[index - 1].pull + MIN_GAP : 0, index < stops.length - 1 ? stops[index + 1].pull - MIN_GAP : 100]
}

// ---- Starting points.

export type TriggerPreset = { id: string; label: string; caption: string; stops: TriggerStop[]; blend: TriggerBlend }
export const TRIGGER_PRESETS: TriggerPreset[] = [
  { id: 'ease-in', label: 'Slow from the start', caption: 'Half speed from the lightest touch, back to full at the end', stops: [{ pull: 0, speed: 50 }, { pull: 100, speed: 100 }], blend: 'SMOOTH' },
  { id: 'ease-down', label: 'Slower the further', caption: 'Full speed at rest, easing down to 40% at a full pull', stops: [{ pull: 0, speed: 100 }, { pull: 100, speed: 40 }], blend: 'SMOOTH' },
  { id: 'two-stage', label: 'Two stages', caption: '70% past a light pull, 40% past a firm one', stops: [{ pull: 15, speed: 70 }, { pull: 70, speed: 40 }], blend: 'STEP' },
]

export function presetMatches(preset: TriggerPreset, stops: TriggerStop[], blend: TriggerBlend) {
  return preset.blend === blend && formatStops(preset.stops) === formatStops(stops.map(stop => ({ pull: stop.pull, speed: stop.speed })))
}

// ---- Words.

export const fmtPull = (pull: number) => `${Math.round(pull)}%`
export const fmtSpeed = (speed: number) => `${Math.round(speed)}%`

export function describeStops(stops: TriggerStop[], blend: TriggerBlend): string {
  if (!stops.length) return 'No stops: gyro stays at full speed'
  const parts = stops.map(stop => `${fmtSpeed(stop.speed)} at ${fmtPull(stop.pull)}`)
  return `${blend === 'STEP' ? 'Jumps to' : 'Blends through'} ${parts.join(', ')}`
}

export function triggerScaleStatus(settings: TriggerScaleSettings): string {
  if (settings.source === 'OFF') return 'Off'
  const trigger = settings.source === 'LEFT' ? 'LT' : 'RT'
  const count = settings.stops.length
  return `${trigger} · ${count} ${count === 1 ? 'stop' : 'stops'} · ${settings.blend === 'STEP' ? 'Step' : 'Smooth'}${settings.curve === 'STEADY' ? ' · Steady' : ''}${settings.quick.pullMs > 0 || settings.quick.releaseMs > 0 ? ' · Quick' : ''}`
}
