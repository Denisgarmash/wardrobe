import type { ReactNode } from 'react'

interface Props {
  selected?: boolean
  onClick?: () => void
  /** For a chip that opens a panel: whether the panel is open. Replaces the pressed state. */
  expanded?: boolean
  children: ReactNode
}

export function Chip({ selected = false, onClick, expanded, children }: Props) {
  const state = expanded === undefined ? { 'aria-pressed': selected } : { 'aria-expanded': expanded }
  return (
    <button type="button" className={selected ? 'chip on' : 'chip'} {...state} onClick={onClick}>
      {children}
    </button>
  )
}
