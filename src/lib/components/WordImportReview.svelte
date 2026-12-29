<script lang="ts">
  import { ArrowLeft, Info, TriangleAlert } from '@lucide/svelte'
  import { ITEM_TYPE_GROUPS, isStep, itemType, setItemType, type ItemType } from '../model'
  import { plainText } from '../markup'
  import { revisionText } from '../revision'
  import { app } from '../store.svelte'
  import { acceptWordImport, clearWordImport, wordImport } from '../wordImport.svelte'
  import { reviewRows } from '../word/reviewRows'
  import IconButton from './IconButton.svelte'
  import Markup from './Markup.svelte'

  /** Review of a Word file before it is saved (docs/ui-guidelines.md, "Importing Word files"). */
  let { importError = '', onDone }: { importError?: string; onDone: () => void } = $props()

  const uid = $props.id()
  const current = $derived(wordImport.current)
  const c = $derived(current?.checklist)
  const flagged = $derived(current ? Object.keys(current.flags).length : 0)
  const important = $derived(current?.findings.filter((f) => f.important) ?? [])
  const minor = $derived(current?.findings.filter((f) => !f.important) ?? [])
  const sameTitle = $derived(!!c && app.checklists.some((x) => plainText(x.title).trim() === plainText(c.title).trim()))
  const toCheck = $derived(current && c ? reviewRows(c.sections, current.flags) : [])
  const total = $derived(c?.sections.reduce((n, s) => n + s.items.length, 0) ?? 0)
  let heading: HTMLHeadingElement | undefined = $state()

  // A new file starts at the top, with focus on the heading so screen readers announce it.
  $effect(() => {
    if (!current?.fileName) return
    window.scrollTo(0, 0)
    heading?.focus({ preventScroll: true })
  })

  async function accept() {
    await acceptWordImport()
    onDone()
  }
  function cancel() {
    clearWordImport()
    onDone()
  }
</script>

