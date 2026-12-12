import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { uk } from '../../i18n/uk'
import { ColourChips } from './ColourChips'

test('the everyday colours are in sight and the rest open on a tap', async () => {
  const onToggle = vi.fn()
  render(<ColourChips selected={[]} onToggle={onToggle} />)
  expect(screen.getByRole('button', { name: uk.colours.black })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: uk.colours.navy })).not.toBeInTheDocument()
  const more = screen.getByRole('button', { name: uk.moreColours })
  expect(more).toHaveAttribute('aria-expanded', 'false')
  await userEvent.click(more)
  expect(screen.getByRole('button', { name: uk.fewerColours })).toHaveAttribute('aria-expanded', 'true')
  await userEvent.click(screen.getByRole('button', { name: uk.colours.navy }))
  expect(onToggle).toHaveBeenCalledWith('navy')
  await userEvent.click(screen.getByRole('button', { name: uk.fewerColours }))
  expect(screen.queryByRole('button', { name: uk.colours.navy })).not.toBeInTheDocument()
})

test('a chosen colour from the rest is never hidden', async () => {
  render(<ColourChips selected={['burgundy']} onToggle={() => {}} />)
  expect(screen.getByRole('button', { name: uk.colours.burgundy })).toHaveAttribute('aria-pressed', 'true')
  // Closed, only the chosen one of the rest stays in sight.
  expect(screen.queryByRole('button', { name: uk.colours.navy })).not.toBeInTheDocument()
})
