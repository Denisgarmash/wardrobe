import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ToastContext, type ToastAction } from '../toast'

const VISIBLE_MS = 6000

interface Shown {
  id: number
  message: string
  action?: ToastAction
  sticky?: boolean
}

/** Shows one short message at the bottom of the screen, with an optional action such as "undo". */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<Shown | null>(null)

  const show = useCallback((message: string, action?: ToastAction, options?: { sticky?: boolean }) => {
    setShown({ id: Date.now(), message, action, sticky: options?.sticky })
  }, [])

  useEffect(() => {
    if (!shown || shown.sticky) return
    const timer = setTimeout(() => setShown(null), VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [shown])

  const api = useMemo(() => ({ show }), [show])

  return (
    <ToastContext.Provider value={api}>
      {children}
      {shown && (
        <div className="toast" role="status">
          <span>{shown.message}</span>
          {shown.action && (
            <button
              type="button"
              onClick={() => {
                shown.action?.run()
                setShown(null)
              }}
            >
              {shown.action.label}
            </button>
          )}
        </div>
      )}
    </ToastContext.Provider>
  )
}
