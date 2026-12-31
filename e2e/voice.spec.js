import { test, expect } from '@playwright/test'

for (const mobile of [true, false]) {
  test(
    'voice preview, list context and undo on ' + (mobile ? 'Android' : 'desktop'),
    async ({ browser, baseURL }) => {
      const page = await browser.newPage({
        baseURL,
        hasTouch: mobile,
        viewport: { width: mobile ? 390 : 1150, height: 844 },
      })
      try {
        await page.goto(mobile ? '/?platform=mobile' : '/')
        const click = (el) => (mobile ? el.tap() : el.click())
        if (mobile) await click(page.getByText('Rascunho', { exact: true }).first())
        await click(
          page.getByRole('button', {
            name: mobile ? 'Ações de Rascunho' : 'Ações da nota',
            exact: true,
          }),
        )
        await click(page.getByText('Assistente de voz', { exact: true }).last())
        const dialog = page.locator('.voice-dialog')
        const input = dialog.getByRole('textbox')
        await input.pressSequentially('Crie uma lista de compras com café, leite e pão')
        await expect(dialog.locator('pre')).toContainText('- [ ] café')
        await click(dialog.getByText('Aplicar', { exact: true }))
        await input.fill('Marque o primeiro como comprado')
        await expect(dialog.locator('pre')).toContainText('- [x] café')
        await click(dialog.getByText('Aplicar', { exact: true }))
        await click(dialog.getByText('Desfazer', { exact: true }))
        await click(dialog.getByText('Ditado', { exact: true }))
        await input.fill('Apague tudo')
        await expect(dialog.locator('pre')).toContainText('Apague tudo')
        await click(dialog.getByRole('button', { name: 'Fechar', exact: true }))
        await expect(dialog).toHaveCount(0)
        await expect(page.locator('body')).toContainText('café')
        await expect(page.locator('body')).not.toContainText('Apague tudo')
      } finally {
        await page.close()
      }
    },
  )
}
