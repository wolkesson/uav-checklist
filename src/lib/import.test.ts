import { describe, expect, it } from 'vitest'
import { LIMITS } from './import'
import { checklistFile, checklistsFile, exportFilename, fileText, parseFile, planImport, readChecklistFile, toFile } from './io'
import type { Merge } from './revision'
import { cleanCss, cleanSvg, svgToDataUrl } from './image'
import { mergeLogos, migrate, newChecklist, newItem, newSection, SCHEMA_VERSION, type Checklist, type Revision } from './model'
import { LocalStorageRepository } from './storage'
import sample from '../../samples/quadcopter-basic.json'

const PNG = 'data:image/png;base64,iVBORw0KGgo='
const JPEG = 'data:image/jpeg;base64,/9j/4AAQ'
const NS = 'xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"'
const svg = (body: string, attrs = '') => `<svg ${NS} width="200" height="50" ${attrs}>${body}</svg>`

/** A checklist that uses every field of the model. */
const full = (id = 'full'): Checklist => ({
  id, title: 'Full', aircraft: 'Quad', description: 'All fields', revision: 3, revisionDate: '2026-02-28',
  status: 'released', revisionDatePinned: true, effectivity: 'App 1.2', safetyClass: 'K2', print: { paper: 'Letter', columns: 1 },
  updatedAt: '2026-02-28T10:00:00.000Z',
  sections: [
    { id: 's1', title: 'Pre-flight', style: 'emergency', items: [
      { id: 'i1', kind: 'check', text: 'Props', expected: 'SECURE', type: 'critical' },
      { id: 'i2', kind: 'note', text: 'Wind', type: 'warning', indent: 1 },
      { id: 'i3', kind: 'value', text: 'Voltage' },
    ] },
    { id: 's2', title: '', items: [] },
  ],
})
const file = (checklists: unknown[], schemaVersion: unknown = SCHEMA_VERSION) =>
  JSON.stringify({ kind: 'uav-checklist', schemaVersion, exportedAt: '', checklists })
const changed = (change: (c: any) => void) => { const c = full(); change(c); return file([c]) }
/** The app logo from a file: v7 had it in the checklist, v8 has it once in the file. */
const withLogo = (logo: string) => parseFile(file([{ ...full(), logo }], 7)).logo!
const logoText = (source: string) => atob(withLogo(svgToDataUrl(source)).split(',')[1])

describe('valid files', () => {
  it('keeps every field of the model', () => {
    expect(parseFile(file([full()])).checklists).toEqual([full()])
  })
  it('reads the sample unchanged', () => {
    expect(parseFile(JSON.stringify(sample)).checklists).toEqual(sample.checklists)
  })
  it('accepts fields left out or empty by the app and by early versions', () => {
    const [c] = parseFile(changed((c) => { c.revision = null; c.revisionDate = ''; delete c.updatedAt; delete c.print; delete c.status })).checklists
    expect(c).toMatchObject({ revision: 0, updatedAt: '' })
    expect(c).not.toHaveProperty('revisionDate')
    expect(c).not.toHaveProperty('status')
  })
  it('accepts the largest version and any year the details dialog can save', () => {
    const [c] = parseFile(changed((c) => { c.revision = Number.MAX_SAFE_INTEGER; c.revisionDate = '0026-11-20' })).checklists
    expect([c.revision, c.revisionDate]).toEqual([Number.MAX_SAFE_INTEGER, '0026-11-20'])
  })
  it('allows the same section and item ids in different checklists (a copied list)', () => {
    expect(parseFile(file([full('a'), full('b')])).checklists).toHaveLength(2)
  })
})

