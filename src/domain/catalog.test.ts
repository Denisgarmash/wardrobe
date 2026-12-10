import { expect, test } from 'vitest'
import { uk } from '../i18n/uk'
import { BUILT_IN_TYPES, COLOURS, GROUP_ORDER, OTHER_TYPE_ID, SEASONS, typesFor } from './catalog'

test('dresses are offered for women only', () => {
  expect(typesFor('men').some((t) => t.group === 'dresses')).toBe(false)
  expect(typesFor('women').some((t) => t.group === 'dresses')).toBe(true)
})

test('both kinds have shoes, jewellery and "other"', () => {
  for (const kind of ['men', 'women'] as const) {
    expect(typesFor(kind).some((t) => t.group === 'shoes')).toBe(true)
    expect(typesFor(kind).some((t) => t.group === 'jewellery')).toBe(true)
    expect(typesFor(kind).some((t) => t.id === OTHER_TYPE_ID)).toBe(true)
  }
})

test('type ids are unique and every type, group and colour has a name', () => {
  expect(new Set(BUILT_IN_TYPES.map((t) => t.id)).size).toBe(BUILT_IN_TYPES.length)
  expect(BUILT_IN_TYPES.every((t) => t.id in uk.types)).toBe(true)
  expect(GROUP_ORDER.every((g) => g in uk.groups)).toBe(true)
  expect(COLOURS.every((c) => c.id in uk.colours)).toBe(true)
  expect(SEASONS.every((s) => s in uk.seasons)).toBe(true)
})

test('there are twelve colours and four seasons', () => {
  expect(COLOURS).toHaveLength(12)
  expect(SEASONS).toEqual(['winter', 'spring', 'summer', 'autumn'])
})

test('every built-in type belongs to a listed group, none to "own"', () => {
  expect(BUILT_IN_TYPES.every((t) => GROUP_ORDER.includes(t.group))).toBe(true)
  expect(BUILT_IN_TYPES.some((t) => t.group === 'own')).toBe(false)
  expect(GROUP_ORDER.at(-1)).toBe('own')
})
