<script lang="ts">
  import { tick } from 'svelte'
  import { DEFAULT_PRINT, PAPER_SIZES, type Checklist, type PaperSize, type PrintableChecklist } from '../model'
  import { app } from '../store.svelte'
  import { findRevision, printable, type RevisionRef } from '../revision'
  import { marksFor, withMarks } from '../changes'
  import { layout, type MeasuredSection, type Page } from './layout'
  import { geometry, PX_PER_MM } from './geometry'
  import SectionBox from './SectionBox.svelte'
  import PageHeader from './PageHeader.svelte'
  import Markup from '../components/Markup.svelte'
  import IconButton from '../components/IconButton.svelte'
  import { ArrowLeft, FileUp, FileText, Printer } from '@lucide/svelte'

  let { checklist: list, rev, onBack }: {
    checklist: Checklist
    /** The draft or an earlier revision, instead of the current one. */
    rev?: RevisionRef
    onBack: () => void
  } = $props()
  const revision = $derived(findRevision(list, rev))
  const marks = $derived(marksFor(list, revision))
  /** Bars at what changed since the previous revision: off every time, as most printouts are for use. */
  let showChanges = $state(false)
  const plain = $derived(printable(list, revision))
  const c = $derived(showChanges && marks ? withMarks(plain, marks) : plain)

  const settings = $derived(c.print ?? DEFAULT_PRINT)
  const g = $derived(geometry(settings))

  let measureEl: HTMLDivElement | undefined = $state()
  let pages = $state<Page[]>([])
  /** Which export is running, if any. */
  let exporting = $state<'' | 'pdf' | 'word'>('')
  let previewWidth = $state(0)
  // Shrink the on-screen preview to fit narrow screens; printing always uses real size.
  const zoom = $derived(previewWidth ? Math.min(1, (previewWidth - 4) / (g.width * PX_PER_MM)) : 1)
  let error = $state('')

  // Re-measure and re-flow whenever the checklist content or print settings change.
  $effect(() => {
    JSON.stringify($state.snapshot(c))
    const geo = g
    const columns = settings.columns
    let cancelled = false
    ;(async () => {
      await tick()
      await document.fonts?.ready
      if (cancelled || !measureEl) return
      const measured: MeasuredSection[] = [...measureEl.querySelectorAll<HTMLElement>('.box')].map((box, si) => {
        const rows = [...box.querySelectorAll<HTMLElement>('.cl-row')]
        const style = getComputedStyle(box)
        return {
          title: rows[0].getBoundingClientRect().height,
          items: rows.slice(1).map((r) => r.getBoundingClientRect().height),
          levels: c.sections[si].items.map((i) => i.indent ?? 0),
          border: parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth),
          keepTogether: c.sections[si].style === 'emergency',
        }
      })
      pages = layout(measured, {
        columnHeight: geo.contentHeight * PX_PER_MM - 1,
        columns,
        gap: geo.sectionGap * PX_PER_MM,
      })
    })()
    return () => (cancelled = true)
  })

  // Belongs to the checklist, not to a revision: a released one is not changed by it.
  function setPaper(p: PaperSize) {
    list.print = { ...settings, paper: p }
  }
  function setColumns(n: 1 | 2) {
    list.print = { ...settings, columns: n }
  }

  // Both exporters are loaded only when used, so pdf-lib and docx stay out of the main bundle.
  async function exportFile(kind: 'pdf' | 'word') {
    exporting = kind
    error = ''
    try {
      const snapshot = $state.snapshot(c) as PrintableChecklist
      if (kind === 'pdf') await (await import('./pdf')).exportPdf(snapshot, app.logo)
      else await (await import('./docx')).exportDocx(snapshot, app.logo)
    } catch (e) {
      console.error(e)
      error = `${kind === 'pdf' ? 'PDF' : 'Word'} export failed: ${(e as Error).message}`
    } finally {
      exporting = ''
    }
  }

  const pageCss = $derived(`<style>@page { size: ${g.width}mm ${g.height}mm; margin: 0; }</style>`)
</script>

<svelte:head>{@html pageCss}</svelte:head>

