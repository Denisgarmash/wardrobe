import { X509Certificate } from 'node:crypto'
import { join } from 'node:path'

const DAY_MS = 24 * 60 * 60 * 1000
export const RENEW_DAYS = 30

/** Whole days until the certificate runs out. Negative when it already has. */
export function daysLeft(pem, now) {
  const expires = new X509Certificate(pem).validToDate.getTime()
  return Math.floor((expires - now) / DAY_MS)
}

/** True when there is no usable certificate or it has fewer than `minDays` days left. */
export function needsRenewal(pem, now, minDays = RENEW_DAYS) {
  if (!pem) return true
  try {
    return daysLeft(pem, now) < minDays
  } catch {
    return true
  }
}

/**
 * The arguments for lego (version 5): get the certificate, or renew it when it is close to running out.
 * The domain is proved through a DNS record, so nothing has to be reachable from the internet.
 * lego reads SPACESHIP_API_KEY and SPACESHIP_API_SECRET from the environment.
 */
export function legoArgs({ domain, email, path }) {
  return [
    'run',
    '--accept-tos',
    '--email', email,
    '--dns', 'spaceship',
    '--domains', domain,
    '--path', path,
    '--renew-days', String(RENEW_DAYS),
    '--no-random-sleep',
  ]
}

/** Where lego keeps the certificate (with its chain) and the private key. */
export function certPaths(path, domain) {
  return {
    cert: join(path, 'certificates', `${domain}.crt`),
    key: join(path, 'certificates', `${domain}.key`),
  }
}

/**
 * Makes sure there is a certificate to serve with: renews it when it is close to running out, and
 * carries on with the old one when the renewal fails but the certificate has not run out yet.
 *
 * @param {{
 *   read: () => Promise<{ cert: string, key: string } | undefined>,
 *   renew: () => Promise<void>,
 *   warn: (line: string) => void,
 *   now: number,
 * }} deps
 * @returns {Promise<{ cert: string, key: string }>}
 */
export async function ensureCertificate({ read, renew, warn, now }) {
  const current = await read()
  if (current && !needsRenewal(current.cert, now)) return current
  try {
    await renew()
  } catch (e) {
    const usable = current && !needsRenewal(current.cert, now, 1)
    if (!usable) throw e
    warn(`Сертифікат не вдалося оновити (${e instanceof Error ? e.message : e}). Старий ще діє, днів: ${daysLeft(current.cert, now)}.`)
    return current
  }
  const renewed = await read()
  if (!renewed || needsRenewal(renewed.cert, now, 1)) {
    throw new Error('lego finished, but there is no valid certificate file')
  }
  return renewed
}

/** A line for the start-up output: until when the certificate is good. */
export function expiryLine(pem, now) {
  const date = new X509Certificate(pem).validToDate.toISOString().slice(0, 10)
  return `Сертифікат діє до ${date} (ще днів: ${daysLeft(pem, now)}). Він оновлюється під час запуску сервера.`
}
