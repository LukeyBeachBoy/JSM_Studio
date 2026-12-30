import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { RAW_BUTTONS } from '../../utils/controllerStatus'
import { activeOverlay } from '../../nav/activeOverlay'
import { padCurveSpeed, type TelemetryDevice, type TelemetryPadState } from '../../hooks/useTelemetry'
import type { ButtonDefinition } from '../../keymap/schema'
import { SubPage, FineTune, AdvancedParts, ModeCards, OpenRow, SegmentedRow, ValueRow, stepGroup, type FineTuneGroup } from '../ui/console'
import { SummaryRow } from '../ui/SummaryRow'
import { MenuPreview } from '../keymap/MenuPreview'
import { ScreenAreaPreview } from '../keymap/ScreenAreaPreview'
import { PAD_EVENT, padOwnedElsewhere, type PadEventDetail } from '../../nav/useControllerNavigation'
import { getKeymapValue, updateKeymapEntry } from '../../utils/keymap'
import { HAPTIC_EFFECT_CHOICES } from '../../utils/hapticBindings'
import { previewHaptic } from '../../utils/hapticPreview'
import { hasSeparatePadFeedback, padFeedbackPolicyChanges, padFeedbackValue } from '../../utils/padFeedback'
import { SMOOTHING_PRESETS, smoothingPreset, strengthWord } from '../../utils/mouseFeel'
import { TOUCHPAD_DUAL_STAGE_OPTIONS, TOUCH_STICK_AXIS_VALUES } from '../../utils/touchpadConfig'
import { MOUSE_AREA_FIT_OPTIONS, describeMouseArea } from '../../utils/mouseArea'
import { accelCurveSettleSpeed, accelSensitivityAt, normalizeAccelCurveLink, normalizeAccelCurveType, GYRO_ACCEL_DEFAULTS, TOUCHPAD_ACCEL_DEFAULTS, type AccelCurveParams } from '../../utils/accelCurve'
import { niceCeil } from '../../utils/niceNumbers'
import { isSet, Note, readNumber, readWord, SubHead, VisualPanel, writeChoice, writeKey, writeKeys } from '../sticks/shared'
import { FEEL_STRENGTHS, TOUCHPAD_ACCEL_PRESETS, near } from '../sticks/presets'
import { MoreModeArt, StickCardArt } from '../sticks/stickModes'
import { SHAPE_NAMES, padCardOf, padKey, padPrefix, type PadSide } from './padModes'
import type { PadConfig, TrackpadsPageProps } from './TrackpadsPage'
import { OrientationVisual } from './OrientationVisual'
import p4 from '../sticks/P4.module.css'
import styles from './Trackpads.module.css'

// Trackpads ▸ Fine-tune (console v2: TrackpadsFineTune, TrackpadsGlideClick,
// TrackpadsFineTuneMore, TrackpadsTouchClick, TrackpadsTouchStick,
// TrackpadsClick, TrackpadsFeel). The groups include Sensitivity, Smoothing, Momentum, Zones
// (with Layout, Touch and click and Touch stick parts on LB / RB), Click,
// Mouse area, Feel, and More (Touch, Click, While holding…, directions).
// The pad click threshold is per side. Mouse damping and filters are shared.

type Props = {
  page: TrackpadsPageProps
  pad: PadConfig
  name: string
  group: string
  onGroup: (group: string) => void
  onClose: () => void
  onDirections: () => void
  onHolding: () => void
  onOthers: () => void
  selected: ButtonDefinition | null
  stepRegion: () => void
}

const tryIt = { label: 'Try it', run: () => window.dispatchEvent(new Event('jsm:start-test')) }
const PARTS = [{ id: 'layout', label: 'Layout' }, { id: 'touch', label: 'Touch and click' }, { id: 'stick', label: 'Touch stick' }] as const
type PartId = typeof PARTS[number]['id']

const EFFECT_NAMES: Record<string, string> = { OFF: 'Off', TICK: 'Tick', CLICK: 'Click', TONE: 'Tone', RUMBLE: 'Rumble', SWEEP: 'Sweep', PULSE: 'Pulse', TAP: 'Tap' }

