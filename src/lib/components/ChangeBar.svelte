<script lang="ts">
  import type { Change } from '../diff'
  import { plainText } from '../markup'
  import Markup from './Markup.svelte'

  /**
   * The bar in the margin of a row, heading or title that differs from the released revision, while editing.
   * Hovering it, tapping it or reaching it with the keyboard shows what changed. Needs a positioned parent.
   */
  let { changes }: { changes: Change[] | undefined } = $props()

  let open = $state(false)
  let button: HTMLButtonElement | undefined = $state()
  const lines = $derived((changes ?? []).map((ch) => {
    if (ch.kind !== 'changed') return { lead: ch.kind === 'added' ? 'New' : 'Moved' }
    const lead = ch.part === 'details' ? `${ch.where} was` : ch.where.startsWith('Box style') ? 'Box style was' : 'Was'
    return { lead, was: ch.was?.trim() || 'empty' }
  }))
</script>

<svelte:window onpointerdown={(e) => { if (open && !button?.contains(e.target as Node)) open = false }} />

{#if lines.length}
  <button type="button" class={['change-bar', { open }]} bind:this={button}
    aria-label={`Change: ${lines.map((l) => `${l.lead}${l.was ? ` ${plainText(l.was)}` : ''}`).join('; ')}`}
    onclick={() => (open = !open)} onblur={() => (open = false)}>
    <span class="tip" aria-hidden="true">
      {#each lines as l, i (i)}<span class="line">{l.lead}{#if l.was}{' '}<strong><Markup text={l.was} /></strong>{/if}</span>{/each}
    </span>
  </button>
{/if}

<style>
  /* The bar is 4 px wide, as in Run; the button round it is 24 px, so it can be hit (WCAG 2.5.8). */
  .change-bar { position: absolute; left: -16px; top: 0; bottom: 0; width: 24px; min-height: 0; padding: 0; border: none; border-radius: 4px; background: none; cursor: help; }
  .change-bar::before { content: ''; position: absolute; left: 6px; top: 0; bottom: 0; width: 4px; background: var(--fg); }
  .change-bar:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
  .tip {
    display: none; position: absolute; left: 14px; top: calc(100% + 4px); z-index: 20;
    width: max-content; max-width: min(360px, calc(100vw - 40px)); padding: 6px 10px; border-radius: 5px;
    background: var(--tip-bg); color: var(--tip-fg); text-align: left; overflow-wrap: anywhere;
    font-size: .85rem; font-weight: 400; line-height: 1.35; text-transform: none; letter-spacing: normal;
  }
  .line { display: block; }
  .open .tip, .change-bar:focus-visible .tip { display: block; }
  @media (hover: hover) { .change-bar:hover .tip { display: block; } }
  :global(.is-dragging) .tip { display: none !important; }
</style>
