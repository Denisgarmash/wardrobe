import type { Flight } from './queue'

const KEY = 'wardrobe.cutting'
const LOCK = 'wardrobe-cutout'

function forget() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // No storage, no note: the queue then simply never sees a crash.
  }
}

/**
 * Keeps a note of the thing whose cut-out is being made, in a place that survives the page dying.
 *
 * The note exists only while the page is visible. Closing the app, switching away or reloading removes
 * it, so finding it at the next start means the page died in front of the user: the model ran out of
 * memory or the browser killed a frozen tab. A lock held during the work tells a second tab of the app
 * that the first one is alive, not dead.
 */
export function browserFlight(): Flight {
  let current: string | undefined
  let release: (() => void) | undefined

  const sync = () => {
    try {
      if (current && document.visibilityState === 'visible') localStorage.setItem(KEY, current)
      else localStorage.removeItem(KEY)
    } catch {
      // See forget().
    }
  }
  document.addEventListener('visibilitychange', sync)
  window.addEventListener('pagehide', forget)

  return {
    begin(itemId) {
      current = itemId
      sync()
      if (!release && navigator.locks) {
        void navigator.locks.request(LOCK, () => new Promise<void>((done) => (release = done))).catch(() => {})
      }
    },
    end() {
      current = undefined
      sync()
      release?.()
      release = undefined
    },
    async crashed() {
      let itemId: string | null = null
      try {
        itemId = localStorage.getItem(KEY)
      } catch {
        return undefined
      }
      if (!itemId) return undefined
      if (navigator.locks) {
        const { held = [] } = await navigator.locks.query()
        if (held.some((lock) => lock.name === LOCK)) return undefined
      }
      forget()
      return itemId
    },
  }
}
