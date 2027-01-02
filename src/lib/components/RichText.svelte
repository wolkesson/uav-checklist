<script lang="ts" module>
  /** What the toolbar shows as pressed (or disabled) for the caret or selection. */
  export interface FormatState { bold: boolean; italic: boolean; underline: boolean; button: boolean; menu: boolean; inGui: boolean }
  export const NO_FORMAT: FormatState = { bold: false, italic: false, underline: false, button: false, menu: false, inGui: false }
</script>

<script lang="ts">
  import { onMount } from 'svelte'
  import { pathAround, type Format } from '../format'
  import { buttonHtml, caretToEnd, markupOf, pathHtml, toHtml } from '../richtext'

  /**
   * WYSIWYG text field: shows bold, italic, underline, GUI buttons and menu paths as they look,
   * and stores markup (markup.ts). One line of text that wraps; Enter is the caller's (onkeydown).
   * Pasting inserts plain text. GUI elements are atomic: select one (or put the caret on it) and
   * press its toolbar button again to turn it back into text.
   */
  let {
    value,
    onchange,
    onkeydown,
    onstate,
    onfocus,
    noBold = false,
    label,
    placeholder = '',
    class: cls = '',
  }: {
    value: string
    onchange: (markup: string) => void
    onkeydown?: (e: KeyboardEvent) => void
    onstate?: (s: FormatState) => void
    onfocus?: () => void
    /** No bold (the value field, which is bold already). */
    noBold?: boolean
    label: string
    placeholder?: string
    class?: string
  } = $props()

  let el: HTMLDivElement | undefined = $state()
  let shown = '' // the markup the field shows now

  // Show the value when it changes from outside (undo, another row): not while typing, which
  // would move the caret.
  $effect(() => {
    const v = value ?? ''
    if (el && v !== shown) {
      el.innerHTML = toHtml(v)
      shown = v
      if (document.activeElement === el) caretToEnd(el) // e.g. after Undo in the row
    }
  })

  function emit() {
    if (!el) return
    if (!el.textContent?.replace(/\u200B/g, '')) el.innerHTML = '' // empty: show the placeholder
    const md = markupOf(el)
    if (md !== shown) { shown = md; onchange(md) }
    report()
  }

  const selRange = () => {
    const sel = document.getSelection()
    return sel && sel.rangeCount && el?.contains(sel.anchorNode) ? sel.getRangeAt(0) : null
  }
  /** GUI elements of a kind that the selection touches, or that hold the caret. */
  function guiTouched(kind: 'gui-btn' | 'gui-path'): HTMLElement[] {
    const r = selRange()
    if (!r || !el) return []
    const all = [...el.querySelectorAll<HTMLElement>(`.${kind}`)]
    return all.filter((g) => (r.collapsed ? g.contains(r.startContainer) : r.intersectsNode(g)))
  }

  // Where the cursor last was in this field, as text offsets: a menu that takes focus (Symbol,
  // from the keyboard) can still insert there after the field has been redrawn on blur.
  let lastPos: [number, number] | null = null
  const offsetOf = (node: Node, offset: number) => {
    const r = document.createRange()
    r.setStart(el!, 0)
    r.setEnd(node, offset)
    return r.toString().length
  }
  function pointAt(pos: number): [Node, number] {
    const walk = document.createTreeWalker(el!, NodeFilter.SHOW_TEXT)
    let n: Node | null
    let last: Node | null = null
    while ((n = walk.nextNode())) {
      const len = n.textContent?.length ?? 0
      if (pos <= len) return [n, pos]
      pos -= len
      last = n
    }
    return last ? [last, last.textContent?.length ?? 0] : [el!, el!.childNodes.length]
  }

  // Only while the field has focus (and once on blur, before its redraw): a redraw moves the selection
  // to the field's start, and the selectionchange that follows must not count as the cursor.
  function savePos(onBlur = false) {
    if (!onBlur && document.activeElement !== el) return
    const r = selRange()
    if (r && el) lastPos = [offsetOf(r.startContainer, r.startOffset), offsetOf(r.endContainer, r.endOffset)]
  }

  function report() {
    savePos()
    if (!onstate || !el || document.activeElement !== el) return
    const button = guiTouched('gui-btn').length > 0
    const menu = guiTouched('gui-path').length > 0
    const q = (c: string) => { try { return document.queryCommandState(c) } catch { return false } }
    const inGui = button || menu
    onstate({ bold: !inGui && !noBold && q('bold'), italic: !inGui && q('italic'), underline: !inGui && q('underline'), button, menu, inGui })
  }

  /** With nothing selected, the word at the caret (as word processors do), else the selection.
   *  For a menu path, the whole "Maps > Download" typed round the caret (pathAround). */
  function wordOrSelection(path = false): Range | null {
    const r = selRange()
    if (!r) return null
    if (!r.collapsed) return r
    const n = r.startContainer
    if (n.nodeType !== Node.TEXT_NODE) return null
    const t = n.textContent ?? ''
    const p = path ? pathAround(t, r.startOffset) : null
    if (p) {
      const w = document.createRange()
      w.setStart(n, p[0])
      w.setEnd(n, p[1])
      return w
    }
    let a = r.startOffset, b = r.startOffset
    while (a > 0 && /[\p{L}\p{N}_-]/u.test(t[a - 1])) a--
    while (b < t.length && /[\p{L}\p{N}_-]/u.test(t[b])) b++
    if (a === b) return null
    const w = document.createRange()
    w.setStart(n, a)
    w.setEnd(n, b)
    return w
  }

  function select(node: Node) {
    const r = document.createRange()
    r.selectNode(node)
    const sel = document.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(r)
  }

  function toggleGui(kind: 'gui-btn' | 'gui-path') {
    const touched = guiTouched(kind)
    if (touched.length) {
      // Back to editable text: a path as "Maps > Download", screen text as itself.
      let last: Text | null = null
      for (const g of touched) {
        const items = [...g.querySelectorAll('.gui-menu')].map((m) => m.textContent ?? '')
        last = document.createTextNode(kind === 'gui-path' ? items.join(' > ') : (g.textContent ?? ''))
        const next = g.nextSibling
        if (next?.nodeType === Node.TEXT_NODE && next.textContent?.startsWith('\u200B')) next.textContent = next.textContent.slice(1)
        g.replaceWith(last)
      }
      if (last) select(last)
      return
    }
    const r = wordOrSelection(kind === 'gui-path')
    if (!r) return
    const text = r.toString().replace(/\u200B/g, '').replace(/\s+/g, ' ').trim()
    if (!text) return
    const items = text.split(/\s*[>›]\s*/).filter(Boolean)
    const tpl = document.createElement('template')
    tpl.innerHTML = (kind === 'gui-btn' ? buttonHtml(text) : pathHtml(items.length > 1 ? items : [text])) + '\u200B'
    const node = tpl.content.firstChild as HTMLElement
    r.deleteContents()
    r.insertNode(tpl.content)
    select(node)
  }

  /** Applies a format from the toolbar or a shortcut: toggles it for the selection or caret. */
  export function command(f: Format) {
    if (!el) return
    if (document.activeElement !== el) el.focus()
    if (f === 'button') toggleGui('gui-btn')
    else if (f === 'menu') toggleGui('gui-path')
    else if (f === 'bold' && noBold) return
    else if (!guiTouched('gui-btn').length && !guiTouched('gui-path').length) {
      document.execCommand('styleWithCSS', false, 'false')
      document.execCommand(f)
    }
    emit()
  }

  /** Inserts plain text where the cursor was (or at the end), replacing a selection, as typing does. */
  export function insert(text: string) {
    if (!el) return
    const pos = lastPos
    if (document.activeElement !== el) el.focus()
    if (pos) {
      const r = document.createRange()
      r.setStart(...pointAt(pos[0]))
      r.setEnd(...pointAt(pos[1]))
      const sel = document.getSelection()
      sel?.removeAllRanges()
      sel?.addRange(r)
    } else caretToEnd(el)
    document.execCommand('insertText', false, text)
    emit()
  }

    function paste(e: ClipboardEvent) {
    e.preventDefault()
    const text = (e.clipboardData?.getData('text/plain') ?? '').replace(/\s*\n\s*/g, ' ')
    if (!text) return // nothing to paste (e.g. a picture): keep the selection, don't delete it
    document.execCommand('insertText', false, text)
  }

  onMount(() => {
    const onSel = () => report()
    document.addEventListener('selectionchange', onSel)
    return () => document.removeEventListener('selectionchange', onSel)
  })
</script>

<div
  bind:this={el}
  class="rich {cls}"
  contenteditable="true"
  role="textbox"
  tabindex="0"
  aria-multiline="false"
  aria-label={label}
  data-placeholder={placeholder}
  data-markup={value}
  spellcheck="true"
  oninput={emit}
  onblur={() => {
    savePos(true) // now, not on the next selectionchange: the redraw below would lose the cursor
    if (el && el.innerHTML !== toHtml(shown)) el.innerHTML = toHtml(shown)
  }}
  onfocus={() => { onfocus?.(); report() }}
  onkeydown={onkeydown}
  onpaste={paste}
  ondrop={(e) => e.preventDefault()}
></div>

<style>
  .rich { white-space: pre-wrap; overflow-wrap: anywhere; cursor: text; }
  .rich:empty::before { content: attr(data-placeholder); color: var(--muted); pointer-events: none; }
  /* Atomic GUI elements: selected as a whole. */
  .rich :global(.gui-btn), .rich :global(.gui-path) { cursor: default; }
  .rich :global(.gui-path) { white-space: normal; }
</style>
