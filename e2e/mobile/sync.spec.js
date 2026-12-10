import { test, expect } from '@playwright/test'
import { createServer, memoryDirectory } from '../../server/accounts.js'
import { memoryStore } from '../../server/memory-store.js'

const SERVER = 'https://sync.example.test'
const INVITE = 'ABCD-EFGH-JKMN-PQRS'

test('android settings set up sync and sync again after an edit', async ({ page, context }) => {
  const directory = memoryDirectory()
  await directory.addInvite(INVITE)
  const store = memoryStore()
  const api = createServer({ directory, storeFor: () => store })
  let puts = 0
  await context.route(`${SERVER}/**`, async (route) => {
    const request = route.request()
    if (request.method() === 'PUT') puts++
    const response = await api(
      new Request(request.url(), {
        method: request.method(),
        headers: request.headers(),
        body: ['GET', 'OPTIONS'].includes(request.method()) ? undefined : request.postDataBuffer(),
      }),
    )
    await route.fulfill({
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: Buffer.from(await response.arrayBuffer()),
    })
  })
  // Stands in for the Keystore bridge (SecretsBridge.kt).
  await page.addInitScript(() => {
    const values = new Map()
    window.SlothSecrets = {
      get: (name) => values.get(name) ?? '',
      set: (name, value) => (values.set(name, value), 'ok'),
      delete: (name) => (values.delete(name), 'ok'),
    }
  })
  await page.clock.install()
  await page.goto('/?platform=mobile')
  await page.getByRole('button', { name: 'Mais opções' }).tap()
  await page.getByRole('button', { name: 'Configurações' }).tap()
  await page.getByRole('button', { name: /^Conta e sincronização/ }).tap()
  await expect(page.getByRole('heading', { name: 'Conta e sincronização' })).toBeVisible()
  await page.getByText('Avançado: outro servidor').tap()
  await page.getByLabel('Endereço do servidor').fill(SERVER)
  await page.getByLabel('Nome').fill('Ana')
  await page.getByLabel('E-mail').fill('ana@example.com')
  await page.getByLabel('Senha', { exact: true }).fill('senha forte 123')
  await page.getByLabel('Confirme a senha').fill('senha forte 123')
  await page.getByLabel('Código de convite').fill(INVITE)
  if (process.env.CAPTURE_UI) await page.screenshot({ path: '/tmp/sloth-sync-mobile-form.png' })
  await page.getByRole('button', { name: 'Criar conta' }).tap()
  await page.getByRole('button', { name: 'Continuar' }).tap()
  await expect(page.getByText('1 nota deste aparelho será enviada.')).toBeVisible()
  await page.getByRole('button', { name: 'Sincronizar', exact: true }).tap()
  await expect(page.getByRole('status').filter({ hasText: 'Sincronizado às' })).toBeVisible()
  if (process.env.CAPTURE_UI) await page.screenshot({ path: '/tmp/sloth-sync-mobile-done.png' })
  const afterSetup = puts

  // Leaving the app and coming back syncs; a run with nothing new sends nothing.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.clock.runFor(20_000)
  expect(puts).toBe(afterSetup)

  // An edit is sent about 15 seconds later.
  await page.getByRole('button', { name: 'Voltar' }).tap()
  await page.getByRole('button', { name: 'Voltar', exact: true }).tap()
  const sheet = page.getByRole('dialog', { name: 'Mais opções' })
  if (await sheet.isVisible()) await sheet.getByRole('button', { name: 'Fechar' }).tap()
  await page.getByRole('button', { name: 'Nova nota' }).first().tap()
  await page.keyboard.type('Ideia do celular')
  await page.getByRole('button', { name: 'Pronto' }).tap()
  await page.clock.runFor(16_000)
  await expect.poll(() => puts).toBeGreaterThan(afterSetup)
})

