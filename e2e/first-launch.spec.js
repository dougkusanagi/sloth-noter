import { test, expect } from '@playwright/test'
import { withTour } from './skip-tour.js'

test.use({ storageState: withTour })

test('first launch offers a local film and remembers the choice of simple mode', async ({
  page,
}) => {
  await page.goto('/')
  const video = page.locator('.tutorial-video-player')
  await expect(video).toBeVisible()
  await expect(page.locator('.notes-sidebar')).toHaveCount(0)
  await expect(page.locator('.external-bar')).toHaveCount(0)
  // The film loads again once it is in memory, which would interrupt it.
  await expect(video).toHaveAttribute('src', /^blob:/)
  await video.evaluate(async (el) => {
    el.muted = true
    await el.play()
  })
  await expect.poll(() => video.evaluate((el) => el.currentTime)).toBeGreaterThan(0)
  expect(await video.evaluate((el) => el.duration)).toBeGreaterThan(60)
  await page.getByRole('button', { name: 'Escrever agora' }).click()
  await expect(page.locator('.visual-editor:not(.read-only)')).toBeVisible()
  await page.reload()
  await expect(video).toHaveCount(0)
  await expect(page.locator('.app')).toHaveClass(/focus-mode/)
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(page.locator('.notes-sidebar')).toBeVisible()
  await page.locator('.guide-folder summary').first().click()
  await page.locator('.guide-folder summary').last().click()
  const list = page.locator('.sidebar-items')
  await expect.poll(() => list.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await page.getByRole('button', { name: 'Modo simples', exact: true }).click()
  await expect(page.locator('.app')).toHaveClass(/focus-mode/)
})

test('a new mobile library starts with the guide and can go straight to writing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?platform=mobile')
  await expect(page.locator('.tutorial-video-player')).toBeVisible()
  const chapters = page.getByRole('button', { name: 'Capítulos' })
  await expect(chapters).toHaveAttribute('aria-expanded', 'false')
  await chapters.click()
  await expect(page.locator('.video-chapters')).toBeVisible()
  await chapters.click()
  await page.getByRole('button', { name: 'Escrever agora' }).click()
  await expect(page.locator('.cm-content')).toBeVisible()
})

test('the Help folder never shows the path of an external note behind the guide', async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'sloth-note:v3',
      JSON.stringify({
        version: 3,
        notes: [
          {
            id: 'a',
            name: 'Roteiro.md',
            body: '# Roteiro\n\nUm texto',
            revision: 0,
            external: { path: 'C:/Viagens/Roteiro.md' },
          },
        ],
        openIds: ['a'],
        activeId: 'a',
        trash: [],
        preferences: { theme: 'light', fontSize: 16, tabsVisible: true, language: 'pt-BR' },
      }),
    ),
  )
  await page.goto('/')
  await expect(page.locator('.external-file')).toContainText('Roteiro.md')
  await page.keyboard.press('Control+Alt+f')
  await expect(page.locator('.app')).toHaveClass(/focus-mode/)
  const header = await page.locator('.app-header').boundingBox()
  const banner = await page.locator('.external-file').boundingBox()
  expect(banner.x + banner.width).toBe(page.viewportSize().width)
  expect(banner.y).toBeGreaterThanOrEqual(header.y + header.height)
  await page.keyboard.press('Escape')
  await page.locator('.guide-folder summary').first().click()
  await page.getByRole('button', { name: 'Bem-vindo', exact: true }).click()
  await expect(page.locator('.external-file')).toHaveCount(0)
  await expect(page.locator('.release-doc')).not.toContainText('Roteiro.md')
  await page.getByRole('button', { name: 'Fechar ajuda' }).click()
  await expect(page.locator('.external-file')).toBeVisible()
})
