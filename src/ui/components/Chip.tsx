import type { ReactNode } from 'react'

interface Props {
  selected?: boolean
  onClick?: () => void
  children: ReactNode
}

export function Chip({ selected = false, onClick, children }: Props) {
  return (
    <button type="button" className={selected ? 'chip on' : 'chip'} aria-pressed={selected} onClick={onClick}>
      {children}
    </button>
  )
}
