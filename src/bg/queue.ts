import {
  getPhotos,
  listPendingCutouts,
  markCutoutFailed,
  retryFailedCutouts,
  setCutout,
} from '../db/items'
import { getSettings } from '../db/settings'
import type { StoredImage } from '../domain/types'

export interface Remover {
  /** Returns the photo with its background made transparent. */
  remove(photo: StoredImage): Promise<StoredImage>
}

export interface CutoutQueue {
  /**
   * Says there may be new work. Safe to call at any time and as often as you like.
   *
   * After the queue has given up for this session, a plain kick only resumes when a new thing has been
   * added since. Pass `force` when something changed that makes another try worthwhile, such as the
   * user allowing the download.
   */
  kick(force?: boolean): void
  stop(): void
  /** Resolves when the queue has nothing left to do. */
  whenIdle(): Promise<void>
}

/** After this many failures in a row the cause is likely not the photos (no network, no model), so the queue gives up. */
const MAX_FAILURES_IN_A_ROW = 3

/**
 * Makes cut-outs for the things that are waiting for one, one at a time, oldest first.
 *
 * The waiting list lives in the database (`cutoutStatus: 'pending'`), so work left over when the app
 * was closed is picked up on the next start. Things that failed get another try on a later start, up
 * to a few times. A failure is never shown to the user: the thing simply keeps its original photo.
 */
export function startQueue(
  remover: Remover,
  makeThumb: (cutout: StoredImage) => Promise<StoredImage>,
): CutoutQueue {
  let stopped = false
  let again = false
  let forceAgain = false
  let running: Promise<void> | null = null
  /** When the queue gave up, or undefined while it is willing to work. */
  let gaveUpAt: number | undefined

  async function allowed(): Promise<boolean> {
    if (stopped) return false
    const settings = await getSettings()
    return settings.bgRemoval && settings.bgModelConsent
  }

  async function run(force: boolean) {
    if (gaveUpAt !== undefined && !force) {
      const since = gaveUpAt
      const hasNewThing = (await listPendingCutouts()).some((item) => item.createdAt >= since)
      if (!hasNewThing) return
    }
    gaveUpAt = undefined

    const attempted = new Set<string>()
    let failures = 0
    while (await allowed()) {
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
        await markCutoutFailed(next.id).catch(() => {})
        if (++failures >= MAX_FAILURES_IN_A_ROW) {
          gaveUpAt = Date.now()
          break
        }
      }
    }
  }

  function kick(force = false) {
    if (stopped) return
    if (running) {
      again = true
      forceAgain ||= force
      return
    }
    running = run(force)
      .catch(() => {})
      .then(() => {
        running = null
        if (again) {
          const nextForce = forceAgain
          again = false
          forceAgain = false
          kick(nextForce)
        }
      })
  }

  running = retryFailedCutouts()
    .catch(() => {})
    .then(() => {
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
