import { t } from '../i18n.js'

/** Outline shown while a shared note, or the list of a space, is not in this device yet. */
export function SharedLoading({ list = false }) {
  return (
    <div className={'shared-loading' + (list ? ' list' : '')} role="status">
      <p className="sr-only">{t('spaces.loadingNotes')}</p>
      {Array.from({ length: list ? 3 : 5 }, (_, line) => (
        <span key={line} aria-hidden="true" />
      ))}
    </div>
  )
}
