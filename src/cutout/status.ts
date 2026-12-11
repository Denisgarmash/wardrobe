import { getSettings } from '../db/settings'
import { checkServer } from './client'

/**
 * What the app knows about the cut-out server.
 * `unknown`: not asked yet. `unset`: no key was entered, so there is no server to ask.
 */
export type ServerStatus = 'unknown' | 'unset' | 'on' | 'off' | 'key'

const POLL_MS = 30_000

let status: ServerStatus = 'unknown'
/** Counts the checks, so a slow old answer cannot overwrite a newer one. */
let latest = 0
const listeners = new Set<() => void>()
let watchers = 0
let timer: ReturnType<typeof setInterval> | undefined

export function getServerStatus(): ServerStatus {
  return status
}

export function subscribeServerStatus(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function set(next: ServerStatus) {
  if (next === status) return
  status = next
  for (const listener of listeners) listener()
}

/** Asks the server now. Without a key nothing is sent: a wardrobe without a server stays silent. */
export async function refreshServerStatus(): Promise<ServerStatus> {
  const mine = ++latest
  let next: ServerStatus
  try {
    const { serverKey, serverUrl } = await getSettings()
    next = serverKey ? await checkServer(serverUrl, serverKey) : 'unset'
  } catch {
    next = 'off'
  }
  if (mine === latest) set(next)
  return status
}

const visible = () => typeof document === 'undefined' || document.visibilityState === 'visible'

function onVisibility() {
  if (visible()) void refreshServerStatus()
}

/**
 * Keeps the status fresh while a screen that shows it is open: asks now, every 30 seconds and when the
 * app comes back to the front. Returns the way to stop.
 */
export function watchServerStatus(): () => void {
  watchers++
  if (watchers === 1) {
    timer = setInterval(() => {
      if (visible()) void refreshServerStatus()
    }, POLL_MS)
    document.addEventListener('visibilitychange', onVisibility)
  }
  void refreshServerStatus()
  let stopped = false
  return () => {
    if (stopped) return
    stopped = true
    watchers--
    if (watchers === 0) {
      clearInterval(timer)
      timer = undefined
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }
}

/** For tests: back to the state of a fresh start. */
export function resetServerStatus(): void {
  latest++
  status = 'unknown'
  listeners.clear()
  watchers = 0
  clearInterval(timer)
  timer = undefined
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility)
}
