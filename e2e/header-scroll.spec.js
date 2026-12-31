import { expect, test } from '@playwright/test'
import { newDocument } from '../src/storage.js'

for (const tabsVisible of [false, true]) {
  test(`header stays at the top when scrolling with tabs ${tabsVisible ? 'visible' : 'hidden'}`, async ({
    page,
  }) => {
    const doc = newDocument()
    doc.preferences.tabsVisible = tabsVisible
    doc.preferences.theme = 'dark'
    doc.notes[0].body =
      '# Diário de viagem\n\n' +
      Array.from(
        { length: 60 },
        (_, i) =>
          `## Dia ${i + 1}\n\nSaímos cedo para conhecer as trilhas da serra. A chuva passou antes de chegarmos ao mirante.\n\n`,
      ).join('')
    await page.addInitScript(
      (data) => localStorage.setItem('sloth-note:v3', JSON.stringify(data)),
      doc,
    )
    await page.goto('/')
    await expect(page.locator('.app[data-tabs-hidden]')).toHaveCount(tabsVisible ? 0 : 1)
    const header = page.locator('.app-header')
    await expect(header).toBeInViewport({ ratio: 1 })
    await page.mouse.move(800, 400)
    await page.mouse.wheel(0, 1600)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(1000)
    await expect(header).toBeInViewport({ ratio: 1 })
    expect((await header.boundingBox()).y).toBe(0)
  })
}
