import type { ServerStatus as Status } from '../../cutout/status'
import { uk } from '../../i18n/uk'

/** A dot and a few words: is the cut-out server reachable right now. */
export function ServerStatus({ status }: { status: Status }) {
  return (
    <p className={`server-status ${status}`} role="status">
      <i className="server-dot" aria-hidden="true" />
      {uk.server.status[status]}
    </p>
  )
}
