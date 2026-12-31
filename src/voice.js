import { noteTasks, applyStatus } from './tasks.js'
import { setTaskDate, taskDates } from './task-dates.js'

const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
const plain = (s) => s.replace(/[.!?]+$/, '').trim()
export const voiceNotes = (notes) =>
  notes.filter((n) => !n.external && !n.readOnly && !n.shared && !n.deleted && !n.trashed)
const open = (t) => !t.archived && !t.done && t.status !== 'canceled'
function date(offset) {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export function voicePlan(input, { note, notes, selection, dictate, undo, scope }) {
  const { body, id } = note
  const { from, to } =
    selection.from === 0 && selection.to === 0 && body.startsWith('# ')
      ? { from: body.length, to: body.length }
      : selection
  const replace = (s) => ({
    id,
    before: body,
    cursor: from + s.length,
    after: body.slice(0, from) + s + body.slice(to),
  })
  const change = (after, target = note) => ({ id: target.id, before: target.body, after })
  const text = plain(input)
  const key = fold(text)
  if (!input.trim()) return null
  if (dictate) return replace(input)
  if (/^(desfaca( isso)?|desfazer|undo)$/.test(key)) {
    const target = notes.find((n) => n.id === undo?.id)
    return target && target.body === undo.after
      ? { ...change(undo.before, target), undo: true }
      : null
  }
  if (/^(leia|ler|read)\b/.test(key)) {
    if (/^(leia|ler|read) (a selecao|selection)$/.test(key)) return { read: body.slice(from, to) }
    if (/^(leia|ler|read) (a nota|note)$/.test(key)) return { read: body }
    if (/^(leia|ler|read) (as tarefas de hoje|today.s tasks)$/.test(key))
      return {
        read: notes
          .flatMap((n) =>
            noteTasks(n.body)
              .filter(
                (t) =>
                  open(t) &&
                  taskDates(t.text).some(
                    (s) => ['scheduled', 'due'].includes(s.kind) && s.iso === date(0),
                  ),
              )
              .map((t) => t.text),
          )
          .join('\n'),
      }
    if (/proxima tarefa|next task|o que (ainda )?falta|pendentes|remaining tasks/.test(key)) {
      const list = noteTasks(body).filter(open)
      return { read: /proxima|next/.test(key) ? list[0]?.text : list.map((t) => t.text).join('\n') }
    }
    return null
  }
  if (
    /^(transforme (este trecho|a selecao) em tarefas|turn selection into tasks)$/.test(key) &&
    to > from
  )
    return replace(
      body
        .slice(from, to)
        .split('\n')
        .map((s) => (s.trim() ? '- [ ] ' + s.replace(/^[-*] /, '') : s))
        .join('\n'),
    )
  let m = text.match(
    /^(?:crie|criar|faça|create) (?:uma |a )?(?:lista|list)(?: de)? (.+?) (?:com|with) (.+)$/i,
  )
  if (m) {
    const items = m[2].split(/\s*(?:[,;]|\s+e\s+|\s+and\s+)\s*/i).filter(Boolean)

    return {
      ...change(
        body.trimEnd() +
          '\n\n## ' +
          m[1] +
          '\n\n' +
          items.map((i) => '- [ ] ' + i).join('\n') +
          '\n',
      ),
      scope: body.trimEnd().length + 2,
    }
  }
  m = text.match(
    /^(?:adicione|adicionar|inclua|add) (.+?)(?: (?:à|na|a|to) (?:lista de |nota |list )(.+))?$/i,
  )
  if (m) {
    const targetName = fold(m[2] || '')
    let target = note
    if (targetName) {
      const matches = notes.filter((n) => fold(n.name.replace(/\.md$/i, '')) === targetName)
      if (matches.length !== 1) return { ambiguous: true }
      target = matches[0]
    }
    const item = m[1].replace(/(\S+)[, ]+quer dizer[, ]+(\S+)/i, '$2')
    return change(target.body.trimEnd() + '\n- [ ] ' + item + '\n', target)
  }
  const tasks = noteTasks(body).filter((t) => !t.archived && t.offset >= (scope ?? 0))
  if (/^(conclui,? proxim[ao]|done,? next)$/.test(key)) {
    const task = tasks.find(open)
    if (!task) return null
    const after = applyStatus(body, task.mark, 'done')
    return {
      ...change(after),
      next: noteTasks(after).find((t) => t.offset >= (scope ?? 0) && open(t))?.text,
    }
  }
  if (/^(coloque as concluidas no fim|move completed to the end)$/.test(key)) {
    if (!tasks.length || tasks.some((t, i) => t.depth || (i && t.line !== tasks[i - 1].line + 1)))
      return null
    const lines = body.split('\n')
    const rows = tasks.map((t) => lines[t.line - 1])
    if (lines[tasks.at(-1).line]?.match(/^\s+\S/)) return null
    lines.splice(
      tasks[0].line - 1,
      tasks.length,
      ...rows.filter((_, i) => !tasks[i].done),
      ...rows.filter((_, i) => tasks[i].done),
    )
    return change(lines.join('\n'))
  }
  m = key.match(
    /^(?:me lembre de|lembre de|remind me to) (.+?) (hoje|amanha|today|tomorrow) (?:as |at )?([01]?\d|2[0-3])(?::([0-5]\d)| horas?)?$/,
  )
  if (m) {
    const title = text
      .replace(/^(?:me lembre de|lembre de|remind me to) /i, '')
      .slice(0, m[1].length)
    return change(
      body.trimEnd() +
        '\n- [ ] ' +
        title +
        ' ⏰ ' +
        date(/amanha|tomorrow/.test(m[2]) ? 1 : 0) +
        ' ' +
        m[3].padStart(2, '0') +
        ':' +
        (m[4] || '00') +
        '\n',
    )
  }
  m = text.match(/^(?:troque|substitua|replace) (.+?) (?:por|with) (.+)$/i)
  if (m) {
    const found = tasks.filter((t) => fold(t.text) === fold(m[1]))
    if (found.length !== 1) return { ambiguous: true }
    const at = body.indexOf(found[0].text, found[0].mark)
    return change(body.slice(0, at) + m[2] + body.slice(at + found[0].text.length))
  }
  m = key.match(
    /^(marque|conclua|complete|mova|move|agende) (?:o |a )?(primeir[oa]|segund[oa]|terceir[oa]|first|second|third|\d+)(?: item| tarefa)?(?: como (?:comprad[oa]|concluid[oa]))?(?: para | to )?(hoje|amanha|today|tomorrow)?$/,
  )
  if (m) {
    const index = /^primeir|first/.test(m[2])
      ? 0
      : /^segund|second/.test(m[2])
        ? 1
        : /^terceir|third/.test(m[2])
          ? 2
          : Number(m[2]) - 1
    const task = tasks[index]
    if (!task) return null
    if (m[3])
      return change(
        setTaskDate(body, task.mark, 'scheduled', date(/amanha|tomorrow/.test(m[3]) ? 1 : 0)),
      )
    if (/marque|conclua|complete/.test(m[1]) && open(task))
      return change(applyStatus(body, task.mark, 'done'))
  }
  return null
}
