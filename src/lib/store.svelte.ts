import { type Merge } from './revision'
import { seenRevisions } from './changes'
import { mergeLogos, newChecklist, type AppData, type Checklist } from './model'
import { LocalStorageRepository, lastBackup, markBackedUp, requestPersistentStorage } from './storage'
import { Persistence, type PersistStatus } from './persistence'
import sample from '../../samples/quadcopter-basic.json'
import { backupFilename, checklistFile, download, parseFile, planImport, safeFilename, type FileContent } from './io'
import { shrinkLogo } from './image'

/** Load and save state, shown by StorageBanner.svelte. */
export const storage = $state<PersistStatus>({ unreadable: null, saveError: null })

const persistence = new Persistence(new LocalStorageRepository(), (s) => Object.assign(storage, s))

const start = persistence.start(() => parseFile(JSON.stringify(sample)))
/** Everything the app stores. `logo` is the one logo for all printouts (ADR 0008). */
export const app: AppData = $state({ checklists: start.checklists, logo: start.logo, logoChoices: start.logoChoices })

$effect.root(() => {
  $effect(() => persistence.save($state.snapshot(app)))
})

/**
 * A logo stored by an older version, or from an imported file, can be far larger than it ever prints.
 * Shrinks it in the background (image.ts, shrinkLogo); the printout looks the same.
 */
async function shrinkAppLogo() {
  const before = app.logo
  const smaller = before && (await shrinkLogo(before))
  if (smaller && app.logo === before) app.logo = smaller
}
if (typeof document !== 'undefined') void shrinkAppLogo()

/** Sets the logo for all printouts, or removes it. Any open choice between logos is settled by this. */
export function setLogo(logo: string | undefined) {
  app.logo = logo
  app.logoChoices = undefined
  void shrinkAppLogo()
}

void requestPersistentStorage()

/** When all checklists were last backed up (ISO date), or null. */
export const backup = $state({ last: lastBackup() })

/** Downloads one file with every checklist; Import restores it. */
export function backUpAll() {
  download($state.snapshot(app), backupFilename(), new Date().toISOString())
  backup.last = markBackedUp()
}

/** Start over after the saved data could not be loaded: the next save replaces it. */
export function discardUnreadable() {
  persistence.discardUnreadable($state.snapshot(app))
}

export function addChecklist(): Checklist {
  const c = newChecklist()
  app.checklists.push(c)
  return app.checklists[app.checklists.length - 1]
}

export function removeChecklist(id: string) {
  app.checklists = app.checklists.filter((c) => c.id !== id)
  seenRevisions.set(id)
}

/**
 * Adds the (validated) contents of one file, all in one step, and returns what it did. Another logo than
 * the app's becomes a choice. `chooseDraft` rejects to cancel; then nothing is changed.
 */
export async function importFile(file: AppData, chooseDraft: (m: Merge) => Promise<Merge>): Promise<string[]> {
  const { checklists, notes } = await planImport($state.snapshot(app.checklists) as Checklist[], file.checklists, chooseDraft)
  const { logo, logoChoices } = mergeLogos($state.snapshot(app), file)
  app.checklists = checklists
  app.logo = logo
  app.logoChoices = logoChoices
  void shrinkAppLogo()
  return notes
}

/** Downloads one checklist as a file, with the logo (io.ts, checklistFile). */
export function exportChecklist(c: Checklist, what: FileContent = 'current') {
  const file = checklistFile($state.snapshot(c) as Checklist, what, app.logo)
  // An earlier version is named by its number, so it isn't taken for the current one.
  download(file, safeFilename(file.checklists[0].title + (typeof what === 'number' ? ` v${what}` : '')))
}

/** Call after every change to the content of a draft. */
export { draftEdited as touch } from './revision'
