import { chromium, test } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const MAIN = 'http://127.0.0.1:'

/** Records, for each test, the functions and CSS rules it used and the files it asked for. */
export function recordImpact(folder) {
  mkdirSync(folder, { recursive: true })
  let count = 0
  const launch = chromium.launch.bind(chromium)
  chromium.launch = async (...args) => {
    const browser = await launch(...args)
    const newContext = browser.newContext.bind(browser)
    browser.newContext = async (...options) => {
      const context = await newContext(...options)
      const id = test.info().testId
      const record = { id, scripts: {}, styles: {}, files: [], complete: false }
      const name = join(folder, `${process.env.TEST_WORKER_INDEX}-${process.pid}-${count++}.json`)
      // Stays incomplete if the test never closes this context.
      writeFileSync(name, JSON.stringify(record))
      let lost = false
      const pages = new Map()
      const files = new Set()
      context.on('request', (request) => {
        const url = request.url()
        if (url.startsWith(MAIN)) files.add(new URL(url).pathname)
      })

      const collect = async (page) => {
        const state = pages.get(page)
        if (!state || page.isClosed()) return
        const [js, css] = await Promise.all([
          state.session.send('Profiler.takePreciseCoverage'),
          state.session.send('CSS.takeCoverageDelta'),
        ])
        for (const { url, functions } of js.result) {
          if (!url.startsWith(MAIN)) continue
          const used = (record.scripts[new URL(url).pathname] ??= [])
          for (const { ranges } of functions)
            if (ranges[0].count) used.push([ranges[0].startOffset, ranges[0].endOffset])
        }
        for (const { styleSheetId, startOffset, used } of css.coverage) {
          const url = state.sheets.get(styleSheetId)
          if (used && url?.startsWith(MAIN))
            (record.styles[new URL(url).pathname] ??= []).push(startOffset)
        }
      }
      // A page or browser that is gone takes its record along: the test then always runs again.
      const safely = (page) =>
        collect(page).catch(() => {
          lost = true
        })

      const newPage = context.newPage.bind(context)
      context.newPage = async () => {
        const page = await newPage()
        const session = await context.newCDPSession(page)
        const sheets = new Map()
        session.on('CSS.styleSheetAdded', ({ header }) =>
          sheets.set(header.styleSheetId, header.sourceURL),
        )
        await Promise.all([
          session.send('Profiler.enable'),
          session.send('DOM.enable'),
          session.send('CSS.enable'),
        ])
        await Promise.all([
          session.send('Profiler.startPreciseCoverage', { callCount: false, detailed: false }),
          session.send('CSS.startRuleUsageTracking'),
        ])
        pages.set(page, { session, sheets })
        // Leaving a document discards its CSS record.
        for (const name of ['goto', 'reload', 'close']) {
          const original = page[name].bind(page)
          page[name] = async (...args) => {
            await safely(page)
            return original(...args)
          }
        }
        return page
      }

      const close = context.close.bind(context)
      let closed = false
      context.close = async (...args) => {
        if (!closed) {
          closed = true
          await Promise.all([...pages.keys()].map(safely))
          record.files = [...files]
          record.complete = !lost
          writeFileSync(name, JSON.stringify(record))
        }
        return close(...args)
      }
      return context
    }
    return browser
  }
}
