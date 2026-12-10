import type { ColourId, Item, Purpose, Season } from './types'

export interface ItemFilter {
  text?: string
  typeIds?: string[]
  seasons?: Season[]
  colours?: ColourId[]
  placeIds?: string[]
  purpose?: Purpose
}

export interface FilterContext {
  /** The name of a built-in or own type. */
  typeName(typeId: string): string
  placeName(placeId: string): string | undefined
}

const lower = (s: string) => s.toLocaleLowerCase('uk')

function oneOf<T>(wanted: T[] | undefined, value: T | undefined): boolean {
  if (!wanted?.length) return true
  return value !== undefined && wanted.includes(value)
}

/** Fields combine with AND; several values inside one field combine with OR. Order is kept. */
export function filterItems(items: Item[], f: ItemFilter, ctx: FilterContext): Item[] {
  const text = lower(f.text?.trim() ?? '')
  return items.filter((item) => {
    if (!oneOf(f.typeIds, item.typeId)) return false
    if (!oneOf(f.colours, item.colour)) return false
    if (!oneOf(f.placeIds, item.placeId)) return false
    if (f.purpose && item.purpose !== f.purpose) return false
    if (f.seasons?.length && !item.seasons.some((s) => f.seasons!.includes(s))) return false
    if (text) {
      const haystack = [item.comment, ctx.typeName(item.typeId), item.placeId && ctx.placeName(item.placeId)]
      if (!haystack.some((part) => part && lower(part).includes(text))) return false
    }
    return true
  })
}

export function isEmptyFilter(f: ItemFilter): boolean {
  return (
    !f.text?.trim() &&
    !f.typeIds?.length &&
    !f.seasons?.length &&
    !f.colours?.length &&
    !f.placeIds?.length &&
    !f.purpose
  )
}
