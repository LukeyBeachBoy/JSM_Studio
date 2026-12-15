import { useEffect, useRef, useState } from 'react'
import { SubPage, ModeCards, OpenRow, SegmentedRow } from '../ui/console'
import { CurvePlot, TRAIL_MS, type CurveHandle, type CurveMarker } from '../CurvePlot'
import { niceCeil, niceStep, snapTo } from '../../utils/niceNumbers'
import {
  ACCEL_CURVE_TYPES, GYRO_ACCEL_DEFAULTS, accelCurveSettleSpeed, accelSensitivityAt,
  inheritsCurveShape, normalizeAccelCurveLink, type AccelCurveType,
} from '../../utils/accelCurve'
import { CURVE_WORDS, effectiveGyroCurveParams, readGyroSpeed, round4, setCurveType, upperTurnSpeedLabel, writePair } from '../../utils/gyroSpeed'
import { readVirtualSetting } from '../../utils/virtualStickSettings'
import { useGyro, KeyNumberRow, SwitchRow, Note, PadActions } from './GyroContext'
import { AxisSensitivity, AxisToggle, type SensitivityAxes } from './SensitivityAxes'
import { SteadyingRows } from './SteadyingRows'
import { CurveArt } from './art'
import { liveOmega, StatTiles } from './visuals'
import { aimParts, type SpeedPart } from '../../utils/gyroRoutes'
import { usePointerSpeed, pointerSpeedText } from './usePointerSpeed'
import { useOutputReasons } from './groups'
import { MatchTurnVisual } from './MatchFullTurn'
import { useTurned } from './visuals'
import styles from './Gyro.module.css'

// Sensitivity ▸ Advanced (GyroSpeedAdvanced, GyroSpeedShape, GyroSpeedGame): the
// curve on the left at the size of the space, the parts on the right, stepped
// with LT / RT. This is the gyro half of the old curve editor (AccelCurveView),
// which kept the trackpad half: LB / RB no longer switch inputs (V1 gives the
// bumpers to tabs).

const PARTS: SpeedPart[] = ['speeds', 'shape', 'steadying', 'game']
const CURVE_LABEL: Record<AccelCurveType | 'OFF', string> = { OFF: 'Off', LINEAR: 'Linear', NATURAL: 'Natural', POWER: 'Power', QUADRATIC: 'Quadratic', SIGMOID: 'Sigmoid', JUMP: 'Jump' }
const fmtX = (value: number) => `${Number(value.toFixed(2))}×`
const fmtSpeed = (value: number) => `${Number(value.toFixed(1))} °/s`

type Props = { axes: SensitivityAxes; open: boolean; onClose: () => void; trail: string[]; part: SpeedPart; onPart: (part: SpeedPart) => void; onMatchTurn: () => void }

