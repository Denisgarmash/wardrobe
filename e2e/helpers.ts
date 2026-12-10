import { expect, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'

export const PHOTO = fileURLToPath(new URL('./fixtures/thing.png', import.meta.url))
/** 4000×3000, the size of a phone camera photo. */
export const BIG_PHOTO = fileURLToPath(new URL('./fixtures/big.jpg', import.meta.url))

/** Opens the app for the first time and chooses the men's wardrobe. */
export async function start(page: Page) {
  await page.goto('./')
  await page.getByRole('button', { name: 'Чоловічий' }).click()
  await expect(page.getByRole('heading', { name: 'Гардероб' })).toBeVisible()
}

interface Thing {
  type: string
  place?: string
  comment?: string
}

/** Adds a thing through the add screen, from a file instead of the camera. */
export async function addThing(page: Page, { type, place, comment }: Thing) {
  await page.getByRole('link', { name: 'Додати річ' }).click()
  await page.locator('#add-gallery').setInputFiles(PHOTO)
  await page.getByRole('button', { name: type, exact: true }).last().click()
  if (place || comment) {
    await page.getByText('Колір, розмір, сезон, місце, коментар').click()
    if (place) {
      await page.getByRole('button', { name: '+ нове місце' }).click()
      await page.getByPlaceholder('Наприклад, шафа в спальні').fill(place)
      await page.keyboard.press('Enter')
      await expect(page.getByRole('button', { name: place, exact: true })).toHaveAttribute('aria-pressed', 'true')
    }
    if (comment) await page.getByLabel('Коментар').fill(comment)
  }
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click()
  // The first save asks about downloading the background-removal model; the tests do without it.
  const notNow = page.getByRole('button', { name: 'Без вирізання' })
  await Promise.race([notNow.waitFor(), page.waitForTimeout(1500)]).catch(() => {})
  if (await notNow.isVisible()) await notNow.click()
  await expect(page.getByRole('heading', { name: 'Гардероб' })).toBeVisible()
}
/** The same 4000×3000 picture with a camera note that it must be turned upright (EXIF orientation 6). */
export const ROTATED_PHOTO = fileURLToPath(new URL('./fixtures/rotated.jpg', import.meta.url))
