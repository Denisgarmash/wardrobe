import { useEffect, useMemo } from 'react'
import type { StoredImage } from '../domain/types'

interface Entry {
  url: string
  users: number
  timer?: ReturnType<typeof setTimeout>
}

// One address per stored image, shared by everything that shows it and released a moment after the
// last user is gone. The delay covers React mounting a component twice in development.
const entries = new WeakMap<StoredImage, Entry>()
const RELEASE_MS = 1000

function entryFor(image: StoredImage): Entry {
  let entry = entries.get(image)
  if (!entry) {
    entry = { url: URL.createObjectURL(new Blob([image.bytes], { type: image.mime })), users: 0 }
    entries.set(image, entry)
  }
  return entry
}

function acquire(image: StoredImage) {
  const entry = entryFor(image)
  clearTimeout(entry.timer)
  entry.users++
}

function release(image: StoredImage) {
  const entry = entries.get(image)
  if (!entry || --entry.users > 0) return
  entry.timer = setTimeout(() => {
    URL.revokeObjectURL(entry.url)
    entries.delete(image)
  }, RELEASE_MS)
}

/** An object URL for a stored image, released when the image changes or the component goes away. */
export function useImageUrl(image: StoredImage | undefined): string | undefined {
  const url = useMemo(() => (image ? entryFor(image).url : undefined), [image])
  useEffect(() => {
    if (!image) return
    acquire(image)
    return () => release(image)
  }, [image])
  return url
}
