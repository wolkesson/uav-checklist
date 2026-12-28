import { LOGO_MAX } from './print/geometry'

/**
 * Logo images. SVG logos are kept as SVG (sharp at any size on screen, in print and in Word);
 * other formats (PNG, JPG, GIF, ...) are scaled down to the largest size they can ever print at
 * (LOGO_PX) and stored as PNG, or as JPEG when that is much smaller (photos, gradients), so the
 * checklist file and the browser's storage stay small: every checklist keeps its own copy.
 * The PDF export cannot embed SVG, so it gets a PNG copy made on the fly (logoToPng).
 *
 * Images are read as data: URLs rather than blob: URLs, because the site's
 * Content-Security-Policy (public/_headers) only allows images from 'self' and data:.
 */
function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

/** Print resolution for logos: 600 dpi keeps even small text in a logo sharp on a laser printer. */
export const LOGO_DPI = 600

/** Largest stored logo in px: the printed logo box (LOGO_MAX, 40 × 10 mm) at LOGO_DPI. */
export const LOGO_PX = {
  width: Math.round((LOGO_MAX.width / 25.4) * LOGO_DPI),
  height: Math.round((LOGO_MAX.height / 25.4) * LOGO_DPI),
}

/**
 * The size an image of w × h px is stored at: scaled down to fit LOGO_PX, shape kept. Raster images
 * are never scaled up (that adds bytes, not detail); `grow` scales up too, for SVG drawn to PNG.
 */
export function fitLogo(w: number, h: number, grow = false): { width: number; height: number } {
  const scale = Math.min(grow ? Infinity : 1, LOGO_PX.width / w, LOGO_PX.height / h)
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) }
}

/**
 * PNG or JPEG? JPEG only for an opaque image (it has no transparency) and only when it is much
 * smaller: flat logos (text, few colours) are smaller and crisper as PNG.
 */
export function pickLogoFormat(png: string, jpeg: string | null, opaque: boolean): string {
  return opaque && jpeg && jpeg.length < png.length * 0.6 ? jpeg : png
}

/** Largest SVG logo kept, so checklist files stay small. */
export const MAX_SVG_BYTES = 300 * 1024

export const isSvgDataUrl = (url: string) => url.startsWith('data:image/svg+xml')

const isSvgFile = (file: File) => file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)

async function draw(url: string, size: (w: number, h: number) => { width: number; height: number }) {
  const img = new Image()
  img.src = url
  await img.decode()
  const { width, height } = size(img.naturalWidth || 300, img.naturalHeight || 100)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.drawImage(img, 0, 0, width, height)
  return canvas
}

/** Draws an SVG logo into a PNG data URL that fills LOGO_PX (sharp in the PDF, whatever its own size). */
async function svgToPng(url: string): Promise<string> {
  return (await draw(url, (w, h) => fitLogo(w, h, true))).toDataURL('image/png')
}

/** A raster logo as stored: fits LOGO_PX, PNG or (if much smaller and opaque) JPEG. */
export async function imageUrlToLogo(url: string): Promise<string> {
  const canvas = await draw(url, (w, h) => fitLogo(w, h))
  const png = canvas.toDataURL('image/png')
  const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
  let opaque = true
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] !== 255) { opaque = false; break }
  return pickLogoFormat(png, opaque ? canvas.toDataURL('image/jpeg', 0.9) : null, opaque)
}

/**
 * A smaller copy of a stored raster logo, or null if it already fits (or is SVG, or can't be read).
 * Shrinks logos stored by older versions, and logos in imported files. Only ever replaces a logo with
 * one that prints the same (same box, at least LOGO_DPI) and takes less space.
 */
export async function shrinkLogo(url: string): Promise<string | null> {
  if (isSvgDataUrl(url) || !url.startsWith('data:image/')) return null
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const fit = fitLogo(img.naturalWidth, img.naturalHeight)
    if (fit.width === img.naturalWidth && fit.height === img.naturalHeight) return null
    const smaller = await imageUrlToLogo(url)
    return smaller.length < url.length ? smaller : null
  } catch {
    return null
  }
}

