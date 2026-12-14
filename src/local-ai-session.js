/**
 * Safe selection-proposal lifecycle and local desktop AI transforms
 * (C3, `docs/plans/ia-local-desktop.md`).
 * Guarantees that any edit or note switch while generation is running invalidates the proposal.
 */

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

function fallbackReorderList(text, criterion = 'priority') {
  const lines = String(text).split('\n').filter((line) => line.trim())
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
  const sorted = [...lines].sort((a, b) => {
    if (criterion === 'length') return a.length - b.length
    if (criterion === 'priority') {
      const diff = score(a) - score(b)
      if (diff !== 0) return diff
    }
    return a.localeCompare(b, 'pt-BR', { sensitivity: 'base', numeric: true })
  })
  return sorted.join('\n')
}

/**
 * Runs a local AI transform against a configured local OpenAI-compatible runtime
 * (e.g. llama.cpp / Ollama running LFM3-omni or similar lightweight model),
 * falling back to fast deterministic offline transforms when no runtime is active.
 */
export async function runLocalAiTransform(action, text, { criterion = 'priority' } = {}) {
  const endpoint =
    typeof localStorage !== 'undefined' ? localStorage.getItem(LOCAL_AI_ENDPOINT_KEY) : null
  const model =
    (typeof localStorage !== 'undefined' ? localStorage.getItem(LOCAL_AI_MODEL_KEY) : null) ||
    'lfm3-omni'

  if (endpoint) {
    const prompts = {
      summarize: 'Resuma o texto abaixo em português em 2 a 4 tópicos curtos em Markdown:',
      'to-table': 'Converta o texto ou lista abaixo em uma tabela Markdown limpa:',
      'reorder-list': `Reordene a lista abaixo em Markdown pelo critério "${criterion}", mantendo o formato original:`,
    }
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          messages: [
            { role: 'system', content: 'Responda apenas com o Markdown resultante, sem explicações.' },
            { role: 'user', content: `${prompts[action] ?? prompts.summarize}\n\n${text}` },
          ],
        }),
      })
      if (response.ok) {
        const json = await response.json()
        const content = json?.choices?.[0]?.message?.content?.trim()
        if (content) return { text: content, source: 'local-model' }
      }
    } catch {
      // Fallback to instant offline transform below
    }
  }

  if (action === 'to-table') return { text: fallbackToTable(text), source: 'offline-fallback' }
  if (action === 'reorder-list')
    return { text: fallbackReorderList(text, criterion), source: 'offline-fallback' }
  return { text: fallbackSummarize(text), source: 'offline-fallback' }
}
