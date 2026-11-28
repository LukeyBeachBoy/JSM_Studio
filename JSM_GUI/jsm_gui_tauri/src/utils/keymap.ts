import { bindingSpecialKeys } from '../constants/configKeys'
import { BINDING_ALIASES, bindingTargetAlias, bindingTargetMatches } from './bindingAliases'

export interface SensitivityValues {
  inGameSens?: number
  realWorldCalibration?: number
  accelCurve?: string
  naturalVHalf?: number
  powerVRef?: number
  powerExponent?: number
  sigmoidMid?: number
  sigmoidWidth?: number
  jumpTau?: number
  minSensX?: number
  minSensY?: number
  maxSensX?: number
  maxSensY?: number
  minThreshold?: number
  maxThreshold?: number
  gyroSensX?: number
  gyroSensY?: number
  rollContribution?: number
  steadying?: string
  cutoffSpeed?: number
  steadyingFloorX?: number
  steadyingFloorY?: number
  cutoffRecovery?: number
  smoothTime?: number
  smoothThreshold?: number
  smoothingDecay?: string
  oneEuroFilter?: boolean
  oneEuroMinCutoff?: number
  oneEuroSpeedCoeff?: number
  angleSnap?: number
  angleSnapEase?: string
  decelBrakeStrength?: number
  decelBrakeThreshold?: number
  gyroClickDampen?: number
  gyroSpace?: string
  gyroAxisX?: string
  gyroAxisY?: string
  gyroOutput?: string
  tickTime?: number
}

const escapeKey = (key: string) => key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const LINE_REGEX = (key: string) => {
  const alias = bindingTargetAlias(key)
  const names = alias ? `(?:${escapeKey(key)}|${escapeKey(alias)})` : escapeKey(key)
  return new RegExp(`^\\s*${names}\\s*=\\s*(.+)$`, 'gim')
}

// JSM applies assignments top to bottom and the last one wins, so a key set
// more than once must read as its LAST value, not its first. A GUI-written
// profile only ever holds one line per key, but a hand-edited file can repeat
// one, and a profile that imports a template repeats every key it overrides --
// reading the first match there would show the template's value and hide the
// override. The regex is global, so it is exec'd to exhaustion rather than
// matched: `(.+)` cannot match empty, so the cursor always advances.
const matchKeyLine = (text: string, key: string) => {
  const pattern = LINE_REGEX(key)
  let last: RegExpExecArray | null = null
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) last = match
  return last
}

function parseNumbers(value?: string, limit = Infinity) {
  if (!value) return []
  return value
    .trim()
    .split(/\s+/)
    .slice(0, limit)
    .map(token => parseFloat(token))
    .filter(num => Number.isFinite(num))
}

// Splitting the configuration into lines is pure, but the readers below run
// once per input per render, and renders follow controller telemetry -- so the
// same few kilobytes were being split hundreds of times a second. Cache it for
// the last few configurations, and hand out a frozen array: only the readers
// use this. The writers below keep their own split, because they edit it.
const LINE_CACHE = new Map<string, readonly string[]>()
const LINE_CACHE_LIMIT = 8
function configLines(text: string): readonly string[] {
  const hit = LINE_CACHE.get(text)
  if (hit) return hit
  const lines = Object.freeze(text.split(/\r?\n/))
  LINE_CACHE.set(text, lines)
  if (LINE_CACHE.size > LINE_CACHE_LIMIT) LINE_CACHE.delete(LINE_CACHE.keys().next().value!)
  return lines
}

