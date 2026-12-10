import type { StoredImage } from '../domain/types'
import { imageToStored, THUMB_SIDE } from '../media/compress'
import type { Remover } from './queue'
import type { RemoveRequest, RemoveResponse } from './worker'

/** The real remover: a web worker running the background-removal library. The worker starts on first use. */
export function createRemover(): Remover {
  let worker: Worker | undefined
  let nextId = 1
  const waiting = new Map<number, { resolve: (image: StoredImage) => void; reject: (e: Error) => void }>()

  function failAll(reason: string) {
    for (const { reject } of waiting.values()) reject(new Error(reason))
    waiting.clear()
    worker?.terminate()
    worker = undefined
  }

  function start(): Worker {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (event: MessageEvent<RemoveResponse>) => {
      const entry = waiting.get(event.data.id)
      if (!entry) return
      waiting.delete(event.data.id)
      if ('error' in event.data) entry.reject(new Error(event.data.error))
      else entry.resolve({ bytes: event.data.bytes, mime: event.data.mime })
    }
    w.onerror = () => failAll('worker-error')
    return w
  }

  return {
    remove(photo) {
      return new Promise((resolve, reject) => {
        worker ??= start()
        const id = nextId++
        waiting.set(id, { resolve, reject })
        // A copy is sent, so the stored photo stays usable on this side.
        const request: RemoveRequest = { id, bytes: photo.bytes.slice(0), mime: photo.mime }
        worker.postMessage(request, [request.bytes])
      })
    },
  }
}

/** The small picture of a cut-out for the grid. */
export async function cutoutThumb(cutout: StoredImage): Promise<StoredImage> {
  const bitmap = await createImageBitmap(new Blob([cutout.bytes], { type: cutout.mime }))
  try {
    return await imageToStored(bitmap, THUMB_SIDE, 'image/webp')
  } finally {
    bitmap.close()
  }
}
