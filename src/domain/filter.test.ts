import { expect, test } from 'vitest'
import { filterItems, isEmptyFilter, type FilterContext } from './filter'
import type { Item } from './types'

function item(id: string, over: Partial<Item> = {}): Item {
  return {
    id,
    typeId: 'jeans',
    seasons: [],
    state: 'active',
    cutoutStatus: 'none',
    showOriginal: false,
    createdAt: 0,
    updatedAt: 0,
    ...over,
  }
}

const ctx: FilterContext = {
  typeName: (id) => ({ jeans: 'Джинси', coat: 'Пальто' })[id] ?? id,
  placeName: (id) => ({ p1: 'Шафа в спальні', p2: 'Балкон' })[id],
}

const items = [
  item('1', { typeId: 'coat', seasons: ['winter', 'autumn'], placeId: 'p1', purpose: 'out', colour: 'blue' }),
  item('2', { typeId: 'jeans', seasons: ['summer'], placeId: 'p2', purpose: 'home', comment: 'Улюблені, з діркою' }),
  item('3', { typeId: 'coat', seasons: ['summer'], colour: 'red' }),
  item('4', { typeId: 'jeans' }),
]

const ids = (list: Item[]) => list.map((i) => i.id)

test('empty filter returns everything', () => {
  expect(ids(filterItems(items, {}, ctx))).toEqual(['1', '2', '3', '4'])
  expect(ids(filterItems(items, { text: '  ', typeIds: [], seasons: [] }, ctx))).toEqual(['1', '2', '3', '4'])
})

test('type and season combine with AND', () => {
  expect(ids(filterItems(items, { typeIds: ['coat'], seasons: ['summer'] }, ctx))).toEqual(['3'])
})

test('two seasons combine with OR', () => {
  expect(ids(filterItems(items, { seasons: ['winter', 'summer'] }, ctx))).toEqual(['1', '2', '3'])
})

test('item without seasons does not match a season filter', () => {
  expect(ids(filterItems(items, { seasons: ['winter'] }, ctx))).not.toContain('4')
})

test('text finds by comment, type name and place name, any case', () => {
  expect(ids(filterItems(items, { text: 'ДІРКОЮ' }, ctx))).toEqual(['2'])
  expect(ids(filterItems(items, { text: 'пальт' }, ctx))).toEqual(['1', '3'])
  expect(ids(filterItems(items, { text: 'балкон' }, ctx))).toEqual(['2'])
  expect(ids(filterItems(items, { text: 'нема такого' }, ctx))).toEqual([])
})

test('purpose filter excludes items without purpose', () => {
  expect(ids(filterItems(items, { purpose: 'out' }, ctx))).toEqual(['1'])
})

test('colour and place filters', () => {
  expect(ids(filterItems(items, { colours: ['red', 'blue'] }, ctx))).toEqual(['1', '3'])
  expect(ids(filterItems(items, { placeIds: ['p2'] }, ctx))).toEqual(['2'])
})

test('order is preserved', () => {
  expect(ids(filterItems([...items].reverse(), { typeIds: ['coat'] }, ctx))).toEqual(['3', '1'])
})

test('isEmptyFilter', () => {
  expect(isEmptyFilter({})).toBe(true)
  expect(isEmptyFilter({ text: ' ', seasons: [] })).toBe(true)
  expect(isEmptyFilter({ purpose: 'home' })).toBe(false)
  expect(isEmptyFilter({ text: 'a' })).toBe(false)
})
