import { describe, expect, test } from 'bun:test'
import { tutorialGuideBody, tutorialPracticeNote } from './tutorial.js'

describe('in-app tutorial', () => {
  test('guide includes all seven chapters and focus mode instructions in pt-BR and en', () => {
    const pt = tutorialGuideBody('pt-BR')
    expect(pt).toContain('# Comece aqui')
    expect(pt).toContain('Experimentar o modo foco')
    expect(pt).toContain('Sair do modo foco')
    for (const heading of [
      '## 1. Primeira nota',
      '## 2. Editar e ler',
      '## 3. Encontrar e conectar',
      '## 4. Organizar tarefas',
      '## 5. Montar um orçamento',
      '## 6. Manter e recuperar arquivos',
      '## 7. Usar em outro dispositivo',
    ]) {
      expect(pt).toContain(heading)
    }

    const en = tutorialGuideBody('en')
    expect(en).toContain('# Get started')
    expect(en).toContain('Try focus mode')
    expect(en).toContain('## 5. Build a budget')
  })

  test('practice note contains explicit focus exit, board sections and a SUM formula', () => {
    const pt = tutorialPracticeNote('pt-BR')
    expect(pt).toContain('Esc')
    expect(pt).toContain('Sair do modo foco')
    expect(pt).toContain('## Preparativos')
    expect(pt).toContain('## Roteiro')
    expect(pt).toContain('=SUM(B2:B4)')

    const en = tutorialPracticeNote('en')
    expect(en).toContain('Exit focus mode')
    expect(en).toContain('=SUM(B2:B4)')
  })
})
