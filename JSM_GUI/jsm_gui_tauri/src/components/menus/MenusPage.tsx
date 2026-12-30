import { migrateVirtualBindings } from '../../utils/virtualController'
import { updateKeymapEntry } from '../../utils/keymap'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type Dispatch, type KeyboardEvent, type SetStateAction } from 'react'
import { useTranslation } from 'react-i18next'
import type { TelemetrySample } from '../../hooks/useTelemetry'
import type { ConfigLayer } from '../../utils/layers'
import { layerHue, layerSlotOf } from '../../utils/layers'
import { controllerVisualFamily } from '../../utils/controllerStatus'
import { createVirtualMenu, readVirtualMenus, writeVirtualMenus, virtualMenuProblem, type MenuAttachment, type MenuType, type VirtualMenu } from '../../utils/virtualMenus'
import { emptyMenuOption, isEmptyBinding, type MenuResizeDraft } from '../../utils/menuResizeDraft'
import { menuIconSize } from '../../utils/overlayLayout'
import { readVirtualSetting } from '../../utils/virtualStickSettings'
import { analyzeVirtualControllerConfig, type VirtualControllerType } from '../../utils/virtualController'
import { namedMenuOverlay } from '../../utils/namedMenuOverlay'
import { hitTestRegion } from '../../utils/overlayLayout'
import { describeBinding } from '../../utils/bindingDescription'
import { describeScreenPosition } from '../../utils/menuDescriptions'
import { PAD_EVENT, type PadEventDetail } from '../../nav/useControllerNavigation'
import { requestValueEntry } from '../../nav/textEntry'
import { inputDisplayName } from '../../keymap/inputNames'
import { showToast } from '../../utils/toast'
import { MenuPreview } from '../keymap/MenuPreview'
import { BindingIconArt, IconPicker, IconPickerPage, iconName } from '../keymap/IconPicker'
import { ButtonGlyph } from '../glyphs/ButtonGlyph'
import { BindingSheetBody } from '../keymap/binding/BindingSheet'
import { Sheet } from '../ui/Sheet'
import { Dialog } from '../ui/Dialog'
import { ModeCards, OpenRow, SubPage, ValueRow } from '../ui/console'
import { Icon, type IconName } from '../icons/Icon'
import { Menu } from '../ui/Menu'
import chipStyles from '../modes/MoreChip.module.css'
import { MenuDetails } from './MenuDetails'
import { MenuPositionPage } from './MenuPositionPage'
import { menuSlotApi } from './menuSlotApi'
import { behaviourSentence, menuOpeners, selectionLabel, menuSourceAvailable, menuSourceLabel, TYPE_CAPTION, TYPE_LABEL, unitOf } from './menuText'
import styles from './Menus.module.css'

// Menus (console v2, MenuEditor.dc.html): the rail of menus (LT/RT), the menu
// at full size -- the focused control: point the stick at a slice, A changes
// its action on the binding sheet, Y its icon and name -- its shape and slice
// count, and on the right the slice, what opens it, its look and where it sits.
// Details (MenuEditorMore) and Position on screen are sub-pages. The catalogue
// always saves to Default (D16), whichever mode is being edited.

const MAX_MENUS = 16
const KINDS: { type: MenuType; icon: IconName }[] = [{ type: 'RADIAL', icon: 'shapeRadial' }, { type: 'TOUCH', icon: 'padGrid' }, { type: 'HOTBAR', icon: 'menuLayout' }]

type Template = { key: string; label: string; caption: string; build: (id: string, name: string) => VirtualMenu }
const attach = (source: MenuAttachment['source'], selection: MenuAttachment['selection'] = 'ACTIVATION_RELEASE'): MenuAttachment => ({ source, activation: 'COMMAND', input: 'NONE', selection, confirm: 'NONE', cancel: 'NONE' })
/** The Kit's empty state: start from a shape people use. */
export const MENU_TEMPLATES: Template[] = [
  { key: 'weapons', label: 'Weapon wheel', caption: '8 slots on a stick', build: (id, name) => ({ ...createVirtualMenu(id, name), attachments: [attach('RSTICK')] }) },
  { key: 'quick', label: 'Quick wheel', caption: '4 big slices on a pad', build: (id, name) => ({ ...createVirtualMenu(id, name), actions: Array.from({ length: 4 }, (_, index) => ({ binding: String(index + 1), label: `Slot ${index + 1}`, icon: '' })), columns: 4, attachments: [attach('RIGHT')] }) },
  { key: 'hotbar', label: 'Hotbar', caption: '1 to 0 along a strip', build: (id, name) => ({ ...createVirtualMenu(id, name), type: 'HOTBAR', columns: 10, actions: Array.from({ length: 10 }, (_, index) => ({ binding: String((index + 1) % 10), label: `Slot ${(index + 1) % 10}`, icon: '' })), attachments: [attach('DPAD', 'CLICK')] }) },
  { key: 'empty', label: 'Start empty', caption: 'Wheel, grid or strip', build: (id, name) => ({ ...createVirtualMenu(id, name), actions: Array.from({ length: 8 }, () => ({ binding: 'NONE', label: '', icon: '' })), attachments: [attach('RIGHT')] }) },
]

type Props = {
  review?: import('../../utils/configChanges').ConfigChange | null
  onReviewOpened?: () => void
  /** Default, as the menus read it (imports resolved). */
  text: string
  /** Writes Default, whichever mode is being edited (D16). */
  setText: Dispatch<SetStateAction<string>>
  resizeDraft: MenuResizeDraft
  controllerScope: string
  configName: string
  deviceType?: number
  sample?: TelemetrySample | null
  initialMenuId?: string | null
  /** The modes, for "which mode opens this menu". */
  layers?: ConfigLayer[]
  /** X Show in game (D13). */
  onShowInGame?: (menuId: string) => void
  showReason?: string | null
}

