/**
 * Small XML reader for the parts of a Word file. Used instead of DOMParser so that the import
 * can be unit tested without a browser. Names keep their prefix, as Word always writes them ("w:p").
 */
export interface XmlNode {
  /** Element name with prefix, or '#text'. */
  name: string
  attrs: Record<string, string>
  children: XmlNode[]
  /** Only for '#text'. */
  text: string
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decode = (s: string) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) =>
  hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : (ENTITIES[name] ?? all))

const TOKEN = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<\/([^\s>]+)\s*>|<([^\s/>!?]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/gy
const ATTR = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g

/** Returns the root element. Throws on anything that is not well-formed (incl. DOCTYPE). */
export function parseXml(source: string): XmlNode {
  const top: XmlNode = { name: '#document', attrs: {}, children: [], text: '' }
  const stack = [top]
  const src = source.replace(/^\uFEFF/, '')
  TOKEN.lastIndex = 0
  while (TOKEN.lastIndex < src.length) {
    const m = TOKEN.exec(src)
    if (!m) throw new Error('damaged XML')
    const parent = stack[stack.length - 1]
    const [, cdata, close, open, attrs, selfClose, text] = m
    if (open !== undefined) {
      const node: XmlNode = { name: open, attrs: {}, children: [], text: '' }
      for (const a of attrs.matchAll(ATTR)) node.attrs[a[1]] = decode(a[2] ?? a[3])
      parent.children.push(node)
      if (!selfClose) stack.push(node)
    } else if (close !== undefined) {
      if (stack.length < 2 || parent.name !== close) throw new Error('damaged XML')
      stack.pop()
    } else if (text !== undefined || cdata !== undefined) {
      parent.children.push({ name: '#text', attrs: {}, children: [], text: cdata ?? decode(text) })
    }
  }
  const root = top.children.find((c) => c.name !== '#text')
  if (stack.length !== 1 || !root) throw new Error('damaged XML')
  return root
}

export const child = (n: XmlNode | undefined, name: string) => n?.children.find((c) => c.name === name)

/** All descendants with this name, in document order; does not look inside elements named in `skip`. */
export function descendants(n: XmlNode | undefined, name: string, skip: string[] = []): XmlNode[] {
  const out: XmlNode[] = []
  const walk = (x: XmlNode) => {
    for (const c of x.children) {
      if (skip.includes(c.name)) continue
      if (c.name === name) out.push(c)
      walk(c)
    }
  }
  if (n) walk(n)
  return out
}

export const textOf = (n: XmlNode | undefined): string =>
  !n ? '' : n.name === '#text' ? n.text : n.children.map(textOf).join('')
