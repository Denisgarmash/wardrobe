import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { after, before, beforeEach, test } from 'node:test'
import { createApp, readBody } from '../src/app.js'
import { expiryLine } from '../src/cert.js'
import { loadEnv } from '../src/env.js'
import { homeAddresses } from '../src/net.js'
import { nodeProblem } from '../src/node-version.js'
import { dimensions } from '../src/size.js'

const KEY = 'right-key'
const ORIGIN = 'https://app.example'
const MB = 1024 * 1024

/** A JPEG by its first bytes, padded to the size asked for. */
function jpeg(size) {
  const bytes = Buffer.alloc(size, 7)
  bytes.set([0xff, 0xd8, 0xff, 0xe0], 0)
  return bytes
}

/** The start of a PNG that says it is `width` by `height`. */
function png(width, height) {
  const bytes = Buffer.alloc(64)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
  bytes.writeUInt32BE(13, 8)
  bytes.write('IHDR', 12, 'latin1')
  bytes.writeUInt32BE(width, 16)
  bytes.writeUInt32BE(height, 20)
  return bytes
}

let calls
let behaviour
const remover = {
  async remove(bytes, mime) {
    calls.push({ bytes, mime })
    return behaviour(bytes, mime)
  },
}

const servers = []
async function serve(options = {}) {
  const app = createApp({ key: KEY, origin: ORIGIN, remover, version: '9.9.9', ...options })
  const server = createServer(app)
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  servers.push(server)
  return `http://127.0.0.1:${server.address().port}`
}

/** The real limits: 32 MiB a photo. */
let real
/** Small limits, so the edges are cheap to reach. */
let small
/** Small limits, but the usual patience with the model. */
let patient

before(async () => {
  real = await serve()
  patient = await serve({ maxBytes: 1024, maxWaiting: 2 })
  small = await serve({ maxBytes: 1024, maxDrain: 64 * 1024, maxWaiting: 2, maxPixels: 1_000_000, removeTimeoutMs: 80 })
})

after(() => Promise.all(servers.map((server) => new Promise((done) => (server.closeAllConnections(), server.close(done))))))

beforeEach(() => {
  calls = []
  behaviour = async () => Buffer.from('cut-out')
})

function post(base, body, headers = {}, init = {}) {
  return fetch(`${base}/cutout`, {
    ...init,
    method: 'POST',
    body,
    headers: { authorization: `Bearer ${KEY}`, 'content-type': 'image/jpeg', origin: ORIGIN, ...headers },
  })
}

const until = async (check) => {
  for (let i = 0; i < 200 && !check(); i++) await new Promise((done) => setTimeout(done, 5))
  assert.ok(check(), 'waited too long')
}

test('a wrong key with a real-sized photo is told so every time, not cut off', async () => {
  const photo = jpeg(3 * MB)
  for (let i = 0; i < 20; i++) {
    const res = await post(real, photo, { authorization: 'Bearer nope' })
    assert.equal(res.status, 401, `request ${i}`)
    assert.deepEqual(await res.json(), { error: 'wrong-key' })
  }
  assert.equal(calls.length, 0)
})

test('a 40 MB photo is told it is too large every time, not cut off', async () => {
  const photo = jpeg(40 * MB)
  for (let i = 0; i < 3; i++) {
    const res = await post(real, photo)
    assert.equal(res.status, 413, `request ${i}`)
    assert.deepEqual(await res.json(), { error: 'too-large' })
  }
  assert.equal(calls.length, 0)
})

test('a body that goes on far past the limit is cut off instead of being read to the end', async () => {
  await assert.rejects(post(small, jpeg(4 * MB), { authorization: 'Bearer nope' }))
  assert.equal(calls.length, 0)
})

test('reading stops at the limit: the rest of an oversized photo is not kept or waited for', async () => {
  const stream = new PassThrough()
  const reading = readBody(stream, 1000)
  stream.write(Buffer.alloc(600))
  stream.write(Buffer.alloc(600))
  // The stream is still open and more is coming, yet the answer is already there.
  await assert.rejects(reading, { name: 'TooLarge' })
  assert.equal(stream.listenerCount('data'), 0)
  stream.destroy()
})

test('a photo whose sender left while it waited in line is not cut out', async () => {
  let release = () => {}
  behaviour = () => new Promise((resolve) => (release = () => resolve(Buffer.from('cut-out'))))
  const first = post(patient, jpeg(100))
  await until(() => calls.length === 1)

  const leaving = new AbortController()
  const second = post(patient, jpeg(200), {}, { signal: leaving.signal })
  // Long enough for the whole photo to arrive and take its place in line.
  await new Promise((done) => setTimeout(done, 50))
  leaving.abort()
  await assert.rejects(second)
  await new Promise((done) => setTimeout(done, 50))

  behaviour = async () => Buffer.from('cut-out')
  release()
  assert.equal((await first).status, 200)
  // A third one goes through, and the abandoned one never reached the remover.
  assert.equal((await post(patient, jpeg(300))).status, 200)
  assert.deepEqual(calls.map((call) => call.bytes.length), [100, 300])
})

test('a cut-out that takes too long is given up on, and the line moves', async () => {
  behaviour = () => new Promise(() => {})
  const stuck = await post(small, jpeg(100))
  assert.equal(stuck.status, 504)
  assert.deepEqual(await stuck.json(), { error: 'timeout' })
  behaviour = async () => Buffer.from('cut-out')
  assert.equal((await post(small, jpeg(100))).status, 200)
})

