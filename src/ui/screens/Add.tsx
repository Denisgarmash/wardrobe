import { useRef, useState, type ChangeEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { StorageFullError } from '../../db/db'
import { addItem } from '../../db/items'
import type { StoredImage } from '../../domain/types'
import { uk } from '../../i18n/uk'
import { suggestColour } from '../../media/colour'
import { compressPhoto, PhotoDecodeError } from '../../media/compress'
import { ItemForm } from '../components/ItemForm'
import { TypePicker } from '../components/TypePicker'
import { usePlaces, useSettings } from '../hooks'
import { EMPTY_FORM, toNewItem, type ItemFormValue } from '../itemForm'
import { resolveDrafts } from '../resolveDrafts'
import { useScrollTop } from '../wardrobeState'
import { useToast } from '../toast'
import { useImageUrl } from '../useImageUrl'

export function Add() {
  const navigate = useNavigate()
  const toast = useToast()
  const settings = useSettings()
  const places = usePlaces()
  const [picked, setPicked] = useState<{ photo: StoredImage; thumb: StoredImage } | null>(null)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState<ItemFormValue>(EMPTY_FORM)
  const cameraRef = useRef<HTMLInputElement>(null)
  const previewUrl = useImageUrl(picked?.photo)
  useScrollTop()

  if (!settings || !places) return null

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !settings || !places) return
    setBusy(true)
    try {
      const { photo, thumb, pixels } = await compressPhoto(file)
      setPicked({ photo, thumb })
      // Things are usually photographed one shelf at a time, so the last place and purpose carry over.
      const lastPlace = places.find((p) => p.id === settings.lastPlaceId)
      setForm((current) => ({
        ...current,
        colour: suggestColour(pixels),
        placeId: current.placeId ?? lastPlace?.id,
        purpose: current.purpose ?? settings.lastPurpose,
      }))
    } catch (err) {
      toast.show(err instanceof PhotoDecodeError ? uk.errors.badPhoto : uk.errors.generic)
    } finally {
      setBusy(false)
    }
  }

  async function save(andOneMore: boolean) {
    if (!picked) return
    setBusy(true)
    try {
      await addItem(toNewItem(await resolveDrafts(form)), picked.photo, picked.thumb)
    } catch (err) {
      // The form and the photo stay as they are, so nothing the user did is lost.
      toast.show(err instanceof StorageFullError ? uk.errors.storageFull : uk.errors.generic)
      setBusy(false)
      return
    }
    setBusy(false)
    if (andOneMore) {
      setPicked(null)
      setForm(EMPTY_FORM)
      toast.show(uk.add.saved)
      cameraRef.current?.click()
    } else {
      navigate('/')
    }
  }

  const canSave = Boolean(form.typeId || form.typeDraft?.trim()) && !busy

  return (
    <main className="screen">
      <header className="bar">
        <h1>{uk.add.title}</h1>
        <Link className="ico" to="/" aria-label={uk.close}>
          ✕
        </Link>
      </header>

      <input
        ref={cameraRef}
        id="add-camera"
        className="vh"
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void onFile(e)}
      />
      <input id="add-gallery" className="vh" type="file" accept="image/*" onChange={(e) => void onFile(e)} />

      {!picked ? (
        <>
          <label className="btn pri" htmlFor="add-camera">
            {uk.add.camera}
          </label>
          <label className="btn sec" htmlFor="add-gallery">
            {uk.add.gallery}
          </label>
          {busy && <p className="progress">{uk.add.processing}</p>}
        </>
      ) : (
        <>
          <div className="photo small">
            {previewUrl && <img src={previewUrl} alt="" />}
            <button type="button" className="tag" onClick={() => setPicked(null)}>
              {uk.add.retake}
            </button>
          </div>
          <TypePicker
            value={form.typeId}
            onChange={(typeId) => setForm((f) => ({ ...f, typeId, typeDraft: undefined }))}
            onDraft={(typeDraft) => setForm((f) => ({ ...f, typeDraft }))}
          />
          <details className="more">
            <summary>{uk.add.more}</summary>
            <ItemForm value={form} onChange={setForm} />
          </details>
          <div className="actions two">
          <button type="button" className="btn pri" disabled={!canSave} onClick={() => void save(false)}>
            {uk.add.save}
          </button>
          <button type="button" className="btn sec" disabled={!canSave} onClick={() => void save(true)}>
            {uk.add.saveMore}
          </button>
          </div>
        </>
      )}
    </main>
  )
}
