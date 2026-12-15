import { removeKeymapEntry, updateKeymapEntry } from './keymap'
import { isSteadyingOn } from './gyroSteadiness'
import { readVirtualSetting } from './virtualStickSettings'
import {
  GYRO_ACCEL_DEFAULTS,
  GYRO_OUTPUT_DEFAULTS,
  normalizeAccelCurveType,
  normalizeAccelCurveLink,
  TOUCHPAD_ACCEL_DEFAULTS,
  type AccelCurveParams,
  type AccelCurveType,
} from './accelCurve'

// Console v2 Gyro (Gyro.dc.html "How fast?", GyroFineTune Speed): one "turn
// speed" over the two ways the mapper can be told how fast gyro aims.
//
//   Static:  GYRO_SENS x [y] -- one sensitivity at every speed (it sets
//            MIN_GYRO_SENS and MAX_GYRO_SENS together in the mapper).
//   Curve:   MIN_GYRO_SENS / MAX_GYRO_SENS between MIN_ / MAX_GYRO_THRESHOLD,
//            shaped by ACCEL_CURVE.
//
// Turn speed is GYRO_SENS's horizontal value when static, or MIN_GYRO_SENS's
// when a curve is on ("Every speed below is measured from this one"):
// changing it scales the fast speed with it and keeps up/down in proportion.
//
// Unset, the mapper runs MIN_GYRO_SENS 0, MAX_GYRO_SENS 1 with both thresholds
// at 0, which is 1x at every speed, so an empty file reads as a static 1x.

export type Pair = [number, number]

export type GyroSpeedState = {
  mode: 'static' | 'accel'
  /** Turn speed: GYRO_SENS x (static) or MIN_GYRO_SENS x (curve). */
  base: number
  /** Up/down at the turn speed. */
  baseY: number
  min: Pair
  max: Pair
  minThreshold: number
  maxThreshold: number
  curve: AccelCurveType
  /** Up/down differs from left/right anywhere. */
  separateY: boolean
}

const SHAPE_KEYS = ['ACCEL_NATURAL_VHALF', 'ACCEL_POWER_VREF', 'ACCEL_POWER_EXPONENT', 'ACCEL_SIGMOID_MID', 'ACCEL_SIGMOID_WIDTH', 'ACCEL_JUMP_TAU'] as const
const CURVE_KEYS = ['MIN_GYRO_SENS', 'MAX_GYRO_SENS', 'MIN_GYRO_THRESHOLD', 'MAX_GYRO_THRESHOLD', 'ACCEL_CURVE', ...SHAPE_KEYS] as const

export const round4 = (value: number) => Number(value.toFixed(4))

export function readPair(text: string, key: string, prefix = ''): Pair | undefined {
  const raw = readVirtualSetting(text, key, prefix)
  if (raw === undefined) return undefined
  const parts = raw.trim().split(/\s+/).map(Number).filter(Number.isFinite)
  if (!parts.length) return undefined
  return [parts[0], parts[1] ?? parts[0]]
}

export function readNumber(text: string, key: string, fallback: number, prefix = '') {
  const raw = readVirtualSetting(text, key, prefix)
  const value = raw === undefined ? NaN : Number(raw.trim().split(/\s+/)[0])
  return Number.isFinite(value) ? value : fallback
}

/** A pair as the mapper reads it: one number when both axes agree. */
const pairValues = ([x, y]: Pair): number[] => (round4(x) === round4(y) ? [round4(x)] : [round4(x), round4(y)])

export function writePair(text: string, key: string, pair: Pair, prefix = '') {
  return updateKeymapEntry(text, prefix + key, pairValues(pair))
}

