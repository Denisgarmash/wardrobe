import { useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router'

/**
 * Leaves a screen the way it was entered: one step back in the history. The phone's back button then
 * never walks through screens the user already left. A screen opened directly (a reload, a link) has
 * nothing behind it, so it is replaced by `fallback`.
 */
export function useGoBack(fallback: string): () => void {
  const navigate = useNavigate()
  const { key } = useLocation()
  return useCallback(() => {
    // The router numbers the entries it made in the browser history; 0 is where the app was entered.
    // A router that keeps its history in memory has no such number, and there the first entry is known by its key.
    const idx: unknown = window.history.state?.idx
    const hasWayBack = typeof idx === 'number' ? idx > 0 : key !== 'default'
    if (hasWayBack) navigate(-1)
    else navigate(fallback, { replace: true })
  }, [navigate, key, fallback])
}
