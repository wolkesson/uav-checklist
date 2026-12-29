/**
 * Checklist data model. This is the contract for storage and for import/export
 * files, so changes must bump SCHEMA_VERSION and add a migration in upgrade()
 * and a check for imported files in import.ts.
 */
export const SCHEMA_VERSION = 10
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
   * What the row means; absent = plain Check or Note. The look follows the meaning
   * (docs/brand.md, "Item types"), using the usual aviation terms:
   * - check: critical = must never be skipped (bold red)
   * - note:  caution = risk of damage, e.g. a limit (yellow)
   *          warning = risk of injury or loss of the aircraft (red)
   *          abort   = what to do to abort, e.g. a take-off or landing; one action or a
   *                    reference to another checklist (solid red-orange)
   */
  type?: 'critical' | 'caution' | 'warning' | 'abort'
  /**
   * 1 = indented under the row above (shown with a bullet) and moved together with it.
   * Layout only, independent of the type.
   */
  indent?: 1
}

/** The one choice in the editor's "Item type" dropdown: kind and type together. */
export type ItemType = 'check' | 'critical' | 'note' | 'caution' | 'warning' | 'abort'
export const ITEM_TYPE_GROUPS: { label: string; types: { value: ItemType; label: string }[] }[] = [
  { label: 'Check item', types: [
    { value: 'check', label: 'Check' },
    { value: 'critical', label: 'Critical' },
  ] },
  { label: 'Note (no tick box)', types: [
    { value: 'note', label: 'Note' },
    { value: 'caution', label: 'Caution' },
    { value: 'warning', label: 'Warning' },
    { value: 'abort', label: 'Abort' },
  ] },
]
const NOTE_TYPES: ItemType[] = ['note', 'caution', 'warning', 'abort']
export const itemType = (i: ChecklistItem): ItemType =>
  i.kind === 'note'
    ? (i.type === 'caution' || i.type === 'warning' || i.type === 'abort' ? i.type : 'note')
    : i.type === 'critical' ? 'critical' : 'check'
/** Sets kind and type from one dropdown choice. The indent is left as it is. */
export function setItemType(i: ChecklistItem, t: ItemType) {
  i.kind = NOTE_TYPES.includes(t) ? 'note' : 'check'
  if (t === 'check' || t === 'note') delete i.type
  else i.type = t
}
/** Indented under the row above (a bullet). */
export const isBullet = (i: ChecklistItem) => i.indent === 1
export function setIndent(i: ChecklistItem, on: boolean) {
  if (on) i.indent = 1
  else delete i.indent
}

/**
 * Box style used when printing (and the section colour on screen). The stored values 'info' and
 * 'green' are kept for old files; the dropdown shows the meaning and the colour square shows the
 * colour (docs/ui-guidelines.md):
 * - normal: black box, done every time
 * - info: blue = conditional, done only when needed (e.g. first flight of the day)
 * - green: green = procedure for a task (e.g. bind, update firmware, change frequency)
 * - emergency: red = emergency
 * - notes: no box and no tick boxes, for reference text such as performance figures
 * (Yellow = warning / caution is a row type, see ChecklistItem.type.)
 */
export type SectionStyle = 'normal' | 'info' | 'green' | 'emergency' | 'notes'
export const SECTION_STYLES: { value: SectionStyle; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'info', label: 'Conditional' },
  { value: 'green', label: 'Procedure' },
  { value: 'emergency', label: 'Emergency' },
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

/** The content of one revision of a checklist: what a draft changes and a release locks. */
export interface Revision {
  title: string
  /** Aircraft / platform the list applies to. */
  aircraft?: string
  description?: string
  revision: number
  /**
   * Date of the revision, printed in the footer, YYYY-MM-DD. Set automatically:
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
  /** Safety classification of the aircraft, e.g. "K2" (similar to the C classes of commercial drones). Printed; plain text. */
  safetyClass?: string
  /** What changed in this revision, written when it was released (optional). */
  changeNote?: string
  updatedAt: string
  sections: ChecklistSection[]
}

/**
 * A checklist: its current revision, which is run and printed, with the rest beside it (revision.ts,
 * ADR 0009). The current revision is the latest released one, or a draft if none has been released.
 */
export interface Checklist extends Revision {
  id: string
  /** How it is printed: the same for every revision, and not locked by a release. */
  print?: PrintSettings
  /** The next revision being prepared, if any. Its number is higher than the current one's. */
  draft?: Revision
  /** Earlier released revisions, newest first. Never changed. */
  history?: Revision[]
}

/** One revision to print (revision.ts, printable). */
export type PrintableChecklist = Checklist & {
  superseded?: boolean
  /** Ids of what gets a change bar (changes.ts, withMarks). */
  marks?: { items: string[]; sections: string[] }
}

/** A logo to choose from, and the titles of the checklists it came with. */
export interface LogoChoice { logo: string; usedBy: string[] }

/** Everything the app stores (ADR 0008: one logo for the whole app, not one per checklist). */
export interface AppData {
  checklists: Checklist[]
  /**
   * The organisation's logo for the printed header of every checklist, as an SVG, PNG or JPEG data URL.
   * Travels with exported files.
   */
  logo?: string
  /**
   * Set while the user still has to choose one logo: the other logos found in older data or in an
   * imported file. Kept (and backed up) until then, so no logo is lost without the user's choice.
   */
  logoChoices?: LogoChoice[]
}

/** Envelope used for exported files. */
export interface ChecklistFile extends AppData {
  kind: typeof FILE_KIND
  schemaVersion: number
  /** Backups only: a checklist file changes only when the checklist does, which suits version control. */
  exportedAt?: string
}

/** Data of any schema version, before it is upgraded and checked. */
export interface RawData { schemaVersion: number; checklists: unknown[]; logo?: unknown; logoChoices?: unknown }