export function readGyroSpeed(text: string, prefix = ''): GyroSpeedState {
  const gyroSens = readPair(text, 'GYRO_SENS', prefix)
  const minSens = readPair(text, 'MIN_GYRO_SENS', prefix)
  const maxSens = readPair(text, 'MAX_GYRO_SENS', prefix)
  const curveSet = CURVE_KEYS.some(key => readVirtualSetting(text, key, prefix) !== undefined)
  // GYRO_SENS sets both endpoints. A layer or controller can override either
  // endpoint later without being able to remove the inherited GYRO_SENS line.
  let minAfterStatic = false, maxAfterStatic = false
  if (gyroSens && (minSens || maxSens)) {
    for (const match of text.matchAll(/^\s*([^#=\s]+)\s*=/gm)) {
      const key = match[1].toUpperCase()
      if (key === prefix + 'GYRO_SENS') { minAfterStatic = false; maxAfterStatic = false }
      if (key === prefix + 'MIN_GYRO_SENS') minAfterStatic = true
      if (key === prefix + 'MAX_GYRO_SENS') maxAfterStatic = true
    }
  }
  const mode: 'static' | 'accel' = gyroSens && !minAfterStatic && !maxAfterStatic ? 'static' : curveSet ? 'accel' : 'static'
  const min: Pair = (minAfterStatic ? minSens : gyroSens ?? minSens) ?? [GYRO_OUTPUT_DEFAULTS.minSens, GYRO_OUTPUT_DEFAULTS.minSens]
  const max: Pair = (maxAfterStatic ? maxSens : gyroSens ?? maxSens) ?? [GYRO_OUTPUT_DEFAULTS.maxSens, GYRO_OUTPUT_DEFAULTS.maxSens]
  const staticPair: Pair = gyroSens ?? maxSens ?? [1, 1]
  const base = mode === 'static' ? staticPair[0] : min[0]
  const baseY = mode === 'static' ? staticPair[1] : min[1]
  const separateY = mode === 'static' ? round4(staticPair[0]) !== round4(staticPair[1]) : round4(min[0]) !== round4(min[1]) || round4(max[0]) !== round4(max[1])
  return {
    mode, base, baseY, min, max, separateY,
    minThreshold: readNumber(text, 'MIN_GYRO_THRESHOLD', GYRO_OUTPUT_DEFAULTS.minThreshold, prefix),
    maxThreshold: readNumber(text, 'MAX_GYRO_THRESHOLD', GYRO_OUTPUT_DEFAULTS.maxThreshold, prefix),
    curve: normalizeAccelCurveType(readVirtualSetting(text, 'ACCEL_CURVE', prefix)),
  }
}

export function sensitivityCaption(speed: GyroSpeedState) {
  const example = 'At 2×, a 10° controller turn moves a calibrated camera 20°.'
  return speed.mode === 'static'
    ? `${example} Steadying can reduce this within your chosen speed range.`
    : speed.base > 0 ? `${example} This sets slow-turn sensitivity and scales fast-turn sensitivity with it.`
    : `${example} Raise this from zero to set slow-turn sensitivity.`
}

export function upperTurnSpeedLabel(curve: string, borrowed: boolean) {
  if (borrowed) return 'End of borrowed speed range'
  if (curve === 'QUADRATIC' || curve === 'JUMP') return 'Speed above acceleration start'
  if (curve === 'LINEAR') return 'Fast-turn sensitivity reached at'
  return 'Upper speed for curve sharing'
}

/** The curve the mapper evaluates for left/right (or up/down), with its shape. */
export function gyroCurveParams(text: string, prefix = '', axis: 'x' | 'y' = 'x'): AccelCurveParams {
  const speed = readGyroSpeed(text, prefix)
  const i = axis === 'x' ? 0 : 1
  const shape = {
    naturalVHalf: readNumber(text, 'ACCEL_NATURAL_VHALF', GYRO_ACCEL_DEFAULTS.naturalVHalf, prefix),
    powerVRef: readNumber(text, 'ACCEL_POWER_VREF', GYRO_ACCEL_DEFAULTS.powerVRef, prefix),
    powerExponent: readNumber(text, 'ACCEL_POWER_EXPONENT', GYRO_ACCEL_DEFAULTS.powerExponent, prefix),
    sigmoidMid: readNumber(text, 'ACCEL_SIGMOID_MID', GYRO_ACCEL_DEFAULTS.sigmoidMid, prefix),
    sigmoidWidth: readNumber(text, 'ACCEL_SIGMOID_WIDTH', GYRO_ACCEL_DEFAULTS.sigmoidWidth, prefix),
    jumpTau: readNumber(text, 'ACCEL_JUMP_TAU', GYRO_ACCEL_DEFAULTS.jumpTau, prefix),
  }
  if (speed.mode === 'static') {
    const value = i === 0 ? speed.base : speed.baseY
    return { curveType: 'LINEAR', minSens: value, maxSens: value, minThreshold: 0, maxThreshold: 0, ...shape }
  }
  return { curveType: speed.curve, minSens: speed.min[i], maxSens: speed.max[i], minThreshold: speed.minThreshold, maxThreshold: speed.maxThreshold, ...shape }
}

/** Keep percentages separate from fixed RWS so switching back restores the original values. */
export function readStartingSensitivity(text: string) {
  const relative = readVirtualSetting(text, 'GYRO_STEADYING_RELATIVE')?.toUpperCase() === 'ON'
  const key = relative ? 'GYRO_STEADYING_PERCENT' : 'GYRO_STEADYING_FLOOR'
  const values: Pair = readPair(text, key) ?? (relative ? [40, 40] : [0, 0])
  return { relative, key, values }
}

/** Effective sensitivity, including shared curve shape and jitter recovery.
 * Keep both gyro charts on the same model as the mapper. `rootText` supplies
 * configuration-wide shape sharing while held settings stay in `text`. */
export function effectiveGyroCurveParams(text: string, rootText = text, axis: 'x' | 'y' = 'x'): AccelCurveParams {
  let params = gyroCurveParams(text, '', axis)
  const speed = readGyroSpeed(text)
  if (speed.mode !== 'static' && normalizeAccelCurveLink(readVirtualSetting(rootText, 'ACCEL_CURVE_LINK')) === 'GYRO_USES_TOUCHPAD') {
    const n = (key: string, fallback: number) => readNumber(rootText, key, fallback)
    params = {
      ...params,
      curveType: normalizeAccelCurveType(readVirtualSetting(rootText, 'TOUCHPAD_ACCEL_CURVE')),
      minThreshold: n('TOUCHPAD_ACCEL_MIN_SPEED', TOUCHPAD_ACCEL_DEFAULTS.minThreshold),
      maxThreshold: n('TOUCHPAD_ACCEL_MAX_SPEED', TOUCHPAD_ACCEL_DEFAULTS.maxThreshold),
      naturalVHalf: n('TOUCHPAD_ACCEL_NATURAL_VHALF', TOUCHPAD_ACCEL_DEFAULTS.naturalVHalf),
      powerVRef: n('TOUCHPAD_ACCEL_POWER_VREF', TOUCHPAD_ACCEL_DEFAULTS.powerVRef),
      powerExponent: n('TOUCHPAD_ACCEL_POWER_EXPONENT', TOUCHPAD_ACCEL_DEFAULTS.powerExponent),
      sigmoidMid: n('TOUCHPAD_ACCEL_SIGMOID_MID', TOUCHPAD_ACCEL_DEFAULTS.sigmoidMid),
      sigmoidWidth: n('TOUCHPAD_ACCEL_SIGMOID_WIDTH', TOUCHPAD_ACCEL_DEFAULTS.sigmoidWidth),
      jumpTau: n('TOUCHPAD_ACCEL_JUMP_TAU', TOUCHPAD_ACCEL_DEFAULTS.jumpTau),
      ownRange: { min: speed.minThreshold, max: speed.maxThreshold },
    }
  }
  const steadyingOn = isSteadyingOn(text)
  const { relative, values } = readStartingSensitivity(text)
  const shape = readVirtualSetting(text, 'GYRO_STEADYING_CURVE')?.toUpperCase()
  const curve = shape === 'LINEAR' || shape === 'NATURAL' ? shape : 'SMOOTH'
  const start = values[axis === 'x' ? 0 : 1]
  return { ...params, steadying: {
    cutoff: readNumber(text, 'GYRO_CUTOFF_SPEED', 0),
    recovery: steadyingOn ? readNumber(text, 'GYRO_CUTOFF_RECOVERY', 0) : 0,
    curve,
    floor: relative ? Math.max(0, params.minSens) * Math.min(100, Math.max(0, start)) / 100 : start,
    enabled: steadyingOn && (relative || curve !== 'SMOOTH' || values.some(value => value > 0)),
  } }
}

/** Turn speed: scales whatever is in force, keeping up/down and the fast speed in proportion. */
export function writeTurnSpeed(text: string, value: number, prefix = '', readText = text) {
  if (!Number.isFinite(value) || value < 0) return text
  const state = readGyroSpeed(readText, prefix)
  if (state.mode === 'static') {
    const ratio = state.base > 0 ? state.baseY / state.base : 1
    return writePair(text, 'GYRO_SENS', [value, value * ratio], prefix)
  }
  if (state.min[0] > 0) {
    const factor = value / state.min[0]
    let next = writePair(text, 'MIN_GYRO_SENS', [value, state.min[1] * factor], prefix)
    next = writePair(next, 'MAX_GYRO_SENS', [state.max[0] * factor, state.max[1] * factor], prefix)
    return next
  }
  return writePair(text, 'MIN_GYRO_SENS', [value, value], prefix)
}

/** Scale one axis and its fast endpoint while editing separate sensitivities. */
export function writeAxisTurnSpeed(text: string, value: number, axis: 0 | 1, readText: string) {
  const state = readGyroSpeed(readText)
  const low: Pair = state.mode === 'static' ? [state.base, state.baseY] : [...state.min]
  const before = low[axis]
  low[axis] = value
  if (state.mode === 'static') return writePair(text, 'GYRO_SENS', low)
  const next = writePair(text, 'MIN_GYRO_SENS', low)
  if (before <= 0) return next
  const high: Pair = [...state.max]
  high[axis] *= value / before
  return writePair(next, 'MAX_GYRO_SENS', high)
}

/** Link the active sensitivity endpoints to their horizontal values. */
export function joinVerticalSpeeds(text: string, prefix = '', readText = text) {
  const state = readGyroSpeed(readText, prefix)
  if (state.mode === 'static') return writePair(text, 'GYRO_SENS', [state.base, state.base], prefix)
  let next = writePair(text, 'MIN_GYRO_SENS', [state.min[0], state.min[0]], prefix)
  next = writePair(next, 'MAX_GYRO_SENS', [state.max[0], state.max[0]], prefix)
  return next
}

// ---- Speed up fast turns (GyroFineTune): Off / Gentle / Strong / Custom.
// Values chosen from today's defaults (IMPLEMENTATION.md D7) and documented in
// design/console-v2/notes/GYRO.md. Both are LINEAR (no ACCEL_CURVE line), from
// the turn speed at MIN_GYRO_THRESHOLD to turn speed x factor at MAX_GYRO_THRESHOLD.
export type SpeedUpPreset = 'off' | 'gentle' | 'strong'
export const SPEED_UP_PRESETS: Record<Exclude<SpeedUpPreset, 'off'>, { factor: number; minThreshold: number; maxThreshold: number }> = {
  gentle: { factor: 1.5, minThreshold: 5, maxThreshold: 75 },
  strong: { factor: 2.5, minThreshold: 5, maxThreshold: 50 },
}

export function detectSpeedUp(text: string, prefix = ''): SpeedUpPreset | 'custom' {
  const state = readGyroSpeed(text, prefix)
  if (state.mode === 'static') return 'off'
  if (state.curve !== 'LINEAR' || state.min[0] <= 0) return 'custom'
  const ratio = state.max[0] / state.min[0]
  const ratioY = state.min[1] > 0 ? state.max[1] / state.min[1] : ratio
  for (const [name, preset] of Object.entries(SPEED_UP_PRESETS) as [Exclude<SpeedUpPreset, 'off'>, typeof SPEED_UP_PRESETS.gentle][]) {
    if (Math.abs(ratio - preset.factor) < 0.011 && Math.abs(ratioY - preset.factor) < 0.011
      && state.minThreshold === preset.minThreshold && state.maxThreshold === preset.maxThreshold) return name
  }
  return 'custom'
}

const removeAll = (text: string, keys: readonly string[], prefix: string) => keys.reduce((next, key) => removeKeymapEntry(next, prefix + key), text)

// This comment travels with the profile. While Custom is selected the ordinary
// mapper assignments are the source of truth. Park just those assignments when
// leaving Custom, so other settings can still be edited while trying a preset.
export const customCurveKey = (held: string | null) => `# @gyro-curve ${held ?? 'DEFAULT'}`
const speedKeys = ['GYRO_SENS', ...CURVE_KEYS]
const isSpeedLine = (line: unknown): line is string =>
  typeof line === 'string' && !/[\r\n]/.test(line) && speedKeys.includes(line.match(/^\s*(\w+)\s*=/)?.[1].toUpperCase() ?? '')

function restoreCustomCurve(text: string, saved: string | undefined) {
  if (!saved) return text
  try {
    const lines: unknown = JSON.parse(saved)
    if (Array.isArray(lines) && lines.every(isSpeedLine)) {
      return [...text.split(/\r?\n/).filter(line => !isSpeedLine(line)), ...lines].join('\n')
    }
  } catch { /* A malformed backup leaves the current curve available to edit. */ }
  return text
}

export function selectedSpeedUp(text: string, held: string | null) {
  return readVirtualSetting(text, customCurveKey(held)) === 'active' ? 'custom' : detectSpeedUp(text)
}

export function selectSpeedUp(text: string, choice: SpeedUpPreset | 'custom', effective: string, held: string | null) {
  const key = customCurveKey(held)
  const current = selectedSpeedUp(effective, held)
  if (choice === current) return text
  if (choice === 'custom') {
    const next = restoreCustomCurve(text, readVirtualSetting(effective, key))
    return updateKeymapEntry(next, key, ['active'])
  }
  let next = text
  if (current === 'custom') {
    const lines = text.split(/\r?\n/).filter(isSpeedLine)
    next = updateKeymapEntry(next, key, [JSON.stringify(lines).replace(/#/g, '\\u0023')])
  }
  next = applySpeedUp(next, choice, '', effective)
  // An inherited nonlinear shape would otherwise come back as soon as its
  // override is removed. Both built-in acceleration curves are linear.
  if (choice !== 'off' && readVirtualSetting(effective, 'ACCEL_CURVE') !== undefined) {
    next = updateKeymapEntry(next, 'ACCEL_CURVE', ['LINEAR'])
  }
  return next
}

/** Off goes back to one speed (GYRO_SENS) at the turn speed; Gentle / Strong write a linear curve from it. */
export function applySpeedUp(text: string, preset: SpeedUpPreset, prefix = '', readText = text) {
  const state = readGyroSpeed(readText, prefix)
  const base: Pair = [state.base, state.baseY]
  if (preset === 'off') {
    const next = removeAll(text, CURVE_KEYS, prefix)
    return writePair(next, 'GYRO_SENS', base, prefix)
  }
  const spec = SPEED_UP_PRESETS[preset]
  let next = removeKeymapEntry(text, prefix + 'GYRO_SENS')
  next = removeAll(next, ['ACCEL_CURVE', ...SHAPE_KEYS], prefix)
  next = writePair(next, 'MIN_GYRO_SENS', base, prefix)
  next = writePair(next, 'MAX_GYRO_SENS', [base[0] * spec.factor, base[1] * spec.factor], prefix)
  next = updateKeymapEntry(next, prefix + 'MIN_GYRO_THRESHOLD', [spec.minThreshold])
  next = updateKeymapEntry(next, prefix + 'MAX_GYRO_THRESHOLD', [spec.maxThreshold])
  return next
}

/** The curve Gentle or Strong would draw from the turn speed (the Speed visual's comparison lines). */
export function speedUpPreviewParams(base: number, preset: Exclude<SpeedUpPreset, 'off'>): AccelCurveParams {
  const spec = SPEED_UP_PRESETS[preset]
  return { curveType: 'LINEAR', minSens: base, maxSens: base * spec.factor, minThreshold: spec.minThreshold, maxThreshold: spec.maxThreshold, ...GYRO_ACCEL_DEFAULTS }
}

/** Static ↔ curve, keeping what is in force (the curve picker's "Off" card). */
export function setCurveType(text: string, type: AccelCurveType | 'OFF', prefix = '', readText = text) {
  const state = readGyroSpeed(readText, prefix)
  if (type === 'OFF') return applySpeedUp(text, 'off', prefix, readText)
  let next = text
  if (state.mode === 'static') {
    // A static speed becomes the slow speed of a Gentle-shaped curve, so the
    // shape is visible at once rather than a flat line.
    next = applySpeedUp(next, 'gentle', prefix, readText)
  }
  next = type === 'LINEAR' ? removeKeymapEntry(next, prefix + 'ACCEL_CURVE') : updateKeymapEntry(next, prefix + 'ACCEL_CURVE', [type])
  return next
}

export const CURVE_WORDS: Record<AccelCurveType | 'OFF', string> = {
  OFF: 'Constant sensitivity before steadying',
  LINEAR: 'Rises evenly from the slow point to the fast point',
  NATURAL: 'Rises quickly, then levels off',
  POWER: 'Eases in along a power law',
  QUADRATIC: 'Flat at first, then bends upwards',
  SIGMOID: 'Eases in, then out, around a midpoint',
  JUMP: 'Holds low, then climbs sharply',
}
