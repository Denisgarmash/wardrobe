import { strFromU8, unzipSync } from 'fflate'
import { beforeEach, expect, test } from 'vitest'
import { addItem } from '../db/items'
import { getSettings, patchSettings } from '../db/settings'
import { img, resetDb } from '../test/db'
import { exportWardrobe } from './export'
import { DATA_PATH } from './format'
import { importWardrobe } from './import'

beforeEach(async () => {
  await resetDb()
  await patchSettings({ kind: 'men', serverKey: 'secret-key', serverUrl: 'https://pc.example:1' })
})

test('a backup carries neither the server key nor its address', async () => {
  await addItem({ typeId: 'jeans' }, img(1), img(2))
  const blob = await exportWardrobe()
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()))
  const text = strFromU8(files[DATA_PATH])
  expect(text).not.toContain('secret-key')
  expect(text).not.toContain('pc.example')
  expect(JSON.parse(text).settings).toEqual({ kind: 'men', theme: 'auto' })
})

test('restoring a backup keeps the server key and address of this device', async () => {
  await addItem({ typeId: 'jeans' }, img(1), img(2))
  const blob = await exportWardrobe()
  await patchSettings({ serverKey: 'newer-key' })
  await importWardrobe(new File([blob], 'backup.zip'))
  expect(await getSettings()).toMatchObject({ serverKey: 'newer-key', serverUrl: 'https://pc.example:1' })
})