{#snippet findingList(list: typeof important)}
  <ul>
    {#each list as f (f.title)}
      <li>
        <strong>{f.title}.</strong> {f.detail}
        {#if f.examples.length}
          <ul class="examples">{#each f.examples as e, i (i)}<li>{e}</li>{/each}</ul>
        {/if}
      </li>
    {/each}
  </ul>
{/snippet}

{#if current && c}
  <div class="toolbar">
    <IconButton icon={ArrowLeft} label="Cancel import" onclick={cancel} />
  </div>

  <h1 bind:this={heading} tabindex="-1">Review Word import</h1>
  <p class="muted file">{current.fileName} · Nothing is saved yet. Compare it with the Word file before you use it.</p>
  {#if importError}<p class="error import-error" role="alert">{importError}</p>{/if}

  <div class="fields names">
    <label>Title <input id="{uid}-title" bind:value={c.title} /></label>
    <label>Aircraft <input id="{uid}-aircraft" bind:value={c.aircraft} /></label>
    <label>Class <input bind:value={c.safetyClass} placeholder="e.g. K2" /></label>
  </div>
  <p class="muted meta">
    {revisionText(c)}{#if c.effectivity}{' · '}{c.effectivity}{/if}
    {#if current.logoUrl}<img src={current.logoUrl} alt="Logo from the Word file" />{/if}
  </p>
  {#if sameTitle}<p class="note-line">A checklist with this title is already in the app. This one is added as a separate checklist.</p>{/if}

  {#if important.length}
    <section class="panel caution" aria-labelledby="{uid}-important">
      <h2 id="{uid}-important"><TriangleAlert size={20} aria-hidden="true" />Not imported or changed</h2>
      {@render findingList(important)}
    </section>
  {/if}
  {#if minor.length}
    <section class="panel" aria-labelledby="{uid}-minor">
      <h2 id="{uid}-minor"><Info size={20} aria-hidden="true" />Good to know</h2>
      {@render findingList(minor)}
    </section>
  {/if}

  <h2>Rows to check</h2>
  {#if flagged}
    <p class="muted">{flagged === 1 ? '1 row is' : `${flagged} rows are`} uncertain, shown with the row before and after. All {total} rows are imported.</p>
  {:else}
    <p class="muted">No uncertain rows found. All {total} rows are imported.</p>
  {/if}

  {#each toCheck as { section: s, rows } (s.id)}
    <section class="box sec-{s.style ?? 'normal'}">
      <h3><Markup text={s.title} /></h3>
      <ul class="rows">
        {#each rows as r, i ('hidden' in r ? `hidden-${i}` : r.item.id)}
          {#if 'hidden' in r}
            <li class="hidden-rows">{r.hidden === 1 ? '1 more row' : `${r.hidden} more rows`}</li>
          {:else}
            {const item = $derived(r.item)}
            {const why = $derived(current.flags[item.id])}
            <li class={[`type-${itemType(item)}`, { indented: item.indent === 1, flagged: r.uncertain }]}>
              <div class="line">
                <span class={["tick", { none: !isStep(s, item) }]} aria-hidden="true"></span>
                <span class="text"><Markup text={item.text} />{#if itemType(item) !== 'check'}<span class="visually-hidden"> ({itemType(item)})</span>{/if}</span>
                {#if item.expected}<span class="expected"><Markup text={item.expected} /></span>{/if}
              </div>
              {#if r.uncertain}
                <div class="why">
                  <span id="{uid}-{item.id}"><TriangleAlert size={16} aria-hidden="true" />{why}</span>
                  <select aria-label="Item type of {plainText(item.text)}" aria-describedby="{uid}-{item.id}" value={itemType(item)}
                    onchange={(e) => setItemType(item, e.currentTarget.value as ItemType)}>
                    {#each ITEM_TYPE_GROUPS as g (g.label)}
                      <optgroup label={g.label}>{#each g.types as t (t.value)}<option value={t.value}>{t.label}</option>{/each}</optgroup>
                    {/each}
                  </select>
                </div>
              {/if}
            </li>
          {/if}
        {/each}
      </ul>
    </section>
  {/each}

  <div class="bottom">
    <button type="button" onclick={cancel}>Cancel</button>
    <button type="button" class="primary" onclick={accept}>Import as draft</button>
  </div>
{/if}

<style>
  h1:focus { outline: none; }
  .error { color: var(--danger); white-space: pre-line; }
  .file { margin: 0 0 16px; overflow-wrap: anywhere; }
  /* Class is about three letters long. */
  .names { grid-template-columns: 1fr 1fr 5rem; margin-bottom: 8px; }
  .names input { min-height: 40px; min-width: 0; width: 100%; }
  @media (max-width: 520px) {
    .names { grid-template-columns: 1fr 5rem; }
    .names label:first-child { grid-column: 1 / -1; }
  }
  .meta { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin: 0 0 12px; }
  /* Logos are made for white paper. */
  .meta img { max-height: 36px; max-width: 150px; background: #fff; padding: 4px; border-radius: 4px; }
  .note-line { margin: 0 0 12px; }
  .panel { border: 1px solid var(--border); border-left: 6px solid var(--box-info); border-radius: 8px; background: var(--card); padding: 12px 16px; margin-bottom: 12px; }
  .panel.caution { border-left-color: var(--caution-bar); background: var(--caution-tint); }
  .panel h2 { display: flex; align-items: center; gap: 8px; margin: 0 0 8px; font-size: 1rem; text-transform: none; letter-spacing: normal; }
  .panel ul { margin: 0; padding-left: 20px; display: grid; gap: 8px; }
  .panel .examples { gap: 2px; margin-top: 4px; overflow-wrap: anywhere; }
  .box { border: 1px solid var(--border); border-left: 6px solid var(--bar, var(--border)); border-radius: 8px; background: var(--card); margin: 8px 0 12px; }
  .box h3 { margin: 0; padding: 8px 12px; font-size: 1rem; background: var(--tint, transparent); color: var(--ink, inherit); border-bottom: 1px solid var(--border); overflow-wrap: anywhere; }
  .sec-info { --bar: var(--box-info); --tint: var(--box-info-tint); --ink: var(--box-info-ink); }
  .sec-green { --bar: var(--box-green); --tint: var(--box-green-tint); --ink: var(--box-green-ink); }
  .sec-emergency { --bar: var(--box-emergency); --tint: var(--box-emergency-tint); --ink: var(--box-emergency-ink); }
  .sec-notes { border-style: dashed; }
  .rows { list-style: none; margin: 0; padding: 0; }
  .rows li { padding: 6px 12px; border-bottom: 1px solid var(--border); }
  .rows li:last-child { border-bottom: none; }
  .rows li.indented { padding-left: 40px; }
  .line { display: flex; gap: 10px; align-items: baseline; }
  .tick { flex: none; width: 14px; height: 14px; border: 2px solid var(--muted); border-radius: 3px; align-self: center; }
  .tick.none { visibility: hidden; }
  .text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .expected { font-family: var(--font-mono); font-weight: 700; text-align: right; max-width: 60%; overflow-wrap: anywhere; }
  .type-critical .line { color: var(--critical); font-weight: 700; }
  .type-critical .tick { border-color: var(--critical); }
  .type-abort .line { color: var(--abort); font-weight: 700; }
  .type-caution { background: var(--caution-tint); }
  .type-warning { background: var(--warning-tint); }
  .rows .hidden-rows { padding-block: 4px; color: var(--muted); font-size: .85rem; text-align: center; }
  .rows li.flagged { box-shadow: inset 4px 0 0 var(--caution-bar); }
  .why { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 12px; margin: 4px 0 2px 24px; font-size: .9rem; color: var(--caution); }
  .why span { flex: 1 1 240px; }
  .why :global(svg) { vertical-align: -3px; margin-right: 6px; }
  .why select { min-height: 40px; font-family: inherit; font-size: 1rem; color: var(--fg); background: var(--bg); border: 1px solid var(--border); border-radius: 6px; padding: 0 8px; }
  .why select:focus-visible, .bottom button:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
  .bottom {
    position: sticky; bottom: 0; z-index: 6; display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px;
    padding: 12px 0; background: var(--bg); border-top: 1px solid var(--border);
  }
  .bottom button { min-height: 44px; padding: 6px 16px; }
  .bottom .primary { font-weight: 600; }
</style>
