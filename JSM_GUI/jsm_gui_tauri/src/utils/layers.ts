/** Layers travel with their profile. Only explicit overrides are stored. */
import { sameValue } from './inheritedOverrides'
import { foldSharedFlagCommands } from './config'
import { FACE_BUTTONS, DPAD_BUTTONS, BUMPER_BUTTONS, TRIGGER_BUTTONS, CENTER_BUTTONS, PADDLE_BUTTONS, MINI_BUTTONS, MISC_BUTTONS, LEFT_STICK_BUTTONS, RIGHT_STICK_BUTTONS, TOUCH_BUTTONS, TOUCH_STICK_BUTTONS } from '../keymap/schema'
/** What turns a layer on or off belongs to the input, the way Steam binds
 *  "Apply Action Layer" onto a button rather than storing it on the layer. So a
 *  layer is a name and a set of overrides, any number of inputs can drive the
 *  same layer, and a layer with nothing bound to it is a perfectly good layer
 *  that simply never activates. */
export type ConfigLayer = {
  id: string; name: string; overrides: Record<string, string>
  /** While this layer is applied, other layers' holds are ignored (Layers 15e). */
  suppressHolds?: boolean
  /** Its icon (components/icons/layerIcons.ts): the card and the layer-switch toast. */
  icon?: string
  /** Read from older profiles and migrated on write; never written again. */
  trigger?: string; applyTrigger?: string; removeTrigger?: string
}
/** How many layer hues the tokens define (`--layer-1` … `--layer-6`). */
export const LAYER_HUES = 6
/**
 * Which hue a layer wears, 1-based: its place in the configuration's list of
 * layers, wrapping after LAYER_HUES. The one helper for every surface that
 * colours a layer (tiles, chips, the title bar's segment, the swatches), so
 * they cannot disagree.
 */
export const layerSlotOf = (index: number) => (Math.max(0, index) % LAYER_HUES) + 1
export const layerSlot = (layers: readonly Pick<ConfigLayer, 'id'>[], layerId: string) =>
  layerSlotOf(layers.findIndex(layer => layer.id === layerId))
/** The hue itself, for an inline style: `var(--layer-2)`, or its soft fill. */
export const layerHue = (slot: number, variant: '' | '-soft' | '-ink' = '') => `var(--layer-${slot}${variant})`

export const layerVerbs = ['hold', 'apply', 'remove', 'toggle'] as const
export type LayerVerb = (typeof layerVerbs)[number]
/** `scope`: where the switch works -- undefined in every layer, 'default' only
 *  while no layer is on, or a layer's id only while that layer is on. */
export type LayerAction = { input: string; verb: LayerVerb; layerId: string; scope?: string }
// The UI's words for the verbs (binding card refresh 3f): apply and remove read
// as Turn on and Turn off. The config keeps JSM's own words.
export const layerVerbLabels: Record<LayerVerb, string> = {
  hold: 'Hold', apply: 'Turn on', remove: 'Turn off', toggle: 'Toggle',
}
/** The verb alone, as tiles and the add sheet say it ("Hold Vehicles", "Turn
 *  on Comms"): i18n keys, since apply/remove read as Turn on/Turn off in the
 *  UI while the config keeps the JSM words (binding card refresh 3f). */
export const layerVerbKeys: Record<LayerVerb, string> = {
  hold: 'keymap.layerVerbHold', toggle: 'keymap.layerVerbToggle', apply: 'keymap.layerVerbApply', remove: 'keymap.layerVerbRemove',
}
/** The order the verbs are offered in (3f): Hold · Toggle · Turn on · Turn off. */
export const layerVerbOrder: readonly LayerVerb[] = ['hold', 'toggle', 'apply', 'remove']
/** One line on what an action does, pressed and released, with {{input}}:
 *  "On while A is held", "Releasing A turns it on". The card's command row
 *  and its sheet read it; the config keeps the JSM words. */
