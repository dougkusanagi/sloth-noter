import { useEffect, useRef, useState } from 'react'
import {
  getEmbeddedAiStatus,
  runLocalAiTransform,
  tableRows,
  LOCAL_AI_ENDPOINT_KEY,
} from '../local-ai-session.js'
import { Loader2 } from 'lucide-react'
import { t } from '../i18n.js'
import { Segmented } from './controls.jsx'

export function AiPreview({ request, onApply, onClose }) {
  const dialog = useRef(null)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [offline, setOffline] = useState(!localStorage.getItem(LOCAL_AI_ENDPOINT_KEY))
  const [criterion, setCriterion] = useState('priority')
  const [length, setLength] = useState(140)
  const { action, source } = request
  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])
  useEffect(() => {
    if (action === 'reorder-list' || localStorage.getItem(LOCAL_AI_ENDPOINT_KEY)) return
    let active = true
    void getEmbeddedAiStatus().then((status) => {
      if (active && status?.modelReady) setOffline(false)
    })
    return () => {
      active = false
    }
  }, [action])
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort('timeout'), 60000)
    setError(false)
    setResult(null)
    runLocalAiTransform(action, source, { signal: controller.signal, offline, criterion, length })
      .then((value) => {
        if (!controller.signal.aborted) setResult(value)
      })
      .catch(() => {
        if (!controller.signal.aborted || controller.signal.reason === 'timeout') setError(true)
      })
      .finally(() => clearTimeout(timer))
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [action, source, offline, criterion, length, attempt])
  const title = t(
    action === 'to-table'
      ? 'ai.toTable'
      : action === 'reorder-list'
        ? 'ai.list'
        : 'ai.generateSummary',
  )
  return (
    <dialog
      ref={dialog}
      className="ai-preview"
      aria-label={title}
      onCancel={onClose}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <h2>{title}</h2>
      <p className="settings-note" role="status">
        {!error && !offline && !result && <Loader2 size={15} aria-hidden="true" className="spin" />}
        {t(
          offline
            ? action === 'summarize-line'
              ? 'ai.rules'
              : 'ai.noModel'
            : error
              ? 'ai.failed'
              : result
                ? result.source === 'offline-fallback'
                  ? 'ai.noModel'
                  : 'ai.model'
                : 'ai.running',
        )}
      </p>
      {action === 'reorder-list' && (
        <Segmented
          name="order"
          label={title}
          value={criterion}
          onChange={setCriterion}
          options={[
            'priority',
            'alphabetical',
            'length',
            'deadline',
            'status',
            ...(!offline ? ['complexity'] : []),
          ].map((id) => ({
            id,
            text: t('ai.' + id),
          }))}
        />
      )}
      {action === 'summarize-line' && (
        <Segmented
          name="size"
          label={title}
          value={length}
          onChange={setLength}
          options={[80, 140, 280].map((id, i) => ({
            id,
            text: t(['ai.short', 'ai.medium', 'ai.long'][i]),
          }))}
        />
      )}
      {error && offline && <p role="alert">{t('ai.invalid')}</p>}
      {result && (
        <div className="ai-output">
          {action === 'to-table' ? (
            <table>
              <tbody>
                {tableRows(result.text).map((row, i) => (
                  <tr key={i}>
                    {row.map((cell, j) => (i ? <td key={j}>{cell}</td> : <th key={j}>{cell}</th>))}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <pre>{result.text}</pre>
          )}
        </div>
      )}
      {result && result.text === request.originalText && <p>{t('ai.same')}</p>}
      <footer>
        <button className="button" onClick={onClose}>
          {t(result ? 'ai.discard' : 'ai.cancel')}
        </button>
        {error && !offline && (
          <button
            className="button"
            onClick={() => {
              if (criterion === 'complexity') setCriterion('priority')
              setOffline(true)
            }}
          >
            {t('ai.useRules')}
          </button>
        )}
        {!offline && (error || result) && (
          <button className="button" onClick={() => setAttempt((a) => a + 1)}>
            {t('ai.retry')}
          </button>
        )}
        {result && (
          <button
            className="button primary"
            disabled={result.text === request.originalText}
            onClick={() => onApply(result.text)}
          >
            {t('ai.accept')}
          </button>
        )}
      </footer>
    </dialog>
  )
}
