<script lang="ts">
  import { onMount, tick, untrack, type Component } from 'svelte'
  import { ArrowDown, ArrowLeft, ArrowUp, Bold, Check, FileDiff, FilePlus, History, Info, Italic, ListIndentDecrease, ListIndentIncrease, OctagonX, Plus, Printer, RotateCcw, SquarePen, Trash2, TriangleAlert, Underline, Undo2, Omega } from '@lucide/svelte'
  import { isStep, itemType, newSection, SECTION_STYLES, setIndent, setItemType, type Checklist, type ChecklistItem, type ChecklistSection, type ItemType, type SectionStyle } from '../model'
  import { touch } from '../store.svelte'
  import { plainText } from '../markup'
  import { deleteDraft, deleteEarlier, draftOf, findRevision, isDraft, nextRevision, release, setRevision, startNewDraft, type RevisionRef } from '../revision'
  import { changeCount, marksFor, removedFrom, seenRevisions } from '../changes'
  import type { Change } from '../diff'
  import ChangeBar from './ChangeBar.svelte'
  import { moveBlock } from '../reorder'
  import { addItemAfter, canMoveItem, isEmptyItem, moveItemBy, moveSectionBy, restore, snapshotOf, UndoStack } from '../edit'
  import Markup from './Markup.svelte'
  import TypeSelect from './TypeSelect.svelte'
  import { SYMBOLS, formatForKey, FORMATS, shortcutLabel, type Format } from '../format'
  import RichText, { NO_FORMAT, type FormatState } from './RichText.svelte'
  import { caretAtEnd, caretAtStart, caretToEnd } from '../richtext'
  import IconButton from './IconButton.svelte'
  import GuiIcon from './GuiIcon.svelte'
  import GuiButtonIcon from './GuiButtonIcon.svelte'
  import ToolbarActions from './ToolbarActions.svelte'
  import MenuButton, { type MenuItem } from './MenuButton.svelte'
  import ConfirmDialog from './ConfirmDialog.svelte'
  import ReleaseDialog from './ReleaseDialog.svelte'
  import RevisionsDialog from './RevisionsDialog.svelte'
  import EditRevisionDialog from './EditRevisionDialog.svelte'
  import ChecklistDetailsDialog from './ChecklistDetailsDialog.svelte'
  import SortableRow, { type MoveFrom, type MoveTo } from './SortableRow.svelte'
  import SwatchSelect from './SwatchSelect.svelte'

  /**
   * Run view, and the place where a checklist is edited (docs/ui-guidelines.md, "Editing").
   * Edit mode keeps the Run layout: tap a row to edit it in place; drag a row (touch: hold) to move it.
   * Ticks stay while editing but cannot change.
   */
  let { checklist: list, rev, editing, onDone, onEditing, onOpen, onPrint, openDetails = false }: {
    checklist: Checklist
    /** The draft or an earlier revision, instead of the current one. */
    rev?: RevisionRef
    editing: boolean
    onDone: () => void
    /** Switches between Run and edit mode (the view and the address follow). */
    onEditing: (on: boolean) => void
    /** Shows another revision of the checklist. */
    onOpen: (rev: RevisionRef) => void
    onPrint: (rev: RevisionRef) => void
    /** Open the details dialog right away (a new checklist). */
    openDetails?: boolean
  } = $props()

  // Run state is deliberately not persisted yet: a run starts clean every time.
  // Every version is a run of its own: ticks in one never show in another.
  const c = $derived(findRevision(list, rev))
  const old = $derived(c !== list && c !== list.draft)
  const slot = $derived(c === list.draft ? 'draft' : old ? `v${c.revision}` : 'current')
  /** Under the title: aircraft, class and version, as far as they are set. */
  const subtitle = $derived([c.aircraft, c.safetyClass, `v${c.revision}`].filter(Boolean).join(' · '))
  /** `c` as the address shows it. */
  const shownRev = $derived<RevisionRef>(old ? c.revision : c === list ? undefined : 'draft')
  const ticks = $state<Record<string, Record<string, boolean>>>({ current: {}, draft: {} })
  $effect.pre(() => { ticks[slot] ??= {} }) // an earlier version opened for the first time
  const done = $derived<Record<string, boolean>>(ticks[slot] ?? {})
  // Only check items get tick boxes; notes (and everything in a Notes section) are read, not done.
  const all = $derived(c.sections.flatMap((s) => s.items.filter((i) => isStep(s, i))))
  const count = $derived(all.filter((i) => done[i.id]).length)
  const criticalOpen = $derived(all.filter((i) => i.type === 'critical' && !done[i.id]).length)

  // ---- changes since the previous released revision (changes.ts) ----------------------------------
  const marks = $derived(marksFor(list, c))
  let showChanges = $state(false)
  // Shown changes look the same in Run and while editing (where they always show): a bar with details (ChangeBar),
  // and what is removed struck through in its place.
  const marked = $derived(editing || showChanges ? marks : undefined)
  const removed = $derived(marked && removedFrom(marked.from, c))
  // The first run of a new revision says that it has changes, until they are shown or declined.
  let seen = $state(0) // counts answers, as seenRevisions itself is not reactive
  const isNew = $derived(seen >= 0 && c === list && !!marks?.changes.length && !seenRevisions.has(list.id, list.revision))
  function answerNew(show: boolean) {
    seenRevisions.set(list.id, list.revision)
    seen++
    showChanges = show
  }
  function toggleChanges() {
    if (isNew) answerNew(true)
    else showChanges = !showChanges
  }

  // ---- dialogs -----------------------------------------------------------------------------------
  let detailsOpen = $state(false)
  // A new checklist opens with its details (title, aircraft).
  $effect(() => { if (openDetails) untrack(() => (detailsOpen = true)) })
  let revisionsOpen = $state(false)
  let deleteDraftOpen = $state(false)
  let startDraftOpen = $state(false)
  /** What the new draft is a copy of. */
  let draftFrom = $state<RevisionRef>()
  const source = $derived(findRevision(list, draftFrom))
  function askNewDraft(from: RevisionRef) {
    draftFrom = from
    startDraftOpen = true
  }
  const draft = $derived(draftOf(list))
  let releaseOpen = $state(false)
  let editRevisionOpen = $state(false)
  let sectionToDelete = $state<ChecklistSection | null>(null)
  let itemToDelete = $state<ChecklistItem | null>(null)
  let deleteItemOpen = $state(false)
  let deleteSectionOpen = $state(false)

  // Released checklists are locked: Edit first starts a new draft (next version), after asking.
  function startEditing() {
    if (isDraft(c) || (list.draft && !old)) onEditing(true)
    else askNewDraft(shownRev)
  }
  // Opened in edit mode (list, address) while released: back to Run, and ask.
  $effect(() => {
    if (editing && !isDraft(c)) {
      onEditing(false)
      askNewDraft(undefined)
    }
  })
  /** From the current revision, or an earlier one to go back to. */
  function newDraft() {
    const earlier = source !== list
    startNewDraft(list, source)
    ticks.draft = earlier ? {} : { ...ticks.current } // a row corrected during a run: the ticks follow
    clearUndo()
    revisionsOpen = false
    onEditing(true)
  }
  function releaseDraft(note: string) {
    const beside = !!list.draft // whichever revision is shown
    release(list, note)
    seenRevisions.set(list.id, list.revision) // the release dialog just showed the changes
    seen++
    showChanges = false
    if (beside) ticks.current = ticks.draft
    ticks.draft = {}
    clearUndo()
    revisionsOpen = false
    active = null
    onOpen(undefined)
  }
  function removeDraft() {
    const shown = c === list.draft
    active = null
    deleteDraft(list)
    ticks.draft = {}
    clearUndo()
    if (shown) onOpen(undefined)
  }
  function removeEarlier(revision: number) {
    const shown = old && c.revision === revision
    deleteEarlier(list, revision)
    delete ticks[`v${revision}`]
    if (shown) onOpen(undefined)
  }

  const menuItems = $derived<MenuItem[]>([
    { label: 'Checklist details', icon: Info, onselect: () => (detailsOpen = true) },
    { label: 'Print or export PDF / Word', icon: Printer, onselect: () => onPrint(shownRev) },
    { label: 'Revisions', icon: History, onselect: () => (revisionsOpen = true) },
    ...(marks?.changes.length ? [{ label: `${showChanges ? 'Hide' : 'Show'} changes since v${marks.from.revision}`, icon: FileDiff, onselect: toggleChanges }] : []),
  ])

  // ---- undo --------------------------------------------------------------------------------------
  let undo = new UndoStack()
  let undoSize = $state(0)
  /** What is undone belongs to one draft. */
  function clearUndo() {
    undo = new UndoStack()
    undoSize = 0
  }
  /** Call before every change, so it can be undone. */
  function checkpoint() {
    undo.push(snapshotOf(c))
    undoSize = undo.size
  }
  /** keepRow: from the row being edited (its Undo button or Ctrl / ⌘ + Z), which then stays open. */
  function undoLast(keepRow = false) {
    const s = undo.pop(snapshotOf(c))
    undoSize = undo.size
    if (!s) return
    const keep = keepRow ? active : null
    active = null
    restore(c, s)
    touch(c)
    // The row stays open if it still exists.
    if (keep?.kind === 'item' && findItem(keep.id)) active = keep
    typedSinceUndo = false
  }
  /** Typing after an undo starts a new undo step (the row's own checkpoint was used up). */
  let typedSinceUndo = true
  function typed() {
    if (!typedSinceUndo) { checkpoint(); typedSinceUndo = true }
  }

  // ---- the row or heading being edited ------------------------------------------------------------
  type Active = { kind: 'item' | 'section'; id: string }
  let active = $state<Active | null>(null)
  const findItem = (id: string) => {
    for (const s of c.sections) { const i = s.items.findIndex((x) => x.id === id); if (i >= 0) return { s, i, item: s.items[i] } }
    return null
  }

  /** Makes another row (or nothing) the one being edited. An empty row that is left is removed. */
  async function activate(next: Active | null, focus: 'text' | 'row' | 'none' = 'text') {
    const prev = active
    let focusId = prev?.id
    if (prev?.kind === 'item' && prev.id !== next?.id) {
      const f = findItem(prev.id)
      if (f && isEmptyItem(f.item)) {
        // Focus then goes to the row above (or below) the removed one.
        focusId = (f.s.items[f.i - 1] ?? f.s.items[f.i + 1])?.id
        f.s.items.splice(f.i, 1)
        touch(c)
      }
    }
    active = next
    await tick()
    if (focus === 'text' && next) {
      const el = document.querySelector<HTMLElement>('.active-editor .e-text')
      if (el instanceof HTMLInputElement) { el.focus(); el.setSelectionRange(el.value.length, el.value.length) }
      else if (el) caretToEnd(el)
    } else if (focus === 'row' && focusId) {
      document.querySelector<HTMLElement>(`[data-edit-id="${CSS.escape(focusId)}"]`)?.focus()
    }
  }

  $effect(() => { if (!editing) active = null })
  function finishEditing() {
    activate(null, 'none')
    onEditing(false)
  }

  function addItem(s: ChecklistSection, after = -1) {
    checkpoint()
    const item = addItemAfter(s, after)
    touch(c)
    activate({ kind: 'item', id: item.id })
  }
  function addSection() {
    checkpoint()
    const s = newSection()
    c.sections.push(s)
    touch(c)
    activate({ kind: 'section', id: s.id })
  }
  function deleteItem(id: string) {
    const f = findItem(id)
    if (!f) return
    checkpoint()
    f.s.items.splice(f.i, 1)
    touch(c)
    active = null
  }
  // The delete buttons always ask (docs/ui-guidelines.md); Undo can still bring it back.
  function askDeleteItem(item: ChecklistItem) { itemToDelete = item; deleteItemOpen = true }
  function deleteSection(s: ChecklistSection) { sectionToDelete = s; deleteSectionOpen = true }
  function removeSection(s: ChecklistSection) {
    checkpoint()
    c.sections.splice(c.sections.indexOf(s), 1)
    touch(c)
    active = null
  }
  /** Move up / down of the row or heading being edited (its ⋯ menu, or Alt + Arrow keys). */
  async function move(kind: 'item' | 'section', id: string, d: -1 | 1, refocus: 'tools' | 'text' = 'tools') {
    checkpoint()
    if (kind === 'item' ? moveItemBy(c.sections, id, d) : moveSectionBy(c.sections, id, d)) touch(c)
    await tick()
    // The row's DOM moved, which drops focus: put it back where it was. Wide screens show arrow
    // buttons (the one pressed, or the other one once it is disabled), narrow ones the ⋯ menu.
    const ed = document.querySelector('.active-editor')
    if (!ed) return
    const shown = (el: HTMLElement | null | undefined) => (el && el.offsetParent !== null && !(el as HTMLButtonElement).disabled ? el : null)
    const arrows = [...ed.querySelectorAll<HTMLElement>('.e-move button')]
    const target = refocus === 'text' ? ed.querySelector<HTMLElement>('.e-text')
      : shown(arrows[d < 0 ? 0 : 1]) ?? shown(arrows[d < 0 ? 1 : 0]) ?? ed.querySelector<HTMLElement>('[data-menu-id]')
    target?.focus()
  }
  /** Drag handle: moves items (an item with its indented rows, or one row) within or between sections. */
  function moveItems(from: MoveFrom, to: MoveTo) {
    const src = c.sections.find((x) => x.id === from.list)
    const dst = c.sections.find((x) => x.id === to.list)
    checkpoint()
    if (src && dst && moveBlock(src.items, [from.start, from.end], dst.items, to.at)) touch(c)
  }
  function setType(item: ChecklistItem, t: ItemType) {
    checkpoint()
    setItemType(item, t)
    touch(c)
  }

  /** Keys in the row being edited: Enter adds a row below, Escape closes, arrows at the ends change row. */
  function rowKey(e: KeyboardEvent, s: ChecklistSection, item: ChecklistItem) {
    const el = e.currentTarget as HTMLElement
    const f = el.isContentEditable ? formatForKey(e) : undefined
    if (f) {
      e.preventDefault()
      checkpoint()
      richFor(el)?.command(f)
    } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      undoLast(true)
    } else if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault()
      addItem(s, s.items.indexOf(item))
    } else if (e.key === 'Escape') {
      e.preventDefault()
      activate(null, 'row')
    } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault()
      move('item', item.id, e.key === 'ArrowUp' ? -1 : 1, 'text')
    } else if (el.classList.contains('e-text') && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      const atStart = caretAtStart(el)
      const atEnd = caretAtEnd(el)
      const flat = c.sections.flatMap((x) => x.items)
      const i = flat.indexOf(item)
      const to = e.key === 'ArrowUp' ? (atStart ? flat[i - 1] : undefined) : (atEnd ? flat[i + 1] : undefined)
      if (to) { e.preventDefault(); activate({ kind: 'item', id: to.id }) }
    }
  }
  /** Escape anywhere in the row or heading being edited (e.g. on its buttons) closes it. */
  function editorKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); activate(null, 'row') }
  }
  function headKey(e: KeyboardEvent) {
    if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); activate(null, 'row') }
  }

  // Formatting (format.ts): the buttons under the text and Ctrl / ⌘ shortcuts. The text field
  // reports the formatting at the caret, which the buttons show as pressed, as word processors do.
  // GUI button: "ABC" in a frame; menu path / screen text: "ABC" alone (GuiIcon.svelte).
  const FORMAT_ICON: Record<Format, Component<{ size?: number | string; 'aria-hidden'?: boolean | 'true' }>> = { bold: Bold, italic: Italic, underline: Underline, button: GuiButtonIcon, menu: GuiIcon }
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
  const formatButtons = FORMATS.map((f) => ({ ...f, icon: FORMAT_ICON[f.format], tip: `${f.label} (${shortcutLabel(f, isMac)})` }))
  // Text and value are both rich fields; the toolbar acts on the one the cursor is (or was last) in.
  let richText: RichText | undefined = $state()
  let richValue: RichText | undefined = $state()
  let inValue = $state(false)
  const richFor = (el: HTMLElement) => (el.classList.contains('e-expected') ? richValue : richText)
  let fmt: FormatState = $state(NO_FORMAT)
  const pressed = (f: Format) => fmt[f]
  // Symbol menu: inserts at the cursor of the field last used (text or value).
  const symbolItems: MenuItem[] = SYMBOLS.map((sym) => ({
    label: sym.label, glyph: sym.char,
    onselect: () => { checkpoint(); (inValue ? richValue : richText)?.insert(sym.char) },
  }))
  const formatDisabled = (f: Format) =>
    (f === 'bold' && inValue) || (fmt.inGui && (f === 'bold' || f === 'italic' || f === 'underline'))

  // The toolbar stays at the top: whatever gets the focus or is scrolled to must not end up under it.
  let head: HTMLElement | undefined = $state()
  let headHeight = $state(0)
  $effect(() => {
    document.documentElement.style.scrollPaddingTop = `${headHeight}px`
    return () => { document.documentElement.style.scrollPaddingTop = '' }
  })

  // On touch screens the toolbar floats just above the row (CSS), out of the way of the system's
  // Cut / Copy / Paste menu, which iOS shows under the selection. Keep it in view when typing starts
  // (the system only scrolls the caret into view) and when the keyboard opens.
  function revealToolbar() {
    if (!window.matchMedia('(pointer: coarse)').matches) return
    const bar = document.querySelector<HTMLElement>('.active-editor .e-format')
    if (!bar) return
    const top = Math.max(window.visualViewport?.offsetTop ?? 0, head?.getBoundingClientRect().bottom ?? 0) + 8
    const r = bar.getBoundingClientRect()
    if (r.top < top) window.scrollBy(0, r.top - top)
  }
  const revealSoon = () => setTimeout(revealToolbar, 350) // after the keyboard's own scrolling
  onMount(() => {
    window.visualViewport?.addEventListener('resize', revealSoon)
    return () => window.visualViewport?.removeEventListener('resize', revealSoon)
  })

  // Box style options with the colour of the printed box.
  const STYLE_COLOR: Record<SectionStyle, string | undefined> = {
    normal: undefined, info: 'var(--box-info)', green: 'var(--box-green)', emergency: 'var(--box-emergency)', notes: undefined,
  }
  const styleOptions = SECTION_STYLES.map((st) => ({ ...st, color: STYLE_COLOR[st.value], dashed: st.value === 'notes' }))
