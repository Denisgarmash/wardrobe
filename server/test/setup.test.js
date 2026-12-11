import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { X509Certificate } from 'node:crypto'
import { certPaths, daysLeft, legoArgs, needsRenewal } from '../src/cert.js'
import { loadOrCreateKey } from '../src/key.js'

const pem = await readFile(new URL('./fixtures/test-cert.pem', import.meta.url), 'utf8')
const expires = new X509Certificate(pem).validToDate.getTime()
const DAY = 24 * 60 * 60 * 1000

test('a key is made on the first start and kept for the next ones', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'wardrobe-key-'))
  try {
    const file = join(dir, 'key.txt')
    const first = await loadOrCreateKey(file)
    assert.equal(first.created, true)
    assert.match(first.key, /^[A-Za-z0-9_-]{43}$/)
    const second = await loadOrCreateKey(file)
    assert.deepEqual(second, { key: first.key, created: false })
    assert.notEqual((await loadOrCreateKey(join(dir, 'other.txt'))).key, first.key)
  } finally {
    await rm(dir, { recursive: true })
  }
})

test('a key file that was emptied or cut short gets a new key', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'wardrobe-key-'))
  try {
    const file = join(dir, 'key.txt')
    await writeFile(file, '  \n')
    const made = await loadOrCreateKey(file)
    assert.equal(made.created, true)
    await writeFile(file, 'short\n')
    assert.equal((await loadOrCreateKey(file)).created, true)
    // Spaces and a line break around a good key, as an editor leaves them, are fine.
    await writeFile(file, `  ${made.key}\r\n`)
    assert.deepEqual(await loadOrCreateKey(file), { key: made.key, created: false })
  } finally {
    await rm(dir, { recursive: true })
  }
})

test('days left on a certificate', () => {
  assert.equal(daysLeft(pem, expires - 45 * DAY), 45)
  assert.equal(daysLeft(pem, expires - 45 * DAY - 1000), 45)
  assert.equal(daysLeft(pem, expires + 3 * DAY) < 0, true)
})

test('a certificate is renewed when under 30 days are left, when there is none, and when it cannot be read', () => {
  assert.equal(needsRenewal(pem, expires - 31 * DAY), false)
  assert.equal(needsRenewal(pem, expires - 30 * DAY), false)
  assert.equal(needsRenewal(pem, expires - 30 * DAY + 1000), true)
  assert.equal(needsRenewal(pem, expires + DAY), true)
  assert.equal(needsRenewal(undefined, Date.now()), true)
  assert.equal(needsRenewal('not a certificate', Date.now()), true)
})

test('lego is asked for a certificate through the Spaceship DNS, renewing 30 days ahead', () => {
  assert.deepEqual(legoArgs({ domain: 'pc.example.org', email: 'me@example.org', path: 'C:\\w\\certs' }), [
    'run',
    '--accept-tos',
    '--email', 'me@example.org',
    '--dns', 'spaceship',
    '--domains', 'pc.example.org',
    '--path', 'C:\\w\\certs',
    '--renew-days', '30',
    '--no-random-sleep',
  ])
})

test('the certificate and its key are where lego puts them', () => {
  const paths = certPaths('certs', 'pc.example.org')
  assert.equal(paths.cert, join('certs', 'certificates', 'pc.example.org.crt'))
  assert.equal(paths.key, join('certs', 'certificates', 'pc.example.org.key'))
})
