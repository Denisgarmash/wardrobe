import { useState } from 'react'
import { COLOURS, type Colour } from '../../domain/catalog'
import type { ColourId } from '../../domain/types'
import { uk } from '../../i18n/uk'
import { Chip } from './Chip'

const MANY = 'conic-gradient(#c8281e, #f2cf2e, #3f8f4a, #2f5fbf, #7b3fa8, #c8281e)'

/** The little round sample of a colour. */
export function ColourDot({ colour }: { colour: Colour }) {
  return <i className="dot" style={{ background: colour.many ? MANY : colour.hex }} />
}

interface Props {
  selected: ColourId[]
  onToggle: (id: ColourId) => void
}

/**
 * The colours to pick from: the twelve everyday ones, and the rest behind "more colours". A chosen colour
 * from the rest stays in sight when the rest is closed.
 */
export function ColourChips({ selected, onToggle }: Props) {
  const [open, setOpen] = useState(false)
  const shown = COLOURS.filter((c) => !c.extra || open || selected.includes(c.id))
  return (
    <>
      {shown.map((c) => (
        <Chip key={c.id} selected={selected.includes(c.id)} onClick={() => onToggle(c.id)}>
          <ColourDot colour={c} />
          {uk.colours[c.id]}
        </Chip>
      ))}
      <Chip expanded={open} onClick={() => setOpen(!open)}>
        {open ? uk.fewerColours : uk.moreColours}
      </Chip>
    </>
  )
}
