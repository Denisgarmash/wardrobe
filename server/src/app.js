import { createHash, timingSafeEqual } from 'node:crypto'
import { dimensions } from './size.js'

/** @typedef {{ remove(bytes: Buffer, mime: string): Promise<Buffer> }} Remover */

export const MAX_PHOTO_BYTES = 32 * 1024 * 1024
const MAX_WAITING = 20
/** A phone photo has 12 to 50 million pixels; decoded, each takes four bytes and the model several copies. */
export const MAX_PIXELS = 64_000_000
/** The model needs a few seconds. Past this it is taken as stuck. */
const REMOVE_TIMEOUT_MS = 60_000
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** The kind of picture, read from its first bytes. A header can say anything. */
export function sniff(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png'
  }
  if (bytes.length >= 12 && bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') {
    return 'image/webp'
  }
  return undefined
}

function sameKey(given, key) {
  // Hashed first, so the comparison takes the same time whatever the length of what was sent.
  const a = createHash('sha256').update(given).digest()
  const b = createHash('sha256').update(key).digest()
  return timingSafeEqual(a, b)
}

/** The key from an `Authorization: Bearer …` header, or undefined. */
function bearer(req) {
  const header = req.headers.authorization
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return undefined
  return header.slice('Bearer '.length)
}

class TooLarge extends Error {
  name = 'TooLarge'
}
/** The sender closed the connection before its turn came. */
class Gone extends Error {}
class TookTooLong extends Error {}

/** The promise's result, or TookTooLong when it does not come in time. */
function within(ms, promise) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new TookTooLong()), ms)
    promise.then(
      (value) => (clearTimeout(timer), resolve(value)),
      (error) => (clearTimeout(timer), reject(error)),
    )
  })
}

/** Reads the body, giving up as soon as it is over the limit: an oversized photo is never held in memory. */
export function readBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > maxBytes) {
        req.removeAllListeners('data')
        reject(new TooLarge())
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
    req.on('aborted', () => reject(new Error('aborted')))
  })
}

/**
 * The server's whole behaviour as one request handler.
 *
 * @param {{
 *   key: string, origin: string, remover: Remover, version: string,
 *   maxBytes?: number, maxDrain?: number, maxWaiting?: number, maxPixels?: number, removeTimeoutMs?: number,
 *   log?: (line: string) => void,
 * }} options
 */
export function createApp({
  key,
  origin,
  remover,
  version,
  maxBytes = MAX_PHOTO_BYTES,
  // How much of a refused body is read and thrown away so that the refusal can be delivered.
  maxDrain = 4 * maxBytes,
  maxWaiting = MAX_WAITING,
  maxPixels = MAX_PIXELS,
  removeTimeoutMs = REMOVE_TIMEOUT_MS,
  log = () => {},
}) {
  /** Photos being cut out or waiting for their turn. */
  let inLine = 0
  let tail = Promise.resolve()

  /** Runs the jobs one after another: the model takes every core, two at once would only be slower. */
  function inTurn(job) {
    const run = tail.then(job)
    tail = run.catch(() => {})
    return run
  }

  function cors(req, res) {
    res.setHeader('Vary', 'Origin')
    if (req.headers.origin !== origin) return
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
    res.setHeader('Access-Control-Max-Age', '600')
    // Asked for by older Chrome versions before a public site may call a home address.
    res.setHeader('Access-Control-Allow-Private-Network', 'true')
  }

  function json(res, status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(body))
  }

  /**
   * Refuses a request whose body is not wanted. The body is read to its end and thrown away first:
   * answering while the sender is still uploading makes the connection break, and the sender then sees a
   * dead server instead of the reason. Only a body far over the limit is cut off.
   */
  function refuse(req, res, status, error) {
    const answer = () => {
      if (!res.headersSent && !res.destroyed) json(res, status, { error })
    }
    if (req.readableEnded) return answer()
    let seen = 0
    req.on('data', (chunk) => {
      seen += chunk.length
      if (seen > maxDrain) res.destroy()
    })
    req.on('end', answer)
    req.on('error', () => {})
    req.resume()
  }

  async function cutout(req, res) {
    const given = bearer(req)
    if (!given || !sameKey(given, key)) return refuse(req, res, 401, 'wrong-key')
    const declared = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()
    if (!PHOTO_TYPES.includes(declared)) return refuse(req, res, 415, 'not-a-photo')
    if (Number(req.headers['content-length'] ?? 0) > maxBytes) return refuse(req, res, 413, 'too-large')
    if (inLine > maxWaiting) return refuse(req, res, 503, 'busy')

    inLine++
    try {
      let bytes
      try {
        bytes = await readBody(req, maxBytes)
      } catch (e) {
        if (e instanceof TooLarge) return refuse(req, res, 413, 'too-large')
        return res.destroy()
      }
      const mime = sniff(bytes)
      if (!mime) return json(res, 415, { error: 'not-a-photo' })
      const size = dimensions(bytes)
      if (size && size.width * size.height > maxPixels) return json(res, 413, { error: 'too-large' })

      // Its sender may leave while the photo waits for its turn: then there is nobody to cut it out for.
      let gone = false
      res.on('close', () => {
        gone = true
        bytes = undefined
      })

      const started = Date.now()
      let result
      try {
        result = await inTurn(() => {
          if (gone) throw new Gone()
          return within(removeTimeoutMs, remover.remove(bytes, mime))
        })
      } catch (e) {
        if (e instanceof Gone || gone) return
        if (e instanceof TookTooLong) {
          log(`cut-out gave no result in ${removeTimeoutMs} ms`)
          return json(res, 504, { error: 'timeout' })
        }
        log(`cut-out failed: ${e instanceof Error ? e.message : e}`)
        return json(res, 422, { error: 'bad-photo' })
      }
      if (gone) return
      log(`cut-out done in ${Date.now() - started} ms`)
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': result.length, 'Cache-Control': 'no-store' })
      res.end(result)
    } finally {
      inLine--
    }
  }

  return function app(req, res) {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname
    cors(req, res)
    res.setHeader('X-Content-Type-Options', 'nosniff')

    if (path !== '/health' && path !== '/cutout') return json(res, 404, { error: 'not-found' })
    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      return res.end()
    }
    // A browser always says which site is asking. Any site but the app is turned away, whatever key it has.
    if (req.headers.origin !== undefined && req.headers.origin !== origin) return refuse(req, res, 403, 'wrong-site')

    if (path === '/health') {
      if (req.method !== 'GET') return refuse(req, res, 405, 'wrong-method')
      const given = bearer(req)
      const body = { ok: true, version }
      if (req.headers.authorization !== undefined) body.keyOk = Boolean(given && sameKey(given, key))
      return json(res, 200, body)
    }

    if (req.method !== 'POST') return refuse(req, res, 405, 'wrong-method')
    cutout(req, res).catch((e) => {
      log(`request failed: ${e instanceof Error ? e.message : e}`)
      if (!res.headersSent) json(res, 500, { error: 'server' })
      else res.destroy()
    })
  }
}
