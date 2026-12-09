import { expect, test } from '@playwright/test'

test('pinned tab shows pin icon in desktop sidebar', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'sloth-note:v3',
      JSON.stringify({
        version: 3,
        notes: [
          {
            id: 'PinnedNote',
            name: 'Planejamento semanal.md',
            body: '# Planejamento semanal\n\nConteúdo da nota fixada.',
            revision: 0,
            modifiedAt: 1730000300000,
          },
          {
            id: 'RegularNote',
            name: 'Ideias de produto.md',
            body: '# Ideias de produto\n\nConteúdo da nota comum.',
            revision: 0,
            modifiedAt: 1730000200000,
          },
        ],
        trash: [],
        openIds: ['PinnedNote', 'RegularNote'],
        pinnedIds: ['PinnedNote'],
        activeId: 'RegularNote',
        preferences: {
          tabsVisible: true,
          sidebarOpen: true,
          language: 'pt-BR',
          theme: 'light',
          fontSize: 16,
        },
      }),
    )
  })

  await page.goto('/')
  const pinnedItem = page.locator('.notes-sidebar .note-item[data-pinned="true"]')
  await expect(pinnedItem).toHaveCount(1)
  await expect(pinnedItem).toContainText('Planejamento semanal')
  await expect(pinnedItem.locator('.note-pin-icon')).toBeVisible()

  const regularItem = page.locator('.notes-sidebar .note-item:not([data-pinned])')
  await expect(regularItem).toHaveCount(1)
  await expect(regularItem.locator('.note-pin-icon')).toHaveCount(0)
})
