import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createServer } from 'node:http'
import { readFile, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, beforeEach, test } from 'node:test'
import { createApp } from '../src/app.js'
import { loadEnv } from '../src/env.js'
import { keepServing, portFrom, tune } from '../src/serving.js'
import { dimensions } from '../src/size.js'
import { jpeg, png, webp } from './photos.js'

const KEY = 'right-key'
const ORIGIN = 'https://app.example'

let calls
let behaviour
let running
let mostAtOnce
const remover = {
  async remove(bytes, mime) {
    calls.push({ bytes, mime })
    running++
    mostAtOnce = Math.max(mostAtOnce, running)
    try {
      return await behaviour(bytes, mime)
    } finally {
      running--
    }
  },
}

const servers = []
async function serve(options = {}) {
  const lines = []
  const app = createApp({ key: KEY, origin: ORIGIN, remover, version: '9.9.9', log: (line) => lines.push(line), ...options })
  const server = createServer(app)
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  servers.push(server)
  return { base: `http://127.0.0.1:${server.address().port}`, port: server.address().port, lines, app }
}

after(() => Promise.all(servers.map((server) => new Promise((done) => (server.closeAllConnections(), server.close(done))))))

beforeEach(() => {
  calls = []
  running = 0
  mostAtOnce = 0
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
  for (let i = 0; i < 400 && !check(); i++) await new Promise((done) => setTimeout(done, 5))
  assert.ok(check(), 'waited too long')
}

/** Sends raw text over a socket and gives back everything the server answered before closing. */
function raw(port, text) {
  return new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1', () => socket.write(text))
    let answer = ''
    socket.on('data', (chunk) => (answer += chunk))
    socket.on('close', () => resolve(answer))
    socket.on('error', reject)
  })
}

test('a request line that is not an address gets 400 and the server lives on', async () => {
  const { base, port } = await serve()
  for (const target of ['//', 'http://[', '/\\\\']) {
    const answer = await raw(port, `GET ${target} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`)
    assert.match(answer, /^HTTP\/1\.1 (400|404) /, target)
  }
  assert.match(await raw(port, 'GET // HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n'), /^HTTP\/1\.1 400 /)
  assert.equal((await fetch(`${base}/health`)).status, 200)
})

test('a fault inside the handler is answered with 500 and logged, and the server lives on', async () => {
  // A version that cannot be written out makes the health answer itself fail.
  const broken = { toJSON() { throw new Error('boom') } }
  const { base, lines } = await serve({ version: broken })
  const res = await fetch(`${base}/health`)
  assert.equal(res.status, 500)
  assert.deepEqual(await res.json(), { error: 'server' })
  assert.ok(lines.some((line) => line.includes('boom')), lines.join('\n'))
  assert.equal((await fetch(`${base}/nowhere`)).status, 404)
})

test('faults nobody caught are logged and the process is kept', () => {
  const fake = new EventEmitter()
  const lines = []
  keepServing(fake, (line) => lines.push(line))
  fake.emit('uncaughtException', new Error('first'))
  fake.emit('unhandledRejection', new Error('second'))
  assert.equal(lines.length, 2)
  assert.match(lines[0], /first/)
  assert.match(lines[1], /second/)
})

test('while a cut-out that took too long is still running, nothing starts beside it', async () => {
  const { base, lines } = await serve({ removeTimeoutMs: 60, stuckWarnMs: 150 })
  let release = () => {}
  behaviour = () => new Promise((resolve) => (release = () => resolve(Buffer.from('late'))))
  const stuck = await post(base, jpeg(100))
  assert.equal(stuck.status, 504)
  assert.deepEqual(await stuck.json(), { error: 'timeout' })

  // The model is still busy with the first one: the next ones are told so, and it is not started again.
  behaviour = async () => Buffer.from('cut-out')
  for (let i = 0; i < 3; i++) {
    const res = await post(base, jpeg(100))
    assert.equal(res.status, 503)
    assert.deepEqual(await res.json(), { error: 'busy' })
  }
  assert.equal(calls.length, 1)
  assert.equal(mostAtOnce, 1)

  // If it goes on like this, the owner is told to restart.
  await until(() => lines.some((line) => /restart/i.test(line)))

  release()
  await until(() => running === 0)
  assert.equal((await post(base, jpeg(100))).status, 200)
  assert.equal(calls.length, 2)
  assert.equal(mostAtOnce, 1)
})

test('photos already in line behind one that got stuck are told the server is busy', async () => {
  const { base } = await serve({ removeTimeoutMs: 80 })
  let release = () => {}
  behaviour = () => new Promise((resolve) => (release = () => resolve(Buffer.from('late'))))
  const first = post(base, jpeg(100))
  await until(() => calls.length === 1)
  const second = post(base, jpeg(200))
  assert.equal((await first).status, 504)
  assert.equal((await second).status, 503)
  assert.equal(calls.length, 1)
  release()
})

