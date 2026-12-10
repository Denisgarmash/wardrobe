import { useState } from 'react'
import { COLOURS, SEASONS } from '../../domain/catalog'
import { isEmptyFilter, type ItemFilter } from '../../domain/filter'
import type { Place, Purpose } from '../../domain/types'
import { uk } from '../../i18n/uk'
import type { TypeGroup } from '../useTypeNames'
import { Chip } from './Chip'

type Panel = 'type' | 'season' | 'colour' | 'place'

interface Props {
  value: ItemFilter
  onChange: (next: ItemFilter) => void
  groups: TypeGroup[]
  places: Place[]
}

function toggle<T>(list: T[] | undefined, value: T): T[] {
  const current = list ?? []
  return current.includes(value) ? current.filter((v) => v !== value) : [...current, value]
}

export function FilterBar({ value, onChange, groups, places }: Props) {
  const [open, setOpen] = useState<Panel | null>(null)

  const header = (panel: Panel, label: string, count: number) => (
    <Chip selected={count > 0 || open === panel} expanded={open === panel} onClick={() => setOpen(open === panel ? null : panel)}>
      {label}
      {count > 0 && <span className="chip-count"> {count}</span>}
    </Chip>
  )

  const purpose = (p: Purpose) => (
    <Chip
      selected={value.purpose === p}
      onClick={() => onChange({ ...value, purpose: value.purpose === p ? undefined : p })}
    >
      {uk.purposes[p]}
    </Chip>
  )

  return (
    <div className="filters">
      <div className="chips" role="group" aria-label={uk.filters.title}>
        {header('type', uk.filters.type, value.typeIds?.length ?? 0)}
        {header('season', uk.filters.season, value.seasons?.length ?? 0)}
        {header('colour', uk.filters.colour, value.colours?.length ?? 0)}
        {header('place', uk.filters.place, value.placeIds?.length ?? 0)}
        {purpose('out')}
        {purpose('home')}
      </div>

      {open === 'type' && (
        <div className="panel">
          {groups
            .filter((g) => g.types.length > 0)
            .map((g) => (
              <div key={g.group}>
                <div className="lbl">{uk.groups[g.group]}</div>
                <div className="wrap">
                  {g.types.map((t) => (
                    <Chip
                      key={t.id}
                      selected={value.typeIds?.includes(t.id)}
                      onClick={() => onChange({ ...value, typeIds: toggle(value.typeIds, t.id) })}
                    >
                      {t.name}
                    </Chip>
                  ))}
                </div>
              </div>
            ))}
        </div>
      )}

      {open === 'season' && (
        <div className="panel wrap">
          {SEASONS.map((s) => (
            <Chip
              key={s}
              selected={value.seasons?.includes(s)}
              onClick={() => onChange({ ...value, seasons: toggle(value.seasons, s) })}
            >
              {uk.seasons[s]}
            </Chip>
          ))}
        </div>
      )}

      {open === 'colour' && (
        <div className="panel wrap">
          {COLOURS.map((c) => (
            <Chip
              key={c.id}
              selected={value.colours?.includes(c.id)}
              onClick={() => onChange({ ...value, colours: toggle(value.colours, c.id) })}
            >
              <i className="dot" style={{ background: c.hex }} />
              {uk.colours[c.id]}
            </Chip>
          ))}
        </div>
      )}

      {open === 'place' && (
        <div className="panel wrap">
          {places.length === 0 && <p className="muted">{uk.filters.noPlaces}</p>}
          {places.map((p) => (
            <Chip
              key={p.id}
              selected={value.placeIds?.includes(p.id)}
              onClick={() => onChange({ ...value, placeIds: toggle(value.placeIds, p.id) })}
            >
              {p.name}
            </Chip>
          ))}
        </div>
      )}

      {!isEmptyFilter(value) && (
        <button type="button" className="link" onClick={() => onChange({})}>
          {uk.filters.clear}
        </button>
      )}
    </div>
  )
}