export function TrackpadFineTune(props: Props) {
  const { page, pad, name, onGroup, onClose } = props
  const [groupId, partFromRequest] = props.group.split(':')
  const [part, setPart] = useState<PartId>((partFromRequest as PartId) || 'layout')
  const [advanced, setAdvanced] = useState<string | null>(null)
  const text = page.readText
  const setText = page.setText
  const side = pad.side
  const P = padPrefix(side)
  const card = padCardOf(text, side)
  const isMouse = card === 'MOUSE'
  // A pad of zones has Layout and Touch and click; a touch stick has Touch and click and the stick.
  const zoneParts = PARTS.filter(item => card === 'TOUCH_STICK' ? item.id !== 'layout' : item.id !== 'stick')
  const zonePart: PartId = zoneParts.some(item => item.id === part) ? part : zoneParts[0].id
  const live = pad.live?.touched ? { x: pad.live.x, y: pad.live.y } : null

  // ---- Speed & curve
  const sens = readNumber(text, `${P}TOUCHPAD_SENS`, 1)
  const sensY = readNumber(text, `${P}TOUCHPAD_SENS`, sens, 1)
  const accel = page.accel?.values
  const link = normalizeAccelCurveLink(page.accel?.link)
  const minGain = accel?.minGain ?? TOUCHPAD_ACCEL_DEFAULTS.minGain
  const maxGain = accel?.maxGain ?? TOUCHPAD_ACCEL_DEFAULTS.maxGain
  const curveType = normalizeAccelCurveType(accel?.curve)
  const accelPreset = link === 'TOUCHPAD_USES_GYRO' ? 'gyro' : TOUCHPAD_ACCEL_PRESETS.find(item => (item.value === 'off' ? near(minGain, 1) && near(maxGain, 1) : item.curve === curveType && near(item.minGain, minGain) && near(item.maxGain, maxGain)))?.value ?? 'custom'
  const writeSens = (x: number, y?: number) => writeKey(setText, `${P}TOUCHPAD_SENS`, y === undefined || near(x, y) ? x : [x, y])
  const params = (preset?: typeof TOUCHPAD_ACCEL_PRESETS[number]): AccelCurveParams => ({
    curveType: preset?.curve ?? curveType, minSens: preset?.minGain ?? minGain, maxSens: preset?.maxGain ?? maxGain,
    minThreshold: preset?.minSpeed ?? accel?.minThreshold ?? TOUCHPAD_ACCEL_DEFAULTS.minThreshold, maxThreshold: preset?.maxSpeed ?? accel?.maxThreshold ?? TOUCHPAD_ACCEL_DEFAULTS.maxThreshold,
    naturalVHalf: accel?.naturalVHalf ?? TOUCHPAD_ACCEL_DEFAULTS.naturalVHalf, powerVRef: accel?.powerVRef ?? TOUCHPAD_ACCEL_DEFAULTS.powerVRef, powerExponent: accel?.powerExponent ?? TOUCHPAD_ACCEL_DEFAULTS.powerExponent,
    sigmoidMid: accel?.sigmoidMid ?? TOUCHPAD_ACCEL_DEFAULTS.sigmoidMid, sigmoidWidth: accel?.sigmoidWidth ?? TOUCHPAD_ACCEL_DEFAULTS.sigmoidWidth, jumpTau: accel?.jumpTau ?? TOUCHPAD_ACCEL_DEFAULTS.jumpTau,
    ...(!preset && link === 'TOUCHPAD_USES_GYRO' ? {
      curveType: normalizeAccelCurveType(readWord(text, 'ACCEL_CURVE')),
      minThreshold: readNumber(text, 'MIN_GYRO_THRESHOLD', 0), maxThreshold: readNumber(text, 'MAX_GYRO_THRESHOLD', 0),
      naturalVHalf: readNumber(text, 'ACCEL_NATURAL_VHALF', GYRO_ACCEL_DEFAULTS.naturalVHalf),
      powerVRef: readNumber(text, 'ACCEL_POWER_VREF', GYRO_ACCEL_DEFAULTS.powerVRef),
      powerExponent: readNumber(text, 'ACCEL_POWER_EXPONENT', GYRO_ACCEL_DEFAULTS.powerExponent),
      sigmoidMid: readNumber(text, 'ACCEL_SIGMOID_MID', GYRO_ACCEL_DEFAULTS.sigmoidMid),
      sigmoidWidth: readNumber(text, 'ACCEL_SIGMOID_WIDTH', GYRO_ACCEL_DEFAULTS.sigmoidWidth),
      jumpTau: readNumber(text, 'ACCEL_JUMP_TAU', GYRO_ACCEL_DEFAULTS.jumpTau),
      ownRange: { min: accel?.minThreshold ?? TOUCHPAD_ACCEL_DEFAULTS.minThreshold, max: accel?.maxThreshold ?? TOUCHPAD_ACCEL_DEFAULTS.maxThreshold },
    } : {}),
  })
  const previewSpeed = padCurveSpeed(page.liveDevice?.status, side === 'right' ? 'right' : 'left', sens, sensY)
  const status = page.liveDevice?.status
  const touch = side === 'right' ? status?.rightPad : status?.leftPad
  const velocity = side === 'right' ? status?.rightPadVelocity : status?.leftPadVelocity
  const touching = !!touch?.touched
  const contactKey = `${page.liveDevice?.handle}:${side}:${sens}:${sensY}`
  const peaks = useRef({ key: '', curve: 0, speed: 0 })
  if (!touching || peaks.current.key !== contactKey) peaks.current = { key: contactKey, curve: 0, speed: 0 }
  if (touching) {
    peaks.current.curve = Math.max(peaks.current.curve, previewSpeed ?? 0)
    if (velocity) peaks.current.speed = velocity.peakSpeed ?? Math.max(peaks.current.speed, Math.hypot(velocity.x, velocity.y))
  }
  const restRadius = readNumber(text, 'TOUCHPAD_REST_RADIUS', 0)
  const edgeRadius = readNumber(text, 'TOUCHPAD_EDGE_REST_RADIUS', 0)
  const lift = readNumber(text, 'TOUCHPAD_LIFT_SPEED', 150)
  const boost = readNumber(text, 'TOUCHPAD_ACCELERATION', 0)
  const movement = readNumber(text, 'TOUCHPAD_MOVEMENT_THRESHOLD', 0)
  const speedGroup: FineTuneGroup = {
    id: 'speed', label: 'Sensitivity & acceleration', title: 'Sensitivity & acceleration', description: 'How far the cursor goes for a swipe, and whether fast swipes go further.',
    status: !isMouse ? 'Used when this pad is a mouse' : `${isSet(text, `${P}TOUCHPAD_SENS`) ? `${sens.toFixed(2)}×` : 'Default speed'} · ${boost > 0 ? (accelPreset === 'off' ? 'Swipe boost' : 'Curve + boost') : accelPreset === 'off' ? 'acceleration off' : accelPreset === 'gyro' ? 'same curve as gyro' : `${accelPreset} acceleration`}`,
    changed: isSet(text, `${P}TOUCHPAD_SENS`, 'TOUCHPAD_ACCEL_MIN_GAIN', 'TOUCHPAD_ACCEL_MAX_GAIN', 'TOUCHPAD_ACCEL_CURVE', 'ACCEL_CURVE_LINK', 'TOUCHPAD_MOVEMENT_THRESHOLD', 'TOUCHPAD_REST_RADIUS', 'TOUCHPAD_EDGE_REST_RADIUS', 'TOUCHPAD_ACCELERATION'),
    content: <>
      {!isMouse && <Note>{name} isn’t set to Mouse, so these only apply once it is.</Note>}
      <ValueRow hero label="Sensitivity" setting={`${P}TOUCHPAD_SENS`} value={sens} min={0} max={10} step={0.05} fineStep={0.01} format={value => `${value.toFixed(2)}×`}
        caption="Set a separate vertical sensitivity under Advanced." onX={tryIt} onChange={value => writeSens(value, near(sens, sensY) ? undefined : sensY)} onReset={() => writeKey(setText, `${P}TOUCHPAD_SENS`, null)} />
      <SegmentedRow label="Acceleration curve" setting="TOUCHPAD_ACCEL_MAX_GAIN" value={accelPreset} onX={tryIt}
        options={[...TOUCHPAD_ACCEL_PRESETS.map(item => ({ value: item.value, label: item.label, caption: boost ? 'Swipe boost is on. Choose Off to use boost alone.' : item.value === 'off' ? 'No curve. For simple acceleration, use Swipe boost under Advanced.' : item.caption })), { value: 'gyro', label: 'Same as gyro', caption: 'Use the gyro’s curve shape.' }, { value: 'custom', label: 'Custom', caption: 'Edit your curve or add swipe boost under Advanced.' }]}
        onChange={value => {
          const found = TOUCHPAD_ACCEL_PRESETS.find(item => item.value === value)
          if (value === 'gyro') writeKeys(setText, { ACCEL_CURVE_LINK: 'TOUCHPAD_USES_GYRO' })
          else if (found) writeChoice(setText, { ACCEL_CURVE_LINK: link === 'TOUCHPAD_USES_GYRO' ? null : page.accel?.link ?? null, TOUCHPAD_ACCEL_CURVE: found.curve === 'LINEAR' ? null : found.curve, TOUCHPAD_ACCEL_MIN_GAIN: found.minGain === 1 ? null : found.minGain, TOUCHPAD_ACCEL_MAX_GAIN: found.maxGain === 1 ? null : found.maxGain }, { TOUCHPAD_ACCEL_CURVE: 'LINEAR', TOUCHPAD_ACCEL_MIN_GAIN: 1, TOUCHPAD_ACCEL_MAX_GAIN: 1 })
          else setAdvanced('curve')
        }} />
      <ValueRow label="Resting thumb radius" hint="After you touch down or pause, the cursor stays still until your thumb moves this far. The radius resets when you pause again." setting="TOUCHPAD_REST_RADIUS"
        value={restRadius} min={0} max={100} step={2} fineStep={1} format={value => value ? `${value} pad px` : 'Off'}
        onChange={value => writeKey(setText, 'TOUCHPAD_REST_RADIUS', value)} onReset={() => writeKey(setText, 'TOUCHPAD_REST_RADIUS', null)} />
      <ValueRow label="Edge resting radius" hint="Use a larger radius near the rim to prevent drift when you rest or lift your thumb. It fades to the normal radius toward the centre."
        setting="TOUCHPAD_EDGE_REST_RADIUS" value={edgeRadius} min={0} max={250} step={2} fineStep={1}
        format={v => !v ? 'Off' : `${v} pad px`}
        onChange={v => writeKey(setText, 'TOUCHPAD_EDGE_REST_RADIUS', v)} onReset={() => writeKey(setText, 'TOUCHPAD_EDGE_REST_RADIUS', null)} />
      {edgeRadius > 0 && edgeRadius <= restRadius && <Note>Set the edge radius above {restRadius} pad px for extra protection.</Note>}
      <ValueRow label="Movement threshold" hint="Minimum thumb speed throughout a swipe. Even past the radius, slower movement is ignored. Lower this for fine aiming." setting="TOUCHPAD_MOVEMENT_THRESHOLD" value={movement} min={0} max={2000} step={5} format={value => value === 0 ? 'Off' : `${value} pad px/s`}
        onChange={value => writeKey(setText, 'TOUCHPAD_MOVEMENT_THRESHOLD', value)} onReset={() => writeKey(setText, 'TOUCHPAD_MOVEMENT_THRESHOLD', null)} />
      <OpenRow label="Advanced" hint="Vertical sensitivity, swipe boost, custom curves and gyro linking" onOpen={() => setAdvanced('vertical')} />
    </>,
    visual: <AccelVisual boost={boost} touching={touching} peak={peaks.current.curve} padPeak={velocity ? peaks.current.speed : undefined}
      distance={touching ? velocity?.maxDistance : undefined} width={page.liveDevice?.touchpadWidth} speed={previewSpeed ?? null} current={params()} presets={TOUCHPAD_ACCEL_PRESETS.map(item => ({ label: item.label, params: params(item) }))} />,
  }

  // ---- Momentum and smoothing
  const decay = readNumber(text, 'TOUCHPAD_TRACKBALL_DECAY', 0)
  const minVelocity = readNumber(text, 'TOUCHPAD_TRACKBALL_MIN_VELOCITY', 200)
  const cutoff = readNumber(text, 'TOUCHPAD_MIN_CUTOFF', 6)
  const speedCoeff = readNumber(text, 'TOUCHPAD_SPEED_COEFF', 0.6)
  const dCutoff = readNumber(text, 'TOUCHPAD_D_CUTOFF', 15)
  const smoothing = cutoff === 0 ? 'off' : smoothingPreset(cutoff, speedCoeff)
  const glideGroup: FineTuneGroup = {
    id: 'glide', label: 'Momentum', title: 'Momentum', description: 'Let the cursor coast like a trackball after you lift your thumb.',
    status: decay > 0 ? `Coasts from ${minVelocity} px/s` : 'Off · stops on lift',
    changed: isSet(text, 'TOUCHPAD_TRACKBALL_DECAY', 'TOUCHPAD_TRACKBALL_MIN_VELOCITY'),
    content: <>
      <ValueRow hero label="Trackball decay" setting="TOUCHPAD_TRACKBALL_DECAY" value={decay} min={0} max={60} step={1} format={value => value === 0 ? 'Off' : `On · ${value}`}
        caption={decay === 0 ? 'Default. Off stops the cursor the moment you lift.' : 'Higher values end the coast sooner.'} onX={tryIt}
        onChange={value => writeKey(setText, 'TOUCHPAD_TRACKBALL_DECAY', value || null)} onReset={() => writeKey(setText, 'TOUCHPAD_TRACKBALL_DECAY', null)} />
      <ValueRow label="Trackball minimum velocity" hint="Used once coasting is on" setting="TOUCHPAD_TRACKBALL_MIN_VELOCITY" value={minVelocity} min={0} max={2000} step={25} fineStep={1} format={value => `${value} px/s`}
        disabled={decay === 0 ? 'Set a nonzero Trackball decay first.' : undefined}
        onChange={value => writeKey(setText, 'TOUCHPAD_TRACKBALL_MIN_VELOCITY', value)} onReset={() => writeKey(setText, 'TOUCHPAD_TRACKBALL_MIN_VELOCITY', null)} />
    </>,
    visual: <GlideVisual key={contactKey} decay={decay} minVelocity={minVelocity} touching={touching}
      speed={previewSpeed == null ? null : previewSpeed * swipeGain(previewSpeed, params(), boost)} />,
  }
  const smoothingGroup: FineTuneGroup = {
    id: 'smoothing', label: 'Smoothing', description: 'Reduce small shakes while keeping quick swipes responsive.',
    status: cutoff === 0 ? 'Off' : `${SMOOTHING_PRESETS.find(item => item.id === smoothing)?.label ?? 'Custom'} · ${cutoff} Hz`,
    changed: isSet(text, 'TOUCHPAD_LIFT_SPEED', 'TOUCHPAD_MIN_CUTOFF', 'TOUCHPAD_SPEED_COEFF', 'TOUCHPAD_D_CUTOFF'),
    content: <>
      <SegmentedRow label="One Euro smoothing" hint="Choose a preset or adjust the filter below." setting="TOUCHPAD_MIN_CUTOFF" value={smoothing}
        options={[...SMOOTHING_PRESETS.map(item => ({ value: item.id, label: item.label })), ...(smoothing === 'custom' ? [{ value: 'custom', label: 'Custom' }] : [])]}
        onChange={value => { const found = SMOOTHING_PRESETS.find(item => item.id === value); if (found) writeKeys(setText, { TOUCHPAD_MIN_CUTOFF: found.cutoff, TOUCHPAD_SPEED_COEFF: found.speed }) }}
        onReset={() => writeKeys(setText, { TOUCHPAD_MIN_CUTOFF: null, TOUCHPAD_SPEED_COEFF: null })} />
      <SubHead>{smoothing === 'custom' ? 'Custom smoothing' : `${SMOOTHING_PRESETS.find(item => item.id === smoothing)?.label} · detailed controls`}</SubHead>
      <ValueRow label="Minimum cutoff frequency" hint="Lower filters out more tiny shakes when pointing at small buttons, but makes slow movement trail your thumb" setting="TOUCHPAD_MIN_CUTOFF" value={cutoff} min={0} max={20} step={0.5} fineStep={0.1} format={value => `${value} Hz`}
        onChange={value => writeKey(setText, 'TOUCHPAD_MIN_CUTOFF', value)} onReset={() => writeKey(setText, 'TOUCHPAD_MIN_CUTOFF', null)} />
      <ValueRow label="Speed coefficient (beta)" hint="Raise this if quick swipes feel delayed; lower it if the pointer becomes shaky as you speed up" setting="TOUCHPAD_SPEED_COEFF" value={speedCoeff} min={0} max={5} step={0.05} fineStep={0.01}
        onChange={value => writeKey(setText, 'TOUCHPAD_SPEED_COEFF', value)} onReset={() => writeKey(setText, 'TOUCHPAD_SPEED_COEFF', null)} />
      <ValueRow label="Derivative cutoff frequency" hint="Higher notices a slow-to-fast swipe sooner; lower makes smoothing change more gradually if movement feels twitchy" setting="TOUCHPAD_D_CUTOFF" value={dCutoff} min={0.01} max={120} step={1} fineStep={0.1} format={value => `${value} Hz`}
        onChange={value => writeKey(setText, 'TOUCHPAD_D_CUTOFF', value)} onReset={() => writeKey(setText, 'TOUCHPAD_D_CUTOFF', null)} />
      {side !== 'single' && <ValueRow label="Lift-off guard" hint="When pressure drops as you lift, reduce drift below this pad speed, even without a click. Faster swipes pass through."
        setting="TOUCHPAD_LIFT_SPEED" value={lift} min={0} max={1000} step={10} format={v => v ? `${v} pad px/s` : 'Off'}
        onChange={v => writeKey(setText, 'TOUCHPAD_LIFT_SPEED', v)} onReset={() => writeKey(setText, 'TOUCHPAD_LIFT_SPEED', null)} />}
    </>,
    visual: <SmoothingVisual key={contactKey} touch={touch} cutoff={cutoff} beta={speedCoeff} derivative={dCutoff} />,
  }

  // ---- Zones (parts)
  const shape = readWord(text, padKey.gridShape(side)) || 'RECTANGLE'
  const size = (getKeymapValue(text, padKey.gridSize(side)) ?? '2 1').trim().split(/\s+/).map(Number)
  const cols = size[0] || 2
  const rowsCount = size[1] || 1
  const deadzone = readNumber(text, padKey.gridDeadzone(side), 0)
  const rotationKey = side === 'single' || page.modeShift ? null : `${P}TOUCHPAD_ROTATION`
  const rotation = rotationKey ? readNumber(text, rotationKey, 0) : 0
  const dualKey = `${P}TOUCHPAD_DUAL_STAGE_MODE`
  const dual = readWord(text, dualKey) || 'NO_SKIP'
  const skip = readNumber(text, 'TRIGGER_SKIP_DELAY', 150)
  const stickKey = `${P}TOUCH_STICK_MODE`
  const stickMode = readWord(text, stickKey)
  const zonesChanged = isSet(text, padKey.gridShape(side), padKey.gridSize(side), padKey.gridDeadzone(side), dualKey, stickKey, `${P}TOUCH_STICK_RADIUS`, `${P}TOUCH_DEADZONE_INNER`, `${P}TOUCH_RING_MODE`, `${P}TOUCH_STICK_AXIS`)
  const zoneCount = shape === 'FOUR_WAY' ? 4 : shape === 'EIGHT_WAY' ? 8 : cols * rowsCount
  const regionPrefix = side === 'left' ? 'LT' : side === 'right' ? 'RT' : 'T'
  const assignedZones = useMemo(() => card !== 'ZONES' ? [] : Array.from({ length: 25 }, (_, i) => i + 1).filter(index => {
    const binding = getKeymapValue(text, regionPrefix + index)?.trim()
    return binding && binding.toUpperCase() !== 'NONE'
  }), [text, card, regionPrefix])
  const hiddenCount = assignedZones.filter(index => index > zoneCount).length
  const sizeHint = hiddenCount
    ? `${hiddenCount} bound zone${hiddenCount === 1 ? ' is' : 's are'} hidden. Increase the size to restore ${hiddenCount === 1 ? 'it' : 'them'}.`
    : assignedZones.length ? 'A smaller layout hides higher-numbered zones and keeps their actions.' : ''
  const partStatus: Record<PartId, string> = {
    layout: `${SHAPE_NAMES[shape] ?? shape} · ${shape === 'RECTANGLE' ? `${cols} × ${rowsCount}` : `dead zone ${Math.round(deadzone * 100)}%`}`,
    touch: DUAL_CAPTIONS[dual] ?? TOUCHPAD_DUAL_STAGE_OPTIONS.find(option => option.value === dual)?.label ?? dual,
    stick: stickMode ? stickMode.replace(/_/g, ' ').toLowerCase() : 'Off · radius, ring, axis',
  }
  // Touch and click: how the pad's touch and click bindings share a press. Any mode with
  // those bindings uses it, so a mouse pad has it under Click and a pad of zones under Zones.
  const touchAndClick = (partHints?: string) => <>
        <ModeCards className={styles.touchModes} label="Touch and click" columns={2} value={dual} useLabel={() => 'Use this'} hints={partHints}
          options={TOUCHPAD_DUAL_STAGE_OPTIONS.map(option => ({ value: option.value, label: option.label, caption: DUAL_CAPTIONS[option.value], art: <DualStageArt mode={option.value} /> }))}
          onChange={value => writeKey(setText, dualKey, value === 'NO_SKIP' ? null : value)} />
        <Note>{DUAL_EXPLAIN[dual] ?? ''}</Note>
        <ValueRow label="Quick click window" hint="Shared with the triggers’ skip cards" setting="TRIGGER_SKIP_DELAY" value={skip} min={0} max={2000} step={10} fineStep={1} format={value => `${value} ms`} extraHints={partHints}
          onChange={value => writeKey(setText, 'TRIGGER_SKIP_DELAY', value)} onReset={() => writeKey(setText, 'TRIGGER_SKIP_DELAY', null)} />
  </>
  const zonesGroup: FineTuneGroup = {
    id: 'zones', label: 'Zones', title: 'Zones', description: `How the ${name.toLowerCase()} is split up, and how touching and pressing work together.`,
    status: `${zoneCount} zone${zoneCount === 1 ? '' : 's'} · ${partStatus.touch.toLowerCase()} · ${stickMode ? `touch stick ${partStatus.stick}` : 'no touch stick'}`, changed: zonesChanged,
    content: <ZoneParts part={zonePart} parts={zoneParts} onPart={setPart} status={partStatus}>
      {zonePart === 'layout' && <>
        <span className={p4.cardsLabel}>Shape</span>
        <ModeCards columns={4} value={shape} useLabel={option => `Use ${option.label}`} hints="LB/RB:Part"
          options={['RECTANGLE', 'FOUR_WAY', 'EIGHT_WAY', 'RADIAL'].map(value => ({ value, label: SHAPE_NAMES[value], art: <ShapeArt shape={value} /> }))}
          onChange={value => writeKey(setText, padKey.gridShape(side), value === 'RECTANGLE' ? null : value)} />
        <ValueRow label="Columns" hint={shape === 'FOUR_WAY' || shape === 'EIGHT_WAY' ? '4-way and 8-way always have their own zones. Used by Grid and Wheel.' : assignedZones.length ? `${zoneCount} ${zoneCount === 1 ? 'zone' : 'zones'} in this layout. Highest assigned zone is ${assignedZones[assignedZones.length - 1]}.` : 'Zones across the pad, up to five'} setting={padKey.gridSize(side)} value={cols} min={1} max={5} step={1}
          disabled={shape === 'FOUR_WAY' || shape === 'EIGHT_WAY' ? 'Used by Grid and Wheel only.' : undefined} extraHints="LB/RB:Part"
          onChange={value => writeKey(setText, padKey.gridSize(side), `${value} ${rowsCount}`)} onReset={() => writeKey(setText, padKey.gridSize(side), null)} />
        <ValueRow label="Rows" hint={sizeHint || (shape === 'RADIAL' ? 'Columns × rows is the number of slices' : 'Zones down the pad, up to five')} setting={padKey.gridSize(side)} value={rowsCount} min={1} max={5} step={1}
          disabled={shape === 'FOUR_WAY' || shape === 'EIGHT_WAY' ? 'Used by Grid and Wheel only.' : undefined} extraHints="LB/RB:Part"
          onChange={value => writeKey(setText, padKey.gridSize(side), `${cols} ${value}`)} />
        <ValueRow hero label="Centre dead zone" setting={padKey.gridDeadzone(side)} value={Math.round(deadzone * 100)} min={0} max={95} step={5} fineStep={1} format={value => `${value}%`} extraHints="LB/RB:Part"
          caption="A thumb resting in the middle presses nothing, so it can’t flicker between zones." disabled={shape === 'RECTANGLE' ? 'A grid has no middle ring. Pick 4-way, 8-way or Wheel.' : undefined}
          onChange={value => writeKey(setText, padKey.gridDeadzone(side), value ? Number((value / 100).toFixed(3)) : null)} onReset={() => writeKey(setText, padKey.gridDeadzone(side), null)} />
      </>}
      {zonePart === 'touch' && touchAndClick('LB/RB:Part')}
      {zonePart === 'stick' && <TouchStickPart page={page} pad={pad} onDirections={props.onDirections} />}
    </ZoneParts>,
    visual: zonePart === 'stick' ? <TouchStickVisual live={live} radius={readNumber(text, `${P}TOUCH_STICK_RADIUS`, 0)} />
      : <VisualPanel title={name} chip={live ? (props.selected ? 'touching' : 'live') : 'thumb off the pad'} caption={shape === 'RECTANGLE' ? 'Touch the pad to try it.' : 'The ring is the dead zone. Touch the pad to try it.'}>
        {pad.menu ? <MenuPreview menu={pad.menu} aspect={page.padAspect} fill selectedCommand={props.selected?.command ?? null} onSelect={page.onSelectRegion} livePoint={live} managedFocus /> : <p className={p4.note}>Bind a zone to draw the pad.</p>}
      </VisualPanel>,
  }

  // ---- Click
  const pressureKey = `${P}TOUCHPAD_CLICK_THRESHOLD`
  const clickAt = side === 'single' ? 0 : readNumber(text, pressureKey, 0)
  const feedback = (field: string) => padFeedbackValue(key => getKeymapValue(text, key) ?? undefined, side === 'right' ? 'RIGHT' : 'LEFT', field)
  const clickEffect = feedback('CLICK_HAPTIC_EFFECT').toUpperCase()
  const clickStrength = Number(feedback('CLICK_HAPTIC_INTENSITY')) || 0
  const dampen = readNumber(text, 'TOUCHPAD_CLICK_DAMPEN', 0)
  const gyroDampen = readNumber(text, 'GYRO_CLICK_DAMPEN', 0)
  const dampenAt = readNumber(text, 'TOUCHPAD_CLICK_DAMPEN_THRESHOLD', 0)
  const fit = pad.card.mouseAreaFit ?? 'STRETCH'
  const clickGroup: FineTuneGroup = {
    id: 'click', label: 'Click', title: 'Click', description: side === 'single' ? 'Keep your aim still as you click.' : `Set when the ${name.toLowerCase()} clicks and how touch and click work together.`,
    status: `${clickAt ? `Pressure ${clickAt.toFixed(3)}` : 'Hardware click'}${isMouse ? ` · ${Math.round(dampen * 100)}% damping` : ''}`,
    changed: isSet(text, pressureKey, 'GYRO_CLICK_DAMPEN', 'TOUCHPAD_CLICK_DAMPEN', 'TOUCHPAD_CLICK_DAMPEN_THRESHOLD'),
    content: <>
      {side !== 'single' && <ValueRow hero label="Click pressure" setting={pressureKey} value={clickAt} min={0} max={1} step={0.01} fineStep={0.001}
        format={v => v === 0 ? 'Hardware click' : v.toFixed(3)}
        caption="Lower pressure clicks sooner. Zero uses the hardware switch. Press the pad to feel the click without running its binding."
        onChange={v => writeKey(setText, pressureKey, v)} onReset={() => writeKey(setText, pressureKey, null)} />}
      {isMouse && <>
        <ValueRow hero={side === 'single'} label="Hold still while clicking" setting="TOUCHPAD_CLICK_DAMPEN" value={Math.round(dampen * 100)} min={0} max={100} step={5} fineStep={1} format={value => value === 0 ? 'Off' : `${value}%`}
          hint="Reduce trackpad motion as you press. 100% stops it." onChange={value => writeKey(setText, 'TOUCHPAD_CLICK_DAMPEN', value / 100)} onReset={() => writeKey(setText, 'TOUCHPAD_CLICK_DAMPEN', null)} />
        {!page.modeShift && <ValueRow label="Gyro click damping" setting="GYRO_CLICK_DAMPEN" value={Math.round(gyroDampen * 100)} min={0} max={100} step={5} fineStep={1}
          format={value => value === 0 ? 'Off' : `${value}%`} hint="Both pads use this gyro setting. Set both damping amounts to 100% to stop pad and gyro motion together."
          onChange={value => writeKey(setText, 'GYRO_CLICK_DAMPEN', value / 100)} onReset={() => writeKey(setText, 'GYRO_CLICK_DAMPEN', null)} />}
        <ValueRow label={dampen === 1 ? 'Fully still from' : 'Full damping from'} hint="Shared by pad and gyro. Choose At the click or set a pressure to start damping earlier." setting="TOUCHPAD_CLICK_DAMPEN_THRESHOLD" value={dampenAt} min={0} max={1} step={0.01} fineStep={0.001}
          format={value => value === 0 ? 'At the click' : `pressure ${value.toFixed(3)}`} disabled={dampen === 0 && !gyroDampen ? 'Enable trackpad or gyro damping first.' : undefined}
          onChange={value => writeKey(setText, 'TOUCHPAD_CLICK_DAMPEN_THRESHOLD', value)} onReset={() => writeKey(setText, 'TOUCHPAD_CLICK_DAMPEN_THRESHOLD', null)} />
      </>}
      <OpenRow label="Click haptics" value={clickStrength && clickEffect !== 'OFF' ? `${clickStrength}%` : 'Off'}
        hint="Choose the click effect and strength in Haptics." onOpen={() => onGroup('feel')} />
      {(card === 'MOUSE' || card === 'MOUSE_AREA') && touchAndClick()}
    </>,
    visual: <PressureVisual key={`${page.liveDevice?.handle}:${side}`} device={page.liveDevice} side={side}
      effect={clickEffect} intensity={clickStrength} pressure={status ? pad.pressure ?? null : null} clickAt={clickAt} dampenAt={isMouse && (dampen || gyroDampen) ? dampenAt : 0} />,
  }

  // ---- Mouse area
  const area = pad.card.mouseArea ?? null
  const areaGroup: FineTuneGroup = {
    id: 'area', label: 'Mouse area', title: 'Mouse area', description: 'The part of the screen the pad maps to, when the pad is set to Mouse area.',
    status: card === 'MOUSE_AREA' ? `${describeMouseArea(area)} · ${fit === 'STRETCH' ? 'stretched' : 'pad shape'}` : 'Used when this pad is a mouse area', changed: isSet(text, `${P}TOUCHPAD_AREA`, `${P}TOUCHPAD_AREA_FIT`),
    content: <>
      {card !== 'MOUSE_AREA' && <Note>{name} isn’t set to Mouse area, so these only apply once it is.</Note>}
      <OpenRow label="Screen area" hint={`Where the pad lands on screen · ${describeMouseArea(area)}`} value="Draw" onOpen={() => pad.card.onPickMouseArea?.()} hints="A:Draw on screen" />
      <SegmentedRow label="Pad fit" hint="How the pad’s proportions map to the screen area" setting={`${P}TOUCHPAD_AREA_FIT`} value={fit}
        options={MOUSE_AREA_FIT_OPTIONS.map(option => ({ value: option.value, label: option.value === 'STRETCH' ? 'Stretch to fill' : 'Keep pad shape' }))} onChange={value => pad.card.onMouseAreaFitChange?.(value)} />
    </>,
    visual: <VisualPanel title={`${name} is this box`} chip={live ? 'cursor follows your thumb' : undefined}><ScreenAreaPreview area={area} fit={fit} padAspect={page.padAspect} width={400} /></VisualPanel>,
  }

  // Pad coordinates are rotated before mouse, zones and touch-stick handling.
  // Keep this outside those mode-specific groups and preserve its non-shiftable scope.
  const orientationGroup: FineTuneGroup = {
    id: 'orientation', label: 'Orientation', title: 'Orientation',
    description: 'Rotate this pad to match the angle of your thumb. Applies to its mouse movement, zones and touch stick.',
    status: rotationKey ? `${rotation > 0 ? '+' : ''}${rotation}° · all pad modes` : page.modeShift ? 'Set on the normal pad' : 'Not supported on one-pad controllers',
    changed: rotationKey ? isSet(text, rotationKey) : false,
    content: <ValueRow label="Pad rotation" hint="Shared by every mode shift on this pad" setting={rotationKey ?? undefined}
      value={rotation} min={-180} max={180} step={5} fineStep={0.5} format={value => `${value > 0 ? '+' : ''}${value}°`}
      disabled={rotationKey ? undefined : page.modeShift ? 'Pad rotation is a controller setting shared by every mode shift. Adjust it on the normal pad.' : 'A one-pad controller’s pad can’t be turned.'}
      onChange={value => rotationKey && writeKey(setText, rotationKey, value || null)} onReset={() => rotationKey && writeKey(setText, rotationKey, null)} />,
    visual: <OrientationVisual side={side} name={name} rotation={rotationKey ? rotation : page.liveDevice?.status?.[side === 'left' ? 'leftPad' : 'rightPad']?.rotation ?? 0} status={page.liveDevice?.status} />,
  }

  // ---- Feel
  const feelGroup = feelGroupFor(page, pad, name)

  // ---- Bindings and mode shifts (stable id for existing entry requests)
  const moreGroup: FineTuneGroup = {
    id: 'more', label: page.modeShift ? 'Bindings' : 'Bindings & shifts', title: page.modeShift ? 'Bindings' : 'Bindings & shifts', description: 'The pad’s own touch and click bindings, and changes while another button is held.',
    status: [!page.modeShift && 'Mode shifts', pad.touch && `Touch ${page.describe(pad.touch.command).binding || 'Unbound'}`, pad.click && `Click ${page.describe(pad.click.command).binding || 'Unbound'}`].filter(Boolean).join(' · ') || 'While holding…',
    content: <>
      {pad.touch && <div>{page.renderButton(pad.touch, { label: 'Touch', subtitle: 'Your thumb on the pad', modeshifts: true })}</div>}
      {pad.click && <div>{page.renderButton(pad.click, { label: 'Click', subtitle: 'Pressing the pad in', modeshifts: true })}</div>}
      {!page.modeShift && <OpenRow label="Mode shift" hint="Hold another button to change this pad" onOpen={props.onHolding} />}
      <OpenRow label="Touch-stick directions" hint="Shared by every touch stick" onOpen={props.onDirections} />
      {pad.other?.length ? <OpenRow label="Other controller types" hint={`${pad.other.length} bindings for inputs this pad doesn’t have`} onOpen={props.onOthers} /> : null}
    </>,
  }

  // Only what the pad's current mode uses: a pad set to Mouse has no zones, a pad of zones has no speed.
  const pressureGroups = side === 'single' ? [] : [clickGroup]
  const groups = {
    MOUSE: [speedGroup, smoothingGroup, glideGroup, clickGroup, orientationGroup, feelGroup, moreGroup],
    MOUSE_AREA: [areaGroup, clickGroup, orientationGroup, feelGroup, moreGroup],
    ZONES: [zonesGroup, ...pressureGroups, orientationGroup, feelGroup, moreGroup],
    TOUCH_STICK: [zonesGroup, ...pressureGroups, orientationGroup, feelGroup, moreGroup],
  }[card as 'MOUSE' | 'MOUSE_AREA' | 'ZONES' | 'TOUCH_STICK'] ?? [...pressureGroups, orientationGroup, feelGroup, moreGroup]
  const active = groups.some(item => item.id === groupId) ? groupId : groups[0].id
  const shared = active === 'orientation' ? 'Orientation belongs to this pad across its modes and mode shifts. Adjust it on the normal pad.'
    : page.modeShift ? `Changes apply while ${page.modeShift.label}.`
    : active === 'click' && isMouse && side !== 'single' ? 'Both pads share damping.'
    : active === 'speed' && side !== 'single' ? 'Both pads share the curve and thresholds.'
    : side !== 'single' && ['glide', 'smoothing'].includes(active) ? 'These settings apply to both pads.'
    : active === 'feel' ? 'Each pad can have its own haptics, or share them.' : undefined

  return (
    <>
      <SubPage open onClose={onClose} trail={['Trackpads', name]} title={page.modeShift ? `Fine-tune · ${page.modeShift.label}` : 'Fine-tune'} stepLabel="Group" backLabel="Back to Trackpads"
        onStep={direction => onGroup(stepGroup(groups, active, direction))}
        where={`Trackpads · ${name} · Fine-tune · ${groups.find(item => item.id === active)?.label ?? ''}${active === 'zones' ? ` · ${PARTS.find(item => item.id === zonePart)?.label}` : ''}`}>
        <div data-trackpad-fine-tune-page={side} data-pad-haptics={active === 'feel' || undefined} data-pad-preview={['speed', 'glide', 'smoothing', 'click'].includes(active) || undefined}>
          <FineTune groups={groups} active={active} onActive={onGroup} railNote={shared} />
        </div>
      </SubPage>
      <SubPage open={advanced !== null} onClose={() => setAdvanced(null)} trail={['Trackpads', name, 'Fine-tune']} title="Advanced" stepLabel="Part" backLabel="Back to Fine-tune"
        onStep={direction => setAdvanced(value => stepGroup([{ id: 'vertical' }, { id: 'curve' }], value ?? 'vertical', direction))}>
        <AdvancedParts active={advanced ?? 'vertical'} onActive={setAdvanced} parts={[
          { id: 'vertical', eyebrow: 'Sensitivity & acceleration', title: 'Vertical sensitivity', description: 'Set how far up and down swipes move the cursor compared with sideways swipes.',
            content: <>
              <SummaryRow label="Separate vertical sensitivity" hint={near(sens, sensY) ? 'Same as left/right' : 'Its own speed'} setting={`${P}TOUCHPAD_SENS`} toggle={{ on: !near(sens, sensY), onChange: on => writeSens(sens, on ? Number((sens * 0.8).toFixed(2)) : undefined) }} />
              {!near(sens, sensY) && <ValueRow label="Vertical sensitivity" setting={`${P}TOUCHPAD_SENS`} value={sensY} min={0} max={10} step={0.05} fineStep={0.01} format={value => `${value.toFixed(2)}×`} onChange={value => writeSens(sens, value)} />}
            </> },
          { id: 'curve', eyebrow: 'Sensitivity & acceleration', title: 'Acceleration', description: 'Use swipe boost alone with the curve off, or combine them. The curve applies first.',
            content: <>
              <ValueRow label="Swipe boost" hint="Faster swipes travel up to 4× farther. Raise this to reach that limit sooner." setting="TOUCHPAD_ACCELERATION" value={boost} min={0} max={10} step={0.1} fineStep={0.01}
                format={v => v === 0 ? 'Off' : v.toFixed(2)} onChange={v => writeKey(setText, 'TOUCHPAD_ACCELERATION', v)} onReset={() => writeKey(setText, 'TOUCHPAD_ACCELERATION', null)} />
              <OpenRow label="Edit the curve" hint="Curve type, speed range, start and top gain, curve shape" value={accelPreset === 'off' ? 'Off' : curveType.toLowerCase()} onOpen={() => window.dispatchEvent(new CustomEvent('jsm:accel-curve', { detail: 'touchpad' }))} />
              <SummaryRow label="Link gyro to trackpad curve" hint="The gyro borrows the trackpad’s curve shape" setting="ACCEL_CURVE_LINK"
                toggle={{ on: link === 'GYRO_USES_TOUCHPAD', onChange: on => writeKey(setText, 'ACCEL_CURVE_LINK', on ? 'GYRO_USES_TOUCHPAD' : null) }} />
              <SummaryRow label="Link trackpad to gyro curve" hint="The trackpad borrows the gyro’s curve shape" setting="ACCEL_CURVE_LINK"
                toggle={{ on: link === 'TOUCHPAD_USES_GYRO', onChange: on => writeKey(setText, 'ACCEL_CURVE_LINK', on ? 'TOUCHPAD_USES_GYRO' : null) }} />
            </> },
        ]} />
      </SubPage>
    </>
  )
}

