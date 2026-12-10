import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import { addCustomType, listCustomTypes } from '../../db/customTypes'
import { addItem, discardItem, getItem } from '../../db/items'
import { addPlace, listPlaces } from '../../db/places'
import { getSettings, patchSettings } from '../../db/settings'
import { OTHER_TYPE_ID } from '../../domain/catalog'
import { things, uk } from '../../i18n/uk'
import { img, resetDb } from '../../test/db'
import { renderApp } from '../../test/render'
import { formatBytes } from '../formatBytes'

beforeEach(async () => {
  await resetDb()
  await patchSettings({ kind: 'women', bgRemoval: false })
})

test('formatBytes', () => {
  expect(formatBytes(96 * 1024 * 1024)).toBe('96 МБ')
  expect(formatBytes(300 * 1024)).toBe('300 КБ')
  expect(formatBytes(1.5 * 1024 * 1024 * 1024)).toBe('1,5 ГБ')
  expect(formatBytes(0)).toBe('0 КБ')
})

test('theme choice is saved and applied', async () => {
  renderApp('/settings')
  await userEvent.click(await screen.findByRole('button', { name: uk.settings.themes.dark }))
  await waitFor(async () => expect((await getSettings()).theme).toBe('dark'))
  await waitFor(() => expect(document.documentElement.dataset.theme).toBe('dark'))
  await userEvent.click(screen.getByRole('button', { name: uk.settings.themes.light }))
  await waitFor(() => expect(document.documentElement.dataset.theme).toBe('light'))
})

test('changing kind keeps existing things and their type names', async () => {
  const dress = await addItem({ typeId: 'dress' }, img(1), img(2))
  const view = renderApp('/settings')
  await userEvent.click(await screen.findByRole('button', { name: uk.kinds.men }))
  await waitFor(async () => expect((await getSettings()).kind).toBe('men'))
  expect((await getItem(dress.id))?.typeId).toBe('dress')
  view.unmount()
  renderApp('/')
  expect(await screen.findByRole('link', { name: /Сукня/ })).toBeInTheDocument()
})

test('shows how many things are thrown away', async () => {
  const item = await addItem({ typeId: 'dress' }, img(1), img(2))
  await discardItem(item.id)
  renderApp('/settings')
  expect(await screen.findByText(`${things(1)} · ${uk.settings.discardedHint}`)).toBeInTheDocument()
})

test('add, rename, delete a place', async () => {
  renderApp('/settings/places')
  await userEvent.click(await screen.findByRole('button', { name: uk.add.newPlace }))
  await userEvent.type(screen.getByPlaceholderText(uk.add.newPlacePlaceholder), 'Комод{Enter}')
  expect(await screen.findByText('Комод')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: `${uk.names.rename} Комод` }))
  const field = screen.getByDisplayValue('Комод')
  await userEvent.clear(field)
  await userEvent.type(field, 'Комод великий{Enter}')
  expect(await screen.findByText('Комод великий')).toBeInTheDocument()
  expect((await listPlaces()).map((p) => p.name)).toEqual(['Комод великий'])

  await userEvent.click(screen.getByRole('button', { name: `${uk.names.remove} Комод великий` }))
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: uk.names.remove }))
  await waitFor(async () => expect(await listPlaces()).toHaveLength(0))
  expect(await screen.findByText(uk.names.noPlaces)).toBeInTheDocument()
})

test('duplicate name shows a message and changes nothing', async () => {
  await addPlace('Комод')
  await addPlace('Шафа')
  renderApp('/settings/places')
  await userEvent.click(await screen.findByRole('button', { name: `${uk.names.rename} Шафа` }))
  const field = screen.getByDisplayValue('Шафа')
  await userEvent.clear(field)
  await userEvent.type(field, 'комод{Enter}')
  expect(await screen.findByText(uk.errors.duplicateName)).toBeInTheDocument()
  expect((await listPlaces()).map((p) => p.name)).toEqual(['Комод', 'Шафа'])
})

test('delete warning names the number of things', async () => {
  const place = await addPlace('Комод')
  await addItem({ typeId: 'dress', placeId: place.id }, img(1), img(2))
  await addItem({ typeId: 'skirt', placeId: place.id }, img(1), img(2))
  renderApp('/settings/places')
  await userEvent.click(await screen.findByRole('button', { name: `${uk.names.remove} Комод` }))
  expect(await screen.findByText(uk.names.placeDelete('Комод', things(2)))).toBeInTheDocument()
})

test('deleting an own type moves its things to "other"', async () => {
  const type = await addCustomType('Припинда')
  const item = await addItem({ typeId: type.id }, img(1), img(2))
  renderApp('/settings/types')
  await userEvent.click(await screen.findByRole('button', { name: `${uk.names.remove} Припинда` }))
  expect(await screen.findByText(uk.names.typeDelete('Припинда', things(1)))).toBeInTheDocument()
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: uk.names.remove }))
  await waitFor(async () => expect(await listCustomTypes()).toHaveLength(0))
  expect((await getItem(item.id))?.typeId).toBe(OTHER_TYPE_ID)
})

test('an own type named like a built-in one is refused in settings', async () => {
  renderApp('/settings/types')
  await userEvent.click(await screen.findByRole('button', { name: uk.names.newType }))
  await userEvent.type(screen.getByPlaceholderText(uk.add.ownTypePlaceholder), 'Худі{Enter}')
  expect(await screen.findByText(uk.errors.duplicateName)).toBeInTheDocument()
})
