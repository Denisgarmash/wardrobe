import { expect, test } from 'vitest'
import { staleBgCaches } from './cleanCaches'

test('caches of an older background-removal version are stale; the current ones and other caches are not', () => {
  const names = ['bg-model', 'bg-engine', 'bg-model-1.6.0', 'bg-model-1.7.0', 'bg-engine-1.7.0', 'workbox-precache-v2-x']
  expect(staleBgCaches(names, '1.7.0')).toEqual(['bg-model', 'bg-engine', 'bg-model-1.6.0'])
})
