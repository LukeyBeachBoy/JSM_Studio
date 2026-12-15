import { opticalStroke } from './Icon'
import { LAYER_ICONS, isLayerIcon } from './layerIcons'

/** A layer's own icon (layerIcons.ts), drawn like every other icon: the 24 grid
 *  at the app's optical stroke. Nothing for an unknown or empty name. */
export function LayerIcon({ name, size = 20, className, title }: { name?: string; size?: number; className?: string; title?: string }) {
  if (!isLayerIcon(name)) return null
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={opticalStroke(size)}
      strokeLinecap="round" strokeLinejoin="round" className={className} role={title ? 'img' : undefined} aria-label={title}
      aria-hidden={title ? undefined : true} focusable="false" data-layer-icon={name}
      // Generated from Lucide at build time (scripts/build-layer-icons.mjs); no runtime input.
      dangerouslySetInnerHTML={{ __html: LAYER_ICONS[name].markup }} />
  )
}
