import { useEffect, useState } from 'react'
import {
  Cloud,
  FileText,
  HardDrive,
  NotebookPen,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { version as buildVersion } from '../../package.json'
import { t } from '../i18n.js'
import { UpdateButton } from './app-updates.jsx'

const isTauri = () =>
  typeof window !== 'undefined' && typeof window.__TAURI_INTERNALS__?.invoke === 'function'

/** Native metadata in the packaged app; the build version in the browser preview. */
function useAppVersion() {
  const [version, setVersion] = useState(buildVersion)
  useEffect(() => {
    if (!isTauri()) return
    let cancelled = false
    import('@tauri-apps/api/app')
      .then(({ getVersion }) => getVersion())
      .then((native) => {
        if (!cancelled && native) setVersion(native)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])
  return version
}

const FEATURES = [
  { icon: HardDrive, title: 'about.feature.filesTitle', desc: 'about.feature.filesDesc' },
  { icon: NotebookPen, title: 'about.feature.writingTitle', desc: 'about.feature.writingDesc' },
  { icon: Cloud, title: 'about.feature.syncTitle', desc: 'about.feature.syncDesc' },
  { icon: ShieldCheck, title: 'about.feature.privacyTitle', desc: 'about.feature.privacyDesc' },
]

/** Name, description, highlights and desktop update check shared by desktop Settings and mobile. */
export function AboutPanel({ updates, onOpenChangelog, onOpenGuide } = {}) {
  const version = useAppVersion()
  const hasUpdate = Boolean(updates?.update)
  return (
    <div className="about-panel">
      <div className="about-hero">
        <div className="about-meta">
          <p className="about-line">Sloth Note · {t('about.version', { version })}</p>
          <p className="about-description">{t('about.description')}</p>
        </div>
      </div>

      <p className="about-summary">{t('about.summary')}</p>

      {updates && (
        <div className="about-updates">
          <div className="about-updates-copy">
            <span className="about-updates-title">{t('updates.title')}</span>
            <span className="about-updates-hint">
              {hasUpdate
                ? t(
                    updates.phase === 'available'
                      ? 'updates.available'
                      : `updates.${updates.phase}`,
                    { version: updates.update.version },
                  )
                : t('about.updatesHint')}
            </span>
          </div>
          {hasUpdate ? (
            <UpdateButton {...updates} />
          ) : (
            <button
              type="button"
              className="button about-update-check"
              disabled={updates.checking}
              aria-busy={updates.checking}
              onClick={() => updates.check({ inline: true })}
            >
              <RefreshCw
                size={15}
                className={updates.checking ? 'spin' : undefined}
                aria-hidden="true"
              />
              <span className="about-check-label">
                <span aria-hidden="true">{t('updates.check')}</span>
                <span>{t(updates.checking ? 'updates.verifyingShort' : 'updates.check')}</span>
              </span>
            </button>
          )}
        </div>
      )}

      <div className="about-highlights" aria-label={t('about.featuresTitle')}>
        {FEATURES.map(({ icon: Icon, title, desc }) => (
          <div className="about-feature" key={title}>
            <Icon size={16} className="about-feature-icon" aria-hidden="true" />
            <div className="about-feature-copy">
              <strong className="about-feature-title">{t(title)}</strong>
              <p className="about-feature-desc">{t(desc)}</p>
            </div>
          </div>
        ))}
      </div>

      {(onOpenChangelog || onOpenGuide) && (
        <div className="about-links">
          {onOpenChangelog && (
            <button type="button" className="button quiet" onClick={onOpenChangelog}>
              <Sparkles size={15} aria-hidden="true" />
              <span>{t('settings.changelog')}</span>
            </button>
          )}
          {onOpenGuide && (
            <button type="button" className="button quiet" onClick={onOpenGuide}>
              <FileText size={15} aria-hidden="true" />
              <span>{t('menu.welcome')}</span>
            </button>
          )}
        </div>
      )}
    </div>
  )
}
