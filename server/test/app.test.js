import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { after, before, beforeEach, test } from 'node:test'
import { createApp } from '../src/app.js'

const KEY = 'right-key'
const ORIGIN = 'https://app.example'
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8])
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])
const WEBP = Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1')

/** What the fake remover was asked to do, and how it should behave. */
let calls
let behaviour
const remover = {
  async remove(bytes, mime) {
    calls.push({ bytes, mime })
    return behaviour(bytes, mime)
  },
}

let server
let base

before(async () => {
  const app = createApp({ key: KEY, origin: ORIGIN, remover, version: '9.9.9', maxBytes: 1024, maxWaiting: 2 })
  server = createServer(app)
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  base = `http://127.0.0.1:${server.address().port}`
})

after(() => new Promise((done) => server.close(done)))

beforeEach(() => {
  calls = []
  behaviour = async () => Buffer.from('cut-out')
})

function post(body, headers = {}, init = {}) {
  return fetch(`${base}/cutout`, {
    ...init,
    method: 'POST',
    body,
    headers: { authorization: `Bearer ${KEY}`, 'content-type': 'image/jpeg', origin: ORIGIN, ...headers },
  })
}

test('health says the server is up, with its version, without a key', async () => {
  const res = await fetch(`${base}/health`, { headers: { origin: ORIGIN } })
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { ok: true, version: '9.9.9' })
  assert.equal(res.headers.get('access-control-allow-origin'), ORIGIN)
})

test('health tells whether the key that came with it is the right one', async () => {
  const right = await fetch(`${base}/health`, { headers: { authorization: `Bearer ${KEY}` } })
  assert.equal((await right.json()).keyOk, true)
  const wrong = await fetch(`${base}/health`, { headers: { authorization: 'Bearer nope' } })
  assert.equal(wrong.status, 200)
  assert.equal((await wrong.json()).keyOk, false)
})

test('a photo comes back as a PNG cut-out', async () => {
  const res = await post(JPEG)
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('content-type'), 'image/png')
  assert.equal(Buffer.from(await res.arrayBuffer()).toString(), 'cut-out')
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0], { bytes: JPEG, mime: 'image/jpeg' })
})

test('PNG and WebP photos are taken too', async () => {
  assert.equal((await post(PNG, { 'content-type': 'image/png' })).status, 200)
  assert.equal((await post(WEBP, { 'content-type': 'image/webp' })).status, 200)
  assert.deepEqual(calls.map((c) => c.mime), ['image/png', 'image/webp'])
})

test('a wrong key is refused and the photo never reaches the remover', async () => {
  for (const authorization of ['Bearer wrong-key', 'Bearer ', 'right-key', `Basic ${KEY}`, `Bearer ${KEY}x`]) {
    const res = await post(JPEG, { authorization })
    assert.equal(res.status, 401, authorization)
  }
  const none = await fetch(`${base}/cutout`, { method: 'POST', body: JPEG, headers: { 'content-type': 'image/jpeg' } })
  assert.equal(none.status, 401)
  assert.equal(calls.length, 0)
})

test('something that is not a photo is refused', async () => {
  assert.equal((await post(Buffer.from('hello, I am text'), { 'content-type': 'text/plain' })).status, 415)
  assert.equal((await post(JPEG, { 'content-type': 'image/gif' })).status, 415)
  // The header says photo, the bytes say otherwise.
  assert.equal((await post(Buffer.from('<svg onload=alert(1)>'), { 'content-type': 'image/png' })).status, 415)
  assert.equal((await post(Buffer.alloc(0))).status, 415)
  assert.equal(calls.length, 0)
})

test('the kind of photo is told by its bytes, not by the header', async () => {
  await post(PNG, { 'content-type': 'image/jpeg' })
  assert.equal(calls[0].mime, 'image/png')
})

test('a photo over the limit is refused', async () => {
  const big = Buffer.concat([JPEG, Buffer.alloc(1100)])
  const res = await post(big)
  assert.equal(res.status, 413)
  assert.equal(calls.length, 0)
})

