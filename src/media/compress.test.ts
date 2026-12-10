import { afterEach, expect, test, vi } from 'vitest'
import { compressPhoto, PhotoDecodeError, targetSize } from './compress'

afterEach(() => {
  vi.unstubAllGlobals()
})

test('targetSize fits the long side and never upscales', () => {
  expect(targetSize(4000, 3000, 1280)).toEqual({ w: 1280, h: 960 })
  expect(targetSize(3000, 4000, 1280)).toEqual({ w: 960, h: 1280 })
  expect(targetSize(800, 600, 1280)).toEqual({ w: 800, h: 600 })
  expect(targetSize(4001, 1, 1280)).toEqual({ w: 1280, h: 1 })
})

test('a file the browser cannot decode gives PhotoDecodeError', async () => {
  vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('unsupported')))
  await expect(compressPhoto(new Blob(['not a picture']))).rejects.toBeInstanceOf(PhotoDecodeError)
})

test('the photo is decoded with its EXIF rotation applied', async () => {
  const decode = vi.fn().mockRejectedValue(new Error('stop here'))
  vi.stubGlobal('createImageBitmap', decode)
  const file = new Blob(['x'])
  await compressPhoto(file).catch(() => {})
  expect(decode).toHaveBeenCalledWith(file, { imageOrientation: 'from-image' })
})
