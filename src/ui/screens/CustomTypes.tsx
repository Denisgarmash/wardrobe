import { addCustomType, countItemsOfType, deleteCustomType, renameCustomType } from '../../db/customTypes'
import { things, uk } from '../../i18n/uk'
import { NameList } from '../components/NameList'
import { SubScreen } from '../components/SubScreen'
import { useCustomTypes } from '../hooks'

export function CustomTypes() {
  const types = useCustomTypes()
  if (!types) return null
  return (
    <SubScreen title={uk.settings.ownTypes} back="/settings">
      <NameList
        items={types}
        emptyText={uk.names.noTypes}
        addLabel={uk.names.newType}
        addPlaceholder={uk.add.ownTypePlaceholder}
        onAdd={addCustomType}
        onRename={renameCustomType}
        onDelete={deleteCustomType}
        deleteWarning={async (row) => {
          const used = await countItemsOfType(row.id)
          return uk.names.typeDelete(row.name, used ? things(used) : null)
        }}
      />
    </SubScreen>
  )
}
