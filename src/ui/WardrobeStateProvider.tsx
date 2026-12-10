import { useMemo, useRef, useState, type ReactNode } from 'react'
import type { ItemFilter } from '../domain/filter'
import { WardrobeStateContext } from './wardrobeState'

/** Keeps the grid's filter and scroll position while the user visits other screens. */
export function WardrobeStateProvider({ children }: { children: ReactNode }) {
  const [filter, setFilter] = useState<ItemFilter>({})
  const scrollY = useRef(0)
  const value = useMemo(() => ({ filter, setFilter, scrollY }), [filter])
  return <WardrobeStateContext.Provider value={value}>{children}</WardrobeStateContext.Provider>
}
