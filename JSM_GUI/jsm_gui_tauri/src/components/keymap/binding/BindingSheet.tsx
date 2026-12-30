import { inputContent, InputText } from '../../glyphs/InputText'
import { useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { LayerUsageContext } from '../../LayerBar'
import { useShell } from '../../../shell/ShellContext'
import { Icon, type IconName } from '../../icons/Icon'
import { readVirtualMenus } from '../../../utils/virtualMenus'
import { parseMenuCommand } from '../../../utils/menuCommands'
import { OpenRow } from '../../ui/console'
import { InputGlyph } from '../../glyphs/InputGlyph'
import { requestInputChords, requestOpenBinding, takePendingChords } from './variantScope'
import { KindPicker, SEND_KINDS, type SendKind } from '../pickers/KindPicker'
import { commandForValue, type BindingCommand, type BindingCommandPatch } from '../../../utils/bindingCommands'
import { describeCommandOutput, describeBinding } from '../../../utils/bindingDescription'
import { inputDisplayName } from '../../../keymap/inputNames'
import { heldInput, isReleasedInput } from '../../../utils/released'
import { modeshiftTriggers, readModeshift } from '../../../utils/modeshift'
import { inputUsage, isControllerInput, layerEntries, readableSetting } from '../../../utils/layers'
import { requestValueEntry } from '../../../nav/textEntry'
import {
  ACTIVATION_LABELS, COMMON_ACTIVATIONS, RARE_ACTIVATIONS, activationLabel, activationOf, commandsFor, isRare, sameActivation, sendKindOf,
  KIND_ICONS, nameSuggestions, type Activation, type ActivationRef, type BindingApi, type RareActivation,
} from './model'
import { MoreArt } from './art'
import { PairPicker } from './PairPicker'
import { FineTunePage, fineTuneSummary, nameAction } from './FineTunePage'
import { WhileHoldingPage } from './WhileHoldingPage'
import { shiftDirectory } from '../../../utils/shiftDirectory'
import { requestModeshift } from '../../sticks/inputSide'
import { focusSoon, useTurboDefault, usePadButtons } from './hooks'
import styles from './binding.module.css'

// Configured actions come first. Add and Edit share one searchable picker;
// editing a row changes only that action, preserving its siblings.

const RARE_TEXT: Record<RareActivation, { title: string; text: (input: string, output: string) => string; action: string }> = {
  release: { title: 'Let go', text: input => `Fires when you release ${input}, not when you press it.`, action: 'Then choose what it sends ▸' },
  turbo: { title: 'Turbo', text: (input, output) => `Repeats ${output || 'it'} for as long as you hold ${input}.`, action: 'Repeat speed' },
  simultaneous: { title: 'Press together with…', text: input => `${input} and one other button, pressed at the same moment.`, action: 'Pick the other one by pressing it' },
  diagonal: { title: 'Stick diagonal', text: () => 'Only while two directions are pushed at once, like up and right.', action: 'Pick the two directions ▸' },
}
const RARE_ICONS: Record<RareActivation, IconName> = { release: 'apply', turbo: 'timing', simultaneous: 'chords', diagonal: 'joysticks' }

type Picking = { kind: SendKind; activation: ActivationRef; command: BindingCommand | null }

type Props = {
  api: BindingApi
  /** The tile to start on (X on a row opens at Hold). */
  initial?: ActivationRef
  /** Inside another page (a chord's every activation): no header. */
  embedded?: boolean
}

export function BindingSheetBody({ api, initial, embedded }: Props) {
  const { t } = useTranslation()
  const { layers, menuUses, text = '', onNavigate } = useContext(LayerUsageContext)
  // What holding (or letting go of) this input changes elsewhere: the binding
  // lives on the other input ("!MISC6,RSR = NONE" is R4's), so each row opens it.
  // The pad editor owns the entire shifted pad, including unused grid cells.
  // Show one link per shift without hiding independent chords or tuning rows.
  const padShifts = useMemo(() => api.shifted ? [] : shiftDirectory([{ layerId: '', layerName: '', text }])
    .filter(row => row.editor?.page === 'touchpad' && row.trigger.replace(/^!/, '') === api.button.command.toUpperCase()
      && row.changes.some(([key]) => key.endsWith('_TOUCHPAD_MODE') || key.endsWith('_GRID_SHAPE'))),
  [text, api.shifted, api.button.command])
  const changes = useMemo(() => {
    const command = api.button.command.toUpperCase()
    if (api.shifted) return []
    const entries = layerEntries(text)
    return inputUsage(text, command, layers)
      .filter(use => use.kind === 'shift' && use.target.toUpperCase() !== command)
      .filter(use => !padShifts.some(row => row.trigger.startsWith('!') === Boolean(use.released) && row.changes.some(([key]) => key === use.target)))
      .map(use => {
        const button = isControllerInput(use.target)
        const value = (entries[`${use.released ? '!' : ''}${command},${use.target}`] ?? '').split('#')[0].trim()
        return { ...use, button, name: button ? inputDisplayName(use.target, api.family) : readableSetting(use.target), value }
      })
  }, [text, layers, api.button.command, api.shifted, api.family, padShifts])
  // A button's chord is R4's (`!MISC6,RSR`): its row opens R4's sheet on its
  // Chords page, where it is listed and edited. On Layout that sheet takes this
  // one's place; elsewhere this one closes and R4's opens on the same page. A
  // setting it changes (a stick mode, gyro speed) opens that setting's page.
  const openChange = (change: { target: string; button: boolean }) => {
    if (change.button && requestInputChords(change.target)) return
    const host = root.current?.closest('details')
    if (host) host.open = false
    requestAnimationFrame(() => onNavigate?.(change.target))
    if (change.button) window.setTimeout(() => requestOpenBinding({ command: change.target }), 120)
  }
  // Only changing other inputs, nothing of its own: that role leads, and the
  // press tiles fold into one row until asked for.
  const [showOwn, setShowOwn] = useState(false)
  const menus = useMemo(() => readVirtualMenus(text).menus, [text])
  const shell = useShell()
  const root = useRef<HTMLDivElement>(null)
  const [selected, setSelected] = useState<ActivationRef>(initial ?? { kind: 'regular' })
  const [view, setView] = useState<'grid' | 'more'>('grid')
  const [picking, setPicking] = useState<Picking | null>(null)
  const [pairPick, setPairPick] = useState<{ kind: 'simultaneous' | 'diagonal'; initial?: string; command?: BindingCommand } | null>(null)
  // Fine-tune: true for the activation's first command, or one chip's command (Y on a chip).
  const [fineTune, setFineTune] = useState<boolean | string>(false)
  const [whileHolding, setWhileHolding] = useState(false)
  // Opened from another input's "R4 sends nothing" row: straight to Chords.
  useEffect(() => { if (api.modeshifts && !api.shifted && takePendingChords(api.button.command)) setWhileHolding(true) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const turboDefault = useTurboDefault()
  const [turboSpeed, setTurboSpeed] = useState<number | null>(null)

  const commands = api.commands
  const activations = useMemo(() => commands.map(activationOf), [commands])
  const selectedCommands = commandsFor(commands, selected)
  // NONE is "nothing, over the shared layout or the base": shown as None, not as a key.
  const isNone = (command: BindingCommand) => command.outputValue.trim().toUpperCase() === 'NONE'
  const realCommands = selectedCommands.filter(command => !isNone(command))
  const primary = realCommands.find(command => command.source.kind !== 'special' && command.source.kind !== 'heldLed') ?? realCommands[0]
  const rareSet = commands.filter((_, index) => { const of = activations[index]; return of && isRare(of.kind) })
  const turboCommand = commands.find(command => command.triggerKind === 'turbo')
  const output = (command: BindingCommand) => describeCommandOutput(command, layers, t, menus) || t('keymap.commandNoOutput', 'Nothing yet')
  const sendsOf = (activation: ActivationRef) => { const own = commandsFor(commands, activation); const real = own.filter(command => !isNone(command)); return real.length ? real.map(command => [api.nameOf(command), output(command)].filter(Boolean).join(' · ')).join(' + ') : own.length ? t('bind.none', 'None') : '' }
  const onlyChanges = !padShifts.length && changes.length > 0 && !showOwn && !embedded && !commands.some(command => command.outputValue.trim() && !isNone(command))
  const selectedName = selected.with ? `${activationLabel(selected.kind, t).replace(/…$/, '')} ${inputDisplayName(selected.with, api.family)}` : activationLabel(selected.kind, t)

  // A tile asked for from outside (X on the row, Details' "Open in…").
  useEffect(() => { if (initial) { setSelected(initial); setView(isRare(initial.kind) ? 'grid' : 'grid') } }, [initial?.kind, initial?.with]) // eslint-disable-line react-hooks/exhaustive-deps

  // A mode switch happens on Press or on Let go, whatever tile it was chosen from: follow it there.
  const modeSeen = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!modeSeen.current) return
    const fresh = commands.find(command => command.source.kind === 'layerAction' && !modeSeen.current!.has(command.id))
    if (!fresh) return
    modeSeen.current = null
    const to = activationOf(fresh)
    // After the picker has handed focus back (landing on a tile selects it).
    if (to) window.setTimeout(() => { setSelected(to); setView('grid'); focusSoon(() => root.current, isRare(to.kind) ? '[data-when="more"]' : `[data-when="${to.kind}"]`) }, 150)
  }, [commands])
  const add = (activation = selected) => {
    modeSeen.current = new Set(commands.filter(command => command.source.kind === 'layerAction').map(command => command.id))
    // Only an empty placeholder may be replaced when adding an action.
    const placeholder = commandsFor(commands, activation).find(command => command.source.kind === 'row' && (!command.outputValue || isNone(command))) ?? null
    setPicking({ kind: 'key', activation, command: placeholder })
  }
  const choose = (patch: BindingCommandPatch) => {
    if (!picking) return
    const { command, activation } = picking
    const extra = activation.kind === 'turbo' && turboSpeed !== null ? { turboIntervalMs: turboSpeed } : activation.with ? { conditionInput: activation.with } : undefined
    if (command && command.source.kind === 'row') api.update(command, patch)
    else if (command && (command.source.kind === 'layerAction') && patch.layerAction) api.update(command, patch)
    else {
      if (command) api.remove(command)
      api.add(activation, patch, extra)
    }
  }

  const rename = () => renameInput(api, t, shell.configName ?? undefined)
  const clearSelected = () => { if (selectedCommands.length) api.clear(selectedCommands) }

  usePadButtons(root, (button, target) => {
    if (picking || fineTune || whileHolding || pairPick) return false
    if (button === 'Y') {
      if (target.closest('[data-own-y]')) return false
      const chipY = target.closest<HTMLElement>('[data-chip-command]:not([aria-disabled="true"])')
      if (chipY?.dataset.chipCommand && realCommands.length > 1) { setFineTune(chipY.dataset.chipCommand); return true }
      if (target.closest('[data-when]') && realCommands.length === 1 && primary && api.setName &&
          primary.source.kind !== 'special' && primary.source.kind !== 'stickShift') {
        nameAction(api, primary, selectedName, output(primary), shell.configName, t)
        return true
      }
      if (chipY) {
        const command = realCommands.find(item => item.id === chipY.dataset.chipCommand)
        if (!command || !api.setName || command.source.kind === 'stickShift') return false
        nameAction(api, command, selectedName, output(command), shell.configName, t)
        return true
      }
      rename()
      return Boolean(api.onRename)
    }
    const chip = target.closest<HTMLElement>('[data-chip-command], [data-remove-command]')
    if (chip) {
      const command = commands.find(item => item.id === (chip.dataset.chipCommand ?? chip.dataset.removeCommand))
      if (command) { api.remove(command); focusSoon(() => root.current, '[data-chip-command], [data-add]') }
      return true
    }
    const rare = target.closest<HTMLElement>('[data-rare-command]')
    if (rare) {
      const command = commands.find(item => item.id === rare.dataset.rareCommand)
      if (command) api.remove(command)
      return true
    }
    if (target.closest('[data-more-card]')) return false
    clearSelected()
    return true
  })

  const tileHints = (activation: ActivationRef, set: boolean) => {
    const label = activationLabel(activation.kind, t)
    const actions = commandsFor(commands, activation).filter(command => !isNone(command))
    const canName = actions.length === 1 && api.setName && !['special', 'stickShift'].includes(actions[0].source.kind)
    return [
      set ? `A:${t('bind.reviewActions', 'Review actions')}` : `A:${t('bind.chooseWhat', 'Choose what {{activation}} sends', { activation: label })}`,
      set ? 'X:Clear' : '',
      canName ? 'Y:Name action' : api.onRename ? 'Y:Rename input' : '',
      'B:Done',
    ].filter(Boolean).join(';')
  }
  const onTileA = (activation: ActivationRef) => {
    if (commandsFor(commands, activation).some(command => !isNone(command))) focusSoon(() => root.current, '[data-chip-command]')
    else add(activation)
  }

  const rareSelected = isRare(selected.kind)
  // Stick diagonal is for direction inputs (a stick, pad or D-pad direction): a
  // face button has no "up and right" (UX review 2026-10-09).
  const moreKinds = RARE_ACTIVATIONS.filter(kind => kind !== 'diagonal' || isDirectionInput(api.button.command) || rareSet.some(command => command.triggerKind === 'diagonal'))
  const moreValue = rareSelected
    ? sendsOf(selected) || '+ Add'
    : rareSet.length ? [...new Set(rareSet.map(command => activationLabel(activationOf(command)!.kind, t)))].join(' · ') : String(moreKinds.length)


  return (
    <div ref={root} className={styles.sheet} data-capture-ignore="true" data-binding-sheet={api.command} data-embedded={embedded ? "true" : undefined}>
      {api.menuItem?.identity}
      {!api.shifted && !api.menuItem && menuUses.get(api.button.command)?.map((use, i) => (
        <div key={i} className={styles.rowContext}>{use.detail} · {t('keymap.menuControls', 'Menus')} › {use.name} › {t('keymap.menuOpenedBy', 'Opened by')}</div>
      ))}
      {!onlyChanges && <>
      <section aria-label={t('keymap.whenYou', 'When you…')} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
        <p className={styles.eyebrowLabel}>{t('bind.whenYouPress', 'When you press')}</p>
        <div className={styles.when} role="tablist" aria-label={t('keymap.whenYou', 'When you…')}>
          {COMMON_ACTIVATIONS.map((kind, index) => {
            const activation = { kind }
            const value = sendsOf(activation)
            const isSelected = !rareSelected && view === 'grid' && selected.kind === kind
            return (
              <button key={kind} type="button" role="tab" aria-selected={isSelected} className={styles.whenTile} data-when={kind} data-set={value ? 'true' : 'false'}
                data-selected={isSelected ? 'true' : undefined} data-autofocus={view === 'grid' && !rareSelected && selected.kind === kind ? '' : undefined} data-index={index}
                data-hints={tileHints(activation, Boolean(value))}
                data-caption={`${activationLabel(kind, t)} · ${value ? `sends ${value}` : 'nothing yet'}`}
                onFocus={() => { setSelected(activation); setView('grid') }}
                onClick={() => { setSelected(activation); setView('grid'); onTileA(activation) }}>
                <span className={styles.whenLabel}>{t(ACTIVATION_LABELS[kind][0], ACTIVATION_LABELS[kind][1])}</span>
                <b className={styles.whenValue}>{inputContent(value || '+ Add')}</b>
              </button>
            )
          })}
          <button type="button" role="tab" data-autofocus={rareSelected || view === 'more' ? '' : undefined} aria-selected={rareSelected || view === 'more'} aria-expanded={view === 'more'} className={styles.whenTile} data-when="more" data-more="true"
            data-set={rareSelected ? (sendsOf(selected) ? 'true' : 'false') : 'true'} data-selected={rareSelected || view === 'more' ? 'true' : undefined}
            data-hints={view === 'more' ? `A:Hide more;${api.onRename ? 'Y:Rename input;' : ''}B:Done` : `A:${t('bind.showMore', 'More ways to press')};${api.onRename ? 'Y:Rename input;' : ''}B:Done`}
            data-caption={`More · ${moreKinds.map(kind => activationLabel(kind, t).replace(/…$/, '')).join(', ')}`}
            onClick={() => setView(view === 'more' ? 'grid' : 'more')}>
            <span className={styles.whenLabel}>{inputContent(rareSelected ? selectedName : t('bind.more', 'More'))}</span>
            <b className={styles.whenValue}>{moreValue} {view === 'more' ? '▾' : '▸'}</b>
          </button>
        </div>
      </section>

      {view === 'more' ? (
        <MoreSection api={api} kinds={moreKinds} rareSet={rareSet} turboCommand={turboCommand} turboDefault={turboDefault} turboSpeed={turboSpeed} setTurboSpeed={setTurboSpeed} output={output}
          onSelect={activation => { setSelected(activation); setView('grid'); focusSoon(() => root.current, '[data-chip-command], [data-add]') }}
          onPair={kind => setPairPick({ kind })}
          onBack={() => { setView('grid'); focusSoon(() => root.current, '[data-when="more"]') }} />
      ) : (
        <section aria-label={`${selectedName} sends`} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
          <p className={styles.eyebrowLabel}>{inputContent(t('bind.sends', '{{activation}} sends', { activation: selectedName }))}</p>
          {realCommands.length > 0 && (
            <div className={styles.sends} role="group" aria-label={t('bind.sendsList', '{{activation}} sends', { activation: selectedName })}>
              {realCommands.map(command => {
                const name = api.nameOf(command)
                const action = name ? `${name} · ${output(command)}` : output(command)
                const special = command.source.kind === 'special'
                const stickShift = command.source.kind === 'stickShift' ? command.source : null
                const ledColor = command.source.kind === 'heldLed' ? command.source.color?.replace(/^#/, '') : /^LIGHT_BAR\s*=\s*x([0-9a-f]{6})/i.exec(command.outputValue)?.[1]
                return (
                  <div key={command.id} className={styles.actionRow}>
                    <button type="button" className={styles.chip} data-chip-command={command.id} data-command-row={command.id} data-trigger-kind={command.triggerKind}
                      data-capturing={api.isCapturing && command.source.kind === 'row' ? undefined : undefined}
                      aria-label={`${t('keymap.chooseAction', 'Choose action')}: ${action}`}
                      aria-disabled={special ? 'true' : undefined} data-reason={special ? 'Set on the Gyro page: this button turns gyro on or off' : undefined}
                      data-hints={special ? 'X:Remove;B:Done' : stickShift ? 'A:Open Mode shift;X:Remove;B:Done' : `A:Change;X:Remove;${realCommands.length > 1 ? 'Y:Fine-tune this one;' : api.setName ? 'Y:Name action;' : ''}B:Done`}
                      data-caption={action}
                      onClick={() => {
                        if (stickShift) requestModeshift({ page: 'joysticks', side: stickShift.target === 'LEFT' ? 'left' : 'right', trigger: api.button.command })
                        else if (!special) setPicking({ kind: sendKindOf(command), activation: selected, command })
                      }}>
                      <Icon name={KIND_ICONS[sendKindOf(command)]} size={24} />
                      {ledColor && <span className={styles.chipSwatch} style={{ background: `#${ledColor}` }} aria-hidden="true" />}
                      <span className={styles.actionText}><strong>{inputContent(action)}</strong><small>{parseMenuCommand(command.outputValue)?.verb === 'HOLD'
                        ? t('bind.virtualMenuHeldHint', 'Active while this input is held; release to finish.')
                        : sendKindOf(command) === 'menu' ? t('bind.virtualMenuKind', 'Virtual menu') : t(`bind.kind.${sendKindOf(command)}`, SEND_KINDS.find(item => item.kind === sendKindOf(command))!.label)}</small></span>
                      <span className={styles.editLabel}>{t('bind.editAction', 'Edit')}</span>
                      {command.outputBehavior !== 'normal' && <small>{behaviourWord(command.outputBehavior)}</small>}
                    </button>
                    <button type="button" className={styles.removeAction} data-remove-command={command.id} data-hints="A:Remove;X:Remove;B:Done" aria-label={`Remove ${output(command)}`} onClick={() => { api.remove(command); focusSoon(() => root.current, '[data-chip-command], [data-add]') }}><Icon name="close" size={18} /></button>
                  </div>
                )
              })}
            </div>
          )}
          <button type="button" className={styles.chip} data-add="true" data-hints="A:Also send another;B:Done"
            data-caption="Also send · several things on one press, like Ctrl and C"
            onClick={() => add()}>
            <Icon name="add" size={16} />{realCommands.length ? t('bind.alsoSend', 'Also send') : t('bind.addAction', 'Add action')}
          </button>
          {realCommands.length > 1 && <p className={styles.quietNote}>{t('bind.togetherHint', 'All actions above run from the same input. Edit or remove each one separately.')}</p>}
          {selectedCommands.some(command => command.outputKind === 'virtualController') && api.pickerProps.virtualControllerType === 'NONE' && (
            <p className={styles.warning}>{t('keymap.virtualControllerWarningCommandModeRequired')}</p>
          )}
        </section>
      )}
      </>}

      <div className={styles.folds}>
        {onlyChanges && (
          <OpenRow icon={<Icon name="add" size={22} />} label={`${api.shortName}’s own action`} value={t('bind.none', 'None')}
            hint={`Pressing ${api.shortName} sends nothing itself. Add a press, tap or hold action.`}
            onOpen={() => { setShowOwn(true); focusSoon(() => root.current, '[data-when="regular"], [data-when]') }}
            hints="A:Add;B:Done" data={{ 'data-own-actions': '' }} />
        )}
        {padShifts.map(({ trigger, editor, summary }) => editor && (
          <OpenRow key={trigger + editor.input} icon={<Icon name="tuning" size={22} />}
            label={`${editor.side === 'right' ? 'Right' : 'Left'} pad · ${summary}`}
            hint={`While ${api.shortName} is ${trigger.startsWith('!') ? 'released' : 'held'}`}
            value="Edit mode shift" hints="A:Edit mode shift;B:Done"
            onOpen={() => requestModeshift({ page: editor.page, side: editor.side, trigger })} />
        ))}
        {api.modeshifts && !api.shifted && (
          <OpenRow icon={<Icon name="chords" size={22} />} label={t('bind.whileHolding', 'Chords')}
            hint={t('bind.whileHoldingHint', 'Hold another button to make {{input}} send something else.', { input: api.shortName })}
            value={<WhileHoldingValue api={api} />} onOpen={() => setWhileHolding(true)}
            hints={`A:Open;${api.onRename ? 'Y:Rename input;' : ''}B:Done`} data={{ 'data-fold': 'while-holding' }} />
        )}
        {/* Chords where this input has no Chords page of its own (a
            card outside the Buttons list): each one, changed with A, removed with X. */}
        {!api.modeshifts && commands.filter(command => command.triggerKind === 'chord').map(command => (
          <OpenRow key={command.id} icon={<Icon name="chords" size={22} />}
            label={t('bind.whileHeld', 'With {{held}} held', { held: inputDisplayName(command.conditionInput ?? '', api.family) })}
            hint={`Sends ${output(command)}`} value={t('bind.change', 'Change')}
            onOpen={() => setPicking({ kind: sendKindOf(command), activation: { kind: 'regular' }, command })}
            hints="A:Change;X:Remove;B:Done" data={{ 'data-chip-command': command.id, 'data-command-row': command.id }} />
        ))}
        <OpenRow icon={<Icon name="tuning" size={22} />} label={t('bind.fineTune', 'Fine-tune')}
          hint={t('bind.fineTuneBehaviorHint', 'Send once · toggle · only when let go. Turbo is under More.')}
          value={fineTuneSummary(api, primary, t)} onOpen={() => setFineTune(true)}
          hints={`A:Open;${api.onRename ? 'Y:Rename input;' : ''}B:Done`} data={{ 'data-fold': 'fine-tune' }} />
      </div>

      {([false, true] as const).map(released => {
        const group = changes.filter(change => Boolean(change.released) === released)
        if (!group.length) return null
        const when = released ? `While ${api.shortName} isn’t held` : `While ${api.shortName} is held`
        return (
          <section key={String(released)} aria-label={when} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
            <p className={styles.eyebrowLabel}>{when}</p>
            <div className={styles.folds}>
              {group.map((change, index) => (
                <OpenRow key={change.target} icon={change.button ? <InputGlyph command={change.target} family={api.family} size={22} /> : <Icon name="tuning" size={22} />}
                  label={change.button ? `${change.name} sends ${!change.value || change.value.toUpperCase() === 'NONE' ? 'nothing' : describeBinding(change.value, t)}` : `${change.name} → ${change.value.replace(/_/g, ' ') || 'default'}`}
                  hint={change.button ? `Instead of its usual action. A chord set on ${change.name}: opens ${change.name}’s Chords.` : 'Saved with that setting.'}
                  value={change.button ? 'Chords' : 'Open'} onOpen={() => openChange(change)}
                  hints={`A:${change.button ? `Open ${change.name}’s chords` : `Open ${change.name}`};B:Done`}
                  data={{ 'data-modifies': change.target, ...(index === 0 && !released === !changes[0].released && onlyChanges ? { 'data-autofocus': '' } : {}) }} />
              ))}
            </div>
          </section>
        )
      })}

      {picking && (
        <KindPicker kind={picking.kind} {...api.pickerProps}
          inputLabel={`${api.shortName} · ${picking.activation.with ? `${activationLabel(picking.activation.kind, t)} ${inputDisplayName(picking.activation.with, api.family)}` : activationLabel(picking.activation.kind, t)}`}
          command={picking.command ?? { ...commandForValue(api.button.command, ''), triggerKind: picking.activation.kind, conditionInput: picking.activation.with }}
          onCapture={() => { const target = picking.command; setPicking(null); api.capture(target, picking.activation) }}
          onSelect={choose}
          onSelectCombo={keys => {
            const extra = picking.activation.with ? { conditionInput: picking.activation.with } : undefined
            api.add(picking.activation, { outputKind: 'keyboard', outputValue: keys.join(' ') }, extra, picking.command)
          }}
          onClose={() => { const id = picking.command?.id; setPicking(null); focusSoon(() => root.current, id ? `[data-chip-command="${CSS.escape(id)}"], [data-add]` : '[data-add]') }} />
      )}
      {pairPick && (
        <PairPicker kind={pairPick.kind} input={api.button.command} inputName={api.longName} family={api.family} options={api.modifierOptions}
          taken={commands.filter(command => command.triggerKind === pairPick.kind).map(command => (command.conditionInput ?? '').toUpperCase())}
          initial={pairPick.initial}
          // Focus never rests on the page behind: back to the card (or Fine-tune's row) that opened it.
          onClose={() => { const { kind, command } = pairPick; setPairPick(null); focusSoon(() => document, command ? '[data-fine-tune] [data-pair-row]' : `[data-more-card="${kind}"]`) }}
          onPick={other => {
            const kind = pairPick.kind
            setPairPick(null)
            if (pairPick.command) { api.update(pairPick.command, { conditionInput: other }); focusSoon(() => document, '[data-fine-tune] [data-pair-row]'); return }
            const activation = { kind, with: other }
            setSelected(activation)
            setView('grid')
            focusSoon(() => root.current, '[data-chip-command], [data-add]')
          }} />
      )}
      {fineTune && (
        <FineTunePage api={api} activation={selected} activationName={selectedName} onMoveTo={setSelected} commandId={typeof fineTune === 'string' ? fineTune : undefined}
          onClose={() => { const from = fineTune; setFineTune(false); focusSoon(() => root.current, typeof from === 'string' ? `[data-chip-command="${CSS.escape(from)}"], [data-fold="fine-tune"]` : '[data-fold="fine-tune"]') }}
          onChangePair={command => setPairPick({ kind: command.triggerKind as 'simultaneous' | 'diagonal', initial: command.conditionInput, command })} />
      )}
      {whileHolding && api.modeshifts && <WhileHoldingPage api={api} onClose={() => { setWhileHolding(false); focusSoon(() => root.current, '[data-fold="while-holding"]') }} />}
    </div>
  )
}

/** Y Rename: the input's own name ("Jump"), on the on-screen keyboard with
 *  suggestions from what it sends. */
export function renameInput(api: BindingApi, t: TFunction, where?: string) {
  if (!api.onRename) return
  const outputs = api.commands.map(command => describeCommandOutput(command, [], t)).filter(Boolean)
  requestValueEntry({
    title: t('bind.renameInputTitle', 'Rename input · {{input}}', { input: api.longName }),
    input: api.button.command,
    where: where ? `${where} · ${api.longName} · ${t('bind.rename', 'Rename')}` : undefined,
    eyebrow: `${api.longName} · All actions`,
    hint: t('bind.inputNameHint', 'Names the whole input. Individual action names stay the same.'),
    value: api.label ?? '',
    suggestions: nameSuggestions(outputs),
    onDone: value => api.onRename?.(value.trim()),
  })
}

function behaviourWord(behaviour: BindingCommand['outputBehavior']) {
  return behaviour === 'tapOnce' ? 'once' : behaviour === 'toggle' ? 'toggle' : behaviour === 'releaseOnly' ? 'on let go' : ''
}


/** "None", or "LB: Marker · +1". */
function WhileHoldingValue({ api }: { api: BindingApi }) {
  const { t } = useTranslation()
  const props = api.modeshifts!
  const target = useMemo(() => ({ id: api.button.command, title: api.longName, buttons: [{ command: api.button.command, label: api.longName }] }), [api.button.command, api.longName])
  const triggers = modeshiftTriggers(props.text, target)
  if (!triggers.length) return <>{t('bind.none', 'None')}</>
  const first = triggers[0]
  const value = readModeshift(props.text, first, api.button.command.toUpperCase()) ?? ''
  const shown = `${isReleasedInput(first) ? 'Not ' : ''}${inputDisplayName(heldInput(first), api.family)}: ${value && value.toUpperCase() !== 'NONE' ? describeBinding(value, t) : 'nothing'}`
  return <><InputText text={shown} />{triggers.length > 1 ? ` · +${triggers.length - 1}` : ''}</>
}

/** A stick, pad or D-pad direction: the inputs a Stick diagonal pairs. */
const isDirectionInput = (command: string) => /^(UP|DOWN|LEFT|RIGHT|[LRT](UP|DOWN|LEFT|RIGHT)|M(UP|DOWN|LEFT|RIGHT))$/.test(command.toUpperCase())

type MoreProps = {
  api: BindingApi
  /** The ways offered here (Stick diagonal only on a direction). */
  kinds: RareActivation[]
  rareSet: BindingCommand[]
  turboCommand?: BindingCommand
  turboDefault: number
  turboSpeed: number | null
  setTurboSpeed: (value: number | null) => void
  output: (command: BindingCommand) => string
  onSelect: (activation: ActivationRef) => void
  onPair: (kind: 'simultaneous' | 'diagonal') => void
  onBack: () => void
}

/** BindingMore: four more ways to press, each adding its own action. */
function MoreSection({ api, kinds, rareSet, turboCommand, turboDefault, turboSpeed, setTurboSpeed, output, onSelect, onPair, onBack }: MoreProps) {
  const { t } = useTranslation()
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => { focusSoon(() => root.current, '[data-more-card]') }, [])
  const pressOutput = api.commands.find(command => command.triggerKind === 'regular' && command.source.kind === 'row')
  // The repeat speed is read here and changed in Fine-tune ▸ Turbo: a stepper
  // on the card took ◂ ▸ from a plain walk across the cards (UX review 2026-10-09).
  const speed = turboCommand ? turboCommand.turboIntervalMs ?? null : turboSpeed
  void setTurboSpeed
  const speedText = speed === null ? t('bind.speedDefault', 'Default ({{ms}} ms)', { ms: turboDefault }) : `${speed} ms`
  const onCardKey = () => (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onBack() }
  }
  return (
    <section ref={root} aria-label={t('bind.moreWays', 'More ways to press {{input}}', { input: api.shortName })} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
      <div className={styles.moreHead}>
        <p className={styles.eyebrowLabel}>{t('bind.moreWays', 'More ways to press {{input}}', { input: api.shortName })}</p>
        <span className={styles.quiet} style={{ fontSize: 'var(--fs-hint)' }}>{t('bind.eachAdds', 'Each adds its own action')}</span>
      </div>
      <div className={styles.moreGrid}>
        {kinds.map(kind => {
          const own = rareSet.filter(command => command.triggerKind === kind)
          const text = RARE_TEXT[kind]
          const set = own.length > 0
          const pair = kind === 'simultaneous' || kind === 'diagonal'
          const addLabel = `Add ${text.title.replace(/…$/, '')}`
          const hints = `A:${set && !pair ? `Change ${text.title}` : addLabel};${set && !pair ? 'X:Remove;' : ''}B:Close More`
          return (
            <button key={kind} type="button" className={styles.moreCard} data-more-card={kind} data-set={set ? 'true' : undefined}
              data-rare-command={set && !pair ? own[0].id : undefined}
              data-hints={hints} data-caption={`${text.title} · ${text.text(api.shortName, '')}`}
              onKeyDown={onCardKey()}
              onClick={() => {
                if (pair) { onPair(kind); return }
                onSelect({ kind })
              }}>
              <span className={styles.moreArt}><MoreArt kind={kind} input={api.shortName} /></span>
              <span className={styles.moreTitle}><Icon name={RARE_ICONS[kind]} size={20} />{t(ACTIVATION_LABELS[kind][0], ACTIVATION_LABELS[kind][1])}</span>
              <span className={styles.moreText}>{inputContent(text.text(api.shortName, pressOutput ? output(pressOutput) : ''))}</span>
              {kind === 'turbo'
                ? <span className={styles.moreAction}>{t('bind.repeatSpeed', 'Repeat speed')}: {speedText} · in Fine-tune</span>
                : <span className={styles.moreAction}>{text.action}</span>}
              {set && <span className={styles.moreSet}>{inputContent(pair ? own.map(command => inputDisplayName(command.conditionInput ?? '', api.family)).join(' · ') : `Sends ${own.map(output).join(' + ')}`)}</span>}
            </button>
          )
        })}
      </div>
      {rareSet.length > 0 && (
        <div className={styles.moreList} aria-label={t('bind.moreSet', 'Set on this button')}>
          <p className={styles.eyebrowLabel}>{t('bind.moreSet', 'Set on this button')}</p>
          {rareSet.map(command => {
            const activation = activationOf(command)!
            const name = activation.with ? `${activationLabel(activation.kind, t).replace(/…$/, '')} ${inputDisplayName(activation.with, api.family)}` : activationLabel(activation.kind, t)
            return (
              <OpenRow key={command.id} label={name} hint={`Sends ${output(command)}${command.turboIntervalMs ? ` · every ${command.turboIntervalMs} ms` : ''}`}
                value={t('bind.change', 'Change')} onOpen={() => onSelect(activation)}
                hints="A:Change;X:Remove;B:Close More" data={{ 'data-rare-command': command.id }} />
            )
          })}
        </div>
      )}
    </section>
  )
}

export type { Activation }
export { sameActivation }
