import { uk } from '../i18n/uk'
import { CutoutError } from './client'

/** What to tell the user when a cut-out did not work out. */
export function cutoutMessage(error: unknown): string {
  return uk.server.errors[error instanceof CutoutError ? error.code : 'server']
}
