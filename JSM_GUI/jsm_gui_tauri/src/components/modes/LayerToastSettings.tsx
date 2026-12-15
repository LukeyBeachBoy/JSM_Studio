import { useEffect, useState } from 'react'
import { SegmentedRow, SwitchRow } from '../ui/console'
import { desktopBridge, type LayerToastSettings as Settings } from '../../platform/desktopBridge'
import { showToast } from '../../utils/toast'
import styles from './Modes.module.css'

// Layers page, under the cards: the toast that says a layer came on or went off
// (services/layer_toast.rs). App-wide, not per configuration, saved as changed.
// "Icon" is the subtle one: the layer's icon alone, in its colour (icons are
// set per layer under More ▸ Icon).
export function LayerToastSettings() {
  const [settings, setSettings] = useState<Settings | null>(null)
  useEffect(() => {
    let alive = true
    void desktopBridge.getLayerToastSettings().then(value => { if (alive) setSettings(value) }).catch(() => {})
    return () => { alive = false }
  }, [])
  if (!settings) return null
  const save = (next: Settings) => {
    const before = settings
    setSettings(next)
    void desktopBridge.saveLayerToastSettings(next).then(setSettings).catch(error => { setSettings(before); showToast(String(error), 'error') })
  }
  return (
    <section className={styles.toastSettings} aria-label="Layer toast" data-layer-toast-settings="">
      <p className={styles.toastTitle}>When a layer turns on or off</p>
      <SegmentedRow global label="Show a toast" hint="For every configuration. Give a layer an icon under its More ▸ Icon."
        value={settings.style} onChange={style => save({ ...settings, style: style as Settings['style'] })}
        options={[
          { value: 'off', label: 'Off', caption: 'No toast when a layer changes' },
          { value: 'icon', label: 'Icon only', caption: 'Just the layer’s icon, in its colour: the subtle one' },
          { value: 'full', label: 'Icon and name', caption: 'The icon, the layer’s name, and whether it came on or went off' },
        ]} data={{ 'data-layer-toast-style': settings.style }} />
      {settings.style !== 'off' && (
        <SwitchRow global label="Also for held layers" hint="A layer you only hold (a grip, say) would show one on every press."
          on={settings.held} onChange={held => save({ ...settings, held })} data={{ 'data-layer-toast-held': '' }} />
      )}
    </section>
  )
}
