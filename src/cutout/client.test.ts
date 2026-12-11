import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { img } from '../test/db'
import { checkServer, cutOut, usableAddress, CutoutError, DEFAULT_SERVER_URL, serverBase } from './client'

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const png = (bytes = [9, 9, 9]) =>
  new Response(new Uint8Array(bytes), { status: 200, headers: { 'content-type': 'image/png' } })

async function codeOf(run: Promise<unknown>): Promise<string> {
  const error = await run.then(
    () => undefined,
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(CutoutError)
  return (error as CutoutError).code
}

test('the address falls back to the home PC and loses spaces and trailing slashes', () => {
  expect(serverBase(undefined)).toBe(DEFAULT_SERVER_URL)
  expect(serverBase('   ')).toBe(DEFAULT_SERVER_URL)
  expect(serverBase(' https://pc.example:1/ ')).toBe('https://pc.example:1')
  expect(DEFAULT_SERVER_URL).toBe('https://pc.garderobchik.site:8787')
})

test('a server that answers with the right key is on', async () => {
  fetchMock.mockResolvedValue(json({ ok: true, version: '1', keyOk: true }))
  expect(await checkServer('https://pc.example:1/', 'secret')).toBe('on')
  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe('https://pc.example:1/health')
  expect(new Headers(init?.headers).get('authorization')).toBe('Bearer secret')
  expect(init?.cache).toBe('no-store')
})

test('a server that answers but does not know the key says so', async () => {
  fetchMock.mockResolvedValue(json({ ok: true, version: '1', keyOk: false }))
  expect(await checkServer('https://pc.example:1', 'old')).toBe('key')
})

test('a server that does not answer, answers with an error or with something else is off', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  expect(await checkServer('https://pc.example:1', 'k')).toBe('off')
  fetchMock.mockResolvedValueOnce(json({ error: 'x' }, 500))
  expect(await checkServer('https://pc.example:1', 'k')).toBe('off')
  fetchMock.mockResolvedValueOnce(new Response('<html>router login</html>', { status: 200 }))
  expect(await checkServer('https://pc.example:1', 'k')).toBe('off')
  fetchMock.mockResolvedValueOnce(json({ hello: 'world' }))
  expect(await checkServer('https://pc.example:1', 'k')).toBe('off')
})

test('an address that is not an address is off, without a request', async () => {
  expect(await checkServer('not an address', 'k')).toBe('off')
  expect(await checkServer('http://pc.example:1', 'k')).toBe('off')
  expect(fetchMock).not.toHaveBeenCalled()
})

test('the check gives up after four seconds', async () => {
  vi.useFakeTimers()
  fetchMock.mockImplementation(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
      }),
  )
  const check = checkServer('https://pc.example:1', 'k')
  await vi.advanceTimersByTimeAsync(3900)
  let done = false
  void check.then(() => (done = true))
  await vi.advanceTimersByTimeAsync(0)
  expect(done).toBe(false)
  await vi.advanceTimersByTimeAsync(200)
  expect(await check).toBe('off')
})

test('a photo goes to the server with the key and comes back as a PNG', async () => {
  fetchMock.mockResolvedValue(png([7, 8, 9]))
  const result = await cutOut('https://pc.example:1/', 'secret', img(1, 'image/webp'))
  expect([...new Uint8Array(result.bytes)]).toEqual([7, 8, 9])
  expect(result.mime).toBe('image/png')
  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe('https://pc.example:1/cutout')
  expect(init?.method).toBe('POST')
  const headers = new Headers(init?.headers)
  expect(headers.get('authorization')).toBe('Bearer secret')
  expect(headers.get('content-type')).toBe('image/webp')
  expect([...new Uint8Array(await (init!.body as Blob).arrayBuffer())]).toEqual([1, 1, 1])
})

