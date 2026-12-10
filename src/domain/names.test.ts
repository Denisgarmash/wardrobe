import { expect, test } from 'vitest'
import { normaliseName, sameName } from './names'

test('normaliseName trims and collapses spaces', () => {
  expect(normaliseName('  Шафа   в спальні ')).toBe('Шафа в спальні')
  expect(normaliseName('   ')).toBe('')
})

test('sameName ignores case and spaces', () => {
  expect(sameName('шафа', ' ШАФА ')).toBe(true)
  expect(sameName('шафа', 'комод')).toBe(false)
})