</script>

{#snippet mark(s: ChecklistSection, item: ChecklistItem, real: boolean)}
  <span class="mark">
    {#if isStep(s, item)}
      {#if real}<input type="checkbox" bind:checked={done[item.id]} />{:else}<span class={["tickbox", { on: done[item.id] }]}></span>{/if}
    {:else if item.type === 'abort'}<OctagonX size={18} aria-hidden="true" />
    {:else if item.type === 'warning'}<TriangleAlert size={18} aria-hidden="true" />{/if}
  </span>
{/snippet}

<!-- What this revision no longer has, where it was. Not a row: it can't be edited, moved or dropped on. -->
{#snippet goneRows(items: ChecklistItem[] | undefined)}
  {#each items ?? [] as item (item.id)}
    <li class={['gone', { bullet: item.indent === 1 }]} data-flip-key={`gone-${item.id}`}>
      <ChangeBar changes={marked?.rest.filter((ch) => ch.part === 'item' && ch.id === item.id)} />
      <div class="row">
        <span class="mark"></span>
        <span class="text"><span class="visually-hidden">Removed: </span><del><Markup text={item.text.trim() ? item.text : '(empty)'} /></del></span>
        {#if item.expected?.trim()}<span class="spacer"></span><del class="expected"><Markup text={item.expected} /></del>{/if}
      </div>
    </li>
  {/each}
{/snippet}

{#snippet goneSections(after: string)}
  {#each removed?.sections.get(after) ?? [] as { section, items } (section.id)}
    <div class="gone-sec" data-flip-key={`gone-${section.id}`}>
      <h2 class="gone"><ChangeBar changes={marked?.rest.filter((ch) => ch.part === 'section' && ch.id === section.id)} /><span class="visually-hidden">Removed section: </span><del><Markup text={section.title || '(no title)'} /></del></h2>
      <ul class="run">{@render goneRows(items)}</ul>
    </div>
  {/each}
{/snippet}

{#snippet content(item: ChecklistItem)}
  <span class="text">{#if item.type === 'caution' || item.type === 'warning' || item.type === 'abort'}<span class="visually-hidden">{item.type}: </span>{/if}{#if editing && !item.text.trim()}<span class="placeholder">Empty item</span>{:else}<Markup text={item.text} />{/if}{#if item.type === 'critical'}<span class="visually-hidden"> (critical)</span>{/if}</span>
  {#if item.expected?.trim()}
    <span class="spacer"></span>
    <span class="expected"><Markup text={item.expected} /></span>
  {/if}
{/snippet}

<!-- Stays at the top while scrolling, with the line that names another revision than the one to use. -->
<div class="sticky-head" bind:this={head} bind:offsetHeight={headHeight}>
  {#if editing}
    <div class="toolbar editbar" role="toolbar" aria-label="Editing">
      <span class="edit-state"><SquarePen size={18} aria-hidden="true" /><span><span class="edit-word">Editing</span> v{c.revision}</span></span>
      <IconButton icon={Undo2} label="Undo" disabled={!undoSize} onclick={undoLast} />
      <button type="button" class="done-btn" onclick={finishEditing}><Check size={18} aria-hidden="true" />Done editing</button>
    </div>
  {:else}
    <div class="toolbar">
      <IconButton icon={ArrowLeft} label="Back to checklists" onclick={onDone} />
      <IconButton icon={RotateCcw} label="Reset: untick all items" onclick={() => (ticks[slot] = {})} />
      {#if old}
        <button type="button" class="edit-btn" onclick={() => askNewDraft(shownRev)}><FilePlus size={18} aria-hidden="true" />New draft from v{c.revision}</button>
      {:else}
        <button type="button" class="edit-btn" onclick={startEditing}><SquarePen size={18} aria-hidden="true" />Edit</button>
      {/if}
      <ToolbarActions label="Checklist actions" items={menuItems} />
      <span class="progress">{count} / {all.length}{criticalOpen ? ` · ${criticalOpen} critical open` : ''}</span>
    </div>
    <!-- Another revision than the one to use must never be mistaken for it: the line stays in view. -->
    {#if old}
      <div class="rev-note old"><p><strong>v{c.revision} is superseded.</strong> v{list.revision} is the version to use.</p>
        <button type="button" onclick={() => onOpen(undefined)}>Open v{list.revision}</button></div>
    {:else if c === list.draft}
      <div class="rev-note"><p><strong>Draft v{c.revision}, not released.</strong> v{list.revision} is the version to use.</p>
        <button type="button" onclick={() => onOpen(undefined)}>Open v{list.revision}</button></div>
    {/if}
  {/if}
</div>
{#if !editing}
  {#if c === list && list.draft}
    <div class="rev-note old"><p>Draft v{list.draft.revision} is being prepared.</p>
      <button type="button" onclick={() => onOpen('draft')}>Open draft v{list.draft.revision}</button></div>
  {/if}
  {#if marked}
    <div class="rev-note old"><p>{changeCount(marked.changes.length)} since v{marked.from.revision}. Hover or tap a bar for details.</p>
      <button type="button" onclick={() => (showChanges = false)}>Hide changes</button></div>
  {:else if isNew && marks}
    <div class="rev-note old" role="status"><p><strong>New revision, {changeCount(marks.changes.length)}</strong> since v{marks.from.revision}.</p>
      <button type="button" onclick={() => answerNew(false)}>Not now</button>
      <button type="button" class="primary" onclick={() => answerNew(true)}>Show changes</button></div>
  {/if}
{/if}

{#if editing}
  <div class="details-head">
  <ChangeBar changes={marked?.rest.filter((ch) => ch.part === 'details')} />
  <button type="button" class="details-btn" onclick={() => (detailsOpen = true)} aria-label="Checklist details">
    <h1><Markup text={c.title} /><SquarePen size={16} aria-hidden="true" /></h1>
    <p class="muted">{subtitle} · <span class="draft-tag">DRAFT</span></p>
  </button>
  </div>
{:else}
  <div class="details-head">
  <ChangeBar changes={marked?.rest.filter((ch) => ch.part === 'details')} />
  <h1><Markup text={c.title} /></h1>
  <p class="muted">{subtitle}{#if c.status !== 'released'}{' · '}<span class="draft-tag">DRAFT</span>{:else if old}{' · '}<span class="old-tag">SUPERSEDED</span>{/if}</p>
  </div>
{/if}

<div class={["sections", { editing }]}>
{@render goneSections('')}
{#each c.sections as s, si (s.id)}
  <section class="sec" data-flip-key={s.id} aria-label={editing ? `Section ${plainText(s.title) || "(no title)"}` : undefined}>
    {#if editing && active?.kind === 'section' && active.id === s.id}
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions (Escape from any control inside closes the editor) -->
      <div class="sec-edit active-editor sec-{s.style ?? 'normal'}" role="group" aria-label="Edit section" onfocusin={checkpoint} onkeydown={editorKey}>
        <ChangeBar changes={marked?.sections.get(s.id)} />
        <input class="e-text sec-title" bind:value={s.title} placeholder="New section" aria-label="Section title" oninput={() => touch(c)} onkeydown={headKey} />
        <div class="e-bar">
          <SwatchSelect label="Box style" value={s.style ?? 'normal'} options={styleOptions}
            onchange={(v) => { checkpoint(); s.style = v; touch(c) }} />
        </div>
        <div class="sec-tools">
          <MenuButton label="Section actions" id="section-tools" plain items={[
            { label: 'Move section up', icon: ArrowUp, disabled: si === 0, onselect: () => move('section', s.id, -1) },
            { label: 'Move section down', icon: ArrowDown, disabled: si === c.sections.length - 1, onselect: () => move('section', s.id, 1) },
          ]} />
          <IconButton icon={Trash2} label="Delete section" variant="danger" onclick={() => deleteSection(s)} />
          <IconButton icon={Check} label="Done with this section" variant="primary" tipAlign="end" onclick={() => activate(null, 'row')} />
        </div>
      </div>
    {:else if editing}
      <h2 class="sec-{s.style ?? 'normal'}">
        <ChangeBar changes={marked?.sections.get(s.id)} />
        <button type="button" class="head-btn" data-edit-id={s.id} onclick={() => activate({ kind: 'section', id: s.id })}>
          {#if s.title.trim()}<Markup text={s.title} />{:else}<span class="placeholder">Empty section</span>{/if}<SquarePen size={14} aria-hidden="true" /><span class="visually-hidden"> (edit section)</span>
        </button>
      </h2>
    {:else}
      <h2 class="sec-{s.style ?? 'normal'}"><ChangeBar changes={marked?.sections.get(s.id)} /><Markup text={s.title} /></h2>
    {/if}

    <ul class={['run', `sec-${s.style ?? 'normal'}`, { notes: s.style === 'notes' }]}
      data-sortable-list={editing || undefined} data-group="items" data-list-id={s.id} data-list-label={`section ${plainText(s.title)}`}>
      {@render goneRows(removed?.items.get(s.id)?.get(''))}
      {#each s.items as item, ii (item.id)}
        <li class={{ done: done[item.id], critical: item.type === 'critical', bullet: item.indent === 1,
          abort: item.type === 'abort', caution: item.type === 'caution', warning: item.type === 'warning' }}
          data-sortable-item={editing || undefined} data-bullet={item.indent === 1 || undefined} data-flip-key={item.id}>
          <ChangeBar changes={marked?.items.get(item.id)} />
          {#if editing && active?.kind === 'item' && active.id === item.id}
            <!-- The row being edited: text and value become fields where they are; tools below. -->
            <!-- svelte-ignore a11y_no_noninteractive_element_interactions (Escape from any control inside closes the editor) -->
            <div class={["row", "active-editor", { "info-row": !isStep(s, item) }]} role="group" aria-label="Edit item" onfocusin={checkpoint} onkeydown={editorKey}>
              <!-- The marker itself chooses the item type (try-out, see TypeSelect.svelte). -->
              <TypeSelect value={itemType(item)} onchange={(t) => setType(item, t)} />
              <RichText bind:this={richText} class="e-text" value={item.text} label="Item text" placeholder="New item"
                onchange={(md) => { typed(); item.text = md; touch(c) }} onstate={(st) => (fmt = st)} onfocus={() => { inValue = false; revealSoon() }}
                onkeydown={(e) => rowKey(e, s, item)} />
              <span class="spacer"></span>
              <!-- Sized to the value, as in Run, so the text wraps where it does when running. -->
              <RichText bind:this={richValue} class="e-expected" value={item.expected ?? ''} label="Expected value" placeholder="Expected" noBold
                onchange={(md) => { typed(); item.expected = md; touch(c) }} onstate={(st) => (fmt = st)} onfocus={() => { inValue = true; revealSoon() }}
                onkeydown={(e) => rowKey(e, s, item)} />
              <!-- One line of tools under the text: indent + formatting + symbol | move | undo, then delete and done.
                   On touch screens the formatting (with its own Undo) floats just above the row instead. -->
              <div class="e-bar item-bar">
                <!-- Under the tick box: indenting moves the box. -->
                <span class="e-indent">
                  <!-- Points the way it will move the row: in when at the left edge, out when indented. -->
                  <IconButton icon={item.indent === 1 ? ListIndentDecrease : ListIndentIncrease} variant="plain"
                    label={item.indent === 1 ? 'Remove indent' : 'Indent under the row above'}
                    onclick={() => { checkpoint(); setIndent(item, item.indent !== 1); touch(c) }} />
                </span>
                <!-- Pressing a button doesn't take the cursor out of the field. On a desktop the toolbar is
                     display: contents, so Undo can sit after the move arrows (CSS order). -->
                <!-- svelte-ignore a11y_interactive_supports_focus (the buttons inside take focus; mousedown only keeps the cursor in the field) -->
                <div class="e-format" role="toolbar" aria-label="Formatting" onmousedown={(e) => e.preventDefault()}>
                  {#each formatButtons as b (b.format)}
                    <IconButton icon={b.icon} label={b.tip} variant="plain" touchTip={false} pressed={pressed(b.format)}
                      disabled={formatDisabled(b.format)}
                      onclick={() => { checkpoint(); (inValue ? richValue : richText)?.command(b.format) }} />
                  {/each}
                  <!-- Commonly used symbols, inserted at the cursor; a mouse or finger leaves the cursor in the field.
                       Desktop: before the move arrows (CSS order). Touch: in the floating bar, just before Undo. -->
                  <span class="e-symbol">
                    <MenuButton label="Insert symbol" icon={Omega} items={symbolItems} plain align="start" keepFocus />
                  </span>
                  <!-- Undo is not formatting: a thin line sets it apart. -->
                  <span class="sep sep-undo" role="separator" aria-orientation="vertical"></span>
                  <span class="e-undo">
                    <IconButton icon={Undo2} label="Undo ({isMac ? '⌘Z' : 'Ctrl+Z'})" variant="plain" touchTip={false}
                      disabled={!undoSize} onclick={() => undoLast(true)} />
                  </span>
                </div>
                <span class="sep sep-move" aria-hidden="true"></span>
                <!-- Moving without dragging (WCAG 2.5.7); dragging the row is the usual way. -->
                <span class="e-move">
                  <IconButton icon={ArrowUp} variant="plain" label="Move up" disabled={!canMoveItem(c.sections, item.id, -1)} onclick={() => move('item', item.id, -1)} />
                  <IconButton icon={ArrowDown} variant="plain" label="Move down" disabled={!canMoveItem(c.sections, item.id, 1)} onclick={() => move('item', item.id, 1)} />
                </span>
                <span class="sp"></span>
                <IconButton icon={Trash2} label="Delete item" variant="danger" onclick={() => askDeleteItem(item)} />
                <IconButton icon={Check} label="Done with this item" variant="primary" tipAlign="end" onclick={() => activate(null, 'row')} />
              </div>
            </div>
          {:else if editing}
            <div class={["row", { "info-row": !isStep(s, item) }]}>
              <!-- The row is its own handle: tap to edit, drag (touch: hold, then drag) to move. -->
              <SortableRow id={item.id} group="items" groupBullets={item.indent !== 1}
                label={item.indent !== 1 && s.items[ii + 1]?.indent === 1 ? 'item with its indented rows' : 'item'}
                onmove={moveItems} ontap={() => activate({ kind: 'item', id: item.id })}>
                {@render mark(s, item, false)}
                {@render content(item)}
              </SortableRow>
            </div>
          {:else if isStep(s, item)}
            <label class="row">
              {@render mark(s, item, true)}
              {@render content(item)}
            </label>
          {:else}
            <div class="row info-row">
              {@render mark(s, item, false)}
              {@render content(item)}
            </div>
          {/if}
        </li>
        {@render goneRows(removed?.items.get(s.id)?.get(item.id))}
      {/each}
    </ul>
    {#if editing}<button type="button" class="add-btn" onclick={() => addItem(s)}><Plus size={18} aria-hidden="true" />Add item</button>{/if}
  </section>
  {@render goneSections(s.id)}
{/each}
</div>
{#if editing}<button type="button" class="add-btn" onclick={addSection}><Plus size={18} aria-hidden="true" />Add section</button>{/if}

{#if !editing && all.length && count === all.length}<p class="complete" role="status">Checklist complete{old ? ` (superseded v${c.revision})` : ''}.</p>{/if}

<ChecklistDetailsDialog bind:open={detailsOpen} checklist={c} onbeforeedit={checkpoint} superseded={old} />

<ConfirmDialog
  bind:open={startDraftOpen}
  tone={list.draft ? 'danger' : 'primary'}
  title={list.draft ? `Replace draft v${list.draft.revision}?` : source !== list ? `New draft from v${source.revision}?` : `Edit v${source.revision}?`}
  message={(list.draft
    ? `There can be only one draft. The changes in draft v${list.draft.revision} are lost and cannot be restored. `
    : '') + `Draft v${nextRevision(list)} starts as a copy of v${source.revision}. v${list.revision} stays the version to use until you release the draft.`}
  confirmLabel={list.draft ? 'Replace draft' : `Start draft v${nextRevision(list)}`}
  onconfirm={newDraft}
/>

<ConfirmDialog
  bind:open={deleteDraftOpen}
  title={`Delete draft v${list.draft?.revision}?`}
  message={`The changes in the draft are lost and cannot be restored. v${list.revision} is not affected.`}
  confirmLabel="Delete draft"
  onconfirm={removeDraft}
/>

<ReleaseDialog bind:open={releaseOpen} checklist={list} onrelease={releaseDraft} />
<RevisionsDialog bind:open={revisionsOpen} checklist={list} shown={c} onopen={onOpen} ondelete={removeEarlier}
  onrelease={() => (releaseOpen = true)} oncorrect={() => (editRevisionOpen = true)} ondeletedraft={() => (deleteDraftOpen = true)} onnewdraft={askNewDraft} />

{#if draft}
  <EditRevisionDialog bind:open={editRevisionOpen} revision={draft.revision} date={draft.revisionDate ?? ''} min={list.draft ? nextRevision(list) : 1}
    onsave={(r, d) => { undo.push(snapshotOf(draft)); undoSize = undo.size; setRevision(draft, r, d); touch(draft) }} />
{/if}

<ConfirmDialog
  bind:open={deleteItemOpen}
  title="Delete item?"
  message={itemToDelete?.text.trim()
    ? `“${plainText(itemToDelete.text)}” is removed from the checklist. Undo brings it back.`
    : 'This empty item is removed from the checklist.'}
  confirmLabel="Delete item"
  onconfirm={() => { if (itemToDelete) deleteItem(itemToDelete.id); itemToDelete = null }}
/>

<ConfirmDialog
  bind:open={deleteSectionOpen}
  title={`Delete section “${plainText(sectionToDelete?.title ?? '')}”?`}
  message={sectionToDelete?.items.length
    ? `This section and its ${sectionToDelete.items.length} items are removed from the checklist. Undo brings them back.`
    : 'This empty section is removed from the checklist.'}
  confirmLabel="Delete section"
  onconfirm={() => { if (sectionToDelete) removeSection(sectionToDelete); sectionToDelete = null }}
/>

<style>
  .draft-tag { color: var(--draft-fg); font-weight: 700; }
  /* Changed since the previous revision: a bar in the page margin, clear of the row's own colours. */
  /* Changes: what the bar (ChangeBar) is placed in, and what was removed. */
  .details-head, .run li, .sections h2, .sec-edit { position: relative; }
  .gone, .gone .expected { color: var(--muted); font-weight: 400; }
  .gone del { text-decoration: line-through; }
  .old-tag { font-weight: 700; }
  .rev-note { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin: 0 0 16px; padding: 8px 8px 8px 12px; border: 1px solid var(--draft-border); border-radius: 8px; background: var(--draft-bg); }
  .rev-note.old { border-color: var(--border); background: var(--card); }
  /* As wide as the page margins, so nothing shows beside it (change bars are in the margin). */
  .sticky-head { position: sticky; top: 0; z-index: 30; margin: -8px -16px 8px; padding: 8px 16px; background: var(--bg); border-bottom: 1px solid var(--border); }
  .sticky-head .toolbar { margin: 0; }
  .sticky-head .rev-note { margin: 8px 0 0; }
  /* At the top of the screen there is no room above for a tooltip. */
  .sticky-head :global(.has-tip::after) { bottom: auto; top: calc(100% + 8px); }
  .rev-note p { flex: 1 1 200px; margin: 0; }
  .rev-note button { min-height: 40px; }
  .edit-btn, .done-btn { display: inline-flex; align-items: center; gap: 6px; min-height: 40px; font-weight: 600; }
  /* Edit mode: an amber bar replaces the toolbar, so the mode is always visible. */
  .editbar { background: var(--draft-bg); border: 1px solid var(--draft-border); border-radius: 8px; padding: 4px 4px 4px 12px; flex-wrap: nowrap; }
  .edit-state { flex: 1; min-width: 0; display: inline-flex; align-items: center; gap: 8px; color: var(--draft-fg); font-weight: 700; white-space: nowrap; overflow: hidden; }
  /* The version must stay readable beside the buttons on a narrow phone; the amber bar says the rest. */
  @media (max-width: 400px) { .edit-state > :global(svg) { display: none; } }
  @media (max-width: 350px) { .edit-word { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); } }
  .edit-state span { overflow: hidden; text-overflow: ellipsis; }
  .done-btn { background: var(--accent); border-color: var(--accent); color: var(--accent-fg); }
  .details-btn { display: block; width: 100%; text-align: left; background: none; border: none; padding: 0; border-radius: 6px; min-height: 0; }
  .details-btn h1 { display: flex; align-items: center; gap: 8px; }
  .details-btn h1 :global(svg) { color: var(--muted); flex: none; }
  .details-btn:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }

  /* Row layout, the same for every row: [10 px][24 px marker slot][10 px gap][text]. The coloured
     bar of a caution/warning row is drawn inside the 10 px edge, so it never moves the text. */
  .run li .row { display: flex; align-items: center; gap: 10px; padding: 10px 4px 10px 10px; min-height: 44px; border-bottom: 1px solid var(--border); margin: 0; flex-wrap: nowrap; }
  .mark { flex: none; width: 24px; display: grid; place-items: center; }
  .text { min-width: 0; }
  /* Size to the value and sit at the right edge (overrides the editor-era .row .expected in app.css). */
  .run li .row .expected { flex: 0 1 auto; max-width: 50%; text-align: right; }
  /* Indented: the content moves one marker slot to the right; background and bar stay at the edge. */
  .run li.bullet .row { padding-left: 44px; }
  .notes .row { border-bottom: none; min-height: 0; padding-block: 4px; }
  .notes .expected { font-family: inherit; font-weight: 400; text-transform: none; letter-spacing: normal; }
  /* Colours follow the convention in docs/ui-guidelines.md: a bar on the left plus a light tint.
     Blue = conditional, Green = procedure, Emergency = red; Caution notes yellow, Warning notes red. */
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
  .warning .mark, .warning .text, .warning .expected, .warning .e-text, .warning :global(.e-expected) { color: var(--warning); font-weight: 700; }
  .warning :global(.rich) { color: var(--warning); }
  /* Abort: stop icon and bold red text, no tint, so it never looks like a red (emergency) section. */
  .abort .mark { color: var(--abort); }
  .abort .expected, .abort .text, .abort .e-text, .abort :global(.e-expected) { color: var(--abort); font-weight: 700; }
  .abort :global(.rich) { color: var(--abort); }
  /* Critical: red bold text and a red tick box (same as in print). */
  .critical .text, .critical .expected, .critical .e-text, .critical :global(.e-expected) { color: var(--critical); font-weight: 700; }
  /* The text field shows only its own formatting, so Bold reads true: the row's bold returns in Run. */
  .critical :global(.rich) { color: var(--critical); }
  .critical input[type=checkbox], .critical .tickbox { --tick: var(--critical); border-color: var(--critical); }

  /* ---- edit mode ---------------------------------------------------------------------------- */
  /* Tick boxes while editing: same look as in Run, but not tickable. */
  .tickbox { --tick: var(--done); display: block; box-sizing: border-box; width: 20px; height: 20px; margin: 0 2px; border: 2px solid var(--muted); border-radius: 4px; background: var(--bg); opacity: .5; }
  .tickbox.on {
    border-color: var(--tick);
    background: var(--tick) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M20 6 9 17l-5-5'/%3E%3C/svg%3E") center / 14px no-repeat;
  }
  :global(:root[data-theme="dark"]) .tickbox.on {
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23161513' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M20 6 9 17l-5-5'/%3E%3C/svg%3E");
  }
  /* A ticked row: tick mark and dimmed text and value, no strike-through (that reads as skipped).
     70 % --muted on the page: about 3:1 contrast in light, 4:1 in dark (the owner's choice: done rows
     step back clearly). Critical rows lose their red once ticked. Editing shows rows as usual. */
  .sections:not(.editing) li.done .text, .sections:not(.editing) li.done .expected {
    color: color-mix(in srgb, var(--muted) 70%, var(--bg));
  }
  .editing ul.run { min-height: 12px; } /* an empty section still takes dropped rows */
  .head-btn:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
  .placeholder { color: var(--muted); font-style: italic; font-weight: 400; }
  .head-btn {
    display: inline-flex; align-items: center; gap: 6px; padding: 0; border: none; background: none; min-height: 32px;
    font: inherit; color: inherit; text-transform: inherit; letter-spacing: inherit; text-align: left;
  }
  .head-btn :global(svg) { color: var(--muted); flex: none; }
  .add-btn { display: inline-flex; align-items: center; gap: 6px; min-height: 40px; margin: 6px 0 0; border: none; background: none; color: var(--accent-ink); font-weight: 600; padding: 6px 10px; }
  .add-btn:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
  .sections.editing + .add-btn { margin-top: 16px; }

  /* The row or heading being edited: yellow frame on --edit-bg (pale yellow in light, neutral
     graphite in dark); fields where the text was; tools below. */
  .active-editor { background: var(--edit-bg) !important; box-shadow: inset 0 0 0 2px var(--accent) !important; }
  .caution .active-editor { box-shadow: inset 0 0 0 2px var(--accent), inset 8px 0 0 var(--caution-bar) !important; }
  .warning .active-editor { box-shadow: inset 0 0 0 2px var(--accent), inset 8px 0 0 var(--warning-bar) !important; }
  .run li .row.active-editor { flex-wrap: wrap; align-items: flex-start; padding-right: 12px; }
  .active-editor .mark { min-height: 26px; }
  /* No box round the fields, just a line under each (muted, so it meets 3:1). The negative margin
     cancels padding and line, so the text sits where it does in Run and wraps the same. */
  .active-editor :global(.rich.e-text), .active-editor :global(.rich.e-expected) {
    min-width: 0; border: none; border-bottom: 1px solid var(--muted); border-radius: 0; margin: -3px -5px -4px;
    background: transparent; padding: 3px 5px; font: inherit; color: inherit; min-height: 0;
  }
  .active-editor :global(.rich:focus) { outline: none; border-bottom: 2px solid var(--focus); margin-bottom: -5px; }
  /* One line, as in Run: [mark][text][12 px space][value sized to itself, at most half]. */
  .active-editor :global(.rich.e-text) { flex: 1 1 0; line-height: 1.35; display: block; }
  .active-editor .spacer { flex: 0 0 12px; }
  /* As typed (Run and print show it in capitals); top-aligned with the text box, same line height. */
  .active-editor :global(.rich.e-expected) { flex: none; display: block; min-width: 8ch; max-width: 50%; text-align: right; line-height: 1.35; font-family: var(--font-mono); font-weight: 700; letter-spacing: .02em; }
  .active-editor :global(.rich.e-expected:empty::before) { font-family: var(--font-sans); font-weight: 400; text-transform: none; letter-spacing: normal; }
  /* Formatting buttons, starting under the text: past the 24 px marker slot and its 10 px gap. */
  /* The row's tool line (desktop): indent, formatting, symbol | move up / down | undo, then delete and done.
     The toolbar is display: contents, so its buttons and Undo take part in this order. */
  .e-format { display: contents; }
  .sep { flex: none; width: 1px; height: 24px; margin: 0 4px; background: var(--border); }
  .item-bar .e-indent { order: 1; }
  .item-bar .e-format > :global(.icon-btn) { order: 2; }
  .item-bar .e-format > .e-symbol { order: 3; display: flex; }
  .item-bar .sep-move { order: 4; }
  .item-bar .e-move { order: 5; }
  .item-bar .sep-undo { order: 6; }
  .item-bar .e-undo { order: 7; display: flex; }
  .item-bar .sp { order: 8; }
  .item-bar > :global(.icon-btn) { order: 9; }
  .e-bar.item-bar { gap: 2px; }
  .item-bar > :global(.icon-btn.danger) { margin-left: 4px; }
  .item-bar > :global(.icon-btn.primary) { margin-left: 6px; }
  /* Narrow window with a mouse: two lines, formatting | undo, then indent, symbol, move, delete and done. */
  @media (max-width: 639px) and (pointer: fine) {
    .item-bar .e-format > :global(.icon-btn) { order: 1; }
    .item-bar .sep-undo { order: 2; }
    .item-bar .e-undo { order: 3; }
    .item-bar::before { content: ''; flex-basis: 100%; order: 4; }
    .item-bar .e-indent { order: 5; }
    .item-bar .e-format > .e-symbol { order: 6; }
    .item-bar .e-move { order: 7; }
    .item-bar .sep-move { display: none; }
  }
  /* Touch screens: the formatting, Symbol and Undo in a bar floating just above the row (over the row above it),
     where iOS's Cut / Copy / Paste menu, shown under the selection, doesn't cover it; 44 px targets. */
  @media (pointer: coarse) {
    .run li .row.active-editor { position: relative; }
    .e-format {
      display: flex; align-items: center; position: absolute; bottom: calc(100% + 4px); left: 8px; z-index: 20;
      padding: 2px 4px; background: var(--edit-bg); border: 1px solid var(--accent); border-radius: 8px;
      box-shadow: 0 2px 8px rgb(0 0 0 / .25);
    }
    .e-format :global(.icon-btn) { min-width: 44px; height: 44px; }
    .e-symbol :global(.trigger) { width: 44px; height: 44px; }
    .item-bar .sep-move { display: none; }
    .e-bar.item-bar { gap: 6px; }
  }
  .e-bar { flex-basis: 100%; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 4px; }
  /* The 32 px frameless button centred under the 24 px marker slot. */
  .e-indent { flex: none; margin-left: -4px; }
  .e-bar .sp { flex: 1; }
  .e-move { display: flex; gap: 6px; }
  .sec-edit { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 10px; margin: 20px 0 0; border-radius: 4px 4px 0 0; }
  .sec-tools { display: flex; gap: 6px; flex: none; }
  .sec-edit .sec-title { flex: 1 1 100%; margin: 0; order: 0; font-size: 1.1rem; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; }
  .sec-edit .sec-title::placeholder { font-weight: 400; font-style: italic; text-transform: none; letter-spacing: normal; }
  /* Title on its own line; box style and the tools share the line below (the style name may shorten). */
  .sec-edit .e-bar { order: 1; flex: 1 1 0; min-width: 0; padding-left: 0; margin-top: 0; }
  .sec-edit .sec-tools { order: 2; }
  .sec-edit .e-bar :global(.swatch-select) { min-width: 0; max-width: 100%; }
  .sec-edit .e-bar :global(.trigger) { max-width: 100%; background: transparent; border: none; border-bottom: 1px solid var(--muted); border-radius: 0; padding-inline: 2px; }
  .sec-edit .e-bar :global(.trigger .name) { overflow: hidden; text-overflow: ellipsis; }
  @media print { .editbar, .add-btn { display: none; } }
</style>
