import type { StoredImage } from '../domain/types'
import { imageToStored, THUMB_SIDE } from '../media/compress'
import type { Remover } from './queue'
import type { RemoveRequest, RemoveResponse } from './worker'

/** Long enough for the first run, which downloads the model, on a slow connection. */
export const REMOVE_TIMEOUT_MS = 5 * 60 * 1000
/** The worker holds the model in memory; after this long without work it is shut down. */
export const IDLE_MS = 60 * 1000

/** The real remover: a web worker running the background-removal library. The worker starts on first use. */
export function createRemover(): Remover {
  let worker: Worker | undefined
  let nextId = 1
  let idleTimer: ReturnType<typeof setTimeout> | undefined
  const waiting = new Map<
    number,
    { resolve: (image: StoredImage) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }
  >()

  function shutDown() {
    worker?.terminate()
    worker = undefined
  }

  /** Gives up on everything in flight. A worker that was killed for memory does not always report it. */
  function failAll(reason: string) {
    for (const { reject, timer } of waiting.values()) {
      clearTimeout(timer)
      reject(new Error(reason))
    }
    waiting.clear()
    shutDown()
  }

  function settle(id: number) {
    const entry = waiting.get(id)
    if (!entry) return undefined
    clearTimeout(entry.timer)
    waiting.delete(id)
    if (waiting.size === 0) idleTimer = setTimeout(shutDown, IDLE_MS)
    return entry
  }

  function start(): Worker {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (event: MessageEvent<RemoveResponse>) => {
      const entry = settle(event.data.id)
      if (!entry) return
      if ('error' in event.data) entry.reject(new Error(event.data.error))
      else entry.resolve({ bytes: event.data.bytes, mime: event.data.mime })
    }
    w.onerror = () => failAll('worker-error')
    return w
  }

  return {
    remove(photo) {
      return new Promise((resolve, reject) => {
        clearTimeout(idleTimer)
        worker ??= start()
        const id = nextId++
        const timer = setTimeout(() => failAll('timeout'), REMOVE_TIMEOUT_MS)
        waiting.set(id, { resolve, reject, timer })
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
    return await imageToStored(bitmap, THUMB_SIDE, 'image/webp', { alpha: true })
  } finally {
    bitmap.close()
  }
}
