import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef } from 'react'
import { startQueue, type CutoutQueue } from '../bg/queue'
import { createRemover, cutoutThumb } from '../bg/remover'
import { countPendingCutouts } from '../db/items'
import { getSettings } from '../db/settings'

/**
 * Runs the cut-out queue for as long as the app is open, and wakes it whenever a thing starts waiting
 * for a cut-out or the user allows the work.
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

  const wake = useLiveQuery(async () => {
    const [settings, pending] = await Promise.all([getSettings(), countPendingCutouts()])
    return `${settings.bgRemoval}-${settings.bgModelConsent}-${pending}`
  })

  useEffect(() => {
    queue.current?.kick()
  }, [wake])
}
