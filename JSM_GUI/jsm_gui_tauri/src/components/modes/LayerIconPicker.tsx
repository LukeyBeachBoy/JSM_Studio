import { useEffect, useRef } from 'react'
import { SubPage, ModeCards } from '../ui/console'
import { LayerIcon } from '../icons/LayerIcon'
import { LAYER_ICONS, isLayerIcon, type LayerIconName } from '../icons/layerIcons'

// A layer's icon (Layers ▸ a layer ▸ More ▸ Icon): shown on its card and in the
// toast when it turns on or off (Settings on the Layers page). One grid of
// picture cards; A uses one and goes back. "None" shows the layer's initial.
type Props = { layerName: string; value?: string; onChange: (icon: LayerIconName | undefined) => void; onClose: () => void }

export function LayerIconPicker({ layerName, value, onChange, onClose }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const current = isLayerIcon(value) ? value : ''
  // Opens on the icon in use, so A on arrival keeps it.
  useEffect(() => {
    const frame = requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-value="${CSS.escape(current || 'none')}"]`)?.focus())
    return () => cancelAnimationFrame(frame)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const options = [
    { value: 'none', label: 'None', art: <span aria-hidden="true" style={{ fontSize: 28, fontWeight: 700 }}>{layerName.slice(0, 1).toUpperCase()}</span> },
    ...(Object.keys(LAYER_ICONS) as LayerIconName[]).map(name => ({ value: name, label: LAYER_ICONS[name].label, art: <span style={{ display: 'grid', width: 40, height: 40 }}><LayerIcon name={name} size={40} /></span> })),
  ]
  return (
    <SubPage open onClose={onClose} trail={['Layers', layerName]} title="Icon" backLabel={`Back to ${layerName}`}>
      <div ref={root} style={{ maxWidth: 1000 }}>
        <ModeCards label={`${layerName}’s icon`} note="On its card, and in the toast when it turns on or off."
          options={options} value={current || 'none'} variant="icon" useLabel={card => `Use ${card.label}`}
          onChange={next => { onChange(next === 'none' ? undefined : (next as LayerIconName)); onClose() }} />
      </div>
    </SubPage>
  )
}
