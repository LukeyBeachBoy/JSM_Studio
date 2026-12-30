import { requestValueEntry } from '../nav/textEntry'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { desktopBridge, type NamedProfile } from '../platform/desktopBridge'
import { ensureHeaderLines, isImportSetupLine, sanitizeImportedConfig } from '../utils/config'
import { parseConfigText, serializeConfig } from '../utils/configSerializer'
import { showToast } from '../utils/toast'
import { OperationCancelled, runLongOperation, throwIfCancelled } from '../components/LongOperation'
import type { NewConfigurationDraft } from '../components/ConfigurationDialog'
import { loadConfigBindingValue } from '../utils/loadConfigBinding'
import type { SteamConversion } from '../utils/steamLayout'
import { associateNewConfiguration, libraryChanged } from './useLibraryGraph'
import { readGameMeta, setGameMeta } from '../utils/libraryGraph'
import { MenuResizeDraft } from '../utils/menuResizeDraft'

type Options = {
  textOverride?: string; profileNameOverride?: string; profilePathOverride?: string; normalize?: boolean
  /** No toast on success: the caller says what happened in its own words (a
   *  test starting, save-and-apply as one action), or nothing was saved. */
  quiet?: boolean
  applyFollows?: boolean
}
type Params = {
  configText: string
  resetConfigHistory: (text: string) => void
  setConfigText: (text: string) => void
  setAppliedConfig: (text: string) => void
  setStatusMessage: (text: string | null) => void
  resetPendingSensitivityChanges: () => void
  finalizeDraft?: () => string
}