export function SpeedAdvanced({ axes, open, onClose, trail, part, onPart, onMatchTurn }: Props) {
  const gyro = useGyro()
  const reasons = useOutputReasons()
  const [range, setRange] = useState<'fit' | 'wide'>('fit')
  const speed = readGyroSpeed(gyro.text)
  const isStatic = speed.mode === 'static'
  const curve: AccelCurveType | 'OFF' = isStatic ? 'OFF' : speed.curve
  const link = normalizeAccelCurveLink(readVirtualSetting(gyro.rootText, 'ACCEL_CURVE_LINK'))
  const borrowed = inheritsCurveShape('gyro', link)
  const params = effectiveGyroCurveParams(gyro.text, gyro.rootText)
  const verticalParams = effectiveGyroCurveParams(gyro.text, gyro.rootText, 'y')
  const secondary = speed.separateY || params.steadying?.floor !== verticalParams.steadying?.floor ? verticalParams : null
  const steadying = params.steadying
  const hasRecovery = Boolean(steadying && steadying.recovery > steadying.cutoff)
  const separateOn = axes.separate
  const live = liveOmega(gyro.sample)

  // Recent speeds for the plot's ticks.
  const trailRef = useRef<{ at: number; speed: number }[]>([])
  const source = gyro.sample?.devices?.[0]?.handle
  const trailSource = useRef(source)
  if (trailSource.current !== source || live === null || !open) trailRef.current = []
  trailSource.current = source
  useEffect(() => {
    if (!open || live === null) return
    const now = performance.now()
    const last = trailRef.current[trailRef.current.length - 1]
    if (!last || now - last.at >= 30) trailRef.current.push({ at: now, speed: live })
    while (trailRef.current.length && now - trailRef.current[0].at > TRAIL_MS) trailRef.current.shift()
  })

  // ---- Writes.
  const write = (fn: (previous: string) => string) => gyro.setText(fn)
  const setSens = (which: 'MIN_GYRO_SENS' | 'MAX_GYRO_SENS', axis: 0 | 1, value: number) => write(previous => {
    const state = readGyroSpeed(gyro.text)
    const pair: [number, number] = which === 'MIN_GYRO_SENS' ? [...state.min] : [...state.max]
    pair[axis] = value
    if (axis === 0 && !separateOn) pair[1] = value
    return writePair(previous, which, pair)
  })
  const setStatic = (axis: 0 | 1, value: number) => write(previous => {
    const pair: [number, number] = [speed.base, speed.baseY]
    pair[axis] = value
    if (axis === 0 && !separateOn) pair[1] = value
    return writePair(previous, 'GYRO_SENS', pair)
  })
  // A dragged point moves left/right and, in proportion, up/down: one write of the pair.
  const dragSens = (which: 'MIN_GYRO_SENS' | 'MAX_GYRO_SENS', value: number) => write(previous => {
    const state = readGyroSpeed(gyro.text)
    const [x, y] = which === 'MIN_GYRO_SENS' ? state.min : state.max
    return writePair(previous, which, [value, x > 0 ? round4((y * value) / x) : value])
  })
  const setThreshold = (key: 'MIN_GYRO_THRESHOLD' | 'MAX_GYRO_THRESHOLD', value: number) => gyro.set(key, round4(Math.max(0, value)))

  // ---- The graph's handles (dragged with the pointer, or the right stick on a focused row).
  const xMaxRaw = Math.max(20, accelCurveSettleSpeed(params) * 1.25, (params.steadying?.recovery ?? 0) * 1.2, (params.steadying?.cutoff ?? 0) * 1.2, speed.minThreshold * 1.5, (params.curveType === 'LINEAR' || borrowed ? speed.maxThreshold : 0) * 1.2)
  const xMax = niceCeil(range === 'wide' ? Math.max(xMaxRaw, 500) : xMaxRaw)
  const speedSnap = Math.max(0.1, niceStep(xMax, 200))
  const outSnap = niceStep(Math.max(params.maxSens, params.minSens, 0.5), 100)
  const handles: CurveHandle[] = []
  const markers: CurveMarker[] = []
  if (!isStatic) {
    const linearish = params.curveType === 'LINEAR'
    const fromMin = !borrowed && (params.curveType === 'QUADRATIC' || params.curveType === 'JUMP')
    handles.push({ id: 'min', label: 'Slow-turn sensitivity', speed: speed.minThreshold, sens: speed.min[0], axis: 'xy',
      onDrag: (s, v) => { setThreshold('MIN_GYRO_THRESHOLD', snapTo(linearish ? Math.min(s, speed.maxThreshold) : s, speedSnap)); dragSens('MIN_GYRO_SENS', Math.max(0, snapTo(v, outSnap))) } })
    if (linearish) handles.push({ id: 'max', label: 'Fast-turn sensitivity', speed: speed.maxThreshold, sens: speed.max[0], axis: 'xy',
      onDrag: (s, v) => { setThreshold('MAX_GYRO_THRESHOLD', snapTo(Math.max(s, speed.minThreshold), speedSnap)); dragSens('MAX_GYRO_SENS', Math.max(0, snapTo(v, outSnap))) } })
    else if (fromMin) handles.push({ id: 'max', label: 'Fast-turn sensitivity', speed: speed.minThreshold + speed.maxThreshold, sens: speed.max[0], axis: 'xy',
      onDrag: (s, v) => { setThreshold('MAX_GYRO_THRESHOLD', snapTo(s - speed.minThreshold, speedSnap)); dragSens('MAX_GYRO_SENS', Math.max(0, snapTo(v, outSnap))) } })
    else handles.push({ id: 'max', label: 'Fast-turn sensitivity', speed: xMax * 0.94, sens: speed.max[0], axis: 'y', onDrag: (_s, v) => dragSens('MAX_GYRO_SENS', Math.max(0, snapTo(v, outSnap))) })
    if (!borrowed && params.curveType === 'SIGMOID') handles.push({ id: 'shape', label: 'Midpoint', speed: speed.minThreshold + params.sigmoidMid, sens: accelSensitivityAt(speed.minThreshold + params.sigmoidMid, params), axis: 'x',
      onDrag: s => gyro.set('ACCEL_SIGMOID_MID', round4(Math.max(0, snapTo(s - speed.minThreshold, speedSnap)))) })
    if (!borrowed && params.curveType === 'NATURAL') handles.push({ id: 'shape', label: 'Half-way', speed: speed.minThreshold + params.naturalVHalf, sens: accelSensitivityAt(speed.minThreshold + params.naturalVHalf, params), axis: 'x',
      onDrag: s => gyro.set('ACCEL_NATURAL_VHALF', round4(Math.max(speedSnap, snapTo(s - speed.minThreshold, speedSnap)))) })
    if (speed.minThreshold > 0) markers.push({ speed: speed.minThreshold, label: `Accel. starts · ${fmtSpeed(speed.minThreshold)}` })
    if (linearish || borrowed) markers.push({ speed: speed.maxThreshold, label: `Range ends · ${fmtSpeed(speed.maxThreshold)}` })
    else if (params.curveType === 'SIGMOID') markers.push({ speed: speed.minThreshold + params.sigmoidMid, label: `Midpoint · ${fmtSpeed(speed.minThreshold + params.sigmoidMid)}` })
    else if (params.curveType === 'NATURAL') markers.push({ speed: speed.minThreshold + params.naturalVHalf, label: `Half-way · ${fmtSpeed(speed.minThreshold + params.naturalVHalf)}` })
    else if (fromMin) markers.push({ speed: speed.minThreshold + speed.maxThreshold, label: `${params.curveType === 'JUMP' ? 'Jump' : 'Fast-turn sensitivity'} at ${fmtSpeed(speed.minThreshold + speed.maxThreshold)}` })
  }
  const levels = !isStatic && handles.some(handle => handle.id === 'max' && handle.axis === 'y') ? [{ sens: speed.max[0], label: `Max ${fmtX(speed.max[0])}` }] : []

  // The right stick moves the focused row's point: x its speed, y its output.
  const latestStick = useRef<{ x: number; y: number } | null>(null)
  latestStick.current = gyro.sample?.devices?.[0]?.status?.rightStick ?? null
  const lastMove = useRef(0)
  useEffect(() => {
    if (!open || isStatic) return
    const stick = latestStick.current
    if (!stick || Math.hypot(stick.x, stick.y) < 0.3) return
    const now = performance.now()
    if (now - lastMove.current < 90) return
    lastMove.current = now
    const id = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-handle]')?.dataset.handle
    const handle = handles.find(item => item.id === id)
    if (!handle) return
    const dx = Math.abs(stick.x) > 0.3 && handle.axis !== 'y' ? Math.sign(stick.x) * speedSnap * 5 : 0
    const dy = Math.abs(stick.y) > 0.3 && handle.axis !== 'x' ? Math.sign(stick.y) * outSnap * 2 : 0
    handle.onDrag(handle.speed + dx, handle.sens + dy)
  })

  const now = performance.now()
  const recent = trailRef.current.filter(entry => now - entry.at <= TRAIL_MS).map(entry => ({ age: now - entry.at, speed: entry.speed }))
  const unavailable = reasons.speed

  // ---- Parts.
  const partStatus: Record<SpeedPart, string> = {
    speeds: isStatic ? `${fmtX(speed.base)} · no acceleration` : `${fmtX(speed.min[0])} to ${fmtX(speed.max[0])}`,
    shape: isStatic ? 'Off' : borrowed ? `${CURVE_LABEL[params.curveType as AccelCurveType]} · trackpad’s` : CURVE_LABEL[curve],
    steadying: hasRecovery ? `Below ${fmtSpeed(steadying!.recovery)}` : steadying?.cutoff ? `Cutoff ${fmtSpeed(steadying.cutoff)}` : 'Off',
    game: gyro.changed('REAL_WORLD_CALIBRATION', 'IN_GAME_SENS') || gyro.callbacks.counterOsMouseSpeed ? 'Changed' : 'All default',
  }
  const step = (direction: -1 | 1) => onPart(PARTS[(PARTS.indexOf(part) + direction + PARTS.length) % PARTS.length])
  // A part opened by LB / RB (or on arrival) puts focus on its first row.
  const rowsRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const frame = requestAnimationFrame(() => {
      const layers = document.querySelectorAll('[data-subpage]')
      if (rowsRef.current && layers[layers.length - 1] !== rowsRef.current.closest('[data-subpage]')) return
      const active = document.activeElement
      if (active?.matches('[data-setting]') && rowsRef.current?.closest('[data-subpage]')?.contains(active)) return
      if (active && rowsRef.current?.parentElement?.contains(active) && active.closest('[role="tablist"]')) return
      rowsRef.current?.querySelector<HTMLElement>('[tabindex="0"], button:not([disabled])')?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [open, part])

  const sensitivityPair = (key: 'GYRO_SENS' | 'MIN_GYRO_SENS' | 'MAX_GYRO_SENS', title: string, hint: string, pair: [number, number], handle?: string) => {
    const change = (axis: 0 | 1, value: number) => key === 'GYRO_SENS' ? setStatic(axis, value) : setSens(key, axis, value)
    return <AxisSensitivity title={title} hint={hint} separate={separateOn} max={30}
      setting={gyro.held ? undefined : key} disabled={unavailable ?? gyro.locked}
      horizontal={{ label: title + ', horizontal', value: pair[0], onChange: v => change(0, v), data: { 'data-setting': key, 'data-handle': handle } }}
      vertical={{ label: 'Vertical ' + title.toLowerCase(), value: pair[1], onChange: v => change(1, v), data: { 'data-setting': key } }} />
  }
  const speedsRows = isStatic ? <>
    {sensitivityPair('GYRO_SENS', 'Real-world sensitivity (RWS)', 'How far the camera turns per degree of controller rotation. Steadying can lower this within your chosen speed range.', [speed.base, speed.baseY])}
    <Note>Choose an acceleration curve to set separate sensitivities for slow and fast turns.</Note>
  </> : <>
    {sensitivityPair('MIN_GYRO_SENS', 'Slow-turn sensitivity', 'Where the acceleration curve starts. Steadying can lower the sensitivity you actually feel.', speed.min, 'min')}
    {sensitivityPair('MAX_GYRO_SENS', 'Fast-turn sensitivity', 'Sensitivity the curve approaches as you turn faster. Raise it to cover more distance with a quick turn.', speed.max, 'max')}
  </>
  const shapeKey = (key: string, label: string, hint: string, fallback: number, min: number, max: number, stepBy: number, fine: number, speedUnit = true) =>
    <KeyNumberRow key={key} k={key} label={label} hint={hint} fallback={fallback} min={min} max={max} step={stepBy} fineStep={fine} format={value => (speedUnit ? `${Number(value.toFixed(4))} °/s` : String(value))} disabled={unavailable} />
  const kept = (type: AccelCurveType) => {
    const n = (key: string, fallback: number) => Number(gyro.get(key) ?? fallback)
    if (type === 'NATURAL') return `Half-way speed ${n('ACCEL_NATURAL_VHALF', GYRO_ACCEL_DEFAULTS.naturalVHalf)} °/s`
    if (type === 'POWER') return `${n('ACCEL_POWER_VREF', GYRO_ACCEL_DEFAULTS.powerVRef)} °/s reference · exponent ${n('ACCEL_POWER_EXPONENT', GYRO_ACCEL_DEFAULTS.powerExponent)}`
    if (type === 'SIGMOID') return `Midpoint ${n('ACCEL_SIGMOID_MID', GYRO_ACCEL_DEFAULTS.sigmoidMid)} °/s · width ${n('ACCEL_SIGMOID_WIDTH', GYRO_ACCEL_DEFAULTS.sigmoidWidth)} °/s`
    if (type === 'JUMP') return `Jump transition ${fmtSpeed(n('ACCEL_JUMP_TAU', GYRO_ACCEL_DEFAULTS.jumpTau))}`
    return 'Nothing to shape'
  }
  const shapeRows = <>
    {!isStatic && <>
      <KeyNumberRow k="MIN_GYRO_THRESHOLD" label="Acceleration starts at" hint="Above this controller speed, the curve starts moving from slow-turn toward fast-turn sensitivity." fallback={0} min={0} max={500} step={1} fineStep={0.1} format={fmtSpeed} disabled={unavailable} />
      <KeyNumberRow k="MAX_GYRO_THRESHOLD" label={upperTurnSpeedLabel(params.curveType, borrowed)} fallback={0} min={0} max={500} step={1} fineStep={0.1} format={fmtSpeed} disabled={unavailable}
        hint={borrowed ? 'At this controller speed you reach the end of the borrowed curve.' : params.curveType === 'NATURAL' || params.curveType === 'POWER' || params.curveType === 'SIGMOID'
          ? 'This shape controls its own rise. This value sets the upper speed when trackpads borrow the curve.' : params.curveType === 'QUADRATIC' || params.curveType === 'JUMP' ? `Add this to the start speed. With your settings, fast-turn sensitivity is reached at ${fmtSpeed(speed.minThreshold + speed.maxThreshold)}.` : 'At this controller speed, acceleration reaches fast-turn sensitivity.'} />
    </>}
    <SegmentedRow label="Curve source" hint="Gyro and trackpads can share one shape" value={link} setting="ACCEL_CURVE_LINK" disabled={gyro.locked}
      options={[{ value: 'NONE', label: 'Each has its own', caption: 'Gyro and trackpads keep their own shapes' }, { value: 'GYRO_USES_TOUCHPAD', label: 'Gyro uses trackpad’s', caption: 'Gyro borrows the trackpad shape, over its own speeds' }, { value: 'TOUCHPAD_USES_GYRO', label: 'Trackpads use gyro’s', caption: 'The trackpads borrow this shape' }]}
      onChange={value => gyro.set('ACCEL_CURVE_LINK', value === 'NONE' ? '' : value)} data={{ 'data-setting': 'ACCEL_CURVE_LINK' }} />
    {isStatic ? <Note>Choose a curve to adjust how sensitivity changes with controller speed.</Note>
      : borrowed ? <Note>Using the trackpads’ {CURVE_LABEL[params.curveType as AccelCurveType]} shape, stretched across gyro’s own speeds. Change the shape under Trackpads ▸ Mouse feel.</Note>
      : <>
        {speed.curve === 'NATURAL' && shapeKey('ACCEL_NATURAL_VHALF', 'Half-way speed', 'How much faster you turn after acceleration starts to reach halfway between slow-turn and fast-turn sensitivity.', GYRO_ACCEL_DEFAULTS.naturalVHalf, 0.1, 500, 1, 0.1)}
        {speed.curve === 'POWER' && <>{shapeKey('ACCEL_POWER_VREF', 'Reference speed', 'Extra speed above the acceleration start that gives about 63% of the change in sensitivity. Lower it for a quicker rise.', GYRO_ACCEL_DEFAULTS.powerVRef, 0.0001, 1, 0.001, 0.0001)}{shapeKey('ACCEL_POWER_EXPONENT', 'Power exponent', 'Below 1, sensitivity rises early. Above 1, more of the change happens near the reference speed.', GYRO_ACCEL_DEFAULTS.powerExponent, 0.05, 3, 0.05, 0.01, false)}</>}
        {speed.curve === 'SIGMOID' && <>{shapeKey('ACCEL_SIGMOID_MID', 'Midpoint', `Extra speed above the acceleration start. Sensitivity changes fastest at ${fmtSpeed(speed.minThreshold + params.sigmoidMid)}.`, GYRO_ACCEL_DEFAULTS.sigmoidMid, 0, 500, 1, 0.1)}{shapeKey('ACCEL_SIGMOID_WIDTH', 'Width', 'Raise this to spread the boost over a wider range of turn speeds.', GYRO_ACCEL_DEFAULTS.sigmoidWidth, 0.1, 200, 1, 0.1)}</>}
        {speed.curve === 'JUMP' && shapeKey('ACCEL_JUMP_TAU', 'Jump transition width', 'At 0, sensitivity switches in one step. Raise this to begin the rise at a slower controller speed.', GYRO_ACCEL_DEFAULTS.jumpTau, 0, 20, 0.1, 0.01)}
      </>}
    <div className={styles.kept}>
      <b>Kept for the other curves</b><span>Pick that curve on the left to change them</span>
      <StatTiles tiles={(['NATURAL', 'POWER', 'SIGMOID', 'JUMP'] as const).filter(type => type !== speed.curve || isStatic).map(type => ({ label: CURVE_LABEL[type], value: kept(type) }))} />
    </div>
  </>

  const mouseOnly = reasons.output !== 'MOUSE' ? 'Only while gyro sends the mouse.' : undefined
  const pointer = usePointerSpeed(open && part === 'game')
  const turned = useTurned(gyro.sample)
  const gameRows = <>
    <OpenRow label="Real-world calibration (RWC)" hint="Calibrate mouse counts to camera rotation, or enter a known calibration factor below."
      value={gyro.get('REAL_WORLD_CALIBRATION') ?? 'Not set'} onOpen={onMatchTurn} disabled={mouseOnly} hints="A:Start" />
    <KeyNumberRow k="REAL_WORLD_CALIBRATION" label="Calibration factor (RWC)" hint="Enter a known value for this game, or use the full-turn calibration above to measure it." fallback={0} min={0} max={10000} step={0.1} fineStep={0.01}
      format={value => (value > 0 ? String(value) : 'Not set')} disabled={mouseOnly} />
    <KeyNumberRow k="IN_GAME_SENS" label="In-game sensitivity" hint="The mouse sensitivity set inside the game" fallback={1} min={0} max={100} step={0.1} fineStep={0.01} disabled={mouseOnly} />
    <SwitchRow label="Ignore Windows pointer speed" hint="For games that don’t read raw mouse input" setting="COUNTER_OS_MOUSE_SPEED"
      on={gyro.callbacks.counterOsMouseSpeed} disabled={mouseOnly ?? gyro.locked} onChange={gyro.callbacks.onCounterOsMouseSpeedChange}
      caption={`Ignore Windows pointer speed · ${pointerSpeedText(pointer)}`} />
    <Note>Full turn and in-game sensitivity only matter while gyro sends the mouse.</Note>
  </>

  const activeCurve = isStatic ? 'OFF' : params.curveType as AccelCurveType
  const curveSummary = isStatic ? `Constant base sensitivity ${fmtX(speed.base)}` : `${CURVE_LABEL[params.curveType as AccelCurveType]} base curve from ${fmtX(speed.min[0])} to ${fmtX(speed.max[0])}`
  const summary = `${curveSummary}. The line shows how sensitivity changes as you turn the controller faster.${hasRecovery ? ` Starting sensitivity is capped by the curve and set to ${fmtX(steadying!.floor)} horizontally${secondary ? ` and ${fmtX(verticalParams.steadying?.floor ?? 0)} vertically` : ''}. Steadying ends at ${fmtSpeed(steadying!.recovery)}.` : ''}`
  return (
    <SubPage open={open} onClose={onClose} trail={trail} title="Advanced" stepLabel="Part" analogTriggers onStep={step} backLabel="Back to Aim response"
      hints={part === 'game' ? [{ button: 'X', label: 'Count again' }] : gyro.callbacks.onTryIt ? [{ button: 'X', label: 'Try it' }] : undefined}
      where={`${trail.join(' · ')} · Advanced · ${aimParts[part]}`}>
      <PadActions x={part === 'game' ? turned.reset : gyro.callbacks.onTryIt}><div className={styles.speedAdvanced} data-speed-advanced="">
        <section className={styles.curveCard} aria-label="Aim response curve">
          {part === 'game' ? <MatchTurnVisual pointer={pointer} turned={turned} /> : <>
            <header className={styles.curveHeader}>
              <div><h2>Aim response curve</h2><p>Acceleration · {CURVE_LABEL[activeCurve]} · {CURVE_WORDS[activeCurve].toLowerCase()}</p></div>
              <span className={styles.live}><i aria-hidden="true" />live {live === null ? '—' : `${Math.round(live)} °/s → ${fmtX(accelSensitivityAt(live, params))}`}</span>
              <span className={styles.rangeToggle} role="radiogroup" aria-label="Speeds shown">
                {(['fit', 'wide'] as const).map(value => <button key={value} type="button" role="radio" aria-checked={range === value} data-current={range === value ? 'true' : undefined}
                  data-hints={`A:Show ${value === 'fit' ? 'the bend' : 'up to 500 °/s'};B:Back to Aim response`} data-caption={value === 'fit' ? 'Fit · keeps the bend in view' : 'Full range · up to 500 °/s'}
                  onClick={() => setRange(value)}>{value === 'fit' ? 'Fit' : 'Full range'}</button>)}
              </span>
            </header>
            <ModeCards setting="ACCEL_CURVE" columns={7} value={curve} useLabel={card => `Use ${card.label}`}
              onChange={value => write(previous => setCurveType(previous, value as AccelCurveType | 'OFF', '', gyro.text))}
              options={(['OFF', ...ACCEL_CURVE_TYPES] as (AccelCurveType | 'OFF')[]).map(type => ({ value: type, label: CURVE_LABEL[type], art: <CurveArt type={type} />, unavailable: unavailable ?? gyro.locked ?? (borrowed && type !== 'OFF' ? 'Gyro is borrowing the trackpads’ shape (Acceleration ▸ Curve source).' : undefined) }))} />
            <div className={styles.stickyCurve}><div className={styles.plot}>
              <CurvePlot params={params} secondary={secondary} unit="°/s" formatOutput={fmtX} xMax={xMax} liveSpeed={live} trail={recent}
                handles={handles} markers={markers} levels={levels} showOutputSpeed={false} outputLabel="Sensitivity (RWS)" disabled={Boolean(unavailable ?? gyro.locked)} ariaLabel={summary} />
            </div>
            <div className={styles.curveLegend} aria-label="Graph legend">
              <span><i data-key="horizontal" aria-hidden="true" />Horizontal sensitivity</span>
              {secondary && <span><i data-key="vertical" aria-hidden="true" />Vertical sensitivity</span>}
              <span><i className={styles.keyDot} data-key="live" aria-hidden="true" />Live input</span>
            </div>
            {hasRecovery && <p className={styles.visualCaption} data-steadying-summary="">
              {steadying?.enabled ? <>Starting sensitivity of {fmtX(steadying.floor)} horizontal{secondary ? ` / ${fmtX(verticalParams.steadying?.floor ?? 0)} vertical` : ''}, capped at the curve value.</> : 'Sensitivity increases from zero as turn speed rises.'}
              {' '}Steadying ends at {fmtSpeed(steadying!.recovery)}.
            </p>}
            </div>
          </>}
        </section>
        <section className={styles.partsPanel} aria-label="Parts">
          <div className={styles.partTabs} role="tablist" aria-label="Parts">
            {PARTS.map(id => (
              <button key={id} type="button" role="tab" aria-selected={id === part} className={styles.partTab} data-current={id === part ? 'true' : undefined}
                data-hints="A:Open;LT/RT:Part;B:Back to Aim response" onClick={() => onPart(id)}>
                <b>{aimParts[id]}</b><span>{partStatus[id]}</span>
              </button>
            ))}
          </div>
          {unavailable && <Note tone="warn">{unavailable}</Note>}
          <div ref={rowsRef} className={styles.partRows} key={part} data-part={part}>
            {part === 'speeds' && <>{speedsRows}
              <AxisToggle axes={axes} disabled={unavailable ?? gyro.locked} />
            </>}
            {part === 'steadying' && <SteadyingRows axes={axes.starting} rangeDisabled={reasons.filters} floorDisabled={reasons.filters ?? reasons.deflectionOnly} />}
            {part === 'shape' && shapeRows}
            {part === 'game' && gameRows}
          </div>
        </section>
      </div></PadActions>
    </SubPage>
  )
}
