import { projectController } from './controllerLayouts'
import { readLayers, readableSetting, writeLayers, readLayerActions, type ConfigLayer } from './layers'
import { readVirtualMenus, writeVirtualMenus, type VirtualMenu } from './virtualMenus'
import { controllerDisplayName } from './controllerStatus'

export type ConfigChangeKind = 'source' | 'entry' | 'layer' | 'property' | 'order' | 'menu' | 'controller'
export type ConfigChange = {
  id: string; key: string; before?: string; after?: string; layerId?: string; layerName?: string; kind: ConfigChangeKind; property?: 'name' | 'suppressHolds' | 'icon'
  /** A virtual menu change: which menu, and which part of it ("name", "slot:2", "opened"…). */
  menuId?: string; menuName?: string; menuField?: string
  /** A menu slot's binding, before and after, for the reader to describe. */
  binding?: { before?: string; after?: string }
  /** A "# @controller" variant line: which controller model it is only for. */
  model?: string
  /** A display name edited alongside this binding in the same scope. */
  displayNameChange?: ConfigChange
}

const controllerRow = /^\s*#\s*@controller\s+(type-\d+(?:-edge)?(?:-device-[a-f0-9]{16})?)\s+(.+)$/
const controllerPad = /^\s*#\s*@controller-pad\s+(type-\d+(?:-edge)?(?:-device-[a-f0-9]{16})?)\s+(left|right)\s*$/
const menusLine = /^\s*VIRTUAL_MENUS\s*=/i

/** "DualSense", "DualSense Edge": what a "# @controller type-5" line is for. */
export const controllerModelLabel = (model: string, showDeviceId = true) => {
  const type = Number(model.match(/type-(\d+)/)?.[1])
  return controllerDisplayName(Number.isFinite(type) ? type : undefined) + (model.split('-device-')[0].endsWith('-edge') ? ' Edge' : '') + (showDeviceId && model.includes('-device-') ? ` · ${model.slice(-6).toUpperCase()}` : '')
}