test('a picture with too many pixels is refused before the model sees it', async () => {
  const res = await post(small, png(2000, 2000), { 'content-type': 'image/png' })
  assert.equal(res.status, 413)
  assert.deepEqual(await res.json(), { error: 'too-large' })
  assert.equal(calls.length, 0)
  assert.equal((await post(small, png(1000, 1000), { 'content-type': 'image/png' })).status, 200)
})

test('the size of a picture is read from its first bytes', () => {
  assert.deepEqual(dimensions(png(4000, 3000)), { width: 4000, height: 3000 })

  // JPEG: an APP0 block, then the frame header.
  const jpg = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x0b, 0xb8, 0x0f, 0xa0, 0x03,
  ])
  assert.deepEqual(dimensions(jpg), { width: 4000, height: 3000 })

  const riff = (chunk, body) => Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBP' + chunk, 'latin1'), Buffer.alloc(4), body])
  // Lossy: frame tag, start code, 14-bit sizes.
  assert.deepEqual(
    dimensions(riff('VP8 ', Buffer.from([0, 0, 0, 0x9d, 0x01, 0x2a, 0xa0, 0x0f, 0xb8, 0x0b]))),
    { width: 4000, height: 3000 },
  )
  // Lossless: 14 bits of width minus one, then 14 bits of height minus one.
  const packed = Buffer.alloc(5)
  packed[0] = 0x2f
  packed.writeUInt32LE((3999 | (2999 << 14)) >>> 0, 1)
  assert.deepEqual(dimensions(riff('VP8L', packed)), { width: 4000, height: 3000 })
  // Extended: flags, then 24-bit sizes minus one.
  const extended = Buffer.alloc(10)
  extended.writeUIntLE(3999, 4, 3)
  extended.writeUIntLE(2999, 7, 3)
  assert.deepEqual(dimensions(riff('VP8X', extended)), { width: 4000, height: 3000 })

  assert.equal(dimensions(Buffer.from('not a picture at all')), undefined)
  assert.equal(dimensions(Buffer.from([0xff, 0xd8, 0xff])), undefined)
})

test('.env saved by an editor that adds a byte-order mark still gives its first line', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'wardrobe-env-'))
  try {
    const file = join(dir, '.env')
    await writeFile(file, '﻿FIRST_ONE=abc\r\nSECOND_ONE="d e"\r\n# note\r\nKEPT=from-file\r\n')
    const env = { KEPT: 'already-set' }
    loadEnv(file, env)
    assert.deepEqual(env, { FIRST_ONE: 'abc', SECOND_ONE: 'd e', KEPT: 'already-set' })
    // No file is not an error: the certificate step says what is missing.
    loadEnv(join(dir, 'none'), env)
  } finally {
    await rm(dir, { recursive: true })
  }
})

test('an old Node.js is named in plain words', () => {
  assert.match(nodeProblem('18.19.1'), /18\.19\.1/)
  assert.match(nodeProblem('18.19.1'), /22/)
  assert.match(nodeProblem('20.11.0'), /nodejs\.org/)
  assert.equal(nodeProblem('22.0.0'), undefined)
  assert.equal(nodeProblem('24.3.0'), undefined)
})

test('start.bat installs again after an install that was cut short, and stays plain ASCII', async () => {
  const bat = await readFile(new URL('../start.bat', import.meta.url), 'utf8')
  assert.match(bat, /if not exist "?node_modules\\@imgly\\background-removal-node\\package\.json"?/)
  assert.doesNotMatch(bat, /if not exist node_modules \(/)
  // eslint-disable-next-line no-control-regex
  assert.match(bat, /^[\x09\x0a\x0d\x20-\x7e]*$/)
})

test('the start says until when the certificate is good', async () => {
  const pem = await readFile(new URL('./fixtures/test-cert.pem', import.meta.url), 'utf8')
  const { X509Certificate } = await import('node:crypto')
  const expires = new X509Certificate(pem).validToDate
  const day = 24 * 60 * 60 * 1000
  const line = expiryLine(pem, expires.getTime() - 45 * day - 1000)
  assert.ok(line.includes(expires.toISOString().slice(0, 10)), line)
  assert.match(line, /45/)
})

test('of the addresses of the PC, the home one is told apart from virtual adapters and VPNs', () => {
  const v4 = (address, internal = false) => ({ address, family: 'IPv4', internal })
  const found = homeAddresses({
    'Loopback Pseudo-Interface 1': [v4('127.0.0.1', true)],
    Ethernet: [{ address: 'fe80::1', family: 'IPv6', internal: false }, v4('192.168.1.50')],
    'vEthernet (WSL (Hyper-V firewall))': [v4('172.29.96.1')],
    'VirtualBox Host-Only Network': [v4('192.168.56.1')],
    Tailscale: [v4('100.101.102.103')],
    'Ethernet 2': [v4('169.254.10.20')],
    'ProtonVPN TUN': [v4('10.2.0.2')],
  })
  assert.deepEqual(found, {
    likely: ['192.168.1.50'],
    other: ['172.29.96.1', '192.168.56.1', '100.101.102.103', '10.2.0.2'],
  })
  assert.deepEqual(homeAddresses({ 'Wi-Fi': [v4('10.0.0.7')] }), { likely: ['10.0.0.7'], other: [] })
})
