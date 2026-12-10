import { addCustomType } from '../../db/customTypes'
import { uk } from '../../i18n/uk'
import { useSettings } from '../hooks'
import { useTypeNames } from '../useTypeNames'
import { Chip } from './Chip'
import { InlineName } from './InlineName'

interface Props {
  value?: string
  onChange: (typeId: string) => void
  /** Told what is typed into the "own type" field before it is confirmed. */
  onDraft?: (name: string) => void
}

/** Every type on one screen: the recently used ones first, then the groups, then the user's own with a way to add one. */
export function TypePicker({ value, onChange, onDraft }: Props) {
  const settings = useSettings()
  const { typeName, groups } = useTypeNames()
  const offered = new Set(groups.flatMap((g) => g.types.map((t) => t.id)))
  const recent = (settings?.recentTypeIds ?? []).filter((id) => offered.has(id))

  return (
    <div>
      {recent.length > 0 && (
        <>
          <div className="lbl">{uk.add.recent}</div>
          <div className="wrap" data-testid="recent-types">
            {recent.map((id) => (
              <Chip key={id} selected={value === id} onClick={() => onChange(id)}>
                {typeName(id)}
              </Chip>
            ))}
          </div>
        </>
      )}
      {groups.map((g) => (
        <div key={g.group}>
          <div className="lbl">{uk.groups[g.group]}</div>
          <div className="wrap">
            {g.types.map((t) => (
              <Chip key={t.id} selected={value === t.id} onClick={() => onChange(t.id)}>
                {t.name}
              </Chip>
            ))}
            {g.group === 'own' && (
              <InlineName
                label={uk.add.ownType}
                placeholder={uk.add.ownTypePlaceholder}
                onSubmit={async (name) => onChange((await addCustomType(name)).id)}
                onDraft={onDraft}
              />
            )}
          </div>
        </div>
      ))}
    </div>
  )
}
