import { includeTarget, stripComment, type IncludeResolution } from './configIncludes'
import { isControllerInput } from './layers'
import { hasKeyAlias } from './keyNames'
import { COMMAND_LABELS } from './commandLabels'

/** These are repair hints for the open file, separate from errors the mapper
 * reports for the live one. Leave commands, scripts and custom syntax intact. */
export function editorWarnings(profile: string, document: string, resolution: IncludeResolution | null) {
  const issues: { profile: string; file: string; line: number; text: string; reason: string }[] = []
  document.split(/\r?\n/).forEach((text, index) => {
    const warn = (reason: string) => issues.push({ profile, file: profile, line: index + 1, text, reason })
    const target = includeTarget(text)
    if (target) {
      const problem = resolution?.problems?.find(issue => issue.target === target)
      if (problem) warn(problem.kind === 'cycle'
        ? `Circular import through ${problem.path}. Remove the repeated reference or change ${target}.`
        : `Can’t read ${problem.path}. Correct or remove the reference to ${target}.`)
      return
    }
    const match = stripComment(text.replace(/^\s*#\s*@controller\s+\S+\s+/, '')).trim().match(/^([A-Z0-9_]+)\s*=\s*(.+)$/i)
    if (!match) return
    const key = match[1].toUpperCase(), value = match[2].trim()
    if (/^(GYRO_SENS|MIN_GYRO_SENS|MAX_GYRO_SENS)$/.test(key) && !/^(DEFAULT|NONE)$/i.test(value)
      && value.split(/\s+/).some(part => !Number.isFinite(Number(part)))) {
      warn(`${key} needs a number for each axis. Check “${value}”.`)
    } else if (isControllerInput(key) && /^[A-Z0-9_]+_KEY$/i.test(value) && !hasKeyAlias(value) && !COMMAND_LABELS[value]) {
      warn(`Unrecognized key “${value}” on ${key}. Check the spelling or choose a key in Buttons.`)
    }
  })
  return issues
}
