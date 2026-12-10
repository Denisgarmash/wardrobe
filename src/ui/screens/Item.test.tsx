import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import { addItem, getItem, setCutout } from '../../db/items'
import { addPlace } from '../../db/places'
import { patchSettings } from '../../db/settings'
import { uk } from '../../i18n/uk'
import { img, resetDb } from '../../test/db'
import { renderApp } from '../../test/render'

beforeEach(async () => {
  await resetDb()
  await patchSettings({ kind: 'men', bgRemoval: false })
})

test('shows only filled fields', async () => {
  const place = await addPlace('Комод')
  const item = await addItem({ typeId: 'jeans', size: 'M', placeId: place.id, comment: 'з діркою' }, img(1), img(2))
  renderApp(`/item/${item.id}`)
  expect(await screen.findByText('Джинси')).toBeInTheDocument()
  expect(screen.getByText('M')).toBeInTheDocument()
  expect(screen.getByText('Комод')).toBeInTheDocument()
  expect(screen.getByText('з діркою')).toBeInTheDocument()
  expect(screen.queryByText(uk.fields.colour)).not.toBeInTheDocument()
  expect(screen.queryByText(uk.fields.season)).not.toBeInTheDocument()
  expect(screen.queryByText(uk.fields.purpose)).not.toBeInTheDocument()
})

test('edit saves changes', async () => {
  const item = await addItem({ typeId: 'jeans', size: 'M' }, img(1), img(2))
  renderApp(`/item/${item.id}`)
  await userEvent.click(await screen.findByRole('button', { name: uk.item.edit }))
  await userEvent.click(screen.getByRole('button', { name: 'Пальто' }))
  await userEvent.clear(screen.getByLabelText(uk.fields.size))
  await userEvent.type(screen.getByLabelText(uk.fields.comment), 'тепле')
  await userEvent.click(screen.getByRole('button', { name: uk.item.saveEdit }))
  await waitFor(async () => expect((await getItem(item.id))?.typeId).toBe('coat'))
  const stored = await getItem(item.id)
  expect(stored?.comment).toBe('тепле')
  expect(stored?.size).toBeUndefined()
  expect(await screen.findByRole('button', { name: uk.item.edit })).toBeInTheDocument()
  expect(screen.getByText('Пальто')).toBeInTheDocument()
})

test('throw away moves it to the archive and undo restores it', async () => {
  const item = await addItem({ typeId: 'jeans' }, img(1), img(2))
  renderApp(`/item/${item.id}`)
  await userEvent.click(await screen.findByRole('button', { name: uk.item.discard }))
  await waitFor(async () => expect((await getItem(item.id))?.state).toBe('discarded'))
  expect(await screen.findByRole('heading', { name: uk.appName })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: uk.item.undo }))
  await waitFor(async () => expect((await getItem(item.id))?.state).toBe('active'))
})

test('toggle shows the original and persists', async () => {
  const item = await addItem({ typeId: 'jeans' }, img(1), img(2))
  await setCutout(item.id, img(3), img(4))
  renderApp(`/item/${item.id}`)
  await userEvent.click(await screen.findByRole('button', { name: uk.item.showOriginal }))
  await waitFor(async () => expect((await getItem(item.id))?.showOriginal).toBe(true))
  await userEvent.click(await screen.findByRole('button', { name: uk.item.showCutout }))
  await waitFor(async () => expect((await getItem(item.id))?.showOriginal).toBe(false))
})

test('no toggle without a cut-out', async () => {
  const item = await addItem({ typeId: 'jeans' }, img(1), img(2))
  renderApp(`/item/${item.id}`)
  await screen.findByRole('button', { name: uk.item.discard })
  expect(screen.queryByRole('button', { name: uk.item.showOriginal })).not.toBeInTheDocument()
})

test('unknown id shows not found', async () => {
  renderApp('/item/nope')
  expect(await screen.findByText(uk.item.notFound)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: uk.item.home })).toBeInTheDocument()
})

test('a thing without a cut-out offers to make one', async () => {
  const item = await addItem({ typeId: 'jeans' }, img(1), img(2))
  await patchSettings({ bgRemoval: true, bgModelConsent: true })
  renderApp(`/item/${item.id}`)
  await userEvent.click(await screen.findByRole('button', { name: uk.item.makeCutout }))
  await waitFor(async () => expect((await getItem(item.id))?.cutoutStatus).toBe('pending'))
  expect(await screen.findByText(uk.item.cutoutPending)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: uk.item.makeCutout })).not.toBeInTheDocument()
})

test('no cut-out offer while removal is switched off', async () => {
  const item = await addItem({ typeId: 'jeans' }, img(1), img(2))
  renderApp(`/item/${item.id}`)
  await screen.findByRole('button', { name: uk.item.discard })
  expect(screen.queryByRole('button', { name: uk.item.makeCutout })).not.toBeInTheDocument()
})
