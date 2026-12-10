import { expect, test } from 'vitest'
import { nearestColour, suggestColour } from './colour'

test('nearestColour names plain colours', () => {
  expect(nearestColour(10, 10, 10)).toBe('black')
  expect(nearestColour(250, 250, 250)).toBe('white')
  expect(nearestColour(200, 30, 30)).toBe('red')
  expect(nearestColour(30, 60, 180)).toBe('blue')
  expect(nearestColour(255, 122, 26)).toBe('orange')
  expect(nearestColour(130, 130, 130)).toBe('grey')
  expect(nearestColour(40, 140, 60)).toBe('green')
})

function picture(size: number, paint: (x: number, y: number) => [number, number, number, number]) {
  const data = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      data.set(paint(x, y), (y * size + x) * 4)
    }
  }
  return { data, width: size, height: size }
}

test('suggestColour looks at the centre, not the border', () => {
  const blueOnWhite = picture(64, (x, y) =>
    x >= 16 && x < 48 && y >= 16 && y < 48 ? [30, 60, 180, 255] : [255, 255, 255, 255],
  )
  expect(suggestColour(blueOnWhite)).toBe('blue')
})

test('suggestColour ignores transparent pixels', () => {
  const redOnNothing = picture(64, (x) => (x % 4 === 0 ? [200, 30, 30, 255] : [0, 0, 0, 0]))
  expect(suggestColour(redOnNothing)).toBe('red')
})

test('suggestColour gives nothing for a fully transparent picture', () => {
  expect(suggestColour(picture(64, () => [0, 0, 0, 0]))).toBeUndefined()
})
