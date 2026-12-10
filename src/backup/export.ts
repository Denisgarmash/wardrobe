import { strToU8, Zip, ZipPassThrough } from 'fflate'
import { listCustomTypes } from '../db/customTypes'
import { db } from '../db/db'
import { listPlaces } from '../db/places'
import { getSettings, patchSettings } from '../db/settings'
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  DATA_PATH,
  MANIFEST_PATH,
  PHOTO_KINDS,
  photoPath,
  type BackupData,
  type BackupManifest,
} from './format'

/** Finished zip bytes are folded into a Blob at this size, so the browser can move them out of memory. */
const FLUSH_BYTES = 8 * 1024 * 1024

/**
 * Writes the whole wardrobe, thrown-away things included, into one zip. Reads one thing's photos at a time.
 * Call `recordExport` once the file has actually reached the user.
 */
export async function exportWardrobe(onProgress?: (done: number, total: number) => void): Promise<Blob> {
  const [allItems, places, customTypes, settings] = await Promise.all([
    db.items.toArray(),
    listPlaces(),
    listCustomTypes(),
    getSettings(),
  ])
  const now = Date.now()

  let blob = new Blob([], { type: 'application/zip' })
  let parts: Uint8Array<ArrayBuffer>[] = []
  let pending = 0
  let failure: unknown
  const flush = () => {
    blob = new Blob([blob, ...parts], { type: 'application/zip' })
    parts = []
    pending = 0
  }
  const zip = new Zip((err, chunk) => {
    if (err) failure = err
    else {
      parts.push(new Uint8Array(chunk))
      pending += chunk.length
    }
  })
  const add = (name: string, bytes: Uint8Array) => {
    const entry = new ZipPassThrough(name)
    zip.add(entry)
    entry.push(bytes, true)
    if (pending > FLUSH_BYTES) flush()
  }

  const items: BackupData['items'] = []
  const photoMimes: BackupData['photoMimes'] = {}
  let done = 0
  for (const item of allItems) {
    const photos = await db.photos.get(item.id)
    // A thing without its photo cannot be restored, so it is left out rather than breaking the file.
    if (photos) {
      items.push(item)
      photoMimes[item.id] = {}
      for (const kind of PHOTO_KINDS) {
        const image = photos[kind]
        if (!image) continue
        photoMimes[item.id][kind] = image.mime
        add(photoPath(item.id, kind), new Uint8Array(image.bytes))
      }
    }
    onProgress?.(++done, allItems.length)
  }

  const manifest: BackupManifest = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now,
    itemCount: items.length,
  }
  const data: BackupData = {
    items,
    places,
    customTypes,
    settings: { kind: settings.kind, theme: settings.theme, bgRemoval: settings.bgRemoval },
    photoMimes,
  }
  add(MANIFEST_PATH, strToU8(JSON.stringify(manifest)))
  add(DATA_PATH, strToU8(JSON.stringify(data)))
  zip.end()
  if (failure) throw failure
  flush()

  return blob
}

/** Notes that a backup was handed to the user, which quiets the reminder until the next change. */
export function recordExport(): Promise<void> {
  return patchSettings({ lastExportAt: Date.now(), unsavedSince: undefined, reminderDismissedAt: undefined })
}

export function backupFileName(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `garderob-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.zip`
}
