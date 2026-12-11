import Dexie, { type Table } from 'dexie'
import type { CustomType, Item, ItemPhotos, Place, Settings } from '../domain/types'

export interface SettingsRow extends Settings {
  key: 'app'
}

export class WardrobeDb extends Dexie {
  items!: Table<Item, string>
  photos!: Table<ItemPhotos, string>
  places!: Table<Place, string>
  customTypes!: Table<CustomType, string>
  settings!: Table<SettingsRow, string>
  /** Photos of a backup being imported, held here until the whole file has been read and checked. */
  importPhotos!: Table<ItemPhotos, string>

  constructor() {
    super('wardrobe')
    this.version(1).stores({
      items: 'id, state, cutoutStatus, createdAt',
      photos: 'itemId',
      places: 'id',
      customTypes: 'id',
      settings: 'key',
    })
    this.version(2).stores({ importPhotos: 'itemId' })
    // Until here "failed" meant the phone gave up cutting out on its own. From here on it means the server
    // could not handle the photo, so the old marks are cleared and those things wait for the server.
    this.version(3).upgrade((tx) => tx.table('items').where('cutoutStatus').equals('failed').modify({ cutoutStatus: 'pending' }))
  }
}

export const db = new WardrobeDb()

/** The device has no room left for the write. */
export class StorageFullError extends Error {
  constructor() {
    super('storage-full')
    this.name = 'StorageFullError'
  }
}

function isQuotaError(e: unknown): boolean {
  const err = e as { name?: string; inner?: { name?: string } } | undefined
  return err?.name === 'QuotaExceededError' || err?.inner?.name === 'QuotaExceededError'
}

/** Runs a write and turns the browser's quota error into StorageFullError. */
export async function write<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (e) {
    if (isQuotaError(e)) throw new StorageFullError()
    throw e
  }
}
