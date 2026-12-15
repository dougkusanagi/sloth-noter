import test from 'node:test'
import assert from 'node:assert/strict'
import { applyNoteSummaryLine, runLocalAiTransform } from './local-ai-session.js'

test('resumo básico offline gera uma única linha e ignora cercas de código e divisores', async () => {
  const sshNote = [
    '### VPS',
    '---',
    '````sh',
    '```sh',
    'ssh deploy@191.252.219.14',
    '# vps de produção',
    '# **Muito cuidado com os sistemas e dados aqui.**',
    '```',
    '````',
    '```sh',
    'ssh root@191.252.219.14',
    '# vps de produção',
    '```',
  ].join('\n')

  const result = await runLocalAiTransform('summarize', sshNote)
  assert.equal(result.source, 'offline-fallback')
  assert.doesNotMatch(result.text, /\n/)
  assert.doesNotMatch(result.text, /```|````|---|\*\*Resumo:\*\*/)
  assert.match(result.text, /VPS/)
  assert.match(result.text, /ssh deploy@191\.252\.219\.14/)
})

test('applyNoteSummaryLine salva o resumo em uma linha na segunda linha do documento', () => {
  const doc = '# SSH\n\n### VPS\nssh deploy@191.252.219.14'
  const next = applyNoteSummaryLine(doc, 'Acesso SSH da VPS de produção e servidor local.')
  assert.equal(
    next,
    '# SSH\nAcesso SSH da VPS de produção e servidor local.\n### VPS\nssh deploy@191.252.219.14',
  )
})
