import { useEffect, useRef, useSyncExternalStore } from 'react'
import { useSettings } from '../ui/hooks'
import { getServerStatus, refreshServerStatus, subscribeServerStatus, watchServerStatus, type ServerStatus } from './status'
import { getWork, subscribeWork, type WorkState } from './work'

/**
 * The state of the cut-out server, for a screen that shows it. While the screen is open the server is
 * asked every 30 seconds, and again when its address or key changes.
 */
export function useServerStatus(): ServerStatus {
  const status = useSyncExternalStore(subscribeServerStatus, getServerStatus)
  const settings = useSettings()
  const loaded = settings !== undefined
  const url = settings?.serverUrl
  const key = settings?.serverKey
  /** The address and key the server was last asked about from here. */
  const asked = useRef<{ url: string | undefined; key: string | undefined } | null>(null)

  useEffect(() => watchServerStatus(), [])
  useEffect(() => {
    if (!loaded) return
    const before = asked.current
    asked.current = { url, key }
    // Opening the screen has asked already; only a change made since then needs a new question.
    if (before && (before.url !== url || before.key !== key)) void refreshServerStatus({ fresh: true })
  }, [loaded, url, key])

  return status
}

/** Asks the server when the app opens and each time it comes back to the front. */
export function useServerStatusAtStart(): void {
  useEffect(() => {
    void refreshServerStatus()
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void refreshServerStatus()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])
}

export function useCutoutWork(): WorkState {
  return useSyncExternalStore(subscribeWork, getWork)
}
