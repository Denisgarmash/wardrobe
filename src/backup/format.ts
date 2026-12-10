import type { CustomType, Item, Place, Settings } from '../domain/types'

export const BACKUP_FORMAT = 'wardrobe-backup'
export const BACKUP_VERSION = 1
export const MANIFEST_PATH = 'manifest.json'
export const DATA_PATH = 'data.json'

export type PhotoKind = 'photo' | 'thumb' | 'cutout' | 'cutoutThumb'
export const PHOTO_KINDS: PhotoKind[] = ['photo', 'thumb', 'cutout', 'cutoutThumb']

export interface BackupManifest {
  format: string
  version: number
  exportedAt: number
  itemCount: number
}

export interface BackupData {
  items: Item[]
  places: Place[]
  customTypes: CustomType[]
  settings: Pick<Settings, 'kind' | 'theme' | 'bgRemoval'>
  /** The mime type of every image in the file, by thing. */
  photoMimes: Record<string, Partial<Record<PhotoKind, string>>>
}

export type BackupError = 'not-a-backup' | 'newer-version' | 'corrupt'

export function photoPath(itemId: string, kind: PhotoKind): string {
  return `photos/${itemId}/${kind}`
}

type Rec = Record<string, unknown>
const isRecord = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)
const isString = (v: unknown): v is string => typeof v === 'string'

function isItem(v: unknown): v is Item {
  return (
    isRecord(v) &&
    isString(v.id) &&
    isString(v.typeId) &&
    Array.isArray(v.seasons) &&
    (v.state === 'active' || v.state === 'discarded') &&
    typeof v.createdAt === 'number'
  )
}

const isNamed = (v: unknown) => isRecord(v) && isString(v.id) && isString(v.name)

/** Checks a backup before anything is written. `photoPaths` are the image entries present in the file. */
export function validateBackup(manifest: unknown, data: unknown, photoPaths: Set<string>): BackupError | null {
  if (!isRecord(manifest) || manifest.format !== BACKUP_FORMAT) return 'not-a-backup'
  if (typeof manifest.version !== 'number') return 'corrupt'
  if (manifest.version > BACKUP_VERSION) return 'newer-version'
  if (!isRecord(data)) return 'corrupt'
  const { items, places, customTypes, settings, photoMimes } = data
  if (!Array.isArray(items) || !items.every(isItem)) return 'corrupt'
  if (!Array.isArray(places) || !places.every(isNamed)) return 'corrupt'
  if (!Array.isArray(customTypes) || !customTypes.every(isNamed)) return 'corrupt'
  if (!isRecord(settings) || !isRecord(photoMimes)) return 'corrupt'
  for (const item of items) {
    const mimes = photoMimes[item.id]
    if (!isRecord(mimes) || !isString(mimes.photo) || !isString(mimes.thumb)) return 'corrupt'
    for (const kind of PHOTO_KINDS) {
      if (mimes[kind] !== undefined && !photoPaths.has(photoPath(item.id, kind))) return 'corrupt'
    }
  }
  return null
}
