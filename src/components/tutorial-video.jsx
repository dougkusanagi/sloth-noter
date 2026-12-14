import { useRef, useState, useEffect } from 'react'
import { Maximize2, Minimize2, Captions, ChevronDown } from 'lucide-react'
import { t } from '../i18n.js'

const VIDEO_URL = '/tutorial/tutorial-sloth-note.mp4'
const starts = [8, 18, 29, 45, 54]

/** Offline bundled walkthrough video shown at the top of the "Comece aqui" guide. */
export function TutorialVideo() {
  const video = useRef(null)
  const [src, setSrc] = useState(VIDEO_URL)
  const [showList, setShowList] = useState(false)
  const [chapter, setChapter] = useState(-1)
  const [wide, setWide] = useState(false)
  const SizeIcon = wide ? Minimize2 : Maximize2
  const [captions, setCaptions] = useState(false)
  useEffect(() => {
    const tracks = video.current.textTracks
    const sync = () => setCaptions(tracks[0]?.mode === 'showing')
    sync()
    tracks.addEventListener('change', sync)
    return () => tracks.removeEventListener('change', sync)
  }, [])
  useEffect(() => {
    let active = true
    let objectUrl = null
    fetch(VIDEO_URL)
      .then((response) => (response.ok ? response.blob() : null))
      .then((blob) => {
        if (!active || !blob) return
        objectUrl = URL.createObjectURL(blob)
        setSrc(objectUrl)
      })
      .catch(() => {})
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [])
  useEffect(() => {
    video.current?.load()
  }, [src])
  return (
    <figure className="tutorial-video-card" data-wide={wide || undefined}>
      <video
        ref={video}
        onTimeUpdate={(event) =>
          setChapter(starts.findLastIndex((start) => event.currentTarget.currentTime >= start))
        }
        className="tutorial-video-player"
        src={src}
        controls
        preload="auto"
        playsInline
        poster="/tutorial/tutorial-poster.png"
      >
        <track
          kind="captions"
          srcLang="pt-BR"
          label="Português (Brasil)"
          src="/tutorial/tutorial-sloth-note.pt-BR.vtt"
        />
        {t('guide.videoFallback')}
      </video>
      <figcaption className="tutorial-video-caption">
        <div className="video-heading">
          <strong>{t('guide.videoCaption')}</strong>
          <button
            type="button"
            className="chapter-toggle"
            aria-expanded={showList}
            onClick={() => setShowList(!showList)}
          >
            {t('guide.videoCaption')} <ChevronDown size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            title={t('guide.captions')}
            aria-label={t('guide.captions')}
            aria-pressed={captions}
            onClick={() => {
              video.current.textTracks[0].mode = captions ? 'disabled' : 'showing'
            }}
          >
            <Captions size={18} aria-hidden="true" />
          </button>
          <button
            title={t(wide ? 'guide.shrink' : 'guide.enlarge')}
            className="tutorial-size"
            type="button"
            onClick={() => setWide(!wide)}
          >
            <SizeIcon size={16} aria-hidden="true" />
            {t(wide ? 'guide.shrink' : 'guide.enlarge')}
          </button>
        </div>
        <div className="video-chapters" data-open={showList || undefined}>
          {t('guide.chapters')
            .split('|')
            .map((label, i) => {
              const start = starts[i]
              return (
                <button
                  type="button"
                  key={label}
                  aria-current={chapter === i ? 'step' : undefined}
                  onClick={() => {
                    video.current.currentTime = start
                    video.current.play().catch(() => {})
                  }}
                >
                  <span>0:{String(start).padStart(2, '0')}</span> {label}
                </button>
              )
            })}
        </div>
      </figcaption>
    </figure>
  )
}
