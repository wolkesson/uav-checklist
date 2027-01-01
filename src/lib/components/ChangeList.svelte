<script lang="ts">
  import { diffRevisions, type ChangeKind } from '../diff'
  import type { Revision } from '../model'
  import Markup from './Markup.svelte'

  /** What differs between two revisions (diff.ts), as a list that scrolls when it is long. */
  let { from, to, label }: { from: Revision; to: Revision; label: string } = $props()
  const changes = $derived(diffRevisions(from, to))
  const NAME: Record<ChangeKind, string> = { added: 'New', removed: 'Removed', changed: 'Changed', moved: 'Moved' }
</script>

{#if changes.length}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (a scrolling area must be reachable with the keyboard) -->
  <div class="changes" role="region" aria-label={label} tabindex="0">
    <ul>
      {#each changes as c, i (i)}
        <li>
          <span class="kind">{NAME[c.kind]}</span>
          <span class="what">
            <span class="where"><Markup text={c.where || '(no title)'} /></span>
            {#if c.before !== undefined}<span class="before"><Markup text={c.before || '(empty)'} /></span> <span aria-hidden="true">→</span><span class="visually-hidden">now</span>{' '}{/if}<Markup text={c.text || '(empty)'} />
            {#if c.kind === 'changed' && c.before === undefined}{#each c.notes as n, k (k)}<span class="note">{n.label}{#if n.was}{' '}{n.was}{/if}</span>{/each}{/if}
          </span>
        </li>
      {/each}
    </ul>
  </div>
{:else}
  <p class="hint">No changes.</p>
{/if}

<style>
  .changes { max-height: 40dvh; overflow-y: auto; border: 1px solid var(--border); border-radius: 8px; }
  .changes:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
  ul { list-style: none; margin: 0; padding: 0; }
  li { display: flex; gap: 10px; padding: 8px 12px; font-size: .9rem; }
  li + li { border-top: 1px solid var(--border); }
  .kind { flex: none; width: 5em; font-weight: 700; }
  .what { min-width: 0; overflow-wrap: anywhere; }
  .where, .note { display: block; color: var(--muted); font-size: .85rem; }
  .before { color: var(--muted); }
</style>
