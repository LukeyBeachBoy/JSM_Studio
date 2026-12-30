import { inputDisplayName } from '../keymap/inputNames'
import type { ControllerVisualFamily } from './controllerStatus'
import { shiftEditor } from './shiftDirectory'
import { controllerModelLabel, type ConfigChange } from './configChanges'
import { aimParts, aimResponse, gyroRouteForKey, type GyroRoute } from './gyroRoutes'
import { inputPage, normalizePreviewInput } from './inputNavigation'
import { activatorTarget, overrideInput } from './layers'

type PadOrStick = { kind: 'fine'; page: 'joysticks' | 'touchpad'; group: string; side: 'left' | 'right' }
type Destination =
  | { kind: 'gyro'; route: GyroRoute }
  | PadOrStick
  | { kind: 'shift'; page: 'joysticks' | 'touchpad' | 'triggers'; side: 'left' | 'right'; trigger: string; zone?: string }
  | { kind: 'input'; command: string }
  | { kind: 'menu' | 'layer' | 'source' | 'timing' | 'lights' }

const groups = { speed: aimResponse, steadiness: 'Filters', direction: 'Direction', tilt: 'Tilt', rumble: 'Rumble' }
const parts = { ...aimParts, smoothing: 'Smoothing', adaptive: 'One Euro filter',
  snap: 'Angle snapping & braking', behaviour: 'Behaviour', angles: 'Angles', tuning: 'Tuning', orientation: 'Orientation',
  when: 'When tilt is on', holding: 'Mode shift', setup: 'Setup', deadzone: 'Deadzone & curve' }

function gyroTrail(route: GyroRoute): string[] {
  if (route.view === 'calibrate') return ['Recalibrate']
  if (route.view === 'when-on') return ['When is gyro on?']
  if (route.view !== 'fine-tune') return []
  const trail = ['Fine-tune', groups[route.group]]
  const sub = route.sub
  if (sub) {
    if (sub.view === 'stick') trail.push('Stick settings')
    else if (sub.view.includes('advanced')) trail.push('Advanced')
    if ('part' in sub && sub.part) trail.push(parts[sub.part])
  }
  return trail
}

