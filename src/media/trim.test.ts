import { expect, test } from 'vitest'
import { thingBounds } from './trim'

/** A transparent picture with an opaque box in it. */
function picture(w: number, h: number, box?: { x: number; y: number; w: number; h: number }, alpha = 255) {
  const data = new Uint8ClampedArray(w * h * 4)
  if (box) {
    for (let y = box.y; y < box.y + box.h; y++) for (let x = box.x; x < box.x + box.w; x++) data[(y * w + x) * 4 + 3] = alpha
  }
  return { data, width: w, height: h }
}

test('the bounds hug the thing, with a little air around it', () => {
  // A 100×40 thing in a 400×400 picture: 4% of the longer side is 4 pixels of air.
  expect(thingBounds(picture(400, 400, { x: 150, y: 200, w: 100, h: 40 }))).toEqual({ x: 146, y: 196, w: 108, h: 48 })
})

test('the air never reaches past the picture', () => {
  expect(thingBounds(picture(100, 100, { x: 0, y: 0, w: 100, h: 50 }))).toEqual({ x: 0, y: 0, w: 100, h: 54 })
})

test('a faint haze around the thing does not count as the thing', () => {
  const p = picture(200, 200, { x: 0, y: 0, w: 200, h: 200 }, 8)
  for (let y = 80; y < 120; y++) for (let x = 90; x < 110; x++) p.data[(y * 200 + x) * 4 + 3] = 255
  expect(thingBounds(p)).toEqual({ x: 88, y: 78, w: 24, h: 44 })
})

test('a picture with nothing in it, or filled to its edges, is left whole', () => {
  expect(thingBounds(picture(50, 30))).toEqual({ x: 0, y: 0, w: 50, h: 30 })
  expect(thingBounds(picture(50, 30, { x: 0, y: 0, w: 50, h: 30 }))).toEqual({ x: 0, y: 0, w: 50, h: 30 })
})