export const layerActionDescriptionKeys: Record<LayerVerb, [pressed: string, released: string]> = {
  hold: ['keymap.layerDescHold', 'keymap.layerDescHoldReleased'],
  toggle: ['keymap.layerDescToggle', 'keymap.layerDescToggleReleased'],
  apply: ['keymap.layerDescApply', 'keymap.layerDescApplyReleased'],
  remove: ['keymap.layerDescRemove', 'keymap.layerDescRemoveReleased'],
}
/** Two actions that are the same line of the file. */
export const sameLayerAction = (a: LayerAction, b: LayerAction) => a.input === b.input && a.verb === b.verb && a.layerId === b.layerId && a.scope === b.scope
/** Whether a switch works in the layer being edited (undefined: Default). */
export const actionWorksIn = (action: LayerAction, layerId?: string) => !action.scope || action.scope === (layerId ?? 'default')
export const actionsForLayer = (actions: LayerAction[], layerId: string) => actions.filter(a => a.layerId === layerId)
/** The actions an input drives, pressed ("X") or released ("!X"): both are
 *  that input's, and its editor lists and rewrites them together. */
export const actionsOnInput = (actions: LayerAction[], input: string) => {
  const button = input.trim().replace(/^!/, '').toUpperCase()
  return actions.filter(a => activatorTarget(a.input) === button)
}
export const describeAction = (action: LayerAction, layers: ConfigLayer[], name: InputNamer = rawName) => {
  const { release, conditions } = parseActivator(action.input)
  return `${layerVerbLabels[action.verb]} ${layers.find(l => l.id === action.layerId)?.name ?? action.layerId}${release ? (action.verb === 'hold' ? ' while released' : ' on release') : ''}${conditions.length ? ` · ${describeConditions(conditions, name)}` : ''}${scopeText(action.scope, layers)}`
}
/** " · in Driving only", " · on Default only", or '' for a switch that works in every layer. */
export const scopeText = (scope: string | undefined, layers: ConfigLayer[]) =>
  !scope ? '' : scope === 'default' ? ' · on Default only' : ` · in ${layers.find(l => l.id === scope)?.name ?? 'one layer'} only`

/** A switch's activator (`# @layer-action <activator> = ...`): the button
 *  it is on, last, and before it any inputs that must be held ("MISC6,RSR")
 *  or not held ("!MISC6,RSR": R4 while the left grip is let go) for it to
 *  count -- the chord form global_chords.rs layer_pressed reads. "!" on the
 *  button itself means it acts as the button is let go. */
export type ActivatorCondition = { input: string; released: boolean }
export function parseActivator(activator: string): { target: string; release: boolean; conditions: ActivatorCondition[] } {
  const parts = activator.split(',').map(part => part.trim().toUpperCase()).filter(Boolean)
  const last = parts.pop() ?? ''
  return {
    target: last.replace(/^!/, ''),
    release: last.startsWith('!'),
    conditions: parts.map(part => ({ input: part.replace(/^!/, ''), released: part.startsWith('!') })).filter(condition => condition.input),
  }
}
export const activatorInput = (target: string, release: boolean, conditions: ActivatorCondition[] = []) =>
  [...conditions.map(condition => `${condition.released ? '!' : ''}${condition.input}`), `${release ? '!' : ''}${target.replace(/^!/, '')}`].join(',')
/** The button a switch is on, without "!" or conditions. */
export const activatorTarget = (activator: string) => parseActivator(activator).target
/** Whether the switch acts as its button is let go. */
export const activatorReleased = (activator: string) => parseActivator(activator).release
/** The same activator, acting on press (false) or let go (true); conditions kept. */
export const withActivatorRelease = (activator: string, release: boolean) => {
  const parsed = parseActivator(activator)
  return activatorInput(parsed.target, release, parsed.conditions)
}
/** The same activator on another button; conditions kept. */
export const withActivatorTarget = (activator: string, target: string) => {
  const parsed = parseActivator(activator)
  return activatorInput(target, parsed.release, parsed.conditions)
}
/** "Left grip not held", "L4 held and Left grip not held". */
export const describeConditions = (conditions: ActivatorCondition[], name: InputNamer = rawName) =>
  conditions.map(condition => `${name(condition.input)} ${condition.released ? 'not held' : 'held'}`).join(' and ')
