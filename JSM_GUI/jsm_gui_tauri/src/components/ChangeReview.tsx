import { commandNameKey, parseRowsToCommands } from '../utils/bindingCommands'
import { getButtonBindingRows } from '../utils/keymap'
import { activationLabel, activationOf } from './keymap/binding/model'
import { inputContent } from './glyphs/InputText'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { useClock } from '../hooks/useLastSeenController'
import type { TFunction } from 'i18next'
import { reviewChanges, controllerModelLabel, type ConfigChange } from '../utils/configChanges'
import { readVirtualMenus } from '../utils/virtualMenus'
import { describeConditions, inputDefinitions, layerEntries, layerHue, layerSlot, layerVerbLabels, overrideInput, parseActivator, readableSetting, scopeText, readLayers, type ConfigLayer } from '../utils/layers'
import { LAYER_ICONS, isLayerIcon } from './icons/layerIcons'
import { inputDisplayName } from '../keymap/inputNames'
import { describeBinding, describeGestures } from '../utils/bindingDescription'
import { controllerModelKey, projectController } from '../utils/controllerLayouts'
import type { TelemetryDevice } from '../hooks/useTelemetry'
import { readGyroSpeed, upperTurnSpeedLabel } from '../utils/gyroSpeed'
import { projectLayer } from '../utils/layers'
import { normalizeAccelCurveLink } from '../utils/accelCurve'
import { readVirtualSetting } from '../utils/virtualStickSettings'
import { reviewDestination } from '../utils/reviewDestination'
import { isGyroRouteKey } from '../utils/gyroRoutes'
import type { ControllerVisualFamily } from '../utils/controllerStatus'
import type { HistoryStep } from '../hooks/useConfigHistory'
import { PAD_EVENT, type PadEventDetail } from '../nav/useControllerNavigation'
import { SubPage } from './ui/console'
import { InputGlyph } from './glyphs/InputGlyph'
import { Icon } from './icons/Icon'
import { describeValue, inputLong } from './modes/modeText'
import styles from './ChangeReview.module.css'

// Review changes, undo, save (console v2, ReviewChanges.dc.html): a full page
// from the configuration menu (☰ ▸ Review changes) and the status chip. Every
// change since the file was saved, grouped the way the tabs are, each read as
// "before → after"; A goes to it, X reverts it. Beside it the history of edits
// since the save, Undo and Redo, Save and make live (☰), Discard all.

