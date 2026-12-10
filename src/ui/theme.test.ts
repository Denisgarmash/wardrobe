import { expect, test } from 'vitest'
import { resolveTheme } from './theme'

test('auto follows the system', () => {
  expect(resolveTheme('auto', true)).toBe('dark')
  expect(resolveTheme('auto', false)).toBe('light')
})

test('an explicit choice wins over the system', () => {
  expect(resolveTheme('light', true)).toBe('light')
  expect(resolveTheme('dark', false)).toBe('dark')
})
