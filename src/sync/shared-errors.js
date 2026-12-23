import { t } from '../i18n.js'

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
