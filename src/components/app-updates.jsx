import { useCallback, useEffect, useRef, useState } from 'react'
import { Download, Loader2, RotateCw } from 'lucide-react'
import { check as checkUpdate } from '@tauri-apps/plugin-updater'
import { toast } from 'sonner'
import { downloadUpdate, scheduleUpdateChecks, updateFeedbackWindow } from '../app-updates.js'
import { triggerUpdateWaveFromElement, triggerUpdateWaveFromEvent } from '../update-wave.js'
import { t } from '../i18n.js'

const toastOptions = { id: 'app-update', position: 'bottom-right' }

export function useAppUpdates(invoke, { beforeInstall, resume }) {
  const [checking, setChecking] = useState(false)
  const [update, setUpdate] = useState(null)
  const [phase, setPhase] = useState('available')
  const [percent, setPercent] = useState(null)
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const resource = useRef(null)
  const pending = useRef(null)
  const busy = useRef(false)
  const mounted = useRef(false)
  const lastCheckedAt = useRef(null)
  const callbacks = useRef({ beforeInstall, resume })
  callbacks.current = { beforeInstall, resume }
  const check = useCallback(
    async ({ manual = true, inline = false } = {}) => {
      if (!invoke || busy.current) return
      const request = pending.current ?? { manual, cancelled: false }
      if (manual) {
        request.manual = true
        if (inline) request.feedback ??= updateFeedbackWindow()
        setChecking(true)
        if (!inline) toast.loading(t('updates.checking'), toastOptions)
        else toast.dismiss(toastOptions.id)
      }
      if (pending.current) return
      pending.current = request
      lastCheckedAt.current = Date.now()
      try {
        const environment = await invoke('update_environment')
        if (!mounted.current || request.cancelled) return
        if (environment === 'store') {
          if (request.manual) {
            try {
              await invoke('update_open_store')
              if (mounted.current && !request.cancelled) toast.dismiss(toastOptions.id)
            } catch {
              if (request.feedback) await request.feedback
              if (mounted.current && !request.cancelled)
                toast.error(t('updates.storeFailed'), toastOptions)
            }
          }
          return
        }
        if (environment !== 'standalone') {
          if (request.feedback) await request.feedback
          if (mounted.current && !request.cancelled && request.manual)
            toast.info(t('updates.installedOnly'), toastOptions)
          return
        }
        const result = await checkUpdate({ timeout: 12000 })
        if (request.feedback) await request.feedback
        if (!mounted.current || request.cancelled) {
          await result?.close()
          return
        }
        if (
          result &&
          result.version === resource.current?.version &&
          phaseRef.current === 'ready'
        ) {
          await result.close()
          if (request.manual)
            toast.success(t('updates.ready', { version: result.version }), toastOptions)
          return
        }
        await resource.current?.close().catch(() => {})
        if (!mounted.current || request.cancelled) {
          await result?.close()
          return
        }
        resource.current = result
        setUpdate(result ? { version: result.version } : null)
        setPhase('available')
        if (request.manual)
          toast.success(
            t(result ? 'updates.available' : 'updates.current', {
              version: result?.version,
            }),
            toastOptions,
          )
      } catch {
        if (request.feedback) await request.feedback
        if (mounted.current && !request.cancelled && request.manual)
          toast.error(t('updates.failed'), toastOptions)
      } finally {
        if (pending.current === request) {
          pending.current = null
          if (request.manual) setChecking(false)
        }
      }
    },
    [invoke],
  )
  useEffect(() => {
    mounted.current = true
    const stopChecks = invoke
      ? scheduleUpdateChecks(
          () => {
            if (phaseRef.current !== 'ready' && phaseRef.current !== 'restart')
              check({ manual: false })
          },
          { lastCheckedAt, checkWhileHidden: true },
        )
      : null
    return () => {
      mounted.current = false
      stopChecks?.()
      if (pending.current) pending.current.cancelled = true
      pending.current = null
      lastCheckedAt.current = null
      // A download may still be finishing. Its finally block closes the resource.
      if (!busy.current) void resource.current?.close().catch(() => {})
      toast.dismiss('app-update')
    }
  }, [check, invoke])
  async function download() {
    if (!resource.current || busy.current || pending.current) return
    busy.current = true
    setPhase('downloading')
    setPercent(null)
    try {
      // Refresh the resource before a retry so previous downloaded bytes can be released.
      const fresh = await checkUpdate({ timeout: 12000 })
      if (!fresh) throw new Error('Update is no longer available')
      if (!mounted.current) {
        await fresh.close()
        return
      }
      await resource.current.close().catch(() => {})
      resource.current = fresh
      if (mounted.current) setUpdate({ version: fresh.version })
      await downloadUpdate(resource.current, ({ verifying, percent }) => {
        if (!mounted.current) return
        setPhase(verifying ? 'verifying' : 'downloading')
        setPercent(percent)
      })
      if (mounted.current) setPhase('ready')
    } catch {
      if (mounted.current) {
        setPhase('available')
        toast.error(t('updates.downloadFailed'), toastOptions)
      }
    } finally {
      busy.current = false
      if (!mounted.current) void resource.current?.close().catch(() => {})
    }
  }
  async function install(waitForWave) {
    if (!resource.current || busy.current || pending.current) return
    busy.current = true
    let installationStarted = false
    let installed = phase === 'restart'
    setPhase('saving')
    try {
      await callbacks.current.beforeInstall()
      // Let the prismatic install wave finish before installing/restarting closes the window.
      if (waitForWave) await waitForWave
      if (!installed) {
        installationStarted = true
        setPhase('installing')
        await resource.current.install({ restartAfterInstall: true })
        installed = true
      }
      setPhase('restarting')
      await invoke('update_restart')
    } catch {
      callbacks.current.resume()
      setPhase(installed ? 'restart' : installationStarted ? 'available' : 'ready')
      toast.error(
        t(
          installed
            ? 'updates.restartFailed'
            : installationStarted
              ? 'updates.installFailed'
              : 'updates.saveFailed',
        ),
        toastOptions,
      )
    } finally {
      busy.current = false
      if (!mounted.current) void resource.current?.close().catch(() => {})
    }
  }
  // Descomente em modo dev para simular uma atualização disponível na barra de título
  // e testar o fluxo do botão + animação da onda sem precisar de uma release real.
  // if (import.meta.env?.DEV && !update) {
  //   return {
  //     update: { version: '0.96.2' },
  //     phase: phase === 'idle' ? 'available' : phase,
  //     percent,
  //     checking: false,
  //     check,
  //     download: () => {
  //       if (busy.current) return
  //       busy.current = true
  //       setPhase('downloading')
  //       setPercent(12)
  //       setTimeout(() => setPercent(48), 350)
  //       setTimeout(() => setPercent(86), 700)
  //       setTimeout(() => {
  //         setPercent(100)
  //         setPhase('verifying')
  //       }, 1000)
  //       setTimeout(() => {
  //         setPhase('ready')
  //         busy.current = false
  //       }, 1350)
  //     },
  //     install: async (wave) => {
  //       if (busy.current) return
  //       busy.current = true
  //       setPhase('installing')
  //       if (wave) await wave
  //       toast.success('Simulação de atualização concluída (modo dev).')
  //       setPhase('available')
  //       setPercent(null)
  //       busy.current = false
  //     },
  //   }
  // }
  return { update, phase, percent, checking, check, download, install }
}