export function parseSensitivityValues(text: string, options?: { prefix?: string }): SensitivityValues {
  const keyWithPrefix = (key: string) => {
    if (!options?.prefix) return key
    return `${options.prefix}${key}`
  }
  const get = (key: string, limit = Infinity) => {
    const match = matchKeyLine(text, keyWithPrefix(key))
    return parseNumbers(match?.[1], limit)
  }
  const single = (key: string) => get(key, 1)[0]
  const raw = (key: string) => {
    const match = matchKeyLine(text, keyWithPrefix(key))
    return match?.[1]?.trim()
  }
  const accelCurveRaw = raw('ACCEL_CURVE')
  const accelCurve = accelCurveRaw ? accelCurveRaw.trim().toUpperCase() : undefined
  const naturalVHalf = single('ACCEL_NATURAL_VHALF')
  const powerVRef = single('ACCEL_POWER_VREF')
  const powerExponent = single('ACCEL_POWER_EXPONENT')
  const sigmoidMid = single('ACCEL_SIGMOID_MID')
  const sigmoidWidth = single('ACCEL_SIGMOID_WIDTH')
  const jumpTau = single('ACCEL_JUMP_TAU')
  const minSens = get('MIN_GYRO_SENS', 2)
  const maxSens = get('MAX_GYRO_SENS', 2)
  const staticSens = get('GYRO_SENS', 2)
  const rollContribution = single('ROLL_CONTRIBUTION')
  const angleSnap = single('GYRO_ANGLE_SNAP')
  const angleSnapEaseRaw = raw('GYRO_ANGLE_SNAP_EASE')
  const smoothingDecayRaw = raw('GYRO_SMOOTHING_DECAY')
  const oneEuroFilter = /^\s*ONE_EURO_FILTER\b/im.test(text)
  const decelBrakeStrength = single('DECEL_BRAKE_STRENGTH')
  const decelBrakeThreshold = single('DECEL_BRAKE_THRESHOLD')
  const gyroClickDampen = single('GYRO_CLICK_DAMPEN')

  const result: SensitivityValues = {
    inGameSens: single('IN_GAME_SENS'),
    realWorldCalibration: single('REAL_WORLD_CALIBRATION'),
    minSensX: minSens[0],
    minSensY: minSens[1],
    maxSensX: maxSens[0],
    maxSensY: maxSens[1],
    minThreshold: single('MIN_GYRO_THRESHOLD'),
    maxThreshold: single('MAX_GYRO_THRESHOLD'),
    gyroSensX: staticSens[0],
    gyroSensY: staticSens[1],
    rollContribution,
    steadying: raw('GYRO_STEADYING')?.toUpperCase(),
    cutoffSpeed: single('GYRO_CUTOFF_SPEED'),
    cutoffRecovery: single('GYRO_CUTOFF_RECOVERY'),
    steadyingFloorX: get('GYRO_STEADYING_FLOOR', 2)[0],
    steadyingFloorY: get('GYRO_STEADYING_FLOOR', 2)[1] ?? get('GYRO_STEADYING_FLOOR', 2)[0],
    smoothTime: single('GYRO_SMOOTH_TIME'),
    smoothThreshold: single('GYRO_SMOOTH_THRESHOLD'),
    smoothingDecay: smoothingDecayRaw ? smoothingDecayRaw.toUpperCase() : undefined,
    oneEuroFilter: oneEuroFilter || undefined,
    oneEuroMinCutoff: single('ONE_EURO_MIN_CUTOFF'),
    oneEuroSpeedCoeff: single('ONE_EURO_SPEED_COEFF'),
    angleSnap,
    angleSnapEase: angleSnapEaseRaw ? angleSnapEaseRaw.toUpperCase() : undefined,
    decelBrakeStrength,
    decelBrakeThreshold,
    gyroClickDampen,
    gyroSpace: raw('GYRO_SPACE'),
    gyroAxisX: raw('GYRO_AXIS_X'),
    gyroAxisY: raw('GYRO_AXIS_Y'),
    gyroOutput: raw('GYRO_OUTPUT'),
    tickTime: single('TICK_TIME'),
    accelCurve,
    naturalVHalf,
    powerVRef,
    powerExponent,
    sigmoidMid,
    sigmoidWidth,
    jumpTau,
  }

  if (result.gyroSensX !== undefined) {
    result.minSensX = result.minSensX ?? result.gyroSensX
    result.maxSensX = result.maxSensX ?? result.gyroSensX
    if (result.minThreshold === undefined) {
      result.minThreshold = 0
    }
    if (result.maxThreshold === undefined) {
      result.maxThreshold = 50
    }
  }
  if (result.gyroSensY !== undefined) {
    result.minSensY = result.minSensY ?? result.gyroSensY
    result.maxSensY = result.maxSensY ?? result.gyroSensY
  }
  return result
}

function formatNumber(value: number | undefined, fractionDigits = 4) {
  if (!Number.isFinite(value)) return ''
  const fixed = value!.toFixed(fractionDigits)
  return fixed.replace(/\.?0+$/, '')
}

export function updateKeymapEntry(text: string, key: string, values: Array<number | string>) {
  const formatted = values
    .filter(v => v !== undefined && v !== null && `${v}`.length > 0)
    .map(v => (typeof v === 'number' ? formatNumber(v) : `${v}`.trim()))
    .join(' ')

  const nextLine = `${key} = ${formatted}`
  const lines = text.split(/\r?\n/)
  // The LAST assignment, to match how matchKeyLine reads: with a key set twice
  // in a hand-edited file, replacing the first left the last one winning and
  // the edit reading back as if it had done nothing. The pattern tolerates
  // `KEY=value` too, which the old `startsWith('KEY =')` missed and so appended
  // a duplicate to.
  const pattern = new RegExp(`^\\s*${escapeKey(key)}\\s*=`, 'i')
  const alias = bindingTargetAlias(key)
  const aliasPattern = alias ? new RegExp(`^\\s*${escapeKey(alias)}\\s*=`, 'i') : null
  let index = -1
  for (let at = lines.length - 1; at >= 0; at -= 1) {
    // A later shared alias also assigns this target. Append the individual
    // override after it rather than editing a line it would overwrite.
    if (aliasPattern?.test(lines[at])) break
    if (pattern.test(lines[at])) { index = at; break }
  }
  if (index >= 0) {
    lines[index] = nextLine
  } else {
    lines.push(nextLine)
  }
  return lines.join('\n')
}

export function removeKeymapEntry(text: string, key: string) {
  const pattern = new RegExp(`^\\s*${escapeKey(key)}\\s*=`, 'i')
  // Every assignment, not the first: clearing a setting that a hand-edited
  // file repeats left the later line in force, so the value came straight back.
  return text.split(/\r?\n/).filter(line => !pattern.test(line)).join('\n')
}

function stripInlineComment(value?: string) {
  if (!value) return ''
  let quoted = false
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]
    if (char === '"') {
      quoted = !quoted
      continue
    }
    if (char === '#' && !quoted) {
      return value.slice(0, index).trim()
    }
  }
  return value.trim()
}

