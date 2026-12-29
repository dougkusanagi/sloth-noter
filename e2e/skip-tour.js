import { chromium } from '@playwright/test'

/**
 * Most scenarios start after the introductory tour. A `storageState` with localStorage would do, but
 * Playwright then opens and discards a hidden page before every test, which costs a whole browser process.
 * The cookie makes it happen once in each context, so a test can still erase what the app saved.
 */
const SEEN = { name: 'sloth-e2e-tour', value: '1' }

/** For tests of the first launch: `test.use({ storageState: withTour })`. */
export const withTour = {
  cookies: [
    {
      ...SEEN,
      domain: '127.0.0.1',
      path: '/',
      expires: -1,
      httpOnly: false,
      secure: false,
      sameSite: 'Lax',
    },
  ],
  origins: [],
}

export function skipTour() {
  const launch = chromium.launch.bind(chromium)
  chromium.launch = async (...args) => {
    const browser = await launch(...args)
    const newContext = browser.newContext.bind(browser)
    browser.newContext = async (...options) => {
      const context = await newContext(...options)
      await context.addInitScript(({ name, value }) => {
        // Pages without an address, such as about:blank, have no storage.
        if (location.hostname !== '127.0.0.1' || document.cookie.includes(name)) return
        document.cookie = `${name}=${value}; path=/`
        localStorage.setItem('sloth:onboarding-seen', '1')
      }, SEEN)
      return context
    }
    return browser
  }
}
