import type { Backdrop, CutoutStatus, Item, ItemPhotos, StoredImage } from '../domain/types'
import { db, write } from './db'
import { getSettings, patchSettings, touchChange } from './settings'

export type NewItem = Pick<Item, 'typeId'> &
  Partial<Pick<Item, 'purpose' | 'colour' | 'size' | 'seasons' | 'placeId' | 'comment'>>

export type ItemPatch = Partial<NewItem> & { showOriginal?: boolean; backdrop?: Backdrop }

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
        // With a server to ask, the thing waits for its cut-out. Without one there is nothing to wait for.
        cutoutStatus: settings.serverKey ? 'pending' : 'none',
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
export function setCutout(itemId: string, cutout: StoredImage, cutoutThumb: StoredImage): Promise<boolean> {
  return write(() =>
    db.transaction('rw', db.items, db.photos, async () => {
      const photos = await db.photos.get(itemId)
      if (!photos) return false
      await db.photos.put({ ...photos, cutout, cutoutThumb })
      await db.items.update(itemId, { cutoutStatus: 'done' })
      return true
    }),
  )
}

export async function setCutoutStatus(itemId: string, status: CutoutStatus): Promise<void> {
  await db.items.update(itemId, { cutoutStatus: status })
}

/** True for a thing "cut out all" should take: no cut-out yet, and the server has not refused its photo. */
export function awaitsCutout(item: Item): boolean {
  return item.cutoutStatus !== 'done' && item.cutoutStatus !== 'failed'
}

/**
 * The active things that wait for a cut-out, oldest first. The ones whose photo the server could not
 * handle are left out: they are tried again from their own screen.
 */
export async function listWithoutCutout(): Promise<Item[]> {
  const items = await db.items.where('state').equals('active').toArray()
  return items.filter(awaitsCutout).sort((a, b) => a.createdAt - b.createdAt)
}
