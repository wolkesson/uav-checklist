<script lang="ts">
  import IconButton from './IconButton.svelte'
  import MenuButton, { type MenuItem } from './MenuButton.svelte'

  /**
   * An object's actions in a toolbar: icon buttons as far as there is room, the rest in the "⋯" menu.
   * Takes the width the toolbar has left (at least one button), so put the most used actions first.
   */
  let { label, items }: {
    /** Name of the "⋯" button, e.g. "Checklist actions". */
    label: string
    /** Each needs an icon; without one it stays in the menu. */
    items: MenuItem[]
  } = $props()

  const BUTTON = 40
  const GAP = 8
  let width = $state(0)
  const fits = $derived(Math.floor((width + GAP) / (BUTTON + GAP)))
  // The ⋯ button takes a place of its own.
  const shown = $derived(items.length <= fits && items.every((i) => i.icon) ? items.length : Math.max(0, fits - 1))
  const buttons = $derived(items.slice(0, shown).filter((i) => i.icon))
  const rest = $derived(items.filter((i) => !buttons.includes(i)))
</script>

<div class="actions-fit" bind:clientWidth={width}>
  <!-- By position, so a button whose label changes (Show / Hide changes) keeps the focus. -->
  {#each buttons as item}
    {#if item.icon}<IconButton icon={item.icon} label={item.label} variant={item.danger ? 'danger' : 'default'} disabled={item.disabled} tipAlign="end" onclick={item.onselect} />{/if}
  {/each}
  {#if rest.length}<MenuButton {label} items={rest} />{/if}
</div>

<style>
  .actions-fit { flex: 1 1 0; min-width: 40px; display: flex; gap: 8px; }
</style>