/** The Zones group's part strip: LB / RB step Layout, Touch and click, Touch stick. */
function ZoneParts({ part, parts, onPart, status, children }: { part: PartId; parts: readonly (typeof PARTS)[number][]; onPart: (part: PartId) => void; status: Record<PartId, string>; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const latest = useRef({ part, onPart, parts })
  latest.current = { part, onPart, parts }
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const onPad = (event: Event) => {
      const { button } = (event as CustomEvent<PadEventDetail>).detail
      if (button !== 'LB' && button !== 'RB') return
      event.preventDefault()
      const list = latest.current.parts
      const index = list.findIndex(item => item.id === latest.current.part)
      latest.current.onPart(list[(index + (button === 'LB' ? -1 : 1) + list.length) % list.length].id)
    }
    node.addEventListener(PAD_EVENT, onPad)
    return () => node.removeEventListener(PAD_EVENT, onPad)
  }, [])
  // A new part puts focus on its chosen card, or its first setting.
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    requestAnimationFrame(() => {
      const node = ref.current
      if (!node) return
      ;(node.querySelector<HTMLElement>('[role="radio"][data-current="true"]') ?? node.querySelector<HTMLElement>('button:not([disabled]), [tabindex="0"]'))?.focus({ preventScroll: true })
    })
  }, [part])
  return (
    <div ref={ref} className={styles.parts} data-zone-part={part}>
      <div className={styles.partStrip} role="tablist" aria-label="Part">
        <span className={styles.partKey} aria-hidden="true">LB</span>
        {parts.map(item => (
          <div key={item.id} role="tab" aria-selected={item.id === part} className={styles.part} data-current={item.id === part ? 'true' : undefined} onClick={() => onPart(item.id)}>
            <b>{item.label}</b><span>{status[item.id]}</span>
          </div>
        ))}
        <span className={styles.partKey} aria-hidden="true">RB</span>
      </div>
      {children}
    </div>
  )
}

