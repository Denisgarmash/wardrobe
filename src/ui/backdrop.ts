import { backdropOf } from '../domain/backdrop'
import type { Backdrop, Item } from '../domain/types'

/** True when the tile of the thing shows its cut-out, not its photo. */
export function showsCutout(item: Item): boolean {
  return item.cutoutStatus === 'done' && !item.showOriginal
}

/** The backdrop of a thing's tile. Only a cut-out shows it through; under a photo it would be a stray edge. */
export function tileBackdrop(item: Item): Backdrop | undefined {
  return showsCutout(item) ? backdropOf(item) : undefined
}
