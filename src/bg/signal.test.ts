import { expect, test, vi } from 'vitest'
import { onCutoutRetry, requestCutoutRetry } from './signal'

test('a retry request reaches the listener until it unsubscribes', () => {
  const listener = vi.fn()
  const stop = onCutoutRetry(listener)
  requestCutoutRetry()
  expect(listener).toHaveBeenCalledOnce()
  stop()
  requestCutoutRetry()
  expect(listener).toHaveBeenCalledOnce()
})
