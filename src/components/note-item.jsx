import { Pin } from 'lucide-react'
import { t } from '../i18n.js'
import { noteCover } from '../note-cover.js'
import { noteTitleImage } from '../note-icon.js'
import { displayName, notePreview } from '../note-title.js'
import { NoteCoverBackdrop, NoteTitleThumb } from './note-media.jsx'

/**
 * What a note shows in the library: cover, title image, title and preview. Personal and shared
 * notes use the same markup. On mobile the cover sits outside the button, which `children` draws.
 */
export function NoteItemContent({ note, pinned, imageVersion = 0, preview, mobile, children }) {
  const cover = noteCover(note.body)
  const titleImage = noteTitleImage(note.body)
  const prefix = mobile ? 'mobile-note' : 'note'
  const backdrop = cover?.url && <NoteCoverBackdrop src={cover.url} version={imageVersion} />
  const title = (
    <span className={`${prefix}-title`}>
      {pinned && <Pin size={12} className="note-pin-icon" aria-hidden="true" />}
      {titleImage?.src && (
        <NoteTitleThumb src={titleImage.src} version={imageVersion} className="note-title-thumb" />
      )}
      <span className={`${prefix}-title-text`}>{displayName(note.name)}</span>
    </span>
  )
  if (mobile)
    return (
      <>
        {backdrop}
        {children(
          <>
            {title}
            <span className="mobile-note-preview">
              {notePreview(note.body) || t('mobile.emptyNote')}
            </span>
          </>,
        )}
      </>
    )
  return (
    <>
      {backdrop}
      {title}
      {typeof preview === 'string'
        ? preview && <span className="note-preview">{preview}</span>
        : preview}
    </>
  )
}
