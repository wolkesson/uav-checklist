/** The Word file being reviewed. Nothing is saved until the user imports it. */
import { imageFileToLogo } from './image'
import { LIMITS } from './import'
import { importFile } from './store.svelte'
import type { WordImport } from './word/readWord'

/** What the reader found, with the logo ready to store (`logoUrl`) instead of as it is in the file. */
type Review = Omit<WordImport, 'logo'> & { logoUrl?: string }

export const wordImport = $state<{ current: Review | null }>({ current: null })

/** .doc is included so that it gets an explanation instead of "not valid JSON". */
export const isWordFile = (f: File) => /\.docx?$/i.test(f.name)

/**
 * Reads the chosen Word file on this device, ready for review. One at a time: with more, none is read.
 * Returns what went wrong, or nothing. The reader is loaded on demand, like the exporters.
 */
export async function loadWordFile(files: File[]): Promise<string | undefined> {
  if (!files.length) return
  if (files.length > 1) return 'No Word file was imported. Choose one Word file at a time, as each one is reviewed before it is saved.'
  const [f] = files
  try {
    if (f.size > LIMITS.fileBytes) throw new Error(`File is too large (the limit is ${LIMITS.fileBytes / 1024 / 1024} MB)`)
    const { readWord, logoFinding } = await import('./word/readWord')
    const { logo, ...w }: WordImport = await readWord(await f.arrayBuffer(), f.name)
    const review: Review = w
    if (logo) {
      try {
        review.logoUrl = await imageFileToLogo(new File([logo.data], logo.name, { type: mime(logo.name) }))
      } catch {
        review.findings.unshift(logoFinding(logo.name))
      }
    }
    wordImport.current = review
  } catch (e) {
    return `“${f.name}” was not imported. ${(e as Error).message}`
  }
}

const mime = (name: string) => {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase()
  return `image/${ext === 'jpg' ? 'jpeg' : ext === 'svg' ? 'svg+xml' : ext}`
}

/** Saves the reviewed checklist as a draft. Its logo never replaces the user's without asking (ADR 0008). */
export async function acceptWordImport() {
  const w = $state.snapshot(wordImport.current)
  // It gets a new id, so there is never another version or draft to choose between.
  if (w) await importFile({ checklists: [w.checklist], logo: w.logoUrl }, { draft: async (m) => m, version: async () => 'keep' })
  clearWordImport()
}

export function clearWordImport() {
  wordImport.current = null
}
