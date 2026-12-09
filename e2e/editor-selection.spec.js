import { expect, test } from '@playwright/test'
import { newDocument, STORAGE_KEY } from '../src/storage.js'

const firstTask = '- [ ] Conferir [referência](https://example.com/guia-de-revisao) com a equipe'
const secondTask = '- [ ] Enviar o resumo para revisão no fim da tarde'
const paragraph =
  'Preparar uma demonstração do calendário e revisar as mensagens de confirmação para profissionais autônomos antes de compartilhar a proposta com a equipe de atendimento.'
const body = `# Planejamento\n\n${firstTask}\n${secondTask}\n\n${paragraph}\n`

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 720 })
  const document = newDocument()
  document.notes[0].body = body
  await page.addInitScript(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)), {
    key: STORAGE_KEY,
    data: document,
  })
  await page.goto('/')
  await expect(page.locator('.cm-md-task')).toHaveCount(2)
  await page.evaluate(() => document.fonts.ready)
})

const position = (line, text) => body.indexOf(line) + line.indexOf(text)

function point(page, offset) {
  return page.locator('.cm-content').evaluate((content, offset) => {
    const { view } = content.cmTile.root
    const rect = view.coordsAtPos(offset, 1)
    return { x: rect.left, y: (rect.top + rect.bottom) / 2 }
  }, offset)
}

function selection(page) {
  return page.locator('.cm-content').evaluate((content) => {
    const { view } = content.cmTile.root
    const { anchor, head, from, to } = view.state.selection.main
    return { anchor, head, text: view.state.doc.sliceString(from, to) }
  })
}

test('drag selection follows the visible text across tasks with links', async ({
  page,
}, testInfo) => {
  const anchor = position(firstTask, 'nferir')
  const head = position(secondTask, 'revisão')
  const start = await point(page, anchor)
  const end = await point(page, head)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: 12 })
  await page.mouse.up()
  if (process.env.SLOTH_SELECTION_CAPTURE) {
    await page.screenshot({ path: testInfo.outputPath('selection.png') })
  }
  expect(await selection(page)).toEqual({ anchor, head, text: body.slice(anchor, head) })
  await expect(page.locator('.cm-md-task').first().getByText('referência')).toHaveClass(
    'cm-md-inline-link',
  )
})

test('a drag can start on the rendered link, and a click still reveals its Markdown', async ({
  page,
}) => {
  const anchor = position(firstTask, 'ferência')
  const head = position(firstTask, 'nferir')
  const start = await point(page, anchor)
  const end = await point(page, head)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: 8 })
  await page.mouse.up()
  const actual = await selection(page)
  expect(actual).toEqual({ anchor, head, text: body.slice(head, anchor) })

  await page.mouse.click(start.x, start.y)
  expect((await selection(page)).head).toBe(anchor)
  await expect(page.locator('.cm-md-link-source')).toHaveText('referência')
})

test('up and down move through each wrapped row', async ({ page }) => {
  const offset = position(paragraph, 'uma')
  const start = await point(page, offset)
  await page.mouse.click(start.x, start.y)
  expect((await selection(page)).head).toBe(offset)
  const lineHeight = await page
    .locator('.cm-line', { hasText: paragraph })
    .evaluate((line) => parseFloat(getComputedStyle(line).lineHeight))

  const visited = [start.y]
  for (let row = 0; row < 2; row++) {
    await page.keyboard.press('ArrowDown')
    const next = await point(page, (await selection(page)).head)
    expect(next.y - visited.at(-1)).toBeCloseTo(lineHeight, 0)
    visited.push(next.y)
  }
  for (const y of visited.slice(0, -1).reverse()) {
    await page.keyboard.press('ArrowUp')
    const next = await point(page, (await selection(page)).head)
    expect(next.y).toBeCloseTo(y, 0)
  }
})

test('up and down visit the adjacent tasks below the summary', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const start = position(firstTask, 'nferir')
  await page.locator('.cm-content').evaluate((content, start) => {
    const { view } = content.cmTile.root
    view.dispatch({ selection: { anchor: start } })
    view.focus()
  }, start)
  await page.keyboard.press('ArrowDown')
  expect((await selection(page)).head).toBe(position(secondTask, 'viar'))
  await page.keyboard.press('ArrowUp')
  expect((await selection(page)).head).toBe(start)
})
