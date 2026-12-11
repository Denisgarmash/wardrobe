import { existsSync, readFileSync } from 'node:fs'
import * as util from 'node:util'

/**
 * Reads NAME=value lines from a file into the environment. What is set already stays.
 * Windows editors may put a byte-order mark at the start of the file; it would hide the first name.
 *
 * @param {string} file
 * @param {Record<string, string | undefined>} [env]
 */
export function loadEnv(file, env = process.env) {
  if (!existsSync(file)) return
  const text = readFileSync(file, 'utf8').replace(/^﻿/, '')
  for (const [name, value] of Object.entries(util.parseEnv(text))) {
    if (env[name] === undefined) env[name] = value
  }
}
