import { Loading } from '../components/Loading'
import { addCustomType, countItemsOfType, deleteCustomType, renameCustomType } from '../../db/customTypes'
import { things, uk } from '../../i18n/uk'
import { NameList } from '../components/NameList'
import { SubScreen } from '../components/SubScreen'
import { useCustomTypes } from '../hooks'

export function CustomTypes() {
  const types = useCustomTypes()
  if (!types) return <Loading />
  return (
    <SubScreen title={uk.settings.ownTypes} back="/settings">
      <NameList
        items={types}
        emptyText={uk.names.noTypes}
        addLabel={uk.names.newType}
        addPlaceholder={uk.add.ownTypePlaceholder}
        onAdd={async (name) => {
          // In the list of own types a built-in name is a duplicate, not something to add.
          if (!(await addCustomType(name)).id.startsWith('own:')) throw new Error('duplicate-name')
        }}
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
