/**
 * Validation of imported checklist files. A file can come from anywhere (it is how checklists cross
 * an air gap), so everything in it is checked against the data model (model.ts) before any of it is used:
 * the whole file is accepted, or an error says which checklist is wrong and why.
 *
 * Not used for checklists saved in this browser: those load through migrate(), which stays lenient so
 * that data already here is never refused.
 *
 * The result is built from the known fields only. Unknown fields are dropped: they have no meaning to
 * this version (a newer data model has a higher schemaVersion, which is refused), and keeping them
 * would store and pass on unchecked content. They are not an error, because older versions kept them, so
 * a backup may contain some.
 */
import { importedLogo } from './image'
import {
  FILE_KIND, PAPER_SIZES, SCHEMA_VERSION, SECTION_STYLES, upgrade,
  type AppData, type Checklist, type ChecklistItem, type ChecklistSection, type ItemKind, type LogoChoice, type PaperSize, type PrintSettings, type RawData, type Revision, type SectionStyle,
} from './model'

/**
 * Far above what the app can hold, so a real backup always fits; they stop files made to hang the
 * browser. The browser's storage takes about 5 million characters. That is at most some 16 MB as a
 * backup file, 21 000 empty checklists, 77 000 empty sections or 62 000 empty items (import.test.ts).
 */
export const LIMITS = {
  fileBytes: 50 * 1024 * 1024,
  checklists: 30_000,
  /** Drafts and earlier revisions, in the whole file. */
  revisions: 100_000,
  /** In the whole file. */
  sections: 100_000,
  /** In the whole file. */
  items: 100_000,
}

type Obj = Record<string, unknown>
const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

/** A value as shown in an error: short, whatever it is. */
function show(v: unknown): string {
  if (v === undefined) return 'missing'
  if (Array.isArray(v)) return 'a list'
  if (isObject(v)) return 'an object'
  const s = typeof v === 'string' ? `"${v.length > 40 ? v.slice(0, 40) + '…' : v}"` : String(v)
  return s
}

/** Checks one field and returns the value to keep; `undefined` leaves the field out. Throws what is wrong. */
type Field<T> = (value: unknown, where: string, name: string) => T
/** One entry per field of the model, so a field added to the model without a check does not compile. */
type Fields<T> = { [K in keyof Required<T>]: Field<T[K]> }

const bad = (where: string, name: string, expected: string, value: unknown): Error =>
  new Error(`${where}: "${name}" must be ${expected}, but is ${show(value)}.`)

const text: Field<string> = (v, where, name) => {
  if (typeof v !== 'string') throw bad(where, name, 'text', v)
  return v
}
const optional = <T>(field: Field<T>): Field<T | undefined> => (v, where, name) =>
  v === undefined ? undefined : field(v, where, name)

const oneOf = <T extends string | number>(...values: T[]): Field<T> => (v, where, name) => {
  if (!values.includes(v as T)) throw bad(where, name, values.length === 1 ? `${values[0]}` : `one of ${values.join(', ')}`, v)
  return v as T
}
const flag: Field<boolean> = (v, where, name) => {
  if (typeof v !== 'boolean') throw bad(where, name, 'true or false', v)
  return v
}

/**
 * Ids are used as keys, for example for the ticks of a run. Names every object already has, such as
 * "constructor", would make an item look ticked from the start.
 */
const id: Field<string> = (v, where, name) => {
  if (typeof v !== 'string' || !v.trim()) throw bad(where, name, 'a text that is not empty', v)
  if (v in Object.prototype) throw new Error(`${where}: "${name}" can't be ${show(v)}, a reserved word.`)
  try {
    encodeURIComponent(v) // the id is part of the address (route.ts); broken characters can't be
  } catch {
    throw new Error(`${where}: "${name}" contains invalid characters.`)
  }
  return v
}

/** A date that exists in the calendar, YYYY-MM-DD. */
function isDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s)
}
const date: Field<string | undefined> = (v, where, name) => {
  if (v === '') return undefined // a cleared date field in early versions
  if (typeof v !== 'string' || !isDate(v)) throw bad(where, name, 'a date (YYYY-MM-DD)', v)
  return v
}
const timestamp: Field<string> = (v, where, name) => {
  if (v === undefined || v === '') return '' // only shows when the list was last changed; not known
  const ok = typeof v === 'string' && isDate(v.slice(0, 10)) &&
    /^.{10}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/.test(v) && !Number.isNaN(Date.parse(v))
  if (!ok) throw bad(where, name, 'a date and time (such as 2026-01-31T12:00:00Z)', v)
  return v as string
}

const revision: Field<number> = (v, where, name) => {
  // Early versions saved a cleared version field as null; the app counts that as 0 (startNewDraft).
  if (v === undefined || v === null) return 0
  if (!Number.isSafeInteger(v) || (v as number) < 0) throw bad(where, name, 'a whole number, 0 or more', v)
  return v as number
}

