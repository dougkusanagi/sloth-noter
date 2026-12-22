import { expect } from '@playwright/test'

/**
 * The read-only Novidades editor draws only the lines near the viewport, so older
 * versions are absent from the DOM until scrolled to. Scrolls until `locator` exists
 * and stays still on screen.
 *
 * Lines drawn for the first time replace estimated heights with real ones, which can move
 * the target by hundreds of pixels, even out of the drawn range. Finding it once is not enough.
 */
export async function scrollNewsTo(page, locator) {
  const target = locator.first()
  let seen = false
  await expect(async () => {
    if (!(await locator.count())) {
      // Once seen, a missing target was passed by: look for it above, in smaller steps.
      await page.evaluate((back) => {
        const scroller = document.querySelector('.visual-editor.read-only .cm-scroller')
        const element = [
          scroller,
          scroller?.closest('.release-doc'),
          document.scrollingElement,
        ].find((item) => item && item.scrollHeight > item.clientHeight)
        const step = Math.max(400, window.innerHeight * 0.8)
        element?.scrollBy(0, back ? -step / 2 : step)
      }, seen)
    }
    expect(await locator.count()).toBeGreaterThan(0)
    seen = true
    await target.scrollIntoViewIfNeeded({ timeout: 1000 })
    const still = await target.evaluate(async (element) => {
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
      const top = () => element.getBoundingClientRect().top
      const start = top()
      for (let i = 0; i < 5; i++) {
        await frame()
        if (!element.isConnected || Math.abs(top() - start) > 1) return false
      }
      return true
    })
    expect(still).toBe(true)
    await expect(target).toBeInViewport({ timeout: 100 })
  }).toPass({ timeout: 15000, intervals: [50] })
}

/** Finds `text` in the Novidades hub, opens `version` and returns the editor locator. */
export async function openRelease(page, news, text, version) {
  const release = news.locator('[data-wiki^="Sloth Note ' + version + '|"]').first()
  await scrollNewsTo(page, release)
  await expect(news.getByText(text)).toBeAttached()
  await release.click()
}
