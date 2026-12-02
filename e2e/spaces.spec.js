import { test, expect, devices } from '@playwright/test'
import { createServer, memoryDirectory } from '../server/accounts.js'
import { memoryStore } from '../server/memory-store.js'
import { memorySpaces } from '../server/spaces.js'

const SERVER = 'https://sync.example.test'
const INVITE_ANA = 'AAAA-BBBB-CCCC-DDDD'
const INVITE_BRUNO = 'EEEE-FFFF-GGGG-HHHH'
const PASSWORD = 'senha forte 123'

async function serve(context, api) {
  await context.route(`${SERVER}/**`, async (route) => {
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
  })
}

const fakeVault = () => {
  const values = new Map()
  window.SlothSecrets = {
    get: (name) => values.get(name) ?? '',
    set: (name, value) => (values.set(name, value), 'ok'),
    delete: (name) => (values.delete(name), 'ok'),
  }
}

async function createSpacesServer() {
  const directory = memoryDirectory()
  await directory.addInvite(INVITE_ANA)
  await directory.addInvite(INVITE_BRUNO)
  const spaces = memorySpaces(directory)
  const accountStores = new Map()
  const spaceStores = new Map()
  const getOrCreate = (map, id) => {
    if (!map.has(id)) map.set(id, memoryStore())
    return map.get(id)
  }
  return createServer({
    directory,
    spaces,
    storeFor: (id) => getOrCreate(accountStores, id),
    spaceStoreFor: (id) => getOrCreate(spaceStores, id),
  })
}

test('two accounts create a shared space, invite, accept on mobile, change role, remove and delete', async ({
  browser,
}) => {
  const api = await createSpacesServer()

  // 1. Desktop (Ana) signs up
  const desktopContext = await browser.newContext()
  await desktopContext.addInitScript(fakeVault)
  await serve(desktopContext, api)
  const desktop = await desktopContext.newPage()
  await desktop.goto('/')
  await desktop.keyboard.press('Control+,')
  const desktopDialog = desktop.getByRole('dialog', { name: 'Configurações' })
  await desktopDialog.getByRole('button', { name: 'Conta e sincronização' }).click()
  await desktopDialog.getByText('Avançado: outro servidor').click()
  await desktopDialog.getByLabel('Endereço do servidor').fill(SERVER)
  await desktopDialog.getByLabel('Nome').fill('Ana')
  await desktopDialog.getByLabel('E-mail').fill('ana@example.com')
  await desktopDialog.getByLabel('Senha', { exact: true }).fill(PASSWORD)
  await desktopDialog.getByLabel('Confirme a senha').fill(PASSWORD)
  await desktopDialog.getByLabel('Código de convite').fill(INVITE_ANA)
  await desktopDialog.getByRole('button', { name: 'Criar conta' }).click()
  await expect(desktopDialog.getByRole('button', { name: 'Continuar' })).toBeVisible({
    timeout: 15000,
  })
  await desktopDialog.getByRole('button', { name: 'Continuar' }).click()
  await desktopDialog.getByRole('button', { name: 'Sincronizar', exact: true }).click()
  await expect(desktopDialog.getByRole('button', { name: 'Sincronizar agora' })).toBeVisible({
    timeout: 15000,
  })

  // 2. Mobile (Bruno) signs up
  const mobileContext = await browser.newContext({ ...devices['Pixel 7'] })
  await mobileContext.addInitScript(fakeVault)
  await serve(mobileContext, api)
  const mobile = await mobileContext.newPage()
  await mobile.goto('/?platform=mobile')
  await mobile.bringToFront()
  await mobile.getByRole('button', { name: 'Mais opções' }).click()
  await mobile.getByRole('button', { name: 'Configurações' }).click()
  await expect(mobile.getByRole('heading', { name: 'Configurações' })).toBeVisible({
    timeout: 10000,
  })
  await mobile.getByRole('button', { name: /Conta e sincronização/ }).click()
  await expect(mobile.getByText('Avançado: outro servidor')).toBeVisible({ timeout: 10000 })
  await mobile.getByText('Avançado: outro servidor').click()
  await mobile.getByLabel('Endereço do servidor').fill(SERVER)
  await mobile.getByLabel('Nome').fill('Bruno')
  await mobile.getByLabel('E-mail').fill('bruno@example.com')
  await mobile.getByLabel('Senha', { exact: true }).fill(PASSWORD)
  await mobile.getByLabel('Confirme a senha').fill(PASSWORD)
  await mobile.getByLabel('Código de convite').fill(INVITE_BRUNO)
  await mobile.getByRole('button', { name: 'Criar conta' }).tap()
  await expect(mobile.getByRole('button', { name: 'Continuar' })).toBeVisible({
    timeout: 15000,
  })
  await mobile.getByRole('button', { name: 'Continuar' }).tap()
  await mobile.getByRole('button', { name: 'Sincronizar', exact: true }).tap()
  await expect(mobile.getByRole('button', { name: 'Sincronizar agora' })).toBeVisible({
    timeout: 15000,
  })

  // 3. Ana creates a shared space and invites Bruno as editor
  await desktop.bringToFront()
  await desktopDialog.getByRole('button', { name: /Espaços/ }).click()
  await desktopDialog.getByLabel('Nome do novo espaço').fill('Projeto Casa')
  await desktopDialog.getByRole('button', { name: 'Criar espaço' }).click()
  await expect(desktopDialog.getByText('Projeto Casa')).toBeVisible({ timeout: 10000 })

  await desktopDialog.getByRole('button', { name: 'Gerenciar' }).click()
  await desktopDialog.getByLabel('E-mail da conta').fill('bruno@example.com')
  await desktopDialog.getByRole('button', { name: 'Convidar' }).click()
  await expect(desktopDialog.getByText('bruno@example.com')).toBeVisible({ timeout: 10000 })

  // 4. Bruno accepts the invite on mobile
  await mobile.bringToFront()
  await mobile.getByRole('button', { name: 'Atualizar' }).click()
  await expect(mobile.getByText('Projeto Casa')).toBeVisible({ timeout: 10000 })
  await mobile.getByRole('button', { name: 'Aceitar' }).click()
  await expect(mobile.getByRole('button', { name: 'Gerenciar' })).toBeVisible({ timeout: 10000 })

  // 5. Ana sees Bruno, changes role to viewer, then removes him (key rotation)
  await desktop.bringToFront()
  await desktopDialog.getByRole('button', { name: 'Fechar' }).last().click()
  await desktopDialog.getByRole('button', { name: 'Gerenciar' }).click()
  const memberRow = desktopDialog.locator('.space-member-row', { hasText: 'bruno@example.com' })
  await expect(memberRow).toBeVisible({ timeout: 10000 })
  await memberRow.getByText('Leitor').click()
  await expect(memberRow.getByRole('radio', { name: 'Leitor' })).toBeChecked({ timeout: 10000 })

  await memberRow.getByRole('button', { name: 'Remover membro' }).click()
  await expect(desktopDialog.getByText('bruno@example.com')).toHaveCount(0, { timeout: 10000 })

  // 6. Bruno refreshes and no longer sees the space
  await mobile.bringToFront()
  await mobile.getByRole('button', { name: 'Atualizar' }).click()
  await expect(mobile.getByText('Projeto Casa')).toHaveCount(0, { timeout: 10000 })

  // 7. Ana deletes the space
  await desktop.bringToFront()
  await desktopDialog.getByRole('button', { name: 'Excluir espaço' }).click()
  await expect(desktopDialog.getByText('Projeto Casa')).toHaveCount(0, { timeout: 10000 })

  await desktopContext.close()
  await mobileContext.close()
})
