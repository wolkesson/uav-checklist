<script lang="ts">
  import { tick } from 'svelte'
  import { Check, ChevronDown, OctagonX, TriangleAlert } from '@lucide/svelte'
  import { ITEM_TYPE_GROUPS, type ItemType } from '../model'

  /**
   * The row's marker (tick box or note icon) as a dropdown of item types, for the row being
   * edited. Looks like the marker in Run, plus a small chevron badge; hover and focus show a ring.
   * Each option shows the marker it gives. Keyboard as SwatchSelect: Enter / Space / Arrow Down
   * opens, Arrow Up / Down / Home / End move, Enter / Space choose, Escape or Tab close.
   */
  let { value, onchange }: { value: ItemType; onchange: (value: ItemType) => void } = $props()

  const options = ITEM_TYPE_GROUPS.flatMap((g) => g.types.map((t) => ({ ...t, group: g.label })))
  const uid = $props.id()
  let open = $state(false)
  let active = $state(0)
  let button: HTMLButtonElement | undefined = $state()
  let list: HTMLUListElement | undefined = $state()
  let wrapper: HTMLDivElement | undefined = $state()
  const current = $derived(options.find((o) => o.value === value) ?? options[0])

  async function show() {
    open = true
    active = Math.max(0, options.findIndex((o) => o.value === value))
    await tick()
    list?.focus()
  }
  function close(focusButton = true) {
    open = false
    if (focusButton) button?.focus()
  }
  function choose(i: number) {
    const o = options[i]
    if (o && o.value !== value) onchange(o.value)
    close()
  }
  function onButtonKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); show() }
  }
  function onListKey(e: KeyboardEvent) {
    e.stopPropagation() // the row's own keys (Escape closes the row, arrows move) wait until the list is closed
    if (e.key === 'ArrowDown') { e.preventDefault(); active = (active + 1) % options.length }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = (active - 1 + options.length) % options.length }
    else if (e.key === 'Home') { e.preventDefault(); active = 0 }
    else if (e.key === 'End') { e.preventDefault(); active = options.length - 1 }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(active) }
    else if (e.key === 'Escape') { e.preventDefault(); close() }
    else if (e.key === 'Tab') close(false)
  }
</script>

{#snippet marker(t: ItemType)}
  <span class="marker {t}" aria-hidden="true">
    {#if t === 'check' || t === 'critical'}<span class="box"></span>
    {:else if t === 'warning'}<TriangleAlert size={18} />
    {:else if t === 'abort'}<OctagonX size={18} />
    {:else}<span class="box none"></span>{/if}
  </span>
{/snippet}

<svelte:window onpointerdown={(e) => { if (open && wrapper && !wrapper.contains(e.target as Node)) close(false) }} />

<div class="type-select" bind:this={wrapper}>
  <button type="button" class="trigger has-tip tip-start" bind:this={button}
    aria-haspopup="listbox" aria-expanded={open} aria-controls={`${uid}-list`}
    aria-label={`Item type: ${current.label}`} data-tip={`Item type: ${current.label}`}
    onclick={() => (open ? close() : show())} onkeydown={onButtonKey}>
    {@render marker(current.value)}
    <span class="badge" aria-hidden="true"><ChevronDown size={11} strokeWidth={3} /></span>
  </button>

  {#if open}
    <ul class="options" id={`${uid}-list`} role="listbox" tabindex="-1" aria-label="Item type"
      aria-activedescendant={`${uid}-opt-${active}`} bind:this={list} onkeydown={onListKey}>
      {#each options as o, i (o.value)}
        {#if i === 0 || options[i - 1].group !== o.group}<li class="group" role="presentation">{o.group}</li>{/if}
        <li id={`${uid}-opt-${i}`} role="option" aria-selected={o.value === value} class={{ active: i === active }}
          onpointerenter={() => (active = i)} onclick={() => choose(i)} onkeydown={() => {}}>
          {@render marker(o.value)}
          <span class="name">{o.label}</span>
          {#if o.value === value}<Check size={18} aria-hidden="true" />{/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .type-select { position: relative; flex: none; width: 24px; display: grid; place-items: center; min-height: 26px; }
  /* As small as the tick box, but a 40 px touch target (the extra size is invisible). */
  .trigger {
    position: relative; display: grid; place-items: center; width: 32px; height: 32px; min-height: 0; margin: -4px;
    padding: 0; border: none; border-radius: 6px; background: transparent; color: inherit; cursor: pointer;
  }
  .trigger::before { content: ''; position: absolute; inset: -4px; } /* 40 px target */
  .trigger:hover, .trigger[aria-expanded="true"] { box-shadow: 0 0 0 2px var(--accent); }
  .trigger:focus-visible { outline: 2px solid var(--focus); outline-offset: 0; }
  /* No tooltip while the list is open (it would cover the heading above). */
  .trigger[aria-expanded="true"]::after { display: none !important; }
  /* The hint: a small round chevron badge on the box's lower right corner. */
  .badge {
    position: absolute; right: -2px; bottom: -2px; width: 15px; height: 15px; border-radius: 50%;
    display: grid; place-items: center; background: var(--accent); color: var(--accent-fg);
    box-shadow: 0 0 0 2px var(--edit-bg, var(--bg));
  }
  .marker { width: 24px; height: 24px; display: grid; place-items: center; flex: none; }
  .box { box-sizing: border-box; width: 20px; height: 20px; border: 2px solid var(--muted); border-radius: 4px; background: var(--bg); }
  .critical .box { border-color: var(--critical); }
  /* Notes have no tick box: a dashed outline stands for "nothing here". */
  .box.none { border-style: dashed; background: transparent; opacity: .7; }
  .caution .box.none { border-color: var(--caution-bar); opacity: 1; }
  .warning { color: var(--warning); }
  .abort { color: var(--abort); }
  .options {
    position: absolute; top: calc(100% + 6px); left: -8px; z-index: 25; min-width: 200px;
    list-style: none; margin: 0; padding: 4px;
    background: var(--bg); border: 1px solid var(--border); border-radius: 8px;
    box-shadow: 0 6px 20px rgba(0, 0, 0, .2); text-transform: none; font-weight: 400; color: var(--fg);
  }
  .options:focus { outline: none; }
  .options:focus-visible .active { outline: 2px solid var(--focus); outline-offset: -2px; }
  li { display: flex; align-items: center; gap: 10px; min-height: 40px; padding: 4px 10px; border-radius: 6px; cursor: pointer; white-space: nowrap; }
  li.group { min-height: 0; padding: 8px 10px 2px; font-size: .8rem; color: var(--muted); cursor: default; }
  li.active { background: var(--card); }
  li .name { flex: 1; }
</style>
