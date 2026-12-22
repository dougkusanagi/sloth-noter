import { useEffect, useRef, useState } from 'react'
import { Check, CheckCircle2, Circle, Cpu, Download, Sparkles } from 'lucide-react'
import { aiEnabled } from '../ai-availability.js'
import { importLocalModels, voiceFiles } from '../voice-local.js'
import { downloadEmbeddedAiModel, getEmbeddedAiStatus } from '../local-ai-session.js'

function formatMb(bytes) {
  if (!bytes || bytes <= 0) return '0 MB'
  return `${(bytes / 1_048_576).toFixed(1)} MB`
}

/** Settings card for local AI and offline dictation in Configurações → Dados. */
export function LocalAiPanel() {
  const picker = useRef(null)
  const [files, setFiles] = useState([])
  const [status, setStatus] = useState(null)
  const [loaded, setLoaded] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [progress, setProgress] = useState(null)
  const [error, setError] = useState('')

  async function refreshVoiceFiles() {
    try {
      setFiles(await voiceFiles())
    } catch {
      setFiles([])
    }
  }

  useEffect(() => {
    let active = true
    let unlisten = null
    void Promise.all([getEmbeddedAiStatus(), voiceFiles().catch(() => [])]).then(([res, vf]) => {
      if (!active) return
      setStatus(res)
      setFiles(vf)
      setLoaded(true)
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

  if (!loaded) return null

  const desktopSupported = aiEnabled && Boolean(status?.supported)
  const aiReady = aiEnabled && (desktopSupported ? Boolean(status?.modelReady) : Boolean(files[3]))
  const voiceReady = files.length >= 3 && files.slice(0, 3).every(Boolean)
  const anyReady = aiReady || voiceReady

  async function handleDownload() {
    setError('')
    setDownloading(true)
    setProgress(null)
    try {
      const next = await downloadEmbeddedAiModel()
      setStatus(next)
    } catch {
      setError('Não foi possível ativar agora. Verifique sua conexão e tente novamente.')
    } finally {
      setDownloading(false)
    }
  }

  const pct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.downloaded / progress.total) * 100))
      : null

  const manualItems = [
    ['Codificador de fala', 'encoder-model.int8.onnx', files[0]],
    ['Decodificador de fala', 'decoder_joint-model.int8.onnx', files[1]],
    ['Vocabulário', 'vocab.txt', files[2]],
    ...(aiEnabled && !desktopSupported
      ? [['Modelo de texto (opcional)', 'arquivo .gguf', files[3]]]
      : []),
  ]

  return (
    <div className="setting">
      <div className="setting-text">
        <span className="setting-label">
          {aiEnabled ? 'IA local e ditado offline' : 'Ditado offline'}
        </span>
        <p>
          {!aiEnabled
            ? voiceReady
              ? 'Pronto para uso offline neste dispositivo.'
              : 'O primeiro ditado baixa o modelo de voz (cerca de 640 MB). Depois, a transcrição funciona sem internet.'
            : aiReady && voiceReady
              ? 'Pronto para uso 100% offline neste dispositivo.'
              : desktopSupported
                ? status.modelReady
                  ? `IA local pronta (${formatMb(status.modelSizeBytes)}). Tudo roda neste dispositivo.`
                  : 'Roda 100% offline neste dispositivo (~510 MB). Ative sob demanda para revisar e resumir notas.'
                : anyReady
                  ? 'Recursos offline parcialmente ativados neste dispositivo.'
                  : 'Funciona 100% offline neste dispositivo. Ative na configuração avançada abaixo.'}
        </p>
        {downloading && progress && (
          <p>
            Baixando: {formatMb(progress.downloaded)}
            {progress.total > 0 ? ` de ${formatMb(progress.total)} (${pct}%)` : ''}
          </p>
        )}
        {error && <p>{error}</p>}

        <details className="local-ai-advanced">
          <summary>Configuração avançada</summary>
          <div className="local-ai-advanced-body">
            <ul className="local-ai-advanced-list">
              {manualItems.map(([label, fileName, ok]) => (
                <li key={fileName} data-ok={ok ? '' : undefined}>
                  {ok ? (
                    <Check size={14} aria-hidden="true" />
                  ) : (
                    <Circle size={14} aria-hidden="true" />
                  )}
                  <span>
                    {label} ({fileName})
                  </span>
                </li>
              ))}
            </ul>
            <input
              type="file"
              hidden
              multiple
              accept={aiEnabled ? '.onnx,.txt,.gguf' : '.onnx,.txt'}
              ref={picker}
              onChange={async (event) => {
                const selected = [...(event.target.files || [])]
                if (!selected.length) return
                setError('')
                setDownloading(true)
                try {
                  await importLocalModels(selected, aiEnabled && !desktopSupported)
                  await refreshVoiceFiles()
                } catch {
                  setError(
                    'Algum arquivo não foi reconhecido. Confira os arquivos e tente novamente.',
                  )
                } finally {
                  event.target.value = ''
                  setDownloading(false)
                }
              }}
            />
            <div className="local-ai-advanced-actions">
              <button
                type="button"
                className="button"
                disabled={downloading}
                onClick={() => picker.current?.click()}
              >
                {aiEnabled ? 'Importar arquivos de ditado / IA' : 'Importar arquivos de ditado'}
              </button>
              {desktopSupported && (
                <button
                  className="button"
                  disabled={downloading}
                  type="button"
                  onClick={async () => {
                    setError('')
                    try {
                      const { invoke } = await import('@tauri-apps/api/core')
                      setStatus(await invoke('local_ai_import_model'))
                    } catch {
                      setError('Não foi possível abrir o arquivo. Confira as permissões.')
                    }
                  }}
                >
                  Importar GGUF local
                </button>
              )}
            </div>
          </div>
        </details>
      </div>
      <div className="setting-control">
        {aiReady ? (
          <span className="sync-status-pill" data-kind="ok">
            <CheckCircle2 size={14} aria-hidden="true" />
            <span>Pronto</span>
          </span>
        ) : desktopSupported ? (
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
            <span>{downloading ? 'Ativando…' : 'Ativar'}</span>
          </button>
        ) : (
          <span className="sync-status-pill">
            <Cpu size={14} aria-hidden="true" />
            <span>{voiceReady ? 'Ditado pronto' : 'Inativo'}</span>
          </span>
        )}
      </div>
    </div>
  )
}
