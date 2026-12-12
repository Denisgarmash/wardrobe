import { StorageFullError } from '../db/db'
import { awaitsCutout, getItem, getPhotos, listWithoutCutout, setCutout, setCutoutStatus } from '../db/items'
import { getSettings } from '../db/settings'
import type { StoredImage } from '../domain/types'
import { imageToStored, PHOTO_SIDE, THUMB_SIDE } from '../media/compress'
import { trimmed } from '../media/trim'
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
      // The empty space around the thing is cut away, so the thing fills its tile.
      const thing = trimmed(bitmap)
      return {
        cutout: await imageToStored(thing, PHOTO_SIDE, 'image/webp', { alpha: true }),
        thumb: await imageToStored(thing, THUMB_SIDE, 'image/webp', { alpha: true }),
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
/** Says "stop" to the run that is on. */
let bulkStop: AbortController | null = null
/** The thing "cut out all" itself put in line and is busy with right now. */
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

function stopIfAsked(signal: AbortSignal) {
  if (signal.aborted) throw new CutoutError('stopped')
}

/** The promise's result, or "stopped" the moment the signal says so, without waiting for the promise. */
function orStopped<T>(signal: AbortSignal, promise: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const stop = () => reject(new CutoutError('stopped'))
    if (signal.aborted) stop()
    else signal.addEventListener('abort', stop, { once: true })
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop))
  })
}

async function make(id: string, signal: AbortSignal, again: boolean): Promise<Outcome> {
  stopIfAsked(signal)
  if (!(await getPhotos(id))) return 'gone'
  const { serverKey, serverUrl } = await getSettings()
  if (!serverKey) throw new CutoutError('key')
  // A quick question first. A PC that is off or asleep then costs four seconds, not the two minutes a
  // photo is given, and a wrong key is found out before the photo is uploaded.
  const server = await orStopped(signal, refreshServerStatus())
  if (server === 'off') throw new CutoutError('offline')
  if (server === 'key' || server === 'unset') throw new CutoutError('key')
  // Read only now: the thing may have been deleted, or its photo retaken, while it waited.
  const photos = await getPhotos(id)
  // It may also have got its cut-out meanwhile, from its own screen: then there is nothing left to do.
  // Unless a new one was asked for: then the old cut-out stays until the new one is stored over it.
  if (!photos || (photos.cutout && !again)) return 'gone'
  try {
    const png = await cutOut(serverUrl, serverKey, photos.photo, signal)
    // A stop that comes once the answer is here still counts: nothing is stored after it.
    stopIfAsked(signal)
    let stored: { cutout: StoredImage; thumb: StoredImage }
    try {
      stored = await media.finish(png)
    } catch {
      // The phone cannot turn this answer into a picture. Asking again would give the same answer.
      throw new CutoutError('photo')
    }
    stopIfAsked(signal)
    try {
      if (!(await setCutout(id, stored.cutout, stored.thumb))) return 'gone'
    } catch (e) {
      throw e instanceof StorageFullError ? new CutoutError('storage') : e
    }
    return 'done'
  } catch (e) {
    // Only a photo that cannot be cut out is marked. A server that is off says nothing about the photo.
    // A thing that keeps its old cut-out is not marked: it still has one.
    if (e instanceof CutoutError && e.code === 'photo' && !photos.cutout) await setCutoutStatus(id, 'failed').catch(() => {})
    throw e
  }
}

function inLine(id: string, again = false): Promise<Outcome> {
  const existing = inFlight.get(id)
  if (existing) return existing
  const stop = new AbortController()
  stops.set(id, stop)
  setBusy(id, true)
  const before = tail
  // Called off while still waiting for its turn, it leaves the line at once.
  const run = orStopped(stop.signal, before)
    .then(() => make(id, stop.signal, again))
    .finally(() => {
      inFlight.delete(id)
      stops.delete(id)
      setBusy(id, false)
    })
  // The next one waits for this one and, should this one leave early, for those before it too.
  tail = Promise.all([before, run.catch(() => {})])
  inFlight.set(id, run)
  return run
}

/**
 * Makes the cut-out of one thing on the server and stores it. One photo is on its way at a time; asking
 * again for a thing that is already in line joins the same request. Throws CutoutError when it fails:
 * the original photo is then untouched. `again` makes a new cut-out for a thing that already has one; the
 * old one stays until the new one is stored.
 */
export async function cutOutItem(id: string, { again = false }: { again?: boolean } = {}): Promise<void> {
  await inLine(id, again)
}

async function bulk(): Promise<void> {
  const ids = (await listWithoutCutout()).map((item) => item.id)
  let progress: BulkState = { running: true, total: ids.length, done: 0, failed: 0 }
  let serverFailures = 0
  update({ bulk: progress })
  const stop = bulkStop?.signal ?? new AbortController().signal
  for (const id of ids) {
    if (stopAsked) break
    try {
      // The list was made at the start. A thing cut out, thrown away or deleted since is not sent.
      const item = await getItem(id)
      const waits = item !== undefined && item.state === 'active' && awaitsCutout(item)
      // A thing already in line was asked for on its own screen. A stop of this run leaves that request
      // alone and does not wait for it; the run's own request is called off and waited for, so that what
      // it had already stored is counted.
      const own = waits && !inFlight.has(id)
      if (own) bulkInHand = id
      const outcome = !waits ? 'gone' : own ? await inLine(id) : await orStopped(stop, inLine(id))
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
  bulkStop = new AbortController()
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
  bulkStop?.abort()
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
  bulkStop = null
  tail = Promise.resolve()
  bulkRun = null
  stopAsked = false
}