// Keep the breadcrumb and the action together so a row always describes the destination it opens.
export function reviewDestination(change: ConfigChange, showDeviceId = true, family: ControllerVisualFamily = 'generic'): { trail: string[]; target: Destination } {
  const scope = [change.model ? controllerModelLabel(change.model, showDeviceId) : 'Shared layout', change.layerName ?? 'Default']
  const at = (trail: string[], target: Destination) => ({ trail: [...scope, ...trail], target })
  const key = change.key
  const source = () => at([change.after === undefined ? 'Saved configuration file' : 'Configuration file', key], { kind: 'source' })
  if (change.kind === 'menu') {
    if (change.after === undefined && change.menuField === 'menu') return source()
    const detail = ['name', 'deadzone'].includes(change.menuField ?? '') ? ['More'] : []
    return at(['Menus', change.menuName ?? 'Menu', ...detail], { kind: 'menu' })
  }
  if (change.kind === 'layer' && change.after !== undefined) return at(['Layers'], { kind: 'layer' })
  if (change.kind === 'property') return at(['Layers', change.property === 'name' ? 'Rename' : change.property === 'icon' ? 'Icon' : 'How it turns on'], { kind: 'layer' })
  // A layer switch ("# @layer-action !MISC6,RSR"): the button it is on (R4),
  // whatever has to be held or let go with it.
  const switchOn = key.match(/^#\s*@layer-action\s+(\S+)/i)?.[1]
  if (switchOn) {
    const target = activatorTarget(switchOn)
    return at([{ buttons: 'Buttons', triggers: 'Triggers', joysticks: 'Sticks', touchpad: 'Trackpads' }[inputPage(normalizePreviewInput(target))], 'Switch layer'], { kind: 'input', command: target })
  }
  if (change.kind === 'order') return at(['Layers'], { kind: 'layer' })
  if (change.kind !== 'entry' && change.kind !== 'controller') return source()
  const shift = key.match(/^(?:# @label )?(!?\w+),(\w+)$/)
  const editor = shift && shiftEditor(shift[2])
  if (shift && editor && change.after !== undefined && shift[1].replace(/^!/, '') !== shift[2]) {
    const { page, side } = editor
    const name = shift[1].replace(/^!/, '')
    const trigger = name === 'MISC2' ? 'Right pad click' : name === 'MISC3' ? 'Left pad click' : inputDisplayName(name, family)
    const label = { touchpad: 'pad', joysticks: 'stick', triggers: 'trigger' }[page]
    return at([{ touchpad: 'Trackpads', joysticks: 'Sticks', triggers: 'Triggers' }[page],
      (side === 'left' ? 'Left ' : 'Right ') + label, trigger + (shift[1].startsWith('!') ? ' released' : ' held')],
      { kind: 'shift', page, side, trigger: shift[1], zone: /^[LR]T\d+$/.test(shift[2]) ? shift[2] : undefined })
  }
  const setting = key.split(',').pop() ?? key
  const gyro = gyroRouteForKey(key)
  if (gyro && !key.startsWith('#')) {
    const base = gyroRouteForKey(setting)!
    const held = key !== setting
    const route = held ? { ...gyro, heldSetting: key } : gyro
    const trigger = key.slice(0, key.indexOf(','))
    const prefix = held ? [gyro.view === 'while-holding' ? 'When is gyro on?' : 'Fine-tune › Tilt', `Mode shift · ${inputDisplayName(trigger, family)}`] : []
    return at(['Gyro', ...prefix, ...gyroTrail(base), ...(/^GYRO_(CUTOFF_SPEED|CUTOFF_RECOVERY|STEADYING_FLOOR)$/.test(setting) ? [aimParts.steadying] : setting === 'GYRO_SENS' ? [aimParts.speeds] : [])], { kind: 'gyro', route })
  }
  const side = key.startsWith('LEFT') ? 'left' : 'right'
  const fine = (page: PadOrStick['page'], group: string, label: string) =>
    at([page === 'touchpad' ? 'Trackpads' : 'Sticks', (side === 'left' ? 'Left' : 'Right') + (page === 'touchpad' ? ' trackpad' : ' stick'), 'Fine-tune', label], { kind: 'fine', page, side, group })
  if (/^(LEFT|RIGHT)_TOUCHPAD_ROTATION$/.test(key)) return fine('touchpad', 'orientation', 'Orientation')
  if (/^(LEFT|RIGHT)_TOUCHPAD_SENS$|^TOUCHPAD_(MOVEMENT_THRESHOLD|REST_RADIUS|EDGE_REST_RADIUS|ACCELERATION)$/.test(key)) return fine('touchpad', 'speed', 'Sensitivity & acceleration')
  if (/^TOUCHPAD_(MIN_CUTOFF|SPEED_COEFF|D_CUTOFF|LIFT_SPEED)$/.test(key)) return fine('touchpad', 'smoothing', 'Smoothing')
  if (/^(LEFT|RIGHT)_TOUCHPAD_CLICK_THRESHOLD$|^TOUCHPAD_CLICK_DAMPEN(_THRESHOLD)?$/.test(key)) return fine('touchpad', 'click', 'Click')
  if (/^TOUCHPAD_TRACKBALL_/.test(key)) return fine('touchpad', 'glide', 'Momentum')
  if (/^STICK_(SENS|POWER)$/.test(key)) return fine('joysticks', 'speed', 'Speed')
  if (/^STICK_ACCELERATION_(RATE|CAP)$/.test(key)) return fine('joysticks', 'speedup', 'Acceleration')
  if (/^(LEFT|RIGHT)_(STICK_DEADZONE_(INNER|OUTER)|RING_MODE)$/.test(key)) return fine('joysticks', 'deadzone', 'Deadzones & ring')
  if (/^(TICK_TIME|HOLD_PRESS_TIME|DBL_PRESS_WINDOW|SIM_PRESS_WINDOW|TURBO_PERIOD)$/.test(key)) return at(['Buttons', 'Configuration timing'], { kind: 'timing' })
  if (!change.layerId && /^(LIGHT_BAR|LED_BRIGHTNESS)$/.test(key)) return at(['Layout', 'Controller light & sounds'], { kind: 'lights' })
  const labelKey = key.match(/^# @label (\S+)$/)?.[1]?.split('::')[0]
  const input = overrideInput(labelKey ?? key)
  if (input && (key === input || labelKey === input)) {
    const page = inputPage(normalizePreviewInput(input))
    const fields = labelKey ? ['Display name'] : change.displayNameChange ? ['Binding & display name'] : page === 'buttons' ? ['Binding'] : []
    return at([{ buttons: 'Buttons', triggers: 'Triggers', joysticks: 'Sticks', touchpad: 'Trackpads' }[page], ...fields], { kind: 'input', command: input })
  }
  return source()
}
