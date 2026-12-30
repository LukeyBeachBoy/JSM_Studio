import { useEffect, useRef } from 'react'
import { SectionActions } from './SectionActions'
import styles from './ConfigEditor.module.css'

type ConfigEditorProps = {
  value: string
  label: string
  disabled?: boolean
  hasPendingChanges: boolean
  statusMessage?: string | null
  onChange: (value: string) => void
  onApply: () => void
  onCancel: () => void
  readOnly?: boolean
  /** Select the record, or its value when linked from Review. */
  focusLine?: { line: number; nonce: number; valueKey?: string } | null
}

export function ConfigEditor({
  value,
  label,
  disabled = false,
  hasPendingChanges,
  statusMessage,
  onChange,
  onApply,
  onCancel,
  focusLine, readOnly,
}: ConfigEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  useEffect(() => {
    const frame = requestAnimationFrame(() => textareaRef.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [])
  useEffect(() => {
    const textarea = textareaRef.current
    if (!focusLine || !textarea) return
    const lines = textarea.value.split('\n')
    const index = Math.min(Math.max(0, focusLine.line - 1), Math.max(0, lines.length - 1))
    const start = lines.slice(0, index).reduce((total, text) => total + text.length + 1, 0)
    textarea.focus()
    const line = lines[index] ?? ''
    let selectionStart = 0, selectionEnd = line.length
    if (focusLine.valueKey) {
      const quotedKey = JSON.stringify(focusLine.valueKey)
      const property = line.indexOf(quotedKey)
      const entry = property >= 0 ? line.slice(property + quotedKey.length).match(/^\s*:\s*("(?:\\.|[^"\\])*"|true|false)/) : null
      if (entry) {
        selectionEnd = property + quotedKey.length + entry[0].length
        selectionStart = selectionEnd - entry[1].length
      } else {
        const assignment = line.match(/^.*?=\s*/)
        if (assignment) selectionStart = assignment[0].length
      }
    }
    textarea.setSelectionRange(start + selectionStart, start + selectionEnd)
    const lineHeight = parseFloat(getComputedStyle(textarea).lineHeight) || 20
    textarea.scrollTop = Math.max(0, index * lineHeight - textarea.clientHeight / 3)
  }, [focusLine])
  return (
    <section className={`${styles.configPanel} config-panel`}>
      <label>
        {label}
        <textarea ref={textareaRef} spellCheck={false} value={value} onChange={(e) => onChange(e.target.value)} rows={12} readOnly={readOnly} disabled={disabled} />
      </label>
      {!readOnly && <SectionActions
        standalone
        className={`${styles.configActions} config-actions`}
        hasPendingChanges={hasPendingChanges}
        statusMessage={statusMessage}
        onApply={onApply}
        onCancel={onCancel}
        applyDisabled={disabled}
      />}
    </section>
  )
}
