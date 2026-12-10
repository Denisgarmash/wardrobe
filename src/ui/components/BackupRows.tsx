import { useState, type ChangeEvent } from 'react'
import { BackupImportError, importWardrobe, readBackupSummary } from '../../backup/import'
import { requestCutoutRetry } from '../../bg/signal'
import { StorageFullError } from '../../db/db'
import { things, uk } from '../../i18n/uk'
import { saveBackup } from '../backupActions'
import { useToast } from '../toast'
import { ConfirmDialog } from './ConfirmDialog'

/** The export and import rows of the settings screen. `currentCount` is how many things the wardrobe holds now. */
export function BackupRows({ currentCount }: { currentCount: number }) {
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const [pending, setPending] = useState<{ file: File; itemCount: number } | null>(null)

  async function onExport() {
    setBusy(uk.backup.exporting)
    await saveBackup(toast)
    setBusy(null)
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const summary = await readBackupSummary(file).catch(() => ({ error: 'corrupt' as const }))
    if ('error' in summary) toast.show(uk.backup.errors[summary.error])
    else setPending({ file, itemCount: summary.itemCount })
  }

  async function onImport(file: File) {
    setPending(null)
    setBusy(uk.backup.importing)
    try {
      await importWardrobe(file, (done, total) => setBusy(`${uk.backup.importing} ${done} / ${total}`))
      toast.show(uk.backup.imported)
      // The imported things may be waiting for a cut-out.
      requestCutoutRetry()
    } catch (e) {
      if (e instanceof BackupImportError) toast.show(uk.backup.errors[e.code])
      else toast.show(e instanceof StorageFullError ? uk.errors.storageFull : uk.errors.generic)
    }
    setBusy(null)
  }

  return (
    <>
      <button type="button" className="set" disabled={busy !== null} onClick={() => void onExport()}>
        <span>
          {uk.settings.exportFile}
          <small>{uk.settings.exportHint}</small>
        </span>
        <span className="arr">›</span>
      </button>
      <label className="set" style={{ cursor: 'pointer' }}>
        <span>
          {uk.settings.importFile}
          <small>{uk.settings.importHint}</small>
        </span>
        <span className="arr">›</span>
        <input className="vh" type="file" accept=".zip,application/zip" disabled={busy !== null} onChange={(e) => void onFile(e)} />
      </label>
      {busy && <p className="progress">{busy}</p>}
      {pending && (
        <ConfirmDialog
          message={uk.backup.confirm(things(currentCount), things(pending.itemCount))}
          confirmLabel={uk.backup.replace}
          onCancel={() => setPending(null)}
          onConfirm={() => void onImport(pending.file)}
        />
      )}
    </>
  )
}
