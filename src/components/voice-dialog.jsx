import { useState, useRef, useEffect, useCallback } from 'react'
import { Mic, Square, Volume2, X } from 'lucide-react'
import { invoke } from '@tauri-apps/api/core'
import { currentLanguage } from '../i18n.js'
import { voicePlan, voiceNotes } from '../voice.js'
import { capture, readAloud } from '../voice-audio.js'
import './voice.css'

export const voiceTitle = () =>
  currentLanguage() === 'en' ? 'Voice assistant' : 'Assistente de voz'

export function VoiceDialog({ note, notes, selection, apply, close }) {
  const lang = currentLanguage() === 'en' ? 'en' : 'pt'
  const tr = (pt, en) => (lang === 'pt' ? pt : en)
  const dialog = useRef(null),
    session = useRef(null),
    reader = useRef(null)
  const [state, setState] = useState('checking'),
    [text, setText] = useState(''),
    [dictate, setDictate] = useState(false),
    [message, setMessage] = useState(''),
    [paused, setPaused] = useState(''),
    [line, setLine] = useState(''),
    [undo, setUndo] = useState(null),
    [scope, setScope] = useState(null),
    [range, setRange] = useState(selection)
  const [original, setOriginal] = useState(note.body)
  const changed = original !== note.body
  const available = voiceNotes(notes)
  const plan = voicePlan(text, { note, notes: available, selection: range, dictate, undo, scope })
  const target = plan?.id && available.find((n) => n.id === plan.id)
  const native = !!window.__TAURI_INTERNALS__
  const busy = ['loading', 'decoding', 'listening', 'asking'].includes(state)
  const request = useCallback(
    (audio = null, install = false) => invoke('voice_recognize', { audio, lang, install }),
    [lang],
  )
  const stopReading = useCallback(() => {
    reader.current?.stop()
    setPaused('')
    setLine('')
  }, [])
  const cancel = useCallback(() => {
    const s = session.current
    session.current = null
    clearTimeout(s?.timer)
    s?.controller.abort()
    if (s) setState('ready')
    stopReading()
  }, [stopReading])
  useEffect(() => {
    const el = dialog.current
    el.showModal()
    let live = true
    window.SlothVoice?.prepare()
    window.speechSynthesis?.getVoices()
    if (native)
      request()
        .then((v) => {
          if (live) setState(v)
        })
        .catch(() => {
          if (live) setState('missing')
        })
    else setState('browser')
    const hide = () => {
      if (document.hidden) cancel()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', hide)
      cancel()
      el.close()
    }
  }, [native, cancel, request])
  async function install() {
    setState('loading')
    setMessage('')
    try {
      await request(null, true)
      setState('ready')
    } catch {
      setState('missing')
      setMessage(
        tr(
          'Falha ao baixar. Confira a conexão e o espaço disponível.',
          'Download failed. Check your connection and free space.',
        ),
      )
    }
  }
  async function finish() {
    const s = session.current
    if (!s?.finish) return
    clearTimeout(s.timer)
    setState('decoding')
    try {
      const samples = s.finish()
      s.finish = null
      const result = samples.length ? await request(samples) : ''
      if (session.current !== s) return
      setText(result)
      if (!result)
        setMessage(tr('Não ouvi palavras. Tente novamente.', 'No speech detected. Try again.'))
    } catch {
      if (session.current === s) {
        setMessage(
          tr(
            'Falha ao transcrever. Tente baixar o modelo de novo.',
            'Could not transcribe. Download the model again.',
          ),
        )
        setState('missing')
        session.current = null
      }
    } finally {
      if (session.current === s) {
        session.current = null
        setState('ready')
      }
    }
  }
  async function listen() {
    stopReading()
    setMessage('')
    const s = { controller: new AbortController() }
    session.current = s
    setState('asking')
    try {
      if (native && !window.SlothVoice) await invoke('voice_prepare_mic')
      if (session.current !== s) return
      s.finish = await capture(s.controller.signal)
      if (session.current !== s) return
      setState('listening')
      s.timer = setTimeout(finish, 30000)
    } catch {
      if (session.current === s) {
        cancel()
        setMessage(
          tr(
            'Confira a permissão do microfone e tente novamente.',
            'Check microphone access and try again.',
          ),
        )
      }
    }
  }
  function speak(value) {
    stopReading()
    setMessage('')
    if (!value?.trim()) {
      setMessage(tr('Nenhum texto para ler.', 'Nothing to read.'))
      return
    }
    reader.current = readAloud(value, lang, setLine, (failed) => {
      setLine('')
      if (failed)
        setMessage(
          tr(
            'Instale uma voz offline em português do Brasil no sistema.',
            'Install an offline English voice on your device.',
          ),
        )
    })
  }
  function accept(action) {
    if (changed || busy || !action) return
    const n = available.find((item) => item.id === action.id)
    if (!n || n.body !== action.before || !apply(action)) {
      setMessage(
        tr('A nota mudou. Abra o assistente novamente.', 'The note changed. Reopen the assistant.'),
      )
      return
    }
    if (n.id === note.id) {
      setOriginal(action.after)
      const at = action.undo ? action.after.length : (action.cursor ?? action.after.length)
      setRange({ from: at, to: at })
      setScope(action.undo || dictate ? null : (action.scope ?? scope))
    }
    setUndo(action.undo ? null : action)
    setMessage(tr('Alteração aplicada em ', 'Changes applied to ') + n.name)
    setText('')
    stopReading()
    if (action.next) speak(action.next)
  }
  const sample = tr(
    'Crie uma lista de compras com café, leite e pão',
    'Create a list Shopping with coffee, milk and bread',
  )
  const examples = [
    sample,
    tr('Troque leite por leite sem lactose', 'Replace milk with oat milk'),
    tr('Me lembre de ligar amanhã às 9', 'Remind me to call tomorrow at 9'),
    tr('Leia a próxima tarefa', 'Read next task'),
    tr('Concluí, próxima', 'Done, next'),
    tr('Coloque as concluídas no fim', 'Move completed to the end'),
    tr('Transforme a seleção em tarefas', 'Turn selection into tasks'),
    tr('Marque o primeiro como comprado', 'Complete first'),
    tr('Mova a segunda para amanhã', 'Move second to tomorrow'),
    tr('Leia as tarefas de hoje', "Read today's tasks"),
  ]
  return (
    <dialog
      className="voice-dialog"
      ref={dialog}
      aria-labelledby="voice-title"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <header>
        <h2 id="voice-title">{voiceTitle()}</h2>
        <button aria-label={tr('Fechar', 'Close')} onClick={close}>
          <X size={19} />
        </button>
      </header>
      <p>{note.name}</p>
      <div className="voice-options">
        {[false, true].map((v) => (
          <button
            key={String(v)}
            disabled={busy}
            aria-pressed={dictate === v}
            onClick={() => {
              setDictate(v)
              setMessage('')
            }}
          >
            {v ? tr('Ditado', 'Dictation') : tr('Comandos', 'Commands')}
          </button>
        ))}
      </div>
      <p>
        {dictate
          ? tr(
              'Insira texto no cursor ou substitua a seleção.',
              'Insert at the cursor or replace the selection.',
            )
          : tr(
              'Fale ou digite um comando. Confira antes de aplicar.',
              'Speak or type a command. Review before applying.',
            )}
      </p>
      {state === 'browser' ? (
        <p>{tr('Para gravar, use o aplicativo instalado.', 'Use the installed app to record.')}</p>
      ) : state === 'missing' || state === 'loading' ? (
        <button disabled={busy} onClick={install}>
          {state === 'loading'
            ? tr('Baixando…', 'Downloading…')
            : tr('Baixar TinyASR · 34 MB', 'Download TinyASR · 34 MB')}
        </button>
      ) : (
        <button
          className="voice-primary"
          disabled={!['ready', 'listening'].includes(state)}
          onClick={state === 'listening' ? finish : listen}
        >
          {state === 'listening' ? <Square size={17} /> : <Mic size={17} />}
          {state === 'listening'
            ? tr('Parar e transcrever', 'Stop and transcribe')
            : state === 'decoding'
              ? tr('Transcrevendo…', 'Transcribing…')
              : state === 'asking'
                ? tr('Abrindo microfone…', 'Opening microphone…')
                : tr('Gravar até 30 s', 'Record up to 30 s')}
        </button>
      )}
      {native && (
        <p>
          {tr(
            'O áudio fica neste aparelho e é descartado após a transcrição.',
            'Audio stays on this device and is discarded after transcription.',
          )}
        </p>
      )}
      {state === 'listening' && (
        <button onClick={cancel}>{tr('Cancelar gravação', 'Cancel recording')}</button>
      )}
      <textarea
        aria-label={tr('Texto reconhecido', 'Recognized text')}
        rows={3}
        disabled={busy}
        value={text}
        placeholder={dictate ? tr('Seu texto', 'Your text') : sample}
        onChange={(e) => {
          setText(e.target.value)
          setMessage('')
        }}
      />
      {changed ? (
        <p role="alert">
          {tr('A nota mudou. Reabra o assistente.', 'The note changed. Reopen the assistant.')}
        </p>
      ) : target && plan.after !== plan.before ? (
        <>
          <strong>{target.name}</strong>
          <pre
            ref={(el) => {
              if (el && el.textContent.startsWith(plan.before.trimEnd()))
                el.scrollTop = el.scrollHeight
            }}
          >
            {plan.after}
          </pre>
          <button className="voice-primary" disabled={busy} onClick={() => accept(plan)}>
            {tr('Aplicar', 'Apply')}
          </button>
        </>
      ) : plan && 'read' in plan ? (
        <button disabled={busy} onClick={() => speak(plan.read)}>
          {tr('Ouvir resultado', 'Hear result')}
        </button>
      ) : text.trim() ? (
        <p>
          {plan?.ambiguous
            ? tr(
                'Use um nome que identifique uma única nota ou tarefa.',
                'Use a unique note or task name.',
              )
            : tr(
                'Não encontrei uma ação. Confira os exemplos.',
                'No matching action. Check the examples.',
              )}
        </p>
      ) : null}
      <div role="status">
        {message}
        {line && <mark>{line}</mark>}
        {line && (
          <button
            onClick={() => {
              setPaused(reader.current.pause())
              setLine('')
            }}
          >
            {tr('Pausar', 'Pause')}
          </button>
        )}
        {paused && <button onClick={() => speak(paused)}>{tr('Retomar', 'Resume')}</button>}
      </div>
      <div className="voice-options">
        <button
          disabled={busy}
          onClick={() =>
            line
              ? stopReading()
              : speak(range.to > range.from ? note.body.slice(range.from, range.to) : note.body)
          }
        >
          <Volume2 size={17} />
          {line
            ? tr('Parar leitura', 'Stop reading')
            : range.to > range.from
              ? tr('Ler seleção', 'Read selection')
              : tr('Ler nota', 'Read note')}
        </button>
        {undo && (
          <button
            disabled={busy || changed}
            onClick={() => accept({ ...undo, before: undo.after, after: undo.before, undo: true })}
          >
            {tr('Desfazer', 'Undo')}
          </button>
        )}
      </div>
      {!dictate && (
        <details>
          <summary>{tr('Exemplos de comandos', 'Command examples')}</summary>
          {examples.map((e) => (
            <button key={e} disabled={busy} onClick={() => setText(e)}>
              {e}
            </button>
          ))}
        </details>
      )}
    </dialog>
  )
}
