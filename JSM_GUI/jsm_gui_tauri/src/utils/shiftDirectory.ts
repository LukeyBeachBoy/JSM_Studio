import { BINDING_ALIASES } from './bindingAliases'
import { layerEntries } from './layers'
import { sharedShiftSetting, padModeshiftSettings, stickModeshiftSettings, triggerModeshiftSettings } from './modeshift'
import { isGyroModeshiftKey, TILT_MODESHIFT_KEYS } from './gyroSettingsScope'
import { describeShiftedInput } from './shiftedInputs'

const sides = ['left', 'right'] as const
const editors = sides.flatMap(side => {
  const name = side === 'left' ? 'LEFT' : 'RIGHT'
  const prefix = name[0]
  return [
    { side, page: 'touchpad' as const, input: name + '_PAD', keys: [...padModeshiftSettings(name), name + '_TOUCHPAD_MODE'], buttons: /^[LR]T([1-9]|1\d|2[0-5])$/ },
    { side, page: 'joysticks' as const, input: name + '_STICK', keys: [...stickModeshiftSettings(name), name + '_STICK_MODE'], buttons: /^[LR](UP|DOWN|LEFT|RIGHT|RING|3|TOUCH)$/ },
    { side, page: 'triggers' as const, input: 'Z' + prefix, keys: triggerModeshiftSettings(side), buttons: /^Z[LR](F|_MODE)?$/ },
  ]
})

// Shared tuning (e.g. STICK_SENS) cannot establish a side on its own.
export function shiftEditor(key: string) {
  if (sharedShiftSetting(key)) return undefined
  return editors.find(({ side, buttons, keys }) => {
    const letter = side === 'left' ? 'L' : 'R'
    return buttons.test(key) ? key.replace(/^Z/, '')[0] === letter
      : keys.includes(key) && (key.startsWith(side.toUpperCase() + '_') || /^(MISC[234]|TOUCH|[LR]M\d+)$/.test(key))
  })
}

type Surface = { layerId: string; layerName: string; text: string }
export function shiftDirectory(surfaces: Surface[]) {
  const groups = new Map<string, Omit<Surface, 'text'> & {
    trigger: string; input: string; editor?: ReturnType<typeof shiftEditor>; changes: [string, string][]
  }>()
  const base = layerEntries(surfaces[0]?.text ?? '')
  for (const { layerId, layerName, text } of surfaces) {
    for (const [key, value] of Object.entries(layerEntries(text))) {
      const match = /^(!?\w+),(\w+)$/.exec(key)
      if (!match || match[1].replace(/^!/, '') === match[2]) continue
      const [, trigger, setting] = match
      if (trigger.replace(/^!/, '') in BINDING_ALIASES) continue
      const editor = shiftEditor(setting)
      const input = editor?.input ?? (isGyroModeshiftKey(setting) ? 'GYRO'
        : /^(TILT_|MOTION_|LEAN_THRESHOLD|CONTROLLER_ORIENTATION|JOYCON_MOTION_MASK)/.test(setting) && TILT_MODESHIFT_KEYS.test(setting) ? 'Tilt' : '')
      if (!input) continue
      const id = JSON.stringify([layerId, trigger, input])
      if (!groups.has(id)) groups.set(id, { layerId, layerName, trigger, input, editor, changes: [] })
      groups.get(id)!.changes.push([setting, value])
    }
  }
  return [...groups.values()]
    .filter(row => !row.layerId || row.changes.some(([key, value]) => base[row.trigger + ',' + key] !== value))
    .sort((a, b) => a.input.localeCompare(b.input))
    .map(row => {
      const shape = row.changes.find(([key]) => key.endsWith('_GRID_SHAPE'))?.[1]
      const summary = shape === 'FOUR_WAY' ? 'Directional pad' : describeShiftedInput(row.input, row.changes, v => v).split(' · ')[0]
      return { ...row, summary }
    })
}