<div class="toolbar no-print">
  <IconButton icon={ArrowLeft} label="Back" onclick={onBack} />
  <label>Paper
    <select value={settings.paper} onchange={(e) => setPaper(e.currentTarget.value as PaperSize)}>
      {#each Object.keys(PAPER_SIZES) as p (p)}<option value={p}>{p}</option>{/each}
    </select>
  </label>
  <label>Columns
    <select value={settings.columns} onchange={(e) => setColumns(Number(e.currentTarget.value) as 1 | 2)}>
      <option value={1}>1</option><option value={2}>2</option>
    </select>
  </label>
  <!-- Only when there is something to put a bar at: removed rows and changed details have none on paper. -->
  {#if marks && (marks.items.size || marks.sections.size)}
    <label class="check"><input type="checkbox" bind:checked={showChanges} />Mark changes since v{marks.from.revision}</label>
  {/if}
  <div class="actions">
    <button class="icon-text primary" onclick={() => window.print()}><Printer size={20} aria-hidden="true" />Print</button>
    <button class="icon-text" onclick={() => exportFile('pdf')} disabled={!!exporting}>
      <FileUp size={20} aria-hidden="true" />{exporting === 'pdf' ? 'Exporting…' : 'Export PDF'}
    </button>
    <button class="icon-text" onclick={() => exportFile('word')} disabled={!!exporting}>
      <FileText size={20} aria-hidden="true" />{exporting === 'word' ? 'Exporting…' : 'Export Word'}
    </button>
  </div>
</div>
{#if error}<p class="error no-print" role="alert">{error}</p>{/if}

<!-- Off-screen copy used only to measure row heights at the real column width. -->
<div class="measure" bind:this={measureEl} style:width="{g.columnWidth}mm" aria-hidden="true">
  {#each c.sections as s (s.id)}<SectionBox section={s} />{/each}
</div>

<div class="sheets" bind:clientWidth={previewWidth} style:--zoom={zoom}>
  {#each pages as page, pi (pi)}
    <div class="sheet" style:width="{g.width}mm" style:height="{g.height}mm">
      <div class="header" style:top="{g.margin.top}mm" style:left="{g.margin.side}mm" style:right="{g.margin.side}mm" style:height="{g.header}mm">
        <PageHeader checklist={c} logo={app.logo} />
      </div>
      <div class="content" style:top="{g.contentTop}mm" style:left="{g.margin.side}mm" style:width="{g.contentWidth}mm"
        style:height="{g.contentHeight}mm" style:column-gap="{g.columnGap}mm" style:grid-template-columns="repeat({settings.columns}, minmax(0, 1fr))">
        {#each page as column, ci (ci)}
          <div class={["column", { separator: ci > 0 }]} style:gap="{g.sectionGap}mm" style:--half-gap="{g.columnGap / 2}mm">
            {#each column.filter((x) => c.sections[x.section]) as seg (seg.section + ':' + seg.from)}
              <SectionBox section={c.sections[seg.section]} from={seg.from} to={seg.to} showTitle={seg.showTitle} marks={c.marks} />
            {/each}
          </div>
        {/each}
      </div>
      <div class="footer" style:bottom="{g.margin.bottom}mm" style:left="{g.margin.side}mm" style:right="{g.margin.side}mm" style:height="{g.footer}mm">
        {#if c.effectivity}<div class="extra"><Markup text={c.effectivity} /></div>{/if}
        <div class="date">{c.revisionDate ?? ''}</div>
        <div class="page-no">Page {pi + 1}</div>
      </div>
    </div>
  {/each}
</div>

<style>
  .toolbar label { display: flex; gap: 6px; align-items: center; }
  .check { min-height: 40px; }
  .check input { width: 20px; height: 20px; min-height: 0; margin: 0; accent-color: var(--accent-ink); }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .icon-text { display: inline-flex; align-items: center; gap: 6px; min-height: 40px; }
  select { font: inherit; color: inherit; background: var(--bg); border: 1px solid var(--border); border-radius: 6px; padding: 6px; min-height: 36px; }
  .measure { position: absolute; left: -10000px; top: 0; visibility: hidden; }
  .sheets { overflow-x: auto; padding: 8px 0; }
  @media screen { .sheet { zoom: var(--zoom, 1); } }
  .sheet { position: relative; background: #fff; color: #000; box-shadow: 0 1px 6px rgba(0, 0, 0, .35); margin: 0 auto 16px; overflow: hidden; }
  .header, .content, .footer { position: absolute; }
  .content { display: grid; align-items: start; }
  .column { display: flex; flex-direction: column; position: relative; min-height: 0; }
  .column.separator::before { content: ''; position: absolute; left: calc(-1 * var(--half-gap)); top: 0; height: 100%; border-left: 0.75pt solid #000; }
  .footer { display: grid; grid-template-columns: 1fr auto 1fr; align-content: end; line-height: 1.15; white-space: nowrap; font-family: Arial, Helvetica, sans-serif; font-size: 9pt; color: #000; }
  .extra { grid-column: 1 / -1; overflow: hidden; text-overflow: ellipsis; }
  .date { grid-column: 2; }
  .page-no { text-align: right; }

  @media print {
    :global(body), :global(main) { margin: 0 !important; padding: 0 !important; max-width: none !important; background: #fff !important; }
    :global(header), .no-print, .measure { display: none !important; }
    .sheets { padding: 0; overflow: visible; }
    .sheet { box-shadow: none; margin: 0; break-after: page; }
    .sheet:last-child { break-after: auto; }
  }
</style>
