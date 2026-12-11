import { StorageFullError } from '../db/db'
import { getPhotos, listWithoutCutout, setCutout, setCutoutStatus } from '../db/items'
import { getSettings } from '../db/settings'
import type { StoredImage } from '../domain/types'
import { imageToStored, PHOTO_SIDE, THUMB_SIDE } from '../media/compress'
import { cutOut, CutoutError, type CutoutErrorCode } from './client'
import { refreshServerStatus } from './status'

/** This many failures in a row that say nothing about the photo, and "cut out all" gives up. */
const SERVER_FAILURES_IN_A_ROW = 3

export interface BulkState {
  running: boolean
  total: number
  done: number
  /** Photos that got no cut-out: the server could not handle them, or something went wrong on the way. */
  failed: number
  /** Why the run ended early, when the server, the key or the phone's storage let it down. */
  error?: CutoutErrorCode
  /** Stop was asked for; the run is winding up. */
  stopping?: boolean
  stopped?: boolean
}

export interface WorkState {
  /** The things whose cut-out is being made or is next in line. */
  busy: ReadonlySet<string>
  /** The last "cut out all" run, or null when there has been none. */
  bulk: BulkState | null
}

/** Swapped in tests, where there is no canvas. */
export const media = {
  /** Turns the server's PNG into what is stored: a smaller WebP with transparency, and the grid picture. */
  async finish(png: StoredImage): Promise<{ cutout: StoredImage; thumb: StoredImage }> {
    const bitmap = await createImageBitmap(new Blob([png.bytes], { type: png.mime }))
    try {
      return {
        cutout: await imageToStored(bitmap, PHOTO_SIDE, 'image/webp', { alpha: true }),
        thumb: await imageToStored(bitmap, THUMB_SIDE, 'image/webp', { alpha: true }),
      }
    } finally {
      bitmap.close()
    }
  },
}

let state: WorkState = { busy: new Set(), bulk: null }
const listeners = new Set<() => void>()
const inFlight = new Map<string, Promise<Outcome>>()
/** The way to call off the request of each thing that is in line. */
const stops = new Map<string, AbortController>()
let tail: Promise<unknown> = Promise.resolve()
let bulkRun: Promise<void> | null = null
let stopAsked = false
/** The thing "cut out all" is busy with right now. */
let bulkInHand: string | undefined

/** `gone`: the thing was deleted meanwhile, so there was nothing to cut out. */
type Outcome = 'done' | 'gone'

export function getWork(): WorkState {
  return state
}

