import { ColorPalette } from '../components/color-palette.jsx'
import { colorDocument, colorBlock } from '../editor/document-colors.js'
import { openLineTaskMenu } from '../editor/live-decorations.js'
import { documentBlocks } from '../block-move.js'
import { setTableCellColor, tableFlags } from '../editor/table.js'
import { blockColorMetadata, selectedColors } from '../document-colors.js'
import { useEffect, useRef, useState } from 'react'
import { nextBlockCursor } from './structural-trackpad.js'
import { triggerHaptic } from './haptics.js'
import {
  ArrowDown,
  ArrowUp,
  Bold,
  CalendarDays,
  CaseSensitive,
  ClipboardPaste,
  Code,
  Copy,
  IndentDecrease,
  IndentIncrease,
  Italic,
  KeyboardOff,
  Link as LinkIcon,
  List,
  ListChecks,
  Scissors,
  Strikethrough,
  Undo2,
  Plus,
  ArrowLeft,
  ArrowRight,
  MoreHorizontal,
  WrapText,
  Palette,
} from 'lucide-react'
import { EditorSelection } from '@codemirror/state'
import { undo } from '@codemirror/commands'
import { shortcutEdit } from '../editor-shortcuts.js'
import { blockEdit } from '../insert-block.js'
import { activeFormats } from '../format-selection.js'
import { indentList, moveList } from '../editor/keys.js'
import { clipboardAction } from '../clipboard-actions.js'
import { formattingContext, taskLineEdit } from './formatting-context.js'
import {
  addColumnEdit,
  columnBlockAt,
  moveSelectionToColumnEdit,
  removeColumnEdit,
} from '../columns.js'
import { codeAt, alignTableColumn } from './editing-actions.js'
import { toggleWrap, codeCopyHandler } from '../editor/code-copy.js'
import {
  tableContextAt,
  moveTable,
  insertTableRowAt,
  insertTableColumnAt,
  removeTableRowAt,
  removeTableColumnAt,
} from '../editor/table.js'
import { t } from '../i18n.js'

/* eslint-disable react/jsx-key -- static tuples, rendered with explicit keys below */
const styleButtons = [
  ['bold', 'format.bold', <Bold size={20} aria-hidden="true" />],
  ['italic', 'format.italic', <Italic size={20} aria-hidden="true" />],
  ['strike', 'format.strike', <Strikethrough size={20} aria-hidden="true" />],
  ['code', 'format.code', <Code size={20} aria-hidden="true" />],
  ['link', 'format.link', <LinkIcon size={20} aria-hidden="true" />],
]
/* eslint-enable react/jsx-key */

