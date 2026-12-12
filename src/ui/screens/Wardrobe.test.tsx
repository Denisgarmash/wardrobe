import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test, vi } from 'vitest'
import { addItem, discardItem, setCutout } from '../../db/items'
import { addPlace } from '../../db/places'
import { patchSettings } from '../../db/settings'
import { uk } from '../../i18n/uk'
import { img, resetDb } from '../../test/db'
import { renderApp } from '../../test/render'

beforeEach(async () => {
  await resetDb()
  await patchSettings({ kind: 'men' })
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

test('the filter and the place in the grid survive opening a thing and coming back', async () => {
  await addItem({ typeId: 'jeans', seasons: ['summer'] }, img(1), img(2))
  await addItem({ typeId: 'coat', seasons: ['winter'] }, img(1), img(2))
  const scrollTo = vi.spyOn(window, 'scrollTo')
  renderApp('/')
  await waitFor(() => expect(tiles()).toHaveLength(2))
  await userEvent.click(screen.getByRole('button', { name: uk.filters.season }))
  await userEvent.click(screen.getByRole('button', { name: uk.seasons.winter }))
  await userEvent.type(screen.getByRole('searchbox'), 'паль')
  await waitFor(() => expect(tiles()).toHaveLength(1))

  Object.defineProperty(window, 'scrollY', { value: 640, configurable: true })
  window.dispatchEvent(new Event('scroll'))
  await userEvent.click(screen.getByRole('link', { name: /Пальто/ }))
  await screen.findByRole('button', { name: uk.item.discard })
  // The thing opens from its top, not from where the grid was scrolled to.
  expect(scrollTo).toHaveBeenLastCalledWith(0, 0)
  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true })

  await userEvent.click(screen.getByRole('link', { name: uk.back }))
  await waitFor(() => expect(tiles()).toHaveLength(1))
  expect(screen.getByText('1 річ з 2')).toBeInTheDocument()
  expect(screen.getByRole('searchbox')).toHaveValue('паль')
  await waitFor(() => expect(scrollTo).toHaveBeenLastCalledWith(0, 640))
})

test('a saved type that the current wardrobe no longer offers can still be filtered', async () => {
  await patchSettings({ kind: 'women' })
  await addItem({ typeId: 'dress' }, img(1), img(2))
  await addItem({ typeId: 'jeans' }, img(1), img(2))
  await patchSettings({ kind: 'men' })
  renderApp('/')
  await waitFor(() => expect(tiles()).toHaveLength(2))
  await userEvent.click(screen.getByRole('button', { name: uk.filters.type }))
  await userEvent.click(screen.getByRole('button', { name: 'Сукня' }))
  await waitFor(() => expect(tiles()).toHaveLength(1))
})

test('the filter chips say whether their panel is open', async () => {
  await addItem({ typeId: 'jeans' }, img(1), img(2))
  renderApp('/')
  const season = await screen.findByRole('button', { name: uk.filters.season })
  expect(screen.getByRole('group', { name: uk.filters.title })).toContainElement(season)
  expect(season).toHaveAttribute('aria-expanded', 'false')
  await userEvent.click(season)
  expect(season).toHaveAttribute('aria-expanded', 'true')
})

test('an unknown address shows the wardrobe', async () => {
  renderApp('/no-such-screen')
  expect(await screen.findByText(uk.wardrobe.empty)).toBeInTheDocument()
})

test('in the grid a black thing with a cut-out sits on a light backdrop', async () => {
  const item = await addItem({ typeId: 'jeans', colour: 'black' }, img(1), img(2))
  await setCutout(item.id, img(3), img(4))
  const { container } = renderApp('/')
  await waitFor(() => expect(container.querySelector('.tile')).toHaveClass('bd-light'))
})

test('in the grid a cut-out is shown whole, and a photo fills its tile', async () => {
  const cut = await addItem({ typeId: 'jeans' }, img(1), img(2))
  await setCutout(cut.id, img(3), img(4))
  await addItem({ typeId: 'coat' }, img(5), img(6))
  const { container } = renderApp('/')
  await waitFor(() => expect(container.querySelectorAll('.tile')).toHaveLength(2))
  // Newest first: the coat, then the jeans.
  const [coat, jeans] = [...container.querySelectorAll('.tile')]
  expect(jeans).toHaveClass('cut')
  expect(coat).not.toHaveClass('cut')
})
