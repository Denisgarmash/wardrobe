import { useLiveQuery } from 'dexie-react-hooks'
import { listCustomTypes } from '../db/customTypes'
import { listItems } from '../db/items'
import { listPlaces } from '../db/places'
import { getSettings } from '../db/settings'
import type { CustomType, Item, Place, Settings } from '../domain/types'

// Each hook re-renders when the data it reads changes. `undefined` means "still loading".

export function useSettings(): Settings | undefined {
  return useLiveQuery(getSettings)
}

export function useItems(state: 'active' | 'discarded'): Item[] | undefined {
  return useLiveQuery(() => listItems(state), [state])
}

export function usePlaces(): Place[] | undefined {
  return useLiveQuery(listPlaces)
}

export function useCustomTypes(): CustomType[] | undefined {
  return useLiveQuery(listCustomTypes)
}
