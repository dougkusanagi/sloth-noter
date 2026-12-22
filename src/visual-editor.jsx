import { transforms } from './components/selection-ai.jsx'
import { noteTransform } from './editor/embedded.js'
import { noteTabsField } from './editor/note-tabs.jsx'
import { BLOCK_LABELS, CALLOUT_VARIANTS } from './block-catalog.js'
import { autoPairs } from './editor/auto-pairs.js'
import { selectedColors, blockColorMetadata } from './document-colors.js'
import { ColorPalette } from './components/color-palette.jsx'
import { documentColors, colorDocument, colorBlock } from './editor/document-colors.js'
import { EditorRecovery } from './components/editor-recovery.jsx'
import { DocumentOutline } from './components/document-outline.jsx'
import { ShortcutButton } from './components/shortcut-button.jsx'
import { openExternalLink } from './external-links.js'
import { TemplatePicker } from './components/template-picker.jsx'
import { VariablePicker } from './components/variable-picker.jsx'
import { writeProperty } from './frontmatter.js'
import { variableInsertEdit } from './variables.js'
import { renderTemplate, templateInsertEdit, templateList } from './templates.js'
import { TemplateStarters } from './components/template-starters.jsx'
import { titleLineNumber } from './frontmatter.js'
import { hideFrontmatter } from './editor/hide-frontmatter.js'
import { hiddenCover } from './editor/hidden-cover.js'
import { toast } from 'sonner'
import { Shortcut } from './components/main-menu.jsx'
import { blockKeys, blockShortcut, formatShortcut, shortcutEdit } from './editor-shortcuts.js'
import { transactionHistory } from './editor/history-log.js'
import { searchHighlights } from './editor/search.js'
import { clipboardImageFiles } from './clipboard.js'
import { clipboardAction } from './clipboard-actions.js'
import { ImageInsert } from './components/image-insert.jsx'
import { ensureTitle, mandatoryTitle, navigateTitle, skipHiddenProperties } from './title.js'
import { inlineSyntax } from './live-markdown.js'
import { TASK_STATUSES } from './tasks.js'
import {
  activeNoteId,
  dispatchTaskStatus,
  emptyBodyLine,
  emptyNoteBody,
  liveMarkdown,
  openLineTaskMenu,
  staticDocument,
  taskNotes,
} from './editor/live-decorations.js'
import { foldArchive, foldField } from './editor/folding.js'
import {
  columnArrowKeys,
  columnDrag,
  columnImageHandler,
  columnReadServices,
  columnsField,
} from './editor/columns.js'
import { railsLayer } from './editor/rails.js'
import {
  codeCopyHandler,
  codeFold,
  codeWrap,
  setCodeWrapping,
  stickyCodeCopy,
} from './editor/code-copy.js'
import { moveTable, tableAt, openTableMenu, tableUi } from './editor/table.js'
import { sheet } from './editor/sheet.js'
import { blockHandle, openBlockMenu } from './editor/block-handle.js'
import { SHORTCUT_ACTIONS, shortcutKeys } from './shortcut-registry.js'
import { OPEN_INSERT_EVENT } from './editor/block-actions.js'
import {
  androidShiftEnter,
  breakLine,
  continueList,
  historyKeys,
  indentList,
  moveList,
  navigateEmptyTask,
  navigateToFence,
  wrapSelectedText,
} from './editor/keys.js'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { currentLanguage, t } from './i18n.js'
import { documentChanges } from './search-scope.js'
import { openTaskMenu } from './editor/task-menu.js'
import { taskSummaryLine } from './editor/task-summary.js'
import { EMPTY_TASK_FILTER, setTaskFilter, taskFilterField } from './editor/task-filter.js'
import { hasTasks, moveTasksToSection, sectionTitles } from './task-note.js'
import { flushSync } from 'react-dom'
import { Annotation, Compartment, EditorSelection, EditorState } from '@codemirror/state'
import { defaultKeymap, history } from '@codemirror/commands'
import { EditorView, keymap, drawSelection } from '@codemirror/view'
import { webkitTailGuard } from './editor/webkit-tail.js'
import { activeFormats, formatSelection, selectionInCode } from './format-selection.js'
import { blockEdit } from './insert-block.js'
import { fencedPasteInEmptyBlock } from './fenced-paste.js'
import { markdownTree, walk } from './markdown-model.js'
import {
  CalendarClock,
  CodeXml,
  EyeOff,
  Search,
  ImagePlus,
  Heading2,
  List,
  ListCollapse,
  ListTodo,
  ListOrdered,
  Link,
  Quote,
  MessageSquare,
  Baseline,
  Table as TableIcon,
  Columns2,
  PanelsTopLeft,
  FileText,
  Braces,
  Copy,
  ClipboardPaste,
  Scissors,
  Bold,
  Italic,
  Strikethrough,
  ChevronDown,
  Sparkles,
  Ellipsis,
  Check,
} from 'lucide-react'
import { documentBlocks } from './block-move.js'
import { blockIconMarkup } from './editor/block-icons.js'
import {
  HEADING_LEVELS,
  TURN_INTO,
  TURN_INTO_MENU,
  isMenuEntryCurrent,
  menuKind,
  turnBlocksInto,
  listTableChange,
  applyListTable,
} from './editor/block-actions.js'
import { blockGaps } from './editor/block-gaps.js'

/* eslint-disable react/jsx-key -- static tuples, rendered with explicit keys below */

const formatButtons = [
  ['bold', 'format.bold', <Bold size={16} aria-hidden="true" />],
  ['strike', 'format.strike', <Strikethrough size={16} aria-hidden="true" />],
  ['italic', 'format.italic', <Italic size={16} aria-hidden="true" />],
  ['link', 'format.link', <Link size={16} aria-hidden="true" />],
  ['code', 'format.code', <CodeXml size={16} aria-hidden="true" />],
]
const clipboardButtons = [
  ['copy', 'editor.copy', <Copy size={16} aria-hidden="true" />, 'C'],
  ['cut', 'editor.cut', <Scissors size={16} aria-hidden="true" />, 'X'],
  ['paste', 'editor.paste', <ClipboardPaste size={16} aria-hidden="true" />, 'V'],
]
/* eslint-enable react/jsx-key */
const keysForLabel = (label) =>
  label === 'format.heading'
    ? blockKeys('h2')
    : shortcutKeys(SHORTCUT_ACTIONS.find((action) => action.label === label)?.id)

/**
 * The "/" menu, by group. Blocks that differ only by a detail (heading level, alert type) take
 * one entry; the variants are small buttons beside it, and a search for one ("aviso", "título 3")
 * makes it the entry's action.
 */
const blockGroups = [
  [
    'editor.blocksText',
    [
      {
        action: 'h2',
        label: 'block.heading',
        icon: Heading2,
        variants: ['h2', 'h3', 'h4'].map((level) => ({
          action: level,
          label: `block.${level}`,
          text: level.toUpperCase(),
        })),
      },
      { action: 'list', label: 'block.list', icon: List },
      { action: 'numbered', label: 'block.numbered', icon: ListOrdered },
      { action: 'task', label: 'block.task', icon: ListTodo },
      { action: 'quote', label: 'block.quote', icon: Quote },
      {
        action: 'callout-note',
        label: BLOCK_LABELS.callout,
        icon: MessageSquare,
        variants: CALLOUT_VARIANTS,
      },
      { action: 'code', label: BLOCK_LABELS.code, icon: CodeXml },
    ],
  ],
  [
    'editor.blocksLayout',
    [
      { action: 'table', label: BLOCK_LABELS.table, icon: TableIcon },
      { action: 'columns', label: BLOCK_LABELS.columns, icon: Columns2 },
      { action: 'accordion', label: BLOCK_LABELS.accordion, icon: ListCollapse },
      { action: 'tabs', label: BLOCK_LABELS.tabs, icon: PanelsTopLeft },
    ],
  ],
  [
    'editor.blocksInsert',
    [
      { action: 'image', label: BLOCK_LABELS.image, icon: ImagePlus },
      { action: 'link', label: BLOCK_LABELS.link, icon: Link },
      { action: 'template', label: BLOCK_LABELS.template, icon: FileText },
      { action: 'variable', label: BLOCK_LABELS.variable, icon: Braces },
    ],
  ],
]

const searchText = (text) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

function enterInlineCode(view, forward) {
  const { doc, selection } = view.state
  if (!selection.main.empty || selection.ranges.length !== 1) return false
  const { head } = selection.main
  const line = doc.lineAt(head)
  const offset = head - line.from
  if (line.text[offset - (forward ? 0 : 1)] !== '`' || insideCodeBlock(view.state, line))
    return false
  const code = inlineSyntax(line.text).find(
    (token) => token.kind === 'code' && (forward ? token.start : token.end) === offset,
  )
  if (!code) return false
  const pos = line.from + (forward ? code.contentStart : code.contentEnd)
  view.dispatch({
    selection: EditorSelection.create([EditorSelection.cursor(pos, forward ? 1 : -1)]),
    scrollIntoView: true,
    userEvent: 'select',
  })
  return true
}

/** The groups and entries that match the search; an entry found by a variant runs that variant. */
function filterBlockGroups(query) {
  const wanted = searchText(query.trim())
  return blockGroups
    .map(([group, entries]) => [
      group,
      entries.flatMap((entry) => {
        const matches = (action, label) => searchText(`${action} ${t(label)}`).includes(wanted)
        if (!wanted || matches(entry.action, entry.label)) return [entry]
        const variant = entry.variants?.find((item) => matches(item.action, item.label))
        return variant ? [{ ...entry, action: variant.action, label: variant.label }] : []
      }),
    ])
    .filter(([, entries]) => entries.length)
}

