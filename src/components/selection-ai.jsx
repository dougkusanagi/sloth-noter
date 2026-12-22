import { useEffect, useState } from 'react'
import { Modal } from './dialogs.jsx'
import {
  applyAiProposal,
  createAiProposal,
  downloadEmbeddedAiModel,
  getEmbeddedAiStatus,
} from '../local-ai-session.js'
import { applyNoteSummaryLine, runSelectionAi } from '../selection-ai-session.js'

export const transforms = {
  proofread: 'Revisar',
  summarize: 'Resumir',
  'to-table': 'Converter em tabela',
  'reorder-list': 'Ordenar lista',
}

function formatMb(bytes) {
  if (!bytes || bytes <= 0) return '0 MB'
  return `${(bytes / 1_048_576).toFixed(1)} MB`
}

export function expandParagraphRange(body, pos) {
  const text = String(body ?? '')
  const at = Math.max(0, Math.min(pos, text.length))
  const lineStart = text.lastIndexOf('\n', at - 1) + 1
  const lineEndIdx = text.indexOf('\n', at)
  const lineEnd = lineEndIdx === -1 ? text.length : lineEndIdx
  if (!text.slice(lineStart, lineEnd).trim()) return { from: at, to: at }

  let start = lineStart
  while (start > 0) {
    const prevEnd = start - 1
    const prevStart = text.lastIndexOf('\n', prevEnd - 1) + 1
    if (!text.slice(prevStart, prevEnd).trim()) break
    start = prevStart
  }

  let end = lineEnd
  while (end < text.length) {
    const nextStart = end + 1
    const nextEndIdx = text.indexOf('\n', nextStart)
    const nextEnd = nextEndIdx === -1 ? text.length : nextEndIdx
    if (!text.slice(nextStart, nextEnd).trim()) break
    end = nextEnd
  }

  return { from: start, to: end }
}

