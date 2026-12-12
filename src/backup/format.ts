import { COLOURS, SEASONS } from '../domain/catalog'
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
  /** `bgRemoval` was written by older versions of the app; it is accepted and ignored. */
  settings: Pick<Settings, 'kind' | 'theme'> & { bgRemoval?: boolean }
  /** The mime type of every image in the file, by thing. */
  photoMimes: Record<string, Partial<Record<PhotoKind, string>>>
}

export type BackupError = 'not-a-backup' | 'newer-version' | 'corrupt' | 'busy'

export function photoPath(itemId: string, kind: PhotoKind): string {
  return `photos/${itemId}/${kind}`
}

type Rec = Record<string, unknown>
const isRecord = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)
const isString = (v: unknown): v is string => typeof v === 'string'

const isNumber = (v: unknown): v is number => typeof v === 'number'
const isBoolean = (v: unknown): v is boolean => typeof v === 'boolean'
const oneOf =
  (allowed: readonly string[]) =>
  (v: unknown): boolean =>
    isString(v) && allowed.includes(v)
/** A field that may be absent. */
const optional = (check: (v: unknown) => boolean, v: unknown) => v === undefined || check(v)

const isSeason = oneOf(SEASONS)
const isColour = oneOf(COLOURS.map((c) => c.id))
const isPurpose = oneOf(['out', 'home'])
const isBackdrop = oneOf(['light', 'dark'])
const isCutoutStatus = oneOf(['none', 'pending', 'done', 'failed'])
const isKind = oneOf(['women', 'men'])
const isTheme = oneOf(['auto', 'light', 'dark'])
/** Only pictures: a stored file is later shown from an address on this site. */
const isImageMime = oneOf(['image/webp', 'image/jpeg', 'image/png'])

// Every field the screens read is checked, so a hand-made or damaged file cannot crash them later.
function isItem(v: unknown): v is Item {
  return (
    isRecord(v) &&
    isString(v.id) &&
    isString(v.typeId) &&
    Array.isArray(v.seasons) &&
    v.seasons.every(isSeason) &&
    (v.state === 'active' || v.state === 'discarded') &&
    isNumber(v.createdAt) &&
    optional(isNumber, v.updatedAt) &&
    optional(isNumber, v.discardedAt) &&
    optional(isNumber, v.cutoutAttempts) &&
    optional(isString, v.placeId) &&
    optional(isString, v.size) &&
    optional(isString, v.comment) &&
    optional(isPurpose, v.purpose) &&
    optional(isColour, v.colour) &&
    optional(isCutoutStatus, v.cutoutStatus) &&
    optional(isBoolean, v.showOriginal) &&
    optional(isBackdrop, v.backdrop)
  )
}

const isNamed = (v: unknown) => isRecord(v) && isString(v.id) && isString(v.name) && optional(isNumber, v.createdAt)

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
  if (!optional(isKind, settings.kind) || !optional(isTheme, settings.theme) || !optional(isBoolean, settings.bgRemoval)) {
    return 'corrupt'
  }
  for (const item of items) {
    const mimes = photoMimes[item.id]
    if (!isRecord(mimes) || !isImageMime(mimes.photo) || !isImageMime(mimes.thumb)) return 'corrupt'
    for (const kind of PHOTO_KINDS) {
      if (mimes[kind] === undefined) continue
      if (!isImageMime(mimes[kind]) || !photoPaths.has(photoPath(item.id, kind))) return 'corrupt'
    }
  }
  return null
}