export function subscribeWork(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function update(patch: Partial<WorkState>) {
  state = { ...state, ...patch }
  for (const listener of listeners) listener()
}

function setBusy(id: string, busy: boolean) {
  const next = new Set(state.busy)
  if (busy) next.add(id)
  else next.delete(id)
  update({ busy: next })
}

async function make(id: string, signal: AbortSignal): Promise<Outcome> {
  if (signal.aborted) throw new CutoutError('stopped')
  if (!(await getPhotos(id))) return 'gone'
  const { serverKey, serverUrl } = await getSettings()
  if (!serverKey) throw new CutoutError('key')
  // A quick question first. A PC that is off or asleep then costs four seconds, not the two minutes a
  // photo is given, and a wrong key is found out before the photo is uploaded.
  const server = await refreshServerStatus()
  if (server === 'off') throw new CutoutError('offline')
  if (server === 'key' || server === 'unset') throw new CutoutError('key')
  // Read only now: the thing may have been deleted, or its photo retaken, while it waited.
  const photos = await getPhotos(id)
  if (!photos) return 'gone'
  try {
    const png = await cutOut(serverUrl, serverKey, photos.photo, signal)
    let stored: { cutout: StoredImage; thumb: StoredImage }
    try {
      stored = await media.finish(png)
    } catch {
      // The phone cannot turn this answer into a picture. Asking again would give the same answer.
      throw new CutoutError('photo')
    }
    try {
      if (!(await setCutout(id, stored.cutout, stored.thumb))) return 'gone'
    } catch (e) {
      throw e instanceof StorageFullError ? new CutoutError('storage') : e
    }
    return 'done'
  } catch (e) {
    // Only a photo that cannot be cut out is marked. A server that is off says nothing about the photo.
    if (e instanceof CutoutError && e.code === 'photo') await setCutoutStatus(id, 'failed').catch(() => {})
    throw e
  }
}

function inLine(id: string): Promise<Outcome> {
  const existing = inFlight.get(id)
  if (existing) return existing
  const stop = new AbortController()
  stops.set(id, stop)
  setBusy(id, true)
  const run = tail
    .then(() => make(id, stop.signal))
    .finally(() => {
      inFlight.delete(id)
      stops.delete(id)
      setBusy(id, false)
    })
  tail = run.catch(() => {})
  inFlight.set(id, run)
  return run
}

/**
 * Makes the cut-out of one thing on the server and stores it. One photo is on its way at a time; asking
 * again for a thing that is already in line joins the same request. Throws CutoutError when it fails:
 * the original photo is then untouched.
 */
export async function cutOutItem(id: string): Promise<void> {
  await inLine(id)
}

async function bulk(): Promise<void> {
  const ids = (await listWithoutCutout()).map((item) => item.id)
  let progress: BulkState = { running: true, total: ids.length, done: 0, failed: 0 }
  let serverFailures = 0
  update({ bulk: progress })
  for (const id of ids) {
    if (stopAsked) break
    try {
      bulkInHand = id
      const outcome = await inLine(id)
      serverFailures = 0
      // A thing deleted during the run was never cut out: it leaves the count altogether.
      progress = outcome === 'gone' ? { ...progress, total: progress.total - 1 } : { ...progress, done: progress.done + 1 }
    } catch (e) {
      const code = e instanceof CutoutError ? e.code : 'server'
      if (code === 'stopped') break
      if (code === 'offline' || code === 'key' || code === 'storage') {
        // The next photo would fail the same way.
        progress = { ...progress, error: code }
        break
      }
      progress = { ...progress, failed: progress.failed + 1 }
      serverFailures = code === 'server' ? serverFailures + 1 : 0
      if (serverFailures >= SERVER_FAILURES_IN_A_ROW) {
        progress = { ...progress, error: 'server' }
        break
      }
    } finally {
      bulkInHand = undefined
    }
    update({ bulk: { ...progress, stopping: stopAsked || undefined } })
  }
  const end: BulkState = { ...progress, running: false }
  if (stopAsked && !end.error) end.stopped = true
  update({ bulk: end })
}

/** Cuts out every active thing that waits for a cut-out, oldest first. Does nothing while a run is on. */
export function startBulk(): void {
  if (bulkRun) return
  stopAsked = false
  update({ bulk: { running: true, total: 0, done: 0, failed: 0 } })
  bulkRun = bulk()
    .catch(() => update({ bulk: { ...(state.bulk ?? { total: 0, done: 0, failed: 0 }), running: false, stopping: undefined, error: 'server' } }))
    .finally(() => {
      bulkRun = null
    })
}

/** Ends the run now: the request in hand is called off and its thing goes on waiting. */
export function stopBulk(): void {
  if (!bulkRun || stopAsked) return
  stopAsked = true
  if (state.bulk?.running) update({ bulk: { ...state.bulk, stopping: true } })
  if (bulkInHand) stops.get(bulkInHand)?.abort()
}

/** Forgets the result of the last run. */
export function dismissBulk(): void {
  if (!bulkRun) update({ bulk: null })
}

/** Resolves when nothing is being cut out. */
export async function whenWorkIdle(): Promise<void> {
  while (bulkRun) await bulkRun
  await tail
}

/** For tests: back to the state of a fresh start. */
export function resetWork(): void {
  state = { busy: new Set(), bulk: null }
  listeners.clear()
  inFlight.clear()
  stops.clear()
  bulkInHand = undefined
  tail = Promise.resolve()
  bulkRun = null
  stopAsked = false
}
