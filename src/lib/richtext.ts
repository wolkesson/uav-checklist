/**
 * The WYSIWYG item text field (RichText.svelte) shows the markup as formatted HTML and turns
 * what the user edits back into markup (markup.ts stays the stored format).
 * GUI buttons and menu paths are atomic (contenteditable="false"): typing next to one never goes
 * into it; pressing its toolbar button again turns it back into text to edit.
 */
import { MENU_SEP, parseMarkup, toMarkup, type Run } from './markup'

const html = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
/** Follows an atomic element so the caret can always go after it. Removed when read back. */
const ZWSP = '\u200B'

function wrapFlags(r: Run, inner: string): string {
  let out = inner
  if (r.sup) out = `<sup>${out}</sup>`
  if (r.italic) out = `<i>${out}</i>`
  if (r.bold) out = `<b>${out}</b>`
  if (r.underline) out = `<u>${out}</u>`
  return out
}

export function pathHtml(items: string[]): string {
  return `<span class="gui-path" contenteditable="false">${items.map((t) => `<span class="gui-menu">${html(t)}</span>`).join(`<span class="gui-sep"> ${MENU_SEP} </span>`)}</span>`
}
export const buttonHtml = (t: string) => `<span class="gui-btn" contenteditable="false">${html(t)}</span>`

/** Markup as the field's HTML. */
export function toHtml(markup: string): string {
  const runs = parseMarkup(markup)
  let out = ''
  for (let i = 0; i < runs.length; i++) {
    const r = runs[i]
    if (r.gui === 'button') out += wrapFlags(r, buttonHtml(r.text)) + ZWSP
    else if (r.gui === 'menu' || r.gui === 'menu-sep') {
      const items: string[] = []
      while (i < runs.length && (runs[i].gui === 'menu' || runs[i].gui === 'menu-sep')) { if (runs[i].gui === 'menu') items.push(runs[i].text); i++ }
      i--
      out += wrapFlags(r, pathHtml(items)) + ZWSP
    } else out += wrapFlags(r, html(r.text))
  }
  return out
}

type Flags = Pick<Run, 'bold' | 'italic' | 'underline' | 'sup'>

function flagsOf(el: HTMLElement, inherited: Flags): Flags {
  const f = { ...inherited }
  const tag = el.tagName
  const st = el.style
  if (tag === 'B' || tag === 'STRONG' || st.fontWeight === 'bold' || Number(st.fontWeight) >= 600) f.bold = true
  if (st.fontWeight === 'normal' || (st.fontWeight && Number(st.fontWeight) < 600)) f.bold = false
  if (tag === 'I' || tag === 'EM' || st.fontStyle === 'italic') f.italic = true
  if (st.fontStyle === 'normal') f.italic = false
  if (tag === 'U' || st.textDecoration.includes('underline') || st.textDecorationLine.includes('underline')) f.underline = true
  if (tag === 'SUP') f.sup = true
  return f
}

/** The field's content as formatted runs. */
export function fromDom(root: HTMLElement): Run[] {
  const runs: Run[] = []
  const walk = (node: Node, flags: Flags) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent ?? '').replace(/\u200B/g, '').replace(/\u00A0/g, ' ').replace(/\s*\n\s*/g, ' ')
      if (text) runs.push({ ...flags, text })
      return
    }
    if (!(node instanceof HTMLElement)) return
    if (node.tagName === 'BR') { runs.push({ ...flags, text: ' ' }); return }
    if (node.classList.contains('gui-btn')) { runs.push({ ...flags, text: (node.textContent ?? '').replace(/\u200B/g, '').trim(), gui: 'button' }); return }
    if (node.classList.contains('gui-path')) {
      // Each .gui-menu is an item (a lone one is screen text); items may hold ">" themselves.
      const items = [...node.querySelectorAll('.gui-menu')].map((m) => (m.textContent ?? '').replace(/\u200B/g, '').trim()).filter(Boolean)
      items.forEach((t, i) => { if (i) runs.push({ ...flags, text: ` ${MENU_SEP} `, gui: 'menu-sep' }); runs.push({ ...flags, text: t, gui: 'menu' }) })
      return
    }
    const f = flagsOf(node, flags)
    if ((node.tagName === 'DIV' || node.tagName === 'P') && runs.length) runs.push({ ...flags, text: ' ' })
    node.childNodes.forEach((n) => walk(n, f))
  }
  root.childNodes.forEach((n) => walk(n, {}))
  return runs
}

export const markupOf = (root: HTMLElement) => toMarkup(fromDom(root))

/** Text before / after the caret, ignoring the helper characters. */
function around(root: HTMLElement): { before: string; after: string } | null {
  const sel = root.ownerDocument.getSelection()
  if (!sel || !sel.rangeCount || !root.contains(sel.anchorNode)) return null
  const r = sel.getRangeAt(0)
  const pre = root.ownerDocument.createRange()
  pre.selectNodeContents(root)
  pre.setEnd(r.startContainer, r.startOffset)
  const post = root.ownerDocument.createRange()
  post.selectNodeContents(root)
  post.setStart(r.endContainer, r.endOffset)
  const clean = (t: string) => t.replace(/\u200B/g, '')
  return { before: clean(pre.toString()), after: clean(post.toString()) }
}
export const caretAtStart = (root: HTMLElement) => around(root)?.before === ''
export const caretAtEnd = (root: HTMLElement) => around(root)?.after === ''

/** Puts the caret at the end (focusing the field). */
export function caretToEnd(root: HTMLElement) {
  root.focus()
  const sel = root.ownerDocument.getSelection()
  const r = root.ownerDocument.createRange()
  r.selectNodeContents(root)
  r.collapse(false)
  sel?.removeAllRanges()
  sel?.addRange(r)
}
