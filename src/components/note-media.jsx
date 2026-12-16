import { useEffect, useState } from 'react'
import { resolveImage } from '../images.js'

export function useResolvedImage(src, version = 0) {
  const [state, setState] = useState({ src: null, url: null, failed: false })
  useEffect(() => {
    let cancelled = false
    if (!src) {
      setState({ src: null, url: null, failed: false })
      return undefined
    }
    resolveImage(src)
      .then((url) => {
        if (cancelled) return
        setState({ src, url: url || null, failed: !url })
      })
      .catch(() => {
        if (!cancelled) setState({ src, url: null, failed: true })
      })
    return () => {
      cancelled = true
    }
  }, [src, version])

  const active = state.src === src && !state.failed ? state.url : null
  const markFailed = () => setState({ src, url: null, failed: true })
  return [active, markFailed]
}

/** Cover image backdrop with the app's accent shade for readable note cards. */
export function NoteCoverBackdrop({ src, version = 0 }) {
  const [url, markFailed] = useResolvedImage(src, version)
  if (!url) return null
  return (
    <>
      <img className="note-item-cover-img" src={url} alt="" loading="lazy" onError={markFailed} />
      <span className="note-item-cover-shade" aria-hidden="true" />
      <span className="note-item-cover-readability" aria-hidden="true" />
    </>
  )
}

/** Inline thumbnail derived from an image placed before the note's H1 title. */
export function NoteTitleThumb({
  src,
  alt = '',
  version = 0,
  className = 'note-title-thumb',
  fallback = null,
}) {
  const [url, markFailed] = useResolvedImage(src, version)
  if (!url) return fallback
  return <img className={className} src={url} alt={alt} loading="lazy" onError={markFailed} />
}
