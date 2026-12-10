import { BUILT_IN_TYPES, OTHER_TYPE_ID } from '../domain/catalog'
import { sameName } from '../domain/names'
import { uk } from '../i18n/uk'
import type { CustomType } from '../domain/types'
import { db } from './db'
import { namedList } from './named'
import { touchChange } from './settings'

const customTypes = namedList<CustomType>(
  () => db.customTypes,
  () => `own:${crypto.randomUUID()}`,
)

const builtInNames: Record<string, string> = uk.types

function builtInByName(name: string): { id: string; name: string } | undefined {
  const type = BUILT_IN_TYPES.find((t) => sameName(builtInNames[t.id] ?? '', name))
  return type && { id: type.id, name: builtInNames[type.id] }
}

/** By name. */
export const listCustomTypes = customTypes.list
/**
 * Returns the existing type when one has the same name. A name that a built-in type already has gives
 * that built-in type (its id does not start with `own:`) and stores nothing.
 */
export async function addCustomType(name: string): Promise<CustomType> {
  // An own type that already has the name wins: it may have been made before built-in names were reserved.
  const own = (await customTypes.list()).find((t) => sameName(t.name, name))
  if (own) return own
  const builtIn = builtInByName(name)
  if (builtIn) return { ...builtIn, createdAt: 0 }
  return customTypes.add(name)
}

/** Rejects with Error('duplicate-name') when another own type or a built-in one has the name. */
export async function renameCustomType(id: string, name: string): Promise<void> {
  const current = (await customTypes.list()).find((t) => t.id === id)
  // Changing only the case of its own name is always allowed.
  if (builtInByName(name) && !(current && sameName(current.name, name))) throw new Error('duplicate-name')
  return customTypes.rename(id, name)
}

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
