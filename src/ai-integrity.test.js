import test from 'node:test'
import assert from 'node:assert/strict'
import { preservesNote } from './ai-integrity.js'
import { runLocalAiTransform } from './local-ai-session.js'
import { requestOnDeviceAi } from './mobile/on-device-ai.js'

test('revisão preserva valores, destinos, tags, repetições e estados', () => {
  const note =
    '- [x] paguei R$ 1.350,90 #casa\n- [ ] ver [[ABC]] [[ABC]] [link](https://example.org)'
  assert.ok(preservesNote('proofread', note, note.replace('paguei', 'Paguei')))
  for (const value of ['[x]', '1.350', '#casa', '[[ABC]]', 'https://example.org']) {
    assert.equal(preservesNote('proofread', note, note.replace(value, '')), false)
  }
  assert.equal(preservesNote('summarize', 'Custa R$ 80', 'Custa R$ 90'), false)
  assert.equal(
    preservesNote('to-table', 'A: um\nB: dois', '| A | um |\n| --- | --- |\n| B | dois |'),
    false,
  )
})

test('ordenação local mantém linhas iguais, espaços, conclusão e itens sem tag', async () => {
  const note = '- [ ] Z\r\n- [x] A #bug\r\n- [x] A #bug\r\n- [ ] B #urgente\r\n'
  const result = await runLocalAiTransform('reorder-list', note)
  assert.equal(result.text, '- [ ] B #urgente\r\n- [x] A #bug\r\n- [x] A #bug\r\n- [ ] Z\r\n')
  const nested = '- Pai\n  - Filho #urgente'
  assert.equal((await runLocalAiTransform('reorder-list', nested)).text, nested)
  assert.equal(
    (await runLocalAiTransform('reorder-list', '- maior\n- x', { criterion: 'length' })).text,
    '- x\n- maior',
  )
  assert.equal((await runLocalAiTransform('proofread', note)).text, note)
})

test('celular rejeita uma revisão que remove tarefas antes da prévia', async () => {
  const env = {
    SlothSystem: {
      runOnDeviceAi(id) {
        env.__slothAiResult(id, { ok: true, text: 'Só a primeira.' })
      },
    },
  }
  const result = await requestOnDeviceAi({ env, action: 'proofread', text: '- [ ] A\n- [x] B' })
  assert.equal(result.error, 'unsafe_suggestion')
})
