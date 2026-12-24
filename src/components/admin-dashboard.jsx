import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  Copy,
  FileJson,
  LogOut,
  RefreshCw,
  Shield,
  Trash2,
  TriangleAlert,
  UserX,
} from 'lucide-react'
import { toast } from 'sonner'
import { adminStatus, daysSince, inviteState, quotas, serverDate } from '../admin-status.js'
import { currentLanguage, t } from '../i18n.js'
import { Segmented, Switch } from './controls.jsx'
import { ConfirmDialog, Modal } from './dialogs.jsx'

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

const fmtDate = (value) => {
  const date = serverDate(value)
  if (!date) return ''
  return new Intl.DateTimeFormat(currentLanguage(), {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date)
}

const fmtLimit = (value, unit) => (unit === 'bytes' ? fmtBytes(value) : fmtCount(value))
const plural = (count, one, many) => (count === 1 ? t(one) : t(many, { count: fmtCount(count) }))

function QuotaCard({ quota, title }) {
  const { id, used, limit, unit, pct, state } = quota
  return (
    <div className="admin-card">
      {title && <h2 className="admin-card-title">{title}</h2>}
      <div className="admin-metric-head">
        <span className="admin-metric-label">{t(`admin.${id}`)}</span>
        <span className="admin-metric-pct" data-state={state}>
          {fmtPct(pct)}
        </span>
      </div>
      <div className="admin-metric-value">{fmtLimit(used, unit)}</div>
      <div className="admin-bar">
        <span
          className="admin-bar-fill"
          data-state={state}
          style={{ width: `${Math.min(100, pct)}%` }}
        />
      </div>
      <div className="admin-metric-sub">
        <span>{t('admin.freeLeft', { value: fmtLimit(Math.max(0, limit - used), unit) })}</span>
        <span>{t('admin.cap', { value: fmtLimit(limit, unit) })}</span>
      </div>
    </div>
  )
}

function NearestQuota({ data }) {
  const [nearest] = quotas(data)
  if (!nearest) return null
  return (
    <section className="admin-section" aria-label={t('admin.quotaTitle')}>
      <QuotaCard quota={nearest} title={t('admin.quotaTitle')} />
      {!data.cloudflare && <p className="admin-hint">{t('admin.quotaIncomplete')}</p>}
    </section>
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

function TechnicalDetails({ data, busy, onSettings, onCopy }) {
  const { r2, d1, limits, settings, telemetry, accounts, cloudflare: cf } = data
  const sum = (key) => accounts.reduce((total, item) => total + item[key], 0)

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

  const copyDiagnostic = () => {
    const diagnostic = {
      generatedAt: data.generatedAt,
      r2,
      d1,
      spaces: data.spaces,
      limits,
      settings,
      counts: {
        accounts: accounts.length,
        notes: sum('notes'),
        sessions: sum('sessions'),
        pendingInvites: data.invites.filter((item) => !item.usedAt).length,
      },
      telemetry,
      cloudflare: cf,
      cloudflareStatus: data.cloudflareStatus,
    }
    onCopy(JSON.stringify(diagnostic, null, 2), t('admin.diagnosticCopied'))
  }

  return (
    <details className="admin-details">
      <summary>
        <ChevronRight size={16} aria-hidden="true" />
        <span>
          <strong>{t('admin.details')}</strong>
          <small>{t('admin.detailsHint')}</small>
        </span>
      </summary>
      <div className="admin-section">
        <div className="admin-kpis">
          {[
            ['admin.kpiNotes', sum('notes')],
            ['admin.kpiSpaces', data.spaces?.count ?? 0],
            ['admin.kpiSessions', sum('sessions')],
          ].map(([key, value]) => (
            <div className="admin-card" key={key}>
              <div className="admin-kpi-num">{fmtCount(value)}</div>
              <div className="admin-row-meta">{t(key)}</div>
            </div>
          ))}
        </div>

        <h2 className="admin-card-title">{t('admin.quotasTitle')}</h2>
        <div className="admin-quota-grid">
          {quotas(data).map((quota) => (
            <QuotaCard key={quota.id} quota={quota} />
          ))}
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
        </div>

        <div className="admin-card">
          <h2 className="admin-card-title">{t('admin.controlsTitle')}</h2>
          <p className="admin-card-sub">{t('admin.controlsSub')}</p>
          {telemetry?.burstRatio >= 0.3 && (
            <p className="admin-hint">
              {t('admin.telemetryBurstHint', { pct: Math.round(telemetry.burstRatio * 100) })}
            </p>
          )}
          <fieldset className="admin-controls" disabled={busy}>
            <div className="admin-controls-list">
              <div className="admin-control-row admin-control-danger">
                <div>
                  <div className="admin-row-title">
                    <label htmlFor="admin-pause-signups">{t('admin.pauseSignups')}</label>{' '}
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
                  onChange={(checked) => onSettings({ signupsPaused: checked })}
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
                  onChange={(val) => onSettings({ syncDebounceMs: Number(val) })}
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
                  onChange={(val) => onSettings({ syncPollMs: Number(val) })}
                />
              </div>
            </div>
          </fieldset>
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
                {['active', 'reads', 'sharedWrites', 'conflicts', 'denied', 'slow', 'failures'].map(
                  (key) => (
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
                  ),
                )}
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
                        <span>{caption}</span>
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
        <button type="button" className="button admin-more" onClick={copyDiagnostic}>
          <FileJson size={13} aria-hidden="true" /> {t('admin.copyDiagnostic')}
        </button>
      </div>
    </details>
  )
}

/** "hoje", "ontem", "há 5 dias"; a date when it was long ago. */
function lastSeenText(account, now) {
  const date = serverDate(account.lastSeenAt)
  if (!date) return t('admin.lastSeenUnknown')
  const days = daysSince(date, now)
  if (days > 30)
    return new Intl.DateTimeFormat(currentLanguage(), { dateStyle: 'short' }).format(date)
  return new Intl.RelativeTimeFormat(currentLanguage(), { numeric: 'auto' }).format(-days, 'day')
}

function inviteText(invite, now) {
  const { state, days } = inviteState(invite, now)
  if (state === 'expired') return t('admin.inviteExpired', { date: fmtDate(invite.expiresAt) })
  if (days === null) return t('admin.inviteNoDeadline')
  if (days === 0) return t('admin.inviteExpiresSoon')
  return days === 1 ? t('admin.inviteExpiresDay') : t('admin.inviteExpiresDays', { days })
}

const STATE_ICONS = {
  ok: CircleCheck,
  warn: TriangleAlert,
  danger: CircleAlert,
  incomplete: CircleHelp,
}

function StatusCard({ data, now, busy, onResume }) {
  const { state, alerts } = adminStatus(data, now)
  const Icon = STATE_ICONS[state]
  const time = fmtDate(data.generatedAt)
  return (
    <section className="admin-card admin-status" data-state={state} aria-label={t('admin.title')}>
      <h2 className="admin-status-title">
        <Icon size={20} aria-hidden="true" /> {t(`admin.state.${state}`)}
      </h2>
      {alerts.length > 0 && (
        <ul className="admin-alerts">
          {alerts.map((alert) => (
            <li key={alert.quota ?? alert.id} data-state={alert.state}>
              <span>
                {t(`admin.alert.${alert.id}`, {
                  errors: fmtCount(alert.errors),
                  requests: fmtCount(alert.requests),
                  name: alert.quota ? t(`admin.${alert.quota}`) : '',
                  pct: fmtPct(alert.pct ?? 0),
                })}
              </span>
              {alert.id === 'signupsPaused' && (
                <button type="button" className="button" disabled={busy} onClick={onResume}>
                  {t('admin.resumeSignups')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="admin-hint">
        {t(state === 'ok' ? 'admin.stateOkHint' : 'admin.stateHint', { time })}
      </p>
    </section>
  )
}

/** Removal cannot be undone: it asks for the person's e-mail before the button works. */
function DeleteAccountDialog({ account, onDelete, onClose }) {
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef(null)
  const matches = typed.trim().toLowerCase() === account.email.toLowerCase()
  return (
    <Modal
      label={t('admin.deleteTitle', { name: account.name })}
      className="conflict prompt-dialog admin-delete"
      onEscape={() => !busy && onClose()}
      focusables={(dialog) => [input.current, ...dialog.querySelectorAll('button:not(:disabled)')]}
    >
      <h2>{t('admin.deleteTitle', { name: account.name })}</h2>
      <p>{t('admin.deleteText')}</p>
      {account.ownedSpaces > 0 && (
        <p className="admin-delete-spaces">
          {plural(account.ownedSpaces, 'admin.deleteSpace', 'admin.deleteSpaces')}{' '}
          {account.sharedSpaces > 0 &&
            plural(account.sharedSpaces, 'admin.deleteSharedOne', 'admin.deleteShared')}
        </p>
      )}
      <form
        onSubmit={async (event) => {
          event.preventDefault()
          if (!matches || busy) return
          setBusy(true)
          await onDelete()
        }}
      >
        <label>
          {t('admin.deleteTyping', { email: account.email })}
          <input
            ref={input}
            autoFocus
            type="text"
            inputMode="email"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={typed}
            readOnly={busy}
            onChange={(event) => setTyped(event.target.value)}
          />
        </label>
        <button type="button" disabled={busy} onClick={onClose}>
          {t('dialog.cancel')}
        </button>
        <button type="submit" className="admin-delete-yes" disabled={!matches || busy}>
          {t(busy ? 'admin.deleting' : 'admin.deleteAccount')}
        </button>
      </form>
    </Modal>
  )
}

const PEOPLE_SHOWN = 8
const time = (text) => serverDate(text)?.getTime() ?? 0
const SORTS = {
  seen: (a, b) => time(b.lastSeenAt) - time(a.lastSeenAt),
  recent: (a, b) => time(b.createdAt) - time(a.createdAt),
  storage: (a, b) => b.blobBytes - a.blobBytes,
  notes: (a, b) => b.notes - a.notes,
  sessions: (a, b) => b.sessions - a.sessions,
}

function PeopleCard({ accounts, adminEmail, now, busy, onRevoke, onDelete }) {
  const [sort, setSort] = useState('seen')
  const [all, setAll] = useState(false)
  const sorted = useMemo(() => [...accounts].sort(SORTS[sort]), [accounts, sort])
  return (
    <section className="admin-card" aria-labelledby="admin-people">
      <div className="admin-header-top">
        <div>
          <h2 className="admin-card-title" id="admin-people">
            {t('admin.accountsTitle')} <span className="admin-tab-count">{accounts.length}</span>
          </h2>
          <p className="admin-card-sub">{t('admin.accountsSub')}</p>
        </div>
        {accounts.length > 1 && (
          <select
            className="admin-input admin-select"
            aria-label={t('admin.sortLabel')}
            value={sort}
            onChange={(event) => setSort(event.target.value)}
          >
            <option value="seen">{t('admin.sortSeen')}</option>
            <option value="recent">{t('admin.sortRecent')}</option>
            <option value="storage">{t('admin.sortStorage')}</option>
            <option value="notes">{t('admin.sortNotes')}</option>
            <option value="sessions">{t('admin.sortSessions')}</option>
          </select>
        )}
      </div>
      {sorted.length === 0 ? (
        <p className="admin-empty">{t('admin.accountsEmpty')}</p>
      ) : (
        <ul className="admin-list">
          {(all ? sorted : sorted.slice(0, PEOPLE_SHOWN)).map((item) => {
            const own = item.email === adminEmail
            return (
              <li className="admin-list-row" key={item.id}>
                <div className="admin-row-main">
                  <span className="admin-row-title">
                    {item.name}{' '}
                    {(own || item.admin) && (
                      <span className="admin-pill">{t(own ? 'admin.you' : 'admin.isAdmin')}</span>
                    )}
                  </span>
                  <span className="admin-row-meta">{item.email}</span>
                  <span className="admin-row-meta" title={fmtDate(item.lastSeenAt)}>
                    {t('admin.lastSeen', { when: lastSeenText(item, now) })}
                  </span>
                  <span className="admin-row-meta">
                    {t('admin.accountUsage', {
                      notes: plural(item.notes, 'admin.noteCount', 'admin.notesCount'),
                      size: fmtBytes(item.blobBytes),
                      sessions: plural(item.sessions, 'admin.sessionCount', 'admin.sessionsCount'),
                    })}
                  </span>
                </div>
                {!own && (
                  <div className="admin-row-actions">
                    {item.sessions > 0 && (
                      <button
                        type="button"
                        className="button"
                        disabled={busy}
                        onClick={() => onRevoke(item)}
                      >
                        <LogOut size={13} aria-hidden="true" /> {t('admin.revokeSessions')}
                      </button>
                    )}
                    {!item.admin && (
                      <button
                        type="button"
                        className="button danger"
                        disabled={busy}
                        onClick={() => onDelete(item)}
                      >
                        <UserX size={13} aria-hidden="true" /> {t('admin.deleteAccount')}
                      </button>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {!all && sorted.length > PEOPLE_SHOWN && (
        <button type="button" className="button admin-more" onClick={() => setAll(true)}>
          {t('admin.accountsAll', { count: sorted.length })}
        </button>
      )}
      <p className="admin-hint">{t('admin.lastSeenHint')}</p>
    </section>
  )
}

function InvitesCard({ invites, generated, now, busy, onGenerate, onCopy, onReplace, onRevoke }) {
  const [label, setLabel] = useState('')
  const used = invites.filter((item) => item.usedAt)
  const open = invites.filter((item) => !item.usedAt)
  return (
    <section className="admin-card" aria-labelledby="admin-invites">
      <h2 className="admin-card-title" id="admin-invites">
        {t('admin.inviteNewTitle')} <span className="admin-tab-count">{open.length}</span>
      </h2>
      <p className="admin-card-sub">{t('admin.inviteNewSub')}</p>
      <form
        className="admin-invite-form"
        onSubmit={async (event) => {
          event.preventDefault()
          if (await onGenerate(label)) setLabel('')
        }}
      >
        <input
          type="text"
          className="admin-input"
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          aria-label={t('admin.inviteLabelPlaceholder')}
          placeholder={t('admin.inviteLabelPlaceholder')}
          maxLength={80}
        />
        <button type="submit" className="button primary" disabled={busy}>
          {t(busy === 'invite' ? 'admin.inviteGenerating' : 'admin.inviteGenerate')}
        </button>
      </form>

      {generated && (
        <div className="admin-generated" role="status">
          <div>
            <div className="admin-row-meta">
              {t('admin.inviteOnce', { label: generated.label || t('admin.inviteNoLabel') })}
            </div>
            <div className="admin-code">{generated.code}</div>
          </div>
          <div className="admin-row-actions">
            <button
              type="button"
              className="button"
              onClick={() => onCopy(generated.code, t('admin.inviteCopied'))}
            >
              <Copy size={13} aria-hidden="true" /> {t('admin.inviteCopyCode')}
            </button>
            <button
              type="button"
              className="button primary"
              onClick={() =>
                onCopy(
                  t('admin.inviteMessageTemplate', {
                    code: generated.code,
                    date: fmtDate(generated.expiresAt),
                  }),
                  t('admin.inviteMessageCopied'),
                )
              }
            >
              {t('admin.inviteCopyMessage')}
            </button>
          </div>
        </div>
      )}

      {open.length === 0 ? (
        <p className="admin-empty">{t('admin.inviteEmpty')}</p>
      ) : (
        <ul className="admin-list">
          {open.map((item) => {
            const { state, days } = inviteState(item, now)
            return (
              <li className="admin-list-row" key={item.hash}>
                <div className="admin-row-main">
                  <span className="admin-row-title">{item.label || t('admin.inviteNoLabel')}</span>
                  <span
                    className="admin-row-meta admin-deadline"
                    data-state={
                      state === 'expired'
                        ? 'danger'
                        : days !== null && days <= 1
                          ? 'warn'
                          : undefined
                    }
                  >
                    {inviteText(item, now)}
                  </span>
                  <span className="admin-row-meta">
                    {t('admin.inviteCreated', { date: fmtDate(item.createdAt) })}
                  </span>
                </div>
                <div className="admin-row-actions">
                  <button
                    type="button"
                    className="button"
                    disabled={busy}
                    onClick={() => onReplace(item, state)}
                  >
                    <RefreshCw size={13} aria-hidden="true" /> {t('admin.inviteReplace')}
                  </button>
                  <button
                    type="button"
                    className="button danger"
                    disabled={busy}
                    onClick={() => onRevoke(item.hash)}
                  >
                    <Trash2 size={13} aria-hidden="true" /> {t('admin.inviteRevoke')}
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {used.length > 0 && (
        <details className="admin-used">
          <summary>
            <ChevronRight size={14} aria-hidden="true" />
            {t('admin.inviteUsedList', { count: used.length })}
          </summary>
          <ul className="admin-list">
            {used.map((item) => (
              <li className="admin-list-row" key={item.hash}>
                <div className="admin-row-main">
                  <span className="admin-row-title">{item.label || t('admin.inviteNoLabel')}</span>
                  <span className="admin-row-meta">
                    {t('admin.inviteUsedBy', { email: item.usedBy })} · {fmtDate(item.usedAt)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

export function AdminDashboard({ client }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  // What is being sent now; the buttons wait for it.
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [generated, setGenerated] = useState(null)
  const [dialog, setDialog] = useState(null)
  const opener = useRef(null)
  // The parent makes a new client on every render: only having one or not matters here.
  const api = useRef(client)
  useEffect(() => {
    api.current = client
  })
  const ready = Boolean(client)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setData(await api.current.overview())
      setError('')
    } catch (err) {
      setError(err?.code === 'forbidden' ? 'admin.forbidden' : 'admin.loadError')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (ready) void load()
  }, [ready, load])

  /** Runs one action, then shows what the server has now. Returns whether it worked. */
  const act = async (name, action, { done, failed = 'admin.actionError' } = {}) => {
    if (busy) return false
    setBusy(name)
    let worked = true
    try {
      await action(api.current)
      if (done) toast.success(done)
    } catch {
      worked = false
      toast.error(t(failed))
    }
    await load()
    setBusy('')
    return worked
  }

  const ask = (value) => {
    opener.current = document.activeElement
    setDialog(value)
  }
  const closeDialog = () => {
    setDialog(null)
    // The button may be gone with its row.
    requestAnimationFrame(() => opener.current?.isConnected && opener.current.focus())
  }

  const copyText = async (text, message) => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success(message)
    } catch {
      toast.error(t('admin.copyError'))
    }
  }

  const generate = (label) =>
    act('invite', async (admin) => setGenerated(await admin.createInvite(label)))
  const replace = (item) =>
    act('invite', async (admin) => setGenerated(await admin.replaceInvite(item.hash)))
  const saveSettings = (patch) =>
    act(
      'settings',
      async (admin) => {
        const { settings } = await admin.updateSettings(patch)
        setData((prev) => ({ ...prev, settings }))
      },
      { done: t('admin.settingsSaved') },
    )

  const now = Date.parse(data?.generatedAt) || Date.now()

  return (
    <div className="admin-page">
      <div className="admin-scroll">
        <div className="admin-content">
          <header className="admin-header">
            <div className="admin-header-top">
              <div className="admin-title-row">
                <Shield size={22} className="admin-title-icon" aria-hidden="true" />
                <h1>{t('admin.title')}</h1>
              </div>
              <button
                type="button"
                className="button"
                onClick={() => void load()}
                disabled={loading || !ready}
              >
                <RefreshCw size={13} aria-hidden="true" /> {t('admin.refresh')}
              </button>
            </div>
            {data?.adminEmail && (
              <p className="admin-subtitle">{t('admin.subtitle', { email: data.adminEmail })}</p>
            )}
          </header>

          {loading && !data && !error && (
            <p className="admin-empty" role="status">
              {t('admin.loading')}
            </p>
          )}
          {error && (
            <div className="admin-alert" data-state="danger" role="alert">
              {data && error === 'admin.loadError'
                ? t('admin.staleError', { time: fmtDate(data.generatedAt) })
                : t(error)}
            </div>
          )}
          {data && (
            <>
              <StatusCard
                data={data}
                now={now}
                busy={Boolean(busy)}
                onResume={() => void saveSettings({ signupsPaused: false })}
              />
              <PeopleCard
                accounts={data.accounts}
                adminEmail={data.adminEmail}
                now={now}
                busy={Boolean(busy)}
                onRevoke={(account) => ask({ kind: 'sessions', account })}
                onDelete={(account) => ask({ kind: 'delete', account })}
              />
              <InvitesCard
                invites={data.invites}
                generated={generated}
                now={now}
                busy={busy}
                onGenerate={generate}
                onCopy={(text, message) => void copyText(text, message)}
                onReplace={(item, state) =>
                  state === 'expired' ? void replace(item) : ask({ kind: 'replace', invite: item })
                }
                onRevoke={(hash) =>
                  void act('invite', (admin) => admin.revokeInvite(hash), {
                    done: t('admin.inviteRevoked'),
                  })
                }
              />
              <NearestQuota data={data} />
              <TechnicalDetails
                data={data}
                busy={Boolean(busy)}
                onSettings={(patch) => void saveSettings(patch)}
                onCopy={(text, message) => void copyText(text, message)}
              />
            </>
          )}
        </div>
      </div>
      {dialog?.kind === 'sessions' && (
        <ConfirmDialog
          message={t('admin.revokeConfirm', { name: dialog.account.name })}
          confirmLabel={t('admin.revokeSessions')}
          onAnswer={(yes) => {
            closeDialog()
            if (yes)
              void act('sessions', (admin) => admin.revokeAccountSessions(dialog.account.id), {
                done: t('admin.sessionsRevoked'),
              })
          }}
        />
      )}
      {dialog?.kind === 'replace' && (
        <ConfirmDialog
          message={t('admin.inviteReplaceConfirm', {
            label: dialog.invite.label || t('admin.inviteNoLabel'),
          })}
          confirmLabel={t('admin.inviteReplaceYes')}
          onAnswer={(yes) => {
            closeDialog()
            if (yes) void replace(dialog.invite)
          }}
        />
      )}
      {dialog?.kind === 'delete' && (
        <DeleteAccountDialog
          account={dialog.account}
          onClose={closeDialog}
          onDelete={async () => {
            await act('delete', (admin) => admin.deleteAccount(dialog.account.id), {
              done: t('admin.accountDeleted', { name: dialog.account.name }),
              failed: 'admin.deleteError',
            })
            closeDialog()
          }}
        />
      )}
    </div>
  )
}
