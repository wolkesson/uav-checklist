<script lang="ts">
  import { ImageUp } from '@lucide/svelte'
  import { app } from '../store.svelte'

  let { onChoose }: { onChoose: () => void } = $props()
</script>

<!-- Several logos and only one can be used (LogoDialog.svelte): shown above every view until the user chooses. -->
{#if app.logoChoices}
  <div class="logo-banner no-print" role="status">
    <ImageUp size={22} aria-hidden="true" />
    <div class="body">
      {#if app.logo}
        <strong>An imported file has another logo.</strong>
        <p>All checklists use the same logo. Yours is kept until you choose.</p>
      {:else}
        <strong>Your checklists have different logos.</strong>
        <p>All checklists now use the same logo. Printouts have no logo until you choose one.</p>
      {/if}
      <button type="button" class="primary" onclick={onChoose}>Choose logo</button>
    </div>
  </div>
{/if}

<style>
  .logo-banner {
    display: flex; gap: 10px; align-items: flex-start; margin: 0 0 16px; padding: 12px 14px;
    border: 1px solid var(--border); border-left: 6px solid var(--accent); border-radius: 8px; background: var(--card);
  }
  .logo-banner > :global(svg) { flex: none; margin-top: 1px; }
  .body { min-width: 0; }
  p { margin: 4px 0 10px; }
  button { min-height: 40px; font-weight: 600; }
</style>
