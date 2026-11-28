import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Dialog } from '../ui/Dialog'
import { Sheet } from '../ui/Sheet'
import { Icon, type IconName } from '../icons/Icon'
import type { BuiltinBase } from '../../utils/presetBases'
import styles from './Library.module.css'

// The Library's side sheets (console v2: LibraryActions): Y "More" on a
// configuration or base, its delete confirmation, and the base picker.

export type MoreItem = {
  key: string
  icon: IconName
  label: string
  /** The right-hand note: "A copy, opened to edit", "FPS base". */
  note?: string
  danger?: boolean
  unavailable?: string
  run: () => void
}

type MoreSheetProps = {
  open: boolean
  onClose: () => void
  eyebrow: string
  title: string
  file?: string
  items: MoreItem[]
  /** Delete, when the item allows it: the confirmation's sentence. */
  remove?: { question: string; label: string; body: ReactNode; run: () => void }
  /** Opens straight on the confirmation. */
  confirming?: boolean
  onWhere?: (where: string | null) => void
}

export function MoreSheet({ open, onClose, eyebrow, title, file, items, remove, confirming: startConfirming = false, onWhere }: MoreSheetProps) {
  const [confirming, setConfirming] = useState(startConfirming)
  const descriptionId = useId()
  const keepRef = useRef<HTMLButtonElement>(null)
  const deleteRef = useRef<HTMLButtonElement>(null)
  const wasConfirming = useRef(false)
  // Cancelling from More returns focus to the action that opened the dialog.
  useEffect(() => {
    if (wasConfirming.current && !confirming) window.requestAnimationFrame(() => deleteRef.current?.focus())
    wasConfirming.current = confirming
  }, [confirming])
  useEffect(() => { if (open) setConfirming(startConfirming) }, [open, startConfirming])
  useEffect(() => {
    if (!confirming) return
    onWhere?.('Delete')
    const frame = window.requestAnimationFrame(() => keepRef.current?.focus())
    return () => { window.cancelAnimationFrame(frame); onWhere?.(null) }
  }, [confirming, onWhere])
  const close = () => { if (confirming && !startConfirming) { setConfirming(false); return } onClose() }
  if (open && confirming && remove) return (
    <Dialog title={remove.question} role="alertdialog" descriptionId={descriptionId} onClose={close} width={464} className={styles.confirm}
      actions={<>
        <button ref={keepRef} type="button" className="button button--secondary" data-autofocus="" data-hints="A:Cancel;B:Cancel" onClick={close}>Cancel</button>
        <button type="button" className="button button--danger" data-hints={`A:${remove.label};B:Cancel`} onClick={remove.run}>{remove.label}</button>
      </>}>
      <p id={descriptionId}>{remove.body}</p>
    </Dialog>
  )
  return (
    <Sheet open={open} onClose={close} eyebrow={eyebrow} title={title} description={file ? <span className={styles.mono}>{file}</span> : undefined} width={520}
      hints={[{ button: 'A', label: 'Choose' }, { button: 'B', label: 'Back' }]}>
      {items.map(item => (
        <button key={item.key} type="button" className={styles.menuRow} data-danger={item.danger || undefined}
          aria-disabled={item.unavailable ? 'true' : undefined} data-reason={item.unavailable}
          data-hints={item.unavailable ? 'B:Back' : `A:${item.label};B:Back`}
          data-caption={item.unavailable ? `${item.label} · ${item.unavailable}` : item.note ? `${item.label} · ${item.note}` : undefined}
          onClick={() => { if (!item.unavailable) item.run() }}>
          <Icon name={item.icon} size={20} />
          <span>{item.label}</span>
          <span>{item.unavailable ?? item.note ?? ''}</span>
        </button>
      ))}
      {remove && <>
        <div className={styles.menuRule} />
        <button ref={deleteRef} type="button" className={styles.menuRow} data-danger="true" data-hints={`A:${remove.label}…;B:Back`} onClick={() => setConfirming(true)}>
          <Icon name="remove" size={20} /><span>{remove.label}…</span><span />
        </button>
      </>}
    </Sheet>
  )
}

type BasePickerProps = {
  open: boolean
  onClose: () => void
  name: string
  /** The base it's built on now (a runtime-relative path), or null. */
  current: string | null
  builtin: BuiltinBase[]
  /** The library's own bases, by name. */
  userBases: string[]
  /** Bases that would make a loop with this configuration. */
  loops?: (path: string) => boolean
  onPick: (path: string | null) => void
}

export function BasePickerSheet({ open, onClose, name, current, builtin, userBases, loops, onPick }: BasePickerProps) {
  const [expandedPresets, setExpandedPresets] = useState<string[]>([])
  useEffect(() => { if (open) setExpandedPresets(builtin.filter(base => base.relativePath.toLowerCase() === current?.toLowerCase()).map(base => base.preset)) }, [open, current, builtin])
  const row = (path: string | null, label: string, note?: string) => {
    const checked = (current ?? '').toLowerCase() === (path ?? '').toLowerCase()
    const loop = path && loops?.(path)
    return (
      <button key={path ?? 'none'} type="button" role="menuitemradio" aria-checked={checked} className={styles.pickRow}
        aria-disabled={loop ? 'true' : undefined} data-reason={loop ? `${label} builds on ${name}, so this would make a loop` : undefined}
        data-autofocus={checked ? '' : undefined} data-hints={loop ? 'B:Back' : 'A:Build on this;B:Back'}
        onClick={() => { if (!loop) onPick(path) }}>
        <span>{label}</span><span>{loop ? 'Would make a loop' : checked ? 'Now' : note ?? ''}</span>
      </button>
    )
  }
  const presets = new Map<string, BuiltinBase[]>()
  for (const base of builtin) presets.set(base.preset, [...(presets.get(base.preset) ?? []), base])
  // Match the Bases tab's play styles while preserving every controller variant.
  return (
    <Sheet open={open} onClose={onClose} eyebrow={`Library · ${name}`} title="Change base"
      description="What it's built on. Anything it leaves alone comes from the base; what it sets wins."
      hints={[{ button: 'A', label: 'Build on this' }, { button: 'B', label: 'Back' }]} width={560}>
      {row(null, 'Nothing', 'Every setting is its own')}
      {userBases.length > 0 && <p className={styles.eyebrow} style={{ marginTop: 12 }}>Your bases</p>}
      {userBases.map(base => row(`profiles-library/${base}.txt`, base))}
      <p className={styles.eyebrow} style={{ marginTop: 12 }}>Built in · {presets.size} play styles</p>
      {[...presets.entries()].map(([preset, variants]) => variants.length === 1
        ? row(variants[0].relativePath, variants[0].title, variants[0].blurb)
        : <details key={preset} className={styles.baseVariants} open={expandedPresets.includes(preset)} onToggle={event => { const expanded = event.currentTarget.open; setExpandedPresets(previous => expanded ? previous.includes(preset) ? previous : [...previous, preset] : previous.filter(value => value !== preset)) }}>
            <summary data-hints="A:Show controller variants;B:Back">{variants[0].title}<span>{variants.length} controller variants</span></summary>
            {variants.map(base => row(base.relativePath, base.fileName.replace(/\.txt$/, ''), base.blurb))}
          </details>)}
    </Sheet>
  )
}