// The editor baseline is the saved file. Only Apply changes the runtime.
export function useProfileLibrary({ resetConfigHistory, configText, setConfigText, setAppliedConfig, setStatusMessage, resetPendingSensitivityChanges, finalizeDraft }: Params) {
  const { t } = useTranslation()
  const [libraryProfiles, setLibraryProfiles] = useState<string[]>([])
  const [isLibraryLoading, setIsLibraryLoading] = useState(false)
  const [editedLibraryNames, setEditedLibraryNames] = useState<Record<string, string>>({})
  const [currentLibraryProfile, setCurrentLibraryProfile] = useState<string | null>(null)
  const [activeProfilePath, setActiveProfilePath] = useState('')
  const [applied, setApplied] = useState<{ name: string | null; text: string | null; revision: number }>({ name: null, text: null, revision: 0 })
  const drafts = useRef(new Map<string, string>())
  const menuDrafts = useRef(new Map<string, MenuResizeDraft>())
  const menuResizeDraft = (name: string) => {
    let draft = menuDrafts.current.get(name)
    if (!draft) { draft = new MenuResizeDraft(); menuDrafts.current.set(name, draft) }
    return draft
  }
  const savedContents = useRef(new Map<string, string>())
  const selection = useRef(0)
  const appliedRevision = useRef(0)
  const recordApplied = useCallback((name: string | null, text: string) => {
    setApplied({ name, text, revision: ++appliedRevision.current })
  }, [])
  const editor = useRef({ configText, currentLibraryProfile, finalizeDraft })
  editor.current = { configText, currentLibraryProfile, finalizeDraft }

  const report = (message: string, error = false) => {
    setStatusMessage(message)
    showToast(message, error ? 'error' : undefined, 'editor-write')
  }
  // Shared by the on-demand refresh and the watcher push, so a pushed list lands
  // exactly like a fetched one -- in particular it keeps a rename the user is
  // halfway through typing instead of snapping the field back to the name on disk.
  const applyLibraryProfileList = useCallback((names: string[]) => {
    setLibraryProfiles(names)
    setEditedLibraryNames(prev => Object.fromEntries(names.map(name => [name, prev[name] ?? name])))
    return names
  }, [])
  const refreshLibraryProfiles = useCallback(async () => {
    setIsLibraryLoading(true)
    try {
      return applyLibraryProfileList(await desktopBridge.listLibraryProfiles())
    } finally { setIsLibraryLoading(false) }
  }, [applyLibraryProfileList])
  // Profiles that appear without the app's help: a .txt copied into the folder
  // by hand, one deleted outside the app, or a sync client.
  useEffect(() => desktopBridge.onLibraryProfilesChanged(applyLibraryProfileList), [applyLibraryProfileList])
  const selectProfile = useCallback((profile: NamedProfile, discardPrevious = false) => {
    const previous = editor.current
    if (previous.currentLibraryProfile) {
      const draft = previous.finalizeDraft?.() ?? previous.configText
      if (discardPrevious) {
        drafts.current.delete(previous.currentLibraryProfile)
        menuDrafts.current.delete(previous.currentLibraryProfile)
      }
      else if (previous.finalizeDraft && draft !== savedContents.current.get(previous.currentLibraryProfile)) drafts.current.set(previous.currentLibraryProfile, draft)
      else drafts.current.delete(previous.currentLibraryProfile)
    }
    resetPendingSensitivityChanges()
    setCurrentLibraryProfile(profile.name)
    setActiveProfilePath(profile.path)
    // Only unsaved edits are drafts. Caching an unchanged editor here masks a
    // newer file on the next open (for example a restored controller layout).
    if (!drafts.current.has(profile.name)) menuDrafts.current.delete(profile.name)
    const previousSource = savedContents.current.get(profile.name)
    const conflict = drafts.current.has(profile.name) && previousSource !== undefined && previousSource !== profile.content
    // Keep the draft's real baseline until the user saves a copy or discards it.
    if (!conflict) savedContents.current.set(profile.name, profile.content)
    else showToast(`${profile.name} changed outside JSM. Use Save as copy to keep your draft.`, 'warn', 'editor-write')
    // A parked draft belongs to the inactive profile only. Once restored,
    // the editor is authoritative, including after a later save or discard.
    const restored = drafts.current.get(profile.name)
    drafts.current.delete(profile.name)
    resetConfigHistory(restored ?? profile.content)
    setAppliedConfig(conflict ? previousSource : profile.content)
  }, [resetPendingSensitivityChanges, setAppliedConfig, resetConfigHistory])
  // A slot can load a file repaired outside the editor. Refresh an unchanged
  // editor from its saved source, never from the runtime snapshot. Do not
  // replace another selection or edits made before/during the disk read.
  useEffect(() => {
    let revision = 0
    let disposed = false
    const refreshCleanEditor = async () => {
      const request = ++revision
      const selected = selection.current
      const { currentLibraryProfile: name, configText: before } = editor.current
      if (!name || before !== savedContents.current.get(name)) return
      try {
        const profile = await desktopBridge.loadLibraryProfile(name)
        if (disposed || request !== revision || selected !== selection.current
          || editor.current.currentLibraryProfile !== name || editor.current.configText !== before
          || savedContents.current.get(name) !== before || !profile || profile.name !== name) return
        if (profile.content !== before) selectProfile({ ...profile, path: `profiles-library/${name}.txt` })
      } catch { /* Retain the open document when a file is temporarily unavailable. */ }
    }
    const focus = () => { void refreshCleanEditor() }
    window.addEventListener('focus', focus)
    const unsubscribe = desktopBridge.onAppliedProfileChanged(profile => {
      recordApplied(profile.name, profile.content)
      if (editor.current.currentLibraryProfile === profile.name) void refreshCleanEditor()
    })
    return () => { disposed = true; window.removeEventListener('focus', focus); unsubscribe() }
  }, [selectProfile, recordApplied])
  // The library and the active profile have both answered once: Home can
  // tell a first run (nothing to edit) from a library still loading.
  const [libraryReady, setLibraryReady] = useState(false)
  useEffect(() => {
    let disposed = false
    const request = selection.current
    const revision = appliedRevision.current
    const listed = refreshLibraryProfiles().catch(() => [])
    const active = desktopBridge.getActiveProfile().then(profile => {
      if (disposed || !profile || revision !== appliedRevision.current) return
      // The active profile is what the mapper was started with, so the state
      // button can say "✓ Applied" from launch rather than "Apply Wardogs".
      setApplied({ name: profile.name, text: profile.content, revision })
      if (selection.current === request) selectProfile(profile)
    }).catch(() => {})
    void Promise.all([listed, active]).then(() => { if (!disposed) setLibraryReady(true) })
    return () => { disposed = true }
  }, [refreshLibraryProfiles, selectProfile])

  const followAppliedProfile = useCallback(async (name: string, canFollow: () => boolean) => {
    if (editor.current.currentLibraryProfile === name || !canFollow()) return
    const request = ++selection.current
    const profile = await desktopBridge.loadLibraryProfile(name).catch(() => null)
    if (profile && request === selection.current && canFollow()) {
      selectProfile({ ...profile, path: `profiles-library/${profile.name}.txt` })
    }
  }, [selectProfile])

  const handleLoadProfileFromLibrary = async (name: string, discardPrevious = false) => {
    const request = ++selection.current
    const profile = await desktopBridge.loadLibraryProfile(name)
    if (!profile) { report(t('messages.loadProfileFailed'), true); return null }
    if (request !== selection.current) return null
    selectProfile({ ...profile, path: `profiles-library/${profile.name}.txt` }, discardPrevious)
    return profile.content
  }
  const finishSave = (name: string | null, text: string, source: string) => {
    if (name) savedContents.current.set(name, text)
    if (name && drafts.current.get(name) === source) drafts.current.delete(name)
    // A slow disk write must not replace a different profile selected meanwhile,
    // or erase additional edits made while the save was in flight.
    if (editor.current.currentLibraryProfile !== name) return
    if (editor.current.configText === source) setConfigText(text)
    setAppliedConfig(text)
  }
  const saveConfig = async (options?: Options) => {
    const text = serializeConfig(parseConfigText(ensureHeaderLines(options?.textOverride ?? configText)))
    const name = options?.profileNameOverride ?? currentLibraryProfile
    if (!name) { report(t('messages.saveProfileNoTarget'), true); return false }
    const expected = savedContents.current.get(name)
    if (expected !== undefined) {
      const current = await desktopBridge.loadLibraryProfile(name).catch(() => null)
      if (!current || (current.content !== expected && current.content !== text)) {
        const problem = current ? 'changed outside JSM' : 'could not be read'
        report(`${name} ${problem}. Nothing was overwritten. Use Save as copy to keep your draft.`, true)
        return false
      }
    }
    const resize = menuDrafts.current.get(name)
    const revision = resize?.revision ?? 0
    const result = await desktopBridge.saveLibraryProfile(name, text, options?.applyFollows)
    if (!result) { report(t('messages.saveProfileFailed'), true); return false }
    finishSave(name, text, options?.textOverride ?? configText)
    resize?.saved(revision)
    if (!options?.quiet) report(t('messages.profileSaved', { profileName: result.name }))
    return true
  }
  const applyConfig = async (options?: Options) => {
    const text = serializeConfig(parseConfigText(ensureHeaderLines(options?.textOverride ?? configText)))
    try {
      const profileName = options?.profileNameOverride ?? currentLibraryProfile
      // Apply the configuration being edited, by name. Falling back to
      // activeProfilePath alone let a stale or empty path apply -- and keep
      // the runtime pointed at -- whichever profile was active before, which
      // is why the runtime kept reporting the previous configuration.
      const path =
        options?.profilePathOverride ||
        (profileName ? `profiles-library/${profileName}.txt` : activeProfilePath)
      await desktopBridge.applyProfile(path, text)
      if (path) setActiveProfilePath(path)
      recordApplied(profileName, text)
      if (!options?.quiet) report(t('messages.profileApplied', { profileName: profileName ?? t('app.profileSummary.unsavedProfile') }))
      return true
    } catch (error) {
      // The backend's own message named the failing path; swallowing it left
      // "Failed to apply keymap." as the only clue that Apply was rejecting
      // every write outright.
      const reason = error instanceof Error ? error.message : String(error ?? '')
      report(reason ? `${t('messages.applyKeymapFailed')} ${reason}` : t('messages.applyKeymapFailed'), true)
      return false
    }
  }
  // With a draft from the New configuration dialog (TODO-46): the name is the
  // file's base name (numbered only if taken), and a chosen game becomes an
  // AutoLoad rule -- saved paused unless auto-apply was switched on, so the
  // association lends its icon without ever switching configurations.
  const handleCreateProfile = async (draft?: NewConfigurationDraft) => {
    const request = ++selection.current
    const created = await desktopBridge.createLibraryProfile(draft?.name.trim() || undefined)
    if (!created) { report(t('messages.createProfileFailed'), true); return null }
    let profile = created
    // The wizard's draft (console v2): header, the base it's built on, its game.
    if (draft?.text || draft?.processName) {
      let source = draft.text ?? created.content
      if (draft.processName && !readGameMeta(source)) source = setGameMeta(source, { name: draft.processName, processName: draft.processName, exePath: draft.exePath })
      const text = serializeConfig(parseConfigText(ensureHeaderLines(source)))
      const saved = await desktopBridge.saveLibraryProfile(created.name, text)
      if (!saved) { report(t('messages.createProfileFailed'), true); return null }
      profile = { ...created, content: text }
    }
    if (draft?.processName) {
      const rule = await associateNewConfiguration(draft.processName, profile.name, draft.exePath, draft.autoApply, draft.slot)
      if (!rule) report(t('messages.associateProfileFailed', { profileName: profile.name, game: `${draft.processName}.exe` }), true)
      window.dispatchEvent(new Event('jsm:associations-changed'))
    }
    if (selection.current === request) selectProfile(profile)
    await refreshLibraryProfiles()
    if (draft) report(t('messages.profileCreated', { profileName: profile.name }))
    return profile.name
  }
  const handleRenameProfile = async (name: string, nextName?: string) => {
    let result: Awaited<ReturnType<typeof desktopBridge.renameLibraryProfile>>
    try {
      result = await desktopBridge.renameLibraryProfile(name, nextName ?? editedLibraryNames[name] ?? name)
    } catch (error) {
      report(`${t('messages.renameProfileFailed')} ${String(error)}`.trim(), true)
      return
    }
    if (!result) { report(t('messages.renameProfileFailed'), true); return }
    const draft = drafts.current.get(name)
    const resize = menuDrafts.current.get(name)
    if (resize) { menuDrafts.current.delete(name); menuDrafts.current.set(result.name, resize) }
    if (draft !== undefined) { drafts.current.delete(name); drafts.current.set(result.name, draft) }
    const saved = savedContents.current.get(name)
    if (saved !== undefined) { savedContents.current.delete(name); savedContents.current.set(result.name, saved) }
    if (editor.current.currentLibraryProfile === name) {
      setCurrentLibraryProfile(result.name)
      setActiveProfilePath(result.path)
    }
    setApplied(previous => previous.name === name ? { ...previous, name: result.name } : previous)
    await refreshLibraryProfiles()
    report(t('messages.profileRenamed', { name: result.name }))
    return result.name
  }
  const handleDeleteLibraryProfile = async (name: string) => {
    const result = await desktopBridge.deleteLibraryProfile(name)
    if (!result.success) { report(result.error || t('messages.deleteProfileFailed'), true); return }
    drafts.current.delete(name)
    savedContents.current.delete(name)
    menuDrafts.current.delete(name)
    const names = await refreshLibraryProfiles()
    if (name === editor.current.currentLibraryProfile) {
      // Do not preserve the deleted editor as a draft.
      editor.current.currentLibraryProfile = null
      const next = applied.name && names.includes(applied.name) ? applied.name : names[0]
      if (next) await handleLoadProfileFromLibrary(next)
      else { setCurrentLibraryProfile(null); setConfigText(''); setAppliedConfig(''); setActiveProfilePath('') }
    }
    // System States 17g: say where the file went, not just that it is gone.
    report(result.recycled ? `${name} moved to the recycle bin.` : `${name} removed from your configuration folder.`)
  }
  // Behind the progress dialog (System States 17f): each step says what it is
  // doing, and Cancel before the file is opened takes the new copy back out.
  const handleImportProfile = async (fileName: string, content: string) => {
    const baseName = fileName.replace(/\.[^/.]+$/, '')
    const sanitized = sanitizeImportedConfig(content)
    const lineCount = sanitized.split(/\r?\n/).filter(line => line.trim() && !line.trim().startsWith('#')).length
    let created: string | null = null
    try {
      await runLongOperation(`Importing ${baseName}…`, async ({ progress, signal }) => {
        progress(0.1, 'Creating the configuration')
        const profile = await desktopBridge.createLibraryProfile(baseName)
        if (!profile) { report(t('messages.importProfileFailed'), true); return }
        created = profile.name
        throwIfCancelled(signal)
        progress(0.4, `Writing ${lineCount} ${lineCount === 1 ? 'line' : 'lines'}`)
        const result = await desktopBridge.saveLibraryProfile(profile.name, sanitized)
        if (!result) { report(t('messages.importProfileFailed'), true); return }
        throwIfCancelled(signal)
        progress(0.7, 'Updating the library')
        await refreshLibraryProfiles()
        throwIfCancelled(signal)
        progress(0.9, `Opening ${profile.name}`)
        if (await handleLoadProfileFromLibrary(profile.name) === null) return
        libraryChanged()
        window.dispatchEvent(new CustomEvent('jsm:library-select', { detail: profile.name }))
        progress(1)
        const omitted = content.split(/\r?\n/).filter(isImportSetupLine).length
        const loss = omitted ? ` Skipped ${omitted} setup ${omitted === 1 ? 'command' : 'commands'}.` : ''
        report(`Imported ${fileName} as a separate copy, ${profile.name}.${loss} The live configuration is unchanged.`)
      }, { cancellable: true })
    } catch (error) {
      if (!(error instanceof OperationCancelled)) throw error
      if (created) await desktopBridge.deleteLibraryProfile(created)
      await refreshLibraryProfiles()
      report(`Import of ${baseName} cancelled.`)
    }
  }
  // A Steam layout can become several configurations: one per action set, each
  // loading the others by name. The library picks the final names (it may add
  // a number to avoid a clash), so every file is created first and the
  // references are rewritten to the names it chose before anything is written.
  // `renames`: the review's per-set names (console v2, SteamImport), by planned name.
  const handleImportSteamLayout = async (conversion: SteamConversion, renames: Record<string, string> = {}) => {
    const created: string[] = []
    let imported: string | null = null
    try {
      await runLongOperation(`Importing ${conversion.title}…`, async ({ progress, signal }) => {
        const names = new Map<string, string>()
        for (const [index, set] of conversion.sets.entries()) {
          progress(0.1 + 0.3 * (index / conversion.sets.length), `Creating ${set.name}`)
          const profile = await desktopBridge.createLibraryProfile(renames[set.name]?.trim() || set.name)
          if (!profile) { report(t('messages.importProfileFailed'), true); return }
          created.push(profile.name)
          names.set(set.name, profile.name)
          throwIfCancelled(signal)
        }
        for (const [index, set] of conversion.sets.entries()) {
          progress(0.4 + 0.3 * (index / conversion.sets.length), `Writing ${names.get(set.name)}`)
          let text = set.text
          for (const [planned, actual] of names) {
            if (planned !== actual) text = text.split(loadConfigBindingValue(planned)).join(loadConfigBindingValue(actual))
          }
          const result = await desktopBridge.saveLibraryProfile(names.get(set.name)!, serializeConfig(parseConfigText(ensureHeaderLines(text))))
          if (!result) { report(t('messages.importProfileFailed'), true); return }
          throwIfCancelled(signal)
        }
        progress(0.8, 'Updating the library')
        await refreshLibraryProfiles()
        throwIfCancelled(signal)
        const main = names.get(conversion.sets[0].name)!
        progress(0.9, `Opening ${main}`)
        await handleLoadProfileFromLibrary(main)
        imported = main
        progress(1)
        report(t('messages.profileImported', { profileName: main }))
      }, { cancellable: true })
    } catch (error) {
      if (!(error instanceof OperationCancelled)) throw error
      for (const name of created) await desktopBridge.deleteLibraryProfile(name)
      await refreshLibraryProfiles()
      report(`Import of ${conversion.title} cancelled.`)
    }
    return imported
  }
  const handleCopyActiveProfile = async () => {
    const profile = await desktopBridge.copyActiveProfile()
    if (profile) { ++selection.current; selectProfile(profile); await refreshLibraryProfiles(); report(t('messages.profileCopied', { profileName: profile.name })) }
    else report(t('messages.copyProfileFailed'), true)
    return profile
  }
  // Save as copy (1e): the edits on screen go to a new file beside this one,
  // which becomes the one being edited; the original keeps what it had.
  const handleSaveAsCopy = async (text: string) => {
    const base = editor.current.currentLibraryProfile
    if (!base) return null
    const taken = new Set((await desktopBridge.listLibraryProfiles()).map(name => name.toLowerCase()))
    const proposed = (n: number) => {
      const suffix = n === 1 ? ' copy' : ` copy ${n}`
      return Array.from(base).slice(0, 80 - suffix.length).join('').trimEnd() + suffix
    }
    let value = proposed(1)
    for (let n = 2; taken.has(value.toLowerCase()); n++) value = proposed(n)
    const validate = (raw: string) => {
      const name = raw.trim()
      if (!name) return 'Enter a name for the copy.'
      if (!/^[\p{L}\p{N} _.,()'-]{1,80}$/u.test(name) || name.endsWith('.') ||
          /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) return 'Use up to 80 letters, numbers, spaces or simple punctuation.'
      if (taken.has(name.toLowerCase())) return 'That name is already in use. Choose another.'
    }
    requestValueEntry({
      title: 'Save as copy', eyebrow: base, value, validate,
      hint: 'Enter saves and opens the copy. The original stays unchanged.',
      onDone: raw => { void saveCopy(base, raw.trim(), text) },
    })
  }
  const saveCopy = async (base: string, name: string, text: string) => {
    const names = await desktopBridge.listLibraryProfiles()
    if (editor.current.currentLibraryProfile !== base || names.some(item => item.toLowerCase() === name.toLowerCase())) {
      report('The configuration changed or the name is in use. Choose another name.', true)
      return null
    }
    const serialized = serializeConfig(parseConfigText(ensureHeaderLines(text)))
    const result = await desktopBridge.saveLibraryProfile(name, serialized)
    if (!result) { report(t('messages.saveProfileFailed'), true); return null }
    await refreshLibraryProfiles()
    await handleLoadProfileFromLibrary(result.name, true)
    report(`Saved as ${result.name}`)
    return result.name
  }
  return {
    libraryProfiles, isLibraryLoading, libraryReady, editedLibraryNames, currentLibraryProfile, activeProfilePath,
    appliedProfileName: applied.name, appliedRevision: applied.revision, runtimeConfig: applied.text,
    refreshLibraryProfiles, applyConfig, saveConfig, menuResizeDraft, handleLoadProfileFromLibrary, followAppliedProfile,
    handleLibraryProfileNameChange: (name: string, value: string) => setEditedLibraryNames(prev => ({ ...prev, [name]: value })),
    handleCreateProfile, handleRenameProfile, handleDeleteLibraryProfile, handleImportProfile, handleImportSteamLayout, handleCopyActiveProfile, handleSaveAsCopy,
  }
}
