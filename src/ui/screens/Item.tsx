import { Loading } from '../components/Loading'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { StorageFullError } from '../../db/db'
import { discardItem, getItem, getPhotos, restoreItem, updateItem } from '../../db/items'
import { backdropOf } from '../../domain/backdrop'
import { COLOURS } from '../../domain/catalog'
import type { Item as Thing } from '../../domain/types'
import { uk } from '../../i18n/uk'
import { useCutoutWork, useServerStatus } from '../../cutout/hooks'
import { cutoutMessage } from '../../cutout/message'
import { cutOutItem } from '../../cutout/work'
import { attempt } from '../attempt'
import { BackLink } from '../components/BackLink'
import { ColourDot } from '../components/ColourChips'
import { ItemForm } from '../components/ItemForm'
import { ServerStatus } from '../components/ServerStatus'
import { TypePicker } from '../components/TypePicker'
import { usePlaces, useSettings } from '../hooks'
import { formFromItem, toNewItem, type ItemFormValue } from '../itemForm'
import { resolveDrafts } from '../resolveDrafts'
import { useToast } from '../toast'
import { useGoBack } from '../useGoBack'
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
  const toast = useToast()
  const serverStatus = useServerStatus()
  const settings = useSettings()
  const { busy } = useCutoutWork()
  const { typeName } = useTypeNames()
  const places = usePlaces()
  // `null` means "looked and found nothing"; `undefined` means "still loading".
  const item = useLiveQuery(async () => (await getItem(id)) ?? null, [id])
  const photos = useLiveQuery(() => getPhotos(id), [id])
  const [form, setForm] = useState<ItemFormValue | null>(null)
  useScrollTop()
  const goBack = useGoBack(item?.state === 'discarded' ? '/discarded' : '/')

  const hasCutout = Boolean(photos?.cutout)
  const showCutout = hasCutout && !item?.showOriginal
  const url = useImageUrl(showCutout ? photos?.cutout : photos?.photo)

  if (item === undefined) return <Loading />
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
    if (!(await attempt(toast, () => discardItem(thing.id)))) return
    toast.show(uk.item.discarded, { label: uk.item.undo, run: () => void attempt(toast, () => restoreItem(thing.id)) })
    goBack()
  }

  async function saveEdit(thing: Thing, value: ItemFormValue) {
    try {
      await updateItem(thing.id, toNewItem(await resolveDrafts(value)))
      setForm(null)
    } catch (err) {
      toast.show(err instanceof StorageFullError ? uk.errors.storageFull : uk.errors.generic)
    }
  }

  function makeCutout(thing: Thing, again = false) {
    // A failure leaves the photo as it was; the user is told why.
    cutOutItem(thing.id, { again }).catch((e: unknown) => toast.show(cutoutMessage(e)))
  }

  // Without a key there is no server to ask, so nothing about cut-outs is offered.
  // Told by the key itself, not by the server's answer: the button is there before the answer comes.
  const serverSet = Boolean(settings?.serverKey)
  const cuttingOut = busy.has(item.id)
  const canMakeCutout = serverSet && !hasCutout && !cuttingOut
  const canMakeAgain = serverSet && hasCutout && !cuttingOut

  // The backdrop matters only under a cut-out: a photo covers it.
  const backdrop = showCutout ? backdropOf(item) : undefined
  const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
  const otherBackdrop = (backdrop ?? theme) === 'dark' ? 'light' : 'dark'

  const place = places?.find((p) => p.id === item.placeId)
  const colour = COLOURS.find((c) => c.id === item.colour)

  return (
    <main className="screen">
      <header className="bar">
        <BackLink to={item.state === 'discarded' ? '/discarded' : '/'} label={uk.back}>
          ←
        </BackLink>
        {!form && (
          <button type="button" className="ico" aria-label={uk.item.edit} onClick={() => setForm(formFromItem(item))}>
            ✎
          </button>
        )}
      </header>

      <div className={backdrop ? `photo bd-${backdrop}` : 'photo'}>
        {url && <img src={url} alt="" />}
        {hasCutout && (
          <button
            type="button"
            className="tag"
            onClick={() => void attempt(toast, () => updateItem(item.id, { showOriginal: !item.showOriginal }))}
          >
            {item.showOriginal ? uk.item.showCutout : uk.item.showOriginal}
          </button>
        )}
        {showCutout && (
          <button
            type="button"
            className="tag right"
            onClick={() => void attempt(toast, () => updateItem(item.id, { backdrop: otherBackdrop }))}
          >
            {otherBackdrop === 'dark' ? uk.item.backdropDark : uk.item.backdropLight}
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
              <ColourDot colour={colour} />
              {uk.colours[colour.id]}
            </Field>
          )}
          {item.size && <Field label={uk.fields.size}>{item.size}</Field>}
          {item.seasons.length > 0 && (
            <Field label={uk.fields.season}>{item.seasons.map((s) => uk.seasons[s]).join(', ')}</Field>
          )}
          {item.comment && <div className="note">{item.comment}</div>}

          {canMakeCutout && (
            <>
              <button type="button" className="btn sec" onClick={() => makeCutout(item)}>
                {uk.item.makeCutout}
              </button>
              <ServerStatus status={serverStatus} />
            </>
          )}
          {canMakeAgain && (
            <button type="button" className="btn sec" onClick={() => makeCutout(item, true)}>
              {uk.item.makeCutoutAgain}
            </button>
          )}
          {cuttingOut && <p className="muted">{uk.item.cutoutPending}</p>}

          {item.state === 'active' ? (
            <button type="button" className="btn del" onClick={() => void discard(item)}>
              {uk.item.discard}
            </button>
          ) : (
            <>
              <p className="muted">{uk.item.inArchive}</p>
              <button type="button" className="btn sec" onClick={() => void attempt(toast, () => restoreItem(item.id))}>
                {uk.discarded.restore}
              </button>
            </>
          )}
        </>
      )}
    </main>
  )
}
