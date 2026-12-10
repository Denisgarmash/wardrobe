import { afterEach, expect, test, vi } from 'vitest'
import { ensurePersistent } from './persist'

afterEach(() => {
  vi.unstubAllGlobals()
})

function stubStorage(persisted: boolean) {
  const persist = vi.fn().mockResolvedValue(true)
  vi.stubGlobal('navigator', { storage: { persisted: vi.fn().mockResolvedValue(persisted), persist } })
  return persist
}

test('asks the browser to keep the data when it is not kept yet', async () => {
  const persist = stubStorage(false)
  await ensurePersistent()
  expect(persist).toHaveBeenCalledOnce()
})

test('does not ask again once the data is kept', async () => {
  const persist = stubStorage(true)
  await ensurePersistent()
  expect(persist).not.toHaveBeenCalled()
})

test('a browser without the API, or one that throws, is not a problem', async () => {
  vi.stubGlobal('navigator', {})
  await expect(ensurePersistent()).resolves.toBeUndefined()
  vi.stubGlobal('navigator', { storage: { persisted: () => Promise.reject(new Error('no')) } })
  await expect(ensurePersistent()).resolves.toBeUndefined()
})