/** Names an input for people; callers pass inputDisplayName with the pad's family. */
export type InputNamer = (command: string) => string
const rawName: InputNamer = command => command
/** How a layer is reached, for a one-line summary: what turns it on first
 *  (held, toggled, applied), then what takes it off, every input listed:
 *  "Held by L4 or R4 · Toggled by R5 · Removed by View". A layer that inputs
 *  can only remove is never on, and says so rather than leading with the
 *  remover as if that were how it is reached. */
export function describeLayerActivation(actions: LayerAction[], layerId: string, name: InputNamer = rawName, unbound = 'Not bound to an input') {
  const mine = actionsForLayer(actions, layerId)
  if (!mine.length) return unbound
  const phrases: [LayerVerb, string][] = [['hold', 'Held by'], ['toggle', 'Toggled by'], ['apply', 'Applied by'], ['remove', 'Removed by']]
  const parts = phrases.flatMap(([verb, text]) => {
    const inputs = [...new Set(mine.filter(action => action.verb === verb).map(action => name(action.input)))]
    return inputs.length ? [`${text} ${inputs.join(' or ')}`] : []
  })
  return mine.some(action => action.verb !== 'remove') ? parts.join(' · ') : ['Nothing turns it on', ...parts].join(' · ')
}
/** A controller input ("RSR"), as opposed to a setting key. */
export const isControllerInput = (key: string) => inputs.has(key)
const inputs = new Set([...FACE_BUTTONS, ...DPAD_BUTTONS, ...BUMPER_BUTTONS, ...TRIGGER_BUTTONS, ...CENTER_BUTTONS, ...PADDLE_BUTTONS, ...MINI_BUTTONS, ...MISC_BUTTONS, ...LEFT_STICK_BUTTONS, ...RIGHT_STICK_BUTTONS, ...TOUCH_BUTTONS, ...TOUCH_STICK_BUTTONS].map(b => b.command))
export const inputDefinitions = [...FACE_BUTTONS, ...DPAD_BUTTONS, ...BUMPER_BUTTONS, ...TRIGGER_BUTTONS, ...CENTER_BUTTONS, ...PADDLE_BUTTONS, ...MINI_BUTTONS, ...MISC_BUTTONS, ...LEFT_STICK_BUTTONS, ...RIGHT_STICK_BUTTONS, ...TOUCH_BUTTONS, ...TOUCH_STICK_BUTTONS]
export function readableSetting(key: string) {
  const names: Record<string, string> = { GYRO_ON: 'Enable gyro', GYRO_OFF: 'Disable gyro', TILT_ON: 'Enable tilt', TILT_OFF: 'Disable tilt', ZL_MODE: 'Left trigger output', ZR_MODE: 'Right trigger output', RIGHT_TOUCHPAD_MODE: 'Right pad behavior', LEFT_TOUCHPAD_MODE: 'Left pad behavior', RIGHT_TOUCHPAD_SENS: 'Right pad sensitivity', LEFT_TOUCHPAD_SENS: 'Left pad sensitivity' }
  return names[key] ?? key.toLowerCase().replace(/_/g, ' ').replace(/^./, c => c.toUpperCase())
}
/** All configured positions, including positions without assignment lines. */
export function configuredInputs(text: string): string[] {
  const entries = layerEntries(text), commands = new Set(inputDefinitions.map(b => b.command))
  for (const key of Object.keys(entries)) for (const part of key.split(/[,+]/)) if (/^[LR]?[TM]\d+$/.test(part)) commands.add(part)
  for (const [side, prefix] of [['LEFT_', 'LT'], ['RIGHT_', 'RT'], ['', 'T']]) {
    if (entries[side + 'TOUCHPAD_MODE']?.split('#')[0].trim() !== 'GRID_AND_STICK') continue
    const size = (entries[side + 'GRID_SIZE'] ?? '2 1').split('#')[0].trim().split(/\s+/).map(Number)
    const shape = entries[side + 'GRID_SHAPE']?.split('#')[0].trim()
    const count = shape === 'FOUR_WAY' ? 4 : shape === 'EIGHT_WAY' ? 8 : shape === 'RADIAL' && size[0] * size[1] < 2 ? 0 : Math.min(25, Math.max(1, (size[0] || 2) * (size[1] || 1)))
    for (let i = 1; i <= count; i++) commands.add(prefix + i)
  }
  for (const [side, prefix] of [['LEFT', 'LM'], ['RIGHT', 'RM']]) {
    if (entries[side + '_STICK_MODE']?.trim() !== 'RADIAL_MENU') continue
    const count = Math.min(25, Math.max(0, parseInt(entries[side + '_STICK_MENU_SIZE'] ?? '0') || 0))
    if (count < 2) continue
    for (let i = 1; i <= count; i++) commands.add(prefix + i)
  }
  return [...commands]
}
/** `released`: a shift that applies while this input is NOT held ("!MISC6,RSR"). */
export type InputUsage = { kind: 'setting' | 'shift' | 'chord' | 'layer' | 'analog'; target: string; label: string; layerId?: string; released?: boolean; scope?: string }
export function inputUsage(text: string, command: string, layers = readLayers(text), name: InputNamer = rawName): InputUsage[] {
  const uses: InputUsage[] = actionsOnInput(readLayerActions(text, layers), command)
    .map(action => ({ kind: 'layer' as const, target: command, label: describeAction(action, layers, name), layerId: action.layerId, ...(action.scope ? { scope: action.scope } : {}) }))
  for (const [key, raw] of Object.entries(layerEntries(text))) {
    if (key.startsWith('#')) continue
    const value = raw.split('#')[0].trim(), parts = key.split(',')
    // A modeshift held by this input, or by its release ("!X,KEY").
    if (parts.length > 1 && parts[0].replace(/^!/, '') === command) uses.push({ kind: 'shift', released: parts[0].startsWith('!'), target: parts.slice(1).join(','), label: `${inputs.has(parts.slice(1).join(',')) ? name(parts.slice(1).join(',')) : readableSetting(parts.slice(1).join(','))} → ${value.replace(/_/g, ' ')}${parts[0].startsWith('!') ? ' · while not held' : ''}` })
    if (key.length > 1 && key.includes('+') && key.split('+').includes(command)) uses.push({ kind: 'chord', target: key, label: `Together ${name(key)}: ${value}` })
    if (/^(GYRO_ON|GYRO_OFF|[A-Z_]+_(ON|OFF|BUTTON|TRIGGER))$/.test(parts[parts.length - 1]) && value.split(/\s+/).includes(command)) uses.push({ kind: 'setting', target: key, label: readableSetting(parts[parts.length - 1]) + (parts.length > 1 ? ` (hold ${name(parts[0])})` : '') })
    if (key === `${command}_MODE` && /^X_[LR]T$/.test(value)) uses.push({ kind: 'analog', target: key, label: `Analog ${command === 'ZL' ? 'left' : 'right'} trigger → Xbox` })
  }
  return uses
}
const isBinding = (key: string) => inputs.has(key) || key.split(/[,+]/).some(k => inputs.has(k) || /^[LR]?T\d+$/.test(k)) || /^[LR]?T\d+$/.test(key)
const marker = /^\s*#\s*@layer\s+(.+)$/i
export function readLayers(text: string): ConfigLayer[] {
  const layers: ConfigLayer[] = []
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(marker)
    if (!match) continue
    try {
      const layer = JSON.parse(match[1]) as ConfigLayer
      // Activation is not part of a layer any more, so nothing about it is
      // required here. The legacy fields are read by readLayerActions and are
      // simply carried until the next write drops them.
      const legacy = (value: unknown) => value === undefined || typeof value === 'string'
      // overrides must be an object: Object.values() accepts a number or a
      // string, but foldLayer then writes into it, which throws on a primitive.
      if (typeof layer.id === 'string' && typeof layer.name === 'string' && layer.overrides && typeof layer.overrides === 'object' &&
        legacy(layer.trigger) && legacy(layer.applyTrigger) && legacy(layer.removeTrigger) &&
        Object.values(layer.overrides).every(v => typeof v === 'string') && !layers.some(l => l.id === layer.id)) layers.push(layer)
    } catch { /* Preserve unrecognized metadata verbatim. */ }
  }
  return layers
}
const actionMarker = /^\s*#\s*@layer-action\s+(\S+)\s*=\s*(\S+)\s+(\S+)(?:\s+in\s+(\S+))?\s*$/i
// Only the annotation lines are cached, before any layer filter: the result
// of readLayerActions depends on which layers the caller passes, and caching
// it by text alone meant a lookup with no layers (inputUsage counting shifts)
// filled the cache with an empty list that every later reader of the same
// text -- the layer bar, the overview -- then got back as "no activation".
const ACTION_CACHE = new Map<string, readonly LayerAction[]>()
function annotatedActions(text: string): readonly LayerAction[] {
  const cacheable = text.includes('\n')
  const hit = cacheable ? ACTION_CACHE.get(text) : undefined
  if (hit) return hit
  const actions: LayerAction[] = []
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(actionMarker)
    if (!match) continue
    const verb = match[2].toLowerCase() as LayerVerb
    const scope = match[4] ? (match[4].toLowerCase() === 'default' ? 'default' : match[4]) : undefined
    if (layerVerbs.includes(verb)) actions.push({ input: match[1].toUpperCase(), verb, layerId: match[3], ...(scope ? { scope } : {}) })
  }
  if (cacheable) {
    ACTION_CACHE.set(text, Object.freeze(actions))
    if (ACTION_CACHE.size > 8) ACTION_CACHE.delete(ACTION_CACHE.keys().next().value!)
  }
  return actions
}
/** Activation, from the annotations and from the fields older profiles used. */
export function readLayerActions(text: string, layers = readLayers(text)): LayerAction[] {
  const actions: LayerAction[] = []
  const add = (input: string, verb: LayerVerb, layerId: string, scope?: string) => {
    if (!input || !layers.some(layer => layer.id === layerId)) return
    // A scope names Default or a layer this configuration has (the runtime agrees).
    if (scope && scope !== 'default' && !layers.some(layer => layer.id === scope)) return
    if (actions.some(a => a.input === input && a.verb === verb && a.layerId === layerId && a.scope === scope)) return
    actions.push({ input, verb, layerId, ...(scope ? { scope } : {}) })
  }
  for (const action of annotatedActions(text)) add(action.input, action.verb, action.layerId, action.scope)
  // A profile written before activation moved to the input still carries it on
  // the layer. Read it so nothing breaks; it is dropped on the next write.
  for (const layer of layers) {
    if (layer.trigger) add(layer.trigger.toUpperCase(), 'hold', layer.id)
    const apply = layer.applyTrigger, remove = layer.removeTrigger
    if (apply && remove && apply === remove) add(apply.toUpperCase(), 'toggle', layer.id)
    else {
      if (apply) add(apply.toUpperCase(), 'apply', layer.id)
      if (remove) add(remove.toUpperCase(), 'remove', layer.id)
    }
  }
  return actions
}

