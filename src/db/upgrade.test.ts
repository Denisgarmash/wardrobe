import Dexie from 'dexie'
import { expect, test } from 'vitest'
import { db } from './db'
import { listWithoutCutout } from './items'

test('things the old on-device cut-out gave up on wait for the server after the update', async () => {
  db.close()
  await db.delete()
  // The database as the version before the server left it.
  const old = new Dexie('wardrobe')
  old.version(1).stores({ items: 'id, state, cutoutStatus, createdAt', photos: 'itemId', places: 'id', customTypes: 'id', settings: 'key' })
  old.version(2).stores({ importPhotos: 'itemId' })
  await old.open()
  const base = { typeId: 'jeans', state: 'active', updatedAt: 1 }
  await old.table('items').bulkAdd([
    { ...base, id: 'gave-up', createdAt: 1, cutoutStatus: 'failed', cutoutAttempts: 3 },
    { ...base, id: 'waiting', createdAt: 2, cutoutStatus: 'pending' },
    { ...base, id: 'has-one', createdAt: 3, cutoutStatus: 'done' },
    { ...base, id: 'never', createdAt: 4, cutoutStatus: 'none' },
  ])
  await old
    .table('settings')
    .put({ key: 'app', kind: 'men', theme: 'dark', bgRemoval: true, bgModelConsent: true, cutoutDeaths: 2, bgAutoDisabled: true })
  old.close()

  await db.open()
  expect((await db.items.get('gave-up'))?.cutoutStatus).toBe('pending')
  expect((await db.items.get('has-one'))?.cutoutStatus).toBe('done')
  expect((await db.items.get('never'))?.cutoutStatus).toBe('none')
  expect((await listWithoutCutout()).map((item) => item.id)).toEqual(['gave-up', 'waiting', 'never'])
  // What the old version kept in settings is still there and harms nothing.
  expect(await db.settings.get('app')).toMatchObject({ kind: 'men', theme: 'dark' })
})
