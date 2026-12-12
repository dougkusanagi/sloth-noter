import { markdownTree } from './markdown-model.js'
import { displayName } from './note-title.js'

export function captureSpace(data, name, splitId, sidebarVisible, mode) {
  const { openIds, activeId, pinnedIds = [], preferences } = data
  return {
    name: name.trim(),
    openIds,
    activeId,
    pinnedIds,
    splitId,
    sidebarVisible,
    mode,
    tabsVisible: preferences.tabsVisible,
  }
}

export function validSpace(space) {
  return Boolean(
    space &&
    typeof space.name === 'string' &&
    space.name.trim() &&
    typeof space.tabsVisible === 'boolean' &&
    typeof space.sidebarVisible === 'boolean' &&
    Array.isArray(space.openIds) &&
    space.openIds.every((id) => typeof id === 'string') &&
    new Set(space.openIds).size === space.openIds.length &&
    Array.isArray(space.pinnedIds) &&
    new Set(space.pinnedIds).size === space.pinnedIds.length,
  )
}

export function restoreSpace(data, space) {
  if (!validSpace(space)) return null
  const ids = new Set(data.notes.map((note) => note.id))
  const openIds = space.openIds.filter((id) => ids.has(id))
  if (!openIds.length) return null
  const activeId = openIds.includes(space.activeId) ? space.activeId : openIds[0]
  return {
    document: {
      ...data,
      openIds,
      activeId,
      pinnedIds: space.pinnedIds.filter((id) => openIds.includes(id)),
      preferences: {
        ...data.preferences,
        tabsVisible: space.tabsVisible,
        sidebarVisible: space.sidebarVisible,
      },
    },
    splitId: ids.has(space.splitId) && space.splitId !== activeId ? space.splitId : null,
  }
}

const textOf = (node) => node.value ?? node.children?.map(textOf).join('') ?? ''
const sectionsCache = new WeakMap()
// Only the text owned by a heading, up to the next heading of any depth.
// This keeps a parent and child from being duplicated in a reading list.
export function sectionsOf(note) {
  const cached = sectionsCache.get(note)
  if (cached?.body === note.body) return cached.sections
  const headings = markdownTree(note.body).children.filter((node) => node.type === 'heading')
  const sections = headings.map((node, index) => {
    const title = textOf(node).trim()
    const end = headings[index + 1]?.position.start.offset ?? note.body.length
    return {
      title,
      offset: node.position.start.offset,
      depth: node.depth,
      content: note.body.slice(node.position.end.offset, end).trim(),
      noteId: note.id,
      name: displayName(note.name),
    }
  })
  sectionsCache.set(note, { body: note.body, sections })
  return sections
}

export function blockLink(section) {
  if (!section.title || /[\n#[\]|]/u.test(section.name) || /[\n[\]|]/u.test(section.title))
    return null
  return '![[' + section.name + '#' + section.title + ']]'
}
export function resolveBlock(notes, line) {
  const match = /^!\[\[([^#[\]|]+)#([^[\]|]+)\]\]$/.exec(line)
  if (!match) return undefined
  const targets = notes.filter((note) => !note.external && displayName(note.name) === match[1])
  if (targets.length !== 1) return null
  const matches = sectionsOf(targets[0]).filter((section) => section.title === match[2])
  return matches.length === 1 ? matches[0] : null
}

export const fold = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const groups = [
  'dinheiro financas financeiro custo custos preco gastos despesas pagamento orcamento pagar budget money price expenses',
  'viagem passeio ferias turismo voo hotel passagem trem roteiro viajar trip travel flight vacation',
  'reuniao agenda encontro chamada conversa entrevista meeting call appointment',
  'saude medico consulta exame hospital remedio farmacia health doctor medicine',
  'estudo estudos aprender curso aula faculdade prova pesquisa estudar study school learning',
  'comida refeicao almoco jantar receita ingredientes cozinha mercado supermercado compras food meal dinner recipe',
  'trabalho projeto equipe cliente entrega prazo emprego job work project deadline team',
  'treino esporte academia corrida exercicio exercicios caminhada bike sport gym workout fitness',
  'ideia ideias inspiracao rascunho brainstorm criatividade inspiration draft idea',
  'livros livro artigo leitura ler biblioteca leituras referencias book reading read',
  'pendencia pendencias tarefa tarefas fazer lembrete lembrar task todo reminder',
  'casa lar moradia aluguel apartamento reforma house home rent',
]
const concepts = new Map(groups.flatMap((group, i) => group.split(' ').map((word) => [word, i])))
const tokens = (value) => fold(value).match(/[\p{L}\p{N}]+/gu) ?? []
const concept = (word) => concepts.get(word) ?? concepts.get(word.replace(/s$/, ''))
const index = new WeakMap()
function indexNote(note) {
  let row = index.get(note)
  if (row?.body === note.body) return row
  const words = new Set(tokens(note.body))
  const topics = new Map()
  for (const word of words) {
    const key = concept(word)
    if (key !== undefined && !topics.has(key)) topics.set(key, word)
  }
  row = { body: note.body, words, topics }
  index.set(note, row)
  return row
}
export function ideas(notes, query) {
  const words = [...new Set(tokens(query))].filter((w) => w.length > 2)
  if (!words.length) return []
  return notes
    .flatMap((note) => {
      const row = indexNote(note)
      let score = 0
      const matches = new Set()
      for (const word of words) {
        const literal = row.words.has(word)
        const match = literal ? word : row.topics.get(concept(word))
        if (match) {
          matches.add(match)
          score += literal ? 4 : 1
        }
      }
      if (!score) return []
      const line =
        note.body.split('\n').find((line) => tokens(line).some((word) => matches.has(word))) ?? ''
      return [{ note, score, line, offset: note.body.indexOf(line), matches: [...matches] }]
    })
    .sort((a, b) => b.score - a.score)
}

const filler = new Set(
  'como para pela pelo onde quando tambem sobre esta esse essa este entre ainda muito mais todo toda todos todas antes depois deve com uma the and about with from that this have some will there they their these then'.split(
    ' ',
  ),
)

// Compare words, not correctness. The answer stays in the card's React state.
export function recallWords(text, answer) {
  const remembered = new Set(tokens(answer))
  const seen = new Set()
  const terms = []
  for (const [label] of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    const word = fold(label)
    if (seen.has(word) || filler.has(word) || (word.length < 4 && !/^\d+$/.test(word))) continue
    seen.add(word)
    terms.push({ label, found: remembered.has(word) })
    if (terms.length === 18) break
  }
  return terms
}

export function changedLines(before, after) {
  const a = before.split('\n'),
    b = after.split('\n')
  let first = 0,
    endA = a.length,
    endB = b.length
  while (first < endA && first < endB && a[first] === b[first]) first++
  while (endA > first && endB > first && a[endA - 1] === b[endB - 1]) {
    endA--
    endB--
  }
  return {
    start: first + 1,
    before: a.slice(first, endA).join('\n'),
    after: b.slice(first, endB).join('\n'),
  }
}
