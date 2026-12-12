import { Loading } from '../components/Loading'
import { useEffect, useLayoutEffect, useMemo } from 'react'
import { Link } from 'react-router'
import { filterItems, isEmptyFilter } from '../../domain/filter'
import { things, uk } from '../../i18n/uk'
import { BackupReminder } from '../components/BackupReminder'
import { FilterBar } from '../components/FilterBar'
import { PhotoTile } from '../components/PhotoTile'
import { showsCutout, tileBackdrop } from '../backdrop'
import { useItems, usePlaces } from '../hooks'
import { useTypeNames, withUsedTypes } from '../useTypeNames'
import { useWardrobeState } from '../wardrobeState'

export function Wardrobe() {
  const items = useItems('active')
  const places = usePlaces()
  const { typeName, groups } = useTypeNames()
  // The filter and the scroll position outlive this screen, so coming back from a thing lands where the user was.
  const { filter, setFilter, scrollY } = useWardrobeState()

  useEffect(() => {
    const remember = () => {
      scrollY.current = window.scrollY
    }
    window.addEventListener('scroll', remember, { passive: true })
    return () => window.removeEventListener('scroll', remember)
  }, [scrollY])

  const loaded = items !== undefined
  useLayoutEffect(() => {
    if (loaded) window.scrollTo(0, scrollY.current)
  }, [loaded, scrollY])

  const placeNames = useMemo(() => new Map((places ?? []).map((p) => [p.id, p.name])), [places])
  const shown = useMemo(
    () => filterItems(items ?? [], filter, { typeName, placeName: (id) => placeNames.get(id) }),
    [items, filter, typeName, placeNames],
  )

  const filterGroups = useMemo(() => withUsedTypes(groups, new Set((items ?? []).map((i) => i.typeId))), [groups, items])

  if (!items) return <Loading />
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
          <FilterBar value={filter} onChange={setFilter} groups={filterGroups} places={places ?? []} />
          <p className="count">{filtered ? `${things(shown.length)} ${uk.wardrobe.of} ${items.length}` : things(items.length)}</p>
          {shown.length === 0 && <p className="empty">{uk.wardrobe.nothingFound}</p>}
          <div className="grid">
            {shown.map((item) => {
              const type = typeName(item.typeId)
              const place = (item.placeId && placeNames.get(item.placeId)) || uk.noPlace
              return (
                <Link key={item.id} to={`/item/${item.id}`} className="cell" aria-label={`${type}, ${place}`}>
                  <PhotoTile itemId={item.id} backdrop={tileBackdrop(item)} cutout={showsCutout(item)} />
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