const DUAL_CAPTIONS: Record<string, string> = {
  NO_FULL: 'Pressing in adds nothing', NO_SKIP: 'Both fire', NO_SKIP_EXCLUSIVE: 'Touch first; a click takes over', MUST_SKIP: 'Click in time for click alone',
  MUST_SKIP_R: 'A quick click swaps to click', MAY_SKIP: 'Touch waits; a later click still adds', MAY_SKIP_R: 'Quick click swaps; a later one adds',
}
const DUAL_EXPLAIN: Record<string, string> = {
  NO_FULL: 'Only touch fires; pressing the pad in adds nothing.', NO_SKIP: 'Touch fires as you land; pressing in adds the click on top.',
  NO_SKIP_EXCLUSIVE: 'Touch fires first; once you press in, the click takes over.', MUST_SKIP: 'Touch waits a moment. Press in before it starts and only the click fires; otherwise only touch.',
  MAY_SKIP: 'Touch waits a moment. Press in before it starts and only the click fires. After it starts, a click fires as well.', MUST_SKIP_R: 'Touch fires at once; a quick click swaps it for the click.',
  MAY_SKIP_R: 'Touch fires at once; a quick click swaps it, a later click adds on.',
}

/** A timeline picture per touch/click behaviour: quick and slow press, touch and click lanes. */
function DualStageArt({ mode }: { mode: string }) {
  const lane = (y: number, from: number, to: number, color: string, dashed = false) => to > from ? <rect x={from} y={y} width={to - from} height="6" rx="3" fill={dashed ? 'none' : color} stroke={color} strokeDasharray={dashed ? '3 2' : undefined} /> : null
  const touchQuick = mode === 'MUST_SKIP' || mode === 'MAY_SKIP' ? [0, 0] : mode === 'MUST_SKIP_R' || mode === 'MAY_SKIP_R' ? [10, 22] : mode === 'NO_SKIP_EXCLUSIVE' ? [10, 24] : [10, 50]
  const clickQuick = mode === 'NO_FULL' ? [0, 0] : [24, 50]
  const touchSlow = mode === 'MUST_SKIP' || mode === 'MAY_SKIP' ? [76, 110] : [62, 110]
  const clickSlow = mode === 'NO_FULL' || mode === 'MUST_SKIP' || mode === 'MUST_SKIP_R' ? [0, 0] : [92, 110]
  // Two labelled bars (Touch, Click) for a quick press and a slow one, at a size that reads on a card.
  const shift = (range: number[]) => range.map(v => 30 + v * 0.75)
  const tq = shift(touchQuick), ts = shift(touchSlow), cq = shift(clickQuick), cs = shift(clickSlow)
  return (
    <svg viewBox="0 0 120 50" aria-hidden="true">
      <text x="34" y="9" fill="#808c99" fontSize="9">Quick</text><text x="80" y="9" fill="#808c99" fontSize="9">Slow</text>
      <text x="2" y="22" fill="var(--accent)" fontSize="9" fontWeight="600">Touch</text>
      <text x="2" y="38" fill="#e3eaf1" fontSize="9" fontWeight="600">Click</text>
      {mode === 'MUST_SKIP' || mode === 'MAY_SKIP' ? lane(16, 30 + 62 * 0.75, 30 + 76 * 0.75, '#aebbc8', true) : null}
      {lane(16, tq[0], tq[1], 'var(--accent)')}{lane(16, ts[0], ts[1], 'var(--accent)')}
      {lane(32, cq[0], cq[1], '#e3eaf1')}{lane(32, cs[0], cs[1], '#e3eaf1')}
      <path d="M75 12 V44" stroke="rgba(255,255,255,.1)" />
    </svg>
  )
}

