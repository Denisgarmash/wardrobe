const DEFAULT_PORT = 8787

/**
 * The port from the PORT setting, or the usual one. A value that is not a port is an error with words the
 * owner can act on.
 *
 * @param {string | undefined} value
 */
export function portFrom(value) {
  if (value === undefined || value.trim() === '') return DEFAULT_PORT
  const port = Number(value)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT у файлі .env має бути числом від 1 до 65535, а там "${value}"`)
  }
  return port
}

/**
 * Limits on what a connection may take: a sender that drips its request is dropped, and only so many
 * may be connected at once. The home network has a handful of devices; this is plenty.
 *
 * @param {{ requestTimeout: number, headersTimeout: number, maxConnections?: number }} server
 */
export function tune(server) {
  server.requestTimeout = 60_000
  server.headersTimeout = 15_000
  server.maxConnections = 64
}

/**
 * A fault nobody caught is written down and the server goes on: one bad request must not end the
 * evening's work.
 *
 * @param {{ on(event: string, listener: (error: unknown) => void): unknown }} proc
 * @param {(line: string) => void} log
 */
export function keepServing(proc, log) {
  const say = (error) => log(`unexpected fault, the server goes on: ${error instanceof Error ? (error.stack ?? error.message) : error}`)
  proc.on('uncaughtException', say)
  proc.on('unhandledRejection', say)
}