test('a photo whose sender left while it waited in line is not cut out', async () => {
  const { base, app } = await serve()
  let release = () => {}
  behaviour = () => new Promise((resolve) => (release = () => resolve(Buffer.from('cut-out'))))
  const first = post(base, jpeg(100))
  await until(() => calls.length === 1)

  const leaving = new AbortController()
  const second = post(base, jpeg(200), {}, { signal: leaving.signal })
  // The whole photo has arrived and taken its place in line.
  await until(() => app.state().inLine === 2)
  leaving.abort()
  await assert.rejects(second, { name: 'AbortError' })
  // The server has seen the sender go.
  await until(() => app.state().left === 1)

  behaviour = async () => Buffer.from('cut-out')
  release()
  assert.equal((await first).status, 200)
  // A third one goes through, and the abandoned one never reached the remover.
  assert.equal((await post(base, jpeg(300))).status, 200)
  assert.deepEqual(calls.map((call) => call.bytes.length), [100, 300])
  assert.equal(app.state().inLine, 0)
})

test('a body that goes on far past the limit is cut off by the server, which then goes on answering', async () => {
  const { base, port } = await serve({ maxBytes: 1024, maxDrain: 64 * 1024 })
  // 256 MB promised and sent with a wrong key: the server reads 64 KB, then closes without an answer.
  const answer = await new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1')
    let got = ''
    let sent = 0
    const chunk = Buffer.alloc(64 * 1024, 7)
    socket.on('connect', () => {
      socket.write(`POST /cutout HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer nope\r\nContent-Type: image/jpeg\r\nContent-Length: ${256 * 1024 * 1024}\r\n\r\n`)
      const more = () => {
        if (socket.destroyed || sent >= 256 * 1024 * 1024) return
        sent += chunk.length
        socket.write(chunk, () => setImmediate(more))
      }
      more()
    })
    socket.on('data', (data) => (got += data))
    socket.on('error', () => {})
    socket.on('close', () => resolve({ got, sent }))
    setTimeout(() => reject(new Error('the server never closed the connection')), 5000).unref()
  })
  assert.equal(answer.got, '', 'no answer is sent to a sender that is cut off')
  assert.ok(answer.sent < 256 * 1024 * 1024, `the whole body was read: ${answer.sent}`)
  assert.equal(calls.length, 0)
  assert.equal((await fetch(`${base}/health`)).status, 200)
})

test('a picture whose size cannot be read from its header is refused, not handed to the model', async () => {
  const { base } = await serve()
  // A JPEG by its first bytes, with nothing readable after them.
  const noFrame = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 7)])
  // A PNG whose first block is not the header block.
  const noHeader = png()
  noHeader.write('tEXt', 12, 'latin1')
  for (const [body, type] of [[noFrame, 'image/jpeg'], [noHeader, 'image/png'], [Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1'), 'image/webp']]) {
    const res = await post(base, body, { 'content-type': type })
    assert.equal(res.status, 415, type)
    assert.deepEqual(await res.json(), { error: 'not-a-photo' })
  }
  assert.equal(calls.length, 0)
  assert.equal((await post(base, webp(), { 'content-type': 'image/webp' })).status, 200)
})

test('the size of a JPEG is found past blocks that carry no length', () => {
  // Start, a restart marker and a TEM marker (neither has a length), a comment block, then the frame header.
  const bytes = Buffer.from([
    0xff, 0xd8, 0xff, 0xd0, 0xff, 0x01, 0xff, 0xfe, 0x00, 0x04, 0x41, 0x42, 0xff, 0xc2, 0x00, 0x11, 0x08, 0x0b, 0xb8, 0x0f, 0xa0, 0x03,
  ])
  assert.deepEqual(dimensions(bytes), { width: 4000, height: 3000 })
  assert.deepEqual(dimensions(jpeg(100, 1280, 960)), { width: 1280, height: 960 })
})

test('the server gives up on slow senders and limits how many connect at once', () => {
  const server = { requestTimeout: 300_000, headersTimeout: 60_000, maxConnections: undefined }
  tune(server)
  assert.equal(server.requestTimeout, 60_000)
  assert.equal(server.headersTimeout, 15_000)
  assert.equal(server.maxConnections, 64)
})

test('a port that is not a port is said in plain words', () => {
  assert.equal(portFrom(undefined), 8787)
  assert.equal(portFrom(''), 8787)
  assert.equal(portFrom('9000'), 9000)
  for (const bad of ['abc', '0', '70000', '87.5', '-1']) assert.throws(() => portFrom(bad), /PORT/, bad)
})

test('the byte-order mark is written as an escape in the source, not as invisible bytes', async () => {
  for (const file of ['../src/env.js', './review.test.js', './review2.test.js']) {
    const bytes = await readFile(new URL(file, import.meta.url))
    assert.equal(bytes.includes(Buffer.from([0xef, 0xbb, 0xbf])), false, file)
  }
})

test('.env saved as UTF-16 by PowerShell is read too', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'wardrobe-env-'))
  try {
    const file = join(dir, '.env')
    await writeFile(file, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('FIRST_ONE=abc\r\nQUOTED="a#b"\r\n', 'utf16le')]))
    const env = {}
    loadEnv(file, env)
    assert.deepEqual(env, { FIRST_ONE: 'abc', QUOTED: 'a#b' })
  } finally {
    await rm(dir, { recursive: true })
  }
})

test('the example .env and the guide say to quote a value with a # in it', async () => {
  assert.match(await readFile(new URL('../.env.example', import.meta.url), 'utf8'), /#.*quot/i)
  assert.match(await readFile(new URL('../README.md', import.meta.url), 'utf8'), /лапк/)
})
