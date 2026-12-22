import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSharedDrafts, sharedDraftKey } from './sync/shared-drafts.js'
import { SyncError } from './sync/client.js'

function memoryStorage() {
  const values = new Map()
  return {
    get length() {
      return values.size
    },
    key: (i) => [...values.keys()][i],
    getItem: (name) => values.get(name) ?? null,
    setItem: (name, value) => values.set(name, value),
    removeItem: (name) => values.delete(name),
  }
}
const key = sharedDraftKey('https://s', 'ana@example.com', 'espaco', 'nota')

test('o rascunho compartilhado sobrevive ao fechamento do app e some ao ser enviado', async () => {
  const storage = memoryStorage()
  createSharedDrafts(storage).set(key, { source: 'texto', revision: 3 })

  const reopened = createSharedDrafts(storage)
  assert.deepEqual(reopened.waiting(), [{ key, spaceId: 'espaco', id: 'nota' }])
  await reopened.send(key, async ({ source, revision }) => {
    assert.deepEqual([source, revision], ['texto', 3])
    return 4
  })
  assert.equal(createSharedDrafts(storage).get(key), undefined)
})

test('envios simultâneos viram um só, e o texto digitado durante o envio continua pendente', async () => {
  const drafts = createSharedDrafts(memoryStorage())
  drafts.set(key, { source: 'um', revision: 1 })
  let finish
  let calls = 0
  const send = () => {
    calls++
    return new Promise((resolve) => (finish = resolve))
  }
  const first = drafts.send(key, send)
  const second = drafts.send(key, send)
  drafts.set(key, { source: 'dois', revision: 1 })
  finish(2)
  assert.deepEqual(await first, { revision: 2, source: 'um' })
  assert.deepEqual(await second, { revision: 2, source: 'um' })
  assert.equal(calls, 1)
  assert.deepEqual(drafts.get(key), { source: 'dois', revision: 2 })
})

test('conflito guarda o texto e interrompe o reenvio; falta de conexão permite tentar de novo', async () => {
  const storage = memoryStorage()
  const drafts = createSharedDrafts(storage)
  drafts.set(key, { source: 'texto', revision: 1 })
  const fail = (code) => () => Promise.reject(new SyncError(code))
  await assert.rejects(drafts.send(key, fail('offline')))
  assert.equal(drafts.waiting().length, 1)
  await assert.rejects(drafts.send(key, fail('conflict')))
  assert.equal(drafts.waiting().length, 0)
  assert.equal(createSharedDrafts(storage).get(key).source, 'texto')
  assert.equal(await drafts.send(key, () => assert.fail('não deve reenviar')), null)
})

test('trocar ou sair da conta apaga os rascunhos das outras contas', () => {
  const storage = memoryStorage()
  const drafts = createSharedDrafts(storage)
  const other = sharedDraftKey('https://s', 'bruno@example.com', 'espaco', 'nota')
  drafts.set(key, { source: 'ana', revision: 1 })
  drafts.set(other, { source: 'bruno', revision: 1 })
  drafts.keepAccount('https://s', 'ana@example.com')
  assert.equal(drafts.get(other), undefined)
  assert.equal(drafts.get(key).source, 'ana')
  drafts.keepAccount()
  assert.equal(storage.length, 0)
})

test('sem armazenamento, com espaço esgotado ou conteúdo inválido, o rascunho fica em memória', () => {
  const full = memoryStorage()
  full.setItem('sloth:shared-draft:' + key, '{quebrado')
  full.setItem = () => {
    throw new Error('QuotaExceededError')
  }
  for (const storage of [undefined, full]) {
    const drafts = createSharedDrafts(storage)
    assert.equal(drafts.get(key), undefined)
    drafts.set(key, { source: 'texto', revision: 1 })
    assert.equal(drafts.get(key).source, 'texto')
  }
})
