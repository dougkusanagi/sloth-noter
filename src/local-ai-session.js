import { taskDates } from './task-dates.js'
import { markdownTree } from './markdown-model.js'
import { titleEnd } from './frontmatter.js'
import { COLUMN_SEPARATOR } from './table-to-list.js'
import { noteCover } from './note-cover.js'
/**
 * Safe selection-proposal lifecycle and local desktop AI transforms
 * (C3, `docs/plans/ia-local-desktop.md`).
 * Guarantees that any edit or note switch while generation is running invalidates the proposal.
 */

import { preservesNote } from './ai-integrity.js'

export const LOCAL_AI_ENDPOINT_KEY = 'sloth-note.local-ai-endpoint'
export const LOCAL_AI_MODEL_KEY = 'sloth-note.local-ai-model'

export function createAiProposal({ noteId, from, to, baseBody, suggestion = '' }) {
  const start = Math.max(0, Math.min(from, to))
  const end = Math.max(start, Math.max(from, to))
  const body = String(baseBody ?? '')
  return {
    noteId: String(noteId ?? ''),
    from: start,
    to: end,
    baseBody: body,
    originalText: body.slice(start, end),
    suggestion: String(suggestion ?? ''),
  }
}

export function isProposalValid(proposal, { currentNoteId, currentBody }) {
  if (!proposal || !proposal.noteId) return false
  if (proposal.noteId !== currentNoteId) return false
  if (proposal.baseBody !== currentBody) return false
  if (proposal.to > currentBody.length) return false
  return true
}

export function applyAiProposal(proposal, { currentNoteId, currentBody }) {
  if (!isProposalValid(proposal, { currentNoteId, currentBody })) {
    return { ok: false, body: currentBody, error: 'stale_proposal' }
  }
  const nextBody =
    currentBody.slice(0, proposal.from) + proposal.suggestion + currentBody.slice(proposal.to)
  return { ok: true, body: nextBody, error: null }
}

function fallbackSummarizeLine(text) {
  const lines = String(text)
    .split('\n')
    .map((line) =>
      line
        .trim()
        .replace(/^(?:[-*+]|#{1,6}|>|\d+[.)])\s+/, '')
        .replace(/^\[[ xX~?-]\]\s+/, ''),
    )
    .filter((line) => line && !line.startsWith('<!--'))
  if (!lines.length) return ''
  return lines[0]
    .split(/(?<=[.!?])\s+/)[0]
    .replace(/\s+/g, ' ')
    .trim()
}

export function summaryTarget(body, previous) {
  const cover = noteCover(body)
  const start = (cover?.position.end.offset ?? titleEnd(body)) + 1
  if (start >= body.length) return null
  const first = body.slice(start).split('\n', 1)[0]
  // Keep the blank line separating the cover from its following paragraph.
  const from = cover && !first ? start + 1 : start
  const existing = body.slice(from).split('\n', 1)[0]
  const generated = previous && existing === previous
  const content = body.slice(from + (generated ? existing.length : 0)).trim()
  if (!content) return null
  return {
    from,
    to: from + (generated ? existing.length : 0),
    source: content,
    suffix: existing && !generated ? '\n\n' : '',
  }
}

export function listAt(body, from, to = from) {
  return markdownTree(body).children.find(
    (node) =>
      node.type === 'list' && node.position.start.offset <= from && node.position.end.offset >= to,
  )
}

function listParts(text) {
  const end = text.trimEnd().length
  const list = listAt(text, 0, end)
  if (!list) throw Error('list')
  const suffix = text.slice(list.position.end.offset)
  const items = list.children.map(({ position: p }) => text.slice(p.start.offset, p.end.offset))
  const gaps = list.children.map(({ position: p }, i) =>
    text.slice(i ? list.children[i - 1].position.end.offset : 0, p.start.offset),
  )
  return {
    items,
    join(order) {
      if (
        !Array.isArray(order) ||
        order.length !== items.length ||
        new Set(order).size !== items.length ||
        !order.every((i) => Number.isInteger(i) && i >= 0 && i < items.length)
      )
        throw Error('invalid')
      return (
        order
          .map(
            (id, i) =>
              gaps[i] +
              (list.ordered ? items[id].replace(/^\d+/, items[i].match(/^\d+/)[0]) : items[id]),
          )
          .join('') + suffix
      )
    },
  }
}

function priority(item) {
  const index = [/#urgente\b/i, /#prioridade\b/i, /#seguran[çc]a\b/i, /#bug\b/i].findIndex(
    (pattern) => pattern.test(item),
  )
  return index < 0 ? 4 : index
}

function offlineTable(text) {
  const rows = text
    .split('\n')
    .map((line) => line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '').trim())
    .filter(Boolean)
    .map((row) => {
      if (row.includes('|'))
        return row
          .replace(/^\||(?<!\\)\|$/g, '')
          .split(/(?<!\\)\|/)
          .map((c) => c.trim())
      // The list may come from a table (see table-to-list.js), with every column marked.
      if (row.includes(COLUMN_SEPARATOR)) return row.split(COLUMN_SEPARATOR).map((c) => c.trim())
      const split = /:\s+| - |\t/.exec(row)
      return split ? [row.slice(0, split.index), row.slice(split.index + split[0].length)] : [row]
    })
  const n = rows.reduce((max, row) => Math.max(max, row.length), 2)
  if (n > 64) throw Error('invalid')
  const header = Array.from({ length: n }, (_, i) => ['Item', 'Detalhes'][i] ?? 'Coluna ' + (i + 1))
  return [header, header.map(() => '---'), ...rows]
    .map((row) => '| ' + header.map((_, i) => row[i] ?? '').join(' | ') + ' |')
    .join('\n')
}

export function tableRows(text) {
  const nodes = markdownTree(text).children
  const table = nodes[0]
  if (nodes.length !== 1 || table.type !== 'table' || table.children.length < 2)
    throw Error('invalid')
  return table.children.map((row) => {
    if (row.children.length !== table.children[0].children.length) throw Error('invalid')
    return row.children.map(({ position: p }) =>
      text
        .slice(p.start.offset, p.end.offset)
        .replace(/^\||\|$/g, '')
        .trim(),
    )
  })
}

export function localUrl(value) {
  const url = new URL(value)
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.username ||
    url.password
  )
    throw Error('endpoint')
  return url
}
export async function localRequest(endpoint, init = {}) {
  const response = await fetch(localUrl(endpoint), {
    ...init,
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  })
  if (!response.ok) throw Error('connection')
  return response.json()
}

