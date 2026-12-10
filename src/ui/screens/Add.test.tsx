import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test, vi } from 'vitest'
import { listCustomTypes } from '../../db/customTypes'
import { db } from '../../db/db'
import { listItems } from '../../db/items'
import { addPlace, listPlaces } from '../../db/places'
import { patchSettings } from '../../db/settings'
import { uk } from '../../i18n/uk'
import { compressPhoto, PhotoDecodeError } from '../../media/compress'
import { img, resetDb } from '../../test/db'
import { renderApp } from '../../test/render'

vi.mock('../../media/compress', async (original) => ({
  ...(await original<typeof import('../../media/compress')>()),
  compressPhoto: vi.fn(),
}))

function bluePixels(): ImageData {
  const data = new Uint8ClampedArray(64 * 64 * 4)
  for (let i = 0; i < data.length; i += 4) data.set([30, 60, 180, 255], i)
  return { data, width: 64, height: 64 } as ImageData
}

beforeEach(async () => {
  await resetDb()
  await patchSettings({ kind: 'men', bgRemoval: false })
  vi.mocked(compressPhoto).mockResolvedValue({ photo: img(1), thumb: img(2), pixels: bluePixels() })
})

const file = () => new File(['x'], 'photo.jpg', { type: 'image/jpeg' })

async function pickPhoto() {
  renderApp('/add')
  await userEvent.upload(await screen.findByLabelText(uk.add.gallery), file())
  await screen.findByRole('button', { name: uk.add.save })
}

const save = () => userEvent.click(screen.getByRole('button', { name: uk.add.save }))
const saved = async () => {
  await waitFor(async () => expect(await listItems('active')).toHaveLength(1))
  return (await listItems('active'))[0]
}

test('save is disabled until a type is chosen', async () => {
  await pickPhoto()
  expect(screen.getByRole('button', { name: uk.add.save })).toBeDisabled()
  expect(screen.getByRole('button', { name: uk.add.saveMore })).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: 'Джинси' }))
  expect(screen.getByRole('button', { name: uk.add.save })).toBeEnabled()
})

test('saves with only photo and type and returns to the wardrobe', async () => {
  await pickPhoto()
  await userEvent.click(screen.getByRole('button', { name: 'Джинси' }))
  await save()
  expect(await saved()).toMatchObject({ typeId: 'jeans', seasons: [] })
  expect(await screen.findByRole('heading', { name: uk.appName })).toBeInTheDocument()
})

test('prefills place and purpose from the last save', async () => {
  const place = await addPlace('Комод')
  await patchSettings({ lastPlaceId: place.id, lastPurpose: 'home' })
  await pickPhoto()
  await userEvent.click(screen.getByRole('button', { name: 'Джинси' }))
  await save()
  expect(await saved()).toMatchObject({ placeId: place.id, purpose: 'home' })
})

test('a remembered place that was deleted is not used', async () => {
  await patchSettings({ lastPlaceId: 'gone' })
  await pickPhoto()
  await userEvent.click(screen.getByRole('button', { name: 'Джинси' }))
  await save()
  expect((await saved()).placeId).toBeUndefined()
})

test('prefills the suggested colour', async () => {
  await pickPhoto()
  await userEvent.click(screen.getByRole('button', { name: 'Джинси' }))
  await save()
  expect((await saved()).colour).toBe('blue')
})

test('optional fields are saved', async () => {
  await pickPhoto()
  await userEvent.click(screen.getByRole('button', { name: 'Джинси' }))
  await userEvent.click(screen.getByText(uk.add.more))
  await userEvent.click(screen.getByRole('button', { name: uk.seasons.winter }))
  await userEvent.click(screen.getByRole('button', { name: uk.purposes.out }))
  await userEvent.type(screen.getByLabelText(uk.fields.size), '32/34')
  await userEvent.type(screen.getByLabelText(uk.fields.comment), 'улюблені')
  await save()
  expect(await saved()).toMatchObject({ seasons: ['winter'], purpose: 'out', size: '32/34', comment: 'улюблені' })
})

test('a new own type can be typed and is used', async () => {
  await pickPhoto()
  await userEvent.click(screen.getByRole('button', { name: uk.add.ownType }))
  await userEvent.type(screen.getByPlaceholderText(uk.add.ownTypePlaceholder), 'Припинда{Enter}')
  expect(await screen.findByRole('button', { name: 'Припинда' })).toHaveAttribute('aria-pressed', 'true')
  await save()
  const [type] = await listCustomTypes()
  expect(type.name).toBe('Припинда')
  expect((await saved()).typeId).toBe(type.id)
})

