import { Mic as VoiceMic } from 'lucide-react'
import { VoiceDialog, voiceTitle } from './components/voice-dialog.jsx'
import { aiEnabled } from './ai-availability.js'
import { CoverPicker } from './components/cover-picker.jsx'
import { noteCover, setNoteCover } from './note-cover.js'
import { saveBeforeUpdate } from './app-updates.js'
import { FileSymlink } from 'lucide-react'
import { SharedAccessDialog, SharedAlert, SharedStatus } from './components/shared-note-actions.jsx'
import { ContextMenu } from './components/context-menu.jsx'
import { sharedNoteId, useSharedNote } from './hooks/use-shared-note.js'
import { useSharedActions } from './hooks/use-shared-actions.js'
import { SharedLoading } from './components/shared-loading.jsx'
import { SharedSidebar } from './components/shared-sidebar.jsx'
import { MoveToSpaceDialog } from './components/shared-note-actions.jsx'
import { AiPreview } from './components/ai-preview.jsx'
import { TestUpdateButton } from './components/app-updates.jsx'
import { useAppUpdates, UpdateButton } from './components/app-updates.jsx'
import { changelogDocument, changelogTarget } from './components/changelog-panel.jsx'
import { pasteGesture } from './paste-intent.js'
import { quickOpenNotes } from './quick-open.js'
import { ConflictBanner, InlineConflictReview } from './components/conflict-diff.jsx'
import { resolveSyncConflict } from './sync/document.js'
import { textStatistics } from './text-statistics.js'
import { ChangeSet } from '@codemirror/state'
import { documentChanges, mapSearchScope } from './search-scope.js'
import { SourceSearchHighlights } from './components/source-search-highlights.jsx'
import { clipboardImageFiles, readNativeClipboard } from './clipboard.js'
import { createMiddleClickPasteGuard } from './middle-click-paste.js'
import { createPasteIntentGuard } from './paste-intent.js'
import { listenNativeImageDrops, routeNativeImageDrop } from './native-image-drop.js'
import { ensureTitle, startsProperties, titlePosition, titleNavigationTarget } from './title.js'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { listen } from '@tauri-apps/api/event'
import { createRoot } from 'react-dom/client'
import { Toaster, toast } from 'sonner'
import { createBackup, createFullBackup, readBackupBundle, restoreBackupImages } from './backup.js'
import { findNote, wikiParts, noteReferences, normalizeImageSource } from './markdown-model.js'
import { setNoteGroupDocument, updateNoteBody } from './document-mutations.js'
import { useWorkspaceBoot } from './hooks/use-workspace-boot.js'
import { useTheme } from './hooks/use-theme.js'
import { CONTENT_WIDTH, FONT_SIZE, contentWidth } from './storage.js'
import { WidthFeedback } from './components/width-feedback.jsx'
import { TrashLibrary } from './components/trash-library.jsx'
import { CompletedLibrary } from './components/completed-library.jsx'
import { NoteList } from './components/note-list.jsx'
import {
  DEFAULT_TASK_FILTERS,
  NewMenu,
  SortMenu,
  TaskFilterChips,
  TaskFilterMenu,
} from './components/library-menus.jsx'
import { friendlyError } from './errors.js'
import { ToastButtons } from './components/toast-buttons.jsx'
import { CommandPalette } from './components/command-palette.jsx'
import { SettingsDialog } from './components/settings-dialog.jsx'
import { QrNoteDialog } from './components/qr-note-dialog.jsx'
import { buildCommands } from './commands.js'
import { MainMenu } from './components/main-menu.jsx'
import { AdminDashboard } from './components/admin-dashboard.jsx'
import { ShortcutButton, ShortcutHint } from './components/shortcut-button.jsx'
import { shortcutText } from './components/shortcut.jsx'
import { WindowControls, isMac } from './components/window-controls.jsx'
import { DisplayMenu } from './components/display-menu.jsx'
import { TasksLibrary } from './components/tasks-library.jsx'
import { resolvedTasks, taskSettings } from './tasks.js'
import { archiveClosedTasks } from './task-archive.js'
import { TaskBoard } from './components/task-board.jsx'
import { makeTaskNote } from './task-note.js'
import { displayName } from './note-title.js'
import { useTabs } from './components/tabs.jsx'
import { NoteViewport } from './components/note-viewport.jsx'
import { useNotesStore } from './hooks/use-notes-store.js'
import { useNoteActions } from './hooks/use-note-actions.js'
import { useTaskReminders } from './hooks/use-task-reminders.js'
import { usePrefs } from './hooks/use-prefs.js'
import { ImageLibrary } from './components/image-library.jsx'
import { readNoteFile, splitDrop } from './note-drop.js'
import { externalNote, isExternalNote } from './external-notes.js'
import { appShortcut, wheelSteps } from './shortcuts.js'
import { setShortcutOverrides, shortcutKeys } from './shortcut-registry.js'
import { blockShortcut, formatShortcut, shortcutEdit } from './editor-shortcuts.js'
import { blockEdit } from './insert-block.js'
import { searchNote, replacementText } from './find.js'
import { setSearchHighlights, revealSearchMatch } from './editor/search.js'
import { headingFileName, moveToTrash, uniqueName } from './notes.js'
import { notePath } from './note-path.js'
import { VAULT_DISCONNECT, connectVault } from './persistence-vault.js'
import { VisualEditor } from './visual-editor.jsx'
import { useSync } from './hooks/use-sync.js'
import {
  columnSelectionAt,
  columnViewAt,
  revealColumnMatch,
  setColumnHighlights,
} from './editor/columns.js'
import {
  ConfirmDialog,
  ConflictDialog,
  FindDialog,
  FolderDialog,
  ShortcutsDialog,
  PaletteDialog,
  Modal,
  PromptDialog,
  SyncConflictDialog,
} from './components/dialogs.jsx'
import { currentLanguage, t } from './i18n.js'
import { wrapSelection } from './wrap-selection.js'
import {
  GuideCover,
  GuideLibrary,
  guideDocument,
  guideTarget,
} from './components/guide-library.jsx'
import { TutorialVideo } from './components/tutorial-video.jsx'
import { tutorialPracticeNote, shouldShowTutorial, markTutorialSeen } from './tutorial.js'
import { frontmatterEnd, titleEnd as noteTitleEnd } from './frontmatter.js'
import { setOwnTemplates, setTemplateProfile } from './templates.js'
import { SyncStatusButton } from './components/sync-status-button.jsx'
import { PropertiesDock } from './components/properties-panel.jsx'
import { NoteCoverBanner } from './components/note-cover-banner.jsx'
import { NoteHeader } from './components/note-header.jsx'
import { NoteTitleThumb } from './components/note-media.jsx'
import { noteTitleImage, setNoteIcon } from './note-icon.js'
import { Archive, Braces, FileOutput, FileText, History, Pencil, SmilePlus } from 'lucide-react'
import { applyAiProposal, createAiProposal, summaryTarget, listAt } from './local-ai-session.js'
import { foldAll, foldArchive, unfoldAll } from './editor/folding.js'
import { continueBlock } from './continue-block.js'
import { useImageImport } from './hooks/use-image-import.js'
import { applyChanges, listIndentChanges, mapPosition } from './list-indent.js'
import { moveListItems } from './list-move.js'
import { restoreWindowState } from './window-state.js'
import { protectPendingSaves } from './save-lifecycle.js'
import {
  importImage,
  noteImages,
  libraryImages,
  resolveImage,
  allNotes,
  clearImageCache,
  markdownImage,
  formatImageInsertion,
  replaceDocumentImage,
  removeDocumentImage,
  dataUrlBytes,
} from './images.js'
import {
  BookOpen,
  Columns3,
  Code,
  Eye,
  PanelLeft,
  Plus,
  Pin,
  Menu,
  Search,
  Image as ImageIcon,
  ArrowLeft,
  ListChecks,
  NotebookText,
  Trash2,
  CheckCircle2,
  Focus,
  FilePenLine,
  Shield,
  Sparkles,
  RefreshCw,
  UsersRound,
  Copy,
  X,
} from 'lucide-react'
import { platform } from './platform.js'
import { MobileShell } from './mobile/mobile-shell.jsx'
import '@fontsource-variable/noto-serif/wght.css'
import '@fontsource-variable/noto-serif/wght-italic.css'
import './styles.css'
import './ui.css'
import './desk.css'
import { SessionRecovery } from './components/session-recovery.jsx'
import { clearSession, markRunning } from './session-marker.js'
import { Desk } from './components/desk.jsx'
import { restoreSpace } from './desk.js'

