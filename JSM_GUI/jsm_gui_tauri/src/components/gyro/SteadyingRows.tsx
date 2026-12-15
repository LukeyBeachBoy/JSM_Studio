import { AxisSensitivity, type SensitivityAxes } from './SensitivityAxes'
import { readGyroSpeed, readStartingSensitivity, writePair } from '../../utils/gyroSpeed'
import { isSteadyingOn } from '../../utils/gyroSteadiness'
import { KeyChoiceRow, KeyNumberRow, KeySwitchRow, RowLabel, SwitchRow, useGyro } from './GyroContext'

const speed = (value: number) => `${Number(value.toFixed(2))} °/s`

/** Both sensitivity graphs edit the same projected settings, including held variants. */
export function SteadyingRows({ axes, rangeDisabled, floorDisabled }: { axes: SensitivityAxes['starting']; rangeDisabled?: string; floorDisabled?: string }) {
  const gyro = useGyro()
  const { key, values: floor, relative } = readStartingSensitivity(gyro.text)
  const base = readGyroSpeed(gyro.text)
  const percent = relative ? { step: 1, fineStep: 0.1, format: (v: number) => `${Number(v.toFixed(2))}%` } : {}
  const rws = (value: number, rate: number) => Number((value * rate / 100).toFixed(2))
  const x = rws(base.base, floor[0]), y = rws(base.baseY, floor[1])
  const relativeHint = x === y ? `Starts at ${x}× on both axes.` : `Starts at ${x}× horizontally and ${y}× vertically.`
  const cutoff = gyro.num('GYRO_CUTOFF_SPEED', 0)
  const recovery = gyro.num('GYRO_CUTOFF_RECOVERY', 0)
  const enabled = isSteadyingOn(gyro.text)
  const bandActive = recovery > cutoff
  const setFloor = (axis: 0 | 1, value: number) => gyro.setText(previous => {
    const pair: [number, number] = [...floor]
    pair[axis] = value
    if (!axes.separate) pair[1] = value
    return writePair(previous, key, pair)
  })

  const resetFloor = gyro.get(key) !== undefined ? () => gyro.reset(key) : undefined
  return <>
    <RowLabel>Gyro cutoff</RowLabel>
    <KeyNumberRow k="GYRO_CUTOFF_SPEED" label="Ignore turns slower than" hint="Small movements below this speed produce no aim movement. Raise it if your aim drifts as you hold still. Set to 0 to allow every turn."
      fallback={0} min={0} max={360} step={0.1} fineStep={0.01} format={speed} disabled={rangeDisabled} />
    <RowLabel>Steadying</RowLabel>
    <KeySwitchRow k="GYRO_STEADYING" label="Use steadying" fallback disabled={rangeDisabled}
      hint={enabled ? 'Reduce sensitivity over a range of slow turns, from tiny corrections to tracking. Works with acceleration on or off.' : 'Turns that pass the cutoff use your usual sensitivity. Turn steadying on to restore your slow-turn settings.'} />
    {enabled && <>
      <KeyChoiceRow k="GYRO_STEADYING_CURVE" label="Recovery curve" fallback="SMOOTH" disabled={floorDisabled}
        hint="Choose how quickly sensitivity returns as you turn faster."
        options={[{ value: 'SMOOTH', label: 'Smooth', caption: 'Ease in and out.' }, { value: 'LINEAR', label: 'Linear', caption: 'Increase at a constant rate.' }, { value: 'NATURAL', label: 'Natural', caption: 'Rise quickly, then level off.' }]} />
      <KeySwitchRow k="GYRO_STEADYING_RELATIVE" label="Use percentage of base" disabled={floorDisabled}
        hint="Follow each axis’s slow-turn sensitivity. Your fixed values stay saved." />
      <AxisSensitivity title={relative ? 'Starting percentage' : 'Starting sensitivity'} separate={axes.separate} max={100} {...percent}
        hint={bandActive && relative ? relativeHint : bandActive ? 'Sensitivity at the start of the slow-turn curve. Lower it for smaller corrections. The cutoff can hide the slowest part of this curve.' : 'Set “Full sensitivity returns at” above the cutoff to use this starting sensitivity.'}
        setting={gyro.held ? undefined : key} disabled={floorDisabled ?? gyro.locked}
        horizontal={{ label: relative ? 'Starting percentage for left/right aim' : 'Starting sensitivity for left/right aim', value: floor[0], onChange: v => setFloor(0, v), data: { 'data-setting': key }, onReset: resetFloor }}
        vertical={{ label: relative ? 'Starting percentage for up/down aim' : 'Starting sensitivity for up/down aim', value: floor[1], onChange: v => setFloor(1, v), data: { 'data-setting': key }, onReset: resetFloor }} />
      <SwitchRow label="Separate vertical starting sensitivity" hint="Turn off to use the horizontal starting value for both axes."
        on={axes.separate} onChange={axes.change} disabled={floorDisabled ?? gyro.locked} />
      <KeyNumberRow k="GYRO_CUTOFF_RECOVERY" label="Full sensitivity returns at"
        hint={bandActive ? `At ${speed(recovery)} and above, steadying ends. Aim uses your usual sensitivity for that turn speed. Raise this setting to steady a wider range of turns.` : `Set above ${speed(cutoff)} to ease from your starting sensitivities into full sensitivity.`}
        fallback={0} min={0} max={360} step={0.5} fineStep={0.01} format={speed} disabled={rangeDisabled} />
    </>}
  </>
}
