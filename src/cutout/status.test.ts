import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { patchSettings } from '../db/settings'
import { resetDb } from '../test/db'
import { checkServer } from './client'
import {
  getServerStatus,
  refreshServerStatus,
  resetServerStatus,
  subscribeServerStatus,
  watchServerStatus,
} from './status'

vi.mock('./client', async (original) => ({
  ...(await original<typeof import('./client')>()),
  checkServer: vi.fn(),
}))

const check = vi.mocked(checkServer)

beforeEach(async () => {
  await resetDb()
  resetServerStatus()
  check.mockReset()
})

afterEach(() => {
  vi.useRealTimers()
})

test('before the first check nothing is known', () => {
  expect(getServerStatus()).toBe('unknown')
})

test('without a key the server is not asked at all', async () => {
  expect(await refreshServerStatus()).toBe('unset')
  expect(getServerStatus()).toBe('unset')
  expect(check).not.toHaveBeenCalled()
})

test('with a key the server is asked, at the saved address', async () => {
  await patchSettings({ serverKey: 'k', serverUrl: 'https://pc.example:1' })
  check.mockResolvedValue('on')
  expect(await refreshServerStatus()).toBe('on')
  expect(check).toHaveBeenCalledWith('https://pc.example:1', 'k')
  check.mockResolvedValue('key')
  expect(await refreshServerStatus()).toBe('key')
})

test('listeners hear about a change and only about a change', async () => {
  await patchSettings({ serverKey: 'k' })
  const heard: string[] = []
  const stop = subscribeServerStatus(() => heard.push(getServerStatus()))
  check.mockResolvedValue('off')
  await refreshServerStatus()
  await refreshServerStatus()
  check.mockResolvedValue('on')
  await refreshServerStatus()
  stop()
  check.mockResolvedValue('off')
  await refreshServerStatus()
  expect(heard).toEqual(['off', 'on'])
})

test('a slow old answer does not overwrite a newer one', async () => {
  await patchSettings({ serverKey: 'k' })
  let finishOld: (status: 'on') => void = () => {}
  check.mockImplementationOnce(() => new Promise((resolve) => (finishOld = resolve)))
  const old = refreshServerStatus()
  await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(1))
  check.mockResolvedValueOnce('off')
  await refreshServerStatus()
  finishOld('on')
  await old
  expect(getServerStatus()).toBe('off')
})

test('while a screen watches, the server is asked again every 30 seconds; after it leaves, no more', async () => {
  await patchSettings({ serverKey: 'k' })
  check.mockResolvedValue('on')
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const stopFirst = watchServerStatus()
  const stopSecond = watchServerStatus()
  // Each screen asks once as it opens.
  await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(2))
  vi.advanceTimersByTime(30_000)
  await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(3))
  stopFirst()
  stopFirst()
  vi.advanceTimersByTime(30_000)
  await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(4))
  stopSecond()
  vi.advanceTimersByTime(120_000)
  await new Promise((done) => setTimeout(done, 20))
  expect(check).toHaveBeenCalledTimes(4)
})

test('a hidden app does not ask', async () => {
  await patchSettings({ serverKey: 'k' })
  check.mockResolvedValue('on')
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const stop = watchServerStatus()
  await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(1))
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  vi.advanceTimersByTime(60_000)
  await new Promise((done) => setTimeout(done, 20))
  expect(check).toHaveBeenCalledTimes(1)
  visibility.mockReturnValue('visible')
  document.dispatchEvent(new Event('visibilitychange'))
  await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(2))
  stop()
})
