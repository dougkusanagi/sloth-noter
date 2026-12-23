import { aiEnabled } from './ai-availability.js'
import {
  LayoutDashboard,
  FilePlus,
  FileText,
  Braces,
  Copy,
  Focus,
  Search,
  ScanSearch,
  Replace,
  Pencil,
  X,
  Trash2,
  Undo2,
  History,
  PanelBottom,
  Image,
  FileInput,
  FileOutput,
  Download,
  FolderOpen,
  Archive,
  PanelLeft,
  PanelsTopLeft,
  SunMoon,
  Globe,
  Minus,
  Plus,
  Eye,
  Code,
  BookOpen,
  Columns3,
  Keyboard,
  Settings,
  Info,
  Terminal,
  LifeBuoy,
  NotebookPen,
  MoveHorizontal,
  ChevronsDownUp,
  ChevronsUpDown,
  WrapText,
  ListTree,
  QrCode,
  Shield,
  Sparkles,
} from 'lucide-react'
import { t, LANGUAGES } from './i18n.js'
import { shortcutKeys } from './shortcut-registry.js'

/**
 * Every action the app can run. The main menu shows only the `inMenu` ones: frequent actions
 * without another visible place in the interface. The command palette (Ctrl+Shift+P) lists them
 * all, so the rest stays one search away.
 * Entries: [id, label key or text, icon, shortcut, disabled, inMenu].
 */
export function buildCommands(options) {
  // Shortcuts come from the registry, so the ones changed in Settings show here too.
  return commandGroups(options).map(([group, entries]) => [
    group,
    entries.map((entry) =>
      entry[3]
        ? [entry[0], entry[1], entry[2], shortcutKeys(entry[0]) ?? entry[3], ...entry.slice(4)]
        : entry,
    ),
  ])
}

