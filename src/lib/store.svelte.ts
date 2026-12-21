import { draftEdited } from './revision'
import { newChecklist, type Checklist } from './model'
import { LocalStorageRepository, lastBackup, markBackedUp, requestPersistentStorage } from './storage'
import { Persistence, type PersistStatus } from './persistence'
import sample from '../../samples/quadcopter-basic.json'
import { backupFilename, download, parseFile } from './io'
import { shrinkLogo } from './image'

/** Load and save state, shown by StorageBanner.svelte. */
export const storage = $state<PersistStatus>({ unreadable: null, saveError: null })

const persistence = new Persistence(new LocalStorageRepository(), (s) => Object.assign(storage, s))

export const app = $state({ checklists: persistence.start(() => parseFile(JSON.stringify(sample))) })

$effect.root(() => {
  $effect(() => persistence.save($state.snapshot(app.checklists)))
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

void requestPersistentStorage()

/** When all checklists were last backed up (ISO date), or null. */
export const backup = $state({ last: lastBackup() })

/** Downloads one file with every checklist; Import restores it. */
export function backUpAll() {
  download($state.snapshot(app.checklists), backupFilename())
  backup.last = markBackedUp()
}

/** Start over after the saved data could not be loaded: the next save replaces it. */
export function discardUnreadable() {
  persistence.discardUnreadable($state.snapshot(app.checklists))
}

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
