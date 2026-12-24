import { availableParallelism, constants, freemem, setPriority } from 'node:os'
import { defineConfig, devices } from '@playwright/test'
import { logPageFailures } from './e2e/failure-log.js'
import { freePort } from './e2e/impact/port.js'
import { recordImpact } from './e2e/impact/recorder.js'

// Workers, browsers and the server inherit this: whatever the person is using goes first.
try {
  setPriority(constants.priority.PRIORITY_BELOW_NORMAL)
} catch {
  // Some systems refuse the change; the suite still runs.
}
// Half of the processors, at most 6, and about 700 MB of free memory for each browser.
const workers = Math.max(
  2,
  Math.min(6, Math.floor(availableParallelism() / 2), Math.floor(freemem() / 700e6)),
)

// `scripts/e2e.mjs` asks for a record of what each test used.
const record = process.env.SLOTH_E2E_RECORD
if (process.env.TEST_WORKER_INDEX) {
  logPageFailures()
  if (record) recordImpact(record)
}

process.env.SLOTH_E2E_PORT ??= String(await freePort())
const port = process.env.SLOTH_E2E_PORT
const timing = '**/typing-performance.spec.js'
// One address: `localhost` is also ::1, and a browser falling back between them can find it closed.
const origin = `http://127.0.0.1:${port}`

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  // Stop early on a hung or failing test.
  workers,
  timeout: 30_000,
  maxFailures: process.env.CI ? 0 : 1,
  forbidOnly: !!process.env.CI,
  // The second try only records the trace, too slow to keep on for every test (about 25% of the
  // time). A test that passes on it still fails the run.
  retries: 1,
  failOnFlakyTests: true,
  reporter: [
    [process.env.CI ? 'github' : 'list'],
    ...(record ? [['./e2e/impact/reporter.js']] : []),
  ],
  // Reduced motion keeps axe from measuring contrast in the middle of a transition.
  use: {
    // Most scenarios start after the introductory tour. First-launch tests use empty storage.
    storageState: {
      cookies: [],
      origins: [
        {
          origin,
          localStorage: [{ name: 'sloth:onboarding-seen', value: '1' }],
        },
      ],
    },
    baseURL: origin,
    trace: 'on-first-retry',
    reducedMotion: 'reduce',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' }, testIgnore: ['mobile/**', timing] },
    {
      name: 'mobile',
      testMatch: 'mobile/**/*.spec.js',
      use: { ...devices['Pixel 7'], baseURL: `${origin}/?platform=mobile` },
    },
    // Measures time, so it runs alone: after the others when they run too, one test at a time.
    {
      name: 'timing',
      use: { browserName: 'chromium' },
      testMatch: timing,
      workers: 1,
      dependencies: process.env.SLOTH_E2E_ALL ? ['chromium', 'mobile'] : [],
    },
  ],
  webServer: {
    // Always a fresh bundle: a server left over from another run would test old code.
    command: `${process.env.SLOTH_E2E_BUILT ? '' : 'bunx vite build -c vite.e2e.config.js --logLevel warn && '}bunx vite preview -c vite.e2e.config.js --host 127.0.0.1 --port ${port} --strictPort`,
    url: origin,
    reuseExistingServer: false,
  },
})
