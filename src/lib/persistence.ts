import type { Checklist } from './model'
import type { ChecklistRepository, LoadResult, SaveResult } from './storage'

export type LoadFailure = Extract<LoadResult, { ok: false }>
export type SaveFailure = Extract<SaveResult, { ok: false }>

export interface PersistStatus {
  /** Saved data that could not be loaded. While set, nothing is saved, so it is never overwritten. */
  unreadable: LoadFailure | null
  /** The last save failed (storage full or blocked). Cleared by the next save that works. */
  saveError: SaveFailure | null
}

/**
 * Loads and saves through a repository without ever losing data the user can't see:
 * - saved data that fails to load is kept untouched (no saves) until the user exports it or
 *   chooses to start over;
 * - a failed save is reported instead of being thrown away silently.
 * Plain TypeScript (no runes) so it is unit tested; store.svelte.ts makes the status reactive.
 */
export class Persistence {
  status: PersistStatus = { unreadable: null, saveError: null }

  constructor(private repo: ChecklistRepository, private onStatus: (s: PersistStatus) => void = () => {}) {}

  /** The checklists to start with. `firstRun` gives the bundled sample when nothing was saved yet. */
  start(firstRun: () => Checklist[]): Checklist[] {
    const r = this.repo.load()
    if (!r.ok) {
      this.set({ unreadable: r })
      return []
    }
    return r.checklists.length ? r.checklists : firstRun()
  }

  save(checklists: Checklist[]): void {
    if (this.status.unreadable) return
    const r = this.repo.save(checklists)
    const saveError = r.ok ? null : r
    if (saveError?.reason !== this.status.saveError?.reason) this.set({ saveError })
  }

  /** The user chose to start over: the unreadable data may now be replaced by the next save. */
  discardUnreadable(checklists: Checklist[]): void {
    this.set({ unreadable: null })
    this.save(checklists)
  }

  private set(change: Partial<PersistStatus>) {
    this.status = { ...this.status, ...change }
    this.onStatus(this.status)
  }
}
