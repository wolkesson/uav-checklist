/**
 * Checklist data model. This is the contract for storage and for import/export
 * files, so changes must bump SCHEMA_VERSION and add a migration in migrate().
 */
export const SCHEMA_VERSION = 7
export const FILE_KIND = 'uav-checklist'

/**
 * - check: a step that gets a tick box when the checklist is run
 * - note: information to read, no tick box (e.g. limits, abort criteria)
 * ('value' is reserved and not used yet.)
 */
export type ItemKind = 'check' | 'note' | 'value'

export interface ChecklistItem {
  id: string
  kind: ItemKind
  /** What to check, e.g. "Propellers secure". */
  text: string
  /** Expected answer, e.g. "CHECKED" or "> 80 %". */
  expected?: string
  /**
   * Variant of the row; absent = normal. Which ones apply depends on `kind`:
   * - check: subitem (indented under the item above, moves with it), critical (must never be
   *   skipped) or await (hold for a response, e.g. "GNSS 3D fix"; italic and centred when printed)
   * - note: warning (yellow row, e.g. a limit) or abort (red row, e.g. "ON ABORT ... LAND")
   */
  type?: 'subitem' | 'critical' | 'await' | 'warning' | 'abort'
}

/** The one choice in the editor's "Item type" dropdown: kind and variant together. */
export type ItemType = 'normal' | 'subitem' | 'critical' | 'await' | 'note' | 'warning' | 'abort'
export const ITEM_TYPE_GROUPS: { label: string; types: { value: ItemType; label: string }[] }[] = [
  { label: 'Check item', types: [
    { value: 'normal', label: 'Normal' },
    { value: 'subitem', label: 'Subitem' },
    { value: 'critical', label: 'Critical' },
    { value: 'await', label: 'Await' },
  ] },
  { label: 'Note (no tick box)', types: [
    { value: 'note', label: 'Note' },
    { value: 'warning', label: 'Warning' },
    { value: 'abort', label: 'Abort' },
  ] },
]
const CHECK_TYPES: ItemType[] = ['subitem', 'critical', 'await']
const NOTE_TYPES: ItemType[] = ['note', 'warning', 'abort']
export const itemType = (i: ChecklistItem): ItemType =>
  i.kind === 'note' ? (i.type === 'warning' || i.type === 'abort' ? i.type : 'note')
    : i.type && CHECK_TYPES.includes(i.type) ? i.type : 'normal'
/** Sets kind and variant from one dropdown choice. */
export function setItemType(i: ChecklistItem, t: ItemType) {
  i.kind = NOTE_TYPES.includes(t) ? 'note' : 'check'
  const type = t === 'normal' || t === 'note' ? undefined : t
  if (type) i.type = type
  else delete i.type
}
export const isSubitem = (i: ChecklistItem) => i.type === 'subitem'

/**
 * Box style used when printing (and the section colour on screen). The value 'info' is the blue
 * box (kept for old files). Colours follow the common convention (docs/ui-guidelines.md):
 * - normal: black box
 * - info: blue = information (e.g. first flight of the day)
 * - green: green = normal / go
 * - emergency: red = emergency
 * - notes: no box and no tick boxes, for reference text such as performance figures
 * (Yellow = warning / caution is a row type, see ChecklistItem.type.)
 */
export type SectionStyle = 'normal' | 'info' | 'green' | 'emergency' | 'notes'
export const SECTION_STYLES: { value: SectionStyle; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'info', label: 'Blue · information' },
  { value: 'green', label: 'Green · go' },
  { value: 'emergency', label: 'Red · emergency' },
  { value: 'notes', label: 'Notes' },
]

/** Whether the item is a step that gets a tick box when the checklist is run. */
export const isStep = (s: ChecklistSection, i: ChecklistItem) => s.style !== 'notes' && i.kind !== 'note'

export type PaperSize = 'A5' | 'A4' | 'Letter'
export const PAPER_SIZES: Record<PaperSize, { width: number; height: number }> = {
  A5: { width: 148, height: 210 },
  A4: { width: 210, height: 297 },
  Letter: { width: 215.9, height: 279.4 },
}

export interface PrintSettings {
  paper: PaperSize
  columns: 1 | 2
}
export const DEFAULT_PRINT: PrintSettings = { paper: 'A5', columns: 2 }

export interface ChecklistSection {
  id: string
  /** Phase name, e.g. "Pre-flight", "Before takeoff", "Post-flight". */
  title: string
  style?: SectionStyle
  items: ChecklistItem[]
}

