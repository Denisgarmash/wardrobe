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
  | 'navy'
  | 'lightBlue'
  | 'turquoise'
  | 'mint'
  | 'khaki'
  | 'burgundy'
  | 'coral'
  | 'mustard'
  | 'lilac'
  | 'cream'
  | 'silver'
  | 'gold'
  | 'multi'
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
/** What a cut-out is shown on. */
export type Backdrop = 'light' | 'dark'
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
  /** Written by older versions of the app. Not used any more. */
  cutoutAttempts?: number
  showOriginal: boolean
  /** The backdrop chosen by hand for the cut-out. Not set means it follows the colour of the thing. */
  backdrop?: Backdrop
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
  /** The address of the cut-out server. Not set means the default one. */
  serverUrl?: string
  /** The key the cut-out server asks for. Not set means there is no server to use. */
  serverKey?: string
  recentTypeIds: string[]
  lastPlaceId?: string
  lastPurpose?: Purpose
  lastChangeAt?: number
  /** When the first change since the last backup was made. Not set when everything is backed up. */
  unsavedSince?: number
  lastExportAt?: number
  reminderDismissedAt?: number
}
