import type { ThemeChoice } from '../domain/types'

export type { ThemeChoice }

const DARK_QUERY = '(prefers-color-scheme: dark)'

export function resolveTheme(choice: ThemeChoice, systemPrefersDark: boolean): 'light' | 'dark' {
  if (choice === 'auto') return systemPrefersDark ? 'dark' : 'light'
  return choice
}

const STORAGE_KEY = 'wardrobe.theme'
const CHOICES: ThemeChoice[] = ['auto', 'light', 'dark']

/**
 * The theme chosen last time, kept outside the database so it can be applied before the first paint.
 * index.html reads the same key.
 */
export function storedTheme(): ThemeChoice {
  try {
    const value = localStorage.getItem(STORAGE_KEY) as ThemeChoice | null
    return value && CHOICES.includes(value) ? value : 'auto'
  } catch {
    return 'auto'
  }
}

let stopFollowing: (() => void) | undefined

/** Sets the theme on <html> and keeps following the system while the choice is "auto". */
export function applyTheme(choice: ThemeChoice): void {
  stopFollowing?.()
  stopFollowing = undefined
  try {
    localStorage.setItem(STORAGE_KEY, choice)
  } catch {
    // Private mode: the theme is still applied, only not remembered for the first paint.
  }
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
