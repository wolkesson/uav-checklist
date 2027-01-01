<script lang="ts">
  import VersionTag from './lib/components/VersionTag.svelte'
  import StorageBanner from './lib/components/StorageBanner.svelte'
  import { app, addChecklist, backUpAll, importFile } from './lib/store.svelte'
  import { readChecklistFile } from './lib/io'
  import ImportDraftDialog from './lib/components/ImportDraftDialog.svelte'
  import ExportDialog from './lib/components/ExportDialog.svelte'
  import ImportVersionDialog from './lib/components/ImportVersionDialog.svelte'
  import MenuButton, { type MenuItem } from './lib/components/MenuButton.svelte'
  import ChecklistList from './lib/components/ChecklistList.svelte'
  import ChecklistRunner from './lib/components/ChecklistRunner.svelte'
  import PrintView from './lib/print/PrintView.svelte'
  import WordImportReview from './lib/components/WordImportReview.svelte'
  import { clearWordImport, isWordFile, loadWordFile, wordImport } from './lib/wordImport.svelte'
  import { formatHash, parseHash, type View } from './lib/route'
  import IconButton from './lib/components/IconButton.svelte'
  import { DatabaseBackup, Download, ImageUp, Menu, Moon, Plus, SquarePlus, Sun, Upload } from '@lucide/svelte'
  import LogoBanner from './lib/components/LogoBanner.svelte'
  import LogoDialog from './lib/components/LogoDialog.svelte'
  import AddToHomeDialog from './lib/components/AddToHomeDialog.svelte'
  import { canAddToHomeScreen } from './lib/install'
  import { theme, toggleTheme } from './lib/theme.svelte'

  // iOS / iPadOS in a browser tab: offer the steps to add the app to the home screen.
  const showAddToHome = canAddToHomeScreen()
  let addToHomeOpen = $state(false)
  let logoOpen = $state(false)
  let exportOpen = $state(false)

  // Opening a checklist view from the list pushes one history entry; moving between
  // edit/run/print replaces it. So browser Back always returns to the list.
  const url = (v: View) => location.pathname + location.search + formatHash(v)
  let start = parseHash(location.hash)
  // Reloaded during a Word import: nothing was saved and the files are gone, so back to the list.
  if (start.name === 'import') {
    start = { name: 'list' }
    history.replaceState(null, '', url(start))
  }
  // A view opened directly (bookmark/reload without our state) gets a list entry under it.
  if (start.name !== 'list' && !history.state?.fromList) {
    history.replaceState(null, '', url({ name: 'list' }))
    history.pushState({ fromList: true }, '', url(start))
  }
  let view = $state<View>(start)
  // A checklist just created with New checklist: its details open first.
  let freshId = $state<string | null>(null)
  window.addEventListener('popstate', () => { 
    view = parseHash(location.hash)
    if (view.name === 'list') freshId = null
    if (view.name !== 'import') clearWordImport() // Back during the review cancels it
  })

  const current = $derived.by(() => {
    const v = view
    return v.name === 'list' || v.name === 'import' ? undefined : app.checklists.find((c) => c.id === v.id)
  })
  /** What Export starts with: the checklist and revision on the screen. */
  const shown = $derived(current && { checklist: current, rev: view.name === 'edit' ? 'draft' as const : view.name === 'run' || view.name === 'print' ? view.rev : undefined })
  // App menu (☰ in the header): the actions that aren't about one checklist (docs/ui-guidelines.md).
  let importInput: HTMLInputElement | undefined = $state()
  let importError = $state('')
  let importNotes = $state<string[]>([])
  let versionDialog: ImportVersionDialog | undefined = $state()
  let draftDialog: ImportDraftDialog | undefined = $state()
  function newChecklist() {
    freshId = addChecklist().id
    go({ name: 'edit', id: freshId })
  }
  async function onImport(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    importError = ''
    importNotes = []
    const notes: string[] = []
    // Each file is imported whole or not at all; a bad file does not stop the others.
    const errors: string[] = []
    const files = [...(input.files ?? [])]
    input.value = ''
    for (const f of files.filter((f) => !isWordFile(f))) {
      try {
        notes.push(...await importFile(await readChecklistFile(f), { draft: (m) => draftDialog!.ask(m), version: (c) => versionDialog!.ask(c) }))
      } catch (err) {
        errors.push(`“${f.name}” was not imported. ${(err as Error).message}`)
      }
    }
    // A Word file is reviewed before it is saved, one at a time.
    const wordError = await loadWordFile(files.filter(isWordFile))
    if (wordError) errors.push(wordError)
    importError = errors.join('\n')
    importNotes = notes
    if (wordImport.current) go({ name: 'import' })
    else if (view.name !== 'list') go({ name: 'list' }) // show what was imported (or why not)
  }
  const menuItems = $derived<MenuItem[]>([
    { label: 'New checklist', icon: Plus, onselect: newChecklist },
    { label: 'Import checklists', icon: Download, onselect: () => importInput?.click() },
    { label: 'Export checklists', icon: Upload, disabled: !app.checklists.length, onselect: () => (exportOpen = true) },
    { label: 'Back up all checklists', icon: DatabaseBackup, onselect: backUpAll },
    { label: 'Logo', icon: ImageUp, onselect: () => (logoOpen = true) },
    ...(showAddToHome ? [{ label: 'Add to Home Screen', icon: SquarePlus, onselect: () => (addToHomeOpen = true) }] : []),
  ])

  function go(v: View) {
    if (v.name !== 'list') { importError = ''; importNotes = [] }
    if (v.name === 'list') freshId = null
    if (v.name === 'list') {
      if (view.name !== 'list' && history.state?.fromList) history.back()
      else history.replaceState(null, '', url(v))
    } else if (view.name === 'list') history.pushState({ fromList: true }, '', url(v))
    else history.replaceState({ fromList: true }, '', url(v))
    view = v
  }
