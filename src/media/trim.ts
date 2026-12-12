import { PhotoDecodeError } from './compress'

export interface Bounds {
  x: number
  y: number
  w: number
  h: number
}

/** Pixels fainter than this are the haze a cut-out leaves around the thing, not the thing. */
const SOLID_ALPHA = 24
/** Air left around the thing, as a share of its longer side. */
const AIR = 0.04

/**
 * Where the thing is in a cut-out: the box around everything that is not see-through, with a little air.
 * A picture with nothing solid in it is left whole.
 */
export function thingBounds(image: { data: Uint8ClampedArray; width: number; height: number }): Bounds {
  const { data, width, height } = image
  let left = width
  let top = height
  let right = -1
  let bottom = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] <= SOLID_ALPHA) continue
      if (x < left) left = x
      if (x > right) right = x
      if (y < top) top = y
      if (y > bottom) bottom = y
    }
  }
  if (right < 0) return { x: 0, y: 0, w: width, h: height }
  const air = Math.round(Math.max(right - left + 1, bottom - top + 1) * AIR)
  const x = Math.max(0, left - air)
  const y = Math.max(0, top - air)
  return { x, y, w: Math.min(width, right + 1 + air) - x, h: Math.min(height, bottom + 1 + air) - y }
}

/** The cut-out without the empty space around the thing. */
export function trimmed(source: ImageBitmap): HTMLCanvasElement {
  const whole = document.createElement('canvas')
  whole.width = source.width
  whole.height = source.height
  const ctx = whole.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new PhotoDecodeError()
  ctx.drawImage(source, 0, 0)
  const { x, y, w, h } = thingBounds(ctx.getImageData(0, 0, whole.width, whole.height))
  if (w === whole.width && h === whole.height) return whole
  const cut = document.createElement('canvas')
  cut.width = w
  cut.height = h
  const cutCtx = cut.getContext('2d')
  if (!cutCtx) throw new PhotoDecodeError()
  cutCtx.drawImage(whole, x, y, w, h, 0, 0, w, h)
  return cut
}
