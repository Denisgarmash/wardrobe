import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { img } from '../test/db'
import { createRemover, IDLE_MS, REMOVE_TIMEOUT_MS } from './remover'

class FakeWorker {
  static instances: FakeWorker[] = []
  onmessage: ((event: { data: unknown }) => void) | null = null
  onerror: (() => void) | null = null
  posted: { id: number }[] = []
  terminated = false
  constructor() {
    FakeWorker.instances.push(this)
  }
  postMessage(message: { id: number }) {
    this.posted.push(message)
  }
  terminate() {
    this.terminated = true
  }
  answer(id: number) {
    this.onmessage?.({ data: { id, bytes: new Uint8Array([9]).buffer, mime: 'image/webp' } })
  }
}

beforeEach(() => {
  FakeWorker.instances = []
  vi.stubGlobal('Worker', FakeWorker)
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

test('resolves with the worker’s answer', async () => {
  const remover = createRemover()
  const result = remover.remove(img(1))
  const worker = FakeWorker.instances[0]
  worker.answer(worker.posted[0].id)
  expect((await result).mime).toBe('image/webp')
})

test('a worker that never answers is given up on and replaced', async () => {
  const remover = createRemover()
  const stuck = remover.remove(img(1))
  const outcome = stuck.then(
    () => 'resolved',
    (e: Error) => e.message,
  )
  await vi.advanceTimersByTimeAsync(REMOVE_TIMEOUT_MS + 1)
  expect(await outcome).toBe('timeout')
  expect(FakeWorker.instances[0].terminated).toBe(true)

  const next = remover.remove(img(2))
  expect(FakeWorker.instances).toHaveLength(2)
  FakeWorker.instances[1].answer(FakeWorker.instances[1].posted[0].id)
  await expect(next).resolves.toBeDefined()
})

test('an idle worker is shut down to free the model’s memory', async () => {
  const remover = createRemover()
  const result = remover.remove(img(1))
  const worker = FakeWorker.instances[0]
  worker.answer(worker.posted[0].id)
  await result
  expect(worker.terminated).toBe(false)
  await vi.advanceTimersByTimeAsync(IDLE_MS + 1)
  expect(worker.terminated).toBe(true)
})

test('new work keeps the worker alive past the idle time', async () => {
  const remover = createRemover()
  const first = remover.remove(img(1))
  const worker = FakeWorker.instances[0]
  worker.answer(worker.posted[0].id)
  await first
  await vi.advanceTimersByTimeAsync(IDLE_MS - 1000)
  const second = remover.remove(img(2))
  await vi.advanceTimersByTimeAsync(2000)
  expect(worker.terminated).toBe(false)
  expect(FakeWorker.instances).toHaveLength(1)
  worker.answer(worker.posted[1].id)
  await second
})
