import { aiEnabled } from '../ai-availability.js'
import { useState, useRef, useEffect } from 'react'
import {
  Sparkles,
  Monitor,
  Sun,
  Moon,
  Palette,
  Type,
  Database,
  Keyboard,
  History,
  Info,
  NotebookPen,
  RefreshCw,
  Users,
  X,
} from 'lucide-react'
import { AboutPanel } from './about-panel.jsx'
import { HistoryPanel } from './history-panel.jsx'
import { LocalAiPanel } from './local-ai-panel.jsx'
import { SpacesPanel } from './spaces-panel.jsx'
import { SyncPanel } from './sync-panel.jsx'
import { Modal, ShortcutList } from './dialogs.jsx'
import { FontSlider, RangeSlider, Segmented, Switch } from './controls.jsx'
import { EditorToggleSettings, ReminderSettings } from './settings-sections.jsx'
import { CONTENT_WIDTH, FONT_SIZE, contentWidth } from '../storage.js'
import {
  localUrl,
  localRequest,
  LOCAL_AI_ENDPOINT_KEY,
  LOCAL_AI_MODEL_KEY,
} from '../local-ai-session.js'
import { LANGUAGES, t } from '../i18n.js'

const THEMES = [
  ['system', Monitor],
  ['light', Sun],
  ['dark', Moon],
]

const SECTIONS = [
  ['appearance', Palette],
  ['editor', Type],
  ...(aiEnabled ? [['ai', Sparkles]] : []),
  ['data', Database],
  ['sync', RefreshCw],
  ['spaces', Users],
  ['history', History],
  ['shortcuts', Keyboard],
  ['changelog', NotebookPen],
  ['about', Info],
]

function Row({ id, title, hint, children }) {
  return (
    <div className="setting">
      <div className="setting-text">
        <label htmlFor={id}>{title}</label>
        {hint && <p>{hint}</p>}
      </div>
      <div className="setting-control">{children}</div>
    </div>
  )
}

function Action({ title, hint, label, onClick }) {
  return (
    <div className="setting">
      <div className="setting-text">
        <span>{title}</span>
        <p>{hint}</p>
      </div>
      <button className="button" onClick={onClick}>
        {label}
      </button>
    </div>
  )
}

const focusable = (dialog) =>
  [...dialog.querySelectorAll('button, input, summary, a[href]')].filter(
    (element) =>
      !element.disabled &&
      element.getClientRects().length > 0 &&
      (element.type !== 'radio' || element.checked),
  )

