import { Loading } from '../components/Loading'
import { addPlace, countItemsInPlace, deletePlace, renamePlace } from '../../db/places'
import { things, uk } from '../../i18n/uk'
import { NameList } from '../components/NameList'
import { SubScreen } from '../components/SubScreen'
import { usePlaces } from '../hooks'

export function Places() {
  const places = usePlaces()
  if (!places) return <Loading />
  return (
    <SubScreen title={uk.settings.places} back="/settings">
      <NameList
        items={places}
        emptyText={uk.names.noPlaces}
        addLabel={uk.add.newPlace}
        addPlaceholder={uk.add.newPlacePlaceholder}
        onAdd={addPlace}
        onRename={renamePlace}
        onDelete={deletePlace}
        deleteWarning={async (row) => {
          const used = await countItemsInPlace(row.id)
          return uk.names.placeDelete(row.name, used ? things(used) : null)
        }}
      />
    </SubScreen>
  )
}
