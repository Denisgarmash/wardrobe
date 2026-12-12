import { COLOURS } from './catalog'
import type { Backdrop, Item } from './types'

/** How bright a colour looks, from 0 (black) to 1 (white). */
function brightness(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16)
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
}

const DARK_BELOW = 0.4
const LIGHT_ABOVE = 0.7

/**
 * What a cut-out is shown on: the backdrop chosen by hand, or else the one that sets the thing off, light
 * under a dark thing and dark under a light one. Not set means the backdrop of the theme.
 */
export function backdropOf(item: Pick<Item, 'colour' | 'backdrop'>): Backdrop | undefined {
  if (item.backdrop) return item.backdrop
  const colour = COLOURS.find((c) => c.id === item.colour)
  if (!colour || colour.many) return undefined
  const b = brightness(colour.hex)
  if (b < DARK_BELOW) return 'light'
  if (b > LIGHT_ABOVE) return 'dark'
  return undefined
}
