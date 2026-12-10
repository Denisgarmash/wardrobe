import { createContext, useContext, useLayoutEffect, type RefObject } from 'react'
import type { ItemFilter } from '../domain/filter'

export interface WardrobeState {
  filter: ItemFilter
  setFilter: (next: ItemFilter) => void
  /** How far the grid was scrolled when the user last looked at it. */
  scrollY: RefObject<number>
}

export const WardrobeStateContext = createContext<WardrobeState | null>(null)

export function useWardrobeState(): WardrobeState {
  const state = useContext(WardrobeStateContext)
  if (!state) throw new Error('WardrobeStateProvider is missing')
  return state
}

/** Opens a screen from its top, whatever the previous screen was scrolled to. */
export function useScrollTop(): void {
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [])
}
