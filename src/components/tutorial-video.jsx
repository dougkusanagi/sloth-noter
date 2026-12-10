import { t } from '../i18n.js'

/** Offline bundled walkthrough video shown at the top of the "Comece aqui" guide. */
export function TutorialVideo() {
  return (
    <figure className="tutorial-video-card">
      <video
        className="tutorial-video-player"
        controls
        preload="metadata"
        playsInline
        poster="/tutorial/tutorial-poster.png"
      >
        <source src="/tutorial/tutorial-sloth-note.mp4" type="video/mp4" />
        <track
          kind="captions"
          srcLang="pt-BR"
          label="Português (Brasil)"
          src="/tutorial/tutorial-sloth-note.pt-BR.vtt"
          default
        />
        {t('guide.videoFallback')}
      </video>
      <figcaption className="tutorial-video-caption">{t('guide.videoCaption')}</figcaption>
    </figure>
  )
}
