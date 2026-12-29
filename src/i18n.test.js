import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { LANGUAGES, messageKeys, setLanguage, t } from './i18n.js'

test('every language defines exactly the same messages', () => {
  const [first, ...others] = Object.keys(LANGUAGES)
  for (const lang of others) assert.deepEqual(messageKeys(lang).sort(), messageKeys(first).sort())
})

test('every message the interface names exists', () => {
  // Plurals are named without `.one` and `.other`.
  const keys = new Set(
    messageKeys('pt-BR').flatMap((key) => [key, key.replace(/\.(one|other)$/, '')]),
  )
  const groups = new Set([...keys].map((key) => key.split('.')[0]))
  const missing = []
  for (const file of readdirSync(import.meta.dirname, { recursive: true })) {
    if (!/\.jsx?$/.test(file) || /\.test\.js$|i18n\.js$/.test(file)) continue
    const code = readFileSync(join(import.meta.dirname, file), 'utf8')
    for (const [, key] of code.matchAll(/'([a-z]\w*(?:\.\w+)+)'/g))
      if (groups.has(key.split('.')[0]) && !keys.has(key) && !/\.(md|js|css|json|png)$/.test(key))
        missing.push(`${file}: ${key}`)
  }
  assert.deepEqual(missing, [])
})

test('placeholders match across languages', () => {
  const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort()
  for (const key of messageKeys('en'))
    assert.deepEqual(placeholders(t(key, {}, 'pt-BR')), placeholders(t(key, {}, 'en')), key)
})

test('placeholders and plural forms are resolved', () => {
  assert.equal(t('menu.trash', { count: 3 }, 'pt-BR'), 'Lixeira (3)')
  assert.equal(t('find.matches', { count: 1 }, 'en'), '1 match')
  assert.equal(t('find.matches', { count: 2 }, 'en'), '2 matches')
  assert.equal(t('find.matches', { count: 0 }, 'pt-BR'), '0 ocorrências')
})

test('unknown languages fall back to Portuguese and unknown keys to the key', () => {
  setLanguage('fr')
  assert.equal(t('menu.newNote'), 'Nova nota')
  setLanguage('en')
  assert.equal(t('menu.newNote'), 'New note')
  assert.equal(t('nope'), 'nope')
  setLanguage('pt-BR')
})
