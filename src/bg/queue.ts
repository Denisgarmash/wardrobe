import {
  countCutoutAttempts,
  getPhotos,
  listPendingCutouts,
  retryFailedCutouts,
  setCutout,
  setCutoutStatus,
} from '../db/items'
import { getSettings, patchSettings } from '../db/settings'
import type { StoredImage } from '../domain/types'

export interface Remover {
  /** Returns the photo with its background made transparent. */
  remove(photo: StoredImage): Promise<StoredImage>
}

/** Remembers which thing is in hand in a way that outlives the page, so a start can tell that the last one died. */
export interface Flight {
  begin(itemId: string): void
  end(): void
  /** The thing that was in hand when the app died, if it did. Asked once, at the start. */
  crashed(): Promise<string | undefined>
}

const NO_FLIGHT: Flight = { begin() {}, end() {}, crashed: async () => undefined }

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
/** After this many starts in a row that found the app had died mid-cut-out, the device is taken to be too weak for it. */
const MAX_DEATHS_IN_A_ROW = 3

/**
 * Makes cut-outs for the things that are waiting for one, one at a time, oldest first.
 *
 * The waiting list lives in the database (`cutoutStatus: 'pending'`), so work left over when the app
 * was closed is picked up on the next start. Things that failed get another try on a later start; a
 * thing whose photo keeps failing while others work is left alone after a few tries. A failure is never shown to the user: the thing simply keeps its original photo.
 */
export function startQueue(
  remover: Remover,
  makeThumb: (cutout: StoredImage) => Promise<StoredImage>,
  flight: Flight = NO_FLIGHT,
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
    // Something changed that makes another try worthwhile, so the failed things get it too.
    if (force) await retryFailedCutouts()

    const attempted = new Set<string>()
    /** The things that have failed since the last success. */
    let streak: string[] = []
    while (await allowed()) {
      const next = (await listPendingCutouts()).find((item) => !attempted.has(item.id))
      if (!next) break
      attempted.add(next.id)
      try {
        const photos = await getPhotos(next.id)
        if (!photos) throw new Error('no-photo')
        // Noted before the heavy work: if the app dies here, the next start knows which thing it was.
        flight.begin(next.id)
        const cutout = await remover.remove(photos.photo)
        await setCutout(next.id, cutout, await makeThumb(cutout))
        flight.end()
        if ((await getSettings()).cutoutDeaths) await patchSettings({ cutoutDeaths: 0 })
        // Others work, so the earlier failures were about those photos.
        await countCutoutAttempts(streak)
        streak = []
      } catch {
        await setCutoutStatus(next.id, 'failed').catch(() => {})
        flight.end()
        streak.push(next.id)
        const offline = typeof navigator !== 'undefined' && navigator.onLine === false
        if (offline || streak.length >= MAX_FAILURES_IN_A_ROW) {
          // Everything is failing, or there is no network: not the photos. Their attempts are not counted.
          gaveUpAt = Date.now()
          return
        }
      }
    }
    await countCutoutAttempts(streak)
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

  /**
   * Looks at how the last session ended. A cut-out that was in hand when the app died (the model can
   * take more memory than a phone has) is not gone straight back to: that would kill the app at every
   * start. The thing is marked failed, this session makes no cut-outs on its own, and after a few such
   * deaths in a row removal is switched off with a note for the user.
   */
  async function recover() {
    const inFlight = await flight.crashed()
    if (!inFlight) return retryFailedCutouts()
    const settings = await getSettings()
    await setCutoutStatus(inFlight, 'failed')
    await countCutoutAttempts([inFlight])
    const deaths = (settings.cutoutDeaths ?? 0) + 1
    if (deaths >= MAX_DEATHS_IN_A_ROW) {
      await patchSettings({ cutoutDeaths: 0, bgRemoval: false, bgAutoDisabled: true })
    } else {
      await patchSettings({ cutoutDeaths: deaths })
    }
    gaveUpAt = Date.now()
  }

  running = recover()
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