export function MenusPage({ text, setText, configName, resizeDraft, controllerScope, deviceType, sample, initialMenuId, review, onReviewOpened, layers = [], onShowInGame, showReason }: Props) {
  const { t } = useTranslation()
  const family = controllerVisualFamily(deviceType)
  const catalog = useMemo(() => readVirtualMenus(text), [text])
  const [selected, setSelected] = useState<string | null>(initialMenuId ?? null)
  const menu = catalog.menus.find(item => item.id === selected) ?? catalog.menus[0]
  const [slot, setSlot] = useState(0)
  const [editProblem, setEditProblem] = useState<string | null>(null)
  const [sheet, setSheet] = useState<null | 'action' | 'name' | 'icon' | 'center' | 'move' | 'deleteOption'>(null)
  const [details, setDetails] = useState<null | 'opened' | 'more' | 'delete'>(null)
  const [actionsFor, setActionsFor] = useState<string | null>(null)
  const [positioning, setPositioning] = useState<null | 'one' | 'all'>(null)
  const [creating, setCreating] = useState(false)
  const preview = useRef<HTMLDivElement>(null)
  const optionActions = useRef<HTMLDivElement>(null)
  const rail = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!initialMenuId) return
    setSelected(initialMenuId)
    const frame = requestAnimationFrame(() => {
      const row = rail.current?.querySelector<HTMLElement>(`[data-menu-id="${CSS.escape(initialMenuId)}"]`)
      row?.focus({ preventScroll: true })
      row?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [initialMenuId])
  useEffect(() => { setSlot(0) }, [menu?.id])
  // A wheel with a centre action has one more slot: the centre, after the slices.
  const centre = !!menu?.centerAction && menu.type === 'RADIAL'
  const slots = menu ? menu.actions.length + (centre ? 1 : 0) : 0
  const slotIndex = menu ? Math.min(slot, slots - 1) : 0
  const isCentre = centre && slotIndex === menu!.actions.length
  const action = isCentre ? menu?.centerAction : menu?.actions[slotIndex]
  const optionType = isCentre ? 'centre action' : menu?.type === 'TOUCH' ? 'zone' : menu?.type === 'HOTBAR' ? 'slot' : 'slice'
  const hasBinding = !!action && !isEmptyBinding(action.binding)
  const minimumOptions = menu?.type === 'RADIAL' ? 2 : 1
  const canDeleteOption = !!menu && (isCentre || menu.actions.length > minimumOptions)
  const canMoveOption = slots >= 2 && hasBinding
  const unit = menu?.type === 'TOUCH' ? 'Zone' : menu?.type === 'HOTBAR' ? 'Slot' : 'Slice'
  const positionName = (index: number) => centre && index === menu?.actions.length ? 'Centre' : `${unit} ${index + 1}`
  const slotName = positionName(slotIndex)
  const optionName = (item?: VirtualMenu['actions'][number]) => item?.label || (item && !isEmptyBinding(item.binding) ? describeBinding(item.binding, t) : 'Empty')
  const controller = (readVirtualSetting(text, 'VIRTUAL_CONTROLLER') ?? 'NONE') as VirtualControllerType
  const output = analyzeVirtualControllerConfig(text)
  const openers = useMemo(() => menuOpeners(text, layers), [text, layers])
  const live = sample?.devices?.flatMap(device => device.status?.virtualMenus ?? []).find(state => state.id === menu?.id && state.open)
  const highlighted = live?.selected ?? slotIndex
  const highlightedCentre = centre && highlighted === menu?.actions.length
  const highlightedAction = highlightedCentre ? menu?.centerAction : menu?.actions[highlighted]

  const update = (next: VirtualMenu[]) => {
    const problem = virtualMenuProblem(next)
    setEditProblem(problem)
    if (!problem) setText(previous => writeVirtualMenus(previous, next))
    return !problem
  }
  const writeChange = (patch: Partial<VirtualMenu>) => !!menu && update(catalog.menus.map(old => old.id === menu.id ? { ...old, ...patch } : old))
  const change = (patch: Partial<VirtualMenu>, deletedIndex?: number) => {
    if (menu && writeChange(patch) && patch.actions)
      resizeDraft.edit(controllerScope, menu, patch.actions, deletedIndex)
  }
  const changeAction = (index: number, patch: Partial<VirtualMenu['actions'][number]>) => { if (!menu) return; if (index === menu.actions.length && menu.centerAction) change({ centerAction: { ...menu.centerAction, ...patch } }); else change({ actions: menu.actions.map((old, i) => i === index ? { ...old, ...patch } : old) }) }
  const presentation = (patch: Partial<VirtualMenu['placement']>) => { if (menu) change({ placement: { ...menu.placement, ...patch } }) }
  const setCount = (count: number) => {
    if (!menu) return
    const resized = resizeDraft.resize(controllerScope, menu, count)
    if (!writeChange(resized)) return
    const next = resized.actions.findIndex(item => item === action)
    setSlot(isCentre ? count : next >= 0 ? next : Math.min(slotIndex, count - 1))
  }
  const moveOption = (destination: number) => {
    if (!menu || !action || destination === slotIndex) return
    const options = [...menu.actions, ...(centre && menu.centerAction ? [menu.centerAction] : [])]
    const target = options[destination]
    options[slotIndex] = isEmptyBinding(target.binding) ? emptyMenuOption() : target
    options[destination] = action
    change({ actions: options.slice(0, menu.actions.length), ...(centre ? { centerAction: options[menu.actions.length] } : {}) })
    setSlot(destination)
    setSheet(null)
    requestAnimationFrame(() => preview.current?.focus())
  }
  const deleteOption = () => {
    if (!menu || !canDeleteOption) return
    if (isCentre) {
      change({ centerAction: undefined })
      setSlot(menu.actions.length - 1)
    } else {
      const actions = menu.actions.filter((_, index) => index !== slotIndex)
      change({ actions, columns: Math.min(menu.columns, actions.length) }, slotIndex)
      setSlot(Math.min(slotIndex, actions.length - 1))
    }
    setSheet(null)
    requestAnimationFrame(() => preview.current?.focus())
  }
  const setType = (type: MenuType) => {
    if (!menu || type === menu.type) return
    const actions = type === 'RADIAL' && menu.actions.length === 1 ? resizeDraft.resize(controllerScope, menu, 2).actions : menu.actions
    writeChange({ type, actions })
  }
  const enableOutput = (scheme: 'XBOX' | 'DS4' = 'XBOX') => setText(previous => updateKeymapEntry(migrateVirtualBindings(previous, scheme), 'VIRTUAL_CONTROLLER', [scheme]))

  useEffect(() => {
    if (!review || menu?.id !== review.menuId || !menu) return
    const field = review.menuField ?? 'menu'
    setDetails(field === 'opened' ? 'opened' : ['name', 'deadzone'].includes(field) ? 'more' : null)
    setPositioning(field === 'position' ? 'one' : null)
    setSheet(null)
    if (field.startsWith('slot:')) setSlot(Number(field.slice(5)))
    if (field === 'center') setSlot(menu.actions.length)
    onReviewOpened?.()
  }, [review, menu?.id])

  const create = (template: Template) => {
    if (catalog.problem || catalog.menus.length >= MAX_MENUS) return
    let index = 1
    while (catalog.menus.some(item => item.id === `menu${index}`) || new RegExp(`MENU_(?:OPEN|CLOSE|TOGGLE|HOLD) menu${index}(?=[\\s"'])`).test(text)) index += 1
    let name = template.label
    for (let n = 2; catalog.menus.some(item => item.name.toLowerCase() === name.toLowerCase()); n++) name = `${template.label} ${n}`
    const next = template.build(`menu${index}`, name)
    // A source another menu already owns is taken; fall back to the first free pad or stick.
    const taken = new Set(catalog.menus.flatMap(item => item.attachments.filter(a => a.activation === 'ALWAYS').map(a => a.source)))
    next.attachments = next.attachments.map(a => !menuSourceAvailable(a.source, deviceType) ? { ...a, source: 'LSTICK' } : taken.has(a.source) ? { ...a, source: (['RIGHT', 'RSTICK', 'LSTICK', 'LEFT'] as const).find(source => menuSourceAvailable(source, deviceType) && !taken.has(source)) ?? a.source } : a)
    if (update([...catalog.menus, next])) { resizeDraft.forget(controllerScope, next.id); setSelected(next.id); setCreating(false); requestAnimationFrame(() => preview.current?.focus()) }
  }
  const renameMenu = (target: VirtualMenu) => requestValueEntry({
    title: `Rename ${target.name}`, eyebrow: 'Menus · Rename', value: target.name, hint: 'Shown on the rail, in pickers and on the overlay.',
    onDone: value => {
      const name = value.trim()
      if (!name || name === target.name) return
      if (name.length > 120) { showToast('Keep the name under 120 characters.', 'error'); return }
      update(catalog.menus.map(item => item.id === target.id ? { ...item, name } : item))
    },
  })
  const renameSlot = () => {
    if (!menu || !action) return
    requestValueEntry({ title: `Name ${slotName.toLowerCase()}`, eyebrow: `${menu.name} · ${slotName}`, value: action.label, hint: 'The label shown in the overlay.',
      suggestions: [describeBinding(action.binding, t)].filter(Boolean), onDone: label => changeAction(slotIndex, { label: label.trim() }) })
  }

  // LT / RT step the rail (MenuEditor footer "LT RT Menu").
  useEffect(() => {
    const onStep = (event: Event) => {
      if (catalog.menus.length < 2 || !menu || sheet || details || positioning || creating || actionsFor || document.querySelector('[data-picker="icon"]')) return
      event.preventDefault()
      const index = catalog.menus.findIndex(item => item.id === menu.id)
      const next = catalog.menus[Math.min(catalog.menus.length - 1, Math.max(0, index + (event as CustomEvent<number>).detail))]
      setSelected(next.id)
      requestAnimationFrame(() => rail.current?.querySelector<HTMLElement>(`[data-menu-id="${CSS.escape(next.id)}"]`)?.focus({ preventScroll: true }))
    }
    window.addEventListener('jsm:section-step', onStep)
    return () => window.removeEventListener('jsm:section-step', onStep)
  }, [catalog.menus, menu, sheet, details, positioning, creating, actionsFor])

  // The preview owns the stick while it has focus. Leaving for the selected
  // option's controls must not require stepping through another option.
  useEffect(() => {
    const node = preview.current
    if (!node || !menu) return
    const overlay = namedMenuOverlay(menu)
    let deflected = false
    const onStick = (event: Event) => {
      if (document.activeElement !== node) return
      const { leftStick, rightStick } = (event as CustomEvent<{ leftStick: { x: number; y: number }; rightStick: { x: number; y: number } }>).detail
      const point = Math.hypot(leftStick.x, leftStick.y) > .5 ? leftStick : rightStick
      if (Math.hypot(point.x, point.y) <= .5) {
        // Letting the stick back to the middle picks the centre, as the overlay does.
        if (deflected && menu.centerAction && menu.type === 'RADIAL') setSlot(menu.actions.length)
        deflected = false
        return
      }
      event.preventDefault()
      deflected = true
      const index = hitTestRegion(overlay, point.x, -point.y)
      if (index >= 0 && index < menu.actions.length) setSlot(index)
    }
    const endSelection = () => { deflected = false }
    node.addEventListener('jsm:preview-stick', onStick)
    node.addEventListener('blur', endSelection)
    return () => {
      node.removeEventListener('jsm:preview-stick', onStick)
      node.removeEventListener('blur', endSelection)
    }
  }, [menu])
  const latest = useRef({ menu, onShowInGame, showReason })
  latest.current = { menu, onShowInGame, showReason }
  useEffect(() => {
    const node = document.querySelector<HTMLElement>('[data-virtual-menus-page]')
    if (!node) return
    const onPad = (event: Event) => {
      if (event.defaultPrevented || sheet || details || positioning || creating || actionsFor) return
      const button = (event as CustomEvent<PadEventDetail>).detail.button
      const target = event.target as HTMLElement | null
      const { menu, onShowInGame, showReason } = latest.current
      if (button === 'X' && target === preview.current && (canMoveOption || canDeleteOption)) {
        event.preventDefault()
        optionActions.current?.querySelector<HTMLButtonElement>('button:enabled')?.focus()
      }
      else if (button === 'Y' && target?.closest('[data-menu-preview]')) { event.preventDefault(); setSheet('name') }
      else if (button === 'Y' && target?.closest('[data-menu-id]')) {
        const found = catalog.menus.find(item => item.id === target.closest<HTMLElement>('[data-menu-id]')?.dataset.menuId)
        if (found) { event.preventDefault(); setActionsFor(found.id) }
      }
      else if (button === 'X' && menu && onShowInGame && !showReason) { event.preventDefault(); onShowInGame(menu.id) }
    }
    node.addEventListener(PAD_EVENT, onPad)
    return () => node.removeEventListener(PAD_EVENT, onPad)
  })
  /** The nearest slice in the arrow's direction, from the selected one's place on
   *  the drawing; null when it is already the furthest that way. */
  const sliceToward = (key: string): number | null => {
    const centres = new Map<number, { x: number; y: number }>()
    preview.current?.querySelectorAll<HTMLElement>('[role="button"][aria-label]').forEach(region => {
      const index = Number(region.getAttribute('aria-label')?.split(':')[1])
      const box = (region.querySelector<HTMLElement>('[data-nav-box]') ?? region).getBoundingClientRect()
      if (Number.isInteger(index) && box.width) centres.set(index, { x: box.left + box.width / 2, y: box.top + box.height / 2 })
    })
    const from = centres.get(slotIndex)
    if (!from) return null
    const [dx, dy] = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[key] ?? [0, 0]
    let best: { index: number; score: number } | null = null
    for (const [index, at] of centres) {
      if (index === slotIndex) continue
      const along = (at.x - from.x) * dx + (at.y - from.y) * dy
      const across = Math.abs((at.x - from.x) * dy + (at.y - from.y) * dx)
      // Anything further that way counts; the nearest (sideways counting double) wins,
      // so on a ring Right climbs to the rightmost slice and only then leaves.
      // At the edge of a partial grid row, leave the grid. A diagonal
      // neighbour makes Right from the last cell jump up to an earlier row.
      if (along < 6 || (menu?.type === 'TOUCH' && across > 2)) continue
      const score = along + across * 2
      if (!best || score < best.score) best = { index, score }
    }
    return best?.index ?? null
  }

  const onPreviewKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!menu || event.target !== event.currentTarget) return
    if (event.key.startsWith('Arrow')) {
      // The D-pad moves to the slice that way on the drawing. At the edge (no
      // slice further that way) the arrow is left alone, so focus moves on to
      // the panel beside the preview -- a wrap-around here trapped focus.
      const next = sliceToward(event.key)
      if (next === null) return
      event.preventDefault(); event.stopPropagation()
      setSlot(next)
    } else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSheet('action') }
    else if (event.key === 'y' || event.key === 'Y') { event.preventDefault(); setSheet('name') }
  }

  const sourceName = (attachment?: MenuAttachment) => attachment ? menuSourceLabel(attachment.source, deviceType) : 'Nothing yet'
  const first = menu?.attachments[0]
  const openerHint = !first ? 'Nothing opens it yet'
    : first.activation === 'HOLD' || first.activation === 'TOGGLE'
      ? !first.input || first.input === 'NONE' ? 'Choose a button'
        : `${first.activation === 'HOLD' ? 'Hold' : 'Tap'} ${inputDisplayName(first.input, family)}`
      : first.activation === 'ALWAYS' ? 'Always ready' : `Picks ${selectionLabel(first.selection, first).toLowerCase()}`
  const showHint = onShowInGame ? (showReason ? '' : 'X:Show in game;') : ''

  // The empty state (Kit: "Empty state · Menus tab, nothing made yet").
  if (!catalog.menus.length && !catalog.problem) return (
    <div className={styles.page} data-virtual-menus-page="" data-empty="">
      <TemplateCards onPick={create} deviceType={deviceType} />
      {!details && editProblem && <p role="alert" className={styles.alert}>{editProblem}</p>}
    </div>
  )

  const hue = (opener: { layerIndex?: number }) => opener.layerIndex === undefined ? undefined : layerHue(layerSlotOf(opener.layerIndex))
  const placeLine = menu ? `${describeScreenPosition(menu.placement.x, menu.placement.y)} · shows ${({ touch: 'when opened', navigate: 'while moving', ring: 'on a slice', never: 'never' } as const)[menu.placement.reveal]}` : ''
  return (
    <div className={styles.page} data-virtual-menus-page="">
      <nav ref={rail} className={styles.rail} aria-label="Menus">
        <span className={styles.railKeys} aria-hidden="true"><ButtonGlyph button="LT" family={family} />Menu<ButtonGlyph button="RT" family={family} /></span>
        {catalog.menus.map(item => {
          const openedIn = (openers.get(item.id) ?? []).find(opener => opener.layer)
          const attachment = item.attachments[0]
          return <div key={item.id} className="more-host" style={{ position: 'relative' }}><button type="button" className={styles.railItem} data-menu-id={item.id} aria-current={menu?.id === item.id ? 'true' : undefined}
            data-hints={`A:Edit;Y:Menu actions;${showHint}LT/RT:Menu;B:Back`} data-caption={`${item.name} · ${behaviourSentence(item, deviceType)}`}
            onClick={() => { setSelected(item.id); requestAnimationFrame(() => preview.current?.focus()) }} onFocus={() => setSelected(item.id)}
            onContextMenu={event => { event.preventDefault(); event.stopPropagation(); setActionsFor(item.id) }}>
            <b>{item.name}</b>
            <span>
              {openedIn && <><span className={styles.modeTag} style={{ '--mode-hue': hue(openedIn) } as CSSProperties} aria-hidden="true" />{openedIn.layer!.name} · </>}
              {openedIn ? sourceName(attachment).toLowerCase() : sourceName(attachment)} · {openedIn ? item.actions.length : unitOf(item.type, item.actions.length)}
            </span>
          </button>
            <Menu open={actionsFor === item.id} onOpenChange={open => setActionsFor(open ? item.id : null)}
              ariaLabel={`Actions for ${item.name}`} width={240} trigger={<button type="button" className={chipStyles.chip}>⋯</button>}
              items={[
                ...(onShowInGame ? [{ label: 'Show in game', disabled: !!showReason, onSelect: () => onShowInGame(item.id) }] : []),
                { label: 'Rename', onSelect: () => renameMenu(item) },
                { label: 'Delete…', icon: <Icon name="remove" size={16} />, onSelect: () => { setSelected(item.id); setDetails('delete') } },
              ]} />
          </div>
        })}
        <button type="button" className={`${styles.railItem} ${styles.newMenu}`} aria-disabled={catalog.menus.length >= MAX_MENUS || !!catalog.problem ? 'true' : undefined}
          data-reason={catalog.menus.length >= MAX_MENUS ? 'A configuration holds up to 16 menus' : catalog.problem ? 'Fix the menu catalogue in the source first' : undefined}
          data-hints="A:Choose a start;B:Back" onClick={() => { if (catalog.menus.length < MAX_MENUS && !catalog.problem) setCreating(true) }}>
          <Icon name="add" size={20} /><b>New menu</b>
        </button>
        <p className={styles.railNote}><b>{catalog.menus.length} of {MAX_MENUS}</b> · {MAX_MENUS - catalog.menus.length} free</p>
      </nav>

      <section className={styles.centre} aria-label={menu?.name ?? 'Menu'}>
        {catalog.problem ? <p role="alert" className={styles.alert}>{catalog.problem}</p> : menu && <>
          <header className={styles.title}><h2>{menu.name}</h2><span>{behaviourSentence(menu, deviceType)}</span></header>
          {!details && editProblem && <p role="alert" className={styles.alert}>{editProblem}</p>}
          {deviceType === 25 && menu.attachments.some(a => !menuSourceAvailable(a.source, deviceType)) && <div className={styles.alert} role="alert">
            <p>This menu uses an input the Azeron does not have. Use its thumbstick to pick a slice.</p>
            <button type="button" onClick={() => change({ attachments: menu.attachments.map(a => menuSourceAvailable(a.source, deviceType) ? a : { ...a, source: 'LSTICK' }) })}>Use thumbstick</button>
          </div>}
          <div ref={preview} className={styles.preview} role="button" tabIndex={0} data-menu-preview="" data-preview-navigation="" data-arrows="horizontal"
            aria-label={`${menu.name}, ${isCentre ? 'centre' : `${unit.toLowerCase()} ${slotIndex + 1} of ${menu.actions.length}`}: ${optionName(action)}`}
            data-hints={`MOVE:${unit};A:Change action;${canMoveOption || canDeleteOption ? `X:${isCentre ? 'Centre' : unit} actions;` : showHint}Y:Icon and name;LT/RT:Menu;B:Back`}
            data-caption={`${isCentre ? 'Centre' : `${slotName} of ${menu.actions.length}`} · ${optionName(action)}`}
            // A click on a slice selects it (the drawing's own onSelect); a click
            // elsewhere only takes focus. Double-click, A or Enter open the action.
            onKeyDown={onPreviewKey} onClick={event => { if (!(event.target as HTMLElement).closest('[role="button"][aria-label]')) preview.current?.focus() }}
            onDoubleClick={() => setSheet('action')}>
            <div className={styles.previewArt} data-bar={menu.type === 'HOTBAR' || undefined}>
              <MenuPreview menu={namedMenuOverlay(menu)} aspect={menu.type === 'HOTBAR' ? 5 : 1} selectedCommand={`${menu.id}:${slotIndex}`} hotCommand={live ? `${menu.id}:${live.selected}` : null}
                livePoint={live?.cursor ? { x: live.cursor.x * 2 - 1, y: live.cursor.y * 2 - 1 } : null} maxHeight={310} managedFocus
                onSelect={command => { setSlot(Number(command.split(':')[1])); preview.current?.focus() }} />
            </div>
            <p className={styles.previewCaption} data-live={!!live || undefined}>{live && 'Live · '}{highlightedAction
              ? `${highlightedCentre ? 'Centre' : `${positionName(highlighted)} of ${menu.actions.length}`} · ${optionName(highlightedAction)}`
              : 'No item selected'}</p>
          </div>
          <div className={styles.kinds}>
            {KINDS.map(kind => {
              const reason = kind.type === 'HOTBAR' && menu.attachments.some(a => a.navigation === 'JOYSTICK_CURSOR') ? 'A cursor needs a wheel or a grid: set Stick moves to Straight to a slice first'
                : kind.type !== 'HOTBAR' && menu.attachments.some(a => a.source === 'DPAD' || a.source === 'ABXY') ? 'The D-pad and face buttons only step a hotbar: remove those controls first' : undefined
              return <button key={kind.type} type="button" className={styles.kind} data-review-field={menu.type === kind.type ? 'type' : undefined} role="radio" aria-checked={menu.type === kind.type} data-current={menu.type === kind.type ? 'true' : undefined}
                aria-disabled={reason ? 'true' : undefined} data-reason={reason} data-hints={reason ? 'B:Back' : `A:Use ${TYPE_LABEL[kind.type]};${showHint}LT/RT:Menu;B:Back`}
                data-caption={`${TYPE_LABEL[kind.type]} · ${TYPE_CAPTION[kind.type]}`} onClick={() => { if (!reason) setType(kind.type) }}>
                <span className={styles.kindArt} aria-hidden="true"><Icon name={kind.icon} size={40} /></span><b>{TYPE_LABEL[kind.type]}</b>
              </button>
            })}
            <Stepper label={menu.type === 'TOUCH' ? 'Zones' : menu.type === 'HOTBAR' ? 'Slots' : 'Slices'} value={menu.actions.length} min={minimumOptions} max={25}
              caption="Empty options go first. Increase the count before saving to restore removed options." onChange={setCount} />
            {menu.type === 'TOUCH' && <Stepper label="Columns" value={menu.columns} min={1} max={menu.actions.length} caption="Zones across the grid" onChange={columns => change({ columns })} />}
          </div>
        </>}
      </section>

      {menu && !catalog.problem && <aside className={styles.side} aria-label={`${menu.name} · selected item and appearance`}>
        <section className={styles.slotPanel} aria-label={isCentre ? 'Centre' : `${slotName} of ${menu.actions.length}`}>
          <div className={styles.slotHead}>
            <div className={styles.slotText}>
              <h3>{action?.label || (action && isEmptyBinding(action.binding) ? 'Empty' : slotName)}</h3>
              <span>{isCentre ? 'Centre action' : `${slotName} of ${menu.actions.length}`}</span>
            </div>
            <button type="button" className={styles.rename} data-hints="A:Rename;B:Back" onClick={renameSlot}>Rename</button>
          </div>
          <div className={styles.editItem}>
            {action && <IconPicker triggerClassName={styles.slotIcon} value={action.icon} item={`${menu.id}:${slotIndex}`} menuName={menu.name}
              label={action.label || slotName} onChange={icon => changeAction(slotIndex, { icon })} />}
            <button type="button" className={styles.slotBinding} data-hints="A:Change action;B:Back" onClick={() => setSheet('action')}>
              <b>{hasBinding ? describeBinding(action.binding, t) : 'Unassigned'}</b>
              <span>{hasBinding ? 'Change action' : 'Add action'}</span>
            </button>
          </div>
          <div ref={optionActions} className={styles.slotChips} onKeyDown={event => {
            // Keep horizontal navigation between these buttons, even
            // when the nearest neighbour is on the menu rail.
            if (event.altKey || event.ctrlKey || event.metaKey) return
            if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
              event.preventDefault()
              event.stopPropagation()
              const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'))
              const index = buttons.findIndex(button => button === event.target)
              if (index >= 0) buttons[index + (event.key === 'ArrowRight' ? 1 : -1)]?.focus()
            } else if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              preview.current?.focus()
            }
          }}>
            <button type="button" className={styles.chip} disabled={!canMoveOption}
              data-hints={`A:Move or swap;B:Return to ${optionType}`} onClick={() => setSheet('move')}>Move or swap…</button>
            <button type="button" className={styles.chip} disabled={!canDeleteOption}
              title={canDeleteOption ? undefined : `A menu needs at least ${unitOf(menu.type, minimumOptions)}.`}
              data-hints={`A:Delete ${optionType};B:Return to ${optionType}`} onClick={() => setSheet('deleteOption')}>
              <Icon name="remove" size={16} />Delete {optionType}
            </button>
          </div>
          {output.warnings.length > 0 && <p role="status" className={styles.warn}>
            {controller === 'NONE' ? 'Some items send gamepad buttons, which need a virtual controller. ' : 'Some items use another virtual controller’s buttons. '}
            {controller === 'NONE' && <button type="button" className={styles.inlineButton} data-hints="A:Turn on Xbox output;B:Back" onClick={() => enableOutput()}>Use Xbox output</button>}
          </p>}
        </section>
        <OpenRow icon={<Icon name="joysticks" size={22} />} label="Opened by" hint={openerHint}
          value={menu.attachments.length > 1 ? `${sourceName(menu.attachments[0])} +${menu.attachments.length - 1}` : sourceName(menu.attachments[0])} onOpen={() => setDetails('opened')}
          hints={`A:Open;${showHint}LT/RT:Menu;B:Back`} />
        <section className={styles.look} aria-label="Menu appearance">
          <span className={styles.eyebrow}>Menu appearance</span>
          <ValueRow data={{ 'data-review-field': 'look' }} label="Size" value={menu.placement.size} min={120} max={1600} step={10} format={value => `${value} px`} onChange={size => presentation({ size })} />
          <ValueRow label="Icon size" value={menuIconSize(menu.placement)} min={4} max={80} step={1} format={value => `${value} px`} onChange={iconSize => presentation({ iconSize })} />
          <ValueRow label="Name size" value={menu.placement.labelFontSize ?? 18} min={8} max={40} step={1} format={value => `${value} px`} onChange={labelFontSize => presentation({ labelFontSize })} />
          <ValueRow label="Key size" value={menu.placement.outputFontSize ?? menu.placement.fontSize} min={8} max={40} step={1} format={value => `${value} px`} onChange={outputFontSize => presentation({ outputFontSize })} />
        </section>
        <OpenRow icon={<Icon name="overview" size={22} />} label="Position on screen" hint={placeLine} onOpen={() => setPositioning('one')} hints={`A:Open;${showHint}LT/RT:Menu;B:Back`} />
        <OpenRow label="More" hint={menu.type === 'RADIAL' ? 'Display, timing, centre and delete' : 'Display, timing and delete'} onOpen={() => setDetails('more')} hints={`A:Open;${showHint}LT/RT:Menu;B:Back`} />
        {onShowInGame && <button type="button" className={styles.showButton} aria-disabled={showReason ? 'true' : undefined} data-reason={showReason ?? undefined}
          data-hints={showReason ? 'B:Back' : 'A:Show in game;B:Back'} data-caption="Show in game · Runs the configuration with this menu open, until you return"
          onClick={() => { if (!showReason) onShowInGame(menu.id) }}>Show in game</button>}
      </aside>}

      {menu && sheet === 'move' && action && <Sheet open inPlace title={`Move or swap ${optionName(action)}`} eyebrow={menu.name} onClose={() => setSheet(null)}
        description="Choose an empty position to move the option. Choose an occupied position to swap them." hints={[{ button: 'A', label: 'Choose' }, { button: 'B', label: 'Cancel' }]}>
        <div className={styles.sheetRows}>{[...menu.actions, ...(centre && menu.centerAction ? [menu.centerAction] : [])].map((item, index) =>
          <OpenRow key={index} label={positionName(index)} value={optionName(item)} disabled={index === slotIndex ? 'Current position' : undefined}
            hint={index === slotIndex ? 'Current position' : undefined}
            data={index === (slotIndex === 0 ? 1 : 0) ? { 'data-autofocus': '' } : undefined}
            onOpen={() => moveOption(index)} hints="A:Choose;B:Cancel" />)}</div>
      </Sheet>}
      {menu && sheet === 'deleteOption' && action && <Dialog role="alertdialog" width={440} title={`Delete ${optionType}?`} descriptionId="delete-option-description" onClose={() => setSheet(null)}
        hints={[{ button: 'A', label: 'Choose' }, { button: 'B', label: 'Keep' }]}>
        <div className={styles.deleteChoices}>
          <p id="delete-option-description">Remove {action.label ? `“${action.label}”` : isCentre ? 'the centre action' : `${optionType} ${slotIndex + 1}`} from {menu.name}.{!isCentre && slotIndex < menu.actions.length - 1 && ' Later options move up one place.'}</p>
          <button type="button" className={styles.keep} data-autofocus="" data-modal-close data-hints="A:Keep;B:Keep" onClick={() => setSheet(null)}>Keep {optionType}</button>
          <button type="button" className={styles.deleteButton} data-hints="A:Delete;B:Keep" onClick={deleteOption}>Delete {optionType}</button>
        </div>
      </Dialog>}
      {menu && sheet === 'action' && action && <SlotSheet menu={menu} index={isCentre ? -1 : slotIndex} family={family} controller={controller} enableOutput={enableOutput}
        onIcon={icon => changeAction(slotIndex, { icon })} onRename={label => changeAction(slotIndex, { label })} onChange={binding => changeAction(slotIndex, { binding })} onClose={() => { setSheet(null); requestAnimationFrame(() => preview.current?.focus()) }} />}
      {menu && sheet === 'center' && menu.centerAction && <SlotSheet menu={menu} index={-1} family={family} controller={controller} enableOutput={enableOutput}
        onIcon={icon => changeAction(menu.actions.length, { icon })} onRename={label => change({ centerAction: { ...menu.centerAction!, label } })} onChange={binding => change({ centerAction: { ...menu.centerAction!, binding } })} onClose={() => setSheet(null)} />}
      {menu && sheet === 'name' && action && <Sheet open inPlace onClose={() => { setSheet(null); requestAnimationFrame(() => preview.current?.focus()) }} eyebrow={`${menu.name} · ${slotName}`} title="Icon and name"
        hints={[{ button: 'A', label: 'Choose' }, { button: 'B', label: 'Done' }]} lead={action.icon ? <BindingIconArt value={action.icon} size={28} /> : undefined}>
        <div className={styles.sheetRows}>
          <OpenRow label="Icon" hint={action.icon ? 'Change icon' : 'Add icon'} value={action.icon ? iconName(action.icon) : 'None'} onOpen={() => setSheet('icon')} hints="A:Choose an icon;B:Done" />
          <OpenRow label="Name" hint="Label in the overlay" value={action.label || 'No name'} onOpen={renameSlot} hints="A:Rename;B:Done" />
        </div>
      </Sheet>}
      {menu && sheet === 'icon' && action && <IconPickerPage value={action.icon} itemLabel={action.label || slotName} item={`${menu.id}:${slotIndex}`} menuName={menu.name}
        onChange={icon => { changeAction(slotIndex, { icon }); setSheet('name') }} onClose={() => setSheet('name')} />}
      {menu && details && <MenuDetails editProblem={editProblem}
        openerNames={[...new Set((openers.get(menu.id) ?? []).map(({input, layer}) =>
          `${inputDisplayName(input, family)} (${layer?.name ?? 'Default'})`))]}
        menu={menu} menus={catalog.menus} panel={details} deviceType={deviceType} family={family}
        onChange={change} onRename={() => renameMenu(menu)} onEditCentre={() => setSheet('center')} onPositionAll={() => setPositioning('all')}
        onDelete={() => { update(catalog.menus.filter(old => old.id !== menu.id)); setDetails(null); setSelected(null) }} onClose={() => { setEditProblem(null); setDetails(null) }} />}
      {menu && positioning && <MenuPositionPage menu={menu} menus={catalog.menus} all={positioning === 'all'} onAll={() => setPositioning('all')}
        onChange={(id, patch) => update(catalog.menus.map(item => item.id === id ? { ...item, placement: { ...item.placement, ...patch } } : item))} onClose={() => setPositioning(null)} />}
      {creating && <SubPage open onClose={() => setCreating(false)} trail={['Menus']} title="New menu">
        <TemplateCards onPick={create} deviceType={deviceType} />
      </SubPage>}
      <span hidden data-config-name={configName} />
    </div>
  )
}

