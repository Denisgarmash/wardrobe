import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import type { Backdrop } from '../../domain/types'
import { getThumb } from '../../db/items'
import { useImageUrl } from '../useImageUrl'

/** True once the element has come near the viewport. Stays true afterwards. */
function useNearViewport<T extends Element>(): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T>(null)
  const [near, setNear] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (near || !ref.current) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true)
      },
      { rootMargin: '400px' },
    )
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [near])
  return [ref, near]
}

/**
 * A square picture of a thing. Loads only when it is about to be seen, so a long grid stays light.
 * A cut-out is shown whole on its backdrop; a photo fills the tile.
 */
export function PhotoTile({ itemId, backdrop, cutout }: { itemId: string; backdrop?: Backdrop; cutout?: boolean }) {
  const [ref, near] = useNearViewport<HTMLDivElement>()
  const thumb = useLiveQuery(() => (near ? getThumb(itemId) : undefined), [itemId, near])
  const url = useImageUrl(thumb)
  return (
    <div className={['tile', cutout && 'cut', backdrop && `bd-${backdrop}`].filter(Boolean).join(' ')} ref={ref}>
      {url && <img src={url} alt="" loading="lazy" />}
    </div>
  )
}