</script>

<header class="app-header">
  <a class="brand" href="./" onclick={(e) => { e.preventDefault(); go({ name: 'list' }) }}>
    <img src="./favicon.svg" width="36" height="36" alt="" />
    <span class="wordmark">UAV Checklist</span>
  </a>
  <span class="spacer"></span>
  <!-- Light switch: the system setting is the default (theme.svelte.ts). Kept outside the menu. -->
  <IconButton icon={theme.current === 'dark' ? Sun : Moon} tipAlign="end"
    label={theme.current === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} onclick={toggleTheme} />
  <MenuButton label="Menu" icon={Menu} items={menuItems} />
  <input bind:this={importInput} type="file" accept=".json,application/json,.docx,.doc" multiple hidden onchange={onImport}
    aria-label="Import checklists" />
</header>

<main>
  <StorageBanner />
  <LogoBanner onChoose={() => (logoOpen = true)} />
  {#if view.name === 'print' && current}
    <PrintView checklist={current} rev={view.rev} onDone={() => go({ name: 'list' })} />
  {:else if (view.name === 'run' || view.name === 'edit') && current}
    <!-- One view for Run and Edit, so ticks stay when switching (the address follows the mode). -->
    <ChecklistRunner checklist={current} editing={view.name === 'edit'} openDetails={current.id === freshId}
      onDone={() => go({ name: 'list' })}
      rev={view.name === 'run' ? view.rev : 'draft'}
      onEditing={(on) => go(on ? { name: 'edit', id: current.id } : { name: 'run', id: current.id, rev: current.draft && 'draft' })}
      onOpen={(rev) => go({ name: 'run', id: current.id, rev })}
      onPrint={(rev) => go({ name: 'print', id: current.id, rev })} />
  {:else if view.name === 'import' && wordImport.current}
    <WordImportReview {importError} onDone={() => go({ name: 'list' })} />
  {:else}
    <ChecklistList
      {importError}
      {importNotes}
      onNew={newChecklist}
      onEdit={(id) => go({ name: 'edit', id })}
      onRun={(id) => go({ name: 'run', id })}
      onPrint={(id) => go({ name: 'print', id })}
    />
  {/if}
</main>

<ImportDraftDialog bind:this={draftDialog} />
<ExportDialog bind:open={exportOpen} {shown} />
<ImportVersionDialog bind:this={versionDialog} />
<LogoDialog bind:open={logoOpen} />
<VersionTag />
{#if showAddToHome}<AddToHomeDialog bind:open={addToHomeOpen} />{/if}
