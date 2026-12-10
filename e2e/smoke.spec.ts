import { expect, test, type Page } from '@playwright/test'
import { addThing, BIG_PHOTO, ROTATED_PHOTO, start } from './helpers'

test('first launch: choose a kind, add a thing from a file, see it in the grid', async ({ page }) => {
  await start(page)
  await expect(page.getByText('Тут поки порожньо')).toBeVisible()
  await addThing(page, { type: 'Джинси' })
  await expect(page.getByRole('link', { name: /Джинси/ })).toBeVisible()
  await expect(page.getByText('1 річ', { exact: true })).toBeVisible()
  await expect(page.locator('.tile img')).toHaveCount(1)
})

test('filter by place finds it; search by comment finds it', async ({ page }) => {
  await start(page)
  await addThing(page, { type: 'Джинси', place: 'Комод', comment: 'з діркою на коліні' })
  await addThing(page, { type: 'Куртка', place: 'Балкон' })
  await expect(page.locator('.cell')).toHaveCount(2)

  await page.getByRole('button', { name: 'Місце', exact: true }).click()
  await page.locator('.panel').getByRole('button', { name: 'Комод' }).click()
  await expect(page.locator('.cell')).toHaveCount(1)
  await expect(page.getByRole('link', { name: 'Джинси, Комод' })).toBeVisible()
  await expect(page.getByText('1 річ з 2')).toBeVisible()

  await page.getByRole('button', { name: 'Скинути фільтри' }).click()
  await expect(page.locator('.cell')).toHaveCount(2)
  await page.getByRole('searchbox').fill('дірк')
  await expect(page.locator('.cell')).toHaveCount(1)
  await expect(page.getByRole('link', { name: /Джинси/ })).toBeVisible()
})

test('throw away, see it in the archive, restore', async ({ page }) => {
  await start(page)
  await addThing(page, { type: 'Джинси' })
  await page.getByRole('link', { name: /Джинси/ }).click()
  await page.getByRole('button', { name: 'Викинути' }).click()
  await expect(page.getByText('Тут поки порожньо')).toBeVisible()

  await page.getByRole('link', { name: 'Налаштування' }).click()
  await page.getByRole('link', { name: /Викинуті/ }).click()
  await expect(page.getByText('Джинси')).toBeVisible()
  // The "thrown away" toast offers the same word; this is the button in the archive row.
  await page.locator('.list-row').getByRole('button', { name: 'Повернути' }).click()
  await expect(page.getByText('Тут порожньо')).toBeVisible()

  await page.goto('./')
  await expect(page.getByRole('link', { name: /Джинси/ })).toBeVisible()
})

test('export, clear site data, import, the thing is back', async ({ page }) => {
  await start(page)
  await addThing(page, { type: 'Джинси', place: 'Комод' })
  await page.getByRole('link', { name: 'Налаштування' }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: /Експорт у файл/ }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toMatch(/^garderob-\d{4}-\d{2}-\d{2}\.zip$/)
  const file = await download.path()

  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.deleteDatabase('wardrobe')
        request.onsuccess = () => resolve()
        request.onerror = () => reject(request.error)
        request.onblocked = () => resolve()
      }),
  )
  await page.reload()
  // The page is still on the settings route, so after choosing a kind the settings screen opens again.
  await page.getByRole('button', { name: 'Жіночий' }).click()
  await expect(page.getByText('0 речей · можна повернути')).toBeVisible()

  await page.locator('input[type=file]').setInputFiles(file)
  await expect(page.getByRole('dialog')).toContainText('0 речей')
  await expect(page.getByRole('dialog')).toContainText('1 річ')
  await page.getByRole('button', { name: 'Замінити' }).click()
  await expect(page.getByText('Гардероб відновлено з файлу')).toBeVisible()

  await page.goto('./')
  await expect(page.getByRole('link', { name: 'Джинси, Комод' })).toBeVisible()
  await expect(page.locator('.tile img')).toHaveCount(1)
})

