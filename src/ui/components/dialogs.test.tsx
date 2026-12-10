import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { uk } from '../../i18n/uk'
import { ConfirmDialog } from './ConfirmDialog'
import { ErrorBoundary } from './ErrorBoundary'

test('the confirm dialog is named by its question, starts on "cancel" and closes with Escape', async () => {
  const onCancel = vi.fn()
  render(<ConfirmDialog message="Видалити?" confirmLabel="Так" onConfirm={() => {}} onCancel={onCancel} />)
  expect(screen.getByRole('dialog', { name: 'Видалити?' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: uk.cancel })).toHaveFocus()
  await userEvent.keyboard('{Escape}')
  expect(onCancel).toHaveBeenCalledOnce()
})

function Boom(): never {
  throw new Error('boom')
}

test('a crash on a screen shows a message with a way out instead of a blank page', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  render(
    <ErrorBoundary>
      <Boom />
    </ErrorBoundary>,
  )
  expect(screen.getByText(uk.crash.title)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: uk.crash.reload })).toBeInTheDocument()
})

test('the crash message carries the reason, for telling it to whoever can fix it', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  render(
    <ErrorBoundary>
      <Boom />
    </ErrorBoundary>,
  )
  expect(screen.getByText(/boom/)).toBeInTheDocument()
})
