import { useCallback, useEffect, useRef, useState } from 'react'
import { Mic, Sparkles, Square, X } from 'lucide-react'
import {
  voiceFiles,
  downloadVoiceModels,
  startPcmRecorder,
  createDictation,
  formatVoice,
} from '../voice-local.js'
import { RECORD_SECONDS } from '../voice-segments.js'
import { aiEnabled } from '../ai-availability.js'
import { transforms } from './selection-ai.jsx'

function clampCoords(x, y, width = 220, height = 220) {
  if (typeof window === 'undefined') return { x, y }
  const pad = 12
  const maxX = Math.max(pad, window.innerWidth - width - pad)
  const maxY = Math.max(pad, window.innerHeight - height - pad)
  return {
    x: Math.max(pad, Math.min(x, maxX)),
    y: Math.max(pad, Math.min(y, maxY)),
  }
}

function caretCoords(view) {
  if (!view) return null
  const rect = view.coordsAtPos(view.state.selection.main.head)
  if (!rect) return null
  const box = view.dom.getBoundingClientRect()
  if (rect.top < box.top - 4 || rect.bottom > box.bottom + 4) return null
  return {
    x: rect.left,
    y: rect.top,
    bottom: rect.bottom,
  }
}

export function VoiceInput({ editor, onSave, notes = [], onAiAction }) {
  const [caret, setCaret] = useState(null)
  const [menu, setMenu] = useState(null)
  const [voice, setVoice] = useState(null) // { phase: 'recording' | 'loading' | 'notice' | 'result', x, y, point, text, raw, error, needsSetup }
  const [seconds, setSeconds] = useState(0)
  const recorder = useRef(null)
  const timerRef = useRef(null)
  const session = useRef(null)
  const menuRef = useRef(null)

  const stopTracks = useCallback(() => {
    clearTimeout(timerRef.current)
    recorder.current?.cancel?.()
    recorder.current = null
  }, [])

  const closeVoice = useCallback(() => {
    session.current?.abort()
    stopTracks()
    setVoice(null)
  }, [stopTracks])

  useEffect(() => {
    return () => {
      session.current?.abort()
      stopTracks()
    }
  }, [stopTracks])

  useEffect(() => {
    if (voice?.phase !== 'recording') {
      setSeconds(0)
      return
    }
    const tick = setInterval(() => setSeconds((n) => n + 1), 1000)
    return () => clearInterval(tick)
  }, [voice?.phase])

  const insertAtPoint = useCallback(
    (point, text) => {
      if (!point || point.view !== editor.current || point.view.state.doc !== point.doc) {
        return false
      }
      point.view.dispatch({
        changes: { from: point.at, insert: text },
        selection: { anchor: point.at + text.length },
        userEvent: 'input.paste',
        scrollIntoView: true,
      })
      point.view.focus()
      return true
    },
    [editor],
  )

  const startDictation = useCallback(
    async (anchor) => {
      const view = editor.current
      if (!view || view.state.readOnly) return
      const coords = anchor || caretCoords(view) || { x: 24, y: 120, bottom: 140 }
      const point = { view, at: view.state.selection.main.head, doc: view.state.doc }
      setMenu(null)
      setCaret(null)
      if (session.current && !session.current.signal.aborted) return
      const controller = new AbortController()
      session.current = controller
      const { signal } = controller
      const done = () => {
        if (session.current === controller) session.current = null
      }

      let files = []
      try {
        files = await voiceFiles()
        if (signal.aborted) return
      } catch {
        done()
        if (signal.aborted) return
        setVoice({
          phase: 'notice',
          x: coords.x,
          y: coords.bottom ?? coords.y,
          point,
          error: 'Armazenamento local indisponível.',
          needsSetup: false,
        })
        return
      }

      const ready = files.length >= 3 && files.slice(0, 3).every(Boolean)
      if (!ready) {
        setVoice({
          phase: 'downloading',
          x: coords.x,
          y: coords.bottom ?? coords.y,
          point,
          progress: null,
          error: '',
        })
        try {
          await downloadVoiceModels((progress) => {
            if (!signal.aborted) {
              setVoice((prev) => (prev ? { ...prev, progress } : null))
            }
          }, signal)
          if (signal.aborted) return
          files = await voiceFiles()
          if (signal.aborted) return
        } catch {
          done()
          if (!signal.aborted) {
            setVoice({
              phase: 'notice',
              x: coords.x,
              y: coords.bottom ?? coords.y,
              point,
              error: 'Não foi possível baixar o ditado offline. Verifique sua conexão.',
              canRetry: true,
            })
          }
          return
        }
      }

      try {
        const dictation = createDictation(files, signal, (stage) => {
          if (!signal.aborted)
            setVoice((prev) => (prev?.phase === 'loading' ? { ...prev, stage } : prev))
        })
        const rec = await startPcmRecorder(dictation.enqueue)
        if (signal.aborted) {
          rec.cancel()
          return
        }
        const finishRecording = async () => {
          clearTimeout(timerRef.current)
          if (recorder.current !== rec) return
          recorder.current = null
          setVoice((prev) => (prev ? { ...prev, phase: 'loading', stage: 'Transcrevendo…' } : null))
          try {
            await rec.stop()
            const transcript = await dictation.finish()
            let finalText = transcript
            if (aiEnabled && onSave && files[3] && !signal.aborted) {
              try {
                finalText = await formatVoice(transcript)
              } catch {
                // Keep raw transcript silently without technical jargon
              }
            }
            if (signal.aborted) return
            if (onSave) {
              setVoice((prev) =>
                prev
                  ? { ...prev, phase: 'result', text: finalText, raw: transcript, error: '' }
                  : null,
              )
            } else {
              const ok = insertAtPoint(point, finalText)
              if (ok) {
                setVoice(null)
              } else {
                setVoice((prev) =>
                  prev
                    ? {
                        ...prev,
                        phase: 'notice',
                        error: 'A nota mudou durante o ditado. Tente novamente.',
                        canRetry: true,
                      }
                    : null,
                )
              }
            }
          } catch (err) {
            if (signal.aborted) return
            console.error('Sloth Note voice transcription error:', err)
            if (!signal.aborted) {
              setVoice((prev) =>
                prev
                  ? {
                      ...prev,
                      phase: 'notice',
                      error:
                        err?.message === 'empty_audio'
                          ? 'Nenhum áudio captado. Fale mais perto do microfone.'
                          : 'Não foi possível transcrever o áudio. Tente novamente.',
                      canRetry: true,
                    }
                  : null,
              )
            }
          } finally {
            done()
          }
        }
        rec.finish = finishRecording
        recorder.current = rec
        timerRef.current = setTimeout(() => {
          void finishRecording()
        }, RECORD_SECONDS * 1000)
        setVoice({
          phase: 'recording',
          x: coords.x,
          y: coords.bottom ?? coords.y,
          point,
          error: '',
        })
      } catch (err) {
        done()
        if (signal.aborted) return
        const message =
          err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError'
            ? 'Nenhum microfone encontrado neste dispositivo.'
            : err?.name === 'UnavailableError'
              ? 'Microfone indisponível neste ambiente.'
              : 'Não foi possível acessar o microfone. Confira a permissão.'
        setVoice({
          phase: 'notice',
          x: coords.x,
          y: coords.bottom ?? coords.y,
          point,
          error: message,
          canRetry: true,
        })
      }
    },
    [editor, insertAtPoint, onSave],
  )

  useEffect(() => {
    let idle
    const usable = (view) => view?.hasFocus && !view.state.readOnly

    function openMenu(view = editor.current) {
      if (!view || view.state.readOnly) return
      const coords = caretCoords(view)
      if (!coords) return
      setCaret(null)
      setMenu(coords)
    }

    function place() {
      clearTimeout(idle)
      setCaret(null)
      idle = setTimeout(() => {
        const view = editor.current
        if (!usable(view)) return
        const coords = caretCoords(view)
        if (!coords) return
        setCaret(coords)
      }, 280)
    }

    function atCursor(e) {
      if (
        e.target.closest?.('.caret-hotspot') ||
        e.target.closest?.('.caret-menu') ||
        e.target.closest?.('.voice-pill')
      ) {
        return
      }
      if (e.button !== 0 || !e.isPrimary || e.shiftKey || e.ctrlKey || e.metaKey) return
      const view = editor.current
      if (!usable(view) || !view.contentDOM.contains(e.target)) return
      const rect = view.coordsAtPos(view.state.selection.main.head)
      if (
        rect &&
        Math.abs(rect.left - e.clientX) <= 8 &&
        e.clientY >= rect.top - 2 &&
        e.clientY <= rect.bottom + 2
      ) {
        e.preventDefault()
        openMenu(view)
      }
    }

    function shortcut(e) {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'KeyD' && usable(editor.current)) {
        e.preventDefault()
        void startDictation()
      }
    }

    const fromCommand = () => {
      void startDictation()
    }

    document.addEventListener('pointerdown', atCursor, true)
    document.addEventListener('selectionchange', place)
    document.addEventListener('keydown', shortcut, true)
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    window.addEventListener('sloth:dictate', fromCommand)
    return () => {
      clearTimeout(idle)
      document.removeEventListener('pointerdown', atCursor, true)
      document.removeEventListener('selectionchange', place)
      document.removeEventListener('keydown', shortcut, true)
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
      window.removeEventListener('sloth:dictate', fromCommand)
    }
  }, [editor, startDictation])

  useEffect(() => {
    if (!menu) return
    function onDown(e) {
      if (menuRef.current?.contains(e.target) || e.target.closest?.('.caret-hotspot')) return
      setMenu(null)
    }
    function onKey(e) {
      if (e.key === 'Escape') setMenu(null)
    }
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [menu])

  const destinations = notes.map((n) => ({ id: n.id, title: n.name.replace(/\.md$/i, '') }))
  const daily = destinations.find((n) => n.title?.toLowerCase() === 'tarefas diárias')

  if (voice) {
    const pos = clampCoords(voice.x, voice.y + 6, 300, voice.phase === 'result' ? 180 : 64)
    return (
      <div
        className={`voice-pill${voice.phase === 'result' ? ' is-result' : ''}`}
        role="status"
        aria-live="polite"
        style={{ '--caret-x': `${pos.x}px`, '--caret-y': `${pos.y}px` }}
      >
        {voice.phase === 'recording' && (
          <>
            <button
              type="button"
              className="voice-pill-stop"
              onClick={() => void recorder.current?.finish?.()}
            >
              <span className="voice-dot" aria-hidden="true" />
              <span>0:{String(seconds).padStart(2, '0')} · Parar</span>
              <Square size={12} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="voice-pill-close"
              aria-label="Cancelar ditado"
              onClick={closeVoice}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </>
        )}

        {voice.phase === 'downloading' && (
          <>
            <span className="voice-spinner" aria-hidden="true" />
            <span className="voice-pill-text">
              Preparando ditado offline pela primeira vez…
              {voice.progress?.total > 0
                ? ` (${Math.min(100, Math.round((voice.progress.downloaded / voice.progress.total) * 100))}%)`
                : ''}
            </span>
            <button
              type="button"
              className="voice-pill-close"
              aria-label="Cancelar download"
              onClick={closeVoice}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </>
        )}

        {voice.phase === 'loading' && (
          <>
            <span className="voice-spinner" aria-hidden="true" />
            <span className="voice-pill-text">{voice.stage || 'Transcrevendo…'}</span>
            <button
              type="button"
              className="voice-pill-close"
              aria-label="Cancelar transcrição"
              onClick={closeVoice}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </>
        )}

        {voice.phase === 'notice' && (
          <>
            <span className="voice-pill-text">{voice.error}</span>
            {voice.canRetry && (
              <button
                type="button"
                className="voice-pill-action"
                onClick={() => void startDictation({ x: voice.x, y: voice.y, bottom: voice.y })}
              >
                Tentar novamente
              </button>
            )}
            <button
              type="button"
              className="voice-pill-close"
              aria-label="Fechar aviso"
              onClick={closeVoice}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </>
        )}

        {voice.phase === 'result' && (
          <div className="voice-result-box">
            <div className="voice-result-head">
              <p className="voice-result-text">{voice.text}</p>
              <button
                type="button"
                className="voice-pill-close"
                aria-label="Descartar ditado"
                onClick={closeVoice}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
            <div className="voice-chips">
              <button
                type="button"
                className="voice-chip is-primary"
                onClick={() => {
                  if (insertAtPoint(voice.point, voice.text)) closeVoice()
                }}
              >
                Inserir aqui
              </button>
              {onSave && (
                <>
                  <button
                    type="button"
                    className="voice-chip"
                    onClick={() => {
                      onSave(voice.text)
                      closeVoice()
                    }}
                  >
                    Nova nota
                  </button>
                  <button
                    type="button"
                    className="voice-chip"
                    onClick={() => {
                      onSave(voice.text, daily?.id, 'Tarefas diárias')
                      closeVoice()
                    }}
                  >
                    Tarefas diárias
                  </button>
                  {destinations
                    .filter(
                      (n) =>
                        n !== daily &&
                        n.title
                          ?.toLowerCase()
                          .split(/\s+/)
                          .some((w) => w.length > 3 && voice.text.toLowerCase().includes(w)),
                    )
                    .slice(0, 2)
                    .map((n) => (
                      <button
                        type="button"
                        className="voice-chip"
                        key={n.id}
                        onClick={() => {
                          onSave(voice.text, n.id)
                          closeVoice()
                        }}
                      >
                        {n.title}
                      </button>
                    ))}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    )
  }

  if (menu) {
    const pos = clampCoords(menu.x, (menu.bottom ?? menu.y) + 6, 224, 240)
    return (
      <div
        ref={menuRef}
        className="caret-menu"
        role="menu"
        aria-label="Ações no cursor"
        style={{ '--caret-x': `${pos.x}px`, '--caret-y': `${pos.y}px` }}
        onPointerDown={(e) => e.preventDefault()}
      >
        <button
          type="button"
          className="caret-menu-item"
          role="menuitem"
          onClick={() => void startDictation(menu)}
        >
          <Mic size={15} aria-hidden="true" />
          <span>Ditar</span>
        </button>
        {onAiAction && (
          <>
            <div className="caret-menu-sep" role="separator" />
            {Object.entries(transforms).map(([id, label]) => (
              <button
                type="button"
                className="caret-menu-item"
                role="menuitem"
                key={id}
                onClick={() => {
                  setMenu(null)
                  onAiAction(id)
                }}
              >
                <Sparkles size={14} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </>
        )}
      </div>
    )
  }

  if (!caret) return null
  const height = Math.max(18, (caret.bottom ?? caret.y + 20) - caret.y)
  return (
    <button
      type="button"
      className="caret-hotspot"
      style={{
        '--caret-x': `${caret.x}px`,
        '--caret-y': `${caret.y}px`,
        '--caret-h': `${height}px`,
      }}
      aria-label={onAiAction ? 'Ações no cursor (ditar ou IA local)' : 'Ações no cursor (ditar)'}
      title={onAiAction ? 'Clique para ditar ou usar IA local' : 'Clique para ditar'}
      onPointerDown={(e) => e.preventDefault()}
      onClick={() => {
        setMenu(caret)
        setCaret(null)
      }}
    >
      <span className="caret-bar" aria-hidden="true" />
      <span className="caret-sparkle-icon" aria-hidden="true">
        <Sparkles size={12} />
      </span>
    </button>
  )
}