function TemplateCards({ onPick, deviceType }: { onPick: (template: Template) => void; deviceType?: number }) {
  const art = (template: Template) => {
    const sample = template.build('preview', template.label)
    const hotbar = sample.type === 'HOTBAR'
    const preview = namedMenuOverlay({ ...sample, placement: {
      ...sample.placement, size: hotbar ? 360 : 150, labelFontSize: 16, outputFontSize: 16,
      showLabels: false, showKeys: template.key !== 'empty',
    } })
    return <span className={styles.templateArt} data-hotbar={hotbar || undefined}>
      <MenuPreview fill menu={preview} aspect={hotbar ? 5 : 1} maxHeight={150} />
    </span>
  }
  return <section className={styles.emptyState} aria-label="Start a menu">
    <p>Hold a button, point at what you want, let go. Choose a starting shape.</p>
    <ModeCards options={MENU_TEMPLATES.map(template => ({ value: template.key, label: template.label, caption: deviceType === 25 && template.key === 'quick' ? '4 big slices on the thumbstick' : template.caption, art: art(template) }))} value=""
    onChange={key => { const template = MENU_TEMPLATES.find(item => item.key === key); if (template) onPick(template) }} useLabel={card => card.value === 'empty' ? 'Start empty' : `Start a ${card.label.toLowerCase()}`} />
    <p className={styles.templateNote}>To bind zones directly on a trackpad, open Trackpads and choose “Zones you bind”.</p>
  </section>
}