function ShapeArt({ shape }: { shape: string }) {
  return (
    <svg viewBox="0 0 80 60" aria-hidden="true">
      <rect x="14" y="4" width="52" height="52" rx="6" fill="rgba(8,12,18,.72)" stroke="rgba(255,255,255,.16)" />
      {shape === 'RECTANGLE' && <path d="M31 4 V56 M48 4 V56 M14 21 H66 M14 38 H66" stroke="rgba(255,255,255,.18)" />}
      {shape === 'FOUR_WAY' && <><path d="M14 4 L40 30 L66 4 Z" fill="color-mix(in srgb, var(--accent) 90%, transparent)" /><path d="M14 56 L66 4 M14 4 L66 56" stroke="rgba(255,255,255,.18)" /><circle cx="40" cy="30" r="6" fill="#0e1419" stroke="rgba(255,255,255,.2)" /></>}
      {shape === 'EIGHT_WAY' && <><path d="M14 56 L66 4 M14 4 L66 56 M40 4 V56 M14 30 H66" stroke="rgba(255,255,255,.18)" /><circle cx="40" cy="30" r="6" fill="#0e1419" stroke="rgba(255,255,255,.2)" /></>}
      {shape === 'RADIAL' && <><circle cx="40" cy="30" r="22" fill="none" stroke="rgba(255,255,255,.18)" /><path d="M40 8 V52 M18 30 H62 M24 14 L56 46 M56 14 L24 46" stroke="rgba(255,255,255,.12)" /><circle cx="40" cy="30" r="7" fill="#0e1419" stroke="rgba(255,255,255,.2)" /></>}
    </svg>
  )
}

