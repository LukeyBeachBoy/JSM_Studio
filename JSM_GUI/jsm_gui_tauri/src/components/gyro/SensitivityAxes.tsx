import { useId, useState, type ComponentProps } from 'react'
import { ValueRow } from '../ui/console'
import { joinVerticalSpeeds, readGyroSpeed, readStartingSensitivity, writePair } from '../../utils/gyroSpeed'
import { SwitchRow, useGyro } from './GyroContext'
import styles from './Gyro.module.css'

export function useSensitivityAxes() {
  const gyro = useGyro()
  const speed = readGyroSpeed(gyro.text)
  const { key, values: floor } = readStartingSensitivity(gyro.text)
  const splitFloor = floor[0] !== floor[1]
  const [expanded, setExpanded] = useState(speed.separateY)
  const [floorExpanded, setFloorExpanded] = useState(splitFloor)
  return {
    separate: expanded || speed.separateY,
    change(next: boolean) {
      setExpanded(next)
      if (!next && speed.separateY) gyro.setText(previous => joinVerticalSpeeds(previous, '', gyro.text))
    },
    starting: {
      separate: floorExpanded || splitFloor,
      change(next: boolean) {
        setFloorExpanded(next)
        if (!next && splitFloor) gyro.setText(previous => writePair(previous, key, [floor[0], floor[0]]))
      },
    },
  }
}

export type SensitivityAxes = ReturnType<typeof useSensitivityAxes>

export function AxisToggle({ axes, disabled }: { axes: SensitivityAxes; disabled?: string }) {
  return <SwitchRow label="Separate vertical sensitivity" hint="Adjust each axis independently. Turn off to use horizontal values for both axes."
    on={axes.separate} disabled={disabled} onChange={axes.change} />
}

type RowProps = ComponentProps<typeof ValueRow>
type Props = {
  title: string
  hint: string
  separate: boolean
  horizontal: Pick<RowProps, 'value' | 'onChange' | 'label' | 'data' | 'onReset'>
  vertical: Pick<RowProps, 'value' | 'onChange' | 'label' | 'data' | 'onReset'>
} & Pick<RowProps, 'setting' | 'onX' | 'disabled' | 'max' | 'format' | 'fineStep'> & Partial<Pick<RowProps, 'step'>>

export function AxisSensitivity({ title, hint, separate, horizontal, vertical, ...rest }: Props) {
  const titleId = useId()
  const hintId = useId()
  const shared = { min: 0, step: 0.1, fineStep: 0.01, format: (v: number) => `${Number(v.toFixed(2))}×`, ...rest }
  if (!separate) return <ValueRow {...shared} {...horizontal} label={title} caption={hint} />
  return <div role="group" aria-labelledby={titleId} aria-describedby={hintId} className={styles.axisCard}>
    <div className={styles.axisHeading}>
      <strong id={titleId}>{title}</strong>
      <p id={hintId} className={styles.note}>{hint}</p>
    </div>
    <ValueRow {...shared} {...horizontal} shortLabel="Horizontal" />
    <ValueRow {...shared} {...vertical} shortLabel="Vertical" />
  </div>
}
