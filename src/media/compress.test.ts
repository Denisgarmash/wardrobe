import { afterEach, expect, test, vi } from 'vitest'
import { compressPhoto, imageToStored, PhotoDecodeError, targetSize } from './compress'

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

/** A canvas for a browser that cannot write WebP: it answers a WebP request with PNG, as browsers do. */
function stubCanvasWithoutWebp() {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: () => {},
  } as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback, type) => {
    callback(new Blob(['x'], { type: type === 'image/jpeg' ? 'image/jpeg' : 'image/png' }))
  })
}

test('without WebP a photo falls back to JPEG', async () => {
  stubCanvasWithoutWebp()
  const source = { width: 100, height: 100 } as ImageBitmap
  expect((await imageToStored(source, 320, 'image/webp')).mime).toBe('image/jpeg')
})

test('without WebP a cut-out falls back to PNG, which keeps its transparency', async () => {
  stubCanvasWithoutWebp()
  const source = { width: 100, height: 100 } as ImageBitmap
  expect((await imageToStored(source, 320, 'image/webp', { alpha: true })).mime).toBe('image/png')
})

test('a photo too large to decode at full size is decoded smaller instead', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: () => {},
    getImageData: () => ({ data: new Uint8ClampedArray(64 * 64 * 4), width: 64, height: 64 }),
  } as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => {
    callback(new Blob(['x'], { type: 'image/webp' }))
  })
  const decode = vi.fn(async (_file: Blob, options?: ImageBitmapOptions) => {
    if (!options?.resizeWidth) throw new Error('out of memory')
    return { width: options.resizeWidth, height: 100, close: () => {} } as ImageBitmap
  })
  vi.stubGlobal('createImageBitmap', decode)
  const result = await compressPhoto(new Blob(['x']))
  expect(result.photo.mime).toBe('image/webp')
  expect(decode).toHaveBeenCalledTimes(2)
  expect(decode.mock.calls[1][1]).toMatchObject({ imageOrientation: 'from-image' })
})
