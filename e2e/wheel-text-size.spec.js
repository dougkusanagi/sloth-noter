import { expect, test } from '@playwright/test'

test('Ctrl + rolagem sobre a nota muda o tamanho do texto, dentro dos limites', async ({
  page,
}) => {
  await page.goto('/')
  const content = page.locator('.cm-content')
  await expect(content).toBeVisible()
  const size = () => content.evaluate((el) => getComputedStyle(el).fontSize)
  expect(await size()).toBe('16px')
  await page.locator('.editor-shell').hover()

  await page.mouse.wheel(0, -100)
  expect(await size()).toBe('16px')

  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -100)
  await page.mouse.wheel(0, -100)
  await expect.poll(size).toBe('18px')
  await page.mouse.wheel(0, 100)
  await expect.poll(size).toBe('17px')
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, -100)
  await expect.poll(size).toBe('24px')
  await page.keyboard.up('Control')

  await page.keyboard.press('Control+0')
  await expect.poll(size).toBe('16px')
})
