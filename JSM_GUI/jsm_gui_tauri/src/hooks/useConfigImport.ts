import { useRef } from 'react'
import { desktopBridge } from '../platform/desktopBridge'
import { showToast } from '../utils/toast'

export function useConfigImport(onImport: (name: string, text: string) => void) {
  const input = useRef<HTMLInputElement>(null)
  const pending = useRef(false)
  const choose = async () => {
    if (pending.current) return
    pending.current = true
    try {
      const result = await desktopBridge.pickConfigImport(() => input.current?.click())
      if (result && input.current?.isConnected) onImport(...result)
    } catch (error) {
      showToast(String(error), 'error')
    } finally { pending.current = false }
  }
  const readFile = async () => {
    const field = input.current
    const file = field?.files?.[0]
    if (!field || !file) return
    field.value = ''
    try { onImport(file.name, await file.text()) }
    catch { showToast('Could not read the selected configuration.', 'error') }
  }
  return { choose, inputProps: { ref: input, type: 'file', hidden: true, accept: '.txt,.cfg,.ini,*/*', onChange: readFile } }
}