/**
 * CSS as the browser reads it: escapes such as \75rl( or @\69mport decoded. Only used to look for
 * references; it may find more than the browser would, never less.
 */
const decodeCss = (css: string) =>
  css.replace(/\\(?:([0-9a-f]{1,6})(?:\r\n|\s)?|(\r\n|[\n\r\f])|([^]))/gi, (_m, hex?: string, newline?: string, ch?: string) => {
    if (newline) return ''
    if (!hex) return ch ?? ''
    const code = parseInt(hex, 16)
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '\ufffd'
  })

/** An identifier; never loaded. */
const SVG_NS = 'http://www.w3.org/2000/svg'

/** What url() may point to: a part of the same SVG, or an image or font embedded in it. */
const LOCAL_URL = /^\s*["']?\s*(?:#|data:(?:image\/(?:png|jpe?g|gif|webp|bmp|avif)|font\/|application\/(?:x-)?(?:font|vnd\.ms-fontobject|octet-stream)))|^\s*\)/i

/** Whether CSS (a style sheet, a style attribute or a presentation attribute) refers to nothing outside the SVG. */
function isLocalCss(css: string): boolean {
  const plain = decodeCss(css)
  // These take a plain string as address; no logo needs them.
  if (/@import|image-set\(|\b(?:image|src)\(/i.test(plain)) return false
  // Each url( is judged by what follows it, also in strings and comments, so quoting can't hide one.
  return plain.split(/url\s*\(/i).slice(1).every((rest) => LOCAL_URL.test(rest.slice(0, 200)))
}

/**
 * Removes references to anything outside the SVG from CSS: @import, and url() with an address.
 * CSS without such references is returned unchanged. If some can't be removed, all of it is dropped.
 */
export function cleanCss(css: string): string {
  if (isLocalCss(css)) return css
  const cleaned = decodeCss(css)
    .replace(/@import[^;]*(?:;|$)/gi, '')
    .replace(/@namespace[^;]*(?:;|$)/gi, '') // an identifier, never loaded, but it looks like an address
    .replace(/url\s*\(\s*(?:"[^"]*"\s*|'[^']*'\s*|[^"'()\s][^()]*)\)/gi, (m) => (isLocalCss(m) ? m : 'none'))
  return isLocalCss(cleaned) ? cleaned : ''
}

/** A link inside an SVG that is safe to keep, or null: a part of the same SVG or an embedded image. */
function cleanHref(value: string, depth: number): string | null {
  const url = value.trim()
  if (url.startsWith('#') || /^data:image\/(png|jpe?g|gif|webp|bmp|avif)[;,]/i.test(url)) return value
  // An SVG inside the SVG gets the same cleaning.
  const nested = /^data:image\/svg\+xml(?:;[^,;]*)*?(;base64)?,/i.exec(url)
  if (!nested || depth >= 3) return null
  try {
    const body = url.slice(nested[0].length)
    return svgToDataUrl(cleanSvg(nested[1] ? base64ToText(decodeURIComponent(body)) : decodeURIComponent(body), depth + 1))
  } catch {
    return null
  }
}

/**
 * Cleans an SVG for use as a logo and gives it a size. Scripts, event handlers and everything that
 * refers to other files (links, CSS, animated links) are removed (they never run or load in an <img>,
 * but the file travels to other devices and into Word). An SVG without width/height gets them from
 * its viewBox, so it has a known shape. Used for uploads and for logos in imported files; cleaning an
 * already clean SVG changes nothing. Throws if the text is not an SVG with a size.
 */
export function cleanSvg(text: string, depth = 0): string {
  // Event handlers are removed before parsing too, so the browser never even looks at them.
  text = text.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  const svg = doc.documentElement
  if (svg.nodeName !== 'svg' || svg.namespaceURI !== SVG_NS || doc.getElementsByTagName('parsererror').length) throw new Error('not an SVG')
  for (const el of [...svg.querySelectorAll('script, foreignObject')]) el.remove()
  // Elements of other vocabularies are never drawn: editor metadata, or HTML such as <iframe> and <img>.
  for (const el of [...svg.querySelectorAll('*')]) if (el.namespaceURI !== SVG_NS) el.remove()
  // An animation can set a link after loading.
  for (const el of [...svg.querySelectorAll('[attributeName]')]) {
    if (/(^|:)(href|style|src|on\w+)$/i.test(el.getAttribute('attributeName')!.trim())) el.remove()
  }
  for (const el of [...svg.querySelectorAll('style')]) {
    for (const child of [...el.children]) child.remove()
    const css = el.textContent ?? ''
    const cleaned = cleanCss(css)
    if (cleaned !== css) el.textContent = cleaned
  }
  for (const el of [svg, ...svg.querySelectorAll('*')]) {
    for (const a of [...el.attributes]) {
      if (/^on/i.test(a.localName) || /^(src|srcset|ping|base)$/i.test(a.localName)) {
        el.removeAttributeNode(a)
      } else if (a.localName.toLowerCase() === 'href') {
        const href = cleanHref(a.value, depth)
        if (href === null) el.removeAttributeNode(a)
        else if (href !== a.value) a.value = href
      } else if (!/^(id|class|xmlns(:.*)?|data-.*)$/.test(a.name)) { // names and identifiers, never CSS
        const cleaned = cleanCss(a.value)
        if (cleaned !== a.value) a.value = cleaned
      }
    }
  }
  const box = svg.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number)
  const hasSize = parseFloat(svg.getAttribute('width') ?? '') > 0 && parseFloat(svg.getAttribute('height') ?? '') > 0
  if (!hasSize) {
    if (!box || box.length !== 4 || !(box[2] > 0 && box[3] > 0)) throw new Error('SVG has no size')
    // Width/height in px from the viewBox shape (height 240, like PNG logos), so it scales cleanly.
    svg.setAttribute('width', String(Math.round((box[2] / box[3]) * 240)))
    svg.setAttribute('height', '240')
  }
  return new XMLSerializer().serializeToString(svg)
}

/** SVG text as the data URL it is stored as. */
export function svgToDataUrl(svg: string): string {
  const bytes = new TextEncoder().encode(svg)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return 'data:image/svg+xml;base64,' + btoa(bin)
}

const base64ToText = (b64: string) =>
  new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)))

/** The start of the file, for the raster formats a logo is stored in (pickLogoFormat). */
const RASTER_LOGOS: Record<string, string> = {
  'data:image/png;base64': '\x89PNG\r\n\x1a\n',
  'data:image/jpeg;base64': '\xff\xd8\xff',
}

/**
 * Checks a logo from an imported file: only the kinds of data URL the app stores itself (PNG, JPEG
 * and SVG, base64), with SVG cleaned like an upload. Returns the logo to store; throws if it is
 * anything else.
 */
export function importedLogo(url: string): string {
  const comma = url.indexOf(',')
  const type = url.slice(0, Math.max(0, comma))
  const data = url.slice(comma + 1)
  if (type === 'data:image/svg+xml;base64') return svgToDataUrl(cleanSvg(base64ToText(data)))
  const signature = Object.hasOwn(RASTER_LOGOS, type) ? RASTER_LOGOS[type] : undefined
  if (!signature) throw new Error('not a stored logo format')
  if (/[^A-Za-z0-9+/=]/.test(data) || !atob(data).startsWith(signature)) throw new Error('not a valid image')
  return url
}

/** Reads an uploaded logo: SVG stays SVG (cleaned), anything else becomes a PNG data URL. */
export async function imageFileToLogo(file: File): Promise<string> {
  if (!isSvgFile(file)) return imageUrlToLogo(await readAsDataUrl(file))
  if (file.size > MAX_SVG_BYTES) throw new Error('SVG too large')
  const url = svgToDataUrl(cleanSvg(await file.text()))
  await draw(url, () => ({ width: 8, height: 8 })) // throws if the browser cannot draw it
  return url
}

/** The logo as PNG, for outputs that cannot use SVG (PDF, Word's fallback). PNG / JPEG pass through. */
export const logoToPng = (url: string) => (isSvgDataUrl(url) ? svgToPng(url) : Promise.resolve(url))
