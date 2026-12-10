import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import { addItem, discardItem, getItem, getPhotos } from '../../db/items'
import { patchSettings } from '../../db/settings'
import { uk } from '../../i18n/uk'
import { img, resetDb } from '../../test/db'
import { renderApp } from '../../test/render'

let itemId: string

beforeEach(async () => {
  await resetDb()
  await patchSettings({ kind: 'men', bgRemoval: false })
  const item = await addItem({ typeId: 'jeans' }, img(1), img(2))
  await addItem({ typeId: 'coat' }, img(1), img(2))
  await discardItem(item.id)
  itemId = item.id
})

test('lists only thrown-away things', async () => {
  renderApp('/discarded')
  expect(await screen.findByText('Джинси')).toBeInTheDocument()
  expect(screen.queryByText('Пальто')).not.toBeInTheDocument()
})

test('restore returns it to the wardrobe', async () => {
  renderApp('/discarded')
  await userEvent.click(await screen.findByRole('button', { name: uk.discarded.restore }))
  await waitFor(async () => expect((await getItem(itemId))?.state).toBe('active'))
  expect(await screen.findByText(uk.discarded.empty)).toBeInTheDocument()
})

test('delete forever asks first and then removes it', async () => {
  renderApp('/discarded')
  await userEvent.click(await screen.findByRole('button', { name: uk.discarded.deleteForever }))
  expect(screen.getByText(uk.discarded.confirm)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: uk.cancel }))
  expect(screen.queryByText(uk.discarded.confirm)).not.toBeInTheDocument()
  expect(await getItem(itemId)).toBeDefined()

  await userEvent.click(screen.getByRole('button', { name: uk.discarded.deleteForever }))
  const dialog = screen.getByRole('dialog')
  await userEvent.click(
    [...dialog.querySelectorAll('button')].find((b) => b.textContent === uk.discarded.deleteForever)!,
  )
  await waitFor(async () => expect(await getItem(itemId)).toBeUndefined())
  expect(await getPhotos(itemId)).toBeUndefined()
})
