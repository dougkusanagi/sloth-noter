// Splits the test bundle into pieces (functions, module variables, messages and CSS rules), each
// with a key made of its place and content. A test needs to run again when a piece it used is gone.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { parseAst } from 'vite'

// Vite's own copy: the same parser that wrote the CSS.
const postcss = createRequire(import.meta.resolve('vite'))('postcss')

export const hash = (text) => createHash('sha1').update(text).digest('base64url').slice(0, 12)
const isFunction = (node) =>
  node.type === 'FunctionDeclaration' ||
  node.type === 'FunctionExpression' ||
  node.type === 'ArrowFunctionExpression'

function children(node) {
  const list = []
  for (const key in node) {
    const value = node[key]
    if (Array.isArray(value)) {
      for (const item of value) if (item?.type) list.push([key, item])
    } else if (value?.type) list.push([key, value])
  }
  return list
}

function nameOf(node) {
  const id = node.id ?? node.key ?? node.left
  return id?.name ?? id?.value ?? id?.property?.name
}

function boundNames(pattern, into = []) {
  if (!pattern) return into
  if (pattern.type === 'Identifier') into.push(pattern.name)
  else if (pattern.type === 'Property') boundNames(pattern.value, into)
  else for (const [key, child] of children(pattern)) if (key !== 'right') boundNames(child, into)
  return into
}

/** A big table of texts, such as the messages of the interface: `path → text`. */
function textTable(init) {
  if (init?.type !== 'ObjectExpression') return null
  const leaves = []
  const visit = (node, path) =>
    node.properties.every((property) => {
      const key = property.key?.name ?? property.key?.value
      if (key === undefined || property.computed) return false
      const { value } = property
      if (value.type === 'ObjectExpression') return visit(value, [...path, key])
      if (
        value.type !== 'Literal' &&
        !(value.type === 'TemplateLiteral' && !value.expressions.length)
      )
        return false
      leaves.push({ path: [...path, key].join('/'), key: String(key), value })
      return true
    })
  return visit(init, []) && leaves.length > 200 ? leaves : null
}

function scriptPieces(chunk, code) {
  const pieces = []
  const functions = []
  const variables = new Map()
  const imports = new Map()
  const exports = new Map()
  const ast = parseAst(code)

  // Text of `root` without its inner functions, which are pieces of their own.
  const read = (root, path) => {
    const piece = { refs: new Set(), strings: new Set() }
    const holes = []
    const walk = (node, key, parent, place) => {
      if (node !== root && isFunction(node)) {
        holes.push([node.start, node.end])
        addFunction(node, place)
        return
      }
      if (node.type === 'Identifier') {
        const property =
          (parent?.type === 'MemberExpression' && key === 'property' && !parent.computed) ||
          (parent?.type === 'Property' && key === 'key' && !parent.computed && !parent.shorthand)
        if (!property) piece.refs.add(node.name)
      } else if (node.type === 'Literal' && typeof node.value === 'string') {
        piece.strings.add(node.value)
      } else if (node.type === 'TemplateElement') piece.strings.add(node.value.cooked)
      const name = nameOf(node)
      const inner = name === undefined ? place : `${place}>${name}`
      for (const [childKey, child] of children(node)) walk(child, childKey, node, inner)
    }
    walk(root, null, null, path)
    let text = ''
    let at = root.start
    for (const [start, end] of holes.sort((a, b) => a[0] - b[0])) {
      text += code.slice(at, start) + 'ƒ'
      at = end
    }
    piece.text = text + code.slice(at, root.end)
    return piece
  }
  const add = (kind, path, piece) => {
    const full = { ...piece, chunk, key: `${kind}:${path}:${hash(piece.text)}` }
    pieces.push(full)
    return full
  }
  const addFunction = (node, path) => {
    const piece = add('fn', path, read(node, `${path}>${node.id?.name ?? ''}`))
    functions.push({ start: node.start, end: node.end, piece })
  }

  const loading = []
  const declare = (node) => {
    if (node.type === 'FunctionDeclaration') return addFunction(node, `${chunk}>${node.id.name}`)
    if (node.type === 'ClassDeclaration') {
      variables.set(node.id.name, [
        add('var', `${chunk}>${node.id.name}`, read(node, `${chunk}>${node.id.name}`)),
      ])
      return
    }
    for (const item of node.declarations) {
      const names = boundNames(item.id)
      const path = `${chunk}>${names.join()}`
      const table = textTable(item.init)
      const found = table
        ? table.map((leaf) => ({
            ...add('text', `${path}/${leaf.path}`, read(leaf.value, path)),
            message: leaf.key.replace(/\.(one|other)$/, ''),
          }))
        : [add('var', path, read(item, path))]
      if (table) pieces.splice(-found.length, found.length, ...found)
      for (const name of names) variables.set(name, found)
    }
  }
  for (const node of ast.body) {
    if (node.type === 'ImportDeclaration') {
      const from = node.source.value.split('/').pop()
      for (const item of node.specifiers)
        imports.set(item.local.name, [from, item.imported?.name ?? item.imported?.value ?? '*'])
    } else if (node.type === 'ExportNamedDeclaration' && !node.declaration) {
      for (const item of node.specifiers)
        exports.set(item.exported.name ?? item.exported.value, item.local.name)
    } else if (node.declaration ?? node.type.endsWith('Declaration')) {
      declare(node.declaration ?? node)
    } else loading.push(add('load', chunk, read(node, chunk)))
  }
  // Variables nobody mentions exist for what creating them does: they count as loading code.
  const mentioned = new Set(pieces.flatMap((piece) => [...piece.refs]))
  const exported = new Set(exports.values())
  for (const [name, list] of variables)
    if (!mentioned.has(name) && !exported.has(name)) loading.push(...list)
  return { chunk, code, pieces, functions, variables, imports, exports, loading }
}