const logo: Field<string> = (v, where, name) => {
  try {
    return importedLogo(text(v, where, name))
  } catch {
    throw new Error(`${where}: the logo can't be used. It must be a PNG, JPEG or SVG image stored in the file.`)
  }
}

/** Reads the known fields of an object; anything else in it is left behind. */
function read<T>(value: unknown, where: string, fields: Fields<T>): T {
  const source = value as Obj
  const out: Obj = {}
  for (const name of Object.keys(fields) as (keyof T & string)[]) {
    const v = fields[name](Object.hasOwn(source, name) ? source[name] : undefined, where, name)
    if (v !== undefined) out[name] = v
  }
  return out as T
}

const PRINT: Fields<PrintSettings> = {
  paper: oneOf(...(Object.keys(PAPER_SIZES) as PaperSize[])),
  columns: oneOf<1 | 2>(1, 2),
}
const print: Field<PrintSettings> = (v, where, name) => {
  if (!isObject(v)) throw bad(where, name, 'print settings', v)
  return read(v, `${where}, print settings`, PRINT)
}

const ITEM: Fields<ChecklistItem> = {
  id,
  kind: oneOf<ItemKind>('check', 'note', 'value'),
  text,
  expected: optional(text),
  type: optional(oneOf<NonNullable<ChecklistItem['type']>>('critical', 'caution', 'warning', 'abort')),
  indent: optional(oneOf<1>(1)),
}

/** Reads a list of things with ids, which must differ within `seen`. */
function readList<T extends { id: string }>(value: unknown, where: string, what: string, seen: Set<string>, readOne: (v: unknown, where: string) => T): T[] {
  return (value as unknown[]).map((v, i) => {
    const at = `${where}, ${what} ${i + 1}`
    const one = readOne(v, at)
    if (seen.has(one.id)) throw new Error(`${at}: the id ${show(one.id)} is used more than once.`)
    seen.add(one.id)
    return one
  })
}

function readItem(v: unknown, where: string): ChecklistItem {
  const item = read(v, where, ITEM)
  // The app would show such a row as a plain check or note, hiding e.g. a warning.
  if (item.type && (item.type === 'critical') === (item.kind === 'note')) {
    throw new Error(`${where}: the type "${item.type}" can't be used for kind "${item.kind}".`)
  }
  return item
}

/** The fields of one revision. `where` names it, e.g. "Checklist 1 ("Quad"), v3". */
function revisionFields(where: string): Fields<Revision> {
  const itemIds = new Set<string>() // unique in the whole checklist: ticks and moves go by item id
  const section: Fields<ChecklistSection> = {
    id,
    title: text,
    style: optional(oneOf<SectionStyle>(...SECTION_STYLES.map((s) => s.value))),
    items: (items, at) => readList(items, at, 'item', itemIds, readItem),
  }
  return {
    title: text,
    aircraft: optional(text),
    description: optional(text),
    revision,
    revisionDate: optional(date),
    status: optional(oneOf<NonNullable<Checklist['status']>>('draft', 'released')),
    revisionDatePinned: optional(flag),
    effectivity: optional(text),
    safetyClass: optional(text),
    changeNote: optional(text),
    updatedAt: timestamp,
    sections: (sections) => readList(sections, where, 'section', new Set(), (s, at) => read(s, at, section)),
  }
}

function readChecklist(v: unknown, where: string): Checklist {
  const c = read<Checklist>(v, where, {
    ...revisionFields(where),
    id,
    print: optional(print),
    draft: optional((d) => read(d, `${where}, draft`, revisionFields(`${where}, draft`))),
    history: optional((list) => (list as unknown[]).map((r, i) => {
      const at = `${where}, earlier revision ${i + 1}`
      return read(r, at, revisionFields(at))
    })),
  })
  // The rules revision.ts keeps: one released revision per number, the current one highest, the draft above it.
  if ((c.draft || c.history) && c.status !== 'released') throw new Error(`${where}: only a released checklist can have a draft or earlier revisions beside it.`)
  if (c.draft && (c.draft.status !== 'draft' || c.draft.revision <= c.revision)) {
    throw new Error(`${where}, draft: must be a draft with a higher version than v${c.revision}.`)
  }
  const numbers = new Set([c.revision])
  for (const [i, r] of (c.history ?? []).entries()) {
    const at = `${where}, earlier revision ${i + 1}`
    if (r.status !== 'released') throw new Error(`${at}: is not released.`)
    if (r.revision > c.revision) throw new Error(`${at}: v${r.revision} is newer than the current version v${c.revision}.`)
    if (numbers.has(r.revision)) throw new Error(`${at}: v${r.revision} is in the file more than once.`)
    numbers.add(r.revision)
  }
  c.history?.sort((a, b) => b.revision - a.revision)
  if (!c.history?.length) delete c.history
  return c
}

/** "Checklist 2 ("Before flight")": by position, as titles can be missing or the same. */
function nameOf(checklist: unknown, i: number): string {
  const title = isObject(checklist) ? checklist.title : undefined
  return `Checklist ${i + 1}` + (typeof title === 'string' && title.trim() ? ` (${show(title)})` : '')
}

