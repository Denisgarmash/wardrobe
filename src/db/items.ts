import type { CutoutStatus, Item, ItemPhotos, StoredImage } from '../domain/types'
import { db, write } from './db'
import { getSettings, patchSettings, touchChange } from './settings'

export type NewItem = Pick<Item, 'typeId'> &
  Partial<Pick<Item, 'purpose' | 'colour' | 'size' | 'seasons' | 'placeId' | 'comment'>>

export type ItemPatch = Partial<NewItem> & { showOriginal?: boolean }

const RECENT_TYPES = 6

function withoutUndefined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T
}

export function addItem(input: NewItem, photo: StoredImage, thumb: StoredImage): Promise<Item> {
  return write(() =>
    db.transaction('rw', db.items, db.photos, db.settings, async () => {
      const settings = await getSettings()
      const now = Date.now()
      const item: Item = withoutUndefined({
        ...input,
        id: crypto.randomUUID(),
        seasons: input.seasons ?? [],
        state: 'active',
        cutoutStatus: settings.bgRemoval ? 'pending' : 'none',
        showOriginal: false,
        createdAt: now,
        updatedAt: now,
      })
      await db.items.add(item)
      await db.photos.add({ itemId: item.id, photo, thumb })
      await patchSettings({
        recentTypeIds: [item.typeId, ...settings.recentTypeIds.filter((id) => id !== item.typeId)].slice(
          0,
          RECENT_TYPES,
        ),
        lastPlaceId: item.placeId,
        lastPurpose: item.purpose,
        lastChangeAt: now,
        unsavedSince: settings.unsavedSince ?? now,
      })
      return item
    }),
  )
}

async function change(id: string, apply: (item: Item) => Item): Promise<void> {
  await write(() =>
    db.transaction('rw', db.items, db.settings, async () => {
      const item = await db.items.get(id)
      if (!item) return
      await db.items.put(withoutUndefined({ ...apply(item), updatedAt: Date.now() }))
      await touchChange()
    }),
  )
}

export function updateItem(id: string, patch: ItemPatch): Promise<void> {
  return change(id, (item) => ({ ...item, ...patch }))
}

export function discardItem(id: string): Promise<void> {
  return change(id, (item) => ({ ...item, state: 'discarded', discardedAt: Date.now() }))
}

export function restoreItem(id: string): Promise<void> {
  return change(id, (item) => ({ ...item, state: 'active', discardedAt: undefined }))
}

export function deleteItemForever(id: string): Promise<void> {
  return db.transaction('rw', db.items, db.photos, db.settings, async () => {
    await db.items.delete(id)
    await db.photos.delete(id)
    await touchChange()
  })
}

/** Newest first. */
export async function listItems(state: 'active' | 'discarded'): Promise<Item[]> {
  const items = await db.items.where('state').equals(state).toArray()
  return items.sort((a, b) => b.createdAt - a.createdAt)
}

export function getItem(id: string): Promise<Item | undefined> {
  return db.items.get(id)
}

export function getPhotos(itemId: string): Promise<ItemPhotos | undefined> {
  return db.photos.get(itemId)
}

/** The picture for the grid: the cut-out when there is one and the original is not asked for. */
export async function getThumb(itemId: string): Promise<StoredImage | undefined> {
  const [item, photos] = await Promise.all([db.items.get(itemId), db.photos.get(itemId)])
  if (!photos) return undefined
  if (photos.cutoutThumb && !item?.showOriginal) return photos.cutoutThumb
  return photos.thumb
}

/** Stores a finished cut-out. Does nothing when the thing was deleted meanwhile. */
export function setCutout(itemId: string, cutout: StoredImage, cutoutThumb: StoredImage): Promise<void> {
  return write(() =>
    db.transaction('rw', db.items, db.photos, async () => {
      const photos = await db.photos.get(itemId)
      if (!photos) return
      await db.photos.put({ ...photos, cutout, cutoutThumb })
      await db.items.update(itemId, { cutoutStatus: 'done' })
    }),
  )
}

export async function setCutoutStatus(itemId: string, status: CutoutStatus): Promise<void> {
  await db.items.update(itemId, { cutoutStatus: status })
}

/** Oldest first. */
export async function listPendingCutouts(): Promise<Item[]> {
  const items = await db.items.where('cutoutStatus').equals('pending').toArray()
  return items.sort((a, b) => a.createdAt - b.createdAt)
}

export function countPendingCutouts(): Promise<number> {
  return db.items.where('cutoutStatus').equals('pending').count()
}

/** Gives up on the cut-outs that are waiting: those things keep their original photo. */
export async function clearPendingCutouts(): Promise<void> {
  await db.items.where('cutoutStatus').equals('pending').modify({ cutoutStatus: 'none' })
}

export const MAX_CUTOUT_ATTEMPTS = 3

/**
 * Counts a failed cut-out against the things themselves. Only for failures that look like the photo
 * fault: when everything fails (no network, no model) the attempts are not counted.
 */
export async function countCutoutAttempts(itemIds: string[]): Promise<void> {
  await db.items.where('id').anyOf(itemIds).modify((item) => {
    item.cutoutAttempts = (item.cutoutAttempts ?? 0) + 1
  })
}

/** Puts failed cut-outs back in line for one more try, except those that have failed too often. */
export async function retryFailedCutouts(): Promise<void> {
  await db.items
    .where('cutoutStatus')
    .equals('failed')
    .filter((item) => (item.cutoutAttempts ?? 0) < MAX_CUTOUT_ATTEMPTS)
    .modify({ cutoutStatus: 'pending' })
}

/** Puts one thing in line for a cut-out, with a clean record: for a request made by hand. */
export async function requestCutout(itemId: string): Promise<void> {
  await write(() => db.items.update(itemId, { cutoutStatus: 'pending', cutoutAttempts: 0 }))
}