/**
 * Title bar button for an available update: "Atualizar" downloads and verifies the
 * package; then the same button installs and restarts. The full sentence with the
 * version stays in the tooltip and is announced to screen readers.
 */
export function UpdateButton({ update, phase, percent, download, install }) {
  const buttonRef = useRef(null)
  const announcedVersionRef = useRef(null)

  useEffect(() => {
    if (!update?.version || phase !== 'available') return
    if (announcedVersionRef.current === update.version) return
    announcedVersionRef.current = update.version
    const frame = requestAnimationFrame(() => {
      if (buttonRef.current) {
        triggerUpdateWaveFromElement(buttonRef.current, {
          variant: 'download',
          direction: 'inward',
        })
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [update?.version, phase])

  if (!update) return null
  const locked = ['downloading', 'verifying', 'saving', 'installing', 'restarting'].includes(phase)
  const ready = phase === 'ready' || phase === 'restart'
  const status = t(phase === 'available' ? 'updates.available' : `updates.${phase}`, {
    version: update.version,
  })
  const label =
    phase === 'available'
      ? t('updates.update')
      : phase === 'downloading' && percent !== null
        ? t('updates.downloadingShort', { percent })
        : phase === 'downloading'
          ? t('updates.downloadingUnknown')
          : phase === 'restart'
            ? t('updates.restart')
            : ready
              ? t('updates.install')
              : t(`updates.${phase}Short`)
  const Icon = ready ? RotateCw : phase === 'available' ? Download : Loader2
  const handleClick = (event) => {
    if (ready) {
      const wave = triggerUpdateWaveFromEvent(event, 'install', 'outward')
      install(wave)
    } else {
      triggerUpdateWaveFromEvent(event, 'download', 'inward')
      download()
    }
  }
  return (
    <div className="update-button" data-phase={phase} role="group" aria-label={t('updates.title')}>
      <button
        ref={buttonRef}
        type="button"
        className={phase === 'available' ? 'button primary' : 'button primary compact'}
        disabled={locked}
        title={status}
        onClick={handleClick}
      >
        <Icon
          size={15}
          aria-hidden="true"
          className={locked ? 'update-button-icon spin' : 'update-button-icon'}
        />
        <span className="update-button-label">{label}</span>
      </button>
      {phase === 'downloading' && percent !== null && (
        <progress aria-label={t('updates.progress')} max="100" value={percent} />
      )}
      <span className="sr-only" role="status">
        {status}
      </span>
    </div>
  )
}

// Intentionally isolated from the native updater and its callbacks.
export function TestUpdateButton() {
  const [install, setInstall] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <div className="update-button">
      <button
        type="button"
        className="button primary"
        disabled={busy}
        onClick={async (event) => {
          setBusy(true)
          try {
            await triggerUpdateWaveFromEvent(
              event,
              install ? 'install' : 'download',
              install ? 'outward' : 'inward',
            )
            setInstall(!install)
          } finally {
            setBusy(false)
          }
        }}
      >
        {install ? <RotateCw size={15} /> : <Download size={15} />}
        {t(install ? 'updates.testInstall' : 'updates.test')}
      </button>
    </div>
  )
}
