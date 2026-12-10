import { useEffect, useMemo } from 'react'
import type { StoredImage } from '../domain/types'

/** An object URL for a stored image, released when the image changes or the component goes away. */
export function useImageUrl(image: StoredImage | undefined): string | undefined {
  const url = useMemo(
    () => (image ? URL.createObjectURL(new Blob([image.bytes], { type: image.mime })) : undefined),
    [image],
  )
  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [url])
  return url
}
