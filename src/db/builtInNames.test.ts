import { beforeEach, expect, test } from 'vitest'
import { resetDb } from '../test/db'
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
