import { FILE_KIND, SCHEMA_VERSION, type AppData, type Checklist, type ChecklistFile } from './model'
import { LIMITS, validateFile } from './import'
import { plainText } from './markup'
import { contentOf, findRevision, mergeRevisions, type Conflict, type ConflictChoice, type Merge } from './revision'

export function toFile({ checklists, logo, logoChoices }: AppData): ChecklistFile {
  return { kind: FILE_KIND, schemaVersion: SCHEMA_VERSION, logo, logoChoices, checklists }
}

/** What a checklist file holds; a number is one earlier revision, on its own. */
export type FileContent = 'current' | 'history' | 'draft' | number

/**
 * One checklist as a file: the current revision, or with `history` the earlier ones too. A draft beside
 * a released revision is a file of its own (`draft`), as it is not to be used yet.
 */
export function checklistFile(c: Checklist, what: FileContent, logo?: string): AppData {
  const { id, print } = c
  const base = { id, ...(print && { print }) }
  if (typeof what === 'number') {
    const r = findRevision(c, what)
    return { checklists: [{ ...base, ...(r === c ? contentOf(c) : r) }], logo }
  }
  if (what === 'draft' && c.draft) return { checklists: [{ ...base, ...c.draft }], logo }
  return { checklists: [{ ...base, ...contentOf(c), ...(what === 'history' && c.history && { history: c.history }) }], logo }
}

/** One checklist to export, and which of its revisions. */
export interface ExportPick { checklist: Checklist; what: FileContent }

/** Several checklists in one file, each with its own choice of revisions. */
export const checklistsFile = (picks: ExportPick[], logo?: string): AppData =>
  ({ checklists: picks.flatMap(({ checklist, what }) => checklistFile(checklist, what).checklists), logo })

/** Name of an exported file: the title if it has one checklist, else a common name with the date. */
export function exportFilename(picks: ExportPick[], when = new Date()): string {
  if (picks.length !== 1) return `uav-checklists-${when.toISOString().slice(0, 10)}.json`
  const [{ checklist, what }] = picks
  // An earlier version is named by its number, so it isn't taken for the current one.
  return safeFilename(checklistFile(checklist, what).checklists[0].title + (typeof what === 'number' ? ` v${what}` : ''))
}

/** Fields always in this order, so a file changes only where the checklist did (it can be kept in git). */
const FIELD_ORDER = [
  'id', 'kind', 'schemaVersion', 'exportedAt', 'logo', 'logoChoices', 'checklists',
  'title', 'aircraft', 'safetyClass', 'description', 'effectivity', 'revision', 'revisionDate', 'revisionDatePinned', 'status', 'changeNote', 'updatedAt', 'print',
  'style', 'type', 'indent', 'text', 'expected', 'sections', 'items', 'draft', 'history',
]
const place = (k: string) => (FIELD_ORDER.indexOf(k) + 1 || FIELD_ORDER.length + 1)
export const fileText = (file: ChecklistFile): string =>
  JSON.stringify(file, (_, v: unknown) =>
    typeof v === 'object' && v !== null && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => place(a) - place(b)))
      : v, 2) + '\n'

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

/** What only the user can decide during an import. Each rejects if the import is cancelled. */
export interface ImportQuestions {
  draft: (m: Merge) => Promise<Merge>
  version: (c: Conflict) => Promise<ConflictChoice>
}

export interface ImportPlan {
  /** The app's checklists after the import, in a new list so the caller can put it in place in one step. */
  checklists: Checklist[]
  /** What it does, one line each. */
  notes: string[]
}

/**
 * Works out what an import does, changing nothing. A checklist the app already has gets the revisions it
 * lacks (revision.ts, mergeRevisions); others are added at the end. Throws if a released revision would be
 * replaced: then nothing in the file is imported. `chooseDraft` is asked when both sides have a draft.
 */
export async function planImport(current: Checklist[], imported: Checklist[], ask: ImportQuestions): Promise<ImportPlan> {
  const checklists = [...current]
  const notes: string[] = []
  let added = 0
  let same = 0
  const merges = imported.map((c) => {
    const at = current.findIndex((x) => x.id === c.id)
    return { c, at, m: at < 0 ? undefined : mergeRevisions(current[at], c) } // all checked before any question
  })
  for (const { c, at, m } of merges) {
    if (!m) {
      checklists.push(c)
      added++
      continue
    }
    // With the choice made, only the drafts can be left to ask about.
    const merged = m.conflict ? mergeRevisions(current[at], c, await ask.version(m.conflict)) : m
    const done = merged.otherDraft ? await ask.draft(merged) : merged
    checklists[at] = done.checklist
    if (done.notes.length) notes.push(`“${plainText(done.checklist.title)}”: ${done.notes.join('; ')}.`)
    else same++
  }
  if (added) notes.push(`${added === 1 ? '1 checklist' : `${added} checklists`} added.`)
  if (same) notes.push(`${same === 1 ? '1 checklist was' : `${same} checklists were`} already here, unchanged.`)
  return { checklists, notes }
}

/** Triggers a download in the browser. No network involved. */
export function download(data: AppData, filename: string, exportedAt?: string): void {
  downloadText(fileText({ ...toFile(data), exportedAt }), filename)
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
