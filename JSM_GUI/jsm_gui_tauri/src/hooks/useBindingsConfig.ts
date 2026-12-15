import { migrateVirtualBindings } from '../utils/virtualController'
import { useMemo } from 'react'
import {
  BindingSlot,
  BindingWriteMode,
  getKeymapValue,
  isTrackballBindingPresent,
  removeComboBindingLine,
  removeKeymapEntry,
  setBindingLine,
  setComboBindingLine,
  setDoubleBinding,
  setHoldBinding,
  setTapBinding,
  updateKeymapEntry,
} from '../utils/keymap'
import { bindingSpecialKeys, keyName } from '../constants/configKeys'
import type { GyroActivationMode } from '../utils/gyroActivation'
import { activationInputs, activationWithInputs, parseGyroActivation, writeGyroActivation } from '../utils/gyroActivation'
import { bindingTargetAlias } from '../utils/bindingAliases'
import {
  analyzeVirtualControllerConfig,
  normalizeVirtualControllerType,
  type VirtualControllerType,
} from '../utils/virtualController'
import {
  applyGamepadPassthrough,
  applyWasdBindings,
  type DirectionalSetId,
  type VirtualControllerScheme,
} from '../utils/quickBind'

const TOGGLE_SPECIALS = [keyName.GYRO_ON, keyName.GYRO_OFF] as const
const SPECIAL_COMMANDS = bindingSpecialKeys.map(key => key.toUpperCase())

const clearToggleAssignments = (text: string, command: string) => {
  let next = text
  TOGGLE_SPECIALS.forEach(toggle => {
    const assigned = getKeymapValue(next, toggle)
    if (assigned) {
      const matches = assigned
        .split(/\s+/)
        .filter(Boolean)
        .some(token => token.toUpperCase() === command.toUpperCase())
      if (matches) {
        next = removeKeymapEntry(next, toggle)
      }
    }
  })
  return next
}

const removeTrackballDecayIfUnused = (text: string) => {
  return isTrackballBindingPresent(text) ? text : removeKeymapEntry(text, keyName.TRACKBALL_DECAY)
}

// GYRO_ON / GYRO_OFF = <buttons> is the Gyro tab's "When is gyro on?", which
// works alongside whatever those buttons are bound to (GYRO_ON = ZL with
// ZL = X_LT aims and sends the trigger). Editing a button's binding must leave
// it there; only giving the button a gyro action of its own replaces it.
const GYRO_ACTIVATION_SETTINGS = new Set<string>(TOGGLE_SPECIALS)

const clearSpecialAssignmentsForButton = (text: string, button: string, keepActivation = false) => {
  let next = text
  SPECIAL_COMMANDS.forEach(cmd => {
    if (keepActivation && GYRO_ACTIVATION_SETTINGS.has(cmd)) return
    const assignment = getKeymapValue(next, cmd)
    if (!assignment) return
    const tokens = assignment.split(/\s+/).filter(Boolean)
    const remaining = tokens.filter(token => token.toUpperCase() !== button.toUpperCase())
    if (remaining.length === tokens.length) {
      return
    }
    if (remaining.length === 0) {
      next = removeKeymapEntry(next, cmd)
    } else {
      next = updateKeymapEntry(next, cmd, remaining)
    }
  })
  return next
}

type BindingArgs = {
  configText: string
  // Import-resolved text to read from. Falls back to configText when the
  // profile imports nothing.
  readText?: string
  setConfigText: React.Dispatch<React.SetStateAction<string>>
}

