import { layerHue, layerSlot } from '../utils/layers'
import { createContext, useContext, useMemo, type CSSProperties, type ReactNode } from 'react'
import { Dialog } from './ui/Dialog'
import { createBindingProvenance, type BindingSource } from '../utils/bindingProvenance'
import { LayerUsageContext } from './LayerBar'
import './BindingProvenance.css'

const BindingProvenanceContext = createContext<ReturnType<typeof createBindingProvenance> | null>(null)
export function BindingProvenanceProvider({ children, ownText, baseText, baseOrigins, gameName }: {
  children: ReactNode; ownText: string; baseText: string; baseOrigins?: Record<string, string>; gameName?: string
}) {
  const { selected, layers } = useContext(LayerUsageContext)
  const value = useMemo(() => createBindingProvenance({ ownText, baseText, baseOrigins, gameName, selected, layers }), [ownText, baseText, baseOrigins, gameName, selected, layers])
  return <BindingProvenanceContext.Provider value={value}>{children}</BindingProvenanceContext.Provider>
}
export const useBindingProvenance = () => useContext(BindingProvenanceContext)
export const bindingSourceStyle = (source: BindingSource): CSSProperties => ({
  '--binding-source-color': source.color,
  '--input-color': source.color,
  '--input-dash': source.kind === 'base' ? '5 3' : source.kind === 'mixed' ? '2 3' : 'none',
}) as CSSProperties

export function BindingSourceMark({ source, className = '' }: { source: BindingSource; className?: string }) {
  if (source.kind === 'unset') return null
  return <span className={`binding-source-mark ${className}`} data-binding-source={source.kind} style={bindingSourceStyle(source)} title={source.label}>
    {source.sources?.map(part => <span key={part.label} className="binding-source-part" data-binding-source={part.kind} style={bindingSourceStyle(part)} aria-hidden="true" />)}
    <span className="binding-source-spoken">{source.label}</span>
  </span>
}

export function BindingSourceLegend({ onClose }: { onClose: () => void }) {
  const provenance = useBindingProvenance()
  const { selected, layers } = useContext(LayerUsageContext)
  if (!provenance) return null
  const sources: BindingSource[] = [
    ...(provenance.hasBase ? [{ kind: 'base' as const, label: `Inherited from ${provenance.baseNames.join(', ') || 'base config'}`, color: 'var(--binding-base)' }] : []),
    { kind: 'game', label: provenance.gameName ? `Game config · ${provenance.gameName}` : 'Game config', color: 'var(--binding-game)' },
    ...(selected ? [{ kind: 'layer' as const, label: `Layer · ${selected.name}`, color: layerHue(layerSlot(layers, selected.id)) }] : []),
    ...(provenance.mixed ? [provenance.mixed] : []),
  ]
  return <Dialog title="Binding sources" width={480} onClose={onClose} hints={[{ button: 'B', label: 'Back' }]}
    actions={<button type="button" className="button" onClick={onClose}>Done</button>}>
    <div className="binding-source-legend" role="list" aria-label="Binding sources">
      {sources.map(source => <span role="listitem" key={source.kind}>
        <span aria-hidden="true"><BindingSourceMark source={source} /></span>
        <span>{source.kind === 'mixed' ? `Mixed · ${source.label}` : source.label}</span>
      </span>)}
    </div>
  </Dialog>
}