export function useSelectionAi(active, mode, point, view, source, updateBody, onOpenSettings) {
  const [pending, setPending] = useState(null)
  useEffect(() => setPending(null), [active?.id, active?.body, mode])

  useEffect(() => {
    if (!pending?.downloading) return
    let activeListener = true
    let unlisten = null
    ;(async () => {
      try {
        const { listen } = await import('@tauri-apps/api/event')
        unlisten = await listen('local-ai-download-progress', (event) => {
          if (activeListener && event?.payload) {
            setPending((old) => (old ? { ...old, progress: event.payload } : old))
          }
        })
      } catch {
        // Not running in Tauri
      }
    })()
    return () => {
      activeListener = false
      unlisten?.()
    }
  }, [pending?.downloading])

  function run(action, { fallbackToParagraph = false } = {}) {
    if (!active) return
    let selection = point()
    if (action === 'summarize' && selection.from === selection.to) {
      selection = { from: 0, to: active.body.length }
    } else if (fallbackToParagraph && selection.from === selection.to) {
      selection = expandParagraphRange(active.body, selection.from)
    }
    const proposal = createAiProposal({ ...selection, noteId: active.id, baseBody: active.body })
    if (!proposal.originalText.trim()) return

    setPending({ proposal, action, downloading: false, progress: null, error: '', result: null })

    ;(async () => {
      if (action !== 'reorder-list') {
        const status = await getEmbeddedAiStatus()
        if (status?.supported && !status.modelReady) {
          setPending((old) =>
            old?.proposal === proposal ? { ...old, downloading: true, progress: null } : old,
          )
          try {
            await downloadEmbeddedAiModel()
          } catch {
            setPending((old) =>
              old?.proposal === proposal
                ? {
                    ...old,
                    downloading: false,
                    error:
                      'Não foi possível baixar a IA offline agora. Verifique sua conexão e tente novamente.',
                  }
                : old,
            )
            return
          }
          setPending((old) =>
            old?.proposal === proposal ? { ...old, downloading: false, progress: null } : old,
          )
        }
      }

      const rawResult = await runSelectionAi(action, proposal.originalText)
      const result =
        action === 'summarize' && rawResult?.text
          ? {
              ...rawResult,
              text: rawResult.text
                .replace(/^(\*\*Resumo:\*\*|Resumo:)\s*/i, '')
                .replace(/^\s*[-*+]\s*/gm, '')
                .replace(/\s+/g, ' ')
                .trim(),
            }
          : rawResult

      if (action === 'summarize' && result?.text) {
        const currentBody =
          mode === 'visual' ? view.current?.state.doc.toString() : source.current?.value
        if (currentBody === active.body) {
          const nextBody = applyNoteSummaryLine(currentBody, result.text)
          if (nextBody !== currentBody) {
            setPending(null)
            if (mode === 'visual') {
              view.current.dispatch({
                changes: { from: 0, to: currentBody.length, insert: nextBody },
                userEvent: 'input.paste',
              })
              view.current.focus()
            } else {
              updateBody(nextBody)
            }
            return
          }
        }
        setPending(null)
        return
      }

      setPending((old) => (old?.proposal === proposal ? { ...old, result } : old))
    })()
  }

  if (!pending) return { run }
  const { proposal, action, downloading, progress, error, result } = pending
  const close = () => setPending(null)
  const changed = result && result.text !== proposal.originalText
  const pct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.downloaded / progress.total) * 100))
      : null

  function accept() {
    const { from, to } = proposal
    const insert = result.text
    const currentBody =
      mode === 'visual' ? view.current?.state.doc.toString() : source.current?.value
    if (currentBody !== active.body) return close()

    if (action === 'summarize') {
      const nextBody = applyNoteSummaryLine(currentBody, insert)
      if (nextBody === currentBody) return close()
      close()
      if (mode === 'visual') {
        view.current.dispatch({
          changes: { from: 0, to: currentBody.length, insert: nextBody },
          userEvent: 'input.paste',
        })
        view.current.focus()
      } else {
        updateBody(nextBody)
      }
      return
    }

    const next = applyAiProposal(
      { ...proposal, suggestion: insert },
      { currentBody, currentNoteId: active.id },
    )
    if (!next.ok) return close()
    close()
    if (mode === 'visual') {
      view.current.dispatch({
        changes: { from, to, insert },
        selection: { anchor: from + insert.length },
        userEvent: 'input.paste',
      })
      view.current.focus()
    } else {
      source.current.focus()
      source.current.setSelectionRange(from, to)
      if (!document.execCommand('insertText', false, insert)) updateBody(next.body)
    }
  }

  return {
    run,
    dialog: (
      <Modal label={transforms[action]} onEscape={close} backdropClose={close}>
        <div className="ai-review">
          <strong>{transforms[action]}</strong>
          {downloading ? (
            <p>
              Preparando a IA offline pela primeira vez (~510 MB). O download acontece uma única vez
              e depois tudo funciona sem internet.
              {progress && (
                <>
                  <br />
                  Baixando: {formatMb(progress.downloaded)}
                  {progress.total > 0 ? ` de ${formatMb(progress.total)} (${pct}%)` : ''}
                </>
              )}
            </p>
          ) : error ? (
            <p>{error}</p>
          ) : !result ? (
            <p>Processando no dispositivo…</p>
          ) : !changed ? (
            <p>
              {action === 'proofread'
                ? 'Sem alterações sugeridas para este trecho.'
                : 'Sem alterações para este trecho.'}
            </p>
          ) : (
            <>
              {result.source === 'offline-fallback' && action !== 'reorder-list' && (
                <small>
                  Prévia básica (IA offline indisponível neste navegador).{' '}
                  {onOpenSettings && (
                    <button
                      type="button"
                      className="link-inline"
                      onClick={() => {
                        close()
                        onOpenSettings()
                      }}
                    >
                      Configurar
                    </button>
                  )}
                </small>
              )}
              <pre>{result.text}</pre>
            </>
          )}
          <div>
            <button type="button" className="button" onClick={close}>
              Descartar
            </button>
            {error && (
              <button
                type="button"
                className="button primary"
                onClick={() => run(action, { fallbackToParagraph: true })}
              >
                Tentar novamente
              </button>
            )}
            {changed && (
              <button type="button" className="button primary" onClick={accept}>
                Aceitar
              </button>
            )}
          </div>
        </div>
      </Modal>
    ),
  }
}