export function getKeymapValue(text: string, key: string) {
  const match = matchKeyLine(text, key)
  const value = stripInlineComment(match?.[1])
  return value || undefined
}

export type BindingSlot = 'tap' | 'hold' | 'double' | 'chord' | 'simultaneous' | 'diagonal'
export type BindingWriteMode = 'slot' | 'line'

export type BindingActionModifier = '' | '^' | '!' | '-'
export type BindingEventModifier = '' | '\\' | '/' | "'" | '_' | '+'
export type BindingTokenKind = 'input' | 'mouse' | 'wheel' | 'special' | 'console_command' | 'raw_literal'

export type BindingToken = {
  kind: BindingTokenKind
  value: string
  raw: string
  actionModifier: BindingActionModifier
  eventModifier: BindingEventModifier
  turboIntervalMs?: number | null
}

export type BindingExpression = {
  raw: string
  tokens: BindingToken[]
}

export type ButtonBindingSet = {
  tap?: string
  hold?: string
  double?: string
}

export type ButtonBindingRow = {
  id: string
  slot: BindingSlot
  label: string
  binding: string | null
  expression: BindingExpression | null
  editorMode: 'simple' | 'advanced'
  writeMode: BindingWriteMode
  supportsAdvancedEditor: boolean
  canSwitchToSimple: boolean
  isManual: boolean
  modifierCommand?: string
  manualTriggerKind?: string
  manualOutputKind?: string
  manualOutputBehavior?: string
  manualOutputValue?: string
}

export type ManualRowInfo = {
  id: string
  modifierCommand?: string
  manualTriggerKind?: string
  manualOutputKind?: string
  manualOutputBehavior?: string
  manualOutputValue?: string
}

export type ManualRowState = Partial<Record<BindingSlot, ManualRowInfo[]>>

export type StickModeShiftAssignment = {
  target: 'LEFT' | 'RIGHT'
  mode: string
}

const SLOT_LABELS: Record<BindingSlot, string> = {
  tap: 'Tap',
  hold: 'Hold (press & hold)',
  double: 'Double Press',
  chord: 'Chorded Press',
  simultaneous: 'Simultaneous Press',
  diagonal: 'Diagonal Press',
}

const FACE_BUTTONS = ['N', 'E', 'S', 'W'] as const
const ACTION_MODIFIERS: BindingActionModifier[] = ['', '^', '!', '-']
const EVENT_MODIFIERS: BindingEventModifier[] = ['', '\\', '/', "'", '_', '+']
const ACTION_MODIFIER_SET = new Set(ACTION_MODIFIERS.filter(Boolean))
const EVENT_MODIFIER_SET = new Set(EVENT_MODIFIERS.filter(Boolean))
const MOUSE_BINDINGS = new Set(['LMOUSE', 'MMOUSE', 'RMOUSE', 'BMOUSE', 'FMOUSE'])
const WHEEL_BINDINGS = new Set(['SCROLLUP', 'SCROLLDOWN'])
const SPECIAL_BINDINGS = new Set([...bindingSpecialKeys, 'CALIBRATE', 'NONE', 'DEFAULT'].map(value => value.toUpperCase()))

const defaultTokenValueForKind = (kind: BindingTokenKind) => {
  switch (kind) {
    case 'mouse':
      return 'LMOUSE'
    case 'wheel':
      return 'SCROLLDOWN'
    case 'special':
      return 'NONE'
    case 'console_command':
      return 'GyroConfigs/example.txt'
    case 'raw_literal':
      return 'TOKEN'
    case 'input':
    default:
      return 'SPACE'
  }
}

