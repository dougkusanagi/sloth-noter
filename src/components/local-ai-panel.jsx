import { useEffect, useState } from 'react'
import { CheckCircle2, Cpu, Download, Sparkles } from 'lucide-react'
import { downloadEmbeddedAiModel, getEmbeddedAiStatus } from '../local-ai-session.js'

function formatMb(bytes) {
  if (!bytes || bytes <= 0) return '0 MB'
  return `${(bytes / 1_048_576).toFixed(1)} MB`
}

/** Settings card for the embedded Rust llama.cpp local AI model (Qwen3.5-0.8B GGUF). */
export function LocalAiPanel() {
  const [status, setStatus] = useState(null)
  const [downloading, setDownloading] = useState(false)
  const [progress, setProgress] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    let unlisten = null
    void getEmbeddedAiStatus().then((res) => {
      if (active) setStatus(res)
    })
    ;(async () => {
      try {
        const { listen } = await import('@tauri-apps/api/event')
        unlisten = await listen('local-ai-download-progress', (event) => {
          if (active && event?.payload) setProgress(event.payload)
        })
      } catch {
        // Not running in Tauri
      }
    })()
    return () => {
      active = false
      unlisten?.()
    }
  }, [])

  if (!status) return null

  async function handleDownload() {
    setError('')
    setDownloading(true)
    setProgress(null)
    try {
      const next = await downloadEmbeddedAiModel()
      setStatus(next)
    } catch {
      setError('Não foi possível baixar o modelo local. Verifique sua conexão e tente novamente.')
    } finally {
      setDownloading(false)
    }
  }

  const pct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.downloaded / progress.total) * 100))
      : null

  return (
    <div className="setting">
      <div className="setting-text">
        <span className="setting-label">
          IA local embutida ({status.modelId})
        </span>
        <p>
          {!status.supported
            ? 'Este build não inclui o runtime llama.cpp embutido (compile com --features local-ai).'
            : status.modelReady
              ? `Modelo pronto para uso offline (${formatMb(status.modelSizeBytes)}).`
              : 'Roda 100% offline dentro do aplicativo (~510 MB). Baixe o modelo sob demanda para ativar.'}
        </p>
        {downloading && progress && (
          <p>
            Baixando: {formatMb(progress.downloaded)}
            {progress.total > 0 ? ` de ${formatMb(progress.total)} (${pct}%)` : ''}
          </p>
        )}
        {error && <p>{error}</p>}
      </div>
      <div className="setting-control">
        {status.supported && status.modelReady ? (
          <span className="sync-status-pill" data-kind="ok">
            <CheckCircle2 size={14} aria-hidden="true" />
            <span>Pronto</span>
          </span>
        ) : status.supported ? (
          <button
            type="button"
            className="button primary"
            disabled={downloading}
            onClick={() => void handleDownload()}
          >
            <span className="ai-icon-wrap" aria-hidden="true">
              <Download size={14} />
              <Sparkles size={9} className="ai-icon-sparkle" />
            </span>
            <span>{downloading ? 'Baixando…' : 'Baixar modelo'}</span>
          </button>
        ) : (
          <span className="sync-status-pill">
            <Cpu size={14} aria-hidden="true" />
            <span>Inativo</span>
          </span>
        )}
      </div>
    </div>
  )
}
