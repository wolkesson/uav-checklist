import { describe, expect, it } from 'vitest'
import { LocalStorageRepository, STORAGE_KEY, isQuotaError, lastBackup, markBackedUp } from './storage'
import { Persistence, type PersistStatus } from './persistence'
import { newChecklist, SCHEMA_VERSION, type Checklist } from './model'
import { deleteEarlier, release, startNewDraft } from './revision'
import { backupFilename, parseFile, toFile } from './io'

/** In-memory Storage; `quota` (characters) makes setItem fail like a full browser storage. */
class MemoryStorage implements Storage {
  data = new Map<string, string>()
  constructor(public quota = Infinity) {}
  get length() { return this.data.size }
  key(i: number) { return [...this.data.keys()][i] ?? null }
  getItem(k: string) { return this.data.get(k) ?? null }
  setItem(k: string, v: string) {
    if (v.length > this.quota) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' })
    this.data.set(k, v)
  }
  removeItem(k: string) { this.data.delete(k) }
  clear() { this.data.clear() }
}
const blocked = (): Storage => { throw Object.assign(new Error('denied'), { name: 'SecurityError' }) }

const saved = (checklists: Checklist[], schemaVersion = SCHEMA_VERSION) =>
  JSON.stringify({ schemaVersion, checklists })

describe('LocalStorageRepository', () => {
  it('round-trips checklists', () => {
    const s = new MemoryStorage()
    const repo = new LocalStorageRepository(() => s)
    const c = newChecklist('A')
    expect(repo.save({ checklists: [c] })).toEqual({ ok: true })
    expect(repo.load()).toEqual({ ok: true, checklists: [c] })
  })
  it('loads nothing saved as an empty list', () => {
    expect(new LocalStorageRepository(() => new MemoryStorage()).load()).toEqual({ ok: true, checklists: [] })
  })
  it('round-trips the logo and the logos still to choose from', () => {
    const s = new MemoryStorage()
    const repo = new LocalStorageRepository(() => s)
    const data = { checklists: [newChecklist('A')], logo: 'data:x', logoChoices: [{ logo: 'data:y', usedBy: ['B'] }] }
    repo.save(data)
    expect(repo.load()).toEqual({ ok: true, ...data })
  })
  it('reports corrupt data and hands back the raw text', () => {
    const s = new MemoryStorage()
    s.setItem(STORAGE_KEY, '{"schemaVersion":7,"checkl')
    const r = new LocalStorageRepository(() => s).load()
    expect(r).toMatchObject({ ok: false, reason: 'corrupt', raw: '{"schemaVersion":7,"checkl' })
  })
  it('reports data without a checklist list as corrupt', () => {
    const s = new MemoryStorage()
    s.setItem(STORAGE_KEY, '"just a string"')
    expect(new LocalStorageRepository(() => s).load()).toMatchObject({ ok: false, reason: 'corrupt' })
    s.setItem(STORAGE_KEY, '{"schemaVersion":7}')
    expect(new LocalStorageRepository(() => s).load()).toMatchObject({ ok: false, reason: 'corrupt' })
  })
  it('reports data saved by a newer app version instead of dropping it', () => {
    const s = new MemoryStorage()
    const raw = saved([newChecklist('Future')], SCHEMA_VERSION + 1)
    s.setItem(STORAGE_KEY, raw)
    expect(new LocalStorageRepository(() => s).load()).toMatchObject({ ok: false, reason: 'newer', raw })
  })
  it('still migrates data saved by older versions', () => {
    const s = new MemoryStorage()
    s.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 1, checklists: [
      { id: 'a', title: 'Old', revision: 1, updatedAt: '', sections: [{ id: 's', title: 'S', items: [{ id: 'i', kind: 'check', text: 'X' }] }] },
    ] }))
    const r = new LocalStorageRepository(() => s).load()
    expect(r.ok && r.checklists[0].title).toBe('Old')
  })
  it('reports a full storage instead of throwing', () => {
    const repo = new LocalStorageRepository(() => new MemoryStorage(10))
    expect(repo.save({ checklists: [newChecklist('A')] })).toMatchObject({ ok: false, reason: 'quota' })
  })
  it('handles a browser that blocks storage', () => {
    const repo = new LocalStorageRepository(blocked)
    expect(repo.load()).toEqual({ ok: true, checklists: [] })
    expect(repo.save({ checklists: [] })).toMatchObject({ ok: false, reason: 'unavailable' })
  })
  it('recognises quota errors from different browsers', () => {
    expect(isQuotaError(Object.assign(new Error(''), { name: 'QuotaExceededError' }))).toBe(true)
    expect(isQuotaError(Object.assign(new Error(''), { name: 'NS_ERROR_DOM_QUOTA_REACHED' }))).toBe(true)
    expect(isQuotaError(Object.assign(new Error(''), { code: 22 }))).toBe(true)
    expect(isQuotaError(new Error('other'))).toBe(false)
    expect(isQuotaError('QuotaExceededError')).toBe(false)
  })
})