test('theme switch changes the page background and survives a reload', async ({ page }) => {
  await start(page)
  await page.getByRole('link', { name: 'Налаштування' }).click()
  await page.getByRole('button', { name: 'Темна' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('.app')).toHaveCSS('background-color', 'rgb(17, 17, 17)')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: 'Світла' }).click()
  await expect(page.locator('.app')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
})

test('works offline after the first load', async ({ page, context }) => {
  await start(page)
  await addThing(page, { type: 'Джинси' })
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  // Give the service worker a moment to finish caching the app's files.
  await page.waitForTimeout(1500)
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Гардероб' })).toBeVisible()
  await expect(page.getByRole('link', { name: /Джинси/ })).toBeVisible()
  await page.getByRole('link', { name: 'Налаштування' }).click()
  await expect(page.getByRole('heading', { name: 'Налаштування' })).toBeVisible()
})

test('1,000 seeded things: the grid opens and scrolls', async ({ page }) => {
  await start(page)
  await addThing(page, { type: 'Джинси' })
  // Copy the one real thing 999 times straight into the database.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('wardrobe')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const tx = db.transaction(['items', 'photos'], 'readwrite')
          const items = tx.objectStore('items')
          const photos = tx.objectStore('photos')
          const first = items.getAll()
          first.onsuccess = () => {
            const item = first.result[0]
            const photo = photos.get(item.id)
            photo.onsuccess = () => {
              for (let i = 0; i < 999; i++) {
                const id = `seed-${i}`
                items.add({ ...item, id, createdAt: item.createdAt - i - 1 })
                photos.add({ ...photo.result, itemId: id })
              }
            }
          }
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error)
        }
      }),
  )
  await page.reload()
  await expect(page.getByText('1000 речей')).toBeVisible()
  await expect(page.locator('.cell')).toHaveCount(1000)
  // Only the pictures near the screen are loaded.
  expect(await page.locator('.tile img').count()).toBeLessThan(200)
  await page.locator('.cell').last().scrollIntoViewIfNeeded()
  await expect(page.locator('.cell').last().locator('img')).toBeVisible()
})

async function storedSizes(page: Page, photo: string) {
  await start(page)
  await page.getByRole('link', { name: 'Додати річ' }).click()
  await page.locator('#add-gallery').setInputFiles(photo)
  await page.getByRole('button', { name: 'Джинси', exact: true }).click()
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click()
  await page.getByRole('button', { name: 'Без вирізання' }).click()
  await expect(page.locator('.tile img')).toHaveCount(1)

  return page.evaluate(
    () =>
      new Promise<{ photo: number[]; thumb: number[] }>((resolve, reject) => {
        const open = indexedDB.open('wardrobe')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const all = open.result.transaction('photos').objectStore('photos').getAll()
          all.onsuccess = async () => {
            const row = all.result[0]
            const size = async (image: { bytes: ArrayBuffer; mime: string }) => {
              const bitmap = await createImageBitmap(new Blob([image.bytes], { type: image.mime }))
              return [bitmap.width, bitmap.height]
            }
            resolve({ photo: await size(row.photo), thumb: await size(row.thumb) })
          }
        }
      }),
  )
}

test('a 12-megapixel photo is stored at 1280 px on the long side', async ({ page }) => {
  const sizes = await storedSizes(page, BIG_PHOTO)
  expect(sizes.photo).toEqual([1280, 960])
  expect(sizes.thumb).toEqual([320, 240])
})

test('a photo taken with the phone upright is stored upright', async ({ page }) => {
  const sizes = await storedSizes(page, ROTATED_PHOTO)
  expect(sizes.photo).toEqual([960, 1280])
  expect(sizes.thumb).toEqual([240, 320])
})

test('the service worker controls the page on the first visit', async ({ page }) => {
  await start(page)
  // What is downloaded in the first session (the background-removal model) must go through the cache.
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), { timeout: 15_000 })
    .toBe(true)
})
