import { inputContent } from '../glyphs/InputText'
import { useContext, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import keymapStyles from '../Keymap.module.css'
import { LayerUsageContext } from '../LayerBar'
import { layerEntries, layerHue, layerSlot } from '../../utils/layers'
import { describeValue } from '../modes/modeText'
import { InputGlyph } from '../glyphs/InputGlyph'
import { describeOutputValue } from '../../utils/virtualController'
import { Icon } from '../icons/Icon'
import { Menu, type MenuItem } from '../ui/Menu'
import { OriginMarker } from './OriginMarker'
import { useSettingOriginInfo } from './settingOriginInfo'
import { BindingDetailsPopover } from './BindingDetailsPopover'
import { describeBinding } from '../../utils/bindingDescription'
import { inputDisplayName } from '../../keymap/inputNames'
import type { ModeshiftSummary } from '../../utils/modeshift'
import { heldInput, isReleasedInput } from '../../utils/released'
import { Sheet } from '../ui/Sheet'
import { useShell } from '../../shell/ShellContext'
import { BindingSheetBody, renameInput } from './binding/BindingSheet'
import { activationLabel, type ActivationRef, type BindingApi } from './binding/model'
import { useInputVariant, OPEN_BINDING_EVENT, type OpenBindingDetail } from './binding/variantScope'
import styles from './binding/binding.module.css'

/** One binding as the row shows it: how it fires, and what it sends. */
export type BindingSummaryEntry = {
  trigger?: string
  /** How it is pressed ("regular", "hold"…). */
  kind?: string
  output: string
  /** The binding spelled out, for the focus caption. */
  outputTitle?: string
  /** A JoyShockMapper setting rather than a key. */
  jsm?: boolean
}

type ButtonMappingCardProps = {
  api: BindingApi
  summary: BindingSummaryEntry[]
  /** The shifts that reconfigure this input (While holding…). */
  shifts?: ModeshiftSummary[]
  /** The row's name where the block around it already names the input ("Soft pull"). */
  rowTitle?: string
  rowSubtitle?: string
  isCapturing: boolean
  /** Just the sheet's body, for a card drawn inside another page (a While holding change). */
  embedded?: boolean
  defaultOpen?: boolean
}

const NO_SHIFTS: ModeshiftSummary[] = []
const MOUSE_OUTPUTS = new Map(['LMOUSE', 'RMOUSE', 'MMOUSE', 'BMOUSE', 'FMOUSE', 'SCROLLUP', 'SCROLLDOWN'].map(token => [describeOutputValue(token), token]))
const outputArt = (value: string) => {
  const mouse = MOUSE_OUTPUTS.get(value)
  return mouse ? <><InputGlyph command={mouse} size={24} title={value} /><span>{value}</span></> : inputContent(value)
}

const isTextEntry = (target: EventTarget | null) => {
  const element = target as HTMLElement | null
  return Boolean(element && element.matches('input, textarea, select, [contenteditable="true"]'))
}

/**
 * One input on the Buttons list (console v2, ButtonList: "one stop per row"):
 * the input on the left; on the right your name for what it does and the key
 * it sends, "Not set", or "■ <mode> only". The focused row says more without
 * opening: its other activations, what each mode changes, and whether it is
 * this controller's own. A opens the binding sheet; X opens it at Hold; Y is
 * the menu of the rest (Copy · Paste · Clear · Rename · Details · Reset).
 */
export function ButtonMappingCard({ api, summary, shifts = NO_SHIFTS, rowTitle, rowSubtitle, isCapturing, embedded, defaultOpen }: ButtonMappingCardProps) {
  const { t } = useTranslation()
  const shell = useShell()
  const detailsRef = useRef<HTMLDetailsElement>(null)
  const summaryRef = useRef<HTMLElement>(null)
  const [open, setOpen] = useState(Boolean(defaultOpen))
  const [initial, setInitial] = useState<ActivationRef | undefined>(undefined)
  const [focused, setFocused] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [details, setDetails] = useState(false)
  const [showOtherLayers, setShowOtherLayers] = useState(false)
  const { text, layers, menuUses, selected: mode } = useContext(LayerUsageContext)
  const command = api.command
  const origin = useSettingOriginInfo(command)
  const variant = useInputVariant(api.shifted ? undefined : api.button.command)

  useEffect(() => {
    if (defaultOpen && detailsRef.current) detailsRef.current.open = true
  }, [command, defaultOpen])

  const openAt = (activation?: ActivationRef) => {
    setInitial(activation)
    if (detailsRef.current) detailsRef.current.open = true
  }
  // Y on a row elsewhere (Layout's quick menu) asks for Details; Details'
  // "Open in <mode>" and Layout ask for the sheet.
  useEffect(() => {
    const element = detailsRef.current
    if (!element) return
    const request = (event: Event) => { event.stopPropagation(); setDetails(true) }
    element.addEventListener('jsm:binding-details', request)
    const openRequest = (event: Event) => {
      const detail = (event as CustomEvent<OpenBindingDetail>).detail
      if (detail?.command?.toUpperCase() !== command.toUpperCase()) return
      openAt(detail.activation ? { kind: detail.activation as ActivationRef['kind'] } : undefined)
      summaryRef.current?.scrollIntoView({ block: 'center' })
    }
    window.addEventListener(OPEN_BINDING_EVENT, openRequest)
    return () => { element.removeEventListener('jsm:binding-details', request); window.removeEventListener(OPEN_BINDING_EVENT, openRequest) }
  }, [command])

  if (embedded) return <div data-input-command={command}><BindingSheetBody api={api} embedded /></div>

  const inputKey = api.button.command.toUpperCase()
  const attached = api.shifted || api.menuItem ? undefined : menuUses.get(inputKey)
  const menuSummary = attached?.map(use => use.detail).join(' · ')
  const entries = summary
  const unbound = entries.length === 0
  const primary = entries.find(entry => entry.kind === 'regular') ?? entries[0]
  const name = rowTitle ?? api.longName
  // The row's subtitle explains the row; it is never its label or the sheet's
  // title -- a sentence there was too long for the row and said nothing about
  // what the sheet is for.
  const label = api.label
  const modeChanges = layers.map(layer => ({ layer, value: layer.overrides[inputKey] })).filter(item => item.value !== undefined)
  const hueOf = (layerId: string) => layerHue(layerSlot(layers, layerId))
  const ownLayerColour = mode && Object.prototype.hasOwnProperty.call(mode.overrides, command) ? hueOf(mode.id) : undefined
  const keyboardNumber = (value: string) => /^\d$/.test(value) ? `Keyboard ${value}` : value
  const layerPreviews = (focused ? modeChanges : []).filter(({ layer }) => layer.id !== mode?.id).map(({ layer, value }) => {
    const same = !mode && value?.trim() === layerEntries(text)[inputKey]?.trim()
    const binding = describeBinding(value!, t)
    const described = describeValue(inputKey, value, layer.overrides, t)
    const output = described.endsWith(binding) && binding ? described.slice(0, -binding.length) + keyboardNumber(binding) : described
    const art = outputArt(binding)
    return { layer, output: typeof art !== 'string' && output.endsWith(binding) ? <>{output.slice(0, -binding.length)}{art}</> : output, same }
  })

  // The focused row's preview (ButtonList): Hold · not set, Double-tap · not
  // set, the other set activations, While holding, and each mode's change.
  const preview = (() => {
    const items: { key: string; text: React.ReactNode; value?: string; hue?: string }[] = []
    if (!attached || primary) items.push({ key: 'primary', text: primary?.trigger ?? 'Press', value: primary ? keyboardNumber(primary.output) : undefined })
    for (const kind of ['hold', 'double'] as const) {
      const set = entries.filter(entry => entry.kind === kind)
      if (set.length && primary?.kind !== kind) items.push({ key: kind, text: activationLabel(kind, t), value: set.map(entry => entry.output).join(' + ') })
    }
    entries.filter(entry => entry !== primary && entry.kind !== 'hold' && entry.kind !== 'double')
      .forEach((entry, index) => items.push({ key: `e${index}`, text: entry.trigger ?? '', value: entry.output }))
    shifts.slice(0, 2).forEach(shift => items.push({
      key: `s-${shift.trigger}`, text: <>With {/^(MOUSE_BACK|MOUSE_FORWARD)$/.test(heldInput(shift.trigger))
        ? <InputGlyph command={heldInput(shift.trigger)} size={24} title={inputDisplayName(heldInput(shift.trigger), api.family)} />
        : inputDisplayName(heldInput(shift.trigger), api.family)} {isReleasedInput(shift.trigger) ? 'let go' : 'held'}</>,
      value: describeBinding(shift.value, t) || t('keymap.rowNone', 'None'),
    }))
    if (shifts.length > 2) items.push({ key: 's-more', text: `+${shifts.length - 2} more chords` })
    return items
  })()
  // The origin dot's words, on the focused row (UX review 2026-10-09: the dot alone was undiscoverable).
  const scopeLine = mode ? null : variant?.changed
    ? `Just for your ${variant.label}. ${variant.shared ? `Other controllers send ${describeBinding(variant.shared, t) || 'nothing'}.` : 'Other controllers keep the usual binding.'}`
    : origin?.kind === 'inherited' && origin.sourceName ? `From the ${origin.sourceName} base. Change it here and this configuration keeps its own.`
    : origin?.kind === 'override' ? `${origin.shown}${origin.baseValue ? ` · ${origin.sourceName ?? 'the base'} has ${describeBinding(origin.baseValue, t)}` : ''}` : null

  const copyable = api.commands.filter(item => item.source.kind === 'row' || item.source.kind === 'special')
  const clearable = api.commands.filter(item => item.triggerKind !== 'chord')
  const rename = () => renameInput(api, t, shell.configName ?? undefined)
  const menuItems: MenuItem[] = [
    { label: t('bind.rename', 'Rename'), icon: <Icon name="details" size={16} />, disabled: !api.onRename, onSelect: () => {
      // The menu item unmounts. Return from text entry to the original binding.
      requestAnimationFrame(() => {
        if (!summaryRef.current?.isConnected) return
        summaryRef.current.focus({ preventScroll: true })
        rename()
      })
    } },
    { label: t('keymap.copy', 'Copy'), description: copyable.length ? 'Commands only. Names, icons and layer switches stay here.' : 'No transferable commands', icon: <Icon name="copy" size={16} />, disabled: !api.copy || !copyable.length, onSelect: () => api.copy?.(copyable) },
    { label: api.canPaste ? api.pasteLabel : t('keymap.paste', 'Paste'), description: !api.paste ? 'Not here' : api.pasteProblem ?? (!api.canPaste ? 'Nothing copied yet' : undefined), icon: <Icon name="paste" size={16} />, disabled: !api.canPaste || !api.paste, onSelect: () => api.paste?.() },
    { label: t('bind.clear', 'Clear'), description: clearable.length ? `Remove what ${name} sends` : undefined, icon: <Icon name="remove" size={16} />, disabled: !clearable.length, onSelect: () => api.clear(clearable) },
    { kind: 'separator' },
    { label: t('bind.details', 'Details'), description: 'Where it comes from, each layer, every use', icon: <Icon name="info" size={16} />, onSelect: () => setDetails(true) },
    ...(origin?.canReset && origin.reset ? [{ label: variant?.changed ? 'Use shared layout' : origin.resetLabel === 'Use Default' ? 'Use Default layer’s' : 'Reset to inherited', icon: <Icon name="inherited" size={16} />, disabled: origin.disabled, onSelect: () => origin.reset?.() }] : []),
  ]

  const onSummaryKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.defaultPrevented || isTextEntry(event.target) || event.target !== event.currentTarget) return
    if (event.key === 'x' || event.key === 'X') {
      event.preventDefault()
      if (api.xAction) api.xAction.run()
      else openAt({ kind: 'hold' })
      return
    }
    if (event.key === 'y' || event.key === 'Y') { event.preventDefault(); setMenuOpen(true) }
  }
  const xLabel = api.xAction?.label ?? 'Hold & double-tap'
  const hints = `A:Change;X:${xLabel};Y:Rename · more;B:Back`
  const outputs = entries.map(entry => entry.trigger && entry.kind !== 'regular' ? entry.trigger + ' ' + entry.output : entry.output).join(', ')
  const caption = [name, rowSubtitle, menuSummary, outputs || (!attached && (api.emptyLabel ?? 'not set'))].filter(Boolean).join(' · ')
  const description = <span className="binding-summary-input"><OriginMarker setting={command} detail={origin?.kind === 'override' && origin.baseValue ? `base: ${describeBinding(origin.baseValue, t)}` : undefined} addressable withReset /></span>

  return (
    <details ref={detailsRef} onToggle={event => {
      const element = event.currentTarget
      setOpen(element.open)
      if (element.open) {
        // Into the sheet once it is there. Its body can arrive a few frames after the
        // row opens (a lazy chunk, a slow frame), and one try missed it now and then,
        // leaving the pad on the row behind the sheet; keep trying for about a second,
        // and stop the moment focus is inside it or has been moved on purpose.
        let tries = 0
        const enter = () => {
          if (!element.open || element.querySelector('.sheet')?.contains(document.activeElement)) return
          if (document.activeElement !== summaryRef.current && document.activeElement !== document.body) return
          const first = element.querySelector<HTMLElement>('.sheet [data-autofocus]') ?? element.querySelector<HTMLElement>('.sheet .sheet__body button')
          if (first) first.focus({ preventScroll: true })
          if (!first || document.activeElement !== first) { if (tries++ < 60) requestAnimationFrame(enter) }
        }
        requestAnimationFrame(enter)
        element.parentElement?.closest('.main-pane, body')?.querySelectorAll<HTMLDetailsElement>('details[data-input-command][open]').forEach(other => { if (other !== element && !other.contains(element) && !element.contains(other)) other.open = false })
      } else {
        setInitial(undefined)
        // Dismiss only this sheet. The focus trap restores the row underneath;
        // page-level Back is a separate action.
      }
      window.dispatchEvent(new Event('jsm:interaction-hint'))
    }} data-input-command={command} data-card={open ? 'true' : undefined} tabIndex={-1}
      style={ownLayerColour ? { '--accent': ownLayerColour, '--focus-ring': `0 0 0 2px ${ownLayerColour}`, '--surface-selected': `color-mix(in srgb, ${ownLayerColour} 18%, var(--surface-row))` } as CSSProperties : undefined}
      className={`${keymapStyles.keymapRow} ${isCapturing ? keymapStyles.keymapRowCapturing : ''}`}>
      <summary ref={summaryRef} className={styles.row} data-expanded={focused ? 'true' : undefined} data-hints={hints} data-pad-keys="XY"
        data-caption={caption} onKeyDown={onSummaryKey}
        onFocus={() => setFocused(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false) }}>
        <span className={styles.rowGlyph} aria-hidden="true">{api.menuItem?.icon ?? api.glyph}</span>
        <span className={styles.rowName}><span className="binding-summary-label">{name}</span><OriginMarker setting={command} compact /></span>
        <span className={styles.rowRight}>
          {attached && <span className={styles.rowLabel} data-menu-role="" title={menuSummary}>{attached[0].label}{attached.length > 1 && ' +' + (attached.length - 1)}</span>}
          {unbound && !attached && (
            <span className={styles.rowNone}>{api.emptyLabel ?? t('keymap.rowNotSet', 'Not set')}</span>
          )}
          {!unbound && (
            <>
              {label && <span className={styles.rowLabel}>{label}</span>}
              {label
                ? <span className={styles.rowKey} data-row-output="">{outputArt(primary.output)}</span>
                : <span className={styles.rowKey} data-row-output="">{primary.kind && primary.kind !== 'regular' ? `${primary.trigger} · ` : ''}{outputArt(primary.output)}</span>}
              {entries.length > 1 && <span className={styles.rowMore}>+{entries.length - 1}</span>}
            </>
          )}
        </span>
        {focused && (
          <span className={styles.preview}>
            {attached?.map((use, i) => <span className={styles.rowContext} key={i}>{i === 0 ? use.source : use.detail} · {t('keymap.menuControls', 'Menus')} › {use.name} › {t('keymap.menuOpenedBy', 'Opened by')}</span>)}
            {rowSubtitle && <span className={styles.rowContext}>{rowSubtitle}</span>}
            {preview.length > 0 && <span className={styles.previewLine}>
              {preview.map(item => (
                <span key={item.key} className={styles.previewItem} style={item.hue ? { ['--mode-hue' as string]: item.hue } as CSSProperties : undefined}>
                  {item.hue && <span className={styles.swatch} aria-hidden="true" />}
                  {item.text}{item.value ? <>: {outputArt(item.value)}</> : <small> · not set</small>}
                </span>
              ))}
            </span>}
            {layerPreviews.length > 0 && <span className={styles.otherLayers}>
              <button type="button" aria-expanded={showOtherLayers} onClick={event => { event.preventDefault(); event.stopPropagation(); setShowOtherLayers(value => !value) }}>Other layers ({layerPreviews.length})</button>
              {showOtherLayers && layerPreviews.map(({ layer, output, same }) => <span key={layer.id} className={styles.layerPreview} style={{ ['--mode-hue' as string]: hueOf(layer.id) } as CSSProperties}>
                <span className={styles.swatch} aria-hidden="true" /><span><strong>{layer.name}</strong> active: {output}{same && <span className={styles.quiet}> · same as Default</span>}</span>
              </span>)}
            </span>}
            {scopeLine && <span className={styles.scopeLine}>{scopeLine}</span>}
            <span className={styles.mouseHelp}>Use the row’s options button or right-click to copy, paste, clear and rename.</span>
          </span>
        )}
        <Menu open={menuOpen} onOpenChange={next => { setMenuOpen(next); if (!next) requestAnimationFrame(() => { if (!document.activeElement || document.activeElement === document.body || document.activeElement.closest('[data-menu-anchor]')) summaryRef.current?.focus() }) }} items={menuItems} align="end" ariaLabel={`${name} · Copy, clear, name`}
          returnFocusTo={() => summaryRef.current}
          trigger={<button type="button" tabIndex={-1} data-nav-skip className={styles.menuAnchor} data-menu-anchor=""
            onFocus={() => { if (!menuOpen) summaryRef.current?.focus({ preventScroll: true }) }}
            aria-label={`${name} · Copy, paste and more`} title="Copy, paste and more (Y)"
            onClick={event => { event.preventDefault(); event.stopPropagation(); setMenuOpen(value => !value) }}><Icon name="more" size={18} /></button>} />
      </summary>
      <Sheet inPlace open={open} width={700}
        onClose={() => { if (detailsRef.current) detailsRef.current.open = false }}
        lead={api.menuItem?.icon ?? api.glyph}
        eyebrow={`${rowTitle ?? api.longName} · ${mode?.name ?? t('bind.defaultMode', 'Default layer')}`}
        title={api.label || rowTitle || api.longName}
        description={rowSubtitle ? <>{rowSubtitle}{' '}{description}</> : description}
        hints={[{ button: 'A', label: 'Choose' }, { button: 'X', label: 'Clear' }, ...(api.onRename ? [{ button: 'Y' as const, label: 'Rename' }] : []), { button: 'B', label: 'Done' }]}
        actions={api.onRename ? (
          <button type="button" className="console-btn" data-hints="A:Rename;B:Done" data-caption="Rename · the name shown for this button everywhere"
            onClick={rename}><Icon name="details" size={18} />{t('bind.renameInput', 'Rename input')}</button>
        ) : undefined}>
        {open && <BindingSheetBody api={api} initial={initial} />}
      </Sheet>
      {details && (
        <BindingDetailsPopover command={command} title={name} label={api.label} glyph={api.glyph}
          summary={primary?.output ?? ''} modeshiftCount={shifts.length}
          profileActivation={api.commands.find(item => item.source.kind === 'special')?.outputValue.replace(/_/g, ' ').toLowerCase()}
          onClose={() => setDetails(false)} />
      )}
    </details>
  )
}
