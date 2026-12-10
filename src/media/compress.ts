import type { StoredImage } from '../domain/types'

export const PHOTO_SIDE = 1280
export const THUMB_SIDE = 320
const SAMPLE_SIDE = 64
const QUALITY = 0.82

/** The browser could not read the file as a picture. */
export class PhotoDecodeError extends Error {
  constructor() {
    super('photo-decode')
    this.name = 'PhotoDecodeError'
  }
}

/** Fits the long side into maxSide, keeping proportions. Never upscales. */
export function targetSize(w: number, h: number, maxSide: number): { w: number; h: number } {
  const scale = Math.min(1, maxSide / Math.max(w, h))
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) }
}

type Source = ImageBitmap | HTMLCanvasElement

function draw(source: Source, w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new PhotoDecodeError()
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, w, h)
  return canvas
}

function encode(canvas: HTMLCanvasElement, mime: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new PhotoDecodeError())), mime, QUALITY)
  })
}

/**
 * Scales a picture down to maxSide and encodes it.
 *
 * A browser that cannot write WebP answers with PNG. For a photo JPEG is far smaller, so that is used
 * instead. A cut-out (`alpha`) keeps the PNG, because JPEG would paint its transparent parts black.
 */
export async function imageToStored(
  source: Source,
  maxSide: number,
  mime: string,
  options: { alpha?: boolean } = {},
): Promise<StoredImage> {
  const { w, h } = targetSize(source.width, source.height, maxSide)
  const canvas = draw(source, w, h)
  let blob = await encode(canvas, mime)
  if (blob.type !== mime && mime === 'image/webp' && !options.alpha) {
    blob = await encode(canvas, 'image/jpeg')
  }
  return { bytes: await blob.arrayBuffer(), mime: blob.type }
}

/**
 * Reads the file as a picture, upright. A very large photo (50 megapixels and up) can be more than the
 * device can hold at full size, so when the plain decode fails the browser is asked for a smaller one.
 */
async function decode(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    try {
      return await createImageBitmap(file, {
        imageOrientation: 'from-image',
        resizeWidth: PHOTO_SIDE * 2,
        resizeQuality: 'high',
      })
    } catch {
      throw new PhotoDecodeError()
    }
  }
}

/** Turns a camera or gallery file into the stored photo, its thumbnail and a small pixel sample for the colour suggestion. */
export async function compressPhoto(
  file: Blob,
): Promise<{ photo: StoredImage; thumb: StoredImage; pixels: ImageData }> {
  const bitmap = await decode(file)
  try {
    const photo = await imageToStored(bitmap, PHOTO_SIDE, 'image/webp')
    const thumb = await imageToStored(bitmap, THUMB_SIDE, 'image/webp')
    const sample = draw(bitmap, SAMPLE_SIDE, SAMPLE_SIDE)
    const pixels = sample.getContext('2d')!.getImageData(0, 0, SAMPLE_SIDE, SAMPLE_SIDE)
    return { photo, thumb, pixels }
  } finally {
    bitmap.close()
  }
}
