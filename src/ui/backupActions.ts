import { backupFileName, exportWardrobe } from '../backup/export'
import { StorageFullError } from '../db/db'
import { uk } from '../i18n/uk'
import type { ToastApi } from './toast'

/** Hands a file to the browser's download. */
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  // The browser needs the URL for a moment after the click to start the download.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Makes a backup and saves it as a file, telling the user how it went. */
export async function saveBackup(toast: ToastApi): Promise<void> {
  try {
    const blob = await exportWardrobe()
    download(blob, backupFileName(new Date()))
    toast.show(uk.backup.exported)
  } catch (e) {
    toast.show(e instanceof StorageFullError ? uk.errors.storageFull : uk.errors.generic)
  }
}