/** A count changed with ◂ ▸ ("Slices ◂ 8 ▸ · 2 to 25"). */
function Stepper({ label, value, min, max, caption, onChange }: { label: string; value: number; min: number; max: number; caption: string; onChange: (value: number) => void }) {
  const step = (by: number) => { const next = Math.min(max, Math.max(min, value + by)); if (next !== value) onChange(next) }
  return <div className={styles.stepper} data-review-field={label === 'Columns' ? 'columns' : 'count'} tabIndex={0} role="slider" aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} data-arrows="horizontal"
    data-hints="MOVE:Change;A:Type a number;B:Back" data-caption={`${label} · ${caption}`}
    onKeyDown={event => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); event.stopPropagation(); step(event.key === 'ArrowRight' ? 1 : -1) }
      else if (event.key === 'Enter') { event.preventDefault(); requestValueEntry({ title: label, value: String(value), numeric: true, hint: `${min} to ${max}`, onDone: text => { const n = Math.round(Number(text)); if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n))) } }) }
    }}>
    <span>{label}</span>
    <b><button type="button" tabIndex={-1} aria-hidden="true" onClick={() => step(-1)}>◂</button>{value}<button type="button" tabIndex={-1} aria-hidden="true" onClick={() => step(1)}>▸</button></b>
    <small>{min} to {max}</small>
  </div>
}

