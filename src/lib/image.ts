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
 * Cleans an SVG for use as a logo and gives it a size. Scripts, event handlers and links to
 * other files are removed (they never run in an <img>, but the file travels to other devices and
 * into Word). An SVG without width/height gets them from its viewBox, so it has a known shape.
 * Throws if the text is not an SVG with a size.
 */
export function cleanSvg(text: string): string {
  // Event handlers are removed before parsing too, so the browser never even looks at them.
  text = text.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  const svg = doc.documentElement
  if (svg.nodeName !== 'svg' || doc.getElementsByTagName('parsererror').length) throw new Error('not an SVG')
  for (const el of [...svg.querySelectorAll('script, foreignObject')]) el.remove()
  for (const el of [svg, ...svg.querySelectorAll('*')]) {
    for (const a of [...el.attributes]) {
      const external = (a.localName === 'href') && !a.value.startsWith('#') && !a.value.startsWith('data:image/')
      if (/^on/i.test(a.name) || external) el.removeAttribute(a.name)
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

/** Reads an uploaded logo: SVG stays SVG (cleaned), anything else becomes a PNG data URL. */
export async function imageFileToLogo(file: File): Promise<string> {
  if (!isSvgFile(file)) return imageUrlToLogo(await readAsDataUrl(file))
  if (file.size > MAX_SVG_BYTES) throw new Error('SVG too large')
  const svg = cleanSvg(await file.text())
  const bytes = new TextEncoder().encode(svg)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  const url = 'data:image/svg+xml;base64,' + btoa(bin)
  await draw(url, () => ({ width: 8, height: 8 })) // throws if the browser cannot draw it
  return url
}

/** The logo as PNG, for outputs that cannot use SVG (PDF, Word's fallback). PNG / JPEG pass through. */
export const logoToPng = (url: string) => (isSvgDataUrl(url) ? svgToPng(url) : Promise.resolve(url))