test('android keeps local edits on offline failure, recovers and signs out cleanly', async ({
  page,
  context,
}) => {
  const directory = memoryDirectory()
  await directory.addInvite(INVITE)
  const store = memoryStore()
  const api = createServer({ directory, storeFor: () => store })
  let offline = false
  await context.route(`${SERVER}/**`, async (route) => {
    if (offline) return route.abort('internetdisconnected')
    const request = route.request()
    const response = await api(
      new Request(request.url(), {
        method: request.method(),
        headers: request.headers(),
        body: ['GET', 'OPTIONS'].includes(request.method()) ? undefined : request.postDataBuffer(),
      }),
    )
    await route.fulfill({
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: Buffer.from(await response.arrayBuffer()),
    })
  })
  await page.addInitScript(() => {
    const values = new Map()
    window.SlothSecrets = {
      get: (name) => values.get(name) ?? '',
      set: (name, value) => (values.set(name, value), 'ok'),
      delete: (name) => (values.delete(name), 'ok'),
    }
  })

  await page.goto('/?platform=mobile')
  await page.getByRole('button', { name: 'Mais opções' }).tap()
  await page.getByRole('button', { name: 'Configurações' }).tap()
  await page.getByRole('button', { name: /^Conta e sincronização/ }).tap()
  await page.getByText('Avançado: outro servidor').tap()
  await page.getByLabel('Endereço do servidor').fill(SERVER)
  await page.getByLabel('Nome').fill('Ana')
  await page.getByLabel('E-mail').fill('ana@example.com')
  await page.getByLabel('Senha', { exact: true }).fill('senha forte 123')
  await page.getByLabel('Confirme a senha').fill('senha forte 123')
  await page.getByLabel('Código de convite').fill(INVITE)
  await page.getByRole('button', { name: 'Criar conta' }).tap()
  await page.getByRole('button', { name: 'Continuar' }).tap()
  await page.getByRole('button', { name: 'Sincronizar', exact: true }).tap()
  await expect(page.getByRole('status').filter({ hasText: 'Sincronizado às' })).toBeVisible()

  await page.getByRole('button', { name: 'Voltar' }).tap()
  await page.getByRole('button', { name: 'Voltar', exact: true }).tap()
  const sheet = page.getByRole('dialog', { name: 'Mais opções' })
  if (await sheet.isVisible()) await sheet.getByRole('button', { name: 'Fechar' }).tap()

  // Edit while offline: note survives and sync reports offline cleanly.
  offline = true
  await page.getByRole('button', { name: 'Nova nota' }).first().tap()
  await page.keyboard.type('Nota offline celular')
  await page.getByRole('button', { name: 'Pronto' }).tap()
  await page.getByRole('button', { name: 'Voltar' }).tap()
  await page.getByRole('button', { name: 'Mais opções' }).tap()
  await page.getByRole('button', { name: 'Configurações' }).tap()
  await page.getByRole('button', { name: /^Conta e sincronização/ }).tap()
  await page.getByRole('button', { name: 'Sincronizar agora' }).tap()
  await expect(
    page.getByRole('status').filter({ hasText: 'Sem conexão com o servidor' }),
  ).toBeVisible()

  // Connection returns and sync succeeds; signing out keeps local notes.
  offline = false
  await page.getByRole('button', { name: 'Sincronizar agora' }).tap()
  await expect(page.getByRole('status').filter({ hasText: 'Sincronizado às' })).toBeVisible()
  page.once('dialog', (confirm) => confirm.accept())
  await page.getByRole('button', { name: 'Sair da conta' }).tap()
  await expect(page.getByLabel('E-mail')).toBeVisible()
  await page.getByRole('button', { name: 'Voltar' }).tap()
  await page.getByRole('button', { name: 'Voltar', exact: true }).tap()
  if (await sheet.isVisible()) await sheet.getByRole('button', { name: 'Fechar' }).tap()
  await expect(page.getByRole('button', { name: /^Nota offline celular/ })).toBeVisible()
})