describe('every schema version', () => {
  const item = { id: 'i', kind: 'check', text: 'X' }
  const old = (i: object, extra: object = {}) => ({ id: 'a', title: 'Old', revision: 2, updatedAt: '2025-03-04T10:00:00Z', sections: [{ id: 's', title: 'S', items: [{ ...item, ...i }] }], ...extra })
  const cases: [number, object, object][] = [
    [1, old({ critical: true }), { status: 'released', revisionDate: '2025-03-04', sections: [{ items: [{ kind: 'check', type: 'critical' }] }] }],
    [2, old({ highlight: 'abort', level: 1 }, { logo: PNG, print: { paper: 'A5', columns: 2 } }), { sections: [{ items: [{ kind: 'note', type: 'abort', indent: 1 }] }] }],
    [3, old({ type: 'bullet' }), { status: 'released', sections: [{ items: [{ indent: 1 }] }] }],
    [4, old({ type: 'abort' }, { status: 'draft' }), { status: 'draft', sections: [{ items: [{ kind: 'note', type: 'abort' }] }] }],
    [5, old({ kind: 'note', type: 'warning' }, { status: 'released' }), { sections: [{ items: [{ type: 'caution' }] }] }],
    [6, old({ type: 'bullet' }, { status: 'draft', logo: JPEG }), { sections: [{ items: [{ indent: 1 }] }] }],
    [7, old({ kind: 'note', type: 'warning' }, { status: 'draft' }), { sections: [{ items: [{ type: 'warning' }] }] }],
    [8, old({ kind: 'note', type: 'warning' }, { status: 'draft' }), { sections: [{ items: [{ type: 'warning' }] }] }],
    [9, old({ kind: 'note', type: 'warning' }, { status: 'draft' }), { sections: [{ items: [{ type: 'warning' }] }] }],
    [10, old({}, { status: 'draft', safetyClass: 'K1' }), { safetyClass: 'K1' }],
  ]
  it('is covered here', () => expect(cases.map(([v]) => v)).toEqual(Array.from({ length: SCHEMA_VERSION }, (_, i) => i + 1)))
  it.each(cases)('imports schema v%i', (version, checklist, expected) => {
    expect(parseFile(file([checklist], version)).checklists[0]).toMatchObject({ title: 'Old', revision: 2, ...expected })
  })
  it('gives readable errors for broken old files too', () => {
    for (const v of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      expect(() => parseFile(file([{ id: 'a', title: 'T', sections: 5 }], v))).toThrow('Checklist 1 ("T"): "sections" must be a list, but is 5.')
      expect(() => parseFile(file([{ id: 'a', title: 'T', updatedAt: 5, sections: [] }], v))).toThrow(/"updatedAt" must be a date and time/)
      expect(() => parseFile(file([null], v))).toThrow('Checklist 1 is not a checklist.')
    }
  })
  it.each([0, -1, 1.5])('refuses schema version %s', (v) => {
    expect(() => parseFile(file([full()], v))).toThrow(/unknown schema version/)
  })
  it('says a newer file is newer, whatever it looks like', () => {
    expect(() => parseFile(file([{ blocks: [] }], SCHEMA_VERSION + 1))).toThrow(/newer app version/)
  })
})

