import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getKeymapValue, parseSensitivityValues, removeKeymapEntry, updateKeymapEntry } from '../utils/keymap'
import { upsertFlagCommand } from '../utils/config'
import { DEFAULT_HOLD_PRESS_TIME, DEFAULT_WINDOW_SECONDS } from '../constants/defaults'
import { keyName } from '../constants/configKeys'
import { moveGyroSettingChord } from '../utils/gyroSettingsScope'
import { writeVirtualSetting } from '../utils/virtualStickSettings'

const SENS_MODE_KEYS = [
  keyName.MIN_GYRO_THRESHOLD,
  keyName.MAX_GYRO_THRESHOLD,
  keyName.MIN_GYRO_SENS,
  keyName.MAX_GYRO_SENS,
  keyName.GYRO_SENS,
  keyName.ROLL_CONTRIBUTION,
  keyName.ACCEL_CURVE,
  keyName.ACCEL_NATURAL_VHALF,
  keyName.ACCEL_POWER_VREF,
  keyName.ACCEL_POWER_EXPONENT,
  keyName.ACCEL_SIGMOID_MID,
  keyName.ACCEL_SIGMOID_WIDTH,
  keyName.ACCEL_JUMP_TAU,
  'GYRO_OUTPUT', 'GYRO_SPACE', 'GYRO_AXIS_X', 'GYRO_AXIS_Y',
  'GYRO_STICK_DEFLECTION', 'GYRO_DEFLECTION_RANGE', 'GYRO_DEFLECTION_LOCK_EXTENTS',
  'GYRO_HAPTIC_INTENSITY', 'GYRO_HAPTIC_INTERVAL', 'GYRO_HAPTIC_EFFECT', 'GYRO_HAPTIC_SIDE',
  'MOUSE_X_FROM_GYRO_AXIS', 'MOUSE_Y_FROM_GYRO_AXIS', 'TRACKBALL_DECAY',
  'GYRO_CUTOFF_SPEED', 'GYRO_CUTOFF_RECOVERY', 'GYRO_STEADYING', 'GYRO_STEADYING_FLOOR', 'GYRO_SMOOTH_TIME', 'GYRO_SMOOTH_THRESHOLD',
  'GYRO_SMOOTHING_DECAY', 'GYRO_CLICK_DAMPEN', 'GYRO_ANGLE_SNAP', 'GYRO_ANGLE_SNAP_EASE',
  'ONE_EURO_MIN_CUTOFF', 'ONE_EURO_SPEED_COEFF', 'DECEL_BRAKE_STRENGTH', 'DECEL_BRAKE_THRESHOLD',
  'VIRTUAL_STICK_CALIBRATION',
  'MOTION_STICK_MODE', 'MOTION_STICK_AXIS', 'MOTION_DEADZONE_INNER', 'MOTION_DEADZONE_OUTER', 'MOTION_RING_MODE', 'LEAN_THRESHOLD', 'JOYCON_GYRO_MASK', 'JOYCON_MOTION_MASK',
  ...['LEFT', 'RIGHT'].flatMap(side => ['UNDEADZONE_INNER', 'UNDEADZONE_OUTER', 'UNPOWER', 'VIRTUAL_SCALE', 'DEADZONE_PROBE'].map(field => `${side}_STICK_${field}`)),
] as const

const prefixedKey = (key: string, prefix?: string) => (prefix ? `${prefix}${key}` : key)

type SensitivityArgs = {
  configText: string
  // Import-resolved text to read from. Falls back to configText when the
  // profile imports nothing.
  readText?: string
  setConfigText: React.Dispatch<React.SetStateAction<string>>
}

type PendingDual = Record<
  string,
  {
    min?: { x?: string; y?: string }
    max?: { x?: string; y?: string }
    static?: { x?: string; y?: string }
  }
>

const prefixKey = (prefix?: string) => prefix ?? '__base__'

