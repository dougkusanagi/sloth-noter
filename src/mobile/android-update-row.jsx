import { useCallback, useEffect, useState } from 'react'
import { Download, Loader2, RefreshCw, ShieldAlert } from 'lucide-react'
import { toast } from 'sonner'
import { version as buildVersion } from '../../package.json'
import { checkAndroidUpdate, getAndroidUpdaterBridge } from './android-updates.js'
import { t } from '../i18n.js'

/**
 * In-app Android updater row for Settings → About.
 * Checks GitHub Releases for a newer arm64 APK, downloads with streaming SHA-256 verification
 * via the native Kotlin bridge (`window.SlothUpdater`), and launches the Android installer.
 */
export function AndroidUpdateRow() {
  const [phase, setPhase] = useState('idle') // idle | checking | available | downloading | verifying | permission_required | installing | ready
  const [percent, setPercent] = useState(0)
  const [update, setUpdate] = useState(null)
  const [currentVersion, setCurrentVersion] = useState(buildVersion)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.__TAURI_INTERNALS__?.invoke !== 'function')
      return
    let cancelled = false
    import('@tauri-apps/api/app')
      .then(({ getVersion }) => getVersion())
      .then((native) => {
        if (!cancelled && native) setCurrentVersion(native)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    window.__slothAndroidUpdateEvent = (event) => {
      if (!event || typeof event !== 'object') return
      if (typeof event.percent === 'number') setPercent(event.percent)
      if (event.phase === 'error') {
        setPhase(update ? 'available' : 'idle')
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
  }, [update])

  const check = useCallback(async () => {
    setPhase('checking')
    try {
      const found = await checkAndroidUpdate({ currentVersion })
      if (found) {
        setUpdate(found)
        setPhase('available')
        toast.success(t('androidUpdate.available', { version: found.version }))
      } else {
        setUpdate(null)
        setPhase('idle')
        toast.success(t('androidUpdate.current'))
      }
    } catch {
      setPhase('idle')
      toast.error(t('androidUpdate.failed'))
    }
  }, [currentVersion])

  function handleAction() {
    const bridge = getAndroidUpdaterBridge()
    if (phase === 'permission_required') {
      if (bridge?.canInstallPackages?.()) {
        setPhase('installing')
        bridge.installDownloaded()
      } else {
        bridge?.openInstallPermissionSettings?.()
      }
      return
    }
    if (update && (phase === 'available' || phase === 'ready')) {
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

  const busy =
    phase === 'checking' ||
    phase === 'downloading' ||
    phase === 'verifying' ||
    phase === 'installing'
  const Icon = busy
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

  return (
    <button
      type="button"
      className="settings-row settings-action"
      disabled={busy}
      onClick={handleAction}
    >
      <Icon size={20} aria-hidden="true" className={busy ? 'spin' : undefined} />
      <span>{label}</span>
    </button>
  )
}
