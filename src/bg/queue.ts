import { db } from '../db/db'
import { getPhotos, listPendingCutouts, setCutout, setCutoutStatus } from '../db/items'
import { getSettings } from '../db/settings'
import type { StoredImage } from '../domain/types'

export interface Remover {
  /** Returns the photo with its background made transparent. */
  remove(photo: StoredImage): Promise<StoredImage>
}

export interface CutoutQueue {
  /** Says there may be new work. Safe to call at any time and as often as you like. */
  kick(): void
  stop(): void
  /** Resolves when the queue has nothing left to do. */
  whenIdle(): Promise<void>
}

/** After this many failures in a row the cause is likely not the photos (no network, no model), so the run stops. */
const MAX_FAILURES_IN_A_ROW = 3

/**
 * Makes cut-outs for the things that are waiting for one, one at a time, oldest first.
 *
 * The waiting list lives in the database (`cutoutStatus: 'pending'`), so work left over when the app
 * was closed is picked up on the next start. Things that failed last time get one more try per start.
 * A failure is never shown to the user: the thing simply keeps its original photo.
 */
export function startQueue(
  remover: Remover,
  makeThumb: (cutout: StoredImage) => Promise<StoredImage>,
): CutoutQueue {
  let stopped = false
  let again = false
  let running: Promise<void> | null = null

  async function allowed(): Promise<boolean> {
    if (stopped) return false
    const settings = await getSettings()
    return settings.bgRemoval && settings.bgModelConsent
  }

  async function run() {
    const attempted = new Set<string>()
    let failures = 0
    while (failures < MAX_FAILURES_IN_A_ROW && (await allowed())) {
      const next = (await listPendingCutouts()).find((item) => !attempted.has(item.id))
      if (!next) break
      attempted.add(next.id)
      try {
        const photos = await getPhotos(next.id)
        if (!photos) throw new Error('no-photo')
        const cutout = await remover.remove(photos.photo)
        await setCutout(next.id, cutout, await makeThumb(cutout))
        failures = 0
      } catch {
        failures++
        await setCutoutStatus(next.id, 'failed').catch(() => {})
      }
    }
  }

  function kick() {
    if (stopped) return
    if (running) {
      again = true
      return
    }
    running = run()
      .catch(() => {})
      .then(() => {
        running = null
        if (again) {
          again = false
          kick()
        }
      })
  }

  const retried = db.items
    .where('cutoutStatus')
    .equals('failed')
    .modify({ cutoutStatus: 'pending' })
    .catch(() => {})
  running = retried.then(() => {
    running = null
    kick()
  })

  return {
    kick,
    stop() {
      stopped = true
    },
    async whenIdle() {
      while (running) await running
    },
  }
}
