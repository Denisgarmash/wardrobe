import type { NewItem } from '../db/items'
import type { ColourId, Item, Purpose, Season } from '../domain/types'

/** What the add and edit forms hold while the user is filling them in. */
export interface ItemFormValue {
  typeId?: string
  purpose?: Purpose
  colour?: ColourId
  size: string
  seasons: Season[]
  placeId?: string
  comment: string
  /** A new place typed into the form but not confirmed yet. Saved with the thing, so it is never lost. */
  placeDraft?: string
  /** The same for a new own type. */
  typeDraft?: string
}

export const EMPTY_FORM: ItemFormValue = { size: '', seasons: [], comment: '' }

export function formFromItem(item: Item): ItemFormValue {
  return {
    typeId: item.typeId,
    purpose: item.purpose,
    colour: item.colour,
    size: item.size ?? '',
    seasons: item.seasons,
    placeId: item.placeId,
    comment: item.comment ?? '',
  }
}

/** Empty text fields become "not set". The type must be chosen by now. */
export function toNewItem(form: ItemFormValue): NewItem {
  if (!form.typeId) throw new Error('type-required')
  return {
    typeId: form.typeId,
    purpose: form.purpose,
    colour: form.colour,
    size: form.size.trim() || undefined,
    seasons: form.seasons,
    placeId: form.placeId,
    comment: form.comment.trim() || undefined,
  }
}