/** Zones ▸ Touch stick (TrackpadsTouchStick). */
function TouchStickPart({ page, pad, onDirections }: { page: TrackpadsPageProps; pad: PadConfig; onDirections: () => void }) {
  const P = padPrefix(pad.side)
  const text = page.readText
  const mode = readWord(text, `${P}TOUCH_STICK_MODE`)
  const [moreOpen, setMoreOpen] = useState(false)
  const value = !mode ? 'OFF' : mode === 'NO_MOUSE' ? 'NO_MOUSE' : mode === 'AIM' || mode === 'HYBRID_AIM' ? 'AIM' : mode === 'FLICK' || mode === 'FLICK_ONLY' || mode === 'ROTATE_ONLY' ? 'FLICK' : 'MORE'
  const write = (next: string | null) => writeKey(page.setText, `${P}TOUCH_STICK_MODE`, next)
  const axis = readWord(text, `${P}TOUCH_STICK_AXIS`) || 'STANDARD'
  const ring = readWord(text, `${P}TOUCH_RING_MODE`)
  const yHint = 'Y:Bind directions;LB/RB:Part'
  const moreModes = ['MOUSE_RING', 'MOUSE_AREA', 'SCROLL_WHEEL', 'LEFT_STICK', 'RIGHT_STICK', 'INNER_RING', 'OUTER_RING', 'HYBRID_AIM', 'FLICK_ONLY', 'ROTATE_ONLY']
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const onPad = (event: Event) => { if ((event as CustomEvent<PadEventDetail>).detail.button === 'Y' && !event.defaultPrevented) { event.preventDefault(); onDirections() } }
    node.addEventListener(PAD_EVENT, onPad)
    return () => node.removeEventListener(PAD_EVENT, onPad)
  }, [onDirections])
  return (
    <div ref={ref} className={p4.bindRows} data-touch-stick-part="">
      <span className={p4.cardsLabel}>Dragging acts as</span>
      <ModeCards columns={5} value={value} hints={yHint}
        options={[{ value: 'OFF', label: 'Off', art: <PadOffArt /> }, { value: 'NO_MOUSE', label: 'Directions you bind', art: <StickCardArt card="MOVING" /> }, { value: 'AIM', label: 'Mouse aim', art: <StickCardArt card="LOOK" /> }, { value: 'FLICK', label: 'Flick stick', art: <StickCardArt card="FLICK" /> }]}
        more={{ label: value === 'MORE' ? mode.replace(/_/g, ' ').toLowerCase() : 'More touch-stick modes', caption: 'Mouse ring, mouse area, scroll wheel, gamepad sticks', count: moreModes.length, current: value === 'MORE', onOpen: () => setMoreOpen(open => !open) }}
        onChange={next => write(next === 'OFF' ? null : next === 'AIM' && (mode === 'HYBRID_AIM') ? mode : next === 'FLICK' && /FLICK_ONLY|ROTATE_ONLY/.test(mode) ? mode : next)} />
      {moreOpen && <ModeCards columns={5} value={mode} hints={yHint} useLabel={option => `Use ${option.label}`}
        options={moreModes.map(item => ({ value: item, label: item.replace(/_/g, ' ').toLowerCase().replace(/^./, letter => letter.toUpperCase()), art: <MoreModeArt entry={item === 'INNER_RING' || item === 'OUTER_RING' ? 'RINGS' : item === 'LEFT_STICK' || item === 'RIGHT_STICK' ? 'ANGLE' : item as 'MOUSE_RING'} /> }))}
        onChange={write} />}
      <ValueRow hero label="Touch stick radius" hint="How far you drag for a full push. The dashed circle grows with it." setting={`${P}TOUCH_STICK_RADIUS`} value={readNumber(text, `${P}TOUCH_STICK_RADIUS`, 0)} min={0} max={2000} step={10} fineStep={1}
        format={v => v === 0 ? 'Default' : `${v}`} extraHints={yHint} disabled={mode ? undefined : 'Pick what dragging acts as first.'}
        onChange={v => writeKey(page.setText, `${P}TOUCH_STICK_RADIUS`, v || null)} onReset={() => writeKey(page.setText, `${P}TOUCH_STICK_RADIUS`, null)} />
      <ValueRow label="Touch stick inner deadzone" hint="The middle that sends nothing" setting={`${P}TOUCH_DEADZONE_INNER`} value={readNumber(text, `${P}TOUCH_DEADZONE_INNER`, 0)} min={0} max={500} step={5} fineStep={1}
        format={v => v === 0 ? 'Default' : `${v}`} extraHints={yHint} disabled={mode ? undefined : 'Pick what dragging acts as first.'}
        onChange={v => writeKey(page.setText, `${P}TOUCH_DEADZONE_INNER`, v || null)} onReset={() => writeKey(page.setText, `${P}TOUCH_DEADZONE_INNER`, null)} />
      <SegmentedRow label="Ring" hint="When the ring binding is held" setting={`${P}TOUCH_RING_MODE`} value={ring || 'DEFAULT'} extraHints={yHint}
        options={[{ value: 'DEFAULT', label: 'Default' }, { value: 'INNER', label: 'Inner' }, { value: 'OUTER', label: 'Outer' }]}
        onChange={v => writeKey(page.setText, `${P}TOUCH_RING_MODE`, v === 'DEFAULT' ? null : v)} />
      <SegmentedRow label="Direction" hint="Flip up and down or left and right" setting={`${P}TOUCH_STICK_AXIS`} value={axis} extraHints={yHint}
        options={TOUCH_STICK_AXIS_VALUES.map(v => ({ value: v, label: v === 'STANDARD' ? 'Normal' : v === 'INVERTED' ? 'Flip both' : v === 'X_INVERTED' ? 'Flip left-right' : 'Flip up-down' }))}
        onChange={v => writeKey(page.setText, `${P}TOUCH_STICK_AXIS`, v === 'STANDARD' ? null : v)} />
      <OpenRow label="Bind directions" hint="Up, down, left, right and ring · shared by every touch stick" onOpen={onDirections} hints="A:Open;LB/RB:Part" />
      <Note>Sensitivity, acceleration and flick settings are shared with the sticks: Sticks ▸ Fine-tune.</Note>
    </div>
  )
}

const PadOffArt = () => <svg viewBox="0 0 120 90" aria-hidden="true"><rect x="34" y="18" width="52" height="52" rx="8" fill="rgba(8,12,18,.72)" stroke="rgba(255,255,255,.16)" /><path d="M42 62 L78 26" stroke="#aebbc8" strokeWidth="2" /></svg>

function TouchStickVisual({ live, radius }: { live: { x: number; y: number } | null; radius: number }) {
  const r = 60 + Math.min(60, radius / 20)
  return (
    <VisualPanel title="Pad as a stick" chip={live ? 'dragging' : 'thumb off the pad'} caption="Where you land is the centre; the dashed circle is a full push.">
      <svg viewBox="0 0 300 260" role="img" aria-label="Touch stick">
        <rect x="20" y="10" width="260" height="240" rx="18" fill="rgba(8,12,18,.72)" stroke="rgba(255,255,255,.16)" />
        <circle cx="150" cy="130" r={r} fill="none" stroke="#aebbc8" strokeDasharray="4 4" />
        <circle cx="150" cy="130" r="4" fill="#aebbc8" />
        {live && <><path d={`M150 130 L${150 + live.x * 120} ${130 + live.y * 110}`} stroke="var(--accent)" strokeWidth="2" /><circle cx={150 + live.x * 120} cy={130 + live.y * 110} r="9" fill="#a6d65a" stroke="#e3eaf1" strokeWidth="2" /></>}
      </svg>
    </VisualPanel>
  )
}

