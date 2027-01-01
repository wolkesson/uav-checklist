<script lang="ts">
  import { DatabaseBackup, TriangleAlert, Upload } from '@lucide/svelte'
  import { backUpAll, discardUnreadable, storage } from '../store.svelte'
  import { downloadText } from '../io'
  import ConfirmDialog from './ConfirmDialog.svelte'

  let confirmOpen = $state(false)

  function exportUnreadable() {
    if (storage.unreadable) downloadText(storage.unreadable.raw, `uav-checklists-unreadable-${new Date().toISOString().slice(0, 10)}.json`)
  }
</script>

<!-- Data safety: never a silent loss. Shown above every view until the problem is gone. -->
{#if storage.unreadable}
  <div class="storage-banner no-print" role="alert">
    <TriangleAlert size={22} aria-hidden="true" />
    <div class="body">
      <strong>{storage.unreadable.message}</strong>
      {#if storage.unreadable.reason === 'newer'}
        <p>Open the latest version of the app to use them. They are kept as they are, and nothing you do here is saved
          until you start over.</p>
      {:else}
        <p>They are kept as they are, and nothing you do here is saved until you start over. Export them first: the file
          can help to recover the checklists.</p>
      {/if}
      <div class="buttons">
        <button class="primary icon-text" onclick={exportUnreadable}><Upload size={20} aria-hidden="true" />Export saved data</button>
        <button class="danger" onclick={() => (confirmOpen = true)}>Start over</button>
      </div>
    </div>
  </div>
{:else if storage.saveError}
  <div class="storage-banner no-print" role="alert">
    <TriangleAlert size={22} aria-hidden="true" />
    <div class="body">
      <strong>{storage.saveError.message}</strong>
      {#if storage.saveError.reason === 'quota'}
        <p>Back up now so nothing is lost. Then delete checklists or earlier versions you don't need (open a checklist, then Revisions in its toolbar or ⋯ menu), or use a smaller logo.</p>
      {:else}
        <p>The browser may be in private mode or set to block site data. Back up now so nothing is lost.</p>
      {/if}
      <div class="buttons">
        <button class="primary icon-text" onclick={backUpAll}><DatabaseBackup size={20} aria-hidden="true" />Back up all checklists</button>
      </div>
    </div>
  </div>
{/if}

<ConfirmDialog
  bind:open={confirmOpen}
  title="Start over?"
  message="The saved checklists that could not be read are replaced, on this device, by what is open now. This cannot be undone. Export them first if you may need them."
  confirmLabel="Replace saved data"
  onconfirm={discardUnreadable}
/>

<style>
  .storage-banner {
    display: flex; gap: 10px; align-items: flex-start; margin: 0 0 16px; padding: 12px 14px;
    border: 1px solid var(--warning-bar); border-left-width: 6px; border-radius: 8px;
    background: var(--warning-tint); color: var(--fg);
  }
  .storage-banner > :global(svg) { flex: none; color: var(--warning); margin-top: 1px; }
  .body { min-width: 0; }
  strong { color: var(--warning); }
  p { margin: 4px 0 10px; }
  .buttons { display: flex; flex-wrap: wrap; gap: 8px; }
  .buttons button { min-height: 40px; font-weight: 600; }
  .icon-text { display: inline-flex; align-items: center; gap: 8px; }
</style>
