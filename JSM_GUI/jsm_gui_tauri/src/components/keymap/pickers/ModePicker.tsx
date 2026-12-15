import { useContext, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ActionPickerProps } from '../ActionPicker'
import { PickerPage, PickerSection, useRefocusOn } from './PickerPage'
import { usePickerWords } from './pickerShared'
import { OpenRow, SegmentedRow } from '../../ui/console'
import { LayerUsageContext } from '../../LayerBar'
import { actionsOnInput, activatorInput, parseActivator, type ActivatorCondition, layerHue, layerSlot, layerVerbKeys, layerVerbOrder, sameLayerAction, visibleOverrideKeys, type LayerAction, type LayerVerb } from '../../../utils/layers'
import styles from './Pickers.module.css'
import { layerRemovalValue, parseLayerRemoval } from '../../../utils/layerBinding'
import { ButtonCapture } from '../../modes/ButtonCapture'
import { inputDisplayName } from '../../../keymap/inputNames'
import { useShell } from '../../../shell/ShellContext'

// Switch mode · mode, then how (console v2, PickerFamily). The configuration's
// modes as tiles in their colours; "When A is pressed" Hold · Toggle · Turn on ·
// Turn off; "Happens on" Press · Let go; "Only while" another button is held
// or let go (written "!MISC6,RSR": R4 counts only while the left grip is let
// go). A uses the focused mode with all three.
// The same picker edits a mode switch that is already there (Y removes it) and
// adds a new one.

