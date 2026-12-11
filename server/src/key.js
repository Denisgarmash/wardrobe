import { randomBytes } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'

const KEY_SHAPE = /^[A-Za-z0-9_-]{43}$/

/**
 * The secret the app must send with every photo. Made once, kept in a file beside the server.
 *
 * @returns {Promise<{ key: string, created: boolean }>}
 */
export async function loadOrCreateKey(file) {
  const saved = await readFile(file, 'utf8').then(
    (text) => text.trim(),
    () => '',
  )
  if (KEY_SHAPE.test(saved)) return { key: saved, created: false }
  const key = randomBytes(32).toString('base64url')
  await writeFile(file, `${key}\n`, { mode: 0o600 })
  return { key, created: true }
}
