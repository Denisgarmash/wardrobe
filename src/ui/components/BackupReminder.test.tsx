import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test, vi } from 'vitest'
import { exportWardrobe } from '../../backup/export'
import { addItem, listItems } from '../../db/items'
import { getSettings, patchSettings } from '../../db/settings'
import { things, uk } from '../../i18n/uk'
import { img, resetDb } from '../../test/db'
import { renderApp } from '../../test/render'

const DAY = 24 * 60 * 60 * 1000

beforeEach(async () => {
  await resetDb()
  await patchSettings({ kind: 'men', bgRemoval: false })
  // jsdom cannot follow a download link; the click itself is all the app does.
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
})

test('no reminder on a wardrobe with fresh changes', async () => {
  await addItem({ typeId: 'jeans' }, img(1), img(2))
  renderApp('/')
  await screen.findByRole('link', { name: /Джинси/ })
  expect(screen.queryByText(uk.backup.reminder)).not.toBeInTheDocument()
})

test('reminder shows after 30 days without a backup and can be dismissed', async () => {
  await addItem({ typeId: 'jeans' }, img(1), img(2))
  await patchSettings({ unsavedSince: Date.now() - 31 * DAY })
  renderApp('/')
  expect(await screen.findByText(uk.backup.reminder)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: uk.close }))
  await waitFor(() => expect(screen.queryByText(uk.backup.reminder)).not.toBeInTheDocument())
  expect((await getSettings()).reminderDismissedAt).toBeTypeOf('number')
})

test('the reminder button makes a backup', async () => {
  await addItem({ typeId: 'jeans' }, img(1), img(2))
  await patchSettings({ unsavedSince: Date.now() - 31 * DAY })
  renderApp('/')
  await userEvent.click(await screen.findByRole('button', { name: uk.backup.reminderAction }))
  expect(await screen.findByText(uk.backup.exported)).toBeInTheDocument()
  expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled()
  expect((await getSettings()).unsavedSince).toBeUndefined()
  // The banner goes once the screen has heard about the change.
  await waitFor(() => expect(screen.queryByText(uk.backup.reminder)).not.toBeInTheDocument())
})

test('export from settings saves a file', async () => {
  await addItem({ typeId: 'jeans' }, img(1), img(2))
  renderApp('/settings')
  await userEvent.click(await screen.findByRole('button', { name: new RegExp(uk.settings.exportFile) }))
  expect(await screen.findByText(uk.backup.exported)).toBeInTheDocument()
  expect((await getSettings()).lastExportAt).toBeTypeOf('number')
})

test('import asks with both counts, then replaces the wardrobe', async () => {
  await addItem({ typeId: 'jeans' }, img(1), img(2))
  const backup = await exportWardrobe()
  await addItem({ typeId: 'coat' }, img(1), img(2))
  renderApp('/settings')
  await userEvent.upload(
    await screen.findByLabelText(new RegExp(uk.settings.importFile)),
    new File([backup], 'garderob.zip', { type: 'application/zip' }),
  )
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByText(uk.backup.confirm(things(2), things(1)))).toBeInTheDocument()
  await userEvent.click(within(dialog).getByRole('button', { name: uk.backup.replace }))
  expect(await screen.findByText(uk.backup.imported)).toBeInTheDocument()
  expect((await listItems('active')).map((i) => i.typeId)).toEqual(['jeans'])
})

test('cancelling the import changes nothing', async () => {
  await addItem({ typeId: 'jeans' }, img(1), img(2))
  const backup = await exportWardrobe()
  await addItem({ typeId: 'coat' }, img(1), img(2))
  renderApp('/settings')
  await userEvent.upload(await screen.findByLabelText(new RegExp(uk.settings.importFile)), new File([backup], 'b.zip'))
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: uk.cancel }))
  expect(await listItems('active')).toHaveLength(2)
})

test('import of a wrong file shows the reason and changes nothing', async () => {
  await addItem({ typeId: 'jeans' }, img(1), img(2))
  renderApp('/settings')
  // The file picker hints at zip files, but the user can still choose any file.
  await userEvent.setup({ applyAccept: false }).upload(
    await screen.findByLabelText(new RegExp(uk.settings.importFile)),
    new File(['просто текст'], 'notes.txt'),
  )
  expect(await screen.findByText(uk.backup.errors['not-a-backup'])).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(await listItems('active')).toHaveLength(1)
})
