import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test, vi } from 'vitest'
import { addItem, deleteItemForever, discardItem, restoreItem } from '../../db/items'
import { patchSettings } from '../../db/settings'
import { uk } from '../../i18n/uk'
import { img, resetDb } from '../../test/db'
import { renderApp } from '../../test/render'

vi.mock('../../db/items', async (original) => {
  const real = await original<typeof import('../../db/items')>()
  return { ...real, restoreItem: vi.fn(real.restoreItem), deleteItemForever: vi.fn(real.deleteItemForever) }
})

beforeEach(async () => {
  await resetDb()
  await patchSettings({ kind: 'men', bgRemoval: false })
  const item = await addItem({ typeId: 'jeans' }, img(1), img(2))
  await discardItem(item.id)
})

test('a restore that fails says so instead of claiming success', async () => {
  vi.mocked(restoreItem).mockRejectedValue(new Error('boom'))
  renderApp('/discarded')
  await userEvent.click(await screen.findByRole('button', { name: uk.discarded.restore }))
  expect(await screen.findByText(uk.errors.generic)).toBeInTheDocument()
  expect(screen.queryByText(uk.discarded.restored)).not.toBeInTheDocument()
})

test('a delete that fails says so', async () => {
  vi.mocked(deleteItemForever).mockRejectedValue(new Error('boom'))
  renderApp('/discarded')
  await userEvent.click(await screen.findByRole('button', { name: uk.discarded.deleteForever }))
  await userEvent.click(screen.getAllByRole('button', { name: uk.discarded.deleteForever }).at(-1)!)
  expect(await screen.findByText(uk.errors.generic)).toBeInTheDocument()
})
