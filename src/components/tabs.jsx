import { createPortal } from 'react-dom'
import { shortcutKeys } from '../shortcut-registry.js'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Copy,
  FileText,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react'
import { moveTab, togglePinnedTab } from '../tabs.js'
import { t } from '../i18n.js'
import { displayName } from '../note-title.js'
import { noteTitleImage } from '../note-icon.js'
import { NoteTitleThumb } from './note-media.jsx'
import { Shortcut } from './main-menu.jsx'
import { ShortcutButton } from './shortcut-button.jsx'
import { noteTasks } from '../tasks.js'

/**
 * Tab strip behaviour: drag to reorder, context menu, keeping the active tab in view.
 * Returns the two pieces of markup so the strip can live in the header while the
 * context menu sits outside it.
 */
export function useTabs({
  data,
  current,
  commit,
  tabsVisible,
  previewId,
  imageVersion = 0,
  leadingTab = null,
  leadingTabs = null,
  open,
  keep,
  rename,
  copyPath,
  close,
  trash,
  complete,
  reopen,
  create,
  split,
}) {
  const [tabMenu, setTabMenu] = useState(null)
  const [overflow, setOverflow] = useState({ left: false, right: false })
  const [overflowMenu, setOverflowMenu] = useState(null)
  const [tabFilter, setTabFilter] = useState('')
  const [draggingTab, setDraggingTab] = useState(null)
  const [tabDropIndex, setTabDropIndex] = useState(null)
  const tabDrag = useRef(null)
  const suppressTabClick = useRef(false)
  const tabListRef = useRef(null)
  const activeTabRef = useRef(null)
  const tabMenuFirst = useRef(null)
  const overflowFilterRef = useRef(null)
  const extraTabs = (leadingTabs ?? (leadingTab ? [leadingTab] : [])).filter((tab) => tab?.open)
  const anyExtraActive = extraTabs.some((tab) => tab.active)
  const extraTabsKey = extraTabs
    .map((tab) => `${tab.id ?? tab.label}:${tab.active ? 1 : 0}`)
    .join('|')
  function startTabDrag(event, id) {
    if (event.button !== 0) return
    suppressTabClick.current = false
    tabDrag.current = { id, x: event.clientX, index: null, split: false }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function moveTabDrag(event) {
    const drag = tabDrag.current
    if (!drag) return
    const listBounds = tabListRef.current.getBoundingClientRect()
    if (event.clientY > listBounds.bottom + 30) {
      drag.split = true
      suppressTabClick.current = true
      setDraggingTab(drag.id)
      setTabDropIndex(null)
      return
    }
    drag.split = false
    if (!drag || (drag.index === null && Math.abs(event.clientX - drag.x) < 6)) return
    suppressTabClick.current = true
    setDraggingTab(drag.id)
    setTabMenu(null)
    const list = tabListRef.current
    const box = list.getBoundingClientRect()
    if (event.clientX < box.left + 24) list.scrollLeft -= 16
    if (event.clientX > box.right - 24) list.scrollLeft += 16
    const tabs = [...list.querySelectorAll('[data-tab-id]')].filter(
      (tab) => tab.dataset.tabId !== drag.id,
    )
    let index = tabs.findIndex((tab) => {
      const rect = tab.getBoundingClientRect()
      return event.clientX < rect.left + rect.width / 2
    })
    if (index < 0) index = tabs.length
    const next = moveTab(current.current, drag.id, index)
    drag.index = next.openIds.indexOf(drag.id)
    setTabDropIndex(drag.index)
  }
  function endTabDrag(event, cancelled = false) {
    const drag = tabDrag.current
    tabDrag.current = null
    setDraggingTab(null)
    setTabDropIndex(null)
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId)
    if (
      !cancelled &&
      drag?.split &&
      document.elementFromPoint(event.clientX, event.clientY)?.closest('.editor-shell')
    ) {
      split(drag.id)
    } else if (!cancelled && drag?.index !== null && drag?.index !== undefined) {
      const next = moveTab(current.current, drag.id, drag.index)
      if (next !== current.current) commit(next)
    }
  }
  function openTabMenu(event, id) {
    event.preventDefault()
    event.stopPropagation()
    setTabMenu({
      id,
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - 230)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - 320)),
    })
  }
  function runTabMenu(action) {
    const menu = tabMenu
    if (!menu || !current.current.notes.some((note) => note.id === menu.id)) return
    setTabMenu(null)
    if (action === 'open') open(menu.id)
    if (action === 'split') split(menu.id)
    if (action === 'rename') rename(menu.id)
    if (action === 'copyPath') copyPath?.(menu.id)
    if (action === 'pin') {
      keep(menu.id)
      commit(togglePinnedTab(current.current, menu.id))
    }
    if (action === 'left' || action === 'right') {
      commit(
        moveTab(
          current.current,
          menu.id,
          current.current.openIds.indexOf(menu.id) + (action === 'left' ? -1 : 1),
        ),
      )
    }
    if (action === 'close') close(menu.id)
    if (action === 'pin' || action === 'left' || action === 'right') {
      requestAnimationFrame(() => {
        ;[...(tabListRef.current?.querySelectorAll('[data-tab-id]') ?? [])]
          .find((tab) => tab.dataset.tabId === menu.id)
          ?.querySelector('.tab')
          ?.focus()
      })
    }
    if (action === 'trash') trash(menu.id)
    if (action === 'complete') complete(menu.id)
    if (action === 'reopen') reopen(menu.id)
  }
  const activeNoteName = data.notes.find((item) => item.id === data.activeId)?.name
  useEffect(() => {
    const list = tabListRef.current
    if (!list) return
    const showActiveTab = () => {
      const tab = activeTabRef.current
      if (!tab) return
      const listBox = list.getBoundingClientRect(),
        tabBox = tab.getBoundingClientRect()
      if (tabBox.left < listBox.left) list.scrollLeft += tabBox.left - listBox.left
      else if (tabBox.right > listBox.right) list.scrollLeft += tabBox.right - listBox.right
    }
    const updateOverflow = () => {
      const left = list.scrollLeft > 2
      const right = list.scrollLeft + list.clientWidth < list.scrollWidth - 2
      setOverflow((prev) => (prev.left === left && prev.right === right ? prev : { left, right }))
    }
    showActiveTab()
    updateOverflow()
    const observer = new ResizeObserver(() => {
      showActiveTab()
      updateOverflow()
    })
    observer.observe(list)
    list.addEventListener('scroll', updateOverflow, { passive: true })
    window.addEventListener('resize', updateOverflow)
    return () => {
      observer.disconnect()
      list.removeEventListener('scroll', updateOverflow)
      window.removeEventListener('resize', updateOverflow)
    }
  }, [data.activeId, activeNoteName, data.openIds, tabsVisible, extraTabsKey])
  useEffect(() => {
    if (!overflowMenu) return
    const onPointer = (event) => {
      if (
        !event.target.closest('.tabs-overflow-menu') &&
        !event.target.closest('.tab-overflow-btn')
      )
        setOverflowMenu(null)
    }
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOverflowMenu(null)
      }
    }
    document.addEventListener('pointerdown', onPointer, true)
    document.addEventListener('keydown', onKey, true)
    const frame = requestAnimationFrame(() => overflowFilterRef.current?.focus())
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('pointerdown', onPointer, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [overflowMenu])
  useEffect(() => {
    if (!tabMenu) return
    const onPointer = (event) => {
      if (!event.target.closest('.tab-context-menu')) setTabMenu(null)
    }
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setTabMenu(null)
      }
    }
    document.addEventListener('pointerdown', onPointer, true)
    document.addEventListener('keydown', onKey, true)
    const frame = requestAnimationFrame(() => tabMenuFirst.current?.focus())
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('pointerdown', onPointer, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [tabMenu])

  const hasOverflow = overflow.left || overflow.right
  const totalTabs = data.openIds.length + extraTabs.length
  const scrollTabsBy = (delta) => {
    tabListRef.current?.scrollBy({ left: delta, behavior: 'smooth' })
  }
  const toggleOverflowMenu = (event) => {
    if (overflowMenu) {
      setOverflowMenu(null)
      return
    }
    const rect = event.currentTarget.getBoundingClientRect()
    setTabFilter('')
    setOverflowMenu({
      x: Math.max(8, Math.min(rect.right - 260, window.innerWidth - 268)),
      y: rect.bottom + 6,
    })
  }

  const tabStrip = tabsVisible && (data.openIds.length > 0 || extraTabs.length > 0) && (
    <nav className="tabs" aria-label={t('tabs.label')}>
      {hasOverflow && (
        <button
          type="button"
          className="tab-scroll-btn"
          aria-label={t('tabs.scrollLeft')}
          title={t('tabs.scrollLeft')}
          disabled={!overflow.left}
          onClick={() => scrollTabsBy(-240)}
        >
          <ChevronLeft size={14} aria-hidden="true" />
        </button>
      )}
      <div
        className="tab-list"
        ref={tabListRef}
        data-overflow-left={overflow.left || undefined}
        data-overflow-right={overflow.right || undefined}
        onWheel={(event) => {
          const list = tabListRef.current
          if (!list || list.scrollWidth <= list.clientWidth) return
          if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
            list.scrollLeft += event.deltaY
          }
        }}
      >
        {extraTabs.map((tab) => (
          <div
            key={tab.id ?? tab.label}
            ref={tab.active ? activeTabRef : null}
            className={tab.active ? 'tab-wrap active' : 'tab-wrap'}
          >
            <ShortcutButton
              label={tab.label}
              className={tab.active ? 'tab active' : 'tab'}
              onClick={tab.onSelect}
              onContextMenu={tab.onContextMenu}
              onAuxClick={(event) => {
                if (event.button === 1) {
                  event.preventDefault()
                  tab.onClose()
                }
              }}
              onMouseDown={(event) => {
                if (event.button === 0 || event.button === 1) event.preventDefault()
              }}
            >
              {tab.Icon && <tab.Icon size={13} className="tab-pin-icon" aria-hidden="true" />}
              <span>{tab.text ?? tab.label}</span>
            </ShortcutButton>
            <ShortcutButton
              className="tab-close"
              label={`${t('tabs.close')}: ${tab.label}`}
              onClick={tab.onClose}
            >
              <X size={13} />
            </ShortcutButton>
          </div>
        ))}
        {data.openIds.map((id, index) => {
          const isNoteActive = id === data.activeId && !anyExtraActive
          const pinned = data.pinnedIds?.includes(id)
          const note = data.notes.find((item) => item.id === id)
          const titleImage = note ? noteTitleImage(note.body) : null
          const tabTitle = pinned
            ? `${note?.name} · ${t('tabs.pinned')}`
            : previewId === id
              ? `${note?.name} · ${t('tabs.preview')}`
              : note?.name
          return (
            note && (
              <div
                key={id}
                ref={isNoteActive ? activeTabRef : null}
                data-tab-id={id}
                className={[
                  'tab-wrap',
                  isNoteActive && 'active',
                  pinned && 'pinned',
                  previewId === id && 'preview',
                  draggingTab === id && 'dragging',
                  tabDropIndex === index &&
                    draggingTab !== id &&
                    (index < data.openIds.indexOf(draggingTab) ? 'drop-before' : 'drop-after'),
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <ShortcutButton
                  label={tabTitle}
                  keys={index < 9 ? String(index + 1) : undefined}
                  className={isNoteActive ? 'tab active' : 'tab'}
                  aria-haspopup="menu"
                  aria-expanded={tabMenu?.id === id}
                  onPointerDown={(event) => startTabDrag(event, id)}
                  onPointerMove={moveTabDrag}
                  onPointerUp={endTabDrag}
                  onPointerCancel={(event) => endTabDrag(event, true)}
                  onLostPointerCapture={(event) => {
                    if (tabDrag.current) endTabDrag(event, true)
                  }}
                  onClick={() => {
                    if (suppressTabClick.current) {
                      suppressTabClick.current = false
                      return
                    }
                    open(id)
                  }}
                  onDoubleClick={() => keep(id)}
                  onAuxClick={(event) => {
                    if (event.button === 1) {
                      event.preventDefault()
                      close(id)
                    }
                  }}
                  onContextMenu={(event) => openTabMenu(event, id)}
                  onKeyDown={(event) => {
                    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
                      const rect = event.currentTarget.getBoundingClientRect()
                      event.preventDefault()
                      setTabMenu({
                        id,
                        x: Math.max(8, Math.min(rect.left, window.innerWidth - 230)),
                        y: rect.bottom,
                      })
                    }
                  }}
                  onMouseDown={(event) => {
                    // Focusing a sticky header button can scroll the page before
                    // the outgoing note's viewport is saved. The editor gets focus on open.
                    if (event.button === 0 || event.button === 1) event.preventDefault()
                  }}
                >
                  {pinned && <Pin size={12} className="tab-pin-icon" aria-hidden="true" />}
                  {titleImage?.src && (
                    <NoteTitleThumb
                      src={titleImage.src}
                      version={imageVersion}
                      className="tab-title-thumb"
                    />
                  )}
                  <span title={note.external?.path}>{displayName(note.name)}</span>
                </ShortcutButton>
                {!pinned && (
                  <ShortcutButton
                    className="tab-close"
                    label={`${t('tabs.close')}: ${note.name}`}
                    keys={id === data.activeId ? shortcutKeys('closeTab') : undefined}
                    onClick={() => close(id)}
                  >
                    <X size={13} />
                  </ShortcutButton>
                )}
              </div>
            )
          )
        })}
      </div>
      <div className="tab-controls">
        {hasOverflow && (
          <>
            <button
              type="button"
              className="tab-scroll-btn"
              aria-label={t('tabs.scrollRight')}
              title={t('tabs.scrollRight')}
              disabled={!overflow.right}
              onClick={() => scrollTabsBy(240)}
            >
              <ChevronRight size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="tab-overflow-btn"
              aria-label={t('tabs.allOpen', { count: totalTabs })}
              title={t('tabs.allOpen', { count: totalTabs })}
              aria-haspopup="menu"
              aria-expanded={Boolean(overflowMenu)}
              onClick={toggleOverflowMenu}
            >
              <span className="tab-overflow-count">{totalTabs}</span>
              <ChevronDown size={13} aria-hidden="true" />
            </button>
          </>
        )}
        <ShortcutButton
          className="tab-new"
          label={t('menu.newNote')}
          keys={shortcutKeys('newNote')}
          onClick={() => create()}
        >
          <Plus size={15} aria-hidden="true" />
        </ShortcutButton>
      </div>
    </nav>
  )

  const tabContextMenu =
    tabMenu &&
    createPortal(
      <div
        className="tab-context-menu"
        role="menu"
        aria-label={t('tabs.menu')}
        style={{ left: tabMenu.x, top: tabMenu.y }}
        onKeyDown={(event) => {
          const buttons = [...event.currentTarget.querySelectorAll('button:not(:disabled)')]
          const index = buttons.indexOf(document.activeElement)
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            buttons[
              (index + (event.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length
            ]?.focus()
          }
          if (event.key === 'Home') {
            event.preventDefault()
            buttons[0]?.focus()
          }
          if (event.key === 'End') {
            event.preventDefault()
            buttons.at(-1)?.focus()
          }
          if (event.key === 'Escape') {
            event.preventDefault()
            setTabMenu(null)
          }
        }}
      >
        <button ref={tabMenuFirst} type="button" role="menuitem" onClick={() => runTabMenu('open')}>
          <FileText size={15} aria-hidden="true" />
          <span>{t('tabs.open')}</span>
        </button>
        <button
          type="button"
          role="menuitem"
          disabled={tabMenu.id === data.activeId}
          onClick={() => runTabMenu('split')}
        >
          <Columns2 size={15} aria-hidden="true" />
          <span>{t('tabs.openAlongside')}</span>
        </button>
        <button type="button" role="menuitem" onClick={() => runTabMenu('rename')}>
          <Pencil size={15} aria-hidden="true" />
          <span>{t('tabs.rename')}</span>
        </button>
        {copyPath && (
          <button type="button" role="menuitem" onClick={() => runTabMenu('copyPath')}>
            <Copy size={15} aria-hidden="true" />
            <span>{t('tabs.copyPath')}</span>
          </button>
        )}
        <button type="button" role="menuitem" onClick={() => runTabMenu('pin')}>
          {data.pinnedIds?.includes(tabMenu.id) ? (
            <PinOff size={15} aria-hidden="true" />
          ) : (
            <Pin size={15} aria-hidden="true" />
          )}
          <span>{t(data.pinnedIds?.includes(tabMenu.id) ? 'tabs.unpin' : 'tabs.pin')}</span>
        </button>
        <button
          type="button"
          role="menuitem"
          disabled={moveTab(data, tabMenu.id, data.openIds.indexOf(tabMenu.id) - 1) === data}
          onClick={() => runTabMenu('left')}
        >
          <ArrowLeft size={15} aria-hidden="true" />
          <span>{t('tabs.moveLeft')}</span>
        </button>
        <button
          type="button"
          role="menuitem"
          disabled={moveTab(data, tabMenu.id, data.openIds.indexOf(tabMenu.id) + 1) === data}
          onClick={() => runTabMenu('right')}
        >
          <ArrowRight size={15} aria-hidden="true" />
          <span>{t('tabs.moveRight')}</span>
        </button>
        <button
          type="button"
          role="menuitem"
          disabled={data.pinnedIds?.includes(tabMenu.id)}
          onClick={() => runTabMenu('close')}
        >
          <X size={15} aria-hidden="true" />
          <span>{t('tabs.close')}</span>
          <Shortcut keys={shortcutKeys('closeTab')} />
        </button>
        <div className="table-context-menu-separator" />
        {(() => {
          const note = data.notes.find((item) => item.id === tabMenu.id)
          if (!note || (!note.completedAt && !noteTasks(note.body).length)) return null
          return (
            <button
              type="button"
              role="menuitem"
              onClick={() => runTabMenu(note.completedAt ? 'reopen' : 'complete')}
            >
              {note.completedAt ? (
                <RotateCcw size={15} aria-hidden="true" />
              ) : (
                <CheckCircle2 size={15} aria-hidden="true" />
              )}
              <span>{t(note.completedAt ? 'completed.reopen' : 'completed.complete')}</span>
            </button>
          )
        })()}
        <button type="button" role="menuitem" onClick={() => runTabMenu('trash')}>
          <Trash2 size={15} aria-hidden="true" />
          <span>{t('tabs.trash')}</span>
        </button>
      </div>,
      document.body,
    )

  const overflowPopover =
    overflowMenu &&
    createPortal(
      <div
        className="tabs-overflow-menu"
        role="menu"
        aria-label={t('tabs.allOpen', { count: totalTabs })}
        style={{ left: overflowMenu.x, top: overflowMenu.y }}
      >
        {totalTabs > 6 && (
          <div className="tabs-overflow-search">
            <input
              ref={overflowFilterRef}
              type="search"
              value={tabFilter}
              onChange={(event) => setTabFilter(event.target.value)}
              placeholder={t('tabs.filter')}
              aria-label={t('tabs.filter')}
            />
          </div>
        )}
        <div className="tabs-overflow-list">
          {extraTabs
            .filter(
              (tab) =>
                !tabFilter.trim() ||
                tab.label.toLowerCase().includes(tabFilter.trim().toLowerCase()),
            )
            .map((tab) => (
              <div
                key={tab.id ?? tab.label}
                className={tab.active ? 'tabs-overflow-item active' : 'tabs-overflow-item'}
              >
                <button
                  type="button"
                  role="menuitem"
                  className="tabs-overflow-select"
                  onClick={() => {
                    tab.onSelect()
                    setOverflowMenu(null)
                  }}
                >
                  {tab.Icon && <tab.Icon size={13} className="tab-pin-icon" aria-hidden="true" />}
                  <span>{tab.label}</span>
                </button>
                <button
                  type="button"
                  className="tabs-overflow-close"
                  aria-label={`${t('tabs.close')}: ${tab.label}`}
                  onClick={() => tab.onClose()}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              </div>
            ))}
          {data.openIds
            .map((id) => data.notes.find((item) => item.id === id))
            .filter(
              (note) =>
                note &&
                (!tabFilter.trim() ||
                  displayName(note.name).toLowerCase().includes(tabFilter.trim().toLowerCase())),
            )
            .map((note) => {
              const pinned = data.pinnedIds?.includes(note.id)
              const isCurrent = note.id === data.activeId && !anyExtraActive
              const titleImage = noteTitleImage(note.body)
              return (
                <div
                  key={note.id}
                  className={isCurrent ? 'tabs-overflow-item active' : 'tabs-overflow-item'}
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="tabs-overflow-select"
                    onClick={() => {
                      open(note.id)
                      setOverflowMenu(null)
                    }}
                  >
                    {pinned && <Pin size={12} className="tab-pin-icon" aria-hidden="true" />}
                    {titleImage?.src && (
                      <NoteTitleThumb
                        src={titleImage.src}
                        version={imageVersion}
                        className="tab-title-thumb"
                      />
                    )}
                    <span>{displayName(note.name)}</span>
                  </button>
                  {!pinned && (
                    <button
                      type="button"
                      className="tabs-overflow-close"
                      aria-label={`${t('tabs.close')}: ${note.name}`}
                      onClick={() => close(note.id)}
                    >
                      <X size={13} aria-hidden="true" />
                    </button>
                  )}
                </div>
              )
            })}
        </div>
      </div>,
      document.body,
    )

  return {
    tabStrip,
    tabContextMenu: (
      <>
        {tabContextMenu}
        {overflowPopover}
      </>
    ),
    openTabMenu,
  }
}
