export type ThemeChoice = 'auto' | 'light' | 'dark'
export type WardrobeKind = 'women' | 'men'
export type Purpose = 'out' | 'home'
export type Season = 'winter' | 'spring' | 'summer' | 'autumn'
export type ColourId =
  | 'black'
  | 'white'
  | 'grey'
  | 'beige'
  | 'brown'
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'blue'
  | 'purple'
  | 'pink'
export type GroupId =
  | 'tops'
  | 'bottoms'
  | 'dresses'
  | 'outerwear'
  | 'shoes'
  | 'home'
  | 'underwear'
  | 'accessories'
  | 'jewellery'
  | 'other'
  | 'own'
export type CutoutStatus = 'none' | 'pending' | 'done' | 'failed'

/** An image as stored in IndexedDB: raw bytes plus the mime type. */
export interface StoredImage {
  bytes: ArrayBuffer
  mime: string
}

export interface Item {
  id: string
  typeId: string
  purpose?: Purpose
  colour?: ColourId
  size?: string
  seasons: Season[]
  placeId?: string
  comment?: string
  state: 'active' | 'discarded'
  discardedAt?: number
  cutoutStatus: CutoutStatus
  /** How many times making the cut-out has failed. */
  cutoutAttempts?: number
  showOriginal: boolean
  createdAt: number
  updatedAt: number
}

export interface ItemPhotos {
  itemId: string
  photo: StoredImage
  thumb: StoredImage
  cutout?: StoredImage
  cutoutThumb?: StoredImage
}

export interface Place {
  id: string
  name: string
  createdAt: number
}

/** A type the user added. Its id is "own:" plus a uuid. */
export interface CustomType {
  id: string
  name: string
  createdAt: number
}

export interface Settings {
  kind?: WardrobeKind
  theme: ThemeChoice
  bgRemoval: boolean
  bgModelConsent: boolean
  recentTypeIds: string[]
  lastPlaceId?: string
  lastPurpose?: Purpose
  lastChangeAt?: number
  /** When the first change since the last backup was made. Not set when everything is backed up. */
  unsavedSince?: number
  /** The thing whose cut-out is being made right now. Still set at start-up means the app died while making it. */
  cutoutInFlight?: string
  /** How many times in a row the app died during a cut-out. */
  cutoutDeaths?: number
  /** Removal was switched off by the app because the device could not cope; shown to the user once. */
  bgAutoDisabled?: boolean
  lastExportAt?: number
  reminderDismissedAt?: number
}