/**
 * The shape the upgrade steps rely on (lists of objects, and the change time a missing revision date
 * is taken from), and the limits. Checked first, whatever the schema version. Before v8 each checklist had
 * its own logo: those are checked and cleaned here, so an error can name the checklist.
 */
function checkShape(checklists: unknown[], schemaVersion: number) {
  const tooMany = (what: string, limit: number) => new Error(`File has too many ${what} (the limit is ${limit})`)
  if (checklists.length > LIMITS.checklists) throw tooMany('checklists', LIMITS.checklists)
  let sections = 0
  let items = 0
  let revisions = 0
  const checkRevision = (c: Obj, where: string) => {
    timestamp(c.updatedAt, where, 'updatedAt')
    if (!Array.isArray(c.sections)) throw bad(where, 'sections', 'a list', c.sections)
    if ((sections += c.sections.length) > LIMITS.sections) throw tooMany('sections', LIMITS.sections)
    c.sections.forEach((s: unknown, si) => {
      const at = `${where}, section ${si + 1}`
      if (!isObject(s)) throw new Error(`${at} is not a section.`)
      if (!Array.isArray(s.items)) throw bad(at, 'items', 'a list', s.items)
      if ((items += s.items.length) > LIMITS.items) throw tooMany('items', LIMITS.items)
      s.items.forEach((item: unknown, ii) => {
        if (!isObject(item)) throw new Error(`${at}, item ${ii + 1} is not an item.`)
      })
    })
  }
  checklists.forEach((c, ci) => {
    const where = nameOf(c, ci)
    if (!isObject(c)) throw new Error(`${where} is not a checklist.`)
    if (schemaVersion < 8 && c.logo !== undefined) c.logo = logo(c.logo, where, 'logo')
    checkRevision(c, where)
    if (schemaVersion < 9) {
      // Not fields of these versions, so unknown ones: dropped like any other.
      delete c.draft
      delete c.history
      delete c.changeNote
      return
    }
    const others: [unknown, string][] = []
    if (c.draft !== undefined) others.push([c.draft, `${where}, draft`])
    if (c.history !== undefined) {
      if (!Array.isArray(c.history)) throw bad(where, 'history', 'a list', c.history)
      if (revisions + c.history.length > LIMITS.revisions) throw tooMany('revisions', LIMITS.revisions)
      c.history.forEach((r: unknown, i) => others.push([r, `${where}, earlier revision ${i + 1}`]))
    }
    if ((revisions += others.length) > LIMITS.revisions) throw tooMany('revisions', LIMITS.revisions)
    for (const [r, at] of others) {
      if (!isObject(r)) throw new Error(`${at} is not a revision.`)
      checkRevision(r, at)
    }
  })
}

/** Validates the parsed JSON of a checklist file (any schema version) and returns what is in it. */
export function validateFile(data: unknown): AppData {
  if (!isObject(data) || data.kind !== FILE_KIND || typeof data.schemaVersion !== 'number' || !Array.isArray(data.checklists)) {
    throw new Error('Not a UAV checklist file')
  }
  const { schemaVersion, checklists } = data as unknown as RawData
  if (!Number.isInteger(schemaVersion) || schemaVersion < 1) throw new Error(`File has an unknown schema version (${schemaVersion})`)
  // Before anything else is checked: a newer file may well look wrong to this version.
  if (schemaVersion <= SCHEMA_VERSION) checkShape(checklists, schemaVersion)
  const raw: RawData = schemaVersion < 8 ? { schemaVersion, checklists } : { schemaVersion, checklists, logo: data.logo, logoChoices: data.logoChoices }
  upgrade(raw) // refuses newer versions
  const file: AppData = { checklists: readChecklists(checklists) }
  if (raw.logo !== undefined) file.logo = logo(raw.logo, 'File', 'logo')
  if (raw.logoChoices !== undefined) file.logoChoices = readLogoChoices(raw.logoChoices)
  return file
}

function readLogoChoices(v: unknown): LogoChoice[] {
  if (!Array.isArray(v) || v.length > LIMITS.checklists) throw bad('File', 'logoChoices', 'a list of logos', v)
  return v.map((x, i) => {
    const where = `File, logo choice ${i + 1}`
    if (!isObject(x)) throw new Error(`${where} is not a logo.`)
    return read<LogoChoice>(x, where, {
      logo,
      usedBy: (titles, at, name) => {
        if (!Array.isArray(titles)) throw bad(at, name, 'a list of titles', titles)
        return titles.map((t) => text(t, at, name))
      },
    })
  })
}

function readChecklists(checklists: unknown[]): Checklist[] {
  const seen = new Map<string, number>()
  return checklists.map((v, i) => {
    const where = nameOf(v, i)
    const c = readChecklist(v, where)
    const first = seen.get(c.id)
    if (first !== undefined) throw new Error(`${where}: has the same id as checklist ${first + 1}, so one would replace the other.`)
    seen.set(c.id, i)
    return c
  })
}
