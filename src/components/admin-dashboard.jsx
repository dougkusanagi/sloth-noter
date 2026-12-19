import { useCallback, useEffect, useMemo, useState } from 'react'
import { Copy, FileJson, RefreshCw, Shield, Trash2, UserX } from 'lucide-react'
import { toast } from 'sonner'
import { currentLanguage, t } from '../i18n.js'
import { Segmented, Switch } from './controls.jsx'

const fmtBytes = (bytes) => {
  const value = Number(bytes || 0)
  if (value >= 1e9) return `${(value / 1e9).toFixed(2).replace('.', ',')} GB`
  if (value >= 1e6) return `${(value / 1e6).toFixed(1).replace('.', ',')} MB`
  if (value >= 1e3) return `${(value / 1e3).toFixed(0)} KB`
  return `${value} B`
}

const fmtCount = (value) => {
  const num = Number(value || 0)
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2).replace('.', ',')}M`
  if (num >= 10_000) return `${Math.round(num / 1000)}k`
  return num.toLocaleString(currentLanguage())
}

const pctOf = (used, limit) => {
  if (!limit) return 0
  return Math.min(100, (Number(used || 0) / Number(limit)) * 100)
}

const fmtPct = (pct) => `${pct.toFixed(1).replace('.', ',')}%`

const fmtDate = (iso) => {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat(currentLanguage(), {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date)
}

function QuotaCard({ label, usedText, freeText, limitText, pct }) {
  const state = pct >= 85 ? 'danger' : pct >= 70 ? 'warn' : 'ok'
  return (
    <div className="admin-card">
      <div className="admin-metric-head">
        <span className="admin-metric-label">{label}</span>
        <span className="admin-metric-pct" data-state={state}>
          {fmtPct(pct)}
        </span>
      </div>
      <div className="admin-metric-value">{usedText}</div>
      <div className="admin-bar">
        <span className="admin-bar-fill" data-state={state} style={{ width: `${pct}%` }} />
      </div>
      <div className="admin-metric-sub">
        <span>{freeText}</span>
        <span>{limitText}</span>
      </div>
    </div>
  )
}

function TrafficChart({ minutes }) {
  const [metric, setMetric] = useState('requests')
  const [chosen, choose] = useState(null)
  const clock = new Intl.DateTimeFormat(currentLanguage().replace('_', '-'), {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const values = minutes.map((m) =>
    metric === 'ms' ? (m.requests ? Math.round(m.ms / m.requests) : null) : m[metric],
  )
  const max = Math.max(2, Math.ceil(Math.max(...values) / 2) * 2)
  const index = minutes.some((m) => m.at === chosen)
    ? minutes.findIndex((m) => m.at === chosen)
    : minutes.length - 1
  const format = (v) =>
    v === null
      ? t('trend.none')
      : v.toLocaleString(currentLanguage()) + (metric === 'ms' ? ' ms' : '')
  const x = (i) => ((i + 0.5) * 300) / minutes.length
  const y = (v) => 108 - (v * 98) / max
  const points = values
    .map((v, i) =>
      v === null ? '' : (i === 0 || values[i - 1] === null ? 'M' : 'L') + x(i) + ' ' + y(v),
    )
    .join(' ')
  const label = (i) =>
    clock.format(minutes[i].at) + ' · ' + t('trend.' + metric) + ' · ' + format(values[i])
  return (
    <section className="admin-trend" aria-label={t('trend.title')}>
      <div className="trend-head">
        <strong>{t('trend.title')}</strong>
        <span className="trend-value">
          {clock.format(minutes[index].at)} · {format(values[index])}
        </span>
      </div>
      <Segmented
        name="trend"
        label={t('trend.title')}
        options={['requests', 'failures', 'ms'].map((id) => ({ id, text: t('trend.' + id) }))}
        value={metric}
        onChange={setMetric}
      />
      <div className="trend-grid">
        <div className="trend-scale" aria-hidden="true">
          <span>{fmtCount(max)}</span>
          <span>{fmtCount(max / 2)}</span>
          <span>0</span>
        </div>
        <div className="trend-plot" data-metric={metric}>
          <svg viewBox="0 0 300 116" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="trafficFill" x1="0" y1="0" x2="0" y2="1">
                <stop stopColor="currentColor" stopOpacity=".23" />
                <stop offset="1" stopColor="currentColor" stopOpacity=".01" />
              </linearGradient>
            </defs>
            {[10, 59, 108].map((h) => (
              <path
                key={h}
                d={'M0 ' + h + 'H300'}
                stroke="var(--line)"
                strokeDasharray={h === 108 ? undefined : '3 3'}
              />
            ))}
            {metric !== 'ms' && (
              <path
                d={points + ' L' + x(minutes.length - 1) + ' 108 L' + x(0) + ' 108 Z'}
                fill="url(#trafficFill)"
              />
            )}
            <path
              d={points}
              stroke="currentColor"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
              fill="none"
              strokeLinejoin="round"
            />
            <path d={'M' + x(index) + ' 5V108'} stroke="currentColor" strokeDasharray="3 3" />
            {values.map(
              (v, i) =>
                v !== null && (
                  <circle
                    key={i}
                    cx={x(i)}
                    cy={y(v)}
                    r={i === index ? 4 : 2.3}
                    fill="currentColor"
                    stroke="var(--paper)"
                  />
                ),
            )}
          </svg>
          {minutes.map(({ at }, i) => (
            <button
              type="button"
              key={at}
              className="trend-hit"
              aria-label={label(i)}
              aria-pressed={index === i}
              onPointerEnter={() => choose(at)}
              onFocus={() => choose(at)}
              onClick={() => choose(at)}
            />
          ))}
        </div>
        <div className="trend-axis">
          {[...new Set([0, Math.floor(minutes.length / 2), minutes.length - 1])].map((i) => (
            <span key={i}>{clock.format(minutes[i].at)}</span>
          ))}
        </div>
      </div>
      <p className="admin-card-sub">{t('trend.hint')}</p>
    </section>
  )
}

export function AdminDashboard({ client }) {
  const [tab, setTab] = useState('overview')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [savingSettings, setSavingSettings] = useState(false)
  const [error, setError] = useState('')
  const [label, setLabel] = useState('')
  const [generating, setGenerating] = useState(false)
  const [generated, setGenerated] = useState(null)
  const [accountSort, setAccountSort] = useState('recent')

  const load = useCallback(async () => {
    if (!client) return
    setLoading(true)
    setError('')
    try {
      const overview = await client.overview()
      setData(overview)
    } catch (err) {
      setError(err?.code === 'forbidden' ? t('admin.forbidden') : t('admin.loadError'))
    } finally {
      setLoading(false)
    }
  }, [client])

  useEffect(() => {
    void load()
  }, [load])

  const handleGenerate = async (event) => {
    event.preventDefault()
    if (!client || generating) return
    setGenerating(true)
    try {
      const created = await client.createInvite(label)
      setGenerated(created)
      setLabel('')
      await load()
    } catch {
      toast.error(t('admin.loadError'))
    } finally {
      setGenerating(false)
    }
  }

  const copyText = async (text, message) => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success(message)
    } catch {
      toast.error(t('admin.loadError'))
    }
  }

  const handleRevokeInvite = async (hash) => {
    if (!client) return
    try {
      await client.revokeInvite(hash)
      toast.success(t('admin.inviteRevoked'))
      await load()
    } catch {
      toast.error(t('admin.loadError'))
    }
  }

  const handleRevokeSessions = async (accountId) => {
    if (!client) return
    try {
      await client.revokeAccountSessions(accountId)
      toast.success(t('admin.sessionsRevoked'))
      await load()
    } catch {
      toast.error(t('admin.loadError'))
    }
  }

  const handleUpdateSettings = async (patch) => {
    if (!client || savingSettings) return
    setSavingSettings(true)
    try {
      const result = await client.updateSettings(patch)
      setData((prev) => (prev ? { ...prev, settings: result.settings } : prev))
      toast.success(t('admin.settingsSaved'))
    } catch {
      toast.error(t('admin.loadError'))
    } finally {
      setSavingSettings(false)
    }
  }

  const handleCopyDiagnostic = () => {
    if (!data) return
    const diagnostic = {
      generatedAt: data.generatedAt,
      r2: data.r2,
      d1: data.d1,
      spaces: data.spaces,
      limits: data.limits,
      settings: data.settings,
      counts: {
        accounts: data.accounts?.length ?? 0,
        notes: (data.accounts ?? []).reduce((s, a) => s + a.notes, 0),
        sessions: (data.accounts ?? []).reduce((s, a) => s + a.sessions, 0),
        pendingInvites: (data.invites ?? []).filter((i) => !i.usedAt).length,
      },
      telemetry: data.telemetry,
      cloudflare: data.cloudflare,
    }
    void copyText(JSON.stringify(diagnostic, null, 2), t('admin.diagnosticCopied'))
  }

  const limits = data?.limits ?? {}
  const r2 = data?.r2 ?? { bytes: 0, writes: 0, reads: 0 }
  const d1 = data?.d1 ?? { bytes: 0 }
  const cf = data?.cloudflare
  const telemetry = data?.telemetry
  const settings = data?.settings ?? {
    signupsPaused: false,
    syncDebounceMs: 3000,
    syncPollMs: 300_000,
  }
  const invites = data?.invites ?? []
  const accounts = useMemo(() => data?.accounts ?? [], [data?.accounts])
  const pendingInvites = invites.filter((item) => !item.usedAt).length

  const sortedAccounts = useMemo(() => {
    const list = [...accounts]
    if (accountSort === 'storage') list.sort((a, b) => b.blobBytes - a.blobBytes)
    else if (accountSort === 'notes') list.sort((a, b) => b.notes - a.notes)
    else if (accountSort === 'sessions') list.sort((a, b) => b.sessions - a.sessions)
    return list
  }, [accounts, accountSort])

  const capacity = useMemo(() => {
    if (!accounts.length) return null
    const avgR2 = Math.max(1, r2.bytes / accounts.length)
    const avgD1 = Math.max(1, d1.bytes / accounts.length)
    const byR2 = limits.r2Bytes ? Math.floor(limits.r2Bytes / avgR2) : Infinity
    const byD1 = limits.d1Bytes ? Math.floor(limits.d1Bytes / avgD1) : Infinity
    const count = Math.min(byR2, byD1)
    if (!Number.isFinite(count) || count <= 0) return null
    return { count, avgR2, avgD1 }
  }, [accounts.length, r2.bytes, d1.bytes, limits.r2Bytes, limits.d1Bytes])

  const maxPct = Math.max(
    pctOf(r2.bytes, limits.r2Bytes),
    pctOf(r2.writes, limits.r2Writes),
    pctOf(r2.reads, limits.r2Reads),
    pctOf(d1.bytes, limits.d1Bytes),
    cf ? pctOf(cf.today.d1RowsWritten, limits.d1WritesPerDay) : 0,
    cf ? pctOf(cf.today.workerRequests, limits.workerRequestsPerDay) : 0,
  )

  const totalNotes = accounts.reduce((sum, item) => sum + item.notes, 0)
  const totalSessions = accounts.reduce((sum, item) => sum + item.sessions, 0)

  return (
    <div className="admin-page">
      <div className="admin-scroll">
        <div className="admin-content">
          <header className="admin-header">
            <div className="admin-header-top">
              <div className="admin-title-row">
                <Shield size={22} className="admin-title-icon" aria-hidden="true" />
                <h1>{t('admin.title')}</h1>
                {data && (
                  <span className="admin-pill" data-state={maxPct >= 70 ? 'warn' : 'ok'}>
                    {maxPct >= 70 ? t('admin.statusWarning') : t('admin.statusHealthy')}
                  </span>
                )}
              </div>
              <div className="admin-bar-actions">
                {data && (
                  <button type="button" className="button" onClick={handleCopyDiagnostic}>
                    <FileJson size={13} aria-hidden="true" /> {t('admin.copyDiagnostic')}
                  </button>
                )}
                <button
                  type="button"
                  className="button"
                  onClick={() => void load()}
                  disabled={loading}
                >
                  <RefreshCw size={13} aria-hidden="true" /> {t('admin.refresh')}
                </button>
              </div>
            </div>
            {data?.adminEmail && (
              <p className="admin-subtitle">{t('admin.subtitle', { email: data.adminEmail })}</p>
            )}
          </header>

          <div className="admin-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              className="admin-tab"
              aria-selected={tab === 'overview'}
              onClick={() => setTab('overview')}
            >
              {t('admin.tabOverview')}
            </button>
            <button
              type="button"
              role="tab"
              className="admin-tab"
              aria-selected={tab === 'invites'}
              onClick={() => setTab('invites')}
            >
              {t('admin.tabInvites')}
              <span className="admin-tab-count">{pendingInvites}</span>
            </button>
            <button
              type="button"
              role="tab"
              className="admin-tab"
              aria-selected={tab === 'accounts'}
              onClick={() => setTab('accounts')}
            >
              {t('admin.tabAccounts')}
              <span className="admin-tab-count">{accounts.length}</span>
            </button>
          </div>

          {loading && !data ? (
            <p className="admin-empty">{t('admin.loading')}</p>
          ) : error ? (
            <div className="admin-alert" data-state="danger">
              {error}
            </div>
          ) : tab === 'overview' ? (
            <div className="admin-section">
              {telemetry && telemetry.burstWrites > 0 && telemetry.burstRatio >= 0.3 && (
                <div className="admin-alert" data-state="warn">
                  {t('admin.telemetryBurstHint', {
                    pct: Math.round(telemetry.burstRatio * 100),
                  })}
                </div>
              )}

              <div className="admin-quota-grid">
                <QuotaCard
                  label={t('admin.r2Storage')}
                  usedText={fmtBytes(r2.bytes)}
                  freeText={t('admin.freeLeft', {
                    value: fmtBytes(Math.max(0, (limits.r2Bytes ?? 0) - r2.bytes)),
                  })}
                  limitText={t('admin.cap', { value: fmtBytes(limits.r2Bytes) })}
                  pct={pctOf(r2.bytes, limits.r2Bytes)}
                />
                <QuotaCard
                  label={t('admin.r2Writes')}
                  usedText={fmtCount(r2.writes)}
                  freeText={t('admin.freeLeft', {
                    value: fmtCount(Math.max(0, (limits.r2Writes ?? 0) - r2.writes)),
                  })}
                  limitText={t('admin.cap', { value: fmtCount(limits.r2Writes) })}
                  pct={pctOf(r2.writes, limits.r2Writes)}
                />
                <QuotaCard
                  label={t('admin.r2Reads')}
                  usedText={fmtCount(r2.reads)}
                  freeText={t('admin.freeLeft', {
                    value: fmtCount(Math.max(0, (limits.r2Reads ?? 0) - r2.reads)),
                  })}
                  limitText={t('admin.cap', { value: fmtCount(limits.r2Reads) })}
                  pct={pctOf(r2.reads, limits.r2Reads)}
                />
                <QuotaCard
                  label={t('admin.d1Storage')}
                  usedText={fmtBytes(d1.bytes)}
                  freeText={t('admin.freeLeft', {
                    value: fmtBytes(Math.max(0, (limits.d1Bytes ?? 0) - d1.bytes)),
                  })}
                  limitText={t('admin.freeTier', { value: fmtBytes(limits.d1Bytes) })}
                  pct={pctOf(d1.bytes, limits.d1Bytes)}
                />
                {capacity && (
                  <div className="admin-card">
                    <div className="admin-metric-head">
                      <span className="admin-metric-label">{t('admin.capacityLabel')}</span>
                    </div>
                    <div className="admin-metric-value">
                      {t('admin.capacityValue', { count: fmtCount(capacity.count) })}
                    </div>
                    <div className="admin-metric-sub">
                      <span>
                        {t('admin.capacitySub', {
                          r2: fmtBytes(capacity.avgR2),
                          d1: fmtBytes(capacity.avgD1),
                        })}
                      </span>
                    </div>
                  </div>
                )}
                {cf && (
                  <>
                    <QuotaCard
                      label={t('admin.d1WritesDay')}
                      usedText={fmtCount(cf.today.d1RowsWritten)}
                      freeText={t('admin.freeLeft', {
                        value: fmtCount(
                          Math.max(0, (limits.d1WritesPerDay ?? 0) - cf.today.d1RowsWritten),
                        ),
                      })}
                      limitText={t('admin.freeTier', { value: fmtCount(limits.d1WritesPerDay) })}
                      pct={pctOf(cf.today.d1RowsWritten, limits.d1WritesPerDay)}
                    />
                    <QuotaCard
                      label={t('admin.workerReqDay')}
                      usedText={fmtCount(cf.today.workerRequests)}
                      freeText={t('admin.freeLeft', {
                        value: fmtCount(
                          Math.max(0, (limits.workerRequestsPerDay ?? 0) - cf.today.workerRequests),
                        ),
                      })}
                      limitText={t('admin.freeTier', {
                        value: fmtCount(limits.workerRequestsPerDay),
                      })}
                      pct={pctOf(cf.today.workerRequests, limits.workerRequestsPerDay)}
                    />
                  </>
                )}
              </div>

              {!cf && <p className="admin-hint">{t('admin.cfNotConfigured')}</p>}

              <div className="admin-card">
                <h2 className="admin-card-title">{t('admin.controlsTitle')}</h2>
                <p className="admin-card-sub">{t('admin.controlsSub')}</p>
                <div className="admin-controls-list">
                  <div className="admin-control-row admin-control-danger">
                    <div>
                      <div className="admin-row-title">
                        {t('admin.pauseSignups')}{' '}
                        {settings.signupsPaused && (
                          <span className="admin-pill" data-state="danger">
                            {t('admin.pauseSignupsActive')}
                          </span>
                        )}
                      </div>
                      <div className="admin-row-meta">{t('admin.pauseSignupsHint')}</div>
                    </div>
                    <Switch
                      id="admin-pause-signups"
                      checked={Boolean(settings.signupsPaused)}
                      onChange={(checked) => void handleUpdateSettings({ signupsPaused: checked })}
                    />
                  </div>
                  <div className="admin-control-row">
                    <div>
                      <div className="admin-row-title">{t('admin.syncDebounce')}</div>
                      <div className="admin-row-meta">{t('admin.syncDebounceHint')}</div>
                    </div>
                    <Segmented
                      name="admin-sync-debounce"
                      label={t('admin.syncDebounce')}
                      value={String(settings.syncDebounceMs)}
                      options={[
                        { id: '3000', text: '3s' },
                        { id: '10000', text: '10s ★' },
                        { id: '15000', text: '15s' },
                        { id: '30000', text: '30s' },
                      ]}
                      onChange={(val) => void handleUpdateSettings({ syncDebounceMs: Number(val) })}
                    />
                  </div>
                  <div className="admin-control-row">
                    <div>
                      <div className="admin-row-title">{t('admin.syncPoll')}</div>
                      <div className="admin-row-meta">{t('admin.syncPollHint')}</div>
                    </div>
                    <Segmented
                      name="admin-sync-poll"
                      label={t('admin.syncPoll')}
                      value={String(settings.syncPollMs)}
                      options={[
                        { id: '60000', text: '1 min' },
                        { id: '300000', text: '5 min ★' },
                        { id: '600000', text: '10 min' },
                        { id: '900000', text: '15 min' },
                      ]}
                      onChange={(val) => void handleUpdateSettings({ syncPollMs: Number(val) })}
                    />
                  </div>
                </div>
              </div>

              <div className="admin-two-col">
                {cf?.daily?.length > 0 && (
                  <div className="admin-card">
                    <h2 className="admin-card-title">{t('admin.dailyChartTitle')}</h2>
                    <p className="admin-card-sub">{t('admin.dailyChartSub')}</p>
                    <div className="admin-daily-bars">
                      {cf.daily.slice(-7).map((day) => {
                        const maxReq = Math.max(1, ...cf.daily.slice(-7).map((d) => d.requests))
                        const heightPct = Math.max(6, (day.requests / maxReq) * 100)
                        return (
                          <div className="admin-daily-col" key={day.date}>
                            <div className="admin-daily-track">
                              <span
                                className="admin-daily-bar"
                                style={{ height: `${heightPct}%` }}
                                title={`${day.date}: ${fmtCount(day.requests)}`}
                              />
                            </div>
                            <span className="admin-daily-label">{day.date.slice(5)}</span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                <div className="admin-card">
                  <h2 className="admin-card-title">{t('admin.telemetryTitle')}</h2>
                  <p className="admin-card-sub">{t('admin.telemetrySub')}</p>
                  {telemetry?.minutes?.length > 0 && <TrafficChart minutes={telemetry.minutes} />}
                  {telemetry?.activity && (
                    <div className="admin-error-badges">
                      {[
                        'active',
                        'reads',
                        'sharedWrites',
                        'conflicts',
                        'denied',
                        'slow',
                        'failures',
                      ].map((key) => (
                        <span
                          className="admin-pill"
                          key={key}
                          data-state={
                            ['conflicts', 'denied', 'slow', 'failures'].includes(key) &&
                            telemetry.activity[key]
                              ? 'warn'
                              : 'ok'
                          }
                        >
                          {t('admin.activity.' + key)} · {telemetry.activity[key] ?? 0}
                          {key === 'active' && telemetry.activity.active === 500 ? '+' : ''}
                        </span>
                      ))}
                    </div>
                  )}
                  {!telemetry || telemetry.total === 0 ? (
                    <p className="admin-empty">{t('admin.telemetryEmpty')}</p>
                  ) : (
                    <div className="admin-breakdown">
                      {[
                        [
                          'GET /changes',
                          t('admin.telemetryChanges'),
                          telemetry.counts.changes,
                          telemetry.latency?.changes,
                        ],
                        [
                          'PUT /notes',
                          t('admin.telemetryWrites'),
                          telemetry.counts.noteWrites,
                          telemetry.latency?.noteWrites,
                        ],
                        [
                          'blobs',
                          t('admin.telemetryBlobs'),
                          telemetry.counts.blobs,
                          telemetry.latency?.blobs,
                        ],
                        [
                          'auth',
                          t('admin.telemetryAuth'),
                          telemetry.counts.auth,
                          telemetry.latency?.auth,
                        ],
                      ].map(([route, caption, count, lat]) => {
                        const share = pctOf(count, telemetry.total)
                        return (
                          <div className="admin-breakdown-row" key={route}>
                            <div className="admin-breakdown-head">
                              <span>
                                <code>{route}</code> {caption}
                              </span>
                              <span className="admin-mono">
                                {t('admin.telemetryShare', {
                                  pct: fmtPct(share),
                                  count: fmtCount(count),
                                })}
                              </span>
                            </div>
                            <div className="admin-bar">
                              <span
                                className="admin-bar-fill"
                                data-state="ok"
                                style={{ width: `${share}%` }}
                              />
                            </div>
                            {lat?.avgMs > 0 && (
                              <div className="admin-row-meta">
                                {t('admin.latencyMeta', { avg: lat.avgMs, p95: lat.p95Ms })}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>

                <div className="admin-card">
                  <h2 className="admin-card-title">{t('admin.errorsTitle')}</h2>
                  {telemetry?.errors && (
                    <div className="admin-error-badges">
                      {['401', '409', '429', '507', '5xx'].map((code) => (
                        <span
                          key={code}
                          className="admin-pill"
                          data-state={telemetry.errors[code] > 0 ? 'warn' : 'ok'}
                        >
                          {code}: {telemetry.errors[code] ?? 0}
                        </span>
                      ))}
                    </div>
                  )}
                  {!telemetry?.recentErrors?.length ? (
                    <p className="admin-empty">{t('admin.errorsEmpty')}</p>
                  ) : (
                    <div className="admin-list">
                      {telemetry.recentErrors.slice(0, 8).map((item, idx) => (
                        <div className="admin-list-row" key={`${item.at}-${idx}`}>
                          <div className="admin-row-main">
                            <span className="admin-row-title admin-mono">
                              {item.status} {item.method} {item.path}
                            </span>
                            <span className="admin-row-meta">
                              {fmtDate(item.at)}
                              {item.code ? ` · ${item.code}` : ''} · {item.ms}ms
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : tab === 'invites' ? (
            <div className="admin-section">
              <div className="admin-card">
                <h2 className="admin-card-title">{t('admin.inviteNewTitle')}</h2>
                <p className="admin-card-sub">{t('admin.inviteNewSub')}</p>
                <form className="admin-invite-form" onSubmit={handleGenerate}>
                  <input
                    type="text"
                    className="admin-input"
                    value={label}
                    onChange={(event) => setLabel(event.target.value)}
                    placeholder={t('admin.inviteLabelPlaceholder')}
                    maxLength={80}
                  />
                  <button type="submit" className="button primary" disabled={generating}>
                    {generating ? t('admin.inviteGenerating') : t('admin.inviteGenerate')}
                  </button>
                </form>

                {generated && (
                  <div className="admin-generated">
                    <div>
                      <div className="admin-row-meta">
                        {t('admin.inviteOnce', {
                          label: generated.label || t('admin.inviteNoLabel'),
                        })}
                      </div>
                      <div className="admin-code">{generated.code}</div>
                    </div>
                    <div className="admin-row-actions">
                      <button
                        type="button"
                        className="button"
                        onClick={() => void copyText(generated.code, t('admin.inviteCopied'))}
                      >
                        <Copy size={13} aria-hidden="true" /> {t('admin.inviteCopyCode')}
                      </button>
                      <button
                        type="button"
                        className="button primary"
                        onClick={() =>
                          void copyText(
                            t('admin.inviteMessageTemplate', { code: generated.code }),
                            t('admin.inviteMessageCopied'),
                          )
                        }
                      >
                        {t('admin.inviteCopyMessage')}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="admin-card">
                <h2 className="admin-card-title">{t('admin.inviteListTitle')}</h2>
                {invites.length === 0 ? (
                  <p className="admin-empty">{t('admin.inviteEmpty')}</p>
                ) : (
                  <div className="admin-list">
                    {invites.map((item) => (
                      <div className="admin-list-row" key={item.hash}>
                        <div className="admin-row-main">
                          <span className="admin-row-title">
                            {item.label || t('admin.inviteNoLabel')}
                          </span>
                          <span className="admin-row-meta">
                            {fmtDate(item.createdAt)} ·{' '}
                            {item.usedBy
                              ? t('admin.inviteUsedBy', { email: item.usedBy })
                              : t('admin.inviteWaiting')}
                          </span>
                        </div>
                        <div className="admin-row-actions">
                          <span className="admin-pill" data-state={item.usedAt ? 'ok' : 'warn'}>
                            {item.usedAt ? t('admin.inviteUsed') : t('admin.invitePending')}
                          </span>
                          {!item.usedAt && (
                            <button
                              type="button"
                              className="button danger"
                              onClick={() => void handleRevokeInvite(item.hash)}
                            >
                              <Trash2 size={13} aria-hidden="true" /> {t('admin.inviteRevoke')}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="admin-section">
              <div className="admin-kpis">
                <div className="admin-card">
                  <div className="admin-kpi-num">{accounts.length}</div>
                  <div className="admin-row-meta">{t('admin.kpiAccounts')}</div>
                </div>
                <div className="admin-card">
                  <div className="admin-kpi-num">{fmtCount(totalNotes)}</div>
                  <div className="admin-row-meta">{t('admin.kpiNotes')}</div>
                </div>
                <div className="admin-card">
                  <div className="admin-kpi-num">{data?.spaces?.count ?? 0}</div>
                  <div className="admin-row-meta">{t('admin.kpiSpaces')}</div>
                </div>
                <div className="admin-card">
                  <div className="admin-kpi-num">{totalSessions}</div>
                  <div className="admin-row-meta">{t('admin.kpiSessions')}</div>
                </div>
              </div>

              <div className="admin-card">
                <div className="admin-header-top">
                  <div>
                    <h2 className="admin-card-title">{t('admin.accountsTitle')}</h2>
                    <p className="admin-card-sub">{t('admin.accountsSub')}</p>
                  </div>
                  <Segmented
                    name="admin-account-sort"
                    label={t('admin.accountsTitle')}
                    value={accountSort}
                    options={[
                      { id: 'recent', text: t('admin.sortRecent') },
                      { id: 'storage', text: t('admin.sortStorage') },
                      { id: 'notes', text: t('admin.sortNotes') },
                      { id: 'sessions', text: t('admin.sortSessions') },
                    ]}
                    onChange={setAccountSort}
                  />
                </div>
                {sortedAccounts.length === 0 ? (
                  <p className="admin-empty">{t('admin.accountsEmpty')}</p>
                ) : (
                  <div className="admin-list">
                    {sortedAccounts.map((item) => (
                      <div className="admin-list-row" key={item.id}>
                        <div className="admin-row-main">
                          <span className="admin-row-title">{item.name}</span>
                          <span className="admin-row-meta">
                            {t('admin.accountMeta', {
                              email: item.email,
                              notes: item.notes,
                              size: fmtBytes(item.blobBytes),
                              sessions: item.sessions,
                            })}
                          </span>
                        </div>
                        <div className="admin-row-actions">
                          {item.sessions > 0 && item.email !== data?.adminEmail && (
                            <button
                              type="button"
                              className="button danger"
                              onClick={() => void handleRevokeSessions(item.id)}
                            >
                              <UserX size={13} aria-hidden="true" /> {t('admin.revokeSessions')}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
