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

/** True in an app installed to the iPhone home screen, where a plain download cannot be relied on. */
function mustShare(file: File): boolean {
  const installedOnIos = (navigator as { standalone?: boolean }).standalone === true
  return installedOnIos && Boolean(navigator.canShare?.({ files: [file] }))
}

/** Opens the share sheet ("Save to Files"). The backup counts only if the user went through with it. */
async function share(file: File, toast: ToastApi) {
  try {
    await navigator.share({ files: [file] })
  } catch (e) {
    if (!(e instanceof DOMException && e.name === 'AbortError')) toast.show(uk.backupShare.failed)
    return
  }
  await recordExport()
  toast.show(uk.backup.exported)
}

/**
 * Makes a backup and gets it to the user as a file, telling them how it went.
 *
 * Where the share sheet is needed, building the file and sharing it are two taps: the sheet only opens
 * right after a tap, and building the file takes longer than the browser is willing to wait.
 */
let saving = false

export async function saveBackup(toast: ToastApi): Promise<void> {
  // A second tap while the file is being built would make a second file.
  if (saving) return
  saving = true
  try {
    const blob = await exportWardrobe()
    const file = new File([blob], backupFileName(new Date()), { type: 'application/zip' })
    if (mustShare(file)) {
      toast.show(
        uk.backupShare.ready,
        { label: uk.backupShare.saveFile, run: () => void share(file, toast) },
        { sticky: true },
      )
      return
    }
    download(file)
    await recordExport()
    toast.show(uk.backup.exported)
  } catch (e) {
    toast.show(e instanceof StorageFullError ? uk.errors.storageFull : uk.errors.generic)
  } finally {
    saving = false
  }
}
