import { calloutActions, calloutTemplate } from './callout.js'
import { accordionTemplate } from './accordion.js'
import { tabsTemplate } from './note-tabs.js'
import { t } from './i18n.js'
import { columnsTemplate } from './columns.js'
import { titleEnd as noteTitleEnd } from './frontmatter.js'

const blocks = {
  task: ['- [ ] ', 6, 6],
  divider: ['---', 3, 3],
  h1: ['# ', 2, 2],
  h2: ['## ', 3, 3],
  h3: ['### ', 4, 4],
  h4: ['#### ', 5, 5],
  quote: ['> ', 2, 2],
  list: ['- ', 2, 2],
  numbered: ['1. ', 3, 3],
  table: ['| Coluna 1 | Coluna 2 |\n| --- | --- |\n| Valor 1 | Valor 2 |', 2, 10],
  code: ['```\n\n```', 4, 4],
}

export function blockTemplate(action) {
  if (action === 'date') {
    const text = new Intl.DateTimeFormat(
      globalThis.document?.documentElement.lang || 'pt-BR',
    ).format(new Date())
    return { text, selectionFrom: text.length, selectionTo: text.length }
  }
  // An empty paragraph clears the block prefix of the current line.
  if (action === 'p') return { text: '', selectionFrom: 0, selectionTo: 0 }
  if (action === 'tabs') {
    const first = t('tabs.defaultFirst')
    const second = t('tabs.defaultSecond')
    const text = tabsTemplate(first, second)
    const offset = text.indexOf(first)
    return {
      text,
      selectionFrom: offset,
      selectionTo: offset + first.length,
    }
  }
  if (action === 'accordion') {
    const title = t('accordion.defaultTitle')
    const text = accordionTemplate(title)
    const from = text.indexOf('\n') + 1
    return { text, selectionFrom: from, selectionTo: from + title.length }
  }
  if (calloutActions.some(([id]) => id === action)) {
    const body = t('callout.defaultBody')
    const text = calloutTemplate(action.slice('callout-'.length), body)
    return { text, selectionFrom: text.length - body.length, selectionTo: text.length }
  }
  if (action === 'columns') {
    const text = columnsTemplate(['', ''])
    const start = text.indexOf('<!-- sloth:column -->') + '<!-- sloth:column -->\n\n'.length
    return { text, selectionFrom: start, selectionTo: start }
  }
  const block = blocks[action]
  return block ? { text: block[0], selectionFrom: block[1], selectionTo: block[2] } : null
}

/** The same edit for menu actions and keyboard shortcuts in both text editors. */
export function blockEdit(text, from, to, action) {
  const template = blockTemplate(action)
  if (!template) return null
  const titleEnd = noteTitleEnd(text)
  if (from <= titleEnd) {
    return {
      from: titleEnd,
      to: titleEnd,
      insert: `\n\n${template.text}\n`,
      selectionFrom: titleEnd + 2 + template.selectionFrom,
      selectionTo: titleEnd + 2 + template.selectionTo,
    }
  }
  const prefix = {
    task: '- [ ] ',
    h1: '# ',
    h2: '## ',
    h3: '### ',
    h4: '#### ',
    quote: '> ',
    list: '- ',
    numbered: '1. ',
    p: '',
  }[action]
  if (prefix !== undefined) {
    const start = text.lastIndexOf('\n', from - 1) + 1
    const newline = text.indexOf('\n', Math.max(from, to - 1))
    const end = newline < 0 ? text.length : newline
    const lines = text.slice(start, end).split('\n')
    const active = lines.every((line) => line.startsWith(prefix))
    const removed = lines.map((line) => {
      if (prefix && active) return prefix.length
      return line.match(/^(?:#{1,6}|[-*+]|\d+[.)]|>)\s+/)?.[0].length ?? 0
    })
    const next = lines.map((line, index) => (active ? '' : prefix) + line.slice(removed[index]))
    const map = (position) => {
      position = Math.min(position, end)
      const before = text.slice(start, position).split('\n')
      const index = before.length - 1
      return (
        start +
        next.slice(0, index).reduce((length, line) => length + line.length + 1, 0) +
        (active ? 0 : prefix.length) +
        Math.max(0, before[index].length - removed[index])
      )
    }
    return {
      from: start,
      to: end,
      insert: next.join('\n'),
      selectionFrom: map(from),
      selectionTo: map(to),
    }
  }
  if (calloutActions.some(([id]) => id === action)) {
    const previous = text.slice(0, from)
    const next = text.slice(to)
    const before = previous.endsWith('\n\n') ? '' : previous.endsWith('\n') ? '\n' : '\n\n'
    const after =
      !next.trim() || next.startsWith('\n\n') ? '' : next.startsWith('\n') ? '\n' : '\n\n'
    const selected = text.slice(from, to)
    const insert = selected
      ? calloutTemplate(action.slice('callout-'.length), selected)
      : template.text
    const start = from + before.length
    return {
      from,
      to,
      insert: before + insert + after,
      selectionFrom: start + template.selectionFrom,
      selectionTo: start + insert.length,
    }
  }
  if (action === 'table') {
    // A table goes before the current paragraph; selecting text must not discard it.
    from = text.lastIndexOf('\n', from - 1) + 1
    to = from
  }
  const before = text[from - 1] === '\n' ? '' : '\n\n'
  const after =
    action === 'tabs' && to === text.length
      ? '\n'
      : to < text.length && text[to] !== '\n'
        ? '\n\n'
        : ''
  const selected = ['code', 'columns', 'accordion', 'tabs'].includes(action)
    ? text.slice(from, to)
    : ''
  const insert =
    action === 'code' && selected
      ? `\`\`\`\n${selected}\n\`\`\``
      : action === 'columns' && selected
        ? columnsTemplate([selected, ''])
        : action === 'tabs' && selected
          ? tabsTemplate(t('tabs.defaultFirst'), t('tabs.defaultSecond'), selected)
          : action === 'accordion' && selected
            ? accordionTemplate(t('accordion.defaultTitle'), selected)
            : template.text
  return {
    from,
    to,
    insert: before + insert + after,
    selectionFrom: from + before.length + template.selectionFrom,
    selectionTo:
      from +
      before.length +
      (selected && action === 'code'
        ? template.selectionFrom + selected.length
        : template.selectionTo),
  }
}
