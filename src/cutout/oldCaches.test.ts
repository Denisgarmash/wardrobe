import { afterEach, expect, test, vi } from 'vitest'
import { oldModelCaches, removeOldModelLeftovers } from './oldCaches'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

test('the caches of the model that used to run on the phone are found, others are left', () => {
  expect(
    oldModelCaches(['bg-engine-1.7.0-1.21.0', 'bg-model-1.7.0-1.21.0', 'bg-engine', 'workbox-precache-v2-x', 'my-bg-model']),
  ).toEqual(['bg-engine-1.7.0-1.21.0', 'bg-model-1.7.0-1.21.0', 'bg-engine'])
})

test('at start the old model caches and its crash note are removed', async () => {
  const deleted: string[] = []
  vi.stubGlobal('caches', {
    keys: async () => ['bg-model-1', 'workbox-precache-v2-x'],
    delete: async (name: string) => deleted.push(name),
  })
  localStorage.setItem('wardrobe.cutting', 'some-id')
  localStorage.setItem('wardrobe.theme', 'dark')
  await removeOldModelLeftovers()
  expect(deleted).toEqual(['bg-model-1'])
  expect(localStorage.getItem('wardrobe.cutting')).toBeNull()
  expect(localStorage.getItem('wardrobe.theme')).toBe('dark')
})

test('a browser without caches, or one that refuses, does not break the start', async () => {
  vi.stubGlobal('caches', undefined)
  await expect(removeOldModelLeftovers()).resolves.toBeUndefined()
  vi.stubGlobal('caches', {
    keys: async () => {
      throw new Error('denied')
    },
  })
  await expect(removeOldModelLeftovers()).resolves.toBeUndefined()
})
