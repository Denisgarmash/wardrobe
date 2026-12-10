import { beforeEach, expect, test } from 'vitest'
import { browserFlight } from './flight'

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  setVisibility('hidden')
  setVisibility('visible')
  localStorage.clear()
})

test('nothing in hand means no crash', async () => {
  expect(await browserFlight().crashed()).toBeUndefined()
})

test('a thing still in hand at the next start means the app died while working on it', async () => {
  browserFlight().begin('a')
  expect(await browserFlight().crashed()).toBe('a')
})

test('finished work leaves no trace', async () => {
  const flight = browserFlight()
  flight.begin('a')
  flight.end()
  expect(await browserFlight().crashed()).toBeUndefined()
})

test('closing or hiding the app in the middle of the work is not a crash', async () => {
  const flight = browserFlight()
  flight.begin('a')
  setVisibility('hidden')
  expect(await browserFlight().crashed()).toBeUndefined()
})

test('coming back to the app while the work is still going puts the note back', async () => {
  const flight = browserFlight()
  flight.begin('a')
  setVisibility('hidden')
  setVisibility('visible')
  expect(await browserFlight().crashed()).toBe('a')
})

test('reading the crash clears it', async () => {
  browserFlight().begin('a')
  const next = browserFlight()
  await next.crashed()
  expect(await browserFlight().crashed()).toBeUndefined()
})
