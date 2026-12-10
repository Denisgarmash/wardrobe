import { uk } from '../../i18n/uk'

/** What a screen shows while its data is being read. It fades in late, so a quick load shows nothing. */
export function Loading() {
  return <p className="loading">{uk.loading}</p>
}
