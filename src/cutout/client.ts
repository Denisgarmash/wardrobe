import type { StoredImage } from '../domain/types'

/** The owner's home PC. The name leads to an address inside the home network, so it answers only there. */
export const DEFAULT_SERVER_URL = 'https://pc.garderobchik.site:8787'

const CHECK_TIMEOUT_MS = 4000
/** The model takes seconds; the rest is for a line of photos ahead of this one. */
const CUTOUT_TIMEOUT_MS = 2 * 60 * 1000

export type CutoutErrorCode =
  /** The server did not answer: it is off, or the phone is not in the home network. */
  | 'offline'
  /** The server does not accept the key. */
  | 'key'
  /** The server could not make a cut-out of this photo. */
  | 'photo'
  /** Anything else that went wrong on the way. */
  | 'server'
  /** The phone has no room left to keep the cut-out. */
  | 'storage'
  /** Called off by the user. */
  | 'stopped'

export class CutoutError extends Error {
  code: CutoutErrorCode

  constructor(code: CutoutErrorCode) {
    super(`cutout-${code}`)
    this.name = 'CutoutError'
    this.code = code
  }
}

/** The address as it is used: the saved one, tidied, or the default. Typed without a scheme, it gets https. */
export function serverBase(url: string | undefined): string {
  const trimmed = (url ?? '').trim().replace(/\/+$/, '')
  if (!trimmed) return DEFAULT_SERVER_URL
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
}

/** An address the browser would let the app call: HTTPS, or this very device for development. */
export function usableAddress(base: string): boolean {
  try {
    const { protocol, hostname } = new URL(base)
    return protocol === 'https:' || (protocol === 'http:' && (hostname === 'localhost' || hostname === '127.0.0.1'))
  } catch {
    return false
  }
}

/** A key a request header can carry. The server's own keys are plain letters, digits, "-" and "_". */
function plainKey(key: string): boolean {
  return /^[\x21-\x7e]+$/.test(key)
}

/** Asks the server whether it is there and whether it knows the key. Never throws. */
export async function checkServer(url: string | undefined, key: string): Promise<'on' | 'off' | 'key'> {
  const base = serverBase(url)
  if (!usableAddress(base)) return 'off'
  if (!plainKey(key)) return 'key'
  try {
    const res = await fetch(`${base}/health`, {
      headers: { Authorization: `Bearer ${key}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    })
    if (!res.ok) return 'off'
    const body: unknown = await res.json()
    if (typeof body !== 'object' || body === null || (body as { ok?: unknown }).ok !== true) return 'off'
    return (body as { keyOk?: unknown }).keyOk === false ? 'key' : 'on'
  } catch {
    return 'off'
  }
}

/**
 * Sends a photo to the server and returns the cut-out it made. Throws CutoutError.
 * `signal` calls the request off: the error is then `stopped`.
 */
export async function cutOut(url: string | undefined, key: string, photo: StoredImage, signal?: AbortSignal): Promise<StoredImage> {
  if (!key || !plainKey(key)) throw new CutoutError('key')
  const base = serverBase(url)
  if (!usableAddress(base)) throw new CutoutError('offline')
  if (signal?.aborted) throw new CutoutError('stopped')

  // One signal for both ways a request ends early: the user's stop and the time limit.
  const end = new AbortController()
  let late = false
  const timer = setTimeout(() => {
    late = true
    end.abort()
  }, CUTOUT_TIMEOUT_MS)
  const onStop = () => end.abort()
  signal?.addEventListener('abort', onStop)
  /** Why a request that broke off did so. A server that was there a moment ago and went silent is not "off". */
  const broken = () => new CutoutError(signal?.aborted ? 'stopped' : late ? 'server' : 'offline')

  try {
    let res: Response
    try {
      res = await fetch(`${base}/cutout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': photo.mime },
        body: new Blob([photo.bytes], { type: photo.mime }),
        cache: 'no-store',
        signal: end.signal,
      })
    } catch {
      throw broken()
    }
    if (res.status === 401) throw new CutoutError('key')
    if (res.status === 413 || res.status === 415 || res.status === 422) throw new CutoutError('photo')
    if (!res.ok) throw new CutoutError('server')
    // Something else may sit at this address, a router's page for one.
    if (!(res.headers.get('content-type') ?? '').startsWith('image/')) throw new CutoutError('server')
    let bytes: ArrayBuffer
    try {
      bytes = await res.arrayBuffer()
    } catch {
      throw broken()
    }
    if (bytes.byteLength === 0) throw new CutoutError('server')
    return { bytes, mime: 'image/png' }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onStop)
  }
}
