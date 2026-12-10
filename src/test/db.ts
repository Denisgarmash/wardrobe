import { db } from '../db/db'
import type { StoredImage } from '../domain/types'

/** A fresh, empty database for each test. */
export async function resetDb(): Promise<void> {
  db.close()
  await db.delete()
  await db.open()
}

export function img(n: number, mime = 'image/webp'): StoredImage {
  return { bytes: new Uint8Array([n, n, n]).buffer, mime }
}

export function bytesOf(image: StoredImage | undefined): number[] {
  return image ? [...new Uint8Array(image.bytes)] : []
}
