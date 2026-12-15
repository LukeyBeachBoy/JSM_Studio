import { useEffect, useState, type CSSProperties } from 'react'
import { createRoot } from 'react-dom/client'
import { listen } from '@tauri-apps/api/event'
import { invoke } from '@tauri-apps/api/core'
import { restoreAppearance } from '../appearanceStorage'
import { initTheme } from '../hooks/useTheme'
import { initAccent } from '../hooks/useAccent'
import { LayerIcon } from '../components/icons/LayerIcon'
import { isLayerIcon } from '../components/icons/layerIcons'
import '../styles/design-tokens.css'
import '../styles/accents.css'
import './toast.css'

// The layer-switch toast (services/layer_toast.rs): which layer came on or went
// off, in its colour. "icon" is the icon alone -- the subtle one; a layer with
// no icon shows its initial there instead.
type LayerToast = { revision: number; name: string; icon: string; hue: number; on: boolean; style: 'icon' | 'full' }

function Toast() {
  const [current, setCurrent] = useState<LayerToast | null>(null)
  useEffect(() => {
    let alive = true
    let unlisten: (() => void) | undefined
    const update = (value: LayerToast | null) => {
      if (alive && value) setCurrent(previous => previous && previous.revision >= value.revision ? previous : value)
    }
    if (!('__TAURI_INTERNALS__' in window)) {
      // Browser preview: layertoast.html?demo&name=Driving&icon=car&style=icon&off
      const params = new URLSearchParams(location.search)
      if (params.has('demo')) update({ revision: 1, name: params.get('name') || 'Driving', icon: params.get('icon') ?? 'car', hue: Number(params.get('hue') || 2), on: !params.has('off'), style: params.get('style') === 'icon' ? 'icon' : 'full' })
      return () => { alive = false }
    }
    void listen<LayerToast>('layer-toast', event => update(event.payload)).then(stop => {
      if (!alive) { stop(); return }
      unlisten = stop
      return invoke<LayerToast | null>('layer_toast_ready').then(update)
    }).catch(console.error)
    return () => { alive = false; unlisten?.() }
  }, [])
  if (!current) return null
  const slot = Math.min(6, Math.max(1, current.hue))
  const mark = (size: number) => isLayerIcon(current.icon)
    ? <LayerIcon name={current.icon} size={size} />
    : <span className="layer-initial">{current.name.slice(0, 1).toUpperCase()}</span>
  const state = current.on ? 'on' : 'off'
  return (
    <aside key={current.revision} className="layer-toast" data-style={current.style} data-state={state} style={{ '--hue': `var(--layer-${slot})`, '--hue-soft': `var(--layer-${slot}-soft)` } as CSSProperties}
      role="status" aria-live="polite" aria-atomic="true" aria-label={`${current.name} ${state}`}>
      <span className="layer-mark" aria-hidden="true">{mark(current.style === 'icon' ? 40 : 28)}</span>
      {current.style === 'full' && <span className="layer-copy">
        <span className="layer-caption">{current.on ? 'Layer on' : 'Layer off'}</span>
        <strong title={current.name}>{current.name}</strong>
      </span>}
    </aside>
  )
}
void restoreAppearance().then(() => { initTheme(); initAccent(); createRoot(document.getElementById('root')!).render(<Toast />) })
