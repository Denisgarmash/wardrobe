// Starts the cut-out server: certificate first, then HTTPS on the home network.
import './check-node.js'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:https'
import { networkInterfaces } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from './app.js'
import { certPaths, ensureCertificate, expiryLine, legoArgs } from './cert.js'
import { loadEnv } from './env.js'
import { loadOrCreateKey } from './key.js'
import { homeAddresses } from './net.js'
import { createRemover } from './remover.js'
import { keepServing, portFrom, tune } from './serving.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
loadEnv(join(root, '.env'))

const domain = process.env.DOMAIN || 'pc.garderobchik.site'
const origin = process.env.APP_ORIGIN || 'https://denisgarmash.github.io'
const certDir = join(root, 'certs')
const paths = certPaths(certDir, domain)

function fail(message) {
  console.error(`\n[помилка] ${message}\n`)
  process.exit(1)
}

let port
try {
  port = portFrom(process.env.PORT)
} catch (e) {
  fail(e.message)
}

/** lego.exe beside the server on Windows; otherwise whatever `lego` the system has. */
function legoBinary() {
  const local = join(root, process.platform === 'win32' ? 'lego.exe' : 'lego')
  return existsSync(local) ? local : 'lego'
}

function renew() {
  for (const name of ['SPACESHIP_API_KEY', 'SPACESHIP_API_SECRET', 'LEGO_EMAIL']) {
    if (!process.env[name]) return Promise.reject(new Error(`у файлі .env немає ${name}`))
  }
  console.log('Отримую сертифікат через lego, це може зайняти кілька хвилин…')
  return new Promise((resolve, reject) => {
    const args = legoArgs({ domain, email: process.env.LEGO_EMAIL, path: certDir })
    const child = spawn(legoBinary(), args, { stdio: 'inherit', env: process.env })
    child.on('error', (e) =>
      reject(e.code === 'ENOENT' ? new Error('не знайдено lego.exe у папці server') : e),
    )
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`lego завершився з кодом ${code}`))))
  })
}

async function read() {
  try {
    const [cert, key] = await Promise.all([readFile(paths.cert, 'utf8'), readFile(paths.key, 'utf8')])
    return { cert, key }
  } catch {
    return undefined
  }
}

/** Which address of this PC goes into the DNS record: the one the home router gave it. */
function addressLines() {
  const { likely, other } = homeAddresses(networkInterfaces())
  const lines = []
  if (likely.length === 1) lines.push(`Адреса цього ПК в домашній мережі (вона має бути в DNS-записі): ${likely[0]}`)
  else if (likely.length > 1) lines.push(`Адреси цього ПК в домашній мережі (одна з них має бути в DNS-записі): ${likely.join(', ')}`)
  else lines.push('Адресу цього ПК в домашній мережі не знайдено: перевір підключення до роутера.')
  if (other.length) lines.push(`Не для DNS-запису (віртуальні адаптери, VPN): ${other.join(', ')}`)
  return lines
}

const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))

const tls = await ensureCertificate({ read, renew, warn: (line) => console.warn(`[увага] ${line}`), now: Date.now() }).catch(
  (e) => fail(`Немає сертифіката: ${e instanceof Error ? e.message : e}. Дивись README.md, розділ «Якщо щось не так».`),
)

const remover = await createRemover().catch((e) =>
  fail(`Не вдалося завантажити модель: ${e instanceof Error ? e.message : e}. Запусти "npm install" у папці server.`),
)

const { key, created } = await loadOrCreateKey(join(root, 'key.txt'))

const log = (line) => console.log(`${new Date().toLocaleTimeString()} ${line}`)
const app = createApp({ key, origin, remover, version, log })
const server = createServer({ cert: tls.cert, key: tls.key }, app)
tune(server)

server.on('error', (e) =>
  fail(e.code === 'EADDRINUSE' ? `Порт ${port} зайнятий: сервер уже запущено в іншому вікні?` : String(e)),
)

server.listen(port, '0.0.0.0', () => {
  console.log(`\nСервер вирізання працює: https://${domain}:${port}`)
  for (const line of addressLines()) console.log(line)
  console.log(expiryLine(tls.cert, Date.now()))
  console.log(created ? '\nСтворено новий ключ. Впиши його в додатку: Налаштування → Сервер вирізання.' : '\nКлюч для додатка:')
  console.log(`\n    ${key}\n`)
  console.log('Щоб зупинити сервер, закрий це вікно або натисни Ctrl+C.')
  // From here on a fault in one request is written down and the server goes on. Faults during the start
  // above still end it, with their reason.
  keepServing(process, log)
})