describe('Persistence: never overwrite what could not be loaded', () => {
  const setup = (s: MemoryStorage | (() => Storage)) => {
    const statuses: PersistStatus[] = []
    const p = new Persistence(new LocalStorageRepository(typeof s === 'function' ? s : () => s), (st) => statuses.push(st))
    return { p, statuses }
  }
  const sample = () => ({ checklists: [newChecklist('Sample')] })

  it('starts with the sample only when nothing was saved', () => {
    const s = new MemoryStorage()
    expect(setup(s).p.start(sample).checklists[0].title).toBe('Sample')
    s.setItem(STORAGE_KEY, saved([newChecklist('Mine')]))
    expect(setup(s).p.start(sample).checklists[0].title).toBe('Mine')
  })

  for (const [name, raw] of [
    ['corrupt data', '{not json'],
    ['data from a newer version', saved([newChecklist('Future')], SCHEMA_VERSION + 1)],
  ]) {
    it(`keeps ${name} untouched until the user starts over`, () => {
      const s = new MemoryStorage()
      s.setItem(STORAGE_KEY, raw)
      const { p, statuses } = setup(s)
      expect(p.start(sample)).toEqual({ checklists: [] }) // not the sample: that would be saved over the data
      expect(statuses.at(-1)?.unreadable?.raw).toBe(raw)
      p.save({ checklists: [newChecklist('New')] })
      expect(s.getItem(STORAGE_KEY)).toBe(raw)
      const fresh = [newChecklist('Fresh')]
      p.discardUnreadable({ checklists: fresh })
      expect(statuses.at(-1)?.unreadable).toBeNull()
      expect(JSON.parse(s.getItem(STORAGE_KEY)!).checklists).toEqual(fresh)
    })
  }

  it('keeps the logo when every checklist was deleted', () => {
    const s = new MemoryStorage()
    s.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: SCHEMA_VERSION, logo: 'data:x', checklists: [] }))
    expect(setup(s).p.start(sample)).toMatchObject({ logo: 'data:x', checklists: [{ title: 'Sample' }] })
  })

  it('reports a failed save and clears it when saving works again', () => {
    const s = new MemoryStorage(Infinity)
    const { p, statuses } = setup(s)
    p.start(sample)
    s.quota = 10
    p.save({ checklists: [newChecklist('Too big')] })
    expect(p.status.saveError?.reason).toBe('quota')
    const reports = statuses.length
    p.save({ checklists: [newChecklist('Still too big')] })
    expect(statuses.length).toBe(reports) // reported once, not on every keystroke
    s.quota = Infinity
    p.save({ checklists: [newChecklist('Fits')] })
    expect(p.status.saveError).toBeNull()
  })

  it('a release that does not fit keeps every version: what was saved stays, and the user makes room', () => {
    const s = new MemoryStorage()
    const { p } = setup(s)
    p.start(sample)
    const c = newChecklist('A')
    release(c) // v1
    startNewDraft(c)
    release(c) // v2
    p.save({ checklists: [c] })
    const before = s.getItem(STORAGE_KEY)!
    s.quota = before.length + 50
    startNewDraft(c)
    release(c) // v3
    p.save({ checklists: [c] })
    expect(p.status.saveError?.reason).toBe('quota')
    expect(s.getItem(STORAGE_KEY)).toBe(before)
    expect(c.history!.map((r) => r.revision)).toEqual([2, 1])
    expect(parseFile(JSON.stringify(toFile({ checklists: [c] }))).checklists).toEqual([c]) // the backup the warning offers
    deleteEarlier(c, 1)
    p.save({ checklists: [c] })
    expect(p.status.saveError).toBeNull()
    expect(new LocalStorageRepository(() => s).load()).toEqual({ ok: true, checklists: [c] })
  })

  it('reports blocked storage on the first save', () => {
    const { p } = setup(blocked)
    expect(p.start(sample).checklists[0].title).toBe('Sample')
    p.save({ checklists: [] })
    expect(p.status.saveError?.reason).toBe('unavailable')
  })
})

describe('backup of all checklists', () => {
  it('is restored by Import, every checklist included', () => {
    const all = [newChecklist('A'), newChecklist('B'), newChecklist('C')]
    expect(parseFile(JSON.stringify(toFile({ checklists: all }))).checklists).toEqual(all)
  })
  it('is named by date', () => {
    expect(backupFilename(new Date('2026-12-20T10:00:00Z'))).toBe('uav-checklists-backup-2026-12-20.json')
  })
  it('remembers when it was made, apart from the checklists', () => {
    const s = new MemoryStorage()
    expect(lastBackup(() => s)).toBeNull()
    markBackedUp(new Date('2026-12-20T10:00:00Z'), () => s)
    expect(lastBackup(() => s)).toBe('2026-12-20T10:00:00.000Z')
    expect(s.getItem(STORAGE_KEY)).toBeNull()
    expect(() => markBackedUp(new Date(), blocked)).not.toThrow()
  })
})
