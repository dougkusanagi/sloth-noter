import { expect, test } from '@playwright/test'
import { newDocument, STORAGE_KEY } from '../../src/storage.js'

// Simulates Android handing over a file chosen in the file manager ("Open with").
async function openWith(page, file) {
  await page.addInitScript(
    ({ key, document, file }) => {
      if (!sessionStorage.getItem('seeded')) {
        sessionStorage.setItem('seeded', '1')
        localStorage.setItem(key, JSON.stringify(document))
      }
      let pending = JSON.stringify(file)
      window.SlothSystem = {
        takeOpenedFile: () => {
          const value = pending
          pending = ''
          return value
        },
      }
    },
    {
      key: STORAGE_KEY,
      document: {
        ...newDocument(),
        notes: [{ id: 'old', name: 'Compras.md', body: '# Compras\n\nCafé', revision: 0 }],
        openIds: ['old'],
        activeId: 'old',
      },
      file,
    },
  )
  await page.goto('/?platform=mobile')
}

test('a file opened with Sloth Note opens directly as a file opened in place', async ({ page }) => {
  await openWith(page, {
    name: 'Diário.md',
    uri: 'content://com.example.files/document/42',
    writable: true,
    text: '# Diário\n\nHoje choveu.',
  })
  await expect(page.locator('.markdown')).toContainText('Hoje choveu.')
  await expect(page.locator('.mobile-external-bar')).toContainText(
    'Arquivo aberto no local: Diário.md',
  )
  await expect(
    page.getByText('Arquivo aberto no local. As alterações são gravadas nele.'),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Copiar para minhas notas', exact: true }).tap()
  await expect(page.locator('.markdown')).toContainText('Hoje choveu.')
  await expect(page.locator('.mobile-external-bar')).toHaveCount(0)
})

test('a file Android only lets the app read opens as a copy', async ({ page }) => {
  await openWith(page, {
    name: 'Somente leitura.md',
    uri: 'content://com.example.files/document/7',
    writable: false,
    text: 'Sem título no arquivo.',
  })
  await expect(page.locator('.markdown h1')).toContainText('Somente leitura')
  await expect(page.locator('.markdown')).toContainText('Sem título no arquivo.')
  await expect(page.locator('.mobile-external-bar')).toHaveCount(0)
  await expect(page.getByText(/O Android só permitiu ler este arquivo/)).toBeVisible()
})

test('an unreadable file explains why and keeps the notes', async ({ page }) => {
  await openWith(page, { name: 'Imagem.md', error: 'encoding' })
  await expect(
    page.getByText('Não foi possível abrir o arquivo. O arquivo não é um texto em UTF-8.'),
  ).toBeVisible()
  await expect(page.locator('[data-note-id="old"]')).toBeVisible()
})
