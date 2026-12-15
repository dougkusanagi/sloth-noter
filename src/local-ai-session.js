/**
 * Safe selection-proposal lifecycle and local desktop AI transforms
 * (C3, `docs/plans/ia-local-desktop.md`).
 * Guarantees that any edit or note switch while generation is running invalidates the proposal.
 */

import { withAiMemory } from './ai-memory.js'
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
  const seen = new Set()
  const lines = []
  for (const raw of String(text).split('\n')) {
    const trimmed = raw.trim()
    if (!trimmed) continue
    // Ignore code fences (```sh, ````sh, ~~~) and horizontal rules (---, ***, ___)
    if (/^(`{3,}|~{3,})/.test(trimmed)) continue
    if (/^[-*_]{3,}$/.test(trimmed)) continue
    const clean = trimmed
      .replace(/^[-*+#>\s]+/, '')
      .replace(/\*\*(.*?)\*\*/g, '$1')
      .trim()
    if (!clean) continue
    const key = clean.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    lines.push(clean)
  }
  if (!lines.length) return text
  const sentences = lines
    .join('. ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.replace(/\.+$/, '').trim())
    .filter(Boolean)
  const picked = []
  const pickedKeys = new Set()
  for (const item of sentences.length > 1 ? sentences : lines) {
    const key = item.toLowerCase()
    if (pickedKeys.has(key)) continue
    pickedKeys.add(key)
    picked.push(item)
    if (picked.length === 4) break
  }
  if (!picked.length) return text
  return picked.slice(0, 2).join(' · ').slice(0, 160)
}

export function applyNoteSummaryLine(body, summaryLine) {
  const clean = String(summaryLine ?? '')
    .replace(/^(\*\*Resumo:\*\*|Resumo:)\s*/i, '')
    .replace(/^\s*[-*+]\s*/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!clean) return body

  const eol = body.includes('\r\n') ? '\r\n' : '\n'
  const lines = String(body ?? '').split(/\r?\n/)

  // Skip optional YAML frontmatter
  let idx = 0
  if (lines[0]?.trim() === '---') {
    const end = lines.indexOf('---', 1)
    if (end !== -1) idx = end + 1
  }

  // First line after frontmatter is the title (# ...)
  if (idx >= lines.length) {
    return [clean].join(eol)
  }

  const subtitleIdx = idx + 1
  if (subtitleIdx >= lines.length) {
    lines.push(clean)
  } else {
    const existing = lines[subtitleIdx]
    // Replace empty subtitle line or existing plain subtitle line; otherwise insert before body block
    if (!existing.trim() || (!/^(#{1,6}\s|[-*+]\s|\d+[.)]\s|```|~~~|>|\|)/.test(existing.trim()) && !/^[-*_]{3,}$/.test(existing.trim()))) {
      lines[subtitleIdx] = clean
    } else {
      lines.splice(subtitleIdx, 0, clean)
    }
  }
  return lines.join(eol)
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
      const status = await getEmbeddedAiStatus()
      let content
      if (status?.supported === false) {
        const { runWasmQwen } = await import('./voice-local.js')
        const instruction = {
          proofread: 'Revise o português preservando a formatação Markdown.',
          summarize: 'Resuma em uma única frase curta em português, em uma só linha, sem tópicos nem formatação Markdown.',
          'to-table': 'Converta em uma tabela Markdown.',
        }[action]
        content = await runWasmQwen(text, instruction + ' Responda só com o resultado em português.')
      } else {
        content = await withAiMemory(() => invoke('local_ai_generate', { action, text, criterion }))
      }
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