describe('broken fields', () => {
  const cases: [string, (c: any) => void, string][] = [
    ['id missing', (c) => delete c.id, '"id" must be a text that is not empty, but is missing'],
    ['id empty', (c) => (c.id = ' '), '"id" must be'],
    ['id that breaks the address', (c) => (c.id = '\ud800'), '"id" contains invalid characters'],
    ['title', (c) => (c.title = 5), '"title" must be text, but is 5'],
    ['aircraft', (c) => (c.aircraft = {}), '"aircraft" must be text, but is an object'],
    ['description', (c) => (c.description = []), '"description" must be text, but is a list'],
    ['effectivity', (c) => (c.effectivity = null), '"effectivity" must be text, but is null'],
    ['revision as text', (c) => (c.revision = '3'), '"revision" must be a whole number, 0 or more, but is "3"'],
    ['revision negative', (c) => (c.revision = -1), '"revision"'],
    ['revision with decimals', (c) => (c.revision = 1.5), '"revision"'],
    ['revision too large', (c) => (c.revision = 1e300), '"revision"'],
    ['date not in the calendar', (c) => (c.revisionDate = '2026-02-30'), '"revisionDate" must be a date (YYYY-MM-DD), but is "2026-02-30"'],
    ['date in another format', (c) => (c.revisionDate = '1/2/2026'), '"revisionDate"'],
    ['updatedAt', (c) => (c.updatedAt = 'yesterday'), '"updatedAt"'],
    ['updatedAt time', (c) => (c.updatedAt = '2026-01-01T99:00:00Z'), '"updatedAt"'],
    ['status', (c) => (c.status = 'approved'), '"status" must be one of draft, released, but is "approved"'],
    ['pinned', (c) => (c.revisionDatePinned = 'yes'), '"revisionDatePinned" must be true or false'],
    ['print', (c) => (c.print = 'A4'), '"print" must be print settings'],
    ['paper', (c) => (c.print.paper = 'toString'), 'print settings: "paper" must be one of A5, A4, Letter'],
    ['columns', (c) => (c.print.columns = 1000), '"columns" must be one of 1, 2'],
    ['section', (c) => (c.sections[1] = 'x'), 'section 2 is not a section'],
    ['section id', (c) => delete c.sections[0].id, 'section 1: "id" must be'],
    ['section title', (c) => delete c.sections[1].title, 'section 2: "title" must be text, but is missing'],
    ['section style', (c) => (c.sections[0].style = 'pink'), '"style" must be one of normal, info, green, emergency, notes, but is "pink"'],
    ['section ids repeated', (c) => (c.sections[1].id = 's1'), 'section 2: the id "s1" is used more than once'],
    ['items', (c) => (c.sections[0].items = {}), 'section 1: "items" must be a list'],
    ['item', (c) => (c.sections[0].items[1] = null), 'section 1, item 2 is not an item'],
    ['item kind', (c) => (c.sections[0].items[0].kind = 'todo'), 'section 1, item 1: "kind" must be one of check, note, value, but is "todo"'],
    ['item text', (c) => (c.sections[0].items[2].text = null), 'section 1, item 3: "text" must be text'],
    ['item expected', (c) => (c.sections[0].items[0].expected = 80), '"expected" must be text, but is 80'],
    ['item type', (c) => (c.sections[0].items[0].type = 'bullet'), '"type" must be one of critical, caution, warning, abort'],
    ['a warning on a check', (c) => (c.sections[0].items[0].type = 'warning'), 'type "warning" can\'t be used for kind "check"'],
    ['critical on a note', (c) => (c.sections[0].items[1].type = 'critical'), 'type "critical" can\'t be used for kind "note"'],
    ['indent', (c) => (c.sections[0].items[0].indent = 2), '"indent" must be 1, but is 2'],
    ['item ids repeated across sections', (c) => c.sections[1].items.push({ id: 'i1', kind: 'check', text: '' }), 'section 2, item 1: the id "i1" is used more than once'],
    ['an item id that would look ticked', (c) => (c.sections[0].items[0].id = 'constructor'), 'item 1: "id" can\'t be "constructor"'],
  ]
  it.each(cases)('refuses: %s', (_name, change, message) => {
    const text = changed(change)
    expect(() => parseFile(text)).toThrow(message)
    expect(() => parseFile(text)).toThrow(/^Checklist 1/)
  })
  it('says which of several checklists is wrong, and imports none of them', () => {
    const lists = [full('a'), { ...full('b'), title: 'After flight', status: 'x' }, full('c')]
    expect(() => parseFile(file(lists))).toThrow('Checklist 2 ("After flight"): "status" must be one of')
  })
  it('refuses two checklists with the same id: one would replace the other', () => {
    expect(() => parseFile(file([full('a'), full('b'), full('a')]))).toThrow('Checklist 3 ("Full"): has the same id as checklist 1')
  })
  it('shortens long values in errors', () => {
    try { parseFile(changed((c) => (c.status = 'x'.repeat(10_000)))); expect.unreachable() } catch (e) { expect((e as Error).message.length).toBeLessThan(200) }
  })
})

describe('unknown fields', () => {
  it('are dropped at every level, and are no error', () => {
    const text = changed((c) => { c.extra = 1; c.print.extra = 1; c.sections[0].extra = 1; c.sections[0].items[0].extra = { a: 1 } })
      .replace('"id":"full"', '"id":"full","__proto__":{"status":"draft"}')
    expect(parseFile(text).checklists).toEqual([full()])
  })
})

