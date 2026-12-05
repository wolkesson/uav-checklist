<script lang="ts">
  import { isStep, type Checklist } from '../model'
  import Markup from './Markup.svelte'
  import IconButton from './IconButton.svelte'
  import { ArrowLeft, OctagonX, RotateCcw, TriangleAlert } from '@lucide/svelte'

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
      <li class:done={done[item.id]} class:critical={item.type === 'critical'} class:bullet={item.indent === 1}
        class:abort={item.type === 'abort'} class:caution={item.type === 'caution'} class:warning={item.type === 'warning'}>
        {#snippet content()}
          <span class="text">{#if item.type === 'caution' || item.type === 'warning' || item.type === 'abort'}<span class="visually-hidden">{item.type}: </span>{/if}<Markup text={item.text} />{#if item.type === 'critical'}<span class="visually-hidden"> (critical)</span>{/if}</span>
          {#if item.expected?.trim()}
            <span class="dots"></span>
            <span class="expected"><Markup text={item.expected} /></span>
          {/if}
        {/snippet}
        <!-- Every row has the same marker slot (tick box, icon or empty), so all text starts at the same x. -->
        {#if isStep(s, item)}
          <label class="row">
            <span class="mark"><input type="checkbox" bind:checked={done[item.id]} /></span>
            {@render content()}
          </label>
        {:else}
          <div class="row info-row">
            <span class="mark">
              {#if item.type === 'abort'}<OctagonX size={18} aria-hidden="true" />{/if}
              {#if item.type === 'warning'}<TriangleAlert size={18} aria-hidden="true" />{/if}
            </span>
            {@render content()}
          </div>
        {/if}
      </li>
    {/each}
  </ul>
{/each}

{#if all.length && count === all.length}<p class="complete" role="status">Checklist complete.</p>{/if}

<style>
  .draft-tag { color: var(--draft-fg); font-weight: 700; }
  /* Row layout, the same for every row: [10 px][24 px marker slot][10 px gap][text]. The coloured
     bar of a caution/warning row is drawn inside the 10 px edge, so it never moves the text. */
  .run li .row { display: flex; align-items: center; gap: 10px; padding: 10px 4px 10px 10px; min-height: 44px; border-bottom: 1px solid var(--border); }
  .mark { flex: none; width: 24px; display: grid; place-items: center; }
  .text { min-width: 0; }
  /* Size to the value and sit at the right edge (overrides the editor's fixed 140px .row .expected). */
  .run li .row .expected { flex: 0 1 auto; max-width: 50%; text-align: right; }
  /* Indented: the content moves one marker slot to the right; background and bar stay at the edge. */
  .run li.bullet .row { padding-left: 44px; }
  .notes .row { border-bottom: none; min-height: 0; padding-block: 4px; }
  .notes .expected { font-family: inherit; font-weight: 400; text-transform: none; letter-spacing: normal; }
  /* Colours follow the convention in docs/ui-guidelines.md: a bar on the left plus a light tint.
     Blue = information, Green = normal / go, Emergency = red; Caution notes yellow, Warning notes red. */
  h2.sec-info, h2.sec-green, h2.sec-emergency { padding: 6px 10px; border-left: 6px solid var(--bar); background: var(--tint); color: var(--ink); border-radius: 0 4px 0 0; margin-bottom: 0; }
  .run.sec-info, .run.sec-green, .run.sec-emergency { border-left: 6px solid var(--bar); background: var(--tint); }
  .sec-info { --bar: var(--box-info); --tint: var(--box-info-tint); --ink: var(--box-info-ink); }
  .sec-green { --bar: var(--box-green); --tint: var(--box-green-tint); --ink: var(--box-green-ink); }
  .sec-emergency { --bar: var(--box-emergency); --tint: var(--box-emergency-tint); --ink: var(--box-emergency-ink); }
  .run.sec-info .expected, .run.sec-green .expected, .run.sec-emergency .expected { color: var(--ink); }
  .caution .info-row { background: var(--caution-tint); box-shadow: inset 6px 0 0 var(--caution-bar); }
  .caution .expected { color: var(--caution); }
  /* Warning: red tint and bar plus a triangle icon, bold red text. */
  .warning .info-row { background: var(--warning-tint); box-shadow: inset 6px 0 0 var(--warning-bar); }
  .warning .mark, .warning .text, .warning .expected { color: var(--warning); font-weight: 700; }
  /* Abort: stop icon and bold red text, no tint, so it never looks like a red (emergency) section. */
  .abort .mark { color: var(--abort); }
  .abort .expected, .abort .text { color: var(--abort); font-weight: 700; }
  /* Critical: red bold text and a red tick box (same as in print). */
  .critical .text, .critical .expected { color: var(--critical); font-weight: 700; }
  .critical input[type=checkbox] { --tick: var(--critical); border-color: var(--critical); }
</style>
