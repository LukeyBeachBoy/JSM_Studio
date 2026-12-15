import type { MenuAction, VirtualMenu } from './virtualMenus'

export const emptyMenuOption = (): MenuAction => ({ binding: 'NONE', label: '', icon: '' })
export const isEmptyBinding = (binding: string) => !binding.trim() || binding.trim().toUpperCase() === 'NONE'

type Removed = { index: number; action: MenuAction; columns: number; revision: number }

// One profile's editor-only resize history. Index snapshots by their visible
// actions so Undo, Redo and returning to the Menus page recover the same draft.
export class MenuResizeDraft {
  private snapshots = new Map<string, Removed[]>()
  revision = 0

  private key(scope: string, menu: VirtualMenu, actions = menu.actions) {
    return JSON.stringify([scope, menu.id, actions])
  }

  private remember(key: string, removed: Removed[]) {
    if (removed.length) this.snapshots.set(key, removed)
    else this.snapshots.delete(key)
  }

  forget(scope: string, menuId: string) {
    for (const key of this.snapshots.keys()) {
      const [owner, id] = JSON.parse(key)
      if (scope === owner && menuId === id) this.snapshots.delete(key)
    }
  }

  resize(scope: string, menu: VirtualMenu, count: number) {
    const actions = [...menu.actions]
    const removed = [...(this.snapshots.get(this.key(scope, menu)) ?? [])]
    let columns = menu.columns
    while (actions.length > count) {
      const empty = actions.findIndex(action => isEmptyBinding(action.binding))
      const index = empty < 0 ? actions.length - 1 : empty
      const [action] = actions.splice(index, 1)
      removed.push({ index, action, columns, revision: ++this.revision })
      columns = Math.min(columns, actions.length)
      this.remember(this.key(scope, menu, actions), [...removed])
    }
    while (actions.length < count) {
      const entry = removed.pop()
      if (entry) {
        if (entry.columns > actions.length && columns === actions.length) columns++
        actions.splice(entry.index, 0, entry.action)
      } else actions.push(emptyMenuOption())
      this.remember(this.key(scope, menu, actions), [...removed])
    }
    return { actions, columns }
  }

  edit(scope: string, menu: VirtualMenu, actions: MenuAction[], deletedIndex?: number) {
    const removed = this.snapshots.get(this.key(scope, menu)) ?? []
    const next = [...removed]
    // Translate the deleted index back through each pending insertion.
    if (deletedIndex !== undefined) {
      let index = deletedIndex
      for (let i = next.length - 1; i >= 0; i--) {
        const entry = next[i]
        if (index < entry.index) next[i] = { ...entry, index: entry.index - 1 }
        else index++
      }
    }
    this.remember(this.key(scope, menu, actions), next)
  }

  saved(revision: number) {
    // An edit made during an asynchronous save still belongs to the draft.
    for (const [key, removed] of this.snapshots) this.remember(key, removed.filter(entry => entry.revision > revision))
  }
}
