import { createContext, useContext } from 'react'
import { controllerOverrides } from '../../../utils/controllerLayouts'

// The controller variant being edited (console v2, V4: the game chip's scope):
// which controller model, what it is called, and the configuration's whole
// text, where `# @controller <model> KEY = value` lines hold its own layout.
// App provides it; the Buttons list's variant line and Details' origin stack
// read it ("Only for Steam Controller. Other controllers use the shared layout.").
export type VariantScope = { model: string; label: string; text: string }

export const VariantScopeContext = createContext<VariantScope | null>(null)

/** How one input stands in the variant: changed for this controller only, shared, or no variant at all. */
export function useInputVariant(command: string | undefined): { label: string; changed: boolean; value?: string; shared?: string } | null {
  const scope = useContext(VariantScopeContext)
  if (!scope || !scope.model || !command) return null
  const key = command.toUpperCase()
  const assignment = (line: string) => /^\s*([^=#\s]+)\s*=\s*([^#]*)/.exec(line)
  const own = controllerOverrides(scope.text, scope.model)
    .map(assignment)
    .find(match => match && match[1].toUpperCase() === key)
  // What every other controller gets: the configuration's own shared line
  // (the last one wins, as in the mapper). Unknown when it comes from a base.
  const shared = scope.text.split(/\r?\n/).map(assignment).filter(match => match && match[1].toUpperCase() === key).pop()
  return { label: scope.label, changed: Boolean(own), value: own?.[2]?.trim(), shared: shared?.[2]?.trim() }
}

/** Asks a binding row to open its sheet (Details' "Open in <mode>", Layout). */
export const OPEN_BINDING_EVENT = 'jsm:open-binding'
export type OpenBindingDetail = { command: string; activation?: string }
/** Asks for another input's sheet opened on its Chords page (the left grip's
    "R4 sends nothing" row: that chord is R4's). Layout swaps its inline sheet
    and sets `handled`; otherwise the asker closes its own sheet and opens the
    other row's on the page it is on. */
export const OPEN_INPUT_CHORDS_EVENT = 'jsm:open-input-chords'
export type OpenInputChordsDetail = { command: string; handled: boolean }
let pendingChords: string | null = null
export const requestInputChords = (command: string) => {
  pendingChords = command.toUpperCase()
  const detail: OpenInputChordsDetail = { command, handled: false }
  window.dispatchEvent(new CustomEvent<OpenInputChordsDetail>(OPEN_INPUT_CHORDS_EVENT, { detail }))
  return detail.handled
}
/** True once, for the sheet that was asked to open on its Chords page. */
export const takePendingChords = (command: string) => {
  if (pendingChords !== command.toUpperCase()) return false
  pendingChords = null
  return true
}
export const requestOpenBinding = (detail: OpenBindingDetail) => window.dispatchEvent(new CustomEvent<OpenBindingDetail>(OPEN_BINDING_EVENT, { detail }))
