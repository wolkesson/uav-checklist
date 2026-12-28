/** Word files waiting for review. Nothing is saved until the user imports them one by one. */
import { imageFileToLogo } from './image'
import { LIMITS } from './import'
import { importChecklists } from './store.svelte'
import type { WordImport } from './word/readWord'

export const wordImport = $state<{ queue: WordImport[]; total: number }>({ queue: [], total: 0 })

/** .doc is included so that it gets an explanation instead of "not valid JSON". */
export const isWordFile = (f: File) => /\.docx?$/i.test(f.name)

/**
 * Reads the files on this device and adds them to the queue. Returns an error for each file that
 * could not be read. The reader is loaded on demand, like the exporters.
 */
export async function loadWordFiles(files: File[]): Promise<string[]> {
  if (!files.length) return []
  const queue: WordImport[] = []
  const errors: string[] = []
  try {
    const { readWord, logoFinding } = await import('./word/readWord')
    for (const f of files) {
      try {
        if (f.size > LIMITS.fileBytes) throw new Error(`File is too large (the limit is ${LIMITS.fileBytes / 1024 / 1024} MB)`)
        const w = await readWord(await f.arrayBuffer(), f.name)
        if (w.logo) {
          try {
            w.checklist.logo = await imageFileToLogo(new File([w.logo.data], w.logo.name, { type: mime(w.logo.name) }))
          } catch {
            w.findings.unshift(logoFinding(w.logo.name))
          }
          delete w.logo
        }
        queue.push(w)
      } catch (e) {
        errors.push(`“${f.name}” was not imported. ${(e as Error).message}`)
      }
    }
  } catch (e) {
    errors.push(`Word import could not start: ${(e as Error).message}`)
  }
  wordImport.queue.push(...queue)
  wordImport.total += queue.length
  return errors
}

const mime = (name: string) => {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase()
  return `image/${ext === 'jpg' ? 'jpeg' : ext === 'svg' ? 'svg+xml' : ext}`
}

/** Saves the first file in the queue as a draft and moves on to the next. */
export function acceptWordImport() {
  const w = wordImport.queue[0]
  if (w) importChecklists([$state.snapshot(w.checklist)])
  skipWordImport()
}

export const skipWordImport = () => { wordImport.queue.shift() }

export function clearWordImport() {
  wordImport.queue = []
  wordImport.total = 0
}
