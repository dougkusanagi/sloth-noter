import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Ellipsis,
  Flag,
  Hand,
  Hash,
  ImagePlus,
  Leaf,
  Lightbulb,
  Plane,
  Search,
  Shuffle,
  Smile,
  SmilePlus,
  Trophy,
  Utensils,
} from 'lucide-react'
import { CoverPicker } from './cover-picker.jsx'
import { noteCover } from '../note-cover.js'
import { noteIcon, noteTitleImage } from '../note-icon.js'
import { importImage } from '../images.js'
import { friendlyError } from '../errors.js'
import { emojiLocale, randomEmoji, resolveEmojiData } from '../emoji-data.js'
import { COVER_GALLERY } from '../cover-gallery.js'
import { currentLanguage, t } from '../i18n.js'

/** Closes a popover on Escape or on a click outside it, and gives focus back to its button. */
function usePopover(open, onClose, panel, trigger) {
  useEffect(() => {
    if (!open) return undefined
    const away = (event) => {
      if (panel.current?.contains(event.target) || trigger.current?.contains(event.target)) return
      onClose(false)
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open, onClose, panel, trigger])
  return (event) => {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    onClose(true)
  }
}

function NoteMenu({ actions, onClose }) {
  const menu = useRef(null)
  useEffect(() => {
    menu.current?.querySelector('button')?.focus()
  }, [])
  return (
    <div
      ref={menu}
      className="note-header-menu"
      role="menu"
      aria-label={t('noteHeader.menu')}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
        event.preventDefault()
        const items = [...menu.current.querySelectorAll('button')]
        const at = items.indexOf(document.activeElement)
        const step = event.key === 'ArrowDown' ? 1 : -1
        items[(at + step + items.length) % items.length]?.focus()
      }}
    >
      {actions.map((action, index) =>
        action === '-' ? (
          <hr key={`separator-${index}`} />
        ) : (
          <button
            key={action.id}
            type="button"
            role="menuitem"
            onClick={() => {
              onClose(!action.opensPanel)
              action.run()
            }}
          >
            <action.icon size={15} aria-hidden="true" />
            {action.label}
          </button>
        ),
      )}
    </div>
  )
}

