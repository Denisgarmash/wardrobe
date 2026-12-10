import { beforeEach, expect, test } from 'vitest'
import { OTHER_TYPE_ID } from '../domain/catalog'
import { img, resetDb } from '../test/db'
import { addCustomType, deleteCustomType, listCustomTypes, renameCustomType } from './customTypes'
import { addItem, getItem } from './items'
import { addPlace, deletePlace, listPlaces, renamePlace } from './places'

beforeEach(resetDb)

test('addPlace stores a normalised name and lists by name', async () => {
  await addPlace('  Шафа   в спальні ')
  await addPlace('Балкон')
  expect((await listPlaces()).map((p) => p.name)).toEqual(['Балкон', 'Шафа в спальні'])
})

test('addPlace returns the existing place for a same name', async () => {
  const first = await addPlace('Шафа')
  const second = await addPlace(' шафа ')
  expect(second.id).toBe(first.id)
  expect(await listPlaces()).toHaveLength(1)
})

test('addPlace rejects an empty name', async () => {
  await expect(addPlace('   ')).rejects.toThrow('empty-name')
  expect(await listPlaces()).toHaveLength(0)
})

test('renamePlace renames, and rejects empty and duplicate names', async () => {
  const a = await addPlace('Шафа')
  const b = await addPlace('Комод')
  await renamePlace(a.id, 'Шафа велика')
  expect((await listPlaces()).map((p) => p.name)).toEqual(['Комод', 'Шафа велика'])
  await expect(renamePlace(b.id, ' шафа ВЕЛИКА')).rejects.toThrow('duplicate-name')
  await expect(renamePlace(b.id, ' ')).rejects.toThrow('empty-name')
  await renamePlace(b.id, 'комод')
  expect((await listPlaces()).map((p) => p.name)).toEqual(['комод', 'Шафа велика'])
})

test('deletePlace clears it from items, items stay', async () => {
  const place = await addPlace('Шафа')
  const item = await addItem({ typeId: 'a', placeId: place.id }, img(1), img(2))
  await deletePlace(place.id)
  const stored = await getItem(item.id)
  expect(stored).toBeDefined()
  expect(stored?.placeId).toBeUndefined()
  expect(await listPlaces()).toHaveLength(0)
})

test('own types: add gives an "own:" id, same name returns the existing one', async () => {
  const first = await addCustomType('Припинда')
  expect(first.id.startsWith('own:')).toBe(true)
  const second = await addCustomType(' припинда')
  expect(second.id).toBe(first.id)
  await expect(addCustomType('')).rejects.toThrow('empty-name')
  expect(await listCustomTypes()).toHaveLength(1)
})

test('renameCustomType rejects a duplicate name', async () => {
  const a = await addCustomType('Припинда')
  await addCustomType('Термо')
  await expect(renameCustomType(a.id, 'термо')).rejects.toThrow('duplicate-name')
})

test('deleteCustomType moves items to other', async () => {
  const type = await addCustomType('Припинда')
  const item = await addItem({ typeId: type.id }, img(1), img(2))
  await deleteCustomType(type.id)
  expect((await getItem(item.id))?.typeId).toBe(OTHER_TYPE_ID)
  expect(await listCustomTypes()).toHaveLength(0)
})
