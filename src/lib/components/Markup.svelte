<script lang="ts">
  import { parseMarkup } from '../markup'
  let { text }: { text: string } = $props()
  // GUI styles (.gui-btn, .gui-menu, .gui-sep) are global in app.css: Markup is used on screen and in print.
</script>

{#each parseMarkup(text ?? '') as r, i (i)}{#if r.gui === 'button'}<span class="gui-btn">{r.text}</span>{:else if r.gui === 'menu'}<span class="gui-menu">{r.text}</span>{:else if r.gui === 'menu-sep'}<span class="gui-sep">{r.text}</span>{:else if r.sup}<sup>{r.text}</sup>{:else if r.bold && r.italic}<strong><em>{r.text}</em></strong>{:else if r.bold}<strong>{r.text}</strong>{:else if r.italic}<em>{r.text}</em>{:else if r.underline}<u>{r.text}</u>{:else}{r.text}{/if}{/each}
