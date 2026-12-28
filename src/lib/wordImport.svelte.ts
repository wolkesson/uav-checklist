/** The Word file being reviewed. Nothing is saved until the user imports it. */
import { imageFileToLogo } from './image'
import { LIMITS } from './import'
import { importChecklists } from './store.svelte'
import type { WordImport } from './word/readWord'

export const wordImport = $state<{ current: WordImport | null }>({ current: null })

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
    const w = await readWord(await f.arrayBuffer(), f.name)
    if (w.logo) {
      try {
        w.checklist.logo = await imageFileToLogo(new File([w.logo.data], w.logo.name, { type: mime(w.logo.name) }))
      } catch {
        w.findings.unshift(logoFinding(w.logo.name))
      }
      delete w.logo
    }
    wordImport.current = w
  } catch (e) {
    return `“${f.name}” was not imported. ${(e as Error).message}`
  }
}

const mime = (name: string) => {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase()
  return `image/${ext === 'jpg' ? 'jpeg' : ext === 'svg' ? 'svg+xml' : ext}`
}

/** Saves the reviewed checklist as a draft. */
export function acceptWordImport() {
  if (wordImport.current) importChecklists([$state.snapshot(wordImport.current.checklist)])
  clearWordImport()
}

export function clearWordImport() {
  wordImport.current = null
}
