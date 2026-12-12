import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { crc32, deflateSync } from 'node:zlib'
// The real request handler of the cut-out server, with a pretend model behind it.
import { createApp } from '../server/src/app.js'
import { addThing, PHOTO, start } from './helpers'

const KEY = 'e2e-key'
const ORIGIN = 'http://localhost:4173'

interface Fake {
  url: string
  /** The kinds of the photos the server was asked to cut out. */
  seen: string[]
  stop(): Promise<void>
}

async function startServer(): Promise<Fake> {
  const cutout = await readFile(PHOTO)
  const seen: string[] = []
  const remover = {
    async remove(_bytes: Buffer, mime: string) {
      seen.push(mime)
      return cutout
    },
  }
  const server: Server = createServer(createApp({ key: KEY, origin: ORIGIN, remover, version: 'e2e' }))
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${port}`,
    seen,
    stop: () =>
      new Promise((done) => {
        server.closeAllConnections()
        server.close(() => done())
      }),
  }
}

async function connect(page: Page, url: string, key = KEY) {
  await page.getByRole('link', { name: 'Налаштування' }).click()
  await page.getByLabel('Адреса сервера').fill(url)
  await page.getByLabel('Ключ сервера').fill(key)
  await page.getByLabel('Ключ сервера').blur()
}

const back = (page: Page) => page.getByRole('link', { name: 'Назад' }).click()

test('with the server on, a new thing gets its cut-out by itself', async ({ page }) => {
  const server = await startServer()
  try {
    await start(page)
    await connect(page, server.url)
    await expect(page.getByText('Сервер на зв’язку')).toBeVisible()
    await back(page)
    await addThing(page, { type: 'Джинси' })
    await page.getByRole('link', { name: /Джинси/ }).click()
    // The button to see the original appears only once the cut-out is stored.
    await expect(page.getByRole('button', { name: 'Показати оригінал' })).toBeVisible()
    expect(server.seen).toEqual(['image/webp'])
    // The cut-out the phone keeps is a small WebP, not the server's PNG.
    const stored = await page.evaluate(
      () =>
        new Promise<{ mime: string; thumb: string }>((resolve, reject) => {
          const open = indexedDB.open('wardrobe')
          open.onerror = () => reject(open.error)
          open.onsuccess = () => {
            const all = open.result.transaction('photos').objectStore('photos').getAll()
            all.onsuccess = () => resolve({ mime: all.result[0].cutout.mime, thumb: all.result[0].cutoutThumb.mime })
          }
        }),
    )
    expect(stored).toEqual({ mime: 'image/webp', thumb: 'image/webp' })
  } finally {
    await server.stop()
  }
})

test('with the server off a thing is saved and waits; once the server is back, one tap cuts it out', async ({ page }) => {
  const server = await startServer()
  await server.stop()
  await start(page)
  await connect(page, server.url)
  await expect(page.getByText('Сервер не відповідає')).toBeVisible()
  await back(page)
  await addThing(page, { type: 'Джинси' })
  await page.getByRole('link', { name: /Джинси/ }).click()
  await expect(page.getByRole('button', { name: 'Вирізати фон' })).toBeVisible()
  await expect(page.getByText('Сервер не відповідає')).toBeVisible()
  await page.getByRole('button', { name: 'Вирізати фон' }).click()
  await expect(page.getByText(/Сервер вирізання не відповідає/)).toBeVisible()
  await expect(page.locator('.photo img')).toBeVisible()

  const again = await startServer()
  try {
    await back(page)
    await connect(page, again.url)
    await expect(page.getByText('Сервер на зв’язку')).toBeVisible()
    await back(page)
    await page.getByRole('link', { name: /Джинси/ }).click()
    await page.getByRole('button', { name: 'Вирізати фон' }).click()
    await expect(page.getByRole('button', { name: 'Показати оригінал' })).toBeVisible()
  } finally {
    await again.stop()
  }
})

test('a wrong key is told apart from a server that is off', async ({ page }) => {
  const server = await startServer()
  try {
    await start(page)
    await connect(page, server.url, 'not-the-key')
    await expect(page.getByText('Сервер на зв’язку, але ключ не підходить')).toBeVisible()
    await back(page)
    await addThing(page, { type: 'Джинси' })
    await page.getByRole('link', { name: /Джинси/ }).click()
    await page.getByRole('button', { name: 'Вирізати фон' }).click()
    await expect(page.getByText(/Ключ сервера не підходить/)).toBeVisible()
    expect(server.seen).toEqual([])
  } finally {
    await server.stop()
  }
})

test('"cut out all" does the things that were added without the server', async ({ page }) => {
  await start(page)
  await addThing(page, { type: 'Джинси' })
  await addThing(page, { type: 'Футболка' })
  const server = await startServer()
  try {
    await connect(page, server.url)
    await expect(page.getByText('2 речі без вирізаного фону')).toBeVisible()
    await page.getByRole('button', { name: /Вирізати всім без фону/ }).click()
    await expect(page.getByText('Готово. Вирізано: 2.')).toBeVisible()
    await expect(page.getByText('У всіх речей фон уже вирізано')).toBeVisible()
    expect(server.seen).toHaveLength(2)
  } finally {
    await server.stop()
  }
})

test('without a key the app never calls the server', async ({ page }) => {
  const calls: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== ORIGIN && !request.url().startsWith('blob:')) calls.push(request.url())
  })
  await start(page)
  await addThing(page, { type: 'Джинси' })
  await page.getByRole('link', { name: /Джинси/ }).click()
  await expect(page.getByRole('button', { name: 'Викинути' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Вирізати фон' })).toHaveCount(0)
  expect(calls).toEqual([])
})

/** A see-through PNG of the given size with one solid box in it. */
function pngWithBox(w: number, h: number, box: { x: number; y: number; w: number; h: number }): Buffer {
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = box.y; y < box.y + box.h; y++) {
    for (let x = box.x; x < box.x + box.w; x++) raw.writeUInt32BE(0x204080ff, y * (w * 4 + 1) + 1 + x * 4)
  }
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data])
    const out = Buffer.alloc(body.length + 8)
    out.writeUInt32BE(data.length, 0)
    body.copy(out, 4)
    out.writeUInt32BE(crc32(body) >>> 0, body.length + 4)
    return out
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(w, 0)
  head.writeUInt32BE(h, 4)
  head.set([8, 6, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

test('the empty space around the thing is cut away from the cut-out', async ({ page }) => {
  const answer = pngWithBox(200, 200, { x: 60, y: 90, w: 50, h: 20 })
  const server: Server = createServer(
    createApp({ key: KEY, origin: ORIGIN, remover: { remove: async () => answer }, version: 'e2e' }),
  )
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  try {
    await start(page)
    await connect(page, `http://127.0.0.1:${(server.address() as AddressInfo).port}`)
    await expect(page.getByText('Сервер на зв’язку')).toBeVisible()
    await back(page)
    await addThing(page, { type: 'Джинси' })
    await page.getByRole('link', { name: /Джинси/ }).click()
    await expect(page.getByRole('button', { name: 'Показати оригінал' })).toBeVisible()
    const size = await page.evaluate(
      () =>
        new Promise<{ w: number; h: number }>((resolve, reject) => {
          const open = indexedDB.open('wardrobe')
          open.onerror = () => reject(open.error)
          open.onsuccess = () => {
            const all = open.result.transaction('photos').objectStore('photos').getAll()
            all.onsuccess = async () => {
              const { bytes, mime } = all.result[0].cutout
              const bitmap = await createImageBitmap(new Blob([bytes], { type: mime }))
              resolve({ w: bitmap.width, h: bitmap.height })
            }
          }
        }),
    )
    // The 50×20 thing with two pixels of air on each side.
    expect(size).toEqual({ w: 54, h: 24 })
  } finally {
    server.closeAllConnections()
    server.close()
  }
})
