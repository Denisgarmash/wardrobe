import { backdropOf } from '../domain/backdrop'
import type { Backdrop, Item } from '../domain/types'

/** The backdrop of a thing's tile. Only a cut-out shows it through; under a photo it would be a stray edge. */
export function tileBackdrop(item: Item): Backdrop | undefined {
  return item.cutoutStatus === 'done' && !item.showOriginal ? backdropOf(item) : undefined
}
