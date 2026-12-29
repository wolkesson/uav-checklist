import { FILE_KIND, SCHEMA_VERSION, type AppData, type Checklist, type ChecklistFile } from './model'
import { LIMITS, validateFile } from './import'

export function toFile({ checklists, logo, logoChoices }: AppData): ChecklistFile {
  return { kind: FILE_KIND, schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), logo, logoChoices, checklists }
}

/**
 * Reads a checklist file. The file is untrusted, so this either returns fully validated checklists
 * or throws a readable error; there is no partial result (import.ts).
 */
export function parseFile(text: string): AppData {
  if (text.length > LIMITS.fileBytes) throw new Error(FILE_TOO_LARGE)
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('File is not valid JSON')
  }
  return validateFile(data)
}

/** Reads a file chosen by the user. The size is checked before the file is read into memory. */
export async function readChecklistFile(file: File): Promise<AppData> {
  if (file.size > LIMITS.fileBytes) throw new Error(FILE_TOO_LARGE)
  return parseFile(await file.text())
}

const FILE_TOO_LARGE = `File is too large (the limit is ${LIMITS.fileBytes / 1024 / 1024} MB)`

/**
 * The list after an import: a checklist with the same id is replaced, others are added at the end.
 * Returns a new list, so the caller can put it in place in one step.
 */
export function mergeImported(current: Checklist[], imported: Checklist[]): Checklist[] {
  const byId = new Map(imported.map((c) => [c.id, c]))
  const known = new Set(current.map((c) => c.id))
  return [...current.map((c) => byId.get(c.id) ?? c), ...imported.filter((c) => !known.has(c.id))]
}

/** Triggers a download in the browser. No network involved. */
export function download(data: AppData, filename: string): void {
  downloadText(JSON.stringify(toFile(data), null, 2), filename)
}

/** Saves text as a file (e.g. saved data the app could not read, exactly as it was). */
export function downloadText(text: string, filename: string): void {
  const blob = new Blob([text], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  a.click()
  URL.revokeObjectURL(url)
}

export const safeFilename = (s: string) => (s.trim() || 'checklist').replace(/[^\w.-]+/g, '_') + '.json'

/** Name for a backup of all checklists, e.g. uav-checklists-backup-2026-12-20.json. */
export const backupFilename = (when = new Date()) => `uav-checklists-backup-${when.toISOString().slice(0, 10)}.json`