test('a photo over the limit sent without a length is refused as well', async () => {
  const chunks = [JPEG, Buffer.alloc(600), Buffer.alloc(600)]
  const body = new ReadableStream({
    pull(controller) {
      const next = chunks.shift()
      if (next) controller.enqueue(next)
      else controller.close()
    },
  })
  const res = await post(body, {}, { duplex: 'half' })
  assert.equal(res.status, 413)
  assert.equal(calls.length, 0)
})

test('a photo the remover cannot handle gives a plain refusal, not a crash', async () => {
  behaviour = async () => {
    throw new Error('Input buffer contains unsupported image format')
  }
  const res = await post(JPEG)
  assert.equal(res.status, 422)
  assert.deepEqual(await res.json(), { error: 'bad-photo' })
  // And the server keeps working.
  behaviour = async () => Buffer.from('fine')
  assert.equal((await post(JPEG)).status, 200)
})

test('photos are cut out one at a time, in the order they came', async () => {
  let inside = 0
  let most = 0
  const order = []
  behaviour = async (bytes) => {
    inside++
    most = Math.max(most, inside)
    await new Promise((done) => setTimeout(done, 20))
    order.push(bytes[bytes.length - 1])
    inside--
    return Buffer.from('ok')
  }
  const first = post(Buffer.concat([JPEG, Buffer.from([1])]))
  await new Promise((done) => setTimeout(done, 5))
  const second = post(Buffer.concat([JPEG, Buffer.from([2])]))
  await new Promise((done) => setTimeout(done, 5))
  const third = post(Buffer.concat([JPEG, Buffer.from([3])]))
  const results = await Promise.all([first, second, third])
  assert.deepEqual(results.map((r) => r.status), [200, 200, 200])
  assert.equal(most, 1)
  assert.deepEqual(order, [1, 2, 3])
})

test('when too many photos are waiting, the next one is told to come back later', async () => {
  let release
  const gate = new Promise((done) => (release = done))
  behaviour = async () => {
    await gate
    return Buffer.from('ok')
  }
  const held = [post(JPEG), post(JPEG), post(JPEG)]
  await new Promise((done) => setTimeout(done, 30))
  const extra = await post(JPEG)
  assert.equal(extra.status, 503)
  release()
  assert.deepEqual((await Promise.all(held)).map((r) => r.status), [200, 200, 200])
})

test('the browser is told that only the app may call the server', async () => {
  const res = await fetch(`${base}/cutout`, {
    method: 'OPTIONS',
    headers: { origin: ORIGIN, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,content-type' },
  })
  assert.equal(res.status, 204)
  assert.equal(res.headers.get('access-control-allow-origin'), ORIGIN)
  assert.match(res.headers.get('access-control-allow-methods'), /POST/)
  assert.match(res.headers.get('access-control-allow-headers').toLowerCase(), /authorization/)
  assert.equal(res.headers.get('vary'), 'Origin')
})

test('another site gets no permission', async () => {
  const preflight = await fetch(`${base}/cutout`, { method: 'OPTIONS', headers: { origin: 'https://evil.example' } })
  assert.equal(preflight.headers.get('access-control-allow-origin'), null)
  const res = await post(JPEG, { origin: 'https://evil.example' })
  assert.equal(res.status, 403)
  assert.equal(res.headers.get('access-control-allow-origin'), null)
  assert.equal(calls.length, 0)
})

test('errors carry the permission too, so the app can read them', async () => {
  const res = await post(JPEG, { authorization: 'Bearer wrong' })
  assert.equal(res.headers.get('access-control-allow-origin'), ORIGIN)
})

test('anything else is not found', async () => {
  assert.equal((await fetch(`${base}/`)).status, 404)
  assert.equal((await fetch(`${base}/cutout`)).status, 405)
  assert.equal((await fetch(`${base}/health`, { method: 'POST' })).status, 405)
})
