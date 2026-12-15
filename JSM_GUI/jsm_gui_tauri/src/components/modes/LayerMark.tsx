import { LayerIcon } from '../icons/LayerIcon'
import { isLayerIcon } from '../icons/layerIcons'
import type { ConfigLayer } from '../../utils/layers'
import styles from './Modes.module.css'

/** A layer's mark on its card and menu: its icon in its colour, or the plain
 *  colour square when it has none. */
export function LayerMark({ layer, hue, size = 20 }: { layer: Pick<ConfigLayer, 'icon'>; hue: string; size?: number }) {
  return isLayerIcon(layer.icon)
    ? <span className={styles.iconMark} style={{ color: hue }} aria-hidden="true"><LayerIcon name={layer.icon} size={size} /></span>
    : <span className={styles.swatch} style={{ background: hue }} aria-hidden="true" />
}
