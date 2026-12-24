import { chromium } from '@playwright/test'

/**
 * Prints page errors and files of the app that did not load. The first try has no trace, and a
 * blank page would not say why.
 */
export function logPageFailures() {
  const launch = chromium.launch.bind(chromium)
  chromium.launch = async (...args) => {
    const browser = await launch(...args)
    const newContext = browser.newContext.bind(browser)
    browser.newContext = async (...options) => {
      const context = await newContext(...options)
      context.on('requestfailed', (request) => {
        const reason = request.failure()?.errorText
        if (request.url().startsWith('http://127.0.0.1:') && reason !== 'net::ERR_ABORTED')
          console.log(`[não carregou] ${request.url()} ${reason}`)
      })
      context.on('weberror', (error) => console.log(`[erro na página] ${error.error().stack}`))
      return context
    }
    return browser
  }
}
