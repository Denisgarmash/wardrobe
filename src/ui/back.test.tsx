import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import { createMemoryRouter, HashRouter, RouterProvider } from 'react-router'
import { patchSettings } from '../db/settings'
import { uk } from '../i18n/uk'
import { resetDb } from '../test/db'
import { AppRoutes } from './App'

beforeEach(async () => {
  await resetDb()
  await patchSettings({ kind: 'men', bgRemoval: false })
})

test('the back arrows undo the way in, so the phone’s back button leaves the app from the wardrobe', async () => {
  const router = createMemoryRouter([{ path: '*', element: <AppRoutes /> }], { initialEntries: ['/'] })
  render(<RouterProvider router={router} />)
  await userEvent.click(await screen.findByRole('link', { name: uk.wardrobe.settings }))
  await userEvent.click(await screen.findByRole('link', { name: new RegExp(uk.settings.places) }))
  await userEvent.click(await screen.findByRole('link', { name: uk.back }))
  await screen.findByRole('link', { name: new RegExp(uk.settings.places) })
  await userEvent.click(screen.getByRole('link', { name: uk.back }))
  await screen.findByText(uk.wardrobe.empty)
  // Nothing is left behind in the history: one more step back would leave the app.
  await router.navigate(-1)
  expect(router.state.location.pathname).toBe('/')
  expect(screen.getByText(uk.wardrobe.empty)).toBeInTheDocument()
})

test('a screen opened directly goes back to its parent', async () => {
  const router = createMemoryRouter([{ path: '*', element: <AppRoutes /> }], { initialEntries: ['/settings/places'] })
  render(<RouterProvider router={router} />)
  await userEvent.click(await screen.findByRole('link', { name: uk.back }))
  expect(router.state.location.pathname).toBe('/settings')
})

test('after a screen opened directly sent the user to its parent, the next back arrow still works', async () => {
  window.location.hash = '#/settings/places'
  render(
    <HashRouter>
      <AppRoutes />
    </HashRouter>,
  )
  await userEvent.click(await screen.findByRole('link', { name: uk.back }))
  await screen.findByRole('link', { name: new RegExp(uk.settings.places) })
  expect(window.location.hash).toBe('#/settings')
  await userEvent.click(screen.getByRole('link', { name: uk.back }))
  await screen.findByText(uk.wardrobe.empty)
  expect(window.location.hash).toBe('#/')
})
