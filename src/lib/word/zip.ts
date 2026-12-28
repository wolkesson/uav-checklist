/**
 * Minimal reader for .docx files (ZIP archives), using the browser's own decompression.
 * Only what Word files need: stored and deflated entries, no encryption, no ZIP64.
 */
export interface Zip {
  names: string[]
  bytes(name: string): Promise<Uint8Array<ArrayBuffer> | undefined>
  text(name: string): Promise<string | undefined>
}

/** Largest single part we unpack; a checklist is far below this. Stops a damaged or hostile file. */
const MAX_PART = 50 * 1024 * 1024

async function inflate(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const { readable, writable } = new DecompressionStream('deflate-raw')
  const writer = writable.getWriter()
  // Damaged data also makes read() below fail, which is where it is handled.
  writer.write(data).catch(() => {})
  writer.close().catch(() => {})
  const reader = readable.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > MAX_PART) {
      await reader.cancel()
      throw new Error('The Word file is too large')
    }
    chunks.push(value)
  }
  const out = new Uint8Array(size)
  let at = 0
  for (const c of chunks) { out.set(c, at); at += c.length }
  return out
}

/** Throws if `buffer` is not a readable ZIP archive. */
export function openZip(buffer: ArrayBuffer): Zip {
  const view = new DataView(buffer)
  // The end record is last, followed by a comment of at most 65535 bytes.
  let end = buffer.byteLength - 22
  const stop = Math.max(0, end - 0xffff)
  while (end >= stop && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < stop) throw new Error('not a ZIP file')
  const entries = new Map<string, { method: number; size: number; offset: number }>()
  let at = view.getUint32(end + 16, true)
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('damaged ZIP file')
    const nameLength = view.getUint16(at + 28, true)
    entries.set(new TextDecoder().decode(new Uint8Array(buffer, at + 46, nameLength)), {
      method: view.getUint16(at + 10, true),
      size: view.getUint32(at + 20, true),
      offset: view.getUint32(at + 42, true),
    })
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
  }
  const bytes = async (name: string) => {
    const e = entries.get(name)
    if (!e) return undefined
    const start = e.offset + 30 + view.getUint16(e.offset + 26, true) + view.getUint16(e.offset + 28, true)
    const raw = new Uint8Array(buffer, start, e.size)
    if (e.method === 0) return raw
    if (e.method === 8) return inflate(raw)
    throw new Error('unsupported ZIP compression')
  }
  return {
    names: [...entries.keys()],
    bytes,
    text: async (name) => {
      const b = await bytes(name)
      return b && new TextDecoder().decode(b)
    },
  }
}