export function defaultLayer(text: string) {
  const known = new Set(readLayers(text).map(layer => layer.id))
  return text.split(/\r?\n/).filter(line => {
    const match = line.match(marker)
    if (!match) return true
    try { return !known.has(JSON.parse(match[1]).id) } catch { return true }
  }).join('\n')
}
/** Writes the layers and what activates them. The activation fields older
 *  profiles kept on the layer are dropped here, which is the migration. */
export function writeLayers(text: string, layers: ConfigLayer[], actions = readLayerActions(text, layers)) {
  const live = actions.filter(action => layers.some(layer => layer.id === action.layerId))
  return [
    // Dropped from the base here rather than in defaultLayer, because they are
    // re-emitted below and everything else that reads the base needs them.
    defaultLayer(text).split(/\r?\n/).filter(line => !actionMarker.test(line)).join('\n').trimEnd(),
    ...layers.map(({ id, name, icon, overrides, suppressHolds }) => `# @layer ${JSON.stringify({ id, name, ...(icon ? { icon } : {}), ...(suppressHolds ? { suppressHolds } : {}), overrides })}`),
    ...live.map(action => `# @layer-action ${action.input} = ${action.verb} ${action.layerId}${action.scope ? ` in ${action.scope}` : ''}`),
  ].join('\n')
}
/** Replace the activation for one input, keeping every other input intact. */
export function setLayerActions(text: string, input: string, next: LayerAction[]) {
  const layers = readLayers(text)
  const button = activatorTarget(input)
  const kept = readLayerActions(text, layers).filter(action => activatorTarget(action.input) !== button)
  return writeLayers(text, layers, [...kept, ...next])
}
// Parsing a whole configuration is pure, and the text only changes when the
// profile is edited -- but the callers (input usage, per-value origin) run on
// every render, and renders are driven by controller telemetry, so this was
// re-parsing the profile hundreds of times a second and costing most of the
// frame. Cache the last few whole-configuration parses. Single-line lookups
// (projectLayer, the reset path) are not cached: they are cheap, and each line
// is a distinct key that would otherwise evict the configuration we want.
const ENTRY_CACHE = new Map<string, Readonly<Record<string, string>>>()
const ENTRY_CACHE_LIMIT = 8