function Button({ label, pressed, onClick, children }) {
  return (
    <button
      type="button"
      aria-label={t(label)}
      aria-pressed={pressed}
      title={t(label)}
      onPointerDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

/** B14: Compact structural trackpad pill — slide horizontally to jump block by block without scrolling the bar. */
function TrackpadButton({ view, composing }) {
  const drag = useRef(null)
  const step = (direction) => {
    if (!view || composing) return
    const next = nextBlockCursor(
      view.state.doc.toString(),
      view.state.selection.main.head,
      direction,
    )
    if (next === null) return
    view.dispatch({
      selection: EditorSelection.cursor(next),
      scrollIntoView: true,
    })
    triggerHaptic('heading')
  }
  return (
    <button
      type="button"
      className="mobile-trackpad"
      aria-label={t('mobile.trackpad')}
      title={t('mobile.trackpad')}
      style={{ touchAction: 'none' }}
      onPointerDown={(event) => {
        event.preventDefault()
        drag.current = { x: event.clientX, moved: false }
        try {
          event.currentTarget.setPointerCapture(event.pointerId)
        } catch {
          // Ignore when pointer capture is unavailable.
        }
      }}
      onPointerMove={(event) => {
        if (!drag.current) return
        const dx = event.clientX - drag.current.x
        if (Math.abs(dx) >= 28) {
          drag.current.x = event.clientX
          drag.current.moved = true
          step(dx > 0 ? 1 : -1)
        }
      }}
      onPointerUp={() => {
        const wasMoved = drag.current?.moved
        drag.current = null
        if (!wasMoved) step(1)
      }}
      onPointerCancel={() => {
        drag.current = null
      }}
    >
      <ArrowLeft size={14} aria-hidden="true" />
      <ArrowRight size={14} aria-hidden="true" />
    </button>
  )
}

/**
 * The mobile formatting bar (requisitos 5.6): a fixed strip above the keyboard
 * with an Inserir slot, the contextual group of the cursor and always-visible
 * Undo and hide-keyboard. The floating selection toolbar stays hidden here.
 */
export function FormattingBar({ view, onHideKeyboard, onInsert }) {
  const [tick, setTick] = useState(0)
  const [more, setMore] = useState(false)
  const [styles, setStyles] = useState(false)
  const [colors, setColors] = useState(false)
  const [scope, setScope] = useState('text')
  const context = view ? formattingContext(view.state) : null
  useEffect(() => {
    setStyles(false)
    setMore(false)
  }, [context])
  useEffect(() => {
    if (!view) return
    const sync = () => setTick((n) => n + 1)
    document.addEventListener('selectionchange', sync)
    return () => document.removeEventListener('selectionchange', sync)
  }, [view, view?.state])

  if (!view) return null
  const selection = view.state.selection.main
  const active = activeFormats(view.state.doc.toString(), selection.from, selection.to)
  const composing = view.composing || view.compositionStarted

  function dispatch(edit, userEvent) {
    if (!edit) return
    view.dispatch({
      changes: { from: edit.from, to: edit.to, insert: edit.insert },
      selection: EditorSelection.single(edit.selectionFrom, edit.selectionTo),
      userEvent,
      scrollIntoView: true,
    })
    view.focus()
  }

  function applyStyle(action) {
    if (composing) return
    const selection = view.state.selection.main
    // shortcutEdit owns the `*` run rule, empty pairs and link insertion for both editors.
    const edit = shortcutEdit(view.state.doc.toString(), selection.from, selection.to, action)
    dispatch(edit, 'formatacao')
  }

  function applyBlock(action) {
    if (composing) return
    const selection = view.state.selection.main
    const edit = blockEdit(view.state.doc.toString(), selection.from, selection.to, action)
    dispatch(edit, 'bloco')
  }

  function applyTask() {
    if (composing) return
    const edit = taskLineEdit(view.state.doc, selection.head)
    if (edit) dispatch(edit, 'tarefa')
    else applyBlock('task')
  }

  function runList(action) {
    if (composing) return
    if (action === 'task') return applyTask()
    if (action === 'outdent') return void indentList(view, true)
    if (action === 'indent') return void indentList(view)
    if (action === 'up') return void moveList(view, -1)
    if (action === 'down') return void moveList(view, 1)
  }

  function runUndo() {
    if (composing) return
    undo(view)
  }

  const cell = tableContextAt(view)
  const line = view.state.doc.lineAt(selection.head).number
  const blocks = documentBlocks(view.state.doc.toString()).filter(
    (block) => block.first <= line && block.last >= line,
  )
  const wholeBlock = scope === 'block' || selection.empty || context === 'code'
  const colorValue =
    cell && selection.empty
      ? { background: tableFlags(view.state.doc, cell.table).colors[`${cell.row}:${cell.column}`] }
      : wholeBlock
        ? (blocks[0] && blockColorMetadata(view.state.doc.line(blocks[0].first).text)) || {}
        : selectedColors(view.state.doc.toString(), selection.from, selection.to)
  const applyColor = (property, color) => {
    if (composing) return
    if (cell && selection.empty)
      setTableCellColor(
        view,
        cell.table.first,
        cell.row,
        cell.column,
        property === 'reset' ? 'none' : color,
      )
    else if (wholeBlock)
      for (const block of [...blocks].reverse()) colorBlock(view, block, property, color)
    else colorDocument(view, property, color)
    setTick((value) => value + 1)
  }
  const group = []
  if (styles) {
    // Aa toggles back to the base group; pressed while the style buttons are showing.
    group.push(
      <Button key="styles" label="mobile.styles" pressed onClick={() => setStyles(false)}>
        <CaseSensitive size={20} aria-hidden="true" />
      </Button>,
    )
    for (const [action, label, icon] of styleButtons)
      group.push(
        <Button
          key={action}
          label={label}
          pressed={!selection.empty && active.includes(action)}
          onClick={() => applyStyle(action)}
        >
          {icon}
        </Button>,
      )
  } else if (context === 'selection') {
    group.push(
      <Button key="styles" label="mobile.styles" onClick={() => setStyles(true)}>
        <CaseSensitive size={20} aria-hidden="true" />
      </Button>,
      <Button key="copy" label="editor.copy" onClick={() => clipboardAction(view, 'copy')}>
        <Copy size={20} aria-hidden="true" />
      </Button>,
      <Button key="cut" label="editor.cut" onClick={() => clipboardAction(view, 'cut')}>
        <Scissors size={20} aria-hidden="true" />
      </Button>,
      <Button key="paste" label="editor.paste" onClick={() => clipboardAction(view, 'paste')}>
        <ClipboardPaste size={20} aria-hidden="true" />
      </Button>,
    )
  } else if (context === 'heading') {
    for (const [action, label, text] of [
      ['h1', 'block.h1', 'H₁'],
      ['h2', 'block.h2', 'H₂'],
      ['h3', 'block.h3', 'H₃'],
      ['h4', 'block.h4', 'H₄'],
      ['p', 'block.p', '¶'],
    ])
      group.push(
        <Button key={action} label={label} onClick={() => applyBlock(action)}>
          {text}
        </Button>,
      )
  } else if (context === 'list') {
    group.push(
      <Button key="outdent" label="mobile.outdent" onClick={() => runList('outdent')}>
        <IndentDecrease size={20} aria-hidden="true" />
      </Button>,
      <Button key="indent" label="mobile.indent" onClick={() => runList('indent')}>
        <IndentIncrease size={20} aria-hidden="true" />
      </Button>,
      <Button key="up" label="mobile.moveUp" onClick={() => runList('up')}>
        <ArrowUp size={20} aria-hidden="true" />
      </Button>,
      <Button key="down" label="mobile.moveDown" onClick={() => runList('down')}>
        <ArrowDown size={20} aria-hidden="true" />
      </Button>,
      <Button key="task" label="mobile.taskToggle" onClick={() => runList('task')}>
        <ListChecks size={20} aria-hidden="true" />
      </Button>,
    )
    if (/^\s*(?:[-*+]|\d+[.)])\s+\[.\]/.test(view.state.doc.lineAt(selection.head).text))
      group.push(
        <Button
          key="dates"
          label="task.dates"
          onClick={() => !composing && openLineTaskMenu(view, view.state.selection.main.head)}
        >
          <CalendarDays size={20} aria-hidden="true" />
        </Button>,
      )
  } else if (context === 'text') {
    group.push(
      <Button key="styles" label="mobile.styles" onClick={() => setStyles(true)}>
        <CaseSensitive size={20} aria-hidden="true" />
      </Button>,
      <Button key="list" label="format.list" onClick={() => applyBlock('list')}>
        <List size={20} aria-hidden="true" />
      </Button>,
      <Button key="task" label="block.task" onClick={() => runList('task')}>
        <ListChecks size={20} aria-hidden="true" />
      </Button>,
      <Button key="link" label="format.link" onClick={() => applyStyle('link')}>
        <LinkIcon size={20} aria-hidden="true" />
      </Button>,
    )
  }
  if (context === 'table') {
    const run = (action) => {
      if (composing) return
      const c = tableContextAt(view)
      if (!c) return
      if (action === 'previous' || action === 'next')
        moveTable(view, action === 'previous' ? 'shift-tab' : 'tab')
      if (action === 'row') insertTableRowAt(view, c.table.first, c.row, c.column)
      if (action === 'column') insertTableColumnAt(view, c.table.first, c.row, c.column)
      if (action === 'removeRow') removeTableRowAt(view, c.table.first, c.row)
      if (action === 'removeColumn') removeTableColumnAt(view, c.table.first, c.column)
      if (['left', 'center', 'right'].includes(action)) alignTableColumn(view, action)
      view.focus()
    }
    for (const [action, label] of more
      ? [
          ['removeRow', 'mobile.removeRow'],
          ['removeColumn', 'mobile.removeColumn'],
          ['left', 'mobile.alignLeft'],
          ['center', 'mobile.alignCenter'],
          ['right', 'mobile.alignRight'],
        ]
      : [
          ['previous', 'mobile.previousCell'],
          ['next', 'mobile.nextCell'],
          ['row', 'mobile.addRow'],
          ['column', 'mobile.addColumn'],
        ])
      group.push(
        <Button key={action} label={label} onClick={() => run(action)}>
          {action === 'previous' ? (
            <ArrowLeft size={20} />
          ) : action === 'next' ? (
            <ArrowRight size={20} />
          ) : (
            t(label)
          )}
        </Button>,
      )
    group.push(
      <Button key="more" label="mobile.tableMore" pressed={more} onClick={() => setMore(!more)}>
        <MoreHorizontal size={20} />
      </Button>,
    )
  }
  if (context === 'columns') {
    const text = view.state.doc.toString()
    const { from, to } = view.state.selection.main
    const found = columnBlockAt(text, from)
    const applyCol = (edit) => {
      if (!edit || composing) return
      view.dispatch({
        changes: { from: edit.from, to: edit.to, insert: edit.insert },
        selection: { anchor: edit.selectionFrom, head: edit.selectionTo },
        userEvent: 'input',
        scrollIntoView: true,
      })
      view.focus()
    }
    group.push(
      <Button
        key="col-add"
        label="mobile.columnAdd"
        onClick={() => applyCol(addColumnEdit(text, from))}
      >
        {t('mobile.columnAdd')}
      </Button>,
      <Button
        key="col-remove"
        label="mobile.columnRemove"
        onClick={() => applyCol(removeColumnEdit(text, from))}
      >
        {t('mobile.columnRemove')}
      </Button>,
    )
    if (found) {
      found.block.columns.forEach((_, idx) => {
        if (idx === found.colIndex) return
        group.push(
          <Button
            key={`col-move-${idx}`}
            label={t('mobile.moveToColumn', { index: idx + 1 })}
            onClick={() => applyCol(moveSelectionToColumnEdit(text, from, to, idx))}
          >
            {t('mobile.moveToColumn', { index: idx + 1 })}
          </Button>,
        )
      })
    }
  }
  if (context === 'code') {
    const node = codeAt(view.state)
    group.push(
      <Button
        key="tab"
        label="mobile.codeTab"
        onClick={() => {
          if (!composing) {
            view.dispatch(view.state.replaceSelection('  '))
            view.focus()
          }
        }}
      >
        Tab
      </Button>,
      <Button
        key="language"
        label="mobile.language"
        onClick={() => {
          if (composing || !node) return
          const line = view.state.doc.line(node.position.start.line)
          const prefix = line.text.match(/^\s*(?:`{3,}|~{3,})/)?.[0]
          if (prefix) {
            view.dispatch({
              selection: { anchor: line.from + prefix.length, head: line.to },
              scrollIntoView: true,
            })
            view.focus()
          }
        }}
      >
        <Code size={20} />
      </Button>,
      <Button
        key="copyCode"
        label="mobile.copyBlock"
        onClick={() => {
          if (composing || !node) return
          view.state.facet(codeCopyHandler)[0]?.(node.value)
        }}
      >
        <Copy size={20} />
      </Button>,
      <Button
        key="wrap"
        label="code.wrap"
        onClick={() => {
          if (!composing && node)
            view.dispatch({
              effects: toggleWrap.of(view.state.doc.line(node.position.start.line).from),
            })
        }}
      >
        <WrapText size={20} />
      </Button>,
    )
  }

  return (
    <div
      className="mobile-format-bar"
      role="toolbar"
      aria-label={t('mobile.formatBar')}
      data-tick={tick}
    >
      <Button
        label="mobile.insert"
        onClick={() => {
          if (!composing) onInsert()
        }}
      >
        <Plus size={20} aria-hidden="true" />
      </Button>
      <TrackpadButton view={view} composing={composing} />
      <Button label="colors.title" pressed={colors} onClick={() => setColors(!colors)}>
        <Palette size={20} aria-hidden="true" />
      </Button>
      {colors && (
        <div className="mobile-color-panel" onPointerDown={(event) => event.preventDefault()}>
          {!selection.empty && !cell && (
            <div className="color-scope">
              {['text', 'block'].map((value) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={scope === value}
                  onClick={() => setScope(value)}
                >
                  {t(`colors.scope.${value}`)}
                </button>
              ))}
            </div>
          )}
          <ColorPalette
            text={!(cell && selection.empty)}
            value={colorValue}
            onChange={applyColor}
            onReset={() => applyColor('reset')}
          />
        </div>
      )}
      <div className="mobile-format-group">{group}</div>
      <span className="mobile-format-spacer" aria-hidden="true" />
      <Button label="mobile.undo" onClick={runUndo}>
        <Undo2 size={20} aria-hidden="true" />
      </Button>
      <Button label="mobile.hideKeyboard" onClick={onHideKeyboard}>
        <KeyboardOff size={20} aria-hidden="true" />
      </Button>
    </div>
  )
}