export function SettingsDialog({
  prefs,
  sidebarVisible,
  desktop,
  folder,
  note,
  history,
  sync,
  updates,
  onOpenShared,
  initialSection = 'appearance',
  onRestore,
  onChange,
  onRun,
  onClose,
}) {
  const [section, setSection] = useState(initialSection)
  const pending = useRef(null)
  useEffect(() => () => pending.current?.abort(), [])
  const [models, setModels] = useState([])
  const [status, setStatus] = useState('')
  const [localAiEndpoint, setLocalAiEndpoint] = useState(() =>
    typeof localStorage !== 'undefined' ? (localStorage.getItem(LOCAL_AI_ENDPOINT_KEY) ?? '') : '',
  )
  const [localAiModel, setLocalAiModel] = useState(() =>
    typeof localStorage !== 'undefined' ? (localStorage.getItem(LOCAL_AI_MODEL_KEY) ?? '') : '',
  )
  const saveLocalAiEndpoint = (value) => {
    setModels([])
    setStatus('')
    setLocalAiEndpoint(value)
    if (typeof localStorage === 'undefined') return
    const trimmed = value.trim()
    if (trimmed) localStorage.setItem(LOCAL_AI_ENDPOINT_KEY, trimmed)
    else localStorage.removeItem(LOCAL_AI_ENDPOINT_KEY)
  }
  const saveLocalAiModel = (value) => {
    setStatus('')
    setLocalAiModel(value)
    if (typeof localStorage === 'undefined') return
    const trimmed = value.trim()
    if (trimmed) localStorage.setItem(LOCAL_AI_MODEL_KEY, trimmed)
    else localStorage.removeItem(LOCAL_AI_MODEL_KEY)
  }
  const busy = status === 'ai.testing' || status === 'ai.pulling'
  async function pullModel() {
    if (busy || !localAiModel.trim()) return
    const controller = new AbortController()
    pending.current = controller
    setStatus('ai.pulling')
    try {
      const data = await localRequest('http://127.0.0.1:11434/api/pull', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: localAiModel.trim(), stream: false }),
      })
      if (data.status !== 'success') throw Error('download')
      if (controller.signal.aborted) return
      saveLocalAiEndpoint('http://127.0.0.1:11434/v1/chat/completions')
      setStatus('ai.downloaded')
    } catch {
      setStatus(controller.signal.aborted ? '' : 'ai.pullFailed')
    } finally {
      pending.current = null
    }
  }
  async function detectModels() {
    if (busy) return
    const controller = new AbortController()
    pending.current = controller
    setStatus('ai.testing')
    setModels([])
    const endpoints = localAiEndpoint.trim()
      ? [localAiEndpoint.trim()]
      : ['http://127.0.0.1:11434/v1/chat/completions', 'http://127.0.0.1:8080/v1/chat/completions']
    for (const endpoint of endpoints) {
      try {
        const data = await localRequest(new URL('../models', localUrl(endpoint)), {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]),
        })
        const ids = data.data.map((item) => item.id).filter((id) => typeof id === 'string' && id)
        if (controller.signal.aborted) return
        if (!ids.length) continue
        saveLocalAiEndpoint(endpoint)
        setModels(ids)
        if (!localAiModel.trim()) saveLocalAiModel(ids[0])
        setStatus(
          ids.includes(localAiModel.trim()) || !localAiModel.trim() ? 'ai.connected' : 'ai.missing',
        )
        return
      } catch {
        if (controller.signal.aborted) return
      }
    }
    setStatus('ai.unreachable')
  }
  return (
    <Modal
      label={t('menu.settings')}
      className="settings-dialog"
      backdropClose={onClose}
      onEscape={onClose}
      focusables={focusable}
    >
      <header className="settings-head">
        <h2>{t('menu.settings')}</h2>
        <button className="icon-button" aria-label={t('dialog.close')} onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </button>
      </header>
      <div className="settings-body">
        <nav className="settings-nav" aria-label={t('menu.settings')}>
          {SECTIONS.map(([id, Icon]) => (
            <button
              key={id}
              autoFocus={id === section}
              aria-current={section === id ? 'page' : undefined}
              onClick={() => (id === 'changelog' ? onRun('changelog') : setSection(id))}
            >
              <Icon size={15} aria-hidden="true" />
              {t(`settings.${id}`)}
            </button>
          ))}
        </nav>
        <div className="settings-panel">
          <h3>{t(`settings.${section}`)}</h3>
          {section === 'appearance' && (
            <>
              <Row title={t('settings.theme')} hint={t('settings.themeHint')}>
                <Segmented
                  name="theme"
                  label={t('settings.theme')}
                  options={THEMES.map(([id, Icon]) => ({ id, Icon, text: t(`theme.${id}`) }))}
                  value={prefs.theme}
                  onChange={(theme) => onChange({ theme })}
                />
              </Row>
              <Row title={t('settings.language')} hint={t('settings.languageHint')}>
                <Segmented
                  name="language"
                  label={t('settings.language')}
                  options={Object.entries(LANGUAGES).map(([id, text]) => ({ id, text }))}
                  value={prefs.language}
                  onChange={(language) => onChange({ language })}
                />
              </Row>
              {/* A development aid. Whoever already turned it on can still turn it off. */}
              {(import.meta.env.DEV || prefs.showTestUpdate === true) && (
                <Row
                  id="settings-test-update"
                  title={t('updates.showTest')}
                  hint={t('updates.testHint')}
                >
                  <Switch
                    id="settings-test-update"
                    checked={prefs.showTestUpdate === true}
                    onChange={(showTestUpdate) => onChange({ showTestUpdate })}
                  />
                </Row>
              )}
              <Row id="settings-tabs" title={t('settings.tabs')} hint={t('settings.tabsHint')}>
                <Switch
                  id="settings-tabs"
                  checked={prefs.tabsVisible}
                  onChange={(tabsVisible) => onChange({ tabsVisible })}
                />
              </Row>
              <Row
                id="settings-status"
                title={t('settings.status')}
                hint={t('settings.statusHint')}
              >
                <Switch
                  id="settings-status"
                  checked={prefs.statusVisible !== false}
                  onChange={(statusVisible) => onChange({ statusVisible })}
                />
              </Row>
              <Row
                id="settings-sidebar"
                title={t('settings.sidebar')}
                hint={t('settings.sidebarHint')}
              >
                <Switch
                  id="settings-sidebar"
                  checked={sidebarVisible}
                  onChange={(visible) => onChange({ sidebarVisible: visible })}
                />
              </Row>
            </>
          )}
          {section === 'editor' && (
            <>
              <EditorToggleSettings prefs={prefs} onChange={onChange} variant="desktop" />
              <ReminderSettings variant="desktop" />
              <Row id="settings-font" title={t('settings.fontSize')} hint={t('settings.fontHint')}>
                <FontSlider
                  id="settings-font"
                  value={prefs.fontSize}
                  onChange={(fontSize) => onChange({ fontSize })}
                />
                <output htmlFor="settings-font">{prefs.fontSize}px</output>
                <button
                  className="button quiet"
                  disabled={prefs.fontSize === FONT_SIZE.default}
                  onClick={() => onChange({ fontSize: FONT_SIZE.default })}
                >
                  {t('settings.fontReset')}
                </button>
              </Row>
              <Row
                id="settings-width"
                title={t('settings.contentWidth')}
                hint={t('settings.contentWidthHint')}
              >
                <RangeSlider
                  id="settings-width"
                  value={contentWidth(prefs)}
                  min={CONTENT_WIDTH.min}
                  max={CONTENT_WIDTH.max}
                  step={CONTENT_WIDTH.step}
                  onChange={(width) => onChange({ contentWidth: width, documentWidth: 'custom' })}
                />
                <output htmlFor="settings-width">{contentWidth(prefs)}px</output>
                <button
                  className="button quiet"
                  disabled={contentWidth(prefs) === CONTENT_WIDTH.default}
                  onClick={() =>
                    onChange({ contentWidth: CONTENT_WIDTH.default, documentWidth: 'custom' })
                  }
                >
                  {t('settings.fontReset')}
                </button>
              </Row>
              <div className="setting-sample" style={{ '--editor-size': `${prefs.fontSize}px` }}>
                <strong>{t('settings.sampleTitle')}</strong>
                <p>{t('settings.sample')}</p>
              </div>
            </>
          )}
          {aiEnabled && section === 'ai' && (
            <>
              <Row
                id="settings-local-ai-endpoint"
                title={t('settings.localAiEndpoint')}
                hint={t('settings.localAiEndpointHint')}
              >
                <input
                  id="settings-local-ai-endpoint"
                  className="setting-input"
                  type="url"
                  disabled={busy}
                  value={localAiEndpoint}
                  placeholder="http://127.0.0.1:11434/v1/chat/completions"
                  onChange={(event) => saveLocalAiEndpoint(event.target.value)}
                />
              </Row>
              <Row
                id="settings-local-ai-model"
                title={t('settings.localAiModel')}
                hint={t('settings.localAiModelHint')}
              >
                <input
                  id="settings-local-ai-model"
                  className="setting-input"
                  type="text"
                  list="ai-models"
                  disabled={busy}
                  value={localAiModel}
                  placeholder="lfm3-omni"
                  onChange={(event) => saveLocalAiModel(event.target.value)}
                />
              </Row>
              <datalist id="ai-models">
                {models.map((id) => (
                  <option key={id} value={id} />
                ))}
              </datalist>
              <Row title={t('ai.detect')} hint={t('ai.detectHint')}>
                <button className="button" aria-disabled={busy} onClick={detectModels}>
                  {t('ai.check')}
                </button>
              </Row>
              {(!localAiEndpoint.trim() ||
                localAiEndpoint.trim() === 'http://127.0.0.1:11434/v1/chat/completions') && (
                <Row title={t('ai.pull')} hint={t('ai.pullHint')}>
                  {status === 'ai.pulling' ? (
                    <button className="button" onClick={() => pending.current?.abort()}>
                      {t('ai.cancel')}
                    </button>
                  ) : (
                    <button
                      className="button"
                      disabled={busy || !localAiModel.trim()}
                      onClick={pullModel}
                    >
                      {t('ai.download')}
                    </button>
                  )}
                </Row>
              )}
              <p className="settings-note" role="status">
                {status ? t(status) : !localAiEndpoint.trim() ? t('ai.rules') : null}
              </p>
              {!busy && models.length > 0 && (
                <div className="ai-models">
                  {models.map((id) => (
                    <button
                      className="button"
                      key={id}
                      aria-pressed={localAiModel === id}
                      onClick={() => saveLocalAiModel(id)}
                    >
                      {id}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          {section === 'data' && (
            <>
              {desktop && (
                <Action
                  title={t('menu.folder')}
                  hint={folder || t('settings.folderHint')}
                  label={t('settings.change')}
                  onClick={() => onRun('folder')}
                />
              )}
              <Action
                title={t('settings.backup')}
                hint={t('settings.backupHint')}
                label={t('menu.backupDownload')}
                onClick={() => onRun('backup')}
              />
              <Action
                title={t('menu.backupRestore')}
                hint={t('settings.restoreHint')}
                label={t('settings.choose')}
                onClick={() => onRun('restoreBackup')}
              />
              {desktop && <LocalAiPanel />}
            </>
          )}
          {section === 'history' &&
            (desktop ? (
              <HistoryPanel
                prefs={prefs}
                note={note}
                history={history}
                onChange={onChange}
                onRestore={onRestore}
              />
            ) : (
              <p className="setting-empty">{t('history.desktopOnly')}</p>
            ))}
          {section === 'sync' && <SyncPanel sync={sync} />}
          {section === 'spaces' && <SpacesPanel sync={sync} onOpenShared={onOpenShared} />}
          {section === 'shortcuts' && <ShortcutList value={prefs.shortcuts} onChange={onChange} />}
          {section === 'about' && (
            <AboutPanel
              updates={updates}
              onOpenChangelog={() => setSection('changelog')}
              onOpenGuide={() => onRun('tutorial')}
            />
          )}
        </div>
      </div>
    </Modal>
  )
}