function download(name, body, type = 'text/markdown;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([body], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const mac = isMac()
const SECTIONS = ['notes', 'tasks', 'images']
const SECTION_LABELS = {
  notes: ['menu.notes', NotebookText],
  tasks: ['tasks.title', ListChecks],
  images: ['images.title', ImageIcon],
}

function ModeIcon({ mode }) {
  const props = { className: 'mode-icon', 'aria-hidden': true }
  if (mode === 'visual') return <Eye {...props} />
  if (mode === 'source') return <Code {...props} />
  if (mode === 'board') return <Columns3 {...props} />
  return <BookOpen {...props} />
}

function Opening({ failure }) {
  return (
    <main className="app boot">
      <p role={failure ? 'alert' : 'status'}>
        {failure ? t('app.openFailed', { failure }) : t('app.opening')}
      </p>
    </main>
  )
}

function App() {
  const { started, failure } = useWorkspaceBoot()
  if (failure) return <Opening failure={failure} />
  if (!started) return <Opening />
  return (
    <SessionRecovery
      Workspace={Workspace}
      persistence={started.persistence}
      loaded={started.loaded}
    />
  )
}

function Workspace({ persistence, loaded, safeSource, recoveryStore, interruptions }) {
  const [desk, setDesk] = useState(null)
  useLayoutEffect(() => {
    if (persistence.kind === 'web') {
      clearSession()
      return
    }
    const stop = markRunning(interruptions)
    const hide = () => {
      stop()
      clearSession()
    }
    window.addEventListener('pagehide', hide)
    return () => {
      stop()
      window.removeEventListener('pagehide', hide)
    }
  }, [persistence, interruptions])
  const [settingsSection, setSettingsSection] = useState('appearance')
  const [mode, setMode] = useState(safeSource ? 'source' : 'visual')
  const [splitId, setSplitId] = useState(null)
  const [firstVisit] = useState(() => !safeSource && shouldShowTutorial(loaded))
  const [releaseDoc, setReleaseDoc] = useState(firstVisit ? 'guide:tutorial' : null)
  const [adminTab, setAdminTab] = useState('closed')
  const [changelogTab, setChangelogTab] = useState('closed')
  const [changelogDoc, setChangelogDoc] = useState('hub')
  const guideId = releaseDoc?.startsWith('guide:') ? releaseDoc.slice(6) : null
  const [importError, setImportError] = useState('')
  const {
    data,
    current,
    commit,
    noteHistory,
    writer,
    error,
    setError,
    saving,
    blocked,
    setBlocked,
  } = useNotesStore({ persistence, loaded, mode, onHistoryWarning: setImportError })
  useLayoutEffect(() => {
    recoveryStore.current = current
  }, [current, recoveryStore])
  const sync = useSync({
    current,
    commit,
    invoke: persistence.invoke,
    blocked,
    onImagesChanged: () => {
      clearImageCache()
      setImageVersion((value) => value + 1)
    },
  })
  const { scheduleAfterEdit } = sync
  useEffect(() => {
    scheduleAfterEdit()
  }, [data.notes, data.trash, scheduleAfterEdit])
  const [sidebarQuery, setSidebarQuery] = useState('')
  const [imageNoteFilter, setImageNoteFilter] = useState(null)
  const [renamingGroup, setRenamingGroup] = useState(null)
  const sidebarSearchRef = useRef(null)
  const [sidebarSection, setSidebarSection] = useState('notes')
  const [taskFilters, setTaskFilters] = useState(DEFAULT_TASK_FILTERS)
  const changeTaskFilters = (change) => setTaskFilters((previous) => ({ ...previous, ...change }))
  const [diskImages, setDiskImages] = useState([])
  const [imageVersion, setImageVersion] = useState(0)
  const [imagesLoading, setImagesLoading] = useState(false)
  const [selectedImage, setSelectedImage] = useState(null)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [noteToShare, setNoteToShare] = useState(null)
  const [sharedDestination, setSharedDestination] = useState(null)
  const [qrOpen, setQrOpen] = useState(false)
  const [coverNoteId, setCoverNoteId] = useState(null)
  const [voice, setVoice] = useState(null)
  const [notePanel, setNotePanel] = useState(null)
  const [filterSlot, setFilterSlot] = useState(null)
  setTemplateProfile(sync.status.account?.name || sync.status.account?.email)
  const [commandsOpen, setCommandsOpen] = useState(false)
  const [switching, setSwitching] = useState(false)
  const { imageBusy, setImageBusy, importImages } = useImageImport({
    blocked,
    switching,
    current,
    commit,
    invoke: persistence.invoke,
    insertMarkdown,
    hasNote: (id) => Boolean(noteById(id)),
    onStart: () => setImportError(''),
    onComplete: refreshImages,
    onError: (cause) => setImportError(String(cause.message ?? cause)),
  })
  const appUpdates = useAppUpdates(persistence.invoke, {
    beforeInstall: async () => {
      if (blocked || switching || imageBusy) throw new Error('Workspace is not ready')
      setSwitching(true)
      // Let inert and the keyboard guards apply before flushing the final document.
      await new Promise(requestAnimationFrame)
      await saveBeforeUpdate(writer.current, current.current, noteHistory)
    },
    resume: () => setSwitching(false),
  })
  const imageInput = useRef(null)
  const imagePoint = useRef(null)
  const [palette, setPalette] = useState(false)
  const [query, setQuery] = useState('')
  const [reviewingConflictId, setReviewingConflictId] = useState(null)
  const [selected, setSelected] = useState(0)
  const [folderError, setFolderError] = useState('')
  const [folderOpen, setFolderOpen] = useState(false)
  const [asking, setAsking] = useState(null)
  const [syncConflicts, setSyncConflicts] = useState([])
  const [conflict, setConflict] = useState(null)
  const conflictRef = useRef(null)
  const conflictQueue = useRef([])
  const [menuOpen, setMenuOpen] = useState(false)
  const [selectedText, setSelectedText] = useState({ id: null, mode: null, text: '' })
  const [focusMode, setFocusMode] = useState(() => {
    if (safeSource || loaded.blocked) return false
    if (firstVisit) return true
    try {
      return localStorage.getItem('sloth:simple-mode') === '1'
    } catch {
      return false
    }
  })
  const [focusSidebarOpen, setFocusSidebarOpen] = useState(false)
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [findIndex, setFindIndex] = useState(0)
  const [replaceOpen, setReplaceOpen] = useState(false)
  const [replacement, setReplacement] = useState('')
  const [findOptions, setFindOptions] = useState({
    caseSensitive: false,
    wholeWord: false,
    regex: false,
    preserveCase: false,
    selectionOnly: false,
    scope: null,
  })
  const damaged = useRef(loaded.raw)
  const search = useRef(null)
  const conflictFirst = useRef(null)
  const importInput = useRef(null)
  const backupInput = useRef(null)
  const backupBusy = useRef(false)
  const menuButton = useRef(null)
  const menuWrap = useRef(null)
  const menuFirst = useRef(null)
  const findInput = useRef(null)
  const replaceInput = useRef(null)
  const findNavigation = useRef(null)
  const preserveFindSelection = useRef(false)
  const pendingSearchChanges = useRef(null)
  const editorRef = useRef(null)
  const visualRef = useRef(null)
  const notePositions = useRef(new Map())
  const sessionPoints = useRef(new Map())
  const [bookmarks] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('sloth:reading-positions') || '{}')
      return saved && typeof saved === 'object' ? saved : {}
    } catch {
      return {}
    }
  })
  const clipboardBusy = useRef(false)
  const clipboardFocusEpoch = useRef(0)
  const [pasteIntentGuard] = useState(createPasteIntentGuard)
  useEffect(() => {
    const cancelPendingPaste = () => {
      clipboardFocusEpoch.current++
      pasteIntentGuard.reset()
    }
    window.addEventListener('blur', cancelPendingPaste)
    window.addEventListener('focus', pasteIntentGuard.reset)
    document.addEventListener('visibilitychange', cancelPendingPaste)
    document.addEventListener('keydown', pasteIntentGuard.keyboard, true)
    document.addEventListener('contextmenu', pasteIntentGuard.contextMenu, true)
    document.addEventListener('pointerdown', pasteIntentGuard.reset, true)
    document.addEventListener('focusout', pasteIntentGuard.reset, true)
    // Use the native event: React's onBeforeInput is a text-input polyfill.
    document.addEventListener('beforeinput', pasteIntentGuard.beforeInput, true)
    return () => {
      window.removeEventListener('blur', cancelPendingPaste)
      window.removeEventListener('focus', pasteIntentGuard.reset)
      document.removeEventListener('visibilitychange', cancelPendingPaste)
      document.removeEventListener('keydown', pasteIntentGuard.keyboard, true)
      document.removeEventListener('contextmenu', pasteIntentGuard.contextMenu, true)
      document.removeEventListener('pointerdown', pasteIntentGuard.reset, true)
      document.removeEventListener('focusout', pasteIntentGuard.reset, true)
      document.removeEventListener('beforeinput', pasteIntentGuard.beforeInput, true)
    }
  }, [pasteIntentGuard])
  const [middleClickPasteGuard] = useState(createMiddleClickPasteGuard)
  const returnFocus = useRef(null)
  const accountKey = JSON.stringify([sync.status.server, sync.status.account?.email])
  const [sharedTabs, setSharedTabs] = useState([])
  const shared = sharedTabs.find((tab) => tab.key === releaseDoc && tab.account === accountKey)
  const sharedNote = useSharedNote(sync, shared)
  // A shared note opens in the same screen as a personal one. The guide and the release notes
  // are the documents that replace the note.
  const panelDoc = shared ? null : releaseDoc
  const sharedRef = useRef(null)
  sharedRef.current = shared ? sharedNote : null
  const sharedKey = useRef(null)
  sharedKey.current = shared?.key
  const openId = useCallback(() => sharedKey.current ?? current.current.activeId, [current])
  const noteById = (id) =>
    id === sharedKey.current
      ? sharedRef.current.current()
      : current.current.notes.find((note) => note.id === id)
  const [panelKey, setPanelKey] = useState('')
  if (panelKey !== `${shared?.key ?? data.activeId}:${mode}`) {
    setPanelKey(`${shared?.key ?? data.activeId}:${mode}`)
    if (notePanel) setNotePanel(null)
  }
  useEffect(() => {
    setSharedTabs((tabs) => tabs.filter((tab) => tab.account === accountKey))
    setReleaseDoc((doc) => (doc?.startsWith('shared:') ? null : doc))
  }, [accountKey])
  function selectShared(tab) {
    setSettingsOpen(false)
    setFindOpen(false)
    setNotePanel(null)
    setAdminTab((prev) => (prev === 'active' ? 'background' : prev))
    setChangelogTab((prev) => (prev === 'active' ? 'background' : prev))
    setReleaseDoc(tab.key)
    if (mode === 'reading') setMode('visual')
    if (focusMode) setFocusSidebarOpen(false)
    else if (window.matchMedia('(max-width: 600px)').matches) updatePrefs({ sidebarVisible: false })
  }
  function openShared(target) {
    const tab = { ...target, key: sharedNoteId(target), account: accountKey }
    setSharedTabs((tabs) => (tabs.some((item) => item.key === tab.key) ? tabs : [...tabs, tab]))
    selectShared(tab)
  }
  function closeShared(tab) {
    setSharedTabs((tabs) => tabs.filter((item) => item.key !== tab.key))
    if (tab.key === releaseDoc) {
      const index = sharedTabs.indexOf(tab)
      setReleaseDoc(sharedTabs[index + 1]?.key ?? sharedTabs[index - 1]?.key ?? null)
    }
  }
  // What only exists in the personal library (history, desk, templates) uses `personal`.
  const personal = shared ? null : (data.notes.find((note) => note.id === data.activeId) ?? null)
  const active = shared ? sharedNote.note : personal
  const [sharedMenu, setSharedMenu] = useState(null)
  const [accessKey, setAccessKey] = useState(null)
  const sharedActions = useSharedActions({
    sync,
    session: sharedNote,
    ask,
    onOpen: openShared,
    onRemoved: (target) => {
      const tab = sharedTabs.find((item) => item.key === sharedNoteId(target))
      if (tab) closeShared(tab)
    },
    onPermissions: (target) => {
      openShared(target)
      setAccessKey(sharedNoteId(target))
    },
  })
  // The name follows the title, also in a tab in the background.
  const sharedName = (tab) =>
    (shared === tab && active?.name) ||
    sync.sharedLists[tab.spaceId]?.items?.find(({ id }) => id === tab.id)?.name ||
    tab.name
  useEffect(() => {
    if (
      !active?.id ||
      mode === 'source' ||
      mode === 'board' ||
      panelDoc ||
      changelogTab === 'active' ||
      adminTab === 'active'
    )
      return
    const id = active.id
    let timer
    const remember = () => {
      const view = visualRef.current
      if (!view || openId() !== id) return
      const offset = view.lineBlockAtHeight(Math.max(0, 90 - view.documentTop)).from
      bookmarks[id] = { offset, revision: current.current.notes.find((n) => n.id === id)?.revision }
      try {
        localStorage.setItem('sloth:reading-positions', JSON.stringify(bookmarks))
      } catch {
        /* Session only */
      }
    }
    const schedule = () => {
      clearTimeout(timer)
      timer = setTimeout(remember, 350)
    }
    window.addEventListener('scroll', schedule)
    window.addEventListener('pagehide', remember)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('pagehide', remember)
    }
  }, [active?.id, mode, bookmarks, current, openId, panelDoc, changelogTab, adminTab])
  const previousNote = useRef(data.activeId)
  useEffect(() => {
    if (previousNote.current === data.activeId) return
    previousNote.current = data.activeId
    setReleaseDoc(null)
    setAdminTab((prev) => (prev === 'active' ? 'background' : prev))
    setChangelogTab((prev) => (prev === 'active' ? 'background' : prev))
  }, [data.activeId])
  useLayoutEffect(() => {
    if (releaseDoc || changelogTab === 'active')
      document.querySelector('.release-doc')?.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [releaseDoc, changelogTab, changelogDoc])
  const splitNote =
    active && data.notes.find((note) => note.id === splitId && note.id !== active.id)
  const choices = useMemo(
    () => (palette ? quickOpenNotes(data.notes, data.openIds, query) : []),
    [palette, data.notes, data.openIds, query],
  )
  const { prefs, updatePrefs: savePrefs } = usePrefs({ data, current, commit })
  setOwnTemplates(data.notes, prefs.templateNotes, t('templates.own'))
  setShortcutOverrides(prefs.shortcuts)
  const pageWrap =
    active && Object.hasOwn(prefs.wrapLinesByNote ?? {}, active.id)
      ? prefs.wrapLinesByNote[active.id]
      : prefs.wrapLines !== false
  taskSettings.dates = prefs.taskDates !== false
  taskSettings.moveCompleted = prefs.moveCompletedTasks !== false
  function updatePrefs(change) {
    savePrefs('wrapLines' in change ? { ...change, wrapLinesByNote: {} } : change)
  }
  const updatePrefsRef = useRef(updatePrefs)
  updatePrefsRef.current = updatePrefs
  const {
    previewId,
    setPreviewId,
    focusEditor,
    openNote,
    previewNote,
    keepNote,
    createNote,
    closeTab,
    reopenTab,
    selectAdjacentTab,
    renameNote,
    deleteNote,
    deleteNotes,
    completeNote,
    reopenNote,
    restoreNote,
    purgeNote,
    emptyTrash,
    toggleNoteTask,
    setNoteTaskDate,
    editNoteTask,
    jumpToTask,
  } = useNoteActions({
    data,
    current,
    commit,
    noteHistory,
    mode,
    setMode,
    palette,
    closePalette,
    active,
    ask,
    editorRef,
    visualRef,
    setSidebarSection,
    onOpen: () => setReleaseDoc(null),
  })
  useTaskReminders({
    notes: data.notes,
    ready: !blocked,
    onOpen: (id, offset) => {
      setDesk(null)
      setReleaseDoc(null)
      setChangelogTab('closed')
      setAdminTab('closed')
      jumpToTask(id, offset)
    },
    onShowTasks: () => showSection('tasks'),
  })
  async function copyNotePath(id) {
    const note = current.current.notes.find((item) => item.id === id)
    const vaultPath =
      persistence.kind === 'vault' ? (persistence.vault?.path ?? persistence.label ?? null) : null
    const target = notePath(note, { vaultPath, groups: current.current.groups })
    if (!target) return
    try {
      await navigator.clipboard.writeText(target)
      toast.success(t('toast.pathCopied'))
    } catch {
      toast.error(t('toast.pathCopyFailed'))
    }
  }
  async function revealNoteInFiles(id) {
    if (!persistence.invoke) return
    const note = current.current.notes.find((item) => item.id === id)
    const vaultPath =
      persistence.kind === 'vault' ? (persistence.vault?.path ?? persistence.label ?? null) : null
    const target = notePath(note, { vaultPath, groups: current.current.groups })
    if (!target) return
    try {
      await persistence.invoke('reveal_path', { path: target })
    } catch {
      toast.error(t('toast.revealFailed'))
    }
  }
  const adminActive = adminTab === 'active' && sync.isAdmin
  const changelogActive = changelogTab === 'active'
  const { tabStrip, tabContextMenu } = useTabs({
    data,
    current,
    commit,
    tabsVisible: prefs.tabsVisible,
    previewId,
    imageVersion,
    leadingTabs: [
      ...sharedTabs
        .filter((tab) => tab.account === accountKey)
        .map((tab) => ({
          id: tab.key,
          open: true,
          active: shared === tab,
          text: displayName(sharedName(tab)),
          label: displayName(sharedName(tab)) + ' · ' + tab.spaceName,
          Icon: FileSymlink,
          onSelect: () => selectShared(tab),
          onClose: () => closeShared(tab),
          onContextMenu: (event) => {
            event.preventDefault()
            const listed = sync.sharedLists[tab.spaceId]?.items?.find(({ id }) => id === tab.id)
            const open = shared === tab && active
            const readOnly = (open || listed)?.readOnly ?? true
            const owner = open ? open.shared.owner : listed?.owner
            const target = { ...tab, name: sharedName(tab) }
            setSharedMenu({
              x: event.clientX,
              y: event.clientY,
              items: [
                ...sharedActions.menu(target, { readOnly, owner }),
                [X, t('tabs.close'), () => closeShared(tab)],
              ],
            })
          },
        })),
      {
        id: 'admin',
        open: adminTab !== 'closed' && sync.isAdmin,
        active: adminActive,
        label: t('admin.title'),
        Icon: Shield,
        onSelect: () => {
          setReleaseDoc(null)
          setChangelogTab((prev) => (prev === 'active' ? 'background' : prev))
          setAdminTab('active')
        },
        onClose: () => setAdminTab('closed'),
      },
      {
        id: 'changelog',
        open: changelogTab !== 'closed',
        active: changelogActive,
        label: t('settings.changelog'),
        Icon: Sparkles,
        onSelect: () => {
          setReleaseDoc(null)
          setAdminTab((prev) => (prev === 'active' ? 'background' : prev))
          setChangelogTab('active')
        },
        onClose: () => {
          setChangelogTab('closed')
          setChangelogDoc('hub')
        },
      },
    ],
    open: (id) => {
      setReleaseDoc(null)
      setAdminTab((prev) => (prev === 'active' ? 'background' : prev))
      setChangelogTab((prev) => (prev === 'active' ? 'background' : prev))
      if (id === splitId && active) setSplitId(active.id)
      openNote(id)
    },
    keep: keepNote,
    rename: renameNote,
    copyPath: copyNotePath,
    close: closeTab,
    trash: deleteNote,
    complete: completeNote,
    reopen: reopenNote,
    create: () => createNote(),
    split: (id) => {
      if (id !== openId()) setSplitId(id)
    },
  })
  const sidebarVisible = focusMode
    ? focusSidebarOpen
    : (prefs.sidebarVisible ?? !window.matchMedia('(max-width: 600px)').matches)
  useEffect(() => {
    if (!focusMode) setFocusSidebarOpen(false)
  }, [focusMode])
  useEffect(() => {
    if (firstVisit) markTutorialSeen()
  }, [firstVisit])
  useEffect(() => {
    if (safeSource || loaded.blocked) return
    try {
      localStorage.setItem('sloth:simple-mode', focusMode ? '1' : '0')
    } catch {
      // The control still works for this session when browser storage is disabled.
    }
  }, [focusMode, safeSource, loaded.blocked])
  const images = useMemo(() => libraryImages(data, diskImages), [data, diskImages])
  const openTasks = useMemo(
    () =>
      data.notes.reduce(
        (sum, note) =>
          sum +
          resolvedTasks(note.body, data.notes).filter(
            (task) => !task.done && task.status !== 'canceled',
          ).length,
        0,
      ),
    [data.notes],
  )

  useEffect(() => {
    let disposed = false
    let cleanup = () => {}
    protectPendingSaves(
      {
        whenIdle: async (...args) => {
          const failure = await writer.current.whenIdle(...args)
          await noteHistory.flush()
          return failure
        },
      },
      persistence.kind !== 'web',
      window,
      undefined,
      {
        onSavedClose: () => clearSession(),
        onBlocked: ({ forceClose }) => {
          toast.error(
            t(persistence.saveIssue?.localSaved ? 'window.closePending' : 'window.closeBlocked'),
            {
              id: 'close-blocked',
              duration: Infinity,
              description: (
                <ToastButtons
                  items={[
                    [t('backup.downloadNotes'), () => toastActions.current.downloadNotesBackup()],
                    [
                      t('window.closeWithoutSaving'),
                      async () => {
                        if (!(await toastActions.current.confirmClose())) return
                        try {
                          await forceClose()
                        } catch (cause) {
                          setError(friendlyError(cause))
                        }
                      },
                    ],
                  ]}
                />
              ),
            },
          )
        },
      },
    )
      .then((stop) => {
        if (disposed) stop()
        else cleanup = stop
      })
      .catch((cause) => setError(friendlyError(cause)))
    return () => {
      disposed = true
      cleanup()
    }
  }, [persistence, noteHistory, writer, setError])

  useEffect(() => {
    let disposed = false
    let cleanup = () => {}
    restoreWindowState()
      .then((stop) => {
        if (disposed) stop()
        else cleanup = stop
      })
      .catch(() => {})
    return () => {
      disposed = true
      cleanup()
    }
  }, [])

  // In-app replacements for window.confirm/prompt/alert (unsupported in Tauri webviews).
  function ask(dialog) {
    return new Promise((resolve) => setAsking({ ...dialog, resolve }))
  }
  function answer(value) {
    asking.resolve(value)
    setAsking(null)
  }
  // New folders go to the top of the library and open straight into rename mode.
  function createGroup() {
    const doc = current.current
    const groups = doc.groups ?? []
    const base = t('library.newFolderName')
    let name = base
    for (let n = 2; groups.some((g) => g.toLocaleLowerCase() === name.toLocaleLowerCase()); n++)
      name = `${base} ${n}`
    commit({ ...doc, groups: [name, ...groups] })
    setRenamingGroup(name)
  }
  function renameGroup(from, to) {
    setRenamingGroup(null)
    const name = to.trim()
    const doc = current.current
    const groups = doc.groups ?? []
    if (!name || name === from || !groups.includes(from)) return
    if (groups.some((g) => g !== from && g.toLocaleLowerCase() === name.toLocaleLowerCase()))
      return toast.error(t('error.nameExists'))
    commit({
      ...doc,
      groups: groups.map((g) => (g === from ? name : g)),
      notes: doc.notes.map((note) => (note.group === from ? { ...note, group: name } : note)),
    })
  }
  // Dragging notes between folders is undoable from the library (Ctrl+Z / Ctrl+Shift+Z).
  const moveHistory = useRef({ undo: [], redo: [] })
  function setNoteGroup(id, group) {
    commit(setNoteGroupDocument(current.current, id, group))
  }
  function moveNoteGroup(id, group) {
    const note = current.current.notes.find((item) => item.id === id)
    if (!note) return
    const move = { id, from: note.group, to: group || undefined }
    moveHistory.current = { undo: [...moveHistory.current.undo.slice(-49), move], redo: [] }
    setNoteGroup(id, move.to)
  }
  function stepMoveHistory(redo) {
    const history = moveHistory.current
    const from = redo ? history.redo : history.undo
    const exists = (move) => current.current.notes.some((note) => note.id === move.id)
    const move = from.findLast(exists)
    if (!move) return false
    const rest = from.slice(0, from.lastIndexOf(move))
    moveHistory.current = redo
      ? { undo: [...history.undo, move], redo: rest }
      : { undo: rest, redo: [...history.redo, move] }
    setNoteGroup(move.id, redo ? move.to : move.from)
    return true
  }
  async function trashGroup(name) {
    const doc = current.current
    const members = doc.notes.filter((note) => note.group === name)
    let withNotes = false
    if (members.length) {
      const answer = await ask({
        kind: 'confirm',
        message: t('dialog.trashFolder', { name, count: members.length }),
        confirmLabel: t('dialog.trashFolderWithNotes'),
        cancelLabel: t('dialog.trashFolderOnly'),
        dismissLabel: t('dialog.cancel'),
      })
      if (answer === null || answer === undefined) return
      withNotes = answer === true
    }
    const latest = current.current
    const ids = new Set(withNotes ? members.map((note) => note.id) : [])
    let next = {
      ...latest,
      groups: (latest.groups ?? []).filter((group) => group !== name),
      notes: latest.notes.map((note) =>
        note.group === name ? { ...note, group: undefined } : note,
      ),
    }
    const deletedAt = Date.now()
    for (const id of ids) next = moveToTrash(next, id, deletedAt)
    commit(next)
  }
  async function openWiki(target) {
    const parts = wikiParts(target)
    const note = parts.name ? findNote(current.current.notes, target) : active
    if (note) {
      openNote(note.id)
      if (parts.heading) {
        const lines = note.body.split('\n')
        let offset = 0
        for (const line of lines) {
          if (
            line
              .replace(/^#{1,6}\s+/, '')
              .trim()
              .toLocaleLowerCase() === parts.heading.toLocaleLowerCase()
          ) {
            setTimeout(() => {
              visualRef.current?.dispatch({ selection: { anchor: offset }, scrollIntoView: true })
              visualRef.current?.focus()
            }, 0)
            break
          }
          offset += line.length + 1
        }
      }
      return
    }
    if (!parts.name) return
    const accepted = await ask({
      kind: 'confirm',
      message: t('wiki.create', { name: parts.name }),
      confirmLabel: t('wiki.createConfirm'),
    })
    if (accepted) createNote(parts.name, `# ${parts.name.replace(/\.md$/i, '')}\n\n`)
  }
  useEffect(() => {
    if (voice && voice.id !== active?.id) setVoice(null)
  }, [active?.id, voice])
  function updateBody(
    body,
    editorChanges,
    readTransactions = () => [],
    noteId = openId(),
    newAsset,
  ) {
    const old = current.current
    // A file opened in place keeps its own first line.
    const active = noteById(noteId)
    if (!active || active.readOnly) return
    if (!isExternalNote(active ?? {})) body = ensureTitle(body)
    const previousBody = active.body
    const recorded = noteHistory.enabled && !active.shared
    const transactions = recorded ? readTransactions(previousBody, body) : []
    if (previousBody !== body && noteId === openId()) {
      const changes =
        editorChanges ?? pendingSearchChanges.current ?? documentChanges(previousBody, body)
      setFindOptions((options) =>
        options.scope ? { ...options, scope: mapSearchScope(options.scope, changes) } : options,
      )
    }
    if (active.shared) {
      if (newAsset) commit({ ...old, assets: [...(old.assets ?? []), newAsset] })
      sharedRef.current.edit(body)
      return
    }
    if (noteId === previewId) setPreviewId(null)
    for (const tr of transactions)
      noteHistory.record(
        { ...active, revision: active.revision + 1 },
        tr.before,
        tr.after,
        tr.origin,
        pasteGesture(),
        tr.changes,
      )
    commit(updateNoteBody(old, noteId, body, { newAsset }))
  }

  useEffect(() => {
    const field = editorRef.current
    if (mode !== 'source' || !field) return
    const clampSelection = () => {
      if (document.activeElement === field && field.selectionStart < 2)
        field.setSelectionRange(2, Math.max(2, field.selectionEnd), field.selectionDirection)
    }
    field.addEventListener('select', clampSelection)
    field.addEventListener('focus', clampSelection)
    document.addEventListener('selectionchange', clampSelection)
    return () => {
      field.removeEventListener('select', clampSelection)
      field.removeEventListener('focus', clampSelection)
      document.removeEventListener('selectionchange', clampSelection)
    }
  }, [mode, active?.id])
  function closeCover() {
    setCoverNoteId(null)
    requestAnimationFrame(() => menuButton.current?.focus())
  }

  function applyCoverTo(noteId, image, imported) {
    const note = noteById(noteId)
    if (blocked || switching || !note || note.external || note.readOnly) {
      toast.error(t('cover.noteUnavailable'))
      return
    }
    const body = setNoteCover(note.body, image)
    if (body !== note.body)
      updateBody(body, undefined, undefined, note.id, imported ? image : undefined)
  }
  function applyCover(image, imported) {
    applyCoverTo(coverNoteId, image, imported)
    closeCover()
  }
  function applyIcon(noteId, icon, imported = false) {
    const note = noteById(noteId)
    if (blocked || switching || !note || note.external || note.readOnly) {
      toast.error(t('cover.noteUnavailable'))
      return
    }
    const body = setNoteIcon(note.body, icon)
    if (body !== note.body)
      updateBody(body, undefined, undefined, note.id, imported ? icon : undefined)
  }

  function changeSource(event) {
    const field = event.target
    const raw = field.value
    const normalized = ensureTitle(raw)
    // A `---` title opens a YAML block: the cursor goes to its empty line.
    const opened = startsProperties(raw) && !frontmatterEnd(raw)
    const from = opened ? 4 : titlePosition(raw, normalized, field.selectionStart)
    const to = opened ? 4 : titlePosition(raw, normalized, field.selectionEnd)
    updateBody(normalized)
    updateSelectionStatistics(normalized.slice(from, to))
    if (raw !== normalized) requestAnimationFrame(() => field.setSelectionRange(from, to))
  }
  function wrapSourceSelection(event) {
    const block = blockShortcut(event)
    if (block) {
      event.preventDefault()
      event.stopPropagation()
      if (block === 'image') {
        pickImages()
        return
      }
      const field = event.currentTarget
      const edit = blockEdit(field.value, field.selectionStart, field.selectionEnd, block)
      if (!edit) return
      field.setSelectionRange(edit.from, edit.to)
      if (!document.execCommand('insertText', false, edit.insert)) {
        field.setRangeText(edit.insert, edit.from, edit.to, 'end')
        updateBody(field.value)
      }
      field.setSelectionRange(edit.selectionFrom, edit.selectionTo)
      updateSelectionStatistics(field.value.slice(edit.selectionFrom, edit.selectionTo))
      return
    }
    const shortcut = formatShortcut(event)
    if (shortcut) {
      const field = event.currentTarget
      const edit = shortcutEdit(field.value, field.selectionStart, field.selectionEnd, shortcut)
      if (!edit) return
      event.preventDefault()
      event.stopPropagation()
      field.setRangeText(edit.insert, edit.from, edit.to, 'preserve')
      field.setSelectionRange(edit.selectionFrom, edit.selectionTo)
      updateBody(field.value)
      return
    }
    if (
      !event.isComposing &&
      event.ctrlKey &&
      event.shiftKey &&
      !event.altKey &&
      !event.metaKey &&
      ['ArrowUp', 'ArrowDown'].includes(event.key)
    ) {
      const field = event.currentTarget
      const backward = field.selectionDirection === 'backward'
      const moved = moveListItems(
        field.value,
        backward ? field.selectionEnd : field.selectionStart,
        backward ? field.selectionStart : field.selectionEnd,
        event.key === 'ArrowUp' ? -1 : 1,
      )
      if (moved) {
        event.preventDefault()
        if (moved.changes.length) {
          field.value = applyChanges(field.value, moved.changes)
          field.setSelectionRange(
            Math.min(moved.anchor, moved.head),
            Math.max(moved.anchor, moved.head),
            backward ? 'backward' : 'forward',
          )
          updateBody(field.value)
        }
        return
      }
    }
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
    const field = event.currentTarget
    if (event.key === 'Tab') {
      const changes = listIndentChanges(
        field.value,
        field.selectionStart,
        field.selectionEnd,
        event.shiftKey,
      )
      if (changes) {
        event.preventDefault()
        if (changes.length) {
          const start = mapPosition(field.selectionStart, changes)
          const end = mapPosition(field.selectionEnd, changes)
          field.value = applyChanges(field.value, changes)
          field.setSelectionRange(start, end)
          updateBody(field.value)
        }
        return
      }
    }
    if (event.key === 'Tab') {
      const target = titleNavigationTarget(field.value, field.selectionStart, event.shiftKey)
      if (target !== null) {
        event.preventDefault()
        if (target > field.value.length) {
          field.setRangeText('\n', field.value.length, field.value.length, 'end')
          updateBody(field.value)
        }
        field.setSelectionRange(target, target)
        return
      }
    }
    if (event.key === 'Enter' && !event.shiftKey && field.selectionStart === field.selectionEnd) {
      const continued = continueBlock(field.value, field.selectionStart)
      if (continued) {
        event.preventDefault()
        field.setRangeText(continued.insert, continued.from, continued.to, 'end')
        field.setSelectionRange(continued.cursor, continued.cursor)
        updateBody(field.value)
        return
      }
    }
    const wrapped = wrapSelection(field.value, field.selectionStart, field.selectionEnd, event.key)
    if (!wrapped) return
    event.preventDefault()
    const start = field.selectionStart,
      end = field.selectionEnd
    field.setRangeText(wrapped.insert, start, end, 'preserve')
    field.setSelectionRange(wrapped.from, wrapped.to)
    updateBody(field.value)
  }
  async function importFiles(files, { openExistingIfSame = false } = {}) {
    setImportError('')
    const failures = []
    for (const file of files) {
      try {
        const body = await readNoteFile(file, persistence.invoke)
        const baseName = file.name.replace(/\.(md|markdown|txt)$/i, '') || 'new note'
        const name = headingFileName(body) ?? `${baseName}.md`
        const existing = current.current.notes.find(
          (note) => note.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
        )
        if (!existing) createNote(name, body)
        else if (
          (typeof openExistingIfSame === 'function'
            ? openExistingIfSame(file)
            : openExistingIfSame) &&
          existing.body === body
        )
          openNote(existing.id)
        else if (conflictRef.current) conflictQueue.current.push({ name, body, id: existing.id })
        else openConflict({ name, body, id: existing.id })
      } catch (cause) {
        failures.push(`${file.name}: ${friendlyError(cause, t('error.readFile'))}`)
      }
    }
    if (failures.length) setImportError(failures.join('\n'))
    return failures
  }
  /** Copies a file opened in place into the notes; the original stays where it is. */
  function copyExternalToNotes(id = current.current.activeId) {
    const note = current.current.notes.find((item) => item.id === id)
    if (!note || !isExternalNote(note)) return
    noteHistory.record(note, note.body, note.body, 'copia')
    createNote(note.name, note.body)
  }
  const importFilesRef = useRef(importFiles)
  importFilesRef.current = importFiles
  /** Opens files in place: the note keeps saving to the file it came from. */
  function openExternalFiles(files) {
    const old = current.current
    let notes = old.notes
    const ids = []
    for (const file of files) {
      const existing = notes.find((note) => note.external?.path === file.path)
      if (existing) {
        ids.push(existing.id)
        continue
      }
      const note = externalNote({
        id: crypto.randomUUID(),
        name: uniqueName(notes, file.name),
        path: file.path,
        contents: file.contents,
      })
      notes = [...notes, note]
      ids.push(note.id)
    }
    if (!ids.length) return
    setReleaseDoc(null)
    setAdminTab((prev) => (prev === 'active' ? 'background' : prev))
    setChangelogTab((prev) => (prev === 'active' ? 'background' : prev))
    commit({
      ...old,
      notes,
      openIds: [...old.openIds, ...ids.filter((id) => !old.openIds.includes(id))],
      activeId: ids.at(-1),
    })
    if (mode !== 'visual' && mode !== 'source') setMode('visual')
    setTimeout(focusEditor, 0)
  }
  const openExternalFilesRef = useRef(openExternalFiles)
  openExternalFilesRef.current = openExternalFiles

  useEffect(() => {
    if (!persistence.invoke) return
    let active = true
    let unlisten = () => {}
    let draining = false
    let drainAgain = false

    async function drainOpenedFiles() {
      if (draining) {
        drainAgain = true
        return
      }
      draining = true
      do {
        drainAgain = false
        try {
          const files = await persistence.invoke('take_opened_files')
          if (!active || files.length === 0) continue
          const failures = []
          const importable = []
          const inPlace = []
          for (const file of files) {
            if (file.error)
              failures.push(`${file.name}: ${friendlyError(file.error, t('error.readFile'))}`)
            else if (file.sameNotesFolder)
              importable.push({
                name: file.name,
                sameNotesFolder: true,
                text: async () => file.contents,
              })
            else inPlace.push(file)
          }
          if (inPlace.length) openExternalFilesRef.current(inPlace)
          failures.push(
            ...(await importFilesRef.current(importable, {
              openExistingIfSame: (file) => file.sameNotesFolder,
            })),
          )
          if (active && failures.length) setImportError(failures.join('\n'))
        } catch (cause) {
          if (active) setImportError(friendlyError(cause, t('error.readFile')))
        }
      } while (active && drainAgain)
      draining = false
    }

    const handleWindowFocus = () => {
      drainOpenedFiles()
    }
    window.addEventListener('focus', handleWindowFocus)

    listen('open-note-files', drainOpenedFiles)
      .then((stop) => {
        if (!active) return stop()
        unlisten = stop
        drainOpenedFiles()
      })
      .catch((cause) => {
        if (active) setImportError(friendlyError(cause, t('error.readFile')))
      })

    return () => {
      active = false
      window.removeEventListener('focus', handleWindowFocus)
      unlisten()
    }
  }, [persistence])
  function openConflict(next) {
    conflictRef.current = next
    setConflict(next)
  }
  async function switchFolder(change) {
    if (switching || imageBusy) return
    setSwitching(true)
    setFolderError('')
    try {
      await writer.current.whenIdle()
      const failure = await persistence.save(current.current)
      if (failure) throw new Error(failure)
      if (await change()) window.location.reload()
    } catch (cause) {
      setFolderError(friendlyError(cause))
    } finally {
      setSwitching(false)
    }
  }
  function chooseFolder() {
    return switchFolder(() =>
      connectVault(
        persistence.invoke,
        (count) =>
          ask({
            kind: 'confirm',
            message: t('dialog.folderCopy', { count }),
            confirmLabel: t('dialog.folderCopyConfirm'),
            cancelLabel: t('dialog.folderCopyDecline'),
            dismissLabel: t('dialog.cancel'),
          }),
        current.current,
      ),
    )
  }
  function useAppStorage() {
    return switchFolder(async () => {
      await persistence.invoke(VAULT_DISCONNECT)
      return true
    })
  }
  function showImages() {
    setSidebarSection('images')
    updatePrefs({ sidebarVisible: true })
  }
  function refreshImages() {
    clearImageCache()
    setImageVersion((value) => value + 1)
  }
  async function openDroppedNotes(files) {
    const opened = []
    const failures = []
    for (const file of files) {
      try {
        opened.push(await persistence.invoke('note_open_dropped', { path: file.nativePath }))
      } catch (cause) {
        failures.push(`${file.name}: ${friendlyError(cause, t('error.readFile'))}`)
      }
    }
    if (opened.length) openExternalFilesRef.current(opened)
    if (failures.length) setImportError(failures.join('\n'))
  }
  function routeNoteDrop(files, position) {
    const target = document.elementFromPoint(position.x, position.y)
    if (!target?.closest('.editor-shell')) return openDroppedNotes(files)
    // Dropped into the text, the intent is unclear: editing the original and importing a
    // copy both make sense, so the user decides.
    toast(t('drop.ask'), {
      id: 'note-drop',
      duration: 15000,
      action: { label: t('drop.openInPlace'), onClick: () => openDroppedNotes(files) },
      cancel: { label: t('drop.import'), onClick: () => importFilesRef.current(files) },
    })
  }
  const nativeDropHandler = useRef(null)
  nativeDropHandler.current = (dropped, position) => {
    const { notes, others } = splitDrop(dropped)
    if (notes.length && !blocked && !switching) routeNoteDrop(notes, position)
    if (
      others.length &&
      document.elementFromPoint(position.x, position.y)?.closest('.editor-pane-secondary')
    ) {
      setImportError(t('tabs.sideReadOnlyImage'))
      return
    }
    if (others.length)
      routeNativeImageDrop(others, position, (files, point) => {
        const view = columnViewAt(document.elementFromPoint(point.x, point.y))
        if (view) {
          const pos = view.posAtCoords({ x: point.x, y: point.y })
          if (pos != null) view.dispatch({ selection: { anchor: pos } })
          void addColumnImages(files, view, openId())
        } else
          addImages(
            files,
            insertionPoint({ dataTransfer: true, clientX: point.x, clientY: point.y }),
          )
      })
  }
  useEffect(() => {
    if (!persistence.invoke) return
    let disposed = false
    let unlisten = () => {}
    listenNativeImageDrops((files, position) => nativeDropHandler.current(files, position))
      .then((stop) => {
        if (disposed) stop()
        else unlisten = stop
      })
      .catch((cause) => setImportError(String(cause.message ?? cause)))
    return () => {
      disposed = true
      unlisten()
    }
  }, [persistence.invoke])
  function insertionPoint(event) {
    if (mode === 'source' && editorRef.current)
      return { from: editorRef.current.selectionStart, to: editorRef.current.selectionEnd }
    if (mode === 'visual' && visualRef.current) {
      const view = visualRef.current
      const at = event?.dataTransfer
        ? view.posAtCoords({ x: event.clientX, y: event.clientY })
        : null
      return at === null || at === undefined
        ? { from: view.state.selection.main.from, to: view.state.selection.main.to }
        : { from: at, to: at }
    }
    return { from: active?.body.length ?? 0, to: active?.body.length ?? 0 }
  }
  function pickImages() {
    imagePoint.current = insertionPoint()
    imageInput.current?.click()
  }
  function insertMarkdown(text, point = insertionPoint(), noteId = active?.id) {
    const note = noteById(noteId)
    if (!note || note.readOnly) return
    const titleEnd = noteTitleEnd(note.body)
    const from = Math.max(titleEnd, Math.min(point.from, note.body.length)),
      to = Math.max(from, Math.min(point.to, note.body.length))
    const insert = formatImageInsertion(note.body, from, to, text)
    if (mode === 'visual' && openId() === noteId && visualRef.current) {
      visualRef.current.dispatch({
        changes: { from, to, insert },
        selection: { anchor: from + insert.length },
        userEvent: 'input.paste',
        scrollIntoView: true,
      })
      visualRef.current.focus()
    } else if (mode === 'source' && openId() === noteId && editorRef.current) {
      const field = editorRef.current
      field.focus()
      field.setSelectionRange(from, to)
      if (!document.execCommand('insertText', false, insert)) {
        updateBody(note.body.slice(0, from) + insert + note.body.slice(to))
      }
    } else {
      const next = note.body.slice(0, from) + insert + note.body.slice(to)
      if (note.shared) updateBody(next, undefined, undefined, noteId)
      else
        commit({
          ...current.current,
          notes: current.current.notes.map((item) =>
            item.id === noteId ? { ...item, body: next, revision: item.revision + 1 } : item,
          ),
        })
      if (mode === 'source')
        setTimeout(() => {
          editorRef.current?.focus()
          editorRef.current?.setSelectionRange(from + insert.length, from + insert.length)
        }, 0)
    }
    return { from: from + insert.length, to: from + insert.length }
  }
  async function addImages(files, point = insertionPoint(), noteId = active?.id) {
    await importImages(files, point, noteId)
  }
  async function addColumnImages(files, view, noteId) {
    if (imageBusy || blocked || switching || !view || view.state.readOnly) return
    setImageBusy(true)
    setImportError('')
    try {
      for (const file of files) {
        const src = await importImage(file, persistence.invoke)
        if (!view.dom.isConnected || openId() !== noteId)
          throw new Error(t('columns.imageInterrupted'))
        commit({
          ...current.current,
          assets: [...(current.current.assets ?? []), { name: file.name, src }],
        })
        const selection = view.state.selection.main
        const text = markdownImage(file.name, src)
        view.dispatch({
          changes: { from: selection.from, to: selection.to, insert: text },
          selection: { anchor: selection.from + text.length },
          userEvent: 'input.paste',
        })
      }
      refreshImages()
    } catch (cause) {
      setImportError(String(cause.message ?? cause))
    } finally {
      setImageBusy(false)
    }
  }
  async function pasteNativeClipboard(columnView = null) {
    if (
      clipboardBusy.current ||
      imageBusy ||
      blocked ||
      switching ||
      !active ||
      active.readOnly ||
      !document.hasFocus() ||
      document.visibilityState === 'hidden'
    )
      return
    const focusEpoch = clipboardFocusEpoch.current
    const point = columnView
      ? { from: columnView.state.selection.main.from, to: columnView.state.selection.main.to }
      : insertionPoint()
    const columnSnapshot = columnView?.state.doc.toString()
    const noteId = active.id
    const editorMode = mode
    const view = visualRef.current
    const field = editorRef.current
    clipboardBusy.current = true
    setImportError('')
    try {
      const contents = await readNativeClipboard(persistence.invoke)
      if (
        focusEpoch !== clipboardFocusEpoch.current ||
        !document.hasFocus() ||
        document.visibilityState === 'hidden'
      )
        return
      if (contents?.kind === 'image') {
        if (columnView) await addColumnImages(contents.files, columnView, noteId)
        else await addImages(contents.files, point, noteId)
      } else if (contents?.kind === 'text' && openId() === noteId) {
        if (columnView) {
          if (!columnView.dom.isConnected) return
          if (columnView.state.doc.toString() !== columnSnapshot) {
            setImportError(t('columns.pasteInterrupted'))
            return
          }
          columnView.focus()
          columnView.dispatch({ selection: { anchor: point.from, head: point.to } })
          const clipboardData = new DataTransfer()
          clipboardData.setData('text/plain', contents.text)
          pasteIntentGuard.dispatchPaste(
            columnView.contentDOM,
            new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
          )
        } else if (editorMode === 'visual' && view === visualRef.current) {
          view.focus()
          view.dispatch({ selection: { anchor: point.from, head: point.to } })
          const clipboardData = new DataTransfer()
          clipboardData.setData('text/plain', contents.text)
          pasteIntentGuard.dispatchPaste(
            view.contentDOM,
            new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
          )
        } else if (editorMode === 'source' && field === editorRef.current && field) {
          field.focus()
          field.setSelectionRange(point.from, point.to)
          if (!document.execCommand('insertText', false, contents.text)) {
            field.setRangeText(contents.text, point.from, point.to, 'end')
            updateBody(field.value)
          }
        }
      }
    } catch (cause) {
      setImportError(String(cause.message ?? cause))
    } finally {
      clipboardBusy.current = false
    }
  }
  async function renameImage(image) {
    const proposed = (
      await ask({ kind: 'prompt', label: t('images.rename'), initial: image.name })
    )?.trim()
    if (!proposed || proposed === image.name) return
    setImageBusy(true)
    try {
      let src = image.src
      if (persistence.invoke && image.src.startsWith('assets/')) {
        const extension = image.src.split('.').pop()
        src = `assets/${crypto.randomUUID()}.${extension}`
        const url = await resolveImage(image.src)
        await persistence.invoke('image_write', { name: src, bytes: dataUrlBytes(url) })
      }
      const document = replaceDocumentImage(current.current, image.src, src)
      const assets = (document.assets ?? []).filter((asset) => asset.src !== src)
      commit({ ...document, assets: [...assets, { src, name: proposed }] })
      setSelectedImage(src)
      const failure = await writer.current.whenIdle()
      if (failure) throw new Error(failure)
      if (src !== image.src) await persistence.invoke('image_delete', { name: image.src })
      refreshImages()
    } catch (cause) {
      setImportError(String(cause.message ?? cause))
    } finally {
      setImageBusy(false)
    }
  }

  async function deleteImage(image) {
    if (
      !(await ask({
        kind: 'confirm',
        message: t(
          image.noteIds.length && /^(data:|https?:)/i.test(image.src)
            ? 'images.deleteEmbeddedConfirm'
            : image.noteIds.length
              ? 'images.deleteUsedConfirm'
              : 'images.deleteConfirm',
          {
            name: image.name,
          },
        ),
        confirmLabel: t('images.delete'),
      }))
    )
      return
    await removeImages([image], image.noteIds.length > 0)
  }
  async function deleteUnusedImages(images) {
    if (
      !images.length ||
      !(await ask({
        kind: 'confirm',
        message: t('images.cleanConfirm', { count: images.length }),
        confirmLabel: t('images.delete'),
      }))
    )
      return
    await removeImages(images)
  }
  async function removeImages(images, force = false) {
    setImageBusy(true)
    setImportError('')
    toast.dismiss('image-delete')
    try {
      const failure = await writer.current.whenIdle()
      if (failure) throw new Error(failure)
      for (const image of images) {
        if (
          !force &&
          noteImages(allNotes(current.current)).some((entry) => entry.src === image.src)
        )
          throw new Error(t('images.protected'))
        const document = removeDocumentImage(current.current, image.src)
        commit({
          ...document,
          assets: (current.current.assets ?? []).filter(
            (asset) => normalizeImageSource(asset.src) !== image.src,
          ),
        })
        const saveFailure = await writer.current.whenIdle()
        if (saveFailure) throw new Error(saveFailure)
        if (persistence.invoke && !/^(data:|https?:)/i.test(image.src))
          await persistence.invoke('image_delete', { name: normalizeImageSource(image.src), force })
      }
      setSelectedImage(null)
      refreshImages()
    } catch (cause) {
      toast.error(t('images.deleteFailed', { error: friendlyError(cause) }), {
        id: 'image-delete',
        duration: 10000,
      })
    } finally {
      setImageBusy(false)
    }
  }
  async function downloadImage(image) {
    try {
      const url = await resolveImage(image.src)
      const response = await fetch(url)
      if (!response.ok) throw new Error(t('images.unavailable'))
      download(
        image.name,
        await response.blob(),
        response.headers.get('content-type') ?? 'image/png',
      )
    } catch (cause) {
      setImportError(String(cause.message ?? cause))
    }
  }
  useEffect(() => {
    if (sidebarSection !== 'images' || !sidebarVisible || !persistence.invoke) return
    let stopped = false
    let pending = false
    const load = async () => {
      if (pending || document.visibilityState === 'hidden') return
      pending = true
      try {
        const names = await persistence.invoke('image_list')
        if (!stopped)
          setDiskImages((previous) => {
            const next = names.map((src) => ({ src, name: src.split('/').at(-1) }))
            return JSON.stringify(previous) === JSON.stringify(next) ? previous : next
          })
      } catch (cause) {
        if (!stopped) setImportError(String(cause))
      } finally {
        pending = false
        if (!stopped) setImagesLoading(false)
      }
    }
    setImagesLoading(true)
    void load()
    const onFocus = () => {
      void load()
    }
    const timer = setInterval(onFocus, 15000)
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      stopped = true
      clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [sidebarSection, sidebarVisible, imageVersion, persistence])
  function resolveSync(choice) {
    const [conflict, ...rest] = syncConflicts
    setSyncConflicts(rest)
    const note = current.current.notes.find((note) => note.id === conflict.id)
    if (note) {
      noteHistory.record(note, note.body, note.body, 'conflito')
      if (typeof conflict.external === 'string')
        noteHistory.record(note, conflict.external, conflict.external, 'conflito')
    }
    commit(persistence.sync.resolve(current.current, conflict, choice), 'disco')
  }
  async function downloadBackup() {
    if (backupBusy.current) return
    backupBusy.current = true
    toast.loading(t('backup.preparing'), { id: 'backup-download' })
    try {
      download(
        'sloth-note-backup.json',
        await createFullBackup(current.current, persistence.invoke),
        'application/json;charset=utf-8',
      )
      toast.success(t('backup.downloadStarted'), { id: 'backup-download', duration: 10000 })
    } catch (cause) {
      toast.error(t('backup.failed', { error: friendlyError(cause) }), {
        id: 'backup-download',
        duration: Infinity,
      })
    } finally {
      backupBusy.current = false
    }
  }
  function downloadNotesBackup() {
    try {
      download(
        'sloth-note-backup-notas.json',
        createBackup(current.current),
        'application/json;charset=utf-8',
      )
      toast.success(t('backup.notesDownloadStarted'), { id: 'backup-download', duration: 10000 })
    } catch (cause) {
      toast.error(t('backup.failed', { error: friendlyError(cause) }), {
        id: 'backup-download',
        duration: Infinity,
      })
    }
  }
  async function restoreBackup(file) {
    if (!file) return
    setImportError('')
    try {
      const bundle = readBackupBundle(await file.text())
      let restored = bundle.document
      const confirmed = await ask({
        kind: 'confirm',
        message: t('dialog.backupReplace', {
          notes: restored.notes.length,
          trash: restored.trash.length,
        }),
        confirmLabel: t('dialog.backupReplaceConfirm'),
      })
      if (!confirmed) return
      restored = await restoreBackupImages(bundle, persistence.invoke)
      commit(restored)
      refreshImages()
      if (mode === 'reading') setMode('visual')
      setFindOpen(false)
      setSidebarSection('notes')
    } catch (cause) {
      setImportError(friendlyError(cause, t('error.readBackup')))
    }
  }
  function resolveConflict(replace) {
    if (!conflict) return
    if (replace) {
      const old = current.current
      commit({
        ...old,
        notes: old.notes.map((note) =>
          note.id === conflict.id
            ? { ...note, body: conflict.body, revision: note.revision + 1 }
            : note,
        ),
        openIds: old.openIds.includes(conflict.id) ? old.openIds : [...old.openIds, conflict.id],
        activeId: conflict.id,
      })
      if (mode === 'reading') setMode('visual')
    } else createNote(conflict.name, conflict.body)
    closeConflict()
  }
  function closeConflict() {
    const next = conflictQueue.current.shift() ?? null
    conflictRef.current = next
    setConflict(next)
    if (next) return
    setTimeout(() => menuButton.current?.focus(), 0)
  }
  async function copyCode(source) {
    try {
      await navigator.clipboard.writeText(source)
      toast.success(t('code.copied'), { id: 'copy', duration: 1800 })
    } catch {
      toast.error(t('code.copyFailed'), { id: 'copy' })
    }
  }
  function openPalette() {
    returnFocus.current = menuOpen ? menuButton.current : document.activeElement
    setQuery('')
    setSelected(0)
    setPalette(true)
  }
  function closePalette() {
    setPalette(false)
    setTimeout(
      () => (returnFocus.current?.isConnected ? returnFocus.current : menuButton.current)?.focus(),
      0,
    )
  }
  function closeCommands() {
    setCommandsOpen(false)
    setTimeout(
      () => (returnFocus.current?.isConnected ? returnFocus.current : menuButton.current)?.focus(),
      0,
    )
  }
  function closeMenu(restoreFocus = true) {
    setMenuOpen(false)
    if (restoreFocus)
      setTimeout(() => {
        if (!document.querySelector('[role="dialog"]')) menuButton.current?.focus()
      }, 0)
  }
  function toggleMainMenu() {
    if (document.querySelector('[aria-modal="true"]')) return
    if (menuOpen) closeMenu()
    else {
      setFocusMode(false)
      setMenuOpen(true)
    }
  }
  useLayoutEffect(() => {
    const view = mode !== 'source' ? visualRef.current : null
    const field = mode === 'source' ? editorRef.current : null
    const text = view
      ? view.state.selection.ranges
          .filter((range) => !range.empty)
          .map((range) => view.state.doc.sliceString(range.from, range.to))
          .join('\n')
      : field
        ? field.value.slice(field.selectionStart, field.selectionEnd)
        : ''
    setSelectedText({ id: active?.id, mode, text })
  }, [active?.id, mode])
  function updateSelectionStatistics(text) {
    setSelectedText((previous) =>
      previous.id === active?.id && previous.mode === mode && previous.text === text
        ? previous
        : { id: active?.id, mode, text },
    )
  }
  function captureSearchSelection(selection) {
    if (!findOpen || !selection || selection.to <= selection.from) return
    setFindOptions((options) => ({ ...options, scope: { from: selection.from, to: selection.to } }))
  }
  function searchAllNotes() {
    if (focusMode) setFocusSidebarOpen(true)
    else updatePrefs({ sidebarVisible: true })
    setSidebarSection('notes')
    setTimeout(() => {
      sidebarSearchRef.current?.focus()
      sidebarSearchRef.current?.select()
    }, 0)
  }
  function openNoteSearch(noteId, query) {
    openNote(noteId)
    if (mode === 'reading') setMode('visual')
    setFindQuery(query)
    setFindOptions({
      caseSensitive: false,
      wholeWord: false,
      regex: false,
      preserveCase: false,
      selectionOnly: false,
      scope: null,
    })
    setFindIndex(0)
    setReplaceOpen(false)
    setFindOpen(true)
  }
  function findSelectedOccurrence(text, from) {
    const options = {
      caseSensitive: true,
      wholeWord: false,
      regex: false,
      preserveCase: false,
      selectionOnly: false,
      scope: null,
    }
    const index = searchNote(active.body, text, options).matches.findIndex(
      (match) => match.start === from,
    )
    preserveFindSelection.current = true
    setFindQuery(text)
    setFindOptions(options)
    setFindIndex(Math.max(0, index))
    setFindOpen(true)
  }
  function openFind(replace = false) {
    setReplaceOpen(replace)
    const columnSelection =
      mode !== 'source' ? columnSelectionAt(document.activeElement, visualRef.current) : null
    const selection =
      mode !== 'source'
        ? (columnSelection ?? visualRef.current?.state.selection.main)
        : mode === 'source' && editorRef.current
          ? { from: editorRef.current.selectionStart, to: editorRef.current.selectionEnd }
          : null
    const editorFocused =
      mode !== 'source'
        ? Boolean(columnSelection || visualRef.current?.hasFocus)
        : document.activeElement === editorRef.current
    if (!findOpen || editorFocused) {
      const selectedText =
        selection && selection.to > selection.from
          ? active?.body.slice(selection.from, selection.to)
          : ''
      if (selectedText) setFindQuery(selectedText)
    }
    if (!findOpen || (editorFocused && selection && selection.to > selection.from)) {
      setFindOptions((options) => ({
        ...options,
        selectionOnly: findOpen && options.selectionOnly,
        scope:
          selection && selection.to > selection.from
            ? { from: selection.from, to: selection.to }
            : null,
      }))
    }
    setMenuOpen(false)
    if (mode === 'reading') setMode('visual')
    setFindOpen(true)
    setFindIndex(0)
    setTimeout(() => {
      const input = replace ? replaceInput.current : findInput.current
      input?.focus({ preventScroll: true })
      input?.select()
    }, 0)
  }
  function closeFind() {
    setFindOpen(false)
    setTimeout(focusEditor, 0)
  }
  function currentMatches() {
    return active ? searchNote(active.body, findQuery, findOptions).matches : []
  }
  function revealSourceMatch(match, index) {
    const field = editorRef.current
    const marker = document.querySelector(`[data-search-index="${index}"]`)
    if (!field || !marker) return
    field.setSelectionRange(match.start, match.end)
    field.scrollTop = marker.offsetTop - field.clientHeight / 2
    field.previousElementSibling.scrollTop = field.scrollTop
    const rect = marker.getBoundingClientRect()
    const top = (document.querySelector('.find-dialog')?.getBoundingClientRect().bottom ?? 80) + 24
    const bottom = window.innerHeight - 70
    if (rect.top < top || rect.bottom > bottom)
      window.scrollBy({ top: rect.top - (top + bottom) / 2, behavior: 'instant' })
  }
  function selectFind(index = findIndex) {
    const matches = currentMatches()
    if (!matches.length) return
    const safeIndex = (index + matches.length) % matches.length
    const match = matches[safeIndex]
    if (mode === 'source' && editorRef.current) revealSourceMatch(match, safeIndex)
    else if (visualRef.current && !revealColumnMatch(visualRef.current, match))
      revealSearchMatch(visualRef.current, match)
    findInput.current?.focus({ preventScroll: true })
    setFindIndex(safeIndex)
  }
  function replaceFind(all = false) {
    if (!active || active.readOnly) return
    const matches = currentMatches()
    if (!matches.length) return
    findNavigation.current = null
    const selected = all ? matches : [matches[Math.min(findIndex, matches.length - 1)]]
    const changes = selected.map((match) => ({
      from: match.start,
      to: match.end,
      insert: replacementText(active.body, match, replacement, findOptions),
    }))
    const changeSet = ChangeSet.of(changes, active.body.length)
    const nextOptions = { ...findOptions, scope: mapSearchScope(findOptions.scope, changeSet) }
    if (mode === 'visual' && visualRef.current) {
      visualRef.current.dispatch({ changes: changeSet, userEvent: 'input.replace' })
    } else {
      let body = active.body
      for (const change of [...changes].reverse())
        body = body.slice(0, change.from) + change.insert + body.slice(change.to)
      const field = editorRef.current
      pendingSearchChanges.current = changeSet
      if (field && body.startsWith('# ')) {
        field.focus({ preventScroll: true })
        field.setSelectionRange(2, active.body.length)
        if (!document.execCommand('insertText', false, body.slice(2))) updateBody(body)
        findInput.current?.focus({ preventScroll: true })
      } else updateBody(body)
      pendingSearchChanges.current = null
    }
    if (!all) {
      const nextStart = changes[0].from + changes[0].insert.length
      let body =
        active.body.slice(0, changes[0].from) + changes[0].insert + active.body.slice(changes[0].to)
      const next = searchNote(body, findQuery, nextOptions).matches.findIndex(
        (match) =>
          match.start >= nextStart &&
          (match.start > changes[0].from || changes[0].to > changes[0].from),
      )
      setFindIndex(Math.max(0, next))
    } else setFindIndex(0)
  }
  useEffect(() => {
    setFindOptions((options) =>
      options.scope ? { ...options, scope: null, selectionOnly: false } : options,
    )
  }, [active?.id])
  const findResult = useMemo(
    () => searchNote(active?.body ?? '', findQuery, findOptions),
    [active?.body, findQuery, findOptions],
  )
  useEffect(() => {
    const view = mode !== 'source' ? visualRef.current : null
    const matches = findOpen ? findResult.matches : []
    const index = Math.min(findIndex, Math.max(0, matches.length - 1))
    if (index !== findIndex) setFindIndex(index)
    const navigationKey = JSON.stringify([
      findOpen,
      findQuery,
      { ...findOptions, scope: null },
      index,
      mode,
      active?.id,
    ])
    const navigate = !preserveFindSelection.current && navigationKey !== findNavigation.current
    preserveFindSelection.current = false
    findNavigation.current = navigationKey
    if (view) {
      setColumnHighlights(view, {
        matches,
        index,
        scope: findOpen && findOptions.selectionOnly ? findOptions.scope : null,
      })
      view.dispatch({
        effects: setSearchHighlights.of({
          matches,
          index,
          scope: findOpen && findOptions.selectionOnly ? findOptions.scope : null,
        }),
      })
      if (navigate && matches[index] && !revealColumnMatch(view, matches[index]))
        revealSearchMatch(view, matches[index])
    } else if (navigate && findOpen && matches[index]) {
      revealSourceMatch(matches[index], index)
    }
  }, [findOpen, findQuery, findOptions, findResult, findIndex, mode, active?.id])
  function runMenu(action, restoreFocus = true) {
    setMenuOpen(false)
    action()
    if (restoreFocus)
      setTimeout(() => {
        if (!document.querySelector('[role="dialog"]')) menuButton.current?.focus()
      }, 0)
  }
  function toggleFocusMode() {
    const view = mode !== 'source' ? visualRef.current : null
    const position = view?.state.selection.main.head
    const before = view && view.coordsAtPos(position)
    setFocusMode((value) => !value)
    setMenuOpen(false)
    requestAnimationFrame(() => {
      if (mode !== 'reading') focusEditor()
      else document.querySelector('.editor-shell')?.focus({ preventScroll: true })
      if (view && before)
        view.requestMeasure({
          read: () => view.coordsAtPos(position),
          write: (after) => {
            if (after) window.scrollBy({ top: after.top - before.top, behavior: 'instant' })
          },
        })
    })
  }
  // The task template marks the note it was applied to as a task note (ADR 0033).
  function markTaskNote() {
    const note = noteById(openId())
    const next = note && makeTaskNote(note.body, { language: currentLanguage() })
    if (next && next !== note.body) updateBody(next, undefined, undefined, note.id)
  }
  // "Quadro" is remembered per note (prefs.boardNotes); the other modes stay global.
  const lastTextMode = useRef('visual')
  function changeMode(next) {
    if (next !== 'board') lastTextMode.current = next
    if (active) {
      const boardNotes = { ...prefs.boardNotes }
      if (next === 'board') boardNotes[active.id] = true
      else delete boardNotes[active.id]
      if (Boolean(prefs.boardNotes?.[active.id]) !== (next === 'board')) updatePrefs({ boardNotes })
    }
    setMode(next)
    setMenuOpen(false)
  }
  useEffect(() => {
    const board = Boolean(active && active.id !== safeSource && prefs.boardNotes?.[active.id])
    setMode((current) => (board ? 'board' : current === 'board' ? lastTextMode.current : current))
    // Only the note being shown decides; changing the preference itself goes through changeMode.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id])
  async function resetDamagedStorage() {
    const failure = await persistence.save(current.current)
    setError(failure)
    if (!failure) setBlocked(false)
  }

  // Pick up notes changed outside the app: on a timer and when the window regains focus.
  useEffect(() => {
    const sync = persistence.sync
    if (!sync) return
    let stopped = false
    let running = false
    let forceScan = Boolean(error)
    async function poll() {
      if (running || stopped || switching || document.visibilityState === 'hidden') return
      running = true
      try {
        await writer.current.whenIdle({ flush: false })
        if (stopped) return
        const files = await sync.scan({ force: forceScan })
        if (files === null || stopped) return
        forceScan = false
        const result = sync.merge(current.current, files)
        if (result.changed) commit(result.document, 'disco')
        setSyncConflicts(result.conflicts)
        setFolderError('')
      } catch (cause) {
        setFolderError(friendlyError(cause))
      } finally {
        running = false
      }
    }
    const timer = setInterval(poll, 2500)
    window.addEventListener('focus', poll)
    if (forceScan) void poll()
    return () => {
      stopped = true
      clearInterval(timer)
      window.removeEventListener('focus', poll)
    }
    // commit only touches refs and state setters, so it is stable enough to skip here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persistence, switching, error])
  // Files opened in place can change on disk: follow them, and ask when both sides changed.
  useEffect(() => {
    const externals = persistence.externals
    if (!externals) return
    let stopped = false
    let running = false
    async function check() {
      if (running || stopped || switching || document.visibilityState === 'hidden') return
      if (!current.current.notes.some(isExternalNote)) return
      running = true
      try {
        await writer.current.whenIdle({ flush: false })
        const result = await externals.check(current.current)
        if (stopped) return
        if (result.document !== current.current) commit(result.document, 'disco-externo')
        for (const { id, name, disk } of result.conflicts) {
          const existing = current.current.notes.find((note) => note.id === id)
          if (existing) {
            noteHistory.record(existing, existing.body, existing.body, 'conflito')
            noteHistory.record(existing, disk, disk, 'conflito')
          }
          const settle = (useDisk) => {
            const note = current.current.notes.find((note) => note.id === id)
            if (useDisk && note) noteHistory.record(note, note.body, disk, 'disco-externo')
            externals.accept(id, disk)
            const doc = current.current
            commit(
              useDisk
                ? {
                    ...doc,
                    notes: doc.notes.map((note) =>
                      note.id === id
                        ? {
                            ...note,
                            body: disk,
                            revision: note.revision + 1,
                            external: { ...note.external, seen: disk },
                          }
                        : note,
                    ),
                  }
                : {
                    ...doc,
                    notes: doc.notes.map((note) =>
                      note.id === id
                        ? {
                            ...note,
                            revision: note.revision + 1,
                            external: { ...note.external, seen: disk },
                          }
                        : note,
                    ),
                  },
            )
          }
          toast(t('external.changed', { name }), {
            id: `external-${id}`,
            duration: Infinity,
            action: { label: t('external.useDisk'), onClick: () => settle(true) },
            cancel: { label: t('external.keepMine'), onClick: () => settle(false) },
          })
        }
      } catch {
        // A file that cannot be read is reported by the next save.
      } finally {
        running = false
      }
    }
    const timer = setInterval(check, 4000)
    window.addEventListener('focus', check)
    return () => {
      stopped = true
      clearInterval(timer)
      window.removeEventListener('focus', check)
    }
    // commit only touches refs and state setters, so it is stable enough to skip here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persistence, switching])
  const toastActions = useRef({})
  toastActions.current = {
    confirmClose: () =>
      ask({
        kind: 'confirm',
        message: t(
          persistence.saveIssue?.localSaved ? 'window.closePendingConfirm' : 'window.closeConfirm',
        ),
        confirmLabel: t('window.closeWithoutSaving'),
        cancelLabel: t('dialog.cancel'),
      }),
    downloadNotesBackup,
    retrySave: () => writer.current.write(current.current),
    downloadDamaged: () =>
      download('sloth-note-damaged.json', damaged.current, 'application/json;charset=utf-8'),
    resetDamagedStorage,
    openFolder: () => setFolderOpen(true),
    useAppStorage,
  }
  useEffect(() => {
    if (!error) {
      toast.dismiss('storage')
      return
    }
    const run = (name) => () => toastActions.current[name]()
    const detail = error.replace(/[.!?]+\s*$/, '')
    const message = persistence.saveIssue?.localSaved
      ? t('error.externalSaved', { error: detail })
      : blocked && damaged.current !== null
        ? t('error.damaged', { error: detail })
        : t('error.storage', {
            error: detail,
            label:
              persistence.label === 'this browser' ? t('error.thisBrowser') : persistence.label,
          })
    toast.error(message, {
      id: 'storage',
      duration: Infinity,
      description: (
        <ToastButtons
          items={[
            [t('backup.downloadNotes'), run('downloadNotesBackup')],
            ...(!blocked ? [[t('error.retryStorage'), run('retrySave')]] : []),
            ...(blocked && damaged.current !== null
              ? [[t('error.downloadStored'), run('downloadDamaged')]]
              : []),
            ...(blocked ? [[t('error.replaceStorage'), run('resetDamagedStorage')]] : []),
          ]}
        />
      ),
    })
  }, [error, blocked, persistence])
  useEffect(() => {
    const problem = persistence.vaultProblem
    if (!problem) return
    const run = (name) => () => toastActions.current[name]()
    toast.error(t('error.vaultMissing', { path: problem.path }), {
      id: 'vault',
      duration: Infinity,
      description: (
        <ToastButtons
          items={[
            [t('menu.folder'), run('openFolder')],
            [t('folder.useAppStorage'), run('useAppStorage')],
          ]}
        />
      ),
    })
  }, [persistence.vaultProblem])
  useEffect(() => {
    if (folderError)
      toast.error(t('error.folder', { error: folderError }), { id: 'folder', duration: 10000 })
    else toast.dismiss('folder')
  }, [folderError])
  useEffect(() => {
    if (importError)
      toast.error(t('error.import', { error: importError }), { id: 'import', duration: 10000 })
    else toast.dismiss('import')
  }, [importError])
  useTheme(prefs.theme)
  useEffect(() => {
    if (palette) search.current?.focus()
  }, [palette])
  useEffect(() => {
    if (palette) document.querySelector('.results .selected')?.scrollIntoView({ block: 'nearest' })
  }, [palette, query, selected])
  useEffect(() => {
    if (conflict) conflictFirst.current?.focus()
  }, [conflict])
  useEffect(() => {
    if (menuOpen) menuFirst.current?.focus()
  }, [menuOpen])
  useEffect(() => {
    if (!menuOpen) return
    const onPointer = (event) => {
      if (!menuWrap.current?.contains(event.target)) closeMenu(false)
    }
    document.addEventListener('pointerdown', onPointer)
    return () => document.removeEventListener('pointerdown', onPointer)
  }, [menuOpen])
  useEffect(() => {
    const onKey = (event) => {
      if (event.target.closest?.('.ai-preview')) return
      if (conflict) {
        if (event.key === 'Escape') closeConflict()
        return
      }
      if (menuOpen && event.key === 'Escape') {
        closeMenu()
        return
      }
      if (desk && event.key === 'Escape') {
        event.preventDefault()
        setDesk(null)
        return
      }
      if (
        desk ||
        asking ||
        folderOpen ||
        shortcutsOpen ||
        settingsOpen ||
        commandsOpen ||
        switching
      )
        return
      const modifier = event.ctrlKey || event.metaKey
      const key = event.key.toLowerCase()
      // Outside text fields, undo/redo applies to library changes such as moving notes to folders.
      if (
        modifier &&
        !event.altKey &&
        !event.isComposing &&
        key === 'z' &&
        !event.target.closest?.('input, textarea, select, [contenteditable], .cm-editor') &&
        stepMoveHistory(event.shiftKey)
      ) {
        event.preventDefault()
        return
      }
      const action = appShortcut(event)
      // In a table, F2 edits the selected cell instead of renaming the note.
      if (action === 'rename' && event.target.closest?.('.cm-sheet-input')) return
      const sizing = {
        smaller: () => updatePrefs({ fontSize: Math.max(FONT_SIZE.min, prefs.fontSize - 1) }),
        larger: () => updatePrefs({ fontSize: Math.min(FONT_SIZE.max, prefs.fontSize + 1) }),
        resetText: () => updatePrefs({ fontSize: FONT_SIZE.default }),
        narrower: () => stepWidth(-1),
        wider: () => stepWidth(1),
        resetWidth: () =>
          updatePrefs({ contentWidth: CONTENT_WIDTH.default, documentWidth: 'custom' }),
      }
      if (sizing[action]) {
        event.preventDefault()
        sizing[action]()
        return
      }
      if (action && menuActions[action]) {
        event.preventDefault()
        event.stopPropagation()
        menuActions[action]()
        return
      }
      if (event.key === 'Escape' && palette) closePalette()
      else if (
        event.key === 'Escape' &&
        focusMode &&
        !findOpen &&
        !document.querySelector('[role="dialog"], [role="menu"], .image-insert')
      ) {
        event.preventDefault()
        toggleFocusMode()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  })

  // Ctrl+scroll over the note changes the text size, like Ctrl++ and Ctrl+-.
  useEffect(() => {
    const steps = wheelSteps()
    const onWheel = (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
      if (!event.target.closest?.('.editor-shell')) return
      event.preventDefault()
      const step = steps(event)
      if (!step) return
      const size = current.current.preferences.fontSize
      const fontSize = Math.min(FONT_SIZE.max, Math.max(FONT_SIZE.min, size + step))
      if (fontSize !== size) updatePrefsRef.current({ fontSize })
    }
    // React listens to the wheel passively, where preventDefault has no effect.
    window.addEventListener('wheel', onWheel, { passive: false })
    return () => window.removeEventListener('wheel', onWheel)
  }, [current])

  /** Replaces the active note with `next` as one undo step, touching only what changed. */
  function replaceActiveBody(next) {
    const note = noteById(openId())
    if (!note || note.readOnly || note.body === next) return
    const before = note.body
    let from = 0
    while (from < before.length && from < next.length && before[from] === next[from]) from++
    let endBefore = before.length,
      endNext = next.length
    while (endBefore > from && endNext > from && before[endBefore - 1] === next[endNext - 1]) {
      endBefore--
      endNext--
    }
    const insert = next.slice(from, endNext)
    if (mode === 'visual' && visualRef.current) {
      visualRef.current.dispatch({ changes: { from, to: endBefore, insert }, userEvent: 'input' })
    } else if (mode === 'source' && editorRef.current) {
      const field = editorRef.current
      field.focus()
      field.setSelectionRange(from, endBefore)
      if (!document.execCommand('insertText', false, insert)) updateBody(next)
    } else updateBody(next)
  }

  function archiveTasks() {
    if (!active || active.readOnly || guideId) return
    const { body, count } = archiveClosedTasks(active.body, t('tasks.archiveTitle'))
    if (!count) return toast(t('tasks.archiveNone'))
    replaceActiveBody(body)
    if (visualRef.current) foldArchive(visualRef.current)
    toast(t('tasks.archived', { count }))
  }

  const [aiRequest, setAiRequest] = useState(null)
  const generatedSummaries = useRef(new Map())
  useEffect(() => {
    if (
      aiRequest &&
      (active?.id !== aiRequest.noteId ||
        active.body !== aiRequest.baseBody ||
        mode !== aiRequest.mode ||
        panelDoc)
    ) {
      setAiRequest(null)
      toast(t('ai.stale'))
    }
  }, [active?.id, active?.body, mode, panelDoc, aiRequest])
  function runDesktopLocalAi(action, range) {
    if (!aiEnabled) return
    if (
      !active ||
      active.readOnly ||
      panelDoc ||
      aiRequest ||
      blocked ||
      switching ||
      !['visual', 'source'].includes(mode)
    )
      return
    const baseBody = active.body
    let { from, to } = range ?? insertionPoint()
    let source,
      suffix = '',
      prefix = ''
    if (action === 'summarize') {
      action = 'summarize-line'
      const target = summaryTarget(baseBody, generatedSummaries.current.get(active.id))
      if (!target) return toast(t('ai.empty'))
      ;({ from, to, source, suffix } = target)
    } else if (action === 'reorder-list') {
      const list = listAt(baseBody, from, to)
      if (!list || list.children.length < 2) return toast(t('ai.needList'))
      from = list.position.start.offset
      to = list.position.end.offset
    } else {
      if (from === to || from <= noteTitleEnd(baseBody) || !baseBody.slice(from, to).trim())
        return toast(t('ai.select'))
      if (baseBody[from - 1] !== '\n') prefix = '\n\n'
      if (to < baseBody.length && baseBody[to] !== '\n') suffix = '\n\n'
    }
    const proposal = createAiProposal({ noteId: active.id, from, to, baseBody })
    setAiRequest({
      ...proposal,
      mode,
      action,
      source: source ?? proposal.originalText,
      suffix,
      prefix,
    })
  }
  function acceptAi(text) {
    const { noteId, action, prefix, suffix } = aiRequest
    const applied = applyAiProposal(
      { ...aiRequest, suggestion: prefix + text + suffix },
      {
        currentNoteId: openId(),
        currentBody: noteById(openId())?.body ?? '',
      },
    )
    setAiRequest(null)
    if (!applied.ok || mode !== aiRequest.mode || panelDoc) return toast(t('ai.stale'))
    if (action === 'summarize-line') generatedSummaries.current.set(noteId, text)
    replaceActiveBody(applied.body)
  }

  function foldSections(collapse) {
    if (visualRef.current) (collapse ? foldAll : unfoldAll)(visualRef.current)
  }

  function stepWidth(steps) {
    updatePrefs({
      documentWidth: 'custom',
      contentWidth: Math.min(
        CONTENT_WIDTH.max,
        Math.max(CONTENT_WIDTH.min, contentWidth(prefs) + steps * CONTENT_WIDTH.step),
      ),
    })
  }
  const noteEditable =
    Boolean(active) &&
    mode === 'visual' &&
    !active.external &&
    !active.readOnly &&
    !guideId &&
    !blocked &&
    !switching
  function cycleTabs(direction) {
    if (!sharedTabs.length) return selectAdjacentTab(direction)
    const tabs = [...sharedTabs.map((tab) => tab.key), ...data.openIds]
    const index = tabs.indexOf(shared?.key ?? data.activeId)
    const next = (index + direction + tabs.length) % tabs.length
    if (next < sharedTabs.length) selectShared(sharedTabs[next])
    else {
      setReleaseDoc(null)
      openNote(tabs[next])
    }
  }
  const sharedTarget = shared && { ...shared, name: sharedName(shared) }
  const menuActions = {
    ...Object.fromEntries(
      ['desk', 'spaces', 'blocks', 'ideas', 'study', 'timeline'].map((id) => [
        id,
        () => runMenu(() => setDesk(id), false),
      ]),
    ),
    mainMenu: toggleMainMenu,
    outline: () =>
      active &&
      mode !== 'source' &&
      runMenu(() => {
        window.dispatchEvent(new Event('sloth:toggle-outline'))
      }, false),
    resetText: () => runMenu(() => updatePrefs({ fontSize: FONT_SIZE.default })),
    resetWidth: () =>
      runMenu(() => updatePrefs({ contentWidth: CONTENT_WIDTH.default, documentWidth: 'custom' })),
    ...Object.fromEntries(
      Array.from({ length: 9 }, (_, index) => [
        `tab${index + 1}`,
        () => {
          const id = current.current.openIds[index]
          if (id)
            runMenu(() => {
              setReleaseDoc(null)
              openNote(id)
            }, false)
        },
      ]),
    ),
    focus: () => active && toggleFocusMode(),
    newNote: () => runMenu(() => createNote(), false),
    noteCover: () =>
      active &&
      !active.external &&
      !active.readOnly &&
      !guideId &&
      !blocked &&
      !switching &&
      runMenu(() => (mode === 'visual' ? setNotePanel('cover') : setCoverNoteId(active.id)), false),
    insertProperties: () =>
      !guideId &&
      active &&
      !active.readOnly &&
      runMenu(() => {
        const start = frontmatterEnd(active.body)
        const field = '---\npropriedade: valor\n---\n'
        if (!start) updateBody(field + active.body)
        // Select the example name, or place the cursor at the start of an existing block.
        const range = start ? [4, 4] : [4, 15]
        const place = () => {
          if (mode === 'source') editorRef.current?.setSelectionRange(...range)
          else visualRef.current?.dispatch({ selection: { anchor: range[0], head: range[1] } })
          if (mode === 'source') editorRef.current?.focus()
          else visualRef.current?.focus()
        }
        requestAnimationFrame(() => requestAnimationFrame(place))
      }, false),
    toggleTemplate: () =>
      !guideId &&
      personal &&
      runMenu(() => {
        const templateNotes = { ...prefs.templateNotes }
        const marked = Boolean(templateNotes[active.id])
        if (marked) delete templateNotes[active.id]
        else templateNotes[active.id] = true
        updatePrefs({ templateNotes })
        toast(t(marked ? 'templates.removedToast' : 'templates.addedToast'))
      }, false),
    findNote: () => runMenu(openPalette, false),
    searchAllNotes: () => runMenu(searchAllNotes, false),
    findInNote: () => !guideId && active && runMenu(openFind, false),
    replaceInNote: () => !guideId && active && runMenu(() => openFind(true), false),
    rename: () =>
      !guideId &&
      active &&
      !active.readOnly &&
      runMenu(() => (shared ? sharedActions.rename(sharedTarget) : renameNote()), false),
    copyToNotes: () => active?.external && runMenu(() => copyExternalToNotes(), false),
    reopenTab: () => runMenu(reopenTab, false),
    previousTab: () => runMenu(() => cycleTabs(-1), false),
    nextTab: () => runMenu(() => cycleTabs(1), false),
    closeTab: () =>
      shared
        ? closeShared(shared)
        : changelogActive
          ? (setChangelogTab('closed'), setChangelogDoc('hub'))
          : adminActive
            ? setAdminTab('closed')
            : guideId
              ? setReleaseDoc(null)
              : active && runMenu(() => closeTab(active.id)),
    trashMove: () =>
      !guideId &&
      active &&
      !active.readOnly &&
      runMenu(() => (shared ? sharedActions.trash(sharedTarget) : deleteNote()), false),
    undoDelete: () =>
      data.trash.length && runMenu(() => restoreNote(data.trash.at(-1).note.id), false),
    images: () => runMenu(showImages, false),
    addImage: () => runMenu(pickImages, false),
    import: () => runMenu(() => importInput.current?.click(), false),
    export: () => active && runMenu(() => download(active.name, active.body)),
    shareQr: () => active && runMenu(() => setQrOpen(true)),
    backup: () => runMenu(downloadBackup),
    restoreBackup: () => runMenu(() => backupInput.current?.click(), false),
    folder: () => persistence.invoke && runMenu(() => setFolderOpen(true), false),
    trash: () =>
      runMenu(() => {
        setSidebarSection('trash')
        setSidebarQuery('')
        updatePrefs({ sidebarVisible: true })
      }, false),
    sidebar: () =>
      runMenu(
        () =>
          focusMode
            ? setFocusSidebarOpen((value) => !value)
            : updatePrefs({ sidebarVisible: !sidebarVisible }),
        menuOpen || commandsOpen || settingsOpen,
      ),
    tabs: () => runMenu(() => updatePrefs({ tabsVisible: !prefs.tabsVisible })),
    wrapLines: () => runMenu(() => updatePrefs({ wrapLines: prefs.wrapLines === false })),
    wrapPage: () =>
      active &&
      runMenu(() =>
        updatePrefs({
          wrapLinesByNote: { ...prefs.wrapLinesByNote, [active.id]: !pageWrap },
        }),
      ),
    visual: () => changeMode('visual'),
    source: () => changeMode('source'),
    reading: () => changeMode('reading'),
    board: () => changeMode('board'),
    theme: () =>
      runMenu(() =>
        updatePrefs({
          theme: prefs.theme === 'system' ? 'light' : prefs.theme === 'light' ? 'dark' : 'system',
        }),
      ),
    smaller: () =>
      runMenu(() => updatePrefs({ fontSize: Math.max(FONT_SIZE.min, prefs.fontSize - 1) })),
    larger: () =>
      runMenu(() => updatePrefs({ fontSize: Math.min(FONT_SIZE.max, prefs.fontSize + 1) })),
    narrower: () => runMenu(() => stepWidth(-2)),
    wider: () => runMenu(() => stepWidth(2)),
    language: () =>
      runMenu(() => updatePrefs({ language: prefs.language === 'en' ? 'pt-BR' : 'en' })),
    shortcuts: () => runMenu(() => setShortcutsOpen(true), false),
    archiveTasks: () => active && runMenu(archiveTasks, false),
    aiSummarize: () => active && runMenu(() => runDesktopLocalAi('summarize'), false),
    aiToTable: () => active && runMenu(() => runDesktopLocalAi('to-table'), false),
    aiReorderList: () => active && runMenu(() => runDesktopLocalAi('reorder-list'), false),
    foldAll: () => active && runMenu(() => foldSections(true), false),
    unfoldAll: () => active && runMenu(() => foldSections(false), false),
    welcome: () =>
      runMenu(() => {
        setAdminTab((prev) => (prev === 'active' ? 'background' : prev))
        setChangelogTab((prev) => (prev === 'active' ? 'background' : prev))
        setReleaseDoc('guide:start')
      }, false),
    tutorial: () =>
      runMenu(() => {
        setAdminTab((prev) => (prev === 'active' ? 'background' : prev))
        setChangelogTab((prev) => (prev === 'active' ? 'background' : prev))
        setReleaseDoc('guide:tutorial')
      }, false),
    updates: () => runMenu(() => appUpdates.check(), false),
    changelog: () =>
      runMenu(() => {
        setReleaseDoc(null)
        setAdminTab((prev) => (prev === 'active' ? 'background' : prev))
        setChangelogDoc((prev) => (changelogTab === 'closed' ? 'hub' : prev))
        setChangelogTab('active')
      }, false),
    admin: () =>
      runMenu(() => {
        setReleaseDoc(null)
        setChangelogTab((prev) => (prev === 'active' ? 'background' : prev))
        setAdminTab('active')
      }, false),
    history: () =>
      runMenu(() => {
        setSettingsSection('history')
        setSettingsOpen(true)
      }, false),
    status: () => runMenu(() => updatePrefs({ statusVisible: prefs.statusVisible === false })),
    settings: () =>
      runMenu(() => {
        setSettingsSection('appearance')
        setSettingsOpen(true)
      }, false),
    about: () =>
      runMenu(() => {
        setSettingsSection('about')
        setSettingsOpen(true)
      }, false),
    commands: () =>
      runMenu(() => {
        returnFocus.current = document.activeElement
        setCommandsOpen(true)
      }, false),
  }
  const backlinks = useMemo(
    () =>
      active
        ? data.notes.filter(
            (note) =>
              note.id !== active.id &&
              noteReferences(note).wiki.some(
                (link) => findNote(data.notes, link.target)?.id === active.id,
              ),
          )
        : [],
    [active, data.notes],
  )
  function previewFromLibrary(id) {
    setReleaseDoc(null)
    setAdminTab((prev) => (prev === 'active' ? 'background' : prev))
    setChangelogTab((prev) => (prev === 'active' ? 'background' : prev))
    if (focusMode) setFocusSidebarOpen(false)
    if (id === splitId && active) setSplitId(active.id)
    previewNote(id)
  }
  function showSection(section) {
    setSidebarSection(section)
    setSidebarQuery('')
    setImageNoteFilter(null)
  }
  const completedCount = data.notes.filter((note) => note.completedAt).length
  const activeBody = active?.body
  const documentStats = useMemo(
    () =>
      textStatistics(
        activeBody ? activeBody.slice(frontmatterEnd(activeBody)).replace(/^# /, '') : '',
      ),
    [activeBody],
  )
  const wordCount = documentStats.words.toLocaleString(prefs.language)
  const characterCount = documentStats.characters.toLocaleString(prefs.language)
  const selectionStats = useMemo(
    () =>
      selectedText.id === active?.id && selectedText.mode === mode && selectedText.text
        ? textStatistics(selectedText.text)
        : null,
    [selectedText, active?.id, mode],
  )
  // The note menu at the top of the note, in Padrão (see NoteHeader).
  const sharedExtras = shared &&
    active && [
      {
        id: 'copyPath',
        label: t('library.copyPath'),
        icon: Copy,
        run: () => sharedActions.copyPath(sharedTarget),
      },
      {
        id: 'refresh',
        label: t('shared.refresh'),
        icon: RefreshCw,
        run: sharedActions.refresh,
      },
      ...(active.shared.owner
        ? [
            {
              id: 'permissions',
              label: t('shared.permissions'),
              icon: UsersRound,
              opensPanel: true,
              run: () => {
                setNotePanel(null)
                setAccessKey(shared.key)
              },
            },
          ]
        : []),
    ]
  const noteActions = noteEditable
    ? [
        {
          id: 'cover',
          label: t('noteHeader.coverAction'),
          icon: ImageIcon,
          opensPanel: true,
          run: () => setNotePanel('cover'),
        },
        {
          id: 'icon',
          label: t('noteHeader.iconAction'),
          icon: SmilePlus,
          opensPanel: true,
          run: () => setNotePanel('icon'),
        },
        ...(!active.shared
          ? [
              {
                id: 'voice',
                label: voiceTitle(),
                icon: VoiceMic,
                run: () => setVoice({ id: active.id, ...insertionPoint() }),
              },
            ]
          : []),
        ...(frontmatterEnd(active.body)
          ? []
          : [
              {
                id: 'properties',
                label: t('menu.insertProperties'),
                icon: Braces,
                run: menuActions.insertProperties,
              },
            ]),
        '-',
        ...(shared
          ? []
          : [
              {
                id: 'template',
                label: t(
                  prefs.templateNotes?.[active.id] ? 'menu.removeTemplate' : 'menu.useAsTemplate',
                ),
                icon: FileText,
                run: menuActions.toggleTemplate,
              },
            ]),
        ...(/^[ \t]*[-*+] \[[xX-]\]/m.test(active.body)
          ? [
              {
                id: 'archiveTasks',
                label: t('tasks.archive'),
                icon: Archive,
                run: menuActions.archiveTasks,
              },
            ]
          : []),
        { id: 'rename', label: t('menu.rename'), icon: Pencil, run: menuActions.rename },
        ...(sharedExtras || []),
        ...(persistence.invoke && !shared
          ? [{ id: 'history', label: t('history.title'), icon: History, run: menuActions.history }]
          : []),
        { id: 'export', label: t('menu.export'), icon: FileOutput, run: menuActions.export },
        ...(!shared && !active.external && !blocked && !switching
          ? [
              {
                id: 'moveToSpace',
                label: t('spaces.moveNote'),
                icon: FileOutput,
                run: () => setNoteToShare(active),
              },
            ]
          : []),
        '-',
        {
          id: 'trash',
          label: t(shared ? 'shared.trash' : 'menu.trashMove'),
          icon: Trash2,
          run: menuActions.trashMove,
        },
      ]
    : // Without write access the menu keeps what does not change the note.
      active?.readOnly
      ? [
          ...sharedExtras,
          { id: 'export', label: t('menu.export'), icon: FileOutput, run: menuActions.export },
        ]
      : []
  const formatCount = (count) => count.toLocaleString(prefs.language)
  const selectedCount = (key, count) =>
    t(count === 1 ? `${key}.one` : key, { count: formatCount(count) })
  return (
    <main
      className={focusMode ? 'app focus-mode' : 'app'}
      data-scroll-panel={adminActive || changelogActive || panelDoc ? '' : undefined}
      data-native-window={persistence.invoke ? (mac ? 'mac' : 'other') : undefined}
      data-tabs-hidden={!prefs.tabsVisible ? '' : undefined}
      style={{
        '--editor-size': `${prefs.fontSize}px`,
        '--content-width': prefs.documentWidth === 'full' ? '100%' : `${contentWidth(prefs)}px`,
      }}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault()
      }}
      onDropCapture={(event) => {
        if (event.target.closest?.('.image-insert') || !event.dataTransfer.files.length) return
        event.preventDefault()
        event.stopPropagation()
        const { notes, others } = splitDrop([...event.dataTransfer.files])
        if (notes.length && !blocked && !switching) importFiles(notes)
        if (others.length && event.target.closest?.('.editor-shell'))
          addImages(others, insertionPoint(event))
      }}
    >
      <h1 className="sr-only">Sloth Note</h1>
      {noteToShare && (
        <MoveToSpaceDialog
          note={noteToShare}
          sync={sync}
          onClose={() => setNoteToShare(null)}
          onMoved={(note, space) => {
            const latest = current.current.notes.find(({ id }) => id === note.id)
            if (!latest || latest.body !== note.body || latest.name !== note.name) return false
            commit(moveToTrash(current.current, note.id, Date.now()))
            setNoteToShare(null)
            setSharedDestination({ id: space.id, noteId: note.id })
            setSidebarSection('notes')
            setSidebarQuery('')
            setImageNoteFilter(null)
            if (focusMode) setFocusSidebarOpen(true)
            else updatePrefs({ sidebarVisible: true })
            toast.success(t('spaces.movedNote', { space: space.name }))
            return true
          }}
        />
      )}
      {aiRequest && (
        <AiPreview request={aiRequest} onClose={() => setAiRequest(null)} onApply={acceptAi} />
      )}
      <header className="app-header" data-tauri-drag-region inert={switching ? true : undefined}>
        {persistence.invoke && <div className="window-drag-handle" data-tauri-drag-region />}
        {persistence.invoke && mac && <WindowControls mac />}
        <div className="main-menu-wrap" ref={menuWrap}>
          <ShortcutButton
            ref={menuButton}
            className="icon-button menu-trigger"
            label={t('menu.main')}
            keys={shortcutKeys('mainMenu')}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-controls="main-menu"
            onClick={toggleMainMenu}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                setMenuOpen(true)
              }
            }}
          >
            <Menu size={16} aria-hidden="true" />
          </ShortcutButton>
          {menuOpen && (
            <MainMenu
              firstRef={menuFirst}
              active={guideId ? null : active}
              activePinned={!shared && data.pinnedIds?.includes(data.activeId)}
              prefs={prefs}
              sidebarVisible={sidebarVisible}
              trashCount={data.trash.length}
              desktop={Boolean(persistence.invoke)}
              isAdmin={sync.isAdmin}
              actions={menuActions}
              onClose={closeMenu}
            />
          )}
        </div>
        <ShortcutButton
          className="icon-button sidebar-toggle"
          label={t('sidebar.toggle')}
          keys={shortcutKeys('sidebar')}
          aria-expanded={sidebarVisible}
          aria-controls="notes-sidebar"
          onClick={() =>
            focusMode
              ? setFocusSidebarOpen((value) => !value)
              : updatePrefs({ sidebarVisible: !sidebarVisible })
          }
        >
          <PanelLeft size={16} aria-hidden="true" />
        </ShortcutButton>
        <input
          ref={imageInput}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp,image/avif,image/bmp"
          multiple
          hidden
          onChange={(event) => {
            addImages([...event.target.files], imagePoint.current ?? insertionPoint())
            event.target.value = ''
          }}
        />
        {tabStrip}
        <div className="window-drag-space" data-tauri-drag-region />
        {prefs.showTestUpdate === true && <TestUpdateButton />}
        <UpdateButton {...appUpdates} />
        <DisplayMenu
          prefs={prefs}
          onChange={updatePrefs}
          focusMode={focusMode}
          onToggleFocus={active ? toggleFocusMode : null}
        />
        {persistence.invoke && !mac && (
          <>
            <span className="header-window-divider" aria-hidden="true" />
            <WindowControls />
          </>
        )}
        <input
          ref={importInput}
          type="file"
          accept=".md,.markdown,text/markdown,text/plain"
          hidden
          onChange={(event) => {
            importFiles([...event.target.files])
            event.target.value = ''
          }}
        />
        <input
          ref={backupInput}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(event) => {
            restoreBackup(event.target.files?.[0])
            event.target.value = ''
          }}
        />
      </header>
      {tabContextMenu}
      {sharedMenu && (
        <ContextMenu {...sharedMenu} label={t('tabs.menu')} onClose={() => setSharedMenu(null)} />
      )}
      {shared && active?.shared.owner && accessKey === shared.key && (
        <SharedAccessDialog
          note={active}
          onRestrict={sharedNote.restrict}
          onClose={() => setAccessKey(null)}
        />
      )}
      <div className="workspace-layout" inert={switching ? true : undefined}>
        {sidebarVisible && (
          <aside
            id="notes-sidebar"
            className="notes-sidebar"
            aria-label={t('sidebar.title')}
            data-section={sidebarSection}
          >
            <ResizableLibrary
              rail={
                <LibraryRail
                  data={data}
                  imageVersion={imageVersion}
                  onNew={() => createNote()}
                  onFind={openPalette}
                  onNote={previewFromLibrary}
                  onTasks={() => showSection('tasks')}
                  count={openTasks}
                />
              }
            >
              <div className="library-panel">
                {sidebarSection === 'trash' || sidebarSection === 'completed' ? (
                  <div className="sidebar-heading">
                    <ShortcutButton
                      className="icon-button"
                      label={t('trash.back')}
                      onClick={() => showSection('notes')}
                    >
                      <ArrowLeft size={16} aria-hidden="true" />
                    </ShortcutButton>
                    <span>{t(sidebarSection === 'trash' ? 'trash.title' : 'completed.title')}</span>
                    {sidebarSection === 'trash' && (
                      <button
                        className="button quiet danger small"
                        disabled={!data.trash.length}
                        onClick={emptyTrash}
                      >
                        {t('trash.emptyAll')}
                      </button>
                    )}
                  </div>
                ) : (
                  <div
                    className="segmented sidebar-sections"
                    data-index={SECTIONS.indexOf(sidebarSection)}
                  >
                    {SECTIONS.map((section) => {
                      const [label, Icon] = SECTION_LABELS[section]
                      return (
                        <button
                          key={section}
                          title={t(label)}
                          aria-label={t(label)}
                          aria-pressed={sidebarSection === section}
                          onClick={() => showSection(section)}
                        >
                          <Icon size={14} aria-hidden="true" />
                          <span className="sidebar-label">{t(label)}</span>
                          {section === 'notes' && (
                            <span className="count">{data.notes.length - completedCount}</span>
                          )}
                          {section === 'tasks' && openTasks > 0 && (
                            <span className="count">{openTasks}</span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                )}
                <div className="sidebar-search-row">
                  <div className="search-field">
                    <Search size={14} aria-hidden="true" />
                    <input
                      ref={sidebarSearchRef}
                      aria-label={t(
                        sidebarSection === 'notes' ? 'sidebar.searchNotes' : 'sidebar.search',
                      )}
                      placeholder={t('sidebar.compactSearch')}
                      value={sidebarQuery}
                      onChange={(event) => setSidebarQuery(event.target.value)}
                    />
                    {sidebarQuery && (
                      <button
                        type="button"
                        className="search-clear"
                        aria-label={t('sidebar.clearSearch')}
                        onClick={() => {
                          setSidebarQuery('')
                          sidebarSearchRef.current?.focus()
                        }}
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  {sidebarSection === 'notes' && (
                    <>
                      <SortMenu
                        value={prefs.noteSort ?? 'recent'}
                        onChange={(noteSort) => updatePrefs({ noteSort })}
                        openFirst={prefs.openFirst ?? true}
                        onOpenFirstChange={(openFirst) => updatePrefs({ openFirst })}
                      />
                      <NewMenu onNote={() => createNote()} onFolder={createGroup} />
                    </>
                  )}
                  {sidebarSection === 'tasks' && (
                    <TaskFilterMenu
                      filters={taskFilters}
                      onChange={changeTaskFilters}
                      agenda={prefs.tasksView === 'today'}
                    />
                  )}
                  {sidebarSection === 'images' && (
                    <ShortcutButton
                      className="button sidebar-add sidebar-add-image"
                      label={t('images.import')}
                      disabled={imageBusy}
                      onClick={pickImages}
                    >
                      <Plus size={15} aria-hidden="true" />
                    </ShortcutButton>
                  )}
                </div>
                {sidebarSection === 'tasks' && (
                  <TaskFilterChips filters={taskFilters} onChange={changeTaskFilters} />
                )}
                <div className="sidebar-items">
                  {sidebarSection === 'notes' ? (
                    <>
                      {imageNoteFilter && (
                        <button className="button quiet" onClick={() => setImageNoteFilter(null)}>
                          {t('images.clearNoteFilter', { name: imageNoteFilter.name })}
                        </button>
                      )}
                      {!sidebarQuery.trim() && !imageNoteFilter && (
                        <GuideLibrary
                          onOpen={(id) => {
                            setAdminTab((prev) => (prev === 'active' ? 'background' : prev))
                            setChangelogTab((prev) => (prev === 'active' ? 'background' : prev))
                            setReleaseDoc(`guide:${id}`)
                          }}
                        />
                      )}
                      {!sidebarQuery.trim() && !imageNoteFilter && sync.status.account && (
                        <SharedSidebar
                          key={JSON.stringify([
                            sync.status.server,
                            sync.status.account.email,
                            sharedDestination?.noteId,
                          ])}
                          sync={sync}
                          actions={sharedActions}
                          onOpen={openShared}
                          selected={shared}
                          destination={sharedDestination?.id}
                        />
                      )}
                      <NoteList
                        notes={data.notes.filter((note) =>
                          imageNoteFilter
                            ? imageNoteFilter.noteIds.includes(note.id)
                            : !note.completedAt,
                        )}
                        groups={data.groups ?? []}
                        sort={prefs.noteSort ?? 'recent'}
                        openFirst={prefs.openFirst ?? true}
                        query={sidebarQuery}
                        activeId={active?.id}
                        previewId={previewId}
                        openIds={data.openIds}
                        pinnedIds={data.pinnedIds ?? []}
                        imageVersion={imageVersion}
                        onOpen={previewFromLibrary}
                        onKeep={keepNote}
                        onSearchOpen={openNoteSearch}
                        renamingGroup={renamingGroup}
                        onStartRenameGroup={setRenamingGroup}
                        onRenameGroup={renameGroup}
                        onTrashGroup={trashGroup}
                        onCreateNote={(group) => createNote(undefined, undefined, group)}
                        onCreateGroup={createGroup}
                        onRenameNote={renameNote}
                        onCopyPathNote={copyNotePath}
                        onRevealNote={persistence.invoke ? revealNoteInFiles : undefined}
                        onTrashNote={deleteNote}
                        onTrashNotes={deleteNotes}
                        onCompleteNote={completeNote}
                        onMoveGroup={moveNoteGroup}
                      />
                    </>
                  ) : sidebarSection === 'tasks' ? (
                    <TasksLibrary
                      notes={data.notes}
                      query={sidebarQuery}
                      filters={taskFilters}
                      onToggle={toggleNoteTask}
                      onDate={setNoteTaskDate}
                      onEdit={editNoteTask}
                      view={prefs.tasksView}
                      onView={(tasksView) => updatePrefs({ tasksView })}
                      onJump={jumpToTask}
                      onTrash={deleteNote}
                    />
                  ) : sidebarSection === 'trash' ? (
                    <TrashLibrary
                      trash={data.trash}
                      query={sidebarQuery}
                      onRestore={restoreNote}
                      onPurge={purgeNote}
                    />
                  ) : sidebarSection === 'completed' ? (
                    <CompletedLibrary
                      notes={data.notes.filter((note) => note.completedAt)}
                      query={sidebarQuery}
                      onOpen={openNote}
                      onReopen={reopenNote}
                      onTrash={deleteNote}
                    />
                  ) : (
                    <ImageLibrary
                      images={images}
                      imageVersion={imageVersion}
                      query={sidebarQuery}
                      busy={imageBusy}
                      loading={imagesLoading}
                      active={active}
                      activePinned={!shared && data.pinnedIds?.includes(data.activeId)}
                      notes={data.notes}
                      selected={selectedImage}
                      onSelect={setSelectedImage}
                      onInsert={(image) => insertMarkdown(markdownImage(image.name, image.src))}
                      onRename={renameImage}
                      onDelete={deleteImage}
                      onDownload={downloadImage}
                      onDeleteUnused={deleteUnusedImages}
                      onOpenNote={openNote}
                      onFindNotes={(image) => {
                        setImageNoteFilter(image)
                        setSidebarQuery('')
                        setSidebarSection('notes')
                      }}
                      onDropImage={(image, position) => {
                        if (blocked || switching || imageBusy || !active) return
                        const target = document.elementFromPoint(position.x, position.y)
                        if (!target?.closest('.editor-shell') || target.closest('.mode-switch'))
                          return
                        if (target.closest('.editor-pane-secondary')) {
                          setImportError(t('tabs.sideReadOnlyImage'))
                          return
                        }
                        insertMarkdown(
                          markdownImage(image.name, image.src),
                          insertionPoint({
                            dataTransfer: true,
                            clientX: position.x,
                            clientY: position.y,
                          }),
                        )
                      }}
                    />
                  )}
                </div>
                {sidebarSection === 'notes' && (
                  <div className="sidebar-footer">
                    {completedCount > 0 && (
                      <button className="sidebar-trash" onClick={() => showSection('completed')}>
                        <CheckCircle2 size={14} aria-hidden="true" />
                        {t('completed.title')}
                        <span className="count">{completedCount}</span>
                      </button>
                    )}
                    <button className="sidebar-trash" onClick={() => showSection('trash')}>
                      <Trash2 size={14} aria-hidden="true" />
                      {t('trash.title')}
                      {data.trash.length > 0 && <span className="count">{data.trash.length}</span>}
                    </button>
                  </div>
                )}
              </div>
            </ResizableLibrary>
          </aside>
        )}
        <section
          className={panelDoc || changelogActive ? 'editor-shell release-open' : 'editor-shell'}
          tabIndex={-1}
          onMouseDownCapture={middleClickPasteGuard.mouse}
          onMouseUpCapture={middleClickPasteGuard.mouse}
          onAuxClickCapture={middleClickPasteGuard.mouse}
          onKeyDownCapture={(event) => {
            if (
              shared &&
              (event.ctrlKey || event.metaKey) &&
              !event.shiftKey &&
              !event.altKey &&
              event.key.toLowerCase() === 's'
            ) {
              event.preventDefault()
              void sharedNote.save()
              return
            }
            middleClickPasteGuard.keyboard()
            if (
              persistence.invoke &&
              (event.ctrlKey || event.metaKey) &&
              !event.shiftKey &&
              !event.altKey &&
              !event.isComposing &&
              !event.target.closest?.('.editor-pane-secondary') &&
              event.key.toLowerCase() === 'v' &&
              event.target.closest?.('.cm-content, textarea')
            ) {
              event.preventDefault()
              event.stopPropagation()
              pasteNativeClipboard(columnViewAt(event.target))
            }
          }}
          onPasteCapture={(event) => {
            if (middleClickPasteGuard.paste(event)) {
              pasteIntentGuard.reset()
              return
            }
            // Empty webview paste events are not permission to read the system
            // clipboard. Only the explicit keyboard handler does that.
            if (
              !document.hasFocus() ||
              document.visibilityState === 'hidden' ||
              (!clipboardImageFiles(event.clipboardData).length &&
                !event.clipboardData?.getData('text/plain'))
            ) {
              pasteIntentGuard.reset()
              event.preventDefault()
              event.stopPropagation()
              return
            }
            pasteIntentGuard.paste(event)
          }}
          onPaste={(event) => {
            if (event.defaultPrevented) return
            const files = clipboardImageFiles(event.clipboardData)
            if (files.length) {
              event.preventDefault()
              const view = columnViewAt(event.target)
              if (view) addColumnImages(files, view, active?.id)
              else addImages(files)
            }
          }}
        >
          {active?.external && !panelDoc && !adminActive && !changelogActive && (
            <div className="external-bar external-file" role="status">
              <FilePenLine size={18} aria-hidden="true" />
              <span className="external-path" title={active.external.path}>
                {t('external.path', { path: active.external.path })}
              </span>
              <button type="button" onClick={() => copyExternalToNotes(active.id)}>
                {t('external.copy')}
              </button>
            </div>
          )}
          <WidthFeedback width={contentWidth(prefs)} mode={mode} />
          <div className={splitNote ? 'editor-panes split' : 'editor-panes'}>
            <div className="editor-pane-primary">
              {active &&
                !panelDoc &&
                !adminActive &&
                !changelogActive &&
                reviewingConflictId !== active.id &&
                (mode === 'visual' || mode === 'reading') && (
                  <div className="note-top">
                    {data.sync?.conflicts?.[active.id] && (
                      <ConflictBanner
                        onReview={() => setReviewingConflictId(active.id)}
                        onAcceptRemote={() => {
                          const conflict = data.sync.conflicts[active.id]
                          commit(
                            resolveSyncConflict(current.current, active.id, {
                              body: ensureTitle(conflict.theirs),
                            }),
                            'sistema',
                          )
                          void sync.run()
                        }}
                        onKeepLocal={() => {
                          commit(
                            resolveSyncConflict(current.current, active.id, { body: active.body }),
                            'sistema',
                          )
                          void sync.run()
                        }}
                      />
                    )}
                    <NoteCoverBanner
                      body={active.body}
                      onChange={noteEditable ? () => setNotePanel('cover') : undefined}
                    />
                    <NoteHeader
                      key={active.id}
                      body={active.body}
                      readOnly={!noteEditable}
                      images={images}
                      invoke={persistence.invoke}
                      panel={notePanel}
                      onPanel={setNotePanel}
                      filterSlot={setFilterSlot}
                      actions={noteActions}
                      onCover={(image, imported) => applyCoverTo(active.id, image, imported)}
                      onIcon={(icon, imported) => applyIcon(active.id, icon, imported)}
                    />
                  </div>
                )}
              {active &&
                !panelDoc &&
                !adminActive &&
                !changelogActive &&
                reviewingConflictId !== active.id &&
                (mode === 'visual' || mode === 'reading') && (
                  <PropertiesDock
                    body={active.body}
                    readOnly={mode === 'reading' || active.readOnly}
                    onApply={(body) => updateBody(body)}
                  />
                )}
              {active &&
              !panelDoc &&
              !adminActive &&
              !changelogActive &&
              reviewingConflictId === active.id &&
              data.sync?.conflicts?.[active.id] ? (
                <InlineConflictReview
                  note={active}
                  conflict={data.sync.conflicts[active.id]}
                  onClose={() => setReviewingConflictId(null)}
                  onResolve={(resolvedBody) => {
                    commit(
                      resolveSyncConflict(current.current, active.id, {
                        body: ensureTitle(resolvedBody),
                      }),
                      'sistema',
                    )
                    setReviewingConflictId(null)
                    void sync.run()
                  }}
                />
              ) : adminActive ? (
                <AdminDashboard client={sync.adminClient()} />
              ) : changelogActive ? (
                <div className="release-doc">
                  {!prefs.tabsVisible && (
                    <div className="external-bar">
                      <span className="external-path">
                        {t('settings.changelog')} · {t('changelog.readOnly')}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setChangelogTab('closed')
                          setChangelogDoc('hub')
                        }}
                      >
                        {t('changelog.close')}
                      </button>
                    </div>
                  )}
                  <VisualEditor
                    key={`changelog:${changelogDoc}:${prefs.language}`}
                    noteId={`changelog:${changelogDoc}`}
                    notes={data.notes}
                    body={changelogDocument(changelogDoc === 'hub' ? null : changelogDoc)}
                    readOnly
                    bundled
                    wrapLines
                    wrapPage
                    onCopy={copyCode}
                    onOpenWiki={(target) => {
                      const next = changelogTarget(target)
                      if (next) setChangelogDoc(next)
                      else openWiki(target)
                    }}
                    onChange={() => {}}
                    onReady={() => {}}
                  />
                </div>
              ) : shared && sharedNote.error ? (
                <div className="shared-load-error">
                  <p role="alert">{sharedNote.error}</p>
                  <button className="button" type="button" onClick={sharedNote.retry}>
                    {t('recovery.retry')}
                  </button>
                  {sharedNote.keptDraft && (
                    <>
                      <p>{t('shared.keptDraft')}</p>
                      <button
                        type="button"
                        className="button"
                        onClick={() => copyCode(sharedNote.keptDraft)}
                      >
                        {t('shared.copyDraft')}
                      </button>
                    </>
                  )}
                  <button
                    className="button quiet"
                    type="button"
                    onClick={() => closeShared(shared)}
                  >
                    {t('spaces.closeNote')}
                  </button>
                </div>
              ) : shared && !active ? (
                <SharedLoading />
              ) : panelDoc ? (
                <div className="release-doc" data-tutorial={guideId === 'tutorial' || undefined}>
                  {guideId !== 'tutorial' && <GuideCover />}
                  {guideId === 'tutorial' && <TutorialVideo />}
                  <div className="guide-toolbar">
                    {guideId !== 'tutorial' && <span>{t('changelog.readOnly')}</span>}
                    <div className="external-bar-actions">
                      {guideId === 'tutorial' && (
                        <>
                          <button
                            type="button"
                            className="button primary small"
                            onClick={() => {
                              setReleaseDoc(null)
                              setMode('visual')
                              if (
                                active?.id !== 'welcome' ||
                                active.body.trim() !== '# Rascunho' ||
                                active.external
                              )
                                createNote()
                              requestAnimationFrame(() => focusEditor())
                            }}
                          >
                            {t('guide.write')}
                          </button>
                          <button
                            type="button"
                            className="button small"
                            onClick={() => {
                              setReleaseDoc(null)
                              setMode('visual')
                              createNote(
                                prefs.language === 'en'
                                  ? 'Trip to Paraty (example).md'
                                  : 'Viagem a Paraty (exemplo).md',
                                tutorialPracticeNote(prefs.language),
                              )
                              setFocusMode(true)
                            }}
                          >
                            {t('guide.tryFocus')}
                          </button>
                        </>
                      )}
                      <button
                        className="button quiet small"
                        type="button"
                        onClick={() => setReleaseDoc(null)}
                      >
                        {t('guide.close')}
                      </button>
                    </div>
                  </div>
                  <VisualEditor
                    key={`changelog:${releaseDoc}:${prefs.language}`}
                    noteId={`changelog:${releaseDoc}`}
                    notes={data.notes}
                    body={guideDocument(guideId)}
                    readOnly
                    bundled
                    wrapLines
                    wrapPage
                    onCopy={copyCode}
                    onOpenWiki={(target) => {
                      const next = guideTarget(target)
                      if (next) setReleaseDoc(`guide:${next}`)
                    }}
                    onChange={() => {}}
                    onReady={() => {}}
                  />
                </div>
              ) : active && mode === 'board' ? (
                <div className="board-wrap">
                  <TaskBoard
                    onOpenWiki={openWiki}
                    key={active.id}
                    body={active.body}
                    readOnly={active.readOnly}
                    onChange={(next) => updateBody(next)}
                    onOpenCover={noteEditable ? () => setNotePanel('cover') : undefined}
                  />
                </div>
              ) : active ? (
                <NoteViewport
                  key={`${active.id}:${mode === 'source' ? 'source' : 'visual'}:${prefs.language}`}
                  noteId={active.id}
                  mode={mode === 'source' ? 'source' : 'visual'}
                  positions={notePositions.current}
                  visualRef={visualRef}
                  editorRef={editorRef}
                >
                  {mode === 'source' ? (
                    <div className="source-editor-wrap" data-no-wrap={!pageWrap || undefined}>
                      <div className="source-search-mirror" aria-hidden="true">
                        <SourceSearchHighlights
                          body={active.body}
                          matches={findOpen ? findResult.matches : []}
                          index={findIndex}
                          scope={findOpen && findOptions.selectionOnly ? findOptions.scope : null}
                        />
                        {'\n'}
                      </div>
                      <textarea
                        ref={editorRef}
                        wrap={pageWrap ? 'soft' : 'off'}
                        key={active.id}
                        aria-label={t('mode.sourceEditor')}
                        spellCheck="false"
                        readOnly={active.readOnly}
                        value={active.body}
                        onChange={changeSource}
                        onFocus={(event) => {
                          const field = event.currentTarget
                          updateSelectionStatistics(
                            field.value.slice(field.selectionStart, field.selectionEnd),
                          )
                        }}
                        onSelect={(event) => {
                          const field = event.currentTarget
                          if (field.selectionStart < 2)
                            field.setSelectionRange(
                              2,
                              Math.max(2, field.selectionEnd),
                              field.selectionDirection,
                            )
                          updateSelectionStatistics(
                            field.value.slice(field.selectionStart, field.selectionEnd),
                          )
                        }}
                        onKeyDown={wrapSourceSelection}
                        onKeyUp={(event) => {
                          if (
                            event.shiftKey ||
                            ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a')
                          )
                            captureSearchSelection({
                              from: event.currentTarget.selectionStart,
                              to: event.currentTarget.selectionEnd,
                            })
                        }}
                        onPointerUp={(event) =>
                          captureSearchSelection({
                            from: event.currentTarget.selectionStart,
                            to: event.currentTarget.selectionEnd,
                          })
                        }
                        onScroll={(event) => {
                          const mirror = event.currentTarget.previousElementSibling
                          mirror.scrollTop = event.currentTarget.scrollTop
                          mirror.scrollLeft = event.currentTarget.scrollLeft
                        }}
                      />
                    </div>
                  ) : (
                    <VisualEditor
                      hideProperties
                      starters
                      filterSlot={filterSlot}
                      wrapLines={prefs.wrapLines !== false}
                      wrapPage={pageWrap}
                      notes={data.notes}
                      onCopy={copyCode}
                      onPaste={persistence.invoke ? () => pasteNativeClipboard() : undefined}
                      imageBusy={imageBusy}
                      onImageFiles={addImages}
                      onImageUrl={(url, point) =>
                        insertMarkdown(markdownImage('Imagem', url), point)
                      }
                      onOpenWiki={openWiki}
                      key={`${active.id}:${prefs.language}:${Boolean(active.readOnly)}`}
                      noteId={active.id}
                      readOnly={mode === 'reading' || active.readOnly}
                      // Without write access, tasks cannot be marked while reading either.
                      bundled={active.readOnly}
                      body={active.body}
                      onChange={updateBody}
                      onTransform={aiEnabled ? runDesktopLocalAi : undefined}
                      onTemplateMode={(next) => {
                        if (next === 'board') markTaskNote()
                        changeMode(next)
                      }}
                      onSelectionChange={captureSearchSelection}
                      onSelectOccurrence={findSelectedOccurrence}
                      onStatisticsSelection={updateSelectionStatistics}
                      onReady={(view) => {
                        visualRef.current = view
                      }}
                    />
                  )}
                </NoteViewport>
              ) : (
                <div className="empty-note">{t('empty.note')}</div>
              )}
            </div>
            {splitNote && (
              <aside
                className="editor-pane-secondary"
                aria-label={t('tabs.sidePreview', { name: displayName(splitNote.name) })}
              >
                <header className="editor-pane-header">
                  <button
                    className="button quiet"
                    type="button"
                    aria-label={t('tabs.editSide', { name: displayName(splitNote.name) })}
                    onClick={() => {
                      setSplitId(active.id)
                      openNote(splitNote.id)
                    }}
                  >
                    {displayName(splitNote.name)}
                  </button>
                  <span>{t('mode.reading')}</span>
                  <button
                    className="icon-button"
                    type="button"
                    aria-label={t('tabs.closeSide')}
                    onClick={() => setSplitId(null)}
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </header>
                <VisualEditor
                  key={`side:${splitNote.id}:${prefs.language}`}
                  noteId={splitNote.id}
                  notes={data.notes}
                  body={splitNote.body}
                  readOnly
                  wrapLines={prefs.wrapLines !== false}
                  wrapPage={
                    Object.hasOwn(prefs.wrapLinesByNote ?? {}, splitNote.id)
                      ? prefs.wrapLinesByNote[splitNote.id]
                      : prefs.wrapLines !== false
                  }
                  onCopy={copyCode}
                  onOpenWiki={openWiki}
                  onChange={(body, changes, transactions) =>
                    updateBody(body, changes, transactions, splitNote.id)
                  }
                  onReady={() => {}}
                />
              </aside>
            )}
          </div>
          {shared && !adminActive && !changelogActive && (
            <div className="shared-alert-anchor">
              <SharedAlert session={sharedNote} onCopy={copyCode} />
            </div>
          )}
          {!adminActive && !changelogActive && !panelDoc && (
            <footer className="document-info">
              {shared && active && <SharedStatus session={sharedNote} />}
              <span
                className="save-status"
                role="status"
                data-state={error ? 'error' : saving ? 'saving' : 'saved'}
              >
                {error ? t('save.notSaved') : saving ? t('save.saving') : ''}
              </span>

              {active && (
                <>
                  {backlinks.length > 0 && (
                    <details className="backlinks">
                      <summary>{t('document.backlinks', { count: backlinks.length })}</summary>
                      <div className="backlinks-popover">
                        {backlinks.map((note) => (
                          <button key={note.id} onClick={() => openNote(note.id)}>
                            {displayName(note.name)}
                          </button>
                        ))}
                      </div>
                    </details>
                  )}
                  {prefs.statusVisible !== false && selectionStats && (
                    <span
                      className="selection-statistics"
                      aria-label={t('document.selection')}
                      title={t('document.charactersNoSpaces', {
                        count: formatCount(selectionStats.charactersNoSpaces),
                      })}
                    >
                      <span>{t('document.selection')}:</span>
                      <span>{selectedCount('document.words', selectionStats.words)}</span>
                      <span>{selectedCount('document.characters', selectionStats.characters)}</span>
                      <span>{selectedCount('document.lines', selectionStats.lines)}</span>
                    </span>
                  )}
                  {prefs.statusVisible !== false && (
                    <span
                      className="document-statistics"
                      aria-label={t('document.total', {
                        words: t('document.words', { count: wordCount }),
                        characters: t('document.characters', { count: characterCount }),
                      })}
                    >
                      <span>{t('document.words', { count: wordCount })}</span>
                      <span>{t('document.characters', { count: characterCount })}</span>
                    </span>
                  )}
                </>
              )}
              <SyncStatusButton
                status={sync.status}
                onOpen={() => {
                  setSettingsSection('sync')
                  setSettingsOpen(true)
                }}
              />
            </footer>
          )}
        </section>
        {!adminActive && !changelogActive && !panelDoc && (
          <fieldset className="mode-switch">
            <legend className="sr-only">{t('mode.legend')}</legend>
            <ShortcutButton
              type="button"
              className="simple-switch"
              aria-pressed={focusMode}
              label={t(focusMode ? 'focus.exit' : 'focus.toggle')}
              keys={focusMode ? 'Esc' : shortcutKeys('focus')}
              onClick={toggleFocusMode}
            >
              <Focus size={15} aria-hidden="true" />
            </ShortcutButton>
            {[
              ['visual', t('mode.visual')],
              ['source', t('mode.source')],
              ['reading', t('mode.reading')],
              ['board', t('mode.board')],
            ].map(([value, label], index) => (
              <ShortcutHint key={value} label={label} keys={shortcutKeys(value)}>
                <label>
                  <input
                    type="radio"
                    name="editor-mode"
                    value={value}
                    aria-label={label}
                    aria-description={shortcutText(`Alt+${index + 1}`)}
                    checked={mode === value}
                    onChange={() => changeMode(value)}
                  />
                  <ModeIcon mode={value} />
                  <span className="mode-label">{label}</span>
                </label>
              </ShortcutHint>
            ))}
          </fieldset>
        )}
      </div>
      {coverNoteId && (
        <Modal
          label={t('cover.title')}
          className="cover-picker"
          backdropClose={closeCover}
          onEscape={closeCover}
          focusables={(dialog) => [
            ...dialog.querySelectorAll('button:not(:disabled), input[type="search"]'),
          ]}
        >
          <h2>{t('cover.title')}</h2>
          <CoverPicker
            images={images}
            selected={
              noteCover(data.notes.find((note) => note.id === coverNoteId)?.body ?? '')?.url
            }
            invoke={persistence.invoke}
            onApply={applyCover}
            onClose={closeCover}
          />
        </Modal>
      )}
      {shortcutsOpen && (
        <ShortcutsDialog
          onClose={() => {
            setShortcutsOpen(false)
            menuButton.current?.focus()
          }}
        />
      )}
      {desk && (
        <Desk
          tool={desk}
          onTool={setDesk}
          onClose={() => setDesk(null)}
          positions={notePositions.current}
          points={sessionPoints.current}
          bookmarks={bookmarks}
          data={data}
          active={personal}
          history={noteHistory}
          native={Boolean(persistence.invoke)}
          splitId={splitId}
          sidebarVisible={sidebarVisible}
          mode={mode}
          updatePrefs={updatePrefs}
          locked={blocked || switching}
          onHistory={() => {
            setDesk(null)
            menuActions.history()
          }}
          onJump={(id, offset) => {
            setDesk(null)
            setReleaseDoc(null)
            setChangelogTab('closed')
            setAdminTab('closed')
            jumpToTask(id, offset)
          }}
          onCreate={(name, body) => {
            setDesk(null)
            setMode('visual')
            createNote(name, body)
          }}
          onAppend={(links) => {
            const target = current.current.notes.find((n) => n.id === active?.id)
            if (!target || target.external) return
            setDesk(null)
            setReleaseDoc(null)
            setChangelogTab('closed')
            setAdminTab('closed')
            replaceActiveBody(
              target.body + (target.body.endsWith('\n\n') ? '' : '\n\n') + links + '\n\n',
            )
            changeMode('visual')
            requestAnimationFrame(() => {
              const view = visualRef.current
              if (view)
                view.dispatch({
                  selection: { anchor: view.state.doc.length },
                  scrollIntoView: true,
                })
            })
          }}
          onLoad={(space) => {
            const restored = restoreSpace(current.current, space)
            if (!restored) return
            setDesk(null)
            setPreviewId(null)
            setSplitId(restored.splitId)
            setFocusMode(false)
            setReleaseDoc(null)
            setChangelogTab('closed')
            setAdminTab('closed')
            commit(restored.document)
            setMode(['reading', 'source'].includes(space.mode) ? space.mode : 'visual')
          }}
        />
      )}
      {commandsOpen && (
        <CommandPalette
          commands={buildCommands({
            active: guideId ? null : active,
            activePinned: !shared && data.pinnedIds?.includes(data.activeId),
            prefs,
            trashCount: data.trash.length,
            desktop: Boolean(persistence.invoke),
            mode,
            isAdmin: sync.isAdmin,
          })
            .flatMap(([, entries]) => entries)
            .filter(([id]) => id !== 'commands')
            .map(([id, label, Icon, keys, disabled]) => ({
              id,
              label: t(label),
              Icon,
              keys,
              disabled: Boolean(disabled),
            }))}
          onRun={(id) => {
            setCommandsOpen(false)
            menuActions[id]?.()
          }}
          onClose={closeCommands}
        />
      )}
      {qrOpen && active && <QrNoteDialog note={active} onClose={() => setQrOpen(false)} />}
      {settingsOpen && (
        <SettingsDialog
          onOpenShared={openShared}
          prefs={prefs}
          sidebarVisible={sidebarVisible}
          folder={persistence.kind === 'vault' ? persistence.label : ''}
          desktop={Boolean(persistence.invoke)}
          note={guideId ? null : personal}
          history={noteHistory}
          sync={sync}
          updates={appUpdates}
          initialSection={settingsSection}
          onRestore={(body) => {
            noteHistory.record(
              { ...active, revision: active.revision + 1 },
              active.body,
              body,
              'restauracao',
            )
            updateBody(body)
            setSettingsOpen(false)
            focusEditor()
          }}
          onChange={updatePrefs}
          onRun={(id) => {
            setSettingsOpen(false)
            menuActions[id]?.()
          }}
          onClose={() => {
            setSettingsOpen(false)
            menuButton.current?.focus()
          }}
        />
      )}
      {palette && (
        <PaletteDialog
          inputRef={search}
          query={query}
          choices={choices}
          activeId={active?.id}
          selected={selected}
          onQuery={(value) => {
            setQuery(value)
            setSelected(0)
          }}
          onSelect={setSelected}
          onOpen={openNote}
          onClose={closePalette}
        />
      )}
      {conflict && (
        <ConflictDialog
          firstRef={conflictFirst}
          name={conflict.name}
          onResolve={resolveConflict}
          onClose={closeConflict}
        />
      )}
      {findOpen && (
        <FindDialog
          inputRef={findInput}
          replacementRef={replaceInput}
          query={findQuery}
          matchCount={findResult.matches.length}
          index={findIndex}
          error={findResult.error}
          options={findOptions}
          onOptions={(key) => {
            setFindOptions((options) => ({ ...options, [key]: !options[key] }))
            setFindIndex(0)
          }}
          replaceOpen={replaceOpen}
          onToggleReplace={() => setReplaceOpen((open) => !open)}
          replacement={replacement}
          onReplacement={setReplacement}
          onReplace={replaceFind}
          onQuery={(value) => {
            setFindQuery(value)
            setFindIndex(0)
          }}
          onStep={(step) => selectFind(findIndex + step)}
          onClose={closeFind}
        />
      )}
      {folderOpen && (
        <FolderDialog
          path={persistence.vault?.path ?? null}
          onChoose={chooseFolder}
          onUseAppStorage={useAppStorage}
          onClose={() => {
            setFolderOpen(false)
            setTimeout(() => menuButton.current?.focus(), 0)
          }}
        />
      )}
      {syncConflicts.length > 0 && !asking && (
        <SyncConflictDialog conflict={syncConflicts[0]} onResolve={resolveSync} />
      )}
      {asking?.kind === 'confirm' && (
        <ConfirmDialog
          message={asking.message}
          confirmLabel={asking.confirmLabel}
          cancelLabel={asking.cancelLabel}
          dismissLabel={asking.dismissLabel}
          single={asking.single}
          onAnswer={answer}
        />
      )}
      {asking?.kind === 'prompt' && (
        <PromptDialog label={asking.label} initial={asking.initial} onAnswer={answer} />
      )}
      {voice &&
        active &&
        voice.id === active.id &&
        !blocked &&
        !active.readOnly &&
        !active.shared &&
        !active.external && (
          <VoiceDialog
            note={active}
            notes={data.notes}
            selection={voice}
            close={() => setVoice(null)}
            apply={({ id, before, after }) => {
              const n = current.current.notes.find((item) => item.id === id)
              if (!n || n.body !== before || n.shared || n.external || n.readOnly) return false
              updateBody(after, undefined, undefined, id)
              return true
            }}
          />
        )}
      <Toaster
        position="top-right"
        theme={prefs.theme}
        offset={{ top: 58, right: 16 }}
        visibleToasts={4}
        closeButton
        toastOptions={{
          classNames: { toast: 'app-toast' },
          closeButtonAriaLabel: t('dialog.close'),
        }}
      />
    </main>
  )
}

createRoot(document.getElementById('root')).render(
  platform === 'mobile' ? <MobileShell /> : <App />,
)

function LibraryRail({ data, imageVersion = 0, onNew, onFind, onNote, onTasks, count }) {
  const pinned = new Set(data.pinnedIds)
  const notes = data.notes
    .filter((n) => !n.completedAt)
    .sort(
      (a, b) =>
        Number(pinned.has(b.id)) - Number(pinned.has(a.id)) ||
        (b.modifiedAt ?? 0) - (a.modifiedAt ?? 0),
    )
    .slice(0, 6)
  return (
    <div className="library-rail">
      <ShortcutButton label={t('menu.newNote')} keys={shortcutKeys('newNote')} onClick={onNew}>
        <Plus size={19} />
      </ShortcutButton>
      <ShortcutButton label={t('menu.findNote')} keys={shortcutKeys('findNote')} onClick={onFind}>
        <Search size={17} />
      </ShortcutButton>
      <ShortcutButton label={t('tasks.title') + ' · ' + count} onClick={onTasks}>
        <ListChecks size={18} />
        <small>{count}</small>
      </ShortcutButton>
      <div className="rail-notes">
        {notes.map((note) => {
          const name = displayName(note.name)
          const titleImage = noteTitleImage(note.body)
          const initials = name
            .trim()
            .split(/\s+/)
            .filter((word, i) => i === 0 || word.length > 2)
            .slice(0, 2)
            .map((word) => Array.from(word)[0])
            .join('')
            .toUpperCase()
          return (
            <ShortcutButton
              key={note.id}
              label={name}
              aria-current={data.activeId === note.id ? 'page' : undefined}
              onClick={() => onNote(note.id)}
            >
              {titleImage?.src ? (
                <NoteTitleThumb
                  src={titleImage.src}
                  version={imageVersion}
                  className="rail-note-thumb"
                  fallback={initials}
                />
              ) : (
                initials
              )}
              {pinned.has(note.id) && <Pin size={11} aria-label={t('tabs.pinned')} />}
            </ShortcutButton>
          )
        })}
      </div>
    </div>
  )
}
const sidebarWidthKey = 'sloth:sidebar-width'
function snapSidebar(value) {
  if (value < 150) return 56
  if (value < 252) return 240
  if (Math.abs(value - 312) <= 10) return 312
  return Math.min(560, Math.round(value))
}
function ResizableLibrary({ rail, children }) {
  const [width, setWidth] = useState(() => {
    try {
      return snapSidebar(Number(localStorage.getItem(sidebarWidthKey)) || 312)
    } catch {
      return 312
    }
  })
  const handle = useRef(null)
  const [limit, setLimit] = useState(() => Math.min(560, Math.floor(window.innerWidth / 2)))
  useEffect(() => {
    const update = () => setLimit(Math.min(560, Math.floor(window.innerWidth / 2)))
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  const actualWidth = Math.min(limit, width)
  useLayoutEffect(() => {
    const sidebar = handle.current.parentElement
    sidebar.style.setProperty('--sidebar-width', width + 'px')
    sidebar.toggleAttribute('data-rail', width === 56)
  }, [width])
  function resize(value) {
    const next = Math.min(limit, snapSidebar(value))
    setWidth(next)
    try {
      localStorage.setItem(sidebarWidthKey, String(next))
    } catch {
      // Keep resizing available with storage disabled.
    }
  }
  return (
    <>
      {width === 56 && rail}
      {children}
      <div
        ref={handle}
        className="sidebar-resize"
        role="separator"
        tabIndex={0}
        aria-label={t('sidebar.title')}
        aria-orientation="vertical"
        aria-controls="notes-sidebar"
        aria-valuemin={56}
        title={t('sidebar.resize')}
        aria-valuemax={limit}
        aria-valuenow={actualWidth}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) resize(event.clientX)
        }}
        onDoubleClick={() => resize(312)}
        onKeyDown={(event) => {
          const values = {
            ArrowLeft: actualWidth <= 240 ? 56 : actualWidth - 16,
            ArrowRight: actualWidth === 56 ? 240 : actualWidth + 16,
            Home: 56,
            End: limit,
            Enter: 312,
          }
          if (Object.hasOwn(values, event.key)) {
            event.preventDefault()
            resize(values[event.key])
          }
        }}
      />
    </>
  )
}
