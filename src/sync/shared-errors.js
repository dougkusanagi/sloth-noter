import { t } from '../i18n.js'

/** The account can no longer read it, so what was shown before must go too. */
export const accessLost = (error) =>
  ['unauthorized', 'forbidden', 'not_found'].includes(error?.code)

export function sharedError(error) {
  switch (error?.code) {
    case 'conflict':
    case 'missing_image':
    case 'shared_note_exists':
    case 'offline':
    case 'forbidden':
    case 'noKeys':
    case 'unauthorized':
      return t('spaces.error.' + error.code)
    default:
      return t('spaces.error.failed')
  }
}