const classifyBindingTokenKind = (value: string): BindingTokenKind => {
  const normalized = value.trim().toUpperCase()
  if (!normalized) return 'raw_literal'
  if (MOUSE_BINDINGS.has(normalized)) return 'mouse'
  if (WHEEL_BINDINGS.has(normalized)) return 'wheel'
  if (SPECIAL_BINDINGS.has(normalized)) return 'special'
  // The punctuation JoyShockMapper accepts as a key name -- see nameToKey's
  // own list: ; ' , . / \ [ ] + - `, plus = and " which it also maps.
  if (/^[A-Z0-9_[\]`=;'",./\\+-]+$/i.test(normalized)) return 'input'
  return 'raw_literal'
}

const tokenizeBindingExpression = (value?: string) => {
  const source = stripInlineComment(value)
  if (!source) return []
  const tokens: string[] = []
  let current = ''
  let quoted = false

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    if (char === '"') {
      quoted = !quoted
      current += char
      continue
    }
    if (/\s/.test(char) && !quoted) {
      if (current.trim()) {
        tokens.push(current.trim())
      }
      current = ''
      continue
    }
    current += char
  }

  if (current.trim()) {
    tokens.push(current.trim())
  }

  return tokens
}

/**
 * Whether text is something JoyShockMapper's pattern accepts as a key.
 *
 * Its key group is `(".*?")|\w*[0-9A-Z]|\W` -- a quoted command, a word
 * ending in an alphanumeric, or a single non-word character. `_` matches
 * none of them on its own, which is why `-_` is a hyphen held rather than a
 * release-modified underscore.
 */
const isKeyGroup = (text: string) =>
  (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) ||
  /^\w*[0-9A-Z]$/i.test(text) ||
  /^\W$/.test(text)

/**
 * Split a token into modifiers and key the way the backend does.
 *
 * Every modifier character is also a key you can send, so which is which
 * cannot be decided by position alone. JoyShockMapper's pattern makes both
 * modifier groups optional and lets the engine backtrack: it prefers to read
 * a leading character as an action modifier and a trailing one as an event
 * modifier, but only where what is left between them is a key it accepts.
 * Stripping them unconditionally read `-` as a release with nothing attached
 * and `-_` as a release on an underscore; this reads both as the hyphen.
 */
const splitBindingToken = (text: string) => {
  for (const action of [1, 0]) {
    for (const event of [1, 0]) {
      if (action && !ACTION_MODIFIER_SET.has(text[0] as BindingActionModifier)) continue
      const keyEnd = text.length - event
      if (event && !EVENT_MODIFIER_SET.has(text[keyEnd] as BindingEventModifier)) continue
      const key = text.slice(action, keyEnd)
      if (!isKeyGroup(key)) continue
      return {
        actionModifier: (action ? text[0] : '') as BindingActionModifier,
        eventModifier: (event ? text[keyEnd] : '') as BindingEventModifier,
        key,
      }
    }
  }
  // Not something the backend would accept either; keep it whole so the raw
  // editor can still show it rather than inventing modifiers for it.
  return { actionModifier: '' as BindingActionModifier, eventModifier: '' as BindingEventModifier, key: text }
}

const parseBindingToken = (rawToken: string): BindingToken => {
  const interval = /\+\{(\d+(?:\.\d+)?)\}$/.exec(rawToken.trim())
  const turboIntervalMs = interval && Number(interval[1]) > 0 ? Number(interval[1]) : undefined
  const text = turboIntervalMs !== undefined ? rawToken.trim().slice(0, -interval![1].length - 2) : rawToken.trim()
  const { actionModifier, eventModifier, key } = splitBindingToken(text)
  const remaining = key

  const trimmedValue = remaining.trim()
  if (trimmedValue.startsWith('"') && trimmedValue.endsWith('"') && trimmedValue.length >= 2) {
    const value = trimmedValue.slice(1, -1)
    return {
      kind: 'console_command',
      value,
      raw: rawToken.trim(),
      actionModifier,
      eventModifier,
      turboIntervalMs,
    }
  }

  const value = trimmedValue
  return {
    kind: classifyBindingTokenKind(value),
    value,
    raw: rawToken.trim(),
    actionModifier,
    eventModifier,
    turboIntervalMs,
  }
}

export function parseBindingExpression(value?: string | null): BindingExpression | null {
  const raw = stripInlineComment(value ?? undefined)
  if (!raw) return null
  const tokens = tokenizeBindingExpression(raw).map(parseBindingToken)
  return {
    raw,
    tokens,
  }
}

const sanitizeConsoleCommandValue = (value: string) => value.trim().replace(/^"+|"+$/g, '')

export function serializeBindingToken(token: BindingToken) {
  const baseValue =
    token.kind === 'console_command'
      ? `"${sanitizeConsoleCommandValue(token.value)}"`
      : token.value.trim()
  const interval = token.eventModifier === '+' && token.turboIntervalMs != null ? `{${token.turboIntervalMs}}` : ''
  return `${token.actionModifier}${baseValue}${token.eventModifier}${interval}`.trim()
}

/**
 * The event modifier JoyShockMapper infers for a token that carries none.
 *
 * Its own rule: the first of several tokens is a tap, the second a hold, and
 * a token on its own fires on press. Mirrored by defaultFallbackTrigger in
 * bindingCommands, which is how this editor reads a line back.
 */
const impliedEventModifier = (index: number, count: number): BindingEventModifier =>
  count === 2 ? (index === 0 ? "'" : '_') : ''

/** What a token actually does, whether it says so or leans on the position. */
const effectiveEventModifier = (token: BindingToken, index: number, count: number) =>
  token.eventModifier || impliedEventModifier(index, count)

/** Whether `text` at least still sends the same outputs, whatever it triggers on. */
const preservesValues = (tokens: BindingToken[], text: string) => {
  const parsed = tokenizeBindingExpression(text).map(parseBindingToken)
  if (parsed.length !== tokens.length) return false
  return tokens.every((token, index) =>
    parsed[index].value === token.value.trim() && parsed[index].actionModifier === token.actionModifier
  )
}

/** Whether writing `text` would be read back as the tokens it was written from. */
const survivesReparse = (tokens: BindingToken[], text: string) => {
  const parsed = tokenizeBindingExpression(text).map(parseBindingToken)
  if (parsed.length !== tokens.length) return false
  return tokens.every((token, index) =>
    parsed[index].value === token.value.trim() &&
    parsed[index].actionModifier === token.actionModifier &&
    (parsed[index].turboIntervalMs ?? null) === (token.turboIntervalMs ?? null) &&
    effectiveEventModifier(parsed[index], index, parsed.length) ===
      effectiveEventModifier(token, index, tokens.length)
  )
}

/**
 * Write an expression, refusing to write one that means something else.
 *
 * The modifier characters are also keys, so a modifier stuck to one of them
 * can be read as a different binding entirely: `-` tapped serializes to `-'`,
 * which the grammar reads as a release-modified apostrophe -- JoyShockMapper's
 * action-modifier group is greedy and takes the hyphen. The hyphen is simply
 * gone, and nothing reports it.
 *
 * There is no escape syntax to reach for. What there is, is position: a
 * modifier the grammar already implies does not need writing, and dropping it
 * removes the ambiguity. Only expressions that would otherwise be misread are
 * written this way, so every profile that round-trips today still saves
 * byte-for-byte as it did.
 */
export function serializeBindingExpression(expression: BindingExpression) {
  const { tokens } = expression
  const direct = tokens.map(serializeBindingToken).filter(Boolean).join(' ').trim()
  if (survivesReparse(tokens, direct)) return direct

  const implied = tokens
    .map((token, index) =>
      serializeBindingToken(
        token.eventModifier === impliedEventModifier(index, tokens.length)
          ? { ...token, eventModifier: '' }
          : token
      )
    )
    .filter(Boolean)
    .join(' ')
    .trim()
  if (survivesReparse(tokens, implied)) return implied

  // Nothing expressible is left: a lone `-` cannot carry a tap, because any
  // modifier stuck to it gets read as the modifier instead. Drop the modifier
  // rather than the key. The binding then sits visibly on Press, which the
  // reader can see and correct -- where writing it changes which key is sent,
  // and nothing shows that at all. Adding a second command makes it a tap by
  // position anyway, which is how the grammar expects this to be written.
  const plain = tokens
    .map(token => serializeBindingToken({ ...token, eventModifier: '' }))
    .filter(Boolean)
    .join(' ')
    .trim()
  return preservesValues(tokens, plain) ? plain : direct
}

export function createBindingToken(kind: BindingTokenKind = 'input'): BindingToken {
  return {
    kind,
    value: defaultTokenValueForKind(kind),
    raw: '',
    actionModifier: '',
    eventModifier: '',
  }
}

export function createBindingExpression(tokens?: BindingToken[]): BindingExpression {
  const nextTokens = tokens && tokens.length > 0 ? tokens : [createBindingToken()]
  const raw = nextTokens.map(serializeBindingToken).filter(Boolean).join(' ').trim()
  return {
    raw,
    tokens: nextTokens.map(token => ({
      ...token,
      raw: serializeBindingToken(token),
    })),
  }
}

export function updateBindingExpressionToken(
  expression: BindingExpression,
  index: number,
  patch: Partial<BindingToken>
) {
  const tokens = expression.tokens.map((token, tokenIndex) => {
    if (tokenIndex !== index) return token
    const nextKind = patch.kind ?? token.kind
    const nextValue = patch.value ?? token.value
    const updated: BindingToken = {
      kind: nextKind,
      value: nextKind === 'console_command' ? sanitizeConsoleCommandValue(nextValue) : nextValue.trim(),
      raw: token.raw,
      actionModifier: patch.actionModifier ?? token.actionModifier,
      eventModifier: patch.eventModifier ?? token.eventModifier,
      turboIntervalMs: 'turboIntervalMs' in patch ? patch.turboIntervalMs : token.turboIntervalMs,
    }
    if (!updated.value) {
      updated.value = defaultTokenValueForKind(nextKind)
    }
    return updated
  })
  return createBindingExpression(tokens)
}

export function addBindingExpressionToken(expression: BindingExpression, kind: BindingTokenKind = 'input') {
  return createBindingExpression([...expression.tokens, createBindingToken(kind)])
}

/**
 * Every token saying what it does, rather than leaning on its position.
 *
 * JoyShockMapper reads a lone key as a press, and the first of two as a tap
 * and the second as a hold. So a line that gains or loses a key changes what
 * the keys already on it mean, unless they carry their modifier: adding J to
 * `SPACE` as a second press must write `SPACE\ J\`, not `SPACE J` (tap Space,
 * hold J). This pins each token's meaning before the line changes; the
 * serializer drops again any modifier the new position implies anyway.
 */
export function explicitBindingTokens(tokens: BindingToken[]): BindingToken[] {
  return tokens.map((token, index) =>
    token.eventModifier ? token : { ...token, eventModifier: impliedEventModifier(index, tokens.length) || '\\' }
  )
}

/**
 * The reverse, for writing: a modifier the token's new position implies is
 * dropped again, so a line that still means the same is written as it was
 * (`R E` stays `R E`, and a lone hyphen never carries a modifier that would
 * be read as a key). The serializer itself only does this when the explicit
 * form would be misread, to leave profiles that spell it out alone.
 */
export function impliedBindingTokens(tokens: BindingToken[]): BindingToken[] {
  return tokens.map((token, index) =>
    token.eventModifier && token.eventModifier === impliedEventModifier(index, tokens.length) ? { ...token, eventModifier: '' } : token
  )
}

/**
 * The tokens of a base line after adding to it: what was there keeps its
 * meaning, and a token added without a modifier is a press, which the
 * position rule would otherwise turn into a hold.
 */
export function appendBaseLineTokens(existing: BindingToken[], added: BindingToken[]): BindingToken[] {
  const all = [...existing, ...added]
  if (all.length < 2) return all
  return impliedBindingTokens([
    ...explicitBindingTokens(existing),
    ...added.map(token => (token.eventModifier ? token : { ...token, eventModifier: '\\' as BindingEventModifier })),
  ])
}

/** One token of a line replaced, the others keeping what they meant. */
export function replaceBaseLineToken(tokens: BindingToken[], index: number, replacement: BindingToken): BindingToken[] {
  const next = replacement.eventModifier ? replacement : { ...replacement, eventModifier: '\\' as BindingEventModifier }
  return impliedBindingTokens(explicitBindingTokens(tokens).map((token, at) => (at === index ? next : token)))
}

export function removeBindingExpressionToken(expression: BindingExpression, index: number) {
  // The tokens left keep what they meant beside the removed one.
  const tokens = impliedBindingTokens(explicitBindingTokens(expression.tokens).filter((_, tokenIndex) => tokenIndex !== index))
  return tokens.length > 0 ? createBindingExpression(tokens) : null
}

export function moveBindingExpressionToken(expression: BindingExpression, index: number, direction: -1 | 1) {
  const nextIndex = index + direction
  if (nextIndex < 0 || nextIndex >= expression.tokens.length) return expression
  const tokens = [...expression.tokens]
  const [token] = tokens.splice(index, 1)
  tokens.splice(nextIndex, 0, token)
  return createBindingExpression(tokens)
}

export function isSimpleBindingToken(token: BindingToken) {
  return (
    token.kind !== 'console_command' &&
    token.kind !== 'raw_literal' &&
    token.actionModifier === '' &&
    token.eventModifier === ''
  )
}

export function canUseSimpleSingleBindingEditor(expression: BindingExpression | null) {
  return Boolean(expression && expression.tokens.length === 1 && isSimpleBindingToken(expression.tokens[0]))
}

export function canUseSimpleBaseBindingEditor(expression: BindingExpression | null) {
  return Boolean(
    expression &&
      expression.tokens.length > 0 &&
      expression.tokens.length <= 2 &&
      expression.tokens.every(isSimpleBindingToken)
  )
}

export function getSimpleBaseBindingParts(expression: BindingExpression | null) {
  if (!canUseSimpleBaseBindingEditor(expression) || !expression) return null
  return {
    tap: expression.tokens[0]?.value || undefined,
    hold: expression.tokens[1]?.value || undefined,
  }
}

function parseBaseBinding(value?: string): { tap?: string; hold?: string } {
  const parts = getSimpleBaseBindingParts(parseBindingExpression(value))
  if (!parts) return {}
  return parts
}

function writeBaseBinding(text: string, button: string, tap?: string, hold?: string) {
  const values: string[] = []
  if (tap) {
    values.push(tap)
  } else if (hold) {
    values.push('NONE')
  }
  if (hold) values.push(hold)
  if (values.length === 0) {
    const alias = bindingTargetAlias(button)
    if (alias && getKeymapValue(text, alias)) return updateKeymapEntry(text, button, ['NONE'])
    return removeKeymapEntry(text, button)
  }
  return updateKeymapEntry(text, button, values)
}

export function setBindingLine(text: string, key: string, expression?: string | null) {
  const trimmed = stripInlineComment(expression ?? undefined)
  if (!trimmed) {
    const alias = bindingTargetAlias(key)
    if (alias && getKeymapValue(text, alias)) return updateKeymapEntry(text, key, ['NONE'])
    return removeKeymapEntry(text, key)
  }
  return updateKeymapEntry(text, key, [trimmed])
}

export function getButtonBindingSet(text: string, button: string): ButtonBindingSet {
  const base = parseBaseBinding(getKeymapValue(text, button))
  const doubleExpression = parseBindingExpression(getKeymapValue(text, `${button},${button}`))
  return {
    tap: base.tap,
    hold: base.hold,
    double: canUseSimpleSingleBindingEditor(doubleExpression) ? doubleExpression?.tokens[0]?.value : doubleExpression?.raw,
  }
}

export function setTapBinding(text: string, button: string, value?: string | null) {
  const current = getButtonBindingSet(text, button)
  const tapValue = value?.trim() ? value.trim() : undefined
  return writeBaseBinding(text, button, tapValue, current.hold)
}

export function setHoldBinding(text: string, button: string, value?: string | null) {
  const current = getButtonBindingSet(text, button)
  const holdValue = value?.trim() ? value.trim() : undefined
  return writeBaseBinding(text, button, current.tap, holdValue)
}

export function setDoubleBinding(text: string, button: string, value?: string | null) {
  const target = `${button},${button}`
  const trimmed = value?.trim()
  if (!trimmed) {
    const alias = bindingTargetAlias(target)
    if (alias && getKeymapValue(text, alias)) return updateKeymapEntry(text, target, ['NONE'])
    return removeKeymapEntry(text, target)
  }
  return updateKeymapEntry(text, target, [trimmed])
}

type ComboBinding = {
  id: string
  modifier: string
  binding: string
  expression: BindingExpression | null
  editorMode: 'simple' | 'advanced'
  canSwitchToSimple: boolean
  lineIndex: number
}

const comboSlotSeparator = (slot: Extract<BindingSlot, 'chord' | 'simultaneous' | 'diagonal'>) =>
  slot === 'chord' ? ',' : slot === 'simultaneous' ? '+' : '*'

function parseComboBindings(
  text: string,
  button: string,
  separator: '+' | ',' | '*',
  slot: Extract<BindingSlot, 'chord' | 'simultaneous' | 'diagonal'>
): ComboBinding[] {
  const target = button.toUpperCase()
  const lines = configLines(text)
  const results: ComboBinding[] = []
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex]
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const [rawKey, rawValue] = trimmed.split('=')
    if (!rawValue) continue
    const key = rawKey.trim().toUpperCase()
    const value = rawValue.trim()
    const parts = key.split(separator)
    if (parts.length !== 2) continue
    const [left, right] = parts.map(part => part.trim())
    if (!bindingTargetMatches(right, target)) continue
    if (left in BINDING_ALIASES) continue // aliases are not physical conditions
    if (left.toUpperCase() === target) continue
    const expression = parseBindingExpression(value)
    if (!expression) continue
    const previous = results.findIndex(entry => entry.modifier === left)
    const entry: ComboBinding = {
      id: previous >= 0 ? results[previous].id : `combo-${slot}-${target}-${results.length}`,
      modifier: left,
      binding: expression.raw,
      expression,
      editorMode: canUseSimpleSingleBindingEditor(expression) ? 'simple' : 'advanced',
      canSwitchToSimple: canUseSimpleSingleBindingEditor(expression),
      lineIndex,
    }
    if (previous >= 0) results[previous] = entry
    else results.push(entry)
  }
  return results
}

export function setComboBindingLine(
  text: string,
  button: string,
  slot: Extract<BindingSlot, 'chord' | 'simultaneous' | 'diagonal'>,
  rowId: string,
  modifier: string | undefined,
  value?: string | null
) {
  if (!modifier) return text
  const separator = comboSlotSeparator(slot)
  const lines = text.split(/\r?\n/)
  const parsed = parseComboBindings(text, button, separator, slot)
  const trimmed = value?.trim()
  const existing = parsed.find(entry => entry.id === rowId)

  if (!trimmed) return existing ? removeComboBindingLine(text, button, slot, rowId) : text

  const nextLine = `${modifier}${separator}${button} = ${trimmed}`
  if (existing) {
    const actualKey = lines[existing.lineIndex].split('=')[0].trim()
    if (actualKey !== `${modifier}${separator}${button}`) {
      // Shared aliases also assign the other physical input. Leave them
      // intact and write a later override for only the input being edited.
      return updateKeymapEntry(text, `${modifier}${separator}${button}`, [trimmed])
    }
    lines[existing.lineIndex] = nextLine
    return lines.join('\n')
  }

  lines.push(nextLine)
  return lines.join('\n')
}

export function removeComboBindingLine(
  text: string,
  button: string,
  slot: Extract<BindingSlot, 'chord' | 'simultaneous' | 'diagonal'>,
  rowId: string
) {
  const separator = comboSlotSeparator(slot)
  const lines = text.split(/\r?\n/)
  const parsed = parseComboBindings(text, button, separator, slot)
  const existing = parsed.find(entry => entry.id === rowId)
  if (!existing) return text
  const key = `${existing.modifier}${separator}${button}`
  const alias = bindingTargetAlias(key)
  if (alias && getKeymapValue(text, alias)) return updateKeymapEntry(text, key, ['NONE'])
  lines.splice(existing.lineIndex, 1)
  return lines.join('\n')
}

export function getButtonBindingRows(
  text: string,
  button: string,
  manualState: ManualRowState = {}
): ButtonBindingRow[] {
  const baseExpression = parseBindingExpression(getKeymapValue(text, button))
  const simpleBaseParts = getSimpleBaseBindingParts(baseExpression)
  const baseEditorMode = !baseExpression || canUseSimpleBaseBindingEditor(baseExpression) ? 'simple' : 'advanced'
  const rows: ButtonBindingRow[] = [
    {
      id: `${button}-tap`,
      slot: 'tap',
      label: SLOT_LABELS.tap,
      binding: baseEditorMode === 'advanced' ? baseExpression?.raw ?? null : simpleBaseParts?.tap ?? null,
      expression: baseExpression,
      editorMode: baseEditorMode,
      writeMode: baseEditorMode === 'advanced' ? 'line' : 'slot',
      supportsAdvancedEditor: true,
      canSwitchToSimple: !baseExpression || canUseSimpleBaseBindingEditor(baseExpression),
      isManual: false,
    },
  ]
  ;(manualState.tap ?? []).forEach(entry => {
    rows.push({
      id: entry.id,
      slot: 'tap',
      label: SLOT_LABELS.tap,
      binding: entry.manualOutputValue ?? null,
      expression: null,
      editorMode: 'simple',
      writeMode: 'line',
      supportsAdvancedEditor: true,
      canSwitchToSimple: true,
      isManual: true,
      modifierCommand: entry.modifierCommand,
      manualTriggerKind: entry.manualTriggerKind,
      manualOutputKind: entry.manualOutputKind,
      manualOutputBehavior: entry.manualOutputBehavior,
      manualOutputValue: entry.manualOutputValue,
    })
  })
  const holdManualEntries = manualState.hold ?? []
  const holdManualInfo = holdManualEntries[0]
  if (baseEditorMode === 'simple' && (simpleBaseParts?.hold !== undefined || holdManualInfo)) {
    rows.push({
      id: holdManualInfo?.id ?? `${button}-hold`,
      slot: 'hold',
      label: SLOT_LABELS.hold,
      binding: simpleBaseParts?.hold ?? null,
      expression: baseExpression,
      editorMode: 'simple',
      writeMode: 'slot',
      supportsAdvancedEditor: false,
      canSwitchToSimple: true,
      isManual: Boolean(holdManualInfo),
      modifierCommand: holdManualInfo?.modifierCommand,
      manualTriggerKind: holdManualInfo?.manualTriggerKind,
      manualOutputKind: holdManualInfo?.manualOutputKind,
      manualOutputBehavior: holdManualInfo?.manualOutputBehavior,
      manualOutputValue: holdManualInfo?.manualOutputValue,
    })
  }
  const doubleExpression = parseBindingExpression(getKeymapValue(text, `${button},${button}`))
  const doubleEditorMode = !doubleExpression || canUseSimpleSingleBindingEditor(doubleExpression) ? 'simple' : 'advanced'
  ;(['double'] as BindingSlot[]).forEach(slot => {
    const bindingValue = doubleExpression?.raw ?? null
    const manualEntries = manualState[slot] ?? []
    const manualInfo = manualEntries[0]
    if (bindingValue || manualInfo) {
      rows.push({
        id: manualInfo?.id ?? `${button}-${slot}`,
        slot,
        label: SLOT_LABELS[slot],
        binding: bindingValue ?? null,
        expression: doubleExpression,
        editorMode: doubleEditorMode,
        writeMode: doubleEditorMode === 'advanced' ? 'line' : 'slot',
        supportsAdvancedEditor: true,
        canSwitchToSimple: !doubleExpression || canUseSimpleSingleBindingEditor(doubleExpression),
        isManual: Boolean(manualInfo),
        modifierCommand: manualInfo?.modifierCommand,
        manualTriggerKind: manualInfo?.manualTriggerKind,
        manualOutputKind: manualInfo?.manualOutputKind,
        manualOutputBehavior: manualInfo?.manualOutputBehavior,
        manualOutputValue: manualInfo?.manualOutputValue,
      })
    }
  })
  ;(['chord', 'simultaneous', 'diagonal'] as const).forEach(slot => {
    const separator = comboSlotSeparator(slot)
    const parsedCombos = parseComboBindings(text, button, separator, slot)
    const parsedIds = new Set(parsedCombos.map(entry => entry.id))
    parsedCombos.forEach(entry => {
      rows.push({
        id: entry.id,
        slot,
        label: SLOT_LABELS[slot],
        binding: entry.binding ?? null,
        expression: entry.expression,
        editorMode: entry.editorMode,
        writeMode: entry.editorMode === 'advanced' ? 'line' : 'slot',
        supportsAdvancedEditor: true,
        canSwitchToSimple: entry.canSwitchToSimple,
        isManual: false,
        modifierCommand: entry.modifier,
      })
    })
    const manualEntries = (manualState[slot] ?? []).filter(entry => !parsedIds.has(entry.id))
    manualEntries.forEach(entry => {
      rows.push({
        id: entry.id,
        slot,
        label: SLOT_LABELS[slot],
        binding: null,
        expression: null,
        editorMode: 'simple',
        writeMode: 'slot',
        supportsAdvancedEditor: true,
        canSwitchToSimple: true,
        isManual: true,
        modifierCommand: entry.modifierCommand,
        manualTriggerKind: entry.manualTriggerKind,
        manualOutputKind: entry.manualOutputKind,
        manualOutputBehavior: entry.manualOutputBehavior,
        manualOutputValue: entry.manualOutputValue,
      })
    })
  })
  return rows
}

export function getButtonSpecialAssignments(text: string) {
  const assignments: Record<string, string[]> = {}
  bindingSpecialKeys.forEach(special => {
    const assignment = getKeymapValue(text, special)
    if (!assignment) return
    assignment
      .split(/\s+/)
      .map(token => token.trim().toUpperCase())
      .filter(Boolean)
      .forEach(button => {
        const existing = assignments[button] ?? []
        if (!existing.includes(special)) {
          assignments[button] = [...existing, special]
        }
      })
  })
  return assignments
}

export function getStickModeShiftAssignmentMap(text: string) {
  const result: Record<string, StickModeShiftAssignment[]> = {}
  const lines = configLines(text)
  lines.forEach(line => {
    const match = line.match(/^\s*([^,]+)\s*,\s*((LEFT|RIGHT)_STICK_MODE)\s*=\s*([^\s#]+)/i)
    if (!match) return
    const button = match[1].trim().toUpperCase()
    const target = match[3].toUpperCase() === 'LEFT' ? 'LEFT' : 'RIGHT'
    const mode = match[4].trim().toUpperCase()
    if (!button || !mode) return
    const existing = result[button] ?? []
    const filtered = existing.filter(entry => entry.target !== target)
    result[button] = [...filtered, { target, mode }]
  })
  return result
}

export function isTrackballBindingPresent(text: string) {
  const trackballSpecials = ['GYRO_TRACKBALL', 'GYRO_TRACK_X', 'GYRO_TRACK_Y']
  const hasSpecial = trackballSpecials.some(cmd => Boolean(getKeymapValue(text, cmd)))
  if (hasSpecial) return true
  return FACE_BUTTONS.some(button => {
    const expression = parseBindingExpression(getKeymapValue(text, button))
    const doubleExpression = parseBindingExpression(getKeymapValue(text, `${button},${button}`))
    return Boolean(
      expression?.tokens.some(token => token.value.toUpperCase().includes('TRACK')) ||
        doubleExpression?.tokens.some(token => token.value.toUpperCase().includes('TRACK'))
    )
  })
}
