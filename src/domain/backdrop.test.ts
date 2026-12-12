import { expect, test } from 'vitest'
import { backdropOf } from './backdrop'

test('a dark thing gets a light backdrop and a light thing a dark one', () => {
  expect(backdropOf({ colour: 'black' })).toBe('light')
  expect(backdropOf({ colour: 'brown' })).toBe('light')
  expect(backdropOf({ colour: 'white' })).toBe('dark')
  expect(backdropOf({ colour: 'beige' })).toBe('dark')
})

test('a thing of a middle colour, or of no colour, keeps the backdrop of the theme', () => {
  expect(backdropOf({ colour: 'grey' })).toBeUndefined()
  expect(backdropOf({})).toBeUndefined()
})

test('the backdrop chosen by hand wins over the colour', () => {
  expect(backdropOf({ colour: 'black', backdrop: 'dark' })).toBe('dark')
  expect(backdropOf({ colour: 'white', backdrop: 'light' })).toBe('light')
})

test('the new colours follow the same rule, and a many-coloured thing keeps the backdrop of the theme', () => {
  expect(backdropOf({ colour: 'navy' })).toBe('light')
  expect(backdropOf({ colour: 'cream' })).toBe('dark')
  expect(backdropOf({ colour: 'multi' })).toBeUndefined()
})
