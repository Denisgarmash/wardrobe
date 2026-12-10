import { backupFileName, exportWardrobe, recordExport } from '../backup/export'
import { StorageFullError } from '../db/db'
import { uk } from '../i18n/uk'
import type { ToastApi } from './toast'

/** Hands a file to the browser's download. */
function download(file: File) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  // The browser needs the URL for a moment after the click to start the download.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/**
 * Gets the file to the user. Returns false when the user backed out.
 *
 * An app installed to the iPhone home screen cannot be relied on to download a file, so there the
 * share sheet is used ("Save to Files"). Everywhere else a plain download is the least surprising.
 */
async function deliver(file: File): Promise<boolean> {
  const installedOnIos = (navigator as { standalone?: boolean }).standalone === true
  if (installedOnIos && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return true
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return false
      // Sharing was refused for another reason; fall through to the download.
    }
  }
  download(file)
  return true
}

/** Makes a backup and gets it to the user as a file, telling them how it went. */
export async function saveBackup(toast: ToastApi): Promise<void> {
  try {
    const blob = await exportWardrobe()
    const file = new File([blob], backupFileName(new Date()), { type: 'application/zip' })
    if (!(await deliver(file))) return
    await recordExport()
    toast.show(uk.backup.exported)
  } catch (e) {
    toast.show(e instanceof StorageFullError ? uk.errors.storageFull : uk.errors.generic)
  }
}
