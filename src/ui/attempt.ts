import { StorageFullError } from '../db/db'
import { uk } from '../i18n/uk'
import type { ToastApi } from './toast'

/** Runs a change and tells the user when it did not go through. Resolves to whether it did. */
export async function attempt(toast: ToastApi, action: () => Promise<unknown>): Promise<boolean> {
  try {
    await action()
    return true
  } catch (e) {
    toast.show(e instanceof StorageFullError ? uk.errors.storageFull : uk.errors.generic)
    return false
  }
}
