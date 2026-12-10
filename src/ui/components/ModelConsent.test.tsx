import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import { addItem, getItem } from '../../db/items'
import { getSettings, patchSettings } from '../../db/settings'
import { uk } from '../../i18n/uk'
import { img, resetDb } from '../../test/db'
import { renderApp } from '../../test/render'

beforeEach(async () => {
  await resetDb()
  await patchSettings({ kind: 'men' })
})

test('does not ask while nothing is waiting for a cut-out', async () => {
  renderApp('/')
  await screen.findByText(uk.wardrobe.empty)
  expect(screen.queryByText(uk.bg.consent)).not.toBeInTheDocument()
})

test('asks before the first download; accepting records the consent', async () => {
  const item = await addItem({ typeId: 'jeans' }, img(1), img(2))
  renderApp('/')
  expect(await screen.findByText(uk.bg.consent)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: uk.bg.download }))
  await waitFor(async () => expect((await getSettings()).bgModelConsent).toBe(true))
  await waitFor(() => expect(screen.queryByText(uk.bg.consent)).not.toBeInTheDocument())
  expect((await getItem(item.id))?.cutoutStatus).toBe('pending')
})

test('declining turns removal off and the waiting things keep their photo', async () => {
  const item = await addItem({ typeId: 'jeans' }, img(1), img(2))
  renderApp('/')
  await userEvent.click(await screen.findByRole('button', { name: uk.bg.decline }))
  await waitFor(async () => expect((await getSettings()).bgRemoval).toBe(false))
  expect((await getSettings()).bgModelConsent).toBe(false)
  await waitFor(async () => expect((await getItem(item.id))?.cutoutStatus).toBe('none'))
  expect(screen.queryByText(uk.bg.consent)).not.toBeInTheDocument()
})

test('does not ask again once consent was given', async () => {
  await patchSettings({ bgModelConsent: true })
  await addItem({ typeId: 'jeans' }, img(1), img(2))
  renderApp('/')
  await screen.findByRole('link', { name: /Джинси/ })
  expect(screen.queryByText(uk.bg.consent)).not.toBeInTheDocument()
})

test('a note says when removal was switched off because the phone could not cope, and can be closed', async () => {
  await patchSettings({ bgRemoval: false, bgAutoDisabled: true })
  renderApp('/')
  expect(await screen.findByText(uk.bg.autoDisabled)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: uk.close }))
  await waitFor(async () => expect((await getSettings()).bgAutoDisabled).toBeUndefined())
  expect(screen.queryByText(uk.bg.autoDisabled)).not.toBeInTheDocument()
})
