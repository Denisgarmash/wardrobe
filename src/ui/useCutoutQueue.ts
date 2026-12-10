import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef } from 'react'
import { startQueue, type CutoutQueue } from '../bg/queue'
import { createRemover, cutoutThumb } from '../bg/remover'
import { onCutoutRetry } from '../bg/signal'
import { countPendingCutouts } from '../db/items'
import { useSettings } from './hooks'

/**
 * Runs the cut-out queue for as long as the app is open. A change in the number of waiting things
 * nudges it; the user switching removal on or allowing the download makes it try afresh.
 */
export function useCutoutQueue(): void {
  const queue = useRef<CutoutQueue | null>(null)

  useEffect(() => {
    // No workers means no place to run the model (and nothing to do in tests).
    if (typeof Worker === 'undefined') return
    const started = startQueue(createRemover(), cutoutThumb)
    queue.current = started
    return () => {
      started.stop()
      queue.current = null
    }
  }, [])

  useEffect(() => onCutoutRetry(() => queue.current?.kick(true)), [])

  const settings = useSettings()
  const pending = useLiveQuery(countPendingCutouts)
  const allowed = Boolean(settings?.bgRemoval && settings.bgModelConsent)

  useEffect(() => {
    queue.current?.kick()
  }, [pending])

  useEffect(() => {
    if (allowed) queue.current?.kick(true)
  }, [allowed])
}
