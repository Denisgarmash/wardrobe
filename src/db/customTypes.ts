import { OTHER_TYPE_ID } from '../domain/catalog'
import type { CustomType } from '../domain/types'
import { db } from './db'
import { namedList } from './named'
import { touchChange } from './settings'

const customTypes = namedList<CustomType>(
  () => db.customTypes,
  () => `own:${crypto.randomUUID()}`,
)

/** By name. */
export const listCustomTypes = customTypes.list
/** Returns the existing type when one has the same name. */
export const addCustomType = customTypes.add
export const renameCustomType = customTypes.rename

/** Deletes the own type and moves its things to the built-in "other". */
export function deleteCustomType(id: string): Promise<void> {
  return db.transaction('rw', db.customTypes, db.items, db.settings, async () => {
    await db.items.filter((item) => item.typeId === id).modify({ typeId: OTHER_TYPE_ID })
    await db.customTypes.delete(id)
    await touchChange()
  })
}

export function countItemsOfType(id: string): Promise<number> {
  return db.items.filter((item) => item.typeId === id).count()
}
