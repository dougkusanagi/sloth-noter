import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Leaves the result of each test for `scripts/e2e.mjs`. */
export default class ImpactReporter {
  passed = []
  onTestEnd(test, result) {
    if (result.status === 'passed' && result.retry === 0) this.passed.push(test.id)
  }
  onEnd() {
    writeFileSync(join(process.env.SLOTH_E2E_RECORD, 'passed.json'), JSON.stringify(this.passed))
  }
  printsToStdio() {
    return false
  }
}