test('a new place can be typed and is used', async () => {
  await pickPhoto()
  await userEvent.click(screen.getByRole('button', { name: 'Джинси' }))
  await userEvent.click(screen.getByText(uk.add.more))
  await userEvent.click(screen.getByRole('button', { name: uk.add.newPlace }))
  await userEvent.type(screen.getByPlaceholderText(uk.add.newPlacePlaceholder), 'Балкон{Enter}')
  expect(await screen.findByRole('button', { name: 'Балкон' })).toHaveAttribute('aria-pressed', 'true')
  await save()
  const [place] = await listPlaces()
  expect((await saved()).placeId).toBe(place.id)
})

test('storage full keeps the form and shows the message', async () => {
  await pickPhoto()
  await userEvent.click(screen.getByRole('button', { name: 'Джинси' }))
  vi.spyOn(db.photos, 'add').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError')
  })
  await save()
  expect(await screen.findByText(uk.errors.storageFull)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: uk.add.save })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Джинси' })).toHaveAttribute('aria-pressed', 'true')
  expect(await listItems('active')).toHaveLength(0)
})

test('bad photo shows the message', async () => {
  vi.mocked(compressPhoto).mockRejectedValue(new PhotoDecodeError())
  renderApp('/add')
  await userEvent.upload(await screen.findByLabelText(uk.add.gallery), file())
  expect(await screen.findByText(uk.errors.badPhoto)).toBeInTheDocument()
  expect(screen.getByLabelText(uk.add.gallery)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: uk.add.save })).not.toBeInTheDocument()
})

test('save and one more resets the form', async () => {
  await pickPhoto()
  await userEvent.click(screen.getByRole('button', { name: 'Джинси' }))
  await userEvent.click(screen.getByRole('button', { name: uk.add.saveMore }))
  await saved()
  expect(await screen.findByLabelText(uk.add.gallery)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: uk.add.save })).not.toBeInTheDocument()
})

test('a place typed but not confirmed is still saved with the thing', async () => {
  await pickPhoto()
  await userEvent.click(screen.getByRole('button', { name: 'Джинси' }))
  await userEvent.click(screen.getByText(uk.add.more))
  await userEvent.click(screen.getByRole('button', { name: uk.add.newPlace }))
  await userEvent.type(screen.getByPlaceholderText(uk.add.newPlacePlaceholder), 'Балкон')
  await save()
  const item = await saved()
  const [place] = await listPlaces()
  expect(place.name).toBe('Балкон')
  expect(item.placeId).toBe(place.id)
})

test('an own type typed but not confirmed is used on save', async () => {
  await pickPhoto()
  await userEvent.click(screen.getByRole('button', { name: uk.add.ownType }))
  await userEvent.type(screen.getByPlaceholderText(uk.add.ownTypePlaceholder), 'Припинда')
  expect(screen.getByRole('button', { name: uk.add.save })).toBeEnabled()
  await save()
  const item = await saved()
  const [type] = await listCustomTypes()
  expect(type.name).toBe('Припинда')
  expect(item.typeId).toBe(type.id)
})

test('retaking the photo keeps a colour chosen by hand', async () => {
  await pickPhoto()
  await userEvent.click(screen.getByRole('button', { name: 'Джинси' }))
  await userEvent.click(screen.getByText(uk.add.more))
  await userEvent.click(screen.getByRole('button', { name: uk.colours.red }))
  await userEvent.click(screen.getByRole('button', { name: uk.add.retake }))
  await userEvent.upload(await screen.findByLabelText(uk.add.gallery), file())
  await screen.findByRole('button', { name: uk.add.save })
  await save()
  expect((await saved()).colour).toBe('red')
})

test('retaking the photo updates a colour that was only suggested', async () => {
  await pickPhoto()
  await userEvent.click(screen.getByRole('button', { name: 'Джинси' }))
  const red = new Uint8ClampedArray(64 * 64 * 4)
  for (let i = 0; i < red.length; i += 4) red.set([200, 20, 20, 255], i)
  vi.mocked(compressPhoto).mockResolvedValue({ photo: img(1), thumb: img(2), pixels: { data: red, width: 64, height: 64 } as ImageData })
  await userEvent.click(screen.getByRole('button', { name: uk.add.retake }))
  await userEvent.upload(await screen.findByLabelText(uk.add.gallery), file())
  await screen.findByRole('button', { name: uk.add.save })
  await save()
  expect((await saved()).colour).toBe('red')
})

test('closing with a photo already picked asks first', async () => {
  await pickPhoto()
  await userEvent.click(screen.getByRole('button', { name: uk.close }))
  expect(screen.getByText(uk.add.leaveQuestion)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: uk.cancel }))
  expect(screen.getByRole('button', { name: uk.add.save })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: uk.close }))
  await userEvent.click(screen.getByRole('button', { name: uk.add.leave }))
  expect(await screen.findByText(uk.wardrobe.empty)).toBeInTheDocument()
  expect(await listItems('active')).toEqual([])
})
