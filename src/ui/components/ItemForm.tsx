import { addPlace } from '../../db/places'
import { COLOURS, SEASONS } from '../../domain/catalog'
import type { Purpose } from '../../domain/types'
import { uk } from '../../i18n/uk'
import { usePlaces } from '../hooks'
import type { ItemFormValue } from '../itemForm'
import { Chip } from './Chip'
import { InlineName } from './InlineName'

interface Props {
  value: ItemFormValue
  onChange: (next: ItemFormValue) => void
}

const PURPOSES: Purpose[] = ['out', 'home']

/** The optional fields of a thing. Tapping a selected chip again clears it. */
export function ItemForm({ value, onChange }: Props) {
  const places = usePlaces() ?? []

  return (
    <div>
      <div className="lbl">{uk.fields.place}</div>
      <div className="wrap">
        {places.map((p) => (
          <Chip
            key={p.id}
            selected={value.placeId === p.id}
            onClick={() => onChange({ ...value, placeId: value.placeId === p.id ? undefined : p.id })}
          >
            {p.name}
          </Chip>
        ))}
        <InlineName
          label={uk.add.newPlace}
          placeholder={uk.add.newPlacePlaceholder}
          onSubmit={async (name) => onChange({ ...value, placeId: (await addPlace(name)).id, placeDraft: undefined })}
          onDraft={(placeDraft) => onChange({ ...value, placeDraft })}
        />
      </div>

      <div className="lbl">{uk.fields.purpose}</div>
      <div className="wrap">
        {PURPOSES.map((p) => (
          <Chip
            key={p}
            selected={value.purpose === p}
            onClick={() => onChange({ ...value, purpose: value.purpose === p ? undefined : p })}
          >
            {uk.purposes[p]}
          </Chip>
        ))}
      </div>

      <div className="lbl">{uk.fields.season}</div>
      <div className="wrap">
        {SEASONS.map((s) => (
          <Chip
            key={s}
            selected={value.seasons.includes(s)}
            onClick={() =>
              onChange({
                ...value,
                seasons: value.seasons.includes(s) ? value.seasons.filter((x) => x !== s) : [...value.seasons, s],
              })
            }
          >
            {uk.seasons[s]}
          </Chip>
        ))}
      </div>

      <div className="lbl">{uk.fields.colour}</div>
      <div className="wrap">
        {COLOURS.map((c) => (
          <Chip
            key={c.id}
            selected={value.colour === c.id}
            onClick={() => onChange({ ...value, colour: value.colour === c.id ? undefined : c.id })}
          >
            <i className="dot" style={{ background: c.hex }} />
            {uk.colours[c.id]}
          </Chip>
        ))}
      </div>

      <label>
        <div className="lbl">{uk.fields.size}</div>
        <input
          className="field"
          value={value.size}
          placeholder={uk.fields.sizePlaceholder}
          onChange={(e) => onChange({ ...value, size: e.target.value })}
        />
      </label>

      <label>
        <div className="lbl">{uk.fields.comment}</div>
        <textarea
          className="field"
          value={value.comment}
          placeholder={uk.fields.commentPlaceholder}
          onChange={(e) => onChange({ ...value, comment: e.target.value })}
        />
      </label>
    </div>
  )
}
