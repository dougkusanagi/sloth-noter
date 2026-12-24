import { expect } from '@playwright/test'

/**
 * Scrolls the open Novidades document straight to `text`, as written in its Markdown. The version
 * list grows with every release; wheel steps down to an old one took up to 10 seconds.
 * Heights above the target are estimates until drawn, so the first jump can miss: it is repeated
 * until the text stays in place on screen.
 */
export async function jumpNewsTo(page, text) {
  await expect(async () => {
    await page
      .locator('.visual-editor.read-only .cm-content')
      .first()
      .evaluate(
        async (content, text) => {
          const { EditorView } = await import('/node_modules/.vite/deps/@codemirror_view.js')
          const view = EditorView.findFromDOM(content)
          const position = view.state.doc.toString().indexOf(text)
          if (position < 0) throw new Error(`Not in this document: ${text}`)
          const top = async () => {
            view.dispatch({ effects: EditorView.scrollIntoView(position, { y: 'center' }) })
            for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
            return view.coordsAtPos(position)?.top ?? NaN
          }
          let before = await top()
          for (let i = 0; i < 20; i++) {
            const now = await top()
            if (now > 0 && now < innerHeight && Math.abs(now - before) < 1) return
            before = now
          }
          throw new Error(`Still moving: ${text}`)
        },
        text,
        { timeout: 1000 },
      )
  }).toPass({ timeout: 5000, intervals: [50] })
}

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

/** Opens `version` from the Novidades hub, checking its `summary` there when given. */
export async function openRelease(page, news, version, summary) {
  const name = `Sloth Note ${version}|`
  await jumpNewsTo(page, `[[${name}`)
  const release = news.locator(`[data-wiki^="${name}"]`).first()
  await scrollNewsTo(page, release)
  if (summary) await expect(news.getByText(summary)).toBeAttached()
  await release.click()
  // The hub links to every version; a version only links back to the hub.
  await expect(news.locator('[data-wiki^="Novidades"]').first()).toBeAttached()
}
