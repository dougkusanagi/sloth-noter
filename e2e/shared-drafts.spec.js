import { test, expect } from '@playwright/test'
import { signUp } from '../src/sync/account.js'
import { createSpacesClient, createSpaceSyncClient } from '../src/sync/spaces.js'
import { publishSharedNote, readSharedNote, saveSharedNote } from '../src/sync/shared-notes.js'
import { createServer, memoryDirectory } from '../server/accounts.js'
import { memoryStore } from '../server/memory-store.js'
import { memorySpaces } from '../server/spaces.js'

const SERVER = 'https://sync.example.test'
const INVITE = 'AAAA-BBBB-CCCC-DDDD'

/** Ana signed in, with one shared note; the vault survives reloads, as on a real device. */
async function openSharedNote(page) {
  const directory = memoryDirectory()
  await directory.addInvite(INVITE)
  const stores = new Map()
  const storeFor = (id) => stores.get(id) ?? stores.set(id, memoryStore()).get(id)
  const api = createServer({
    directory,
    spaces: memorySpaces(directory),
    storeFor,
    spaceStoreFor: storeFor,
  })
  const fetch = (url, init) => api(new Request(url, init))
  const auth = { server: SERVER, fetch, email: 'ana@example.com', name: 'Ana' }
  const session = await signUp({ ...auth, password: 'senha forte 123', invite: INVITE })
  const spaces = createSpacesClient({ server: SERVER, token: session.token, fetch })
  const space = await spaces.createSpace({
    name: 'Projeto Casa',
    ownerPublicKey: session.publicKey,
  })
  const context = {
    client: createSpaceSyncClient({
      server: SERVER,
      token: session.token,
      spaceId: space.id,
      fetch,
    }),
    key: space.spaceKey,
    space: { role: 'owner' },
    id: 'lista',
  }
  await publishSharedNote({
    ...context,
    note: {
      id: 'lista',
      name: 'Lista de materiais.md',
      body: '# Lista de materiais\n\nTinta azul',
    },
  })

  const network = { online: true }
  network.answer = async (route) => {
    if (!network.online) return route.abort()
    const request = route.request()
    const response = await api(
      new Request(request.url(), {
        method: request.method(),
        headers: request.headers(),
        body: ['GET', 'HEAD', 'OPTIONS'].includes(request.method())
          ? undefined
          : request.postDataBuffer(),
      }),
    )
    await route.fulfill({
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: Buffer.from(await response.arrayBuffer()),
    })
  }
  await page.context().route(`${SERVER}/**`, network.answer)
  const base64 = (value) =>
    typeof value === 'string' ? value : Buffer.from(value).toString('base64')
  await page.addInitScript(
    (saved) => {
      const vault = {
        get: () => localStorage.getItem('test-vault') ?? saved,
        set: (_, value) => (localStorage.setItem('test-vault', value), 'ok'),
        delete: () => (localStorage.setItem('test-vault', ''), 'ok'),
      }
      window.SlothSecrets = vault
    },
    JSON.stringify({
      server: SERVER,
      email: auth.email,
      name: auth.name,
      token: session.token,
      key: base64(session.key),
      publicKey: session.publicKey,
      privateKey: base64(session.privateKey),
    }),
  )
  await page.goto('/')
  const folder = page.locator('.shared-sidebar')
  await folder.locator('summary').click()
  await folder.getByRole('button', { name: 'Lista de materiais', exact: true }).click()
  await page.getByRole('radio', { name: 'Código', exact: true }).check({ force: true })
  const source = page.locator('.editor-pane-primary textarea')
  await expect(source).toHaveValue(/Tinta azul/)
  return { context, network, folder, source }
}

test('o texto escrito sem conexão é enviado depois de reabrir o app', async ({ page }) => {
  const { context, network, source } = await openSharedNote(page)
  network.online = false
  await source.fill('# Lista de materiais\n\nTinta verde')
  await expect(page.locator('.shared-alert')).toContainText('Sem conexão')
  await page.reload()
  // The space comes from the copy kept on the device (ADR 0067).
  await expect(page.locator('.shared-sidebar [role=alert]')).toBeVisible()
  network.online = true
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect
    .poll(async () => (await readSharedNote(context)).body)
    .toBe('# Lista de materiais\n\nTinta verde')
})

