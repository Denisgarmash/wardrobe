import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { filterItems, isEmptyFilter, type ItemFilter } from '../../domain/filter'
import { things, uk } from '../../i18n/uk'
import { BackupReminder } from '../components/BackupReminder'
import { FilterBar } from '../components/FilterBar'
import { PhotoTile } from '../components/PhotoTile'
import { useItems, usePlaces } from '../hooks'
import { useTypeNames } from '../useTypeNames'

export function Wardrobe() {
  const items = useItems('active')
  const places = usePlaces()
  const { typeName, groups } = useTypeNames()
  const [filter, setFilter] = useState<ItemFilter>({})

  const placeNames = useMemo(() => new Map((places ?? []).map((p) => [p.id, p.name])), [places])
  const shown = useMemo(
    () => filterItems(items ?? [], filter, { typeName, placeName: (id) => placeNames.get(id) }),
    [items, filter, typeName, placeNames],
  )

  if (!items) return null
  const filtered = !isEmptyFilter(filter)

  return (
    <main className="screen">
      <header className="bar">
        <h1>{uk.appName}</h1>
        <Link className="ico" to="/settings" aria-label={uk.wardrobe.settings}>
          ⚙
        </Link>
      </header>
      <BackupReminder />

      {items.length === 0 ? (
        <p className="empty">{uk.wardrobe.empty}</p>
      ) : (
        <>
          <input
            type="search"
            className="search"
            placeholder={uk.wardrobe.search}
            aria-label={uk.wardrobe.search}
            value={filter.text ?? ''}
            onChange={(e) => setFilter({ ...filter, text: e.target.value })}
          />
          <FilterBar value={filter} onChange={setFilter} groups={groups} places={places ?? []} />
          <p className="count">{filtered ? `${things(shown.length)} з ${items.length}` : things(items.length)}</p>
          {shown.length === 0 && <p className="empty">{uk.wardrobe.nothingFound}</p>}
          <div className="grid">
            {shown.map((item) => {
              const type = typeName(item.typeId)
              const place = (item.placeId && placeNames.get(item.placeId)) || uk.noPlace
              return (
                <Link key={item.id} to={`/item/${item.id}`} className="cell" aria-label={`${type}, ${place}`}>
                  <PhotoTile itemId={item.id} />
                  <div className="t">{type}</div>
                  <div className="p">{place}</div>
                </Link>
              )
            })}
          </div>
        </>
      )}

      <Link className="fab" to="/add" aria-label={uk.wardrobe.add}>
        +
      </Link>
    </main>
  )
}
