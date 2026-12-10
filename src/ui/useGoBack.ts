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
    if (key !== 'default') navigate(-1)
    else navigate(fallback, { replace: true })
  }, [navigate, key, fallback])
}