function insideCodeBlock(state, line) {
  let inside = false
  walk(markdownTree(state.doc.toString()), (node) => {
    if (
      node.type === 'code' &&
      node.position.start.line <= line.number &&
      node.position.end.line >= line.number
    )
      inside = true
  })
  return inside
}

const settleScrollAnnotation = Annotation.define()

export function VisualEditor(props) {
  return (
    <EditorRecovery body={props.body} noteId={props.noteId}>
      <EditorContent {...props} />
    </EditorRecovery>
  )
}

function EditorContent({
  noteId,
  scrollSnapshot,
  notes = [],
  body,
  onChange,
  onTemplateMode,
  onReady,
  onTransform,
  onSelectionChange,
  onSelectOccurrence,
  onSelectionAi,
  onStatisticsSelection,
  onOpenWiki,
  onImageFiles,
  onImageUrl,
  onCopy,
  onPaste,
  imageBusy,
  readOnly = false,
  bundled = false,
  wrapLines = true,
  wrapPage = wrapLines,
  sourceMode = false,
  outline = true,
  hideProperties = false,
  starters = false,
}) {
  const modeCompartment = useRef(new Compartment())
  const visualExtensionsRef = useRef(null)
  const appliedSourceMode = useRef(sourceMode)
  const sourceModeRef = useRef(sourceMode)
  sourceModeRef.current = sourceMode
  const notesCompartment = useRef(new Compartment())
  const wrappingCompartment = useRef(new Compartment())
  const readOnlyCompartment = useRef(new Compartment())
  const readOnlyRef = useRef(readOnly)
  readOnlyRef.current = readOnly
  const host = useRef(null),
    viewRef = useRef(null),
    syncing = useRef(false)
  const [toolbar, setToolbar] = useState(null)
  const [toolbarMenu, setToolbarMenu] = useState(null)
  const [colorScope, setColorScope] = useState('text')
  const toolbarKey = useRef('')
  const [insertAt, setInsertAt] = useState(null)
  const [blockMenu, setBlockMenu] = useState(false)
  const [blockQuery, setBlockQuery] = useState('')
  const blockSearch = useRef(null)
  const [imagePanel, setImagePanel] = useState(null)
  const [templatePanel, setTemplatePanel] = useState(null)
  const [variablePanel, setVariablePanel] = useState(null)
  const [startersAt, setStartersAt] = useState(null)
  const startersRef = useRef(starters)
  startersRef.current = starters
  const blockMenuRef = useRef(false)
  blockMenuRef.current = blockMenu || Boolean(imagePanel)
  const [linkEditing, setLinkEditing] = useState(false)
  const [linkUrl, setLinkUrl] = useState('')
  const linkInput = useRef(null)
  const callbacks = useRef({
    onChange,
    onReady,
    onTransform,
    onSelectionChange,
    onSelectOccurrence,
    onStatisticsSelection,
    onOpenWiki,
    onImageFiles,
    onImageUrl,
    imageBusy,
    onCopy,
    onPaste,
  })
  callbacks.current = {
    onChange,
    onReady,
    onTransform,
    onSelectionChange,
    onSelectOccurrence,
    onStatisticsSelection,
    onOpenWiki,
    onImageFiles,
    onImageUrl,
    imageBusy,
    onCopy,
    onPaste,
  }

  function positionToolbar(view) {
    const selection = view.state.selection.main
    const toolbarEl = host.current?.querySelector('.format-toolbar')
    const toolbarFocused = Boolean(toolbarEl?.contains(document.activeElement))
    if (
      sourceModeRef.current ||
      selection.empty ||
      (!view.hasFocus && !toolbarFocused) ||
      view.state.readOnly
    ) {
      setToolbar(null)
      return
    }
    const start = view.coordsAtPos(selection.from),
      end = view.coordsAtPos(selection.to)
    if (!start || !end) {
      setToolbar(null)
      return
    }
    if (start.top < 46 || start.top > window.innerHeight) {
      setToolbar(null)
      return
    }
    const text = view.state.doc.toString()
    const inCode = selectionInCode(markdownTree(text), selection.from, selection.to)
    const blocks = selectedBlocks(view)
    const kind =
      blocks.length &&
      blocks.every((block) => TURN_INTO.includes(block.kind) || block.kind === 'h6')
        ? blocks[0].kind
        : null
    const halfWidth = toolbarEl ? toolbarEl.offsetWidth / 2 + 8 : inCode ? 60 : 184
    const margin = Math.min(halfWidth, window.innerWidth / 2)
    const x = Math.max(margin, Math.min(window.innerWidth - margin, (start.left + end.right) / 2))
    const y = start.top > 55 ? start.top - 8 : end.bottom + 8
    setToolbar({
      x,
      y,
      below: start.top <= 55,
      inCode,
      kind,
      canConvertList: !inCode && Boolean(selectionTable(view)),
      colors: selectedColors(text, selection.from, selection.to),
      blockColors: blocks.length
        ? blockColorMetadata(view.state.doc.line(blocks[0].first).text) || {}
        : {},
      active: inCode ? [] : activeFormats(text, selection.from, selection.to),
    })
    // Color formatting changes the selection offsets. Keep its palette for subsequent edits.
    const key = `${selection.from}:${selection.to}`
    if (!toolbarEl) setToolbarMenu(null)
    else if (toolbarKey.current !== key)
      setToolbarMenu((current) => (current === 'colors' ? current : null))
    toolbarKey.current = key
  }

  useLayoutEffect(() => {
    // One correction per computed position: if CSS keeps the toolbar from moving,
    // retrying would loop forever.
    if (!toolbar || toolbar.nudged) return
    const el = host.current?.querySelector('.format-toolbar')
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (rect.width > window.innerWidth - 16) return
    let dx = 0
    if (rect.left < 8) dx = 8 - rect.left
    else if (rect.right > window.innerWidth - 8) dx = window.innerWidth - 8 - rect.right
    if (Math.abs(dx) > 0.5) {
      setToolbar((current) => (current ? { ...current, x: current.x + dx, nudged: true } : current))
    }
  }, [toolbar])

  // The blocks the selection touches, for "Turn into".
  function selectionTable(view) {
    const { doc, selection } = view.state
    const { from, to } = selection.main
    if (selection.ranges.length !== 1 || from === to) return null
    const first = doc.lineAt(from).number
    const last = doc.lineAt(to - 1).number
    if (first === last) return null
    return listTableChange(doc, first, [t('block.itemColumn'), t('block.statusColumn')], last)
  }

  function selectedBlocks(view) {
    const { from, to } = view.state.selection.main
    const doc = view.state.doc
    const first = doc.lineAt(from).number,
      last = doc.lineAt(to).number
    return documentBlocks(doc.toString()).filter(
      (block) => block.last >= first && block.first <= last,
    )
  }

  function turnSelectionInto(kind) {
    const view = viewRef.current
    if (!view) return
    setToolbarMenu(null)
    turnBlocksInto(view, selectedBlocks(view), kind)
  }

  // The rendered Y where the "/" tip sits on an empty note (1 line or 2+ empty lines),
  // so pressing Enter after the title keeps both the tip and the starter templates in place.
  function emptyNoteTipTop(view, titleLine) {
    const doc = view.state.doc
    if (doc.lines === titleLine) {
      const title = view.coordsAtPos(doc.line(titleLine).from)
      if (!title) return null
      const subtitleRect = view.dom.querySelector('.cm-empty-body-after')?.getBoundingClientRect()
      return subtitleRect
        ? subtitleRect.bottom
        : title.top + view.lineBlockAt(doc.line(titleLine).from).height + 28
    }
    const description = doc.line(titleLine + 1)
    const descriptionElement = view.contentDOM.querySelector('.cm-empty-body')
    const next = descriptionElement?.nextElementSibling
    const boundary = next?.classList.contains('cm-block-gap') ? next : descriptionElement
    return (
      boundary?.getBoundingClientRect().bottom ??
      lineTop(view, description) + view.lineBlockAt(description.from).height
    )
  }

  // On a note with only its title, the templates are offered below the "/" tip.
  function positionStarters(view) {
    view.requestMeasure({
      key: 'template-starters',
      read: () => {
        const doc = view.state.doc
        if (
          !startersRef.current ||
          sourceModeRef.current ||
          view.state.readOnly ||
          !emptyNoteBody(view.state)
        )
          return null
        const titleLine = titleLineNumber(doc)
        const title = view.coordsAtPos(doc.line(titleLine).from)
        const tipTop = emptyNoteTipTop(view, titleLine)
        if (!title || tipTop === null || title.top < 0 || title.top > window.innerHeight)
          return null
        const content = view.contentDOM.getBoundingClientRect()
        return {
          x: title.left,
          y: tipTop + 44,
          width: Math.max(0, content.right - title.left),
        }
      },
      write: (position) =>
        setStartersAt((old) =>
          old?.x === position?.x && old?.y === position?.y && old?.width === position?.width
            ? old
            : position,
        ),
    })
  }

  // Fills the empty note with a template. An untitled note takes the template's own title (selected
  // when it asks for one); a titled note keeps its title, as when a template is inserted.
  function startFromTemplate(id) {
    const view = viewRef.current
    const language = currentLanguage()
    const template = templateList(language).find((item) => item.id === id)
    if (!view || !template) return
    const doc = view.state.doc
    const titleLine = doc.line(titleLineNumber(doc))
    if (titleLine.text.replace(/^#\s*/, '').trim()) {
      const edit = templateInsertEdit(doc.toString(), doc.length, doc.length, id, language)
      if (!edit) return
      view.dispatch({
        changes: { from: edit.from, to: edit.to, insert: edit.insert },
        selection: EditorSelection.single(edit.selectionFrom, edit.selectionTo),
        userEvent: 'bloco',
        scrollIntoView: true,
      })
    } else {
      const { text, cursor } = renderTemplate(template.body, { language })
      const named = template.body.split('\n')[0].includes('{{title}}')
      const end = text.indexOf('\n')
      view.dispatch({
        changes: { from: titleLine.from, to: doc.length, insert: text },
        selection: named
          ? EditorSelection.single(
              titleLine.from + 2,
              titleLine.from + (end < 0 ? text.length : end),
            )
          : EditorSelection.single(titleLine.from + cursor),
        userEvent: 'bloco',
        scrollIntoView: true,
      })
    }
    setStartersAt(null)
    view.focus()
    if (template.mode) onTemplateMode?.(template.mode)
  }

  // The rendered line box: the height map can lag behind styled lines.
  const lineTop = (view, line) => {
    const element = [...view.contentDOM.children].find(
      (child) => child.classList.contains('cm-line') && view.posAtDOM(child) === line.from,
    )
    return element?.getBoundingClientRect().top ?? view.coordsAtPos(line.from)?.top ?? 0
  }

  function positionInsert(view) {
    positionStarters(view)
    if (sourceModeRef.current || blockMenuRef.current) return
    view.requestMeasure({
      key: 'insert-trigger',
      read: () => {
        if (!view.hasFocus || view.state.readOnly || !view.state.selection.main.empty) return null
        const line = view.state.doc.lineAt(view.state.selection.main.head)
        // In a note with only its title, the tip sits below the optional description.
        const titleLine = titleLineNumber(view.state.doc)
        if (line.number <= titleLine + 1 && line.number >= titleLine && emptyNoteBody(view.state)) {
          const title = view.coordsAtPos(view.state.doc.line(titleLine).from)
          const y = emptyNoteTipTop(view, titleLine)
          if (view.state.doc.lines === titleLine) {
            if (!title || y === null || title.top < 46 || title.bottom > window.innerHeight)
              return null
            return {
              from: view.state.doc.line(titleLine).to,
              x: title.left + 4,
              y,
              emptyNote: true,
            }
          }
          const description = view.state.doc.line(titleLine + 1)
          const subtitle = view.coordsAtPos(description.from)
          if (!subtitle || y === null || subtitle.top < 46 || subtitle.bottom > window.innerHeight)
            return null
          const x = title?.left ?? subtitle.left
          return {
            from: description.from,
            x: x + 4,
            // Exactly where the next line starts, so Enter does not move the tip.
            y,
            emptyNote: true,
          }
        }
        if (line.text.trim()) return null
        if (insideCodeBlock(view.state, line)) return null
        // The empty-body placeholder already explains the / key.
        if (line.number === emptyBodyLine(view.state)) return null
        const coords = view.coordsAtPos(line.from)
        if (!coords || coords.top < 46 || coords.top > window.innerHeight) return null
        // The line top, not the caret top, so taller empty paragraphs keep the tip in place.
        return { from: line.from, x: coords.left + 4, y: lineTop(view, line) }
      },
      write: (position) => {
        if (blockMenuRef.current) return
        setInsertAt(position)
      },
    })
  }

  // Opens the block menu ("/") on the cursor line when that line is empty.
  function openInsertMenu(view) {
    const selection = view.state.selection.main
    const line = view.state.doc.lineAt(selection.head)
    if (!selection.empty || line.text.trim() || insideCodeBlock(view.state, line)) return false
    const coords = view.coordsAtPos(selection.head)
    if (!coords) return false
    setInsertAt({
      from: line.from,
      x: coords.left + 4,
      y: lineTop(view, line),
      hasBodyPlaceholder: line.number === emptyBodyLine(view.state),
    })
    setBlockMenu(true)
    return true
  }

  function blockMenuLeft() {
    const width = Math.min(290, window.innerWidth - 16)
    return Math.max(8, Math.min(insertAt.x, window.innerWidth - width - 8))
  }

  function insertBlock(action) {
    const view = viewRef.current
    if (!view) return
    if (action === 'link') {
      setBlockMenu(false)
      const selection = view.state.selection.main
      if (selection.empty) {
        view.dispatch({
          changes: { from: selection.from, insert: '[](https://)' },
          selection: EditorSelection.single(selection.from + 1),
          userEvent: 'formatacao',
        })
        view.focus()
        return
      }
      const result = formatSelection(
        view.state.doc.toString(),
        selection.from,
        selection.to,
        'link',
        'https://',
      )
      if (result) {
        view.dispatch({
          changes: { from: result.from, to: result.to, insert: result.insert },
          selection: EditorSelection.single(result.selectionFrom, result.selectionTo),
          userEvent: 'formatacao',
        })
        view.focus()
      }
      return
    }
    const selection = view.state.selection.main
    if (action === 'image') {
      const coords = view.coordsAtPos(selection.head)
      if (coords)
        setInsertAt({ from: selection.from, x: Math.max(8, coords.left - 34), y: coords.top })
      setImagePanel({ from: selection.from, to: selection.to })
      setBlockMenu(false)
      setToolbar(null)
      return
    }
    if (action === 'variable') {
      setVariablePanel({ from: selection.from, to: selection.to })
      setBlockMenu(false)
      setInsertAt(null)
      setToolbar(null)
      return
    }
    if (action === 'template') {
      setTemplatePanel({ from: selection.from, to: selection.to })
      setBlockMenu(false)
      setInsertAt(null)
      setToolbar(null)
      return
    }
    const edit = blockEdit(view.state.doc.toString(), selection.from, selection.to, action)
    if (!edit) return
    view.dispatch({
      changes: { from: edit.from, to: edit.to, insert: edit.insert },
      selection:
        action === 'tabs'
          ? EditorSelection.single(edit.from + edit.insert.length)
          : EditorSelection.single(edit.selectionFrom, edit.selectionTo),
      userEvent: 'bloco',
      scrollIntoView: true,
    })
    setBlockMenu(false)
    setInsertAt(null)
    view.focus()
    if (action === 'columns') {
      const from = edit.from + edit.insert.indexOf('<!-- sloth:columns -->')
      requestAnimationFrame(() =>
        view.dom
          .querySelector(`[data-columns-from="${from}"] .cm-column-editor .cm-content`)
          ?.focus(),
      )
    }
  }

  function applyFormat(action, url = '') {
    const view = viewRef.current
    if (!view) return
    const selection = view.state.selection.main
    const result = formatSelection(
      view.state.doc.toString(),
      selection.from,
      selection.to,
      action,
      url,
    )
    if (!result) return
    view.dispatch({
      changes: { from: result.from, to: result.to, insert: result.insert },
      selection: EditorSelection.single(result.selectionFrom, result.selectionTo),
      userEvent: 'formatacao',
    })
    view.focus()
    setLinkEditing(false)
    setLinkUrl('')
    positionToolbar(view)
  }

  async function runClipboard(action) {
    const view = viewRef.current
    if (!view) return
    await clipboardAction(view, action, { onPaste: callbacks.current.onPaste })
  }

  useEffect(() => {
    if (linkEditing) linkInput.current?.focus()
  }, [linkEditing])
  useEffect(() => {
    if (blockMenu) {
      setBlockQuery('')
      requestAnimationFrame(() => blockSearch.current?.focus())
    }
  }, [blockMenu])
  useEffect(() => {
    if (!blockMenu) return
    function closeOnOutsideClick(event) {
      if (event.target.closest?.('.insert-trigger, .insert-button, .block-menu')) return
      flushSync(() => {
        setBlockMenu(false)
        setInsertAt(null)
      })
    }
    document.addEventListener('pointerdown', closeOnOutsideClick, true)
    document.addEventListener('click', closeOnOutsideClick, true)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick, true)
      document.removeEventListener('click', closeOnOutsideClick, true)
    }
  }, [blockMenu])

  function sourceExtensions() {
    return [
      keymap.of([...defaultKeymap, ...historyKeys]),
      EditorView.contentAttributes.of({
        'aria-label': t('mode.sourceEditor'),
        spellcheck: 'false',
        autocapitalize: 'off',
      }),
    ]
  }

  useLayoutEffect(() => {
    const visualExtensions = [
      documentColors,
      skipHiddenProperties,
      hiddenCover,
      taskSummaryLine,
      taskFilterField,
      androidShiftEnter,
      keymap.of([
        ...TASK_STATUSES.map((status, index) => ({
          key: 'Alt-' + (index + 1),
          run: (view) => {
            const line = view.state.doc.lineAt(view.state.selection.main.head)
            if (!/^\s*(?:[-*+]|\d+[.)])\s+\[/.test(line.text)) return false
            const mark = line.from + line.text.indexOf('[') + 1
            dispatchTaskStatus(view, mark, status)
            return true
          },
        })),
        {
          // Moves the selected tasks to another H2 section, picked in a small menu.
          key: 'Mod-Shift-m',
          preventDefault: true,
          run: (view) => {
            const { from, to } = view.state.selection.main
            const first = view.state.doc.lineAt(from).number - 1
            const last = view.state.doc.lineAt(to).number - 1
            const text = view.state.doc.toString()
            const lines = text.split('\n').slice(first, last + 1)
            // Not on a task: the keys are left to the browser and the other shortcuts.
            if (!lines.some((line) => /^\s*(?:[-*+]|\d+[.)])\s+\[.\]/.test(line))) return false
            const sections = sectionTitles(text)
            const coords = view.coordsAtPos(from) ?? { left: 0, bottom: 0 }
            openTaskMenu({
              x: coords.left,
              y: coords.bottom + 4,
              statuses: false,
              label: t('task.moveMenu'),
              restoreFocus: () => view.focus(),
              extra: sections.length
                ? sections.map((section) => ({
                    label: t('task.moveTo', { section }),
                    onSelect: () => {
                      const current = view.state.doc.toString()
                      const next = moveTasksToSection(current, first, last, section).body
                      if (next !== current)
                        view.dispatch({
                          changes: documentChanges(current, next),
                          userEvent: 'tarefa',
                        })
                    },
                  }))
                : [{ label: t('task.noSections'), onSelect: () => {} }],
            })
            return true
          },
        },
        {
          key: 'Shift-Home',
          run: (view) => {
            const range = view.state.selection.main
            if (view.state.selection.ranges.length !== 1 || range.head !== view.state.doc.length)
              return false
            view.dispatch({
              selection: EditorSelection.single(
                range.anchor,
                view.state.doc.lineAt(range.head).from,
              ),
              scrollIntoView: true,
            })
            return true
          },
        },
        {
          key: 'Mod-d',
          run: (view) => {
            const selection = view.state.selection
            const main = selection.main
            if (main.empty) {
              const word = view.state.wordAt(main.head)
              if (!word) return false
              view.dispatch({ selection: EditorSelection.single(word.from, word.to) })
              if (!view.state.readOnly) {
                callbacks.current.onSelectOccurrence?.(
                  view.state.sliceDoc(word.from, word.to),
                  word.from,
                )
              }
              return true
            }
            const text = view.state.sliceDoc(main.from, main.to)
            const doc = view.state.doc.toString()
            const occupied = selection.ranges
            let from = main.to
            for (let i = 0; i < doc.length; i++) {
              let found = doc.indexOf(text, from)
              if (found < 0) found = doc.indexOf(text)
              if (found < 0) break
              if (!occupied.some((range) => found < range.to && found + text.length > range.from)) {
                view.dispatch({
                  selection: EditorSelection.create(
                    [...occupied, EditorSelection.range(found, found + text.length)],
                    occupied.length,
                  ),
                })
                if (!view.state.readOnly) callbacks.current.onSelectOccurrence?.(text, found)
                return true
              }
              from = found + 1
              if (from >= doc.length) from = 0
            }
            return true
          },
        },
        { key: 'Ctrl-Shift-ArrowUp', run: (view) => moveList(view, -1) },
        { key: 'Ctrl-Shift-ArrowDown', run: (view) => moveList(view, 1) },
        { key: 'Enter', run: (view) => moveTable(view, 'enter') },
        { key: 'Shift-Enter', run: (view) => moveTable(view, 'shift-enter') },
        { key: 'Tab', run: (view) => indentList(view) },
        { key: 'Shift-Tab', run: (view) => indentList(view, true) },
        { key: 'Tab', run: (view) => navigateTitle(view) },
        { key: 'Shift-Tab', run: (view) => navigateTitle(view, true) },
        { key: 'Tab', run: (view) => moveTable(view, 'tab') },
        { key: 'Shift-Tab', run: (view) => moveTable(view, 'shift-tab') },
        { key: 'ArrowUp', run: (view) => moveTable(view, 'up') },
        { key: 'ArrowDown', run: (view) => moveTable(view, 'down') },
        { key: 'ArrowLeft', run: (view) => moveTable(view, 'left') },
        { key: 'ArrowRight', run: (view) => moveTable(view, 'right') },
        { key: 'ArrowLeft', run: (view) => enterInlineCode(view, false) },
        { key: 'ArrowRight', run: (view) => enterInlineCode(view, true) },
        { key: 'Home', run: (view) => moveTable(view, 'home') },
        { key: 'End', run: (view) => moveTable(view, 'end') },
        { key: 'Backspace', run: (view) => moveTable(view, 'backspace') },
        { key: 'Delete', run: (view) => moveTable(view, 'delete') },
        { key: 'Enter', run: continueList },
        { key: 'Shift-Enter', run: breakLine },
        { key: 'ArrowDown', run: (view) => navigateEmptyTask(view, 1) },
        { key: 'ArrowUp', run: (view) => navigateEmptyTask(view, -1) },
        { key: 'ArrowDown', run: (view) => navigateToFence(view, 1) },
        { key: 'ArrowUp', run: (view) => navigateToFence(view, -1) },
        // Ctrl+I is italic here, not "select parent syntax".
        ...defaultKeymap.filter((binding) => binding.key !== 'Mod-i'),
        ...historyKeys,
      ]),
      EditorView.contentAttributes.of({
        'aria-label': t('editor.visual'),
        spellcheck: 'false',
      }),
      EditorView.domEventHandlers({
        keydown: (event, view) => {
          if (view.state.readOnly && !((event.ctrlKey || event.metaKey) && event.key === 'Enter'))
            return false
          if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey) {
            if (openInsertMenu(view)) {
              event.preventDefault()
              return true
            }
          }
          const block = blockShortcut(event)
          if (block) {
            event.preventDefault()
            event.stopPropagation()
            insertBlock(block)
            return true
          }
          if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
            const line = view.state.doc.lineAt(view.state.selection.main.head)
            const token = inlineSyntax(line.text).find(
              (token) =>
                token.kind === 'wiki' &&
                line.from + token.start <= view.state.selection.main.head &&
                line.from + token.end >= view.state.selection.main.head,
            )
            if (token) {
              event.preventDefault()
              callbacks.current.onOpenWiki?.(token.target)
              return true
            }
          }
          const shortcut = formatShortcut(event)
          if (shortcut === 'blockMenu') {
            if (!openBlockMenu(view)) return false
            event.preventDefault()
            event.stopPropagation()
            return true
          }
          if (shortcut) {
            const { from, to } = view.state.selection.main
            const edit = shortcutEdit(view.state.doc.toString(), from, to, shortcut)
            if (!edit) return false
            event.preventDefault()
            event.stopPropagation()
            view.dispatch({
              changes: { from: edit.from, to: edit.to, insert: edit.insert },
              selection: EditorSelection.single(edit.selectionFrom, edit.selectionTo),
              userEvent: 'formatacao',
            })
            return true
          }
          return wrapSelectedText(event, view)
        },
        paste: (event, view) => {
          if (view.state.readOnly) {
            event.preventDefault()
            return true
          }
          const selection = view.state.selection.main
          const files = clipboardImageFiles(event.clipboardData)
          if (files.length) {
            event.preventDefault()
            event.stopPropagation()
            callbacks.current.onImageFiles?.(files, { from: selection.from, to: selection.to })
            return true
          }
          const pasted = event.clipboardData?.getData('text/plain')
          const replacement =
            pasted && fencedPasteInEmptyBlock(view.state.doc, selection.from, selection.to, pasted)
          if (!replacement) return false
          event.preventDefault()
          view.dispatch({
            changes: { from: replacement.from, to: replacement.to, insert: replacement.insert },
            selection: EditorSelection.single(replacement.selection),
            userEvent: 'input.paste',
          })
          return true
        },
        mousedown: (event, view) => {
          const cell = event.target.closest?.('.cm-md-table-cell')
          if (cell?.dataset.cellEmpty === 'true') {
            event.preventDefault()
            event.stopPropagation()
            const from = Number(cell.dataset.cellFrom)
            view.focus()
            view.dispatch({ selection: EditorSelection.single(from), scrollIntoView: true })
            return true
          }
          if (
            cell &&
            event.target.closest?.('.cm-md-inline-link') &&
            !view.state.readOnly &&
            !event.ctrlKey &&
            !event.metaKey
          ) {
            const from = Number(cell.dataset.cellFrom)
            const to = Number(cell.dataset.cellTo)
            if (Number.isSafeInteger(from) && Number.isSafeInteger(to)) {
              event.preventDefault()
              view.focus()
              view.dispatch({ selection: EditorSelection.single(to) })
              return true
            }
          }
          const wiki = event.target.closest?.('[data-wiki]')
          if (wiki) {
            event.preventDefault()
            event.stopPropagation()
            callbacks.current.onOpenWiki?.(wiki.dataset.wiki)
            return true
          }
          const link = event.target.closest?.('.cm-md-inline-link')
          if (
            link &&
            (view.state.readOnly || event.ctrlKey || event.metaKey) &&
            link.dataset.href
          ) {
            event.preventDefault()
            event.stopPropagation()
            openExternalLink(link.dataset.href).catch((error) => toast.error(String(error)))
            return true
          }
          if (cell || event.target.closest?.('button')) return false
          const line = event.target.closest?.('.cm-line')
          if (line === event.target && line.querySelector('[data-wiki]') && !view.state.readOnly) {
            const position = view.posAtCoords({ x: event.clientX, y: event.clientY }, false)
            if (position != null) {
              const bounds = view.state.doc.lineAt(view.posAtDOM(line, 0))
              event.preventDefault()
              view.focus()
              view.dispatch({
                selection: EditorSelection.single(
                  Math.max(bounds.from, Math.min(bounds.to, position)),
                ),
              })
              return true
            }
          }
          if (line && !line.classList.contains('cm-md-table-row')) return false
          // A table at the end of the note leaves no line to click below it:
          // a click there starts a new paragraph after the table.
          const end = view.state.doc.lineAt(view.state.doc.length)
          if (
            !line &&
            !view.state.readOnly &&
            event.target.closest?.('.cm-content, .cm-scroller') &&
            tableAt(view.state.doc, end.number)
          ) {
            const lastLine = view.domAtPos(end.to).node
            const lastRow = (lastLine.nodeType === 1 ? lastLine : lastLine.parentElement)?.closest(
              '.cm-line',
            )
            if (lastRow && event.clientY > lastRow.getBoundingClientRect().bottom) {
              event.preventDefault()
              view.focus()
              view.dispatch({
                changes: { from: end.to, insert: view.state.lineBreak.repeat(2) },
                selection: EditorSelection.single(end.to + view.state.lineBreak.length * 2),
                userEvent: 'input',
                scrollIntoView: true,
              })
              return true
            }
          }
          const position =
            view.posAtCoords({ x: event.clientX, y: event.clientY }) ??
            (event.target.closest?.('.cm-content, .cm-scroller') ? view.state.doc.length : null)
          if (position === null) return false
          event.preventDefault()
          view.focus()
          view.dispatch({ selection: EditorSelection.single(position) })
          return true
        },
        contextmenu: (event, view) => {
          const cell = event.target.closest?.('.cm-md-table-cell')
          if (cell && view.state.readOnly) return false
          if (!cell) {
            // A long press keeps selecting text here; Shift keeps the system menu at hand.
            if (event.shiftKey || event.pointerType === 'touch' || event.pointerType === 'pen')
              return false
            if (view.dom.closest('.mobile-shell') || event.target.closest?.('a, img, button'))
              return false
            if (!event.target.closest?.('.cm-line')) return false
            const pos = view.posAtCoords({ x: event.clientX, y: event.clientY }, false)
            const selected = view.state.selection.ranges.some(
              (range) => !range.empty && range.from <= pos && pos <= range.to,
            )
            if (selected || !openLineTaskMenu(view, pos, { x: event.clientX, y: event.clientY }))
              return false
            event.preventDefault()
            return true
          }
          const from = Number(cell.dataset.cellFrom)
          if (!Number.isSafeInteger(from)) return false
          const line = view.state.doc.lineAt(from)
          const table = tableAt(view.state.doc, line.number)
          if (!table || line.number === table.first + 1) return false
          const column = Number(cell.dataset.column)
          const row = line.number === table.first ? 0 : line.number - table.first - 1
          event.preventDefault()
          event.stopPropagation()
          openTableMenu(view, table.first, null, {
            cell: { row, column },
            x: event.clientX || cell.getBoundingClientRect().left,
            y: event.clientY || cell.getBoundingClientRect().top,
          })
          return true
        },
        focus: (_event, view) => {
          positionToolbar(view)
          positionInsert(view)
          return false
        },
        blur: (event) => {
          if (!event.relatedTarget?.closest?.('.format-toolbar')) setToolbar(null)
          if (
            !event.relatedTarget?.closest?.(
              '.insert-trigger, .insert-button, .block-menu, .image-insert',
            )
          ) {
            setInsertAt(null)
            setBlockMenu(false)
          }
          return false
        },
      }),
      foldField,
      columnsField,
      columnArrowKeys,
      columnDrag,
      columnImageHandler.of((files, point) => callbacks.current.onImageFiles?.(files, point)),
      columnReadServices.of({
        onCopy: (text) => callbacks.current.onCopy?.(text),
        onOpenWiki: (target) => callbacks.current.onOpenWiki?.(target),
      }),
      railsLayer,
      tableUi,
      sheet,
      blockHandle,
      blockGaps,
      liveMarkdown,
      noteTabsField,
      stickyCodeCopy,
      codeCopyHandler.of((source) => callbacks.current.onCopy?.(source)),
    ]
    visualExtensionsRef.current = visualExtensions
    appliedSourceMode.current = sourceModeRef.current
    let pendingScroll = null
    let view
    const scheduleSettleScroll = (token) => {
      if (!view) return
      view.requestMeasure({
        key: 'record-scroll-into-view',
        read: () => null,
        write: () => {
          // CodeMirror applies scrollTarget synchronously after measureRequests finish.
          // Wait for this measure pass to return before capturing scrollY/scrollTop.
          queueMicrotask(() => {
            if (pendingScroll !== token || !view.dom.isConnected) return
            token.windowY = window.scrollY
            token.domY = view.scrollDOM.scrollTop
            requestAnimationFrame(() => {
              if (
                pendingScroll !== token ||
                !view.dom.isConnected ||
                !view.hasFocus ||
                view.state.selection.main.head !== token.pos ||
                Math.abs(window.scrollY - token.windowY) > 2 ||
                Math.abs(view.scrollDOM.scrollTop - token.domY) > 2
              ) {
                if (pendingScroll === token) pendingScroll = null
                return
              }
              view.requestMeasure({
                key: 'settle-scroll-into-view',
                read: () =>
                  pendingScroll === token && view.state.selection.main.head === token.pos
                    ? view.coordsAtPos(token.pos)
                    : null,
                write: (coords) => {
                  if (pendingScroll !== token) return
                  if (
                    Math.abs(window.scrollY - token.windowY) > 2 ||
                    Math.abs(view.scrollDOM.scrollTop - token.domY) > 2 ||
                    !view.hasFocus ||
                    view.state.selection.main.head !== token.pos
                  ) {
                    pendingScroll = null
                    return
                  }
                  const safeTop = 56
                  const safeBottom = window.innerHeight - 40
                  if (coords && coords.top >= safeTop && coords.bottom <= safeBottom) {
                    pendingScroll = null
                    positionInsert(view)
                    return
                  }
                  if (token.remaining <= 0) {
                    pendingScroll = null
                    return
                  }
                  token.remaining -= 1
                  queueMicrotask(() => {
                    if (
                      pendingScroll !== token ||
                      !view.dom.isConnected ||
                      !view.hasFocus ||
                      view.state.selection.main.head !== token.pos ||
                      Math.abs(window.scrollY - token.windowY) > 2 ||
                      Math.abs(view.scrollDOM.scrollTop - token.domY) > 2
                    ) {
                      if (pendingScroll === token) pendingScroll = null
                      return
                    }
                    token.windowY = null
                    token.domY = null
                    view.dispatch({
                      effects: EditorView.scrollIntoView(token.pos, { yMargin: 48 }),
                      annotations: settleScrollAnnotation.of(true),
                    })
                    scheduleSettleScroll(token)
                  })
                },
              })
            })
          })
        },
      })
    }
    view = new EditorView({
      state: EditorState.create({
        doc: ensureTitle(body),
        selection: { anchor: 2 },
        extensions: [
          // Starts editable; the effect below switches to read-only after the first measure.
          readOnlyCompartment.current.of(EditorState.readOnly.of(false)),
          // Preview keeps the same view; drop every edit except task toggles and outside sync.
          EditorState.transactionFilter.of((transaction) =>
            transaction.docChanged &&
            transaction.startState.readOnly &&
            !syncing.current &&
            (transaction.startState.facet(staticDocument) || !transaction.isUserEvent('tarefa'))
              ? []
              : transaction,
          ),
          staticDocument.of(bundled),
          onTransform ? noteTransform.of(callbacks) : [],
          mandatoryTitle,
          webkitTailGuard,
          autoPairs,
          history(),
          drawSelection(),
          codeWrap,
          codeFold,
          EditorState.allowMultipleSelections.of(true),
          wrappingCompartment.current.of(wrapPage ? EditorView.lineWrapping : []),
          notesCompartment.current.of([
            taskNotes.of(notes),
            activeNoteId.of(noteId),
            hideFrontmatter.of(hideProperties),
          ]),
          searchHighlights,
          modeCompartment.current.of(sourceModeRef.current ? sourceExtensions() : visualExtensions),
          EditorView.updateListener.of((update) => {
            if (update.selectionSet || update.docChanged) {
              callbacks.current.onStatisticsSelection?.(
                update.state.selection.ranges
                  .filter((range) => !range.empty)
                  .map((range) => update.state.doc.sliceString(range.from, range.to))
                  .join('\n'),
              )
            }
            if (update.docChanged && !syncing.current)
              callbacks.current.onChange(
                update.state.doc.toString(),
                update.changes,
                (before, after) => transactionHistory(update.transactions, before, after),
              )
            if (
              update.selectionSet &&
              update.view.hasFocus &&
              update.transactions.some(
                (transaction) =>
                  transaction.isUserEvent('select') && !transaction.isUserEvent('select.pointer'),
              )
            )
              callbacks.current.onSelectionChange?.(update.state.selection.main)
            if (
              !update.state.readOnly &&
              !sourceModeRef.current &&
              update.transactions.some(
                (transaction) =>
                  transaction.scrollIntoView && !transaction.annotation(settleScrollAnnotation),
              )
            ) {
              const token = {
                pos: update.state.selection.main.head,
                windowY: null,
                domY: null,
                remaining: 8,
              }
              pendingScroll = token
              scheduleSettleScroll(token)
            } else if (
              pendingScroll &&
              (update.selectionSet || update.docChanged) &&
              !update.transactions.some((transaction) =>
                transaction.annotation(settleScrollAnnotation),
              )
            ) {
              pendingScroll = null
            }
            if (
              update.selectionSet ||
              update.docChanged ||
              update.viewportChanged ||
              update.geometryChanged
            ) {
              positionToolbar(update.view)
              positionInsert(update.view)
            }
          }),
        ],
      }),
      parent: host.current,
      scrollTo: scrollSnapshot,
    })
    viewRef.current = view
    const capturePointerSelection = (event) => {
      if (event.target.closest?.('button, input, select, textarea')) return
      const line = event.target.closest?.('.cm-line')
      const insideColumn = event.target.closest?.('.cm-column-editor')
      const point = { x: event.clientX, y: event.clientY }
      const modified = event.ctrlKey || event.metaKey || event.shiftKey || event.altKey
      queueMicrotask(() => {
        if (!view.dom.isConnected) return
        const selection = view.state.selection.main
        if (
          line?.isConnected &&
          !insideColumn &&
          !modified &&
          !view.state.readOnly &&
          !line.classList.contains('cm-md-table-row') &&
          selection.empty
        ) {
          const bounds = view.state.doc.lineAt(view.posAtDOM(line, 0))
          if (selection.head < bounds.from || selection.head > bounds.to) {
            const position = view.posAtCoords(point, false)
            if (position != null)
              view.dispatch({
                selection: EditorSelection.single(
                  Math.max(bounds.from, Math.min(bounds.to, position)),
                ),
              })
          }
        }
        callbacks.current.onSelectionChange?.(view.state.selection.main)
      })
    }
    view.dom.addEventListener('pointerup', capturePointerSelection)
    const focusBlankArea = (event) => {
      if (event.target.closest?.('.cm-editor') !== view.dom) return
      if (
        event.target.closest?.(
          '.cm-line, .cm-md-table-cell, button, .format-toolbar, .insert-trigger, .insert-button, .block-menu',
        )
      )
        return
      const position =
        view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.state.doc.length
      event.preventDefault()
      view.focus()
      view.dispatch({ selection: EditorSelection.single(position) })
    }
    const reposition = () => {
      if (
        pendingScroll &&
        pendingScroll.windowY !== null &&
        (Math.abs(window.scrollY - pendingScroll.windowY) > 2 ||
          Math.abs(view.scrollDOM.scrollTop - pendingScroll.domY) > 2)
      ) {
        pendingScroll = null
      }
      positionToolbar(view)
      positionInsert(view)
    }
    // Both the document and editor can scroll; the trigger uses viewport coordinates.
    window.addEventListener('scroll', reposition, true)
    const resize = () => {
      setBlockMenu(false)
      reposition()
    }
    window.addEventListener('resize', resize)
    let layoutFrame = 0
    const layoutObserver = new ResizeObserver(() => {
      cancelAnimationFrame(layoutFrame)
      layoutFrame = requestAnimationFrame(reposition)
    })
    layoutObserver.observe(view.dom)
    layoutObserver.observe(view.contentDOM)
    view.scrollDOM.addEventListener('mousedown', focusBlankArea)
    const openInsert = () => openInsertMenu(view)
    view.dom.addEventListener(OPEN_INSERT_EVENT, openInsert)
    foldArchive(view)
    positionStarters(view)
    callbacks.current.onReady(view)
    return () => {
      pendingScroll = null
      view.dom.removeEventListener('pointerup', capturePointerSelection)
      callbacks.current.onReady(null)
      viewRef.current = null
      window.removeEventListener('scroll', reposition, true)
      window.removeEventListener('resize', resize)
      layoutObserver.disconnect()
      cancelAnimationFrame(layoutFrame)
      view.scrollDOM.removeEventListener('mousedown', focusBlankArea)
      view.dom.removeEventListener(OPEN_INSERT_EVENT, openInsert)
      view.destroy()
    }
    // The view is recreated per note; later body changes are synced by the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noteId])

  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    let cancelled = false
    const apply = () => {
      if (cancelled || viewRef.current !== view) return
      if (view.composing || view.compositionStarted || appliedSourceMode.current === sourceMode)
        return
      appliedSourceMode.current = sourceMode
      view.dispatch({
        effects: modeCompartment.current.reconfigure(
          sourceMode ? sourceExtensions() : visualExtensionsRef.current,
        ),
      })
      setToolbar(null)
      setInsertAt(null)
      setBlockMenu(false)
      setImagePanel(null)
    }
    const onCompositionEnd = () => setTimeout(apply, 0)
    view.contentDOM.addEventListener('compositionend', onCompositionEnd)
    apply()
    return () => {
      cancelled = true
      view.contentDOM.removeEventListener('compositionend', onCompositionEnd)
    }
  }, [sourceMode, noteId])

  // Synchronize controlled text before the next browser input; a passive effect can
  // replay an older body over rapid EditContext updates on Android.
  useLayoutEffect(() => {
    const view = viewRef.current
    if (!view || view.state.doc.toString() === body) return
    syncing.current = true
    // Only the changed stretch is replaced, so the cursor stays where the user is typing.
    view.dispatch({ changes: documentChanges(view.state.doc.toString(), body) })
    syncing.current = false
  }, [body])

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: wrappingCompartment.current.reconfigure(wrapPage ? EditorView.lineWrapping : []),
    })
  }, [wrapPage, noteId])

  useEffect(() => {
    viewRef.current?.dispatch({ effects: setCodeWrapping.of(wrapLines) })
  }, [wrapLines, noteId])

  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    // A view created read-only keeps stale line heights for unrevealed lines, which
    // misplaces rails and line-boundary moves; switch once the editable layout is measured.
    view.requestMeasure({
      key: 'read-only',
      read: () => null,
      // Dispatching inside the measure cycle is not allowed.
      write: () =>
        queueMicrotask(() => {
          const next = readOnlyRef.current
          if (viewRef.current === view && view.state.readOnly !== next) {
            view.dispatch({
              effects: readOnlyCompartment.current.reconfigure(EditorState.readOnly.of(next)),
            })
            requestAnimationFrame(() => {
              if (viewRef.current === view) view.dispatch({})
            })
          }
        }),
    })
    if (readOnly) {
      setToolbar(null)
      setInsertAt(null)
      setBlockMenu(false)
      setImagePanel(null)
    }
  }, [readOnly])

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: notesCompartment.current.reconfigure([
        taskNotes.of(notes),
        activeNoteId.of(noteId),
        hideFrontmatter.of(hideProperties),
      ]),
    })
  }, [notes, noteId, hideProperties])

  const [taskFilter, setTaskFilterState] = useState(EMPTY_TASK_FILTER)
  const noteHasTasks = !sourceMode && hasTasks(body)

  useEffect(() => {
    setTaskFilterState(EMPTY_TASK_FILTER)
  }, [noteId])

  useEffect(() => {
    const view = viewRef.current
    if (!view || sourceMode) return
    view.dispatch({ effects: setTaskFilter.of(taskFilter) })
  }, [taskFilter, sourceMode])

  const filteredGroups = filterBlockGroups(blockQuery)
  return (
    <div
      className={`visual-editor${sourceMode ? ' source-mode' : ''}${readOnly ? ' read-only' : ''}${blockMenu ? ' block-menu-open' : ''}`}
      data-wrap-page={wrapPage}
      ref={host}
    >
      {noteHasTasks && (
        <div
          className="editor-task-filters"
          role="region"
          aria-label={t('tasks.filterPlaceholder')}
        >
          <label className="board-filter-search">
            <Search size={13} aria-hidden="true" />
            <input
              type="search"
              value={taskFilter.query}
              placeholder={t('tasks.filterPlaceholder')}
              aria-label={t('tasks.filterPlaceholder')}
              onChange={(event) =>
                setTaskFilterState((prev) => ({ ...prev, query: event.target.value }))
              }
            />
          </label>
          <button
            type="button"
            className="board-filter-chip"
            aria-pressed={taskFilter.onlyDue}
            onClick={() => setTaskFilterState((prev) => ({ ...prev, onlyDue: !prev.onlyDue }))}
          >
            <CalendarClock size={13} aria-hidden="true" />
            {t('board.filterDue')}
          </button>
          <button
            type="button"
            className="board-filter-chip"
            aria-pressed={taskFilter.hideDone}
            onClick={() => setTaskFilterState((prev) => ({ ...prev, hideDone: !prev.hideDone }))}
          >
            <EyeOff size={13} aria-hidden="true" />
            {t('board.filterHideDone')}
          </button>
        </div>
      )}
      {outline && !sourceMode && (
        // The dock sticks below the header, so the outline stays in view while the note scrolls.
        <div className="document-outline-dock">
          <DocumentOutline
            viewRef={viewRef}
            body={body}
            onNavigate={(anchor) => {
              const view = viewRef.current
              if (!view) return
              view.dispatch({
                selection: { anchor },
                effects: EditorView.scrollIntoView(anchor, { y: 'start', yMargin: 80 }),
              })
              view.focus()
            }}
          />
        </div>
      )}
      {toolbar && (
        <div
          className={`format-toolbar${toolbar.below ? ' below' : ''}`}
          role="toolbar"
          aria-label={t('editor.formatBar')}
          style={{ left: toolbar.x, top: toolbar.y }}
          onMouseDown={(event) => {
            if (!event.target.closest('input')) event.preventDefault()
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && toolbarMenu) {
              event.preventDefault()
              event.stopPropagation()
              setToolbarMenu(null)
              viewRef.current?.focus()
            }
          }}
        >
          {linkEditing ? (
            <form
              className="format-link"
              onSubmit={(event) => {
                event.preventDefault()
                applyFormat('link', linkUrl)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault()
                  setLinkEditing(false)
                  viewRef.current?.focus()
                }
              }}
            >
              <input
                ref={linkInput}
                aria-label={t('editor.linkUrl')}
                type="text"
                inputMode="url"
                placeholder="https://..."
                value={linkUrl}
                onChange={(event) => setLinkUrl(event.target.value)}
                required
              />
              <ShortcutButton type="submit" label={t('editor.linkApply')} keys="Enter">
                ↗
              </ShortcutButton>
            </form>
          ) : (
            <>
              {toolbar.inCode &&
                clipboardButtons.map(([action, label, icon, keys]) => (
                  <ShortcutButton
                    key={action}
                    type="button"
                    label={t(label)}
                    keys={keys}
                    onClick={() => runClipboard(action)}
                  >
                    {icon}
                  </ShortcutButton>
                ))}
              <details
                className="document-color-menu"
                open={toolbarMenu === 'colors'}
                onToggle={(event) => {
                  if (!event.currentTarget.open) return
                  const box = event.currentTarget.getBoundingClientRect()
                  const panel = event.currentTarget.querySelector('.document-color-panel')
                  panel.style.left = `${Math.max(8, Math.min(box.left, innerWidth - panel.offsetWidth - 8)) - box.left}px`
                  panel.style.top = `${Math.max(8, Math.min(box.bottom + 8, innerHeight - panel.offsetHeight - 8)) - box.top}px`
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault()
                    event.stopPropagation()
                    setToolbarMenu(null)
                    viewRef.current?.focus()
                  }
                }}
              >
                <summary
                  onMouseDown={(event) => event.preventDefault()}
                  aria-label={t('colors.title')}
                  onClick={(event) => {
                    event.preventDefault()
                    setToolbarMenu(toolbarMenu === 'colors' ? null : 'colors')
                  }}
                >
                  <Baseline size={16} aria-hidden="true" />
                </summary>
                <div
                  className="document-color-panel"
                  onMouseDown={(event) => event.preventDefault()}
                >
                  {!toolbar.inCode && (
                    <div className="color-scope" role="group" aria-label={t('colors.applyTo')}>
                      {['text', 'block'].map((scope) => (
                        <button
                          type="button"
                          key={scope}
                          aria-pressed={colorScope === scope}
                          onClick={() => setColorScope(scope)}
                        >
                          {t(`colors.scope.${scope}`)}
                        </button>
                      ))}
                    </div>
                  )}
                  <ColorPalette
                    value={
                      toolbar.inCode || colorScope === 'block'
                        ? toolbar.blockColors
                        : toolbar.colors
                    }
                    onChange={(property, color) => {
                      const view = viewRef.current
                      if (toolbar.inCode || colorScope === 'block')
                        for (const block of [...selectedBlocks(view)].reverse())
                          colorBlock(view, block, property, color)
                      else colorDocument(view, property, color)
                    }}
                    onReset={() => {
                      const view = viewRef.current
                      if (toolbar.inCode || colorScope === 'block')
                        for (const block of [...selectedBlocks(view)].reverse())
                          colorBlock(view, block, 'reset')
                      else colorDocument(view, 'reset')
                    }}
                  />
                </div>
              </details>
              {toolbar.canConvertList && (
                <ShortcutButton
                  type="button"
                  label={t('block.listTable')}
                  onClick={() => {
                    const view = viewRef.current
                    const change = view && selectionTable(view)
                    if (change) applyListTable(view, change)
                  }}
                >
                  <TableIcon size={16} aria-hidden="true" />
                </ShortcutButton>
              )}
              {!toolbar.inCode && toolbar.kind && (
                <>
                  <button
                    type="button"
                    className={`format-menu-trigger${toolbarMenu === 'type' ? ' open' : ''}`}
                    aria-label={t('format.turnInto', { block: t(`block.${toolbar.kind}`) })}
                    title={t('format.turnInto', { block: t(`block.${toolbar.kind}`) })}
                    aria-haspopup="menu"
                    aria-expanded={toolbarMenu === 'type'}
                    onClick={() => setToolbarMenu(toolbarMenu === 'type' ? null : 'type')}
                  >
                    <span
                      className="format-menu-icon"
                      dangerouslySetInnerHTML={{ __html: blockIconMarkup[toolbar.kind] }}
                    />
                    <ChevronDown size={12} aria-hidden="true" />
                  </button>
                  <span className="format-separator" aria-hidden="true" />
                </>
              )}
              {!toolbar.inCode &&
                formatButtons.map(([action, label, icon]) => (
                  <ShortcutButton
                    key={action}
                    type="button"
                    label={t(label)}
                    keys={keysForLabel(label)}
                    aria-pressed={toolbar.active.includes(action)}
                    className={toolbar.active.includes(action) ? 'active' : undefined}
                    onClick={() =>
                      action === 'link' && !toolbar.active.includes('link')
                        ? setLinkEditing(true)
                        : applyFormat(action)
                    }
                  >
                    {icon}
                  </ShortcutButton>
                ))}
              {!toolbar.inCode && (
                <>
                  {onTransform && !readOnly && (
                    <button
                      type="button"
                      aria-label={t('ai.toTable')}
                      title={t('ai.toTable')}
                      onClick={() => {
                        const view = viewRef.current
                        if (!view) return
                        const range = view.state.selection.main
                        setToolbarMenu(null)
                        onTransform('to-table', range)
                      }}
                    >
                      <TableIcon size={16} aria-hidden="true" />
                    </button>
                  )}
                  <span className="format-separator" aria-hidden="true" />
                  <button
                    type="button"
                    className={`format-menu-trigger${toolbarMenu === 'more' ? ' open' : ''}`}
                    aria-label={t('format.more')}
                    title={t('format.more')}
                    aria-haspopup="menu"
                    aria-expanded={toolbarMenu === 'more'}
                    onClick={() => setToolbarMenu(toolbarMenu === 'more' ? null : 'more')}
                  >
                    <Ellipsis size={16} aria-hidden="true" />
                  </button>
                </>
              )}
              {onSelectionAi && !toolbar.inCode && (
                <button
                  type="button"
                  aria-label="IA local"
                  title="IA local"
                  aria-expanded={toolbarMenu === 'ai'}
                  onClick={() => setToolbarMenu(toolbarMenu === 'ai' ? null : 'ai')}
                >
                  <Sparkles size={16} />
                </button>
              )}
              {toolbarMenu && toolbarMenu !== 'colors' && (
                <div
                  className={`format-dropdown format-dropdown-${toolbarMenu}`}
                  role="menu"
                  aria-label={
                    toolbarMenu === 'ai'
                      ? 'IA local'
                      : t(toolbarMenu === 'type' ? 'block.turnInto' : 'format.more')
                  }
                  onKeyDown={(event) => {
                    const buttons = [...event.currentTarget.querySelectorAll('button')]
                    const index = buttons.indexOf(document.activeElement)
                    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                      event.preventDefault()
                      const step = event.key === 'ArrowDown' ? 1 : buttons.length - 1
                      buttons[(index + step) % buttons.length]?.focus()
                    }
                    if (event.key === 'Escape') {
                      event.preventDefault()
                      setToolbarMenu(null)
                      viewRef.current?.focus()
                    }
                  }}
                >
                  {toolbarMenu === 'ai'
                    ? Object.entries(transforms).map(([action, label]) => (
                        <button
                          key={action}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setToolbarMenu(null)
                            onSelectionAi(action)
                          }}
                        >
                          {label}
                        </button>
                      ))
                    : toolbarMenu === 'type'
                      ? TURN_INTO_MENU.map((entry) => {
                          const kind = menuKind(entry, toolbar.kind)
                          const current = isMenuEntryCurrent(entry, toolbar.kind)
                          const button = (
                            <button
                              key={entry}
                              type="button"
                              role="menuitemradio"
                              aria-checked={current}
                              onClick={() => turnSelectionInto(kind)}
                            >
                              <span
                                className="format-menu-icon"
                                dangerouslySetInnerHTML={{ __html: blockIconMarkup[kind] }}
                              />
                              <span className="menu-item-label">{t(`block.${entry}`)}</span>
                              {current && entry !== 'heading' && (
                                <Check size={14} aria-hidden="true" />
                              )}
                            </button>
                          )
                          if (entry !== 'heading') return button
                          // One row for the headings, with the level beside it.
                          return (
                            <div key={entry} className="menu-variant-row">
                              {button}
                              <span
                                className="menu-variants"
                                role="group"
                                aria-label={t('block.headingLevel')}
                              >
                                {HEADING_LEVELS.map((level) => (
                                  <button
                                    key={level}
                                    type="button"
                                    role="menuitemradio"
                                    className="menu-variant"
                                    aria-checked={level === toolbar.kind}
                                    aria-label={t(`block.${level}`)}
                                    title={t(`block.${level}`)}
                                    onClick={() => turnSelectionInto(level)}
                                  >
                                    {level.toUpperCase()}
                                  </button>
                                ))}
                              </span>
                            </div>
                          )
                        })
                      : clipboardButtons.map(([action, label, icon, keys]) => (
                          <button
                            key={action}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setToolbarMenu(null)
                              runClipboard(action)
                            }}
                          >
                            <span className="format-menu-icon">{icon}</span>
                            <span className="menu-item-label">{t(label)}</span>
                            <Shortcut keys={keys} />
                          </button>
                        ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
      {insertAt && (
        <>
          <span
            hidden={insertAt.hasBodyPlaceholder}
            className="insert-trigger"
            aria-hidden="true"
            style={{ left: insertAt.x, top: insertAt.y }}
          >
            {t('editor.slashBefore')} <kbd>/</kbd> {t('editor.slashAfter')}
          </span>
          <button
            type="button"
            className="insert-button"
            aria-label={t('editor.insertBlock')}
            title={t('editor.insertBlock')}
            aria-expanded={blockMenu}
            style={{ left: Math.max(4, insertAt.x - 38), top: insertAt.y }}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              // Blocks go below the empty subtitle, which stays available.
              const view = viewRef.current
              if (insertAt.emptyNote && view && !blockMenu)
                view.dispatch({
                  selection: EditorSelection.single(
                    view.state.doc.line(titleLineNumber(view.state.doc)).to,
                  ),
                })
              setBlockMenu(!blockMenu)
            }}
          >
            <svg
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M10 4.5v11M4.5 10h11" />
            </svg>
          </button>
          {blockMenu && (
            <div
              className="block-menu"
              role="group"
              aria-label={t('editor.insertBlock')}
              style={{
                left: blockMenuLeft(),
                top: Math.max(
                  52,
                  Math.min(
                    insertAt.y + 30,
                    window.innerHeight - Math.min(420, window.innerHeight * 0.6) - 8,
                  ),
                ),
              }}
              onMouseDown={(event) => {
                if (event.target !== blockSearch.current) event.preventDefault()
              }}
              onKeyDown={(event) => {
                const block = blockShortcut(event)
                if (block) {
                  event.preventDefault()
                  event.stopPropagation()
                  insertBlock(block)
                  return
                }
                // Up and down go through the entries; left and right through an entry's variants.
                const buttons = [...event.currentTarget.querySelectorAll('.block-menu-entry')]
                const active = document.activeElement
                const row = active?.closest?.('.menu-variant-row')
                const index = buttons.indexOf(row ? row.querySelector('.block-menu-entry') : active)
                if ((event.key === 'ArrowRight' || event.key === 'ArrowLeft') && row) {
                  event.preventDefault()
                  const items = [...row.querySelectorAll('button')]
                  const step = event.key === 'ArrowRight' ? 1 : -1
                  items[
                    Math.max(0, Math.min(items.length - 1, items.indexOf(active) + step))
                  ]?.focus()
                }
                if (
                  event.target !== blockSearch.current &&
                  event.key.length === 1 &&
                  !event.ctrlKey &&
                  !event.metaKey &&
                  !event.altKey
                ) {
                  event.preventDefault()
                  setBlockQuery((query) => query + event.key)
                  blockSearch.current?.focus()
                }
                if (event.key === 'Enter' && event.target === blockSearch.current) {
                  event.preventDefault()
                  buttons[0]?.click()
                }
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault()
                  buttons[
                    (index + (event.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length
                  ]?.focus()
                }
                if (event.key === 'Home' && event.target !== blockSearch.current) {
                  event.preventDefault()
                  buttons[0]?.focus()
                }
                if (event.key === 'End' && event.target !== blockSearch.current) {
                  event.preventDefault()
                  buttons.at(-1)?.focus()
                }
                if (event.key === 'Escape') {
                  event.preventDefault()
                  setBlockMenu(false)
                  viewRef.current?.focus()
                }
                if (event.key === 'Tab') setBlockMenu(false)
              }}
            >
              <input
                ref={blockSearch}
                className="block-search"
                value={blockQuery}
                onChange={(event) => setBlockQuery(event.target.value)}
                placeholder={t('editor.blockSearch')}
                aria-label={t('editor.blockSearch')}
              />
              {filteredGroups.map(([group, entries]) => (
                <div key={group} className="block-menu-group" role="group" aria-label={t(group)}>
                  <div className="block-menu-caption" aria-hidden="true">
                    {t(group)}
                  </div>
                  {entries.map(({ action, label, icon: Icon, variants }) => {
                    const entry = (
                      <ShortcutButton
                        key={action}
                        className="block-menu-entry"
                        label={t(label)}
                        keys={variants ? undefined : blockKeys(action)}
                        type="button"
                        onClick={() => insertBlock(action)}
                      >
                        <Icon className="block-icon" aria-hidden="true" />
                        <span className="menu-item-label">{t(label)}</span>
                        {/* With variants beside it, each variant shows its own shortcut. */}
                        {!variants && blockKeys(action) && <Shortcut keys={blockKeys(action)} />}
                      </ShortcutButton>
                    )
                    if (!variants) return entry
                    return (
                      <div key={label} className="menu-variant-row">
                        {entry}
                        <span className="menu-variants">
                          {variants.map((variant) => (
                            <ShortcutButton
                              key={variant.action}
                              type="button"
                              className="menu-variant"
                              data-callout={variant.callout}
                              label={t(variant.label)}
                              keys={blockKeys(variant.action)}
                              onClick={() => insertBlock(variant.action)}
                            >
                              {variant.text ?? <span className="menu-variant-dot" />}
                            </ShortcutButton>
                          ))}
                        </span>
                      </div>
                    )
                  })}
                </div>
              ))}
              {!filteredGroups.length && (
                <p className="block-no-results" role="status">
                  {t('editor.noBlocks')}
                </p>
              )}
            </div>
          )}
        </>
      )}
      {startersAt && (
        <TemplateStarters
          templates={templateList(currentLanguage())}
          position={startersAt}
          onPick={startFromTemplate}
        />
      )}
      {variablePanel && (
        <VariablePicker
          body={viewRef.current?.state.doc.toString() ?? ''}
          modifiedAt={
            viewRef.current?.state
              .facet(taskNotes)
              .find((note) => note.id === viewRef.current.state.facet(activeNoteId))?.modifiedAt
          }
          createdAt={
            viewRef.current?.state
              .facet(taskNotes)
              .find((note) => note.id === viewRef.current.state.facet(activeNoteId))?.createdAt
          }
          onClose={() => {
            setVariablePanel(null)
            viewRef.current?.focus()
          }}
          onCreateProperty={(key, choice) => {
            const view = viewRef.current
            const range = variablePanel
            setVariablePanel(null)
            if (!view) return
            const doc = view.state.doc.toString()
            const withProp = writeProperty(doc, key, '')
            if (withProp === null) return
            const delta = withProp.length - doc.length
            const edit = variableInsertEdit(range.from + delta, range.to + delta, choice)
            const next = withProp.slice(0, edit.from) + edit.insert + withProp.slice(edit.to)
            view.dispatch({
              changes: { from: 0, to: doc.length, insert: next },
              selection: EditorSelection.single(edit.selectionFrom, edit.selectionTo),
              userEvent: 'bloco',
              scrollIntoView: true,
            })
            view.focus()
          }}
          onPick={(choice) => {
            const view = viewRef.current
            const range = variablePanel
            setVariablePanel(null)
            if (!view) return
            const edit = variableInsertEdit(range.from, range.to, choice)
            view.dispatch({
              changes: { from: edit.from, to: edit.to, insert: edit.insert },
              selection: EditorSelection.single(edit.selectionFrom, edit.selectionTo),
              userEvent: 'bloco',
              scrollIntoView: true,
            })
            view.focus()
          }}
        />
      )}
      {templatePanel && (
        <TemplatePicker
          language={currentLanguage()}
          onClose={() => {
            setTemplatePanel(null)
            viewRef.current?.focus()
          }}
          onPick={(id) => {
            const view = viewRef.current
            const range = templatePanel
            setTemplatePanel(null)
            if (!view) return
            const edit = templateInsertEdit(
              view.state.doc.toString(),
              range.from,
              range.to,
              id,
              currentLanguage(),
            )
            if (!edit) return
            view.dispatch({
              changes: { from: edit.from, to: edit.to, insert: edit.insert },
              selection: EditorSelection.single(edit.selectionFrom, edit.selectionTo),
              userEvent: 'bloco',
              scrollIntoView: true,
            })
            view.focus()
            const mode = templateList(currentLanguage()).find((item) => item.id === id)?.mode
            if (mode) onTemplateMode?.(mode)
          }}
        />
      )}
      {imagePanel && (
        <ImageInsert
          position={{
            left: Math.min(
              insertAt?.x ?? 20,
              window.innerWidth - Math.min(320, window.innerWidth - 24) - 12,
            ),
            top: Math.max(52, Math.min((insertAt?.y ?? 80) + 30, window.innerHeight - 320)),
          }}
          busy={imageBusy}
          onFiles={(files) => onImageFiles(files, imagePanel)}
          onUrl={(url) => onImageUrl(url, imagePanel)}
          onClose={() => {
            setImagePanel(null)
            setInsertAt(null)
            viewRef.current?.focus()
            requestAnimationFrame(() => {
              if (viewRef.current) positionInsert(viewRef.current)
            })
          }}
        />
      )}
    </div>
  )
}