export function useSensitivityConfig({ configText, readText, setConfigText }: SensitivityArgs) {
  // Reads resolve through the imported baseline; writes still land in the
  // profile's own text, so editing an inherited value creates an override.
  const readSource = readText ?? configText
  const [sensitivityView, setSensitivityView] = useState<'base' | 'modeshift'>('base')
  const [pendingDual, setPendingDual] = useState<PendingDual>({})
  const pendingDualRef = useRef<PendingDual>({})
  const hasPendingSensitivityChanges = Object.keys(pendingDual).length > 0

  useEffect(() => {
    pendingDualRef.current = pendingDual
  }, [pendingDual])

  const sensitivity = useMemo(() => parseSensitivityValues(readSource), [readSource])
  const SENS_MODE_REGEX = useMemo(
    () =>
      new RegExp(
        `^\\s*([A-Z0-9+\\-_]+)\\s*,\\s*(${[
          ...SENS_MODE_KEYS,
        ].join('|')})\\s*=`,
        'im'
      ),
    []
  )
  const sensitivityModeshiftButton = useMemo(() => {
    const match = readSource.match(SENS_MODE_REGEX)
    return match ? match[1].toUpperCase() : null
  }, [SENS_MODE_REGEX, readSource])

  useEffect(() => {
    if (!sensitivityModeshiftButton && sensitivityView === 'modeshift') {
      setSensitivityView('base')
    }
  }, [sensitivityModeshiftButton, sensitivityView])

  useEffect(() => {
    setPendingDual(prev => {
      const allowed = new Set<string>([prefixKey()])
      if (sensitivityModeshiftButton) {
        allowed.add(prefixKey(`${sensitivityModeshiftButton},`))
      }
      const filtered: PendingDual = {}
      Object.entries(prev).forEach(([key, value]) => {
        if (allowed.has(key)) {
          filtered[key] = value
        }
      })
      pendingDualRef.current = filtered
      return filtered
    })
  }, [sensitivityModeshiftButton])

  const modeshiftSensitivity = useMemo(() => {
    if (!sensitivityModeshiftButton) return undefined
    return parseSensitivityValues(readSource, { prefix: `${sensitivityModeshiftButton},` })
  }, [readSource, sensitivityModeshiftButton])

  const activeSensitivityPrefix = useMemo(() => {
    if (sensitivityView === 'modeshift' && sensitivityModeshiftButton) {
      return `${sensitivityModeshiftButton},`
    }
    return undefined
  }, [sensitivityView, sensitivityModeshiftButton])

  const resolveSensitivityKey = useCallback(
    (key: string) => {
      return activeSensitivityPrefix ? `${activeSensitivityPrefix}${key}` : key
    },
    [activeSensitivityPrefix]
  )

  const handleSensitivityModeshiftButtonChange = useCallback(
    (value: string) => {
      const nextButton = value || null
      setConfigText(prev => {
        if (sensitivityModeshiftButton && nextButton) return moveGyroSettingChord(prev, sensitivityModeshiftButton, nextButton)
        let next = sensitivityModeshiftButton && !nextButton ? moveGyroSettingChord(prev, sensitivityModeshiftButton, '') : prev
        if (sensitivityModeshiftButton) {
          SENS_MODE_KEYS.forEach(key => {
            next = removeKeymapEntry(next, `${sensitivityModeshiftButton},${key}`)
          })
        }
        if (nextButton) {
          const base = parseSensitivityValues(next)
          if (base.rollContribution !== undefined) {
            next = updateKeymapEntry(next, `${nextButton},${keyName.ROLL_CONTRIBUTION}`, [base.rollContribution])
          }
          if (base.gyroSensX !== undefined) {
            next = updateKeymapEntry(next, `${nextButton},${keyName.GYRO_SENS}`, [
              base.gyroSensX,
              base.gyroSensY ?? base.gyroSensX,
            ])
          } else {
            if (base.minSensX !== undefined || base.minSensY !== undefined) {
              next = updateKeymapEntry(next, `${nextButton},${keyName.MIN_GYRO_SENS}`, [
                base.minSensX ?? 0,
                base.minSensY ?? base.minSensX ?? 0,
              ])
            }
            if (base.maxSensX !== undefined || base.maxSensY !== undefined) {
              next = updateKeymapEntry(next, `${nextButton},${keyName.MAX_GYRO_SENS}`, [
                base.maxSensX ?? 0,
                base.maxSensY ?? base.maxSensX ?? 0,
              ])
            }
            if (base.minThreshold !== undefined) {
              next = updateKeymapEntry(next, `${nextButton},${keyName.MIN_GYRO_THRESHOLD}`, [base.minThreshold])
            }
            if (base.maxThreshold !== undefined) {
              next = updateKeymapEntry(next, `${nextButton},${keyName.MAX_GYRO_THRESHOLD}`, [base.maxThreshold])
            }
            if (base.accelCurve) {
              next = updateKeymapEntry(next, `${nextButton},${keyName.ACCEL_CURVE}`, [base.accelCurve])
            }
            if (base.naturalVHalf !== undefined) {
              next = updateKeymapEntry(next, `${nextButton},${keyName.ACCEL_NATURAL_VHALF}`, [base.naturalVHalf])
            }
            if (base.powerVRef !== undefined) {
              next = updateKeymapEntry(next, `${nextButton},${keyName.ACCEL_POWER_VREF}`, [base.powerVRef])
            }
            if (base.powerExponent !== undefined) {
              next = updateKeymapEntry(next, `${nextButton},${keyName.ACCEL_POWER_EXPONENT}`, [base.powerExponent])
            }
            if (base.sigmoidMid !== undefined) {
              next = updateKeymapEntry(next, `${nextButton},${keyName.ACCEL_SIGMOID_MID}`, [base.sigmoidMid])
            }
            if (base.sigmoidWidth !== undefined) {
              next = updateKeymapEntry(next, `${nextButton},${keyName.ACCEL_SIGMOID_WIDTH}`, [base.sigmoidWidth])
            }
            if (base.jumpTau !== undefined) {
              next = updateKeymapEntry(next, `${nextButton},${keyName.ACCEL_JUMP_TAU}`, [base.jumpTau])
            }
          }
        }
        return next
      })
      if (!nextButton) {
        setSensitivityView('base')
      }
      if (nextButton) {
        setSensitivityView('modeshift')
      }
    },
    [sensitivityModeshiftButton, setConfigText]
  )

  const handleThresholdChange = (key: typeof keyName.MIN_GYRO_THRESHOLD | typeof keyName.MAX_GYRO_THRESHOLD) => (value: string) => {
    if (value === '') {
      setConfigText(prev => removeKeymapEntry(prev, resolveSensitivityKey(key)))
      return
    }
    const next = parseFloat(value)
    if (Number.isNaN(next) || next < 0) return
    setConfigText(prev => updateKeymapEntry(prev, resolveSensitivityKey(key), [next]))
  }

  const makeScalarHandler = (key: string) => (value: string) => {
    const scopedKey = /^(GYRO_|ONE_EURO_|DECEL_)/.test(key) ? resolveSensitivityKey(key) : key
    if (value === '') {
      setConfigText(prev => removeKeymapEntry(prev, scopedKey))
      return
    }
    const next = parseFloat(value)
    if (Number.isNaN(next)) return
    setConfigText(prev => writeVirtualSetting(prev, scopedKey, next))
  }

  const makeStringHandler = (key: string) => (value: string) => {
    const scopedKey = key.startsWith('GYRO_') ? resolveSensitivityKey(key) : key
    if (!value) {
      setConfigText(prev => removeKeymapEntry(prev, scopedKey))
      return
    }
    setConfigText(prev => updateKeymapEntry(prev, scopedKey, [value]))
  }

  const handleCutoffSpeedChange = makeScalarHandler(keyName.GYRO_CUTOFF_SPEED)
  const handleSteadyingFloorChange = (axis: 'X' | 'Y', value: string) => {
    const prefix = activeSensitivityPrefix
    const parsed = parseSensitivityValues(readSource, { prefix })
    const base = parseSensitivityValues(readSource)
    const number = value.trim() === '' ? 0 : Number(value)
    if (!Number.isFinite(number) || number < 0) return
    const x = axis === 'X' ? number : parsed.steadyingFloorX ?? base.steadyingFloorX ?? 0
    const y = axis === 'Y' ? number : parsed.steadyingFloorY ?? base.steadyingFloorY ?? base.steadyingFloorX ?? 0
    setConfigText(previous => updateKeymapEntry(previous, prefixedKey(keyName.GYRO_STEADYING_FLOOR, prefix), [x, y]))
  }
  const handleCutoffRecoveryChange = makeScalarHandler(keyName.GYRO_CUTOFF_RECOVERY)
  const handleSmoothTimeChange = makeScalarHandler(keyName.GYRO_SMOOTH_TIME)
  const handleSmoothThresholdChange = makeScalarHandler(keyName.GYRO_SMOOTH_THRESHOLD)
  const handleSmoothingDecayChange = (value: string) => {
    const upper = value.trim().toUpperCase()
    if (!upper || upper === 'OFF') {
      setConfigText(prev => sensitivityView === 'modeshift' ? updateKeymapEntry(prev, resolveSensitivityKey(keyName.GYRO_SMOOTHING_DECAY), ['OFF']) : removeKeymapEntry(prev, keyName.GYRO_SMOOTHING_DECAY))
      return
    }
    setConfigText(prev => updateKeymapEntry(prev, resolveSensitivityKey(keyName.GYRO_SMOOTHING_DECAY), [upper]))
  }
  const handleOneEuroFilterChange = (value: string) => {
    const enabled = value.trim().toUpperCase() === 'ON'
    setConfigText(prev => upsertFlagCommand(prev, keyName.ONE_EURO_FILTER, enabled))
  }
  const handleOneEuroMinCutoffChange = makeScalarHandler(keyName.ONE_EURO_MIN_CUTOFF)
  const handleOneEuroSpeedCoeffChange = makeScalarHandler(keyName.ONE_EURO_SPEED_COEFF)
  const handleAngleSnapChange = makeScalarHandler(keyName.GYRO_ANGLE_SNAP)
  const handleAngleSnapSmoothChange = (value: string) => {
    const upper = value.trim().toUpperCase()
    if (!upper || upper === 'OFF') {
      setConfigText(prev => sensitivityView === 'modeshift' ? updateKeymapEntry(prev, resolveSensitivityKey(keyName.GYRO_ANGLE_SNAP_EASE), ['OFF']) : removeKeymapEntry(prev, keyName.GYRO_ANGLE_SNAP_EASE))
      return
    }
    setConfigText(prev => updateKeymapEntry(prev, resolveSensitivityKey(keyName.GYRO_ANGLE_SNAP_EASE), [upper]))
  }
  const handleDecelBrakeStrengthChange = makeScalarHandler(keyName.DECEL_BRAKE_STRENGTH)
  const handleDecelBrakeThresholdChange = makeScalarHandler(keyName.DECEL_BRAKE_THRESHOLD)
  const handleGyroClickDampenChange = makeScalarHandler(keyName.GYRO_CLICK_DAMPEN)
  const handleTickTimeChange = makeScalarHandler(keyName.TICK_TIME)
  const handleHoldPressTimeChange = makeScalarHandler(keyName.HOLD_PRESS_TIME)
  const makeWindowHandler = (key: typeof keyName.DBL_PRESS_WINDOW | typeof keyName.SIM_PRESS_WINDOW) => (value: string) => {
    if (value === '') {
      setConfigText(prev => removeKeymapEntry(prev, key))
      return
    }
    const seconds = parseFloat(value)
    if (Number.isNaN(seconds)) return
    const millis = Math.max(0, Math.round(seconds * 1000))
    setConfigText(prev => updateKeymapEntry(prev, key, [millis]))
  }
  const handleDoublePressWindowChange = makeWindowHandler(keyName.DBL_PRESS_WINDOW)
  const handleSimPressWindowChange = makeWindowHandler(keyName.SIM_PRESS_WINDOW)

  const handleTriggerThresholdChange = useCallback((value: string) => {
    if (value === '') {
      setConfigText(prev => removeKeymapEntry(prev, keyName.TRIGGER_THRESHOLD))
      return
    }
    const next = parseFloat(value)
    if (!Number.isFinite(next)) return
    const clamped = Math.min(1, Math.max(-1, next))
    setConfigText(prev => writeVirtualSetting(prev, keyName.TRIGGER_THRESHOLD, clamped))
  }, [setConfigText])

  const handleGyroSpaceChange = makeStringHandler(keyName.GYRO_SPACE)
  const handleGyroAxisXChange = (value: string) => {
    if (!value) {
      setConfigText(prev => sensitivityView === 'modeshift' ? updateKeymapEntry(prev, resolveSensitivityKey(keyName.GYRO_AXIS_X), ['STANDARD']) : removeKeymapEntry(prev, keyName.GYRO_AXIS_X))
      return
    }
    setConfigText(prev => updateKeymapEntry(prev, resolveSensitivityKey(keyName.GYRO_AXIS_X), [value]))
  }
  const handleGyroAxisYChange = (value: string) => {
    if (!value) {
      setConfigText(prev => sensitivityView === 'modeshift' ? updateKeymapEntry(prev, resolveSensitivityKey(keyName.GYRO_AXIS_Y), ['STANDARD']) : removeKeymapEntry(prev, keyName.GYRO_AXIS_Y))
      return
    }
    setConfigText(prev => updateKeymapEntry(prev, resolveSensitivityKey(keyName.GYRO_AXIS_Y), [value]))
  }
  const handleGyroOutputChange = (value: string) => {
    if (!value) {
      setConfigText(prev => removeKeymapEntry(prev, keyName.GYRO_OUTPUT))
      return
    }
    setConfigText(prev => updateKeymapEntry(prev, keyName.GYRO_OUTPUT, [value]))
  }

  // The pair an edit completes: the profile's own values, and whatever it
  // inherits for the rest. Reading only the profile's own text made editing
  // one axis of an imported pair write the other as 0 (MIN_GYRO_SENS = 3 0
  // under a template's 2 1.5) -- finalizePendingValues has the same merge.
  const ownOverInherited = (own: string, prefix?: string) => {
    const options = prefix ? { prefix } : undefined
    const merged = { ...parseSensitivityValues(readSource, options) }
    for (const [field, value] of Object.entries(parseSensitivityValues(own, options))) {
      if (value !== undefined) (merged as Record<string, unknown>)[field] = value
    }
    return merged
  }

  const handleDualSensChange = (key: typeof keyName.MIN_GYRO_SENS | typeof keyName.MAX_GYRO_SENS, index: 0 | 1) => (value: string) => {
    const keyPrefix = prefixKey(activeSensitivityPrefix)
    const axisKey = index === 0 ? 'x' : 'y'
    const nextPending = { ...pendingDual }
    const currentPending = nextPending[keyPrefix] ?? {}
    const nextMin = { ...(currentPending.min ?? {}) }
    const nextMax = { ...(currentPending.max ?? {}) }

    if (value === '') {
      if (key === keyName.MIN_GYRO_SENS) {
        nextMin[axisKey] = ''
      } else {
        nextMax[axisKey] = ''
      }
      nextPending[keyPrefix] = {
        min: Object.keys(nextMin).length ? nextMin : undefined,
        max: Object.keys(nextMax).length ? nextMax : undefined,
      }
      setPendingDual(nextPending)
      return
    }

    const parsedValue = parseFloat(value)
    if (Number.isNaN(parsedValue) || parsedValue < 0) return

    if (key === keyName.MIN_GYRO_SENS) {
      nextMin[axisKey] = value
    } else {
      nextMax[axisKey] = value
    }
    nextPending[keyPrefix] = {
      min: Object.keys(nextMin).length ? nextMin : undefined,
      max: Object.keys(nextMax).length ? nextMax : undefined,
    }
    setPendingDual(nextPending)

    setConfigText(prev => {
      const parsed = ownOverInherited(prev, activeSensitivityPrefix)
      const pendingForPrefix = nextPending[keyPrefix] ?? {}
      const current =
        key === keyName.MIN_GYRO_SENS
          ? [
              pendingForPrefix.min?.x === '' ? 0 : pendingForPrefix.min?.x !== undefined ? parseFloat(pendingForPrefix.min.x) : parsed.minSensX ?? 0,
              pendingForPrefix.min?.y === '' ? 0 : pendingForPrefix.min?.y !== undefined ? parseFloat(pendingForPrefix.min.y) : parsed.minSensY ?? parsed.minSensX ?? 0,
            ]
          : [
              pendingForPrefix.max?.x === '' ? 0 : pendingForPrefix.max?.x !== undefined ? parseFloat(pendingForPrefix.max.x) : parsed.maxSensX ?? 0,
              pendingForPrefix.max?.y === '' ? 0 : pendingForPrefix.max?.y !== undefined ? parseFloat(pendingForPrefix.max.y) : parsed.maxSensY ?? parsed.maxSensX ?? 0,
            ]
      current[index] = parsedValue
      return updateKeymapEntry(prev, resolveSensitivityKey(key), current)
    })
  }

  // Both axes of MIN_GYRO_SENS or MAX_GYRO_SENS in one write. The curve
  // editor's handles move X and Y together, and two handleDualSensChange calls
  // in one tick would each build on the same stale pending drafts, so the
  // second would put the first axis back.
  const handleDualSensPairChange = (key: typeof keyName.MIN_GYRO_SENS | typeof keyName.MAX_GYRO_SENS, x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0) return
    const keyPrefix = prefixKey(activeSensitivityPrefix)
    const which = key === keyName.MIN_GYRO_SENS ? 'min' : 'max'
    setPendingDual(previous => ({ ...previous, [keyPrefix]: { ...(previous[keyPrefix] ?? {}), [which]: { x: String(x), y: String(y) } } }))
    setConfigText(prev => updateKeymapEntry(prev, resolveSensitivityKey(key), [x, y]))
  }

  const handleStaticSensChange = (index: 0 | 1) => (value: string) => {
    const keyPrefix = prefixKey(activeSensitivityPrefix)
    const axisKey = index === 0 ? 'x' : 'y'
    const nextPending = { ...pendingDual }
    const currentPending = nextPending[keyPrefix] ?? {}
    const nextStatic = { ...(currentPending.static ?? {}) }

    if (value === '') {
      nextStatic[axisKey] = ''
      nextPending[keyPrefix] = { ...currentPending, static: nextStatic }
      setPendingDual(nextPending)
      return
    }

    const parsedValue = parseFloat(value)
    if (Number.isNaN(parsedValue) || parsedValue < 0) return

    nextStatic[axisKey] = value
    nextPending[keyPrefix] = { ...currentPending, static: nextStatic }
    setPendingDual(nextPending)

    setConfigText(prev => {
      const parsed = ownOverInherited(prev, activeSensitivityPrefix)
      const pendingForPrefix = nextPending[keyPrefix] ?? {}
      const baseX =
        pendingForPrefix.static?.x === ''
          ? 0
          : pendingForPrefix.static?.x !== undefined
            ? parseFloat(pendingForPrefix.static.x)
            : parsed.gyroSensX ?? parsed.minSensX ?? parsed.maxSensX ?? 1
      const baseY =
        pendingForPrefix.static?.y === ''
          ? 0
          : pendingForPrefix.static?.y !== undefined
            ? parseFloat(pendingForPrefix.static.y)
            : parsed.gyroSensY ??
              parsed.minSensY ??
              parsed.minSensX ??
              parsed.maxSensY ??
              parsed.maxSensX ??
              parsed.gyroSensX ??
              1
      const current: [number, number] = [baseX, baseY]
      current[index] = parsedValue
      return updateKeymapEntry(prev, resolveSensitivityKey(keyName.GYRO_SENS), current)
    })
  }

  const handleRollContributionChange = useCallback(
    (value: string) => {
      if (value === '') {
        setConfigText(prev => removeKeymapEntry(prev, resolveSensitivityKey(keyName.ROLL_CONTRIBUTION)))
        return
      }
      const parsed = parseFloat(value)
      if (!Number.isFinite(parsed)) return
      const clamped = Math.max(-100, Math.min(100, Math.round(parsed)))
      setConfigText(prev => updateKeymapEntry(prev, resolveSensitivityKey(keyName.ROLL_CONTRIBUTION), [clamped]))
    },
    [resolveSensitivityKey, setConfigText]
  )

  const handleInGameSensChange = (value: string) => {
    if (value === '') {
      setConfigText(prev => removeKeymapEntry(prev, keyName.IN_GAME_SENS))
      return
    }
    const next = parseFloat(value)
    if (Number.isNaN(next)) return
    setConfigText(prev => updateKeymapEntry(prev, keyName.IN_GAME_SENS, [next]))
  }

  const handleRealWorldCalibrationChange = (value: string) => {
    if (value === '') {
      setConfigText(prev => removeKeymapEntry(prev, keyName.REAL_WORLD_CALIBRATION))
      return
    }
    const next = parseFloat(value)
    if (Number.isNaN(next)) return
    setConfigText(prev => updateKeymapEntry(prev, keyName.REAL_WORLD_CALIBRATION, [next]))
  }

  const switchToStaticMode = (prefix?: string) => {
    setConfigText(prev => {
      const values = parseSensitivityValues(prev, prefix ? { prefix } : undefined)
      const hasExistingStatic = values.gyroSensX !== undefined
      const hasAccelFields =
        values.minSensX !== undefined ||
        values.maxSensX !== undefined ||
        values.minThreshold !== undefined ||
        values.maxThreshold !== undefined ||
        values.accelCurve !== undefined ||
        values.naturalVHalf !== undefined ||
        values.powerVRef !== undefined ||
        values.powerExponent !== undefined ||
        values.sigmoidMid !== undefined ||
        values.sigmoidWidth !== undefined ||
        values.jumpTau !== undefined
      if (!hasExistingStatic && !hasAccelFields) {
        return prev
      }
      const defaultX = values.gyroSensX ?? values.minSensX ?? values.maxSensX ?? 1
      const defaultY = values.gyroSensY ?? values.minSensY ?? values.maxSensY ?? defaultX
      let next = updateKeymapEntry(prev, prefixedKey(keyName.GYRO_SENS, prefix), [defaultX, defaultY])
      ;[
        keyName.MIN_GYRO_SENS,
        keyName.MAX_GYRO_SENS,
        keyName.MIN_GYRO_THRESHOLD,
        keyName.MAX_GYRO_THRESHOLD,
        keyName.ACCEL_CURVE,
        keyName.ACCEL_NATURAL_VHALF,
        keyName.ACCEL_POWER_VREF,
        keyName.ACCEL_POWER_EXPONENT,
        keyName.ACCEL_SIGMOID_MID,
        keyName.ACCEL_SIGMOID_WIDTH,
        keyName.ACCEL_JUMP_TAU,
      ].forEach(key => {
        next = removeKeymapEntry(next, prefixedKey(key, prefix))
      })
      return next
    })
  }

  const handleAccelCurveChange = useCallback(
    (value: string) => {
      const upper = value.trim().toUpperCase()
      setConfigText(prev => {
        let next = prev
        if (!upper || upper === 'LINEAR') {
          next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_CURVE))
          next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_NATURAL_VHALF))
          next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_POWER_VREF))
          next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_POWER_EXPONENT))
          next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_SIGMOID_MID))
          next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_SIGMOID_WIDTH))
          next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_JUMP_TAU))
          return next
        }
        if (upper === 'NATURAL' || upper === 'POWER' || upper === 'QUADRATIC' || upper === 'SIGMOID' || upper === 'JUMP') {
          next = updateKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_CURVE), [upper])
          if (upper === 'NATURAL') {
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_POWER_VREF))
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_POWER_EXPONENT))
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_SIGMOID_MID))
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_SIGMOID_WIDTH))
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_JUMP_TAU))
          } else if (upper === 'POWER') {
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_NATURAL_VHALF))
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_SIGMOID_MID))
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_SIGMOID_WIDTH))
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_JUMP_TAU))
          } else if (upper === 'SIGMOID') {
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_NATURAL_VHALF))
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_POWER_VREF))
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_POWER_EXPONENT))
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_JUMP_TAU))
          } else if (upper === 'JUMP') {
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_NATURAL_VHALF))
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_POWER_VREF))
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_POWER_EXPONENT))
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_SIGMOID_MID))
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_SIGMOID_WIDTH))
          } else {
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_NATURAL_VHALF))
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_POWER_VREF))
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_POWER_EXPONENT))
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_SIGMOID_MID))
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_SIGMOID_WIDTH))
            next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_JUMP_TAU))
          }
        }
        return next
      })
    },
    [resolveSensitivityKey, setConfigText]
  )

  const handleNaturalVHalfChange = useCallback(
    (value: string) => {
      if (value === '') {
        setConfigText(prev => removeKeymapEntry(prev, resolveSensitivityKey(keyName.ACCEL_NATURAL_VHALF)))
        return
      }
      const parsed = parseFloat(value)
      if (!Number.isFinite(parsed) || parsed <= 0) return
      setConfigText(prev => {
        let next = updateKeymapEntry(prev, resolveSensitivityKey(keyName.ACCEL_NATURAL_VHALF), [parsed])
        next = updateKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_CURVE), ['NATURAL'])
        next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_POWER_VREF))
        next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_POWER_EXPONENT))
        return next
      })
    },
    [resolveSensitivityKey, setConfigText]
  )

  const handlePowerVRefChange = useCallback(
    (value: string) => {
      if (value === '') {
        setConfigText(prev => removeKeymapEntry(prev, resolveSensitivityKey(keyName.ACCEL_POWER_VREF)))
        return
      }
      const parsed = parseFloat(value)
      if (!Number.isFinite(parsed) || parsed <= 0) return
      setConfigText(prev => {
        let next = updateKeymapEntry(prev, resolveSensitivityKey(keyName.ACCEL_POWER_VREF), [parsed])
        next = updateKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_CURVE), ['POWER'])
        next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_NATURAL_VHALF))
        return next
      })
    },
    [resolveSensitivityKey, setConfigText]
  )

  const handlePowerExponentChange = useCallback(
    (value: string) => {
      if (value === '') {
        setConfigText(prev => removeKeymapEntry(prev, resolveSensitivityKey(keyName.ACCEL_POWER_EXPONENT)))
        return
      }
      const parsed = parseFloat(value)
      if (!Number.isFinite(parsed) || parsed <= 0) return
      setConfigText(prev => {
        let next = updateKeymapEntry(prev, resolveSensitivityKey(keyName.ACCEL_POWER_EXPONENT), [parsed])
        next = updateKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_CURVE), ['POWER'])
        next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_NATURAL_VHALF))
        return next
      })
    },
    [resolveSensitivityKey, setConfigText]
  )

  const handleJumpTauChange = useCallback(
    (value: string) => {
      if (value === '') {
        setConfigText(prev => removeKeymapEntry(prev, resolveSensitivityKey(keyName.ACCEL_JUMP_TAU)))
        return
      }
      const parsed = parseFloat(value)
      if (!Number.isFinite(parsed) || parsed < 0) return
      setConfigText(prev => {
        let next = updateKeymapEntry(prev, resolveSensitivityKey(keyName.ACCEL_JUMP_TAU), [parsed])
        next = updateKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_CURVE), ['JUMP'])
        next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_NATURAL_VHALF))
        next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_POWER_VREF))
        next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_POWER_EXPONENT))
        next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_SIGMOID_MID))
        next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_SIGMOID_WIDTH))
        return next
      })
    },
    [resolveSensitivityKey, setConfigText]
  )

  const handleSigmoidMidChange = useCallback(
    (value: string) => {
      if (value === '') {
        setConfigText(prev => removeKeymapEntry(prev, resolveSensitivityKey(keyName.ACCEL_SIGMOID_MID)))
        return
      }
      const parsed = parseFloat(value)
      if (!Number.isFinite(parsed)) return
      setConfigText(prev => {
        let next = updateKeymapEntry(prev, resolveSensitivityKey(keyName.ACCEL_SIGMOID_MID), [parsed])
        next = updateKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_CURVE), ['SIGMOID'])
        next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_NATURAL_VHALF))
        next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_POWER_VREF))
        next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_POWER_EXPONENT))
        return next
      })
    },
    [resolveSensitivityKey, setConfigText]
  )

  const handleSigmoidWidthChange = useCallback(
    (value: string) => {
      if (value === '') {
        setConfigText(prev => removeKeymapEntry(prev, resolveSensitivityKey(keyName.ACCEL_SIGMOID_WIDTH)))
        return
      }
      const parsed = parseFloat(value)
      if (!Number.isFinite(parsed) || parsed <= 0) return
      setConfigText(prev => {
        let next = updateKeymapEntry(prev, resolveSensitivityKey(keyName.ACCEL_SIGMOID_WIDTH), [parsed])
        next = updateKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_CURVE), ['SIGMOID'])
        next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_NATURAL_VHALF))
        next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_POWER_VREF))
        next = removeKeymapEntry(next, resolveSensitivityKey(keyName.ACCEL_POWER_EXPONENT))
        return next
      })
    },
    [resolveSensitivityKey, setConfigText]
  )

  const switchToAccelMode = (prefix?: string) => {
    setConfigText(prev => {
      const values = parseSensitivityValues(prev, prefix ? { prefix } : undefined)
      if (values.gyroSensX === undefined) {
        return prev
      }
      const defaultX = values.gyroSensX ?? 1
      const defaultY = values.gyroSensY ?? defaultX
      let next = removeKeymapEntry(prev, prefixedKey(keyName.GYRO_SENS, prefix))
      next = updateKeymapEntry(next, prefixedKey(keyName.MIN_GYRO_SENS, prefix), [
        values.minSensX ?? defaultX,
        values.minSensY ?? defaultY,
      ])
      next = updateKeymapEntry(next, prefixedKey(keyName.MAX_GYRO_SENS, prefix), [
        values.maxSensX ?? defaultX,
        values.maxSensY ?? defaultY,
      ])
      next = updateKeymapEntry(next, prefixedKey(keyName.MIN_GYRO_THRESHOLD, prefix), [values.minThreshold ?? 0])
      next = updateKeymapEntry(next, prefixedKey(keyName.MAX_GYRO_THRESHOLD, prefix), [values.maxThreshold ?? 100])
      next = updateKeymapEntry(next, prefixedKey(keyName.ACCEL_CURVE, prefix), ['LINEAR'])
      next = removeKeymapEntry(next, prefixedKey(keyName.ACCEL_NATURAL_VHALF, prefix))
      next = removeKeymapEntry(next, prefixedKey(keyName.ACCEL_POWER_VREF, prefix))
      next = removeKeymapEntry(next, prefixedKey(keyName.ACCEL_POWER_EXPONENT, prefix))
      next = removeKeymapEntry(next, prefixedKey(keyName.ACCEL_SIGMOID_MID, prefix))
      next = removeKeymapEntry(next, prefixedKey(keyName.ACCEL_SIGMOID_WIDTH, prefix))
      next = removeKeymapEntry(next, prefixedKey(keyName.ACCEL_JUMP_TAU, prefix))
      return next
    })
  }

  const holdPressTimeState = useMemo(() => {
    const raw = getKeymapValue(readSource, keyName.HOLD_PRESS_TIME)
    if (raw) {
      const parsed = parseFloat(raw)
      if (Number.isFinite(parsed)) {
        return { value: parsed, isCustom: true }
      }
    }
    return { value: DEFAULT_HOLD_PRESS_TIME, isCustom: false }
  }, [readSource])
  const holdPressTimeSeconds = holdPressTimeState.value
  const holdPressTimeIsCustom = holdPressTimeState.isCustom
  const doublePressWindowState = useMemo(() => {
    const raw = getKeymapValue(readSource, keyName.DBL_PRESS_WINDOW)
    if (raw) {
      const parsed = parseFloat(raw)
      if (Number.isFinite(parsed)) {
        return { value: parsed / 1000, isCustom: true }
      }
    }
    return { value: DEFAULT_WINDOW_SECONDS, isCustom: false }
  }, [readSource])
  const doublePressWindowSeconds = doublePressWindowState.value
  const doublePressWindowIsCustom = doublePressWindowState.isCustom
  const simPressWindowState = useMemo(() => {
    const raw = getKeymapValue(readSource, keyName.SIM_PRESS_WINDOW)
    if (raw) {
      const parsed = parseFloat(raw)
      if (Number.isFinite(parsed)) {
        return { value: parsed / 1000, isCustom: true }
      }
    }
    return { value: DEFAULT_WINDOW_SECONDS, isCustom: false }
  }, [readSource])
  const simPressWindowSeconds = simPressWindowState.value
  const simPressWindowIsCustom = simPressWindowState.isCustom

  const lightBarColor = useMemo(() => {
    const raw = getKeymapValue(readSource, keyName.LIGHT_BAR)
    if (raw && /^x[0-9a-f]{6}$/i.test(raw.trim())) {
      return `#${raw.trim().slice(1)}`
    }
    return null
  }, [readSource])

  const handleLightBarChange = useCallback((hexColor: string | null) => {
    if (!hexColor) {
      setConfigText(prev => removeKeymapEntry(prev, keyName.LIGHT_BAR))
      return
    }
    const jsm = `x${hexColor.replace('#', '').toLowerCase()}`
    setConfigText(prev => updateKeymapEntry(prev, keyName.LIGHT_BAR, [jsm]))
  }, [setConfigText])

  const triggerThresholdValue = useMemo(() => {
    const raw = getKeymapValue(readSource, keyName.TRIGGER_THRESHOLD)
    if (raw) {
      const parsed = parseFloat(raw)
      if (Number.isFinite(parsed)) {
        return Math.min(1, Math.max(-1, parsed))
      }
    }
    return 0
  }, [readSource])

  const hasAccelValues = (values?: ReturnType<typeof parseSensitivityValues>) => {
    if (!values) return false
    return (
      values.minSensX !== undefined ||
      values.minSensY !== undefined ||
      values.maxSensX !== undefined ||
      values.maxSensY !== undefined ||
      values.minThreshold !== undefined ||
      values.maxThreshold !== undefined ||
      values.accelCurve !== undefined ||
      values.naturalVHalf !== undefined ||
      values.powerVRef !== undefined ||
      values.powerExponent !== undefined ||
      values.sigmoidMid !== undefined ||
      values.sigmoidWidth !== undefined ||
      values.jumpTau !== undefined
    )
  }

  const baseMode: 'static' | 'accel' =
    sensitivity.gyroSensX !== undefined ? 'static' : hasAccelValues(sensitivity) ? 'accel' : 'static'
  const modeshiftMode: 'static' | 'accel' =
    modeshiftSensitivity?.gyroSensX !== undefined
      ? 'static'
      : hasAccelValues(modeshiftSensitivity)
        ? 'accel'
        : 'static'

  const baseModeDerivedRef = useRef(baseMode)
  const modeshiftModeDerivedRef = useRef(modeshiftMode)
  const [selectedBaseMode, setSelectedBaseMode] = useState<'static' | 'accel'>(baseMode)
  const [selectedModeshiftMode, setSelectedModeshiftMode] = useState<'static' | 'accel'>(modeshiftMode)

  const displaySensitivity = useMemo(() => {
    const activeValues = activeSensitivityPrefix
      ? modeshiftSensitivity ?? parseSensitivityValues(readSource, { prefix: activeSensitivityPrefix })
      : sensitivity
    const clone = { ...activeValues }
    const keyPrefix = prefixKey(activeSensitivityPrefix)
    const pending = pendingDual[keyPrefix] ?? {}
    if (pending.min?.x !== undefined) clone.minSensX = pending.min.x === '' ? undefined : parseFloat(pending.min.x)
    if (pending.min?.y !== undefined) clone.minSensY = pending.min.y === '' ? undefined : parseFloat(pending.min.y)
    if (pending.max?.x !== undefined) clone.maxSensX = pending.max.x === '' ? undefined : parseFloat(pending.max.x)
    if (pending.max?.y !== undefined) clone.maxSensY = pending.max.y === '' ? undefined : parseFloat(pending.max.y)
    if (pending.static?.x !== undefined) clone.gyroSensX = pending.static.x === '' ? undefined : parseFloat(pending.static.x)
    if (pending.static?.y !== undefined) clone.gyroSensY = pending.static.y === '' ? undefined : parseFloat(pending.static.y)
    if (clone.gyroSpace === undefined) clone.gyroSpace = sensitivity.gyroSpace
    if (clone.rollContribution === undefined) clone.rollContribution = sensitivity.rollContribution
    return clone
  }, [activeSensitivityPrefix, readSource, modeshiftSensitivity, pendingDual, sensitivity])

  // What finalizing would write, without doing it: no state is touched, so it
  // is safe to call while rendering (useKeymapConfig's unsaved-changes check).
  const previewPendingValues = useCallback((drafts: PendingDual = pendingDualRef.current): string => {
    // This returns the text that gets SAVED, so it must build on the profile's
    // own text. Starting from the import-resolved text would write every
    // imported line into the profile and dissolve the import.
    let next = configText
    const allowed = new Set<string>([prefixKey()])
    if (sensitivityModeshiftButton) {
      allowed.add(prefixKey(`${sensitivityModeshiftButton},`))
    }
    Object.entries(drafts).forEach(([key, pending]) => {
      if (!allowed.has(key)) return
      const prefix = key === '__base__' ? undefined : key
      const mode = key === '__base__' ? selectedBaseMode : selectedModeshiftMode
      // An override only writes the components the user actually touched, and
      // fills the rest from the current value. That value may be inherited, so
      // the profile's own text is read first and anything it does not set
      // falls back to the resolved text -- otherwise editing one axis of an
      // inherited pair would silently zero the other.
      const own = parseSensitivityValues(next, prefix ? { prefix } : undefined)
      const effective = parseSensitivityValues(readSource, prefix ? { prefix } : undefined)
      const parsed = { ...effective } as typeof own
      for (const [field, value] of Object.entries(own)) {
        if (value !== undefined) (parsed as Record<string, unknown>)[field] = value
      }
      if (pending.min && mode !== 'static') {
        const clearedX = pending.min.x === ''
        const clearedY = pending.min.y === ''
        if (clearedX && clearedY) {
          next = removeKeymapEntry(next, prefixedKey(keyName.MIN_GYRO_SENS, prefix))
        } else {
          const minX =
            clearedX
              ? 0
              : pending.min.x !== undefined
                ? parseFloat(pending.min.x)
                : parsed.minSensX ?? 0
          const minY =
            clearedY
              ? 0
              : pending.min.y !== undefined
                ? parseFloat(pending.min.y)
                : parsed.minSensY ?? parsed.minSensX ?? 0
          next = updateKeymapEntry(next, prefixedKey(keyName.MIN_GYRO_SENS, prefix), [minX, minY])
        }
      }
      if (pending.max && mode !== 'static') {
        const clearedX = pending.max.x === ''
        const clearedY = pending.max.y === ''
        if (clearedX && clearedY) {
          next = removeKeymapEntry(next, prefixedKey(keyName.MAX_GYRO_SENS, prefix))
        } else {
          const maxX =
            clearedX
              ? 0
              : pending.max.x !== undefined
                ? parseFloat(pending.max.x)
                : parsed.maxSensX ?? 0
          const maxY =
            clearedY
              ? 0
              : pending.max.y !== undefined
                ? parseFloat(pending.max.y)
                : parsed.maxSensY ?? parsed.maxSensX ?? 0
          next = updateKeymapEntry(next, prefixedKey(keyName.MAX_GYRO_SENS, prefix), [maxX, maxY])
        }
      }
      if (pending.static && mode === 'static') {
        const clearedX = pending.static.x === ''
        const clearedY = pending.static.y === ''
        if (clearedX && clearedY) {
          next = removeKeymapEntry(next, prefixedKey(keyName.GYRO_SENS, prefix))
        } else {
          const x =
            clearedX
              ? 0
              : pending.static.x !== undefined
                ? parseFloat(pending.static.x)
                : parsed.gyroSensX ?? parsed.minSensX ?? parsed.maxSensX ?? 0
          const y =
            clearedY
              ? 0
              : pending.static.y !== undefined
                ? parseFloat(pending.static.y)
                : parsed.gyroSensY ??
                  parsed.minSensY ??
                  parsed.minSensX ??
                  parsed.maxSensY ??
                  parsed.maxSensX ??
                  parsed.gyroSensX ??
                  0
          next = updateKeymapEntry(next, prefixedKey(keyName.GYRO_SENS, prefix), [x, y])
        }
      }
    })
    return next
  }, [configText, readSource, selectedBaseMode, selectedModeshiftMode, sensitivityModeshiftButton])

  const finalizePendingValues = useCallback((): string => {
    const next = previewPendingValues()
    setPendingDual({})
    pendingDualRef.current = {}
    if (next !== readSource) {
      setConfigText(next)
    }
    return next
  }, [previewPendingValues, readSource, setConfigText])

  const resetPendingSensitivityChanges = useCallback(() => {
    setPendingDual({})
    pendingDualRef.current = {}
  }, [])

  useEffect(() => {
    if (selectedBaseMode === baseModeDerivedRef.current && baseMode !== baseModeDerivedRef.current) {
      setSelectedBaseMode(baseMode)
    }
    baseModeDerivedRef.current = baseMode
  }, [baseMode, selectedBaseMode])

  useEffect(() => {
    if (selectedModeshiftMode === modeshiftModeDerivedRef.current && modeshiftMode !== modeshiftModeDerivedRef.current) {
      setSelectedModeshiftMode(modeshiftMode)
    }
    modeshiftModeDerivedRef.current = modeshiftMode
  }, [modeshiftMode, selectedModeshiftMode])

  const handleModeSelection = (mode: 'static' | 'accel', prefix?: string) => {
    if (mode === 'static') {
      switchToStaticMode(prefix)
      if (prefix) {
        setSelectedModeshiftMode('static')
      } else {
        setSelectedBaseMode('static')
      }
      return
    }
    switchToAccelMode(prefix)
    if (prefix) {
      setSelectedModeshiftMode('accel')
    } else {
      setSelectedBaseMode('accel')
    }
  }

  return {
    sensitivityView,
    setSensitivityView,
    sensitivity: displaySensitivity,
    sensitivityModeshiftButton,
    modeshiftSensitivity,
    activeSensitivityPrefix,
    baseMode,
    modeshiftMode,
    selectedBaseMode,
    selectedModeshiftMode,
    holdPressTimeSeconds,
    holdPressTimeIsCustom,
    doublePressWindowSeconds,
    doublePressWindowIsCustom,
    simPressWindowSeconds,
    simPressWindowIsCustom,
    lightBarColor,
    handleLightBarChange,
    triggerThresholdValue,
    handleSensitivityModeshiftButtonChange,
    handleThresholdChange,
    handleCutoffSpeedChange,
    handleCutoffRecoveryChange,
    handleSteadyingFloorChange,
    handleSmoothTimeChange,
    handleSmoothThresholdChange,
    handleSmoothingDecayChange,
    handleOneEuroFilterChange,
    handleOneEuroMinCutoffChange,
    handleOneEuroSpeedCoeffChange,
    handleAngleSnapChange,
    handleAngleSnapSmoothChange,
    handleDecelBrakeStrengthChange,
    handleDecelBrakeThresholdChange,
    handleGyroClickDampenChange,
    handleTickTimeChange,
    handleHoldPressTimeChange,
    handleDoublePressWindowChange,
    handleSimPressWindowChange,
    handleTriggerThresholdChange,
    handleGyroSpaceChange,
    handleGyroAxisXChange,
    handleGyroAxisYChange,
    handleGyroOutputChange,
    handleDualSensChange,
    handleDualSensPairChange,
    handleStaticSensChange,
    handleRollContributionChange,
    handleModeSelection,
    handleInGameSensChange,
    handleRealWorldCalibrationChange,
    finalizePendingValues,
    switchToStaticMode,
    handleAccelCurveChange,
    handleNaturalVHalfChange,
    handlePowerVRefChange,
    handlePowerExponentChange,
    handleJumpTauChange,
    handleSigmoidMidChange,
    handleSigmoidWidthChange,
    switchToAccelMode,
    hasPendingSensitivityChanges,
    pendingSensitivity: pendingDual,
    previewPendingValues,
    resetPendingSensitivityChanges,
  }
}