export const newId = (): string =>
  globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)

export const newItem = (text = ''): ChecklistItem => ({ id: newId(), kind: 'check', text, expected: '' })

export const newSection = (title = ''): ChecklistSection => ({ id: newId(), title, items: [newItem()] })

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
  assertSections(c)
  if (c.history !== undefined && !Array.isArray(c.history)) throw new Error(`Bad history in "${c.title}"`)
  for (const r of [...(c.draft === undefined ? [] : [c.draft]), ...(c.history ?? [])]) {
    if (!r || typeof r !== 'object' || typeof r.title !== 'string') throw new Error(`Bad revision of "${c.title}"`)
    assertSections(r)
  }
}

function assertSections(c: Revision) {
  if (!Array.isArray(c.sections)) throw new Error(`Checklist "${c.title}" has no sections`)
  for (const s of c.sections) {
    if (typeof s.title !== 'string' || !Array.isArray(s.items)) throw new Error(`Bad section in "${c.title}"`)
    for (const i of s.items) {
      if (typeof i.id !== 'string' || typeof i.text !== 'string') throw new Error(`Bad item in "${c.title}"`)
    }
  }
}

/**
 * Loads data of any schema version: upgrades it, then makes only the basic checks in assertChecklist().
 * Used for checklists saved in this browser, which must never be refused for a detail. Imported files
 * are untrusted and get the full validation in import.ts instead. Don't make this one stricter.
 */
export function migrate(data: RawData): AppData {
  upgrade(data)
  data.checklists.forEach(assertChecklist)
  const out: AppData = { checklists: data.checklists as Checklist[] }
  if (typeof data.logo === 'string' && data.logo) out.logo = data.logo
  const choices = (Array.isArray(data.logoChoices) ? data.logoChoices : []) as LogoChoice[]
  const usable = choices.filter((x) => typeof x?.logo === 'string' && Array.isArray(x.usedBy))
  if (usable.length) out.logoChoices = usable
  return out
}

/** Upgrades data from older schema versions, in place. Add a step per version bump. */
export function upgrade(data: RawData): void {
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
  // v6 -> v7: indenting is separate from the type (type 'bullet' becomes indent: 1), and the
  // yellow note is called Caution (aviation term); Warning is now the red note.
  if (data.schemaVersion < 7) {
    for (const c of data.checklists as { sections?: { items?: Record<string, unknown>[] }[] }[]) {
      for (const s of c.sections ?? []) {
        for (const i of s.items ?? []) {
          if (i.type === 'bullet') { delete i.type; i.indent = 1 }
          else if (i.kind === 'note' && i.type === 'warning') i.type = 'caution'
        }
      }
    }
  }
  // v7 -> v8: one logo for the whole app instead of one per checklist. If the checklists had
  // different logos, the user chooses; until then printouts have none.
  if (data.schemaVersion < 8) {
    const logos = takeLogos(data.checklists)
    if (logos.length === 1) data.logo = logos[0].logo
    else if (logos.length > 1) data.logoChoices = logos
  }
  // v8 -> v9: optional draft, history and changeNote beside the current revision. No change to old data;
  // the bump makes older app versions refuse files whose history or draft they would lose.
  // v9 -> v10: optional `safetyClass`. No change to old data; the bump makes older app
  // versions refuse newer files, as they would drop the class without saying so.
}

/** Removes the logos from the checklists and returns the different ones, with who used them. */
function takeLogos(checklists: unknown[]): LogoChoice[] {
  const byLogo = new Map<string, string[]>()
  for (const c of checklists as ({ logo?: unknown; title?: unknown } | null)[]) {
    if (typeof c !== 'object' || c === null) continue
    if (typeof c.logo === 'string' && c.logo && !isSampleLogo(c.logo)) {
      byLogo.set(c.logo, [...(byLogo.get(c.logo) ?? []), String(c.title ?? '')])
    }
    delete c.logo
  }
  return [...byLogo].map(([logo, usedBy]) => ({ logo, usedBy }))
}

/** The placeholder ("LOGO" in a dashed frame) the sample checklist had before v8. It is nobody's logo. */
function isSampleLogo(logo: string): boolean {
  if (logo.length > 1000 || !logo.startsWith('data:image/svg+xml;base64,')) return false
  try {
    const svg = atob(logo.slice(logo.indexOf(',') + 1))
    return svg.includes('stroke-dasharray="12 8"') && svg.includes('>LOGO</text>')
  } catch {
    return false
  }
}

/**
 * The app's logo after importing a file. The user's logo is never replaced without asking: another logo
 * becomes a choice. Only an app without a logo takes the file's (e.g. a backup restored on a new device).
 */
export function mergeLogos(current: Omit<AppData, 'checklists'>, file: AppData): Omit<AppData, 'checklists'> {
  const incoming: LogoChoice[] = [
    ...(file.logo ? [{ logo: file.logo, usedBy: file.checklists.map((c) => c.title) }] : []),
    ...(file.logoChoices ?? []),
  ].filter((x) => x.logo !== current.logo)
  if (!incoming.length) return current
  if (!current.logo && !current.logoChoices && incoming.length === 1) return { logo: incoming[0].logo }
  const choices = (current.logoChoices ?? []).map((x) => ({ ...x }))
  for (const x of incoming) {
    const same = choices.find((y) => y.logo === x.logo)
    if (same) same.usedBy = [...new Set([...same.usedBy, ...x.usedBy])]
    else choices.push(x)
  }
  return { logo: current.logo, logoChoices: choices }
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
      // An indented critical/abort row keeps its indent (since v7 indent is separate from type).
      if (item.level === 1 && type !== 'bullet') item.indent = 1
      delete item.level
      if (type) item.type = type
    }
  }
}
