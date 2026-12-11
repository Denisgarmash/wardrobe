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
/** The question on its way to the server, shared by everyone who asks meanwhile. */
let asking: Promise<ServerStatus> | undefined
/** When the server last answered a question, or 0. */
let answeredAt = 0
/** An answer this young is not asked for again by a screen that has just opened. */
const JUST_ASKED_MS = 2000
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

/**
 * Asks the server now. Without a key nothing is sent: a wardrobe without a server stays silent.
 * Several screens asking at the same moment share one question. `fresh` asks anew regardless: for when the
 * address or the key has just changed and a question on its way is about the old ones.
 */
export function refreshServerStatus({ fresh = false }: { fresh?: boolean } = {}): Promise<ServerStatus> {
  if (asking && !fresh) return asking
  const mine = ++latest
  const run: Promise<ServerStatus> = (async (): Promise<ServerStatus> => {
    let next: ServerStatus
    try {
      const { serverKey, serverUrl } = await getSettings()
      next = serverKey ? await checkServer(serverUrl, serverKey) : 'unset'
    } catch {
      next = 'off'
    }
    if (mine === latest) {
      set(next)
      answeredAt = Date.now()
      return next
    }
    // A newer question overtook this one: its answer is the one that counts, also for whoever waited here.
    return asking ?? status
  })().finally(() => {
    if (asking === run) asking = undefined
  })
  asking = run
  return run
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
  // The app asks as it opens; a screen that appears a moment later does not ask the same thing again.
  if (Date.now() - answeredAt > JUST_ASKED_MS) void refreshServerStatus()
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
  asking = undefined
  answeredAt = 0
  status = 'unknown'
  listeners.clear()
  watchers = 0
  clearInterval(timer)
  timer = undefined
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility)
}