export function useBindingsConfig({ configText, readText, setConfigText }: BindingArgs) {
  // Reads resolve through the imported baseline; writes still land in the
  // profile's own text, so editing an inherited value creates an override.
  const readSource = readText ?? configText
  const handleFaceButtonBindingChange = (
    button: string,
    slot: BindingSlot,
    rowId: string,
    binding: string | null,
    options?: { modifier?: string; writeMode?: BindingWriteMode }
  ) => {
    setConfigText(prev => {
      let next = clearSpecialAssignmentsForButton(prev, button, true)
      const assignmentKey = slot === 'double' ? `${button},${button}`
        : options?.modifier ? `${options.modifier}${slot === 'chord' ? ',' : slot === 'simultaneous' ? '+' : '*'}${button}` : button
      const inherited = getKeymapValue(readSource, assignmentKey)
      const initiallyInherited = getKeymapValue(configText, assignmentKey) === undefined
      const alias = bindingTargetAlias(assignmentKey)
      const sharedFallback = alias && getKeymapValue(readSource, alias) !== undefined
      // Writers operate on owned source. Seed just this inherited assignment
      // so editing a tap retains its hold, and clearing creates an explicit
      // unbound override rather than revealing the imported action again.
      if (initiallyInherited && inherited !== undefined && getKeymapValue(next, assignmentKey) === undefined) {
        next = updateKeymapEntry(next, assignmentKey, [inherited])
      }
      switch (slot) {
        case 'tap':
          next = options?.writeMode === 'line' ? setBindingLine(next, button, binding) : setTapBinding(next, button, binding)
          break
        case 'hold':
          next = setHoldBinding(next, button, binding)
          break
        case 'double':
          next = setDoubleBinding(next, button, binding)
          break
        case 'chord':
          next = setComboBindingLine(next, button, 'chord', rowId, options?.modifier, binding)
          break
        case 'simultaneous':
          next = setComboBindingLine(next, button, 'simultaneous', rowId, options?.modifier, binding)
          break
        case 'diagonal':
          next = setComboBindingLine(next, button, 'diagonal', rowId, options?.modifier, binding)
          break
        default:
          break
      }
      if ((initiallyInherited || sharedFallback) && inherited !== undefined && getKeymapValue(next, assignmentKey) === undefined) {
        next = updateKeymapEntry(next, assignmentKey, ['NONE'])
      }
      return removeTrackballDecayIfUnused(next)
    })
  }

  const handleModifierChange = (
    button: string,
    slot: BindingSlot,
    rowId: string,
    previousModifier: string | undefined,
    nextModifier: string,
    binding: string | null
  ) => {
    if (!nextModifier || previousModifier === nextModifier) return
    setConfigText(prev => {
      let next = prev
      if (slot === 'chord') {
        next = removeComboBindingLine(next, button, 'chord', rowId)
        if (binding) {
          next = setComboBindingLine(next, button, 'chord', rowId, nextModifier, binding)
        }
      } else if (slot === 'simultaneous') {
        next = removeComboBindingLine(next, button, 'simultaneous', rowId)
        if (binding) {
          next = setComboBindingLine(next, button, 'simultaneous', rowId, nextModifier, binding)
        }
      } else if (slot === 'diagonal') {
        next = removeComboBindingLine(next, button, 'diagonal', rowId)
        if (binding) {
          next = setComboBindingLine(next, button, 'diagonal', rowId, nextModifier, binding)
        }
      }
      return next
    })
  }

  const handleSpecialActionAssignment = (specialCommand: string, buttonCommand: string) => {
    setConfigText(prev => {
      let next = clearSpecialAssignmentsForButton(prev, buttonCommand)
      next = removeKeymapEntry(next, buttonCommand)
      next = clearToggleAssignments(next, buttonCommand)
      if (TOGGLE_SPECIALS.includes(specialCommand as (typeof TOGGLE_SPECIALS)[number])) {
        return removeTrackballDecayIfUnused(updateKeymapEntry(next, specialCommand, [buttonCommand]))
      }
      next = updateKeymapEntry(next, buttonCommand, [specialCommand])
      return removeTrackballDecayIfUnused(next)
    })
  }

  const handleClearSpecialAction = (specialCommand: string, buttonCommand: string) => {
    if (GYRO_ACTIVATION_SETTINGS.has(specialCommand)) {
      const current = parseGyroActivation(readSource)
      const mode = specialCommand === keyName.GYRO_ON ? 'hold_on' : 'hold_off'
      if (current.mode !== mode) return
      const { match, conditions } = activationInputs(current.button)
      const remaining = conditions.filter(condition => condition.input !== buttonCommand.toUpperCase())
      if (remaining.length === conditions.length) return
      const next = activationWithInputs(mode, match, remaining)
      setConfigText(prev => writeGyroActivation(prev, next.mode, next.button))
      return
    }
    setConfigText(prev => {
      const assignment = getKeymapValue(prev, specialCommand)
      if (assignment) {
        const matches = assignment
          .split(/\s+/)
          .filter(Boolean)
          .some(token => token.toUpperCase() === buttonCommand.toUpperCase())
        if (matches) {
          const updated = removeKeymapEntry(prev, specialCommand)
          return removeTrackballDecayIfUnused(updated)
        }
      }
      return prev
    })
  }

  const handleTrackballDecayChange = (value: string) => {
    const nextValue = value.trim()
    setConfigText(prev => {
      if (!nextValue) {
        return removeKeymapEntry(prev, keyName.TRACKBALL_DECAY)
      }
      const numeric = Number(nextValue)
      if (Number.isNaN(numeric)) {
        return prev
      }
      return updateKeymapEntry(prev, keyName.TRACKBALL_DECAY, [numeric])
    })
  }

  // Two quick binds, each a single write rather than a button-at-a-time loop:
  // the whole controller passed through to a virtual pad, and a four-way
  // directional pointed at WASD.
  const handleBindGamepadPassthrough = (scheme: VirtualControllerScheme) => {
    setConfigText(prev => applyGamepadPassthrough(prev, scheme, readSource))
  }

  const handleBindDirectionsToWasd = (setId: DirectionalSetId) => {
    setConfigText(prev => applyWasdBindings(prev, setId))
  }

  const gyroActivation = useMemo(() => parseGyroActivation(readSource), [readSource])

  const handleGyroActivationModeChange = (mode: GyroActivationMode, fallbackButton = 'R3') => {
    setConfigText(prev => {
      const current = parseGyroActivation(prev)
      return writeGyroActivation(prev, mode, current.button || fallbackButton)
    })
  }

  const handleGyroActivationButtonChange = (button: string) => {
    if (!button.trim()) return
    setConfigText(prev => {
      const current = parseGyroActivation(prev)
      return writeGyroActivation(prev, current.mode, button)
    })
  }

  const trackballDecayValue = useMemo(() => getKeymapValue(readSource, keyName.TRACKBALL_DECAY) ?? '', [readSource])
  const virtualControllerConfig = useMemo(() => analyzeVirtualControllerConfig(readSource), [readSource])

  const handleVirtualControllerTypeChange = (nextType: VirtualControllerType) => {
    const normalized = normalizeVirtualControllerType(nextType)
    setConfigText(prev =>
      normalized === 'NONE'
        ? removeKeymapEntry(prev, keyName.VIRTUAL_CONTROLLER)
        : updateKeymapEntry(migrateVirtualBindings(prev, normalized), keyName.VIRTUAL_CONTROLLER, [normalized])
    )
  }

  return {
    handleFaceButtonBindingChange,
    handleModifierChange,
    handleSpecialActionAssignment,
    handleClearSpecialAction,
    gyroActivation,
    handleGyroActivationModeChange,
    handleGyroActivationButtonChange,
    handleTrackballDecayChange,
    handleBindGamepadPassthrough,
    handleBindDirectionsToWasd,
    trackballDecayValue,
    virtualControllerType: virtualControllerConfig.type,
    virtualControllerWarnings: virtualControllerConfig.warnings,
    handleVirtualControllerTypeChange,
  }
}