/**
 * Returns embedded llama.cpp model status when running in the Tauri desktop app, or null on web.
 */
export async function getEmbeddedAiStatus() {
  if (typeof window === 'undefined' || !window.__TAURI_INTERNALS__) return null
  try {
    const { invoke } = await import('@tauri-apps/api/core')
    return await invoke('local_ai_status')
  } catch {
    return null
  }
}

/**
 * Downloads the default Qwen3.5-0.8B GGUF model on demand for the embedded llama.cpp runtime.
 */
export async function downloadEmbeddedAiModel() {
  if (typeof window === 'undefined' || !window.__TAURI_INTERNALS__) {
    throw new Error('local_ai_unsupported')
  }
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke('local_ai_download_model')
}

export async function runLocalAiTransform(
  action,
  text,
  { criterion = 'priority', signal, offline = false, length = 140 } = {},
) {
  const endpoint = !offline && globalThis.localStorage?.getItem(LOCAL_AI_ENDPOINT_KEY)
  if (criterion === 'complexity' && !endpoint) throw Error('model')

  const model = endpoint && (globalThis.localStorage?.getItem(LOCAL_AI_MODEL_KEY) || 'lfm3-omni')
  const list = action === 'reorder-list' ? listParts(text) : null
  if (list?.items.length === 1) return { text, source: 'offline-fallback' }
  if (action === 'proofread') return { text, source: 'offline-fallback' }
  let usedModel = Boolean(endpoint)
  let output
  if (endpoint) {
    const instruction = list
      ? 'Ordene os itens por ' +
        criterion +
        '. Retorne apenas um array JSON dos índices originais, começando em 0, uma vez cada.'
      : action === 'to-table'
        ? 'Converta em uma tabela Markdown com cabeçalho. Preserve todos os dados. Retorne apenas a tabela.'
        : 'Resuma em português em uma linha de até ' + length + ' caracteres, sem Markdown.'
    const data = await localRequest(endpoint, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          { role: 'system', content: instruction },
          { role: 'user', content: list ? JSON.stringify(list.items) : text },
        ],
      }),
    })
    const content = data?.choices?.[0]?.message?.content
    if (typeof content !== 'string' || !content.trim()) throw Error('invalid')
    output = content.trim().replace(/^\x60{3}(?:json|markdown|md)?\s*\n([\s\S]*?)\n\x60{3}$/i, '$1')
    if (list) output = list.join(JSON.parse(output))
    else if (/!\[|<\/?[a-z]|<!--/i.test(output)) throw Error('invalid')
  } else if (!offline && !list && (await getEmbeddedAiStatus())?.modelReady) {
    const nativeAction = action === 'summarize-line' ? 'summarize' : action
    const { invoke } = await import('@tauri-apps/api/core')
    output = await invoke('local_ai_generate', { action: nativeAction, text, criterion })
    signal?.throwIfAborted()
    if (
      typeof output !== 'string' ||
      /!\[|<\/?[a-z]|<!--/i.test(output) ||
      !preservesNote(nativeAction, text, output)
    )
      throw Error('invalid')
    usedModel = true
  } else if (list) {
    const label = (item) => item.replace(/^(?:[-*+]|\d+[.)])\s+(?:\[[ xX~?-]\]\s+)?/, '')
    const key = (item) => {
      const line = item.split('\n', 1)[0]
      if (criterion === 'deadline')
        return taskDates(line).find((d) => d.kind === 'due')?.iso ?? '9999-99-99'
      if (criterion === 'status')
        return ['~', ' ', '?', 'x', '-'].indexOf(
          line.match(/\[([ xX~?-])\]/)?.[1].toLowerCase() ?? '-',
        )
      if (criterion === 'alphabetical') return label(item)
      if (criterion === 'length') return label(item).length
      return priority(item)
    }
    const keys = list.items.map(key)
    const compare = (a, b) =>
      typeof a === 'number' ? a - b : a.localeCompare(b, 'pt-BR', { numeric: true })
    output = list.join(list.items.map((_, i) => i).sort((i, j) => compare(keys[i], keys[j])))
  } else output = action === 'to-table' ? offlineTable(text) : fallbackSummarizeLine(text)
  if (action === 'to-table') tableRows(output)
  if (action === 'summarize-line') {
    output = output.replace(/\s+/g, ' ').trim()
    if (!output || /^([#>]|[-*+]\s|\d+[.)]\s|<!--|!\[|\x60{3})/.test(output)) throw Error('invalid')
    if (output.length > length) output = output.slice(0, length - 1).trimEnd() + '…'
  }
  return { text: output, source: usedModel ? 'local-model' : 'offline-fallback' }
}
