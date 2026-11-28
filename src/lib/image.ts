/**
 * Logo images. SVG logos are kept as SVG (sharp at any size on screen, in print and in Word);
 * other formats (PNG, JPG, GIF, ...) become a PNG scaled down so the checklist file stays small.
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

/** Largest SVG logo kept, so checklist files stay small. */
export const MAX_SVG_BYTES = 300 * 1024

export const isSvgDataUrl = (url: string) => url.startsWith('data:image/svg+xml')

const isSvgFile = (file: File) => file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)

/** Draws an image (any format the browser shows) into a PNG data URL, at most `maxHeight` px high. */
export async function imageUrlToPng(url: string, maxHeight = 240): Promise<string> {
  const img = new Image()
  img.src = url
  await img.decode()
  const w = img.naturalWidth || 300
  const h = img.naturalHeight || 100
  const scale = Math.min(1, maxHeight / h)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/png')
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
  if (!isSvgFile(file)) return imageUrlToPng(await readAsDataUrl(file))
  if (file.size > MAX_SVG_BYTES) throw new Error('SVG too large')
  const svg = cleanSvg(await file.text())
  const bytes = new TextEncoder().encode(svg)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  const url = 'data:image/svg+xml;base64,' + btoa(bin)
  await imageUrlToPng(url, 8) // throws if the browser cannot draw it
  return url
}

/** The logo as PNG, for outputs that cannot use SVG (PDF, Word's fallback). PNG/JPG pass through. */
export const logoToPng = (url: string) => (isSvgDataUrl(url) ? imageUrlToPng(url) : Promise.resolve(url))
