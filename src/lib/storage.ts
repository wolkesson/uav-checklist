import { SCHEMA_VERSION, migrate, type AppData } from './model'

/**
 * All persistence goes through this interface so the backing store can change
 * (IndexedDB, filesystem in a desktop wrapper, sync server) without touching the UI.
 *
 * Neither method throws. A failed load hands back the raw text so nothing is lost; the store then
 * stops saving until the user decides, so unreadable data is never overwritten.
 */
export interface ChecklistRepository {
  load(): LoadResult
  save(data: AppData): SaveResult
}

export type LoadResult =
  | ({ ok: true } & AppData)
  /** corrupt: not readable. newer: saved by a newer app version (higher schemaVersion). */
  | { ok: false; reason: 'corrupt' | 'newer'; message: string; raw: string }

export type SaveResult =
  | { ok: true }
  /** quota: the browser's storage for this app is full. unavailable: the browser blocks storage. */
  | { ok: false; reason: 'quota' | 'unavailable'; message: string }

export const STORAGE_KEY = 'uav-checklist:v1'

export class LocalStorageRepository implements ChecklistRepository {
  /** `storage` is a function so a browser that blocks localStorage (it throws on access) is handled. */
  constructor(private storage: () => Storage = () => globalThis.localStorage) {}

  load(): LoadResult {
    let raw: string | null
    try {
      raw = this.storage().getItem(STORAGE_KEY)
    } catch {
      return { ok: true, checklists: [] } // no storage at all: the first save reports it
    }
    if (!raw) return { ok: true, checklists: [] }
    let data: { schemaVersion?: unknown; checklists?: unknown; logo?: unknown; logoChoices?: unknown }
    try {
      data = JSON.parse(raw)
      if (typeof data !== 'object' || data === null) throw new Error('not an object')
    } catch {
      return { ok: false, reason: 'corrupt', message: 'The saved checklists could not be read.', raw }
    }
    const version = typeof data.schemaVersion === 'number' ? data.schemaVersion : 1
    if (version > SCHEMA_VERSION) {
      return { ok: false, reason: 'newer', raw,
        message: 'The saved checklists were saved by a newer version of this app.' }
    }
    if (!Array.isArray(data.checklists)) {
      return { ok: false, reason: 'corrupt', message: 'The saved checklists could not be read.', raw }
    }
    try {
      return { ok: true, ...migrate({ ...data, schemaVersion: version, checklists: data.checklists }) }
    } catch (e) {
      console.error('Could not load saved checklists', e)
      return { ok: false, reason: 'corrupt', message: 'The saved checklists could not be read.', raw }
    }
  }

  save({ checklists, logo, logoChoices }: AppData): SaveResult {
    const text = JSON.stringify({ schemaVersion: SCHEMA_VERSION, logo, logoChoices, checklists })
    try {
      this.storage().setItem(STORAGE_KEY, text)
      return { ok: true }
    } catch (e) {
      if (isQuotaError(e)) {
        return { ok: false, reason: 'quota', message: 'Storage is full: your latest changes are not saved.' }
      }
      return { ok: false, reason: 'unavailable', message: 'This browser does not allow saving: your changes are not saved.' }
    }
  }
}

/** QuotaExceededError has different names and codes across browsers. */
export function isQuotaError(e: unknown): boolean {
  if (!(e instanceof Error) && !(typeof DOMException !== 'undefined' && e instanceof DOMException)) return false
  const err = e as { name?: string; code?: number }
  return err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err.code === 22 || err.code === 1014
}

/**
 * Asks the browser not to clear the app's storage when disk space runs low. Only for the installed
 * app: Chrome, Edge and Safari grant it there without asking, while a browser tab could show a
 * permission prompt (Firefox) for something users can't judge. Local only, no network.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    const installed = matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    if (!installed || !navigator.storage?.persist) return false
    if (await navigator.storage.persisted()) return true
    return await navigator.storage.persist()
  } catch {
    return false
  }
}

const BACKUP_KEY = 'uav-checklist:last-backup'

/** When the user last backed up all checklists (ISO date), or null. Kept apart from the data. */
export function lastBackup(storage: () => Storage = () => globalThis.localStorage): string | null {
  try { return storage().getItem(BACKUP_KEY) } catch { return null }
}
export function markBackedUp(when = new Date(), storage: () => Storage = () => globalThis.localStorage): string {
  const iso = when.toISOString()
  try { storage().setItem(BACKUP_KEY, iso) } catch { /* only a reminder; never fail a backup for it */ }
  return iso
}