export function ModePicker(props: ActionPickerProps & { onSearch?: () => void }) {
  const { inputLabel, command, onSelect, onClose, onAddLayerAction, onSearch } = props
  const { t } = useTranslation()
  const words = usePickerWords(inputLabel, command)
  const { layers, actions, onSetActions, selected: editingLayer } = useContext(LayerUsageContext)
  const existing: LayerAction | null = command.source.kind === 'layerAction' ? command.source.action : null
  const removal = command.outputKind === 'command' ? parseLayerRemoval(command.outputValue) : null
  // Timed activators belong to the binding, not the input-wide Press/Let go
  // annotations. Native removal already respects their timing and scope.
  const bindingOutput = !existing && (Boolean(removal) || !['regular', 'release'].includes(command.triggerKind))
  const base = command.physicalInput.replace(/^!/, '')
  const [verb, setVerb] = useState<LayerVerb>(existing?.verb ?? (bindingOutput ? 'remove' : 'hold'))
  const parsed = existing ? parseActivator(existing.input) : null
  const [onRelease, setOnRelease] = useState(Boolean(parsed?.release))
  // One condition is offered; any further ones a profile already has are kept.
  const [condition, setCondition] = useState<ActivatorCondition | null>(parsed?.conditions[0] ?? null)
  const extraConditions = parsed?.conditions.slice(1) ?? []
  // Works in: every layer, or only the one being edited (Default when none is).
  // A hold has no scope: it would let itself go the moment its layer came on.
  const here = editingLayer?.id ?? 'default'
  const [scoped, setScoped] = useState(Boolean(existing?.scope))
  const scopeFor = (value: LayerVerb) => value !== 'hold' && scoped ? (existing?.scope ?? here) : undefined
  const [capture, setCapture] = useState<{ released: boolean } | null>(null)
  const { family } = useShell()
  const buttonName = (input: string) => inputDisplayName(input, family)
  const tiles = useRef<HTMLDivElement>(null)
  useRefocusOn(tiles, 'modes', ['[data-current="true"]', 'button'])
  const verbLabel = (value: LayerVerb) => t(layerVerbKeys[value], value)
  const canWrite = Boolean(bindingOutput || existing || onAddLayerAction || onSetActions)

  const choose = (layerId: string) => {
    if (bindingOutput) {
      onSelect({ outputKind: 'command', outputValue: layerRemovalValue(layerId) })
      onClose()
      return
    }
    const input = activatorInput(base, onRelease, [...(condition ? [condition] : []), ...extraConditions])
    const scope = scopeFor(verb)
    if (existing) {
      onSelect({ layerAction: { layerId, verb, input, scope } })
    } else if (onSetActions && (verb !== 'hold' || onRelease || condition || !onAddLayerAction)) {
      // The same writer the card's add uses, with the verb and "Happens on"
      // chosen here (a caller's onAddLayerAction may only know Hold on press).
      const mine = actionsOnInput(actions, base).filter(action => !(action.layerId === layerId && action.input === input && action.scope === scope))
      onSetActions(base, [...mine, { input, verb, layerId, ...(scope ? { scope } : {}) }])
    } else if (onAddLayerAction) {
      onAddLayerAction(layerId, verb, onRelease)
    }
    onClose()
  }
  const remove = existing && onSetActions ? () => {
    onSetActions(base, actionsOnInput(actions, base).filter(action => !sameLayerAction(action, existing)))
    onClose()
  } : undefined
  // Editing a switch that is already there: B keeps what was changed on this
  // page (the verb, Happens on, Only while) for its layer -- A on a tile is only
  // needed to pick a different layer.
  const close = () => {
    if (existing && !bindingOutput) {
      const input = activatorInput(base, onRelease, [...(condition ? [condition] : []), ...extraConditions])
      const scope = scopeFor(verb)
      if (verb !== existing.verb || input !== existing.input || scope !== existing.scope) { onSelect({ layerAction: { layerId: existing.layerId, verb, input, scope } }); return }
    }
    onClose()
  }
  const describe = (released: boolean) => t(`keymap.layerDesc${verb === 'hold' ? 'Hold' : verb === 'toggle' ? 'Toggle' : verb === 'apply' ? 'Apply' : 'Remove'}${released ? 'Released' : ''}`, { input: words.input, defaultValue: '' })

  return (
    <PickerPage kind="mode" onClose={close} input={command.physicalInput} eyebrow={words.eyebrow} title={t('pickers.modeTitle', 'Switch layer')}
      where={words.where(t('pickers.modeTitle', 'Switch layer'))}
      hints={[...(remove ? [{ button: 'Y' as const, label: t('pickers.remove', 'Remove') }] : onSearch ? [{ button: 'Y' as const, label: t('pickers.search', 'Search') }] : [])]}
      onPad={button => {
        if (button === 'Y' && remove) { remove(); return true }
        if (button === 'Y' && onSearch) { onSearch(); return true }
        return false
      }}>
      <div className={styles.main} style={{ maxWidth: 900 }}>
        <PickerSection label={t('pickers.modeWhich', 'Which mode')} caption={layers.length ? t('pickers.modeCaption', 'A mode changes a few buttons while it’s on') : undefined}>
          <div ref={tiles} className={styles.grid} style={{ ['--cols' as string]: 3 }}>
            {layers.map(layer => {
              const isCurrent = (existing?.layerId ?? removal?.layerId) === layer.id
              const changes = visibleOverrideKeys(layer.overrides).length
              return (
                <button key={layer.id} type="button" className={`${styles.tile} ${styles.plainTile}`} data-layer={layer.id}
                  style={{ ['--mode-hue' as string]: layerHue(layerSlot(layers, layer.id)) }}
                  data-current={isCurrent ? 'true' : undefined} aria-pressed={isCurrent}
                  aria-disabled={canWrite ? undefined : 'true'} data-reason={canWrite ? undefined : t('pickers.modeCannot', 'A mode switch is added from the binding sheet')}
                  data-caption={`${verbLabel(verb)} ${layer.name} · ${bindingOutput ? words.activation : describe(onRelease) || ''}${condition && !bindingOutput ? ` · only while ${buttonName(condition.input)} ${condition.released ? 'not held' : 'held'}` : ''}`}
                  data-hints={`A:${t('pickers.useNamed', 'Use {{name}}', { name: `${verbLabel(verb)} ${layer.name}` })}${remove ? `;Y:${t('pickers.remove', 'Remove')}` : ''}`}
                  onClick={() => { if (canWrite) choose(layer.id) }}>
                  <span className={styles.modeSwatch} aria-hidden="true" />
                  {layer.name}
                  <span className={styles.tileSub}>{isCurrent ? t('pickers.current', 'current') : t('pickers.modeChanges', { count: changes, defaultValue: '{{count}} changes' })}</span>
                </button>
              )
            })}
            {layers.length === 0 && (
              <div className={styles.empty} style={{ gridColumn: '1 / -1' }}>
                <h3>{t('pickers.modeNoneTitle', 'No layers yet')}</h3>
                <p>{t('pickers.modeNoneBody', 'A layer swaps a few bindings while it’s on: Vehicles, a map, comms. Make one on the Layers tab, then come back to switch to it from {{input}}.', { input: words.input })}</p>
              </div>
            )}
            <button type="button" className={`${styles.tile} ${styles.plainTile} ${styles.ghostTile}`} data-make-mode
              data-hints={`A:${t('pickers.goToModes', 'Go to Layers')}`}
              onClick={() => { onClose(); window.dispatchEvent(new CustomEvent('jsm:open-page', { detail: 'layers' })) }}>
              {t('pickers.makeMode', '+ Make a layer')}
            </button>
          </div>
        </PickerSection>
        {bindingOutput ? <PickerSection label={t('pickers.layerTurnOff', 'Turn off layer')} caption={command.triggerKind === 'hold'
          ? t('pickers.layerOffAfterHold', 'Turns the selected layer off once the Hold time is reached. It stays off after you let go. Change the delay on the Timing page.')
          : t('pickers.layerOffActivation', 'Turns the selected layer off on {{activation}}. It stays off until you turn it on again.', { activation: words.activation })} /> : <>
        <SegmentedRow label={t('pickers.modeWhen', 'When {{input}} is pressed', { input: words.input })} value={verb} onChange={value => setVerb(value as LayerVerb)}
          data={{ 'data-mode-verb': verb }}
          options={layerVerbOrder.map(value => ({ value, label: verbLabel(value), caption: t(`keymap.layerDesc${value === 'hold' ? 'Hold' : value === 'toggle' ? 'Toggle' : value === 'apply' ? 'Apply' : 'Remove'}`, { input: words.input, defaultValue: '' }) || undefined }))} />
        <SegmentedRow label={t('pickers.happensOn', 'Happens on')} value={onRelease ? 'release' : 'press'} onChange={value => setOnRelease(value === 'release')}
          data={{ 'data-mode-on': onRelease ? 'release' : 'press' }}
          options={[
            { value: 'press', label: t('pickers.activationPress', 'Press'), caption: t('pickers.happensOnPress', 'Press: when {{input}} goes down', { input: words.input }) },
            { value: 'release', label: t('pickers.activationRelease', 'Let go'), caption: t('pickers.happensOnRelease', 'Let go: when {{input}} comes back up', { input: words.input }) },
          ]} />
        <SegmentedRow label="Only while" value={condition ? (condition.released ? 'released' : 'held') : 'any'}
          data={{ 'data-mode-only': condition ? (condition.released ? 'released' : 'held') : 'any' }}
          onChange={value => {
            if (value === 'any') { setCondition(null); return }
            const released = value === 'released'
            if (condition) setCondition({ ...condition, released })
            else setCapture({ released })
          }}
          options={[
            { value: 'any', label: 'Any time', caption: `${words.input} works whatever else you’re holding` },
            { value: 'held', label: condition ? `${buttonName(condition.input)} held` : 'Another held', caption: `${words.input} only counts while ${condition ? buttonName(condition.input) : 'a button you choose'} is held` },
            { value: 'released', label: condition ? `${buttonName(condition.input)} not held` : 'Another not held', caption: `${words.input} only counts while ${condition ? buttonName(condition.input) : 'a button you choose'} is let go — e.g. a grip, so the same button still does its usual job while you hold it` },
          ]} />
        {condition && <OpenRow label="Other button" value={buttonName(condition.input)} hint="Choose which button has to be held or let go"
          data={{ 'data-mode-only-input': condition.input }} onOpen={() => setCapture({ released: condition.released })} />}
        {verb !== 'hold' && (() => {
          const scopeName = (scope: string) => scope === 'default' ? 'Default' : layers.find(layer => layer.id === scope)?.name ?? 'this layer'
          const only = existing?.scope ?? here
          return <SegmentedRow label="Works in" value={scoped ? 'here' : 'every'} onChange={value => setScoped(value === 'here')}
            data={{ 'data-mode-scope': scoped ? only : 'every' }}
            options={[
              { value: 'every', label: 'Every layer', caption: `${words.input} does this whichever layers are on` },
              { value: 'here', label: `Only ${only === 'default' ? 'on' : 'in'} ${scopeName(only)}`, caption: only === 'default'
                ? `${words.input} does this only while no layer is on; give each layer its own`
                : `${words.input} does this only while ${scopeName(only)} is on; Default and other layers can use ${words.input} for something else` },
            ]} />
        })()}
        </>}
      </div>
      <ButtonCapture open={capture !== null} trail={['Switch layer', 'Only while']} title={capture?.released ? 'Which button is let go?' : 'Which button is held?'}
        purpose={`${words.input} only counts while it is ${capture?.released ? 'let go' : 'held'}`}
        unavailable={input => (input === base ? 'This is the button the switch is on' : undefined)}
        onPick={input => { setCondition({ input, released: capture?.released ?? false }); setCapture(null) }}
        onClose={() => setCapture(null)} />
    </PickerPage>
  )
}