describe('limits', () => {
  const withItems = (n: number) => file([{ ...full(), sections: [{ id: 's', title: '', items: Array(n).fill(0) }] }])
  it('refuses a file that is too large without reading it', async () => {
    const f = { size: LIMITS.fileBytes + 1, text: () => { throw new Error('was read') } } as unknown as File
    await expect(readChecklistFile(f)).rejects.toThrow('File is too large (the limit is 50 MB)')
    expect(() => parseFile(' '.repeat(LIMITS.fileBytes + 1))).toThrow('File is too large')
  })
  it('refuses too many checklists, sections and items', () => {
    expect(() => parseFile(file(Array(LIMITS.checklists + 1).fill(0)))).toThrow('too many checklists (the limit is 30000)')
    expect(() => parseFile(file([{ ...full(), sections: Array(LIMITS.sections + 1).fill(0) }]))).toThrow('too many sections')
    expect(() => parseFile(withItems(LIMITS.items + 1))).toThrow('too many items')
  })
  it('are above what the browser’s storage can hold, also as a backup file', () => {
    const quota = 5 * 1024 * 1024 // characters
    const fits = (o: unknown) => Math.ceil(quota / (JSON.stringify(o).length + 1))
    expect(LIMITS.checklists).toBeGreaterThan(fits({ ...newChecklist(''), sections: [] }))
    const { id: _id, print: _print, ...revision } = newChecklist('')
    expect(LIMITS.revisions).toBeGreaterThan(fits({ title: '', revision: 1, status: 'released', updatedAt: revision.updatedAt, sections: [] }))
    expect(LIMITS.sections).toBeGreaterThan(fits({ ...newSection(), items: [] }))
    expect(LIMITS.items).toBeGreaterThan(fits(newItem()))
    // Text that takes the most bytes, and lists that grow the most from indenting.
    const bytes = (lists: Checklist[]) => new TextEncoder().encode(JSON.stringify(toFile({ checklists: lists }), null, 2)).length / JSON.stringify(lists).length * quota
    const items = Array.from({ length: 1000 }, () => newItem())
    expect(bytes([{ ...newChecklist('漢'.repeat(100_000)) }])).toBeLessThan(LIMITS.fileBytes)
    expect(bytes([{ ...newChecklist(), sections: [{ id: 's', title: '', items }] }])).toBeLessThan(LIMITS.fileBytes)
  })
  it('restores a large backup unchanged', () => {
    const lists = Array.from({ length: 300 }, (_, n) => ({
      ...newChecklist(`List ${n}`),
      sections: Array.from({ length: 5 }, () => ({ ...newSection('S'), items: Array.from({ length: 20 }, () => newItem('Check å 漢')) })),
    }))
    expect(parseFile(JSON.stringify(toFile({ checklists: lists }), null, 2)).checklists).toEqual(lists)
  })
})

describe('merging an import', () => {
  const keepMine = { draft: async (m: Merge) => m, version: async () => 'keep' as const }
  it('merges by id, adds the rest at the end and leaves the current list alone', async () => {
    const current = [full('a'), full('b')]
    const before = structuredClone(current)
    const { checklists, notes } = await planImport(current, [{ ...full('c'), title: 'New' }, { ...full('a'), title: 'Newer', revision: 4 }, full('b')], keepMine)
    expect(checklists.map((c) => [c.id, c.title, c.revision])).toEqual([['a', 'Newer', 4], ['b', 'Full', 3], ['c', 'New', 3]])
    expect(notes).toEqual(['“Newer”: v4 is now the current version.', '1 checklist added.', '1 checklist was already here, unchanged.'])
    expect(current).toEqual(before)
  })
  it('refuses the whole file before asking anything, if an earlier released version differs', async () => {
    const asked = () => { throw new Error('asked') }
    const mine = [{ ...full('a'), status: 'draft' as const }, full('b')]
    const { id: _id, history: _h, draft: _d, print: _p, ...other } = { ...full('b'), title: 'Other' }
    const file = [{ ...full('a'), status: 'draft' as const, title: 'Other' }, { ...full('b'), revision: 4, history: [other] }]
    await expect(planImport(mine, file, { draft: asked, version: asked })).rejects.toThrow('v3 is already released here')
  })
  it('asks about a version that differs, and imports the rest whatever the answer', async () => {
    const mine = [full('a')]
    const file = [{ ...full('a'), title: 'Other' }, full('b')]
    const kept = await planImport(mine, file, keepMine)
    expect(kept.checklists).toEqual([full('a'), full('b')])
    expect(kept.notes).toEqual(['“Full”: v3 in the file was not imported, yours was kept.', '1 checklist added.'])
    const taken = await planImport(mine, file, { ...keepMine, version: async () => 'draft' })
    expect(taken.checklists[0]).toMatchObject({ title: 'Full', revision: 3, draft: { title: 'Other', revision: 4, status: 'draft' } })
    expect(taken.checklists).toHaveLength(2)
    await expect(planImport(mine, file, { ...keepMine, version: async () => { throw new Error('cancelled') } })).rejects.toThrow('cancelled')
  })
})

