<script lang="ts">
  import { isStep, type Checklist } from '../model'
  import Markup from './Markup.svelte'
  import IconButton from './IconButton.svelte'
  import { ArrowLeft, OctagonX, RotateCcw } from '@lucide/svelte'

  let { checklist: c, onDone }: { checklist: Checklist; onDone: () => void } = $props()

  // Run state is deliberately not persisted yet: a run starts clean every time.
  let done = $state<Record<string, boolean>>({})
  // Only check items get tick boxes; notes (and everything in a Notes section) are read, not done.
  const all = $derived(c.sections.flatMap((s) => s.items.filter((i) => isStep(s, i))))
  const count = $derived(all.filter((i) => done[i.id]).length)
  const criticalOpen = $derived(all.filter((i) => i.type === 'critical' && !done[i.id]).length)
</script>

<div class="toolbar">
  <IconButton icon={ArrowLeft} label="Back to checklists" onclick={onDone} />
  <IconButton icon={RotateCcw} label="Reset: untick all items" onclick={() => (done = {})} />
  <span class="progress">{count} / {all.length}{criticalOpen ? ` · ${criticalOpen} critical open` : ''}</span>
</div>

<h1><Markup text={c.title} /></h1>
<p class="muted">{c.aircraft ? `${c.aircraft} · ` : ''}v{c.revision}{#if c.status !== 'released'} · <span class="draft-tag">DRAFT</span>{/if}</p>

{#each c.sections as s (s.id)}
  <h2 class="sec-{s.style ?? 'normal'}"><Markup text={s.title} /></h2>
  <ul class="run sec-{s.style ?? 'normal'}" class:notes={s.style === 'notes'}>
    {#each s.items as item (item.id)}
      <li class:done={done[item.id]} class:critical={item.type === 'critical'} class:bullet={item.type === 'bullet'}
        class:abort={item.type === 'abort'} class:warning={item.type === 'warning'}>
        {#if isStep(s, item)}
          <label>
            <input type="checkbox" bind:checked={done[item.id]} />
            <span class="text"><Markup text={item.text} />{#if item.type === 'critical'}<span class="visually-hidden"> (critical)</span>{/if}</span>
            <span class="dots"></span>
            <span class="expected"><Markup text={item.expected ?? ''} /></span>
          </label>
        {:else}
          <div class="info-row">
            {#if item.type === 'abort'}<span class="abort-icon"><OctagonX size={18} aria-hidden="true" /></span>{/if}
            <span class="text"><Markup text={item.text} /></span>
            <span class="dots"></span>
            <span class="expected"><Markup text={item.expected ?? ''} /></span>
          </div>
        {/if}
      </li>
    {/each}
  </ul>
{/each}

{#if all.length && count === all.length}<p class="complete" role="status">Checklist complete.</p>{/if}

<style>
  .draft-tag { color: var(--draft-fg); font-weight: 700; }
  .bullet label, .bullet .info-row { padding-left: 28px; }
  /* Rows without a tick box line up with the text of rows that have one. */
  .info-row { display: flex; align-items: center; gap: 10px; padding: 10px 4px 10px 32px; border-bottom: 1px solid var(--border); min-height: 44px; }
  .notes .info-row { padding-left: 4px; border-bottom: none; min-height: 0; padding-block: 4px; }
  .notes .expected { font-family: inherit; font-weight: 400; text-transform: none; letter-spacing: normal; }
  /* Colours follow the convention in docs/ui-guidelines.md: a bar on the left plus a light tint.
     Blue = information, Green = normal / go, Emergency = red; Warning notes yellow. */
  h2.sec-info, h2.sec-green, h2.sec-emergency { padding: 6px 10px; border-left: 6px solid var(--bar); background: var(--tint); color: var(--ink); border-radius: 0 4px 0 0; margin-bottom: 0; }
  .run.sec-info, .run.sec-green, .run.sec-emergency { border-left: 6px solid var(--bar); background: var(--tint); }
  .sec-info { --bar: var(--box-info); --tint: var(--box-info-tint); --ink: var(--box-info-ink); }
  .sec-green { --bar: var(--box-green); --tint: var(--box-green-tint); --ink: var(--box-green-ink); }
  .sec-emergency { --bar: var(--box-emergency); --tint: var(--box-emergency-tint); --ink: var(--box-emergency-ink); }
  .run.sec-info .expected, .run.sec-green .expected, .run.sec-emergency .expected { color: var(--ink); }
  .warning .info-row { background: var(--warning-tint); box-shadow: inset 6px 0 0 var(--warning-bar); }
  .warning .expected { color: var(--warning); }
  /* Abort: stop icon and bold red text, no tint, so it never looks like a red (emergency) section. */
  .abort .info-row { padding-left: 4px; }
  .abort-icon { display: inline-grid; width: 18px; color: var(--abort); }
  .abort .expected, .abort .text { color: var(--abort); font-weight: 700; }
  /* Critical: red bold text and a red tick box (same as in print). */
  .critical .text, .critical .expected { color: var(--critical); font-weight: 700; }
  .critical input[type=checkbox] {
    appearance: none; box-sizing: border-box; width: 16px; height: 16px; min-width: 0; min-height: 0; padding: 0; margin: 0 2px; flex: none; cursor: pointer;
    border: 2px solid var(--critical); border-radius: 3px; background: var(--bg);
  }
  .critical input[type=checkbox]:checked {
    background: var(--critical) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M20 6 9 17l-5-5'/%3E%3C/svg%3E") center / 12px no-repeat;
  }
  .critical input[type=checkbox]:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
</style>
