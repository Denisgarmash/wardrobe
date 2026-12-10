import type { Table } from 'dexie'
import { normaliseName, sameName } from '../domain/names'
import { db, write } from './db'
import { touchChange } from './settings'

interface Named {
  id: string
  name: string
  createdAt: number
}

/** The shared behaviour of the two user-kept name lists: places and own types. */
export function namedList<T extends Named>(table: () => Table<T, string>, newId: () => string) {
  async function list(): Promise<T[]> {
    const rows = await table().toArray()
    return rows.sort((a, b) => a.name.localeCompare(b.name, 'uk'))
  }

  function add(name: string): Promise<T> {
    return write(() =>
      db.transaction('rw', table(), db.settings, async () => {
        const clean = normaliseName(name)
        if (!clean) throw new Error('empty-name')
        const existing = (await table().toArray()).find((row) => sameName(row.name, clean))
        if (existing) return existing
        const row = { id: newId(), name: clean, createdAt: Date.now() } as T
        await table().add(row)
        await touchChange()
        return row
      }),
    )
  }

  function rename(id: string, name: string): Promise<void> {
    return write(() =>
      db.transaction('rw', table(), db.settings, async () => {
        const clean = normaliseName(name)
        if (!clean) throw new Error('empty-name')
        const rows = await table().toArray()
        if (rows.some((row) => row.id !== id && sameName(row.name, clean))) throw new Error('duplicate-name')
        const row = rows.find((r) => r.id === id)
        if (!row) return
        await table().put({ ...row, name: clean })
        await touchChange()
      }),
    )
  }

  return { list, add, rename }
}
