import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { tutorialGuideBody, tutorialPracticeNote } from './tutorial.js'

describe('in-app tutorial', () => {
  test('guide includes all seven chapters and focus mode instructions in pt-BR and en', () => {
    const pt = tutorialGuideBody('pt-BR')
    assert.ok(pt.includes('# Comece aqui'))
    assert.ok(pt.includes('Abrir exemplo de Paraty'))
    assert.ok(pt.includes('Sair do modo simples'))
    for (const heading of [
      '## 1. Primeira nota',
      '## 2. Editar e ler',
      '## 3. Encontrar e conectar',
      '## 4. Organizar tarefas',
      '## 5. Montar um orçamento',
      '## 6. Manter e recuperar arquivos',
      '## 7. Usar em outro dispositivo',
    ]) {
      assert.ok(pt.includes(heading))
    }

    const en = tutorialGuideBody('en')
    assert.ok(en.includes('# Get started'))
    assert.ok(en.includes('Try the example'))
    assert.ok(en.includes('## 5. Build a budget'))
  })

  test('practice note contains explicit focus exit, board sections and a SUM formula', () => {
    const pt = tutorialPracticeNote('pt-BR')
    assert.ok(pt.includes('Esc'))
    assert.ok(pt.includes('Sair do modo simples'))
    assert.ok(pt.includes('## Preparativos'))
    assert.ok(pt.includes('## Roteiro'))
    assert.ok(pt.includes('=SUM(B2:B4)'))

    const en = tutorialPracticeNote('en')
    assert.ok(en.includes('Exit simple mode'))
    assert.ok(en.includes('=SUM(B2:B4)'))
  })
})

test('mobile tutorial uses touch actions and explains restoration in both languages', () => {
  for (const language of ['pt-BR', 'en']) {
    const text = tutorialGuideBody(language, true)
    assert.doesNotMatch(text, /Ctrl\+|Alt\+|Esc\b|clique|click/i)
    assert.match(text, /pressionada|touch and hold/)
    assert.match(text, /substitui|replaces/)
    assert.match(text, /1760.*1800/)
    assert.match(tutorialPracticeNote(language, true), /960.*1000.*1800/)
  }
})