function CoverPanel({ images, invoke, selected, onApply }) {
  const [tab, setTab] = useState('gallery')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  async function choose(item) {
    if (busy) return
    const name = `capa-${item.id}.webp`
    // A gallery image already in the library is reused, not imported again.
    const existing = images.find((image) => image.name === name)
    if (existing) return onApply({ src: existing.src, name })
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`/covers/${item.id}.webp`)
      if (!response.ok) throw new Error(t('cover.unavailable'))
      const file = new File([await response.blob()], name, { type: 'image/webp' })
      const src = await importImage(file, invoke)
      if (mounted.current) onApply({ src, name }, true)
    } catch (cause) {
      if (mounted.current) setError(t('images.importFailed', { error: friendlyError(cause) }))
    } finally {
      if (mounted.current) setBusy(false)
    }
  }
  const all = COVER_GALLERY.flatMap((group) => group.items)
  return (
    <>
      <div className="note-popover-head">
        <div role="tablist" aria-label={t('cover.title')}>
          {['gallery', 'upload'].map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
            >
              {t(id === 'gallery' ? 'cover.gallery' : 'cover.upload')}
            </button>
          ))}
        </div>
        <div className="note-popover-actions">
          <button
            type="button"
            disabled={busy}
            onClick={() => choose(all[Math.floor(Math.random() * all.length)])}
          >
            <Shuffle size={14} aria-hidden="true" />
            {t('noteHeader.random')}
          </button>
          {selected && (
            <button type="button" disabled={busy} onClick={() => onApply(null)}>
              {t('noteHeader.remove')}
            </button>
          )}
        </div>
      </div>
      {busy && (
        <p className="note-popover-status" role="status">
          {t('cover.importing')}
        </p>
      )}
      {error && (
        <p className="note-popover-status" role="alert">
          {error}
        </p>
      )}
      {tab === 'gallery' ? (
        <div className="cover-gallery" role="tabpanel">
          {COVER_GALLERY.map((group) => (
            <section key={group.id} aria-label={t(group.label)}>
              <h3>{t(group.label)}</h3>
              <div className="cover-gallery-grid">
                {group.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={busy}
                    aria-label={t(item.label)}
                    title={t(item.label)}
                    onClick={() => choose(item)}
                  >
                    <img src={`/covers/${item.id}.webp`} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div role="tabpanel" className="cover-upload">
          <CoverPicker images={images} invoke={invoke} onApply={onApply} hideRemove />
        </div>
      )}
    </>
  )
}

const CATEGORY_ICONS = {
  0: Smile,
  1: Hand,
  3: Leaf,
  4: Utensils,
  5: Plane,
  6: Trophy,
  7: Lightbulb,
  8: Hash,
  9: Flag,
}

const normalizeSearch = (text) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

function IconPanel({ icon, titleImage, images, invoke, onApply }) {
  const language = currentLanguage()
  const [tab, setTab] = useState(titleImage && !icon ? 'image' : 'emoji')
  const hasAny = Boolean(icon || titleImage)
  const locale = emojiLocale(language)
  const [data, setData] = useState(null)
  const [query, setQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState(0)
  const viewportRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    resolveEmojiData(locale).then((resolved) => {
      if (!cancelled) setData(resolved)
    })
    return () => {
      cancelled = true
    }
  }, [locale])

  const trimmed = query.trim()
  const searching = trimmed.length > 0

  const shownEmojis = useMemo(() => {
    if (!data) return []
    if (searching) {
      const needle = normalizeSearch(trimmed)
      return data.emojis.filter(
        (item) =>
          normalizeSearch(item.label).includes(needle) ||
          item.tags.some((tag) => normalizeSearch(tag).includes(needle)),
      )
    }
    return data.emojis.filter((item) => item.category === activeCategory)
  }, [data, searching, trimmed, activeCategory])

  const activeCategoryLabel = useMemo(
    () => data?.categories.find((cat) => cat.index === activeCategory)?.label ?? '',
    [data, activeCategory],
  )

  function selectCategory(index) {
    setActiveCategory(index)
    if (query) setQuery('')
    viewportRef.current?.scrollTo({ top: 0 })
  }

  return (
    <>
      <div className="note-popover-head">
        <div role="tablist" aria-label={t('noteHeader.icon')}>
          {['emoji', 'image'].map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
            >
              {t(id === 'emoji' ? 'noteHeader.emoji' : 'noteHeader.image')}
            </button>
          ))}
        </div>
        <div className="note-popover-actions">
          {tab === 'emoji' && (
            <button type="button" onClick={() => randomEmoji(language).then((e) => onApply(e))}>
              <Shuffle size={14} aria-hidden="true" />
              {t('noteHeader.random')}
            </button>
          )}
          {hasAny && (
            <button type="button" onClick={() => onApply(null)}>
              {t('noteHeader.remove')}
            </button>
          )}
        </div>
      </div>
      {tab === 'emoji' ? (
        <div className="emoji-picker">
          <label className="emoji-picker-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label={t('noteHeader.searchEmoji')}
              placeholder={t('noteHeader.searchEmoji')}
            />
          </label>
          {data && (
            <div className="emoji-picker-tabs" role="tablist" aria-label={t('noteHeader.emoji')}>
              {data.categories.map((category) => {
                const Icon = CATEGORY_ICONS[category.index] ?? Smile
                const selected = !searching && activeCategory === category.index
                return (
                  <button
                    key={category.index}
                    type="button"
                    role="tab"
                    className="emoji-picker-tab"
                    aria-selected={selected}
                    title={category.label}
                    aria-label={category.label}
                    onClick={() => selectCategory(category.index)}
                  >
                    <Icon size={15} aria-hidden="true" />
                  </button>
                )
              })}
            </div>
          )}
          <div ref={viewportRef} className="emoji-picker-viewport" role="tabpanel">
            {!data ? (
              <div className="emoji-picker-note">{t('noteHeader.loadingEmoji')}</div>
            ) : shownEmojis.length === 0 ? (
              <div className="emoji-picker-note">{t('noteHeader.noEmoji')}</div>
            ) : (
              <div className="emoji-picker-list">
                {!searching && activeCategoryLabel && (
                  <div className="emoji-picker-category">{activeCategoryLabel}</div>
                )}
                <div className="emoji-picker-grid">
                  {shownEmojis.map((item) => (
                    <button
                      key={item.emoji}
                      type="button"
                      className="emoji-picker-emoji"
                      title={item.label}
                      aria-label={item.label}
                      onClick={() => onApply(item.emoji)}
                    >
                      {item.emoji}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div role="tabpanel" className="cover-upload">
          <CoverPicker
            images={images}
            invoke={invoke}
            selected={titleImage?.src}
            onApply={(image, imported) => onApply(image, imported)}
            hideRemove
          />
        </div>
      )}
    </>
  )
}

/**
 * The top of a note in Padrão: the note menu (cover, icon, task note…) and, on hover, the
 * "Adicionar ícone" and "Adicionar capa" buttons. Leitura keeps the same space, without controls.
 */
export function NoteHeader({
  body,
  readOnly,
  images,
  invoke,
  actions,
  panel,
  onPanel,
  onCover,
  onIcon,
}) {
  const icon = useMemo(() => noteIcon(body), [body])
  const titleImage = useMemo(() => noteTitleImage(body), [body])
  const cover = useMemo(() => noteCover(body)?.url ?? null, [body])
  const popover = useRef(null)
  const triggers = { menu: useRef(null), icon: useRef(null), cover: useRef(null) }
  const anchor = useRef(null)
  const close = (restore) => {
    const trigger = triggers[panel]?.current ?? triggers.menu.current
    onPanel(null)
    if (restore) requestAnimationFrame(() => trigger?.focus())
  }
  const escape = usePopover(Boolean(panel), close, popover, anchor)
  if (readOnly) return <div className="note-header" aria-hidden="true" />
  const toggle = (name) => onPanel(panel === name ? null : name)
  return (
    <div className="note-header" data-open={panel ? '' : undefined}>
      <div className="note-header-bar" ref={anchor}>
        <button
          ref={triggers.menu}
          type="button"
          className="note-header-button note-header-more"
          aria-label={t('noteHeader.menu')}
          title={t('noteHeader.menu')}
          aria-haspopup="menu"
          aria-expanded={panel === 'menu'}
          onClick={() => toggle('menu')}
        >
          <Ellipsis size={16} aria-hidden="true" />
        </button>
        {!icon && !titleImage && (
          <button
            ref={triggers.icon}
            type="button"
            className="note-header-button note-header-hint"
            aria-expanded={panel === 'icon'}
            onClick={() => toggle('icon')}
          >
            <SmilePlus size={15} aria-hidden="true" />
            {t('noteHeader.addIcon')}
          </button>
        )}
        {!cover && (
          <button
            ref={triggers.cover}
            type="button"
            className="note-header-button note-header-hint"
            aria-expanded={panel === 'cover'}
            onClick={() => toggle('cover')}
          >
            <ImagePlus size={15} aria-hidden="true" />
            {t('noteHeader.addCover')}
          </button>
        )}
      </div>
      {panel && (
        <div
          ref={popover}
          className={panel === 'menu' ? 'note-header-popover is-menu' : 'note-header-popover'}
          role={panel === 'menu' ? undefined : 'dialog'}
          aria-label={
            panel === 'icon'
              ? t('noteHeader.icon')
              : panel === 'cover'
                ? t('cover.title')
                : undefined
          }
          onKeyDown={escape}
        >
          {panel === 'menu' && <NoteMenu actions={actions} onClose={close} />}
          {panel === 'icon' && (
            <IconPanel
              icon={icon}
              titleImage={titleImage}
              images={images}
              invoke={invoke}
              onApply={(nextIcon, imported) => {
                onIcon(nextIcon, imported)
                close(false)
              }}
            />
          )}
          {panel === 'cover' && (
            <CoverPanel
              images={images}
              invoke={invoke}
              selected={cover}
              onApply={(image, imported) => {
                onCover(image, imported)
                close(false)
              }}
            />
          )}
        </div>
      )}
    </div>
  )
}