const inputs = new Set(inputDefinitions.map(input => input.command))
const isInput = (key: string) => inputs.has(key.replace(/^!/, '')) || /^[LR]?[TM]\d+$/.test(key)
const targetOf = (key: string) => { const parts = key.replace(/^#\s*@\S+\s+/, '').split(','); return parts[parts.length - 1] }
const isBinding = (key: string) => isInput(targetOf(key)) || targetOf(key).split('+').every(isInput)

/** Friendlier names for the settings people change most (V8 vocabulary). */
const SETTING_NAMES: Record<string, string> = {
  LEFT_STICK_ROTATION: 'Left stick rotation', RIGHT_STICK_ROTATION: 'Right stick rotation',
  LEFT_STICK_RESTRICTOR_RING: 'Left stick restrictor ring', RIGHT_STICK_RESTRICTOR_RING: 'Right stick restrictor ring',
  LEFT_STICK_RESTRICTOR_RANGE: 'Left stick ring travel', RIGHT_STICK_RESTRICTOR_RANGE: 'Right stick ring travel',
  GYRO_SENS: 'Real-world sensitivity (RWS)', MIN_GYRO_SENS: 'Slow-turn sensitivity', MAX_GYRO_SENS: 'Fast-turn sensitivity',
  MIN_GYRO_THRESHOLD: 'Acceleration starts at', ACCEL_CURVE: 'Acceleration curve',
  ACCEL_CURVE_LINK: 'Curve source', ACCEL_NATURAL_VHALF: 'Half-way speed', ACCEL_POWER_VREF: 'Reference speed', ACCEL_POWER_EXPONENT: 'Power exponent',
  ACCEL_SIGMOID_MID: 'Midpoint', ACCEL_SIGMOID_WIDTH: 'Width', ACCEL_JUMP_TAU: 'Jump transition width', IN_GAME_SENS: 'In-game sensitivity',
  GYRO_STEADYING_CURVE: 'Recovery curve', GYRO_STEADYING_RELATIVE: 'Use percentage of base', GYRO_STEADYING_PERCENT: 'Starting percentage', GYRO_SMOOTH_VERTICAL_ONLY: 'Smooth vertical aim only',
  GYRO_STEADYING: 'Use steadying', GYRO_CUTOFF_SPEED: 'Ignore turns slower than', GYRO_CUTOFF_RECOVERY: 'Full sensitivity returns at', GYRO_STEADYING_FLOOR: 'Starting sensitivity',
  GYRO_SMOOTH_THRESHOLD: 'Smooth turns slower than', GYRO_SMOOTH_TIME: 'Smoothing time', GYRO_SMOOTHING_DECAY: 'Exponential smoothing',
  GYRO_ANGLE_SNAP: 'Snap to an axis within', GYRO_ANGLE_SNAP_EASE: 'Angle snapping easing', GYRO_CLICK_DAMPEN: 'Click damping',
  GYRO_TRIGGER_SCALE: 'Trigger sensitivity', GYRO_TRIGGER_STOPS: 'Trigger sensitivity stops', GYRO_TRIGGER_BLEND: 'Between trigger stops',
  GYRO_TRIGGER_HAPTIC_INTENSITY: 'Trigger stop haptic strength', GYRO_TRIGGER_HAPTIC_EFFECT: 'Trigger stop haptic', GYRO_TRIGGER_HAPTIC_SIDE: 'Trigger stop haptic side', GYRO_TRIGGER_HAPTIC_RELEASE: 'Trigger stop haptic when letting go', GYRO_TRIGGER_CURVE: 'Acceleration while aiming', GYRO_TRIGGER_QUICK_PULL: 'Trigger quick pull time', GYRO_TRIGGER_QUICK_RELEASE: 'Trigger quick release time', GYRO_TRIGGER_EASE_OFF: 'Trigger ease-off to engage stops', GYRO_TRIGGER_ENGAGE_TIME: 'Trigger stops blend-in time', LEFT_TRIGGER_ANTIDEADZONE: 'Left trigger game dead zone skip', RIGHT_TRIGGER_ANTIDEADZONE: 'Right trigger game dead zone skip',
  DECEL_BRAKE_STRENGTH: 'Braking strength', DECEL_BRAKE_THRESHOLD: 'Speed drop needed to brake', TRACKBALL_DECAY: 'Trackball slowdown',
  REAL_WORLD_CALIBRATION: 'Calibration factor (RWC)', COUNTER_OS_MOUSE_SPEED: 'Ignore Windows pointer speed', IGNORE_OS_MOUSE_SPEED: 'Ignore Windows pointer speed',
  GYRO_ON: 'Gyro on while holding', GYRO_OFF: 'Gyro off while holding', HOLD_PRESS_TIME: 'Hold time', DBL_PRESS_WINDOW: 'Double-tap window', SIM_PRESS_WINDOW: 'Press together window',
  LIGHT_BAR: 'Controller light', LED_BRIGHTNESS: 'Light brightness', LEFT_TOUCHPAD_ROTATION: 'Left pad rotation', RIGHT_TOUCHPAD_ROTATION: 'Right pad rotation',
  TOUCHPAD_REST_RADIUS: 'Resting thumb radius', TOUCHPAD_EDGE_REST_RADIUS: 'Edge resting radius', TOUCHPAD_MOVEMENT_THRESHOLD: 'Movement threshold',
  TOUCHPAD_LIFT_SPEED: 'Lift-off guard', TOUCHPAD_ACCELERATION: 'Swipe boost', LEFT_TOUCHPAD_CLICK_THRESHOLD: 'Left pad click pressure', RIGHT_TOUCHPAD_CLICK_THRESHOLD: 'Right pad click pressure',
  RIGHT_TOUCHPAD_SENS: 'Right pad speed', LEFT_TOUCHPAD_SENS: 'Left pad speed', TOUCHPAD_SENS: 'Touchpad speed', VIRTUAL_CONTROLLER: 'Controller output',
}
export const settingName = (key: string) => SETTING_NAMES[key] ?? readableSetting(key).replace(/\bsens\b/gi, 'sensitivity').replace(/\bmin\b/gi, 'minimum').replace(/\bmax\b/gi, 'maximum').replace(/^./, first => first.toUpperCase())

type Group = { id: string; label: string; order: number; hue?: string }
const groupOf = (change: ConfigChange, layers: ConfigLayer[], showDeviceId: boolean): Group => {
  if (change.key.startsWith('# @gyro-curve') && !change.layerId && !change.model) return { id: 'gyro', label: 'Gyro', order: 5 }
  if (change.kind === 'menu') return { id: 'menus', label: 'Menus', order: 6 }
  if (change.kind === 'order' || change.kind === 'layer' || change.kind === 'property') return { id: 'modes', label: 'Layers', order: 7 }
  if (change.kind === 'controller') return { id: `controller:${change.model}`, label: `Only for ${controllerModelLabel(change.model ?? '', showDeviceId)}`, order: 9 }
  if (change.layerId) return { id: `layer:${change.layerId}`, label: `${change.layerName} layer`, order: 8, hue: layerHue(layerSlot(layers, change.layerId)) }
  const key = targetOf(change.key)
  if (/TOUCHPAD|GRID|^# @overlay|^[LR]?T\d+$|^TOUCH|^CAPTURE|^MISC[234]$/.test(key)) return { id: 'trackpads', label: 'Trackpads', order: 4 }
  if (/^Z[LR]F?$|^Z[LR]_MODE|TRIGGER/.test(key)) return { id: 'triggers', label: 'Triggers', order: 3 }
  if (/STICK|^FLICK|^[LR]M\d+$|^[LR](UP|DOWN|LEFT|RIGHT|RING|3|TOUCH)$/.test(key)) return { id: 'sticks', label: 'Sticks', order: 2 }
  if (isGyroRouteKey(key) || /GYRO|TILT|MOTION/.test(key)) return { id: 'gyro', label: 'Gyro', order: 5 }
  if (isBinding(change.key) || /^# @(label|icon|layer-action)/.test(change.key)) return { id: 'buttons', label: 'Buttons', order: 1 }
  if (/TIME|DURATION|WINDOW|PERIOD|TURBO/.test(key)) return { id: 'timing', label: 'Timing', order: 10 }
  if (change.key.startsWith('#')) return { id: 'notes', label: 'Labels & notes', order: 11 }
  return { id: 'settings', label: 'Controller settings', order: 12 }
}

export type ReviewRow = { name: string; input?: string; icon?: 'gyro' | 'menuLayout' | 'layers' | 'tuning'; before: string; after: string; beforeUnset: boolean; modifier?: string }

/** One change, as a row reads it: what it is, before and after. */
export function describeReviewChange(change: ConfigChange, from: string, to: string, layers: ConfigLayer[], family: ControllerVisualFamily, t: TFunction): ReviewRow {
  const keyName = (key: string) => {
    if (key !== 'MAX_GYRO_THRESHOLD') return settingName(key)
    const doc = projectLayer(projectController(to, change.model ?? ''), change.layerId ?? '')
    const prefix = change.key.slice(0, change.key.length - key.length)
    const borrowed = normalizeAccelCurveLink(readVirtualSetting(doc, 'ACCEL_CURVE_LINK')) === 'GYRO_USES_TOUCHPAD'
    return upperTurnSpeedLabel(readGyroSpeed(doc, prefix).curve, borrowed)
  }
  const short = (command: string) => inputDisplayName(command, family)
  const layerName = (id: string) => layers.find(layer => layer.id.toUpperCase() === id.toUpperCase())?.name ?? 'a layer'
  // A layer switch, by the button it is on: "R4 switches layers", with what has
  // to be held or let go as its note, and "Toggle Driving" for each switch.
  // A controller can drop a shared switch (# @layer-action-removed): that one
  // is not listed, and dropping the only one reads "Nothing".
  const layerSwitch = (activator: string, before: string | undefined, after: string | undefined, unset: string): ReviewRow => {
    const { target, release, conditions } = parseActivator(activator)
    const read = (raw?: string) => {
      if (raw === undefined) return unset
      const items = raw.split('\n').map(item => item.trim()).filter(Boolean)
      const kept = items.filter(item => !/^#\s*@layer-action-removed\s/i.test(item))
      return kept.length ? kept.map(item => {
        const [verb, id, word, scope] = item.replace(/^.*=\s*/, '').trim().split(/\s+/)
        const where = word?.toLowerCase() === 'in' && scope ? scopeText(scope.toLowerCase() === 'default' ? 'default' : scope, layers) : ''
        return `${layerVerbLabels[verb as keyof typeof layerVerbLabels] ?? verb} ${layerName(id ?? '')}${where}`
      }).join(', ') : 'Nothing'
    }
    const notes = [release ? 'On let go' : '', conditions.length ? `Only while ${describeConditions(conditions, short)}` : ''].filter(Boolean).join(' · ')
    return { name: `${short(target)} switches layers`, input: target, before: read(before), after: read(after), beforeUnset: before === undefined, modifier: notes || undefined }
  }
  if (change.key.startsWith('# @gyro-curve ')) {
    const curve = (line?: string) => {
      if (!line) return 'Not set'
      try {
        const entries: string[] = JSON.parse(line.replace(/^# @gyro-curve [^=]+?=\s*/, ''))
        const type = entries.find(entry => /^ACCEL_CURVE\s*=/.test(entry))?.split('=')[1].trim()
        return type ? readableSetting(type) : 'Custom'
      } catch { return 'Custom' }
    }
    return { name: 'Saved custom acceleration curve', icon: 'gyro', before: curve(change.before), after: curve(change.after), beforeUnset: change.before === undefined }
  }
  if (change.kind === 'menu') {
    const field = change.menuField ?? ''
    const what = field === 'menu' ? 'Menu' : field.startsWith('slot:') ? `Slice ${Number(field.slice(5)) + 1}` : change.key
    const slot = (label: string | undefined, binding: string | undefined) => label === undefined ? 'Not set' : binding === undefined ? label : `${label} · ${binding.trim().toUpperCase() === 'NONE' ? 'nothing' : describeBinding(binding, t)}`
    const before = change.binding ? slot(change.before, change.binding.before) : field === 'menu' ? (change.before ? 'In the file' : 'Not there') : change.before ?? 'Not set'
    const after = change.binding ? slot(change.after, change.binding.after) : field === 'menu' ? (change.after ? 'Added' : 'Deleted') : change.after ?? 'Not set'
    return { name: `${change.menuName} · ${what}`, icon: 'menuLayout', before, after, beforeUnset: change.before === undefined }
  }
  if (change.key === 'VIRTUAL_CONTROLLER') {
    const scheme = (text: string) => {
      const current = layerEntries(projectLayer(projectController(text, change.model ?? ''), change.layerId ?? '')).VIRTUAL_CONTROLLER
      return current === 'DS4' ? 'DualShock 4' : current === 'XBOX' ? 'Xbox' : 'Off'
    }
    return { name: 'Controller output', icon: 'tuning', before: scheme(from), after: scheme(to), beforeUnset: false }
  }
  if (change.kind === 'source') return { name: 'Source text', icon: 'tuning', before: change.before ?? '', after: change.after ?? '', beforeUnset: false }
  if (change.kind === 'order' || change.key === 'Layer order') return { name: 'Layer order', icon: 'layers', before: change.before ?? '', after: change.after ?? '', beforeUnset: false }
  if (change.kind === 'layer') return { name: `${change.layerName} layer`, icon: 'layers', before: change.before ? 'In the file' : 'Not there', after: change.after ? 'Added' : 'Deleted', beforeUnset: !change.before }
  if (change.kind === 'property') {
    const flag = (value?: string) => value === 'true' ? 'On' : 'Off'
    const iconName = (value?: string) => isLayerIcon(value) ? LAYER_ICONS[value].label : 'None'
    if (change.property === 'icon') return { name: `${change.layerName} icon`, icon: 'layers', before: iconName(change.before), after: iconName(change.after), beforeUnset: false }
    return change.property === 'name'
      ? { name: 'Layer name', icon: 'layers', before: change.before ?? '', after: change.after ?? '', beforeUnset: false }
      : { name: `Pause holds while ${change.layerName} is on`, icon: 'layers', before: flag(change.before), after: flag(change.after), beforeUnset: false }
  }
  if (change.key.startsWith('# @label ')) {
    const identity = change.key.slice('# @label '.length)
    const [input, actionId] = identity.split('::')
    const button = targetOf(input)
    const projected = (text: string) => projectLayer(projectController(text, change.model ?? ''), change.layerId ?? '')
    const actionName = (text: string) => {
      const commands = parseRowsToCommands(getButtonBindingRows(projected(text), input), input, {})
      const command = commands.find(item => commandNameKey(item, commands, input) === identity)
      const activation = command && activationOf(command)
      return command && `${activation ? activationLabel(activation.kind, t) : 'Action'} ${describeBinding(command.outputValue, t)}`
    }
    const direction = button.match(/^[LR]T([1-4])$/)
    const what = direction ? `${button.startsWith('R') ? 'Right' : 'Left'} pad zone ${direction[1]}` : short(button)
    const subject = actionId ? actionName(to) ?? actionName(from) ?? 'Action' : direction ? ['Top', 'Right', 'Bottom', 'Left'][Number(direction[1]) - 1] : 'input'
    const value = (raw: string | undefined, doc: string) => {
      if (raw !== undefined) return raw.replace(/^#\s*@label\s+[^=]*=\s*/i, '') || 'No name'
      return layerEntries(projected(doc))[change.key] ?? (change.layerId ? 'Same as Default' : 'No name')
    }
    return { name: `${what} · ${subject} name`, input: isInput(button) ? button : undefined,
      before: value(change.before, from), after: value(change.after, to), beforeUnset: change.before === undefined && !change.layerId }
  }
  if (change.kind === 'controller') {
    if (change.key === 'pad') return { name: 'Touchpad uses', icon: 'tuning', before: change.before ? `${change.before === 'left' ? 'Left' : 'Right'} trackpad` : 'Right trackpad', after: change.after ? `${change.after === 'left' ? 'Left' : 'Right'} trackpad` : 'Right trackpad', beforeUnset: !change.before }
    // A variant carries whole lines: a mode's JSON, what turns modes on, the
    // menu catalogue. Each is read the way the rest of the review reads it.
    if (change.key === 'VIRTUAL_MENUS') {
      const catalog = (line?: string) => {
        if (line === undefined) return 'Same as shared'
        const { menus, problem } = readVirtualMenus(line)
        return problem ? 'Menus the editor cannot read' : menus.length ? menus.map(menu => `${menu.name} (${menu.actions.length} ${menu.type === 'TOUCH' ? 'zones' : menu.type === 'HOTBAR' ? 'slots' : 'slices'})`).join(', ') : 'No menus'
      }
      return { name: 'Menus', icon: 'menuLayout', before: catalog(change.before), after: catalog(change.after), beforeUnset: change.before === undefined }
    }
    if (change.key.startsWith('@layer:')) {
      const mode = (line?: string) => { try { return line ? JSON.parse(line.replace(/^#\s*@layer\s+/, '')) as { name: string; overrides: Record<string, string>; deleted?: boolean } : null } catch { return null } }
      const before = mode(change.before), after = mode(change.after)
      const words = (value: ReturnType<typeof mode>, line?: string) => line === undefined ? 'Same as shared' : !value ? 'A layer of its own' : value.deleted ? 'Deleted' : `${Object.keys(value.overrides).length} change${Object.keys(value.overrides).length === 1 ? '' : 's'}`
      return { name: `${after?.name ?? before?.name ?? layerName(change.key.slice(7))} layer`, icon: 'layers', before: words(before, change.before), after: words(after, change.after), beforeUnset: change.before === undefined }
    }
    if (change.key.startsWith('# @layer-action ')) {
      // Before this controller had its own, it had the shared layout's switch.
      const activator = change.key.slice('# @layer-action '.length)
      const shared = from.split(/\r?\n/).filter(line => line.match(/^\s*#\s*@layer-action\s+(\S+)\s*=/)?.[1].toUpperCase() === activator.toUpperCase()).join('\n')
      return layerSwitch(activator, change.before ?? (shared || undefined), change.after, 'Same as shared')
    }
    const value = (line?: string) => {
      if (line === undefined) return 'Same as shared'
      const assignment = line.match(/^([^=#]+?)\s*=\s*(.*)$/)
      if (!assignment) return line.startsWith('# @') ? line.replace(/^#\s*@(label|icon)\s+[^=]*=\s*/, '') || 'No name' : line
      const number = assignment[2].trim()
      if (assignment[1].includes(',') && number === 'NO_CHORD') return 'Use normal binding'
      if (/GYRO_SENS$/.test(assignment[1])) {
        const pair = number.match(/^(-?[\d.]+)\s+(-?[\d.]+)$/)
        if (pair) return `Horizontal ${pair[1]}× · Vertical ${pair[2]}×`
      }
      if (/^[-\d.]+$/.test(number)) {
        if (/GYRO_SENS$/.test(assignment[1])) return `${number}×`
        if (/GYRO_(THRESHOLD|CUTOFF_SPEED|CUTOFF_RECOVERY)$/.test(assignment[1])) return `${number} °/s`
      }
      if (isBinding(assignment[1].trim())) return describeGestures(assignment[2], t, { normalPress: true })
      return describeValue(assignment[1].trim(), assignment[2], {}, t)
    }
    const input = isBinding(change.key) ? overrideInput(change.key) : null
    return { name: input ? inputLong(input, family, t) : change.key.startsWith('@layer:') ? `${layerName(change.key.slice(7))} layer` : keyName(targetOf(change.key)), input: input ?? undefined, icon: input ? undefined : 'tuning', before: value(change.before), after: value(change.after), beforeUnset: change.before === undefined }
  }
  // An entry: Default's own, or a mode's override.
  const key = targetOf(change.key)
  const metadata = change.key.match(/^# @(\S+)/)?.[1]
  const modifierPart = key !== change.key.replace(/^#\s*@\S+\s+/, '') ? change.key.replace(/^#\s*@\S+\s+/, '').split(',').slice(0, -1).join(',') : ''
  const modifier = modifierPart ? modifierPart.split(',').map(part => `With ${short(part.replace(/^!/, ''))} ${part.startsWith('!') ? 'let go' : 'held'}`).join(' · ') : undefined
  const entriesBefore = layerEntries(from), entriesAfter = layerEntries(to)
  const inMode = change.layerId ? ` in ${change.layerName}` : ''
  const unset = change.layerId && change.kind === 'entry' ? 'Same as Default' : 'Not set'
  if (metadata === 'layer-action') return layerSwitch(change.key.replace(/^#\s*@layer-action\s+/, ''), change.before, change.after, 'Nothing')
  if (metadata === 'icon') return { name: `${short(key)} icon${inMode}`, input: isInput(key) ? key : undefined, before: change.before?.split(':').pop() || unset, after: change.after?.split(':').pop() || 'No icon', beforeUnset: !change.before, modifier }
  if (metadata === 'overlay') return { name: `On-screen menu layout${inMode}`, icon: 'menuLayout', before: change.before ?? unset, after: change.after ?? 'Not set', beforeUnset: change.before === undefined }
  if (isBinding(change.key)) {
    const input = isInput(key) ? key : undefined
    const name = change.layerId ? `${short(key)}${inMode}` : input ? inputLong(input, family, t) : short(key)
    return { name, input, modifier,
      before: change.before === undefined ? unset : describeValue(change.key, change.before, entriesBefore, t),
      after: change.after === undefined ? unset : describeValue(change.key, change.after, entriesAfter, t), beforeUnset: change.before === undefined }
  }
  const format = (raw?: string) => {
    if (raw === undefined) return unset
    const value = raw.replace(/#.*$/, '').trim()
    if (/GYRO_SENS$/.test(key)) {
      const pair = value.match(/^(-?[\d.]+)\s+(-?[\d.]+)$/)
      if (pair) return `Horizontal ${pair[1]}× · Vertical ${pair[2]}×`
    }
    if (/_SENS$/.test(key) && /^-?[\d.]+$/.test(value)) return `${value}×`
    if (/GYRO_(THRESHOLD|CUTOFF_SPEED|CUTOFF_RECOVERY)$/.test(key) && /^[-\d.]+$/.test(value)) return `${value} °/s`
    if (/^(true|ON)$/i.test(value)) return 'On'
    if (/^(false|OFF|NONE)$/i.test(value)) return 'Off'
    if (/^x[0-9a-f]{6}$/i.test(value)) return `#${value.slice(1)}`
    return value.split(/\s+/).map(part => isInput(part) ? short(part) : part.replace(/_/g, ' ').toLowerCase()).join(' ').replace(/^./, c => c.toUpperCase())
  }
  return { name: `${keyName(key)}${inMode}`, icon: isGyroRouteKey(key) || /GYRO/.test(key) ? 'gyro' : 'tuning', before: format(change.before), after: format(change.after), beforeUnset: change.before === undefined, modifier }
}

/** A step in the history, as a sentence: "Horn on RB in Vehicles", "Turn speed 2.3×". */
export function stepSentence(from: string, to: string, layers: ConfigLayer[], family: ControllerVisualFamily, t: TFunction): string {
  const changes = reviewChanges(from, to)
  if (!changes.length) return 'No change'
  const change = changes[0]
  const row = describeReviewChange(change, from, to, layers, family, t)
  const first = change.kind === 'entry' && isBinding(change.key) && !change.key.startsWith('#') && change.after !== undefined
    ? `${row.after.split(' · ')[0]} on ${inputDisplayName(targetOf(change.key), family)}${change.layerId ? ` in ${change.layerName}` : ''}`
    : change.kind === 'entry' && !isBinding(change.key) ? `${row.name} ${row.after}`
    : `${row.name}: ${row.after}`
  return changes.length > 1 ? `${first} and ${changes.length - 1} more` : first
}

const ago = (at: number, now: number) => {
  const minutes = Math.floor((now - at) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`
  const hours = Math.floor(minutes / 60)
  return `${hours} hour${hours === 1 ? '' : 's'} ago`
}

type Props = {
  initialRow?: string
  baseline: string; text: string; family: ControllerVisualFamily; disabled: boolean
  devices?: TelemetryDevice[]
  canUndo: boolean; canRedo: boolean; onUndo: () => void; onRedo: () => void
  onRevert: (change: ConfigChange) => void; onRevertAll: () => void; onApply: () => void; onClose: () => void
  /** A on a row: go to the input or setting the change is on. */
  onGoTo?: (change: ConfigChange) => void
  /** The undo history, for the History timeline. */
  history?: { past: HistoryStep[]; future: HistoryStep[]; at: number }
  /** When the saved file was last written or opened. */
  savedAt?: { at: number; kind: 'opened' | 'saved' } | null
}

function needsDeviceId(model: string | undefined, devices: TelemetryDevice[] = []) {
  return Boolean(model?.includes('-device-') &&
    devices.filter(device => controllerModelKey(device) === model.split('-device-')[0]).length > 1)
}

export function ChangeReview(props: Props) {
  const { t } = useTranslation()
  const root = useRef<HTMLDivElement>(null)
  const aside = useRef<HTMLElement>(null)
  const now = useClock()
  const [allHistory, setAllHistory] = useState(false)
  const changes = useMemo(() => reviewChanges(props.baseline, props.text), [props.baseline, props.text])
  // Modes as the file has them, including those a controller's own layout
  // carries ("# @controller type-5 # @layer {…}"), so every change can name its mode.
  const layers = useMemo(() => {
    const unwrap = (text: string) => text.split(/\r?\n/).map(line => line.replace(/^\s*#\s*@controller\s+type-\d+(?:-edge)?(?:-device-[a-f0-9]{16})?\s+/, '')).join('\n')
    const found: ConfigLayer[] = []
    for (const text of [props.text, props.baseline]) for (const layer of readLayers(unwrap(text))) if (!found.some(item => item.id === layer.id)) found.push(layer)
    return found
  }, [props.text, props.baseline])
  const groups = useMemo(() => {
    const result = new Map<string, { group: Group; entries: ConfigChange[] }>()
    for (const change of changes) {
      const group = groupOf(change, layers, needsDeviceId(change.model, props.devices))
      const entry = result.get(group.id) ?? { group, entries: [] }
      entry.entries.push(change)
      result.set(group.id, entry)
    }
    return [...result.values()].sort((a, b) => a.group.order - b.group.order)
  }, [changes, layers, props.devices])
  const initialRow = changes.find(change => change.id === props.initialRow)?.id
  const savedAt = props.savedAt ?? null
  // The edits since the save, newest first, named by what each one changed.
  const steps = useMemo(() => {
    const history = props.history
    if (!history) return []
    const list: { sentence: string; at: number }[] = []
    for (let index = history.past.length - 1; index >= 0 && list.length < 30; index--) {
      const after = index === history.past.length - 1 ? props.text : history.past[index + 1].text
      const at = index === history.past.length - 1 ? history.at : history.past[index + 1].at
      if (savedAt && at < savedAt.at) break
      list.push({ sentence: stepSentence(history.past[index].text, after, layers, props.family, t), at })
    }
    return list
  }, [props.history, props.text, savedAt, layers, props.family, t])
  const redoSentence = props.history?.future.length ? stepSentence(props.text, props.history.future[props.history.future.length - 1].text, layers, props.family, t) : null
  const shown = allHistory ? steps : steps.slice(0, 4)

  // X reverts the focused change; Y goes to Undo · redo; hold ☰ to save and make live.
  const latest = useRef({ changes, onRevert: props.onRevert, disabled: props.disabled })
  latest.current = { changes, onRevert: props.onRevert, disabled: props.disabled }
  useEffect(() => {
    const node = root.current
    if (!node) return
    const onPad = (event: Event) => {
      const button = (event as CustomEvent<PadEventDetail>).detail.button
      const { changes, onRevert, disabled } = latest.current
      if (button === 'X') {
        const id = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-change-id]')?.dataset.changeId
        const change = changes.find(item => item.id === id)
        if (change && !disabled) { event.preventDefault(); onRevert(change) }
      } else if (button === 'Y') {
        event.preventDefault()
        aside.current?.querySelector<HTMLElement>('[data-undo]')?.focus()
      }
    }
    node.addEventListener(PAD_EVENT, onPad)
    return () => node.removeEventListener(PAD_EVENT, onPad)
  }, [])

  const savedLine = savedAt ? `since you ${savedAt.kind === 'saved' ? 'last saved' : 'opened it'}, ${ago(savedAt.at, now)}` : 'since the last save or load'
  return (
    <SubPage open global onClose={props.onClose} trail={['Menu']} title="Review changes" badge={null}
      hints={[{ button: 'Y', label: 'Undo · redo' }, ...(changes.length ? [{ button: 'MENU' as const, label: 'Hold to save & make live' }] : [])]}>
      <div ref={root} className={styles.page} role="region" aria-label="Review changes">
        <section className={styles.main} aria-label="Changes">
          <header className={styles.head}>
            <h1>{changes.length ? `${changes.length} ${changes.length === 1 ? 'change' : 'changes'}` : 'All changes saved'}</h1>
            {changes.length > 0 && <span>{savedLine}</span>}
          </header>
          {!changes.length && <div className={styles.empty}>
            <Icon name="apply" size={32} /><h2>No pending changes</h2><p>Your configuration matches its saved version.</p>
          </div>}
          {groups.map(({ group, entries }, groupIndex) => <section className={styles.group} key={group.id} aria-label={group.label} style={group.hue ? { '--change-hue': group.hue } as CSSProperties : undefined}>
            <h2 className={styles.groupLabel}>{group.hue && <span className={styles.groupSwatch} aria-hidden="true" />}{group.label}<span className={styles.count}>{entries.length}</span></h2>
            {entries.map((change, index) => {
              const row = describeReviewChange(change, props.baseline, props.text, layers, props.family, t)
              const labelChange = change.displayNameChange
              const displayName = labelChange && describeReviewChange(labelChange, props.baseline, props.text, layers, props.family, t)
              const breadcrumb = reviewDestination(change, needsDeviceId(change.model, props.devices), props.family).trail.join(' › ')
              const details = displayName ? `; Display name: ${displayName.before} to ${displayName.after}` : ''
              const label = `Revert ${row.name}${row.modifier ? ` ${row.modifier.toLowerCase()}` : ''}`
              return <button key={change.id} type="button" className={styles.row} data-change-id={change.id} data-autofocus={(initialRow ? change.id === initialRow : groupIndex === 0 && index === 0) ? 'true' : undefined}
                data-hints={`A:Go to it;X:Revert;Y:Undo · redo;${changes.length ? 'MENU:Hold to save and make live;' : ''}B:Back`}
                data-caption={`${row.name}${row.modifier ? ` · ${row.modifier}` : ''} · ${row.before} → ${row.after}${details}`}
                aria-label={`${row.name}${row.modifier ? `, ${row.modifier}` : ''}: ${row.before} to ${row.after}${details}. ${breadcrumb}`}
                onClick={() => props.onGoTo?.(change)}>
                <span className={styles.what}>
                  {row.input ? <span className={styles.glyph}><InputGlyph command={row.input} family={props.family} size={24} /></span> : row.icon ? <span className={styles.glyph}><Icon name={row.icon} size={20} /></span> : null}
                  <span className={styles.name}><b>{inputContent(row.name)}</b><small className={styles.trail}>{breadcrumb}</small>{row.modifier && <small>{inputContent(row.modifier)}</small>}</span>
                </span>
                <span className={styles.fields}>
                  {[row, ...(displayName ? [displayName] : [])].map((field, index) => <span className={styles.values} key={index}>
                    {displayName && <small className={styles.fieldLabel}>{index === 0 ? 'Binding' : 'Display name'}</small>}
                    <s className={styles.before} data-unset={field.beforeUnset ? 'true' : undefined}>{inputContent(field.before)}</s>
                    <span className={styles.arrow} aria-hidden="true">→</span>
                    <b className={styles.after}>{inputContent(field.after)}</b>
                  </span>)}
                </span>
                <span className={styles.revert} role="button" tabIndex={-1} aria-label={label} data-nav-skip
                  onClick={event => { event.stopPropagation(); if (!props.disabled) props.onRevert(change) }}><span className={styles.revertKey} aria-hidden="true">X</span>Revert</span>
              </button>
            })}
          </section>)}
        </section>

        <aside ref={aside} className={styles.aside} aria-label="History">
          <h2 className={styles.groupLabel}>History</h2>
          <ol className={styles.timeline}>
            {shown.map((step, index) => <li key={index} data-latest={index === 0 ? 'true' : undefined}><span>{step.sentence}</span>{index === 0 && <small>{now - step.at < 60000 ? 'now' : ago(step.at, now)}</small>}</li>)}
            {!allHistory && steps.length > 4 && <li data-more=""><button type="button" className={styles.moreSteps} data-hints="A:Show them;B:Back" onClick={() => setAllHistory(true)}>{steps.length - 4} more</button></li>}
            {savedAt && <li data-saved="">{savedAt.kind === 'saved' ? 'Saved' : 'Opened'} {ago(savedAt.at, now)}</li>}
          </ol>
          <div className={styles.historyActions}>
            <button type="button" className={styles.hs} data-undo="" aria-disabled={props.disabled || !props.canUndo ? 'true' : undefined} data-reason={!props.canUndo ? 'Nothing to undo' : undefined}
              data-hints={props.canUndo ? 'A:Undo;B:Back' : 'B:Back'} aria-label="Undo" onClick={() => { if (!props.disabled && props.canUndo) props.onUndo() }}>
              <Icon name="undo" size={20} /><span><b>Undo</b><small>{props.canUndo ? steps[0]?.sentence ?? 'Last change' : 'Nothing to undo'}</small></span>
            </button>
            <button type="button" className={styles.hs} aria-disabled={props.disabled || !props.canRedo ? 'true' : undefined} data-reason={!props.canRedo ? 'Nothing to redo' : undefined}
              data-hints={props.canRedo ? 'A:Redo;B:Back' : 'B:Back'} aria-label="Redo" onClick={() => { if (!props.disabled && props.canRedo) props.onRedo() }}>
              <Icon name="redo" size={20} /><span><b>Redo</b><small>{redoSentence ?? 'Nothing to redo'}</small></span>
            </button>
            <span className={styles.spacer} />
            {changes.length > 0 && <><button type="button" className={`${styles.hs} ${styles.save}`} aria-disabled={props.disabled || !changes.length ? 'true' : undefined} data-reason={!changes.length ? 'No unsaved changes' : undefined}
              data-hints={changes.length ? 'A:Save and make live;B:Back' : 'B:Back'} onClick={() => { if (!props.disabled && changes.length) props.onApply() }}>
              <span className={styles.menuKey} aria-hidden="true"><Icon name="more" size={16} /></span><b>Save and make live</b>
            </button>
            <button type="button" className={`${styles.hs} ${styles.discard}`} aria-disabled={props.disabled || !changes.length ? 'true' : undefined} data-reason={!changes.length ? 'No unsaved changes' : undefined}
              data-hints={changes.length ? 'A:Discard;B:Back' : 'B:Back'} aria-label={`Discard all ${changes.length}`} onClick={() => { if (!props.disabled && changes.length) props.onRevertAll() }}>
              <Icon name="remove" size={20} /><span><b>Discard all {changes.length}</b><small>Back to the saved file</small></span>
            </button></>}
          </div>
        </aside>
      </div>
    </SubPage>
  )
}
