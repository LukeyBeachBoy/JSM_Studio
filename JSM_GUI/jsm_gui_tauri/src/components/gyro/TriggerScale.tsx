import { useContext, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { SubPage, SegmentedRow, ValueRow, SwitchRow, ModeCards } from '../ui/console'
import { SettingOrigins } from '../SettingOrigin'
import { HAPTIC_EFFECT_CHOICES } from '../../utils/hapticBindings'
import { previewHaptic } from '../../utils/hapticPreview'
import { readVirtualSetting } from '../../utils/virtualStickSettings'
import { layerEntries } from '../../utils/layers'
import {
  MAX_SPEED, MAX_STOPS, TOUCH, TRIGGER_PRESETS, addStop, advanceLevel, aimingSensitivityAt, copyTriggerScale, describeStops, fmtPull, fmtSpeed,
  livePull, movePull, presetMatches, pullBounds, readTriggerScale, removeStop, setSilent, setSpeed, stepSpeed, smoothSpeed,
  writeSource, writeStops, TriggerTracker, DEFAULT_QUICK_PULL_MS, DEFAULT_QUICK_RELEASE_MS, QUICK_OFF, quickPullEnd, type TrackerResult, type TriggerBlend, type TriggerCurve, type TriggerSource, type TriggerStop,
} from '../../utils/gyroTriggerScale'
import { accelSensitivityAt, type AccelCurveParams } from '../../utils/accelCurve'
import { effectiveGyroCurveParams } from '../../utils/gyroSpeed'
import type { TelemetrySample } from '../../hooks/useTelemetry'
import { useGyro, PadActions, RowLabel, Note } from './GyroContext'
import { useOutputReasons } from './groups'
import { EffectArt } from './art'
import { inputName } from './inputs'
import styles from './Gyro.module.css'

// Gyro ▸ Fine-tune ▸ Aim response ▸ Trigger sensitivity. How far a trigger is
// pulled scales gyro output (mapper GYRO_TRIGGER_*, GyroTriggerScale.h). The
// graph on the left is the response with the live pull on it and an aim
// preview under it; the rows on the right pick the trigger and blend, edit the
// selected stop and set the stop haptics. X adds a stop at the current pull, so
// a finger can find the point and the right thumb can mark it.

const EFFECT_LABEL: Record<string, string> = { TICK: 'Tick', CLICK: 'Click', TONE: 'Tone', RUMBLE: 'Rumble', SWEEP: 'Sweep', PULSE: 'Pulse', TAP: 'Tap' }

type Props = { open: boolean; onClose: () => void; trail: string[] }

export function TriggerScale({ open, onClose, trail }: Props) {
  const gyro = useGyro()
  const origins = useContext(SettingOrigins)
  const reasons = useOutputReasons()
  const settings = readTriggerScale(gyro.text)
  const { stops, blend, quick } = settings
  // The source being edited: off is still editable, so stops can be set up first.
  const [previewSource, setPreviewSource] = useState<TriggerSource>('LEFT')
  const source: TriggerSource = settings.source === 'OFF' ? previewSource : settings.source
  const pull = livePull(gyro.sample, source)
  const [selected, setSelected] = useState(0)
  const index = Math.min(selected, Math.max(0, stops.length - 1))
  const stop: TriggerStop | undefined = stops[index]
  const triggerLabel = inputName(source === 'RIGHT' ? 'ZR' : 'ZL', gyro.family)
  const unavailable = reasons.speed ?? gyro.locked

  // A layer does not inherit this from Default (utils/layers LAYER_SCOPED_SETTINGS).
  const inLayer = Boolean(origins.layer) && !gyro.held
  const layerOwns = !inLayer || Object.keys(layerEntries(origins.own)).some(key => key.toUpperCase() === 'GYRO_TRIGGER_SCALE')
  const defaultSource = inLayer ? (readVirtualSetting(origins.base, 'GYRO_TRIGGER_SCALE') ?? 'OFF').trim().toUpperCase() : 'OFF'

  // ---- Writes.
  const write = (next: TriggerStop[]) => gyro.setText(previous => writeStops(previous, next))
  const setBlend = (value: TriggerBlend) => gyro.set('GYRO_TRIGGER_BLEND', value === 'SMOOTH' ? '' : value)
  const setSource = (value: TriggerSource) => {
    if (value !== 'OFF') setPreviewSource(value)
    // In a layer, "Off" is written so the layer says so; in Default it is the default and its line goes.
    if (value === 'OFF' && !inLayer) gyro.reset('GYRO_TRIGGER_SCALE')
    else gyro.setText(previous => writeSource(previous, value, settings))
  }
  const add = (at: number | null) => {
    if (at === null) return
    const result = addStop(stops, at, blend)
    if (!result) return
    write(result.stops)
    setSelected(result.index)
  }
  const addHere = () => add(pull)
  const addBetween = () => {
    // Without a live trigger: halfway into the widest gap.
    const points = [0, ...stops.map(item => item.pull), 100]
    let best = 0, at = 50
    for (let i = 1; i < points.length; i++) if (points[i] - points[i - 1] > best) { best = points[i] - points[i - 1]; at = (points[i] + points[i - 1]) / 2 }
    add(Math.round(at))
  }
  const remove = () => { if (stop) { write(removeStop(stops, index)); setSelected(Math.max(0, index - 1)) } }
  const applyPreset = (id: string) => {
    const preset = TRIGGER_PRESETS.find(item => item.id === id)
    if (!preset) return
    gyro.setText(previous => writeStops(previous, preset.stops))
    setBlend(preset.blend)
    setSelected(0)
  }
  const preset = TRIGGER_PRESETS.find(item => presetMatches(item, stops, blend))?.id ?? 'custom'

  // ---- The live trigger, run through the mapper's own tracker (quick pulls,
  // quick releases, Step's debounced level) once per telemetry sample, so the
  // graph, the aim preview and the haptics behave as the mapper will with
  // these settings, before they are applied.
  const device = gyro.sample?.devices?.[0]
  // Once per sample; its own clock where it has one, else the time it arrived.
  const tracker = useRef(new TriggerTracker())
  const lastSample = useRef<TelemetrySample | null>(null)
  const lastAt = useRef<number | null>(null)
  const result = useRef<TrackerResult | null>(null)
  if (!open || pull === null) {
    if (result.current) { tracker.current.reset(); lastAt.current = null; lastSample.current = null; result.current = null }
  } else if (gyro.sample !== lastSample.current) {
    lastSample.current = gyro.sample
    const at = device?.status?.motion?.timestampMs ?? gyro.sample?.ts ?? performance.now()
    const dt = lastAt.current === null ? 0 : Math.min(0.1, Math.max(0, (at - lastAt.current) / 1000))
    lastAt.current = at
    result.current = tracker.current.update(stops, pull, blend, settings.curve, dt, settings.quick)
  }
  const sampleAt = lastAt.current
  const live = result.current
  const liveSpeed = pull === null ? null : live?.speed ?? 100
  const liveSteady = live?.steady ?? 0
  const phaseNote = live?.phase === 'skipping' ? 'quick pull · normal' : live?.phase === 'releasing' ? 'quick release · normal'
    : live?.phase === 'deciding' ? 'deciding' : live?.phase === 'engaged' && live.weight < 1 ? 'blending in' : ''

  // ---- Feel the stops: plays the edited haptic where the mapper would, before
  // the settings are applied. On by default: pulling the trigger here should
  // feel like it will in game.
  const [feeling, setFeeling] = useState(true)
  const feelUnavailable = !device?.status ? 'Connect a controller to feel the stops.'
    : settings.hapticIntensity <= 0 ? 'Set a haptic strength above zero to feel the stops.' : undefined
  const feelingNow = feeling && open && !feelUnavailable
  useEffect(() => {
    const now = result.current
    if (!feelingNow || !now || now.crossed < 0) return
    const crossed = stops[now.crossed]
    if (!crossed || crossed.silent || (!now.pressed && !settings.hapticRelease)) return
    const side = settings.hapticSide === 0 ? (source === 'RIGHT' ? 'right' : 'left') : settings.hapticSide === 1 ? 'left' : settings.hapticSide === 2 ? 'right' : 'both'
    previewHaptic(settings.hapticEffect, settings.hapticIntensity, side, false, device?.handle)
  }, [feelingNow, sampleAt]) // eslint-disable-line react-hooks/exhaustive-deps

  // The gyro's own sensitivity and acceleration, as edited: the aim preview
  // shows in-game turn, not raw controller rotation.
  const curveX = effectiveGyroCurveParams(gyro.text, gyro.rootText)
  const curveY = effectiveGyroCurveParams(gyro.text, gyro.rootText, 'y')
  const accelerates = Math.abs(curveX.maxSens - curveX.minSens) > 1e-6 || Math.abs(curveY.maxSens - curveY.minSens) > 1e-6
  const setCurve = (value: TriggerCurve) => gyro.set('GYRO_TRIGGER_CURVE', value === 'KEEP' ? '' : value)
  const active = settings.source !== 'OFF' && layerOwns

  // ---- Rows.
  const stopOptions = stops.map((item, i) => ({ value: String(i), label: `${fmtPull(item.pull)} → ${fmtSpeed(item.speed)}`, caption: `Stop ${i + 1} of ${stops.length}${item.silent ? ' · no haptic' : ''}` }))
  const [lo, hi] = stop ? pullBounds(stops, index) : [0, 100]
  const effects = HAPTIC_EFFECT_CHOICES.map(String).filter(value => value !== 'OFF')
  if (!effects.includes(settings.hapticEffect)) effects.push(settings.hapticEffect)
  const hapticsOff = settings.hapticIntensity <= 0 ? 'Set a strength above zero first.' : undefined
  const sideValue = String(settings.hapticSide)

  return (
    <SubPage open={open} onClose={onClose} trail={trail} title="Trigger sensitivity" backLabel="Back to Aim response"
      hints={[{ button: 'X', label: 'Add stop at pull' }]} where={`${trail.join(' · ')} · Trigger sensitivity`}>
      <PadActions x={addHere}><div className={styles.speedAdvanced} data-trigger-scale="" data-analog-triggers="">
        <section className={styles.curveCard} aria-label="Trigger response">
          <header className={styles.curveHeader}>
            <div><h2>Speed by trigger pull</h2><p>{active ? `${triggerLabel} · ${blend === 'STEP' ? 'Step' : 'Smooth'} · ${stops.length} ${stops.length === 1 ? 'stop' : 'stops'}` : 'Off · preview only'}</p></div>
            <span className={styles.live} data-trigger-live="">
              <i aria-hidden="true" />{pull === null ? 'no trigger' : `${triggerLabel} ${fmtPull(pull)} → ${fmtSpeed(liveSpeed ?? 100)}${phaseNote ? ` · ${phaseNote}` : ''}`}
            </span>
          </header>
          <div className={styles.stickyCurve}>
            <TriggerGraph stops={stops} blend={blend} pull={pull} liveSpeed={liveSpeed} selected={index} disabled={Boolean(unavailable)}
              onSelect={setSelected} onMove={(i, nextPull, nextSpeed) => write(setSpeed(movePull(stops, i, nextPull), i, nextSpeed))}
              haptics={settings.hapticIntensity > 0} triggerLabel={triggerLabel} />
            <div className={styles.curveLegend} aria-label="Graph legend">
              <span><i data-key="horizontal" aria-hidden="true" />Gyro speed</span>
              <span><i data-key="normal" aria-hidden="true" />Normal speed (100%)</span>
              <span><i className={styles.keyDot} data-key="live" aria-hidden="true" />Live pull</span>
            </div>
            <AimPreview sample={gyro.sample} curveX={curveX} curveY={curveY} response={{ speed: liveSpeed ?? 100, steady: liveSteady }} open={open} />
            <div className={styles.rumbleTests}>
              <button type="button" disabled={pull === null || !!unavailable || stops.length >= MAX_STOPS} onClick={addHere}
                data-hints="A:Add a stop at the current pull;B:Back to Aim response" data-trigger-add="">
                {pull === null ? 'Add stop at pull' : `Add stop at ${fmtPull(pull)}`}
              </button>
              <button type="button" disabled={!!feelUnavailable} aria-pressed={feelingNow} onClick={() => setFeeling(value => !value)}
                data-hints={`A:${feelingNow ? 'Mute the stop haptics in this preview' : 'Feel the stops as you pull'};B:Back to Aim response`}>
                {feelingNow ? 'Mute stop haptics' : 'Feel stops as you pull'}
              </button>
            </div>
            <p className={styles.visualCaption} role="status">{feelUnavailable && feeling ? feelUnavailable
              : `${describeStops(stops, blend)}. The preview uses these settings before you apply them.`}</p>
          </div>
        </section>
        <section className={styles.partsPanel} aria-label="Settings">
          {unavailable && <Note tone="warn">{unavailable}</Note>}
          {inLayer && !layerOwns && <Note>
            Layers don’t inherit trigger sensitivity, so it’s off in {origins.layer} until you set it up here. That keeps a layer that uses both triggers, like driving, free of it.
            {defaultSource !== 'OFF' && <> <button type="button" className={styles.inlineAction} data-hints="A:Use Default’s trigger and stops;B:Back to Aim response"
              onClick={() => gyro.setText(previous => copyTriggerScale(previous, origins.base))}>Use Default’s setup</button></>}
          </Note>}
          <div className={styles.partRows} data-trigger-rows="">
            <SegmentedRow label="Trigger" setting="GYRO_TRIGGER_SCALE" value={layerOwns ? settings.source : 'OFF'} disabled={unavailable}
              hint="Its button binding keeps working."
              options={[
                { value: 'OFF', label: 'Off', caption: 'Gyro speed ignores the triggers. Stops are kept.' },
                { value: 'LEFT', label: inputName('ZL', gyro.family), caption: `Pull ${inputName('ZL', gyro.family)} to change gyro speed. Its binding keeps working.` },
                { value: 'RIGHT', label: inputName('ZR', gyro.family), caption: `Pull ${inputName('ZR', gyro.family)} to change gyro speed. Its binding keeps working.` },
              ]}
              onChange={value => setSource(value as TriggerSource)} data={{ 'data-setting': 'GYRO_TRIGGER_SCALE', 'data-autofocus': '' }} />
            <SegmentedRow label="Between stops" setting="GYRO_TRIGGER_BLEND" value={blend} disabled={unavailable}
              options={[
                { value: 'SMOOTH', label: 'Smooth', caption: 'Speed blends from one stop to the next as you pull.' },
                { value: 'STEP', label: 'Step', caption: 'Speed jumps at each stop and holds until the next.' },
              ]}
              onChange={value => setBlend(value as TriggerBlend)} data={{ 'data-setting': 'GYRO_TRIGGER_BLEND' }} />
            <SegmentedRow label="Acceleration" setting="GYRO_TRIGGER_CURVE" value={settings.curve} disabled={unavailable}
              hint={accelerates ? 'What your acceleration curve does while you pull.' : 'Your acceleration is off, so both feel the same.'}
              options={[
                { value: 'KEEP', label: 'Keep my curve', caption: 'Your curve keeps its shape; the stops scale it.' },
                { value: 'STEADY', label: 'Steady', caption: `Acceleration fades out by the first stop, leaving your slow-turn sensitivity, then the stops scale it.` },
              ]}
              onChange={value => setCurve(value as TriggerCurve)} data={{ 'data-setting': 'GYRO_TRIGGER_CURVE' }} />
            <SegmentedRow label="Start from" value={preset} disabled={unavailable}
              options={[...TRIGGER_PRESETS.map(item => ({ value: item.id, label: item.label, caption: item.caption })),
                { value: 'custom', label: 'Custom', caption: 'Your own stops. Picking a starting point replaces them.' }]}
              onChange={value => { if (value !== 'custom') applyPreset(value) }} data={{ 'data-trigger-preset': '' }} />

            <RowLabel>Stops</RowLabel>
            {stops.length === 0 ? <Note>No stops: gyro stays at normal speed. Pull the trigger and press X, or add one below.</Note>
              : <SegmentedRow label="Editing stop" value={String(index)} options={stopOptions} disabled={unavailable}
                  hint="Pull and speed of each stop" onChange={value => setSelected(Number(value))} data={{ 'data-trigger-stop-picker': '' }} />}
            {stop && <>
              <ValueRow label="Pull" hint={`Where this stop sits on the trigger’s travel (${fmtPull(lo)} to ${fmtPull(hi)} between its neighbours).`}
                value={stop.pull} min={lo} max={hi} step={5} fineStep={1} format={fmtPull} disabled={unavailable}
                onChange={value => write(movePull(stops, index, value))} data={{ 'data-trigger-stop-pull': String(index) }}
                onX={pull !== null ? { label: 'Set to current pull', run: () => write(movePull(stops, index, pull)) } : undefined} />
              <ValueRow label="Gyro speed" hint="Percent of your normal gyro speed at this stop. Above 100% speeds aim up."
                value={stop.speed} min={0} max={MAX_SPEED} step={5} fineStep={1} format={fmtSpeed} disabled={unavailable}
                onChange={value => write(setSpeed(stops, index, value))} data={{ 'data-trigger-stop-speed': String(index) }} />
              <SwitchRow label="Haptic at this stop" hint={stop.pull <= 0.01 ? 'A stop at 0% is never crossed, so it has no haptic.' : 'Pulse as the trigger reaches this stop.'}
                on={!stop.silent && stop.pull > 0.01} disabled={unavailable ?? (stop.pull <= 0.01 ? 'A stop at 0% is never crossed.' : hapticsOff)}
                onChange={next => write(setSilent(stops, index, !next))} data={{ 'data-trigger-stop-haptic': String(index) }} />
            </>}
            <div className={styles.rumbleTests}>
              <button type="button" disabled={!!unavailable || stops.length >= MAX_STOPS} onClick={addBetween}
                data-hints="A:Add a stop in the widest gap;B:Back to Aim response">{stops.length >= MAX_STOPS ? `${MAX_STOPS} stops at most` : 'Add stop'}</button>
              <button type="button" disabled={!stop || !!unavailable} onClick={remove}
                data-hints={stop ? `A:Remove the ${fmtPull(stop.pull)} stop;B:Back to Aim response` : undefined} data-trigger-remove="">
                {stop ? `Remove ${fmtPull(stop.pull)} stop` : 'Remove stop'}
              </button>
            </div>

            <RowLabel>Quick pulls</RowLabel>
            <SwitchRow label="Skip stops on a quick pull" setting="GYRO_TRIGGER_QUICK_PULL"
              hint="Snap from hip fire to aiming at normal speed. Ease off the trigger to bring the stops in."
              on={quick.pullMs > 0} disabled={unavailable}
              onChange={next => gyro.set('GYRO_TRIGGER_QUICK_PULL', next ? DEFAULT_QUICK_PULL_MS : '')} data={{ 'data-trigger-quick-pull': '' }} />
            {quick.pullMs > 0 && <>
              <ValueRow label="Quick if it reaches the end within" setting="GYRO_TRIGGER_QUICK_PULL"
                hint={`From touching the trigger to ${fmtPull(quickPullEnd(stops))}. Slower pulls get the stops once this time is up.`}
                value={quick.pullMs} min={50} max={500} step={10} fineStep={5} format={value => `${value} ms`} disabled={unavailable}
                onChange={value => gyro.set('GYRO_TRIGGER_QUICK_PULL', value)} />
              <ValueRow label="Ease off to bring stops in" setting="GYRO_TRIGGER_EASE_OFF"
                hint="How far to let the trigger back from its furthest point before the stops take over."
                value={quick.easeOff} min={1} max={30} step={1} fineStep={1} format={fmtPull} disabled={unavailable}
                onChange={value => gyro.set('GYRO_TRIGGER_EASE_OFF', value === QUICK_OFF.easeOff ? '' : value)} />
            </>}
            <SwitchRow label="Normal speed on a quick release" setting="GYRO_TRIGGER_QUICK_RELEASE"
              hint="Letting go fast goes straight back to normal speed instead of passing through each stop."
              on={quick.releaseMs > 0} disabled={unavailable}
              onChange={next => gyro.set('GYRO_TRIGGER_QUICK_RELEASE', next ? DEFAULT_QUICK_RELEASE_MS : '')} data={{ 'data-trigger-quick-release': '' }} />
            {quick.releaseMs > 0 && <ValueRow label="Quick if a full release takes under" setting="GYRO_TRIGGER_QUICK_RELEASE"
              hint="If the trigger stops falling partway, the stops come back in there."
              value={quick.releaseMs} min={50} max={500} step={10} fineStep={5} format={value => `${value} ms`} disabled={unavailable}
              onChange={value => gyro.set('GYRO_TRIGGER_QUICK_RELEASE', value)} />}
            {(quick.pullMs > 0 || quick.releaseMs > 0) && <ValueRow label="Blend stops back in over" setting="GYRO_TRIGGER_ENGAGE_TIME"
              hint="After a quick pull or release, so aim speed eases in rather than jumping."
              value={quick.engageMs} min={0} max={500} step={10} fineStep={5} format={value => (value > 0 ? `${value} ms` : 'Instant')} disabled={unavailable}
              onChange={value => gyro.set('GYRO_TRIGGER_ENGAGE_TIME', value === QUICK_OFF.engageMs ? '' : value)} />}

            <RowLabel>Haptics</RowLabel>
            <ValueRow label="Strength" setting="GYRO_TRIGGER_HAPTIC_INTENSITY" hint="How strongly each stop pulses. At 0%, stops are silent."
              value={settings.hapticIntensity} min={0} max={100} step={5} fineStep={1} format={value => (value > 0 ? `${value}%` : 'Off')} disabled={unavailable}
              onChange={value => gyro.set('GYRO_TRIGGER_HAPTIC_INTENSITY', value)} data={{ 'data-setting': 'GYRO_TRIGGER_HAPTIC_INTENSITY' }}
              onReset={gyro.get('GYRO_TRIGGER_HAPTIC_INTENSITY') !== undefined ? () => gyro.reset('GYRO_TRIGGER_HAPTIC_INTENSITY') : undefined} />
            <ModeCards setting="GYRO_TRIGGER_HAPTIC_EFFECT" label="Feels like" columns={4} value={settings.hapticEffect} useLabel={card => `Use ${card.label}`}
              onChange={value => gyro.set('GYRO_TRIGGER_HAPTIC_EFFECT', value === 'CLICK' ? '' : value)}
              options={effects.map(value => ({ value, label: EFFECT_LABEL[value] ?? 'Imported firmware effect', art: <EffectArt effect={value} />, unavailable: unavailable ?? hapticsOff }))} />
            <SegmentedRow label="Where" setting="GYRO_TRIGGER_HAPTIC_SIDE" value={sideValue} disabled={unavailable ?? hapticsOff}
              options={[
                { value: '0', label: 'Trigger’s side', caption: `Under the hand pulling ${triggerLabel}` },
                { value: '1', label: 'Left', caption: 'The left actuator or motor' },
                { value: '2', label: 'Right', caption: 'The right actuator or motor' },
                { value: '3', label: 'Both', caption: 'Both sides' },
              ]}
              onChange={value => gyro.set('GYRO_TRIGGER_HAPTIC_SIDE', value === '0' ? '' : value)} data={{ 'data-setting': 'GYRO_TRIGGER_HAPTIC_SIDE' }} />
            <SwitchRow label="Also when letting go" setting="GYRO_TRIGGER_HAPTIC_RELEASE" hint="Pulse as the trigger passes back out of a stop, too."
              on={settings.hapticRelease} disabled={unavailable ?? hapticsOff}
              onChange={next => gyro.set('GYRO_TRIGGER_HAPTIC_RELEASE', next ? 'ON' : '')} />
            <Note>Steam Controllers play the effect on their actuators; other controllers give a short rumble.</Note>
          </div>
        </section>
      </div></PadActions>
    </SubPage>
  )
}

// ---- The graph: x is the trigger's pull, y the gyro speed it gives.

const L = 46, R = 16, T = 14, B = 34

/** The width an element is drawn at, so a graph's text stays at its real pixel size. */
function useWidth<E extends Element>(fallback: number) {
  const ref = useRef<E>(null)
  const [width, setWidth] = useState(fallback)
  useEffect(() => {
    const node = ref.current
    if (!node || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => { const next = Math.round(entry.contentRect.width); if (next > 0) setWidth(next) })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return [ref, width] as const
}

type GraphProps = {
  stops: TriggerStop[]; blend: TriggerBlend; pull: number | null; liveSpeed: number | null; selected: number; disabled: boolean
  onSelect: (index: number) => void; onMove: (index: number, pull: number, speed: number) => void; haptics: boolean; triggerLabel: string
}

export function TriggerGraph({ stops, blend, pull, liveSpeed, selected, disabled, onSelect, onMove, haptics, triggerLabel }: GraphProps) {
  const [frame, W] = useWidth<HTMLDivElement>(560)
  const H = Math.round(Math.min(320, Math.max(200, W * 0.5)))
  const top = Math.max(125, Math.ceil((Math.max(...stops.map(stop => stop.speed), 100) + 10) / 25) * 25)
  const x = (value: number) => L + (value / 100) * (W - L - R)
  const y = (value: number) => T + (1 - value / top) * (H - T - B)
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<number | null>(null)

  const path = useMemo(() => {
    const points: [number, number][] = []
    if (blend === 'STEP') {
      // Released is normal speed; a stop at 0 takes over from the lightest touch.
      let level = advanceLevel(stops, TOUCH, 0), current = stepSpeed(stops, level)
      points.push([0, 100], [TOUCH, 100], [TOUCH, current])
      for (const stop of stops) {
        if (stop.pull <= 0.01) continue
        points.push([stop.pull, current])
        level = advanceLevel(stops, stop.pull, level)
        current = stepSpeed(stops, level)
        points.push([stop.pull, current])
      }
      points.push([100, current])
    } else {
      for (let i = 0; i <= 200; i++) points.push([i / 2, smoothSpeed(stops, i / 2)])
    }
    return points
  }, [stops, blend])
  const line = path.map(([px, py], i) => `${i ? 'L' : 'M'}${x(px).toFixed(1)},${y(py).toFixed(1)}`).join(' ')
  const area = `${line} L${x(100)},${y(0)} L${x(0)},${y(0)} Z`

  const toValue = (event: ReactPointerEvent) => {
    const rect = svg.current!.getBoundingClientRect()
    const px = ((event.clientX - rect.left) / rect.width) * W, py = ((event.clientY - rect.top) / rect.height) * H
    const fine = event.shiftKey
    const snap = (value: number, step: number) => Math.round(value / step) * step
    return {
      pull: snap(Math.min(100, Math.max(0, ((px - L) / (W - L - R)) * 100)), 1),
      speed: snap(Math.min(MAX_SPEED, Math.max(0, (1 - (py - T) / (H - T - B)) * top)), fine ? 1 : 5),
    }
  }
  const ticksY = [0, 50, 100, 150, 200].filter(value => value <= top)
  const summary = `Gyro speed by ${triggerLabel} pull. ${describeStops(stops, blend)}.${pull !== null ? ` Live: ${fmtPull(pull)} gives ${fmtSpeed(liveSpeed ?? 100)}.` : ''}`

  return (
    <div ref={frame} className={styles.plot} data-trigger-graph="">
      <svg ref={svg} className={styles.graph} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} style={{ touchAction: 'none' }}
        onPointerMove={event => { if (drag.current !== null && !disabled) { const v = toValue(event); onMove(drag.current, v.pull, v.speed) } }}
        onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
        <g className={styles.axes}>
          {[0, 25, 50, 75, 100].map(value => <line key={`x${value}`} x1={x(value)} x2={x(value)} y1={T} y2={H - B} className={styles.gridLine} />)}
          {ticksY.map(value => <line key={`y${value}`} x1={L} x2={W - R} y1={y(value)} y2={y(value)} className={styles.gridLine} />)}
          <path d={`M${L},${T} V${H - B} H${W - R}`} />
          {[0, 25, 50, 75, 100].map(value => <text key={`tx${value}`} x={x(value)} y={H - B + 16} textAnchor="middle">{value}%</text>)}
          {ticksY.map(value => <text key={`ty${value}`} x={L - 8} y={y(value) + 4} textAnchor="end">{value}%</text>)}
          <text x={W - R} y={H - 2} textAnchor="end">{triggerLabel} pull</text>
        </g>
        <line x1={L} x2={W - R} y1={y(100)} y2={y(100)} className={styles.alt} />
        <path d={area} className={styles.area} />
        <path d={line} className={styles.curve} />
        {pull !== null && <g data-trigger-live-mark="">
          <line x1={x(pull)} x2={x(pull)} y1={T} y2={H - B} className={styles.liveLine} />
          {liveSpeed !== null && <circle cx={x(pull)} cy={y(liveSpeed)} r={5} className={styles.liveDot} />}
        </g>}
        {stops.map((stop, i) => (
          <g key={i} data-trigger-stop={i} data-selected={i === selected ? 'true' : undefined}>
            {haptics && !stop.silent && stop.pull > 0.01 && <line x1={x(stop.pull)} x2={x(stop.pull)} y1={H - B - 7} y2={H - B} className={styles.stopNotch} />}
            <circle cx={x(stop.pull)} cy={y(stop.speed)} r={i === selected ? 8 : 6} className={i === selected ? styles.stopSelected : styles.stopPoint}
              style={{ cursor: disabled ? 'default' : 'grab' }}
              onPointerDown={event => { if (disabled) return; event.preventDefault(); (event.target as Element).setPointerCapture?.(event.pointerId); drag.current = i; onSelect(i) }} />
          </g>
        ))}
      </svg>
    </div>
  )
}

// ---- Aim preview: where the same turn puts your aim in game without the
// trigger and with the trigger as it is now. The controller's rotation goes
// through your sensitivity and acceleration curve (as edited, before Apply),
// then the trigger's speed and Steady, as the mapper does it. Integrated from
// live gyro, drifting back to the centre so it stays in view.

const AIM_H = 120, RETURN_SECONDS = 0.8
/** How much in-game turn the preview's width stands for. */
const VIEW_DEGREES = 90

type AimProps = {
  sample: TelemetrySample | null
  curveX: AccelCurveParams; curveY: AccelCurveParams
  /** The trigger now: speed in percent and Steady's weight. */
  response: { speed: number; steady: number }
  open: boolean
}

export function AimPreview({ sample, curveX, curveY, response, open }: AimProps) {
  const motion = sample?.devices?.[0]?.status?.motion
  const raw = sample?.devices?.[0]?.status?.gyro
  const timestamp = motion?.timestampMs ?? sample?.ts
  const [frame, AIM_W] = useWidth<HTMLElement>(560)
  const [state, setState] = useState({ normal: { x: 0, y: 0 }, scaled: { x: 0, y: 0 } })
  const last = useRef<number | null>(null)
  useEffect(() => {
    if (!open || (!motion && !raw)) { last.current = null; return }
    const now = timestamp ?? performance.now()
    const previous = last.current
    last.current = now
    if (previous === null || now <= previous) return
    const dt = (now - previous) / 1000
    if (dt > 0.25) return
    // Controller rotation, screen-relative like the rumble preview: right and down.
    const vx = motion?.input.x ?? -(raw?.y ?? 0)
    const vy = motion?.input.y ?? -(raw?.x ?? 0)
    // The curve reads the combined speed, as the mapper's does.
    const omega = Math.hypot(vx, vy)
    const pxPerDegree = AIM_W / VIEW_DEGREES
    const decay = Math.exp(-dt / RETURN_SECONDS)
    const limitX = AIM_W / 2 - 14, limitY = AIM_H / 2 - 14
    const step = (point: { x: number; y: number }, sensX: number, sensY: number) => ({
      x: Math.max(-limitX, Math.min(limitX, (point.x + vx * sensX * dt * pxPerDegree) * decay)),
      y: Math.max(-limitY, Math.min(limitY, (point.y + vy * sensY * dt * pxPerDegree) * decay)),
    })
    setState(current => ({
      normal: step(current.normal, accelSensitivityAt(omega, curveX), accelSensitivityAt(omega, curveY)),
      scaled: step(current.scaled, aimingSensitivityAt(omega, curveX, response), aimingSensitivityAt(omega, curveY, response)),
    }))
  }, [timestamp, open]) // eslint-disable-line react-hooks/exhaustive-deps
  const cx = AIM_W / 2, cy = AIM_H / 2
  const live = Boolean(motion || raw)
  const now = `${fmtSpeed(response.speed)}${response.steady > 0.005 ? ` · ${fmtSpeed(response.steady * 100)} steady` : ''}`
  return (
    <figure ref={frame} className={styles.aimPreview} data-aim-preview="">
      <svg className={styles.graph} viewBox={`0 0 ${AIM_W} ${AIM_H}`} role="img"
        aria-label={live ? `Aim preview, about ${VIEW_DEGREES} degrees of in-game turn wide: the outlined reticle is your aim without the trigger, the filled one with it (${now}).` : 'Aim preview: connect a controller and turn it to compare.'}>
        <line x1={cx} x2={cx} y1={8} y2={AIM_H - 8} className={styles.gridLine} />
        <line x1={8} x2={AIM_W - 8} y1={cy} y2={cy} className={styles.gridLine} />
        <circle cx={cx + state.normal.x} cy={cy + state.normal.y} r={11} className={styles.aimNormal} />
        <g transform={`translate(${cx + state.scaled.x} ${cy + state.scaled.y})`} className={styles.aimScaled}>
          <circle r={9} /><path d="M-15 0H-6M6 0H15M0 -15V-6M0 6V15" />
        </g>
      </svg>
      <figcaption className={styles.aimLegend}>
        {/* The explanation sits on its own line, so the live figures changing width never reflow it. */}
        <span className={styles.curveLegend}>
          <span><i className={styles.keyDot} data-key="aim-normal" aria-hidden="true" />Without the trigger</span>
          <span><i className={styles.keyDot} data-key="live" aria-hidden="true" />With the trigger now · <span className={styles.liveFigure}>{now}</span></span>
        </span>
        <span>{live ? `Your sensitivity and acceleration, about ${VIEW_DEGREES}° of in-game turn across.` : 'Turn a connected controller to compare.'}</span>
      </figcaption>
    </figure>
  )
}
