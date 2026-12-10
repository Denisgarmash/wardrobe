import { useState } from 'react'
import { shouldRemind } from '../../backup/reminder'
import { patchSettings } from '../../db/settings'
import { uk } from '../../i18n/uk'
import { saveBackup } from '../backupActions'
import { useSettings } from '../hooks'
import { useToast } from '../toast'

/** A small banner asking for a backup when changes have gone a month without one. */
export function BackupReminder() {
  const settings = useSettings()
  const toast = useToast()
  const [now] = useState(() => Date.now())
  if (!settings || !shouldRemind(settings, now)) return null
  return (
    <div className="banner">
      <span>{uk.backup.reminder}</span>
      <button type="button" onClick={() => void saveBackup(toast)}>
        {uk.backup.reminderAction}
      </button>
      <button
        type="button"
        aria-label={uk.close}
        onClick={() => void patchSettings({ reminderDismissedAt: Date.now() })}
      >
        ✕
      </button>
    </div>
  )
}
