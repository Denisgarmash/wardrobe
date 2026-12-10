import { renderHook } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import { img } from '../test/db'
import { useImageUrl } from './useImageUrl'

afterEach(() => vi.useRealTimers())

test('the address of a picture stays valid while it is shown and is released afterwards', () => {
  vi.useFakeTimers()
  const revoke = vi.spyOn(URL, 'revokeObjectURL')
  const { result, unmount } = renderHook(() => useImageUrl(img(1)), { wrapper: StrictMode, initialProps: undefined })
  expect(result.current).toBeTypeOf('string')
  vi.advanceTimersByTime(10_000)
  expect(revoke).not.toHaveBeenCalled()
  unmount()
  vi.advanceTimersByTime(10_000)
  expect(revoke).toHaveBeenCalledWith(result.current)
})
