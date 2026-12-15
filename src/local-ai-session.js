/**
 * Safe selection-proposal lifecycle and local desktop AI transforms
 * (C3, `docs/plans/ia-local-desktop.md`).
 * Guarantees that any edit or note switch while generation is running invalidates the proposal.
 */

import { preservesNote } from './ai-integrity.js'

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

function fallbackSummarize(text) {
  const lines = String(text)
    .split('\n')
    .map((line) => line.replace(/^[-*+#>\s]+/, '').trim())
    .filter(Boolean)
  if (!lines.length) return text
  const sentences = lines
    .join(' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
  const picked = (sentences.length > 1 ? sentences : lines).slice(0, 3)
  return `**Resumo:**\n${picked.map((item) => `- ${item}`).join('\n')}`
}

function fallbackToTable(text) {
  const rows = String(text)
    .split('\n')
    .map((line) => line.replace(/^\s*(?:[-*+]|\d+[.)])\s*/, '').trim())
    .filter(Boolean)
  if (!rows.length) return text
  const parsed = rows.map((row) => {
    if (row.includes('|')) return row.split('|').map((c) => c.trim()).filter(Boolean)
    if (row.includes(':')) {
      const idx = row.indexOf(':')
      return [row.slice(0, idx).trim(), row.slice(idx + 1).trim()]
    }
    if (row.includes(' - ')) return row.split(' - ').map((c) => c.trim())
    return [row, '']
  })
  const cols = Math.max(2, ...parsed.map((r) => r.length))
  const header = Array.from({ length: cols }, (_, i) => (i === 0 ? 'Item' : i === 1 ? 'Detalhes' : `Coluna ${i + 1}`))
  const sep = header.map(() => '---')
  const body = parsed.map((r) =>
    Array.from({ length: cols }, (_, i) => (r[i] ?? '').replace(/\|/g, '\\|')),
  )
  return [
    `| ${header.join(' | ')} |`,
    `| ${sep.join(' | ')} |`,
    ...body.map((r) => `| ${r.join(' | ')} |`),
  ].join('\n')
}

function reorderList(text, criterion = 'priority') {
  const lines = String(text).split(/\r?\n/)
  if (lines.some(line => line.trim() && !/^[-*+] /.test(line))) return text
  if (lines.length <= 1) return text
  const score = (line) => {
    const lower = line.toLowerCase()
    if (criterion === 'priority') {
      if (lower.includes('#urgente')) return 0
      if (lower.includes('#prioridade')) return 1
      if (lower.includes('#segurança') || lower.includes('#seguranca')) return 2
      if (lower.includes('#bug')) return 3
      return 4
    }
    return 0
  }
  const sorted = lines.filter(line => line.trim()).sort((a, b) => {
    if (criterion === 'length') return a.length - b.length
    if (criterion === 'priority') {
      const diff = score(a) - score(b)
      if (diff !== 0) return diff
    }
    return 0
  })
  let index = 0
  return lines.map(line => line.trim() ? sorted[index++] : line).join(text.includes('\r\n') ? '\r\n' : '\n')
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

export async function runLocalAiTransform(action, text, { criterion = 'priority' } = {}) {
  if (action === 'reorder-list') {
    return { text: reorderList(text, criterion), source: 'offline-fallback' }
  }
  if (typeof window !== 'undefined' && window.__TAURI_INTERNALS__) {
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      const content = await invoke('local_ai_generate', { action, text, criterion })
      if (typeof content === 'string' && preservesNote(action, text, content)) {
        return { text: content.trimEnd(), source: 'embedded-llama' }
      }
    } catch {
      // A note must never leave the device when generation fails.
    }
  }
  if (action === 'summarize') return { text: fallbackSummarize(text), source: 'offline-fallback' }
  if (action === 'to-table') {
    const table = fallbackToTable(text)
    if (preservesNote(action, text, table)) return { text: table, source: 'offline-fallback' }
  }
  return { text, source: 'offline-fallback' }
}
