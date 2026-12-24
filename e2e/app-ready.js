import { test as base, expect } from '@playwright/test'

/**
 * `load` fires before the saved document is read and the shortcuts are attached, so a key pressed
 * right after opening the page is lost on a slow machine.
 */
export async function appReady(page) {
  await page.locator('.app-header, .mobile-shell-nav').first().waitFor()
  // Effects, where the shortcuts are attached, run after the first paint.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))))
}

/** Lets the page draw what the last action changed, such as the caret or a drop target. */
export const nextFrame = (page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  )

/** `goto` and `reload` also wait for the interface. For scenarios that start from the keyboard. */
export const test = base.extend({
  page: async ({ page }, provide) => {
    for (const name of ['goto', 'reload']) {
      const open = page[name].bind(page)
      page[name] = async (...args) => {
        const response = await open(...args)
        await appReady(page)
        return response
      }
    }
    await provide(page)
  },
})
export { expect }