// Replay the One Euro position filter at preview cadence, in normalized pad units.
function SmoothingVisual({ touch, cutoff, beta, derivative }: { touch?: TelemetryPadState; cutoff: number; beta: number; derivative: number }) {
  const trail = useRef<{ x: number; y: number; time: number; packet: TelemetryPadState }[]>([])
  const now = performance.now()
  if (!touch?.touched) trail.current = []
  else if (trail.current[trail.current.length - 1]?.packet !== touch) {
    trail.current.push({ x: touch.x, y: touch.y, time: now, packet: touch })
    trail.current = trail.current.filter(p => now - p.time < 1000)
  }
  const points = trail.current
  let dx = 0, dy = 0
  let x = points[0]?.x ?? 0, y = points[0]?.y ?? 0
  const xy = (a: number, b: number) => `${150 + a * 113},${125 + b * 113}`
  const raw = points.map(p => xy(p.x, p.y)).join(' ')
  const filtered = points.map((p, i) => {
    if (!i || !cutoff) return xy(p.x, p.y)
    const prev = points[i - 1]
    const dt = Math.max(.001, (p.time - prev.time) / 1000)
    const alpha = (hz: number) => 1 - 1 / (1 + 2 * Math.PI * hz * dt)
    dx += alpha(derivative) * ((p.x - prev.x) / (2 * dt) - dx)
    dy += alpha(derivative) * ((p.y - prev.y) / (2 * dt) - dy)
    x += alpha(cutoff + beta * Math.abs(dx)) * (p.x - x)
    y += alpha(cutoff + beta * Math.abs(dy)) * (p.y - y)
    return xy(x, y)
  }).join(' ')
  return (
    <VisualPanel title="Thumb movement" chip={!touch ? 'No input' : touch.touched ? 'Touching' : 'Swipe to preview'}
      caption="The dashed line follows your thumb. The solid line estimates the filtered path from the latest second of samples.">
      <svg viewBox="0 0 300 250" role="img" aria-label="Raw and smoothed thumb paths">
        <rect x="30" y="5" width="240" height="240" rx="18" stroke="var(--line-2)" fill="none" />
        <polyline points={raw} fill="none" stroke="var(--text-2)" strokeWidth="2" strokeDasharray="4 3" />
        <polyline points={filtered} fill="none" stroke="var(--accent)" strokeWidth="2" />
        {touch?.touched && <circle cx={150 + touch.x * 113} cy={125 + touch.y * 113} r="5" fill="var(--telemetry)" />}
      </svg>
    </VisualPanel>
  )
}

// TouchMousePipeline::accelerate applies a second gain after the curve.
function swipeGain(speed: number, curve: AccelCurveParams, boost: number) {
  const gain = accelSensitivityAt(speed, curve)
  return gain * Math.min(4, 1 + Math.max(0, boost) * speed * gain * .003)
}

function AccelVisual({ boost, speed, current, presets, peak, padPeak, distance, width, touching }: {
  boost: number; peak: number; padPeak?: number; distance?: number; width?: number; touching: boolean
  speed: number | null; current: AccelCurveParams; presets: { label: string; params: AccelCurveParams }[] }) {
  const all = [current, ...presets.map(preset => preset.params)]
  const top = niceCeil(Math.max(3000, ...all.map(params => accelCurveSettleSpeed(params) * 1.1)))
  const maxGain = Math.max(1, ...all.flatMap(params => [params.minSens, params.maxSens]), Math.max(current.minSens, current.maxSens) * (boost > 0 ? 4 : 1)) * 1.1
  const path = (p: AccelCurveParams) => Array.from({ length: 61 }, (_, index) => { const v = (index / 60) * top; return `${index ? 'L' : 'M'}${40 + (v / top) * 320},${190 - (swipeGain(v, p, p === current ? boost : 0) / maxGain) * 160}` }).join(' ')
  return (
    <VisualPanel title="Acceleration gain" chip={speed === null ? 'No live input' : !touching ? 'Swipe to preview' : `${Math.round(speed)} px/s · ${swipeGain(speed, current, boost).toFixed(2)}×`}
      caption={<>{boost > 0 && 'Gain includes swipe boost. '}Curve speed includes sensitivity. Pad px measures distance{width ? ` (${width} across)` : ''}. Pad px/s is speed before filtering. Lift to reset.</>}>
      <dl className={styles.peaks}>
        <dt>Peak curve speed</dt><dd>{touching ? `${Math.round(peak)} px/s` : '—'}</dd>
        <dt>Peak pad speed</dt><dd>{touching && padPeak != null ? `${Math.round(padPeak)} pad px/s` : '—'}</dd>
        <dt>Farthest from touchdown</dt><dd>{distance != null ? `${distance.toFixed(1)} pad px` : '—'}</dd>
      </dl>
      <svg viewBox="0 0 380 220" role="img" aria-label={`Trackpad acceleration curve. Swipe speed from 0 to ${top} pixels per second; gain from 0 to ${Number(maxGain.toFixed(2))}.${speed === null ? '' : ` Live: ${Math.round(speed)} pixels per second, ${swipeGain(speed, current, boost).toFixed(2)} times gain.`}`}>
        <path d="M40 30 V190 H360" stroke="var(--line-2)" strokeWidth="1.5" fill="none" />
        {presets.map(preset => <g key={preset.label}><path d={path(preset.params)} stroke="var(--text-2)" strokeWidth="1.5" strokeDasharray="4 4" fill="none" /><text x="356" y={190 - (accelSensitivityAt(top, preset.params) / maxGain) * 160 - 4} fill="var(--text-2)" fontSize="10" textAnchor="end">{preset.label}</text></g>)}
        <path d={path(current)} stroke="var(--accent)" strokeWidth="2" fill="none" />
        {speed !== null && <circle cx={40 + (Math.min(speed, top) / top) * 320} cy={190 - (swipeGain(speed, current, boost) / maxGain) * 160} r="5" fill="var(--telemetry)" stroke="var(--art-line)" strokeWidth="2"><title>{Math.round(speed)} px/s · {swipeGain(speed, current, boost).toFixed(2)}×{speed > top ? ' · beyond chart range' : ''}</title></circle>}
        <text x="200" y="212" fill="var(--text-2)" fontSize="10" textAnchor="middle">How fast you swipe →</text>
      </svg>
    </VisualPanel>
  )
}

