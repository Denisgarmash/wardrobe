import { createContext, useContext } from 'react'

export interface ToastAction {
  label: string
  run: () => void
}

export interface ToastApi {
  show(message: string, action?: ToastAction): void
}

export const ToastContext = createContext<ToastApi>({ show: () => {} })

export function useToast(): ToastApi {
  return useContext(ToastContext)
}
