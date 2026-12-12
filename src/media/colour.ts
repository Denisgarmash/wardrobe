import { COLOURS } from '../domain/catalog'
import type { ColourId } from '../domain/types'

type Lab = [number, number, number]

function srgbToLinear(c: number): number {
  const v = c / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}

/** sRGB to OKLab, a space where distance matches how different colours look. */
function toOklab(r: number, g: number, b: number): Lab {
  const lr = srgbToLinear(r)
  const lg = srgbToLinear(g)
  const lb = srgbToLinear(b)
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

// Only the everyday colours are suggested: a shade guessed from a photo is too often the wrong one.
const PALETTE: { id: ColourId; lab: Lab }[] = COLOURS.filter((c) => !c.extra).map((c) => ({ id: c.id, lab: toOklab(...hexToRgb(c.hex)) }))

export function nearestColour(r: number, g: number, b: number): ColourId {
  const lab = toOklab(r, g, b)
  let best = PALETTE[0]
  let bestDistance = Infinity
  for (const entry of PALETTE) {
    const d = (lab[0] - entry.lab[0]) ** 2 + (lab[1] - entry.lab[1]) ** 2 + (lab[2] - entry.lab[2]) ** 2
    if (d < bestDistance) {
      bestDistance = d
      best = entry
    }
  }
  return best.id
}

const CENTRE = 0.6
const OPAQUE = 128

/** The named colour most of the picture's central pixels are nearest to. */
export function suggestColour(pixels: Pick<ImageData, 'data' | 'width' | 'height'>): ColourId | undefined {
  const { data, width, height } = pixels
  const x0 = Math.floor((width * (1 - CENTRE)) / 2)
  const y0 = Math.floor((height * (1 - CENTRE)) / 2)
  const counts = new Map<ColourId, number>()
  for (let y = y0; y < height - y0; y++) {
    for (let x = x0; x < width - x0; x++) {
      const i = (y * width + x) * 4
      if (data[i + 3] < OPAQUE) continue
      const id = nearestColour(data[i], data[i + 1], data[i + 2])
      counts.set(id, (counts.get(id) ?? 0) + 1)
    }
  }
  let best: ColourId | undefined
  let bestCount = 0
  for (const [id, count] of counts) {
    if (count > bestCount) {
      best = id
      bestCount = count
    }
  }
  return best
}
