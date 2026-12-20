<script lang="ts">
  import VersionTag from './lib/components/VersionTag.svelte'
  import StorageBanner from './lib/components/StorageBanner.svelte'
  import { app, addChecklist } from './lib/store.svelte'
  import ChecklistList from './lib/components/ChecklistList.svelte'
  import ChecklistRunner from './lib/components/ChecklistRunner.svelte'
  import PrintView from './lib/print/PrintView.svelte'
  import { formatHash, parseHash, type View } from './lib/route'
  import IconButton from './lib/components/IconButton.svelte'
  import { Moon, SquarePlus, Sun } from '@lucide/svelte'
  import AddToHomeDialog from './lib/components/AddToHomeDialog.svelte'
  import { canAddToHomeScreen } from './lib/install'
  import { theme, toggleTheme } from './lib/theme.svelte'

  // iOS / iPadOS in a browser tab: offer the steps to add the app to the home screen.
  const showAddToHome = canAddToHomeScreen()
  let addToHomeOpen = $state(false)

  // Opening a checklist view from the list pushes one history entry; moving between
  // edit/run/print replaces it. So browser Back always returns to the list.
  const url = (v: View) => location.pathname + location.search + formatHash(v)
  const start = parseHash(location.hash)
  // A view opened directly (bookmark/reload without our state) gets a list entry under it.
  if (start.name !== 'list' && !history.state?.fromList) {
    history.replaceState(null, '', url({ name: 'list' }))
    history.pushState({ fromList: true }, '', url(start))
  }
  let view = $state<View>(start)
  // A checklist just created with New checklist: its details open first.
  let freshId = $state<string | null>(null)
  window.addEventListener('popstate', () => { view = parseHash(location.hash); if (view.name === 'list') freshId = null })

  const current = $derived.by(() => {
    const v = view
    return v.name === 'list' ? undefined : app.checklists.find((c) => c.id === v.id)
  })
  function go(v: View) {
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
  {#if showAddToHome}
    <IconButton icon={SquarePlus} label="Add to Home Screen" tipAlign="end" onclick={() => (addToHomeOpen = true)} />
  {/if}
  <!-- Light switch: the system setting is the default (theme.svelte.ts). -->
  <IconButton icon={theme.current === 'dark' ? Sun : Moon} tipAlign="end"
    label={theme.current === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} onclick={toggleTheme} />
</header>

<main>
  <StorageBanner />
  {#if view.name === 'print' && current}
    <PrintView checklist={current} onDone={() => go({ name: 'list' })} />
  {:else if (view.name === 'run' || view.name === 'edit') && current}
    <!-- One view for Run and Edit, so ticks stay when switching (the address follows the mode). -->
    <ChecklistRunner checklist={current} editing={view.name === 'edit'} openDetails={current.id === freshId}
      onDone={() => go({ name: 'list' })}
      onEditing={(on) => go({ name: on ? 'edit' : 'run', id: current.id })}
      onPrint={() => go({ name: 'print', id: current.id })} />
  {:else}
    <ChecklistList
      onNew={() => { freshId = addChecklist().id; go({ name: 'edit', id: freshId }) }}
      onEdit={(id) => go({ name: 'edit', id })}
      onRun={(id) => go({ name: 'run', id })}
      onPrint={(id) => go({ name: 'print', id })}
    />
  {/if}
</main>

<VersionTag />
{#if showAddToHome}<AddToHomeDialog bind:open={addToHomeOpen} />{/if}
