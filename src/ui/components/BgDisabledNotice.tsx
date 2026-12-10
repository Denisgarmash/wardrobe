import { patchSettings } from '../../db/settings'
import { uk } from '../../i18n/uk'
import { useSettings } from '../hooks'

/** Tells the user, once, that the app switched background removal off because the device could not cope. */
export function BgDisabledNotice() {
  const settings = useSettings()
  if (!settings?.bgAutoDisabled) return null
  return (
    <div className="banner">
      <span>{uk.bg.autoDisabled}</span>
      <button type="button" aria-label={uk.close} onClick={() => void patchSettings({ bgAutoDisabled: undefined })}>
        ✕
      </button>
    </div>
  )
}
