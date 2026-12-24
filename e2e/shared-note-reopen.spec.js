import { test, expect } from '@playwright/test'
import { saveSharedNote } from '../src/sync/shared-notes.js'
import { newDocument, STORAGE_KEY } from '../src/storage.js'
import { openWithSpace } from './shared-notes.fixture.js'

const notes = [
  { id: 's1', name: 'Reforma.md', body: '# Reforma\n\nOrçamento aprovado.' },
  { id: 's2', name: 'Contatos.md', body: '# Contatos\n\nEletricista e pintor.' },
]

async function open(page, url) {
  const space = await openWithSpace(page, { notes })
  const personal = {
    ...newDocument(),
    notes: [{ id: 'n1', name: 'Viagem.md', body: '# Viagem\n\nHotel.', revision: 1 }],
    openIds: ['n1'],
    activeId: 'n1',
    preferences: { ...newDocument().preferences, sidebarVisible: true },
  }
  await page.addInitScript(
    ([key, saved]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, saved)
    },
    [STORAGE_KEY, JSON.stringify(personal)],
  )
  await page.goto(url)
  return space
}
const note = (page) => page.getByRole('button', { name: 'Reforma', exact: true })
const folder = (page) => page.locator('.shared-sidebar summary')

for (const [name, url, size] of [
  ['desktop', '/', { width: 1280, height: 800 }],
  ['mobile', '/?platform=mobile', { width: 390, height: 844 }],
])
  test(`a shared note reopens before the server answers, then updates (${name})`, async ({
    page,
  }) => {
    await page.setViewportSize(size)
    const { context } = await open(page, url)
    await folder(page).click()
    await expect(note(page)).toBeVisible()

    // The app is closed and opened again; the note changed meanwhile and the server is slow.
    let release
    const held = new Promise((resolve) => (release = resolve))
    await page.route('**/v1/spaces**', async (route) => {
      await held
      await route.fallback()
    })
    await page.reload()
    await folder(page).click()
    await note(page).click()
    const text = page.locator('.cm-content').first()
    await expect(text).toContainText('Orçamento aprovado')
    await saveSharedNote({
      ...context,
      id: 's1',
      revision: 1,
      body: '# Reforma\n\nObra concluída.',
    })
    release()
    await expect(text).toContainText('Obra concluída')
  })

test('offline shows the copy; losing the access removes it', async ({ page }) => {
  await open(page, '/')
  await folder(page).click()
  await expect(note(page)).toBeVisible()
  const text = page.locator('.editor-pane-primary .cm-content').first()

  let answer = (route) => route.abort()
  await page.route('**/v1/spaces**', (route) => answer(route))
  await page.reload()
  await folder(page).click()
  await note(page).click()
  await expect(text).toContainText('Orçamento aprovado')
  await expect(page.locator('.shared-alert')).toBeVisible()

  answer = (route) =>
    route.fulfill({
      status: 403,
      headers: { 'access-control-allow-origin': '*' },
      json: { error: 'forbidden' },
    })
  await page.reload()
  await folder(page).click()
  await expect(page.locator('.space-folder [role=alert]')).toBeVisible()
  await expect(note(page)).toHaveCount(0)
})

test('a note that is not in the device shows an outline, not loose text', async ({ page }) => {
  await open(page, '/')
  await folder(page).click()
  await expect(note(page)).toBeVisible()
  await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('sloth-shared-spaces')
        request.onerror = reject
        request.onsuccess = () => {
          const clear = request.result.transaction('answers', 'readwrite').objectStore('answers')
          clear.clear().onsuccess = () => (request.result.close(), resolve())
        }
      }),
  )
  await page.route('**/v1/spaces/*/notes/**', () => {})
  await note(page).click()
  await expect(page.locator('.editor-shell .shared-loading, .shared-loading').first()).toBeVisible()
  await expect(page.locator('.shared-loading .sr-only')).toHaveText('Consultando o espaço…')
})
