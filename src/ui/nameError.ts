import { uk } from '../i18n/uk'

/** The message for a name the storage layer refused. */
export function nameErrorText(e: unknown): string {
  const code = e instanceof Error ? e.message : ''
  if (code === 'empty-name') return uk.errors.emptyName
  if (code === 'duplicate-name') return uk.errors.duplicateName
  return uk.errors.generic
}
