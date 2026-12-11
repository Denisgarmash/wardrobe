import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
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