test('each kind of failure gets its own name', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  expect(await codeOf(cutOut('https://pc.example:1', 'k', img(1)))).toBe('offline')
  fetchMock.mockResolvedValueOnce(json({ error: 'wrong-key' }, 401))
  expect(await codeOf(cutOut('https://pc.example:1', 'k', img(1)))).toBe('key')
  for (const status of [413, 415, 422]) {
    fetchMock.mockResolvedValueOnce(json({ error: 'x' }, status))
    expect(await codeOf(cutOut('https://pc.example:1', 'k', img(1)))).toBe('photo')
  }
  for (const status of [403, 404, 500, 503]) {
    fetchMock.mockResolvedValueOnce(json({ error: 'x' }, status))
    expect(await codeOf(cutOut('https://pc.example:1', 'k', img(1)))).toBe('server')
  }
})

test('an answer that is not a picture counts as a server failure', async () => {
  fetchMock.mockResolvedValueOnce(new Response('<html>router login</html>', { status: 200, headers: { 'content-type': 'text/html' } }))
  expect(await codeOf(cutOut('https://pc.example:1', 'k', img(1)))).toBe('server')
  fetchMock.mockResolvedValueOnce(new Response(new Uint8Array(0), { status: 200, headers: { 'content-type': 'image/png' } }))
  expect(await codeOf(cutOut('https://pc.example:1', 'k', img(1)))).toBe('server')
})

test('without a key or with a bad address nothing is sent', async () => {
  expect(await codeOf(cutOut('https://pc.example:1', '', img(1)))).toBe('key')
  expect(await codeOf(cutOut('not an address', 'k', img(1)))).toBe('offline')
  expect(await codeOf(cutOut('http://192.168.1.5:8787', 'k', img(1)))).toBe('offline')
  expect(fetchMock).not.toHaveBeenCalled()
})

test('an address typed without https:// gets it; plain http is not usable', () => {
  expect(serverBase('pc.example:1')).toBe('https://pc.example:1')
  expect(serverBase(' pc.example:1/ ')).toBe('https://pc.example:1')
  expect(serverBase('http://192.168.1.5:8787')).toBe('http://192.168.1.5:8787')
  expect(usableAddress('https://pc.example:1')).toBe(true)
  expect(usableAddress('http://192.168.1.5:8787')).toBe(false)
  expect(usableAddress('http://localhost:8787')).toBe(true)
  expect(usableAddress('https://not an address')).toBe(false)
})

test('a key with letters a request cannot carry is a wrong key, not a dead server', async () => {
  expect(await checkServer('https://pc.example:1', 'ключ')).toBe('key')
  expect(await codeOf(cutOut('https://pc.example:1', 'ключ', img(1)))).toBe('key')
  expect(await codeOf(cutOut('https://pc.example:1', 'two words', img(1)))).toBe('key')
  expect(fetchMock).not.toHaveBeenCalled()
})

/** A request that never answers, and fails the way fetch does when its signal fires. */
function hanging() {
  fetchMock.mockImplementation(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
      }),
  )
}

test('a cut-out can be called off while the server is silent', async () => {
  hanging()
  const stop = new AbortController()
  const run = codeOf(cutOut('https://pc.example:1', 'k', img(1), stop.signal))
  await Promise.resolve()
  stop.abort()
  expect(await run).toBe('stopped')
})

test('a cut-out called off before it starts sends nothing', async () => {
  const stop = new AbortController()
  stop.abort()
  expect(await codeOf(cutOut('https://pc.example:1', 'k', img(1), stop.signal))).toBe('stopped')
  expect(fetchMock).not.toHaveBeenCalled()
})

test('a server that answers the check but then takes over two minutes is a server failure, not "off"', async () => {
  vi.useFakeTimers()
  hanging()
  const run = codeOf(cutOut('https://pc.example:1', 'k', img(1)))
  await vi.advanceTimersByTimeAsync(2 * 60 * 1000 + 100)
  expect(await run).toBe('server')
})
