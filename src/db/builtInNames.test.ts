import { beforeEach, expect, test } from 'vitest'
import { resetDb } from '../test/db'
import { db } from './db'
import { addCustomType, listCustomTypes, renameCustomType } from './customTypes'

beforeEach(resetDb)

test('an own type named like a built-in one is that built-in type', async () => {
  const type = await addCustomType('  худі ')
  expect(type.id).toBe('hoodie')
  expect(await listCustomTypes()).toEqual([])
})

test('an own type cannot be renamed to a built-in name', async () => {
  const own = await addCustomType('Припинда')
  await expect(renameCustomType(own.id, 'Худі')).rejects.toThrow('duplicate-name')
  expect((await listCustomTypes())[0].name).toBe('Припинда')
})

test('an own type that already carries a built-in name keeps working', async () => {
  // Made before built-in names were reserved.
  await db.customTypes.add({ id: 'own:old', name: 'Худі', createdAt: 1 })
  expect((await addCustomType('худі')).id).toBe('own:old')
  await renameCustomType('own:old', 'ХУДІ')
  expect((await listCustomTypes())[0].name).toBe('ХУДІ')
})
