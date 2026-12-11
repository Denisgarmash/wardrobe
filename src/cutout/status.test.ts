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
  await refreshServerStatus({ fresh: true })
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
  // Two screens opening at the same moment share one question.
  await vi.waitFor(() => expect(getServerStatus()).toBe('on'))
  expect(check).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(30_000)
  await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(2))
  stopFirst()
  stopFirst()
  vi.advanceTimersByTime(30_000)
  await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(3))
  stopSecond()
  vi.advanceTimersByTime(120_000)
  await new Promise((done) => setTimeout(done, 20))
  expect(check).toHaveBeenCalledTimes(3)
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

test('questions asked while one is on its way share its answer', async () => {
  await patchSettings({ serverKey: 'k' })
  let answer: (state: 'on') => void = () => {}
  check.mockImplementation(() => new Promise((resolve) => (answer = resolve)))
  const all = [refreshServerStatus(), refreshServerStatus(), refreshServerStatus()]
  await vi.waitFor(() => expect(check).toHaveBeenCalled())
  await new Promise((done) => setTimeout(done, 20))
  expect(check).toHaveBeenCalledTimes(1)
  answer('on')
  expect(await Promise.all(all)).toEqual(['on', 'on', 'on'])
})

test('a question about a changed key or address is not answered with the old one', async () => {
  await patchSettings({ serverKey: 'old' })
  const answers: Array<(state: 'on' | 'key') => void> = []
  check.mockImplementation(() => new Promise((resolve) => answers.push(resolve)))
  const first = refreshServerStatus()
  await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(1))
  await patchSettings({ serverKey: 'new' })
  const second = refreshServerStatus({ fresh: true })
  await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(2))
  expect(check).toHaveBeenLastCalledWith(undefined, 'new')
  answers[1]('on')
  answers[0]('key')
  await Promise.all([first, second])
  expect(getServerStatus()).toBe('on')
})

test('whoever waited for a question that a newer one overtook gets the newer answer', async () => {
  await patchSettings({ serverKey: 'old' })
  const answers: Array<(state: 'on' | 'off') => void> = []
  check.mockImplementation(() => new Promise((resolve) => answers.push(resolve)))
  const first = refreshServerStatus()
  await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(1))
  const second = refreshServerStatus({ fresh: true })
  await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(2))
  // The old question is answered first, while the new one is still on its way.
  answers[0]('off')
  await new Promise((done) => setTimeout(done, 20))
  answers[1]('on')
  expect(await first).toBe('on')
  expect(await second).toBe('on')
  expect(getServerStatus()).toBe('on')
})