function GlideVisual({ decay, minVelocity, speed, touching }: { decay: number; minVelocity: number; speed: number | null; touching: boolean }) {
  const last = useRef<number | null>(null)
  if (touching || speed === null) last.current = speed
  const launch = last.current ?? 0
  const label = speed === null ? 'No live input' : last.current == null ? 'Swipe to preview'
    : `${touching ? 'Live' : 'Last lift'} · ${Math.round(launch)} px/s`
  const seconds = decay > 0 ? Math.max(0.1, Math.min(5, Math.log2(Math.max(launch / 40, 1)) / decay * 1.1)) : 1
  const top = Math.max(launch, minVelocity, 1) * 1.1
  const velocity = (time: number) => {
    if (decay <= 0 || launch < minVelocity) return 0
    const value = launch * Math.pow(2, -decay * time)
    return value < 40 ? 0 : value
  }
  const path = Array.from({ length: 101 }, (_, i) => `${i ? 'L' : 'M'}${40 + i * 3.2},${170 - velocity(seconds * i / 100) / top * 140}`).join(' ')
  return (
    <VisualPanel title="Coast velocity" chip={label}
      caption={decay === 0 ? 'Momentum is off. Swipe to see your estimated speed. Raise Trackball decay to preview a coast.'
        : 'Estimated from your swipe, sensitivity and gain. Filtering and lift-off protection can reduce the actual launch speed.'}>
      <svg viewBox="0 0 380 220" role="img" aria-label={`Coast velocity after a ${Math.round(launch)} pixels per second launch. Launch threshold: ${minVelocity} pixels per second. Decay: ${decay}. Time range: 0 to ${seconds.toFixed(2)} seconds.`}>
        <path d="M40 30 V170 H360" stroke="var(--line-2)" fill="none" />
        {last.current != null && <circle cx="40" cy={170 - launch / top * 140} r="5" fill="var(--telemetry)" />}
        <path d={path} stroke="var(--accent)" strokeWidth="2.5" fill="none" />
        <path d={`M40 ${170 - minVelocity / top * 140} H360`} stroke="var(--text-2)" strokeDasharray="3 3" />
        <text x="356" y={Math.max(16, 166 - minVelocity / top * 140)} fill="var(--text-2)" fontSize="10" textAnchor="end">Launch threshold: {minVelocity} px/s</text>
        <text x="40" y="188" fill="var(--text-2)" fontSize="10">0 s</text>
        <text x="360" y="188" fill="var(--text-2)" fontSize="10" textAnchor="end">{Number(seconds.toFixed(2))} s</text>
        <text x="200" y="210" fill="var(--text-2)" fontSize="10" textAnchor="middle">Time after lift →</text>
      </svg>
    </VisualPanel>
  )
}
/** Pressure over the last few seconds, buffered from telemetry. */
function PressureVisual({ pressure, clickAt, dampenAt, device, side, effect, intensity }: {
  clickAt: number; pressure: number | null; dampenAt: number; device?: TelemetryDevice | null; side: PadSide; effect: string; intensity: number
}) {
  const packet = device?.status
  const pad = side === 'right' ? packet?.rightPad : side === 'left' ? packet?.leftPad : undefined
  const bit = side === 'right' ? RAW_BUTTONS.MISC2 : side === 'left' ? RAW_BUTTONS.MISC3 : RAW_BUTTONS.CAPTURE
  const hardware = pad?.hardwareClick ?? Boolean((packet?.buttons ?? 0) & (1 << bit))
  const meter = useRef<HTMLDivElement>(null)
  const previous = useRef<{ down: boolean; threshold: number; count?: number } | null>(null)
  const [observed, setObserved] = useState(0)
  const [clicked, setClicked] = useState(false)
  const target = clickAt || pad?.lastClickPressure || observed
  useEffect(() => {
    const last = previous.current
    const down = clickAt ? Boolean(pad?.touched && (pressure ?? 0) >= clickAt * (last?.down ? .9 : 1)) : hardware
    // A hardware press can start and end between two telemetry frames.
    const count = pad?.hardwareClicks
    const missed = !clickAt && count !== undefined && last?.count !== undefined && count > last.count
    previous.current = { down, threshold: clickAt, count }
    if (hardware && pressure && !last?.down) setObserved(pressure)
    const pressed = last?.threshold === clickAt && ((down && !last.down) || missed)
    if (!pressed) {
      if (down !== last?.down || last?.threshold !== clickAt) setClicked(down)
      return
    }
    setClicked(true)
    // In Test mode the mapper itself plays the configured pulse.
    if (device && !padOwnedElsewhere(device.activeProfile) &&
        document.hasFocus() && meter.current?.closest('[data-subpage]') === activeOverlay()) {
      previewHaptic(effect, intensity, side === 'single' ? 'both' : side, false, device.handle)
    }
  }, [device, pad, hardware, pressure, clickAt, effect, intensity, side])
  useEffect(() => {
    if (!clicked || previous.current?.down) return
    const timer = window.setTimeout(() => setClicked(false), 240)
    return () => window.clearTimeout(timer)
  }, [clicked, hardware])
  const progress = target ? Math.min(100, Math.floor((pressure ?? 0) / target * 100)) : 0
  const history = useRef<{ at: number; value: number }[]>([])
  const previousPacket = useRef<object | undefined>(undefined)
  const now = performance.now()
  if (pressure === null) history.current = []
  else if (packet !== previousPacket.current) history.current.push({ at: now, value: pressure })
  previousPacket.current = packet
  history.current = history.current.filter(entry => now - entry.at <= 2000)
  const top = Math.min(1, Math.max(.1, target, dampenAt, ...history.current.map(p => p.value)) * 1.15)
  const y = (v: number) => 170 - Math.min(1, Math.max(0, v / top)) * 140
  const together = clickAt > 0 && clickAt === dampenAt
  const points = history.current.map(({ at, value }, index) => `${index ? 'L' : 'M'}${360 - (now - at) / 2000 * 330},${y(value)}`).join(' ')
  return (
    <VisualPanel title="Pad pressure" chip={pressure === null ? 'No live pressure' : pressure.toFixed(3)}
      caption={clickAt ? 'Release below 90% or lift to click again.' : target ? 'The estimate uses your last press. The hardware switch decides when you click.' : 'Press until it clicks once to measure the hardware click pressure.'}>
      <div ref={meter} className={styles.clickMeter} data-clicked={clicked}>
        {clicked ? 'Clicked' : !target ? 'Hardware click' : `${progress}% of ${clickAt ? 'click pressure' : 'last click'}`}
        <progress aria-label={target ? 'Pressure toward click' : 'Pad pressure'} max={target || 1} value={Math.min(target || 1, pressure ?? 0)} />
      </div>
      {(target > 0 || dampenAt > 0) && <div className={styles.thresholds}>
        {target > 0 && <span>{!clickAt ? 'Last click ≈' : together ? 'Click + damping' : 'Click'} {target.toFixed(3)}</span>}
        {dampenAt > 0 && !together && <span data-damping="">Full damping {dampenAt.toFixed(3)}</span>}
      </div>}
      <svg viewBox="0 0 380 200" role="img" aria-label={pressure === null ? 'No live pressure' : `Pressure ${pressure.toFixed(3)}`}>
        <path d="M30 170 H360 M30 20 V170" stroke="var(--line-2)" />
        {target > 0 && <path strokeDasharray={clickAt ? undefined : '5 3'} d={`M30 ${y(target)} H360`} stroke="var(--accent)" strokeWidth="2" />}
        {dampenAt > 0 && !together && <path d={`M30 ${y(dampenAt)} H360`} stroke="var(--text-2)" strokeDasharray="4 4" />}
        <path d={points} stroke="var(--telemetry)" strokeWidth="2" fill="none" />
        <text x="195" y="192" fill="var(--text-2)" fontSize="10" textAnchor="middle">Last 2 seconds →</text>
      </svg>
    </VisualPanel>
  )
}

/** Feel (TrackpadsFeel): this pad's motor on touch, click and release. */
function feelGroupFor(page: TrackpadsPageProps, pad: PadConfig, name: string): FineTuneGroup {
  const text = page.readText
  const side = pad.side
  const SIDE = side === 'right' ? 'RIGHT' : 'LEFT'
  const read = (key: string) => getKeymapValue(text, key) ?? undefined
  const twoPads = side !== 'single'
  const separate = twoPads && hasSeparatePadFeedback(read, SIDE)
  const key = (field: string) => separate ? `${SIDE}_TOUCHPAD_${field}` : `TOUCHPAD_${field}`
  const value = (field: string, fallback: string) => twoPads ? padFeedbackValue(read, SIDE, field) || fallback : (read(`TOUCHPAD_${field}`) ?? fallback)
  const previewSide = side === 'left' ? 'left' : side === 'right' ? 'right' : 'both'
  const column = (title: string, intro: string, intensityField: string, effectField: string, fallbackEffect: string, extra?: ReactNode) => {
    const intensity = Number(value(intensityField, '0')) || 0
    const effect = value(effectField, fallbackEffect).toUpperCase()
    const strength = FEEL_STRENGTHS.find(item => item.intensity === intensity)?.value ?? (intensity === 0 ? 'off' : 'custom')
    const effects = HAPTIC_EFFECT_CHOICES.filter(item => item !== 'OFF').map(item => ({ value: item, label: EFFECT_NAMES[item] ?? item }))
    if (!effects.some(item => item.value === effect)) effects.push({ value: effect as typeof effects[number]['value'], label: `${effect.toLowerCase()} (imported)` })
    const feel = { label: 'Try it', run: () => previewHaptic(effect, intensity || 50, previewSide, false, page.liveDevice?.handle) }
    return (
      <div className={styles.feelColumn} data-feel={title.toLowerCase()}>
        <b>{title}</b><span>{intro}</span>
        <SegmentedRow label="Strength" setting={key(intensityField)} value={strength} onX={feel}
          options={[...FEEL_STRENGTHS.map(item => ({ value: item.value, label: item.label })), ...(strength === 'custom' ? [{ value: 'custom', label: `${intensity}%` }] : [])]}
          onChange={next => { const found = FEEL_STRENGTHS.find(item => item.value === next); if (found) { writeChoice(page.setText, { [key(intensityField)]: found.intensity || (separate ? 0 : null) }, { [key(intensityField)]: 0 }); if (found.intensity) previewHaptic(effect, found.intensity, previewSide, false, page.liveDevice?.handle) } }} />
        <SegmentedRow label="Effect" setting={key(effectField)} value={effect} options={effects} onX={feel} disabled={intensity === 0 ? 'Pick a strength first.' : undefined}
          onChange={next => { writeKey(page.setText, key(effectField), next); previewHaptic(next, intensity, previewSide, false, page.liveDevice?.handle) }} />
        {extra}
      </div>
    )
  }
  const intensities = ['HAPTIC_INTENSITY', 'CLICK_HAPTIC_INTENSITY', 'RELEASE_HAPTIC_INTENSITY'].map(field => Number(value(field, '0')) || 0)
  const interval = Number(value('HAPTIC_INTERVAL', '250')) || 250
  return {
    id: 'feel', label: 'Haptics', title: 'Haptics', description: `What the ${name.toLowerCase()}’s own motor plays as you touch it, press it and let go.`,
    status: `${separate ? 'Separate haptics' : twoPads ? 'Shared' : 'Pad'} · ${intensities.every(item => item === 0) ? 'touch, click and release off' : `touch ${strengthWord(intensities[0]).toLowerCase()} · click ${strengthWord(intensities[1]).toLowerCase()} · release ${strengthWord(intensities[2]).toLowerCase()}`}`,
    changed: separate || intensities.some(item => item > 0),
    content: <>
      {twoPads && <SummaryRow label={`${name} has its own haptics`} hint={`The ${side === 'left' ? 'right' : 'left'} pad keeps the shared haptics`} setting={`${SIDE}_TOUCHPAD_HAPTICS`}
        toggle={{ on: separate, onChange: on => page.setText?.(previous => Object.entries(padFeedbackPolicyChanges(read, SIDE, on)).reduce((next, [k, v]) => writeKeyText(next, k, v), previous)) }} />}
      <div className={styles.feelColumns}>
        {column('Touch', 'Ticks as your thumb moves', 'HAPTIC_INTENSITY', 'HAPTIC_EFFECT', 'TICK', <>
          <ValueRow label="Haptic interval" setting={key('HAPTIC_INTERVAL')} value={interval} min={5} max={2000} step={5} format={v => `${v} px`} onChange={v => writeKey(page.setText, key('HAPTIC_INTERVAL'), v)} />
          <small className={styles.feelNote}>Only while the pad moves the mouse</small>
        </>)}
        {column('Click', 'One pulse as the pad goes in', 'CLICK_HAPTIC_INTENSITY', 'CLICK_HAPTIC_EFFECT', 'CLICK')}
        {column('Release', 'One pulse as it comes back up', 'RELEASE_HAPTIC_INTENSITY', 'RELEASE_HAPTIC_EFFECT', 'TICK')}
      </div>
    </>,
  }
}

const writeKeyText = (text: string, key: string, value: string) => updateKeymapEntry(text, key, [value])
export type { PadSide }