describe('data already in the browser', () => {
  it('still loads when a file with the same content would be refused, with nothing dropped', () => {
    const odd = [{
      id: 'a', title: 'Odd', extra: 1, revision: -1.5, status: 'x', print: { paper: 'A3', columns: 9 },
      sections: [{ title: 'No id', items: [{ id: 'i', text: 'x', kind: 'todo' }, { id: 'i', text: 'same id' }] }],
    }]
    expect(() => parseFile(file(odd, 7))).toThrow()
    const raw = JSON.stringify({ schemaVersion: SCHEMA_VERSION, checklists: odd })
    const repo = new LocalStorageRepository(() => ({ getItem: () => raw }) as unknown as Storage)
    expect(repo.load()).toEqual({ ok: true, checklists: odd })
  })
})

describe('logos in imported files', () => {
  it('keeps PNG and JPEG as they are', () => {
    expect([withLogo(PNG), withLogo(JPEG)]).toEqual([PNG, JPEG])
  })
  it.each([
    'https://example.com/logo.png', '//example.com/logo.png', 'javascript:alert(1)', 'logo.png', '',
    'data:image/gif;base64,R0lGODlh', 'data:text/html;base64,PGI+', 'data:image/png,abc', 'data:image/svg+xml,<svg/>',
    'data:image/png;base64,R0lGODlh', 'data:image/png;base64,iVBORw0KGgo=" onerror="x', 'data:image/png;base64,', 'constructor,x',
    'data:image/svg+xml;base64,!!!', svgToDataUrl('<svg'), svgToDataUrl('<html/>'), svgToDataUrl(`<svg ${NS}/>`), svgToDataUrl('<svg width="1" height="1"/>'),
  ])('refuses %s', (logo) => {
    expect(() => withLogo(logo)).toThrow('Checklist 1 ("Full"): the logo can\'t be used')
  })
  it('refuses a logo that is not text', () => {
    expect(() => parseFile(file([{ ...full(), logo: { url: PNG } }], 7))).toThrow(/the logo can't be used/)
  })
  it('cleans SVG logos, and leaves a clean one unchanged', () => {
    const out = logoText(svg('<script>alert(1)</script><rect id="r" width="9" height="9" fill="red" onclick="alert(2)"/>', 'onload="alert(3)"'))
    expect(out).not.toMatch(/script|alert|onload|onclick/)
    expect(out).toContain('id="r"')
    const clean = withLogo(svgToDataUrl(svg('<defs><linearGradient id="g"/></defs><style>.a &gt; b{fill:url(#g)}</style><rect class="a" fill="url(#g)"/><text>å</text>')))
    expect(withLogo(clean)).toBe(clean)
  })
})

describe('cleanSvg: nothing may refer to another host', () => {
  const EVIL = 'http://evil.example/x'
  it.each([
    ['image link', `<image href="${EVIL}"/>`],
    ['xlink', `<use xlink:href="${EVIL}#a"/>`],
    ['relative link', '<image href="evil.example.png"/>'],
    ['style attribute', `<rect style="fill:url(${EVIL})"/>`],
    ['presentation attribute', `<rect fill="url('${EVIL}#a') red"/>`],
    ['CSS escapes', `<rect style="fill:\\75 r\\6c(${EVIL})"/>`],
    ['plain-letter escapes', `<rect style="fill:u\\rl(${EVIL})"/>`],
    ['style element', `<style>rect{fill:URL( "${EVIL}" )}</style>`],
    ['CDATA', `<style><![CDATA[rect{fill:url(${EVIL})}]]></style>`],
    ['import', `<style>@import "${EVIL}"; rect{fill:red}</style>`],
    ['escaped import', `<style>@\\69mport '${EVIL}';</style>`],
    ['import split by an element', `<style>@im<g>x</g>port "${EVIL}";</style>`],
    ['import split by a comment', `<style>@im<!-- x -->port "${EVIL}";</style>`],
    ['image-set', `<style>rect{mask-image:-webkit-image-set("${EVIL}" 1x)}</style>`],
    ['hidden between comment marks in strings', `<style>a{content:"/*"}b{fill:url(${EVIL})}c{content:"*/"}</style>`],
    ['hidden by quotes', `<style>a{fill:url("#a\\"),url(${EVIL}")}</style>`],
    ['not closed', `<style>a{fill:url(${EVIL}</style>`],
    ['font', `<style>@font-face{font-family:x;src:url(${EVIL})}</style>`],
    ['animated link', `<image href="#a"><set attributeName="href" to="${EVIL}"/></image>`],
    ['animated xlink', `<image><animate attributeName="xlink:href" values="#a;${EVIL}"/></image>`],
    ['animated paint', `<rect><set attributeName="fill" to="url(${EVIL})"/></rect>`],
    ['HTML inside', `<h:img xmlns:h="http://www.w3.org/1999/xhtml" src="${EVIL}"/>`],
    ['foreignObject', `<foreignObject><p style="background:url(${EVIL})"/></foreignObject>`],
    ['base address', `<g xml:base="${EVIL}"><use href="#a"/></g>`],
    ['SVG inside the SVG', `<image href="data:image/svg+xml;base64,${btoa(svg(`<image href="${EVIL}"/>`))}"/>`],
  ])('%s', (_name, body) => {
    const out = cleanSvg(svg(body))
    const nested = [...out.matchAll(/svg\+xml;base64,([^"]+)/g)].map((m) => atob(m[1])).join('')
    expect(out + nested).not.toContain('evil')
    expect(cleanSvg(out)).toBe(out)
  })
  it('keeps what belongs to the logo', () => {
    const body = '<style>@font-face{font-family:F;src:url("data:font/woff2;base64,AAAA")}.a\\:b{fill:url(#g)}</style>' +
      `<image id="image (1)" href="${PNG}"/><use xlink:href="#a"/><g clip-path="url(#c)" style="mask:url('#m')"/><animate attributeName="opacity" values="0;1"/>`
    const out = cleanSvg(svg(body))
    for (const part of ['data:font/woff2;base64,AAAA', '.a\\:b{fill:url(#g)}', 'id="image (1)"', `href="${PNG}"`, 'xlink:href="#a"', 'url(#c)', "url('#m')", '<animate']) {
      expect(out).toContain(part)
    }
  })
  it.each(['url(a', 'url("a', 'url( ', 'url(' + ' '.repeat(50), '@import ', '\\75 rl(', 'image('])('takes no long time on a hostile style sheet: %j', (part) => {
    const start = performance.now()
    cleanCss(part.repeat(Math.ceil(1_000_000 / part.length)))
    cleanCss('url(' + ' '.repeat(1_000_000))
    expect(performance.now() - start).toBeLessThan(3000)
  })
  it('keeps the other rules of a style sheet it has to clean', () => {
    expect(cleanCss('@import "http://a.example/x";.a{fill:red}.b{fill:url(http://a.example/y)}')).toBe('.a{fill:red}.b{fill:none}')
    expect(cleanCss('@namespace url(http://www.w3.org/2000/svg);.a{fill:red}')).toBe('.a{fill:red}')
  })
})

describe('one logo for the app (schema v8)', () => {
  const list = (title: string, logo?: string) => ({ ...full(title), title, logo })
  const SAMPLE_LOGO = svgToDataUrl(svg('<rect stroke-dasharray="12 8"/><text>LOGO</text>'))

  it('moves the logo out of the checklists when they share one', () => {
    const data = migrate({ schemaVersion: 7, checklists: [list('A', PNG), list('B'), list('C', PNG)] })
    expect(data.logo).toBe(PNG)
    expect(data).not.toHaveProperty('logoChoices')
    for (const c of data.checklists) expect(c).not.toHaveProperty('logo')
  })
  it('keeps all of several logos to choose from, and picks none itself', () => {
    const data = migrate({ schemaVersion: 7, checklists: [list('A', PNG), list('B', JPEG), list('C', PNG)] })
    expect(data.logo).toBeUndefined()
    expect(data.logoChoices).toEqual([{ logo: PNG, usedBy: ['A', 'C'] }, { logo: JPEG, usedBy: ['B'] }])
  })
  it('ignores the placeholder logo of the old sample checklist', () => {
    expect(migrate({ schemaVersion: 7, checklists: [list('Sample', SAMPLE_LOGO), list('A', PNG)] })).toMatchObject({ logo: PNG })
    expect(migrate({ schemaVersion: 7, checklists: [list('Sample', SAMPLE_LOGO)] })).not.toHaveProperty('logo')
  })
  it('takes no notice of a logo that is not text in saved data', () => {
    expect(migrate({ schemaVersion: 7, checklists: [{ ...full(), logo: 5 }] })).toEqual({ checklists: [full()] })
  })

  it('exports and imports the logo and open choices', () => {
    const data = { checklists: [full()], logo: PNG, logoChoices: [{ logo: JPEG, usedBy: ['B'] }] }
    expect(parseFile(JSON.stringify(toFile(data)))).toEqual(data)
  })
  it('checks and cleans the logos of a v8 file', () => {
    const v8 = (extra: object) => () => parseFile(JSON.stringify({ ...toFile({ checklists: [full()] }), ...extra }))
    expect(v8({ logo: 'https://example.com/x.png' })).toThrow("File: the logo can't be used")
    expect(v8({ logoChoices: 'x' })).toThrow('File: "logoChoices" must be a list of logos')
    expect(v8({ logoChoices: [{ logo: 'x', usedBy: [] }] })).toThrow("File, logo choice 1: the logo can't be used")
    expect(v8({ logoChoices: [{ logo: PNG, usedBy: [1] }] })).toThrow('"usedBy" must be text')
    expect(atob(v8({ logo: svgToDataUrl(svg('<script>x</script>')) })().logo!.split(',')[1])).not.toContain('script')
  })

  const from = (logo?: string, logoChoices?: { logo: string; usedBy: string[] }[]) => ({ checklists: [full('X')], logo, logoChoices })
  it('an import gives the app a logo only when it has none', () => {
    expect(mergeLogos({}, from(PNG))).toEqual({ logo: PNG })
    expect(mergeLogos({ logo: PNG }, from())).toEqual({ logo: PNG })
    expect(mergeLogos({ logo: PNG }, from(PNG))).toEqual({ logo: PNG })
  })
  it('another logo in an import is a choice; the current one stays', () => {
    const once = mergeLogos({ logo: PNG }, from(JPEG))
    expect(once).toEqual({ logo: PNG, logoChoices: [{ logo: JPEG, usedBy: ['Full'] }] })
    expect(mergeLogos(once, from(JPEG))).toEqual(once)
  })
  it('an import while a choice is open adds to it', () => {
    const choices = [{ logo: PNG, usedBy: ['A'] }, { logo: JPEG, usedBy: ['B'] }]
    expect(mergeLogos({ logoChoices: choices }, from(PNG)).logoChoices).toEqual([{ logo: PNG, usedBy: ['A', 'Full'] }, choices[1]])
    expect(mergeLogos({}, from(undefined, choices))).toEqual({ logoChoices: choices })
  })
})

describe('draft and earlier revisions (schema v9)', () => {
  const { id: _id, print: _print, ...content } = full()
  const r = (revision: number, extra: Partial<Revision> = {}): Revision => ({ ...structuredClone(content), revision, ...extra })
  const all = (): Checklist => ({ ...full(), changeNote: 'Why', draft: r(4, { status: 'draft' }), history: [r(2, { changeNote: 'Old' }), r(1)] })
  const why = (change: (c: any) => void) => { const c = all(); change(c); return () => parseFile(file([c])) }

  it('round-trips them, in a file and in saved data', () => {
    expect(parseFile(file([all()])).checklists).toEqual([all()])
    expect(migrate({ schemaVersion: 9, checklists: [all()] })).toEqual({ checklists: [all()] })
  })
  it('checks each as strictly as the current revision, naming it', () => {
    expect(why((c) => (c.draft.sections[0].items[0].kind = 'x'))).toThrow('Checklist 1 ("Full"), draft, section 1, item 1: "kind" must be')
    expect(why((c) => (c.history[1].title = 5))).toThrow('Checklist 1 ("Full"), earlier revision 2: "title" must be text')
    expect(why((c) => (c.history = 'x'))).toThrow('"history" must be a list')
    expect(why((c) => (c.history[0] = 1))).toThrow('earlier revision 1 is not a revision')
    expect(why((c) => (c.draft = null))).toThrow('draft is not a revision')
    expect(why((c) => (c.history = Array(LIMITS.revisions + 1).fill(0)))).toThrow('too many revisions')
  })
  it('refuses revisions that contradict each other', () => {
    expect(why((c) => (c.status = 'draft'))).toThrow('only a released checklist can have a draft')
    expect(why((c) => (c.draft.revision = 3))).toThrow('must be a draft with a higher version than v3')
    expect(why((c) => (c.draft.status = 'released'))).toThrow('must be a draft')
    expect(why((c) => (c.history[0].status = 'draft'))).toThrow('earlier revision 1: is not released')
    expect(why((c) => (c.history[0].revision = 5))).toThrow('v5 is newer than the current version v3')
    expect(why((c) => (c.history[0].revision = 1))).toThrow('v1 is in the file more than once')
  })
  it('drops such fields from older versions, which did not have them', () => {
    expect(parseFile(file([{ ...full(), draft: 'x', history: 5, changeNote: 1 }], 8)).checklists).toEqual([full()])
  })
  it('does not load saved data the app could not show', () => {
    expect(() => migrate({ schemaVersion: 9, checklists: [{ ...full(), draft: { title: 'x' } }] })).toThrow('has no sections')
  })

  it('a file has the current revision only, the history if asked for, the draft or one earlier revision', () => {
    const [c] = checklistFile(all(), 'current').checklists
    expect([c.revision, c.draft, c.history]).toEqual([3, undefined, undefined])
    expect(checklistFile(all(), 'history').checklists[0]).toMatchObject({ history: all().history })
    expect(checklistFile(all(), 'draft').checklists).toEqual([{ ...full(), revision: 4, status: 'draft' }])
    expect(checklistFile(all(), 2).checklists).toEqual([{ ...full(), revision: 2, changeNote: 'Old' }])
    for (const what of ['current', 'history', 'draft', 2] as const) expect(() => parseFile(fileText(toFile(checklistFile(all(), what))))).not.toThrow()
  })
  it('several checklists go in one file, each with its own revision; one is named after its title', () => {
    const other: Checklist = { ...full(), id: 'other', title: 'Other one' }
    const picks = [{ checklist: all(), what: 2 }, { checklist: other, what: 'current' as const }]
    const out = parseFile(fileText(toFile(checklistsFile(picks, PNG))))
    expect(out.checklists.map((c) => [c.id, c.revision])).toEqual([[full().id, 2], ['other', 3]])
    expect(out.logo).toBe(PNG)
    const day = new Date('2026-12-20T10:00:00Z')
    expect(exportFilename(picks, day)).toBe('uav-checklists-2026-12-20.json')
    expect(exportFilename([picks[0]], day)).toBe('Full_v2.json')
    expect(exportFilename([picks[1]], day)).toBe('Other_one.json')
  })
  it('an unchanged checklist gives exactly the same file, whatever order its fields were set in', () => {
    const c = full()
    const shuffled = Object.fromEntries(Object.entries(c).reverse()) as unknown as Checklist
    expect(fileText(toFile({ checklists: [shuffled] }))).toBe(fileText(toFile({ checklists: [c] })))
    expect(fileText(toFile({ checklists: [c] }))).not.toContain('exportedAt')
  })
})
