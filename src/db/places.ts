import type { Place } from '../domain/types'
import { db } from './db'
import { namedList } from './named'
import { touchChange } from './settings'

const places = namedList<Place>(
  () => db.places,
  () => crypto.randomUUID(),
)

/** By name. */
export const listPlaces = places.list
/** Returns the existing place when one has the same name. */
export const addPlace = places.add
export const renamePlace = places.rename

/** Deletes the place and clears it from its things; the things stay. */
export function deletePlace(id: string): Promise<void> {
  return db.transaction('rw', db.places, db.items, db.settings, async () => {
    await db.items.filter((item) => item.placeId === id).modify((item) => {
      delete item.placeId
    })
    await db.places.delete(id)
    await touchChange()
  })
}

export function countItemsInPlace(id: string): Promise<number> {
  return db.items.filter((item) => item.placeId === id).count()
}