const CLASS = /[.#]((?:[\w-]|\\.)+)/g
const namesIn = (text) => [...text.matchAll(CLASS)].map((m) => m[1].replaceAll('\\', ''))

/** Splits at the commas outside parentheses. */
function alternatives(text) {
  const list = ['']
  let depth = 0
  for (const char of text) {
    if (char === '(') depth++
    else if (char === ')') depth--
    if (char === ',' && !depth) list.push('')
    else list[list.length - 1] += char
  }
  return list
}

/**
 * What a page must have for a selector to match: one class of each group. `.a:is(.b, .c)` gives
 * `[['a'], ['b', 'c']]`. What `:not()` says, or an option without classes, demands nothing.
 */
export function classGroups(selector) {
  const groups = []
  let plain = ''
  for (let at = 0; at < selector.length; at++) {
    if (selector[at] !== '(') {
      plain += selector[at]
      continue
    }
    const start = at + 1
    for (let depth = 1; depth;) {
      at++
      if (at >= selector.length) break
      if (selector[at] === '(') depth++
      else if (selector[at] === ')') depth--
    }
    if (!/:(is|where|has)$/.test(plain)) continue
    const options = alternatives(selector.slice(start, at)).map((option) =>
      classGroups(option).flat(),
    )
    if (options.every((names) => names.length)) groups.push([...new Set(options.flat())])
  }
  return [...namesIn(plain).map((name) => [name]), ...groups]
}

function stylePieces(sheet, code) {
  const rules = []
  const everyone = []
  const keyframes = new Map()
  const place = (node) => {
    let path = ''
    for (let up = node.parent; up && up.type !== 'root'; up = up.parent)
      path = `${up.type === 'rule' ? up.selector : `@${up.name} ${up.params}`}|${path}`
    return path
  }
  const flat = (node) => node.toString().replace(/\s+/g, ' ')
  postcss.parse(code).walk((node) => {
    if (node.type === 'atrule' && /keyframes$/.test(node.name)) {
      keyframes.set(node.params, `css:${sheet}|@keyframes ${node.params}:${hash(flat(node))}`)
    } else if (node.type === 'atrule' && node.nodes?.every((child) => child.type === 'decl')) {
      everyone.push(`css:${sheet}|${place(node)}@${node.name}:${hash(flat(node))}`)
    } else if (node.type === 'rule' && !/keyframes$/.test(node.parent.name ?? '')) {
      const own = node.nodes.filter((child) => child.type === 'decl').map(flat)
      const id = `${sheet}|${place(node)}${node.selector}`
      rules.push({
        id,
        key: `css:${id}:${hash(own.join(';'))}`,
        start: node.source.start.offset,
        end: node.source.end.offset,
        selectors: node.selectors.map(classGroups),
        text: own.join(';'),
      })
    }
  })
  for (const rule of rules)
    rule.keyframes = [...keyframes].flatMap(([name, key]) =>
      rule.text.includes(name) && new RegExp(`(^|[\\s,:])${name}($|[\\s,;])`).test(rule.text)
        ? key
        : [],
    )
  return { rules, everyone }
}

export function readBundle(folder) {
  const scripts = new Map()
  const styles = new Map()
  const files = new Map()
  const visit = (path) => {
    for (const item of readdirSync(join(folder, path), { withFileTypes: true })) {
      const file = `${path}/${item.name}`
      if (item.isDirectory()) visit(file)
      else if (/\.js$/.test(file) && !/^\/[^/]+$/.test(file))
        scripts.set(file, scriptPieces(item.name, readFileSync(join(folder, file), 'utf8')))
      else if (/\.css$/.test(file))
        styles.set(file, stylePieces(item.name, readFileSync(join(folder, file), 'utf8')))
      else files.set(file, `file:${file}:${hash(readFileSync(join(folder, file)))}`)
    }
  }
  visit('')
  const byChunk = new Map([...scripts.values()].map((script) => [script.chunk, script]))

  // The variables a piece mentions, and the ones those mention, across files.
  const variable = (script, name, seen = new Set()) => {
    if (script.variables.has(name)) return script.variables.get(name)
    const [from, imported] = script.imports.get(name) ?? []
    const target = byChunk.get(from)
    if (!target || seen.has(`${from}/${imported}`)) return []
    seen.add(`${from}/${imported}`)
    if (imported === '*')
      return [...target.exports.values()].flatMap((local) => variable(target, local, seen))
    return variable(target, target.exports.get(imported) ?? imported, seen)
  }
  const direct = new Map()
  const linked = (piece) => {
    if (!direct.has(piece)) {
      const script = byChunk.get(piece.chunk)
      direct.set(piece, [...new Set([...piece.refs].flatMap((name) => variable(script, name)))])
    }
    return direct.get(piece)
  }
  const expand = (start) => {
    const found = new Set(start)
    const pending = [...found]
    while (pending.length)
      for (const next of linked(pending.pop()))
        if (!found.has(next)) {
          found.add(next)
          pending.push(next)
        }
    return found
  }

  const all = [...scripts.values()].flatMap((script) => script.pieces)
  const messages = new Set(all.flatMap((piece) => piece.message ?? []))
  // Messages each piece names, whole (`task.done`) or by the start (`task.${status}`).
  const named = new Map()
  const names = (piece) => {
    if (!named.has(piece)) {
      const found = []
      if (!piece.message)
        for (const text of piece.strings) {
          if (messages.has(text)) found.push(text)
          else if (/^[\w-]+\.([\w-]+\.)*$/.test(text))
            for (const message of messages) if (message.startsWith(text)) found.push(message)
        }
      named.set(piece, found)
    }
    return named.get(piece)
  }
  const namedSomewhere = new Set(all.flatMap(names))
  const words = new Map()
  const wordsOf = (piece) => {
    if (!words.has(piece))
      words.set(
        piece,
        piece.message ? [] : [...piece.strings].flatMap((text) => text.match(/[\w-]+/g) ?? []),
      )
    return words.get(piece)
  }

  // Pieces that write each word, to know which ones can give an element a class. A class can also be
  // put together from parts: `cm-${name}`, `${name}-panel`.
  const byWord = new Map()
  for (const piece of all)
    for (const word of wordsOf(piece))
      (byWord.get(word) ?? byWord.set(word, new Set()).get(word)).add(piece)
  const starts = [...byWord.keys()].filter((word) => /^\w.*-$/.test(word))
  const ends = [...byWord.keys()].filter((word) => /^-\w/.test(word))
  const writers = new Map()
  const writersOf = (name) => {
    if (!writers.has(name)) {
      const found = new Set(byWord.get(name))
      const add = (word) => byWord.get(word).forEach((piece) => found.add(piece))
      starts.filter((word) => name.startsWith(word)).forEach(add)
      ends.filter((word) => name.endsWith(word)).forEach(add)
      writers.set(name, found)
    }
    return writers.get(name)
  }
  /** Pieces that can satisfy each group of a selector. A class nobody writes tells nothing. */
  const needs = (groups) =>
    groups
      .map((names) => names.map(writersOf))
      .filter((list) => list.every((pieces) => pieces.size))
      .map((list) => new Set(list.flatMap((pieces) => [...pieces])))

  return { scripts, styles, files, expand, names, namedSomewhere, needs, all }
}

/** Keys of everything one record of the browser used in this bundle. */
export function usedPieces(bundle, record) {
  const keys = new Set()
  const pieces = []
  for (const [path, ranges] of Object.entries(record.scripts)) {
    const script = bundle.scripts.get(path)
    if (!script) continue
    // A test answered this address itself, with other code: the ranges mean nothing here.
    const length = Math.max(...ranges.map(([, end]) => end))
    if (length !== script.code.length) {
      keys.add(`whole:${path}:${hash(script.code)}`)
      continue
    }
    script.byEnd ??= Map.groupBy(script.functions, ({ end }) => end)
    pieces.push(...script.loading)
    for (const [start, end] of ranges) {
      const [match] = (script.byEnd.get(end) ?? []).toSorted(
        (a, b) => Math.abs(a.start - start) - Math.abs(b.start - start),
      )
      if (match) pieces.push(match.piece)
    }
  }
  const found = bundle.expand(pieces)
  const messages = new Set([...found].flatMap(bundle.names))
  for (const piece of found)
    if (!piece.message || messages.has(piece.message) || !bundle.namedSomewhere.has(piece.message))
      keys.add(piece.key)
  // Asking the browser which rules matched makes the tests 40% slower. A rule counts as used when
  // the code that ran writes the classes it needs: more rules than the real ones, never fewer.
  for (const path of record.files) {
    const sheet = bundle.styles.get(path)
    if (!sheet) continue
    for (const key of sheet.everyone) keys.add(key)
    for (const rule of sheet.rules) {
      rule.needs ??= rule.selectors.map(bundle.needs)
      if (rule.needs.some((groups) => groups.every((pieces) => !pieces.isDisjointFrom(found))))
        for (const key of [rule.key, ...rule.keyframes]) keys.add(key)
    }
  }
  for (const path of record.files) {
    const key = bundle.files.get(path === '/' ? '/index.html' : path)
    if (key) keys.add(key)
  }
  return keys
}
