import { existsSync, readFileSync } from 'node:fs'
import * as util from 'node:util'

/**
 * Reads NAME=value lines from a file into the environment. What is set already stays.
 * Windows editors may put a byte-order mark at the start of the file; it would hide the first name.
 * PowerShell 5 writes UTF-16 when a file is made with `>`.
 *
 * @param {string} file
 * @param {Record<string, string | undefined>} [env]
 */
export function loadEnv(file, env = process.env) {
  if (!existsSync(file)) return
  const text = decode(readFileSync(file))
  for (const [name, value] of Object.entries(util.parseEnv(text))) {
    if (env[name] === undefined) env[name] = value
  }
}

/** @param {Buffer} bytes */
function decode(bytes) {
  const utf16 = bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe
  return bytes.toString(utf16 ? 'utf16le' : 'utf8').replace(/^\uFEFF/, '')
}