/** A slice's action on the binding sheet (BIND's BindingSheetBody). */
function SlotSheet({ menu, index, family, controller, enableOutput, onIcon, onRename, onChange, onClose }: {
  menu: VirtualMenu; index: number; family: ReturnType<typeof controllerVisualFamily>; controller: VirtualControllerType; enableOutput: (scheme?: 'XBOX' | 'DS4') => void
  onIcon: (icon: string) => void; onRename: (label: string) => void; onChange: (binding: string) => void; onClose: () => void
}) {
  const { t } = useTranslation()
  const item = index < 0 ? menu.centerAction! : menu.actions[index]
  const name = index < 0 ? 'Centre' : `${menu.type === 'TOUCH' ? 'Zone' : menu.type === 'HOTBAR' ? 'Slot' : 'Slice'} ${index + 1}`
  const api = menuSlotApi({
    value: item.binding, onChange, title: `${menu.name} · ${item.label || name}`, shortName: item.label || name, label: item.label || undefined,
    onRename, family, glyph: item.icon ? <BindingIconArt value={item.icon} size={28} /> : <Icon name="menuLayout" size={28} />,
    virtualControllerType: controller, onEnableVirtualController: enableOutput, t,
  })
  // inPlace: the sheet opens full-screen pickers; a body-level sheet would sit over them (console.css).
  return <Sheet open inPlace onClose={onClose} width={700} eyebrow={`${menu.name} · ${name}`} title={item.label || name}
    lead={api.glyph} actions={<IconPicker triggerClassName={styles.sheetIcon} value={item.icon} item={`${menu.id}:${index < 0 ? menu.actions.length : index}`}
      label={item.label || name} menuName={menu.name} onChange={onIcon} />}
    hints={[{ button: 'A', label: 'Choose' }, { button: 'X', label: 'Clear' }, { button: 'B', label: 'Done' }]}>
    <BindingSheetBody api={api} />
  </Sheet>
}
