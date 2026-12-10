import type { ThemeChoice } from '../domain/types'

export type { ThemeChoice }

const DARK_QUERY = '(prefers-color-scheme: dark)'

export function resolveTheme(choice: ThemeChoice, systemPrefersDark: boolean): 'light' | 'dark' {
  if (choice === 'auto') return systemPrefersDark ? 'dark' : 'light'
  return choice
}

let stopFollowing: (() => void) | undefined

/** Sets the theme on <html> and keeps following the system while the choice is "auto". */
export function applyTheme(choice: ThemeChoice): void {
  stopFollowing?.()
  stopFollowing = undefined
  const media = typeof window.matchMedia === 'function' ? window.matchMedia(DARK_QUERY) : undefined
  const set = () => {
    document.documentElement.dataset.theme = resolveTheme(choice, media?.matches ?? false)
  }
  set()
  if (choice === 'auto' && media) {
    media.addEventListener('change', set)
    stopFollowing = () => media.removeEventListener('change', set)
  }
}
