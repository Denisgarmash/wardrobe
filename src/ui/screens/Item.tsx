import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { StorageFullError } from '../../db/db'
import { discardItem, getItem, getPhotos, restoreItem, updateItem } from '../../db/items'
import { COLOURS } from '../../domain/catalog'
import type { Item as Thing } from '../../domain/types'
import { uk } from '../../i18n/uk'
import { ItemForm } from '../components/ItemForm'
import { TypePicker } from '../components/TypePicker'
import { usePlaces } from '../hooks'
import { formFromItem, toNewItem, type ItemFormValue } from '../itemForm'
import { resolveDrafts } from '../resolveDrafts'
import { useToast } from '../toast'
import { useImageUrl } from '../useImageUrl'
import { useTypeNames } from '../useTypeNames'
import { useScrollTop } from '../wardrobeState'

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="kv">
      <span>{label}</span>
      <span>{children}</span>
    </div>
  )
}

export function Item() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { typeName } = useTypeNames()
  const places = usePlaces()
  // `null` means "looked and found nothing"; `undefined` means "still loading".
  const item = useLiveQuery(async () => (await getItem(id)) ?? null, [id])
  const photos = useLiveQuery(() => getPhotos(id), [id])
  const [form, setForm] = useState<ItemFormValue | null>(null)
  useScrollTop()

  const hasCutout = Boolean(photos?.cutout)
  const showCutout = hasCutout && !item?.showOriginal
  const url = useImageUrl(showCutout ? photos?.cutout : photos?.photo)

  if (item === undefined) return null
  if (item === null) {
    return (
      <main className="screen centred">
        <p className="empty">{uk.item.notFound}</p>
        <Link className="btn sec" to="/">
          {uk.item.home}
        </Link>
      </main>
    )
  }

  async function discard(thing: Thing) {
    await discardItem(thing.id)
    toast.show(uk.item.discarded, { label: uk.item.undo, run: () => void restoreItem(thing.id) })
    navigate('/')
  }

  async function saveEdit(thing: Thing, value: ItemFormValue) {
    try {
      await updateItem(thing.id, toNewItem(await resolveDrafts(value)))
      setForm(null)
    } catch (err) {
      toast.show(err instanceof StorageFullError ? uk.errors.storageFull : uk.errors.generic)
    }
  }

  const place = places?.find((p) => p.id === item.placeId)
  const colour = COLOURS.find((c) => c.id === item.colour)

  return (
    <main className="screen">
      <header className="bar">
        <Link className="ico" to={item.state === 'discarded' ? '/discarded' : '/'} aria-label={uk.back}>
          ←
        </Link>
        {!form && (
          <button type="button" className="ico" aria-label={uk.item.edit} onClick={() => setForm(formFromItem(item))}>
            ✎
          </button>
        )}
      </header>

      <div className="photo">
        {url && <img src={url} alt="" />}
        {hasCutout && (
          <button
            type="button"
            className="tag"
            onClick={() => void updateItem(item.id, { showOriginal: !item.showOriginal })}
          >
            {item.showOriginal ? uk.item.showCutout : uk.item.showOriginal}
          </button>
        )}
      </div>

      {form ? (
        <>
          <TypePicker
            value={form.typeId}
            onChange={(typeId) => setForm((f) => f && { ...f, typeId, typeDraft: undefined })}
            onDraft={(typeDraft) => setForm((f) => f && { ...f, typeDraft })}
          />
          <ItemForm value={form} onChange={setForm} />
          <button type="button" className="btn pri" onClick={() => void saveEdit(item, form)}>
            {uk.item.saveEdit}
          </button>
          <button type="button" className="btn sec" onClick={() => setForm(null)}>
            {uk.cancel}
          </button>
        </>
      ) : (
        <>
          <Field label={uk.fields.type}>
            <b>{typeName(item.typeId)}</b>
          </Field>
          {place && (
            <Field label={uk.fields.place}>
              <b>{place.name}</b>
            </Field>
          )}
          {item.purpose && <Field label={uk.fields.purpose}>{uk.purposes[item.purpose]}</Field>}
          {colour && (
            <Field label={uk.fields.colour}>
              <i className="dot" style={{ background: colour.hex }} />
              {uk.colours[colour.id]}
            </Field>
          )}
          {item.size && <Field label={uk.fields.size}>{item.size}</Field>}
          {item.seasons.length > 0 && (
            <Field label={uk.fields.season}>{item.seasons.map((s) => uk.seasons[s]).join(', ')}</Field>
          )}
          {item.comment && <div className="note">{item.comment}</div>}

          {item.state === 'active' ? (
            <button type="button" className="btn del" onClick={() => void discard(item)}>
              {uk.item.discard}
            </button>
          ) : (
            <>
              <p className="muted">{uk.item.inArchive}</p>
              <button type="button" className="btn sec" onClick={() => void restoreItem(item.id)}>
                {uk.discarded.restore}
              </button>
            </>
          )}
        </>
      )}
    </main>
  )
}