test('com a nota aberta, o texto é enviado sozinho quando a conexão volta', async ({ page }) => {
  const { context, network, source } = await openSharedNote(page)
  network.online = false
  await source.fill('Tinta verde')
  await expect(page.locator('.shared-alert')).toBeVisible()
  network.online = true
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(page.locator('.shared-save-state')).toHaveText('Salvo no espaço')
  await expect(page.locator('.shared-alert')).toHaveCount(0)
  expect((await readSharedNote(context)).body).toBe('# Tinta verde')
})

test('um conflito fica guardado e sinalizado até a pessoa decidir', async ({ page }) => {
  const { context, network, folder, source } = await openSharedNote(page)
  network.online = false
  await source.fill('Tinta verde')
  await expect(page.locator('.shared-alert')).toBeVisible()
  const { revision } = await readSharedNote(context)
  await saveSharedNote({ ...context, revision, body: 'Tinta roxa' })
  network.online = true
  await page.reload()
  await folder.locator('summary').click()
  const note = folder.getByRole('button', { name: 'Lista de materiais', exact: true })
  await expect(note).toContainText('Não enviada')
  await note.click()
  await expect(page.locator('.shared-alert')).toContainText('mudou em outro aparelho')
  await expect(page.locator('.editor-pane-primary')).toContainText('Tinta verde')
  expect((await readSharedNote(context)).body).toBe('Tinta roxa')

  await page.getByRole('button', { name: 'Abrir versão atual' }).click()
  await page.getByRole('dialog').getByRole('button').first().click()
  await expect(page.locator('.editor-pane-primary')).toContainText('Tinta roxa')
  expect(await page.evaluate(() => Object.keys(localStorage).join())).not.toContain('shared-draft')
})

test('tentar abrir de novo uma nota sem conexão não descarta o texto pendente', async ({
  page,
}) => {
  const { context, network, folder, source } = await openSharedNote(page)
  network.online = false
  await source.fill('# Lista de materiais\n\nTinta verde')
  await expect(page.locator('.shared-alert')).toBeVisible()
  network.online = true
  // The list opens, but the notes cannot be read when the person clicks one.
  await page
    .context()
    .route(`${SERVER}/**`, (route) =>
      route.request().method() === 'PUT' ? route.abort() : route.fallback(),
    )
  await page.reload()
  await folder.locator('summary').click()
  const note = folder.getByRole('button', { name: 'Lista de materiais', exact: true })
  await expect(note).toContainText('Não enviada')
  network.online = false
  await note.click()
  const pane = page.locator('.editor-pane-primary')
  const alert = page.locator('.shared-alert')
  await expect(pane).toContainText('Tinta verde')
  await expect(alert).toContainText('Sem conexão')
  await alert.getByRole('button', { name: 'Tentar novamente' }).click()
  await expect(alert).toContainText('Sem conexão')
  await expect(pane).toContainText('Tinta verde')
  network.online = true
  await page.context().unroute(`${SERVER}/**`)
  await page.context().route(`${SERVER}/**`, network.answer)
  await alert.getByRole('button', { name: 'Tentar novamente' }).click()
  await expect(pane).toContainText('Tinta verde')
  await expect
    .poll(async () => (await readSharedNote(context)).body)
    .toBe('# Lista de materiais\n\nTinta verde')
})

test('sem acesso à nota, o texto pendente continua disponível para copiar', async ({ page }) => {
  const { network, folder, source } = await openSharedNote(page)
  network.online = false
  await source.fill('Tinta verde')
  await expect(page.locator('.shared-alert')).toBeVisible()
  await page.reload()
  await folder.locator('summary').click()
  const note = folder.getByRole('button', { name: 'Lista de materiais', exact: true })
  await expect(note).toBeVisible()
  await page.context().route(`${SERVER}/**`, (route) =>
    route.fulfill({
      status: 403,
      headers: { 'access-control-allow-origin': '*' },
      json: { error: 'forbidden' },
    }),
  )
  await note.click()
  await expect(page.getByText('continua guardado neste aparelho')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Copiar meu texto' })).toBeVisible()
  await expect(page.locator('.editor-pane-primary')).not.toContainText('Tinta azul')
})
