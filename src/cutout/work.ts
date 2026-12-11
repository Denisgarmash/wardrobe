import { getPhotos, listWithoutCutout, setCutout, setCutoutStatus } from '../db/items'
import { getSettings } from '../db/settings'
import type { StoredImage } from '../domain/types'
import { imageToStored, PHOTO_SIDE, THUMB_SIDE } from '../media/compress'
import { cutOut, CutoutError, type CutoutErrorCode } from './client'

export interface BulkState {
  running: boolean
  total: number
  done: number
  /** Photos the server could not handle. */
  failed: number
  /** Why the run ended early, when the server or the key let it down. */
  error?: CutoutErrorCode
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
const inFlight = new Map<string, Promise<void>>()
let tail: Promise<unknown> = Promise.resolve()
let bulkRun: Promise<void> | null = null
let stopAsked = false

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

async function make(id: string): Promise<void> {
  const photos = await getPhotos(id)
  // Deleted meanwhile, or never there.
  if (!photos) return
  const { serverKey, serverUrl } = await getSettings()
  if (!serverKey) throw new CutoutError('key')
  try {
    const png = await cutOut(serverUrl, serverKey, photos.photo)
    let stored: { cutout: StoredImage; thumb: StoredImage }
    try {
      stored = await media.finish(png)
    } catch {
      throw new CutoutError('server')
    }
    await setCutout(id, stored.cutout, stored.thumb)
  } catch (e) {
    // Only a photo the server could not handle is marked. A server that is off says nothing about the photo.
    if (e instanceof CutoutError && e.code === 'photo') await setCutoutStatus(id, 'failed').catch(() => {})
    throw e
  }
}

/**
 * Makes the cut-out of one thing on the server and stores it. One photo is on its way at a time; asking
 * again for a thing that is already in line joins the same request. Throws CutoutError when it fails:
 * the original photo is then untouched.
 */
export function cutOutItem(id: string): Promise<void> {
  const existing = inFlight.get(id)
  if (existing) return existing
  setBusy(id, true)
  const run = tail
    .then(() => make(id))
    .finally(() => {
      inFlight.delete(id)
      setBusy(id, false)
    })
  tail = run.catch(() => {})
  inFlight.set(id, run)
  return run
}

async function bulk(): Promise<void> {
  const ids = (await listWithoutCutout()).map((item) => item.id)
  let progress: BulkState = { running: true, total: ids.length, done: 0, failed: 0 }
  update({ bulk: progress })
  for (const id of ids) {
    if (stopAsked) {
      progress = { ...progress, stopped: true }
      break
    }
    try {
      await cutOutItem(id)
      progress = { ...progress, done: progress.done + 1 }
    } catch (e) {
      const code = e instanceof CutoutError ? e.code : 'server'
      if (code !== 'photo') {
        // The server or the key: the next photo would fail the same way.
        progress = { ...progress, error: code }
        break
      }
      progress = { ...progress, failed: progress.failed + 1 }
    }
    update({ bulk: progress })
  }
  update({ bulk: { ...progress, running: false } })
}

/** Cuts out every active thing that has no cut-out yet, oldest first. Does nothing while a run is on. */
export function startBulk(): void {
  if (bulkRun) return
  stopAsked = false
  update({ bulk: { running: true, total: 0, done: 0, failed: 0 } })
  bulkRun = bulk()
    .catch(() => update({ bulk: { ...(state.bulk ?? { total: 0, done: 0, failed: 0 }), running: false, error: 'server' } }))
    .finally(() => {
      bulkRun = null
    })
}

/** Ends the run after the photo in hand. */
export function stopBulk(): void {
  if (bulkRun) stopAsked = true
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
  tail = Promise.resolve()
  bulkRun = null
  stopAsked = false
}