// Annotation keys use their complete prefix, e.g. "# @label R,N".
export function layerEntries(text: string): Readonly<Record<string, string>> {
  const cacheable = text.includes('\n')
  if (cacheable) {
    const hit = ENTRY_CACHE.get(text)
    if (hit) return hit
  }
  const entries = parseLayerEntries(text)
  if (cacheable) {
    // Frozen so a future caller cannot mutate a shared result, and evicted
    // oldest-first so an editing session cannot grow this without bound.
    Object.freeze(entries)
    ENTRY_CACHE.set(text, entries)
    if (ENTRY_CACHE.size > ENTRY_CACHE_LIMIT) ENTRY_CACHE.delete(ENTRY_CACHE.keys().next().value!)
  }
  return entries
}

function parseLayerEntries(text: string) {
  const entries: Record<string, string> = {}
  for (const line of defaultLayer(text).split(/\r?\n/)) {
    const overlay = line.match(/^\s*#\s*@overlay\s+(\S+)\s+(.*)$/i)
    if (overlay) { entries[`# @overlay ${overlay[1]}`] = overlay[2]; continue }
    const match = line.match(/^\s*((?:#\s*@(label|icon|overlay|gyro-curve)\s+)?[^=#]+?)\s*=\s*(.*)$/i)
    if (!match || (line.trimStart().startsWith('#') && !match[2])) continue
    entries[match[1].trim().replace(/\s*([,+])\s*/g, '$1')] = match[3].trim()
  }
  return entries
}
export function layerLine(key: string, value: string) { return key.startsWith('# @overlay ') ? `${key} ${value}` : `${key} = ${value}` }
/**
 * Settings a layer does not inherit from Default, with the value they take in
 * a layer that does not set them. Trigger-scaled gyro belongs to the layer that
 * sets it up: a driving layer that uses both triggers must not keep slowing the
 * gyro because Default aims with the left trigger. The mapper side of this rule
 * is the layer composer (src-tauri services/config_layers.rs, LAYER_SCOPED).
 */
export const LAYER_SCOPED_SETTINGS: Readonly<Record<string, string>> = { GYRO_TRIGGER_SCALE: 'OFF' }
const layerScoped = (key: string) => Object.prototype.hasOwnProperty.call(LAYER_SCOPED_SETTINGS, key.toUpperCase())
/** Whether a layer sets `key` itself (always true for Default, which has no layer). */
export const layerSets = (layer: Pick<ConfigLayer, 'overrides'> | undefined, key: string) =>
  !layer || Object.keys(layer.overrides).some(own => own.toUpperCase() === key.toUpperCase())
export function projectLayer(text: string, id: string) {
  const base = defaultLayer(text)
  const layer = readLayers(text).find(layer => layer.id === id)
  if (!layer) return base
  const keys = new Set(Object.keys(layer.overrides))
  // Layer-scoped settings Default sets and this layer does not: shown (and
  // run, by the composer) at their off value rather than inherited.
  const scopedOff = Object.entries(LAYER_SCOPED_SETTINGS).filter(([key]) => !layerSets(layer, key) &&
    Object.keys(layerEntries(base)).some(own => own.toUpperCase() === key))
  for (const [key] of scopedOff) for (const own of Object.keys(layerEntries(base))) if (own.toUpperCase() === key) keys.add(own)
  // Action names belong to the binding they describe. A different layer output
  // must not inherit a name such as "Sprint" when it now sends the handbrake.
  const baseEntries = layerEntries(base)
  const replacedInputs = new Set(Object.entries(layer.overrides).filter(([key, value]) => isBinding(key) && !sameValue(value, baseEntries[key] ?? 'NONE')).map(([key]) => key))
  const seen = new Set<string>()
  const lines = base.split(/\r?\n/).reverse().filter(line => {
    const key = Object.keys(layerEntries(line))[0]
    if (!key) return true
    const namedInput = /^#\s*@(?:label|icon)\s+([^:]+)(?:::.*)?$/.exec(key)?.[1]
    if (namedInput && replacedInputs.has(namedInput)) return false
    if (keys.has(key) || seen.has(key)) return false
    seen.add(key); return true
  }).reverse()
  return [...lines, ...Object.entries(layer.overrides).map(([key, value]) => layerLine(key, value)), ...scopedOff.map(([key, value]) => layerLine(key, value))].join('\n')
}
export function foldLayer(text: string, id: string, edited: string, before = projectLayer(text, id)) {
  if (edited === before) return text
  const layers = readLayers(text)
  const layer = layers.find(layer => layer.id === id)
  if (!layer) return writeLayers(edited, layers)
  const old = layerEntries(before), next = layerEntries(edited), base = layerEntries(defaultLayer(text))
  for (const key of new Set([...Object.keys(old), ...Object.keys(next)])) {
    if (old[key] === next[key]) continue
    // Set by hand back to what Default has: the layer stops overriding it, so
    // it follows Default again (the same rule the Default layer applies to
    // its imports, utils/inheritedOverrides.ts).
    // Layer-scoped settings are the exception: not inherited, so matching
    // Default is still this layer's own choice.
    if (next[key] !== undefined && base[key] !== undefined && sameValue(next[key], base[key]) && !layerScoped(key)) { delete layer.overrides[key]; continue }
    if (next[key] === undefined && !key.startsWith('#') && !isBinding(key)) delete layer.overrides[key]
    else layer.overrides[key] = next[key] ?? (key.startsWith('#') ? '' : 'NONE')
  }
  return writeLayers(foldSharedFlagCommands(text, before, edited), layers)
}
export function convertModeshifts(text: string, layer: ConfigLayer, trigger: string) {
  const retained: string[] = []
  for (const line of defaultLayer(text).split(/\r?\n/)) {
    const overlay = line.match(/^\s*#\s*@overlay\s+(\w+):([^\s]+)\s+(.*)$/i)
    if (overlay && overlay[2].toUpperCase() === trigger) {
      layer.overrides[`# @overlay ${overlay[1]}`] = overlay[3]; continue
    }
    const match = line.match(/^\s*(#\s*@(label|icon)\s+)?([^#,=]+),\s*([^=]+?)\s*=\s*(.*)$/i)
    if (match && match[3].trim().toUpperCase() === trigger) {
      layer.overrides[`${match[1] ?? ''}${match[4].trim()}`] = match[5]
    } else retained.push(line)
  }
  const result = writeLayers(retained.join('\n'), [...readLayers(text), layer])
  const actions = actionsOnInput(readLayerActions(result), trigger).filter(action => action.layerId !== layer.id)
  return setLayerActions(result, trigger, [...actions, { input: trigger, verb: 'hold', layerId: layer.id }])
}
export function inputUses(text: string, command: string, layers = readLayers(text), name: InputNamer = rawName): string[] {
  const uses = actionsOnInput(readLayerActions(text, layers), command).map(action => describeAction(action, layers, name))
  const targets = new Set<string>(), shifted = new Set<string>(), chords = new Set<string>()
  for (const key of Object.keys(layerEntries(text)).filter(key => !key.startsWith('#'))) {
    const comma = key.indexOf(',')
    if (comma > 0) {
      const trigger = key.slice(0, comma), target = key.slice(comma + 1)
      if (trigger === command) targets.add(target)
      if (target === command) shifted.add(trigger)
    }
    // A literal + is the Plus button; only interior + separates a simultaneous chord.
    if (key.length > 1 && key.includes('+') && key.split('+').includes(command)) chords.add(key)
  }
  if (targets.size) uses.push(`Shift trigger: ${[...targets].map(target => inputs.has(target) ? name(target) : target).join(', ')}`)
  if (shifted.size) uses.push(`Chord with: ${[...shifted].map(name).join(' / ')}`)
  if (chords.size) uses.push(`Press together: ${[...chords].map(name).join(', ')}`)
  inputUsage(text, command, [], name).filter(use => use.kind === 'setting' || use.kind === 'analog').forEach(use => uses.push(use.label))
  return uses
}

/** Names annotate behavior; they do not count as additional overrides. */
export const visibleOverrideKeys = (overrides: Record<string, string>) => Object.keys(overrides).filter(key => !/^#\s*@label\s/i.test(key))

// ---- Console v2 (P6): editing a mode from the mode's own side.

/** The colour names of the six mode hues, in the design tokens' order (D17):
 *  --layer-1 … --layer-6 are hues 300, 160, 60, 200, 110, 340. */
export const LAYER_HUE_NAMES = ['Purple', 'Green', 'Orange', 'Blue', 'Lime', 'Pink'] as const
export const layerHueName = (slot: number) => LAYER_HUE_NAMES[(Math.max(1, slot) - 1) % LAYER_HUES]
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`

/** Moves one mode to another place in the list (its colour follows its place). */
export function reorderLayers(text: string, layers: ConfigLayer[], id: string, to: number) {
  const from = layers.findIndex(layer => layer.id === id)
  if (from < 0) return text
  const target = Math.max(0, Math.min(layers.length - 1, to))
  if (target === from) return text
  const next = [...layers]
  const [moved] = next.splice(from, 1)
  next.splice(target, 0, moved)
  return writeLayers(text, next, readLayerActions(text, layers))
}

/** Replaces every action that drives one mode, keeping the other modes' actions. */
export function replaceLayerActions(text: string, layerId: string, next: LayerAction[]) {
  const layers = readLayers(text)
  const kept = readLayerActions(text, layers).filter(action => action.layerId !== layerId)
  return writeLayers(text, layers, [...kept, ...next.filter(action => action.layerId === layerId)])
}

/** The verbs that turn a mode on (remove only takes it off). */
export const onVerbs: readonly LayerVerb[] = ['hold', 'toggle', 'apply']

/** How a mode is reached, in the player's words (Modes.dc.html cards, ModeHow):
 *  the first input that turns it on and the phrase for its verb, plus what
 *  takes it off ("View closes"). */
export function modeActivation(actions: LayerAction[], layerId: string, name: InputNamer = rawName) {
  const mine = actionsForLayer(actions, layerId)
  const on = mine.filter(action => onVerbs.includes(action.verb))
  const off = mine.filter(action => action.verb === 'remove')
  const primary = on[0]
  const released = !!primary && activatorReleased(primary.input)
  const verbs = [...new Set(on.map(action => action.verb))]
  const phrase = !primary ? (off.length ? 'Nothing turns it on' : 'Not on a button yet')
    : primary.verb === 'hold' ? (released ? 'On while let go' : 'On while held')
    : primary.verb === 'toggle' ? (released ? 'Let go to open' : 'Tap to open')
    : (released ? 'Let go to turn on' : 'Turns on')
  const closes = off.length ? `${[...new Set(off.map(action => name(activatorTarget(action.input))))].join(' or ')} closes` : ''
  return { primary, on, off, mixed: verbs.length > 1, phrase, closes, released }
}

/** The input an override key belongs to ("RB", "N", "LEFT_PAD"), or null for a setting. */
export function overrideInput(key: string): string | null {
  const plain = key.replace(/^#\s*@(label|icon)\s+/i, '').split('::')[0]
  const target = plain.split(',').pop() ?? plain
  if (inputs.has(target) || /^[LR]?[TM]\d+$/.test(target)) return target
  if (/^(LEFT|RIGHT)_(TOUCHPAD|GRID|TOUCH)/.test(target)) return target.startsWith('LEFT') ? 'LEFT_PAD' : 'RIGHT_PAD'
  if (/^LEFT_STICK_|^LEFT_RING/.test(target)) return 'L3'
  if (/^RIGHT_STICK_|^RIGHT_RING/.test(target)) return 'R3'
  if (/^(ZL|ZR)_MODE$/.test(target)) return target.slice(0, 2)
  return null
}
