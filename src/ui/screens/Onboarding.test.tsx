import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import { getSettings } from '../../db/settings'
import { uk } from '../../i18n/uk'
import { resetDb } from '../../test/db'
import { renderApp } from '../../test/render'

beforeEach(resetDb)

test('shows onboarding until a kind is chosen', async () => {
  renderApp('/')
  expect(await screen.findByText(uk.onboarding.title)).toBeInTheDocument()
})

test('onboarding guards every route', async () => {
  renderApp('/settings')
  expect(await screen.findByText(uk.onboarding.title)).toBeInTheDocument()
})

test('choosing a kind saves it and shows the wardrobe', async () => {
  renderApp('/')
  await userEvent.click(await screen.findByRole('button', { name: uk.kinds.men }))
  expect(await screen.findByRole('heading', { name: uk.appName })).toBeInTheDocument()
  expect((await getSettings()).kind).toBe('men')
})
