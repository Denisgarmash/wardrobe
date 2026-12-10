import { useLiveQuery } from 'dexie-react-hooks'
import { clearPendingCutouts, countPendingCutouts } from '../../db/items'
import { patchSettings } from '../../db/settings'
import { uk } from '../../i18n/uk'
import { useSettings } from '../hooks'

/** Asks once, before the first cut-out, whether the model may be downloaded. */
export function ModelConsent() {
  const settings = useSettings()
  const pending = useLiveQuery(countPendingCutouts)
  if (!settings || !settings.bgRemoval || settings.bgModelConsent || !pending) return null

  const decline = async () => {
    await patchSettings({ bgRemoval: false })
    await clearPendingCutouts()
  }

  return (
    <div className="overlay">
      <div className="dialog" role="dialog" aria-modal="true">
        <p>{uk.bg.consent}</p>
        <div className="row">
          <button type="button" className="btn sec" onClick={() => void decline()}>
            {uk.bg.notNow}
          </button>
          <button type="button" className="btn pri" onClick={() => void patchSettings({ bgModelConsent: true })}>
            {uk.bg.download}
          </button>
        </div>
      </div>
    </div>
  )
}
