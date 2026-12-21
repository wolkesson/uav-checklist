import { draftEdited } from './revision'
import { newChecklist, type Checklist } from './model'
import { LocalStorageRepository, type ChecklistRepository } from './storage'
import sample from '../../samples/quadcopter-basic.json'
import { parseFile } from './io'
import { shrinkLogo } from './image'

const repo: ChecklistRepository = new LocalStorageRepository()

function initial(): Checklist[] {
  const saved = repo.load()
  return saved.length ? saved : parseFile(JSON.stringify(sample))
}

export const app = $state({ checklists: initial() })

$effect.root(() => {
  $effect(() => repo.save($state.snapshot(app.checklists)))
})

/**
 * Logos stored by older versions, or in imported files, can be far larger than they ever print.
 * Shrinks them in the background (image.ts, shrinkLogo). The printout looks the same, so this is not
 * an edit: no new draft, no date change, nothing to undo.
 */
async function shrinkLogos(ids: string[]) {
  for (const id of ids) {
    const before = app.checklists.find((c) => c.id === id)?.logo
    const smaller = before && (await shrinkLogo(before))
    const c = app.checklists.find((x) => x.id === id)
    if (smaller && c && c.logo === before) c.logo = smaller
  }
}
if (typeof document !== 'undefined') void shrinkLogos(app.checklists.map((c) => c.id))

export function addChecklist(): Checklist {
  const c = newChecklist()
  app.checklists.push(c)
  return app.checklists[app.checklists.length - 1]
}

export function removeChecklist(id: string) {
  app.checklists = app.checklists.filter((c) => c.id !== id)
}

export function importChecklists(list: Checklist[]) {
  for (const c of list) {
    const i = app.checklists.findIndex((x) => x.id === c.id)
    if (i >= 0) app.checklists[i] = c
    else app.checklists.push(c)
  }
  void shrinkLogos(list.map((c) => c.id))
}

/** Call after every change to a checklist. A draft's revision date follows its edits. */
export function touch(c: Checklist) {
  c.updatedAt = new Date().toISOString()
  draftEdited(c)
}