function commandGroups({ active, activePinned, prefs, trashCount, desktop, mode, isAdmin }) {
  // A shared note has no local history, sessions or template mark; some open without write access.
  const personal = active && !active.shared
  const locked = !active || Boolean(active.external) || Boolean(active.readOnly)
  const noFold = !active || mode === 'source'
  const language = LANGUAGES[prefs.language] ?? LANGUAGES['pt-BR']
  return [
    [
      'menu.notes',
      [
        ['newNote', 'menu.newNote', FilePlus, 'T', false, true],
        ['findNote', 'menu.findNote', Search, 'P', false, true],
        ['searchAllNotes', 'menu.searchAllNotes', Search, 'Shift+F', false, true],
        ['desk', 'desk.title', LayoutDashboard, undefined, false, true],
        ['spaces', 'desk.spaces', PanelsTopLeft],
        ['blocks', 'desk.blocks', Copy],
        ['ideas', 'desk.ideas', ScanSearch],
        ['study', 'desk.study', BookOpen, undefined, !personal],
        ['timeline', 'desk.timeline', History, undefined, !personal],
        ['findInNote', 'menu.findInNote', ScanSearch, 'F', !active],
        ['replaceInNote', 'find.replace', Replace, 'H', !active || active.readOnly],
        ...(desktop ? [['history', 'history.title', History, 'Shift+H', !personal, true]] : []),
        ['rename', 'menu.rename', Pencil, 'F2', locked],
        ['noteCover', 'cover.title', Image, undefined, locked],
        [
          'copyToNotes',
          'external.copy',
          Copy,
          undefined,
          !active?.external,
          Boolean(active?.external),
        ],
        [
          'toggleTemplate',
          prefs.templateNotes?.[active?.id] ? 'menu.removeTemplate' : 'menu.useAsTemplate',
          FileText,
          undefined,
          !personal || locked,
        ],
        ['insertProperties', 'menu.insertProperties', Braces, undefined, locked],
        ['archiveTasks', 'tasks.archive', Archive, 'Shift+A', !active || active.readOnly],
        ...(aiEnabled
          ? [
              ['aiSummarize', 'ai.summarize', Sparkles, undefined, !active],
              ['aiToTable', 'ai.toTable', Sparkles, undefined, !active],
              ['aiReorderList', 'ai.reorderList', Sparkles, undefined, !active],
            ]
          : []),
        ['reopenTab', 'tabs.reopen', Undo2, 'Shift+T'],
        ['previousTab', 'tabs.previous', PanelsTopLeft, 'PageUp', !active],
        ['nextTab', 'tabs.next', PanelsTopLeft, 'PageDown', !active],
        ['closeTab', 'tabs.close', X, 'W', !active || activePinned],
        [
          'trashMove',
          active?.shared ? 'shared.trash' : 'menu.trashMove',
          Trash2,
          'Shift+Delete',
          !active || active.readOnly,
          true,
        ],
        ['undoDelete', 'menu.undoDelete', Undo2, undefined, !trashCount],
      ],
    ],
    [
      'menu.files',
      [
        ['images', 'images.title', Image, 'Shift+L', false, true],
        ['addImage', 'images.import', Plus],
        ['import', 'menu.import', FileInput, 'O', false, true],
        ['export', 'menu.export', FileOutput, 'E', !active, true],
        ['shareQr', 'qr.send', QrCode, 'Shift+Q', !active, true],
        [
          'trash',
          trashCount ? t('menu.trash', { count: trashCount }) : t('menu.trashEmpty'),
          Trash2,
          'Alt+Delete',
          false,
          true,
        ],
        ['backup', 'menu.backupDownload', Archive, 'Shift+S'],
        ['restoreBackup', 'menu.backupRestore', FileInput],
        ...(desktop ? [['folder', 'menu.folder', FolderOpen, 'Shift+O']] : []),
      ],
    ],
    [
      'menu.view',
      [
        ['focus', 'focus.toggle', Focus, 'Alt+F', !active],
        ['outline', 'outline.label', ListTree, 'Alt+T', !active || mode === 'source'],
        ['sidebar', 'sidebar.toggle', PanelLeft, 'Alt+B'],
        ['visual', 'mode.visual', Eye, 'Alt+1'],
        ['source', 'mode.source', Code, 'Alt+2'],
        ['reading', 'mode.reading', BookOpen, 'Alt+3'],
        ['board', 'mode.board', Columns3, 'Alt+4', !active],
        ['foldAll', 'menu.foldAll', ChevronsDownUp, undefined, noFold],
        ['unfoldAll', 'menu.unfoldAll', ChevronsUpDown, undefined, noFold],
        ['wrapLines', 'menu.wrapAll', WrapText],
        ['wrapPage', 'menu.wrapPage', WrapText, undefined, !active],
        ['tabs', prefs.tabsVisible ? 'menu.tabsHide' : 'menu.tabsShow', PanelsTopLeft],
        [
          'status',
          prefs.statusVisible === false ? 'menu.statusShow' : 'menu.statusHide',
          PanelBottom,
        ],
        ['theme', t('menu.theme', { theme: t(`theme.${prefs.theme}`) }), SunMoon],
        ['smaller', 'menu.smaller', Minus, '-'],
        ['larger', 'menu.larger', Plus, '+'],
        ['resetText', 'menu.resetText', Undo2, '0'],
        ['resetWidth', 'menu.resetWidth', Undo2, 'Alt+0'],
        ['narrower', 'menu.narrower', MoveHorizontal, 'Alt+-'],
        ['wider', 'menu.wider', MoveHorizontal, 'Alt++'],
        ['language', t('menu.language', { language }), Globe],
      ],
    ],
    [
      'menu.app',
      [
        ['commands', 'menu.commands', Terminal, 'Shift+P', false, true],
        ['settings', 'menu.settings', Settings, ',', false, true],
        ['about', 'settings.about', Info, 'F1'],
        ['shortcuts', 'menu.shortcuts', Keyboard, 'Shift+/'],
        ['welcome', 'menu.welcome', LifeBuoy, 'Alt+H', false, true],
        ['changelog', 'settings.changelog', NotebookPen, 'Shift+N', false, true],
        ...(isAdmin ? [['admin', 'admin.title', Shield, 'Alt+A', false, true]] : []),
        ...(desktop ? [['updates', 'updates.check', Download, 'Shift+U', false, true]] : []),
      ],
    ],
  ]
}
