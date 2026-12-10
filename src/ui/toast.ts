import { createContext, useContext } from 'react'

export interface ToastAction {
  label: string
  run: () => void
}

export interface ToastApi {
  /** A sticky message stays until it is tapped or replaced; others fade after a few seconds. */
  show(message: string, action?: ToastAction, options?: { sticky?: boolean }): void
}

export const ToastContext = createContext<ToastApi>({ show: () => {} })

export function useToast(): ToastApi {
  return useContext(ToastContext)
}