/** A line's identity inside a variant: the key it assigns, or the mode it defines. */
function lineIdentity(line: string): string {
  if (/^\s*#\s*@layer-order\s/.test(line)) return 'Layer order'
  const layer = line.match(/^\s*#\s*@layer\s+(.+)$/)
  if (layer) { try { return `@layer:${JSON.parse(layer[1]).id}` } catch { return line.trim() } }
  // A shared switch this controller drops belongs with that input's switches.
  const dropped = line.match(/^\s*#\s*@layer-action-removed\s+([^=]+?)\s*=/i)
  if (dropped) return `# @layer-action ${dropped[1].trim().toUpperCase()}`
  const annotation = line.match(/^\s*#\s*@(label|icon|overlay|layer-action|gyro-curve)\s+([^=]+?)\s*(?:=|\s|$)/i)
  if (annotation) return `# @${annotation[1].toLowerCase()} ${annotation[2].trim().toUpperCase()}`
  const assignment = !line.trim().startsWith('#') && line.match(/^([^=]+?)\s*=/)
  return assignment ? assignment[1].trim().toUpperCase().replace(/\s*([,+])\s*/g, '$1') : line.trim()
}

// Stable identities turn renamed metadata and individual overrides into one change.
function records(text: string, menusDecoded: boolean) {
  const result = new Map<string, { value: string; lines: string[] }>()
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || /^#\s*@layer\s/i.test(line) || controllerRow.test(line) || controllerPad.test(line)) continue
    if (menusDecoded && menusLine.test(line)) continue
    const annotation = line.match(/^#\s*@(label|icon|overlay|layer-action|gyro-curve)\s+(\S+)\s*(?:=\s*)?(.*)$/i)
    const assignment = !line.startsWith('#') && line.match(/^([^=]+?)\s*=\s*(.*)$/)
    const key = annotation ? `# @${annotation[1].toLowerCase()} ${annotation[2].toUpperCase()}` : assignment ? assignment[1].trim().toUpperCase().replace(/\s*([,+])\s*/g, '$1') : line
    const value = annotation ? annotation[3] : assignment ? assignment[2] : line
    const previous = result.get(key)
    result.set(key, { value: annotation?.[1] === 'layer-action' && previous ? `${previous.value}\n${value}` : value, lines: [...(previous?.lines ?? []), raw] })
  }
  return result
}

/** The variant lines of a configuration, by "model|identity". */
function controllerRecords(text: string) {
  const result = new Map<string, { model: string; key: string; value: string; lines: string[] }>()
  for (const raw of text.split(/\r?\n/)) {
    const pad = raw.match(controllerPad)
    if (pad) { result.set(`${pad[1]}|pad`, { model: pad[1], key: 'pad', value: pad[2], lines: [raw] }); continue }
    const row = raw.match(controllerRow)
    if (!row) continue
    const key = lineIdentity(row[2])
    const id = `${row[1]}|${key}`
    const previous = result.get(id)
    // An input can have several switches: keep them all, not only the last.
    const value = key.startsWith('# @layer-action ') && previous ? `${previous.value}\n${row[2].trim()}` : row[2].trim()
    result.set(id, { model: row[1], key, value, lines: [...(previous?.lines ?? []), raw] })
  }
  return result
}

/** The menu catalogue, when both sides decode; null sends it through the plain diff. */
function menuCatalog(text: string): VirtualMenu[] | null {
  const plain = text.split(/\r?\n/).filter(line => !/^\s*#\s*@(layer|controller)/.test(line)).join('\n')
  const { menus, problem } = readVirtualMenus(plain)
  return problem ? null : menus
}

const TYPE_WORD: Record<string, string> = { RADIAL: 'Wheel', TOUCH: 'Grid', HOTBAR: 'Hotbar' }
const SOURCE_WORD: Record<string, string> = { RIGHT: 'Right pad', LEFT: 'Left pad', RSTICK: 'Right stick', LSTICK: 'Left stick', DPAD: 'D-pad', ABXY: 'Face buttons' }
const describeLook = (menu: VirtualMenu) => `${menu.placement.size} px${menu.placement.iconSize === undefined ? '' : ` · icons ${menu.placement.iconSize} px`} · names ${menu.placement.labelFontSize ?? 18} px · keys ${menu.placement.outputFontSize ?? menu.placement.fontSize} px${[menu.placement.showLabels ? '' : 'no names', menu.placement.showKeys ? '' : 'no keys', menu.placement.showIcons ? '' : 'no icons'].filter(Boolean).map(part => ` · ${part}`).join('')}`
const describePosition = (menu: VirtualMenu) => `${Math.round(menu.placement.x * 100)}% across, ${Math.round(menu.placement.y * 100)}% down · ${({ touch: 'shows when opened', navigate: 'shows while moving', ring: 'shows on a slice', never: 'hidden' } as Record<string, string>)[menu.placement.reveal] ?? menu.placement.reveal}`
const describeOpeners = (menu: VirtualMenu) => menu.attachments.length ? menu.attachments.map(attachment => `${SOURCE_WORD[attachment.source] ?? attachment.source}${attachment.activation === 'ALWAYS' ? ' · always ready' : attachment.activation === 'COMMAND' ? '' : ` · ${attachment.activation === 'HOLD' ? 'hold' : 'toggle'} ${attachment.input.replace(/^!/, '')}${attachment.input.startsWith('!') ? ' (let go)' : ''}`}`).join('; ') : 'Nothing opens it'
const slotLabel = (menu: VirtualMenu, index: number) => menu.actions[index]?.label || `Slice ${index + 1}`

function menuChanges(from: VirtualMenu[], to: VirtualMenu[]): ConfigChange[] {
  const changes: ConfigChange[] = []
  const push = (menu: VirtualMenu, field: string, key: string, before: string | undefined, after: string | undefined, binding?: ConfigChange['binding']) => {
    if (before === after && !binding) return
    changes.push({ id: JSON.stringify(['menu', menu.id, field]), key, kind: 'menu', menuId: menu.id, menuName: menu.name, menuField: field, before, after, ...(binding ? { binding } : {}) })
  }
  for (const id of new Set([...to.map(menu => menu.id), ...from.map(menu => menu.id)])) {
    const a = from.find(menu => menu.id === id), b = to.find(menu => menu.id === id)
    if (!a || !b) { push((b ?? a)!, 'menu', 'Menu', a?.name, b?.name); continue }
    push(b, 'name', 'Menu name', a.name, b.name)
    push(b, 'type', 'Shape', TYPE_WORD[a.type] ?? a.type, TYPE_WORD[b.type] ?? b.type)
    push(b, 'count', 'Slices', String(a.actions.length), String(b.actions.length))
    if (b.type === 'TOUCH' || a.type === 'TOUCH') push(b, 'columns', 'Grid columns', String(a.columns), String(b.columns))
    push(b, 'deadzone', 'Centre dead zone', `${Math.round(a.deadzone * 100)}%`, `${Math.round(b.deadzone * 100)}%`)
    for (let index = 0; index < Math.min(a.actions.length, b.actions.length); index++) {
      const x = a.actions[index], y = b.actions[index]
      if (x.binding === y.binding && x.label === y.label && x.icon === y.icon) continue
      const field = `slot:${index}`
      changes.push({ id: JSON.stringify(['menu', id, field]), key: `Slice ${index + 1}`, kind: 'menu', menuId: id, menuName: b.name, menuField: field,
        before: slotLabel(a, index), after: slotLabel(b, index), binding: { before: x.binding, after: y.binding } })
    }
    const ca = a.centerAction, cb = b.centerAction
    if (ca?.binding !== cb?.binding || ca?.label !== cb?.label) changes.push({ id: JSON.stringify(['menu', id, 'center']), key: 'Centre action', kind: 'menu', menuId: id, menuName: b.name, menuField: 'center',
      before: ca ? ca.label || 'Centre' : undefined, after: cb ? cb.label || 'Centre' : undefined, binding: { before: ca?.binding, after: cb?.binding } })
    push(b, 'look', 'Look', describeLook(a), describeLook(b))
    push(b, 'position', 'Position on screen', describePosition(a), describePosition(b))
    push(b, 'opened', 'Opened by', describeOpeners(a), describeOpeners(b))
  }
  return changes
}

// Re-emitting a layout can move independent assignments. Only treat order as
// significant across imports / resets or between writes of the same key.
function sourceStructure(text: string) {
  const regions: string[][] = [[]]
  const seen = new Set<string>()
  for (const raw of writeLayers(text, readLayers(text)).split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const row = line.match(controllerRow)
    const key = row ? row[1] + ':' + lineIdentity(row[2]) : lineIdentity(line)
    if ((!line.startsWith('#') && !line.includes('=')) || seen.has(key)) {
      regions.push([line], [])
      seen.clear()
    } else {
      regions[regions.length - 1].push(line)
      seen.add(key)
    }
  }
  return JSON.stringify(regions.map(lines => lines.sort()))
}

export function configChanges(from: string, to: string): ConfigChange[] {
  const changes: ConfigChange[] = []
  const menusFrom = menuCatalog(from), menusTo = menuCatalog(to)
  const decoded = menusFrom !== null && menusTo !== null
  const diff = (a: Map<string, string>, b: Map<string, string>, layer?: ConfigLayer) => {
    for (const key of new Set([...b.keys(), ...a.keys()])) if (a.get(key) !== b.get(key)) changes.push({ id: JSON.stringify([layer?.id ?? '', key]), key, before: a.get(key), after: b.get(key), layerId: layer?.id, layerName: layer?.name, kind: 'entry' })
  }
  diff(new Map([...records(from, decoded)].map(([key, record]) => [key, record.value])), new Map([...records(to, decoded)].map(([key, record]) => [key, record.value])))
  if (decoded) changes.push(...menuChanges(menusFrom, menusTo))
  const compareLayer = (id: string, before?: ConfigLayer, after?: ConfigLayer, model?: string) => {
    const layer = after ?? before
    if (!layer) return
    const start = changes.length
    if (!before || !after) changes.push({ id: JSON.stringify([id, 'layer']), key: 'Layer', kind: 'layer', layerId: id, layerName: layer.name, before: before?.name, after: after?.name })
    else {
      diff(new Map(Object.entries(before.overrides)), new Map(Object.entries(after.overrides)), after)
      for (const property of ['name', 'suppressHolds', 'icon'] as const) if (before[property] !== after[property]) changes.push({ id: JSON.stringify([id, property]), key: property === 'name' ? 'Mode name' : property === 'icon' ? 'Layer icon' : 'Pause holds while it’s on', before: property === 'icon' ? before.icon ?? '' : String(before[property] ?? false), after: property === 'icon' ? after.icon ?? '' : String(after[property] ?? false), layerId: id, layerName: after.name, kind: 'property', property })
    }
    for (const change of changes.slice(start)) if (model) {
      change.model = model
      change.id = JSON.stringify([model, change.id])
    }
  }
  const a = readLayers(from), b = readLayers(to)
  for (const id of new Set([...b.map(l => l.id), ...a.map(l => l.id)])) {
    compareLayer(id, a.find(l => l.id === id), b.find(l => l.id === id))
  }
  // The order modes are listed in is their colour and their place on the
  // strip; moving one is a change of its own.
  const common = (list: ConfigLayer[], other: ConfigLayer[]) => list.filter(layer => other.some(o => o.id === layer.id)).map(layer => layer.id)
  if (common(a, b).join('\n') !== common(b, a).join('\n')) changes.push({ id: JSON.stringify(['', 'order']), key: 'Layer order', kind: 'order', before: a.map(l => l.name).join(' · '), after: b.map(l => l.name).join(' · ') })
  const ca = controllerRecords(from), cb = controllerRecords(to)
  for (const id of new Set([...cb.keys(), ...ca.keys()])) {
    const x = ca.get(id), y = cb.get(id)
    if (x?.value === y?.value) continue
    const record = (y ?? x)!
    // A controller stores a whole layer even for a single renamed direction.
    // Compare the effective layer so a first override includes its inherited values.
    if (record.key === 'Layer order') {
      const names = (text: string) => readLayers(projectController(text, record.model)).map(layer => layer.name).join(' · ')
      changes.push({ id: JSON.stringify(['controller', id]), key: record.key, kind: 'controller', model: record.model, before: names(from), after: names(to) })
      continue
    }
    if (record.key.startsWith('@layer:')) {
      const layerId = record.key.slice(7)
      const find = (text: string) => readLayers(projectController(text, record.model)).find(layer => layer.id === layerId)
      const start = changes.length
      compareLayer(layerId, find(from), find(to), record.model)
      if (changes.length > start) continue
    }
    changes.push({ id: JSON.stringify(['controller', id]), key: record.key, kind: 'controller', model: record.model, before: x?.value, after: y?.value })
  }
  if (!changes.length && from !== to && sourceStructure(from) !== sourceStructure(to)) {
    changes.push({ kind: 'source', id: 'source', key: 'Source text', before: 'Saved file', after: 'Line order or file contents changed' })
  }
  return changes
}

/** Find the owning record using the same identities as the diff, including model and layer scope. */
export function changeSourceLine(text: string, change: ConfigChange): number | undefined {
  const lines = text.split(/\r?\n/)
  const raw = change.model ? controllerRecords(text).get(`${change.model}|${change.layerId ? `@layer:${change.layerId}` : change.key}`)?.lines.slice(-1)[0]
    : change.layerId ? lines.find(line => lineIdentity(line) === `@layer:${change.layerId}`)
    : change.kind === 'menu' ? lines.find(line => menusLine.test(line))
    : records(text, false).get(change.key)?.lines.slice(-1)[0]
  return raw === undefined ? undefined : lines.lastIndexOf(raw) + 1
}

function restoreLayerField(current: ConfigLayer, saved: ConfigLayer, change: ConfigChange) {
  const layer = { ...current, overrides: { ...current.overrides } }
  if (change.property === 'name') layer.name = saved.name
  else if (change.property === 'icon') layer.icon = saved.icon
  else if (change.property === 'suppressHolds') layer.suppressHolds = saved.suppressHolds
  else if (saved.overrides[change.key] === undefined) delete layer.overrides[change.key]
  else layer.overrides[change.key] = saved.overrides[change.key]
  return layer
}

/** Restore this setting from the saved baseline while keeping unrelated edits. */
export function revertConfigChange(current: string, baseline: string, change: ConfigChange): string {
  if (change.kind === 'source') return baseline
  if (change.displayNameChange) {
    const { displayNameChange, ...binding } = change
    return revertConfigChange(revertConfigChange(current, baseline, binding), baseline, displayNameChange)
  }
  if (change.kind === 'order') {
    const layers = readLayers(current), saved = readLayers(baseline)
    const ordered = [...saved.flatMap(layer => layers.filter(l => l.id === layer.id)), ...layers.filter(layer => !saved.some(s => s.id === layer.id))]
    return writeLayers(current, ordered, readLayerActions(current, layers))
  }
  if (change.kind === 'menu' && change.menuId) {
    const now = menuCatalog(current), saved = menuCatalog(baseline)
    if (!now || !saved) return current
    const old = saved.find(menu => menu.id === change.menuId), index = now.findIndex(menu => menu.id === change.menuId)
    const menus = [...now]
    if (change.menuField === 'menu') {
      if (index >= 0) menus.splice(index, 1)
      if (old) menus.splice(Math.min(saved.indexOf(old), menus.length), 0, old)
    } else if (old && index >= 0) {
      const menu = { ...menus[index], actions: [...menus[index].actions], placement: { ...menus[index].placement } }
      const field = change.menuField ?? ''
      if (field === 'name') menu.name = old.name
      else if (field === 'type') menu.type = old.type
      else if (field === 'columns') menu.columns = old.columns
      else if (field === 'deadzone') menu.deadzone = old.deadzone
      else if (field === 'center') menu.centerAction = old.centerAction
      else if (field === 'look') menu.placement = { ...old.placement, x: menu.placement.x, y: menu.placement.y, reveal: menu.placement.reveal }
      else if (field === 'position') menu.placement = { ...menu.placement, x: old.placement.x, y: old.placement.y, reveal: old.placement.reveal }
      else if (field === 'opened') menu.attachments = old.attachments
      else if (field === 'count') { menu.actions = old.actions.map((action, i) => menu.actions[i] ?? action); menu.columns = Math.min(menu.columns, menu.actions.length) }
      else if (field.startsWith('slot:')) { const slot = Number(field.slice(5)); if (old.actions[slot] && menu.actions[slot]) menu.actions[slot] = old.actions[slot] }
      menus[index] = menu
    }
    return writeVirtualMenus(current, menus)
  }
  if (change.model && change.layerId) {
    const { model, layerId } = change
    const key = `@layer:${layerId}`
    const restoreLine = () => revertConfigChange(current, baseline, { ...change, layerId: undefined, kind: 'controller', key })
    if (change.kind === 'layer') return restoreLine()
    const find = (text: string) => readLayers(projectController(text, model)).find(layer => layer.id === layerId)
    const layer = find(current), saved = find(baseline)
    if (!layer || !saved) return current
    const restored = restoreLayerField(layer, saved, change)
    // When the last override is reverted, restore the original line (or inheritance).
    if (restored.name === saved.name && restored.suppressHolds === saved.suppressHolds && restored.icon === saved.icon &&
      Object.keys(restored.overrides).length === Object.keys(saved.overrides).length &&
      Object.entries(restored.overrides).every(([k, v]) => saved.overrides[k] === v)) return restoreLine()
    const replacement = `# @controller ${model} # @layer ${JSON.stringify(restored)}`
    const lines = current.split(/\r?\n/)
    const index = lines.findIndex(line => {
      const row = line.match(controllerRow)
      return row?.[1] === model && lineIdentity(row[2]) === key
    })
    if (index < 0) lines.push(replacement)
    else lines[index] = replacement
    return lines.join('\n')
  }
  if (change.kind === 'controller' && change.model) {
    const identity = (raw: string) => {
      const pad = raw.match(controllerPad)
      if (pad) return pad[1] === change.model && change.key === 'pad'
      const row = raw.match(controllerRow)
      return !!row && row[1] === change.model && lineIdentity(row[2]) === change.key
    }
    const lines = current.split(/\r?\n/)
    const index = lines.findIndex(identity)
    const kept = lines.filter(line => !identity(line))
    const replacement = baseline.split(/\r?\n/).filter(identity)
    kept.splice(index < 0 ? kept.length : Math.min(index, kept.length), 0, ...replacement)
    return kept.join('\n')
  }
  if (change.layerId) {
    const layers = readLayers(current), saved = readLayers(baseline).find(l => l.id === change.layerId)
    const index = layers.findIndex(l => l.id === change.layerId)
    if (change.kind === 'layer') {
      if (index >= 0) layers.splice(index, 1)
      // A mode put back goes back to its saved place, so its colour and the order return too.
      if (saved) layers.splice(Math.min(index < 0 ? readLayers(baseline).findIndex(l => l.id === change.layerId) : index, layers.length), 0, saved)
      const actions = [...readLayerActions(current).filter(a => a.layerId !== change.layerId), ...readLayerActions(baseline).filter(a => a.layerId === change.layerId)]
      return writeLayers(current, layers, actions)
    }
    if (index < 0) return current
    if (saved) layers[index] = restoreLayerField(layers[index], saved, change)
    return writeLayers(current, layers)
  }
  const decoded = menuCatalog(current) !== null && menuCatalog(baseline) !== null
  const existing = records(current, decoded).get(change.key)?.lines ?? [], replacement = records(baseline, decoded).get(change.key)?.lines ?? []
  const lines = current.split(/\r?\n/), index = lines.findIndex(line => existing.includes(line))
  const kept = lines.filter(line => !existing.includes(line))
  kept.splice(index < 0 ? kept.length : Math.min(index, kept.length), 0, ...replacement)
  return kept.join('\n')
}

export function reviewChanges(from: string, to: string): ConfigChange[] {
  const changes = configChanges(from, to)
  const entryId = (change: ConfigChange, key: string) => JSON.stringify([change.kind, change.model, change.layerId, key])
  const entries = new Map(changes.filter(change => change.kind === 'entry' || change.kind === 'controller')
    .map(change => [entryId(change, change.key), change]))
  const prefix = '# @label '
  return changes.flatMap(change => {
    if (change.key.startsWith(prefix) && entries.has(entryId(change, change.key.slice(prefix.length)))) return []
    const displayNameChange = entries.get(entryId(change, prefix + change.key))
    return [displayNameChange ? { ...change, displayNameChange } : change]
  })
}

export const countChanges = (from: string, to: string) => reviewChanges(from, to).length

/** A short name for what a change touched ("Vehicles mode", "Weapon wheel menu"),
 *  for the Configuration menu's Undo and Redo. */
export const changeSubject = (change: ConfigChange) =>
  change.kind === 'menu' ? `${change.menuName ?? 'A'} menu`
  : change.kind === 'controller' && change.model ? `Only for ${controllerModelLabel(change.model)}`
  : change.kind === 'order' ? 'Layer order'
  : change.layerName ? `${change.layerName} layer`
  : change.key.startsWith('#') ? 'A label or layout' : readableSetting(change.key)

export const describeChange = (from: string | undefined, to: string): string | null => {
  if (from === undefined) return null
  const changes = configChanges(from, to)
  if (!changes.length) return null
  const label = changeSubject(changes[0])
  return changes.length > 1 ? `${label} and ${changes.length - 1} more` : label
}
