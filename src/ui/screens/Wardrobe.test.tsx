import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import { addItem, discardItem } from '../../db/items'
import { addPlace } from '../../db/places'
import { patchSettings } from '../../db/settings'
import { uk } from '../../i18n/uk'
import { img, resetDb } from '../../test/db'
import { renderApp } from '../../test/render'

beforeEach(async () => {
  await resetDb()
  await patchSettings({ kind: 'men', bgRemoval: false })
})

const tiles = () => screen.queryAllByRole('link', { name: /,/ })

test('empty wardrobe shows the invitation', async () => {
  renderApp('/')
  expect(await screen.findByText(uk.wardrobe.empty)).toBeInTheDocument()
})

test('lists active things, not discarded ones', async () => {
  await addItem({ typeId: 'jeans' }, img(1), img(2))
  const coat = await addItem({ typeId: 'coat' }, img(1), img(2))
  await discardItem(coat.id)
  renderApp('/')
  expect(await screen.findByRole('link', { name: /Джинси/ })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /Пальто/ })).not.toBeInTheDocument()
  expect(screen.getByText('1 річ')).toBeInTheDocument()
})

test('a tile shows the place, or "not set"', async () => {
  const place = await addPlace('Комод')
  await addItem({ typeId: 'jeans', placeId: place.id }, img(1), img(2))
  await addItem({ typeId: 'coat' }, img(1), img(2))
  renderApp('/')
  expect(await screen.findByRole('link', { name: 'Джинси, Комод' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: `Пальто, ${uk.noPlace}` })).toBeInTheDocument()
})

test('a season chip narrows the grid and the counter', async () => {
  await addItem({ typeId: 'jeans', seasons: ['summer'] }, img(1), img(2))
  await addItem({ typeId: 'coat', seasons: ['winter'] }, img(1), img(2))
  renderApp('/')
  await waitFor(() => expect(tiles()).toHaveLength(2))
  expect(screen.getByText('2 речі')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: uk.filters.season }))
  await userEvent.click(screen.getByRole('button', { name: uk.seasons.winter }))
  await waitFor(() => expect(tiles()).toHaveLength(1))
  expect(screen.getByRole('link', { name: /Пальто/ })).toBeInTheDocument()
  expect(screen.getByText('1 річ з 2')).toBeInTheDocument()
})

test('search finds by place name', async () => {
  const place = await addPlace('Балкон')
  await addItem({ typeId: 'jeans', placeId: place.id }, img(1), img(2))
  await addItem({ typeId: 'coat' }, img(1), img(2))
  renderApp('/')
  await waitFor(() => expect(tiles()).toHaveLength(2))
  await userEvent.type(screen.getByRole('searchbox'), 'балк')
  await waitFor(() => expect(tiles()).toHaveLength(1))
  expect(screen.getByRole('link', { name: /Джинси/ })).toBeInTheDocument()
})

test('a filter with no matches says so and can be cleared', async () => {
  await addItem({ typeId: 'jeans' }, img(1), img(2))
  renderApp('/')
  await waitFor(() => expect(tiles()).toHaveLength(1))
  await userEvent.click(screen.getByRole('button', { name: uk.purposes.home }))
  expect(await screen.findByText(uk.wardrobe.nothingFound)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: uk.filters.clear }))
  await waitFor(() => expect(tiles()).toHaveLength(1))
})
