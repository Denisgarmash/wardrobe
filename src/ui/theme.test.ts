import { expect, test } from 'vitest'
import { applyTheme, resolveTheme, storedTheme } from './theme'

test('auto follows the system', () => {
  expect(resolveTheme('auto', true)).toBe('dark')
  expect(resolveTheme('auto', false)).toBe('light')
})

test('an explicit choice wins over the system', () => {
  expect(resolveTheme('light', true)).toBe('light')
  expect(resolveTheme('dark', false)).toBe('dark')
})

test('the chosen theme is remembered for the next launch, before the database is read', () => {
  applyTheme('dark')
  expect(storedTheme()).toBe('dark')
  applyTheme('light')
  expect(storedTheme()).toBe('light')
})

test('an unknown remembered theme means "auto"', () => {
  localStorage.setItem('wardrobe.theme', 'pink')
  expect(storedTheme()).toBe('auto')
  localStorage.removeItem('wardrobe.theme')
  expect(storedTheme()).toBe('auto')
})
