import { useRef, useState } from 'react'
import { Sheet } from '../ui/Sheet'
import { ValueRow } from '../ui/console'
import { artworkPosition, nativeArtwork, pickArtwork, saveArtwork, useCustomArtwork, type Artwork, type ArtworkTarget } from './customArtwork'
import styles from './Library.module.css'

export function ArtworkSheet({ target, onClose }: { target: ArtworkTarget; onClose: () => void }) {
  const saved = useCustomArtwork(target.key)
  const [draft, setDraft] = useState<Artwork | null>(null)
  const current = draft ?? saved
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const choose = async (input?: File) => {
    setError('')
    setBusy(true)
    try {
      const next = await pickArtwork(input)
      if (next) setDraft(next)
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) }
    finally { setBusy(false) }
  }
  const commit = async (next: Artwork | null) => {
    setError('')
    setBusy(true)
    try {
      await saveArtwork(target.key, next)
      onClose()
    } catch {
      setError('Could not save artwork. Check available disk space and try again.')
      setBusy(false)
    }
  }
  return <Sheet open onClose={() => { if (!busy) onClose() }} eyebrow={target.name} title="Game artwork"
    description="JPEG, PNG or WebP up to 12 MB. A copy stays on this PC." width={580}
    hints={[{ button: 'A', label: 'Choose' }, { button: 'B', label: 'Cancel' }]}>
    <input ref={file} type="file" hidden aria-label="Game image" accept="image/jpeg,image/png,image/webp"
      onChange={event => {
        const input = event.target.files?.[0]
        if (input) void choose(input)
        event.target.value = ''
      }} />
    <div className={styles.artControls} aria-busy={busy}>
      <button type="button" className="button button--secondary" data-autofocus="" aria-disabled={busy} data-hints="A:Choose image;B:Cancel"
        onClick={() => { if (!busy) { if (nativeArtwork()) void choose(); else file.current?.click() } }}>
        {current ? 'Replace image…' : 'Choose image…'}
      </button>
      {current && <button type="button" disabled={busy || !draft} className="button button--primary" data-hints="A:Use artwork;B:Cancel"
        onClick={() => void commit(current)}>Use artwork</button>}
      {saved && <button type="button" className="button button--ghost" disabled={busy} data-hints="A:Restore default;B:Cancel"
        onClick={() => void commit(null)}>Restore default</button>}
    </div>
    {error && <p role="alert" className={styles.artError}>{error}</p>}
    {current && <>
      <div className={styles.artPreview}>
        {['Home', 'Library'].map(label => <figure key={label}>
          <img alt="" src={current.image} style={{ objectPosition: artworkPosition(current) }} />
          <figcaption>{label}</figcaption>
        </figure>)}
      </div>
      <ValueRow global label="Horizontal position" value={current.x} min={0} max={100} step={5} fineStep={1}
        format={x => `${x}%`} onChange={x => setDraft({ ...current, x: Math.round(x) })} />
      <ValueRow global label="Vertical position" value={current.y} min={0} max={100} step={5} fineStep={1}
        format={y => `${y}%`} onChange={y => setDraft({ ...current, y: Math.round(y) })} />
    </>}
  </Sheet>
}
