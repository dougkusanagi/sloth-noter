import { useCallback, useEffect, useRef, useState } from 'react'
import { Download, Loader2, RefreshCw, ShieldAlert } from 'lucide-react'
import { toast } from 'sonner'
import { version as buildVersion } from '../../package.json'
import { checkAndroidUpdate, getAndroidUpdaterBridge } from './android-updates.js'
import { t } from '../i18n.js'
import { scheduleUpdateChecks, updateFeedbackWindow } from '../app-updates.js'
import { triggerUpdateWaveFromEvent } from '../update-wave.js'

export function useAndroidUpdates() {
  const [phase, setPhase] = useState('idle')
  const [percent, setPercent] = useState(0)
  const [update, setUpdate] = useState(null)
  const [currentVersion, setCurrentVersion] = useState(() => {
    return typeof window.__TAURI_INTERNALS__?.invoke === 'function' ? null : buildVersion
  })
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const pending = useRef(null)
  const lastCheckedAt = useRef(null)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.__TAURI_INTERNALS__?.invoke !== 'function')
      return
    let cancelled = false
    import('@tauri-apps/api/app')
      .then(({ getVersion }) => getVersion())
      .then((native) => {
        if (!cancelled) setCurrentVersion(native || buildVersion)
      })
      .catch(() => {
        if (!cancelled) setCurrentVersion(buildVersion)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    window.__slothAndroidUpdateEvent = (event) => {
      if (!event || typeof event !== 'object') return
      if (typeof event.percent === 'number') setPercent(event.percent)
      if (event.phase === 'error') {
        setPhase('idle')
        toast.error(t('androidUpdate.failed'))
        return
      }
      if (event.phase === 'permission_required') {
        setPhase('permission_required')
        toast.info(t('androidUpdate.permissionHint'))
        return
      }
      if (event.phase) setPhase(event.phase)
    }
    return () => {
      delete window.__slothAndroidUpdateEvent
    }
  }, [])

  const check = useCallback(
    async (manual = true) => {
      if (!currentVersion || pending.current) return
      const request = new AbortController()
      const timeout = setTimeout(() => request.abort('timeout'), 12000)
      pending.current = request
      lastCheckedAt.current = Date.now()
      const feedback = manual ? updateFeedbackWindow() : null
      setPhase('checking')
      try {
        const found = await checkAndroidUpdate({ currentVersion, signal: request.signal })
        if (feedback) await feedback
        if (request.signal.aborted) return
        setUpdate(found)
        if (manual)
          toast.success(
            found
              ? t('androidUpdate.available', { version: found.version })
              : t('androidUpdate.current'),
          )
      } catch {
        if (feedback) await feedback
        if (pending.current === request && manual) toast.error(t('androidUpdate.failed'))
      } finally {
        clearTimeout(timeout)
        if (pending.current === request) {
          pending.current = null
          setPhase('idle')
        }
      }
    },
    [currentVersion],
  )

  useEffect(() => {
    const stopChecks =
      currentVersion && getAndroidUpdaterBridge()
        ? scheduleUpdateChecks(
            () => {
              if (phaseRef.current === 'idle') void check(false)
            },
            { lastCheckedAt },
          )
        : null
    return () => {
      stopChecks?.()
      pending.current?.abort()
      pending.current = null
      lastCheckedAt.current = null
    }
  }, [check, currentVersion])

  function handleAction(event) {
    if (pending.current) return
    const bridge = getAndroidUpdaterBridge()
    if (phase === 'permission_required') {
      if (bridge?.canInstallPackages?.()) {
        const wave = triggerUpdateWaveFromEvent(event, 'install')
        setPhase('installing')
        void wave.then(() => bridge.installDownloaded())
      } else {
        bridge?.openInstallPermissionSettings?.()
      }
      return
    }
    if (update && (phase === 'idle' || phase === 'ready')) {
      triggerUpdateWaveFromEvent(event, phase === 'ready' ? 'install' : 'download')
      if (bridge) {
        setPercent(0)
        setPhase('downloading')
        bridge.downloadAndInstall(update.url, update.sha256 ?? '')
      } else {
        window.open(update.url, '_blank', 'noopener,noreferrer')
      }
      return
    }
    check()
  }

  return { phase, percent, update, currentVersion, check, handleAction }
}

export function AndroidUpdateRow({ phase, percent, update, currentVersion, check, handleAction }) {
  const busy =
    phase === 'checking' ||
    phase === 'downloading' ||
    phase === 'verifying' ||
    phase === 'installing'
  const Icon =
    phase === 'checking'
      ? RefreshCw
      : busy
        ? Loader2
        : phase === 'permission_required'
          ? ShieldAlert
          : update
            ? Download
            : RefreshCw

  const label =
    phase === 'checking'
      ? t('androidUpdate.checking')
      : phase === 'downloading'
        ? t('androidUpdate.downloading', { percent })
        : phase === 'verifying'
          ? t('androidUpdate.verifying')
          : phase === 'installing'
            ? t('androidUpdate.installing')
            : phase === 'permission_required'
              ? t('androidUpdate.permission')
              : update
                ? t('androidUpdate.downloadInstall', { version: update.version })
                : t('androidUpdate.check')

  if (update) {
    return (
      <div className="mobile-update-banner" data-phase={phase}>
        <button
          type="button"
          className="mobile-update-cta"
          disabled={busy || !currentVersion}
          onClick={handleAction}
        >
          <span className="mobile-update-cta-icon" aria-hidden="true">
            <Icon size={18} className={busy ? 'spin' : undefined} />
          </span>
          <span className="mobile-update-cta-label">{label}</span>
        </button>
        {check && (
          <button
            type="button"
            className="mobile-update-recheck"
            aria-label={t('androidUpdate.check')}
            title={t('androidUpdate.check')}
            disabled={busy || !currentVersion}
            onClick={() => check(true)}
          >
            <RefreshCw
              size={18}
              aria-hidden="true"
              className={phase === 'checking' ? 'spin' : undefined}
            />
          </button>
        )}
        {phase === 'downloading' && (
          <progress
            className="mobile-update-progress"
            aria-label={t('updates.progress')}
            max="100"
            value={percent}
          />
        )}
      </div>
    )
  }

  return (
    <button
      type="button"
      className="settings-row settings-action mobile-update-action"
      disabled={busy || !currentVersion}
      onClick={handleAction}
    >
      <Icon size={20} aria-hidden="true" className={busy ? 'spin' : undefined} />
      <span>{label}</span>
    </button>
  )
}