export interface Checklist {
  id: string
  title: string
  /** Aircraft / platform the list applies to. */
  aircraft?: string
  description?: string
  revision: number
  /**
   * Date shown next to the revision in the printed header, YYYY-MM-DD. Set automatically:
   * a draft's date follows its edits; releasing fixes it to the release day.
   */
  revisionDate?: string
  /**
   * Draft: editable work in progress, marked DRAFT when printed.
   * Released: locked; changes need a new draft (next revision). See revision.ts.
   */
  status?: 'draft' | 'released'
  /** The date was set by hand: it no longer follows edits and is kept on release. */
  revisionDatePinned?: boolean
  /** Footer text on every printed page, e.g. aircraft and app versions it applies to. */
  effectivity?: string
  /**
   * Company logo for the printed header, as an SVG or PNG data URL (other uploads become PNG).
   * Travels with exported files.
   */
  logo?: string
  print?: PrintSettings
  updatedAt: string
  sections: ChecklistSection[]
}

/** Envelope used for exported files. */
export interface ChecklistFile {
  kind: typeof FILE_KIND
  schemaVersion: number
  exportedAt: string
  checklists: Checklist[]
}

export const newId = (): string =>
  globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)

export const newItem = (text = ''): ChecklistItem => ({ id: newId(), kind: 'check', text, expected: '' })

export const newSection = (title = 'New section'): ChecklistSection => ({ id: newId(), title, items: [newItem()] })

export const newChecklist = (title = 'New checklist'): Checklist => ({
  id: newId(),
  title,
  aircraft: '',
  description: '',
  revision: 1,
  revisionDate: new Date().toISOString().slice(0, 10),
  status: 'draft',
  effectivity: '',
  print: { ...DEFAULT_PRINT },
  updatedAt: new Date().toISOString(),
  sections: [newSection('Pre-flight')],
})

/** Throws a readable error if `value` is not a valid checklist. */
export function assertChecklist(value: unknown): asserts value is Checklist {
  const c = value as Checklist
  if (!c || typeof c !== 'object') throw new Error('Checklist is not an object')
  if (typeof c.id !== 'string' || typeof c.title !== 'string') throw new Error('Checklist needs id and title')
  if (!Array.isArray(c.sections)) throw new Error(`Checklist "${c.title}" has no sections`)
  for (const s of c.sections) {
    if (typeof s.title !== 'string' || !Array.isArray(s.items)) throw new Error(`Bad section in "${c.title}"`)
    for (const i of s.items) {
      if (typeof i.id !== 'string' || typeof i.text !== 'string') throw new Error(`Bad item in "${c.title}"`)
    }
  }
}

/** Upgrades data from older schema versions. Add a step per version bump. */
export function migrate(data: { schemaVersion: number; checklists: unknown[] }): Checklist[] {
  if (data.schemaVersion > SCHEMA_VERSION) {
    throw new Error(`File is from a newer app version (schema ${data.schemaVersion}). Update the app.`)
  }
  // v1 -> v2 only added optional fields (style, level, critical, highlight, revisionDate,
  // effectivity, logo, print), so v1 data is already valid v2 data.
  if (data.schemaVersion < 3) data.checklists.forEach(itemFlagsToType)
  // v3 -> v4: checklists get a status; existing ones count as released (locked until a new draft).
  if (data.schemaVersion < 4) {
    for (const c of data.checklists as { status?: string; revisionDate?: string; updatedAt?: string }[]) {
      c.status ??= 'released'
      // A released version needs a date; use the last change if none was set.
      if (!c.revisionDate && c.updatedAt) c.revisionDate = c.updatedAt.slice(0, 10)
    }
  }
  // v4 -> v5: new section styles 'green' and 'notes' and the note item kind. Abort rows were
  // check items with a tick box; they are now notes (information, not a step).
  if (data.schemaVersion < 5) {
    for (const c of data.checklists as { sections?: { items?: { kind?: string; type?: string }[] }[] }[]) {
      for (const s of c.sections ?? []) for (const i of s.items ?? []) if (i.type === 'abort') i.kind = 'note'
    }
  }
  // v5 -> v6: `logo` may now also be an SVG data URL. No change to old data; the bump makes
  // older app versions (whose Word export cannot handle SVG) refuse newer files with a clear message.
  // v6 -> v7: the item type 'bullet' is renamed 'subitem' (and the new check type 'await' added).
  if (data.schemaVersion < 7) {
    for (const c of data.checklists as { sections?: { items?: { type?: string }[] }[] }[]) {
      for (const s of c.sections ?? []) for (const i of s.items ?? []) if (i.type === 'bullet') i.type = 'subitem'
    }
  }
  data.checklists.forEach(assertChecklist)
  return data.checklists as Checklist[]
}

/**
 * v2 -> v3: the separate flags `level`, `critical` and `highlight` become one `type`.
 * An item can only be one kind; if old data had several, abort wins, then critical, then bullet.
 */
function itemFlagsToType(checklist: unknown) {
  for (const section of (checklist as { sections?: { items?: Record<string, unknown>[] }[] }).sections ?? []) {
    for (const item of section.items ?? []) {
      const type = item.highlight === 'abort' ? 'abort' : item.critical ? 'critical' : item.level === 1 ? 'bullet' : undefined
      delete item.highlight
      delete item.critical
      delete item.level
      if (type) item.type = type
    }
  }
}
